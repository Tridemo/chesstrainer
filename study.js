// Study mode: opening lines drilled move by move, scheduled with FSRS.
import { createEmptyCard, fsrs, Rating } from 'https://cdn.jsdelivr.net/npm/ts-fsrs@4.7.0/+esm';

import { parseTrees } from './pgn.js?v=10';
import { getPackages } from './packages.js?v=10';
import { openingName, packageNames } from './openings.js?v=10';

const posKey = fen => fen.split(' ').slice(0, 4).join(' ');

export function parseLines(Chess, pgn) {
  const lines = [];
  for (const root of parseTrees(Chess, pgn))
    (function walk(n, path) {
      if (!n.kids.length && path.length) lines.push(path);
      for (const k of n.kids) walk(k, [...path, k]);
    })(root, []);
  return lines;
}

export function initStudy({ Chess, db, addPoint, drawBoard, onChange }) {
  const $ = id => document.getElementById(id);
  let queue = [], line, step, misses, sel, chess, color, graded, run = 0;
  const say = t => { $('studyMsg').textContent = t; };
  const cardId = (col, fen) => col + '|' + posKey(fen);
  // Every line from packages that are switched on
  async function allLines() {
    const out = [];
    for (const p of (await getPackages(db)).filter(p => p.isActive))
      for (const pgn of p.lines)
        for (const moves of parseLines(Chess, pgn)) {
          const color = p.color[0];
          const mine = moves.filter(m => m.before.split(' ')[1] === color);
          const name = p.title;
          if (mine.length) out.push({ name, color, moves, mine });
        }
    return out;
  }

  // Positions due now, counting new ones
  async function dueCount() {
    const ids = new Set((await allLines()).flatMap(l => l.mine.map(m => cardId(l.color, m.before))));
    const cards = await db.cards.bulkGet([...ids]);
    return cards.filter(c => !c || new Date(c.due) <= new Date()).length;
  }

  async function start() {
    custom = await packageNames(Chess, db);
    const lines = await allLines(), now = Date.now();
    if (!lines.length) { line = null; $('studyBoard').replaceChildren(); say('No active lines. Turn on a package in the Library.'); return; }
    for (const l of lines) {
      const cards = await db.cards.bulkGet(l.mine.map(m => cardId(l.color, m.before)));
      // new positions count as one day overdue
      l.overdue = Math.max(...cards.map(c => c ? now - new Date(c.due) : 864e5));
    }
    const due = lines.filter(l => l.overdue >= 0);
    queue = (due.length ? due : lines).sort((a, b) => b.overdue - a.overdue);
    graded = new Set();
    next(due.length ? '' : 'Nothing is due, so this is extra practice. ');
  }

  function next(prefix = '') {
    run++;
    line = queue.shift();
    if (!line) { say('Session finished.'); return; }
    step = 0; misses = 0; sel = null; color = line.color;
    chess = new Chess(line.moves[0].before);
    say(`${prefix}${line.name}. Your move.`);
    advance();
  }

  // Play the opponent's moves until it's your turn or the line ends
  async function advance() {
    const id = run;
    draw();
    while (step < line.moves.length && chess.turn() !== color) {
      await new Promise(r => setTimeout(r, 500));
      if (id !== run) return;
      chess.move(line.moves[step++].san);
      draw();
    }
    if (step < line.moves.length) return;
    await addPoint('line');
    onChange();
    say(`Line complete, +1 point. ${queue.length} left.`);
    await new Promise(r => setTimeout(r, 1200));
    if (id === run) next();
  }

  let custom = new Map();

  function draw() {
    $('studyName').textContent = openingName(line.moves.slice(0, step), custom);
    const want = line.moves[step];
    const marks = misses && want ? { [want.from]: 'best', ...(misses > 1 ? { [want.to]: 'best' } : {}) } : {};
    drawBoard($('studyBoard'), chess, color, sel, marks, click);
  }

  async function grade(id, ok) {
    if (graded.has(id)) return;
    graded.add(id);
    const old = await db.cards.get(id);
    const now = new Date();
    const card = fsrs().next(old ?? createEmptyCard(now), now, ok ? Rating.Good : Rating.Again).card;
    await db.cards.put({ ...card, id, due: card.due.toISOString(),
      last_review: card.last_review.toISOString(), updated: now.toISOString() });
  }

  async function click(sq, hints, promotion) {
    if (!line || chess.turn() !== color || step >= line.moves.length) return;
    if (!hints.includes(sq)) {
      sel = chess.get(sq)?.color === color ? sq : null;
      return draw();
    }
    const want = line.moves[step], from = sel;
    sel = null;
    if (from !== want.from || sq !== want.to || (want.promotion && promotion !== want.promotion)) {
      misses++;
      say(misses > 1 ? '✗ Move the highlighted piece to the highlighted square.' : '✗ Try the highlighted piece.');
      draw();
      return grade(cardId(color, want.before), false);
    }
    const ok = !misses;
    chess.move(want.san);
    step++; misses = 0;
    say('✓ ' + want.san);
    advance();
    await grade(cardId(color, want.before), ok);
  }

  return { start, dueCount, stop: () => { run++; line = null; $('studyName').textContent = ''; } };
}
