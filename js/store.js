// State saved in the browser (localStorage). It can be exported/imported as a backup.
import { SEED_SONGS, SEED_VERSION } from './seed.js';
import { CHORDS, findChord } from './chords.js';
import { parseSheet } from './sheet.js';
import { t, tn, num } from './i18n.js';
import { changed as syncChanged } from './sync.js';

const KEY = 'gc-state-v1';
const DAY = 86400000;

export const STATUSES = [
  { id: 'por-comenzar', label: t('store.status.por-comenzar') },
  { id: 'en-proceso', label: t('store.status.en-proceso') },
  { id: 'puliendo', label: t('store.status.puliendo') },
  { id: 'aprendida', label: t('store.status.aprendida') },
];
export const statusLabel = id => STATUSES.find(s => s.id === id)?.label || id;

function fresh() {
  return {
    songs: structuredClone(SEED_SONGS), chords: {}, days: [], records: {}, log: [], seedVersion: SEED_VERSION,
    timeRecords: {}, earRecords: {}, changes: {}, daily: {}, achievements: {}, freezes: 0, frozen: [], freezeWeeks: [],
    deleted: {}, // song id → when it was deleted (so sync doesn't bring it back)
    mod: 0,      // last time anything was saved on this device
  };
}

export const state = load();

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) return migrate({ ...fresh(), seedVersion: 1, ...JSON.parse(raw) });
  } catch {
    // damaged data: before starting again a copy is kept, so nothing is lost
    if (raw) try { localStorage.setItem(KEY + '-damaged-' + new Date().toISOString().slice(0, 10), raw); } catch { }
    setTimeout(() => announce({ icon: '⚠️', title: t('store.damaged.title'), text: t('store.damaged.text') }), 800);
  }
  return fresh();
}
// If the app brings new data (links, chord sheets), it fills them in without overwriting what you edited.
function migrate(st) {
  if (st.seedVersion >= SEED_VERSION) return st;
  for (const seed of SEED_SONGS) {
    const mine = st.songs.find(x => x.id === seed.id);
    if (!mine) continue;
    for (const k of ['youtube', 'tabUrl', 'sheet', 'notes']) if (!mine[k] && seed[k]) mine[k] = seed[k];
    // (kept from the original app's seed data; the seed list is empty in Guitar Coach)
    if (mine.id === 'prometiste' && /lMi4QmNHSDg/.test(mine.youtube || '')) { mine.youtube = seed.youtube; mine.offset = 0; }
  }
  st.seedVersion = SEED_VERSION;
  localStorage.setItem(KEY, JSON.stringify(st));
  return st;
}
// Saving writes the WHOLE state: grouped into a single write every ~0.8 s
// (the game used to save on every chord), and written at once if the app goes to the background.
let saveTimer = 0, saveWarned = false;
export function save() { if (!saveTimer) saveTimer = setTimeout(saveNow, 800); }
// Each song keeps when it last changed (song.mod), so sync knows which copy is newer.
const songSnap = new Map();
const songKey = s => JSON.stringify({ ...s, mod: 0 });
state.songs.forEach(s => songSnap.set(s.id, songKey(s)));
function stampSongs() {
  const now = Date.now();
  for (const s of state.songs) {
    const k = songKey(s);
    if (songSnap.get(s.id) !== k) { if (songSnap.has(s.id) || !s.mod) s.mod = now; songSnap.set(s.id, k); }
  }
}
export function saveNow() {
  clearTimeout(saveTimer); saveTimer = 0;
  stampSongs(); state.mod = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); syncChanged(); return; }
  catch { /* no space left: trim the history and try again */ }
  try { state.log = state.log.slice(-300); localStorage.setItem(KEY, JSON.stringify(state)); syncChanged(); }
  catch {
    if (saveWarned) return; saveWarned = true;
    announce({ icon: '⚠️', title: t('store.cantSave.title'), text: t('store.cantSave.text'), sound: false });
  }
}
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow();
  else applyFreezes(); // the app may have stayed open from one day to the next
});
// ask the browser not to delete the data for lack of use (Safari deletes it after 7 days)
navigator.storage?.persist?.().catch(() => { });

// local date (not UTC): playing at 11 pm counts for today
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => ymd(new Date());
const dayBefore = (s, n = 1) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - n); return ymd(d); };
// week from Monday to Sunday: that week's Monday identifies the week
const weekOf = s => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };

// ---------- Streak ----------
export function markPracticed(minutes = 0, what = '') {
  const d = today();
  applyFreezes(); // before counting today: if days were missed, a protector covers them
  if (!state.days.includes(d)) { state.days.push(d); weeklyGoalCheck(); }
  if (what) state.log.push({ at: Date.now(), what, minutes });
  if (state.log.length > 2000) state.log = state.log.slice(-2000);
  save();
  checkAchievementsSoon();
  window.dispatchEvent(new Event('racha'));
}
export function streak() {
  const set = new Set([...state.days, ...state.frozen]);
  let n = 0, t = today();
  if (!set.has(t)) t = dayBefore(t); // today doesn't count yet, it doesn't break the streak
  while (set.has(t)) { n++; t = dayBefore(t); }
  return n;
}

// ---------- Streak protector ----------
// Weekly goal: play 4 days of the week (Monday to Sunday). Each week done gives 1 protector (2 at most).
// If you skip a day, a protector covers that day and the streak goes on.
export const WEEK_GOAL = 4, MAX_FREEZES = 2;
export function weekProgress() {
  const w = weekOf(today());
  return { days: state.days.filter(d => weekOf(d) === w).length, goal: WEEK_GOAL, earned: state.freezeWeeks.includes(w) };
}
function weeklyGoalCheck() {
  const p = weekProgress(), w = weekOf(today());
  if (p.days >= WEEK_GOAL && !p.earned) {
    state.freezeWeeks.push(w);
    if (state.freezes < MAX_FREEZES) {
      state.freezes++;
      announce({ icon: '🛡️', title: t('store.shieldEarned.title'), text: t('store.shieldEarned.text', { n: WEEK_GOAL }) });
    }
  }
}
// When the app opens: if days were missed since last time and there are enough protectors, they're used.
export function applyFreezes() {
  const set = new Set([...state.days, ...state.frozen]);
  if (!set.size || set.has(today())) return;
  const missing = [];
  let d = dayBefore(today());
  while (!set.has(d) && missing.length <= MAX_FREEZES) { missing.push(d); d = dayBefore(d); }
  if (!missing.length || missing.length > state.freezes || !set.has(d)) return; // streak already lost or nothing to cover
  state.freezes -= missing.length;
  state.frozen.push(...missing);
  state.freezeUsed = (state.freezeUsed || 0) + missing.length;
  save();
  setTimeout(() => announce({ icon: '🛡️', title: t('store.shieldUsed.title'), text: missing.length === 1 ? t('store.shieldUsed.text1') : t('store.shieldUsed.textN', { n: missing.length }) }), 600);
}

// notices (achievements, protectors): the app shows them
export function announce(a) { window.dispatchEvent(new CustomEvent('anuncio', { detail: a })); }

// ---------- Chords: spaced review ----------
// States: never (never played), learning, mastered, rusty (getting rusty)
export function chordInfo(name) {
  const r = state.chords[name];
  if (!r) return { status: 'never', rec: null, days: null };
  const days = Math.floor((Date.now() - r.last) / DAY);
  let status;
  if (r.good < 3 || r.streakGood === 0) status = 'learning';
  else if (days > r.interval) status = 'rusty';
  else status = 'mastered';
  return { status, rec: r, days };
}
export const CHORD_STATUS_LABEL = { never: t('store.chord.never'), learning: t('store.chord.learning'), mastered: t('store.chord.mastered'), rusty: t('store.chord.rusty') };

// result: 'good' | 'hard'   ms: time to form it (optional)
export function reviewChord(name, result, ms = null) {
  const r = state.chords[name] || { good: 0, hard: 0, streakGood: 0, interval: 1, last: 0, first: Date.now(), bestMs: null };
  if (result === 'good') {
    r.good++; r.streakGood++;
    r.interval = r.streakGood >= 3 ? Math.min(60, Math.round(Math.max(2, r.interval * 2.2))) : 1;
  } else {
    r.hard++; r.streakGood = 0; r.interval = 1;
  }
  if (ms && (!r.bestMs || ms < r.bestMs)) r.bestMs = ms;
  r.last = Date.now();
  state.chords[name] = r;
  markPracticed(0, `chord ${name} (${result})`);
}

// Every time the microphone recognises a chord (in Chords, in a song or in the game).
// Adds a detection; the first one of the day also counts as a good review,
// so "Mastered" = recognised on 3 different days.
export function recordDetection(name, ms = null) {
  const r = state.chords[name] || { good: 0, hard: 0, streakGood: 0, interval: 1, last: 0, first: Date.now(), bestMs: null };
  state.chords[name] = r;
  r.detected = (r.detected || 0) + 1;
  r.lastDetected = Date.now();
  if (ms && ms < 15000 && (!r.bestMs || ms < r.bestMs)) r.bestMs = ms;
  if (r.reviewDay !== today()) { r.reviewDay = today(); reviewChord(name, 'good'); }
  else { r.last = Date.now(); markPracticed(); }
  return r;
}

// Logging a song doesn't touch the chords: those only go up when the microphone recognises them.
// The "Played it today" button counts for your streak; stars ask you to play it all the way (songCompleted).
export function songPlayed(song) {
  song.lastPlayed = Date.now();
  song.playCount = (song.playCount || 0) + 1;
  markPracticed(0, `song ${song.title}`);
}
// You played it from start to finish in stage mode: that does count for the stars.
export function songCompleted(song) {
  song.fullPlays = (song.fullPlays || 0) + 1;
  song.playDays = song.playDays || [];
  if (!song.playDays.includes(today())) song.playDays.push(today());
  songPlayed(song);
}

// ---------- Each song's stars ----------
// Five steps, from "I know it" to "I've mastered it". The app measures them all; none is earned with a button.
export const STAR_LEVEL = 3, STAR_CLEAN = 5, STAR_DAYS = 3, STAR_SPAN = 7, STAR_MAX = 5;
const dayNum = d => Math.round(new Date(d + 'T12:00:00').getTime() / 864e5);
export function songStars(song) {
  const days = [...new Set(song.playDays || [])].sort();
  const span = days.length ? dayNum(days[days.length - 1]) - dayNum(days[0]) : 0;
  const lv = k => { const r = state.timeRecords[k]; return r ? (r.level || 1 + Math.floor((r.chords || 0) / 8)) : 0; };
  const id = 'song-' + song.id;
  const cs = songChords(song).map(c => c.name || c), can = cs.length >= 2;
  const clean = cs.filter(c => (state.chords[c]?.detected || 0) >= STAR_CLEAN);
  const dirty = cs.filter(c => !clean.includes(c));
  const steps = [
    { title: t('store.star.played.title'), done: (song.fullPlays || 0) >= 1 || days.length >= 1, text: t('store.star.played.text'), have: t('store.star.played.have') },
    { title: t('store.star.clean.title'), done: cs.length > 0 && !dirty.length, text: t('store.star.clean.text', { n: STAR_CLEAN }), have: cs.length ? t('store.star.clean.have', { clean: clean.length, total: cs.length }) + (dirty.length ? t('store.star.clean.missing', { list: dirty.slice(0, 4).join(', ') }) : '') : t('store.star.needSheet') },
    { title: t('store.star.fast.title'), done: can && lv(id) >= STAR_LEVEL, text: t('store.star.fast.text', { n: STAR_LEVEL }), have: can ? t('store.star.level', { n: lv(id) || 0 }) : t('store.star.needSheet'), href: can ? `#/juego/reloj/${id}` : '' },
    { title: t('store.star.memory.title'), done: can && lv(id + ':memoria') >= STAR_LEVEL, text: t('store.star.memory.text', { n: STAR_LEVEL }), have: can ? t('store.star.level', { n: lv(id + ':memoria') || 0 }) : t('store.star.needSheet'), href: can ? `#/juego/reloj/${id}/memoria` : '' },
    { title: t('store.star.mastered.title'), done: days.length >= STAR_DAYS && span >= STAR_SPAN, text: t('store.star.mastered.text', { days: STAR_DAYS, span: STAR_SPAN }), have: t('store.star.mastered.have', { n: Math.min(days.length, STAR_DAYS), total: STAR_DAYS }) + (days.length ? t('store.star.mastered.span', { span, total: STAR_SPAN }) : '') },
  ];
  return { n: steps.filter(x => x.done).length, steps };
}
// The status follows the stars, only upwards: it never lowers something you set yourself.
export function syncStatus(song) {
  const n = songStars(song).n, before = song.status;
  if (n >= STAR_MAX && song.status !== 'aprendida') song.status = 'aprendida';
  else if (n >= 1 && song.status === 'por-comenzar') song.status = 'en-proceso';
  return song.status !== before;
}
export const starsHTML = n => `<span class="stars" title="${t('store.starsTitle', { n, max: STAR_MAX })}">${[0, 1, 2, 3, 4].map(i => `<i class="${i < n ? 'on' : ''}">★</i>`).join('')}</span>`;

// ---------- Changes between chords (the time trial measures them) ----------
export function recordChange(from, to, secs) {
  if (!from || from === to || secs > 15) return;
  const k = from + '>' + to;
  const r = state.changes[k] || { n: 0, avg: secs, best: secs, hist: [] };
  r.n++; r.avg = r.n === 1 ? secs : r.avg * 0.7 + secs * 0.3; // the latest count more
  r.best = Math.min(r.best, secs);
  r.hist.push(Math.round(secs * 100) / 100); if (r.hist.length > 12) r.hist.shift();
  r.last = Date.now();
  state.changes[k] = r;
}
// the slowest changes (with at least 2 tries)
export function hardChanges(n = 5) {
  return Object.entries(state.changes).filter(([, r]) => r.n >= 2)
    .map(([k, r]) => { const [from, to] = k.split('>'); return { from, to, ...r }; })
    .sort((a, b) => b.avg - a.avg).slice(0, n);
}

// ---------- Daily challenge ----------
export const dailyResult = () => state.daily[today()];
export function seedOf(s) { let h = 1779033703; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), h = h << 13 | h >>> 19; return h >>> 0; }
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- Logros ----------
const lvlOf = r => r ? (r.level || 1 + Math.floor((r.chords || 0) / 8)) : 0;
const maxLevel = recs => Math.max(0, ...Object.values(recs || {}).map(lvlOf));
const dominated = () => CHORDS.filter(c => chordInfo(c.name).status === 'mastered').length;
const bookDone = b => CHORDS.filter(c => c.book === b).every(c => chordInfo(c.name).status === 'mastered');
const totalDetected = s => Object.values(s.chords).reduce((a, r) => a + (r.detected || 0), 0);
const hourIn = (s, test) => s.log.some(e => test(new Date(e.at).getHours()));
// From easiest to hardest: that's how they show in Today (the earned ones first).
export const ACHIEVEMENTS = [
  { id: 'primer-acorde', icon: '🎸', title: t('store.ach.primer-acorde.title'), text: t('store.ach.primer-acorde.text'), test: s => Object.values(s.chords).some(r => r.detected) },
  { id: 'reto-1', icon: '📅', title: t('store.ach.reto-1.title'), text: t('store.ach.reto-1.text'), test: s => Object.keys(s.daily).length >= 1 },
  { id: 'racha-3', icon: '🔥', title: t('store.ach.racha-3.title'), text: t('store.ach.racha-3.text'), test: () => streak() >= 3 },
  { id: 'f-limpio', icon: '🧗', title: t('store.ach.f-limpio.title'), text: t('store.ach.f-limpio.text'), test: s => !!s.chords.F?.detected },
  { id: 'primera-cancion', icon: '🎵', title: t('store.ach.primera-cancion.title'), text: t('store.ach.primera-cancion.text'), test: s => s.songs.some(x => songStars(x).n >= 1) },
  { id: 'cinco-dominados', icon: '📗', title: t('store.ach.cinco-dominados.title'), text: t('store.ach.cinco-dominados.text'), test: () => dominated() >= 5 },
  { id: 'reloj-5', icon: '⏱️', title: t('store.ach.reloj-5.title'), text: t('store.ach.reloj-5.text'), test: s => maxLevel(s.timeRecords) >= 5 },
  { id: 'meta-semana', icon: '🛡️', title: t('store.ach.meta-semana.title'), text: t('store.ach.meta-semana.text', { n: WEEK_GOAL }), test: s => s.freezeWeeks.length > 0 },
  { id: 'cien-acordes', icon: '💯', title: t('store.ach.cien-acordes.title'), text: t('store.ach.cien-acordes.text'), test: s => totalDetected(s) >= 100 },
  { id: 'madrugador', icon: '🌅', title: t('store.ach.madrugador.title'), text: t('store.ach.madrugador.text'), test: s => hourIn(s, h => h >= 4 && h < 8) },
  { id: 'noctambulo', icon: '🦉', title: t('store.ach.noctambulo.title'), text: t('store.ach.noctambulo.text'), test: s => hourIn(s, h => h >= 23 || h < 4) },
  { id: 'racha-7', icon: '🔥', title: t('store.ach.racha-7.title'), text: t('store.ach.racha-7.text'), test: () => streak() >= 7 },
  { id: 'rayo', icon: '⚡', title: t('store.ach.rayo.title'), text: t('store.ach.rayo.text'), test: s => Object.values(s.changes).some(r => r.best < 1) },
  { id: 'oido-5', icon: '👂', title: t('store.ach.oido-5.title'), text: t('store.ach.oido-5.text'), test: s => maxLevel(s.earRecords) >= 5 },
  { id: 'sin-mirar', icon: '🧠', title: t('store.ach.sin-mirar.title'), text: t('store.ach.sin-mirar.text'), test: s => Object.entries(s.timeRecords).some(([k, r]) => k.endsWith(':memoria') && lvlOf(r) >= 3) },
  { id: 'libro-1', icon: '📚', title: t('store.ach.libro-1.title'), text: t('store.ach.libro-1.text'), test: () => bookDone(1) },
  { id: 'diez-dominados', icon: '📘', title: t('store.ach.diez-dominados.title'), text: t('store.ach.diez-dominados.text'), test: () => dominated() >= 10 },
  { id: 'explorador', icon: '🗺️', title: t('store.ach.explorador.title'), text: t('store.ach.explorador.text'), test: s => Object.values(s.chords).filter(r => r.detected).length >= 20 },
  { id: 'salvado', icon: '🪂', title: t('store.ach.salvado.title'), text: t('store.ach.salvado.text'), test: s => (s.freezeUsed || 0) > 0 },
  { id: 'reto-7', icon: '🗓️', title: t('store.ach.reto-7.title'), text: t('store.ach.reto-7.text'), test: s => Object.keys(s.daily).length >= 7 },
  { id: 'racha-14', icon: '🔥', title: t('store.ach.racha-14.title'), text: t('store.ach.racha-14.text'), test: () => streak() >= 14 },
  { id: 'tres-estrellas', icon: '🌟', title: t('store.ach.tres-estrellas.title'), text: t('store.ach.tres-estrellas.text'), test: s => s.songs.some(x => songStars(x).n >= STAR_MAX) },
  { id: 'repertorio', icon: '🎶', title: t('store.ach.repertorio.title'), text: t('store.ach.repertorio.text'), test: s => s.songs.filter(x => x.status === 'aprendida').length >= 5 },
  { id: 'cincuenta-seguidos', icon: '🎯', title: t('store.ach.cincuenta-seguidos.title'), text: t('store.ach.cincuenta-seguidos.text'), test: s => Object.values(s.timeRecords).some(r => (r.chords || 0) >= 50) },
  { id: 'reloj-10', icon: '🚀', title: t('store.ach.reloj-10.title'), text: t('store.ach.reloj-10.text'), test: s => maxLevel(s.timeRecords) >= 10 },
  { id: 'libro-2', icon: '📙', title: t('store.ach.libro-2.title'), text: t('store.ach.libro-2.text'), test: () => bookDone(2) },
  { id: 'oido-100', icon: '🎧', title: t('store.ach.oido-100.title'), text: t('store.ach.oido-100.text'), test: s => Object.values(s.earRecords).reduce((a, r) => a + (r.correct || 0), 0) >= 100 },
  { id: 'racha-30', icon: '🌋', title: t('store.ach.racha-30.title'), text: t('store.ach.racha-30.text'), test: () => streak() >= 30 },
  { id: 'dias-50', icon: '📆', title: t('store.ach.dias-50.title'), text: t('store.ach.dias-50.text'), test: s => s.days.length >= 50 },
  { id: 'veinte-dominados', icon: '🏅', title: t('store.ach.veinte-dominados.title'), text: t('store.ach.veinte-dominados.text'), test: () => dominated() >= 20 },
  { id: 'reto-30', icon: '🏆', title: t('store.ach.reto-30.title'), text: t('store.ach.reto-30.text'), test: s => Object.keys(s.daily).length >= 30 },
  { id: 'oido-10', icon: '🦻', title: t('store.ach.oido-10.title'), text: t('store.ach.oido-10.text'), test: s => maxLevel(s.earRecords) >= 10 },
  { id: 'libro-3', icon: '📕', title: t('store.ach.libro-3.title'), text: t('store.ach.libro-3.text'), test: () => bookDone(3) },
  { id: 'reloj-15', icon: '🛸', title: t('store.ach.reloj-15.title'), text: t('store.ach.reloj-15.text'), test: s => maxLevel(s.timeRecords) >= 15 },
  { id: 'mil-acordes', icon: '🏔️', title: t('store.ach.mil-acordes.title'), text: t('store.ach.mil-acordes.text'), test: s => totalDetected(s) >= 1000 },
  { id: 'libro-4', icon: '🎓', title: t('store.ach.libro-4.title'), text: t('store.ach.libro-4.text'), test: () => bookDone(4) },
  { id: 'racha-100', icon: '👑', title: t('store.ach.racha-100.title'), text: t('store.ach.racha-100.text'), test: () => streak() >= 100 },
];
let achTimer = 0;
function checkAchievementsSoon() { clearTimeout(achTimer); achTimer = setTimeout(checkAchievements, 1500); }
export function checkAchievements() {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (state.achievements[a.id]) continue;
    let ok = false; try { ok = a.test(state); } catch { }
    if (ok) { state.achievements[a.id] = Date.now(); fresh.push(a); }
  }
  if (fresh.length) { save(); fresh.forEach((a, i) => setTimeout(() => announce({ icon: a.icon, title: t('store.achPrefix') + a.title, text: a.text }), i * 1800)); }
  return fresh;
}

// ---------- Songs ----------
// the chord sheet is read only once: sorting the list or searching asked for it many times in a row
const chordsMemo = new Map();
export function songChords(song) {
  const sheet = song.sheet || '';
  if (chordsMemo.has(sheet)) return [...chordsMemo.get(sheet)];
  // every chord in the chord sheet, in the order they appear
  const names = new Set();
  for (const b of parseSheet(sheet)) for (const c of b.chords || []) {
    if (c.note) continue;
    const ch = findChord(c.name);
    if (ch) names.add(ch.name);
  }
  if (chordsMemo.size > 300) chordsMemo.clear();
  chordsMemo.set(sheet, [...names]);
  return [...names];
}
export function getSong(id) { return state.songs.find(s => s.id === id); }
export function upsertSong(song) {
  const i = state.songs.findIndex(s => s.id === song.id);
  if (i >= 0) state.songs[i] = song; else state.songs.push(song);
  save();
}
export function deleteSong(id) { state.songs = state.songs.filter(s => s.id !== id); state.deleted = { ...state.deleted, [id]: Date.now() }; songSnap.delete(id); save(); }

// Which chords are missing to unlock songs
export function unlockSuggestions() {
  const known = new Set(Object.keys(state.chords).filter(n => ['mastered', 'learning', 'rusty'].includes(chordInfo(n).status)));
  const counts = new Map();
  for (const s of state.songs) {
    const need = songChords(s).filter(n => !known.has(n));
    if (need.length === 1) counts.set(need[0], [...(counts.get(need[0]) || []), s.title]);
  }
  return [...counts.entries()].sort((a, b) => b[1].length - a[1].length);
}

// ---------- Today's plan ----------
export function dailyPlan() {
  const items = [];
  const rusty = CHORDS.map(c => ({ c, i: chordInfo(c.name) })).filter(x => x.i.status === 'rusty')
    .sort((a, b) => b.i.days - a.i.days).slice(0, 2);
  for (const { c, i } of rusty) items.push({ kind: 'rusty', text: tn('store.plan.rusty', i.days, { chord: c.name }), href: `#/acordes/${encodeURIComponent(c.name)}` });
  const learning = CHORDS.filter(c => chordInfo(c.name).status === 'learning').slice(0, 2);
  for (const c of learning) items.push({ kind: 'learning', text: t('store.plan.learning', { chord: c.name }), href: `#/acordes/${encodeURIComponent(c.name)}` });
  const next = CHORDS.find(c => chordInfo(c.name).status === 'never');
  if (next) items.push({ kind: 'new', text: t('store.plan.new', { chord: next.name, book: next.book }), href: `#/acordes/${encodeURIComponent(next.name)}` });
  const inProgress = state.songs.filter(s => s.status === 'en-proceso' || s.status === 'puliendo')
    .sort((a, b) => (a.lastPlayed || 0) - (b.lastPlayed || 0))[0];
  if (inProgress) items.push({ kind: 'song', text: t('store.plan.song', { title: inProgress.title }), href: `#/cancion/${inProgress.id}` });
  const slow = hardChanges(1)[0];
  if (slow) items.push({ kind: 'game', text: t('store.plan.slow', { from: slow.from, to: slow.to, secs: num(slow.avg, 1) }), href: '#/juego/reloj/dificiles' });
  else items.push({ kind: 'game', text: t('store.plan.game'), href: '#/juego' });
  return items;
}

// ---------- Respaldo ----------
export function exportJSON() { return JSON.stringify(state, null, 2); }
export function importJSON(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data.songs)) throw new Error(t('store.importError'));
  Object.assign(state, fresh(), data);
  saveNow();
}

// ---------- Merging another device's progress (sync) ----------
// Nothing is lost: practice days, history and achievements are joined; for each song the most
// recently edited copy wins; counters keep the highest value and best times the lowest.
const maxN = (a, b) => Math.max(a || 0, b || 0);
const minT = (a, b) => (a && b) ? Math.min(a, b) : (a || b || null);
const union = (a = [], b = []) => [...new Set([...a, ...b])].sort();
function mergeKeyed(mine = {}, theirs = {}, pick) {
  const out = { ...mine };
  for (const [k, v] of Object.entries(theirs)) out[k] = k in mine ? pick(mine[k], v) : v;
  return out;
}
const newer = (a, b, f) => (f(b) > f(a) ? b : a);
export function mergeState(remote) {
  if (!remote || !Array.isArray(remote.songs)) return false;
  const before = JSON.stringify(state);
  const deleted = mergeKeyed(state.deleted, remote.deleted, Math.max);
  // songs: newest edit wins; a song deleted after its last edit stays deleted
  const byId = new Map(state.songs.map(s => [s.id, s]));
  for (const r of remote.songs) {
    const m = byId.get(r.id);
    if (!m || (r.mod || 0) > (m.mod || 0)) byId.set(r.id, r);
  }
  const order = [...state.songs.map(s => s.id), ...remote.songs.map(s => s.id)];
  state.songs = [...new Set(order)].map(id => byId.get(id)).filter(s => !(deleted[s.id] >= (s.mod || 0)));
  state.deleted = deleted;
  state.chords = mergeKeyed(state.chords, remote.chords, (a, b) => {
    const n = newer(a, b, r => Math.max(r.last || 0, r.lastDetected || 0));
    return { ...n, good: maxN(a.good, b.good), hard: maxN(a.hard, b.hard), detected: maxN(a.detected, b.detected),
      first: minT(a.first, b.first), bestMs: minT(a.bestMs, b.bestMs), last: maxN(a.last, b.last), lastDetected: maxN(a.lastDetected, b.lastDetected) };
  });
  state.changes = mergeKeyed(state.changes, remote.changes, (a, b) => ({ ...newer(a, b, r => r.last || 0), n: maxN(a.n, b.n), best: Math.min(a.best, b.best) }));
  const scores = (a, b) => ({ ...newer(a, b, r => r.tries || 0), best: maxN(a.best, b.best), tries: maxN(a.tries, b.tries), level: maxN(a.level, b.level) });
  state.timeRecords = mergeKeyed(state.timeRecords, remote.timeRecords, scores);
  state.earRecords = mergeKeyed(state.earRecords, remote.earRecords, scores);
  state.daily = mergeKeyed(state.daily, remote.daily, (a, b) => ((b.score || 0) > (a.score || 0) ? b : a));
  state.achievements = mergeKeyed(state.achievements, remote.achievements, Math.min);
  state.days = union(state.days, remote.days);
  state.frozen = union(state.frozen, remote.frozen);
  state.freezeWeeks = union(state.freezeWeeks, remote.freezeWeeks);
  if ((remote.mod || 0) > (state.mod || 0)) state.freezes = remote.freezes || 0; // protectors left: the newest count
  const seen = new Set(), log = [];
  for (const e of [...state.log, ...(remote.log || [])].sort((a, b) => a.at - b.at)) {
    const k = e.at + '|' + e.what;
    if (!seen.has(k)) { seen.add(k); log.push(e); }
  }
  state.log = log.slice(-2000);
  state.mod = maxN(state.mod, remote.mod);
  if (JSON.stringify(state) === before) return false;
  state.songs.forEach(s => songSnap.set(s.id, songKey(s)));
  localStorage.setItem(KEY, JSON.stringify(state)); // saved without counting as a new local change
  return true;
}

applyFreezes();
setTimeout(checkAchievements, 1500); // achievements you already had before they existed

