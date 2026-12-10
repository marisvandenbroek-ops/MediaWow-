const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
for(const [id,h] of [['feed1',1350],['feed2',1350],['story',1920],['story2',1920]]){
const p=await b.newPage({viewport:{width:1080,height:h}});await p.goto('file://'+__dirname+'/cadeau.html#'+id);
await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
const r=await p.evaluate(()=>[...document.querySelectorAll('#'+location.hash.slice(1)+' .c')].map(e=>{const rg=document.createRange();rg.selectNodeContents(e);const q=e.tagName=='IMG'?e.getBoundingClientRect():rg.getBoundingClientRect();return [e.textContent.slice(0,20),Math.round(q.left),Math.round(q.right),Math.round(q.top),Math.round(q.bottom)]}));
console.log(id,JSON.stringify(r));
await p.screenshot({path:__dirname+'/lilou-cadeaubon-'+id+'.jpg',type:'jpeg',quality:95});await p.close()}
await b.close();})()
