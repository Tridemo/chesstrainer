// Storage, Gist sync, PGN reading, opening packages and opening names.
// Sections: DB, SYNC, PGN, PARSELINES, PACKAGES, OPENINGS
import { POINTS } from './config.js';
import Dexie from 'https://cdn.jsdelivr.net/npm/dexie@4.0.8/+esm';
import BOOK from './openings-data.js';

/* ==================== DB ==================== */
// Local database (IndexedDB) and Gist sync. Rows are append-only, merged by id.

export const db = new Dexie('chess-trainer');
db.version(1).stores({ activity: 'id, date', games: 'id, date' });
db.version(2).stores({ reviews: 'id' });
db.version(3).stores({ cards: 'id', repertoires: 'id' });

export const addPoint = (kind, date) =>
  db.activity.add({ id: crypto.randomUUID(), date, kind, points: POINTS[kind] });

export const addGame = (game, localDate, counts) =>
  db.transaction('rw', db.activity, db.games, async () => {
    const id = crypto.randomUUID();
    await db.games.add({ id, ...game });
    if (counts) await db.activity.add({ id, date: localDate, kind: 'game', points: POINTS.game });
    return id;
  });

// Move games saved by the first version into the database
export async function migrate(toLocalDate) {
  const old = JSON.parse(localStorage.getItem('ct_games') || '[]');
  for (const g of old) {
    const id = 'v1-' + g.date;
    await db.games.put({ id, ...g });
    await db.activity.put({ id, date: toLocalDate(new Date(g.date)), kind: 'game', points: POINTS.game });
  }
  localStorage.removeItem('ct_games');
  localStorage.removeItem('ct_activity');
}

export async function exportFile() {
  const data = { activity: await db.activity.toArray(), games: await db.games.toArray(), reviews: await db.reviews.toArray(),
    cards: await db.cards.toArray(), repertoires: await db.repertoires.toArray() };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = 'chess-trainer-backup.json';
  a.click();
}

/* ==================== SYNC ==================== */
// Cloud sync through one secret GitHub Gist. Local data is never removed by a sync.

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

/* ==================== PGN ==================== */
// PGN <-> tree, keeping variations and {name: X | note} comments
export function parseTrees(Chess, pgn) {
  return pgn.replace(/\r/g, '').split(/\n\s*\n(?=\[)/).map(game => {
    const headers = game.match(/^\[.*\]$/gm) ?? [];
    const fen = game.match(/\[FEN "([^"]+)"\]/)?.[1] ?? new Chess().fen();
    const root = { fen, kids: [], headers };
    let node = root;
    const stack = [];
    for (let t of game.replace(/^\[.*\]$/gm, '').match(/\{[^}]*\}|[()]|[^\s(){}]+/g) ?? []) {
      if (t[0] === '{') {
        const c = t.slice(1, -1).trim(), m = c.match(/^name:\s*([^|]*)\|?(.*)$/s);
        if (m) { node.name = m[1].trim(); node.note = m[2].trim(); } else node.note = c;
      } else if (t === '(') { stack.push(node); node = node.parent; }
      else if (t === ')') node = stack.pop();
      else {
        t = t.replace(/^\d+\.+/, '').replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
        if (!t || /^(\$\d+|1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue;
        node = addMove(Chess, node, t);
      }
    }
    return root;
  });
}

export function addMove(Chess, node, move) {
  const c = new Chess(node.fen), m = c.move(move); // throws if illegal
  let kid = node.kids.find(k => k.san === m.san);
  if (!kid) node.kids.push(kid = { san: m.san, from: m.from, to: m.to, promotion: m.promotion,
    before: node.fen, fen: c.fen(), parent: node, kids: [] });
  return kid;
}

export function writePgn(roots) {
  const move = n => {
    const [, turn, , , , num] = n.before.split(' ');
    const c = n.name ? `name: ${n.name} | ${n.note ?? ''}` : n.note;
    return `${num}${turn === 'w' ? '.' : '...'} ${n.san}${c ? ` {${c.replace(/[{}]/g, '')}}` : ''}`;
  };
  const after = node => {
    if (!node.kids.length) return '';
    const [main, ...side] = node.kids;
    return [move(main), ...side.map(s => `(${[move(s), after(s)].join(' ').trim()})`), after(main)].join(' ').trim();
  };
  return roots.map(r => `${r.headers.join('\n')}\n\n${after(r)} *`.trim()).join('\n\n');
}

/* ==================== PARSELINES ==================== */
export function parseLines(Chess, pgn) {
  const lines = [];
  for (const root of parseTrees(Chess, pgn))
    (function walk(n, path) {
      if (!n.kids.length && path.length) lines.push(path);
      for (const k of n.kids) walk(k, [...path, k]);
    })(root, []);
  return lines;
}

/* ==================== PACKAGES ==================== */
// Opening Packages: the data model, and which openings are active.
// Stored in the `repertoires` table so Gist sync keeps working.
/** @typedef {{id:string, title:string, color:'white'|'black', description:string,
 *   imageUrl:string, isActive:boolean, lines:string[], updated:string, deleted?:boolean}} OpeningPackage */

export const positionKey = fen => fen.split(' ').slice(0, 4).join(' ');

// Starter package. Its empty `updated` lets any synced copy replace it.
const SAMPLE = { id: 'sample', title: 'Vienna Gambit (sample)', color: 'white',
  description: '2.Nc3 Nf6 3.f4', imageUrl: '', isActive: true, updated: '',
  lines: ['1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. Nf3 Be7 6. d4 *'] };

// Converts rows saved by the old version ({name, color:'w', pgn})
function normalize(r) {
  if (r.lines) return r;
  return { id: r.id, title: r.name ?? 'My opening', color: r.color === 'b' ? 'black' : 'white',
    description: '', imageUrl: '', isActive: true, updated: r.updated ?? '', deleted: r.deleted,
    lines: r.pgn.replace(/\r/g, '').split(/\n\s*\n(?=\[)/) };
}

export async function getPackages(db) {
  if (!await db.repertoires.count()) await db.repertoires.put(SAMPLE);
  return (await db.repertoires.toArray()).map(normalize).filter(p => !p.deleted);
}

export const savePackage = (db, pkg) =>
  db.repertoires.put({ ...pkg, updated: new Date().toISOString() });

// Practice: a random opponent reply from active packages of your color, or null
export async function repertoireReply(Chess, db, fen, myColor) {
  const found = [];
  for (const p of await getPackages(db)) {
    if (!p.isActive || p.color[0] !== myColor) continue;
    for (const pgn of p.lines)
      for (const line of parseLines(Chess, pgn))
        for (const m of line)
          if (positionKey(m.before) === positionKey(fen)) found.push({ san: m.san, title: p.title });
  }
  const choices = [...new Map(found.map(f => [f.san, f])).values()];
  return choices[Math.floor(Math.random() * choices.length)] ?? null;
}

/* ==================== OPENINGS ==================== */
// Opening names. The name "sticks": it is the latest named position in the moves played.

const bookKey = fen => fen.split(' ').slice(0, 3).join(' ');

// steps: moves in order, each {fen: position after it, name?: your own name}.
// Recomputed from the whole list every time, so going back restores the earlier name.
export function openingName(steps, custom = new Map()) {
  let current = '';
  for (const s of steps) current = s.name || custom.get(bookKey(s.fen)) || BOOK[bookKey(s.fen)] || current;
  return current;
}

// Names you typed in active packages; these override the built-in ones
export async function packageNames(Chess, db) {
  const names = new Map();
  for (const p of (await getPackages(db)).filter(p => p.isActive))
    for (const pgn of p.lines)
      for (const line of parseLines(Chess, pgn))
        for (const m of line) if (m.name) names.set(bookKey(m.fen), m.name);
  return names;
}

// Is this position in the opening book or in your active packages?
export const isBook = (fen, custom) => !!(BOOK[bookKey(fen)] || custom.has(bookKey(fen)));
