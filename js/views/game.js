import { findChord, diagramSVG } from '../chords.js';
import { state, save, markPracticed, recordDetection, recordChange, today, rng, seedOf, checkAchievements } from '../store.js';
import { startMic, stopMic, detectChord, sameSound, sens } from '../audio.js';
import { sensHTML, bindSens } from '../listen.js';
import { toast, esc, keepAwake } from '../ui.js';
import { PACKS, songPacks, hardPack, dailyPack, levelOf, packCard, packNameOf } from '../packs.js';
import { t, tn, num, date } from '../i18n.js';
import { renderEar } from './ear.js';

// ---------- The "Game" tab: three modes ----------
const MODES = [['reloj', '⏱️', t('game.mode.reloj'), t('game.mode.relojShort')], ['oido', '👂', t('game.mode.oido'), t('game.mode.oidoShort')], ['reto', '📅', t('game.mode.reto'), t('game.mode.retoShort')]];
const LAST_MODE = 'gc-juego';

export function renderGame(el, mode, packId, memoria) {
  mode = MODES.some(m => m[0] === mode) ? mode : (localStorage.getItem(LAST_MODE) || 'reloj');
  localStorage.setItem(LAST_MODE, mode);
  el.innerHTML = `
    <div class="game-head"><h2>${t('game.title')}</h2>
      <nav class="game-modes">${MODES.map(([id, ic, label, short]) => `<a href="#/juego/${id}" class="${id === mode ? 'on' : ''}"><span>${ic}</span><em class="long">${label}</em><em class="short">${short}</em>${id === 'reto' && !state.daily[today()] ? '<i class="dotnew"></i>' : ''}</a>`).join('')}</nav>
    </div>
    <div id="gameBody"></div>`;
  const body = el.querySelector('#gameBody');
  if (mode === 'oido') return renderEar(body, packId);
  return renderRush(body, { packId, memoria: memoria === 'memoria', daily: mode === 'reto' });
}

// ---------- Time trial (and Daily challenge) ----------
// You start with 30 s. A chord appears (you don't know which comes next); when it sounds right you earn
// seconds (more if you were fast) and another appears. Every 8 chords the level goes up: the clock runs
// faster and the rewards go down, so sooner or later it ends however well you play.
const START = 30, MAX = 60, SKIP = 3, PER_LEVEL = 8;
const PREFS = 'gc-reloj';
const bonusFor = s => s < 2 ? [4, t('game.bonus.fastest')] : s < 3.5 ? [3, t('game.bonus.fast')] : s < 5 ? [2, t('game.bonus.good')] : [1, ''];
const multFor = combo => Math.min(4, 1 + Math.floor(combo / 4));
const levelFor = hits => 1 + Math.floor(hits / PER_LEVEL);
const drainFor = L => 1 + 0.1 * (L - 1);       // level 4: the clock runs 1.3 times faster
const prizeFor = L => Math.pow(0.85, L - 1);    // level 4: rewards at 61 %
const fmtS = x => num(Math.round(x * 2) / 2);
const fmtN = n => num(n);

function renderRush(el, { packId, memoria, daily }) {
  const prefs = JSON.parse(localStorage.getItem(PREFS) || '{}');
  const songs = songPacks(), hard = hardPack();
  const packs = [...PACKS, ...songs, ...(hard ? [hard] : [])];
  const day = today();
  let pack = daily ? dailyPack(day) : packs.find(p => p.id === (packId || prefs.pack)) || packs[0];
  let hide = daily ? false : (packId ? memoria : !!prefs.hide);
  const recKey = () => pack.id + (hide ? ':memoria' : '');
  const rec = () => state.timeRecords[recKey()];
  const done = () => state.daily[day];

  const badgeFor = id => {
    const n = levelOf(state.timeRecords[id]), m = levelOf(state.timeRecords[id + ':memoria']);
    return (n ? `<span title="${t('game.badge.levelTitle')}">${t('game.badge.level', { n })}</span>` : '') + (m ? `<span title="${t('game.badge.memoTitle')}">🧠 ${m}</span>` : '');
  };
  const grid = list => `<div class="rush-packs">${list.map(p => packCard(p, p.id === pack.id, badgeFor(p.id))).join('')}</div>`;

  const setupHTML = daily ? `
      <div class="daily-hero">
        <div class="daily-date">${date(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <h3>${t('game.daily.title', { pack: esc(pack.name) })}</h3>
        <div class="rush-pack-chords">${pack.chords.map(c => `<i>${esc(c)}</i>`).join('')}</div>
        <p class="muted small">${t('game.daily.intro')}</p>
        <div id="dailyRes"></div>
      </div>` : `
      <p class="muted small">${t('game.rush.intro', { start: START, per: PER_LEVEL, skip: SKIP })}</p>
      ${grid(PACKS)}
      ${songs.length ? `<h4 class="rush-sub">${t('game.rush.songs')}</h4>${grid(songs)}` : ''}
      <h4 class="rush-sub">${t('game.rush.improve')}</h4>
      ${hard ? grid([hard]) + `<p class="small muted hard-note">${t('game.rush.hardNote', { list: hard.pairs.map(p => `<b>${esc(p.from)} → ${esc(p.to)}</b> ${fmtS(p.avg)} s`).join(' · ') })}</p>`
      : `<p class="small muted hard-note">${t('game.rush.hardEmpty')}</p>`}
`;

  el.innerHTML = `
    <div class="card rush" data-stage="setup">
      <div class="rush-setup">
        ${setupHTML}
        <div class="rush-opts">${daily ? '' : `<label class="small memo"><input type="checkbox" id="hide" ${hide ? 'checked' : ''}> ${t('game.memo')}</label>`}${sensHTML()}</div>
        <div class="rush-foot">
        <div class="rush-best small muted" id="best"></div>
        <div class="rush-gos">
          ${daily ? `<button class="btn big" id="practice" title="${t('game.practiceTitle')}">${t('game.practiceBtn')}</button>` : ''}
          <button class="btn primary big rush-go" id="go">${t('game.play')}</button>
        </div>
        ${daily ? `<p class="small muted practice-note">${t('game.practiceNote')}</p>` : ''}
        </div>
      </div>
      <div class="rush-play">
        <div class="rush-hud">
          <div class="rush-stat"><span>${t('game.hud.points')}</span><b id="score">0</b></div>
          <div class="rush-clock"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" class="bg"/><circle cx="50" cy="50" r="44" class="fg" id="ring"/></svg><b id="secs">${START}</b></div>
          <div class="rush-stat"><span>${t('game.hud.streak')}</span><b id="combo">0</b><em id="mult"></em></div>
        </div>
        <div class="rush-level"><b id="level">${t('game.level', { n: 1 })}</b><span class="rush-lvbar"><i id="lvbar"></i></span></div>
        <div class="rush-stage">
          <div class="rush-card" id="card"></div>
          <div class="rush-next" title="${t('game.nextTitle')}">?</div>
          <div class="rush-pop" id="pop"></div>
        </div>
        <div class="small muted rush-heard" id="heard"></div>
        <div class="row" style="justify-content:center;gap:10px">
          <button class="btn" id="skip">${t('game.skip', { n: SKIP })}</button>
          <button class="btn" id="quit">${t('game.quit')}</button>
        </div>
      </div>
      <div class="rush-end">
        <div class="rush-badge" id="badge"></div>
        <div class="rush-final"><b id="fscore">0</b><span>${t('game.end.points')}</span></div>
        <div class="rush-sum" id="sum"></div>
        <div class="rush-slow small" id="slow"></div>
        <div class="row" style="justify-content:center;gap:10px">
          <button class="btn primary big" id="again">${t('game.again')}</button>
          ${daily ? `<button class="btn" id="retoNow" hidden>${t('game.retoNow')}</button>` : `<button class="btn" id="back">${t('game.back')}</button>`}
        </div>
      </div>
    </div>
    ${daily ? `<div class="card"><h3 style="margin-top:0">${t('game.dailyRecs')}</h3><div id="recs"></div></div>` : `<div class="card"><h3 style="margin-top:0">${t('game.recs')}</h3><div id="recs"></div></div>`}`;

  const $ = s => el.querySelector(s);
  const root = $('.rush');
  const stage = s => root.dataset.stage = s;
  const savePrefs = () => { if (!daily) localStorage.setItem(PREFS, JSON.stringify({ pack: pack.id, hide })); };
  const showBest = () => {
    if (daily) {
      const d = done();
      $('#dailyRes').innerHTML = d ? `<div class="daily-done">${t('game.daily.done', { score: fmtN(d.score), level: d.level, hits: d.hits })}</div>` : '';
      $('#go').textContent = d ? t('game.daily.playPractice') : t('game.daily.play');
      $('#practice').hidden = !!d; el.querySelector('.practice-note').hidden = !!d;
      $('#best').textContent = '';
      return;
    }
    const r = rec();
    $('#best').textContent = r ? t('game.best.record', { pack: pack.name, memo: hide ? t('game.best.memo') : '', best: fmtN(r.best), level: levelOf(r) }) : t('game.best.none');
  };
  const showRecs = () => {
    if (daily) {
      const rows = Object.entries(state.daily).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14);
      $('#recs').innerHTML = rows.length ? `<div class="tablewrap"><table class="records"><tr><th>${t('game.th.day')}</th><th>${t('game.th.group')}</th><th>${t('game.th.level')}</th><th>${t('game.th.points')}</th><th>${t('game.th.chords')}</th></tr>
        ${rows.map(([d, r]) => `<tr><td>${date(d + 'T12:00:00', { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>${esc(packNameOf(r.packId, r.pack))}</td><td>⭐ ${r.level}</td><td><b>${fmtN(r.score)}</b></td><td>${r.hits}</td></tr>`).join('')}</table></div>`
        : `<p class="muted small">${t('game.daily.none')}</p>`;
      return;
    }
    const rows = Object.entries(state.timeRecords).map(([k, r]) => {
      const [id, m] = k.split(':'); const p = packs.find(x => x.id === id);
      return { name: (p ? p.name : id.startsWith('song-') ? t('game.song') : id) + (m ? t('game.best.memo') : ''), ...r };
    }).sort((a, b) => levelOf(b) - levelOf(a) || b.best - a.best);
    $('#recs').innerHTML = rows.length ? `<div class="tablewrap"><table class="records"><tr><th>${t('game.th.group')}</th><th>${t('game.th.level')}</th><th>${t('game.th.record')}</th><th>${t('game.th.chords')}</th><th>${t('game.th.last')}</th><th>${t('game.th.tries')}</th></tr>
      ${rows.map(r => `<tr><td>${esc(r.name)}</td><td>⭐ ${levelOf(r)}</td><td><b>${fmtN(r.best)}</b></td><td>${r.chords}</td><td>${fmtN(r.last)}</td><td>${r.tries}</td></tr>`).join('')}</table></div>`
      : `<p class="muted small">${t('game.recs.none')}</p>`;
  };
  const paintBadges = () => el.querySelectorAll('[data-lvl]').forEach(b => {
    b.innerHTML = badgeFor(b.dataset.lvl);
    b.closest('.rush-pack').classList.toggle('done', !!b.innerHTML);
  });
  showBest(); showRecs(); paintBadges(); bindSens(el);

  el.querySelectorAll('[data-pack]').forEach(b => b.onclick = () => {
    pack = packs.find(p => p.id === b.dataset.pack);
    el.querySelectorAll('[data-pack]').forEach(x => x.classList.toggle('on', x === b));
    savePrefs(); showBest();
  });
  if ($('#hide')) $('#hide').onchange = e => { hide = e.target.checked; savePrefs(); showBest(); };

  // ---------- partida ----------
  let running = false, raf = 0, usedMic = false, left = START, last = 0, rand = Math.random, counts = false;
  let cur = null, prev = null, shownAt = 0, hold = 0, score = 0, combo = 0, bestCombo = 0, hits = 0, skips = 0, times = [], changes = [];
  let cands = [];

  const pick = () => {
    // "Your tough changes": after a chord comes exactly the one you find hard
    if (pack.pairs && cur && rand() < 0.75) {
      const next = pack.pairs.filter(p => p.from === cur.name).map(p => findChord(p.to)).filter(Boolean);
      if (next.length) return next[Math.floor(rand() * next.length)];
    }
    const pool = cands.filter(c => !cur || (c.name !== cur.name && !sameSound(c, cur)));
    return pool[Math.floor(rand() * pool.length)];
  };
  const showCard = () => {
    $('#card').innerHTML = `${hide ? '' : diagramSVG(cur, 150)}<div class="rush-name">${esc(cur.name)}</div>`;
    const c = $('#card'); c.classList.remove('in'); void c.offsetWidth; c.classList.add('in');
    shownAt = performance.now(); hold = 0;
  };
  const pop = (text, kind) => {
    const p = document.createElement('div'); p.className = 'rush-float ' + kind; p.textContent = text;
    $('#pop').appendChild(p); setTimeout(() => p.remove(), 1100);
  };
  const paintHud = () => {
    $('#score').textContent = fmtN(score); $('#combo').textContent = combo;
    const m = multFor(combo); $('#mult').textContent = m > 1 ? '×' + m : '';
    root.classList.toggle('hot', combo >= 4);
    $('#level').textContent = t('game.level', { n: levelFor(hits) });
    $('#lvbar').style.width = (hits % PER_LEVEL) / PER_LEVEL * 100 + '%';
  };
  const paintClock = () => {
    const C = 2 * Math.PI * 44;
    $('#ring').style.strokeDasharray = C;
    $('#ring').style.strokeDashoffset = C * (1 - Math.min(1, left / START));
    $('#secs').textContent = Math.ceil(left);
    root.classList.toggle('danger', left < 8);
  };

  function hit() {
    const secs = (performance.now() - shownAt) / 1000;
    const L = levelFor(hits);
    const [base, word] = bonusFor(secs);
    const bonus = Math.max(0.5, Math.round(base * prizeFor(L) * 2) / 2);
    combo++; bestCombo = Math.max(bestCombo, combo); hits++; times.push(secs);
    score += Math.round((100 + Math.max(0, 5 - secs) * 40) * multFor(combo) * (1 + 0.25 * (L - 1)));
    left = Math.min(MAX, left + bonus);
    if (levelFor(hits) > L) setTimeout(() => { pop(t('game.levelUp', { n: levelFor(hits) }), 'level'); root.classList.add('lvup'); setTimeout(() => root.classList.remove('lvup'), 700); }, 450);
    recordDetection(cur.name, Math.round(secs * 1000));
    if (prev) { recordChange(prev.name, cur.name, secs); changes.push({ from: prev.name, to: cur.name, t: secs }); }
    pop(`+${fmtS(bonus)} s ${word}`, 'good');
    $('#card').classList.add('ok'); setTimeout(() => $('#card')?.classList.remove('ok'), 250);
    prev = cur; cur = pick(); paintHud(); showCard();
  }
  function skip() {
    if (!running) return;
    skips++; combo = 0; left = Math.max(0, left - SKIP);
    pop(`−${SKIP} s`, 'bad');
    root.classList.add('shake'); setTimeout(() => root.classList.remove('shake'), 350);
    prev = null; // the next change isn't measured: you come from a chord you didn't play
    cur = pick(); paintHud(); showCard();
  }

  let practice = false, starting = false, gen = 0, wake = null;
  async function start(asPractice = false) {
    if (starting || running) return; // a double tap doesn't start two games
    practice = !!(daily && asPractice);
    cands = pack.chords.map(n => findChord(n)).filter(Boolean);
    if (cands.length < 2) { toast(t('game.needTwo')); return; }
    starting = true; const g = ++gen;
    try { await startMic(); }
    catch { starting = false; toast(t('game.needMic')); return; }
    if (g !== gen) { starting = false; stopMic(); return; } // you finished or left before starting
    usedMic = true;
    counts = daily && !done() && !practice;
    rand = daily && !practice ? rng(seedOf('reto-' + day)) : Math.random; // challenge: the same sequence for everyone
    stage('play');
    left = START; score = 0; combo = 0; bestCombo = 0; hits = 0; skips = 0; times = []; changes = []; cur = null; prev = null;
    paintHud(); paintClock(); $('#heard').textContent = '';
    for (const n of ['3', '2', '1']) {
      $('#card').innerHTML = `<div class="rush-count">${n}</div>`;
      await new Promise(r => setTimeout(r, 650));
      if (g !== gen) { starting = false; return; } // "Finish" during the countdown: nothing is played and the challenge isn't used up
    }
    starting = false;
    wake = keepAwake(); // the screen stays on during the game
    cur = pick(); showCard();
    running = true; last = performance.now();
    loop();
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    left -= (now - last) / 1000 * drainFor(levelFor(hits)); last = now;
    if (left <= 0) { left = 0; paintClock(); return finish(false); }
    paintClock();
    const r = detectChord(cands);
    if (!r?.chord) { hold = Math.max(0, hold - 1); return; }
    $('#heard').textContent = t('game.heard', { chord: r.chord.name });
    if (sameSound(r.chord, cur)) { if (++hold >= Math.max(3, sens().hold - 3)) hit(); } else hold = 0;
  }

  function finish(aborted) {
    gen++; wake?.(); wake = null;
    cancelAnimationFrame(raf);
    if (usedMic) stopMic();
    usedMic = false;
    if (!running) { if (aborted && root.dataset.stage === 'play') stage('setup'); return; }
    running = false;
    if (aborted && hits === 0) { stage('setup'); return; }
    const L = levelFor(hits);
    let isRecord = false, title;
    if (daily) {
      if (counts) { state.daily[day] = { score, hits, level: L, pack: pack.name, packId: pack.id }; title = t('game.end.dailyDone'); }
      else title = practice && !done() ? t('game.end.practiceReady') : t('game.end.practiceAfter');
    } else {
      const r = state.timeRecords[recKey()] || { best: 0, last: 0, tries: 0, chords: 0 };
      isRecord = score > r.best;
      r.tries++; r.last = score; if (isRecord) { r.best = score; r.chords = hits; }
      r.level = Math.max(levelOf(r), L);
      state.timeRecords[recKey()] = r;
      title = isRecord ? t('game.end.record') : hits >= 20 ? t('game.end.great') : hits >= 8 ? t('game.end.good') : t('game.end.keep');
    }
    save();
    if (hits) markPracticed(1, t('game.log.line', { mode: daily ? t('game.log.daily') : t('game.log.rush'), pack: pack.name, hits, score }));
    const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
    $('#badge').textContent = title;
    $('#badge').className = 'rush-badge' + (isRecord || (daily && counts) ? ' gold' : '');
    $('#fscore').textContent = fmtN(score);
    $('#sum').innerHTML = `<div><b>${hits}</b><span>${tn('game.sum.chords', hits)}</span></div><div><b>${bestCombo}</b><span>${t('game.sum.bestStreak')}</span></div>
      <div><b>${avg ? num(avg, 1) + ' s' : '—'}</b><span>${t('game.sum.perChange')}</span></div><div><b>${L}</b><span>${t('game.sum.level')}</span></div><div><b>${skips}</b><span>${tn('game.sum.skipped', skips)}</span></div>`;
    // the change that was hardest for you in this game
    const worst = changes.sort((a, b) => b.t - a.t)[0];
    $('#slow').innerHTML = worst && changes.length >= 3 ? t('game.slow', { from: esc(worst.from), to: esc(worst.to), s: fmtS(worst.t) }) : '';
    stage('end'); showBest(); showRecs(); paintBadges();
    if (daily) { const p = practice && !done(); $('#retoNow').hidden = !p; $('#again').textContent = p ? t('game.practiceAgain') : t('game.again'); }
    checkAchievements();
  }

  $('#go').onclick = () => start(false);
  $('#again').onclick = () => start(practice);
  if (daily) { $('#practice').onclick = () => start(true); $('#retoNow').onclick = () => start(false); }
  if ($('#back')) $('#back').onclick = () => stage('setup');
  $('#skip').onclick = skip;
  $('#quit').onclick = () => finish(true);
  return () => finish(true);
}
