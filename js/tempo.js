// The song's tempo (beats per minute) from Deezer: its API gives each song's "bpm".
// Deezer doesn't allow reading it with fetch from another page, but it does with JSONP (a <script>), so
// it works with no bridge and no key.
import { t } from './i18n.js';
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = 'dz' + Math.random().toString(36).slice(2);
    const s = document.createElement('script');
    const done = () => { delete window[cb]; s.remove(); clearTimeout(timer); };
    const timer = setTimeout(() => { done(); reject(new Error(t('tempo.noAnswer'))); }, 8000);
    window[cb] = d => { done(); resolve(d); };
    s.onerror = () => { done(); reject(new Error(t('tempo.noAnswer'))); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
    document.head.appendChild(s);
  });
}

// Returns {bpm, raw} or null. If Deezer gives more than 140 (it often counts double time),
// it uses half: that's the pulse you feel when playing and it's easier to practise.
export async function findTempo(title, artist = '') {
  const tw = norm(title).split(' ').filter(Boolean), aw = norm(artist).split(' ').filter(w => w.length > 2);
  const q = artist ? `artist:"${artist}" track:"${title}"` : title;
  let list = (await jsonp('https://api.deezer.com/search?q=' + encodeURIComponent(q))).data || [];
  if (!list.length && artist) list = (await jsonp('https://api.deezer.com/search?q=' + encodeURIComponent(`${artist} ${title}`))).data || [];
  const fits = x => { const t = norm(x.title), a = norm(x.artist?.name); return tw.every(w => t.includes(w)) && (!aw.length || aw.some(w => a.includes(w))); };
  for (const x of list.filter(fits).slice(0, 3)) {
    const t = await jsonp('https://api.deezer.com/track/' + x.id);
    if (t.bpm > 30) {
      let bpm = t.bpm;
      while (bpm > 140) bpm /= 2;
      return { bpm: Math.round(bpm), raw: t.bpm };
    }
  }
  return null;
}
