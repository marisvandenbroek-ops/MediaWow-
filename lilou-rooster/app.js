(() => {
'use strict';

const CFG = Object.assign({ appName: 'Rooster', bedrijf: '', posities: [], diensten: [] }, window.ROOSTER_CONFIG || {});
const DEMO = !(CFG.supabaseUrl && CFG.supabaseAnonKey);
const START_HASH = location.hash;   // bevat bij een uitnodigings- of herstellink type=invite / type=recovery
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');

/* ================= Utils ================= */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 6) % 7)); };
const todayIso = () => iso(new Date());
const DAG = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const DAGL = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];
const dayIdx = d => (d.getDay() + 6) % 7;
const fmt = (d, o) => d.toLocaleDateString('nl-NL', o);
const fmtShort = s => fmt(parse(s), { weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = s => fmt(parse(s), { weekday: 'long', day: 'numeric', month: 'long' });
const hm = t => (t ? String(t).slice(0, 5) : t);
const mins = t => { const [h, m] = hm(t).split(':').map(Number); return h * 60 + m; };
const spanMin = s => { let m = mins(s.end_time) - mins(s.start_time); if (m < 0 || (m === 0 && !s.from_entry)) m += 1440; return m; };
// Pauze van een dienst: dezelfde regel als bij het klokken (tot en met 5,5 uur geen, tot en met 10 uur 30 min, daarboven 45 min).
// Een dienst gemaakt uit een registratie (from_entry) of een stuk van een gesplitste dienst (brk_fixed) houdt zijn eigen pauze.
const planBreak = s => (s.from_entry || s.brk_fixed ? Number(s.break_minutes) || 0 : stdBreak(spanMin(s) / 60));
const shiftHours = s => Math.max(0, (spanMin(s) - planBreak(s)) / 60);
const fmtH = h => { const m = Math.round(Math.abs(Number(h) || 0) * 60), H = Math.floor(m / 60), M = m % 60; return (h < 0 && m ? '−' : '') + (M ? (H ? `${H}\u00a0u\u00a0${M}\u00a0min` : `${M}\u00a0min`) : `${H}\u00a0u`); };   // 7,5 → 7 u 30 min (met eenheid; geen 7:30, dat lijkt een tijd)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// De 14 allergenen (EU) en hoe een gerecht op de kaart heet in de allergenenlijst
const ALG = [['gluten', 'Gluten'], ['schaaldieren', 'Schaaldieren'], ['ei', 'Ei'], ['vis', 'Vis'], ['pinda', "Pinda's"], ['soja', 'Soja'], ['melk', 'Melk'], ['noten', 'Noten'], ['selderij', 'Selderij'], ['mosterd', 'Mosterd'], ['sesam', 'Sesam'], ['sulfiet', 'Sulfiet'], ['lupine', 'Lupine'], ['weekdieren', 'Weekdieren']];
const ALGL = Object.fromEntries(ALG);
const algKey = n => String(n || '').toLowerCase().replace(/^(✦\s*|\d+\s+)/, '').replace(/\s+/g, ' ').trim();
const isPriceRow = it => !(it.lines || []).length && /\bgangen$/i.test(it.name || '');
const algNames = codes => (codes || []).map(k => ALGL[k] || k).join(', ');
const ALGWORDS = { gluten: /gluten|tarwe|rogge|gerst|spelt/, schaaldieren: /schaaldier|garnaal|garnalen|kreeft|krab|langoustine/, ei: /\bei\b|eieren/, vis: /\bvis\b|ansjovis/, pinda: /pinda/, soja: /soja/, melk: /melk|lactose|zuivel/, noten: /noten|hazelnoot|amandel|walnoot|pistache|cashew/, selderij: /selderij/, mosterd: /mosterd/, sesam: /sesam/, sulfiet: /sulfiet|zwavel/, lupine: /lupine/, weekdieren: /weekdier|mossel|oester|coquille|inktvis|octopus/ };
const algFromText = t => { const x = String(t || '').toLowerCase(); if (!x || /niet bekend|vraag/.test(x)) return []; return Object.keys(ALGWORDS).filter(k => ALGWORDS[k].test(x)); };
const DEFAULT_CARDS = [['Menukaart', 'Lilou-menukaart-app.pdf'], ['Lunch', 'Lilou-lunch-app.pdf'], ['Wijnkaart', 'Lilou-wijnkaart-app.pdf'], ['Bites', 'Lilou-bites-app.pdf'], ['Kerstmenu', 'Lilou-kerstmenu-app.pdf']]
  .map(([title, f]) => ({ title, file_path: 'static:kaarten/' + f, file_name: f, file_type: 'application/pdf' }));
const DEFAULT_LISTS = [{"name": "Opening bediening", "department": "Bediening", "moment": "opening", "kind": "check", "sort": 10, "items": [{"id": "i1", "label": "Alarm uit, rondje gelopen, geen bijzonderheden", "label_en": "Alarm off, walked a round, nothing unusual"}, {"id": "i2", "label": "Lichten en muziek aan (juiste volume)", "label_en": "Lights and music on (right volume)"}, {"id": "i3", "label": "Zaal op temperatuur, ventilatie aan", "label_en": "Dining room at temperature, ventilation on"}, {"id": "i4", "label": "Entree, ramen en terras toonbaar", "label_en": "Entrance, windows and terrace presentable"}, {"id": "i5", "label": "Vloer schoon, niets onder de tafels", "label_en": "Floor clean, nothing under the tables"}, {"id": "i6", "label": "Tafels ingedekt; bestek en glazen tegen het licht gecontroleerd", "label_en": "Tables set; cutlery and glasses checked against the light"}, {"id": "i7", "label": "Tafels recht en wiebelen niet", "label_en": "Tables straight and not wobbling"}, {"id": "i8", "label": "Tafelindeling klopt met de reserveringen", "label_en": "Table plan matches the reservations"}, {"id": "i9", "label": "Kaarsen, bloemen en decoratie verzorgd", "label_en": "Candles, flowers and decoration taken care of"}, {"id": "i10", "label": "Menukaarten en wijnkaart schoon en actueel", "label_en": "Menus and wine list clean and up to date"}, {"id": "i11", "label": "Servicestations aangevuld (bestek, servetten, borden)", "label_en": "Service stations restocked (cutlery, napkins, plates)"}, {"id": "i12", "label": "Water, karaffen en ijs klaar", "label_en": "Water, carafes and ice ready"}, {"id": "i13", "label": "Allergeenprikkers, bonnen en pennen aanwezig", "label_en": "Allergen picks, order pads and pens available"}, {"id": "i14", "label": "Reserveringslijst doorgenomen, bijzonderheden gemarkeerd", "label_en": "Reservation list reviewed, special notes marked"}, {"id": "i15", "label": "Kassa aan, bonrol vol, pinautomaten getest", "label_en": "Till on, receipt roll full, card terminals tested"}, {"id": "i16", "label": "Kasgeld geteld", "label_en": "Cash float counted"}, {"id": "i17", "label": "Telefoon opneembaar, voicemail afgeluisterd", "label_en": "Phone ready to answer, voicemail checked"}, {"id": "i18", "label": "Toiletten schoon en aangevuld", "label_en": "Toilets clean and restocked"}], "active": true, "name_en": "Opening – floor"}, {"name": "Sluiting bediening", "department": "Bediening", "moment": "sluiting", "kind": "check", "sort": 20, "items": [{"id": "i1", "label": "Laatste gasten weg; toiletten en terras gecontroleerd", "label_en": "Last guests gone; toilets and terrace checked"}, {"id": "i2", "label": "Tafels afgeruimd, afgenomen en ingedekt", "label_en": "Tables cleared, wiped and set"}, {"id": "i3", "label": "Vloer geveegd en gedweild", "label_en": "Floor swept and mopped"}, {"id": "i4", "label": "Kaarsen uit, bloemen water gegeven", "label_en": "Candles out, flowers watered"}, {"id": "i5", "label": "Menukaarten afgenomen en opgeborgen", "label_en": "Menus wiped and put away"}, {"id": "i6", "label": "Servicestations leeg, schoon en aangevuld", "label_en": "Service stations emptied, cleaned and restocked"}, {"id": "i7", "label": "Karaffen en koelers schoon, omgekeerd drogen", "label_en": "Carafes and coolers clean, drying upside down"}, {"id": "i8", "label": "Vuile was in de waszak", "label_en": "Dirty laundry in the laundry bag"}, {"id": "i9", "label": "Alle tafels afgesloten, geen open bonnen", "label_en": "All tables closed in the till, no open bills"}, {"id": "i10", "label": "Dagafsluiting (Z-rapport) gedraaid", "label_en": "End-of-day report (Z report) run"}, {"id": "i11", "label": "Kas geteld, verschil doorgegeven", "label_en": "Cash counted, any difference reported"}, {"id": "i12", "label": "Pinautomaten aan de lader", "label_en": "Card terminals on the charger"}, {"id": "i13", "label": "Toiletten eindschoonmaak en aangevuld", "label_en": "Toilets final clean and restocked"}, {"id": "i14", "label": "Terrasmeubilair opgeborgen", "label_en": "Terrace furniture put away"}, {"id": "i15", "label": "Ramen en deuren op slot, nooduitgangen dicht", "label_en": "Windows and doors locked, emergency exits closed"}, {"id": "i16", "label": "Muziek en lichten uit", "label_en": "Music and lights off"}, {"id": "i17", "label": "Gevonden voorwerpen opgeborgen", "label_en": "Lost and found items stored"}], "active": true, "name_en": "Closing – floor"}, {"name": "Opening keuken", "department": "Keuken", "moment": "opening", "kind": "check", "sort": 30, "items": [{"id": "i1", "label": "Afzuiging aan vóór het aansteken van gas", "label_en": "Extractor on before lighting the gas"}, {"id": "i2", "label": "Apparatuur opgestart en werkt (oven, fornuis, plancha, friteuse, vaatwasser)", "label_en": "Equipment started and working (oven, stove, plancha, fryer, dishwasher)"}, {"id": "i3", "label": "Nooduitgang en blusdeken vrij", "label_en": "Emergency exit and fire blanket clear"}, {"id": "i4", "label": "Houdbaarheid koelingen gecontroleerd, verlopen weg (waste)", "label_en": "Fridge dates checked, expired items thrown out (waste)"}, {"id": "i5", "label": "Prikthermometer schoon en werkt", "label_en": "Probe thermometer clean and working"}, {"id": "i6", "label": "Handenwasplaats: zeep, papier, desinfectie", "label_en": "Hand wash station: soap, paper, sanitiser"}, {"id": "i7", "label": "Werkbanken, planken en messen schoon en gedesinfecteerd", "label_en": "Work benches, boards and knives clean and sanitised"}, {"id": "i8", "label": "Iedereen in schone keukenkleding, lang haar vast, geen sieraden", "label_en": "Everyone in clean kitchen clothes, long hair tied up, no jewellery"}, {"id": "i9", "label": "Gezondheidscheck: niemand met diarree, braken, koorts of open wond", "label_en": "Health check: nobody with diarrhoea, vomiting, fever or an open wound"}, {"id": "i10", "label": "Reserveringen en allergieën doorgenomen", "label_en": "Reservations and allergies reviewed"}, {"id": "i11", "label": "Mise-en-place-lijsten per partie klaar", "label_en": "Mise en place lists ready per section"}, {"id": "i12", "label": "Leveringen van vandaag bekend", "label_en": "Today's deliveries known"}], "active": true, "name_en": "Opening – kitchen"}, {"name": "Sluiting keuken", "department": "Keuken", "moment": "sluiting", "kind": "check", "sort": 40, "items": [{"id": "i1", "label": "Mise-en-place afgedekt, gelabeld en in de koeling", "label_en": "Mise en place covered, labelled and in the fridge"}, {"id": "i2", "label": "Terugkoelen gestart en geregistreerd", "label_en": "Cooling down started and recorded"}, {"id": "i3", "label": "Niets buiten de koeling", "label_en": "Nothing left outside the fridge"}, {"id": "i4", "label": "Waste van vandaag geregistreerd", "label_en": "Today's waste recorded"}, {"id": "i5", "label": "Werkbanken, koelwerkbanken en planken schoon en gedesinfecteerd", "label_en": "Work benches, fridge counters and boards clean and sanitised"}, {"id": "i6", "label": "Fornuis, plancha en salamander ontvet", "label_en": "Stove, plancha and salamander degreased"}, {"id": "i7", "label": "Oven/combisteamer reinigingsprogramma gedraaid", "label_en": "Oven/combi steamer cleaning programme run"}, {"id": "i8", "label": "Friteuse: olie gecontroleerd/gefilterd, afgedekt", "label_en": "Fryer: oil checked/filtered, covered"}, {"id": "i9", "label": "Vloer geveegd, gedweild, putjes leeg", "label_en": "Floor swept, mopped, drains emptied"}, {"id": "i10", "label": "Afval en glas weg, bakken schoon", "label_en": "Waste and glass out, bins clean"}, {"id": "i11", "label": "Vaatwasser leeg, filters schoon, deur open", "label_en": "Dishwasher empty, filters clean, door open"}, {"id": "i12", "label": "Gas dicht, apparatuur uit (behalve koeling)", "label_en": "Gas off, equipment off (except refrigeration)"}, {"id": "i13", "label": "Koelingen en vriezers goed dicht", "label_en": "Fridges and freezers properly closed"}, {"id": "i14", "label": "Afzuiging uit", "label_en": "Extractor off"}, {"id": "i15", "label": "Achterdeur op slot", "label_en": "Back door locked"}, {"id": "i16", "label": "Bestellingen verstuurd", "label_en": "Orders sent"}, {"id": "i17", "label": "Overdracht naar de volgende dienst doorgegeven", "label_en": "Handover to the next shift passed on"}], "active": true, "name_en": "Closing – kitchen"}, {"name": "Opening bar", "department": "Bar", "moment": "opening", "kind": "check", "sort": 50, "items": [{"id": "i1", "label": "Koelingen aangevuld (FIFO)", "label_en": "Fridges restocked (FIFO)"}, {"id": "i2", "label": "Open flessen gecontroleerd op datum en geproefd", "label_en": "Open bottles checked for date and tasted"}, {"id": "i3", "label": "Garnituren vers gesneden, afgedekt, gelabeld", "label_en": "Garnishes freshly cut, covered, labelled"}, {"id": "i4", "label": "IJsbak vol, schone schep in de bak", "label_en": "Ice bin full, clean scoop in the bin"}, {"id": "i5", "label": "Glaswerk gepoetst en op de vaste plek", "label_en": "Glassware polished and in its usual place"}, {"id": "i6", "label": "Eerste bier getapt en geproefd, lekbak schoon", "label_en": "First beer poured and tasted, drip tray clean"}, {"id": "i7", "label": "Koffiemachine warm, eerste espresso geproefd", "label_en": "Coffee machine warm, first espresso tasted"}, {"id": "i8", "label": "Melk, thee, suiker aangevuld", "label_en": "Milk, tea, sugar restocked"}, {"id": "i9", "label": "Kassa en pin aan de bar werken", "label_en": "Till and card terminal at the bar working"}, {"id": "i10", "label": "Werkblad schoon en leeg", "label_en": "Counter clean and empty"}], "active": true, "name_en": "Opening – bar"}, {"name": "Sluiting bar", "department": "Bar", "moment": "sluiting", "kind": "check", "sort": 60, "items": [{"id": "i1", "label": "Open flessen afgesloten en gelabeld met openingsdatum", "label_en": "Open bottles closed and labelled with opening date"}, {"id": "i2", "label": "Garnituren weg of afgedekt en gelabeld", "label_en": "Garnishes thrown out or covered and labelled"}, {"id": "i3", "label": "Koelingen aangevuld voor morgen", "label_en": "Fridges restocked for tomorrow"}, {"id": "i4", "label": "Koffiemachine gereinigd (backflush, stoompijpje, bakjes)", "label_en": "Coffee machine cleaned (backflush, steam wand, trays)"}, {"id": "i5", "label": "Glazenspoelmachine leeg en schoon", "label_en": "Glass washer empty and clean"}, {"id": "i6", "label": "Tapkranen afgenomen, lekbak schoon, kranen dicht", "label_en": "Beer taps wiped, drip tray clean, taps closed"}, {"id": "i7", "label": "IJsbak leeg en schoon", "label_en": "Ice bin empty and clean"}, {"id": "i8", "label": "Werkblad, spoelbak en vloer achter de bar schoon", "label_en": "Counter, sink and floor behind the bar clean"}, {"id": "i9", "label": "Breuk en derving geregistreerd", "label_en": "Breakage and waste recorded"}, {"id": "i10", "label": "Bestellijst bar bijgewerkt", "label_en": "Bar order list updated"}], "active": true, "name_en": "Closing – bar"}, {"name": "Temperaturen opening", "department": "", "moment": "opening", "kind": "temp", "sort": 70, "items": [{"id": "i1", "label": "K1 Koelcel", "max": 7.0, "label_en": "K1 Walk-in fridge"}, {"id": "i2", "label": "K2 Koelwerkbank keuken", "max": 7.0, "label_en": "K2 Kitchen fridge counter"}, {"id": "i3", "label": "K3 Koeling bar", "max": 7.0, "label_en": "K3 Bar fridge"}, {"id": "i4", "label": "V1 Vriezer", "max": -18.0, "label_en": "V1 Freezer"}], "active": true, "name_en": "Temperatures – opening"}, {"name": "Temperaturen sluiting", "department": "", "moment": "sluiting", "kind": "temp", "sort": 80, "items": [{"id": "i1", "label": "K1 Koelcel", "max": 7.0, "label_en": "K1 Walk-in fridge"}, {"id": "i2", "label": "K2 Koelwerkbank keuken", "max": 7.0, "label_en": "K2 Kitchen fridge counter"}, {"id": "i3", "label": "K3 Koeling bar", "max": 7.0, "label_en": "K3 Bar fridge"}, {"id": "i4", "label": "V1 Vriezer", "max": -18.0, "label_en": "V1 Freezer"}], "active": true, "name_en": "Temperatures – closing"}, {"name": "Weekschoonmaak", "department": "", "moment": "week", "kind": "check", "sort": 90, "items": [{"id": "i1", "label": "Koelcellen en koelwerkbanken leeg en grondig schoon", "label_en": "Walk-in fridges and fridge counters emptied and deep cleaned"}, {"id": "i2", "label": "Oven/combisteamer grondig", "label_en": "Oven/combi steamer deep clean"}, {"id": "i3", "label": "Filters afzuigkap in de vaatwasser", "label_en": "Extractor hood filters through the dishwasher"}, {"id": "i4", "label": "Wanden en tegels keuken", "label_en": "Kitchen walls and tiles"}, {"id": "i5", "label": "Afvalbakken uitgespoten", "label_en": "Bins hosed out"}, {"id": "i6", "label": "Droge opslag: schappen en vloer", "label_en": "Dry storage: shelves and floor"}, {"id": "i7", "label": "Barkoelingen uitgenomen en schoon", "label_en": "Bar fridges emptied and cleaned"}, {"id": "i8", "label": "IJsmachine gereinigd", "label_en": "Ice machine cleaned"}, {"id": "i9", "label": "Flessen en spiritrekken stofvrij", "label_en": "Bottles and spirit racks dust-free"}, {"id": "i10", "label": "Ramen en deuren volledig", "label_en": "Windows and doors, fully"}, {"id": "i11", "label": "Lampen, lijsten en vensterbanken stofvrij", "label_en": "Lamps, frames and window sills dust-free"}], "active": true, "name_en": "Weekly cleaning"}, {"name": "Maandschoonmaak", "department": "", "moment": "maand", "kind": "check", "sort": 100, "items": [{"id": "i1", "label": "Vriezers ontdooid en schoon", "label_en": "Freezers defrosted and clean"}, {"id": "i2", "label": "Afzuigkap afgenomen", "label_en": "Extractor hood wiped"}, {"id": "i3", "label": "Vaatwasser ontkalkt", "label_en": "Dishwasher descaled"}, {"id": "i4", "label": "IJsmachine gedesinfecteerd", "label_en": "Ice machine sanitised"}], "active": true, "name_en": "Monthly cleaning"}, {"name": "Opening afwas", "department": "Afwas", "moment": "opening", "kind": "check", "sort": 55, "active": true, "items": [{"id": "i1", "label": "Vaatwasser aangezet en laten opwarmen vóór de eerste lading", "label_en": "Dishwasher switched on and warmed up before the first load"}, {"id": "i2", "label": "Temperatuur op het display gecontroleerd (wassen ± 60 °C, naspoelen ± 82 °C)", "label_en": "Temperature on the display checked (wash ± 60 °C, rinse ± 82 °C)"}, {"id": "i3", "label": "Zeep en naglansmiddel voldoende", "label_en": "Enough detergent and rinse aid"}, {"id": "i4", "label": "Rekken, korven en schone doeken klaar", "label_en": "Racks, baskets and clean cloths ready"}, {"id": "i5", "label": "Spoelbak en voorspoeldouche schoon", "label_en": "Sink and pre-rinse spray clean"}, {"id": "i6", "label": "Afvalbakken leeg met nieuwe zak", "label_en": "Bins empty with a new bag"}, {"id": "i7", "label": "Handenwasplaats: zeep, papier", "label_en": "Hand wash station: soap, paper"}], "name_en": "Opening – dishwashing"}, {"name": "Sluiting afwas", "department": "Afwas", "moment": "sluiting", "kind": "check", "sort": 56, "active": true, "items": [{"id": "i1", "label": "Alle vaat schoon en op de vaste plek", "label_en": "All dishes clean and in their usual place"}, {"id": "i2", "label": "Vaatwasser leeg, filters en zeven schoon, deur open", "label_en": "Dishwasher empty, filters and strainers clean, door open"}, {"id": "i3", "label": "Machine van buiten afgenomen", "label_en": "Outside of the machine wiped"}, {"id": "i4", "label": "Spoelbakken en werkbank schoon en gedesinfecteerd", "label_en": "Sinks and work bench clean and sanitised"}, {"id": "i5", "label": "Afval, glas en karton weg, bakken schoon", "label_en": "Waste, glass and cardboard out, bins clean"}, {"id": "i6", "label": "Vloer geveegd en gedweild, putjes leeg", "label_en": "Floor swept and mopped, drains emptied"}, {"id": "i7", "label": "Vuile doeken en schorten in de was", "label_en": "Dirty cloths and aprons in the laundry"}], "name_en": "Closing – dishwashing"}];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const clone = o => JSON.parse(JSON.stringify(o));
const weekNr = d => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y) / 86400000 + 1) / 7);
};
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000) + 1;
const overlaps = (aFrom, aTo, bFrom, bTo) => aFrom <= bTo && bFrom <= aTo;
const REQ = { vakantie: 'Vakantie', vrij: 'Vrije dag', onbeschikbaar: 'Niet beschikbaar', ziek: 'Ziekmelding' };
const STATUS = { pending: 'Openstaand', approved: 'Goedgekeurd', rejected: 'Afgewezen' };
const ZSTATUS = { pending: 'Gemeld', approved: 'Verwerkt', rejected: 'Afgewezen' };
const stLabel = r => (r.type === 'ziek' ? ZSTATUS : STATUS)[r.status];
// Lilou heeft drie vaste diensten; de beschikbaarheid volgt die. In de database heten ze nog ochtend/middag/avond.
const AVAIL = { hele_dag: 'Hele dag', ochtend: '11:00–20:00', middag: '13:00–22:00', avond: '16:00–sluit', tijden: 'Tijden', niet: 'Niet beschikbaar' };
const AVAIL_SHORT = { hele_dag: '✓ hele dag', ochtend: '✓ 11–20', middag: '✓ 13–22', avond: '✓ 16–sluit', tijden: '✓ tijden', niet: '✕ niet' };
const AV_OPTS = ['hele_dag', 'ochtend', 'middag', 'avond', 'tijden', 'niet'];   // keuzes voor medewerkers
const AV_BTN = { hele_dag: ['Hele dag', ''], ochtend: ['11–20', 'dienst'], middag: ['13–22', 'dienst'], avond: ['16–sluit', 'dienst'], tijden: ['Tijden', 'zelf invullen'], niet: ['Niet', ''] };
const AV_WIN = { ochtend: ['11:00', '20:00'], middag: ['13:00', '22:00'], avond: ['16:00', '05:00'] };   // voor de waarschuwing in de planning
// beschikbaarheid als tekst, ook met eigen tijden ("van 18:00 tot 23:00")
const avShort = a => a.kind === 'tijden' && a.from_time ? `✓ ${hm(a.from_time)}–${hm(a.to_time)}` : AVAIL_SHORT[a.kind] || '';
const avLong = a => a.kind === 'tijden' && a.from_time ? `van ${hm(a.from_time)} tot ${hm(a.to_time)}` : AV_WIN[a.kind] ? `van ${AVAIL[a.kind].replace('–', ' tot ')}` : (AVAIL[a.kind] || '').toLowerCase();
const SWAPST = { open: 'Wacht op collega', accepted: 'Wacht op goedkeuring', approved: 'Geregeld', rejected: 'Afgewezen', cancelled: 'Ingetrokken' };
const COLORS = ['#9a5b3f', '#3f7d58', '#3f6a9a', '#8a4f8f', '#b8862b', '#2f8a8a', '#b3485f', '#5b6b2f'];

function toast(msg, type) {
  const t = document.createElement('div');
  t.className = 'toast' + (type ? ' ' + type : '');
  t.textContent = msg;
  const box = $('#toasts');
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (box.parentElement !== host) host.append(box);
  box.append(t);
  setTimeout(() => t.remove(), 3600);
}
function errMsg(e) {
  const m = (e && (e.message || e.error_description)) || String(e);
  const map = {
    'Invalid login credentials': 'E-mailadres of wachtwoord klopt niet.',
    'Email not confirmed': 'Bevestig eerst je e-mailadres via de link in je mail.',
    'User already registered': 'Er bestaat al een account met dit e-mailadres. Log in of vraag een nieuw wachtwoord aan.',
  };
  if (map[m]) return map[m];
  if (/known to be weak|pwned|weak_password|easy to guess/i.test(m + (e?.code || ''))) return 'Dit wachtwoord is te makkelijk of komt voor in gelekte lijsten op internet. Kies een ander wachtwoord, bijvoorbeeld een korte zin.';
  if (/should be at least (\d+) characters/i.test(m)) return 'Je wachtwoord moet minimaal ' + m.match(/at least (\d+)/i)[1] + ' tekens hebben.';
  if (/should be different from the old password/i.test(m)) return 'Kies een ander wachtwoord dan je huidige.';
  if (/rate limit|too many requests/i.test(m)) return 'Even te vaak geprobeerd. Wacht een paar minuten en probeer het opnieuw.';
  if (/time_entries_one_open/.test(m)) return 'Je bent al ingeklokt. Ververs de pagina.';
  if (/duplicate key/i.test(m)) return 'Dit bestaat al. Ververs de pagina en probeer het opnieuw.';
  if (/Failed to fetch|Load failed|NetworkError|TimeoutError|signal timed out|aborted/i.test(m)) return 'Geen verbinding. Controleer je internet en probeer het opnieuw.';
  return m;
}

// Kleine lijn-iconen voor knoppen en kaarten (in plaats van emoji, die per telefoon anders ogen)
const IC = {
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  therm: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>',
  glass: '<path d="M8 2h8l-1 8a3 3 0 0 1-6 0zM12 13v8M8 21h8"/>', docfile: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>', invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  wifi: '<path d="M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 20 0M12 20h.01"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l1.9-5.4A8.5 8.5 0 1 1 21 11.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  pinned: '<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const hasWifi = st => !!((st && st.wifi_ips && st.wifi_ips.length) || (st && st.has_wifi));   // medewerkers krijgen alleen has_wifi, niet de adressen
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ''}</svg>`;
// Diploma's (update 44)
const CERT = { svh: 'Sociale Hygiëne (SVH)', bhv: 'BHV', haccp: 'HACCP', ehbo: 'EHBO', anders: 'Ander diploma' };
const certLabel = c => c.label || CERT[c.kind] || 'Diploma';
const certValid = (c, ds) => !c.expires || c.expires >= ds;
const dmy = ds => String(ds || '').split('-').reverse().join('-');
const BUSY = ['rustig', 'normaal', 'druk', 'heel druk'];
const ICON = {
  kaarten: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg>',
  planning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 14h3M13.5 14h3M7.5 17.5h3"/></svg>',
  diensten: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/></svg>',
  beschikbaar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8.5 15l2.2 2.2 4.8-4.7"/></svg>',
  bell: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  klokken: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><path d="M12 7v3.5l2 1.3"/></svg>',
  mijn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  team: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><circle cx="17" cy="9.5" r="2.5"/><path d="M16.5 14.6c2.3.2 4 1.7 4.5 4.4"/></svg>',
  aanvragen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20.5V5a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 5v15.5l-3.5-2-3.5 2-3.5-2z"/><path d="M9 9h6M9 12.5h4"/></svg>',
  lijsten: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.5" width="14" height="18" rx="2"/><path d="M9 3.5h6v2.5H9zM8.5 11l1.5 1.5 3-3M8.5 16.5h7"/></svg>',
  uren: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg>',
  overzicht: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19a8 8 0 1 1 16 0"/><path d="M12 19l4-6"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>',
  settings: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 16.5 14.5 12 10 7.5M14.5 12H4"/></svg>',
};

/* ================= Demo store (localStorage) ================= */
function demoSeed() {
  const mon = mondayOf(new Date());
  const D = n => iso(addDays(mon, n));
  const E = [
    { name: 'Mark Minkman', email: 'mark@voorbeeld.nl', position: 'Keuken', role: 'manager', contract_hours: 38, color: COLORS[0] },
    { name: 'Mariska van den Broek', email: 'mariska@voorbeeld.nl', position: 'Shiftleader', role: 'manager', contract_hours: 32, color: COLORS[6] },
    { name: 'Sanne Bakker', contract_type: 'oproep', email: 'sanne@voorbeeld.nl', position: 'Bediening', role: 'staff', contract_hours: 24, color: COLORS[1] },
    { name: 'Daan Jansen', contract_type: 'oproep', email: 'daan@voorbeeld.nl', position: 'Bar', role: 'staff', contract_hours: 20, color: COLORS[2] },
    { name: 'Noor El Amrani', contract_type: 'oproep', email: 'noor@voorbeeld.nl', position: 'Keuken', role: 'staff', contract_hours: 32, color: COLORS[3] },
    { name: 'Mehmet Yilmaz', email: 'mehmet@voorbeeld.nl', position: 'Keuken', role: 'staff', contract_hours: 16, color: COLORS[4] },
    { name: 'Eva Smit', contract_type: 'nuluren', email: 'eva@voorbeeld.nl', position: 'Bediening', role: 'staff', contract_hours: 12, color: COLORS[5] },
  ].map(e => ({ id: uid(), user_id: 'demo', phone: '', active: true, ...e }));
  const [mark, mariska, sanne, daan, noor, mehmet, eva] = E;
  const S = [];
  const add = (e, day, start, end, pauze, pub, pos) => S.push({ id: uid(), employee_id: e.id, date: D(day), start_time: start, end_time: end, break_minutes: pauze, position: pos || e.position, note: '', published: pub });
  for (const wk of [0, 7]) {
    const pub = wk === 0;
    [1, 2, 4, 5].forEach(d => add(mariska, wk + d, '16:00', '23:00', 30, pub));
    [3, 4, 5].forEach(d => add(mark, wk + d, '11:00', '19:00', 30, pub));
    [0, 2, 5].forEach(d => add(sanne, wk + d, '11:00', '17:00', 30, pub));
    add(sanne, wk + 4, '17:00', '23:00', 30, pub);
    [3, 4, 5].forEach(d => add(daan, wk + d, '17:00', '01:00', 30, pub));
    [1, 2, 3, 4, 5].forEach(d => add(noor, wk + d, '14:00', '22:00', 30, pub));
    [5, 6].forEach(d => add(mehmet, wk + d, '12:00', '20:00', 30, pub));
    [5, 6].forEach(d => add(eva, wk + d, '12:00', '18:00', 30, pub));
  }
  const now = new Date().toISOString();
  const R = [
    { id: uid(), employee_id: sanne.id, type: 'vakantie', start_date: D(21), end_date: D(27), note: 'Weekje naar Portugal met familie.', status: 'pending', manager_note: null, created_at: now },
    { id: uid(), employee_id: eva.id, type: 'vrij', start_date: D(13), end_date: D(13), note: 'Verjaardag van mijn oma.', status: 'pending', manager_note: null, created_at: now },
    { id: uid(), employee_id: daan.id, type: 'vrij', start_date: D(1), end_date: D(1), note: 'Tentamen', status: 'approved', manager_note: 'Succes!', leave_hours: 4, created_at: now },
  ];
  // Klokregistraties voor afgelopen diensten
  const T = [];
  const at = (ds, t, plusMin) => { const d = parse(ds); const [h, m] = t.split(':').map(Number); d.setHours(h, m + plusMin, 0, 0); return d; };
  const nowD = new Date();
  S.filter(s => s.published).forEach((s, i) => {
    const inD = at(s.date, s.start_time, [-4, 2, -1, 7, 0, -3][i % 6]);
    let outD = at(s.date, s.end_time, [6, -2, 12, 0, 3, 25][i % 6]);
    if (outD <= inD) outD = new Date(outD.getTime() + 86400000);
    if (outD > nowD) return;
    const old = (nowD - outD) / 86400000 > 2;
    T.push({ id: uid(), employee_id: s.employee_id, clock_in: inD.toISOString(), clock_out: outD.toISOString(), break_minutes: s.break_minutes, break_started_at: null,
      in_method: i % 3 ? 'wifi' : 'gps', out_method: i % 4 ? 'wifi' : 'gps', in_distance_m: i % 3 ? null : 12 + (i * 7) % 40, out_distance_m: i % 4 ? null : 9 + (i * 11) % 50, flags: [], reason: null, status: old ? 'approved' : 'pending', manager_note: null, edited: false,
      overtime_status: [6, -2, 12, 0, 3, 25][i % 6] >= 20 ? (old ? 'approved' : 'requested') : null,
      overtime_reason: [6, -2, 12, 0, 3, 25][i % 6] >= 20 ? 'Laatste tafel bleef lang zitten, keuken nog schoongemaakt' : null });
  });
  const flagged = T.filter(t => t.status === 'pending')[0];
  if (flagged) Object.assign(flagged, { flags: ['uit_buiten_locatie'], out_distance_m: 1840, reason: 'Na sluiting nog boodschappen weggebracht bij de groothandel' });
  T.push({ id: uid(), employee_id: mariska.id, clock_in: new Date(nowD.getTime() - 95 * 60000).toISOString(), clock_out: null, break_minutes: 0, break_started_at: null, in_distance_m: 18, out_distance_m: null, flags: [], reason: null, status: 'open', manager_note: null, edited: false });
  const settings = { lat: 52.3702, lng: 4.8952, radius_m: 150, allow_override: true, swap_needs_approval: true, wifi_ips: ['84.12.34.56'], plan_leading: true, plan_margin_min: 5, overtime_round: 30, clock_round: 0,
    pct_avond: 0, pct_nacht: 25, pct_zondag: 0, pct_feestdag: 50, pct_vakantiegeld: 8, pct_werkgever: 25, goal_labor_pct: 30, goal_productivity: 60, goal_cost_hour: 24, demo: true };
  // Vertrouwelijk: uurloon, geboortedatum, verlof (Daan is 17 → jongerenregels)
  const yr = new Date().getFullYear();
  const P = {};
  [[mariska, 17.5, '1991-04-12', 8], [sanne, 14.2, '2001-09-03', 12], [daan, 10.85, `${yr - 17}-03-15`, 0], [noor, 16, '1996-01-22', 20], [mehmet, 15.25, '1999-07-30', 0], [eva, 13.68, `${yr - 19}-06-01`, 4]]
    .forEach(([e, w, b, o]) => (P[e.id] = { employee_id: e.id, hourly_wage: w, birth_date: b, leave_hours_year: null, leave_opening: o, leave_year: yr }));
  // Open diensten, ruilen, beschikbaarheid, meldingen
  const open1 = { id: uid(), employee_id: null, date: D(6), start_time: '17:00', end_time: '23:00', break_minutes: 30, position: 'Bediening', note: 'Extra drukte verwacht', published: true };
  const open2 = { id: uid(), employee_id: null, date: D(12), start_time: '12:00', end_time: '18:00', break_minutes: 30, position: 'Keuken', note: '', published: false };
  S.push(open1, open2);
  const A = [{ id: uid(), shift_id: open1.id, employee_id: eva.id, status: 'pending', created_at: now }];
  let daanSat = S.find(s => s.employee_id === daan.id && s.date === D(5) && s.published && s.date > todayIso()) || S.filter(s => s.employee_id === daan.id && s.published && s.date > todayIso()).sort((x, y) => x.date.localeCompare(y.date))[0];
  if (!daanSat) { daanSat = { id: uid(), employee_id: daan.id, date: iso(addDays(new Date(), 2)), start_time: '17:00', end_time: '23:00', break_minutes: 30, position: 'Bar', note: '', published: true }; S.push(daanSat); }   // altijd een komende dienst om te ruilen, ook op zondag
  const W = daanSat ? [{ id: uid(), shift_id: daanSat.id, from_employee: daan.id, to_employee: null, swap_shift_id: null, taken_by: null, note: 'Verjaardag van mijn broer', manager_note: null, status: 'open', created_at: now }] : [];
  const V = [];
  const pat = { [sanne.id]: ['hele_dag', 'niet', 'middag', 'hele_dag', 'avond', 'hele_dag', 'niet'], [noor.id]: ['niet', 'hele_dag', 'hele_dag', 'hele_dag', 'hele_dag', 'hele_dag', 'niet'], [eva.id]: ['niet', 'niet', 'niet', 'niet', 'avond', 'hele_dag', 'hele_dag'], [daan.id]: ['avond', 'avond', 'niet', 'avond', 'avond', 'hele_dag', 'niet'] };
  Object.entries(pat).forEach(([emp, ks]) => ks.forEach((k, i) => V.push({ employee_id: emp, date: D(7 + i), kind: k, note: k === 'niet' && i === 1 ? 'Tentamen' : null })));
  const N = [];
  const n = (emp, title, body, view, read) => N.push({ id: uid(), employee_id: emp, title, body, view, read_at: read ? now : null, created_at: new Date(Date.now() - N.length * 3600000).toISOString() });
  [sanne, daan, noor, mehmet, eva].forEach(e => n(e.id, 'Open dienst beschikbaar', `${fmtShort(open1.date)} 17:00–23:00 · Bediening. Meld je aan!`, 'diensten'));
  if (daanSat) [sanne, noor, mehmet, eva, mark, mariska].forEach(e => n(e.id, 'Dienst aangeboden', `Daan biedt ${fmtShort(daanSat.date)} 17:00–01:00 aan. Wil jij hem overnemen?`, 'diensten'));
  [mark, mariska].forEach(e => { n(e.id, 'Aanmelding open dienst', `Eva wil ${fmtShort(open1.date)} 17:00–23:00 werken`, 'aanvragen:open'); n(e.id, 'Nieuwe aanvraag', `Sanne: Vakantie ${fmtShort(D(21))} t/m ${fmtShort(D(27))}`, 'aanvragen:verlof'); });
  [sanne, daan, noor, mehmet, eva, mariska, mark].forEach(e => n(e.id, 'Nieuw rooster', `Het rooster van week ${weekNr(mon)} staat klaar`, 'mijn', true));
  // voorbeeldomzet voor deze week: verwacht per dag, werkelijk tot en met gisteren
  const revenue = {};
  [950, 1100, 1250, 1300, 2100, 2600, 1400].forEach((v, i) => { const d = iso(addDays(mon, i)); revenue[d] = { date: d, forecast: v, actual: d < iso(new Date()) ? Math.round(v * (0.9 + ((i * 7) % 5) / 25)) : null }; });
  const announcements = [
    { id: uid(), title: 'Welkom in de nieuwe rooster-app', body: 'Hier vind je voortaan je rooster, ruil je diensten en vraag je verlof aan. Zet de app op je beginscherm en zet meldingen aan via het belletje.', pinned: true, created_by: mark.id, created_at: new Date(Date.now() - 6 * 864e5).toISOString() },
    { id: uid(), title: 'Nieuwe najaarskaart vanaf vrijdag', body: 'Vrijdag gaat de najaarskaart live. Donderdag om 15:00 proeven we alles samen in de keuken; fijn als je erbij bent.', pinned: false, created_by: mark.id, created_at: new Date(Date.now() - 864e5).toISOString() },
  ];
  return { employees: E, shifts: S, requests: R, entries: T, settings, applications: A, swaps: W, availability: V, notifications: N, private: P, revenue, announcements, annReads: [] };
}

function demoStore() {
  const KEY = 'lilou-rooster-demo-v9';
  let mem = null;
  const leadLock = (old, nu) => {
    if (!canPlan() || isMgr()) return;
    const t = todayIso();
    if ((old && old.date < t) || (nu && nu.date && nu.date < t)) throw new Error('Diensten in het verleden past de directie aan.');
    const mine = x => x && x.employee_id === mem && x.date === t;
    if (!old && mine(nu)) throw new Error('Je eigen dienst van vandaag past de directie aan.');
    if (old && !nu && mine(old)) throw new Error('Je eigen dienst van vandaag past de directie aan.');
    const nw = old && nu ? { ...old, ...nu } : null;
    if (nw && (mine(old) || mine(nw)) && ['employee_id', 'start_time', 'end_time', 'date', 'break_minutes', 'published'].some(k => String(nw[k] ?? '').slice(0, 5) !== String(old[k] ?? '').slice(0, 5))) throw new Error('Je eigen dienst van vandaag past de directie aan.');
  };
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
  if (!db || !db.employees) db = demoSeed();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignore */ } };
  save();
  try { mem = sessionStorage.getItem(KEY + '-me'); } catch (e) { /* ignore */ }
  const me = () => db.employees.find(e => e.id === mem) || null;
  const isMgr = () => me()?.role === 'manager';
  ['applications', 'swaps', 'availability', 'notifications'].forEach(k => (db[k] ||= []));
  const fname = id => (db.employees.find(e => e.id === id)?.name || '').split(' ')[0];
  const lbl = s => `${fmtShort(s.date)} ${hm(s.start_time)}–${hm(s.end_time)}`;
  const notify = (emp, title, body, view) => { if (emp) db.notifications.push({ id: uid(), employee_id: emp, title, body, view, read_at: null, created_at: new Date().toISOString() }); };
  const notifyMgrs = (t, b, v, except) => db.employees.filter(e => e.role === 'manager' && e.active !== false && e.id !== except).forEach(e => notify(e.id, t, b, v));
  const notifyTeam = (t, b, v, except) => db.employees.filter(e => e.active !== false && e.id !== except).forEach(e => notify(e.id, t, b, v));
  const shiftById = id => db.shifts.find(s => s.id === id);
  db.audit ||= [];
  db.checklists ||= DEFAULT_LISTS.map(l => ({ ...l, id: uid(), items: l.items.map(it => ({ ...it })) }));
  db.ticks ||= []; db.logs ||= [];
  const leads = () => db.employees.filter(e => ['manager', 'planner'].includes(e.role) && e.active !== false);
  const audit = (tbl, rowId, action, oldObj, newObj) => {
    let o = oldObj ? { ...oldObj } : null, n = newObj ? { ...newObj } : null;
    if (action === 'update') {
      const keys = Object.keys(n).filter(k => k !== 'updated_at' && JSON.stringify(o[k] ?? null) !== JSON.stringify(n[k] ?? null));
      if (!keys.length) return;
      o = Object.fromEntries(keys.map(k => [k, oldObj[k] ?? null])); n = Object.fromEntries(keys.map(k => [k, newObj[k] ?? null]));
    }
    db.audit.push({ id: uid(), at: new Date().toISOString(), actor: mem, actor_name: me()?.name || 'Systeem', tbl, row_id: rowId, action, old: o, new: n });
  };
  const swapExec = w => {
    const a = shiftById(w.shift_id);
    if (!a || a.employee_id !== w.from_employee) throw new Error('De dienst is intussen gewijzigd; de ruil kan niet doorgaan.');
    const b = w.swap_shift_id ? shiftById(w.swap_shift_id) : null;
    if (w.swap_shift_id && (!b || b.employee_id !== w.taken_by)) throw new Error('De dienst van de collega is intussen gewijzigd; de ruil kan niet doorgaan.');
    a.employee_id = w.taken_by; if (b) b.employee_id = w.from_employee;
    w.status = 'approved'; w.decided_at = new Date().toISOString();
    db.swaps.forEach(o => { if (o !== w && ['open', 'accepted'].includes(o.status) && [w.shift_id, w.swap_shift_id].filter(Boolean).some(id => o.shift_id === id || o.swap_shift_id === id)) o.status = 'cancelled'; });
  };
  return {
    demo: true,
    async init() { return me() ? { employee: clone(me()) } : null; },
    async demoUsers() { return clone(db.employees.filter(e => e.active !== false)).sort((a, b) => (a.role === 'manager' ? -1 : 1) - (b.role === 'manager' ? -1 : 1) || a.name.localeCompare(b.name)); },
    async demoLogin(id) { mem = id; try { sessionStorage.setItem(KEY + '-me', id); } catch (e) { /* ignore */ } return { employee: clone(me()) }; },
    async resetDemo() { db = demoSeed(); save(); },
    async signOut() { mem = null; try { sessionStorage.removeItem(KEY + '-me'); } catch (e) { /* ignore */ } },
    async employees() { return clone(db.employees).sort((a, b) => a.name.localeCompare(b.name)); },
    async saveEmployee(e) {
      if (!isMgr()) throw new Error('Geen rechten');
      if (db.employees.some(x => x.email.toLowerCase() === e.email.toLowerCase() && x.id !== e.id)) throw new Error('Dit e-mailadres is al in gebruik.');
      let id = e.id;
      if (id) {
        const cur = db.employees.find(x => x.id === id), old = { ...cur }; Object.assign(cur, e); cur.plan_mode = planModeOf({ ...old, ...e, role: e.plan_mode ? 'staff' : old.role }); cur.role = effRole(cur, db.settings.position_rights || {});
        if (old.role === 'manager' && old.active !== false && (cur.role !== 'manager' || cur.active === false) && !db.employees.some(x => x.id !== id && x.role === 'manager' && x.active !== false)) { Object.assign(cur, old); throw new Error('Er moet altijd minstens één directielid overblijven.'); }
        audit('employees', id, 'update', old, { ...cur });
        if (old.active !== false && cur.active === false) {   // uit dienst: aanmeldingen en ruilverzoeken vervallen
          db.applications.filter(a => a.employee_id === id && a.status === 'pending').forEach(a => (a.status = 'rejected'));
          db.swaps.filter(w => ['open', 'accepted'].includes(w.status) && [w.from_employee, w.to_employee, w.taken_by].includes(id)).forEach(w => (w.status = 'cancelled'));
        }
      }
      else { id = uid(); const ne = { ...e, id, user_id: null }; ne.plan_mode = e.plan_mode || 'functie'; ne.role = effRole(ne, db.settings.position_rights || {}); db.employees.push(ne); audit('employees', id, 'insert', null, ne); }   // net als echt: pas actief na activeren
      save(); return id;
    },
    async inviteEmployee(id) {
      const e = db.employees.find(x => x.id === id);
      e.invited_at = new Date().toISOString(); save();
      return { email: e.email, demo: true };
    },
    async privates() { db.private ||= {}; return clone(Object.values(db.private).filter(p => isMgr() || p.employee_id === mem)); },
    async ageClasses() { const t = todayIso(); return Object.values(db.private || {}).filter(p => p.birth_date && ageOn(p.birth_date, t) < 18).map(p => ({ employee_id: p.employee_id, cls: ageOn(p.birth_date, t) < 16 ? '<16' : '16-17' })); },
    // profiel (demo): alle voorbeeldmedewerkers hebben het al ingevuld
    _profiles() { db.profiles ||= Object.fromEntries(db.employees.map((e, i) => [e.id, { employee_id: e.id, emergency: i % 2 ? [] : [{ name: 'Ouder van ' + e.name.split(' ')[0], relation: 'ouder', phone: '06 1234 56' + String(10 + i) }], shirt_size: ['S', 'M', 'L'][i % 3], share_phone: i % 3 !== 2, done_at: new Date().toISOString() }])); return db.profiles; },
    async myProfile() { const f = this._profiles()[mem] || {}, e = db.employees.find(x => x.id === mem) || {}; return clone({ phone: e.phone || null, birth_date: (db.private || {})[mem]?.birth_date || null, emergency: f.emergency || [], shirt_size: f.shirt_size || null, share_phone: !!f.share_phone, done_at: f.done_at || null }); },
    async saveMyProfile(v) {
      const okTel = t => /^[0-9 +()-]{6,20}$/.test(String(t || '').trim());
      if (!okTel(v.phone)) throw new Error('Vul een geldig telefoonnummer in.');
      if (!v.birth_date || v.birth_date < '1930-01-01' || v.birth_date > iso(addDays(new Date(), -365.25 * 13))) throw new Error('Vul een geldige geboortedatum in.');
      if ((db.private || {})[mem]?.birth_date && db.private[mem].birth_date !== v.birth_date) throw new Error('Je geboortedatum wijzigt de directie. Klopt hij niet? Geef het door.');
      const em = (v.emergency || []).filter(x => (x.name || '').trim() || (x.phone || '').trim());
      if (em.some(x => !(x.name || '').trim() || !okTel(x.phone))) throw new Error('Vul bij een noodcontact een naam en een geldig telefoonnummer in.');
      const e = db.employees.find(x => x.id === mem); e.phone = v.phone.trim();   // eigen nummer
      db.private ||= {}; db.private[mem] = { ...(db.private[mem] || { employee_id: mem }), birth_date: v.birth_date };
      const pr = this._profiles(); pr[mem] = { employee_id: mem, emergency: em.slice(0, 2), shirt_size: v.shirt_size || null, share_phone: !!v.share_phone, done_at: pr[mem]?.done_at || new Date().toISOString() };
      save();
    },
    async profileOf(id) { if (!isMgr()) return null; return clone(this._profiles()[id] || null); },
    async certs() { db.certs ||= []; return clone(db.certs.filter(c => canPlan() || c.employee_id === mem)); },
    async saveCert(c) {
      if (!isMgr()) throw new Error('Alleen de directie kan diploma\'s aanpassen.');
      db.certs ||= []; const v = { id: c.id || uid(), employee_id: c.employee_id, kind: c.kind, label: c.label || null, expires: c.expires || null, created_at: new Date().toISOString() };
      const i = db.certs.findIndex(x => x.id === v.id); if (i >= 0) db.certs[i] = v; else db.certs.push(v); save();
    },
    async deleteCert(id) { if (!isMgr()) throw new Error('Geen rechten'); db.certs = (db.certs || []).filter(x => x.id !== id); save(); },
    async dayReports(from, to) { db.dayreports ||= {}; return clone(Object.values(db.dayreports).filter(r => r.date >= from && r.date <= to && (canPlan() || r.employee_id === mem))).sort((a, b) => b.date.localeCompare(a.date) || a.created_at.localeCompare(b.created_at)); },
    async saveDayReport(r) {
      const bd = bizToday(); if (!isMgr() && (r.date < iso(addDays(parse(bd), -1)) || r.date > bd)) throw new Error('Een dagrapport kun je alleen voor vandaag of gisteren invullen.');
      db.dayreports ||= {}; const key = r.date + '|' + mem, old = db.dayreports[key], tx = v => (v || '').trim() || null;
      db.dayreports[key] = { date: r.date, busy: r.busy || null, notes: tx(r.notes), sold_out: tx(r.sold_out), team: tx(r.team), employee_id: mem, created_at: old?.created_at || new Date().toISOString(), updated_at: new Date().toISOString() };
      if (!old) notifyMgrs(`Dagrapport ${r.date.slice(8, 10)}-${r.date.slice(5, 7)}`, `Van ${fname(mem)}${tx(r.notes) ? ': ' + tx(r.notes).slice(0, 120) : '.'}`, 'overzicht:rapport:' + r.date, mem);
      save();
    },
    async emergencyContacts() { if (!canPlan()) return []; const pr = this._profiles(); return clone(db.employees.filter(e => e.active !== false && pr[e.id]?.emergency?.length).map(e => ({ employee_id: e.id, name: e.name, emergency: pr[e.id].emergency })).sort((a, b) => a.name.localeCompare(b.name))); },
    async teamPhones() { const pr = this._profiles(); db.employees.forEach((e, i) => { if (!e.phone && pr[e.id]?.share_phone) e.phone = '06 2345 67' + String(10 + i); }); return clone(db.employees.filter(e => e.active !== false && pr[e.id]?.share_phone && e.phone).map(e => ({ employee_id: e.id, name: e.name, position: e.position, phone: e.phone })).sort((a, b) => a.name.localeCompare(b.name))); },
    async savePrivate(p) {
      if (!isMgr()) throw new Error('Geen rechten');
      db.private ||= {};
      const old = db.private[p.employee_id];
      db.private[p.employee_id] = { ...(old || {}), ...p };
      audit('employee_private', p.employee_id, old ? 'update' : 'insert', old || null, db.private[p.employee_id]);
      save();
    },
    async deleteEmployee(id) {
      { const d = db.employees.find(x => x.id === id); if (d?.role === "manager" && d.active !== false && !db.employees.some(x => x.id !== id && x.role === "manager" && x.active !== false)) throw new Error("Er moet altijd minstens één directielid overblijven."); }
      if (db.entries.some(x => x.employee_id === id)) throw new Error(KLOK_DELETE);
      db.employees = db.employees.filter(e => e.id !== id);
      db.shifts = db.shifts.filter(s => s.employee_id !== id);
      db.requests = db.requests.filter(r => r.employee_id !== id);
      db.applications = db.applications.filter(a => a.employee_id !== id);
      db.availability = db.availability.filter(a => a.employee_id !== id);
      db.swaps = db.swaps.filter(w => ![w.from_employee, w.to_employee, w.taken_by].includes(id));
      save();
    },
    async shifts(from, to) {
      return clone(db.shifts.filter(s => s.date >= from && s.date <= to && (canPlan() || s.published)))
        .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
    },
    async shiftsOf(emp, from, to) { return (await this.shifts(from, to)).filter(s => s.employee_id === emp); },
    async saveShifts(list) {
      for (const s of list) { const cur = s.id && db.shifts.find(x => x.id === s.id); leadLock(cur, s); }
      for (const s of list) {
        if (s.id) {
          const cur = db.shifts.find(x => x.id === s.id), old = { ...cur };
          Object.assign(cur, s);
          if (old.published && cur.published && cur.date >= todayIso() && ['date', 'start_time', 'end_time', 'employee_id'].some(k => old[k] !== cur[k])) {
            if (cur.employee_id) notify(cur.employee_id, old.employee_id !== cur.employee_id ? 'Dienst toegevoegd' : 'Dienst gewijzigd', lbl(cur), 'mijn');
            if (old.employee_id && old.employee_id !== cur.employee_id) notify(old.employee_id, 'Dienst vervallen', lbl(old), 'mijn');
            if (old.employee_id && !cur.employee_id) notifyTeam('Open dienst beschikbaar', `${lbl(cur)}. Meld je aan!`, 'diensten', old.employee_id);
          }
          // ruilverzoeken voor deze dienst vervallen als de eigenaar verandert
          if (old.employee_id !== cur.employee_id) db.swaps.filter(w => ['open', 'accepted'].includes(w.status) && (w.shift_id === cur.id || w.swap_shift_id === cur.id)).forEach(w => (w.status = 'cancelled'));
        } else db.shifts.push({ ...s, id: uid() });
      }
      save();
    },
    async deleteShift(id) {
      const s = shiftById(id); leadLock(s, null);
      if (s && s.published && s.employee_id && s.date >= todayIso()) notify(s.employee_id, 'Dienst vervallen', lbl(s), 'mijn');
      db.shifts = db.shifts.filter(x => x.id !== id);
      db.applications = db.applications.filter(a => a.shift_id !== id);
      db.swaps = db.swaps.filter(w => w.shift_id !== id && w.swap_shift_id !== id);
      save();
    },
    async bulkShifts(ids, action) {
      const set = new Set(ids), hit = db.shifts.filter(s => set.has(s.id)), t = todayIso();
      if (canPlan() && !isMgr() && hit.some(s => s.date < t || (s.employee_id === mem && s.date === t))) throw new Error('Diensten in het verleden en je eigen dienst van vandaag past de directie aan.');
      const owners0 = [...new Set(hit.map(x => x.employee_id).filter(Boolean))];   // één medewerker: die krijgt geen 'open diensten'-melding over zijn eigen diensten
      const per = {};
      hit.filter(s => s.published && s.employee_id && s.date >= t && db.employees.find(e => e.id === s.employee_id)?.active !== false).forEach(s => (per[s.employee_id] ||= []).push(s));
      if (action === 'delete') {
        db.shifts = db.shifts.filter(s => !set.has(s.id));
        db.applications = db.applications.filter(a => !set.has(a.shift_id));
        db.swaps = db.swaps.filter(w => !set.has(w.shift_id) && !set.has(w.swap_shift_id));
      } else {
        hit.forEach(s => { db.swaps.filter(w => ['open', 'accepted'].includes(w.status) && (w.shift_id === s.id || w.swap_shift_id === s.id)).forEach(w => (w.status = 'cancelled')); s.employee_id = null; });
      }
      Object.entries(per).forEach(([emp, l]) => notify(emp, l.length === 1 ? 'Dienst vervallen' : `${l.length} diensten vervallen`, l.length === 1 ? lbl(l[0]) : `Er zijn ${l.length} diensten van je uit het rooster gehaald. Tik om je rooster te bekijken.`, 'mijn'));
      const o = hit.filter(s => s.published && s.employee_id && s.date >= t).length;   // ook als de medewerker al uit dienst is
      if (action === 'open' && o) notifyTeam(`Open dienst${o > 1 ? 'en' : ''} beschikbaar`, `${o} open dienst${o > 1 ? 'en' : ''} in het rooster. Meld je aan!`, 'diensten', owners0.length === 1 ? owners0[0] : undefined);
      save(); return hit.length;
    },
    async publish(from, to) {
      const upd = db.shifts.filter(s => s.date >= from && s.date <= to && !s.published);
      upd.forEach(s => (s.published = true));
      const per = {}; upd.filter(s => s.employee_id).forEach(s => (per[s.employee_id] = (per[s.employee_id] || 0) + 1));
      Object.entries(per).forEach(([emp, n]) => notify(emp, `Je rooster voor week ${weekNr(parse(from))} staat klaar`, `Je hebt ${n} nieuwe dienst${n > 1 ? 'en' : ''}. Tik om je rooster te bekijken.`, 'mijn'));
      const o = upd.filter(s => !s.employee_id).length;
      if (o) notifyTeam(`Open dienst${o > 1 ? 'en' : ''} beschikbaar`, `${o} open dienst${o > 1 ? 'en' : ''} in week ${weekNr(parse(from))}. Meld je aan!`, 'diensten');
      save();
    },
    async mailRoster(from, to, ids) { return { sent: ids.length, failed: [], demo: true }; },
    // --- prikbord
    async announcements() {
      db.announcements ||= []; db.annReads ||= [];
      return { list: clone(db.announcements).sort((a, b) => (b.pinned - a.pinned) || b.created_at.localeCompare(a.created_at)), reads: clone(db.annReads.filter(r => isMgr() || r.employee_id === mem)) };
    },
    async saveAnnouncement(a) {
      if (!isMgr()) throw new Error('Alleen de directie kan mededelingen plaatsen.');
      db.announcements ||= [];
      if (a.id) Object.assign(db.announcements.find(x => x.id === a.id), a, { updated_at: new Date().toISOString() });
      else { const n = { pinned: false, ...a, id: uid(), created_by: mem, created_at: new Date().toISOString() }; db.announcements.push(n); notifyTeam('📣 ' + n.title, (n.body || 'Nieuwe mededeling op het prikbord').slice(0, 140), 'mededelingen', mem); }
      save();
    },
    async deleteAnnouncement(id) { db.announcements = db.announcements.filter(x => x.id !== id); db.annReads = (db.annReads || []).filter(r => r.announcement_id !== id); save(); },
    async markAnnRead(id) { db.annReads ||= []; if (!db.annReads.some(r => r.announcement_id === id && r.employee_id === mem)) db.annReads.push({ announcement_id: id, employee_id: mem, read_at: new Date().toISOString() }); save(); },
    async uploadAttachment(file) {
      if (file.size > 1.5e6) throw new Error('In de demo kunnen alleen bestanden tot 1,5 MB.');
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const path = 'demo/' + uid(); db.files ||= {}; db.files[path] = data; save();
      return { path, name: file.name, type: file.type };
    },
    async attachmentUrl(path) { return (db.files || {})[path] || ''; },
    async documents() { const v = db.docViewers || {}; return clone(DEMO_DOCS).map(d => ({ ...d, viewer_ids: v[d.slug] || [] })).filter(d => isMgr() || d.viewer_ids.includes(S.me.id)); },
    // ---- offertes en facturen (demo): zelfde regels als de database
    async quotePresets() { if (!canPlan()) return []; db.qpresets ||= OFF_PRESETS0.map((x, i) => ({ id: uid(), name: x[0], price: x[1], vat: x[2], sort: i })); return clone(db.qpresets).sort((a, b) => a.sort - b.sort); },
    async saveQuotePresets(list) { if (!isMgr()) throw new Error('Geen rechten'); db.qpresets = list.filter(x => x.name).map((x, i) => ({ id: x.id || uid(), name: x.name, price: x.price, vat: x.vat === 21 ? 21 : 9, sort: i })); save(); },
    async quotes() { if (!canPlan()) return []; return clone(db.quotes ||= []); },
    async invoices() { if (!canPlan()) return []; return clone(db.invoices ||= []); },
    async saveQuote(q) {
      if (!canPlan()) throw new Error('Geen rechten'); db.quotes ||= [];
      const v = offPick(q, OFF_QF), now = new Date().toISOString();
      if (q.id) {
        const o = db.quotes.find(x => x.id === q.id); if (!o) throw new Error('Offerte niet gevonden.');
        if (o.status !== 'concept') throw new Error('Alleen een concept kun je aanpassen. Zet de offerte eerst terug naar concept.');
        Object.assign(o, v, { updated_at: now }); save(); return clone(o);
      }
      v.datum ||= todayIso(); v.geldig ||= offPlus(v.datum, 14);
      const y = v.datum.slice(0, 4), n = Math.max(0, ...db.quotes.filter(x => x.nr.startsWith(`OFF-${y}-`)).map(x => +x.nr.slice(-3))) + 1;
      const o = { id: uid(), nr: `OFF-${y}-${String(n).padStart(3, '0')}`, status: 'concept', invoice_id: null, created_by: mem, created_at: now, updated_at: now, ...v };
      db.quotes.push(o); save(); return clone(o);
    },
    async deleteQuote(id) { const o = (db.quotes || []).find(x => x.id === id); if (!canPlan() || !o) throw new Error('Geen rechten'); if (o.status !== 'concept') throw new Error('Alleen een concept kun je verwijderen.'); db.quotes = db.quotes.filter(x => x.id !== id); save(); },
    async setQuoteStatus(id, st) {
      const o = (db.quotes || []).find(x => x.id === id); if (!canPlan() || !o) throw new Error('Geen rechten');
      if (o.status === 'gefactureerd') throw new Error('Van deze offerte is al een factuur gemaakt.');
      if (!['concept', 'verstuurd', 'akkoord', 'afgewezen'].includes(st)) throw new Error('Maak de factuur met de knop bij de offerte.');
      o.status = st; save();
    },
    async saveInvoice(i) {
      if (!canPlan()) throw new Error('Geen rechten'); db.invoices ||= [];
      const v = offPick(i, OFF_IF), now = new Date().toISOString();
      if (i.id) {
        const o = db.invoices.find(x => x.id === i.id); if (!o) throw new Error('Factuur niet gevonden.');
        if (o.status !== 'concept') throw new Error('Een definitieve factuur kun je niet meer wijzigen. Maak een creditfactuur.');
        Object.assign(o, v, { updated_at: now }); save(); return clone(o);
      }
      v.datum ||= todayIso();
      const o = { id: uid(), nr: null, status: 'concept', credit_of: null, quote_id: null, created_by: mem, created_at: now, updated_at: now, finalized_at: null, finalized_by: null, paid_at: null, ...v };
      db.invoices.push(o); save(); return clone(o);
    },
    async deleteInvoice(id) { const o = (db.invoices || []).find(x => x.id === id); if (!canPlan() || !o) throw new Error('Geen rechten'); if (o.status !== 'concept') throw new Error('Een definitieve factuur kun je niet verwijderen. Maak een creditfactuur.'); db.invoices = db.invoices.filter(x => x.id !== id); save(); },
    async finalizeInvoice(id) {
      const o = (db.invoices || []).find(x => x.id === id); if (!canPlan() || !o) throw new Error('Factuur niet gevonden.');
      if (o.status !== 'concept') throw new Error(`Deze factuur is al definitief (nummer ${o.nr}).`);
      if (!String(o.klant || '').trim()) throw new Error('Vul eerst in voor wie de factuur is.');
      if (!o.lines.some(l => l.h == null && l.n)) throw new Error('Zet eerst minstens één regel op de factuur.');
      o.nr = Math.max(Number(db.settings.invoice_start) || 1007, Math.max(0, ...db.invoices.map(x => x.nr || 0)) + 1); o.status = 'definitief'; o.finalized_at = new Date().toISOString(); o.finalized_by = mem; o.vervaldatum ||= offPlus(o.datum, 14);
      save(); return o.nr;
    },
    async setInvoicePaid(id, paid) {
      const o = (db.invoices || []).find(x => x.id === id); if (!o) throw new Error('Factuur niet gevonden.');
      if (!isMgr()) throw new Error('Alleen de directie zet een factuur op betaald.');
      if (o.status === 'concept') throw new Error('Gebruik de knop Definitief maken.');
      o.status = paid ? 'betaald' : 'definitief'; o.paid_at = paid ? new Date().toISOString() : null; save();
    },
    async quoteToInvoice(id) {
      const q = (db.quotes || []).find(x => x.id === id); if (!canPlan() || !q) throw new Error('Offerte niet gevonden.');
      if (q.invoice_id) throw new Error('Van deze offerte is al een factuur gemaakt.');
      const now = new Date().toISOString(); db.invoices ||= [];
      const o = { id: uid(), nr: null, status: 'concept', credit_of: null, quote_id: q.id, klant: q.klant, tav: q.tav, adres: q.adres, pc: q.pc, mail: q.mail, datum: todayIso(), leverdatum: q.event_date, vervaldatum: offPlus(todayIso(), 14), kenmerk: 'Offerte ' + q.nr, boekingsregel: '', kassabon: '', lines: clone(q.lines), created_by: mem, created_at: now, updated_at: now, finalized_at: null, finalized_by: null, paid_at: null };
      db.invoices.push(o); q.status = 'gefactureerd'; q.invoice_id = o.id; save(); return o.id;
    },
    async creditInvoice(id) {
      const i = (db.invoices || []).find(x => x.id === id); if (!canPlan() || !i) throw new Error('Factuur niet gevonden.');
      if (i.status === 'concept') throw new Error('Een concept kun je gewoon aanpassen of verwijderen.');
      if (i.credit_of) throw new Error('Dit is zelf een creditfactuur.');
      const now = new Date().toISOString();
      const o = { id: uid(), nr: null, status: 'concept', credit_of: i.id, quote_id: null, klant: i.klant, tav: i.tav, adres: i.adres, pc: i.pc, mail: i.mail, datum: todayIso(), leverdatum: i.leverdatum, vervaldatum: offPlus(todayIso(), 14), kenmerk: 'Creditfactuur bij factuur ' + i.nr, boekingsregel: i.boekingsregel, kassabon: '', lines: i.lines.map(l => (l.h != null ? { ...l } : { ...l, q: -offNum(l.q) })), created_by: mem, created_at: now, updated_at: now, finalized_at: null, finalized_by: null, paid_at: null };
      db.invoices.push(o); save(); return o.id;
    },
    async menuCards() { if (!db.menuCards) { db.menuCards = DEFAULT_CARDS.map((c, i) => ({ id: uid(), sort: i, ...c, updated_at: new Date(Date.now() - 30 * 864e5).toISOString() })); save(); } return clone(db.menuCards).sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title)); },
    async saveMenuCard(c) {
      if (!isMgr()) throw new Error('Alleen de directie kan dit');
      db.menuCards ||= [];
      const row = { ...c, updated_at: new Date().toISOString(), updated_by: mem };
      if (c.id) Object.assign(db.menuCards.find(x => x.id === c.id), row); else db.menuCards.push({ sort: db.menuCards.length, ...row, id: uid() });
      save();
    },
    async setMenuAllergens(cardId, key, codes, conf) {
      if (!isMgr()) throw new Error('Alleen de directie kan allergenen vastleggen.');
      const c = (db.menuCards || []).find(x => x.id === cardId); if (!c) throw new Error('Kaart niet gevonden.');
      c.allergens ||= {};
      const v = { codes: [...new Set(codes)].filter(k => ALGL[k]).sort(), ok: !!conf, by: S.me.name, at: new Date().toISOString() };
      c.allergens[algKey(key)] = v; save(); return v;
    },
    async deleteMenuCard(id) { const c = (db.menuCards || []).find(x => x.id === id); db.menuCards = (db.menuCards || []).filter(x => x.id !== id); if (c && db.files) delete db.files[c.file_path]; save(); },
    async attachmentBlob(path) { if (path.startsWith('static:')) return staticBlob(path); const d = (db.files || {})[path]; if (!d) throw new Error('Bestand niet gevonden'); return (await fetch(d)).blob(); },
    async deleteAttachment(path) { if (db.files) { delete db.files[path]; save(); } },
    async renotifyAnnouncement(id) {
      const a = db.announcements.find(x => x.id === id); db.annReads = (db.annReads || []).filter(r => r.announcement_id !== id);
      notifyTeam('📣 ' + a.title, (a.body || 'Bijgewerkte mededeling op het prikbord').slice(0, 140), 'mededelingen', mem); save();
    },
    async teamCosts(from, to) {
      if (!canPlan()) throw new Error('Alleen voor directie en shiftleaders');
      return teamCostsOf(db, from, to);
    },
    async revenue(from, to) { db.revenue ||= {}; if (!canPlan()) return []; return Object.values(db.revenue).filter(d => d.date >= from && d.date <= to).map(clone); },
    async saveRevenue(date, patch) {
      if (!canPlan()) throw new Error('Alleen de directie en shiftleaders kunnen omzet invullen.');
      db.revenue ||= {}; const cur = { date, forecast: null, actual: null, ...(db.revenue[date] || {}), ...patch };
      if (cur.forecast == null && cur.actual == null) delete db.revenue[date]; else db.revenue[date] = cur; save();
    },
    async dayInfo(from, to) { db.dayinfo ||= {}; return Object.values(db.dayinfo).filter(d => d.date >= from && d.date <= to).map(clone); },
    async saveDay(date, guests) { db.dayinfo ||= {}; if (guests == null) delete db.dayinfo[date]; else db.dayinfo[date] = { date, guests }; save(); },
    async vapidKey() { return ''; },
    async resetCalendarToken() { return uid(); },
    async requests() {
      return clone(db.requests.filter(r => canPlan() || r.employee_id === mem)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    // --- lijsten
    async checklists() { return clone(db.checklists).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)); },
    async saveChecklist(c) {
      if (!canPlan()) throw new Error('Geen rechten');
      if (c.id) Object.assign(db.checklists.find(x => x.id === c.id), c); else db.checklists.push({ active: true, ...c, id: uid() });
      save();
    },
    async ticks(periods) { return clone(db.ticks.filter(t => !t.removed_at && periods.includes(t.period))); },
    async ticksSince(from) { return clone(db.ticks.filter(t => !t.removed_at && t.at.slice(0, 10) >= from)); },
    async tick(t) {
      const l = db.checklists.find(x => x.id === t.checklist_id), it = l?.items.find(x => x.id === t.item_id && !x.removed);
      if (!l || l.active === false) throw new Error('Deze lijst is niet actief.');
      if (!it) throw new Error('Onbekend onderdeel van de lijst.');
      t = { ...t, period: periodOf(l.moment, bizToday()) };   // zoals de server: altijd de huidige periode
      if (db.ticks.some(x => !x.removed_at && x.checklist_id === t.checklist_id && x.period === t.period && x.item_id === t.item_id)) throw Object.assign(new Error('duplicate'), { code: '23505' });
      let flagged = false;
      if (l.kind === 'temp') {
        if (t.value == null) throw new Error('Vul een temperatuur in.');
        flagged = (it.max != null && t.value > it.max) || (it.min != null && t.value < it.min);
        if (flagged) leads().filter(e => e.id !== mem).forEach(e => notify(e.id, it.max != null && t.value > it.max ? '🌡️ Temperatuur te hoog' : '🌡️ Temperatuur te laag', `${it.label}: ${t.value} °C (norm ${it.max != null ? 'max ' + it.max : 'min ' + it.min} °C), gemeten door ${fname(mem)}${t.note ? '. Actie: ' + t.note : '.'}`, 'lijsten'));
      }
      db.ticks.push({ ...t, id: uid(), employee_id: mem, at: new Date().toISOString(), flagged, value: t.value ?? null, note: t.note || null, removed_at: null, removed_by: null });
      save();
    },
    async untick(id) {
      const t = db.ticks.find(x => x.id === id && !x.removed_at); if (!t) throw new Error('Dit vinkje bestaat niet (meer).');
      const l = db.checklists.find(x => x.id === t.checklist_id);
      if (!canPlan() && (t.employee_id !== mem || t.flagged || t.period !== periodOf(l.moment, bizToday()))) throw new Error('Dit vinkje kan alleen de leiding nog weghalen.');
      Object.assign(t, { removed_at: new Date().toISOString(), removed_by: mem }); save();
    },
    async logs(from, to, openOnly) {
      return clone(db.logs.filter(x => (canPlan() || x.employee_id === mem) && iso(new Date(x.at)) >= from && iso(new Date(x.at)) <= to && (!openOnly || (x.kind === 'melding' && !x.resolved_at)))).sort((a, b) => b.at.localeCompare(a.at));
    },
    async addLog(kind, data) {
      const t = data.temp === '' || data.temp == null ? null : Number(data.temp);
      const mx = { vis: 2, vlees: 4, diepvries: -15, droog: null }[data.cat] ?? (data.cat === 'droog' ? null : 7), tr = data.terug === '' || data.terug == null ? null : Number(data.terug);
      const flagged = kind === 'melding' || (kind === 'ontvangst' && (data.ok === false || (t != null && mx != null && t > mx))) || (kind === 'kern' && ((t != null && t < 75) || (tr != null && tr > 7)));
      db.logs.push({ id: uid(), kind, data, employee_id: mem, at: new Date().toISOString(), flagged, resolved_at: null, resolved_by: null, resolution: null });
      const title = kind === 'melding' ? ({ incident: '⚠️ Incident gemeld', klacht: '💬 Klacht gemeld' }[data.soort] || '🔧 Gebrek gemeld') : kind === 'kern' ? '🌡️ Kerntemperatuur te laag' : '📦 Levering afgekeurd of te warm';
      if (flagged) leads().filter(e => e.id !== mem).forEach(e => notify(e.id, title, `${kind === 'melding' ? (data.tekst || '').slice(0, 120) : (data.product || data.leverancier || '')} (${fname(mem)})`, 'lijsten'));
      save();
    },
    async resolveLog(id, resolution) {
      if (!canPlan()) throw new Error('Geen rechten');
      const x = db.logs.find(y => y.id === id); if (!x || x.resolved_at) return;
      Object.assign(x, { resolved_at: new Date().toISOString(), resolved_by: mem, resolution }); save();
    },
    async rulesAcks() { db.rulesAcks ||= []; return clone(db.rulesAcks.filter(r => isMgr() || r.employee_id === mem)); },
    async clockedToday() {
      if (!canPlan()) return [];
      const lim = Date.now() - 20 * 3600e3;
      return clone(db.entries.filter(x => new Date(x.clock_in).getTime() > lim && (!x.clock_out || tDate(x.clock_in) === todayIso())).map(x => ({ employee_id: x.employee_id, clock_in: x.clock_in, clock_out: x.clock_out, on_break: !!x.break_started_at })));
    },
    async ackRules() {
      db.rulesAcks ||= []; const v = db.settings.rules_version || 1;
      if (!db.rulesAcks.some(r => r.employee_id === mem && r.version === v)) db.rulesAcks.push({ employee_id: mem, version: v, at: new Date().toISOString() });
      save();
    },
    async bumpRules() {
      if (!isMgr()) throw new Error('Alleen de directie kan dit');
      db.settings.rules_version = (db.settings.rules_version || 1) + 1;
      db.employees.filter(e => e.active !== false && e.role !== 'manager').forEach(e => notify(e.id, '📘 Afspraken bijgewerkt', 'Lees de nieuwe afspraken en tik op Gelezen en akkoord.', 'mijn'));
      save();
    },
    async sickRecover(id) {
      const r = db.requests.find(x => x.id === id && x.employee_id === mem && x.type === 'ziek'); if (!r) throw new Error('Ziekmelding niet gevonden'); if (r.recovered_at || r.status === 'rejected') return;
      const t = todayIso(); if (r.open_end || r.end_date > t) r.end_date = r.start_date > t ? r.start_date : t; r.open_end = false; r.recovered_at ||= new Date().toISOString();
      db.employees.filter(e => ['manager', 'planner'].includes(e.role) && e.active !== false && e.id !== mem).forEach(e => notify(e.id, 'Weer beter', `${fname(mem)} is weer beter en kan weer werken.`, e.role === 'manager' ? 'aanvragen:verlof' : 'planning'));
      save();
    },
    async saveRequest(r) {
      if (!isMgr() && r.type === 'ziek' && r.start_date < iso(addDays(new Date(), -1))) throw new Error('Je kunt je niet met terugwerkende kracht ziek melden. Neem contact op met de leiding.');
      db.requests.push({ ...r, id: uid(), status: 'pending', manager_note: null, created_at: new Date().toISOString() });
      const per = `${fmtShort(r.start_date)}${r.end_date !== r.start_date ? ' t/m ' + fmtShort(r.end_date) : ''}`;
      if (r.type === 'ziek') db.employees.filter(e => ['manager', 'planner'].includes(e.role) && e.active !== false && e.id !== r.employee_id).forEach(e => notify(e.id, 'Ziekmelding', `${fname(r.employee_id)} heeft zich ziek gemeld: ${per}`, e.role === 'manager' ? 'aanvragen:verlof' : 'planning'));
      else notifyMgrs('Nieuwe aanvraag', `${fname(r.employee_id)}: ${REQ[r.type]} ${per}`, 'aanvragen:verlof');
      save();
    },
    async decideRequest(id, status, note, hours) {
      const r = db.requests.find(x => x.id === id);
      if (r.status !== status) r.cancel_asked_at = null;
      Object.assign(r, { status, manager_note: note || null, decided_at: new Date().toISOString() });
      if (hours !== undefined) r.leave_hours = hours;
      if (status !== 'pending') notify(r.employee_id, `Aanvraag ${status === 'approved' ? 'goedgekeurd' : 'afgewezen'}`, `${REQ[r.type]} ${fmtShort(r.start_date)}${note ? ' — ' + note : ''}`, 'aanvragen');
      else notify(r.employee_id, 'Aanvraag weer in behandeling', `${REQ[r.type]} ${fmtShort(r.start_date)} wordt opnieuw beoordeeld.`, 'aanvragen');
      save();
    },
    // --- open diensten
    async applications() { return clone(db.applications.filter(a => canPlan() || a.employee_id === mem)); },
    async openApply(shiftId) {
      const s = shiftById(shiftId);
      if (!s || s.employee_id || !s.published || s.date < todayIso()) throw new Error('Deze dienst is niet (meer) open.');
      const a = db.applications.find(x => x.shift_id === shiftId && x.employee_id === mem);
      if (a) a.status = 'pending'; else db.applications.push({ id: uid(), shift_id: shiftId, employee_id: mem, status: 'pending', created_at: new Date().toISOString() });
      notifyMgrs('Aanmelding open dienst', `${fname(mem)} wil ${lbl(s)} werken`, 'aanvragen:open');
      save();
    },
    async openWithdraw(shiftId) { db.applications = db.applications.filter(a => !(a.shift_id === shiftId && a.employee_id === mem && a.status === 'pending')); save(); },
    async openAssign(shiftId, emp) {
      if (!canPlan()) throw new Error('Alleen de directie of een shiftleader kan toewijzen.');
      if (!db.employees.some(e => e.id === emp && e.active !== false)) throw new Error('Deze medewerker is niet (meer) actief.');
      const s = shiftById(shiftId);
      if (!s || s.employee_id) throw new Error('Deze dienst is al toegewezen.');
      s.employee_id = emp;
      db.applications.filter(a => a.shift_id === shiftId).forEach(a => { a.status = a.employee_id === emp ? 'accepted' : 'rejected'; if (a.employee_id !== emp) notify(a.employee_id, 'Open dienst vergeven', `${lbl(s)} is aan een collega gegeven.`, 'diensten'); });
      notify(emp, 'Open dienst is van jou', lbl(s), 'mijn');
      save();
    },
    // --- ruilen
    async swaps() { return clone(db.swaps.filter(w => canPlan() || w.from_employee === mem || w.to_employee === mem || w.taken_by === mem || (!w.to_employee && w.status === 'open'))); },
    async swapOffer({ shift_id, to_employee, swap_shift_id, note }) {
      const s = shiftById(shift_id);
      if (!s || s.employee_id !== mem || !s.published || s.date < todayIso()) throw new Error('Je kunt alleen je eigen, komende diensten aanbieden.');
      if (swap_shift_id) { const b = shiftById(swap_shift_id); if (!to_employee || !b || b.employee_id !== to_employee || !b.published || b.date < todayIso()) throw new Error('Je kunt alleen ruilen tegen een komende dienst van de gekozen collega.'); }
      if (db.swaps.some(w => w.shift_id === shift_id && ['open', 'accepted'].includes(w.status))) throw new Error('Voor deze dienst loopt al een verzoek.');
      db.swaps.push({ id: uid(), shift_id, from_employee: mem, to_employee: to_employee || null, swap_shift_id: swap_shift_id || null, taken_by: null, note: (note || '').trim() || null, manager_note: null, status: 'open', created_at: new Date().toISOString() });
      if (!to_employee) notifyTeam('Dienst aangeboden', `${fname(mem)} biedt ${lbl(s)} aan. Wil jij hem overnemen?`, 'diensten', mem);
      else if (swap_shift_id) notify(to_employee, 'Ruilverzoek', `${fname(mem)} wil ${lbl(s)} ruilen tegen jouw ${lbl(shiftById(swap_shift_id))}`, 'diensten');
      else notify(to_employee, 'Dienst aangeboden', `${fname(mem)} vraagt of jij ${lbl(s)} wilt overnemen`, 'diensten');
      save();
    },
    async swapRespond(id, accept) {
      const w = db.swaps.find(x => x.id === id);
      if (!w || w.status !== 'open') throw new Error('Dit verzoek is niet meer open.');
      if (w.from_employee === mem || (w.to_employee && w.to_employee !== mem)) throw new Error('Dit verzoek is niet voor jou.');
      const s = shiftById(w.shift_id);
      const started = x => x && new Date(parse(x.date).getTime() + mins(x.start_time) * 60e3) <= new Date();
      if (accept && started(s)) throw new Error('Deze dienst is al begonnen of geweest.');
      if (accept && w.swap_shift_id && started(shiftById(w.swap_shift_id))) throw new Error('De dienst waartegen geruild wordt is al begonnen of geweest.');
      if (!accept) { if (!w.to_employee) return; w.status = 'rejected'; notify(w.from_employee, 'Verzoek geweigerd', `${fname(mem)} kan ${lbl(s)} niet overnemen`, 'diensten'); return save(); }
      w.status = 'accepted'; w.taken_by = mem;
      if (db.settings.swap_needs_approval !== false) {
        notify(w.from_employee, 'Collega gevonden', `${fname(mem)} neemt ${lbl(s)} over. Wacht op goedkeuring van de leiding.`, 'diensten');
        notifyMgrs('Ruil ter goedkeuring', `${fname(w.from_employee)} → ${fname(mem)}: ${lbl(s)}`, 'aanvragen:ruilen');
      } else {
        swapExec(w);
        notify(w.from_employee, 'Ruil geregeld', `${fname(mem)} neemt ${lbl(s)} over.`, 'mijn');
        notifyMgrs('Dienst geruild', `${fname(w.from_employee)} → ${fname(mem)}: ${lbl(s)}`, 'planning');
      }
      save();
    },
    async swapDecide(id, approve, note) {
      if (!canPlan()) throw new Error('Alleen de directie of een shiftleader kan ruilen goedkeuren.');
      const w = db.swaps.find(x => x.id === id);
      if (!w || w.status !== 'accepted') throw new Error('Dit verzoek wacht niet op goedkeuring.');
      if (!isMgr() && [w.from_employee, w.taken_by].includes(mem)) throw new Error('Je eigen ruil wordt door iemand anders goedgekeurd.');
      const s = shiftById(w.shift_id), L = lbl(s);
      if (approve) { swapExec(w); w.manager_note = note || null; notify(w.from_employee, 'Ruil goedgekeurd', `${L} is overgenomen door ${fname(w.taken_by)}`, 'mijn'); notify(w.taken_by, 'Ruil goedgekeurd', `${L} staat nu in jouw rooster`, 'mijn'); }
      else { w.status = 'rejected'; w.manager_note = note || null; [w.from_employee, w.taken_by].forEach(e => notify(e, 'Ruil afgewezen', L + (note ? ' — ' + note : ''), 'diensten')); }
      save();
    },
    async swapCancel(id) {
      const w = db.swaps.find(x => x.id === id);
      if (!w || w.from_employee !== mem || !['open', 'accepted'].includes(w.status)) throw new Error('Dit verzoek kun je niet (meer) intrekken.');
      w.status = 'cancelled'; notify(w.taken_by || w.to_employee, 'Verzoek ingetrokken', `${fname(mem)} heeft het verzoek ingetrokken.`, 'diensten');
      save();
    },
    // --- beschikbaarheid
    async availability(from, to) { return clone(db.availability.filter(a => a.date >= from && a.date <= to && (canPlan() || a.employee_id === mem))); },
    async saveAvailability(rows) {
      const dates = rows.map(r => r.date);
      db.availability = db.availability.filter(a => !(a.employee_id === mem && dates.includes(a.date)));
      rows.filter(r => r.kind).forEach(r => db.availability.push({ employee_id: mem, date: r.date, kind: r.kind, from_time: r.kind === 'tijden' ? r.from_time : null, to_time: r.kind === 'tijden' ? r.to_time : null, note: r.note || null }));
      save();
    },
    // --- meldingen
    async notifications() { return clone(db.notifications.filter(n => n.employee_id === mem)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 60); },
    async markRead(ids) { const t = new Date().toISOString(); db.notifications.forEach(n => { if (n.employee_id === mem && !n.read_at && (!ids || ids.includes(n.id))) n.read_at = t; }); save(); },
    async savePushSub() { /* demo: niets */ },
    async pushTest() { notify(mem, 'Testmelding', 'Zie je dit als melding op je telefoon? Dan werken de pushmeldingen op dit toestel.', ''); save(); },
    async deleteRequest(id) { db.requests = db.requests.filter(r => r.id !== id); save(); },
    async askCancelLeave(id) {
      const r = db.requests.find(x => x.id === id);
      if (!r || r.employee_id !== mem || r.status !== 'approved' || r.type === 'ziek') throw new Error('Alleen goedgekeurd verlof kun je laten intrekken.');
      if (r.end_date < todayIso()) throw new Error('Dit verlof is al voorbij.');
      if (r.cancel_asked_at) throw new Error('Je hebt dit al gevraagd. De directie beslist.');
      r.cancel_asked_at = new Date().toISOString();
      notifyMgrs('Verlof intrekken?', `${fname(r.employee_id)} wil ${REQ[r.type].toLowerCase()} ${fmtShort(r.start_date)} intrekken`, 'aanvragen:verlof'); save();
    },
    async withdrawLeave(id, keep, hours) {
      if (!isMgr()) throw new Error('Alleen de directie kan verlof intrekken.');
      const r = db.requests.find(x => x.id === id); if (!r || r.status !== 'approved' || r.type === 'ziek') throw new Error('Alleen goedgekeurd verlof kan worden ingetrokken.');
      const t = todayIso(), uren = ['vakantie', 'vrij'].includes(r.type) ? ' De uren staan weer op je saldo.' : '';
      if (keep) { r.cancel_asked_at = null; notify(r.employee_id, 'Verlof blijft staan', `${REQ[r.type]} ${fmtShort(r.start_date)} blijft staan.`, 'aanvragen'); }
      else if (r.end_date < t) throw new Error('Dit verlof is al voorbij en kan niet meer worden ingetrokken.');
      else if (r.start_date < t) {
        const tot = daysBetween(r.start_date, r.end_date), had = daysBetween(r.start_date, iso(addDays(parse(t), -1)));
        if (r.leave_hours != null) r.leave_hours = hours != null ? Math.min(r.leave_hours, Math.max(0, Math.round(hours * 10) / 10)) : Math.round(r.leave_hours * had / tot * 10) / 10;
        r.end_date = iso(addDays(parse(t), -1)); r.cancel_asked_at = null;
        notify(r.employee_id, 'Verlof ingetrokken', `${REQ[r.type]} ${fmtShort(r.start_date)}: het deel vanaf vandaag is ingetrokken.${uren}`, 'aanvragen');
      } else { db.requests = db.requests.filter(x => x.id !== id); notify(r.employee_id, 'Verlof ingetrokken', `${REQ[r.type]} ${fmtShort(r.start_date)} is ingetrokken.${uren}`, 'aanvragen'); }
      save();
    },
    // --- klokken
    async settings() {
      if (!S.me || canPlan()) return clone(db.settings);
      const st = clone(db.settings);   // zelfde als staff_settings() in de database
      ['wifi_ips', 'goal_labor_pct', 'goal_productivity', 'goal_cost_hour', 'pct_avond', 'pct_nacht', 'pct_zondag', 'pct_feestdag', 'pct_vakantiegeld', 'pct_werkgever', 'staffing', 'guest_ratios', 'mail_on_publish', 'plan_rules'].forEach(k => delete st[k]);
      st.has_wifi = !!(db.settings.wifi_ips || []).length;
      return st;
    },
    async saveSettings(st) {
      const before = { settings: clone(db.settings), emps: clone(db.employees) };
      Object.assign(db.settings, st);
      if ('position_rights' in st) db.employees.forEach(e => { e.plan_mode = planModeOf(e); if (e.plan_mode === 'functie') e.role = effRole(e, st.position_rights || {}); });
      if (!db.employees.some(e => e.role === 'manager' && e.active !== false)) { db.settings = before.settings; db.employees = before.emps; throw new Error('Er moet altijd minstens één directielid overblijven.'); }
      save();
    },
    async registerWifi() { const ip = '84.12.34.56'; db.settings.wifi_ips = [...new Set([...(db.settings.wifi_ips || []), ip])]; save(); return ip; },
    async entries(from, to) {
      const a = new Date(parse(from)).toISOString(), b = addDays(parse(to), 1).toISOString();
      return clone(db.entries.filter(e => e.clock_in >= a && e.clock_in < b && (isMgr() || e.employee_id === mem))).sort((x, y) => x.clock_in.localeCompare(y.clock_in));
    },
    async openEntries() { return clone(db.entries.filter(e => !e.clock_out && (isMgr() || e.employee_id === mem))); },
    async clock(action, pos, reason, overtime) {
      const st = db.settings;
      const open = db.entries.find(e => e.employee_id === mem && !e.clock_out);
      const now = new Date().toISOString();
      let dist = null, flag = null, method = null;
      if (action === 'in' || action === 'uit') {
        const ip = S.demoLoc === 'wifi' ? '84.12.34.56' : '31.20.99.1';
        if ((st.wifi_ips || []).includes(ip)) method = 'wifi';
        else {
          if (!pos || st.lat == null) flag = 'geen_locatie';
          else { dist = Math.round(distanceM(st.lat, st.lng, pos.lat, pos.lng)); if (dist - Math.min(pos.accuracy || 0, 100) > st.radius_m) flag = 'buiten_locatie'; else method = 'gps'; }
          if (flag && (!st.allow_override || !(reason || '').trim())) throw Object.assign(new Error(flag === 'geen_locatie' ? ((st.wifi_ips || []).length ? 'Je zit niet op de wifi van de zaak en je locatie is onbekend. Verbind met de wifi of zet locatievoorzieningen aan.' : 'Locatie onbekend. Zet locatievoorzieningen aan om te klokken.') : `Je bent ${dist} meter van de werklocatie. Klokken kan alleen op locatie.`), { code: 'LC001' });
        }
      }
      const r = (reason || '').trim() || null;
      if (action === 'in') {
        if (open) throw new Error('Je bent al ingeklokt.');
        db.entries.push({ id: uid(), employee_id: mem, clock_in: now, clock_out: null, break_minutes: 0, break_started_at: null, in_method: method, in_distance_m: dist, out_distance_m: null, flags: flag ? ['in_' + flag] : [], reason: r, status: 'open', manager_note: null, edited: false });
      } else {
        if (!open) throw new Error('Je bent niet ingeklokt.');
        const brk = () => (open.break_started_at ? Math.round((Date.now() - new Date(open.break_started_at)) / 60000) : 0);
        if (action === 'pauze_start') { if (open.break_started_at) throw new Error('Pauze loopt al.'); open.break_started_at = now; }
        else if (action === 'pauze_eind') { if (!open.break_started_at) throw new Error('Er loopt geen pauze.'); open.break_minutes += brk(); open.break_started_at = null; }
        else { open.break_minutes += brk(); open.break_started_at = null; open.clock_out = now; open.out_distance_m = dist; open.out_method = method; if (flag) open.flags.push('uit_' + flag); if (r) open.reason = [open.reason, r].filter(Boolean).join(' / '); open.status = 'pending'; const ot = (overtime || '').trim(); open.overtime_status = ot ? 'requested' : null; open.overtime_reason = ot || null; }
      }
      save();
    },
    async saveEntry(e) {
      if (e.id) { const cur = db.entries.find(x => x.id === e.id), old = { ...cur }; Object.assign(cur, e, { edited: true }); if (old.corr_status === 'requested' && ['status', 'clock_in', 'clock_out', 'break_minutes', 'break_set'].some(k => String(old[k] ?? '') !== String(cur[k] ?? ''))) cur.corr_status = 'closed'; audit('time_entries', cur.id, 'update', old, { ...cur }); }
      else { const row = { id: uid(), break_started_at: null, in_distance_m: null, out_distance_m: null, flags: ['handmatig'], reason: null, ...e, edited: true }; db.entries.push(row); audit('time_entries', row.id, 'insert', null, row); }
      save();
    },
    async deleteEntry(id) { const old = db.entries.find(e => e.id === id); audit('time_entries', id, 'delete', old, null); db.entries = db.entries.filter(e => e.id !== id); save(); },
    async requestCorrection({ entry, shift, start, end, brk, reason }) {
      const r = (reason || '').trim(), a = new Date(start), b = new Date(end), now = Date.now(), pause = Math.max(0, Number(brk) || 0);
      if (r.length < 3) throw new Error('Schrijf kort op waarom de tijd niet klopt.');
      if (!(b > a)) throw new Error('De eindtijd moet na de begintijd liggen.');
      if (b - a > 16 * 3600e3) throw new Error('Een werkdag kan niet langer dan 16 uur zijn.');
      if (b.getTime() > now + 5 * 60e3) throw new Error('Je kunt geen tijd in de toekomst doorgeven.');
      if (a.getTime() < now - 8 * 864e5) throw new Error('Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.');
      if (pause > 180 || pause * 60e3 >= b - a) throw new Error('De pauze klopt niet.');
      const overlap = id => db.entries.some(t => t.employee_id === mem && t.id !== id && t.status !== 'rejected' && new Date(t.clock_in) < b && (t.clock_out ? new Date(t.clock_out) : new Date()) > a);
      const late = x => { const sh = matchShift(x, db.shifts.filter(y => y.employee_id === mem && y.published)); return sh && new Date(x.clock_out) - shiftWindow(sh)[1] > (db.settings.plan_margin_min ?? 5) * 60e3; };
      if (entry) {
        const e = db.entries.find(x => x.id === entry && x.employee_id === mem); if (!e) throw new Error('Registratie niet gevonden.');
        if (!e.clock_out) throw new Error('Je bent nog ingeklokt. Klok eerst uit.');
        if (e.status === 'rejected') throw new Error('Deze uren zijn afgekeurd. Vraag het de directie.');
        if (e.corr_status === 'requested') throw new Error('Je hebt voor deze registratie al een tijd doorgegeven. Wacht op de directie.');
        if (new Date(e.clock_in).getTime() < now - 8 * 864e5) throw new Error('Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.');
        if (Math.abs(a - new Date(e.clock_in)) > 12 * 3600e3) throw new Error('De nieuwe tijden horen niet bij deze registratie.');
        if (overlap(e.id)) throw new Error('Deze tijden overlappen met een andere registratie van je.');
        const old = { ...e }; Object.assign(e, { corr_in: a.toISOString(), corr_out: b.toISOString(), corr_break: pause, corr_reason: r, corr_status: 'requested', corr_at: new Date().toISOString(), corr_reopened: e.status === 'approved', status: 'pending' });
        audit('time_entries', e.id, 'update', old, { ...e });
      } else {
        const sh = db.shifts.find(x => x.id === shift && x.employee_id === mem && x.published); if (!sh) throw new Error('Dienst niet gevonden.');
        const [ws, we] = shiftWindow(sh);
        if (sh.date < iso(addDays(new Date(), -7)) || ws.getTime() > now) throw new Error('Dit kan alleen voor diensten van de afgelopen 7 dagen.');
        if (a < ws.getTime() - 3 * 3600e3 || a >= we || b <= ws) throw new Error(`Deze tijden horen niet bij die dienst (${hm(sh.start_time)}–${hm(sh.end_time)}).`);
        if (db.entries.some(t => t.employee_id === mem && matchShift(t, [sh])?.id === sh.id)) throw new Error('Voor deze dienst is al een registratie. Pas die aan met "Tijd klopt niet" of vraag het de directie.');
        if (overlap(null)) throw new Error('Je hebt voor deze tijd al een registratie. Pas die aan met "Tijd klopt niet".');
        const row = { id: uid(), employee_id: mem, clock_in: a.toISOString(), clock_out: b.toISOString(), break_minutes: pause, break_set: true, break_started_at: null, in_distance_m: null, out_distance_m: null, flags: ['zelf_ingevoerd'], reason: r, status: 'pending', manager_note: null, edited: true };
        if (late(row)) Object.assign(row, { overtime_status: 'requested', overtime_reason: r });
        db.entries.push(row); audit('time_entries', row.id, 'insert', null, row);
      }
      notifyMgrs('Werktijd doorgegeven', `${fname(mem)} geeft werktijden door voor ${a.toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit' })}: ${tHM(a)}–${tHM(b)}. Bekijk het bij Klokken.`, 'klokken', mem);
      db.employees.filter(e => e.role === 'planner' && e.active !== false && e.id !== mem).forEach(e => notify(e.id, 'Werktijd doorgegeven', `${fname(mem)} geeft werktijden door voor ${a.toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit' })}: ${tHM(a)}–${tHM(b)}. Bekijk het bij Klokken.`, 'klokken'));
      save();
    },
    async leadEntries(from, to) {
      if (!canPlan()) return [];
      const a = new Date(parse(from)).toISOString(), b = addDays(parse(to), 1).toISOString();
      return clone(db.entries.filter(e => e.clock_in >= a && e.clock_in < b)).map(e => { ['in_lat', 'in_lng', 'in_accuracy', 'out_lat', 'out_lng', 'out_accuracy', 'in_distance_m', 'out_distance_m'].forEach(k => delete e[k]); return e; }).sort((x, y) => x.clock_in.localeCompare(y.clock_in));
    },
    async leadDecide(id, status, note, ot, early) {
      if (!canPlan()) throw new Error('Geen rechten.');
      const e = db.entries.find(x => x.id === id); if (!e) throw new Error('Registratie niet gevonden.');
      if (!['approved', 'rejected'].includes(status) || (ot && !['approved', 'rejected'].includes(ot))) throw new Error('Ongeldige keuze.');
      if ((note || '').length > 300) throw new Error('De notitie is te lang.');
      if (e.employee_id === mem && !isMgr()) throw new Error('Je eigen uren keurt de directie goed.');
      if (!isMgr() && db.employees.find(x => x.id === e.employee_id)?.role === 'manager') throw new Error('Uren van de directie keurt de directie goed.');
      if (!e.clock_out) throw new Error('Deze medewerker is nog ingeklokt.');
      if (e.status !== 'pending') throw new Error('Deze registratie is al beoordeeld.');
      if (status === 'approved' && e.corr_status === 'requested') throw new Error('Beslis eerst over de doorgegeven tijd.');
      if (status === 'approved' && e.overtime_status === 'requested' && !ot) throw new Error('Kies met of zonder overuren.');
      const old = { ...e }; e.status = status; if (note) e.manager_note = note; if (ot && old.overtime_status === 'requested') e.overtime_status = ot; if (early != null && status === 'approved') e.early_ok = !!early;
      if (old.corr_status === 'requested') e.corr_status = 'closed';
      audit('time_entries', id, 'update', old, { ...e }); save();
    },
    async decideCorrection(id, okay, note) {
      if (!canPlan()) throw new Error('Alleen de directie of een shiftleader kan dit.');
      const e = db.entries.find(x => x.id === id); if (!e || e.corr_status !== 'requested') throw new Error('Er staat geen doorgegeven tijd open.');
      if (e.employee_id === mem && !isMgr()) throw new Error('Je eigen uren keurt de directie goed.');
      if (!isMgr() && db.employees.find(x => x.id === e.employee_id)?.role === 'manager') throw new Error('Uren van de directie keurt de directie goed.');
      const old = { ...e }, n = (note || '').trim() || null;
      if (okay) {
        if (e.status !== 'pending') throw new Error('Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.');
        if (db.entries.some(t => t.employee_id === e.employee_id && t.id !== e.id && t.status !== 'rejected' && new Date(t.clock_in) < new Date(e.corr_out) && (t.clock_out ? new Date(t.clock_out) : new Date()) > new Date(e.corr_in))) throw new Error('Deze tijden overlappen met een andere registratie.');
        Object.assign(e, { clock_in: e.corr_in, clock_out: e.corr_out, break_minutes: e.corr_break, break_set: true, break_started_at: null, corr_status: 'approved', corr_reopened: false, edited: true });
        const sh = matchShift(e, db.shifts.filter(y => y.employee_id === e.employee_id && y.published));
        const late = sh && new Date(e.clock_out) - shiftWindow(sh)[1] > (db.settings.plan_margin_min ?? 5) * 60e3;
        if (late && e.overtime_status !== 'approved') Object.assign(e, { overtime_status: 'requested', overtime_reason: e.overtime_reason || e.corr_reason });
        else if (!late && e.overtime_status === 'requested') Object.assign(e, { overtime_status: null, overtime_reason: null });
        notify(e.employee_id, 'Werktijd aangepast', `Je doorgegeven tijd is overgenomen: ${tHM(e.clock_in)}–${tHM(e.clock_out)}.`, 'mijn');
      } else {
        Object.assign(e, { corr_status: 'rejected', ...(e.corr_reopened ? { status: 'approved' } : {}), corr_reopened: false }); if (n) e.manager_note = n;
        notify(e.employee_id, 'Werktijd niet aangepast', n || 'Je doorgegeven tijd is niet overgenomen.', 'mijn');
      }
      audit('time_entries', e.id, 'update', old, { ...e }); save();
    },
    async setEntryStatus(id, status, note, ot, early) {
      const e = db.entries.find(x => x.id === id), old = { ...e };
      e.status = status; if (note !== undefined && note !== null) e.manager_note = note; if (ot) e.overtime_status = ot; if (early != null) e.early_ok = !!early;
      if (old.corr_status === 'requested' && status !== old.status) e.corr_status = 'closed';
      audit('time_entries', id, 'update', old, { ...e }); save();
    },
    async audit(rowId) { return clone(db.audit.filter(a => a.row_id === rowId)).sort((a, b) => b.at.localeCompare(a.at)); },
    // Automatische taken (in de echte versie: run_jobs() in de database, elke 15 min)
    async runJobs() {
      const now = Date.now(); db.reminders ||= {};
      db.requests.forEach(r => { if (r.type === 'ziek' && r.open_end && r.status !== 'rejected' && r.end_date < todayIso()) r.end_date = todayIso(); });
      let n = 0;
      db.entries.filter(e => !e.clock_out).forEach(e => {
        const sh = matchShift(e, db.shifts.filter(x => x.employee_id === e.employee_id && x.published));
        if (sh) {
          const pe = shiftWindow(sh)[1].getTime();
          if (now > pe + 4 * 3600000) {
            const old = { ...e };
            e.clock_out = new Date(Math.max(pe, new Date(e.clock_in).getTime() + 60000)).toISOString();
            if (e.break_started_at) { e.break_minutes += Math.max(0, Math.round((pe - new Date(e.break_started_at)) / 60000)); e.break_started_at = null; }
            e.flags = [...(e.flags || []), 'auto_uit']; e.status = 'pending';
            const m0 = mem; mem = null; audit('time_entries', e.id, 'update', old, { ...e }); mem = m0;
            notify(e.employee_id, 'Automatisch uitgeklokt', `Je stond 4 uur na het einde van je dienst nog ingeklokt en bent uitgeklokt op ${tHM(pe)} (einde dienst). Langer gewerkt of klopt de eindtijd niet? Geef het door bij Mijn uren via ‘Tijd klopt niet’.`, 'mijn');
            notifyMgrs('Registratie controleren', `${fname(e.employee_id)} was vergeten uit te klokken en is automatisch uitgeklokt op ${tHM(pe)}.`, 'klokken');
            n++;
          } else if (now > pe + 900000 && !db.reminders['u' + e.id]) {
            db.reminders['u' + e.id] = 1;
            notify(e.employee_id, 'Vergeet niet uit te klokken', `Je dienst eindigde om ${tHM(pe)}. Werk je langer door? Prima, klok uit zodra je klaar bent.`, 'mijn');
          }
        } else if (now > new Date(e.clock_in).getTime() + 16 * 3600000) {
          e.clock_out = new Date(new Date(e.clock_in).getTime() + 8 * 3600000).toISOString(); e.break_started_at = null;
          e.flags = [...(e.flags || []), 'auto_uit']; e.status = 'pending'; n++;
          notify(e.employee_id, 'Automatisch uitgeklokt', 'Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.', 'mijn');
          notifyMgrs('Registratie controleren', `${fname(e.employee_id)} stond langer dan 16 uur ingeklokt zonder dienst.`, 'klokken');
        }
      });
      db.shifts.filter(x => x.published && x.employee_id).forEach(x => {
        const st = shiftWindow(x)[0].getTime();
        if (st - now > 45 * 60000 && st - now < 75 * 60000 && !db.reminders['d' + x.id]) {
          db.reminders['d' + x.id] = 1;
          notify(x.employee_id, `Je dienst begint om ${hm(x.start_time)}`, lbl(x) + (x.position ? ' · ' + x.position : ''), 'mijn');
        }
      });
      // lijsten nog niet af: herinnering aan de shiftleader van dienst (zelfde regels als public.lists_reminders)
      const bd = iso(new Date(now - 5 * 3600e3)), dayShifts = db.shifts.filter(x => x.published && x.employee_id && x.date === bd);
      if (dayShifts.length) {
        const firstStart = Math.min(...dayShifts.map(x => shiftWindow(x)[0].getTime())), lastEnd = Math.max(...dayShifts.map(x => shiftWindow(x)[1].getTime()));
        const away = id => db.requests.some(r => r.employee_id === id && r.status !== 'rejected' && ['vakantie', 'vrij', 'onbeschikbaar', 'ziek'].includes(r.type) && !lvPart(r) && bd >= r.start_date && bd <= r.end_date);
        leads().filter(e => dayShifts.some(x => x.employee_id === e.id) && !away(e.id)).forEach(e => {
          const mine = dayShifts.filter(x => x.employee_id === e.id), st = Math.min(...mine.map(x => shiftWindow(x)[0].getTime())), en = Math.max(...mine.map(x => shiftWindow(x)[1].getTime()));
          ['opening', 'sluiting'].forEach(m => {
            const at = m === 'opening' ? Math.max(firstStart + 3600e3, st + 900e3) : Math.min(lastEnd, en) - 1800e3;
            if (now < at || now > at + 3 * 3600e3 || now > en + 1800e3 || db.reminders['l' + bd + m + e.id]) return;
            const open = db.checklists.filter(l => l.active !== false && (m === 'opening' ? l.moment === 'opening' : ['dag', 'sluiting'].includes(l.moment))
                && (!l.department || dayShifts.some(x => x.position === l.department)))
              .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
              .map(l => { const its = itemsOn(l, bd), done = its.filter(it => db.ticks.some(t => !t.removed_at && t.checklist_id === l.id && t.period === bd && t.item_id === it.id)).length; return { l, total: its.length, done }; })
              .filter(x => x.total && x.done < x.total);
            if (!open.length) return;
            db.reminders['l' + bd + m + e.id] = 1;
            notify(e.id, m === 'opening' ? 'Openingslijsten nog niet af' : 'Sluitingslijsten nog niet af', 'Nog open: ' + open.map(x => `${x.l.name} (${x.done} van ${x.total})`).join(', ') + '.', 'lijsten');
          });
        });
      }
      // niet ingeklokt 10 minuten na het begin van de dienst (zelfde regels als public.late_reminders)
      db.shifts.filter(x => x.published && x.employee_id).forEach(x => {
        const st = shiftWindow(x)[0].getTime();
        if (now - st < 10 * 60000 || now - st > 60 * 60000 || db.reminders['t' + x.id]) return;
        if (db.requests.some(r => r.employee_id === x.employee_id && r.status !== 'rejected' && ['vakantie', 'vrij', 'onbeschikbaar', 'ziek'].includes(r.type) && x.date >= r.start_date && x.date <= r.end_date && lvHits(r, x.start_time, x.end_time))) return;
        if (db.entries.some(e => e.employee_id === x.employee_id && new Date(e.clock_in).getTime() >= st - 3 * 3600e3 && new Date(e.clock_in).getTime() <= now && (!e.clock_out || new Date(e.clock_out).getTime() > st))) return;
        db.reminders['t' + x.id] = 1;
        let ls = leads().filter(e => e.id !== x.employee_id && db.shifts.some(y => y.published && y.employee_id === e.id && now >= shiftWindow(y)[0].getTime() - 30 * 60000 && now <= shiftWindow(y)[1].getTime()));
        if (!ls.length) ls = db.employees.filter(e => e.role === 'manager' && e.active !== false && e.id !== x.employee_id);
        ls.forEach(e => notify(e.id, `${fname(x.employee_id)} is nog niet ingeklokt`, `Dienst begon om ${hm(x.start_time)}${x.position ? ' · ' + x.position : ''}. Even bellen?`, 'planning'));
        notify(x.employee_id, 'Je bent nog niet ingeklokt', `Je dienst begon om ${hm(x.start_time)}. Vergeet niet in te klokken.`, 'mijn');
      });
      // diploma's die bijna verlopen (zelfde regels als public.cert_reminders)
      const td = todayIso();
      (db.certs || []).forEach(c => {
        const emp = db.employees.find(e => e.id === c.employee_id); if (!c.expires || !emp || emp.active === false) return;
        if (db.certs.some(z => z.employee_id === c.employee_id && z.kind === c.kind && z.id !== c.id && (!z.expires || z.expires > c.expires))) return;   // al verlengd
        if (c.expires < iso(addDays(parse(td), -7)) || c.expires > iso(addDays(parse(td), 60))) return;
        const k = (c.expires < td ? 'c0' : 'c60') + c.id; if (db.reminders[k]) return; db.reminders[k] = 1;
        const lab = certLabel(c), gone = c.expires < td;
        notify(c.employee_id, lab + (gone ? ' is verlopen' : ' verloopt binnenkort'), `Geldig tot ${dmy(c.expires)}. Regel op tijd een herhaling en geef het nieuwe diploma door aan de directie.`, 'mijn');
        notifyMgrs(`Diploma ${gone ? 'verlopen' : 'verloopt'}: ${fname(c.employee_id)}`, `${lab} van ${emp.name} is geldig tot ${dmy(c.expires)}.`, 'team', c.employee_id);
      });
      save(); return n;
    },
  };
}

/* ================= Supabase store ================= */
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Kon ' + src + ' niet laden')); document.head.append(s); });
}

async function supabaseStore() {
  await loadScript('vendor/supabase.min.js');   // lokaal: geen verbinding met een externe CDN
  // elk verzoek maximaal 25 seconden: een hangende verbinding mag het scherm niet leeg laten
  const tfetch = (u, o = {}) => (o.signal || typeof AbortSignal === 'undefined' || !AbortSignal.timeout ? fetch(u, o) : fetch(u, { ...o, signal: AbortSignal.timeout(25000) }));
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { global: { fetch: tfetch } });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const fixShift = s => ({ ...s, start_time: hm(s.start_time), end_time: hm(s.end_time) });
  const redirect = location.origin + location.pathname;
  return {
    demo: false, sb,
    async init() {
      const { data: { session }, error } = await sb.auth.getSession();
      if (error) throw error;
      if (!session) return null;
      const emp = ok(await sb.from('employees').select('*').eq('user_id', session.user.id).maybeSingle());
      return emp ? { employee: emp } : { unlinked: true, email: session.user.email };
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password) { return ok(await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })); },
    async resetPassword(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect })); },
    async updatePassword(password) { ok(await sb.auth.updateUser({ password })); },
    async signOut() { await sb.auth.signOut(); },
    async employees() {
      if (isMgr()) return ok(await sb.from('employees').select('*').order('name'));
      return ok(await sb.rpc('team'));   // medewerkers: alleen naam, functie en kleur van collega's
    },
    async saveEmployee(e) {
      const { id, ...rest } = e;
      if (id) { ok(await sb.from('employees').update(rest).eq('id', id)); return id; }
      return ok(await sb.from('employees').insert(rest).select('id').single()).id;
    },
    async privates() { return ok(await sb.from('employee_private').select('*')); },
    async ageClasses() { return ok(await sb.rpc('team_age_class')) || []; },
    async inviteEmployee(id) {
      const { data, error } = await sb.functions.invoke('invite-employee', { body: { employee_id: id, redirect_to: location.origin + location.pathname } });
      if (error) {
        let msg = error.message || 'Uitnodigen mislukt';
        try { const b = await error.context.json(); if (b && b.error) msg = b.error; } catch (e) { /* geen JSON */ }
        if (/Failed to send a request|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(msg)) msg = 'Uitnodigen per e-mail is nog niet ingesteld (Edge Function "invite-employee"). Gebruik voorlopig "Kopieer uitnodigingsbericht".';
        throw new Error(msg);
      }
      return data;
    },
    async savePrivate(p) { ok(await sb.from('employee_private').upsert({ ...p, updated_at: new Date().toISOString() })); },
    async deleteEmployee(id) {
      const { error } = await sb.from('employees').delete().eq('id', id);
      if (error) throw new Error(error.code === '23503' ? KLOK_DELETE : error.message);
    },
    async shifts(from, to, emp) {
      // per 1000 ophalen: de database geeft er nooit meer tegelijk, en we willen er geen missen
      const out = [];
      for (let i = 0; ; i += 1000) {
        let q = sb.from('shifts').select('*').gte('date', from).lte('date', to);
        if (emp) q = q.eq('employee_id', emp);
        const part = ok(await q.order('date').order('start_time').order('id').range(i, i + 999));
        out.push(...part); if (part.length < 1000) break;
      }
      return out.map(fixShift);
    },
    async shiftsOf(emp, from, to) { return this.shifts(from, to, emp); },
    async saveShifts(list) {
      const ins = list.filter(s => !s.id);
      if (ins.length) ok(await sb.from('shifts').insert(ins));
      for (const s of list.filter(s => s.id)) { const { id, ...rest } = s; ok(await sb.from('shifts').update(rest).eq('id', id)); }
    },
    async deleteShift(id) { ok(await sb.from('shifts').delete().eq('id', id)); },
    async publish(from, to) { ok(await sb.rpc('publish_week', { p_from: from, p_to: to })); },
    async bulkShifts(ids, action) { const { data, error } = await sb.rpc('shifts_bulk', { p_ids: ids, p_action: action }); if (error) throw error; return data; },
    // --- prikbord
    async announcements() {
      const [list, reads] = await Promise.all([
        sb.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(60),
        sb.from('announcement_reads').select('*')]);
      return { list: ok(list), reads: ok(reads) };
    },
    async saveAnnouncement(a) {
      const { id, ...rest } = a;
      if (id) ok(await sb.from('announcements').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id));
      else ok(await sb.from('announcements').insert({ ...rest, created_by: S.me.id }));
    },
    async deleteAnnouncement(id, path) {
      if (path) await sb.storage.from('mededelingen').remove([path]);
      ok(await sb.from('announcements').delete().eq('id', id));
    },
    async markAnnRead(id) {
      const { error } = await sb.from('announcement_reads').insert({ announcement_id: id, employee_id: S.me.id });
      if (error && error.code !== '23505') throw error;   // al gelezen = prima
    },
    async uploadAttachment(file) {
      if (file.size > 10e6) throw new Error('Het bestand is groter dan 10 MB.');
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
      const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('mededelingen').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (error) throw new Error('Uploaden mislukt: ' + error.message);
      return { path, name: file.name, type: file.type };
    },
    async attachmentUrl(path) { const { data } = await sb.storage.from('mededelingen').createSignedUrl(path, 3600); return data?.signedUrl || ''; },
    async documents() { return ok(await sb.from('mgmt_documents').select('*').order('sort').order('title')) || []; },
    // ---- offertes en facturen
    async quotePresets() { return ok(await sb.from('quote_presets').select('*').order('sort').order('name')) || []; },
    async saveQuotePresets(list) {
      const cur = ok(await sb.from('quote_presets').select('id')) || [], keep = list.filter(x => x.id).map(x => x.id);
      const gone = cur.map(x => x.id).filter(id => !keep.includes(id));
      if (gone.length) ok(await sb.from('quote_presets').delete().in('id', gone));
      for (const [i, x] of list.entries()) { const v = { name: x.name, price: x.price, vat: x.vat === 21 ? 21 : 9, sort: i }; ok(x.id ? await sb.from('quote_presets').update(v).eq('id', x.id) : await sb.from('quote_presets').insert(v)); }
    },
    async quotes() { return ok(await sb.from('quotes').select('*').order('created_at', { ascending: false })) || []; },
    async invoices() { return ok(await sb.from('invoices').select('*').order('created_at', { ascending: false })) || []; },
    async saveQuote(q) { const v = offPick(q, OFF_QF); return ok(q.id ? await sb.from('quotes').update(v).eq('id', q.id).select().single() : await sb.from('quotes').insert(v).select().single()); },
    async deleteQuote(id) { ok(await sb.from('quotes').delete().eq('id', id)); },
    async setQuoteStatus(id, st) { ok(await sb.from('quotes').update({ status: st }).eq('id', id).select().single()); },
    async saveInvoice(i) { const v = offPick(i, OFF_IF); return ok(i.id ? await sb.from('invoices').update(v).eq('id', i.id).select().single() : await sb.from('invoices').insert(v).select().single()); },
    async deleteInvoice(id) { ok(await sb.from('invoices').delete().eq('id', id)); },
    async finalizeInvoice(id) { return ok(await sb.rpc('finalize_invoice', { p_id: id })); },
    async setInvoicePaid(id, paid) { ok(await sb.from('invoices').update({ status: paid ? 'betaald' : 'definitief' }).eq('id', id).select().single()); },
    async quoteToInvoice(id) { return ok(await sb.rpc('quote_to_invoice', { p_quote: id })); },
    async creditInvoice(id) { return ok(await sb.rpc('credit_invoice', { p_id: id })); },
    async menuCards() { return ok(await sb.from('menu_cards').select('*').order('sort').order('title')) || []; },
    async myProfile() { return ok(await sb.rpc('my_profile')); },
    async saveMyProfile(v) { ok(await sb.rpc('save_my_profile', { p_phone: v.phone, p_birth: v.birth_date, p_emergency: v.emergency || [], p_shirt: v.shirt_size || null, p_share: !!v.share_phone })); },
    async profileOf(id) { return ok(await sb.from('employee_profile').select('*').eq('employee_id', id).maybeSingle()); },
    async certs() { return ok(await sb.from('employee_certs').select('*')) || []; },
    async saveCert(c) { const v = { employee_id: c.employee_id, kind: c.kind, label: c.label || null, expires: c.expires || null }; ok(c.id ? await sb.from('employee_certs').update(v).eq('id', c.id) : await sb.from('employee_certs').insert(v)); },
    async deleteCert(id) { ok(await sb.from('employee_certs').delete().eq('id', id)); },
    async dayReports(from, to) { return ok(await sb.from('day_reports').select('*').gte('date', from).lte('date', to).order('date', { ascending: false })) || []; },
    async saveDayReport(r) { ok(await sb.rpc('save_day_report', { p_date: r.date, p_busy: r.busy || null, p_notes: r.notes || null, p_sold_out: r.sold_out || null, p_team: r.team || null })); },
    async emergencyContacts() { return ok(await sb.rpc('emergency_contacts')) || []; },
    async teamPhones() { return ok(await sb.rpc('team_phones')) || []; },
    async saveMenuCard(c) {
      const row = { title: c.title, file_path: c.file_path, file_name: c.file_name, file_type: c.file_type, updated_at: new Date().toISOString(), updated_by: S.me.id };
      if ('items' in c) row.items = c.items;   // eigen gerechtenlijst (null = weer uit de pdf lezen)
      if ('show_pdf' in c) row.show_pdf = !!c.show_pdf;
      if (c.allergensReset) row.allergens = c.allergens;   // nieuw bestand: allergenen opnieuw laten controleren
      if (c.id) ok(await sb.from('menu_cards').update(row).eq('id', c.id));
      else ok(await sb.from('menu_cards').insert({ ...row, sort: c.sort ?? 0 }));
    },
    async setMenuAllergens(cardId, key, codes, conf) { return ok(await sb.rpc('set_menu_allergens', { p_card: cardId, p_key: algKey(key), p_codes: codes, p_ok: !!conf })); },
    async deleteMenuCard(id) {
      const c = ok(await sb.from('menu_cards').select('file_path').eq('id', id).maybeSingle());
      ok(await sb.from('menu_cards').delete().eq('id', id));
      if (c?.file_path && !c.file_path.startsWith('static:')) await sb.storage.from('mededelingen').remove([c.file_path]);
    },
    async attachmentBlob(path) { if (path.startsWith('static:')) return staticBlob(path); const { data, error } = await sb.storage.from('mededelingen').download(path); if (error) throw new Error('Bestand niet gevonden'); return data; },
    async deleteAttachment(path) { await sb.storage.from('mededelingen').remove([path]); },
    async renotifyAnnouncement(id) { const { error } = await sb.rpc('renotify_announcement', { p_id: id }); if (error) throw error; },
    async teamCosts(from, to) { return ok(await sb.rpc('team_costs', { p_from: from, p_to: to })) || []; },
    async revenue(from, to) { if (!canPlan()) return []; return ok(await sb.from('revenue').select('*').gte('date', from).lte('date', to)); },
    async saveRevenue(date, patch) {
      const cur = ok(await sb.from('revenue').select('*').eq('date', date).maybeSingle()) || { date, forecast: null, actual: null };
      const next = { ...cur, ...patch, date, updated_at: new Date().toISOString() };
      if (next.forecast == null && next.actual == null) ok(await sb.from('revenue').delete().eq('date', date));
      else ok(await sb.from('revenue').upsert(next));
    },
    async dayInfo(from, to) { return ok(await sb.from('day_info').select('*').gte('date', from).lte('date', to)); },
    async saveDay(date, guests) {
      if (guests == null) ok(await sb.from('day_info').delete().eq('date', date));
      else ok(await sb.from('day_info').upsert({ date, guests, updated_at: new Date().toISOString() }));
    },
    async mailRoster(from, to, employee_ids, changed = false) {
      const { data, error } = await sb.functions.invoke('mail-rooster', { body: { from, to, employee_ids, changed, app_url: location.origin + location.pathname } });
      if (error) {
        let msg = error.message || 'Mailen mislukt';
        try { const b = await error.context.json(); if (b && b.error) msg = b.error; } catch (e) { /* geen JSON */ }
        if (/Failed to send a request|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(msg)) msg = 'het mailen is nog niet ingesteld (Edge Function "mail-rooster")';
        throw new Error(msg);
      }
      return data;
    },
    async resetCalendarToken() { const { data, error } = await sb.rpc('reset_calendar_token'); if (error) throw error; return data; },
    async vapidKey() {
      if (CFG.vapidPublicKey) return CFG.vapidPublicKey;
      if (this._vapid) return this._vapid;
      const { data, error } = await sb.functions.invoke('send-push', { body: { action: 'public_key' } });
      if (error || !data?.publicKey) return '';
      return (this._vapid = data.publicKey);
    },
    async requests() {
      // shiftleaders: eigen aanvragen volledig, van collega's alleen wie wanneer weg is (geen verlofuren of opmerkingen)
      const own = [];
      for (let i = 0; ; i += 1000) { const part = ok(await sb.from('requests').select('*').order('created_at', { ascending: false }).order('id').range(i, i + 999)); own.push(...part); if (part.length < 1000) break; }
      if (isMgr() || !canPlan()) return own;
      const team = ok(await sb.rpc('team_leave')) || [];
      const mine = new Set(own.map(r => r.id));
      return own.concat(team.filter(r => !mine.has(r.id)).map(r => ({ ...r, note: null, manager_note: null, leave_hours: null })));
    },
    async saveRequest(r) { ok(await sb.from('requests').insert(r)); },
    async sickRecover(id) { const { error } = await sb.rpc('sick_recover', { p_id: id }); if (error) throw error; },
    async rulesAcks() { return ok(await sb.from('rules_acks').select('*')) || []; },
    async clockedToday() { return ok(await sb.rpc('clocked_today')) || []; },
    async ackRules() { const { error } = await sb.rpc('ack_rules'); if (error) throw error; },
    async bumpRules() { return ok(await sb.rpc('bump_rules')); },
    // --- lijsten
    async checklists() { return ok(await sb.from('checklists').select('*').order('sort').order('name')); },
    async saveChecklist(c) {
      if (c.id) { const { id, ...rest } = c; ok(await sb.from('checklists').update(rest).eq('id', id)); }
      else ok(await sb.from('checklists').insert(c));
    },
    async ticks(periods) { return periods.length ? ok(await sb.from('checklist_ticks').select('*').in('period', periods).is('removed_at', null)) : []; },
    async ticksSince(from) {
      const out = [];
      for (let i = 0; ; i += 1000) { const part = ok(await sb.from('checklist_ticks').select('employee_id, at, flagged, value, note, checklist_id, item_id').is('removed_at', null).gte('at', from).order('at').range(i, i + 999)); out.push(...part); if (part.length < 1000) break; }
      return out;
    },
    async tick(t) { ok(await sb.from('checklist_ticks').insert({ ...t, employee_id: S.me.id })); },
    async untick(id) { const { error } = await sb.rpc('untick', { p_id: id }); if (error) throw error; },
    async logs(from, to, openOnly) {
      let q = sb.from('log_entries').select('*').order('at', { ascending: false }).limit(300);
      if (openOnly) q = q.eq('kind', 'melding').is('resolved_at', null);
      return ok(await q.gte('at', new Date(from + 'T00:00:00').toISOString()).lt('at', new Date(iso(addDays(parse(to), 1)) + 'T00:00:00').toISOString()));
    },
    async addLog(kind, data) { ok(await sb.from('log_entries').insert({ kind, data, employee_id: S.me.id })); },
    async resolveLog(id, resolution) { ok(await sb.from('log_entries').update({ resolved_at: new Date().toISOString(), resolution }).eq('id', id).is('resolved_at', null)); },
    async decideRequest(id, status, note, hours) {
      const u = { status, manager_note: note || null, decided_at: new Date().toISOString() };
      if (hours !== undefined) u.leave_hours = hours;
      ok(await sb.from('requests').update(u).eq('id', id));
    },
    async deleteRequest(id) { ok(await sb.from('requests').delete().eq('id', id)); },
    async askCancelLeave(id) { ok(await sb.rpc('request_cancel_ask', { p_id: id })); },
    async withdrawLeave(id, keep, hours) { ok(await sb.rpc('request_withdraw', { p_id: id, p_keep: !!keep, p_hours: hours ?? null })); },
    // --- klokken
    async settings() {
      if (S.me && !canPlan()) return ok(await sb.rpc('staff_settings')) || {};   // medewerkers: zonder wifi-adressen, doelen en loonpercentages
      return ok(await sb.from('settings').select('*').eq('id', 1).maybeSingle()) || {};
    },
    async saveSettings(st) {
      const rows = ok(await sb.from('settings').update({ ...st, updated_at: new Date().toISOString() }).eq('id', 1).select('id'));
      if (!rows || !rows.length) throw new Error('Opslaan is niet gelukt (geen rechten of geen verbinding).');
    },
    async registerWifi() { return ok(await sb.rpc('register_wifi')); },
    // --- open diensten
    async applications() { return ok(await sb.from('shift_applications').select('*')); },
    async openApply(shiftId) { ok(await sb.rpc('open_apply', { p_shift: shiftId })); },
    async openWithdraw(shiftId) { ok(await sb.rpc('open_withdraw', { p_shift: shiftId })); },
    async openAssign(shiftId, emp) { ok(await sb.rpc('open_assign', { p_shift: shiftId, p_emp: emp })); },
    // --- ruilen
    async swaps() { return ok(await sb.from('swaps').select('*').order('created_at', { ascending: false })); },
    async swapOffer(o) { ok(await sb.rpc('swap_offer', { p_shift: o.shift_id, p_to: o.to_employee || null, p_swap_shift: o.swap_shift_id || null, p_note: o.note || null })); },
    async swapRespond(id, accept) { ok(await sb.rpc('swap_respond', { p_id: id, p_accept: accept })); },
    async swapDecide(id, approve, note) { ok(await sb.rpc('swap_decide', { p_id: id, p_approve: approve, p_note: note || null })); },
    async swapCancel(id) { ok(await sb.rpc('swap_cancel', { p_id: id })); },
    // --- beschikbaarheid
    async availability(from, to) { return ok(await sb.from('availability').select('*').gte('date', from).lte('date', to)); },
    async saveAvailability(rows) {
      const me = S.me.id;
      const del = rows.filter(r => !r.kind).map(r => r.date);
      if (del.length) ok(await sb.from('availability').delete().eq('employee_id', me).in('date', del));
      const up = rows.filter(r => r.kind).map(r => ({ employee_id: me, date: r.date, kind: r.kind, ...(r.kind === 'tijden' ? { from_time: r.from_time, to_time: r.to_time } : {}), note: r.note || null, updated_at: new Date().toISOString() }));
      if (up.length) ok(await sb.from('availability').upsert(up));
    },
    // --- meldingen
    async notifications() { return ok(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)); },
    async markRead(ids) {
      let q = sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
      if (ids) q = q.in('id', ids);
      ok(await q);
    },
    async savePushSub(sub) { ok(await sb.from('push_subscriptions').upsert({ ...sub, employee_id: S.me.id })); },
    async pushTest() { ok(await sb.rpc('push_test')); },
    async entries(from, to) {
      const out = [];
      for (let i = 0; ; i += 1000) {
        const part = ok(await sb.from('time_entries').select('*').gte('clock_in', parse(from).toISOString()).lt('clock_in', addDays(parse(to), 1).toISOString()).order('clock_in').order('id').range(i, i + 999));
        out.push(...part); if (part.length < 1000) break;
      }
      return out;
    },
    async openEntries() { return ok(await sb.from('time_entries').select('*').is('clock_out', null)); },
    async clock(action, pos, reason, overtime) {
      ok(await sb.rpc('clock', { p_action: action, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_accuracy: pos?.accuracy ?? null, p_reason: reason || null, p_overtime: overtime || null }));
    },
    async saveEntry(e) {
      const { id, ...rest } = e;
      if (id) ok(await sb.from('time_entries').update({ ...rest, edited: true }).eq('id', id));
      else ok(await sb.from('time_entries').insert({ ...rest, flags: ['handmatig'], edited: true }));
    },
    async deleteEntry(id) { ok(await sb.from('time_entries').delete().eq('id', id)); },
    async requestCorrection({ entry, shift, start, end, brk, reason }) {
      ok(await sb.rpc('request_correction', { p_entry: entry || null, p_shift: shift || null, p_in: start, p_out: end, p_break: Math.max(0, Number(brk) || 0), p_reason: reason || '' }));
    },
    async decideCorrection(id, okay, note) { ok(await sb.rpc('decide_correction', { p_entry: id, p_ok: !!okay, p_note: note || null })); },
    async leadEntries(from, to) { return ok(await sb.rpc('lead_entries', { p_from: from, p_to: to })) || []; },
    async leadDecide(id, status, note, ot, early) { ok(await sb.rpc('lead_decide_entry', { p_entry: id, p_status: status, p_note: note || null, p_ot: ot || null, ...(early == null ? {} : { p_early: !!early }) })); },
    async audit(rowId) { return ok(await sb.from('audit_log').select('*').eq('row_id', rowId).order('at', { ascending: false }).limit(50)); },
    async runJobs() { return ok(await sb.rpc('run_jobs')); },
    async setEntryStatus(id, status, note, ot, early) {
      const u = { status }; if (note !== undefined && note !== null) u.manager_note = note; if (ot) u.overtime_status = ot; if (early != null) u.early_ok = !!early;
      ok(await sb.from('time_entries').update(u).eq('id', id));
    },
  };
}

/* ================= State ================= */
const S = {
  me: null, view: null,
  week: mondayOf(new Date()),
  month: todayIso().slice(0, 7),
  reqFilter: 'pending',
  pending: 0,
};
let store;
const isMgr = () => S.me?.role === 'manager';
const canPlan = () => S.me?.role === 'manager' || S.me?.role === 'planner';
// Rol afleiden zoals de database doet: directie blijft directie; anders uitzondering per persoon, anders het recht van de functie
const LEVEL = { medewerker: 'Medewerker', shiftleader: 'Shiftleader', directie: 'Directie' };
const levelOf = r => (r && (r.level || (r.plan ? 'shiftleader' : ''))) || 'medewerker';
const planModeOf = e => e.plan_mode || (e.role === 'manager' ? 'directie' : e.role === 'planner' ? 'ja' : 'functie');
const effRole = (e, rights = CFG.posRights || {}) => {
  const pm = planModeOf(e);
  if (pm === 'directie') return 'manager'; if (pm === 'ja') return 'planner'; if (pm === 'nee') return 'staff';
  const l = levelOf(rights[e.position || '']); return l === 'directie' ? 'manager' : l === 'shiftleader' ? 'planner' : 'staff';
};   // shiftleader mag plannen, ziet geen lonen
const KLOK_DELETE = 'Deze medewerker heeft kloktijden. Die horen bij de loonadministratie en moeten bewaard blijven. Zet de medewerker op inactief in plaats van te verwijderen.';
const CT = { vast: 'Vaste uren', minmax: 'Min-max', nuluren: 'Nuluren', oproep: 'Oproep', stage: 'Stage / BBL' };
const isFlex = e => ['nuluren', 'oproep'].includes(e?.contract_type);
// Vast team = contract 'Vaste uren'; de rest zijn parttimers. De directie staat apart, maar telt bij de kosten mee als vast.
const teamGrp = e => (e?.role === 'manager' ? 'dir' : (e?.contract_type || 'vast') === 'vast' ? 'vast' : 'part');
const inCostGrp = (e, g) => !g || g === 'all' || (g === 'part' ? teamGrp(e) === 'part' : teamGrp(e) !== 'part');
const GRPS = [['all', 'Iedereen'], ['vast', 'Vast team'], ['part', 'Parttimers']];
const grpSeg = (cur, attr, flt) => `<div class="${flt ? 'filters' : 'seg grpseg'}" role="group" aria-label="Wie telt mee">${GRPS.map(([k, l]) => `<button type="button" class="${(cur || 'all') === k ? 'on active' : ''}" ${attr}="${k}">${l}</button>`).join('')}</div>`;
const grpHint = g => (g === 'vast' ? 'Je ziet alleen het vaste team (met de directie). De percentages zijn ten opzichte van de hele omzet.' : g === 'part' ? 'Je ziet alleen de parttimers. De percentages zijn ten opzichte van de hele omzet.' : '');
const sortEmps = list => list.sort((a, b) => (a.role === 'manager' ? 0 : 1) - (b.role === 'manager' ? 0 : 1) || a.name.localeCompare(b.name, 'nl'));

/* ================= Dialog ================= */
function openDialog(title, body, { onSubmit, onReady } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'dlg';
  dlg.innerHTML = `<form class="dlg-form" novalidate><header><h2>${esc(title)}</h2><button type="button" class="x" data-close aria-label="Sluiten">×</button></header><div class="dlg-body">${body}</div></form>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => {
    const box = $('#toasts', dlg);
    if (box) (([...document.querySelectorAll('dialog[open]')].filter(d => d !== dlg).pop()) || document.body).append(box);
    dlg.remove();
  });
  $$('[data-close]', dlg).forEach(b => (b.onclick = () => dlg.close()));
  const form = $('form', dlg);
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = ev.submitter;
    const action = btn?.value || 'save';
    if (form.dataset.busy) return;
    if (action !== 'delete' && !form.checkValidity()) { form.reportValidity(); return; }
    form.dataset.busy = '1';
    const label = btn ? btn.textContent : '';
    $$('button', form).forEach(b => (b.disabled = true));
    if (btn) btn.textContent = 'Bezig…';
    $('[data-dlgerr]', dlg)?.remove();
    try {
      const keep = await onSubmit(new FormData(form), action, dlg);
      if (keep !== false) dlg.close();
    } catch (e) {
      if (e !== 'cancel') {
        const box = document.createElement('div');
        box.className = 'msg err dlgerr'; box.dataset.dlgerr = ''; box.setAttribute('role', 'alert');
        box.textContent = errMsg(e);
        $('.dlg-body', dlg).prepend(box);
        box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    } finally {
      delete form.dataset.busy;
      if (btn) btn.textContent = label;
      $$('button', form).forEach(b => (b.disabled = false));
    }
  });
  dlg.showModal();
  onReady && onReady(dlg);
  return dlg;
}

function ask(msg, okLabel = 'Doorgaan') {
  return new Promise(res => {
    let yes = false;
    const dlg = openDialog('Weet je het zeker?', `<p style="margin:0">${esc(msg)}</p><div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">${esc(okLabel)}</button></div>`, { onSubmit() { yes = true; } });
    dlg.addEventListener('close', () => res(yes));
  });
}

/* ================= Auth screens ================= */
const LEGAL = `<nav class="legal"><a href="afspraken.html">Afspraken</a><span aria-hidden="true">·</span><a href="privacy.html">Privacy</a></nav>`;
function authPage(card) {
  const top = CFG.logoAuth ? `<div class="auth-brand"><img src="${esc(CFG.logoAuth)}" alt="${esc(CFG.bedrijf)}"><span>Rooster${location.hash === '#directie' ? ' · Directie' : location.hash === '#personeel' ? ' · Personeel' : ''}</span></div>` : '';
  setTimeout(() => $$('[data-langflag]').forEach(b => (b.onclick = () => setLang(LANG === 'en' ? 'nl' : 'en'))));
  return `<div class="auth"><div class="auth-lang">${langFlag()}</div><div class="auth-wrap">${top}<div class="auth-card">${card}</div>${store && store.demo ? '' : LEGAL}</div></div>`;
}
const authLogo = () => (CFG.logoAuth ? '' : `<div class="logo big">${esc((CFG.bedrijf || CFG.appName).charAt(0))}</div>`);
async function renderAuth(mode = 'login', msg = '') {
  const name = esc(CFG.appName);
  const letter = esc((CFG.bedrijf || CFG.appName).charAt(0));
  let inner = '';
  if (store.demo) {
    const h = (location.hash || '').slice(1);
    const users = (await store.demoUsers()).filter(u => h === 'directie' ? u.role === 'manager' : h === 'personeel' ? u.role !== 'manager' : true);
    inner = `<div class="demo-box">
      <p><strong>Demo-modus.</strong> Er is nog geen database gekoppeld; alles blijft in deze browser. Kies als wie je wilt inloggen:</p>
      <div class="demo-list">${users.map(u => `<button class="btn" data-demo="${u.id}"><span class="dot" style="background:${esc(u.color)};margin:0"></span>${esc(u.name)} <span class="muted small">· ${u.role === 'manager' ? 'leidinggevende' : esc(u.position || 'medewerker')}</span></button>`).join('')}</div>
      <p style="margin:12px 0 0"><button class="linkbtn small" data-reset>Demo-gegevens opnieuw beginnen</button></p>
    </div>`;
  } else {
    const titles = { login: 'Log in om je rooster te bekijken.', signup: 'Eerste keer? Maak je account aan met het e-mailadres dat bij je werkgever bekend is.', forgot: 'Vul je e-mailadres in; je ontvangt een link om een nieuw wachtwoord in te stellen.' };
    inner = `<p class="hint" style="margin-bottom:16px">${titles[mode]}</p>
      ${msg}
      <form class="stack" id="authform">
        <label class="field">E-mailadres<input name="email" type="email" autocomplete="email" required></label>
        ${mode !== 'forgot' ? `<label class="field">Wachtwoord<input name="password" type="password" minlength="8" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required></label>` : ''}
        <button class="btn primary block" type="submit">${{ login: 'Inloggen', signup: 'Account aanmaken', forgot: 'Stuur herstellink' }[mode]}</button>
      </form>
      <div class="auth-links">
        ${mode === 'login' ? '<button class="linkbtn" data-mode="signup">Eerste keer inloggen</button><button class="linkbtn" data-mode="forgot">Wachtwoord vergeten?</button>' : '<button class="linkbtn" data-mode="login">← Terug naar inloggen</button>'}
      </div>`;
  }
  app.innerHTML = authPage(`${authLogo()}<h1>${CFG.logoAuth ? (mode === 'signup' ? 'Account activeren' : mode === 'forgot' ? 'Wachtwoord vergeten' : 'Welkom') : name}</h1>${store.demo ? '<p>Roosters, verlof en beschikbaarheid op één plek.</p>' : '<p></p>'}${inner}`);
  void letter;

  $$('[data-demo]', app).forEach(b => (b.onclick = async () => handleSession(await store.demoLogin(b.dataset.demo))));
  const reset = $('[data-reset]', app);
  if (reset) reset.onclick = async () => { await store.resetDemo(); toast('Demo-gegevens zijn teruggezet'); renderAuth(); };
  $$('[data-mode]', app).forEach(b => (b.onclick = () => renderAuth(b.dataset.mode)));
  const form = $('#authform', app);
  if (form) form.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try {
      if (mode === 'login') { await store.signIn(fd.get('email'), fd.get('password')); handleSession(await store.init()); }
      else if (mode === 'signup') {
        const r = await store.signUp(fd.get('email'), fd.get('password'));
        if (r && r.session) handleSession(await store.init());
        else renderAuth('login', '<div class="msg ok">Bijna klaar! Klik op de bevestigingslink in je mail en log daarna hier in.</div>');
      } else {
        await store.resetPassword(fd.get('email'));
        renderAuth('login', '<div class="msg ok">Check je mail voor de link om je wachtwoord opnieuw in te stellen.</div>');
      }
    } catch (e) {
      renderAuth(mode, `<div class="msg err">${esc(errMsg(e))}</div>`);
    }
  };
}

function renderNewPassword(kind = 'recovery') {
  const welcome = kind === 'invite';
  app.innerHTML = authPage(`${authLogo()}<h1>${welcome ? 'Welkom!' : 'Nieuw wachtwoord'}</h1><p>${welcome ? 'Je bent uitgenodigd voor het rooster. Kies een wachtwoord (minimaal 8 tekens); daarmee log je voortaan in.' : 'Kies een nieuw wachtwoord van minimaal 8 tekens.'}</p>
    <form class="stack" id="pwform"><label class="field">${welcome ? 'Kies je wachtwoord' : 'Nieuw wachtwoord'}<input name="password" type="password" minlength="8" autocomplete="new-password" required></label>
    <button class="btn primary block">${welcome ? 'Wachtwoord opslaan en beginnen' : 'Opslaan'}</button></form>
    ${welcome ? '<p class="hint" style="margin-top:14px">Tip: zet de app daarna op je beginscherm (iPhone: deelknop → Zet op beginscherm).</p>' : ''}`);
  $('#pwform').onsubmit = async ev => {
    ev.preventDefault();
    try {
      await store.updatePassword(new FormData(ev.target).get('password'));
      history.replaceState(null, '', location.pathname);
      toast(welcome ? 'Welkom! Je account is klaar' : 'Wachtwoord gewijzigd');
      handleSession(await store.init());
    } catch (e) { toast(errMsg(e), 'error'); }
  };
}

function renderUnlinked(email) {
  app.innerHTML = authPage(`${authLogo()}<h1>Bijna zover</h1>
    <p>Je bent ingelogd als <strong>${esc(email)}</strong>, maar dit e-mailadres staat nog niet in het team van ${esc(CFG.bedrijf || 'het bedrijf')}.</p>
    <p class="hint">Vraag je leidinggevende om je toe te voegen met precies dit e-mailadres. Daarna kun je opnieuw inloggen.</p>
    <div class="stack" style="margin-top:18px"><button class="btn primary" data-retry>Opnieuw proberen</button><button class="btn" data-out>Uitloggen</button></div>`);
  $('[data-retry]').onclick = async () => handleSession(await store.init());
  $('[data-out]').onclick = signOut;
}

async function signOut() { clearInterval(S.poll); await store.signOut(); S.me = null; S.lDate = S.lDep = S.lOpen = S.lKey = null; renderAuth(); }

// Controleert of de eigen rol of status is gewijzigd (bv. shiftleader → medewerker, of uit dienst).
// De database weigert ongeoorloofde acties al direct; dit zorgt dat ook het scherm meteen klopt.
let meCheckedAt = 0;
async function checkMe(force = false) {
  if (!S.me || (!force && Date.now() - meCheckedAt < 15000)) return true;
  meCheckedAt = Date.now();
  let r; try { r = await store.init(); } catch (e) { return true; }   // geen verbinding: niets doen
  if (r === null) { if (!navigator.onLine) return true; await signOut(); toast('Je sessie is verlopen. Log opnieuw in.', 'error'); return false; }
  const emp = r && r.employee;
  if (!emp || emp.active === false) { await signOut(); toast('Je account is niet meer actief. Je bent uitgelogd.', 'error'); return false; }
  // instellingen (gesloten dagen, functies) ook op andere toestellen actueel houden
  if (Date.now() - (S.setAt || 0) > 60000) { S.setAt = Date.now(); store.settings().then(applySettings).catch(() => {}); }
  if (emp.role !== S.me.role) {
    S.me = emp; S.view = canPlan() ? 'overzicht' : 'mijn';
    renderShell(); toast('Je rechten zijn gewijzigd'); return false;
  }
  Object.assign(S.me, emp); return true;
}
const calmRerender = () => { if (document.querySelector('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return; rerender(); };
setInterval(() => { if (document.visibilityState === 'visible' && S.me && ['overzicht', 'klokken'].includes(S.view)) calmRerender(); }, 2 * 60000);
let lastDay = todayIso();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.me) return;
  if (todayIso() !== lastDay) { lastDay = todayIso(); S.dashWeek = mondayOf(new Date()); S.week = mondayOf(new Date()); S.homeWeek = null; S.homeMonth = null; }
  if (await checkMe(true) && ['mijn', 'overzicht'].includes(S.view)) calmRerender();   // terug in de app: actuele diensten tonen
  setTimeout(checkRules, 800); setTimeout(checkNewCards, 2500);
});

// Standaardwaarden uit config.js; de directie kan ze overschrijven op de pagina Instellingen
const CFG_DEFAULTS = { posities: [...(CFG.posities || [])], diensten: (CFG.diensten || []).map(d => ({ ...d })), toeslagen: { ...(CFG.toeslagen || {}) } };
function applySettings(st) {
  if (!st || !Object.keys(st).length) return;
  CFG.posities = Array.isArray(st.positions) && st.positions.length ? st.positions : CFG_DEFAULTS.posities;
  CFG.diensten = Array.isArray(st.shift_templates) ? st.shift_templates : CFG_DEFAULTS.diensten;
  CFG.toeslagen = Object.assign({}, CFG_DEFAULTS.toeslagen, st.toeslag_windows || {});
  CFG.specialDays = Array.isArray(st.special_days) ? st.special_days : [];
  CFG.swapNeedsApproval = st.swap_needs_approval !== false;
  CFG.planLeading = st.plan_leading !== false;
  CFG.otRound = st.overtime_round ?? 30;
  CFG.clockRound = st.clock_round ?? 0;
  CFG.costSt = st;
  CFG.posRights = st.position_rights && typeof st.position_rights === 'object' ? st.position_rights : {};
  CFG.planRules = st.plan_rules && typeof st.plan_rules === 'object' ? st.plan_rules : null;
  CFG.sickName = st.sick_contact || ''; CFG.sickPhone = st.sick_phone || '';   // voor de kosten per dienst in het inplanvenster
}
async function handleSession(r) {
  if (!r) return renderAuth();
  if (r.unlinked) return renderUnlinked(r.email);
  S.me = r.employee;
  try { applySettings(await store.settings()); } catch (e) { /* standaardwaarden blijven gelden */ }
  S.hasDocs = !isMgr() && (await store.documents().catch(() => [])).length > 0;
  S.view = canPlan() ? 'overzicht' : 'mijn';
  const hv = location.hash.slice(1).split(':');
  if (canView(hv[0]) || ['lijsten', 'meer', 'training'].includes(hv[0]) || (!isMgr() && hv[0] === 'mijnuren') || (isMgr() && hv[0] === 'instellingen')) { S.view = hv[0]; if (hv[1]) S.reqTab = hv[1]; if (hv[2]) S.repDate = hv[2]; }
  renderShell();
  checkProfile().then(() => { setTimeout(checkRules, 600); setTimeout(checkNewCards, 2500); });
  syncPush();
  // De app rekent met de tijd van het apparaat; op reis in een andere tijdzone kloppen tijden en uren niet
  try { const d = new Date(), off = z => new Date(d.toLocaleString('en-US', { timeZone: z })).getTime();
    if (canPlan() && Math.abs(off('Europe/Amsterdam') - off(Intl.DateTimeFormat().resolvedOptions().timeZone)) > 60e3) setTimeout(() => toast('Je apparaat staat op een andere tijdzone dan Nederland. Tijden en uren kunnen daardoor afwijken.', 'error'), 1500);
  } catch (e) { /* oudere browser: geen controle */ }
}
// Afspraken nog niet gelezen en akkoord: elke dag één keer een herinnering (niet voor de directie)
// Wat er per versie van de afspraken veranderd is (korte pop-up met direct akkoord)
const RULES_NEWS = {
  2: [
    ['Pauze klok je niet', 'De app rekent de pauze zelf: tot en met 5,5 uur werken geen pauze, tot en met 10 uur 30 minuten, daarboven 45 minuten.'],
    ['Geen pauze gehad?', 'Ga naar Mijn uren, tik op ‘Tijd klopt niet’ en zet de pauze op 0.'],
    ['Klok uit als je echt klaar bent', 'Langer gewerkt dan gepland? Kies bij het uitklokken ‘Ja’ en schrijf erbij wat je deed.'],
    ['Tijd klopt niet of vergeten te klokken?', 'Geef het door bij Mijn uren, tot 7 dagen terug. De directie neemt je tijd over of niet.'],
    ['Vergeten uit te klokken?', 'Sta je 4 uur na het einde van je dienst nog ingeklokt, dan klokt de app je uit op je geplande eindtijd. Geef de juiste tijd door bij Mijn uren.'],
  ],
};
// Nieuwe of bijgewerkte kaart (laatste 14 dagen): één keer een pop-up, met een knop die de kaart opent
async function checkNewCards() {
  if (!S.me || document.querySelector('dialog[open]')) return;
  const key = 'cardsSeen:' + S.me.id; let seen = null;
  try { seen = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { /* geen opslag */ }
  const cards = await store.menuCards().catch(() => []);
  const fresh = cards.filter(c => { const t = Date.parse(c.updated_at); return t && Date.now() - t < 14 * 864e5 && (seen || {})[c.id] !== c.updated_at && c.updated_by !== S.me.id; })
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const all = Object.fromEntries(cards.map(c => [c.id, c.updated_at]));
  try { localStorage.setItem(key, JSON.stringify(all)); } catch (e) { return; }   // zonder opslag niet elke keer lastigvallen
  if (!fresh.length || document.querySelector('dialog[open]')) return;
  const c = fresh[0], more = fresh.length - 1;
  openDialog('Nieuw op de kaart', `
    <p style="margin:0"><strong data-noi18n>${esc(c.title)}</strong>${more ? ` en ${more} andere kaart${more === 1 ? '' : 'en'}` : ''} ${more ? 'zijn' : 'is'} nieuw of bijgewerkt. Bekijk het voor je volgende dienst, met de allergenen.</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Later</button><button type="button" class="btn primary" data-cardgo>${ico('book')}Bekijk de kaart</button></div>`, {
    onReady(d) { $('[data-cardgo]', d).onclick = () => { d.close(); S.openCard = c.id; go('kaarten'); }; },
  });
}

async function checkRules() {
  if (!S.me || isMgr() || document.querySelector('dialog[open]')) return;
  const key = 'rulesNag:' + S.me.id; let last = '';
  try { last = localStorage.getItem(key) || ''; } catch (e) { /* geen opslag */ }
  if (last === todayIso()) return;
  try {
    const [st, acks] = await Promise.all([store.settings(), store.rulesAcks()]);
    const v = st.rules_version || 1;
    if (acks.some(r => r.employee_id === S.me.id && r.version === v)) return;
    // niet storen als iemand de app opent om in te klokken (dienst begint binnen anderhalf uur of loopt al)
    const [busy, myToday] = await Promise.all([store.openEntries().catch(() => []), store.shifts(todayIso(), todayIso()).catch(() => [])]);
    if (busy.some(e => e.employee_id === S.me.id)) return;
    if (myToday.some(x => x.employee_id === S.me.id && (() => { const [a, b] = shiftWindow(x), n = Date.now(); return n >= a - 90 * 60e3 && n <= b; })())) return;
    try { localStorage.setItem(key, todayIso()); } catch (e) { /* geen opslag */ }
    if (document.querySelector('dialog[open]')) return;
    const news = RULES_NEWS[v];
    if (news) return openDialog('Nieuwe afspraken', `
      <p style="margin:0">Dit is er veranderd:</p>
      <ul class="rulesnews">${news.map(([t, d]) => `<li><strong>${esc(t)}</strong><span>${esc(d)}</span></li>`).join('')}</ul>
      <p class="hint" style="margin:0">Je krijgt deze melding elke dag tot je akkoord hebt gegeven. <button type="button" class="linkbtn" data-rulesall>Alle afspraken lezen</button></p>
      <div class="dlg-foot"><button type="button" class="btn" data-close>Later</button><button type="button" class="btn primary" data-rulesok>Gelezen en akkoord</button></div>`, {
      onReady(dlg) {
        $('[data-rulesall]', dlg).onclick = () => { dlg.close(); rulesViewer({ ack: true, hash: 'klokken' }); };
        const okb = $('[data-rulesok]', dlg);
        okb.onclick = async () => { okb.disabled = true; try { await store.ackRules(); dlg.close(); toast('Dank je! Je hebt de nieuwe afspraken gelezen en akkoord gegeven.'); rerender(); } catch (x) { okb.disabled = false; toast(errMsg(x), 'error'); } };
      },
    });
    openDialog(v > 1 ? 'De afspraken zijn bijgewerkt' : 'Lees de afspraken van Lilou', `
      <p style="margin:0">${v > 1 ? 'Er is iets veranderd in de afspraken.' : 'Je hebt de afspraken nog niet gelezen.'} Lees ze rustig door en tik onderaan op <strong>Gelezen en akkoord</strong>. Dat duurt ongeveer 10 minuten.</p>
      <p class="hint" style="margin:0">Je krijgt deze herinnering elke dag tot je akkoord hebt gegeven.</p>
      <div class="dlg-foot"><button type="button" class="btn" data-close>Later</button><button type="button" class="btn primary" data-rulesnow>Nu lezen</button></div>`, {
      onReady(dlg) { $('[data-rulesnow]', dlg).onclick = () => { dlg.close(); rulesViewer({ ack: true }); }; },
    });
  } catch (e) { /* niet storen */ }
}
// De pushkoppeling van dit toestel bij elke start opnieuw doorgeven (een telefoon kan het adres stilletjes vernieuwen)
async function syncPush() {
  try {
    if (store.demo || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const key = await store.vapidKey(); if (!key) return; sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(key) }); }
    const j = sub.toJSON();
    await store.savePushSub({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) });
  } catch (e) { /* niet kritiek */ }
}
// Eerste keer (of nog niet ingevuld): "Maak je profiel af"
async function checkProfile() {
  let snooze = 0; try { snooze = Number(localStorage.getItem('profileLater:' + S.me.id)) || 0; } catch (e) { /* geen opslag */ }
  if (Date.now() - snooze < 20 * 3600e3) return;
  try { const p = await store.myProfile(); if (p && !p.done_at && !document.querySelector('dialog[open]')) profileDialog(p, true); } catch (e) { /* database nog niet bijgewerkt: niet storen */ }
}
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
async function profileDialog(p, first = false) {
  if (!p) { try { p = await store.myProfile(); } catch (e) { return toast(errMsg(e), 'error'); } }
  p ||= {};
  const em = [...(p.emergency || []), {}, {}].slice(0, 2);
  const ice = (x, i) => `<div class="icebox"><div class="row keep"><label class="field">Naam<input name="ice_name${i}" maxlength="60" value="${esc(x.name || '')}" placeholder="bv. Anna"></label><label class="field">Relatie<input name="ice_rel${i}" maxlength="30" value="${esc(x.relation || '')}" placeholder="bv. moeder"></label></div>
    <label class="field">Telefoon<input type="tel" name="ice_phone${i}" maxlength="20" value="${esc(x.phone || '')}" placeholder="06 12345678"></label></div>`;
  const dlgP = openDialog(first ? 'Maak je profiel af' : 'Mijn profiel', `
    ${first ? `<p style="margin:0">Welkom${S.me?.name ? ', ' + esc(S.me.name.split(' ')[0]) : ''}! Vul dit één keer in. Aanpassen kan later altijd via <strong>Meer → Mijn profiel</strong>.</p>` : ''}
    <div class="row keep"><label class="field">Telefoonnummer<input type="tel" name="phone" required maxlength="20" value="${esc(p.phone || '')}" placeholder="06 12345678"></label>
      <label class="field">Geboortedatum<input type="date" name="birth_date" required value="${esc(p.birth_date || '')}" ${p.birth_date ? 'readonly title="Je geboortedatum wijzigt de directie"' : ''}></label></div>
    <label class="field">Maat blouse<select name="shirt_size" required><option value="">Kies je maat</option>${SIZES.map(z => `<option ${p.shirt_size === z ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
    <fieldset class="choice"><legend>Noodcontact</legend><p class="hint" style="margin:0 0 6px">Wie bellen we als je op je werk onwel wordt of iets overkomt?</p>
      ${ice(em[0], 0)}
      <details class="ice2" ${em[1].name ? 'open' : ''}><summary>Tweede noodcontact (optioneel)</summary>${ice(em[1], 1)}</details></fieldset>
    <label class="check"><input type="checkbox" name="share_phone" ${p.share_phone ? 'checked' : ''}> <span>Collega's mogen mijn telefoonnummer zien in de <strong>telefoonlijst</strong> (handig om diensten te ruilen)</span></label>
    <p class="hint">Je noodcontact zien alleen de directie en de shiftleader. Je geboortedatum en maat ziet alleen de directie. Medische informatie hoort hier niet in. Meer in de <a href="privacy.html" target="_blank" rel="noopener">privacyverklaring</a>.</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>${first ? 'Later' : 'Annuleren'}</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    async onSubmit(fd) {
      const g = k => String(fd.get(k) || '').trim();
      const emergency = [0, 1].map(i => ({ name: g('ice_name' + i), relation: g('ice_rel' + i), phone: g('ice_phone' + i) })).filter(x => x.name || x.phone);
      await store.saveMyProfile({ phone: g('phone'), birth_date: g('birth_date'), shirt_size: g('shirt_size'), emergency, share_phone: !!fd.get('share_phone') });
      S.me.phone = g('phone');
      toast(first ? 'Dank je! Je profiel is klaar.' : 'Profiel opgeslagen');
      saved = true;
    },
  });
  let saved = false;
  if (first) dlgP.addEventListener('close', () => { if (!saved) try { localStorage.setItem('profileLater:' + S.me.id, String(Date.now())); } catch (e) { /* geen opslag */ } });
}
const waLink = t => { let d = String(t || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '31' + d.slice(1); return 'https://wa.me/' + d; };
async function phonesDialog() {
  let list = [], me = null;
  try { [list, me] = await Promise.all([store.teamPhones(), store.myProfile().catch(() => null)]); } catch (e) { return toast(errMsg(e), 'error'); }
  openDialog('Telefoonlijst', `${list.length ? `<ul class="phonelist">${list.map(x => `<li><span><strong>${esc(x.name)}</strong><small>${esc(x.position || '')}</small></span>
      <a class="btn sm" href="tel:${esc(String(x.phone).replace(/[^\d+]/g, ''))}">${ico('phone')}<span>Bellen</span></a><a class="btn sm" href="${esc(waLink(x.phone))}" target="_blank" rel="noopener" aria-label="WhatsApp">${ico('chat')}WhatsApp</a></li>`).join('')}</ul>`
      : '<p class="hint">Nog niemand deelt zijn nummer.</p>'}
    <p class="hint">Alleen collega's die dat zelf hebben aangezet staan hier.${me && !me.share_phone ? ' Jouw nummer staat er nog niet in: zet het aan bij <button type="button" class="linkbtn" data-goprof>Mijn profiel</button>.' : ''}</p>
    `,
  { onReady: d => { const b = $('[data-goprof]', d); if (b) b.onclick = () => { d.close(); profileDialog(); }; } });
}

/* ================= Shell ================= */
// bovenin bij medewerkers: wisselen tussen je eigen rooster en dat van het team
const segTabs = cur => `<div class="segtabs" role="tablist">${[['mijn', 'Mijn'], ['planning', canPlan() ? 'Planning' : 'Team'], ['diensten', 'Open'], ...(isFlex(S.me) ? [['beschikbaar', 'Beschikbaar']] : [])].map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === cur}" class="${k === cur ? 'on' : ''}" data-gotab="${k}">${l}${k === 'diensten' ? `<span class="count ${S.pending ? '' : 'hidden'}" data-count>${S.pending || ''}</span>` : ''}</button>`).join('')}</div>`;
document.addEventListener('click', ev => { const b = ev.target.closest('[data-gotab]'); if (b && !b.classList.contains('on')) { if (b.dataset.gotab === 'mijn') S.mineWeek = null; go(b.dataset.gotab); } });

// receptenapp (zelfde account): alleen voor de keuken en de directie
const RECEPTEN_URL = 'https://recepten.lilou-ede.nl/';
const canRecipes = () => !!S.me && (isMgr() || (/keuken|\bkok\b|\bchef\b|sous-chef/i.test(S.me.position || '') && !/chef de rang/i.test(S.me.position || '')));
const recipeLink = (cls, inner) => `<a class="${cls}" href="${RECEPTEN_URL}" target="_blank" rel="noopener">${inner}</a>`;

// medewerker: Rooster krijgt de kalender, Klokken de klok
const navIco = k => k === 'training' || k === 'documenten' || k === 'offertes' ? ICON.kaarten.replace(/<path[^]*$/, IC[k === 'training' ? 'glass' : k === 'offertes' ? 'invoice' : 'docfile'] + '</svg>') : ICON[canPlan() ? k : ({ planning: 'team', mijn: 'planning', klokken: 'mijn' }[k] || k)] || '';
// schermen die niet in het menu staan maar wel bestaan: de tabjes bovenin het Rooster van de medewerker
const canView = v => tabsFor().some(([k]) => k === v) || (v === 'documenten' && S.hasDocs) || (!isMgr() && (['planning', 'diensten'].includes(v) || (v === 'beschikbaar' && isFlex(S.me))));
function tabsFor() {
  return isMgr()
    ? [['overzicht', 'Overzicht'], ['planning', 'Planning'], ['klokken', 'Klokken'], ['aanvragen', 'Aanvragen'], ['lijsten', 'Lijsten'], ['team', 'Team'], ['uren', 'Uren & export'], ['kaarten', 'Menukaarten'], ['training', 'Training'], ['offertes', 'Offertes & facturen'], ['documenten', 'Documenten']]
    : canPlan()
      ? [['overzicht', 'Overzicht'], ['planning', 'Planning'], ['klokken', 'Klokken'], ['mijn', 'Mijn rooster'], ['lijsten', 'Lijsten'], ['diensten', 'Diensten'], ['aanvragen', 'Verlof'], ['beschikbaar', 'Beschikbaar'], ['kaarten', 'Menukaarten'], ['training', 'Training'], ['offertes', 'Offertes & facturen'], ['documenten', 'Functieprofiel']].filter(([k]) => (k !== 'beschikbaar' || isFlex(S.me)) && (k !== 'documenten' || S.hasDocs))
      : [['mijn', 'Rooster'], ['klokken', 'Klokken'], ['lijsten', 'Lijsten'], ['kaarten', 'Menukaarten'], ['aanvragen', 'Verlof']];
}

function renderShell() {
  window.scrollTo(0, 0);
  const letter = esc((CFG.bedrijf || CFG.appName).charAt(0));
  app.innerHTML = `
    ${store.demo ? '<div class="demo-banner">Demo-modus<span class="hide-sm"> · gegevens worden alleen in deze browser bewaard</span></div>' : ''}
    <header class="topbar"><div class="topbar-inner">
      <div class="brand">${CFG.logo ? `<div class="stack-brand"><img class="wordmark light" src="${esc(CFG.logo)}" alt="${esc(CFG.bedrijf)}"><img class="wordmark dark" src="${esc(CFG.logoDark || CFG.logo)}" alt="${esc(CFG.bedrijf)}"><div class="sub">Rooster · ${isMgr() ? 'Leiding' : S.me.role === 'planner' ? 'Shiftleader' : esc(S.me.position || 'Team')}</div></div>` : `<div class="logo">${letter}</div><div><strong>${esc(CFG.appName)}</strong><small>${isMgr() ? 'Leidinggevende' : esc(S.me.position || 'Medewerker')}</small></div>`}</div>
      <nav class="tabs ${canPlan() ? '' : 'staff'}" aria-label="Hoofdmenu">${tabsFor().map(([k, l]) => `<button class="tab" data-tab="${k}">${navIco(k)}<span class="tl">${l}</span><span class="ts">${l === 'Uren & export' ? 'Uren' : l === 'Mijn rooster' ? 'Rooster' : l === 'Menukaarten' ? 'Kaarten' : l}</span>${(isMgr() ? k === 'aanvragen' : canPlan() ? k === 'diensten' : k === 'mijn') ? '<span class="count hidden" data-count></span>' : ''}</button>`).join('')}<button class="tab tab-more" data-more aria-label="Meer" aria-haspopup="dialog"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg><span class="tl">Meer</span><span class="ts">Meer</span></button></nav>
      <div class="userbox"><div class="who"><strong>${esc(S.me.name)}</strong><small>${esc(S.me.email)}</small></div>${langFlag()}<button class="btn ghost icon bell" data-bell title="Meldingen" aria-label="Meldingen">${ICON.bell}<span class="ncount hidden" data-ncount></span></button><button class="btn ghost icon" data-usermenu title="Mijn account" aria-label="Mijn account" aria-haspopup="menu" aria-expanded="false">${ico('user')}</button></div>
    </div></header>
    <main id="view"></main>
    ${store.demo ? '' : `<footer class="app-foot">${LEGAL}</footer>`}`;
  $$('[data-tab]').forEach(b => (b.onclick = () => { if (b.dataset.tab === 'mijn') S.mineWeek = null; go(b.dataset.tab); }));   // tik op Rooster = terug naar het startscherm
  const mb = $('[data-more]'); if (mb) mb.onclick = () => go('meer');
  $('[data-usermenu]').onclick = ev => userMenu(ev.currentTarget);
  $('[data-bell]').onclick = notifPanel;
  $$('[data-langflag]').forEach(b => (b.onclick = () => setLang(LANG === 'en' ? 'nl' : 'en')));
  clearInterval(S.poll); S.poll = setInterval(refreshBadge, 60000);
  go(S.view);
}

// Menu onder het poppetje: Mijn profiel, Instellingen (directie) en Uitloggen
function userMenu(btn) {
  const old = $('.umenu');
  if (old) { old._close(); return; }
  const role = isMgr() ? 'Directie' : S.me.role === 'planner' ? 'Shiftleader' : (S.me.position || 'Medewerker');
  const m = document.createElement('div');
  m.className = 'umenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="um-head"><strong data-noi18n>${esc(S.me.name)}</strong><small>${esc(role)}</small></div>
    <button type="button" role="menuitem" data-myprofile>${ico('user')}<span>Mijn profiel</span></button>
    ${isMgr() ? `<button type="button" role="menuitem" data-gosettings>${ICON.settings}<span>Instellingen</span></button>` : ''}
    <button type="button" role="menuitem" class="um-out" data-logout>${ICON.logout}<span>Uitloggen</span></button>`;
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  let top = r.bottom + 8, left = Math.min(window.innerWidth - w - 12, r.right - w);
  if (top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 8);   // zijbalk op de computer: naar boven openen
  if (left < 12) left = Math.min(window.innerWidth - w - 12, Math.max(12, r.left));
  m.style.top = top + 'px'; m.style.left = left + 'px';
  btn.setAttribute('aria-expanded', 'true');
  const away = ev => { if (!m.contains(ev.target) && !btn.contains(ev.target)) close(); };
  const esc0 = ev => { if (ev.key === 'Escape') { close(); btn.focus(); } };
  function close() { m.remove(); btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc0); window.removeEventListener('hashchange', close); }
  m._close = close;
  setTimeout(() => { document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc0); window.addEventListener('hashchange', close); });
  $('[data-myprofile]', m).onclick = () => { close(); profileDialog(); };
  const gs = $('[data-gosettings]', m); if (gs) gs.onclick = () => { close(); go('instellingen'); };
  $('[data-logout]', m).onclick = () => { close(); signOut(); };
  $('[role=menuitem]', m).focus();
}

async function refreshBadge() {
  if (!S.me || document.visibilityState === 'hidden') return;   // app op de achtergrond: niet elke minuut alles ophalen
  try {
    await maybeRunJobs();
    const notes = await store.notifications();
    const unread = notes.filter(n => !n.read_at).length;
    const nc = $('[data-ncount]');
    if (nc) { nc.textContent = unread > 9 ? '9+' : unread; nc.classList.toggle('hidden', !unread); }
    let n;
    if (isMgr()) { const c = await mgrCounts(); n = c.verlof + c.ruilen + c.open; }
    else {
      const today = todayIso();
      const [sw, sh, apps] = await Promise.all([store.swaps(), store.shifts(today, iso(addDays(new Date(), 90))), store.applications()]);
      const mineDates = new Set(sh.filter(s => s.employee_id === S.me.id).map(s => s.date));
      n = sw.filter(w => w.status === 'open' && w.from_employee !== S.me.id && (!w.to_employee || w.to_employee === S.me.id)).length
        + sh.filter(s => !s.employee_id && s.published && !apps.some(a => a.shift_id === s.id) && !mineDates.has(s.date)).length
        + (canPlan() ? sw.filter(w => w.status === 'accepted' && ![w.from_employee, w.taken_by].includes(S.me.id)).length : 0);
    }
    S.pending = n;
    $$('[data-count]').forEach(c => { c.textContent = n; c.classList.toggle('hidden', !n); });
  } catch (e) { /* ignore */ }
}

// Automatische taken (vergeten uit te klokken, herinneringen) max. 1× per 2 minuten vanuit de app
async function maybeRunJobs() {
  if (S.jobsAt && Date.now() - S.jobsAt < 120000) return;
  S.jobsAt = Date.now();
  try { await store.runJobs(); } catch (e) { /* niet kritiek: de database doet dit ook elke 15 min */ }
}

async function go(view) {
  clearInterval(S.timer); clearInterval(S.tick);
  const tok = (S.renderTok = (S.renderTok || 0) + 1);
  // het gekozen scherm meteen vastleggen: een rerender() van een eerdere actie gaat dan naar dit scherm, niet terug
  const changed = ($('#view')?.dataset.view || S.view) !== view;   // ten opzichte van wat er nu staat (ook bij dubbel tikken)
  if (changed && view === 'overzicht') { S.dashTab = ''; S.dashAll = false; S.dashWeek = mondayOf(new Date()); }   // via het menu altijd naar het startscherm
  S.view = view;
  const navV = !canPlan() && ['planning', 'diensten', 'beschikbaar'].includes(view) ? 'mijn' : view;   // medewerker: Team, Open en Beschikbaar horen bij Rooster
  $$('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === navV));
  $('[data-gosettings]')?.classList.toggle('active', view === 'instellingen');
  $('[data-more]')?.classList.toggle('active', !tabsFor().slice(0, 4).some(([k]) => k === navV));
  if (!(await checkMe())) return;
  if (tok !== S.renderTok) return;   // intussen al naar een ander scherm gegaan
  maybeRunJobs();   // niet op wachten: de database doet dit ook zelf
  // Nieuw element per keer: een tragere, oudere laadactie schrijft dan in een losgekoppeld element en niet over dit scherm
  const old = $('#view');
  if (!old) return;
  const el = document.createElement('main'); el.dataset.view = view;   // id 'view' pas bij het wisselen: het oude scherm houdt zijn opmaak
  // Nieuw scherm onzichtbaar opbouwen vóór het oude; pas als het klaar is wisselen (geen knipperen, scrollpositie blijft)
  el.hidden = true; old.parentNode.insertBefore(el, old);
  const y0 = window.scrollY;
  let swapped = false;
  const dim = changed ? setTimeout(() => { if (!swapped) old.classList.add('busy'); }, 120) : 0;   // laden duurt even: oude scherm iets dimmen
  const swap = () => {
    if (swapped || !el.isConnected) return; swapped = true;
    clearTimeout(dim);
    $$('main[data-view], main#view').forEach(m => { if (m !== el) m.remove(); });
    el.id = 'view'; el.hidden = false;
    if (changed) { window.scrollTo(0, 0); el.classList.add('enter'); setTimeout(() => el.classList.remove('enter'), 260); }
    else window.scrollTo(0, Math.min(y0, document.documentElement.scrollHeight));
    const f = S.afterSwap; S.afterSwap = null; if (f) try { f(); } catch (x) { /* niet kritiek */ }
  };
  const slow = setTimeout(() => { if (el.isConnected && !el.childElementCount) { el.innerHTML = '<p class="hint loading">Laden…</p>'; swap(); } }, 600);
  const show = html => { if (el.isConnected && tok === S.renderTok) { el.innerHTML = html; swap(); } };
  try {
    let to;
    await Promise.race([renderView(view, el), new Promise((_, rej) => { to = setTimeout(() => rej(new Error('Het laden duurt te lang. Controleer je verbinding.')), 20000); })]).finally(() => clearTimeout(to));
  } catch (e) {
    console.error(e);
    show(`<div class="card pad"><p class="msg err">Er ging iets mis bij het laden: ${esc(errMsg(e))}</p><button class="btn" data-retry>Opnieuw proberen</button></div>`);
    const r = $('[data-retry]', el); if (r) r.onclick = () => go(view);
  } finally { clearTimeout(slow); if (tok === S.renderTok) swap(); else if (!swapped) el.remove(); }
  if (tok === S.renderTok) refreshBadge();
}
async function renderView(view, el) {
  {
    if (view === 'planning') await viewWeek(el, canPlan());
    else if (view === 'mijn') await viewMine(el);
    else if (view === 'aanvragen') await (isMgr() ? viewRequestsMgr(el) : viewRequestsStaff(el));
    else if (view === 'team') await viewTeam(el);
    else if (view === 'uren') await viewHours(el);
    else if (view === 'klokken') await (canPlan() ? viewClockMgr(el) : viewMine(el, 'klok'));
    else if (view === 'diensten') await viewDiensten(el);
    else if (view === 'beschikbaar') await viewBeschikbaar(el);
    else if (view === 'lijsten') await viewLijsten(el);
    else if (view === 'mijnuren') await viewMyHours(el);
    else if (view === 'kaarten') await viewKaarten(el);
    else if (view === 'meer') await viewMeer(el);
    else if (view === 'nieuws' && !isMgr()) await viewNieuws(el);
    else if (view === 'training') await viewTraining(el);
    else if (view === 'documenten' && (isMgr() || S.hasDocs)) await viewDocumenten(el);
    else if (view === 'offertes' && canPlan()) await viewOffertes(el);
    else if (view === 'instellingen' && isMgr()) await viewSettings(el);
    else if (view === 'overzicht' && canPlan()) await viewDashboard(el);
  }
}
const rerender = () => go(S.view);

/* ================= Kaarten (menukaart, wijnkaart) ================= */
// Een app-kaart (pdf) lezen als lijst: kopjes (groot), gerechten/wijnen (middel), beschrijving, prijs en allergenen.
// Werkt op de vaste opmaak van de Lilou-app-kaarten; lukt het niet, dan opent de kaart gewoon als pdf.
const _menuCache = {};
async function parseMenuPdf(path) {
  if (_menuCache[path]) return _menuCache[path];
  const lib = await loadPdfjs();
  const blob = await store.attachmentBlob(path);
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const out = []; let group = '', section = '', item = null, afterSection = false, sub = '';
  // alleen een ondertitel die iets zegt over hoeveelheid of voor wie (niet 'To start')
  const INFO = /\bvoor \d|\bper (stuk|persoon|glas|fles)|\bgram\b|kinderen|\bstuks\b|\bgangen\b/i;
  const push = () => { if (item) out.push(item); item = null; };
  for (let pn = 1; pn <= doc.numPages; pn++) {
    const page = await doc.getPage(pn);
    const vh = page.getViewport({ scale: 1 }).height;
    const tc = await page.getTextContent();
    // ligaturen (ft, fi, fl) die als los teken in de pdf staan weer als letters lezen
    const LIG = { '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl', '\ufb05': 'ft', '\ufb06': 'st', '\uf037': 'ft' };
    const parts = tc.items.map(t => ({ ...t, str: (t.str || '').replace(/[\ufb00-\ufb06\uf037]/g, c => LIG[c]) })).filter(t => t.str && t.str.trim()).map(t => ({ s: t.str, x: t.transform[4], w: t.width || 0, y: vh - t.transform[5], size: Math.round(Math.hypot(t.transform[2], t.transform[3]) * 10) / 10 }));
    if (parts.some(t => t.size >= 28)) { push(); continue; }   // voorpagina of inhoud
    parts.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines = [];
    parts.forEach(t => { const l = lines.find(l => Math.abs(l.y - t.y) <= 3.5); if (l) { l.parts.push(t); l.size = Math.max(l.size, t.size); } else lines.push({ y: t.y, size: t.size, parts: [t] }); });
    lines.sort((a, b) => a.y - b.y);
    let prevName = false;
    // tekst van een regel; alleen een spatie waar in de pdf ook ruimte zit (geen "‘ Fanatic ’")
    const join = ps => ps.sort((a, b) => a.x - b.x).reduce((acc, t, i, arr) => acc + (i && t.x - (arr[i - 1].x + arr[i - 1].w) > 1.2 && !/\s$/.test(acc) && !/^\s/.test(t.s) ? ' ' : '') + t.s, '').replace(/\s+/g, ' ').trim();
    for (const l of lines) {
      const big = l.parts.filter(t => t.size >= l.size - 0.5);   // alleen de grootste letter (kopje zonder ondertitel)
      const txt = join(l.parts.slice());
      const bigTxt = join(big.slice());
      if (l.size <= 10.5 || !txt) continue;                       // kop- en voetregel
      if (l.size >= 21) { push(); group = bigTxt; section = ''; sub = ''; afterSection = false; prevName = false; continue; }
      if (l.size >= 16.5) { push(); section = bigTxt; afterSection = true; prevName = false; const sm = join(l.parts.filter(t => t.size < l.size - 0.5)); sub = INFO.test(sm) ? sm : ''; continue; }
      if (l.size >= 14.6 && !/€/.test(txt)) {
        if (prevName && item && !item.lines.length) { item.name += ' ' + txt; continue; }
        push(); afterSection = false; prevName = true;
        const tag = (txt.match(/\s(VEGA|VEGAN|NIEUW|(?:BIJ|VANAF) [0-9 &,]+ GANGEN|\d+ stuks)$/i) || [])[1] || '';
        item = { group, section, sub, name: tag ? txt.slice(0, -tag.length).trim() : txt, tag, lines: [], price: '', allergens: '' };
        continue;
      }
      prevName = false;
      if (/^ALLERGENEN\b/i.test(txt)) { if (item) item.allergens = txt.replace(/^ALLERGENEN\s*/i, ''); continue; }
      if (/€/.test(txt)) {
        // "4 gangen  € 79" is zelf een regel op de kaart; "Wijnarrangement + € 44" hoort bij de regel erboven
        const before = txt.split('€')[0].trim();
        const isLabel = !before || before.split(/\s+/).every(w => /^(glas|fles|½|prijs|karaf|p\.p\.|pp)$/i.test(w));
        if (!isLabel && /\+$/.test(before) && item) { item.price = (item.price ? item.price + ' · ' : '') + txt.replace(/\s+/g, ' ').replace(/\b([A-Z])([A-Z]{2,})\b/g, (m, a, b) => a + b.toLowerCase()); continue; }
        if (!isLabel && !/\+$/.test(before)) {
          push(); afterSection = false;
          item = { row: true, group, section, sub, name: before, tag: '', lines: [], price: (txt.match(/€\s*[\d.,]+/g) || []).map(v => v.replace(/\s+/, ' ')).join(' · '), allergens: '' };
          continue;
        }
        // labels (GLAS, FLES, PRIJS, ½ FLES) en bedragen staan los in de pdf: op volgorde koppelen
        const labels = (txt.replace(/€\s*[\d.,]+/g, ' ').match(/½\s*FLES|[A-Za-zÀ-ÿ]+/gi) || []).map(x => x.trim());
        const vals = txt.match(/€\s*[\d.,]+/g) || [];
        const cap = t => t.charAt(0) + t.slice(1).toLowerCase();
        const price = vals.map((v, i) => (labels[i] && !/^prijs$/i.test(labels[i]) ? cap(labels[i]) + ' ' : '') + v.replace(/\s+/, ' ')).join(' · ');
        if (item) item.price = item.price ? item.price + ' · ' + price : price; else if (section) out.push({ group, section, name: section, tag: '', lines: [], price, allergens: '' });
        continue;
      }
      if (!item) { if (!sub && INFO.test(txt) && txt.length <= 40) sub = txt; continue; }   // ondertitel bij een kopje (bv. "Voor 2 personen")
      // onder een prijsregel ("4 gangen € 79") alleen een korte toevoeging; een lange toelichting (bv. "Allergie of dieetwens?…") hoort er niet bij
      if (item.row && (item.closed || txt.length > 30)) { item.closed = true; continue; }
      // doorlopende regel (kleine afstand tot de vorige) aan elkaar; een nieuwe regel in de pdf blijft een nieuwe regel
      const last = item.lines[item.lines.length - 1];
      if (last && item.lastY != null && l.y - item.lastY < 16 && !/[.:]$/.test(last)) item.lines[item.lines.length - 1] = last + ' ' + txt; else item.lines.push(txt);
      item.lastY = l.y;
    }
  }
  push();
  // een label dat in de pdf op een eigen regel staat (bv. "BIJ 5 & 6 GANGEN" onder een lange naam) toch als label tonen
  const TAGRE = /^(VEGA|VEGAN|NIEUW|(?:BIJ|VANAF) [0-9 &,]+ GANGEN|\d+ stuks)$/i;
  out.forEach(it => { if (!it.tag && it.lines.length && TAGRE.test(it.lines[0].trim())) it.tag = it.lines.shift().trim(); });
  out.forEach(it => { delete it.row; delete it.closed; delete it.lastY; it.price = (it.price || '').replace(/(€\s*\d+),(\d)(?!\d)/g, '$1,$20'); });   // € 7,5 → € 7,50
  return (_menuCache[path] = out);
}
let _mlOpening = false;
async function menuList(c) {
  if (_mlOpening || document.querySelector('dialog.menulist[open]')) return;
  _mlOpening = true; setTimeout(() => { _mlOpening = false; }, 1500);
  try { return await menuListOpen(c); } finally { _mlOpening = false; }
}
async function menuListOpen(c) {
  let items;
  if (Array.isArray(c.items) && c.items.length) { items = clone(c.items); items.forEach(it => { if (!it.tag && (it.lines || []).length && /^(VEGA|VEGAN|NIEUW|(?:BIJ|VANAF) [0-9 &,]+ GANGEN|\d+ stuks)$/i.test(it.lines[0].trim())) it.tag = it.lines.shift().trim(); }); }   // door de directie aangepaste lijst
  else { try { items = await parseMenuPdf(c.file_path); } catch (e) { items = []; } items = clone(items); }
  const mgr = isMgr();
  if (items.length < 3 && !(mgr && items.length)) return fileViewer(c.file_path, c.title, c.file_type);   // geen app-kaart: gewoon de pdf
  let secs = [];
  const keyOf = it => it.group + '|' + it.section;
  const calcSecs = () => {
    secs = [];
    items.forEach(it => { const k = keyOf(it); if (!secs.some(x => x.k === k)) secs.push({ k, group: it.group, section: it.section || it.group, sub: it.sub || '' }); });
    const low = t => t.charAt(0).toLowerCase() + t.slice(1);
    secs.forEach(x => {
      let l = /^per persoon$/i.test(x.section) && x.group ? `${x.group} · per persoon`
        : secs.filter(y => y.section === x.section).length > 1 || /^per glas$/i.test(x.group || '') ? `${x.section} · ${low(x.group || '')}` : x.section;
      if (x.sub && !l.toLowerCase().includes(x.sub.toLowerCase())) l += ` · ${low(x.sub)}`;
      x.label = l;
    });
  };
  calcSecs();
  let cur = 'alle', q = '', edit = false, alg = false;
  const A = (c.allergens ||= {});
  const pend = {};   // allergenen die de directie aan het aanpassen is, nog niet opgeslagen
  const dlg = document.createElement('dialog');
  dlg.className = 'viewer menulist';
  dlg.setAttribute('aria-labelledby', 'ml-name');
  dlg.innerHTML = `<div class="viewer-bar"><strong class="viewer-name" id="ml-name">${esc(c.title)}</strong>${mgr ? '<button type="button" class="btn sm" data-mlalg aria-pressed="false">Allergenen</button><button type="button" class="btn sm" data-mledit aria-pressed="false">Bewerken</button>' : ''}<button type="button" class="x" data-mlclose aria-label="Sluiten">×</button></div>
    <div class="ml-tools"><input type="search" placeholder="Zoeken, bv. truffel of Bourgogne" aria-label="Zoeken in ${esc(c.title)}" data-mlq>
      <div class="ml-chips" role="tablist" data-mlchips></div></div>
    <div class="ml-body" data-mlbody></div>`;
  document.body.append(dlg);
  const body = $('[data-mlbody]', dlg);
  const norm = t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const drawChips = () => {
    if (cur !== 'alle' && !secs.some(x => x.k === cur)) cur = 'alle';
    $('[data-mlchips]', dlg).innerHTML = [{ k: 'alle', label: 'Alles' }, ...secs].map(x => `<button type="button" role="tab" aria-selected="${x.k === cur}" data-mlsec="${esc(x.k)}" class="${x.k === cur ? 'on' : ''}">${esc(x.label)}</button>`).join('');
  };
  const draw = (keepScroll) => {
    const top = body.scrollTop;
    const nq = norm(q.trim());
    const show = items.filter(it => (cur === 'alle' || keyOf(it) === cur) && (!nq || norm([it.name, it.tag, ...it.lines, it.section].join(' ')).includes(nq)));
    let lastK = '';
    const isInfo = it => c.show_pdf && !String(it.allergens || '').trim();
    const dishes = [...new Set(items.filter(it => !isPriceRow(it) && !isInfo(it)).map(it => algKey(it.name)))];
    const nOk = dishes.filter(k => A[k]?.ok).length;
    const algBar = alg ? `<div class="ml-edbar algbar"><p><strong>${nOk} van ${dishes.length} gerechten gecontroleerd</strong></p><p class="hint">Groen = zit erin. Tik op een allergeen om het aan of uit te zetten. Klopt het? Tik op <strong>✓ Klopt</strong>. Pas daarna ziet het team de allergenen.</p></div>` : '';
    const tools = alg ? algBar : edit ? `<div class="ml-edbar"><button type="button" class="btn primary" data-mladd>+ Gerecht toevoegen</button>${Array.isArray(c.items) && c.items.length ? '<button type="button" class="linkbtn small" data-mlreset>Opnieuw uit de pdf halen</button>' : ''}<p class="hint">Tik op een gerecht om het te wijzigen, te verplaatsen of weg te halen. Wijzigingen ziet het team meteen.</p></div>` : '';
    // één melding bovenaan als niet alle gerechten gecontroleerd zijn (niet onder elk gerecht herhalen)
    const shownDishes = show.filter(it => !isPriceRow(it) && !isInfo(it)), notOk = shownDishes.filter(it => !A[algKey(it.name)]?.ok && !(it.allergens && !/niet bekend/i.test(it.allergens))).length;
    const drinks = /^\s*(wijn|drank|cocktail|bar)/i.test(c.title || '');
    const algBanner = drinks && !alg && !edit ? `<p class="ml-all unk ml-algbanner">${ico('alert')}<span><b>Allergenen:</b> wijn bevat altijd <b>sulfiet</b>. Vraagt een gast naar andere allergenen? Vraag het na bij de shiftleader.</span></p>`
      : !alg && !edit && notOk ? `<p class="ml-all unk ml-algbanner">${ico('alert')}<span><b>Allergenen</b> ${notOk === shownDishes.length ? 'nog niet gecontroleerd door de keuken' : `bij ${notOk} van de ${shownDishes.length} gerechten nog niet gecontroleerd`}. Staat er bij een gerecht geen allergenen-regel? Vraag het altijd na in de keuken.</span></p>` : '';
    body.innerHTML = tools + algBanner + (show.length ? show.map(it => {
      const k = keyOf(it), head = k !== lastK ? `<h3 class="ml-sec">${esc(secs.find(x => x.k === k)?.label || it.section)}</h3>` : ''; lastK = k;
      const unknown = !it.allergens || /niet bekend/i.test(it.allergens);
      const ak = algKey(it.name), ae = A[ak];
      if (alg && !isPriceRow(it)) {
        const sel = pend[ak] || new Set(ae ? ae.codes || [] : algFromText(it.allergens)), changed = !!pend[ak];
        return head + `<article class="ml-item algitem ${ae?.ok && !changed ? 'okd' : ''}"><div class="ml-top"><strong>${esc(it.name)}</strong></div>${it.lines.length ? `<p>${esc(it.lines.join(' · '))}</p>` : ''}
          ${it.allergens && !ae ? `<p class="hint">Op de kaart: ${esc(it.allergens)}</p>` : ''}
          <div class="algchips" role="group" aria-label="Allergenen ${esc(it.name)}">${ALG.map(([k, l]) => `<button type="button" class="algc ${sel.has(k) ? 'on' : ''}" data-algc="${esc(ak)}|${k}" aria-pressed="${sel.has(k)}">${l}</button>`).join('')}</div>
          <div class="algfoot"><span class="pill ${ae?.ok && !changed ? 'ok' : 'warn'}">${changed ? 'Gewijzigd, nog bevestigen' : ae?.ok ? `✓ Gecontroleerd${ae.by ? ' door ' + esc(ae.by.split(' ')[0]) : ''}` : ae ? 'Voorstel, nog controleren' : 'Nog niet ingevuld'}</span>${ae?.ok && !changed ? '' : `<button type="button" class="btn sm primary" data-algok="${esc(ak)}">✓ Klopt</button>`}</div></article>`;
      }
      const algLine = isPriceRow(it) ? ''
        : ae?.ok ? `<p class="ml-all"><b>Allergenen</b> ${ae.codes.length ? esc(algNames(ae.codes)) : 'geen van de 14 allergenen'}</p>`
        : ae && mgr ? `<p class="ml-all unk"><b>Voorstel</b> ${ae.codes.length ? esc(algNames(ae.codes)) : 'geen'} · nog controleren</p>`
        : it.allergens && !unknown ? `<p class="ml-all"><b>Allergenen</b> ${esc(it.allergens)}</p>` : '';
      const inner = `<div class="ml-top"><strong data-noi18n>${esc(it.name)}</strong>${it.tag ? `<span class="pill" data-noi18n>${esc(it.tag)}</span>` : ''}${edit ? `<span class="ml-pen">${ico('pen')}Wijzig</span>` : ''}</div>
        ${it.lines.map(l => `<p data-noi18n>${esc(l)}</p>`).join('')}
        ${it.price ? `<p class="ml-price" data-noi18n>${esc(it.price)}</p>` : ''}
        ${algLine}`;
      return head + (edit ? `<button type="button" class="ml-item ml-ed" data-mlitem="${items.indexOf(it)}">${inner}</button>` : `<article class="ml-item">${inner}</article>`);
    }).join('') : '<p class="hint" style="padding:16px">Niets gevonden.</p>') + (c.show_pdf && c.file_path && !alg && !edit ? `<div class="ml-pdf"><button type="button" class="btn block" data-mlpdf>${ico('file')}Bekijk de pdf</button></div>` : '');
    body.scrollTop = keepScroll ? top : 0;
  };
  const persist = async next => {
    await store.saveMenuCard({ ...c, items: next });
    c.items = next; items = clone(next); calcSecs(); drawChips(); draw(true);
  };
  const dishDialog = idx => {
    const it = idx == null ? { group: '', section: '', name: '', tag: '', lines: [], price: '', allergens: '' } : items[idx];
    const curK = idx == null ? (cur !== 'alle' ? cur : secs[0]?.k || '') : keyOf(it);
    openDialog(idx == null ? 'Gerecht toevoegen' : 'Gerecht wijzigen', `
      <label class="field">Categorie<select name="sec">${secs.map(x => `<option value="${esc(x.k)}" ${x.k === curK ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}<option value="__new">+ Nieuwe categorie…</option></select></label>
      <label class="field" data-newsec hidden>Naam nieuwe categorie<input name="newsec" maxlength="40" placeholder="bv. Dessert"></label>
      <label class="field">Naam gerecht<input name="name" required maxlength="80" value="${esc(it.name)}"></label>
      <label class="field">Beschrijving <small class="hint">(elke regel apart)</small><textarea name="lines" rows="3" maxlength="600">${esc(it.lines.join('\n'))}</textarea></label>
      <div class="row"><label class="field">Prijs<input name="price" maxlength="60" value="${esc(it.price)}" placeholder="bv. 24 of Glas € 12 · Fles € 70"></label>
      <label class="field">Label <small class="hint">(mag leeg)</small><input name="tag" maxlength="30" value="${esc(it.tag)}" placeholder="bv. VEGA, NIEUW"></label></div>
      <label class="field">Allergenen<input name="allergens" maxlength="200" value="${esc(it.allergens)}" placeholder="bv. gluten, ei, melk"></label>
      <div class="dlg-foot">${idx == null ? '' : '<button class="btn danger" value="delete" formnovalidate>Weghalen</button>'}<button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
      onReady(d) { const sel = $('[name=sec]', d), box = $('[data-newsec]', d); const f = () => { box.hidden = sel.value !== '__new'; $('[name=newsec]', d).required = !box.hidden; }; sel.onchange = f; f(); },
      async onSubmit(fd, action) {
        const next = clone(items), items0 = clone(items);
        if (action === 'delete') {
          if (!await ask(`"${it.name}" van de kaart halen?`, 'Weghalen')) throw 'cancel';
          next.splice(idx, 1); await persist(next); toast('Gerecht weggehaald'); return;
        }
        const name = String(fd.get('name') || '').trim(); if (!name) throw new Error('Geef het gerecht een naam.');
        let group, section;
        if (fd.get('sec') === '__new') { section = String(fd.get('newsec') || '').trim(); group = ''; if (!section) throw new Error('Geef de nieuwe categorie een naam.'); }
        else { const x = secs.find(y => y.k === fd.get('sec')); group = x.group; section = x.section === x.group && !items.some(i => keyOf(i) === x.k && i.section) ? '' : x.section; }
        let price = String(fd.get('price') || '').trim();
        if (/^\d+([.,]\d{1,2})?$/.test(price)) price = '€ ' + price.replace('.', ',').replace(/,(\d)$/, ',$10');
        const rec = { group, section, name, tag: String(fd.get('tag') || '').trim(), lines: String(fd.get('lines') || '').split('\n').map(l => l.trim()).filter(Boolean), price, allergens: String(fd.get('allergens') || '').trim() };
        const k = keyOf(rec);
        if (idx != null && keyOf(next[idx]) === k) next[idx] = rec;   // zelfde categorie: op zijn plek laten
        else {
          if (idx != null) next.splice(idx, 1);
          let at = -1; next.forEach((i, n) => { if (keyOf(i) === k) at = n; });
          if (at < 0) next.push(rec); else next.splice(at + 1, 0, rec);   // achteraan in zijn categorie
        }
        await persist(next);
        const nk = algKey(rec.name), old = idx == null ? null : items0[idx];
        if (A[nk]?.ok && (!old || algKey(old.name) !== nk || old.lines.join('|') !== rec.lines.join('|') || (old.allergens || '') !== rec.allergens)) {
          try { A[nk] = await store.setMenuAllergens(c.id, nk, A[nk].codes || [], false); draw(true); toast('Gerecht bijgewerkt. Controleer de allergenen opnieuw.'); return; } catch (x) { /* melding hieronder */ }
        }
        toast(idx == null ? 'Gerecht toegevoegd' : 'Gerecht bijgewerkt');
      },
    });
  };
  dlg.addEventListener('close', () => { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); });
  dlg.addEventListener('click', async ev => {
    if (ev.target.closest('[data-mlpdf]')) return fileViewer(c.file_path, c.title, c.file_type);
    if (ev.target.closest('[data-mlclose]')) { if (Object.keys(pend).length && !await ask('Je hebt allergenen aangepast maar nog niet bevestigd met ✓ Klopt. Toch sluiten?', 'Sluiten')) return; dlg.close(); if (S.view === 'kaarten') rerender(); return; }
    const ab = ev.target.closest('[data-mlalg]');
    if (ab) {
      alg = !alg; ab.classList.toggle('on', alg); ab.setAttribute('aria-pressed', alg); ab.textContent = alg ? 'Klaar' : 'Allergenen';
      if (alg && edit) { edit = false; const eb = $('[data-mledit]', dlg); eb.textContent = 'Bewerken'; eb.setAttribute('aria-pressed', false); eb.classList.remove('primary'); }
      return draw();
    }
    const ac = ev.target.closest('[data-algc]');
    if (ac) { const [k, code] = ac.dataset.algc.split('|'); const src = items.find(i => algKey(i.name) === k); const set = pend[k] || new Set(A[k] ? A[k].codes || [] : algFromText(src?.allergens)); if (set.has(code)) set.delete(code); else set.add(code); pend[k] = set; return draw(true); }
    const ao = ev.target.closest('[data-algok]');
    if (ao) {
      const k = ao.dataset.algok; const src = items.find(i => algKey(i.name) === k);
      const codes = [...(pend[k] || new Set(A[k] ? A[k].codes || [] : algFromText(src?.allergens)))];
      if (!codes.length && !await ask(`Weet je zeker dat "${src?.name || k}" géén van de 14 allergenen bevat? Het team ziet dan "geen van de 14 allergenen".`, 'Ja, klopt')) return;
      ao.disabled = true;
      try { A[k] = await store.setMenuAllergens(c.id, k, codes, true); delete pend[k]; toast('Allergenen vastgelegd'); }
      catch (x) { toast(errMsg(x), 'error'); }
      return draw(true);
    }
    const e = ev.target.closest('[data-mledit]');
    if (e) { if (alg) { alg = false; const b2 = $('[data-mlalg]', dlg); b2.textContent = 'Allergenen'; b2.setAttribute('aria-pressed', false); b2.classList.remove('on'); } edit = !edit; e.textContent = edit ? 'Klaar' : 'Bewerken'; e.setAttribute('aria-pressed', edit); e.classList.toggle('primary', edit); return draw(true); }
    if (ev.target.closest('[data-mladd]')) return dishDialog(null);
    const it = ev.target.closest('[data-mlitem]'); if (it) return dishDialog(+it.dataset.mlitem);
    if (ev.target.closest('[data-mlreset]')) {
      if (!await ask('Je eigen wijzigingen vervallen en de lijst wordt weer uit de pdf gelezen. Doorgaan?', 'Uit de pdf halen')) return;
      try { await store.saveMenuCard({ ...c, items: null }); c.items = null; dlg.close(); toast('Lijst komt weer uit de pdf'); return menuList(c); } catch (x) { return toast(errMsg(x), 'error'); }
    }
    const b = ev.target.closest('[data-mlsec]'); if (b) { cur = b.dataset.mlsec; $$('[data-mlsec]', dlg).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); b.scrollIntoView({ inline: 'center', block: 'nearest' }); draw(); }
  });
  dlg.addEventListener('cancel', async ev => { if (!Object.keys(pend).length) return; ev.preventDefault(); if (await ask('Je hebt allergenen aangepast maar nog niet bevestigd met ✓ Klopt. Toch sluiten?', 'Sluiten')) dlg.close(); });
  $('[data-mlq]', dlg).addEventListener('input', ev => { q = ev.target.value; draw(); });
  drawChips(); draw();
  dlg.showModal();
}
async function staticBlob(path) {
  const r = await fetch(path.slice(7), { cache: 'no-cache' });
  if (!r.ok) throw new Error('Bestand niet gevonden');
  return r.blob();
}
async function viewKaarten(el) {
  const cards = await store.menuCards();
  const mgr = isMgr();
  const isImg = c => /^image\//.test(c.file_type || '');
  el.innerHTML = `
    <div class="page-head"><div><h1>Menukaarten</h1><p>Alle actuele kaarten: menukaart, lunch, bites, wijn en het seizoensmenu. Tik om te openen.</p></div>${mgr ? '<button class="btn primary" data-kadd>+ Menukaart toevoegen</button>' : ''}</div>
    ${cards.length ? `<div class="kgrid">${cards.map(c => `<div class="card kcard">
        <button type="button" class="kopen" data-kopen="${c.id}"><span class="kic">${isImg(c) ? ico('file') : ico('book')}</span><span class="kt"><strong>${esc(c.title)}</strong><small>${isNaN(new Date(c.updated_at)) ? '' : `Bijgewerkt ${esc(fmtShort(iso(new Date(c.updated_at))))}`}${mgr && Object.values(c.allergens || {}).some(v => !v.ok) ? ` · <span class="algtodo">allergenen van ${Object.values(c.allergens).filter(v => !v.ok).length} gerechten nog controleren</span>` : ''}</small></span><span class="chev" aria-hidden="true">›</span></button>
        ${mgr ? `<div class="kact"><button type="button" class="linkbtn small" data-kedit="${c.id}">Vervangen of naam wijzigen</button><button type="button" class="linkbtn small danger" data-kdel="${c.id}">Verwijderen</button></div>` : ''}
      </div>`).join('')}</div>`
      : `<div class="card empty">${mgr ? 'Nog geen kaarten. Tik op <strong>+ Menukaart toevoegen</strong> en kies een pdf of foto van de menukaart, wijnkaart of bites.' : 'De kaarten staan hier zodra de directie ze heeft toegevoegd.'}</div>`}`;
  const openCard = c => (/pdf/.test(c.file_type || '') ? menuList(c) : fileViewer(c.file_path, c.title, c.file_type));
  if (S.openCard) { const c = cards.find(x => x.id === S.openCard); S.openCard = null; if (c) setTimeout(() => openCard(c), 50); }
  el.onclick = async ev => {
    const o = ev.target.closest('[data-kopen]'); if (o) return openCard(cards.find(x => x.id === o.dataset.kopen));
    if (ev.target.closest('[data-kadd]')) return menuCardDialog();
    const e = ev.target.closest('[data-kedit]'); if (e) return menuCardDialog(cards.find(x => x.id === e.dataset.kedit));
    const d = ev.target.closest('[data-kdel]');
    if (d) { const c = cards.find(x => x.id === d.dataset.kdel); if (!await ask(`"${c.title}" verwijderen? Medewerkers zien hem dan niet meer.`, 'Verwijderen')) return; try { await store.deleteMenuCard(c.id); toast('Kaart verwijderd'); } catch (x) { toast(errMsg(x), 'error'); } return rerender(); }
  };
}
function menuCardDialog(c = {}) {
  const isNew = !c.id;
  // tekstkaart (tekst in de app met de pdf eronder): de pdf vervangen of weghalen zonder dat de tekst vervalt
  if (!isNew && c.show_pdf && Array.isArray(c.items) && c.items.length) return openDialog('Kaart bijwerken', `
    <label class="field">Naam<input name="title" maxlength="60" required value="${esc(c.title || '')}"></label>
    <label class="field">${c.file_path ? 'Nieuwe pdf (laat leeg om de pdf te houden)' : 'Pdf toevoegen (mag leeg blijven)'}<input type="file" name="file" accept="application/pdf"></label>
    <p class="hint" style="margin:0">${c.file_path ? `Nu: <span data-noi18n>${esc(c.file_name || 'pdf')}</span>. ` : 'Er staat nu geen pdf onder deze kaart. '}De tekst in de app blijft staan. Maximaal 10 MB.</p>
    <div class="dlg-foot">${c.file_path ? '<button type="button" class="btn dangerline" data-pdfdel>Pdf verwijderen</button>' : ''}<button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    onReady(dlg) {
      const b = $('[data-pdfdel]', dlg); if (b) b.onclick = async () => {
        if (!await ask('De pdf onder deze kaart verwijderen? De tekst in de app blijft staan.', 'Verwijderen')) return;
        try {
          await store.saveMenuCard({ id: c.id, title: c.title, file_path: '', file_name: null, file_type: 'application/pdf', show_pdf: true });
          if (c.file_path && !c.file_path.startsWith('static:') && store.deleteAttachment) store.deleteAttachment(c.file_path).catch(() => {});
          delete _menuCache[c.file_path]; dlg.close(); toast('Pdf verwijderd'); rerender();
        } catch (x) { toast(errMsg(x), 'error'); }
      };
    },
    async onSubmit(fd) {
      const title = String(fd.get('title') || '').trim(); if (!title) throw new Error('Geef de kaart een naam.');
      const file = fd.get('file'); const rec = { id: c.id, title, file_path: c.file_path, file_name: c.file_name, file_type: c.file_type || 'application/pdf', show_pdf: true };
      if (file && file.size) {
        if (!/^application\/pdf/.test(file.type || '')) throw new Error('Kies een pdf.');
        const up = await store.uploadAttachment(file);
        Object.assign(rec, { file_path: up.path, file_name: up.name, file_type: up.type });
        await store.saveMenuCard(rec);
        if (c.file_path && !c.file_path.startsWith('static:') && store.deleteAttachment) store.deleteAttachment(c.file_path).catch(() => {});
      } else await store.saveMenuCard(rec);
      delete _menuCache[c.file_path]; toast('Kaart bijgewerkt'); rerender();
    },
  });
  openDialog(isNew ? 'Kaart toevoegen' : 'Kaart bijwerken', `
    <label class="field">Naam<input name="title" maxlength="60" required value="${esc(c.title || '')}" placeholder="bv. Menukaart, Wijnkaart, Bites, Kerstmenu"></label>
    <label class="field">${isNew ? 'Bestand (pdf of foto)' : 'Nieuw bestand (laat leeg om alleen de naam te wijzigen)'}<input type="file" name="file" accept="application/pdf,image/*" ${isNew ? 'required' : ''}></label>
    <p class="hint" style="margin:0">Maximaal 10 MB. Een pdf van de drukker of een scherpe foto van de kaart werkt het best.${Array.isArray(c.items) && c.items.length ? ' <strong>Let op:</strong> met een nieuw bestand vervallen de gerechten die je in de app hebt aangepast.' : ''}</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">${isNew ? 'Toevoegen' : 'Opslaan'}</button></div>`, {
    async onSubmit(fd) {
      const title = String(fd.get('title') || '').trim(); if (!title) throw new Error('Geef de kaart een naam.');
      const file = fd.get('file'); let rec = { id: c.id, title, file_path: c.file_path, file_name: c.file_name, file_type: c.file_type };
      if (file && file.size) {
        if (!/^(application\/pdf|image\/)/.test(file.type || '')) throw new Error('Kies een pdf of een foto.');
        const up = await store.uploadAttachment(file); const old = c.file_path;
        rec = { ...rec, file_path: up.path, file_name: up.name, file_type: up.type, items: null };   // nieuwe pdf: lijst weer uit de pdf
        if (c.allergens && Object.keys(c.allergens).length) { rec.allergens = Object.fromEntries(Object.entries(c.allergens).map(([k, v]) => [k, { ...v, ok: false }])); rec.allergensReset = true; }   // nieuwe kaart: allergenen opnieuw controleren
        await store.saveMenuCard(rec);
        if (old && !old.startsWith('static:') && store.deleteAttachment) store.deleteAttachment(old).catch(() => {});
      } else await store.saveMenuCard(rec);
      delete _menuCache[c.file_path]; toast(isNew ? 'Kaart toegevoegd' : 'Kaart bijgewerkt'); rerender();
    },
  });
}

/* ================= Meer (telefoon): eigen pagina, zoals Shiftbase en bankapps ================= */
async function viewMeer(el) {
  if (!canPlan()) return viewMeerStaff(el);
  const rest = tabsFor().slice(4);
  const ini = esc(S.me.name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase());
  const role = isMgr() ? 'Directie' : S.me.role === 'planner' ? 'Shiftleader' : esc(S.me.position || 'Team');
  const row = (attr, iconHTML, label, sub) => `<button type="button" class="mrow" ${attr}><span class="mic">${iconHTML}</span><span class="mt">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="chev" aria-hidden="true">›</span></button>`;
  const SUB = { team: isMgr() ? 'Medewerkers, contracten en lonen' : 'Wie werkt wanneer', planning: canPlan() ? 'Rooster maken' : 'Het rooster van iedereen', beschikbaar: 'Wanneer je kunt werken', kaarten: 'Menu, lunch, bites en wijn', aanvragen: isMgr() ? 'Verlof en ruilen' : 'Vrij vragen en je verlofsaldo', lijsten: 'Afvinken en registraties', uren: 'Gewerkte uren en export voor de salarisadministratie', klokken: 'In- en uitklokken', diensten: 'Ruilen en open diensten', training: 'Wijnkennis en quiz', offertes: 'Voor groepen en bedrijven, als pdf', documenten: isMgr() ? 'Functieprofielen en takenlijsten' : 'Jouw taken en verantwoordelijkheden' };
  const main = [
    ...rest.map(([k, l]) => row(`data-mgo="${k}"`, navIco(k), esc(l), SUB[k] || '')),
    ...(isMgr() ? [] : [row('data-mgo="mijnuren"', ico('clock'), 'Mijn uren', 'Gewerkt en goedgekeurd'), row('data-msick', ico('therm'), 'Ziek melden', 'Je melding gaat naar de directie')]),
    ...(isMgr() ? [row('data-mgo="instellingen"', ICON.settings, 'Instellingen', 'Functies, lijsten, locatie')] : []),
    ...(canRecipes() ? [recipeLink('mrow', `<span class="mic">${ico('clip')}</span><span class="mt">Recepten<small>Opent de receptenapp</small></span><span class="chev" aria-hidden="true">↗</span>`)] : []),
  ];
  el.innerHTML = `
    <div class="page-head"><div><h1>Meer</h1></div></div>
    <button type="button" class="card meer-me" data-mprofile><span class="ms-av" aria-hidden="true">${ini}</span><span class="mt"><strong>${esc(S.me.name)}</strong><small>${role} · Mijn profiel</small></span><span class="chev" aria-hidden="true">›</span></button>
    ${main.length ? `<h2 class="meer-h">Onderdelen</h2><div class="card meer-list">${main.join('')}</div>` : ''}
    <h2 class="meer-h">Handig</h2>
    <div class="card meer-list">
      ${row('data-mphones', ico('phone'), 'Telefoonlijst', 'Collega\'s bellen of appen')}
      ${row('data-mnood', ico('alert'), 'Noodnummers', '112, gaslucht, huisartsenpost')}
      ${row('data-mrules', ico('book'), 'Afspraken', 'Hoe we werken bij ' + esc(CFG.bedrijf || 'ons'))}
      ${row('data-mlang data-noi18n', '<span aria-hidden="true" style="font-size:18px">🌐</span>', 'Taal / Language', LANG === 'en' ? 'English · tap for Nederlands' : 'Nederlands · tik voor English')}
    </div>
    <div class="card meer-list meer-out">${row('data-mout', ICON.logout, 'Uitloggen', '')}</div>`;
  el.onclick = ev => {
    const g = ev.target.closest('[data-mgo]'); if (g) return go(g.dataset.mgo);
    if (ev.target.closest('[data-mrules]')) return rulesViewer();
    if (ev.target.closest('[data-msick]')) return sickDialog();
    if (ev.target.closest('[data-mlang]')) return setLang(LANG === 'en' ? 'nl' : 'en');
    if (ev.target.closest('[data-mnood]')) return noodDialog();
    if (ev.target.closest('[data-mprofile]')) return profileDialog();
    if (ev.target.closest('[data-mphones]')) return phonesDialog();
    if (ev.target.closest('[data-mout]')) return signOut();
  };
}
// Meer voor de medewerker: vier grote tegels voor wat je het vaakst zoekt, de rest in groepjes
async function viewMeerStaff(el) {
  const ini = esc(S.me.name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase());
  const tdy = todayIso();
  const reqs = await store.requests().catch(() => []);
  const sick = reqs.find(r => r.employee_id === S.me.id && r.type === 'ziek' && r.status !== 'rejected' && r.start_date <= tdy && !r.recovered_at && (r.end_date >= tdy || r.open_end));
  const tile = (attr, icon, label, sub) => `<button type="button" class="card mtile" ${attr}><span class="mic">${icon}</span><span class="mt"><strong>${label}</strong><small>${sub}</small></span></button>`;
  const row = (attr, iconHTML, label, sub) => `<button type="button" class="mrow" ${attr}><span class="mic">${iconHTML}</span><span class="mt">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="chev" aria-hidden="true">›</span></button>`;
  el.innerHTML = `
    <div class="page-head"><div><h1>Meer</h1></div></div>
    <button type="button" class="card meer-me" data-mprofile><span class="ms-av" aria-hidden="true">${ini}</span><span class="mt"><strong>${esc(S.me.name)}</strong><small>${esc(S.me.position || 'Team')} · Mijn profiel</small></span><span class="chev" aria-hidden="true">›</span></button>
    <h2 class="meer-h">Snel naar</h2>
    <div class="mtiles">
      ${tile('data-mgo="aanvragen"', ico('cal'), 'Verlof', 'Vrij vragen')}
      ${tile('data-mgo="mijnuren"', ico('clock'), 'Mijn uren', 'Gewerkte uren')}
      ${sick ? tile(`data-mbetter="${sick.id}"`, ico('therm'), 'Beter melden', 'Je bent ziek gemeld') : tile('data-msick', ico('therm'), 'Ziek melden', 'Geef het door')}
      ${tile('data-mphones', ico('phone'), 'Telefoonlijst', 'Bellen of appen')}
    </div>
    <h2 class="meer-h">Informatie</h2>
    <div class="card meer-list">
      ${row('data-mgo="training"', ico('glass'), 'Training', 'Wijnkennis en quiz')}
      ${S.hasDocs ? row('data-mgo="documenten"', ico('docfile'), 'Functieprofiel', 'Jouw taken en verantwoordelijkheden') : ''}
      ${row('data-mgo="nieuws"', ico('chat'), 'Nieuws', 'Mededelingen van ' + esc(CFG.bedrijf || 'ons'))}
      ${canRecipes() ? recipeLink('mrow', `<span class="mic">${ico('clip')}</span><span class="mt">Recepten<small>Opent de receptenapp</small></span><span class="chev" aria-hidden="true">↗</span>`) : ''}
    </div>
    <h2 class="meer-h">Werken bij ${esc(CFG.bedrijf || 'ons')}</h2>
    <div class="card meer-list">
      ${row('data-mrules', ico('book'), 'Afspraken', 'Hoe we werken bij ' + esc(CFG.bedrijf || 'ons'))}
      ${row('data-mnood', ico('alert'), 'Noodnummers', '112, gaslucht, huisartsenpost')}
    </div>
    <h2 class="meer-h">Instellingen</h2>
    <div class="card meer-list">
      ${row('data-mlang data-noi18n', '<span aria-hidden="true" style="font-size:18px">🌐</span>', 'Taal / Language', LANG === 'en' ? 'English · tap for Nederlands' : 'Nederlands · tik voor English')}
      ${row('data-mout', ICON.logout, 'Uitloggen', '')}
    </div>`;
  el.onclick = async ev => {
    const g = ev.target.closest('[data-mgo]'); if (g) return go(g.dataset.mgo);
    if (ev.target.closest('[data-mrules]')) return rulesViewer();
    if (ev.target.closest('[data-msick]')) return sickDialog();
    const bt = ev.target.closest('[data-mbetter]');
    if (bt) { if (!await ask('Ben je weer beter? De directie krijgt een melding en je ziekmelding stopt vandaag.', 'Ik ben weer beter')) return; try { await store.sickRecover(bt.dataset.mbetter); toast('Fijn dat je weer beter bent!'); rerender(); } catch (x) { toast(errMsg(x), 'error'); } return; }
    if (ev.target.closest('[data-mlang]')) return setLang(LANG === 'en' ? 'nl' : 'en');
    if (ev.target.closest('[data-mnood]')) return noodDialog();
    if (ev.target.closest('[data-mprofile]')) return profileDialog();
    if (ev.target.closest('[data-mphones]')) return phonesDialog();
    if (ev.target.closest('[data-mout]')) return signOut();
  };
}
// Nieuws: alle mededelingen van het prikbord op één plek (ook wat je al gelezen hebt)
async function viewNieuws(el) {
  const html = await boardHTML('all').catch(() => '');
  el.innerHTML = `
    <div class="page-head"><div><button type="button" class="backlink" data-nwback>‹ Terug</button><h1>Nieuws</h1></div></div>
    <div class="mlean">${html || '<div class="card empty">Er zijn nog geen mededelingen.</div>'}</div>`;
  const boardClick = bindBoard(el);
  el.onclick = async ev => { if (ev.target.closest('[data-nwback]')) return go('meer'); await boardClick(ev); };
}
/* ================= Documenten (alleen directie): functieprofielen, takenlijsten, taakverdeling ================= */
// voorbeeld voor de demo; de echte documenten staan in de database (tabel mgmt_documents, alleen leesbaar voor de directie)
const DEMO_DOCS = [
  { id: 'd1', slug: 'bedrijfsleider', category: 'Functieprofielen', title: 'Bedrijfsleider', sort: 0, updated_at: '2026-12-17T09:00:00Z', body: 'Voorbeeld van een functieprofiel.\n\n## Plaats in de organisatie\n\n- Rapporteert aan: de eigenaar/chef\n- Geeft leiding aan: de bediening\n\n## Kerntaken\n\n**Gastbeleving**\n\n- Bewaakt de standaard van service.\n\n## Resultaatgebieden\n\n| Gebied | Waarop wordt gestuurd |\n| --- | --- |\n| Omzet | Omzet per dienst |\n| Team | Verloop en verzuim |\n\n## Nog in te vullen\n\n- [ ] Contracturen\n- [ ] Startdatum\n\n## Bronnen\n\n- [KHN: Horeca-cao](https://khn.nl/kennis/cao)' },
  { id: 'd2', slug: 'taakverdeling', category: 'Overzichten', title: 'Taakverdeling leiding', sort: 2, updated_at: '2026-12-17T09:00:00Z', body: 'Wie doet wat in de leiding.\n\n| Onderwerp | Eigenaar/chef | Bedrijfsleider |\n| --- | --- | --- |\n| Keuken en menu | Verantwoordelijk | Stemt af |\n| Roosters | – | Stelt vast |' },
  { id: 'd3', slug: 'bediening', category: 'Takenlijsten', title: 'Medewerker bediening', sort: 5, updated_at: '2026-12-17T09:00:00Z', body: 'Voorbeeld van een takenlijst.\n\n**Rapporteert aan:** assistent-bedrijfsleider\n\n## Taken\n\n- Ontvangt gasten.\n- Neemt bestellingen op.' },
];
// eenvoudige opmaak: kopjes, opsommingen, afvinkpunten, tabellen, vet en links. Alles wordt eerst onschadelijk gemaakt.
function docHTML(md) {
  const inline = t => esc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = [], lines = String(md || '').split('\n');
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^#{1,3} /.test(l)) { out.push(`<h2>${inline(l.replace(/^#+ /, ''))}</h2>`); i++; continue; }
    if (/^\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.replace(/^\||\|\s*$/g, '').split('|').map(c => c.trim());
      const body = rows.filter(r => !/^\|[\s|:-]+$/.test(r)).map(cells), head = body.shift() || [];
      out.push(`<div class="doctab"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map((c, n) => `<td data-l="${esc(head[n] || '')}">${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^- /.test(l)) {
      const items = []; while (i < lines.length && /^- /.test(lines[i])) items.push(lines[i++].slice(2));
      const todo = items.every(x => /^\[[ x]\] /.test(x));
      out.push(`<ul${todo ? ' class="doctodo"' : ''}>${items.map(x => `<li>${todo ? '<span class="docbox" aria-hidden="true"></span>' : ''}<span>${inline(todo ? x.slice(4) : x)}</span></li>`).join('')}</ul>`);
      continue;
    }
    out.push(`<p>${inline(l)}</p>`); i++;
  }
  return out.join('');
}
async function viewDocumenten(el) {
  const own = !isMgr();                                   // medewerker: alleen het eigen functieprofiel
  const docs = await store.documents();
  const names = own ? {} : Object.fromEntries((await store.employees().catch(() => [])).map(e => [e.id, e.name]));
  const CATS = ['Functieprofielen', 'Overzichten', 'Takenlijsten'];
  const cats = [...CATS.filter(c => docs.some(d => d.category === c)), ...[...new Set(docs.map(d => d.category))].filter(c => !CATS.includes(c))];
  const single = own && docs.length === 1;
  if (single) S.docOpen = docs[0].slug;
  const who = d => (d.viewer_ids || []).map(id => names[id]).filter(Boolean);
  const draw = () => {
    const d = docs.find(x => x.slug === S.docOpen);
    if (d) {
      el.innerHTML = `
        <div class="page-head"><div>${single ? '' : '<button type="button" class="backlink" data-docback>‹ Alle documenten</button>'}<h1 data-noi18n>${esc(d.title)}</h1><p class="sub">${own ? 'Functieprofiel' : esc(d.category)}</p></div></div>
        ${own ? '' : `<p class="docnote">${who(d).length ? `Ook zichtbaar voor: <span data-noi18n>${esc(who(d).join(', '))}</span>` : 'Alleen zichtbaar voor de directie'}</p>`}
        <article class="card docbody" data-noi18n lang="nl">${docHTML(d.body)}</article>`;
      return;
    }
    const rowOf = x => `<button type="button" class="mrow" data-doc="${esc(x.slug)}"><span class="mic">${ico('docfile')}</span><span class="mt"><span data-noi18n>${esc(x.title)}</span>${who(x).length ? `<small>Ook zichtbaar voor: <span data-noi18n>${esc(who(x).join(', '))}</span></small>` : ''}</span><span class="chev" aria-hidden="true">›</span></button>`;
    el.innerHTML = `
      <div class="page-head"><div><h1>${own ? 'Functieprofiel' : 'Documenten'}</h1></div></div>
      ${own ? '' : '<p class="docnote">Alleen zichtbaar voor de directie, tenzij er een naam bij staat</p>'}
      ${docs.length ? cats.map(c => `<h2 class="meer-h">${esc(c)}</h2><div class="card meer-list">${docs.filter(x => x.category === c).map(rowOf).join('')}</div>`).join('') : '<div class="card"><p class="muted">Nog geen documenten.</p></div>'}`;
  };
  draw();
  el.onclick = ev => {
    const b = ev.target.closest('[data-doc]');
    if (b) { S.docOpen = b.dataset.doc; draw(); return window.scrollTo(0, 0); }
    if (ev.target.closest('[data-docback]')) { S.docOpen = null; draw(); return window.scrollTo(0, 0); }
  };
}

/* ================= Training: wijnkennis (pdf's uit de map training/) en de quiz over de huiswijnen ================= */
const TRAIN_DOCS = {
  huiswijnen: ['Huiswijnen', 'Zeven wijnen per glas', 'Lilou-ken-je-de-basis-huiswijnen.pdf'],
  bites: ['Bites', 'Wijn per gerecht', 'Lilou-wijnadvies-bites.pdf'],
  lunch: ['Lunch', 'Wijn per gerecht', 'Lilou-wijnadvies-lunch.pdf'],
  alacarte: ['À la carte', 'Wijn per gerecht', 'Lilou-wijnadvies-a-la-carte.pdf'],
  menu: ['Menu Lilou', 'Wijn per gang', 'Lilou-wijnadvies-menu-lilou.pdf'],
  compleet: ['Wijnkennis compleet', 'Alle wijnen en adviezen', 'Lilou-wijnkennis-bediening-compleet.pdf'],
};
const QW = ['Sauvignon Blanc – Colombard ‘Mas de Lauriers’', 'Pinot Grigio ‘Fattori’', 'Oaked Chardonnay Rosenhof', 'La Nuit d’Étang Rosé', 'Tempranillo ‘Los Condes’', 'Merlot Domaine Lalaurie', 'Appassimento ‘Marosso’'];
const QWIT = QW.slice(0, 3), QROOD = QW.slice(4);
// q = vraag [nl, en], o = antwoorden (tekst of [nl, en]), a = de goede antwoorden (plek in o), n = uitleg [nl, en]
const QUIZ = [
  { q: ['Tik onze drie witte huiswijnen aan.', 'Tap our three white house wines.'], o: QW, a: [0, 1, 2] },
  { q: ['Tik onze drie rode huiswijnen aan.', 'Tap our three red house wines.'], o: QW, a: [4, 5, 6] },
  { q: ['Welke witte huiswijn heeft duidelijke houttonen en romige vanille?', 'Which white house wine has clear oak notes and creamy vanilla?'], o: QWIT, a: [2] },
  { q: ['Een gast wil een licht, fris glas wit met passievrucht, ananas en citrus. Wat schenk je?', 'A guest wants a light, fresh glass of white with passion fruit, pineapple and citrus. What do you pour?'], o: QWIT, a: [0] },
  { q: ['Welke witte huiswijn heeft in de geur hooi en geroosterde amandel en walnoot?', 'Which white house wine smells of hay, roasted almond and walnut?'], o: QWIT, a: [1] },
  { q: ['Uit welk land komt de Oaked Chardonnay Rosenhof?', 'Which country does the Oaked Chardonnay Rosenhof come from?'], o: [['Frankrijk', 'France'], ['Italië', 'Italy'], ['Zuid-Afrika', 'South Africa'], ['Spanje', 'Spain']], a: [2], n: ['Uit Breedekloof, Zuid-Afrika.', 'From Breedekloof, South Africa.'] },
  { q: ['Een gast eet een rijk visgerecht, ook gerookt. Welke witte huiswijn past daar volgens de omschrijving bij?', 'A guest is having a rich fish dish, also smoked. Which white house wine fits according to the description?'], o: QWIT, a: [2], n: ['De Sauvignon wordt juist aangeraden bij vis die níet gerookt is.', 'The Sauvignon is recommended with fish that is not smoked.'] },
  { q: ['Hoe heet onze rosé per glas, en is hij biologisch?', 'What is our rosé by the glass called, and is it organic?'], o: [['La Nuit d’Étang Rosé · biologisch', 'La Nuit d’Étang Rosé · organic'], ['La Nuit d’Étang Rosé · niet biologisch', 'La Nuit d’Étang Rosé · not organic'], ['Côtes de Provence Château Paquette · biologisch', 'Côtes de Provence Château Paquette · organic'], ['Côtes de Provence Château Paquette · niet biologisch', 'Côtes de Provence Château Paquette · not organic']], a: [0] },
  { q: ['Welke rode huiswijn is zwoel, met gestoofde pruimen, rijp fruit en een klein zoetje?', 'Which red house wine is sultry, with stewed plums, ripe fruit and a touch of sweetness?'], o: QROOD, a: [2] },
  { q: ['Van welke druif is de ‘Los Condes’ gemaakt, en waar komt hij vandaan?', 'Which grape is ‘Los Condes’ made from, and where is it from?'], o: [['Merlot · Languedoc, Frankrijk', 'Merlot · Languedoc, France'], ['Tempranillo · Cataluña, Spanje', 'Tempranillo · Cataluña, Spain'], ['Tempranillo · Puglia, Italië', 'Tempranillo · Puglia, Italy'], ['Negroamaro · Cataluña, Spanje', 'Negroamaro · Cataluña, Spain']], a: [1] },
  { q: ['Welke rode huiswijn heeft tonen van cassis en een tikje drop?', 'Which red house wine has notes of cassis and a hint of liquorice?'], o: QROOD, a: [1] },
  { q: ['Een gast wil een rood glas bij Ibérico. Welke huiswijn past daar volgens de omschrijving bij?', 'A guest wants a glass of red with Ibérico. Which house wine fits according to the description?'], o: QROOD, a: [0] },
  { q: ['Welke twee huiswijnen kosten € 7,5 per glas?', 'Which two house wines cost € 7.5 a glass?'], o: QW, a: [0, 4], n: ['Pinot Grigio, rosé en Merlot: € 8 · Rosenhof en Marosso: € 8,5', 'Pinot Grigio, rosé and Merlot: € 8 · Rosenhof and Marosso: € 8.5'] },
  { q: ['Op welke temperatuur schenk je de rode huiswijnen?', 'At what temperature do you serve the red house wines?'], o: ['8–10 °C', '12 °C', '16–18 °C', '20 °C'], a: [2], n: ['De witte en de rosé op 8–10 °C, de Sauvignon op 12 °C.', 'The white and the rosé at 8–10 °C, the Sauvignon at 12 °C.'] },
  { q: ['Welke huiswijn is vegan?', 'Which house wine is vegan?'], o: QW, a: [6] },
];
let TQ = null;   // de quiz die bezig is: { i, score, pick, checked, end }
const quizKey = () => 'lilou-quiz-huiswijnen-' + ((S.me && S.me.id) || '');
const quizBest = () => { try { return Number(localStorage.getItem(quizKey())) || 0; } catch (x) { return 0; } };
async function viewTraining(el) {
  const draw = () => {
    if (!TQ) {
      const best = quizBest();
      const tile = (attr, icon, label, sub) => `<button type="button" class="card mtile" ${attr}><span class="mic">${icon}</span><span class="mt"><strong>${label}</strong><small>${sub}</small></span></button>`;
      const doc = k => tile(`data-trdoc="${k}"`, ico(k === 'compleet' ? 'book' : 'glass'), TRAIN_DOCS[k][0], TRAIN_DOCS[k][1]);
      el.innerHTML = `
        <div class="page-head"><div><button type="button" class="backlink" data-trback>‹ Terug</button><h1>Training</h1></div></div>
        <h2 class="meer-h">${todayIso() <= '2026-12-20' ? 'Wedstrijd' : 'Lilou-quiz'}</h2>
        <a class="card mtile mchef" href="https://lilou-ede.nl/teamquiz" target="_blank" rel="noopener" data-trchef><span class="mic" aria-hidden="true" style="font-size:24px">🏆</span><span class="mt">${todayIso() <= '2026-12-20' ? '<strong>Beat the Chef</strong><small>De Lilou-quiz met prijzen · meedoen kan t/m zondag 20 december</small>' : '<strong>Lilou-quiz</strong><small>Oefen je kennis van Lilou</small>'}</span><span class="chev" aria-hidden="true">↗</span></a>
        <h2 class="meer-h">Begin hier</h2>
        <div class="mtiles">${doc('huiswijnen')}${tile('data-trquiz', ico('check'), 'Quiz huiswijnen', best ? `Beste score: ${best} van ${QUIZ.length}` : `${QUIZ.length} vragen`)}</div>
        <h2 class="meer-h">Wijnadvies per kaart</h2>
        <div class="mtiles">${doc('bites')}${doc('lunch')}${doc('alacarte')}${doc('menu')}</div>
        <h2 class="meer-h">Alles bij elkaar</h2>
        <div class="mtiles">${doc('compleet')}</div>`;
      return;
    }
    if (TQ.end) {
      const ok = TQ.score >= 13;
      el.innerHTML = `
        <div class="page-head"><div><h1>Quiz huiswijnen</h1></div></div>
        <div class="card quiz qend"><p class="qlabel">Je score</p><p class="qscore"><strong>${TQ.score}</strong> / ${QUIZ.length}</p>
          <p>${ok ? '13 of meer goed: je kent de huiswijnen.' : 'Lees de huiswijnen nog eens door en doe de quiz opnieuw.'}</p>
          <div class="qbtns"><button type="button" class="btn" data-qagain>Opnieuw doen</button>${ok ? '' : '<button type="button" class="btn" data-trdoc="huiswijnen">Huiswijnen lezen</button>'}<button type="button" class="btn primary" data-qstop>Terug naar Training</button></div></div>`;
      return;
    }
    const L = LANG === 'en' ? 1 : 0, q = QUIZ[TQ.i], multi = q.a.length > 1, last = TQ.i === QUIZ.length - 1;
    const right = TQ.checked && q.a.length === TQ.pick.length && q.a.every(x => TQ.pick.includes(x));
    const opt = (o, i) => { const c = TQ.checked ? (q.a.includes(i) ? ' ok' : TQ.pick.includes(i) ? ' bad' : '') : (TQ.pick.includes(i) ? ' sel' : ''); return `<button type="button" class="qopt${c}" data-qopt="${i}"${TQ.checked ? ' disabled' : ''}>${esc(Array.isArray(o) ? o[L] : o)}</button>`; };
    el.innerHTML = `
      <div class="page-head"><div><button type="button" class="backlink" data-qstop>‹ Stoppen</button><h1>Quiz huiswijnen</h1></div></div>
      <div class="card quiz">
        <p class="qlabel">Vraag ${TQ.i + 1} van ${QUIZ.length}</p>
        <div class="qbar"><span style="width:${Math.round((TQ.i + (TQ.checked ? 1 : 0)) / QUIZ.length * 100)}%"></span></div>
        <div data-noi18n><p class="qq">${esc(q.q[L])}</p><div class="qopts">${q.o.map(opt).join('')}</div></div>
        ${TQ.checked ? `<p class="qres ${right ? 'ok' : 'bad'}">${right ? 'Goed!' : 'Niet goed. Het goede antwoord is groen.'}</p>${q.n ? `<p class="qnote" data-noi18n>${esc(q.n[L])}</p>` : ''}
          <div class="qbtns"><button type="button" class="btn primary" data-qnext>${last ? 'Bekijk je score' : 'Volgende'}</button></div>`
        : multi ? `<div class="qbtns"><button type="button" class="btn primary" data-qcheck${TQ.pick.length === q.a.length ? '' : ' disabled'}>Controleer</button></div>` : ''}
      </div>`;
  };
  const check = () => { const q = QUIZ[TQ.i]; TQ.checked = true; if (q.a.length === TQ.pick.length && q.a.every(x => TQ.pick.includes(x))) TQ.score++; };
  draw();
  el.onclick = ev => {
    if (ev.target.closest('[data-trback]')) return go('meer');
    const d = ev.target.closest('[data-trdoc]');
    if (d) { const t = TRAIN_DOCS[d.dataset.trdoc]; return fileViewer('static:training/' + t[2], t[2], 'application/pdf'); }
    if (ev.target.closest('[data-trquiz]') || ev.target.closest('[data-qagain]')) { TQ = { i: 0, score: 0, pick: [], checked: false, end: false }; draw(); return window.scrollTo(0, 0); }
    if (ev.target.closest('[data-qstop]')) { TQ = null; return draw(); }
    if (!TQ) return;
    const o = ev.target.closest('[data-qopt]');
    if (o && !TQ.checked) {
      const i = Number(o.dataset.qopt), q = QUIZ[TQ.i];
      if (q.a.length === 1) { TQ.pick = [i]; check(); }
      else if (TQ.pick.includes(i)) TQ.pick = TQ.pick.filter(x => x !== i);
      else if (TQ.pick.length < q.a.length) TQ.pick.push(i);
      return draw();
    }
    if (ev.target.closest('[data-qcheck]')) { check(); return draw(); }
    if (ev.target.closest('[data-qnext]')) {
      if (TQ.i === QUIZ.length - 1) { TQ.end = true; if (TQ.score > quizBest()) { try { localStorage.setItem(quizKey(), String(TQ.score)); } catch (x) { /* geen opslag */ } } }
      else { TQ.i++; TQ.pick = []; TQ.checked = false; }
      draw(); window.scrollTo(0, 0);
    }
  };
}
/* (oud) Meer als lade — niet meer in gebruik */
function moreSheet() {
  if (document.querySelector('dialog.moresheet[open]')) return;
  const rest = tabsFor();
  const ini = esc(S.me.name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase());
  const role = isMgr() ? 'Directie' : S.me.role === 'planner' ? 'Shiftleader' : esc(S.me.position || 'Team');
  const row = (attr, iconHTML, label, on) => `<button type="button" class="mrow ${on ? 'on' : ''}" ${attr} ${on ? 'aria-current="page"' : ''}><span class="mic">${iconHTML}</span><span>${label}</span></button>`;
  const items = [
    ...rest.map(([k, l]) => row(`data-mgo="${k}"`, navIco(k), esc(l), S.view === k)),
    ...(isMgr() ? [] : [row('data-mgo="mijnuren"', ico('clock'), 'Mijn uren', S.view === 'mijnuren')]),
    ...(isMgr() ? [row('data-mgo="instellingen"', ICON.settings, 'Instellingen', S.view === 'instellingen')] : []),
    '<hr class="ms-sep">',
    row('data-mprofile', ico('user'), 'Mijn profiel'),
    row('data-mphones', ico('phone'), 'Telefoonlijst'),
    row('data-mrules', ico('book'), 'Afspraken'),
    row('data-mnood', ico('alert'), 'Noodnummers'),
  ];
  const dlg = document.createElement('dialog');
  dlg.className = 'moresheet drawer';
  dlg.setAttribute('aria-labelledby', 'ms-name');
  dlg.innerHTML = `<div class="ms-top">${CFG.logo ? `<img class="wordmark light" src="${esc(CFG.logo)}" alt="${esc(CFG.bedrijf)}"><img class="wordmark dark" src="${esc(CFG.logoDark || CFG.logo)}" alt="${esc(CFG.bedrijf)}">` : `<strong>${esc(CFG.appName)}</strong>`}<button type="button" class="x" data-mclose aria-label="Menu sluiten">×</button></div>
    <nav class="ms-list" aria-label="Menu">${items.join('')}</nav>
    <div class="ms-foot"><span class="ms-av" aria-hidden="true">${ini}</span><div><strong id="ms-name">${esc(S.me.name)}</strong><small>${role}</small></div><button type="button" class="btn sm" data-mout>${ICON.logout}Uitloggen</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); });
  dlg.addEventListener('click', ev => {
    if (ev.target === dlg || ev.target.closest('[data-mclose]')) return dlg.close();
    const g = ev.target.closest('[data-mgo]'); if (g) { dlg.close(); return go(g.dataset.mgo); }
    if (ev.target.closest('[data-mrules]')) { dlg.close(); return rulesViewer(); }
    if (ev.target.closest('[data-mnood]')) { dlg.close(); return noodDialog(); }
    if (ev.target.closest('[data-mprofile]')) { dlg.close(); return profileDialog(); }
    if (ev.target.closest('[data-mphones]')) { dlg.close(); return phonesDialog(); }
    if (ev.target.closest('[data-mout]')) { dlg.close(); return signOut(); }
  });
  let x0 = null;
  dlg.addEventListener('touchstart', ev => { x0 = ev.touches[0].clientX; }, { passive: true });
  dlg.addEventListener('touchend', ev => { if (x0 != null && ev.changedTouches[0].clientX - x0 < -60) dlg.close(); x0 = null; }, { passive: true });
  dlg.showModal();
}

/* ================= Week planning ================= */
const MQ = window.matchMedia('(max-width: 760px)');
const isMobile = () => MQ.matches;
try { MQ.addEventListener('change', () => { if (S.me && S.view === 'planning') rerender(); }); } catch (e) { /* oude browsers */ }
function weekLabel(mon) {
  const sun = addDays(mon, 6);
  const sameMonth = mon.getMonth() === sun.getMonth();
  return {
    title: `Week ${weekNr(mon)}`,
    sub: sameMonth ? `${mon.getDate()} – ${fmt(sun, { day: 'numeric', month: 'long', year: 'numeric' })}` : `${fmt(mon, { day: 'numeric', month: 'short' })} – ${fmt(sun, { day: 'numeric', month: 'short', year: 'numeric' })}`,
  };
}

async function viewWeek(el, editable) {
  const from = iso(S.week), to = iso(addDays(S.week, 6));
  const [emps0, shifts, reqs, avail, apps, privList, stW, around, dayRows, revRows] = await Promise.all([store.employees(), store.shifts(from, to), store.requests(), canPlan() ? store.availability(from, to) : Promise.resolve([]), store.applications(),
    isMgr() ? store.privates() : Promise.resolve([]), canPlan() ? store.settings() : Promise.resolve({}), canPlan() ? store.shifts(iso(addDays(S.week, -1)), iso(addDays(S.week, 7))) : Promise.resolve([]), canPlan() ? store.dayInfo(from, to) : Promise.resolve([]), canPlan() ? store.revenue(from, to) : Promise.resolve([])]);
  const certs = canPlan() ? await store.certs().catch(() => []) : [];
  const emps = sortEmps(emps0);
  const privs = Object.fromEntries(privList.map(p => [p.employee_id, p]));
  // shiftleader: geen geboortedata, wel de leeftijdsklasse voor de Arbeidstijdenwet-waarschuwingen
  if (canPlan() && !isMgr()) (await store.ageClasses().catch(() => [])).forEach(a => { const y = a.cls === '<16' ? 15 : 17, d = new Date(); d.setFullYear(d.getFullYear() - y); d.setDate(d.getDate() - 1); privs[a.employee_id] = { ...(privs[a.employee_id] || {}), birth_date: iso(d) }; });
  // Shiftleader (niet de directie, die heeft Klokken): wie staat er vandaag en is die al binnen?
  let todayPanel = '';
  const tdy0 = todayIso();
  if (canPlan() && !isMgr() && from <= tdy0 && to >= tdy0) {
    try {
      const inn = await store.clockedToday();
      const now0 = new Date(), nowHM = `${pad(now0.getHours())}:${pad(now0.getMinutes())}`;
      const todays = shifts.filter(x => x.date === tdy0 && x.employee_id && x.published).sort((a, b) => hm(a.start_time).localeCompare(hm(b.start_time)));
      const ids = [...new Set([...todays.map(x => x.employee_id), ...inn.map(x => x.employee_id)])];
      const nm = id => (emps.find(e => e.id === id)?.name || '?').split(' ')[0];
      const rows = ids.map(id => {
        const sh = todays.find(x => x.employee_id === id), en = inn.filter(x => x.employee_id === id).pop();
        let st, cls;
        if (en && !en.clock_out) { st = en.on_break ? `pauze · binnen sinds ${tHM(en.clock_in)}` : `binnen sinds ${tHM(en.clock_in)}`; cls = en.on_break ? 'warn' : 'ok'; }
        else if (en && en.clock_out) { st = `uitgeklokt ${tHM(en.clock_out)}`; cls = ''; }
        else if (sh && awayWhy(reqs, sh)) { st = awayWhy(reqs, sh); cls = 'warn'; }
        else if (sh && hm(sh.start_time) < nowHM) { st = `nog niet ingeklokt (dienst ${hm(sh.start_time)})`; cls = 'bad'; }
        else { st = sh ? `begint ${hm(sh.start_time)}` : ''; cls = ''; }
        return `<li><strong>${esc(nm(id))}</strong><span class="pill ${cls}">${esc(st)}</span></li>`;
      });
      todayPanel = rows.length ? `<section class="card pad todaypanel"><h2>${ico('clock')}Vandaag in de zaak</h2><ul>${rows.join('')}</ul></section>` : '';
    } catch (e) { /* niet kritiek */ }
  }
  // Arbeidstijdenwet-signalen per dienst (directie)
  const atw = {};
  if (canPlan()) emps.forEach(e => Object.assign(atw, atwIssues(around.filter(x => x.employee_id === e.id), privs[e.id]?.birth_date)));
  // Contract- en sluitingssignalen
  if (canPlan()) {
    const addW = (x, m) => { (atw[x.id] ||= []); if (!atw[x.id].includes(m)) atw[x.id].push(m); };
    const now = Date.now();
    shifts.forEach(x => {
      const e = emps.find(y => y.id === x.employee_id);
      const cl = specialDay(x.date);
      if (cl?.kind === 'gesloten') addW(x, `${CFG.bedrijf} is gesloten (${cl.label})`);
      else if (hm(x.end_time) <= hm(x.start_time) && hm(x.end_time) > '00:00') { const nx = specialDay(iso(addDays(parse(x.date), 1))); if (nx?.kind === 'gesloten') addW(x, `loopt door tot in een gesloten dag (${nx.label})`); }
      const lvA = reqs.find(r => r.status === 'approved' && r.employee_id === x.employee_id && r.start_date <= x.date && r.end_date >= x.date && lvHits(r, x.start_time, x.end_time));
      if (lvA) addW(x, `heeft ${REQ[lvA.type].toLowerCase()}${lvTimes(lvA)} (goedgekeurd)`);
      const lvP = !lvA && reqs.find(r => r.status === 'pending' && r.employee_id === x.employee_id && r.start_date <= x.date && r.end_date >= x.date && lvHits(r, x.start_time, x.end_time));
      if (lvP) addW(x, `heeft ${REQ[lvP.type].toLowerCase()} aangevraagd`);
      const nv = avail.find(a => a.employee_id === x.employee_id && a.date === x.date && a.kind === 'niet');
      if (nv) addW(x, `heeft "niet beschikbaar" doorgegeven${nv.note ? ' (' + nv.note + ')' : ''}`);
      if (!e) return;
      if (x.date >= todayIso()) planRuleIssues(x, e, shifts).forEach(m => addW(x, m));
      if (e.contract_end && x.date > e.contract_end) addW(x, `na einde contract (${fmtShort(e.contract_end)})`);
      if (isFlex(e)) {
        const start = shiftWindow(x)[0].getTime();
        if (!x.published && start > now && start - now < 4 * 864e5) addW(x, 'oproep minder dan 4 dagen vooraf: de medewerker mag weigeren');
        if (spanMin(x) / 60 < 3) addW(x, 'oproep korter dan 3 uur: je betaalt minimaal 3 uur loon');
      }
    });
  }
  const agg = editable && !isMgr() ? await store.teamCosts(from, to).catch(() => null) : null;   // shiftleader: alleen totalen
  // vast maandloon: verdeeld over de dagen waarop gewerkt wordt (een dag zonder diensten kost niets; het weektotaal blijft gelijk)
  const workDays = new Set(shifts.filter(x => x.employee_id).map(x => x.date)).size;
  const fixShare = ds => (shifts.some(x => x.date === ds && x.employee_id) ? 7 / workDays : 0);
  const costDay = ds => agg ? (kpiAgg(agg.filter(r => r.kind === 'plan' && r.date === ds)).cost || 0) : kpiOf(shifts.filter(x => x.date === ds && x.employee_id), privs, stW, 0, fixShare(ds)).cost;
  const hasWages = agg ? agg.some(r => Number(r.cost) > 0) : privList.some(p => p.hourly_wage || monthly(p));
  const avMap = {}; avail.forEach(a => (avMap[a.employee_id + a.date] = a));
  const avHTML = (emp, ds) => { const a = avMap[emp + ds]; return a ? `<span class="av av-${a.kind}" title="${esc(avLong(a))}${a.note ? ': ' + esc(a.note) : ''}">${esc(avShort(a))}</span>` : ''; };
  const openShifts = shifts.filter(s => !s.employee_id);
  const people = emps.filter(e => e.active !== false || shifts.some(s => s.employee_id === e.id));
  const days = [...Array(7)].map((_, i) => addDays(S.week, i));
  const today = todayIso();
  const canEd = ds => editable && (isMgr() || ds >= today);   // shiftleader: het verleden alleen bekijken
  const concept = shifts.filter(s => !s.published).length;
  // Concepten in alle komende weken (voor "Alles publiceren")
  const future = editable ? (await store.shifts(iso(mondayOf(new Date())), iso(addDays(new Date(), 400)))).filter(s => !s.published) : [];
  const futureWeeks = [...new Set(future.map(s => iso(mondayOf(parse(s.date)))))].sort();
  const elsewhere = future.filter(s => s.date < from || s.date > to).length;
  const leaves = reqs.filter(r => r.status !== 'rejected' && overlaps(r.start_date, r.end_date, from, to));
  const wl = weekLabel(S.week);
  // Bezetting: vaste norm per weekdag, eventueel verhoogd op basis van verwachte gasten
  const dayMap = Object.fromEntries((dayRows || []).map(r => [r.date, r]));
  const ratios = stW.guest_ratios || {}, staffing = stW.staffing || {};
  const guestMode = editable && Object.values(ratios).some(v => Number(v) > 0);
  const needOf = ds => {
    const base = staffing[dayIdx(parse(ds))] || {}, g = Number(dayMap[ds]?.guests) || 0, out = {};
    CFG.posities.forEach(p => { let n = Number(base[p]) || 0; const r = Number(ratios[p]) || 0; if (g && r) n = Math.max(n, Math.ceil(g / r)); if (n) out[p] = n; });
    return out;
  };
  const empAll = Object.fromEntries(emps.map(e => [e.id, e])), aroundS = around.length ? around : shifts;
  const haveOf = (ds, p, at) => shifts.filter(x => x.date === ds && x.employee_id && (afdList().includes(p) ? shiftAfd(x, empAll[x.employee_id], aroundS) === p : x.position === p) && (!at || onAt(x, ds, at))).length;
  const partsOf = (ds, p, needD) => covParts(stW, ds, p, needD, (pp, at) => haveOf(ds, pp, at));
  const posOf = (ds, needD) => CFG.posities.filter(p => needD[p] || staffLunch(stW, ds)[p]).concat(Object.keys({ ...needD, ...staffLunch(stW, ds) }).filter(p => !CFG.posities.includes(p)));
  const certKinds = ['svh', 'bhv'].filter(k => certs.some(c => c.kind === k));
  const certHTML = ds => {
    const away = id => leaves.some(r => r.employee_id === id && ['vakantie', 'vrij', 'ziek'].includes(r.type) && !lvPart(r) && r.start_date <= ds && r.end_date >= ds);
    const on = shifts.filter(x => x.date === ds && x.employee_id && !away(x.employee_id)); if (!on.length || specialDay(ds)?.kind === 'gesloten') return '';
    return certKinds.filter(k => !on.some(x => certs.some(c => c.employee_id === x.employee_id && c.kind === k && certValid(c, ds))))
      .map(k => `<span class="covp short" title="Niemand met een geldig ${k === 'svh' ? 'diploma Sociale Hygiëne' : 'BHV-diploma'} ingepland deze dag">Geen ${k.toUpperCase()}</span>`).join('');
  };
  const covOn = editable && (certKinds.length > 0 || guestMode || Object.entries(staffing).some(([k, o]) => k !== 'at' && Object.values(o || {}).some(n => typeof n === 'object' ? Object.values(n || {}).some(v => Number(v) > 0) : Number(n) > 0)) || (CFG.specialDays || []).some(x => x.kind === 'gesloten' && x.date >= from && x.date <= to));
  const covHTML = ds => {
    const sp = specialDay(ds);
    if (sp?.kind === 'gesloten') return `<span class="covp closed">Gesloten · ${esc(sp.label)}</span>`;
    const need = needOf(ds);
    return `${guestMode ? `<label class="guests" title="Verwachte gasten (optioneel)">Gasten<input type="number" min="0" step="5" inputmode="numeric" data-guests="${ds}" value="${dayMap[ds]?.guests ?? ''}" placeholder="–"></label>` : ''}${posOf(ds, need).map(p => partsOf(ds, p, need).map(x => `<span class="covp ${x.h >= x.n ? 'ok' : 'short'}" title="${esc(covTitle([x]))}">${esc(p)}${x.part ? ' ' + x.part : ''} ${x.h}/${x.n}</span>`).join('')).join('')}${certHTML(ds)}`;
  };
  // Directie en shiftleaders: verwachte omzet en personeelskosten per dag, gekleurd tegen het doel
  const revMap = Object.fromEntries((revRows || []).map(r => [r.date, r]));
  const moneyOn = editable && canPlan();
  const moneyHTML = (ds, big) => {
    const r = revMap[ds] || {}, omzet = Number(r.forecast) || 0;
    const k = agg ? kpiAgg(agg.filter(r => r.kind === 'plan' && r.date === ds), omzet) : kpiOf(shifts.filter(x => x.date === ds && x.employee_id), privs, stW, omzet, fixShare(ds));
    const col = goalColor('pct', k.pct, stW);
    return `<div class="money ${big ? 'big' : ''}"><span class="mk" title="${k.cost == null ? 'Bij minder dan 3 mensen zie je geen bedrag (dan zou je iemands loon kunnen afleiden)' : 'Personeelskosten van deze dag'}">Kosten ${k.cost == null ? '—' : k.cost ? euro0(k.cost) : '€ 0'}${k.pct != null ? ` <b class="kp ${col}">${pct1(k.pct)}</b>` : ''}</span>
      <label class="rev" title="Optioneel: verwachte omzet, dan zie je de kosten als % van de omzet">omzet<input type="number" min="0" step="50" inputmode="numeric" data-rev="${ds}" value="${r.forecast ?? ''}" placeholder="optioneel"></label></div>`;
  };
  const byCell = {};
  shifts.forEach(s => (byCell[s.employee_id + s.date] ||= []).push(s));

  const afdShifts = around.length ? around : shifts;
  const fAfd = afdList().includes(afdFilter()) ? afdFilter() : '';
  const rowOf = e => {
    const mine = shifts.filter(s => s.employee_id === e.id);
    const hours = mine.reduce((t, s) => t + shiftHours(s), 0);
    const ct = e.contract_type || 'vast', max = Number(e.contract_hours) || 0, min = Number(e.contract_min_hours) || 0;
    const over = editable && !isFlex(e) && max && hours > max + 0.01;   // contractinfo alleen voor wie plant
    const under = editable && ct === 'minmax' && min && hours < min - 0.01;
    const ctTxt = !editable ? '' : isFlex(e) ? ` · ${CT[ct].toLowerCase()}` : ct === 'minmax' && max ? ` / ${fmtH(min)}–${fmtH(max)}` : max ? ` / ${fmtH(max)}` : '';
    const cells = days.map(d => {
      const ds = iso(d);
      const lv = leaves.filter(r => r.employee_id === e.id && r.start_date <= ds && r.end_date >= ds)
        .map(r => `<span class="leave ${r.status === 'pending' ? 'pending' : ''}" title="${esc(STATUS[r.status])}">${esc(REQ[r.type])}${esc(lvTimes(r))}${r.status === 'pending' ? ' (aangevraagd)' : ''}</span>`).join('');
      const chips = (byCell[e.id + ds] || []).map(s => {
        const tag = editable ? 'button' : 'div';
        const w = atw[s.id];
        return `<${tag} class="chip afd ${s.published ? '' : 'concept'} ${w ? 'atw' : ''}" style="--c:${afdColor(shiftAfd(s, e, afdShifts))};--ct:${afdTint(shiftAfd(s, e, afdShifts))}" ${editable ? `data-shift="${s.id}"` : ''} title="${w ? esc('⚠ ' + w.join('\n⚠ ')) : s.note ? esc(s.note) : ''}"><b>${w ? '⚠ ' : ''}${hm(s.start_time)}–${hm(s.end_time)}</b><small>${esc(s.position || '')}${s.published ? '' : ' · concept'}</small></${tag}>`;
      }).join('');
      const dst = editable ? dayStatus(e.id, ds, leaves, avail) : null;
      return `<td class="cell ${canEd(ds) ? 'editable' : ''} ${ds === today ? 'today' : ''} ${dst?.off ? 'off off-' + dst.kind : dst?.kind === 'aangevraagd' ? 'off-pending' : ''}" data-emp="${e.id}" data-date="${ds}" ${dst?.off ? `title="${esc(e.name)}: ${esc(dst.label)}"` : ''}>${editable ? avHTML(e.id, ds) : ''}${lv}${chips}${canEd(ds) ? '<button class="add" data-add aria-label="Dienst toevoegen">+</button>' : ''}</td>`;
    }).join('');
    return `<tr class="${e.id === S.me.id ? 'me' : ''} afdrow-p" style="--a:${afdColor(homeAfd(e, afdShifts))}"><th class="who"><div class="who-inner"><span class="dot" style="background:${esc(e.color || COLORS[0])}"></span><div><strong>${esc(e.name)}${leadPill(e)}</strong>${editable || e.id === S.me.id ? `<small class="${over || under ? 'over' : ''}"><span class="nw">${fmtH(hours)}${ctTxt}</span>${over ? ' · boven contract' : under ? ' · onder minimum' : ''}</small>` : e.position ? `<small>${esc(e.position)}</small>` : ''}</div></div></th>${cells}</tr>`;
  };
  // groepen per afdeling (vaste afdeling van de persoon), met per dag ingepland / nodig
  const empOf = Object.fromEntries(emps.map(e => [e.id, e]));
  const groups = [...afdList(), 'Overig'].map(a => ({ a, list: people.filter(e => homeAfd(e, afdShifts) === a) })).filter(g => g.list.length);
  // met filter: ook wie deze week een dienst bij die afdeling heeft, en altijd je eigen rij
  if (fAfd) {
    const g = groups.find(x => x.a === fAfd) || (groups.push({ a: fAfd, list: [] }), groups[groups.length - 1]);
    const extra = people.filter(e => !g.list.includes(e) && (e.id === S.me.id || shifts.some(x => x.employee_id === e.id && shiftAfd(x, e, afdShifts) === fAfd)));
    g.list.push(...extra);
  }
  const rows = groups.filter(g => !fAfd || g.a === fAfd).map(g => {
    const cells = days.map(d => { const ds = iso(d), have = shifts.filter(x => x.date === ds && x.employee_id && shiftAfd(x, empOf[x.employee_id], afdShifts) === g.a).length;
      const parts = specialDay(ds)?.kind === 'gesloten' ? [] : partsOf(ds, g.a, needOf(ds) || {}), short = parts.some(x => x.h < x.n);
      return `<td class="${ds === today ? 'today' : ''}"><span class="afdcnt ${short ? 'short' : ''}" title="${parts.length ? esc(covTitle(parts)) : have + ' ingepland'}">${short ? '⚠ ' : ''}${parts.length ? covText(parts) : have}</span></td>`; }).join('');
    return `<tr class="afdhead" style="--a:${afdColor(g.a)};--at:${afdTint(g.a)}"><th class="who"><div class="who-inner"><div><strong>${esc(g.a)}</strong><small>${g.list.length} ${g.list.length === 1 ? 'persoon' : 'mensen'}</small></div></div></th>${cells}</tr>` + g.list.map(rowOf).join('');
  }).join('');

  const openF = openShifts.filter(x => !fAfd || x.position === fAfd || !afdList().includes(x.position));
  const openRow = openF.length || editable ? `<tr class="openrow"><th class="who"><div class="who-inner"><span class="dot" style="background:#a8988f"></span><div><strong>Open diensten</strong><small>${openF.length ? openF.length + ' open' : 'team kan zich aanmelden'}</small></div></div></th>${days.map(d => {
    const ds = iso(d);
    const chips = openF.filter(s => s.date === ds).map(s => {
      const n = apps.filter(a => a.shift_id === s.id && a.status === 'pending').length;
      const mineApp = apps.find(a => a.shift_id === s.id && a.employee_id === S.me.id);
      return editable
        ? `<button class="chip open ${s.published ? '' : 'concept'}" data-shift="${s.id}"><b>${hm(s.start_time)}–${hm(s.end_time)}</b><small>${esc(s.position || 'Open')} · ${n} aanmelding${n === 1 ? '' : 'en'}</small></button>`
        : `<button class="chip open" data-goopen><b>${hm(s.start_time)}–${hm(s.end_time)}</b><small>${esc(s.position || 'Open')} · ${mineApp ? 'aangemeld' : 'meld je aan'}</small></button>`;
    }).join('');
    return `<td class="cell ${canEd(ds) ? 'editable' : ''} ${ds === today ? 'today' : ''}" data-emp="" data-date="${ds}">${chips}${canEd(ds) ? '<button class="add" data-add aria-label="Open dienst toevoegen">+</button>' : ''}</td>`;
  }).join('')}</tr>` : '';

  const foot = days.map(d => {
    const ds = iso(d);
    const list = shifts.filter(s => s.date === ds);
    const h = list.reduce((t, s) => t + shiftHours(s), 0);
    const k = editable && hasWages ? costDay(ds) : 0;
    return `<td>${list.length ? `${new Set(list.filter(s => s.employee_id).map(s => s.employee_id)).size} pers<br>${fmtH(h)}${k ? `<br><span class="cost">${euro(k)}</span>` : ''}` : '—'}</td>`;
  }).join('');
  const totalH = shifts.reduce((t, s) => t + shiftHours(s), 0);
  const totalK = editable && hasWages && !(agg && days.some(d => kpiAgg(agg.filter(r => r.kind === 'plan' && r.date === iso(d))).cost === null)) ? days.reduce((t, d) => t + costDay(iso(d)), 0) : 0;   // shiftleader: geen weektotaal als een dag verborgen is
  const mobile = isMobile();
  if (S.dayWeek !== from) { S.dayWeek = from; const ti = days.findIndex(d => iso(d) === today); S.dayI = S.dayNext ?? (ti >= 0 ? ti : 0); }
  if (S.dayWeek === from && S.dayNext !== undefined && S.dayI === S.dayNext) S.dayNext = undefined;
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  if (!S.planView) { try { S.planView = localStorage.getItem('rooster-planview') || 'grid'; } catch (x) { S.planView = 'grid'; } }
  const listView = editable && S.planView === 'list';
  S.sel ||= new Set();
  const listHTML = () => days.map((d, i) => {
    const ds = iso(d), sp = specialDay(ds), fd = feestdag(ds);
    const list = shifts.filter(x => x.date === ds).sort((a, b) => hm(a.start_time).localeCompare(hm(b.start_time)) || (byId[a.employee_id]?.name || '').localeCompare(byId[b.employee_id]?.name || ''));
    const lv = leaves.filter(r => r.start_date <= ds && r.end_date >= ds);
    const h = list.reduce((t, x) => t + shiftHours(x), 0);
    const rowsL = list.map(x => {
      const isOpen = !x.employee_id, e = byId[x.employee_id] || (isOpen ? { name: 'Open dienst', color: '#a8988f' } : {}), w = atw[x.id];
      return `<button type="button" class="prow ${x.published ? '' : 'concept'} ${w ? 'atw' : ''} ${isOpen ? 'open' : ''}" data-shift="${x.id}" style="--c:${esc(e.color || COLORS[0])}" title="${w ? esc('⚠ ' + w.join('\n⚠ ')) : ''}">
        <span class="pcheck" aria-hidden="true"></span>
        <span class="ptime">${hm(x.start_time)}–${hm(x.end_time)}</span>
        <span class="pwho"><strong>${esc(e.name || '?')}</strong><small>${esc(x.position || '')}${x.position ? ' · ' : ''}${fmtH(shiftHours(x))}${x.published ? '' : ' · concept'}${w ? ` · <span class="pwarn">⚠ ${esc(w[0])}</span>` : ''}</small></span>
        <span class="chev" aria-hidden="true">›</span></button>`;
    }).join('');
    return `<section class="pday ${ds === today ? 'today' : ''}">
      <div class="pday-head"><h3>${esc(fmtLong(ds).replace(/^./, c => c.toUpperCase()))}${sp?.kind === 'gesloten' ? ` <span class="fdtag cl">${ico('lock')}Gesloten</span>` : fd ? ` <span class="fdtag">${esc(fd)}</span>` : ''}</h3><span class="muted small">${list.length ? `${new Set(list.filter(x => x.employee_id).map(x => x.employee_id)).size} pers · ${fmtH(h)}` : ''}</span></div>
      ${covOn && !(sp?.kind === 'gesloten') ? `<div class="cov">${covHTML(ds)}</div>` : sp?.kind === 'gesloten' ? `<div class="cov">${covHTML(ds)}</div>` : ''}
      ${lv.length ? `<div class="mleaves">${lv.map(r => `<span class="leave ${r.status === 'pending' ? 'pending' : ''}">${esc(byId[r.employee_id]?.name || '')} · ${esc(REQ[r.type])}${esc(lvTimes(r))}${r.status === 'pending' ? ' (aangevraagd)' : ''}</span>`).join('')}</div>` : ''}
      <div class="plist">${rowsL || '<p class="hint" style="margin:6px 2px">Nog niemand ingepland.</p>'}</div>
      <div class="pday-foot">${S.selMode ? (list.length ? `<button type="button" class="btn sm ghost" data-selday="${ds}">Hele dag selecteren</button>` : '') : `<button type="button" class="btn sm ghost" data-addon="${ds}">+ Dienst op ${DAG[i].toLowerCase()}</button>`}</div>
    </section>`;
  }).join('');
  const mobileHTML = () => {
    const di = S.dayI, ds = iso(days[di]);
    const list = shifts.filter(s => s.date === ds).sort((a, b) => hm(a.start_time).localeCompare(hm(b.start_time)) || (byId[a.employee_id]?.name || '').localeCompare(byId[b.employee_id]?.name || ''));
    const lv = leaves.filter(r => r.start_date <= ds && r.end_date >= ds);
    const h = list.reduce((t, s) => t + shiftHours(s), 0);
    const fd = feestdag(ds);
    const strip = days.map((d, i) => { const n = new Set(shifts.filter(s => s.date === iso(d)).map(s => s.employee_id)).size; const mineThere = shifts.some(s => s.date === iso(d) && s.employee_id === S.me.id);
      return `<button class="ds ${i === di ? 'on' : ''} ${iso(d) === today ? 'today' : ''} ${specialDay(iso(d))?.kind === 'gesloten' ? 'closed' : ''}" data-day="${i}" aria-label="${fmtLong(iso(d))}"><span>${DAG[i]}</span><b>${d.getDate()}</b><i class="${mineThere && !editable ? 'mine' : ''}">${n || ''}</i></button>`; }).join('');
    const itemOf = s => { const isOpen = !s.employee_id; const e = byId[s.employee_id] || (isOpen ? { name: 'Open dienst', color: '#a8988f' } : {}); const me = !isOpen && e.id === S.me.id; const tag = editable || isOpen ? 'button' : 'div';
      const nApps = isOpen ? apps.filter(a => a.shift_id === s.id && a.status === 'pending').length : 0;
      return `<${tag} class="mshift v2 ${s.published ? '' : 'concept'} ${me ? 'me' : ''} ${isOpen ? 'open' : ''}" style="--c:${isOpen ? 'var(--accent)' : afdColor(shiftAfd(s, e, around.length ? around : shifts))};--pc:${esc(e.color || COLORS[0])}" ${editable ? `data-shift="${s.id}"` : isOpen ? 'data-goopen' : ''}>
        <span class="mav" aria-hidden="true">${isOpen ? '+' : esc(initialsOf(e.name))}</span>
        <span class="mwho"><b class="mtm">${hm(s.start_time)} – ${hm(s.end_time)}</b><strong>${esc(e.name || '?')}${me ? ' <em>jij</em>' : ''}${isOpen ? '' : leadPill(e)}</strong><small>${fmtH(shiftHours(s))}${isOpen && s.position ? ' · ' + esc(s.position) : ''}${s.published ? '' : ' · concept'}${isOpen ? (editable ? ` · ${nApps} aanmelding${nApps === 1 ? '' : 'en'}` : ' · tik om je aan te melden') : ''}${s.note ? ' · ' + esc(s.note) : ''}</small></span>
        <span class="mside">${shiftKindPill(s)}${editable || isOpen ? '<span class="chev" aria-hidden="true">›</span>' : ''}</span></${tag}>`; };
    // per afdeling groeperen (zoals Shiftbase): open diensten bovenaan, dan de afdelingen in de volgorde van de instellingen
    const afd = [...afdList(), 'Overig'], grp = {};
    list.forEach(s => { const k = !s.employee_id ? '' : shiftAfd(s, byId[s.employee_id], around.length ? around : shifts); (grp[k] ||= []).push(s); });
    const rank = k => (k === '' ? -1 : afd.includes(k) ? afd.indexOf(k) : 999);
    const keys = Object.keys(grp).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const needD = specialDay(ds)?.kind === 'gesloten' ? {} : (needOf(ds) || {});
    const items = keys.map(k => { const parts = k && specialDay(ds)?.kind !== 'gesloten' ? partsOf(ds, k, needD) : [], have = grp[k].length, short = parts.some(x => x.h < x.n);
      return `<section class="mgrp" id="mgrp-${esc(k || 'open')}" style="--a:${k ? afdColor(k) : 'var(--accent)'};--at:${k ? afdTint(k) : 'var(--accent-soft)'}"><h3 class="mgrp-h"><span class="gdot"></span>${k === '' ? 'Open diensten' : esc(k)}<span class="n ${short ? 'short' : ''}" ${parts.length ? `title="${esc(covTitle(parts))}"` : ''}>${short ? '⚠ ' : ''}${parts.length ? covText(parts) : have}</span>${k ? `<span class="gu">${fmtH(grp[k].reduce((t, x) => t + shiftHours(x), 0))}</span>` : ''}</h3><div class="mgrp-l">${grp[k].map(itemOf).join('')}</div></section>`; }).join('');
    const afdJump = keys.filter(k => k).length > 1 ? `<div class="afdjump">${keys.filter(k => k).map(k => `<button type="button" data-afdjump="${esc(k)}" style="--a:${afdColor(k)};--at:${afdTint(k)}">${esc(k)} ${grp[k].length}</button>`).join('')}</div>` : '';
    const availFree = editable ? avail.filter(a => a.date === ds && a.kind !== 'niet' && !list.some(s => s.employee_id === a.employee_id)) : [];
    const nietAv = editable ? avail.filter(a => a.date === ds && a.kind === 'niet' && !lv.some(r => r.employee_id === a.employee_id && !lvPart(r))) : [];
    const lvOff = lv.filter(r => r.status !== 'pending' && !lvPart(r)), lvPend = lv.filter(r => r.status === 'pending' || lvPart(r));
    // Compact: onder de kop 'Niet inzetbaar' alleen de voornaam; een reden staat er alleen bij als die iets toevoegt (ziek, vakantie, vrij)
    const firsts = emps.map(e => (e.name || '').split(' ')[0]);
    const shortNm = id => { const nm = byId[id]?.name || '', f = nm.split(' ')[0], rest = nm.split(' ').slice(1); return firsts.filter(x => x === f).length > 1 && rest.length ? `${f} ${rest[rest.length - 1][0]}.` : f; };
    const lvWhy = { ziek: 'ziek', vakantie: 'vakantie', vrij: 'vrij' };
    const lvChip = (r, cls) => `<span class="leave ${cls}" title="${esc(byId[r.employee_id]?.name || '')} · ${esc(REQ[r.type])}${esc(lvTimes(r))}"><b data-noi18n>${esc(shortNm(r.employee_id))}</b>${lvWhy[r.type] ? `<i>${lvWhy[r.type]}</i>` : ''}${lvTimes(r) ? `<i data-noi18n>${esc(lvTimes(r).trim())}</i>` : ''}</span>`;
    const leaveHTML = lv.length || nietAv.length ? `<div class="mleaves">${lvOff.length || nietAv.length ? '<span class="mleaves-h">Niet inzetbaar</span>' : ''}${lvOff.map(r => lvChip(r, r.type === 'ziek' ? 'sick' : '')).join('')}${nietAv.map(a => `<span class="leave niet" title="${esc(byId[a.employee_id]?.name || '')} · niet beschikbaar"><b data-noi18n>${esc(shortNm(a.employee_id))}</b></span>`).join('')}${lvPend.length ? `<span class="mleaves-h pend">Aangevraagd</span>${lvPend.map(r => lvChip(r, 'pending')).join('')}` : ''}</div>` : '';
    return `<div class="dsrow"><button type="button" class="dsnav" data-wk="-1" aria-label="Vorige week">‹</button><div class="daystrip">${strip}</div><button type="button" class="dsnav" data-wk="1" aria-label="Volgende week">›</button></div>
      <div class="dayhead"><div><h2>${esc(fmtLong(ds).replace(/^./, c => c.toUpperCase()))}</h2>${specialDay(ds)?.kind === 'gesloten' ? `<span class="fdtag cl">${ico('lock')}Gesloten · ${esc(specialDay(ds).label)}</span>` : fd ? `<span class="fdtag">${esc(fd)}</span>` : ''}</div><span>${list.length ? `${new Set(list.filter(s => s.employee_id).map(s => s.employee_id)).size} pers · ${fmtH(h)}` : ''}</span></div>
      ${moneyOn ? moneyHTML(ds, true) : ''}
      ${covOn ? `<div class="cov mcov">${covHTML(ds)}</div>` : ''}
      ${leaveHTML}
      ${afdJump}
      <div class="mlist">${items || `<div class="card empty">${editable ? 'Nog niemand ingepland.' : 'Geen diensten op deze dag.'}</div>`}</div>
      ${availFree.length ? `<p class="hint mavail">Beschikbaar, nog niet ingepland: ${availFree.map(a => `<strong>${esc((byId[a.employee_id]?.name || '').split(' ')[0])}</strong> (${esc(avLong(a))})`).join(', ')}</p>` : ''}
      ${editable && !S.selMode ? '<button class="btn primary block madd" data-addday>+ Dienst toevoegen</button>' : ''}
      <p class="hint swipehint">${(() => { let seen = false; try { seen = !!localStorage.getItem('rooster-swipehint'); localStorage.setItem('rooster-swipehint', '1'); } catch (x) { /* geen opslag */ } return seen ? '' : 'Veeg over de dagen bovenin voor een andere week, over de diensten voor een andere dag · '; })()}week totaal ${fmtH(totalH)}</p>`;
  };

  el.innerHTML = `
    <div class="print-title">${esc(CFG.appName)} · ${wl.title} · ${wl.sub}${fAfd && !mobile && !listView ? ' · alleen ' + esc(fAfd) : ''}</div>
    ${isMgr() ? '' : segTabs('planning')}
    <div class="page-head"><div><h1>${editable ? 'Planning' : 'Teamrooster'}</h1><p>${editable ? 'Plan diensten in en publiceer de week zodra hij klaar is.' : 'Het gepubliceerde rooster van het hele team.'}</p></div></div>
    <div class="toolbar">
      <div class="weeknav">
        <button class="btn icon" data-act="prev" aria-label="Vorige week">‹</button>
        <div class="label"><strong>${wl.title}</strong><span>${wl.sub}</span></div>
        <button class="btn icon" data-act="next" aria-label="Volgende week">›</button>
        <button class="btn ghost sm" data-act="today">Vandaag</button>
      </div>
      ${editable ? `<div class="actions">
        <button class="btn hide-sm" data-act="print">Afdrukken / PDF</button>
        <button class="btn mob-hide" data-act="copy">Kopieer vorige week</button>
        ${concept ? `<button class="btn primary" data-act="publish">Publiceer ${concept} dienst${concept > 1 ? 'en' : ''}</button>` : `<span class="pill pubstate ${shifts.length ? 'ok' : ''}">${shifts.length ? ico('check') + 'Week gepubliceerd' : 'Nog geen diensten'}</span>`}
      </div>` : ''}
    </div>
    ${closedBanner(iso(days[0]), iso(days[days.length - 1]))}

    ${elsewhere ? `<div class="pubbar"><span>Nog <strong>${future.length} concept${future.length > 1 ? 'en' : ''}</strong> in ${futureWeeks.length} ${futureWeeks.length > 1 ? 'weken' : 'week'} (${futureWeeks.map(w => 'wk ' + weekNr(parse(w))).join(', ')})</span><button class="btn sm primary" data-act="publishall">Alles publiceren</button></div>` : ''}
    ${editable ? `<div class="viewbar"><div class="seg" role="group" aria-label="Weergave"><button type="button" class="${listView ? '' : 'on'}" data-pv="grid">Agenda</button><button type="button" class="${listView ? 'on' : ''}" data-pv="list">Lijst</button></div>${S.selMode ? '' : `<button type="button" class="btn sm mob-hide" data-autofill title="Open diensten invullen met mensen die beschikbaar zijn">${ico('user')}Invullen uit beschikbaarheid</button>`}<button type="button" class="btn sm ${S.selMode ? 'primary' : 'mob-hide'}" data-selmode>${S.selMode ? 'Klaar met selecteren' : 'Selecteren'}</button><button type="button" class="btn sm mob-hide" data-personpick>${ico('user')}Diensten per persoon</button>${S.selMode ? '' : '<button type="button" class="btn sm mob-only" data-planmore aria-label="Meer acties">⋯ Acties</button>'}</div>` : ''}
    ${S.selMode ? `<p class="hint selhint">Tik op diensten om ze te selecteren${listView ? ', of kies "Hele dag selecteren" onder een dag' : ''}. Met "Hele week" in de balk onderin selecteer je alles van deze week.</p>` : ''}
    ${editable && !mobile && !listView ? `<div class="legend"><span><i class="l-pub"></i>Gepubliceerd (zichtbaar voor team)</span><span><i class="l-con"></i>Concept (nog niet zichtbaar)</span><span><i class="l-off"></i>Verlof of niet beschikbaar</span><span><i class="l-sick"></i>Ziek</span><span><i class="l-pend"></i>Verlof aangevraagd</span><span>Beschikbaarheid: <span class="av av-avond">✓ kan</span> <span class="av av-niet">✕ kan niet</span></span></div>` : ''}
    ${people.length && listView ? listHTML() + '<p class="hint swipehint">Veeg naar links of rechts voor een andere week</p>' : ''}
    ${people.length && mobile && !listView ? mobileHTML() : ''}
    ${people.length && !mobile && !listView ? `<div class="afdfilter" role="tablist" aria-label="Afdeling">${['', ...afdList()].map(a => `<button type="button" role="tab" aria-selected="${a === fAfd}" class="${a === fAfd ? 'on' : ''}" data-afd="${esc(a)}" ${a ? `style="--a:${afdColor(a)}"` : ''}>${a ? `<i></i>${esc(a)}` : 'Alles'}</button>`).join('')}</div>` : ''}
    ${people.length && !mobile && !listView ? `<div class="grid-wrap"><table class="grid">
      <thead><tr><th class="who">Medewerker</th>${days.map(d => { const cl = specialDay(iso(d))?.kind === 'gesloten'; return `<th class="${iso(d) === today ? 'today' : ''} ${cl ? 'closedday' : ''}" ${feestdag(iso(d)) ? `title="${esc(feestdag(iso(d)))}"` : ''}>${DAG[dayIdx(d)]}<b>${d.getDate()}</b>${cl ? '<em class="fd cl">Gesloten</em>' : feestdag(iso(d)) ? `<em class="fd">${esc(feestdag(iso(d)))}</em>` : ''}</th>`; }).join('')}</tr></thead>
      <tbody>${moneyOn ? `<tr class="moneyrow"><th class="who"><div class="who-inner"><div><strong>Personeelskosten</strong><small>${(revRows || []).some(r => r.forecast != null) ? (stW.goal_labor_pct ? `doel ${pct1(Number(stW.goal_labor_pct))} van de omzet` : 'kosten als % van verwachte omzet') : stW.goal_labor_pct ? `vul je omzet in, dan zie je het % (doel ${pct1(Number(stW.goal_labor_pct))})` : 'omzet invullen is optioneel'}</small></div></div></th>${days.map(d => `<td class="${iso(d) === today ? 'today' : ''}">${moneyHTML(iso(d))}</td>`).join('')}</tr>` : ''}${covOn ? `<tr class="covrow"><th class="who"><div class="who-inner"><div><strong>Bezetting</strong><small>ingepland / nodig</small></div></div></th>${days.map(d => `<td class="${iso(d) === today ? 'today' : ''}"><div class="cov">${covHTML(iso(d))}</div></td>`).join('')}</tr>` : ''}${openRow}${rows}</tbody>
      <tfoot><tr><th class="who">${fmtH(totalH)} totaal${totalK ? `<br><span class="cost">${euro(totalK)} loonkosten</span>` : ''}</th>${foot}</tr></tfoot>
    </table></div>` : people.length ? '' : `<div class="card empty">Nog geen medewerkers. ${editable ? 'Voeg ze toe via <strong>Team</strong>.' : ''}</div>`}
    ${!editable && !shifts.length && people.length ? '<p class="hint" style="margin-top:12px">Voor deze week is nog geen rooster gepubliceerd.</p>' : ''}
    ${S.selMode ? `<div class="selbar"><span data-selcount>${S.sel.size} geselecteerd</span><button type="button" class="btn sm" data-selall>Hele week</button><button type="button" class="btn sm" data-selnone>Wissen</button><button type="button" class="btn sm danger" data-seldel ${S.sel.size ? '' : 'disabled'}>Verwijderen</button></div>` : ''}
  `;
  // geselecteerde diensten markeren
  const markSel = () => {
    $$('[data-shift]', el).forEach(b => b.classList.toggle('sel', S.sel.has(b.dataset.shift)));
    const c = $('[data-selcount]', el); if (c) c.textContent = `${S.sel.size} geselecteerd`;
    const d = $('[data-seldel]', el); if (d) d.disabled = !S.sel.size;
  };
  el.classList.toggle('selmode', !!S.selMode);
  if (S.selMode) markSel();

  el.onkeydown = ev => { if (ev.target.matches('[data-rev], [data-guests]')) S.lastKey = ev.key; };
  if (S.refocus && ['data-rev', 'data-guests'].includes(S.refocus.attr)) { const { date, attr } = S.refocus; S.refocus = null; const ins = $$(`[${attr}]`, el); const i = ins.findIndex(x => x.getAttribute(attr) === date); if (ins[i + 1]) S.afterSwap = () => ins[i + 1].focus(); }
  el.onchange = async ev => {
    const rv = ev.target.closest('[data-rev]');
    if (rv) {
      if (['Tab', 'Enter'].includes(S.lastKey)) S.refocus = { attr: 'data-rev', date: rv.dataset.rev }; S.lastKey = null;
      const v = rv.value.trim();
      try { await store.saveRevenue(rv.dataset.rev, { forecast: v === '' ? null : Math.max(0, Number(v) || 0) }); } catch (x) { toast('Omzet niet opgeslagen: ' + errMsg(x), 'error'); }
      return rerender();
    }
    const g = ev.target.closest('[data-guests]'); if (!g) return;
    // opslaan met bevestiging; met Enter of Tab door naar de volgende dag; het scherm blijft op zijn plek
    const v = g.value.trim();
    if (v !== '' && !(Number(v) >= 0)) { g.value = ''; return toast('Vul een aantal gasten in van 0 of meer.', 'error'); }
    if (['Tab', 'Enter'].includes(S.lastKey)) S.refocus = { attr: 'data-guests', date: g.dataset.guests }; S.lastKey = null;
    const here = S.view;
    try { await store.saveDay(g.dataset.guests, v === '' ? null : Math.max(0, Math.round(Number(v)) || 0)); toast(v === '' ? 'Gasten gewist' : `${Math.round(Number(v))} gasten opgeslagen`); }
    catch (x) { return toast('Gasten niet opgeslagen: ' + errMsg(x), 'error'); }
    if (S.view === here) rerender();   // alleen bijwerken als je nog op de planning bent (niet terugspringen)
  };
  el.addEventListener('click', ev => {
    const f = ev.target.closest('[data-afd]'); if (f) { setAfdFilter(f.dataset.afd); return rerender(); }
    const j = ev.target.closest('[data-afdjump]'); if (j) { const sec = el.querySelector(`#mgrp-${CSS.escape(j.dataset.afdjump)}`); if (sec) window.scrollTo({ top: sec.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth' }); }
  });
  const autoFill = () => {
    const open = shifts.filter(x => !x.employee_id);
    if (!open.length) return toast('Er staan geen open diensten in deze week');
    const pendApp = id => apps.some(a => a.shift_id === id && a.status === 'pending');
    const plan = fillPlan(open.filter(x => !pendApp(x.id)), people.filter(e => e.active !== false), shifts, leaves, avail);
    const left = open.filter(x => notBegun(x) && !plan.some(p => p.shift.id === x.id));
    const line = x => `${esc(fmtShort(x.date))} ${hm(x.start_time)}–${hm(x.end_time)}${x.position ? ' · ' + esc(x.position) : ''}${x.note ? ' · ' + esc(x.note) : ''}`;
    if (!plan.length) return openDialog('Invullen uit beschikbaarheid', `<p style="margin:0">Voor de open diensten in deze week is niemand beschikbaar die past (zelfde functie, beschikbaar voor die tijden, die dag nog vrij).</p>
      <p class="hint">Vraag het team om beschikbaarheid door te geven, of vul een dienst zelf in: tik op de dienst en kies een medewerker.</p><div class="dlg-foot"><button type="button" class="btn primary" data-close>Oké</button></div>`);
    openDialog('Invullen uit beschikbaarheid', `
      <p style="margin:0">Voorstel: <strong>${plan.length} van de ${plan.length + left.length}</strong> open diensten invullen met mensen die beschikbaar zijn. Wie de minste uren heeft, gaat voor.</p>
      <ul class="loglist fillplan">${plan.map(p => `<li><span>${line(p.shift)}</span><strong>${esc(p.emp.name)}</strong></li>`).join('')}</ul>
      ${left.length ? `<p class="hint" style="margin:0">Blijven open (niemand beschikbaar${open.some(x => pendApp(x.id)) ? ' of er zijn aanmeldingen' : ''}): ${left.map(line).join('; ')}</p>` : ''}
      <p class="hint" style="margin:0">Nog niet gepubliceerde diensten blijven concept: je kijkt ze na en publiceert daarna. Een al gepubliceerde open dienst gaat direct naar de medewerker, die een melding krijgt.</p>
      <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Invullen</button></div>`, {
      async onSubmit() {
        const conc = plan.filter(p => !p.shift.published), pub = plan.filter(p => p.shift.published); let ok = 0, fail = 0;
        if (conc.length) { try { await store.saveShifts(conc.map(p => ({ id: p.shift.id, employee_id: p.emp.id }))); ok += conc.length; } catch (e) { console.warn(e); fail += conc.length; } }
        for (const p of pub) { try { await store.openAssign(p.shift.id, p.emp.id); ok++; } catch (e) { console.warn(e); fail++; } }
        toast(`${ok} dienst${ok === 1 ? '' : 'en'} ingevuld${fail ? `, ${fail} lukte niet (al ingevuld of geen verbinding), probeer opnieuw` : left.length ? `, ${left.length} blijven open` : ''}`); rerender();
      } });
  };
  el.onclick = async ev => {
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'prev') { S.week = addDays(S.week, -7); S.sel = new Set(); return rerender(); }
    if (act === 'next') { S.week = addDays(S.week, 7); S.sel = new Set(); return rerender(); }
    if (act === 'today') { S.week = mondayOf(new Date()); S.dayWeek = null; S.sel = new Set(); return rerender(); }
    const wkB = ev.target.closest('[data-wk]'); if (wkB) { S.week = addDays(S.week, 7 * Number(wkB.dataset.wk)); S.dayNext = S.dayI; return rerender(); }
    const dayB = ev.target.closest('[data-day]'); if (dayB) { S.dayI = Number(dayB.dataset.day); return rerender(); }
    const pv = ev.target.closest('[data-pv]'); if (pv) { S.planView = pv.dataset.pv; try { localStorage.setItem('rooster-planview', S.planView); } catch (x) { /* geen opslag */ } return rerender(); }
    if (ev.target.closest('[data-personpick]')) return personPicker(people.filter(e => e.active !== false));
    if (ev.target.closest('[data-planmore]')) {
      const acts = [['autofill', 'Invullen uit beschikbaarheid'], ['copy', 'Kopieer vorige week'], ['selmode', 'Diensten selecteren'], ['personpick', 'Diensten per persoon'], ['print', 'Afdrukken / PDF']];
      return openDialog('Meer acties', `<div class="hlist">${acts.map(([k, l]) => `<button type="button" class="hrow" data-more="${k}"><span class="ht"><strong>${l}</strong></span><span class="chev" aria-hidden="true">›</span></button>`).join('')}</div>`, {
        onReady(dlg) { dlg.addEventListener('click', e2 => { const b = e2.target.closest('[data-more]'); if (!b) return; dlg.close(); const k = b.dataset.more; if (k === 'autofill') return autoFill(); const t = k === 'copy' || k === 'print' ? $(`[data-act="${k}"]`, el) : $(`[data-${k}]`, el); if (k === 'print') window.print(); else if (t) t.click(); }); },
      });
    }
    if (ev.target.closest('[data-autofill]')) return autoFill();
    if (ev.target.closest('[data-selmode]')) { S.selMode = !S.selMode; S.sel = new Set(); return rerender(); }
    if (S.selMode) {
      const sc = ev.target.closest('[data-shift]');
      if (sc) { const id = sc.dataset.shift; S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); return markSel(); }
      const sdy = ev.target.closest('[data-selday]'); if (sdy) { shifts.filter(x => x.date === sdy.dataset.selday).forEach(x => S.sel.add(x.id)); return markSel(); }
      if (ev.target.closest('[data-selall]')) { shifts.forEach(x => S.sel.add(x.id)); return markSel(); }
      if (ev.target.closest('[data-selnone]')) { S.sel.clear(); return markSel(); }
      if (ev.target.closest('[data-seldel]')) {
        const ids = [...S.sel].filter(id => shifts.some(x => x.id === id)); if (!ids.length) return;
        const pubN = shifts.filter(x => ids.includes(x.id) && x.published && x.employee_id).length;
        if (!await ask(`${ids.length} dienst${ids.length > 1 ? 'en' : ''} verwijderen?${pubN ? ` ${pubN} daarvan ${pubN > 1 ? 'zijn' : 'is'} al gepubliceerd; die medewerkers krijgen één melding.` : ''}`, 'Verwijderen')) return;
        try { await store.bulkShifts(ids, 'delete'); } catch (x) { return toast(errMsg(x), 'error'); }
        S.sel = new Set(); S.selMode = false; toast(`${ids.length} dienst${ids.length > 1 ? 'en' : ''} verwijderd`); return rerender();
      }
      if (ev.target.closest('[data-act]')) { /* weeknavigatie e.d. hieronder */ } else return;
    }
    const addOn = ev.target.closest('[data-addon]');
    if (addOn) {
      const ds = addOn.dataset.addon;
      const free = people.find(e => e.active !== false && !shifts.some(x => x.employee_id === e.id && x.date === ds)) || people[0];
      const t = CFG.diensten[0] || { start: '09:00', end: '17:00', pauze: 30 };
      return shiftDialog({ employee_id: free.id, date: ds, start_time: t.start, end_time: t.end, break_minutes: t.pauze || 0, position: free.position || '', note: '' }, emps, shifts, leaves, avail, apps, privs, around);
    }
    if (ev.target.closest('[data-goopen]')) return go('diensten');
    if (ev.target.closest('[data-addday]')) {
      const ds = iso(days[S.dayI]);
      const free = people.find(e => e.active !== false && !shifts.some(s => s.employee_id === e.id && s.date === ds)) || people[0];
      const t = CFG.diensten[0] || { start: '09:00', end: '17:00', pauze: 30 };
      return shiftDialog({ employee_id: free.id, date: ds, start_time: t.start, end_time: t.end, break_minutes: t.pauze || 0, position: free.position || '', note: '' }, emps, shifts, leaves, avail, apps, privs, around);
    }
    if (act === 'publish') {
      if (!await askPublish(pubList(shifts), stW.mail_on_publish !== false)) return;
      return publishWeek(from, to, shifts);
    }
    if (act === 'publishall') {
      if (!await askPublish(pubList(future), stW.mail_on_publish !== false, 'Alles publiceren')) return;
      let sent = 0; const failed = [];
      for (const w of futureWeeks) {
        const wFrom = w, wTo = iso(addDays(parse(w), 6));
        const r = await publishWeek(wFrom, wTo, future.filter(x => x.date >= wFrom && x.date <= wTo), true);
        sent += r.sent || 0; if (r.failed) failed.push(...r.failed); if (r.error) failed.push(r.error);
      }
      rerender();
      if (failed.length) toast(`Gepubliceerd. Mails: ${sent} verstuurd; niet gelukt: ${failed.join('; ')}`, 'error');
      else toast(`${futureWeeks.length} ${futureWeeks.length > 1 ? 'weken' : 'week'} gepubliceerd${sent ? ` · ${sent} mail${sent > 1 ? 's' : ''} verstuurd` : ''}`);
      return;
    }
    if (act === 'copy') return copyWeek(shifts, emps, reqs);
    if (act === 'print') { try { window.print(); } catch (e) { toast('Afdrukken is hier niet beschikbaar', 'error'); } return; }
    const chip = ev.target.closest('[data-shift]');
    if (chip) return shiftDialog(shifts.find(s => s.id === chip.dataset.shift), emps, shifts, leaves, avail, apps, privs, around);
    const cell = ev.target.closest('td.cell.editable');
    if (cell && (ev.target.closest('[data-add]') || ev.target === cell)) {
      const e = emps.find(x => x.id === cell.dataset.emp);
      const t0 = CFG.diensten[0] || { start: '09:00', end: '17:00', pauze: 30 };
      const prevS = e ? [...(around || []), ...shifts].filter(x => x.employee_id === e.id).sort((a, b) => b.date.localeCompare(a.date)) : [];
      const like = prevS.find(x => dayIdx(parse(x.date)) === dayIdx(parse(cell.dataset.date))) || prevS[0];
      const t = like ? { start: hm(like.start_time), end: hm(like.end_time), pauze: 0 } : t0;
      return shiftDialog({ employee_id: e?.id || null, date: cell.dataset.date, start_time: t.start, end_time: t.end, break_minutes: t.pauze || 0, position: like?.position || e?.position || '', note: '' }, emps, shifts, leaves, avail, apps, privs, around);
    }
  };
  {
    // vegen: in de dagweergave (telefoon) naar de volgende dag en over de weekgrens heen; in lijst en agenda naar de volgende week
    const dayMode = mobile && !listView;
    let x0 = null, y0 = null, onStrip = false;
    el.ontouchstart = ev => {
      x0 = null;
      if (ev.target.closest('dialog, input, select, textarea')) return;
      onStrip = !!ev.target.closest('.daystrip');   // vegen over de dagenbalk = andere week
      const tw = ev.target.closest('.table-wrap');   // een agenda die zelf opzij scrolt: dat vegen is voor de tabel
      if (tw && tw.scrollWidth > tw.clientWidth + 4) return;
      x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY;
    };
    el.ontouchend = ev => {
      if (x0 == null) return;
      const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (!dayMode || onStrip) { S.week = addDays(S.week, dx < 0 ? 7 : -7); if (dayMode) S.dayNext = S.dayI; toast(`Week ${weekNr(S.week)}`); return rerender(); }
      const dir = dx < 0 ? 1 : -1, n = S.dayI + dir;
      if (n < 0) { S.week = addDays(S.week, -7); S.dayNext = 6; }
      else if (n > 6) { S.week = addDays(S.week, 7); S.dayNext = 0; }
      else S.dayI = n;
      rerender();
    };
  }
}

async function copyWeek(current, emps = [], reqs = []) {
  const pFrom = iso(addDays(S.week, -7)), pTo = iso(addDays(S.week, -1));
  const prev = await store.shifts(pFrom, pTo);
  if (!prev.length) return toast('Vorige week bevat geen diensten');
  const key = s => s.employee_id + s.date + hm(s.start_time);
  const have = new Set(current.map(key));
  const list = prev.map(s => ({
    employee_id: s.employee_id, date: iso(addDays(parse(s.date), 7)), start_time: hm(s.start_time), end_time: hm(s.end_time),
    break_minutes: s.break_minutes || 0, position: s.position || null, note: s.note || null, published: false,
  })).filter(s => !have.has(key(s)));
  if (!list.length) return toast('Alle diensten van vorige week staan er al');
  // niet kopiëren: wie uit dienst is, gesloten dagen, goedgekeurd verlof, na einde contract
  const skipped = [];
  const ok2 = list.filter(x => {
    if (specialDay(x.date)?.kind === 'gesloten') { skipped.push(`${fmtShort(x.date)}: gesloten`); return false; }
    if (!x.employee_id) return true;
    const e = emps.find(y => y.id === x.employee_id);
    const nm = (e?.name || '').split(' ')[0];
    if (!e || e.active === false) { skipped.push(`${nm || 'oud-medewerker'}: uit dienst`); return false; }
    if (e.contract_end && x.date > e.contract_end) { skipped.push(`${nm}: contract afgelopen`); return false; }
    const lv = reqs.find(r => r.status === 'approved' && r.employee_id === x.employee_id && r.start_date <= x.date && r.end_date >= x.date && lvHits(r, x.start_time, x.end_time));
    if (lv) { skipped.push(`${nm} ${fmtShort(x.date)}: ${REQ[lv.type].toLowerCase()}`); return false; }
    return true;
  });
  const skipTxt = skipped.length ? ` ${skipped.length} overgeslagen (${[...new Set(skipped)].join(', ')}).` : '';
  if (!ok2.length) return toast('Niets te kopiëren.' + skipTxt);
  if (!await ask(`${ok2.length} ${ok2.length === 1 ? 'dienst' : 'diensten'} van vorige week kopiëren als concept?${skipTxt}`)) return;
  await store.saveShifts(ok2);
  toast(`${ok2.length} ${ok2.length === 1 ? 'dienst' : 'diensten'} gekopieerd`);
  rerender();
}

// Is iemand op een dag niet inzetbaar (verlof, ziek, niet beschikbaar) of juist wel beschikbaar?
function dayStatus(empId, ds, leaves = [], avail = []) {
  const lv = leaves.find(r => r.employee_id === empId && r.status !== 'rejected' && r.start_date <= ds && r.end_date >= ds);
  if (lv) {
    const pend = lv.status === 'pending';
    if (lv.type === 'ziek') return { kind: 'ziek', off: true, label: 'ziek' };
    if (!lvPart(lv)) return { kind: pend ? 'aangevraagd' : 'verlof', off: !pend, label: (REQ[lv.type] || 'Verlof').toLowerCase() + (pend ? ' aangevraagd' : '') };
  }
  // verlof voor een deel van de dag: verder gewoon inzetbaar, met de vrije uren erbij
  const part = lv && lvPart(lv) ? `${(REQ[lv.type] || 'vrij').toLowerCase()}${lvTimes(lv)}${lv.status === 'pending' ? ' aangevraagd' : ''}` : '';
  const a = avail.find(x => x.employee_id === empId && x.date === ds);
  if (a?.kind === 'niet') return { kind: 'niet', off: true, label: 'niet beschikbaar' };
  if (a) return { kind: 'kan', off: false, label: avShort(a).replace(/^✓\s*/, '') + (part ? ' · ' + part : '') };   // groen = beschikbaar, dus alleen de tijden
  if (part) return { kind: 'deels', off: false, label: part };
  return null;
}

// Open diensten invullen uit de beschikbaarheid: per open dienst (vanaf vandaag, niet op gesloten dagen) iemand die die dag
// beschikbaar is voor deze tijden, dezelfde functie heeft, geen verlof heeft en die dag nog niet werkt.
// Wie de minste uren heeft t.o.v. zijn contract (of 38 uur) gaat voor. Geeft [{ shift, emp }] terug; niets wordt opgeslagen.
// Dienst is nog niet begonnen (vandaag: begintijd ligt nog in de toekomst)
const notBegun = sh => { const t = todayIso(); if (sh.date !== t) return sh.date > t; const n = new Date(); return mins(sh.start_time) > n.getHours() * 60 + n.getMinutes(); };
function fillPlan(open, emps, shifts, leaves, avail) {
  const taken = shifts.filter(x => x.employee_id).map(x => ({ ...x })), out = [];
  const hoursOf = id => taken.filter(x => x.employee_id === id).reduce((t, x) => t + shiftHours(x), 0);
  const fits = (a, sh) => {
    if (!a || a.kind === 'niet') return false;
    if (a.kind === 'hele_dag') return true;
    const w = a.kind === 'tijden' && a.from_time ? [hm(a.from_time), hm(a.to_time)] : AV_WIN[a.kind]; if (!w) return false;
    const [ws, we] = span(w[0], w[1]), [ss, se] = span(sh.start_time, sh.end_time);
    return ss >= ws && se <= we;
  };
  const partLeave = (id, sh) => leaves.some(r => r.employee_id === id && r.status !== 'rejected' && lvPart(r) && r.start_date <= sh.date && r.end_date >= sh.date
    && (() => { const [a, b] = span(r.from_time, r.to_time), [c, d] = span(sh.start_time, sh.end_time); return a < d && c < b; })());
  open.filter(sh => !sh.employee_id && notBegun(sh) && specialDay(sh.date)?.kind !== 'gesloten')
    .sort((a, b) => a.date.localeCompare(b.date) || mins(a.start_time) - mins(b.start_time))
    .forEach(sh => {
      const c = emps.filter(e => e.active !== false && e.role !== 'manager' && (!sh.position || e.position === sh.position) && !(e.contract_end && sh.date > e.contract_end)
        && dayStatus(e.id, sh.date, leaves, avail)?.kind === 'kan' && fits(avail.find(a => a.employee_id === e.id && a.date === sh.date), sh)
        && !partLeave(e.id, sh) && !taken.some(x => x.employee_id === e.id && x.date === sh.date));
      if (!c.length) return;
      const load = e => hoursOf(e.id) / (Number(e.contract_hours) || 38);
      const e = c.sort((a, b) => load(a) - load(b) || String(a.name).localeCompare(String(b.name)))[0];
      taken.push({ ...sh, employee_id: e.id }); out.push({ shift: sh, emp: e });
    });
  return out;
}

/* ---- Planningsregels zaal (instelbaar bij Instellingen): alleen waarschuwen, inplannen kan altijd */
function planRuleIssues(x, e, dayShifts) {
  const R = CFG.planRules; if (!R || !x.employee_id || !x.start_time || !x.end_time) return [];
  const out = [], pos = x.position || e?.position || '', inPos = (R.pos || []).includes(pos);
  const st = hm(x.start_time), en = hm(x.end_time), first = (e?.name || '').split(' ')[0] || 'Deze medewerker';
  const fixE = R.fixEmps || [], fixT = R.fixTimes || [];
  if (fixE.includes(x.employee_id)) {
    if (fixT.length && !fixT.includes(st)) out.push(`${first} begint op een vaste tijd: ${fixT.join(', ')}`);
    else { const o = (dayShifts || []).find(y => y.id !== x.id && y.date === x.date && y.employee_id !== x.employee_id && fixE.includes(y.employee_id) && hm(y.start_time) === st);
      if (o && fixT.length) out.push(`er begint al iemand van het vaste team om ${st}`); }
  }
  else if (inPos) {
    if (R.from && R.to && (st < R.from || st > R.to)) out.push(R.from === R.to ? `parttimers beginnen om ${R.from}` : `parttimers beginnen tussen ${R.from} en ${R.to}`);
    if (R.end && (en > R.end || en <= st)) out.push(`parttimers werken tot uiterlijk ${R.end}`);
  }
  if (inPos && (R.no || []).includes(x.employee_id)) out.push(`${first} plannen we niet in als ${pos}`);
  if (R.barPos && pos === R.barPos) {
    const bd = R.barDays || [];
    if (!bd.includes(dayIdx(parse(x.date)))) out.push(bd.length ? `functie ${R.barPos} alleen op ${bd.map(i => DAG[i]).join(', ')}` : `functie ${R.barPos} plannen we niet apart in`);
    else if ((dayShifts || []).some(y => y.id !== x.id && y.date === x.date && y.employee_id && y.employee_id !== x.employee_id && (y.position || '') === R.barPos)) out.push(`er staat al iemand ingepland als ${R.barPos}`);
  }
  return out;
}
function shiftDialog(s, emps, weekShifts, leaves, avail = [], apps = [], privs = {}, around = null) {
  const isNew = !s.id;
  const locked = !isNew && !isMgr() && (s.date < todayIso() || (s.date === todayIso() && s.employee_id === S.me?.id));
  const day = parse(s.date);
  const opts = (list, val) => list.map(v => `<option ${v === val ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const posList = [...new Set([...(CFG.posities || []), s.position].filter(Boolean))];
  // per medewerker: verlof, ziek of (niet) beschikbaar op de gekozen dag; beschikbaar bovenaan, niet inzetbaar onderaan
  let curEmp = s.employee_id || '';
  const actiefE = emps.filter(e => e.active !== false || e.id === s.employee_id);
  const rank = x => (x.st?.kind === 'kan' ? 0 : !x.st ? 1 : x.st.off ? 3 : 2);
  const empOpts = actiefE.map(e => `<option value="${e.id}" ${e.id === s.employee_id ? 'selected' : ''}>${esc(e.name)}</option>`).join('');
  const rowsFor = d => {
    const busyL = id => weekShifts.filter(y => y.date === d && y.employee_id === id && y.id !== s.id);
    return actiefE.map(e => { const st0 = dayStatus(e.id, d, leaves, avail); const b = busyL(e.id);
      return { e, st: st0?.off ? st0 : b.length ? { kind: 'busy', label: b.map(y => hm(y.start_time) + '–' + hm(y.end_time)).join(', '), face: 'ingepland ' + b.map(y => hm(y.start_time) + '–' + hm(y.end_time)).join(', ') } : st0 }; });
  };
  let rows = rowsFor(s.date), outWeek = false;
  const grp = k => rows.filter(x => k === 'kan' ? x.st?.kind === 'kan' : k === 'off' ? x.st?.off : k === 'busy' ? x.st?.kind === 'busy' : (!x.st || x.st.kind === 'aangevraagd' || x.st.kind === 'deels'));
  const epRow = x => `<button type="button" class="ep-row st-${x.st?.kind || 'none'} ${x.e.id === curEmp ? 'on' : ''}" data-epv="${x.e.id}"><span class="dot" style="background:${esc(x.e.color || COLORS[0])}"></span><span class="ep-nm">${esc(x.e.name)}</span>${x.st ? `<span class="ep-st">${esc(x.st.label)}</span>` : ''}</button>`;
  const epGroup = (title, list, cls) => list.length ? `<div class="ep-h ${cls}">${title}</div>${list.map(epRow).join('')}` : '';
  const epListHTML = () => `<button type="button" class="ep-row st-open ${!curEmp ? 'on' : ''}" data-epv=""><span class="ep-nm">Open dienst</span><span class="ep-st">team kan zich aanmelden</span></button>`
    + epGroup('Beschikbaar', grp('kan'), 'ok') + epGroup(outWeek ? 'Beschikbaarheid onbekend' : 'Geen opgave', grp('none'), '') + epGroup('Al ingepland deze dag', grp('busy'), '') + epGroup('Niet inzetbaar', grp('off'), 'bad');
  const epFace = id => { const x = rows.find(r => r.e.id === id); return x ? `<span class="dot" style="background:${esc(x.e.color || COLORS[0])}"></span><span class="ep-nm">${esc(x.e.name)}</span>${x.st ? `<span class="ep-st st-${x.st.kind}">${esc(x.st.face || x.st.label)}</span>` : ''}<span class="ep-car" aria-hidden="true">▾</span>` : '<span class="ep-nm">Open dienst</span><span class="ep-st">team kan zich aanmelden</span><span class="ep-car" aria-hidden="true">▾</span>'; };
  const body = `
    <label class="field">Datum<input type="date" name="date" value="${s.date}" required></label>
    <div class="field"><span id="ep-lbl">Medewerker</span><select name="employee_id" class="ep-native" tabindex="-1" aria-hidden="true"><option value="" ${!s.employee_id ? 'selected' : ''}>— Open dienst —</option>${empOpts}</select>
      <div class="emppicker"><button type="button" class="ep-btn" data-epbtn aria-expanded="false" aria-labelledby="ep-lbl">${epFace(s.employee_id)}</button>
        <p class="hint epout" data-epout hidden>Deze datum valt buiten de week die je bekijkt. Verlof en beschikbaarheid controleert de app bij het opslaan.</p>
        <div class="ep-list" data-eplist hidden>${epListHTML()}</div></div></div>
    ${!isNew && !s.employee_id ? (() => {
      const l = apps.filter(a => a.shift_id === s.id && a.status === 'pending');
      return `<div class="applist-wrap"><div class="hint" style="margin-bottom:6px">Aanmeldingen</div>${l.length ? `<ul class="applist">${l.map(a => { const e = emps.find(x => x.id === a.employee_id) || {}; const v = avail.find(x => x.employee_id === a.employee_id && x.date === s.date);
        return `<li><span class="dot" style="background:${esc(e.color || COLORS[0])};margin:0"></span><strong>${esc(e.name || '?')}</strong>${v ? `<span class="muted small">${esc(avShort(v))}</span>` : ''}${leaves.some(r => r.status === 'approved' && r.employee_id === a.employee_id && r.start_date <= s.date && r.end_date >= s.date && lvHits(r, s.start_time, s.end_time)) ? '<span class="pill warn">heeft verlof</span>' : ''}<button type="button" class="btn sm ok" data-assign="${a.employee_id}">Toewijzen</button></li>`; }).join('')}</ul>` : `<p class="hint">${s.published ? 'Nog niemand aangemeld.' : 'Publiceer de week om deze open dienst zichtbaar te maken.'}</p>`}</div>`;
    })() : ''}
    ${CFG.diensten.length ? `<div><div class="hint" style="margin-bottom:6px">Snelkeuze</div><div class="tpls">${CFG.diensten.map(d => `<button type="button" class="tpl" data-s="${d.start}" data-e="${d.end}" data-p="${d.pauze || 0}">${esc(d.label)} <span class="muted">${d.start}–${d.end}</span></button>`).join('')}</div></div>` : ''}
    <div class="row three keep">
      <label class="field">Begin<input type="time" name="start_time" value="${hm(s.start_time)}" required></label>
      <label class="field">Eind<input type="time" name="end_time" value="${hm(s.end_time)}" required></label>
      <div class="field">Pauze<input type="hidden" name="break_minutes" value="0"><span class="autobrk" data-autobrk>automatisch</span></div>
    </div>
    <div class="row">
      <label class="field">Functie<select name="position"><option value="">—</option>${opts(posList, s.position)}</select></label>
    </div>
    ${isNew ? `<div><div class="hint" style="margin-bottom:6px" data-wklbl>Zelfde dienst ook op (week ${weekNr(mondayOf(day))})</div><div class="days">${DAG.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" ${i === dayIdx(day) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>` : ''}
    <label class="field">Notitie (zichtbaar voor medewerker)<input name="note" value="${esc(s.note || '')}" placeholder="Bijv. inwerken nieuwe collega"></label>
    ${isMgr() ? '<p class="costline hidden" data-cost></p>' : ''}
    <div class="warnbox hidden" data-warn></div>
    ${locked ? `<p class="msg warn" data-locked>${s.date < todayIso() ? 'Diensten in het verleden past de directie aan.' : 'Je eigen dienst van vandaag past de directie aan.'}</p>
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Sluiten</button></div>` : `<div class="dlg-foot">
      ${isNew ? '' : '<button class="btn danger" value="delete" formnovalidate>Verwijderen</button>'}
      <span class="spacer"></span>
      <button type="button" class="btn" data-close>Annuleren</button>
      <button class="btn primary" value="save">${isNew ? 'Inplannen' : 'Opslaan'}</button>
    </div>`}
    ${!isNew ? `<p class="hint">Status: ${s.published ? 'gepubliceerd — wijzigingen zijn direct zichtbaar voor de medewerker.' : 'concept — nog niet zichtbaar voor de medewerker.'}</p>` : ''}`;

  openDialog(isNew ? 'Dienst inplannen' : locked ? 'Dienst' : 'Dienst bewerken', body, {
    onReady(dlg) {
      const f = $('form', dlg);
      const warn = $('[data-warn]', dlg);
      // eigen keuzelijst: openen, kiezen, sluiten
      const epBtn = $('[data-epbtn]', dlg), epL = $('[data-eplist]', dlg), sel = $('[name=employee_id]', dlg);
      const epToggle = open => { epL.hidden = !open; epBtn.setAttribute('aria-expanded', open); if (open) ($('.ep-row.on', epL) || epL.firstElementChild)?.scrollIntoView({ block: 'nearest' }); };
      epBtn.onclick = () => epToggle(epL.hidden);
      epL.onclick = ev => { const r = ev.target.closest('[data-epv]'); if (!r) return; curEmp = r.dataset.epv; sel.value = curEmp; $$('.ep-row', epL).forEach(x => x.classList.toggle('on', x === r)); epBtn.innerHTML = epFace(curEmp); epToggle(false); sel.dispatchEvent(new Event('change', { bubbles: true })); epBtn.focus(); };
      // andere datum: beschikbaarheid, verlof en wie al werkt opnieuw bepalen
      f.date.addEventListener('change', () => { if (!f.date.value) return; const m0 = iso(mondayOf(parse(s.date))); outWeek = !(f.date.value >= m0 && f.date.value <= iso(addDays(parse(m0), 6))); $('[data-epout]', dlg).hidden = !outWeek; const wkl = $('[data-wklbl]', dlg); if (wkl) wkl.textContent = `Zelfde dienst ook op (week ${weekNr(mondayOf(parse(f.date.value)))})`; rows = rowsFor(f.date.value); epL.innerHTML = epListHTML(); epBtn.innerHTML = epFace(curEmp); });
      $$('[data-assign]', dlg).forEach(b => (b.onclick = async () => {
        try { await store.openAssign(s.id, b.dataset.assign); toast('Dienst toegewezen'); dlg.close(); rerender(); } catch (e) { toast(errMsg(e), 'error'); }
      }));
      const costEl = $('[data-cost]', dlg);
      const costLine = () => {
        if (!costEl) return;
        const emp = f.employee_id.value, wage = Number(privs[emp]?.hourly_wage);
        if (!emp || !f.start_time.value || !f.end_time.value || f.start_time.value === f.end_time.value) { costEl.classList.add('hidden'); return; }
        if (!wage) { costEl.innerHTML = 'Vul het uurloon in bij Team om te zien wat deze dienst kost.'; costEl.classList.remove('hidden'); return; }
        const m0 = mondayOf(parse(f.date.value));
        const dates = isNew ? [...new Set([f.date.value, ...$$('input[name=days]:checked', f).map(c => iso(addDays(m0, Number(c.value))))])] : [f.date.value];
        const costFor = d => loonkosten(costOf({ employee_id: emp, date: d, start_time: f.start_time.value, end_time: f.end_time.value, break_minutes: Number(f.break_minutes.value) || 0 }, wage, CFG.costSt || {}).bruto, CFG.costSt || {}, privs[emp]?.no_holiday_pay).totaal;
        const one = costFor(f.date.value), tot = dates.reduce((t, d) => t + costFor(d), 0);
        costEl.innerHTML = `Deze dienst kost <strong>± ${euro(one)}</strong>${dates.length > 1 ? ` · ${dates.length} dagen samen <strong>± ${euro(tot)}</strong>` : ''} <span class="muted">(loon, toeslagen, vakantiegeld en werkgeverslasten)</span>`;
        costEl.classList.remove('hidden');
      };
      f.addEventListener('input', costLine); f.addEventListener('change', costLine);
      $$('.tpl', dlg).forEach(b => b.addEventListener('click', () => setTimeout(costLine, 0)));
      const check = () => {
        costLine();
        const emp = f.employee_id.value, date = f.date.value;
        const msgs = [];
        if (!emp) { warn.classList.add('hidden'); return; }
        const dates = isNew ? $$('input[name=days]:checked', f).map(c => iso(addDays(mondayOf(parse(date)), Number(c.value)))) : [date];
        dates.forEach(ds => {
          const sp = specialDay(ds); if (sp?.kind === 'gesloten') msgs.push(`${fmtShort(ds)}: ${CFG.bedrijf} is gesloten (${sp.label})`);
          const lv = leaves.find(r => r.employee_id === emp && r.start_date <= ds && r.end_date >= ds && lvHits(r, f.start_time.value, f.end_time.value));
          if (lv) msgs.push(`${fmtShort(ds)}: ${REQ[lv.type].toLowerCase()}${lvTimes(lv)} ${lv.status === 'pending' ? 'aangevraagd' : 'goedgekeurd'}`);
          const other = weekShifts.find(x => x.employee_id === emp && x.date === ds && x.id !== s.id);
          if (other) msgs.push(`${fmtShort(ds)}: heeft al een dienst ${hm(other.start_time)}–${hm(other.end_time)}`);
          const v = avail.find(a => a.employee_id === emp && a.date === ds);
          if (v && v.kind === 'niet') msgs.push(`${fmtShort(ds)}: heeft “niet beschikbaar” doorgegeven${v.note ? ' (' + v.note + ')' : ''}`);
          else if (v && (v.kind === 'tijden' || AV_WIN[v.kind])) {
            // in minuten; een eindtijd vóór of gelijk aan de begintijd ligt na middernacht
            const st = f.start_time.value, et = f.end_time.value;
            const [vf, vt] = v.kind === 'tijden' ? [v.from_time, v.to_time] : AV_WIN[v.kind];
            if (st && et && vf && vt) {
              const af = mins(hm(vf)); let at = mins(hm(vt)); if (at <= af) at += 1440;
              let ss = mins(st), se = mins(et); if (se <= ss) se += 1440; if (ss < af && ss + 1440 <= at) { ss += 1440; se += 1440; }
              if (ss < af || se > at) msgs.push(`${fmtShort(ds)}: alleen beschikbaar ${avLong(v)}`);
            }
          }
          else if (v && v.kind !== 'hele_dag') msgs.push(`${fmtShort(ds)}: alleen ${AVAIL[v.kind].toLowerCase()} beschikbaar`);
          planRuleIssues({ id: s.id || '__nieuw', employee_id: emp, date: ds, start_time: f.start_time.value, end_time: f.end_time.value, position: f.position.value }, emps.find(y => y.id === emp), weekShifts).forEach(m => msgs.push(`${fmtShort(ds)}: ${m}`));
          // Arbeidstijdenwet
          const cand = { id: '__nieuw', employee_id: emp, date: ds, start_time: f.start_time.value, end_time: f.end_time.value, break_minutes: Number(f.break_minutes.value) || 0 };
          if (cand.start_time && cand.end_time && cand.start_time !== cand.end_time) {
            const pool = (around || weekShifts).filter(x => x.employee_id === emp && x.id !== s.id && !(isNew && x.date === ds && false));
            const iss = atwIssues([...pool, cand], privs[emp]?.birth_date)['__nieuw'] || [];
            iss.forEach(m => msgs.push(`${fmtShort(ds)}: ${m}`));
          }
        });
        warn.innerHTML = msgs.length ? ico('alert') + msgs.map(esc).join('<br>') : '';
        warn.classList.toggle('hidden', !msgs.length);
      };
      const showBrk = () => { const o = $('[data-autobrk]', dlg); if (o && f.start_time.value && f.end_time.value) { const b = planBreak({ start_time: f.start_time.value, end_time: f.end_time.value }); o.textContent = `${b ? b + ' min' : 'geen'} (automatisch)`; } };
      showBrk(); [f.start_time, f.end_time].forEach(i => i.addEventListener('input', showBrk));
      $$('.tpl', dlg).forEach(b => (b.onclick = () => { f.start_time.value = b.dataset.s; f.end_time.value = b.dataset.e; showBrk(); }));
      f.addEventListener('change', check);
      // nieuwe dienst: bij een andere datum ook het vinkje voor die dag zetten
      if (isNew) {
        let prevDay = dayIdx(parse(f.date.value));
        f.date.addEventListener('change', () => {
          if (!f.date.value) return;
          const nd = dayIdx(parse(f.date.value));
          const boxes = $$('input[name=days]', f);
          if (boxes[prevDay]) boxes[prevDay].checked = false;
          if (boxes[nd]) boxes[nd].checked = true;
          prevDay = nd; check();
        });
      }
      f.employee_id.addEventListener('change', () => { const e = emps.find(x => x.id === f.employee_id.value); if (e?.position && [...f.position.options].some(o => o.value === e.position)) f.position.value = e.position; });
      check();
    },
    async onSubmit(fd, action) {
      if (action === 'delete') {
        if (!await ask('Deze dienst verwijderen?')) throw 'cancel';
        await store.deleteShift(s.id); toast('Dienst verwijderd'); return rerender();
      }
      if (fd.get('start_time') === fd.get('end_time')) throw new Error('Begin- en eindtijd zijn gelijk.');
      // vrije dag? (verlof, ziek, niet beschikbaar of gesloten) dan eerst vragen
      {
        const emp = fd.get('employee_id'), d0 = fd.get('date');
        const dts = isNew ? [...new Set([d0, ...fd.getAll('days').map(i => iso(addDays(mondayOf(parse(d0)), Number(i))))])] : [d0];
        const free = [];
        dts.sort();
        // verlof en beschikbaarheid ophalen voor de gekozen dagen (die kunnen in een andere week liggen dan op het scherm)
        const [lvAll, avAll] = await Promise.all([store.requests().catch(() => leaves), store.availability(dts[0], dts[dts.length - 1]).catch(() => avail)]);
        dts.forEach(ds => {
          const sp = specialDay(ds); if (sp?.kind === 'gesloten') free.push(`${fmtShort(ds)}: ${CFG.bedrijf} is gesloten (${sp.label})`);
          if (!emp) return;
          const lv = lvAll.find(r => r.employee_id === emp && r.status !== 'rejected' && r.start_date <= ds && r.end_date >= ds && lvHits(r, fd.get('start_time'), fd.get('end_time')));
          if (lv) free.push(`${fmtShort(ds)}: ${REQ[lv.type].toLowerCase()}${lvTimes(lv)} ${lv.status === 'pending' ? 'aangevraagd' : 'goedgekeurd'}`);
          const v = avAll.find(a => a.employee_id === emp && a.date === ds && a.kind === 'niet');
          if (v) free.push(`${fmtShort(ds)}: heeft "niet beschikbaar" doorgegeven`);
        });
        const changed = isNew || emp !== (s.employee_id || '') || d0 !== s.date;
        if (free.length && changed) {
          const nm = (emps.find(e => e.id === emp)?.name || '').split(' ')[0];
          if (!await ask(`Let op, dit is een vrije dag${nm ? ' voor ' + nm : ''}. ${free.join(' · ')}. Toch inplannen?`, 'Toch inplannen')) throw 'cancel';
        }
      }
      const base = {
        employee_id: fd.get('employee_id') || null, start_time: fd.get('start_time'), end_time: fd.get('end_time'),
        break_minutes: planBreak({ start_time: fd.get('start_time'), end_time: fd.get('end_time') }), position: fd.get('position') || null, note: fd.get('note').trim() || null,
      };
      if (isNew) {
        const m = mondayOf(parse(fd.get('date')));
        const ds = fd.getAll('days');
        const dates = [...new Set([fd.get('date'), ...ds.map(i => iso(addDays(m, Number(i))))])].sort();
        await store.saveShifts(dates.map(date => ({ ...base, date, published: false })));
        toast(dates.length > 1 ? `${dates.length} diensten ingepland als concept` : 'Dienst ingepland als concept');
        // Meteen aanbieden om te publiceren, voor de week van de gekozen datum (die kan een andere week zijn dan op het scherm)
        const from = iso(m), to = iso(addDays(m, 6));
        setTimeout(async () => {
          S.pubAsked ||= new Set();
          if (S.pubAsked.has(from)) return rerender();   // per week één keer vragen; daarna via de knop Publiceer
          const [wk, stP] = await Promise.all([store.shifts(from, to), store.settings()]);
          const n = wk.filter(x => !x.published).length;
          if (!n) return rerender();
          S.pubAsked.add(from);
          const yes = await askPublish(pubList(wk), stP.mail_on_publish !== false, 'Nu publiceren?', 'Plan je nog meer? Kies Annuleren en publiceer straks met de knop.');
          if (yes) { S.week = m; await publishWeek(from, to, wk); } else rerender();
        }, 50);
        return;
      } else {
        const date = fd.get('date');
        await store.saveShifts([{ ...base, id: s.id, date }]);
        const moved = s.published && (date !== s.date || hm(base.start_time) !== hm(s.start_time) || hm(base.end_time) !== hm(s.end_time) || (base.employee_id || null) !== (s.employee_id || null));
        if (!moved) { toast('Dienst opgeslagen'); return rerender(); }
        // Gepubliceerde dienst gewijzigd: de medewerker krijgt automatisch een melding in de app; mail aanbieden
        const who = [...new Set([base.employee_id, s.employee_id].filter(Boolean))];
        const names = who.map(id => (emps.find(e => e.id === id)?.name || '').split(' ')[0]).filter(Boolean).join(' en ');
        toast('Dienst gewijzigd');
        setTimeout(async () => {
          rerender();
          if (!who.length || !await ask(`${names} ${who.length > 1 ? 'krijgen' : 'krijgt'} automatisch een melding in de app. Ook een mail sturen met het aangepaste rooster?`, 'Mail sturen')) return;
          try {
            const weeks = [...new Set([date, s.date].map(d => iso(mondayOf(parse(d)))))];
            let sent = 0;
            for (const w of weeks) sent += (await store.mailRoster(w, iso(addDays(parse(w), 6)), who, true)).sent || 0;
            toast(store.demo ? 'Demo: in de echte app gaat er nu een mail met het gewijzigde rooster' : `Gewijzigd rooster gemaild (${sent})`);
          } catch (x) { toast('Mailen niet gelukt: ' + errMsg(x), 'error'); }
        }, 50);
        return;
      }
      rerender();
    },
  });
}

// Publiceert een week en mailt iedereen met nieuwe diensten zijn weekrooster
// Wat een shiftleader mag publiceren: alleen vanaf vandaag en niet de eigen dienst van vandaag (zelfde regel als de database)
const pubList = list => list.filter(s => !s.published && (isMgr() || (s.date >= todayIso() && !(s.date === todayIso() && s.employee_id === S.me?.id))));
// Vóór het publiceren altijd laten zien welke diensten het zijn en wie er een mail krijgt
async function askPublish(list, mailOn, title = 'Publiceren', note = '') {
  const emps = await store.employees(), byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const rows = list.slice().sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  const names = mailOn ? [...new Set(rows.filter(s => s.employee_id).map(s => s.employee_id))].map(id => byId[id]).filter(e => e && e.active !== false && e.email).map(e => e.name) : [];
  const MAX = 15;
  return new Promise(res => {
    let yes = false;
    const dlg = openDialog(title, `
      <p style="margin:0"><strong>${rows.length === 1 ? 'Je publiceert 1 dienst:' : `Je publiceert ${rows.length} diensten:`}</strong></p>
      <ul class="publist">${rows.slice(0, MAX).map(s => `<li><span class="pd">${esc(fmtShort(s.date))}</span><span class="pt">${hm(s.start_time)}–${hm(s.end_time)}</span>${s.employee_id ? `<strong data-noi18n>${esc(byId[s.employee_id]?.name || '')}</strong>` : '<strong>Open dienst</strong>'}</li>`).join('')}${rows.length > MAX ? `<li class="more">en nog ${rows.length - MAX} meer</li>` : ''}</ul>
      <p class="pubmail">${names.length ? `<strong>Krijgt een mail:</strong> <span data-noi18n>${esc(names.join(', '))}</span>` : 'Er wordt geen mail verstuurd.'}</p>
      ${note ? `<p class="hint" style="margin:0">${note}</p>` : ''}
      <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save" data-pubyes>Publiceren</button></div>`, {
      onSubmit() { yes = true; },
    });
    dlg.addEventListener('close', () => res(yes));
  });
}
async function publishWeek(from, to, weekShifts, quiet = false) {
  const mailOn = (await store.settings()).mail_on_publish !== false;
  const ids = mailOn ? [...new Set(weekShifts.filter(s => !s.published && s.employee_id).map(s => s.employee_id))] : [];
  await store.publish(from, to);
  if (quiet) {
    if (!ids.length) return { sent: 0 };
    try { return await store.mailRoster(from, to, ids); } catch (x) { return { sent: 0, error: errMsg(x) }; }
  }
  if (!ids.length) { toast('Week gepubliceerd'); return rerender(); }
  toast('Week gepubliceerd · mails worden verstuurd…');
  rerender();
  try {
    const r = await store.mailRoster(from, to, ids);
    if (r.failed?.length) toast(`Gemaild naar ${r.sent}; niet gelukt: ${r.failed.join('; ')}`, 'error');
    else toast(r.demo ? `Demo: in de echte app krijgen ${r.sent} medewerker(s) nu hun rooster per mail` : `Rooster gemaild naar ${r.sent} medewerker${r.sent === 1 ? '' : 's'}`);
  } catch (x) { toast('Gepubliceerd, maar niet gemaild: ' + errMsg(x), 'error'); }
}

/* ================= Afspraken en noodnummers ================= */
const NOOD = [['112', 'Brand, ambulance, politie', '112'], ['0800 9009', 'Gaslucht', '08009009'], ['0318 200 800', 'Huisartsenpost', '0318200800'], ['0900 8844', 'Politie (geen spoed)', '09008844']];
function noodDialog() {
  const sick = CFG.sickPhone ? [[CFG.sickPhone, `Ziek melden${CFG.sickName ? ' · ' + CFG.sickName : ''}`, CFG.sickPhone.replace(/[^\d+]/g, '')]] : [];
  openDialog('Noodnummers', `<div class="noodlist">${[...NOOD, ...sick].map(([n, l, t]) => `<a class="nood" href="tel:${esc(t)}"><span>${esc(l)}</span><strong>${esc(n)}</strong></a>`).join('')}</div>
    <div class="noodtips"><p><strong>Brand:</strong> alarm slaan, gasten rustig naar buiten, deuren dicht, verzamelen buiten. Nooit terug naar binnen.</p>
    <p><strong>Gaslucht:</strong> geen schakelaars of vuur, ramen open, gaskraan dicht, iedereen naar buiten, dan bellen.</p>
    <p><strong>Allergische reactie:</strong> bel 112, help met de adrenalinepen, haal de BHV'er en bewaar het gerecht en de bon.</p></div>
    ${canPlan() ? '<div class="icelist" data-icelist><h3 class="small-h">Noodcontact van een medewerker</h3><p class="hint">Laden…</p></div>' : ''}
    <div class="dlg-foot"><button type="button" class="btn" data-noodrules>Alle afspraken</button></div>`,
  { onReady: dlg => {
    $('[data-noodrules]', dlg).onclick = () => { dlg.close(); rulesViewer({ hash: 'veiligheid' }); };
    const box = $('[data-icelist]', dlg);
    if (box) store.emergencyContacts().then(list => {
      box.innerHTML = `<h3 class="small-h">Noodcontact van een medewerker</h3>${list.length ? `<label class="field"><span class="sr">Kies een medewerker</span><select data-icesel><option value="">Kies een medewerker…</option>${list.map(x => `<option value="${esc(x.employee_id)}">${esc(x.name)}</option>`).join('')}</select></label><div data-iceout></div>` : '<p class="hint">Nog niemand heeft een noodcontact ingevuld.</p>'}`;
      const sel = $('[data-icesel]', box);
      if (sel) sel.onchange = () => { const x = list.find(y => y.employee_id === sel.value); $('[data-iceout]', box).innerHTML = x ? x.emergency.map(c => `<a class="nood" href="tel:${esc(String(c.phone).replace(/[^\d+]/g, ''))}"><span>${esc(c.name)}${c.relation ? ' · ' + esc(c.relation) : ''}</span><strong>${esc(c.phone)}</strong></a>`).join('') : ''; };
    }).catch(() => { box.innerHTML = '<p class="hint">Noodcontacten konden niet worden geladen.</p>'; });
  } });
}
// De afspraken in de app zelf openen; medewerkers tekenen onderaan voor gelezen en akkoord
function rulesViewer({ ack = false, hash = '' } = {}) {
  if (document.querySelector('dialog.viewer[open]')) return;
  const dlg = document.createElement('dialog');
  dlg.className = 'viewer rulesview';
  dlg.setAttribute('aria-labelledby', 'viewer-name');
  dlg.innerHTML = `<div class="viewer-bar"><strong class="viewer-name" id="viewer-name">Afspraken van ${esc(CFG.bedrijf || 'Lilou')}</strong><button type="button" class="x" data-vclose aria-label="Sluiten">×</button></div>
    <div class="rules-frame"><iframe src="afspraken.html${hash ? '#' + esc(hash) : ''}" title="Afspraken"></iframe></div>
    ${ack ? '<div class="rules-ack"><p>Gelezen? Dan bevestig je dat je je aan deze afspraken houdt.</p><button type="button" class="btn primary" data-rulesok>Gelezen en akkoord</button></div>' : ''}`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); });
  $('[data-vclose]', dlg).onclick = () => dlg.close();
  const okb = $('[data-rulesok]', dlg);
  if (okb) okb.onclick = async () => {
    okb.disabled = true;
    try { await store.ackRules(); dlg.close(); toast('Dank je! Je hebt de afspraken gelezen en akkoord gegeven.'); rerender(); }
    catch (x) { okb.disabled = false; toast(errMsg(x), 'error'); }
  };
  dlg.showModal();
}
async function rulesBannerHTML() {
  if (isMgr()) return '';
  try {
    const [st, acks] = await Promise.all([store.settings(), store.rulesAcks()]);
    const v = st.rules_version || 1;
    if (acks.some(r => r.employee_id === S.me.id && r.version === v)) return '';
    return `<div class="sickbanner rulesbanner"><div><strong>${ico('book')}${v > 1 ? 'De afspraken zijn bijgewerkt' : 'Lees de afspraken van Lilou'}</strong><span>Lees ze rustig door en tik onderaan op Gelezen en akkoord.</span></div><button class="btn primary" data-rulesread>Lezen</button></div>`;
  } catch (x) { return ''; }
}
const rulesTeam = emps => sortEmps(emps).filter(e => e.active !== false && e.role !== 'manager');
async function rulesDialog() {
  let st, acks, emps;
  try { [st, acks, emps] = await Promise.all([store.settings(), store.rulesAcks(), store.employees()]); } catch (x) { return toast(errMsg(x), 'error'); }
  const v = st.rules_version || 1, team = rulesTeam(emps);
  const at = Object.fromEntries(acks.filter(r => r.version === v).map(r => [r.employee_id, r.at]));
  const yes = team.filter(e => at[e.id]), no = team.filter(e => !at[e.id]);
  const when = t => { const d = new Date(t); return `${fmtShort(iso(d))} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  openDialog('Afspraken: gelezen en akkoord', `<p class="hint" style="margin:0">Iedereen behalve de directie tekent in de app voor de afspraken. Na een wijziging tekent iedereen opnieuw. Versie ${v}.</p>
    <div><h3 class="small-h">Nog niet gelezen en akkoord (${no.length})</h3><p style="margin:0">${no.map(e => esc(e.name)).join(', ') || '<span class="muted">Iedereen heeft gelezen en akkoord gegeven</span>'}</p></div>
    <div><h3 class="small-h">Getekend (${yes.length})</h3>${yes.length ? `<ul class="acklist">${yes.sort((a, b) => at[b.id].localeCompare(at[a.id])).map(e => `<li><span>${esc(e.name)}</span><small class="muted">${esc(when(at[e.id]))}</small></li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Nog niemand</p>'}</div>
    <div class="dlg-foot"><button type="button" class="btn ghost" data-rulesview>Afspraken bekijken</button><button type="button" class="btn" data-rulesbump>Afspraken gewijzigd</button></div>`,
  { onReady: dlg => {
    $('[data-rulesview]', dlg).onclick = () => rulesViewer();
    $('[data-rulesbump]', dlg).onclick = async () => {
      if (!await ask('Zijn de afspraken gewijzigd? Dan moet iedereen opnieuw lezen en tekenen. Het team krijgt een melding.', 'Iedereen opnieuw laten tekenen')) return;
      try { await store.bumpRules(); dlg.close(); toast('Iedereen krijgt een melding om opnieuw te tekenen'); rerender(); } catch (x) { toast(errMsg(x), 'error'); }
    };
  } });
}

/* ================= Prikbord ================= */
const annBody = t => esc(t || '').replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`).replace(/\n/g, '<br>');
// wie telt mee voor "gelezen door": actieve medewerkers en shiftleaders, niet de directie (die ziet het prikbord in het Overzicht)
const annAudience = (a, emps) => emps.filter(e => e.active !== false && e.role !== 'manager' && e.id !== a.created_by);
function annCard(a, { read, mgr, readInfo } = {}) {
  const img = /^image\//.test(a.attachment_type || '');
  return `<article class="ann card ${a.pinned ? 'pinned' : ''} ${read ? 'read' : 'unread'}" data-ann="${a.id}">
    <div class="ann-head"><div><h3>${a.pinned ? '<span title="Vastgezet">' + ico('pinned') + '<span class="sr">Vastgezet: </span></span>' : ''}<span data-noi18n>${esc(a.title)}</span></h3><small class="muted">${esc(fmtShort(iso(new Date(a.created_at))))}${a.updated_at && new Date(a.updated_at) - new Date(a.created_at) > 60000 ? ` · bijgewerkt ${esc(fmtShort(iso(new Date(a.updated_at))))}` : ''}</small></div>
      ${mgr ? `<div class="ann-tools"><button type="button" class="btn sm ghost" data-annedit="${a.id}">Bewerken</button></div>` : ''}</div>
    ${a.body ? `<p class="ann-body" data-noi18n>${annBody(a.body)}</p>` : ''}
    ${a.attachment_path ? (img ? `<button type="button" class="ann-img" data-annview="${esc(a.attachment_path)}" data-annname="${esc(a.attachment_name || 'Afbeelding')}" data-anntype="${esc(a.attachment_type || '')}" aria-label="${esc(a.attachment_name || 'Afbeelding')} openen"><img data-annimg="${esc(a.attachment_path)}" alt="${esc(a.attachment_name || 'Afbeelding')}"></button>`
      : `<button type="button" class="btn sm ann-file" data-annview="${esc(a.attachment_path)}" data-annname="${esc(a.attachment_name || 'Bijlage')}" data-anntype="${esc(a.attachment_type || '')}">${ico('file')}${esc(a.attachment_name || 'Bijlage openen')}</button>`) : ''}
    <div class="ann-foot">${mgr ? `<button type="button" class="linkbtn" data-annreads="${a.id}">${readInfo}</button>` : read ? '<span class="muted small">✓ Gelezen</span>' : `<button type="button" class="btn sm primary" data-annread="${a.id}">${ico('check')}Gelezen</button>`}</div>
  </article>`;
}
// bijlagen pas na het tekenen ophalen (beveiligde links zijn tijdelijk)
async function fillAnnFiles(el) {
  const todo = $$('[data-annimg]', el).filter(n => !n.src && !n.closest('details:not([open])'));
  await Promise.all(todo.map(async n => { const u = await store.attachmentUrl(n.dataset.annimg); if (u) n.src = u; }));
  if (!el.dataset.annToggle) { el.dataset.annToggle = '1'; el.addEventListener('toggle', ev => { if (ev.target.open) fillAnnFiles(ev.target); }, true); }
}

// Bijlagen openen in de app zelf (geen los tabblad met een Supabase-adres): foto's als afbeelding, pdf's pagina voor pagina
let pdfjsLib = null;
const PDFJS_DIR = 'vendor/pdfjs-4.10.38/';
async function loadPdfjs() {
  if (pdfjsLib) return pdfjsLib;
  const base = new URL(PDFJS_DIR, location.href).href;
  const lib = await import(base + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  return (pdfjsLib = lib);
}
async function fileViewer(path, name, type) {
  if (document.querySelector('dialog.viewer[open]:not(.menulist)')) return;   // dubbel tikken opent geen tweede venster
  const dlg = document.createElement('dialog');
  dlg.className = 'viewer';
  dlg.setAttribute('aria-labelledby', 'viewer-name');
  dlg.innerHTML = `<div class="viewer-bar"><strong class="viewer-name" id="viewer-name">${esc(name || 'Bijlage')}</strong><button type="button" class="btn sm" data-vsave disabled>Bewaren</button><button type="button" class="x" data-vclose aria-label="Sluiten">×</button></div>
    <div class="viewer-body"><p class="viewer-msg">Bezig met openen…</p></div>`;
  document.body.append(dlg);
  const urls = [];
  let closed = false, doc = null, io = null;
  dlg.addEventListener('close', () => {
    closed = true;
    if (io) io.disconnect();
    $$('canvas', dlg).forEach(c => { c.width = 0; c.height = 0; });   // geheugen direct vrijgeven (iPhone)
    if (doc) { try { doc.destroy(); } catch (x) { /* al opgeruimd */ } }
    urls.forEach(u => URL.revokeObjectURL(u));
    if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
  });
  $('[data-vclose]', dlg).onclick = () => dlg.close();
  dlg.showModal();
  const body = $('.viewer-body', dlg);
  try {
    const blob = await store.attachmentBlob(path);
    if (closed) return;
    const t = (type || blob.type || '').toLowerCase();
    const kind = /pdf/.test(t) || /\.pdf$/i.test(name || '') ? 'pdf' : /^image\/(jpe?g|png|gif|webp|svg\+xml|bmp|avif)$/.test(t) ? 'img' : 'other';
    const url = URL.createObjectURL(blob); urls.push(url);
    const save = $('[data-vsave]', dlg); save.disabled = false;
    save.onclick = async () => {
      const file = new File([blob], name || 'bijlage', { type: blob.type || type || 'application/octet-stream' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file] }); } catch (x) { if (x && x.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = url; a.download = name || 'bijlage'; document.body.append(a); a.click(); a.parentNode.removeChild(a);
    };
    if (kind === 'img') { body.innerHTML = `<img class="viewer-img" src="${url}" alt="${esc(name || 'Afbeelding')}">`; return; }
    if (kind === 'other') { body.innerHTML = '<p class="viewer-msg">Dit bestand kan niet in de app getoond worden. Tik op Bewaren om het op je telefoon te openen.</p>'; return; }
    const lib = await loadPdfjs();
    const loaded = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    if (closed) { loaded.destroy(); return; }
    doc = loaded;
    body.innerHTML = '';
    const width = Math.min(body.clientWidth - 16, 1000), ratio = Math.min(window.devicePixelRatio || 1, 2);
    // pagina's pas tekenen als ze in beeld komen: ook een dikke menukaart blijft licht op de telefoon
    const draw = async c => {
      if (c.dataset.done || closed) return; c.dataset.done = '1';
      const page = await doc.getPage(Number(c.dataset.page)); if (closed) return;
      const vp = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * ratio });
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    };
    io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) draw(en.target).catch(() => {}); }), { root: body, rootMargin: '600px 0px' }) : null;
    for (let i = 1; i <= doc.numPages && !closed; i++) {
      const vp1 = (await doc.getPage(i)).getViewport({ scale: 1 });
      const c = document.createElement('canvas');
      c.className = 'viewer-page'; c.dataset.page = i;
      c.style.width = width + 'px'; c.style.height = Math.round(width * vp1.height / vp1.width) + 'px';
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Pagina ${i} van ${doc.numPages}`);
      body.append(c);
      if (io) io.observe(c); else await draw(c);
    }
  } catch (e) {
    if (!closed) body.innerHTML = '<p class="viewer-msg">De kaart kon niet geladen worden. Controleer je internet en probeer het opnieuw, of tik op Bewaren om het bestand op je telefoon te openen.</p>';
  }
}
// één luisteraar voor alle bijlageknoppen (prikbord, overzicht, 'alle mededelingen')
document.addEventListener('click', ev => {
  const v = ev.target.closest('[data-annview]'); if (!v) return;
  ev.preventDefault(); ev.stopPropagation();
  fileViewer(v.dataset.annview, v.dataset.annname, v.dataset.anntype);
}, true);
function annDialog(a = {}) {
  const isNew = !a.id;
  openDialog(isNew ? 'Nieuwe mededeling' : 'Mededeling bewerken', `
    <label class="field">Titel<input name="title" maxlength="120" required value="${esc(a.title || '')}" placeholder="Bijv. Nieuwe najaarskaart vanaf vrijdag"></label>
    <label class="field">Bericht<textarea name="body" rows="5" placeholder="Wat moet het team weten?">${esc(a.body || '')}</textarea></label>
    <label class="field">Foto of pdf (optioneel, bijv. de menukaart)<input type="file" name="file" accept="image/*,application/pdf"></label>
    ${a.attachment_path ? `<label class="check"><input type="checkbox" name="dropfile"> Huidige bijlage verwijderen (${esc(a.attachment_name || '')})</label>` : ''}
    ${isNew ? '' : '<label class="check"><input type="checkbox" name="renotify"> Opnieuw melden aan het team (iedereen leest hem opnieuw)</label>'}
    <label class="check"><input type="checkbox" name="pinned" ${a.pinned ? 'checked' : ''}> Vastzetten bovenaan (bijv. huisregels of de menukaart)</label>
    ${isNew ? '<p class="hint">Iedereen krijgt een melding en de mededeling staat bovenaan in hun rooster tot ze hem gelezen hebben.</p>' : ''}
    <div class="dlg-foot">${isNew ? '' : '<button class="btn danger" value="delete" formnovalidate>Verwijderen</button>'}<span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">${isNew ? 'Plaatsen' : 'Opslaan'}</button></div>`, {
    async onSubmit(fd, action) {
      if (action === 'delete') { if (!await ask('Deze mededeling verwijderen?', 'Verwijderen')) throw 'cancel'; await store.deleteAnnouncement(a.id, a.attachment_path); toast('Mededeling verwijderd'); return rerender(); }
      const rec = { title: fd.get('title').trim(), body: fd.get('body').trim() || null, pinned: fd.get('pinned') === 'on' };
      if (!rec.title) throw new Error('Vul een titel in.');
      if (a.id) rec.id = a.id;
      if (fd.get('dropfile') === 'on') Object.assign(rec, { attachment_path: null, attachment_name: null, attachment_type: null });
      const file = fd.get('file');
      if (file && file.size) { const up = await store.uploadAttachment(file); Object.assign(rec, { attachment_path: up.path, attachment_name: up.name, attachment_type: up.type }); }
      await store.saveAnnouncement(rec);
      if (a.attachment_path && 'attachment_path' in rec && rec.attachment_path !== a.attachment_path) await store.deleteAttachment(a.attachment_path).catch(() => {});
      if (!isNew && fd.get('renotify') === 'on') await store.renotifyAnnouncement(a.id);
      toast(isNew ? 'Mededeling geplaatst · het team krijgt een melding' : fd.get('renotify') === 'on' ? 'Opgeslagen · het team krijgt opnieuw een melding' : 'Opgeslagen'); rerender();
    },
  });
}
async function annReadsDialog(a, reads, emps) {
  const team = annAudience(a, emps);
  const got = new Set(reads.filter(r => r.announcement_id === a.id).map(r => r.employee_id));
  const yes = team.filter(e => got.has(e.id)), no = team.filter(e => !got.has(e.id));
  openDialog('Wie heeft het gelezen?', `<p style="margin:0"><strong>${esc(a.title)}</strong></p>
    <div><h3 class="small-h">Gelezen (${yes.length})</h3><p>${yes.map(e => esc(e.name)).join(', ') || '<span class="muted">Nog niemand</span>'}</p></div>
    <div><h3 class="small-h">Nog niet (${no.length})</h3><p>${no.map(e => esc(e.name)).join(', ') || '<span class="muted">Iedereen heeft het gelezen</span>'}</p></div>
    `);
}
function annAllDialog(board, emps, mgr) {
  const mineRead = new Set(board.reads.filter(r => r.employee_id === S.me.id).map(r => r.announcement_id));
  const dlg = openDialog('Alle mededelingen', `<div class="annall">${board.list.map(a => {
    if (!mgr) return annCard(a, { read: mineRead.has(a.id) });
    const aud = annAudience(a, emps); const n = board.reads.filter(r => r.announcement_id === a.id && aud.some(e => e.id === r.employee_id)).length;
    return annCard(a, { mgr: true, readInfo: `Gelezen door ${n} van ${aud.length}` });
  }).join('')}</div>`, {
    onReady(d) {
      d.addEventListener('click', async ev => {
        const ae = ev.target.closest('[data-annedit]'); if (ae) { d.close(); return annDialog(board.list.find(a => a.id === ae.dataset.annedit)); }
        const ar = ev.target.closest('[data-annreads]'); if (ar) return annReadsDialog(board.list.find(a => a.id === ar.dataset.annreads), board.reads, emps);
        const rd = ev.target.closest('[data-annread]'); if (rd) { await store.markAnnRead(rd.dataset.annread); toast('Gelezen. Je vindt hem nog op het prikbord.'); d.close(); rerender(); }
      });
    },
  });
  fillAnnFiles(dlg);
}
// Prikbord bovenaan Mijn rooster: ongelezen mededelingen en vastgezette berichten
async function boardHTML(part = 'all') {   // part: 'all', 'unread' (alleen ongelezen) of 'rest' (de rest)
  const { list, reads } = await store.announcements();
  const mineRead = new Set(reads.filter(r => r.employee_id === S.me.id).map(r => r.announcement_id));
  const unread = list.filter(a => !mineRead.has(a.id)).sort((a, b) => b.created_at.localeCompare(a.created_at));   // nieuwste eerst open
  const pinnedRead = list.filter(a => a.pinned && mineRead.has(a.id));
  // gelezen mededelingen blijven ingeklapt staan (de nieuwste 10; oudere onder 'Alle mededelingen'); alleen de directie verwijdert ze
  const recentRead = list.filter(a => !a.pinned && mineRead.has(a.id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10);
  if (!list.length) return '';
  if (part === 'unread' && !unread.length) return '';
  if (part === 'rest' && !(pinnedRead.length || recentRead.length)) return '';
  return `<section class="board">
    ${part === 'rest' ? '' : unread.map((a, i) => i === 0 ? annCard(a, { read: false }) : `<details class="pinitem unreaditem"><summary><span class="newdot">nieuw</span> ${esc(a.title)}</summary>${annCard(a, { read: false })}</details>`).join('')}
    ${part !== 'unread' && (pinnedRead.length || recentRead.length) ? `<div class="pinlist">${pinnedRead.map(a => `<details class="pinitem"><summary>${ico('pinned')}${esc(a.title)}</summary>${annCard(a, { read: true })}</details>`).join('')}${recentRead.map(a => `<details class="pinitem"><summary><span class="muted">✓</span> ${esc(a.title)}</summary>${annCard(a, { read: true })}</details>`).join('')}</div>` : ''}
    ${part !== 'unread' && list.length > unread.length + pinnedRead.length + recentRead.length ? '<button type="button" class="linkbtn small" data-annall>Alle mededelingen</button>' : ''}
  </section>`;
}
function bindBoard(el) {
  fillAnnFiles(el);
  return async ev => {
    const r = ev.target.closest('[data-annread]');
    if (r) { await store.markAnnRead(r.dataset.annread); toast('Gelezen. Je vindt hem nog op het prikbord.'); rerender(); return true; }
    if (ev.target.closest('[data-annall]')) { annAllDialog(await store.announcements(), [], false); return true; }
    return false;
  };
}

/* ================= Overzicht (dashboard directie) ================= */
async function viewDashboard(el) {
  S.dashWeek ||= mondayOf(new Date());
  const from = iso(S.dashWeek), to = iso(addDays(S.dashWeek, 6)), today = todayIso();
  const soft = (pr, fb) => pr.catch(e => { console.warn('overzicht: bron niet geladen', e); S.dashPartial = true; return fb; });
  S.dashPartial = false;
  const lead = !isMgr();   // shiftleader: zelfde overzicht, maar kosten als totalen van de server en geen directietaken
  const [emps0, shifts, ents, privList, st, revRows, reqs, apps, openE, avail, board, ahead, swapsAll] = await Promise.all([
    store.employees(), store.shifts(from, to), soft(lead ? store.leadEntries(from, to) : store.entries(from, to), []), soft(store.privates(), []), store.settings(), soft(store.revenue(from, to), []),
    soft(store.requests(), []), soft(store.applications(), []), soft(lead ? store.leadEntries(iso(addDays(new Date(), -2)), todayIso()).then(l => l.filter(x => !x.clock_out)) : store.openEntries(), []), soft(store.availability(from, to), []), soft(store.announcements(), { list: [], reads: [] }),
    soft(store.shifts(iso(addDays(parse(bizToday()), -1)), iso(addDays(new Date(), 70))), []), soft(store.swaps(), [])]);
  applySettings(st);
  const emps = sortEmps(emps0), byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const cgrp = !lead && S.dashTab === 'cijfers' ? (S.costGrp || 'all') : 'all';   // directie: kosten van iedereen, alleen het vaste team of alleen de parttimers
  const inG = id => inCostGrp(byId[id], cgrp);
  const privs = Object.fromEntries(privList.filter(p => inG(p.employee_id)).map(p => [p.employee_id, p]));
  const days = [...Array(7)].map((_, i) => iso(addDays(S.dashWeek, i)));
  const revMap = Object.fromEntries(revRows.map(r => [r.date, r]));
  const fc = days.reduce((t, d) => t + (Number(revMap[d]?.forecast) || 0), 0);
  const ac = days.reduce((t, d) => t + (Number(revMap[d]?.actual) || 0), 0);
  const hasActual = days.some(d => revMap[d]?.actual != null);
  const planned = shifts.filter(x => x.employee_id && inG(x.employee_id));
  const done = ents.filter(x => x.clock_out && x.status !== 'rejected' && inG(x.employee_id));
  const prevS = done.length ? await store.shifts(iso(addDays(parse(from), -1)), iso(addDays(parse(from), -1))).catch(() => []) : [];
  const worked = done.map(x => entryAsShift(x, matchShift(x, [...prevS, ...shifts]), st));
  const agg = lead ? await soft(store.teamCosts(from, to), []) : null;
  const KP = (list, omzet, sel, fixedDays = 0, revOf) => (agg ? kpiAgg(agg.filter(sel), omzet, revOf) : kpiOf(list, privs, st, omzet, fixedDays));
  const P = KP(planned, fc, r => r.kind === 'plan', 7, d => revMap[d]?.forecast);
  // werkelijk: alleen de dagen waarop gewerkt is, met de omzet van die dagen (werkelijk, anders verwacht)
  const workedDays = [...new Set(worked.map(x => x.date))];
  const revW = workedDays.reduce((t, d) => t + (Number(revMap[d]?.actual ?? revMap[d]?.forecast) || 0), 0);
  const planDays = new Set(planned.map(x => x.date)).size;   // vast loon: deel van de week naar rato van de gewerkte dagen
  const W = KP(worked, revW, r => r.kind === 'work', planDays ? Math.min(7, workedDays.length * 7 / planDays) : workedDays.length, d => revMap[d]?.actual ?? revMap[d]?.forecast);
  const plannedSoFar = kpiOf(planned.filter(x => x.date < today), privs, st, 0).hours;
  const workedSoFar = worked.filter(x => x.date < today).reduce((t, x) => t + shiftHours(x), 0);
  const wl = weekLabel(S.dashWeek);
  const goal = (k, v) => (v ? `<span class="goal">doel ${k === 'pct' ? pct1(v) : euro(v)}</span>` : '');
  const tile = (key, label, info, planVal, workVal, fmt, kind, goalV) => {
    const c = goalColor(kind, planVal, st);
    return `<div class="kpi ${c}" data-kpi="${key}"><div class="kh"><span>${label}</span><span class="info" title="${esc(info)}">?</span></div>
      <b>${fmt(planVal)}</b><div class="kf"><span class="muted small">${key === 'omzet' ? 'verwacht' : 'gepland'}</span>${c ? `<span class="dot-${c}"></span>` : ''}${goal(kind, goalV)}</div>
      ${workVal !== undefined ? `<div class="kw"><span>Werkelijk tot nu</span><strong class="${goalColor(kind, workVal, st)}">${fmt(workVal)}</strong></div>` : ''}</div>`;
  };
  // per functie
  const byPos = {};
  planned.forEach(x => { const p = x.position || byId[x.employee_id]?.position || 'Overig'; (byPos[p] ||= []).push(x); });
  const posRows = Object.entries(byPos).map(([p, l]) => ({ p, k: KP(l, 0, r => r.kind === 'plan' && r.pos === p) })).sort((a, b) => (lead ? 0 : b.k.cost - a.k.cost) || b.k.hours - a.k.hours);
  const vastWk = lead ? 0 : vastKosten(privs, 7, st);
  // aandacht
  const pendReq = lead ? 0 : reqs.filter(r => r.status === 'pending').length;
  const openShifts = shifts.filter(x => !x.employee_id && x.date >= today);
  const openApps = apps.filter(a => a.status === 'pending' && openShifts.some(x => x.id === a.shift_id)).length;
  const concepts = shifts.filter(x => !x.published).length;
  const conceptsLater = ahead.filter(x => !x.published && x.date > to).length;
  const swapsWait = lead ? 0 : swapsAll.filter(w => w.status === 'accepted').length;
  const noWageN = lead ? 0 : planned.filter(x => !Number(privs[x.employee_id]?.hourly_wage) && !monthly(privs[x.employee_id]) && byId[x.employee_id]?.role !== 'manager').length;
  const inNow = openE.filter(x => !x.clock_out);
  const pendEnts = lead ? ents : await soft(store.entries(iso(addDays(parse(bizToday()), -42)), todayIso()), ents);   // ook het weekend van vorige week (maandag!)
  const entPend = pendEnts.filter(x => x.status === 'pending' && x.clock_out).length;
  const entDev = pendEnts.filter(x => x.status === 'pending' && x.clock_out && (x.flags?.length || x.overtime_status === 'requested')).length;
  const staffing = st.staffing || {};
  let short = 0;
  days.forEach(d => { if (specialDay(d)?.kind === 'gesloten') return; const base = staffing[dayIdx(parse(d))] || {};
    const cnt = (p, at) => shifts.filter(x => x.date === d && x.employee_id && (afdList().includes(p) ? shiftAfd(x, byId[x.employee_id], shifts) === p : x.position === p) && (!at || onAt(x, d, at))).length;
    [...new Set([...Object.keys(base), ...Object.keys(staffLunch(st, d))])].forEach(p => covParts(st, d, p, base, cnt).forEach(x => { if (x.h < x.n) short++; })); });
  const yest = iso(addDays(parse(bizToday()), -1));
  let listMiss = 0, openMeld = 0, rulesMiss = 0;
  const bd = bizToday();
  const [cls0, tky, mlog, acks, tkToday, dayToday] = await Promise.all([store.checklists().catch(() => []), store.ticks([yest, bd]).catch(() => []), store.logs(iso(addDays(new Date(), -180)), todayIso(), true).catch(() => []), store.rulesAcks().catch(() => null), null, store.dayInfo(bd, bd).catch(() => [])]);
  const cls = cls0.filter(l => l.active !== false && ['opening', 'sluiting', 'dag'].includes(l.moment));
  listMiss = specialDay(yest)?.kind === 'gesloten' ? 0 : cls.filter(l => itemsOn(l, yest).some(it => !tky.some(t => t.checklist_id === l.id && t.period === yest && t.item_id === it.id))).length;
  openMeld = mlog.length;
  if (acks && !lead) { const v = st.rules_version || 1; rulesMiss = rulesTeam(emps).filter(e => !acks.some(r => r.employee_id === e.id && r.version === v)).length; }
  const att = [
    !lead && entPend && [`${entPend} kloktijd${entPend === 1 ? '' : 'en'} goed te keuren${entDev ? ` (${entDev} met afwijking of overuren)` : ''}`, 'klokken'],
    rulesMiss && [`${rulesMiss} Afspraken nog niet getekend`, 'afspraken'],
    openMeld && [`${openMeld} open ${openMeld === 1 ? 'melding' : 'meldingen'} (gebrek, incident of klacht)`, 'meldingen'],
    listMiss && [`${listMiss} ${listMiss === 1 ? 'Lijst' : 'Lijsten'} gisteren niet helemaal afgevinkt`, 'lijsten-gisteren'],
    pendReq && [`${pendReq} ${pendReq === 1 ? 'aanvraag wacht' : 'aanvragen wachten'} op je beslissing`, 'aanvragen:verlof'],
    swapsWait && [`${swapsWait} ${swapsWait === 1 ? 'ruil wacht' : 'ruilen wachten'} op goedkeuring`, 'aanvragen:ruilen'],
    !lead && openShifts.length && [`${openShifts.length} open ${openShifts.length === 1 ? 'dienst' : 'diensten'}${openApps ? ` · ${openApps} aanmelding${openApps === 1 ? '' : 'en'}` : ''}`, 'aanvragen:open'],
    concepts && [`${concepts} ${concepts === 1 ? 'dienst is' : 'diensten zijn'} nog niet gepubliceerd`, 'planning'],
    conceptsLater && [`${conceptsLater} ${conceptsLater === 1 ? 'dienst' : 'diensten'} in komende weken nog niet gepubliceerd`, 'planning-later'],
    short && [`${short}× te weinig mensen ingepland voor de bezetting`, 'planning'],
    noWageN && [`${noWageN} ${noWageN === 1 ? 'dienst' : 'diensten'} zonder uurloon: vul het uurloon in bij Team`, 'team'],
  ].filter(Boolean);
  const cijfersHTML = `
    ${S.dashPartial ? '<p class="msg err">Niet alle gegevens konden worden geladen; sommige cijfers kunnen ontbreken.</p>' : ''}
    <div class="page-head"><div><button type="button" class="linkbtn backlink" data-dhome>‹ Overzicht</button><h1>Cijfers</h1><p>Omzet, personeelskosten en uren per dag en per functie.</p></div></div>
    <div class="toolbar"><div class="weeknav">
      <button class="btn icon" data-dw="-1" aria-label="Vorige week">‹</button>
      <div class="label"><strong>${wl.title}</strong><span>${wl.sub}</span></div>
      <button class="btn icon" data-dw="1" aria-label="Volgende week">›</button>
      <button class="btn ghost sm" data-dw="0">Deze week</button>
    </div>${lead ? '' : grpSeg(cgrp, 'data-cgrp')}</div>
    ${cgrp !== 'all' ? `<p class="hint grphint">${grpHint(cgrp)}</p>` : ''}
    ${!lead && !st.goal_labor_pct && !st.goal_productivity && !st.goal_cost_hour ? '<div class="pubbar"><span>Stel je doelen in, dan kleuren de cijfers groen, geel of rood.</span><button class="btn sm primary" data-gosettings2>Doelen instellen</button></div>' : ''}
    <div class="kpis">
      ${tile('omzet', 'Omzet', 'Verwachte omzet die je per dag invult. Werkelijk = omzet uit de kassa of zelf ingevuld.', fc || null, hasActual ? ac : undefined, euro0, '', 0)}
      ${tile('pct', 'Personeelskosten %', 'Personeelskosten (loon, toeslagen, vakantiegeld en werkgeverslasten) gedeeld door de omzet. Werkelijk: alleen de dagen waarop al gewerkt is.', P.pct, done.length ? W.pct : undefined, pct1, 'pct', Number(st.goal_labor_pct))}
      ${tile('prod', 'Productiviteit', 'Omzet per gewerkt uur.', P.prod, done.length ? W.prod : undefined, v => (v == null ? '—' : euro(v)), 'prod', Number(st.goal_productivity))}
      ${tile('hour', 'Kosten per uur', 'Gemiddelde personeelskosten per uur, inclusief toeslagen en werkgeverslasten.', P.perHour, done.length ? W.perHour : undefined, v => (v == null ? '—' : euro(v)), 'hour', Number(st.goal_cost_hour))}
    </div>
    <div class="dash2">
      <section class="card pad">
        <h2>${S.dashWeek.getTime() === mondayOf(new Date()).getTime() ? 'Deze week' : esc(wl.title)}</h2>
        <div class="pw"><div><small>Gepland</small><b>${fmtH(P.hours).replace('\u00a0u\u00a0', '\u00a0u ')}</b><span class="muted small">${euro0(P.cost)}</span></div>
          <div><small>Gewerkt</small><b>${fmtH(W.hours).replace('\u00a0u\u00a0', '\u00a0u ')}</b><span class="muted small">${plannedSoFar ? Math.round(workedSoFar / plannedSoFar * 100) + '% van gepland tot vandaag' : ''}</span></div>
          <div><small>Nu ingeklokt</small><b>${inNow.length}</b><span class="muted small">${esc(inNow.slice(0, 3).map(x => (byId[x.employee_id]?.name || '').split(' ')[0]).join(', '))}</span></div></div>
      </section>
    </div>
    <section class="card pad dsect">
      <h2>Per dag</h2>
      <p class="hint">Omzet invullen is optioneel. Kosten % = geplande personeelskosten gedeeld door de verwachte omzet. De werkelijke omzet vul je achteraf in uit de kassa (later kan die automatisch uit Lightspeed komen); die gebruikt het Overzicht bij "werkelijk tot nu".</p>
      <div class="table-wrap"><table class="list daytable"><thead><tr><th>Dag</th><th class="num">Verwacht</th><th class="num">Werkelijk</th><th class="num hide-sm">Uren gepland</th><th class="num hide-sm">Kosten gepland</th><th class="num">Kosten %</th><th class="num hide-sm">Uren gewerkt</th></tr></thead>
      <tbody>${days.map((d, i) => {
        const r = revMap[d] || {}, om = Number(r.forecast) || 0, sp = specialDay(d);   // kosten % = gepland tegen verwachte omzet
        const k = KP(planned.filter(x => x.date === d), om, r => r.kind === 'plan' && r.date === d, planDays && planned.some(x => x.date === d) ? 7 / planDays : 0), wk = KP(worked.filter(x => x.date === d), om, r => r.kind === 'work' && r.date === d);
        return `<tr class="${d === today ? 'today' : ''}"><td><strong>${DAG[i]} ${parse(d).getDate()}</strong>${sp?.kind === 'gesloten' ? ' <span class="pill">gesloten</span>' : ''}</td>
          <td class="num"><input class="revin" type="number" min="0" step="50" inputmode="numeric" data-revf="${d}" value="${r.forecast ?? ''}" placeholder="€"></td>
          <td class="num"><input class="revin" type="number" min="0" step="50" inputmode="numeric" data-reva="${d}" value="${r.actual ?? ''}" placeholder="€"></td>
          <td class="num hide-sm">${fmtH(k.hours)}</td><td class="num hide-sm">${euro0(k.cost)}</td>
          <td class="num"><b class="kp ${goalColor('pct', k.pct, st)}">${pct1(k.pct)}</b></td><td class="num hide-sm">${wk.hours ? fmtH(wk.hours) : '—'}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><th>Week</th><th class="num">${euro0(fc)}</th><th class="num">${hasActual ? euro0(ac) : '—'}</th><th class="num hide-sm">${fmtH(P.hours)}</th><th class="num hide-sm">${euro0(P.cost)}</th><th class="num"><b class="kp ${goalColor('pct', P.pct, st)}">${pct1(P.pct)}</b></th><th class="num hide-sm">${fmtH(W.hours)}</th></tr></tfoot></table></div>
    </section>
    <section class="card pad dsect">
      <h2>Per functie</h2>
      ${posRows.length && lead ? `<p class="hint">Uren per functie. Bedragen per functie zie je niet: bij een kleine functie zou je daaruit iemands loon kunnen afleiden.</p><div class="table-wrap"><table class="list"><thead><tr><th>Functie</th><th class="num">Uren</th><th class="num">Aandeel uren</th></tr></thead>
      <tbody>${posRows.map(({ p, k }) => `<tr><td>${esc(p)}</td><td class="num">${fmtH(k.hours)}</td><td class="num">${P.hours ? pct1(k.hours / P.hours * 100) : '—'}</td></tr>`).join('')}</tbody></table></div>`
      : posRows.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Functie</th><th class="num">Uren</th><th class="num">Kosten</th><th class="num hide-sm">Kosten per uur</th><th class="num">Aandeel</th></tr></thead>
      <tbody>${posRows.map(({ p, k }) => `<tr><td>${esc(p)}</td><td class="num">${fmtH(k.hours)}</td><td class="num">${euro0(k.cost)}</td><td class="num hide-sm"><span class="${goalColor('hour', k.perHour, st)}">${k.perHour != null && k.cost ? euro(k.perHour) : '—'}</span></td><td class="num">${P.cost ? pct1(k.cost / P.cost * 100) : '—'}</td></tr>`).join('')}${vastWk ? `<tr><td>Vast maandloon</td><td class="num">—</td><td class="num">${euro0(vastWk)}</td><td class="num hide-sm">—</td><td class="num">${P.cost ? pct1(vastWk / P.cost * 100) : '—'}</td></tr>` : ''}</tbody></table></div>` : '<p class="hint">Nog geen diensten deze week.</p>'}
    </section>`;

  // ---------- Startscherm: vandaag, te doen, de week in het kort ----------
  const now = new Date(), hr = now.getHours();
  const todayShifts = ahead.filter(x => x.date === bd && x.employee_id && x.published);
  const spToday = specialDay(bd);
  const inIds = new Set(inNow.map(x => x.employee_id));
  const fnm = id => (byId[id]?.name || '?').split(' ')[0];
  const started = todayShifts.filter(x => shiftWindow(x)[0] <= now && shiftWindow(x)[1] > now);
  const late = started.filter(x => !inIds.has(x.employee_id) && now - shiftWindow(x)[0] > 10 * 60e3 && !awayDuring(reqs, x));
  const nextUp = todayShifts.filter(x => shiftWindow(x)[0] > now).sort((a, b) => shiftWindow(a)[0] - shiftWindow(b)[0]);
  const people = new Set(todayShifts.map(x => x.employee_id)).size;
  const vRow = (kind, title, sub, attr) => `<button type="button" class="hrow" ${attr}><span class="hn ${kind}">${kind === 'ok' ? '✓' : kind === 'bad' ? '!' : kind === 'info' ? ico('clock') : '!'}</span><span class="ht"><strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}</span><span class="chev" aria-hidden="true">›</span></button>`;
  let staffRow;
  if (spToday?.kind === 'gesloten') staffRow = vRow('info', 'Vandaag gesloten', esc(spToday.label || ''), 'data-goto2="planning"');
  else if (!todayShifts.length) staffRow = vRow('info', 'Niemand ingeroosterd vandaag', '', 'data-goto2="planning"');
  else if (late.length) staffRow = vRow('bad', `Nog niet ingeklokt: ${esc(late.map(x => fnm(x.employee_id) + ' (' + hm(x.start_time) + ')').join(', '))}`, `${inNow.length} ingeklokt`, 'data-goto2="klokken"');
  else if (started.length) staffRow = vRow('ok', 'Iedereen is er', `${inNow.length} ingeklokt${nextUp.length ? ` · volgende start ${hm(nextUp[0].start_time)} (${esc(fnm(nextUp[0].employee_id))})` : ''}`, 'data-goto2="klokken"');
  else staffRow = vRow('info', nextUp.length ? `Eerste dienst om ${hm(nextUp[0].start_time)}` : 'Alle diensten van vandaag zijn voorbij', nextUp.length ? esc(nextUp.slice(0, 3).map(x => fnm(x.employee_id)).join(', ')) : `${inNow.length} nog ingeklokt`, 'data-goto2="klokken"');
  // lijsten van vandaag (alleen afdelingen die werken)
  const depsToday = new Set(todayShifts.map(x => x.position));
  const listStat = moments => {
    const ls = cls.filter(l => moments.includes(l.moment) && (!l.department || depsToday.has(l.department)));
    const full = ls.filter(l => { const its = itemsOn(l, bd); return its.length && its.every(it => tky.some(t => t.checklist_id === l.id && t.period === bd && t.item_id === it.id)); }).length;
    return { n: ls.length, full };
  };
  const op = listStat(['opening']), cl = listStat(['dag', 'sluiting']);
  const listRow = !todayShifts.length || spToday?.kind === 'gesloten' ? ''
    : vRow(op.full === op.n ? 'ok' : hr >= 12 ? 'bad' : 'warn', op.n ? (op.full === op.n ? 'Openingslijsten af' : `Opening: ${op.full} van ${op.n} lijsten af`) : 'Geen openingslijsten', cl.n ? `Sluiting en dag: ${cl.full} van ${cl.n} af` : '', 'data-goto2="lijsten"');
  const yd = iso(addDays(parse(bd), -1));
  const reps = await store.dayReports(yd, bd).catch(() => []);
  const rT = reps.filter(x => x.date === bd), rY = reps.filter(x => x.date === yd), repT = rT[0], repY = rY[0];
  const who = l => esc(l.map(x => fnm(x.employee_id)).join(', '));
  const repRow = rT.length ? vRow('ok', rT.length === 1 ? `Dagrapport van ${who(rT)}` : `${rT.length} dagrapporten`, rT.length === 1 ? esc(rT[0].notes || rT[0].busy || '') : who(rT), `data-drep="${bd}"`)
    : (hr >= 17 || hr < 5) && todayShifts.length ? vRow('info', 'Nog geen dagrapport vandaag', 'Wie werkt, vult het in na de dienst', `data-drepnew="${bd}"`)
    : rY.length ? vRow('ok', rY.length === 1 ? `Dagrapport gisteren van ${who(rY)}` : `${rY.length} dagrapporten van gisteren`, rY.length === 1 ? esc(rY[0].notes || rY[0].busy || '') : who(rY), `data-drep="${yd}"`) : '';
  const guests = dayToday[0]?.guests;
  const guestRow = spToday?.kind === 'gesloten' ? '' : `<div class="hrow static"><span class="hn info">${ico('user')}</span><span class="ht"><strong>Gasten vandaag</strong><small>${Object.values(st.guest_ratios || {}).some(v => Number(v) > 0) ? 'De bezetting in de planning rekent hiermee' : 'Vul in uit Zenchef'}</small></span><input class="guestin" type="number" min="0" step="1" inputmode="numeric" aria-label="Aantal gasten vandaag" data-gtoday="${bd}" value="${guests ?? ''}" placeholder="0"></div>`;
  // te doen: met de knoppen erbij
  const pendList = lead ? [] : reqs.filter(r => r.status === 'pending').sort((a, b) => a.start_date.localeCompare(b.start_date));
  const swapList = lead ? [] : swapsAll.filter(w => w.status === 'accepted');
  const shOf = id => ahead.find(x => x.id === id) || shifts.find(x => x.id === id);
  const klokRow = att.find(x => x[1] === 'klokken');
  const todo = [
    klokRow && `<button type="button" class="hrow" data-goto2="klokken"><span class="hn num">${entPend}</span><span class="ht"><strong>${esc(String(klokRow[0]).replace(/^\d+\s+/, ''))}</strong></span><span class="chev" aria-hidden="true">›</span></button>`,
    ...pendList.map(r => `<div class="hrow act"><span class="ht"><strong>${esc(fnm(r.employee_id))} · ${esc(REQ[r.type] || r.type)}</strong><small>${reqDates(r)}${r.note ? ' · ' + esc(r.note) : ''}</small></span>
      ${r.type === 'ziek' ? `<button type="button" class="btn sm" data-hok="${r.id}">Verwerken</button>` : `<button type="button" class="btn sm" data-hno="${r.id}">Nee</button><button type="button" class="btn sm primary" data-hok="${r.id}">Ja</button>`}</div>`),
    ...swapList.map(w => { const x = shOf(w.shift_id); return `<div class="hrow act"><span class="ht"><strong>${esc(fnm(w.from_employee))} ruilt met ${esc(fnm(w.taken_by || w.to_employee))}</strong><small>${x ? esc(fmtShort(x.date)) + ' · ' + hm(x.start_time) + '–' + hm(x.end_time) : 'ruilverzoek'}</small></span><button type="button" class="btn sm" data-swno2="${w.id}">Nee</button><button type="button" class="btn sm primary" data-swok2="${w.id}">Ja</button></div>`; }),
    concepts && `<div class="hrow act"><span class="ht"><strong>${S.dashWeek.getTime() === mondayOf(new Date()).getTime() ? 'Deze week' : esc(wl.title)}: ${concepts} ${concepts === 1 ? 'dienst' : 'diensten'} nog niet gepubliceerd</strong><small>Het team ziet ze pas na publiceren</small></span><button type="button" class="btn sm primary" data-hpub>Publiceer</button></div>`,
    ...att.filter(([, v]) => !['aanvragen:verlof', 'aanvragen:ruilen', 'planning', 'klokken'].includes(v) || (v === 'planning' && /bezetting/.test(att.find(x => x[1] === v)?.[0] || ''))).map(([t, v]) => {
      const m = String(t).match(/^(\d+)(×)?\s+(.*)$/);
      return `<button type="button" class="hrow" data-goto2="${v}">${m ? `<span class="hn num">${m[1]}${m[2] || ''}</span><span class="ht"><strong>${esc(m[3])}</strong></span>` : `<span class="ht"><strong>${esc(t)}</strong></span>`}<span class="chev" aria-hidden="true">›</span></button>`;
    }),
  ].filter(Boolean);
  const SHOW = 4;
  const tmr = iso(addDays(parse(bd), 1));
  const tmrShifts = ahead.filter(x => x.date === tmr && x.employee_id && x.published);
  const stOf = x => { const w = shiftWindow(x), o = inNow.find(e => e.employee_id === x.employee_id);
    if (o) return '<span class="rstat in">ingeklokt</span>';
    const aw = awayWhy(reqs, x); if (aw) return `<span class="rstat away">${aw}</span>`;   // ziek of vrij: niet 'niet ingeklokt'
    if (w[1] <= now) return '<span class="rstat done">klaar</span>';
    if (w[0] <= now) return now - w[0] > 10 * 60e3 ? '<span class="rstat late">niet ingeklokt</span>' : '<span class="rstat">begint nu</span>';
    return ''; };
  const rRow = x => `<li class="rrow"><span class="rdot" style="background:${esc(byId[x.employee_id]?.color || COLORS[0])}"></span><span class="rwho"><strong>${esc(fnm(x.employee_id))}</strong><small>${esc(x.position || '')}</small></span><span class="rtime">${hm(x.start_time)} – ${hm(x.end_time)}</span>${stOf(x)}</li>`;
  const byStart = (a, b) => shiftWindow(a)[0] - shiftWindow(b)[0] || fnm(a.employee_id).localeCompare(fnm(b.employee_id));
  const rosterCard = `<section class="card hcard rostercard"><div class="hhead"><h2>Rooster vandaag</h2><span class="muted small">${todayShifts.length} ${todayShifts.length === 1 ? 'dienst' : 'diensten'}</span></div>
    ${spToday?.kind === 'gesloten' ? `<p class="hint" style="margin:6px 0">Gesloten · ${esc(spToday.label || '')}</p>` : todayShifts.length ? `<ul class="rlist">${[...todayShifts].sort(byStart).map(rRow).join('')}</ul>` : '<p class="hint" style="margin:6px 0">Niemand ingeroosterd vandaag.</p>'}
    ${tmrShifts.length ? `<details class="rtmr"><summary>Morgen · ${tmrShifts.length} ${tmrShifts.length === 1 ? 'dienst' : 'diensten'}</summary><ul class="rlist">${[...tmrShifts].sort(byStart).map(x => rRow(x).replace(/<span class="rstat[^<]*<\/span>/, '')).join('')}</ul></details>` : ''}
    <button type="button" class="btn block rbtn" data-goto2="planning">${ico('cal')}Hele weekrooster</button></section>`;
  const greet = hr < 5 || hr >= 17 ? 'Bonsoir' : 'Bonjour';
  const leadTask = lead ? await leadTaskHTML().catch(() => '') : '';
  const latest = board.list.slice(0, 2);
  const kpiMini = (v, l, kind) => `<div class="mk"><b class="${kind ? goalColor(kind, v.raw, st) : ''}">${v.txt}</b><span>${l}</span></div>`;
  const homeHTML = `
    ${S.dashPartial ? '<p class="msg err">Niet alle gegevens konden worden geladen; sommige cijfers kunnen ontbreken. Tik opnieuw op Overzicht.</p>' : ''}
    <div class="page-head dhead greet"><div><p class="g-date">${esc(fmtLong(bd))}</p><h1>${greet}, ${esc((S.me.name || '').split(' ')[0])}.</h1>${people ? `<p>${people} ${people === 1 ? 'persoon werkt' : 'mensen werken'} vandaag</p>` : ''}</div></div>
    ${leadTask}
    <div class="dhome">
      ${rosterCard}
      <section class="card hcard"><div class="hhead"><h2>Aandacht</h2></div>
        ${staffRow}${listRow}${repRow}${guestRow}</section>
      <section class="card hcard"><div class="hhead"><h2>Te doen</h2>${todo.length > SHOW ? `<button type="button" class="linkbtn" data-hall>${S.dashAll ? 'Minder' : `Alles (${todo.length})`}</button>` : ''}</div>
        ${todo.length ? (S.dashAll ? todo : todo.slice(0, SHOW)).join('') : '<p class="hint" style="margin:6px 0 2px">Alles is bij. ✓</p>'}</section>
      <section class="card hcard"><div class="hhead"><h2>${S.dashWeek.getTime() === mondayOf(new Date()).getTime() ? 'Deze week' : esc(wl.title)}</h2><button type="button" class="linkbtn" data-dcijfers>Cijfers ›</button></div>
        <button type="button" class="minikpis" data-dcijfers>
          ${kpiMini({ txt: pct1(P.pct), raw: P.pct }, 'kosten', 'pct')}
          ${kpiMini({ txt: fc ? '€ ' + (fc >= 10000 ? (fc / 1000).toLocaleString(numLoc(), { maximumFractionDigits: 1 }) + 'k' : Math.round(fc).toLocaleString(numLoc())) : '—' }, 'omzet')}
          ${kpiMini({ txt: Math.round(P.hours) + ' u' }, 'gepland')}
          ${kpiMini({ txt: P.prod == null ? '—' : '€ ' + Math.round(P.prod), raw: P.prod }, 'per uur', 'prod')}
        </button></section>
      <section class="card hcard"><div class="hhead"><h2>Prikbord</h2><span>${lead ? '' : '<button type="button" class="linkbtn" data-annnew>+ Nieuw</button>'}${board.list.length ? `${lead ? '' : ' · '}<button type="button" class="linkbtn" data-annall>Alle (${board.list.length})</button>` : ''}</span></div>
        ${latest.length ? latest.map(a => { const aud = annAudience(a, emps); const n = board.reads.filter(r => r.announcement_id === a.id && aud.some(e => e.id === r.employee_id)).length;
          return `<button type="button" class="hrow" data-annall><span class="ht"><strong>${a.pinned ? ico('pinned') : ''}${esc(a.title)}</strong><small>${esc(fmtShort(iso(new Date(a.created_at))))}${lead ? '' : ` · gelezen door ${n} van ${aud.length}`}</small></span><span class="chev" aria-hidden="true">›</span></button>`; }).join('')
          : '<p class="hint" style="margin:6px 0 2px">Deel hier nieuws met het team, zoals een nieuwe kaart of een proeverij.</p>'}</section>
      <div class="hlinks">${lead ? '' : `<button type="button" class="linkbtn" data-rulesmgr>${ico('book')}Afspraken</button>`}<button type="button" class="linkbtn" data-nood>${ico('phone')}Noodnummers</button><button type="button" class="linkbtn" data-dreps>${ico('file')}Dagrapporten</button><button type="button" class="linkbtn" data-myagenda>${ico('cal')}Mijn diensten in agenda</button></div>
    </div>`;
  el.innerHTML = S.dashTab === 'cijfers' ? cijfersHTML : homeHTML;
  fillAnnFiles(el);
  if (S.reqTab === 'rapport') { S.reqTab = ''; const want = S.repDate; S.repDate = null; const last = repT || repY; if (want) dayReportView(want); else if (last) dayReportView(last.date); else dayReportsList(); }
  if (S.refocus) { const { attr, date } = S.refocus; S.refocus = null; const ins = $$(`[${attr}]`, el); const i = ins.findIndex(x => x.getAttribute(attr) === date); const nx = ins[i + 1]; if (nx) S.afterSwap = () => nx.focus(); }
  el.onclick = ev => {
    if (ev.target.closest('[data-annnew]')) return annDialog();
    const glead = ev.target.closest('[data-golead]'); if (glead) { S.week = parse(glead.dataset.golead); S.clockFilter = 'check'; return go('klokken'); }
    const drp = ev.target.closest('[data-drep]'); if (drp) return dayReportView(drp.dataset.drep);
    const drn = ev.target.closest('[data-drepnew]'); if (drn) return dayReportDialog(drn.dataset.drepnew);
    if (ev.target.closest('[data-dreps]')) return dayReportsList();
    if (ev.target.closest('[data-annallmgr]') || ev.target.closest('[data-annall]')) return annAllDialog(board, emps, !lead);
    if (ev.target.closest('[data-dcijfers]')) { S.dashTab = 'cijfers'; return rerender(); }
    const cg = ev.target.closest('[data-cgrp]'); if (cg) { S.costGrp = cg.dataset.cgrp; return rerender(); }
    if (ev.target.closest('[data-dhome]')) { S.dashTab = ''; S.dashWeek = mondayOf(new Date()); return rerender(); }
    if (ev.target.closest('[data-hall]')) { S.dashAll = !S.dashAll; return rerender(); }
    const hok = ev.target.closest('[data-hok]'); if (hok) return approveRequest(reqs.find(r => r.id === hok.dataset.hok));
    const hno = ev.target.closest('[data-hno]'); if (hno) return rejectRequest(hno.dataset.hno);
    const sok = ev.target.closest('[data-swok2]'); if (sok) return approveSwap(sok.dataset.swok2);
    const sno = ev.target.closest('[data-swno2]'); if (sno) return rejectSwap(sno.dataset.swno2);
    if (ev.target.closest('[data-hpub]')) return store.settings().then(stP => askPublish(pubList(shifts), stP.mail_on_publish !== false)).then(yes => yes && publishWeek(from, to, shifts));
    const ae = ev.target.closest('[data-annedit]'); if (ae) return annDialog(board.list.find(a => a.id === ae.dataset.annedit));
    const ar = ev.target.closest('[data-annreads]'); if (ar) return annReadsDialog(board.list.find(a => a.id === ar.dataset.annreads), board.reads, emps);
    const dw = ev.target.closest('[data-dw]');
    if (dw) { const n = Number(dw.dataset.dw); S.dashWeek = n ? addDays(S.dashWeek, 7 * n) : mondayOf(new Date()); return rerender(); }
    if (ev.target.closest('[data-gosettings2]')) return go('instellingen');
    const g = ev.target.closest('[data-goto2]');
    if (g) {
      let v = g.dataset.goto2;
      if (v === 'afspraken') return rulesDialog();
      if (v === 'meldingen') return meldingenDialog();
      if (v === 'lijsten-gisteren') { S.lDate = iso(addDays(parse(bizToday()), -1)); v = 'lijsten'; }
      if (v === 'planning' || v === 'klokken') S.week = S.dashWeek;
      if (v === 'planning-later') { const c = ahead.filter(x => !x.published && x.date > to).sort((a, b) => a.date.localeCompare(b.date))[0]; S.week = c ? mondayOf(parse(c.date)) : S.dashWeek; v = 'planning'; }
      return openView(v);
    }
    if (ev.target.closest('[data-myagenda]')) return agendaDialog(shifts.filter(x => x.employee_id === S.me.id && x.published));
    if (ev.target.closest('[data-rulesmgr]')) return rulesDialog();
    if (ev.target.closest('[data-nood]')) return noodDialog();
  };
  el.onkeydown = ev => { if (ev.target.matches('.revin')) S.lastKey = ev.key; };
  el.onchange = async ev => {
    const gt = ev.target.closest('[data-gtoday]');
    if (gt) { const v = gt.value.trim(); if (v !== '' && !(Number(v) >= 0)) { gt.value = ''; return toast('Vul een aantal gasten in van 0 of meer.', 'error'); } try { await store.saveDay(gt.dataset.gtoday, v === '' ? null : Math.max(0, Math.round(Number(v)) || 0)); toast('Gasten opgeslagen'); } catch (x) { toast(errMsg(x), 'error'); } return; }
    const f2 = ev.target.closest('[data-revf]'), a2 = ev.target.closest('[data-reva]');
    const t = f2 || a2; if (!t) return;
    if (['Tab', 'Enter'].includes(S.lastKey)) S.refocus = { attr: f2 ? 'data-revf' : 'data-reva', date: t.dataset.revf || t.dataset.reva, back: S.lastKey === 'Tab' && ev.shiftKey };
    S.lastKey = null;
    const v = t.value.trim(), val = v === '' ? null : Math.max(0, Number(v) || 0);
    try { await store.saveRevenue(t.dataset.revf || t.dataset.reva, f2 ? { forecast: val } : { actual: val }); } catch (x) { toast('Omzet niet opgeslagen: ' + errMsg(x), 'error'); }
    rerender();
  };
}

/* ================= Verlof en het rooster ================= */
// Keuze wat er met ingeplande diensten gebeurt als verlof wordt goedgekeurd
const notStarted = c => c.filter(s => shiftWindow(s)[0] > new Date());
function conflictChoice(c0, { keep = true } = {}) {
  const c = notStarted(c0), past = c0.length - c.length;
  if (!c.length) return past ? `<p class="hint">${past} dienst${past > 1 ? 'en' : ''} in deze periode ${past > 1 ? 'zijn' : 'is'} al begonnen of voorbij en ${past > 1 ? 'blijven' : 'blijft'} gewoon staan.</p>` : '';
  const sorted = c.slice().sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  const show = sorted.slice(0, 6).map(s => `${esc(fmtShort(s.date))} ${hm(s.start_time)}–${hm(s.end_time)}`).join(', ');
  return `<div class="warnbox">Staat nog ${c.length}× ingepland: ${show}${c.length > 6 ? ` en nog ${c.length - 6} meer, t/m ${esc(fmtShort(sorted[sorted.length - 1].date))}` : ''}.</div>
    <fieldset class="choice"><legend>Wat moet er met ${c.length > 1 ? 'deze diensten' : 'deze dienst'} gebeuren?</legend>
      <label class="check"><input type="radio" name="conflict" value="open" checked> <span><strong>Open dienst van maken</strong><br><span class="hint">Collega's kunnen zich aanmelden; jij kiest wie hem krijgt.</span></span></label>
      <label class="check"><input type="radio" name="conflict" value="delete"> <span><strong>Verwijderen</strong><br><span class="hint">De dienst vervalt helemaal.</span></span></label>
      ${keep ? '<label class="check"><input type="radio" name="conflict" value="keep"> <span><strong>Laten staan</strong><br><span class="hint">Je past het later zelf aan in de planning.</span></span></label>' : ''}
    </fieldset>${past ? `<p class="hint">${past} dienst${past > 1 ? 'en' : ''} die al begonnen ${past > 1 ? 'zijn' : 'is'} of voorbij ${past > 1 ? 'zijn' : 'is'}, ${past > 1 ? 'blijven' : 'blijft'} gewoon staan.</p>` : ''}`;
}
async function resolveConflicts(c0, how) {
  const c = notStarted(c0);
  if (!c.length || !how || how === 'keep') return c.length ? ' · diensten staan nog in het rooster' : '';
  await store.bulkShifts(c.map(x => x.id), how === 'delete' ? 'delete' : 'open');
  return how === 'delete' ? ` · ${c.length} dienst${c.length > 1 ? 'en' : ''} verwijderd` : ` · ${c.length} open dienst${c.length > 1 ? 'en' : ''} gemaakt`;
}

/* ================= Werktijd doorgeven (medewerker) ================= */
// Een medewerker past zijn tijden niet zelf aan: hij geeft ze door en de directie neemt ze over (of niet)
function corrDialog({ entry, shift, sh }) {
  const ds = entry ? sh?.date || tDate(entry.clock_in) : shift.date, ref = sh || shift;
  const st0 = entry ? tHM(new Date(entry.corr_in || entry.clock_in)) : hm(shift.start_time);
  const en0 = entry ? (entry.flags || []).includes('auto_uit') && !entry.corr_out ? '' : tHM(new Date(entry.corr_out || entry.clock_out)) : hm(shift.end_time);
  const br0 = entry ? (entry.corr_break ?? breakOf(entry, sh)) : (() => { const [a, b] = shiftWindow(shift); return stdBreak((b - a) / 3600000); })();
  const was = entry ? `${tHM(entry.clock_in)} – ${tHM(entry.clock_out)}` : '';
  openDialog(entry ? 'Tijd klopt niet' : 'Gewerkt, maar niet geklokt', `
    <p class="hint" style="margin-top:0"><strong>${esc(fmtLong(ds))}</strong>${was ? ` · nu geklokt: ${was}${(entry.flags || []).includes('auto_uit') ? ' (automatisch uitgeklokt)' : ''}` : ` · dienst ${hm(shift.start_time)} – ${hm(shift.end_time)}`}</p>
    <div class="row2"><label class="field">Begonnen om<input type="time" name="start" value="${esc(st0)}" required></label><label class="field">Klaar om<input type="time" name="end" value="${esc(en0)}" required></label></div>
    <label class="field">Pauze (minuten)<input type="number" name="brk" min="0" max="180" step="5" inputmode="numeric" value="${esc(String(br0))}"><small class="hint">Geen pauze gehad? Zet hier 0.</small></label>
    <label class="field">${entry ? 'Waarom klopt het niet?' : 'Waarom niet geklokt?'}<textarea name="reason" rows="2" maxlength="300" required placeholder="${entry ? 'Bijv. doorgewerkt tot 21:30, vergeten uit te klokken' : 'Bijv. telefoon was leeg'}"></textarea></label>
    <p class="hint">De directie en de shiftleaders krijgen een melding en nemen je tijd over of niet. Eerder begonnen of langer gewerkt dan gepland? Dat telt als overuren; schrijf erbij waarom, dat wordt apart goedgekeurd.</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Doorgeven</button></div>`, {
    async onSubmit(fd) {
      const s0 = String(fd.get('start')), e0 = String(fd.get('end'));
      const a = new Date(`${ds}T${s0}`);
      if (ref && a < shiftWindow(ref)[0] - 12 * 3600e3) a.setDate(a.getDate() + 1);   // begonnen na middernacht
      const b = new Date(a); b.setHours(...e0.split(':').map(Number), 0, 0);
      if (b <= a) b.setDate(b.getDate() + 1);   // klaar na middernacht
      await store.requestCorrection({ entry: entry?.id, shift: shift?.id, start: a.toISOString(), end: b.toISOString(), brk: fd.get('brk'), reason: String(fd.get('reason') || '').trim() });
      toast('Doorgegeven aan de directie'); rerender();
    } });
}

/* ================= Mijn uren (medewerker) ================= */
async function viewMyHours(el) {
  S.mhMonth ||= iso(new Date()).slice(0, 7);
  const [y, m] = S.mhMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
  const from = iso(mondayOf(first)), to = iso(addDays(mondayOf(last), 6));
  const wkFrom = iso(addDays(new Date(), -7));
  const [ents0, shifts, st, recentE, recentS, myReqs] = await Promise.all([store.entries(from, to), store.shifts(iso(addDays(parse(from), -1)), to), store.settings(),
    store.entries(iso(addDays(new Date(), -9)), todayIso()).catch(() => []), store.shifts(iso(addDays(new Date(), -8)), todayIso()).catch(() => []), store.requests().catch(() => [])]);
  const ents = ents0.filter(x => x.employee_id === S.me.id).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
  // diensten van de afgelopen 7 dagen zonder registratie (vergeten te klokken)
  const allE = recentE.filter(x => x.employee_id === S.me.id), mineE = allE.filter(x => x.status !== 'rejected'), mineS = recentS.filter(x => x.employee_id === S.me.id && x.published);
  const usedS = new Set(allE.map(x => matchShift(x, mineS)?.id).filter(Boolean));
  const missed = mineS.filter(x => x.date >= wkFrom && !usedS.has(x.id) && shiftWindow(x)[1] < new Date() && !awayDuring(myReqs.filter(r => r.employee_id === S.me.id), x)
    && !mineE.some(e => new Date(e.clock_in) < shiftWindow(x)[1] && new Date(e.clock_out || Date.now()) > shiftWindow(x)[0])).sort((a, b) => b.date.localeCompare(a.date));
  const canCorr = x => x.clock_out && x.status !== 'rejected' && x.corr_status !== 'requested' && new Date(x.clock_in).getTime() > Date.now() - 8 * 864e5;
  const corrLine = x => x.corr_status === 'requested' ? `<span class="corrnote wait">Doorgegeven: ${tHM(x.corr_in)}–${tHM(x.corr_out)} · wacht op goedkeuring</span>`
    : x.corr_status === 'rejected' ? `<span class="corrnote no">Doorgegeven tijd niet overgenomen${x.manager_note ? ': ' + esc(x.manager_note) : ''}</span>`
    : x.corr_status === 'approved' ? '<span class="corrnote ok">Aangepast na jouw doorgegeven tijd</span>'
    : x.corr_status === 'closed' && x.status !== 'rejected' ? '<span class="corrnote">De directie heeft deze registratie zelf aangepast</span>' : '';
  const otLine = r => r.x.overtime_status === 'requested' ? `<span class="corrnote wait">Overuren aangevraagd${r.p.overMin && r.x.corr_status !== 'requested' ? ': +' + fmtDiff(r.p.overMin / 60).replace(/^\+/, '') : ''} · wacht op goedkeuring</span>`
    : r.x.overtime_status === 'approved' ? '<span class="corrnote ok">Overuren goedgekeurd</span>' : r.x.overtime_status === 'rejected' ? '<span class="corrnote no">Overuren niet goedgekeurd</span>' : '';
  const weeks = {};
  ents.forEach(x => { const sh = matchShift(x, shifts), p = paidOf(x, sh, st), wk = iso(mondayOf(new Date(x.clock_in))); (weeks[wk] ||= []).push({ x, sh, p }); });
  const inMonth = Object.values(weeks).flat().filter(r => tDate(r.x.clock_in).slice(0, 7) === S.mhMonth);
  const tot = inMonth.filter(r => r.x.status !== 'rejected').reduce((t, r) => t + r.p.hours, 0), ok = inMonth.filter(r => r.x.status === 'approved').reduce((t, r) => t + r.p.hours, 0);
  const ch = Number(S.me.contract_hours) || 0;
  const label = first.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' });
  const row = r => `<li class="mhrow${corrLine(r.x) || otLine(r) || canCorr(r.x) ? ' hascorr' : ''}"><span><strong>${esc(fmtShort(tDate(r.x.clock_in)))}</strong> ${tHM(new Date(r.x.clock_in))}–${r.x.clock_out ? tHM(new Date(r.x.clock_out)) : '…'}${breakOf(r.x, r.sh) ? ` · ${breakOf(r.x, r.sh)}\u00a0min pauze${breakPlanned(r.x, r.sh) ? ' (standaard)' : ''}` : ''}${r.p.adjusted ? ' <small class="muted">(volgens rooster)</small>' : ''}</span>
    <span class="mhh">${r.x.clock_out ? fmtH(r.p.hours) : 'bezig'}<small class="st-${r.x.status}">${esc(ESTATUS[r.x.status] || '')}</small></span>
    ${corrLine(r.x) || otLine(r) || canCorr(r.x) ? `<span class="mhcorr">${corrLine(r.x)}${otLine(r)}${canCorr(r.x) ? `<button type="button" class="btn sm" data-corr="${r.x.id}">Tijd klopt niet</button>` : ''}</span>` : ''}</li>`;
  const wkeys = Object.keys(weeks).sort().reverse();
  el.innerHTML = `
    <div class="page-head"><div><h1>Mijn uren</h1><p>Je gewerkte tijd volgens het klokken. Klopt een tijd niet, of vergat je te klokken? Geef het hier door; de directie of een shiftleader keurt het goed.</p></div></div>
    <div class="toolbar"><div class="weeknav"><button class="btn icon" data-mm="-1" aria-label="Vorige maand">‹</button><div class="label"><strong>${esc(label)}</strong></div><button class="btn icon" data-mm="1" aria-label="Volgende maand">›</button></div></div>
    ${missed.length ? `<section class="card pad missed"><h2>Niet geklokt</h2><p class="hint" style="margin-top:0">Je stond ingeroosterd, maar er is geen kloktijd. Heb je gewerkt? Geef je tijden door.</p><ul class="loglist">${missed.map(x => `<li class="mhrow"><span><strong>${esc(fmtShort(x.date))}</strong> dienst ${hm(x.start_time)}–${hm(x.end_time)}${x.position ? ' · ' + esc(x.position) : ''}</span><button type="button" class="btn sm" data-corrshift="${x.id}">Tijden doorgeven</button></li>`).join('')}</ul></section>` : ''}
    <div class="card pad mhsum"><div><small>Gewerkt deze maand</small><b>${fmtH(tot)}</b></div><div><small>Waarvan goedgekeurd</small><b>${fmtH(ok)}</b></div>${ch ? `<div><small>Contract</small><b>${fmtH(ch)}/week</b></div>` : ''}</div>
    ${wkeys.length ? wkeys.map(k => { const l = weeks[k], h = l.filter(r => r.x.status !== 'rejected').reduce((t, r) => t + r.p.hours, 0);
      return `<section class="lgroup"><h2>Week ${weekNr(parse(k))} <span class="muted">· ${fmtH(h)}${ch && iso(addDays(parse(k), 6)) < todayIso() ? ` (${h - ch >= 0 ? '+' : '−'}${fmtH(Math.abs(h - ch))} t.o.v. contract)` : ch ? ' (week loopt nog)' : ''}</span></h2><ul class="card loglist">${l.map(row).join('')}</ul></section>`; }).join('')
      : '<div class="card empty">Geen geklokte uren in deze maand.</div>'}
    <p class="hint">Rooster is leidend: te vroeg inklokken telt niet mee, later uitklokken alleen als de overuren worden goedgekeurd.</p>`;
  el.onclick = ev => {
    const b = ev.target.closest('[data-mm]'); if (b) { const d = new Date(y, m - 1 + Number(b.dataset.mm), 1); S.mhMonth = iso(d).slice(0, 7); return rerender(); }
    const c = ev.target.closest('[data-corr]'); if (c) { const x = ents.find(e => e.id === c.dataset.corr); if (x) corrDialog({ entry: x, sh: matchShift(x, shifts) }); return; }
    const cs = ev.target.closest('[data-corrshift]'); if (cs) { const x = mineS.find(e => e.id === cs.dataset.corrshift); if (x) corrDialog({ shift: x }); }
  };
}

/* ================= Lijsten (afvinken met naam en tijd, temperaturen, registraties) ================= */
const bizToday = () => iso(new Date(Date.now() - 5 * 3600e3));   // sluiten na middernacht telt voor die avond
const itemsOn = (l, ds) => (l.items || []).filter(it => (!it.from || it.from <= ds) && (!it.removed || it.removed > ds));
const ONT = { gekoeld: ['Gekoeld (max 7 °C)', 7], vis: ['Verse vis en schaaldieren (max 2 °C)', 2], vlees: ['Vlees en gevogelte (max 4 °C)', 4], diepvries: ['Diepvries (max −15 °C)', -15], droog: ['Droog / niet gekoeld', null] };
const MOMENT = { opening: 'Opening', sluiting: 'Sluiting', dag: 'Vandaag', week: 'Deze week', maand: 'Deze maand' };
const periodOf = (moment, ds) => moment === 'week' ? iso(mondayOf(parse(ds))) : moment === 'maand' ? ds.slice(0, 7) : ds;
const tTime = ts => new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const LOGK = { ontvangst: 'Ontvangst goederen', kern: 'Kerntemperatuur', melding: 'Melding' };
const MELD = { gebrek: 'Technisch gebrek', incident: 'Incident of ongeval', klacht: 'Klacht van een gast', ongedierte: 'Ongedierte' };
// welke lijsten horen bij mij: mijn functie + lijsten voor iedereen; leiding ziet alles
const myLists = (lists, dep) => lists.filter(l => l.active !== false && (dep === 'alle' ? true : dep ? (!l.department || l.department === dep) : (canPlan() || !l.department || (S.myDeps || [S.me.position]).includes(l.department))));
// Medewerkers zien de lijsten van hun eigen functie én van de functies waarin ze vandaag zijn ingeroosterd (bv. bediening die vanavond achter de bar staat)
async function loadMyDeps(ds) {
  const extra = [...((CFG.posRights || {})[S.me.position || '']?.lists || []), ...(S.me.extra_lists || [])];
  try { const sh = await store.shifts(ds, ds); S.myDeps = [...new Set([S.me.position, ...extra, ...sh.filter(x => x.employee_id === S.me.id && x.position).map(x => x.position)].filter(Boolean))]; }
  catch (e) { S.myDeps = [...new Set([S.me.position, ...extra].filter(Boolean))]; }
}

async function viewLijsten(el) {
  const today = bizToday();
  if (!canPlan() || !S.lDate) S.lDate = today;
  const ds = S.lDate, lead = canPlan();
  S.lDep ??= lead ? 'alle' : '';
  if (!lead) S.lDep = '';
  if (S.lKey !== ds + S.lDep) { S.lKey = ds + S.lDep; S.lOpen = null; }   // andere dag of afdeling: standaard open/dicht
  const [lists0, emps] = await Promise.all([store.checklists(), store.employees(), lead ? null : loadMyDeps(ds)]);
  const lists = myLists(lists0, lead ? S.lDep : '');
  const periods = [...new Set(lists.map(l => periodOf(l.moment, ds)))];
  const [ticks, logs] = await Promise.all([store.ticks(periods), store.logs(ds, ds)]);
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const fn = id => (byId[id]?.name || '?').split(' ')[0];
  const tk = (l, it) => ticks.find(t => t.checklist_id === l.id && t.period === periodOf(l.moment, ds) && t.item_id === it.id);
  const past = ds < today, closed = specialDay(ds)?.kind === 'gesloten';
  const card = l => {
    const over = l.moment === 'week' || l.moment === 'maand' ? periodOf(l.moment, ds) < periodOf(l.moment, today) : past;
    const items = itemsOn(l, ds), done = items.filter(it => tk(l, it)).length, full = items.length && done === items.length;
    const flagged = items.some(it => tk(l, it)?.flagged);
    const stat = full ? `<span class="pill ok">Klaar ✓</span>` : closed && !done && !(l.moment === 'week' || l.moment === 'maand') ? '<span class="pill">Gesloten</span>' : over ? `<span class="pill bad">Niet afgemaakt</span>` : `<span class="pill">${done}/${items.length}</span>`;
    const rows = items.map(it => {
      const t = tk(l, it), mine = t && t.employee_id === S.me.id;
      const undo = t && (lead || (mine && !past && !t.flagged)) ? `<button type="button" class="linkbtn small" data-untick="${t.id}" aria-label="Vinkje weghalen">ongedaan</button>` : '';
      const tday = t ? iso(new Date(new Date(t.at).getTime() - 5 * 3600e3)) : '';
      const who = t ? `<span class="who">${esc(fn(t.employee_id))} · ${tday !== ds && l.moment !== 'week' && l.moment !== 'maand' ? esc(fmtShort(tday)) + ' ' : ''}${tTime(t.at)}</span>${t.note ? `<span class="tnote">Actie: ${esc(t.note)}</span>` : ''}` : '';
      const miss = closed ? '' : past ? `<span class="missed">${l.kind === 'temp' ? 'niet gemeten' : 'niet gedaan'}</span>` : '';
      if (l.kind === 'temp') {
        const norm = it.max != null && it.max !== '' ? `max ${esc(String(it.max))} °C` : it.min != null && it.min !== '' ? `min ${esc(String(it.min))} °C` : '';
        return `<div class="lrow temp ${t ? 'done' : ''} ${t?.flagged ? 'flag' : ''}"><span class="lbl"><span data-noi18n>${esc(clLab(it))}</span><small>${norm}</small></span>
          ${t ? `<span class="tval">${decS(t.value)} °C${t.flagged ? ' ⚠' : ''}</span>${who}${undo}`
              : past ? miss : `<form class="tform" data-temp="${l.id}|${it.id}"><button type="button" class="btn sm pm" data-neg aria-label="Min-teken">±</button><input name="v" type="text" inputmode="decimal" placeholder="°C" aria-label="Temperatuur ${esc(clLab(it))}" required><button class="btn sm primary">Opslaan</button></form>`}</div>`;
      }
      return `<div class="lrow ${t ? 'done' : ''}">${t || past ? `<span class="box ${t ? 'on' : closed ? '' : 'miss'}" aria-hidden="true">${t ? '✓' : ''}</span>` : `<button type="button" class="box" data-tick="${l.id}|${it.id}" aria-label="Afvinken: ${esc(clLab(it))}"></button>`}
        <span class="lbl" data-noi18n ${!t && !past ? `data-tick="${l.id}|${it.id}"` : ''}>${esc(clLab(it))}</span>${t ? who + undo : miss}</div>`;
    }).join('');
    const isOpen = S.lOpen ? S.lOpen.has(l.id) : (!lead && l.id === firstOpen);
    return `<details class="card lcard ${full ? 'full' : ''} ${flagged ? 'flag' : ''}" ${isOpen ? 'open' : ''} data-list="${l.id}">
      <summary><span class="lname"><span data-noi18n>${esc(clName(l))}</span>${l.department ? ` <small>${esc(l.department)}</small>` : ''}</span>${stat}${items.length && !full ? `<span class="lprog" aria-hidden="true"><i style="width:${Math.round(100 * done / items.length)}%"></i></span>` : ''}</summary>
      <div class="lrows">${rows || '<p class="hint">Nog geen onderdelen.</p>'}${canPlan() ? `<div class="ledit"><button type="button" class="linkbtn small" data-ledit2="${l.id}">${ico('pen')}Deze lijst aanpassen</button></div>` : ''}</div></details>`;
  };
  // medewerkers: alleen de eerste lijst die nog niet af is staat open; de rest ingeklapt (blijft zo bij het afvinken)
  const firstOpen = lists.filter(l => ['opening', 'dag', 'sluiting'].includes(l.moment)).sort((a, b) => (['opening', 'dag', 'sluiting'].indexOf(a.moment) - ['opening', 'dag', 'sluiting'].indexOf(b.moment)) || a.sort - b.sort)
    .find(l => itemsOn(l, ds).some(it => !tk(l, it)))?.id;
  const group = (title, ls) => ls.length ? `<section class="lgroup"><h2>${title}</h2>${ls.map(card).join('')}</section>` : '';
  const dayLists = lists.filter(l => ['opening', 'dag', 'sluiting'].includes(l.moment)).sort((a, b) => (['opening', 'dag', 'sluiting'].indexOf(a.moment) - ['opening', 'dag', 'sluiting'].indexOf(b.moment)) || a.sort - b.sort);
  const logRow = x => `<li class="logrow ${x.flagged && !x.resolved_at ? 'flag' : ''}"><strong>${LOGK[x.kind]}</strong> · ${tTime(x.at)} · ${esc(fn(x.employee_id))}<br>${logText(x)}${x.resolved_at ? `<br><span class="muted small">✓ Afgehandeld door ${esc(fn(x.resolved_by))}${x.resolution ? `: ${esc(x.resolution)}` : ''}</span>` : lead && x.kind === 'melding' ? ` <button type="button" class="btn sm" data-resolve="${x.id}">Afhandelen</button>` : ''}</li>`;
  const deps = ['alle', ...CFG.posities.filter(p => lists0.some(l => l.active !== false && l.department === p))];
  if (lead && !deps.includes(S.lDep)) { S.lDep = 'alle'; S.lKey = ds + S.lDep; }
  el.innerHTML = `
    <div class="page-head"><div><h1>Lijsten</h1><p>${lead ? 'Wie wat afvinkt, met tijd. Rood = niet gedaan of buiten de norm.' : 'Vink af wat je gedaan hebt. Je naam en de tijd worden bewaard.'}</p></div>
      ${lead ? `<div class="weeknav"><button class="btn icon" data-lday="-1" aria-label="Vorige dag">‹</button><div class="label"><strong>${ds === today ? 'Vandaag' : esc(fmtLong(ds))}</strong><span>${ds === today ? esc(fmtLong(ds)) : ''}</span></div><button class="btn icon" data-lday="1" aria-label="Volgende dag" ${ds >= today ? 'disabled' : ''}>›</button></div>` : ''}</div>
    ${lead ? `<div class="filters ldeps">${deps.map(d => `<button type="button" class="${S.lDep === d ? 'active' : ''}" data-ldep="${esc(d)}">${d === 'alle' ? 'Alles' : esc(d)}</button>`).join('')}</div>` : ''}
    ${canPlan() ? '<div class="lmanage"><button type="button" class="btn" data-lmanage>' + ico('pen') + 'Lijsten aanpassen</button><button type="button" class="btn" data-lnew2>+ Nieuwe lijst</button></div>' : ''}
    ${past ? '' : `<div class="logbtns"><button class="btn" data-newlog="ontvangst" title="Levering ontvangen">${ico('box')}Levering</button><button class="btn" data-newlog="kern" title="Kerntemperatuur">${ico('therm')}Kerntemp.</button><button class="btn" data-newlog="melding" title="Melding maken">${ico('alert')}Melding</button></div>`}
    ${group(ds === today ? 'Vandaag' : 'Deze dag', dayLists)}
    ${group('Deze week', lists.filter(l => l.moment === 'week'))}
    ${group('Deze maand', lists.filter(l => l.moment === 'maand'))}
    ${!lists.length ? '<div class="card empty">Er zijn nog geen lijsten voor jouw functie.</div>' : ''}
    <section class="lgroup"><h2>Registraties ${ds === today ? 'vandaag' : 'deze dag'}</h2>${logs.length ? `<ul class="card loglist">${logs.map(logRow).join('')}</ul>` : '<p class="hint">Nog niets geregistreerd.</p>'}</section>
    ${lead ? '<section class="lgroup" data-lopen></section><section class="lgroup" data-lstats></section>' : ''}`;
  if (lead) fillLeadPanels(el, byId, fn).catch(() => {});
  if (S.lFocus) { const d = $(`details.lcard[data-list="${S.lFocus}"]`, el); S.lFocus = null; if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); } }

  const tickIt = async (cid, iid, value, note) => {
    const l = lists.find(x => x.id === cid), it = (l.items || []).find(x => x.id === iid);
    if (value != null && note == null && it && ((it.max != null && it.max !== '' && value > Number(it.max)) || (it.min != null && it.min !== '' && value < Number(it.min)))) {
      return openDialog('Buiten de norm', `<p style="margin:0"><strong><span data-noi18n>${esc(clLab(it))}</span>: ${decS(value)} °C</strong> (norm ${it.max != null && it.max !== '' ? 'max ' + esc(String(it.max)) : 'min ' + esc(String(it.min))} °C).</p>
        <label class="field">Wat heb je gedaan?<textarea name="note" required maxlength="300" rows="3" placeholder="bv. deur stond open, dichtgedaan; producten gecontroleerd en over naar K2; over 1 uur opnieuw meten"></textarea></label>
        <p class="hint" style="margin:0">De directie en shiftleaders krijgen een melding.</p>
        <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
        async onSubmit(fd) { await tickIt(cid, iid, value, String(fd.get('note') || '').trim()); },
      });
    }
    try {
      await store.tick({ checklist_id: cid, period: periodOf(l.moment, ds), item_id: iid, ...(value != null ? { value } : {}), ...(note ? { note } : {}) });
      const left = itemsOn(l, ds).filter(x => x.id !== iid && !tk(l, x)).length;
      if (!left) toast(/zaal|bediening|opening/i.test(l.name) && l.moment === 'opening' ? 'Zaal staat klaar. Chapeau!' : `${clName(l)} is af. Chapeau!`);
    }
    catch (e) { toast(/duplicate|unique|23505/i.test(errMsg(e) + (e.code || '')) ? 'Iemand anders heeft dit net afgevinkt' : errMsg(e), 'error'); }
    rerender();
  };
  if (!el.dataset.lToggle) { el.dataset.lToggle = '1'; el.addEventListener('toggle', ev => { if (S.view === 'lijsten' && ev.target.matches('details.lcard')) S.lOpen = new Set($$('details.lcard[open]', el).map(d => d.dataset.list)); }, true); }
  el.onclick = async ev => {
    const t = ev.target.closest('[data-tick]'); if (t) { const [c, i] = t.dataset.tick.split('|'); return tickIt(c, i); }
    const ng = ev.target.closest('[data-neg]'); if (ng) { const inp = ng.parentNode.querySelector('input'); inp.value = inp.value.trim().startsWith('-') ? inp.value.trim().slice(1) : '-' + inp.value.trim(); inp.focus(); return; }
    const u = ev.target.closest('[data-untick]'); if (u) { try { await store.untick(u.dataset.untick); } catch (e) { toast(errMsg(e), 'error'); } return rerender(); }
    const d = ev.target.closest('[data-lday]'); if (d) { S.lDate = iso(addDays(parse(ds), Number(d.dataset.lday))); if (S.lDate > today) S.lDate = today; return rerender(); }
    const dp = ev.target.closest('[data-ldep]'); if (dp) { S.lDep = dp.dataset.ldep; return rerender(); }
    const nl = ev.target.closest('[data-newlog]'); if (nl) return logDialog(nl.dataset.newlog);
    const r = ev.target.closest('[data-resolve]'); if (r) return resolveDialog(r.dataset.resolve);
    if (ev.target.closest('[data-gosettings2]')) return go('instellingen');
    const le2 = ev.target.closest('[data-ledit2]'); if (le2) { const l = lists0.find(x => x.id === le2.dataset.ledit2); if (l) listDialog(l); return; }
    if (ev.target.closest('[data-lnew2]')) return listDialog({});
    if (ev.target.closest('[data-lmanage]')) return listsManageDialog();
  };
  el.onsubmit = ev => {
    const f = ev.target.closest('[data-temp]'); if (!f) return;
    ev.preventDefault();
    const v = Number(String(f.v.value).replace(',', '.').trim());
    if (!f.v.value.trim() || Number.isNaN(v) || v < -40 || v > 120) return toast('Vul een geldige temperatuur in, bijvoorbeeld 4 of -18', 'error');
    const [c, i] = f.dataset.temp.split('|'); tickIt(c, i, v);
  };
}
const logText = x => {
  const d = x.data || {};
  const act = d.actie ? `<br><span class="tnote">Actie: ${esc(d.actie)}</span>` : '';
  if (x.kind === 'ontvangst') return `${esc(d.leverancier || '')}${d.product ? ' · ' + esc(d.product) : ''}${d.temp !== '' && d.temp != null ? ` · ${esc(decS(d.temp))} °C` : ''} · ${d.ok === false || d.ok === 'false' ? `<b class="bad">afgekeurd</b>${d.reden ? ': ' + esc(d.reden) : ''}` : x.flagged ? '<b class="bad">te warm</b>' : 'goedgekeurd'}${act}`;
  if (x.kind === 'kern') return `${esc(d.product || '')} · ${esc(decS(d.temp ?? ''))} °C${d.terug !== '' && d.terug != null ? ` · na 5 uur ${esc(decS(d.terug))} °C` : ''}${x.flagged ? ' <b class="bad">buiten de norm</b>' : ''}${act}`;
  return `<b>${esc(MELD[d.soort] || 'Melding')}</b>: ${esc(d.tekst || '')}`;
};
async function fillLeadPanels(el, byId, fn) {
  const since = iso(addDays(new Date(), -30));
  const [open, recent, lists, flagLogs] = await Promise.all([store.logs(iso(addDays(new Date(), -180)), todayIso(), true), store.ticksSince(since), store.checklists(), store.logs(iso(addDays(new Date(), -7)), todayIso())]);
  const op = $('[data-lopen]', el), st = $('[data-lstats]', el); if (!op || !st) return;
  op.innerHTML = open.length ? `<h2>Openstaande meldingen <span class="muted">(${open.length})</span></h2><ul class="card loglist">${open.map(x => `<li class="logrow flag"><strong>${LOGK[x.kind]}</strong> · ${esc(fmtShort(iso(new Date(x.at))))} ${tTime(x.at)} · ${esc(fn(x.employee_id))}<br>${logText(x)} <button type="button" class="btn sm" data-resolve="${x.id}">Afhandelen</button></li>`).join('')}</ul>` : '';
  const lById = Object.fromEntries(lists.map(l => [l.id, l])), wk = iso(addDays(new Date(), -7));
  const flags = [
    ...recent.filter(t => t.flagged && t.at.slice(0, 10) >= wk).map(t => ({ at: t.at, who: t.employee_id, html: `<strong>${ico('therm')}<span data-noi18n>${esc(clLab((lById[t.checklist_id]?.items || []).find(i => i.id === t.item_id)) || 'Temperatuur')}</span></strong>: ${decS(t.value)} °C${t.note ? `<br><span class="tnote">Actie: ${esc(t.note)}</span>` : ' <b class="bad">geen actie ingevuld</b>'}` })),
    ...flagLogs.filter(x => x.flagged && x.kind !== 'melding').map(x => ({ at: x.at, who: x.employee_id, html: `<strong>${LOGK[x.kind]}</strong>: ${logText(x)}` })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  op.insertAdjacentHTML('beforeend', flags.length ? `<h2 style="margin-top:16px">Buiten de norm <span class="muted">(laatste 7 dagen)</span></h2><ul class="card loglist">${flags.map(x => `<li class="logrow flag">${esc(fmtShort(iso(new Date(x.at))))} ${tTime(x.at)} · ${esc(fn(x.who))}<br>${x.html}</li>`).join('')}</ul>` : '');
  const per = {};
  const P = id => (per[id] ||= { n: 0, flag: 0, last: '', miss: 0 });
  recent.forEach(t => { const p = P(t.employee_id); p.n++; if (t.flagged) p.flag++; if (t.at > p.last) p.last = t.at; });
  // wie stond er ingeroosterd op een dag dat een lijst van zijn afdeling niet af was? (gisteren en eerder, max 30 dagen)
  try {
    const yday = iso(addDays(parse(bizToday()), -1));
    const sh = (await store.shifts(since, yday)).filter(x => x.employee_id && x.published);
    const dl = lists.filter(l => l.active !== false && ['opening', 'sluiting', 'dag'].includes(l.moment));
    const tickSet = new Set(recent.map(t => `${t.checklist_id}|${iso(new Date(new Date(t.at).getTime() - 5 * 3600e3))}|${t.item_id}`));
    for (let d = since; d <= yday; d = iso(addDays(parse(d), 1))) {
      if (specialDay(d)?.kind === 'gesloten') continue;
      const onDay = sh.filter(x => x.date === d);
      if (!onDay.length) continue;
      dl.forEach(l => {
        const its = itemsOn(l, d); if (!its.length || its.every(it => tickSet.has(`${l.id}|${d}|${it.id}`))) return;
        new Set(onDay.filter(x => !l.department || x.position === l.department).map(x => x.employee_id)).forEach(id => P(id).miss++);
      });
    }
  } catch (e) { /* overzicht zonder gemiste lijsten */ }
  const rows = Object.entries(per).sort((a, b) => b[1].n - a[1].n);
  st.innerHTML = `<h2>Wie vinkt af <span class="muted">(laatste 30 dagen)</span></h2>${rows.length ? `<div class="table-wrap card"><table class="table"><thead><tr><th>Medewerker</th><th class="num">Vinkjes</th><th class="num">Buiten de norm</th><th class="num" title="Aantal keren dat een lijst van zijn of haar afdeling niet af was op een dag dat diegene ingeroosterd stond">Lijst niet af</th><th class="num hide-sm">Laatst</th></tr></thead><tbody>${rows.map(([id, p]) => `<tr><td>${esc(byId[id]?.name || '?')}</td><td class="num">${p.n}</td><td class="num">${p.flag || '—'}</td><td class="num ${p.miss ? 'bad' : ''}">${p.miss || '—'}</td><td class="num hide-sm">${p.last ? `${esc(fmtShort(iso(new Date(p.last))))} ${tTime(p.last)}` : '—'}</td></tr>`).join('')}</tbody></table></div><p class="hint">"Lijst niet af" telt per dienst: stond je ingeroosterd op een dag dat een lijst van jouw afdeling niet helemaal is afgevinkt, dan telt die mee.</p>` : '<p class="hint">Nog niets afgevinkt.</p>'}
    <p class="hint">Lijsten aanpassen (taken, koelingen, afdeling) doe je bij <button class="linkbtn" data-gosettings2>Instellingen</button>. ${lists.filter(l => l.active !== false).length} actieve lijsten.</p>`;
}
function logDialog(kind) {
  const body = kind === 'ontvangst' ? `
      <label class="field">Leverancier<input name="leverancier" required maxlength="60" placeholder="bv. Sligro"></label>
      <label class="field">Product(en)<input name="product" maxlength="120" placeholder="bv. vis, zuivel"></label>
      <label class="field">Soort product<select name="cat">${Object.entries(ONT).map(([k, [v]]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="field">Temperatuur (°C)<input name="temp" inputmode="text" placeholder="bv. 3 of -18"></label>
      <label class="check"><input type="checkbox" name="tht" checked> Houdbaarheid en verpakking in orde</label>
      <fieldset class="choice"><legend>Oordeel</legend><label class="check"><input type="radio" name="ok" value="true" checked> Goedgekeurd</label><label class="check"><input type="radio" name="ok" value="false"> Afgekeurd</label></fieldset>
      <label class="field">Reden bij afkeuren<input name="reden" maxlength="160"></label>
      <label class="field"><span>Wat heb je gedaan? <span class="muted small">(bij afkeuren of te warm)</span></span><input name="actie" maxlength="200" placeholder="bv. teruggegeven aan de chauffeur, leverancier gebeld"></label>`
    : kind === 'kern' ? `
      <label class="field">Product<input name="product" required maxlength="80" placeholder="bv. kippendij"></label>
      <label class="field">Kerntemperatuur (°C)<input name="temp" required inputmode="decimal" placeholder="bv. 78"></label>
      <label class="field">Na 5 uur terugkoelen (°C, optioneel)<input name="terug" inputmode="decimal" placeholder="bv. 5"></label>
      <label class="field"><span>Wat heb je gedaan? <span class="muted small">(nodig onder 75 °C of boven 7 °C)</span></span><input name="actie" maxlength="200" placeholder="bv. langer doorverhit tot 80 °C"></label>`
    : `<label class="field">Soort<select name="soort">${Object.entries(MELD).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="field">Wat is er aan de hand?<textarea name="tekst" required maxlength="600" rows="4" placeholder="Wat, waar en wanneer. Bij een klacht: tafel en wat de gast zei."></textarea></label>
      <p class="hint" style="margin:0">De directie en shiftleaders krijgen meteen een melding.</p>`;
  openDialog(LOGK[kind], body + `<div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    async onSubmit(fd) {
      const num = k => { const v = String(fd.get(k) || '').replace(',', '.').trim(); if (v === '') return ''; const n = Number(v); if (Number.isNaN(n)) throw new Error('Vul bij temperatuur alleen een getal in'); return n; };
      let data;
      const actie = String(fd.get('actie') || '').trim();
      if (kind === 'ontvangst') {
        const cat = fd.get('cat'), mx = ONT[cat]?.[1], t = num('temp');
        data = { leverancier: fd.get('leverancier').trim(), product: fd.get('product').trim(), cat, temp: t, tht: fd.get('tht') === 'on', ok: fd.get('ok') === 'true' && fd.get('tht') === 'on', reden: fd.get('reden').trim() || (fd.get('tht') !== 'on' ? 'houdbaarheid of verpakking niet in orde' : ''), actie };
        if ((!data.ok || (t !== '' && mx != null && t > mx)) && !actie) throw new Error('Vul in wat je gedaan hebt (afgekeurd of te warm).');
      } else if (kind === 'kern') {
        data = { product: fd.get('product').trim(), temp: num('temp'), terug: num('terug'), actie };
        if (((data.temp !== '' && data.temp < 75) || (data.terug !== '' && data.terug > 7)) && !actie) throw new Error('Vul in wat je gedaan hebt (temperatuur buiten de norm).');
      }
      else data = { soort: fd.get('soort'), tekst: fd.get('tekst').trim() };
      await store.addLog(kind, data);
      toast('Opgeslagen'); rerender();
    },
  });
}
// Openstaande meldingen (gebrek, incident, klacht) in één venster, direct af te handelen
async function meldingenDialog() {
  let open, emps;
  try { [open, emps] = await Promise.all([store.logs(iso(addDays(new Date(), -180)), todayIso(), true), store.employees()]); } catch (x) { return toast(errMsg(x), 'error'); }
  const fn = id => (emps.find(e => e.id === id)?.name || '?').split(' ')[0];
  const dlg = openDialog('Openstaande meldingen', open.length
    ? `<ul class="meldlist">${open.map(x => `<li><div><small class="muted">${esc(fmtShort(iso(new Date(x.at))))} ${tTime(x.at)} · ${esc(fn(x.employee_id))}</small><p>${logText(x)}</p></div><button type="button" class="btn sm primary" data-mres="${x.id}">Afhandelen</button></li>`).join('')}</ul>
       <div class="dlg-foot"><button type="button" class="btn" data-mlists>Naar Lijsten</button><button type="button" class="btn primary" data-close>Sluiten</button></div>`
    : '<p class="hint" style="margin:0">Geen openstaande meldingen.</p><div class="dlg-foot"><button type="button" class="btn primary" data-close>Sluiten</button></div>',
  { onReady: d => d.addEventListener('click', ev => {
    const b = ev.target.closest('[data-mres]'); if (b) { d.close(); return resolveDialog(b.dataset.mres); }
    if (ev.target.closest('[data-mlists]')) { d.close(); openView('lijsten'); }
  }) });
  return dlg;
}
function resolveDialog(id) {
  openDialog('Melding afhandelen', `<label class="field">Wat is er gedaan?<input name="r" maxlength="200" placeholder="bv. Monteur komt dinsdag"></label>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Afgehandeld</button></div>`, {
    async onSubmit(fd) { await store.resolveLog(id, String(fd.get('r') || '').trim() || null); toast('Afgehandeld'); rerender(); },
  });
}
// kaartje op Mijn rooster: wat staat er vandaag voor mij open
async function listsHomeHTML() {
  try {
    const today = bizToday();
    if (!canPlan()) await loadMyDeps(today);
    const lists = myLists(await store.checklists(), '');
    if (!lists.length) return '';
    const ticks = await store.ticks([...new Set(lists.map(l => periodOf(l.moment, today)))]);
    const st = lists.filter(l => ['opening', 'dag', 'sluiting'].includes(l.moment)).map(l => { const its = itemsOn(l, today), n = its.length, d = its.filter(it => ticks.some(t => t.checklist_id === l.id && t.period === today && t.item_id === it.id)).length; return { l, n, d }; });
    const open = st.filter(x => x.d < x.n);
    return `<button type="button" class="card lhome" data-golists="${open[0]?.l.id || ''}"><span><strong>${ico('clip')}Lijsten vandaag</strong><small>${open.length ? open.slice(0, 3).map(x => `<span data-noi18n>${esc(clName(x.l))}</span> ${x.d}/${x.n}`).join(' · ') : 'Alles afgevinkt ✓'}</small></span><span class="chev">›</span></button>`;
  } catch (e) { return ''; }
}
// lijst bewerken (directie)
// Alle lijsten (ook niet actieve) om te kiezen welke je aanpast
async function listsManageDialog() {
  let all; try { all = await store.checklists(); } catch (x) { return toast(errMsg(x), 'error'); }
  const MOM = { opening: 'bij opening', sluiting: 'bij sluiting', dag: 'elke dag', week: 'elke week', maand: 'elke maand' };
  openDialog('Lijsten aanpassen', `<p class="hint" style="margin:0">Kies een lijst om onderdelen toe te voegen, te wijzigen of weg te halen. Wat al is afgevinkt blijft bewaard.</p>
    <div class="lsetlist">${all.map(l => `<button type="button" class="lsetrow ${l.active === false ? 'off' : ''}" data-lpick="${l.id}"><span><strong data-noi18n>${esc(l.name)}</strong><small>${esc(l.department || 'Iedereen')} · ${esc(MOM[l.moment] || '')} · ${(l.items || []).length} onderdelen${l.active === false ? ' · niet actief' : ''}</small></span><span class="chev">›</span></button>`).join('')}</div>
    <div class="dlg-foot"><button type="button" class="btn" data-lpicknew>+ Nieuwe lijst</button><button type="button" class="btn primary" data-close>Sluiten</button></div>`,
  { onReady: dlg => {
    dlg.addEventListener('click', ev => {
      const b = ev.target.closest('[data-lpick]'); if (b) { const l = all.find(x => x.id === b.dataset.lpick); dlg.close(); if (l) listDialog(l); return; }
      if (ev.target.closest('[data-lpicknew]')) { dlg.close(); listDialog({}); }
    });
  } });
}
// checklist-teksten: Engels als die is ingevuld en de app in het Engels staat, anders Nederlands
function clName(l) { return (LANG === 'en' && l?.name_en) || l?.name || ''; }
function clLab(it) { return (LANG === 'en' && it?.label_en) || it?.label || ''; }
function listDialog(l = {}) {
  const isNew = !l.id, all = l.items || [], items = all.filter(it => !it.removed);
  const lines = items.map(it => l.kind === 'temp' ? `${it.label} | ${it.max ?? ''}` : it.label).join('\n');
  const linesEn = items.some(it => it.label_en) ? items.map(it => it.label_en || '').join('\n') : '';
  openDialog(isNew ? 'Nieuwe lijst' : 'Lijst bewerken', `
    <label class="field">Naam<input name="name" required maxlength="80" value="${esc(l.name || '')}" placeholder="bv. Opening bediening"></label>
    <div class="row keep">
      <label class="field">Voor wie<select name="department"><option value="">Iedereen</option>${CFG.posities.map(p => `<option ${l.department === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <label class="field">Wanneer<select name="moment">${Object.entries({ opening: 'Bij opening', sluiting: 'Bij sluiting', dag: 'Elke dag', week: 'Elke week', maand: 'Elke maand' }).map(([k, v]) => `<option value="${k}" ${(l.moment || 'opening') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    </div>
    <label class="field">Soort<select name="kind"><option value="check" ${l.kind !== 'temp' ? 'selected' : ''}>Afvinken</option><option value="temp" ${l.kind === 'temp' ? 'selected' : ''}>Temperaturen meten</option></select></label>
    <label class="field">Onderdelen (één per regel)<textarea name="items" rows="10" required placeholder="Afvinken: één taak per regel.\nTemperaturen: naam | max, bv.\nK1 Koelcel | 7\nV1 Vriezer | -18">${esc(lines)}</textarea></label>
    <p class="hint" style="margin:0">Bij temperaturen: zet na een | de hoogst toegestane temperatuur. Daarboven krijgen directie en shiftleaders een melding.</p>
    <details class="lenblock" ${l.name_en || linesEn ? 'open' : ''}><summary>English (optional)</summary>
      <p class="hint" style="margin:0">Voor collega's die de app in het Engels gebruiken. Zet de onderdelen in dezelfde volgorde als hierboven, één per regel. Laat je een regel leeg, dan zien ze het Nederlands.</p>
      <label class="field">Name in English<input name="name_en" maxlength="80" value="${esc(l.name_en || '')}" placeholder="e.g. Opening – floor"></label>
      <label class="field">Items in English<textarea name="items_en" rows="8" placeholder="One per line, same order as above">
${esc(linesEn)}</textarea></label>
    </details>
    <label class="check"><input type="checkbox" name="active" ${l.active !== false ? 'checked' : ''}> Actief (uitzetten in plaats van verwijderen: de geschiedenis blijft bewaard)</label>
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    async onSubmit(fd, action) {
      const kind = fd.get('kind');
      const today = bizToday();
      const rows = String(fd.get('items')).split('\n').map(x => x.trim()).filter(Boolean).slice(0, 80).map(x => {
        const [lab, mx] = kind === 'temp' ? x.split('|').map(y => y.trim()) : [x];
        const label = lab.slice(0, 120), m = String(mx ?? '').replace(',', '.').replace('−', '-');
        if (kind === 'temp' && m !== '' && Number.isNaN(Number(m))) throw new Error(`Bij "${label}" staat na de | geen getal`);
        return { label, max: kind === 'temp' && m !== '' ? Number(m) : null };
      });
      if (!rows.length) throw new Error('Zet minstens één onderdeel in de lijst');
      // Engelse regels alleen op volgorde koppelen als ze zijn aangepast; anders houdt elk onderdeel zijn eigen Engelse tekst
      const enRaw = String(fd.get('items_en') || '').replace(/\r/g, ''), enTouched = enRaw.trim() !== linesEn.trim();
      const enRows = enRaw.split('\n').map(x => (kind === 'temp' ? x.split('|')[0] : x).trim().slice(0, 120));
      while (enRows.length && !enRows[enRows.length - 1]) enRows.pop();
      if (enTouched && enRows.length > rows.length) throw new Error('Er staan meer Engelse regels dan onderdelen. Zet ze in dezelfde volgorde, één per regel.');
      // 1) zelfde tekst = zelfde onderdeel; 2) een verbeterde tekst op dezelfde plek houdt zijn id (vinkjes blijven kloppen)
      const free = [...items], used = new Set();
      const take = it => { used.add(it.id); free.splice(free.indexOf(it), 1); return it; };
      const matched = rows.map(r => { const m = free.find(it => it.label.toLowerCase() === r.label.toLowerCase()); return m ? take(m) : null; });
      const parsed = rows.map((r, i) => {
        let it = matched[i];
        if (!it) { const pos = items[i]; it = pos && !used.has(pos.id) && free.includes(pos) ? take(pos) : null; }
        const base = it ? { ...it, label: r.label } : { id: 'i' + uid().replace(/-/g, '').slice(0, 10), label: r.label, from: today };
        if (kind === 'temp') { base.max = r.max; } else { delete base.max; delete base.min; }
        if (!enTouched && (!it || it.label !== r.label)) delete base.label_en;   // nieuw of andere Nederlandse tekst: dan liever Nederlands dan een oude vertaling
        return base;
      });
      if (enTouched) {
        const sameShape = parsed.slice(0, items.length).every((x, i) => x.id === items[i].id);   // alleen onderaan toevoegen/weghalen of tekst verbeteren
        if (!sameShape && items.length) throw new Error('Je hebt Nederlandse onderdelen toegevoegd, weggehaald of verschoven én het Engels aangepast. Sla eerst de Nederlandse wijziging op en pas daarna het Engels aan, dan komt elke vertaling bij het juiste onderdeel.');
        parsed.forEach((x, i) => { if (enRows[i]) x.label_en = enRows[i]; else delete x.label_en; });
      }
      // weggehaalde onderdelen blijven bewaard voor de geschiedenis (tot vandaag zichtbaar)
      const gone = [...free.map(it => ({ ...it, removed: today })), ...all.filter(it => it.removed)];
      await store.saveChecklist({ ...(l.id ? { id: l.id } : { sort: 999 }), name: fd.get('name').trim(), name_en: String(fd.get('name_en') || '').trim().slice(0, 80) || null, department: fd.get('department'), moment: fd.get('moment'), kind, items: [...parsed, ...gone], active: fd.get('active') === 'on' });
      toast('Lijst opgeslagen'); rerender();
    },
  });
}

/* ================= Instellingen (directie) ================= */
async function viewSettings(el) {
  const st = await store.settings();
  applySettings(st);
  const pos = [...CFG.posities];
  const PR = Object.assign({ fixEmps: [], fixTimes: [], pos: [], from: '17:00', to: '18:00', end: '23:00', no: [], barPos: '', barDays: [] }, st.plan_rules || {});
  const remps = (await store.employees().catch(() => [])).filter(e => e.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const fixRow = t => `<div class="fixrow"><label class="field">Begint om<input type="time" name="fstart" value="${esc(t || '')}" required></label><button type="button" class="btn ghost sm" data-fixdel aria-label="Verwijderen">×</button></div>`;
  const tpl = CFG.diensten.map(d => ({ ...d }));
  const T = Object.assign({ avondVan: '20:00', avondTot: '24:00', nachtVan: '00:00', nachtTot: '06:00' }, CFG.toeslagen);
  const pf = (k, l, d) => `<label class="field">${l}<input type="number" name="${k}" min="0" max="300" step="0.5" value="${st[k] ?? d}"></label>`;
  const tf = (k, l) => `<label class="field">${l}<input type="time" name="${k}" value="${esc(T[k] === '24:00' ? '23:59' : T[k])}" required></label>`;
  const rangeRow = r => `<div class="spdrange" data-from="${r.from}" data-to="${r.to}" data-label="${esc(r.label)}"><span><strong>${ico('lock')}${esc(runLabel(r))}</strong> · ${esc(r.label)} <span class="muted">(${r.n} dagen)</span></span><button type="button" class="btn ghost sm" data-spddel aria-label="Periode verwijderen">✕</button></div>`;
  const spAll = (CFG.specialDays || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const spRuns = closedRuns(spAll).filter(r => r.n > 1);
  const spSingles = spAll.filter(d => !(d.kind === 'gesloten' && spRuns.some(r => d.date >= r.from && d.date <= r.to && d.label === r.label)));
  const dayRow = d => `<div class="spdrow"><label class="field">Datum<input type="date" name="date" value="${esc(d.date || '')}" required></label><label class="field">Omschrijving<input name="label" value="${esc(d.label || '')}" maxlength="40" placeholder="bv. Kerstavond" required></label><label class="field">Soort<select name="kind"><option value="gesloten" ${d.kind !== 'feestdag' ? 'selected' : ''}>Gesloten</option><option value="feestdag" ${d.kind === 'feestdag' ? 'selected' : ''}>Feestdag (toeslag)</option></select></label><button type="button" class="btn ghost sm" data-spddel aria-label="Verwijderen">✕</button></div>`;
  const tplRow = (d, i) => `<div class="tplrow" data-i="${i}"><label class="field">Naam<input name="label" value="${esc(d.label || '')}" required maxlength="30"></label><label class="field">Van<input type="time" name="start" value="${esc(d.start || '')}" required></label><label class="field">Tot<input type="time" name="end" value="${esc(d.end || '')}" required></label><input type="hidden" name="pauze" value="${Number(d.pauze) || 0}"><button type="button" class="btn ghost sm" data-tpldel="${i}" aria-label="Verwijderen">✕</button></div>`;
  el.innerHTML = `
    <div class="page-head"><div><h1>Instellingen</h1><p>Pas de app aan aan hoe jullie werken. Wijzigingen gelden meteen voor iedereen.</p></div></div>
    <div class="settings">
      <details class="card pad setsec" data-k="off"><summary><h2>Offertes en facturen</h2></summary>
        <p class="hint">De vaste regels (menu's, arrangementen) met hun prijs. Ze staan als knop klaar bij het maken van een offerte of factuur.</p>
        <div><button type="button" class="btn" data-offpresets>Vaste regels beheren</button></div>
      </details>
      <details class="card pad setsec" data-k="rules"><summary><h2>Planningsregels zaal</h2></summary>
        <p class="hint">Vaste afspraken voor het inplannen. Wijkt een dienst af, dan staat er een waarschuwing bij in de planning. Inplannen kan dan nog wel.</p>
        <form class="rulesform" data-rulesform>
          <div><strong>Vaste bezetting</strong><p class="hint">Deze medewerkers beginnen op een van de vaste tijden hieronder. Ze wisselen de tijden onderling af: per dag begint er hoogstens één op elke tijd.</p>
            <div class="days names" data-noi18n>${remps.map(e => `<label><input type="checkbox" name="rfix" value="${e.id}" ${PR.fixEmps.includes(e.id) ? 'checked' : ''}>${esc(e.name.split(' ')[0])}</label>`).join('')}</div>
            <div class="fixlist" data-fixlist>${PR.fixTimes.map(fixRow).join('')}</div>
            <button type="button" class="btn sm" data-fixadd>+ Begintijd</button></div>
          <div><strong>Parttimers</strong><p class="hint">Iedereen in deze functies die niet bij de vaste bezetting hoort.</p>
            <div class="days names">${pos.map(x => `<label><input type="checkbox" name="rpos" value="${esc(x)}" ${PR.pos.includes(x) ? 'checked' : ''}>${esc(x)}</label>`).join('')}</div>
            <div class="row three keep" style="margin-top:10px"><label class="field">Begint niet vóór<input type="time" name="from" value="${esc(PR.from)}" required></label><label class="field">Begint niet na<input type="time" name="to" value="${esc(PR.to)}" required></label><label class="field">Uiterlijk klaar om<input type="time" name="end" value="${esc(PR.end)}" required></label></div></div>
          <div><strong>Niet in deze functies inplannen</strong><p class="hint">Tik aan wie je niet meer in de functies hierboven inplant. In een andere functie, zoals Afwas, kan nog wel.</p>
            <div class="days names" data-noi18n>${remps.map(e => `<label><input type="checkbox" name="rno" value="${e.id}" ${PR.no.includes(e.id) ? 'checked' : ''}>${esc(e.name.split(' ')[0])}</label>`).join('')}</div></div>
          <div><strong>Aparte bar</strong><p class="hint">Op welke dagen staat er iemand apart achter de bar? Op die dagen hoogstens één persoon.</p>
            <label class="field" style="max-width:240px">Functie<select name="barPos"><option value="">Geen regel</option>${pos.map(x => `<option value="${esc(x)}" ${PR.barPos === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
            <div class="days" style="margin-top:10px">${DAG.map((d, i) => `<label><input type="checkbox" name="rbar" value="${i}" ${PR.barDays.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
          <div class="actions"><button class="btn primary">Opslaan</button></div>
        </form>
      </details>
      <details class="card pad setsec" data-k="1"><summary><h2>Functies</h2></summary>
        <p class="hint">De functies waarvoor je inplant, zoals Bediening, Keuken of Afwas. Per functie stel je de rechten in; bij Team kun je per persoon een uitzondering maken. Bestaande diensten en medewerkers houden hun functie als je er een weghaalt.</p>
        <div class="posrows">${pos.map((p, i) => { const r = (CFG.posRights || {})[p] || {}; return `<div class="posrow"><span class="pn"><strong>${esc(p)}</strong><small>${LEVEL[levelOf(r)]}${levelOf(r) === 'medewerker' && (r.lists || []).length ? ' · ook lijsten van ' + esc(r.lists.join(', ')) : ''}</small></span>
          <button type="button" class="btn sm" data-posrights="${i}">${ico('lock')}Rechten</button><button type="button" class="linkbtn small danger" data-posdel="${i}" aria-label="${esc(p)} verwijderen">Verwijderen</button></div>`; }).join('') || '<span class="muted small">Nog geen functies.</span>'}</div>
        <form class="addrow" data-posadd><input class="input" name="pos" placeholder="Nieuwe functie, bv. Afwas" maxlength="30" required><button class="btn">Toevoegen</button></form>
      </details>

      <details class="card pad setsec" data-k="2"><summary><h2>Lijsten</h2></summary>
        <p class="hint">Opening- en sluitlijsten, temperaturen en schoonmaak. Medewerkers zien de lijsten van hun eigen functie; elk vinkje bewaart naam en tijd.</p>
        <div class="lsetlist">${(await store.checklists()).map(l => `<button type="button" class="lsetrow ${l.active === false ? 'off' : ''}" data-ledit="${l.id}"><span><strong data-noi18n>${esc(l.name)}</strong><small>${esc(l.department || 'Iedereen')} · ${esc({ opening: 'bij opening', sluiting: 'bij sluiting', dag: 'elke dag', week: 'elke week', maand: 'elke maand' }[l.moment])} · ${(l.items || []).length} onderdelen${l.active === false ? ' · niet actief' : ''}</small></span><span class="chev">›</span></button>`).join('')}</div>
        <div class="actions" style="margin-top:10px"><button type="button" class="btn" data-lnew>+ Nieuwe lijst</button></div>
      </details>

      <details class="card pad setsec" data-k="3"><summary><h2>Snelkeuze-diensten</h2></summary>
        <p class="hint">Deze diensten staan als knoppen in het inplanvenster, zodat je met één tik de tijden invult. De eerste is de standaard bij een nieuwe dienst.</p>
        <form data-tplform><div class="tpllist">${tpl.map(tplRow).join('')}</div>
          <div class="actions" style="margin-top:10px"><button type="button" class="btn" data-tpladd>+ Dienst toevoegen</button><button class="btn primary">Opslaan</button></div></form>
      </details>

      <details class="card pad setsec" data-k="4"><summary><h2>Bezetting per dag</h2></summary>
        <p class="hint">Hoeveel mensen je per functie nodig hebt. De planning laat per dag zien of je genoeg mensen hebt ingepland, bijvoorbeeld <span class="covp short">Bediening 2/4</span>. Leeg of 0 betekent: geen norm.</p>
        <form data-staffform>
          <div class="staffwrap"><table class="stafftable">
            <colgroup><col class="c-pos">${DAG.map(() => '<col>').join('')}<col class="c-ratio"></colgroup>
            <thead><tr><th></th>${DAG.map(dn => `<th>${dn}</th>`).join('')}<th class="ratio" title="Optioneel: 1 medewerker per zoveel gasten">1 per<br>gasten</th></tr></thead>
            <tbody>${pos.map(p => `<tr><th>${esc(p)}</th>${DAG.map((dn, wd) => `<td><input type="number" min="0" max="50" inputmode="numeric" aria-label="${esc(p)} ${dn}" data-staff="${wd}" data-pos="${esc(p)}" value="${(st.staffing || {})[wd]?.[p] || ''}"></td>`).join('')}<td class="ratio"><input type="number" min="0" max="500" inputmode="numeric" aria-label="${esc(p)}: 1 per zoveel gasten" data-ratio="${esc(p)}" value="${(st.guest_ratios || {})[p] || ''}" placeholder="–"></td></tr>`).join('')}</tbody>
          </table></div>
          <h3 class="staffsub">Lunch <small>(optioneel)</small></h3>
          <p class="hint">Hoeveel mensen er tijdens de lunch moeten staan. Laat leeg als je geen aparte lunchbezetting wilt. Vul je bij een dag iets in, dan telt de planning die dag lunch en avond apart, bijvoorbeeld <span class="covp short">Bediening lunch 1/2</span> <span class="covp ok">Bediening avond 6/6</span>.</p>
          <div class="attimes">${[['lunch', 'Lunch telt om', 10, 16], ['avond', 'Avond telt om', 16, 23]].map(([k, l, a, b]) => { const cur = staffAt(st)[k], opts = []; for (let h = a; h <= b; h++) ['00', '30'].forEach(m => opts.push(`${String(h).padStart(2, '0')}:${m}`)); if (!opts.includes(cur)) opts.push(cur); return `<label>${l}<select class="attime" data-at="${k}">${opts.sort().map(t => `<option ${t === cur ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`; }).join('')}</div>
          <div class="staffwrap"><table class="stafftable">
            <colgroup><col class="c-pos">${DAG.map(() => '<col>').join('')}<col class="c-ratio"></colgroup>
            <thead><tr><th></th>${DAG.map(dn => `<th>${dn}</th>`).join('')}<th></th></tr></thead>
            <tbody>${pos.map(p => `<tr><th>${esc(p)}</th>${DAG.map((dn, wd) => `<td><input type="number" min="0" max="50" inputmode="numeric" aria-label="Lunch ${esc(p)} ${dn}" data-lstaff="${wd}" data-pos="${esc(p)}" value="${((st.staffing || {}).lunch || {})[wd]?.[p] || ''}"></td>`).join('')}<td></td></tr>`).join('')}</tbody>
          </table></div>
          <p class="hint" style="margin-top:8px"><strong>Optioneel, de laatste kolom:</strong> vul je bijvoorbeeld 20 in bij Bediening, dan kun je in de planning per dag het aantal gasten of reserveringen invullen. De app rekent dan uit hoeveel mensen je nodig hebt: 80 gasten is 4 bediening. De norm per weekdag blijft het minimum.</p>
          <div class="actions"><button type="button" class="btn" data-ratiosuggest title="Vult alleen lege vakjes in de kolom 1 per gasten">Voorstel invullen</button><button class="btn primary">Opslaan</button></div>
          <p class="hint">Voorstel: Bediening 1 per 16, Keuken 1 per 30, Bar 1 per 60, Afwas 1 per 70 gasten. Een startpunt; pas het aan naar wat bij jullie werkt.</p>
        </form>
      </details>

      <details class="card pad setsec" data-k="5"><summary><h2>Gesloten dagen en extra feestdagen</h2></summary>
        <p class="hint">Gesloten dagen zie je in de planning en het rooster van iedereen, met de melding "Gesloten". Een dienst op zo'n dag krijgt een waarschuwing. Extra feestdagen tellen mee voor de feestdagtoeslag, net als de wettelijke feestdagen.</p>
        <form data-periodform class="periodform">
          <h3 class="small-h">Een dag of periode gesloten</h3>
          <div class="pfrow"><label class="field">Van<input type="date" name="pfrom" required onchange="if(!this.form.pto.value||this.form.pto.value<this.value)this.form.pto.value=this.value"></label><label class="field">Tot en met<input type="date" name="pto" required></label><label class="field">Omschrijving<input name="plabel" maxlength="40" placeholder="bv. Zomervakantie" required></label></div>
          <div class="actions" style="margin-top:8px"><button type="button" class="btn" data-pday>Alleen die dag</button><button type="button" class="btn" data-pweek>Die hele week</button><button type="button" class="btn" data-pmonth>Die hele maand</button><button class="btn primary">Gesloten zetten</button></div>
        </form>
        <h3 class="small-h" style="margin-top:16px">Gesloten en feestdagen</h3>
        <form data-dayform><div class="daylist2">${spRuns.map(rangeRow).join('')}${spSingles.map(dayRow).join('')}</div>
          <div class="actions" style="margin-top:10px"><button type="button" class="btn" data-dayadd>+ Dag toevoegen</button><button class="btn primary">Opslaan</button></div></form>
      </details>

      <details class="card pad setsec" data-k="6"><summary><h2>Doelen voor personeelskosten</h2></summary>
        <p class="hint">De planning en het Overzicht kleuren groen (op doel), geel (net erover) of rood. Leeg laten = geen doel.</p>
        <form data-goalform>
          <div class="row keep">
            <label class="field">Personeelskosten, % van omzet<input type="number" name="goal_labor_pct" min="0" max="100" step="0.5" value="${st.goal_labor_pct ?? ''}" placeholder="bv. 30"></label>
            <label class="field">Productiviteit, omzet per uur (€)<input type="number" name="goal_productivity" min="0" step="1" value="${st.goal_productivity ?? ''}" placeholder="bv. 60"></label>
          </div>
          <label class="field">Personeelskosten per uur (€)<input type="number" name="goal_cost_hour" min="0" step="0.5" value="${st.goal_cost_hour ?? ''}" placeholder="bv. 22"></label>
          <div class="actions"><button class="btn primary">Opslaan</button></div>
        </form>
      </details>

      <details class="card pad setsec" data-k="7"><summary><h2>Toeslagen en loonkosten</h2></summary>
        <p class="hint">Voor de urenexport en de loonkosten in de planning. Valt een uur onder meerdere toeslagen, dan telt de hoogste. Vraag de juiste percentages aan je salarisadministratie.</p>
        <form data-loonform>
          <div class="row keep">${tf('avondVan', 'Avond vanaf')}${tf('avondTot', 'Avond tot')}</div>
          <div class="row keep">${tf('nachtVan', 'Nacht vanaf')}${tf('nachtTot', 'Nacht tot')}</div>
          <div class="row keep">${pf('pct_avond', 'Avondtoeslag %', 0)}${pf('pct_nacht', 'Nachttoeslag %', 0)}</div>
          <div class="row keep">${pf('pct_zondag', 'Zondagtoeslag %', 0)}${pf('pct_feestdag', 'Feestdagtoeslag %', 0)}</div>
          <div class="row keep">${pf('pct_vakantiegeld', 'Vakantiegeld %', 8)}${pf('pct_werkgever', 'Werkgeverslasten % (indicatie)', 25)}</div>
          <div class="actions"><button class="btn primary">Opslaan</button></div>
        </form>
      </details>

      <details class="card pad setsec" data-k="8"><summary><h2>Publiceren, ruilen en klokken</h2></summary>
        <label class="check"><input type="checkbox" data-set="mail_on_publish" ${st.mail_on_publish !== false ? 'checked' : ''}> Medewerkers krijgen hun weekrooster per mail als je publiceert</label>
        <form class="sickset" data-sickform><strong>Ziekmelden: wie bellen ze?</strong><p class="hint">Dit nummer staat als belknop in het venster "Ik ben ziek".</p>
          <div class="row keep"><label class="field">Naam<input name="sick_contact" maxlength="40" value="${esc(st.sick_contact || '')}" placeholder="bv. Mark"></label><label class="field">Telefoon<input name="sick_phone" type="tel" maxlength="20" value="${esc(st.sick_phone || '')}" placeholder="06 12345678"></label></div>
          <div class="actions"><button class="btn primary">Opslaan</button></div></form>
        <label class="check"><input type="checkbox" data-set="swap_needs_approval" ${st.swap_needs_approval !== false ? 'checked' : ''}> Ruilen moet door een shiftleader of de directie worden goedgekeurd</label>
        <div class="setline"><div><strong>Werklocatie, wifi en klokregels</strong><p class="hint">${st.lat != null ? `Locatie ingesteld, straal ${st.radius_m || 150} m` : 'Nog geen locatie'} · ${(st.wifi_ips || []).length} wifi-netwerk${(st.wifi_ips || []).length === 1 ? '' : 'en'} · planning ${st.plan_leading !== false ? 'is leidend' : 'is niet leidend'}</p></div><button type="button" class="btn" data-clockset>Aanpassen</button></div>
      </details>
    </div>`;

  S.setOpen ||= new Set(['1']);
  $$('details.setsec', el).forEach(d => { d.open = S.setOpen.has(d.dataset.k); d.addEventListener('toggle', () => { d.open ? S.setOpen.add(d.dataset.k) : S.setOpen.delete(d.dataset.k); }); });
  const savePos = async list => {
    const rights = { ...(CFG.posRights || {}) }, gone = Object.keys(rights).filter(k => !list.includes(k));
    gone.forEach(k => delete rights[k]);
    try { await store.saveSettings(gone.length ? { positions: list, position_rights: rights } : { positions: list }); } catch (x) { return toast(errMsg(x), 'error'); }
    applySettings(await store.settings()); toast('Functies opgeslagen'); rerender();
  };
  const readTpl = () => $$('.tplrow', el).map(r => ({ label: $('[name=label]', r).value.trim(), start: $('[name=start]', r).value, end: $('[name=end]', r).value, pauze: Number($('[name=pauze]', r).value) || 0 }));
  el.onclick = async ev => {
    const prb = ev.target.closest('[data-posrights]');
    if (prb) {
      const p = pos[Number(prb.dataset.posrights)], all = { ...(CFG.posRights || {}) }, r = all[p] || {};
      return openDialog(`Rechten: ${p}`, `
        <fieldset class="choice"><legend>Toegang</legend>
          <label class="check"><input type="radio" name="level" value="medewerker" ${levelOf(r) === 'medewerker' ? 'checked' : ''}> <span><strong>Medewerker</strong><br><span class="hint">Eigen rooster, ruilen, verlof, de lijsten van de eigen afdeling.</span></span></label>
          <label class="check"><input type="radio" name="level" value="shiftleader" ${levelOf(r) === 'shiftleader' ? 'checked' : ''}> <span><strong>Shiftleader</strong><br><span class="hint">Rooster maken en publiceren, alle lijsten nalopen, noodcontacten, herinneringen over de lijsten. Geen lonen, uren of instellingen.</span></span></label>
          <label class="check"><input type="radio" name="level" value="directie" ${levelOf(r) === 'directie' ? 'checked' : ''}> <span><strong>Directie</strong><br><span class="hint">Alles, ook lonen, team, uren & export en instellingen.</span></span></label>
        </fieldset>
        <fieldset class="choice" data-lvllists><legend>Ziet en vinkt ook lijsten af van</legend><div class="chkgrid">${pos.filter(x => x !== p).map(x => `<label class="check"><input type="checkbox" name="lists" value="${esc(x)}" ${(r.lists || []).includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('') || '<span class="muted small">Geen andere functies.</span>'}</div>
          <p class="hint" style="margin:4px 0 0">De lijsten van ${esc(p)} zelf en van de functie waarin iemand die dag is ingeroosterd, ziet iedereen altijd.</p></fieldset>
        <p class="hint">Geldt voor iedereen met deze functie, behalve bij een uitzondering bij Team.</p>
        <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
        onReady(d) { const f = () => { $('[data-lvllists]', d).hidden = ($('[name=level]:checked', d)?.value || 'medewerker') !== 'medewerker'; }; $$('[name=level]', d).forEach(x => x.addEventListener('change', f)); f(); },
        async onSubmit(fd) {
          all[p] = { level: fd.get('level') || 'medewerker', lists: fd.get('level') === 'medewerker' ? fd.getAll('lists') : [] };
          Object.keys(all).forEach(k => { if (!pos.includes(k)) delete all[k]; });
          await store.saveSettings({ position_rights: all }); applySettings(await store.settings()); toast(`Rechten voor ${p} opgeslagen`); rerender();
        },
      });
    }
    const pd = ev.target.closest('[data-posdel]');
    if (pd) { const p = pos[Number(pd.dataset.posdel)]; if (await ask(`Functie "${p}" verwijderen uit de lijst?`, 'Verwijderen')) await savePos(pos.filter((_, i) => i !== Number(pd.dataset.posdel))); return; }
    if (ev.target.closest('[data-tpladd]')) {
      const list = $('.tpllist', el); const i = $$('.tplrow', el).length;
      list.insertAdjacentHTML('beforeend', tplRow({ label: '', start: '17:00', end: '23:00', pauze: 30 }, i));
      $$('.tplrow', el)[i].querySelector('[name=label]').focus(); return;
    }
    const td = ev.target.closest('[data-tpldel]'); if (td) { td.closest('.tplrow').remove(); return; }
    if (ev.target.closest('[data-dayadd]')) { $('.daylist2', el).insertAdjacentHTML('beforeend', dayRow({ date: '', label: '', kind: 'gesloten' })); $$('.spdrow', el).pop().querySelector('[name=date]').focus(); return; }
    const sd = ev.target.closest('[data-spddel]'); if (sd) { const row = sd.closest('.spdrow, .spdrange'); row.parentNode.removeChild(row); return; }
    if (ev.target.closest('[data-pday]')) { const f = $('[data-periodform]', el); f.pfrom.value ||= todayIso(); f.pto.value = f.pfrom.value; if (!f.plabel.value) f.plabel.focus(); return; }
    if (ev.target.closest('[data-pmonth]')) { const f = $('[data-periodform]', el), v = parse(f.pfrom.value || todayIso()), m0 = new Date(v.getFullYear(), v.getMonth(), 1); f.pfrom.value = iso(m0); f.pto.value = iso(new Date(v.getFullYear(), v.getMonth() + 1, 0)); if (!f.plabel.value) f.plabel.focus(); return; }
    if (ev.target.closest('[data-pweek]')) {
      const f = $('[data-periodform]', el), v = f.pfrom.value || todayIso(), mon = mondayOf(parse(v));
      f.pfrom.value = iso(mon); f.pto.value = iso(addDays(mon, 6)); if (!f.plabel.value) f.plabel.focus(); return;
    }
    if (ev.target.closest('[data-clockset]')) return settingsDialog(st);
    const le = ev.target.closest('[data-ledit]'); if (le) { const l = (await store.checklists()).find(x => x.id === le.dataset.ledit); if (l) listDialog(l); return; }
    if (ev.target.closest('[data-lnew]')) return listDialog({});
  };
  el.onchange = async ev => {
    const k = ev.target.dataset.set; if (!k) return;
    await store.saveSettings({ [k]: ev.target.checked }); toast('Opgeslagen');
  };
  $('[data-posadd]', el).onsubmit = async ev => {
    ev.preventDefault(); const v = ev.target.pos.value.trim(); if (!v) return;
    if (pos.some(p => p.toLowerCase() === v.toLowerCase())) return toast('Deze functie bestaat al', 'error');
    await savePos([...pos, v]);
  };
  $('[data-tplform]', el).onsubmit = async ev => {
    ev.preventDefault();
    const list = readTpl();
    if (list.some(d => !d.label || !d.start || !d.end)) return toast('Vul bij elke dienst een naam, begin- en eindtijd in', 'error');
    if (list.some(d => d.start === d.end)) return toast('Begin- en eindtijd mogen niet gelijk zijn', 'error');
    await store.saveSettings({ shift_templates: list }); applySettings(await store.settings()); toast('Snelkeuze-diensten opgeslagen'); rerender();
  };
  const rf = $('[data-rulesform]', el);
  rf.onclick = ev => {
    if (ev.target.closest('[data-fixadd]')) $('[data-fixlist]', rf).insertAdjacentHTML('beforeend', fixRow(''));
    const d = ev.target.closest('[data-fixdel]'); if (d) d.closest('.fixrow').remove();
  };
  rf.onsubmit = async ev => {
    ev.preventDefault(); const fd = new FormData(rf);
    const fixTimes = [...new Set(fd.getAll('fstart').filter(Boolean))].sort();
    if (fd.get('from') > fd.get('to')) return toast('"Begint niet vóór" moet eerder zijn dan "Begint niet na"', 'error');
    await store.saveSettings({ plan_rules: { fixEmps: fd.getAll('rfix'), fixTimes, pos: fd.getAll('rpos'), from: fd.get('from'), to: fd.get('to'), end: fd.get('end'), no: fd.getAll('rno'), barPos: fd.get('barPos') || '', barDays: fd.getAll('rbar').map(Number) } });
    applySettings(await store.settings()); toast('Planningsregels opgeslagen');
  };
  $('[data-sickform]', el).onsubmit = async ev => {
    ev.preventDefault(); const fd = new FormData(ev.target);
    await store.saveSettings({ sick_contact: String(fd.get('sick_contact') || '').trim() || null, sick_phone: String(fd.get('sick_phone') || '').trim() || null });
    applySettings(await store.settings()); toast('Opgeslagen');
  };
  $('[data-goalform]', el).onsubmit = async ev => {
    ev.preventDefault(); const fd = new FormData(ev.target);
    const n = k => { const v = String(fd.get(k) || '').trim().replace(',', '.'); return v === '' ? null : Math.max(0, Number(v) || 0); };
    await store.saveSettings({ goal_labor_pct: n('goal_labor_pct'), goal_productivity: n('goal_productivity'), goal_cost_hour: n('goal_cost_hour') }); toast('Doelen opgeslagen'); rerender();
  };
  $('[data-ratiosuggest]', el).onclick = () => {
    const SUG = { bediening: 16, keuken: 30, bar: 60, afwas: 70 }; let n = 0;
    $$('[data-ratio]', el).forEach(i => { const v = SUG[i.dataset.ratio.toLowerCase()]; if (v && !i.value) { i.value = v; n++; } });
    toast(n ? 'Voorstel ingevuld. Controleer het en druk op Opslaan.' : 'Alle vakjes waren al ingevuld');
  };
  $('[data-staffform]', el).onsubmit = async ev => {
    ev.preventDefault();
    const staffing = {}, ratios = {};
    $$('[data-staff]', el).forEach(i => { const n = Math.max(0, Math.round(Number(i.value)) || 0); if (n) (staffing[i.dataset.staff] ||= {})[i.dataset.pos] = n; });
    const lunch = {};
    $$('[data-lstaff]', el).forEach(i => { const n = Math.max(0, Math.round(Number(i.value)) || 0); if (n) (lunch[i.dataset.lstaff] ||= {})[i.dataset.pos] = n; });
    if (Object.keys(lunch).length) staffing.lunch = lunch;
    const at = {}; $$('[data-at]', el).forEach(i => { if (/^\d\d:\d\d$/.test(i.value)) at[i.dataset.at] = i.value; });
    if (at.lunch && at.avond && mins(at.lunch) >= mins(at.avond)) return toast('Het tijdstip voor de lunch moet vóór dat van de avond liggen');
    if (at.lunch || at.avond) staffing.at = { ...staffAt({}), ...at };
    $$('[data-ratio]', el).forEach(i => { const n = Math.max(0, Math.round(Number(i.value)) || 0); if (n) ratios[i.dataset.ratio] = n; });
    await store.saveSettings({ staffing, guest_ratios: ratios }); toast('Bezetting opgeslagen'); rerender();
  };
  $('[data-periodform]', el).onsubmit = async ev => {
    ev.preventDefault();
    const f = ev.target, from = f.pfrom.value, to = f.pto.value, label = f.plabel.value.trim();
    if (!from || !to || !label) return toast('Vul van, tot en met en een omschrijving in', 'error');
    if (to < from) return toast('"Tot en met" ligt vóór "Van"', 'error');
    const n = Math.round((parse(to) - parse(from)) / 864e5) + 1;
    if (n > 366) return toast('Kies een periode van maximaal een jaar', 'error');
    const add = [...Array(n)].map((_, i) => ({ date: iso(addDays(parse(from), i)), label, kind: 'gesloten' }));
    const feest = (CFG.specialDays || []).filter(d => d.kind === 'feestdag' && d.date >= from && d.date <= to);
    if (feest.length && !await ask(`In deze periode staan ${feest.length} extra feestdag${feest.length === 1 ? '' : 'en'} (${feest.map(d => d.label).join(', ')}). Die worden dan gesloten dagen en tellen niet meer mee voor de toeslag. Doorgaan?`, 'Doorgaan')) return;
    const keep = (CFG.specialDays || []).filter(d => d.date < from || d.date > to);
    await store.saveSettings({ special_days: [...keep, ...add].sort((a, b) => a.date.localeCompare(b.date)) });
    applySettings(await store.settings());
    const busy = (await store.shifts(from, to)).filter(x => x.employee_id).length;
    toast(busy ? `Gesloten gezet. Let op: er staan nog ${busy} dienst${busy === 1 ? '' : 'en'} in deze periode` : `${n === 1 ? 'Dag' : n + ' dagen'} gesloten gezet`, busy ? 'error' : undefined);
    rerender();
  };
  $('[data-dayform]', el).onsubmit = async ev => {
    ev.preventDefault();
    const list = $$('.spdrow', el).map(r => ({ date: $('[name=date]', r).value, label: $('[name=label]', r).value.trim(), kind: $('[name=kind]', r).value }));
    $$('.spdrange', el).forEach(r => { for (let d = parse(r.dataset.from); iso(d) <= r.dataset.to; d = addDays(d, 1)) list.push({ date: iso(d), label: r.dataset.label, kind: 'gesloten' }); });
    if (list.some(d => !d.date || !d.label)) return toast('Vul bij elke dag een datum en omschrijving in', 'error');
    if (new Set(list.map(d => d.date)).size !== list.length) return toast('Elke datum mag maar één keer voorkomen', 'error');
    await store.saveSettings({ special_days: list.sort((a, b) => a.date.localeCompare(b.date)) }); applySettings(await store.settings()); toast('Dagen opgeslagen'); rerender();
  };
  $('[data-loonform]', el).onsubmit = async ev => {
    ev.preventDefault(); const fd = new FormData(ev.target);
    const t = k => { const v = fd.get(k); return v === '23:59' ? '24:00' : v; };
    const o = { toeslag_windows: { avondVan: t('avondVan'), avondTot: t('avondTot'), nachtVan: t('nachtVan'), nachtTot: t('nachtTot') } };
    ['pct_avond', 'pct_nacht', 'pct_zondag', 'pct_feestdag', 'pct_vakantiegeld', 'pct_werkgever'].forEach(k => (o[k] = Number(fd.get(k)) || 0));
    await store.saveSettings(o); applySettings(await store.settings()); toast('Toeslagen opgeslagen'); rerender();
  };
}

/* ================= Dagrapport (shiftleader → directie) ================= */
async function dayReportDialog(date) {
  let r = null;
  try { r = (await store.dayReports(date, date)).find(x => x.employee_id === S.me.id) || null; } catch (x) { return toast(/day_reports|schema cache|does not exist/i.test(x.message || '') ? 'Het dagrapport werkt na database-update 44.' : errMsg(x), 'error'); }
  openDialog(`Dagrapport · ${fmtLong(date)}`, `
    <p class="hint" style="margin-top:0">Voor de directie: hoe ging jouw dienst? Alleen de directie en de shiftleaders lezen dit.</p>
    <fieldset class="choice"><legend>Hoe druk was het?</legend><div class="busyrow">${BUSY.map(b => `<label class="busyopt"><input type="radio" name="busy" value="${b}" ${r?.busy === b ? 'checked' : ''}><span>${b[0].toUpperCase() + b.slice(1)}</span></label>`).join('')}</div></fieldset>
    <label class="field">Hoe ging het?<textarea name="notes" rows="4" maxlength="4000" placeholder="Bijzonderheden, sfeer, gasten, wat ging goed of mis">${esc(r?.notes || '')}</textarea></label>
    <label class="field">Uitverkocht of bijna op<input name="sold_out" maxlength="1000" value="${esc(r?.sold_out || '')}" placeholder="Bijv. tarte tatin, Chablis"></label>
    <label class="field">Team<textarea name="team" rows="2" maxlength="2000" placeholder="Complimenten, wie viel op, wat kan beter">${esc(r?.team || '')}</textarea></label>
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">${r ? 'Bijwerken' : 'Versturen'}</button></div>`, {
    async onSubmit(fd) {
      await store.saveDayReport({ date, busy: fd.get('busy') || null, notes: fd.get('notes'), sold_out: fd.get('sold_out'), team: fd.get('team') });
      toast(r ? 'Dagrapport bijgewerkt' : 'Merci! Dagrapport verstuurd naar de directie'); rerender();
    },
  });
}
async function dayReportView(date) {
  const soft = (pr, fb) => pr.catch(() => fb);
  const [reps, emps, logs, di, rev, ents, wkShifts, privs, st] = await Promise.all([soft(store.dayReports(date, date), []), store.employees(), soft(store.logs(date, date), []), soft(store.dayInfo(date, date), []),
    soft(store.revenue(date, date), []), soft(store.entries(date, iso(addDays(parse(date), 1))), []), soft(store.shifts(iso(mondayOf(parse(date))), iso(addDays(mondayOf(parse(date)), 6))), []), isMgr() ? soft(store.privates(), []) : [], store.settings()]);
  if (!reps.length) return dayReportDialog(date);
  const shifts = wkShifts.filter(x => x.date === date), wkDays = new Set(wkShifts.filter(x => x.employee_id).map(x => x.date)).size;
  const busyRank = { rustig: 1, normaal: 2, druk: 3, 'heel druk': 4 }, busiest = reps.map(x => x.busy).filter(Boolean).sort((a, b) => busyRank[b] - busyRank[a])[0];
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const dayEnts = ents.filter(x => iso(new Date(new Date(x.clock_in).getTime() - 5 * 3600e3)) === date);   // werkdag loopt tot 05:00
  const stillIn = dayEnts.some(x => !x.clock_out);
  const worked = stillIn ? [] : dayEnts.filter(x => x.clock_out && x.status !== 'rejected').map(x => entryAsShift(x, matchShift(x, shifts), st));
  const rv = rev[0] || {}, omzet = Number(rv.actual ?? rv.forecast) || 0;
  const P = kpiOf(worked.length ? worked : shifts.filter(x => x.employee_id), Object.fromEntries(privs.map(p => [p.employee_id, p])), st, omzet, privs.length && wkDays && shifts.some(x => x.employee_id) ? 7 / wkDays : 0);
  const meld = logs.filter(x => x.kind === 'melding');
  const kp = (v, l) => v === '—' || v === '0 u' ? '' : `<div class="mk"><b>${v}</b><span>${l}</span></div>`;
  const sec = (t, v) => v ? `<h3 class="reph">${t}</h3><p class="reptxt">${esc(v)}</p>` : '';
  const mineR = reps.find(x => x.employee_id === S.me.id), canEdit = isMgr() || date >= iso(addDays(parse(bizToday()), -1));
  openDialog(`Dagrapport · ${fmtLong(date)}`, `
    <p class="hint" style="margin-top:0">${reps.length} ${reps.length === 1 ? 'rapport' : 'rapporten'}${busiest ? ` · <strong>${esc(busiest)}</strong>` : ''}</p>
    <div class="minikpis static">${kp(di[0]?.guests ?? '—', 'gasten')}${isMgr() ? kp(omzet ? euro0(omzet) : '—', rv.actual != null ? 'omzet' : 'omzet (verwacht)') + kp(P.pct != null ? pct1(P.pct) : '—', 'kosten') : ''}${kp(Math.round(P.hours) + ' u', worked.length ? 'gewerkt' : 'gepland')}</div>
    ${reps.map(r => `<section class="repblock"><h3 class="repwho">${esc((byId[r.employee_id]?.name || '?').split(' ')[0])}<small>${esc(byId[r.employee_id]?.position || '')}${r.busy ? ' · ' + esc(r.busy) : ''} · ${tTime(r.updated_at || r.created_at)}</small></h3>
      ${sec('Hoe ging het?', r.notes)}${sec('Uitverkocht of bijna op', r.sold_out)}${sec('Team', r.team)}</section>`).join('')}
    ${meld.length ? `<h3 class="reph">Meldingen van die dag</h3><ul class="replist">${meld.map(x => `<li>${tTime(x.at)} · ${esc((x.data?.tekst || x.data?.soort || 'Melding').slice(0, 200))}${x.resolved_at ? ' <span class="pill ok">opgelost</span>' : ''}</li>`).join('')}</ul>` : ''}
    <div class="dlg-foot"><button type="button" class="btn" data-dreps>Alle rapporten</button>${canEdit ? `<button type="button" class="btn" data-drepedit>${mineR ? 'Mijn rapport aanpassen' : 'Zelf invullen'}</button>` : ''}</div>`, {
    onReady(dlg) {
      dlg.addEventListener('click', ev => {
        if (ev.target.closest('[data-drepedit]')) { dlg.close(); dayReportDialog(date); }
        if (ev.target.closest('[data-dreps]')) { dlg.close(); dayReportsList(); }
      });
    },
  });
}
async function dayReportsList() {
  const [reps, emps] = await Promise.all([store.dayReports(iso(addDays(new Date(), -60)), todayIso()).catch(() => []), store.employees()]);
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const days = [...new Set(reps.map(r => r.date))];
  openDialog('Dagrapporten', days.length ? `<div class="hlist">${days.map(d => { const rs = reps.filter(r => r.date === d); return `<button type="button" class="hrow" data-drep="${d}"><span class="ht"><strong>${esc(fmtLong(d))}</strong><small>${esc(rs.map(r => (byId[r.employee_id]?.name || '').split(' ')[0]).join(', '))}${rs[0].notes ? ' · ' + esc(rs[0].notes) : ''}</small></span><span class="chev" aria-hidden="true">›</span></button>`; }).join('')}</div>`
    : '<p class="hint">Nog geen dagrapporten. Wie werkt, vult het in na de dienst via het startscherm.</p>', {
    onReady(dlg) { dlg.addEventListener('click', ev => { const b = ev.target.closest('[data-drep]'); if (b) { dlg.close(); dayReportView(b.dataset.drep); } }); },
  });
}

/* ================= My schedule ================= */
// shiftleader: taak bovenaan het startscherm als er gewerkte tijden op goedkeuring wachten
async function leadTaskHTML() {
  if (!canPlan() || isMgr()) return '';
  const to = todayIso(), from = iso(addDays(new Date(), -90));
  const [ents, emps] = await Promise.all([store.leadEntries(from, to), store.employees()]);
  const mgr = new Set(emps.filter(e => e.role === 'manager').map(e => e.id));
  const open = ents.filter(x => x.clock_out && x.employee_id !== S.me.id && !mgr.has(x.employee_id) && (x.status === 'pending' || x.corr_status === 'requested'));
  if (!open.length) return '';
  const oldest = open.map(x => x.clock_in).sort()[0], weeks = new Set(open.map(x => iso(mondayOf(new Date(x.clock_in))))).size;
  const corr = open.filter(x => x.corr_status === 'requested').length, ot = open.filter(x => x.overtime_status === 'requested').length;
  const extra = [corr ? `${corr} doorgegeven ${corr === 1 ? 'tijd' : 'tijden'}` : '', ot ? `${ot}× overuren` : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="card lhome taskcard" data-golead="${iso(mondayOf(new Date(oldest)))}"><span><strong>${ico('clock')}${open.length === 1 ? '1 werktijd wacht op goedkeuring' : `${open.length} werktijden wachten op goedkeuring`}</strong><small>${extra ? extra + ' · ' : ''}${weeks > 1 ? `in ${weeks} weken, de oudste eerst · ` : ''}Tik om te controleren en goed te keuren</small></span><span class="chev">›</span></button>`;
}
// Beschikbaarheid in het kort: volgende week en de week erna, met de uiterste datum
async function availHomeHTML() {
  try {
      const base = mondayOf(new Date()), isMon = new Date().getDay() === 1;
    const w1 = addDays(base, 7), w2 = addDays(base, 14), target = isMon ? w1 : w2, dl = addDays(target, -7);
    const avs = (await store.availability(iso(w1), iso(addDays(w2, 6))).catch(() => [])).filter(a => a.employee_id === S.me.id);
    const SH = { hele_dag: 'hele dag', ochtend: '11–20', middag: '13–22', avond: '16–sluit', niet: 'niet' };
    const wkRow = (mon, label) => {
      const days = [...Array(7)].map((_, i) => { const ds = iso(addDays(mon, i)); return { ds, d: addDays(mon, i), a: avs.find(a => a.date === ds) }; });
      const n = days.filter(x => x.a).length, isT = iso(mon) === iso(target);
      const st = n === 7 ? '<span class="pill ok">✓ doorgegeven</span>'
        : isT ? `<span class="pill warn">${n ? `${n} van 7 · ` : ''}uiterlijk ${esc(fmt(dl, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>`
        : n ? `<span class="pill">${n} van 7</span>` : '<span class="pill">nog leeg</span>';
      return `<button type="button" class="avwk" data-goto="beschikbaar" data-avweek="${iso(mon)}" aria-label="Beschikbaarheid ${label} doorgeven">
        <span class="avwk-h"><span><strong>${label}</strong><small>wk ${weekNr(mon)} · ${fmt(mon, { day: 'numeric', month: 'short' })} – ${fmt(addDays(mon, 6), { day: 'numeric', month: 'short' })}</small></span>${st}</span>
        <span class="avdays">${days.map((x, i) => `<span class="avd av-${x.a ? x.a.kind : 'leeg'}"><small>${DAG[i]}</small><b>${x.d.getDate()}</b><i>${x.a ? (x.a.kind === 'tijden' && x.a.from_time ? `${hm(x.a.from_time)}<br>${hm(x.a.to_time)}` : SH[x.a.kind] || '') : '?'}</i></span>`).join('')}</span></button>`;
    };
    return `<section class="card hcard avhome"><div class="hhead"><h2>Mijn beschikbaarheid</h2><button type="button" class="linkbtn" data-goto="beschikbaar" data-avweek="${iso(target)}">Doorgeven ›</button></div>
      ${wkRow(w1, 'Volgende week')}${wkRow(w2, 'Week erna')}
      <p class="hint avlegend"><span class="lg"><span class="avd-dot ok"></span>beschikbaar</span><span class="lg"><span class="avd-dot bad"></span>niet</span><span class="lg"><span class="avd-dot"></span>nog niet doorgegeven</span></p></section>`;
  } catch (x) { return ''; }
}

// mode 'klok' = het scherm Klokken van de medewerker (klok, lijsten van vandaag, wie werkt er, dagrapport)
async function viewMine(el, mode) {
  const start = mondayOf(new Date());
  const klok = mode === 'klok';
  const sel = klok ? null : S.mineWeek || null;
  const lean = !canPlan() && !sel && !klok;   // medewerker: Mijn is alleen het rooster // null = komende weken, anders maandag van gekozen week
  S.homeMode ||= 'week'; S.homeWeek ||= start; S.homeMonth ||= todayIso().slice(0, 7);
  const hm0 = parse(S.homeMonth + '-01'), hmFrom = mondayOf(hm0), hmTo = addDays(mondayOf(new Date(hm0.getFullYear(), hm0.getMonth() + 1, 0)), 6);
  const want = sel ? [sel, addDays(sel, 6)] : S.homeMode === 'maand' ? [hmFrom, hmTo] : [S.homeWeek, addDays(S.homeWeek, 6)];
  const fromD = new Date(Math.min(addDays(start, -1), want[0]));   // -1: een nachtdienst van gisteren kan nog lopen
  const toD = new Date(Math.max(addDays(start, 41), want[1]));
  const from = iso(fromD), to = iso(toD);
  const [all, reqs, emps, swaps] = await Promise.all([store.shifts(from, to), store.requests(), store.employees(), store.swaps()]);
  const tdy = todayIso();
  const sickNow = reqs.find(r => r.employee_id === S.me.id && r.type === 'ziek' && r.status !== 'rejected' && r.start_date <= tdy && !r.recovered_at && (r.end_date >= tdy || r.open_end));
  const swapOf = id => swaps.find(w => w.shift_id === id && w.from_employee === S.me.id && ['open', 'accepted'].includes(w.status));
  const nameOf = Object.fromEntries(emps.map(e => [e.id, e.name.split(' ')[0]]));
  const withWho = s => { const o = all.filter(x => x.date === s.date && x.employee_id !== S.me.id && x.published).map(x => nameOf[x.employee_id]).filter(Boolean); return [...new Set(o)]; };
  const mine = all.filter(s => s.employee_id === S.me.id && s.published);
  const myLeaves = reqs.filter(r => r.employee_id === S.me.id && r.status === 'approved' && overlaps(r.start_date, r.end_date, from, to));
  const today = todayIso();
  const nowHM = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
  const next = mine.find(s => s.date > today || (s.date === today && hm(s.end_time) > nowHM) || (s.date === today && mins(s.end_time) <= mins(s.start_time)));
  const nowMs = Date.now();
  const byStartM = [...mine].sort((a, b) => shiftWindow(a)[0] - shiftWindow(b)[0]);
  const todayShift = byStartM.find(s => { const w = shiftWindow(s); return w[0] <= nowMs && w[1] > nowMs; })   // loopt nu
    || byStartM.find(s => s.date === today && shiftWindow(s)[0] > nowMs)                                        // komt nog vandaag
    || [...byStartM].reverse().find(s => (s.date === today || s.date === bizToday()) && shiftWindow(s)[1] <= nowMs && nowMs - shiftWindow(s)[1] < 5 * 3600e3)   // net afgelopen (ook nachtdienst)
    || byStartM.find(s => s.date === today);
  const nextAfter = byStartM.find(s => s !== todayShift && shiftWindow(s)[0] > nowMs);
  const bdM = bizToday();
  let gSub = '';
  if (!sel) {
    try {
      const hrM = new Date().getHours();
      S.myBirth ??= (await store.myProfile().catch(() => null))?.birth_date || '';
      // aantal diensten: één keer per dag ophalen (niet bij elke weergave)
      if (!S.msCache || S.msCache.day !== todayIso()) {
        const ents = (await store.entries(iso(addDays(new Date(), -730)), todayIso()).catch(() => [])).filter(x => x.employee_id === S.me.id && x.clock_out);
        S.msCache = { day: todayIso(), n: ents.length, last: ents.map(x => x.clock_out).sort().pop() };
      }
      const ents = { length: S.msCache.n }, lastE = S.msCache.last;
      if (S.myBirth && S.myBirth.slice(5) === todayIso().slice(5)) gSub = `Joyeux anniversaire! Fijne verjaardag, ${esc(S.me.name.split(' ')[0])}.`;
      else if (ents.length && ents.length % 25 === 0 && lastE && Date.now() - new Date(lastE) < 36 * 3600e3) gSub = `Je ${ents.length}e dienst bij ${esc(CFG.bedrijf || 'ons')} zit erop. Merci!`;
      else if (canPlan() && (hrM >= 14 || hrM < 2)) { const g = (await store.dayInfo(bdM, bdM).catch(() => []))[0]?.guests; if (g) gSub = `${hrM >= 17 || hrM < 5 ? 'Vanavond' : 'Vandaag'} ${g} gasten verwacht`; }
    } catch (x) { /* niet belangrijk */ }
  }
  const leadTask = sel ? '' : await leadTaskHTML().catch(() => '');
  const repMine = !sel && (mine.some(s => s.date === bdM) || isMgr()) ? await store.dayReports(bdM, bdM).then(l => ({ r: l.find(x => x.employee_id === S.me.id) || null })).catch(() => null) : null;
  const repCard = repMine ? `<section class="homesec"><div class="hs-head"><h2>Dagrapport</h2></div><button type="button" class="card lhome" data-drepnew="${bdM}"><span><strong>${ico('file')}${repMine.r ? 'Dagrapport ingevuld ✓' : 'Hoe ging de dienst?'}</strong><small>${repMine.r ? 'Tik om aan te passen' : 'Vul na de dienst het dagrapport in voor de directie'}</small></span><span class="chev">›</span></button></section>` : '';
  const sickHide = sickNow && !(await store.openEntries().catch(() => [])).some(e => e.employee_id === S.me.id);   // ziek gemeld: geen inklokknop (wel uitklokken als je nog ingeklokt staat)
  const clockOff = lean;   // medewerker: de klok staat onder Klokken
  // tijdens je dienst (vanaf een half uur ervoor) of zolang je ingeklokt staat: één regel die naar Klokken wijst
  let klokStrip = '';
  if (lean && !sickNow) {
    const inNow = (await store.openEntries().catch(() => [])).some(e => e.employee_id === S.me.id);
    const w = todayShift ? shiftWindow(todayShift) : null, soon = w && nowMs >= w[0] - 30 * 60e3 && nowMs < w[1];
    if (inNow) klokStrip = `<button type="button" class="klokstrip on" data-goto="klokken"><span class="ks-dot"></span><span class="ks-t">Je bent ingeklokt</span><span class="ks-go">Naar Klokken ›</span></button>`;
    else if (soon) klokStrip = `<button type="button" class="klokstrip" data-goto="klokken"><span class="ks-dot"></span><span class="ks-t">${nowMs < w[0] ? 'Je dienst begint om' : 'Je dienst is begonnen om'} ${hm(todayShift.start_time)}</span><span class="ks-go">Inklokken ›</span></button>`;
  }
  const nextHTML = !lean || !next ? '' : `<div class="nextcard tapable" data-sdet="${next.id}" role="button" tabindex="0"><small>Volgende dienst</small><strong>${esc(fmtLong(next.date).replace(/^./, c => c.toUpperCase()))}</strong><span class="nc-time">${hm(next.start_time)} – ${hm(next.end_time)}<em>${fmtH(shiftHours(next))}</em></span>${next.position || withWho(next).length ? `<span class="nc-sub">${esc(next.position || '')}${next.position && withWho(next).length ? ' · ' : ''}${withWho(next).length ? `met ${esc(withWho(next).slice(0, 3).join(', '))}${withWho(next).length > 3 ? ' e.a.' : ''}` : ''}</span>` : ''}</div>`;
  const [clockHTML, boardH, rulesH, boardNew] = await Promise.all([sel || sickHide || clockOff ? '' : clockHero(todayShift, { mates: todayShift ? withWho(todayShift) : [], next: nextAfter }), boardHTML('rest').catch(() => ''), sel ? '' : rulesBannerHTML(), sel ? '' : boardHTML('unread').catch(() => '')]);
  const srow = (x, withDate) => `<li class="srow k-${shiftKind(x)} tapable" data-sdet="${x.id}" role="button" tabindex="0" aria-label="Dienst ${esc(fmtLong(x.date))} ${hm(x.start_time)}–${hm(x.end_time)} bekijken">${withDate ? `<span class="sdate ${x.date === today ? 'istoday' : ''}"><small>${x.date === today ? 'vandaag' : DAG[dayIdx(parse(x.date))]}</small><b>${parse(x.date).getDate()}</b></span>` : ''}<span class="sbar"></span><span class="sinfo"><strong>${esc(shiftKindLabel(x))}${x.position ? ` <span class="muted">· ${esc(x.position)}</span>` : ''}</strong><small>${hm(x.start_time)} – ${hm(x.end_time)}${withWho(x).length ? ` · met ${esc(withWho(x).slice(0, 3).join(', '))}${withWho(x).length > 3 ? ' e.a.' : ''}` : ''}</small></span><span class="shrs">${fmtH(shiftHours(x))}${withDate && shiftWindow(x)[0] > new Date() ? (swapOf(x.id) ? '<small class="swp">ruil loopt</small>' : `<button type="button" class="linkbtn swl" data-swap="${x.id}">Ruilen</button>`) : ''}</span></li>`;
  const upcoming = mine.filter(s => s.date >= today).slice(0, 4);   // vandaag telt mee, ook als de dienst al voorbij is
  const todayHTML = sel ? '' : `<section class="homesec" hidden><div class="hs-head"><h2>Vandaag</h2><span class="muted small">${esc(fmtShort(today))}</span></div>${todayShift ? `<ul class="srows card">${srow(todayShift, false)}</ul>` : '<p class="hint hs-empty">Geen dienst vandaag.</p>'}</section>`;
  let workedHTML = '';
  if (sel) {
    const [ents0, stM, prevM] = await Promise.all([store.entries(iso(sel), iso(addDays(sel, 6))), store.settings(), store.shifts(iso(addDays(sel, -1)), iso(addDays(sel, -1))).catch(() => [])]);
    const ents = ents0.filter(x => x.employee_id === S.me.id && x.clock_out);
    if (ents.length) {
      const P = x => paidOf(x, matchShift(x, [...prevM.filter(s => s.employee_id === S.me.id), ...mine]), stM).hours;
      const tot = ents.filter(x => x.status !== 'rejected').reduce((t, x) => t + P(x), 0), ok = ents.filter(x => x.status === 'approved').reduce((t, x) => t + P(x), 0);
      workedHTML = `<div class="card pad worked"><div><small>Telt mee deze week</small><b>${fmtH(tot)}</b></div><div><small>Goedgekeurd</small><b>${fmtH(ok)}</b></div><div><small>Registraties</small><b>${ents.length}</b></div></div>`;
    }
  }

  const weekBlock = (mon, showOff, compact, title) => {
    const wFrom = iso(mon), wTo = iso(addDays(mon, 6));
    const ws = mine.filter(s => s.date >= wFrom && s.date <= wTo);
    const wl = myLeaves.filter(r => overlaps(r.start_date, r.end_date, wFrom, wTo));
    const wRuns = closedRuns(CFG.specialDays, wFrom, wTo), closedN = wRuns.reduce((t, r) => t + r.n, 0), weekClosed = closedN === 7;
    if (!showOff && !ws.length && !wl.length && !closedN) return '';
    const h = ws.reduce((t, s) => t + shiftHours(s), 0);
    const items = [];
    if (weekClosed) items.push(`<li class="off closed weekclosed"><div class="d"><span>${ico('lock')}</span></div><div class="t"><strong>Hele week gesloten</strong><small>${esc([...new Set(wRuns.map(r => r.label))].join(', '))}</small></div><div class="h"></div></li>`);
    for (let i = 0; i < 7; i++) {
      const ds = iso(addDays(mon, i));
      const d = parse(ds);
      const dayHead = `<div class="d"><span>${DAG[i]}</span><b>${d.getDate()}</b></div>`;
      const fd = feestdag(ds);
      ws.filter(s => s.date === ds).forEach(s => items.push(`<li class="${ds === today ? 'today' : ''} tapable" data-sdet="${s.id}" role="button" tabindex="0">${dayHead}<div class="t"><strong>${hm(s.start_time)} – ${hm(s.end_time)}</strong><small>${esc(s.position || '')}${s.note ? ` · ${esc(s.note)}` : ''}${fd ? ` · ${esc(fd)}` : ''}</small>${withWho(s).length ? `<small class="with">Met ${esc(withWho(s).join(', '))}</small>` : ''}${shiftWindow(s)[0] > new Date() ? (swapOf(s.id) ? `<small class="swapst">${ico('swap')}${SWAPST[swapOf(s.id).status].toLowerCase()}</small>` : `<button class="linkbtn small swapbtn" data-swap="${s.id}">${ico('swap')}Ruilen of overdragen</button>`) : ''}</div><div class="h">${fmtH(shiftHours(s))}</div></li>`));
      if (ws.some(s => s.date === ds)) continue;
      const cl = specialDay(ds);
      if (cl?.kind === 'gesloten') { if (!weekClosed) items.push(`<li class="off closed ${ds === today ? 'today' : ''}">${dayHead}<div class="t"><strong>Gesloten</strong><small>${esc(cl.label)}</small></div><div class="h"><span class="pill">${ico('lock')}</span></div></li>`); continue; }
      const lv = wl.find(r => r.start_date <= ds && r.end_date >= ds);
      if (lv) items.push(`<li class="off ${ds === today ? 'today' : ''}">${dayHead}<div class="t"><strong>${esc(REQ[lv.type])}${esc(lvTimes(lv))}</strong></div><div class="h"><span class="pill ok">vrij</span></div></li>`);
      else if (showOff) items.push(`<li class="off free ${ds === today ? 'today' : ''}">${dayHead}<div class="t"><strong>Vrij</strong>${fd ? `<small>${esc(fd)}</small>` : ''}</div><div class="h"></div></li>`);
    }
    if (compact) return `<section class="weekblock">${title ? `<div class="wk-title"><h2>${title}</h2><span class="muted">${fmt(mon, { day: 'numeric', month: 'short' })} – ${fmt(addDays(mon, 6), { day: 'numeric', month: 'short' })}</span></div>` : ''}<div class="weekblock-head"><span>${ws.length} dienst${ws.length === 1 ? '' : 'en'}</span><span><strong style="color:var(--text)">${fmtH(h)}</strong></span></div><div class="card"><ul class="daylist">${items.join('')}</ul></div></section>`;
    return `<section class="weekblock"><div class="weekblock-head"><h3>Week ${weekNr(mon)} <span class="muted" style="font-family:var(--font);font-weight:400;font-size:13px">· ${fmt(mon, { day: 'numeric', month: 'short' })} – ${fmt(addDays(mon, 6), { day: 'numeric', month: 'short' })}</span></h3><span>${ws.length} dienst${ws.length === 1 ? '' : 'en'} · ${fmtH(h)}</span></div><div class="card"><ul class="daylist">${items.join('')}</ul></div></section>`;
  };

  // Rooster op het startscherm: week of maand, met pijltjes en vegen
  const curWeek = iso(S.homeWeek) === iso(start), curMonth = S.homeMonth === todayIso().slice(0, 7);
  const monthHTML = () => {
    const y = hm0.getFullYear(), m = hm0.getMonth(), days = new Date(y, m + 1, 0).getDate();
    const mf = S.homeMonth + '-01', mt = S.homeMonth + '-' + pad(days);
    const ms = mine.filter(x => x.date >= mf && x.date <= mt), tot = ms.reduce((t, x) => t + shiftHours(x), 0);
    const cells = [];
    for (let d = new Date(hmFrom); d <= hmTo; d = addDays(d, 1)) {
      const ds = iso(d), inM = ds.slice(0, 7) === S.homeMonth, sh = mine.filter(x => x.date === ds);
      const lv = myLeaves.find(r => !lvPart(r) && r.start_date <= ds && r.end_date >= ds), cl = specialDay(ds)?.kind === 'gesloten';
      cells.push(`<button type="button" class="mc ${inM ? '' : 'out'} ${ds === today ? 'today' : ''} ${sh.length ? 'has k-' + shiftKind(sh[0]) : ''} ${lv ? 'leave' : ''} ${cl ? 'closed' : ''}" data-mday="${ds}" aria-label="${esc(fmtLong(ds))}${sh.length ? ': ' + sh.map(x => hm(x.start_time) + '–' + hm(x.end_time)).join(', ') : ''}">
        <b>${d.getDate()}</b>${sh.length ? `<small>${hm(sh[0].start_time)}</small><small>${hm(sh[0].end_time)}</small>` : lv ? '<small>vrij</small>' : cl ? '<small>dicht</small>' : ''}</button>`);
    }
    return `<div class="weekblock-head"><span>${ms.length} dienst${ms.length === 1 ? '' : 'en'}</span><span><strong style="color:var(--text)">${fmtH(tot)}</strong></span></div>
      <div class="card mcal"><div class="mcal-h">${DAG.map(d => `<span>${d}</span>`).join('')}</div><div class="mcal-g">${cells.join('')}</div></div>
      <p class="hint" style="text-align:center;margin:6px 0 0">Tik op een dag voor de week.</p>`;
  };
  const navTitle = S.homeMode === 'maand'
    ? `<strong>${esc(fmt(hm0, { month: 'long', year: 'numeric' }))}</strong><span>${curMonth ? 'deze maand' : '&nbsp;'}</span>`
    : `<strong>${curWeek ? 'Deze week' : iso(S.homeWeek) === iso(addDays(start, 7)) ? 'Volgende week' : 'Week ' + weekNr(S.homeWeek)}</strong><span>${fmt(S.homeWeek, { day: 'numeric', month: 'short' })} – ${fmt(addDays(S.homeWeek, 6), { day: 'numeric', month: 'short' })} · wk ${weekNr(S.homeWeek)}</span>`;
  const weekEmpty = () => { const f = iso(S.homeWeek), t = iso(addDays(S.homeWeek, 6)); return !mine.some(x => x.date >= f && x.date <= t) && !myLeaves.some(r => overlaps(r.start_date, r.end_date, f, t)) && !closedRuns(CFG.specialDays, f, t).length && f > today; };
  const todayTeam = all.filter(x => x.date === today && x.employee_id && x.published).sort((a, b) => shiftWindow(a)[0] - shiftWindow(b)[0]);
  const teamHTML = sel || !todayTeam.length ? '' : `<section class="card hcard teamtoday"><div class="hhead"><h2>Vandaag aan het werk</h2><span class="muted small">${new Set(todayTeam.map(x => x.employee_id)).size} ${new Set(todayTeam.map(x => x.employee_id)).size === 1 ? 'persoon' : 'mensen'}</span></div>
    <ul class="rlist">${(todayTeam.length > 4 && !S.teamAll ? todayTeam.slice(0, 4) : todayTeam).map(x => `<li class="rrow"><span class="rdot" style="background:${esc(emps.find(e => e.id === x.employee_id)?.color || COLORS[0])}"></span><span class="rwho"><strong>${x.employee_id === S.me.id ? 'Jij' : esc(nameOf[x.employee_id] || '?')}</strong><small>${esc(x.position || '')}</small></span><span class="rtime">${hm(x.start_time)} – ${hm(x.end_time)}</span>${shiftWindow(x)[0] <= new Date() && shiftWindow(x)[1] > new Date() ? '<span class="rstat in">nu</span>' : shiftWindow(x)[1] <= new Date() ? '<span class="rstat done">klaar</span>' : ''}</li>`).join('')}</ul>${todayTeam.length > 4 ? `<button type="button" class="linkbtn teammore" data-teamall>${S.teamAll ? 'Minder tonen' : `Alle ${todayTeam.length} diensten bekijken`}</button>` : ''}</section>`;
  let statsHTML = '';
  if (!sel) {
    try {
      const LS = await leaveSummary(reqs);
      const wf = iso(start), wt = iso(addDays(start, 6)), wk = mine.filter(x => x.date >= wf && x.date <= wt), wkH = wk.reduce((tt, x) => tt + shiftHours(x), 0);
      const dTo = LS.nextOff ? Math.max(0, Math.round((parse(LS.nextOff.start_date) - parse(today)) / 864e5)) : null;
      const fmtU = h => (Math.round(h * 10) / 10).toLocaleString(numLoc());
      statsHTML = `<div class="hstats">
        <button type="button" class="card hstat" data-hnav="0"><small>Deze week</small><b>${fmtU(wkH)}<em>uur</em></b><span>${wk.length} ${wk.length === 1 ? 'dienst' : 'diensten'}</span></button>
        <button type="button" class="card hstat" data-goto="aanvragen"><small>Verlof</small>${LS.show ? `<b>${fmtU(LS.avail)}<em>uur</em></b><span>nog over</span>` : '<b class="txt">Vrij vragen</b><span>tik om aan te vragen</span>'}</button>
        <button type="button" class="card hstat" data-goto="aanvragen">${dTo == null ? '<small>Vrij</small><b class="txt">Niets gepland</b><span>plan je vakantie</span>' : dTo === 0 ? '<small>Vrij</small><b class="txt">Nu vrij</b><span>geniet ervan!</span>' : `<small>Vrij over</small><b>${dTo}<em>${dTo === 1 ? 'dag' : 'dagen'}</em></b><span>vanaf ${esc(fmt(parse(LS.nextOff.start_date), { day: 'numeric', month: 'short' }))}</span>`}</button>
      </div>`;
    } catch (x) { statsHTML = ''; }
  }
  // Beschikbaarheid: volgende week en de week erna, met de deadline (uiterlijk maandag voor de week erna)
  const availHTML = !sel && !lean && !klok && isFlex(S.me) ? await availHomeHTML() : '';
  const rosterHTML = sel ? '' : `<section class="homeroster" data-hroster>
    <div class="hr-top">${lean ? `<button class="btn sm hr-ics" data-ics>${ico('cal')}Agenda</button>` : '<h2>Mijn rooster</h2>'}<div class="seg" role="group" aria-label="Weergave"><button type="button" class="${S.homeMode === 'week' ? 'on' : ''}" data-hmode="week">Week</button><button type="button" class="${S.homeMode === 'maand' ? 'on' : ''}" data-hmode="maand">Maand</button></div></div>
    <div class="weeknav hr-nav"><button class="btn icon" data-hnav="-1" aria-label="${S.homeMode === 'maand' ? 'Vorige maand' : 'Vorige week'}">‹</button><div class="label">${navTitle}</div><button class="btn icon" data-hnav="1" aria-label="${S.homeMode === 'maand' ? 'Volgende maand' : 'Volgende week'}">›</button></div>
    ${(S.homeMode === 'maand' ? !curMonth : !curWeek) ? '<div class="hr-today"><button type="button" class="linkbtn" data-hnav="0">Terug naar vandaag</button></div>' : ''}
    ${S.homeMode === 'maand' ? monthHTML() : weekEmpty() ? '<p class="card wk-empty">Nog niet gepubliceerd. Je krijgt een melding zodra het rooster klaar is.</p>' : weekBlock(S.homeWeek, true, true)}
  </section>`;
  let body;
  if (sel) {
    const wl = weekLabel(sel);
    body = `<div class="toolbar mine-nav"><div class="weeknav">
        <button class="btn icon" data-w="-1" aria-label="Vorige week">‹</button>
        <div class="label"><strong>${wl.title}</strong><span>${wl.sub}</span></div>
        <button class="btn icon" data-w="1" aria-label="Volgende week">›</button>
        ${iso(sel) !== iso(start) ? '<button class="btn ghost sm" data-w="0">Deze week</button>' : ''}
      </div></div>
      ${weekBlock(sel, true, true)}
      ${workedHTML}
      ${sel > addDays(start, 7 * 5) || !mine.some(s => s.date >= iso(sel) && s.date <= iso(addDays(sel, 6))) ? '<p class="hint" style="text-align:center">Diensten verschijnen hier zodra de week is gepubliceerd.</p>' : ''}`;
  } else {
    body = '';   // het startscherm blijft kort; alle weken staan onder 'Alles bekijken'
  }

  const listsTop = lean ? '' : klok ? (sickNow ? '' : await listsHomeHTML()) : !sel && todayShift && !sickNow ? await listsHomeHTML() : '';   // op een werkdag: de lijsten direct onder de klok
  if (lean || klok) el.innerHTML = lean ? `
    ${segTabs('mijn')}
    ${sickNow ? `<div class="sickbanner"><div><strong>${ico('therm')}Je bent ziek gemeld</strong><span>sinds ${esc(fmtLong(sickNow.start_date))}. Beterschap! Tik op de knop zodra je weer kunt werken.</span></div><button class="btn primary" data-better="${sickNow.id}">Ik ben weer beter</button></div>` : ''}
    <div class="mlean">${klokStrip}${boardNew || ''}${nextHTML}${rosterHTML}${rulesH}${boardH}</div>` : `
    <div class="page-head"><div><h1>Klokken</h1></div></div>
    <div class="klokstaff">${sickHide ? `<div class="sickbanner"><div><strong>${ico('therm')}Je bent ziek gemeld</strong><span>sinds ${esc(fmtLong(sickNow.start_date))}. Inklokken kan weer zodra je beter bent gemeld.</span></div><button class="btn primary" data-better="${sickNow.id}">Ik ben weer beter</button></div>` : clockHTML}
    ${listsTop}${teamHTML}${repCard}
    <button type="button" class="card lhome" data-gohours><span><strong>${ico('clock')}Mijn uren</strong><small>Per week, met je kloktijden en wat is goedgekeurd</small></span><span class="chev">›</span></button></div>`;
  else el.innerHTML = `
    ${isMgr() || sel ? '' : segTabs('mijn')}
    <div class="page-head greet ${sel ? '' : 'center'}"><div>${sel ? '<button type="button" class="backlink" data-mf="all">‹ Terug</button>' : `<p class="g-date">${esc(fmtLong(todayIso()))}</p>`}<h1>${sel ? 'Je rooster' : `${new Date().getHours() < 5 || new Date().getHours() >= 17 ? 'Bonsoir' : 'Bonjour'}, ${esc(S.me.name.split(' ')[0])}.`}</h1>${sel ? '' : gSub ? `<p class="g-sub">${gSub}</p>` : ''}</div>
      <div class="head-actions"><button class="btn" data-ics>${ico('cal')}Agenda</button>${sickNow ? '' : `<button class="btn" data-sick>${ico('therm')}Ik ben ziek</button>`}</div></div>
    ${sickNow ? `<div class="sickbanner"><div><strong>${ico('therm')}Je bent ziek gemeld</strong><span>sinds ${esc(fmtLong(sickNow.start_date))}. Beterschap! Tik op de knop zodra je weer kunt werken.</span></div><button class="btn primary" data-better="${sickNow.id}">Ik ben weer beter</button></div>` : ''}
    <div class="mhome ${sel ? 'sel' : ''}"><div class="mcol">
    ${leadTask}
    ${nextHTML}
    ${clockHTML}
    ${listsTop}
    ${sel ? '' : boardNew || ''}
    ${rulesH}
    ${statsHTML}
    ${rosterHTML}
    ${availHTML}
    ${teamHTML}
    ${todayHTML}
    ${repCard}
    </div><div class="mcol">
    ${false ? `<div class="hero-next"><div><small>Volgende dienst</small><h2>${esc(fmtLong(next.date))}</h2><p>${hm(next.start_time)} – ${hm(next.end_time)}${next.position ? ' · ' + esc(next.position) : ''}${next.note ? ' · ' + esc(next.note) : ''}</p>${withWho(next).length ? `<p class="with">Met ${esc(withWho(next).join(', '))}</p>` : ''}</div><button class="btn" data-goto="aanvragen">Vrij vragen</button></div>` : ''}
    ${sel || listsTop ? '' : await listsHomeHTML()}
    ${sel ? '' : boardH}
    ${sel ? '' : `<div class="homemore tiles">
      <button type="button" class="card lhome" data-gohours><span><strong>${ico('clock')}Mijn uren</strong><small>Per week, met je kloktijden en wat is goedgekeurd</small></span><span class="chev">›</span></button>
      ${canRecipes() ? recipeLink('card lhome', `<span><strong>${ico('clip')}Recepten ↗</strong><small>Opent de receptenapp</small></span><span class="chev">↗</span>`) : ''}
      <button type="button" class="card lhome" data-gokaarten><span><strong>${ico('book')}Menukaarten</strong><small>Snel even kijken wat er op de kaart staat</small></span><span class="chev">›</span></button>
      <button type="button" class="card lhome" data-phones><span><strong>${ico('user')}Telefoonlijst</strong><small>Collega's die hun nummer delen, met Bellen en WhatsApp</small></span><span class="chev">›</span></button>
      <button type="button" class="card lhome" data-nood><span><strong>${ico('phone')}Noodnummers</strong><small>112, gaslucht, huisartsenpost${CFG.sickPhone ? ', ziek melden' : ''}</small></span><span class="chev">›</span></button>
      ${rulesH ? '' : `<button type="button" class="card lhome" data-rulesview><span><strong>${ico('book')}Afspraken</strong><small>Alle regels: service, allergenen, hygiëne en meer</small></span><span class="chev">›</span></button>`}
    </div>`}
    </div></div>

    ${body}
  `;
  bindClock(el);
  const boardClick = bindBoard(el);
  el.onkeydown = ev => { const sd = ev.target.closest?.('[data-sdet]'); if (sd && (ev.key === 'Enter' || ev.key === ' ') && ev.target === sd) { ev.preventDefault(); shiftDetail(sd.dataset.sdet); } };
  // tik op een dienst: alles over die dienst in één venster (zoals in Shiftbase)
  function shiftDetail(id) {
    const x = all.find(y => y.id === id); if (!x) return;
    const byE = Object.fromEntries(emps.map(e => [e.id, e]));
    const col = all.filter(y => y.date === x.date && y.published && y.employee_id && y.employee_id !== S.me.id).sort((a, b) => hm(a.start_time).localeCompare(hm(b.start_time)));
    const w = swapOf(x.id), future = shiftWindow(x)[0] > new Date(), fd = feestdag(x.date);
    const autoBrk = planBreak(x);
    openDialog(shiftKindLabel(x), `
      <div class="sdet">
        <p class="sdet-date">${shiftKindPill(x)} <span>${esc(fmtLong(x.date).replace(/^./, c => c.toUpperCase()))}</span>${fd ? ` <span class="fdtag">${esc(fd)}</span>` : ''}</p>
        <div class="sdet-time"><div><small>Begin</small><b>${hm(x.start_time)}</b></div><span aria-hidden="true">›</span><div><small>Eind</small><b>${hm(x.end_time)}</b></div><div class="sdet-dur"><small>Telt</small><b>${fmtH(shiftHours(x))}</b></div></div>
        <ul class="sdet-list">
          ${x.position ? `<li>${ico('user')}<span><small>Functie</small>${esc(x.position)}</span></li>` : ''}
          <li>${ico('clock')}<span><small>Pauze</small>${autoBrk ? `${autoBrk}\u00a0min` : 'geen'} <span class="muted">(rekent de app zelf, niet klokken)</span></span></li>
          ${x.note ? `<li>${ico('chat')}<span><small>Opmerking</small>${esc(x.note)}</span></li>` : ''}
        </ul>
        <h3 class="sdet-h">Met wie werk je${col.length ? ` <span class="muted">(${col.length})</span>` : ''}</h3>
        ${col.length ? `<ul class="sdet-team">${col.map(y => { const e = byE[y.employee_id] || {}; return `<li><span class="mav sm" style="--c:${esc(e.color || COLORS[0])}">${esc(initialsOf(e.name))}</span><span><strong>${esc(e.name || '?')}</strong><small>${esc(y.position || '')}</small></span><span class="t">${hm(y.start_time)}–${hm(y.end_time)}</span></li>`; }).join('')}</ul>` : '<p class="hint">Nog niemand anders ingepland.</p>'}
        ${w ? `<p class="swapst">${ico('swap')}Ruil: ${esc(SWAPST[w.status].toLowerCase())}</p>` : ''}
      </div>
      <div class="dlg-foot"><button type="button" class="btn" data-sdics>${ico('cal')}In agenda</button>${future && !w ? `<button type="button" class="btn primary" data-sdswap>${ico('swap')}Ruilen of overdragen</button>` : '<button type="button" class="btn" data-close>Sluiten</button>'}</div>`, {
      onReady(dlg) {
        $('[data-sdics]', dlg).onclick = () => downloadIcs([x]);
        const b = $('[data-sdswap]', dlg); if (b) b.onclick = () => { dlg.close(); swapDialog(mine, emps, all, x.id, swaps); };
      },
    });
  }
  el.onclick = async ev => {
    if (clockClicks(ev)) return;
    if (await boardClick(ev)) return;
    const sw = ev.target.closest('[data-swap]'); if (sw) return swapDialog(mine, emps, all, sw.dataset.swap, swaps);
    const sd = ev.target.closest('[data-sdet]'); if (sd && !ev.target.closest('button, a')) return shiftDetail(sd.dataset.sdet);
    if (ev.target.closest('[data-ics]')) agendaDialog(mine);
    if (ev.target.closest('[data-sick]')) return sickDialog();
    const glead = ev.target.closest('[data-golead]'); if (glead) { S.week = parse(glead.dataset.golead); S.clockFilter = 'check'; return go('klokken'); }
    const gl = ev.target.closest('[data-golists]'); if (gl) { if (gl.dataset.golists) { S.lFocus = gl.dataset.golists; S.lOpen = new Set([gl.dataset.golists]); S.lKey = bizToday() + (canPlan() ? (S.lDep ?? 'alle') : ''); } return go('lijsten'); }
    const drn = ev.target.closest('[data-drepnew]'); if (drn) return dayReportDialog(drn.dataset.drepnew);
    if (ev.target.closest('[data-gohours]')) return go('mijnuren');
    if (ev.target.closest('[data-nood]')) return noodDialog();
    if (ev.target.closest('[data-gokaarten]')) return go('kaarten');
    if (ev.target.closest('[data-phones]')) return phonesDialog();
    if (ev.target.closest('[data-allweeks]')) { S.mineWeek = start; window.scrollTo(0, 0); return rerender(); }
    if (ev.target.closest('[data-rulesread]')) return rulesViewer({ ack: true });
    if (ev.target.closest('[data-rulesview]')) return rulesViewer();
    const bt = ev.target.closest('[data-better]');
    if (bt) { if (!await ask('Ben je weer beter? De directie krijgt een melding en je ziekmelding stopt vandaag.', 'Ik ben weer beter')) return; try { await store.sickRecover(bt.dataset.better); toast('Fijn dat je weer beter bent!'); rerender(); } catch (x) { toast(errMsg(x), 'error'); } return; }
    if (ev.target.closest('[data-teamall]')) { S.teamAll = !S.teamAll; return rerender(); }
    const g = ev.target.closest('[data-goto]'); if (g) { if (g.dataset.avweek) S.avWeek = parse(g.dataset.avweek); return go(g.dataset.goto); }
    const hmB = ev.target.closest('[data-hmode]'); if (hmB) { S.homeMode = hmB.dataset.hmode; return rerender(); }
    const hn = ev.target.closest('[data-hnav]');
    if (hn) {
      const n = Number(hn.dataset.hnav);
      if (S.homeMode === 'maand') { const d = parse(S.homeMonth + '-01'); S.homeMonth = n ? iso(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7) : todayIso().slice(0, 7); }
      else S.homeWeek = n ? addDays(S.homeWeek, 7 * n) : start;
      return rerender();
    }
    const md = ev.target.closest('[data-mday]'); if (md) { S.homeMode = 'week'; S.homeWeek = mondayOf(parse(md.dataset.mday)); return rerender(); }
    const mf = ev.target.closest('[data-mf]'); if (mf) { S.mineWeek = mf.dataset.mf === 'week' ? start : null; return rerender(); }
    const w = ev.target.closest('[data-w]');
    if (w) { const n = Number(w.dataset.w); S.mineWeek = n === 0 ? start : addDays(S.mineWeek, 7 * n); return rerender(); }
  };
  const hr0 = $('[data-hroster]', el);
  if (hr0) {
    let x0 = null, y0 = null;
    hr0.addEventListener('touchstart', ev => { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; }, { passive: true });
    hr0.addEventListener('touchend', ev => {
      if (x0 == null) return;
      const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const n = dx < 0 ? 1 : -1;
      if (S.homeMode === 'maand') { const d = parse(S.homeMonth + '-01'); S.homeMonth = iso(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7); }
      else S.homeWeek = addDays(S.homeWeek, 7 * n);
      rerender();
    }, { passive: true });
  }
  if (sel) {
    let x0 = null, y0 = null;
    el.ontouchstart = ev => { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; };
    el.ontouchend = ev => {
      if (x0 == null) return;
      const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      S.mineWeek = addDays(S.mineWeek, dx < 0 ? 7 : -7); rerender();
    };
  }
}

// Agenda koppelen: abonnement dat vanzelf bijwerkt (iPhone/Mac via webcal, Android/computer via Google Agenda)
function agendaDialog(mine) {
  const tok = S.me.calendar_token;
  const ok2 = !store.demo && tok && CFG.supabaseUrl;
  const https = ok2 ? `${CFG.supabaseUrl.replace(/\/$/, '')}/functions/v1/agenda?t=${tok}` : '';
  const webcal = https.replace(/^https:/, 'webcal:');
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const apple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);
  openDialog('Zet in mijn agenda', ok2 ? `
    <p style="margin:0">Je diensten komen in je eigen agenda en blijven <strong>vanzelf bijgewerkt</strong>: nieuwe en gewijzigde diensten verschijnen automatisch.</p>
    <div class="agenda-btns">
      <a class="btn ${apple ? 'primary' : ''} block" href="${esc(webcal)}" data-agclose>iPhone- of Mac-agenda</a>
      <a class="btn ${apple ? '' : 'primary'} block" href="${esc(google)}" target="_blank" rel="noopener" data-agclose>Google Agenda (Android en computer)</a>
      <button type="button" class="btn block" data-agcopy>Link kopiëren (Outlook en andere)</button>
    </div>
    <p class="hint">iPhone: kies <em>Abonneer</em> en daarna in welke agenda. Android: tik op Google Agenda en kies <em>Toevoegen</em>; de diensten verschijnen daarna in de agenda op je telefoon.</p>
    <details class="agmore"><summary>Meer opties</summary>
      <p class="hint">De link is persoonlijk. Heb je hem per ongeluk gedeeld? Maak een nieuwe; de oude werkt dan niet meer (koppel je agenda daarna opnieuw).</p>
      <div class="req-actions"><button type="button" class="btn sm" data-agreset>Nieuwe link maken</button><button type="button" class="btn sm ghost" data-agfile>Eenmalig bestand downloaden</button></div>
    </details>` : `
    <p style="margin:0">${store.demo ? 'In de echte app koppel je hier je agenda: je diensten komen dan automatisch in je iPhone-, Google- of Outlook-agenda en blijven bijgewerkt.' : 'Agenda koppelen is nog niet ingesteld. Je kunt je diensten wel eenmalig als bestand toevoegen.'}</p>
    <button type="button" class="btn block" data-agfile>Eenmalig bestand downloaden</button>`, {
    onReady(dlg) {
      $$('[data-agclose]', dlg).forEach(a => a.addEventListener('click', () => setTimeout(() => dlg.close(), 300)));
      const cp = $('[data-agcopy]', dlg);
      if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(https); toast('Agendalink gekopieerd'); } catch (x) { prompt('Kopieer deze link:', https); } };
      const rs = $('[data-agreset]', dlg);
      if (rs) rs.onclick = async () => {
        if (!await ask('Nieuwe agendalink maken? De oude link werkt dan niet meer; koppel je agenda daarna opnieuw.', 'Nieuwe link')) return;
        try { S.me.calendar_token = await store.resetCalendarToken(); dlg.close(); toast('Nieuwe link gemaakt'); agendaDialog(mine); } catch (x) { toast(errMsg(x), 'error'); }
      };
      const fl = $('[data-agfile]', dlg); if (fl) fl.onclick = () => { downloadIcs(mine); };
    },
  });
}

function downloadIcs(shifts) {
  const dt = (date, t) => date.replace(/-/g, '') + 'T' + hm(t).replace(':', '') + '00';
  const icsEsc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = shifts.map(s => {
    const endDate = mins(s.end_time) <= mins(s.start_time) ? iso(addDays(parse(s.date), 1)) : s.date;
    return ['BEGIN:VEVENT', `UID:${s.id}@rooster`, `DTSTAMP:${stamp}`, `DTSTART;TZID=Europe/Amsterdam:${dt(s.date, s.start_time)}`, `DTEND;TZID=Europe/Amsterdam:${dt(endDate, s.end_time)}`,
      `SUMMARY:${icsEsc(`Werken ${CFG.bedrijf}${s.position ? ' – ' + s.position : ''}`)}`, s.note ? `DESCRIPTION:${icsEsc(s.note)}` : null, 'END:VEVENT'].filter(Boolean).join('\r\n');
  });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rooster//NL', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
  saveFile('mijn-rooster.ics', ics, 'text/calendar', null).then(r => {
    if (r === 'downloaded') toast('Agendabestand gedownload — open het om je diensten toe te voegen');
    if (r === 'shared') toast('Gedeeld');
  });
}

/* ================= Requests ================= */
// verlof voor een deel van de dag (from_time/to_time); raakt het deze dienst?
const lvPart = r => !!(r && r.from_time && r.to_time);
const span = (a, b) => { const x = mins(a), y = mins(b); return [x, y <= x ? y + 1440 : y]; };
const lvHits = (r, st, en) => { if (!lvPart(r) || !st || !en) return true; const [a, b] = span(r.from_time, r.to_time), [c, d] = span(st, en); return a < d && c < b; };
const lvTimes = r => (lvPart(r) ? ` ${hm(r.from_time)}–${hm(r.to_time)}` : '');
// Dienst knippen rond verlof voor een deel van de dag: wat overblijft telt als gewerkt (pauze naar verhouding)
const hmOf = m => { const x = ((m % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
function cutShift(s, lvs) {
  const [a, b] = span(s.start_time, s.end_time), total = b - a;
  let segs = [[a, b]];
  lvs.forEach(r => { const [c, d] = span(r.from_time, r.to_time); segs = segs.flatMap(([x, y]) => (d <= x || c >= y) ? [[x, y]] : [[x, Math.min(y, c)], [Math.max(x, d), y]].filter(([u, v]) => v > u)); });
  if (segs.length === 1 && segs[0][0] === a && segs[0][1] === b) return [s];
  return segs.map(([x, y]) => ({ ...s, start_time: hmOf(x), end_time: hmOf(y), break_minutes: Math.round(planBreak(s) * (y - x) / (total || 1)), brk_fixed: true }));
}
// staat iemand tijdens deze dienst ziek of met (aangevraagd/goedgekeurd) verlof?
const awayDuring = (reqs, x) => (reqs || []).some(r => r.employee_id === x.employee_id && ['vakantie', 'vrij', 'onbeschikbaar', 'ziek'].includes(r.type)
  && (r.status === 'approved' || (r.type === 'ziek' && r.status !== 'rejected')) && r.start_date <= x.date && (r.end_date >= x.date || (r.type === 'ziek' && r.open_end && !r.recovered_at)) && lvHits(r, x.start_time, x.end_time));
// waarom iemand er tijdens een dienst niet is: 'ziek' of 'vrij' (leeg = gewoon verwacht)
const awayWhy = (reqs, x) => !awayDuring(reqs, x) ? '' : awayDuring((reqs || []).filter(r => r.type === 'ziek'), x) ? 'ziek' : 'vrij';
// Afdelingen in het rooster: elke dienst hoort bij een afdeling; 'Shiftleader' en directie zijn rollen, geen afdeling
const AFD_COL = { Keuken: '#e2a634', Bediening: '#3b7dd8', Bar: '#8a63c9', Afwas: '#5F6B78' };
const AFD_TINT = { Keuken: '#fbf1da', Bediening: '#e4eefb', Bar: '#efe8f9', Afwas: '#ECEEF1' };
const LEAD_POS = /^(shiftleader|floormanager|manager|eigenaar|directie|leiding|chef|stage|stagiair)$/i;
const afdList = () => (CFG.posities || []).filter(p => !LEAD_POS.test(p));
const afdColor = a => AFD_COL[a] || '#7d6359', afdTint = a => AFD_TINT[a] || '#efe7e1';
function homeAfd(e, shifts = []) {
  const L = afdList();
  if (!e) return 'Overig';
  if (L.includes(e.position)) return e.position;
  const n = {}; shifts.forEach(x => { if (x.employee_id === e.id && L.includes(x.position)) n[x.position] = (n[x.position] || 0) + 1; });
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; if (best) return best[0];
  if (/shiftleader/i.test(e.position || '') && L.includes('Bediening')) return 'Bediening';
  return 'Overig';
}
const shiftAfd = (x, e, shifts) => (afdList().includes(x.position) ? x.position : homeAfd(e, shifts));
const afdFilter = () => { try { return localStorage.getItem('rooster-afd') || ''; } catch (x) { return ''; } };
const setAfdFilter = v => { try { localStorage.setItem('rooster-afd', v); } catch (x) { /* geen opslag */ } };
const leadPill = e => (e?.role === 'planner' ? '<span class="leadpill" title="Shiftleader">shiftleader</span>' : e?.role === 'manager' ? '<span class="leadpill dir" title="Directie">directie</span>' : '');
function reqDates(r) {
  if (lvPart(r)) return `${fmtLong(r.start_date)} <span class="nowrap">${hm(r.from_time)}–${hm(r.to_time)}</span>`;
  if (r.open_end) return `vanaf ${fmtShort(r.start_date)} <span class="muted">(nog ziek, tot beter gemeld)</span>`;
  const n = daysBetween(r.start_date, r.end_date);
  return r.start_date === r.end_date ? fmtLong(r.start_date) : `${fmtShort(r.start_date)} t/m ${fmtShort(r.end_date)} <span class="muted nowrap">(${n}&nbsp;dagen)</span>`;
}

// Ziekmelden: snel en duidelijk, met de afspraak dat je eerst belt
function sickDialog() {
  const t = todayIso();
  openDialog('Ik ben ziek', `
    <div class="warnbox"><strong>Eerst bellen.</strong> Bel zo snel mogelijk, en uiterlijk 2 uur voor je dienst${CFG.sickName ? ` met ${esc(CFG.sickName)}` : ', met de directie'}. Een melding in de app alleen is niet genoeg.</div>
    ${CFG.sickPhone ? `<div class="sickmain"><a class="btn primary callbtn" href="tel:${esc(CFG.sickPhone.replace(/[^0-9+]/g, ''))}">${ico('phone')}Bel ${esc(CFG.sickName || 'de directie')}</a><a class="btn" href="https://wa.me/${esc(CFG.sickPhone.replace(/\D/g, '').replace(/^0/, '31'))}" target="_blank" rel="noopener">App</a></div><p class="hint" style="margin:-4px 0 0;text-align:center">${esc(CFG.sickPhone)}</p>` : '<div class="sickcall" data-sickcall></div>'}
    <div class="row keep">
      <label class="field">Ziek vanaf<input type="date" name="start_date" value="${t}" min="${iso(addDays(new Date(), -7))}" required></label>
      <label class="field">Verwacht tot en met<input type="date" name="end_date" value="${t}" required disabled></label>
    </div>
    <label class="check"><input type="checkbox" name="open_end" checked> Ik weet nog niet hoe lang: ziek tot ik me beter meld</label>
    <p class="hint" style="margin:0">Ben je weer beter, tik dan op je startscherm op <strong>Ik ben weer beter</strong>. Je blijft tot dan ziek gemeld, ook morgen.</p>
    <label class="field">Opmerking<textarea name="note" placeholder="Optioneel, bv. dat je al gebeld hebt"></textarea></label>
    <p class="hint" style="margin:0">Vertel hier niet wat je hebt. Medische informatie hoort niet in de app.</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Ziekmelding versturen</button></div>`, {
    onReady(dlg) {
      // leiding die vandaag werkt (en haar nummer deelt): meteen bellen of appen
      (async () => {
        try {
          const box = $('[data-sickcall]', dlg); if (!box) return;
          const [emps, phones, sh] = await Promise.all([store.employees(), store.teamPhones(), store.shifts(t, t)]);
          const lead = new Set(emps.filter(e => ['manager', 'planner'].includes(e.role) && e.id !== S.me.id).map(e => e.id));
          const onToday = new Set(sh.filter(x => x.published && x.employee_id).map(x => x.employee_id));
          const list = phones.filter(p => lead.has(p.employee_id) && p.phone && p.employee_id !== S.me.id && !(CFG.sickPhone && p.phone.replace(/\D/g, '').endsWith(CFG.sickPhone.replace(/\D/g, '').slice(-9))))
            .sort((a, b) => (onToday.has(b.employee_id) - onToday.has(a.employee_id)) || a.name.localeCompare(b.name)).slice(0, 3);
          if (!list.length) return;
          const nl = n => n.replace(/\D/g, '').replace(/^0/, '31');
          box.innerHTML = `<p class="hint" style="margin:0 0 6px">${onToday.has(list[0].employee_id) ? 'Leiding vandaag' : 'Leiding'}</p>` + list.map(p => `<div class="sickrow"><span><strong>${esc(p.name.split(' ')[0])}</strong><small>${onToday.has(p.employee_id) ? 'werkt vandaag' : esc(p.position || '')}</small></span><a class="btn sm" href="tel:${esc(p.phone.replace(/[^0-9+]/g, ''))}">${ico('phone')}Bel</a><a class="btn sm" href="https://wa.me/${nl(p.phone)}" target="_blank" rel="noopener">App</a></div>`).join('');
        } catch (x) { /* niet kritiek */ }
      })();
      const f = $('form', dlg); f.start_date.onchange = () => { f.end_date.min = f.start_date.value; if (f.end_date.value < f.start_date.value) f.end_date.value = f.start_date.value; }; f.end_date.min = t;
      f.open_end.onchange = () => { f.end_date.disabled = f.open_end.checked; }; },
    async onSubmit(fd) {
      const start = fd.get('start_date');
      // open einde: ziek tot 'Ik ben weer beter'; de server schuift de einddatum elke dag mee
      const open = !!fd.get('open_end');
      const end = open ? (start > todayIso() ? start : todayIso()) : fd.get('end_date');
      if (end < start) throw new Error('De einddatum ligt voor de begindatum');
      await store.saveRequest({ employee_id: S.me.id, type: 'ziek', start_date: start, end_date: end, open_end: open, note: String(fd.get('note') || '').trim() || null });
      toast('Ziekmelding verstuurd. Beterschap!'); if (S.view === 'meer') go('mijn'); else rerender();   // vanaf Meer: naar het rooster, daar staat 'Ik ben weer beter'
    },
  });
}

async function leaveSummary(reqsAll) {
  const Y = new Date().getFullYear();
  const [privList, sh0] = await Promise.all([store.privates().catch(() => []), store.shifts(Y + '-01-01', iso(addDays(new Date(), 400))).catch(() => [])]);
  const reqs = reqsAll.filter(r => r.employee_id === S.me.id);
  await loadWorked([S.me], privList.filter(p => p.employee_id === S.me.id));
  const bal = leaveBalance(S.me, privList.find(p => p.employee_id === S.me.id), reqs);
  const myShifts = sh0.filter(x => x.employee_id === S.me.id);
  const hoursOf = r => r.status === 'approved' && r.leave_hours != null ? Number(r.leave_hours) : estimateLeaveHours({ ...r, employee_id: S.me.id }, S.me, myShifts);
  const reserved = Math.round(reqs.filter(r => r.status === 'pending' && ['vakantie', 'vrij'].includes(r.type) && r.start_date.slice(0, 4) === String(bal.year)).reduce((t, r) => t + hoursOf(r), 0) * 10) / 10;
  const t = todayIso();
  const nextOff = reqs.filter(r => r.status === 'approved' && ['vakantie', 'vrij'].includes(r.type) && r.end_date >= t).sort((a, b) => a.start_date.localeCompare(b.start_date))[0] || null;
  return { reqs, bal, myShifts, hoursOf, reserved, avail: Math.round((bal.rest - reserved) * 10) / 10, show: !!(bal.entitlement || bal.opening || bal.used), nextOff };
}
async function viewRequestsStaff(el) {
  const Y = new Date().getFullYear();
  const LS = await leaveSummary(await store.requests());
  const { reqs, bal, hoursOf, reserved, avail } = LS, myShifts0 = LS.myShifts, showBal = LS.show;
  const t = todayIso();
  const isLeave = r => ['vakantie', 'vrij'].includes(r.type);
  const total = Math.max(0, bal.opening + bal.entitlement), used = Math.max(0, bal.used);
  const perDay = (Number(S.me.contract_hours) || 0) / 5;
  const asDays = h => perDay ? Math.round(Math.max(0, h) / perDay * 2) / 2 : null;
  const dTxt = d => d == null ? '' : `${decS(d)} ${d === 1 ? 'dag' : 'dagen'}`;

  // Tegoeden: wettelijk = 4 x de uren per week (vervalt 1 juli van het jaar erna), de rest bovenwettelijk (vervalt na 5 jaar).
  // Eerst gaat het meegenomen verlof eraf, dan wettelijk, dan bovenwettelijk.
  const wett = bal.perHour ? Math.round(bal.entitlement * 0.8 * 4) / 4 : Number(S.me.contract_hours) ? Math.min(bal.entitlement, Math.ceil(4 * Number(S.me.contract_hours) * leaveFrac(S.me, Y) * 2 - 1e-9) / 2) : bal.entitlement, boven = Math.max(0, bal.entitlement - wett);
  let take = used + reserved;
  const bucket = (label, amount, expires, note) => { const u = Math.min(amount, take); take -= u; return { label, amount, left: Math.round((amount - u) * 10) / 10, expires, note }; };
  const buckets = [
    bal.opening ? bucket(`Meegenomen uit ${Y - 1}`, bal.opening, `${Y}-07-01`, 'wordt als eerste gebruikt') : null,
    bucket(`Wettelijk ${Y}`, wett, `${Y + 1}-07-01`, leaveFrac(S.me, Y) < 1 ? `naar rato, in dienst sinds ${fmtShort(S.me.contract_start)}` : '4 × je uren per week'),
    boven ? bucket(`Bovenwettelijk ${Y}`, boven, `${Y + 5}-12-31`, 'extra uren uit je contract') : null,
  ].filter(Boolean);
  const longDate = ds => fmt(parse(ds), { day: 'numeric', month: 'long', year: 'numeric' });

  // Donut
  const R0 = 54, C0 = 2 * Math.PI * R0, fr = v => total ? Math.max(0, Math.min(1, v / total)) : 0;
  const seg = (from, len, cls) => len <= 0 ? '' : `<circle class="ld-${cls}" cx="70" cy="70" r="${R0}" stroke-dasharray="${(C0 * len).toFixed(1)} ${C0.toFixed(1)}" stroke-dashoffset="${(-C0 * from).toFixed(1)}"/>`;
  const donut = `<svg class="ldonut" viewBox="0 0 140 140" aria-hidden="true"><circle class="ld-track" cx="70" cy="70" r="${R0}"/>${seg(0, fr(used), 'used')}${seg(fr(used), fr(reserved), 'res')}</svg>`;

  // Aanvragen ordenen
  const byStart = (a, b) => a.start_date.localeCompare(b.start_date);
  const pending = reqs.filter(r => r.status === 'pending' && r.type !== 'ziek').sort(byStart);
  const planned = reqs.filter(r => r.status === 'approved' && r.end_date >= t && r.type !== 'ziek').sort(byStart);
  const past = reqs.filter(r => !pending.includes(r) && !planned.includes(r)).sort((a, b) => b.start_date.localeCompare(a.start_date));
  const nextOff = planned.find(r => isLeave(r));
  const daysTo = nextOff ? Math.max(0, Math.round((parse(nextOff.start_date) - parse(t)) / 864e5)) : null;
  const TICO = { vakantie: 'sun', vrij: 'cal', onbeschikbaar: 'lock', ziek: 'therm' };
  const row = r => `<button type="button" class="lrq ${S.flashReq && S.flashReq === r.start_date + r.type ? 'flash' : ''}" data-req="${r.id}">
      <span class="lrq-ico t-${r.type}">${ico(TICO[r.type] || 'cal')}</span>
      <span class="lrq-main"><strong>${esc(REQ[r.type])}</strong><small>${reqDates(r)}</small></span>
      <span class="lrq-side">${isLeave(r) ? `<b>${fmtH(hoursOf(r))}</b>` : ''}<span class="status ${r.cancel_asked_at ? 'pending' : r.status}">${r.cancel_asked_at ? 'Intrekken gevraagd' : stLabel(r)}</span></span></button>`;
  const group = (title, list, open = true) => list.length ? `<section class="lgrp"><h3>${title} <span class="muted">${list.length}</span></h3><div class="card lrqs">${list.map(row).join('')}</div></section>` : '';

  el.innerHTML = `
    <div class="page-head"><div><h1>Verlof</h1></div>${reqs.some(r => r.type === 'ziek' && r.status !== 'rejected' && r.start_date <= t && !r.recovered_at && (r.end_date >= t || r.open_end)) ? '<span class="status pending">Ziek gemeld</span>' : `<button class="btn" data-sick>${ico('therm')}Ik ben ziek</button>`}</div>
    <div class="leave-grid"><div>
    ${showBal ? `<section class="card leavehero">
      <div class="lh-ring">${donut}<div class="lh-in"><small>nog te plannen</small><b class="${fmtH(avail).length > 6 ? 'long' : ''}">${fmtH(avail)}</b><span>${perDay ? dTxt(asDays(avail)) : ''}</span></div></div>
      <ul class="lc-leg">
        <li><span class="dot u"></span>Opgenomen<b>${fmtH(used)}</b></li>
        <li><span class="dot r"></span>Aangevraagd<b>${fmtH(reserved)}</b></li>
        <li><span class="dot f"></span>Nog te plannen<b>${fmtH(avail)}</b></li>
      </ul>
      <button type="button" class="btn primary block lh-cta" data-reqnew>${ico('plus')}Verlof aanvragen</button>
    </section>` : `<section class="card leavehero"><p class="hint" style="margin:0 0 12px">Je verlofsaldo is nog niet ingevuld door de directie.</p><button type="button" class="btn primary block lh-cta" data-reqnew>${ico('plus')}Verlof aanvragen</button></section>`}
    ${nextOff ? `<section class="card nextoff"><span class="no-ico">${ico('sun')}</span><span><small>${nextOff.start_date < t ? 'Je bent nu vrij' : daysTo === 0 ? 'Vandaag begint' : 'Je volgende vrij'}</small><strong>${esc(REQ[nextOff.type])} · ${reqDates(nextOff)}</strong></span>${daysTo ? `<span class="no-days"><b>${daysTo}</b><small>${daysTo === 1 ? 'dag' : 'dagen'}</small></span>` : ''}</section>` : ''}
    ${showBal ? `<section class="card pad tegoed"><h3>Mijn tegoeden</h3>
      ${buckets.map(b => { const gone = b.expires < t, soon = !gone && b.left > 0 && b.expires <= iso(addDays(new Date(), 120)); return `<div class="tg-row"><span><strong>${esc(b.label)}</strong><small class="${soon ? 'warn' : ''}">${gone ? 'Vervaldatum ' + esc(longDate(b.expires)) + ' verstreken' : (soon ? 'Let op: vervalt ' : 'Vervalt ') + esc(longDate(b.expires))}</small></span><b>${fmtH(b.left)}</b></div>`; }).join('')}
      <p class="tg-foot">Totaal ${fmtH(total)} dit jaar. Wettelijke uren vervallen een half jaar na het einde van het jaar; plan ze op tijd in.</p></section>` : ''}
    </div><div>
    ${group('In behandeling', pending)}
    ${group('Gepland', planned)}
    ${past.length ? `<details class="lgrp lpast"><summary><h3>Eerder <span class="muted">${past.length}</span></h3></summary><div class="card lrqs">${past.map(row).join('')}</div></details>` : ''}
    ${!reqs.length ? `<div class="card empty lempty">${ico('sun')}<p>Nog geen aanvragen.<br>Tik op <strong>Verlof aanvragen</strong> om je eerste vrije dagen te plannen.</p></div>` : ''}
    <p class="hint lbesch">Wanneer je wel of niet kunt werken geef je per week door bij <button class="linkbtn" data-goto="beschikbaar">Beschikbaar</button>.</p>
    </div></div>`;
  if (S.flashReq) { const fl = $('.lrq.flash', el); S.flashReq = null; if (fl) setTimeout(() => fl.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }

  const newDialog = () => {
    const types = [['vakantie', 'Vakantie', 'sun'], ['vrij', 'Vrije dag', 'cal'], ['uren', 'Paar uur vrij', 'clock']];
    openDialog('Verlof aanvragen', `
      <div class="rq-types" role="radiogroup" aria-label="Soort">${types.map(([k, l, i], n) => `<label class="rq-type"><input type="radio" name="type" value="${k}" ${n === 0 ? 'checked' : ''}><span>${ico(i)}${l}</span></label>`).join('')}</div>
      <div class="row keep"><label class="field">Van<input type="date" name="start_date" min="${t}" required></label><label class="field">Tot en met<input type="date" name="end_date" min="${t}" required></label></div>
      <div class="rq-part" data-rqpart hidden>
        <div class="seg rq-whole" role="group" aria-label="Hele dag of een deel"><button type="button" class="on" data-part="0">Hele dag</button><button type="button" data-part="1">Deel van de dag</button></div>
        <div class="row keep rq-times" data-rqtimes hidden><label class="field">Van<input type="time" name="from_time" step="900"></label><label class="field">Tot<input type="time" name="to_time" step="900"></label></div>
      </div>
      <div class="rq-sum" data-rqsum hidden></div>
      <label class="field"><span>Toelichting <span class="muted small">(optioneel)</span></span><textarea name="note" rows="2" placeholder="Bijv. bruiloft van mijn zus"></textarea></label>
      <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Versturen</button></div>`, {
      onReady(dlg) {
        const fm = $('form', dlg), sum = $('[data-rqsum]', dlg);
        const partBox = $('[data-rqpart]', dlg), times = $('[data-rqtimes]', dlg);
        const isPart = () => !partBox.hidden && !times.hidden && fm.from_time.value && fm.to_time.value && fm.from_time.value !== fm.to_time.value;
        partBox.addEventListener('click', ev => { const b = ev.target.closest('[data-part]'); if (!b) return; $$('[data-part]', partBox).forEach(x => x.classList.toggle('on', x === b)); times.hidden = b.dataset.part !== '1'; if (!times.hidden && !fm.from_time.value) fm.from_time.focus(); upd(); });
        fm.from_time.addEventListener('change', () => upd()); fm.to_time.addEventListener('change', () => upd());
        // 'Paar uur vrij': één datum met van/tot (wordt opgeslagen als vrije dag voor een deel van de dag)
        const endField = fm.end_date.closest('label');
        const startTxt = fm.start_date.closest('label').firstChild;
        const setUren = on => { endField.hidden = on; if (startTxt && startTxt.nodeType === 3) startTxt.textContent = on ? 'Datum' : 'Van'; if (on) { fm.end_date.value = fm.start_date.value; $$('[data-part]', partBox).forEach(x => x.classList.toggle('on', x.dataset.part === '1')); times.hidden = false; } };
        $$('[name=type]', fm).forEach(x => x.addEventListener('change', () => setUren(fm.type.value === 'uren')));
        const upd = () => {
          if (fm.type.value === 'uren') fm.end_date.value = fm.start_date.value;
          const a = fm.start_date.value, b = fm.end_date.value || a, tp = fm.type.value === 'uren' ? 'vrij' : fm.type.value;
          const isUren = fm.type.value === 'uren';
          partBox.hidden = isUren ? false : (!a || a !== b);   // een deel van de dag kan alleen bij één dag
          $('.rq-whole', partBox).hidden = isUren; if (isUren) times.hidden = false;
          if (!a || b < a) { sum.hidden = true; return; }
          const days = daysBetween(a, b), leave = ['vakantie', 'vrij'].includes(tp);
          const rr = { employee_id: S.me.id, start_date: a, end_date: b, ...(isPart() ? { from_time: fm.from_time.value, to_time: fm.to_time.value } : {}) };
          const h = leave ? estimateLeaveHours(rr, S.me, myShifts0) : 0, after = Math.round((avail - h) * 10) / 10;
          const other = a.slice(0, 4) !== String(bal.year);
          sum.innerHTML = `<div><small>Periode</small><b>${isPart() ? `${fm.from_time.value}–${fm.to_time.value}` : `${days} ${days === 1 ? 'dag' : 'dagen'}`}</b></div>${leave ? `<div><small>Kost ongeveer</small><b>${fmtH(h)}</b></div>${other ? `<div><small>Telt mee voor</small><b>${a.slice(0, 4)}</b></div>` : `<div class="${after < 0 ? 'neg' : ''}"><small>Daarna over</small><b>${fmtH(after)}</b></div>`}` : '<div><small>Verlofuren</small><b>geen</b></div>'}`;
          sum.hidden = false;
        };
        fm.start_date.addEventListener('change', () => { fm.end_date.min = fm.start_date.value; if (!fm.end_date.value || fm.end_date.value < fm.start_date.value) fm.end_date.value = fm.start_date.value; upd(); });
        fm.end_date.addEventListener('change', upd);
        $$('[name=type]', fm).forEach(x => x.addEventListener('change', upd));
      },
      async onSubmit(fd) {
        const a = fd.get('start_date'), b = fd.get('end_date');
        if (!a || !b) throw new Error('Kies de datums van je verlof.');
        if (b < a) throw new Error('De einddatum ligt voor de begindatum.');
        const dlgEl = document.querySelector('dialog[open] [data-rqtimes]'), uren = fd.get('type') === 'uren', part = uren || (a === b && dlgEl && !dlgEl.hidden);
        const ft = part ? fd.get('from_time') : null, tt = part ? fd.get('to_time') : null;
        if (part && (!ft || !tt)) throw new Error('Vul in van hoe laat tot hoe laat je vrij wilt.');
        if (part && tt <= ft) throw new Error('De eindtijd moet na de begintijd liggen.');
        await store.saveRequest({ employee_id: S.me.id, type: uren ? 'vrij' : fd.get('type'), start_date: a, end_date: uren ? a : b, ...(part ? { from_time: ft, to_time: tt } : {}), note: String(fd.get('note') || '').trim() || null });
        S.flashReq = a + (uren ? 'vrij' : fd.get('type'));
        toast('Aanvraag verstuurd. Je krijgt bericht zodra hij is bekeken.'); rerender();
      },
    });
  };
  const detail = r => {
    openDialog(REQ[r.type], `
      <div class="rq-detail"><span class="status ${r.cancel_asked_at ? 'pending' : r.status}">${r.cancel_asked_at ? 'Intrekken gevraagd' : stLabel(r)}</span><p class="rq-dates">${reqDates(r)}</p>
      ${isLeave(r) ? `<p class="hint" style="margin:0">${r.status === 'approved' && r.leave_hours != null ? `${fmtH(Number(r.leave_hours))} verlof afgeschreven` : r.status === 'pending' ? `Ongeveer ${fmtH(hoursOf(r))} gereserveerd van je saldo` : ''}</p>` : ''}
      ${r.note ? `<p class="note">“${esc(r.note)}”</p>` : ''}${r.manager_note ? `<p class="reply"><strong>Reactie van de directie:</strong> ${esc(r.manager_note)}</p>` : ''}</div>
      ${r.status === 'pending' && r.type !== 'ziek' ? '<div class="dlg-foot"><button type="button" class="btn danger" data-delreq>Aanvraag intrekken</button></div>'
        : r.status === 'approved' && r.type !== 'ziek' && r.end_date >= todayIso() ? (r.cancel_asked_at ? '<p class="hint">Je hebt gevraagd dit verlof in te trekken. De directie beslist; je krijgt een melding.</p>'
        : '<p class="hint">Goedgekeurd verlof trek je in via de directie. Tik hieronder, dan krijgt de directie een melding.</p><div class="dlg-foot"><button type="button" class="btn dangerline" data-askcancel>Vraag om intrekken</button></div>') : ''}`, {
      onReady(dlg) {
        const d = $('[data-delreq]', dlg); if (d) d.onclick = async () => { if (!await ask('Deze aanvraag intrekken?')) return; await store.deleteRequest(r.id); dlg.close(); toast('Aanvraag ingetrokken'); rerender(); };
        const c = $('[data-askcancel]', dlg); if (c) c.onclick = async () => { if (!await ask('De directie vragen dit verlof in te trekken?', 'Vragen')) return; try { await store.askCancelLeave(r.id); dlg.close(); toast('Gevraagd. Je krijgt een melding als de directie heeft beslist.'); rerender(); } catch (x) { toast(errMsg(x), 'error'); } };
      },
    });
  };
  if (S.newReq) { S.newReq = false; S.afterSwap = () => newDialog(); }
  el.onclick = async ev => {
    if (ev.target.closest('[data-sick]')) return sickDialog();
    if (ev.target.closest('[data-reqnew]')) return newDialog();
    const g = ev.target.closest('[data-goto]'); if (g) return go(g.dataset.goto);
    const q = ev.target.closest('[data-req]'); if (q) return detail(reqs.find(r => r.id === q.dataset.req));
  };
}

async function viewRequestsMgr(el) {
  S.reqTab ||= 'verlof';
  if (S.reqTab === 'ruilen') return viewSwapsMgr(el);
  if (S.reqTab === 'open') return viewOpenMgr(el);
  if (S.reqTab === 'beschikbaar') return viewAvailMgr(el);
  return viewLeaveMgr(el);
}

// Verlofoverzicht (alleen directie): per medewerker recht, opgenomen, aangevraagd en wat er nog over is, plus al het verlof van dat jaar.
async function leaveOverviewHTML(emps, privs, reqs) {
  const now = new Date().getFullYear(), year = [now, now + 1].includes(S.lvYear) ? S.lvYear : now;
  if (year !== now) await loadWorked(emps, Object.values(privs)).catch(() => {});
  const tvt = {}, tvtFrom = emps.filter(e => teamGrp(e) === 'vast' && e.contract_start && e.active !== false).map(e => e.contract_start).sort()[0], tvtTo = tvtEnd();
  if (tvtFrom && tvtFrom <= tvtTo) {
    const [tEnts, tShifts, tSt] = await Promise.all([store.entries(tvtFrom, tvtTo), store.shifts(iso(addDays(parse(tvtFrom), -1)), tvtTo), store.settings()]).catch(() => [null]);
    if (tEnts) emps.forEach(e => { const b = tvtBalance(e, privs[e.id], tEnts, tShifts, reqs, tSt, tvtTo); if (b) tvt[e.id] = b; });
  }
  const isLv = r => (r.type === 'vakantie' || r.type === 'vrij') && r.start_date.slice(0, 4) === String(year);
  const act = emps.filter(e => e.active !== false);
  const rows = [['vast', 'Vast team'], ['part', 'Parttimers'], ['dir', 'Directie']].map(([g, gl]) => {
    const ge = act.filter(e => teamGrp(e) === g); if (!ge.length) return '';
    return `<tr class="grp"><th colspan="6">${gl}</th></tr>` + ge.map(e => {
      const b = leaveBalance(e, privs[e.id], reqs, year), has = b.entitlement || b.opening || b.used, tv = tvt[e.id] ? signH(tvt[e.id].saldo) : '';
      return `<tr><td><div class="namecell"><span class="dot" style="background:${esc(e.color || COLORS[0])}"></span><span class="nm" data-noi18n>${esc(e.name)}</span></div>${tv ? `<small class="show-sm muted">Tijd voor tijd ${tv}</small>` : ''}${b.pending ? `<small class="show-sm muted">${b.pending} aangevraagd</small>` : ''}</td>
        <td class="num hide-sm">${has ? fmtH(b.opening + b.entitlement) : '—'}</td><td class="num">${b.used ? fmtH(b.used) : '—'}</td>
        <td class="num hide-sm">${b.pending ? `<span class="pill warn">${b.pending}</span>` : '—'}</td><td class="num"><strong>${has ? (b.rest < 0 ? '−' : '') + fmtH(Math.abs(b.rest)) : '—'}</strong></td><td class="num hide-sm">${tv || '—'}</td></tr>`;
    }).join('');
  }).join('');
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const lv = reqs.filter(isLv).sort((a, b) => a.start_date.localeCompare(b.start_date));
  return `<div class="toolbar"><div class="seg" role="group" aria-label="Jaar">${[now, now + 1].map(y => `<button type="button" class="${y === year ? 'on' : ''}" data-lvyear="${y}">${y}</button>`).join('')}</div></div>
    <div class="card" style="padding:0;overflow-x:auto"><table class="list"><thead><tr><th>Medewerker</th><th class="num hide-sm">Recht ${year}</th><th class="num">Opgenomen</th><th class="num hide-sm">Aangevraagd</th><th class="num">Nog over</th><th class="num hide-sm">Tijd voor tijd</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint" style="margin-top:10px">Recht = verlofuren van dit jaar plus wat is meegenomen uit het vorige jaar. Opgenomen = goedgekeurd verlof. Aangevraagd = aantal aanvragen dat nog op jouw antwoord wacht. Het saldo zelf pas je aan bij Team, in het venster van de medewerker.</p>
    <h2 style="margin:24px 0 10px">Al het verlof in ${year}</h2>
    ${lv.length ? `<div class="card" style="padding:0;overflow-x:auto"><table class="list"><thead><tr><th>Medewerker</th><th>Wanneer</th><th class="hide-sm">Aangevraagd op</th><th class="num">Uren</th><th class="hide-sm">Status</th></tr></thead><tbody>${lv.map(r => `<tr><td><span data-noi18n>${esc(byId[r.employee_id]?.name || 'Onbekend')}</span><small class="show-sm"><span class="status ${r.status}">${STATUS[r.status]}</span></small></td><td>${reqDates(r)}${r.created_at ? `<small class="show-sm muted">Aangevraagd op ${fmtShort(iso(new Date(r.created_at)))}</small>` : ''}</td><td class="hide-sm">${r.created_at ? fmtShort(iso(new Date(r.created_at))) + ' ' + new Date(r.created_at).getFullYear() : '—'}</td><td class="num">${r.status === 'approved' && r.leave_hours ? fmtH(Number(r.leave_hours)) : '—'}</td><td class="hide-sm"><span class="status ${r.status}">${STATUS[r.status]}</span></td></tr>`).join('')}</tbody></table></div>` : `<div class="card empty">Nog geen verlof aangevraagd in ${year}.</div>`}`;
}
async function viewLeaveMgr(el) {
  const [reqs, emps, privList] = await Promise.all([store.requests(), store.employees(), store.privates()]);
  if (isMgr()) await loadWorked(emps, privList);   // opbouw per gewerkt uur: ook hier het echte tegoed
  const privs = Object.fromEntries(privList.map(p => [p.employee_id, p]));
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const asks = reqs.filter(r => r.status === 'approved' && r.cancel_asked_at);   // medewerker wil verlof intrekken
  const list = S.reqFilter === 'pending' ? [...asks, ...reqs.filter(r => r.status === 'pending')] : reqs;
  const pend = reqs.filter(r => r.status === 'pending');
  let conflicts = {}, pendSh = [];
  if (pend.length) {
    const from = pend.reduce((m, r) => (r.start_date < m ? r.start_date : m), pend[0].start_date);
    const to = pend.reduce((m, r) => (r.end_date > m ? r.end_date : m), pend[0].end_date);
    const sh = await store.shifts(from, to); pendSh = sh.filter(s => s.published);
    pend.forEach(r => { conflicts[r.id] = sh.filter(s => s.employee_id === r.employee_id && s.date >= r.start_date && s.date <= r.end_date && lvHits(r, s.start_time, s.end_time)); });
  }
  el.innerHTML = `
    <div class="page-head"><div><h1>Aanvragen</h1><p>Verlof, ruilen, open diensten en beschikbaarheid van het team.</p></div></div>
    ${await reqTabsHTML()}
    <div class="toolbar"><div class="filters"><button data-f="pending" class="${S.reqFilter === 'pending' ? 'active' : ''}">Openstaand (${pend.length + asks.length})</button><button data-f="all" class="${S.reqFilter === 'all' ? 'active' : ''}">Alle</button>${isMgr() ? `<button data-f="saldo" class="${S.reqFilter === 'saldo' ? 'active' : ''}">Verlofoverzicht</button>` : ''}</div></div>
    ${isMgr() && S.reqFilter === 'saldo' ? await leaveOverviewHTML(emps, privs, reqs) : list.length ? `<div class="reqs">${list.map(r => {
      const e = byId[r.employee_id] || { name: 'Onbekend' };
      const c = conflicts[r.id] || [];
      return `<article class="card req"><div class="req-head"><span class="dot" style="background:${esc(e.color || COLORS[0])};margin:0"></span><strong>${esc(e.name)}</strong><span class="badge">${esc(REQ[r.type])}</span><span class="status ${r.cancel_asked_at ? 'pending' : r.status}">${r.cancel_asked_at ? 'Intrekken gevraagd' : STATUS[r.status]}</span></div>
        <p class="dates">${reqDates(r)}${r.status === 'approved' && r.leave_hours ? ` <span class="muted">· ${fmtH(Number(r.leave_hours))} verlof</span>` : ''}</p>${r.note ? `<p class="note">“${esc(r.note)}”</p>` : ''}
        ${(r.type === 'vakantie' || r.type === 'vrij') && r.status === 'pending' ? (() => { const b0 = leaveBalance(e, privs[e.id], reqs).rest, h0 = estimateLeaveHours(r, e, pendSh); return `<p class="hint">${(() => { const other = reqs.filter(x => x.id !== r.id && x.employee_id === r.employee_id && x.status === 'pending' && (x.type === 'vakantie' || x.type === 'vrij') && x.start_date.slice(0, 4) === r.start_date.slice(0, 4)).reduce((t, x) => t + estimateLeaveHours(x, e, pendSh), 0); const vrij = b0 - other; return `${esc(e.name.split(' ')[0])}: tegoed ${fmtH(b0)}${other ? ` − al aangevraagd ${fmtH(other)}` : ''} = ${fmtH(vrij)} vrij · deze aanvraag ± ${fmtH(h0)} → daarna ${fmtH(vrij - h0)}`; })()}</p>`; })() : ''}
        ${c.length ? `<p class="conflict">${ico('alert')}Staat ${c.length}× ingepland in deze periode (${c.map(s => fmtShort(s.date)).join(', ')}).</p>` : ''}
        ${r.manager_note ? `<p class="reply"><strong>Jouw reactie:</strong> ${esc(r.manager_note)}</p>` : ''}
        ${r.cancel_asked_at && r.status === 'approved' ? `<p class="conflict">${ico('alert')}${esc(e.name.split(' ')[0])} wil dit verlof intrekken.</p>` : ''}
        <div class="req-actions">${r.status === 'approved' && r.type !== 'ziek' && (r.end_date >= todayIso() || r.cancel_asked_at)
          ? `${r.end_date >= todayIso() ? `<button class="btn sm danger" data-wd="${r.id}">${r.start_date < todayIso() ? 'Rest intrekken' : 'Verlof intrekken'}</button>` : '<span class="hint">Al voorbij</span>'}${r.cancel_asked_at ? `<button class="btn sm" data-keep="${r.id}">Laten staan</button>` : `<button class="btn sm ghost" data-undo="${r.id}">Terugzetten naar openstaand</button>`}`
          : r.status === 'pending'
          ? (r.type === 'ziek' ? `<button class="btn sm ok" data-ok="${r.id}">Verwerken</button>` : `<button class="btn sm ok" data-ok="${r.id}">Goedkeuren</button><button class="btn sm danger" data-no="${r.id}">Afwijzen</button>`)
          : `<button class="btn sm ghost" data-undo="${r.id}">Terugzetten naar openstaand</button>`}</div></article>`;
    }).join('')}</div>` : `<div class="card empty">${S.reqFilter === 'pending' ? 'Geen openstaande aanvragen.' : 'Nog geen aanvragen.'}</div>`}`;

  el.onclick = async ev => {
    if (rtClick(ev)) return;
    const f = ev.target.closest('[data-f]'); if (f) { S.reqFilter = f.dataset.f; return rerender(); }
    const ly = ev.target.closest('[data-lvyear]'); if (ly) { S.lvYear = Number(ly.dataset.lvyear); return rerender(); }
    const okB = ev.target.closest('[data-ok]'); if (okB) return approveRequest(reqs.find(x => x.id === okB.dataset.ok), { reqs, byId, privs, conflicts: conflicts[okB.dataset.ok] });
    const no = ev.target.closest('[data-no]'); if (no) return rejectRequest(no.dataset.no);
    const wd = ev.target.closest('[data-wd]');
    if (wd) {
      const r = reqs.find(x => x.id === wd.dataset.wd), nm = (byId[r.employee_id]?.name || '').split(' ')[0];
      const lopend = r.start_date < todayIso(), uren = ['vakantie', 'vrij'].includes(r.type);
      if (!await ask(`${REQ[r.type]} van ${nm} (${reqDates(r).replace(/<[^>]+>/g, '')}) ${lopend ? 'vanaf vandaag ' : ''}intrekken? ${lopend ? 'De dagen die al voorbij zijn blijven staan. ' : ''}${uren ? `De uren ${lopend ? 'van de rest ' : ''}komen terug op het saldo. ` : ''}${nm} krijgt een melding. Diensten die je bij het goedkeuren hebt aangepast, komen niet vanzelf terug.`, 'Intrekken')) return;
      let keepH = null;
      if (lopend && r.leave_hours != null) { const g = iso(addDays(new Date(), -1)); const sh = await store.shifts(r.start_date, g).catch(() => []); keepH = estimateLeaveHours({ ...r, end_date: g }, byId[r.employee_id], sh.filter(s => s.published)); }
      try { await store.withdrawLeave(r.id, false, keepH); toast('Verlof ingetrokken'); rerender(); } catch (x) { toast(errMsg(x), 'error'); }
      return;
    }
    const keep = ev.target.closest('[data-keep]');
    if (keep) { try { await store.withdrawLeave(keep.dataset.keep, true); toast('Verlof blijft staan; de medewerker krijgt een melding'); rerender(); } catch (x) { toast(errMsg(x), 'error'); } return; }
    const undo = ev.target.closest('[data-undo]');
    if (undo) {
      if (!await ask('Terugzetten naar openstaand? De medewerker krijgt hiervan een melding. Let op: diensten die je bij het goedkeuren open hebt gemaakt of hebt verwijderd, komen niet vanzelf terug; pas die zo nodig aan in de planning.', 'Terugzetten')) return;
      await store.decideRequest(undo.dataset.undo, 'pending', null); toast('Aanvraag staat weer open'); rerender();
    }
  };
}

// Aanvraag goedkeuren of afwijzen (ook vanaf het Overzicht); c = diensten van die persoon in die periode
async function approveRequest(r, { reqs, byId, privs, conflicts } = {}) {
  if (!r) return;
  if (!reqs) { const [rq, emps, pl] = await Promise.all([store.requests(), store.employees(), store.privates()]); reqs = rq; byId = Object.fromEntries(emps.map(e => [e.id, e])); privs = Object.fromEntries(pl.map(p => [p.employee_id, p])); if (isMgr()) await loadWorked(emps, pl); }
  const c = conflicts || (await store.shifts(r.start_date, r.end_date)).filter(s => s.employee_id === r.employee_id && s.date >= r.start_date && s.date <= r.end_date && lvHits(r, s.start_time, s.end_time));
  if (r.type === 'vakantie' || r.type === 'vrij') {
    const e = byId[r.employee_id] || {}, bal = leaveBalance(e, privs[e.id], reqs);
    const sh = await store.shifts(iso(mondayOf(parse(r.start_date))), iso(addDays(mondayOf(parse(r.end_date)), 6)));
    const est = estimateLeaveHours(r, e, sh.filter(s => s.published));
    const dec = v => (Math.round(Number(v) * 10) / 10).toLocaleString(numLoc());
    return openDialog('Verlof goedkeuren', `
      <p style="margin:0"><strong>${esc(e.name || '')}</strong> · ${reqDates(r)}</p>
      ${conflictChoice(c)}
      <label class="field">Af te schrijven verlofuren<input type="number" name="hours" min="0" step="any" inputmode="decimal" value="${est}"></label>
      <p class="hint">Voorstel: ${lvPart(r) ? 'de uren tussen begin- en eindtijd' : sh.some(s => s.employee_id === r.employee_id) ? 'de geplande uren; voor weken die nog niet zijn ingepland dagen × contracturen ÷ 7' : 'dagen × contracturen ÷ 7'}. Saldo nu ${dec(bal.rest)} uur → na goedkeuren <strong data-after>${dec(bal.rest - est)}</strong> uur.</p>
      <label class="field">Reactie (optioneel)<input name="note" placeholder="Bijv. fijne vakantie!"></label>
      <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn ok" value="save">Goedkeuren</button></div>`, {
      onReady(dlg) { const f = $('form', dlg); f.hours.oninput = () => { $('[data-after]', dlg).textContent = dec(bal.rest - (Number(String(f.hours.value).replace(',', '.')) || 0)); }; },
      async onSubmit(fd) { await store.decideRequest(r.id, 'approved', fd.get('note').trim() || null, Math.max(0, Math.round((Number(String(fd.get('hours')).replace(',', '.')) || 0) * 10) / 10)); toast('Verlof goedgekeurd' + await resolveConflicts(c, fd.get('conflict'))); rerender(); },
    });
  }
  if (c.length) {
    return openDialog('Aanvraag goedkeuren', `
      <p style="margin:0"><strong>${esc(byId[r.employee_id]?.name || '')}</strong> · ${esc(REQ[r.type])} · ${reqDates(r)}</p>
      ${conflictChoice(c)}
      <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn ok" value="save">${r.type === 'ziek' ? 'Verwerken' : 'Goedkeuren'}</button></div>`, {
      async onSubmit(fd) { await store.decideRequest(r.id, 'approved', null); toast((r.type === 'ziek' ? 'Ziekmelding verwerkt' : 'Aanvraag goedgekeurd') + await resolveConflicts(c, fd.get('conflict'))); rerender(); },
    });
  }
  try { await store.decideRequest(r.id, 'approved', null); toast(r.type === 'ziek' ? 'Ziekmelding verwerkt' : 'Aanvraag goedgekeurd'); } catch (x) { toast(errMsg(x), 'error'); }
  return rerender();
}
function rejectRequest(id) {
  return openDialog('Aanvraag afwijzen', `<label class="field">Reden (de medewerker ziet dit)<textarea name="note" placeholder="Bijv. al te veel mensen vrij die week"></textarea></label>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn danger" value="save">Afwijzen</button></div>`, {
    async onSubmit(fd) { await store.decideRequest(id, 'rejected', fd.get('note').trim()); toast('Aanvraag afgewezen'); rerender(); },
  });
}
async function approveSwap(id) { try { await store.swapDecide(id, true, null); toast('Ruil goedgekeurd — rooster aangepast'); } catch (e) { toast(errMsg(e), 'error'); } return rerender(); }
function rejectSwap(id) {
  return openDialog('Ruil afwijzen', `<label class="field">Reden (beide medewerkers zien dit)<input name="note" placeholder="Bijv. onvoldoende ervaring achter de bar"></label><div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn danger" value="save">Afwijzen</button></div>`, {
    async onSubmit(fd) { await store.swapDecide(id, false, fd.get('note').trim()); toast('Ruil afgewezen'); rerender(); } });
}

/* ================= Team ================= */
function contractCell(e) {
  const ct = e.contract_type || 'vast', max = Number(e.contract_hours) || 0, min = Number(e.contract_min_hours) || 0;
  const h = isFlex(e) ? '' : ct === 'minmax' && max ? ` ${fmtH(min)}–${fmtH(max)}` : max ? ` ${fmtH(max)}` : '';
  let end = '';
  if (e.contract_end) {
    const days = daysBetween(todayIso(), e.contract_end) - 1;
    end = days < 0 ? ' <span class="pill warn">verlopen</span>' : days <= 45 ? ` <span class="pill warn">loopt af ${esc(fmtShort(e.contract_end))}</span>` : ` <span class="muted small">t/m ${esc(fmtShort(e.contract_end))}</span>`;
  }
  return `<span class="hide-sm">${esc(CT[ct])}</span>${h}${end}`;
}
async function viewTeam(el) {
  const [emps0, privList, reqs] = await Promise.all([store.employees(), store.privates(), store.requests()]);
  const emps = sortEmps(emps0);
  const privs = Object.fromEntries(privList.map(p => [p.employee_id, p]));
  await loadWorked(emps, privList);
  // tijd voor tijd van het vaste team: kloktijden vanaf de eerste datum in dienst
  const tvt = {}, tvtFrom = emps.filter(e => teamGrp(e) === 'vast' && e.contract_start && e.active !== false).map(e => e.contract_start).sort()[0], tvtTo = tvtEnd();
  let tvtFail = false;
  if (tvtFrom) {
    const [tEnts, tShifts, tSt] = tvtFrom <= tvtTo ? await Promise.all([store.entries(tvtFrom, tvtTo), store.shifts(iso(addDays(parse(tvtFrom), -1)), tvtTo), store.settings()]).catch(() => [null]) : [[], [], {}];
    if (tEnts) emps.forEach(e => { const b = tvtBalance(e, privs[e.id], tEnts, tShifts, reqs, tSt, tvtTo); if (b) tvt[e.id] = b; });
    else tvtFail = true;
  }
  el.innerHTML = `
    <div class="page-head"><div><h1>Team</h1><p>Medewerkers, functies en contracturen.</p></div><button class="btn primary" data-new>+ Medewerker</button></div>
    ${emps.length ? `<div class="card table-wrap"><table class="list">
      <thead><tr><th>Naam</th><th class="hide-sm">Functie</th><th class="hide-sm">E-mail</th><th class="hide-sm">Telefoon</th><th class="num">Contract</th><th class="num hide-sm">Loon</th><th class="num hide-sm">Verlof over</th><th class="num hide-sm">Tijd voor tijd</th><th class="hide-sm">Account</th></tr></thead>
      <tbody>${[['vast', 'Vast team'], ['part', 'Parttimers'], ['dir', 'Directie']].map(([g, gl]) => { const ge = emps.filter(e => teamGrp(e) === g); return !ge.length ? '' : `<tr class="grp"><th colspan="9">${gl} <span class="muted">(${ge.filter(e => e.active !== false).length})</span></th></tr>` + ge.map(e => `<tr class="click ${e.active === false ? 'inactive' : ''}" data-id="${e.id}">
        <td><div class="namecell"><span class="dot" style="background:${esc(e.color || COLORS[0])}"></span><span class="nm">${esc(e.name)}${e.role === 'manager' ? ' <span class="pill">directie</span>' : e.role === 'planner' ? ' <span class="pill">shiftleader</span>' : ''}<small class="show-sm">${esc(e.position || '')}</small><small class="show-sm">${e.active === false ? '<span class="acst off">inactief</span>' : e.user_id ? '<span class="acst ok">● actief</span>' : `<span class="acst wait">● ${e.invited_at ? 'nog niet geactiveerd' : 'niet uitgenodigd'}</span>`}</small>${(() => { const b = leaveBalance(e, privs[e.id], reqs), lv = b.entitlement || b.opening ? `Verlof ${fmtH(b.rest)}` : '', tv = tvt[e.id] ? `Tijd voor tijd ${signH(tvt[e.id].saldo)}` : ''; return lv || tv ? `<small class="show-sm">${[lv, tv].filter(Boolean).join(' · ')}</small>` : ''; })()}</span></div></td>
        <td class="hide-sm">${esc(e.position || '—')}</td><td class="hide-sm">${esc(e.email)}</td><td class="hide-sm">${esc(e.phone || '—')}</td>
        <td class="num">${contractCell(e)}</td>
        <td class="num hide-sm">${privs[e.id]?.hourly_wage ? euro(Number(privs[e.id].hourly_wage)) : monthly(privs[e.id]) ? euro(monthly(privs[e.id])) + ' p/m' : '—'}${(() => { const a = ageOn(privs[e.id]?.birth_date, todayIso()); return a != null && a < 18 ? ` <span class="pill warn">${a} jr</span>` : ''; })()}${privs[e.id]?.cao_status ? ` <span class="pill">${privs[e.id].cao_status === 'vakkracht' ? 'vakkracht' : 'geen vakkracht'}</span>` : ''}</td>
        <td class="num hide-sm">${(() => { const b = leaveBalance(e, privs[e.id], reqs); return b.entitlement || b.opening ? fmtH(b.rest) : '—'; })()}</td>
        <td class="num hide-sm">${tvt[e.id] ? signH(tvt[e.id].saldo) : '—'}</td>
        <td class="hide-sm">${e.active === false ? '<span class="pill">inactief</span>' : e.user_id ? '<span class="pill ok">actief</span>' : e.invited_at ? `<span class="pill warn">uitgenodigd ${esc(fmtShort(iso(new Date(e.invited_at))))}</span>` : '<span class="pill warn">nog niet geactiveerd</span>'}</td></tr>`).join(''); }).join('')}</tbody>
    </table></div>` : '<div class="card empty">Nog geen medewerkers.</div>'}
    <p class="hint" style="margin-top:14px">Nieuwe medewerkers krijgen een uitnodiging per e-mail van ${esc(CFG.bedrijf)}. Komt die niet aan? Open de medewerker en kies <strong>Uitnodiging opnieuw sturen</strong>, of stuur het uitnodigingsbericht via WhatsApp.</p>`;
  el.onclick = ev => {
    if (ev.target.closest('[data-new]')) return employeeDialog({ active: true, role: 'staff', color: COLORS[emps.length % COLORS.length] }, {}, reqs);
    const tr = ev.target.closest('tr[data-id]');
    if (tr) employeeDialog(emps.find(e => e.id === tr.dataset.id), privs[tr.dataset.id] || {}, reqs, tvt[tr.dataset.id] || (tvtFail ? 'fout' : null));
  };
}

function employeeDialog(e, priv = {}, reqs = [], tvt = null) {
  const isNew = !e.id;
  const bal = leaveBalance(e, priv, reqs);
  const posList = [...new Set([...(CFG.posities || []), e.position].filter(Boolean))];
  const invite = `Hoi ${e.name ? e.name.split(' ')[0] : ''}! Je rooster bij ${CFG.bedrijf} staat online: ${location.origin + location.pathname}\nKies "Eerste keer inloggen" en gebruik dit e-mailadres: ${e.email || ''}\nTip: zet de pagina op je beginscherm, dan werkt hij als app.`;
  openDialog(isNew ? 'Medewerker toevoegen' : e.name, `
    <label class="field">Naam<input name="name" value="${esc(e.name || '')}" required></label>
    <div class="row">
      <label class="field">E-mailadres<input type="email" name="email" value="${esc(e.email || '')}" required></label>
      <label class="field">Telefoon<input type="tel" name="phone" value="${esc(e.phone || '')}"></label>
    </div>
    <div class="row">
      <label class="field">Functie<select name="position"><option value="">—</option>${posList.map(p => `<option ${p === e.position ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <label class="field">Contract<select name="contract_type">${Object.entries(CT).map(([k, v]) => `<option value="${k}" ${(e.contract_type || 'vast') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    </div>
    <div class="row">
      <label class="field"><span data-hlabel>Uren per week</span><input type="number" name="contract_hours" min="0" step="0.5" value="${e.contract_hours ?? ''}"></label>
      <label class="field" data-minrow>Minimum uren per week<input type="number" name="contract_min_hours" min="0" step="0.5" value="${e.contract_min_hours ?? ''}"></label>
    </div>
    <div class="row">
      <label class="field"><span>In dienst sinds <span class="muted small">(voor het verlof)</span></span><input type="date" name="contract_start" value="${esc(e.contract_start || '')}"></label>
      <label class="field"><span>Einddatum contract <span class="muted small">(leeg = onbepaalde tijd)</span></span><input type="date" name="contract_end" value="${esc(e.contract_end || '')}"></label>
    </div>
    <p class="hint" data-cthint></p>
    <div class="row">
      <label class="field">Toegang<select name="plan_mode">${[['functie', 'Volgt de functie'], ['nee', 'Medewerker'], ['ja', 'Shiftleader (plannen, geen lonen)'], ['directie', 'Directie (alles)']].map(([v, l]) => `<option value="${v}" ${planModeOf(e) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field">Kleur in rooster<input type="color" name="color" value="${esc(e.color || COLORS[0])}"></label>
    </div>
    <p class="hint" data-planhint style="margin-top:-4px"></p>
    <div class="rightsbox" data-rightsbox>
      <fieldset class="choice"><legend>Ziet en vinkt ook lijsten af van</legend><div class="chkgrid">${(CFG.posities || []).map(p => `<label class="check"><input type="checkbox" name="extra_lists" value="${esc(p)}" ${(e.extra_lists || []).includes(p) ? 'checked' : ''}> ${esc(p)}</label>`).join('')}</div>
        <p class="hint" style="margin:4px 0 0" data-listhint></p></fieldset>
    </div>
    <label class="check"><input type="checkbox" name="active" ${e.active !== false ? 'checked' : ''}> Actief (uit dienst? Zet dit uit, dan blijft de historie bewaard)</label>
    <fieldset class="privbox"><legend>${ico('lock')}Vertrouwelijk — alleen directie (en de medewerker zelf)</legend>
      <div class="row keep">
        <label class="field">Uurloon bruto (€)<input type="number" name="hourly_wage" min="0" step="0.01" value="${priv.hourly_wage ?? ''}" placeholder="bijv. 14,20"></label>
        <label class="field">Of: vast maandloon bruto (€)<input type="number" name="monthly_salary" min="0" step="0.01" value="${priv.monthly_salary ?? ''}" placeholder="bijv. voor de directie"></label>
      </div>
      <label class="field" style="width:100%">Vakkracht volgens de cao<select name="cao_status">${[['', 'Nog niet ingevuld'], ['vakkracht', 'Vakkracht'], ['niet_vakkracht', 'Geen vakkracht']].map(([v, l]) => `<option value="${v}" ${(priv.cao_status || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="hint">Vakkracht: 18 jaar of ouder, met vakdiploma of genoeg ervaring in de functie (in ieder geval na 1.976 uur). Dit bepaalt het cao-loon en staat in het contract.</span></label>
      <label class="check"><input type="checkbox" name="no_holiday_pay" ${priv.no_holiday_pay ? 'checked' : ''}> <span>Loon is inclusief vakantiegeld <span class="muted small">(all-in, of geen vakantiegeld)</span></span></label>
      <div class="row keep">
        <label class="field">Geboortedatum<input type="date" name="birth_date" value="${priv.birth_date || ''}"></label>
      </div>
      <div class="row keep">
        <label class="field">Verlofuren per jaar<input type="number" name="leave_hours_year" min="0" step="0.5" value="${priv.leave_hours_year ?? ''}" placeholder="${accrues(e, {}) ? 'per gewerkt uur' : fmtH(4 * (Number(e.contract_hours) || 0))}"></label>
        <label class="field">Meegenomen uit ${new Date().getFullYear() - 1} (uren)<input type="number" name="leave_opening" step="0.5" value="${Number(priv.leave_year) === new Date().getFullYear() ? priv.leave_opening ?? '' : ''}" placeholder="0"></label>
      </div>
      ${isNew ? '' : `<p class="hint">Verlof ${bal.year}: <strong>${fmtH(bal.rest)} over</strong>${bal.pending ? ` · ${bal.pending} ${bal.pending === 1 ? 'aanvraag' : 'aanvragen'} open` : ''}</p>`}
      ${!isNew && teamGrp(e) === 'vast' ? `<label class="field">Correctie tijd voor tijd (uren)<input type="number" name="tvt_correction" step="0.25" value="${Number(priv.tvt_correction) || ''}" placeholder="bijv. -8 als 8 uur is uitbetaald"></label>
      <p class="hint">${tvt === 'fout' ? 'Tijd voor tijd kon niet worden geladen. Probeer het later opnieuw.' : tvt ? (tvt.to ? `Tijd voor tijd t/m ${esc(fmtShort(tvt.to))}: <strong>${signH(tvt.saldo)}</strong>${tvt.pending ? ` · ${tvt.pending} ${tvt.pending === 1 ? 'dienst wacht' : 'diensten wachten'} nog op goedkeuring` : ''}` : 'Tijd voor tijd: de eerste week sinds de datum in dienst is nog niet voorbij.') : 'Tijd voor tijd: vul "In dienst sinds" en de uren per week in, dan rekent de app het saldo uit.'}</p>` : ''}
      ${isNew ? '' : `<details class="calc"><summary>Hoe is dit berekend?</summary>
        <p class="hint">Verlof: ${fmtH(bal.opening)} meegenomen uit ${bal.year - 1} + ${fmtH(bal.entitlement)} recht${bal.perHour ? ' (0,096 uur per gewerkt uur)' : leaveFrac(e, bal.year) < 1 ? ` (naar rato, in dienst sinds ${esc(fmtShort(e.contract_start))})` : ''} − ${fmtH(bal.used)} opgenomen = ${fmtH(bal.rest)}</p>
        ${tvt && tvt !== 'fout' && tvt.to ? `<p class="hint">Tijd voor tijd: ${fmtH(tvt.worked)} gewerkt − ${fmtH(tvt.target)} contract${tvt.corr ? ` ${tvt.corr > 0 ? '+' : '−'} ${fmtH(Math.abs(tvt.corr))} correctie` : ''} = ${signH(tvt.saldo)}. Verlof en ziekte tellen als gewerkt.</p>` : ''}</details>`}
      <p class="hint">De geboortedatum gebruikt de app voor de jongerenregels uit de Arbeidstijdenwet.</p>
      ${isNew ? '' : '<div class="profbox" data-profbox><span class="hint">Profiel laden…</span></div>'}
    </fieldset>
    ${isNew ? '' : '<div class="certbox" data-certbox><span class="hint">Diploma\'s laden…</span></div>'}
    ${isNew ? '' : `<div class="futbox"><div class="req-actions"><button type="button" class="btn sm" data-allshifts>${ico('user')}Alle diensten bekijken</button><button type="button" class="btn sm" data-futshifts>${ico('cal')}Komende diensten schrappen</button></div><span class="hint">Bijvoorbeeld als iemand stopt of langere tijd niet werkt. Alles vanaf een datum in één keer.</span></div>`}
    ${isNew ? '' : '<details class="history" data-history><summary>Geschiedenis van wijzigingen</summary><div class="hint">Laden…</div></details>'}
    ${isNew ? `<label class="check"><input type="checkbox" name="send_invite" checked> Stuur meteen een uitnodiging per e-mail</label>` : !e.user_id && e.active !== false ? `<div class="invitebox"><span class="hint">${e.invited_at ? `Uitgenodigd op ${esc(fmtShort(iso(new Date(e.invited_at))))} ${tHM(e.invited_at)}, nog niet geactiveerd.` : 'Nog niet uitgenodigd.'}</span>
      <div class="req-actions"><button type="button" class="btn sm primary" data-sendinvite>${e.invited_at ? 'Uitnodiging opnieuw sturen' : 'Uitnodiging sturen'}</button><button type="button" class="btn sm" data-invite>Kopieer bericht voor WhatsApp</button></div></div>` : ''}
    <div class="dlg-foot">
      ${isNew || e.id === S.me.id ? '' : '<button class="btn danger" value="delete" formnovalidate>Verwijderen</button>'}
      <span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button>
    </div>`, {
    onReady(dlg) {
      const fm = $('form', dlg), rb = $('[data-rightsbox]', dlg);
      const upd = () => {
        const pos = fm.position.value, r = (CFG.posRights || {})[pos] || {}, pm = fm.plan_mode.value;
        const lvl = pm === 'functie' ? levelOf(r) : pm === 'directie' ? 'directie' : pm === 'ja' ? 'shiftleader' : 'medewerker';
        rb.hidden = lvl !== 'medewerker';
        $('[data-planhint]', dlg).textContent = (pm === 'functie' ? (pos ? `Functie ${pos} geeft: ${LEVEL[lvl]}. Aanpassen bij Instellingen → Functies.` : 'Kies een functie; die bepaalt de toegang.') : 'Uitzondering voor deze persoon, los van de functie.')
          + (lvl === 'directie' ? ' Directie ziet alles, ook lonen, team en instellingen.' : lvl === 'shiftleader' ? ' Shiftleader plant, ziet alle lijsten en noodcontacten, maar geen lonen.' : '');
        $('[data-listhint]', dlg).textContent = pos ? `Altijd: lijsten van ${pos}${(r.lists || []).length ? ' en (via de functie) ' + r.lists.join(', ') : ''}, plus waar iemand die dag is ingeroosterd.` : '';
      };
      fm.position.addEventListener('change', upd); fm.plan_mode.addEventListener('change', upd); upd();
      const pb = $('[data-profbox]', dlg);
      if (pb) store.profileOf(e.id).then(f => {
        pb.innerHTML = !f || !f.done_at ? '<p class="hint" style="margin:0"><strong>Profiel:</strong> nog niet ingevuld door de medewerker.</p>'
          : `<p class="hint" style="margin:0"><strong>Profiel</strong> (ingevuld door ${esc((e.name || '').split(' ')[0])}): maat blouse <strong>${esc(f.shirt_size || '—')}</strong> · nummer gedeeld met collega's: ${f.share_phone ? 'ja' : 'nee'}</p>
             ${(f.emergency || []).length ? `<ul class="icemini">${f.emergency.map(c => `<li>Noodcontact: <strong>${esc(c.name)}</strong>${c.relation ? ' (' + esc(c.relation) + ')' : ''} · <a href="tel:${esc(String(c.phone).replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a></li>`).join('')}</ul>` : '<p class="hint" style="margin:4px 0 0">Geen noodcontact ingevuld.</p>'}`;
      }).catch(() => { pb.innerHTML = ''; });
      const cb = $('[data-certbox]', dlg);
      const drawCerts = async () => {
        const list = await store.certs().catch(() => null);
        if (!list) { cb.innerHTML = '<p class="hint" style="margin:0">Diploma\'s bijhouden kan na database-update 44.</p>'; return; }
        const mine = list.filter(c => c.employee_id === e.id).sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'));
        const td = todayIso(), soon = iso(addDays(new Date(), 60));
        cb.innerHTML = `<h3 class="certh">${ico('file')}Diploma's</h3>
          ${mine.length ? `<ul class="certlist">${mine.map(c => `<li><span><strong>${esc(certLabel(c))}</strong><small class="${c.expires && c.expires < td ? 'bad' : c.expires && c.expires <= soon ? 'warn' : ''}">${c.expires ? (c.expires < td ? 'verlopen op ' : 'geldig tot ') + dmy(c.expires) : 'geen verloopdatum'}</small></span><button type="button" class="btn sm" data-certdel="${c.id}">Verwijderen</button></li>`).join('')}</ul>`
            : '<p class="hint" style="margin:0 0 8px">Nog geen diploma\'s. Voeg SVH (Sociale Hygiëne) en BHV toe: de planning waarschuwt dan als er niemand met dat diploma werkt, en 60 dagen voor het verlopen krijg je een melding.</p>'}
          <div class="certadd"><select data-certkind aria-label="Soort diploma">${Object.entries(CERT).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select><input type="date" data-certexp aria-label="Geldig tot (leeg = verloopt niet)" title="Geldig tot (leeg = verloopt niet)"><button type="button" class="btn sm" data-certadd>Toevoegen</button></div>`;
      };
      if (cb) {
        drawCerts();
        cb.addEventListener('click', async ev => {
          const del = ev.target.closest('[data-certdel]'), add = ev.target.closest('[data-certadd]');
          try {
            if (del) { await store.deleteCert(del.dataset.certdel); toast('Diploma verwijderd'); }
            else if (add) { await store.saveCert({ employee_id: e.id, kind: $('[data-certkind]', cb).value, expires: $('[data-certexp]', cb).value || null }); toast('Diploma toegevoegd'); }
            else return;
            drawCerts();
          } catch (x) { toast(errMsg(x), 'error'); }
        });
      }
      const ctSel = $('[name=contract_type]', dlg);
      const CTHINT = { vast: '', minmax: 'Min-max: je plant tussen het minimum en maximum. De planning waarschuwt bij te weinig of te veel uren.', nuluren: 'Nuluren: geen vaste uren. Roep minstens 4 dagen vooraf op en betaal per oproep minimaal 3 uur. Na 12 maanden moet je een contract met vaste uren aanbieden.', oproep: 'Oproep: geen vaste uren. Roep minstens 4 dagen vooraf op en betaal per oproep minimaal 3 uur. Na 12 maanden moet je een contract met vaste uren aanbieden.', stage: 'Stage of BBL: vul de uren per week in volgens de stage- of leerovereenkomst.' };
      const ctUpd = () => { const v = ctSel.value; $('[data-minrow]', dlg).style.display = v === 'minmax' ? '' : 'none'; $('[data-hlabel]', dlg).textContent = v === 'minmax' ? 'Maximum uren per week' : isFlex({ contract_type: v }) ? 'Gemiddelde uren per week (voor verlof)' : 'Uren per week'; $('[data-cthint]', dlg).textContent = CTHINT[v]; $('[data-cthint]', dlg).style.display = CTHINT[v] ? '' : 'none'; };
      ctSel.onchange = ctUpd; ctUpd();
      const h = $('[data-history]', dlg); if (h) h.addEventListener('toggle', () => { if (h.open && !h.dataset.loaded) { h.dataset.loaded = 1; historyHTML(e.id).then(x => { $('div', h).outerHTML = x; }); } });
      const b = $('[data-invite]', dlg);
      if (b) b.onclick = async () => { try { await navigator.clipboard.writeText(invite); toast('Bericht gekopieerd — plak het in WhatsApp of mail'); } catch (x) { prompt('Kopieer dit bericht:', invite); } };
      const fb = $('[data-futshifts]', dlg);
      if (fb) fb.onclick = () => futureShiftsDialog(e);
      const ab = $('[data-allshifts]', dlg); if (ab) ab.onclick = () => personShiftsDialog(e);
      const si = $('[data-sendinvite]', dlg);
      if (si) si.onclick = async () => {
        si.disabled = true; si.textContent = 'Versturen…';
        try { const r = await store.inviteEmployee(e.id); toast(r?.demo ? 'Demo: in de echte app gaat er nu een uitnodiging naar ' + e.email : 'Uitnodiging verstuurd naar ' + e.email); dlg.close(); rerender(); }
        catch (x) { toast(errMsg(x), 'error'); si.disabled = false; si.textContent = 'Uitnodiging opnieuw sturen'; }
      };
    },
    async onSubmit(fd, action) {
      if (action === 'delete') {
        if (!await ask(`${e.name} definitief verwijderen, inclusief alle diensten en aanvragen? Tip: zet de medewerker liever op inactief.`)) throw 'cancel';
        await store.deleteEmployee(e.id); toast('Medewerker verwijderd'); return rerender();
      }
      if (e.id === S.me.id && fd.get('active') !== 'on') throw new Error('Je kunt jezelf niet op inactief zetten. Laat dat een andere directielid doen.');
      const newRole = effRole({ role: 'staff', plan_mode: fd.get('plan_mode') || 'functie', position: fd.get('position') || null });
      if (e.id === S.me.id && newRole !== 'manager' && !await ask(newRole === 'planner' ? 'Je maakt jezelf shiftleader: je ziet daarna geen lonen, team, uren en instellingen meer. Zeker weten?' : 'Je haalt je eigen directierechten en planrechten weg. Zeker weten?')) throw 'cancel';
      if (Number(fd.get('hourly_wage')) > 0 && Number(fd.get('monthly_salary')) > 0) throw new Error('Vul een uurloon óf een maandloon in, niet allebei.');
      const payload = {
        name: fd.get('name').trim(), email: fd.get('email').trim().toLowerCase(), phone: fd.get('phone').trim() || null,
        position: fd.get('position') || null, contract_hours: fd.get('contract_hours') ? Number(fd.get('contract_hours')) : null,
        contract_type: fd.get('contract_type') || 'vast', contract_min_hours: fd.get('contract_type') === 'minmax' && fd.get('contract_min_hours') ? Number(fd.get('contract_min_hours')) : null,
        contract_start: fd.get('contract_start') || null, contract_end: fd.get('contract_end') || null,
        plan_mode: fd.get('plan_mode') || 'functie', extra_lists: fd.getAll('extra_lists'),
        color: fd.get('color'), active: fd.get('active') === 'on',
      };
      if (!isNew) payload.id = e.id;
      const id = await store.saveEmployee(payload);
      const num = k => (fd.get(k) === '' || fd.get(k) == null ? null : Number(String(fd.get(k)).replace(',', '.')));
      const pv = { employee_id: id || e.id, hourly_wage: num('hourly_wage'), monthly_salary: num('monthly_salary'), birth_date: fd.get('birth_date') || null, no_holiday_pay: fd.get('no_holiday_pay') === 'on', leave_hours_year: num('leave_hours_year'), leave_opening: num('leave_opening') || 0, leave_year: new Date().getFullYear() };
      if (fd.has('tvt_correction')) pv.tvt_correction = num('tvt_correction') || 0;
      const cao = fd.get('cao_status') || null; if (cao || 'cao_status' in priv) pv.cao_status = cao;
      { const a = ageOn(pv.birth_date, todayIso()); if (cao === 'vakkracht' && a != null && a < 18) throw new Error('Onder de 18 kan iemand volgens de cao geen vakkracht zijn.'); }
      // veld leeg en het saldo hoort nog bij een eerder jaar: laten staan, dan blijft het automatisch meenemen werken
      const keepLv = priv.leave_year != null && Number(priv.leave_year) !== pv.leave_year && num('leave_opening') == null;
      if (keepLv) { pv.leave_opening = Number(priv.leave_opening) || 0; pv.leave_year = Number(priv.leave_year); }
      const changed = (cao || null) !== (priv.cao_status || null) || ['hourly_wage', 'monthly_salary', 'birth_date', 'leave_hours_year'].some(k => (pv[k] ?? null) !== (priv[k] ?? null)) || pv.no_holiday_pay !== !!priv.no_holiday_pay || (pv.tvt_correction != null && pv.tvt_correction !== (Number(priv.tvt_correction) || 0)) || (!keepLv && pv.leave_opening !== (Number(priv.leave_year) === pv.leave_year ? Number(priv.leave_opening) || 0 : 0));
      if (changed && pv.employee_id) await store.savePrivate(pv);
      const selfRole = e.id === S.me.id && newRole !== S.me.role;
      if (e.id === S.me.id && !selfRole) Object.assign(S.me, payload, { role: newRole });
      if (selfRole) { meCheckedAt = 0; setTimeout(() => checkMe(true), 50); }
      if (isNew && fd.get('send_invite') === 'on' && id) {
        try { const r = await store.inviteEmployee(id); toast(r?.demo ? 'Medewerker toegevoegd (demo: in de echte app gaat er nu een uitnodiging per mail)' : `Medewerker toegevoegd en uitnodiging verstuurd naar ${payload.email}`); }
        catch (x) { toast('Medewerker toegevoegd, maar de uitnodiging is niet verstuurd: ' + errMsg(x), 'error'); }
      } else toast(isNew ? 'Medewerker toegevoegd' : 'Opgeslagen');
      rerender();
      // Uit dienst gezet: komende diensten afhandelen
      if (!isNew && e.active !== false && !payload.active) {
        const now = new Date();
        const fut = (await store.shiftsOf(e.id, todayIso(), iso(addDays(now, 800)))).filter(x => shiftWindow(x)[0] > now);
        if (fut.length) setTimeout(() => openDialog(`${esc(e.name.split(' ')[0])} is uit dienst`, `
          ${conflictChoice(fut)}
          <div class="dlg-foot"><span class="spacer"></span><button class="btn primary" value="save">Doorvoeren</button></div>`, {
          async onSubmit(fd2) { toast('Komende diensten afgehandeld' + await resolveConflicts(fut, fd2.get('conflict'))); rerender(); },
        }), 60);
      }
    },
  });
}

function personPicker(list) {
  openDialog('Diensten per persoon', `<p class="hint" style="margin:0">Kies wie je wilt bekijken. Je ziet al zijn of haar komende diensten, alle weken.</p>
    <div class="pickgrid">${list.map(e => `<button type="button" class="pickbtn" data-pick="${e.id}" style="--c:${esc(e.color || COLORS[0])}"><span class="dot"></span>${esc(e.name)}<small>${esc(e.position || '')}</small></button>`).join('')}</div>`, {
    onReady(dlg) { dlg.addEventListener('click', ev => { const b = ev.target.closest('[data-pick]'); if (!b) return; const e = list.find(x => x.id === b.dataset.pick); dlg.close(); if (e) personShiftsDialog(e); }); },
  });
}

// Alle komende diensten van één persoon, per week; selecteren en in één keer verwijderen of open zetten
async function personShiftsDialog(e) {
  const first = e.name.split(' ')[0], now = new Date();
  const list = (await store.shiftsOf(e.id, todayIso(), iso(addDays(now, 800))))
    .sort((a, b) => (a.date + hm(a.start_time)).localeCompare(b.date + hm(b.start_time)));
  const total = list.reduce((t, x) => t + shiftHours(x), 0);
  const weeks = {};
  list.forEach(x => { const m = iso(mondayOf(parse(x.date))); (weeks[m] ||= []).push(x); });
  const row = x => { const started = shiftWindow(x)[0] <= now;
    return `<label class="psrow ${x.published ? '' : 'concept'}"><input type="checkbox" name="ids" value="${x.id}" ${started ? 'disabled' : ''}>
      <span class="psdate">${esc(fmtLong(x.date))}</span><span class="pstime">${hm(x.start_time)}–${hm(x.end_time)}</span>
      <span class="psmeta">${esc(x.position || '')}${x.published ? '' : `${x.position ? ' · ' : ''}concept`}${started ? ' · bezig' : ''}</span></label>`; };
  openDialog(`Diensten van ${first}`, list.length ? `
    <p class="hint" style="margin:0"><strong>${list.length}</strong> komende dienst${list.length > 1 ? 'en' : ''} · ${fmtH(total)} · t/m ${esc(fmtShort(list[list.length - 1].date))}</p>
    <label class="check psall"><input type="checkbox" data-psall> Alles selecteren</label>
    <div class="pslist">${Object.entries(weeks).map(([m, l]) => `<section class="psweek"><h3>Week ${weekNr(parse(m))} <span class="muted">· ${l.length} dienst${l.length > 1 ? 'en' : ''} · ${fmtH(l.reduce((t, x) => t + shiftHours(x), 0))}</span></h3>${l.map(row).join('')}</section>`).join('')}</div>
    <div class="dlg-foot"><span class="muted small" data-pscount>0 geselecteerd</span><span class="spacer"></span><button class="btn" value="open" disabled data-psact>Open dienst van maken</button><button class="btn danger" value="delete" disabled data-psact>Verwijderen</button></div>`
    : `<p style="margin:0">${esc(first)} heeft geen komende diensten.</p><div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Sluiten</button></div>`, {
    onReady(dlg) {
      const boxes = () => $$('input[name=ids]:not(:disabled)', dlg);
      const upd = () => { const n = boxes().filter(b => b.checked).length; const c = $('[data-pscount]', dlg); if (c) c.textContent = `${n} geselecteerd`; $$('[data-psact]', dlg).forEach(b => (b.disabled = !n)); const all = $('[data-psall]', dlg); if (all) all.checked = n && n === boxes().length; };
      dlg.addEventListener('change', ev => { if (ev.target.matches('[data-psall]')) boxes().forEach(b => (b.checked = ev.target.checked)); upd(); });
    },
    async onSubmit(fd, action) {
      const ids = fd.getAll('ids'); if (!ids.length) return false;
      const how = action === 'open' ? 'open' : 'delete';
      if (!await ask(`${ids.length} dienst${ids.length > 1 ? 'en' : ''} van ${first} ${how === 'delete' ? 'verwijderen' : 'open zetten'}? ${first} krijgt één melding.`, how === 'delete' ? 'Verwijderen' : 'Open zetten')) throw 'cancel';
      await store.bulkShifts(ids, how);
      toast(`${ids.length} dienst${ids.length > 1 ? 'en' : ''} ${how === 'delete' ? 'verwijderd' : 'open gezet'}`); rerender();
    },
  });
}

// Alle komende diensten van één medewerker vanaf een datum in één keer verwijderen of open zetten
async function futureShiftsDialog(e) {
  const now = new Date(), all = (await store.shiftsOf(e.id, todayIso(), iso(addDays(now, 800)))).filter(x => shiftWindow(x)[0] > now);
  const first = e.name.split(' ')[0];
  if (!all.length) return toast(`${first} heeft geen komende diensten`);
  const pick = from => all.filter(x => x.date >= from);
  openDialog(`Komende diensten van ${first}`, `
    <label class="field">Vanaf welke datum?<input type="date" name="from" value="${todayIso()}" min="${todayIso()}" required></label>
    <div data-futlist>${conflictChoice(all, { keep: false })}</div>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><span class="spacer"></span><button class="btn primary" value="save">Doorvoeren</button></div>`, {
    onReady(dlg) {
      const f = $('form', dlg), box = $('[data-futlist]', dlg);
      f.from.onchange = () => { const how = (f.conflict && f.conflict.value) || 'open'; const l = pick(f.from.value || todayIso()); box.innerHTML = l.length ? conflictChoice(l, { keep: false }) : '<p class="hint">Vanaf deze datum staan er geen diensten meer.</p>'; const r = $(`input[name=conflict][value=${how}]`, box); if (r) r.checked = true; };
    },
    async onSubmit(fd) {
      const l = pick(fd.get('from') || todayIso()), how = fd.get('conflict');
      if (!l.length || !how || how === 'keep') return;
      if (!await ask(`${l.length} dienst${l.length > 1 ? 'en' : ''} van ${first} ${how === 'delete' ? 'verwijderen' : 'open zetten'}?`, how === 'delete' ? 'Verwijderen' : 'Open zetten')) throw 'cancel';
      toast('Klaar' + await resolveConflicts(l, how)); rerender();
    },
  });
}

/* ================= Meldingen & push ================= */
function timeAgo(ts) {
  const m = Math.round((Date.now() - new Date(ts)) / 60000);
  if (m < 1) return 'zojuist';
  if (m < 60) return `${m} min geleden`;
  if (m < 60 * 24) return `${Math.round(m / 60)} uur geleden`;
  return fmtShort(iso(new Date(ts)));
}
function urlB64ToUint8Array(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function pushState() {
  if (store.demo) return { state: 'demo' };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { state: isIOS() && !isStandalone() ? 'ios-install' : 'unsupported' };
  if (!(await store.vapidKey())) return { state: 'not-configured' };
  if (Notification.permission === 'denied') return { state: 'denied' };
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); return { state: sub ? 'on' : 'off' }; }
  catch (e) { return { state: 'off' }; }
}
async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Meldingen zijn niet toegestaan. Zet ze aan in de instellingen van je telefoon of browser.');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(await store.vapidKey()) });
  const j = sub.toJSON();
  await store.savePushSub({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) });
}
const PUSHTXT = {
  demo: 'In de demo worden geen echte pushmeldingen verstuurd; je ziet ze hier in de lijst.',
  'ios-install': 'Op iPhone werken pushmeldingen alleen als de app op je beginscherm staat. Tik op de deelknop → “Zet op beginscherm”, open de app daar en zet dan meldingen aan.',
  unsupported: 'Deze browser ondersteunt geen pushmeldingen. Je meldingen verschijnen wel hier.',
  'not-configured': 'Pushmeldingen zijn nog niet ingesteld door de directie. Je meldingen verschijnen wel hier.',
  denied: 'Meldingen zijn geblokkeerd. Zet ze aan via de instellingen van je telefoon of browser.',
  on: 'Pushmeldingen staan aan op dit toestel ✓',
};

async function notifPanel() {
  const [list, ps] = await Promise.all([store.notifications(), pushState()]);
  const unread = list.filter(n => !n.read_at).length;
  openDialog('Meldingen', `
    <div class="pushbox ${ps.state === 'on' ? 'on' : ''}">${ps.state === 'off' ? '<span>Krijg een melding op je telefoon bij een nieuw rooster, wijziging of ruilverzoek.</span><button type="button" class="btn primary sm" data-push>Pushmeldingen aanzetten</button>' : `<span>${esc(PUSHTXT[ps.state])}</span>${ps.state === 'on' ? '<button type="button" class="btn sm" data-pushtest>Stuur testmelding</button>' : ''}`}</div>
    ${list.length ? `<ul class="notifs">${list.map(n => `<li class="${n.read_at ? '' : 'unread'}"><button type="button" data-nid="${n.id}" data-nview="${esc(n.view || '')}"><strong>${esc(n.title)}</strong>${n.body ? `<span>${esc(n.body)}</span>` : ''}<small>${timeAgo(n.created_at)}</small></button></li>`).join('')}</ul>` : '<div class="empty">Nog geen meldingen.</div>'}
    <div class="dlg-foot">${unread ? '<button type="button" class="btn" data-readall>Alles gelezen</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-close>Sluiten</button></div>`, {
    onReady(dlg) {
      dlg.addEventListener('click', async ev => {
        const p = ev.target.closest('[data-push]');
        if (p) { p.disabled = true; try { await enablePush(); toast('Pushmeldingen staan aan'); dlg.close(); } catch (e) { toast(errMsg(e), 'error'); p.disabled = false; } return; }
        const pt = ev.target.closest('[data-pushtest]');
        if (pt) { pt.disabled = true; try { await syncPush(); await store.pushTest(); toast('Testmelding verstuurd. Binnen een paar seconden zou hij op je scherm moeten verschijnen; app even sluiten helpt.'); } catch (e) { toast(errMsg(e), 'error'); } pt.disabled = false; return; }
        if (ev.target.closest('[data-readall]')) { await store.markRead(null); dlg.close(); refreshBadge(); return; }
        const n = ev.target.closest('[data-nid]');
        if (n) { await store.markRead([n.dataset.nid]); dlg.close(); if (n.dataset.nview) openView(n.dataset.nview); else refreshBadge(); }
      });
    },
    onSubmit() {},
  });
}

// "aanvragen:ruilen" → tabblad + subtabblad
function openView(v) {
  if (v === 'mededelingen') v = isMgr() ? 'overzicht' : 'mijn';
  const [view, sub, arg] = String(v).split(':');
  if (!canView(view)) return refreshBadge();
  if (sub) S.reqTab = sub;
  if (arg) S.repDate = arg;
  go(view);
}

/* ================= Ruilen (medewerker) ================= */
function swapDialog(myShifts, emps, allShifts, preselect, swaps = []) {
  const today = todayIso();
  const busy = new Set(swaps.filter(w => ['open', 'accepted'].includes(w.status)).flatMap(w => [w.shift_id, w.swap_shift_id]).filter(Boolean));
  const now = new Date();
  const all = myShifts.filter(s => s.date >= today && shiftWindow(s)[0] > now);   // alleen diensten die nog niet begonnen zijn
  const mine = all.filter(s => !busy.has(s.id));
  if (!all.length) return toast('Je hebt geen komende diensten om te ruilen');
  if (!mine.length) return toast('Voor al je komende diensten loopt al een ruilverzoek');
  if (preselect && busy.has(preselect)) return toast('Voor deze dienst loopt al een ruilverzoek');
  const colleagues = emps.filter(e => e.id !== S.me.id && e.active !== false);
  const theirs = id => allShifts.filter(s => s.employee_id === id && s.published && s.date >= today && shiftWindow(s)[0] > now && !busy.has(s.id));
  const opt = s => `${fmtShort(s.date)} ${hm(s.start_time)}–${hm(s.end_time)}${s.position ? ' · ' + s.position : ''}`;
  openDialog('Dienst ruilen of overdragen', `
    <label class="field">Welke dienst?<select name="shift_id">${all.map(s => `<option value="${s.id}" ${s.id === preselect ? 'selected' : ''} ${busy.has(s.id) ? 'disabled' : ''}>${esc(opt(s))}${busy.has(s.id) ? ' — verzoek loopt al' : ''}</option>`).join('')}</select></label>
    <label class="field">Aan wie?<select name="to"><option value="">Iedereen — wie het eerst reageert</option>${colleagues.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></label>
    <label class="field" data-swapwrap hidden>In ruil voor (optioneel)<select name="swap_shift_id"><option value="">Niets — alleen overdragen</option></select></label>
    <label class="field">Toelichting<input name="note" placeholder="Bijv. verjaardag, tentamen"></label>
    <p class="hint">${CFG.swapNeedsApproval === false ? 'Zodra je collega accepteert, verandert het rooster.' : 'Je collega moet accepteren; daarna keurt een shiftleader of de directie het goed. Pas dan verandert het rooster.'}</p>
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Versturen</button></div>`, {
    onReady(dlg) {
      const f = $('form', dlg), wrap = $('[data-swapwrap]', dlg);
      f.to.onchange = () => {
        const list = f.to.value ? theirs(f.to.value) : [];
        wrap.hidden = !f.to.value;
        const nm = (colleagues.find(e => e.id === f.to.value)?.name || '').split(' ')[0];
        f.swap_shift_id.innerHTML = '<option value="">Niets — alleen overdragen</option>' + (list.length ? list.map(s => `<option value="${s.id}">${esc(opt(s))}</option>`).join('') : `<option disabled>${esc(nm)} heeft geen komende diensten om te ruilen</option>`);
      };
    },
    async onSubmit(fd) {
      await store.swapOffer({ shift_id: fd.get('shift_id'), to_employee: fd.get('to') || null, swap_shift_id: fd.get('swap_shift_id') || null, note: fd.get('note') });
      toast(fd.get('to') ? 'Verzoek verstuurd naar je collega' : 'Dienst aangeboden aan het team'); rerender();
    },
  });
}

async function viewDiensten(el) {
  const today = todayIso();
  const [shifts, apps, swaps, emps0, reqs0] = await Promise.all([store.shifts(iso(addDays(new Date(), -14)), iso(addDays(new Date(), 90))), store.applications(), store.swaps(), store.employees(), store.requests().catch(() => [])]);
  const emps = sortEmps(emps0);
  // eigen verlofaanvragen die nog lopen of eraan komen (ziek hoort hier niet bij)
  const myReqs = reqs0.filter(r => r.employee_id === S.me.id && r.type !== 'ziek' && r.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 8);
  const reqCard = r => `<article class="card req tapable" data-myreq="${r.id}" role="button" tabindex="0"><div class="req-head"><strong>${esc(REQ[r.type])}</strong><span class="status ${r.cancel_asked_at ? 'pending' : r.status}">${r.cancel_asked_at ? 'Intrekken gevraagd' : stLabel(r)}</span></div><p class="dates">${reqDates(r)}</p></article>`;
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const sh = id => shifts.find(s => s.id === id);
  const fn = id => (byId[id]?.name || '').split(' ')[0] || 'Collega';
  const L = s => (s ? `${fmtShort(s.date)} · ${hm(s.start_time)}–${hm(s.end_time)}${s.position ? ' · ' + esc(s.position) : ''}` : 'Dienst');
  const workDay = ds => shifts.find(s => s.employee_id === S.me.id && s.date === ds && s.published);
  const open = shifts.filter(s => !s.employee_id && s.published && s.date >= today);
  const myApp = id => apps.find(a => a.shift_id === id && a.employee_id === S.me.id);
  const incoming = swaps.filter(w => w.status === 'open' && w.from_employee !== S.me.id && (!w.to_employee || w.to_employee === S.me.id) && sh(w.shift_id)?.date >= today);
  const mine = swaps.filter(w => (w.from_employee === S.me.id || w.taken_by === S.me.id) && w.status !== 'cancelled').slice(0, 12);
  const myShifts = shifts.filter(s => s.employee_id === S.me.id && s.published);
  // shiftleader: ruilen die op goedkeuring wachten (niet de eigen ruil)
  const toApprove = canPlan() && !isMgr() ? swaps.filter(w => w.status === 'accepted' && ![w.from_employee, w.taken_by].includes(S.me.id) && sh(w.shift_id)?.date >= today) : [];
  const apCard = w => {
    const s = sh(w.shift_id), s2 = w.swap_shift_id ? sh(w.swap_shift_id) : null;
    const clash = s && shifts.find(x => x.employee_id === w.taken_by && x.date === s.date && x.id !== w.swap_shift_id);
    return `<article class="card req"><div class="req-head"><strong>${esc(fn(w.from_employee))} → ${esc(fn(w.taken_by))}</strong><span class="status pending">${w.swap_shift_id ? 'Ruil' : 'Overname'}</span></div>
      <p class="dates">${L(s)}</p>${s2 ? `<p class="note">Tegen: ${L(s2)}</p>` : ''}${w.note ? `<p class="note">“${esc(w.note)}”</p>` : ''}
      ${clash ? `<p class="conflict">${ico('alert')}${esc(fn(w.taken_by))} werkt die dag al ${hm(clash.start_time)}–${hm(clash.end_time)}.</p>` : ''}
      <div class="req-actions"><button class="btn sm ok" data-swapok="${w.id}">Goedkeuren</button><button class="btn sm danger" data-swapno="${w.id}">Afwijzen</button></div></article>`;
  };

  const openCard = s => {
    const a = myApp(s.id), clash = workDay(s.date);
    return `<article class="card req"><div class="req-head"><strong>${L(s)}</strong>${a ? `<span class="status ${a.status === 'pending' ? 'pending' : a.status === 'accepted' ? 'approved' : 'rejected'}">${{ pending: 'Aangemeld', accepted: 'Van jou', rejected: 'Niet gekregen' }[a.status]}</span>` : ''}</div>
      ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}${clash ? `<p class="conflict">Je werkt die dag al ${hm(clash.start_time)}–${hm(clash.end_time)}.</p>` : ''}
      <div class="req-actions">${!a || a.status === 'rejected' ? `<button class="btn sm primary" data-apply="${s.id}">Aanmelden</button>` : a.status === 'pending' ? `<button class="btn sm" data-withdraw="${s.id}">Afmelden</button><span class="hint">De directie kiest wie de dienst krijgt.</span>` : ''}</div></article>`;
  };
  const inCard = w => {
    const s = sh(w.shift_id), s2 = w.swap_shift_id ? sh(w.swap_shift_id) : null, clash = s && workDay(s.date);
    return `<article class="card req"><div class="req-head"><span class="dot" style="background:${esc(byId[w.from_employee]?.color || COLORS[0])};margin:0"></span><strong>${esc(fn(w.from_employee))} ${s2 ? 'wil ruilen' : w.to_employee ? 'vraagt jou' : 'biedt aan'}</strong></div>
      <p class="dates">${L(s)}</p>${s2 ? `<p class="note">In ruil voor jouw dienst: <strong>${L(s2)}</strong></p>` : ''}${w.note ? `<p class="note">“${esc(w.note)}”</p>` : ''}
      ${clash && !s2 ? `<p class="conflict">Je werkt die dag al ${hm(clash.start_time)}–${hm(clash.end_time)}. Dan werk je die dag ${fmtH(shiftHours(clash) + shiftHours(s))}.</p>` : ''}
      <div class="req-actions"><button class="btn sm ok" data-accept="${w.id}">${s2 ? 'Ruil accepteren' : 'Overnemen'}</button>${w.to_employee ? `<button class="btn sm danger" data-decline="${w.id}">Weigeren</button>` : ''}</div></article>`;
  };
  const myCard = w => {
    const s = sh(w.shift_id), s2 = w.swap_shift_id ? sh(w.swap_shift_id) : null, own = w.from_employee === S.me.id;
    const who = own ? (w.taken_by ? fn(w.taken_by) : w.to_employee ? fn(w.to_employee) : 'iedereen') : fn(w.from_employee);
    const st = w.status === 'accepted' && !own ? 'Je neemt over · wacht op goedkeuring' : SWAPST[w.status];
    return `<article class="card req"><div class="req-head"><strong>${own ? (s2 ? 'Ruilen met ' : 'Aangeboden aan ') + esc(who) : 'Overnemen van ' + esc(who)}</strong><span class="status ${w.status === 'approved' ? 'approved' : ['rejected', 'cancelled'].includes(w.status) ? 'rejected' : 'pending'}">${esc(st)}</span></div>
      <p class="dates">${L(s)}</p>${s2 ? `<p class="note">Tegen: ${L(s2)}</p>` : ''}${w.manager_note ? `<p class="reply"><strong>Directie:</strong> ${esc(w.manager_note)}</p>` : ''}
      ${own && ['open', 'accepted'].includes(w.status) ? `<div class="req-actions"><button class="btn sm danger" data-cancel="${w.id}">Intrekken</button></div>` : ''}</article>`;
  };

  el.innerHTML = `
    ${isMgr() ? '' : segTabs('diensten')}
    <div class="page-head"><div><h1>Open</h1><p>Open diensten, ruilen en overnemen.</p></div>
      <button class="btn primary" data-newswap>${ico('swap')}Dienst ruilen of overdragen</button></div>
    ${toApprove.length ? `<section class="sect"><h2>Ruilen ter goedkeuring <span class="muted">(${toApprove.length})</span></h2><div class="reqs">${toApprove.map(apCard).join('')}</div></section>` : ''}
    <section class="sect"><h2>Open diensten <span class="muted">(${open.length})</span></h2>
      ${open.length ? `<div class="reqs">${open.map(openCard).join('')}</div>` : '<div class="card empty">Er zijn nu geen open diensten.</div>'}</section>
    <section class="sect"><h2>Aangeboden door collega's <span class="muted">(${incoming.length})</span></h2>
      ${incoming.length ? `<div class="reqs">${incoming.map(inCard).join('')}</div>` : '<div class="card empty">Geen verzoeken op dit moment.</div>'}</section>
    ${mine.length || myReqs.length ? `<section class="sect"><h2>Mijn verzoeken <span class="muted">(${mine.length + myReqs.length})</span></h2><div class="reqs">${myReqs.map(reqCard).join('')}${mine.map(myCard).join('')}</div></section>` : ''}
    ${isMgr() ? '' : `<button type="button" class="fab" data-fab aria-label="Nieuw verzoek" title="Nieuw verzoek">${ico('plus')}</button>`}`;

  const newSwap = () => {
    // geen komende diensten: uitleggen in plaats van een knop die niets doet
    if (!myShifts.some(s => s.date >= today)) return toast('Je hebt nog geen komende diensten om te ruilen. Zodra je bent ingepland, kun je hier een dienst ruilen of overdragen.');
    return swapDialog(myShifts, emps, shifts, null, swaps);
  };
  el.onclick = async ev => {
    const mr = ev.target.closest('[data-myreq]'); if (mr) { const r = myReqs.find(x => x.id === mr.dataset.myreq); if (r) S.flashReq = r.start_date + r.type; return go('aanvragen'); }
    const t = ev.target.closest('button'); if (!t) return;
    if (t.matches('[data-fab]')) return openDialog('Nieuw verzoek', `<div class="fabmenu">
        <button type="button" class="card lhome" data-fabvrij><span><strong>${ico('sun')}Vrij vragen</strong><small>Vakantie, een vrije dag of een paar uur</small></span><span class="chev">›</span></button>
        <button type="button" class="card lhome" data-fabswap><span><strong>${ico('swap')}Dienst aanbieden</strong><small>Ruilen met een collega of je dienst overdragen</small></span><span class="chev">›</span></button></div>`, {
      onReady(dlg) {
        $('[data-fabvrij]', dlg).onclick = () => { dlg.close(); S.newReq = true; go('aanvragen'); };
        $('[data-fabswap]', dlg).onclick = () => { dlg.close(); newSwap(); };
      } });
    try {
      if (t.matches('[data-newswap]')) return newSwap();
      if (t.dataset.apply) { await store.openApply(t.dataset.apply); toast('Aangemeld — de directie laat het weten'); return rerender(); }
      if (t.dataset.withdraw) { await store.openWithdraw(t.dataset.withdraw); toast('Afgemeld'); return rerender(); }
      if (t.dataset.accept) {
        const w0 = (swaps || []).find(x => x.id === t.dataset.accept), s0 = w0 && (shifts || []).find(x => x.id === w0.shift_id);
        const ov = s0 && (shifts || []).find(x => x.employee_id === S.me.id && x.id !== w0.swap_shift_id && shiftWindow(x)[0] < shiftWindow(s0)[1] && shiftWindow(s0)[0] < shiftWindow(x)[1]);
        if (ov) return toast(`Dat kan niet: je werkt dan zelf al van ${hm(ov.start_time)} tot ${hm(ov.end_time)}.`, 'error');
        if (!await ask(s0 ? `Wil je de dienst van ${fmtShort(s0.date)}, ${hm(s0.start_time)} – ${hm(s0.end_time)} overnemen?` : 'Wil je deze dienst overnemen?', 'Ja, overnemen')) return;
        await store.swapRespond(t.dataset.accept, true);
        const needOk = (await store.settings().catch(() => ({}))).swap_needs_approval !== false;
        toast(needOk ? 'Gelukt. De dienst is van jou zodra de leiding het goedkeurt.' : 'Gelukt. De dienst staat nu in jouw rooster.'); return rerender();
      }
      if (t.dataset.decline) { await store.swapRespond(t.dataset.decline, false); toast('Geweigerd'); return rerender(); }
      if (t.dataset.swapok) { await store.swapDecide(t.dataset.swapok, true, null); toast('Ruil goedgekeurd — rooster aangepast'); return rerender(); }
      if (t.dataset.swapno) { if (!await ask('Deze ruil afwijzen? Beide collega\'s krijgen een melding.', 'Afwijzen')) return; await store.swapDecide(t.dataset.swapno, false, null); toast('Ruil afgewezen'); return rerender(); }
      if (t.dataset.cancel) { if (!await ask('Dit verzoek intrekken?')) return; await store.swapCancel(t.dataset.cancel); toast('Ingetrokken'); return rerender(); }
    } catch (e) { toast(errMsg(e), 'error'); }
  };
}

/* ================= Beschikbaarheid (medewerker) ================= */
async function viewBeschikbaar(el) {
  if (!isFlex(S.me)) {
    el.innerHTML = `${isMgr() ? '' : segTabs('beschikbaar')}<div class="page-head"><div><h1>Beschikbaarheid</h1></div></div>
      <div class="card pad"><p style="margin-top:0">Met een vast contract werk je volgens het rooster; je geeft geen beschikbaarheid door.</p>
      <p class="hint">Kun je een keer niet? Vraag dan vrij of verlof aan, dan beslist de leiding.</p>
      <button class="btn primary" data-govrij>Vrij aanvragen</button></div>`;
    $('[data-govrij]', el).onclick = () => go('aanvragen');
    return;
  }
  S.avWeek ||= addDays(mondayOf(new Date()), 7);
  const mon = S.avWeek, from = iso(mon), to = iso(addDays(mon, 6));
  const [av, prevAv, shifts] = await Promise.all([store.availability(from, to), store.availability(iso(addDays(mon, -7)), iso(addDays(mon, -1))), store.shifts(from, to)]);
  const mineAv = av.filter(a => a.employee_id === S.me.id);
  const get = ds => mineAv.find(a => a.date === ds);
  const wl = weekLabel(mon);
  const filled = mineAv.length;
  // per dag: schuifje aan = beschikbaar van/tot, uit = niet beschikbaar
  const AVT = { hele_dag: ['11:00', '00:00'], ochtend: ['11:00', '20:00'], middag: ['13:00', '22:00'], avond: ['16:00', '00:00'] };
  const QUICK = [['hele_dag', 'Hele dag'], ['ochtend', '11–20'], ['middag', '13–22'], ['avond', '16–sluit']];
  const timesOf = a => (a?.kind === 'tijden' ? [hm(a.from_time), hm(a.to_time)] : AVT[a?.kind] || ['', '']);
  const rows = [...Array(7)].map((_, i) => {
    const d = addDays(mon, i), ds = iso(d), a = get(ds), on = !!a && a.kind !== 'niet', [tf, tt] = timesOf(a), work = shifts.find(s => s.employee_id === S.me.id && s.date === ds);
    return `<div class="avday ${on ? 'on' : ''}" data-avday="${i}" data-kind="${on && AVT[a.kind] ? a.kind : ''}" ${a ? 'data-had="1"' : ''}>
      <label class="avsw"><input type="checkbox" name="on-${i}" ${on ? 'checked' : ''} aria-label="${DAGL[i]} beschikbaar"><span class="sw" aria-hidden="true"></span></label>
      <div class="avdn"><b>${DAGL[i]}</b><small>${d.getDate()} ${fmt(d, { month: 'short' })}${a ? '' : ' · nog leeg'}</small></div>
      <div class="avvt"><label><span>Van</span><input class="input" type="time" name="f-${i}" step="900" value="${esc(on ? tf : '')}" ${on ? '' : 'disabled'} aria-label="Beschikbaar vanaf ${DAGL[i]}"></label><label><span>Tot</span><input class="input" type="time" name="t-${i}" step="900" value="${esc(on ? tt : '')}" ${on ? '' : 'disabled'} aria-label="Beschikbaar tot ${DAGL[i]}"></label></div>
      <button type="button" class="avnb ${a?.note ? 'has' : ''}" data-addnote="${i}" aria-label="Opmerking ${DAGL[i]}" title="Opmerking">${ico('chat')}</button>
      <div class="avquick" ${on ? '' : 'hidden'}>${QUICK.map(([k, l]) => `<button type="button" class="qk" data-q="${i}|${k}">${l}</button>`).join('')}</div>
      <textarea class="input avnote" name="n-${i}" rows="1" maxlength="200" placeholder="Opmerking, bijv. pas vanaf 18:00" aria-label="Opmerking ${DAGL[i]}" ${a?.note ? '' : 'hidden'}>${esc(a?.note || '')}</textarea>
      ${work ? `<small class="hint avwork">Ingepland: ${hm(work.start_time)}–${hm(work.end_time)}</small>` : ''}</div>`;
  }).join('');
  const avDl = addDays(mon, -7), avLate = iso(avDl) < todayIso();
  const avTop = canPlan() ? '' : await availHomeHTML();
  el.innerHTML = `
    ${isMgr() ? '' : segTabs('beschikbaar')}
    ${avTop}
    <div class="page-head"><div><h1>Beschikbaarheid</h1><p>Geef per week door wanneer je kunt werken. De directie ziet dit bij het plannen.</p></div>${avLate ? '' : `<span class="pill ${filled === 7 ? 'ok' : 'warn'} avdl">${filled === 7 ? '✓ doorgegeven' : `Doorgeven uiterlijk ${esc(fmt(avDl, { weekday: 'short', day: 'numeric', month: 'short' }))}`}</span>`}</div>
    <div class="toolbar"><div class="weeknav">
      <button class="btn icon" data-w="-1" aria-label="Vorige week">‹</button>
      <div class="label"><strong>${wl.title}</strong><span>${wl.sub}</span></div>
      <button class="btn icon" data-w="1" aria-label="Volgende week">›</button></div>
      <div class="actions"><button class="btn sm" data-fill="hele_dag">Hele week beschikbaar</button>${prevAv.some(a => a.employee_id === S.me.id) ? '<button class="btn sm" data-copyprev>Zelfde als vorige week</button>' : ''}</div></div>
    <p class="hint avexp">Zet het schuifje aan op dagen dat je kunt en vul de tijden in. Uit = niet beschikbaar.</p>
    <form class="card avform avform2" id="avform">${rows}
      <div class="avfoot"><span class="hint">${filled ? `✓ ${filled} van 7 dagen doorgegeven` : 'Nog niet doorgegeven'}</span><div class="actions"><button class="btn" value="repeat" title="Vult de komende 4 weken met dit patroon, alleen op dagen die nog leeg zijn"><span class="xs-hide">Ook </span>4 weken vooruit</button><button class="btn primary" value="save">Opslaan</button></div></div></form>`;
  const f = $('#avform');
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(f);
    // vaste tijden krijgen hun eigen soort (zo herkent de planning ze), al het andere is 'eigen tijden'
    // alleen via een snelknop gekozen (en daarna niet met de hand veranderd) telt als vaste dienst
    const kindOf = (i, a, b) => { const k = $(`[data-avday="${i}"]`, f).dataset.kind; return k && AVT[k] && AVT[k][0] === a && AVT[k][1] === b ? k : 'tijden'; };
    const out = [...Array(7)].map((_, i) => { const on = !!fd.get(`on-${i}`), a = fd.get(`f-${i}`) || null, b = fd.get(`t-${i}`) || null, kind = !on ? 'niet' : !a || !b || a === b ? 'tijden' : kindOf(i, a, b);
      return { date: iso(addDays(mon, i)), kind, from_time: kind === 'tijden' ? a : null, to_time: kind === 'tijden' ? b : null, note: (fd.get(`n-${i}`) || '').trim() || null }; });
    const bad = out.findIndex(r => r.kind === 'tijden' && (!r.from_time || !r.to_time || r.from_time === r.to_time));
    if (bad >= 0) { toast(`Vul bij ${DAG[bad].toLowerCase()} ${addDays(mon, bad).getDate()} een begin- en eindtijd in`, 'error'); $(`[name="f-${bad}"]`, f)?.focus(); return; }
    // dagen die nog leeg waren en niet zijn aangeraakt: eerst vragen of ze echt 'niet beschikbaar' zijn
    const leeg = [...Array(7)].map((_, i) => i).filter(i => { const r = $(`[data-avday="${i}"]`, f); return !r.dataset.had && !r.dataset.touched && !f[`on-${i}`].checked; });
    if (leeg.length && !await ask(`Je hebt ${leeg.map(i => DAGL[i].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' en $1')} niet aangezet. ${leeg.length === 1 ? 'Die dag wordt' : 'Die dagen worden'} opgeslagen als niet beschikbaar. Klopt dat?`, 'Ja, opslaan')) return;
    try {
      await store.saveAvailability(out);
      if (ev.submitter?.value === 'repeat') {
        // vaste week: de komende 4 weken alleen de lege dagen invullen (wat je al doorgaf blijft staan)
        const later = await store.availability(iso(addDays(mon, 7)), iso(addDays(mon, 34)));
        let n = 0;
        for (let w = 1; w <= 4; w++) {
          const rows = out.filter(r => r.kind).map(r => ({ ...r, date: iso(addDays(parse(r.date), 7 * w)) }))
            .filter(r => !later.some(a => a.employee_id === S.me.id && a.date === r.date));
          if (rows.length) { await store.saveAvailability(rows); n += rows.length; }
        }
        toast(`Opgeslagen en ${n} dag${n === 1 ? '' : 'en'} in de komende 4 weken ingevuld`);
      } else toast('Beschikbaarheid opgeslagen');
      rerender();
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const setDay = (i, on, k) => {
    const row = $(`[data-avday="${i}"]`, f), cb = f[`on-${i}`], fi = f[`f-${i}`], ti = f[`t-${i}`];
    row.dataset.touched = '1';
    cb.checked = on; row.classList.toggle('on', on); fi.disabled = ti.disabled = !on; $('.avquick', row).hidden = !on;
    if (!on) { fi.value = ti.value = ''; row.dataset.kind = ''; return; }
    if (k && AVT[k]) { [fi.value, ti.value] = AVT[k]; row.dataset.kind = k; }
    else if (!fi.value || !ti.value) { [fi.value, ti.value] = AVT.hele_dag; row.dataset.kind = 'hele_dag'; }
  };
  f.addEventListener('change', ev => { const m = ev.target.name?.match(/^on-(\d)$/); if (m) setDay(Number(m[1]), ev.target.checked); });
  // tijden met de hand aangepast: dan zijn het eigen tijden
  f.addEventListener('input', ev => {
    const m = ev.target.name?.match(/^([ftn])-(\d)$/); if (!m) return;
    const row = $(`[data-avday="${m[2]}"]`, f); row.dataset.touched = '1';
    if (m[1] === 'n') $('.avnb', row).classList.toggle('has', !!ev.target.value.trim()); else row.dataset.kind = '';
  });
  el.onclick = ev => {
    const aw = ev.target.closest('[data-avweek]'); if (aw) { S.avWeek = parse(aw.dataset.avweek); return rerender(); }
    const an = ev.target.closest('[data-addnote]'); if (an) { const inp = f[`n-${an.dataset.addnote}`]; if (inp.hidden || inp.value.trim()) { inp.hidden = false; inp.focus(); } else inp.hidden = true; return; }
    const q = ev.target.closest('[data-q]'); if (q) { const [i, k] = q.dataset.q.split('|'); return setDay(Number(i), true, k); }
    const w = ev.target.closest('[data-w]'); if (w) { S.avWeek = addDays(S.avWeek, 7 * Number(w.dataset.w)); return rerender(); }
    const fill = ev.target.closest('[data-fill]'); if (fill) { [...Array(7)].forEach((_, i) => setDay(i, true, fill.dataset.fill)); return toast('Ingevuld — vergeet niet op te slaan'); }
    if (ev.target.closest('[data-copyprev]')) {
      prevAv.filter(a => a.employee_id === S.me.id).forEach(a => { const i = dayIdx(parse(a.date)); if (a.kind === 'niet') setDay(i, false); else { setDay(i, true, a.kind); if (a.kind === 'tijden') { f[`f-${i}`].value = hm(a.from_time) || ''; f[`t-${i}`].value = hm(a.to_time) || ''; $(`[data-avday="${i}"]`, f).dataset.kind = ''; } } if (a.note) { f[`n-${i}`].value = a.note; f[`n-${i}`].hidden = false; $(`[data-avday="${i}"] .avnb`, f).classList.add('has'); } });
      return toast('Overgenomen van vorige week — vergeet niet op te slaan');
    }
  };
}

/* ================= Directie: aanvragen-subtabs ================= */
async function mgrCounts() {
  const [reqs, swaps, apps, open] = await Promise.all([store.requests(), store.swaps(), store.applications(), store.shifts(todayIso(), iso(addDays(new Date(), 120)))]);
  const openIds = new Set(open.filter(s => !s.employee_id).map(s => s.id));
  return {
    verlof: reqs.filter(r => r.status === 'pending' || (r.status === 'approved' && r.cancel_asked_at)).length,
    ruilen: swaps.filter(w => w.status === 'accepted').length,
    open: new Set(apps.filter(a => a.status === 'pending' && openIds.has(a.shift_id)).map(a => a.shift_id)).size,
  };
}
async function reqTabsHTML() {
  const c = await mgrCounts();
  return `<div class="subtabs">${[['verlof', 'Verlof', c.verlof], ['ruilen', 'Ruilen', c.ruilen], ['open', 'Open', c.open], ['beschikbaar', 'Beschikbaar', 0]].map(([k, l, n]) => `<button data-rt="${k}" class="${S.reqTab === k ? 'active' : ''}">${l}${n ? ` <span class="count">${n}</span>` : ''}</button>`).join('')}</div>`;
}
function rtClick(ev) { const b = ev.target.closest('[data-rt]'); if (b) { S.reqTab = b.dataset.rt; rerender(); return true; } return false; }

async function viewSwapsMgr(el) {
  const [swaps, emps, st] = await Promise.all([store.swaps(), store.employees(), store.settings()]);
  const ids = [...new Set(swaps.flatMap(w => [w.shift_id, w.swap_shift_id]).filter(Boolean))];
  const shifts = ids.length ? await store.shifts(iso(addDays(new Date(), -60)), iso(addDays(new Date(), 120))) : [];
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const sh = id => shifts.find(s => s.id === id);
  const fn = id => byId[id]?.name || '—';
  const L = s => (s ? `${fmtShort(s.date)} · ${hm(s.start_time)}–${hm(s.end_time)}${s.position ? ' · ' + esc(s.position) : ''}` : 'Dienst');
  S.swFilter ||= 'todo';
  const list = S.swFilter === 'todo' ? swaps.filter(w => ['open', 'accepted'].includes(w.status)) : swaps;
  el.innerHTML = `
    <div class="page-head"><div><h1>Aanvragen</h1><p>Diensten die medewerkers onderling ruilen of overdragen.</p></div></div>
    ${await reqTabsHTML()}
    <div class="toolbar"><div class="filters"><button data-swf="todo" class="${S.swFilter === 'todo' ? 'active' : ''}">Lopend</button><button data-swf="all" class="${S.swFilter === 'all' ? 'active' : ''}">Alles</button></div>
      <label class="check small"><input type="checkbox" data-needapp ${st.swap_needs_approval !== false ? 'checked' : ''}> Ruilen moet door de leiding (directie of shiftleader) worden goedgekeurd</label></div>
    ${list.length ? `<div class="reqs">${list.map(w => {
      const s = sh(w.shift_id), s2 = w.swap_shift_id ? sh(w.swap_shift_id) : null, taker = w.taken_by || w.to_employee;
      const clash = taker && s && shifts.find(x => x.employee_id === taker && x.date === s.date && x.id !== w.swap_shift_id);
      return `<article class="card req"><div class="req-head"><strong>${esc(fn(w.from_employee))} → ${taker ? esc(fn(taker)) : '<span class="muted">iedereen</span>'}</strong><span class="badge">${s2 ? 'Ruil' : 'Overdragen'}</span><span class="status ${w.status === 'approved' ? 'approved' : ['rejected', 'cancelled'].includes(w.status) ? 'rejected' : 'pending'}">${SWAPST[w.status]}</span></div>
        <p class="dates">${L(s)}</p>${s2 ? `<p class="note">Tegen: ${L(s2)}</p>` : ''}${w.note ? `<p class="note">“${esc(w.note)}”</p>` : ''}
        ${clash ? `<p class="conflict">${ico('alert')}${esc(fn(taker))} werkt die dag al ${hm(clash.start_time)}–${hm(clash.end_time)}.</p>` : ''}
        ${w.manager_note ? `<p class="reply"><strong>Notitie:</strong> ${esc(w.manager_note)}</p>` : ''}
        ${w.status === 'accepted' ? `<div class="req-actions"><button class="btn sm ok" data-swok="${w.id}">Goedkeuren</button><button class="btn sm danger" data-swno="${w.id}">Afwijzen</button></div>` : ''}</article>`;
    }).join('')}</div>` : `<div class="card empty">${S.swFilter === 'todo' ? 'Geen lopende ruilverzoeken.' : 'Nog geen ruilverzoeken.'}</div>`}`;
  el.onclick = async ev => {
    if (rtClick(ev)) return;
    const f = ev.target.closest('[data-swf]'); if (f) { S.swFilter = f.dataset.swf; return rerender(); }
    try {
      const ok = ev.target.closest('[data-swok]'); if (ok) { await store.swapDecide(ok.dataset.swok, true, null); toast('Ruil goedgekeurd — rooster aangepast'); return rerender(); }
    } catch (e) { return toast(errMsg(e), 'error'); }
    const no = ev.target.closest('[data-swno]');
    if (no) openDialog('Ruil afwijzen', `<label class="field">Reden (beide medewerkers zien dit)<input name="note" placeholder="Bijv. onvoldoende ervaring achter de bar"></label><div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn danger" value="save">Afwijzen</button></div>`, {
      async onSubmit(fd) { await store.swapDecide(no.dataset.swno, false, fd.get('note').trim()); toast('Ruil afgewezen'); rerender(); } });
  };
  el.onchange = async ev => { if (ev.target.matches('[data-needapp]')) { await store.saveSettings({ swap_needs_approval: ev.target.checked }); toast(ev.target.checked ? 'Ruilen vraagt nu goedkeuring' : 'Ruilen gaat nu direct door na akkoord collega'); } };
}

async function viewOpenMgr(el) {
  const today = todayIso(), to = iso(addDays(new Date(), 120));
  const [shifts, apps, emps0, av, reqsO] = await Promise.all([store.shifts(today, to), store.applications(), store.employees(), store.availability(today, to), store.requests()]);
  const emps = sortEmps(emps0);
  const onLeaveO = (emp, ds, sh) => reqsO.some(r => r.status === 'approved' && r.employee_id === emp && r.start_date <= ds && r.end_date >= ds && lvHits(r, sh?.start_time, sh?.end_time));
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const open = shifts.filter(s => !s.employee_id);
  const weekHours = (emp, ds) => { const m = iso(mondayOf(parse(ds))), e = iso(addDays(parse(m), 6)); return shifts.filter(s => s.employee_id === emp && s.date >= m && s.date <= e).reduce((t, s) => t + shiftHours(s), 0); };
  el.innerHTML = `
    <div class="page-head"><div><h1>Aanvragen</h1><p>Open diensten en wie zich heeft aangemeld.</p></div><button class="btn primary" data-newopen>+ Open dienst</button></div>
    ${await reqTabsHTML()}
    ${open.length ? `<div class="reqs">${open.map(s => {
      const list = apps.filter(a => a.shift_id === s.id && a.status === 'pending');
      return `<article class="card req"><div class="req-head"><strong>${fmtShort(s.date)} · ${hm(s.start_time)}–${hm(s.end_time)}</strong>${s.position ? `<span class="badge">${esc(s.position)}</span>` : ''}<span class="status ${s.published ? 'pending' : 'rejected'}">${s.published ? `${list.length} aanmelding${list.length === 1 ? '' : 'en'}` : 'Concept – nog niet zichtbaar'}</span></div>
        ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
        ${list.length ? `<ul class="applist">${list.map(a => { const e = byId[a.employee_id] || {}; const v = av.find(x => x.employee_id === a.employee_id && x.date === s.date); const h = weekHours(a.employee_id, s.date);
          return `<li><span class="dot" style="background:${esc(e.color || COLORS[0])};margin:0"></span><strong>${esc(e.name || '?')}</strong><span class="muted small">${fmtH(h)} die week${e.contract_hours ? ` / ${fmtH(Number(e.contract_hours))}` : ''}${v ? ' · ' + esc(avShort(v)) : ''}${onLeaveO(a.employee_id, s.date, s) ? ' · <strong class="neg">heeft verlof</strong>' : ''}</span><button class="btn sm ok" data-assign="${s.id}|${a.employee_id}">Toewijzen</button></li>`; }).join('')}</ul>` : s.published ? '<p class="hint">Nog niemand aangemeld.</p>' : '<p class="hint">Publiceer de week in Planning om deze dienst zichtbaar te maken.</p>'}
        <div class="req-actions"><button class="btn sm" data-editopen="${s.id}">Bewerken</button></div></article>`;
    }).join('')}</div>` : '<div class="card empty">Geen open diensten. Maak er een via <strong>+ Open dienst</strong> of in de planning (kies “Open dienst” als medewerker).</div>'}`;
  el.onclick = async ev => {
    if (rtClick(ev)) return;
    const a = ev.target.closest('[data-assign]');
    if (a) { const [sid, emp] = a.dataset.assign.split('|'); try { await store.openAssign(sid, emp); toast(`Toegewezen aan ${byId[emp]?.name.split(' ')[0]}`); rerender(); } catch (e) { toast(errMsg(e), 'error'); } return; }
    const t = CFG.diensten[0] || { start: '09:00', end: '17:00', pauze: 30 };
    if (!ev.target.closest('[data-newopen], [data-editopen]')) return;
    const [lvAll0, privO0] = await Promise.all([store.requests(), store.privates()]);
    const lvAll = lvAll0.filter(r => r.status !== 'rejected'), privO = Object.fromEntries(privO0.map(p => [p.employee_id, p]));
    if (ev.target.closest('[data-newopen]')) return shiftDialog({ employee_id: null, date: today, start_time: t.start, end_time: t.end, break_minutes: t.pauze || 0, position: '', note: '' }, emps, shifts, lvAll, av, apps, privO);
    const ed = ev.target.closest('[data-editopen]'); if (ed) return shiftDialog(open.find(s => s.id === ed.dataset.editopen), emps, shifts, lvAll, av, apps, privO);
  };
}

async function viewAvailMgr(el) {
  S.avWeek ||= addDays(mondayOf(new Date()), 7);
  const mon = S.avWeek, from = iso(mon), to = iso(addDays(mon, 6));
  const [emps0, av] = await Promise.all([store.employees(), store.availability(from, to)]);
  const emps = sortEmps(emps0).filter(e => e.active !== false && isFlex(e));   // vaste medewerkers geven geen beschikbaarheid door
  const wl = weekLabel(mon);
  const missing = emps.filter(e => e.role !== 'manager' && isFlex(e) && !av.some(a => a.employee_id === e.id));
  el.innerHTML = `
    <div class="page-head"><div><h1>Aanvragen</h1><p>Doorgegeven beschikbaarheid per week.</p></div></div>
    ${await reqTabsHTML()}
    <div class="toolbar"><div class="weeknav">
      <button class="btn icon" data-w="-1" aria-label="Vorige week">‹</button>
      <div class="label"><strong>${wl.title}</strong><span>${wl.sub}</span></div>
      <button class="btn icon" data-w="1" aria-label="Volgende week">›</button></div></div>
    ${missing.length ? `<p class="warnbox" style="margin:0 0 12px">Nog niet doorgegeven: ${missing.map(e => esc(e.name.split(' ')[0])).join(', ')}</p>` : '<p class="msg ok">Iedereen heeft zijn beschikbaarheid doorgegeven ✓</p>'}
    <div class="card table-wrap"><table class="list avtable">
      <thead><tr><th>Medewerker</th>${[...Array(7)].map((_, i) => `<th>${DAG[i]} ${addDays(mon, i).getDate()}</th>`).join('')}</tr></thead>
      <tbody>${emps.map(e => `<tr><td><div class="namecell"><span class="dot" style="background:${esc(e.color || COLORS[0])}"></span>${esc(e.name)}</div></td>${[...Array(7)].map((_, i) => { const a = av.find(x => x.employee_id === e.id && x.date === iso(addDays(mon, i))); return `<td>${a ? `<span class="av av-${a.kind}" title="${esc(a.note || '')}">${esc(avShort(a))}</span>${a.note ? `<small class="muted avn">${esc(a.note)}</small>` : ''}` : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  el.onclick = ev => { if (rtClick(ev)) return; const w = ev.target.closest('[data-w]'); if (w) { S.avWeek = addDays(S.avWeek, 7 * Number(w.dataset.w)); rerender(); } };
}

/* ================= Feestdagen & toeslag-uren ================= */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
const _fd = {};
// Gesloten dagen en extra feestdagen uit Instellingen
function specialDay(ds) { return (CFG.specialDays || []).find(x => x.date === ds) || null; }
// Aaneengesloten gesloten dagen met dezelfde omschrijving als één periode: [{ from, to, label, n }]
function closedRuns(list, from, to) {
  const days = (list || []).filter(x => x.kind === 'gesloten' && (!from || x.date >= from) && (!to || x.date <= to)).sort((a, b) => a.date.localeCompare(b.date));
  const runs = [];
  days.forEach(d => {
    const r = runs[runs.length - 1];
    if (r && r.label === d.label && iso(addDays(parse(r.to), 1)) === d.date) { r.to = d.date; r.n++; }
    else runs.push({ from: d.date, to: d.date, label: d.label, n: 1 });
  });
  return runs;
}
const runLabel = r => (r.n === 1 ? fmtLong(r.from) : `${fmtShort(r.from)} t/m ${fmtShort(r.to)}`);
function closedBanner(from, to) {
  const runs = closedRuns(CFG.specialDays, from, to);
  if (!runs.length) return '';
  return `<div class="closedbar" role="note"><strong>${ico('lock')}Gesloten</strong><span>${runs.map(r => `${esc(runLabel(r))} · ${esc(r.label)}`).join('<br>')}</span></div>`;
}
function feestdag(ds) {
  const y = Number(ds.slice(0, 4));
  if (!_fd[y]) {
    const e = easter(y);
    const kd = new Date(y, 3, 27); if (kd.getDay() === 0) kd.setDate(26);
    _fd[y] = {
      [`${y}-01-01`]: 'Nieuwjaarsdag', [iso(e)]: '1e Paasdag', [iso(addDays(e, 1))]: '2e Paasdag', [iso(kd)]: 'Koningsdag',
      [`${y}-05-05`]: 'Bevrijdingsdag', [iso(addDays(e, 39))]: 'Hemelvaartsdag', [iso(addDays(e, 49))]: '1e Pinksterdag',
      [iso(addDays(e, 50))]: '2e Pinksterdag', [`${y}-12-25`]: '1e Kerstdag', [`${y}-12-26`]: '2e Kerstdag',
      ...(CFG.extraFeestdagen || {}),
    };
  }
  const sp = specialDay(ds);
  return (sp?.kind === 'feestdag' ? sp.label : null) || _fd[y][ds] || null;
}
// Splitst een dienst in uren per toeslagcategorie (bruto, pauze niet afgetrokken)
function splitShift(s) {
  const T = Object.assign({ avondVan: '20:00', avondTot: '24:00', nachtVan: '00:00', nachtTot: '06:00' }, CFG.toeslagen || {});
  const toM = t => (t === '24:00' ? 1440 : mins(t));
  const inWin = (m, a, b) => (a <= b ? m >= a && m < b : m >= a || m < b);
  const aV = toM(T.avondVan), aT = toM(T.avondTot), nV = toM(T.nachtVan), nT = toM(T.nachtTot);
  const len = spanMin(s);
  const out = { avond: 0, nacht: 0, zondag: 0, feestdag: 0 };
  const start = mins(s.start_time);
  const d0 = parse(s.date), d1 = addDays(d0, 1);
  const info = [d0, d1].map(d => ({ sun: d.getDay() === 0, fd: !!feestdag(iso(d)) }));
  for (let i = 0; i < len; i++) {
    const abs = start + i, day = abs >= 1440 ? 1 : 0, m = abs % 1440;
    if (inWin(m, aV, aT)) out.avond++;
    if (inWin(m, nV, nT)) out.nacht++;
    if (info[day].sun) out.zondag++;
    if (info[day].fd) out.feestdag++;
  }
  for (const k in out) out[k] /= 60;
  return out;
}

/* ================= Loon, verlof en Arbeidstijdenwet ================= */
const numLoc = () => (LANG === 'en' ? 'en-GB' : 'nl-NL');   // getallen: 1.234,5 (NL) of 1,234.5 (EN)
const decS = v => (LANG === 'en' ? String(v) : String(v).replace('.', ','));
const euro = n => (n == null ? '—' : '€ ' + (Math.round(n * 100) / 100).toLocaleString(numLoc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
function ageOn(birth, ds) {
  if (!birth) return null;
  const b = parse(birth), d = parse(ds);
  let a = d.getFullYear() - b.getFullYear();
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--;
  return a;
}
// Brutoloon van een dienst: uren × uurloon + toeslag. Per minuut telt de hoogste toeslag die van toepassing is.
function costOf(sh, wage, st = {}) {
  if (!wage) return null;
  const T = Object.assign({ avondVan: '20:00', avondTot: '24:00', nachtVan: '00:00', nachtTot: '06:00' }, CFG.toeslagen || {});
  const toM = t => (t === '24:00' ? 1440 : mins(t));
  const inWin = (m, a, b) => (a <= b ? m >= a && m < b : m >= a || m < b);
  const aV = toM(T.avondVan), aT = toM(T.avondTot), nV = toM(T.nachtVan), nT = toM(T.nachtTot);
  const len = spanMin(sh);
  const net = Math.max(0, len - planBreak(sh));
  const d0 = parse(sh.date), info = [d0, addDays(d0, 1)].map(d => ({ sun: d.getDay() === 0, fd: !!feestdag(iso(d)) }));
  const start = mins(sh.start_time);
  let pctSum = 0;
  for (let i = 0; i < len; i++) {
    const abs = start + i, day = abs >= 1440 ? 1 : 0, m = abs % 1440;
    pctSum += Math.max(inWin(m, aV, aT) ? Number(st.pct_avond) || 0 : 0, inWin(m, nV, nT) ? Number(st.pct_nacht) || 0 : 0,
      info[day].sun ? Number(st.pct_zondag) || 0 : 0, info[day].fd ? Number(st.pct_feestdag) || 0 : 0);
  }
  const base = wage * net / 60;
  const toeslag = len ? wage * (pctSum / 100) / 60 * (net / len) : 0;
  return { base, toeslag, bruto: base + toeslag };
}
// Vast maandloon (bijv. directie): per kalenderdag 12/365 van het maandloon, los van de diensten
const monthly = p => Number(p?.monthly_salary) || 0;
// Welk deel van een maandloon valt in de periode: per dag 1/(dagen in die maand)
function monthParts(from, to) { let t = 0; for (let d = parse(from), e = parse(to); d <= e; d = addDays(d, 1)) t += 1 / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return t; }
let INACTIVE = new Set();   // wie uit dienst is, telt niet mee in het vaste maandloon (bijgewerkt bij elke medewerkerslijst)
const vastBruto = (privs, days = 1) => Object.values(privs || {}).reduce((t, p) => t + (INACTIVE.has(p.employee_id) ? 0 : monthly(p)), 0) * 12 / 365 * days;
// Kosten van de vaste maandlonen; per persoon met of zonder vakantiegeld
const vastKosten = (privs, days, st) => Object.values(privs || {}).reduce((t, p) => t + (INACTIVE.has(p.employee_id) || !monthly(p) ? 0 : loonkosten(monthly(p) * 12 / 365 * days, st, p.no_holiday_pay).totaal), 0);
// Loonkosten: bruto + vakantiegeld + werkgeverslasten (indicatie)
// Kosten en kerngetallen voor een lijst diensten (gepland of gewerkt)
function kpiOf(list, privs, st, omzet, fixedDays = 0) {
  const hours = list.reduce((t, x) => t + shiftHours(x), 0);
  let cost = fixedDays ? vastKosten(privs, fixedDays, st) : 0, noWage = 0, costHours = 0;
  list.forEach(x => { if (!x.employee_id) return; const w = Number(privs[x.employee_id]?.hourly_wage); const c = costOf(x, w, st); if (c) { cost += loonkosten(c.bruto, st, privs[x.employee_id]?.no_holiday_pay).totaal; costHours += shiftHours(x); } else if (monthly(privs[x.employee_id])) costHours += shiftHours(x); else noWage++; });
  return { hours, cost, noWage, omzet: omzet || 0, pct: omzet ? cost / omzet * 100 : null, prod: omzet && hours ? omzet / hours : null, perHour: costHours ? cost / costHours : null };
}
// Kerngetallen uit de totalen van de server (shiftleaders: geen lonen in de browser)
// Dagregels '*' zonder bedrag: minder dan 3 mensen met loon, dan zou je iemands loon kunnen afleiden
function kpiAgg(rows, omzet, revOf) {
  const sum = k => rows.reduce((t, r) => t + (Number(r[k]) || 0), 0), hours = sum('hours'), ch = sum('cost_hours');
  const stars = rows.filter(r => r.pos === '*'), hidden = stars.filter(r => r.cost == null).length;
  const cost = stars.length && hidden === stars.length ? null : sum('cost');
  // dagen zonder zichtbaar bedrag tellen niet mee in de omzet, anders lijkt het percentage te gunstig
  const omzetAll = omzet;
  if (hidden && revOf) omzet = [...new Set(stars.filter(r => r.cost != null).map(r => r.date))].reduce((t, d) => t + (Number(revOf(d)) || 0), 0);
  return { hours, cost, hidden, noWage: sum('no_wage'), omzet: omzet || 0, pct: omzet && cost != null ? cost / omzet * 100 : null, prod: omzetAll && hours ? omzetAll / hours : null, perHour: ch && cost != null ? cost / ch : null };
}
// Zelfde uitkomst als team_costs() in de database (gebruikt door de demo)
function teamCostsOf(db, from, to) {
  const st = db.settings || {}, privs = db.private || {}, emp = Object.fromEntries(db.employees.map(e => [e.id, e])), out = {};
  // shiftleader: één gemiddeld uurloon (van minstens 3 mensen), zodat er geen persoonlijk loon uit af te leiden valt
  const waged = db.employees.filter(e => e.active !== false && Number(privs[e.id]?.hourly_wage) > 0).map(e => Number(privs[e.id].hourly_wage));
  const avgW = waged.length >= 3 ? waged.reduce((a, b) => a + b, 0) / waged.length : 0;
  const add = (kind, x, pos, draft = false) => {   // draft: conceptdienst, voor de shiftleader zonder bedrag (net als de server)
    const w0 = Number(privs[x.employee_id]?.hourly_wage), w = isMgr() ? w0 : w0 > 0 ? avgW : 0, c = draft ? null : costOf(x, w, st), h = shiftHours(x), key = x.date + '|' + kind + '|' + pos;
    const r = (out[key] ||= { date: x.date, kind, pos, hours: 0, cost: 0, cost_hours: 0, no_wage: 0, emps: new Set() });
    r.hours += h; if (c) { r.cost += loonkosten(c.bruto, st, isMgr() && privs[x.employee_id]?.no_holiday_pay).totaal; r.cost_hours += h; r.emps.add(x.employee_id); } else r.no_wage++;
  };
  db.shifts.filter(x => x.employee_id && x.date >= from && x.date <= to).forEach(x => add('plan', x, x.position || emp[x.employee_id]?.position || 'Overig', !isMgr() && !x.published));
  const a = new Date(parse(from)).toISOString(), b = addDays(parse(to), 1).toISOString();
  db.entries.filter(e => e.clock_out && e.status !== 'rejected' && e.clock_in >= a && e.clock_in < b).forEach(e => {
    const sh = matchShift(e, db.shifts), x = entryAsShift(e, sh, st);
    add('work', x, x.position || emp[e.employee_id]?.position || 'Overig');
  });
  const rows = Object.values(out);
  if (isMgr()) return rows.map(({ emps, ...r }) => r);
  // shiftleader: per functie alleen uren, per dag een totaal (vanaf 3 mensen met loon) — net als de server
  const day = {};
  rows.forEach(r => { const d = (day[r.date + '|' + r.kind] ||= { date: r.date, kind: r.kind, pos: '*', hours: 0, cost: 0, cost_hours: 0, no_wage: 0, emps: new Set() }); d.cost += r.cost; d.cost_hours += r.cost_hours; r.emps.forEach(x => d.emps.add(x)); });
  return [...rows.map(r => ({ date: r.date, kind: r.kind, pos: r.pos, hours: r.hours, cost: 0, cost_hours: 0, no_wage: 0 })),
    ...Object.values(day).map(d => ({ date: d.date, kind: d.kind, pos: '*', hours: 0, cost: d.emps.size >= 3 ? Math.round(d.cost / 25) * 25 : null, cost_hours: d.emps.size >= 3 ? d.cost_hours : 0, no_wage: 0 }))];
}
// Kleur ten opzichte van het doel: ok (groen), warn (geel), bad (rood) of '' (geen doel)
function goalColor(kind, val, st) {
  if (val == null) return '';
  if (kind === 'pct') { const g = Number(st.goal_labor_pct); if (!g) return ''; return val <= g ? 'ok' : val <= g + 2 ? 'warn' : 'bad'; }
  if (kind === 'prod') { const g = Number(st.goal_productivity); if (!g) return ''; return val >= g ? 'ok' : val >= g * 0.9 ? 'warn' : 'bad'; }
  if (kind === 'hour') { const g = Number(st.goal_cost_hour); if (!g) return ''; return val <= g ? 'ok' : val <= g * 1.05 ? 'warn' : 'bad'; }
  return '';
}
const pct1 = v => (v == null ? '—' : v.toLocaleString(numLoc(), { maximumFractionDigits: 1 }) + '%');
const euro0 = v => (v == null ? '—' : '€ ' + Math.round(v).toLocaleString(numLoc()));
function loonkosten(bruto, st = {}, noVg = false) {
  const vg = noVg ? 0 : bruto * (Number(st.pct_vakantiegeld ?? 8) / 100);
  const wg = (bruto + vg) * (Number(st.pct_werkgever ?? 25) / 100);
  return { bruto, vg, wg, totaal: bruto + vg + wg };
}
// Tijd voor tijd (vast team): gewerkte uren min contracturen, vanaf de datum in dienst t/m afgelopen zondag.
// Verlof en ziekte tellen als gewerkt. Alleen goedgekeurde kloktijden tellen; correctie = wat de directie invult (bijv. uitbetaald).
const tvtEnd = () => iso(addDays(mondayOf(new Date()), -1));
const signH = h => (h > 0 ? '+' : '') + fmtH(h);
function tvtBalance(e, priv, ents, shifts, reqs, st, to = tvtEnd()) {
  const ch = Number(e?.contract_hours) || 0;
  if (!e || e.active === false || teamGrp(e) !== 'vast' || !e.contract_start || !ch) return null;
  if (e.contract_end && e.contract_end < to) to = e.contract_end;
  const from = e.contract_start, corr = Number(priv?.tvt_correction) || 0;
  if (to < from) return { from, to: null, worked: 0, target: 0, corr, pending: 0, saldo: corr };
  const mine = ents.filter(x => x.employee_id === e.id && x.clock_out && tDate(x.clock_in) >= from && tDate(x.clock_in) <= to);
  const worked = mine.filter(x => x.status === 'approved').reduce((t, x) => t + shiftHours(entryAsShift(x, matchShift(x, shifts), st)), 0);
  const lv = reqs.filter(r => r.employee_id === e.id && r.status === 'approved');
  const verlof = lv.filter(r => (r.type === 'vakantie' || r.type === 'vrij') && r.leave_hours).reduce((t, r) => t + Number(r.leave_hours) * overlapDays(r, from, to) / daysBetween(r.start_date, r.end_date), 0);
  const ziek = lv.filter(r => r.type === 'ziek').reduce((t, r) => t + overlapDays(r, from, to), 0) * ch / 7;
  const target = Math.max(0, ch * daysBetween(from, to) / 7 - verlof - ziek);
  const q = v => Math.round(v * 4) / 4;
  return { from, to, worked: q(worked), target: q(target), corr, pending: mine.filter(x => x.status === 'pending').length, saldo: q(q(worked) - q(target) + corr) };
}
// Verlofsaldo voor een jaar
// Deel van het jaar in dienst: 1 = heel jaar, 0 = nog niet in dienst (per maand, begonnen maand naar rato van de dagen)
function leaveFrac(emp, year) {
  const s = emp?.contract_start;
  if (!s) return 1;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (y > year) return 0;
  if (y < year) return 1;
  return (12 - (m - 1) - (d - 1) / new Date(y, m, 0).getDate()) / 12;
}
// Oproep en nuluren zonder vaste uren: verlof per gewerkt uur (horeca-cao: 25 dagen per jaar = 0,096 uur per gewerkt uur)
const LEAVE_PER_HOUR = 0.096;
const accrues = (e, priv) => !!e && isFlex(e) && !(Number(e.contract_hours) > 0) && priv?.leave_hours_year == null;
let WORKED = {}, workedAt = 0, workedFor = '';   // jaar → medewerker → goedgekeurde gewerkte uren
async function loadWorked(emps, privList) {
  const byP = Object.fromEntries((privList || []).map(p => [p.employee_id, p]));
  if (!emps.some(e => accrues(e, byP[e.id]))) return;
  const Y = new Date().getFullYear(), years = [Y, ...((privList || []).some(p => Number(p.leave_year) === Y - 1) ? [Y - 1] : [])];
  const key = (S.me?.id || '') + '|' + years.join();
  if (workedFor === key && Date.now() - workedAt < 60000) return;
  try {
    const st = await store.settings(), W = {};
    for (const y of years) {
      const [ents, sh] = await Promise.all([store.entries(`${y}-01-01`, `${y}-12-31`), store.shifts(`${y - 1}-12-31`, `${y}-12-31`)]);
      const m = (W[y] = {});
      ents.filter(x => x.clock_out && x.status === 'approved').forEach(x => { m[x.employee_id] = (m[x.employee_id] || 0) + shiftHours(entryAsShift(x, matchShift(x, sh), st)); });
    }
    WORKED = W; workedAt = Date.now(); workedFor = key;
  } catch (e) { /* zonder kloktijden: geen opbouw tonen */ }
}
function leaveBalance(emp, priv, reqs, year = new Date().getFullYear()) {
  const perHour = accrues(emp, priv);
  const full = priv?.leave_hours_year != null ? Number(priv.leave_hours_year) : perHour ? Math.round((WORKED[year]?.[emp.id] || 0) * LEAVE_PER_HOUR * 4) / 4 : 4 * (Number(emp?.contract_hours) || 0);
  // naar rato: naar boven afgerond op een half uur (niet bij opbouw per gewerkt uur: die telt vanzelf vanaf de eerste dienst)
  const fr = perHour ? 1 : leaveFrac(emp, year), entitlement = fr < 1 ? Math.ceil(full * fr * 2 - 1e-9) / 2 : full;
  // meegenomen uit vorig jaar: wat de directie invulde, of anders automatisch het restant van vorig jaar
  const opening = priv && Number(priv.leave_year) === year ? Number(priv.leave_opening) || 0
    : priv && Number(priv.leave_year) === year - 1 ? Math.max(0, leaveBalance(emp, priv, reqs, year - 1).rest) : 0;
  const mine = reqs.filter(r => r.employee_id === emp?.id && (r.type === 'vakantie' || r.type === 'vrij') && r.start_date.slice(0, 4) === String(year));
  const used = mine.filter(r => r.status === 'approved').reduce((t, r) => t + (Number(r.leave_hours) || 0), 0);
  const pending = mine.filter(r => r.status === 'pending').length;
  return { year, entitlement, opening, used, rest: opening + entitlement - used, pending, perHour };
}
// Voorstel verlofuren: geplande uren in die periode, anders dagen × contracturen / 7
// Per week: is die week al ingepland, dan de geplande uren; anders dagen × contracturen ÷ 7
function estimateLeaveHours(r, emp, shifts) {
  if (lvPart(r)) {
    const [a, b] = span(r.from_time, r.to_time);
    const day = shifts.filter(s => s.employee_id === r.employee_id && s.date === r.start_date);
    const planned = shifts.some(s => s.employee_id === r.employee_id && iso(mondayOf(parse(s.date))) === iso(mondayOf(parse(r.start_date))));
    // geplande week: alleen de uren die met een dienst overlappen; anders hoogstens een gemiddelde dag
    const h = planned ? day.reduce((t, s) => { const [c, d] = span(s.start_time, s.end_time); return t + Math.max(0, Math.min(b, d) - Math.max(a, c)) / 60; }, 0)
      : Math.min((b - a) / 60, (Number(emp?.contract_hours) || 0) / 7 || (b - a) / 60);
    return Math.round(h * 10) / 10;
  }
  const perDay = (Number(emp?.contract_hours) || 0) / 7;
  const weeks = {};
  for (let d = parse(r.start_date); iso(d) <= r.end_date; d = addDays(d, 1)) (weeks[iso(mondayOf(d))] ||= []).push(iso(d));
  let tot = 0;
  Object.values(weeks).forEach(days => {
    const mine = shifts.filter(s => s.employee_id === r.employee_id && days.includes(s.date));
    const plannedWeek = shifts.some(s => s.employee_id === r.employee_id && iso(mondayOf(parse(s.date))) === iso(mondayOf(parse(days[0]))));
    tot += plannedWeek ? mine.reduce((t, s) => t + shiftHours(s), 0) : days.length * perDay;
  });
  return Math.round(tot * 10) / 10;
}
// Arbeidstijdenwet-controle (signalering, geen juridisch advies)
function atwIssues(list, birth) {
  const L = list.map(x => ({ s: x, w: shiftWindow(x) })).sort((a, b) => a.w[0] - b.w[0]);
  const out = {}; const add = (x, m) => { const k = x.id; (out[k] ||= []); if (!out[k].includes(m)) out[k].push(m); };
  L.forEach((x, i) => {
    const age = ageOn(birth, x.s.date), young = age != null && age < 18;
    const dur = (x.w[1] - x.w[0]) / 3600000;
    const maxDur = age != null && age < 16 ? 8 : young ? 9 : 12;
    if (dur > maxDur) add(x.s, `dienst van ${fmtH(dur)} (max. ${maxDur} u${young ? ' voor ' + age + '-jarigen' : ''})`);
    if (i > 0) {
      const rest = (x.w[0] - L[i - 1].w[1]) / 3600000, minRest = young ? 12 : 11;
      if (rest >= 0 && rest < minRest) add(x.s, `${fmtH(rest)} rust na vorige dienst (min. ${minRest} u)`);
      if (rest < 0) add(x.s, 'overlapt met een andere dienst');
    }
    if (young && age >= 16) {
      const d = parse(x.s.date);
      const nights = [[-1, 0], [0, 1]].map(([a, b]) => { const n0 = addDays(d, a); n0.setHours(23, 0, 0, 0); const n1 = addDays(d, b); n1.setHours(6, 0, 0, 0); return [n0, n1]; });
      if (nights.some(([n0, n1]) => x.w[0] < n1 && x.w[1] > n0)) add(x.s, `${age}-jarigen mogen niet werken tussen 23:00 en 06:00`);
    }
    if (age != null && age < 16) { const lim = parse(x.s.date); lim.setHours(19, 0, 0, 0); if (x.w[1] > lim) add(x.s, `onder 16 jaar: niet na 19:00 (controleer ook de schoolweekregels)`); }
  });
  const byWeek = {};
  L.forEach(x => (byWeek[iso(mondayOf(parse(x.s.date)))] ||= []).push(x));
  Object.values(byWeek).forEach(w => {
    const h = w.reduce((t, x) => t + shiftHours(x.s), 0), age = ageOn(birth, w[0].s.date), max = age != null && age < 18 ? 45 : 60;
    if (h > max) w.forEach(x => add(x.s, `${fmtH(h)} deze week (max. ${max} u)`));
  });
  return out;
}

/* ================= Periodes ================= */
function isoWeek1Monday(y) { return mondayOf(new Date(y, 0, 4)); }
function periodRange(mode, anchor) {
  if (mode === 'week') { const m = mondayOf(anchor); return { from: m, to: addDays(m, 6), label: `Week ${weekNr(m)}` }; }
  if (mode === '4weken') {
    const mon = mondayOf(anchor), thu = addDays(mon, 3), y = thu.getFullYear();
    const w1 = isoWeek1Monday(y), wk = Math.round((mon - w1) / 604800000) + 1;
    const p = Math.min(13, Math.ceil(wk / 4));
    const from = addDays(w1, (p - 1) * 28);
    const nextY = isoWeek1Monday(y + 1);
    const to = p === 13 ? addDays(nextY, -1) : addDays(from, 27);
    return { from, to, label: `Periode ${p} · ${y}` };
  }
  const f = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  return { from: f, to: new Date(f.getFullYear(), f.getMonth() + 1, 0), label: fmt(f, { month: 'long', year: 'numeric' }) };
}
function shiftPeriod(mode, anchor, dir) {
  if (mode === 'week') return addDays(anchor, 7 * dir);
  if (mode === '4weken') { const r = periodRange(mode, anchor); return dir > 0 ? addDays(r.to, 1) : addDays(r.from, -1); }
  return new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1);
}

/* ================= Export helpers ================= */
// Draait de app in een ingesloten voorbeeld (zoals de demo op claude.ai)? Daar zijn downloads geblokkeerd.
const IN_PREVIEW = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
const IS_TOUCH = matchMedia('(pointer: coarse)').matches;

// Bestand opslaan: op de telefoon via het deelmenu (mail, Bestanden, WhatsApp), anders als download.
// Geeft terug wat er gebeurde: 'shared' | 'downloaded' | 'preview' | 'cancel'
async function saveFile(name, text, type, rows) {
  const file = new File([text], name, { type });
  if (IS_TOUCH && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancel'; /* anders: terugvallen op downloaden */ }
  }
  if (IN_PREVIEW) { exportPreview(name, rows, text); return 'preview'; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
const SAVE_MSG = { shared: 'Bestand gedeeld', downloaded: 'Bestand gedownload — kijk in je map Downloads' };
function csvText(rows) {
  const q = v => { let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().,-]+$/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map(r => r.map(q).join(';')).join('\r\n');
}
async function exportCsv(name, rows) {
  const r = await saveFile(name + '.csv', csvText(rows), 'text/csv;charset=utf-8', rows);
  if (SAVE_MSG[r]) toast(SAVE_MSG[r]);
  return r;
}
// In de voorbeeldweergave: laat zien wat er in het bestand staat, met een kopieerknop
function exportPreview(name, rows, text) {
  const head = rows ? rows[0] : null, body = rows ? rows.slice(1, 31) : [];
  openDialog('Exporteren', `
    <div class="warnbox">Je bekijkt de demo in een voorbeeldweergave. Daar mag de app geen bestanden opslaan. Op jullie eigen adres (bijv. rooster.lilou.nl) wordt <strong>${esc(name)}</strong> gewoon gedownload of gedeeld.</div>
    ${rows ? `<div class="table-wrap exportprev"><table class="list"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${body.map(r => `<tr>${r.map(v => `<td>${esc(typeof v === 'number' ? String(v).replace('.', ',') : v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${rows.length > 31 ? `<p class="hint">+ ${rows.length - 31} regels meer in het bestand</p>` : ''}` : `<pre class="exportprev">${esc(text.slice(0, 2000))}</pre>`}
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Sluiten</button>${rows ? '<button type="button" class="btn primary" data-copyprev>Kopieer tabel (plakken in Excel)</button>' : ''}</div>`, {
    onReady(dlg) { const b = $('[data-copyprev]', dlg); if (b) b.onclick = () => copyRows(rows); },
    onSubmit() {},
  });
}
async function copyRows(rows) {
  const tsv = rows.map(r => r.map(v => (typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '').replace(/[\t\n\r]+/g, ' '))).join('\t')).join('\n');
  try { await navigator.clipboard.writeText(tsv); toast('Gekopieerd — plak het in Excel of Google Sheets'); }
  catch (e) { toast('Kopiëren is hier niet toegestaan', 'error'); }
}
const r2 = n => Math.round(n * 100) / 100;
const overlapDays = (r, from, to) => { const a = r.start_date > from ? r.start_date : from, b = r.end_date < to ? r.end_date : to; return a > b ? 0 : daysBetween(a, b); };

/* ================= Uren & export ================= */
async function viewHours(el) {
  S.pmode ||= 'maand'; S.panchor ||= new Date(); if (S.onlyPub === undefined) S.onlyPub = true;
  const P = periodRange(S.pmode, S.panchor);
  const from = iso(P.from), to = iso(P.to);
  const [emps0, allShifts, reqs, prevShifts] = await Promise.all([store.employees(), store.shifts(from, to), store.requests(), store.shifts(iso(addDays(parse(from), -1)), iso(addDays(parse(from), -1))).catch(() => [])]);
  const matchShifts = [...prevShifts, ...allShifts];   // voor nachtdiensten die na middernacht op de eerste dag uitlopen
  const emps = sortEmps(emps0);
  S.hsrc ||= 'gewerkt';
  const [ents, stH, privList] = await Promise.all([store.entries(from, to), store.settings(), store.privates()]);
  const privs = Object.fromEntries(privList.map(p => [p.employee_id, p]));
  const hasWages = privList.some(p => p.hourly_wage || monthly(p));
  const done = ents.filter(x => x.clock_out);
  const shifts = S.hsrc === 'gewerkt'
    ? done.filter(x => x.status === 'approved').map(x => entryAsShift(x, matchShift(x, matchShifts), stH))
    : S.onlyPub ? allShifts.filter(s => s.published) : allShifts;
  const entPending = done.filter(x => x.status === 'pending').length;
  const tdy = todayIso(), running = S.hsrc === 'gewerkt' && from <= tdy && tdy < to;   // lopende periode: contracturen tot en met vandaag
  const weeks = daysBetween(from, running ? tdy : to) / 7;
  const approved = reqs.filter(r => r.status === 'approved');

  const onLeave = (empId, ds) => approved.some(r => r.employee_id === empId && ['vakantie', 'vrij', 'ziek'].includes(r.type) && !lvPart(r) && r.start_date <= ds && r.end_date >= ds);
  const rowsAll = emps.map(e => {
    // geplande diensten op goedgekeurde verlof- of ziektedagen tellen niet als gewerkt (gewerkt = echte kloktijden, die tellen wel)
    const mine0 = shifts.filter(s => s.employee_id === e.id && (S.hsrc === 'gewerkt' || !onLeave(e.id, s.date)));
    // gepland: het deel van een dienst dat onder goedgekeurd verlof voor een deel van de dag valt, telt niet (ook niet voor loon en toeslagen)
    const mine = S.hsrc === 'gewerkt' ? mine0 : mine0.flatMap(s => cutShift(s, approved.filter(r => r.employee_id === e.id && lvPart(r) && r.start_date === s.date && ['vakantie', 'vrij', 'ziek'].includes(r.type))));
    const hRaw = mine.reduce((t, s) => t + shiftHours(s), 0), h = S.hsrc === 'gewerkt' ? Math.floor(hRaw * 4 + 1e-6) / 4 : hRaw, qf = hRaw > 0 ? h / hRaw : 1;   // gewerkt: totaal per medewerker naar beneden op hele kwartieren (ook voor het loon)
    const pauze = mine.reduce((t, s) => t + planBreak(s) / 60, 0);
    const sp = mine.map(splitShift).reduce((a, b) => ({ avond: a.avond + b.avond, nacht: a.nacht + b.nacht, zondag: a.zondag + b.zondag, feestdag: a.feestdag + b.feestdag }), { avond: 0, nacht: 0, zondag: 0, feestdag: 0 });
    Object.keys(sp).forEach(k => { sp[k] *= qf; });
    const lv = approved.filter(r => r.employee_id === e.id);
    const verlof = lv.filter(r => (r.type === 'vakantie' || r.type === 'vrij') && !lvPart(r)).reduce((t, r) => t + overlapDays(r, from, to), 0);
    const ziek = lv.filter(r => r.type === 'ziek').reduce((t, r) => t + overlapDays(r, from, to), 0);
    // contractdoel: contracturen min verlof- en ziekte-uren; bij nuluren/oproep geen doel
    const ziekUren = ziek * (Number(e.contract_hours) || 0) / 7;
    const contract = e.contract_hours && !isFlex(e) ? Math.max(0, Number(e.contract_hours) * weeks - 0) : null;
    const wage = Number(privs[e.id]?.hourly_wage) || 0;
    const cs = wage ? mine.map(x => costOf(x, wage, stH)).reduce((a, c) => ({ base: a.base + c.base, toeslag: a.toeslag + c.toeslag, bruto: a.bruto + c.bruto }), { base: 0, toeslag: 0, bruto: 0 }) : null;
    if (cs) { cs.base *= qf; cs.toeslag *= qf; cs.bruto *= qf; }
    const mnd = monthly(privs[e.id]), mndBruto = mnd ? mnd * monthParts(from, to) : 0;   // vast maandloon: hele maand = het maandloon, anders naar rato van de dagen
    const lk = cs ? loonkosten(cs.bruto + mndBruto, stH, privs[e.id]?.no_holiday_pay) : mnd ? loonkosten(mndBruto, stH, privs[e.id]?.no_holiday_pay) : null;
    const verlofUren = lv.filter(r => (r.type === 'vakantie' || r.type === 'vrij') && r.leave_hours).reduce((t, r) => t + Number(r.leave_hours) * overlapDays(r, from, to) / daysBetween(r.start_date, r.end_date), 0);
    const target = contract != null ? Math.max(0, contract - verlofUren - ziekUren) : null;
    return { e, mine, qf, n: mine0.length, h, pauze, ...sp, verlof, verlofUren, ziek, contract: target, diff: target != null ? h - target : null, wage, mnd, mndBruto, cs, lk };
  }).filter(r => r.n || r.verlof || r.ziek || r.e.active !== false);
  const rows = rowsAll.filter(r => inCostGrp(r.e, S.hrGrp));   // op het scherm: iedereen, vast team of parttimers; de loonexport bevat altijd iedereen
  const T = rows.reduce((t, r) => ({ n: t.n + r.n, h: t.h + r.h, avond: t.avond + r.avond, nacht: t.nacht + r.nacht, zondag: t.zondag + r.zondag, feestdag: t.feestdag + r.feestdag, bruto: t.bruto + (r.lk?.bruto || 0), totaal: t.totaal + (r.lk?.totaal || 0) }), { n: 0, h: 0, avond: 0, nacht: 0, zondag: 0, feestdag: 0, bruto: 0, totaal: 0 });
  const conceptCount = allShifts.filter(s => !s.published).length;
  const fdIn = []; for (let d = new Date(P.from); d <= P.to; d = addDays(d, 1)) { const f = feestdag(iso(d)); if (f) fdIn.push(`${f} (${fmtShort(iso(d))})`); }
  const slug = `${S.hsrc}-${S.pmode}-${from}_${to}`;

  const payroll = () => [
    ['Periode van', 'Periode tot', 'Medewerker', 'E-mail', 'Functie', 'Contracttype', 'Contract u/week', 'Diensten', 'Gewerkte uren (netto)', 'Pauze (u)', 'Avonduren', 'Nachturen', 'Zondaguren', 'Feestdaguren', 'Vakantie/vrij (dagen)', 'Verlofuren', 'Ziek (dagen)', 'Contracturen periode', 'Verschil t.o.v. contract', 'Uurloon', 'Maandloon', 'Basisloon', 'Toeslagen', 'Bruto loon', 'Vakantiegeld', 'Werkgeverslasten (indicatie)', 'Totale loonkosten'],
    ...rowsAll.map(r => [from, to, r.e.name, r.e.email, r.e.position || '', CT[r.e.contract_type || 'vast'], r.e.contract_hours ?? '', r.n, r2(r.h), r2(r.pauze), r2(r.avond), r2(r.nacht), r2(r.zondag), r2(r.feestdag), r.verlof, r2(r.verlofUren), r.ziek, r.contract != null ? r2(r.contract) : '', r.diff != null ? r2(r.diff) : '',
      r.wage || '', r.mnd || '', r.cs ? r2(r.cs.base) : '', r.cs ? r2(r.cs.toeslag) : '', r.lk ? r2(r.lk.bruto) : '', r.lk ? r2(r.lk.vg) : '', r.lk ? r2(r.lk.wg) : '', r.lk ? r2(r.lk.totaal) : '']),
  ];
  const detail = () => {
    const byId = Object.fromEntries(emps.map(e => [e.id, e]));
    return [['Datum', 'Dag', 'Medewerker', 'E-mail', 'Functie', 'Begin', 'Eind', 'Pauze (min)', 'Uren (netto)', 'Avond', 'Nacht', 'Zondag', 'Feestdag', 'Status', 'Notitie'],
      ...shifts.map(s => { const e = byId[s.employee_id] || { name: '(open dienst)' }; const sp = splitShift(s); return [s.date, DAG[dayIdx(parse(s.date))], e.name, e.email, s.position || '', hm(s.start_time), hm(s.end_time), planBreak(s), r2(shiftHours(s)), r2(sp.avond), r2(sp.nacht), r2(sp.zondag), r2(sp.feestdag), s.published ? 'gepubliceerd' : 'concept', s.note || '']; })];
  };
  const leave = () => {
    const byId = Object.fromEntries(emps.map(e => [e.id, e]));
    return [['Medewerker', 'Soort', 'Van', 'Tot en met', 'Dagen totaal', 'Dagen in periode', 'Status', 'Toelichting', 'Reactie leidinggevende', 'Aangevraagd op'],
      ...reqs.filter(r => overlaps(r.start_date, r.end_date, from, to)).map(r => [byId[r.employee_id]?.name || '', REQ[r.type], r.start_date, r.end_date, lvPart(r) ? 0 : daysBetween(r.start_date, r.end_date), lvPart(r) ? 0 : overlapDays(r, from, to), STATUS[r.status], (lvPart(r) ? `${hm(r.from_time)}–${hm(r.to_time)}${r.note ? ' · ' : ''}` : '') + (r.note || ''), r.manager_note || '', (r.created_at || '').slice(0, 10)])];
  };
  const team = () => [['Naam', 'E-mail', 'Telefoon', 'Geboortedatum', 'Leeftijd', 'Functie', 'Rol', 'Contracttype', 'Contract u/week', 'Minimum u/week', 'Einddatum contract', 'Actief', 'Account geactiveerd'],
    ...emps.map(e => { const bd = privs[e.id]?.birth_date || ''; return [e.name, e.email, e.phone || '', bd, bd ? ageOn(bd, todayIso()) : '', e.position || '', e.role === 'manager' ? 'Directie' : e.role === 'planner' ? 'Shiftleader' : 'Medewerker', CT[e.contract_type || 'vast'], e.contract_hours ?? '', e.contract_min_hours ?? '', e.contract_end || '', e.active === false ? 'nee' : 'ja', e.user_id ? 'ja' : 'nee']; })];
  const EXPORTS = {
    payroll: ['Urenoverzicht voor salarisadministratie', 'Per medewerker: gewerkte uren, avond-/nacht-/zondag-/feestdaguren, verlof- en ziektedagen. Dit bestand stuur je naar je salarisverwerker.', payroll, `salaris-${slug}`],
    detail: ['Alle diensten (detail)', 'Elke dienst als losse regel met tijden, pauze en toeslaguren. Handig voor controle of voor je accountant.', detail, `diensten-${slug}`],
    leave: ['Verlof & ziekte', 'Alle aanvragen die in deze periode vallen, met status en reactie.', leave, `verlof-${slug}`],
    klok: ['Klokregistratie', 'Alle in- en uitkloktijden met pauze, afstand tot de zaak, meldingen en status. Bewijs bij vragen over gewerkte uren.', () => {
      const byId = Object.fromEntries(emps.map(e => [e.id, e]));
      return [['Datum', 'Medewerker', 'Gepland', 'Ingeklokt', 'Uitgeklokt', 'Pauze (min)', 'Geklokt (u)', 'Telt mee van', 'Telt mee tot', 'Telt mee (u)', 'Overuren', 'Toelichting overuren', 'Controle in', 'Controle uit', 'Afstand in (m)', 'Afstand uit (m)', 'Meldingen', 'Reden medewerker', 'Status', 'Aangepast', 'Notitie directie'],
        ...ents.map(x => { const sh = matchShift(x, matchShifts); return [tDate(x.clock_in), byId[x.employee_id]?.name || '', sh ? `${hm(sh.start_time)}-${hm(sh.end_time)}` : '', tHM(x.clock_in), x.clock_out ? tHM(x.clock_out) : '', breakOf(x, sh), x.clock_out ? r2(entryHours(x)) : '', ...(() => { const p = paidOf(x, sh, stH); return x.clock_out ? [tHM(p.start), tHM(p.end), r2(p.hours)] : ['', '', '']; })(), { requested: 'aangevraagd', approved: 'goedgekeurd', rejected: 'afgekeurd' }[x.overtime_status] || '', x.overtime_reason || '', x.in_method || '', x.out_method || '', x.in_distance_m ?? '', x.out_distance_m ?? '', (x.flags || []).map(f => FLAG[f] || f).join(', '), x.reason || '', ESTATUS[x.status], x.edited ? 'ja' : 'nee', x.manager_note || '']; })];
    }, `klokregistratie-${S.pmode}-${from}_${to}`],
    kosten: ['Loonkosten per functie (voor de salarisadministratie)', 'Uren en loonkosten per kostenplaats (Bediening, Bar, Keuken…). Werkgeverslasten zijn een indicatie; de exacte bedragen komen uit de salarisberekening.', () => {
      const per = {};
      rows.forEach(r => r.mine.forEach(x => {
        const k = x.position || r.e.position || 'Overig', c = r.wage ? costOf(x, r.wage, stH) : null;
        per[k] ||= { uren: 0, bruto: 0, brutoIncl: 0, zonderLoon: 0 };
        per[k].uren += shiftHours(x) * r.qf; if (c) { per[k].bruto += c.bruto * r.qf; if (privs[r.e.id]?.no_holiday_pay) per[k].brutoIncl += c.bruto * r.qf; } else if (!r.mnd) per[k].zonderLoon += shiftHours(x) * r.qf;
      }));
      const vast = rows.reduce((t, r) => t + (r.mndBruto || 0), 0); if (vast) per['Vast maandloon'] = { uren: 0, bruto: vast, zonderLoon: 0 };
      const sumL = list => list.reduce((t, l) => ({ bruto: t.bruto + l.bruto, vg: t.vg + l.vg, wg: t.wg + l.wg, totaal: t.totaal + l.totaal }), { bruto: 0, vg: 0, wg: 0, totaal: 0 });
      const vastL = sumL(rows.filter(r => r.mndBruto && !r.cs && r.lk).map(r => r.lk)), all = [];
      const lines = Object.entries(per).sort().map(([k, v]) => { const l = k === 'Vast maandloon' ? vastL : sumL([loonkosten(v.bruto - (v.brutoIncl || 0), stH), loonkosten(v.brutoIncl || 0, stH, true)]); all.push(l); return [from, to, k, r2(v.uren), r2(l.bruto), r2(l.vg), r2(l.wg), r2(l.totaal), v.zonderLoon ? `${fmtH(v.zonderLoon)} zonder uurloon` : '']; });
      const tot = Object.values(per).reduce((t, v) => ({ uren: t.uren + v.uren, bruto: t.bruto + v.bruto }), { uren: 0, bruto: 0 }), lt = sumL(all);
      return [['Periode van', 'Periode tot', 'Kostenplaats (functie)', 'Uren', 'Bruto loon', 'Vakantiegeld', 'Werkgeverslasten (indicatie)', 'Totale loonkosten', 'Opmerking'], ...lines, [from, to, 'TOTAAL', r2(tot.uren), r2(lt.bruto), r2(lt.vg), r2(lt.wg), r2(lt.totaal), '']];
    }, `loonkosten-${slug}`],
    team: ['Medewerkerslijst', 'Contactgegevens, geboortedatum, functies en contracturen van het hele team.', team, 'medewerkers'],
  };

  el.innerHTML = `
    <div class="page-head"><div><h1>Uren & export</h1><p>Overzicht per periode en exportbestanden voor salaris en boekhouding.</p></div><button class="btn" data-loonset>${ico('gear')}Loon & toeslagen</button></div>
    <div class="toolbar">
      <div class="weeknav">
        <button class="btn icon" data-p="-1" aria-label="Vorige periode">‹</button>
        <div class="label"><strong style="text-transform:capitalize">${esc(P.label)}</strong><span>${fmtShort(from)} – ${fmtShort(to)}</span></div>
        <button class="btn icon" data-p="1" aria-label="Volgende periode">›</button>
      </div>
      <div class="actions">
        <div class="filters">${[['maand', 'Maand'], ['4weken', '4 weken'], ['week', 'Week']].map(([k, l]) => `<button data-mode="${k}" class="${S.pmode === k ? 'active' : ''}">${l}</button>`).join('')}</div>
        <div class="filters">${[['gewerkt', 'Gewerkt (goedgekeurd)'], ['gepland', 'Gepland']].map(([k, l]) => `<button data-src="${k}" class="${S.hsrc === k ? 'active' : ''}">${l}</button>`).join('')}</div>
        ${grpSeg(S.hrGrp, 'data-hgrp', true)}
        ${S.hsrc === 'gepland' ? `<label class="check small"><input type="checkbox" data-onlypub ${S.onlyPub ? 'checked' : ''}> Alleen gepubliceerd</label>` : ''}
      </div>
    </div>
    ${S.hsrc === 'gewerkt' && entPending ? `<p class="warnbox" style="margin:0 0 12px">Let op: ${entPending} klokregistratie(s) in deze periode zijn nog niet goedgekeurd en tellen niet mee. <button class="linkbtn" data-goto="klokken">Naar Klokken →</button></p>` : ''}
    ${S.hsrc === 'gepland' && conceptCount && S.onlyPub ? `<p class="warnbox" style="margin:0 0 12px">Let op: ${conceptCount} dienst(en) in deze periode zijn nog concept en tellen niet mee.</p>` : ''}
    ${fdIn.length ? `<p class="hint" style="margin:0 0 12px">Feestdagen in deze periode: ${esc(fdIn.join(', '))}</p>` : ''}
    <div class="card table-wrap"><table class="list">
      <thead><tr><th>Medewerker</th><th class="num hide-sm">Diensten</th><th class="num">Uren</th><th class="num hide-sm">Avond</th><th class="num hide-sm">Nacht</th><th class="num hide-sm">Zondag</th><th class="num hide-sm">Feestdag</th><th class="num hide-sm">Verlof</th><th class="num hide-sm">Ziek</th><th class="num"><span class="hide-sm">t.o.v. contract</span><span class="show-sm">± contract</span></th>${hasWages ? '<th class="num hide-sm">Bruto loon</th><th class="num">Loonkosten</th>' : ''}</tr></thead>
      <tbody>${rows.map(r => `<tr><td><div class="namecell"><span class="dot" style="background:${esc(r.e.color || COLORS[0])}"></span>${esc(r.e.name)}</div></td>
        <td class="num hide-sm">${r.n}</td><td class="num"><strong>${fmtH(r.h)}</strong></td>
        <td class="num hide-sm">${fmtH(r.avond)}</td><td class="num hide-sm">${fmtH(r.nacht)}</td><td class="num hide-sm">${fmtH(r.zondag)}</td><td class="num hide-sm">${fmtH(r.feestdag)}</td>
        <td class="num hide-sm">${r.verlof ? r.verlof + ' d' : '—'}</td><td class="num hide-sm">${r.ziek ? r.ziek + ' d' : '—'}</td>
        <td class="num ${r.diff == null ? '' : r.diff >= 0 ? 'pos' : to >= todayIso() ? 'muted' : 'neg'}" ${r.diff != null && r.diff < 0 && to >= todayIso() ? 'title="Periode loopt nog"' : ''}>${r.diff == null ? '—' : (r.diff > 0 ? '+' : '') + fmtH(r.diff)}</td>${hasWages ? `<td class="num hide-sm">${r.lk ? euro(r.lk.bruto) : '<span class="muted">geen loon</span>'}</td><td class="num">${r.lk ? euro(r.lk.totaal) : '—'}</td>` : ''}</tr>`).join('')}</tbody>
      <tfoot><tr><td>Totaal</td><td class="num hide-sm">${T.n}</td><td class="num">${fmtH(T.h)}</td><td class="num hide-sm">${fmtH(T.avond)}</td><td class="num hide-sm">${fmtH(T.nacht)}</td><td class="num hide-sm">${fmtH(T.zondag)}</td><td class="num hide-sm">${fmtH(T.feestdag)}</td><td class="hide-sm"></td><td class="hide-sm"></td><td></td>${hasWages ? `<td class="num hide-sm">${euro(T.bruto)}</td><td class="num">${euro(T.totaal)}</td>` : ''}</tr></tfoot>
    </table></div>
    <h2 style="font-size:21px;margin:28px 0 12px">Exporteren</h2>
    ${(() => { const exp = ([k, [t, d]], main) => `<div class="card pad export ${main ? 'main' : ''}"><h3>${t}</h3><p class="hint">${d}</p>${main && S.hsrc === 'gewerkt' && entPending ? `<p class="warnbox small">Nog ${entPending} registratie${entPending === 1 ? '' : 's'} niet goedgekeurd; die tellen niet mee. <button type="button" class="linkbtn" data-goto="klokken">Naar Klokken</button></p>` : ''}<div class="req-actions"><button class="btn ${main ? 'primary' : ''} sm" data-csv="${k}">Download (Excel/CSV)</button><button class="btn sm" data-copy="${k}">Kopieer tabel</button></div></div>`;
      const all = Object.entries(EXPORTS);
      return `<div class="exports">${exp(all[0], true)}</div><details class="moreexp"><summary>Meer exports (${all.length - 1})</summary><div class="exports">${all.slice(1).map(x => exp(x, false)).join('')}</div></details>`; })()}
    <p class="hint" style="margin-top:14px">Uren zijn <strong>${S.hsrc === 'gewerkt' ? 'goedgekeurde gewerkte' : 'geplande'}</strong> uren (netto, na pauze). Toeslaguren zijn bruto (pauze niet afgetrokken), venster instelbaar bij Instellingen (via het poppetje rechtsboven): avond ${esc((CFG.toeslagen || {}).avondVan || '20:00')}–${esc((CFG.toeslagen || {}).avondTot || '24:00')}, nacht ${esc((CFG.toeslagen || {}).nachtVan || '00:00')}–${esc((CFG.toeslagen || {}).nachtTot || '06:00')}. CSV-bestanden openen direct in Excel (puntkomma, komma als decimaalteken).</p>
    ${S.hsrc === 'gewerkt' ? '<p class="hint">Het totaal per medewerker is naar beneden afgerond op hele kwartieren (51 min wordt 45 min). Het loon rekent met dit afgeronde totaal.</p>' : ''}
    ${hasWages ? `<p class="hint">Loonkosten = bruto loon (incl. toeslagen) + ${esc(String(stH.pct_vakantiegeld ?? 8))}% vakantiegeld + ${esc(String(stH.pct_werkgever ?? 25))}% werkgeverslasten (indicatie). De exacte loonheffing en premies komen uit jullie salarisberekening.</p>` : '<p class="hint">Vul bij <strong>Team</strong> de uurlonen (of een vast maandloon) in om ook de loonkosten te zien.</p>'}${privList.some(p => monthly(p)) ? '<p class="hint">Een vast maandloon telt naar rato van het aantal dagen in de periode.</p>' : ''}`;

  el.onclick = ev => {
    const p = ev.target.closest('[data-p]'); if (p) { S.panchor = shiftPeriod(S.pmode, S.panchor, Number(p.dataset.p)); return rerender(); }
    const m = ev.target.closest('[data-mode]'); if (m) { S.pmode = m.dataset.mode; return rerender(); }
    const sr = ev.target.closest('[data-src]'); if (sr) { S.hsrc = sr.dataset.src; return rerender(); }
    const hg = ev.target.closest('[data-hgrp]'); if (hg) { S.hrGrp = hg.dataset.hgrp; return rerender(); }
    const gt = ev.target.closest('[data-goto]'); if (gt) return go(gt.dataset.goto);
    if (ev.target.closest('[data-loonset]')) return loonSettingsDialog(stH);
    const c = ev.target.closest('[data-csv]'); if (c) { const x = EXPORTS[c.dataset.csv]; return exportCsv(x[3], x[2]()); }
    const cp = ev.target.closest('[data-copy]'); if (cp) return copyRows(EXPORTS[cp.dataset.copy][2]());
  };
  el.onchange = ev => { if (ev.target.matches('[data-onlypub]')) { S.onlyPub = ev.target.checked; rerender(); } };
}

function loonSettingsDialog(st) {
  const f = (k, l, d) => `<label class="field">${l}<input type="number" name="${k}" min="0" max="300" step="0.5" value="${st[k] ?? d}"></label>`;
  openDialog('Loon & toeslagen', `
    <p class="hint">Toeslagen in procenten van het uurloon. Valt een uur onder meerdere toeslagen, dan telt de hoogste. De tijdvakken voor avond en nacht stel je in bij Instellingen (via het poppetje rechtsboven).</p>
    <div class="row keep">${f('pct_avond', 'Avondtoeslag %', 0)}${f('pct_nacht', 'Nachttoeslag %', 0)}</div>
    <div class="row keep">${f('pct_zondag', 'Zondagtoeslag %', 0)}${f('pct_feestdag', 'Feestdagtoeslag %', 0)}</div>
    <div class="row keep">${f('pct_vakantiegeld', 'Vakantiegeld %', 8)}${f('pct_werkgever', 'Werkgeverslasten % (indicatie)', 25)}</div>
    <p class="hint">Werkgeverslasten (premies, pensioen e.d.) verschillen per situatie; vraag het juiste percentage aan je salarisadministratie of accountant.</p>
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    async onSubmit(fd) {
      const o = {}; ['pct_avond', 'pct_nacht', 'pct_zondag', 'pct_feestdag', 'pct_vakantiegeld', 'pct_werkgever'].forEach(k => (o[k] = Number(fd.get(k)) || 0));
      await store.saveSettings(o); toast('Opgeslagen'); rerender();
    },
  });
}

/* ================= Klokken ================= */
function distanceM(lat1, lng1, lat2, lng2) {
  const R = 6371000, toR = x => (x * Math.PI) / 180;
  const dLat = toR(lat2 - lat1), dLng = toR(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// Demo: gesimuleerde positie (de demo-omgeving mag geen echte locatie opvragen)
async function getPosition() {
  if (store.demo) {
    const st = await store.settings();
    const off = S.demoLoc === 'buiten' ? 0.018 : 0.0002;
    return { lat: st.lat + off, lng: st.lng + off / 2, accuracy: 15 };
  }
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => res(null),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  });
}
const tHM = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const tDate = ts => iso(new Date(ts));
const entryHours = e => {
  const end = e.clock_out ? new Date(e.clock_out) : new Date();
  let brk = Number(e.break_minutes) || 0;
  if (!e.clock_out && e.break_started_at) brk += (Date.now() - new Date(e.break_started_at)) / 60000;
  return Math.max(0, (end - new Date(e.clock_in)) / 3600000 - brk / 60);
};
const fmtDiff = h => { const m = Math.round(h * 60), a = Math.abs(m), sg = m > 0 ? '+' : m < 0 ? '−' : ''; return a < 60 ? `${sg}${a} min` : `${sg}${fmtDur(a / 60)}`; };
const fmtDur = h => fmtH(Math.round(h * 60) / 60);
const FLAG = { in_buiten_locatie: 'Ingeklokt buiten locatie', uit_buiten_locatie: 'Uitgeklokt buiten locatie', in_geen_locatie: 'Inklokken zonder locatie', uit_geen_locatie: 'Uitklokken zonder locatie', handmatig: 'Handmatig toegevoegd', auto_uit: 'Automatisch uitgeklokt (vergeten)', zelf_ingevoerd: 'Zelf doorgegeven (niet geklokt)' };
const ESTATUS = { open: 'Aan het werk', pending: 'Te controleren', approved: 'Goedgekeurd', rejected: 'Afgekeurd' };
// Koppel een registratie aan de geplande dienst, net als entry_shift() in de database: een gepubliceerde dienst
// van de vorige, dezelfde of de volgende dag, ingeklokt tussen 6 uur vóór het begin en 3 uur na het einde; de dichtstbijzijnde begintijd wint
// (zelfde regel als team_costs(); zo telt te vroeg inklokken of na de dienst opnieuw inklokken alleen met goedgekeurde overuren)
function matchShift(e, shifts) {
  const cin = new Date(e.clock_in), ds = tDate(e.clock_in), prev = iso(addDays(parse(ds), -1)), next = iso(addDays(parse(ds), 1));
  const c = shifts.filter(s => s.employee_id === e.employee_id && s.published !== false && (s.date === ds || s.date === prev || s.date === next))
    .map(s => [s, shiftWindow(s)]).filter(([, [a, b]]) => cin >= a - 6 * 3600e3 && cin <= b.getTime() + 3 * 3600e3);
  return c.sort((x, y) => Math.abs(x[1][0] - cin) - Math.abs(y[1][0] - cin))[0]?.[0] || null;
}
// Registratie omzetten naar 'dienst-vorm' voor urentotalen en toeslagen
// Begin en eind van een geplande dienst als tijdstip (nachtdienst loopt door naar de volgende dag)
function shiftWindow(sh) {
  const a = parse(sh.date), [h1, m1] = hm(sh.start_time).split(':').map(Number), [h2, m2] = hm(sh.end_time).split(':').map(Number);
  const st = new Date(a); st.setHours(h1, m1, 0, 0);
  const en = new Date(a); en.setHours(h2, m2, 0, 0);
  if (en <= st) en.setDate(en.getDate() + 1);
  return [st, en];
}
// Bezetting per dagdeel. settings.staffing = { '0'..'6': {functie: n}, lunch: { '0'..'6': {functie: n} }, at: { lunch: '12:30', avond: '19:00' } }
// Heeft een dag een lunchnorm, dan telt de gewone norm als avond (wie staat er om 19:00) en de lunchnorm als lunch (wie staat er om 12:30).
// Zonder lunchnorm telt de gewone norm voor de hele dag, zoals altijd.
const staffAt = st => ({ lunch: st?.staffing?.at?.lunch || '12:30', avond: st?.staffing?.at?.avond || '19:00' });
const staffLunch = (st, ds) => { const b = ((st?.staffing || {}).lunch || {})[dayIdx(parse(ds))] || {}, out = {}; Object.entries(b).forEach(([p, n]) => { n = Number(n) || 0; if (n > 0) out[p] = n; }); return out; };
const hasLunchNorm = (st, ds) => Object.keys(staffLunch(st, ds)).length > 0;
// Staat de dienst op dat tijdstip van de dag (bijv. '12:30') op de vloer?
function onAt(sh, ds, t) {
  const [a, b] = shiftWindow(sh), m = parse(ds), [h, mi] = String(t).split(':').map(Number);
  m.setHours(h || 0, mi || 0, 0, 0);
  return a <= m && m < b;
}
// Per functie: [{ part: 'lunch' | 'avond' | '', n: nodig, h: ingepland }]
function covParts(st, ds, p, needDay, countFn) {
  const split = hasLunchNorm(st, ds), at = staffAt(st), out = [];
  const L = split ? staffLunch(st, ds)[p] || 0 : 0, A = Number(needDay[p]) || 0;
  if (L) out.push({ part: 'lunch', n: L, h: countFn(p, at.lunch) });
  if (A) out.push({ part: split ? 'avond' : '', n: A, h: countFn(p, split ? at.avond : null) });
  return out;
}
const covText = parts => parts.length === 1 && !parts[0].part ? `${parts[0].h}/${parts[0].n}` : parts.map(x => `${x.part === 'lunch' ? 'L' : 'A'} ${x.h}/${x.n}`).join(' · ');
const covTitle = parts => parts.map(x => `${x.part === 'lunch' ? 'Lunch: ' : x.part ? 'Avond: ' : ''}${x.h} van ${x.n} ingepland`).join(' · ');
// Tijd die meetelt. "Planning is leidend": te vroeg inklokken telt nooit mee; na het einde uitklokken
// alleen als de overuren zijn goedgekeurd. De echte kloktijden blijven altijd bewaard.
// Pauze die meetelt: wat er geklokt is, of (niet geklokt) de geplande pauze van de dienst
// Standaardpauze volgens de Arbeidstijdenwet, naar gewerkte (geklokte) tijd:
// tot en met 5,5 uur geen pauze, tot en met 10 uur 30 minuten, daarboven 45 minuten.
// Zelf ingeklokte pauze of een pauze die de directie vastlegde (ook 0) gaat altijd voor.
const stdBreak = h => (h > 10 ? 45 : h > 5.5 ? 30 : 0);
const breakGiven = x => !!x.break_set || (Number(x.break_minutes) || 0) > 0;
// Betaalde tijd: begin volgens de planning (planning is leidend); na het einde alleen goedgekeurde overuren,
// naar beneden afgerond op hele blokken (bijv. 5 minuten: 23:44 → 23:40), net als team_costs() in de database
const otRoundMin = st => Number(st.overtime_round ?? CFG.otRound ?? 30) || 0;
// Kloktijden tellen in hele blokken, altijd naar beneden (22:13 → 22:10); de echte kloktijd blijft bewaard
const clockRoundMin = st => Number(st.clock_round ?? CFG.clockRound ?? 0) || 0;
const clockFloor = (d, st = {}) => { const step = clockRoundMin(st) * 60000, t = new Date(d); return step > 0 ? new Date(Math.floor(t.getTime() / step) * step) : t; };
const otCounted = (pe, cout, st) => { const step = otRoundMin(st), m = Math.max(0, Math.floor((cout - pe) / 60000)); return step > 0 ? m - (m % step) : m; };
// Eerder begonnen: minuten vóór het begin van de dienst; vanaf een kwartier vraagt de app bij goedkeuren of dat meetelt
const EARLY_ASK = 15;
const earlyMin = (x, sh, st = {}) => ((st.plan_leading ?? CFG.planLeading) !== false && sh && x.clock_out ? Math.max(0, Math.floor((shiftWindow(sh)[0] - new Date(x.clock_in)) / 60000)) : 0);
const earlyAsk = (x, sh, st = {}) => !x.early_ok && earlyMin(x, sh, st) >= EARLY_ASK && otCounted(clockFloor(x.clock_in, st), shiftWindow(sh)[0], st) > 0;
function askEarly(x, sh, emp, st) {
  return new Promise(res => {
    let answer = null;
    const ps = shiftWindow(sh)[0], from = new Date(ps.getTime() - otCounted(clockFloor(x.clock_in, st), ps, st) * 60000);
    const dlg = openDialog('Eerder begonnen?', `
      <p style="margin:0" data-early-q>Klopt het dat ${esc((emp?.name || '').split(' ')[0] || 'deze medewerker')} eerder is begonnen? Ingeklokt om ${tHM(x.clock_in)}, de dienst begon om ${tHM(ps)}.</p>
      <div class="otbig">
        <button type="button" class="btn big primary" data-early-yes>Ja, telt vanaf ${tHM(from)}</button>
        <button type="button" class="btn big" data-early-no>Nee, telt vanaf ${tHM(ps)}</button>
      </div>`, {
      onReady(d) {
        $('[data-early-yes]', d).onclick = () => { answer = true; d.close(); };
        $('[data-early-no]', d).onclick = () => { answer = false; d.close(); };
      },
    });
    dlg.addEventListener('close', () => res(answer));
  });
}
function paidSpan(x, sh, st = {}) {
  const cin = clockFloor(x.clock_in, st), lead = (st.plan_leading ?? CFG.planLeading) !== false && sh && x.clock_out;
  let cout = x.clock_out ? clockFloor(x.clock_out, st) : null;
  if (lead && cout < shiftWindow(sh)[1] && new Date(x.clock_out) >= shiftWindow(sh)[1]) cout = shiftWindow(sh)[1];   // na het einde van de dienst uitgeklokt: afronden gaat nooit onder het geplande einde
  let start = cin, end = cout || new Date();
  const why = [];
  if (cout && (cin.getTime() !== new Date(x.clock_in).getTime() || cout.getTime() !== new Date(x.clock_out).getTime())) why.push('klok');   // alleen afgerond op het klokblok
  if (lead) {
    const [ps, pe] = shiftWindow(sh), ot = x.overtime_status === 'approved';
    // te vroeg inklokken telt alleen mee als de leiding bevestigt dat iemand eerder is begonnen (naar beneden afgerond, net als overuren)
    if (cin < ps && x.early_ok) { const s2 = new Date(ps.getTime() - otCounted(cin, ps, st) * 60000); if (s2 > cin) { start = s2; if (!why.includes('afgerond')) why.push('afgerond'); } }
    else if (cin < ps) { start = ps; why.push('vroeg'); }
    if (cout > pe && !ot) { end = pe; why.push('laat'); }
    else if (cout > pe && otRoundMin(st) > 0) { const e2 = new Date(pe.getTime() + otCounted(pe, cout, st) * 60000); if (e2 < cout) { end = e2; if (!why.includes('afgerond')) why.push('afgerond'); } }
    if (end < start) end = start;
  }
  return { start, end, why };
}
// De standaardpauze hangt af van de betaalde tijd (niet van te vroeg inklokken of te laat uitklokken)
const breakOf = (x, sh, st) => {
  if (breakGiven(x)) return Number(x.break_minutes) || 0;
  const p = paidSpan(x, sh, st);
  return stdBreak((p.end - p.start) / 3600000);
};
const breakPlanned = (x, sh, st) => !breakGiven(x) && breakOf(x, sh, st) > 0;
function paidOf(x, sh, st = {}) {
  const cout = x.clock_out ? new Date(x.clock_out) : null;
  if (!cout) return { start: clockFloor(x.clock_in, st), end: null, hours: entryHours(x), adjusted: false, why: [], overMin: 0 };
  const { start, end, why } = paidSpan(x, sh, st);
  const lead0 = (st.plan_leading ?? CFG.planLeading) !== false && sh;
  const overRaw = lead0 ? Math.max(0, Math.round((cout - shiftWindow(sh)[1]) / 60000)) : 0, overMin = lead0 ? otCounted(shiftWindow(sh)[1], clockFloor(cout, st), st) : 0;   // overMin: wat meetelt na afronden
  const hours = Math.max(0, (end - start) / 3600000 - breakOf(x, sh, st) / 60);
  return { start, end, hours, adjusted: why.some(w => w !== 'klok'), why, overMin, overRaw };
}
const entryAsShift = (e, sh, st) => { const p = paidOf(e, sh, st); return { id: e.id, employee_id: e.employee_id, date: tDate(p.start.toISOString()), start_time: tHM(p.start), end_time: tHM(p.end), break_minutes: breakOf(e, sh, st), position: sh?.position || '', note: e.manager_note || '', published: true, from_entry: true }; };

// Vraag bij uitklokken na het einde van de dienst: langer gewerkt?  → '' (nee), reden (ja) of null (annuleren)
function askOvertime(plannedEnd, overMin) {
  return new Promise(res => {
    let answer = null;
    const nowHM = tHM(new Date());
    const dlg = openDialog('Heb je langer gewerkt?', `
      <p style="margin:0">Je dienst eindigde om <strong>${tHM(plannedEnd)}</strong>. Het is nu ${nowHM}.</p>
      <div class="otbig">
        <button type="button" class="btn big primary" data-otno>Gestopt om ${tHM(plannedEnd)}<small>einde dienst</small></button>
        <button type="button" class="btn big" data-otyes>Ik heb langer gewerkt</button>
      </div>
      <div data-otmore hidden>
        <label class="field">Gestopt om<input type="time" name="until" value="${nowHM}"></label>
        <label class="field">Wat heb je gedaan? (de directie beoordeelt dit)<textarea name="why" placeholder="Bijv. laatste tafel bleef lang, kassa opgemaakt"></textarea></label>
        <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Uitklokken</button></div>
      </div>`, {
      onReady(d) {
        $('[data-otno]', d).onclick = () => { answer = ''; d.close(); };
        $('[data-otyes]', d).onclick = () => { $('.otbig', d).hidden = true; $('[data-otmore]', d).hidden = false; $('[name=why]', d).focus(); };
      },
      onSubmit(fd) {
        const w = (fd.get('why') || '').trim(); if (!w) throw new Error('Vul in wat je hebt gedaan.');
        const [h, m] = String(fd.get('until') || '').split(':').map(Number), u = new Date(); u.setHours(h, m, 0, 0);
        if (u > new Date(Date.now() + 60e3)) u.setDate(u.getDate() - 1);   // na middernacht
        if (isNaN(u) || u <= plannedEnd) throw new Error(`Vul een tijd na ${tHM(plannedEnd)} in, of tik op "Gestopt om ${tHM(plannedEnd)}".`);
        answer = Date.now() - u > 2 * 60e3 ? { why: w, until: u } : w;   // eerder gestopt dan nu: die tijd doorgeven
      },
    });
    dlg.addEventListener('close', () => res(answer));
  });
}

const shiftKind = x => { const m = mins(x.start_time); return m >= 16 * 60 || m < 5 * 60 ? 'avond' : m >= 13 * 60 ? 'tussen' : 'dag'; };
const shiftKindLabel = x => ({ dag: 'Dagdienst', tussen: 'Tussendienst', avond: 'Avonddienst' })[shiftKind(x)];
const shiftKindPill = x => `<span class="dpill k-${shiftKind(x)}">${({ dag: 'Dag', tussen: 'Tussen', avond: 'Avond' })[shiftKind(x)]}</span>`;
const initialsOf = n => { const w = String(n || '?').trim().split(/\s+/).filter(Boolean); return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
const AFD_C = ['#3f7d9c', '#e0894a', '#5a9e6f', '#8b5fa8', '#c0504d', '#a6650f', '#4f6d7a'];
// Startscherm medewerker: grote, rustige klokkaart (tijd, dienst, één knop)
// Startscherm medewerker: rustige kaart met een ring die aftelt naar de dienst (of de dienst laat vollopen)
const RING_R = 64, RING_C = 2 * Math.PI * RING_R;
function ringInfo(d) {
  const now = Date.now(), m = d.dataset;
  const dur = ms => { const t = Math.max(0, Math.round(ms / 60000)); return `${Math.floor(t / 60)}:${pad(t % 60)}`; };
  if (m.mode === 'voor') {
    const left = Number(m.start) - now;
    if (left <= 0) {
      const end = Number(m.end) || 0, st = Number(m.start);
      if (end > now) return { big: dur(end - now), small: 'nog te gaan · niet ingeklokt'.replace(' · ', '\n'), frac: Math.min(1, Math.max(0.02, (now - st) / (end - st))), late: true };
      return { big: '0:00', small: 'je dienst zit erop', frac: 1 };
    }
    if (left > 3 * 3600e3) { const t = new Date(Number(m.start)); return { big: `${pad(t.getHours())}:${pad(t.getMinutes())}`, small: left > 20 * 3600e3 ? 'je dienst begint' : 'over ' + Math.round(left / 3600e3) + ' uur', frac: 0.04 }; }
    return { big: dur(left), small: 'tot je dienst', frac: Math.max(0.04, 1 - left / (3 * 3600e3)) };
  }
  if (m.mode === 'in') {
    const from = Number(m.from), to = Number(m.to);
    if (to > from) { const left = to - now; return left > 0 ? { big: dur(left), small: m.brk ? 'pauze\nnog te gaan' : 'nog te gaan', frac: Math.min(1, (now - from) / (to - from)) } : { big: dur(now - to), small: 'over je eindtijd', frac: 1, late: true }; }
    return { big: dur(now - from), small: m.brk ? 'pauze\ngewerkt' : 'gewerkt', frac: Math.max(0.02, Math.min(1, (now - from) / (8 * 3600e3))) };
  }
  return null;
}
function paintRing(el) {
  const d = $('[data-ring]', el); if (!d) return;
  const r = ringInfo(d); if (!r) return;
  $('[data-ringbig]', d).textContent = r.big; $('[data-ringsmall]', d).textContent = r.small;
  const arc = $('.ring-arc', d); arc.style.strokeDashoffset = String(RING_C * (1 - r.frac));
  d.classList.toggle('late', !!r.late);
}
async function clockHero(todayShift, { mates = [], next = null } = {}) {
  const [open] = await store.openEntries().then(l => l.filter(e => e.employee_id === S.me.id));
  const st = await store.settings();
  if (open) {   // ingeklokt: de dienst waarbij deze klokregel hoort (ook na middernacht)
    const d0 = tDate(open.clock_in);
    const sh = matchShift(open, (await store.shifts(iso(addDays(parse(d0), -1)), d0)).filter(x => x.employee_id === S.me.id && x.published));
    if (sh && sh !== todayShift && (!todayShift || sh.id !== todayShift.id)) { todayShift = sh; mates = []; }
  }
  const onBreak = open && open.break_started_at;
  const noLoc = st.lat == null && !hasWifi(st);
  const win = todayShift ? shiftWindow(todayShift) : null;
  let ring = '';
  if (open) ring = `data-mode="in" data-from="${new Date(open.clock_in).getTime()}" data-to="${win && win[1] > new Date(open.clock_in) ? win[1].getTime() : 0}" ${onBreak ? 'data-brk="1"' : ''}`;
  else if (win && win[1] > new Date()) ring = `data-mode="voor" data-start="${win[0].getTime()}" data-end="${win[1].getTime()}"`;
  const ringHTML = ring ? `<div class="ring" data-ring ${ring}><svg viewBox="0 0 160 160" aria-hidden="true"><circle class="ring-track" cx="80" cy="80" r="${RING_R}"/><circle class="ring-arc" cx="80" cy="80" r="${RING_R}" style="stroke-dasharray:${RING_C.toFixed(1)};stroke-dashoffset:${RING_C.toFixed(1)}"/></svg>
      <div class="ring-in"><b data-ringbig></b><small data-ringsmall></small></div></div>` : '';
  const met = mates.length ? 'met ' + (mates.length > 1 ? mates.slice(0, -1).join(', ') + ' en ' + mates[mates.length - 1] : mates[0]) : '';
  const over = !open && win && win[1] <= new Date();
  const title = over
    ? `<p class="ch-shift"><strong>Je dienst zit erop</strong><small>${esc(shiftKindLabel(todayShift))} ${hm(todayShift.start_time)} – ${hm(todayShift.end_time)} · ${new Date().getHours() >= 17 || new Date().getHours() < 5 ? 'fijne avond verder' : 'fijne dag verder'}</small></p>`
    : todayShift
    ? `<p class="ch-shift"><strong>${esc(shiftKindLabel(todayShift))} <span class="nowrap">${hm(todayShift.start_time)} – ${hm(todayShift.end_time)}</span></strong><small>${esc([todayShift.position, met].filter(Boolean).join(' · '))}</small></p>`
    : open ? `<p class="ch-shift"><strong>Extra dienst</strong><small>Ingeklokt zonder geplande dienst</small></p>`
    : `<p class="ch-shift"><strong>Geen dienst vandaag</strong><small>Geniet van je vrije dag.</small></p>`;
  const lateOut = open && !onBreak && win && Date.now() > win[1].getTime() + 5 * 60e3;   // dienst voorbij, nog ingeklokt
  const status = open ? `<p class="ch-status"><span class="ch-dot ${onBreak ? 'brk' : ''}"></span>${onBreak ? 'Pauze sinds ' + tHM(open.break_started_at) : 'Ingeklokt om ' + tHM(open.clock_in)}<span data-live="${open.id}" hidden></span></p>${lateOut ? `<p class="ch-lateout">Je dienst eindigde om ${tHM(win[1])}. Klaar? Klok nu uit.</p>` : ''}` : '';
  const btns = !open
    ? (over || !todayShift ? `<button type="button" class="btn big ch-alt ch-extra" data-clock="in">${ico('pin')}Inklokken</button>` : `<button class="btn big ch-main" data-clock="in">${ico('pin')}Inklokken</button>`)
    : `${onBreak ? '<button class="btn big ch-alt" data-clock="pauze_eind">Pauze stoppen</button>' : ''}<button class="btn big ch-main ${lateOut ? 'ch-pulse' : ''}" data-clock="uit">Uitklokken</button>`;
  return `<div class="champ ${open ? (onBreak ? 'is-break' : 'is-on') : ''}" data-clockcard>
    ${ringHTML}${title}${status}
    <div class="ch-btns">${noLoc ? '<p class="ch-note">De werklocatie is nog niet ingesteld. Vraag de directie om dit te doen.</p>' : btns}</div>
    ${open || noLoc || !todayShift || over ? '' : `<p class="ch-note">${hasWifi(st) ? ico('wifi') + 'Op de wifi van de zaak of op locatie' : ico('pin') + 'Alleen op de werklocatie'}</p>`}
    ${next ? `<p class="ch-next">Volgende: ${next.date === todayIso() ? 'vandaag' : next.date === iso(addDays(new Date(), 1)) ? 'morgen' : esc(fmtShort(next.date))} · ${esc(shiftKindLabel(next).toLowerCase())} <span class="nowrap">${hm(next.start_time)} – ${hm(next.end_time)}</span></p>` : ''}
    ${store.demo ? `<div class="demo-loc"><span>Demo – doe alsof ik ben:</span><div class="filters"><button data-demoloc="wifi" class="${S.demoLoc === 'wifi' ? 'active' : ''}">Op de wifi</button><button data-demoloc="op" class="${!S.demoLoc || S.demoLoc === 'op' ? 'active' : ''}">Op locatie (gps)</button><button data-demoloc="buiten" class="${S.demoLoc === 'buiten' ? 'active' : ''}">Thuis</button></div></div>` : ''}
  </div>`;
}
async function clockCard(todayShift) {
  const [open] = await store.openEntries().then(l => l.filter(e => e.employee_id === S.me.id));
  const st = await store.settings();
  const onBreak = open && open.break_started_at;
  const done = !open && todayShift && shiftWindow(todayShift)[1] <= Date.now();   // dienst van vandaag is al voorbij
  const state = !open
    ? `<span class="pulse"></span><div><strong>${done ? 'Je dienst zit erop' : 'Niet ingeklokt'}</strong><small>${todayShift ? `${done ? 'Gepland was' : 'Je dienst vandaag:'} ${hm(todayShift.start_time)} – ${hm(todayShift.end_time)}` : 'Geen dienst gepland vandaag'}</small></div>`
    : `<span class="pulse ${onBreak ? 'brk' : 'on'}"></span><div><strong>${onBreak ? 'Pauze sinds ' + tHM(open.break_started_at) : 'Ingeklokt sinds ' + tHM(open.clock_in)}</strong><small data-live="${open.id}">${fmtDur(entryHours(open))} gewerkt${open.break_minutes ? ` · ${open.break_minutes}\u00a0min pauze` : ''}</small></div>`;
  const btns = !open
    ? (done ? `<button type="button" class="btn big" data-clock="in">Inklokken</button>` : `<button class="btn primary big" data-clock="in">Inklokken</button>`)
    : `${onBreak ? '<button class="btn big" data-clock="pauze_eind">Pauze stoppen</button>' : ''}<button class="btn primary big" data-clock="uit">Uitklokken</button>`;
  const noLoc = st.lat == null && !hasWifi(st);
  return `<div class="card clock ${open ? 'is-on' : ''}" data-clockcard>
    <div class="clock-state">${state}</div>
    <div class="clock-btns">${noLoc ? '<p class="hint">De werklocatie is nog niet ingesteld. Vraag de directie om dit te doen.</p>' : btns}</div>
    <p class="hint clock-hint">${hasWifi(st) ? ico('wifi') + 'Klokken kan op de wifi van de zaak, of op locatie via gps.' : ico('pin') + 'Bij in- en uitklokken wordt gecontroleerd of je op de werklocatie bent.'}</p>
    ${store.demo ? `<div class="demo-loc"><span>Demo – doe alsof ik ben:</span><div class="filters"><button data-demoloc="wifi" class="${S.demoLoc === 'wifi' ? 'active' : ''}">Op de wifi</button><button data-demoloc="op" class="${!S.demoLoc || S.demoLoc === 'op' ? 'active' : ''}">Op locatie (gps)</button><button data-demoloc="buiten" class="${S.demoLoc === 'buiten' ? 'active' : ''}">Thuis</button></div></div>` : ''}
  </div>`;
}

function bindClock(el) {
  if (!el.isConnected) return;   // oudere laadactie: niet de klok van het huidige scherm stoppen
  clearInterval(S.timer); clearInterval(S.tick);
  paintRing(el);
  if ($('[data-clockcard]', el)) {
    let n = 0;
    const id = setInterval(() => {
      if (!el.isConnected) return clearInterval(id);
      paintRing(el); n++;
      const r = $('[data-ring]', el), now = Date.now();
      // dienst begint of eindigt, of elke 2 minuten: opnieuw ophalen (rooster kan intussen zijn aangepast)
      const crossed = r && ((r.dataset.start && Math.abs(now - Number(r.dataset.start)) < 31000) || (r.dataset.end && Math.abs(now - Number(r.dataset.end)) < 31000) || (r.dataset.to && Math.abs(now - Number(r.dataset.to)) < 31000));
      if (crossed || n % 4 === 0) calmRerender();
    }, 30000); S.tick = id;
  }
  if ($('[data-tick]', el)) { const id = setInterval(() => {
    const a = $('[data-tick]', el), b = $('[data-ticks]', el); if (!a || !a.isConnected) return clearInterval(id);
    const d = new Date(); a.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`; b.textContent = `:${pad(d.getSeconds())}`;
  }, 1000); S.tick = id; }
  S.timer = setInterval(async () => {
    if (!el.isConnected) return;
    const live = $('[data-live]', el); if (!live) return;
    const [open] = (await store.openEntries()).filter(e => e.id === live.dataset.live);
    if (open) live.textContent = `${fmtDur(entryHours(open))} gewerkt${open.break_minutes ? ` · ${open.break_minutes}\u00a0min pauze` : ''}`;
  }, 30000);
}

// Doorgegeven tijd: alleen de pauze anders? Zeg dat dan, in plaats van twee keer dezelfde tijden
function corrSame(x) { return tDate(x.corr_in) === tDate(x.clock_in) && tHM(x.corr_in) === tHM(x.clock_in) && tHM(x.corr_out) === tHM(x.clock_out); }
function corrTitle(x, e, sh) {
  const n = esc((e.name || '').split(' ')[0]), b = x.corr_break == null ? null : Number(x.corr_break) || 0, nu = breakOf(x, sh);
  if (corrSame(x) && b != null) return `✎ ${n} geeft ${b ? b + '\u00a0min pauze' : 'geen pauze'} door (nu ${nu}\u00a0min). De tijden blijven ${tHM(x.clock_in)} – ${tHM(x.clock_out)}.`;
  return `✎ ${n} geeft een andere tijd door: ${tDate(x.corr_in) !== tDate(x.clock_in) ? esc(fmtShort(tDate(x.corr_in))) + ' ' : ''}${tHM(x.corr_in)} – ${tHM(x.corr_out)}${b != null ? (b ? ` · ${b}\u00a0min pauze` : ' · geen pauze') : ''}`;
}
// 'Je bent 2093 meter van de werklocatie. Klokken kan alleen op locatie.' → 'Je bent 2,1 km van de zaak.'
function locText(m) {
  const x = String(m || '').match(/^Je bent (\d+) meter van de werklocatie\./);
  if (!x) return m;
  const n = Number(x[1]);
  return `Je bent ${n >= 1000 ? String((n / 1000).toFixed(1)).replace('.', ',') + ' km' : n + ' meter'} van de zaak.`;
}
async function doClock(action, btn) {
  const needLoc = action === 'in' || action === 'uit';
  const label = btn.textContent;
  btn.disabled = true;
  const fn0 = (S.me.name || '').split(' ')[0], late0 = new Date().getHours() >= 17 || new Date().getHours() < 5;
  const done = { in: 'Ingeklokt. Bon service!', uit: `Uitgeklokt. Merci, ${fn0}. ${late0 ? 'Bonne soirée.' : 'Bonne journée.'}`, pauze_start: 'Pauze gestart. Bon appétit!', pauze_eind: 'Pauze gestopt' };
  let st0 = {};
  try { st0 = needLoc ? await store.settings() : {}; } catch (e) { btn.disabled = false; btn.textContent = label; return toast(errMsg(e), 'error'); }
  let pos = null, ot = null, otUntil = null, open = null, sh = null;
  if (action === 'uit' && st0.plan_leading !== false) try {   // slechte verbinding: knop weer bruikbaar en een duidelijke melding
    [open] = (await store.openEntries()).filter(e => e.employee_id === S.me.id);
    if (open) {
      const d0 = tDate(open.clock_in);
      sh = matchShift(open, (await store.shifts(iso(addDays(parse(d0), -1)), iso(addDays(parse(d0), 1)))).filter(x => x.employee_id === S.me.id && x.published !== false));
      if (sh) {
        const pe = shiftWindow(sh)[1], over = Math.round((Date.now() - pe) / 60000);
        if (over >= (st0.plan_margin_min ?? 5)) {
          ot = await askOvertime(pe, over);
          if (ot === null) { btn.disabled = false; btn.textContent = label; return; }
          if (typeof ot === 'object') { otUntil = ot.until; ot = ot.why; }
        }
      }
    }
  } catch (e) { btn.disabled = false; btn.textContent = label; return toast(errMsg(e), 'error'); }
  // 'Ja, tot …': de eindtijd meteen als correctie doorgeven (de directie keurt die goed)
  const stoppedAt = async () => {
    if (!otUntil || !open || otUntil > Date.now() - 60e3) return;
    try {
      await store.requestCorrection({ entry: open.id, shift: sh?.id, start: open.clock_in, end: otUntil.toISOString(), brk: breakOf({ ...open, clock_out: otUntil.toISOString() }, sh, st0), reason: `Gestopt om ${tHM(otUntil)} (doorgegeven bij uitklokken)` });
    } catch (e) { toast('Uitgeklokt, maar je eindtijd is niet doorgegeven: ' + errMsg(e) + ' Geef hem door bij Mijn uren.', 'error'); }
  };
  try {
    // Eerst via de wifi van de zaak (geen locatievraag); lukt dat niet, dan via gps
    if (needLoc && hasWifi(st0)) {
      btn.textContent = 'Wifi controleren…';
      try { await store.clock(action, null, null, ot); if (action === 'uit') S.msCache = null; await stoppedAt(); toast(done[action]); return rerender(); }
      catch (e) { if (e.code !== 'LC001') throw e; }
    }
    if (needLoc) { btn.textContent = 'Locatie bepalen…'; pos = await getPosition(); }
    await store.clock(action, pos, null, ot);
    if (action === 'uit') S.msCache = null;
    await stoppedAt();
    toast(done[action]); rerender();
  } catch (e) {
    btn.disabled = false; btn.textContent = label;
    const st = await store.settings().catch(() => st0 || {});
    if (e.code === 'LC001' && st.allow_override) {
      openDialog(action === 'in' ? 'Inklokken buiten locatie' : 'Uitklokken buiten locatie', `
        <div class="warnbox">${esc(locText(e.message))} Klok je toch ${action === 'in' ? 'in' : 'uit'}? Schrijf erbij waarom; de directie controleert dit.</div>
        <label class="field">Waarom klok je niet op de werklocatie? (de directie ziet dit)<textarea name="reason" required placeholder="Bijv. catering op locatie, inkoop bij de groothandel"></textarea></label>
        <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Toch ${action === 'in' ? 'inklokken' : 'uitklokken'}</button></div>`, {
        async onSubmit(fd) { await store.clock(action, pos, fd.get('reason'), ot); await stoppedAt(); toast(done[action] + ' (gemarkeerd voor controle)'); rerender(); },
      });
    } else toast(errMsg(e), 'error');
  }
}

function clockClicks(ev) {
  const c = ev.target.closest('[data-clock]'); if (c) { doClock(c.dataset.clock, c); return true; }
  const d = ev.target.closest('[data-demoloc]'); if (d) { S.demoLoc = d.dataset.demoloc; rerender(); return true; }
  return false;
}

function settingsDialog(st) {
  openDialog('Klokinstellingen', `
    <div class="wifibox">
      <strong>⏱ Uren berekenen</strong>
      <label class="check"><input type="checkbox" name="plan_leading" ${st.plan_leading !== false ? 'checked' : ''}> Planning is leidend: te vroeg inklokken telt nooit mee, na het einde uitklokken alleen met goedgekeurde overuren</label>
      <label class="field" style="width:100%">Kloktijden naar beneden afronden<select name="clock_round">${[[10, 'Per 10 minuten (22:13 → 22:10, 13:36 → 13:30)'], [5, 'Per 5 minuten (22:13 → 22:10, 13:36 → 13:35)'], [15, 'Per kwartier (22:13 → 22:00, 13:36 → 13:30)'], [0, 'Niet afronden (op de minuut)']].map(([v, l]) => `<option value="${v}" ${Number(st.clock_round ?? 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field" style="width:100%">Goedgekeurde overuren naar beneden afronden<select name="overtime_round">${[[5, 'Per 5 minuten (23:44 → 23:40)'], [15, 'Per kwartier (23:40 → 23:30, 23:50 → 23:45)'], [30, 'Per half uur (23:40 → 23:30)'], [0, 'Niet afronden (op de minuut)']].map(([v, l]) => `<option value="${v}" ${Number(st.overtime_round ?? 30) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field" style="width:100%">Vraag “Heb je langer gewerkt?” vanaf … minuten na einde dienst<input type="number" name="plan_margin_min" min="0" max="60" step="1" value="${st.plan_margin_min ?? 5}"></label>
      <p class="hint">De echte kloktijden blijven altijd bewaard (verplicht volgens de Arbeidstijdenwet).</p>
    </div>
    <strong style="margin-top:4px">📍 Werklocatie (gps)</strong>
    <p class="hint">Klokken kan alleen binnen de straal rond dit punt. Tip: sta in de zaak en tik op <strong>Gebruik mijn huidige locatie</strong>.</p>
    <button type="button" class="btn" data-here>📍 Gebruik mijn huidige locatie</button>
    <div class="row keep">
      <label class="field">Breedtegraad<input name="lat" inputmode="decimal" value="${st.lat ?? ''}"></label>
      <label class="field">Lengtegraad<input name="lng" inputmode="decimal" value="${st.lng ?? ''}"></label>
    </div>
    <label class="field">Straal in meters (aanbevolen 100–200)<input type="number" name="radius_m" min="25" max="2000" step="25" value="${st.radius_m || 150}" required></label>
    <label class="check"><input type="checkbox" name="allow_override" ${st.allow_override !== false ? 'checked' : ''}> Buiten de straal toch toestaan met een reden (wordt gemarkeerd voor controle)</label>
    <div class="wifibox">
      <strong>📶 Wifi van de zaak</strong>
      <p class="hint">Wie op de wifi van de zaak zit, kan direct klokken — zonder gps. Verbind <em>dit toestel</em> met de wifi van Lilou en tik op de knop. Werkt alleen met een vast internetadres (vraag je provider).</p>
      <div class="wifilist">${(st.wifi_ips || []).map(ip => `<span class="pill ok">${esc(ip)} <button type="button" class="linkbtn small" data-wifidel="${esc(ip)}" aria-label="Verwijderen">✕</button></span>`).join('') || '<span class="muted small">Nog geen netwerk ingesteld.</span>'}</div>
      <button type="button" class="btn sm" data-wifiadd>Huidig netwerk toevoegen</button>
    </div>
    <p class="hint" data-maplink>${st.lat != null ? `Controleer op de kaart: <a href="https://www.google.com/maps?q=${st.lat},${st.lng}" target="_blank" rel="noopener">${st.lat}, ${st.lng}</a>` : ''}</p>
    <div class="dlg-foot"><span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    onReady(dlg) {
      $('[data-wifiadd]', dlg).onclick = async () => {
        try { const ip = await store.registerWifi(); toast(`Netwerk toegevoegd (${ip})`); dlg.close(); settingsDialog(await store.settings()); } catch (e) { toast(errMsg(e), 'error'); }
      };
      $$('[data-wifidel]', dlg).forEach(b => (b.onclick = async () => {
        await store.saveSettings({ wifi_ips: (st.wifi_ips || []).filter(x => x !== b.dataset.wifidel) }); toast('Netwerk verwijderd'); dlg.close(); settingsDialog(await store.settings());
      }));
      $('[data-here]', dlg).onclick = async () => {
        const b = $('[data-here]', dlg); b.textContent = 'Locatie bepalen…';
        const p = store.demo ? { lat: st.lat, lng: st.lng, accuracy: 10 } : await getPosition();
        b.textContent = '📍 Gebruik mijn huidige locatie';
        if (!p) return toast('Locatie niet beschikbaar. Sta locatietoegang toe in je browser.', 'error');
        $('[name=lat]', dlg).value = p.lat.toFixed(6); $('[name=lng]', dlg).value = p.lng.toFixed(6);
        toast(`Locatie overgenomen (nauwkeurigheid ±${Math.round(p.accuracy)} m)`);
      };
    },
    async onSubmit(fd) {
      const rawLat = String(fd.get('lat')).trim(), rawLng = String(fd.get('lng')).trim();
      const lat = rawLat ? Number(rawLat.replace(',', '.')) : null, lng = rawLng ? Number(rawLng.replace(',', '.')) : null;
      if ((lat == null) !== (lng == null)) throw new Error('Vul zowel breedte- als lengtegraad in.');
      if (lat != null && (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) throw new Error('Ongeldige coördinaten.');
      if (lat == null && !(st.wifi_ips || []).length) throw new Error('Stel een gps-locatie of een wifi-netwerk in.');
      await store.saveSettings({ lat, lng, radius_m: Number(fd.get('radius_m')), allow_override: fd.get('allow_override') === 'on', plan_leading: fd.get('plan_leading') === 'on', plan_margin_min: Math.max(0, Number(fd.get('plan_margin_min')) || 0), ...('clock_round' in st || Number(fd.get('clock_round')) ? { clock_round: [0, 5, 10, 15].includes(Number(fd.get('clock_round'))) ? Number(fd.get('clock_round')) : 0 } : {}), ...('overtime_round' in st || Number(fd.get('overtime_round')) !== 30 ? { overtime_round: [0, 5, 15, 30].includes(Number(fd.get('overtime_round'))) ? Number(fd.get('overtime_round')) : 30 } : {}) });
      toast('Instellingen opgeslagen'); rerender();
    },
  });
}

function entryDialog(e, emps, defaults = {}) {
  const isNew = !e.id;
  const date = e.clock_in ? tDate(e.clock_in) : defaults.date || todayIso();
  openDialog(isNew ? 'Registratie toevoegen' : 'Registratie aanpassen', `
    <label class="field">Medewerker<select name="employee_id" ${isNew ? '' : 'disabled'}>${emps.map(x => `<option value="${x.id}" ${x.id === (e.employee_id || defaults.employee_id) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <div class="row three keep">
      <label class="field">Datum<input type="date" name="date" value="${date}" required></label>
      <label class="field">In<input type="time" name="in" value="${e.clock_in ? tHM(e.clock_in) : defaults.start || ''}" required></label>
      <label class="field">Uit<input type="time" name="out" value="${e.clock_out ? tHM(e.clock_out) : defaults.end || ''}"></label>
    </div>
    <div class="row keep">
      <label class="field">Pauze (min)<input type="number" name="break_minutes" min="0" step="5" value="${e.id ? (breakGiven(e) ? Number(e.break_minutes) || 0 : '') : defaults.pauze ?? ''}" placeholder="${e.id && e.clock_out ? `automatisch (${breakOf(e, defaults.sh)} min)` : 'automatisch'}"></label>
      <label class="field">Status<select name="status">${['pending', 'approved', 'rejected'].map(k => `<option value="${k}" ${(e.status === k || (k === 'approved' && (isNew || e.status === 'open'))) ? 'selected' : ''}>${ESTATUS[k]}</option>`).join('')}</select></label>
    </div>
    <label class="field">Overuren (na einde dienst)<select name="overtime_status">${[['', 'Geen'], ['requested', 'Aangevraagd'], ['approved', 'Goedgekeurd'], ['rejected', 'Afgekeurd']].map(([k, l]) => `<option value="${k}" ${(e.overtime_status || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="check small"><input type="checkbox" name="early_ok" ${e.early_ok ? 'checked' : ''}> Eerder begonnen telt mee (vóór het begin van de dienst)</label>
    ${e.overtime_reason ? `<div class="warnbox">Toelichting overuren: ${esc(e.overtime_reason)}</div>` : ''}
    ${e.reason ? `<div class="warnbox">Reden medewerker: ${esc(e.reason)}</div>` : ''}
    <label class="field">Notitie leiding<input name="manager_note" value="${esc(e.manager_note || '')}" placeholder="Bijv. vergeten uit te klokken, gecorrigeerd"></label>
    <p class="hint">Laat “Uit” leeg als de medewerker nog aan het werk is. Een eindtijd vóór de begintijd telt als de volgende dag.</p>
    ${isNew ? '' : '<details class="history" data-history><summary>Geschiedenis van wijzigingen</summary><div class="hint">Laden…</div></details>'}
    <div class="dlg-foot">${isNew ? '' : '<button class="btn danger" value="delete" formnovalidate>Verwijderen</button>'}<span class="spacer"></span><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`, {
    onReady(dlg) { const h = $('[data-history]', dlg); if (h) h.addEventListener('toggle', () => { if (h.open && !h.dataset.loaded) { h.dataset.loaded = 1; historyHTML(e.id).then(x => { $('div', h).outerHTML = x; }); } }); },
    async onSubmit(fd, action) {
      if (action === 'delete') { if (!await ask('Deze registratie verwijderen?')) throw 'cancel'; await store.deleteEntry(e.id); toast('Registratie verwijderd'); return rerender(); }
      const d = parse(fd.get('date'));
      const mk = t => { const [h, m] = t.split(':').map(Number); const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
      const cin = mk(fd.get('in'));
      let cout = fd.get('out') ? mk(fd.get('out')) : null;
      if (cout && cout <= cin) { cout = new Date(cout); cout.setDate(cout.getDate() + 1); }
      // Ongewijzigde tijden exact laten staan (geen schijnwijziging in het logboek)
      const same = (ts, d2) => ts && d2 && tHM(ts) === tHM(d2) && Math.abs(new Date(ts) - d2) < 60000;
      const cinIso = same(e.clock_in, cin) ? e.clock_in : cin.toISOString();
      const coutIso = cout ? (same(e.clock_out, cout) ? e.clock_out : cout.toISOString()) : null;
      const payload = { clock_in: cinIso, clock_out: coutIso, status: cout ? fd.get('status') : 'open', manager_note: fd.get('manager_note').trim() || null, overtime_status: fd.get('overtime_status') || null, early_ok: fd.get('early_ok') === 'on' };
      // Pauze: leeg = automatisch (standaardpauze); een getal (ook 0) legt de pauze vast. Alleen meesturen als er iets veranderde.
      const bv = String(fd.get('break_minutes') ?? '').trim(), bn = Math.max(0, Math.round(Number(bv)) || 0);
      if (isNew) Object.assign(payload, bv === '' ? { break_minutes: 0, break_set: false } : { break_minutes: bn, break_set: true });
      else if (bv === '' ? breakGiven(e) : !breakGiven(e) || bn !== (Number(e.break_minutes) || 0)) Object.assign(payload, bv === '' ? { break_minutes: 0, break_set: false } : { break_minutes: bn, break_set: true });
      if (cout && e.break_started_at) {   // stond nog op pauze: pauze tot de eindtijd meetellen, tenzij de pauze hierboven is ingevuld
        payload.break_started_at = null;
        if (!('break_minutes' in payload)) Object.assign(payload, { break_minutes: (Number(e.break_minutes) || 0) + Math.max(0, Math.round((cout - new Date(e.break_started_at)) / 60000)), break_set: true });
      }
      if (isNew) payload.employee_id = fd.get('employee_id'); else payload.id = e.id;
      await store.saveEntry(payload); toast('Registratie opgeslagen'); rerender();
    },
  });
}

// Leesbare geschiedenis uit het logboek
const AUDIT_LABEL = { clock_in: 'In', clock_out: 'Uit', break_minutes: 'Pauze (min)', status: 'Status', overtime_status: 'Overuren', early_ok: 'Eerder begonnen telt mee', manager_note: 'Notitie', flags: 'Meldingen', hourly_wage: 'Uurloon', monthly_salary: 'Maandloon', no_holiday_pay: 'Loon inclusief vakantiegeld', cao_status: 'Vakkracht (cao)', tvt_correction: 'Correctie tijd voor tijd', birth_date: 'Geboortedatum', leave_hours_year: 'Verlofuren per jaar', leave_opening: 'Beginsaldo verlof', role: 'Rol', contract_hours: 'Contracturen', active: 'Actief', name: 'Naam', email: 'E-mail', position: 'Functie' };
const auditVal = (k, v) => {
  if (v == null || v === '') return '—';
  if (k === 'clock_in' || k === 'clock_out') return `${fmtShort(tDate(v))} ${tHM(v)}`;
  if (k === 'status') return ESTATUS[v] || STATUS[v] || v;
  if (k === 'overtime_status') return { requested: 'aangevraagd', approved: 'goedgekeurd', rejected: 'afgekeurd' }[v] || v;
  if (k === 'early_ok' || k === 'no_holiday_pay') return v ? 'ja' : 'nee';
  if (k === 'flags') return (v || []).map(f => FLAG[f] || f).join(', ') || '—';
  if (k === 'monthly_salary') return '€ ' + decS(Number(v).toFixed(2));
  if (k === 'hourly_wage') return '€ ' + decS(Number(v).toFixed(2));
  if (typeof v === 'boolean') return v ? 'ja' : 'nee';
  return String(v);
};
async function historyHTML(rowId) {
  let rows = [];
  try { rows = await store.audit(rowId); } catch (e) { return `<p class="hint">${esc(errMsg(e))}</p>`; }
  if (!rows.length) return '<p class="hint">Nog geen wijzigingen door de directie.</p>';
  return `<ul class="auditlist">${rows.map(a => {
    const keys = Object.keys(a.new || a.old || {}).filter(k => AUDIT_LABEL[k]);
    const what = a.action === 'insert' ? 'Toegevoegd' : a.action === 'delete' ? 'Verwijderd'
      : keys.map(k => `${AUDIT_LABEL[k]}: ${esc(auditVal(k, a.old?.[k]))} → <strong>${esc(auditVal(k, a.new?.[k]))}</strong>`).join('<br>');
    return what ? `<li><small>${esc(fmtShort(tDate(a.at)))} ${tHM(a.at)} · ${esc(a.actor_name || 'Systeem')}</small><div>${what}</div></li>` : '';
  }).join('')}</ul>`;
}

async function viewClockMgr(el) {
  const from = iso(S.week), to = iso(addDays(S.week, 6)), lead = !isMgr();   // lead = shiftleader: goedkeuren, niet aanpassen; eigen uren niet
  const liveLead = async () => (await store.clockedToday()).filter(x => !x.clock_out).map(x => ({ id: 'c' + x.employee_id, employee_id: x.employee_id, clock_in: x.clock_in, clock_out: null, break_started_at: x.on_break ? x.clock_in : null, break_minutes: 0, flags: [] }));
  // 'Te controleren' kijkt ook terug (op maandag staat het weekend al in de vorige week); 'Alles' toont alleen de gekozen week
  const back = [from, iso(addDays(new Date(), -42))].sort()[0];
  const [emps0, entries, shifts, open, st, reqsK] = await Promise.all([store.employees(), lead ? store.leadEntries(back, to) : store.entries(back, to), store.shifts(iso(addDays(parse(back), -1)), to), lead ? liveLead() : store.openEntries(), store.settings(), store.requests().catch(() => [])]);
  const mgrIds = new Set(emps0.filter(e => e.role === 'manager').map(e => e.id));
  const mine = x => lead && (x.employee_id === S.me.id || mgrIds.has(x.employee_id));   // shiftleader: eigen uren en die van de directie keurt de directie goed
  const emps = sortEmps(emps0);
  const byId = Object.fromEntries(emps.map(e => [e.id, e]));
  const today = todayIso(), now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
  const wl = weekLabel(S.week);
  S.clockFilter ||= 'check';
  const todayShift = shifts.find(s => s.employee_id === S.me.id && s.date === today);

  // Signalen
  const notIn = shifts.filter(s => s.employee_id && s.date === today && s.published && shiftWindow(s)[0].getTime() + 10 * 60e3 < now.getTime() && shiftWindow(s)[1] > now && !awayDuring(reqsK, s)
    && !open.some(o => o.employee_id === s.employee_id) && !entries.some(x => x.employee_id === s.employee_id && tDate(x.clock_in) === today));
  const forgot = open.filter(o => (now - new Date(o.clock_in)) / 3600000 > 12);
  const pending = entries.filter(x => x.status === 'pending');
  const isClean = x => { const sh = matchShift(x, shifts); return !mine(x) && !(sh && earlyAsk(x, sh, st)) && !x.flags?.length && x.corr_status !== 'requested' && x.overtime_status !== 'requested' && sh && Math.abs(paidOf(x, sh, st).hours - shiftHours(sh)) <= 0.25; };
  const list0 = (S.clockFilter === 'check' ? pending : entries.filter(x => x.clock_out && tDate(x.clock_in) >= from && tDate(x.clock_in) <= to)).slice().sort((a, b) => b.clock_in.localeCompare(a.clock_in));
  const list = lead && S.clockFilter === 'check' ? list0.filter(x => !mine(x)) : list0, waitMgr = lead && S.clockFilter === 'check' ? list0.filter(mine) : [];
  const pendingMine = lead ? pending.filter(x => !mine(x)) : pending;

  const entryCard = x => {
    const e = byId[x.employee_id] || { name: '?' };
    const sh = matchShift(x, shifts);
    const h = entryHours(x), p = paidOf(x, sh, st), diff = sh && x.clock_out ? p.hours - shiftHours(sh) : null;
    const pe = sh ? shiftWindow(sh)[1] : null;
    const otBox = x.overtime_status === 'requested'
      ? `<div class="otbox"><strong>⏱ Overuren aangevraagd: ${tHM(pe)} – ${tHM(x.clock_out)} (+${p.overRaw} min${p.overRaw !== p.overMin ? `, telt +${p.overMin} min` : ''})</strong>${x.overtime_reason ? `<span>“${esc(x.overtime_reason)}”</span>` : ''}</div>`
      : x.overtime_status === 'approved' ? `<span class="pill ok">Overuren goedgekeurd (+${p.overMin} min)</span>`
      : x.overtime_status === 'rejected' ? '<span class="pill">Overuren afgekeurd</span>'
      : p.why.includes('laat') && p.overRaw >= (st.plan_margin_min ?? 5) ? `<p class="hint" style="margin:8px 0 0">Uitgeklokt om ${tHM(x.clock_out)}, telt tot ${tHM(pe)} — geen overuren opgegeven.</p>` : '';
    const earlyBox = x.early_ok && earlyMin(x, sh, st) > 0 ? `<span class="pill ok">Eerder begonnen telt mee (vanaf ${tHM(p.start)})</span>`
      : x.status === 'pending' && sh && earlyAsk(x, sh, st) ? `<p class="hint" style="margin:8px 0 0">Ingeklokt om ${tHM(x.clock_in)}, de dienst begon om ${tHM(shiftWindow(sh)[0])}. Bij goedkeuren kies je of dat meetelt.</p>` : '';
    const flags = (x.flags || []).filter(f => !lead || !/locatie/.test(f)).map(f => `<span class="pill warn">${esc(FLAG[f] || f)}${f.includes('buiten') && (f.startsWith('in') ? x.in_distance_m : x.out_distance_m) ? ` · ${(f.startsWith('in') ? x.in_distance_m : x.out_distance_m)} m` : ''}</span>`).join('');
    return `<article class="card entry">
      <div class="entry-head"><span class="dot" style="background:${esc(e.color || COLORS[0])};margin:0"></span><strong>${esc(e.name)}</strong><span class="muted small">${esc(fmtShort(tDate(x.clock_in)))}</span><span class="status ${x.status === 'approved' ? 'approved' : x.status === 'rejected' ? 'rejected' : 'pending'}">${ESTATUS[x.status]}</span></div>
      <div class="entry-grid">
        <div><small>Gepland</small><b>${sh ? `${hm(sh.start_time)} – ${hm(sh.end_time)}` : '—'}</b><span>${sh ? fmtH(shiftHours(sh)) : 'geen dienst'}</span></div>
        <div><small>Geklokt</small><b>${tHM(x.clock_in)} – ${x.clock_out ? tHM(x.clock_out) : '…'}</b><span>${fmtH(h)} · ${breakOf(x, sh)}\u00a0min pauze${breakPlanned(x, sh) ? ' (standaard)' : ''}${x.in_method && !lead ? ` · ${x.in_method === 'wifi' ? ico('wifi') + 'wifi' : ico('pin') + 'gps'}` : ''}</span></div>
        <div><small>Telt mee</small><b class="${p.adjusted ? 'warnc' : ''}">${tHM(p.start)} – ${x.clock_out ? tHM(p.end) : '…'}</b><span>${fmtH(p.hours)}${diff == null ? '' : Math.abs(diff) <= 0.25 ? ' · volgens planning' : ` · ${fmtDiff(diff)} t.o.v. planning`}</span></div>
      </div>
      ${x.corr_status === 'requested' ? `<div class="corrbox"><strong>${corrTitle(x, e, sh)}</strong><span data-noi18n>“${esc(x.corr_reason || '')}”</span>${corrSame(x) ? '' : `<span class="muted small">Nu geklokt: ${tHM(x.clock_in)} – ${tHM(x.clock_out)}</span>`}${mine(x) ? '' : `<div class="req-actions"><button class="btn sm ok" data-corrok="${x.id}">Tijd overnemen</button><button class="btn sm" data-corrno="${x.id}">Niet overnemen</button></div>`}</div>` : ''}
      ${otBox}${earlyBox}
      ${flags || x.edited ? `<div class="entry-flags">${flags}${x.edited ? '<span class="pill">aangepast</span>' : ''}</div>` : ''}
      ${x.reason ? `<p class="note">“${esc(x.reason)}”</p>` : ''}${x.manager_note ? `<p class="reply"><strong>Notitie:</strong> ${esc(x.manager_note)}</p>` : ''}
      ${mine(x) ? (x.status === 'pending' ? '<p class="hint" style="margin:8px 0 0">Deze uren keurt de directie goed.</p>' : '') : `<div class="req-actions${x.status === 'pending' && x.overtime_status === 'requested' ? ' ot' : ''}">${x.status === 'pending' && x.corr_status === 'requested' ? '<span class="hint small corrfirst">Kies eerst hierboven of je de doorgegeven tijd overneemt. Daarna keur je de uren goed.</span>' : ''}${x.status === 'pending' && x.corr_status !== 'requested' ? (x.overtime_status === 'requested' ? (sh && p.overMin === 0 ? `<button class="btn sm ok" data-eok="${x.id}|rejected">Goedkeuren</button><span class="hint small">De ${p.overRaw} min overuren vallen weg door de afronding (${otRoundMin(st)} min).</span>` : `<button class="btn sm ok" data-eok="${x.id}|approved">Goedkeuren mét overuren${pe ? ` (tot ${tHM(new Date(pe.getTime() + p.overMin * 60e3))})` : ''}</button><button class="btn sm" data-eok="${x.id}|rejected">Goedkeuren zonder overuren${pe ? ` (tot ${tHM(pe)})` : ''}</button>`) : `<button class="btn sm ok" data-eok="${x.id}">Goedkeuren</button>`) : ''}${lead ? '' : `<button class="btn sm" data-eedit="${x.id}">Aanpassen</button>`}${x.status === 'pending' && x.clock_out ? `<button class="btn sm danger" data-eno="${x.id}">Afkeuren</button>` : ''}</div>`}
    </article>`;
  };

  el.innerHTML = `
    <div class="page-head"><div><h1>Klokken</h1><p>Wie is er aan het werk, en gewerkte uren controleren.${lead ? ' Je eigen uren keurt de directie goed.' : ''}</p></div>
      ${lead ? '' : `<div class="actions"><button class="btn" data-settings>${ico('gear')}Instellingen</button><button class="btn" data-newentry>+ Registratie</button></div>`}</div>
    ${!lead && st.lat == null ? '<div class="warnbox" style="margin-bottom:14px">Stel eerst de <strong>werklocatie</strong> in, anders kan niemand klokken.</div>' : ''}
    <div class="clock-top">
      ${await clockCard(todayShift)}
      <div class="card pad live">
        <h3>Nu aan het werk <span class="muted">(${open.length})</span></h3>
        ${open.length ? `<ul class="livelist">${open.map(o => { const e = byId[o.employee_id] || {}; return `<li><span class="pulse ${o.break_started_at ? 'brk' : 'on'}"></span><strong>${esc(e.name || '?')}</strong><span class="muted">${o.break_started_at ? 'pauze' : 'sinds ' + tHM(o.clock_in)}${lead ? '' : ' · ' + fmtDur(entryHours(o))}</span>${(o.flags || []).length ? '<span class="pill warn">buiten locatie</span>' : ''}${lead ? '' : `<button class="linkbtn small" data-eedit="${o.id}">aanpassen</button>`}</li>`; }).join('')}</ul>` : '<p class="hint">Niemand ingeklokt.</p>'}
        ${notIn.length ? `<div class="alert"><strong>Nog niet ingeklokt:</strong> ${notIn.map(s => `${esc(byId[s.employee_id]?.name || '')} (${hm(s.start_time)})`).join(', ')}</div>` : ''}
        ${forgot.length ? `<div class="alert"><strong>Vergeten uit te klokken?</strong> ${forgot.map(o => esc(byId[o.employee_id]?.name || '')).join(', ')} — langer dan 12 uur ingeklokt.</div>` : ''}
      </div>
    </div>
    <div class="toolbar" style="margin-top:22px">
      <div class="weeknav">
        <button class="btn icon" data-act="prev" aria-label="Vorige week">‹</button>
        <div class="label"><strong>${wl.title}</strong><span>${wl.sub}</span></div>
        <button class="btn icon" data-act="next" aria-label="Volgende week">›</button>
      </div>
      <div class="actions">
        <div class="filters"><button data-cf="check" class="${S.clockFilter === 'check' ? 'active' : ''}">Te controleren (${pendingMine.length})</button><button data-cf="all" class="${S.clockFilter === 'all' ? 'active' : ''}">Alles</button></div>
        ${pending.filter(isClean).length ? `<button class="btn ok" data-okall>✓ ${pending.filter(isClean).length} zonder afwijking goedkeuren</button>` : ''}
      </div>
    </div>
    ${list.length ? `<div class="reqs">${list.map(entryCard).join('')}</div>` : `<div class="card empty">${S.clockFilter === 'check' ? 'Alles is gecontroleerd.' : 'Geen registraties deze week.'}</div>`}
    ${waitMgr.length ? `<details class="waitmgr"><summary>Wacht op de directie (${waitMgr.length})</summary><p class="hint">Je eigen uren en die van de directie keurt de directie goed.</p><div class="reqs">${waitMgr.map(entryCard).join('')}</div></details>` : ''}
    <p class="hint" style="margin-top:12px">“Zonder afwijking” = geen locatiemelding en maximaal 15 minuten verschil met de planning.</p>`;

  bindClock(el);
  el.onclick = async ev => {
    if (clockClicks(ev)) return;
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'prev') { S.week = addDays(S.week, -7); return rerender(); }
    if (act === 'next') { S.week = addDays(S.week, 7); return rerender(); }
    if (!lead && ev.target.closest('[data-settings]')) return settingsDialog(st);
    if (!lead && ev.target.closest('[data-newentry]')) return entryDialog({}, emps.filter(e => e.active !== false), { date: today });
    const decide = (id, status, note, ot, early) => lead ? store.leadDecide(id, status, note, ot, early) : store.setEntryStatus(id, status, note, ot, early);
    const cf = ev.target.closest('[data-cf]'); if (cf) { S.clockFilter = cf.dataset.cf; return rerender(); }
    const all = [...entries, ...open];
    const ed = !lead && ev.target.closest('[data-eedit]'); if (ed) { const x = all.find(y => y.id === ed.dataset.eedit); return entryDialog(x, emps, { sh: x && matchShift(x, shifts) }); }
    const cok = ev.target.closest('[data-corrok]');
    if (cok) { try { await store.decideCorrection(cok.dataset.corrok, true); toast('Tijd overgenomen. Keur de uren daarna goed.'); } catch (x) { toast(errMsg(x), 'error'); } return rerender(); }
    const cno = ev.target.closest('[data-corrno]');
    if (cno) return openDialog('Doorgegeven tijd niet overnemen', `<label class="field">Reden (ziet de medewerker)<input name="note" maxlength="200" placeholder="Bijv. je ging om 20:00 weg"></label><div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn danger" value="save">Niet overnemen</button></div>`, {
      async onSubmit(fd) { try { await store.decideCorrection(cno.dataset.corrno, false, String(fd.get('note') || '').trim()); toast('Niet overgenomen'); } catch (x) { toast(errMsg(x), 'error'); } rerender(); } });
    const okB = ev.target.closest('[data-eok]');
    if (okB) {
      const [id, otd] = okB.dataset.eok.split('|'), x0 = all.find(y => y.id === id), sh0 = x0 && matchShift(x0, shifts);
      let early = null;
      if (x0 && sh0 && earlyAsk(x0, sh0, st)) { early = await askEarly(x0, sh0, byId[x0.employee_id], st); if (early === null) return; }
      try { await decide(id, 'approved', null, otd || null, early); } catch (x) { toast(errMsg(x), 'error'); return rerender(); }
      toast(early ? 'Goedgekeurd, eerder begonnen telt mee' : otd === 'approved' ? 'Goedgekeurd, inclusief overuren' : otd === 'rejected' ? 'Goedgekeurd, zonder overuren' : 'Goedgekeurd'); return rerender();
    }
    const no = ev.target.closest('[data-eno]');
    if (no) return openDialog('Registratie afkeuren', `<label class="field">Reden<input name="note" placeholder="Bijv. dubbele registratie"></label><div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn danger" value="save">Afkeuren</button></div>`, {
      async onSubmit(fd) { try { await decide(no.dataset.eno, 'rejected', fd.get('note').trim() || null); toast('Afgekeurd'); } catch (x) { toast(errMsg(x), 'error'); } rerender(); } });
    if (ev.target.closest('[data-okall]')) {
      const ids = pending.filter(isClean).map(x => x.id);
      if (!await ask(`${ids.length} registratie(s) zonder afwijking goedkeuren?`)) return;
      let n = 0; for (const id of ids) { try { await decide(id, 'approved'); n++; } catch (x) { console.warn(x); } }
      toast(`${n} goedgekeurd${n < ids.length ? `, ${ids.length - n} lukte niet` : ''}`); rerender();
    }
  };
}

/* ================= Offertes & facturen ================= */
// Shiftleaders en de directie maken offertes en facturen in Lilou-opmaak (A4, pdf via afdrukken).
// Factuurnummers deelt de database uit bij 'Definitief maken' (doorlopend vanaf het ingestelde beginnummer); daarna ligt de factuur vast.
const OFF_PRESETS0 = [['Menu Lilou 3 gangen', 58, 9], ['Brood & boter', 6.5, 9], ['Pata Negra', 18, 9], ['Open keuken', 7, 9], ['Friandises', 18, 9], ['Koffie / thee', 3.95, 9], ['Water groot (fles)', 6, 9], ['Glas champagne Rothschild', 21, 21]];
const OFF_VW = 'Deze offerte is geldig tot de genoemde datum. Alle prijzen zijn inclusief btw. Dranken die niet in deze offerte staan, worden achteraf berekend op basis van verbruik. Het definitieve aantal gasten ontvangen wij graag uiterlijk drie dagen van tevoren.\nU kunt deze offerte bevestigen door hem ondertekend terug te sturen naar info@lilou-ede.nl.';
const OFF_QF = ['klant', 'tav', 'adres', 'pc', 'mail', 'datum', 'geldig', 'event_date', 'tijd', 'gasten', 'ruimte', 'contact', 'voorwaarden', 'lines'];
const OFF_IF = ['klant', 'tav', 'adres', 'pc', 'mail', 'datum', 'leverdatum', 'vervaldatum', 'kenmerk', 'boekingsregel', 'kassabon', 'lines'];
const OFF_DATES = ['datum', 'geldig', 'event_date', 'leverdatum', 'vervaldatum'];
const offPick = (o, F) => Object.fromEntries(F.map(k => [k, k === 'lines' ? offCleanLines(o.lines) : OFF_DATES.includes(k) ? (o[k] || null) : String(o[k] ?? '').trim()]));
const OFF_QST = { concept: 'Concept', verstuurd: 'Verstuurd', akkoord: 'Akkoord', afgewezen: 'Afgewezen', gefactureerd: 'Gefactureerd' };
const OFF_IST = { concept: 'Concept', definitief: 'Definitief', betaald: 'Betaald', vervallen: 'Vervallen' };
const OFF_PILL = { concept: '', verstuurd: 'warn', akkoord: 'ok', afgewezen: 'bad', gefactureerd: 'ok', definitief: 'warn', betaald: 'ok', vervallen: 'bad' };
const OFF_MND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const OFF_DAG = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const offR2 = x => Math.round((x + Number.EPSILON * Math.sign(x)) * 100) / 100;
const offEur = x => (x < 0 ? '− ' : '') + '€ ' + Math.abs(x).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const offNum = s => (typeof s === 'number' ? s : parseFloat(String(s ?? '').replace(/[€\s]/g, '').replace('−', '-').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0);
const offDate = d => (d ? `${+d.slice(8, 10)} ${OFF_MND[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '');
const offDay = d => (d ? `${OFF_DAG[new Date(d + 'T12:00').getDay()]} ${offDate(d)}` : '');
const offShort = d => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const offPlus = (d, n) => iso(addDays(new Date((d || todayIso()) + 'T12:00'), n));
const offQty = q => String(q).replace('.', ',');
function offCleanLines(ls) {
  return (ls || []).map(l => (l.h != null ? { h: String(l.h).trim() } : { q: offNum(l.q), n: String(l.n ?? '').trim(), p: offR2(offNum(l.p)), b: +l.b === 21 ? 21 : 9 }))
    .filter(l => (l.h != null ? l.h : l.n || l.p));
}
// Prijzen zijn inclusief btw. Per tarief: excl. = totaal incl. / 1,09 of / 1,21 (afgerond op centen), btw = incl. − excl.
function offTotals(lines) {
  const s = { 9: 0, 21: 0 };
  (lines || []).forEach(l => { if (l.h == null) s[+l.b === 21 ? 21 : 9] += offR2(offNum(l.q) * offNum(l.p)); });
  const s9 = offR2(s[9]), s21 = offR2(s[21]), e9 = offR2(s9 / 1.09), e21 = offR2(s21 / 1.21);
  return { s9, s21, e9, e21, b9: offR2(s9 - e9), b21: offR2(s21 - e21), ex: offR2(e9 + e21), tot: offR2(s9 + s21) };
}
const offInvState = i => (i.status === 'definitief' && !i.credit_of && i.vervaldatum && i.vervaldatum < todayIso() ? 'vervallen' : i.status);
const offDaysLate = i => Math.round((new Date(todayIso() + 'T12:00') - new Date(i.vervaldatum + 'T12:00')) / 864e5);
const offPillHTML = st => `<span class="pill ${OFF_PILL[st] || ''}">${(OFF_QST[st] || OFF_IST[st] || st)}</span>`;

// ---------- het document zelf (A4) ----------
function offDocParts(kind, d) {
  const inv = kind === 'i', credit = inv && !!d.credit_of, t = offTotals(d.lines);
  const nr = inv ? (d.nr ? String(d.nr) : 'Concept') : (d.nr || 'Concept');
  const meta = inv
    ? [['Factuurnummer', nr], ['Factuurdatum', offDate(d.datum)], ['Leverdatum', offDate(d.leverdatum)], ['Vervaldatum', credit ? '' : offDate(d.vervaldatum)], ['Onderwerp', d.kenmerk], ['Boekingsregel', d.boekingsregel], ['Kassabon', d.kassabon]]
    : [['Offertenummer', nr], ['Datum', offDate(d.datum)], ['Geldig tot', offDate(d.geldig)], ['Datum event', offDay(d.event_date)], ['Tijd', d.tijd], ['Aantal gasten', d.gasten], ['Ruimte', d.ruimte], ['Contact Lilou', d.contact]];
  const title = inv ? (credit ? 'Creditfactuur' : 'Factuur') : 'Offerte';
  const note = inv
    ? (credit ? `Deze creditfactuur hoort bij ${esc(d.kenmerk.replace(/^Creditfactuur bij /, '') || 'de oorspronkelijke factuur')}. Het bedrag wordt met u verrekend of teruggestort.`
      : `Graag het bedrag vóór ${esc(offDate(d.vervaldatum) || 'de vervaldatum')} overmaken op NL32 INGB 0107 3842 64 t.n.v. Lilou Ede, onder vermelding van factuurnummer ${esc(nr)}.`)
    : esc(d.voorwaarden || '').replace(/\n/g, '<br>');
  const head = `
    <div class="od-top"><img src="brand/lilou-logo-O-rood.png" alt=""><div class="od-ad"><span>Lilou · Pomphuis Ede</span><br><span class="od-g">Klinkenbergerweg 41<br>6711 MJ Ede<br>+31 318 742 125<br>info@lilou-ede.nl<br>${inv ? 'Facturen: administratie@lilou-ede.nl<br>' : ''}lilou-ede.nl</span></div></div>
    <h1 class="od-h1">${title}</h1>
    <div class="od-two">
      <div class="od-aan"><div class="od-lbl">${inv ? 'Aan' : 'Voor'}</div>${[d.klant, d.tav ? (/^t\.?a\.?v/i.test(d.tav) ? d.tav : 't.a.v. ' + d.tav) : '', d.adres, d.pc].filter(Boolean).map(x => `<div>${esc(x)}</div>`).join('')}${d.mail ? `<div class="od-g">${esc(d.mail)}</div>` : ''}</div>
      <div><div class="od-lbl">Gegevens</div><table class="od-meta">${meta.filter(m => m[1]).map(m => `<tr><td>${m[0]}</td><td>${esc(m[1])}</td></tr>`).join('')}</table></div>
    </div>`;
  const rows = (d.lines || []).map(l => (l.h != null
    ? `<tr class="od-grp"><td></td><td colspan="4">${esc(l.h)}</td></tr>`
    : `<tr><td>${esc(offQty(l.q))}</td><td>${esc(l.n)}</td><td class="od-r">${offEur(offNum(l.p))}</td><td class="od-r od-g">${+l.b === 21 ? 21 : 9}%</td><td class="od-r">${offEur(offR2(offNum(l.q) * offNum(l.p)))}</td></tr>`));
  const tail = `
    <div class="od-tot">
      <div><span>Totaal excl. btw</span><span>${offEur(t.ex)}</span></div>
      ${t.s9 || !t.s21 ? `<div><span class="od-g">Btw 9% over ${offEur(t.e9)}</span><span>${offEur(t.b9)}</span></div>` : ''}
      ${t.s21 ? `<div><span class="od-g">Btw 21% over ${offEur(t.e21)}</span><span>${offEur(t.b21)}</span></div>` : ''}
      <div class="od-f"><span>${inv ? (credit ? 'Totaal creditfactuur' : 'Totaal te voldoen') : 'Totaal incl. btw'}</span><span>${offEur(t.tot)}</span></div>
    </div>
    <div class="od-note">${note}</div>
    ${inv ? '' : '<div class="od-ak"><div><div class="od-lbl">Voor akkoord · naam</div><div class="od-ln"></div></div><div><div class="od-lbl">Datum</div><div class="od-ln"></div></div><div><div class="od-lbl">Handtekening</div><div class="od-ln"></div></div></div>'}`;
  return { head, rows, tail, title, nr, cont: `${title} ${nr}${d.klant ? ' · ' + d.klant : ''}` };
}
// Verdeelt het document over pagina's door te meten: regels lopen netjes door, kolomkoppen en voetregel staan op elke pagina.
async function offBuildPages(kind, d, host) {
  const P = offDocParts(kind, d);
  try { await Promise.all([document.fonts.load('10pt LilouDMS'), document.fonts.load('36pt LilouVonca')]); } catch (e) { /* dan met het reservelettertype */ }
  host.innerHTML = '';
  host.className = 'od-host'; host.setAttribute('data-noi18n', ''); host.lang = 'nl';
  const TH = '<thead><tr><th class="od-c1">Aantal</th><th>Omschrijving</th><th class="od-r od-c3">Prijs</th><th class="od-r od-c4">Btw</th><th class="od-r od-c5">Bedrag</th></tr></thead>';
  const mk = (first, table = true) => {
    const page = document.createElement('div');
    page.className = 'od-page';
    page.innerHTML = `<div class="od-body">${first ? P.head : `<div class="od-cont"><span>${esc(P.cont)}</span><span class="od-pn"></span></div>`}${table ? `<table class="od-it${first ? '' : ' od-next'}">${TH}<tbody></tbody></table>` : ''}</div>
      <div class="od-ft"><span>KvK 94197644</span><span>Btw-id NL866675280B01</span><span>IBAN NL32 INGB 0107 3842 64</span></div>`;
    host.append(page);
    return { page, body: page.querySelector('.od-body'), tb: page.querySelector('.od-it tbody') };
  };
  let cur = mk(true);
  const logo = cur.page.querySelector('img');
  if (logo && !logo.complete) await new Promise(r => { logo.onload = logo.onerror = r; setTimeout(r, 3000); });
  const over = c => { const pr = c.page.getBoundingClientRect(); return c.body.getBoundingClientRect().bottom > c.page.querySelector('.od-ft').getBoundingClientRect().top - pr.height / 297 * 3.5; };
  const tmp = document.createElement('tbody');
  for (const r of P.rows) {
    tmp.innerHTML = r;
    const tr = tmp.firstElementChild;
    cur.tb.append(tr);
    if (over(cur) && cur.tb.children.length > 1) {
      tr.remove();
      const prev = cur.tb.lastElementChild;                         // een kopje blijft bij zijn eerste regel
      const carry = prev && prev.classList.contains('od-grp') && cur.tb.children.length > 1 ? prev : null;
      if (carry) carry.remove();
      cur = mk(false);
      if (carry) cur.tb.append(carry);
      cur.tb.append(tr);
    }
  }
  const tail = document.createElement('div');
  tail.innerHTML = P.tail;
  cur.body.append(tail);
  if (over(cur)) { tail.remove(); cur = mk(false, false); cur.body.append(tail); }
  const pages = [...host.children];
  pages.forEach((p, i) => { const pn = p.querySelector('.od-pn'); if (pn) pn.textContent = `pagina ${i + 1} van ${pages.length}`; });
  return { pages: pages.length, name: [P.title, P.nr, d.klant].filter(Boolean).join(' - ').replace(/[\/\\:*?"<>|]/g, '-') };
}
// Pdf: het document wordt afgedrukt (kies 'Opslaan als pdf'); de app zelf wordt daarbij verborgen.
async function offPrint(kind, d) {
  let host = $('#offprint');
  if (!host) { host = document.createElement('div'); host.id = 'offprint'; document.body.append(host); }
  const r = await offBuildPages(kind, d, host);
  host.id = 'offprint';
  const st = document.createElement('style');
  st.textContent = '@page { size: A4; margin: 0 }';
  document.head.append(st);
  const old = document.title;
  document.title = r.name;
  document.body.classList.add('offprinting');
  const done = () => { document.body.classList.remove('offprinting'); document.title = old; st.remove(); host.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  if (window.__offNoPrint) return r;            // tests: opmaak controleren zonder printvenster
  window.print();
  setTimeout(() => { if (document.body.classList.contains('offprinting') && !window.matchMedia('print').matches) done(); }, 60000);
  return r;
}
// Voorbeeld op het scherm: dezelfde pagina's, passend gemaakt in de breedte.
async function offPreviewInto(box, kind, d) {
  box.innerHTML = '<div class="od-fit"><div></div></div>';
  const fit = box.firstElementChild, host = fit.firstElementChild;
  await offBuildPages(kind, d, host);
  const scale = () => { const w = fit.clientWidth, pw = host.firstElementChild ? host.firstElementChild.offsetWidth : 794; host.style.zoom = Math.min(1, w / pw); };
  scale();
  if (window.ResizeObserver) new ResizeObserver(scale).observe(fit);
}
function offPreviewDialog(kind, d) {
  const dlg = openDialog(kind === 'i' ? 'Voorbeeld factuur' : 'Voorbeeld offerte', `<div class="off-prev" data-offprev></div>
    <p class="hint">Kies in het printvenster ‘Opslaan als pdf’. Op de telefoon: tik op het deel-icoon en kies ‘Bewaar in Bestanden’.</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Sluiten</button><button class="btn primary" value="save">Opslaan als pdf</button></div>`,
    { async onSubmit() { await offPrint(kind, d); return false; } });
  dlg.classList.add('wide');
  offPreviewInto($('[data-offprev]', dlg), kind, d);
  return dlg;
}

// ---------- vaste regels (directie) ----------
// Volgende factuurnummer: de directie zet de teller vooruit als er buiten de app een factuur is gemaakt. Een nummer dat al bestaat kan nooit opnieuw.
async function offNumberDialog(after) {
  const [st, inv] = await Promise.all([store.settings(), store.invoices()]);
  const used = Math.max(0, ...inv.map(i => i.nr || 0)), next = Math.max(Number(st.invoice_start) || 1007, used + 1);
  openDialog('Factuurnummer', `<p class="hint">De app deelt factuurnummers uit op volgorde, zonder dubbele nummers. Is er buiten de app een factuur gemaakt? Zet de teller dan hier vooruit.</p>
    <label class="field">Volgende factuur krijgt nummer<input name="invoice_start" type="number" inputmode="numeric" min="${used + 1}" max="9999999" step="1" value="${next}" required></label>
    <p class="hint">${used ? `Hoogste nummer in de app: ${used}. Lager dan ${used + 1} kan niet.` : 'Er is in de app nog geen definitieve factuur.'}</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`,
    { async onSubmit(fd) {
      const n = Number(fd.get('invoice_start'));
      if (!Number.isInteger(n) || n < 1 || n > 9999999) throw new Error('Vul een heel nummer in.');
      if (n <= used) throw new Error(`Nummer ${n} is al gebruikt. Het volgende nummer is minimaal ${used + 1}.`);
      await store.saveSettings({ invoice_start: n });
      toast(`Volgende factuur krijgt nummer ${n}`);
      if (after) after();
    } });
}
document.addEventListener('click', ev => { if (ev.target.closest('[data-offnrset]') && isMgr()) offNumberDialog(S.view === 'offertes' ? rerender : null); });
async function offPresetsDialog(after) {
  const list = (await store.quotePresets()).map(p => ({ ...p }));
  const row = p => `<div class="off-prow"><label class="field">Omschrijving<input name="name" maxlength="80" value="${esc(p.name || '')}" required data-noi18n></label><label class="field">Prijs incl. btw<input name="price" inputmode="decimal" value="${p.price != null ? esc(String(p.price).replace('.', ',')) : ''}" required></label><label class="field">Btw<select name="vat"><option value="9" ${+p.vat !== 21 ? 'selected' : ''}>9%</option><option value="21" ${+p.vat === 21 ? 'selected' : ''}>21%</option></select></label><input type="hidden" name="id" value="${esc(p.id || '')}"><button type="button" class="btn ghost sm" data-prdel aria-label="Regel verwijderen">✕</button></div>`;
  const dlg = openDialog('Vaste regels voor offertes', `<p class="hint">Deze regels staan als knop klaar bij een offerte of factuur. De prijs is daar nog aan te passen.</p>
    <div data-prows>${list.map(row).join('')}</div>
    <div><button type="button" class="btn sm" data-pradd>+ Regel</button></div>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Opslaan</button></div>`,
    { async onSubmit() {
      const out = $$('.off-prow', dlg).map(r => ({ id: $('[name=id]', r).value || null, name: $('[name=name]', r).value.trim(), price: offR2(offNum($('[name=price]', r).value)), vat: +$('[name=vat]', r).value }));
      await store.saveQuotePresets(out);
      toast('Vaste regels opgeslagen');
      if (after) after();
    } });
  dlg.addEventListener('click', ev => {
    if (ev.target.closest('[data-pradd]')) { $('[data-prows]', dlg).insertAdjacentHTML('beforeend', row({})); $$('.off-prow [name=name]', dlg).pop().focus(); }
    const del = ev.target.closest('[data-prdel]'); if (del) del.closest('.off-prow').remove();
  });
}
document.addEventListener('click', ev => { if (ev.target.closest('[data-offpresets]') && isMgr()) offPresetsDialog(S.view === 'offertes' ? rerender : null); });

// ---------- btw splitsen: één regel verdelen over 9% en 21% ----------
function offSplitDialog(line, done) {
  const p = offNum(line.p);
  const dlg = openDialog('Btw splitsen', `<p class="hint">Verdeel de prijs per stuk (${offEur(p)} incl. btw) over een deel met 9% en een deel met 21%. Bijvoorbeeld een arrangement: eten 9%, alcohol 21%.</p>
    <div class="grid2">
      <label class="field">Omschrijving 9%-deel<input name="n9" maxlength="120" value="${esc(line.n ? line.n + ' (eten)' : '')}" required data-noi18n></label>
      <label class="field">Prijs 9%-deel, per stuk<input name="p9" inputmode="decimal" value="${esc(offR2(p / 2).toFixed(2).replace('.', ','))}" required></label>
      <label class="field">Omschrijving 21%-deel<input name="n21" maxlength="120" value="${esc(line.n ? line.n + ' (dranken)' : '')}" required data-noi18n></label>
      <label class="field">Prijs 21%-deel, per stuk<input name="p21" value="" readonly tabindex="-1"></label>
    </div>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" value="save">Splitsen</button></div>`,
    { onSubmit(fd) {
      const p9 = offR2(offNum(fd.get('p9')));
      if (p9 <= 0 || p9 >= p) throw new Error('Het 9%-deel moet tussen € 0 en de hele prijs liggen.');
      done([{ q: line.q, n: String(fd.get('n9')).trim(), p: p9, b: 9 }, { q: line.q, n: String(fd.get('n21')).trim(), p: offR2(p - p9), b: 21 }]);
    } });
  const upd = () => { $('[name=p21]', dlg).value = offEur(Math.max(0, offR2(p - offNum($('[name=p9]', dlg).value)))); };
  $('[name=p9]', dlg).addEventListener('input', upd); upd();
}

// ---------- scherm ----------
async function viewOffertes(el) {
  S.off ||= { tab: 'q', open: null, q: '', st: '', mon: '', by: '' };
  const F = S.off;
  if (F.tab === 'o' && !isMgr()) F.tab = 'q';
  const [quotes, invoices, emps, presets] = await Promise.all([store.quotes(), store.invoices(), store.employees().catch(() => []), store.quotePresets().catch(() => [])]);
  const nameOf = id => (emps.find(e => e.id === id)?.name || '').split(' ')[0] || '—';
  const invNr = i => (i.nr ? String(i.nr) : 'Concept');
  if (F.open) {
    const src = F.open.kind === 'q' ? quotes : invoices;
    const doc = F.open.id ? src.find(x => x.id === F.open.id) : null;
    if (F.open.id && !doc) F.open = null; else return offEditor(el, F.open.kind, doc, { quotes, invoices, presets, nameOf });
  }
  const isQ = F.tab === 'q', isI = F.tab === 'i';
  const all = isQ ? quotes : invoices;
  const stOf = x => (isQ ? x.status : offInvState(x));
  const months = [...new Set(all.map(x => (x.datum || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const makers = [...new Set(all.map(x => x.created_by).filter(Boolean))];
  const needle = F.q.trim().toLowerCase();
  let list = all.filter(x => (!needle || [x.klant, x.tav, x.nr, x.kenmerk, x.mail].some(v => String(v ?? '').toLowerCase().includes(needle)))
    && (!F.st || stOf(x) === F.st) && (!F.mon || (x.datum || '').startsWith(F.mon)) && (!F.by || x.created_by === F.by));
  if (isQ) list.sort((a, b) => (b.nr || '').localeCompare(a.nr || ''));
  else {
    const rank = i => ({ vervallen: 0, definitief: 1, concept: 2, betaald: 3 }[offInvState(i)]);
    list.sort((a, b) => rank(a) - rank(b) || (rank(a) < 2 ? (a.vervaldatum || '').localeCompare(b.vervaldatum || '') : 0) || (b.nr || 1e9) - (a.nr || 1e9) || (b.created_at || '').localeCompare(a.created_at || ''));
  }
  const monLabel = m => `${OFF_MND[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
  const rowOf = x => {
    const st = stOf(x), t = offTotals(x.lines), late = !isQ && st === 'vervallen' ? offDaysLate(x) : 0;
    const nr = isQ ? x.nr : (x.credit_of ? 'Credit ' : '') + invNr(x);
    return `<button type="button" class="offrow" data-offopen="${esc(x.id)}">
      <span class="on"><strong data-noi18n>${esc(nr)}</strong><span data-noi18n>${esc(x.klant || '—')}</span></span>
      <span class="om"><span>${esc(offShort(x.datum))}</span><span data-noi18n>${esc(nameOf(x.created_by))}</span></span>
      <span class="oa" data-noi18n>${offEur(t.tot)}</span>
      <span class="os">${late > 0 ? `<span class="pill bad">${late} ${late === 1 ? 'dag' : 'dagen'} te laat</span>` : offPillHTML(st)}</span>
    </button>`;
  };
  const openInv = invoices.filter(i => ['definitief', 'vervallen'].includes(offInvState(i)) && !i.credit_of);
  let body = '';
  if (F.tab === 'o') {
    const fin = invoices.filter(i => i.status !== 'concept');
    const ms = [...new Set(fin.map(i => i.datum.slice(0, 7)))].sort().reverse();
    const sum = arr => arr.reduce((a, i) => { const t = offTotals(i.lines); a.n++; a.ex += t.ex; a.b9 += t.b9; a.b21 += t.b21; a.tot += t.tot; return a; }, { n: 0, ex: 0, b9: 0, b21: 0, tot: 0 });
    const openSum = offR2(openInv.reduce((a, i) => a + offTotals(i.lines).tot, 0));
    body = `
      <div class="card pad off-open"><div><strong>Openstaand</strong><span data-noi18n>${offEur(openSum)}</span></div><p class="hint">${openInv.length ? `${openInv.length} ${openInv.length === 1 ? 'factuur' : 'facturen'} nog niet betaald${openInv.some(i => offInvState(i) === 'vervallen') ? `, waarvan ${openInv.filter(i => offInvState(i) === 'vervallen').length} te laat` : ''}.` : 'Alle facturen zijn betaald.'}</p></div>
      <div class="card pad"><div class="off-ovh"><h2>Totalen per maand</h2><button type="button" class="btn sm" data-offcsv>Export voor de boekhouder</button></div>
        ${ms.length ? `<div class="tablewrap"><table class="off-tab"><thead><tr><th>Maand</th><th class="r">Facturen</th><th class="r">Excl. btw</th><th class="r">Btw 9%</th><th class="r">Btw 21%</th><th class="r">Totaal</th></tr></thead><tbody>${ms.map(m => { const s = sum(fin.filter(i => i.datum.startsWith(m))); return `<tr><td>${monLabel(m)}</td><td class="r">${s.n}</td><td class="r" data-noi18n>${offEur(offR2(s.ex))}</td><td class="r" data-noi18n>${offEur(offR2(s.b9))}</td><td class="r" data-noi18n>${offEur(offR2(s.b21))}</td><td class="r" data-noi18n><strong>${offEur(offR2(s.tot))}</strong></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">Nog geen definitieve facturen.</p>'}
        <p class="hint">Alleen definitieve facturen tellen mee, op factuurdatum. Webshopfacturen (WEB-…) staan in WooCommerce en horen hier niet bij.</p>
      </div>`;
  } else {
    const stOpts = isQ ? Object.keys(OFF_QST) : ['concept', 'definitief', 'vervallen', 'betaald'];
    body = `
      <div class="off-filters">
        <input class="input" type="search" data-offq placeholder="Zoek op klant of nummer" value="${esc(F.q)}" aria-label="Zoek op klant of nummer">
        <select class="input" data-offf="st" aria-label="Status"><option value="">Alle statussen</option>${stOpts.map(s => `<option value="${s}" ${F.st === s ? 'selected' : ''}>${OFF_QST[s] || OFF_IST[s]}</option>`).join('')}</select>
        <select class="input" data-offf="mon" aria-label="Maand"><option value="">Alle maanden</option>${months.map(m => `<option value="${m}" ${F.mon === m ? 'selected' : ''}>${monLabel(m)}</option>`).join('')}</select>
        <select class="input" data-offf="by" aria-label="Gemaakt door"><option value="">Iedereen</option>${makers.map(id => `<option value="${esc(id)}" ${F.by === id ? 'selected' : ''} data-noi18n>${esc(nameOf(id))}</option>`).join('')}</select>
      </div>
      ${isI ? '<p class="docnote">Betaalt een groep op factuur? Zet de bon in Lightspeed dan ‘op rekening’, anders telt de omzet dubbel.</p>' : ''}
      <div class="card off-list" data-offlist>${list.length ? list.map(rowOf).join('') : `<p class="muted off-empty">${all.length ? 'Niets gevonden met dit filter.' : isQ ? 'Nog geen offertes. Maak de eerste met de knop hierboven.' : 'Nog geen facturen. Maak de eerste met de knop hierboven.'}</p>`}</div>`;
  }
  el.innerHTML = `
    <div class="page-head"><div><h1>Offertes &amp; facturen</h1></div>
      <div class="off-new"><button type="button" class="btn primary" data-offnew="q">+ Nieuwe offerte</button><button type="button" class="btn" data-offnew="i">+ Nieuwe factuur</button></div></div>
    <div class="off-bar"><div class="seg" role="group" aria-label="Onderdeel">
      <button type="button" class="${isQ ? 'on' : ''}" data-offtab="q">Offertes</button><button type="button" class="${isI ? 'on' : ''}" data-offtab="i">Facturen${openInv.length ? ` <span class="off-n">${openInv.length}</span>` : ''}</button>${isMgr() ? `<button type="button" class="${F.tab === 'o' ? 'on' : ''}" data-offtab="o">Overzicht</button>` : ''}
    </div>${isMgr() ? '<span class="off-mgr"><button type="button" class="btn ghost sm" data-offnrset>Factuurnummer</button><button type="button" class="btn ghost sm" data-offpresets>Vaste regels</button></span>' : ''}</div>
    ${body}`;
  el.onclick = async ev => {
    const tab = ev.target.closest('[data-offtab]'); if (tab) { Object.assign(F, { tab: tab.dataset.offtab, st: '', mon: '', by: '', q: '' }); return rerender(); }
    const nw = ev.target.closest('[data-offnew]'); if (nw) { F.open = { kind: nw.dataset.offnew, id: null }; return rerender(); }
    const op = ev.target.closest('[data-offopen]'); if (op) { F.open = { kind: isQ ? 'q' : 'i', id: op.dataset.offopen }; return rerender(); }
    if (ev.target.closest('[data-offcsv]')) {
      const fin = invoices.filter(i => i.status !== 'concept').sort((a, b) => a.nr - b.nr);
      const rows = [['Factuurnummer', 'Factuurdatum', 'Vervaldatum', 'Klant', 'Onderwerp', 'Excl. btw 9%', 'Btw 9%', 'Excl. btw 21%', 'Btw 21%', 'Totaal excl. btw', 'Totaal incl. btw', 'Status', 'Betaald op', 'Gemaakt door'],
        ...fin.map(i => { const t = offTotals(i.lines); return [i.nr, offShort(i.datum), offShort(i.vervaldatum), i.klant, i.kenmerk, t.e9, t.b9, t.e21, t.b21, t.ex, t.tot, OFF_IST[offInvState(i)], i.paid_at ? offShort(i.paid_at.slice(0, 10)) : '', nameOf(i.created_by)]; })];
      return exportCsv('facturen-lilou-' + todayIso(), rows);
    }
  };
  el.onchange = ev => { const f = ev.target.closest('[data-offf]'); if (f) { F[f.dataset.offf] = f.value; rerender(); } };
  const qi = $('[data-offq]', el);
  if (qi) qi.oninput = () => {
    F.q = qi.value; const n = F.q.trim().toLowerCase();
    $$('[data-offopen]', el).forEach(b => { b.hidden = !!n && !b.textContent.toLowerCase().includes(n); });   // meteen filteren zonder het veld te verliezen
  };
}

// Eén offerte of factuur: invullen (concept) of bekijken (daarna).
async function offEditor(el, kind, doc, ctx) {
  const inv = kind === 'i', F = S.off;
  const fresh = () => (inv
    ? { klant: '', tav: '', adres: '', pc: '', mail: '', datum: todayIso(), leverdatum: todayIso(), vervaldatum: offPlus(todayIso(), 14), kenmerk: '', boekingsregel: '', kassabon: '', lines: [{ q: 1, n: '', p: '', b: 9 }], status: 'concept' }
    : { klant: '', tav: '', adres: '', pc: '', mail: '', datum: todayIso(), geldig: offPlus(todayIso(), 14), event_date: null, tijd: '', gasten: '', ruimte: '', contact: S.me.name.split(' ')[0], voorwaarden: OFF_VW, lines: [{ q: 1, n: '', p: '', b: 9 }], status: 'concept' });
  const w = doc ? clone(doc) : fresh();
  w.lines = (w.lines || []).map(l => ({ ...l }));
  const st = inv ? offInvState(w) : w.status;
  const edit = w.status === 'concept';
  const credit = inv && !!w.credit_of;
  const linked = inv ? ctx.quotes.find(q => q.id === w.quote_id) : ctx.invoices.find(i => i.id === w.invoice_id);
  const orig = credit ? ctx.invoices.find(i => i.id === w.credit_of) : null;
  const credits = inv && w.id ? ctx.invoices.filter(i => i.credit_of === w.id) : [];
  const title = inv ? (w.nr ? `${credit ? 'Creditfactuur' : 'Factuur'} ${w.nr}` : w.id ? `${credit ? 'Creditfactuur' : 'Factuur'} (concept)` : 'Nieuwe factuur') : (w.nr ? `Offerte ${w.nr}` : 'Nieuwe offerte');
  const fld = (k, label, o = {}) => `<label class="field${o.wide ? ' wide' : ''}">${label}<input name="${k}" type="${o.type || 'text'}" value="${esc(w[k] ?? '')}" ${o.req ? 'required' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} maxlength="${o.max || 120}" ${o.type === 'date' ? '' : 'data-noi18n'}></label>`;
  const lineHTML = (l, i) => (l.h != null
    ? `<div class="off-line head" data-li="${i}"><input class="input" data-lk="h" value="${esc(l.h)}" maxlength="120" placeholder="Kopje, bv. Tafel 11 · kassabon R123" aria-label="Kopje" data-noi18n><button type="button" class="btn ghost sm" data-ldel aria-label="Regel verwijderen">✕</button></div>`
    : `<div class="off-line" data-li="${i}">
        <label class="lq"><span>Aantal</span><input class="input" data-lk="q" inputmode="decimal" value="${esc(l.q === '' || l.q == null ? '' : offQty(l.q))}" aria-label="Aantal"></label>
        <label class="ln"><span>Omschrijving</span><input class="input" data-lk="n" value="${esc(l.n || '')}" maxlength="160" aria-label="Omschrijving" data-noi18n></label>
        <label class="lp"><span>Prijs incl. btw</span><input class="input" data-lk="p" inputmode="decimal" value="${l.p === '' || l.p == null ? '' : esc(offNum(l.p).toFixed(2).replace('.', ','))}" aria-label="Prijs incl. btw"></label>
        <label class="lb"><span>Btw</span><select class="input" data-lk="b" aria-label="Btw"><option value="9" ${+l.b !== 21 ? 'selected' : ''}>9%</option><option value="21" ${+l.b === 21 ? 'selected' : ''}>21%</option></select></label>
        <span class="lt" data-lt data-noi18n></span>
        <span class="lx"><button type="button" class="btn ghost sm" data-lsplit>Splits btw</button><button type="button" class="btn ghost sm" data-ldel aria-label="Regel verwijderen">✕</button></span>
      </div>`);
  const meta = w.id ? `<p class="docnote">Gemaakt door <span data-noi18n>${esc(ctx.nameOf(w.created_by))}</span> op ${esc(offShort((w.created_at || '').slice(0, 10)))}${inv && w.finalized_at ? ` · definitief gemaakt door <span data-noi18n>${esc(ctx.nameOf(w.finalized_by))}</span> op ${esc(offShort(w.finalized_at.slice(0, 10)))}` : ''}${inv && w.paid_at ? ` · betaald op ${esc(offShort(w.paid_at.slice(0, 10)))}` : ''}</p>` : '';
  const links = [
    linked ? `<button type="button" class="btn ghost sm" data-offgo="${inv ? 'q' : 'i'}:${esc(linked.id)}">${inv ? `Hoort bij offerte <span data-noi18n>${esc(linked.nr)}</span>` : `Bekijk factuur <span data-noi18n>${esc(linked.nr || '(concept)')}</span>`} ›</button>` : '',
    orig ? `<button type="button" class="btn ghost sm" data-offgo="i:${esc(orig.id)}">Hoort bij factuur <span data-noi18n>${esc(orig.nr)}</span> ›</button>` : '',
    ...credits.map(c => `<button type="button" class="btn ghost sm" data-offgo="i:${esc(c.id)}">Creditfactuur <span data-noi18n>${esc(c.nr || '(concept)')}</span> ›</button>`),
  ].filter(Boolean).join('');
  const act = (a, label, cls = '') => `<button type="button" class="btn ${cls}" data-offact="${a}">${label}</button>`;
  let actions = '';
  if (edit) actions = act('save', 'Opslaan', 'primary') + act('pdf', 'Voorbeeld en pdf') + (inv ? act('final', 'Definitief maken') : act('st:verstuurd', 'Markeer als verstuurd') + act('toinv', 'Maak factuur van deze offerte')) + (w.id ? act('del', 'Verwijderen', 'danger') : '');
  else if (!inv) actions = act('pdf', 'Voorbeeld en pdf', 'primary')
    + (st === 'verstuurd' ? act('st:akkoord', 'Akkoord') + act('st:afgewezen', 'Afgewezen') : '')
    + (st !== 'gefactureerd' ? act('toinv', 'Maak factuur van deze offerte') + act('st:concept', 'Terug naar concept') : '');
  else actions = act('pdf', 'Voorbeeld en pdf', 'primary')
    + (isMgr() && !credit ? (w.status === 'betaald' ? act('unpaid', 'Toch niet betaald') : act('paid', 'Zet op betaald', 'ok')) : '')
    + (!credit && !credits.length ? act('credit', 'Maak creditfactuur') : '');
  el.innerHTML = `
    <div class="page-head"><div><button type="button" class="backlink" data-offback>‹ ${inv ? 'Alle facturen' : 'Alle offertes'}</button><h1>${esc(title)}</h1></div><div class="off-st">${st === 'vervallen' ? `<span class="pill bad">${offDaysLate(w)} ${offDaysLate(w) === 1 ? 'dag' : 'dagen'} te laat</span>` : ''}${offPillHTML(st)}</div></div>
    ${meta}${links ? `<div class="off-links">${links}</div>` : ''}
    ${edit ? `<form class="off-form" novalidate data-offform>
      <div class="off-cols">
        <section class="card pad"><h2>${inv ? 'Aan' : 'Voor'}</h2><div class="grid2">
          ${fld('klant', 'Bedrijf of naam', { req: true, wide: true })}${fld('tav', 'T.a.v.', { ph: 'contactpersoon' })}${fld('mail', 'E-mailadres', { type: 'email' })}${fld('adres', 'Adres')}${fld('pc', 'Postcode en plaats')}
        </div></section>
        <section class="card pad"><h2>Gegevens</h2><div class="grid2">
          ${inv ? fld('datum', 'Factuurdatum', { type: 'date', req: true }) + fld('leverdatum', 'Leverdatum', { type: 'date' }) + fld('vervaldatum', 'Vervaldatum', { type: 'date' }) + fld('kenmerk', 'Kenmerk of onderwerp', { ph: 'bv. Lunch 17 december 2026' }) + fld('boekingsregel', 'Boekingsregel of inkoopnummer', { ph: 'alleen als de klant erom vraagt' }) + fld('kassabon', 'Kassabon', { ph: 'nummer(s), als die er zijn' })
            : fld('datum', 'Datum', { type: 'date', req: true }) + fld('geldig', 'Geldig tot', { type: 'date' }) + fld('event_date', 'Datum event', { type: 'date' }) + fld('tijd', 'Tijd', { ph: 'bv. 12.00 – 15.00 uur' }) + fld('gasten', 'Aantal gasten', { ph: 'bv. 14' }) + fld('ruimte', 'Ruimte', { ph: 'bv. Private dining' }) + fld('contact', 'Contact Lilou')}
        </div></section>
      </div>
      <section class="card pad"><h2>Regels</h2><p class="hint">Prijzen vul je in inclusief btw, zoals op de kassabon. De btw rekent de app zelf uit.</p>
        <div class="off-lines" data-lines></div>
        <div class="off-add"><button type="button" class="btn sm" data-ladd>+ Regel</button><button type="button" class="btn sm" data-lhead>+ Kopje</button></div>
        ${ctx.presets.length ? `<div class="off-presets"><span class="hint">Snel toevoegen:</span>${ctx.presets.map((p, i) => `<button type="button" class="chipbtn" data-lpre="${i}" data-noi18n>${esc(p.name)}</button>`).join('')}</div>` : ''}
        <div class="off-tot" data-tot></div>
      </section>
      ${inv ? '' : `<section class="card pad"><h2>Voorwaarden</h2><label class="field"><span class="sr">Voorwaarden</span><textarea name="voorwaarden" rows="5" maxlength="1500" data-noi18n>${esc(w.voorwaarden || '')}</textarea></label></section>`}
    </form>` : '<div class="off-prev inline" data-offprev></div>'}
    <div class="off-actions">${actions}</div>`;
  const totBox = $('[data-tot]', el), linesBox = $('[data-lines]', el);
  const drawTot = () => {
    if (!totBox) return;
    const t = offTotals(w.lines);
    $$('.off-line', linesBox).forEach(r => { const l = w.lines[+r.dataset.li], o = $('[data-lt]', r); if (o && l) o.textContent = offNum(l.q) && offNum(l.p) ? offEur(offR2(offNum(l.q) * offNum(l.p))) : ''; });
    totBox.innerHTML = `<div><span>Totaal excl. btw</span><span data-noi18n>${offEur(t.ex)}</span></div>${t.s9 || !t.s21 ? `<div class="g"><span>Btw 9% over <span data-noi18n>${offEur(t.e9)}</span></span><span data-noi18n>${offEur(t.b9)}</span></div>` : ''}${t.s21 ? `<div class="g"><span>Btw 21% over <span data-noi18n>${offEur(t.e21)}</span></span><span data-noi18n>${offEur(t.b21)}</span></div>` : ''}<div class="f"><span>${inv ? 'Totaal te voldoen' : 'Totaal incl. btw'}</span><span data-noi18n>${offEur(t.tot)}</span></div>`;
  };
  const drawLines = focus => { linesBox.innerHTML = w.lines.map(lineHTML).join(''); drawTot(); if (focus != null) $(`.off-line[data-li="${focus}"] input`, linesBox)?.focus(); };
  const back = () => { F.open = null; F.tab = inv ? 'i' : 'q'; rerender(); };
  const collect = () => { const form = $('[data-offform]', el); if (form) new FormData(form).forEach((v, k) => { w[k] = OFF_DATES.includes(k) ? (v || null) : v; }); return w; };
  const saveNow = async () => {
    collect();
    if (!String(w.klant || '').trim()) { $('[name=klant]', el)?.focus(); throw new Error(inv ? 'Vul in voor wie de factuur is.' : 'Vul in voor wie de offerte is.'); }
    const saved = inv ? await store.saveInvoice({ id: w.id, ...offPick(w, OFF_IF) }) : await store.saveQuote({ id: w.id, ...offPick(w, OFF_QF) });
    Object.assign(w, saved);
    F.open = { kind, id: saved.id };
    return saved;
  };
  if (edit) {
    drawLines();
    linesBox.addEventListener('input', ev => {
      const r = ev.target.closest('.off-line'), k = ev.target.dataset.lk; if (!r || !k) return;
      const l = w.lines[+r.dataset.li]; l[k] = k === 'b' ? +ev.target.value : ev.target.value; drawTot();
    });
    linesBox.addEventListener('change', ev => {
      if (ev.target.dataset.lk === 'p' && ev.target.value.trim()) ev.target.value = offNum(ev.target.value).toFixed(2).replace('.', ',');
    });
  } else offPreviewInto($('[data-offprev]', el), kind, w);
  el.onclick = async ev => {
    if (ev.target.closest('[data-offback]')) return back();
    const g = ev.target.closest('[data-offgo]'); if (g) { const [k, id] = g.dataset.offgo.split(':'); F.open = { kind: k, id }; return rerender(); }
    if (ev.target.closest('[data-ladd]')) { w.lines.push({ q: 1, n: '', p: '', b: 9 }); return drawLines(w.lines.length - 1); }
    if (ev.target.closest('[data-lhead]')) { w.lines.push({ h: '' }); return drawLines(w.lines.length - 1); }
    const pre = ev.target.closest('[data-lpre]'); if (pre) {
      const p = ctx.presets[+pre.dataset.lpre], g0 = !inv ? parseInt($('[name=gasten]', el)?.value, 10) : 0;
      const empty = w.lines.findIndex(l => l.h == null && !String(l.n || '').trim() && !offNum(l.p));
      const nl = { q: g0 > 0 ? g0 : 1, n: p.name, p: +p.price, b: +p.vat };
      if (empty >= 0) w.lines[empty] = nl; else w.lines.push(nl);
      return drawLines();
    }
    const lr = ev.target.closest('.off-line');
    if (lr && ev.target.closest('[data-ldel]')) { w.lines.splice(+lr.dataset.li, 1); return drawLines(); }
    if (lr && ev.target.closest('[data-lsplit]')) {
      const i = +lr.dataset.li, l = w.lines[i];
      if (!(offNum(l.p) > 0)) return toast('Vul eerst de prijs van deze regel in.', 'error');
      return offSplitDialog(l, two => { w.lines.splice(i, 1, ...two); drawLines(); });
    }
    const a = ev.target.closest('[data-offact]'); if (!a || a.disabled) return;
    const what = a.dataset.offact;
    a.disabled = true;
    try {
      if (what === 'save') { await saveNow(); toast(inv ? 'Factuur opgeslagen' : 'Offerte opgeslagen'); return rerender(); }
      if (what === 'pdf') { if (edit) { await saveNow(); await rerender(); } return offPreviewDialog(kind, clone(w)); }
      if (what === 'del') {
        if (!(await ask(inv ? 'Deze conceptfactuur verwijderen?' : 'Deze offerte verwijderen?', 'Verwijderen'))) return;
        await (inv ? store.deleteInvoice(w.id) : store.deleteQuote(w.id)); toast('Verwijderd'); return back();
      }
      if (what.startsWith('st:')) {
        const to = what.slice(3);
        if (edit) await saveNow();
        await store.setQuoteStatus(w.id, to); toast({ concept: 'De offerte is weer een concept', verstuurd: 'Offerte staat op verstuurd', akkoord: 'Offerte staat op akkoord', afgewezen: 'Offerte staat op afgewezen' }[to]); return rerender();
      }
      if (what === 'toinv') {
        if (edit) await saveNow();
        if (!(await ask('Er komt een conceptfactuur met dezelfde klant en regels. Daarin kun je alles nog aanpassen; de offerte zelf blijft zoals hij is.', 'Maak factuur'))) return rerender();
        const id = await store.quoteToInvoice(w.id); F.open = { kind: 'i', id }; toast('Conceptfactuur gemaakt'); return rerender();
      }
      if (what === 'final') {
        await saveNow();
        if (!(await ask('De factuur krijgt nu een factuurnummer. Daarna kun je hem niet meer wijzigen of verwijderen; corrigeren kan dan alleen met een creditfactuur.', 'Definitief maken'))) return rerender();
        const nr = await store.finalizeInvoice(w.id); toast(`Factuur ${nr} is definitief`); return rerender();
      }
      if (what === 'paid' || what === 'unpaid') { await store.setInvoicePaid(w.id, what === 'paid'); toast(what === 'paid' ? 'Factuur staat op betaald' : 'Factuur staat weer open'); return rerender(); }
      if (what === 'credit') {
        if (!(await ask(`Er komt een concept-creditfactuur met dezelfde regels in min. Die verwijst naar factuur ${w.nr}.`, 'Maak creditfactuur'))) return;
        const id = await store.creditInvoice(w.id); F.open = { kind: 'i', id }; toast('Concept-creditfactuur gemaakt'); return rerender();
      }
    } catch (e) { toast(errMsg(e), 'error'); }
    finally { a.disabled = false; }
  };
}

/* ================= English (per toestel aan te zetten via Meer > English) ================= */
// De app is in het Nederlands geschreven. Staat de taal op Engels, dan vertaalt deze laag de vaste teksten op het scherm
// (knoppen, kopjes, meldingen, vensters). Ingevoerde inhoud zoals lijsten, notities en namen blijft zoals hij is.
const LANG = (() => { try { return localStorage.getItem('lilou-lang') === 'en' ? 'en' : 'nl'; } catch (e) { return 'nl'; } })();
// Vlag bovenin: tik om te wisselen tussen Nederlands en Engels (geldt voor dit toestel)
const langFlag = () => `<button type="button" class="btn ghost icon langflag" data-langflag data-noi18n title="${LANG === 'en' ? 'Nederlands' : 'English'}" aria-label="${LANG === 'en' ? 'Nederlands' : 'Switch to English'}"><span aria-hidden="true">${LANG === 'en' ? '🇳🇱' : '🇬🇧'}</span><small>${LANG === 'en' ? 'NL' : 'EN'}</small></button>`;
// taal wisselen: na het herladen terug op dezelfde pagina (het scherm staat dan in de adresbalk)
const setLang = l => {
  try { localStorage.setItem('lilou-lang', l); } catch (e) { /* ignore */ }
  try { if (S.me && S.view) history.replaceState(null, '', '#' + S.view + (S.view === 'aanvragen' && S.reqTab ? ':' + S.reqTab : '')); } catch (e) { /* ignore */ }
  location.reload();
};
const EN = {
  'Ziek gemeld': 'Reported sick',
  'ja': 'yes',
  'Je publiceert 1 dienst:': 'You are publishing 1 shift:', 'Krijgt een mail:': 'Gets an email:', 'Er wordt geen mail verstuurd.': 'No email will be sent.',
  'Nu publiceren?': 'Publish now?', 'Plan je nog meer? Kies Annuleren en publiceer straks met de knop.': 'Still planning? Choose Cancel and publish later with the button.',
  'Eerder begonnen?': 'Started earlier?', 'Goedgekeurd, eerder begonnen telt mee': 'Approved, the earlier start counts',
  'Eerder begonnen telt mee (vóór het begin van de dienst)': 'Earlier start counts (before the start of the shift)', 'Eerder begonnen telt mee': 'Earlier start counts',
  'Deze dienst is al afgelopen. Dat past de directie aan.': 'This shift has already ended. Management changes that.',
  'Deze dienst is al begonnen. Alleen de eindtijd kun je nog aanpassen.': 'This shift has already started. You can only change the end time.',
  'Je geboortedatum wijzigt de directie. Klopt hij niet? Geef het door.': 'Your date of birth can only be changed by management. Is it wrong? Let them know.',
  'Je apparaat staat op een andere tijdzone dan Nederland. Tijden en uren kunnen daardoor afwijken.': 'Your device is set to a different time zone than the Netherlands. Times and hours may be off.',
  'geen dienst': 'no shift', 'Geen registraties deze week.': 'No records this week.',
  'Contactgegevens, geboortedatum, functies en contracturen van het hele team.': 'Contact details, date of birth, positions and contract hours of the whole team.',
  'Geen verbinding. Controleer je internet en probeer het opnieuw.': 'No connection. Check your internet and try again.',
  'Vast maandloon': 'Fixed monthly salary', 'Dienst': 'Shift', 'Deze dienst is al begonnen of geweest.': 'This shift has already started or ended.',
  'De dienst waartegen geruild wordt is al begonnen of geweest.': 'The shift offered in exchange has already started or ended.',
  'Met een vast contract werk je volgens het rooster; je geeft geen beschikbaarheid door.': 'With a permanent contract you work according to the schedule; you do not submit availability.',
  'Kun je een keer niet? Vraag dan vrij of verlof aan, dan beslist de leiding.': "Can't make it once? Request time off or leave, and management will decide.", 'Vrij aanvragen': 'Request time off',
  'Per 5 minuten (23:44 → 23:40)': 'Per 5 minutes (23:44 → 23:40)',
  'Kies eerst hierboven of je de doorgegeven tijd overneemt. Daarna keur je de uren goed.': 'First choose above whether to accept the submitted time. Then approve the hours.',
  'Of: vast maandloon bruto (€)': 'Or: fixed gross monthly salary (€)', 'bijv. voor de directie': 'e.g. for management', 'Maandloon': 'Monthly salary',
  'geen loon': 'no wage', 'Vul een uurloon óf een maandloon in, niet allebei.': 'Enter an hourly wage or a monthly salary, not both.',
  'Een vast maandloon telt naar rato van het aantal dagen in de periode.': 'A fixed monthly salary is counted pro rata for the number of days in the period.',
  'Ik heb langer gewerkt': 'I worked longer', 'einde dienst': 'end of shift',
  // menu en schermen
  'Mijn rooster': 'My schedule', 'Rooster': 'Schedule', 'Diensten': 'Shifts', 'Lijsten': 'Checklists', 'Verlof': 'Time off', 'Team': 'Team',
  'Beschikbaar': 'Availability', 'Menukaarten': 'Menus', 'Meer': 'More', 'Klokken': 'Clocking', 'Planning': 'Planning', 'Mijn uren': 'My hours',
  'Meldingen': 'Notifications', 'Mijn profiel': 'My profile', 'Uitloggen': 'Log out', 'Hoofdmenu': 'Main menu', 'Weergave': 'View', 'Vastgezet': 'Pinned',
  'Onderdelen': 'Sections', 'Handig': 'Useful', 'Telefoonlijst': 'Phone list', "Collega's bellen of appen": 'Call or message colleagues',
  "Collega's die hun nummer delen, met Bellen en WhatsApp": 'Colleagues who share their number, with Call and WhatsApp',
  'Noodnummers': 'Emergency numbers', '112, gaslucht, huisartsenpost': '112, gas smell, out-of-hours doctor', 'Afspraken': 'Agreements',
  'Hoe we werken bij Lilou': 'How we work at Lilou', 'Het rooster van iedereen': "Everyone's schedule", 'Wanneer je kunt werken': 'When you can work',
  'Menu, lunch, bites en wijn': 'Menu, lunch, bites and wine', 'Gewerkt en goedgekeurd': 'Worked and approved', 'Ziek melden': 'Report sick', 'Je melding gaat naar de directie': 'Your report goes to management', 'Vrij vragen en je verlofsaldo': 'Ask for time off and your leave balance', 'Vrij vragen': 'Ask for time off',
  'Per week, met je kloktijden en wat is goedgekeurd': 'Per week, with your clock times and what is approved',
  'Snel naar': 'Quick links', 'Aanvragen en saldo': 'Requests and balance', 'Gewerkte uren': 'Hours worked', 'Direct doorgeven': 'Report right away', 'Beter melden': 'Report better', 'Je bent ziek gemeld': 'You are reported sick',
  'Informatie': 'Information', 'Nieuws': 'News', 'Er zijn nog geen mededelingen.': 'There are no announcements yet.', 'Je bent ingeklokt': 'You are clocked in', 'Naar Klokken ›': 'Go to Clocking ›', 'Inklokken ›': 'Clock in ›',
  'Mijn': 'Mine', 'Open': 'Open', 'Kaarten': 'Menus', 'Volgende dienst': 'Next shift', 'Mijn verzoeken': 'My requests', 'Nieuw verzoek': 'New request',
  'Vakantie, een vrije dag of een paar uur': 'Holiday, a day off or a few hours', 'Dienst aanbieden': 'Offer a shift', 'Ruilen met een collega of je dienst overdragen': 'Swap with a colleague or hand over your shift',
  'Je bent ziek gemeld. Inklokken kan weer zodra je beter bent gemeld.': 'You are reported sick. You can clock in again once you are reported better.',
  'Nieuwe pdf (laat leeg om de pdf te houden)': 'New pdf (leave empty to keep the pdf)', 'Pdf toevoegen (mag leeg blijven)': 'Add a pdf (may stay empty)', 'Nu:': 'Now:', '. De tekst in de app blijft staan. Maximaal 10 MB.': '. The text in the app stays. Maximum 10 MB.',
  'Er staat nu geen pdf onder deze kaart. De tekst in de app blijft staan. Maximaal 10 MB.': 'There is no pdf under this card now. The text in the app stays. Maximum 10 MB.', 'Pdf verwijderen': 'Remove pdf', 'Pdf verwijderd': 'Pdf removed', 'Kies een pdf.': 'Choose a pdf.',
  'De pdf onder deze kaart verwijderen? De tekst in de app blijft staan.': 'Remove the pdf under this card? The text in the app stays.',
  'Snel even kijken wat er op de kaart staat': "Quick look at what's on the menu", 'Bediening': 'Floor', 'Keuken': 'Kitchen', 'Bar': 'Bar', 'Afwas': 'Dishwashing',
  'Shiftleader': 'Shift leader', 'Directie': 'Management', 'directie': 'management',
  // startscherm
  'Agenda': 'Calendar', 'Ik ben ziek': "I'm sick", 'Ik ben weer beter': "I'm better again", 'Geen dienst vandaag': 'No shift today', 'Geen dienst vandaag.': 'No shift today.',
  'Geniet van je vrije dag.': 'Enjoy your day off.', 'Toch aan het werk? Inklokken': 'Working anyway? Clock in', 'Lees de afspraken van Lilou': "Read Lilou's agreements",
  'Lees ze rustig door en tik onderaan op Gelezen en akkoord.': 'Read them carefully and tap Read and agreed at the bottom.', 'Lezen': 'Read',
  'Gelezen': 'Read', 'nieuw': 'new', 'Vastgezet:': 'Pinned:', 'Deze week': 'This week', 'uur': 'hours', 'nog over': 'left', 'Vrij': 'Off', 'Niets gepland': 'Nothing planned',
  'plan je vakantie': 'plan your holiday', 'Week': 'Week', 'Maand': 'Month', 'Ruilen of overdragen': 'Swap or hand over', 'Mijn beschikbaarheid': 'My availability',
  'Doorgeven ›': 'Submit ›', 'Volgende week': 'Next week', 'Vorige week': 'Previous week', 'Week erna': 'Week after', '✓ doorgegeven': '✓ submitted', 'hele dag': 'all day',
  'niet': 'not', 'beschikbaar': 'available', 'nog niet doorgegeven': 'not submitted yet', 'Vandaag aan het werk': 'Working today', 'klaar': 'done', 'nu': 'now',
  'Vandaag': 'Today', 'Lijsten vandaag': "Today's checklists", 'Avonddienst': 'Evening shift', 'Dagdienst': 'Day shift', 'Lunchdienst': 'Lunch shift',
  'Dagrapport': 'Daily report', 'Hoe ging de dienst?': 'How did the shift go?', 'Vul na de dienst het dagrapport in voor de directie': 'Fill in the daily report for management after the shift',
  'Jij': 'You', 'Leiding vandaag': 'In charge today', 'werkt vandaag': 'working today', 'Bel': 'Call', 'App': 'Message',
  // klokken
  'Inklokken': 'Clock in', 'Uitklokken': 'Clock out', 'Pauze stoppen': 'End break', 'Niet ingeklokt': 'Not clocked in', 'Je dienst zit erop': 'Your shift is over',
  'Geen dienst gepland vandaag': 'No shift planned today', 'Toch weer aan het werk? Inklokken': 'Back at work? Clock in', 'over je eindtijd': 'past your end time',
  'Klokken kan op de wifi van de zaak, of op locatie via gps.': "You can clock in on the restaurant's Wi-Fi, or on location via GPS.",
  'Bij in- en uitklokken wordt gecontroleerd of je op de werklocatie bent.': 'When clocking in and out, we check that you are at work.',
  'Wifi controleren…': 'Checking Wi-Fi…', 'Locatie bepalen…': 'Finding location…', 'Ingeklokt. Bon service!': 'Clocked in. Bon service!',
  'Pauze gestart. Bon appétit!': 'Break started. Bon appétit!', 'Pauze gestopt': 'Break ended',
  'Heb je langer gewerkt?': 'Did you work longer?', 'Je dienst eindigde om': 'Your shift ended at', 'Nee': 'No', 'Ja': 'Yes',
  '— ik heb langer gewerkt': '— I worked longer (overtime)', '— ik heb tot nu gewerkt': '— I worked until now', 'Ja, tot': 'Yes, until', '— ik ben eerder gestopt dan nu': '— I stopped before now', 'Gestopt om': 'Stopped at', 'Wat heb je gedaan? (de directie beoordeelt dit)': 'What did you do? (this will be reviewed)',
  'Vul in wat je hebt gedaan.': 'Please fill in what you did.', 'Kies Ja of Nee.': 'Choose Yes or No.', 'Bijv. laatste tafel bleef lang, kassa opgemaakt': 'E.g. last table stayed long, cashed up',
  'Uitklokken buiten locatie': 'Clock out off site', 'Inklokken buiten locatie': 'Clock in off site', 'Toch uitklokken': 'Clock out anyway', 'Toch inklokken': 'Clock in anyway',
  'Waarom klok je niet op de werklocatie? (de directie ziet dit)': 'Why are you not clocking at work? (management sees this)',
  'Bijv. catering op locatie, inkoop bij de groothandel': 'E.g. catering on location, shopping at the wholesaler',
  'Je zit niet op de wifi van de zaak en je locatie is onbekend. Verbind met de wifi of zet locatievoorzieningen aan.': "You are not on the restaurant's Wi-Fi and your location is unknown. Connect to the Wi-Fi or turn on location services.",
  'Locatie onbekend. Zet locatievoorzieningen aan om te klokken.': 'Location unknown. Turn on location services to clock in or out.',
  'Je bent al ingeklokt.': 'You are already clocked in.', 'Je bent niet ingeklokt.': 'You are not clocked in.', 'Er loopt geen pauze.': 'No break is running.',
  'Vergeet niet uit te klokken': "Don't forget to clock out", 'Automatisch uitgeklokt': 'Clocked out automatically', 'Je dienst begint binnenkort': 'Your shift starts soon',
  // mijn uren
  'Je gewerkte tijd volgens het klokken. Klopt een tijd niet, of vergat je te klokken? Geef het hier door; de directie of een shiftleader keurt het goed.': "Your worked time according to the clock. Is a time wrong, or did you forget to clock? Submit it here; management or a shift leader will approve it.",
  'Gewerkt deze maand': 'Worked this month', 'Waarvan goedgekeurd': 'Of which approved', 'Contract': 'Contract', 'Goedgekeurd': 'Approved', 'Te controleren': 'To be checked',
  'Afgekeurd': 'Rejected', 'Tijd klopt niet': 'Time is wrong', '(volgens rooster)': '(according to schedule)', 'Vorige maand': 'Previous month', 'Volgende maand': 'Next month',
  'Rooster is leidend: te vroeg inklokken telt niet mee, later uitklokken alleen als de overuren worden goedgekeurd.': 'The schedule counts: clocking in early does not count, clocking out late only counts if the overtime is approved.',
  'Niet geklokt': 'Not clocked', 'Tijden doorgeven': 'Submit times', 'Gewerkt, maar niet geklokt': 'Worked, but not clocked',
  'Je stond ingeroosterd, maar er is geen kloktijd. Heb je gewerkt? Geef je tijden door.': 'You were scheduled, but there is no clock time. Did you work? Submit your times.',
  'Begonnen om': 'Started at', 'Klaar om': 'Finished at', 'Pauze (minuten)': 'Break (minutes)', 'Geen pauze gehad? Zet hier 0.': 'No break? Enter 0 here.',
  'Waarom klopt het niet?': 'Why is it wrong?', 'Waarom niet geklokt?': "Why didn't you clock?", 'Annuleren': 'Cancel', 'Doorgeven': 'Submit', 'Sluiten': 'Close', 'Opslaan': 'Save',
  'Versturen': 'Send', 'Oké': 'OK', 'Verwijderen': 'Delete', 'Bewerken': 'Edit', 'Terug': 'Back',
  'De directie en de shiftleaders krijgen een melding en nemen je tijd over of niet. Eerder begonnen of langer gewerkt dan gepland? Dat telt als overuren; schrijf erbij waarom, dat wordt apart goedgekeurd.': 'Management and the shift leaders get a notification and accept your time or not. Started earlier or worked longer than planned? That counts as overtime; write down why, it is approved separately.',
  'Bijv. doorgewerkt tot 21:30, vergeten uit te klokken': 'E.g. worked until 21:30, forgot to clock out', 'Bijv. telefoon was leeg': 'E.g. phone battery was dead',
  'Overuren goedgekeurd': 'Overtime approved', 'Overuren niet goedgekeurd': 'Overtime not approved', 'Doorgegeven tijd overgenomen': 'Submitted time accepted',
  'Schrijf kort op waarom de tijd niet klopt.': 'Briefly write why the time is wrong.', 'De eindtijd moet na de begintijd liggen.': 'The end time must be after the start time.',
  'Je kunt geen tijd in de toekomst doorgeven.': 'You cannot submit a time in the future.', 'De pauze klopt niet.': 'The break is not right.',
  'Werktijd aangepast': 'Working time changed', 'Werktijd niet aangepast': 'Working time not changed', 'Je doorgegeven tijd is niet overgenomen.': 'Your submitted time was not accepted.',
  // ziek, verlof, ruilen, beschikbaarheid
  'Eerst bellen.': 'Call first.', 'Bel zo snel mogelijk, en uiterlijk 2 uur voor je dienst, met de directie. Een melding in de app alleen is niet genoeg.': 'Call management as soon as possible, at the latest 2 hours before your shift. A message in the app alone is not enough.',
  'Ziek vanaf': 'Sick from', 'Verwacht tot en met': 'Expected until', 'Ik weet nog niet hoe lang: ziek tot ik me beter meld': "I don't know how long yet: off sick until I say I'm better",
  'Ben je weer beter, tik dan op je startscherm op': 'When you are better, tap on your home screen', '. Je blijft tot dan ziek gemeld, ook morgen.': ". You'll stay off sick until then, including tomorrow.",
  'Opmerking': 'Note', 'Vertel hier niet wat je hebt. Medische informatie hoort niet in de app.': "Don't say what is wrong with you here. Medical information does not belong in the app.",
  'Ziekmelding versturen': 'Send sick report', 'Optioneel, bv. dat je al gebeld hebt': 'Optional, e.g. that you already called',
  'Verlof aanvragen': 'Request time off', 'Mijn tegoeden': 'My balance', 'Opgenomen': 'Taken', 'Aangevraagd': 'Requested', 'Nog te plannen': 'Left to plan', 'nog te plannen': 'left to plan',
  'In behandeling': 'Pending', 'Vakantie': 'Holiday', 'Openstaand': 'Open', 'Vrije dag': 'Day off', 'Paar uur vrij': 'A few hours off', 'Niet beschikbaar': 'Not available',
  'Soort': 'Type', 'Van': 'From', 'Tot': 'To', 'Tot en met': 'Until', 'Deel van de dag': 'Part of the day', '(optioneel)': '(optional)', 'Toelichting': 'Explanation',
  'Hele dag of een deel': 'Whole day or part', 'Bijv. bruiloft van mijn zus': "E.g. my sister's wedding", 'Bijv. verjaardag, tentamen': 'E.g. birthday, exam',
  'Welke dienst?': 'Which shift?', 'Aan wie?': 'To whom?', 'Iedereen — wie het eerst reageert': 'Everyone — whoever responds first', 'In ruil voor (optioneel)': 'In exchange for (optional)',
  'Niets — alleen overdragen': 'Nothing — just hand over', 'Je collega moet accepteren; daarna keurt een shiftleader of de directie het goed. Pas dan verandert het rooster.': 'Your colleague must accept; then a shift leader or management approves it. Only then does the schedule change.',
  'Beschikbaarheid': 'Availability', 'Geef per week door wanneer je kunt werken. De directie ziet dit bij het plannen.': 'Submit per week when you can work. Management sees this when planning.',
  'Hele week beschikbaar': 'Available all week', 'Zet het schuifje aan op dagen dat je kunt en vul de tijden in. Uit = niet beschikbaar.': 'Turn the switch on for days you can work and fill in the times. Off = not available.',
  'Hele dag': 'All day', 'Ook': 'Also', '4 weken vooruit': '4 weeks ahead', 'Opmerking, bijv. pas vanaf 18:00': 'Note, e.g. only from 18:00',
  'Teamrooster': 'Team schedule', 'Het gepubliceerde rooster van het hele team.': 'The published schedule of the whole team.', 'Avond': 'Evening', 'Dag': 'Day', 'Tussen': 'Mid',
  'Alle actuele kaarten: menukaart, lunch, bites, wijn en het seizoensmenu. Tik om te openen.': 'All current menus: menu, lunch, bites, wine and the seasonal menu. Tap to open.',
  'Menukaart': 'Menu', 'Lunch': 'Lunch', 'Wijnkaart': 'Wine list', 'Bites': 'Bites', 'Zet in mijn agenda': 'Add to my calendar', 'Eenmalig bestand downloaden': 'Download file once',
  'Open dienst beschikbaar': 'Open shift available', 'Dienst aangeboden': 'Shift offered', 'Nieuw rooster': 'New schedule', 'Alles gelezen': 'Mark all read', 'zojuist': 'just now',
  'Gelezen en akkoord': 'Read and agreed', 'Nieuwe afspraken': 'New agreements', 'Alle afspraken lezen': 'Read all agreements', 'Melding': 'Report',
  'Registraties vandaag': "Today's records", 'Nog niets geregistreerd.': 'Nothing recorded yet.', 'Kerntemp.': 'Core temp.', 'Deze maand': 'This month',
  'Dienst ruilen of overdragen': 'Swap or hand over a shift', 'Vink af wat je gedaan hebt. Je naam en de tijd worden bewaard.': 'Tick off what you have done. Your name and the time are saved.',
  'Wanneer je wel of niet kunt werken geef je per week door bij': 'You submit when you can or cannot work per week under',
  'Vult de komende 4 weken met dit patroon, alleen op dagen die nog leeg zijn': 'Fills the next 4 weeks with this pattern, only on days that are still empty',
  // inloggen
  'Welkom': 'Welcome', 'Roosters, verlof en beschikbaarheid op één plek.': 'Schedules, time off and availability in one place.', 'Log in om je rooster te bekijken.': 'Log in to see your schedule.',
  'E-mailadres': 'Email address', 'Wachtwoord': 'Password', 'Inloggen': 'Log in', 'Wachtwoord vergeten?': 'Forgot password?', 'Wachtwoord vergeten': 'Forgot password',
  'Eerste keer inloggen': 'First time logging in', 'Eerste keer? Maak je account aan met het e-mailadres dat bij je werkgever bekend is.': 'First time? Create your account with the email address your employer knows.',
  'Account aanmaken': 'Create account', 'Account activeren': 'Activate account', 'Stuur herstellink': 'Send reset link', '← Terug naar inloggen': '← Back to log in',
  'Vul je e-mailadres in; je ontvangt een link om een nieuw wachtwoord in te stellen.': 'Enter your email address; you will receive a link to set a new password.',
  'Check je mail voor de link om je wachtwoord opnieuw in te stellen.': 'Check your email for the link to reset your password.', 'Kies je wachtwoord': 'Choose your password',
  'Nieuw wachtwoord': 'New password', 'Kies een nieuw wachtwoord van minimaal 8 tekens.': 'Choose a new password of at least 8 characters.', 'Wachtwoord gewijzigd': 'Password changed',
  'Wachtwoord opslaan en beginnen': 'Save password and start', 'Je bent uitgenodigd voor het rooster. Kies een wachtwoord (minimaal 8 tekens); daarmee log je voortaan in.': 'You have been invited to the schedule. Choose a password (at least 8 characters); you will use it to log in from now on.',
  'Vraag je leidinggevende om je toe te voegen met precies dit e-mailadres. Daarna kun je opnieuw inloggen.': 'Ask your manager to add you with exactly this email address. Then you can log in again.',
  'Bezig…': 'Please wait…', 'Later': 'Later', 'Nu lezen': 'Read now', 'Opgeslagen': 'Saved', 'Datum': 'Date',
  '. Dat duurt ongeveer 10 minuten.': '. It takes about 10 minutes.', 'Je krijgt deze herinnering elke dag tot je akkoord hebt gegeven.': 'You get this reminder every day until you have agreed.',
  'Locatie niet beschikbaar. Sta locatietoegang toe in je browser.': 'Location not available. Allow location access in your browser.',
  'E-mailadres of wachtwoord klopt niet.': 'Email address or password is wrong.', 'Bevestig eerst je e-mailadres via de link in je mail.': 'First confirm your email address via the link in your email.',
  'Even te vaak geprobeerd. Wacht een paar minuten en probeer het opnieuw.': 'Too many attempts. Wait a few minutes and try again.', 'Kies een ander wachtwoord dan je huidige.': 'Choose a different password from your current one.',
  'Opnieuw proberen': 'Try again', 'Laden…': 'Loading…', 'Er ging iets mis bij het laden:': 'Something went wrong while loading:',
  // offertes en facturen
  'Aantal': 'Quantity', 'Adres': 'Address', 'Tijd': 'Time',
  'Offertes & facturen': 'Quotes & invoices',
  '+ Nieuwe offerte': '+ New quote',
  '+ Nieuwe factuur': '+ New invoice',
  'Offertes': 'Quotes',
  'Facturen': 'Invoices',
  'Vaste regels': 'Fixed lines',
  'Zoek op klant of nummer': 'Search by customer or number',
  'Alle statussen': 'All statuses',
  'Alle maanden': 'All months',
  'Iedereen': 'Everyone',
  'Gemaakt door': 'Created by',
  'Onderdeel': 'Section',
  'Concept': 'Draft',
  'Verstuurd': 'Sent',
  'Akkoord': 'Accepted',
  'Afgewezen': 'Declined',
  'Gefactureerd': 'Invoiced',
  'Definitief': 'Final',
  'Betaald': 'Paid',
  'Vervallen': 'Overdue',
  'Betaalt een groep op factuur? Zet de bon in Lightspeed dan ‘op rekening’, anders telt de omzet dubbel.': 'Is a group paying by invoice? Then put the receipt ‘on account’ in Lightspeed, otherwise the revenue is counted twice.',
  'Niets gevonden met dit filter.': 'Nothing found with this filter.',
  'Nog geen offertes. Maak de eerste met de knop hierboven.': 'No quotes yet. Create the first one with the button above.',
  'Nog geen facturen. Maak de eerste met de knop hierboven.': 'No invoices yet. Create the first one with the button above.',
  'Alle facturen zijn betaald.': 'All invoices have been paid.',
  'Totalen per maand': 'Totals per month',
  'Export voor de boekhouder': 'Export for the bookkeeper',
  'Excl. btw': 'Excl. VAT',
  'Btw 9%': 'VAT 9%',
  'Btw 21%': 'VAT 21%',
  'Totaal': 'Total',
  'Nog geen definitieve facturen.': 'No final invoices yet.',
  'Alleen definitieve facturen tellen mee, op factuurdatum. Webshopfacturen (WEB-…) staan in WooCommerce en horen hier niet bij.': 'Only final invoices count, by invoice date. Webshop invoices (WEB-…) are in WooCommerce and are not included here.',
  '‹ Alle facturen': '‹ All invoices',
  '‹ Alle offertes': '‹ All quotes',
  'Nieuwe factuur': 'New invoice',
  'Nieuwe offerte': 'New quote',
  'Factuur (concept)': 'Invoice (draft)',
  'Creditfactuur (concept)': 'Credit note (draft)',
  'Aan': 'To',
  'Voor': 'For',
  'Gegevens': 'Details',
  'Bedrijf of naam': 'Company or name',
  'T.a.v.': 'Attn.',
  'contactpersoon': 'contact person',
  'Postcode en plaats': 'Postcode and town',
  'Factuurdatum': 'Invoice date',
  'Leverdatum': 'Delivery date',
  'Vervaldatum': 'Due date',
  'Kenmerk of onderwerp': 'Reference or subject',
  'bv. Lunch 17 december 2026': 'e.g. Lunch 17 December 2026',
  'Boekingsregel of inkoopnummer': 'Booking line or purchase order number',
  'alleen als de klant erom vraagt': 'only if the customer asks for it',
  'Kassabon': 'Receipt',
  'nummer(s), als die er zijn': 'number(s), if any',
  'Geldig tot': 'Valid until',
  'Datum event': 'Event date',
  'bv. 12.00 – 15.00 uur': 'e.g. 12.00 – 15.00',
  'Aantal gasten': 'Number of guests',
  'bv. 14': 'e.g. 14',
  'Ruimte': 'Room',
  'bv. Private dining': 'e.g. Private dining',
  'Contact Lilou': 'Contact at Lilou',
  'Regels': 'Lines',
  'Prijzen vul je in inclusief btw, zoals op de kassabon. De btw rekent de app zelf uit.': 'Enter prices including VAT, as on the receipt. The app works out the VAT itself.',
  '+ Regel': '+ Line',
  '+ Kopje': '+ Heading',
  'Snel toevoegen:': 'Quick add:',
  'Voorwaarden': 'Terms',
  'Kopje, bv. Tafel 11 · kassabon R123': 'Heading, e.g. Table 11 · receipt R123',
  'Kopje': 'Heading',
  'Prijs incl. btw': 'Price incl. VAT',
  'Btw': 'VAT',
  'Splits btw': 'Split VAT',
  'Regel verwijderen': 'Remove line',
  'Totaal excl. btw': 'Total excl. VAT',
  'Btw 9% over': 'VAT 9% on',
  'Btw 21% over': 'VAT 21% on',
  'Totaal incl. btw': 'Total incl. VAT',
  'Totaal te voldoen': 'Total due',
  'Voorbeeld en pdf': 'Preview and PDF',
  'Definitief maken': 'Make final',
  'Markeer als verstuurd': 'Mark as sent',
  'Maak factuur van deze offerte': 'Create invoice from this quote',
  'Terug naar concept': 'Back to draft',
  'Toch niet betaald': 'Not paid after all',
  'Zet op betaald': 'Mark as paid',
  'Maak creditfactuur': 'Create credit note',
  'Hoort bij offerte': 'Belongs to quote',
  'Bekijk factuur': 'View invoice',
  'Hoort bij factuur': 'Belongs to invoice',
  'Creditfactuur': 'Credit note',
  'Vul in voor wie de factuur is.': 'Enter who the invoice is for.',
  'Vul in voor wie de offerte is.': 'Enter who the quote is for.',
  'Factuur opgeslagen': 'Invoice saved',
  'Offerte opgeslagen': 'Quote saved',
  'Deze conceptfactuur verwijderen?': 'Delete this draft invoice?',
  'Deze offerte verwijderen?': 'Delete this quote?',
  'Verwijderd': 'Deleted',
  'De offerte is weer een concept': 'The quote is a draft again',
  'Offerte staat op verstuurd': 'Quote marked as sent',
  'Offerte staat op akkoord': 'Quote marked as accepted',
  'Offerte staat op afgewezen': 'Quote marked as declined',
  'Er komt een conceptfactuur met dezelfde klant en regels. Daarin kun je alles nog aanpassen; de offerte zelf blijft zoals hij is.': 'A draft invoice is created with the same customer and lines. You can still change everything in it; the quote itself stays as it is.',
  'Maak factuur': 'Create invoice',
  'Conceptfactuur gemaakt': 'Draft invoice created',
  'De factuur krijgt nu een factuurnummer. Daarna kun je hem niet meer wijzigen of verwijderen; corrigeren kan dan alleen met een creditfactuur.': 'The invoice now gets an invoice number. After that it can no longer be changed or deleted; corrections are then only possible with a credit note.',
  'Factuur staat op betaald': 'Invoice marked as paid',
  'Factuur staat weer open': 'Invoice is open again',
  'Concept-creditfactuur gemaakt': 'Draft credit note created',
  'Vul eerst de prijs van deze regel in.': 'Enter the price of this line first.',
  'Voorbeeld factuur': 'Invoice preview',
  'Voorbeeld offerte': 'Quote preview',
  'Opslaan als pdf': 'Save as PDF',
  'Kies in het printvenster ‘Opslaan als pdf’. Op de telefoon: tik op het deel-icoon en kies ‘Bewaar in Bestanden’.': 'Choose ‘Save as PDF’ in the print window. On a phone: tap the share icon and choose ‘Save to Files’.',
  'Vaste regels voor offertes': 'Fixed lines for quotes',
  'Deze regels staan als knop klaar bij een offerte of factuur. De prijs is daar nog aan te passen.': 'These lines are ready as a button when making a quote or invoice. The price can still be changed there.',
  'Vaste regels opgeslagen': 'Fixed lines saved',
  'Btw splitsen': 'Split VAT',
  'Omschrijving 9%-deel': 'Description 9% part',
  'Prijs 9%-deel, per stuk': 'Price 9% part, each',
  'Omschrijving 21%-deel': 'Description 21% part',
  'Prijs 21%-deel, per stuk': 'Price 21% part, each',
  'Splitsen': 'Split',
  'Het 9%-deel moet tussen € 0 en de hele prijs liggen.': 'The 9% part must be between € 0 and the full price.',
  'Offertes en facturen': 'Quotes and invoices',
  'De vaste regels (menu\'s, arrangementen) met hun prijs. Ze staan als knop klaar bij het maken van een offerte of factuur.': 'The fixed lines (menus, packages) with their price. They are ready as a button when making a quote or invoice.',
  'Planningsregels zaal': 'Scheduling rules front of house',
  'Vaste afspraken voor het inplannen. Wijkt een dienst af, dan staat er een waarschuwing bij in de planning. Inplannen kan dan nog wel.': 'Fixed agreements for scheduling. If a shift deviates, a warning is shown in the planning. You can still schedule it.',
  'Vaste bezetting': 'Fixed staff', 'Deze medewerkers beginnen op een van de vaste tijden hieronder. Ze wisselen de tijden onderling af: per dag begint er hoogstens één op elke tijd.': 'These employees start at one of the fixed times below. They rotate the times among themselves: at most one starts at each time per day.',
  '+ Begintijd': '+ Start time', 'Begint om': 'Starts at', 'Vast team': 'Fixed team', 'Directie': 'Management',
  'Je ziet alleen het vaste team (met de directie). De percentages zijn ten opzichte van de hele omzet.': 'You only see the fixed team (including management). Percentages are relative to total revenue.',
  'Je ziet alleen de parttimers. De percentages zijn ten opzichte van de hele omzet.': 'You only see the part-timers. Percentages are relative to total revenue.',
  'Wie telt mee': 'Who is included', 'De export voor de loonadministratie bevat altijd iedereen.': 'The payroll export always includes everyone.', 'Parttimers': 'Part-timers',
  'Iedereen in deze functies die niet bij de vaste bezetting hoort.': 'Everyone in these positions who is not part of the fixed staff.',
  'Begint niet vóór': 'Starts no earlier than', 'Begint niet na': 'Starts no later than', 'Uiterlijk klaar om': 'Finished by',
  'Niet in deze functies inplannen': 'Do not schedule in these positions',
  'Tik aan wie je niet meer in de functies hierboven inplant. In een andere functie, zoals Afwas, kan nog wel.': 'Tap who you no longer schedule in the positions above. Another position, such as Dishwashing, is still possible.',
  'Aparte bar': 'Separate bar', 'Op welke dagen staat er iemand apart achter de bar? Op die dagen hoogstens één persoon.': 'On which days is someone behind the bar separately? On those days one person at most.',
  'Geen regel': 'No rule', 'Planningsregels opgeslagen': 'Scheduling rules saved',
  '"Begint niet vóór" moet eerder zijn dan "Begint niet na"': '"Starts no earlier than" must be before "Starts no later than"',
  'Vaste regels beheren': 'Manage fixed lines',
  'Voor groepen en bedrijven, als pdf': 'For groups and companies, as PDF',
  'Alleen een concept kun je aanpassen. Zet de offerte eerst terug naar concept.': 'Only a draft can be changed. Set the quote back to draft first.',
  'Maak de factuur met de knop bij de offerte.': 'Create the invoice with the button on the quote.',
  'Van deze offerte is al een factuur gemaakt.': 'An invoice has already been created from this quote.',
  'Gebruik de knop Definitief maken.': 'Use the Make final button.',
  'Een definitieve factuur kun je niet meer wijzigen. Maak een creditfactuur.': 'A final invoice can no longer be changed. Create a credit note.',
  'Alleen de directie zet een factuur op betaald.': 'Only management marks an invoice as paid.',
  'Een definitieve factuur kun je niet verwijderen. Maak een creditfactuur.': 'A final invoice cannot be deleted. Create a credit note.',
  'Factuur niet gevonden.': 'Invoice not found.',
  'Offerte niet gevonden.': 'Quote not found.',
  'Vul eerst in voor wie de factuur is.': 'First enter who the invoice is for.',
  'Zet eerst minstens één regel op de factuur.': 'First put at least one line on the invoice.',
  'Een concept kun je gewoon aanpassen of verwijderen.': 'A draft can simply be changed or deleted.',
  'Dit is zelf een creditfactuur.': 'This is itself a credit note.',
  'Alleen een concept kun je verwijderen.': 'Only a draft can be deleted.',
  'Status': 'Status',
};
const EN_DAY = { ma: 'Mon', di: 'Tue', wo: 'Wed', do: 'Thu', vr: 'Fri', za: 'Sat', zo: 'Sun', maandag: 'Monday', dinsdag: 'Tuesday', woensdag: 'Wednesday', donderdag: 'Thursday', vrijdag: 'Friday', zaterdag: 'Saturday', zondag: 'Sunday' };
const EN_MON = { jan: 'Jan', feb: 'Feb', mrt: 'Mar', apr: 'Apr', mei: 'May', jun: 'Jun', jul: 'Jul', aug: 'Aug', sep: 'Sep', okt: 'Oct', nov: 'Nov', dec: 'Dec',
  januari: 'January', februari: 'February', maart: 'March', april: 'April', juni: 'June', juli: 'July', augustus: 'August', september: 'September', oktober: 'October', november: 'November', december: 'December' };
const enDate = s => s.replace(/\b(maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|ma|di|wo|do|vr|za|zo)\b/gi, w => { const v = EN_DAY[w.toLowerCase()]; return w[0] === w[0].toUpperCase() ? v : v; })
  .replace(/\b(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|jan|feb|mrt|apr|jun|jul|aug|sep|okt|nov|dec)\b/gi, w => EN_MON[w.toLowerCase()] || w);
const DATE_RX = /^(?:(?:maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|ma|di|wo|do|vr|za|zo) )?\d{1,2}(?: (?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|jan|feb|mrt|apr|mei|jun|jul|aug|sep|okt|nov|dec)(?: \d{4})?)?$/i;
const DATE_IN_RX = /\b(?:(?:maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|ma|di|wo|do|vr|za|zo) \d{1,2}(?: (?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|jan|feb|mrt|apr|mei|jun|jul|aug|sep|okt|nov|dec))?|\d{1,2} (?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|mrt|mei|okt))(?: \d{4})?\b/gi;
// overige vaste teksten (alle schermen, ook directie en foutmeldingen van de server)
Object.assign(EN, {"Kloktijden naar beneden afronden": "Round clock times down", "Per 10 minuten (22:13 → 22:10, 13:36 → 13:30)": "Per 10 minutes (22:13 → 22:10, 13:36 → 13:30)", "Per 5 minuten (22:13 → 22:10, 13:36 → 13:35)": "Per 5 minutes (22:13 → 22:10, 13:36 → 13:35)", "Per kwartier (22:13 → 22:00, 13:36 → 13:30)": "Per quarter hour (22:13 → 22:00, 13:36 → 13:30)", "Het totaal per medewerker is naar beneden afgerond op hele kwartieren (51 min wordt 45 min). Het loon rekent met dit afgeronde totaal.": "The total per employee is rounded down to whole quarter hours (51 min becomes 45 min). Pay is calculated on this rounded total.", "Bekijk de pdf": "View the PDF", "Personeelskosten": "Staff costs", "Goedgekeurde overuren naar beneden afronden": "Round approved overtime down", "Per half uur (23:40 → 23:30)": "Per half hour (23:40 → 23:30)", "Per kwartier (23:40 → 23:30, 23:50 → 23:45)": "Per quarter hour (23:40 → 23:30, 23:50 → 23:45)", "Niet afronden (op de minuut)": "No rounding (to the minute)", "Personeelskosten %": "Staff costs %", "ingeklokt": "clocked in", "Dagrapporten": "Daily reports", "diensten in komende weken nog niet gepubliceerd": "shifts in coming weeks not yet published", "dienst in komende weken nog niet gepubliceerd": "shift in coming weeks not yet published", "diensten zijn nog niet gepubliceerd": "shifts not yet published", "dienst is nog niet gepubliceerd": "shift not yet published", "Uren per functie. Bedragen per functie zie je niet: bij een kleine functie zou je daaruit iemands loon kunnen afleiden.": "Hours per position. Amounts per position are hidden: for a small position they would reveal someone's wage.", "Aandeel uren": "Share of hours", "Vrijdag gaat de najaarskaart live. Donderdag om 15:00 proeven we alles samen in de keuken; fijn als je erbij bent.": "The autumn menu goes live on Friday. On Thursday at 15:00 we'll taste everything together in the kitchen; it'd be great if you can join.", "Alleen de directie kan diploma's aanpassen.": "Only management can edit certificates.", ". Actie:": ". Action:", "Nog open:": "Still open:", "Uploaden mislukt:": "Upload failed:", "Er is nog geen database gekoppeld; alles blijft in deze browser. Kies als wie je wilt inloggen:": "No database is connected yet; everything stays in this browser. Choose who you want to log in as:", "Dit is er veranderd:": "What's changed:", "Groen = zit erin. Tik op een allergeen om het aan of uit te zetten. Klopt het? Tik op": "Green = contains it. Tap an allergen to switch it on or off. All correct? Tap", "Let op:": "Note:", "In- en uitklokken": "Clock in and out", "Gasten niet opgeslagen:": "Guests not saved:", "Voorstel:": "Suggestion:", "Mailen niet gelukt:": "Email failed:", "Gepubliceerd, maar niet gemaild:": "Published, but not emailed:", "Allergische reactie:": "Allergic reaction:", "Niet alle gegevens konden worden geladen; sommige cijfers kunnen ontbreken.": "Not all data could be loaded; some figures may be missing.", "Verwachte omzet die je per dag invult. Werkelijk = omzet uit de kassa of zelf ingevuld.": "Expected revenue you enter per day. Actual = revenue from the till or entered yourself.", "Nu ingeklokt": "Clocked in now", "Omzet invullen is optioneel. Kosten % = geplande personeelskosten gedeeld door de verwachte omzet. De werkelijke omzet vul je achteraf in uit de kassa (later kan die automatisch uit Lightspeed komen); die gebruikt het Overzicht bij \"werkelijk tot nu\".": "Entering revenue is optional. Cost % = planned staff costs divided by expected revenue. You enter actual revenue afterwards from the till (later it may come automatically from Lightspeed); the Overview uses it for \"actual so far\".", "Openingslijsten af": "Opening checklists done", "Niet alle gegevens konden worden geladen; sommige cijfers kunnen ontbreken. Tik opnieuw op Overzicht.": "Not all data could be loaded; some figures may be missing. Tap Overview again.", "Omzet niet opgeslagen:": "Revenue not saved:", "Collega's kunnen zich aanmelden; jij kiest wie hem krijgt.": "Colleagues can sign up; you choose who gets it.", "te warm": "too warm", "Product(en)": "Product(s)", "Werklocatie, wifi en klokregels": "Work location, Wi-Fi and clocking rules", "tijd": "time", "Je bent ziek gemeld": "You are on sick leave", "Recepten ↗": "Recipes ↗", "Google Agenda (Android en computer)": "Google Calendar (Android and computer)", "; de diensten verschijnen daarna in de agenda op je telefoon.": "; the shifts will then appear in the calendar on your phone.", "De link is persoonlijk. Heb je hem per ongeluk gedeeld? Maak een nieuwe; de oude werkt dan niet meer (koppel je agenda daarna opnieuw).": "The link is personal. Shared it by mistake? Make a new one; the old one will stop working (then reconnect your calendar).", "Kopieer deze link:": "Copy this link:", "Nieuwe agendalink maken? De oude link werkt dan niet meer; koppel je agenda daarna opnieuw.": "Make a new calendar link? The old link will stop working; reconnect your calendar afterwards.", "Je hebt gevraagd dit verlof in te trekken. De directie beslist; je krijgt een melding.": "You have asked to withdraw this time off. Management will decide; you will get a notification.", "Jouw reactie:": "Your reply:", "Verlof blijft staan; de medewerker krijgt een melding": "Time off stays in place; the employee will get a notification", "Terugzetten naar openstaand? De medewerker krijgt hiervan een melding. Let op: diensten die je bij het goedkeuren open hebt gemaakt of hebt verwijderd, komen niet vanzelf terug; pas die zo nodig aan in de planning.": "Reset to pending? The employee will get a notification. Note: shifts you opened up or deleted when approving will not come back automatically; adjust them in the schedule if needed.", "de geplande uren; voor weken die nog niet zijn ingepland dagen × contracturen ÷ 7": "the planned hours; for weeks not yet scheduled, days × contract hours ÷ 7", "Alle diensten bekijken": "View all shifts", "Komende diensten schrappen": "Cancel upcoming shifts", "Profiel:": "Profile:", "Kopieer dit bericht:": "Copy this message:", "Medewerker toegevoegd, maar de uitnodiging is niet verstuurd:": "Employee added, but the invitation was not sent:", "In de demo worden geen echte pushmeldingen verstuurd; je ziet ze hier in de lijst.": "No real push notifications are sent in the demo; you see them here in the list.", "Testmelding verstuurd. Binnen een paar seconden zou hij op je scherm moeten verschijnen; app even sluiten helpt.": "Test notification sent. It should appear on your screen within a few seconds; closing the app briefly helps.", "In ruil voor jouw dienst:": "In exchange for your shift:", "Directie:": "Management:", "Deze ruil afwijzen? Beide collega's krijgen een melding.": "Reject this swap? Both colleagues will get a notification.", "Notitie:": "Note:", "Avond:": "Evening:", "Je dienst vandaag:": "Your shift today:", "Afvinken: één taak per regel. Temperaturen: naam | max, bv. K1 Koelcel | 7 V1 Vriezer | -18": "Tick off: one task per line.\nTemperatures: name | max, e.g.\nK1 Cold room | 7\nV1 Freezer | -18", "Demo – doe alsof ik ben:": "Demo – pretend I am:", "Op de wifi": "On the Wi-Fi", "Op locatie (gps)": "On site (GPS)", "Thuis": "Home", "Testmelding": "Test notification", "Weer beter": "Better again", "Ziekmelding": "Sick report", "Ongedierte gemeld": "Pests reported", "nog leeg": "still empty", "nog te gaan niet ingeklokt": "to go\nnot clocked in", "nog te gaan": "still to go", "pauze nog te gaan": "break\nto go", "over je eindtijd": "past your end time", "Eigenaar": "Owner", "Hele weekrooster": "Whole week schedule", "Vul in uit Zenchef": "Fill in from Zenchef", "Afspraken nog niet getekend": "Agreements not signed yet", "Lijsten gisteren niet helemaal afgevinkt": "Checklists not fully ticked off yesterday", "per uur": "per hour", "Mijn diensten in agenda": "My shifts in calendar", "Selecteren": "Select", "Beschikbaarheid:": "Availability:", "· boven contract": "· above contract", "Open diensten invullen met mensen die beschikbaar zijn": "Fill open shifts with people who are available", "Personeelskosten van deze dag": "Staff costs for this day", "Optioneel: verwachte omzet, dan zie je de kosten als % van de omzet": "Optional: expected revenue, then you see costs as % of revenue", "optioneel": "optional", "Wie is er aan het werk, en gewerkte uren controleren.": "Who is working, and check worked hours.", "Wie is er aan het werk, en gewerkte uren controleren. Je eigen uren keurt de directie goed.": "Who is working, and check worked hours. Management approves your own hours.", "Nog niet ingeklokt:": "Not clocked in yet:", "“Zonder afwijking” = geen locatiemelding en maximaal 15 minuten verschil met de planning.": "“Without deviations” = no location alert and at most 15 minutes difference from the schedule.", "Controleer op de kaart:": "Check on the map:", "Geen": "None", "Bijv. vergeten uit te klokken, gecorrigeerd": "E.g. forgot to clock out, corrected", "Bijv. dubbele registratie": "E.g. duplicate record", "Goedgekeurd, inclusief overuren": "Approved, including overtime", "Nieuwe medewerkers krijgen een uitnodiging per e-mail van Lilou. Komt die niet aan? Open de medewerker en kies": "New staff get an invitation by email from Lilou. Didn't it arrive? Open the employee and choose", "(leeg = onbepaalde tijd)": "(empty = permanent)", "Loon inclusief vakantiegeld": "Wage includes holiday pay", "Tijd voor tijd": "Time off in lieu", "Correctie tijd voor tijd (uren)": "Time off in lieu correction (hours)", "Correctie tijd voor tijd": "Time off in lieu correction", "bijv. -8 als 8 uur is uitbetaald": "e.g. -8 if 8 hours were paid out", "Tijd voor tijd: de eerste week sinds de datum in dienst is nog niet voorbij.": "Time off in lieu: the first week since the start date is not over yet.", "Tijd voor tijd kon niet worden geladen. Probeer het later opnieuw.": "Time off in lieu could not be loaded. Please try again later.", "Tijd voor tijd: vul \"In dienst sinds\" en de uren per week in, dan rekent de app het saldo uit.": "Time off in lieu: fill in \"Employed since\" and the hours per week, then the app calculates the balance.", "Hoe is dit berekend?": "How is this calculated?", "per gewerkt uur": "per hour worked", "Loon is inclusief vakantiegeld": "Wage includes holiday pay", "(all-in, of geen vakantiegeld)": "(all-in, or no holiday pay)", "In dienst sinds": "Employed since", "(voor het verlof)": "(for time off)", "Kies een functie; die bepaalt de toegang.": "Choose a position; it determines access.", "Vertrouwelijk — alleen directie (en de medewerker zelf)": "Confidential — management only (and the employee)", "bijv. 14,20": "e.g. 14.20", "Uren en loonkosten per kostenplaats (Bediening, Bar, Keuken…). Werkgeverslasten zijn een indicatie; de exacte bedragen komen uit de salarisberekening.": "Hours and labour costs per cost centre (Floor, Bar, Kitchen…). Employer costs are an estimate; the exact amounts come from payroll.", "uren (netto, na pauze). Toeslaguren zijn bruto (pauze niet afgetrokken), venster instelbaar bij Instellingen (via het poppetje rechtsboven): avond 20:00–24:00, nacht 00:00–06:00. CSV-bestanden openen direct in Excel (puntkomma, komma als decimaalteken).": "hours (net, after break). Premium hours are gross (break not deducted), window adjustable in Settings (the gear next to your name): evening 20:00–24:00, night 00:00–06:00. CSV files open directly in Excel (semicolon, comma as decimal separator).", "Loonkosten = bruto loon (incl. toeslagen) + 8% vakantiegeld + 25% werkgeverslasten (indicatie). De exacte loonheffing en premies komen uit jullie salarisberekening.": "Labour costs = gross wages (incl. premiums) + 8% holiday pay + 25% employer costs (estimate). The exact payroll tax and contributions come from your payroll.", "Periode loopt nog": "Period still running", "Werkgeverslasten (premies, pensioen e.d.) verschillen per situatie; vraag het juiste percentage aan je salarisadministratie of accountant.": "Employer costs (contributions, pension etc.) differ per situation; ask your payroll administrator or accountant for the right percentage.", "Wie wat afvinkt, met tijd. Rood = niet gedaan of buiten de norm.": "Who ticks off what, with time. Red = not done or outside the norm.", "Levering": "Delivery", "Deze lijst aanpassen": "Edit this checklist", "Levering ontvangen": "Delivery received", "Melding maken": "Report an issue", "Aantal keren dat een lijst van zijn of haar afdeling niet af was op een dag dat diegene ingeroosterd stond": "Number of times a checklist of their department was not finished on a day they were scheduled", "Afvinken: één taak per regel.\nTemperaturen: naam | max, bv.\nK1 Koelcel | 7\nV1 Vriezer | -18": "Tick off: one task per line.\nTemperatures: name | max, e.g.\nK1 Cold room | 7\nV1 Freezer | -18", "bv. Sligro": "e.g. Sligro", "bv. vis, zuivel": "e.g. fish, dairy", "bv. teruggegeven aan de chauffeur, leverancier gebeld": "e.g. returned to the driver, called the supplier", "bv. langer doorverhit tot 80 °C": "e.g. heated longer to 80 °C", "Wat, waar en wanneer. Bij een klacht: tafel en wat de gast zei.": "What, where and when. For a complaint: table and what the guest said.", "De functies waarvoor je inplant, zoals Bediening, Keuken of Afwas. Per functie stel je de rechten in; bij Team kun je per persoon een uitzondering maken. Bestaande diensten en medewerkers houden hun functie als je er een weghaalt.": "The positions you schedule for, such as Floor, Kitchen or Dishwashing. You set the permissions per position; under Team you can make an exception per person. Existing shifts and staff keep their position if you remove one.", "Rechten": "Permissions", "Opening- en sluitlijsten, temperaturen en schoonmaak. Medewerkers zien de lijsten van hun eigen functie; elk vinkje bewaart naam en tijd.": "Opening and closing checklists, temperatures and cleaning. Staff see the checklists of their own position; every tick stores name and time.", "Optioneel, de laatste kolom:": "Optional, the last column:", "Voorstel: Bediening 1 per 16, Keuken 1 per 30, Bar 1 per 60, Afwas 1 per 70 gasten. Een startpunt; pas het aan naar wat bij jullie werkt.": "Suggestion: Floor 1 per 16, Kitchen 1 per 30, Bar 1 per 60, Dishwashing 1 per 70 guests. A starting point; adjust it to what works for you.", "De planning en het Overzicht kleuren groen (op doel), geel (net erover) of rood. Leeg laten = geen doel.": "The schedule and the Overview turn green (on target), yellow (just over) or red. Leave empty = no target.", "Nieuwe functie, bv. Afwas": "New position, e.g. Dishwashing", "Optioneel: 1 medewerker per zoveel gasten": "Optional: 1 employee per this many guests", "Vult alleen lege vakjes in de kolom 1 per gasten": "Only fills empty boxes in the column 1 per guests", "bv. Zomervakantie": "e.g. Summer holiday", "Maximaal 10 MB. Een pdf van de drukker of een scherpe foto van de kaart werkt het best.": "Maximum 10 MB. A PDF from the printer or a sharp photo of the menu works best.", "bv. Menukaart, Wijnkaart, Bites, Kerstmenu": "e.g. Menu, Wine list, Bites, Christmas menu", "Op de wifi van de zaak of op locatie": "On the restaurant Wi-Fi or on location", "wacht op collega": "waiting for colleague", "Vandaag in de zaak": "In the restaurant today", "Reactie van de directie:": "Response from management:", "Aangeboden aan iedereen": "Offered to everyone", "Leiding": "Management", "1 werktijd wacht op goedkeuring": "1 work time waiting for approval", "Tik om te controleren en goed te keuren": "Tap to check and approve", "\"Lijst niet af\" telt per dienst: stond je ingeroosterd op een dag dat een lijst van jouw afdeling niet helemaal is afgevinkt, dan telt die mee.": "\"Checklist not done\" counts per shift: if you were scheduled on a day when a checklist from your department wasn't fully ticked off, it counts.", "\"Tot en met\" ligt vóór \"Van\"": "\"Until\" is before \"From\"", "% van gepland tot vandaag": "% of planned up to today", "' + ico('pen') + 'Lijsten aanpassen": "' + ico('pen') + 'Edit checklists", "(automatisch uitgeklokt)": "(clocked out automatically)", "(bij afkeuren of te warm)": "(if rejected or too warm)", "(elke regel apart)": "(each line separately)", "(gemarkeerd voor controle)": "(marked for review)", "(handig om diensten te ruilen)": "(handy for swapping shifts)", "(laatste 30 dagen)": "(last 30 days)", "(laatste 7 dagen)": "(last 7 days)", "(loon, toeslagen, vakantiegeld en werkgeverslasten)": "(wages, premiums, holiday pay and employer costs)", "(mag leeg)": "(may be empty)", "(nodig onder 75 °C of boven 7 °C)": "(needed below 75 °C or above 7 °C)", "(nog ziek, tot beter gemeld)": "(still sick, until reported better)", "(open dienst)": "(open shift)", "(rekent de app zelf, niet klokken)": "(calculated by the app, no clocking)", "+ Dag toevoegen": "+ Add day", "+ Dienst toevoegen": "+ Add shift", "+ Gerecht toevoegen": "+ Add dish", "+ Medewerker": "+ Employee", "+ Menukaart toevoegen": "+ Add menu", "+ Nieuw": "+ New", "+ Nieuwe categorie…": "+ New category…", "+ Nieuwe lijst": "+ New checklist", "+ Open dienst": "+ Open shift", "+ Registratie": "+ Record", ", en wie nieuwe diensten heeft krijgt per week een mail": ", and anyone with new shifts gets a weekly email", ", met de directie": ", with management", ", of kies \"Hele dag selecteren\" onder een dag": ", or choose \"Select whole day\" under a day", ", of stuur het uitnodigingsbericht via WhatsApp.": ", or send the invitation message via WhatsApp.", ", ziek melden": ", report sick", "-jarigen": "-year-olds", ". Leeg of 0 betekent: geen norm.": ". Empty or 0 means: no target.", ". Pas daarna ziet het team de allergenen.": ". Only then will the team see the allergens.", ". Vraagt een gast naar andere allergenen? Vraag het na bij de shiftleader.": ". Does a guest ask about other allergens? Check with the shift leader.", "0 geselecteerd": "0 selected", "16:00–sluit": "16:00–close", "16–sluit": "16–close", "1e Kerstdag": "Christmas Day", "1e Paasdag": "Easter Sunday", "1e Pinksterdag": "Whit Sunday", "2e Kerstdag": "Boxing Day", "2e Paasdag": "Easter Monday", "2e Pinksterdag": "Whit Monday", "4 weken": "4 weeks", "4 × je uren per week": "4 × your hours per week", "4weken": "4 weeks", ": nieuwe en gewijzigde diensten verschijnen automatisch.": ": new and changed shifts appear automatically.", "<p>Roosters, verlof en beschikbaarheid op één plek.</p>": "<p>Schedules, time off and availability in one place.</p>", "<small>dicht</small>": "<small>closed</small>", "<small>vrij</small>": "<small>free</small>", "<strong>Let op:</strong> met een nieuw bestand vervallen de gerechten die je in de app hebt aangepast.": "<strong>Note:</strong> a new file replaces the dishes you edited in the app.", "Aan het werk": "At work", "Aandacht": "Attention", "Aandeel": "Share", "Aangeboden aan": "Offered to", "Aangeboden door collega's": "Offered by colleagues", "Aangemeld": "Signed up", "Aangemeld — de directie laat het weten": "Signed up — management will let you know", "Aangepast": "Adjusted", "Aangepast na jouw doorgegeven tijd": "Adjusted after the time you reported", "Aangevraagd op": "Requested on", "Aanmelden": "Sign up", "Aanmelding open dienst": "Open shift sign-up", "Aanmeldingen": "Sign-ups", "Aanpassen": "Edit", "Aanvraag afgewezen": "Request rejected", "Aanvraag afwijzen": "Reject request", "Aanvraag goedgekeurd": "Request approved", "Aanvraag goedkeuren": "Approve request", "Aanvraag ingetrokken": "Request withdrawn", "Aanvraag intrekken": "Withdraw request", "Aanvraag staat weer open": "Request is open again", "Aanvraag verstuurd. Je krijgt bericht zodra hij is bekeken.": "Request sent. You'll be notified as soon as it has been reviewed.", "Aanvraag weer in behandeling": "Request back under review", "Aanvragen": "Requests", "Abonneer": "Subscribe", "Account geactiveerd": "Account activated", "Actief": "Active", "Actief (uit dienst? Zet dit uit, dan blijft de historie bewaard)": "Active (left? Turn this off and the history is kept)", "Actief (uitzetten in plaats van verwijderen: de geschiedenis blijft bewaard)": "Active (turn off instead of deleting: the history is kept)", "Af te schrijven verlofuren": "Time off hours to deduct", "Afbeelding": "Image", "Afdrukken / PDF": "Print / PDF", "Afdrukken is hier niet beschikbaar": "Printing isn't available here", "Afgehandeld": "Handled", "Afgemeld": "Cancelled", "Afgewezen": "Rejected", "Afhandelen": "Handle", "Afkeuren": "Reject", "Afmelden": "Cancel", "Afspraken bekijken": "View agreements", "Afspraken gewijzigd": "Agreements changed", "Afspraken: gelezen en akkoord": "Agreements: read and agreed", "Afstand in (m)": "Distance in (m)", "Afstand uit (m)": "Distance out (m)", "Afvinken en registraties": "Ticks and records", "Afwijzen": "Reject", "Agenda koppelen is nog niet ingesteld. Je kunt je diensten wel eenmalig als bestand toevoegen.": "Calendar linking isn't set up yet. You can still add your shifts once as a file.", "Agendabestand gedownload — open het om je diensten toe te voegen": "Calendar file downloaded — open it to add your shifts", "Agendalink gekopieerd": "Calendar link copied", "Al voorbij": "Already passed", "Alle": "All", "Alle aanvragen die in deze periode vallen, met status en reactie.": "All requests in this period, with status and response.", "Alle afspraken": "All agreements", "Alle diensten (detail)": "All shifts (detail)", "Alle diensten van vandaag zijn voorbij": "All of today's shifts are over", "Alle diensten van vorige week staan er al": "All shifts from last week are already there", "Alle in- en uitkloktijden met pauze, afstand tot de zaak, meldingen en status. Bewijs bij vragen over gewerkte uren.": "All clock-in and clock-out times with break, distance to the restaurant, notifications and status. Proof for questions about hours worked.", "Alle mededelingen": "All announcements", "Alle rapporten": "All reports", "Alle regels: service, allergenen, hygiëne en meer": "All rules: service, allergens, hygiene and more", "Alle vakjes waren al ingevuld": "All boxes were already filled in", "Alleen de directie kan allergenen vastleggen.": "Only management can record allergens.", "Alleen de directie kan diploma\\": "Only management can manage certificate\\", "Alleen de directie kan dit": "Only management can do this", "Alleen de directie kan mededelingen plaatsen.": "Only management can post announcements.", "Alleen de directie kan omzet invullen.": "Only management can enter revenue.", "Alleen de directie kan verlof intrekken.": "Only management can withdraw time off.", "Alleen de directie of een shiftleader kan dit.": "Only management or a shift leader can do this.", "Alleen de directie of een shiftleader kan ruilen goedkeuren.": "Only management or a shift leader can approve swaps.", "Alleen de directie of een shiftleader kan toewijzen.": "Only management or a shift leader can assign.", "Alleen die dag": "Only that day", "Alleen gepubliceerd": "Published only", "Alleen goedgekeurd verlof kan worden ingetrokken.": "Only approved time off can be withdrawn.", "Alleen goedgekeurd verlof kun je laten intrekken.": "You can only ask to withdraw approved time off.", "Allergenen": "Allergens", "Allergenen vastgelegd": "Allergens recorded", "Alles": "Everything", "Alles is bij. ✓": "All caught up. ✓", "Alles publiceren": "Publish all", "Alles selecteren": "Select all", "Alles, ook lonen, team, uren & export en instellingen.": "Everything, including wages, team, hours & export and settings.", "Ander diploma": "Other certificate", "Automatisch uitgeklokt (vergeten)": "Clocked out automatically (forgot)", "Avond telt om": "Evening counts from", "Avond tot": "Evening until", "Avond vanaf": "Evening from", "Avonduren": "Evening hours", "BHV-diploma": "BHV certificate (emergency response)", "Bediening avond 6/6": "Floor evening 6/6", "Begin- en eindtijd mogen niet gelijk zijn": "Start and end time can't be the same", "Begin- en eindtijd zijn gelijk.": "Start and end time are the same.", "Beginsaldo verlof": "Starting time off balance", "Bellen": "Call", "Ben je weer beter? De directie krijgt een melding en je ziekmelding stopt vandaag.": "Feeling better? Management gets a notification and your sick report ends today.", "Bericht": "Message", "Bericht gekopieerd — plak het in WhatsApp of mail": "Message copied — paste it into WhatsApp or email", "Beschikbaarheid onbekend": "Availability unknown", "Beschikbaarheid opgeslagen": "Availability saved", "Beschrijving": "Description", "Beslis eerst over de doorgegeven tijd.": "Decide on the reported time first.", "Bestand (pdf of foto)": "File (pdf or photo)", "Bestand gedeeld": "File shared", "Bestand gedownload — kijk in je map Downloads": "File downloaded — check your Downloads folder", "Bestand niet gevonden": "File not found", "Bevrijdingsdag": "Liberation Day", "Bewaren": "Save", "Bezetting": "Staffing", "Bezetting opgeslagen": "Staffing saved", "Bezetting per dag": "Staffing per day", "Bezig met openen…": "Opening…", "Bij opening": "At opening", "Bij sluiting": "At closing", "Bij temperaturen: zet na een | de hoogst toegestane temperatuur. Daarboven krijgen directie en shiftleaders een melding.": "For temperatures: after a | enter the highest allowed temperature. Above that, management and shift leaders get a notification.", "Bijgewerkte mededeling op het prikbord": "Updated announcement on the notice board", "Bijlage": "Attachment", "Bijna klaar! Klik op de bevestigingslink in je mail en log daarna hier in.": "Almost done! Click the confirmation link in your email, then log in here.", "Bijna zover": "Almost there", "Bijvoorbeeld als iemand stopt of langere tijd niet werkt. Alles vanaf een datum in één keer.": "For example when someone leaves or is away for a long time. Everything from a date in one go.", "Bijwerken": "Update", "Brand, ambulance, politie": "Fire, ambulance, police", "Breedtegraad": "Latitude", "Bruto loon": "Gross wage", "Buiten de norm": "Outside the norm", "Buiten de straal toch toestaan met een reden (wordt gemarkeerd voor controle)": "Allow outside the radius anyway with a reason (marked for review)", "Categorie": "Category", "Cijfers": "Figures", "Cijfers ›": "Figures ›", "Collega gevonden": "Colleague found", "Collega's mogen mijn telefoonnummer zien in de": "Colleagues may see my phone number in the", "Collega\\": "Colleague\\", "Concept (nog niet zichtbaar)": "Draft (not visible yet)", "Contactgegevens, functies en contracturen van het hele team.": "Contact details, positions and contract hours of the whole team.", "Contracturen periode": "Contract hours for period", "Controle in": "Check in", "Controle uit": "Check out", "Daarna over": "Remaining after", "Dagen in periode": "Days in period", "Dagen opgeslagen": "Days saved", "Dagen totaal": "Total days", "Dagrapport bijgewerkt": "Daily report updated", "Dagrapport ingevuld ✓": "Daily report filled in ✓", "Dank je! Je hebt de afspraken gelezen en akkoord gegeven.": "Thank you! You've read and agreed to the agreements.", "Dank je! Je hebt de nieuwe afspraken gelezen en akkoord gegeven.": "Thank you! You've read and agreed to the new agreements.", "Dank je! Je profiel is klaar.": "Thank you! Your profile is ready.", "De afspraken zijn bijgewerkt": "The agreements have been updated", "De app rekent de pauze zelf: tot en met 5,5 uur werken geen pauze, tot en met 10 uur 30 minuten, daarboven 45 minuten.": "The app calculates the break itself: up to 5.5 hours of work no break, up to 10 hours 30 minutes, above that 45 minutes.", "De dienst vervalt helemaal.": "The shift is cancelled completely.", "De directie en shiftleaders krijgen een melding.": "Management and shift leaders get a notification.", "De directie en shiftleaders krijgen meteen een melding.": "Management and shift leaders get a notification right away.", "De directie heeft deze registratie zelf aangepast": "Management adjusted this record themselves", "De directie kiest wie de dienst krijgt.": "Management chooses who gets the shift.", "De directie vragen dit verlof in te trekken?": "Ask management to withdraw this time off?", "De echte kloktijden blijven altijd bewaard (verplicht volgens de Arbeidstijdenwet).": "The actual clock times are always kept (required by the Working Hours Act).", "De einddatum ligt voor de begindatum": "The end date is before the start date", "De einddatum ligt voor de begindatum.": "The end date is before the start date.", "De geboortedatum gebruikt de app voor de jongerenregels uit de Arbeidstijdenwet.": "The app uses the date of birth for the youth rules of the Working Hours Act.", "De kaart kon niet geladen worden. Controleer je internet en probeer het opnieuw, of tik op Bewaren om het bestand op je telefoon te openen.": "The menu couldn't be loaded. Check your internet and try again, or tap Save to open the file on your phone.", "De kaarten staan hier zodra de directie ze heeft toegevoegd.": "The menus will appear here once management has added them.", "De medewerkers krijgen hun rooster ook per mail.": "Employees also get their schedule by email.", "De nieuwe tijden horen niet bij deze registratie.": "The new times don't belong to this record.", "De uren staan weer op je saldo.": "The hours are back on your balance.", "De werklocatie is nog niet ingesteld. Vraag de directie om dit te doen.": "The work location hasn't been set up yet. Ask management to do this.", "Deel hier nieuws met het team, zoals een nieuwe kaart of een proeverij.": "Share news with the team here, like a new menu or a tasting.", "Demo-gegevens opnieuw beginnen": "Reset demo data", "Demo-gegevens zijn teruggezet": "Demo data has been reset", "Demo: in de echte app gaat er nu een mail met het gewijzigde rooster": "Demo: in the real app an email with the changed schedule is sent now", "Demo: in de echte app gaat er nu een uitnodiging naar": "Demo: in the real app an invitation is now sent to", "Deze aanvraag intrekken?": "Withdraw this request?", "Deze browser ondersteunt geen pushmeldingen. Je meldingen verschijnen wel hier.": "This browser doesn't support push notifications. Your notifications will still appear here.", "Deze dag": "This day", "Deze datum valt buiten de week die je bekijkt. Verlof en beschikbaarheid controleert de app bij het opslaan.": "This date is outside the week you're viewing. The app checks time off and availability when saving.", "Deze dienst is al toegewezen.": "This shift has already been assigned.", "Deze dienst is niet (meer) open.": "This shift is not open (any more).", "Deze dienst verwijderen?": "Delete this shift?", "Deze diensten staan als knoppen in het inplanvenster, zodat je met één tik de tijden invult. De eerste is de standaard bij een nieuwe dienst.": "These shifts appear as buttons in the scheduling window, so you can fill in the times with one tap. The first is the default for a new shift.", "Deze functie bestaat al": "This position already exists", "Deze lijst is niet actief.": "This checklist is not active.", "Deze mededeling verwijderen?": "Delete this announcement?", "Deze medewerker heeft kloktijden. Die horen bij de loonadministratie en moeten bewaard blijven. Zet de medewerker op inactief in plaats van te verwijderen.": "This employee has clock times. They belong to the payroll and must be kept. Set the employee to inactive instead of deleting.", "Deze medewerker is niet (meer) actief.": "This employee is not active (any more).", "Deze medewerker is nog ingeklokt.": "This employee is still clocked in.", "Deze registratie is al beoordeeld.": "This record has already been reviewed.", "Deze registratie is al beoordeeld. Pas haar aan met Aanpassen.": "This record has already been reviewed. Change it with Edit.", "Deze registratie verwijderen?": "Delete this record?", "Deze ruil afwijzen? Beide collega\\": "Reject this swap? Both colleague\\", "Deze tijden overlappen met een andere registratie van je.": "These times overlap with another record of yours.", "Deze tijden overlappen met een andere registratie.": "These times overlap with another record.", "Deze uren keurt de directie goed.": "Management approves these hours.", "Deze uren zijn al beoordeeld. Vraag het de directie.": "These hours have already been reviewed. Ask management.", "Die dag wordt": "That day will be", "Die dagen worden": "Those days will be", "Die hele maand": "That whole month", "Die hele week": "That whole week", "Dienst aangeboden aan het team": "Shift offered to the team", "Dienst bewerken": "Edit shift", "Dienst geruild": "Shift swapped", "Dienst gewijzigd": "Shift changed", "Dienst ingepland als concept": "Shift scheduled as draft", "Dienst inplannen": "Schedule shift", "Dienst niet gevonden.": "Shift not found.", "Dienst opgeslagen": "Shift saved", "Dienst toegevoegd": "Shift added", "Dienst toegewezen": "Shift assigned", "Dienst vervallen": "Shift cancelled", "Dienst verwijderd": "Shift deleted", "Diensten die medewerkers onderling ruilen of overdragen.": "Shifts that employees swap or hand over to each other.", "Diensten per persoon": "Shifts per person", "Diensten selecteren": "Select shifts", "Diensten verschijnen hier zodra de week is gepubliceerd.": "Shifts appear here once the week is published.", "Diepvries (max −15 °C)": "Freezer (max −15 °C)", "Dinsdag": "Tuesday", "Diploma toegevoegd": "Certificate added", "Diploma verwijderd": "Certificate removed", "Diploma\\'s bijhouden kan na database-update 44.": "Tracking certificates is available after database update 44.", "Directie (alles)": "Management (everything)", "Directie ziet alles, ook lonen, team en instellingen.": "Management sees everything, including wages, team and settings.", "Dit bestand kan niet in de app getoond worden. Tik op Bewaren om het op je telefoon te openen.": "This file can't be shown in the app. Tap Save to open it on your phone.", "Dit e-mailadres is al in gebruik.": "This email address is already in use.", "Dit kan alleen voor diensten van de afgelopen 7 dagen.": "This is only possible for shifts from the last 7 days.", "Dit nummer staat als belknop in het venster \"Ik ben ziek\".": "This number appears as a call button in the \"I'm sick\" window.", "Dit verlof is al voorbij en kan niet meer worden ingetrokken.": "This time off has already passed and can no longer be withdrawn.", "Dit verlof is al voorbij.": "This time off has already passed.", "Dit verzoek intrekken?": "Withdraw this request?", "Dit verzoek is niet meer open.": "This request is no longer open.", "Dit verzoek is niet voor jou.": "This request is not for you.", "Dit verzoek kun je niet (meer) intrekken.": "You can't withdraw this request (any more).", "Dit verzoek wacht niet op goedkeuring.": "This request isn't waiting for approval.", "Dit vinkje bestaat niet (meer).": "This tick doesn't exist (any more).", "Dit vinkje kan alleen de leiding nog weghalen.": "Only a manager can remove this tick now.", "Doelen instellen": "Set targets", "Doelen opgeslagen": "Targets saved", "Doelen voor personeelskosten": "Staff cost targets", "Donderdag": "Thursday", "Doorgaan": "Continue", "Doorgegeven aan de directie": "Passed on to management", "Doorgegeven beschikbaarheid per week.": "Availability submitted per week.", "Doorgegeven tijd niet overnemen": "Don't accept the reported time", "Doorvoeren": "Apply", "Droog / niet gekoeld": "Dry / not chilled", "EHBO": "First aid", "Een dag of periode gesloten": "Closed for a day or period", "Een dagrapport kun je alleen voor vandaag of gisteren invullen.": "You can only fill in a daily report for today or yesterday.", "Een werkdag kan niet langer dan 16 uur zijn.": "A working day cannot be longer than 16 hours.", "Eerder": "Earlier", "Eigen rooster, ruilen, verlof, de lijsten van de eigen afdeling.": "Own schedule, swaps, time off, checklists of their own department.", "Eind": "End", "Einddatum contract": "Contract end date", "Elke dag": "Every day", "Elke datum mag maar één keer voorkomen": "Each date may only appear once", "Elke dienst als losse regel met tijden, pauze en toeslaguren. Handig voor controle of voor je accountant.": "Every shift as a separate line with times, break and premium hours. Handy for checking or for your accountant.", "Elke maand": "Every month", "Elke week": "Every week", "Er bestaat al een account met dit e-mailadres. Log in of vraag een nieuw wachtwoord aan.": "An account with this email address already exists. Log in or request a new password.", "Er is iets veranderd in de afspraken.": "Something has changed in the agreements.", "Er moet altijd minstens één directielid overblijven.": "There must always be at least one management member left.", "Er staan geen open diensten in deze week": "There are no open shifts this week", "Er staan meer Engelse regels dan onderdelen. Zet ze in dezelfde volgorde, één per regel.": "There are more English lines than items. Put them in the same order, one per line.", "Er staat geen doorgegeven tijd open.": "There is no submitted time pending.", "Er zijn nog geen lijsten voor jouw functie.": "There are no checklists for your position yet.", "Er zijn nu geen open diensten.": "There are no open shifts right now.", "Exporteren": "Export", "Extra dienst": "Extra shift", "Extra drukte verwacht": "Busier than usual", "Feestdag": "Public holiday", "Feestdag (toeslag)": "Public holiday (premium)", "Fijn dat je weer beter bent!": "Glad you're feeling better!", "Foto of pdf (optioneel, bijv. de menukaart)": "Photo or PDF (optional, e.g. the menu)", "Functie": "Position", "Functies": "Positions", "Functies opgeslagen": "Positions saved", "Functies, lijsten, locatie": "Positions, checklists, location", "Ga naar Mijn uren, tik op ‘Tijd klopt niet’ en zet de pauze op 0.": "Go to My hours, tap ‘Time is wrong’ and set the break to 0.", "Gasten": "Guests", "Gasten vandaag": "Guests today", "Geaccepteerd": "Accepted", "Geboortedatum": "Date of birth", "Gebruik mijn huidige locatie": "Use my current location", "Gedeeld": "Shared", "Geef het door bij Mijn uren, tot 7 dagen terug. De directie neemt je tijd over of niet.": "Report it in My hours, up to 7 days back. Management will accept your time or not.", "Geen andere functies.": "No other positions.", "Geen diensten op deze dag.": "No shifts on this day.", "Geen geklokte uren in deze maand.": "No clocked hours this month.", "Geen noodcontact ingevuld.": "No emergency contact filled in.", "Geen open diensten. Maak er een via": "No open shifts. Create one via", "Geen openingslijsten": "No opening checklists", "Geen openstaande meldingen.": "No pending notifications.", "Geen opgave": "Not provided", "Geen pauze gehad?": "No break?", "Geen rechten": "No permission", "Geen rechten.": "No permission.", "Geen verzoeken op dit moment.": "No requests at the moment.", "Gekoeld (max 7 °C)": "Chilled (max 7 °C)", "Gekopieerd — plak het in Excel of Google Sheets": "Copied — paste it into Excel or Google Sheets", "Geldt voor iedereen met deze functie, behalve bij een uitzondering bij Team.": "Applies to everyone with this position, unless there is an exception in Team.", "Gelezen. Je vindt hem nog op het prikbord.": "Read. You can still find it on the notice board.", "Gelezen? Dan bevestig je dat je je aan deze afspraken houdt.": "Read it? Then you confirm that you will follow these agreements.", "Gemeld": "Reported", "Gemiddelde personeelskosten per uur, inclusief toeslagen en werkgeverslasten.": "Average staff costs per hour, including premiums and employer costs.", "Gepland": "Scheduled", "Gepland was": "Scheduled:", "Gepubliceerd (zichtbaar voor team)": "Published (visible to team)", "Gerecht bijgewerkt": "Dish updated", "Gerecht bijgewerkt. Controleer de allergenen opnieuw.": "Dish updated. Check the allergens again.", "Gerecht toegevoegd": "Dish added", "Gerecht toevoegen": "Add dish", "Gerecht weggehaald": "Dish removed", "Gerecht wijzigen": "Edit dish", "Geregeld": "Sorted", "Geschiedenis van wijzigingen": "Change history", "Gesloten": "Closed", "Gesloten dagen en extra feestdagen": "Closed days and extra public holidays", "Gesloten dagen zie je in de planning en het rooster van iedereen, met de melding \"Gesloten\". Een dienst op zo'n dag krijgt een waarschuwing. Extra feestdagen tellen mee voor de feestdagtoeslag, net als de wettelijke feestdagen.": "Closed days are shown in everyone's planning and schedule, with the notification \"Closed\". A shift on such a day gets a warning. Extra public holidays count towards the public holiday premium, just like public holidays.", "Gesloten en feestdagen": "Closed days and public holidays", "Gesloten zetten": "Set as closed", "Gevraagd. Je krijgt een melding als de directie heeft beslist.": "Requested. You'll get a notification when management has decided.", "Geweigerd": "Declined", "Gewerkt": "Worked", "Gewerkt (geklokt)": "Worked (clocked)", "Gewerkte uren (netto)": "Hours worked (net)", "Gewijzigd, nog bevestigen": "Changed, still to confirm", "Goedgekeurd verlof trek je in via de directie. Tik hieronder, dan krijgt de directie een melding.": "To cancel approved time off, go through management. Tap below and management will get a notification.", "Goedkeuren": "Approve", "Goedkeuren mét overuren": "Approve with overtime", "Goedkeuren zonder overuren": "Approve without overtime", "Handmatig toegevoegd": "Added manually", "Hele dag selecteren": "Select whole day", "Hele week": "Whole week", "Hele week gesloten": "Closed all week", "Hemelvaartsdag": "Ascension Day", "Het bestand is groter dan 10 MB.": "The file is larger than 10 MB.", "Het laden duurt te lang. Controleer je verbinding.": "Loading is taking too long. Check your connection.", "Het team ziet ze pas na publiceren": "The team only sees them after publishing", "Het tijdstip voor de lunch moet vóór dat van de avond liggen": "The lunch time must be before the evening time", "Hier vind je voortaan je rooster, ruil je diensten en vraag je verlof aan. Zet de app op je beginscherm en zet meldingen aan via het belletje.": "From now on you'll find your schedule here, swap shifts and request time off. Add the app to your home screen and turn on notifications via the bell.", "Hoe druk was het?": "How busy was it?", "Hoe ging het?": "How did it go?", "Hoe we werken bij": "How we work at", "Hoeveel mensen er tijdens de lunch moeten staan. Laat leeg als je geen aparte lunchbezetting wilt. Vul je bij een dag iets in, dan telt de planning die dag lunch en avond apart, bijvoorbeeld": "How many people need to work during lunch. Leave empty if you don't want separate lunch staffing. If you fill in something for a day, the planning counts lunch and evening separately that day, for example", "Hoeveel mensen je per functie nodig hebt. De planning laat per dag zien of je genoeg mensen hebt ingepland, bijvoorbeeld": "How many people you need per position. The planning shows per day whether you have scheduled enough people, for example", "Houdbaarheid en verpakking in orde": "Shelf life and packaging OK", "Huidig netwerk toevoegen": "Add current network", "Huisartsenpost": "Out-of-hours GP", "Iedereen": "Everyone", "Iedereen heeft gelezen en akkoord gegeven": "Everyone has read and agreed", "Iedereen heeft het gelezen": "Everyone has read it", "Iedereen heeft zijn beschikbaarheid doorgegeven ✓": "Everyone has submitted their availability ✓", "Iedereen is er": "Everyone is here", "Iedereen krijgt een melding en de mededeling staat bovenaan in hun rooster tot ze hem gelezen hebben.": "Everyone gets a notification and the announcement stays at the top of their schedule until they have read it.", "Iedereen krijgt een melding om opnieuw te tekenen": "Everyone gets a notification to sign again", "Iedereen opnieuw laten tekenen": "Ask everyone to sign again", "In de demo kunnen alleen bestanden tot 1,5 MB.": "In the demo only files up to 1.5 MB are allowed.", "In de echte app koppel je hier je agenda: je diensten komen dan automatisch in je iPhone-, Google- of Outlook-agenda en blijven bijgewerkt.": "In the real app you link your calendar here: your shifts then appear automatically in your iPhone, Google or Outlook calendar and stay up to date.", "Incident of ongeval": "Incident or accident", "Ingeklokt buiten locatie": "Clocked in off site", "Ingeklokt sinds": "Clocked in since", "Ingeklokt zonder geplande dienst": "Clocked in without a scheduled shift", "Ingetrokken": "Withdrawn", "Ingevuld — vergeet niet op te slaan": "Filled in — don't forget to save", "Inklokken zonder locatie": "Clock in without location", "Inplannen": "Schedule", "Instellingen": "Settings", "Instellingen opgeslagen": "Settings saved", "Intrekken": "Withdraw", "Intrekken gevraagd": "Withdrawal requested", "Invullen": "Fill in", "Invullen uit beschikbaarheid": "Fill in from availability", "Ja, klopt": "Yes, correct", "Ja, opslaan": "Yes, save", "Ja, overnemen": "Yes, take over", "Je account is niet meer actief. Je bent uitgelogd.": "Your account is no longer active. You have been logged out.", "Je bekijkt de demo in een voorbeeldweergave. Daar mag de app geen bestanden opslaan. Op jullie eigen adres (bijv. rooster.lilou.nl) wordt": "You're viewing the demo in a preview. The app cannot save files there. On your own address (e.g. rooster.lilou.nl)", "Je bent ingelogd als": "You are logged in as", "Je bent nog ingeklokt. Klok eerst uit.": "You are still clocked in. Clock out first.", "Je bent nog niet ingeklokt": "You are not clocked in yet", "Je bent nu vrij": "You're off now", "Je diensten komen in je eigen agenda en blijven": "Your shifts appear in your own calendar and stay", "Je eigen ruil wordt door iemand anders goedgekeurd.": "Your own swap is approved by someone else.", "Je eigen uren keurt de directie goed.": "Management approves your own hours.", "Je eigen wijzigingen vervallen en de lijst wordt weer uit de pdf gelezen. Doorgaan?": "Your own changes will be lost and the checklist will be read from the PDF again. Continue?", "Je haalt je eigen directierechten en planrechten weg. Zeker weten?": "You are removing your own management and planning rights. Are you sure?", "Je hebt Nederlandse onderdelen toegevoegd, weggehaald of verschoven én het Engels aangepast. Sla eerst de Nederlandse wijziging op en pas daarna het Engels aan, dan komt elke vertaling bij het juiste onderdeel.": "You have added, removed or moved Dutch items and also changed the English. Save the Dutch change first and then edit the English, so each translation ends up with the right item.", "Je hebt allergenen aangepast maar nog niet bevestigd met ✓ Klopt. Toch sluiten?": "You changed allergens but haven't confirmed with ✓ Correct yet. Close anyway?", "Je hebt de afspraken nog niet gelezen.": "You haven't read the agreements yet.", "Je hebt dit al gevraagd. De directie beslist.": "You've already requested this. Management will decide.", "Je hebt geen komende diensten om te ruilen": "You have no upcoming shifts to swap", "Je hebt nog geen komende diensten om te ruilen. Zodra je bent ingepland, kun je hier een dienst ruilen of overdragen.": "You have no upcoming shifts to swap yet. Once you are scheduled, you can swap or hand over a shift here.", "Je hebt voor deze registratie al een tijd doorgegeven. Wacht op de directie.": "You've already submitted a time for this record. Wait for management.", "Je hebt voor deze tijd al een registratie. Pas die aan met \"Tijd klopt niet\".": "You already have an record for this time. Change it with \"Time is wrong\".", "Je krijgt deze melding elke dag tot je akkoord hebt gegeven.": "You'll get this notification every day until you have agreed.", "Je kunt alleen je eigen, komende diensten aanbieden.": "You can only offer your own upcoming shifts.", "Je kunt alleen ruilen tegen een komende dienst van de gekozen collega.": "You can only swap for an upcoming shift of the chosen colleague.", "Je kunt alleen tijden van de afgelopen 7 dagen doorgeven. Vraag het de directie.": "You can only submit times from the past 7 days. Ask management.", "Je kunt jezelf niet op inactief zetten. Laat dat een andere directielid doen.": "You can't set yourself to inactive. Let another management member do that.", "Je maakt jezelf shiftleader: je ziet daarna geen lonen, team, uren en instellingen meer. Zeker weten?": "You are making yourself shift leader: you will no longer see wages, team, hours and settings. Are you sure?", "Je neemt over · wacht op goedkeuring": "You're taking over · waiting for approval", "Je noodcontact zien alleen de directie en de shiftleader. Je geboortedatum en maat ziet alleen de directie. Medische informatie hoort hier niet in. Meer in de": "Only management and the shift leader can see your emergency contact. Only management can see your date of birth and size. Medical information doesn't belong here. More in the", "Je past het later zelf aan in de planning.": "You can adjust it yourself later in the planning.", "Je rechten zijn gewijzigd": "Your permissions have changed", "Je sessie is verlopen. Log opnieuw in.": "Your session has expired. Please log in again.", "Je stond langer dan 16 uur ingeklokt zonder geplande dienst. De directie controleert je uren.": "You were clocked in for more than 16 hours without a scheduled shift. Management will check your hours.", "Je verlofsaldo is nog niet ingevuld door de directie.": "Your time off balance hasn't been filled in by management yet.", "Je volgende vrij": "Your next day off", "Je wachtwoord moet minimaal": "Your password must be at least", "Kaart bijgewerkt": "Menu updated", "Kaart bijwerken": "Update menu", "Kaart niet gevonden.": "Menu not found.", "Kaart toegevoegd": "Menu added", "Kaart toevoegen": "Add menu", "Kaart verwijderd": "Menu deleted", "Kies de datums van je verlof.": "Choose the dates of your time off.", "Kies een lijst om onderdelen toe te voegen, te wijzigen of weg te halen. Wat al is afgevinkt blijft bewaard.": "Choose a checklist to add, edit or remove items. What's already ticked off is kept.", "Kies een medewerker": "Choose an employee", "Kies een medewerker…": "Choose an employee…", "Kies een periode van maximaal een jaar": "Choose a period of up to one year", "Kies je maat": "Choose your size", "Kies met of zonder overuren.": "Choose with or without overtime.", "Kies wie je wilt bekijken. Je ziet al zijn of haar komende diensten, alle weken.": "Choose who you want to view. You'll see all their upcoming shifts, all weeks.", "Klaar": "Done", "Klaar ✓": "Done ✓", "Klacht van een gast": "Guest complaint", "Kleur in rooster": "Colour in schedule", "Klok uit als je echt klaar bent": "Clock out when you're really finished", "Klokken kan alleen binnen de straal rond dit punt. Tip: sta in de zaak en tik op": "Clocking is only possible within the radius around this point. Tip: stand in the restaurant and tap", "Komende diensten afgehandeld": "Upcoming shifts handled", "Kon": "Could not", "Koningsdag": "King's Day", "Kopieer bericht voor WhatsApp": "Copy message for WhatsApp", "Kopieer tabel": "Copy table", "Kopieer tabel (plakken in Excel)": "Copy table (paste into Excel)", "Kopieer vorige week": "Copy previous week", "Kopiëren is hier niet toegestaan": "Copying is not allowed here", "Kost ongeveer": "Costs about", "Kosten": "Costs", "Kosten %": "Costs %", "Kosten gepland": "Scheduled costs", "Kosten per uur": "Costs per hour", "Kostenplaats (functie)": "Cost centre (position)", "Krijg een melding op je telefoon bij een nieuw rooster, wijziging of ruilverzoek.": "Get a notification on your phone for a new schedule, change or swap request.", "Laat “Uit” leeg als de medewerker nog aan het werk is. Een eindtijd vóór de begintijd telt als de volgende dag.": "Leave “Out” empty if the employee is still working. An end time before the start time counts as the next day.", "Laatst": "Last", "Laatste tafel bleef lang zitten, keuken nog schoongemaakt": "Last table stayed long, kitchen still cleaned", "Langer gewerkt dan gepland? Kies bij het uitklokken ‘Ja’ en schrijf erbij wat je deed.": "Worked longer than scheduled? Choose ‘Yes’ when clocking out and write what you did.", "Laten staan": "Keep", "Lees de nieuwe afspraken en tik op Gelezen en akkoord.": "Read the new agreements and tap Read and agreed.", "Leidinggevende": "Manager", "Lengtegraad": "Longitude", "Leverancier": "Supplier", "Lijst": "Checklist", "Lijst bewerken": "Edit checklist", "Lijst komt weer uit de pdf": "Checklist restored from the PDF", "Lijst niet af": "Checklist not finished", "Lijst opgeslagen": "Checklist saved", "Lijsten aanpassen": "Edit checklists", "Lijsten aanpassen (taken, koelingen, afdeling) doe je bij": "Edit checklists (tasks, fridges, department) in", "Link kopiëren (Outlook en andere)": "Copy link (Outlook and others)", "Loon & toeslagen": "Wages & premiums", "Loonkosten": "Labour costs", "Loonkosten per functie (voor de salarisadministratie)": "Labour costs per position (for payroll)", "Lopend": "Ongoing", "Lunch telt om": "Lunch counts at", "Maak je profiel af": "Complete your profile", "Maandag": "Monday", "Maat blouse": "Blouse size", "Mail sturen": "Send email", "Mailen mislukt": "Sending email failed", "Mededeling bewerken": "Edit announcement", "Mededeling geplaatst · het team krijgt een melding": "Announcement posted · the team gets a notification", "Mededeling verwijderd": "Announcement deleted", "Medewerker": "Employee", "Medewerker toegevoegd": "Employee added", "Medewerker toegevoegd (demo: in de echte app gaat er nu een uitnodiging per mail)": "Employee added (demo: in the real app an invitation is now sent by email)", "Medewerker toevoegen": "Add employee", "Medewerker verwijderd": "Employee deleted", "Medewerkers krijgen hun weekrooster per mail als je publiceert": "Employees get their weekly schedule by email when you publish", "Medewerkers, functies en contracturen.": "Employees, positions and contract hours.", "Meer acties": "More actions", "Meer opties": "More options", "Meer → Mijn profiel": "More → My profile", "Melding afhandelen": "Handle notification", "Meldingen van die dag": "Notifications from that day", "Meldingen zijn geblokkeerd. Zet ze aan via de instellingen van je telefoon of browser.": "Notifications are blocked. Turn them on in your phone or browser settings.", "Meldingen zijn niet toegestaan. Zet ze aan in de instellingen van je telefoon of browser.": "Notifications are not allowed. Turn them on in your phone or browser settings.", "Merci! Dagrapport verstuurd naar de directie": "Merci! Daily report sent to management", "Mijn rapport aanpassen": "Edit my report", "Mijn ruilverzoeken": "My swap requests", "Minder": "Less", "Minimum uren per week": "Minimum hours per week", "Na 5 uur terugkoelen (°C, optioneel)": "After 5 hours cooled to (°C, optional)", "Na sluiting nog boodschappen weggebracht bij de groothandel": "After closing, dropped off shopping at the wholesaler", "Naam": "Name", "Naam gerecht": "Dish name", "Naam nieuwe categorie": "New category name", "Naar Klokken →": "Go to Clocking →", "Naar Lijsten": "Go to Checklists", "Nacht": "Night", "Nacht tot": "Night until", "Nacht vanaf": "Night from", "Nederlands": "Dutch", "Netwerk verwijderd": "Network removed", "Niemand ingeklokt.": "Nobody clocked in.", "Niemand ingeroosterd vandaag": "Nobody scheduled today", "Niemand ingeroosterd vandaag.": "Nobody scheduled today.", "Niet afgemaakt": "Not finished", "Niet gekregen": "Not received", "Niet inzetbaar": "Not available", "Niet overnemen": "Don't take over", "Niets gevonden.": "Nothing found.", "Niets te kopiëren.": "Nothing to copy.", "Nieuw bestand (laat leeg om alleen de naam te wijzigen)": "New file (leave empty to only change the name)", "Nieuwe aanvraag": "New request", "Nieuwe lijst": "New checklist", "Nieuwe link": "New link", "Nieuwe link gemaakt": "New link created", "Nieuwe link maken": "Create new link", "Nieuwe mededeling": "New announcement", "Nieuwe mededeling op het prikbord": "New announcement on the notice board", "Nieuwe najaarskaart vanaf vrijdag": "New autumn menu from Friday", "Nieuwjaarsdag": "New Year's Day", "Nog": "Still", "Nog geen aanvragen.": "No requests yet.", "Nog geen dagrapport vandaag": "No daily report yet today", "Nog geen dagrapporten. Wie werkt, vult het in na de dienst via het startscherm.": "No daily reports yet. Whoever works fills it in after their shift via the home screen.", "Nog geen diensten deze week.": "No shifts this week yet.", "Nog geen diploma\\'s. Voeg SVH (Sociale Hygiëne) en BHV toe: de planning waarschuwt dan als er niemand met dat diploma werkt, en 60 dagen voor het verlopen krijg je een melding.": "No certificates yet. Add SVH (Social Hygiene) and BHV (first aid): the planning will then warn you if nobody with that certificate is working, and you'll get a notification 60 days before it expires.", "Nog geen functies.": "No positions yet.", "Nog geen kaarten. Tik op <strong>+ Menukaart toevoegen</strong> en kies een pdf of foto van de menukaart, wijnkaart of bites.": "No menus yet. Tap <strong>+ Add menu</strong> and choose a PDF or photo of the menu, wine list or bites.", "Nog geen locatie": "No location yet", "Nog geen medewerkers.": "No employees yet.", "Nog geen meldingen.": "No notifications yet.", "Nog geen netwerk ingesteld.": "No network set up yet.", "Nog geen onderdelen.": "No items yet.", "Nog geen wijzigingen door de directie.": "No changes by management yet.", "Nog niemand": "Nobody yet", "Nog niemand aangemeld.": "Nobody signed up yet.", "Nog niemand anders ingepland.": "Nobody else scheduled yet.", "Nog niemand deelt zijn nummer.": "Nobody shares their number yet.", "Nog niemand heeft een noodcontact ingevuld.": "Nobody has filled in an emergency contact yet.", "Nog niemand ingepland.": "Nobody scheduled yet.", "Nog niet doorgegeven": "Not submitted yet", "Nog niet gepubliceerd. Je krijgt een melding zodra het rooster klaar is.": "Not published yet. You'll get a notification as soon as the schedule is ready.", "Nog niet gepubliceerde diensten blijven concept: je kijkt ze na en publiceert daarna. Een al gepubliceerde open dienst gaat direct naar de medewerker, die een melding krijgt.": "Shifts not yet published stay draft: you check them and then publish. An open shift that's already published goes straight to the employee, who gets a notification.", "Nog niet uitgenodigd.": "Not invited yet.", "Nog niets afgevinkt.": "Nothing ticked off yet.", "Noodcontact van een medewerker": "Emergency contact of a employee", "Noodcontacten konden niet worden geladen.": "Emergency contacts could not be loaded.", "Notitie": "Note", "Notitie (zichtbaar voor medewerker)": "Note (visible to employee)", "Notitie directie": "Management note", "Notitie leiding": "Manager's note", "Nu aan het werk": "Working now", "Nu vrij": "Off now", "Omschrijving": "Description", "Omzet": "Revenue", "Omzet per gewerkt uur.": "Revenue per hour worked.", "Omzet, personeelskosten en uren per dag en per functie.": "Revenue, staff costs and hours per day and per position.", "Onbekend": "Unknown", "Onbekend onderdeel van de lijst.": "Unknown checklist item.", "Onderdelen (één per regel)": "Items (one per line)", "Ongedierte": "Pests", "Ongeldige coördinaten.": "Invalid coordinates.", "Ongeldige keuze.": "Invalid choice.", "Ontvangst goederen": "Goods received", "Oordeel": "Verdict", "Op iPhone werken pushmeldingen alleen als de app op je beginscherm staat. Tik op de deelknop → “Zet op beginscherm”, open de app daar en zet dan meldingen aan.": "On iPhone, push notifications only work if the app is on your home screen. Tap the share button → “Add to Home Screen”, open the app from there and then turn on notifications.", "Open dienst": "Open shift", "Open dienst is van jou": "The open shift is yours", "Open dienst van maken": "Make it an open shift", "Open dienst vergeven": "Open shift assigned", "Open diensten": "Open shifts", "Open diensten en wie zich heeft aangemeld.": "Open shifts and who signed up.", "Open diensten, ruilen en overnemen.": "Open shifts, swaps and take-overs.", "Openingslijsten nog niet af": "Opening checklists not done yet", "Openstaande meldingen": "Pending notifications", "Opent de receptenapp": "Opens the recipe app", "Opgeslagen · het team krijgt opnieuw een melding": "Saved · the team will be notified again", "Opnieuw melden aan het team (iedereen leest hem opnieuw)": "Notify the team again (everyone reads it again)", "Opnieuw uit de pdf halen": "Extract from the PDF again", "Oproep": "On-call", "Opslaan is niet gelukt (geen rechten of geen verbinding).": "Saving failed (no permission or no connection).", "Ouder van": "Parent of", "Overdragen": "Hand over", "Overgenomen van vorige week — vergeet niet op te slaan": "Copied from last week — don't forget to save", "Overig": "Other", "Overname": "Take-over", "Overnemen": "Take over", "Overnemen van": "Take over from", "Overuren": "Overtime", "Overuren (na einde dienst)": "Overtime (after end of shift)", "Overuren afgekeurd": "Overtime rejected", "Overzicht": "Overview", "Overzicht per periode en exportbestanden voor salaris en boekhouding.": "Overview per period and export files for payroll and accounting.", "Pas de app aan aan hoe jullie werken. Wijzigingen gelden meteen voor iedereen.": "Adapt the app to how you work. Changes apply to everyone straight away.", "Pauze": "Break", "Pauze (min)": "Break (min)", "Pauze (u)": "Break (h)", "Pauze klok je niet": "You don't clock breaks", "Pauze loopt al.": "Break already running.", "Pauze sinds": "On break since", "Per dag": "Per day", "Per functie": "Per position", "Per medewerker: gewerkte uren, avond-/nacht-/zondag-/feestdaguren, verlof- en ziektedagen. Dit bestand stuur je naar je salarisverwerker.": "Per employee: hours worked, evening/night/Sunday/public holiday hours, time-off and sick days. Send this file to your payroll provider.", "Periode": "Period", "Periode tot": "Period to", "Periode van": "Period from", "Personeelskosten (loon, toeslagen, vakantiegeld en werkgeverslasten) gedeeld door de omzet. Werkelijk: alleen de dagen waarop al gewerkt is.": "Staff costs (wages, premiums, holiday pay and employer costs) divided by revenue. Actual: only the days already worked.", "Personeelskosten per uur (€)": "Staff costs per hour (€)", "Personeelskosten, % van omzet": "Staff costs, % of revenue", "Plan diensten in en publiceer de week zodra hij klaar is.": "Schedule shifts and publish the week once it's ready.", "Planning is leidend: te vroeg inklokken telt nooit mee, na het einde uitklokken alleen met goedgekeurde overuren": "The schedule takes precedence: clocking in early never counts, clocking out after the end only with approved overtime", "Politie (geen spoed)": "Police (non-emergency)", "Prijs": "Price", "Prikbord": "Notice board", "Productiviteit": "Productivity", "Productiviteit, omzet per uur (€)": "Productivity, revenue per hour (€)", "Profiel": "Profile", "Profiel laden…": "Loading profile…", "Profiel opgeslagen": "Profile saved", "Publiceer": "Publish", "Publiceer de week in Planning om deze dienst zichtbaar te maken.": "Publish the week in Planning to make this shift visible.", "Publiceren, ruilen en klokken": "Publishing, swapping and clocking", "Pushmeldingen aanzetten": "Turn on push notifications", "Pushmeldingen staan aan": "Push notifications are on", "Pushmeldingen staan aan op dit toestel ✓": "Push notifications are on for this device ✓", "Pushmeldingen zijn nog niet ingesteld door de directie. Je meldingen verschijnen wel hier.": "Push notifications haven't been set up by management yet. Your notifications will still appear here.", "Reactie (optioneel)": "Response (optional)", "Reactie leidinggevende": "Manager's response", "Recepten": "Recipes", "Reden": "Reason", "Reden (beide medewerkers zien dit)": "Reason (both employees see this)", "Reden (de medewerker ziet dit)": "Reason (the employee sees this)", "Reden (ziet de medewerker)": "Reason (visible to employee)", "Reden bij afkeuren": "Reason for rejecting", "Reden medewerker": "Employee's reason", "Registratie aanpassen": "Edit record", "Registratie afkeuren": "Reject record", "Registratie controleren": "Check record", "Registratie niet gevonden.": "Record not found.", "Registratie opgeslagen": "Record saved", "Registratie toevoegen": "Add record", "Registratie verwijderd": "Record deleted", "Registraties": "Records", "Relatie": "Relationship", "Rest intrekken": "Withdraw the rest", "Rol": "Role", "Rooster maken": "Create schedule", "Rooster maken en publiceren, alle lijsten nalopen, noodcontacten, herinneringen over de lijsten. Geen lonen, uren of instellingen.": "Create and publish the schedule, check all checklists, emergency contacts, checklist reminders. No wages, hours or settings.", "Rooster vandaag": "Today's schedule", "Ruil": "Swap", "Ruil accepteren": "Accept swap", "Ruil afgewezen": "Swap rejected", "Ruil afwijzen": "Reject swap", "Ruil geregeld": "Swap arranged", "Ruil goedgekeurd": "Swap approved", "Ruil goedgekeurd — rooster aangepast": "Swap approved — schedule updated", "Ruil ter goedkeuring": "Swap awaiting approval", "Ruilen": "Swap", "Ruilen en open diensten": "Swaps and open shifts", "Ruilen gaat nu direct door na akkoord collega": "Swaps now go through straight away once the colleague agrees", "Ruilen met": "Swap with", "Ruilen moet door de leiding (directie of shiftleader) worden goedgekeurd": "Swaps must be approved by a manager (management or shift leader)", "Ruilen moet door een shiftleader of de directie worden goedgekeurd": "Swaps must be approved by a shift leader or management", "Ruilen ter goedkeuring": "Swaps awaiting approval", "Ruilen vraagt nu goedkeuring": "Swaps now need approval", "Schaaldieren": "Shellfish", "Shiftleader (plannen, geen lonen)": "Shift leader (planning, no wages)", "Shiftleader plant, ziet alle lijsten en noodcontacten, maar geen lonen.": "Shift leader plans, sees all checklists and emergency contacts, but no wages.", "Sluiting": "Closing", "Sluitingslijsten nog niet af": "Closing checklists not done yet", "Snelkeuze-diensten": "Quick-pick shifts", "Snelkeuze-diensten opgeslagen": "Quick-pick shifts saved", "Sociale Hygiëne (SVH)": "Social Hygiene (SVH)", "Soort product": "Product type", "Sta je 4 uur na het einde van je dienst nog ingeklokt, dan klokt de app je uit op je geplande eindtijd. Geef de juiste tijd door bij Mijn uren.": "If you're still clocked in 4 hours after the end of your shift, the app clocks you out at your planned end time. Submit the correct time under My hours.", "Stel een gps-locatie of een wifi-netwerk in.": "Set a GPS location or a Wi-Fi network.", "Stel eerst de": "First set up the", "Stel je doelen in, dan kleuren de cijfers groen, geel of rood.": "Set your targets, and the figures will turn green, yellow or red.", "Straal in meters (aanbevolen 100–200)": "Radius in metres (recommended 100–200)", "Stuur meteen een uitnodiging per e-mail": "Send an email invitation straight away", "Stuur testmelding": "Send test notification", "Succes!": "Good luck!", "Systeem": "System", "TOTAAL": "TOTAL", "Te doen": "To do", "Technisch gebrek": "Technical fault", "Telefoon": "Phone", "Telefoonnummer": "Phone number", "Telt": "Counts", "Telt mee": "Counts", "Telt mee (u)": "Counts (h)", "Telt mee deze week": "Counts this week", "Telt mee tot": "Counts until", "Telt mee van": "Counts from", "Telt mee voor": "Counts for", "Temperaturen meten": "Take temperatures", "Temperatuur": "Temperature", "Temperatuur (°C)": "Temperature (°C)", "Tentamen": "Exam", "Terug naar vandaag": "Back to today", "Terugzetten": "Reset", "Terugzetten naar openstaand": "Reset to pending", "Tijd klopt niet of vergeten te klokken?": "Time is wrong or forgot to clock?", "Tijd overgenomen. Keur de uren daarna goed.": "Time copied. Approve the hours afterwards.", "Tijd overnemen": "Accept time", "Tijden": "Times", "Tik om aan te passen": "Tap to edit", "Tik op": "Tap", "Tik op een dag voor de week.": "Tap a day for the week.", "Tik op een gerecht om het te wijzigen, te verplaatsen of weg te halen. Wijzigingen ziet het team meteen.": "Tap a dish to edit, move or remove it. The team sees changes straight away.", "Tip: zet de app daarna op je beginscherm (iPhone: deelknop → Zet op beginscherm).": "Tip: then add the app to your home screen (iPhone: share button → Add to Home Screen).", "Titel": "Title", "Toegang": "Access", "Toegevoegd": "Added", "Toelichting overuren": "Overtime explanation", "Toeslagen": "Premiums", "Toeslagen en loonkosten": "Premiums and labour costs", "Toeslagen in procenten van het uurloon. Valt een uur onder meerdere toeslagen, dan telt de hoogste. De tijdvakken voor avond en nacht stel je in bij Instellingen (via het poppetje rechtsboven).": "Premiums as a percentage of the hourly wage. If an hour falls under several premiums, the highest one counts. Set the evening and night time slots in Settings (the gear next to your name).", "Toeslagen opgeslagen": "Premiums saved", "Toevoegen": "Add", "Toewijzen": "Assign", "Totaal": "Total", "Totale loonkosten": "Total labour costs", "Tweede noodcontact (optioneel)": "Second emergency contact (optional)", "Uit": "Off", "Uit de pdf halen": "Extract from the PDF", "Uitgeklokt buiten locatie": "Clocked out off site", "Uitklokken zonder locatie": "Clock out without location", "Uitnodigen mislukt": "Invite failed", "Uitnodigen per e-mail is nog niet ingesteld (Edge Function \"invite-employee\"). Gebruik voorlopig \"Kopieer uitnodigingsbericht\".": "Email invitations haven't been set up yet (Edge Function \"invite-employee\"). For now, use \"Copy invitation message\".", "Uitnodiging opnieuw sturen": "Resend invitation", "Uitnodiging sturen": "Send invitation", "Uitnodiging verstuurd naar": "Invitation sent to", "Uitverkocht of bijna op": "Sold out or almost gone", "Uitzondering voor deze persoon, los van de functie.": "Exception for this person, separate from the position.", "Uren": "Hours", "Uren & export": "Hours & export", "Uren (netto)": "Hours (net)", "Uren en export voor Moni": "Hours and export for Moni", "Uren gepland": "Hours planned", "Uren gewerkt": "Hours worked", "Uren per week": "Hours per week", "Uren van de directie keurt de directie goed.": "Management hours are approved by management.", "Uren zijn": "Hours are", "Urenoverzicht voor salarisadministratie": "Hours overview for payroll", "Uurloon bruto (€)": "Gross hourly wage (€)", "Vakantie/vrij (dagen)": "Holiday/time off (days)", "Vakantiegeld": "Holiday pay", "Vakantiegeld %": "Holiday pay %", "Van jou": "Yours", "Vanaf deze datum staan er geen diensten meer.": "From this date there are no more shifts.", "Vanaf welke datum?": "From which date?", "Vanavond": "Tonight", "Vandaag begint": "Starts today", "Vandaag gesloten": "Closed today", "Vaste uren": "Fixed hours", "Vastzetten bovenaan (bijv. huisregels of de menukaart)": "Pin to top (e.g. house rules or the menu)", "Veeg naar links of rechts voor een andere week": "Swipe left or right for another week", "Vergeten uit te klokken?": "Forgot to clock out?", "Verjaardag van mijn broer": "My brother's birthday", "Verjaardag van mijn oma.": "My grandma's birthday.", "Verlof & ziekte": "Time off & sickness", "Verlof aangevraagd": "Time off requested", "Verlof blijft staan": "Time off stays", "Verlof en ruilen": "Time off and swaps", "Verlof goedkeuren": "Approve time off", "Verlof ingetrokken": "Time off withdrawn", "Verlof intrekken": "Withdraw time off", "Verlof intrekken?": "Withdraw time off?", "Verlof of niet beschikbaar": "Time off or unavailable", "Verlof over": "Time off left", "Verlof, ruilen, open diensten en beschikbaarheid van het team.": "Time off, swaps, open shifts and team availability.", "Verlofuren per jaar": "Time-off hours per year", "Verschil t.o.v. contract": "Difference vs contract", "Verse vis en schaaldieren (max 2 °C)": "Fresh fish and shellfish (max 2 °C)", "Versturen…": "Sending…", "Vervangen of naam wijzigen": "Replace or rename", "Verwacht": "Expected", "Verwerken": "Process", "Verwerkt": "Processed", "Verwijderd": "Deleted", "Verzoek geweigerd": "Request declined", "Verzoek ingetrokken": "Request withdrawn", "Verzoek verstuurd naar je collega": "Request sent to your colleague", "Vis": "Fish", "Vlees en gevogelte (max 4 °C)": "Meat and poultry (max 4 °C)", "Volgende dienst": "Next shift", "Volgt de functie": "Follows the position", "Voor al je komende diensten loopt al een ruilverzoek": "A swap request is already open for all your upcoming shifts", "Voor collega's die de app in het Engels gebruiken. Zet de onderdelen in dezelfde volgorde als hierboven, één per regel. Laat je een regel leeg, dan zien ze het Nederlands.": "For colleagues who use the app in English. Put the items in the same order as above, one per line. If you leave a line empty, they'll see the Dutch.", "Voor de directie: hoe ging jouw dienst? Alleen de directie en de shiftleaders lezen dit.": "For management: how did your shift go? Only management and the shift leaders read this.", "Voor de open diensten in deze week is niemand beschikbaar die past (zelfde functie, beschikbaar voor die tijden, die dag nog vrij).": "Nobody suitable is available for the open shifts this week (same position, available at those times, still free that day).", "Voor de urenexport en de loonkosten in de planning. Valt een uur onder meerdere toeslagen, dan telt de hoogste. Vraag de juiste percentages aan je salarisadministratie.": "For the hours export and the labour costs in the planning. If an hour falls under several premiums, the highest one counts. Ask your payroll provider for the correct percentages.", "Voor deze dienst is al een registratie. Pas die aan met \"Tijd klopt niet\" of vraag het de directie.": "There's already a record for this shift. Adjust it with \"Time is wrong\" or ask management.", "Voor deze dienst loopt al een ruilverzoek": "A swap request is already open for this shift", "Voor deze dienst loopt al een verzoek.": "A request is already open for this shift.", "Voor deze week is nog geen rooster gepubliceerd.": "No schedule has been published for this week yet.", "Voor wie": "For whom", "Voorstel": "Suggestion", "Voorstel ingevuld. Controleer het en druk op Opslaan.": "Suggestion filled in. Check it and press Save.", "Voorstel invullen": "Fill in suggestion", "Vorige week bevat geen diensten": "Last week has no shifts", "Vraag het team om beschikbaarheid door te geven, of vul een dienst zelf in: tik op de dienst en kies een medewerker.": "Ask the team to submit their availability, or fill a shift yourself: tap the shift and choose an employee.", "Vraag om intrekken": "Ask to withdraw", "Vraag “Heb je langer gewerkt?” vanaf … minuten na einde dienst": "Ask “Did you work longer?” from … minutes after the end of the shift", "Vragen": "Questions", "Vrij over": "Time off left", "Vrijdag": "Friday", "Vul bij": "Fill in for", "Vul bij elke dag een datum en omschrijving in": "Enter a date and description for each day", "Vul bij elke dienst een naam, begin- en eindtijd in": "Enter a name, start and end time for each shift", "Vul een geldig telefoonnummer in.": "Enter a valid phone number.", "Vul een geldige geboortedatum in.": "Enter a valid date of birth.", "Vul een geldige temperatuur in, bijvoorbeeld 4 of -18": "Enter a valid temperature, e.g. 4 or -18", "Vul een temperatuur in.": "Enter a temperature.", "Vul een titel in.": "Enter a title.", "Vul het uurloon in bij Team om te zien wat deze dienst kost.": "Enter the hourly wage under Team to see what this shift costs.", "Vul in van hoe laat tot hoe laat je vrij wilt.": "Enter from what time to what time you'd like off.", "Vul van, tot en met en een omschrijving in": "Enter from, to and a description", "Vul zowel breedte- als lengtegraad in.": "Enter both latitude and longitude.", "Wacht op collega": "Waiting for colleague", "Wacht op goedkeuring": "Awaiting approval", "Wanneer": "When", "Wat heb je gedaan?": "What did you do?", "Wat is er aan de hand?": "What's going on?", "Wat is er gedaan?": "What was done?", "Week gepubliceerd": "Week published", "Week gepubliceerd · mails worden verstuurd…": "Week published · emails are being sent…", "Weekje naar Portugal met familie.": "A week in Portugal with family.", "Weet je het zeker?": "Are you sure?", "Weet je zeker dat je deze dienst wilt overnemen?": "Are you sure you want to take over this shift?", "Weghalen": "Remove", "Weigeren": "Decline", "Welkom in de nieuwe rooster-app": "Welcome to the new schedule app", "Welkom!": "Welcome!", "Welkom! Je account is klaar": "Welcome! Your account is ready", "Werkelijk": "Actual", "Werkelijk tot nu": "Actual so far", "Werkgeverslasten % (indicatie)": "Employer costs % (estimate)", "Werkgeverslasten (indicatie)": "Employer costs (estimate)", "Werktijd doorgegeven": "Working time submitted", "Wie bellen we als je op je werk onwel wordt of iets overkomt?": "Who should we call if you feel unwell or something happens to you at work?", "Wie heeft het gelezen?": "Who has read it?", "Wie op de wifi van de zaak zit, kan direct klokken — zonder gps. Verbind": "Anyone on the restaurant's Wi-Fi can clock straight away — without GPS. Connect", "Wie vinkt af": "Who ticks off", "Wie werkt wanneer": "Who works when", "Wie werkt, vult het in na de dienst": "Whoever works fills it in after the shift", "Wissen": "Clear", "Woensdag": "Wednesday", "Zaal staat klaar. Chapeau!": "Dining room is ready. Well done!", "Zaterdag": "Saturday", "Zelf doorgegeven (niet geklokt)": "Reported yourself (not clocked)", "Zelf invullen": "Fill in yourself", "Zelfde als vorige week": "Same as last week", "Zet de app in het Nederlands": "Switch the app to Dutch", "Zet minstens één onderdeel in de lijst": "Put at least one item in the list", "Zie je dit als melding op je telefoon? Dan werken de pushmeldingen op dit toestel.": "Do you see this as a notification on your phone? Then push notifications work on this device.", "Ziek": "Sick", "Ziek (dagen)": "Sick (days)", "Ziekmelden: wie bellen ze?": "Calling in sick: who do they call?", "Ziekmelding niet gevonden": "Sick report not found", "Ziekmelding verstuurd. Beterschap!": "Sick report sent. Get well soon!", "Ziekmelding verwerkt": "Sick report processed", "Ziet en vinkt ook lijsten af van": "Also sees and ticks off checklists of", "Zijn de afspraken gewijzigd? Dan moet iedereen opnieuw lezen en tekenen. Het team krijgt een melding.": "Have the agreements changed? Then everyone has to read and sign again. The team gets a notification.", "Zodra je collega accepteert, verandert het rooster.": "As soon as your colleague accepts, the schedule changes.", "Zondag": "Sunday", "]: '1e Kerstdag', [": "]: 'Christmas Day', [", "]: 'Bevrijdingsdag', [iso(addDays(e, 39))]: 'Hemelvaartsdag', [iso(addDays(e, 49))]: '1e Pinksterdag', [iso(addDays(e, 50))]: '2e Pinksterdag', [": "]: 'Liberation Day', [iso(addDays(e, 39))]: 'Ascension Day', [iso(addDays(e, 49))]: 'Whit Sunday', [iso(addDays(e, 50))]: 'Whit Monday', [", "]: 'Nieuwjaarsdag', [iso(e)]: '1e Paasdag', [iso(addDays(e, 1))]: '2e Paasdag', [iso(kd)]: 'Koningsdag', [": "]: 'New Year\\'s Day', [iso(e)]: 'Easter Sunday', [iso(addDays(e, 1))]: 'Easter Monday', [iso(kd)]: 'King\\'s Day', [", "aangemeld": "signed up", "aangepast": "changed", "aangevraagd": "requested", "aanpassen": "edit", "aanvraag wacht": "request waiting", "aanvragen": "requests", "aanvragen wachten": "requests waiting", "actie": "action", "actief": "active", "afgekeurd": "rejected", "afgewezen": "rejected", "afspraken": "agreements", "alarm slaan, gasten rustig naar buiten, deuren dicht, verzamelen buiten. Nooit terug naar binnen.": "raise the alarm, guide guests calmly outside, close the doors, gather outside. Never go back inside.", "alle": "all", "alle mededelingen": "all announcements", "automatisch": "automatic", "avond": "evening", "begint nu": "starts now", "bel 112, help met de adrenalinepen, haal de BHV'er en bewaar het gerecht en de bon.": "call 112, help with the adrenaline pen, get the first aider and keep the dish and the receipt.", "bezig": "in progress", "biedt aan": "offers", "bij opening": "at opening", "bij sluiting": "at closing", "bijlage": "attachment", "buiten": "outside", "buiten de norm": "outside the norm", "buiten locatie": "off site", "cijfers": "figures", "concept — nog niet zichtbaar voor de medewerker.": "draft — not yet visible to the employee.", "dag": "day", "dagen": "days", "dagen × contracturen ÷ 7": "days × contract hours ÷ 7", "de uren tussen begin- en eindtijd": "the hours between start and end time", "de uurlonen in om ook de loonkosten te zien.": "the hourly wages to see the labour costs as well.", "deels": "partly", "deze dag": "this day", "deze dienst": "this shift", "deze diensten": "these shifts", "deze maand": "this month", "dicht": "closed", "dienst": "shift", "dienst is": "shift is", "diensten": "shifts", "diensten zijn": "shifts are", "diploma Sociale Hygiëne": "Social Hygiene diploma", "dit toestel": "this device", "door": "by", "droog": "dry", "druk": "busy", "eigen tijden": "own times", "elke dag": "every day", "elke maand": "every month", "elke week": "every week", "en (via de functie)": "and (via the position)", "en daarna in welke agenda. Android: tik op Google Agenda en kies": "and then which calendar. Android: tap Google Calendar and choose", "extra uren uit je contract": "extra hours on top of your contract", "feestdag": "public holiday", "fijne avond verder": "have a nice evening", "fijne dag verder": "have a nice day", "functie": "position", "gasten": "guests", "geen": "none", "geen actie ingevuld": "no action filled in", "geen schakelaars of vuur, ramen open, gaskraan dicht, iedereen naar buiten, dan bellen.": "no switches or flames, open the windows, close the gas tap, everyone outside, then call.", "geen uurloon": "no hourly wage", "geen van de 14 allergenen": "none of the 14 allergens", "geniet ervan!": "enjoy!", "gepland": "scheduled", "geplande": "scheduled", "gepubliceerd — wijzigingen zijn direct zichtbaar voor de medewerker.": "published — changes are visible to the employee straight away.", "gesloten": "closed", "gewerkt": "worked", "gewoon gedownload of gedeeld.": "simply downloaded or shared.", "goedgekeurd": "approved", "goedgekeurde gewerkte": "approved worked", "handmatig": "manual", "heeft verlof": "has time off", "heel druk": "very busy", "het bedrijf": "the company", "het mailen is nog niet ingesteld (Edge Function \"mail-rooster\")": "emailing is not set up yet (Edge Function \"mail-rooster\")", "houdbaarheid of verpakking niet in orde": "shelf life or packaging not OK", "iPhone: kies": "iPhone: choose", "iedereen": "everyone", "in, anders kan niemand klokken.": "in, otherwise nobody can clock.", "inactief": "inactive", "ingepland / nodig": "scheduled / needed", "instellingen": "settings", "is verlopen": "has expired", "je dienst begint": "your shift starts", "je dienst zit erop": "your shift is over", "jij": "you", "kaarten": "menus", "kan": "can", "kern": "core", "klokken": "clock", "kosten": "costs", "kosten als % van verwachte omzet": "costs as % of expected revenue", "krijgen": "get", "krijgt": "gets", "laat": "late", "leeg": "empty", "leidinggevende": "manager", "leverancier": "supplier", "lijsten": "checklists", "maand": "month", "mededelingen": "announcements", "medewerker": "employee", "medewerkers": "employees", "meer": "more", "meld je aan": "sign up", "melding": "notification", "meldingen": "notifications", "mensen": "people", "met": "with", "met de wifi van Lilou en tik op de knop. Werkt alleen met een vast internetadres (vraag je provider).": "with Lilou's Wi-Fi and tap the button. Only works with a fixed internet address (ask your provider).", "middag": "afternoon", "mijn": "my", "morgen": "tomorrow", "nee": "no", "niet beschikbaar": "not available", "niet ingeklokt": "not clocked in", "niet laden": "not loading", "nog niet geactiveerd": "not activated yet", "nog niet gecontroleerd door de keuken": "not yet checked by the kitchen", "nog niet ingevuld door de medewerker.": "not yet filled in by the employee.", "nog te gaan · niet ingeklokt": "still to go · not clocked in", "normaal": "normal", "ochtend": "morning", "of er zijn aanmeldingen": "or there are sign-ups", "of in de planning (kies “Open dienst” als medewerker).": "or in the planning (choose “Open shift” as employee).", "om je eerste vrije dagen te plannen.": "to plan your first days off.", "omzet": "revenue", "omzet invullen is optioneel": "entering revenue is optional", "onder 16 jaar: niet na 19:00 (controleer ook de schoolweekregels)": "under 16: not after 19:00 (also check the school week rules)", "ongedaan": "undone", "ons": "us", "ontvangst": "receipt", "open diensten": "open shifts", "open diensten invullen met mensen die beschikbaar zijn. Wie de minste uren heeft, gaat voor.": "fill open shifts with people who are available. Whoever has the fewest hours goes first.", "opgelost": "resolved", "oproep": "on-call", "oproep korter dan 3 uur: je betaalt minimaal 3 uur loon": "on-call shift under 3 hours: you pay at least 3 hours' wages", "oproep minder dan 4 dagen vooraf: de medewerker mag weigeren": "on-call less than 4 days in advance: the employee may refuse", "oud-medewerker": "former employee", "overlapt met een andere dienst": "overlaps with another shift", "overzicht": "overview", "overzicht: bron niet geladen": "overview: source not loaded", "pauze\\ngewerkt": "break\\nworked", "pauze\\nnog te gaan": "break\\nstill to go", "personeel": "staff", "persoon": "person", "pinda": "peanut", "rapport": "report", "rapporten": "reports", "reden": "reason", "ruil loopt": "swap in progress", "ruil wacht": "swap waiting", "ruilen": "swap", "ruilen wachten": "swaps waiting", "rustig": "quiet", "s als afbeelding, pdf": "s as image, pdf", "schaaldieren": "shellfish", "sluiting": "closing", "soort": "type", "team kan zich aanmelden": "team can sign up", "tekens hebben.": "characters.", "tekst": "text", "terug": "back", "tijden": "times", "tik om aan te vragen": "tap to request", "tot je dienst": "until your shift", "tussen": "between", "uit": "off", "uren": "hours", "uur.": "hours.", "vakantie": "holiday", "vandaag": "today", "vanzelf bijgewerkt": "updated automatically", "veiligheid": "safety", "verlof": "time off", "verloopt": "expires", "verloopt binnenkort": "expires soon", "verlopen": "expired", "verwacht": "expected", "vis": "fish", "voor": "for", "vraagt jou": "asks you", "vrij": "off", "vroeg": "early", "vul je bijvoorbeeld 20 in bij Bediening, dan kun je in de planning per dag het aantal gasten of reserveringen invullen. De app rekent dan uit hoeveel mensen je nodig hebt: 80 gasten is 4 bediening. De norm per weekdag blijft het minimum.": "for example, if you enter 20 for Floor, you can enter the number of guests or reservations per day in the planning. The app then calculates how many people you need: 80 guests is 4 Floor. The norm per weekday stays the minimum.", "weken": "weeks", "wijn bevat altijd": "wine always contains", "wil ruilen": "wants to swap", "wordt als eerste gebruikt": "is used first", "ziek": "sick", "· Directie": "· Management", "· Personeel": "· Staff", "· alleen": "· only", "· diensten staan nog in het rooster": "· shifts are still in the schedule", "· gegevens worden alleen in deze browser bewaard": "· data is only stored in this browser", "· ook lijsten van": "· also checklists of", "— Open dienst —": "— Open shift —", "‹ Overzicht": "‹ Overview", "‹ Terug": "‹ Back", "⋯ Acties": "⋯ Actions", "⏱ Uren berekenen": "⏱ Calculate hours", "● actief": "● active", "⚠️ Incident gemeld": "⚠️ Incident reported", "✓ 16–sluit": "✓ 16–close", "✓ Gelezen": "✓ Read", "✓ Klopt": "✓ Correct", "✓ hele dag": "✓ whole day", "✓ kan": "✓ can", "✓ tijden": "✓ times", "✕ kan niet": "✕ can't", "✕ niet": "✕ not", "🌡️ Kerntemperatuur te laag": "🌡️ Core temperature too low", "🌡️ Temperatuur te hoog": "🌡️ Temperature too high", "🌡️ Temperatuur te laag": "🌡️ Temperature too low", "💬 Klacht gemeld": "💬 Complaint reported", "📍 Gebruik mijn huidige locatie": "📍 Use my current location", "📘 Afspraken bijgewerkt": "📘 Agreements updated", "📦 Levering afgekeurd of te warm": "📦 Delivery rejected or too warm", "📶 Wifi van de zaak": "📶 Restaurant Wi-Fi", "🔧 Gebrek gemeld": "🔧 Defect reported", "Alleen de directie kan dit.": "Only management can do this.", "Alleen de directie kan het netwerk instellen.": "Only management can set up the network.", "Alleen de directie kan ruilen goedkeuren.": "Only management can approve swaps.", "Alleen de directie of een shiftleader kan diensten aanpassen.": "Only management or a shift leader can edit shifts.", "Alleen de directie of een shiftleader kan publiceren.": "Only management or a shift leader can publish.", "Alleen de leiding kan een dagrapport maken.": "Only managers can create a daily report.", "De collega is niet meer actief; de ruil kan niet doorgaan.": "The colleague is no longer active; the swap can't go ahead.", "De dienst is intussen gewijzigd; de ruil kan niet doorgaan.": "The shift has changed in the meantime; the swap can't go ahead.", "De dienst van de collega is intussen gewijzigd; de ruil kan niet doorgaan.": "The colleague's shift has changed in the meantime; the swap can't go ahead.", "De eindtijd moet na de begintijd liggen.": "The end time must be after the start time.", "De notitie is te lang.": "The note is too long.", "De pauze klopt niet.": "The break is not right.", "De reden is te lang (maximaal 300 tekens).": "The reason is too long (maximum 300 characters).", "De versie van de afspraken kan niet omlaag.": "The agreements version can't go down.", "De werklocatie is nog niet ingesteld.": "The work location hasn't been set up yet.", "Deze aanvraag bestaat niet meer.": "This request no longer exists.", "Deze aanvraag is niet van jou.": "This request isn't yours.", "Deze tijden horen niet bij die dienst.": "These times don't belong to that shift.", "Er loopt geen pauze.": "There is no break running.", "Even wachten: je hebt net al een testmelding gestuurd.": "Hold on: you just sent a test notification.", "Geen actieve medewerker.": "No active employee.", "Geen medewerker gekoppeld aan dit account": "No employee linked to this account", "Geen medewerker gevonden.": "No employee found.", "Je account is niet gekoppeld aan een medewerker.": "Your account is not linked to an employee.", "Je bent al ingeklokt.": "You are already clocked in.", "Je bent niet ingeklokt.": "You are not clocked in.", "Je bent niet ingelogd.": "You are not logged in.", "Je kunt geen tijd in de toekomst doorgeven.": "You can't report a time in the future.", "Kies een collega.": "Choose a colleague.", "Kies een maat uit de lijst.": "Choose a size from the list.", "Kon het internetadres niet bepalen.": "Couldn't determine the internet address.", "Maximaal twee noodcontacten.": "Maximum two emergency contacts.", "Mededeling niet gevonden.": "Announcement not found.", "Onbekend gerecht.": "Unknown dish.", "Onbekende actie.": "Unknown action.", "Onbekende collega.": "Unknown colleague.", "Schrijf kort op waarom de tijd niet klopt.": "Write briefly why the time is wrong.", "Vul bij een noodcontact een naam en een geldig telefoonnummer in.": "Fill in a name and a valid phone number for each emergency contact.", "Ziekmelding niet gevonden.": "Sick report not found."});
Object.assign(EN, { 'Wedstrijd': 'Competition', 'Lilou-quiz': 'Lilou quiz', 'De Lilou-quiz met prijzen · meedoen kan t/m zondag 20 december': 'The Lilou quiz with prizes · you can join until Sunday 20 December', 'Oefen je kennis van Lilou': 'Practise your Lilou knowledge', 'Training': 'Training', 'Wijnkennis en quiz': 'Wine knowledge and quiz', 'Begin hier': 'Start here', 'Huiswijnen': 'House wines', 'Zeven wijnen per glas': 'Seven wines by the glass', 'Geef het door': 'Let us know', 'Bellen of appen': 'Call or message', 'Quiz huiswijnen': 'House wines quiz',
  'Wijnadvies per kaart': 'Wine advice per menu', 'Wijn per gerecht': 'Wine per dish', 'Wijn per gang': 'Wine per course', 'Alles bij elkaar': 'Everything together', 'Wijnkennis compleet': 'Complete wine guide', 'Alle wijnen en adviezen': 'All wines and advice',
  'Je score': 'Your score', '13 of meer goed: je kent de huiswijnen.': '13 or more correct: you know the house wines.', 'Lees de huiswijnen nog eens door en doe de quiz opnieuw.': 'Read the house wines once more and take the quiz again.',
  'Opnieuw doen': 'Try again', 'Huiswijnen lezen': 'Read the house wines', 'Terug naar Training': 'Back to Training', '‹ Stoppen': '‹ Stop', 'Goed!': 'Correct!', 'Niet goed. Het goede antwoord is groen.': 'Not correct. The right answer is green.',
  'Bekijk je score': 'See your score', 'Volgende': 'Next', 'Controleer': 'Check' });
Object.assign(EN, { 'Documenten': 'Documents', 'Functieprofielen en takenlijsten': 'Job profiles and task lists', 'Alleen zichtbaar voor de directie': 'Only visible to management',
  'Functieprofielen': 'Job profiles', 'Overzichten': 'Overviews', 'Takenlijsten': 'Task lists', '‹ Alle documenten': '‹ All documents', 'Nog geen documenten.': 'No documents yet.',
  'Deze uren zijn afgekeurd. Vraag het de directie.': 'These hours were rejected. Ask management.',
  'Functieprofiel': 'Job profile', 'Jouw taken en verantwoordelijkheden': 'Your tasks and responsibilities', 'Ook zichtbaar voor:': 'Also visible to:',
  'Alleen zichtbaar voor de directie, tenzij er een naam bij staat': 'Only visible to management, unless a name is shown' });
const EN_RX = [
  [/^(\d+) dag te laat$/, '$1 day overdue'], [/^(\d+) dagen te laat$/, '$1 days overdue'], [/^op (\d\d-\d\d-\d{4})$/, 'on $1'], [/^op (\d\d-\d\d-\d{4}) · definitief gemaakt door$/, 'on $1 · made final by'], [/^op (\d\d-\d\d-\d{4}) · betaald op (\d\d-\d\d-\d{4})$/, 'on $1 · paid on $2'], [/^(\d+) factuur nog niet betaald\.$/, '$1 invoice not paid yet.'], [/^(\d+) facturen nog niet betaald\.$/, '$1 invoices not paid yet.'], [/^(\d+) factuur nog niet betaald, waarvan (\d+) te laat\.$/, '$1 invoice not paid yet, $2 of which overdue.'], [/^(\d+) facturen nog niet betaald, waarvan (\d+) te laat\.$/, '$1 invoices not paid yet, $2 of which overdue.'], [/^Offerte (OFF-\d{4}-\d+)$/, 'Quote $1'], [/^Factuur (\d+)$/, 'Invoice $1'], [/^Creditfactuur (\d+)$/, 'Credit note $1'], [/^Factuur (\d+) is definitief$/, 'Invoice $1 is final'], [/^Verdeel de prijs per stuk \((.+) incl\. btw\) over een deel met 9% en een deel met 21%\. Bijvoorbeeld een arrangement: eten 9%, alcohol 21%\.$/, 'Divide the price each ($1 incl. VAT) over a part at 9% and a part at 21%. For example a package: food 9%, alcohol 21%.'], [/^Er komt een concept-creditfactuur met dezelfde regels in min\. Die verwijst naar factuur (\d+)\.$/, 'A draft credit note is created with the same lines as negatives. It refers to invoice $1.'], [/^Deze factuur is al definitief \(nummer (\d+)\)\.$/, 'This invoice is already final (number $1).'], [/^januari (\d{4})$/, 'January $1'], [/^februari (\d{4})$/, 'February $1'], [/^maart (\d{4})$/, 'March $1'], [/^april (\d{4})$/, 'April $1'], [/^mei (\d{4})$/, 'May $1'], [/^juni (\d{4})$/, 'June $1'], [/^juli (\d{4})$/, 'July $1'], [/^augustus (\d{4})$/, 'August $1'], [/^september (\d{4})$/, 'September $1'], [/^oktober (\d{4})$/, 'October $1'], [/^november (\d{4})$/, 'November $1'], [/^december (\d{4})$/, 'December $1'],
  [/^Beste score: (\d+) van (\d+)$/, 'Best score: $1 of $2'], [/^(\d+) vragen$/, '$1 questions'], [/^Vraag (\d+) van (\d+)$/, 'Question $1 of $2'],
  [/^Klopt het dat (.+) eerder is begonnen\? Ingeklokt om (\d\d:\d\d), de dienst begon om (\d\d:\d\d)\.$/, 'Is it right that $1 started earlier? Clocked in at $2, the shift started at $3.'],
  [/^(.*?: )?(\S+) begint op een vaste tijd: (.+)$/, '$1$2 starts at a fixed time: $3'], [/^(.*?: )?er begint al iemand van het vaste team om (\d\d:\d\d)$/, '$1someone from the fixed team already starts at $2'], [/^(.*?: )?parttimers beginnen tussen (\d\d:\d\d) en (\d\d:\d\d)$/, '$1part-timers start between $2 and $3'], [/^(.*?: )?parttimers beginnen om (\d\d:\d\d)$/, '$1part-timers start at $2'],
  [/^(.*?: )?parttimers werken tot uiterlijk (\d\d:\d\d)$/, '$1part-timers work until $2 at the latest'], [/^(.*?: )?(\S+) plannen we niet in als (.+)$/, '$1$2 is not scheduled as $3'],
  [/^(.*?: )?functie (.+) alleen op (.+)$/, '$1position $2 only on $3'], [/^(.*?: )?functie (.+) plannen we niet apart in$/, '$1position $2 is not scheduled separately'], [/^(.*?: )?er staat al iemand ingepland als (.+)$/, '$1someone is already scheduled as $2'],
  [/^Je publiceert (\d+) diensten:$/, 'You are publishing $1 shifts:'], [/^en nog (\d+) meer$/, 'and $1 more'],
  [/^Ja, telt vanaf (\d\d:\d\d)$/, 'Yes, counts from $1'], [/^Nee, telt vanaf (\d\d:\d\d)$/, 'No, counts from $1'],
  [/^Eerder begonnen telt mee \(vanaf (\d\d:\d\d)\)$/, 'Earlier start counts (from $1)'],
  [/^Ingeklokt om (\d\d:\d\d), de dienst begon om (\d\d:\d\d)\. Bij goedkeuren kies je of dat meetelt\.$/, 'Clocked in at $1, the shift started at $2. When approving you choose whether that counts.'],
  [/^Dat kan niet: je werkt dan zelf al van (\S+) tot (\S+)\.$/, "That's not possible: you are already working from $1 to $2 then."],
  [/^✎ (\S+) geeft (\d+) min pauze door \(nu (\d+) min\)\. De tijden blijven (\S+) – (\S+)\.$/, '✎ $1 reports a $2 min break (now $3 min). The times stay $4 – $5.'],
  [/^✎ (\S+) geeft geen pauze door \(nu (\d+) min\)\. De tijden blijven (\S+) – (\S+)\.$/, '✎ $1 reports no break (now $2 min). The times stay $3 – $4.'],
  [/^✎ (\S+) geeft een andere tijd door: (.*) · geen pauze$/, '✎ $1 submits a different time: $2 · no break'],
  [/^✎ (\S+) geeft een andere tijd door: (.*?)(?: · (\d+) min pauze)?$/, (m, a, t, b) => `✎ ${a} submits a different time: ${t}${b ? ` · ${b} min break` : ''}`],
  [/^Nu geklokt: (.*)$/, 'Clocked now: $1'],
  [/^Goedkeuren mét overuren \(tot (\S+)\)$/, 'Approve with overtime (until $1)'], [/^Goedkeuren zonder overuren \(tot (\S+)\)$/, 'Approve without overtime (until $1)'],
  [/^(€ [\d.,]+) p\/m$/, '$1 p/m'],
  [/^Gestopt om (\d\d:\d\d)einde dienst$/, 'Stopped at $1end of shift'], [/^Gestopt om (\d\d:\d\d)$/, 'Stopped at $1'],
  [/^Je dienst eindigde om (\d\d:\d\d)\. Klaar\? Klok nu uit\.$/, 'Your shift ended at $1. Done? Clock out now.'],
  [/^Vul een tijd na (\d\d:\d\d) in, of tik op "Gestopt om (\d\d:\d\d)"\.$/, 'Enter a time after $1, or tap "Stopped at $2".'],
  [/^⏱ Overuren aangevraagd: (\S+) – (\S+) \(\+(\d+) min, telt \+(\d+) min\)$/, '⏱ Overtime requested: $1 – $2 (+$3 min, counts +$4 min)'],
  [/^doel (€ [\d.,]+|[\d.,]+%)$/, 'target $1'], [/^(\d+)% van gepland tot vandaag$/, '$1% of planned up to today'],
  [/^over (\d+) uur$/, (m, n) => `in ${n} hour${n === '1' ? '' : 's'}`],
  [/^(.+) · in (\d+) weken, de oudste eerst · Tik om te controleren en goed te keuren$/, (m, a, n) => `${a.replace(/(\d+) doorgegeven tijd(en)?/, (x, k) => `${k} submitted time${k === '1' ? '' : 's'}`).replace(/(\d+)× overuren/, '$1× overtime')} · in ${n} weeks, oldest first · Tap to check and approve`],
  [/^in (\d+) weken, de oudste eerst · Tik om te controleren en goed te keuren$/, 'in $1 weeks, oldest first · Tap to check and approve'],
  // meldingen over aanvragen en open diensten (strak: alleen deze vaste zinnen)
  [/^(.{1,40}?) wil ((?:ma|di|wo|do|vr|za|zo) \d{1,2} [a-z]{3} \d\d:\d\d–\d\d:\d\d) werken$/, (m, n, d) => `${n} wants to work ${enDate(d)}`],
  [/^(.{1,40}?) wil (vakantie|vrije dag|niet beschikbaar|ziekmelding) (\d\d-\d\d(?: t\/m \d\d-\d\d)?) intrekken$/, (m, n, t, d) => `${n} wants to withdraw ${(tr1(t[0].toUpperCase() + t.slice(1)) || t).toLowerCase()} ${d.replace(' t/m ', ' to ')}`],
  [/^(Vakantie|Vrije dag|Niet beschikbaar|Ziekmelding) (\d\d-\d\d(?: t\/m \d\d-\d\d)?) is ingetrokken\.( De uren staan weer op je saldo\.)?$/, (m, t, d, u) => `${tr1(t) ?? t} ${d.replace(' t/m ', ' to ')} has been withdrawn.${u ? ' The hours are back on your balance.' : ''}`],
  [/^(Vakantie|Vrije dag|Niet beschikbaar|Ziekmelding) (\d\d-\d\d(?: t\/m \d\d-\d\d)?) wordt opnieuw beoordeeld\.$/, (m, t, d) => `${tr1(t) ?? t} ${d.replace(' t/m ', ' to ')} is being reviewed again.`],
  // meldingen van de server
  [/^Je dienst begint om (\d\d:\d\d)$/, 'Your shift starts at $1'], [/^Je dienst begon om (\d\d:\d\d)\. Vergeet niet in te klokken\.$/, 'Your shift started at $1. Don\'t forget to clock in.'],
  [/^Je dienst eindigde om (\d\d:\d\d)\.$/, 'Your shift ended at $1.'],
  [/^Dienst begon om (\d\d:\d\d)(?: · (.+?))?\. Even bellen\?$/, (m, t, p) => `Shift started at ${t}${p ? ' · ' + (tr1(p) ?? p) : ''}. Give them a call?`],
  [/^(?:(.+?): )?(Niet beschikbaar|Vakantie|Vrije dag|Vrij|Ziek|Bijzonder verlof|Verlof|Paar uur vrij) (\d\d-\d\d(?: t\/m \d\d-\d\d)?)((?: [—-] .*)?)$/, (m, n, t, d, r) => `${n ? n + ': ' : ''}${tr1(t) ?? t} ${d.replace(' t/m ', ' to ')}${r ? ' ' + (tr1(r.replace(/^\s*[—-]\s*/, '')) ?? r.trim()) : ''}`.replace(/ (\S)/, ' $1')],
  [/^Nog open: (.+)\.$/, (m, l) => 'Still open: ' + l.split(/, (?=[^,]+\(\d+ van \d+\))/).map(x => x.replace(/^(.*) \((\d+) van (\d+)\)$/, (y, n, a, b) => `${tr1(n) ?? n} (${a} of ${b})`)).join(', ') + '.'],
  [/^(.+) · nog leeg$/, (m, d) => `${tr1(d) ?? d} · not filled in yet`],
  [/^(\d+) diensten vervallen$/, '$1 shifts cancelled'], [/^Er zijn (\d+) diensten van je uit het rooster gehaald\. Tik om je rooster te bekijken\.$/, '$1 of your shifts were removed from the schedule. Tap to view your schedule.'],
  [/^(\d+) nieuwe diensten? in je rooster \(week (\d+)\)$/, '$1 new shift(s) in your schedule (week $2)'], [/^(\d+) open diensten? in het rooster\. Meld je aan!$/, (m, n) => `${n} open shift${n === '1' ? '' : 's'} in the schedule. Sign up!`],
  [/^(\d+) open diensten in week (\d+)\. Meld je aan!$/, '$1 open shifts in week $2. Sign up!'], [/^Open diensten beschikbaar$/, 'Open shifts available'],
  [/^Je hebt (\d+) nieuwe diensten?\. Tik om je rooster te bekijken\.$/, (m, n) => `You have ${n} new shift${n === '1' ? '' : 's'}. Tap to view your schedule.`],
  [/^uren \(netto, na pauze\)\. Toeslaguren zijn bruto \(pauze niet afgetrokken\), venster instelbaar bij Instellingen \(het tandwiel bij je naam\): avond (\S+), nacht (\S+)\. CSV-bestanden openen direct in Excel \(puntkomma, komma als decimaalteken\)\.$/, 'hours (net, after break). Premium hours are gross (break not deducted), window adjustable in Settings (the gear next to your name): evening $1, night $2. CSV files open directly in Excel (semicolon, comma as decimal separator).'],
  [/^Uren zijn$/, 'Hours are'], [/^goedgekeurde gewerkte$/, 'approved worked'], [/^geplande$/, 'scheduled'],
  // overige dynamische teksten (scan 3)
  [/^(\d+) concepten?$/, (m, n) => `${n} draft${n === '1' ? '' : 's'}`], [/^doel (\d+)% van de omzet$/, 'target $1% of revenue'], [/^(\d+) persoon$/, '$1 person'], [/^(\d+) personen$/, '$1 people'], [/^(\d+) pers$/, (m, n) => `${n} ${n === '1' ? 'person' : 'people'}`],
  [/^(€ ?[\d.,]+) loonkosten$/, '$1 labour costs'], [/^(\d+) ingepland$/, '$1 scheduled'], [/^\+ Dienst op (ma|di|wo|do|vr|za|zo)$/, (m, d) => '+ Shift on ' + EN_DAY[d]],
  [/^(\d+) diensten in (\d+) (?:week|weken) publiceren\? Het team ziet ze daarna direct, en wie nieuwe diensten heeft krijgt per week een mail\.$/, (m, a, b) => `Publish ${a} shifts in ${b} week${b === '1' ? '' : 's'}? The team sees them right away, and anyone with new shifts gets one email per week.`],
  [/^⚠ (\d+)-jarigen mogen niet werken tussen (\d\d:\d\d) en (\d\d:\d\d)$/, '⚠ $1-year-olds may not work between $2 and $3'],
  [/^([^·]{1,60}) · (Vrije dag|Vakantie|Ziek|Bijzonder verlof|Niet beschikbaar|Verlof)$/, (m, a, b) => `${a} · ${tr1(b) ?? b}`],
  [/^(Bediening|Keuken|Bar|Afwas|Shiftleader) · (\d+ u(?: \d+ min)?)$/, (m, a, b) => `${tr1(a) ?? a} · ${b.replace(' u', ' h')}`],
  [/^sinds (\d\d:\d\d) · (\d+) u(?: (\d+) min)?$/, (m, t, h, mm) => `since ${t} · ${h} h${mm ? ` ${mm} min` : ''}`],
  [/^Te controleren \((\d+)\)$/, 'To check ($1)'], [/^⏱ Overuren aangevraagd: (.*)$/, '⏱ Overtime requested: $1'], [/^Overuren goedgekeurd (.*)$/, 'Overtime approved $1'],
  [/^Uitgeklokt om (\d\d:\d\d), telt tot (\d\d:\d\d) — geen overuren opgegeven\.$/, 'Clocked out at $1, counts until $2 — no overtime submitted.'],
  [/^(\d+) registratie\(s\) zonder afwijking goedkeuren\?$/, (m, n) => `Approve ${n} record${n === '1' ? '' : 's'} without deviations?`], [/^automatisch \((\d+) min\)$/, 'automatic ($1 min)'],
  [/^(.+): tegoed (.+?) = (.+?) vrij · deze aanvraag ± (.+?) → daarna (.+)$/, (m, a, b, c, d, e) => `${a}: balance ${b.replace(/ u\b/g, ' h')} = ${c.replace(/ u\b/g, ' h')} off · this request ± ${d.replace(/ u\b/g, ' h')} → then ${e.replace(/ u\b/g, ' h')}`],
  [/^Meegenomen uit (\d{4}) \(uren\)$/, 'Carried over from $1 (hours)'], [/^Rechten: (.+)$/, (m, a) => 'Permissions: ' + (tr1(a) ?? a)],
  [/^De lijsten van (.+) zelf en van de functie waarin iemand die dag is ingeroosterd, ziet iedereen altijd\.$/, (m, a) => `Everyone always sees the checklists of ${tr1(a) ?? a} itself and of the position they are scheduled in that day.`],
  [/^(\d+(?:,\d+)?) u verlof afgeschreven$/, '$1 h time off deducted'], [/^(.+) — verzoek loopt al$/, (m, a) => `${tr1(a) ?? a} — request already pending`], [/^Ongeveer (.+?) u gereserveerd van je saldo$/, 'About $1 h reserved from your balance'],
  // directie- en shiftleaderschermen
  [/^(\d+) (?:mensen|persoon|personen) werk(?:en|t) vandaag$/, (m, n) => `${n} ${n === '1' ? 'person' : 'people'} working today`], [/^Morgen · (\d+) diensten$/, 'Tomorrow · $1 shifts'], [/^Nog niet ingeklokt: (.*)$/, 'Not clocked in yet: $1'],
  [/^(\d+) ingeklokt$/, '$1 clocked in'], [/^Opening: (\d+) van (\d+) lijsten af$/, 'Opening: $1 of $2 checklists done'], [/^Sluiting en dag: (\d+) van (\d+) af$/, 'Closing and day: $1 of $2 done'],
  [/^Alle?s? \((\d+)\)$/, 'All ($1)'], [/^(.+) · gelezen door (\d+) van (\d+)$/, (m, d, a, b) => `${enDate(d)} · read by ${a} of ${b}`], [/^Kosten € ?(.*)$/, 'Costs € $1'], [/^Kosten —$/, 'Costs —'], [/^in (\d+) (?:week|weken) \(wk (\d+)\)$/, (m, n, w) => `in ${n} week${n === '1' ? '' : 's'} (wk ${w})`],
  [/^(.+) · (\d+) aanmelding(?:en)?$/, (m, a, n) => `${tr1(a) ?? a} · ${n} sign-up${n === '1' ? '' : 's'}`], [/^(\d+(?:,\d+)?) u totaal$/, '$1 h total'], [/^(.+): vrije dag$/, '$1: day off'], [/^(.+): niet beschikbaar$/, '$1: not available'],
  [/^✓ (\d+) zonder afwijking goedkeuren$/, '✓ Approve $1 without deviations'], [/^(.+) · (\d+) min pauze ·$/, (m, a, b) => `${tr1(a) ?? a} · ${b} min break ·`], [/^(.+) · volgens planning$/, (m, a) => `${tr1(a) ?? a} · as scheduled`],
  [/^Uitgeklokt buiten locatie · (\d+) m$/, 'Clocked out off site · $1 m'], [/^Ingeklokt buiten locatie · (\d+) m$/, 'Clocked in off site · $1 m'],
  [/^Staat (\d+)× ingepland in deze periode \((.*)\)\.$/, 'Scheduled $1× in this period ($2).'], [/^(\d+(?:[.,]\d+)?) dagen$/, (m, n) => `${enNum(n)} days`], [/^1 dag$/, '1 day'],
  [/^Tegoed (.*) − opgenomen (.*) − aangevraagd (.*) =$/, 'Balance $1 − taken $2 − requested $3 ='], [/^(\d+(?:,\d+)? u(?: \d+ min)?) vrij$/, (m, h) => `${tr1(h) ?? h} off`],
  [/^Wettelijk (\d{4})$/, 'Statutory $1'], [/^Bovenwettelijk (\d{4})$/, 'Extra-statutory $1'], [/^Meegenomen uit (\d{4})$/, 'Carried over from $1'], [/^Vervaldatum (.*) verstreken$/, (m, d) => 'Expired on ' + enDate(d)],
  [/^([A-ZÀ-Ý][\wÀ-ÿ'-]*) biedt aan$/, '$1 offers'], [/^Ingepland: (.*)$/, 'Scheduled: $1'], [/^binnen sinds (\d\d:\d\d)$/, 'in since $1'], [/^sinds (\d\d:\d\d)$/, 'since $1'], [/^begint (\d\d:\d\d)$/, 'starts $1'],
  [/^nog niet ingeklokt \(dienst (\d\d:\d\d)\)$/, 'not clocked in yet (shift $1)'], [/^(Bediening|Keuken|Bar|Afwas|Iedereen) · (bij opening|bij sluiting|elke dag|elke week|elke maand) · (\d+) onderdelen$/, (m, a, b, n) => `${tr1(a) ?? a} · ${tr1(b) ?? b} · ${n} items`],
  [/^(Bediening|Keuken|Bar|Afwas)( lunch| avond)? (\d+\/\d+)$/, (m, a, b, n) => `${tr1(a) ?? a}${b === ' lunch' ? ' lunch' : b ? ' evening' : ''} ${n}`],
  [/^Let op: (\d+) dienst\(en\) in deze periode zijn nog concept en tellen niet mee\.$/, 'Note: $1 shift(s) in this period are still draft and do not count.'], [/^Feestdagen in deze periode: (.*)$/, (m, a) => 'Public holidays in this period: ' + a.replace(/1e Kerstdag/g, 'Christmas Day').replace(/2e Kerstdag/g, 'Boxing Day')],
  [/^\. (\d+) actieve lijsten\.$/, '. $1 active checklists.'], [/^Locatie ingesteld, straal (\d+) m · (\d+) wifi-netwerk(?:en)? · planning is leidend$/, 'Location set, radius $1 m · $2 Wi-Fi network(s) · schedule takes precedence'],
  [/^Rooster · (.+)$/, (m, a) => 'Schedule · ' + (tr1(a) ?? a)], [/^(\d+) diensten bekijken$/, 'View $1 shifts'], [/^Alle (\d+) diensten bekijken$/, 'View all $1 shifts'],
  [/^(\d+) werktijden wachten op goedkeuring$/, '$1 work times waiting for approval'], [/^(\d+) doorgegeven tijd(?:en)?$/, (m, n) => `${n} submitted time${n === '1' ? '' : 's'}`], [/^(\d+)× overuren$/, '$1× overtime'],
  [/^(.+) · Tik om te controleren en goed te keuren$/, (m, a) => `${a.replace(/(\d+) doorgegeven tijd(en)?/, (x, n) => `${n} submitted time${n === '1' ? '' : 's'}`).replace(/(\d+)× overuren/, '$1× overtime')} · Tap to check and approve`],
  [/^(\d+(?:,\d+)?) u (\d+) min$/, '$1 h $2 min'], [/^(\d+(?:,\d+)?) u$/, '$1 h'], [/^(\d+(?:,\d+)?) u\/week$/, '$1 h/week'],
  [/^(\d+) diensten$/, '$1 shifts'], [/^1 dienst$/, '1 shift'], [/^(\d+) mensen$/, '$1 people'], [/^(\d+) uur geleden$/, '$1 hours ago'], [/^(\d+) min geleden$/, '$1 min ago'],
  [/^Ingeklokt om (\d\d:\d\d)$/, 'Clocked in at $1'], [/^Ingeklokt sinds (\d\d:\d\d)$/, 'Clocked in since $1'], [/^Pauze sinds (\d\d:\d\d)$/, 'On break since $1'],
  [/^\. Het is nu (\d\d:\d\d) \((\d+) min later\)\.$/, '. It is now $1 ($2 min later).'], [/^\. Het is nu (\d\d:\d\d)\.$/, '. It is now $1.'], [/^— ik ben om (\d\d:\d\d) gestopt met werken$/, '— I stopped working at $1 (no overtime)'],
  [/^Je dienst eindigde om (\d\d:\d\d)\. Werk je langer door\? Prima, klok uit zodra je klaar bent\.$/, 'Your shift ended at $1. Working longer? Fine, clock out as soon as you are done.'],
  [/^Uitgeklokt\. (.*)$/, 'Clocked out. $1'], [/^(\d.*?) gewerkt(?: · (\d+) min pauze)?$/, (m, a, b) => (tr1(a) ?? a) + ' worked' + (b ? ` · ${b} min break` : '')],
  [/^Met ([A-ZÀ-Ý][^,]*(?:, [A-ZÀ-Ý][^,]*)*?(?: en [A-ZÀ-Ý].*)?)$/, (m, a) => 'With ' + a.replace(/ en /g, ' and ')],
  [/^(.+) · met ([A-ZÀ-Ý].*)$/, (m, a, b) => `${tr1(a) ?? a} · with ${b.replace(/ en /g, ' and ')}`], [/^· nu geklokt: (.*)$/, '· clocked now: $1'],
  [/^Gepland was (.*)$/, 'Scheduled: $1'], [/^Je dienst vandaag: (.*)$/, 'Your shift today: $1'], [/^Volgende: (.*)$/, m => 'Next: ' + m.slice(10).replace(/^vandaag\b/, 'today').replace('morgen', 'tomorrow').replace('avonddienst', 'evening shift').replace('dagdienst', 'day shift')],
  [/^wk (\d+) · (.*)$/, (m, n, d) => `wk ${n} · ${enDate(d)}`], [/^(.*) · wk (\d+)$/, (m, d, n) => `${enDate(d)} · wk ${n}`], [/^Week (\d+)$/, 'Week $1'], [/^(\d+) – (\d+) (\w+) (\d{4})$/, (m, a, b, mo, y) => `${a} – ${b} ${EN_MON[mo] || mo} ${y}`],
  [/^Je dienst begint om (\d\d:\d\d)$/, 'Your shift starts at $1'], [/^Je dienst is begonnen om (\d\d:\d\d)$/, 'Your shift started at $1'], [/^Mededelingen van (.*)$/, 'Announcements from $1'], [/^Werken bij (.*)$/, 'Working at $1'], [/^sinds (.*)\. Inklokken kan weer zodra je beter bent gemeld\.$/, (m, d) => 'since ' + enDate(d) + '. You can clock in again once you are reported better.'],
  [/^uiterlijk (.*)$/, (m, d) => 'by ' + enDate(d)], [/^Doorgeven uiterlijk (.*)$/, (m, d) => 'Submit by ' + enDate(d)], [/^met ([A-ZÀ-Ý].*)$/, (m, b) => 'with ' + b.replace(/ en /g, ' and ')], [/^Bijgewerkt (.*)$/, (m, d) => 'Updated ' + enDate(d)], [/^✓ (\d+) van (\d+) dagen doorgegeven$/, '✓ $1 of $2 days submitted'],
  [/^Beschikbaar vanaf (.*)$/, (m, d) => 'Available from ' + enDate(d)], [/^Beschikbaar tot (.*)$/, (m, d) => 'Available until ' + enDate(d)], [/^(Maandag|Dinsdag|Woensdag|Donderdag|Vrijdag|Zaterdag|Zondag) beschikbaar$/, (m, d) => enDate(d) + ' available'],
  [/^Opmerking (Maandag|Dinsdag|Woensdag|Donderdag|Vrijdag|Zaterdag|Zondag)$/, (m, d) => 'Note ' + enDate(d)], [/^(\d+) pers · (.*)$/, (m, n, h) => `${n} ${n === '1' ? 'person' : 'people'} · ${tr1(h) ?? h}`],
  [/^Je doorgegeven tijd is overgenomen: (.*)$/, 'Your submitted time was accepted: $1'], [/^Overuren aangevraagd(.*) · wacht op goedkeuring$/, 'Overtime requested$1 · waiting for approval'],
  [/^Doorgegeven: (.*) · wacht op goedkeuring$/, 'Submitted: $1 · waiting for approval'], [/^Je bent (\d+) meter van de werklocatie\. Klokken kan alleen op locatie\.$/, 'You are $1 metres from work. You can only clock on location.'],
  [/^Deze tijden horen niet bij die dienst (.*)\.$/, 'These times do not belong to that shift $1.'],
  [/^\((\d+) dagen\)$/, '($1 days)'], [/^· (.+) \(week loopt nog\)$/, (m, h) => `· ${tr1(h) ?? h} (week still running)`],
  [/^Het rooster van week (\d+) staat klaar$/, 'The schedule for week $1 is ready'], [/^(.+) · (.+)\. Meld je aan!$/, (m, a, b) => `${enDate(a)} · ${tr1(b) ?? b}. Sign up!`],
  [/^Je werkt die dag al (.+)\. Dan werk je die dag (.+)\.$/, (m, a, b) => `You already work ${a} that day. That makes ${(tr1(b) ?? b)} that day.`],
  [/^Totaal (\d+(?:,\d+)?) u dit jaar\. (.*)$/, (m, n) => `Total ${n} h this year. Statutory hours expire half a year after the end of the year; plan them in time.`],
  [/^Vervalt (.+) · 4 × je uren per week$/, (m, d) => `Expires ${enDate(d)} · 4 × your weekly hours`], [/^Vervalt (.+) · naar rato, in dienst sinds (.+)$/, (m, d, x) => `Expires ${enDate(d)} · pro rata, employed since ${enDate(x)}`], [/^Vervalt (.+)$/, (m, d) => 'Expires ' + enDate(d)],
  [/^Veeg over de dagen bovenin voor een andere week, over de diensten voor een andere dag · week totaal (.+)$/, (m, h) => `Swipe the days at the top for another week, the shifts for another day · week total ${tr1(h) ?? h}`],
  [/^Dienst (\S+ \d+ \S+) (.+) bekijken$/, (m, d, t) => `View shift ${enDate(d)} ${t}`], [/^((?:ma|di|wo|do|vr|za|zo) \d{1,2} [a-z]{3}) t\/m ((?:ma|di|wo|do|vr|za|zo) \d{1,2} [a-z]{3})$/, (m, a, b) => `${enDate(a)} – ${enDate(b)}`],
  [/^(\d\d:\d\d–\d\d:\d\d) · (\d+) min pauze$/, '$1 · $2 min break'], [/^(\d\d:\d\d–\d\d:\d\d) · geen pauze$/, '$1 · no break'],
  [/^(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december) (\d{4})$/, (m, a, y) => `${EN_MON[a]} ${y}`], [/^(\d+)–sluit$/, '$1–close'],
  [/^(Je hebt de afspraken nog niet gelezen\.|Er is iets veranderd in de afspraken\.) Lees ze rustig door en tik onderaan op$/, (m, a) => (a.startsWith('Je') ? "You haven't read the agreements yet." : 'Something has changed in the agreements.') + ' Read them carefully and tap at the bottom on'],
];
// sjablonen met invulplekken ({1}, {2}…) uit de hele app, als laatste geprobeerd
const EN_TPL = [["^Er zijn (.+?) diensten van je uit het rooster gehaald\\. Tik om je rooster te bekijken\\.$", "{1} of your shifts have been removed from the schedule. Tap to view your schedule."], ["^Open dienst(?:en|) beschikbaar$", "Open shift(s) available"], ["^(.+?) open dienst(?:en|) in het rooster\\. Meld je aan!$", "{1} open shift(s) in the schedule. Sign up!"], ["^Je rooster voor week (.+?) staat klaar$", "Your schedule for week {1} is ready"], ["^Je hebt (.+?) nieuwe dienst(?:en|)\\. Tik om je rooster te bekijken\\.$", "You have {1} new shift(s). Tap to view your schedule."], ["^(.+?) open dienst(?:en|) in week (.+?)\\. Meld je aan!$", "{1} open shift(s) in week {2}. Sign up!"], ["^(.+?) is weer beter en kan weer werken\\.$", "{1} has recovered and is able to work again."], ["^(.+?) heeft zich ziek gemeld: (.+?)$", "{1} has called in sick: {2}"], ["^(.+?) is aan een collega gegeven\\.$", "{1} has been given to a colleague."], ["^(.+?) biedt (.+?) aan\\. Wil jij hem overnemen\\?$", "{1} is offering {2}. Do you want to take it over?"], ["^(.+?) wil (.+?) ruilen tegen jouw (.+?)$", "{1} wants to swap {2} for your {3}"], ["^(.+?) vraagt of jij (.+?) wilt overnemen$", "{1} is asking if you can take over {2}"], ["^(.+?) kan (.+?) niet overnemen$", "{1} can't take over {2}"], ["^(.+?) neemt (.+?) over\\. Wacht op goedkeuring van de leiding\\.$", "{1} is taking over {2}. Awaiting management approval."], ["^(.+?) staat nu in jouw rooster$", "{1} is now in your schedule"], ["^(.+?) heeft het verzoek ingetrokken\\.$", "{1} has withdrawn the request."], ["^(.+?) geeft werktijden door voor (.+?): (.+?)–(.+?)\\. Bekijk het bij Klokken\\.$", "{1} has submitted working hours for {2}: {3}–{4}. View it under Clocking."], ["^Je stond 4 uur na het einde van je dienst nog ingeklokt en bent uitgeklokt op (.+?) \\(einde dienst\\)\\. Langer gewerkt of klopt de eindtijd niet\\? Geef het door bij Mijn uren via ‘Tijd klopt niet’\\.$", "You were still clocked in 4 hours after your shift ended and have been clocked out at {1} (end of shift). Worked longer, or is the end time wrong? Let us know under My hours via ‘Time is wrong’."], ["^(.+?) was vergeten uit te klokken en is automatisch uitgeklokt op (.+?)\\.$", "{1} forgot to clock out and was automatically clocked out at {2}."], ["^Je dienst eindigde om (.+?)\\. Werk je langer door\\? Prima, klok uit zodra je klaar bent\\.$", "Your shift ended at {1}. Working longer? No problem, clock out when you're done."], ["^(.+?) stond langer dan 16 uur ingeklokt zonder dienst\\.$", "{1} has been clocked in for more than 16 hours without a shift."], ["^(.+?) is nog niet ingeklokt$", "{1} hasn't clocked in yet"], ["^Je dienst begon om (.+?)\\. Vergeet niet in te klokken\\.$", "Your shift started at {1}. Don't forget to clock in."], ["^Geldig tot (.+?)\\. Regel op tijd een herhaling en geef het nieuwe diploma door aan de directie\\.$", "Valid until {1}. Arrange a refresher in good time and send the new certificate to management."], ["^, maar dit e-mailadres staat nog niet in het team van (.+?)\\.$", ", but this email address isn't in the {1} team yet."], ["^Welkom(.+?)! Vul dit één keer in\\. Aanpassen kan later altijd via$", "Welcome{1}! Fill this in once. You can always change it later via"], ["^Er ging iets mis bij het laden: (.+?)$", "Something went wrong while loading: {1}"], ["^(.+?) van (.+?) gerechten gecontroleerd$", "{1} of {2} dishes checked"], ["^\"(.+?)\" van de kaart halen\\?$", "Remove \"{1}\" from the menu?"], ["^Weet je zeker dat \"(.+?)\" géén van de 14 allergenen bevat\\? Het team ziet dan \"geen van de 14 allergenen\"\\.$", "Are you sure \"{1}\" contains none of the 14 allergens? The team will then see \"none of the 14 allergens\"."], ["^\"(.+?)\" verwijderen\\? Medewerkers zien hem dan niet meer\\.$", "Delete \"{1}\"? Staff will no longer see it."], ["^pauze · binnen sinds (.+?)$", "break · in since {1}"], ["^nog niet ingeklokt \\(dienst (.+?)\\)$", "not clocked in yet (shift {1})"], ["^loopt door tot in een gesloten dag \\((.+?)\\)$", "runs into a closed day ({1})"], ["^heeft (.+?) aangevraagd$", "has requested {1}"], ["^heeft \"niet beschikbaar\" doorgegeven(.+?)$", "has marked \"not available\"{1}"], ["^na einde contract \\((.+?)\\)$", "after end of contract ({1})"], ["^· (.+?) aanmelding(?:|en)$", "· {1} sign-up(s)"], ["^Tik op diensten om ze te selecteren(.+?)\\. Met \"Hele week\" in de balk onderin selecteer je alles van deze week\\.$", "Tap shifts to select them{1}. Use \"Whole week\" in the bar at the bottom to select everything this week."], ["^(.+?) dienst\\(en\\) publiceren\\? Het team ziet ze daarna direct in hun rooster\\.$", "Publish {1} shift(s)? The team will see them in their schedule straight away."], ["^Gepubliceerd\\. Mails: (.+?) verstuurd; niet gelukt: (.+?)$", "Published. Emails: {1} sent; failed: {2}"], ["^Zelfde dienst ook op \\(week (.+?)\\)$", "Same shift also on (week {1})"], ["^(.+?): heeft al een dienst (.+?)–(.+?)$", "{1}: already has a shift {2}–{3}"], ["^(.+?): heeft “niet beschikbaar” doorgegeven(.+?)$", "{1}: has marked “not available”{2}"], ["^(.+?): heeft \"niet beschikbaar\" doorgegeven$", "{1}: has marked \"not available\""], ["^Let op, dit is een vrije dag(.+?)\\. (.+?)\\. Toch inplannen\\?$", "Note, this is a day off{1}. {2}. Schedule anyway?"], ["^(.+?) diensten ingepland als concept$", "{1} shifts scheduled as draft"], ["^Nu publiceren\\? Week (.+?) heeft (.+?) dienst(?:en|) die nog niet zichtbaar (?:zijn|is) voor het team\\.(.+?) Plan je nog meer\\? Kies Annuleren en publiceer straks met de knop\\.$", "Publish now? Week {1} has {2} shift(s) the team can't see yet.{3} Planning more? Choose Cancel and publish later with the button."], ["^Gewijzigd rooster gemaild \\((.+?)\\)$", "Updated schedule emailed ({1})"], ["^Gemaild naar (.+?); niet gelukt: (.+?)$", "Emailed to {1}; failed: {2}"], ["^Demo: in de echte app krijgen (.+?) medewerker\\(s\\) nu hun rooster per mail$", "Demo: in the real app {1} employee(s) would now get their schedule by email"], ["^Rooster gemaild naar (.+?) medewerker(?:|s)$", "Schedule emailed to {1} employee(s)"], ["^Iedereen behalve de directie tekent in de app voor de afspraken\\. Na een wijziging tekent iedereen opnieuw\\. Versie (.+?)\\.$", "Everyone except management signs the house rules in the app. After a change, everyone signs again. Version {1}."], ["^Nog niet gelezen en akkoord \\((.+?)\\)$", "Not yet read and agreed ({1})"], ["^Getekend \\((.+?)\\)$", "Signed ({1})"], ["^Huidige bijlage verwijderen \\((.+?)\\)$", "Remove current attachment ({1})"], ["^Gelezen door (.+?) van (.+?)$", "Read by {1} of {2}"], ["^(.+?) Afspraken nog niet getekend$", "{1} agreements not yet signed"], ["^(.+?) open (.+?) \\(gebrek, incident of klacht\\)$", "{1} open {2} (defect, incident or complaint)"], ["^(.+?)× te weinig mensen ingepland voor de bezetting$", "{1}× too few people scheduled for the staffing"], ["^Dagrapport gisteren van (.+?)$", "Yesterday's daily report from {1}"], ["^(.+?) dagrapporten van gisteren$", "{1} daily reports from yesterday"], ["^· (.+?) dienst(?:en|) verwijderd$", "· {1} shift(s) deleted"], ["^· (.+?) open dienst(?:en|) gemaakt$", "· {1} open shift(s) created"], ["^Doorgegeven tijd niet overgenomen(.+?)$", "Submitted time not accepted{1}"], ["^Bij \"(.+?)\" staat na de \\| geen getal$", "For \"{1}\" there is no number after the |"], ["^Locatie ingesteld, straal (.+?) m$", "Location set, radius {1} m"], ["^Rechten voor (.+?) opgeslagen$", "Permissions for {1} saved"], ["^Functie \"(.+?)\" verwijderen uit de lijst\\?$", "Remove role \"{1}\" from the list?"], ["^In deze periode staan (.+?) extra feestdag(?:|en) \\((.+?)\\)\\. Die worden dan gesloten dagen en tellen niet meer mee voor de toeslag\\. Doorgaan\\?$", "There are {1} extra public holiday(s) in this period ({2}). They will become closed days and no longer count towards the premium. Continue?"], ["^Gesloten gezet\\. Let op: er staan nog (.+?) dienst(?:|en) in deze periode$", "Set to closed. Note: there are still {1} shift(s) in this period"], ["^(.+?)Tik om te controleren en goed te keuren$", "{1}Tap to review and approve"], ["^Joyeux anniversaire! Fijne verjaardag, (.+?)\\.$", "Joyeux anniversaire! Happy birthday, {1}."], ["^Je (.+?)e dienst bij (.+?) zit erop\\. Merci!$", "Your {1}th shift at {2} is done. Merci!"], ["^sinds (.+?)\\. Beterschap! Tik op de knop zodra je weer kunt werken\\.$", "since {1}. Get well soon! Tap the button as soon as you can work again."], ["^\\((.+?)&nbsp;dagen\\)$", "({1}&nbsp;days)"], ["^Totaal (.+?) dit jaar\\. Wettelijke uren vervallen een half jaar na het einde van het jaar; plan ze op tijd in\\.$", "Total {1} this year. Statutory hours expire six months after the end of the year; plan them in time."], ["^(.+?) wil dit verlof intrekken\\.$", "{1} wants to withdraw this time off."], ["^Nieuwe medewerkers krijgen een uitnodiging per e-mail van (.+?)\\. Komt die niet aan\\? Open de medewerker en kies$", "New employees get an email invitation from {1}. Not arrived? Open the employee and choose"], ["^Hoi (.+?)! Je rooster bij (.+?) staat online: (.+?)\\\\nKies \"Eerste keer inloggen\" en gebruik dit e-mailadres: (.+?)\\\\nTip: zet de pagina op je beginscherm, dan werkt hij als app\\.$", "Hi {1}! Your schedule at {2} is online: {3}\\nChoose \"First time login\" and use this email address: {4}\\nTip: add the page to your home screen and it works like an app."], ["^Meegenomen uit (.+?) \\(uren\\)$", "Carried over from {1} (hours)"], ["^Verlof (.+?): (.+?) meegenomen uit (.+?) \\+ (.+?) recht − (.+?) opgenomen =$", "Time off {1}: {2} carried over from {3} + {4} entitlement − {5} taken ="], ["^Functie (.+?) geeft: (.+?)\\. Aanpassen bij Instellingen → Functies\\.$", "Role {1} gives: {2}. Change in Settings → Roles."], ["^\\(ingevuld door (.+?)\\): maat blouse$", "(filled in by {1}): blouse size"], ["^· nummer gedeeld met collega's: (?:ja|nee)$", "· number shared with colleagues: yes/no"], ["^(.+?) definitief verwijderen, inclusief alle diensten en aanvragen\\? Tip: zet de medewerker liever op inactief\\.$", "Permanently delete {1}, including all shifts and requests? Tip: better to set the employee to inactive."], ["^Medewerker toegevoegd en uitnodiging verstuurd naar (.+?)$", "Employee added and invitation sent to {1}"], ["^(.+?) heeft geen komende diensten\\.$", "{1} has no upcoming shifts."], ["^(.+?) heeft geen komende diensten$", "{1} has no upcoming shifts"], ["^Komende diensten van (.+?)$", "Upcoming shifts of {1}"], ["^(.+?) heeft geen komende diensten om te ruilen$", "{1} has no upcoming shifts to swap"], ["^Je hebt (.+?) niet aangezet\\. (.+?) opgeslagen als niet beschikbaar\\. Klopt dat\\?$", "You haven't switched on {1}. {2} saved as unavailable. Is that right?"], ["^Opgeslagen en (.+?) dag(?:|en) in de komende 4 weken ingevuld$", "Saved and {1} day(s) filled in for the next 4 weeks"], ["^dienst van (.+?) \\(max\\. (.+?) u(.+?)\\)$", "shift of {1} (max. {2} h{3})"], ["^(.+?)-jarigen mogen niet werken tussen 23:00 en 06:00$", "{1}-year-olds may not work between 23:00 and 06:00"], ["^\\+ (.+?) regels meer in het bestand$", "+ {1} more lines in the file"], ["^Let op: (.+?) klokregistratie\\(s\\) in deze periode zijn nog niet goedgekeurd en tellen niet mee\\.$", "Note: {1} clock record(s) in this period have not been approved yet and are not counted."], ["^Loonkosten = bruto loon \\(incl\\. toeslagen\\) \\+ (.+?)% vakantiegeld \\+ (.+?)% werkgeverslasten \\(indicatie\\)\\. De exacte loonheffing en premies komen uit jullie salarisberekening\\.$", "Labour costs = gross pay (incl. premiums) + {1}% holiday pay + {2}% employer costs (estimate). The exact payroll tax and contributions come from your payroll calculation."], ["^\\. Het is nu (.+?) \\((.+?) min later\\)\\.$", ". It is now {1} ({2} min later)."], ["^— ik ben om (.+?) gestopt met werken$", "— I stopped working at {1}"], ["^Netwerk toegevoegd \\((.+?)\\)$", "Network added ({1})"], ["^Locatie overgenomen \\(nauwkeurigheid ±(.+?) m\\)$", "Location applied (accuracy ±{1} m)"], ["^Uitgeklokt om (.+?), telt tot (.+?) — geen overuren opgegeven\\.$", "Clocked out at {1}, counts until {2} — no overtime reported."], ["^Wie is er aan het werk, en gewerkte uren controleren\\.(.+?)$", "Who is working, and review hours worked.{1}"]].map(([r, e]) => [r, e, r.replace(/\(\.\+\?\)|\(\?:[^)]*\)|\\./g, '').length]).sort((x, y) => y[2] - x[2]).map(([r, e]) => [new RegExp(r.replace(/\(\.\+\?\)\$$/, '(.*?)$')), e]);
// alleen woorden die na de terugval Engels of een naam/eenheid zijn
const EN_OK = new Set('h min to of week total vs schedule shift shifts Mon Tue Wed Thu Fri Sat Sun Monday Tuesday Wednesday Thursday Friday Saturday Sunday Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec January February March April June July August September October November December Floor Kitchen Dishwashing Owner Bar Shiftleader ppl people person'.split(' '));
const enOnly = t => (t.match(/[A-Za-zÀ-ÿ]+/g) || []).every(w => EN_OK.has(w) || EN_OK.has(w.replace(/\.$/, '')));
// aanvullingen (controleronde Engels): menu, klokken, uren, kaarten, foutmeldingen
Object.assign(EN, {
  'Mijn account': 'My account', 'Demo-modus': 'Demo mode', 'Demo-modus.': 'Demo mode.', 'In agenda': 'Add to calendar', 'Personeel': 'Staff', 'shiftleader': 'shift leader', '· leidinggevende': '· manager',
  'Geen dienst gepland': 'No shift scheduled', 'Je dienst is al voorbij': 'Your shift is already over',
  'Nieuw op de kaart': 'New on the menu', 'Bekijk de kaart': 'View the menu',
  'is nieuw of bijgewerkt. Bekijk het voor je volgende dienst, met de allergenen.': 'is new or updated. Take a look before your next shift, including the allergens.',
  'Je eigen uren en die van de directie keurt de directie goed.': "Your own hours and management's hours are approved by management.",
  'Gewerkt (goedgekeurd)': 'Worked (approved)', 'Naar Klokken': 'Go to Clocking',
  'Gelukt. De dienst is van jou zodra de leiding het goedkeurt.': 'Done. The shift is yours once management approves it.',
  'Gelukt. De dienst staat nu in jouw rooster.': 'Done. The shift is now in your schedule.',
  'Diensten in het verleden past de directie aan.': 'Shifts in the past are changed by management.',
  'Je eigen dienst van vandaag past de directie aan.': 'Your own shift for today is changed by management.',
  'Diensten in het verleden en je eigen dienst van vandaag past de directie aan.': 'Shifts in the past and your own shift for today are changed by management.',
  'Deze dienst is al geweest.': 'This shift has already taken place.',
  'Je kunt je niet met terugwerkende kracht ziek melden. Neem contact op met de leiding.': "You can't report sick retroactively. Please contact management.",
  'Je bent al ingeklokt. Ververs de pagina.': 'You are already clocked in. Refresh the page.',
  'Dit bestaat al. Ververs de pagina en probeer het opnieuw.': 'This already exists. Refresh the page and try again.',
  'Bij minder dan 3 mensen zie je geen bedrag (dan zou je iemands loon kunnen afleiden)': "With fewer than 3 people no amount is shown (it would reveal someone's wage)",
  'Medewerkers, contracten en lonen': 'Employees, contracts and wages', 'Gewerkte uren en export voor de salarisadministratie': 'Hours worked and export for payroll',
  '(via het poppetje rechtsboven)': '(via the person icon at the top right)',
  'Alleen voor directie en shiftleaders': 'Only for management and shift leaders', 'Alleen de directie en shiftleaders kunnen omzet invullen.': 'Only management and shift leaders can enter revenue.',
  'Geef het gerecht een naam.': 'Give the dish a name.', 'Geef de nieuwe categorie een naam.': 'Give the new category a name.', 'Geef de kaart een naam.': 'Give the menu a name.',
  'Kies een pdf of een foto.': 'Choose a PDF or a photo.', 'Menu sluiten': 'Close menu', 'Verwachte gasten (optioneel)': 'Expected guests (optional)',
  'Dienst toevoegen': 'Add shift', 'Open dienst toevoegen': 'Add open shift', 'Afdeling': 'Department', 'Aantal gasten vandaag': 'Number of guests today',
  'Vul een aantal gasten in van 0 of meer.': 'Enter a number of guests of 0 or more.', 'Wat moet het team weten?': 'What does the team need to know?', 'Gasten opgeslagen': 'Guests saved',
  'Vinkje weghalen': 'Remove tick', 'Vorige dag': 'Previous day', 'Volgende dag': 'Next day', 'Vorige periode': 'Previous period', 'Volgende periode': 'Next period',
  'Kerntemperatuur': 'Core temperature', 'Kerntemperatuur (°C)': 'Core temperature (°C)', 'Vul bij temperatuur alleen een getal in': 'Enter only a number for the temperature',
  'Vul in wat je gedaan hebt (afgekeurd of te warm).': 'Fill in what you did (rejected or too warm).', 'Vul in wat je gedaan hebt (temperatuur buiten de norm).': 'Fill in what you did (temperature out of range).',
  'Periode verwijderen': 'Delete period', 'Verlof goedgekeurd': 'Time off approved', 'Soort diploma': 'Type of certificate', 'Geldig tot (leeg = verloopt niet)': 'Valid until (empty = does not expire)',
  'Niet overgenomen': 'Not accepted', 'Noodcontact': 'Emergency contact', 'Noodcontact:': 'Emergency contact:', 'telefoonlijst': 'phone list', 'Allergenen:': 'Allergens:',
  'Vakkracht volgens de cao': 'Skilled worker under the collective agreement', 'Nog niet ingevuld': 'Not filled in yet', 'Vakkracht': 'Skilled worker', 'Geen vakkracht': 'Not a skilled worker', 'vakkracht': 'skilled', 'geen vakkracht': 'not skilled', 'Vakkracht (cao)': 'Skilled worker (cao)', 'Vakkracht: 18 jaar of ouder, met vakdiploma of genoeg ervaring in de functie (in ieder geval na 1.976 uur). Dit bepaalt het cao-loon en staat in het contract.': 'Skilled worker: 18 or older, with a trade diploma or enough experience in the job (in any case after 1,976 hours). This sets the collective-agreement wage and is stated in the contract.', 'Onder de 18 kan iemand volgens de cao geen vakkracht zijn.': 'Under 18 nobody can be a skilled worker under the collective agreement.',
  'Factuurnummer': 'Invoice number', 'De app deelt factuurnummers uit op volgorde, zonder dubbele nummers. Is er buiten de app een factuur gemaakt? Zet de teller dan hier vooruit.': 'The app hands out invoice numbers in order, without duplicates. Was an invoice made outside the app? Then move the counter forward here.', 'Volgende factuur krijgt nummer': 'Next invoice gets number', 'Er is in de app nog geen definitieve factuur.': 'There is no final invoice in the app yet.', 'Vul een heel nummer in.': 'Enter a whole number.',
  'Verlofoverzicht': 'Time-off overview', 'Opgenomen': 'Taken', 'Aangevraagd': 'Requested', 'Nog over': 'Left', 'Wanneer': 'When', 'Aangevraagd op': 'Requested on', 'Jaar': 'Year',
  'Recht = verlofuren van dit jaar plus wat is meegenomen uit het vorige jaar. Opgenomen = goedgekeurd verlof. Aangevraagd = aantal aanvragen dat nog op jouw antwoord wacht. Het saldo zelf pas je aan bij Team, in het venster van de medewerker.': 'Entitlement = time-off hours for this year plus what was carried over from last year. Taken = approved time off. Requested = number of requests still waiting for your answer. You change the balance itself under Team, in the employee window.',
  'Snelkeuze': 'Quick pick', 'Begin': 'Start', 'Brand:': 'Fire:', 'Gaslucht': 'Gas smell', 'Gaslucht:': 'Gas smell:', 'Afvinken': 'Tick off', 'Verlofuren': 'Time-off hours', 'Uurloon': 'Hourly wage', 'Loon': 'Wage',
  "Diploma's laden…": 'Loading certificates…', '📍 Werklocatie (gps)': '📍 Work location (GPS)', 'Geklokt': 'Clocked', 'werklocatie': 'work location',
  'bv. Anna': 'e.g. Anna', 'bv. Mark': 'e.g. Mark', 'bv. moeder': 'e.g. mother', 'bv. Kerstavond': 'e.g. Christmas Eve', 'bv. kippendij': 'e.g. chicken thigh', 'bv. Opening bediening': 'e.g. Floor opening',
  'bv. 3 of -18': 'e.g. 3 or -18', 'bv. Dessert': 'e.g. Dessert', 'bv. 24 of Glas € 12 · Fles € 70': 'e.g. 24 or Glass € 12 · Bottle € 70', 'bv. VEGA, NIEUW': 'e.g. VEGA, NEW', 'bv. gluten, ei, melk': 'e.g. gluten, egg, milk',
  'Zoeken, bv. truffel of Bourgogne': 'Search, e.g. truffle or Burgundy', 'bv. Monteur komt dinsdag': 'e.g. Engineer is coming on Tuesday',
  'bv. deur stond open, dichtgedaan; producten gecontroleerd en over naar K2; over 1 uur opnieuw meten': 'e.g. door was open, closed it; products checked and moved to K2; measure again in 1 hour',
  'Bijv. al te veel mensen vrij die week': 'E.g. too many people already off that week', 'Bijv. fijne vakantie!': 'E.g. have a great holiday!', 'Bijv. inwerken nieuwe collega': 'E.g. training a new colleague',
  'Bijv. tarte tatin, Chablis': 'E.g. tarte tatin, Chablis', 'Bijv. Nieuwe najaarskaart vanaf vrijdag': 'E.g. New autumn menu from Friday', 'Bijv. onvoldoende ervaring achter de bar': 'E.g. not enough experience behind the bar',
  'Bijv. je ging om 20:00 weg': 'E.g. you left at 20:00', 'Bijzonderheden, sfeer, gasten, wat ging goed of mis': 'Notable events, atmosphere, guests, what went well or wrong',
  'Complimenten, wie viel op, wat kan beter': 'Compliments, who stood out, what could be better',
  'Al ingepland deze dag': 'Already scheduled that day', "Alleen collega's die dat zelf hebben aangezet staan hier.": 'Only colleagues who switched this on themselves are listed here.',
  "Alleen collega's die dat zelf hebben aangezet staan hier. Jouw nummer staat er nog niet in: zet het aan bij": "Only colleagues who switched this on themselves are listed here. Your number isn't listed yet: switch it on in",
  'Alles is gecontroleerd.': 'Everything has been checked.', 'Deze dienst kost': 'This shift costs', 'Rustig': 'Quiet', 'Normaal': 'Normal', 'Druk': 'Busy', 'Heel druk': 'Very busy',
  'Avondtoeslag %': 'Evening premium %', 'Nachttoeslag %': 'Night premium %', 'Zondagtoeslag %': 'Sunday premium %', 'Feestdagtoeslag %': 'Public holiday premium %',
  'Geen openstaande aanvragen.': 'No open requests.', 'Goedgekeurd, zonder overuren': 'Approved, without overtime', 'Klaar met selecteren': 'Done selecting', 'Met wie werk je': 'Who you work with',
  'Ochtend': 'Morning', 'Middag': 'Afternoon', 'niet gedaan': 'not done', 'niet gemeten': 'not measured', 'Nog geen diensten': 'No shifts yet', 'Nog niet ingevuld': 'Not filled in yet',
  'nog niet gecontroleerd door de keuken': 'not yet checked by the kitchen',
  'nog niet gecontroleerd door de keuken. Staat er bij een gerecht geen allergenen-regel? Vraag het altijd na in de keuken.': 'not yet checked by the kitchen. No allergen line for a dish? Always check with the kitchen.',
  'open dienst': 'open shift', 'wifi': 'Wi-Fi', "Pinda's": 'Peanuts', 'Publiceren': 'Publish', 'Registraties deze dag': 'Records for this day', 'vrije dag': 'day off', 'concept': 'draft', 'per persoon': 'per person',
  'Status: gepubliceerd — wijzigingen zijn direct zichtbaar voor de medewerker.': 'Status: published — changes are visible to the employee straight away.',
  'Status: concept — nog niet zichtbaar voor de medewerker.': 'Status: draft — not yet visible to the employee.',
  'tik om je aan te melden': 'tap to sign up', 'Week gepubliceerd · mails worden verstuurd…': 'Week published · sending emails…',
  'Nieuwjaarsdag': "New Year's Day", '1e Paasdag': 'Easter Sunday', '2e Paasdag': 'Easter Monday', 'Koningsdag': "King's Day", 'Bevrijdingsdag': 'Liberation Day',
  'Hemelvaartsdag': 'Ascension Day', '1e Pinksterdag': 'Whit Sunday', '2e Pinksterdag': 'Whit Monday', '1e Kerstdag': 'Christmas Day', '2e Kerstdag': 'Boxing Day',
  'Kerstavond': 'Christmas Eve', 'Kerstmenu': 'Christmas menu', 'Oudejaarsavond': "New Year's Eve", 'Oudjaarsavond': "New Year's Eve", 'Goede Vrijdag': 'Good Friday',
});
// Nederlandse feestdagnamen midden in een tekst
const EN_HOL = /\b(Nieuwjaarsdag|[12]e Paasdag|Koningsdag|Bevrijdingsdag|Hemelvaartsdag|[12]e Pinksterdag|[12]e Kerstdag|Kerstavond|Oudejaarsavond|Goede Vrijdag)\b/g;
const enNum = s => String(s).replace(/(\d)\.(?=\d{3}\b)/g, '$1\u0001').replace(/(\d),(\d)/g, '$1.$2').replace(/\u0001/g, ',');   // 1.234,5 → 1,234.5
const enS = (n, one, more) => (String(n) === '1' ? one : more);
const EN_POS = ['Bediening', 'Keuken', 'Bar', 'Afwas', 'Shiftleader', 'Eigenaar'];
const isPos = p => EN_POS.includes(p) || (typeof CFG !== 'undefined' && (CFG.posities || []).includes(p));
const enPos = p => EN[p] ?? p;
// regels die eerst een functienaam controleren (anders te ruim)
const EN_FN = [
  k => { const m = k.match(/^(Lunch )?(.+) (ma|di|wo|do|vr|za|zo)$/); return m && isPos(m[2]) ? `${m[1] || ''}${enPos(m[2])} ${EN_DAY[m[3]]}` : null; },
  k => { const m = k.match(/^(.+) verwijderen$/); return m && isPos(m[1]) ? `Delete ${enPos(m[1])}` : null; },
  k => { const m = k.match(/^(.+) · Mijn profiel$/); return m && (isPos(m[1]) || EN[m[1]]) ? `${EN[m[1]] ?? m[1]} · My profile` : null; },
];
EN_RX.push(
  [/^(\d+) aangevraagd$/, '$1 requested'],
  [/^Aangevraagd op (.+)$/, (m, d) => 'Requested on ' + d],
  [/^Recht (\d{4})$/, 'Entitlement $1'], [/^Al het verlof in (\d{4})$/, 'All time off in $1'], [/^Nog geen verlof aangevraagd in (\d{4})\.$/, 'No time off requested in $1 yet.'],
  [/^Hoogste nummer in de app: (\d+)\. Lager dan (\d+) kan niet\.$/, 'Highest number in the app: $1. Lower than $2 is not possible.'], [/^Nummer (\d+) is al gebruikt\. Het volgende nummer is minimaal (\d+)\.$/, 'Number $1 has already been used. The next number is at least $2.'], [/^Volgende factuur krijgt nummer (\d+)$/, 'Next invoice gets number $1'],
  [/^Verlof (.+?): (.+?) meegenomen uit (.+?) \+ (.+?) recht \(naar rato, in dienst sinds (.+?)\) − (.+?) opgenomen =$/, 'Time off $1: $2 carried over from $3 + $4 entitlement (pro rata, employed since $5) − $6 taken ='],
  [/^Tijd voor tijd t\/m (.+?):$/, (m, d) => `Time off in lieu up to ${enDate(d)}:`],
  [/^Verlof (−?\d[\d,.]*\su(?:\s\d+\smin)?|−?\d+\smin)(?: · Tijd voor tijd (.+))?$/, (m, a, b) => `Time off ${tr1(a) ?? a}` + (b ? ` · In lieu ${tr1(b) ?? b.replace(/\su\b/, ' h')}` : '')],
  [/^Tijd voor tijd ([+−]?\d.*)$/, (m, b) => `In lieu ${tr1(b) ?? b.replace(/\su\b/, ' h')}`],
  [/^Verlof (\d{4}):$/, 'Time off $1:'], [/^(−?\d[\d,.]*\su(?:\s\d+\smin)?|−?\d+\smin) over$/, (m, h) => `${tr1(h) ?? h} left`],
  [/^Tijd voor tijd: (.+?) gewerkt − (.+?) contract(?: ([+−]) (.+?) correctie)? = (.+?)\. Verlof en ziekte tellen als gewerkt\.$/, (m, w, c, sg, k, r) => `Time off in lieu: ${tr1(w) ?? w} worked − ${tr1(c) ?? c} contract${sg ? ` ${sg} ${tr1(k) ?? k} correction` : ''} = ${tr1(r) ?? r}. Leave and sickness count as worked.`],
  [/^Verlof: (.+?) meegenomen uit (\d{4}) \+ (.+?) recht \(0,096 uur per gewerkt uur\) − (.+?) opgenomen = (.+)$/, (m, o, y, r, u, x) => `Time off: ${tr1(o) ?? o} carried over from ${y} + ${tr1(r) ?? r} entitlement (0.096 hours per hour worked) − ${tr1(u) ?? u} taken = ${tr1(x) ?? x}`],
  [/^Verlof: (.+?) meegenomen uit (\d{4}) \+ (.+?) recht(?: \(naar rato, in dienst sinds (.+?)\))? − (.+?) opgenomen = (.+)$/, (m, o, y, r, d, u, x) => `Time off: ${tr1(o) ?? o} carried over from ${y} + ${tr1(r) ?? r} entitlement${d ? ` (pro rata, employed since ${enDate(d)})` : ''} − ${tr1(u) ?? u} taken = ${tr1(x) ?? x}`],
  [/^· (\d+) (?:aanvraag|aanvragen) open$/, (m, n) => `· ${n} ${n === '1' ? 'request' : 'requests'} open`],
  [/^· (\d+) (?:dienst wacht|diensten wachten) nog op goedkeuring$/, (m, n) => `· ${n} ${n === '1' ? 'shift is' : 'shifts are'} still awaiting approval`],
  [/^naar rato, in dienst sinds (.+)$/, (m, x) => 'pro rata, employed since ' + enDate(x)],
  [/^Afvinken: (.+)$/, 'Tick off: $1'], [/^Allergenen (.+)$/, 'Allergens $1'], [/^Temperatuur (.+)$/, 'Temperature $1'], [/^Zoeken in (.+)$/, (m, t) => `Search in ${EN[t] ?? t}`],
  [/^(.+): 1 per zoveel gasten$/, (m, p) => `${enPos(p)}: 1 per this many guests`],
  [/^Beschikbaarheid (.+) doorgeven$/, (m, w) => `Submit availability: ${(tr1(w) ?? w).toLowerCase()}`],
  [/^bv\. (-?\d+)$/, 'e.g. $1'],
  [/^en (\d+) andere kaart(?:en)? zijn nieuw of bijgewerkt\. Bekijk het voor je volgende dienst, met de allergenen\.$/, (m, n) => `and ${n} other menu${enS(n, '', 's')} are new or updated. Take a look before your next shift, including the allergens.`],
  [/^Wacht op de directie \((\d+)\)$/, 'Waiting for management ($1)'], [/^Meer exports \((\d+)\)$/, 'More exports ($1)'],
  [/^Nog (\d+) registraties? niet goedgekeurd; die tellen niet mee\.$/, (m, n) => `${n} record${enS(n, '', 's')} not yet approved; ${enS(n, "it doesn't", "they don't")} count.`],
  [/^De (\d+) min overuren vallen weg door de afronding \((\d+) min\)\.$/, 'The $1 min of overtime is dropped by the rounding ($2 min).'],
  [/^Wil je de dienst van (.+), (\d\d:\d\d – \d\d:\d\d) overnemen\?$/, (m, d, t) => `Do you want to take over the shift on ${enDate(d)}, ${t}?`],
  [/^Wil je deze dienst overnemen\?$/, 'Do you want to take over this shift?'],
  [/^Je bent ([\d.,]+) (km|meter) van de zaak\.(?: Klok je toch (in|uit)\? Schrijf erbij waarom; de directie controleert dit\.)?$/, (m, n, u, io) => `You are ${enNum(n)} ${u === 'km' ? 'km' : 'metres'} from the restaurant.${io ? ` Clock ${io === 'in' ? 'in' : 'out'} anyway? Add the reason; management will check it.` : ''}`],
  [/^Vul een tijd na (\d\d:\d\d) in, of kies Nee\.$/, 'Enter a time after $1, or choose No.'],
  [/^Uitgeklokt, maar je eindtijd is niet doorgegeven: (.*?) ?Geef hem door bij Mijn uren\.$/, (m, e) => `Clocked out, but your end time was not submitted: ${e ? (tr1(e) ?? e) + ' ' : ''}Submit it under My hours.`],
  [/^(“?)Gestopt om (\d\d:\d\d) \(doorgegeven bij uitklokken\)(”?)$/, '$1Stopped at $2 (submitted when clocking out)$3'],
  [/^(\d+) geselecteerd$/, '$1 selected'], [/^(\d+) aanmelding(?:en)?$/, (m, n) => `${n} sign-up${enS(n, '', 's')}`],
  [/^(\d+) (?:week|weken) gepubliceerd(?: · (\d+) mails? verstuurd)?$/, (m, w, n) => `${w} week${enS(w, '', 's')} published${n ? ` · ${n} email${enS(n, '', 's')} sent` : ''}`],
  [/^(\d+ min|geen) \(automatisch\)$/, (m, a) => `${a === 'geen' ? 'none' : a} (automatic)`],
  [/^(\d+) goedgekeurd(?:, (\d+) lukte niet)?$/, (m, a, b) => `${a} approved${b ? `, ${b} failed` : ''}`],
  [/^Je werkt die dag al (\d\d:\d\d–\d\d:\d\d(?:, \d\d:\d\d–\d\d:\d\d)*)\.$/, 'You already work $1 that day.'],
  [/^(\d+) min pauze$/, '$1 min break'], [/^voor (\d+) personen$/, 'for $1 people'],
  [/^(\d.*?) die week(?: \/ (.+))?$/, (m, a, b) => `${tr1(a) ?? a} that week${b ? ' / ' + (tr1(b) ?? b) : ''}`],
  [/^Dagrapport · (.+)$/, (m, d) => 'Daily report · ' + enDate(d)], [/^Dagrapport van (.+)$/, 'Daily report from $1'],
  [/^Toegewezen aan (.+)$/, 'Assigned to $1'], [/^Periode (\d+) · (\d{4})$/, 'Period $1 · $2'], [/^Overnemen van (.+)$/, 'Take over from $1'],
  [/^Afspraken van (.+)$/, "$1's agreements"], [/^Openstaand \((\d+)\)$/, 'Open ($1)'], [/^Op de kaart: (.+)$/, 'On the menu: $1'],
  [/^Publiceer (\d+) dienst(?:en)?$/, (m, n) => `Publish ${n} shift${enS(n, '', 's')}`],
  [/^(?:(\d+) )?kloktijd(?:en)? goed te keuren(?: \((\d+) met afwijking of overuren\))?$/, (m, n, d) => `${n ? n + ' ' : ''}clock time${n === '1' ? '' : 's'} to approve${d ? ` (${d} with deviations or overtime)` : ''}`],
  [/^bij (\d+) van de (\d+) gerechten nog niet gecontroleerd(\. Staat er bij een gerecht geen allergenen-regel\? Vraag het altijd na in de keuken\.)?$/, (m, a, b, c) => `not yet checked for ${a} of the ${b} dishes${c ? '. No allergen line for a dish? Always check with the kitchen.' : ''}`],
  [/^vanaf ((?:(?:ma|di|wo|do|vr|za|zo) )?\d{1,2} [a-z]{3,9})$/, (m, d) => 'from ' + enDate(d)],
  [/^vul je omzet in, dan zie je het % \(doel (.+)\)$/, 'enter your revenue to see the % (target $1)'],
  [/^(.+) \(aangevraagd\)$/, (m, a) => `${tr1(a) ?? a} (requested)`],
  [/^Voorstel: (.+)\. Saldo nu ([\d.,−-]+) uur → na goedkeuren$/, (m, a, h) => `Suggestion: ${tr1(a) ?? a}. Balance now ${h} hours → after approval`],
  [/^(\d+) × contract = (.+)$/, '$1 × contract = $2'],
);
// laatste vangnet voor samengestelde regels met " · ": elk stuk apart (namen en eigen tekst blijven zoals ze zijn)
const enParts = k => {
  if (!k.includes(' · ')) return null;
  const ps = k.split(' · '), out = ps.map(p => tr1(p) ?? p);
  return out.some((x, i) => x !== ps[i]) ? out.join(' · ') : null;
};
// na het vertalen: losse Nederlandse datums, feestdagen en "u" (uur) in de Engelse tekst
const enFix = v => (typeof v !== 'string' ? v : v.replace(DATE_IN_RX, d => enDate(d)).replace(EN_HOL, h => EN[h] || h).replace(/(\d)([ \u00a0])u\b/g, '$1$2h'));
function tr1(t) {
  const v = tr0(t); if (v != null) return enFix(v);
  const k = t.replace(/\s+/g, ' ').trim(); const w = k && k.length <= 400 ? enParts(k) : null; return w == null ? null : enFix(w);
}
function tr0(t) {
  const k = t.replace(/\s+/g, ' ').trim(); if (!k || k.length > 400) return null;
  if (Object.prototype.hasOwnProperty.call(EN, k)) return EN[k];
  for (const f of EN_FN) { const v = f(k); if (v != null) return v; }
  if (DATE_RX.test(k)) return enDate(k);
  for (const [r, s] of EN_RX) if (r.test(k)) return k.replace(r, s);
  for (const [r, e] of EN_TPL) { const m = k.match(r); if (m) return e.replace(/\{(\d)\}/g, (x, i) => { const v = m[+i]; if (v == null) return ''; const w = tr1(v); return w == null ? v : v.match(/^\s*/)[0] + w + v.match(/\s*$/)[0]; }); }
  // Nederlandse datum midden in een tekst ("za 12 dec · 17:30–22:00"): datum vertalen en de rest opnieuw proberen
  if (/^(ma|di|wo|do|vr|za|zo)$/i.test(k)) return EN_DAY[k.toLowerCase()];
  // losse Nederlandse stukjes in een samengestelde tekst: datum, "u" voor uren, functienamen
  const k2 = k.replace(DATE_IN_RX, d => enDate(d)).replace(/(\d)[\s ]u\b/g, '$1 h').replace(/\b(Bediening|Keuken|Afwas|Eigenaar)\b/g, w => EN[w] || w).replace(/ t\/m (?=\S)/g, ' to ')
    .replace(/\bweek totaal\b/g, 'week total').replace(/\bt\.o\.v\. planning\b/g, 'vs. schedule');
  if (k2 !== k) { const w = tr1(k2); if (w != null) return w; if (enOnly(k2)) return k2; }
  const em = k.match(/^(\p{Extended_Pictographic}\uFE0F?) (.+)$/u); if (em) { const w = tr1(em[2]); if (w != null) return em[1] + ' ' + w; }
  return null;
}
// alleen schrijven als er echt iets verandert (anders blijft de MutationObserver zichzelf aanroepen)
function trText(x) {
  const p = x.parentElement; if (p?.closest('[data-noi18n], script, style, textarea')) return;
  const o = x.nodeValue, v = tr1(o); if (v == null) return; const n = o.replace(/\S[\s\S]*\S|\S/, () => v); if (n === o) return;
  if (p?.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.textContent.replace(/\s+/g, ' ').trim());   // anders wordt de Engelse tekst opgeslagen
  x.nodeValue = n;
}
function trAttr(e, a) { const o = e.getAttribute?.(a); if (!o) return; const v = tr1(o); if (v != null && v !== o) e.setAttribute(a, v); }
function trTree(root) {
  if (!root) return;
  if (root.nodeType === 3) { trText(root); return; }
  if (root.nodeType !== 1 || root.closest?.('[data-noi18n], script, style, textarea')) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
  nodes.forEach(trText);
  // Afspraken en Privacy: de Engelse versie openen
  [root, ...root.querySelectorAll('a[href],iframe[src]')].forEach(e => { const at = e.tagName === 'IFRAME' ? 'src' : 'href', v = e.getAttribute?.(at); if (v && /^(afspraken|privacy)\.html/.test(v)) e.setAttribute(at, v.replace(/^(afspraken|privacy)\.html/, '$1-en.html')); });
  [root, ...root.querySelectorAll('[placeholder],[aria-label],[title]')].forEach(e => ['placeholder', 'aria-label', 'title'].forEach(a => trAttr(e, a)));
}
function startI18n() {
  if (LANG !== 'en') return;
  document.documentElement.lang = 'en';
  trTree(document.body);
  new MutationObserver(ms => ms.forEach(m => {
    if (m.type === 'characterData') trText(m.target);
    else if (m.type === 'attributes') trAttr(m.target, m.attributeName);
    else m.addedNodes.forEach(trTree);
  })).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title'] });
}

/* ================= Boot ================= */
async function boot() {
  document.title = CFG.appName;
  startI18n();
  try {
    store = DEMO ? demoStore() : await supabaseStore();
    { const em0 = store.employees.bind(store);
      store.employees = async (...a) => { const l = await em0(...a); INACTIVE = new Set(l.filter(e => e.active === false).map(e => e.id)); return l; }; }
    { const av0 = store.availability.bind(store);
      store.availability = async (from, to) => { const rows = await av0(from, to); if (!canPlan()) return rows;
        const flex = new Set((await store.employees()).filter(isFlex).map(e => e.id)); return rows.filter(r => flex.has(r.employee_id)); }; }
  } catch (e) {
    app.innerHTML = `<div class="auth"><div class="auth-card"><h1>Kan niet verbinden</h1><p>${esc(errMsg(e))}</p><button class="btn" onclick="location.reload()">Opnieuw proberen</button></div></div>`;
    return;
  }
  if (!store.demo) {
    let recovery = /type=recovery/.test(START_HASH);
    const invited = /type=invite/.test(START_HASH);
    store.sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY' && !recovery) { recovery = true; renderNewPassword(); } });
    if (/error_description=/.test(START_HASH)) {
      const msg = decodeURIComponent((START_HASH.match(/error_description=([^&]*)/) || [])[1] || '').replace(/\+/g, ' ');
      history.replaceState(null, '', location.pathname);
      return renderAuth('login', `<div class="msg err">De link uit de e-mail werkt niet (meer)${msg ? ': ' + esc(msg) : ''}. Vraag de directie om een nieuwe uitnodiging, of kies "Wachtwoord vergeten?".</div>`);
    }
    if (recovery || invited) { await store.sb.auth.getSession(); return renderNewPassword(invited ? 'invite' : 'recovery'); }
  }
  try { handleSession(await store.init()); } catch (e) { console.error(e); renderAuth('login', `<div class="msg err">${esc(errMsg(e))}</div>`); }
}

window.addEventListener('hashchange', () => { if (store && !S.me && store.demo) renderAuth(); });
// iOS (vooral als web-app op het beginscherm) rekent na herladen soms met een te korte schermhoogte:
// dan hangt de menubalk halverwege en scrolt een schermvullend venster niet. Corrigeer met de echte zichtbare hoogte.
(() => {
  const vv = window.visualViewport; if (!vv) return;
  const fix = () => {
    const r = document.documentElement.style;
    r.setProperty('--app-h', Math.round(vv.height) + 'px');
    // de menubalk staat altijd vast onderaan (bottom: 0); hier niets meer verschuiven
  };
  // tijdens typen de menubalk verbergen (zoals in de meeste apps); daarna staat hij weer onderaan
  // Menubalk alleen verbergen als het toetsenbord echt open is: een tekstvak heeft focus (en staat nog op het scherm)
  // én het zichtbare deel van het scherm is flink kleiner geworden. Zo kan hij nooit 'kwijt' blijven.
  const isTyping = () => {
    const a = document.activeElement;
    const field = !!a && a.isConnected && a.offsetParent !== null && (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(a.type)));
    return field && window.innerHeight - vv.height > 120;
  };
  const typingClass = () => { document.documentElement.classList.toggle('typing', isTyping()); };
  const later = () => setTimeout(typingClass, 80);
  document.addEventListener('focusin', later);
  document.addEventListener('focusout', later);
  ['click', 'touchend', 'scroll', 'pageshow', 'hashchange'].forEach(t => window.addEventListener(t, later, { passive: true }));
  vv.addEventListener('resize', typingClass);
  // vangnet: elke seconde controleren (kost niets) — als het toetsenbord dicht is, komt de balk altijd terug
  setInterval(() => { if (document.documentElement.classList.contains('typing')) typingClass(); }, 1000);
  vv.addEventListener('resize', fix); vv.addEventListener('scroll', fix);
  window.addEventListener('orientationchange', () => setTimeout(fix, 300));
  window.addEventListener('pageshow', () => { fix(); setTimeout(fix, 400); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { fix(); setTimeout(fix, 400); } });
  fix(); setTimeout(fix, 400); setTimeout(fix, 1500);
})();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* ignore */ }
  // tik op een pushmelding: het juiste scherm openen
  try { navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.type === 'open' && S.me && ev.data.view) openView(ev.data.view); }); } catch (e) { /* ignore */ }
}
// Nieuwe versie op de server? Dan ververst de app zichzelf, zonder afsluiten.
// Kijkt bij terugkomen in de app en elke 5 minuten; nooit midden in het invullen van een venster of veld.
(() => {
  const mine = (document.querySelector('script[src*="app.js"]')?.getAttribute('src') || '').match(/v=(\d+)/)?.[1];
  if (!mine || (location.protocol !== 'https:' && location.hostname !== 'localhost')) return;
  let busy = false, pending = false;
  const quiet = () => !document.querySelector('dialog[open]') && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  const reload = () => { if (quiet()) { try { sessionStorage.setItem('rooster-updated', '1'); } catch (e) { /* geen opslag */ } location.reload(); } else pending = true; };
  const check = async () => {
    if (busy || !navigator.onLine) return; busy = true;
    try {
      const html = await (await fetch('./?check=' + Date.now(), { cache: 'no-store' })).text();
      const live = html.match(/app\.js\?v=(\d+)/)?.[1];
      let last = null; try { last = JSON.parse(localStorage.getItem('rooster-reload-to') || 'null'); } catch (e) { /* geen opslag */ }
      const tried = last && last.v === live && Date.now() - last.at < 30 * 60000;   // al geprobeerd: niet blijven herladen
      if (live && live !== mine && !tried) {
        try { localStorage.setItem('rooster-reload-to', JSON.stringify({ v: live, at: Date.now() })); } catch (e) { /* geen opslag */ }
        try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch (e) { /* geen service worker */ }
        reload();
      }
    } catch (e) { /* geen verbinding: later opnieuw */ }
    busy = false;
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(() => { if (pending) reload(); else if (document.visibilityState === 'visible') check(); }, 5 * 60000);
  document.addEventListener('focusout', () => { if (pending) setTimeout(reload, 4000); });
  try { if (sessionStorage.getItem('rooster-updated')) { sessionStorage.removeItem('rooster-updated'); setTimeout(() => toast('De app is bijgewerkt naar de nieuwste versie'), 1500); } } catch (e) { /* geen opslag */ }
})();
// Alleen in de demo: haakje voor de automatische tests
if (DEMO) window.__rooster = { S, CFG, get store() { return store; }, agendaDialog, kpiOf, fillPlan, go, offPrint, offTotals, tvtBalance, leaveBalance };
boot();
})();
