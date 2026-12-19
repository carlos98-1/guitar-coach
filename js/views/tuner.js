import { startMic, stopMic, readPitch, freqToNote, midiToFreq, playTone } from '../audio.js';
// Tunings, from the low string (6th) to the high one (1st). Chords and the chord books always
// use standard tuning; this only changes what the tuner aims for.
export const TUNINGS = {
  standard: { label: 'Standard · E A D G B E', midi: [40, 45, 50, 55, 59, 64] },
  dropd: { label: 'Drop D · D A D G B E', midi: [38, 45, 50, 55, 59, 64] },
  halfdown: { label: 'Half step down · E♭ A♭ D♭ G♭ B♭ E♭', midi: [39, 44, 49, 54, 58, 63] },
  openg: { label: 'Open G · D G D G B D', midi: [38, 43, 50, 55, 59, 62] },
  dadgad: { label: 'DADGAD', midi: [38, 45, 50, 55, 57, 62] },
};
const TUNING_KEY = 'gc-tuning';
const NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const strings = () => {
  const k = TUNINGS[localStorage.getItem(TUNING_KEY)] ? localStorage.getItem(TUNING_KEY) : 'standard';
  return TUNINGS[k].midi.map(midi => ({ midi, name: NAMES[midi % 12] }));
};
import { markPracticed, dailyPlan } from '../store.js';
import { keepAwake } from '../ui.js';
import { t, num } from '../i18n.js';

const pegsHTML = list => list.map((s, i) => `<button type="button" class="peg" data-i="${i}" aria-label="${t('tuner.pegAria', { note: s.name, n: list.length - i })}">${s.name}<small>${t('tuner.string', { n: list.length - i })}</small></button>`).join('');

export function renderTuner(el) {
  let STRINGS = strings();
  const curTuning = TUNINGS[localStorage.getItem(TUNING_KEY)] ? localStorage.getItem(TUNING_KEY) : 'standard';
  el.innerHTML = `
    <h2>${t('tuner.title')}</h2>
    <div class="card tuner">
      <div class="row" style="justify-content:center">
        <label class="row small" style="margin:0"><input type="checkbox" id="auto" checked> ${t('tuner.auto')}</label>
        <label class="row small" style="margin:0"><input type="checkbox" id="guided"> ${t('tuner.guided')}</label>
      </div>
      <label class="tuning-pick small">${t('tuner.tuning')}
        <select id="tuning">${Object.entries(TUNINGS).map(([k, v]) => `<option value="${k}" ${k === curTuning ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <div class="pegs" id="pegs">
        ${pegsHTML(STRINGS)}
      </div>
      <svg class="gauge" viewBox="0 0 300 170">
        <path d="M30 150 A120 120 0 0 1 270 150" fill="none" class="track" stroke-width="14" stroke-linecap="round"/>
        <path d="M137 32 A120 120 0 0 1 163 32" fill="none" class="zone" stroke-width="14"/>
        ${[-50, -25, 0, 25, 50].map(c => { const a = (c / 50) * 75 * Math.PI / 180; return `<text x="${150 + 140 * Math.sin(a)}" y="${150 - 140 * Math.cos(a) + 4}" class="tick" font-size="10" text-anchor="middle">${c > 0 ? '+' + c : c}</text>`; }).join('')}
        <line id="needle" x1="150" y1="150" x2="150" y2="34" class="needle" stroke-width="7" stroke-linecap="round" style="transition:transform .12s;transform-origin:150px 150px"/>
        <circle cx="150" cy="150" r="12" class="hub"/>
      </svg>
      <div class="note" id="note">–</div>
      <div class="freq" id="freq">${t('tuner.pluck')}</div>
      <div class="hint" id="hint"></div>
      <div class="tuned-all" id="tunedAll" hidden></div>
      <div class="row" style="justify-content:center;margin-top:14px">
        <button class="btn primary big" id="go">${t('tuner.micOn')}</button>
      </div>
      <p class="small muted" style="margin-top:14px">${t('tuner.help')}</p>
    </div>`;

  let pegs = [...el.querySelectorAll('.peg')];
  const $ = id => el.querySelector('#' + id);
  let running = false, starting = false, gen = 0, raf = 0, target = 0, okSince = 0, smoothCents = 0;
  // while the app plays a note the mic is ignored (otherwise it would tune to its own sound)
  let deafUntil = 0, wake = null;
  const deaf = secs => { deafUntil = Math.max(deafUntil, performance.now() + secs * 1000 + 250); okSince = 0; };
  const done = new Set();
  $('tuning').onchange = e => {
    localStorage.setItem(TUNING_KEY, e.target.value);
    STRINGS = strings(); done.clear(); target = 0; okSince = 0;
    $('pegs').innerHTML = pegsHTML(STRINGS);
    pegs = [...el.querySelectorAll('.peg')]; bindPegs(); paintPegs();
    $('tunedAll').hidden = true;
  };

  const bindPegs = () => pegs.forEach(p => p.onclick = () => {
    target = +p.dataset.i;
    $('auto').checked = false;
    playTone(midiToFreq(STRINGS[target].midi)); deaf(1.6);
    paintPegs();
  });
  bindPegs();
  $('guided').onchange = e => {
    if (e.target.checked) { $('auto').checked = false; target = 0; done.clear(); }
    paintPegs();
  };

  function paintPegs() {
    pegs.forEach((p, i) => {
      p.classList.toggle('current', i === target && !$('auto').checked);
      p.classList.toggle('ok', done.has(i));
    });
  }

  $('go').onclick = async () => {
    if (running) return stop();
    if (starting) return;
    starting = true; const g = ++gen;
    try { await startMic(); } catch { starting = false; $('freq').textContent = t('tuner.micError'); return; }
    starting = false;
    if (g !== gen) { stopMic(); return; } // you left while the browser was asking for permission
    running = true; wake = keepAwake(); $('go').textContent = t('tuner.micOff'); loop();
  };

  function loop() {
    raf = requestAnimationFrame(loop);
    if (performance.now() < deafUntil) return;
    const p = readPitch();
    if (!p || !p.freq) { $('hint').textContent = ''; return; }
    const auto = $('auto').checked;
    let i = target;
    if (auto) {
      // the string closest to the note you're playing
      const m = 69 + 12 * Math.log2(p.freq / 440);
      i = STRINGS.reduce((b, s, k) => Math.abs(s.midi - m) < Math.abs(STRINGS[b].midi - m) ? k : b, 0);
      target = i;
    }
    const s = STRINGS[i];
    const cents = 1200 * Math.log2(p.freq / midiToFreq(s.midi));
    if (Math.abs(cents) > 600) return; // too far off: probably something else
    smoothCents = smoothCents * 0.7 + cents * 0.3;
    const c = Math.max(-50, Math.min(50, smoothCents));
    $('needle').style.transform = `rotate(${(c / 50) * 75}deg)`;
    const n = freqToNote(p.freq);
    $('note').textContent = n.name.replace('#', '♯');
    $('freq').textContent = t('tuner.freq', { hz: num(p.freq, 1), note: s.name, target: num(midiToFreq(s.midi), 1) });
    const ok = Math.abs(smoothCents) <= 5;
    el.querySelector('.gauge').classList.toggle('in', ok);
    $('note').style.color = ok ? 'var(--good)' : Math.abs(smoothCents) < 20 ? 'var(--warn)' : 'var(--bad)';
    $('hint').innerHTML = ok ? `<span class="tuned-pill">✓ ${t('tuner.inTune')}</span>` : smoothCents < 0 ? t('tuner.tighten') : t('tuner.loosen');
    if (ok) {
      okSince = okSince || performance.now();
      if (performance.now() - okSince > 900 && !done.has(i)) {
        done.add(i);
        chime(done.size === STRINGS.length);
        if ($('guided').checked && i < STRINGS.length - 1) target = i + 1;
        if (done.size === STRINGS.length) allTuned();
      }
    } else okSince = 0;
    paintPegs();
  }

  // a short "ding" for each string in tune; a rising chord when all six are done
  function chime(final) {
    const notes = final ? [72, 76, 79, 84] : [84, 91];
    deaf(final ? 1.3 : 0.6);
    notes.forEach((m, k) => setTimeout(() => playTone(midiToFreq(m), final ? 0.9 : 0.35, 0.12), k * (final ? 110 : 90)));
  }
  let goTimer = 0;
  function allTuned() {
    markPracticed(0, 'tuned');
    const next = dailyPlan().find(x => x.href && x.href !== '#/afinador');
    const box = $('tunedAll'); box.hidden = false;
    box.innerHTML = `<b>🎉 ${t('tuner.allTuned')}</b>
      ${next ? `<p>${t('tuner.next', { text: next.text })}</p><div class="row" style="justify-content:center"><a class="btn primary" href="${next.href}">${t('tuner.go')} <span id="tunedCount">${t('tuner.in', { n: 5 })}</span> →</a><button class="btn" id="tunedStay">${t('tuner.stay')}</button></div>` : ''}`;
    if (!next) return;
    let n = 5;
    goTimer = setInterval(() => {
      n--; const c = el.querySelector('#tunedCount');
      if (!c) return clearInterval(goTimer);
      if (n <= 0) { clearInterval(goTimer); location.hash = next.href; } else c.textContent = t('tuner.in', { n });
    }, 1000);
    el.querySelector('#tunedStay').onclick = () => { clearInterval(goTimer); el.querySelector('#tunedCount').textContent = ''; el.querySelector('#tunedStay').remove(); };
  }

  function stop() {
    gen++; wake?.(); wake = null;
    clearInterval(goTimer);
    cancelAnimationFrame(raf);
    if (running) stopMic();
    running = false;
    $('go').textContent = t('tuner.micOn');
  }
  paintPegs();
  $('go').click(); // the mic turns on by itself when you open the tuner
  return stop; // called when you leave the screen
}
