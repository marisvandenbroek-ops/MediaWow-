const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:900}});
await p.setContent(`<html><head><link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;1,500&display=swap"><style>body{margin:0;background:transparent}
h1{font-family:'Playfair Display';font-weight:500;color:#FFF4D6;text-align:center;font-size:118px;line-height:1;letter-spacing:-.03em;margin:120px 90px;text-shadow:0 0 18px rgba(20,4,6,.95),0 4px 40px rgba(20,4,6,.9),0 0 4px rgba(0,0,0,.8)}h1 i{font-style:italic}</style></head><body><h1>Ik, als er <i>wéér</i> een website live gaat.</h1></body></html>`,{waitUntil:'networkidle'});
await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:'/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/dans/tekst.png',omitBackground:true});await b.close();})();
