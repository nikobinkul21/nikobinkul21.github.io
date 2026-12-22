/* ==========================================================================
   sudoku-kern.js – Regeln und Spielstand des vereinfachten Abenteuers
   KEIN Zugriff auf die Seite. Jede Funktion rechnet sofort zu Ende,
   speichert und gibt das Ergebnis zurück; die Anzeige (js/sudoku-ui.js,
   js/sudoku-kern-ui.js) stellt es nur dar. Keine Regel wartet je auf eine
   Animation.

   Regeln (Zahlen: js/sudoku-balancing.js):
     - Richtige Zahl: fester Schaden, dazu Extra-Schaden je vollendeter
       Reihe, Spalte und Block, und Gold. Sie bleibt im Feld stehen – so
       zählt jede Zelle nur einmal.
     - Falsche Zahl: ein Herz weniger. Dieselbe falsche Zahl in derselben
       Zelle kostet nur beim ersten Mal (Schutz vor doppeltem Tippen).
     - Kein Herz mehr: Kampf verloren. Gold bleibt, dasselbe Level beginnt
       neu – mit einem NEUEN Sudoku, damit niemand dieselben Zellen
       mehrfach ausbeutet.
     - Boss bei 0 HP: Sieg. Das geht vor – auch wenn derselbe Zug das
       Sudoku löst. Der nächste Kampf beginnt erst mit weiter().
     - Sudoku gelöst, Boss lebt: neues Sudoku, Boss-HP und Herzen bleiben.

   Spielstand (localStorage "ntb-sudoku-kern"):
   {
     version: 1,
     level, hoechstesLevel      aktuelles und höchstes erreichtes Level (ab 1)
     bossHp, herzen, gold
     status                     "kampf", "sieg" oder "niederlage"
     besiegt, niederlagen       Zähler über alle Kämpfe
     raetsel: null oder { grad, vorgaben, loesung, eingaben, geloest,
                          falsch: { "<Feld>": [falsche Ziffern] } }
   }
   Läuft auch in Node (tests/sudoku-kern.test.js).
   ========================================================================== */

const SudokuKern = (function () {
  const B = typeof SUDOKU_BALANCING !== "undefined" ? SUDOKU_BALANCING : require("./sudoku-balancing.js");
  const Engine = typeof SudokuEngine !== "undefined" ? SudokuEngine : require("./sudoku-engine.js");

  const SCHLUESSEL = "ntb-sudoku-kern";
  const ALTER_SCHLUESSEL = "ntb-sudoku-abenteuer";                   // früheres Abenteuer
  const SICHERUNG_SCHLUESSEL = "ntb-sudoku-abenteuer-sicherung";     // { gesichert, stand }
  const VERSION = 1;

  const ganz = function (n, min, max) { return Number.isInteger(n) && n >= min && n <= max; };

  /** Höchste HP des Bosses in einem Level. */
  function maxHp(level) {
    return Math.round(B.boss.hpStart * Math.pow(1 + B.boss.wachstum, level - 1));
  }

  function neuerZustand() {
    return {
      version: VERSION, level: 1, hoechstesLevel: 1, bossHp: maxHp(1), herzen: B.herzen.start,
      gold: 0, status: "kampf", besiegt: 0, niederlagen: 0, raetsel: null,
    };
  }

  /** Die 27 Einheiten: 9 Reihen, 9 Spalten, 9 Blöcke mit je 9 Feldnummern. */
  const EINHEITEN = (function () {
    const liste = [];
    for (let n = 0; n < 9; n++) {
      const reihe = [], spalte = [], block = [];
      for (let i = 0; i < 81; i++) {
        if (Math.floor(i / 9) === n) reihe.push(i);
        if (i % 9 === n) spalte.push(i);
        if (Engine.blockVon(i) === n) block.push(i);
      }
      liste.push({ art: "zeile", felder: reihe }, { art: "spalte", felder: spalte }, { art: "block", felder: block });
    }
    return liste;
  })();

  const voll = function (r, i) { return r.vorgaben[i] !== 0 || r.eingaben[i] !== 0; };

  /** Einheiten, die mit dem gerade gefüllten Feld vollständig sind: ["zeile", "block"] … */
  function vollendet(r, index) {
    return EINHEITEN.filter(function (e) {
      return e.felder.indexOf(index) >= 0 && e.felder.every(function (i) { return voll(r, i); });
    }).map(function (e) { return e.art; });
  }


  /* ------------------------------------------------------------------------
     PRÜFEN (Laden und Import)
     ------------------------------------------------------------------------ */

  /** Ein gespeichertes Sudoku – oder null, wenn es nicht in sich stimmt. */
  function pruefeRaetsel(roh) {
    if (!roh || typeof roh !== "object" || !Engine.gradMitId(roh.grad)) return null;
    const gitter = function (liste, min) {
      return Array.isArray(liste) && liste.length === 81 && liste.every(function (z) { return ganz(z, min, 9); });
    };
    if (!gitter(roh.vorgaben, 0) || !gitter(roh.loesung, 1) || !gitter(roh.eingaben, 0)) return null;
    // Die Lösung muss in jeder Einheit alle neun Ziffern haben
    if (!EINHEITEN.every(function (e) { return new Set(e.felder.map(function (i) { return roh.loesung[i]; })).size === 9; })) return null;
    for (let i = 0; i < 81; i++) {
      if (roh.vorgaben[i] !== 0 && (roh.vorgaben[i] !== roh.loesung[i] || roh.eingaben[i] !== 0)) return null;
      if (roh.eingaben[i] !== 0 && roh.eingaben[i] !== roh.loesung[i]) return null;
    }
    const r = { grad: roh.grad, vorgaben: roh.vorgaben.slice(), loesung: roh.loesung.slice(), eingaben: roh.eingaben.slice(), geloest: false, falsch: {} };
    r.geloest = r.vorgaben.every(function (v, i) { return voll(r, i); });
    if (roh.falsch && typeof roh.falsch === "object") {
      Object.keys(roh.falsch).forEach(function (i) {
        if (ganz(Number(i), 0, 80) && !voll(r, Number(i)) && Array.isArray(roh.falsch[i])) {
          r.falsch[i] = roh.falsch[i].filter(function (z) { return ganz(z, 1, 9); });
        }
      });
    }
    return r;
  }

  /**
   * Prüft einen Spielstand. Ein beschädigtes Sudoku kostet nicht den
   * Fortschritt – es wird durch ein neues ersetzt.
   * @returns {{ok: true, daten} | {ok: false, fehler}}
   */
  function pruefeDaten(roh) {
    if (!roh || typeof roh !== "object" || roh.version !== VERSION ||
        !ganz(roh.level, 1, 1e4) || !ganz(roh.gold, 0, 1e9)) {
      return { ok: false, fehler: "Kein gültiger Spielstand des Sudoku-Abenteuers." };
    }
    const d = neuerZustand();
    d.level = roh.level;
    d.hoechstesLevel = Math.max(roh.level, ganz(roh.hoechstesLevel, 1, 1e4) ? roh.hoechstesLevel : 1);
    d.gold = roh.gold;
    d.besiegt = ganz(roh.besiegt, 0, 1e6) ? roh.besiegt : 0;
    d.niederlagen = ganz(roh.niederlagen, 0, 1e6) ? roh.niederlagen : 0;
    if (roh.status === "sieg" || roh.status === "niederlage") d.status = roh.status;
    // HP begrenzen statt ablehnen: So übersteht ein Stand geänderte Balancing-Werte
    d.bossHp = d.status === "sieg" ? 0 : ganz(roh.bossHp, 1, 1e9) ? Math.min(roh.bossHp, maxHp(d.level)) : maxHp(d.level);
    d.herzen = d.status === "niederlage" ? 0 : ganz(roh.herzen, 1, 99) ? Math.min(roh.herzen, B.herzen.start) : B.herzen.start;
    d.raetsel = pruefeRaetsel(roh.raetsel);
    return { ok: true, daten: d };
  }

  /**
   * Übernimmt Level und Gold aus dem früheren Abenteuer (geprüfter Stand aus
   * SudokuRPG). Es zählt das weiteste Level: das laufende oder der Rekord.
   */
  function ausAltemStand(alt) {
    const d = neuerZustand();
    if (!alt || typeof alt !== "object") return d;
    const rekord = alt.rekorde && ganz(alt.rekorde.level, 1, 1e6) ? alt.rekorde.level : 1;
    const level = Math.max(ganz(alt.bossNummer, 1, 1e6) ? alt.bossNummer : 1, rekord);
    d.level = Math.min(level, B.uebernahme.levelHoechstens);
    d.hoechstesLevel = d.level;
    d.bossHp = maxHp(d.level);
    d.gold = ganz(alt.muenzen, 0, 1e9) ? Math.min(alt.muenzen, B.uebernahme.goldHoechstens) : 0;
    return d;
  }


  /* ------------------------------------------------------------------------
     SPEICHER
     ------------------------------------------------------------------------ */

  function lies(schluessel) {
    try { return JSON.parse(localStorage.getItem(schluessel)); } catch (fehler) { return null; }
  }

  function schreibe(schluessel, wert) {
    try {
      localStorage.setItem(schluessel, JSON.stringify(wert));
      return true;
    } catch (fehler) {
      return false;                          // voll oder gesperrt – das Spiel läuft trotzdem
    }
  }

  const BROWSER_SPEICHER = {
    laden: function () { return lies(SCHLUESSEL); },
    speichern: function (daten) { schreibe(SCHLUESSEL, daten); },
    alterStand: function () { return lies(ALTER_SCHLUESSEL); },
    sichereAltenStand: function (stand) {
      if (!lies(SICHERUNG_SCHLUESSEL)) schreibe(SICHERUNG_SCHLUESSEL, { gesichert: new Date().toISOString(), stand: stand });
    },
  };

  /** Gespeicherter Stand – beim allerersten Mal aus dem früheren Abenteuer übernommen. */
  function ladeZustand(speicher) {
    const geprueft = pruefeDaten(speicher.laden());
    if (geprueft.ok) return geprueft.daten;
    const alt = speicher.alterStand ? speicher.alterStand() : null;
    if (!alt) return neuerZustand();
    speicher.sichereAltenStand(alt);         // erst sichern, dann umstellen
    const RPG = typeof SudokuRPG !== "undefined" ? SudokuRPG : require("./sudoku-rpg.js");
    const p = RPG.pruefeDaten(alt);          // kennt alle früheren Versionen
    return p.ok ? ausAltemStand(p.daten) : neuerZustand();
  }


  /* ------------------------------------------------------------------------
     EIN ABENTEUER
     ------------------------------------------------------------------------ */

  /**
   * @param {object} [optionen]
   *   speicher – { laden(), speichern(daten), alterStand()?, sichereAltenStand()? }
   *   zufall   – Zahl in [0, 1), nur für das Auslosen der Schwierigkeit
   */
  function erstelle(optionen) {
    const speicher = (optionen && optionen.speicher) || BROWSER_SPEICHER;
    const zufall = (optionen && optionen.zufall) || Math.random;
    const z = ladeZustand(speicher);
    const speichern = function () { speicher.speichern(z); };
    speichern();

    /** Beginnt den Kampf im aktuellen Level von vorn: Boss und Herzen voll, neues Sudoku nötig. */
    function kampfBeginnt() {
      z.status = "kampf";
      z.bossHp = maxHp(z.level);
      z.herzen = B.herzen.start;
      z.raetsel = null;
    }

    function brauchtRaetsel() {
      return z.status === "kampf" && (!z.raetsel || z.raetsel.geloest);
    }

    /** Lost einen Schwierigkeitsgrad nach Gewicht aus. */
    function loseGrad() {
      const gewicht = function (g) { return B.gradGewichte[g.id] || 0; };
      const grade = Engine.SCHWIERIGKEITSGRADE.filter(gewicht);
      let r = zufall() * grade.reduce(function (s, g) { return s + gewicht(g); }, 0);
      return grade.find(function (g) { return (r -= gewicht(g)) < 0; }) || grade[grade.length - 1];
    }

    /** Neues Sudoku einsetzen. @returns {boolean} false, wenn gerade keins gebraucht wird */
    function starteRaetsel(gradId, vorgaben, loesung) {
      if (!brauchtRaetsel()) return false;
      z.raetsel = { grad: gradId, vorgaben: vorgaben.slice(), loesung: loesung.slice(),
        eingaben: new Array(81).fill(0), geloest: false, falsch: {} };
      speichern();
      return true;
    }

    /**
     * Eine Zahl setzen – das Herz des Spiels.
     * @returns {object} art:
     *   "richtig"   – { schaden, einheiten, gold, bossHp, sieg, geloest }
     *   "falsch"    – { herzen, niederlage }
     *   "ignoriert" – nichts passiert: { grund: "kein-kampf" | "gesperrt" | "schon-versucht" }
     */
    function setzeZahl(index, ziffer) {
      const r = z.raetsel;
      if (z.status !== "kampf" || !r || r.geloest) return { art: "ignoriert", grund: "kein-kampf" };
      if (!ganz(index, 0, 80) || !ganz(ziffer, 1, 9) || voll(r, index)) return { art: "ignoriert", grund: "gesperrt" };

      if (ziffer !== r.loesung[index]) {
        const versucht = r.falsch[index] || (r.falsch[index] = []);
        if (versucht.indexOf(ziffer) >= 0) return { art: "ignoriert", grund: "schon-versucht" };
        versucht.push(ziffer);
        z.herzen--;
        if (z.herzen === 0) {
          z.status = "niederlage";
          z.niederlagen++;
        }
        speichern();
        return { art: "falsch", herzen: z.herzen, niederlage: z.status === "niederlage" };
      }

      r.eingaben[index] = ziffer;
      delete r.falsch[index];
      const einheiten = vollendet(r, index);
      const schaden = B.schaden.richtigeZahl + einheiten.length * B.schaden.volleEinheit;
      z.bossHp = Math.max(0, z.bossHp - schaden);
      z.gold += B.gold.proZahl;
      r.geloest = r.vorgaben.every(function (v, i) { return voll(r, i); });
      const sieg = z.bossHp === 0;
      if (sieg) {
        z.status = "sieg";
        z.besiegt++;
        z.hoechstesLevel = Math.max(z.hoechstesLevel, z.level + 1);
      }
      speichern();
      return { art: "richtig", schaden: schaden, einheiten: einheiten, gold: B.gold.proZahl,
        bossHp: z.bossHp, sieg: sieg, geloest: r.geloest };
    }

    /** Nach Sieg: nächstes Level. Nach Niederlage: dasselbe Level. @returns {boolean} */
    function weiter() {
      if (z.status === "kampf") return false;
      if (z.status === "sieg") z.level++;
      kampfBeginnt();
      speichern();
      return true;
    }

    return {
      get zustand() { return z; },           // nur lesen!
      maxHp: function () { return maxHp(z.level); },
      maxHerzen: function () { return B.herzen.start; },
      brauchtRaetsel: brauchtRaetsel,
      loseGrad: loseGrad,
      starteRaetsel: starteRaetsel,
      setzeZahl: setzeZahl,
      weiter: weiter,
    };
  }


  /* ------------------------------------------------------------------------
     SICHERUNG (js/settings.js – Export/Import, alles löschen)
     ------------------------------------------------------------------------ */

  /** Der gespeicherte Stand oder null, wenn der Kern noch nie gespielt wurde. */
  function alsObjekt() {
    const p = pruefeDaten(lies(SCHLUESSEL));
    return p.ok ? p.daten : null;
  }

  /** Stand ersetzen (geprüfte Daten) oder löschen (null). */
  function ersetzen(daten) {
    if (daten) schreibe(SCHLUESSEL, daten);
    else try { localStorage.removeItem(SCHLUESSEL); } catch (fehler) { /* egal */ }
  }

  /** "Alle Fortschritte löschen": auch die Sicherung des früheren Stands. */
  function allesLoeschen() {
    ersetzen(null);
    try { localStorage.removeItem(SICHERUNG_SCHLUESSEL); } catch (fehler) { /* egal */ }
  }

  return {
    maxHp: maxHp,
    pruefeDaten: pruefeDaten,
    ausAltemStand: ausAltemStand,
    erstelle: erstelle,
    alsObjekt: alsObjekt,
    ersetzen: ersetzen,
    allesLoeschen: allesLoeschen,
  };
})();

if (typeof module !== "undefined") module.exports = SudokuKern;
