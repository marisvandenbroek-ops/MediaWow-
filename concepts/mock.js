const { chromium } = require('playwright');const fs=require('fs');const d=f=>'data:image/png;base64,'+fs.readFileSync(f).toString('base64');
const T=__dirname+'/export/portfolio/';
const sites={brasa:['#1d1512','BRASA','Restaurant'],'atelier-blond':['#e9e1d4','Atelier Blond','Kapsalon'],'studio-moed':['#d4d9c3','Studio Moed','Coach'],huid:['#ecd6cf','Huid.','Huidkliniek']};
(async()=>{const b=await chromium.launch();
for(const s of Object.keys(sites)){
 for(const [w,h,n] of [[1440,900,'d'],[430,932,'m']]){const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:n==='m'?2:1});
  await p.goto('file://'+__dirname+'/export/'+s+'/index.html',{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
  await p.screenshot({path:T+`_${s}_${n}.png`});await p.close();}
 const [bg,name,sec]=sites[s]; const dark=s==='brasa';
 const p=await b.newPage({viewport:{width:1600,height:1200}});
 await p.setContent(`<html><body style="margin:0;width:1600px;height:1200px;background:${bg};position:relative;overflow:hidden;font-family:sans-serif">
 <div style="position:absolute;left:90px;top:150px;width:1180px;border-radius:14px;overflow:hidden;box-shadow:0 40px 90px rgba(0,0,0,.35);background:#fff">
  <div style="height:38px;background:${dark?'#2a211d':'#f1ede6'};display:flex;gap:8px;align-items:center;padding-left:16px"><i style="width:12px;height:12px;border-radius:50%;background:#e66"></i><i style="width:12px;height:12px;border-radius:50%;background:#eb5"></i><i style="width:12px;height:12px;border-radius:50%;background:#6c6"></i></div>
  <img src="${d(T+`_${s}_d.png`)}" style="display:block;width:1180px"></div>
 <div style="position:absolute;right:90px;top:330px;width:330px;height:715px;border-radius:52px;background:#111;padding:12px;box-shadow:0 40px 90px rgba(0,0,0,.4)"><img src="${d(T+`_${s}_m.png`)}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:42px;display:block"></div>
 <div style="position:absolute;left:92px;top:60px;font:600 28px sans-serif;color:${dark?'#f3e7d8':'#2a2420'}">${name} <span style="opacity:.55;font-weight:400">· ${sec} · concept</span></div>
 </body></html>`);await p.waitForTimeout(300);
 await p.screenshot({path:T+`${s}.jpg`,type:'jpeg',quality:88});await p.close();}
await b.close();})();
