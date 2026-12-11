const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});
await p.goto('file://'+__dirname+'/reel.html');await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(800);
const only=process.argv.slice(2).map(Number);
if(only.length){for(const t of only){await p.evaluate(t=>seek(t),t);await p.screenshot({path:__dirname+`/still-${t}.jpg`,type:'jpeg',quality:85})}await b.close();return}
fs.mkdirSync(__dirname+'/frames',{recursive:true});const N=Math.round(13.4*30);
for(let i=0;i<N;i++){await p.evaluate(t=>seek(t),i/30);await p.screenshot({path:__dirname+`/frames/f${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:92})}
await b.close()})()
