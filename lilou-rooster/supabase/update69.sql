-- =====================================================================
--  Update 69: DOCUMENTEN voor de directie (functieprofielen, takenlijsten, taakverdeling).
--  Alleen de directie kan ze lezen en aanpassen; medewerkers en shiftleaders zien niets.
-- =====================================================================
create table if not exists public.mgmt_documents (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  category   text not null check (length(category) between 1 and 40),
  title      text not null check (length(title) between 1 and 80),
  sort       int  not null default 0,
  body       text not null check (length(body) < 60000),   -- eenvoudige opmaak (markdown)
  updated_at timestamptz not null default now()
);
alter table public.mgmt_documents enable row level security;
drop policy if exists md_all on public.mgmt_documents;
create policy md_all on public.mgmt_documents for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
revoke all on public.mgmt_documents from public, anon;
grant select, insert, update, delete on public.mgmt_documents to authenticated;

insert into public.mgmt_documents (slug, category, title, sort, body) values ('bedrijfsleider', 'Functieprofielen', 'Bedrijfsleider', 0, $doc$De bedrijfsleider is eindverantwoordelijk voor de dagelijkse bedrijfsvoering van Lilou: gastbeleving, team, planning en cijfers. Hij of zij vertaalt de visie van de eigenaar naar een restaurant dat elke dag gastvrij, winstgevend en goed georganiseerd draait.

## Plaats in de organisatie

- Rapporteert aan: de eigenaar/chef
- Werkt nauw samen met: het keukenteam en de gastvrouw (tevens marketing)
- Geeft leiding aan: assistent-bedrijfsleider, teamleiders en de bediening

## Kerntaken

**Gastbeleving en kwaliteit**

- Bewaakt de standaard van service, sfeer en presentatie bij lunch, diner en private dining.
- Is regelmatig zelf op de vloer, vooral bij drukke diensten en bijzondere gasten.
- Handelt klachten af en zet feedback en reviews om in verbeteringen.

**Leidinggeven en team**

- Werft, selecteert en werkt nieuwe medewerkers in.
- Voert functionerings- en beoordelingsgesprekken en coacht teamleiders.
- Zorgt voor duidelijke werkafspraken, instructies en een prettige teamcultuur.
- Bewaakt verzuim en lost personeelsproblemen tijdig op.

**Planning en organisatie**

- Maakt het rooster passend bij de verwachte drukte en het personeelsbudget.
- Bewaakt reserveringen, groepen en private dining (max. 13 personen) in Zenchef.
- Stemt dagelijks af met de keuken over menu, mise-en-place en bijzonderheden.
- Organiseert evenementen en speciale avonden samen met de gastvrouw.

**E-mail en communicatie**

- Behandelt e-mails met meer gewicht: klachten, offertes voor evenementen en sollicitaties.
- Bewaakt dat elke mail aan info@lilou-ede.nl binnen 24 uur een antwoord krijgt.
- Stuurt leveranciersmails door naar de eigenaar en pers-, samenwerkings- en marketingmails naar de gastvrouw.

**Financiën en inkoop**

- Stuurt op omzet, personeelskosten, inkoopkosten en marge.
- Bespreekt de cijfers periodiek met eigenaar en teamleiders.
- Beheert dranken- en wijninkoop en voorraad binnen de afspraken.
- Zorgt voor correcte kassa-afsluiting, fooienverdeling en aanlevering aan de boekhouding.

**Wet- en regelgeving**

- Zorgt dat Lilou voldoet aan de Hygiënecode voor de horeca (HACCP), de Alcoholwet, arbo en brandveiligheid.
- Wordt als leidinggevende bijgeschreven op het aanhangsel van de alcoholvergunning (melding bij de burgemeester van Ede).

## Verantwoordelijkheden en bevoegdheden

- Eindverantwoordelijk voor de bedrijfsvoering tijdens en buiten openingstijden, behalve de keuken.
- Bevoegd om binnen budget personeel aan te nemen (vast contract na akkoord van de eigenaar), roosters vast te stellen en inkopen te doen.
- Beslissingen boven een af te spreken bedrag, investeringen en ontslag in overleg met de eigenaar.

## Resultaatgebieden

| Gebied | Waarop wordt gestuurd |
| --- | --- |
| Omzet | Omzet per dienst en per gast t.o.v. begroting |
| Personeelskosten | Percentage van de omzet binnen begroting |
| Inkoop | Inkoopkosten dranken binnen afgesproken percentage |
| Gasttevredenheid | Reviews, klachten en terugkerende gasten |
| Team | Verloop, verzuim en ingevulde roosters |
| Naleving | Geen tekortkomingen bij controles (NVWA, gemeente) |

## Functie-eisen

- Minimaal mbo 4 (bijv. Manager/ondernemer horeca) of hbo Hotelschool, of aantoonbaar gelijkwaardig niveau.
- Minimaal 3 jaar leidinggevende ervaring in een kwalitatief hoogwaardig restaurant.
- Minimaal 21 jaar, Verklaring kennis en inzicht sociale hygiëne en inschrijving in het Register sociale hygiëne, en voldoet aan de eisen van zedelijk gedrag uit het Alcoholbesluit (wettelijke eisen voor leidinggevenden onder de Alcoholwet).
- Goede wijn- en drankkennis; vakdiploma zoals SVH Wijnspecialist is een pre.
- Ervaring met roosteren, kassasystemen en reserveringssystemen (Zenchef is een pre).
- Begrip van cijfers: omzet, marges, personeelskosten.
- Uitstekend Nederlands en goed Engels.
- Flexibel inzetbaar, ook avonden en weekenden.

## Competenties

- Gastvrij en representatief: voelt aan wat een gast nodig heeft.
- Natuurlijk leider: duidelijk, rechtvaardig en motiverend.
- Ondernemend en resultaatgericht.
- Stressbestendig; houdt overzicht bij drukte.
- Organisatorisch sterk en zorgvuldig.
- Communicatief: schakelt goed tussen gast, team, keuken en eigenaar.

## Nog in te vullen

- [ ] Contracturen
- [ ] Functiegroep en salaris volgens de Horeca-cao (huidige cao loopt tot en met 31 december 2026)
- [ ] Bonus- of winstdelingsregeling
- [ ] Grensbedrag voor inkoop en uitgaven zonder akkoord van de eigenaar
- [ ] Startdatum en proeftijd

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne voor leidinggevenden](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao 2025–2026](https://khn.nl/kennis/cao)
- [KHN: Hygiënecode voor de horeca](https://khn.nl/kennis/hygienecode)$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('assistent-bedrijfsleider', 'Functieprofielen', 'Assistent-bedrijfsleider', 1, $doc$De assistent-bedrijfsleider leidt de diensten op de vloer en zorgt dat elke gast dezelfde Lilou-ervaring krijgt. Hij of zij ondersteunt de bedrijfsleider in planning en organisatie en neemt de leiding over bij diens afwezigheid.

## Plaats in de organisatie

- Rapporteert aan: de bedrijfsleider
- Werkt nauw samen met: keukenteam, teamleiders en de gastvrouw (tevens marketing)
- Geeft leiding aan: bediening en teamleiders tijdens de dienst

## Kerntaken

**Dienstleiding en gastbeleving**

- Leidt lunch- en dinerdiensten als verantwoordelijke op de vloer.
- Houdt de briefing voor de dienst: reserveringen, allergieën, menu en bijzonderheden.
- Werkt zelf actief mee in de bediening en verzorgt wijnadvies aan tafel.
- Lost klachten direct en gastvrij op en meldt bijzonderheden aan de bedrijfsleider.

**Team en instructie**

- Werkt nieuwe medewerkers in op de vloer en bewaakt werkafspraken.
- Coacht medewerkers tijdens de dienst op service, presentatie en drankkennis.
- Signaleert knelpunten in het team en bespreekt deze met de bedrijfsleider.

**Organisatie en administratie**

- Ondersteunt bij het maken van roosters en vangt ziekmeldingen tijdens de dienst op.
- Beheert reserveringen en groepsaanvragen in Zenchef.
- Doet de kassa-afsluiting en dagrapportage.
- Doet voorraadtellingen en vaste bestellingen en controleert leveringen.
- Bewaakt HACCP-registraties, schoonmaakroosters en openings- en sluitprocedures.

**E-mail**

- Beantwoordt dagelijks de gewone mails aan info@lilou-ede.nl: reserveringen, groepsaanvragen, private dining, allergieën en cadeaubonnen.
- Zet klachten, maatwerkoffertes voor evenementen en sollicitatiemails door naar de bedrijfsleider, leveranciersmails naar de eigenaar, en pers-, samenwerkings- en marketingmails naar de gastvrouw.

**Vervanging**

- Neemt bij afwezigheid van de bedrijfsleider de dagelijkse leiding over; aanname, ontslag en grotere inkopen gaan dan in overleg met de eigenaar.

## Verantwoordelijkheden en bevoegdheden

- Verantwoordelijk voor het verloop van de dienst, inclusief opening en sluiting.
- Bevoegd om tijdens de dienst werk te verdelen, pauzes te regelen en kleine compensaties aan gasten te geven binnen afgesproken grenzen.
- Stelt geen roosters vast en neemt geen personeel aan; inkoop boven het afgesproken grensbedrag alleen na akkoord van de bedrijfsleider.

## Resultaatgebieden

| Gebied | Waarop wordt gestuurd |
| --- | --- |
| Dienstverloop | Diensten verlopen volgens planning en standaard |
| Gasttevredenheid | Reviews en afgehandelde klachten |
| Verkoop | Gemiddelde besteding per gast (o.a. wijn en desserts) |
| Administratie | Kassa sluitend, dagrapportage op tijd |
| Naleving | HACCP-registraties volledig en actueel |

## Functie-eisen

- Minimaal mbo 3–4 in de horeca (bijv. Zelfstandig werkend gastheer/-vrouw of Manager/ondernemer horeca) of gelijkwaardig.
- Minimaal 2 jaar ervaring in de bediening van een kwalitatief hoogwaardig restaurant, waarvan bij voorkeur 1 jaar als (meewerkend) leidinggevende.
- Minimaal 21 jaar, Verklaring kennis en inzicht sociale hygiëne en inschrijving in het Register sociale hygiëne, en voldoet aan de eisen van zedelijk gedrag uit het Alcoholbesluit (wettelijke eisen voor leidinggevenden onder de Alcoholwet). Is bijgeschreven op de alcoholvergunning voordat hij of zij zelfstandig diensten leidt.
- Goede wijnkennis of de ambitie die snel op te bouwen.
- Ervaring met kassa- en reserveringssystemen.
- Goed Nederlands en Engels.
- Beschikbaar in avonden en weekenden.

## Competenties

- Gastvrij en oplettend: ziet wat er aan tafel gebeurt.
- Meewerkend leider: geeft het goede voorbeeld op de vloer.
- Stressbestendig en oplossingsgericht.
- Nauwkeurig in administratie en afspraken.
- Leergierig, met de ambitie door te groeien naar bedrijfsleider.

## Nog in te vullen

- [ ] Contracturen
- [ ] Functiegroep en salaris volgens de Horeca-cao (huidige cao loopt tot en met 31 december 2026)
- [ ] Grensbedrag voor inkoop zonder akkoord van de bedrijfsleider
- [ ] Startdatum en proeftijd

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne voor leidinggevenden](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [SBB: kwalificatiedossier Gastheer/-vrouw](https://s-bb.nl/media/spdghzld/gastheer-vrouw-25168-1516-nl-juli2015.pdf)$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('taakverdeling', 'Overzichten', 'Taakverdeling leiding', 2, $doc$De bedrijfsleider stuurt op het geheel en de cijfers; de assistent-bedrijfsleider draagt de diensten. Keuken, leveranciers en marketing blijven bij de eigenaar en de gastvrouw.

| Onderwerp | Eigenaar/chef | Gastvrouw (marketing) | Bedrijfsleider | Assistent-bedrijfsleider |
| --- | --- | --- | --- | --- |
| Visie, investeringen, begroting | Beslist | Denkt mee | Adviseert | – |
| Keuken en menu | Verantwoordelijk | – | Stemt af | Briefing aan team |
| Marketing, website, social media | – | Verantwoordelijk | Levert input | Levert input |
| E-mail (info@lilou-ede.nl) | Leveranciers | Pers, samenwerking, marketing | Klachten, offertes, sollicitaties; bewaakt reactietijd | Reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen |
| Personeel aannemen en beoordelen | Akkoord bij vast contract | – | Verantwoordelijk | Adviseert |
| Roosters | – | – | Stelt vast | Ondersteunt |
| Leiding tijdens de dienst | – | Ontvangst en gastcontact | Bij drukke diensten | Verantwoordelijk |
| Cijferbesprekingen | Ontvangt | Neemt deel | Leidt | Neemt deel |
| Inkoop dranken en voorraad | Akkoord boven grens | – | Verantwoordelijk | Telt en bestelt |
| Kassa, dagafsluiting en fooienverdeling | – | – | Controleert | Voert uit |
| Evenementen en private dining | Menu | Promotie | Organisatie | Uitvoering |

## Nog te beslissen

- [ ] Of teamleiders zelfstandig diensten leiden; zo ja, dan moeten ook zij op de alcoholvergunning worden bijgeschreven
- [ ] BHV-diploma als eis of als pre
- [ ] Opleidings- en doorgroeimogelijkheden (bijv. wijnopleiding, leidinggeven)
- [ ] Werktijden en datum van vaststelling van de profielen$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('afspraken', 'Overzichten', 'Afspraken en open punten', 3, $doc$Voor restaurant Lilou zijn twee functieprofielen voor leidinggevenden gemaakt, een taakverdeling en zeven korte takenlijsten. Een onafhankelijke controle is erop gedaan; de wettelijke punten zijn getoetst aan officiële bronnen. Hieronder staan de afspraken en wat nog open staat.

## Context

- Lilou is een restaurant in Het Pomphuis, Klinkenbergerweg 41, Ede; open sinds 29 november 2026.
- Zo’n 15 medewerkers, onder wie teamleiders; lunch, diner en private dining (max. 13 personen).
- De eigenaar is tevens chef. De gastvrouw doet ook marketing, website en social media.
- Reserveringen lopen via Zenchef; algemene mail via info@lilou-ede.nl.

## Afspraken over vorm en inhoud

- Geen persoonsnamen in de documenten; alleen functies (eigenaar/chef, gastvrouw, bedrijfsleider).
- Geen wervings- of vacaturetaal (“Lilou zoekt”); profielen zijn neutraal beschrijvend.
- Elke functie staat in een eigen document.
- Er komt geen apart profiel voor de teamleider.
- Leidinggevende profielen hebben vaste onderdelen: doel, plaats in de organisatie, kerntaken, bevoegdheden, resultaatgebieden, functie-eisen, competenties. Takenlijsten zijn kort: doel, rapporteert aan, taken, eisen.

## Afspraken over taken

- Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.
- De assistent-bedrijfsleider beantwoordt de dagelijkse mail: reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen.
- De bedrijfsleider behandelt klachten, offertes voor evenementen en sollicitaties, en bewaakt dat elke mail binnen 24 uur antwoord krijgt.
- Pers-, samenwerkings- en marketingmail gaat naar de gastvrouw.
- Vaste contracten alleen na akkoord van de eigenaar.

## Wettelijke punten (gecontroleerd)

- Leidinggevenden moeten onder de Alcoholwet minimaal 21 jaar zijn, een Verklaring kennis en inzicht sociale hygiëne hebben, in het Register sociale hygiëne staan en voldoen aan de eisen van zedelijk gedrag uit het Alcoholbesluit.
- Wie zelfstandig diensten leidt, moet op het aanhangsel van de alcoholvergunning staan (melding bij de burgemeester van Ede).
- Voedselveiligheid: werken volgens de Hygiënecode voor de horeca (HACCP).
- De Horeca-cao loopt tot en met 31 december 2026; functies worden ingedeeld via het Handboek Referentiefuncties Horeca van KHN.

## Nog open

- [ ] Doet de bedrijfsleider nog zelf bestellingen bij leveranciers, of loopt alle leverancierscontact via de eigenaar?
- [ ] Leiden teamleiders zelfstandig diensten? Zo ja: bijschrijven op de alcoholvergunning.
- [ ] Functiegroep en salaris per functie volgens de Horeca-cao (afspraken voor 2027 controleren).
- [ ] Contracturen, werktijden, startdatum en proeftijd.
- [ ] Grensbedragen voor inkoop: bedrijfsleider zonder akkoord eigenaar, assistent zonder akkoord bedrijfsleider.
- [ ] Bonus- of winstdelingsregeling voor de bedrijfsleider.
- [ ] BHV-diploma als eis of pre; opleidings- en doorgroeimogelijkheden.
- [ ] Namen van mbo-diploma’s bij de keukenfuncties nog controleren (niet getoetst).

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao](https://khn.nl/kennis/cao)
- [KHN: Handboek Referentiefuncties Horeca](https://khn.nl/kennis/register-referentiefuncties-horeca)
- [KHN: Hygiënecode](https://khn.nl/kennis/hygienecode)$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('gastheer', 'Takenlijsten', 'Zelfstandig werkend gastheer/-vrouw', 4, $doc$Vaste kracht in de bediening die gasten zelfstandig van ontvangst tot afscheid begeleidt.

**Rapporteert aan:** assistent-bedrijfsleider

## Taken

- Ontvangt gasten, wijst tafels toe en presenteert menu en dranken.
- Neemt bestellingen op, geeft wijnadvies en serveert gerechten en dranken.
- Informeert gasten over allergenen en geeft dit correct door aan de keuken.
- Rekent af en verwerkt betalingen op de kassa.
- Doet de mise-en-place voor de dienst en ruimt na de dienst op.
- Werkt nieuwe collega’s en oproepkrachten in.
- Neemt de telefoon aan en noteert reserveringen in Zenchef.

## Eisen

- Mbo 2–3 horeca (bijv. Gastheer/-vrouw of Zelfstandig werkend gastheer/-vrouw) of vergelijkbare ervaring.
- Minimaal 1 jaar ervaring in de bediening van een restaurant.
- Basiskennis van wijn, of de bereidheid die op te bouwen.
- Goed Nederlands en Engels.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('bediening', 'Takenlijsten', 'Medewerker bediening', 5, $doc$Ondersteunt de bediening onder begeleiding; ook de functie voor oproepkrachten en bijbaners.

**Rapporteert aan:** assistent-bedrijfsleider (tijdens de dienst: de leidinggevende van dienst)

## Taken

- Dekt tafels, poetst glazen en bestek en vult voorraden aan.
- Serveert gerechten en dranken en ruimt tafels af.
- Neemt eenvoudige bestellingen op onder begeleiding.
- Houdt de zaal, het terras en de toiletten netjes tijdens de dienst.
- Helpt bij het opruimen en schoonmaken na sluiting.

## Eisen

- Geen diploma vereist; ervaring in de horeca is een pre.
- Gastvrij, vlot en netjes.
- Goed Nederlands; Engels is een pre.
- Beschikbaar volgens afspraak, vaak avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('bar', 'Takenlijsten', 'Barmedewerker', 6, $doc$Verantwoordelijk voor de bar en de drankenbereiding tijdens de dienst.

**Rapporteert aan:** assistent-bedrijfsleider

## Taken

- Bereidt dranken, koffie, cocktails en alcoholvrije alternatieven volgens de kaart.
- Schenkt wijn per glas correct in en bewaart geopende flessen goed.
- Houdt de bar schoon, gevuld en op orde.
- Controleert de leeftijd van gasten bij twijfel (geen alcohol onder de 18).
- Telt de barvoorraad en meldt tekorten aan de assistent-bedrijfsleider.
- Vult de HACCP-registraties voor de bar in, zoals koelingstemperaturen.

## Eisen

- Ervaring achter de bar, bij voorkeur in een restaurant.
- Kennis van koffie, wijn en cocktails, of de bereidheid die op te bouwen.
- Nauwkeurig en snel.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('souschef', 'Takenlijsten', 'Souschef', 7, $doc$Rechterhand van de chef die de keuken leidt als de chef er niet is.

**Rapporteert aan:** eigenaar/chef

## Taken

- Leidt de keuken tijdens diensten zonder chef en bewaakt kwaliteit en presentatie van elk gerecht.
- Verdeelt het werk over de posten en stuurt koks en commis aan.
- Werkt mee aan nieuwe gerechten en menu’s en schrijft recepturen uit.
- Bestelt keukeninkoop en controleert leveringen op kwaliteit en temperatuur.
- Bewaakt de foodcost, verspilling en voorraad.
- Zorgt dat de keuken werkt volgens de Hygiënecode en dat de HACCP-registraties kloppen.
- Bewaakt de allergeneninformatie per gerecht.
- Werkt nieuwe keukenmedewerkers in.

## Eisen

- Mbo 3–4 koksopleiding (bijv. Zelfstandig werkend kok of Gespecialiseerd kok) of vergelijkbaar niveau.
- Minimaal 3 jaar ervaring in een kwalitatief hoogwaardige keuken, waarvan bij voorkeur 1 jaar als souschef of chef de partie.
- Ervaring met leidinggeven aan een keukenteam.
- Kennis van foodcost en inkoop.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('zelfstandig-kok', 'Takenlijsten', 'Zelfstandig werkend kok', 8, $doc$Verantwoordelijk voor een eigen post in de keuken (chef de partie).

**Rapporteert aan:** souschef / eigenaar/chef

## Taken

- Bereidt de gerechten van de eigen post volgens recept en presentatie.
- Doet de mise-en-place van de post en controleert die voor de dienst.
- Stuurt een kok of commis op de post aan.
- Meldt tekorten en geeft bestellingen door aan de souschef.
- Werkt volgens de Hygiënecode en vult de HACCP-registraties van de post in.
- Maakt de post schoon na de dienst.

## Eisen

- Mbo 3 Zelfstandig werkend kok of vergelijkbare ervaring.
- Minimaal 2 jaar ervaring in een restaurantkeuken.
- Zelfstandig, nauwkeurig en stressbestendig.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('kok-commis', 'Takenlijsten', 'Kok / commis', 9, $doc$Bereidt onder begeleiding onderdelen van gerechten en leert het vak in de keuken van Lilou.

**Rapporteert aan:** zelfstandig werkend kok / souschef

## Taken

- Doet mise-en-place: snijden, voorbereiden, sauzen en garnituren.
- Bereidt eenvoudige gerechten en onderdelen volgens recept.
- Helpt op de posten tijdens de dienst.
- Werkt volgens de Hygiënecode, met aandacht voor koeling, etikettering en allergenen.
- Ruimt op en maakt de werkplek schoon.

## Eisen

- Mbo 2 Kok, in opleiding (bbl) of vergelijkbaar.
- Leergierig, netjes en punctueel.
- Beschikbaar volgens rooster, ook avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
insert into public.mgmt_documents (slug, category, title, sort, body) values ('afwasser', 'Takenlijsten', 'Afwasser / keukenhulp', 10, $doc$Zorgt dat vaat, keuken en materiaal schoon en op tijd klaarstaan.

**Rapporteert aan:** souschef / leidinggevende van dienst in de keuken

## Taken

- Wast vaat, glazen, pannen en keukenmateriaal af en ruimt alles op.
- Houdt de spoelkeuken en de vloeren schoon tijdens en na de dienst.
- Voert afval gescheiden af.
- Helpt bij eenvoudige voorbereidingen, zoals groente wassen en schillen.
- Werkt volgens het schoonmaakrooster van de Hygiënecode.

## Eisen

- Geen diploma vereist.
- Aanpakker, netjes en betrouwbaar.
- Beschikbaar volgens rooster, vaak avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$)
  on conflict (slug) do nothing;
