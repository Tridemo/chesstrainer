// Cloud sync through one secret GitHub Gist. Local data is never removed by a sync.
import { db } from './db.js?v=10';

const FILE = 'chess-app-sync.json';
const TABLES = ['activity', 'games', 'reviews', 'cards', 'repertoires'];
const PREFS = ['ct_settings', 'ct_elo']; // synced preferences. Tokens and keys are never listed
const $ = id => document.getElementById(id);
const get = k => localStorage.getItem(k) || '';
const set = (k, v) => localStorage.setItem(k, v);
let applying = false, timer = null, running = false, again = false, onRemote = () => {};

const status = t => { $('syncMsg').textContent = t; };
const connected = () => status(get('chess_last_synced')
  ? `Connected • Last synced: ${new Date(get('chess_last_synced')).toLocaleString()}`
  : get('chess_github_token') ? 'Connected • Not synced yet' : 'Not connected.');

// Call after any local change: stamps the time and pushes 2 seconds later
export function markChanged() {
  set('chess_last_updated', new Date().toISOString());
  schedule();
}
function schedule() {
  if (!get('chess_github_token')) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, 2000);
}

async function api(path, options = {}, token = get('chess_github_token')) {
  const res = await fetch('https://api.github.com' + path, { ...options, cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
  if (res.ok) return res;
  if (res.status === 401) throw new Error('The token is invalid or expired.');
  if (res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0')
    throw new Error('GitHub rate limit reached. Try again later.');
  if (res.status === 404) throw new Error('Gist not found. Check the Gist ID.');
  throw new Error(`GitHub error ${res.status}. The token needs the gist scope.`);
}

async function findGist() {
  for (let page = 1; page <= 5; page++) {
    const list = await (await api(`/gists?per_page=100&page=${page}`)).json();
    const hit = list.find(g => g.files[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return '';
}

async function readRemote(id) {
  const file = (await (await api('/gists/' + id)).json()).files[FILE];
  if (!file) return null;
  return JSON.parse(file.truncated ? await (await fetch(file.raw_url)).text() : file.content);
}

// Rows are merged one by one, so work done on two devices is not lost.
// Edited rows: newest `updated` wins. Otherwise the newer snapshot wins.
async function merge(remote, remoteNewer) {
  applying = true;
  try {
    for (const t of TABLES) {
      const rows = remote.data?.[t] ?? [];
      const mine = await db[t].bulkGet(rows.map(r => r.id));
      await db[t].bulkPut(rows.filter((r, i) => {
        const m = mine[i];
        if (!m) return true;
        if (m.updated !== undefined || r.updated !== undefined) return (r.updated ?? '') > (m.updated ?? '');
        return remoteNewer;
      }));
    }
    if (remoteNewer) for (const k of PREFS) if (remote.settings?.[k] != null) set(k, remote.settings[k]);
  } finally { applying = false; }
}

export async function syncNow() {
  if (!get('chess_github_token')) return status('Not connected.');
  if (running) { again = true; return; }
  running = true;
  clearTimeout(timer);
  status('Syncing...');
  try {
    const token = get('chess_github_token');
    let id = get('chess_gist_id') || await findGist();
    const remote = id ? await readRemote(id) : null;
    if (remote) {
      // A device that has never synced takes the remote settings
      const local = get('chess_last_synced') ? get('chess_last_updated') : '';
      const newer = remote.lastUpdated > local;
      await merge(remote, newer);
      if (newer) set('chess_last_updated', remote.lastUpdated);
      onRemote();
    }
    const data = {};
    for (const t of TABLES) data[t] = await db[t].toArray();
    const settings = Object.fromEntries(PREFS.map(k => [k, localStorage.getItem(k)]));
    const lastUpdated = get('chess_last_updated') || new Date().toISOString();
    // Skip the upload when nothing differs from what is already there
    if (!remote || JSON.stringify([remote.data, remote.settings]) !== JSON.stringify([data, settings])) {
      const body = { files: { [FILE]: { content: JSON.stringify({ lastUpdated, data, settings }) } } };
      if (!id) Object.assign(body, { public: false, description: 'Chess Trainer sync' });
      id = (await (await api(id ? '/gists/' + id : '/gists',
        { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) })).json()).id;
    }
    if (get('chess_github_token') === token) { // not disconnected meanwhile
      set('chess_gist_id', id); $('gist').value = id;
      set('chess_last_updated', lastUpdated);
      set('chess_last_synced', new Date().toISOString());
    }
    connected();
  } catch (e) {
    status(e instanceof TypeError ? 'Offline or GitHub unreachable. Your data is safe on this device.' : e.message);
  }
  running = false;
  if (again) { again = false; schedule(); }
}

async function connect() {
  const token = $('gh').value.trim(), id = $('gist').value.trim().split('/').pop();
  if (!token) return status('Paste a token first.');
  status('Checking token...');
  try {
    const res = await api('/gists?per_page=1', {}, token);
    const scopes = res.headers.get('x-oauth-scopes');
    if (scopes && !scopes.includes('gist')) throw new Error('This token is missing the gist scope.');
    if (id) await api('/gists/' + id, {}, token);
    if (id !== get('chess_gist_id')) localStorage.removeItem('chess_last_synced');
    set('chess_github_token', token); set('chess_gist_id', id);
    await syncNow();
  } catch (e) { status(e instanceof TypeError ? 'Offline or GitHub unreachable.' : e.message); }
}

export function initSync(refresh) {
  onRemote = refresh;
  // Carry over the keys used by the previous version
  for (const [old, key] of [['ct_gh', 'chess_github_token'], ['ct_gist', 'chess_gist_id']]) {
    try { if (localStorage.getItem(old) && !get(key)) set(key, JSON.parse(localStorage.getItem(old))); } catch {}
    localStorage.removeItem(old);
  }
  // Every database write counts as a change, unless the sync itself made it
  const changed = () => { if (!applying) markChanged(); };
  for (const t of TABLES) for (const h of ['creating', 'updating', 'deleting']) db[t].hook(h, changed);
  addEventListener('ct-prefs', markChanged);
  addEventListener('online', syncNow);
  $('gh').value = get('chess_github_token');
  $('gist').value = get('chess_gist_id');
  $('show').onclick = () => {
    const hidden = $('gh').type === 'password';
    $('gh').type = hidden ? 'text' : 'password';
    $('show').textContent = hidden ? 'Hide' : 'Show';
  };
  $('connect').onclick = connect;
  $('sync').onclick = syncNow;
  $('disconnect').onclick = () => {
    clearTimeout(timer);
    for (const k of ['chess_github_token', 'chess_gist_id', 'chess_last_synced']) localStorage.removeItem(k);
    $('gh').value = $('gist').value = '';
    connected();
  };
  connected();
  if (get('chess_github_token')) syncNow();
}
