const { chromium } = require('playwright'); const fs=require('fs');
const C='/home/user/MediaWow-/concepts/';
const sites=[['brasa','brasa-editorial',3200],['blond','atelier-blond-v3',3000],['huid','huid-v3',3000],['moed','studio-moed-v3',3200]];
const N=96;
(async()=>{const b=await chromium.launch();
for(const [k,dir,dist] of sites){
 fs.mkdirSync(k,{recursive:true});
 const d=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 await d.goto('file://'+C+dir+'/index.html',{waitUntil:'networkidle'}); await d.evaluate(()=>document.fonts.ready);
 await d.evaluate(()=>{window.__intro=1}); await d.waitForTimeout(300);
 await d.screenshot({path:`${k}/desk.jpg`,type:'jpeg',quality:92}); await d.close();
 const p=await b.newPage({viewport:{width:430,height:932},deviceScaleFactor:2});
 await p.goto('file://'+C+dir+'/index.html',{waitUntil:'networkidle'}); await p.evaluate(()=>document.fonts.ready);
 await p.addStyleTag({content:'html,body{scroll-behavior:auto!important} *,*::before,*::after{transition:none!important;animation:none!important}'});
 await p.evaluate(async()=>{for(let y=0;y<4000;y+=500){scrollTo(0,y);await new Promise(r=>setTimeout(r,80))}scrollTo(0,0)}); await p.waitForTimeout(400);
 for(let i=0;i<N;i++){
  const intro=Math.min(1,i/20); const e=Math.max(0,(i-18)/(N-19)); const ease=e<.5?2*e*e:1-Math.pow(-2*e+2,2)/2;
  await p.evaluate(([a,y])=>{window.__intro=1-Math.pow(1-a,3);scrollTo(0,y)},[intro,Math.round(ease*dist)]);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))); await p.waitForTimeout(30);
  await p.screenshot({path:`${k}/f${String(i).padStart(3,'0')}.jpg`,type:'jpeg',quality:90});}
 console.log(k); await p.close();}
await b.close();})();
