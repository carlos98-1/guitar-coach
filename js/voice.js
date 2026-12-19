// Follows your voice: recognises what you sing and finds which lyric line you're on.
// First it uses Chrome's recogniser (fast, almost instant). If Chrome fails or doesn't
// understand you, it switches by itself to Whisper, which runs inside the browser (slower, but doesn't depend on Chrome).
import { startMic, stopMic, tapAudio } from './audio.js';
import { t } from './i18n.js';

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ' ]+/g, ' ');
const toks = s => norm(s).split(/\s+/).filter(w => w.length > 1);
const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b.slice(0, 4)) && b.startsWith(a.slice(0, 4))));

const ES = /\b(que|de|el|la|los|las|y|en|me|mi|tu|te|no|por|con|para|como|una|un|yo|se|lo)\b/g;
const EN = /\b(the|and|you|i|to|me|my|of|in|it|is|that|on|your|be|with|for|but|so|im)\b/g;
export function guessLang(text) {
  const t = norm(text);
  return (t.match(ES) || []).length >= (t.match(EN) || []).length ? 'es-ES' : 'en-US';
}

export const voiceSupported = () => typeof Worker !== 'undefined' && typeof AudioWorkletNode !== 'undefined' && typeof WebAssembly !== 'undefined';

// ---------- Whisper: one single "brain" per page, downloaded once ----------
const TINY = 'onnx-community/whisper-tiny', BASE = 'onnx-community/whisper-base';
// if your computer turned out slow with the medium model, that's remembered and the small one is used
let MODEL = matchMedia('(pointer: coarse)').matches || localStorage.getItem('gc-voz-modelo') === 'tiny' ? TINY : BASE;
let worker = null, ready = false, readyWaiters = [], progressCb = () => { };
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({ type: 'load', model: MODEL });
  worker.addEventListener('message', e => {
    const m = e.data;
    if (m.type === 'progress') progressCb(m);
    if (m.type === 'ready') { ready = true; localStorage.setItem(GOT, MODEL); readyWaiters.forEach(f => f()); readyWaiters = []; }
  });
  return worker;
}
// Releases the recogniser (about 100 MB of memory) when you leave the song. It stays stored in the
// browser, so next time it loads again without downloading.
export function releaseVoice() {
  if (!worker) return;
  worker.terminate(); worker = null; ready = false; readyWaiters = [];
}
// Was it ever downloaded? If not, ask first (it's tens of MB).
const GOT = 'gc-voz-bajado';
function okToDownload() {
  if (ready || localStorage.getItem(GOT) === MODEL) return true;
  const mb = MODEL === TINY ? 40 : 80;
  const saver = navigator.connection?.saveData ? '\n\n' + t('voice.saveData') : '';
  return confirm(t('voice.download', { mb }) + saver + '\n\n' + t('voice.downloadAsk'));
}
const whenReady = () => ready ? Promise.resolve() : new Promise(r => readyWaiters.push(r));

// Phrases Whisper "invents" when there's music or silence
const FAKE = /gracias por ver|subt[ií]tul|suscr[ií]b|amara\.org|thanks for watching|thank you for watching|^\W*$/i;

export function createVoiceFollower({ lines, lang, onLine, onState = () => { }, onHeard = () => { }, onLevel = () => { }, onSpeed = () => { } }) {
  const L = lines.map(l => toks(l.lyric));
  const language = lang.startsWith('es') ? 'spanish' : 'english';
  let on = false, pos = -1, misses = 0, untap = null, busy = false, fresh = 0, timer = 0, lastHeard = 0;
  const floors = []; let lastAudio = null, lastLoud = 0, engine = '', rec = null;
  const RING = 16000 * 6; const ring = new Float32Array(RING); let filled = 0;

  // score: how many of your last words appear in the line (the most recent count more)
  const score = (heard, k) => {
    const lw = L[k] || [];
    if (!lw.length) return 0;
    let s = 0;
    heard.forEach((w, i) => { if (lw.some(x => same(w, x))) s += 0.6 + 0.4 * (i / heard.length); });
    return s / Math.min(heard.length, Math.max(lw.length, 3));
  };
  function locate(text) {
    const heard = toks(text).slice(-8);
    if (heard.length < 2) return;
    const from = pos < 0 ? 0 : Math.max(0, pos - 1), to = pos < 0 ? L.length : Math.min(L.length, pos + 7);
    let best = -1, bs = 0;
    for (let k = from; k < to; k++) {
      const s = score(heard, k) - (pos >= 0 ? Math.abs(k - pos - 1) * 0.03 : 0); // preferir avanzar
      if (s > bs) { bs = s; best = k; }
    }
    if (best >= 0 && bs >= 0.45) { misses = 0; if (best !== pos) { pos = best; onLine(lines[best].idx, bs); } return; }
    if (++misses >= 3) { // lost: look in the whole song
      misses = 0;
      for (let k = 0; k < L.length; k++) { const s = score(heard, k); if (s > bs) { bs = s; best = k; } }
      if (best >= 0 && bs >= 0.6 && best !== pos) { pos = best; onLine(lines[best].idx, bs); }
    }
  }

  function onChunk(c) {
    let e = 0; for (let i = 0; i < c.length; i++) e += c[i] * c[i];
    const lv = Math.sqrt(e / c.length);
    onLevel(lv); // for the volume bar
    // your room's background noise: the lowest level of the last few seconds
    floors.push(lv); if (floors.length > 80) floors.shift();
    if (lv > 0.0005 && lv > Math.min(...floors) * 2.5) lastLoud = Date.now();
    if (c.length >= RING) { ring.set(c.subarray(c.length - RING)); filled = RING; }
    else { ring.copyWithin(0, c.length); ring.set(c, RING - c.length); filled = Math.min(RING, filled + c.length); }
    fresh += c.length;
  }
  const rms = (a, from) => { let s = 0; for (let i = from; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, a.length - from)); };
  const times = [];
  const onText = e => {
    const m = e.data;
    if (m.type === 'text' && m.ms) {
      times.push(m.ms); if (times.length > 4) times.shift();
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      onSpeed(avg);
      // too slow (> 2.5 s per pass): switch to the small model (~40 MB, much faster)
      if (times.length >= 3 && avg > 2500 && MODEL === BASE) {
        MODEL = TINY; localStorage.setItem('gc-voz-modelo', 'tiny');
        worker.terminate(); worker = null; ready = false; busy = false; times.length = 0;
        onState(t('voice.slow'), 'on');
        getWorker().addEventListener('message', onText);
        whenReady().then(() => on && onState(t('voice.listeningLight'), 'on'));
        return;
      }
    }
    if (m.type === 'error') { busy = false; onState(t('voice.failed', { msg: m.message }), 'on'); return; }
    if (m.type !== 'text') return;
    busy = false;
    if (!on) return;
    if (FAKE.test(m.text)) { onHeard('…'); return; } // it tried but understood nothing
    lastHeard = Date.now();
    onHeard(m.text.split(/\s+/).slice(-6).join(' '));
    locate(m.text);
  };
  function tick() {
    if (!on || engine !== 'whisper' || !ready || busy) return;
    if (fresh < 16000 * 1.2 || filled < 16000 * 2) return;  // wait for ~1.2 s of new audio
    const win = ring.slice(RING - Math.min(filled, 16000 * 4)); // last 4 s
    // is there a voice? compared with your room's background noise, not a fixed number
    // (your microphone may come in very quiet: it has no automatic volume control)
    const floor = floors.length ? Math.min(...floors) : 0;
    if (rms(win, win.length - 16000 * 2) < Math.max(0.0002, floor * 1.6)) { fresh = 0; return; }
    // raise the volume for Whisper
    let peak = 0; for (let i = 0; i < win.length; i++) { const a = Math.abs(win[i]); if (a > peak) peak = a; }
    const gain = Math.min(300, 0.9 / (peak || 1));
    for (let i = 0; i < win.length; i++) win[i] *= gain;
    lastAudio = win.slice(); // for "Hear what reached me"
    fresh = 0; busy = true;
    worker.postMessage({ type: 'run', audio: win, language }, [win.buffer]);
  }

  // ---------- 1) Chrome's recogniser: answers while you sing ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ANDROID = /Android/i.test(navigator.userAgent);
  // the app's own microphone (for Whisper and the volume bar)
  let micOpen = false;
  async function openTap() {
    try { await startMic(); micOpen = true; untap = await tapAudio(onChunk); return true; }
    catch { closeTap(); return false; }
  }
  function closeTap() { untap?.(); untap = null; if (micOpen) stopMic(); micOpen = false; }
  function startChrome() {
    engine = 'chrome';
    const r = rec = new SR();
    r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = e => {
      if (rec !== r) return;
      const t = e.results[e.results.length - 1][0].transcript;
      lastHeard = Date.now();
      onHeard(t.trim().split(/\s+/).slice(-6).join(' '));
      locate(t);
    };
    r.onerror = e => {
      if (rec !== r || e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'not-allowed') { on = false; onState(t('voice.notAllowed'), 'off'); return; }
      startWhisper(); // red, idioma no disponible, etc.
    };
    r.onend = () => { if (on && rec === r) try { r.start(); } catch { } };
    try { r.start(); } catch { startWhisper(); }
  }
  // ---------- 2) Whisper, if Chrome doesn't work ----------
  async function startWhisper() {
    if (engine === 'whisper' || engine === 'none') return;
    if (rec) { const r = rec; rec = null; try { r.abort(); } catch { } }
    if (!micOpen && !(await openTap())) { engine = 'none'; onState(t('voice.noMic'), 'off'); return; }
    if (!okToDownload()) { engine = 'none'; onState(t('voice.none'), 'off'); return; }
    engine = 'whisper';
    const w = getWorker();
    w.addEventListener('message', onText);
    progressCb = m => on && onState(t('voice.ownProgress', { mb: m.mb, pct: m.pct }), 'on');
    if (!ready) onState(t('voice.ownPreparing'), 'on');
    await whenReady();
    if (on && engine === 'whisper') { lastHeard = Date.now(); onState(t('voice.listeningOwn'), 'on'); }
  }

  return {
    async start() {
      if (on) return;
      on = true; lastHeard = Date.now(); engine = '';
      const chrome = SR && localStorage.getItem('gc-voz-motor') !== 'whisper';
      // On Android, if the app opens its own microphone at the same time as Chrome's recogniser,
      // the two clash: Chrome understands late or fails. There the whole microphone is left to Chrome.
      if (!(chrome && ANDROID)) {
        if (!(await openTap())) { on = false; onState(t('voice.noMic'), 'off'); return; }
      }
      if (!on) { closeTap(); return; }
      if (chrome) {
        startChrome();
        onState(t('voice.listening'), 'on');
      } else startWhisper();
      timer = setInterval(() => {
        tick();
        const quiet = Date.now() - lastHeard;
        // Chrome returns nothing although the bar shows you're singing: switch to Whisper
        if (on && engine === 'chrome' && quiet > 12000 && Date.now() - lastLoud < 3000) startWhisper();
        if (on && engine === 'whisper' && ready && quiet > 20000) onState(t('voice.cantUnderstand'), 'on');
      }, 250);
    },
    stop() {
      if (!on) return;
      on = false; clearInterval(timer);
      if (rec) { const r = rec; rec = null; try { r.abort(); } catch { } }
      worker?.removeEventListener('message', onText);
      closeTap();
      onState('', '');
    },
    setPos(idx) { const k = lines.findIndex(l => l.idx === idx); if (k >= 0) pos = k; },
    get on() { return on; },
    lastAudio: () => lastAudio,
  };
}
