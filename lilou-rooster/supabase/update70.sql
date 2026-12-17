-- =====================================================================
--  Update 70: documenten kloppend gemaakt (er is geen teamleider; BHV en minimumleeftijd toegevoegd)
--  en een medewerker kan het eigen functieprofiel lezen (viewer_ids).
-- =====================================================================
alter table public.mgmt_documents add column if not exists viewer_ids uuid[] not null default '{}';   -- wie het naast de directie mag lezen
drop policy if exists md_own on public.mgmt_documents;
create policy md_own on public.mgmt_documents for select to authenticated
  using (public.my_employee_id() = any (viewer_ids));

update public.mgmt_documents set body = $doc$De bedrijfsleider is eindverantwoordelijk voor de dagelijkse bedrijfsvoering van Lilou: gastbeleving, team, planning en cijfers. Hij of zij vertaalt de visie van de eigenaar naar een restaurant dat elke dag gastvrij, winstgevend en goed georganiseerd draait.

## Plaats in de organisatie

- Rapporteert aan: de eigenaar/chef
- Werkt nauw samen met: het keukenteam en de gastvrouw (tevens marketing)
- Geeft leiding aan: de assistent-bedrijfsleider en de bediening

## Kerntaken

**Gastbeleving en kwaliteit**

- Bewaakt de standaard van service, sfeer en presentatie bij lunch, diner en private dining.
- Is regelmatig zelf op de vloer, vooral bij drukke diensten en bijzondere gasten.
- Handelt klachten af en zet feedback en reviews om in verbeteringen.

**Leidinggeven en team**

- Werft, selecteert en werkt nieuwe medewerkers in.
- Voert functionerings- en beoordelingsgesprekken en coacht de assistent-bedrijfsleider.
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
- Bespreekt de cijfers periodiek met de eigenaar en de assistent-bedrijfsleider.
- Beheert dranken- en wijninkoop en voorraad binnen de afspraken.
- Zorgt voor correcte kassa-afsluiting, fooienverdeling en aanlevering aan de boekhouding.

**Wet- en regelgeving**

- Zorgt dat de bediening en de bar werken volgens de Hygiënecode voor de horeca (HACCP) en dat Lilou voldoet aan de Alcoholwet, arbo en brandveiligheid. De keuken valt onder de chef.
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
- BHV-diploma, of haalt dit zo snel mogelijk na indiensttreding (er moet altijd een BHV’er aanwezig zijn).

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
- [KHN: Hygiënecode voor de horeca](https://khn.nl/kennis/hygienecode)$doc$, updated_at = now()
  where slug = 'bedrijfsleider' and md5(body) = 'd7da0a9230aaccd0c08c967537acc16e';
update public.mgmt_documents set body = $doc$De assistent-bedrijfsleider leidt de diensten op de vloer en zorgt dat elke gast dezelfde Lilou-ervaring krijgt. Hij of zij ondersteunt de bedrijfsleider in planning en organisatie en neemt de leiding over bij diens afwezigheid.

## Plaats in de organisatie

- Rapporteert aan: de bedrijfsleider
- Werkt nauw samen met: het keukenteam en de gastvrouw (tevens marketing)
- Geeft leiding aan: de bediening tijdens de dienst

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
- BHV-diploma, of haalt dit zo snel mogelijk na indiensttreding (er moet altijd een BHV’er aanwezig zijn).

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
- [SBB: kwalificatiedossier Gastheer/-vrouw](https://s-bb.nl/media/spdghzld/gastheer-vrouw-25168-1516-nl-juli2015.pdf)$doc$, updated_at = now()
  where slug = 'assistent-bedrijfsleider' and md5(body) = 'e8d554541f6159ca8d0115c75a91813d';
update public.mgmt_documents set body = $doc$De bedrijfsleider stuurt op het geheel en de cijfers; de assistent-bedrijfsleider draagt de diensten. Keuken, leveranciers en marketing blijven bij de eigenaar en de gastvrouw.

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

- [ ] Bedrijfsleider en assistent-bedrijfsleider bijschrijven op de alcoholvergunning (melding bij de gemeente Ede)
- [ ] Opleidings- en doorgroeimogelijkheden (bijv. wijnopleiding, leidinggeven)
- [ ] Werktijden en datum van vaststelling van de profielen$doc$, updated_at = now()
  where slug = 'taakverdeling' and md5(body) = 'aebf3d866d7f7eb9191b4312c4b0e7c4';
update public.mgmt_documents set body = $doc$Voor restaurant Lilou zijn twee functieprofielen voor de leiding gemaakt, een taakverdeling en zeven korte takenlijsten. Een onafhankelijke controle is erop gedaan; de wettelijke punten zijn getoetst aan officiële bronnen. Hieronder staan de afspraken en wat nog open staat.

## Context

- Lilou is een restaurant in Het Pomphuis, Klinkenbergerweg 41, Ede; open sinds 29 november 2026.
- Zo’n 15 medewerkers; lunch, diner en private dining (max. 13 personen).
- De eigenaar is tevens chef. De gastvrouw doet ook marketing, website en social media.
- Reserveringen lopen via Zenchef; algemene mail via info@lilou-ede.nl.

## Afspraken over vorm en inhoud

- Geen persoonsnamen in de documenten; alleen functies (eigenaar/chef, gastvrouw, bedrijfsleider).
- Geen wervings- of vacaturetaal (“Lilou zoekt”); profielen zijn neutraal beschrijvend.
- Elke functie staat in een eigen document.
- De leiding in de bediening bestaat uit de bedrijfsleider en de assistent-bedrijfsleider; een tussenlaag is er niet.
- Leidinggevende profielen hebben vaste onderdelen: doel, plaats in de organisatie, kerntaken, bevoegdheden, resultaatgebieden, functie-eisen, competenties. Takenlijsten zijn kort: doel, rapporteert aan, taken, eisen.

## Afspraken over taken

- Mail van leveranciers beantwoordt de eigenaar, niet de bedrijfsleider.
- De assistent-bedrijfsleider beantwoordt de dagelijkse mail: reserveringen, groepen, standaard private dining, allergieën, cadeaubonnen.
- De bedrijfsleider behandelt klachten, offertes voor evenementen en sollicitaties, en bewaakt dat elke mail binnen 24 uur antwoord krijgt.
- Pers-, samenwerkings- en marketingmail gaat naar de gastvrouw.
- Vaste contracten alleen na akkoord van de eigenaar.

## Wettelijke punten (gecontroleerd)

- Leidinggevenden moeten onder de Alcoholwet minimaal 21 jaar zijn, een Verklaring kennis en inzicht sociale hygiëne hebben, in het Register sociale hygiëne staan en voldoen aan de eisen van zedelijk gedrag uit het Alcoholbesluit.
- Wie zelfstandig diensten leidt, moet op het aanhangsel van de alcoholvergunning staan (melding bij de burgemeester van Ede). Lilou mag niet open zijn zonder een leidinggevende die op de vergunning staat.
- Wie jonger is dan 16 jaar werkt niet in de zaal of achter de bar zolang er drank wordt geschonken (Alcoholwet); een stage voor een opleiding is uitgezonderd.
- Er moet altijd een BHV’er aanwezig zijn (Arbowet). De bedrijfsleider, de assistent-bedrijfsleider en de souschef hebben daarom een BHV-diploma.
- Voedselveiligheid: werken volgens de Hygiënecode voor de horeca (HACCP).
- De Horeca-cao loopt tot en met 31 december 2026; functies worden ingedeeld via het Handboek Referentiefuncties Horeca van KHN.

## Nog open

- [ ] Doet de bedrijfsleider nog zelf bestellingen bij leveranciers, of loopt alle leverancierscontact via de eigenaar?
- [ ] Bedrijfsleider en assistent-bedrijfsleider bijschrijven op de alcoholvergunning (melding bij de gemeente Ede).
- [ ] Functiegroep en salaris per functie volgens de Horeca-cao (afspraken voor 2027 controleren).
- [ ] Contracturen, werktijden, startdatum en proeftijd.
- [ ] Grensbedragen voor inkoop: bedrijfsleider zonder akkoord eigenaar, assistent zonder akkoord bedrijfsleider.
- [ ] Bonus- of winstdelingsregeling voor de bedrijfsleider.
- [ ] Opleidings- en doorgroeimogelijkheden.
- [ ] Namen van mbo-diploma’s bij de keukenfuncties nog controleren (niet getoetst).

## Bronnen

- [Alcoholwet (wetten.overheid.nl)](https://wetten.overheid.nl/BWBR0002458/)
- [Alcoholbesluit, eisen zedelijk gedrag](https://zoek.officielebekendmakingen.nl/stb-2021-268.pdf)
- [KHN: verklaring sociale hygiëne](https://khn.nl/veelgestelde-vragen/is-een-verklaring-sociale-hygiene-verplicht-voor-mij-als-eigenaar-van-een-horecabedrijf)
- [KHN: Horeca-cao](https://khn.nl/kennis/cao)
- [KHN: Handboek Referentiefuncties Horeca](https://khn.nl/kennis/register-referentiefuncties-horeca)
- [KHN: Hygiënecode](https://khn.nl/kennis/hygienecode)$doc$, updated_at = now()
  where slug = 'afspraken' and md5(body) = '88f8b457b32bb75045be58ef6d9cf486';
update public.mgmt_documents set body = $doc$Ondersteunt de bediening onder begeleiding; ook de functie voor oproepkrachten en bijbaners.

**Rapporteert aan:** assistent-bedrijfsleider (tijdens de dienst: de leidinggevende van dienst)

## Taken

- Dekt tafels, poetst glazen en bestek en vult voorraden aan.
- Serveert gerechten en dranken en ruimt tafels af.
- Neemt eenvoudige bestellingen op onder begeleiding.
- Houdt de zaal, het terras en de toiletten netjes tijdens de dienst.
- Helpt bij het opruimen en schoonmaken na sluiting.

## Eisen

- Minimaal 16 jaar (Alcoholwet).
- Geen diploma vereist; ervaring in de horeca is een pre.
- Gastvrij, vlot en netjes.
- Goed Nederlands; Engels is een pre.
- Beschikbaar volgens afspraak, vaak avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$, updated_at = now()
  where slug = 'bediening' and md5(body) = '1efc75dc9649f586cadb5323d0a807ce';
update public.mgmt_documents set body = $doc$Verantwoordelijk voor de bar en de drankenbereiding tijdens de dienst.

**Rapporteert aan:** assistent-bedrijfsleider

## Taken

- Bereidt dranken, koffie, cocktails en alcoholvrije alternatieven volgens de kaart.
- Schenkt wijn per glas correct in en bewaart geopende flessen goed.
- Houdt de bar schoon, gevuld en op orde.
- Controleert de leeftijd van gasten bij twijfel (geen alcohol onder de 18).
- Telt de barvoorraad en meldt tekorten aan de assistent-bedrijfsleider.
- Vult de HACCP-registraties voor de bar in, zoals koelingstemperaturen.

## Eisen

- Minimaal 16 jaar (Alcoholwet).
- Ervaring achter de bar, bij voorkeur in een restaurant.
- Kennis van koffie, wijn en cocktails, of de bereidheid die op te bouwen.
- Nauwkeurig en snel.
- Beschikbaar in avonden en weekenden.

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca, kent de allergenen op de kaart en verstrekt geen alcohol aan gasten onder de 18 jaar. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$, updated_at = now()
  where slug = 'bar' and md5(body) = '0d1506dbbef82ef2ba2b74afaa6c92ed';
update public.mgmt_documents set body = $doc$Rechterhand van de chef die de keuken leidt als de chef er niet is.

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
- BHV-diploma, of haalt dit zo snel mogelijk na indiensttreding (er moet altijd een BHV’er aanwezig zijn).

## Voor iedereen bij Lilou

Werkt volgens de Hygiënecode voor de horeca en kent de allergenen op de kaart. De functiegroep in de Horeca-cao wordt bepaald via de referentiefuncties van KHN.$doc$, updated_at = now()
  where slug = 'souschef' and md5(body) = '8af97f8f0654dd6c5c4ea6332f4b4521';

-- Mariëlle ziet het profiel van de bedrijfsleider, Joël dat van de assistent (alleen als er nog niemand is ingesteld)
update public.mgmt_documents set viewer_ids = array(select id from public.employees where name = 'Mariëlle Renken')
  where slug = 'bedrijfsleider' and viewer_ids = '{}';
update public.mgmt_documents set viewer_ids = array(select id from public.employees where name = 'Joël Blumink')
  where slug = 'assistent-bedrijfsleider' and viewer_ids = '{}';
