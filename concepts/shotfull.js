const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const O='/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/';
for(const s of ['brasa','atelier-blond','studio-moed','huid']){
 for(const [w,h,tag] of [[430,932,'m'],[1440,900,'d']]){
 const p=await b.newPage({viewport:{width:w,height:h}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+__dirname+'/'+s+'/index.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
 const sw=await p.evaluate(()=>document.documentElement.scrollWidth);
 await p.screenshot({path:`${O}full_${s}_${tag}.png`,fullPage:true});console.log(s,tag,'scrollW',sw,errs.join('|'));await p.close();}}
await b.close();})();
