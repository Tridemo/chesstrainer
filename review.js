// Stockfish game review: accuracy, move labels and rule-based explanations.
import { REVIEW } from './config.js?v=7';
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
const accuracy = drop => Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));

let engine;
function send(cmd) { engine.postMessage(cmd); }
// Returns [{cp, mate, pv}] from the side to move, best line first
export function analyse(fen, depth) {
  engine ??= new Worker('stockfish-19-lite-single.js');
  return new Promise((resolve, reject) => {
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
    send('setoption name MultiPV value 2');
    send('position fen ' + fen);
    send('go depth ' + depth);
  });
}

const parse = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

function sanLine(Chess, fen, pv, n) {
  const c = new Chess(fen), out = [];
  for (const u of pv.slice(0, n)) out.push(c.move(parse(u)).san);
  return out;
}

// What the engine's reply does to you
export function explain(Chess, fenAfter, me, reply) {
  if (!reply?.pv.length) return '';
  if (reply.mate > 0) return `This allows mate in ${reply.mate}.`;
  const c = new Chess(fenAfter), them = me === 'w' ? 'b' : 'w';
  const r = c.move(parse(reply.pv[0]));
  if (r.captured && !c.attackers(r.to, me).length)
    return `${r.san} wins your undefended ${NAME[r.captured]} on ${r.to}.`;
  const targets = c.board().flat().filter(p => p && p.color === me &&
    c.attackers(p.square, them).includes(r.to) &&
    (VAL[p.type] > VAL[r.piece] || !c.attackers(p.square, me).length));
  if (targets.length >= 2)
    return `${r.san} forks your ${targets.map(p => NAME[p.type]).join(' and ')}.`;
  return lineTactic(c, r, me) || `The engine answers with ${r.san}.`;
}

// Pin or skewer by the piece that just moved
export function lineTactic(c, r, me) {
  const dirs = { b: [[1,1],[1,-1],[-1,1],[-1,-1]], r: [[1,0],[-1,0],[0,1],[0,-1]] };
  dirs.q = [...dirs.b, ...dirs.r];
  for (const [df, dr] of dirs[r.piece] ?? []) {
    let f = r.to.charCodeAt(0) - 97, k = +r.to[1] - 1;
    const hit = [];
    while (hit.length < 2 && (f += df) >= 0 && f < 8 && (k += dr) >= 0 && k < 8) {
      const p = c.get('abcdefgh'[f] + (k + 1));
      if (p) hit.push(p);
    }
    if (hit.length < 2 || hit.some(p => p.color !== me)) continue;
    const [a, b] = hit;
    if (VAL[a.type] > VAL[b.type] && VAL[b.type] > 1)
      return `${r.san} skewers your ${NAME[a.type]} and ${NAME[b.type]}.`;
    if (VAL[b.type] > VAL[a.type] && VAL[b.type] >= 5 && a.type !== 'p')
      return `${r.san} puts your ${NAME[a.type]} in a pin against your ${NAME[b.type]}.`;
  }
  return '';
}

export async function review(Chess, pgn, me, run, onProgress = () => {}) {
  const game = new Chess();
  game.loadPgn(pgn);
  const mine = game.history({ verbose: true }).filter(m => m.color === me);
  const moves = [];
  for (const [i, m] of mine.entries()) {
    onProgress(i + 1, mine.length);
    let [best, second] = await run(m.before, REVIEW.depth);
    const after = new Chess(m.after);
    const evalAfter = async depth => after.isCheckmate() ? { cp: 10000, pv: [] }
      : after.isDraw() ? { cp: 0, pv: [] }
      : { ...(await run(m.after, depth))[0] };
    let reply = await evalAfter(REVIEW.depth);
    if (!after.isCheckmate() && !after.isDraw()) reply.cp ??= 0;
    // "after" is scored from the opponent's side, so flip it
    const myAfter = r => after.isCheckmate() ? 100 : 100 - winPct(r.cp);
    let drop = Math.max(0, winPct(best.cp) - myAfter(reply));
    if (drop >= 5) { // look deeper before flagging
      [best, second] = await run(m.before, REVIEW.deepDepth);
      reply = await evalAfter(REVIEW.deepDepth);
      drop = Math.max(0, winPct(best.cp) - myAfter(reply));
    }
    const isBest = best.pv[0] === m.from + m.to + (m.promotion ?? '');
    if (isBest || after.isCheckmate()) drop = 0;
    const label = drop >= REVIEW.blunder ? 'Blunder' : drop >= REVIEW.mistake ? 'Mistake' : drop >= REVIEW.inaccuracy ? 'Inaccuracy'
      : isBest ? (second && winPct(best.cp) - winPct(second.cp) >= 10 ? 'Great' : 'Best') : 'Good';
    let text = '';
    if (drop >= 5) {
      const line = sanLine(Chess, m.before, best.pv, 3);
      text = `${explain(Chess, m.after, me, reply)} ${line[0]} was better (${line.join(' ')}).`;
    }
    moves.push({ number: +m.before.split(' ')[5], san: m.san, fen: m.before, from: m.from, to: m.to,
      best: parse(best.pv[0]), label, drop, text });
  }
  const acc = moves.map(m => accuracy(m.drop));
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length;
  const harmonic = acc.length / acc.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return { accuracy: Math.round((mean + harmonic) / 2), moves };
}
