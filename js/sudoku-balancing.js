/* ==========================================================================
   sudoku-balancing.js – alle Zahlen des vereinfachten Sudoku-Abenteuers
   Wer am Schwierigkeitsgefühl drehen will, ändert nur diese Datei.
   Die Regeln dazu stehen in js/sudoku-kern.js.
   ========================================================================== */

const SUDOKU_BALANCING = {
  // Schaden: fest, ohne Zufall
  schaden: {
    richtigeZahl: 10,         // Grundschaden jeder richtigen Zahl
    volleEinheit: 25,         // zusätzlich je dadurch vollendeter Reihe, Spalte, Block
  },

  // Herzen des Helden: jede falsche Zahl kostet eins
  herzen: { start: 3 },

  // Boss-HP: Level 1 = start, jedes weitere Level × (1 + wachstum), gerundet
  boss: { hpStart: 600, wachstum: 0.08 },

  gold: { proZahl: 1 },

  // Wie oft welcher Schwierigkeitsgrad ausgelost wird (ids aus js/sudoku-engine.js)
  gradGewichte: { einfach: 1, mittel: 1, schwer: 1, special: 1 },

  // Übernahme aus dem früheren Abenteuer: höchstens so viel Level und Gold.
  // (Der ganze alte Stand liegt zusätzlich in einer Sicherung.)
  uebernahme: { levelHoechstens: 20, goldHoechstens: 500 },
};

if (typeof module !== "undefined") module.exports = SUDOKU_BALANCING;
