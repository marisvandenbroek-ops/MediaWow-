// Rendert de ondertitels en de eindkaart van build_bellen.py als transparante PNG's (1080x1920).
const { chromium } = require('playwright');
const path = require('path');

const LINES = process.argv[2] ? JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8')) : [
  'Hoi, kan ik een tafel reserveren?', 'Mijn man wordt vijftig.', 'We zijn met z’n vieren.',
  'Een zakenlunch, om twaalf uur.', 'Hebben jullie nog plek op vrijdag?', 'Het is een meidenavond.',
  'Een tafel voor tien.', 'Mogen we de wijnkaart alvast zien?', 'Mijn moeder en ik…',
  '…zoeken een bijzondere plek.', 'Wij willen de mooiste tafel.',
];
const CSS = `
@font-face{font-family:Vonca;src:url(fonts/Vonca-Regular.woff) format('woff');font-weight:400}
@font-face{font-family:Vonca;src:url(fonts/Vonca-Light.woff) format('woff');font-weight:300}
@font-face{font-family:Vonca;src:url(fonts/Vonca-Medium.woff) format('woff');font-weight:500}
html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}
.sub{position:absolute;left:70px;right:70px;top:960px;transform:translateY(-50%);text-align:center;
  font-family:Vonca,serif;font-weight:500;font-size:64px;line-height:1.12;letter-spacing:-.01em;color:#FFFDF8;
  text-shadow:0 2px 26px rgba(23,17,14,.95),0 0 10px rgba(23,17,14,.8),0 0 3px rgba(23,17,14,.9)}
.card{position:absolute;inset:0;background:#17110E;color:#FFFDF8;text-align:center}
.card img{position:absolute;left:465px;top:700px;width:150px;height:150px}
.card .t{position:absolute;left:0;right:0;top:900px;font-family:Vonca,serif;font-weight:300;font-size:78px}
.card .t em{font-style:italic}
.card .c{position:absolute;left:0;right:0;top:1040px;font-family:'DM Sans',sans-serif;font-weight:500;
  font-size:22px;letter-spacing:.42em;text-transform:uppercase}`;

(async () => {
  const dir = __dirname, tmp = path.join(dir, 'frames-bellen');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  const shot = async (html, file) => {
    // als bestand in deze map openen, zodat fonts/ en img/ lokaal laden
    const f = path.join(dir, '_tekst.html');
    require('fs').writeFileSync(f, `<!doctype html><html><head><meta charset="utf-8">
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,500&display=block" rel="stylesheet">
      <style>${CSS}</style></head><body>${html}</body></html>`);
    await p.goto('file://' + f);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(tmp, file), omitBackground: true });
  };
  for (let i = 0; i < LINES.length; i++) await shot(`<div class="sub">${LINES[i]}</div>`, `line${String(i).padStart(2, '0')}.png`);
  await shot(`<div class="card"><img src="img/logo-o-ivory.png"><div class="t">LILOU — <em>c’est tout.</em></div>
    <div class="c">Reserveren via lilou-ede.nl</div></div>`, 'card.png');
  require('fs').unlinkSync(path.join(dir, '_tekst.html'));
  await b.close();
})();
