// node render.js  ->  PDF (drukklaar) + PNG (voorbeeld) van beide kaarten
const {chromium} = require('playwright');
const path = require('path');
const KAARTEN = [['teamkaart-voor', '210mm', '297mm', 794, 1123], ['teamkaart', '210mm', '297mm', 794, 1123]];
(async () => {
  const b = await chromium.launch();
  for (const [naam, w, h, pw, ph] of KAARTEN) {
    const p = await b.newPage({viewport: {width: pw, height: ph}, deviceScaleFactor: 3});
    await p.goto('file://' + path.join(__dirname, naam + '.html'));
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
    await p.pdf({path: `export/lilou-kaasplateau-${naam}.pdf`, width: w, height: h, printBackground: true});
    await p.screenshot({path: `export/lilou-kaasplateau-${naam}.png`, fullPage: false});
    await p.close();
  }
  await b.close();
})();
