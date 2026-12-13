// Numbers you might want to change
export const POINTS = { game: 5, line: 1, card: 1 };   // heatmap points
export const MIN_PLIES = 20;                           // half-moves before a game counts
export const RATING_GROUPS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500]; // fixed by Lichess
export const REVIEW = {
  depth: 12, deepDepth: 16,                            // Stockfish depth
  inaccuracy: 5, mistake: 10, blunder: 15,             // drop in win percentage
};
