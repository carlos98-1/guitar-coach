// Short welcome guide: only the first time someone opens the app (no songs or chords yet).
import { state } from './store.js';
import { t } from './i18n.js';

const KEY = 'gc-bienvenida';
// The first song the guide suggests: a guitar classic, in its official video.
const FIRST_SONG = 'https://www.youtube.com/watch?v=6hzrDeceEKc';

const STEPS = [
  { icon: '🎵', title: t('welcome.mic.title'), text: t('welcome.mic.text'), btn: t('welcome.mic.btn'), act: 'mic' },
  { icon: '🎚️', title: t('welcome.tune.title'), text: t('welcome.tune.text'), btn: t('welcome.tune.btn'), act: '#/afinador' },
  { icon: '💾', title: t('welcome.data.title'), text: t('welcome.data.text'), btn: t('welcome.data.btn'), act: 'next' },
  { icon: '🎸', title: t('welcome.song.title'), text: t('welcome.song.text'), btn: t('welcome.song.btn'), act: 'song', other: t('welcome.song.other') },
];

export function maybeWelcome() {
  if (localStorage.getItem(KEY)) return;
  const fresh = !state.songs.length && !Object.keys(state.chords).length && !state.days.length;
  if (!fresh) { localStorage.setItem(KEY, '1'); return; } // you already use it: no need
  showWelcome();
}

export function showWelcome() {
  let i = 0;
  const box = document.createElement('div');
  box.className = 'welcome';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  document.body.appendChild(box);
  const close = () => { localStorage.setItem(KEY, '1'); box.remove(); };
  const draw = () => {
    const s = STEPS[i];
    box.innerHTML = `<div class="welcome-card">
      <button class="welcome-skip linkish small" data-skip>${t('welcome.skip')}</button>
      <div class="welcome-icon">${s.icon}</div>
      <h3>${s.title}</h3>
      <p>${s.text}</p>
      <div class="welcome-msg small" id="wMsg"></div>
      <button class="btn primary big" data-act>${s.btn}</button>
      ${s.other ? `<button class="btn ghost" data-other>${s.other}</button>` : ''}
      ${i < STEPS.length - 1 && s.act !== 'next' ? `<button class="btn ghost" data-next>${t('welcome.later')}</button>` : ''}
      <div class="welcome-dots">${STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
    </div>`;
    box.querySelector('[data-skip]').onclick = close;
    box.querySelector('[data-next]')?.addEventListener('click', () => { i++; draw(); });
    box.querySelector('[data-other]')?.addEventListener('click', () => { close(); location.hash = '#/editar/nueva'; });
    box.querySelector('[data-act]').onclick = async () => {
      if (s.act === 'mic') {
        try {
          const st = await navigator.mediaDevices.getUserMedia({ audio: true });
          st.getTracks().forEach(t => t.stop());
          i++; draw();
        } catch {
          box.querySelector('#wMsg').textContent = t('welcome.micError');
        }
        return;
      }
      if (s.act === 'song') return guideFirstSong(box, close);
      if (s.act === 'next') { i++; return draw(); }
      if (i < STEPS.length - 1) { location.hash = s.act; i++; draw(); box.classList.add('mini'); }
      else { close(); location.hash = s.act; }
    };
  };
  draw();
}

// Walks you through saving the first song: opens "New song" with the link already in, waits for
// the app to fill in name, artist and chord sheet, points at "Save" and ends once the song is saved.
function guideFirstSong(box, close) {
  sessionStorage.setItem('gc-compartido', FIRST_SONG); // "New song" takes it as if you had pasted it
  if (location.hash === '#/editar/nueva') dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/editar/nueva';
  box.classList.add('mini');
  const say = (icon, title, text, btn) => {
    box.innerHTML = `<div class="welcome-card">
      <button class="welcome-skip linkish small" data-skip>${t('welcome.skip')}</button>
      <div class="welcome-icon">${icon}</div><h3>${title}</h3><p>${text}</p>
      ${btn ? `<button class="btn primary" data-done>${btn}</button>` : ''}</div>`;
    box.querySelector('[data-skip]').onclick = stop;
    box.querySelector('[data-done]')?.addEventListener('click', stop);
  };
  let timer = 0, pulsed = null;
  function stop() { clearInterval(timer); removeEventListener('hashchange', onHash); pulsed?.classList.remove('coach-pulse'); close(); }
  function onHash() {
    if (!location.hash.startsWith('#/cancion/')) return;
    clearInterval(timer); pulsed?.classList.remove('coach-pulse');
    say('🎉', t('welcome.saved.title'), t('welcome.saved.text'), t('welcome.saved.btn'));
    setTimeout(() => document.querySelector('#stageBtn')?.classList.add('coach-pulse'), 600);
  }
  addEventListener('hashchange', onHash);
  say('🔎', t('welcome.finding.title'), t('welcome.finding.text'));
  let n = 0;
  timer = setInterval(() => {
    const btn = document.querySelector('#saveTop');
    if (btn && !btn.hidden && btn !== pulsed) {
      pulsed = btn; btn.classList.add('coach-pulse');
      btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
      say('👇', t('welcome.ready.title'), t('welcome.ready.text'));
    } else if (!pulsed && ++n > 60) { // 30 s without filling it in (no internet, for example)
      clearInterval(timer);
      say('🙈', t('welcome.slow.title'), t('welcome.slow.text'), t('welcome.slow.btn'));
    }
  }, 500);
}
