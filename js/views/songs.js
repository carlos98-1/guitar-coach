import { state, save, STATUSES, statusLabel, getSong, upsertSong, deleteSong, songPlayed, songChords, exportJSON, importJSON, chordInfo, CHORD_STATUS_LABEL, songStars, starsHTML, announce, songCompleted, syncStatus, STAR_MAX } from '../store.js';
import { parseSheet, renderSheet, lyricLines, fetchSyncedAll, fetchSyncedById, pickSynced, alignTimes, fmt, migrateTimes } from '../sheet.js';
import { findChord, diagramSVG } from '../chords.js';
import { videoId, createPlayer } from '../youtube.js';
import { toast, esc, refresh, keepAwake } from '../ui.js';
import { icon } from '../icons.js';
import { PRESETS, strumHTML, playStrum, parseStrum } from '../strum.js';
import { createListener, sensHTML, bindSens } from '../listen.js';
import { recordDetection } from '../store.js';
import { flash } from './chords.js';
import { findSheet, searchVideos, songFromVideo, searchTabs, getVerified, sendVerified, isTabUrl } from '../tabs.js';
import { tidySheet } from '../cleanup.js';
import { findTempo } from '../tempo.js';
import { createVoiceFollower, guessLang, voiceSupported, releaseVoice } from '../voice.js';
import { t, tn, date, lang } from '../i18n.js';
import { status as syncStatus2, onStatus as onSyncStatus, connect as connectSync, connectCode, TOKEN_URL, forget as forgetSync, syncNow } from '../sync.js';

let filter = 'todas', query = '';
let sortBy = localStorage.getItem('gc-orden') || 'estado';
let only = { sheet: false, video: false };
const TAB_LABEL = { 'en-proceso': t('songs.tab.inProgress'), puliendo: t('songs.tab.polishing'), 'por-comenzar': t('songs.tab.notStarted'), aprendida: t('songs.tab.learned') };
const SORTS = [['estado', t('songs.sort.status')], ['az', t('songs.sort.az')], ['artista', t('songs.sort.artist')], ['reciente', t('songs.sort.recent')], ['estrellas', t('songs.sort.stars')], ['nuevas', t('songs.sort.newest')]];

// ================= Lista =================
export function renderSongList(el) {
  const counts = Object.fromEntries(STATUSES.map(s => [s.id, state.songs.filter(x => x.status === s.id).length]));
  el.innerHTML = `
    <div class="row"><h2>${t('songs.list.title')}</h2><span class="spacer"></span><a class="btn primary" href="#/editar/nueva">${icon('mas')} ${t('songs.list.new')}</a></div>
    <input type="search" id="q" placeholder="${t('songs.list.search')}" value="${esc(query)}">
    <nav class="stabs" id="stabs" aria-label="${t('songs.list.filterAria')}">
      ${['en-proceso', 'puliendo', 'por-comenzar', 'aprendida'].map(id => STATUSES.find(x => x.id === id)).filter(Boolean).map(s => `<button data-f="${s.id}" class="${filter === s.id ? 'on' : ''}" aria-pressed="${filter === s.id}">${TAB_LABEL[s.id] || s.label}<small>${counts[s.id]}</small></button>`).join('')}
      <i class="stabs-bar" id="stabsBar"></i>
    </nav>
    <div class="list-tools">
      <span class="small muted" id="nshown"></span>
      <div class="sort-menu">
        <button class="sort-btn" id="sortBtn" aria-haspopup="true" aria-expanded="false"></button>
        <div class="sort-pop" id="sortPop" hidden>
          <h5>${t('songs.sort.by')}</h5>
          ${SORTS.map(([k, l]) => `<button class="it ${k === sortBy ? 'on' : ''}" data-sort="${k}">${l}</button>`).join('')}
          <hr><h5>${t('songs.filter.only')}</h5>
          <label><input type="checkbox" data-only="sheet" ${only.sheet ? 'checked' : ''}> ${t('songs.filter.withSheet')}</label>
          <label><input type="checkbox" data-only="video" ${only.video ? 'checked' : ''}> ${t('songs.filter.withVideo')}</label>
        </div>
      </div>
    </div>
    <div class="card" style="padding:0" id="list"></div>
    <div class="card sync-card" id="syncCard"></div>
    <div class="card">
      <h3 style="margin-top:0">${t('songs.backup.title')}</h3>
      <p class="small muted">${t('songs.backup.text')}</p>
      <div class="row sync-btns">
        <button class="btn" id="exp">${icon('bajar')} ${t('songs.backup.download')}</button>
        <label class="btn" style="margin:0">${icon('subir')} ${t('songs.backup.restore')}<input type="file" id="imp" accept=".json" hidden></label>
      </div>
    </div>`;

  const order = { 'en-proceso': 0, puliendo: 1, 'por-comenzar': 2, aprendida: 3 };
  const draw = () => {
    const q = query.toLowerCase();
    let list = state.songs
      .filter(s => filter === 'todas' || s.status === filter)
      .filter(s => !q || (s.title + ' ' + s.artists.join(' ')).toLowerCase().includes(q))
      .filter(s => (!only.sheet || s.sheet) && (!only.video || s.youtube));
    const byTitle = (a, b) => a.title.localeCompare(b.title, 'en');
    const cmp = {
      estado: (a, b) => order[a.status] - order[b.status] || byTitle(a, b),
      az: byTitle,
      artista: (a, b) => (a.artists[0] || '~').localeCompare(b.artists[0] || '~', 'en') || byTitle(a, b),
      reciente: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || byTitle(a, b),
      estrellas: (a, b) => songStars(b).n - songStars(a).n || order[a.status] - order[b.status] || byTitle(a, b),
      nuevas: () => 0,
    }[sortBy] || byTitle;
    list.sort(cmp);
    if (sortBy === 'nuevas') list.reverse();
    el.querySelector('#nshown').textContent = tn('songs.list.count', list.length);
    el.querySelector('#list').innerHTML = list.map(s => {
      const chords = songChords(s);
      return `<div class="song-row" data-id="${s.id}">
        <div class="ta"><span class="t">${esc(s.title)}</span> <span class="a">${esc(s.artists.join(', ') || '—')}${chords.length ? ' · ' + chords.join(' ') : ''}</span></div>
        <div class="badges">
          ${s.youtube ? '<span title="' + t('songs.list.hasVideo') + '">' + icon('play') + '</span>' : ''}${s.sheet ? '<span title="' + t('songs.list.hasSheet') + '">' + icon('doc') + '</span>' : ''}
          ${starsHTML(songStars(s).n)}<span class="pill st-${s.status}">${statusLabel(s.status)}</span>
        </div></div>`;
    }).join('') || (state.songs.length ? `<p class="muted" style="padding:14px">${t('songs.list.noMatch')}</p>`
      : `<div class="empty-songs"><b>${t('songs.list.emptyTitle')}</b><p class="muted small">${t('songs.list.emptyText')}</p><a class="btn primary" href="#/editar/nueva">${icon('mas')} ${t('songs.list.addFirst')}</a></div>`);
    el.querySelectorAll('.song-row').forEach(r => r.onclick = () => location.hash = '#/cancion/' + r.dataset.id);
  };
  draw();
  el.querySelector('#q').oninput = e => { query = e.target.value; draw(); };
  // status tabs: with none chosen the orange bar covers them all (= all songs);
  // choosing one shrinks the bar onto it; tapping it again releases it and the bar stretches back
  const tabs = el.querySelector('#stabs'), bar = el.querySelector('#stabsBar');
  const moveBar = (animate = true) => {
    const btns = [...tabs.querySelectorAll('[data-f]')];
    const on = btns.find(b => b.dataset.f === filter);
    const a = on || btns[0], z = on || btns[btns.length - 1];
    bar.style.transition = animate ? '' : 'none';
    bar.style.left = a.offsetLeft + 'px';
    bar.style.width = (z.offsetLeft + z.offsetWidth - a.offsetLeft) + 'px';
    tabs.classList.toggle('all', !on);
  };
  tabs.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    filter = filter === b.dataset.f ? 'todas' : b.dataset.f;
    tabs.querySelectorAll('[data-f]').forEach(x => { x.classList.toggle('on', x.dataset.f === filter); x.setAttribute('aria-pressed', x.dataset.f === filter); });
    moveBar(); draw();
  });
  requestAnimationFrame(() => moveBar(false));
  const onResize = () => moveBar(false);
  addEventListener('resize', onResize);
  // “Sort” menu
  const sortBtn = el.querySelector('#sortBtn'), pop = el.querySelector('#sortPop');
  const paintSort = () => {
    const n = (only.sheet ? 1 : 0) + (only.video ? 1 : 0);
    sortBtn.innerHTML = `⇅ ${SORTS.find(x => x[0] === sortBy)?.[1] || t('songs.sort.label')}${n ? ` <span class="sort-n">+${n}</span>` : ''} <i>▾</i>`;
  };
  paintSort();
  const closePop = () => { pop.hidden = true; sortBtn.setAttribute('aria-expanded', 'false'); };
  sortBtn.onclick = e => { e.stopPropagation(); pop.hidden = !pop.hidden; sortBtn.setAttribute('aria-expanded', String(!pop.hidden)); };
  pop.onclick = e => e.stopPropagation();
  const outside = () => closePop();
  document.addEventListener('click', outside);
  pop.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => {
    sortBy = b.dataset.sort; localStorage.setItem('gc-orden', sortBy);
    pop.querySelectorAll('[data-sort]').forEach(x => x.classList.toggle('on', x === b));
    paintSort(); draw(); closePop();
  });
  pop.querySelectorAll('[data-only]').forEach(c => c.onchange = () => { only[c.dataset.only] = c.checked; paintSort(); draw(); });
  el.querySelector('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportJSON()], { type: 'application/json' }));
    a.download = `guitar-coach-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  el.querySelector('#imp').onchange = async e => {
    try { importJSON(await e.target.files[0].text()); toast(t('songs.backup.restored')); refresh(); }
    catch (err) { toast(t('songs.backup.readError', { msg: err.message })); }
  };
  const unSync = renderSyncCard(el.querySelector('#syncCard'));
  return () => { removeEventListener('resize', onResize); document.removeEventListener('click', outside); unSync(); };
}

// ----- Your progress on all your devices (secret GitHub Gist, like Habla) -----
function renderSyncCard(box) {
  let adding = false, showCode = false, joinErr = '';
  const ago = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? t('sync.justNow') : m < 60 ? t('sync.minAgo', { n: m }) : date(ms, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const draw = (st = syncStatus2()) => {
    box.innerHTML = st.on ? `
      <h3 style="margin-top:0">${icon('check')} ${t('sync.titleOn')}</h3>
      <p class="small muted">${t('sync.textOn')}</p>
      <p class="small ${st.error ? 'bad' : 'muted'}" id="syncState">${st.working ? t('sync.working') : st.error || (st.pending ? t('sync.pending') : st.last ? t('sync.ok', { when: ago(st.last) }) : '')}</p>
      ${showCode ? `<p class="small">${t('sync.codeHelp')}</p><div class="sync-code"><code class="sync-secret">${esc(connectCode())}</code><button class="btn" data-copy>${t('sync.copy')}</button></div>` : ''}
      <div class="row"><button class="btn" data-now>${t('sync.now')}</button><button class="btn" data-code>${t('sync.addDevice')}</button><span class="spacer"></span><button class="linkish small" data-forget>${t('sync.forget')}</button></div>`
    : `
      <h3 style="margin-top:0">${t('sync.title')}</h3>
      <p class="small muted sync-short">${t('sync.textOff')}</p>
      ${adding ? `<ol class="small sync-steps">
          <li>${t('sync.step1', { url: TOKEN_URL })}</li>
          <li>${t('sync.step2')}</li>
          <li>${t('sync.step3')}</li></ol>
        <div class="tab-link"><input type="password" id="syncIn" placeholder="ghp_… or GCSYNC:…" autocomplete="off" autocapitalize="off" spellcheck="false" style="font-size:16px"><button class="btn primary" data-join>${t('sync.connect')}</button></div>
        <p class="small ${joinErr ? 'bad' : 'muted'}" id="syncMsg">${esc(joinErr)}</p>`
      : `<div class="row sync-btns"><button class="btn primary" data-start>${t('sync.start')}</button></div>`}`;
    const $ = s => box.querySelector(s);
    $('[data-start]')?.addEventListener('click', () => { adding = true; draw(); $('#syncIn').focus(); });
    $('[data-join]')?.addEventListener('click', async e => {
      const msg = $('#syncMsg'), btn = e.currentTarget; msg.textContent = t('sync.looking'); btn.disabled = true; joinErr = '';
      try { await connectSync($('#syncIn').value); adding = false; toast(t('sync.connected')); draw(); }
      catch (err) { joinErr = err.message; forgetSync(); draw(); }
    });
    $('[data-copy]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(connectCode()); toast(t('sync.copied')); } catch { toast(t('sync.copyFail')); } });
    $('[data-code]')?.addEventListener('click', () => { showCode = !showCode; draw(); });
    $('[data-now]')?.addEventListener('click', () => syncNow());
    $('[data-forget]')?.addEventListener('click', () => { if (confirm(t('sync.forgetConfirm'))) { forgetSync(); adding = showCode = false; draw(); } });
  };
  draw();
  // redraw on every sync change, except while you're typing in the token box
  return onSyncStatus(st => { const a = document.activeElement; if (box.isConnected && !(a?.tagName === 'INPUT' && box.contains(a))) draw(st); });
}

// ================= Song page layouts =================
// Each layout spreads the same blocks across columns. It runs before the player is created,
// because moving a YouTube video restarts it.
const WIDE = '(min-width: 900px)';
const LAYOUTS = {
  actual: { wide: [['row', ['head']], ['strip', ['chords', 'strum']], ['col', ['video', 'sheet', 'notes']]] },
  estudio: { wide: [['row', ['head']], ['cols', [['main', ['video', 'sheet']], ['side sticky', ['chords', 'strum', 'notes']]]]] },
  lado: { wide: [['row', ['head']], ['strip', ['chords', 'strum']], ['cols', [['left sticky', ['video']], ['main', ['sheet', 'notes']]]]] },
  foco: { wide: [['row', ['head']], ['cols', [['left sticky', ['video', 'strum', 'notes']], ['main', ['sheet']], ['right sticky', ['chords']]]]] },
  dock: { wide: [['col', ['head', 'video', 'sheet', 'notes']], ['dock', ['chords', 'strum']]], narrow: [['col', ['head', 'video', 'sheet', 'notes']], ['dock', ['chords', 'strum']]] },
};
// phone: lyrics right under the video; chords, microphone and strumming in a bar fixed at the bottom
const NARROW = [['col', ['head', 'video', 'sheet', 'notes']], ['dock phone', ['chords', 'strum']]];
const stageStrumHTML = strum => strumHTML(strum) ||
  `<select class="stage-strum-pick" aria-label="${t('songs.stage.pickStrumAria')}"><option value="">${t('songs.stage.pickStrum')}</option>${PRESETS.map(p => `<option value="${p.p}">${p.name}</option>`).join('')}</select>`;

function arrangeSong(sd) {
  const d = document.documentElement.dataset.diseno || 'actual';
  const L = LAYOUTS[d] || LAYOUTS.actual;
  const plan = matchMedia(WIDE).matches ? L.wide : (L.narrow || NARROW);
  const parts = {};
  for (const k of ['head', 'chords', 'strum', 'video', 'sheet', 'notes']) parts[k] = sd.querySelector(':scope > .sd-' + k);
  const box = (cls, keys) => {
    const b = document.createElement('div'); b.className = 'sd-box sd-' + cls.split(' ').join(' sd-');
    for (const k of keys) {
      if (Array.isArray(k)) b.appendChild(box(k[0], k[1]));
      else if (parts[k]) b.appendChild(parts[k]);
    }
    return b;
  };
  const frag = document.createDocumentFragment();
  for (const [cls, keys] of plan) frag.appendChild(box(cls, keys));
  sd.replaceChildren(frag);
  sd.dataset.layout = d;
  sd.classList.toggle('wide', matchMedia(WIDE).matches);
}

const starsBoxHTML = stars => `<summary title="${t('songs.stars.howTitle')}">${starsHTML(stars.n)}</summary>
  <div class="stars-pop"><b>${t('songs.stars.heading', { n: stars.n, max: STAR_MAX })}</b>
    ${stars.steps.map(x => `<div class="star-step ${x.done ? 'done' : ''}"><span>${x.done ? '★' : '☆'}</span><div><b>${x.title}</b> · ${x.text}<small>${x.done ? t('songs.stars.done') : x.have}${!x.done && x.href ? ` · <a href="${x.href}">${t('songs.stars.goGame')}</a>` : ''}</small></div></div>`).join('')}
  </div>`;

// ================= Detalle =================
export function renderSong(el, id) {
  const song = getSong(id);
  if (!song) { el.innerHTML = `<p>${t('songs.notFound')}</p>`; return; }
  if (!song.tablOk) { // once: old timings counted the tab as lyrics
    const m = migrateTimes(song.sheet || '', song.times || {});
    if (m) song.times = m;
    song.tablOk = true; save();
  }
  const blocks = parseSheet(song.sheet);
  const lines = lyricLines(blocks);
  const chords = songChords(song).map(findChord).filter(Boolean);
  const vid = videoId(song.youtube);

  if (syncStatus(song)) save(); // the status follows the stars (also with what was already earned)
  const stLabel = STATUSES.find(x => x.id === song.status)?.label || '';
  const stars = songStars(song);
  el.innerHTML = `
  <div class="sd">
    <header class="sd-head">
      <a href="#/canciones" class="small sd-back">${icon('volver')} ${t('songs.detail.back')}</a>
      <div class="sd-title">
        <h2>${esc(song.title)}</h2>
        <span class="sd-artist">${esc(song.artists.join(', '))}</span>
        <label class="status-pill st-${song.status}" title="${t('songs.detail.statusTitle')}">${esc(stLabel)}
          <select id="status" aria-label="${t('songs.status')}">${STATUSES.map(x => `<option value="${x.id}" ${x.id === song.status ? 'selected' : ''}>${x.label}</option>`).join('')}</select></label>
        <details class="stars-box">${starsBoxHTML(stars)}</details>
      </div>
      <div class="sd-actions">
        <button class="btn good" id="played" title="${t('songs.detail.playedTitle')}">${icon('check')}<span> ${t('songs.detail.played')}</span></button>
        <a class="btn" href="#/editar/${song.id}" title="${t('songs.detail.edit')}">${icon('lapiz')}<span> ${t('songs.detail.edit')}</span></a>
        <details class="sd-settings" id="sdSettings"><summary class="btn" title="${t('songs.settings.title')}">${icon('ajustes')}<span> ${t('songs.settings.label')}</span></summary>
          <div class="sd-set-pop">
            <div class="sd-set-head"><b>${t('songs.settings.label')}</b><button type="button" class="btn ghost icon-btn" data-close-set aria-label="${t('songs.close')}">${icon('cerrar')}</button></div>
            ${chords.length ? `<section><h5>${t('songs.settings.mic')}</h5>
              ${vid ? `<label class="inline small"><input type="checkbox" id="phones" ${localStorage.getItem('gc-audifonos') === '1' ? 'checked' : ''}> ${t('songs.settings.phones')}</label>` : ''}
              ${sensHTML()}</section>` : ''}
            ${vid && song.sheet ? `<section id="syncFix"><h5>${t('songs.sync.fixTitle')}</h5>
              <div class="fix-row"><span>${t('songs.sync.slightly')}</span>
          <button class="btn" data-off="0.5">${t('songs.sync.ahead')}</button><button class="btn" data-off="-0.5">${t('songs.sync.behind')}</button><b id="off" class="small muted">${(song.offset || 0).toFixed(1)} s</b></div>
        <div class="fix-row"><span>${t('songs.sync.veryOff')}</span>
          <button class="btn" id="align">${icon('diana')} ${t('songs.sync.alignBtn')}</button></div>
        <div class="fix-row"><span>${t('songs.sync.noMove')}</span>
          <button class="btn" id="mark">${icon('reloj')} ${t('songs.sync.markBtn')}</button><button class="btn ghost" id="lrc">${icon('buscar')} ${t('songs.sync.searchAgain')}</button></div>
            </section>` : ''}
            ${song.sheet && voiceSupported() ? `<section><h5>${t('songs.voice.follow')}</h5>
              <label class="inline small">${t('songs.voice.engine')} <select id="voiceMotor">
                <option value="">${t('songs.voice.engineAuto')}</option>
                <option value="whisper" ${localStorage.getItem('gc-voz-motor') === 'whisper' ? 'selected' : ''}>${t('songs.voice.engineWhisper')}</option></select></label></section>` : ''}
            <section id="tabSet"><h5>${t('songs.settings.sheet')}</h5>
              <p class="small muted" style="margin:0 0 8px">${song.tabUrl ? `${t('songs.settings.fromTabs', { url: esc(song.tabUrl) })}${song.sheetCheck ? ` · ${song.sheetCheck.ok ? t('songs.settings.complete') : '⚠️ ' + esc(song.sheetCheck.reasons[0])}` : ''}` : song.sheet ? t('songs.settings.pasted') : t('songs.settings.noSheet')}</p>
              <div class="tab-alts" id="tabAlts"></div>
              <div class="tab-link"><input type="url" id="tabLink" placeholder="${t('songs.settings.linkPlaceholder')}"><button class="btn" id="tabLinkGo">${t('songs.settings.use')}</button></div>
              <p class="small muted" id="tabSetMsg" style="margin:6px 0 0"></p>
            </section>
            <section><h5>${t('songs.settings.page')}</h5><div class="row">
              ${vid ? `<button class="btn" id="vidChange">${t('songs.video.change')}</button>` : ''}
              <a class="btn" href="disenos.html">${t('songs.settings.design')}</a>
              ${song.sheet ? `<button type="button" class="btn" id="printBtn">${icon('doc')} ${t('songs.print.btn')}</button>` : ''}</div></section>
          </div></details>
        ${song.sheet ? `<button class="btn primary" id="stageBtn">${icon('pantalla')}<span class="big-lbl"> ${t('songs.stage.btnBig')}</span><span class="phone-lbl"> ${t('songs.stage.btnPhone')}</span></button>` : ''}
      </div>
      <div class="sd-meta small muted">${song.playCount ? tn('songs.detail.playCount', song.playCount, { date: date(song.lastPlayed) }) : t('songs.detail.neverPlayed')}${song.tabUrl ? ` · <a href="${esc(song.tabUrl)}" target="_blank" rel="noopener">${t('songs.detail.originalSheet')}</a>` : ''}</div>
    </header>

    ${chords.length ? `<section class="sd-chords">
      <div class="song-chords">${chords.map(c => {
      const st = chordInfo(c.name).status;
      const n = state.chords[c.name]?.detected || 0;
      return `<a class="mini" data-c="${esc(c.name)}" href="#/acordes/${encodeURIComponent(c.name)}" title="${CHORD_STATUS_LABEL[st]}">${diagramSVG(c, 62)}<div class="pill cs-${st}" style="margin:2px 0 2px">${c.name}</div><div class="mini-n">${n}×</div></a>`;
    }).join('')}</div>
      <div class="listen-bar compact">
        <span class="mic-state" id="micState"><span class="dot"></span><span id="micLabel">${t('songs.mic.starting')}</span></span>
        <span class="heard-now" id="heardNow"></span>
        <button class="btn" id="retry" hidden>${icon('mic')}<span class="big-lbl"> ${t('songs.mic.activate')}</span><span class="phone-lbl"> ${t('songs.mic.countChords')}</span></button>
        <button class="btn dock-strum-btn" id="dockStrum" aria-expanded="false">${icon('play')} ${t('songs.strum.label')}</button>
      </div>
    </section>` : ''}

    <section class="sd-strum">
      <div class="strum-line">
        <b class="lbl">${t('songs.strum.label')}</b>
        <div id="strumView" class="strum-inline">${strumHTML(song.strum) || `<button class="linkish small" data-open-strum>${t('songs.strum.pickOne')}</button>`}</div>
        <button class="btn primary icon-btn" id="strumPlay" title="${t('songs.strum.listen')}" aria-label="${t('songs.strum.listen')}" ${parseStrum(song.strum).length ? '' : 'disabled'}>${icon('play')}</button>
        <button class="btn ghost icon-btn" id="strumEditBtn" title="${t('songs.strum.change')}" aria-label="${t('songs.strum.change')}">${icon('lapiz')}</button>
      </div>
      <div class="strum-edit" id="strumEdit" hidden>
        <input type="text" id="strumIn" value="${esc(song.strum || '')}" placeholder="${t('songs.strum.placeholder')}" autocomplete="off">
        <select id="strumPre"><option value="">${t('songs.strum.pickOneDots')}</option>${PRESETS.map(p => `<option value="${p.p}">${p.name} · ${p.p}</option>`).join('')}</select>
        <label class="inline">${t('songs.strum.tempo')} <input type="number" id="bpm" min="40" max="220" value="${song.bpm || 90}"></label><span class="small muted" id="bpmFrom">${song.bpmFrom === 'deezer' ? t('songs.strum.fromDeezer') : ''}</span>
        ${chords.length ? `<label class="inline">${t('songs.strum.withChord')} <select id="strumChord">${chords.map(c => `<option>${c.name}</option>`).join('')}</select></label>` : ''}
        <p class="small muted">${t('songs.strum.legend')}</p>
      </div>
    </section>

    <section class="sd-video">
    <div class="card vid-pick" id="vidPick" hidden></div>
    ${vid ? `
    <div class="player-wrap">
      <div class="player" id="playerBox"><div id="player"></div></div>
      ${song.sheet ? `
      <div class="sync-bar">
        <span class="sync-state" id="syncState"></span>
        <label class="inline small"><input type="checkbox" id="follow" checked> ${t('songs.video.followLyrics')}</label>
        <button class="btn ghost small" id="mini" title="${t('songs.video.resize')}" aria-label="${t('songs.video.resize')}">${icon('canciones')}</button>
      </div>
` : `<div class="sync-bar"><button class="btn ghost small" id="mini" title="${t('songs.video.resize')}" aria-label="${t('songs.video.resize')}">${icon('canciones')}</button></div>`}
      ${song.sheet ? `<div class="sync-check" id="syncCheck" hidden>
        <span class="sc-text" id="scText"></span>
        <div class="sc-btns">
          <button type="button" class="btn small" id="scAlign">${icon('diana')} ${t('songs.check.alignBtn')}</button>
          <button type="button" class="btn small" data-off="-0.5" title="${t('songs.check.earlierTitle')}">−0,5 s</button><button type="button" class="btn small" data-off="0.5" title="${t('songs.check.laterTitle')}">+0,5 s</button>
          <button type="button" class="btn small primary" id="scOk">${icon('check')} ${t('songs.check.ok')}</button>
          <button type="button" class="btn ghost small icon-btn" id="scClose" aria-label="${t('songs.close')}">${icon('cerrar')}</button>
        </div>
      </div>` : ''}
      <div id="markbar" class="sync-bar" hidden>
        <span>${t('songs.mark.help')}</span>
        <button class="btn primary" id="stamp">${t('songs.mark.stamp')}</button>
        <button class="btn" id="undo">${t('songs.mark.undo')}</button>
        <button class="btn" id="endmark">${t('songs.mark.done')}</button>
      </div>
    </div>` : `<div class="card small" id="vidMsg">${icon('buscar')} ${t('songs.video.searching')}</div>`}
    </section>

    <section class="sd-sheet">
    ${song.sheet && voiceSupported() ? `<div class="voice-bar"><button class="btn" id="voiceBtn">${icon('mic')} ${t('songs.voice.follow')}</button><span class="vu" title="${t('songs.voice.volume')}" hidden><i></i></span><span class="small muted" id="voiceSpeed" title="${t('songs.voice.speedTitle')}"></span><button class="linkish small" id="voiceReplay" title="${t('songs.voice.replayTitle')}" hidden>${t('songs.voice.replay')}</button>
      <span class="heard-voice small"></span><span class="small muted" id="voiceState">${t('songs.voice.idle')}</span></div>` : ''}
    ${song.sheet && song.sheetCheck && !song.sheetCheck.ok ? `<div class="sheet-warn" id="sheetWarn">⚠️ <span>${t('songs.sheet.warn', { reasons: esc(song.sheetCheck.reasons.join(', ')) })}</span>
      <button class="btn small" data-open-tabs>${t('songs.sheet.change')}</button><button class="btn ghost small" id="warnOk" title="${t('songs.sheet.warnOkTitle')}">${t('songs.sheet.warnOk')}</button></div>` : ''}
    <div class="card sheet" id="sheet">${song.sheet ? renderSheet(blocks, song.times) : `<p class="muted" id="tabMsg">${icon('buscar')} ${t('songs.sheet.searching')}</p><div id="tabPick"></div>`}</div>
    </section>
    ${song.notes ? `<section class="sd-notes card"><h3>${t('songs.detail.notes')}</h3>${esc(song.notes).replace(/\n/g, '<br>')}</section>` : ''}
  </div>
    <div class="stage" id="stage" hidden>
      <div class="stage-bar">
        <b class="stage-title">${esc(song.title)}</b>
        ${chords.length ? `<div class="stage-now ${vid ? 'paused' : ''}" id="stageNow" title="${t('songs.stage.nowTitle')}"><div class="sn-now"><span class="sn-k">${t('songs.stage.now')}</span><div class="sn-d"></div></div><div class="sn-next"><span class="sn-k">${t('songs.stage.next')}</span><div class="sn-d"></div></div></div>` : ''}
        ${chords.length ? `<div class="stage-chords" title="${t('songs.stage.chordsTitle')}">${chords.map(c => `<div class="sc">${diagramSVG(c, 40)}<b>${c.name}</b></div>`).join('')}</div>` : ''}
        <div class="stage-strum" title="${t('songs.strum.label')}">${stageStrumHTML(song.strum)}</div>
        <span class="heard-voice small stage-heard"></span>
        <span class="spacer"></span>
        <div class="seg-ctl" title="${t('songs.stage.viewTitle')}"><button class="btn" data-sm="fit" title="${t('songs.stage.fitTitle')}">${t('songs.stage.fit')}</button><button class="btn" data-sm="scroll" title="${t('songs.stage.scrollTitle')}">${t('songs.stage.scroll')}</button></div>
        <button class="btn" id="sMinus" title="${t('songs.stage.smaller')}" aria-label="${t('songs.stage.smaller')}">A−</button><button class="btn" id="sPlus" title="${t('songs.stage.bigger')}" aria-label="${t('songs.stage.bigger')}">A+</button>
        <label class="inline" id="sSpeedBox">${t('songs.stage.speed')} <input type="range" id="sSpeed" min="4" max="90"></label>
        ${song.sheet && voiceSupported() ? `<span class="vu" title="${t('songs.voice.volume')}" hidden><i></i></span><button class="btn tb" id="sVoice" title="${t('songs.voice.follow')}" aria-label="${t('songs.voice.follow')}">${icon('mic')}<small>${t('songs.stage.lblVoice')}</small></button>` : ''}
        <button class="btn primary tb" id="sPlay" title="${t('songs.stage.playTitle')}" aria-label="${t('songs.stage.playTitle')}"><span class="tb-i">${icon('play')}</span><small>${t('songs.stage.lblPlay')}</small></button>
        ${vid ? `<button class="btn tb" id="sVid" title="${t('songs.stage.toggleVideo')}" aria-label="${t('songs.stage.toggleVideo')}">${icon('canciones')}<small>${t('songs.stage.lblVideo')}</small></button>` : ''}
        <button class="btn tb" id="sClose" title="${t('songs.stage.exit')}" aria-label="${t('songs.stage.exit')}">${icon('cerrar')}<small>${t('songs.stage.exit')}</small></button>
      </div>
      <div class="stage-sheet sheet" id="stageSheet">${renderSheet(blocks, song.times)}</div>
    </div>`;

  // alive = we are still on this song. Searches that finish after you leave
  // save what they found, but don't touch the new screen.
  let alive = true;
  const $ = s => alive ? el.querySelector(s) : null;
  const redraw = () => { if (alive) refresh(); };
  const awake = keepAwake({ idleMs: 10 * 60 * 1000 }); // the screen doesn't turn off while you practise
  arrangeSong(el.querySelector('.sd'));
  el.querySelector('[data-close-set]').onclick = () => $('#sdSettings').open = false;
  $('#voiceMotor')?.addEventListener('change', e => { if (e.target.value) localStorage.setItem('gc-voz-motor', e.target.value); else localStorage.removeItem('gc-voz-motor'); toast(t('songs.voice.engineSaved')); });
  bindSens(el);
  // ----- Automatic chord sheet from Ultimate Guitar -----
  const useSheet = r => {
    song.sheet = r.text; song.tabUrl = r.url; song.sheetCheck = { ok: r.quality.ok, reasons: r.quality.reasons };
    if (r.alts) song.tabAlts = r.alts;
    song.times = {}; song.timesTried = false; // the lyrics changed: they need syncing again
    save();
  };
  const qualityLine = q => q.ok ? t('songs.sheet.qualityOk', { lines: q.lines, chords: q.chords }) : t('songs.sheet.qualityBad', { reasons: q.reasons.join(', ') });
  async function loadSheet(pick) {
    const msg = $('#tabMsg'), box = $('#tabPick');
    try {
      const r = pick ? await findSheet({ ...song, tabUrl: pick }) : await findSheet(song, { video: videoId(song.youtube), onStep: n => { if (n) msg.textContent = t('songs.sheet.tryingOther', { n: n + 1 }); } });
      if (!alive) { if (r.text && (r.quality.ok || pick) && !song.sheet) useSheet(r); return; }
      if (r.text) {
        if (r.quality.ok || pick) {
          useSheet(r);
          toast(r.quality.ok ? t('songs.sheet.fetchedOk') : t('songs.sheet.addedWarn', { reasons: r.quality.reasons.join(', ') }));
          return redraw();
        }
        // the best one available is incomplete: don't add it without asking
        msg.innerHTML = t('songs.sheet.foundIncomplete', { reasons: esc(r.quality.reasons.join(', ')) });
        box.innerHTML = `<pre class="tab-peek">${esc(r.text.split('\n').slice(0, 8).join('\n'))}${r.text.split('\n').length > 8 ? '\n…' : ''}</pre>
          <button class="btn" id="useAnyway">${t('songs.sheet.useAnyway')}</button>
          ${(r.alts || []).filter(a => a.url !== r.url).slice(0, 5).map(c => `<button class="btn" data-pick="${esc(c.url)}">${esc(c.title)} <span class="muted">· ${esc(c.artist)}</span></button>`).join('')}
          <a class="btn ghost" href="#/editar/${song.id}">${icon('lapiz')} ${t('songs.sheet.pasteMyself')}</a>`;
        $('#useAnyway').onclick = () => { useSheet(r); redraw(); };
      } else {
        msg.textContent = r.candidates.length ? t('songs.sheet.whichOne') : t('songs.sheet.notFound');
        box.innerHTML = r.candidates.map(c => `<button class="btn" data-pick="${esc(c.url)}">${esc(c.title)} <span class="muted">· ${esc(c.artist)}</span></button>`).join('')
          + ` <a class="btn ghost" href="#/editar/${song.id}">${icon('lapiz')} ${t('songs.sheet.pasteMyself')}</a>`;
      }
      box.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { msg.textContent = t('songs.sheet.fetching'); box.innerHTML = ''; loadSheet(b.dataset.pick); });
    } catch (e) {
      if (!alive) return;
      msg.innerHTML = e.message === 'no-server'
        ? t('songs.sheet.noServer', { id: song.id })
        : t('songs.sheet.fetchError', { msg: esc(e.message), id: song.id, from: song.tabUrl ? t('songs.sheet.fromTabs', { url: esc(song.tabUrl) }) : '' });
    }
  }
  // ----- Change chord sheet (Settings) -----
  async function tryTab(url, btn) {
    const m = $('#tabSetMsg');
    if (!isTabUrl(url)) { m.textContent = t('songs.sheet.badLink'); return; }
    m.textContent = t('songs.sheet.fetching'); if (btn) btn.disabled = true;
    try {
      const r = await findSheet({ ...song, tabUrl: url });
      const old = song.sheet;
      useSheet(r);
      if (!alive) return;
      toast(t('songs.sheet.changed', { quality: qualityLine(r.quality) }), 5000);
      redraw();
      if (old) setTimeout(() => toast(t('songs.sheet.changedHint'), 4000), 5200);
    } catch (e) {
      if (!alive) return;
      m.textContent = e.message === 'no-server' ? t('songs.sheet.noServerShort') : t('songs.sheet.fetchErrorShort', { msg: e.message });
      if (btn) btn.disabled = false;
    }
  }
  async function showTabAlts() {
    const box = $('#tabAlts'); if (!box) return;
    let alts = song.tabAlts;
    if (!alts?.length) {
      box.innerHTML = `<span class="small muted">${t('songs.alts.searching')}</span>`;
      try { alts = (await searchTabs(song.title, (song.artists || [])[0] || '')).filter(r => r.score > 0.5).slice(0, 8).map(({ url, title, artist }) => ({ url, title, artist })); song.tabAlts = alts; save(); if (!alive) return; }
      catch { if (!alive) return; box.innerHTML = `<span class="small muted">${t('songs.alts.error')}</span>`; return; }
    }
    box.innerHTML = alts.length ? alts.map((a, n) => `<button class="tab-alt ${a.url === song.tabUrl ? 'on' : ''}" data-alt="${esc(a.url)}"><b>${esc(a.title)}</b><span>${esc(a.artist)} · ${t('songs.alts.version', { n: n + 1 })}${a.url === song.tabUrl ? ' · ' + t('songs.alts.current') : ''}</span></button>`).join('')
      : `<span class="small muted">${t('songs.alts.none')}</span>`;
    box.querySelectorAll('[data-alt]').forEach(b => b.onclick = () => b.classList.contains('on') ? null : tryTab(b.dataset.alt, b));
  }
  $('#sdSettings').addEventListener('toggle', e => { if (e.target.open && !$('#tabAlts').childElementCount) showTabAlts(); });
  $('#tabLinkGo').onclick = () => tryTab($('#tabLink').value.trim(), $('#tabLinkGo'));
  el.querySelectorAll('[data-open-tabs]').forEach(b => b.onclick = () => { $('#sdSettings').open = true; $('#tabSet').scrollIntoView({ block: 'nearest' }); });
  $('#warnOk')?.addEventListener('click', () => { song.sheetCheck = { ...song.sheetCheck, ok: true }; save(); $('#sheetWarn').remove(); });
  if (!song.sheet) loadSheet();
  if (!song.bpm && !song.bpmTried) findTempo(song.title, (song.artists || [])[0] || '').then(r => {
    song.bpmTried = true;
    if (r && !song.bpm) { song.bpm = r.bpm; song.bpmFrom = 'deezer'; if ($('#bpm')) $('#bpm').value = r.bpm; if ($('#bpmFrom')) $('#bpmFrom').textContent = t('songs.strum.fromDeezer'); }
    save();
  }).catch(() => { });

  // ----- Automatic video from YouTube -----
  const useVideo = (v, list) => {
    song.youtube = 'https://www.youtube.com/watch?v=' + v.id;
    song.videoTitle = v.title; song.offset = 0;
    if (list) song.videoAlts = list.slice(0, 6).map(x => ({ id: x.id, title: x.title, channel: x.channel, length: x.length }));
    save(); redraw();
  };
  async function findVideo(show) {
    try {
      const list = await searchVideos(song.title, (song.artists || [])[0] || '');
      if (!list.length) throw new Error('nada');
      if (show) return alive && showPicker(list);
      useVideo(list[0], list);
      if (alive) toast(t('songs.video.picked', { title: list[0].title }), 5000);
    } catch (e) {
      const m = $('#vidMsg');
      // only given up if YouTube returned nothing; if the server failed, it tries again next time
      if (e.message === 'nada') { song.ytNone = true; save(); }
      if (m) m.innerHTML = e.message === 'nada'
        ? t('songs.video.notFound', { id: song.id })
        : t(e.message === 'no-server' ? 'songs.video.noServer' : 'songs.video.searchError', { id: song.id });
    }
  }
  function showPicker(list) {
    const box = $('#vidPick');
    box.hidden = false;
    box.innerHTML = `<div class="row"><b>${t('songs.video.pick')}</b><span class="spacer"></span><button class="btn ghost" id="vidPickClose">${icon('cerrar')}</button></div>`
      + list.slice(0, 6).map(v => `<button class="vid-opt ${song.youtube?.includes(v.id) ? 'on' : ''}" data-v="${v.id}"><img src="https://i.ytimg.com/vi/${v.id}/mqdefault.jpg" alt="" loading="lazy"><span><b>${esc(v.title)}</b><span class="muted small">${esc(v.channel)} · ${esc(v.length)}</span></span></button>`).join('')
      + `<p class="small muted">${t('songs.video.notThere', { id: song.id })}</p>`;
    box.querySelector('#vidPickClose').onclick = () => { box.hidden = true; };
    box.querySelectorAll('[data-v]').forEach(b => b.onclick = () => useVideo(list.find(v => v.id === b.dataset.v), list));
    window.scrollTo({ top: box.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth' });
  }
  $('#printBtn')?.addEventListener('click', () => { $('#sdSettings').open = false; print(); });
  $('#vidChange')?.addEventListener('click', () => song.videoAlts?.length ? showPicker(song.videoAlts) : findVideo(true));
  if (!vid && !song.ytNone) findVideo(false);
  else if (!vid) $('#vidMsg').innerHTML = t('songs.video.addLink', { id: song.id });
  // if the owner doesn't allow the video outside YouTube, move on to the next one in the list
  const onVideoError = () => {
    const alts = (song.videoAlts || []).filter(v => !song.youtube.includes(v.id) && !(song.videoBad || []).includes(v.id));
    song.videoBad = [...(song.videoBad || []), vid];
    if (alts.length) { toast(t('songs.video.blockedNext')); useVideo(alts[0]); }
    else toast(t('songs.video.blocked'), 6000);
  };

  $('#status').onchange = e => {
    song.status = e.target.value; save();
    const pill = $('.status-pill'); pill.className = 'status-pill st-' + song.status; pill.firstChild.textContent = statusLabel(song.status);
    toast(t('songs.detail.statusToast', { status: statusLabel(song.status) }));
  };
  $('#played').onclick = () => {
    const before = songStars(song).n;
    songPlayed(song); save();
    const after = songStars(song).n;
    if (after > before) starUp(after);
    else toast(t('songs.detail.playedToast'), 5000);
    redraw();
  };

  // ----- Rasgueo -----
  let stopStrum = null;
  const lightStep = i => document.querySelectorAll('.strum .st').forEach(n => n.classList.toggle('now', +n.dataset.i === i));
  const endStrum = () => { stopStrum?.(); stopStrum = null; $('#strumPlay').innerHTML = icon('play'); syncPause(); };
  const saveStrum = () => {
    const nb = Math.min(220, Math.max(40, +$('#bpm').value || 90));
    if (nb !== song.bpm) { song.bpmFrom = 'tuyo'; if ($('#bpmFrom')) $('#bpmFrom').textContent = ''; }
    song.strum = $('#strumIn').value.trim(); song.bpm = nb; save();
    $('#strumView').innerHTML = strumHTML(song.strum) || `<button class="linkish small" data-open-strum>${t('songs.strum.pickOne')}</button>`;
    $('.stage-strum').innerHTML = stageStrumHTML(song.strum);
    $('#strumPlay').disabled = !parseStrum(song.strum).length;
    if (stopStrum) { endStrum(); $('#strumPlay').click(); }
  };
  $('#strumEditBtn').onclick = () => { $('#strumEdit').hidden = !$('#strumEdit').hidden; };
  // phone: strumming opens from the bottom bar
  $('#dockStrum')?.addEventListener('click', e => {
    const d = el.querySelector('.sd-dock'); if (!d) return;
    const on = d.classList.toggle('show-strum'); e.currentTarget.setAttribute('aria-expanded', String(on));
  });
  $('#strumView').addEventListener('click', e => { if (e.target.closest('[data-open-strum]')) { $('#strumEdit').hidden = false; $('#strumIn').focus(); } });
  $('#strumIn').oninput = saveStrum;
  // on stage: if there's no strumming, pick one right there
  el.querySelector('.stage-strum').addEventListener('change', e => {
    if (e.target.matches('select')) { $('#strumIn').value = e.target.value; saveStrum(); }
  });
  $('#bpm').onchange = saveStrum;
  $('#strumPre').onchange = e => { if (e.target.value) { $('#strumIn').value = e.target.value; saveStrum(); } e.target.value = ''; };
  $('#strumPlay').onclick = () => {
    if (stopStrum) return endStrum();
    stopStrum = playStrum(song.strum, song.bpm || 90, $('#strumChord')?.value || chords[0]?.name || 'C', lightStep);
    syncPause();
    $('#strumPlay').innerHTML = icon('pausa');
  };

  // ----- Stage mode (full screen) -----
  const api = { player: null, hasTimes: () => !!vid && Object.keys(song.times).length > 0 };
  const stage = song.sheet ? setupStage(el, api) : null;
  $('#stageBtn')?.addEventListener('click', () => stage.open());

  // ----- Estrellas -----
  const starUp = n => {
    syncStatus(song); save();
    announce({ icon: '⭐', title: t('songs.stars.upTitle', { n, max: STAR_MAX, title: song.title }), text: n >= STAR_MAX ? t('songs.stars.upAll') : t('songs.stars.upNext') });
  };
  // only the stars and status are redrawn: reloading the page would cut the video and the microphone
  const paintStars = () => {
    const box = el.querySelector('.stars-box'); if (box) { const o = box.open; box.innerHTML = starsBoxHTML(songStars(song)); box.open = o; }
    const pill = el.querySelector('.status-pill'), sel = el.querySelector('#status');
    if (pill && sel) { pill.className = 'status-pill st-' + song.status; pill.firstChild.textContent = statusLabel(song.status); sel.value = song.status; }
  };
  const starCheck = before => { const n = songStars(song).n; if (n > before) { starUp(n); paintStars(); } };
  // “You played it through”: in stage mode, the lyrics pass most of the lines
  // and reach the end (following the video or your voice), or the scroll reaches the bottom.
  const lyricIdx = () => [...new Set([...el.querySelectorAll('#sheet .ln[data-l]')].filter(n => n.querySelector('.w')).map(n => +n.dataset.l))].sort((a, b) => a - b);
  let run = null;
  const fullDone = () => {
    if (!run || run.done) return; run.done = true;
    const before = songStars(song).n;
    songCompleted(song); save();
    toast(t('songs.stars.fullDone'), 4000);
    starCheck(before);
  };
  api.onOpen = () => { run = { t: Date.now(), seen: new Set(), done: false }; };
  api.onClose = () => { run = null; };
  api.onReach = idx => {
    if (!run || run.done) return;
    run.seen.add(idx);
    const L = lyricIdx(); if (!L.length) return;
    const hit = L.filter(i => run.seen.has(i)).length;
    if (L.slice(-2).some(i => run.seen.has(i)) && hit >= L.length * 0.6 && Date.now() - run.t > 45000) fullDone();
  };
  api.onEnd = () => { if (run && Date.now() - run.t > 60000) fullDone(); };

  // ----- Microphone: counts the chords you play in this song -----
  // While the video (or the example strumming) plays it doesn't count, because the microphone
  // would hear the recording; with headphones it does.
  let videoPlaying = false;
  function syncPause() {
    if (!listener) return;
    const phones = $('#phones')?.checked;
    const p = !!stopStrum || (videoPlaying && !phones);
    listener.pause(p);
    if (listener.running) micState(p ? (stopStrum ? t('songs.mic.pausedStrum') : t('songs.mic.pausedVideo')) : t('songs.mic.counting'), p ? '' : 'on');
  }
  const micState = (txt, c) => { $('#micLabel').textContent = txt; $('#micState').className = 'mic-state ' + c; };
  const listener = chords.length ? createListener({
    candidates: chords, // only this song's chords
    onFrame: ({ chord, muted }) => { $('#heardNow').textContent = muted || !chord ? '' : chord.name; },
    onChord: chord => {
      const before = songStars(song).n;
      const r = recordDetection(chord.name);
      starCheck(before);
      const mini = el.querySelector(`.mini[data-c="${CSS.escape(chord.name)}"]`);
      if (mini) {
        mini.querySelector('.mini-n').textContent = r.detected + '×';
        const st = chordInfo(chord.name).status;
        mini.querySelector('.pill').className = 'pill cs-' + st;
        flash(mini);
      }
      $('#micLabel').textContent = t('songs.mic.heard', { chord: chord.name });
      awake.poke();
    },
  }) : null;
  if (listener) {
    const startMicNow = async () => {
      try { await listener.start(); $('#retry').hidden = true; syncPause(); }
      catch { micState(t('songs.mic.denied'), 'off'); $('#retry').hidden = false; }
    };
    $('#retry').onclick = startMicNow;
    $('#phones')?.addEventListener('change', e => { localStorage.setItem('gc-audifonos', e.target.checked ? '1' : '0'); syncPause(); });
    // It only turns on by itself if you already gave permission; otherwise it waits for you to tap “Turn on”
    // (so the browser doesn't ask as soon as you open a song).
    const ask = () => { micState(t('songs.mic.ask'), 'off'); $('#retry').hidden = false; };
    (navigator.permissions?.query({ name: 'microphone' }) || Promise.reject())
      .then(p => { if (!alive) return; p.state === 'granted' ? startMicNow() : ask(); })
      .catch(() => { if (alive) ask(); });
  }
  api.onPlaying = p => { if (p !== videoPlaying) { videoPlaying = p; syncPause(); } };

  // ----- Follow me: chords + time + (optional) voice -----
  let voice = null, voiceOn = false;
  // current chord and the next one, big in stage mode
  const seq = lines.flatMap(l => l.chords.filter(c => !c.note && findChord(c.name)).map((c, k) => ({ line: l.idx, k, name: findChord(c.name).name })));
  let lastNow = '';
  const showNowNext = (lineIdx, ci = 0) => {
    const box = el.querySelector('#stageNow');
    if (!box || !seq.length) return;
    let i = seq.findIndex(x => x.line === lineIdx && x.k === Math.max(0, ci));
    if (i < 0) i = seq.findIndex(x => x.line >= lineIdx);
    if (i < 0) return;
    const now = seq[i], next = seq.slice(i + 1).find(x => x.name !== now.name);
    const key = now.name + '>' + (next?.name || '');
    if (key === lastNow) return;
    lastNow = key;
    const draw = (sel, name, size) => { box.querySelector(sel).innerHTML = name ? `${diagramSVG(findChord(name), size)}<b>${esc(name)}</b>` : '<b>—</b>'; };
    draw('.sn-now .sn-d', now.name, 58); draw('.sn-next .sn-d', next?.name, 40);
    const n = box.querySelector('.sn-now'); n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop');
  };
  if (lines.length) showNowNext(lines[0].idx, 0);
  const lineChordsLit = idx => {
    const names = new Set((lines.find(l => l.idx === idx)?.chords || []).map(c => c.name));
    el.querySelectorAll('.stage-chords .sc').forEach(n => n.classList.toggle('lit', names.has(n.querySelector('b').textContent)));
  };
  // Brings the line being played into the part of the screen that is really visible: below everything
  // stuck at the top (app bar, microphone bar, video) and above what's at the bottom.
  const visibleBand = () => {
    let top = 0, bottom = innerHeight;
    const sr = $('#sheet')?.getBoundingClientRect();
    for (const n of document.querySelectorAll('.topbar, .listen-bar, .player-wrap, .sd-dock, .tabbar')) {
      const pos = getComputedStyle(n).position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;
      const r = n.getBoundingClientRect();
      if (!r.height || r.bottom <= 0 || r.top >= innerHeight) continue;
      if (sr && (r.right <= sr.left || r.left >= sr.right)) continue; // it's beside it, not covering
      if (r.top < innerHeight / 2) top = Math.max(top, r.bottom); else bottom = Math.min(bottom, r.top);
    }
    return { top, bottom };
  };
  const bringIntoView = node => {
    if (!node) return;
    const { top, bottom } = visibleBand(), r = node.getBoundingClientRect();
    const room = bottom - top;
    // if it's already visible with room, nothing moves; otherwise it sits a third into the free space
    if (r.top >= top + room * 0.1 && r.bottom <= bottom - room * 0.25) return;
    window.scrollBy({ top: r.top - (top + room * 0.3), behavior: 'smooth' });
  };
  const showVoiceLine = idx => {
    for (const sh of [$('#sheet'), stage?.sheet].filter(Boolean)) {
      sh.querySelectorAll('.ln.playing').forEach(n => n.classList.remove('playing'));
      sh.querySelector(`.ln[data-l="${idx}"]`)?.classList.add('playing');
    }
    lineChordsLit(idx); showNowNext(idx, 0); el.querySelector('#stageNow')?.classList.remove('paused');
    if (stage?.isOpen()) return stage.follow(idx, true);
    const n = $('#sheet').querySelector(`.ln[data-l="${idx}"]`);
    bringIntoView(n);
  };
  const paintVoice = () => {
    $('#voiceBtn') && ($('#voiceBtn').className = 'btn' + (voiceOn ? ' primary' : ''), $('#voiceBtn').innerHTML = icon(voiceOn ? 'pausa' : 'mic') + ' ' + (voiceOn ? t('songs.voice.stop') : t('songs.voice.follow')));
    $('#sVoice')?.classList.toggle('primary', voiceOn);
  };
  const setVoiceState = txt => { if ($('#voiceState')) $('#voiceState').textContent = txt || t('songs.voice.idle'); };
  let listenerWas = false;
  const toggleVoice = async () => {
    if (!voice) voice = createVoiceFollower({
      lines, lang: guessLang(song.sheet), onLine: showVoiceLine,
      onLevel: v => {
        // decibel scale, sensitive: even a very quiet microphone visibly moves
        const pct = Math.max(0, Math.min(100, (20 * Math.log10(v || 1e-7) + 72) * 1.5));
        for (const n of el.querySelectorAll('.vu i')) n.style.width = pct + '%';
      },
      onSpeed: ms => { if ($('#voiceSpeed')) $('#voiceSpeed').textContent = (ms / 1000).toFixed(1) + ' s'; },
      onHeard: txt => { for (const n of el.querySelectorAll('.heard-voice')) n.textContent = txt ? t('songs.voice.heard', { text: txt }) : ''; },
      onState: (txt, c) => { setVoiceState(txt); if (c === 'off') { voiceOn = false; paintVoice(); } },
    });
    voiceOn = !voiceOn; paintVoice();
    for (const n of el.querySelectorAll('.vu')) { n.hidden = !voiceOn; n.querySelector('i').style.width = '0%'; }
    if ($('#voiceReplay')) $('#voiceReplay').hidden = !voiceOn;
    if ($('#voiceSpeed')) $('#voiceSpeed').textContent = '';
    // on Android the chord counter also holds the microphone: it turns off while following your voice
    const android = /Android/i.test(navigator.userAgent);
    if (voiceOn) {
      api.player?.pauseVideo?.();
      if (android && listener?.running) { listenerWas = true; listener.stop(); micState(t('songs.mic.pausedVoice'), ''); }
      await voice.start();
    } else {
      voice.stop(); setVoiceState(); for (const n of el.querySelectorAll('.heard-voice')) n.textContent = '';
      if (listenerWas) { listenerWas = false; listener.start().then(syncPause).catch(() => { }); }
    }
  };
  $('#voiceBtn')?.addEventListener('click', toggleVoice);
  $('#voiceReplay')?.addEventListener('click', () => {
    const a = voice?.lastAudio?.();
    if (!a) { setVoiceState(t('songs.voice.nothingYet')); return; }
    const ac = new AudioContext(), b = ac.createBuffer(1, a.length, 16000);
    b.copyToChannel(a, 0); const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start();
    s.onended = () => ac.close();
  });
  $('#sVoice')?.addEventListener('click', toggleVoice);
  // tapping a line while it follows you = "I'm here"
  const onVoiceClick = e => { const w = e.target.closest('[data-l]'); if (voiceOn && w) { voice.setPos(+w.dataset.l); showVoiceLine(+w.dataset.l); } };
  $('#sheet').addEventListener('click', onVoiceClick);
  stage?.sheet.addEventListener('click', onVoiceClick);

  const mq = matchMedia(WIDE); const onMq = () => { if (!stage?.isOpen()) redraw(); };
  mq.addEventListener('change', onMq);
  // Print (button or Ctrl+P): a clean sheet with the name, the artist and the chord sheet; nothing else
  const beforePrint = () => {
    const src = el.querySelector('#sheet') || document.querySelector('.sheet');
    if (!song.sheet || !src) return;
    document.getElementById('printSheet')?.remove();
    const page = document.createElement('div');
    page.id = 'printSheet';
    page.innerHTML = `<h1>${esc(song.title)}</h1><p class="ps-artist">${esc(song.artists.join(', '))}</p>
      <div class="sheet">${src.innerHTML}</div>
      <p class="ps-foot">${t('songs.print.foot', { url: location.host + location.pathname.replace(/index\.html$/, '') })}</p>`;
    page.querySelectorAll('button, #tabPick, #tabMsg').forEach(n => n.remove());
    document.body.appendChild(page);
  };
  const afterPrint = () => document.getElementById('printSheet')?.remove();
  addEventListener('beforeprint', beforePrint); addEventListener('afterprint', afterPrint);
  const cleanupBase = () => {
    // each step separately: if one fails, the others still turn off the microphone, voice and video
    for (const f of [() => { removeEventListener('beforeprint', beforePrint); removeEventListener('afterprint', afterPrint); afterPrint(); }, awake, endStrum, () => stage?.close(), () => listener?.stop(), () => voice?.stop(), releaseVoice, () => mq.removeEventListener('change', onMq)]) { try { f(); } catch (e) { console.error(e); } }
    alive = false;
  };
  if (!vid) return cleanupBase;

  let player = null, timer = 0, marking = false, markIdx = 0, aligning = false, lastTick = '';
  const off = () => song.offset || 0;
  const sheet = $('#sheet');

  createPlayer($('#player'), vid, onVideoError).then(p => {
    if (!alive) { try { p.destroy(); } catch { } return; } // you left before the video loaded
    player = p; api.player = p; timer = setInterval(tick, 200);
  });

  // At which second does a line start? If it has no time, it's estimated between its neighbours.
  function timeOf(idx) {
    if (song.times[idx] != null) return song.times[idx];
    let prev = null, next = null;
    for (let k = idx - 1; k >= 0; k--) if (song.times[k] != null) { prev = k; break; }
    for (let k = idx + 1; k < lines.length; k++) if (song.times[k] != null) { next = k; break; }
    if (prev != null && next != null) return song.times[prev] + (song.times[next] - song.times[prev]) * (idx - prev) / (next - prev);
    return null;
  }

  const onSheetClick = e => {
    const w = e.target.closest('[data-l]');
    if (!w || !player || voiceOn) return;
    const idx = +w.dataset.l;
    if (marking) { markIdx = idx; paintMark(); return; }
    const tm = timeOf(idx);
    if (aligning) {
      aligning = false; $('#align').classList.remove('primary'); $('#scAlign')?.classList.remove('primary');
      if (tm == null) return toast(t('songs.sync.pickTimed'));
      song.offset = +(player.getCurrentTime() - tm).toFixed(1); save();
      $('#off').textContent = song.offset.toFixed(1) + ' s';
      showCheck('adjusted');
      return toast(t('songs.sync.aligned', { s: song.offset.toFixed(1) }));
    }
    if (tm == null) { toast(t('songs.sync.lineNotSynced')); return; }
    player.seekTo(Math.max(0, tm + off() - 0.6), true);
    player.playVideo();
  };
  sheet.addEventListener('click', onSheetClick);
  stage?.sheet.addEventListener('click', onSheetClick);
  // tapping a line shows its chords in “Now / Next”, with or without a video
  const onLineTap = e => { const w = e.target.closest('[data-l]'); if (w) { lastNow = ''; showNowNext(+w.dataset.l, 0); } };
  sheet.addEventListener('click', onLineTap);
  stage?.sheet.addEventListener('click', onLineTap);

  function tick() {
    if (!player?.getCurrentTime) return;
    const now = player.getCurrentTime() - off();
    let cur = -1;
    // the line with the most recent time (the chord sheet may be in a different order from the song)
    let curT = -Infinity;
    for (const ln of lines) { const tm = song.times[ln.idx]; if (tm != null && tm <= now && tm >= curT) { cur = ln.idx; curT = tm; } }
    const sheets = stage ? [sheet, stage.sheet] : [sheet];
    const playing = player.getPlayerState() === 1;
    if (playing) awake.poke();
    if (voiceOn && !playing) { stage?.setPlaying(false); api.onPlaying?.(false); lastTick = ''; return; }
    // approximate chord within the line, by progress towards the next
    let ci = -1, start = 0, nextT = null;
    if (cur >= 0) {
      start = song.times[cur];
      nextT = timeOf(cur + 1);
      if (nextT == null || nextT <= start) { nextT = null; for (const v of Object.values(song.times)) if (v > start && (nextT == null || v < nextT)) nextT = v; }
      const ln = lines[cur];
      if (ln.chords.length) {
        const frac = nextT != null && nextT > start ? Math.min(1, (now - start) / (nextT - start)) : 0;
        const col = frac * ln.lyric.length;
        const rc = ln.chords.filter(c => !c.note); ci = rc.length ? 0 : -1; rc.forEach((c, k) => { if (c.col <= col) ci = k; });
      }
    }
    // the screen is only touched when something changed (it used to be 5 times a second, and you couldn't scroll up to look)
    const key = `${cur}:${ci}:${playing}:${voiceOn}:${stage?.isOpen()}`;
    if (key === lastTick) return;
    const lineChanged = lastTick.split(':')[0] !== String(cur);
    lastTick = key;
    for (const sh of sheets) {
      sh.querySelectorAll('.ln.playing').forEach(n => n.classList.remove('playing'));
      sh.querySelectorAll('.ch.lit').forEach(n => n.classList.remove('lit'));
    }
    stage?.setPlaying(player.getPlayerState() === 1);
    api.onPlaying?.(player.getPlayerState() === 1);
    el.querySelector('#stageNow')?.classList.toggle('paused', player.getPlayerState() !== 1 && !voiceOn);
    if (playing) showCheck('auto');
    if (cur < 0 || !playing) return;
    lineChordsLit(cur);
    for (const sh of sheets) {
      const n = sh.querySelector(`.ln[data-l="${cur}"]`);
      if (!n) continue;
      n.classList.add('playing');
      if (ci >= 0) n.querySelectorAll('.ch:not(.note)')[ci]?.classList.add('lit');
    }
    showNowNext(cur, ci);
    if (!lineChanged) return; // the screen only moves when the line changes
    if (stage?.isOpen()) { stage.follow(cur); return; }
    const node = sheet.querySelector(`.ln[data-l="${cur}"]`);
    if (node && $('#follow').checked && !marking) bringIntoView(node);
  }

  el.querySelectorAll('[data-off]').forEach(b => b.onclick = () => {
    song.offset = +(off() + +b.dataset.off).toFixed(1); save(); $('#off').textContent = song.offset.toFixed(1) + ' s';
    showCheck('adjusted');
  });

  // ----- “Are the lyrics in time?”: the little bar under the video -----
  // Shows the first time a song synced with LRCLIB plays. One tap on the line
  // being sung lines it up; “Looks right” saves it as a record for whoever adds this video.
  let checkShown = false;
  function showCheck(why) {
    const box = $('#syncCheck');
    if (!box || !song.lrcId || !Object.keys(song.times).length) return;
    if (why === 'auto' && (song.syncOk || checkShown)) return;
    checkShown = true; box.hidden = false;
    const s = (song.offset || 0).toFixed(1).replace('.', lang === 'en' ? '.' : ',');
    $('#scText').innerHTML = why === 'adjusted' ? t('songs.check.adjusted', { s })
      : song.syncVotes ? tn('songs.check.shared', song.syncVotes) : t('songs.check.ask');
  }
  function startAlign() {
    aligning = !aligning;
    $('#align')?.classList.toggle('primary', aligning); $('#scAlign')?.classList.toggle('primary', aligning);
    if (aligning) { player?.playVideo(); toast(t('songs.sync.alignHint'), 5000); }
  }
  if ($('#syncCheck')) {
    $('#scAlign').onclick = startAlign;
    $('#scClose').onclick = () => { $('#syncCheck').hidden = true; };
    $('#scOk').onclick = async () => {
      $('#syncCheck').hidden = true;
      song.syncOk = true; save();
      const r = await sendVerified({ v: vid, lrc: song.lrcId, offset: song.offset || 0, tab: song.tabUrl || '' });
      toast(r ? t('songs.check.thanks') : t('songs.check.savedHere'), 5000);
    };
  }
  $('#mini').onclick = () => $('#playerBox').classList.toggle('mini');
  if (!song.sheet) return () => { cleanupBase(); clearInterval(timer); player?.destroy?.(); };
  const syncState = () => {
    const n = Object.keys(song.times).length;
    $('#syncState').innerHTML = n
      ? `${icon('check')} ${t('songs.sync.following')}`
      : t('songs.sync.notSynced');
  };
  syncState();
  $('#align').onclick = startAlign;

  // Fetches only each line's timings (from LRCLIB, a free database of synced lyrics).
  async function autoTimes(manual) {
    $('#syncState').textContent = t('songs.sync.syncing');
    try {
      if (!player) await new Promise(r => { const w = setInterval(() => { if (player || !alive) { clearInterval(w); r(); } }, 200); setTimeout(() => { clearInterval(w); r(); }, 6000); });
      const ytTitle = player?.getVideoData?.().title || '', ytDur = player?.getDuration?.() || 0;
      // 1) this video's record, if other people already lined it up (not on “search again”)
      let pick = null, fic = manual ? null : await getVerified(vid);
      if (fic?.lrc) {
        const f = await fetchSyncedById(fic.lrc).catch(() => null);
        const tt = f ? alignTimes(lines, f.lrc) : {};
        if (Object.keys(tt).length >= Math.min(4, lines.length * 0.3)) pick = { id: f.id, times: tt };
        else fic = null;
      } else fic = null;
      // 2) otherwise, the LRCLIB version that lasts as long as the video
      if (!pick) pick = pickSynced(lines, await fetchSyncedAll(song.title, song.artists[0] || '', ytTitle), ytDur);
      const times = pick?.times || {};
      const n = Object.keys(times).length;
      if (n) {
        // another version of the lyrics: its timings replace the old ones (they aren't mixed)
        if (song.lrcId !== pick.id) { song.offset = fic ? fic.offset : song.lrcId ? 0 : song.offset || 0; // no lrcId: an older song, its adjustment is kept
          song.syncOk = false; if (!song.timesMarked) song.times = {}; }
        else if (fic) song.offset = fic.offset;
        song.lrcId = pick.id; song.syncVotes = fic ? fic.votes : 0;
        $('#off') && ($('#off').textContent = (song.offset || 0).toFixed(1) + ' s');
      }
      if (!n && Object.keys(song.times).length) { save(); return; } // it already had timings: they stay
      if (!n) {
        song.timesTried = true; save();
        if (!alive) return;
        syncState();
        $('#syncState').textContent = t('songs.sync.notFound');
        if (manual) $('#sdSettings').open = true;
        return;
      }
      song.times = { ...song.times, ...times }; save();
      if (!alive) return;
      const html = renderSheet(blocks, song.times);
      sheet.innerHTML = html; if (stage) stage.sheet.innerHTML = html;
      syncState();
      if (manual) toast(t('songs.sync.done', { n, total: lines.length }));
    } catch { if (alive) $('#syncState').textContent = t('songs.sync.offline'); }
  }
  $('#lrc').onclick = () => autoTimes(true);
  // songs synced before records existed are checked once: version by length and shared record
  if ((!Object.keys(song.times).length && !song.timesTried) || (!song.lrcId && !song.timesMarked && !song.lrcChecked)) { song.lrcChecked = true; autoTimes(false); }

  // ----- Modo marcar tiempos -----
  const paintMark = () => {
    sheet.querySelectorAll('.next-to-mark').forEach(n => n.classList.remove('next-to-mark'));
    const n = sheet.querySelector(`.ln[data-l="${markIdx}"]`);
    if (n) { n.classList.add('next-to-mark'); n.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  };
  const history = [];
  const stamp = () => {
    if (!player || markIdx >= lines.length) return;
    history.push([markIdx, song.times[markIdx]]);
    song.times[markIdx] = +(player.getCurrentTime() - off()).toFixed(2); song.timesMarked = true; // marked by hand: not overwritten
    const n = sheet.querySelector(`.ln[data-l="${markIdx}"]`);
    if (n) { n.classList.add('timed'); n.querySelector('.tm').textContent = fmt(song.times[markIdx]); }
    markIdx++; save(); paintMark();
    if (markIdx >= lines.length) toast(t('songs.mark.allDone'));
  };
  const onKey = e => { if (marking && e.code === 'Space') { e.preventDefault(); stamp(); } };
  document.addEventListener('keydown', onKey);
  $('#mark').onclick = () => {
    marking = true; $('#markbar').hidden = false;
    markIdx = lines.findIndex(l => song.times[l.idx] == null); if (markIdx < 0) markIdx = 0;
    paintMark(); player?.playVideo();
  };
  $('#stamp').onclick = stamp;
  $('#undo').onclick = () => {
    const h = history.pop(); if (!h) return;
    markIdx = h[0]; if (h[1] == null) delete song.times[h[0]]; else song.times[h[0]] = h[1];
    save(); paintMark();
  };
  $('#endmark').onclick = () => { marking = false; redraw(); };

  return () => { cleanupBase(); clearInterval(timer); document.removeEventListener('keydown', onKey); try { player?.destroy(); } catch { } };
}

// ================= Editor =================
export function renderEditor(el, id) {
  const isNew = id === 'nueva';
  const song = isNew ? { id: '', title: '', artists: [], status: 'por-comenzar', youtube: '', tabUrl: '', sheet: '', times: {}, offset: 0, notes: '', lastPlayed: null, playCount: 0 } : structuredClone(getSong(id));
  if (!song) { el.innerHTML = `<p>${t('songs.notFound')}</p>`; return; }

  el.innerHTML = `
    <a href="${isNew ? '#/canciones' : '#/cancion/' + song.id}" class="small">${icon('volver')} ${t('songs.editor.back')}</a>
    <h2>${isNew ? t('songs.editor.newTitle') : t('songs.editor.editTitle', { title: esc(song.title) })}</h2>
    <div class="yt-first ${isNew ? 'card' : ''}">
      <label for="yt">${isNew ? t('songs.editor.ytNew') : t('songs.editor.yt')}</label>
      <div class="tab-link"><input type="url" id="yt" placeholder="https://www.youtube.com/watch?v=…" value="${esc(song.youtube)}">
        <a class="btn ext-btn" id="ytOpen" href="https://www.youtube.com/" target="_blank" rel="noopener" title="${t('songs.editor.openYtTitle')}">${icon('abrir')}<span> YouTube</span></a></div>
      <div class="yt-status"><div class="small muted" id="ytMsg"></div><button type="button" class="btn primary" id="saveTop" hidden>${icon('check')} ${t('songs.editor.save')}</button></div>
      <div class="yt-picks" id="ytPicks" hidden></div>
    </div>
    <div class="grid two">
      <div><label>${t('songs.editor.name')}</label><input type="text" id="title" value="${esc(song.title)}"></div>
      <div><label>${t('songs.editor.artists')}</label><input type="text" id="artists" value="${esc(song.artists.join(', '))}"></div>
      <div><label>${t('songs.status')}</label><select id="status">${STATUSES.map(s => `<option value="${s.id}" ${s.id === song.status ? 'selected' : ''}>${s.label}</option>`).join('')}</select></div>
      <div><label for="tab">${t('songs.editor.tabLink')}</label><div class="tab-link"><input type="url" id="tab" placeholder="https://tabs.ultimate-guitar.com/tab/…" value="${esc(song.tabUrl || '')}">
        <a class="btn ext-btn" id="tabOpen" href="https://www.ultimate-guitar.com/" target="_blank" rel="noopener" title="${t('songs.editor.openTabTitle')}" aria-label="${t('songs.editor.openTabTitle')}">${icon('abrir')}</a></div></div>
    </div>
    <div class="sheet-head"><label for="sheet">${t('songs.editor.sheetLabel')}</label>
      <button class="btn small" id="tidy" type="button" title="${t('songs.editor.tidyTitle')}">${t('songs.editor.tidy')}</button></div>
    <p class="muted small" id="tidyMsg" hidden></p>
    <div class="grid two">
      <textarea id="sheet" spellcheck="false" placeholder="${t('songs.editor.sheetPlaceholder')}">${esc(song.sheet)}</textarea>
      <div class="card sheet" id="preview" style="margin:0;max-height:520px;overflow:auto"></div>
    </div>
    <div class="grid two">
      <div><label>${t('songs.editor.strum')}</label><input type="text" id="strum" placeholder="D-DU-UDU" value="${esc(song.strum || '')}"></div>
      <div><label>${t('songs.editor.tempo')}</label><div class="tab-link"><input type="text" inputmode="numeric" id="bpmE" value="${song.bpm || 90}"><button class="btn" type="button" id="bpmFind" title="${t('songs.editor.bpmFindTitle')}">${t('songs.editor.bpmFind')}</button></div><p class="small muted" id="bpmMsg" style="margin:4px 0 0">${song.bpmFrom === 'deezer' ? t('songs.editor.bpmFromDeezer') : ''}</p></div>
    </div>
    <label>${t('songs.editor.notes')}</label>
    <textarea id="notes" style="min-height:80px;font-family:inherit">${esc(song.notes)}</textarea>
    <div class="row" style="margin-top:14px">
      <button class="btn primary" id="save">${t('songs.editor.save')}</button>
      ${isNew ? '' : `<span class="spacer"></span><button class="btn" id="del" style="color:var(--bad)">${t('songs.editor.delete')}</button>`}
    </div>
    ${!isNew && Object.keys(song.times).length ? `<p class="small muted">${t('songs.editor.timesWarn')}</p>` : ''}`;

  const $ = s => el.querySelector(s);
  const prev = () => { $('#preview').innerHTML = renderSheet(parseSheet($('#sheet').value)) || `<p class="muted">${t('songs.editor.preview')}</p>`; };
  $('#sheet').oninput = prev; prev();

  // With the YouTube link: name, artist and chord sheet automatically
  let lastId = isNew ? null : videoId(song.youtube);
  async function fromYoutube() {
    const id = videoId($('#yt').value);
    if (!id || id === lastId) return;
    lastId = id;
    const msg = $('#ytMsg');
    msg.innerHTML = `${icon('buscar')} ${t('songs.editor.ytSearching')}`;
    try {
      const info = await songFromVideo(id);
      if (!$('#title').value.trim() || isNew) $('#title').value = info.title;
      if (!$('#artists').value.trim() || isNew) $('#artists').value = info.artists.join(', ');
      links(); $('#ytPicks').hidden = true;
      if (!song.bpm || song.bpmFrom !== 'tuyo') getTempo(true);
      if ($('#sheet').value.trim() && !isNew) { msg.textContent = t('songs.editor.ytIs', { title: info.title, artists: info.artists.join(', ') }); return; }
      msg.innerHTML = t('songs.editor.ytIsSearching', { title: esc(info.title), artists: esc(info.artists.join(', ')) });
      const r = await findSheet({ title: info.title, artists: info.artists, tabUrl: $('#tab').value.trim() }, { video: id, onStep: n => { if (n) msg.innerHTML = t('songs.editor.ytTryingOther', { title: esc(info.title) }); } });
      if (r.text) {
        $('#sheet').value = r.text; $('#tab').value = r.url; prev(); links();
        fetched = { text: r.text, check: { ok: r.quality.ok, reasons: r.quality.reasons }, alts: r.alts };
        // the other versions stay in view, in case the one I chose isn't right
        if ((r.alts || []).length > 1) showPicks(r.alts, r.url, info, t('songs.editor.otherVersions'));
        $('#saveTop').hidden = false;
        msg.innerHTML = r.quality.ok
          ? `${icon('check')} ${t('songs.editor.ytReady', { title: esc(info.title), artists: esc(info.artists.join(', ')) })}`
          : t('songs.editor.ytIncomplete', { title: esc(info.title), reasons: esc(r.quality.reasons.join(', ')) });
      } else if (r.candidates.length) {
        msg.innerHTML = t('songs.editor.ytWhich', { title: esc(info.title) });
        showPicks(r.candidates, '', info, '');
      } else msg.innerHTML = t('songs.editor.ytNoSheet', { title: esc(info.title) });
    } catch (e) {
      lastId = null;
      if (e.message === 'no-server' && $('#title').value.trim()) msg.innerHTML = t('songs.editor.ytNoServer', { title: esc($('#title').value) });
      else msg.textContent = t('songs.editor.ytError');
    }
  }
  // The chord sheet versions stay in view: the chosen one marked and the others one tap away
  function showPicks(list, chosen, info, label) {
    const box = $('#ytPicks'); box.hidden = false;
    const paint = cur => {
      // if several have the same name (very common), the number tells them apart
      // what repeats in all of them isn't written: if they all have the same name, “Version 1, 2…” is enough
      const L = list.slice(0, 8), all = k => new Set(L.map(c => (c[k] || '').toLowerCase())).size === 1;
      const sameT = all('title'), sameA = all('artist'), num = new Set(L.map(c => (c.title + c.artist).toLowerCase())).size < L.length;
      const name = (c, i) => [num ? t('songs.editor.version', { n: i + 1 }) : '', sameT ? '' : esc(c.title), sameA ? '' : esc(c.artist)].filter(Boolean).join(' · ') || esc(c.title);
      box.innerHTML = (label ? `<span class="small muted">${label}${sameT ? ` <b>${esc(L[0].title)}${sameA ? ' · ' + esc(L[0].artist) : ''}</b>` : ''}</span>` : '') + L.map((c, i) =>
        `<button type="button" class="btn small ${c.url === cur ? 'on' : ''}" aria-pressed="${c.url === cur}" data-pick="${esc(c.url)}">${c.url === cur ? icon('check') + ' ' : ''}${name(c, i)}</button>`).join('');
      box.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => pick(b.dataset.pick));
    };
    const msg = $('#ytMsg');
    async function pick(url) {
      if (url === chosen) return;
      chosen = url; paint(url); msg.textContent = t('songs.editor.fetching');
      try {
        const tt = await findSheet({ title: info.title, artists: info.artists, tabUrl: url });
        if (chosen !== url) return; // another one was tapped while loading
        $('#sheet').value = tt.text; $('#tab').value = url; prev(); links();
        fetched = { text: tt.text, check: { ok: tt.quality.ok, reasons: tt.quality.reasons }, alts: list.map(({ url, title, artist }) => ({ url, title, artist })) };
        msg.innerHTML = tt.quality.ok ? `${icon('check')} ${t('songs.editor.pickedOk')}` : t('songs.editor.pickedBad', { reasons: esc(tt.quality.reasons.join(', ')) });
        $('#saveTop').hidden = false;
      } catch { msg.textContent = t('songs.editor.ytError'); }
    }
    paint(chosen);
  }
  // ↗ YouTube: with the name typed, opens the search; ↗ chord sheet: the link, or the site searching for the song
  function links() {
    const q = [$('#title').value.trim(), $('#artists').value.split(',')[0].trim()].filter(Boolean).join(' ');
    $('#ytOpen').href = q ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q) : 'https://www.youtube.com/';
    const tab = $('#tab').value.trim(), name = $('#title').value.trim();
    $('#tabOpen').href = /^https?:\/\//.test(tab) ? tab
      : name ? 'https://www.ultimate-guitar.com/search.php?search_type=title&value=' + encodeURIComponent(name)
      : 'https://www.ultimate-guitar.com/';
  }
  for (const k of ['#title', '#artists', '#tab']) $(k).addEventListener('input', links);
  links();
  $('#saveTop').onclick = () => $('#save').click();
  let beforeTidy = null, fetched = null, bpmFound = null;
  async function getTempo(quiet) {
    const title = $('#title').value.trim(); if (!title) return quiet || toast(t('songs.editor.bpmNeedName'));
    $('#bpmMsg').textContent = t('songs.editor.bpmSearching');
    try {
      const r = await findTempo(title, $('#artists').value.split(',')[0].trim());
      if (!r) { $('#bpmMsg').textContent = t('songs.editor.bpmNotFound'); return; }
      bpmFound = r.bpm; $('#bpmE').value = r.bpm;
      $('#bpmMsg').textContent = r.raw !== r.bpm ? t('songs.editor.bpmHalf', { bpm: r.bpm, raw: Math.round(r.raw) }) : t('songs.editor.bpmFound', { bpm: r.bpm });
    } catch { $('#bpmMsg').textContent = t('songs.editor.bpmError'); }
  }
  $('#bpmFind').onclick = () => getTempo(false);
  $('#tidy').onclick = async () => {
    const b = $('#tidy'), m = $('#tidyMsg');
    if (beforeTidy != null) { $('#sheet').value = beforeTidy; beforeTidy = null; prev(); b.textContent = t('songs.editor.tidy'); m.hidden = true; return; }
    if (!$('#sheet').value.trim()) return toast(t('songs.editor.tidyNeedSheet'));
    b.disabled = true; m.hidden = false; m.textContent = t('songs.editor.tidying');
    const old = $('#sheet').value;
    const res = await tidySheet(old, $('#title').value.trim(), $('#artists').value.split(',')[0].trim());
    b.disabled = false; m.textContent = res.msg;
    if (res.changed) { beforeTidy = old; $('#sheet').value = res.text; prev(); b.textContent = t('songs.editor.tidyUndo'); }
  };
  $('#sheet').addEventListener('input', () => { if (beforeTidy != null) { beforeTidy = null; $('#tidy').textContent = t('songs.editor.tidy'); } });
  $('#yt').addEventListener('input', fromYoutube);
  // arrived shared from another app
  const shared = isNew && sessionStorage.getItem('gc-compartido');
  if (shared) {
    sessionStorage.removeItem('gc-compartido');
    if (videoId(shared)) { $('#yt').value = shared; setTimeout(fromYoutube, 0); }
    else if (isTabUrl(shared)) $('#tab').value = shared;
  }
  $('#yt').addEventListener('paste', () => setTimeout(fromYoutube, 0));
  $('#save').onclick = () => {
    const title = $('#title').value.trim();
    if (!title) return toast(t('songs.editor.needName'));
    song.title = title;
    song.artists = $('#artists').value.split(',').map(x => x.trim()).filter(Boolean);
    song.status = $('#status').value;
    song.youtube = $('#yt').value.trim();
    if (song.youtube && !videoId(song.youtube)) return toast(t('songs.editor.badYt'));
    song.tabUrl = $('#tab').value.trim();
    // different lyrics (the line count changed): they need syncing again; if you only corrected something, it stays
    if (lyricLines(parseSheet(song.sheet || '')).length !== lyricLines(parseSheet($('#sheet').value)).length) { song.times = {}; song.timesTried = false; }
    song.sheet = $('#sheet').value;
    if (fetched && fetched.text === song.sheet) { song.sheetCheck = fetched.check; if (fetched.alts) song.tabAlts = fetched.alts; }
    else if (fetched || !song.sheet) delete song.sheetCheck; // you changed it: the notice no longer applies
    song.notes = $('#notes').value;
    song.strum = $('#strum').value.trim();
    const newBpm = Math.min(220, Math.max(40, parseInt($('#bpmE').value) || 90));
    if (newBpm !== song.bpm) song.bpmFrom = bpmFound === newBpm ? 'deezer' : 'tuyo';
    song.bpm = newBpm;
    if (isNew) {
      let base = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cancion';
      let sid = base, n = 2; while (getSong(sid)) sid = `${base}-${n++}`;
      song.id = sid;
    }
    upsertSong(song);
    toast(t('songs.editor.saved'));
    location.hash = '#/cancion/' + song.id;
  };
  $('#del')?.addEventListener('click', () => {
    if (!confirm(t('songs.editor.confirmDelete', { title: song.title }))) return;
    deleteSong(song.id); location.hash = '#/canciones';
  });
}

// ================= Modo escenario =================
// "Whole": the entire song on screen, in columns, with the lyrics at the largest size that fits.
// "Scroll": one big column that follows the video (or scrolls by itself at the speed you choose).
function setupStage(el, api) {
  const st = el.querySelector('#stage'), sh = st.querySelector('#stageSheet');
  const $ = s => st.querySelector(s);
  const LS = (k, d) => localStorage.getItem('gc-escenario-' + k) ?? d;
  const SET = (k, v) => localStorage.setItem('gc-escenario-' + k, v);
  let want = LS('modo', 'fit'), mode = want, size = +LS('letra', matchMedia('(max-width: 600px)').matches ? 18 : 22), speed = +LS('velocidad', 22);
  let open = false, auto = false, raf = 0, lastT = 0, wake = null, playing = false, warned = false;

  const MIN = 13; // below this it can't be read while playing
  const fits = px => { sh.style.fontSize = px + 'px'; return sh.scrollWidth <= sh.clientWidth + 1 && sh.scrollHeight <= sh.clientHeight + 1; };
  const paint = () => {
    sh.className = 'stage-sheet sheet ' + mode;
    st.querySelectorAll('[data-sm]').forEach(b => b.classList.toggle('on', b.dataset.sm === mode));
    $('#sSpeedBox').hidden = mode !== 'scroll' || api.hasTimes();
    $('#sMinus').hidden = $('#sPlus').hidden = mode === 'fit';
  };
  const layout = () => {
    mode = auto ? 'scroll' : want;
    paint();
    if (mode === 'fit') {
      sh.scrollTop = 0;
      if (fits(MIN)) {
        let lo = MIN, hi = 56;
        for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
        fits(lo); return;
      }
      // it doesn't fit whole (happens on phones held upright): it scrolls, and if you turn the phone it goes back to "Whole"
      mode = 'scroll'; paint();
      if (!warned && !localStorage.getItem('gc-aviso-girar')) { warned = true; localStorage.setItem('gc-aviso-girar', '1'); toast(t('songs.stage.rotateHint'), 5000); }
    }
    // your chosen size; long lines wrap with their chord (it only shrinks if a piece doesn't fit)
    let px = size; sh.style.fontSize = px + 'px';
    while (px > 12 && sh.scrollWidth > sh.clientWidth + 1) { px -= 1; sh.style.fontSize = px + 'px'; }
  };
  const paintPlay = on => { $('#sPlay .tb-i').innerHTML = icon(on ? 'pausa' : 'play'); $('#sPlay small').textContent = on ? t('songs.stage.lblPause') : t('songs.stage.lblPlay'); };
  const loop = ts => {
    raf = requestAnimationFrame(loop);
    if (lastT) sh.scrollTop += speed * (ts - lastT) / 1000;
    lastT = ts;
    if (sh.scrollTop + sh.clientHeight >= sh.scrollHeight - 1) { stopAuto(); api.onEnd?.(); }
  };
  const startAuto = () => { auto = true; layout(); lastT = 0; raf = requestAnimationFrame(loop); paintPlay(true); };
  const stopAuto = () => { auto = false; cancelAnimationFrame(raf); paintPlay(false); };

  st.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { want = b.dataset.sm; SET('modo', want); stopAuto(); layout(); });
  $('#sMinus').onclick = () => { size = Math.max(14, size - 2); SET('letra', size); layout(); };
  $('#sPlus').onclick = () => { size = Math.min(60, size + 2); SET('letra', size); layout(); };
  $('#sSpeed').value = speed;
  $('#sSpeed').oninput = e => { speed = +e.target.value; SET('velocidad', speed); };
  const togglePlay = () => {
    if (api.player && api.hasTimes()) {
      if (playing) return api.player.pauseVideo();
      api.player.playVideo();
      // phones don't let an outside button start the video the first time
      setTimeout(() => { if (open && ![1, 3].includes(api.player.getPlayerState?.())) toast(t('songs.stage.tapVideo'), 6000); }, 1200);
      return;
    }
    auto ? stopAuto() : startAuto();
  };
  $('#sPlay').onclick = togglePlay;
  $('#sVid') && ($('#sVid').onclick = () => document.body.classList.toggle('stage-novid'));
  $('#sClose').onclick = () => close();
  const onKey = e => { if (open && e.code === 'Space' && !e.target.closest('input,select,textarea')) { e.preventDefault(); togglePlay(); } if (open && e.key === 'Escape') close(); };
  const onResize = () => { if (open) layout(); };

  async function openStage() {
    open = true; st.hidden = false; document.body.classList.add('staging'); api.onOpen?.();
    layout(); paintPlay(false);
    document.addEventListener('keydown', onKey); addEventListener('resize', onResize);
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { }
    wake = keepAwake(); // keep the screen on (and ask again if you leave and come back)
    setTimeout(onResize, 300);
  }
  function close() {
    if (!open) return;
    open = false; api.onClose?.(); stopAuto(); st.hidden = true; document.body.classList.remove('staging', 'stage-novid');
    document.removeEventListener('keydown', onKey); removeEventListener('resize', onResize);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    wake?.(); wake = null;
  }
  return {
    sheet: sh, open: openStage, close, isOpen: () => open,
    setPlaying: p => { if (p !== playing) { playing = p; if (open && api.hasTimes()) paintPlay(p); } },
    follow(idx) {
      api.onReach?.(idx);
      if (mode !== 'scroll') return;
      const n = sh.querySelector(`.ln[data-l="${idx}"]`);
      // real position within the sheet (the top bar used to be counted too, and on the
      // phone, where the bar is tall, the current line was hidden at the top)
      if (n) sh.scrollTo({ top: sh.scrollTop + n.getBoundingClientRect().top - sh.getBoundingClientRect().top - sh.clientHeight * 0.28, behavior: 'smooth' });
    },
  };
}
