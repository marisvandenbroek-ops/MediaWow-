const fs = require('fs');
const lines = fs.readFileSync(__dirname + '/../app.js', 'utf8').split('\n');
const a = lines.findIndex(l => l.startsWith('const EN = {')), b = lines.findIndex(l => l.startsWith('function trText'));
const tr1 = new Function(lines.slice(a, b).join('\n') + '\nreturn tr1;')();
// Echte meldings- en schermteksten: elk moet in het Engels een vertaling krijgen (namen blijven).
const T = ['Open diensten beschikbaar', '18 open diensten in week 1. Meld je aan!', 'Open dienst beschikbaar', '1 open dienst in het rooster. Meld je aan!', 'Dienst gewijzigd', 'do 10 dec 13:00–23:00',
 'Je bent nog niet ingeklokt', 'Je dienst begon om 01:00. Vergeet niet in te klokken.', 'Nieuwe aanvraag', 'Daan: Niet beschikbaar 05-12', 'Je dienst begint om 11:00', 'di 17 nov 11:00–20:00 · Shiftleader',
 'Je rooster voor week 48 staat klaar', 'Je hebt 1 nieuwe dienst. Tik om je rooster te bekijken.', 'Openingslijsten nog niet af', 'Nog open: Opening bediening (0 van 18), Opening afwas (0 van 7), Temperaturen opening (0 van 4).',
 'Dienst vervallen', 'Sluitingslijsten nog niet af', 'Dienst aangeboden', 'Eva biedt do 3 dec 18:00–00:00 aan. Wil jij hem overnemen?', 'Werktijd doorgegeven', 'Noor geeft werktijden door voor 03-12: 16:57–23:32. Bekijk het bij Klokken.',
 '💪 Weer beter', 'Test is weer beter en kan weer werken.', 'Vergeet niet uit te klokken', 'Je dienst eindigde om 00:00.', '📘 Afspraken bijgewerkt', 'Lees de nieuwe afspraken en tik op Gelezen en akkoord.',
 'Aanvraag goedgekeurd', 'Niet beschikbaar 03-01', 'Mehmet is nog niet ingeklokt', 'Dienst begon om 11:00 · Eigenaar. Even bellen?', 'Aanmelding open dienst', 'Noor wil za 19 dec 17:00–22:00 werken', 'Automatisch uitgeklokt',
 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'Testmelding', 'Zie je dit als melding op je telefoon? Dan werken de pushmeldingen op dit toestel.', '🤒 Ziekmelding', 'Test heeft zich ziek gemeld: 16-11 t/m 29-11',
 'Registratie controleren', 'Sanne stond langer dan 16 uur ingeklokt zonder dienst.', 'Werktijd aangepast', 'Je doorgegeven tijd is overgenomen: 02-12 10:55–00:00.', 'Je hebt 4 nieuwe diensten. Tik om je rooster te bekijken.',
 'Dienst toegevoegd', '3 diensten vervallen', 'Er zijn 3 diensten van je uit het rooster gehaald. Tik om je rooster te bekijken.', '🐭 Ongedierte gemeld', 'Verlof intrekken?', 'Test wil vakantie 17-12 t/m 31-12 intrekken', 'Aanvraag afgewezen',
 'Nieuw rooster', '3 nieuwe diensten in je rooster (week 46)', 'Open dienst is van jou', 'Verlof ingetrokken', 'Vakantie 17-12 t/m 31-12 is ingetrokken. De uren staan weer op je saldo.', 'Aanvraag weer in behandeling', 'Vakantie 17-12 t/m 31-12 wordt opnieuw beoordeeld.', 'Nieuwe mededeling op het prikbord',
 '7 dec · nog leeg', 'Maandag', 'Nog niet doorgegeven', 'Eva van de Berg', 'Daan Jansen', 'Sanne Bakker'];
let bad = 0;
for (const t of T) { const r = tr1(t); const ok = r != null && r !== t || /^[A-Z][a-zë]+ [A-Z]|van de Berg/.test(t); if (!ok) bad++; console.log(ok ? 'ok ' : 'XX ', t, '→', r); }
console.log('missing', bad); process.exit(bad ? 1 : 0);
