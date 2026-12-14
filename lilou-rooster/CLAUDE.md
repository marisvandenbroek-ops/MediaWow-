# Lilou rooster – afspraken voor elke wijziging

## Alles ook in het Engels
De app heeft een taalknop (NL/EN). Elke nieuwe of gewijzigde tekst in de app moet ook in het Engels werken:
- Vaste teksten (knoppen, titels, meldingen, foutmeldingen, dialogen): voeg de vertaling toe aan het `EN`-woordenboek of een `EN_RX`-regel in het i18n-blok van `app.js` (boven `/* ================= Boot */`).
- Tekst die medewerkers of de directie zelf typen (namen, opmerkingen, mededelingen) wordt níet automatisch vertaald: zet `data-noi18n` op het element.
- Inhoud die beheerd wordt (zoals checklists) krijgt een optioneel Engels veld (`name_en`, `label_en`) met terugval op Nederlands.
- Test het nieuwe scherm altijd ook in het Engels (e2e met `localStorage 'lilou-lang' = 'en'`) en controleer dat er geen Nederlandse tekst overblijft.
- Teksten die naar de server gaan (option-waarden, opgeslagen labels) blijven Nederlands; alleen de weergave wordt vertaald.

## Release
- Versie ophogen in `sw.js` (`PREFIX + 'vNNN'`) en `index.html` (`?v=NNN`).
- Database-wijzigingen: nieuw `supabase/updateNN.sql`, ook achteraan `supabase/schema.sql` toevoegen, test in `tests/db/test.sql`.
- Tests: `node tests/e2e.js`, `node tests/i18n.js` en `tests/db/run.sh` moeten slagen voordat er een zip komt.
- Kijkcontrole: maak vóór elke zip een schermfoto van elk gewijzigd scherm, op de telefoon (390 breed) én op de computer (1440 breed), als medewerker én als directie, en bekijk ze zelf. Let op: staat alles op dezelfde lijn, staan icoontjes in het midden, verspringt er niets tussen schermen, staat er niets over elkaar. De tests zien dit niet; zonder deze controle geen zip.
