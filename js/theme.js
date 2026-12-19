// Estilo visual (4 propuestas) y modo claro/oscuro.
// ?estilo=x&modo=oscuro in the address previews a style without saving it.
import { t } from './i18n.js';
export const ESTILOS = {
  koa: { nombre: t('theme.estilo.koa'), fonts: 'family=Lexend:wght@600;700&family=Plus+Jakarta+Sans:wght@400;600;700;800' },
  lavanda: { nombre: t('theme.estilo.lavanda'), fonts: 'family=Fredoka:wght@500;600&family=Quicksand:wght@500;600;700' },
  marea: { nombre: t('theme.estilo.marea'), fonts: 'family=Lexend:wght@600;700&family=Plus+Jakarta+Sans:wght@400;600;700;800' },
  cuaderno: { nombre: t('theme.estilo.cuaderno'), fonts: 'family=Caveat+Brush&family=Atkinson+Hyperlegible:wght@400;700' },
  original: { nombre: t('theme.estilo.original'), fonts: '' },
};
// Layouts of each song's page (where the video, lyrics, chords and strumming go)
export const DISENOS = {
  actual: { nombre: t('theme.diseno.actual.nombre'), desc: t('theme.diseno.actual.desc') },
  estudio: { nombre: t('theme.diseno.estudio.nombre'), desc: t('theme.diseno.estudio.desc') },
  lado: { nombre: t('theme.diseno.lado.nombre'), desc: t('theme.diseno.lado.desc') },
  foco: { nombre: t('theme.diseno.foco.nombre'), desc: t('theme.diseno.foco.desc') },
  dock: { nombre: t('theme.diseno.dock.nombre'), desc: t('theme.diseno.dock.desc') },
};
const KE = 'gc-estilo', KM = 'gc-modo';
const q = new URLSearchParams(location.search);
const preview = q.has('estilo') || q.has('modo');

// Saved mode: 'claro' (light), 'oscuro' (dark) or 'auto' (the phone's or computer's). Unsaved: auto.
const dark = matchMedia('(prefers-color-scheme: dark)');
export const getMode = () => q.get('modo') || localStorage.getItem(KM) || 'auto';
const resolve = m => m === 'auto' ? (dark.matches ? 'oscuro' : 'claro') : m;
dark.addEventListener?.('change', () => { if (getMode() === 'auto') { document.documentElement.dataset.modo = resolve('auto'); applyMetaColor(); } });

export function applyTheme() {
  const estilo = ESTILOS[q.get('estilo')] ? q.get('estilo') : (localStorage.getItem(KE) || 'koa');
  const modo = resolve(getMode());
  const root = document.documentElement;
  root.dataset.estilo = ESTILOS[estilo] ? estilo : 'koa';
  root.dataset.modo = modo;
  root.dataset.diseno = DISENOS[q.get('diseno')] ? q.get('diseno') : (DISENOS[localStorage.getItem('gc-diseno')] ? localStorage.getItem('gc-diseno') : 'estudio');
  let link = document.getElementById('fonts');
  if (!link) { link = document.createElement('link'); link.id = 'fonts'; link.rel = 'stylesheet'; document.head.appendChild(link); }
  const f = ESTILOS[root.dataset.estilo].fonts;
  if (f) link.href = `https://fonts.googleapis.com/css2?${f}&display=swap`; else link.removeAttribute('href');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
}

export function setMode(m) {
  if (!preview) localStorage.setItem(KM, m);
  document.documentElement.dataset.modo = resolve(m);
  applyMetaColor();
}
export function setEstilo(e) { localStorage.setItem(KE, e); }
function applyMetaColor() {
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
}
