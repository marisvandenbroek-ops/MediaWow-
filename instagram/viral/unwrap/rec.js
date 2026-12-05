const { chromium } = require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});
await p.goto('file://'+__dirname+'/reel.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);
fs.mkdirSync(__dirname+'/f',{recursive:true});
const T=+process.argv[2]||10,step=+process.argv[3]||1;
for(let i=0;i<T*30;i+=step){await p.evaluate(t=>render(t),i/30);await p.screenshot({path:`${__dirname}/f/${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:90});}
await b.close()})();
