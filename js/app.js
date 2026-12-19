import { streak, applyFreezes, state, mergeState } from './store.js';
import { initSync } from './sync.js';
import { VERSION } from './version.js';
// Each screen loads when you open it.
const V = {
  home: () => import('./views/home.js'),
  tuner: () => import('./views/tuner.js'),
  songs: () => import('./views/songs.js'),
  chords: () => import('./views/chords.js'),
  game: () => import('./views/game.js'),
};

import { icon } from './icons.js';
import { toast } from './ui.js';
import { maybeWelcome } from './welcome.js';
import { playFanfare } from './audio.js';
import { setMode, getMode } from './theme.js';
import { t, tn, translateDom } from './i18n.js';
import { bridgeURL, setBridgeURL } from './config.js';

const view = document.getElementById('view');
// height of the top bar: fixed bars (microphone) stick right under it
const setTopbarH = () => document.documentElement.style.setProperty('--topbar-h', document.querySelector('.topbar').offsetHeight + 'px');
setTopbarH(); addEventListener('resize', setTopbarH);
let cleanup = null;

translateDom();
// Settings gear (top right): light/dark/automatic, the search server and the version
function showNews() {
  localStorage.setItem('gc-version', VERSION); gear.classList.remove('new');
  const box = document.createElement('div'); box.className = 'welcome'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.innerHTML = `<div class="welcome-card news-card">
    <button class="welcome-skip linkish small" data-close>${t('version.close')}</button>
    <div class="welcome-icon">🎉</div><h3>${t('version.newsTitle', { v: VERSION })}</h3>
    <ul>${[t('version.news.1'), t('version.news.2'), t('version.news.3'), t('version.news.4')].map(x => `<li>${x}</li>`).join('')}</ul>
    <a class="small" href="https://github.com/carlos98-1/guitar-coach/blob/main/CHANGELOG.md" target="_blank" rel="noopener">${t('version.all')}</a></div>`;
  box.onclick = e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); };
  document.body.appendChild(box); box.querySelector('[data-close]').focus();
}
const gear = document.getElementById('gear');
gear.innerHTML = icon('tuerca');
gear.title = t('settings.open');
{
  const seen = localStorage.getItem('gc-version');
  if (seen && seen !== VERSION) gear.classList.add('new'); // updated: a dot until you look at what's new
  if (!seen) localStorage.setItem('gc-version', VERSION);
}
function openSettings() {
  if (document.getElementById('settingsPop')) return closeSettings();
  const seg = (name, opts, cur) => `<div class="segctl" role="radiogroup" aria-label="${t('settings.mode')}">${opts.map(([v, l, ln]) =>
    `<button type="button" role="radio" data-${name}="${v}" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}"${ln ? ` lang="${ln}"` : ''}>${l}</button>`).join('')}</div>`;
  const pop = document.createElement('div');
  pop.id = 'settingsPop'; pop.className = 'settings-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', t('settings.title'));
  pop.innerHTML = `
    <h4>${t('settings.mode')}</h4>${seg('mode', [['claro', `${icon('sol')} ${t('settings.light')}`], ['oscuro', `${icon('luna')} ${t('settings.dark')}`], ['auto', t('settings.auto')]], getMode())}
    <p class="small muted settings-hint">${t('settings.autoHint')}</p>
    <h4>${t('settings.bridge')}</h4>
    <input type="url" class="settings-bridge" id="bridgeIn" placeholder="https://guitar-coach-bridge.….workers.dev" value="${bridgeURL().replace(/"/g, '&quot;')}" autocomplete="off" autocapitalize="off" spellcheck="false">
    <p class="small muted settings-hint">${t('settings.bridgeHint')}</p>
    <button type="button" class="settings-ver" data-news><span>${t('settings.version')} <b>${VERSION}</b></span><span class="linkish">${t('version.title')}${gear.classList.contains('new') ? ' <i class="dotnew-inline"></i>' : ''}</span></button>`;
  pop.onclick = e => {
    const m = e.target.closest('[data-mode]');
    if (m) { setMode(m.dataset.mode); pop.querySelectorAll('[data-mode]').forEach(b => { const on = b === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
    if (e.target.closest('[data-news]')) { closeSettings(); showNews(); }
  };
  pop.querySelector('#bridgeIn').onchange = e => { setBridgeURL(e.target.value); toast(e.target.value.trim() ? t('settings.bridgeSaved') : t('settings.bridgeOff')); };
  document.body.appendChild(pop);
  gear.setAttribute('aria-expanded', 'true');
  setTimeout(() => { document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esc); });
  pop.querySelector('[aria-checked="true"]')?.focus();
}
const outside = e => { if (!e.target.closest?.('#settingsPop, #gear')) closeSettings(); };
const esc = e => { if (e.key === 'Escape') { closeSettings(); gear.focus(); } };
function closeSettings() {
  document.getElementById('settingsPop')?.remove(); gear.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc);
}
gear.onclick = openSettings;
addEventListener('hashchange', closeSettings);
initSync({ get: () => JSON.stringify(state), merge: obj => mergeState(obj), refresh: () => { applyFreezes(); route(); } });
// texts the CSS shows (content: var(--t-…))
document.documentElement.style.setProperty('--t-paused', JSON.stringify(t('app.css.paused')));
const TABS = [['inicio', 'hoy', t('app.tab.home')], ['afinador', 'afinador', t('app.tab.tuner')], ['canciones', 'canciones', t('app.tab.songs')], ['acordes', 'acordes', t('app.tab.chords')], ['juego', 'juego', t('app.tab.game')]];
document.getElementById('tabbar').innerHTML = TABS.map(([t, i, l]) => `<a href="#/${t}" data-tab="${t}">${icon(i)}${l}</a>`).join('');

const routes = [
  [/^inicio$/, 'home', (v, m) => v.renderHome(view), 'inicio'],
  [/^afinador$/, 'tuner', v => v.renderTuner(view), 'afinador'],
  [/^canciones$/, 'songs', v => v.renderSongList(view), 'canciones'],
  [/^cancion\/(.+)$/, 'songs', (v, m) => v.renderSong(view, m[1]), 'canciones'],
  [/^editar\/(.+)$/, 'songs', (v, m) => v.renderEditor(view, m[1]), 'canciones'],
  [/^acordes$/, 'chords', v => v.renderChordBooks(view), 'acordes'],
  [/^acordes\/(.+)$/, 'chords', (v, m) => v.renderChordBooks(view, decodeURIComponent(m[1])), 'acordes'],
  // #/juego, #/juego/oido, #/juego/reloj/do, #/juego/reloj/song-x/memoria
  [/^juego(?:\/([a-z]+))?(?:\/([^/]+))?(?:\/(memoria))?$/, 'game', (v, m) => v.renderGame(view, m[1], m[2] && decodeURIComponent(m[2]), m[3]), 'juego'],
];

const paintStreak = () => {
  const n = streak();
  document.getElementById('streak').textContent = n ? tn('app.streak', n) : '';
};
let routeGen = 0;
async function route() {
  const g = ++routeGen;
  const path = location.hash.replace(/^#\/?/, '') || 'inicio';
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  const prevScroll = route.last === path ? scrollY : 0;
  route.last = path;
  applyFreezes(); paintStreak();
  let [re, mod, fn, tab] = routes.find(([re]) => re.test(path)) || routes[0];
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  let v;
  try { v = await V[mod](); }
  catch { if (g === routeGen) view.innerHTML = `<p class="card">${t('app.loadError')}</p>`; return; }
  if (g !== routeGen) return; // you asked for another screen while this one loaded
  cleanup = fn(v, path.match(re));
  window.scrollTo(0, prevScroll);
}

window.addEventListener('hashchange', route);
window.addEventListener('racha', paintStreak);

// Big notices: achievements, streak protectors
const queue = [];
let showing = false;
function nextAnnounce() {
  if (showing || !queue.length) return;
  showing = true;
  const a = queue.shift();
  const n = document.createElement('div');
  n.className = 'announce';
  n.innerHTML = `<span class="announce-icon">${a.icon}</span><div><b></b><small></small></div>`;
  n.querySelector('b').textContent = a.title; n.querySelector('small').textContent = a.text;
  document.body.appendChild(n);
  requestAnimationFrame(() => n.classList.add('in'));
  if (a.sound !== false && document.visibilityState === 'visible') playFanfare();
  const close = () => { n.classList.remove('in'); setTimeout(() => { n.remove(); showing = false; nextAnnounce(); }, 350); };
  n.onclick = close; setTimeout(close, 4200);
}
window.addEventListener('anuncio', e => { queue.push(e.detail); nextAnnounce(); });
// Sharing from another app (YouTube, the browser) to the installed app opens "New song" with the link
{
  const qp = new URLSearchParams(location.search);
  const shared = ['url', 'text', 'title'].map(k => qp.get(k) || '').join(' ');
  const link = shared.match(/https?:\/\/\S+/)?.[0];
  if (link) {
    sessionStorage.setItem('gc-compartido', link);
    history.replaceState(null, '', location.pathname + '#/editar/nueva');
  }
}
route();
maybeWelcome();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
}
