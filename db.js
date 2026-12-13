import { POINTS } from './config.js?v=4';
// Local database (IndexedDB) and Gist sync. Rows are append-only, merged by id.
import Dexie from 'https://cdn.jsdelivr.net/npm/dexie@4.0.8/+esm';

export const db = new Dexie('chess-trainer');
db.version(1).stores({ activity: 'id, date', games: 'id, date' });
db.version(2).stores({ reviews: 'id' });
db.version(3).stores({ cards: 'id', repertoires: 'id' });

export const addPoint = (kind, date) =>
  db.activity.add({ id: crypto.randomUUID(), date, kind, points: POINTS[kind] });

export const addGame = (game, localDate) =>
  db.transaction('rw', db.activity, db.games, async () => {
    const id = crypto.randomUUID();
    await db.games.add({ id, ...game });
    await db.activity.add({ id, date: localDate, kind: 'game', points: POINTS.game });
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

async function api(path, token, options = {}) {
  const res = await fetch('https://api.github.com' + path, {
    ...options, cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub error ${res.status}`);
  return res.json();
}

// Returns the Gist ID (creates a secret Gist the first time)
export async function sync(token, gistId) {
  if (gistId) {
    const gist = await api('/gists/' + gistId, token);
    for (const [name, file] of Object.entries(gist.files)) {
      const table = name === 'activity.json' ? db.activity
        : name === 'reviews.json' ? db.reviews
        : name === 'cards.json' ? db.cards
        : name === 'repertoires.json' ? db.repertoires
        : /^games-.*\.json$/.test(name) ? db.games : null;
      if (!table) continue;
      const text = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
      // Edited rows carry `updated`: keep whichever copy is newer
      const rows = JSON.parse(text), mine = await table.bulkGet(rows.map(r => r.id));
      await table.bulkPut(rows.filter((r, i) => !(mine[i]?.updated > (r.updated ?? ''))));
    }
  }
  const files = { 'activity.json': await db.activity.toArray() };
  for (const g of await db.games.toArray())
    (files[`games-${g.date.slice(0, 7)}.json`] ??= []).push(g);
  const reviews = await db.reviews.toArray();
  if (reviews.length) files['reviews.json'] = reviews;
  for (const t of ['cards', 'repertoires']) {
    const rows = await db[t].toArray();
    if (rows.length) files[`${t}.json`] = rows;
  }
  const body = { files: Object.fromEntries(
    Object.entries(files).map(([n, rows]) => [n, { content: JSON.stringify(rows) }])) };
  if (!gistId) Object.assign(body, { public: false, description: 'Chess Trainer data' });
  const saved = await api(gistId ? '/gists/' + gistId : '/gists', token,
    { method: gistId ? 'PATCH' : 'POST', body: JSON.stringify(body) });
  return saved.id;
}

export async function exportFile() {
  const data = { activity: await db.activity.toArray(), games: await db.games.toArray(), reviews: await db.reviews.toArray(),
    cards: await db.cards.toArray(), repertoires: await db.repertoires.toArray() };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = 'chess-trainer-backup.json';
  a.click();
}
