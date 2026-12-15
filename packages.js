// Opening Packages: the data model, and which openings are active.
// Stored in the `repertoires` table so Gist sync keeps working.
/** @typedef {{id:string, title:string, color:'white'|'black', description:string,
 *   imageUrl:string, isActive:boolean, lines:string[], updated:string, deleted?:boolean}} OpeningPackage */
import { parseLines } from './study.js?v=10';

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
