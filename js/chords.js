// Guitar chords in standard tuning E-A-D-G-B-E.
// frets: the fret on each string, from the low E (6th) to the high E (1st).
//   0 = open string · -1 = muted (don't play it, shown as ×)

import { t } from './i18n.js';
export const STRINGS = [
  { name: 'E', octave: 2, midi: 40 },
  { name: 'A', octave: 2, midi: 45 },
  { name: 'D', octave: 3, midi: 50 },
  { name: 'G', octave: 3, midi: 55 },
  { name: 'B', octave: 3, midi: 59 },
  { name: 'E', octave: 4, midi: 64 },
];
const X = -1;

export const BOOKS = [
  { id: 1, title: t('books.1.title'), desc: t('books.1.desc') },
  { id: 2, title: t('books.2.title'), desc: t('books.2.desc') },
  { id: 3, title: t('books.3.title'), desc: t('books.3.desc') },
  { id: 4, title: t('books.4.title'), desc: t('books.4.desc') },
];

const C = (name, frets, book, alias = []) => ({ name, frets, book, alias });

export const CHORDS = [
  // Book 1 · Open chords
  C('Em', [0, 2, 2, 0, 0, 0], 1),
  C('Am', [X, 0, 2, 2, 1, 0], 1),
  C('C', [X, 3, 2, 0, 1, 0], 1),
  C('G', [3, 2, 0, 0, 0, 3], 1),
  C('D', [X, X, 0, 2, 3, 2], 1),
  C('E', [0, 2, 2, 1, 0, 0], 1),
  C('A', [X, 0, 2, 2, 2, 0], 1),
  C('Dm', [X, X, 0, 2, 3, 1], 1),
  C('Fmaj7', [X, X, 3, 2, 1, 0], 1),
  C('Cadd9', [X, 3, 2, 0, 3, 0], 1),
  // Book 2 · Sevenths and sus chords
  C('E7', [0, 2, 0, 1, 0, 0], 2),
  C('A7', [X, 0, 2, 0, 2, 0], 2),
  C('D7', [X, X, 0, 2, 1, 2], 2),
  C('G7', [3, 2, 0, 0, 0, 1], 2),
  C('C7', [X, 3, 2, 3, 1, 0], 2),
  C('B7', [X, 2, 1, 2, 0, 2], 2),
  C('Am7', [X, 0, 2, 0, 1, 0], 2),
  C('Em7', [0, 2, 0, 0, 0, 0], 2),
  C('Dm7', [X, X, 0, 2, 1, 1], 2),
  C('Cmaj7', [X, 3, 2, 0, 0, 0], 2),
  C('Asus2', [X, 0, 2, 2, 0, 0], 2),
  C('Asus4', [X, 0, 2, 2, 3, 0], 2),
  C('Dsus2', [X, X, 0, 2, 3, 0], 2),
  C('Dsus4', [X, X, 0, 2, 3, 3], 2),
  C('Esus4', [0, 2, 2, 2, 0, 0], 2),
  // Book 3 · Power chords (root + fifth: the sound of rock on electric guitar)
  C('E5', [0, 2, 2, X, X, X], 3),
  C('A5', [X, 0, 2, 2, X, X], 3),
  C('D5', [X, X, 0, 2, 3, X], 3),
  C('G5', [3, 5, 5, X, X, X], 3),
  C('F5', [1, 3, 3, X, X, X], 3),
  C('C5', [X, 3, 5, 5, X, X], 3),
  C('B5', [X, 2, 4, 4, X, X], 3),
  C('F#5', [2, 4, 4, X, X, X], 3, ['Gb5']),
  // Book 4 · Barre chords
  C('F', [1, 3, 3, 2, 1, 1], 4),
  C('Fm', [1, 3, 3, 1, 1, 1], 4),
  C('Bm', [X, 2, 4, 4, 3, 2], 4),
  C('B', [X, 2, 4, 4, 4, 2], 4),
  C('Bb', [X, 1, 3, 3, 3, 1], 4, ['A#']),
  C('F#m', [2, 4, 4, 2, 2, 2], 4, ['Gbm']),
  C('F#', [2, 4, 4, 3, 2, 2], 4, ['Gb']),
  C('Gm', [3, 5, 5, 3, 3, 3], 4),
  C('Cm', [X, 3, 5, 5, 4, 3], 4),
  C('C#m', [X, 4, 6, 6, 5, 4], 4, ['Dbm']),
  C('Ab', [4, 6, 6, 5, 4, 4], 4, ['G#']),
  C('Bm7', [X, 2, 4, 2, 3, 2], 4),
];

const byName = new Map();
for (const c of CHORDS) {
  byName.set(c.name, c);
  for (const a of c.alias) byName.set(a, c);
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };

// Turns names like "Bb", "Em7", "Amin" into a chord object (or null if we can't build it).
export function findChord(raw) {
  if (!raw) return null;
  let n = raw.trim().replace('♭', 'b').replace('♯', '#');
  if (byName.has(n)) return byName.get(n);
  // enharmonic spellings of the root (A# = Bb)
  const m = n.match(/^([A-G])(#|b)?(.*)$/);
  if (!m) return null;
  let root = m[1] + (m[2] || '');
  const alt = FLAT[root] ? FLAT[root] : Object.keys(FLAT).find(k => FLAT[k] === root);
  if (alt && byName.has(alt + m[3])) return byName.get(alt + m[3]);
  if (byName.has(m[1] + (m[2] || '') + m[3].replace('min', 'm'))) return byName.get(m[1] + (m[2] || '') + m[3].replace('min', 'm'));
  return buildChord(n);
}

// ---------- Chords that aren't in the books (Gsus4, Fadd9, C#m7b5…) ----------
// The diagram is worked out from the chord's notes: it looks for the most comfortable shape
// in the first frets, with the root (or the slash bass) on the lowest string you play.
const QUALITY = {
  '': [0, 4, 7], 'M': [0, 4, 7], 'maj': [0, 4, 7], 'm': [0, 3, 7], 'min': [0, 3, 7], '5': [0, 7],
  '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10], 'min7': [0, 3, 7, 10], 'maj7': [0, 4, 7, 11], 'M7': [0, 4, 7, 11], 'mmaj7': [0, 3, 7, 11],
  '6': [0, 4, 7, 9], 'm6': [0, 3, 7, 9], 'sus2': [0, 2, 7], 'sus4': [0, 5, 7], 'sus': [0, 5, 7], '7sus4': [0, 5, 7, 10], '7sus': [0, 5, 7, 10],
  'add9': [0, 4, 7, 2], 'add2': [0, 4, 7, 2], 'madd9': [0, 3, 7, 2], 'add4': [0, 4, 7, 5], '9': [0, 4, 7, 10, 2], 'm9': [0, 3, 7, 10, 2], 'maj9': [0, 4, 7, 11, 2],
  '11': [0, 4, 7, 10, 5], '13': [0, 4, 7, 10, 9], 'dim': [0, 3, 6], 'o': [0, 3, 6], 'dim7': [0, 3, 6, 9], 'o7': [0, 3, 6, 9], 'm7b5': [0, 3, 6, 10],
  'aug': [0, 4, 8], '+': [0, 4, 8], '7#5': [0, 4, 8, 10], '7b9': [0, 4, 7, 10, 1], '7#9': [0, 4, 10, 3], '6/9': [0, 4, 7, 9, 2],
};
const pcOf = (letter, acc) => NOTE_NAMES.indexOf(FLAT[letter + (acc || '')] || (letter + (acc || '')));
const built = new Map();
export function buildChord(name) {
  if (built.has(name)) return built.get(name);
  let res = null;
  const m = name.match(/^([A-G])(#|b)?([^/]*)(?:\/([A-G])(#|b)?)?$/);
  if (m && QUALITY[m[3]] !== undefined) {
    const root = pcOf(m[1], m[2]);
    const iv = QUALITY[m[3]];
    const pcs = iv.map(i => (root + i) % 12);
    const must = new Set(iv.length >= 5 ? pcs.filter((_, i) => iv[i] !== 7) : pcs); // with 5 notes the fifth can go
    const bass = m[4] ? pcOf(m[4], m[5]) : root;
    if (m[4]) pcs.push(bass);
    const ok = new Set(pcs);
    // each string: muted, or a fret (0-9) that gives one of the chord's notes
    const opts = STRINGS.map(s => { const o = [X]; for (let f = 0; f <= 9; f++) if (ok.has((s.midi + f) % 12)) o.push(f); return o; });
    let best = null, bestCost = Infinity;
    const fr = new Array(6);
    const tryShape = () => {
      // played strings side by side: mutes only on the bass side (at most 2) or the high E
      const first = fr.findIndex(f => f !== X);
      const last = 5 - [...fr].reverse().findIndex(f => f !== X);
      if (first < 0 || first > 2 || last < 4 || fr.slice(first, last + 1).includes(X)) return;
      if ((STRINGS[first].midi + fr[first]) % 12 !== bass) return; // lowest note = root / bass
      if (must.size && ![...must].every(pc => fr.some((f, i) => f !== X && (STRINGS[i].midi + f) % 12 === pc))) return;
      const pressed = fr.filter(f => f > 0);
      const lo = pressed.length ? Math.min(...pressed) : 0;
      const span = pressed.length ? Math.max(...pressed) - lo : 0;
      if (span > 3) return;
      // fingers: a barre at the lowest fret counts as one finger
      const atLo = pressed.filter(f => f === lo).length;
      const fingers = pressed.length - (atLo > 1 ? atLo - 1 : 0);
      if (fingers > 4) return;
      const cost = pressed.reduce((x, y) => x + y, 0) + span * 2 + first * 1.5 + (5 - last) * 4 + (atLo > 1 ? 2 : 0) + (lo > 4 ? 4 : 0);
      if (cost < bestCost) { bestCost = cost; best = [...fr]; }
    };
    const walk = i => {
      if (i === 6) return tryShape();
      for (const f of opts[i]) { fr[i] = f; walk(i + 1); }
    };
    walk(0);
    if (best) res = { name, frets: best, book: 0, generated: true };
  }
  built.set(name, res);
  return res;
}

export const CHORD_TOKEN = /^\(?([A-G](#|b)?(m|maj|min|dim|aug|sus|add|\+)?\d*(\/[A-G](#|b)?)?)\)?$/;
export function isChordToken(t) { return CHORD_TOKEN.test(t); }

// Pitch classes (0..11) sounding in the chord, with repeats. Muted strings don't count.
export function pitchClasses(chord) {
  return chord.frets.flatMap((f, i) => f < 0 ? [] : [(STRINGS[i].midi + f) % 12]);
}
export function noteNames(chord) {
  return [...new Set(pitchClasses(chord))].map(p => NOTE_NAMES[p]);
}
// "x 3 2 0 1 0" for reading the shape as text
export const fretText = chord => chord.frets.map(f => f < 0 ? '×' : f).join(' ');

// ---------- SVG diagram ----------
export function diagramSVG(chord, size = 96) {
  if (!chord) return '';
  const n = STRINGS.length;
  const w = size * 1.1, h = size * 1.25;
  const padX = w * 0.14, padTop = h * 0.2, padBottom = h * 0.11;
  const gridW = w - padX * 2, nFrets = 5;
  const gridH = h - padTop - padBottom;
  const sx = gridW / (n - 1), fy = gridH / nFrets;
  const played = chord.frets.filter(f => f > 0);
  const maxF = Math.max(0, ...played);
  const minF = played.length ? Math.min(...played) : 0;
  const base = maxF > nFrets ? minF : 1; // first fret shown
  let s = `<svg class="diagram" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`;
  // nut, or the fret number when the shape is higher up the neck
  if (base === 1) s += `<rect x="${padX - 1}" y="${padTop - 4}" width="${gridW + 2}" height="4" class="dg-nut"/>`;
  else s += `<text x="${padX - 5}" y="${padTop + fy * 0.65}" font-size="${size * 0.12}" class="dg-lbl" text-anchor="end">${base}</text>`;
  for (let i = 0; i <= nFrets; i++) s += `<line x1="${padX}" y1="${padTop + i * fy}" x2="${padX + gridW}" y2="${padTop + i * fy}" class="dg-fret" stroke-width="1.2"/>`;
  for (let i = 0; i < n; i++) s += `<line x1="${padX + i * sx}" y1="${padTop}" x2="${padX + i * sx}" y2="${padTop + gridH}" class="dg-str" stroke-width="${1.6 - i * 0.12}"/>`;
  // barre: the lowest fret held across every string from the first one played to the high E
  const firstPlayed = chord.frets.findIndex(f => f >= 0);
  if (minF > 0 && chord.frets.filter(f => f === minF).length > 1 && chord.frets[firstPlayed] === minF && chord.frets[n - 1] === minF && chord.frets.slice(firstPlayed).every(f => f >= minF)) {
    const y = padTop + (minF - base + 0.5) * fy, r = size * 0.065;
    s += `<rect x="${padX + firstPlayed * sx - r}" y="${y - r}" width="${(n - 1 - firstPlayed) * sx + 2 * r}" height="${2 * r}" rx="${r}" class="dg-dot"/>`;
  }
  chord.frets.forEach((f, i) => {
    const x = padX + i * sx;
    if (f === 0) s += `<circle cx="${x}" cy="${padTop - 10}" r="${size * 0.032}" class="dg-open" stroke-width="1.3"/>`;
    else if (f < 0) {
      const r = size * 0.032, y = padTop - 10;
      s += `<path d="M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}" class="dg-mute" stroke-width="1.4"/>`;
    } else {
      const y = padTop + (f - base + 0.5) * fy;
      s += `<circle cx="${x}" cy="${y}" r="${size * 0.065}" class="dg-dot"/>`;
    }
  });
  STRINGS.forEach((st, i) => {
    s += `<text x="${padX + i * sx}" y="${h - 1}" font-size="${size * 0.085}" class="dg-lbl" text-anchor="middle">${st.name}</text>`;
  });
  return s + '</svg>';
}
