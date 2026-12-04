const { chromium } = require('playwright'); const fs=require('fs');
const OUT=process.argv[2]; const N=60;
(async()=>{const b=await chromium.launch();
for(const s of ['brasa','atelier-blond','studio-moed','huid']){
 const p=await b.newPage({viewport:{width:430,height:932},deviceScaleFactor:2});
 await p.goto('file://'+__dirname+'/'+s+'/index.html',{waitUntil:'networkidle'}); await p.evaluate(()=>document.fonts.ready);
 fs.mkdirSync(`${OUT}/${s}`,{recursive:true});
 for(let i=0;i<N;i++){
  if(i<46){const intro=Math.min(1,i/16); const e=Math.max(0,(i-14)/31); const ease=e<.5?2*e*e:1-Math.pow(-2*e+2,2)/2;
   await p.evaluate(([a,y])=>{window.__intro=1-Math.pow(1-a,3);scrollTo(0,y)},[intro,Math.round(ease*2200)]); await p.waitForTimeout(60);}
  else{ if(i===46){await p.evaluate(()=>scrollTo(0,0)); await p.click('.menu-btn');} await p.waitForTimeout(70);}
  await p.screenshot({path:`${OUT}/${s}/f${String(i).padStart(3,'0')}.jpg`,type:'jpeg',quality:90});}
 console.log(s); await p.close();}
await b.close();})();
