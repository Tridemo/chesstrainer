// Mistake drills, endgame practice and optional LLM polish
import { createEmptyCard, fsrs, Rating } from 'https://cdn.jsdelivr.net/npm/ts-fsrs@4.7.0/+esm';

const ENDGAMES = [
  ['King and queen mate', '4k3/8/8/8/8/8/8/3QK3 w - - 0 1'],
  ['King and rook mate', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'],
  ['King and pawn win', '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1'],
];

// Turn flagged review moves into cards
export async function addMistakes(db, review, me) {
  for (const m of review.moves.filter(m => m.drop >= 10 && m.color === me && m.best)) {
    const id = 't|' + m.fen.split(' ').slice(0, 4).join(' ');
    if (await db.cards.get(id)) continue;
    const tag = ['mate', 'undefended', 'fork', 'pin', 'skewer'].find(t => m.text.includes(t)) ?? 'other';
    const now = new Date().toISOString();
    await db.cards.put({ ...createEmptyCard(), id, fen: m.fen, color: me, best: m.best, tag, due: now, updated: now });
  }
}

export const dueMistakes = async db =>
  (await db.cards.toArray()).filter(c => c.fen && new Date(c.due) <= new Date());

export function initDrills({ Chess, db, drawBoard, addPoint, onChange, stopStudy }) {
  const $ = id => document.getElementById(id);
  const say = t => { $('studyMsg').textContent = t; };
  let run = 0;
  const board = (chess, me, sel, marks, click) => drawBoard($('studyBoard'), chess, me, sel, marks, click);

  // Shared move picking. judge(move) returns false to reject it
  function play(chess, me, judge, marks = () => ({})) {
    const id = run;
    let sel = null, busy = false;
    const draw = () => board(chess, me, sel, marks(), async (sq, hints, promotion) => {
      if (busy || id !== run) return;
      if (!hints.includes(sq)) { sel = chess.get(sq)?.color === me ? sq : null; return draw(); }
      const move = { from: sel, to: sq, promotion };
      sel = null; busy = true;
      try { if (await judge(move) === false) draw(); }
      catch (e) { say(`Drill failed: ${e.message}`); }
      busy = false;
      if (id === run) draw();
    });
    draw();
  }

  async function mistakes() {
    stopStudy(); const id = ++run;
    const [c] = (await dueMistakes(db)).sort((a, b) => a.due.localeCompare(b.due));
    if (!c) return say('No mistake drills due. Review a game to create some.');
    const chess = new Chess(c.fen);
    let misses = 0;
    say(`Find the better move (${c.tag}).`);
    play(chess, c.color, async m => {
      const ok = m.from === c.best.from && m.to === c.best.to && (!c.best.promotion || m.promotion === c.best.promotion);
      if (!ok) { misses++; say('✗ Try again.'); return false; }
      chess.move(m);
      const now = new Date();
      const next = fsrs().next(c, now, misses ? Rating.Again : Rating.Good).card;
      await db.cards.put({ ...c, ...next, due: next.due.toISOString(),
        last_review: next.last_review.toISOString(), updated: now.toISOString() });
      await addPoint('card'); onChange();
      say('✓ Correct, +1 point.');
      setTimeout(() => { if (id === run) mistakes(); }, 1200);
    }, () => misses > 1 ? { [c.best.from]: 'best', [c.best.to]: 'best' } : misses ? { [c.best.from]: 'best' } : {});
  }

  async function table(fen) {
    const res = await fetch('https://tablebase.lichess.ovh/standard?fen=' + encodeURIComponent(fen));
    if (!res.ok) throw new Error(`tablebase ${res.status}`);
    return res.json();
  }

  function endgame() {
    stopStudy(); const id = ++run;
    const [name, fen] = ENDGAMES[$('egPick').value];
    const chess = new Chess(fen);
    say(`${name}: keep the win until checkmate.`);
    play(chess, 'w', async m => {
      const done = chess.move(m);
      const after = await table(chess.fen());
      if (id !== run) return;
      // category is from the side to move, so "loss" means you are still winning
      if (!chess.isCheckmate() && after.category !== 'loss') { chess.undo(); say(`✗ ${done.san} lets the win slip.`); return false; }
      if (chess.isCheckmate()) { await addPoint('card'); onChange(); return say('Checkmate, +1 point.'); }
      const reply = after.moves[0].uci;
      chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      say('✓ Still winning.');
    });
  }

  ENDGAMES.forEach(([n], i) => $('egPick').add(new Option(n, i)));
  return { mistakes, endgame, stop: () => { run++; } };
}

// One request per game to any OpenAI-compatible endpoint (Gemini, Groq, Ollama)
export async function polish(review, { url, model, key }) {
  const flagged = review.moves.filter(m => m.drop >= 5);
  if (!flagged.length) return;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ model, messages: [{ role: 'user', content:
      'Rewrite each chess note in friendly plain English. Add no moves or claims. ' +
      'Reply with only a JSON array of strings in the same order.\n' + JSON.stringify(flagged.map(m => m.text)) }] }),
  });
  if (!res.ok) throw new Error(`coach ${res.status}`);
  const out = JSON.parse((await res.json()).choices[0].message.content.replace(/```json|```/g, ''));
  flagged.forEach((m, i) => { if (typeof out[i] === 'string') m.text = out[i]; });
}
