/* ==========================================================================
   Tests für das Sudoku-Abenteuer (Kern, Übernahme alter Stände, Schalter)
   Start im Projektordner:  node --test tests/*.test.js
   ========================================================================== */
const test = require("node:test");
const assert = require("node:assert/strict");
const Engine = require("../js/sudoku-engine.js");
const B = require("../js/sudoku-balancing.js");
const Kern = require("../js/sudoku-kern.js");
const { SUDOKU_SCHALTER, sudokuKernAktiv } = require("../js/sudoku-schalter.js");
const RPG = require("../js/sudoku-rpg.js");

// Eine feste gültige Lösung: Reihe z, Spalte s
const LOESUNG = Array.from({ length: 81 }, (_, i) => {
  const z = Math.floor(i / 9), s = i % 9;
  return ((z * 3 + Math.floor(z / 3) + s) % 9) + 1;
});
const falsche = (i) => (LOESUNG[i] % 9) + 1;

/** Speicher im Arbeitsspeicher; wie im Browser geht alles durch JSON. */
function speicher(start, alt) {
  const s = {
    text: start ? JSON.stringify(start) : null, sicherung: null,
    laden: () => JSON.parse(s.text), speichern: (d) => { s.text = JSON.stringify(d); },
    alterStand: () => alt || null, sichereAltenStand: (d) => { s.sicherung = JSON.stringify(d); },
  };
  return s;
}

/** Spiel mit einem Sudoku, in dem nur die Felder "leer" noch fehlen. */
function spielMit(leer, vorbereiten) {
  const sp = speicher();
  let k = Kern.erstelle({ speicher: sp });
  k.starteRaetsel("einfach", LOESUNG.map((z, i) => (leer.includes(i) ? 0 : z)), LOESUNG);
  if (vorbereiten) {
    const d = sp.laden();
    vorbereiten(d);
    sp.speichern(d);
    k = Kern.erstelle({ speicher: sp });
  }
  return { k, sp };
}
const ALLE = LOESUNG.map((_, i) => i);

test("richtige Zahl: 10 Schaden, 1 Gold, kein Zufall", () => {
  const { k } = spielMit(ALLE);
  const e = k.setzeZahl(0, LOESUNG[0]);
  assert.deepEqual(e, { art: "richtig", schaden: 10, einheiten: [], gold: 1, bossHp: 590, sieg: false, geloest: false });
  assert.equal(k.zustand.gold, 1);
});

test("volle Reihe, Spalte, Block: je +25", () => {
  // Feld 0 fehlt; seine Reihe/Spalte/Block werden über weitere Lücken gezielt offen gehalten
  const faelle = [[[0, 9, 10], ["zeile"]], [[0, 1, 10], ["spalte"]], [[0, 8, 72], ["block"]],
    [[0, 9], ["zeile"]], [[0, 80], ["zeile", "spalte", "block"]]];
  for (const [leer, erwartet] of faelle) {
    const { k } = spielMit(leer);
    const e = k.setzeZahl(0, LOESUNG[0]);
    assert.deepEqual(e.einheiten.slice().sort(), erwartet.slice().sort(), "Lücken " + leer);
    assert.equal(e.schaden, 10 + 25 * erwartet.length);
  }
});

test("falsche Zahl kostet ein Herz, Zelle bleibt leer, kein Schaden, kein Gold", () => {
  const { k } = spielMit(ALLE);
  assert.deepEqual(k.setzeZahl(5, falsche(5)), { art: "falsch", herzen: 2, niederlage: false });
  assert.equal(k.zustand.raetsel.eingaben[5], 0);
  assert.equal(k.zustand.bossHp, 600);
  assert.equal(k.zustand.gold, 0);
});

test("dieselbe Zelle gibt nur einmal Schaden und Gold", () => {
  const { k } = spielMit(ALLE);
  k.setzeZahl(0, LOESUNG[0]);
  for (let n = 1; n <= 9; n++) assert.equal(k.setzeZahl(0, n).grund, "gesperrt");
  assert.equal(k.zustand.bossHp, 590);
  assert.equal(k.zustand.gold, 1);
  assert.equal(k.zustand.herzen, 3);
});

test("vorgegebene Felder und ungültige Eingaben ändern nichts", () => {
  const { k } = spielMit([0, 80]);
  for (const [i, z] of [[1, 5], [-1, 1], [81, 1], [0, 0], [0, 10], [0, 1.5], [0, "1"]]) {
    assert.equal(k.setzeZahl(i, z).art, "ignoriert");
  }
  assert.equal(k.zustand.herzen, 3);
});

test("drei Fehler: Niederlage – Gold und Level bleiben, neues Sudoku", () => {
  const { k } = spielMit(ALLE, (d) => { d.level = 4; d.hoechstesLevel = 4; d.gold = 77; });
  k.setzeZahl(0, LOESUNG[0]);
  k.setzeZahl(1, falsche(1));
  k.setzeZahl(2, falsche(2));
  assert.deepEqual(k.setzeZahl(3, falsche(3)), { art: "falsch", herzen: 0, niederlage: true });
  assert.equal(k.setzeZahl(4, LOESUNG[4]).grund, "kein-kampf");
  assert.equal(k.brauchtRaetsel(), false, "erst nach weiter()");
  assert.equal(k.weiter(), true);
  assert.equal(k.zustand.level, 4);
  assert.equal(k.zustand.gold, 78);
  assert.equal(k.zustand.herzen, 3);
  assert.equal(k.zustand.bossHp, Kern.maxHp(4));
  assert.equal(k.brauchtRaetsel(), true, "die alten Zellen zählen nicht noch einmal");
});

test("Boss bei 0 HP: Sieg, der nächste Kampf beginnt erst mit weiter()", () => {
  const { k } = spielMit(ALLE, (d) => { d.bossHp = 10; d.herzen = 1; });
  const e = k.setzeZahl(0, LOESUNG[0]);
  assert.equal(e.sieg, true);
  assert.equal(k.zustand.level, 1);
  assert.equal(k.zustand.hoechstesLevel, 2);
  assert.equal(k.setzeZahl(1, falsche(1)).grund, "kein-kampf", "nach dem Sieg zählt nichts mehr");
  assert.equal(k.starteRaetsel("einfach", LOESUNG.map(() => 0), LOESUNG), false);
  k.weiter();
  assert.equal(k.zustand.level, 2);
  assert.equal(k.zustand.bossHp, 648);
  assert.equal(k.zustand.herzen, 3);
  assert.equal(k.weiter(), false, "zweimal weiter überspringt kein Level");
  assert.equal(k.zustand.level, 2);
});

test("überzähliger Schaden: HP werden nie negativ", () => {
  const { k } = spielMit([0, 80], (d) => { d.bossHp = 3; });
  assert.equal(k.setzeZahl(0, LOESUNG[0]).bossHp, 0);
});

test("Sudoku gelöst, Boss lebt: neues Sudoku, Boss-HP und Herzen bleiben", () => {
  const { k } = spielMit([0], (d) => { d.herzen = 2; });
  const e = k.setzeZahl(0, LOESUNG[0]);
  assert.equal(e.geloest, true);
  assert.equal(e.sieg, false);
  assert.equal(e.bossHp, 600 - 85);
  assert.equal(k.brauchtRaetsel(), true);
  assert.equal(k.starteRaetsel("schwer", LOESUNG.map(() => 0), LOESUNG), true);
  assert.equal(k.zustand.bossHp, 515);
  assert.equal(k.zustand.herzen, 2);
  assert.equal(k.starteRaetsel("schwer", LOESUNG.map(() => 0), LOESUNG), false, "ein laufendes Sudoku wird nicht ersetzt");
});

test("letzter Treffer löst zugleich das Sudoku: genau ein Sieg, kein Extra-Sudoku", () => {
  const { k, sp } = spielMit([0], (d) => { d.bossHp = 85; });
  const e = k.setzeZahl(0, LOESUNG[0]);
  assert.equal(e.sieg, true);
  assert.equal(e.geloest, true);
  assert.equal(k.brauchtRaetsel(), false);
  assert.equal(k.zustand.besiegt, 1);
  const neu = Kern.erstelle({ speicher: sp });
  assert.equal(neu.zustand.status, "sieg", "auch nach dem Neuladen");
  neu.weiter();
  assert.equal(neu.zustand.level, 2);
  assert.equal(neu.brauchtRaetsel(), true);
});

test("schnelles Tippen: jede Eingabe zählt sofort, Doppeltipper schaden nicht", () => {
  const { k } = spielMit(ALLE);
  for (let i = 0; i < 9; i++) { k.setzeZahl(i, LOESUNG[i]); k.setzeZahl(i, LOESUNG[i]); }
  assert.equal(k.zustand.gold, 9);
  assert.equal(k.zustand.bossHp, 600 - 9 * 10 - 25);
  k.setzeZahl(20, falsche(20));
  assert.equal(k.setzeZahl(20, falsche(20)).grund, "schon-versucht");
  assert.equal(k.zustand.herzen, 2);
  // eine ANDERE falsche Zahl in derselben Zelle kostet wieder
  const andere = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((z) => z !== LOESUNG[20] && z !== falsche(20));
  assert.equal(k.setzeZahl(20, andere).herzen, 1);
});

test("Neuladen mitten im Kampf: alles geht genau so weiter", () => {
  const { k, sp } = spielMit(ALLE);
  k.setzeZahl(0, LOESUNG[0]);
  k.setzeZahl(1, falsche(1));
  const neu = Kern.erstelle({ speicher: sp });
  assert.deepEqual(neu.zustand, k.zustand);
  assert.equal(neu.setzeZahl(1, falsche(1)).grund, "schon-versucht", "Neuladen hebt den Doppeltipp-Schutz nicht auf");
  assert.equal(neu.setzeZahl(0, LOESUNG[0]).grund, "gesperrt");
  assert.equal(neu.setzeZahl(1, LOESUNG[1]).bossHp, 580);
});

test("Boss-HP: 600 in Level 1, +8 % je Level", () => {
  assert.equal(Kern.maxHp(1), 600);
  assert.equal(Kern.maxHp(2), 648);
  assert.equal(Kern.maxHp(10), Math.round(600 * 1.08 ** 9));
});

test("beschädigte Stände: Fortschritt bleibt, kaputtes Sudoku wird ersetzt", () => {
  const { sp } = spielMit(ALLE, (d) => { d.gold = 50; d.level = 3; });
  const d = sp.laden();
  d.raetsel.eingaben[0] = falsche(0);
  d.bossHp = 1e6;
  const p = Kern.pruefeDaten(d);
  assert.equal(p.ok, true);
  assert.equal(p.daten.raetsel, null);
  assert.equal(p.daten.gold, 50);
  assert.equal(p.daten.bossHp, Kern.maxHp(3), "HP über dem Maximum werden begrenzt");
  for (const kaputt of [null, 5, {}, { version: 99 }, { version: 1, level: 0, gold: 0 }, { version: 1, level: 1, gold: -1 }]) {
    assert.equal(Kern.pruefeDaten(kaputt).ok, false);
  }
});

test("Übernahme: alter Stand wird gesichert, Level und Gold kommen mit", () => {
  const alt = { version: 1, bossNummer: 7, bossHp: 50, fehler: 1, muenzen: 123, rekord: 6, raetsel: null };
  const sp = speicher(null, alt);
  const k = Kern.erstelle({ speicher: sp });
  assert.deepEqual(JSON.parse(sp.sicherung), alt, "Sicherung ist unverändert");
  assert.equal(k.zustand.level, 7);
  assert.equal(k.zustand.gold, 123);
  assert.equal(k.zustand.bossHp, Kern.maxHp(7));
  k.weiter();
  sp.sicherung = null;
  Kern.erstelle({ speicher: sp });
  assert.equal(sp.sicherung, null, "übernommen wird nur einmal");
});

test("Übernahme: der Rekord zählt, wenn er weiter ist; Obergrenzen gelten", () => {
  const d = Kern.ausAltemStand({ bossNummer: 2, muenzen: 99999, rekorde: { level: 33 } });
  assert.equal(d.level, B.uebernahme.levelHoechstens);
  assert.equal(d.gold, B.uebernahme.goldHoechstens);
  assert.equal(Kern.ausAltemStand({ bossNummer: 2, muenzen: 5, rekorde: { level: 9 } }).level, 9);
  assert.equal(Kern.pruefeDaten(d).ok, true);
});

test("Kern hält 300 zufällige Kämpfe mit echten Rätseln durch", async () => {
  const sp = speicher();
  let k = Kern.erstelle({ speicher: sp });
  for (let n = 0; n < 300; n++) {
    let schutz = 0;
    while (k.zustand.status === "kampf") {
      assert.ok(schutz++ < 5000, "Kampf endet nie");
      if (k.brauchtRaetsel()) {
        const g = k.loseGrad(), r = await Engine.erzeugeRaetsel(g.vorgaben);
        assert.equal(k.starteRaetsel(g.id, r.raetsel, r.loesung), true);
      }
      const i = Math.floor(Math.random() * 81);
      k.setzeZahl(i, Math.random() < 0.99 ? k.zustand.raetsel.loesung[i] : 1 + Math.floor(Math.random() * 9));
      const z = k.zustand;
      assert.ok(z.bossHp >= 0 && z.herzen >= 0 && z.herzen <= 3);
      assert.equal(z.bossHp === 0, z.status === "sieg");
      assert.equal(z.herzen === 0, z.status === "niederlage");
    }
    if (n % 10 === 0) k = Kern.erstelle({ speicher: sp });
    k.weiter();
    if (k.zustand.level > 25) { const d = sp.laden(); d.level = 1; d.bossHp = 600; sp.speichern(d); k = Kern.erstelle({ speicher: sp }); }
  }
});


/* ---------- Schalter: Der Kern läuft, solange alle aus sind; das frühere
   Abenteuer spielt mit genau den eingeschalteten Teilen ---------- */

test("Schalter: alle aus = Kern, einer an = früheres Abenteuer", () => {
  assert.equal(sudokuKernAktiv(), true, "so ist es ausgeliefert");
  SUDOKU_SCHALTER.buecher = true;
  assert.equal(sudokuKernAktiv(), false);
  SUDOKU_SCHALTER.buecher = false;
});

for (const an of [...Object.keys(SUDOKU_SCHALTER).map((n) => [n]), Object.keys(SUDOKU_SCHALTER)]) {
  test("früheres Abenteuer mit: " + (an.length > 1 ? "allem" : an[0]), async () => {
    an.forEach((n) => { SUDOKU_SCHALTER[n] = true; });
    try {
      const sp = speicher();
      const spiel = RPG.erstelle({ speicher: sp });
      const gesehen = { wuerfe: new Set(), ereignisse: new Set(), auswahl: new Set(), powerups: 0 };
      ["bossAngriff", "faehigkeit", "ueberladung", "buchschlag"].forEach((n) => spiel.an(n, () => gesehen.ereignisse.add(n)));
      let zuege = 0;
      while (zuege < 1500) {
        if (spiel.durchlaufVorbei()) spiel.neuerDurchlauf();
        if (spiel.brauchtBuchSpin()) spiel.buchSpin();
        const z = spiel.zustand;
        if (z.auswahl) { z.auswahl.forEach((id) => gesehen.auswahl.add(id)); spiel.waehleVerbesserung(z.auswahl[0]); continue; }
        if (spiel.brauchtRaetsel()) {
          const g = spiel.loseGrad(), r = await Engine.erzeugeRaetsel(g.vorgaben);
          spiel.starteRaetsel(g.id, r.raetsel, r.loesung);
          gesehen.powerups += z.raetsel.powerups.length;
        }
        if (z.raetsel.teufel && z.raetsel.teufel.pakt === "offen") spiel.teufelsPakt(true);
        const i = Math.floor(Math.random() * 81);
        const e = spiel.setzeZahl(i, z.raetsel.loesung[i]);
        if (e.art === "richtig") { zuege++; if (e.wurf) gesehen.wuerfe.add(e.wurf); }
      }
      const hat = (n) => an.includes(n);
      assert.equal(gesehen.wuerfe.size > 1, hat("wuerfel"), "Würfel");
      assert.equal(gesehen.ereignisse.has("bossAngriff"), hat("paradeKonter"), "Parade/Konter");
      assert.equal(gesehen.ereignisse.has("faehigkeit"), hat("bossFaehigkeiten"), "Boss-Fähigkeiten");
      assert.equal(gesehen.ereignisse.has("ueberladung"), hat("ueberladung"), "Überladung");
      assert.equal(gesehen.powerups > 0, hat("powerupFelder"), "Power-up-Felder");
      assert.equal(Object.keys(spiel.zustand.buecher).length > 0, hat("buecher"), "Bücher");
      assert.equal(RPG.KONFIG.verbesserungen.some((v) => gesehen.auswahl.has(v.id)), hat("alteVerbesserungen"), "alte Verbesserungen");
    } finally {
      an.forEach((n) => { SUDOKU_SCHALTER[n] = false; });
    }
  });
}
