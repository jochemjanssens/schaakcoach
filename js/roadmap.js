/*
 * Roadmap: een reeks tegenstanders die steeds sterker worden.
 * Versla een tegenstander om de volgende te ontgrendelen.
 */
(function (root) {
  'use strict';

  // cfg wordt doorgegeven aan Engine.chooseMove.
  // depth/margin/temp/blunder: zwakke spelers die bewust fouten maken.
  // maxDepth/timeMs: volledige rekenkracht met een tijdslimiet.
  // variety: kies willekeurig uit zetten die hooguit zoveel centipionnen slechter zijn dan de beste.
  const OPPONENTS = [
    {
      id: 'piet', name: 'Piet de Pion', glyph: '♟',
      about: 'Speelt bijna willekeurig en laat vaak stukken hangen.',
      goal: 'Kijk bij elke zet: staat er een stuk van Piet onbeschermd dat je kunt slaan?',
      cfg: { depth: 1, margin: 450, temp: 160, blunder: 0.4, blunderMargin: 1000 },
    },
    {
      id: 'lotte', name: 'Lotte Loper', glyph: '♝',
      about: 'Ziet soms wat, maar laat nog regelmatig iets vallen.',
      goal: 'Zorg dat je eigen stukken gedekt staan voordat je aanvalt.',
      cfg: { depth: 1, margin: 220, temp: 90, blunder: 0.22, blunderMargin: 550 },
    },
    {
      id: 'paul', name: 'Paul Paard', glyph: '♞',
      about: 'Kijkt een zet vooruit en pakt alles wat je laat hangen.',
      goal: 'Controleer na elke zet: kan de tegenstander nu iets van mij slaan?',
      cfg: { depth: 2, margin: 120, temp: 50, blunder: 0.12, blunderMargin: 350 },
    },
    {
      id: 'tessa', name: 'Tessa Toren', glyph: '♜',
      about: 'Speelt degelijk en maakt duidelijk minder fouten.',
      goal: 'Ontwikkel snel, rokeer op tijd en zoek naar vorken.',
      cfg: { depth: 2, margin: 50, temp: 25, blunder: 0.05, blunderMargin: 200 },
    },
    {
      id: 'daan', name: 'Daan Dame', glyph: '♛',
      about: 'Straft slordige zetten bijna altijd af.',
      goal: 'Vraag je bij elke zet van Daan af: wat dreigt hij?',
      cfg: { maxDepth: 3, timeMs: 300, variety: 45 },
    },
    {
      id: 'kim', name: 'Kim Koning', glyph: '♚',
      about: 'Rekent een paar zetten vooruit en ziet korte combinaties.',
      goal: 'Bekijk eerst alle schaakjes, dan alle slagzetten, dan alle dreigingen.',
      cfg: { maxDepth: 4, timeMs: 500, variety: 35 },
    },
    {
      id: 'ria', name: 'Clubkampioen Ria', glyph: '♖',
      about: 'Sterk tactisch en maakt zelden een fout.',
      goal: 'Maak een plan: val zwakke pionnen aan en bezet open lijnen met je torens.',
      cfg: { maxDepth: 5, timeMs: 900, variety: 25 },
    },
    {
      id: 'max', name: 'Meester Max', glyph: '♕',
      about: 'Rekent diep. Elke onnauwkeurigheid wordt gestraft.',
      goal: 'Wissel af naar een gewonnen eindspel: actieve koning en vrijpionnen.',
      cfg: { maxDepth: 7, timeMs: 1600, variety: 18 },
    },
    {
      id: 'gijs', name: 'Grootmeester Gijs', glyph: '♔',
      about: 'De sterkste stand van deze engine.',
      goal: 'Alles wat je geleerd hebt komt samen. Kun jij hem verslaan?',
      cfg: { maxDepth: 12, timeMs: 3000, variety: 12 },
    },
  ];

  const KEY = 'schaakcoach-roadmap';

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (err) { return {}; }
  }
  function save(p) {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (err) { /* negeren */ }
  }

  /** Sterren voor een gewonnen partij. ★★★ alleen in een wedstrijdpartij (feedback na de partij). */
  function starsFor(accuracy, aidsUsed, blind) {
    if (accuracy >= 85 && !aidsUsed && blind) return 3;
    if (accuracy >= 70) return 2;
    return 1;
  }

  /** Is tegenstander i speelbaar? De eerste altijd, de rest na winst op de vorige. */
  function isUnlocked(progress, i) {
    return i === 0 || (progress[OPPONENTS[i - 1].id] || 0) >= 1;
  }

  /** Index van de eerste nog niet verslagen (en ontgrendelde) tegenstander. */
  function currentIndex(progress) {
    const i = OPPONENTS.findIndex(o => !(progress[o.id] >= 1));
    return i === -1 ? OPPONENTS.length - 1 : i;
  }

  /** Leg een overwinning vast. Geeft { stars, improved, unlockedNext } terug. */
  function recordWin(i, stars) {
    const p = load();
    const id = OPPONENTS[i].id;
    const before = p[id] || 0;
    const wasNextLocked = i + 1 < OPPONENTS.length && !isUnlocked(p, i + 1);
    if (stars > before) p[id] = stars;
    save(p);
    return { stars, improved: stars > before, unlockedNext: wasNextLocked && i + 1 < OPPONENTS.length };
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (err) { /* negeren */ }
  }

  const Roadmap = { OPPONENTS, load, save, starsFor, isUnlocked, currentIndex, recordWin, reset };
  if (typeof module !== 'undefined' && module.exports) module.exports = Roadmap;
  else root.Roadmap = Roadmap;
})(typeof window !== 'undefined' ? window : globalThis);
