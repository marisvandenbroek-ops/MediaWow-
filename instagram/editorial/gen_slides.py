"""Bouwt slides.html: binnenslides voor de editorial carrousels (de covers staan in tiles.html)."""
import re, json
head = open('tiles.html').read().split('</style>')[0] + '''
.wine{background:#3E0F16;color:#EDEAE4}
.big{position:absolute;left:110px;right:110px}
.num{font:400 220px/0.8 'Instrument Serif';letter-spacing:-.04em}
.body{font:400 34px/1.42 'Inter Tight';color:var(--mute);max-width:820px}
.wine .body,.dark .body{color:rgba(237,234,228,.72)}
</style></head><body>'''

def folio(l, r, col=''):
    st = f' style="color:{col}"' if col else ''
    return f'<div class="folio mono"{st}><span>{l}</span><span>{r}</span></div>'

def foot(l, r='→', col=''):
    st = f' style="color:{col}"' if col else ''
    return f'<div class="foot mono"{st}><span>{l}</span><span>{r}</span></div>'

def text(sid, fl, fr, n, title, body, cls='', bg='', img='forest.jpg', pos='50% 50%'):
    st = f' style="background:{bg}"' if bg else ''
    return f'''<section class="t {cls}" id="{sid}"{st}><div style="position:absolute;left:0;right:0;top:0;height:690px;overflow:hidden"><img src="img/{img}" style="object-position:{pos}"></div>
<div class="folio mono" style="color:#fff;text-shadow:0 1px 12px rgba(0,0,0,.4)"><span>{fl}</span><span>{fr}</span></div>
<div class="big" style="top:740px;display:grid;grid-template-columns:150px 1fr;gap:10px"><div class="num" style="font-size:120px;line-height:.9">{n}</div><div><p class="serif" style="font-size:74px;line-height:.98">{title}</p><p class="body" style="margin-top:26px;font-size:31px">{body}</p></div></div>
{foot('MediaWow')}</section>'''

def page(sid, fl, fr, img, cap, kind='desk', bg='', ink='', lab='Conceptontwerp'):
    st = f' style="background:{bg};color:{ink}"' if bg else ''
    if kind == 'desk':
        vis = f'<div style="position:absolute;left:110px;right:110px;top:170px;height:574px;border-radius:14px;overflow:hidden;background:#1a1a1a;box-shadow:0 40px 80px rgba(0,0,0,.22)"><div style="height:34px;display:flex;align-items:center;gap:9px;padding-left:16px"><i style="width:11px;height:11px;border-radius:50%;background:#5a5550"></i><i style="width:11px;height:11px;border-radius:50%;background:#5a5550"></i><i style="width:11px;height:11px;border-radius:50%;background:#5a5550"></i></div><div style="height:540px"><img src="img/{img}" style="object-position:top"></div></div>'
        capt = 830
    else:  # twee telefoons
        a, b = img
        vis = (f'<div style="position:absolute;top:160px;left:110px;width:400px;height:866px;border-radius:44px;overflow:hidden;border:8px solid #1b1918;box-shadow:0 30px 60px rgba(0,0,0,.2)"><img src="img/{a}" style="object-position:top"></div>'
               f'<div style="position:absolute;top:240px;right:110px;width:400px;height:866px;border-radius:44px;overflow:hidden;border:8px solid #1b1918;box-shadow:0 30px 60px rgba(0,0,0,.2)"><img src="img/{b}" style="object-position:top"></div>')
        capt = None
    c = (f'<p class="serif" style="position:absolute;left:110px;right:110px;top:{capt}px;font-size:96px;line-height:.94">{cap}</p>' if capt
         else f'<p class="serif" style="position:absolute;left:110px;right:110px;bottom:110px;font-size:66px;line-height:1">{cap}</p>')
    return f'<section class="t" id="{sid}"{st}>{folio(fl, fr)}{vis}{c}{foot(lab, "→")}</section>'

def cta(sid, line='Ook een website die <i>klopt?</i>'):
    return f'''<section class="t wine" id="{sid}"><div style="position:absolute;left:0;right:0;top:0;height:720px;overflow:hidden"><img src="img/portrait.png" style="object-position:50% 38%"></div>
<div class="folio mono" style="color:#fff"><span>MediaWow</span><span>Webdesign &amp; branding</span></div>
<div class="big" style="top:780px"><p class="mono" style="color:var(--lime);margin-bottom:22px"><span class="dot"></span>Kennismaken</p>
<p class="serif" style="font-size:100px;line-height:.92">{line}</p>
<div style="margin-top:40px;border-top:1px solid rgba(237,234,228,.3);padding-top:22px;display:flex;justify-content:space-between" class="mono"><span>Plan een gesprek</span><span>mediawow.nl</span></div></div></section>'''

S = {}
# t12 House of Brave Leaders (echte klant)
L='Live · houseofbraveleaders.nl'
S['p12'] = [page('p12-2', 'Portfolio — live', '04 — House of Brave Leaders', 'hb-d0t.jpg', 'Groot, zwart-wit <i>en met lef.</i>', bg='#fdf9f4', ink='#1a1a1a', lab=L),
            page('p12-3', 'Aanbod', '04 — House of Brave Leaders', 'hb-d3.jpg', '01, 02, 03: <i>drie routes, helder genummerd.</i>', bg='#d4c3b0', ink='#1a1a1a', lab=L),
            page('p12-4', 'Mobiel', '04 — House of Brave Leaders', ('hb-m0.jpg', 'hb-m3.jpg'), 'Op je telefoon <i>net zo krachtig.</i>', kind='phones', bg='#fdf9f4', ink='#1a1a1a', lab=L),
            cta('p12-5')]
S['p11'] = [text('p11-2', 'Opinie', '01 / 03', '01', 'Een logo herkent je klant. <i>Een homepage overtuigt haar.</i>', 'Je logo zie je drie seconden. Op je homepage beslist een klant of ze boekt, belt of wegklikt.', 'wine', img='ab-room.jpg'),
            text('p11-3', 'Opinie', '02 / 03', '02', 'Je homepage moet in vijf seconden <i>drie dingen</i> zeggen.', 'Wat je doet. Voor wie. En wat de volgende stap is. Lukt dat niet, dan helpt een nieuw logo ook niet.', 'wine', img='mm-dish.jpg', pos='50% 50%'),
            text('p11-4', 'Opinie', '03 / 03', '03', 'Eerst de homepage. <i>Dan pas het logo.</i>', 'Heb je allebei nodig? Prima. Maar begin bij de plek waar je klant écht kiest.', 'wine', img='mm-d0.jpg', pos='0% 50%'),
            cta('p11-5', 'Eens of oneens? <i>Laat het weten.</i>')]
# t10 Werkwijze
S['p10'] = [text('p10-2', 'Werkwijze', 'Week 1', '01', 'Kennismaking <i>en moodboard.</i>', 'We drinken koffie (of bellen). Ik wil weten wie je klant is, niet alleen welke kleur je mooi vindt.', img='foto-157.jpg'),
            text('p10-3', 'Werkwijze', 'Week 2', '02', 'Ontwerp, <i>jij kijkt mee.</i>', 'Je ziet je homepage voordat er iets gebouwd wordt. Twee feedbackrondes, geen verrassingen.', img='ab-c3.jpg'),
            text('p10-4', 'Werkwijze', 'Week 3', '03', 'Bouw, teksten <i>en koppelingen.</i>', 'Boekingssysteem, Instagram, nieuwsbrief: alles werkt samen. Teksten schrijven we samen.', img='mm-plates.jpg'),
            text('p10-5', 'Werkwijze', 'Week 4', '04', 'Live, <i>met uitleg.</i>', 'Je krijgt een korte training, zodat je zelf dingen kunt aanpassen. En ik blijf je aanspreekpunt.', img='foto-kantoor.jpg', pos='50% 30%'),
            cta('p10-6', 'Klaar voor <i>week 1?</i>')]
# t9 Moodboard Atelier Blond -> resultaat
S['p9'] = [page('p9-2', 'Van moodboard', 'naar website', 'blond-d.jpg', 'Het resultaat: donker, warm <i>en een beetje Parijs.</i>'),
           page('p9-3', 'Mobiel', '02 — Atelier Blond', ('blond-m0.jpg', 'blond-m3.jpg'), 'Op je telefoon <i>net zo verfijnd.</i>', kind='phones', bg='#efe9e1'),
           cta('p9-4')]
# t8 Huid
S['p8'] = [page('p8-3', 'Mobiel', '03 — Huid', ('huid-m1.jpg', 'huid-m3.jpg'), 'Behandelingen, ritueel <i>en direct boeken.</i>', kind='phones', bg='#ECE8E0'),
           cta('p8-4')]
# t7 Checklist
S['p7'] = [text('p7-2', 'Checklist', '01 / 03', '01', 'Laat je me je <i>doelgroep</i> zien, of je smaak?', 'Een goede webdesigner vraagt eerst wie je klant is. Een mooi plaatje dat niet bij je klant past, verkoopt niet.', img='mm-mark.jpg', pos='50% 30%'),
           text('p7-3', 'Checklist', '02 / 03', '02', 'Wie schrijft <i>de teksten?</i>', 'Vaak het vergeten stuk. Zonder goede teksten blijft ook het mooiste ontwerp leeg. Vraag het vóóraf.', img='moed-s1.jpg'),
           text('p7-4', 'Checklist', '03 / 03', '03', 'Kan ik het daarna <i>zelf aanpassen?</i>', 'Een nieuwe prijs of foto mag nooit een factuur kosten. Vraag om uitleg en een site die jij beheert.', img='foto-083.jpg'),
           cta('p7-5', 'Drie keer ja? <i>Dan past het.</i>')]
# t5 Typografie
def spec(sid, n, font, name, line, bg, ink, sw):
    dots = ''.join(f'<i style="width:64px;height:64px;border-radius:50%;background:{c};border:1px solid rgba(128,128,128,.45)"></i>' for c in sw)
    return f'''<section class="t" id="{sid}" style="background:{bg};color:{ink}">{folio('Typografie', n)}
<div class="big" style="top:170px;font:{font};font-size:420px;line-height:1">Aa</div>
<div class="big" style="top:640px"><div class="rule" style="background:currentColor;opacity:.25"></div><p class="mono" style="margin-top:24px">{name}</p>
<p style="font:{font};font-size:84px;line-height:1.02;margin-top:30px">{line}</p>
<div style="display:flex;gap:14px;margin-top:50px">{dots}</div></div>{foot('Geen template', '→')}</section>'''
S['p5'] = [spec('p5-2', '01 — Mark Minkman', "900 1px/1 Archivo;font-stretch:125%", 'Heavy grotesk + serif italic · chef', 'CULINARY <i style="font:italic 400 84px Instrument Serif">direction</i>', '#ffffff', '#0d0d0d', ['#0d0d0d', '#8a8a8a', '#ffffff']),
           spec('p5-3', '02 — Atelier Blond', "400 1px/1 Italiana", 'Italiana + Pinyon Script · kapsalon', 'Winter Blond.', '#151413', '#ffffff', ['#151413', '#d9c3a3', '#efe9e1']),
           spec('p5-4', '03 — Huid', "400 1px/1 Cormorant", 'Cormorant · huidkliniek', 'Zachte zorg, zichtbaar resultaat.', '#ECE8E0', '#3a2f2a', ['#3a2f2a', '#c9b8a6', '#f6efe9']),
           spec('p5-5', '04 — House of Brave Leaders', "400 1px/1 'Bodoni Moda'", 'Hoog-contrast serif · leiderschap', 'Lead boldly.', '#1a1a1a', '#fdf9f4', ['#1a1a1a', '#d4c3b0', '#fdf9f4']),
           cta('p5-6', 'Welke stem <i>past bij jou?</i>')]
# t4 Atelier
S['p4'] = [page('p4-2', 'Portfolio', '02 — Atelier Blond', 'blond-d.jpg', 'Zwart, goud en een monogram: <i>een salon als boetiek.</i>'),
           cta('p4-3')]
# t3 BRASA
S['p3'] = [page('p3-2', 'Portfolio — live', '01 — Mark Minkman', 'mm-d0.jpg', 'Culinair, krachtig <i>en met een knipoog.</i>', bg='#ffffff', ink='#0d0d0d', lab='Live · minkmanmark.com'),
           page('p3-5', 'Statement', '01 — Mark Minkman', 'mm-noconcept.jpg', 'No concept <i>without character.</i>', bg='#ffffff', ink='#0d0d0d', lab='Live · minkmanmark.com'),
           page('p3-4', 'Mobiel', '01 — Mark Minkman', ('mm-m000.jpg', 'mm-m030.jpg'), 'Op je telefoon <i>net zo smaakvol.</i>', kind='phones', bg='#f2f2f0', lab='Live · minkmanmark.com'),
           cta('p3-3')]
# t2 Statement
S['p2'] = [text('p2-2', 'Statement', '01 / 02', '01', 'Een visitekaartje <i>ligt in een la.</i>', 'Een website die alleen “bestaat” doet niks. Hij moet vragen beantwoorden, twijfel wegnemen en uitnodigen.', img='foto-067.jpg'),
           text('p2-3', 'Statement', '02 / 02', '02', 'Een verkoper <i>werkt ook als jij slaapt.</i>', 'Duidelijk aanbod, echte reviews, één heldere knop. Dan boekt je klant om 23:00 uur gewoon zelf.', img='brasa-room.jpg'),
           cta('p2-4', 'Is jouw site <i>een verkoper?</i>')]
# t1 Cover -> inhoud
S['p1'] = ['''<section class="t" id="p1-2">''' + folio('N°01', 'In dit nummer') + '''
<p class="serif big" style="top:170px;font-size:150px;line-height:.9">In dit <i>nummer.</i></p>
<div class="big" style="top:520px">''' + ''.join(
    f'<div style="display:grid;grid-template-columns:120px 1fr auto;border-top:1px solid var(--line);padding:26px 0;align-items:baseline"><span class="mono">{n}</span><span class="serif" style="font-size:54px;line-height:1">{t}</span><span class="mono" style="color:var(--mute)">{p}</span></div>'
    for n, t, p in [('01', 'Vier merken, <i>nul templates</i>', 'Reel'), ('02', 'Mark Minkman, Atelier Blond, Huid, House of Brave Leaders', 'Portfolio'),
                    ('03', 'Drie vragen vóór je kiest', 'Gids'), ('04', 'Eerst je homepage, <i>dan je logo</i>', 'Opinie'), ('05', 'Van moodboard naar launch', 'Werkwijze')]) +
    '<div class="rule"></div></div>' + foot('Scroll terug door de feed', '↓') + '</section>', cta('p1-3', 'Ook in <i>het volgende nummer?</i>')]

order = {k: [re.search(r'id="([^"]+)"', h).group(1) for h in v] for k, v in S.items()}
open('slides.html', 'w').write(head + '\n'.join(h for v in S.values() for h in v) + '</body></html>')
json.dump(order, open('slides.json', 'w'), indent=1)
print(sum(len(v) for v in order.values()), 'slides')
