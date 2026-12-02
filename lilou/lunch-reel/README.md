# LILOU — Instagram-reel lunch

Reel (1080×1920, 19,6 s) voor de lunch bij LILOU in Ede, die opent op 2 december 2026.
De reel is gemaakt in de huisstijl van LILOU: Vonca, terracotta `#8F2509`, ivoor `#FFFDF8` en bijna-zwart `#17110E`.

## Kant-en-klaar

| Bestand | Gebruik |
|---|---|
| `export/lilou-lunch-reel.mp4` | De reel met muziek, klaar om te uploaden |
| `export/lilou-lunch-reel-zonder-muziek.mp4` | Zonder geluid: voeg in Instagram zelf een trending nummer toe |
| `export/lilou-lunch-reel-cover.jpg` | Cover: de klok op 07:00 met "Vanaf 2 december" |
| `export/lilou-eindkaart.jpg` | Losse eindkaart voor een story of post |

## Opbouw

| Tijd | Scène |
|---|---|
| 0–3,5 s | Het O.-logo als klok: de wijzers draaien van 07:00 naar 12:00 en staan stil op de drop (2,3 s) |
| 3,5–5,7 s | *Lunch at Lilou.* |
| 5,7–9,0 s | Gerechtnamen, elke halve seconde een nieuwe: Paling, Tartare, Kreeft, Coquilles, Ribeye, Madeleine |
| 9,0–11,5 s | *Le 12 O'Clock*, € 32,50 |
| 11,5–13,8 s | Le Menu Déjeuner: 2 · 3 · 4 springen op de tel in beeld, *gangen*, vanaf € 39,50 |
| 13,8–19,6 s | Eindkaart: logo, *Lunch at Lilou. C'est tout.*, gegevens, "Reserveer · link in bio" |

**Audio:** een intro met zestienden op de hi-hat, die als een klok tikken, en een kort snare-fillje. Op 12:00 valt de band in met jaren-70 soul-funk (`audio/funk-70s.mp3`): wah-wah-gitaar, blazers en strijkers.
Andere tracks: `audio/house-groovy.mp3` (groovy Latin house), `audio/house.mp3` (deep house) en `audio/house-gritty.mp3` (ruige house). Je wisselt via `TRACK` in `build_audio.py`. De intro past zich aan het tempo van de track aan.
Alle tracks zijn met Runway gemaakt, met een eigen melodie, en hebben dus geen rechten van bekende artiesten. De mix wordt genormaliseerd op -14 LUFS.

Gerechten, prijzen en tijden komen van https://lilou-ede.nl/lunch/ (stand 24 november 2026).

## Caption

> Vanaf 2 december schuif je bij ons aan voor de lunch. Klassiek Frans, in het Pomphuis.
>
> Probeer Le 12 O'Clock: toast met gerookte paling, steak tartare, cappuccino van knolselderij en salade César. Of laat de keuken je verrassen met het seizoensmenu van 2, 3 of 4 gangen.
>
> Woensdag t/m zondag vanaf 12:00 · Klinkenbergerweg 41, Ede
> Reserveer via de link in bio.
>
> Lunch at Lilou. C'est tout.

## Opnieuw bouwen of aanpassen

Benodigd: Node met Playwright, Python 3 met numpy, en ffmpeg.

```bash
./get-fonts.sh                 # Vonca ophalen (staat niet in de repo: gelicenseerd lettertype)
node render.js stills 2.3 6.3  # losse stills om te controleren
./build.sh                     # beide mp4's in export/
```

- Teksten, kleuren en timing staan in `reel.html`.
  De tijdlijn staat in de `S`-array, het moment van de drop in `STOP`.
- Muziek en mix staan in `build_audio.py`.
  Verschuif je de drop, pas dan ook `DROP` aan.

## Aftel-reel "Morgen open" (1 december 2026)

`reel-morgen.html` → `export/lilou-morgen-open.mp4` (15 s) en `export/lilou-morgen-open-cover.jpg`.
De klok draait naar 12:00 met "Morgen", daarna volgen "Nog één nacht.", "De avonden lopen vol." en "Voor de lunch is er nog plek.", en tot slot de eindkaart "Tot morgen. C'est tout."
De muziek is `audio/house-groovy.mp3` met de beat-intro.
Doel: aandacht voor de lunch, omdat de avonden bij de opening bijna vol zitten.

```bash
REEL=reel-morgen.html FRAMES=frames-morgen node render.js video
```

## Opening-reel "Morgen gaan we open. Lekker lunchen?" (1 december 2026)

`reel-opening.html` → `export/lilou-morgen-lekker-lunchen.mp4` (15,6 s) en een cover.
De reel gebruikt echte foto's van LILOU (fotografie: Annemijn Nagtzaam), geknipt op de beat van `audio/house-groovy.mp3` (123 BPM):
Mark voor de deur, de gevel, een snelle montage van gerechten, keuken en zaal, en de lunchzaal met "Lekker lunchen?". Daarna volgt de eindkaart.
Gemaakt omdat de typografische lunch-reel weinig likes kreeg: echte beelden scoren bij LILOU twee tot drie keer beter.

De foto's staan niet in de repo. Haal ze op met `./get-photos.sh`.
> **Let op: niet gebruiken.** De foto van Mark voor de deur met de armen over elkaar (`mark-gevel`) wil Mark niet gebruikt hebben. Gebruik voor Mark de foto waarop hij op een bank zit met een schort om.


```bash
REEL=reel-opening.html FRAMES=frames-opening node render.js video
```

## "Een lunch bij LILOU, minuut voor minuut" (1 december 2026)

`reel-lunchtijd.html` → `export/lilou-een-lunch-bij-lilou.mp4` (15,2 s) en een cover.
Elke foto krijgt een tijdstip, en bovenin loopt een tijdlijn van 12:00 naar 14:30:
12:00 Mark op de bank, "Morgen gaan de deuren open." · 12:04 "Eerst bubbels." · 12:15 "Iets kleins vooraf." · 12:40 "Dan het echte werk." · 13:10 "Vers van de pas." · 13:45 "Nog eentje dan." · 14:30 "Niemand die op de klok kijkt."
Daarna volgt de eindkaart: "Lunch of diner?" en "Reserveer op lilou-ede.nl". De muziek is `audio/house-groovy.mp3` en de knippen vallen op de tel.

```bash
REEL=reel-lunchtijd.html FRAMES=frames-lunchtijd node render.js video
```

### Versie 2: `reel-wow.html` (dezelfde export-naam)

- **Foto's:** puur, zonder donkere overlay of filter.
- **Tijdkaart:** een compacte terracotta kaart onderin met de tijdlijn. De cijfers rollen door als een vertrekbord, en de regels schuiven per moment.
- **Overgangen:** swipes met bewegingsonscherpte en een punch-zoom op elke tel.
- **Einde:** de kaart schiet weg vlak voor de eindkaart "Lunch of diner?".

```bash
REEL=reel-wow.html FRAMES=frames-wow node render.js video
```

## Opening-reel "knal" (1 december 2026)

`reel-knal.html` → `export/lilou-morgen-open-knal.mp4` (15,2 s), geknipt op `audio/house-groovy.mp3`.
- **Hook:** Mark op de bank, met "Morgen gaan we open." dat het beeld in springt.
- **Drie scènes met uitgeknipte gerechten** die het beeld in knallen, met een witte flits op de knip. Daarachter loopt een lichtkrant van gigantische woorden: BUBBELS op terracotta, LUNCH op ivoor en C'EST TOUT op zwart.
- **Fotoburst op halve tellen**, met een woord per foto: Vers, Bites, Brigade, Wijn, Tartare, Proost, Tafelen en Merci.
- **Eindkaart:** "Lunch of diner?" en "Reserveer op lilou-ede.nl".

De uitsnedes (`foto/cut-*.png`) zijn met Runway gemaakt van de foto's van Annemijn Nagtzaam en staan, net als de andere foto's, niet in de repo.

## Reel "Kan ik een tafel reserveren?" (2 december 2026)

`build_bellen.py` (met `render-bellen-tekst.js`) → `export/lilou-tafel-reserveren.mp4` (15 s).
Gemaakt naar een voorbeeld van Cork & Crust:
- **Beeld:** filmisch breedbeeld in het midden van het kader, met snelle knippen tussen echte LILOU-beelden. Dat zijn clips uit de reels van 30 november en 2 december, plus foto's van Annemijn Nagtzaam.
- **Tekst:** in het midden ondertitels van gasten die bellen om te reserveren.
- **Einde:** "LILOU — c'est tout." en "Reserveren via lilou-ede.nl". De muziek is `audio/house.mp3`.

De bronnen staan in `foto/` en zitten niet in de repo: `clip-keuken.mp4`, `clip-dagen.mov`, `zaal-breed.png`, `zaal-boog.png` en de foto's uit `get-photos.sh`.

### Versie op de audio van het voorbeeld: `build_stemmen.py`

- **Timing:** de knippen en de Nederlandse ondertitels lopen op de stemmen van de audio uit het voorbeeld.
- **Plaatsen:** zet `export/lilou-tafel-reserveren-zonder-geluid.mp4` online en koppel in Instagram de audio via "Audio gebruiken".
- **Niet in de repo:** de controleversie mét die audio (`*VOORBEELD*`), want het is de audio van een ander account.
