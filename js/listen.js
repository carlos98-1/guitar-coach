// Continuous listening: tells you every time you play a recognised chord.
// A "detection" = the chord sounds steady. Strumming the same chord several times in a row
// counts once; it counts again if you change chord or if there was a silence before.
import { startMic, stopMic, detectChord, sameSound, sens, SENS, getSens, setSens } from './audio.js';
import { CHORDS } from './chords.js';
import { t } from './i18n.js';

// Strictness picker (saved for the whole app)
const SENS_HELP = {
  estricta: t('listen.help.estricta'),
  normal: t('listen.help.normal'),
  facil: t('listen.help.facil'),
};
export const sensHTML = () => `<span class="sens-ctl"><details class="sens-info"><summary title="${t('listen.whatTitle')}">${t('listen.label')} <i>?</i></summary>
  <div class="sens-pop"><b>${t('listen.question')}</b>
  ${Object.entries(SENS).map(([k, v]) => `<p><b>${v.label}:</b> ${SENS_HELP[k] || ''}</p>`).join('')}<button type="button" class="btn sens-close">${t('listen.ok')}</button></div></details>${Object.entries(SENS).map(([k, v]) => `<button class="btn ${getSens() === k ? 'on' : ''}" data-sens="${k}" title="${SENS_HELP[k] || ''}">${v.label}</button>`).join('')}</span>`;
export function bindSens(root) {
  root.querySelectorAll('.sens-info').forEach(d => d.querySelector('.sens-close').onclick = () => d.open = false);
  root.querySelectorAll('[data-sens]').forEach(b => b.onclick = () => {
    setSens(b.dataset.sens);
    root.querySelectorAll('[data-sens]').forEach(x => x.classList.toggle('on', x === b));
  });
}

export function createListener({ onChord = () => { }, onFrame = () => { }, candidates = CHORDS } = {}) {
  let running = false, want = false, raf = 0, cand = null, hold = 0, lastCounted = null, silentSince = 0, rested = true, muteUntil = 0, paused = false, pauseShown = false, lastRun = 0;

  function loop() {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    if (paused) { // paused (for example while the video plays) nothing is analysed: saves battery
      if (!pauseShown) { pauseShown = true; hold = 0; cand = null; onFrame({ level: 0, chord: null, muted: true, quiet: true }); }
      return;
    }
    // at most 60 analyses a second, even on a 90 or 120 Hz screen
    if (now - lastRun < 15) return;
    lastRun = now;
    const r = detectChord(candidates);
    if (!r) return;
    const quiet = r.level < 0.01;
    if (quiet) { silentSince = silentSince || now; if (now - silentSince > 300) { rested = true; } }
    else silentSince = 0;
    const muted = paused || now < muteUntil;
    onFrame({ level: r.level, chord: muted ? null : r.chord, muted, quiet });
    if (muted || !r.chord) { hold = 0; cand = null; return; }
    if (cand && sameSound(cand, r.chord)) hold++; else { cand = r.chord; hold = 1; }
    if (hold === sens().hold) { // ~0.1–0.2 s steady, depending on the strictness
      if (rested || !sameSound(lastCounted, cand)) {
        lastCounted = cand; rested = false;
        onChord(cand, now);
      }
    }
  }

  return {
    async start() {
      if (running || want) return;
      want = true;
      try { await startMic(); } catch (e) { want = false; throw e; }
      if (!want) { stopMic(); return; } // you left while the browser was asking for permission
      running = true; rested = true; loop();
    },
    stop() { want = false; if (!running) return; cancelAnimationFrame(raf); stopMic(); running = false; },
    mute(ms) { muteUntil = performance.now() + ms; },
    pause(p) { paused = p; if (p) rested = true; else pauseShown = false; },
    get running() { return running; },
  };
}
