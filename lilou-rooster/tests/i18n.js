const fs = require('fs');
const lines = fs.readFileSync(__dirname + '/../app.js', 'utf8').split('\n');
const a = lines.findIndex(l => l.startsWith('const EN = {')), b = lines.findIndex(l => l.startsWith('function trText'));
const tr1 = new Function(lines.slice(a, b).join('\n') + '\nreturn tr1;')();
// Echte meldings- en schermteksten: elk moet in het Engels een vertaling krijgen (namen blijven).
const T = ['Open diensten beschikbaar', '18 open diensten in week 1. Meld je aan!', 'Open dienst beschikbaar', '1 open dienst in het rooster. Meld je aan!', 'Dienst gewijzigd', 'do 10 dec 13:00–23:00',
 'Je bent nog niet ingeklokt', 'Je dienst begon om 01:00. Vergeet niet in te klokken.', 'Nieuwe aanvraag', 'Daan: Niet beschikbaar 05-12', 'Je dienst begint om 11:00', 'di 17 nov 11:00–20:00 · Shiftleader',
 'Je rooster voor week 48 staat klaar', 'Je hebt 1 nieuwe dienst. Tik om je rooster te bekijken.', 'Openingslijsten nog niet af', 'Nog open: Opening bediening (0 van 18), Opening afwas (0 van 7), Temperaturen opening (0 van 4).',
 'Dienst vervallen', 'Sluitingslijsten nog niet af', 'Dienst aangeboden', 'Eva biedt do 3 dec 18:00–00:00 aan. Wil jij hem overnemen?', 'Werktijd doorgegeven', 'Noor geeft werktijden door voor 03-12: 16:57–23:32. Bekijk het bij Klokken.',
 '💪 Weer beter', 'Test is weer beter en kan weer werken.', 'Vergeet niet uit te klokken', 'Je dienst eindigde om 00:00.', 'over 11 uur', '⏱ Overuren aangevraagd: 22:00 – 23:40 (+100 min, telt +90 min)', 'doel 30%', 'Goedgekeurde overuren naar beneden afronden', 'Per half uur (23:40 → 23:30)', 'Niet afronden (op de minuut)', 'doel € 60,00', '100% van gepland tot vandaag', 'Personeelskosten %', 'Uren per functie. Bedragen per functie zie je niet: bij een kleine functie zou je daaruit iemands loon kunnen afleiden.', 'over 1 uur', 'Volgende: vandaag · avonddienst', '📘 Afspraken bijgewerkt', 'Lees de nieuwe afspraken en tik op Gelezen en akkoord.',
 'Aanvraag goedgekeurd', 'Niet beschikbaar 03-01', 'Mehmet is nog niet ingeklokt', 'Dienst begon om 11:00 · Eigenaar. Even bellen?', 'Aanmelding open dienst', 'Noor wil za 19 dec 17:00–22:00 werken', 'Automatisch uitgeklokt',
 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'Testmelding', 'Zie je dit als melding op je telefoon? Dan werken de pushmeldingen op dit toestel.', '🤒 Ziekmelding', 'Test heeft zich ziek gemeld: 16-11 t/m 29-11',
 'Registratie controleren', 'Sanne stond langer dan 16 uur ingeklokt zonder dienst.', 'Werktijd aangepast', 'Je doorgegeven tijd is overgenomen: 02-12 10:55–00:00.', 'Je hebt 4 nieuwe diensten. Tik om je rooster te bekijken.',
 'Dienst toegevoegd', '3 diensten vervallen', 'Er zijn 3 diensten van je uit het rooster gehaald. Tik om je rooster te bekijken.', '🐭 Ongedierte gemeld', 'Verlof intrekken?', 'Test wil vakantie 17-12 t/m 31-12 intrekken', 'Aanvraag afgewezen',
 'Nieuw rooster', '3 nieuwe diensten in je rooster (week 46)', 'Open dienst is van jou', 'Verlof ingetrokken', 'Vakantie 17-12 t/m 31-12 is ingetrokken. De uren staan weer op je saldo.', 'Aanvraag weer in behandeling', 'Vakantie 17-12 t/m 31-12 wordt opnieuw beoordeeld.', 'Nieuwe mededeling op het prikbord',
 '7 dec · nog leeg', 'Maandag', 'Nog niet doorgegeven',
 // controleronde Engels: menu, klokken, uren, kaart-pop-up, foutmeldingen, datums, getallen
 'Mijn account', 'Mijn profiel', 'Uitloggen', 'Geen dienst gepland', 'Je dienst is al voorbij', 'Nieuw op de kaart', 'is nieuw of bijgewerkt. Bekijk het voor je volgende dienst, met de allergenen.',
 'en 2 andere kaarten zijn nieuw of bijgewerkt. Bekijk het voor je volgende dienst, met de allergenen.', 'Bekijk de kaart', 'Wacht op de directie (3)', 'Je eigen uren en die van de directie keurt de directie goed.',
 'Meer exports (5)', 'Gewerkt (goedgekeurd)', 'Nog 2 registraties niet goedgekeurd; die tellen niet mee.', 'Naar Klokken', 'De 25 min overuren vallen weg door de afronding (30 min).',
 'Wil je de dienst van di 8 dec, 17:00 – 23:00 overnemen?', 'Gelukt. De dienst is van jou zodra de leiding het goedkeurt.', 'Gelukt. De dienst staat nu in jouw rooster.',
 'Je bent 2,1 km van de zaak. Klok je toch in? Schrijf erbij waarom; de directie controleert dit.', 'Diensten in het verleden past de directie aan.', 'Je eigen dienst van vandaag past de directie aan.',
 'Deze dienst is al geweest.', 'Je kunt je niet met terugwerkende kracht ziek melden. Neem contact op met de leiding.', 'Je bent al ingeklokt. Ververs de pagina.', 'Dit bestaat al. Ververs de pagina en probeer het opnieuw.',
 'Vul een tijd na 23:00 in, of kies Nee.', 'Gestopt om 23:40 (doorgegeven bij uitklokken)', 'Bij minder dan 3 mensen zie je geen bedrag (dan zou je iemands loon kunnen afleiden)',
 'Medewerkers, contracten en lonen', 'Gewerkte uren en export voor de salarisadministratie', '· ma 21 dec t/m zo 27 dec', 'Dagrapport · zaterdag 5 december', 'vanaf zo 6 dec',
 'Feestdagen in deze periode: 1e Kerstdag (vr 25 dec), Nieuwjaarsdag (vr 1 jan)', '17,5 dagen', '1 pers', '3 pers', 'Bediening ma', 'Lunch Keuken zo', 'Keuken verwijderen', 'Bar: 1 per zoveel gasten',
 'Afvinken: Back door locked', '5 u 30 min · Bediening · 1 aanmelding · Extra drukte verwacht', 'Kies een maat uit de lijst.', 'Bezig…', 'Vrij over', 'Gepland was 17:00 – 23:00',
 'Uren van de directie keurt de directie goed.', 'Ziekmelding (aangevraagd)', 'Je werkt die dag al 17:00–01:00.',
 'Eva van de Berg', 'Daan Jansen', 'Sanne Bakker'];
let bad = 0;
// half vertaald telt als fout: in de uitkomst mogen geen gewone Nederlandse woorden meer staan
const NLW = /\b(je|jij|niet|van|het|een|wordt|zijn|staat|nog|om|bij|uit|naar|voor|met|dienst|diensten|uren|tik|bekijken|werken|aanvraag|ingetrokken|beoordeeld|vergeet|klokken)\b/i;
for (const t of T) { const r = tr1(t); const isName = /^(Eva van de Berg|Daan Jansen|Sanne Bakker)$/.test(t); const ok = isName ? r == null : (r != null && r !== t && !NLW.test(r.replace(/\b(Daan|Eva|Noor|Mehmet|Sanne|Test)\b/g, ''))); if (!ok) bad++; console.log(ok ? 'ok ' : 'XX ', t, '→', r); }
// eigen tekst van medewerkers mag niet half vertaald worden
for (const t of ['Geen ui of knoflook', 'Toch maar een fles', 'Jan wil graag werken', 'Aanvraag ingediend', 'Taart 12 u gebakken', 'Kip met Bediening saus']) {
  const r = tr1(t); if (r != null) { bad++; console.log('XX  eigen tekst vertaald:', t, '→', r); }
}
// Engelse afspraken- en privacypagina lopen gelijk met de Nederlandse (zelfde onderdelen)
for (const f of ['afspraken', 'privacy']) {
  const nl = fs.readFileSync(__dirname + '/../' + f + '.html', 'utf8'), en = fs.readFileSync(__dirname + '/../' + f + '-en.html', 'utf8');
  const shape = h => [(h.match(/\sid="[^"]+"/g) || []).join(','), (h.match(/<h[1-3]\b/g) || []).length, (h.match(/<li\b/g) || []).length].join(' | ');
  if (shape(nl) !== shape(en)) { bad++; console.log('XX  ' + f + '-en.html loopt niet gelijk met ' + f + '.html (onderdelen, kopjes of punten verschillen)'); }
}
console.log('missing', bad); process.exit(bad ? 1 : 0);
