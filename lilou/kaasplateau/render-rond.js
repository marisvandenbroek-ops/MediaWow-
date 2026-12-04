// node render-rond.js -> voorbeelden (PNG) + drukbestanden (PDF, 130 x 130 mm, met stippellijn om te snijden)
const {chromium} = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  for (const t of ['donker', 'licht']) {
    const p = await b.newPage({viewport: {width: 1600, height: 900}, deviceScaleFactor: 2});
    await p.goto('file://' + path.join(__dirname, 'rond-voorbeeld.html') + '?t=' + t);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
    await p.screenshot({path: `export/lilou-kaasplateau-rond-${t}.png`}); await p.close();
    const html = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=block" rel="stylesheet">
<style>@font-face{font-family:Vonca;src:url(../lunch-reel/fonts/Vonca-Light.woff) format('woff');font-weight:300}
@font-face{font-family:Vonca;src:url(../lunch-reel/fonts/Vonca-Regular.woff) format('woff');font-weight:400}
@page{size:130mm 130mm;margin:0}html,body{margin:0}.pg{width:130mm;height:130mm;page-break-after:always;background:#fff}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>
<div class="pg" id="v"></div><div class="pg" id="a"></div><script src="rond.js"></script>
<script>v.innerHTML=kaart('${t}','voor',true);a.innerHTML=kaart('${t}','achter',true);</script></body></html>`;
    const f = path.join(__dirname, '_druk.html'); fs.writeFileSync(f, html);
    const d = await b.newPage(); await d.goto('file://' + f);
    await d.evaluate(() => document.fonts.ready); await d.waitForTimeout(500);
    await d.pdf({path: `export/lilou-kaasplateau-rond-${t}-druk.pdf`, width: '130mm', height: '130mm', printBackground: true});
    await d.close(); fs.unlinkSync(f);
  }
  await b.close();
})();
