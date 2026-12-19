import { state, dailyPlan, streak, chordInfo, weekProgress, ACHIEVEMENTS, MAX_FREEZES, today } from '../store.js';
import { dailyPack } from '../packs.js';
import { CHORDS } from '../chords.js';
import { esc } from '../ui.js';
import { icon, GUITAR } from '../icons.js';
import { t, tn, num, date } from '../i18n.js';

const DOT = { rusty: 'var(--support)', learning: 'var(--warn)', new: 'var(--info)', song: 'var(--accent)', game: 'var(--good)' };

export function renderHome(el) {
  const plan = dailyPlan();
  const st = CHORDS.map(c => chordInfo(c.name).status);
  const learned = state.songs.filter(s => s.status === 'aprendida' || s.status === 'puliendo').length;
  const week = state.days.filter(d => Date.now() - new Date(d).getTime() < 7 * 86400000).length;
  const recent = [...state.songs].filter(s => s.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 4);
  const noSheet = state.songs.filter(s => !s.sheet).length;
  const n = streak();
  const wk = weekProgress();
  const reto = state.daily[today()], retoPack = dailyPack(today());
  const got = ACHIEVEMENTS.filter(a => state.achievements[a.id]).length;
  const shields = Array.from({ length: MAX_FREEZES }, (_, i) => `<i class="${i < state.freezes ? 'on' : ''}">🛡️</i>`).join('');

  // earned ones first (newest first), then the missing ones from easiest to hardest
  const achList = [...ACHIEVEMENTS.filter(a => state.achievements[a.id]).sort((a, b) => state.achievements[b.id] - state.achievements[a.id]),
    ...ACHIEVEMENTS.filter(a => !state.achievements[a.id])];
  const ACH_SHOWN = 8;
  el.innerHTML = `
    <section class="hero">
      <div>
        <h2>${n ? tn('home.streak', n) : t('home.noStreak')}</h2>
        <div>${tn('home.weekLine', plan.length, { week })}</div>
        <div class="hero-goal" title="${t('home.goalTitle', { n: wk.goal })}">
          <span class="shields">${shields}</span>
          ${wk.earned ? `<span>${t('home.goalDone')}</span>`
            : `<span>${t('home.goalProgress', { n: Math.min(wk.days, wk.goal), goal: wk.goal })}</span><span class="goalbar"><i style="width:${Math.min(100, wk.days / wk.goal * 100)}%"></i></span>`}
        </div>
      </div>
      ${GUITAR}
    </section>
    <div class="stats">
      <div class="stat"><b>${learned}</b>${t('home.stat.learned')}</div>
      <div class="stat"><b>${st.filter(s => s === 'mastered').length}<small class="muted">/${CHORDS.length}</small></b>${t('home.stat.mastered')}</div>
      <div class="stat"><b>${st.filter(s => s === 'rusty').length}</b>${t('home.stat.rusty')}</div>
      <div class="stat"><b>${state.songs.length}</b>${t('home.stat.songs')}</div>
    </div>
    <a class="card daily-card ${reto ? 'done' : ''}" href="#/juego/reto">
      <span class="daily-ic">📅</span>
      <span><b>${t('home.daily', { pack: retoPack.name })}</b><br>
        <span class="small muted">${reto ? t('home.dailyDone', { score: num(reto.score), level: reto.level }) : t('home.dailyTodo')}</span></span>
      <span class="go">${reto ? '✅' : icon('flecha')}</span>
    </a>
    <div class="card">
      <h3 style="margin-top:0">${t('home.plan')}</h3>
      ${plan.map(p => `<a class="plan-item" href="${p.href}"><span class="dot" style="--c:${DOT[p.kind]}"></span><span>${p.text}</span><span class="go">${icon('flecha')}</span></a>`).join('')}
    </div>
    <div class="grid two">
      <a class="card plan-item" href="#/afinador">${icon('afinador')}<span><b>${t('home.tune')}</b><br><span class="small muted">${t('home.tuneSub')}</span></span></a>
      ${state.songs.length ? `<a class="card plan-item" href="#/canciones">${icon('canciones')}<span><b>${tn('home.songs', state.songs.length)}</b><br><span class="small muted">${noSheet ? t('home.noSheet', { n: noSheet }) : t('home.allSheet')}</span></span></a>`
        : `<a class="card plan-item" href="#/editar/nueva">${icon('mas')}<span><b>${t('home.firstSong')}</b><br><span class="small muted">${t('home.firstSongSub')}</span></span></a>`}
    </div>
    <div class="card">
      <h3 style="margin-top:0">${t('home.achs')} <span class="muted small">${t('home.achCount', { n: got, total: ACHIEVEMENTS.length })}</span></h3>
      <div class="achs">${achList.map((a, i) => { const at = state.achievements[a.id]; return `<div class="ach ${at ? 'got' : ''} ${i >= ACH_SHOWN ? 'extra' : ''}" title="${esc(a.text)}${at ? ' · ' + date(at) : ''}"><span>${at ? a.icon : '🔒'}</span><b>${esc(a.title)}</b><small>${esc(a.text)}</small></div>`; }).join('')}</div>
      <button class="ach-more" id="achMore" aria-expanded="false">${t('home.achMore', { n: achList.length })} <i>▾</i></button>
    </div>
    ${recent.length ? `<div class="card"><h3 style="margin-top:0">${t('home.recent')}</h3>${recent.map(s => `<a class="btn" style="margin:3px" href="#/cancion/${s.id}">${esc(s.title)}</a>`).join('')}</div>` : ''}`;
  const more = el.querySelector('#achMore');
  more.onclick = () => {
    const open = el.querySelector('.achs').classList.toggle('all');
    more.setAttribute('aria-expanded', open);
    more.innerHTML = open ? `${t('home.achLess')} <i>▾</i>` : `${t('home.achMore', { n: achList.length })} <i>▾</i>`;
  };
}
