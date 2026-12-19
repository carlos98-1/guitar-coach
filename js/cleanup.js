// Tidies and fixes chord sheets that come from the internet (Ultimate Guitar or other pages):
//  1) fixed rules: spaces, sections ([Chorus], [Verse]…), progressions "C-G-Am", chords written in
//     Spanish (Do, Rem…), odd sharps (A# → Bb), backwards accents (canciòn → canción),
//     verse numbering ("1) Como…"), "# …" notes.
//  2) with LRCLIB's lyrics: fixes typos and completes cut-off lines,
//     without moving the chords.
// Everything happens on your device, with no artificial intelligence: they're rules you can read.
// The rules work with the original app's Spanish section names ([Coro], [Verso]…); sheet.js shows
// them in English. Only the messages for you come from the dictionary.
import { t as tr, tn as trn } from './i18n.js';

const CHORD = /^\(?[A-G](#|b)?(?:maj|min|m|M|dim|aug|sus|add|\+|°|ø|\d|b5|#5|b9|#9|#11|b13)*(?:\/[A-G](#|b)?)?\)?,?$/;
const FILLER = /^[-|x×\d.()]+$/i;
const isChordTok = t => CHORD.test(t);
const isChordLine = l => { const t = l.trim().split(/\s+/).filter(Boolean); return t.length > 0 && t.some(isChordTok) && t.every(x => isChordTok(x) || FILLER.test(x)); };
const isSection = l => /^\s*\[.*\]\s*$/.test(l);

// ---------- 1) reglas fijas ----------
const SECTIONS = [
  [/^(intro(ducci[oó]n)?)$/i, 'Intro'],
  [/^(coro|chorus|estribillo|refr[aá]n)$/i, 'Coro'],
  [/^(pre-?\s?coro|pre-?\s?chorus)$/i, 'Pre-coro'],
  [/^(verso|verse|estrofa)(\s*\d+)?$/i, 'Verso'],
  [/^(puente|bridge)$/i, 'Puente'],
  [/^(final|outro|ending|fin)$/i, 'Final'],
  [/^(solo|interludio|interlude|instrumental)$/i, 'Instrumental'],
  [/^(repeat chorus|repite (el )?coro|coro de nuevo|se repite el coro)$/i, 'Coro (otra vez)'],
];
function sectionOf(line) {
  const m = line.trim().match(/^#*\s*\[?\s*([^\]:]+?)\s*(?:(?:x|×)\s?(\d+))?\s*:?\s*\]?\s*:?$/i);
  if (!m) return null;
  const word = m[1].replace(/\s*(x|×)\s?\d+$/i, '').trim();
  const num = (m[1].match(/(?:x|×)\s?(\d+)$/i) || [])[1] || m[2];
  const verseN = word.match(/^(verso|verse|estrofa)\s*(\d+)$/i)?.[2];
  for (const [re, name] of SECTIONS) if (re.test(word)) return `[${name}${verseN ? ' ' + verseN : ''}${num ? ' ×' + num : ''}]`;
  return null;
}

const ES = { Do: 'C', Re: 'D', Mi: 'E', Fa: 'F', Sol: 'G', La: 'A', Si: 'B' };
const ES_TOK = /^(Do|Re|Mi|Fa|Sol|La|Si)(#|b)?(?:maj7|m7|sus[24]|add9|dim|aug|m|M|7|\+|6|9){0,4}$/; // {0,4}: no open-ended repetition, so odd texts can't make it hang
const FLAT = { 'A#': 'Bb', 'D#': 'Eb', 'G#': 'Ab' }; // the usual way to write them in chord sheets

// rewrites the tokens of a chord line without moving the columns
function mapTokens(line, fn) {
  let out = '', last = 0;
  for (const m of line.matchAll(/\S+/g)) {
    const nt = fn(m[0]);
    out += line.slice(last, m.index);
    if (out.length > m.index && nt !== m[0]) out += ' ';
    out += nt;
    last = m.index + m[0].length;
    // if the new one is shorter, pad it so the next ones don't shift
    if (nt.length < m[0].length) out += ' '.repeat(m[0].length - nt.length);
  }
  return out.trimEnd();
}

const graves = l => l.replace(/[àèìòù]/g, c => ({ à: 'á', è: 'é', ì: 'í', ò: 'ó', ù: 'ú' }[c])).replace(/[ÀÈÌÒÙ]/g, c => ({ À: 'Á', È: 'É', Ì: 'Í', Ò: 'Ó', Ù: 'Ú' }[c]));
const looksSpanish = text => {
  const w = text.toLowerCase().match(/[a-záéíóúñ]+/g) || [];
  const es = w.filter(x => /^(que|de|el|la|los|las|y|en|mi|tu|me|te|por|con|como|para|sin|más|amor|corazón|yo|no|se)$/.test(x)).length;
  return es / Math.max(w.length, 1) > 0.12;
};

export function cleanSheet(text = '') {
  const n = { espacios: 0, secciones: 0, progresiones: 0, acordes: 0, tildes: 0, numeros: 0, notas: 0 };
  let lines = text.replace(/\r/g, '').replace(/ /g, ' ').split('\n').map(l => {
    if (/\t/.test(l)) { n.espacios++; let o = ''; for (const c of l) o += c === '\t' ? ' '.repeat(8 - (o.length % 8)) : c; l = o; }
    return l.replace(/\s+$/, '');
  });
  const es = looksSpanish(text);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    const sec = !isChordLine(l) && sectionOf(l);
    if (sec) { if (sec !== l.trim()) n.secciones++; out.push(sec); continue; }
    // "# Note: …" → a separate note (doesn't count as a lyric line)
    const note = l.match(/^\s*#+\s*(.+)$/);
    if (note) { n.notas++; out.push(`[${(es ? graves(note[1]) : note[1]).replace(/[[\]]/g, '')}]`); continue; }
    // chords in Spanish: "Do  Rem  Sol7"
    const toks = l.trim().split(/\s+/).filter(Boolean);
    if (toks.length && toks.every(t => ES_TOK.test(t) || FILLER.test(t)) && toks.some(t => ES_TOK.test(t)) && (toks.length > 1 || /\s{2,}/.test(l) || /[#b7]|m$/.test(toks[0]))) {
      l = mapTokens(l, t => { const m = t.match(ES_TOK); return m ? ES[m[1]] + t.slice(m[1].length).replace(/^(#|b)?M(?!aj)/, '$1') : t; });
      n.acordes++;
    }
    // a progression on one line: "C-G-A#-F x2", "Am - F - C - G"
    const prog = l.trim().split(/\s*[-–—|,]\s*|\s+/).filter(Boolean);
    if (!isChordLine(l) && /[-–—|,]/.test(l) && prog.length > 1 && prog.every(t => isChordTok(t) || FILLER.test(t)) && prog.filter(isChordTok).length > 1) {
      l = prog.map(t => /^(x|×)\d+$/i.test(t) ? `(${t.replace('×', 'x')})` : t).join('   ');
      n.progresiones++;
    }
    if (isChordLine(l)) {
      const nl = mapTokens(l, t => t.replace(/^\(?([A-G]#)/, (m, k) => m.replace(k, FLAT[k] || k)));
      if (nl !== l) { n.acordes++; l = nl; }
      out.push(l);
      continue;
    }
    // lyrics: verse numbering "1) Como…" (and shift the chord above by the same amount)
    const num = l.match(/^(\s*\d+[).]\s+)(?=\S)/);
    if (num && !/^\s*\d+[).]\s+\d/.test(l)) {
      const k = num[1].length;
      l = l.slice(k); n.numeros++;
      const prev = out[out.length - 1];
      if (prev && isChordLine(prev)) out[out.length - 1] = prev.slice(0, k).trim() ? prev : prev.slice(k);
    }
    if (es) {
      const fixed = graves(l);
      if (fixed !== l) { n.tildes += [...l].filter((c, i) => c !== fixed[i]).length; l = fixed; }
    }
    out.push(l);
  }
  // no extra empty lines
  const joined = out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  return { text: joined, n };
}

// ---------- 2) lyrics fixed with LRCLIB ----------
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const wordsOf = s => norm(s).split(' ').filter(Boolean);
// small edit distance: "Iluvia" ~ "lluvia", "canciòn" ~ "canción"
function close(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 2 || Math.min(a.length, b.length) < 4) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
  {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // swapped letters: "sings" → "signs"
  }
  return d[a.length][b.length] <= (a.length > 6 ? 2 : 1);
}
function match(old, neu) {
  const A = wordsOf(old), B = wordsOf(neu);
  if (!A.length || !B.length) return { inOld: 0, sim: 0 };
  const hit = A.filter(w => B.some(x => close(w, x))).length;
  return { inOld: hit / A.length, sim: hit / Math.max(A.length, B.length) };
}

// lrc: [{t, text}] from LRCLIB. Fixes word by word (typos, missing accents)
// and completes the line only if it was cut off (the sheet's next line doesn't go on with those words).
// It doesn't change capitals, commas or different words: that may be another version of the song.
const SMS = { k: 'que', q: 'que', ke: 'que', xq: 'porque', pq: 'porque', porq: 'porque', tb: 'también', tmb: 'también', x: 'por', d: 'de', toy: 'estoy', pa: 'para' };
// the piece of LRCLIB's line that matches your line (in case your sheet splits it in two)
function sliceRef(ref, mine) {
  const R = [...ref.matchAll(/[\p{L}\p{N}']+/gu)], M = wordsOf(mine);
  if (!M.length || !R.length) return null;
  const rn = R.map(m => norm(m[0]));
  let s = rn.findIndex((w, k) => close(w, M[0]) && (M.length < 2 || close(rn[k + 1] || '', M[1])));
  if (s < 0) s = 0;
  const e = Math.min(R.length - 1, s + M.length - 1);
  if (!close(rn[e], M[M.length - 1])) return null;
  const end = R[e].index + R[e][0].length;
  return ref.slice(R[s].index, end + (/^[,.!?…]/.test(ref.slice(end)) ? 1 : 0));
}
const bare = w => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function fixLyrics(text, lrc) {
  if (!lrc?.length) return { text, fixed: 0 };
  const lines = text.split('\n');
  const lyricIdx = lines.map((l, i) => i).filter(i => lines[i].trim() && !isChordLine(lines[i]) && !isSection(lines[i]));
  let j = 0, fixed = 0;
  lyricIdx.forEach((i, n) => {
    const l = lines[i];
    let best = -1, bestM = null;
    // from the previous one: sometimes the sheet splits an LRCLIB line in two
    for (let k = Math.max(0, j - 1); k < Math.min(lrc.length, j + 8); k++) {
      const m = match(l, lrc[k].text);
      if (m.inOld >= 0.75 && m.inOld > (bestM?.inOld ?? 0)) { best = k; bestM = m; }
    }
    if (best < 0) return;
    j = best + 1;
    const ref = lrc[best].text.match(/[\p{L}\p{N}']+/gu) || [];
    // starts where your first word is (if your line is the second half)
    const mine = l.match(/[\p{L}\p{N}']+/gu) || [];
    const fit = k => mine.slice(0, 4).filter((w, d) => ref[k + d] && close(norm(w), norm(ref[k + d]))).length;
    let used = 0, changed = false;
    for (let k = 1; k < ref.length; k++) if (fit(k) > fit(used)) used = k;
    // ALL IN CAPITALS: take LRCLIB's line as is (same lyrics, written properly)
    const letters = l.replace(/[^\p{L}]/gu, '');
    if (letters.length > 6 && letters === letters.toUpperCase() && bestM.inOld >= 0.75) {
      const piece = sliceRef(lrc[best].text, l);
      if (piece) { lines[i] = l.match(/^\s*/)[0] + piece; fixed++; return; }
    }
    // 1) word by word, in order
    let first = true;
    let out = l.replace(/[\p{L}\p{N}']+/gu, w => {
      const isFirst = first; first = false;
      for (let k = used; k < Math.min(ref.length, used + 3); k++) {
        const r = ref[k];
        if (r.toLowerCase() === w.toLowerCase()) { used = k + 1; return w; }
        if (SMS[w.toLowerCase()] === r.toLowerCase()) { used = k + 1; changed = true; return /^\p{Lu}/u.test(w) ? r[0].toUpperCase() + r.slice(1) : r.toLowerCase(); }
        if (bare(w) === bare(r) && /[áéí]s$/i.test(r) && !/[áéí]s$/i.test(w)) { used = k + 1; return w; } // "quitas/quitás": another form, not a mistake
        if (close(norm(w), norm(r)) || (bare(w) === bare(r) && /[áéíóúñ]/i.test(r) && !/[áéíóúñ]/i.test(w))) {
          used = k + 1;
          if (bare(w) === bare(r) && /[áéíóúñ]/i.test(w)) return w; // it already had its accent
          const fixedW = /^\p{Lu}/u.test(w) && (isFirst || /^\p{Lu}/u.test(r)) ? r[0].toUpperCase() + r.slice(1) : (r === r.toUpperCase() && r.length > 1 ? r.toLowerCase() : r[0].toLowerCase() + r.slice(1));
          if (fixedW !== w) changed = true;
          return fixedW;
        }
      }
      return w;
    });
    // 2) cut-off line: words missing at the end and the sheet's next line doesn't start with them
    const rest = ref.slice(used);
    if (used >= ref.length - 4 && rest.length && used >= Math.ceil(ref.length * 0.6) && /[\p{L}]/u.test(out.trim().slice(-1)) && bestM.inOld >= 0.8) {
      const nextL = lyricIdx[n + 1] != null ? lines[lyricIdx[n + 1]] : '';
      if (!wordsOf(nextL).slice(0, 2).every((w, k) => close(w, norm(rest[k] || '')))) {
        const tail = lrc[best].text.slice(lrc[best].text.lastIndexOf(rest[0]));
        out = out.replace(/\s*$/, ' ') + tail.trim();
        changed = true;
      }
    }
    if (!changed) return;
    lines[i] = out;
    fixed++;
  });
  return { text: lines.join('\n'), fixed };
}

export function summary(n, fixed = 0) {
  const parts = [];
  if (fixed) parts.push(trn('cleanup.fixed', fixed));
  if (n.tildes) parts.push(trn('cleanup.accents', n.tildes));
  if (n.secciones) parts.push(trn('cleanup.sections', n.secciones));
  if (n.acordes) parts.push(trn('cleanup.chordLines', n.acordes));
  if (n.progresiones) parts.push(trn('cleanup.progressions', n.progresiones));
  if (n.numeros) parts.push(trn('cleanup.verseNumbers', n.numeros));
  if (n.notas) parts.push(trn('cleanup.notes', n.notas));
  if (n.espacios) parts.push(tr('cleanup.spaces'));
  return parts.length ? tr('cleanup.done', { parts: parts.join(' · ') }) : tr('cleanup.alreadyTidy');
}

// ---------- 3) is it complete? ----------
// Compares with LRCLIB's lyrics: how much of the song the sheet has, how many lines
// have chords and whether it's all in capitals. ok = it can be added without checking it.
export function sheetQuality(text, lrc) {
  const lines = text.split('\n');
  const lyric = lines.filter(l => l.trim() && !isChordLine(l) && !isSection(l));
  const chordLines = lines.filter(isChordLine).length;
  const chords = new Set(lines.filter(isChordLine).flatMap(l => l.trim().split(/\s+/).filter(isChordTok)));
  const reasons = [];
  let coverage = null;
  if (lrc?.length) {
    const mine = new Set(wordsOf(lyric.join(' ')));
    const uniq = [...new Map(lrc.map(x => [norm(x.text), x.text])).values()].filter(t => wordsOf(t).length >= 2);
    const cov = uniq.filter(t => { const w = wordsOf(t); return w.filter(x => mine.has(x)).length / w.length >= 0.6; }).length;
    coverage = uniq.length ? cov / uniq.length : null;
    if (coverage != null && coverage < 0.55) reasons.push(tr('cleanup.q.coverage', { pct: Math.round(coverage * 100) }));
  } else if (lyric.length < 10) reasons.push(trn('cleanup.q.lines', lyric.length));
  if (lyric.length && chordLines / lyric.length < 0.35) reasons.push(tr('cleanup.q.fewChords'));
  if (chords.size < 2) reasons.push(tr('cleanup.q.lessThan2'));
  const caps = lyric.filter(l => { const x = l.replace(/[^\p{L}]/gu, ''); return x.length > 6 && x === x.toUpperCase(); }).length;
  if (lyric.length && caps / lyric.length > 0.5) reasons.push(tr('cleanup.q.caps'));
  const score = (coverage ?? Math.min(1, lyric.length / 20)) + Math.min(1, chordLines / Math.max(lyric.length, 1)) * 0.5 - reasons.length * 0.2;
  return { ok: !reasons.length, reasons, coverage, lines: lyric.length, chords: chords.size, score };
}

// All together: tidies, fixes with LRCLIB and checks it's complete. Returns {text, msg, quality}.
export async function tidySheet(text, title = '', artist = '', lrc = undefined) {
  const c = cleanSheet(text);
  let fixed = 0, out = c.text;
  if (lrc === undefined && title) {
    try {
      const { fetchSyncedAll } = await import('./sheet.js');
      lrc = (await fetchSyncedAll(title, artist))[0]?.lrc || null;
    } catch { lrc = null; }
  }
  if (lrc) ({ text: out, fixed } = fixLyrics(out, lrc));
  return { text: out, msg: summary(c.n, fixed), changed: out !== text, quality: sheetQuality(out, lrc) };
}
