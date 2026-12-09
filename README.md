# Schaakcoach

**Speel online:** https://jochemjanssens.github.io/schaakcoach/

Een website om te leren schaken. Je speelt tegen de computer en na **elke zet** beoordeelt de coach je zet en legt uit waarom die goed of fout was.

## Starten

Open `index.html` in je browser (dubbelklikken werkt). Er is geen installatie of internetverbinding nodig.

Liever via een lokale server:

```bash
python3 -m http.server 8765
```

en ga naar http://localhost:8765.

## Wat zit erin

- **Feedback per zet**: Beste zet, Uitstekend, Goed, Onnauwkeurig, Fout, Blunder, Gemiste kans of Enige zet, met uitleg:
  - welk stuk je liet hangen en hoe de tegenstander het slaat
  - gemiste kansen: onbeschermde stukken, vorken, mat
  - wat de beste zet was (groene pijl) en de dreiging van de tegenstander (rode pijl)
  - openingstips: centrum, ontwikkelen, rokeren, niet te vroeg met de dame
- **Opnieuw proberen** na een fout, met een tip in de goede richting
- **Wedstrijdpartij** (Feedback: na de partij): geen uitleg, pijlen, evaluatiebalk, hints of terugnemen tijdens het spelen. Na afloop volgt een nabespreking met de belangrijkste momenten, die je zet voor zet op het bord kunt bekijken
- **Roadmap** met 9 tegenstanders die steeds sterker worden, verdeeld over drie rangen, elk met een eigen leerdoel. Versla er een om de volgende vrij te spelen. Met coach haal je tot twee sterren; ★★★ alleen in een wedstrijdpartij met minstens 85% nauwkeurigheid
- **Puzzels** om tactiek te oefenen: mat in 1/2/3, vork, penning, spies, aftrekaanval, hangend stuk, promotie en materiaal winnen. Filter op thema en moeilijkheid, met hint, oplossing en een reeks zonder fouten
- **Hint** in twee stappen: eerst welk stuk, daarna de zet
- 4 niveaus voor de tegenstander, spelen met wit of zwart, evaluatiebalk, zet terugnemen
- Samenvatting met je nauwkeurigheid aan het einde van de partij
- De partij wordt automatisch bewaard in je browser (localStorage): sluit je de pagina, dan ga je de volgende keer verder waar je was, inclusief alle feedback. **Nieuwe partij** begint opnieuw.

## Code

| Bestand | Inhoud |
|---|---|
| `js/chess.js` | Schaakregels en zetgeneratie (getest met perft) |
| `js/engine.js` | Engine: evaluatie en alfa-bèta zoeken |
| `js/coach.js` | Beoordeling van zetten en uitleg in het Nederlands |
| `js/roadmap.js` | Tegenstanders van de roadmap, sterren en voortgang |
| `js/puzzles.js` | Puzzelset (gegenereerd) |
| `js/app.js` | Bord, invoer, spelverloop en puzzels |
| `tools/make-puzzles.js` | Genereert puzzels uit partijen tussen de computertegenstanders |
| `tools/check-puzzles.js` | Controleert de puzzelset met diepere rekenkracht |

## Puzzels opnieuw genereren

```bash
for i in 1 2 3 4; do node tools/make-puzzles.js 240 raw$i.json & done; wait
node tools/make-puzzles.js --merge raw*.json
node tools/check-puzzles.js
```

Een eigen stelling laden kan in de console: `schaakcoach.loadFen('<FEN>')`.
