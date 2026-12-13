// Study mode: opening lines drilled move by move, scheduled with FSRS.
import { createEmptyCard, fsrs, Rating } from 'https://cdn.jsdelivr.net/npm/ts-fsrs@4.7.0/+esm';

import { parseTrees } from './pgn.js';

const SAMPLE = { id: 'sample', name: 'Sample: Vienna Gambit', color: 'w',
  pgn: '1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. Nf3 Be7 6. d4 *' };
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
  const repertoires = async () => {
    const own = (await db.repertoires.toArray()).filter(r => !r.deleted);
    return own.length ? own : [SAMPLE];
  };

  async function allLines() {
    const out = [];
    for (const r of await repertoires())
      for (const moves of parseLines(Chess, r.pgn)) {
        const mine = moves.filter(m => m.before.split(' ')[1] === r.color);
        if (mine.length) out.push({ name: [r.name, moves.findLast(m => m.name)?.name].filter(Boolean).join(': '), color: r.color, moves, mine });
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
    const lines = await allLines(), now = Date.now();
    for (const l of lines) {
      const cards = await db.cards.bulkGet(l.mine.map(m => cardId(l.color, m.before)));
      // new positions count as one day overdue
      l.overdue = Math.max(...cards.map(c => c ? now - new Date(c.due) : 864e5));
    }
    const due = lines.filter(l => l.overdue >= 0);
    queue = (due.length ? due : lines).sort((a, b) => b.overdue - a.overdue);
    graded = new Set();
    next(due.length ? '' : 'Nothing is due, so this is extra practice. ');
    await list();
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

  function draw() {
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

  async function click(sq, hints) {
    if (!line || chess.turn() !== color || step >= line.moves.length) return;
    if (!hints.includes(sq)) {
      sel = chess.get(sq)?.color === color ? sq : null;
      return draw();
    }
    const want = line.moves[step], from = sel;
    sel = null;
    if (from !== want.from || sq !== want.to) {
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

  async function list() {
    const own = (await repertoires()).filter(r => r.id !== 'sample');
    $('reps').replaceChildren(...own.map(r => {
      const b = document.createElement('button');
      b.textContent = `Remove ${r.name} (${r.color === 'w' ? 'White' : 'Black'})`;
      b.onclick = async () => {
        await db.repertoires.update(r.id, { deleted: true, updated: new Date().toISOString() });
        onChange(); start();
      };
      return b;
    }));
  }

  $('import').onclick = async () => {
    const pgn = $('pgn').value.trim();
    try {
      if (!parseLines(Chess, pgn).length) throw new Error('no moves found');
    } catch (e) { say('Could not import: ' + e.message); return; }
    const name = $('repName').value.trim() || pgn.match(/\[Event "([^":]+)/)?.[1] || 'My repertoire';
    await db.repertoires.put({ id: crypto.randomUUID(), name, pgn, color: $('repColor').value,
      updated: new Date().toISOString() });
    $('pgn').value = '';
    onChange(); start();
  };

  return { start, dueCount, stop: () => { run++; line = null; } };
}
