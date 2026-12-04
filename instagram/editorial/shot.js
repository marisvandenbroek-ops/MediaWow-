const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:1400}});
await p.goto('file://'+__dirname+'/tiles.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
for(let i=1;i<=12;i++){await p.locator('#t'+i).screenshot({path:`tile-${String(i).padStart(2,'0')}.jpg`,type:'jpeg',quality:92});}
await b.close();})();
