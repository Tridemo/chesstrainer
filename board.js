/* ============================================================
   BOARD: drawing the board and handling clicks
   ============================================================ */

// Board options `o`: flip, selected, dests (legal targets), hint (squares to highlight),
// last (last move), wrongX (square for the red X), arrow ([from, to])
function boardHTML(game, o) {
  const grid = game.board();
  let html = '';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const rankIdx = o.flip ? 7 - r : r;
      const fileIdx = o.flip ? 7 - c : c;
      const sq = 'abcdefgh'[fileIdx] + (8 - rankIdx);
      const piece = grid[rankIdx][fileIdx];

      const classes = ['sq', (fileIdx + rankIdx) % 2 ? 'dark' : 'light'];
      if (o.hint && o.hint.includes(sq)) classes.push('hint');
      if (o.last && o.last.includes(sq)) classes.push('last');
      if (o.selected === sq) classes.push('selected');

      html += `<div class="${classes.join(' ')}" data-sq="${sq}">`
        + (piece ? `<img alt="" draggable="false" src="${PIECE(piece.color, piece.type)}">` : '')
        + (o.dests && o.dests.includes(sq) ? '<i class="dot"></i>' : '')
        + (o.wrongX === sq ? '<b class="wrong-x">✕</b>' : '')
        + (c === 0 ? `<s class="rank">${8 - rankIdx}</s>` : '')
        + (r === 7 ? `<s class="file">${'abcdefgh'[fileIdx]}</s>` : '')
        + '</div>';
    }
  }
  if (o.arrow) html += arrowSVG(o.arrow, o.flip);
  return html;
}

function arrowSVG([from, to], flip) {
  const center = sq => {
    const file = 'abcdefgh'.indexOf(sq[0]), rankIdx = 8 - sq[1];
    return [(flip ? 7 - file : file) + .5, (flip ? 7 - rankIdx : rankIdx) + .5];
  };
  const [x1, y1] = center(from), [x2, y2] = center(to);
  return `<svg class="arrow" viewBox="0 0 8 8">
    <defs><marker id="arrowhead" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto"><path d="M0,0L4,2L0,4z" fill="#2a9d3f"/></marker></defs>
    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2a9d3f" stroke-width=".18" opacity=".9" marker-end="url(#arrowhead)"/>
  </svg>`;
}

function drawBoard() {
  const el = $('#board');
  if (el) el.innerHTML = boardHTML(G, BS);
}

/* ---------- input: click a piece, then click where it goes ---------- */
document.addEventListener('click', e => {
  const square = e.target.closest && e.target.closest('.sq');
  if (square) onSquareClick(square.dataset.sq);
});

function onSquareClick(sq) {
  const practicing = view === 'practice' && P && !P.busy && !P.done && G.turn() === P.side;
  const studying = view === 'study' && ST;
  if (!practicing && !studying) return;

  // second click on a highlighted target: make the move
  if (BS.selected && BS.dests && BS.dests.includes(sq)) {
    const from = BS.selected;
    BS.selected = BS.dests = null;
    return practicing ? practiceMove(from, sq) : studyMove(from, sq);
  }

  // otherwise select a piece (or clear the selection)
  const piece = G.get(sq);
  if (piece && piece.color === G.turn()) {
    BS.selected = sq;
    BS.dests = G.moves({ square: sq, verbose: true }).map(m => m.to);
  } else {
    BS.selected = BS.dests = null;
  }
  drawBoard();
}

// Study screen: left/right arrow keys step through moves
document.addEventListener('keydown', e => {
  if (view !== 'study' || !ST || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') studyNext();
  if (e.key === 'ArrowLeft') studyPrev();
});
