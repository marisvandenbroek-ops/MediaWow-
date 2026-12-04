import re
src=open('tiles.html').read()
head=src.split('</style>')[0]+'''
.phone{position:absolute;border-radius:58px;border:12px solid #0d0d0d;overflow:hidden;box-shadow:0 50px 90px rgba(0,0,0,.5),0 0 0 2px rgba(255,255,255,.08);background:#000}
.phone img{object-position:top}
.pill{display:inline-block;background:var(--lime);color:#0F0F0E;padding:12px 22px;border-radius:40px;font:500 22px 'JetBrains Mono';letter-spacing:.06em;text-transform:uppercase}
.big{position:absolute;left:64px;right:64px}
.heavy{font-family:Archivo;font-weight:900;font-stretch:125%;letter-spacing:-.03em}
</style></head><body>
'''
keep={}
for m in re.finditer(r'(<!-- \d+ [^>]*-->\s*<section class="[^"]*" id="(t\d+)".*?</section>)',src,re.S):
    keep[m.group(2)]=m.group(1)
T={}
T['t1']=keep['t1']; T['t9']=keep['t9']; T['t10']=keep['t10']
T['t2']='''<section class="t dark" id="t2"><div class="folio mono"><span>MediaWow</span><span>02 / Statement</span></div>
<p class="mono big" style="top:250px;color:var(--lime)">Een website is geen</p>
<div class="big" style="top:300px;position:absolute"><p class="heavy" style="font-size:158px;line-height:.92;position:relative">VISITE&shy;<br>KAARTJE<span style="position:absolute;left:-20px;right:-30px;top:47%;height:26px;background:var(--lime);transform:rotate(-6deg)"></span></p></div>
<p class="serif" style="position:absolute;left:64px;right:64px;bottom:120px;font-size:150px;line-height:.88"><i>Het is je beste verkoper.</i></p>
<div class="foot mono" style="color:rgba(237,234,228,.6)"><span>Webdesign &amp; branding</span><span>→</span></div></section>'''
T['t3']='''<section class="t" id="t3"><div class="abs"><img src="img/mm-dish.jpg" style="object-position:50% 50%;transform:scale(1.15)"></div>
<div class="folio mono" style="color:#111"><span>Portfolio — live</span><span>01 — Mark Minkman</span></div>
<div style="position:absolute;left:56px;top:140px;z-index:3;color:#0d0d0d"><p class="heavy" style="font-size:250px;line-height:.82">MARK</p><p class="serif" style="font-size:210px;line-height:.8;margin-top:-6px"><i>Minkman</i></p></div>
<div class="phone" style="right:70px;bottom:-120px;width:420px;height:910px;transform:rotate(-8deg)"><img src="img/mm-m030.jpg"></div>
<div style="position:absolute;left:64px;bottom:70px;z-index:3"><span class="pill">Chef &amp; culinary creative</span></div></section>'''
T['t4']='''<section class="t" id="t4" style="background:#151413"><div class="abs"><img src="img/ab-room.jpg" style="filter:brightness(.45)"></div>
<div class="folio mono" style="color:#fff"><span>Portfolio</span><span>02 — Atelier Blond</span></div>
<p style="position:absolute;left:64px;top:170px;z-index:3;font:400 120px Italiana;letter-spacing:.12em;color:#fff">ATELIER</p>
<p style="position:absolute;left:30px;top:230px;z-index:2;font:400 430px/1 'Pinyon Script';color:#d9c3a3">Blond</p>
<div class="phone" style="right:80px;bottom:-60px;width:400px;height:866px;transform:rotate(7deg);z-index:4"><img src="img/blond-m0.jpg"></div>
<div class="phone" style="left:120px;bottom:-200px;width:360px;height:780px;transform:rotate(-6deg);z-index:3"><img src="img/blond-m3.jpg"></div>
<div style="position:absolute;left:64px;top:780px;z-index:5"><span class="pill">Kapsalon · concept</span></div></section>'''
def quad(bg,ink,font,label):
    return f'<div style="background:{bg};color:{ink};position:relative;overflow:hidden"><span style="position:absolute;left:34px;top:-30px;font:{font};font-size:420px;line-height:1">Aa</span><span class="mono" style="position:absolute;left:36px;bottom:30px;font-size:19px">{label}</span></div>'
T['t5']='''<section class="t" id="t5"><div class="abs" style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr">'''+ \
 quad('#ffffff','#0d0d0d',"900 1px/1 Archivo;font-stretch:125%",'01 Mark Minkman')+quad('#151413','#d9c3a3',"400 1px/1 Italiana",'02 Atelier Blond')+ \
 quad('#E4DCD0','#3a2f2a',"400 1px/1 Cormorant",'03 Huid')+quad('#7b8a6a','#faf8f2',"italic 300 1px/1 Newsreader",'04 Studio Moed')+ \
 '''</div><div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-8deg);z-index:4;background:var(--lime);border-radius:50%;width:330px;height:330px;display:grid;place-items:center;text-align:center;box-shadow:0 30px 60px rgba(0,0,0,.3)"><p class="serif" style="font-size:62px;line-height:.92">Vier merken.<br><i>Vier stemmen.</i></p></div></section>'''
T['t6']='''<section class="t dark" id="t6"><div class="folio mono"><span>Reel</span><span></span></div>
<p class="mono big" style="top:210px;color:var(--lime)">Vier ondernemers. Vier websites.</p>
<p class="serif big" style="top:250px;font-size:250px;line-height:.82">Nul<br><i>templates.</i></p>
<div class="phone" style="left:40px;bottom:-200px;width:300px;height:650px;transform:rotate(-14deg)"><img src="img/mm-m000.jpg"></div>
<div class="phone" style="left:280px;bottom:-130px;width:300px;height:650px;transform:rotate(-4deg)"><img src="img/blond-m0.jpg"></div>
<div class="phone" style="left:520px;bottom:-130px;width:300px;height:650px;transform:rotate(5deg)"><img src="img/huid-m1.jpg"></div>
<div class="phone" style="left:760px;bottom:-200px;width:300px;height:650px;transform:rotate(14deg)"><img src="img/moed-m0.jpg"></div>
<div style="position:absolute;right:64px;top:70px;z-index:5;width:90px;height:90px;border-radius:50%;background:var(--lime);display:grid;place-items:center;font-size:34px;color:#111">▶</div></section>'''
T['t7']='''<section class="t" id="t7" style="background:var(--lime)"><div class="folio mono"><span>Gids</span><span>03 / Checklist</span></div>
<p class="serif" style="position:absolute;right:-30px;bottom:-260px;font-size:1250px;line-height:1;letter-spacing:-.06em">3</p>
<p class="serif big" style="top:170px;font-size:118px;line-height:.9;max-width:620px">vragen vóór je een <i>webdesigner</i> kiest.</p>
<div class="foot mono"><span>Bewaar deze</span><span>Swipe →</span></div></section>'''
T['t8']='''<section class="t" id="t8"><div class="abs"><img src="img/huid-prod-sand.jpg" style="object-position:50% 70%"></div>
<div class="folio mono" style="color:#3a2f2a"><span>Portfolio</span><span>03 — Huid</span></div>
<p style="position:absolute;left:0;right:0;top:120px;text-align:center;font:400 330px/1 Cormorant;letter-spacing:.08em;color:#2b221e;z-index:2">HUID</p>
<div class="phone" style="right:70px;bottom:-150px;width:380px;height:822px;transform:rotate(-7deg);z-index:3"><img src="img/huid-m1.jpg"></div>
<div style="position:absolute;left:64px;bottom:70px;z-index:3"><span class="pill">Huidkliniek · concept</span><p class="serif" style="font-size:64px;line-height:.98;margin-top:20px;color:#2b221e;max-width:470px">Zachte zorg, <i>zichtbaar resultaat.</i></p></div></section>'''
T['t11']='''<section class="t dark" id="t11" style="background:#3E0F16"><div class="folio mono"><span>MediaWow</span><span>04 / Opinie</span></div>
<p class="mono big" style="top:230px;color:var(--lime)">Unpopular opinion</p>
<p class="mono big" style="top:300px;color:rgba(237,234,228,.7)">Je hebt geen nieuw</p>
<div class="big" style="top:330px"><p class="heavy" style="font-size:262px;line-height:1;position:relative;display:inline-block">LOGO<span style="position:absolute;left:-20px;right:-20px;top:46%;height:30px;background:var(--lime);transform:rotate(-5deg)"></span></p></div>
<p class="serif big" style="bottom:130px;font-size:120px;line-height:.9">nodig. <i>Wel een betere homepage.</i></p>
<div class="foot mono" style="color:rgba(237,234,228,.6)"><span>Eens?</span><span>Swipe →</span></div></section>'''
T['t12']='''<section class="t" id="t12"><div class="abs"><img src="img/moed-hero.jpg" style="object-position:50% 30%"></div>
<div class="abs" style="background:linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(20,25,18,.65) 100%)"></div>
<div class="folio mono" style="color:#fff"><span>Portfolio</span><span>04 — Studio Moed</span></div>
<div class="phone" style="right:70px;top:150px;width:360px;height:780px;transform:rotate(6deg);z-index:3"><img src="img/moed-m0.jpg"></div>
<p class="serif" style="position:absolute;left:40px;bottom:150px;z-index:4;font-size:400px;line-height:.8;color:#fff"><i>Moed.</i></p>
<div style="position:absolute;left:64px;bottom:66px;z-index:4"><span class="pill">Coaching · concept</span></div></section>'''
html=head+'\n'.join(T[f't{i}'] for i in range(1,13))+'</body></html>'
html=html.replace("@media","@media")
open('tiles.html','w').write(html)
print(len(T))
