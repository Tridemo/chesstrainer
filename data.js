/* ============================================================
   DATA: helpers, saved library, GitHub sync, PGN import, streaks
   ============================================================ */

/* ---------- small helpers ---------- */
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA');      // local date as YYYY-MM-DD
const uid = () => Math.random().toString(36).slice(2, 9);

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.style.display = 'none', 2800);
}

/* ---------- app state (shared by every file) ----------
   S   = your library, synced to GitHub:
         { cats, chs (chapters), log (daily activity), stats (Lichess numbers),
           cs / bs (current / best clean-lines-in-a-row), updated }
   cfg = settings for this device only (tokens), never synced
   view = 'home' | 'practice' | 'study' | 'settings'
   G = the chess.js game shown on the board     BS = board highlights/selection
   P = current practice run                     ST = chapter open in Study
   TREE = layout of the tree currently drawn                              */
let cfg = JSON.parse(localStorage.getItem('chessCfg') || '{}');
let S = JSON.parse(localStorage.getItem('chessLib') || 'null') || newLibrary();
let view = 'home', G = new Chess(), BS = {}, P = null, ST = null, TREE = [];
let syncStatus = cfg.gh ? 'Connecting…' : 'Saved on this device only';

function newLibrary() {
  return { cats: [...CONFIG.defaultCategories], chs: [], log: {}, stats: {}, cs: 0, bs: 0, updated: 0 };
}
const saveCfg = () => localStorage.setItem('chessCfg', JSON.stringify(cfg));

/* ---------- saving + GitHub Gist sync ---------- */
let saveTimer, dirty = false;                                 // dirty = edits not yet sent to GitHub
function save() {
  dirty = true;
  S.updated = Date.now();
  localStorage.setItem('chessLib', JSON.stringify(S));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushToGist, CONFIG.syncDelayMs);
}

const ghHeaders = () => ({ Authorization: 'Bearer ' + cfg.gh, Accept: 'application/vnd.github+json' });

function setSync(text) {
  syncStatus = text;
  const el = $('#sync');
  if (el) el.textContent = text;
}

// Call the GitHub API; throws an Error carrying GitHub's own message if it refuses
async function ghFetch(url, options = {}) {
  const res = await fetch(url, { headers: ghHeaders(), ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'GitHub error ' + res.status);
  return data;
}
// Turn GitHub's short error messages into something you can act on
const SYNC_HINTS = {
  'Not Found': 'GitHub says "Not Found". This almost always means the token is missing the gist permission. Make a new classic token with only the gist box ticked.',
  'Bad credentials': 'GitHub says "Bad credentials". The token is wrong, expired, or has extra characters. Copy a fresh one.',
  'Resource not accessible by personal access token': 'This looks like a fine-grained token, which cannot use gists. Make a classic token with the gist box ticked.',
};
const syncError = e => setSync(e instanceof TypeError ? 'Offline: saved on this device' : 'Sync failed: ' + (SYNC_HINTS[e.message] || e.message));

async function pushToGist() {
  if (!cfg.gh || !cfg.gist) return;
  try {
    await ghFetch('https://api.github.com/gists/' + cfg.gist, {
      method: 'PATCH',
      body: JSON.stringify({ files: { [CONFIG.gistFile]: { content: JSON.stringify(S) } } }),
    });
    dirty = false;
    setSync('Synced to GitHub');
  } catch (e) {
    syncError(e);
  }
}

const libraryIsEmpty = lib => !lib.chs.length && !Object.keys(lib.log).length;

// Load the library from GitHub. Keeps whichever copy is newer, unless `force` is true.
// A device with an empty library always takes GitHub's copy.
async function pullFromGist(force = false) {
  if (!cfg.gh) return;
  try {
    let id = cfg.gist;

    if (!id) {  // look for an existing library gist on this GitHub account
      const list = await ghFetch('https://api.github.com/gists?per_page=100');
      const found = list.find(g => g.files && g.files[CONFIG.gistFile]);
      if (found) id = cfg.gist = found.id;
    }

    if (id) {
      const gist = await ghFetch('https://api.github.com/gists/' + id);
      const file = gist.files && gist.files[CONFIG.gistFile];
      if (!file) {
        await pushToGist();                                  // gist exists but the file is gone: re-upload
      } else {
        const remote = JSON.parse(file.content);
        if (force || remote.updated > S.updated || libraryIsEmpty(S)) {
          S = remote;
          localStorage.setItem('chessLib', JSON.stringify(S));
          dirty = false;
        } else if (remote.updated < S.updated) {
          await pushToGist();                                // this device has newer edits
        }
      }
    } else {    // first device ever: create the private gist
      const gist = await ghFetch('https://api.github.com/gists', {
        method: 'POST',
        body: JSON.stringify({
          description: 'Chess trainer library',
          public: false,
          files: { [CONFIG.gistFile]: { content: JSON.stringify(S) } },
        }),
      });
      cfg.gist = gist.id;
    }

    saveCfg();
    setSync('Synced to GitHub');
  } catch (e) {
    syncError(e);
  }
  if (view === 'home' || view === 'settings') render();
}

/* ---------- opening trees ----------
   A chapter is a tree. Each node is one move:
   { san: 'Nf3', f: <FEN after the move>, n: <line name>, c: <comment>, ch: [child nodes] }
   The root node has no move, just the starting FEN.                      */

// Add a move under `parent` (or return the existing node if it's already there).
// `parents` is an optional Map used only while importing, to support PGN variations.
function addMove(parent, san, parents) {
  let node = parent.ch.find(c => c.san === san);
  if (node) return node;

  const game = new Chess(parent.f);
  const move = game.move(san, { sloppy: true });
  if (!move) return null;                                    // illegal or unreadable move

  node = parent.ch.find(c => c.san === move.san);            // same move written differently
  if (node) return node;

  node = { san: move.san, f: game.fen(), ch: [] };
  parent.ch.push(node);
  if (parents) parents.set(node, parent);
  return node;
}

// Turn pasted PGN text into chapters. A Lichess study export is several games back to back.
function parsePGN(text) {
  return text.split(/\n(?=\s*\[Event )/).map(chunk => {
    const name = (
      (chunk.match(/\[ChapterName "([^"]*)"/) || chunk.match(/\[Event "([^"]*)"/) || [])[1] || 'Chapter'
    ).replace(/^.*?:\s*/, '');
    const fen = (chunk.match(/\[FEN "([^"]+)"\]/) || [])[1] || CONFIG.startFEN;
    const movetext = chunk.split('\n').filter(line => !line.trim().startsWith('[')).join(' ');

    const root = { f: fen, ch: [] };
    const parents = new Map();
    const stack = [];
    let pos = root;                                          // the node we're currently adding to

    for (const token of movetext.match(/\{[^}]*\}|\(|\)|\$\d+|[^\s(){}]+/g) || []) {
      if (token[0] === '{') {                                // comment: attach to the last move
        const comment = token.slice(1, -1).replace(/\[%[^\]]*\]/g, '').trim();
        if (comment && pos !== root) pos.c = (pos.c ? pos.c + ' ' : '') + comment;
      } else if (token === '(') {                            // variation: branch from the position before
        stack.push(pos);
        pos = parents.get(pos) || root;
      } else if (token === ')') {
        pos = stack.pop() || pos;
      } else if (/^\$\d+$/.test(token) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) {
        continue;                                            // annotation glyphs and results
      } else {
        const san = token.replace(/^\d+\.+/, '').replace(/[!?]+$/, '');
        if (san) pos = addMove(pos, san, parents) || pos;
      }
    }
    return { id: uid(), name, cat: 'Openings', side: 'w', active: true, root };
  }).filter(chapter => chapter.root.ch.length);
}

/* ---------- tree helpers ---------- */
const moveNumber = i => (i % 2 ? '' : (i / 2 + 1) + '.');
const pathText = nodes => nodes.map((n, i) => moveNumber(i) + n.san).join(' ');    // "1.e4 e5 2.Nc3"
const historyText = game => game.history().map((san, i) => moveNumber(i) + san).join(' ');

// Every complete line (root-to-end path) in a tree
function leaves(node, path = [], out = []) {
  if (!node.ch.length && path.length) out.push(path);
  node.ch.forEach(c => leaves(c, [...path, c], out));
  return out;
}
// The name shown for a line: the most recently named move along the path
const lineName = path => [...path].reverse().map(n => n.n).find(Boolean) || '';

/* ---------- calendar log + day streak ----------
   S.log['2026-12-07'] = { p: practices, ok: correct practices, s: { lineKey: {n: times, l: label} } } */
const todayLog = () => S.log[today()] || (S.log[today()] = { p: 0, ok: 0, s: {} });

function dayStreaks() {
  const days = Object.keys(S.log).filter(k => S.log[k].p > 0).sort();
  const dayNumber = k => Math.round(new Date(k + 'T00:00').getTime() / 864e5);

  let best = 0, run = 0, prev = null;
  for (const k of days) {
    run = prev !== null && dayNumber(k) - prev === 1 ? run + 1 : 1;
    prev = dayNumber(k);
    best = Math.max(best, run);
  }

  let current = 0;
  const set = new Set(days);
  const d = new Date();
  if (!set.has(today())) d.setDate(d.getDate() - 1);         // today not done yet: streak runs through yesterday
  while (set.has(d.toLocaleDateString('en-CA'))) { current++; d.setDate(d.getDate() - 1); }

  return { cur: current, best };
}
