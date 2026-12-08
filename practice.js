/* ============================================================
   PRACTICE: play a side against the openings you've selected
   ============================================================
   P = { side: 'w'|'b', nodes: tree nodes matching the moves so far (one per chapter),
         wrong: misses on the current move, missed: any miss this line,
         busy: ignore clicks, done: line finished, name: current opening name }  */

function startPractice(side) {
  const chapters = S.chs.filter(c => c.active && c.side === side);
  if (!chapters.length) {
    toast('No active ' + (side === 'w' ? 'White' : 'Black') + ' chapters. Add one under Study.');
    return;
  }
  const fen = chapters[0].root.f;
  G = new Chess(fen);
  P = {
    side,
    nodes: chapters.filter(c => c.root.f === fen).map(c => c.root),
    wrong: 0, missed: false, busy: false, done: false, name: '',
  };
  view = 'practice';
  BS = { flip: side === 'b' };
  render();
  advance();
}

const nextOptions = () => P.nodes.flatMap(n => n.ch);        // every move the selected openings allow here

// After a move is played, keep only the chapters that follow that move
function followMove(san) {
  P.nodes = P.nodes.flatMap(n => n.ch.filter(c => c.san === san));
  P.name = P.nodes.map(n => n.n).find(Boolean) || P.name;
}

// The move we want from you (used for the hint highlight and arrow)
function expectedMove() {
  const wanted = nextOptions()[0];
  return G.moves({ verbose: true }).find(m => m.san === wanted.san);
}

// Called after every move: finish the line, wait for you, or play the opponent's reply
async function advance() {
  P.busy = false;
  if (!nextOptions().length) return finishPractice();
  if (G.turn() === P.side) { render(); return; }

  P.busy = true;
  const san = await chooseOpponentMove(nextOptions());
  const move = G.move(san);
  followMove(san);
  BS = { flip: P.side === 'b', last: [move.from, move.to] };
  P.busy = false;
  render();
  if (!nextOptions().length) finishPractice();
}

// Your move. Right: continue. Wrong: red X, snap back, hint (and an arrow from the 2nd miss).
function practiceMove(from, to) {
  const move = G.move({ from, to, promotion: 'q' });
  if (!move) return render();

  if (nextOptions().some(o => o.san === move.san)) {
    followMove(move.san);
    P.wrong = 0;
    BS = { flip: P.side === 'b', last: [move.from, move.to] };
    P.busy = true;
    render();
    setTimeout(advance, CONFIG.opponentDelayMs);
    return;
  }

  G.undo();
  P.missed = true;
  P.wrong++;
  const expected = expectedMove();
  BS = {
    flip: P.side === 'b',
    wrongX: to,
    hint: [expected.from],
    arrow: P.wrong > 1 ? [expected.from, expected.to] : null,
  };
  P.busy = true;
  render();
  setTimeout(() => { BS.wrongX = null; P.busy = false; render(); }, CONFIG.wrongMoveFlashMs);
}

// Line over: count it for the calendar and the clean-lines streak
function finishPractice() {
  P.done = true;
  const today = todayLog();
  today.p++;
  if (!P.missed) {
    today.ok++;
    S.cs = (S.cs || 0) + 1;
    S.bs = Math.max(S.bs || 0, S.cs);
  } else {
    S.cs = 0;
  }
  save();
  render();
}

/* ---------- picking the opponent's reply, weighted by Lichess popularity ---------- */
async function chooseOpponentMove(options) {
  const unique = options.filter((o, i) => options.findIndex(x => x.san === o.san) === i);
  const weights = await openingWeights(G.fen(), unique);
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < unique.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return unique[i].san;
  }
  return unique[0].san;
}

// How often each move is played on Lichess. Cached in S.stats so it's fetched once per position.
// Without a Lichess token (or if the request fails) every move gets equal weight.
async function openingWeights(fen, options) {
  const key = fen.split(' ').slice(0, 4).join(' ');
  let stats = S.stats[key];

  if (!stats && cfg.lichess) {
    try {
      const url = CONFIG.explorerUrl + '?variant=standard&moves=30&topGames=0&recentGames=0&fen=' + encodeURIComponent(fen);
      const res = await fetch(url, { headers: { Authorization: 'Bearer ' + cfg.lichess } });
      if (res.ok) {
        const data = await res.json();
        stats = {};
        data.moves.forEach(m => stats[m.san] = m.white + m.draws + m.black);
        S.stats[key] = stats;
        save();
      }
    } catch (e) { /* fall back to equal weights */ }
  }
  return options.map(o => ((stats && stats[o.san]) || 0) + 1);
}
