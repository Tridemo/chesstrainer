/* ============================================================
   CONFIG: the settings you're most likely to want to change
   ============================================================ */
const CONFIG = {
  // Standard starting position (chapters can override this with a [FEN "..."] header)
  startFEN: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',

  // Folders on the Study screen
  defaultCategories: ['Openings', 'Endgames', 'Tactics', 'Other'],

  // Piece images. "cburnett" is Lichess's default set; other folders in the same
  // Lichess repo (e.g. "merida", "staunty") also work if you swap the name below.
  pieceUrl: (color, type) =>
    `https://cdn.jsdelivr.net/gh/lichess-org/lila@master/public/piece/cburnett/${color}${type.toUpperCase()}.svg`,

  gistFile: 'chess-library.json',                       // file name inside your private gist
  explorerUrl: 'https://explorer.lichess.org/lichess',  // Lichess opening explorer

  opponentDelayMs: 400,     // pause before the opponent replies in Practice
  wrongMoveFlashMs: 700,    // how long the red X stays on a wrong move
  syncDelayMs: 1500,        // wait this long after an edit before saving to GitHub

  // Calendar colors: a day with 1 action is level 1; reaching each number below adds a level
  heatThresholds: [2, 4, 7],

  treeNameMaxChars: 26,     // opening names are cut to this length above tree bubbles
};

const PIECE = CONFIG.pieceUrl;
