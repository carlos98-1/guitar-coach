// Fetches chord sheets from Ultimate Guitar and searches videos through a search server
// ("bridge"): the local one (serve.py) or, when the app is published, your own online one
// (bridge/worker.js on Cloudflare, its address set in ⚙️ Settings or js/config.js).
import { bridgeURL } from './config.js';
import { t } from './i18n.js';
// apostrophes are removed without leaving a space: "Don't" = "dont"
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’ʻ`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = s => norm(s).split(' ').filter(w => w.length > 1 || /\d/.test(w));

let base = null; // '' = serve.py at this same address; anything else = the online bridge
async function tryBase(b, path) {
  let r;
  try { r = await fetch(b + path); } catch { return null; }
  if (!(r.headers.get('content-type') || '').includes('json')) return null; // no bridge here
  const data = await r.json();
  if (!r.ok) {
    // "pause": the site slowed us down after many searches in a row (429)
    const code = data.code || (/429/.test(data.error || '') ? 'pause' : '');
    const known = { pause: 'tabs.paused', 'only-ug': 'tabs.onlySite', 'no-sheet': 'tabs.noSheet', blocked: 'tabs.blocked' }[code];
    throw Object.assign(new Error(known ? t(known) : data.error || 'error'), { code });
  }
  return data;
}
async function api(path) {
  const bridge = bridgeURL();
  const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname); // serve.py only runs on your computer or network
  const order = base !== null ? [base] : [...(local ? [''] : []), ...(bridge ? [bridge] : [])];
  for (const b of order) {
    const data = await tryBase(b, path);
    if (data !== null) { base = b; return data; }
  }
  base = null;
  throw new Error('no-server');
}

// Searches the video on YouTube and sorts it: official, audio or lyric versions first;
// live versions, covers, lessons and karaokes last.
export async function searchVideos(title, artist = '') {
  const list = await api('/api/ytsearch?q=' + encodeURIComponent(`${title} ${artist}`.trim()));
  const tw = words(title), aw = words(artist);
  const bad = /\b(live|en vivo|cover|tutorial|karaoke|reacci|reaction|remix|slowed|speed|8d|instrumental|como tocar|acordes|chords|lesson)\b/;
  const good = /\b(official|oficial|audio|lyric|lyrics|letra)\b/;
  const score = v => {
    const t = norm(v.title), all = words(v.title + ' ' + v.channel);
    let s = tw.filter(w => all.includes(w)).length / Math.max(tw.length, 1);
    s += aw.length ? 0.5 * aw.filter(w => all.includes(w)).length / aw.length : 0;
    if (good.test(t)) s += 0.3;
    if (bad.test(t)) s -= 1;
    return s;
  };
  return list.map((v, i) => ({ ...v, score: score(v) - i * 0.02 })).sort((a, b) => b.score - a.score);
}

// From a YouTube link, gets the song name and artist: reads the video title and checks it on LRCLIB.
export async function songFromVideo(id) {
  // YouTube lets us read the title directly (oEmbed); the bridge is the fallback
  let info;
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (!r.ok) throw 0;
    info = await r.json();
  } catch { info = await api('/api/ytinfo?id=' + encodeURIComponent(id)); }
  let t = (info.title || '').replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ' ').replace(/\b(music video|video ?clip|visuali[sz]er|remaster(ed)?|official|oficial|original|video|lyrics?|letra|audio|hd|hq|4k)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const channel = (info.author_name || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  const unq = x => x.replace(/^["'«“]|["'»”]$/g, '').trim();
  // "Artist - Song" or "Song - Artist": both orders are used, so both are tried
  const m = t.split(/\s*[-–—|]\s+|\s+[-–—|]\s*/).map(x => x.trim()).filter(Boolean); // "A - B", "A- B", "A -B"
  const orders = m.length >= 2
    ? [[m[0], m.slice(1).join(' ')], [m.slice(1).join(' '), m[0]]] // [artist, song]
    : [[channel, t]];
  if (m.length >= 2) {
    // without LRCLIB: if the channel looks like one side, that side is the artist
    const cw = words(channel), like = x => words(x).filter(w => cw.includes(w)).length;
    if (like(m.slice(1).join(' ')) > like(m[0])) orders.reverse();
  }
  let [artist, title] = orders[0].map(unq);
  // LRCLIB has the names spelled right (accents, capitals) and tells which side is the song
  try {
    const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams({ q: t }));
    const list = r.ok ? await r.json() : [];
    // LRCLIB's name must be the same title (without the artist stuck to it or extra words)
    const ok = (x, a, ti) => {
      const xw = words(x.trackName), tw = words(ti), aw = words(a);
      return tw.length && tw.every(w => xw.includes(w)) && xw.length <= tw.length + 1 && !aw.some(w => w.length > 2 && xw.includes(w) && !tw.includes(w));
    };
    // the order most entries back up wins (some LRCLIB uploads are the wrong way round)
    const votes = orders.map(([a, ti]) => list.filter(x => ok(x, a, ti)));
    const best = votes.reduce((b, v, i) => v.length > votes[b].length ? i : b, 0);
    const hit = votes[best][0];
    if (hit) { title = hit.trackName; artist = hit.artistName; }
  } catch { }
  return { title, artists: artist.split(/\s*(?:,|&| y | feat\.? | ft\.? )\s*/i).filter(Boolean) };
}

export const isTabUrl = url => /^https:\/\/(tabs\.|www\.)?ultimate-guitar\.com\//.test(url || '');
export const fetchTab = url => api('/api/tab?url=' + encodeURIComponent(url));

// The ukulele app shared "verified song cards" through its own database; Guitar Coach keeps
// your timing fixes on your devices only (and in your sync Gist), so these do nothing.
export async function getVerified() { return null; }
export async function sendVerified() { return null; }

// Searches the song and sorts the results by how much they look like the title and artist
// (the bridge already puts the most-voted chord sheets first).
export async function searchTabs(title, artist = '') {
  const res = await api('/api/tabsearch?q=' + encodeURIComponent(title.replace(/[-_]+/g, ' ')));
  const tw = words(title), aw = words(artist);
  const score = r => {
    const rt = words(r.title), ra = words(r.artist);
    const tHit = tw.filter(w => rt.includes(w)).length / Math.max(tw.length, 1);
    const extra = rt.filter(w => !tw.includes(w)).length / Math.max(rt.length, 1);
    const aHit = aw.length ? aw.filter(w => ra.includes(w)).length / aw.length : 0.5;
    return tHit * 0.65 + aHit * 0.35 - extra * 0.15;
  };
  return res.map((r, i) => ({ ...r, score: score(r) - i * 0.005 })).sort((a, b) => b.score - a.score);
}

// Finds the best chord sheet: tries up to 3 of the same song, tidies them and keeps the most
// complete one (compared with LRCLIB's lyrics). Returns {url, text, quality, msg, alts},
// or {candidates} when it isn't sure which song it is.
export async function findSheet(song, { onStep, video } = {}) {
  const { tidySheet } = await import('./cleanup.js');
  const { fetchSyncedAll } = await import('./sheet.js');
  const artist = (song.artists || [])[0] || '';
  const lrcP = fetchSyncedAll(song.title, artist).then(l => l[0]?.lrc || null).catch(() => null);
  const prepare = async url => { const t = await fetchTab(url); return { url, ...(await tidySheet(t.text, song.title, artist, await lrcP)) }; };
  if (song.tabUrl && isTabUrl(song.tabUrl)) return prepare(song.tabUrl);
  const list = await searchTabs(song.title, artist);
  const same = list.filter(r => r.score >= 0.8);
  if (!same.length) return { candidates: list.filter(r => r.score > 0.2).slice(0, 5) };
  const alts = list.filter(r => r.score > 0.5).slice(0, 8).map(({ url, title, artist }) => ({ url, title, artist }));
  let best = null, lastErr = null;
  for (const [n, c] of same.slice(0, 3).entries()) {
    onStep?.(n);
    try {
      const r = await prepare(c.url);
      if (!best || r.quality.score > best.quality.score) best = r;
      if (r.quality.ok) break;
    } catch (e) { if (e.message === 'no-server' || e.code === 'pause' || e.code === 'blocked') throw e; lastErr = e; }
  }
  if (!best) throw lastErr || new Error(t('tabs.fetchFailed'));
  // none looks like the lyrics (the site may have sent another page): better you choose
  if (best.quality.coverage === 0) return { candidates: list.filter(r => r.score > 0.2).slice(0, 5) };
  return { ...best, alts };
}
