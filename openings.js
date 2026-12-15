// Opening names. The name "sticks": it is the latest named position in the moves played.
import BOOK from './openings-data.js?v=10';
import { getPackages } from './packages.js?v=10';
import { parseLines } from './study.js?v=10';

const key = fen => fen.split(' ').slice(0, 3).join(' ');

// steps: moves in order, each {fen: position after it, name?: your own name}.
// Recomputed from the whole list every time, so going back restores the earlier name.
export function openingName(steps, custom = new Map()) {
  let current = '';
  for (const s of steps) current = s.name || custom.get(key(s.fen)) || BOOK[key(s.fen)] || current;
  return current;
}

// Names you typed in active packages; these override the built-in ones
export async function packageNames(Chess, db) {
  const names = new Map();
  for (const p of (await getPackages(db)).filter(p => p.isActive))
    for (const pgn of p.lines)
      for (const line of parseLines(Chess, pgn))
        for (const m of line) if (m.name) names.set(key(m.fen), m.name);
  return names;
}

// Is this position in the opening book or in your active packages?
export const isBook = (fen, custom) => !!(BOOK[key(fen)] || custom.has(key(fen)));
