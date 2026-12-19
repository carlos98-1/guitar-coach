import { findChord } from '../chords.js';
import { state, save, markPracticed, checkAchievements } from '../store.js';
import { playChord, sameSound } from '../audio.js';
import { esc } from '../ui.js';
import { PACKS, songPacks, levelOf, packCard } from '../packs.js';
import { t, tn, num } from '../i18n.js';

// "Train your ear": the app plays a chord and you guess which one it is. You have 3 lives.
// Every 5 correct answers the level goes up: more options to choose from and, from level 4, only one replay.
const LIVES = 3, PER_LEVEL = 5;
const PREFS = 'gc-oido';
const levelFor = ok => 1 + Math.floor(ok / PER_LEVEL);
const optionsFor = (L, n) => Math.min(n, L + 1);          // nivel 1: 2 opciones, nivel 2: 3…
const replaysFor = L => L >= 4 ? 1 : Infinity;
const fmtN = n => num(n);

export function renderEar(el, packId) {
  const prefs = JSON.parse(localStorage.getItem(PREFS) || '{}');
  const songs = songPacks();
  const packs = [...PACKS, ...songs];
  let pack = packs.find(p => p.id === (packId || prefs.pack)) || packs[0];
  const rec = () => state.earRecords[pack.id];
  const badgeFor = id => { const n = levelOf(state.earRecords[id]); return n ? `<span title="${t('ear.badge.levelTitle')}">${t('ear.badge.level', { n })}</span>` : ''; };
  const grid = list => `<div class="rush-packs">${list.map(p => packCard(p, p.id === pack.id, badgeFor(p.id))).join('')}</div>`;

  el.innerHTML = `
    <div class="card rush ear" data-stage="setup">
      <div class="rush-setup">
        <p class="muted small">${t('ear.intro', { lives: LIVES, per: PER_LEVEL })}</p>
        ${grid(PACKS)}
        ${songs.length ? `<h4 class="rush-sub">${t('ear.songs')}</h4>${grid(songs)}` : ''}
        <div class="rush-foot">
          <div class="rush-best small muted" id="best"></div>
          <div class="rush-gos"><button class="btn primary big rush-go" id="go">${t('ear.play')}</button></div>
        </div>
      </div>
      <div class="rush-play">
        <div class="rush-hud">
          <div class="rush-stat"><span>${t('ear.hud.points')}</span><b id="score">0</b></div>
          <div class="ear-lives" id="lives"></div>
          <div class="rush-stat"><span>${t('ear.hud.streak')}</span><b id="combo">0</b><em id="mult"></em></div>
        </div>
        <div class="rush-level"><b id="level">${t('ear.level', { n: 1 })}</b><span class="rush-lvbar"><i id="lvbar"></i></span></div>
        <div class="rush-stage ear-stage">
          <button class="ear-play" id="replay" title="${t('ear.replayTitle')}"><span class="ear-wave">🔊</span><small id="replays"></small></button>
          <div class="rush-pop" id="pop"></div>
        </div>
        <div class="ear-opts" id="opts"></div>
        <div class="row" style="justify-content:center;gap:10px;margin-top:14px"><button class="btn" id="quit">${t('ear.quit')}</button></div>
      </div>
      <div class="rush-end">
        <div class="rush-badge" id="badge"></div>
        <div class="rush-final"><b id="fscore">0</b><span>${t('ear.end.points')}</span></div>
        <div class="rush-sum" id="sum"></div>
        <div class="rush-slow small" id="miss"></div>
        <div class="row" style="justify-content:center;gap:10px">
          <button class="btn primary big" id="again">${t('ear.again')}</button>
          <button class="btn" id="back">${t('ear.back')}</button>
        </div>
      </div>
    </div>
    <div class="card"><h3 style="margin-top:0">${t('ear.recsTitle')}</h3><div id="recs"></div></div>`;

  const $ = s => el.querySelector(s);
  const root = $('.rush');
  const stage = s => root.dataset.stage = s;
  const showBest = () => { const r = rec(); $('#best').textContent = r ? t('ear.best.record', { pack: pack.name, best: fmtN(r.best), level: levelOf(r) }) : t('ear.best.none'); };
  const showRecs = () => {
    const rows = Object.entries(state.earRecords).map(([id, r]) => ({ name: packs.find(p => p.id === id)?.name || t('ear.song'), ...r }))
      .sort((a, b) => levelOf(b) - levelOf(a) || b.best - a.best);
    $('#recs').innerHTML = rows.length ? `<div class="tablewrap"><table class="records"><tr><th>${t('ear.th.group')}</th><th>${t('ear.th.level')}</th><th>${t('ear.th.record')}</th><th>${t('ear.th.hits')}</th><th>${t('ear.th.tries')}</th></tr>
      ${rows.map(r => `<tr><td>${esc(r.name)}</td><td>👂 ${levelOf(r)}</td><td><b>${fmtN(r.best)}</b></td><td>${r.correct}</td><td>${r.tries}</td></tr>`).join('')}</table></div>`
      : `<p class="muted small">${t('ear.recs.none')}</p>`;
  };
  const paintBadges = () => el.querySelectorAll('[data-lvl]').forEach(b => { b.innerHTML = badgeFor(b.dataset.lvl); b.closest('.rush-pack').classList.toggle('done', !!b.innerHTML); });
  showBest(); showRecs(); paintBadges();
  el.querySelectorAll('[data-pack]').forEach(b => b.onclick = () => {
    pack = packs.find(p => p.id === b.dataset.pack);
    el.querySelectorAll('[data-pack]').forEach(x => x.classList.toggle('on', x === b));
    localStorage.setItem(PREFS, JSON.stringify({ pack: pack.id })); showBest();
  });

  // ---------- partida ----------
  let running = false, cands = [], cur = null, lives = LIVES, ok = 0, score = 0, combo = 0, bestCombo = 0, replays = 0, askedAt = 0, locked = false;
  const misses = {};
  const timers = new Set();
  const later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); f(); }, ms); timers.add(t); };

  const pop = (text, kind) => {
    const p = document.createElement('div'); p.className = 'rush-float ' + kind; p.textContent = text;
    $('#pop').appendChild(p); setTimeout(() => p.remove(), 1100);
  };
  const paintHud = () => {
    $('#score').textContent = fmtN(score); $('#combo').textContent = combo;
    const m = Math.min(4, 1 + Math.floor(combo / 4)); $('#mult').textContent = m > 1 ? '×' + m : '';
    root.classList.toggle('hot', combo >= 4);
    $('#lives').innerHTML = Array.from({ length: LIVES }, (_, i) => `<i class="${i < lives ? 'on' : ''}">❤</i>`).join('');
    const L = levelFor(ok);
    $('#level').textContent = t('ear.level', { n: L });
    $('#lvbar').style.width = (ok % PER_LEVEL) / PER_LEVEL * 100 + '%';
  };
  const paintReplays = () => {
    const max = replaysFor(levelFor(ok));
    $('#replays').textContent = max === Infinity ? t('ear.replay.any') : replays < max ? t('ear.replay.once') : t('ear.replay.none');
    $('#replay').disabled = replays >= max;
  };
  const sound = () => {
    const b = $('#replay'); b.classList.remove('playing'); void b.offsetWidth; b.classList.add('playing');
    playChord(cur, { down: true });
  };

  function ask() {
    const L = levelFor(ok);
    const prevName = cur?.name;
    const pool = cands.filter(c => c.name !== prevName);
    cur = pool[Math.floor(Math.random() * pool.length)];
    // options: the right one + others from the group that sound different
    const others = cands.filter(c => c.name !== cur.name && !sameSound(c, cur)).sort(() => Math.random() - 0.5);
    const opts = [cur, ...others.slice(0, optionsFor(L, cands.length) - 1)].sort(() => Math.random() - 0.5);
    $('#opts').innerHTML = opts.map(c => `<button class="ear-opt" data-c="${esc(c.name)}">${esc(c.name)}</button>`).join('');
    $('#opts').style.setProperty('--cols', Math.min(opts.length, 4));
    replays = 0; locked = false; paintReplays();
    later(() => { sound(); askedAt = performance.now(); }, 350);
  }

  function answer(name, btn) {
    if (locked || !running) return;
    locked = true;
    const L = levelFor(ok);
    if (name === cur.name) {
      const secs = (performance.now() - askedAt) / 1000;
      ok++; combo++; bestCombo = Math.max(bestCombo, combo);
      const pts = Math.round((100 + Math.max(0, 4 - secs) * 30) * L * Math.min(4, 1 + Math.floor(combo / 4)) * (replays ? 0.7 : 1));
      score += pts;
      btn.classList.add('right');
      pop(`+${fmtN(pts)}${secs < 2 ? ' ' + t('ear.greatEar') : ''}`, 'good');
      if (levelFor(ok) > L) later(() => { pop(levelFor(ok) === 4 ? t('ear.levelUp.once', { n: levelFor(ok) }) : t('ear.levelUp.more', { n: levelFor(ok) }), 'level'); root.classList.add('lvup'); later(() => root.classList.remove('lvup'), 700); }, 400);
      paintHud();
      later(ask, 900);
    } else {
      lives--; combo = 0;
      misses[cur.name + '|' + name] = (misses[cur.name + '|' + name] || 0) + 1;
      btn.classList.add('wrong');
      el.querySelector(`.ear-opt[data-c="${CSS.escape(cur.name)}"]`)?.classList.add('right');
      root.classList.add('shake'); later(() => root.classList.remove('shake'), 350);
      pop(t('ear.was', { chord: cur.name }), 'bad');
      paintHud();
      // the right one plays again so you can compare
      later(() => playChord(cur), 500);
      if (lives <= 0) later(() => finish(false), 2600);
      else later(ask, 2600);
    }
  }

  function start() {
    cands = pack.chords.map(n => findChord(n)).filter(Boolean);
    if (cands.length < 2) return;
    running = true; lives = LIVES; ok = 0; score = 0; combo = 0; bestCombo = 0; cur = null;
    for (const k in misses) delete misses[k];
    stage('play'); paintHud(); ask();
  }

  function finish(aborted) {
    timers.forEach(clearTimeout); timers.clear();
    if (!running) return;
    running = false;
    if (aborted && ok === 0) { stage('setup'); return; }
    const L = levelFor(ok);
    const r = state.earRecords[pack.id] || { best: 0, last: 0, tries: 0, correct: 0 };
    const isRecord = score > r.best;
    r.tries++; r.last = score; if (isRecord) { r.best = score; r.correct = ok; }
    r.level = Math.max(levelOf(r), L);
    state.earRecords[pack.id] = r; save();
    if (ok) markPracticed(1, t('ear.log', { pack: pack.name, ok }));
    $('#badge').textContent = isRecord ? t('ear.end.record') : ok >= 15 ? t('ear.end.great') : ok >= 5 ? t('ear.end.good') : t('ear.end.keep');
    $('#badge').className = 'rush-badge' + (isRecord ? ' gold' : '');
    $('#fscore').textContent = fmtN(score);
    $('#sum').innerHTML = `<div><b>${ok}</b><span>${tn('ear.sum.hits', ok)}</span></div><div><b>${bestCombo}</b><span>${t('ear.sum.bestStreak')}</span></div><div><b>${L}</b><span>${t('ear.sum.level')}</span></div>`;
    const worst = Object.entries(misses).sort((a, b) => b[1] - a[1])[0];
    $('#miss').innerHTML = worst ? (([a, b]) => t('ear.miss', { a: esc(a), b: esc(b) }))(worst[0].split('|')) : '';
    if (worst) $('#cmp').onclick = () => { const [a, b] = worst[0].split('|'); playChord(findChord(a)); setTimeout(() => playChord(findChord(b)), 1300); };
    stage('end'); showBest(); showRecs(); paintBadges();
    checkAchievements();
  }

  $('#go').onclick = start;
  $('#again').onclick = start;
  $('#back').onclick = () => stage('setup');
  $('#quit').onclick = () => finish(true);
  $('#replay').onclick = () => { if (!running || replays >= replaysFor(levelFor(ok))) return; replays++; paintReplays(); sound(); };
  $('#opts').onclick = e => { const b = e.target.closest('.ear-opt'); if (b) answer(b.dataset.c, b); };
  return () => finish(true);
}
