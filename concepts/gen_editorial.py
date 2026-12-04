import os, html, json
base=open('editorial-base.css').read()
def page(c):
    css=base
    css=css.replace(":root{color-scheme:light;--paper:#f3f0ea;--ink:#111;--ember:#e8572a;--line:#111;--grey:#9b9893}",
        f":root{{color-scheme:light;--paper:{c['paper']};--ink:{c['ink']};--ember:{c['accent']};--line:{c['ink']};--grey:#9b9893}}")
    css=css.replace(".W{font-family:Archivo,sans-serif;font-stretch:125%;font-weight:900;text-transform:uppercase;letter-spacing:-.01em;line-height:.95}",c['W'])
    css=css.replace(".S{font-family:'Instrument Serif',serif;",c['S'])
    css=css.replace("body{background:var(--paper);color:var(--ink);font:15px/1.6 Inter,sans-serif;",f"body{{background:var(--paper);color:var(--ink);font:15px/1.6 {c['body']};")
    css+=c.get('extra','')
    e=html.escape
    ann=' &nbsp;&nbsp;·&nbsp;&nbsp; '.join(c['ann'])
    nav=''.join(f'<a href="#{a}">// {b}</a>' for a,b in c['nav'])
    pnav=''.join(f'<a href="#{a}">{b}</a>' for a,b in c['nav'])+f'<a href="#boeken">{c["cta"]}</a>'
    h1=''.join(f'<span>{a} <span class="S">{b}</span></span>' for a,b in c['h1'])
    strip=''.join(f'<div>{x}</div>' for x in c['strip'])
    chips='<button class="on" data-f="all">Alles</button>'+''.join(f'<button data-f="{k}">{v}</button>' for k,v in c['chips'])
    cards=''.join(f'<article class="card" data-c="{k}"><div class="im"><img src="{img}" alt="{e(n)}"><span class="M">0{i+1} / {lab}</span></div><div class="b"><h3 class="W">{n}</h3><p class="d">{d}</p><div class="row"><span class="pr">{p}</span><button class="btn add">{c["add"]}</button></div></div></article>' for i,(k,img,lab,n,d,p) in enumerate(c['cards']))
    rail=''.join(f'<figure><img src="{a}" alt="{e(b)}"><figcaption class="M">// {b}</figcaption></figure>' for a,b in c['rail'])
    svc=''.join(f'<div><h3 class="W">{a} <span class="S">{b}</span></h3><p>{d}</p><a class="btn" href="#boeken">Meer info</a></div>' for a,b,d in c['svc'])
    band=''.join(f'<p class="W">{a} <span class="S">{b}</span></p>' for a,b in c['band'])
    fields=''.join(c['form'])
    info=''.join(f'<div><p class="M">// {a}</p>{b}</div>' for a,b in c['info'])
    fnav=''.join(f'<a href="#{a}">// {b}</a>' for a,b in c['nav'])
    js=open('brasa-editorial/index.html').read(); js=js[js.index('<script>'):js.index('</script>')+9]
    return f'''<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{c['title']}</title>
<link rel="stylesheet" href="{c['fonts']}">
<style>{css}
.grey{{position:relative;color:#fff;text-align:center;padding:clamp(110px,14vw,220px) 24px;border-bottom:1px solid var(--line);overflow:hidden;background:none}}.grey>img{{position:absolute;inset:0;z-index:0;filter:brightness(.45)}}.grey p{{position:relative;z-index:1}}.grey .S{{color:{c['bandaccent']}}}
</style></head><body>
<div class="ann M"><div>{ann} &nbsp;&nbsp;·&nbsp;&nbsp; {ann} &nbsp;&nbsp;·&nbsp;&nbsp;</div></div>
<header><nav class="M">{nav}</nav><button class="mb M" aria-expanded="false">Menu</button><a class="logo W" href="#">{c['logo']}</a><div class="r"><a class="btn fill" href="#boeken">{c['cta']}</a></div></header>
<nav class="panel W">{pnav}</nav>
<section class="hero"><div class="ph"><img src="{c['heroimg']}" alt="{e(c['heroalt'])}"><span class="tag M">// {c['herotag']}</span></div>
<div class="tx"><h1 class="W">{h1}</h1><p>{c['herop']}</p><div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn fill" href="#boeken">{c['cta']}</a><a class="btn" href="#{c['shopid']}">{c['herobtn2']}</a></div></div></section>
<div class="strip M">{strip}</div>
<section class="state"><h2 class="W" data-r>{c['state'][0]} <span class="S">{c['state'][1]}</span></h2><p class="sub">{c['state'][2]}</p><p>{c['state'][3]}</p><a class="btn" href="#over">{c['state'][4]}</a></section>
<section id="{c['shopid']}"><div class="shop-h"><h2 class="W">{c['shop'][0]} <span class="S">{c['shop'][1]}</span></h2><div class="chips" id="chips">{chips}</div></div><div class="grid" id="grid">{cards}</div></section>
<section id="over" class="meet"><div class="tx"><h2 class="W">Meet <span class="S">{c['meet'][0]}</span></h2><p class="role">{c['meet'][1]}</p><p>{c['meet'][2]}</p><p>{c['meet'][3]}</p><div><a class="btn" href="#boeken">{c['meet'][4]}</a></div></div><div class="ph"><img src="{c['meet'][5]}" alt="{e(c['meet'][0])}"></div></section>
<section id="sfeer" class="look"><div class="look-h"><h2 class="W">{c['look'][0]} <span class="S">{c['look'][1]}</span></h2><div style="display:flex;gap:8px"><button class="btn" id="prev" aria-label="Vorige">←</button><button class="btn" id="next" aria-label="Volgende">→</button></div></div><div class="rail" id="rail">{rail}</div></section>
<section class="svc">{svc}</section>
<section class="grey"><img src="{c['bandimg']}" alt="" aria-hidden="true">{band}</section>
<section id="boeken" class="book"><div class="tx"><span class="M" style="color:var(--ember)">// {c['cta']}</span><h2 class="W" style="margin-top:14px">{c['book'][0]} <span class="S">{c['book'][1]}</span></h2><p style="color:#444;margin-top:18px;max-width:40ch">{c['book'][2]}</p></div>
<form data-ok="Dank je! Dit is een conceptwebsite, er is niets verstuurd.">{fields}<div class="full"><button class="btn fill" style="width:100%;padding:18px">{c['book'][3]} →</button><p class="ok M" hidden></p></div></form></section>
<section id="info" class="info">{info}</section>
<footer><nav class="M">{fnav}<a href="#boeken">// {c['cta']}</a></nav><div class="big W">{c['logo']}</div><div class="bot M"><span>Conceptontwerp door MediaWow · fictief merk, voorbeeldcontent</span><span>© 2026 {c['logo']}</span></div></footer>
{js}</body></html>'''
cfgs=json.load(open('editorial-content.json'))
for slug,c in cfgs.items():
    os.makedirs(slug+'-editorial',exist_ok=True)
    open(f'{slug}-editorial/index.html','w').write(page(c))
    print(slug)
