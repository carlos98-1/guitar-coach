// Chord groups the games use (time trial, ear training and the daily challenge).
import { findChord } from './chords.js';
import { t } from './i18n.js';
import { state, songChords, hardChanges } from './store.js';

export const PACKS = [
  { id: 'primeros', name: t('packs.primeros'), chords: ['Em', 'G', 'C', 'D'] },
  { id: 'do', name: t('packs.do'), chords: ['C', 'G', 'Am', 'Em', 'Dm', 'Fmaj7'] },
  { id: 'sol', name: t('packs.sol'), chords: ['G', 'C', 'D', 'Em', 'Am'] },
  { id: 're', name: t('packs.re'), chords: ['D', 'G', 'A', 'Bm', 'Em', 'A7'] },
  { id: 'la', name: t('packs.la'), chords: ['A', 'D', 'E', 'F#m', 'Bm'] },
  { id: 'mi', name: t('packs.mi'), chords: ['E', 'A', 'B7', 'C#m', 'E7'] },
  { id: 'menores', name: t('packs.menores'), chords: ['Am', 'Dm', 'Em', 'Bm', 'F#m'] },
  { id: 'septimas', name: t('packs.septimas'), chords: ['C7', 'G7', 'D7', 'A7', 'E7', 'B7'] },
  { id: 'power', name: t('packs.power'), chords: ['E5', 'A5', 'D5', 'G5', 'C5'] },
  { id: 'barras', name: t('packs.barras'), chords: ['F', 'Bm', 'Bb', 'B', 'F#m'] },
  { id: 'fa', name: t('packs.fa'), chords: ['F', 'Bb', 'C', 'Dm', 'Gm'] },
];

// your songs in progress or polishing that have a chord sheet: each one is a group with its chords
export function songPacks() {
  return state.songs.filter(s => (s.status === 'en-proceso' || s.status === 'puliendo') && s.sheet)
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))
    .map(s => ({ id: 'song-' + s.id, name: s.title, chords: [...new Set(songChords(s))].filter(n => findChord(n)).slice(0, 8), song: true }))
    .filter(p => p.chords.length >= 2);
}

// Display name of a saved group
export const packNameOf = (id, stored = '') => PACKS.find(p => p.id === id)?.name || stored;

// your 5 slowest changes (the time trial measures them): the game gives you them in that order
export function hardPack() {
  const pairs = hardChanges(5);
  if (!pairs.length) return null;
  return { id: 'dificiles', name: t('packs.dificiles'), chords: [...new Set(pairs.flatMap(p => [p.from, p.to]))], pairs, hard: true };
}


// Daily challenge: one group per day (it changes every day)
export function dailyPack(day) {
  let h = 0; for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PACKS[h % PACKS.length];
}

export const levelOf = r => r ? (r.level || 1 + Math.floor((r.chords || r.correct || 0) / 8)) : 0;

export const packCard = (p, on, badge = '') => `<button class="rush-pack ${on ? 'on' : ''}" data-pack="${p.id}">
  <em class="rush-lvl" data-lvl="${p.id}">${badge}</em><b>${esc(p.name)}</b><span>${p.chords.map(c => `<i>${esc(c)}</i>`).join('')}</span></button>`;
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
