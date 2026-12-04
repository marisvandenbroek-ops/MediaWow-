const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:1400}});
fs.mkdirSync('out',{recursive:true});
await p.goto('file://'+__dirname+'/tiles.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
for(let i=1;i<=12;i++){await p.locator('#t'+i).screenshot({path:`out/p${i}-1.jpg`,type:'jpeg',quality:93});}
await p.goto('file://'+__dirname+'/slides.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
const ids=await p.$$eval('section',s=>s.map(x=>x.id));
for(const id of ids){await p.locator('#'+id).screenshot({path:`out/${id}.jpg`,type:'jpeg',quality:93});}
await b.close();})();
