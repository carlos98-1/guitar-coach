// Guitar Coach's search server ("bridge") on Cloudflare Workers. It does the same as serve.py, but
// online, so the published app (GitHub Pages, https) can search videos and chord sheets.
//
//   /api/tab?url=...      the chord sheet of an Ultimate Guitar page, as plain text
//   /api/tabsearch?q=...  searches songs on Ultimate Guitar (chord sheets only)
//   /api/ytsearch?q=...   searches videos on YouTube (no API key)
//   /api/ytinfo?id=...    title and channel of a video (YouTube oEmbed)
//
// WARNING: it reads third-party pages for personal use. It isn't affiliated with them and reading
// them automatically may go against their terms; whoever publishes it decides whether to use it,
// at their own risk. It only answers the addresses in the ALLOWED list.

const ALLOWED = [
  /^https:\/\/carlos98-1\.github\.io$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
const UG_HOSTS = ['tabs.ultimate-guitar.com', 'www.ultimate-guitar.com', 'ultimate-guitar.com'];
const UA = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml',
};
// an error with a code the app translates (js/tabs.js): pause, only-ug, no-sheet, blocked
const coded = (code, msg) => Object.assign(new Error(msg), { code });

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const unescapeHtml = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const jsonStr = s => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };

async function get(url) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtlByStatus: { '200-299': 3600, '300-599': 0 }, cacheEverything: true } }); // errors aren't cached
  const host = new URL(url).hostname.replace(/^(www|tabs)\./, '');
  if (r.status === 429) throw coded('pause', `${host} asked for a break after many searches in a row. Try again in a few minutes.`);
  if (r.status === 403 || r.status === 503) throw coded('blocked', `${host} refused the request (it may block automated visits). Paste the chord sheet by hand.`);
  if (!r.ok) throw new Error('The page answered ' + r.status);
  const text = await r.text();
  if (text.length < 20000 && /captcha|unusual traffic|cf-challenge/i.test(text)) throw coded('pause', `${host} asked for a break after many searches in a row. Try again in a few minutes.`);
  return text;
}

// Ultimate Guitar pages carry their data as JSON in <div class="js-store" data-content="…">
function ugStore(page) {
  const m = page.match(/class="js-store"\s+data-content="([^"]*)"/);
  if (!m) return null;
  try { return JSON.parse(unescapeHtml(m[1])); } catch { return null; }
}
// "[tab][ch]G[/ch]   [ch]D[/ch]\r\nWords[/tab]" → plain chords-over-lyrics text
const ugText = s => s.replace(/\[\/?tab\]/g, '').replace(/\[ch\]([^[]*)\[\/ch\]/g, '$1').replace(/\r/g, '')
  .split('\n').map(l => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');

async function tabText(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !UG_HOSTS.includes(u.hostname)) throw coded('only-ug', 'Only Ultimate Guitar pages');
  const store = ugStore(await get(url));
  const data = store?.store?.page?.data;
  const content = data?.tab_view?.wiki_tab?.content;
  if (!content) throw coded('no-sheet', "I couldn't find the chord sheet on that page");
  const capo = +(data.tab_view.meta?.capo || 0);
  const text = (capo ? `[Capo ${capo}]\n\n` : '') + ugText(content);
  return { text, capo, title: [data.tab?.song_name, data.tab?.artist_name].filter(Boolean).join(' · ') };
}

async function tabSearch(q) {
  const page = await get('https://www.ultimate-guitar.com/search.php?search_type=title&value=' + encodeURIComponent(q));
  const results = ugStore(page)?.store?.page?.data?.results || [];
  return results
    .filter(r => r.type === 'Chords' && r.tab_url && !r.marketing_type)
    .sort((a, b) => (b.votes || 0) - (a.votes || 0))
    .slice(0, 20)
    .map(r => ({ url: r.tab_url, title: r.song_name, artist: r.artist_name, rating: r.rating, votes: r.votes }));
}

// Reads the results without parsing the page's whole JSON (it's huge and the free plan has little CPU).
async function ytSearch(q) {
  const page = await get('https://www.youtube.com/results?hl=en&search_query=' + encodeURIComponent(q));
  const out = [];
  for (const m of page.matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})"/g)) {
    const chunk = page.slice(m.index, m.index + 6000);
    const title = chunk.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const channel = chunk.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const li = chunk.indexOf('"lengthText":');
    const length = li >= 0 ? chunk.slice(li, li + 300).match(/"simpleText":"((?:[^"\\]|\\.)*)"/) : null;
    if (!title || !length) continue; // no length = a live stream
    out.push({ id: m[1], title: jsonStr(title[1]), channel: channel ? jsonStr(channel[1]) : '', length: jsonStr(length[1]) });
    if (out.length >= 10) break;
  }
  return out;
}

async function ytInfo(id) {
  const vid = id.replace(/[^\w-]/g, '').slice(0, 11);
  return JSON.parse(await get('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid)));
}

export default {
  async fetch(req, env = {}) {
    const origin = req.headers.get('Origin') || '';
    const ok = ALLOWED.some(re => re.test(origin));
    const cors = ok ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    const send = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': status === 200 ? 'public, max-age=3600' : 'no-store' } }); // errors aren't cached
    if (!ok) return send({ error: 'Origin not allowed' }, 403);
    const u = new URL(req.url), q = k => u.searchParams.get(k) || '';
    // per-person limit: one IP can't use up the free daily quota (100,000 requests)
    const ip = req.headers.get('CF-Connecting-IP') || 'no-ip';
    if (env.LIMIT_ALL && !(await env.LIMIT_ALL.limit({ key: ip })).success) return send({ error: 'Too many requests in a row: wait a minute', code: 'pause' }, 429);
    try {
      switch (u.pathname) {
        case '/api/tab': return send(await tabText(q('url')));
        case '/api/tabsearch': return send(await tabSearch(q('q')));
        case '/api/ytsearch': return send(await ytSearch(q('q')));
        case '/api/ytinfo': return send(await ytInfo(q('id')));
        default: return send({ error: 'not found' }, 404);
      }
    } catch (e) {
      // coded errors are our own messages; others aren't shown (they may carry internal details)
      return send(e.code ? { error: e.message, code: e.code } : { error: "The search server couldn't answer" }, 502);
    }
  },
};
