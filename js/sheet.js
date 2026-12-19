// Reads a "chords over lyrics" sheet and draws it.

import { t, lang } from './i18n.js';

// "C, G7, F" counts too; "Coro" or "Dale" don't (only real chord endings)
const CHORDISH = /^\(?[A-G](#|b)?(?:maj|min|m|M|dim|aug|sus|add|\+|°|ø|\d|b5|#5|b9|#9|#11|b13)*(?:\/[A-G](#|b)?)?\)?,?$/;
const FILLER = /^[-|x×\d.]+$/i;

// Notes in brackets that aren't chords: "(x2)", "(hold)", "(strum and hold)"
const NOTE_RE = /\((?![A-G](#|b)?(?:maj|min|m|M|dim|aug|sus|add|\+|\d|\/[A-G]|#|b)*\))[^)]*\)/g;
const blankNotes = l => l.replace(NOTE_RE, x => ' '.repeat(x.length));
function isChordLine(line) {
  const toks = blankNotes(line).trim().split(/\s+/).filter(Boolean);
  return toks.length > 0 && toks.some(t => CHORDISH.test(t)) && toks.every(t => CHORDISH.test(t) || FILLER.test(t));
}
function chordsWithCols(line) {
  const out = [];
  const re = /\S+/g; let m;
  const clean = blankNotes(line);
  while ((m = re.exec(clean))) if (CHORDISH.test(m[0])) out.push({ col: m.index, name: m[0].replace(/[(),]/g, '') });
  NOTE_RE.lastIndex = 0;
  while ((m = NOTE_RE.exec(line))) out.push({ col: m.index, name: m[0], note: true });
  return out.sort((a, b) => a.col - b.col);
}

// Devuelve bloques: {type:'section', text} | {type:'line', lyric, chords:[{col,name}], idx}
// idx numbers only the lines with lyrics (for syncing with the video).
// A tab line (riff): "A|-5--2---0-|", "e-----3-----". Neither lyrics nor chords.
export const isTabLine = l => {
  const t = l.trim();
  if (t.length < 8 || !/^[A-Ga-g]?#?\s*[|:]?[-–—0-9hpbrx/\\|~().\s]+$/.test(t)) return false;
  return (t.match(/[-–—]/g) || []).length >= Math.max(4, t.length * 0.35);
};

export function parseSheet(text = '') {
  const lines = text.replace(/\r/g, '').split('\n');
  const out = [];
  let idx = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (isTabLine(l)) {
      const prev = out[out.length - 1];
      if (prev && prev.type === 'tabl') prev.lines.push(l.trimEnd()); else out.push({ type: 'tabl', lines: [l.trimEnd()] });
      continue;
    }
    if (/^\s*\[.*\]\s*$/.test(l)) { out.push({ type: 'section', text: l.trim().slice(1, -1) }); continue; }
    if (!l.trim()) { out.push({ type: 'gap' }); continue; }
    if (isChordLine(l)) {
      const next = lines[i + 1];
      if (next !== undefined && next.trim() && !isChordLine(next) && !isTabLine(next) && !/^\s*\[.*\]\s*$/.test(next)) {
        out.push({ type: 'line', lyric: next, chords: chordsWithCols(l), idx: idx++ });
        i++;
      } else out.push({ type: 'chords', chords: chordsWithCols(l) });
      continue;
    }
    out.push({ type: 'line', lyric: l, chords: [], idx: idx++ });
  }
  return out;
}

export const lyricLines = blocks => blocks.filter(b => b.type === 'line');

// Tab lines used to count as lyrics. Translates times saved
// with that old numbering to the new one (null if not needed).
export function migrateTimes(text = '', times = {}) {
  const raw = text.replace(/\r/g, '').split('\n');
  if (!raw.some(isTabLine) || !Object.keys(times).length) return null;
  const map = {}; let oldIdx = 0, newIdx = 0;
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i];
    if (!l.trim() || /^\s*\[.*\]\s*$/.test(l)) continue;
    if (isChordLine(l)) {
      const next = raw[i + 1];
      if (next !== undefined && next.trim() && !isChordLine(next) && !/^\s*\[.*\]\s*$/.test(next)) {
        if (!isTabLine(next)) map[oldIdx] = newIdx++;
        oldIdx++; i++;
      }
      continue;
    }
    if (isTabLine(l)) oldIdx++; else map[oldIdx++] = newIdx++;
  }
  const out = {};
  for (const [k, v] of Object.entries(times)) if (map[k] != null) out[map[k]] = v;
  return out;
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Splits the lyrics into segments that start where each chord falls.
function lineHTML(b) {
  // notes ("(hold)", "(x2)") don't cut the lyrics: they stick to the chord before
  const real = [], notes = new Map();
  for (const c of b.chords) {
    if (!c.note) { real.push({ ...c, extra: '' }); continue; }
    const prev = real[real.length - 1];
    if (prev) prev.extra += ' ' + c.name; else notes.set('start', (notes.get('start') || '') + ' ' + c.name);
  }
  // a chord that falls on the space between two words goes over the next word
  // (otherwise it opens a gap in the lyrics: "pretty     girls")
  real.forEach((c, i) => {
    if (!/\s/.test(b.lyric[c.col] || '')) return;
    const m = /\S/.exec(b.lyric.slice(c.col)); if (!m) return;
    const to = c.col + m.index, next = real[i + 1];
    if (!next || next.col > to) c.col = to;
  });
  const lyric = b.lyric.padEnd(Math.max(b.lyric.length, ...real.map(c => c.col + c.name.length)), ' ');
  const cuts = [0, ...real.map(c => c.col), lyric.length].filter((v, i, a) => a.indexOf(v) === i).sort((x, y) => x - y);
  let html = notes.has('start') ? `<span class="seg"><b class="ch note">${esc(notes.get('start').trim())}</b>&nbsp;</span>` : '';
  // Each word stays whole (it doesn't break across lines on the phone), even if a chord
  // falls in the middle of it: "den|tists" is drawn as one word with two pieces.
  const words = []; let cur = null;
  const closeWord = () => { if (cur) words.push(cur); cur = null; };
  for (let k = 0; k < cuts.length - 1; k++) {
    const from = cuts[k], to = cuts[k + 1];
    const ch = real.find(c => c.col === from);
    let piece = lyric.slice(from, to);
    const label = ch ? ch.name.length + (ch.extra ? ch.extra.length * 0.8 : 0) : 0;
    // the chord needs room if the text is shorter than its name
    const short = ch && piece.trimEnd().length < label + 1 && k < cuts.length - 2;
    const minW = short ? ` style="min-width:${(ch.name.length * 0.62 + (ch.extra ? ch.extra.length * 0.45 : 0) + 0.45).toFixed(2)}em"` : '';
    const chHTML = ch ? `<b class="ch" data-c="${esc(ch.name)}">${esc(ch.name)}${ch.extra ? `<i class="note-x">${esc(ch.extra)}</i>` : ''}</b>` : '';
    const toks = piece.split(/(\s+)/).filter(t => t !== '');
    if (!toks.length) continue;
    toks.forEach((t, i) => {
      const space = /^\s/.test(t);
      const first = i === 0;
      if (space) {
        if (first && ch) {
          // a chord over spaces (for example at the end of the line): sticks to the word before
          // width: the chord's (with its note) or the spaces it took, whichever is bigger
          const w = Math.max(ch.name.length * 0.62 + (ch.extra ? ch.extra.length * 0.45 : 0) + 0.45, t.length * 0.5);
          const part = { ch: chHTML, text: '', minW: ` style="min-width:${w.toFixed(2)}em"` };
          const prev = cur || [...words].reverse().find(w => w !== ' ');
          if (prev) { prev.push(part); if (!cur) return; } else { words.push([part]); return; }
        }
        closeWord(); words.push(' ');
        return;
      }
      const part = { ch: first ? chHTML : '', text: t, minW: first ? minW : '' };
      // mid-word: the piece sticks to the previous word
      if (first && cur && from > 0 && !/\s/.test(lyric[from - 1])) cur.push(part);
      else { closeWord(); cur = [part]; }
    });
  }
  closeWord();
  const wHTML = t => t ? `<span class="w" data-l="${b.idx}">${esc(t)}</span>` : '&nbsp;';
  html += words.map(w => w === ' ' ? ' ' : `<span class="wd">${w.map(p => `<span class="seg"${p.minW}>${p.ch}${wHTML(p.text)}</span>`).join('')}</span>`).join('');
  return html;
}

// Sections are saved the way cleanup.js leaves them ([Coro], [Verso 2]…); in English they're shown
// translated, without changing the saved chord sheet.
const SECTION_KEYS = { 'coro': 'sheet.sec.chorus', 'pre-coro': 'sheet.sec.prechorus', 'verso': 'sheet.sec.verse', 'puente': 'sheet.sec.bridge', 'final': 'sheet.sec.outro', 'coro (otra vez)': 'sheet.sec.chorusAgain' };
export function sectionLabel(text) {
  if (lang === 'es') return text;
  const m = text.match(/^(.+?)(\s+\d+)?(\s+×\d+)?$/);
  const k = m && SECTION_KEYS[m[1].toLowerCase()];
  return k ? t(k) + (m[2] || '') + (m[3] || '') : text;
}

export function renderSheet(blocks, times = {}) {
  return blocks.map(b => {
    if (b.type === 'section') return `<div class="section">${esc(sectionLabel(b.text))}</div>`;
    if (b.type === 'gap') return '';
    if (b.type === 'tabl') return `<pre class="tabl">${esc(b.lines.join('\n'))}</pre>`;
    if (b.type === 'chords') return `<div class="ln chordonly">${b.chords.map(c => `<span class="seg"><b class="ch${c.note ? ' note' : ''}" ${c.note ? '' : `data-c="${esc(c.name)}"`}>${esc(c.name)}</b>&nbsp;</span>`).join('')}</div>`;
    const t = times[b.idx];
    return `<div class="ln ${b.chords.length ? '' : 'no-chords'} ${t != null ? 'timed' : ''}" data-l="${b.idx}">
      <span class="tm">${t != null ? fmt(t) : ''}</span>${lineHTML(b)}</div>`;
  }).join('');
}

export function fmt(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ---------- Letras sincronizadas (LRCLIB) ----------
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function similarity(a, b) {
  const A = new Set(norm(a).split(' ')), B = new Set(norm(b).split(' '));
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const w of A) if (B.has(w)) inter++;
  return inter / Math.max(A.size, B.size);
}

const parseLrc = txt => txt.split('\n').map(l => {
  const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
  return m ? { t: +m[1] * 60 + +m[2], text: m[3] } : null;
}).filter(x => x && x.text);

// Every synced version found on LRCLIB, trying several forms of the name
// (with and without dashes, and the YouTube video's title).
export async function fetchSyncedAll(title, artist, extra = '') {
  const plain = title.replace(/[-_]+/g, '');
  const queries = [...new Set([`${title} ${artist}`, `${plain} ${artist}`, plain, extra].filter(q => q && q.trim()))];
  const seen = new Set(), out = [];
  for (const q of queries) {
    const r = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ q })}`);
    const list = r.ok ? await r.json() : [];
    for (const x of list) {
      if (!x.syncedLyrics || seen.has(x.id)) continue;
      seen.add(x.id);
      out.push({ id: x.id, duration: x.duration, lrc: parseLrc(x.syncedLyrics) });
    }
    if (out.length >= 6) break;
  }
  return out;
}

// One specific LRCLIB version (the one saved for a video).
export async function fetchSyncedById(id) {
  const r = await fetch(`https://lrclib.net/api/get/${+id}`);
  const x = r.ok ? await r.json() : null;
  return x?.syncedLyrics ? { id: x.id, duration: x.duration, lrc: parseLrc(x.syncedLyrics) } : null;
}

// Among LRCLIB's versions, the one that goes with the video: first those with the same length
// (±2 s, the same audio) if they match a good part of the lyrics; otherwise the one matching the most lines.
export function pickSynced(lines, found, videoDur = 0) {
  const all = found.map(f => { const times = alignTimes(lines, f.lrc); return { ...f, times, n: Object.keys(times).length, d: videoDur ? Math.abs(f.duration - videoDur) : Infinity }; });
  const most = Math.max(0, ...all.map(f => f.n));
  if (!most) return null;
  const same = all.filter(f => f.d <= 2 && f.n >= most * 0.6);
  const pool = same.length ? same : all.filter(f => f.n >= most * 0.9);
  return pool.sort((a, b) => b.n - a.n || a.d - b.d)[0];
}

// Matches your lines with LRCLIB's in order (repeated choruses land right).
// Many sheets split an LRCLIB line in two: the second half gets a time in between.
const contain = (a, b) => {
  const A = norm(a).split(' ').filter(Boolean), B = new Set(norm(b).split(' '));
  return A.length ? A.filter(w => B.has(w)).length / A.length : 0;
};
export function alignTimes(lines, lrc) {
  const times = {};
  let j = 0, lastK = -1;
  for (const ln of lines) {
    const nw = norm(ln.lyric).split(' ').filter(Boolean).length;
    let best = -1, bestS = 0.34;
    for (let k = Math.max(0, j - 1); k < Math.min(lrc.length, j + 8); k++) {
      let s = similarity(ln.lyric, lrc[k].text);
      if (nw >= 3) s = Math.max(s, contain(ln.lyric, lrc[k].text) * 0.85); // your line is a piece of LRCLIB's
      if (k === lastK) s -= 0.05; // repeat the same one only if it really is the other half
      if (s > bestS) { bestS = s; best = k; }
    }
    // not nearby: the sheet may have another order (chorus first); look in the whole song
    if (best < 0 && nw >= 2) {
      let gS = 0.6;
      for (let k = 0; k < lrc.length; k++) {
        if (k >= j - 1 && k < j + 8) continue;
        const s = Math.max(similarity(ln.lyric, lrc[k].text), nw >= 3 ? contain(ln.lyric, lrc[k].text) * 0.85 : 0);
        if (s > gS) { gS = s; best = k; }
      }
    }
    if (best < 0) continue;
    let t = lrc[best].t;
    if (best === lastK) {
      // second half: move on according to where your piece starts inside the line
      const words = norm(lrc[best].text).split(' '), first = norm(ln.lyric).split(' ')[0];
      const pos = Math.max(0, words.indexOf(first)) / Math.max(words.length, 1);
      const end = lrc[best + 1]?.t ?? t + 4;
      t = +(t + (end - t) * pos).toFixed(2);
    }
    times[ln.idx] = t; j = best + 1; lastK = best;
  }
  return times;
}
