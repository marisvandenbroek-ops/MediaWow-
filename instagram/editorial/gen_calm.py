import re
src=open('/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/tiles-v2.html').read()
head,body=src.split('</style></head><body>')
keep={m.group(2):m.group(1) for m in re.finditer(r'(<!-- \d+ [^>]*-->\s*<section class="[^"]*" id="(t\d+)".*?</section>)',body,re.S)}
T=dict(keep)
T['t3']='''<section class="t" id="t3"><div class="abs"><img src="img/mm-dish.jpg" style="object-position:50% 45%;transform:scale(1.1)"></div>
<div class="folio mono" style="color:#111"><span>Portfolio — live</span><span>01 — Mark Minkman</span></div>
<div style="position:absolute;left:64px;right:64px;bottom:70px;z-index:3;color:#111"><p class="serif" style="font-size:118px;line-height:.92">Mark Minkman.<br><i>Food is more than<br>what's on the plate.</i></p>
<div style="display:flex;justify-content:space-between;margin-top:28px;border-top:1px solid rgba(0,0,0,.3);padding-top:18px" class="mono"><span>Chef &amp; culinary creative</span><span>minkmanmark.com</span></div></div></section>'''
T['t4']='''<section class="t shade on-photo" id="t4"><div class="abs"><img src="img/ab-room.jpg" style="filter:brightness(.7)"></div>
<div class="folio mono"><span>Portfolio</span><span>02 — Atelier Blond</span></div>
<div style="position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;z-index:3"><p style="font:400 150px/1 Italiana;letter-spacing:.1em">ATELIER</p><p style="font:400 150px/.8 'Pinyon Script';color:#e5cfac;margin-top:-10px">Blond</p></div>
<div class="foot mono" style="color:#fff"><span>Kapsalon, Rhenen</span><span>Concept</span></div></section>'''
T['t12']='''<section class="t shade on-photo" id="t12"><div class="abs"><img src="img/moed-hero.jpg" style="object-position:50% 30%"></div>
<div class="folio mono"><span>Portfolio</span><span>04 — Studio Moed</span></div>
<div style="position:absolute;left:64px;right:64px;bottom:70px;z-index:3"><p class="serif" style="font-size:120px;line-height:.92">Studio Moed.<br><i>Coaching als een journal.</i></p>
<div style="display:flex;justify-content:space-between;margin-top:28px;border-top:1px solid rgba(255,255,255,.4);padding-top:18px" class="mono"><span>Coaching voor vrouwen</span><span>Concept</span></div></div></section>'''
T['t6']=T['t6'].replace('img/brasa-m0.jpg','img/mm-m000.jpg')
T['t5']=T['t5'].replace('01 — Brasa','01 — Mark Minkman')
open('tiles.html','w').write(head+'</style></head><body>\n'+'\n'.join(T[f't{i}'] for i in range(1,13))+'</body></html>')
