const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const O='/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/';
for(const s of ['atelier-blond','studio-moed','huid'])for(const [w,h,t] of [[1440,900,'d'],[390,844,'m']]){const p=await b.newPage({viewport:{width:w,height:h}});const er=[];p.on('pageerror',e=>er.push(e.message));
await p.goto('file://'+__dirname+'/'+s+'-editorial/index.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
const sw=await p.evaluate(()=>document.documentElement.scrollWidth);await p.screenshot({path:O+'e3_'+s+'_'+t+'.png',fullPage:true});console.log(s,t,sw,er);await p.close();}
await b.close();})();
