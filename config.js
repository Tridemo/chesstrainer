// Everything you are likely to edit: points, review strictness and Kasparov’s lines.
// Sections: CONFIG, VOICELINES

/* ==================== CONFIG ==================== */
// Numbers you might want to change
export const POINTS = { game: 5, line: 1, card: 1 };   // heatmap points
export const VOICELINE_MS = 4000;                      // how long Kasparov's line stays on screen
export const MIN_PLIES = 20;                           // half-moves before a game counts
export const RATING_GROUPS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500]; // fixed by Lichess
export const REVIEW = {
  depth: 12, deepDepth: 16,                            // Stockfish depth
  inaccuracy: 5, mistake: 10, blunder: 15,             // drop in win percentage
};

/* ==================== VOICELINES ==================== */
// Kasparov's lines. Edit freely: each trigger takes a list, and one line is picked at random.
// These are made-up bot messages, not quotes from any real person.
export const KASPAROV_VOICELINES = {
  returningPlayer: ['It has been a while. Let’s see what you remember.', 'Welcome back. The board missed you.'],
  openings: { // the key only needs to appear inside the opening's name
    'Italian Game': ['The Italian Game. Rapid development and immediate tension on f7.'],
    'Ruy Lopez': ['The Ruy Lopez. A long-term test of structural understanding.'],
    'Scotch Game': ['The Scotch Game. Opening the center early leaves little room for error.'],
    'Vienna Game': ['The Vienna Game. Flexible, with sharp tactical undertones.'],
    "King's Gambit": ["The King's Gambit. High risk, high reward. Let us calculate."],
    "Queen's Gambit": ["The Queen's Gambit. Classical central control. Solid choice."],
    'London System': ['The London System. Reliable structure, though the initiative is modest.'],
    'Catalan': ['The Catalan. Long-diagonal pressure requires patience to convert.'],
    'English Opening': ['The English Opening. Controlling the center from the flank.'],
    'Réti': ['The Réti Opening. Hypermodern and flexible. Show me your plan.'],
    'French Defense': ['The French Defense. Solid, but watch that light-squared bishop.'],
    'Caro-Kann': ['The Caro-Kann. Sound structure. You intend to make me earn this.'],
    'Sicilian Defense': ['The Sicilian Defense. Asymmetrical and sharp. Precision will decide this.'],
    'Scandinavian': ['The Scandinavian. Early queen activity carries a cost in tempo.'],
    'Pirc': ['The Pirc Defense. Yielding the center now means you must strike later.'],
    "King's Indian Defense": ["The King's Indian. You invite the space advantage—now justify it."],
    'Grünfeld': ['The Grünfeld Defense. Trading central space for dynamic piece pressure.'],
    'Dutch Defense': ['The Dutch Defense. Committing the f-pawn early creates lasting imbalances.'],
  },
  playerBlunder: ['That one will cost you.', 'Are you sure about that?'],
  playerBrilliant: ['Excellent. I did not expect that.', 'A fine sacrifice.'],
  playerCheck: ['Check noted. I have seen worse.', 'My king takes a walk.'],
  gameWin: ['Well played. The point is yours.'],
  gameLoss: ['Good fight. Review it and come back.'],
};
