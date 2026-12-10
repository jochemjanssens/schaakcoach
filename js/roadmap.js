/*
 * Roadmap: een reeks tegenstanders die steeds sterker worden.
 * Versla een tegenstander om de volgende te ontgrendelen.
 */
(function (root) {
  'use strict';

  // cfg wordt doorgegeven aan Engine.chooseMove.
  // random: kans op een volledig willekeurige zet (de allerzwakste tegenstanders).
  // depth/margin/temp/blunder: zwakke spelers die bewust fouten maken.
  // maxDepth/timeMs: volledige rekenkracht met een tijdslimiet.
  // variety: kies willekeurig uit zetten die hooguit zoveel centipionnen slechter zijn dan de beste.
  // rating: ruwe schatting van de speelsterkte, vergelijkbaar met online ratings. Geen officiële rating.
  const OPPONENTS = [
    // Rang I: starters
    { id: 'l2-bram', name: 'Bram de Beginner', glyph: '♟', rating: 250,
      about: 'Kent net de regels en zet zijn stukken zomaar ergens neer.',
      goal: 'Leer hoe de stukken lopen en sla wat je gratis kunt pakken.',
      cfg: { random: 0.85, depth: 1, margin: 800, temp: 300, blunder: 0, blunderMargin: 0 } },
    { id: 'l2-piet', name: 'Piet de Pion', glyph: '♟', rating: 400,
      about: 'Speelt bijna willekeurig en laat vaak stukken hangen.',
      goal: 'Kijk bij elke zet: staat er een stuk onbeschermd dat je kunt slaan?',
      cfg: { random: 0.55, depth: 1, margin: 450, temp: 160, blunder: 0.4, blunderMargin: 1000 } },
    { id: 'l2-noor', name: 'Noor', glyph: '♟', rating: 550,
      about: 'Pakt soms een stuk, maar let niet op haar eigen stukken.',
      goal: 'Zet de vijand mat met dame en toren: druk de koning naar de rand.',
      cfg: { random: 0.3, depth: 1, margin: 350, temp: 130, blunder: 0.35, blunderMargin: 900 } },
    { id: 'l2-lotte', name: 'Lotte Loper', glyph: '♝', rating: 700,
      about: 'Ziet soms wat, maar laat nog regelmatig iets vallen.',
      goal: 'Zorg dat je eigen stukken gedekt staan voordat je aanvalt.',
      cfg: { random: 0.12, depth: 1, margin: 260, temp: 100, blunder: 0.25, blunderMargin: 600 } },
    { id: 'l2-sam', name: 'Sam', glyph: '♝', rating: 800,
      about: 'Slaat alles wat los staat, maar kijkt niet verder dan één zet.',
      goal: 'Ontwikkel je paarden en lopers voordat je met de dame op pad gaat.',
      cfg: { random: 0.05, depth: 1, margin: 200, temp: 80, blunder: 0.2, blunderMargin: 500 } },
    // Rang II: beginners
    { id: 'l2-paul', name: 'Paul Paard', glyph: '♞', rating: 900,
      about: 'Kijkt een zet vooruit en pakt alles wat je laat hangen.',
      goal: 'Controleer na elke zet: kan de tegenstander nu iets van mij slaan?',
      cfg: { depth: 2, margin: 160, temp: 60, blunder: 0.16, blunderMargin: 400 } },
    { id: 'l2-fien', name: 'Fien', glyph: '♞', rating: 1000,
      about: 'Valt graag aan, maar vergeet soms haar verdediging.',
      goal: 'Zoek naar vorken: één stuk dat twee dingen tegelijk aanvalt.',
      cfg: { depth: 2, margin: 120, temp: 50, blunder: 0.12, blunderMargin: 350 } },
    { id: 'l2-tessa', name: 'Tessa Toren', glyph: '♜', rating: 1100,
      about: 'Speelt degelijk en maakt duidelijk minder fouten.',
      goal: 'Rokeer op tijd en breng je torens naar open lijnen.',
      cfg: { depth: 2, margin: 80, temp: 35, blunder: 0.08, blunderMargin: 250 } },
    { id: 'l2-joris', name: 'Joris', glyph: '♜', rating: 1200,
      about: 'Geeft zelden zomaar iets weg. Je moet het echt verdienen.',
      goal: 'Gebruik penningen: een stuk dat niet weg kan zonder iets groters bloot te geven.',
      cfg: { depth: 2, margin: 50, temp: 25, blunder: 0.05, blunderMargin: 200 } },
    // Rang III: clubspelers
    { id: 'l2-daan', name: 'Daan Dame', glyph: '♛', rating: 1300,
      about: 'Straft slordige zetten bijna altijd af.',
      goal: 'Vraag je bij elke zet van Daan af: wat dreigt hij?',
      cfg: { maxDepth: 3, timeMs: 300, variety: 60 } },
    { id: 'l2-eva', name: 'Eva', glyph: '♛', rating: 1400,
      about: 'Speelt actief en zoekt meteen naar zwakke plekken.',
      goal: 'Houd je koning veilig: laat de pionnen voor je rokade staan.',
      cfg: { maxDepth: 3, timeMs: 450, variety: 45 } },
    { id: 'l2-kim', name: 'Kim Koning', glyph: '♚', rating: 1500,
      about: 'Rekent een paar zetten vooruit en ziet korte combinaties.',
      goal: 'Bekijk eerst alle schaakjes, dan alle slagzetten, dan alle dreigingen.',
      cfg: { maxDepth: 4, timeMs: 500, variety: 35 } },
    { id: 'l2-bas', name: 'Bas', glyph: '♚', rating: 1600,
      about: 'Positioneel sterk: zet zijn stukken op goede velden en wacht af.',
      goal: 'Zoek je slechtste stuk en maak het actief.',
      cfg: { maxDepth: 4, timeMs: 700, variety: 30 } },
    { id: 'l2-ria', name: 'Clubkampioen Ria', glyph: '♖', rating: 1700,
      about: 'Sterk tactisch en maakt zelden een fout.',
      goal: 'Maak een plan: val zwakke pionnen aan en bezet open lijnen met je torens.',
      cfg: { maxDepth: 5, timeMs: 900, variety: 25 } },
    // Rang IV: meesters
    { id: 'l2-lars', name: 'Lars', glyph: '♖', rating: 1800,
      about: 'Wint vooral in het eindspel. Een pion meer is voor hem genoeg.',
      goal: 'Leer eindspelen: activeer je koning en maak een vrijpion.',
      cfg: { maxDepth: 6, timeMs: 1200, variety: 20 } },
    { id: 'l2-max', name: 'Meester Max', glyph: '♕', rating: 1900,
      about: 'Rekent diep. Elke onnauwkeurigheid wordt gestraft.',
      goal: 'Wissel af naar een gewonnen eindspel: actieve koning en vrijpionnen.',
      cfg: { maxDepth: 7, timeMs: 1600, variety: 18 } },
    { id: 'l2-sofie', name: 'Meester Sofie', glyph: '♕', rating: 2000,
      about: 'Zelden te verrassen en ijzersterk in de verdediging.',
      goal: 'Speel geduldig: kleine voordelen opstapelen tot het genoeg is.',
      cfg: { maxDepth: 9, timeMs: 2200, variety: 14 } },
    { id: 'l2-gijs', name: 'Grootmeester Gijs', glyph: '♔', rating: 2100,
      about: 'De sterkste stand van deze engine.',
      goal: 'Alles wat je geleerd hebt komt samen. Kun jij hem verslaan?',
      cfg: { maxDepth: 12, timeMs: 3000, variety: 10 } },
  ];

  // Rangen in de roadmap: `last` is de index van de laatste tegenstander in die rang.
  const TIERS = [
    { last: 4, name: 'Rang I', sub: 'Starters' },
    { last: 8, name: 'Rang II', sub: 'Beginners' },
    { last: 13, name: 'Rang III', sub: 'Clubspelers' },
    { last: 17, name: 'Rang IV', sub: 'Meesters' },
  ];
  const tierOf = i => Math.max(0, TIERS.findIndex(T => i <= T.last));

  // Nieuwe sleutel en ids (l2-…) sinds de uitgebreide ladder: oude voortgang (9 tegenstanders) vervalt,
  // ook die op andere apparaten of online, want die ids bestaan niet meer.
  const KEY = 'schaakcoach-roadmap2';
  const OLD_KEYS = ['schaakcoach-roadmap'];
  const IDS = new Set(OPPONENTS.map(o => o.id));
  /** Alleen sterren van bestaande tegenstanders. */
  function clean(p) {
    const out = {};
    if (p && typeof p === 'object') for (const [id, v] of Object.entries(p)) if (IDS.has(id) && Number(v) > 0) out[id] = Math.min(3, Number(v));
    return out;
  }

  function load() {
    try {
      OLD_KEYS.forEach(k => localStorage.removeItem(k));
      return clean(JSON.parse(localStorage.getItem(KEY) || '{}'));
    } catch (err) { return {}; }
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

  const Roadmap = { OPPONENTS, TIERS, KEY, tierOf, clean, load, save, starsFor, isUnlocked, currentIndex, recordWin, reset };
  if (typeof module !== 'undefined' && module.exports) module.exports = Roadmap;
  else root.Roadmap = Roadmap;
})(typeof window !== 'undefined' ? window : globalThis);
