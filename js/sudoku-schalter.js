/* ==========================================================================
   sudoku-schalter.js – was im Sudoku-Abenteuer an- und abgeschaltet ist
   Die zentrale Stelle für alle Feature-Flags.

   ALLE Schalter aus (Standard): Es läuft der vereinfachte Kern –
     Zahlen:  js/sudoku-balancing.js     Regeln:  js/sudoku-kern.js
     Anzeige: js/sudoku-kern-ui.js       Tests:   tests/sudoku-kern.test.js

   MINDESTENS EINER an: Es läuft das frühere Abenteuer (js/sudoku-rpg.js,
   js/sudoku-battle-ui.js) mit genau den eingeschalteten Teilen. Es hat
   seinen eigenen Spielstand; der Kern und das frühere Abenteuer stören
   sich nicht. Gelöscht wurde vom früheren Abenteuer nichts.
   ========================================================================== */

const SUDOKU_SCHALTER = {
  wuerfel: false,             // W20 je richtiger Zahl, kritische Treffer, Fehlschläge (aus: jeder Wurf zählt 10)
  paradeKonter: false,        // Verteidigungszüge: Angriff des Bosses, Block, Konter
  bossFaehigkeiten: false,    // Finsternis, Fluch, Siegel, Tick Tick, Verwirrung
  buecher: false,             // Buch-Spin, Buch-Bonus, Buchschlag
  ueberladung: false,         // Schwert ×10 nach einem gelösten Sudoku
  powerupFelder: false,       // Gold, Gift, Glücksrad, Teufelspakt und das Regenbogenfeld
  alteVerbesserungen: false,  // Kartenwahl nach jedem Boss (Klinge, Herz, Reihenbrecher …)
};

/** Läuft der vereinfachte Kern? (ja, solange alle Schalter aus sind) */
function sudokuKernAktiv() {
  return Object.keys(SUDOKU_SCHALTER).every(function (name) { return !SUDOKU_SCHALTER[name]; });
}

if (typeof module !== "undefined") module.exports = { SUDOKU_SCHALTER: SUDOKU_SCHALTER, sudokuKernAktiv: sudokuKernAktiv };
