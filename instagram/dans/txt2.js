const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1100}});
await p.setContent(`<html><head><link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500&display=swap"><style>body{margin:0;background:transparent}
h1{font-family:'Playfair Display';font-weight:500;color:#FFF4D6;text-align:center;font-size:150px;line-height:1.02;letter-spacing:-.045em;margin:60px 0;transform:scaleX(.86);text-shadow:0 0 16px rgba(20,4,6,.55),0 4px 30px rgba(20,4,6,.45)}</style></head>
<body><h1>Ik… als<br>er wéér<br>een<br>website<br>live gaat.</h1></body></html>`,{waitUntil:'networkidle'});
await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:'/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/dans/tekst2.png',omitBackground:true});await b.close();})();
