const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
for(let i=1;i<=6;i++){const p=await b.newPage({viewport:{width:1080,height:1350}});
await p.goto('file://'+__dirname+'/carrousel.html#s'+i);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
const r=await p.evaluate(()=>[...document.querySelectorAll('#'+location.hash.slice(1)+' .c, #'+location.hash.slice(1)+' .band')].map(e=>{const q=e.getBoundingClientRect();return [e.textContent.trim().slice(0,18),Math.round(q.top),Math.round(q.bottom)]}));console.log(i,JSON.stringify(r));
await p.screenshot({path:__dirname+`/lilou-12oclock-carrousel-${i}.jpg`,type:'jpeg',quality:94});await p.close()}
await b.close()})()
