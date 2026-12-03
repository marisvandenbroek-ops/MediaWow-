const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();
for(const s of ['brasa','atelier-blond','studio-moed','huid']){
 const p=await b.newPage({viewport:{width:430,height:932},deviceScaleFactor:1});
 await p.goto('file://'+__dirname+'/'+s+'/index.html',{waitUntil:'networkidle'}); await p.evaluate(()=>document.fonts.ready); await p.waitForTimeout(500);
 await p.screenshot({path:`/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/c_${s}_1.png`});
 await p.evaluate(()=>scrollTo(0,1000)); await p.waitForTimeout(400);
 await p.screenshot({path:`/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/c_${s}_2.png`}); await p.close();}
await b.close();})();
