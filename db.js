import { POINTS } from './config.js?v=10';
// Local database (IndexedDB) and Gist sync. Rows are append-only, merged by id.
import Dexie from 'https://cdn.jsdelivr.net/npm/dexie@4.0.8/+esm';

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
