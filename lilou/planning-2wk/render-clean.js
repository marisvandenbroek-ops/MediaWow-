const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
const ids=['a1','a2','a3','a4','a5','b1','b2','c1','d1','e1','e2','e3','e4','e5','f1','g1'];
for(const id of ids){const st=id==='b2';const p=await b.newPage({viewport:{width:1080,height:st?1920:1350}});
await p.goto('file://'+__dirname+'/posts-clean.html#'+id);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
await p.screenshot({path:__dirname+'/lilou-plan-clean-'+id+'.jpg',type:'jpeg',quality:90});await p.close();}
await b.close();})()
