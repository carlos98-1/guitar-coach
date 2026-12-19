import { CHORDS, BOOKS, diagramSVG, findChord, noteNames, STRINGS, fretText } from '../chords.js';
import { chordInfo, CHORD_STATUS_LABEL, recordDetection, state, songChords, unlockSuggestions } from '../store.js';
import { playTone, midiToFreq } from '../audio.js';
import { createListener, sensHTML, bindSens } from '../listen.js';
import { esc, refresh, keepAwake } from '../ui.js';
import { icon } from '../icons.js';
import { t, tn, num } from '../i18n.js';

let book = 1;

export const ago = ms => {
  const d = Math.floor((Date.now() - ms) / 86400000);
  return d <= 0 ? t('chordsView.today') : d === 1 ? t('chordsView.yesterday') : t('chordsView.daysAgo', { n: d });
};
const metaText = name => {
  const r = state.chords[name];
  if (!r) return '&nbsp;';
  const n = r.detected || 0;
  return `${tn('chordsView.times', n)} · ${ago(r.lastDetected || r.last)}`;
};
export function flash(node) {
  if (!node) return;
  node.classList.remove('flash'); void node.offsetWidth; node.classList.add('flash');
  setTimeout(() => node.classList.remove('flash'), 1100);
}

// Chord books: the microphone listens all the time; each chord it recognises
// lights up green and adds a detection. Tapping a chord opens its practice panel below.
export function renderChordBooks(el, openName = null) {
  const pre = openName ? findChord(openName) : null;
  if (pre) book = pre.book;

  el.innerHTML = `
    <h2>${t('chordsView.title')}</h2>
    <div class="listen-bar sticky">
      <span class="last-heard" id="lastHeard" title="${t('chordsView.lastHeardTitle')}"></span>
      <span class="mic-state" id="micState"><span class="dot"></span><span id="micLabel">${t('chordsView.micStarting')}</span></span>
      <span class="heard-now" id="heardNow"></span>
      <span class="meter"><i id="lvl"></i></span>
      <button class="btn" id="retry" hidden>${icon('mic')} ${t('chordsView.micRetry')}</button>
      ${sensHTML()}
    </div>
    <div class="legend" id="legend"></div>
    <div id="unlock"></div>
    <div class="books">${BOOKS.map(b => `<button class="btn ${book === b.id ? 'on' : ''}" data-b="${b.id}">${b.title} · <span data-bc="${b.id}"></span></button>`).join('')}</div>
    <p class="muted small">${BOOKS.find(b => b.id === book).desc} ${t('chordsView.masteredNote')}</p>
    <div class="chord-grid" id="grid">
      ${CHORDS.filter(c => c.book === book).map(c => `
        <button class="chord-card" data-c="${esc(c.name)}" aria-expanded="false">
          <div class="nm">${c.name}</div>${diagramSVG(c, 84)}
          <span class="pill" data-pill></span>
          <div class="meta" data-meta></div>
        </button>`).join('')}
    </div>`;

  const $ = s => el.querySelector(s);
  const grid = $('#grid');
  bindSens(el);
  let openChord = null, lastEvent = performance.now(); // to measure how long you take to change to the chord
  const cardOf = name => grid.querySelector(`[data-c="${CSS.escape(name)}"]`);

  // ---- paint states without redrawing the page ----
  const paintCard = name => {
    const card = cardOf(name);
    if (!card) return;
    const st = chordInfo(name).status;
    const pill = card.querySelector('[data-pill]');
    pill.className = 'pill cs-' + st; pill.textContent = CHORD_STATUS_LABEL[st];
    card.querySelector('[data-meta]').innerHTML = metaText(name);
  };
  const paintSummary = () => {
    const sts = CHORDS.map(c => chordInfo(c.name).status);
    $('#legend').innerHTML = ['mastered', 'learning', 'rusty', 'never'].map(k => `<span class="pill cs-${k}">${CHORD_STATUS_LABEL[k]}: ${sts.filter(s => s === k).length}</span>`).join('');
    BOOKS.forEach(b => {
      const inBook = CHORDS.filter(c => c.book === b.id);
      el.querySelector(`[data-bc="${b.id}"]`).textContent = `${inBook.filter(c => chordInfo(c.name).status === 'mastered').length}/${inBook.length}`;
    });
    const unlock = unlockSuggestions().slice(0, 3);
    $('#unlock').innerHTML = unlock.length ? `<div class="card small">${unlock.map(([c, songs]) => t('chordsView.unlock', { chord: c, songs: songs.map(esc).join(', ') })).join('<br>')}</div>` : '';
  };
  CHORDS.filter(c => c.book === book).forEach(c => paintCard(c.name));
  paintSummary();

  el.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
    book = +b.dataset.b; history.replaceState(null, '', '#/acordes'); refresh();
  });

  // ---- practice panel (accordion) ----
  const statsHTML = name => {
    const i = chordInfo(name), r = i.rec;
    const learning = !r || i.status === 'learning';
    return `
      <div><b>${r?.detected || 0}</b>${t('chordsView.stat.detected')}</div>
      <div><b>${r?.bestMs ? num(r.bestMs / 1000, 1) + ' s' : '—'}</b>${t('chordsView.stat.fastest')}</div>
      <div><b>${r ? ago(r.lastDetected || r.last) : '—'}</b>${t('chordsView.stat.last')}</div>
      <div><b>${learning ? tn('chordsView.stat.days', Math.max(1, 3 - (r?.good || 0))) : `${r.interval} d`}</b>${learning ? t('chordsView.stat.toMaster') : t('chordsView.stat.nextReview')}</div>`;
  };
  function closePanel() {
    grid.querySelector('.chord-panel')?.remove();
    grid.querySelectorAll('.chord-card.open').forEach(c => { c.classList.remove('open'); c.setAttribute('aria-expanded', 'false'); });
    openChord = null;
  }
  function openPanel(name, scroll = true) {
    const chord = findChord(name);
    const card = chord && cardOf(chord.name);
    if (!card) return;
    closePanel();
    openChord = chord;
    card.classList.add('open'); card.setAttribute('aria-expanded', 'true');
    // the panel goes after the last chord of the same row
    const cards = [...grid.querySelectorAll('.chord-card')];
    let after = card;
    for (const c of cards.slice(cards.indexOf(card) + 1)) { if (c.offsetTop === card.offsetTop) after = c; else break; }
    const songs = state.songs.filter(s => songChords(s).includes(chord.name));
    const st = chordInfo(chord.name).status;
    after.insertAdjacentHTML('afterend', `
      <div class="chord-panel" id="panel">
        <div class="cp-diagram">${diagramSVG(chord, 150)}</div>
        <div class="cp-info">
          <div class="row"><h3 class="cp-title">${chord.name}</h3><span class="pill cs-${st}" id="cpPill">${CHORD_STATUS_LABEL[st]}</span><span class="spacer"></span>
            <button class="btn ghost" id="cpClose" aria-label="${t('chordsView.close')}">${icon('cerrar')}</button></div>
          <div class="cp-stats" id="cpStats">${statsHTML(chord.name)}</div>
          <div class="small muted">${t('chordsView.notes', { notes: noteNames(chord).join(' · '), frets: fretText(chord) })}</div>
          <p class="cp-msg" id="cpMsg">${t('chordsView.cpMsg')}</p>
          <div class="row">
            <button class="btn" id="hear">${icon('parlante')} ${t('chordsView.hear')}</button>
            ${songs.map(s => `<a class="btn ghost" href="#/cancion/${s.id}">${icon('canciones')} ${esc(s.title)}</a>`).join('')}
          </div>
        </div>
      </div>`);
    const panel = grid.querySelector('#panel');
    panel.querySelector('#cpClose').onclick = () => { closePanel(); history.replaceState(null, '', '#/acordes'); };
    panel.querySelector('#hear').onclick = () => {
      listener.mute(2600); // so it doesn't hear itself
      chord.frets.forEach((f, i) => f >= 0 && setTimeout(() => playTone(midiToFreq(STRINGS[i].midi + f), 1.8), i * 70));
    };
    history.replaceState(null, '', '#/acordes/' + encodeURIComponent(chord.name));
    lastEvent = performance.now();
    if (scroll) requestAnimationFrame(() => {
      const r = panel.getBoundingClientRect();
      if (r.bottom > innerHeight - 80 || r.top < 70) window.scrollBy({ top: card.getBoundingClientRect().top - 80, behavior: 'smooth' });
    });
  }
  grid.addEventListener('click', e => {
    if (e.target.closest('.chord-panel')) return;
    const card = e.target.closest('.chord-card');
    if (!card) return;
    if (openChord?.name === card.dataset.c) { closePanel(); history.replaceState(null, '', '#/acordes'); }
    else openPanel(card.dataset.c);
  });
  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => openChord && openPanel(openChord.name, false), 150); };
  addEventListener('resize', onResize);

  // ---- microphone always on ----
  // only listens for the open book's chords: so power chords and full chords that share notes don't get mixed up
  const listener = createListener({
    candidates: CHORDS.filter(c => c.book === book),
    onFrame: ({ level, chord, muted }) => {
      $('#lvl').style.width = Math.min(100, level * 1500) + '%';
      $('#heardNow').textContent = muted || !chord ? '' : chord.name;
    },
    onChord: (chord, now) => {
      const isTarget = openChord?.name === chord.name;
      const ms = now - lastEvent; lastEvent = now;
      recordDetection(chord.name, isTarget ? ms : null);
      paintCard(chord.name); paintSummary();
      const card = cardOf(chord.name);
      flash(card);
      { const n = chordInfo(chord.name).rec?.detected || 1; $('#micLabel').textContent = tn('chordsView.heardTimes', n, { chord: chord.name }); }
      const lh = $('#lastHeard');
      lh.innerHTML = `${diagramSVG(chord, 54)}<b>${esc(chord.name)}</b>`;
      lh.classList.remove('pop'); void lh.offsetWidth; lh.classList.add('pop');
      const p = grid.querySelector('#panel');
      if (openChord && p) {
        p.querySelector('#cpStats').innerHTML = statsHTML(openChord.name);
        const st = chordInfo(openChord.name).status;
        p.querySelector('#cpPill').className = 'pill cs-' + st; p.querySelector('#cpPill').textContent = CHORD_STATUS_LABEL[st];
        if (isTarget) { p.querySelector('#cpMsg').textContent = t('chordsView.recognized', { chord: chord.name }) + (ms < 15000 ? ' ' + t('chordsView.changeIn', { s: num(ms / 1000, 1) }) : '') + ' ' + t('chordsView.tryAgain'); flash(p); }
        else p.querySelector('#cpMsg').textContent = t('chordsView.wrongChord', { chord: chord.name, target: openChord.name });
      }
    },
  });
  if (pre) openPanel(pre.name);
  const micState = (txt, cls) => { $('#micLabel').textContent = txt; $('#micState').className = 'mic-state ' + cls; };
  async function start() {
    try { await listener.start(); micState(t('chordsView.listening', { n: book }), 'on'); $('#retry').hidden = true; }
    catch { micState(t('chordsView.micDenied'), 'off'); $('#retry').hidden = false; }
  }
  $('#retry').onclick = start;
  start();

  const awake = keepAwake({ idleMs: 10 * 60 * 1000 }); // keep the screen on while you practise
  return () => { awake(); listener.stop(); removeEventListener('resize', onResize); };
}
