/* ==========================================================================
   sudoku-kern-ui.js – Anzeige des Kampfs im vereinfachten Abenteuer
   Zeigt Boss, HP, Herzen und Gold neben (Smartphone: über) dem Gitter und
   nach dem Kampf die Karte mit dem Ergebnis.
   Reine Anzeige: Die Regeln (js/sudoku-kern.js) haben immer schon fertig
   gerechnet. Zahlen und Balken stehen sofort auf dem neuen Stand;
   Animationen laufen per CSS daneben her und halten nichts auf.
   Aussehen: css/sudoku-kern.css.
   ========================================================================== */

/**
 * @param {HTMLElement} platz – hier hinein kommt der Kampfstreifen
 * @param {{ort: HTMLElement, stand: HTMLElement}} kopf – Kopfzeile auf dem Smartphone
 */
function SudokuKernAnzeige(platz, kopf) {
  const BEDENKZEIT = 350;        // so lange nimmt die Ergebniskarte noch keinen Klick an (ms) – wer schnell
                                 // tippt, soll sie nicht aus Versehen wegklicken
  let bossGezeigt = 0;           // Level, dessen Bild gerade zu sehen ist

  function neu(tag, klasse, text) {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  const wurzel = neu("div", "kern");
  const buehne = neu("div", "kern-buehne");
  const hintergrund = neu("canvas", "kern-hintergrund");
  const boss = neu("canvas", "kern-boss");
  const zahlen = neu("div", "kern-zahlen");             // aufsteigende Schadenszahlen
  hintergrund.setAttribute("aria-hidden", "true");
  boss.setAttribute("aria-hidden", "true");
  zahlen.setAttribute("aria-hidden", "true");
  buehne.append(hintergrund, boss, zahlen);

  const info = neu("div", "kern-info");
  const level = neu("p", "kern-level");
  const name = neu("p", "kern-name");
  const hpLeiste = neu("div", "kern-hp");
  const hpBalken = neu("span", "kern-hp-balken");
  const hpText = neu("span", "kern-hp-text");
  hpLeiste.setAttribute("role", "progressbar");
  hpLeiste.setAttribute("aria-label", "HP des Bosses");
  hpLeiste.setAttribute("aria-valuemin", "0");
  hpLeiste.append(hpBalken, hpText);
  const stand = neu("div", "kern-stand");
  const herzen = neu("span", "kern-herzen");
  herzen.setAttribute("role", "img");
  const gold = neu("span", "kern-gold");
  stand.append(herzen, gold);
  // Für Screenreader: was der letzte Zug bewirkt hat
  const ansage = neu("p", "nur-screenreader");
  ansage.setAttribute("role", "status");
  info.append(level, name, hpLeiste, stand, ansage);
  wurzel.append(buehne, info);
  platz.appendChild(wurzel);

  // Smartphone: Level und Gold stehen in der Kopfzeile
  const kopfLevel = neu("span", "kern-kopf-level");
  const kopfGold = neu("span", "kern-gold");
  kopf.ort.appendChild(kopfLevel);
  kopf.stand.appendChild(kopfGold);

  /** Startet eine CSS-Animation neu (auch wenn sie gerade läuft). */
  function animiere(element, klasse) {
    element.classList.remove(klasse);
    void element.offsetWidth;
    element.classList.add(klasse);
  }

  /** Alles auf den Stand der Regeln bringen. */
  function zeige(kern) {
    const z = kern.zustand;
    const max = kern.maxHp();
    if (bossGezeigt !== z.level) {
      bossGezeigt = z.level;
      const b = SudokuRPG.bossInfo(z.level);
      SudokuSprites.zeichne(boss, b.sprite, b.runde);
      SudokuSprites.zeichneHintergrund(hintergrund, b.welt);
      name.textContent = b.name;
      level.textContent = kopfLevel.textContent = "Level " + z.level;
    }
    wurzel.classList.toggle("ist-besiegt", z.status === "sieg");
    hpBalken.style.transform = "scaleX(" + z.bossHp / max + ")";
    hpText.textContent = z.bossHp + " / " + max + " HP";
    hpLeiste.setAttribute("aria-valuemax", max);
    hpLeiste.setAttribute("aria-valuenow", z.bossHp);
    herzen.textContent = "";
    for (let i = 0; i < kern.maxHerzen(); i++) herzen.appendChild(neu("span", i < z.herzen ? "kern-herz" : "kern-herz ist-leer", i < z.herzen ? "♥" : "♡"));
    herzen.setAttribute("aria-label", z.herzen + " von " + kern.maxHerzen() + " Herzen");
    gold.textContent = kopfGold.textContent = z.gold + " Gold";
  }

  /** Richtige Zahl: Der Boss zuckt, der Schaden steigt auf. */
  function treffer(e) {
    const zahl = neu("span", "kern-schaden" + (e.einheiten.length ? " ist-stark" : ""), "−" + e.schaden);
    zahl.style.left = 30 + Math.random() * 40 + "%";
    zahl.addEventListener("animationend", function () { zahl.remove(); });
    // Bei sehr schnellem Tippen nicht beliebig viele Zahlen stapeln
    while (zahlen.children.length > 5) zahlen.firstChild.remove();
    zahlen.appendChild(zahl);
    animiere(boss, "wird-getroffen");
    ansage.textContent = e.schaden + " Schaden, Boss hat noch " + e.bossHp + " HP";
  }

  /** Falsche Zahl: Das Herz bricht. */
  function fehler(e) {
    animiere(herzen, "hat-verloren");
    ansage.textContent = "Falsch. Noch " + e.herzen + (e.herzen === 1 ? " Herz" : " Herzen");
  }

  /**
   * Ergebniskarte über dem Gitter. Bleibt stehen, bis man sie bestätigt.
   * @param {HTMLElement} rahmen – der Rahmen des Gitters
   * @param {object} kern
   * @param {function} beimWeiter
   */
  function ergebnis(rahmen, kern, beimWeiter) {
    schliesse(rahmen);
    const z = kern.zustand, sieg = z.status === "sieg";
    const b = SudokuRPG.bossInfo(z.level);
    const ebene = neu("div", "kern-ergebnis");
    const karte = neu("div", "kern-karte" + (sieg ? " ist-sieg" : ""));
    karte.setAttribute("role", "dialog");
    karte.setAttribute("aria-labelledby", "kern-ergebnis-titel");
    const titel = neu("h3", "kern-karte-titel", sieg ? "Sieg!" : "Verloren");
    titel.id = "kern-ergebnis-titel";
    karte.append(titel,
      neu("p", "", sieg ? b.name + " ist besiegt." : b.name + " hat noch " + z.bossHp + " HP. Dein Gold bleibt dir."),
      neu("p", "kern-karte-gold", z.gold + " Gold"));
    const knopf = neu("button", "knopf knopf--haupt", sieg ? "Weiter zu Level " + (z.level + 1) : "Level " + z.level + " wiederholen");
    knopf.type = "button";
    const seit = performance.now();
    knopf.addEventListener("click", function () {
      if (performance.now() - seit < BEDENKZEIT) return;
      schliesse(rahmen);
      beimWeiter();
    });
    karte.appendChild(knopf);
    ebene.appendChild(karte);
    rahmen.appendChild(ebene);
    knopf.focus({ preventScroll: true });
  }

  function schliesse(rahmen) {
    const alt = rahmen.querySelector(".kern-ergebnis");
    if (alt) alt.remove();
  }

  return { zeige: zeige, treffer: treffer, fehler: fehler, ergebnis: ergebnis, schliesse: schliesse };
}
