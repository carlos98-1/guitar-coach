// Automatic sync between your devices through a secret GitHub Gist (like Habla): no server of
// our own. You paste a GitHub token that may only use Gists; the app keeps your progress in one
// secret gist on your account. Each sync: download the gist → merge it with this device
// (store.js mergeState: nothing is lost) → upload the result.
//
//  - Syncs when the app opens, when you come back to it, and ~10 s after you change something.
//  - The token lives only in this browser (never in backups) and only goes to api.github.com.
import { t } from './i18n.js';

const API = 'https://api.github.com';
const FILE = 'guitar-coach-progress.json';
const K = 'gc-sync';
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Guitar%20Coach%20sync';
const PUSH_MS = 10000, PULL_EVERY = 30000;

let cfg = read();
let hooks = null, timer = 0, lastPull = 0, running = null, again = false, applying = false;
const subs = new Set();

function read() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } }
function write() { localStorage.setItem(K, JSON.stringify(cfg)); emit(); }
function emit() { const s = status(); subs.forEach(f => f(s)); }

export const available = () => true;
export const isConnected = () => !!(cfg.token && cfg.gistId);
export const status = () => ({ on: isConnected(), last: cfg.last || 0, pending: !!cfg.dirty, error: cfg.error || '', working: !!running });
export const onStatus = f => { subs.add(f); return () => subs.delete(f); };

async function gh(path, opts = {}, token = cfg.token) {
  let r;
  try {
    r = await fetch(API + path, {
      ...opts, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch { const e = new Error(t('sync.offline')); e.offline = true; throw e; }
  if (!r.ok) {
    const e = new Error(r.status === 401 ? t('sync.badToken') : r.status === 403 ? t('sync.noGist') : r.status === 404 ? t('sync.missing') : t('sync.failed'));
    e.status = r.status; throw e;
  }
  return r.status === 204 ? null : r.json();
}

// The app tells sync how to read its state (text) and how to merge another device's state in.
//   get(): string · merge(obj): true if something changed · refresh(): redraw the screen
export function initSync(h) {
  hooks = h;
  if (!isConnected()) return;
  syncNow();
  addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (cfg.dirty) syncNow(); }
    else if (Date.now() - lastPull > PULL_EVERY) syncNow();
  });
}

// The app calls this every time it saves.
export function changed() {
  if (!isConnected() || applying) return;
  if (!cfg.dirty) { cfg.dirty = true; write(); }
  clearTimeout(timer); timer = setTimeout(syncNow, PUSH_MS);
}

async function readGist(id, token) {
  const g = await gh(`/gists/${id}`, {}, token);
  const f = g.files && g.files[FILE];
  let content = f && f.content;
  if (f && f.truncated) content = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  return content || null;
}

// Download → merge → upload. Resolves to true if something new arrived.
export function syncNow() {
  if (!isConnected() || !hooks) return Promise.resolve(false);
  if (running) { again = true; return running; }
  clearTimeout(timer);
  lastPull = Date.now();
  running = (async () => {
    emit();
    let gotNew = false;
    try {
      const remote = await readGist(cfg.gistId);
      if (remote) {
        applying = true;
        try { gotNew = hooks.merge(JSON.parse(remote)); } finally { applying = false; }
      }
      const mine = hooks.get();
      if (mine !== remote) await gh(`/gists/${cfg.gistId}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: mine } } }) });
      cfg.dirty = false; cfg.last = Date.now(); cfg.error = '';
    } catch (e) {
      cfg.error = e.message;
      if (e.offline) cfg.error = t('sync.offline');
    }
    write();
    if (gotNew) hooks.refresh?.();
    return gotNew;
  })().finally(() => { running = null; emit(); if (again) { again = false; syncNow(); } });
  return running;
}

// ---- What the sync card uses ----

// Accepts a GitHub token, or a connect code copied from your other device.
// Finds the app's gist on that account (or creates it) and syncs right away.
export async function connect(input) {
  input = String(input || '').trim();
  let token = input, gistId = null;
  if (input.startsWith('GCSYNC:')) {
    try { const o = JSON.parse(atob(input.slice(7))); token = o.t; gistId = o.g; } catch { throw new Error(t('sync.badCode')); }
  }
  if (!token) throw new Error(t('sync.needToken'));
  if (!gistId) {
    const list = await gh('/gists?per_page=100', {}, token);
    const found = list.find(g => g.files && g.files[FILE]);
    if (found) gistId = found.id;
  }
  if (!gistId) {
    const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Guitar Coach progress (managed by the Guitar Coach app)', public: false, files: { [FILE]: { content: hooks.get() } } }) }, token);
    gistId = g.id;
  } else await gh(`/gists/${gistId}`, {}, token); // check access
  cfg = { token, gistId, last: 0, dirty: false, error: '' }; write();
  await syncNow();
  if (cfg.error) throw new Error(cfg.error);
}

// A code with the token and the gist, to connect your other device in one paste.
export const connectCode = () => 'GCSYNC:' + btoa(JSON.stringify({ t: cfg.token, g: cfg.gistId }));

// This device stops syncing (the gist on GitHub and your other devices stay as they are).
export function forget() { clearTimeout(timer); cfg = {}; write(); }
