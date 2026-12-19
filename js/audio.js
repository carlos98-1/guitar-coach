// Microphone, note detection (tuner) and chord detection (practice and game).
// Everything runs in the browser: no audio is sent to any server.
import { CHORDS, pitchClasses, STRINGS } from './chords.js';
import { t } from './i18n.js';

let ctx = null, stream = null, analyser = null, timeBuf = null, freqBuf = null;
let users = 0;

// Several screens can ask for the microphone at once: it opens only once and is shared.
// If two ask at once while the browser asks for permission, they wait for the same opening.
let opening = null;
export async function startMic() {
  users++;
  try {
    if (!analyser) { opening = opening || openMic(); await opening; }
    else if (ctx.state === 'suspended') await ctx.resume().catch(() => { });
  } catch (e) { users = Math.max(0, users - 1); throw e; }
}
async function openMic() {
  const c = new (window.AudioContext || window.webkitAudioContext)();
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) { c.close(); opening = null; throw e; }
  opening = null;
  if (users === 0) { s.getTracks().forEach(t => t.stop()); c.close(); return; } // nobody wants it any more
  if (c.state === 'suspended') await c.resume().catch(() => { });
  ctx = c; stream = s;
  const src = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 8192;
  analyser.smoothingTimeConstant = 0.5;
  src.connect(analyser);
  timeBuf = new Float32Array(analyser.fftSize);
  freqBuf = new Float32Array(analyser.frequencyBinCount);
}

// A copy of the microphone sound for voice recognition (Whisper), already down at 16 kHz.
let taps = new Set(), tapNode = null;
const WORKLET = `class Tap extends AudioWorkletProcessor { process(i) { const c = i[0] && i[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; } } registerProcessor('tap', Tap);`;
export async function tapAudio(onChunk) {
  if (!analyser) throw new Error('mic');
  taps.add(onChunk);
  if (!tapNode) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url);
    tapNode = new AudioWorkletNode(ctx, 'tap');
    const ratio = ctx.sampleRate / 16000; let acc = 0, sum = 0, n = 0, out = [];
    tapNode.port.onmessage = e => {
      const x = e.data;
      for (let i = 0; i < x.length; i++) { // promedio simple = filtro + bajar a 16 kHz
        sum += x[i]; n++; acc += 1;
        if (acc >= ratio) { out.push(sum / n); acc -= ratio; sum = 0; n = 0; }
      }
      if (out.length >= 1600) { const chunk = Float32Array.from(out); out = []; taps.forEach(f => f(chunk)); }
    };
    ctx.createMediaStreamSource(stream).connect(tapNode);
    const mute = ctx.createGain(); mute.gain.value = 0; tapNode.connect(mute).connect(ctx.destination); // so Chrome processes it
  }
  return () => taps.delete(onChunk);
}

export function stopMic() {
  users = Math.max(0, users - 1);
  if (users > 0) return;
  stream?.getTracks().forEach(t => t.stop());
  ctx?.close();
  tapNode = null; taps = new Set();
  ctx = stream = analyser = null;
}

function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

// ---------- Nota (YIN simplificado) ----------
let pitchD = null, pitchC = null; // reused every frame (no new memory 60 times a second)
export function readPitch() {
  if (!analyser) return null;
  analyser.getFloatTimeDomainData(timeBuf);
  const level = rms(timeBuf);
  if (level < 0.008) return { level, freq: null };
  const sr = ctx.sampleRate;
  const N = 2048; // short window = fast response
  const buf = timeBuf.subarray(timeBuf.length - N * 2);
  const minLag = Math.floor(sr / 1000), maxLag = Math.floor(sr / 65); // 65 Hz (below drop D) – 1 kHz
  if (!pitchD || pitchD.length !== maxLag + 1) { pitchD = new Float32Array(maxLag + 1); pitchC = new Float32Array(maxLag + 1); }
  const d = pitchD;
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < N; i++) { const x = buf[i] - buf[i + lag]; s += x * x; }
    d[lag] = s;
  }
  // diferencia normalizada acumulada
  let run = 0;
  const cmnd = pitchC;
  cmnd[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) { run += d[lag]; cmnd[lag] = d[lag] * lag / (run || 1); }
  let tau = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (cmnd[lag] < 0.15) {
      while (lag + 1 <= maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;
      tau = lag; break;
    }
  }
  if (tau < 0) return { level, freq: null };
  // parabolic interpolation
  const a = cmnd[tau - 1] ?? cmnd[tau], b = cmnd[tau], c = cmnd[tau + 1] ?? cmnd[tau];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  const freq = sr / (tau + (Math.abs(shift) < 1 ? shift : 0));
  return { level, freq, clarity: 1 - b };
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function freqToNote(freq) {
  const midiF = 69 + 12 * Math.log2(freq / 440);
  const midi = Math.round(midiF);
  return { midi, name: NOTES[(midi % 12 + 12) % 12], octave: Math.floor(midi / 12) - 1, cents: (midiF - midi) * 100 };
}
export const midiToFreq = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------- Chord recognition ----------
// A guitar shape is a fixed set of notes WITH their octaves (an open C is C3 E3 G3 C4 E4).
// So instead of folding everything into 12 note names, the app compares the sound with the
// "comb" each shape should make: every string's note plus its harmonics (2×, 3×… the frequency),
// one value per semitone from C2 to E7. Comparing octaves tells Em from G, which plain
// note names mix up on a guitar. Common alternative shapes (G with 3 fingers, F mini barre…)
// count too, and a chord note that is clearly missing costs a few points.
const M0 = 36, M1 = 100; // semitones analysed: C2 … D#7
// other usual ways to play the same chord
const ALT_SHAPES = {
  G: [[3, 2, 0, 0, 3, 3], [3, -1, 0, 0, 0, 3]], C: [[3, 3, 2, 0, 1, 0]], Am: [[0, 0, 2, 2, 1, 0]],
  D: [[-1, 0, 0, 2, 3, 2]], F: [[-1, -1, 3, 2, 1, 1], [1, 0, 3, 2, 1, 1]], A: [[-1, 0, 2, 2, 2, -1]],
  Em: [[0, 2, 2, 0, 3, 0]], E: [[0, 2, 2, 1, 0, -1]], Dm: [[-1, 0, 0, 2, 3, 1]],
};
function comb(frets) {
  const t = new Float32Array(M1 - M0);
  frets.forEach((f, i) => {
    if (f < 0) return;
    const m = STRINGS[i].midi + f;
    for (let h = 1; h <= 6; h++) { // harmonics fade: the 2nd counts ~1/3, the 6th ~1/15
      const mm = Math.round(m + 12 * Math.log2(h));
      if (mm < M1) t[mm - M0] += 1 / h ** 1.5;
    }
  });
  let n = 0;
  for (let i = 0; i < t.length; i++) { t[i] = Math.sqrt(t[i]); n += t[i] * t[i]; }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < t.length; i++) t[i] /= n;
  return t;
}
const combs = new Map();
function chordCombs(chord) {
  let c = combs.get(chord);
  if (!c) { c = [chord.frets, ...(ALT_SHAPES[chord.name] || [])].map(comb); combs.set(chord, c); }
  return c;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Reads the microphone once: the semitone spectrum (for shapes), the 12 note names
// (to see which chord notes are missing) and whether it sounds like one single note.
let semis = null, chromaBuf = null, binSemi = null, binPc = null, binRate = 0;
export function readChroma() {
  if (!analyser) return null;
  analyser.getFloatTimeDomainData(timeBuf);
  const level = rms(timeBuf);
  analyser.getFloatFrequencyData(freqBuf);
  const sr = ctx.sampleRate, binHz = sr / analyser.fftSize;
  if (binRate !== sr) { // which semitone / note name each frequency bin belongs to (worked out once)
    binRate = sr; binSemi = new Int16Array(freqBuf.length); binPc = new Int8Array(freqBuf.length);
    for (let k = 0; k < freqBuf.length; k++) {
      const m = k ? Math.round(69 + 12 * Math.log2(k * binHz / 440)) : -1;
      binSemi[k] = m >= M0 && m < M1 ? m - M0 : -1;
      const f = k * binHz;
      binPc[k] = f >= 150 && f <= 1600 ? ((m % 12) + 12) % 12 : -1;
    }
    semis = new Float32Array(M1 - M0); chromaBuf = new Float32Array(12);
  }
  semis.fill(0);
  const chroma = new Float32Array(12);
  let lo = Infinity, hi = 0;
  for (let k = 1; k < freqBuf.length; k++) {
    const s = binSemi[k], p = binPc[k];
    if (s < 0 && p < 0) { if (s < 0 && k * binHz > 3000) break; continue; }
    const e = Math.pow(10, freqBuf[k] / 10); // energy (magnitude²)
    if (s >= 0) semis[s] += e;
    if (p >= 0) { chroma[p] += e; lo = Math.min(lo, k); hi = k; }
  }
  // fourth root of the energy: quiet strings still count next to a loud one
  let n = 0;
  for (let i = 0; i < semis.length; i++) { semis[i] = Math.sqrt(Math.sqrt(semis[i])); n += semis[i] * semis[i]; }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < semis.length; i++) semis[i] /= n;
  let max = 0;
  for (let i = 0; i < 12; i++) max = Math.max(max, chroma[i]);
  if (max > 0) for (let i = 0; i < 12; i++) chroma[i] /= max;
  return { level, chroma, semis, mono: monoScore(freqBuf, binHz, lo, hi) };
}

// Does it sound like ONE note (your voice, a single string) or several at once (a chord)?
// A single note brings harmonics that are exact multiples of it (f, 2f, 3f…), and those
// harmonics imitate a major chord. Returns how much of the energy one note and its harmonics
// explain: close to 1 = one note; low = a real chord.
function monoScore(db, binHz, lo, hi) {
  let top = -Infinity;
  for (let k = lo; k <= hi; k++) top = Math.max(top, db[k]);
  const peaks = [];
  for (let k = lo + 1; k < hi; k++) {
    const v = db[k];
    if (v < top - 30 || v < db[k - 1] || v < db[k + 1]) continue;
    const a = db[k - 1], c = db[k + 1], d = (a - c) / (2 * (a - 2 * v + c) || 1); // refine the peak's frequency
    const f = (k + Math.max(-0.5, Math.min(0.5, d))) * binHz, e = Math.pow(10, v / 10);
    const near = peaks.find(p => Math.abs(p.f - f) / f < 0.02);
    if (near) { if (e > near.e) { near.f = f; near.e = e; } } else peaks.push({ f, e });
  }
  if (peaks.length < 2) return 1;
  peaks.sort((x, y) => y.e - x.e);
  const P = peaks.slice(0, 10), total = P.reduce((t, p) => t + p.e, 0);
  const strong = P.filter(p => p.e > P[0].e * 0.1).map(p => p.f);
  const low = Math.min(...strong);
  let best = 0;
  for (const div of [1, 2, 3]) {
    const f0 = low / div;
    if (f0 < 78) continue; // lower than the low E string (and a D chord IS the harmonics of a low D): not a single note
    let ex = 0;
    for (const p of P) { const n = Math.round(p.f / f0); if (n >= 1 && Math.abs(p.f - n * f0) / p.f < 0.025) ex += p.e; }
    best = Math.max(best, ex / total);
  }
  return best;
}

// ---------- How picky chord recognition is ----------
// strict: almost never wrong, but you have to play cleanly.
// easy: accepts chords with a muted or buzzing string; it may mix up similar chords.
export const SENS = {
  estricta: { label: t('audio.sens.estricta'), score: 0.68, margin: 0.03, miss: 0.1, missPen: 0.06, minLevel: 0.014, hold: 12, mono: 0.94 },
  normal:   { label: t('audio.sens.normal'), score: 0.62, margin: 0.015, miss: 0.1, missPen: 0.05, minLevel: 0.012, hold: 9, mono: 0.96 },
  facil:    { label: t('audio.sens.facil'), score: 0.55, margin: 0.008, miss: 0.06, missPen: 0.03, minLevel: 0.007, hold: 5, mono: 0.975 },
};
const SENS_KEY = 'gc-sensitivity';
export const getSens = () => SENS[localStorage.getItem(SENS_KEY)] ? localStorage.getItem(SENS_KEY) : 'normal';
export const setSens = k => localStorage.setItem(SENS_KEY, k);
export const sens = () => SENS[getSens()];

// The notes of each chord, worked out once.
const chordInfoCache = new WeakMap();
function cinfo(c) {
  let i = chordInfoCache.get(c);
  if (!i) { const pcs = [...new Set(pitchClasses(c))]; i = { pcs, key: [...pcs].sort().join(','), power: pcs.length === 2 }; chordInfoCache.set(c, i); }
  return i;
}

// Returns the chord among the candidates that best matches what the mic hears.
export function detectChord(candidates = CHORDS, minLevel = sens().minLevel) {
  const S = sens();
  const r = readChroma();
  if (!r) return null;
  if (r.level < minLevel) return { level: r.level, chord: null };
  // one score per distinct set of notes (two shapes of C sound like the same chord)
  const bySet = new Map();
  for (const c of candidates) {
    const { key, pcs } = cinfo(c);
    let s = -1;
    for (const cb of chordCombs(c)) s = Math.max(s, dot(r.semis, cb));
    // a chord note that's clearly missing costs points (tells Am from Am7, F from Fmaj7…)
    let missing = 0;
    for (const pc of pcs) if (r.chroma[pc] < S.miss) missing++;
    s -= S.missPen * missing;
    if (!bySet.has(key) || bySet.get(key).s < s) bySet.set(key, { c, s });
  }
  const ranked = [...bySet.values()].sort((a, b) => b.s - a.s);
  const best = ranked[0]?.c, bestS = ranked[0]?.s ?? 0, second = ranked[1]?.s ?? 0;
  // one single note (singing, one string): not a chord. Guitar chords repeat notes in several
  // octaves and power chords (root + fifth) sound almost like one note with its harmonics,
  // so only a sound that is clearly ONE note is turned away.
  if (r.mono > (best && cinfo(best).power ? 0.985 : S.mono)) return { level: r.level, chord: null, mono: r.mono, single: true, score: bestS };
  // a power chord has only 2 notes, so it matches fewer harmonics: a lower bar, but a clearer lead
  const power = best && cinfo(best).power;
  const confident = power ? bestS > S.score - 0.1 && bestS - second > S.margin * 2 : bestS > S.score && bestS - second > S.margin;
  return { level: r.level, chord: confident ? best : null, score: bestS, margin: bestS - second, mono: r.mono };
}

export function sameSound(a, b) {
  if (!a || !b) return false;
  return cinfo(a).key === cinfo(b).key;
}

// ---------- Reference tone ----------
let toneCtx = null;
// The audio clock: to schedule sounds right on time (setTimeout lags on phones).
export function toneClock() {
  toneCtx = toneCtx || new (window.AudioContext || window.webkitAudioContext)();
  if (toneCtx.state === 'suspended') toneCtx.resume().catch(() => { });
  return toneCtx;
}
// at: when on the audio clock it should sound (0 = now)
export function playTone(freq, secs = 1.6, vol = 0.25, at = 0) {
  toneCtx = toneCtx || new (window.AudioContext || window.webkitAudioContext)();
  const t0 = Math.max(toneCtx.currentTime, at);
  const g = toneCtx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + secs);
  g.connect(toneCtx.destination);
  [1, 2, 3].forEach((h, i) => {
    const o = toneCtx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq * h;
    const hg = toneCtx.createGain();
    hg.gain.value = [1, 0.35, 0.15][i];
    o.connect(hg).connect(g);
    o.start(t0); o.stop(t0 + secs);
  });
}

// ---------- A chord played by the app (ear training) ----------
// Plucked string (Karplus-Strong): sounds like a real string, not a beep.
const OPEN_MIDI = STRINGS.map(s => s.midi); // E A D G B E
function pluck(ctx, freq, secs) {
  const sr = ctx.sampleRate, N = Math.max(2, Math.round(sr / freq));
  const buf = ctx.createBuffer(1, Math.round(sr * secs), sr), d = buf.getChannelData(0);
  const ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  let p = 0;
  for (let i = 0; i < d.length; i++) {
    const nx = (p + 1) % N;
    d[i] = ring[p];
    ring[p] = 0.5 * (ring[p] + ring[nx]) * 0.9965;
    p = nx;
  }
  return buf;
}
const pluckCache = new Map();
export function playChord(chord, { down = true, gap = 0.035, vol = 0.32, secs = 2.2 } = {}) {
  toneCtx = toneCtx || new (window.AudioContext || window.webkitAudioContext)();
  toneCtx.resume?.();
  const t0 = toneCtx.currentTime + 0.03;
  const order = down ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
  order.forEach((i, k) => {
    const f = chord.frets[i];
    if (f == null || f < 0) return;
    const midi = OPEN_MIDI[i] + f, key = midi + ':' + secs;
    if (!pluckCache.has(key)) pluckCache.set(key, pluck(toneCtx, 440 * Math.pow(2, (midi - 69) / 12), secs));
    const src = toneCtx.createBufferSource(); src.buffer = pluckCache.get(key);
    const g = toneCtx.createGain(); g.gain.value = vol;
    src.connect(g).connect(toneCtx.destination);
    src.start(t0 + k * gap);
  });
  return secs;
}

// A soft "ta-da" for achievements and stars: little bells going up (C-E-G-C) with a sparkle on top.
let fanCtx = null;
export function playFanfare() {
  try {
    fanCtx = fanCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (fanCtx.state === 'suspended') fanCtx.resume();
    const t0 = fanCtx.currentTime + 0.02;
    const out = fanCtx.createGain(); out.gain.value = 0.16; out.connect(fanCtx.destination);
    const bell = (midi, at, dur, vol) => {
      const f = 440 * 2 ** ((midi - 69) / 12);
      for (const [mult, v] of [[1, 1], [2, 0.32], [3.01, 0.12]]) { // fundamental + harmonics = a little bell's timbre
        const o = fanCtx.createOscillator(), g = fanCtx.createGain();
        o.type = 'sine'; o.frequency.value = f * mult;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * v, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
        o.connect(g).connect(out); o.start(at); o.stop(at + dur + 0.05);
      }
    };
    [72, 76, 79].forEach((m, i) => bell(m, t0 + i * 0.09, 0.55, 0.7));
    bell(84, t0 + 0.3, 1.3, 0.9);
    bell(91, t0 + 0.42, 0.9, 0.25);
  } catch { /* no audio: nothing happens */ }
}
