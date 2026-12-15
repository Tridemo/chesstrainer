// Stockfish game review (runs in the browser): labels, accuracy and coach notes for both sides.
import { REVIEW } from './config.js?v=10';
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const LABELS = { Brilliant: ['!!', '#14b8c4'], Great: ['!', '#3b82f6'], Best: ['★', '#2f9e44'],
  Excellent: ['✓', '#69b85a'], Good: ['✓', '#8fc77e'], Book: ['📖', '#a98865'], Inaccuracy: ['?!', '#e8c51c'],
  Mistake: ['?', '#f28c28'], Blunder: ['??', '#e5484d'] };
export const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
const accuracy = drop => Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
const parse = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

let engine, queue = Promise.resolve();
// Returns [{cp, mate, pv}] from the side to move, best line first. Searches run one at a time
export function analyse(fen, depth) {
  const job = () => new Promise((resolve, reject) => {
    engine ??= new Worker('stockfish-19-lite-single.js');
    const lines = [];
    engine.onerror = () => { engine = null; reject(new Error('Stockfish failed to load')); };
    engine.onmessage = e => {
      const s = String(e.data);
      const m = s.match(/multipv (\d+) score (cp|mate) (-?\d+)(?! \w*bound).* pv (.+)/);
      if (m) {
        const mate = m[2] === 'mate' ? +m[3] : null;
        lines[m[1] - 1] = { mate, cp: mate === null ? +m[3] : (mate > 0 ? 10000 : -10000), pv: m[4].split(' ') };
      }
      if (s.startsWith('bestmove')) resolve(lines);
    };
    for (const c of ['setoption name MultiPV value 2', 'position fen ' + fen, 'go depth ' + depth]) engine.postMessage(c);
  });
  return (queue = queue.then(job, job));
}

// The tactic a move creates against `victim`, or '' (c is the board after move r)
function tactic(c, r, victim) {
  const us = victim === 'w' ? 'b' : 'w';
  if (r.captured && r.captured !== 'p' && !c.attackers(r.to, victim).length)
    return `wins the undefended ${NAME[r.captured]} on ${r.to}`;
  const targets = c.board().flat().filter(p => p && p.color === victim && p.type !== 'p' &&
    c.attackers(p.square, us).includes(r.to) && (VAL[p.type] > VAL[r.piece] || !c.attackers(p.square, victim).length));
  if (targets.length >= 2) return `forks the ${targets.map(p => NAME[p.type]).join(' and ')} from ${r.to}`;
  const rays = { b: [[1,1],[1,-1],[-1,1],[-1,-1]], r: [[1,0],[-1,0],[0,1],[0,-1]] };
  rays.q = [...rays.b, ...rays.r];
  for (const [df, dr] of rays[r.piece] ?? []) {
    let f = r.to.charCodeAt(0) - 97, k = +r.to[1] - 1;
    const hit = [];
    while (hit.length < 2 && (f += df) >= 0 && f < 8 && (k += dr) >= 0 && k < 8) {
      const p = c.get('abcdefgh'[f] + (k + 1));
      if (p) hit.push(p);
    }
    if (hit.length < 2 || hit.some(p => p.color !== victim)) continue;
    const [a, b] = hit;
    if (VAL[a.type] > VAL[b.type] && VAL[b.type] > 1) return `skewers the ${NAME[a.type]} and ${NAME[b.type]}`;
    if (VAL[b.type] > VAL[a.type] && VAL[b.type] >= 5 && a.type !== 'p') return `puts the ${NAME[a.type]} in a pin`;
  }
  return '';
}

// Plain-English note for one move
function coach(Chess, m, label, best, reply) {
  if (label === 'Book') return 'A known opening move from theory or your repertoire.';
  const c = new Chess(m.before), top = c.move(parse(best.pv[0]));
  if (['Inaccuracy', 'Mistake', 'Blunder'].includes(label)) {
    const parts = [];
    if (best.mate > 0) parts.push(`You missed mate in ${best.mate}.`);
    else { const missed = tactic(c, top, m.color === 'w' ? 'b' : 'w'); if (missed) parts.push(`You missed a move that ${missed}.`); }
    if (reply.mate > 0) parts.push(`This allows mate in ${reply.mate}.`);
    else if (reply.pv.length) {
      const d = new Chess(m.after), r = d.move(parse(reply.pv[0])), t = tactic(d, r, m.color);
      parts.push(t ? `This allows ${r.san}, which ${t}.` : `The reply ${r.san} leaves you worse off.`);
    }
    return `${parts.join(' ')} ${top.san} was better.`;
  }
  const why = m.san.includes('#') ? 'delivering checkmate' : m.san.startsWith('O-O') ? 'getting the king to safety'
    : m.captured ? `capturing a ${NAME[m.captured]}` : m.san.includes('+') ? 'giving check'
    : 'nb'.includes(m.piece) && '18'.includes(m.from[1]) ? 'developing a piece'
    : /^[de][45]$/.test(m.to) ? 'controlling the center' : 'keeping your position solid';
  const lead = { Brilliant: 'A brilliant sacrifice', Great: 'The only strong move', Best: 'Best move' }[label];
  return lead ? `${lead}, ${why}.` : `${label} move, ${why}. ${top.san} was the engine's first choice.`;
}

// Does this move offer a piece for less than it is worth?
export function isSacrifice(Chess, m) {
  const after = new Chess(m.after), takers = after.attackers(m.to, m.color === 'w' ? 'b' : 'w');
  return 'nbrq'.includes(m.piece) && (VAL[m.captured] ?? 0) < VAL[m.piece] && takers.length > 0 &&
    (!after.attackers(m.to, m.color).length || takers.some(s => VAL[after.get(s).type] < VAL[m.piece]));
}

export async function review(Chess, pgn, run, onProgress = () => {}, isBook = () => false) {
  const game = new Chess();
  game.loadPgn(pgn);
  const history = game.history({ verbose: true }), cache = new Map();
  const evaluate = async (fen, depth) => {
    const c = new Chess(fen);
    if (c.isCheckmate()) return [{ cp: -10000, mate: 0, pv: [] }];
    if (c.isDraw()) return [{ cp: 0, mate: null, pv: [] }];
    if (!cache.has(depth + fen)) cache.set(depth + fen, await run(fen, depth));
    return cache.get(depth + fen);
  };
  const moves = [];
  for (const [i, m] of history.entries()) {
    onProgress(i + 1, history.length);
    let [best, second] = await evaluate(m.before, REVIEW.depth), [reply] = await evaluate(m.after, REVIEW.depth);
    let drop = Math.max(0, winPct(best.cp) - (100 - winPct(reply.cp)));
    if (drop >= REVIEW.inaccuracy) { // look deeper before flagging
      [best, second] = await evaluate(m.before, REVIEW.deepDepth); [reply] = await evaluate(m.after, REVIEW.deepDepth);
      drop = Math.max(0, winPct(best.cp) - (100 - winPct(reply.cp)));
    }
    const isBest = best.pv[0] === m.from + m.to + (m.promotion ?? ''), mate = m.san.includes('#');
    if (isBest || mate) drop = 0;
    const sacrifice = isSacrifice(Chess, m);
    const label = drop >= REVIEW.blunder ? 'Blunder' : drop >= REVIEW.mistake ? 'Mistake'
      : isBook(m.after) ? 'Book' : drop >= REVIEW.inaccuracy ? 'Inaccuracy'
      : sacrifice && drop < 2 && 100 - winPct(reply.cp) >= 50 && winPct(best.cp) < 97 ? 'Brilliant'
      : isBest ? (second && winPct(best.cp) - winPct(second.cp) >= 10 ? 'Great' : 'Best')
      : drop < 2 ? 'Excellent' : 'Good';
    // Score after the move, always from White's side
    const cp = m.color === 'w' ? -reply.cp : reply.cp;
    moves.push({ color: m.color, number: +m.before.split(' ')[5], san: m.san, fen: m.before, after: m.after,
      from: m.from, to: m.to, best: best.pv[0] ? parse(best.pv[0]) : null, label, drop, cp,
      mate: reply.mate, text: coach(Chess, m, label, best, reply) });
  }
  const score = color => {
    const a = moves.filter(m => m.color === color).map(m => accuracy(m.drop));
    if (!a.length) return 0;
    const mean = a.reduce((x, y) => x + y, 0) / a.length, harmonic = a.length / a.reduce((x, y) => x + 1 / Math.max(y, 1), 0);
    return Math.round((mean + harmonic) / 2);
  };
  return { v: 2, accuracy: { w: score('w'), b: score('b') }, moves, updated: new Date().toISOString() };
}
