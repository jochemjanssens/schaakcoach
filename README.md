# Schaakcoach

**Speel online:** https://jochemjanssens.github.io/schaakcoach/

Een website om te leren schaken. Je speelt tegen de computer en na **elke zet** beoordeelt de coach je zet en legt uit waarom die goed of fout was.

## Starten

`index.html` is de startpagina, `app.html` de app zelf. Dubbelklikken werkt, maar dan rekent de computer in de pagina zelf (geen Web Worker) en werkt offline gebruik niet. Beter via een lokale server:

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
- **Roadmap** met 18 tegenstanders van ongeveer 250 tot 2100 rating (een ruwe schatting, vergelijkbaar met online ratings), verdeeld over vier rangen, elk met een eigen leerdoel. Versla er een om de volgende vrij te spelen. Met coach haal je tot twee sterren; ★★★ alleen in een wedstrijdpartij met minstens 85% nauwkeurigheid
- **Puzzels** om tactiek te oefenen: mat in 1/2/3, vork, penning, spies, aftrekaanval, hangend stuk, promotie en materiaal winnen. Filter op thema en moeilijkheid, met hint, oplossing en een reeks zonder fouten
- **Hint** in twee stappen: eerst welk stuk, daarna de zet
- 4 niveaus voor de tegenstander, spelen met wit of zwart, evaluatiebalk, zet terugnemen
- Samenvatting met je nauwkeurigheid aan het einde van de partij
- **Statistiek**: nauwkeurigheid per partij, welke soort fouten je het vaakst maakt (met een knop naar de passende puzzels), puzzels per thema en je recente partijen
- **Vloeiend**: alle rekenwerk van engine en coach draait in een Web Worker, zodat de pagina niet bevriest terwijl de computer nadenkt
- **Notatie oefenen**: velden zoeken en noemen, opgeschreven zetten spelen en zetten opschrijven (rondes van 10, met record en spiekbriefje)
- **Voortgang delen tussen apparaten**: log in met je e-mailadres (code per mail, geen wachtwoord) en je sterren, puzzels, statistiek en lopende partij staan op je gsm en laptop. Voortgang wordt samengevoegd, niet overschreven
- **Installeerbaar en offline** (PWA): zet Schaakcoach als app op je telefoon of computer; na het eerste bezoek werkt hij ook zonder internet
- De partij wordt automatisch bewaard in je browser (localStorage): sluit je de pagina, dan ga je de volgende keer verder waar je was, inclusief alle feedback. **Nieuwe partij** begint opnieuw.

## Code

| Bestand | Inhoud |
|---|---|
| `js/chess.js` | Schaakregels en zetgeneratie (getest met perft) |
| `js/engine.js` | Engine: evaluatie en alfa-bèta zoeken |
| `js/coach.js` | Beoordeling van zetten en uitleg in het Nederlands |
| `js/roadmap.js` | Tegenstanders van de roadmap, sterren en voortgang |
| `js/puzzles.js` | Puzzelset (gegenereerd) |
| `js/brain.js` | Web Worker voor engine en coach (valt terug op de pagina zelf als een worker niet kan) |
| `js/app.js` | Bord, invoer, spelverloop, puzzels, nabespreking en statistiek |
| `js/landing.js`, `css/landing.css` | Startpagina |
| `js/notation.js` | Notatie-oefeningen (opgaven maken en de oefenpagina) |
| `js/sync.js`, `js/config.js` | Inloggen en voortgang delen via Supabase (uit zolang config.js leeg is) |
| `supabase/schema.sql` | Databasetabel en toegangsregels voor het delen |
| `sw.js`, `manifest.webmanifest` | Offline gebruik en installeren als app |
| `tests/` | Tests: perft, engine, coach, sterren en puzzels |
| `tools/make-puzzles.js` | Genereert puzzels uit partijen tussen de computertegenstanders |
| `tools/check-puzzles.js` | Controleert de puzzelset met diepere rekenkracht |

## Delen tussen apparaten instellen (Supabase)

Dit kan in een bestaand (gratis) Supabase-project: de app gebruikt een eigen tabel, `schaakcoach_progress`.

1. **SQL Editor**: voer `supabase/schema.sql` uit.
2. **Authentication → URL Configuration → Redirect URLs**: voeg `https://jochemjanssens.github.io/schaakcoach/app.html` toe (plus `http://localhost:8765/app.html` om lokaal te testen). Laat de *Site URL* van je andere app staan.
3. **Authentication → Sign In / Providers**: zorg dat *Email* aanstaat en nieuwe gebruikers zich mogen aanmelden.
4. **Project Settings → API**: kopieer de *Project URL* en de *anon public* key naar `js/config.js`.

Inloggen gaat met een link per mail. Wil je ook een code kunnen intypen (handig in de geïnstalleerde app op je gsm), zet dan `{{ .Token }}` in het e-mailsjabloon *Magic Link*. Dat sjabloon geldt wel voor alle apps in het project.

## Tests

```bash
npm test
```

## Puzzels opnieuw genereren

```bash
for i in 1 2 3 4; do node tools/make-puzzles.js 240 raw$i.json & done; wait
node tools/make-puzzles.js --merge raw*.json
node tools/check-puzzles.js
```

Een eigen stelling laden kan in de console: `schaakcoach.loadFen('<FEN>')`.
