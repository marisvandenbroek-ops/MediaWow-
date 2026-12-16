const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
for(const [id,h] of [['feed',1350],['story',1920]]){const p=await b.newPage({viewport:{width:1080,height:h}});
await p.goto('file://'+__dirname+'/sunday-083-clean.html#'+id);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
await p.screenshot({path:__dirname+'/lilou-sunday-bites-clean-'+id+'.jpg',type:'jpeg',quality:93});await p.close();}
await b.close();})()
