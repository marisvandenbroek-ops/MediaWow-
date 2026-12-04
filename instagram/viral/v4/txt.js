const { chromium } = require('playwright');
const F='https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;1,500&family=DM+Sans:wght@500;700&family=Archivo:wdth,wght@125,900&family=Instrument+Serif:ital@1&family=JetBrains+Mono:wght@500&family=Italiana&family=Pinyon+Script&family=Jost:wght@400;500&family=Cormorant:ital,wght@0,400;1,400&family=Mulish:wght@500&family=Newsreader:ital,opsz,wght@1,6..72,300;0,6..72,300&family=Karla:wght@600&display=swap';
const lab={
 brasa:c=>`<div style="text-align:center;color:${c}"><div style="font:500 30px 'JetBrains Mono';letter-spacing:.12em">01 / RESTAURANT</div><div style="font:900 170px Archivo;font-stretch:125%;line-height:1;margin-top:14px;letter-spacing:-.02em">BRASA</div><div style="font:italic 64px 'Instrument Serif';margin-top:-6px">koken op vuur</div></div>`,
 blond:c=>`<div style="text-align:center;color:${c}"><div style="font:500 28px Jost;letter-spacing:.3em">02 · KAPSALON</div><div style="display:flex;justify-content:center;align-items:baseline;margin-top:18px"><span style="font:150px Italiana;letter-spacing:.06em">ATELIER</span><span style="font:120px 'Pinyon Script';color:#d9c3a3;margin-left:-40px;transform:translateY(34px);display:inline-block">Blond</span></div></div>`,
 huid:c=>`<div style="text-align:center;color:${c}"><div style="font:500 28px Mulish;letter-spacing:.3em">03 · HUIDKLINIEK</div><div style="font:400 190px Cormorant;letter-spacing:.22em;line-height:1;margin-top:14px;padding-left:.22em">HUID</div><div style="font:italic 400 58px Cormorant;margin-top:4px">zachte zorg, zichtbaar resultaat</div></div>`,
 moed:c=>`<div style="text-align:center;color:${c}"><div style="font:600 28px Karla;letter-spacing:.2em">04 · COACHING</div><div style="font:italic 300 150px Newsreader;line-height:1;margin-top:16px">Studio Moed</div><div style="font:italic 300 56px Newsreader;margin-top:8px;color:#9aa888">moed is een keuze</div></div>`,
};
const ink={brasa:'#141210',blond:'#ffffff',huid:'#3a2f2a',moed:'#232a20'};
const items={
 h1:`<h1 style="font-size:150px">Vier<br>ondernemers.</h1>`,
 h2:`<h1 style="font-size:150px">Vier<br>websites.</h1>`,
 h3:`<h1 style="font-size:170px;color:#E8F27A"><i>Nul templates.</i></h1>`,
 kick:`<p style="font:700 30px 'DM Sans';letter-spacing:.32em;color:#FAF4ED">MEDIAWOW · WEBDESIGN</p>`,
 end1:`<h1 style="font-size:120px">Elk merk<br>z'n eigen <i style="color:#E8F27A">wereld.</i></h1>`,
 end2:`<p style="font:500 46px 'DM Sans';color:#FAF4ED">Welke past bij jou? Kies 1 – 4 ↓</p>`,
 note:`<p style="font:500 24px 'DM Sans';color:rgba(250,244,237,.6);letter-spacing:.08em">Conceptontwerpen · fictieve merken</p>`,
};
for(const k in lab){items['L'+k]=lab[k](ink[k]);items['W'+k]=lab[k]('#ffffff')}
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:600}});
for(const [k,h] of Object.entries(items)){
 await p.setContent(`<html><head><link rel=stylesheet href="${F}"><style>body{margin:0;background:transparent;display:flex;justify-content:center;padding:30px 0}h1{font-family:'Playfair Display';font-weight:500;color:#FAF4ED;text-align:center;line-height:1;letter-spacing:-.03em;margin:0 40px}h1 i{font-style:italic}p{margin:0}</style></head><body>${h}</body></html>`,{waitUntil:'networkidle'});
 await p.evaluate(()=>document.fonts.ready); await p.screenshot({path:`t_${k}.png`,omitBackground:true});}
await b.close();})();
