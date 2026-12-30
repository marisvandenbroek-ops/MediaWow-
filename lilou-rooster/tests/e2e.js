// Browsertests voor de rooster-app (demo-modus). Draai met: node tests/e2e.js
// Start een eigen webserver, doorloopt de belangrijkste stromen als medewerker en directie
// en stopt met een foutcode zodra iets niet klopt.
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  // Tests draaien altijd in demo-modus: nooit tegen de echte database
  if (p.endsWith('config.js')) {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(fs.readFileSync(p, 'utf8').replace(/supabaseUrl: '[^']*'/, "supabaseUrl: ''").replace(/supabaseAnonKey: '[^']*'/, "supabaseAnonKey: ''"));
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

let passed = 0;
const errors = [];
const pages = [];
const SHOTS = process.env.E2E_SHOTS;   // map voor schermafbeeldingen bij fouten (optioneel)
async function test(name, fn) {
  if (process.env.ONLY && !process.env.ONLY.split('|').some(o => name.includes(o))) return;
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) {
    console.log('  FOUT ' + name + '\n       ' + e.message.split('\n').slice(0, 6).join(' / ') + (process.env.STACK ? e.stack : '')); process.exitCode = 1;
    if (SHOTS) for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(SHOTS, `fout-${passed}-${i}.png`) }).catch(() => {});
    // open vensters sluiten zodat volgende tests niet blokkeren
    for (const p of pages) await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())).catch(() => {});
  }
}

(async () => {
  await new Promise(r => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const watch = p => { p.on('pageerror', e => errors.push(e.message)); pages.push(p); return p; };
  const fresh = async (page, hash) => { await page.goto(URL + hash); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.reload(); await page.waitForSelector('[data-demo]'); };
  // tabblad openen; op de telefoon staan sommige tabbladen onder 'Meer'
  const tab = async (page, t) => { const b = await page.$(`[data-tab=${t}]`); if (b && await b.isVisible()) return b.click();
    // medewerker: Team, Open en Beschikbaar zijn tabjes bovenin het Rooster
    if (!b && ['planning', 'diensten', 'beschikbaar'].includes(t)) { if (!(await page.$(`[data-gotab=${t}]`))) await page.click('[data-tab=mijn]'); return page.click(`[data-gotab=${t}]`); }
    await page.click('[data-more]'); await page.click(`main#view [data-mgo=${t}]`); };
  // na het inloggen: de dagelijkse herinnering voor de afspraken wegtikken (eigen test hieronder)
  const login = async (page, name) => { await page.click(`[data-demo]:has-text("${name}")`); await page.waitForSelector('#view > *', { state: 'attached' }); await page.waitForTimeout(200);
    await page.evaluate(() => { try { const id = window.__rooster?.S?.me?.id; if (id) localStorage.setItem('rulesNag:' + id, new Date().toISOString().slice(0, 10)); } catch (e) { /* */ } });
    await page.waitForTimeout(700); const n = await page.$('dialog[open] [data-rulesnow]'); if (n) await page.click('dialog[open] [data-close]:has-text("Later")'); };
  const logout = async (page, hash) => { const b = await page.$('[data-usermenu]'); if (b && await b.isVisible()) { await b.click(); await page.click('.umenu [data-logout]'); } else { await page.click('[data-more]'); await page.click('main#view [data-mout]'); } await page.goto(URL + hash); await page.waitForSelector('[data-demo]'); };   // op de telefoon via Meer
  const noViewError = async page => assert.ok(!(await page.$('#view .msg.err')), 'foutmelding op de pagina: ' + (await page.$eval('#view .msg.err', e => e.textContent).catch(() => '')));
  const demoDb = page => page.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); return { k, db: JSON.parse(localStorage.getItem(k)) }; });
  const setDemoDb = (page, fn, arg) => page.evaluate(([src, a]) => {
    const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
    new Function('db', 'a', src)(db, a); localStorage.setItem(k, JSON.stringify(db));
  }, [fn, arg]);
  const pad = n => String(n).padStart(2, '0');

  console.log('Inloggen');
  const desk = watch(await browser.newPage({ viewport: { width: 1360, height: 900 } }));
  await test('directielink toont alleen directie', async () => {
    await fresh(desk, '#directie');
    const names = await desk.$$eval('[data-demo]', x => x.map(b => b.textContent));
    assert.ok(names.length === 2 && names.every(n => /leidinggevende/.test(n)), names.join(','));
  });
  await test('personeelslink toont alleen medewerkers', async () => {
    await fresh(desk, '#personeel');
    const names = await desk.$$eval('[data-demo]', x => x.map(b => b.textContent));
    assert.ok(names.length >= 4 && names.every(n => !/leidinggevende/.test(n)), names.join(','));
  });

  await test('inlogscherm schuift niet zijwaarts op smalle telefoons (320–390 px)', async () => {
    for (const w of [320, 375, 390]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 760 }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      for (const h of ['#directie', '#personeel', '']) {
        await p.goto(URL + h); await p.waitForSelector('[data-demo]');
        const bad = await p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('.auth *')].filter(el => el.getBoundingClientRect().right > W + 1).map(el => el.className).slice(0, 3); });
        assert.deepStrictEqual(bad, [], `${w}px ${h || 'alles'}: te breed: ${bad.join(', ')}`);
      }
      await ctx.close();
    }
  });

  await test('invulvelden op de telefoon minimaal 16px (anders zoomt de iPhone in en schuift het beeld)', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    const small = [];
    for (const t of ['mijn', 'diensten', 'beschikbaar', 'aanvragen']) {
      await tab(p, t); await p.waitForTimeout(150);
      small.push(...await p.$$eval('input:not([type=checkbox]):not([type=radio]), select, textarea', els => els.filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => (e.name || e.className || e.tagName))));
    }
    await ctx.close();
    assert.deepStrictEqual([...new Set(small)], [], 'te kleine invulvelden');
  });

  console.log('Alle schermen laden');
  await test('directie: alle tabbladen zonder fouten', async () => {
    await fresh(desk, '#directie'); await login(desk, 'Mark');
    for (const t of ['planning', 'klokken', 'aanvragen', 'team', 'uren']) { await tab(desk, t); await desk.waitForTimeout(150); await noViewError(desk); }
    for (const rt of ['verlof', 'ruilen', 'open', 'beschikbaar']) { await tab(desk, 'aanvragen'); await desk.click(`[data-rt=${rt}]`); await desk.waitForTimeout(150); await noViewError(desk); }
  });
  const mob = watch(await (await browser.newContext({ ...devices['iPhone 13'] })).newPage());
  await test('medewerker (mobiel): alle tabbladen zonder fouten en zonder horizontaal scrollen', async () => {
    await fresh(mob, '#personeel'); await login(mob, 'Sanne');
    for (const t of ['mijn', 'planning', 'diensten', 'beschikbaar', 'aanvragen']) {
      await tab(mob, t); await mob.waitForTimeout(150); await noViewError(mob);
      assert.ok(await mob.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontaal scrollen op ' + t);
    }
  });

  console.log('Klokken');
  await test('inklokken via wifi, uitklokken via gps', async () => {
    await tab(mob, 'klokken'); await mob.click('[data-demoloc=wifi]'); await mob.click('[data-clock=in]'); await mob.waitForSelector('[data-clock=uit]');
    await mob.click('[data-demoloc=op]'); await mob.waitForSelector('[data-clock=uit]'); await mob.click('[data-clock=uit]');
    // na het einde van de demodienst vraagt de app terecht naar overuren: 'Nee' is al gekozen
    await mob.waitForSelector('[data-clock=in], dialog[open]:has-text("Heb je langer gewerkt")');
    if (await mob.$('dialog[open]:has-text("Heb je langer gewerkt")')) await mob.click('dialog[open] [data-otno]');
    await mob.waitForSelector('[data-clock=in]');
  });
  await test('thuis inklokken vraagt om een reden', async () => {
    await mob.click('[data-demoloc=buiten]'); await mob.waitForSelector('[data-clock=in]'); await mob.click('[data-clock=in]');
    await mob.waitForSelector('dialog textarea[name=reason]'); await mob.click('dialog [data-close]');
  });
  await test('na einde dienst uitklokken vraagt naar overuren; telt mee tot einde dienst', async () => {
    await setDemoDb(mob, `
      const e = db.employees.find(x => x.name.startsWith('Sanne')); const now = new Date(), st = new Date(now - 150*60000), en = new Date(now - 30*60000);
      const p = n => String(n).padStart(2,'0'), hm = d => p(d.getHours())+':'+p(d.getMinutes()), ds = st.getFullYear()+'-'+p(st.getMonth()+1)+'-'+p(st.getDate());
      db.shifts = db.shifts.filter(s => !(s.employee_id === e.id && s.date === ds));
      db.shifts.push({ id: 't-shift', employee_id: e.id, date: ds, start_time: hm(st), end_time: hm(en), break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.entries = db.entries.filter(x => !(x.employee_id === e.id && !x.clock_out));
      db.entries.push({ id: 't-entry', employee_id: e.id, clock_in: new Date(now - 160*60000).toISOString(), clock_out: null, break_minutes: 0, break_started_at: null, flags: [], status: 'open', edited: false });`);
    await mob.reload(); await mob.click('[data-tab=klokken]'); await mob.waitForSelector('[data-clock=uit]'); await mob.click('[data-demoloc=wifi]'); await mob.waitForSelector('[data-clock=uit]');
    await mob.click('[data-clock=uit]'); await mob.waitForSelector('dialog[open] [data-otno]');
    // twee grote knoppen; 'langer gewerkt' vraagt eerst wat je hebt gedaan
    await mob.click('dialog[open] [data-otyes]'); await mob.click('dialog[open] button[value=save]'); assert.ok(await mob.$('dialog[open] [name=why]'), 'uitklokken zonder reden is gelukt');
    await mob.click('dialog[open] [data-close]');
    await mob.click('[data-clock=uit]'); await mob.waitForSelector('dialog[open] [data-otno]'); await mob.click('dialog[open] [data-otno]'); await mob.waitForSelector('[data-clock=in]');
    const { db } = await demoDb(mob); const x = db.entries.find(e => e.id === 't-entry');
    assert.ok(x.clock_out && !x.overtime_status, 'geen overuren-aanvraag bij "nee"');
  });
  await test('vergeten uit te klokken: automatisch uitgeklokt + melding', async () => {
    await setDemoDb(mob, `
      const e = db.employees.find(x => x.name.startsWith('Sanne')); const now = new Date(), st = new Date(now - 540*60000), en = new Date(now - 300*60000);
      const p = n => String(n).padStart(2,'0'), hm = d => p(d.getHours())+':'+p(d.getMinutes()), ds = st.getFullYear()+'-'+p(st.getMonth()+1)+'-'+p(st.getDate());
      db.shifts = db.shifts.filter(s => s.id !== 't-shift'); db.entries = db.entries.filter(x => x.id !== 't-entry');
      db.shifts.push({ id: 't-shift2', employee_id: e.id, date: ds, start_time: hm(st), end_time: hm(en), break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.entries.push({ id: 't-entry2', employee_id: e.id, clock_in: st.toISOString(), clock_out: null, break_minutes: 0, break_started_at: null, flags: [], status: 'open', edited: false });`);
    await mob.reload(); await mob.click('[data-tab=klokken]'); await mob.waitForSelector('[data-clockcard]');
    const { db } = await demoDb(mob); const x = db.entries.find(e => e.id === 't-entry2');
    assert.ok(x.clock_out && x.flags.includes('auto_uit'), 'niet automatisch uitgeklokt');
    assert.ok(db.notifications.some(n => n.title === 'Automatisch uitgeklokt'), 'geen melding');
  });

  console.log('Ruilen, open diensten, beschikbaarheid');
  await test('lopend ruilverzoek: dienst niet opnieuw te kiezen; dubbelklik maakt één verzoek', async () => {
    // zorg dat Daan altijd een komende dienst heeft, welke dag of tijd het ook is
    await setDemoDb(mob, `const d = db.employees.find(e => e.name.startsWith('Daan')); const t = new Date(Date.now() + 2 * 864e5);
      db.shifts.push({ id: 'test-daan-' + Date.now(), employee_id: d.id, date: t.toISOString().slice(0, 10), start_time: '17:00', end_time: '23:00', break_minutes: 30, position: 'Bar', note: '', published: true });`);
    await mob.reload(); await mob.waitForSelector('.segtabs, [data-demo]');
    await logout(mob, '#personeel'); await login(mob, 'Daan');
    await tab(mob, 'diensten'); await mob.click('[data-fab]'); await mob.click('dialog[open] [data-fabswap]'); await mob.waitForSelector('dialog [name=shift_id]');
    const disabled = await mob.$$eval('dialog [name=shift_id] option[disabled]', o => o.length);
    assert.ok(disabled >= 1, 'bezette dienst niet uitgeschakeld');
    const before = (await demoDb(mob)).db.swaps.length;
    await mob.dblclick('dialog button[value=save]'); await mob.waitForTimeout(400);
    assert.strictEqual((await demoDb(mob)).db.swaps.length, before + 1);
  });
  await test('aanmelden voor open dienst', async () => {
    await logout(mob, '#personeel'); await login(mob, 'Noor');
    await tab(mob, 'diensten'); await mob.click('[data-apply] >> nth=0'); await mob.waitForSelector('[data-withdraw]');
  });
  await test('beschikbaarheid opslaan', async () => {
    await tab(mob, 'beschikbaar'); await mob.click('[data-fill=hele_dag]'); await mob.click('#avform button.primary'); await mob.waitForTimeout(200);
    assert.match(await mob.textContent('.avfoot .hint'), /7 van 7/);
  });
  await test('verlof aanvragen', async () => {
    await tab(mob, 'aanvragen');
    const before = (await demoDb(mob)).db.requests.length;
    await mob.click('[data-reqnew]'); await mob.waitForSelector('dialog[open] [name=start_date]');
    await mob.click('dialog[open] button[value=save]'); await mob.waitForTimeout(250);
    assert.ok(await mob.$('dialog[open] [name=start_date]'), 'zonder datum mag het venster niet sluiten');
    assert.strictEqual((await demoDb(mob)).db.requests.length, before, 'zonder datum mag er geen aanvraag verstuurd worden');
    const d = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    await mob.fill('dialog[open] [name=start_date]', d); await mob.dispatchEvent('dialog[open] [name=start_date]', 'change');
    await mob.waitForSelector('dialog[open] [data-rqsum]:has-text("1 dag")');
    await mob.click('dialog[open] button[value=save]'); await mob.waitForSelector('.toast:has-text("Aanvraag verstuurd")');
    assert.strictEqual((await demoDb(mob)).db.requests.length, before + 1);
    await mob.click('.lrq.flash, .lrq >> nth=0'); await mob.waitForSelector('dialog[open] [data-delreq]');
    await mob.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
  });
  await test('ziek melden via de knop "Ik ben ziek"', async () => {
    await mob.click('[data-more]'); await mob.click('[data-msick]'); await mob.waitForSelector('dialog .warnbox:has-text("Eerst bellen")');
    const before = (await demoDb(mob)).db.requests.filter(r => r.type === 'ziek').length;
    await mob.click('dialog button[value=save]'); await mob.waitForSelector('.toast:has-text("Ziekmelding verstuurd")');
    const { db } = await demoDb(mob);
    assert.strictEqual(db.requests.filter(r => r.type === 'ziek').length, before + 1);
    assert.ok(db.notifications.some(n => /Ziekmelding/.test(n.title || '') && /ziek gemeld/.test(n.body || '')), 'directie krijgt geen duidelijke ziekmelding');
  });

  console.log('Directie');
  const shared = watch(await browser.newPage({ viewport: { width: 1360, height: 900 } }));
  await test('ruil goedkeuren past rooster aan', async () => {
    await fresh(shared, '#personeel'); await login(shared, 'Sanne');
    await tab(shared, 'diensten'); await shared.click('[data-accept] >> nth=0'); await shared.click('dialog button[value=save]'); await shared.waitForTimeout(200);
    await logout(shared, '#directie'); await login(shared, 'Mariska');
    await tab(shared, 'aanvragen'); await shared.click('[data-rt=ruilen]'); await shared.waitForSelector('[data-swok]');
    const { db: before } = await demoDb(shared); const w = before.swaps.find(x => x.status === 'accepted');
    await shared.click('[data-swok]'); await shared.waitForTimeout(300);
    const { db } = await demoDb(shared);
    assert.strictEqual(db.shifts.find(s => s.id === w.shift_id).employee_id, w.taken_by);
  });
  await test('verlof goedkeuren schrijft uren af van het saldo', async () => {
    await shared.click('[data-rt=verlof]'); await shared.click('article.req:has-text("Vakantie") [data-ok]'); await shared.waitForSelector('dialog [name=hours]');
    const hours = Number(await shared.inputValue('dialog [name=hours]')); assert.ok(hours > 0, 'geen urenvoorstel');
    await shared.click('dialog button[value=save]'); await shared.waitForTimeout(300);
    const { db } = await demoDb(shared); assert.ok(db.requests.some(r => r.status === 'approved' && Number(r.leave_hours) === hours));
  });
  await test('verlof goedkeuren met ingeplande dienst: wordt een open dienst', async () => {
    const ds = await shared.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 30); const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); });
    await setDemoDb(shared, `const e = db.employees.find(x => x.name === 'Mehmet Yilmaz');
      db.shifts.push({ id: 'vk1', employee_id: e.id, date: a, start_time: '12:00', end_time: '20:00', break_minutes: 30, position: 'Keuken', note: '', published: true });
      db.requests.push({ id: 'rq-vk1', employee_id: e.id, type: 'vrij', start_date: a, end_date: a, note: '', status: 'pending', created_at: new Date().toISOString() });`, ds);
    await shared.reload(); await shared.waitForSelector('[data-tab=aanvragen]'); await tab(shared, 'aanvragen');
    await shared.click('[data-rt=verlof]'); await shared.click('[data-ok="rq-vk1"]'); await shared.waitForSelector('dialog [name=conflict][value=open]');
    assert.ok(await shared.isChecked('dialog [name=conflict][value=open]'), 'open dienst is niet de standaardkeuze');
    await shared.click('dialog button[value=save]'); await shared.waitForSelector('.toast:has-text("open dienst")');
    const { db } = await demoDb(shared);
    assert.equal(db.shifts.find(s => s.id === 'vk1').employee_id, null, 'dienst is niet open gemaakt');
    assert.equal(db.requests.find(r => r.id === 'rq-vk1').status, 'approved');
  });
  await test('Arbeidstijdenwet: nachtdienst van 17-jarige gemarkeerd', async () => {
    await tab(shared, 'planning'); await shared.waitForSelector('table.grid');
    const t = (await shared.$$eval('.chip.atw', es => es.map(e => e.title))).join(' | '); assert.match(t, /17-jarigen/);
  });
  await test('loonkosten in uren en export per functie', async () => {
    await tab(shared, 'uren'); await shared.waitForSelector('.exports');
    assert.match(await shared.textContent('table.list tfoot'), /€/);
    const rows = await shared.evaluate(() => document.querySelector('[data-csv=kosten]') !== null); assert.ok(rows);
  });
  await test('export levert een echt CSV-bestand op (urenoverzicht en loonkosten)', async () => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark'); await tab(p, 'uren'); await p.waitForSelector('.exports');
    for (const [k, header] of [['payroll', 'Gewerkte uren (netto)'], ['kosten', 'Kostenplaats (functie)'], ['klok', 'Telt mee (u)'], ['team', 'Geboortedatum;Leeftijd']]) {
      if (!(await p.isVisible(`[data-csv=${k}]`))) await p.click('details.moreexp summary');
      const [dl] = await Promise.all([p.waitForEvent('download'), p.click(`[data-csv=${k}]`)]);
      const txt = fs.readFileSync(await dl.path(), 'utf8');
      assert.ok(txt.includes(header), `${k}: kolom "${header}" ontbreekt`);
      assert.ok(txt.split('\n').length > 1, `${k}: geen regels`);
    }
    await ctx.close();
  });
  await test('in een voorbeeldweergave (zoals de demo) geen valse download-melding, wel een voorbeeld', async () => {
    const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await p.setContent(`<iframe src="${URL}#directie" sandbox="allow-scripts allow-same-origin allow-forms allow-modals" style="width:1360px;height:950px;border:0"></iframe>`);
    let downloaded = false; p.on('download', () => (downloaded = true));
    const f = await (await p.waitForSelector('iframe')).contentFrame();
    await f.waitForSelector('[data-demo]'); await f.click('[data-demo]:has-text("Mark")'); await f.waitForSelector('#view > *', { state: 'attached' });
    await tab(f, 'uren'); await f.waitForSelector('.exports'); await f.click('[data-csv=payroll]');
    await f.waitForSelector('dialog .exportprev');
    assert.ok(!(await f.$('.toast:has-text("gedownload")')), 'valse melding "gedownload"');
    assert.ok(!downloaded);
    await p.close();
  });
  await test('klokregistratie aanpassen komt in de geschiedenis', async () => {
    // zorg voor een afgeronde registratie van vandaag (op maandagochtend is er anders nog niets)
    await setDemoDb(shared, `const e = db.employees.find(x => x.name.startsWith('Sanne')); const now = Date.now();
      db.entries.push({ id: 't-clk', employee_id: e.id, clock_in: new Date(now - 3 * 3600e3).toISOString(), clock_out: new Date(now - 2 * 3600e3).toISOString(), break_minutes: 0, break_started_at: null, flags: [], status: 'pending', edited: false });`);
    await shared.reload(); await shared.waitForSelector('[data-tab=klokken]');
    await tab(shared, 'klokken'); await shared.click('[data-cf=all]');
    for (let i = 0; i < 2 && !(await shared.waitForSelector('article.entry [data-eedit]', { timeout: 1500 }).catch(() => null)); i++) { await shared.click('[data-act=prev]'); }
    await shared.click('article.entry [data-eedit] >> nth=0');
    await shared.waitForSelector('dialog [name=break_minutes]'); await shared.fill('dialog [name=manager_note]', 'Testnotitie'); await shared.click('dialog button[value=save]'); await shared.waitForTimeout(200);
    await shared.click('article.entry:has-text("Testnotitie") [data-eedit]'); await shared.click('dialog [data-history] summary'); await shared.waitForSelector('dialog .auditlist');
    assert.match(await shared.textContent('dialog .auditlist'), /Testnotitie/);
  });
  await test('nieuwe medewerker: uitnodiging wordt meteen verstuurd en status zichtbaar', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'team'); await shared.click('[data-new]'); await shared.waitForSelector('dialog [name=send_invite]');
    assert.ok(await shared.isChecked('dialog [name=send_invite]'), 'vinkje uitnodigen staat niet standaard aan');
    await shared.fill('dialog [name=name]', 'Lisa de Jong'); await shared.fill('dialog [name=email]', 'lisa@voorbeeld.nl');
    await shared.click('dialog button[value=save]'); await shared.waitForTimeout(300);
    assert.match(await shared.textContent('tr:has-text("Lisa de Jong")'), /uitgenodigd/);
    await shared.click('tr:has-text("Lisa de Jong")'); await shared.waitForSelector('dialog [data-sendinvite]');
    assert.match(await shared.textContent('dialog [data-sendinvite]'), /opnieuw/);
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  });
  await test('publiceren meldt dat medewerkers hun rooster per mail krijgen', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'planning'); await shared.click('[data-act=next]'); await shared.waitForTimeout(200);
    await shared.click('td.cell.editable >> nth=0'); await shared.waitForSelector('dialog [name=start_time]');
    await shared.click('dialog button[value=save]');
    // na inplannen vraagt de app meteen of de week gepubliceerd moet worden
    await shared.waitForSelector('dialog[open]:has-text("Nu publiceren?")'); await shared.click('dialog[open] button[value=save]');
    await shared.waitForSelector('.toast:has-text("per mail")');
    await shared.click('[data-act=today]');
  });
  await test('alles publiceren: concepten in meerdere weken in één keer', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'planning'); await shared.click('[data-act=today]');
    for (const wk of [2, 3]) {
      await setDemoDb(shared, `const m=new Date(); m.setDate(m.getDate()-((m.getDay()+6)%7)+7*a); const p=x=>String(x).padStart(2,'0'); const d=m.getFullYear()+'-'+p(m.getMonth()+1)+'-'+p(m.getDate());
        db.shifts.push({ id: 'pa'+a, employee_id: db.employees[2].id, date: d, start_time: '12:00', end_time: '18:00', break_minutes: 0, position: 'Bediening', note: '', published: false });`, wk);
    }
    await shared.reload(); await shared.waitForSelector('[data-tab=planning]'); await tab(shared, 'planning');
    await shared.waitForSelector('[data-act=publishall]'); await shared.click('[data-act=publishall]'); await shared.click('dialog[open] button[value=save]');
    await shared.waitForSelector('.toast:has-text("gepubliceerd")');
    const left = await shared.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); return JSON.parse(localStorage.getItem(k)).shifts.filter(s => s.id.startsWith('pa') && !s.published).length; });
    assert.equal(left, 0);
    assert.ok(!(await shared.$('[data-act=publishall]')), 'balk verdwijnt na publiceren');
  });
  await test('instellingen: functie en snelkeuze-dienst toevoegen werkt door in het inplanvenster', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await shared.click('[data-usermenu]'); await shared.click('[data-gosettings]'); await shared.waitForSelector('[data-posadd]'); await shared.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    await shared.fill('[data-posadd] [name=pos]', 'Runner'); await shared.click('[data-posadd] button'); await shared.waitForSelector('.posrow:has-text("Runner")');
    await shared.click('[data-tpladd]'); await shared.fill('.tplrow >> nth=-1 >> [name=label]', 'Brunch'); await shared.fill('.tplrow >> nth=-1 >> [name=start]', '10:00'); await shared.fill('.tplrow >> nth=-1 >> [name=end]', '15:00');
    await shared.click('[data-tplform] button.primary'); await shared.waitForSelector('.toast:has-text("Snelkeuze")');
    await tab(shared, 'planning'); await shared.click('td.cell.editable >> nth=0'); await shared.waitForSelector('dialog [name=position]');
    assert.ok((await shared.$$eval('dialog [name=position] option', o => o.map(x => x.textContent))).includes('Runner'), 'nieuwe functie staat niet in de lijst');
    await shared.waitForSelector('dialog .tpl:has-text("Brunch")');
    await shared.click('dialog .tpl:has-text("Brunch")'); assert.equal(await shared.inputValue('dialog [name=start_time]'), '10:00');
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  });
  await test('bezetting: norm per weekdag en gasten tonen tekort per functie', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await shared.click('[data-usermenu]'); await shared.click('[data-gosettings]'); await shared.waitForSelector('[data-staffform]'); await shared.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    for (let wd = 0; wd < 7; wd++) await shared.fill(`[data-staff="${wd}"][data-pos="Afwas"]`, '1');
    await shared.fill('[data-ratio="Bediening"]', '20');
    await shared.click('[data-staffform] button.primary'); await shared.waitForSelector('.toast:has-text("Bezetting opgeslagen")');
    await tab(shared, 'planning'); await shared.waitForSelector('.covrow');
    assert.ok(await shared.$('.covrow .covp.short:has-text("Afwas 0/1")'), 'tekort afwas niet zichtbaar');
    await shared.fill('.covrow [data-guests] >> nth=0', '100'); await shared.press('.covrow [data-guests] >> nth=0', 'Tab');
    await shared.waitForSelector('.covrow .covp:has-text("/5")');
  });
  await test('gesloten dag: zichtbaar in de planning en waarschuwing bij een dienst', async () => {
    await shared.click('[data-usermenu]'); await shared.click('[data-gosettings]'); await shared.waitForSelector('[data-dayform]'); await shared.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    const ds = await shared.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 2); const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); });
    await shared.click('[data-dayadd]'); await shared.fill('.spdrow >> nth=-1 >> [name=date]', ds); await shared.fill('.spdrow >> nth=-1 >> [name=label]', 'Personeelsuitje');
    await shared.click('[data-dayform] button.primary'); await shared.waitForSelector('.toast:has-text("Dagen opgeslagen")');
    await tab(shared, 'planning'); await shared.click('[data-act=today]'); await shared.waitForSelector('.covp.closed:has-text("Personeelsuitje")');
    await setDemoDb(shared, `const e = db.employees.find(x => x.name === 'Lisa de Jong') || db.employees[2]; db.shifts.push({ id: 'dicht1', employee_id: e.id, date: a, start_time: '12:00', end_time: '18:00', break_minutes: 0, position: 'Bediening', note: '', published: false });`, ds);
    await shared.reload(); await shared.waitForSelector('[data-tab=planning]'); await tab(shared, 'planning');
    await shared.waitForSelector('[data-shift="dicht1"].atw');
    assert.match(await shared.getAttribute('[data-shift="dicht1"]', 'title'), /gesloten/);
  });
  await test('hele week gesloten: één keer instellen, melding in planning en rooster van iedereen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('[data-periodform]', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    const ds = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 23); const q = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate()); });
    await p.fill('[name=pfrom]', ds); await p.click('[data-pweek]'); await p.fill('[name=plabel]', 'Zomervakantie');
    await p.click('[data-periodform] button.primary'); await p.waitForSelector('.toast:has-text("gesloten gezet")');
    let { db } = await demoDb(p);
    const closed = db.settings.special_days.filter(d => d.label === 'Zomervakantie');
    assert.strictEqual(closed.length, 7, 'niet 7 dagen gesloten');
    assert.strictEqual(new Date(closed[0].date + 'T12:00').getDay(), 1, 'week begint niet op maandag');
    await p.waitForSelector('.spdrange:has-text("Zomervakantie")');
    await tab(p, 'planning'); await p.click('[data-act=today]');
    for (let i = 0; i < 4 && !(await p.$('.closedbar:has-text("Zomervakantie")')); i++) { await p.click('[data-act=next]'); await p.waitForTimeout(250); }
    await p.waitForSelector('.closedbar:has-text("Zomervakantie")');
    if (await p.$('th.closedday')) assert.strictEqual(await p.$$eval('th.closedday', x => x.length), 7);
    const s2 = watch(await ctx.newPage()); await s2.setViewportSize({ width: 390, height: 844 });
    await s2.goto(URL + '#personeel'); await s2.waitForSelector('[data-demo]'); await login(s2, 'Sanne');
    // startscherm: met de pijltjes naar de gesloten week
    for (let i = 0; i < 8 && !(await s2.$('.daylist li.weekclosed:has-text("Zomervakantie")')); i++) { await s2.click('[data-hnav="1"]'); await s2.waitForTimeout(200); }
    await s2.waitForSelector('.daylist li.weekclosed:has-text("Zomervakantie")');
    await tab(s2, 'planning'); await s2.click('[data-act=today]');
    for (let i = 0; i < 4 && !(await s2.$('.closedbar:has-text("Zomervakantie")')); i++) { await s2.click('[data-act=next]'); await s2.waitForTimeout(250); }
    await s2.waitForSelector('.closedbar:has-text("Zomervakantie")');
    // periode weer weghalen
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('.spdrange', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    await p.click('.spdrange:has-text("Zomervakantie") [data-spddel]'); await p.click('[data-dayform] button.primary'); await p.waitForSelector('.toast:has-text("Dagen opgeslagen")');
    ({ db } = await demoDb(p));
    assert.ok(!db.settings.special_days.some(d => d.label === 'Zomervakantie'), 'periode niet verwijderd');
    await ctx.close(); pages.splice(pages.indexOf(p), 1); pages.splice(pages.indexOf(s2), 1);
  });
  await test('contracttype oproep: waarschuwing bij oproep korter dan 3 uur', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'team'); await shared.click('tr:has-text("Eva Smit")'); await shared.waitForSelector('dialog [name=contract_type]');
    await shared.selectOption('dialog [name=contract_type]', 'oproep');
    assert.ok(await shared.isHidden('dialog [data-minrow]'), 'minimum-veld hoort verborgen bij oproep');
    await shared.click('dialog button[value=save]'); await shared.waitForSelector('tr:has-text("Eva Smit"):has-text("Oproep")');
    const ds = await shared.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 14); const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); });
    await setDemoDb(shared, `const e = db.employees.find(x => x.name === 'Eva Smit'); db.shifts.push({ id: 'kort1', employee_id: e.id, date: a, start_time: '12:00', end_time: '14:00', break_minutes: 0, position: 'Bediening', note: '', published: false });`, ds);
    await shared.reload(); await shared.waitForSelector('[data-tab=planning]'); await tab(shared, 'planning');
    await shared.click('[data-act=next]'); await shared.click('[data-act=next]');
    await shared.waitForSelector('[data-shift="kort1"].atw');
    assert.match(await shared.getAttribute('[data-shift="kort1"]', 'title'), /minimaal 3 uur/);
  });
  await test('shiftleader: plant en publiceert, ziet Klokken maar geen lonen of team', async () => {
    await setDemoDb(shared, `db.employees.find(x => x.name === 'Daan Jansen').role = 'planner';`);
    const p = watch(await browser.newPage({ viewport: { width: 1360, height: 900 } }));
    await p.goto(URL + '#personeel'); await p.waitForSelector('[data-demo]');
    await p.evaluate(s => localStorage.setItem(s.k, JSON.stringify(s.db)), await demoDb(shared));
    await p.reload(); await p.waitForSelector('[data-demo]'); await login(p, 'Daan');
    const tabs = await p.$$eval('[data-tab]', a => a.map(x => x.dataset.tab));
    assert.ok(!tabs.includes('uren') && !tabs.includes('team') && tabs.includes('klokken'), 'shiftleader tabs kloppen niet: ' + tabs.join(','));
    assert.ok(!(await p.$('[data-gosettings]')), 'shiftleader ziet instellingen');
    await tab(p, 'planning'); await p.waitForSelector('[data-act=publish], .pubstate');
    assert.ok(!/€/.test(await p.$$eval('tr.afdrow-p', r => r.map(x => x.innerText).join(' '))), 'shiftleader ziet kosten per medewerker');
    await p.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('lijstweergave en meerdere diensten tegelijk verwijderen', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'planning'); await shared.click('[data-act=today]');
    await shared.click('[data-pv=list]'); await shared.waitForSelector('.pday .prow');
    const before = (await demoDb(shared)).db.shifts.length;
    await shared.click('[data-selmode]'); await shared.waitForSelector('.selbar');
    const ids = await shared.$$eval('.prow[data-shift]', a => a.slice(0, 2).map(x => x.dataset.shift));
    for (const id of ids) await shared.click(`.prow[data-shift="${id}"]`);
    assert.match(await shared.textContent('[data-selcount]'), /^2 geselecteerd/);
    await shared.click('[data-seldel]'); await shared.click('dialog[open] button[value=save]');
    await shared.waitForSelector('.toast:has-text("2 diensten verwijderd")');
    const after = (await demoDb(shared)).db;
    assert.equal(after.shifts.length, before - 2); assert.ok(!after.shifts.some(s => ids.includes(s.id)));
    assert.ok(!(await shared.$('.selbar')), 'selecteermodus blijft aan na verwijderen');
    await shared.click('[data-pv=grid]'); await shared.waitForSelector('table.grid');
  });
  await test('uit dienst zetten: komende diensten worden open diensten', async () => {
    const ds = await shared.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 9); const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); });
    await setDemoDb(shared, `const e = db.employees.find(x => x.name === 'Lisa de Jong'); db.shifts.push({ id: 'uit1', employee_id: e.id, date: a, start_time: '12:00', end_time: '18:00', break_minutes: 0, position: 'Bediening', note: '', published: true });`, ds);
    await shared.reload(); await shared.waitForSelector('[data-tab=team]'); await tab(shared, 'team');
    await shared.click('tr:has-text("Lisa de Jong")'); await shared.waitForSelector('dialog [name=active]');
    await shared.uncheck('dialog [name=active]'); await shared.click('dialog button[value=save]');
    await shared.waitForSelector('dialog[open] [name=conflict][value=open]'); await shared.click('dialog[open] button[value=save]');
    await shared.waitForSelector('.toast:has-text("open dienst")');
    assert.equal((await demoDb(shared)).db.shifts.find(s => s.id === 'uit1').employee_id, null);
  });
  await test('nieuwe dienst: andere datum kiezen wordt ook echt opgeslagen', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'planning'); await shared.click('[data-act=today]'); await shared.click('[data-pv=grid]').catch(() => {});
    await shared.click('[data-act=next]'); await shared.click('[data-act=next]'); await shared.click('[data-act=next]');
    await shared.click('td.cell.editable >> nth=-1', { position: { x: 20, y: 40 } }); await shared.waitForSelector('dialog [name=date]');
    const d0 = await shared.inputValue('dialog [name=date]');
    const p = x => String(x).padStart(2, '0'); const dt = new Date(d0 + 'T12:00:00'); dt.setDate(dt.getDate() + (dt.getDay() === 0 ? -1 : 1));
    const d1 = dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate());
    await shared.fill('dialog [name=date]', d1); await shared.dispatchEvent('dialog [name=date]', 'change');
    const before = (await demoDb(shared)).db.shifts.length;
    await shared.click('dialog button[value=save]');
    if (await shared.waitForSelector('dialog[open]:has-text("vrije dag")', { timeout: 1000 }).catch(() => null)) await shared.click('dialog[open]:has-text("vrije dag") button[value=save]');
    await shared.waitForTimeout(400);
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const after = (await demoDb(shared)).db.shifts;
    assert.equal(after.length, before + 1, 'niet precies één dienst toegevoegd');
    assert.equal(after[after.length - 1].date, d1, 'dienst staat op de oude datum');
  });
  await test('kopieer vorige week slaat uit dienst en goedgekeurd verlof over', async () => {
    await setDemoDb(shared, `const m=new Date(); m.setDate(m.getDate()-((m.getDay()+6)%7)+7*5); const p=x=>String(x).padStart(2,'0'); const f=d=>d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
      const d1=f(m), m2=new Date(m); m2.setDate(m2.getDate()+8); const d2=f(m2);
      const ina = db.employees.find(x => x.name === 'Lisa de Jong'); ina.active = false;
      const eva = db.employees.find(x => x.name === 'Eva Smit');
      db.shifts = db.shifts.filter(s => !(s.date >= d1 && s.date <= f(new Date(m.getTime()+13*864e5))));
      db.shifts.push({ id: 'kp1', employee_id: ina.id, date: d1, start_time: '12:00', end_time: '18:00', break_minutes: 0, position: '', note: '', published: true });
      const d3=new Date(m); d3.setDate(d3.getDate()+1);
      db.shifts.push({ id: 'kp2', employee_id: eva.id, date: f(d3), start_time: '12:00', end_time: '18:00', break_minutes: 0, position: '', note: '', published: true });
      db.requests.push({ id: 'kp-lv', employee_id: eva.id, type: 'vakantie', start_date: d2, end_date: d2, status: 'approved', created_at: new Date().toISOString() });`);
    await shared.reload(); await shared.waitForSelector('[data-tab=planning]'); await tab(shared, 'planning'); await shared.click('[data-act=today]');
    for (let i = 0; i < 6; i++) await shared.click('[data-act=next]');
    await shared.click('[data-act=copy]');
    const msg = await shared.waitForSelector('.toast, dialog[open]');
    const txt = await msg.textContent();
    assert.match(txt, /overgeslagen/, 'geen melding over overgeslagen diensten: ' + txt);
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  });
  await test('shiftleader ziet concepten en kan publiceren (demo gelijk aan database)', async () => {
    await setDemoDb(shared, `const d = db.employees.find(x => x.name === 'Daan Jansen'); d.role = 'planner'; d.active = true;`);
    const p = watch(await browser.newPage({ viewport: { width: 1360, height: 900 } }));
    await p.goto(URL + '#personeel'); await p.waitForSelector('[data-demo]');
    await p.evaluate(s => localStorage.setItem(s.k, JSON.stringify(s.db)), await demoDb(shared));
    await p.reload(); await p.waitForSelector('[data-demo]'); await login(p, 'Daan');
    await tab(p, 'planning'); await p.waitForSelector('table.grid');
    const total = (await demoDb(p)).db.shifts.filter(s => !s.published).length;
    if (total) assert.ok((await p.$$('.chip.concept')).length > 0 || await p.$('[data-act=publishall]'), 'shiftleader ziet geen concepten');
    await p.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('overzicht: kerngetallen, omzet invullen kleurt de kosten tegen het doel', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'overzicht'); await shared.waitForSelector('.dhome');
    await shared.click('.hhead [data-dcijfers]'); await shared.waitForSelector('.kpis .kpi');
    assert.equal(await shared.$$eval('.kpis .kpi', a => a.length), 4);
    const first = await shared.$$eval('[data-revf]', a => a[a.length - 1].dataset.revf);   // zondag: nog geen werkelijke omzet
    await shared.fill(`[data-revf="${first}"]`, '100'); await shared.press(`[data-revf="${first}"]`, 'Tab');
    await shared.waitForTimeout(400);
    const db = (await demoDb(shared)).db;
    assert.equal(db.revenue[first].forecast, 100, 'omzet niet opgeslagen');
    // lage omzet → kosten % ver boven het doel → rood (als er die dag kosten zijn)
    const cls = await shared.$eval(`[data-revf="${first}"]`, i => i.closest('tr').querySelector('.kp').className);
    assert.ok(cls.includes('bad'), 'kosten ver boven doel horen rood te zijn: ' + cls);
  });
  await test('shiftleader ziet hetzelfde overzicht en dezelfde kosten als de directie, maar geen lonen', async () => {
    await tab(shared, 'planning'); await shared.click('[data-act=today]'); await shared.click('[data-pv=grid]').catch(() => {});
    await shared.waitForSelector('tr.moneyrow [data-rev]');
    const cells = (pg, sel) => pg.$$eval(sel, a => a.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
    const mgrRow = await cells(shared, 'tr.moneyrow td'), mgrFoot = await cells(shared, 'tfoot td');
    // shiftleader: zelfde bedragen, of geen bedrag op een dag met minder dan 3 mensen (anders is een loon af te leiden)
    // shiftleader: bedragen met één gemiddeld uurloon en afgerond op € 25 per dag (zo is geen persoonlijk loon af te leiden): zelfde orde van grootte als de directie
    const eur = x => Number((String(x).match(/€ ([\d.]+)/) || [])[1]?.replace(/\./g, ''));
    const same = (a, b, what) => { assert.strictEqual(a.length, b.length, what); let shown = 0; b.forEach((x, i) => { if (x === a[i] || (/€ [1-9]/.test(x) && Math.abs(eur(x) - eur(a[i])) <= Math.max(88, eur(a[i]) * 0.35))) { if (/€ [1-9]/.test(x)) shown++; } else assert.ok(!/€ [1-9]/.test(x), `${what}: ${x} ≠ ${a[i]}`); }); assert.ok(shown > 0, what + ': geen enkel bedrag'); };
    await setDemoDb(shared, `const d = db.employees.find(x => x.name === 'Daan Jansen'); d.role = 'planner'; d.plan_mode = 'ja'; d.active = true;`);
    const p = watch(await browser.newPage({ viewport: { width: 1360, height: 900 } }));
    await p.goto(URL + '#personeel'); await p.waitForSelector('[data-demo]');
    await p.evaluate(s => localStorage.setItem(s.k, JSON.stringify(s.db)), await demoDb(shared));
    await p.reload(); await p.waitForSelector('[data-demo]'); await login(p, 'Daan');
    // start op het overzicht, met dezelfde tabbladen als de directie behalve Team en Uren
    await p.waitForSelector('.dhome'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const tabs = await p.$$eval('[data-tab]', a => a.map(x => x.dataset.tab));
    assert.ok(tabs[0] === 'overzicht' && tabs.includes('planning') && tabs.includes('klokken') && tabs.includes('mijn') && !tabs.includes('team') && !tabs.includes('uren'), 'tabs: ' + tabs.join(','));
    assert.ok(!(await p.$('[data-annnew]')) && !(await p.$('[data-rulesmgr]')), 'directie-knoppen op het overzicht van de shiftleader');
    assert.ok(!/uurloon/.test(await p.textContent('.dhome')), 'shiftleader krijgt de taak uurloon invullen');
    // planning: zelfde kostenrij en dagtotalen als de directie (server-totalen, demo rekent hetzelfde)
    await tab(p, 'planning'); await p.click('[data-act=today]'); await p.click('[data-pv=grid]').catch(() => {});
    await p.waitForSelector('tr.moneyrow [data-rev]');
    same(mgrRow, await cells(p, 'tr.moneyrow td'), 'kostenrij wijkt af van de directie');
    same(mgrFoot.slice(0, -1), (await cells(p, 'tfoot td')).slice(0, -1), 'dagtotalen wijken af van de directie');
    // geen kosten per medewerker
    const perPerson = await p.$$eval('tr.afdrow-p', r => r.map(x => x.innerText).join(' '));
    assert.ok(!/€/.test(perPerson), 'shiftleader ziet kosten per medewerker');
    assert.ok(!(await p.evaluate(() => JSON.stringify(window.__rooster?.S || {}))).includes('hourly_wage'), 'uurloon in de browser van de shiftleader');
    // cijfers: per functie alleen uren
    await tab(p, 'overzicht'); await p.click('[data-dcijfers]'); await p.waitForSelector('.kpis .kpi');
    const perFn = await p.$eval('.dsect:last-of-type', e => e.innerText);
    assert.ok(!/€/.test(perFn), 'bedragen per functie zichtbaar: ' + perFn);
    // Engels: geen Nederlands in de kostenrij
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'planning'); await p.waitForSelector('tr.moneyrow [data-rev]'); await p.waitForTimeout(400);
    const enRow = await p.textContent('tr.moneyrow');
    assert.ok(!/Personeelskosten|Kosten|omzet|doel /.test(enRow), 'Nederlands in de kostenrij (EN): ' + enRow);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await p.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('inplannen: je ziet direct wat de dienst kost', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'planning'); await shared.click('[data-act=today]');
    await shared.click('tr:has-text("Sanne Bakker") td.cell.editable >> nth=0', { position: { x: 20, y: 40 } }); await shared.waitForSelector('dialog [data-cost]:not(.hidden)');
    assert.match(await shared.textContent('dialog [data-cost]'), /kost ± € \d/);
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  });
  await test('agenda koppelen: links voor iPhone (webcal) en Google, met persoonlijke sleutel', async () => {
    const html = await shared.evaluate(() => {
      const { S, CFG, store, agendaDialog } = window.__rooster;
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      const keep = [store.demo, CFG.supabaseUrl, S.me.calendar_token];
      store.demo = false; CFG.supabaseUrl = 'https://voorbeeld.supabase.co'; S.me.calendar_token = '11111111-2222-3333-4444-555555555555';
      agendaDialog([]);
      const d = document.querySelector('dialog[open]'); const out = d.innerHTML; d.close();
      [store.demo, CFG.supabaseUrl, S.me.calendar_token] = keep;
      return out;
    });
    assert.ok(html.includes('webcal://voorbeeld.supabase.co/functions/v1/agenda?t=11111111-2222-3333-4444-555555555555'), 'geen webcal-link');
    assert.ok(html.includes('calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fvoorbeeld.supabase.co'), 'geen Google-link');
  });
  await test('prikbord: directie plaatst, medewerker leest, directie ziet wie het gelezen heeft', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'overzicht'); await shared.click('[data-annnew]'); await shared.waitForSelector('dialog [name=title]');
    await shared.fill('dialog [name=title]', 'Proeverij donderdag'); await shared.fill('dialog [name=body]', 'Om 15:00 in de keuken');
    await shared.click('dialog button[value=save]'); await shared.waitForSelector('.dhome .hrow:has-text("Proeverij donderdag")');
    assert.match(await shared.textContent('.dhome .hrow:has-text("Proeverij donderdag")'), /gelezen door 0 van \d+/);
    await shared.click('.dhome .hrow:has-text("Proeverij donderdag")');
    assert.match(await shared.textContent('dialog .annall .ann:has-text("Proeverij donderdag") [data-annreads]'), /Gelezen door 0 van \d+/);
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const p = watch(await browser.newPage({ viewport: { width: 390, height: 844 } }));
    await p.goto(URL + '#personeel'); await p.waitForSelector('[data-demo]');
    await p.evaluate(s => localStorage.setItem(s.k, JSON.stringify(s.db)), await demoDb(shared));
    await p.reload(); await p.waitForSelector('[data-demo]'); await login(p, 'Sanne');
    await p.waitForSelector('.board .ann.unread:has-text("Proeverij donderdag")');
    await p.click('.board .ann:has-text("Proeverij donderdag") [data-annread]');
    await p.waitForSelector('.toast:has-text("Gelezen")');
    await p.waitForSelector('.board .ann.unread:has-text("Proeverij donderdag")', { state: 'detached', timeout: 5000 });
    // gelezen = niet weg: ingeklapt nog op het prikbord, openklappen toont de inhoud
    await p.click('.board .pinitem summary:has-text("Proeverij donderdag")');
    await p.waitForSelector('.board .pinitem[open] .ann:has-text("Om 15:00 in de keuken")');
    const { db } = await demoDb(p);
    const ann = db.announcements.find(a => a.title === 'Proeverij donderdag');
    assert.ok(db.annReads.some(r => r.announcement_id === ann.id), 'gelezen niet opgeslagen');
    assert.ok(db.notifications.some(n => n.title === '📣 Proeverij donderdag'), 'geen melding naar het team');
    await p.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('kosten per uur telt alleen uren met een uurloon', async () => {
    const r = await shared.evaluate(() => {
      const { kpiOf } = window.__rooster;
      const sh = (e) => ({ employee_id: e, date: '2026-11-17', start_time: '12:00', end_time: '20:00', break_minutes: 0 });
      return kpiOf([sh('a'), sh('b')], { a: { hourly_wage: 15 } }, { pct_vakantiegeld: 8, pct_werkgever: 25 }, 0);
    });
    assert.equal(r.hours, 15, 'dienst van 8 uur: 30 min pauze volgens de regel'); assert.equal(r.noWage, 1);
    assert.ok(Math.abs(r.perHour - r.cost / 7.5) < 0.001, 'kosten per uur rekent met uren zonder loon');
  });
  await test('vast maandloon telt per dag mee, niet als "geen loon"', async () => {
    const r = await shared.evaluate(() => {
      const { kpiOf } = window.__rooster;
      const sh = (e) => ({ employee_id: e, date: '2026-11-17', start_time: '12:00', end_time: '20:00', break_minutes: 0 });
      const st = { pct_vakantiegeld: 0, pct_werkgever: 0 };
      return [kpiOf([sh('m')], { m: { monthly_salary: 3650 } }, st, 0, 1), kpiOf([sh('m')], { m: { monthly_salary: 3650 } }, st, 0, 0)];
    });
    assert.ok(Math.abs(r[0].cost - 120) < 0.001, 'maandloon per dag = 12/365 deel'); assert.equal(r[0].noWage, 0);
    assert.equal(r[1].cost, 0);
    // zonder vakantiegeld (bijv. de eigenaar): alleen werkgeverslasten erbij
    const v = await shared.evaluate(() => {
      const { kpiOf } = window.__rooster, st = { pct_vakantiegeld: 8, pct_werkgever: 25 };
      return [kpiOf([], { m: { monthly_salary: 3650 } }, st, 0, 1).cost, kpiOf([], { m: { monthly_salary: 3650, no_holiday_pay: true } }, st, 0, 1).cost];
    });
    assert.ok(Math.abs(v[0] - 162) < 0.001 && Math.abs(v[1] - 150) < 0.001, 'vakantiegeld aan/uit per persoon: ' + v.join(' / '));
    // all-in uurloon: 5 uur × 25 = 125; met vinkje 125 × 1,25 = 156,25, zonder 125 × 1,08 × 1,25 = 168,75
    const u = await shared.evaluate(() => {
      const { kpiOf } = window.__rooster, st = { pct_vakantiegeld: 8, pct_werkgever: 25 }, sh = [{ employee_id: 'm', date: '2026-11-17', start_time: '12:00', end_time: '17:00', break_minutes: 0 }];
      return [kpiOf(sh, { m: { hourly_wage: 25, no_holiday_pay: true } }, st, 0, 0).cost, kpiOf(sh, { m: { hourly_wage: 25 } }, st, 0, 0).cost];
    });
    assert.ok(Math.abs(u[0] - 156.25) < 0.001 && Math.abs(u[1] - 168.75) < 0.001, 'all-in uurloon: ' + u.join(' / '));
  });
  await test('afdrukken: geen loonkosten of omzet op het geprinte rooster', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(shared, 'planning'); await shared.click('[data-pv=grid]').catch(() => {}); await shared.waitForSelector('tr.moneyrow');
    await shared.emulateMedia({ media: 'print' });
    const vis = await shared.evaluate(() => [...document.querySelectorAll('.moneyrow, .cost, .viewbar')].some(e => getComputedStyle(e).display !== 'none'));
    await shared.emulateMedia({ media: 'screen' });
    assert.ok(!vis, 'vertrouwelijke kosten zichtbaar in de afdruk');
  });
  await test('prikbord: lange link maakt de pagina op de telefoon niet breder', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.click('[data-annnew]'); await p.fill('dialog [name=title]', 'Menukaart online'); await p.fill('dialog [name=body]', 'Zie https://www.lilou-ede.nl/' + 'menukaart-najaar-'.repeat(8) + 'definitief.pdf');
    await p.click('dialog button[value=save]'); await p.waitForSelector('.dhome .hrow:has-text("Menukaart online")');
    await p.click('.dhome .hrow:has-text("Menukaart online")'); await p.waitForSelector('dialog .annall .ann:has-text("Menukaart online") a[href^="https://www.lilou-ede.nl/"]');
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'pagina wordt breder dan het scherm');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('alle komende diensten van één medewerker in één keer verwijderen, met één melding', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    // een jaar vooruit plannen voor Eva
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Eva')); const p2 = n => String(n).padStart(2, '0');
      for (let i = 1; i <= 120; i++) { const d = new Date(Date.now() + i * 3 * 864e5); db.shifts.push({ id: 'jaar-' + i, employee_id: e.id, date: d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), start_time: '12:00', end_time: '18:00', break_minutes: 0, position: 'Bediening', note: '', published: true }); }
      db.notifications = [];`);
    await p.reload(); await p.waitForSelector('[data-tab=team]');
    await tab(p, 'team'); await p.click('tr:has-text("Eva") >> nth=0'); await p.waitForSelector('dialog [data-futshifts]');
    await p.click('dialog [data-futshifts]'); await p.waitForSelector('dialog:has-text("Komende diensten van Eva") .warnbox');
    assert.match(await p.textContent('dialog:has-text("Komende diensten van Eva") .warnbox'), /en nog \d+ meer/);
    await p.check('dialog:has-text("Komende diensten van Eva") input[name=conflict][value=delete]');
    await p.click('dialog:has-text("Komende diensten van Eva") button[value=save]');
    await p.click('dialog:has-text("Weet je het zeker") button[value=save]');
    await p.waitForSelector('.toast:has-text("verwijderd")');
    const { db } = await demoDb(p);
    const eva = db.employees.find(x => x.name.startsWith('Eva'));
    assert.strictEqual(db.shifts.filter(x => x.employee_id === eva.id && x.date >= new Date().toISOString().slice(0, 10) && x.id.startsWith('jaar-')).length, 0, 'diensten staan er nog');
    assert.strictEqual(db.notifications.filter(n => n.employee_id === eva.id).length, 1, 'Eva krijgt meer dan één melding');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('diensten per persoon: alle weken zien, selecteren en open zetten', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Noor')); const p2 = n => String(n).padStart(2, '0');
      for (let i = 1; i <= 30; i++) { const d = new Date(Date.now() + i * 2 * 864e5); db.shifts.push({ id: 'noor-' + i, employee_id: e.id, date: d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), start_time: '14:00', end_time: '22:00', break_minutes: 0, position: 'Keuken', note: '', published: true }); }
      db.notifications = [];`);
    await p.reload(); await p.waitForSelector('[data-tab=planning]');
    await tab(p, 'planning'); await p.waitForSelector('[data-planmore]');   // telefoon: via 'Meer'
    await p.click('[data-planmore]'); await p.click('dialog [data-more=personpick]'); await p.click('dialog [data-pick]:has-text("Noor")');
    await p.waitForSelector('dialog:has-text("Diensten van Noor") .psweek');
    assert.ok((await p.$$('dialog .psweek')).length >= 8, 'niet alle weken zichtbaar');
    const n = (await p.$$('dialog input[name=ids]:not(:disabled)')).length; assert.ok(n >= 30, 'te weinig diensten: ' + n);
    await p.check('dialog [data-psall]');
    assert.match(await p.textContent('dialog [data-pscount]'), new RegExp(n + ' geselecteerd'));
    await p.click('dialog button[value=open]'); await p.click('dialog:has-text("Weet je het zeker") button[value=save]');
    await p.waitForSelector('.toast:has-text("open gezet")');
    const { db } = await demoDb(p); const e = db.employees.find(x => x.name.startsWith('Noor'));
    assert.strictEqual(db.shifts.filter(x => x.id.startsWith('noor-') && x.employee_id).length, 0, 'diensten niet open gezet');
    assert.strictEqual(db.notifications.filter(x => x.employee_id === e.id).length, 1, 'Noor krijgt meer dan één melding');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('lijsten: medewerker vinkt af, directie ziet wie en hoe laat; te warme koeling geeft melding', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.click('[data-tab=klokken]'); await p.click('[data-golists]'); await p.waitForSelector('details.lcard[open] [data-tick]');
    const first = (await p.textContent('details.lcard[open] .lrow .lbl')).trim();
    await p.click('details.lcard[open] button[data-tick] >> nth=0');
    await p.waitForSelector('details.lcard[open] .lrow.done .who:has-text("Sanne")');
    // het open-dicht blijft staan na het afvinken
    assert.ok(await p.$('details.lcard[open]'), 'lijst klapte dicht na het afvinken');
    await p.click('details.lcard:has-text("Temperaturen opening") summary');
    await p.fill('details.lcard:has-text("Temperaturen opening") .tform input >> nth=0', '9,5');
    await p.click('details.lcard:has-text("Temperaturen opening") .tform button.primary >> nth=0');
    // buiten de norm: eerst invullen wat je gedaan hebt
    await p.waitForSelector('dialog:has-text("Buiten de norm") [name=note]');
    await p.fill('dialog [name=note]', 'Deur stond open, dichtgedaan');
    await p.click('dialog:has-text("Buiten de norm") button[value=save]');
    await p.waitForSelector('details.lcard:has-text("Temperaturen opening") .lrow.flag .tnote:has-text("Deur stond open")');
    // medewerker kan een afwijkende meting niet zelf weghalen
    assert.ok(!(await p.$('details.lcard:has-text("Temperaturen opening") .lrow.flag [data-untick]')), 'afwijkende meting kan zelf weggehaald worden');
    // vriezer met min-teken via de ±-knop
    await p.click('details.lcard:has-text("Temperaturen opening") .lrow:has-text("V1") [data-neg]');
    await p.type('details.lcard:has-text("Temperaturen opening") .lrow:has-text("V1") input', '20');
    await p.click('details.lcard:has-text("Temperaturen opening") .lrow:has-text("V1") button.primary');
    await p.waitForSelector('details.lcard:has-text("Temperaturen opening") .lrow:has-text("V1") .tval:has-text("-20")');
    let { db } = await demoDb(p);
    const mark = db.employees.find(e => e.name.startsWith('Mark'));
    assert.ok(db.notifications.some(n => n.employee_id === mark.id && /Temperatuur te hoog/.test(n.title)), 'directie kreeg geen temperatuurmelding');
    const sanne = db.employees.find(e => e.name.startsWith('Sanne'));
    assert.ok(db.ticks.every(t => t.employee_id === sanne.id && t.at), 'vinkje zonder naam of tijd');
    // melding maken
    await p.click('[data-newlog=melding]'); await p.fill('dialog [name=tekst]', 'Vaatwasser lekt'); await p.click('dialog button[value=save]');
    await p.waitForSelector('.logrow:has-text("Vaatwasser lekt")');
    // directie: zelfde opslag, ziet naam bij het vinkje en kan de melding afhandelen
    await logout(p, '#directie'); await login(p, 'Mark'); await tab(p, 'lijsten');
    await p.click(`details.lcard:has-text("Opening bediening") summary`);
    await p.waitForSelector('details.lcard[open]:has-text("Opening bediening") .lrow.done .who:has-text("Sanne")');
    assert.ok((await p.textContent('details.lcard[open]:has-text("Opening bediening") .lrow.done')).includes(first.slice(0, 15)), 'verkeerd onderdeel afgevinkt');
    await p.waitForSelector('[data-lstats] td:has-text("Sanne")');
    await p.click('[data-lopen] [data-resolve]'); await p.fill('dialog [name=r]', 'Monteur gebeld'); await p.click('dialog button[value=save]');
    await p.waitForSelector('.logrow:has-text("Afgehandeld door Mark")');
    ({ db } = await demoDb(p));
    assert.ok(db.logs[0].resolved_by === mark.id, 'afhandeling niet op naam');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('lijsten: directie past een lijst aan in Instellingen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.click('details.setsec:has([data-ledit]) summary'); await p.click('[data-ledit]:has-text("Opening bar")');
    await p.waitForSelector('dialog [name=items]');
    const v = await p.inputValue('dialog [name=items]');
    await p.fill('dialog [name=items]', v + '\nMuntblaadjes klaar');
    const ve = await p.inputValue('dialog [name=items_en]');
    assert.ok(ve.split('\n')[0] === 'Fridges restocked (FIFO)', 'Engelse tekst niet in het bewerkscherm');
    await p.fill('dialog [name=items_en]', ve + '\nMint leaves ready');
    await p.click('dialog button[value=save]'); await p.waitForSelector('.toast:has-text("Lijst opgeslagen")');
    const { db } = await demoDb(p); const l = db.checklists.find(x => x.name === 'Opening bar');
    assert.ok(l.items.some(it => it.label === 'Muntblaadjes klaar' && it.label_en === 'Mint leaves ready'), 'onderdeel of Engelse tekst niet toegevoegd');
    assert.strictEqual(l.items[0].label_en, 'Fridges restocked (FIFO)', 'bestaande Engelse tekst kwijt');
    assert.strictEqual(l.name_en, 'Opening – bar', 'Engelse naam kwijt');
    // Nederlandse regel bovenaan erbij, Engels niet aangeraakt: elk onderdeel houdt zijn eigen Engelse tekst
    await p.click('[data-ledit]:has-text("Opening bar")'); await p.waitForSelector('dialog [name=items]');
    await p.fill('dialog [name=items]', 'Bar lampjes aan\n' + await p.inputValue('dialog [name=items]'));
    await p.click('dialog button[value=save]'); await p.waitForTimeout(400);
    const l2 = (await demoDb(p)).db.checklists.find(x => x.name === 'Opening bar');
    assert.ok(!l2.items.find(it => it.label === 'Bar lampjes aan').label_en, 'nieuw onderdeel kreeg een verkeerde Engelse tekst');
    assert.strictEqual(l2.items.find(it => it.id === 'i1').label_en, 'Fridges restocked (FIFO)', 'Engelse teksten verschoven');
    // nu staat bovenaan een onderdeel zonder Engels: de Engelse regels moeten op hun plek blijven
    await p.click('[data-ledit]:has-text("Opening bar")'); await p.waitForSelector('dialog [name=items_en]');
    const ve2 = await p.inputValue('dialog [name=items_en]');
    assert.ok(ve2.startsWith('\nFridges restocked'), 'eerste lege Engelse regel ging verloren: ' + JSON.stringify(ve2.slice(0, 30)));
    await p.fill('dialog [name=items_en]', ve2.replace('Mint leaves ready', 'Mint leaves ready!'));
    await p.click('dialog button[value=save]'); await p.waitForTimeout(400);
    const l3 = (await demoDb(p)).db.checklists.find(x => x.name === 'Opening bar');
    assert.strictEqual(l3.items.find(it => it.id === 'i1').label_en, 'Fridges restocked (FIFO)', 'Engelse teksten verschoven na aanpassen');
    assert.strictEqual(l3.items.find(it => it.label === 'Muntblaadjes klaar').label_en, 'Mint leaves ready!');
    // Nederlands verschoven én Engels aangepast: weigeren in plaats van verkeerd koppelen
    await p.click('[data-ledit]:has-text("Opening bar")'); await p.waitForSelector('dialog [name=items_en]');
    await p.fill('dialog [name=items]', 'Nieuw bovenaan\n' + await p.inputValue('dialog [name=items]'));
    await p.fill('dialog [name=items_en]', 'New on top\n' + await p.inputValue('dialog [name=items_en]'));
    await p.click('dialog button[value=save]'); await p.waitForSelector('dialog[open] :text("Sla eerst de Nederlandse wijziging op")');
    await p.click('dialog[open] [data-close]');
    assert.strictEqual(l.items[0].id, 'i1', 'bestaande onderdelen kregen een nieuw id (vinkjes zouden verdwijnen)');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('mijn uren: medewerker ziet eigen gewerkte uren per week', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.click('[data-tab=klokken]'); await p.click('[data-gohours]'); await p.waitForSelector('.mhsum');
    const { db } = await demoDb(p); const sanne = db.employees.find(e => e.name.startsWith('Sanne'));
    const mine = db.entries.filter(e => e.employee_id === sanne.id && e.clock_out && e.clock_in.slice(0, 7) === new Date().toISOString().slice(0, 7)).length;
    if (mine) await p.waitForSelector('.mhrow');
    assert.ok(!(await p.$$eval('.mhrow', r => r.length)) || mine, 'uren van een ander zichtbaar');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('beschikbaarheid: vaste week herhalen vult alleen lege dagen in de komende 4 weken', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Noor');
    await tab(p, 'beschikbaar'); await p.click('[data-fill=hele_dag]');
    await p.click('#avform button[value=repeat]'); await p.waitForSelector('.toast:has-text("komende 4 weken")');
    const { db } = await demoDb(p); const noor = db.employees.find(e => e.name.startsWith('Noor'));
    const days = new Set(db.availability.filter(a => a.employee_id === noor.id).map(a => a.date));
    assert.ok(days.size >= 35, 'niet 5 weken ingevuld: ' + days.size);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('afspraken: medewerker leest en tekent in de app, directie ziet wie en laat opnieuw tekenen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.click('[data-more]'); await p.click('[data-mnood]'); await p.waitForSelector('dialog .nood[href="tel:112"]');
    await p.click('dialog[open] [data-close]');
    await p.click('[data-tab=mijn]'); await p.waitForSelector('.rulesbanner'); await p.click('[data-rulesread]');
    await p.waitForSelector('dialog.rulesview iframe');
    const fr = await (await p.$('dialog.rulesview iframe')).contentFrame(); await fr.waitForSelector('#allergenen');
    assert.ok(await fr.evaluate(() => document.documentElement.classList.contains('framed') && getComputedStyle(document.querySelector('.back')).display === 'none'), 'terug-link zichtbaar in de app');
    await p.click('[data-rulesok]'); await p.waitForSelector('.toast:has-text("akkoord")');
    await p.waitForSelector('.rulesbanner', { state: 'detached' });
    let { db } = await demoDb(p); const sanne = db.employees.find(e => e.name.startsWith('Sanne'));
    assert.ok(db.rulesAcks.some(r => r.employee_id === sanne.id && r.version === 1), 'tekenen niet opgeslagen');
    const m = watch(await ctx.newPage()); await m.goto(URL + '#directie'); await m.waitForSelector('[data-demo]'); await login(m, 'Mark');
    await m.click('[data-goto2=afspraken]'); await m.waitForSelector('dialog .acklist li:has-text("Sanne")');
    await m.click('dialog [data-rulesbump]'); await m.click('dialog[open]:last-of-type button[value=save]');
    await m.waitForSelector('.toast:has-text("opnieuw te tekenen")');
    ({ db } = await demoDb(m));
    assert.strictEqual(db.settings.rules_version, 2);
    assert.ok(db.notifications.some(n => n.employee_id === sanne.id && n.title.includes('Afspraken bijgewerkt')), 'geen melding naar het team');
    assert.ok(!db.notifications.some(n => db.employees.find(e => e.id === n.employee_id)?.role === 'manager' && n.title.includes('Afspraken bijgewerkt')), 'directie kreeg melding');
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' });
    if (await p.$('[data-demo]')) await login(p, 'Sanne');
    await p.waitForSelector('.rulesbanner:has-text("bijgewerkt")');
    await ctx.close(); pages.splice(pages.indexOf(p), 1); pages.splice(pages.indexOf(m), 1);
  });
  await test('planning: vegen gaat naar de volgende week (lijstweergave, telefoon)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'planning'); await p.click('[data-pv=list]'); await p.waitForSelector('.pday');
    const before = await p.textContent('.weeknav .label strong');
    await p.evaluate(() => { const t = document.querySelector('.pday'), v = document.getElementById('view');
      const mk = x => new Touch({ identifier: 1, target: t, clientX: x, clientY: 400 });
      v.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(320)], changedTouches: [mk(320)], bubbles: true }));
      v.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(80)], bubbles: true })); });
    await p.waitForFunction(b => document.querySelector('.weeknav .label strong')?.textContent !== b, before);
    const after = await p.textContent('.weeknav .label strong');
    assert.strictEqual(Number(after.replace(/\D/g, '')), Number(before.replace(/\D/g, '')) % 53 + 1, `${before} -> ${after}`);
    await p.click('[data-pv=grid]');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('planning telefoon: vegen over de dagenbalk = andere week, over de diensten = andere dag', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'planning'); await p.click('[data-pv=grid]'); await p.waitForSelector('.daystrip');
    const swipe = sel => p.evaluate(sel => { const t = document.querySelector(sel), v = document.getElementById('view');
      const mk = x => new Touch({ identifier: 1, target: t, clientX: x, clientY: 200 });
      t.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(320)], changedTouches: [mk(320)], bubbles: true }));
      t.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(80)], bubbles: true })); }, sel);
    const wk = () => p.textContent('.weeknav .label strong'), day = () => p.textContent('.dayhead h2');
    const w0 = await wk(), d0 = await day();
    await swipe('.daystrip'); await p.waitForFunction(w => document.querySelector('.weeknav .label strong')?.textContent !== w, w0);
    assert.notStrictEqual(await wk(), w0, 'week niet gewisseld');
    const w1 = await wk(), d1 = await day();
    await swipe('.mlist, .dayhead'); await p.waitForFunction(d => document.querySelector('.dayhead h2')?.textContent !== d, d1);
    if (!/^zondag/i.test(d1.trim())) assert.strictEqual(await wk(), w1, 'vegen over diensten mag de week niet wisselen (behalve op zondag)');   // op zondag gaat de volgende dag naar de volgende week
    const w2 = await wk(), d2 = await day(); await p.click('[data-wk="1"]'); await p.waitForFunction(w => document.querySelector('.weeknav .label strong')?.textContent !== w, w2);
    assert.strictEqual((await day()).split(' ')[0], d2.split(' ')[0], 'pijltje: niet dezelfde weekdag');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('dienst op een vrije dag: vraagt eerst, en waarschuwing in de planning', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    const ds = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 9); const q = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate()); });
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Noor')); db.shifts = db.shifts.filter(s => !(s.employee_id === e.id && s.date === a)); db.availability = db.availability.filter(v => !(v.employee_id === e.id && v.date === a)); db.availability.push({ id: 'nv1', employee_id: e.id, date: a, kind: 'niet', note: 'tandarts' });`, ds);
    await p.reload(); await p.waitForSelector('[data-tab=planning]');
    await tab(p, 'planning'); await p.click('[data-act=next]'); await p.waitForTimeout(300);
    const noor = (await demoDb(p)).db.employees.find(x => x.name.startsWith('Noor'));
    await p.click(`td.cell.editable[data-emp="${noor.id}"][data-date="${ds}"]`, { position: { x: 20, y: 40 } }); await p.waitForSelector('dialog [name=start_time]');
    await p.click('dialog button[value=save]');
    await p.waitForSelector('dialog[open]:has-text("vrije dag")');
    await p.click('dialog[open]:has-text("vrije dag") button[value=save]');
    await p.waitForSelector('.toast:has-text("ingepland")');
    await p.click('dialog[open]:has-text("Nu publiceren") .dlg-foot button[data-close]').catch(() => {});
    const sh = (await demoDb(p)).db.shifts.find(x => x.employee_id === noor.id && x.date === ds);
    assert.ok(sh, 'dienst niet opgeslagen na "Toch inplannen"');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'overzicht'); await tab(p, 'planning'); await p.click('[data-act=today]'); await p.click('[data-act=next]');
    await p.waitForSelector(`[data-shift="${sh.id}"].atw`, { state: 'attached' });
    assert.match(await p.getAttribute(`[data-shift="${sh.id}"]`, 'title'), /niet beschikbaar/);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('lijsten: directie past een schoonmaaklijst aan vanuit het tabblad Lijsten', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'lijsten'); await p.click('[data-lmanage]');
    await p.click('dialog [data-lpick]:has-text("Weekschoonmaak")'); await p.waitForSelector('dialog[open]:has-text("Lijst bewerken")');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('ziek: standaard tot je je beter meldt (niet alleen vandaag)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Noor');
    await p.click('[data-more]'); await p.click('[data-msick]'); await p.waitForSelector('dialog [name=open_end]:checked');
    await p.click('dialog button[value=save]'); await p.waitForSelector('.sickbanner');
    const { db } = await demoDb(p); const noor = db.employees.find(e => e.name.startsWith('Noor'));
    const r = db.requests.filter(x => x.employee_id === noor.id && x.type === 'ziek').pop();
    assert.ok(r && r.open_end === true && r.end_date === r.start_date, 'ziekmelding niet open: ' + JSON.stringify(r && [r.start_date, r.end_date, r.open_end]));
    // ook morgen nog ziek gemeld: de demo schuift de einddatum door zoals de server
    await setDemoDb(p, `const r = db.requests.filter(x => x.type === 'ziek').pop(); const d = new Date(Date.now() - 864e5); const q = n => String(n).padStart(2, '0'); r.start_date = r.end_date = d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate());`);
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Noor');
    await p.waitForSelector('.sickbanner');
    // weer beter: de melding verdwijnt meteen, ook als de ziekmelding vandaag begon
    await setDemoDb(p, `const r = db.requests.filter(x => x.type === 'ziek').pop(); const d = new Date(); const q = n => String(n).padStart(2, '0'); r.start_date = r.end_date = d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate()); r.open_end = true;`);
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Noor');
    await p.click('.sickbanner:has-text("ziek gemeld") [data-better]'); await p.click('dialog[open]:has-text("Ben je weer beter") button[value=save]');
    await p.waitForSelector('.toast:has-text("weer beter")');
    await p.waitForSelector('.sickbanner:has-text("ziek gemeld")', { state: 'detached', timeout: 8000 });
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('lijsten: shiftleader van dienst krijgt een herinnering als de sluitingslijst niet af is', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `
      const pad = n => String(n).padStart(2, '0'), hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
      const now = new Date(), bd = new Date(now - 5 * 3600e3), ds = bd.getFullYear() + '-' + pad(bd.getMonth() + 1) + '-' + pad(bd.getDate());
      const mark = db.employees.find(e => e.name.startsWith('Mark'));
      db.shifts = db.shifts.filter(x => x.date !== ds);
      db.shifts.push({ id: 'lr1', employee_id: mark.id, date: ds, start_time: hm(new Date(now - 2 * 3600e3)), end_time: hm(new Date(+now + 20 * 60e3)), position: 'Bediening', published: true, break_minutes: 0 });
      db.requests = db.requests.filter(r => r.employee_id !== mark.id);
      db.notifications = []; db.reminders = {};`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }).catch(() => {});
    if (await p.$('[data-demo]')) await login(p, 'Mark');
    await p.waitForTimeout(800);
    const { db } = await demoDb(p);
    const mark = db.employees.find(e => e.name.startsWith('Mark'));
    const mine = db.notifications.filter(n => n.employee_id === mark.id && /lijsten nog niet af/.test(n.title));
    assert.ok(mine.some(n => n.title === 'Sluitingslijsten nog niet af' && /Sluiting bediening \(0 van \d+\)/.test(n.body)), 'geen herinnering sluiting: ' + JSON.stringify(mine));
    assert.ok(!mine.some(n => /Sluiting keuken/.test(n.body)), 'keuken werkt vandaag niet, toch in de herinnering');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('overzicht: directie keurt een vrije dag goed vanaf het startscherm (Ja-knop)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark'); await p.waitForSelector('.dhome');
    const { db } = await demoDb(p);
    const r = db.requests.find(x => x.status === 'pending' && (x.type === 'vrij' || x.type === 'vakantie'));
    assert.ok(r, 'geen openstaande verlofaanvraag in de demo');
    const name = db.employees.find(e => e.id === r.employee_id).name.split(' ')[0];
    if (!(await p.$(`[data-hok="${r.id}"]`))) await p.click('[data-hall]');
    await p.click(`[data-hok="${r.id}"]`); await p.waitForSelector('dialog:has-text("Verlof goedkeuren")');
    await p.click('dialog button[value=save]'); await p.waitForSelector('.toast:has-text("Verlof goedgekeurd")');
    await p.waitForSelector(`[data-hok="${r.id}"]`, { state: 'detached' });
    assert.equal((await demoDb(p)).db.requests.find(x => x.id === r.id).status, 'approved', name + ': aanvraag niet goedgekeurd');
    // Cijfers-pagina en weer terug
    await p.click('.hhead [data-dcijfers]'); await p.waitForSelector('[data-revf]');
    await p.click('[data-dhome]'); await p.waitForSelector('.dhome');
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'startscherm breder dan de telefoon');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('profiel: nieuwe medewerker maakt profiel af, telefoonlijst en noodcontact voor de leiding', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await setDemoDb(p, `const s = db.employees.find(e => e.name.startsWith('Sanne')); db.profiles ||= {}; db.profiles[s.id] = { employee_id: s.id, emergency: [], share_phone: false }; if (db.private?.[s.id]) db.private[s.id].birth_date = null;`);
    await p.reload(); if (await p.$('[data-demo]')) await login(p, 'Sanne');
    await p.waitForSelector('dialog:has-text("Maak je profiel af")');
    await p.fill('dialog [name=phone]', 'abc'); await p.fill('dialog [name=birth_date]', '2001-04-12'); await p.selectOption('dialog [name=shirt_size]', 'M');
    await p.click('dialog button[value=save]'); await p.waitForSelector('dialog .dlgerr:has-text("telefoonnummer")');
    await p.fill('dialog [name=phone]', '06 1234 5678'); await p.fill('dialog [name=ice_name0]', 'Anna'); await p.fill('dialog [name=ice_rel0]', 'moeder'); await p.fill('dialog [name=ice_phone0]', '06 9999 0000');
    await p.check('dialog [name=share_phone]'); await p.click('dialog button[value=save]'); await p.waitForSelector('.toast:has-text("profiel is klaar")');
    // telefoonlijst via Meer
    await p.click('[data-more]'); await p.click('main#view [data-mphones]'); await p.waitForSelector('dialog .phonelist li:has-text("Sanne") a[href^="https://wa.me/31612345678"]');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // directie ziet het noodcontact bij Noodnummers
    const m = watch(await ctx.newPage()); await m.goto(URL + '#directie'); await m.waitForSelector('[data-demo]'); await login(m, 'Mark');
    await m.waitForSelector('.dhome'); await m.click('.hlinks [data-nood]'); await m.waitForSelector('dialog [data-icesel]');
    const sid = (await demoDb(m)).db.employees.find(e => e.name.startsWith('Sanne')).id;
    await m.selectOption('dialog [data-icesel]', sid); await m.waitForSelector('dialog [data-iceout] a:has-text("Anna")');
    await ctx.close(); pages.splice(pages.indexOf(p), 1); pages.splice(pages.indexOf(m), 1);
  });
  await test('rechten per functie: Bar mag plannen en ziet keukenlijsten; uitzondering per persoon', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('.posrow', { state: 'attached' });
    await p.evaluate(() => { document.querySelector('details.setsec[data-k="1"]').open = true; });
    await p.click('.posrow:has-text("Bar") [data-posrights]'); await p.waitForSelector('dialog:has-text("Rechten: Bar")');
    await p.check('dialog [name=lists][value="Keuken"]'); await p.check('dialog [name=level][value="shiftleader"]'); await p.click('dialog button[value=save]');
    await p.waitForSelector('.posrow:has-text("Bar"):has-text("Shiftleader")');
    let db = (await demoDb(p)).db;
    assert.equal(db.employees.find(e => e.name.startsWith('Daan')).role, 'planner', 'Daan (Bar) is geen shiftleader geworden');
    // Daan logt in: planning als shiftleader, keukenlijsten zichtbaar
    const d = watch(await ctx.newPage()); await d.goto(URL + '#personeel'); await d.waitForSelector('[data-demo]'); await login(d, 'Daan');
    await d.waitForSelector('[data-tab="planning"]'); await d.click('[data-tab="lijsten"]'); await d.waitForSelector('.lcard');
    assert.ok(await d.$('.lcard:has-text("keuken")') || await d.$('.lcard:has-text("Keuken")'), 'Daan ziet geen keukenlijst');
    // uitzondering: Daan nooit plannen
    await p.click('[data-tab="team"]'); await p.click('tr:has-text("Daan")'); await p.waitForSelector('dialog [name=plan_mode]');
    await p.selectOption('dialog [name=plan_mode]', 'nee'); await p.click('dialog button[value=save]'); await p.waitForTimeout(400);
    db = (await demoDb(p)).db;
    const daan = db.employees.find(e => e.name.startsWith('Daan'));
    assert.ok(daan.role === 'staff' && daan.plan_mode === 'nee', 'uitzondering Nooit werkt niet: ' + daan.role + '/' + daan.plan_mode);
    await ctx.close(); pages.splice(pages.indexOf(p), 1); pages.splice(pages.indexOf(d), 1);
  });
  await test('kaarten: directie uploadt de menukaart, medewerker opent hem in de app', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'kaarten'); await p.click('[data-kadd]');
    const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<<>>>>endobj\n4 0 obj<</Length 33>>stream\n0.57 0.15 0.03 rg 20 20 260 360 re f\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
    assert.strictEqual(await p.$$eval('.kcard', x => x.length), 5, 'de vijf standaardkaarten staan er niet');
    await p.fill('dialog [name=title]', 'Testkaart'); await p.setInputFiles('dialog [name=file]', { name: 'menu.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
    await p.click('dialog button[value=save]'); await p.waitForSelector('.kcard:has-text("Testkaart")');
    // directie zet zelf een gerecht in een categorie
    await p.click('.kcard:has-text("Menukaart") [data-kopen]'); await p.waitForSelector('dialog.menulist[open] .ml-item', { timeout: 15000 });
    await p.click('dialog.menulist [data-mledit]'); await p.click('dialog.menulist [data-mladd]');
    const hoofdK = await p.$eval('dialog.dlg[open] [name=sec]', s => [...s.options].find(o => o.text === 'Hoofd').value);
    await p.selectOption('dialog.dlg[open] [name=sec]', hoofdK);
    await p.fill('dialog.dlg[open] [name=name]', 'Testgerecht met kreeft'); await p.fill('dialog.dlg[open] [name=lines]', 'Bisque · venkel');
    await p.fill('dialog.dlg[open] [name=price]', '38'); await p.fill('dialog.dlg[open] [name=allergens]', 'schaaldieren');
    await p.click('dialog.dlg[open] button[value=save]'); await p.waitForSelector('dialog.menulist .ml-ed:has-text("Testgerecht met kreeft")');
    // nieuwe categorie
    await p.click('dialog.menulist [data-mladd]'); await p.selectOption('dialog.dlg[open] [name=sec]', '__new');
    await p.fill('dialog.dlg[open] [name=newsec]', 'Dessert'); await p.fill('dialog.dlg[open] [name=name]', 'Tarte tatin');
    await p.click('dialog.dlg[open] button[value=save]'); await p.waitForSelector('dialog.menulist [data-mlsec]:text-is("Dessert")');
    // weghalen
    await p.click('dialog.menulist .ml-ed:has-text("Tarte tatin")'); await p.click('dialog.dlg[open] button[value=delete]');
    await p.click('dialog.dlg[open]:has-text("Weet je het zeker") button[value=save]');
    await p.waitForSelector('dialog.menulist [data-mlsec]:text-is("Dessert")', { state: 'detached' });
    await p.click('dialog.menulist [data-mlclose]'); await p.waitForSelector('dialog.menulist', { state: 'detached' });
    const s2 = watch(await ctx.newPage()); await s2.setViewportSize({ width: 390, height: 844 });
    await s2.goto(URL + '#personeel'); await s2.waitForSelector('[data-demo]'); await login(s2, 'Sanne');
    await s2.click('[data-tab=kaarten]'); await s2.click('.kcard:has-text("Testkaart") [data-kopen]');
    await s2.waitForSelector('dialog.viewer[open] canvas.viewer-page', { timeout: 15000 });
    await s2.click('dialog.viewer [data-vclose]'); await s2.waitForSelector('dialog.viewer', { state: 'detached' });
    await s2.click('.kcard:has-text("Menukaart") [data-kopen]');   // standaardkaart uit de map kaarten/: als lijst met filter
    await s2.waitForSelector('dialog.menulist[open] .ml-item', { timeout: 15000 });
    const all = await s2.$$eval('.ml-item', x => x.length);
    const txt = await s2.$eval('dialog.menulist .ml-body', e => e.innerText);
    assert.ok(/Kreeft & langoustine/.test(txt), 'ligatuur ft valt weg (Kree)');
    assert.ok(/4 gangen[\s\S]{0,40}€ 68/.test(txt) && !/Allergie of dieetwens/.test(txt), 'menuprijzen per aantal gangen kloppen niet');
    await s2.click('dialog.menulist [data-mlsec]:text-is("Hoofd")');
    const hoofd = await s2.$$eval('.ml-item', x => x.length);
    assert.ok(hoofd > 0 && hoofd < all, `filter Hoofd werkt niet (${hoofd} van ${all})`);
    assert.deepStrictEqual(await s2.$$eval('.ml-sec', x => x.map(e => e.textContent)), ['Hoofd'], 'andere kopjes zichtbaar bij filter');
    const kreeft = await s2.$eval('.ml-item:has-text("Testgerecht met kreeft")', e => e.textContent);
    assert.ok(/€ 38/.test(kreeft) && /schaaldieren/.test(kreeft), 'medewerker ziet het nieuwe gerecht niet goed: ' + kreeft);
    assert.ok(!(await s2.$('dialog.menulist [data-mledit]')), 'medewerker kan de kaart bewerken');
    await s2.click('dialog.menulist [data-mlsec]:text-is("Alles")'); await s2.fill('dialog.menulist [data-mlq]', 'zzzgeenzzz');
    await s2.waitForSelector('dialog.menulist .hint:has-text("Niets gevonden")');
    await s2.click('dialog.menulist [data-mlclose]'); await s2.waitForSelector('dialog.menulist', { state: 'detached' });
    await s2.click('.kcard:has-text("Wijnkaart") [data-kopen]');
    await s2.waitForSelector('dialog.menulist[open] .ml-price:has-text("Glas €")', { timeout: 15000 });
    assert.ok(!(await s2.$('dialog.menulist [data-mlpdf]')), 'knop Als kaart hoort weg te zijn');
    assert.ok(!(await s2.$('[data-kadd]')), 'medewerker kan kaarten toevoegen');
    await ctx.close(); pages.splice(pages.indexOf(p), 1); pages.splice(pages.indexOf(s2), 1);
  });
  await test('telefoon: geen enkel scherm loopt rechts van het scherm af', async () => {
    // elk element binnen #view moet binnen de schermbreedte blijven (behalve in bewust scrollende tabellen)
    const outside = p => p.evaluate(() => { const W = document.documentElement.clientWidth, out = [];
      document.querySelectorAll('#view *').forEach(e => { if (e.closest('.table-wrap')) return; const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1) out.push(e.tagName + '.' + String(e.className).slice(0, 30)); });
      return out.slice(0, 3); });
    for (const [who, hash, tabs] of [['Mark', '#directie', ['overzicht', 'planning', 'klokken', 'lijsten', 'aanvragen', 'team', 'uren', 'instellingen']], ['Sanne', '#personeel', ['mijn', 'planning', 'diensten', 'beschikbaar', 'aanvragen']]]) {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); const p = watch(await ctx.newPage());
      await fresh(p, hash); await login(p, who);
      for (const t of tabs) {
        if (t === 'instellingen') { await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('details.setsec'); await p.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true))); } else await tab(p, t);
        await p.waitForTimeout(350);
        const o = await outside(p); assert.deepStrictEqual(o, [], `${who} › ${t} is te breed: ${o.join(', ')}`);
      }
      await ctx.close(); pages.splice(pages.indexOf(p), 1);
    }
  });
  await test('bijlage (pdf) opent in de app zelf, niet in een los tabblad', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    // klein maar geldig pdf-bestand met één pagina
    const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<<>>>>endobj\n4 0 obj<</Length 33>>stream\n0.57 0.15 0.03 rg 20 20 260 360 re f\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
    await p.click('[data-annnew]'); await p.fill('dialog [name=title]', 'Wijnkaart');
    await p.setInputFiles('dialog [name=file]', { name: 'wijnkaart.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
    await p.click('dialog button[value=save]'); await p.waitForSelector('.dhome .hrow:has-text("Wijnkaart")');
    await p.click('.dhome .hrow:has-text("Wijnkaart")'); await p.waitForSelector('dialog .annall .ann:has-text("Wijnkaart") [data-annview]');
    const before = ctx.pages().length;
    await p.click('dialog .annall .ann:has-text("Wijnkaart") [data-annview]');
    await p.waitForSelector('dialog.viewer[open] canvas.viewer-page', { timeout: 15000 });
    assert.strictEqual(ctx.pages().length, before, 'er ging een los tabblad open');
    const painted = await p.waitForFunction(() => { const c = document.querySelector('canvas.viewer-page'); if (!c || !c.width) return false; const d = c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data; return d[0] > 100 && d[1] < 80; }, null, { timeout: 10000 }).then(() => true, () => false);
    assert.ok(painted, 'pdf-pagina is niet getekend');
    await p.click('dialog.viewer [data-vclose]'); await p.waitForSelector('dialog.viewer', { state: 'detached' });
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('iPhone: medewerkervenster scrolt binnen het venster tot de knoppen', async () => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'team'); await p.click('tr:has-text("Sanne") >> nth=0'); await p.waitForSelector('dialog[open]');
    const r = await p.evaluate(() => {
      const d = document.querySelector('dialog[open]'); const cs = getComputedStyle(d);
      return { oy: cs.overflowY, fits: d.getBoundingClientRect().bottom <= innerHeight + 1, htmlOv: getComputedStyle(document.documentElement).overflow };
    });
    assert.equal(r.oy, 'auto'); assert.ok(r.fits, 'venster valt buiten het scherm'); assert.equal(r.htmlOv, 'hidden');
    await p.locator('dialog[open] button[value=save]').scrollIntoViewIfNeeded();
    assert.ok(await p.locator('dialog[open] button[value=save]').isVisible());
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('foutmelding verschijnt in het venster', async () => {
    await shared.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await tab(shared, 'team'); await shared.click('[data-new]');
    await shared.fill('dialog [name=name]', 'Test'); await shared.fill('dialog [name=email]', 'sanne@voorbeeld.nl'); await shared.click('dialog button[value=save]');
    await shared.waitForSelector('dialog .dlgerr');
  });

  await test('Engels: taalknop onder Meer vertaalt menu, klokken en de overuren-vraag', async () => {
    const ctx = await browser.newContext({ ...require('playwright').devices['iPhone 13'], locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await setDemoDb(p, `const s = db.employees.find(e => e.name.startsWith('Sanne')); const st = new Date(Date.now() - 5 * 3600e3), en = new Date(Date.now() - 2 * 3600e3);
      const hh = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), ds = d => d.toLocaleDateString('sv-SE');
      db.entries = db.entries.filter(e => !(e.employee_id === s.id && (!e.clock_out || new Date(e.clock_in) > new Date(Date.now() - 6 * 3600e3))));
      db.shifts = db.shifts.filter(x => !(x.employee_id === s.id && x.date === ds(st)));
      db.shifts.push({ id: 'en-sh', employee_id: s.id, date: ds(st), start_time: hh(st), end_time: hh(en), break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.entries.push({ id: 'en-e', employee_id: s.id, clock_in: st.toISOString(), clock_out: null, break_minutes: 0, break_started_at: null, flags: [], status: 'open' });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-tab=meer], [data-more]'); await p.waitForSelector('[data-mlang]'); await p.click('[data-mlang]');
    await p.waitForSelector('[data-mlang]'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));   // je blijft op Meer
    await p.click('[data-tab=klokken]'); await p.waitForSelector('[data-clock=uit]'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const nav = await p.textContent('nav, .tabbar, body');
    assert.ok(/Schedule/.test(nav) && /Checklists/.test(nav), 'menu niet in het Engels');
    assert.equal((await p.textContent('[data-clock=uit]')).trim(), 'Clock out');
    const safe = await p.evaluate(async () => { const d = document.createElement('div'); d.innerHTML = '<select><option>Bediening</option></select><p>Met de hand afwassen</p><p>Kassa t/m zo opmaken</p>'; document.body.append(d); await new Promise(r => setTimeout(r, 50));
      const r = [d.querySelector('select').value, d.querySelector('option').textContent, d.querySelectorAll('p')[0].textContent, d.querySelectorAll('p')[1].textContent]; d.remove(); return r; });
    assert.deepStrictEqual(safe, ['Bediening', 'Floor', 'Met de hand afwassen', 'Kassa t/m zo opmaken'], 'vertaling raakt opgeslagen waarden of eigen tekst: ' + safe.join(' | '));
    await p.click('[data-clock=uit]'); await p.waitForSelector('dialog[open]:has-text("Did you work longer?")');
    assert.ok(await p.$('dialog[open]:has-text("I worked longer")') && await p.$('dialog[open]:has-text("end of shift")'), 'keuze niet vertaald');
    await p.click('dialog[open] [data-otyes]'); await p.click('dialog[open] button[value=save]'); await p.waitForSelector('dialog[open] :text("Please fill in what you did.")'); await p.fill('dialog[open] [name=why]', 'Last table stayed long'); await p.click('dialog[open] button[value=save]');
    await p.waitForSelector('[data-clock=in]');
    const { db } = await demoDb(p); const e = db.entries.find(x => x.id === 'en-e');
    assert.ok(e.clock_out && e.overtime_status === 'requested', 'overuren niet aangevraagd');
    // terug naar Nederlands
    await p.click('[data-tab=meer], [data-more]'); await p.waitForSelector('[data-mlang]'); await p.click('[data-mlang]'); await p.waitForTimeout(800);
    assert.ok(/Rooster/.test(await p.textContent('.tabs')) && /Afspraken/.test(await p.textContent('#view')), 'terug naar Nederlands lukt niet');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('Engels: checklists in het Engels, eigen tekst zonder vertaling blijft Nederlands', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await setDemoDb(p, `const l = db.checklists.find(x => x.name === 'Opening bediening'); l.items.push({ id: 'ix', label: 'Met de hand afwassen' });`);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'lijsten'); await p.waitForSelector('details.lcard');
    await p.evaluate(() => document.querySelectorAll('details.lcard').forEach(d => (d.open = true)));
    const txt = await p.textContent('#view');
    assert.ok(/Opening – floor/.test(txt) && /Alarm off, walked a round/.test(txt), 'checklist niet in het Engels');
    assert.ok(/Met de hand afwassen/.test(txt), 'onderdeel zonder Engelse tekst moet Nederlands blijven');
    assert.ok(!/Alarm uit, rondje gelopen/.test(txt), 'Nederlandse tekst staat er nog');
    await p.click('[data-tick*="|i1"]'); await p.waitForTimeout(300);
    const { db } = await demoDb(p); assert.ok(db.ticks.some(t => t.item_id === 'i1'), 'afvinken in het Engels werkt niet');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'lijsten'); await p.waitForSelector('details.lcard'); await p.evaluate(() => document.querySelectorAll('details.lcard').forEach(d => (d.open = true)));
    assert.ok(/Alarm uit, rondje gelopen/.test(await p.textContent('#view')), 'in het Nederlands niet terug');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('shiftleader ziet bovenaan een taak als er uren op goedkeuring wachten', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Daan');
    await setDemoDb(p, `const d = db.employees.find(x => x.name.startsWith('Daan')); d.role = 'planner'; d.plan_mode = 'ja';
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const t = h => new Date(Date.now() - h * 3600e3).toISOString();
      db.entries.forEach(e => { if (e.status === 'pending') e.status = 'approved'; });
      db.entries.push({ id: 'lt1', employee_id: sanne.id, clock_in: t(30), clock_out: t(26), break_minutes: 0, break_started_at: null, flags: [], status: 'pending', overtime_status: 'requested', overtime_reason: 'Druk' });
      db.entries.push({ id: 'lt2', employee_id: d.id, clock_in: t(50), clock_out: t(46), break_minutes: 0, break_started_at: null, flags: [], status: 'pending' });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.waitForSelector('.taskcard:has-text("1 werktijd wacht op goedkeuring")');
    assert.ok(/overuren/.test(await p.textContent('.taskcard')), 'overuren niet genoemd');
    // ook in het Engels: geen Nederlands meer op de taakkaart
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('.taskcard'); await p.waitForTimeout(400);
    { const t = await p.textContent('.taskcard'); assert.ok(!/\b(wacht|goedkeuring|werktijd|overuren|tik|controleren|keuren|weken|oudste|eerst|bekijk|tijden|doorgegeven)\b/i.test(t), 'Nederlands op taakkaart (EN): ' + t); assert.ok(/approv/i.test(t), 'EN-taakkaart onvolledig: ' + t); }
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl')); await p.reload(); await p.waitForSelector('.taskcard'); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('.taskcard'); await p.waitForSelector('[data-eok^="lt1|"]');
    // na goedkeuren verdwijnt de taak
    await p.click('[data-eok^="lt1|"] >> nth=0'); await p.waitForTimeout(300);
    if (await p.$('dialog[open]')) { const b = await p.$('dialog[open] button[value=save], dialog[open] .btn.primary'); if (b) await b.click(); await p.waitForTimeout(300); }
    const { db } = await demoDb(p); assert.ok(db.entries.find(x => x.id === 'lt1').status === 'approved', 'niet goedgekeurd');
    await tab(p, 'mijn'); await p.waitForTimeout(500);
    assert.ok(!(await p.$('.taskcard')), 'taak blijft staan na goedkeuren');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('shiftleader keurt uren goed bij Klokken (niet de eigen, niet aanpassen, geen lonen)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Daan');
    await setDemoDb(p, `const d = db.employees.find(x => x.name.startsWith('Daan')); d.role = 'planner'; d.plan_mode = 'ja';
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const t = h => new Date(Date.now() - h * 3600e3).toISOString();
      const base = { break_minutes: 0, break_started_at: null, flags: [], reason: null, status: 'pending', manager_note: null, edited: false };
      db.entries = db.entries.filter(e => !(new Date(e.clock_out || Date.now()) > new Date(Date.now() - 5 * 3600e3)));   // ook demo-diensten die nog doorlopen (anders overlap 's avonds)
      db.shifts = db.shifts.filter(x => x.employee_id !== sanne.id || Math.abs(new Date(x.date) - Date.now()) > 3 * 864e5);   // geen dienst die de testtijden 'inpikt' (tijdstip-onafhankelijk)
      db.entries.push({ ...base, id: 'le1', employee_id: sanne.id, clock_in: t(3.9), clock_out: t(3.5), overtime_status: 'requested', overtime_reason: 'Druk', in_lat: 52.1, in_lng: 5.6 });
      db.entries.push({ ...base, id: 'le2', employee_id: d.id, clock_in: t(3.4), clock_out: t(3), corr_status: 'requested', corr_in: t(3.4), corr_out: t(2.95), corr_break: 0, corr_reason: 'Eigen' });
      db.entries.push({ ...base, id: 'le3', employee_id: sanne.id, clock_in: t(2.9), clock_out: t(2.5), corr_status: 'requested', corr_in: t(2.9), corr_out: t(2.4), corr_break: 0, corr_reason: 'Langer gebleven' });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'klokken'); await p.waitForSelector('[data-eok="le1|approved"]');
    assert.ok(!(await p.$('[data-eedit]')) && !(await p.$('[data-newentry]')) && !(await p.$('[data-settings]')), 'shiftleader kan registraties aanpassen of instellingen openen');
    assert.ok(!(await p.$('.entry:has-text("Daan") [data-eok]')) && !(await p.$('[data-eno="le2"]')), 'shiftleader kan eigen uren goedkeuren');
    assert.ok(!(await p.$('[data-corrok="le2"]')), 'shiftleader kan eigen doorgegeven tijd overnemen');
    assert.ok(!/€/.test(await p.textContent('#view')), 'shiftleader ziet bedragen');
    await p.click('[data-eok="le1|approved"]'); await p.waitForSelector('.toast:has-text("Goedgekeurd")');   // 's avonds valt de test-uitkloktijd binnen de dienst: dan +0 min overuren
    await p.waitForSelector('[data-corrok="le3"]'); await p.click('[data-corrok="le3"]'); await p.waitForSelector('.toast:has-text("Tijd overgenomen")');
    const { db } = await demoDb(p); const g = id => db.entries.find(x => x.id === id);
    assert.equal(g('le1').status, 'approved'); assert.equal(g('le1').overtime_status, 'approved');
    assert.equal(g('le2').status, 'pending', 'eigen uren zijn goedgekeurd'); assert.equal(g('le3').corr_status, 'approved');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('eerder begonnen: bij goedkeuren vraagt de app of het klopt; ja telt mee, nee niet (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `const sanne = db.employees.find(e => e.name.startsWith('Sanne'));
      const dISO = n => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const at = (n, hm) => new Date(dISO(n) + 'T' + hm + ':00').toISOString();
      db.settings.overtime_round = 5;
      db.shifts = db.shifts.filter(x => x.employee_id !== sanne.id); db.entries = db.entries.filter(x => x.employee_id !== sanne.id);
      const base = { break_minutes: 0, break_set: true, break_started_at: null, flags: [], reason: null, status: 'pending', manager_note: null, edited: false, employee_id: sanne.id };
      [[3, 'ea1', '15:58'], [4, 'ea2', '16:20'], [5, 'ea3', '16:52']].forEach(([n, id, cin]) => {
        db.shifts.push({ id: 's' + id, employee_id: sanne.id, date: dISO(n), start_time: '17:00', end_time: '22:00', break_minutes: 0, position: 'Bediening', note: '', published: true });
        db.entries.push({ ...base, id, clock_in: at(n, cin), clock_out: at(n, '22:00') });
      });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'klokken'); await p.waitForSelector('[data-eok="ea1"]');
    assert.match(await p.locator('.entry:has([data-eok="ea1"])').innerText(), /Ingeklokt om 15:58, de dienst begon om 17:00\. Bij goedkeuren kies je of dat meetelt\./);
    assert.ok(!/Bij goedkeuren kies je/.test(await p.locator('.entry:has([data-eok="ea3"])').innerText()), '8 minuten te vroeg geeft al een vraag');
    await p.click('[data-eok="ea1"]'); await p.waitForSelector('dialog[open] [data-early-yes]');
    assert.match(await p.locator('dialog[open]').innerText(), /Klopt het dat Sanne eerder is begonnen\? Ingeklokt om 15:58, de dienst begon om 17:00\./);
    assert.match(await p.locator('dialog[open] [data-early-yes]').innerText(), /Ja, telt vanaf 16:00/);   // naar beneden afgerond per 5 minuten
    await p.click('dialog[open] [data-early-yes]'); await p.waitForSelector('.toast:has-text("eerder begonnen telt mee")');
    // sluiten zonder keuze: er gebeurt niets
    await p.click('[data-eok="ea2"]'); await p.waitForSelector('dialog[open] [data-early-no]'); await p.click('dialog[open] [data-close]'); await p.waitForTimeout(300);
    assert.equal((await demoDb(p)).db.entries.find(x => x.id === 'ea2').status, 'pending', 'venster sluiten keurt toch goed');
    // Engels
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'klokken'); await p.waitForSelector('[data-eok="ea2"]');
    assert.match(await p.locator('.entry:has([data-eok="ea2"])').innerText(), /Clocked in at 16:20, the shift started at 17:00\. When approving you choose whether that counts\./);
    await p.click('[data-eok="ea2"]'); await p.waitForSelector('dialog[open] [data-early-no]');
    const en = await p.locator('dialog[open]').innerText();
    assert.match(en, /Started earlier\?/); assert.match(en, /Is it right that Sanne started earlier\? Clocked in at 16:20, the shift started at 17:00\./);
    assert.match(en, /Yes, counts from 16:20/); assert.match(en, /No, counts from 17:00/);
    await p.click('dialog[open] [data-early-no]'); await p.waitForSelector('.toast:has-text("Approved")');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    const { db } = await demoDb(p); const g = id => db.entries.find(x => x.id === id);
    assert.equal(g('ea1').status, 'approved'); assert.equal(g('ea1').early_ok, true);
    assert.equal(g('ea2').status, 'approved'); assert.equal(g('ea2').early_ok, false);
    // de kaart laat zien vanaf wanneer het telt: ea1 16:00–22:00 (6 u), ea2 17:00–22:00 (5 u)
    await tab(p, 'klokken'); await p.click('[data-cf="all"]'); await p.waitForTimeout(300);
    let txt = await p.textContent('#view');
    if (!/Eerder begonnen telt mee \(vanaf 16:00\)/.test(txt)) { await p.click('[data-act="prev"]'); await p.waitForTimeout(400); txt = await p.textContent('#view'); }
    assert.match(txt, /Eerder begonnen telt mee \(vanaf 16:00\)/);
    assert.match(txt, /Telt mee\s*16:00.{1,3}22:00\s*6\su\s·\s\+1\su\st\.o\.v\.\splanning/);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('publiceren: eerst zien welke diensten het zijn en wie een mail krijgt (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `const sanne = db.employees.find(e => e.name.startsWith('Sanne')); sanne.email = sanne.email || 'sanne@example.com';
      const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 6);   // zondag van deze week
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      db.shifts.forEach(x => { x.published = true; });
      db.shifts = db.shifts.filter(x => !(x.employee_id === sanne.id && x.date === ds));
      db.shifts.push({ id: 'pub1', employee_id: sanne.id, date: ds, start_time: '17:00', end_time: '23:00', break_minutes: 30, position: 'Bediening', note: '', published: false });
      db.shifts.push({ id: 'pub2', employee_id: null, date: ds, start_time: '18:00', end_time: '22:00', break_minutes: 0, position: 'Bediening', note: '', published: false });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'planning'); await p.waitForSelector('[data-act=publish]'); await p.click('[data-act=publish]');
    await p.waitForSelector('dialog[open] .publist');
    let t = await p.locator('dialog[open]').innerText();
    assert.match(t, /Je publiceert 2 diensten:/); assert.match(t, /17:00–23:00\s*Sanne Bakker/); assert.match(t, /18:00–22:00\s*Open dienst/);
    assert.match(t, /Krijgt een mail:\s*Sanne Bakker/);
    await p.click('dialog[open] .dlg-foot [data-close]'); await p.waitForTimeout(300);
    assert.equal((await demoDb(p)).db.shifts.find(x => x.id === 'pub1').published, false, 'annuleren publiceert toch');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'planning'); await p.waitForSelector('[data-act=publish]'); await p.click('[data-act=publish]');
    await p.waitForSelector('dialog[open] .publist');
    t = await p.locator('dialog[open]').innerText();
    assert.match(t, /You are publishing 2 shifts:/); assert.match(t, /Gets an email:\s*Sanne Bakker/); assert.match(t, /Open shift/);
    assert.ok(!/Je publiceert|Krijgt een mail|Annuleren|Open dienst/.test(t), 'Nederlands in het Engelse venster: ' + t);
    await p.click('dialog[open] [data-pubyes]'); await p.waitForTimeout(600);
    assert.equal((await demoDb(p)).db.shifts.find(x => x.id === 'pub1').published, true);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('planning telefoon: Niet inzetbaar is compact (voornaam, alleen ziek/vakantie/vrij erbij)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `const t = new Date().toLocaleDateString('sv-SE'); const by = n => db.employees.find(e => e.name.startsWith(n));
      const sanne = by('Sanne'), noor = by('Noor'), daan = by('Daan'); noor.contract_type = 'nuluren';
      db.shifts = db.shifts.filter(x => x.date !== t || ![sanne.id, noor.id, daan.id].includes(x.employee_id));
      db.requests = db.requests.filter(r => ![sanne.id, noor.id, daan.id].includes(r.employee_id));
      db.availability = db.availability.filter(a => a.date !== t);
      const rq = (e, type) => ({ id: 'ni' + e.id, employee_id: e.id, type, start_date: t, end_date: t, from_time: null, to_time: null, status: 'approved', note: '', manager_note: null, created_at: new Date().toISOString() });
      db.requests.push(rq(sanne, 'ziek'), rq(daan, 'vakantie'));
      db.availability.push({ employee_id: noor.id, date: t, kind: 'niet', note: null });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'planning'); await p.waitForSelector('.mleaves');
    const t = (await p.locator('.mleaves').innerText()).replace(/\s+/g, ' ');
    assert.match(t, /Niet inzetbaar/i); assert.match(t, /Sanne ziek/); assert.match(t, /Daan vakantie/); assert.match(t, /Noor/);
    assert.ok(!/Ziekmelding|niet beschikbaar|Bakker/i.test(t), 'te lang: ' + t);
    assert.match(await p.getAttribute('.mleaves .leave.sick', 'title'), /Sanne Bakker · Ziekmelding/);
    if (process.env.E2E_SHOTS) await p.locator('.mleaves').screenshot({ path: require('path').join(process.env.E2E_SHOTS, 'nietinzetbaar.png') });
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'planning'); await p.waitForSelector('.mleaves');
    const en = (await p.locator('.mleaves').innerText()).replace(/\s+/g, ' ');
    assert.match(en, /Sanne sick/); assert.match(en, /Daan holiday/); assert.ok(!/ziek|vakantie|inzetbaar/i.test(en), 'Nederlands: ' + en);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('dagrapport: shiftleader vult in, directie leest het met de cijfers', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Daan');
    await setDemoDb(p, `const d = db.employees.find(x => x.name.startsWith('Daan')); d.role = 'planner'; d.plan_mode = 'ja';
      const b = new Date(Date.now() - 5 * 3600e3), bd = b.getFullYear() + '-' + String(b.getMonth() + 1).padStart(2, '0') + '-' + String(b.getDate()).padStart(2, '0');
      db.shifts.push({ id: 'rep-1', employee_id: d.id, date: bd, start_time: '00:00', end_time: '23:59', break_minutes: 0, position: 'Bar', note: '', published: true });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    await tab(p, 'mijn');
    await p.waitForSelector('[data-drepnew]'); await p.click('[data-drepnew]'); await p.waitForSelector('dialog textarea[name=notes]');
    await p.click('dialog .busyopt:has-text("Druk")'); await p.fill('dialog textarea[name=notes]', 'Terras vol, keuken liep goed.'); await p.fill('dialog input[name=sold_out]', 'Tarte tatin');
    await p.click('dialog button[value=save]'); await p.waitForSelector('.toast:has-text("Dagrapport verstuurd")');
    const { db } = await demoDb(p);
    const r = Object.values(db.dayreports)[0];
    assert.ok(r && r.busy === 'druk' && /Terras vol/.test(r.notes) && r.sold_out === 'Tarte tatin', 'dagrapport niet opgeslagen');
    assert.ok(db.notifications.some(n => /^Dagrapport/.test(n.title) && n.view === 'overzicht:rapport:' + r.date), 'directie krijgt geen melding');
    await p.close(); pages.splice(pages.indexOf(p), 1);   // anders kan deze pagina de demo-opslag van de volgende overschrijven
    // ook een gewone medewerker die vandaag werkt schrijft een eigen rapport
    const s2 = watch(await ctx.newPage()); await s2.setViewportSize({ width: 390, height: 844 });
    await s2.goto(URL + '#personeel'); await s2.waitForSelector('[data-demo]');
    await setDemoDb(s2, `const e = db.employees.find(x => x.name.startsWith('Sanne')); const b = new Date(Date.now() - 5 * 3600e3), bd = b.getFullYear() + '-' + String(b.getMonth() + 1).padStart(2, '0') + '-' + String(b.getDate()).padStart(2, '0');
      db.shifts.push({ id: 'rep-2', employee_id: e.id, date: bd, start_time: '00:00', end_time: '23:59', break_minutes: 0, position: 'Bediening', note: '', published: true });`);
    await s2.reload(); await s2.waitForSelector('[data-demo]'); await login(s2, 'Sanne');
    await s2.click('[data-tab=klokken]'); await s2.waitForSelector('[data-drepnew]'); await s2.click('[data-drepnew]'); await s2.waitForSelector('dialog[open] textarea[name=notes]');
    await s2.fill('dialog[open] textarea[name=notes]', 'Bediening liep soepel.'); await s2.click('dialog[open] button[value=save]'); await s2.waitForSelector('.toast:has-text("Dagrapport verstuurd")');
    const all = Object.values((await demoDb(s2)).db.dayreports);
    assert.strictEqual(all.length, 2, 'rapport van de medewerker overschrijft dat van de shiftleader');
    const m = watch(await ctx.newPage()); await m.setViewportSize({ width: 1280, height: 900 });
    await m.goto(URL + '#directie'); await m.waitForSelector('[data-demo]'); await login(m, 'Mark');
    await m.waitForSelector('[data-dreps]'); await m.click('[data-dreps]'); await m.click('dialog [data-drep]');
    await m.waitForSelector('dialog .reptxt:has-text("Terras vol")');
    await m.waitForSelector('dialog .reptxt:has-text("Bediening liep soepel")');
    assert.ok(await m.$('dialog .minikpis.static'), 'cijfers ontbreken in het dagrapport');
    await ctx.close();
  });
  await test('diploma: toevoegen in team, planning waarschuwt zonder SVH, melding bij verlopen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'team'); await p.click('tr:has-text("Sanne")'); await p.waitForSelector('dialog [data-certadd]');
    await p.selectOption('dialog [data-certkind]', 'svh');
    const soon = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
    await p.fill('dialog [data-certexp]', soon); await p.click('dialog [data-certadd]');
    await p.waitForSelector('dialog .certlist li:has-text("Sociale Hygiëne")');
    let { db } = await demoDb(p);
    assert.strictEqual(db.certs.length, 1, 'diploma niet opgeslagen');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // een dag waarop Sanne niet werkt maar een ander wel: planning laat 'Geen SVH' zien
    await setDemoDb(p, `const s = db.employees.find(x => x.name.startsWith('Sanne')); const o = db.employees.find(x => x.name.startsWith('Noor'));
      const d = new Date(Date.now() + 864e5), ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      db.shifts = db.shifts.filter(x => x.date !== ds); db.shifts.push({ id: 'svh-1', employee_id: o.id, date: ds, start_time: '12:00', end_time: '20:00', break_minutes: 0, position: 'Keuken', note: '', published: true });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    ({ db } = await demoDb(p));
    assert.ok(db.notifications.some(n => /verloopt binnenkort/.test(n.title)), 'medewerker krijgt geen melding voor het verlopen');
    assert.ok(db.notifications.some(n => /^Diploma verloopt: Sanne/.test(n.title)), 'directie krijgt geen melding voor het verlopen');
    await tab(p, 'planning'); await p.click('[data-act=today]');
    let found = await p.$('.covp:has-text("Geen SVH")');
    if (!found) { await p.click('[data-act=next]'); found = await p.waitForSelector('.covp:has-text("Geen SVH")'); }
    assert.ok(found, 'planning waarschuwt niet');
    await ctx.close();
  });
  await test('niet ingeklokt: melding aan de leiding en de medewerker', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Eva')); const st = new Date(Date.now() - 20 * 60000), en = new Date(Date.now() + 3 * 3600e3);
      const f = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), t = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      db.entries = db.entries.filter(x => x.employee_id !== e.id); db.requests = db.requests.filter(x => x.employee_id !== e.id); db.notifications = [];
      db.shifts.push({ id: 'late-1', employee_id: e.id, date: f(st), start_time: t(st), end_time: t(en) > t(st) ? t(en) : '23:59', break_minutes: 0, position: 'Bediening', note: '', published: true });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    const { db } = await demoDb(p);
    assert.ok(db.notifications.some(n => n.title === 'Eva is nog niet ingeklokt'), 'leiding krijgt geen melding');
    assert.ok(db.notifications.some(n => n.title === 'Je bent nog niet ingeklokt'), 'medewerker krijgt geen melding');
    const before = db.notifications.length; await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(400);
    assert.strictEqual((await demoDb(p)).db.notifications.filter(n => /nog niet ingeklokt/.test(n.title)).length, db.notifications.filter(n => /nog niet ingeklokt/.test(n.title)).length, 'melding dubbel');
    await ctx.close();
  });
  await test('beschikbaarheid: schuifje aan vult tijden, snelkeuze, uit = niet beschikbaar, opmerking op verzoek', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne'); await tab(p, 'beschikbaar');
    await p.click('[data-w="1"]'); await p.waitForSelector('[data-avday="0"]');
    if (await p.isChecked('[name="on-0"]')) await p.click('[data-avday="0"] .avsw');
    assert.ok(await p.isDisabled('[name="f-0"]'), 'tijden niet uit bij schuifje uit');
    await p.click('[data-avday="0"] .avsw'); assert.equal(await p.inputValue('[name="f-0"]'), '11:00'); assert.equal(await p.inputValue('[name="t-0"]'), '00:00');
    await p.click('[data-q="0|middag"]'); assert.equal(await p.inputValue('[name="f-0"]'), '13:00');
    if (await p.isChecked('[name="on-1"]')) await p.click('[data-avday="1"] .avsw');
    assert.ok(!(await p.isVisible('[data-avday="0"] .avnote')), 'opmerking staat al open');
    await p.click('[data-avday="0"] [data-addnote]'); assert.ok(await p.isVisible('[data-avday="0"] .avnote'));
    await p.click('#avform button[value=save]');
    const vraag = await p.waitForSelector('dialog[open] button:has-text("Ja, opslaan")', { timeout: 3000 }).catch(() => null);
    if (vraag) { assert.match(await p.textContent('dialog[open]'), /niet beschikbaar/); await vraag.click(); }
    await p.waitForSelector('.toast:has-text("Beschikbaarheid opgeslagen")');
    const { db } = await demoDb(p); const san = db.employees.find(e => e.name.startsWith('Sanne'));
    const mine = db.availability.filter(a => a.employee_id === san.id).sort((a, b) => a.date.localeCompare(b.date)).slice(-7);
    assert.equal(mine[0].kind, 'middag', JSON.stringify(mine[0])); assert.equal(mine[1].kind, 'niet', JSON.stringify(mine[1]));
    await ctx.close();
  });
  await test('verlof: kosten in uren zichtbaar voor versturen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne'); await tab(p, 'aanvragen');
    const a = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), b = new Date(Date.now() + 34 * 864e5).toISOString().slice(0, 10);
    await p.click('[data-reqnew]');
    await p.fill('dialog[open] [name=start_date]', a); await p.dispatchEvent('dialog[open] [name=start_date]', 'change');
    await p.fill('dialog[open] [name=end_date]', b); await p.dispatchEvent('dialog[open] [name=end_date]', 'change');
    await p.waitForSelector('dialog[open] [data-rqsum]:has-text("5 dagen")');
    assert.match(await p.textContent('dialog[open] [data-rqsum]'), a.slice(0, 4) === String(new Date().getFullYear()) ? /Daarna over/ : new RegExp('Telt mee voor' + a.slice(0, 4)));
    await ctx.close();
  });
  await test('afspraken: dagelijkse herinnering tot gelezen en akkoord', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await p.click('[data-demo]:has-text("Sanne")');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const td = new Date().toLocaleDateString('sv-SE'); db.shifts = db.shifts.filter(x => !(x.employee_id === sanne.id && x.date === td));   // geen dienst vlak voor nu: dan blijft de pop-up bewust weg
      localStorage.setItem(k, JSON.stringify(db)); Object.keys(localStorage).filter(x => x.startsWith('rulesNag:')).forEach(x => localStorage.removeItem(x)); });
    await p.reload(); await p.waitForSelector('dialog[open] [data-rulesnow]', { timeout: 8000 });
    await p.click('dialog[open] [data-close]:has-text("Later")');
    await p.reload(); await p.waitForTimeout(1500);
    assert.ok(!(await p.$('dialog[open] [data-rulesnow]')), 'herinnering vaker dan één keer per dag');
    await p.evaluate(() => { Object.keys(localStorage).filter(k => k.startsWith('rulesNag:')).forEach(k => localStorage.setItem(k, '2000-01-01')); });
    await p.reload(); await p.waitForSelector('dialog[open] [data-rulesnow]', { timeout: 8000 });
    await ctx.close();
  });
  await test('verlof goedkeuren met uren als 14,3 (geen veelvoud van 0,5)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await setDemoDb(p, `const d = db.employees.find(x => x.name.startsWith('Daan')); d.contract_hours = 20;
      const f = n => { const x = new Date(Date.now() + n * 864e5); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
      db.shifts = db.shifts.filter(s => !(s.employee_id === d.id && s.date >= f(150) && s.date <= f(170)));
      db.requests.push({ id: 'dec-1', employee_id: d.id, type: 'vakantie', start_date: f(160), end_date: f(164), status: 'pending', note: null, created_at: new Date().toISOString() });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(500);
    await tab(p, 'aanvragen'); await p.click('[data-ok="dec-1"]'); await p.waitForSelector('dialog[open] [name=hours]');
    const v = await p.inputValue('dialog[open] [name=hours]');
    assert.ok(Number(v) % 0.5 !== 0, 'voorstel is toevallig een veelvoud van 0,5: ' + v);
    await p.click('dialog[open] button[value=save]'); await p.waitForSelector('.toast:has-text("Verlof goedgekeurd")');
    const r = (await demoDb(p)).db.requests.find(x => x.id === 'dec-1');
    assert.strictEqual(r.status, 'approved'); assert.strictEqual(Number(r.leave_hours), Number(v));
    await ctx.close();
  });
  await test('allergenen: directie bevestigt, team ziet alleen bevestigde; leeg bevestigen vraagt eerst', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'kaarten'); await p.waitForSelector('[data-kopen]');
    await setDemoDb(p, `const c = db.menuCards.find(x => x.title === 'Menukaart'); c.allergens = { 'steak tartare': { codes: ['gluten', 'ei'], ok: false, by: 'Voorstel', at: null }, 'tonijn krab': { codes: [], ok: false, by: 'Voorstel', at: null } };`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'kaarten'); await p.click('[data-kopen] >> nth=0'); await p.waitForSelector('dialog.menulist .ml-item');
    await p.click('[data-mlalg]'); await p.waitForSelector('[data-algok="steak tartare"]');
    await p.click('[data-algc="steak tartare|mosterd"] >> nth=0');
    await p.click('[data-algok="steak tartare"] >> nth=0'); await p.waitForSelector('.toast:has-text("Allergenen vastgelegd")');
    await p.click('[data-algok="tonijn krab"]'); await p.waitForSelector('dialog[open]:has-text("géén van de 14")');
    await p.click('dialog[open]:has-text("géén van de 14") [data-close]'); await p.waitForTimeout(300);
    let c = (await demoDb(p)).db.menuCards.find(x => x.title === 'Menukaart');
    assert.deepStrictEqual(c.allergens['steak tartare'].codes, ['ei', 'gluten', 'mosterd']); assert.strictEqual(c.allergens['steak tartare'].ok, true);
    assert.strictEqual(c.allergens['tonijn krab'].ok, false, 'leeg bevestigd zonder te vragen');
    await ctx.close();
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const q = watch(await ctx2.newPage());
    await fresh(q, '#personeel'); await login(q, 'Sanne');
    await setDemoDb(q, `db.menuCards = ${JSON.stringify([c])}.concat((db.menuCards || []).filter(x => x.title !== 'Menukaart'));`);
    await q.reload(); await q.waitForSelector('#view > *', { state: 'attached' }); await q.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(q, 'kaarten'); await q.click('[data-kopen]:has-text("Menukaart")'); await q.waitForSelector('dialog.menulist .ml-item');
    const lines = await q.$$eval('dialog.menulist .ml-all', x => x.map(e => e.textContent));
    assert.ok(lines.some(t => /Ei, Gluten, Mosterd/.test(t)), 'bevestigde allergenen niet zichtbaar: ' + lines.slice(0, 3));
    assert.ok(lines.some(t => /nog niet (gecontroleerd|bekend)/.test(t)), 'onbevestigd gerecht toont geen waarschuwing');
    assert.ok(!lines.some(t => /Voorstel/.test(t)), 'team ziet een voorstel');
    await ctx2.close();
  });
  await test('beschikbaarheid: tijden opslaan, verplicht invullen en terugzien op het startscherm', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await tab(p, 'beschikbaar'); await p.click('.avwk >> nth=1'); await p.waitForSelector('#avform');
    if (!(await p.isChecked('[name="on-0"]'))) await p.click('[data-avday="0"] .avsw');
    await p.fill('[name="f-0"]', ''); await p.click('#avform button[value=save]'); await p.waitForSelector('.toast:has-text("begin- en eindtijd")');
    await p.fill('[name="f-0"]', '18:00'); await p.fill('[name="t-0"]', '01:00');
    await p.click('#avform button[value=save]');
    const vr = await p.waitForSelector('dialog[open] button:has-text("Ja, opslaan")', { timeout: 3000 }).catch(() => null); if (vr) await vr.click();
    await p.waitForSelector('.toast:has-text("Beschikbaarheid opgeslagen")');
    const a = (await demoDb(p)).db.availability.find(x => x.kind === 'tijden');
    assert.ok(a && a.from_time === '18:00' && a.to_time === '01:00', JSON.stringify(a));
    await p.click('[data-w="1"]'); await p.waitForSelector('[data-copyprev]'); await p.click('[data-copyprev]');
    assert.equal(await p.inputValue('[name="f-0"]'), '18:00', 'tijden niet overgenomen met Zelfde als vorige week');
    await tab(p, 'mijn'); await tab(p, 'beschikbaar'); await p.waitForSelector('.avhome');
    assert.ok((await p.textContent('.avhome')).includes('18:00'), 'tijden niet in het overzicht bij Beschikbaar');
    await ctx.close();
  });
  await test('ruilknop zonder komende diensten legt uit waarom het niet kan', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Sanne')); db.shifts = db.shifts.filter(s => s.employee_id !== e.id);`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' });
    await tab(p, 'diensten'); assert.ok(await p.isEnabled('[data-fab]'), 'knop staat uit');
    await p.click('[data-fab]'); await p.click('dialog[open] [data-fabswap]'); await p.waitForSelector('.toast:has-text("geen komende diensten")');
    await ctx.close();
  });
  await test('verlof intrekken: medewerker vraagt erom, directie trekt in', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    const a = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), b = new Date(Date.now() + 44 * 864e5).toISOString().slice(0, 10);
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Sanne')); db.requests.push({ id: 'wd-1', employee_id: e.id, type: 'vakantie', start_date: a[0], end_date: a[1], status: 'approved', leave_hours: 20, note: null, manager_note: null, created_at: new Date().toISOString() });`, [a, b]);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' });
    await tab(p, 'aanvragen'); await p.click('[data-req="wd-1"]'); await p.click('dialog[open] [data-askcancel]');
    await p.click('dialog[open] button:has-text("Vragen")'); await p.waitForSelector('.toast:has-text("Gevraagd")');
    assert.ok((await demoDb(p)).db.requests.find(r => r.id === 'wd-1').cancel_asked_at, 'verzoek niet vastgelegd');
    await logout(p, '#directie'); await login(p, 'Mark'); await tab(p, 'aanvragen');
    await p.waitForSelector('[data-wd="wd-1"]'); assert.ok(await p.isVisible('[data-keep="wd-1"]'), 'geen knop laten staan');
    await p.click('[data-wd="wd-1"]'); await p.click('dialog[open] button:has-text("Intrekken")'); await p.waitForSelector('.toast:has-text("Verlof ingetrokken")');
    const { db } = await demoDb(p); assert.ok(!db.requests.some(r => r.id === 'wd-1'), 'verlof staat er nog');
    assert.ok(db.notifications.some(n => n.title === 'Verlof ingetrokken'), 'geen melding naar medewerker');
    await ctx.close();
  });
  await test('tik op je dienst: venster met tijden, collega\'s en ruilen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    const row = await p.waitForSelector('[data-sdet]'); await row.scrollIntoViewIfNeeded(); await p.evaluate(() => document.querySelector('[data-sdet] .sinfo, [data-sdet] .t')?.click());
    await p.waitForSelector('dialog[open] .sdet-time');
    assert.match(await p.textContent('dialog[open] .sdet-time'), /\d\d:\d\d/);
    assert.ok(await p.$('dialog[open] [data-sdics]'), 'geen agendaknop');
    const sw = await p.$('dialog[open] [data-sdswap]'); if (sw) { await sw.click(); await p.waitForSelector('dialog[open] [name=shift_id]'); }
    await ctx.close();
  });
  await test('verlof voor een deel van de dag: tijden kiezen en opslaan', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne'); await tab(p, 'aanvragen');
    const d = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
    await p.click('[data-reqnew]'); await p.click('dialog[open] label.rq-type:has-text("Vrije dag")');
    await p.fill('dialog[open] [name=start_date]', d); await p.dispatchEvent('dialog[open] [name=start_date]', 'change');
    await p.waitForSelector('dialog[open] [data-rqpart]:not([hidden])');
    await p.click('dialog[open] [data-part="1"]'); await p.fill('dialog[open] [name=from_time]', '14:00'); await p.fill('dialog[open] [name=to_time]', '16:00');
    await p.dispatchEvent('dialog[open] [name=to_time]', 'change');
    assert.match(await p.textContent('dialog[open] [data-rqsum]'), /14:00–16:00/);
    await p.click('dialog[open] button[value=save]'); await p.waitForSelector('.toast:has-text("Aanvraag verstuurd")');
    const r = (await demoDb(p)).db.requests.find(x => x.start_date === d && x.type === 'vrij');
    assert.ok(r && r.from_time === '14:00' && r.to_time === '16:00', JSON.stringify(r));
    await ctx.close();
  });
  await test('recepten: link alleen voor keuken en directie', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    assert.strictEqual(await p.$('a[href^="https://recepten.lilou-ede.nl"]'), null, 'bediening ziet recepten');
    await logout(p, '#personeel'); await login(p, 'Noor');
    await p.click('[data-more]'); await p.waitForSelector('main#view a.mrow[href^="https://recepten.lilou-ede.nl"]');
    await ctx.close();
  });
  await test('paar uur vrij: één datum met tijden, opgeslagen als vrije dag voor een deel van de dag', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne'); await tab(p, 'aanvragen');
    const d = new Date(Date.now() + 22 * 864e5).toISOString().slice(0, 10);
    await p.click('[data-reqnew]'); await p.click('dialog[open] label.rq-type:has-text("Paar uur vrij")');
    assert.ok(await p.isVisible('dialog[open] [name=from_time]'), 'tijden niet zichtbaar');
    await p.fill('dialog[open] [name=start_date]', d); await p.dispatchEvent('dialog[open] [name=start_date]', 'change');
    await p.fill('dialog[open] [name=from_time]', '10:00'); await p.fill('dialog[open] [name=to_time]', '12:00');
    await p.click('dialog[open] button[value=save]'); await p.waitForSelector('.toast:has-text("Aanvraag verstuurd")');
    const r = (await demoDb(p)).db.requests.find(x => x.start_date === d);
    assert.ok(r && r.type === 'vrij' && r.end_date === d && r.from_time === '10:00' && r.to_time === '12:00', JSON.stringify(r));
    await ctx.close();
  });
  await test('medewerker: tabjes Mijn rooster en Team, team per afdeling met dienstlabel', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.click('.segtabs [data-gotab=planning]'); await p.waitForSelector('.segtabs [data-gotab=planning].on');
    let found = false;
    for (let i = 0; i < 7 && !found; i++) { await p.click(`[data-day="${i}"]`); await p.waitForTimeout(80); found = (await p.$$('.mgrp .mshift .dpill')).length > 0; }
    assert.ok(found, 'geen dienst met dienstlabel in de team-dag');
    assert.ok((await p.$$('.mgrp-h')).length >= 1, 'geen afdelingskop');
    await p.click('.segtabs [data-gotab=mijn]'); await p.waitForSelector('.segtabs [data-gotab=mijn].on');
    await ctx.close();
  });
  await test('nieuwe indeling: Rooster met tabjes Mijn, Team, Open en Beschikbaar; menubalk; Volgende dienst; plusknop (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    // vandaag geen dienst, morgen wel: dan staat de kaart Volgende dienst bovenaan en de klok onder Klokken
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Sanne')); const t = new Date().toLocaleDateString('sv-SE'), m = new Date(Date.now() + 864e5).toLocaleDateString('sv-SE');
      db.shifts = db.shifts.filter(s => !(s.employee_id === e.id && (s.date === t || s.date === m))); db.entries = db.entries.filter(x => !(x.employee_id === e.id && !x.clock_out));
      db.shifts.push({ id: 'nx1', employee_id: e.id, date: m, start_time: '17:00', end_time: '23:00', break_minutes: 0, position: e.position, note: '', published: true });
      db.requests.push({ id: 'rq-new', employee_id: e.id, type: 'vrij', start_date: new Date(Date.now() + 20 * 864e5).toLocaleDateString('sv-SE'), end_date: new Date(Date.now() + 20 * 864e5).toLocaleDateString('sv-SE'), status: 'pending', note: '', created_at: new Date().toISOString() });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // menubalk onderin
    const bar = await p.$$eval('.tabs .tab', l => l.filter(b => b.offsetParent).map(b => b.querySelector('.ts').textContent));
    assert.deepStrictEqual(bar, ['Rooster', 'Klokken', 'Lijsten', 'Kaarten', 'Meer'], 'menubalk: ' + bar.join(' · '));
    // tabjes bovenin
    const tabs = await p.$$eval('.segtabs [data-gotab]', l => l.map(b => b.firstChild.textContent));
    assert.deepStrictEqual(tabs, ['Mijn', 'Team', 'Open', 'Beschikbaar'], 'tabjes: ' + tabs.join(' · '));
    // Mijn: kaart Volgende dienst, geen klok
    await p.waitForSelector('.nextcard'); assert.ok(/Volgende dienst/.test(await p.textContent('.nextcard')) && /17:00\s–\s23:00/.test(await p.textContent('.nextcard')), 'kaart volgende dienst klopt niet');
    // Mijn is alleen het rooster: geen begroeting, tegels of klok; wel van week wisselen, maand en agenda
    assert.ok(!(await p.$('#view .greet, #view .hstats, #view .homemore, #view .avhome, #view [data-sick]')), 'Mijn is nog te druk');
    assert.ok(await p.$('#view [data-hnav="1"]') && await p.$('#view [data-hmode=maand]') && await p.$('#view [data-ics]'), 'weekwissel, maand of agenda ontbreekt');
    await p.click('#view [data-hnav="1"]'); await p.waitForSelector('.hr-nav .label:has-text("Volgende week")');
    await p.click('#view [data-hnav="0"]'); await p.waitForSelector('.hr-nav .label:has-text("Deze week")');
    assert.ok(!(await p.$('#view [data-clock]')), 'klok staat nog op Mijn op een vrije dag');
    await p.click('.nextcard'); await p.waitForSelector('dialog[open] [data-sdics]'); assert.ok(await p.$('dialog[open] [data-sdswap]'), 'tik op de kaart: geen ruilknop'); await p.click('dialog[open] [data-close]');
    // Klokken: de klok en een doorklik naar Mijn uren
    await p.click('[data-tab=klokken]'); await p.waitForSelector('#view [data-clock=in]'); assert.ok(await p.$('.tab[data-tab=klokken].active'), 'Klokken niet actief in de menubalk');
    assert.ok(await p.$('#view [data-golists]'), 'lijsten van vandaag staan niet bij Klokken');
    // Meer: verlof, mijn uren en ziek melden
    await p.click('[data-more]'); await p.waitForSelector('#view [data-msick]');
    assert.ok(await p.$('#view [data-mgo=aanvragen]') && await p.$('#view [data-mgo=mijnuren]') && await p.$('#view [data-mphones]') && await p.$('#view [data-mrules]'), 'Meer mist verlof, uren, telefoonlijst of afspraken');
    assert.strictEqual((await p.$$('#view .mtiles .mtile')).length, 4, 'Meer: geen vier tegels bij Snel naar');
    assert.ok(await p.$('.tab[data-tab=mijn] [data-count]'), 'teller ontbreekt op Rooster in de menubalk');
    await p.click('#view [data-mgo=nieuws]'); await p.waitForSelector('#view h1:has-text("Nieuws")'); assert.ok(await p.$('#view .board, #view .card.empty'), 'Nieuws is leeg');
    await p.click('#view [data-nwback]'); await p.waitForSelector('#view .mtiles');
    await p.click('[data-tab=klokken]'); await p.waitForSelector('#view [data-gohours]');
    await p.click('#view [data-gohours]'); await p.waitForSelector('#view h1:has-text("Mijn uren")');
    // Open: teller, eigen verzoeken (ook verlof) en de plusknop
    await p.click('[data-tab=mijn]'); await p.click('.segtabs [data-gotab=diensten]'); await p.waitForSelector('.segtabs [data-gotab=diensten].on');
    assert.ok(await p.$('.tab[data-tab=mijn].active'), 'Rooster niet actief op het tabje Open');
    assert.ok(await p.$('[data-myreq=rq-new]'), 'verlofaanvraag staat niet bij Mijn verzoeken');
    await p.click('[data-fab]'); await p.waitForSelector('dialog[open] [data-fabswap]'); await p.click('dialog[open] [data-fabvrij]');
    await p.waitForSelector('#view h1:has-text("Verlof")'); await p.waitForSelector('dialog[open]'); assert.ok(/Vakantie/.test(await p.textContent('dialog[open]')), 'plusknop opent het aanvraagvenster niet');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // Beschikbaar: tabjes en de uiterste datum
    await p.click('[data-tab=mijn]'); await p.click('.segtabs [data-gotab=beschikbaar]'); await p.waitForSelector('.segtabs [data-gotab=beschikbaar].on');
    await p.click('[data-w="1"]'); await p.waitForSelector('.avdl'); assert.ok(/Doorgeven uiterlijk/.test(await p.textContent('.avdl')), 'uiterste datum ontbreekt');
    // een link naar #diensten (melding of mail) komt nog steeds op het goede scherm
    await p.goto(p.url().replace(/#.*$/, '') + '#diensten'); await p.reload(); await p.waitForSelector('.segtabs [data-gotab=diensten].on');
    // Engels
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.goto(p.url().replace(/#.*$/, '') + '#personeel'); await p.reload(); await p.waitForSelector('.nextcard'); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    assert.ok(/Next shift/.test(await p.textContent('.nextcard')), 'Volgende dienst niet vertaald');
    const tabsEn = await p.$$eval('.segtabs [data-gotab]', l => l.map(b => b.firstChild.textContent));
    assert.deepStrictEqual(tabsEn, ['Mine', 'Team', 'Open', 'Availability'], 'tabjes Engels: ' + tabsEn.join(' · '));
    await p.click('.segtabs [data-gotab=diensten]'); await p.waitForSelector('[data-fab]'); await p.waitForTimeout(300);
    assert.ok(/My requests/.test(await p.textContent('#view')), 'Mijn verzoeken niet vertaald');
    await p.click('[data-fab]'); await p.waitForSelector('dialog[open] [data-fabswap]'); await p.waitForTimeout(200);
    assert.ok(/Ask for time off/.test(await p.textContent('dialog[open]')) && /Offer a shift/.test(await p.textContent('dialog[open]')), 'plusmenu niet vertaald');
    await ctx.close();
  });
  await test('telefoon: menubalk verdwijnt tijdens typen en staat daarna weer helemaal onderaan', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await tab(p, 'beschikbaar'); await p.waitForSelector('#avform');
    const bar = () => p.evaluate(() => { const t = document.querySelector('.tabs'); const r = t.getBoundingClientRect(); return { shown: getComputedStyle(t).display !== 'none', bottom: Math.round(r.bottom), vh: innerHeight }; });
    // zonder toetsenbord (computer, tablet met toetsenbord) blijft de balk gewoon staan
    await p.click('[data-addnote="0"]'); await p.waitForTimeout(200);
    assert.strictEqual((await bar()).shown, true, 'balk weg terwijl er geen schermtoetsenbord is');
    // het vak met focus verdwijnt (ander scherm): balk blijft/komt terug
    await p.evaluate(() => { document.documentElement.classList.add('typing'); document.activeElement.remove(); }); await p.waitForTimeout(1300);
    await p.evaluate(() => scrollTo(0, 400)); await p.waitForTimeout(150);
    const b = await bar(); assert.ok(b.shown, 'balk niet terug na typen'); assert.ok(Math.abs(b.bottom - b.vh) <= 1, `balk niet onderaan: ${b.bottom} vs ${b.vh}`);
    await ctx.close();
  });
  await test('werktijd doorgeven: medewerker geeft tijd door, directie neemt over (met overuren)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('sv-SE'); };
      const at = (ds, t) => new Date(ds + 'T' + t).toISOString();
      db.shifts = db.shifts.filter(s => !(s.employee_id === sanne.id && [d(1), d(2)].includes(s.date)));
      db.entries = db.entries.filter(e => !(e.employee_id === sanne.id && new Date(e.clock_in) > new Date(Date.now() - 3 * 864e5) && new Date(e.clock_in) < new Date(at(d(0), '00:00'))));
      db.shifts.push({ id: 'cs1', employee_id: sanne.id, date: d(1), start_time: '16:00', end_time: '20:00', break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.shifts.push({ id: 'cs2', employee_id: sanne.id, date: d(2), start_time: '12:00', end_time: '16:00', break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.entries.push({ id: 'ce1', employee_id: sanne.id, clock_in: at(d(1), '16:00'), clock_out: at(d(1), '20:00'), break_minutes: 0, break_started_at: null, flags: ['auto_uit'], reason: null, status: 'pending', manager_note: null, edited: false });
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.click('[data-tab=klokken]'); await p.waitForSelector('[data-gohours]'); await p.click('[data-gohours]'); await p.waitForSelector('[data-corr="ce1"]');
    assert.ok(await p.$('[data-corrshift="cs2"]'), 'vergeten dienst staat niet bij "Niet geklokt"');
    await p.click('[data-corr="ce1"]'); await p.fill('dialog[open] [name=end]', '21:30');
    await p.click('dialog[open] button[value=save]'); assert.ok(await p.$('dialog[open]'), 'doorgeven zonder reden is gelukt');
    await p.fill('dialog[open] [name=reason]', 'Doorgewerkt'); await p.click('dialog[open] button[value=save]');
    await p.waitForSelector('.corrnote.wait');
    let { db } = await demoDb(p); let e = db.entries.find(x => x.id === 'ce1');
    assert.equal(e.corr_status, 'requested'); assert.equal(new Date(e.clock_out).toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }), '20:00', 'tijd telt al mee vóór goedkeuring');
    await p.click('[data-corrshift="cs2"]'); await p.fill('dialog[open] [name=reason]', 'Telefoon leeg'); await p.click('dialog[open] button[value=save]');
    await p.waitForSelector('[data-corrshift="cs2"]', { state: 'detached' });
    ({ db } = await demoDb(p)); assert.ok(db.entries.some(x => (x.flags || []).includes('zelf_ingevoerd') && x.status === 'pending'), 'vergeten dienst niet als registratie doorgegeven');
    await p.evaluate(() => sessionStorage.clear()); await p.setViewportSize({ width: 1280, height: 900 }); await p.goto(URL + '#directie'); await p.reload(); await p.waitForSelector('[data-demo]');
    await login(p, 'Mark'); await tab(p, 'klokken'); await p.waitForSelector('[data-corrok="ce1"]');
    assert.ok(!(await p.$('.entry:has([data-corrok="ce1"]) [data-eok]')), 'goedkeuren kan al vóór besluit over doorgegeven tijd');
    await p.click('[data-corrok="ce1"]'); await p.waitForSelector('.entry:has(.otbox) [data-eok]');
    ({ db } = await demoDb(p)); e = db.entries.find(x => x.id === 'ce1');
    assert.equal(new Date(e.clock_out).toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }), '21:30'); assert.equal(e.overtime_status, 'requested'); assert.equal(e.corr_status, 'approved');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('tijd doorgeven na goedkeuring: uren wachten weer op goedkeuring; niet overgenomen = weer goedgekeurd (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('sv-SE'); };
      const at = (ds, t) => new Date(ds + 'T' + t).toISOString();
      db.shifts = db.shifts.filter(s => !(s.employee_id === sanne.id && [d(1), d(2)].includes(s.date)));
      db.entries = db.entries.filter(e => !(e.employee_id === sanne.id && new Date(e.clock_in) > new Date(Date.now() - 3 * 864e5) && new Date(e.clock_in) < new Date(at(d(0), '00:00'))));
      db.shifts.push({ id: 'gs1', employee_id: sanne.id, date: d(1), start_time: '11:00', end_time: '17:00', break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.entries.push({ id: 'ge1', employee_id: sanne.id, clock_in: at(d(1), '14:15'), clock_out: at(d(1), '17:00'), break_minutes: 0, break_started_at: null, flags: [], reason: 'Vergeten', status: 'approved', manager_note: null, edited: false });
      db.entries.push({ id: 'ge2', employee_id: sanne.id, clock_in: at(d(2), '12:00'), clock_out: at(d(2), '16:00'), break_minutes: 0, break_started_at: null, flags: [], reason: null, status: 'rejected', manager_note: null, edited: false });
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.click('[data-tab=klokken]'); await p.waitForSelector('[data-gohours]'); await p.click('[data-gohours]'); await p.waitForSelector('[data-corr="ge1"]');
    assert.ok(!(await p.$('[data-corr="ge2"]')), 'afgekeurde uren hebben de knop Tijd klopt niet');
    await p.click('[data-corr="ge1"]'); await p.fill('dialog[open] [name=start]', '11:00'); await p.fill('dialog[open] [name=reason]', 'Vergeten in te klokken'); await p.click('dialog[open] button[value=save]');
    await p.waitForSelector('.corrnote.wait');
    let { db } = await demoDb(p); let e = db.entries.find(x => x.id === 'ge1');
    assert.ok(e.status === 'pending' && e.corr_status === 'requested' && e.corr_reopened, 'uren wachten niet opnieuw op goedkeuring');
    assert.ok(!(await p.$('[data-corr="ge1"]')), 'tweede keer doorgeven kan terwijl de eerste nog openstaat');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.click('[data-tab=klokken]'); await p.waitForSelector('[data-gohours]'); await p.click('[data-gohours]'); await p.waitForSelector('.corrnote.wait'); await p.waitForTimeout(300);
    const en = await p.$eval('#view', x => x.innerText); assert.ok(!/Doorgegeven|wacht op|Goedgekeurd|Afgekeurd/.test(en), 'Mijn uren niet vertaald: ' + en.replace(/\s+/g, ' ').slice(0, 300));
    await p.evaluate(() => { localStorage.setItem('lilou-lang', 'nl'); sessionStorage.clear(); });
    // directie neemt de tijd niet over: de uren zijn weer goedgekeurd, met de oude begintijd
    await p.setViewportSize({ width: 1280, height: 900 }); await p.goto(URL + '#directie'); await p.reload(); await p.waitForSelector('[data-demo]');
    await login(p, 'Mark'); await tab(p, 'klokken'); await p.waitForSelector('[data-corrno="ge1"]');
    await p.click('[data-corrno="ge1"]'); await p.fill('dialog[open] [name=note]', 'Je begon om kwart over twee'); await p.click('dialog[open] button[value=save]'); await p.waitForSelector('.toast:has-text("Niet overgenomen")');
    ({ db } = await demoDb(p)); e = db.entries.find(x => x.id === 'ge1');
    assert.ok(e.status === 'approved' && e.corr_status === 'rejected' && !e.corr_reopened, 'uren zijn niet weer goedgekeurd');
    assert.equal(new Date(e.clock_in).toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }), '14:15', 'begintijd is toch gewijzigd');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('pauze: korte dienst zonder pauze, directie kan geen pauze vastleggen', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('sv-SE'); };
      const at = (ds, t) => new Date(ds + 'T' + t).toISOString();
      db.shifts = db.shifts.filter(s => !(s.employee_id === sanne.id && [d(1), d(2), d(3)].includes(s.date)));
      db.entries = db.entries.filter(e => !(e.employee_id === sanne.id && new Date(e.clock_in) > new Date(Date.now() - 4 * 864e5) && new Date(e.clock_in) < new Date(at(d(0), '00:00'))));
      db.shifts.push({ id: 'ps3', employee_id: sanne.id, date: d(3), start_time: '11:00', end_time: '22:00', break_minutes: 0, position: 'Bediening', note: '', published: true });
      db.shifts.push({ id: 'ps1', employee_id: sanne.id, date: d(1), start_time: '16:00', end_time: '20:00', break_minutes: 30, position: 'Bediening', note: '', published: true });
      db.shifts.push({ id: 'ps2', employee_id: sanne.id, date: d(2), start_time: '12:00', end_time: '19:00', break_minutes: 30, position: 'Bediening', note: '', published: true });
      const ent = (id, ds, a, b) => ({ id, employee_id: sanne.id, clock_in: at(ds, a), clock_out: at(ds, b), break_minutes: 0, break_started_at: null, flags: [], reason: null, status: 'pending', manager_note: null, edited: false });
      db.entries.push(ent('pe1', d(1), '16:00', '20:00'), ent('pe2', d(2), '12:00', '19:00'), ent('pe3', d(3), '11:00', '22:00'));
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.click('[data-tab=klokken]'); await p.waitForSelector('[data-gohours]'); await p.click('[data-gohours]'); await p.waitForSelector('[data-corr="pe1"]');
    const row = id => p.$eval(`.mhrow:has([data-corr="${id}"])`, el => el.textContent.replace(/\s+/g, ' '));
    const r1 = await row('pe1'), r2 = await row('pe2');
    assert.ok(/4 u/.test(r1) && !/pauze/.test(r1), 'korte dienst (4 uur): geplande pauze wordt toch afgetrokken: ' + r1);
    assert.ok(/30 min pauze \(standaard\)/.test(r2) && /6 u 30 min/.test(r2), 'dienst van 7 uur: standaardpauze van 30 min telt niet: ' + r2);
    const r3 = await row('pe3'); assert.ok(/45 min pauze \(standaard\)/.test(r3) && /10 u 15 min/.test(r3), 'dienst van 11 uur: geen 45 min pauze: ' + r3);
    await p.click('[data-corr="pe2"]'); assert.equal(await p.inputValue('dialog[open] [name=brk]'), '30', 'doorgeven toont niet de pauze die nu meetelt');
    await p.click('dialog[open] [data-close]');
    await p.evaluate(() => sessionStorage.clear()); await p.goto(URL + '#directie'); await p.reload(); await p.waitForSelector('[data-demo]');
    await login(p, 'Mark'); await tab(p, 'klokken'); await p.waitForSelector('[data-eedit="pe2"]');
    await p.click('[data-eedit="pe2"]'); assert.equal(await p.inputValue('dialog[open] [name=break_minutes]'), '', 'pauze niet vastgelegd: veld moet leeg zijn (automatisch)');
    assert.ok(/automatisch \(30 min\)/.test(await p.getAttribute('dialog[open] [name=break_minutes]', 'placeholder')), 'automatische pauze niet zichtbaar');
    await p.fill('dialog[open] [name=break_minutes]', '0'); await p.click('dialog[open] button[value=save]'); await p.waitForSelector('dialog[open]', { state: 'detached' });
    const { db } = await demoDb(p); const e = db.entries.find(x => x.id === 'pe2');
    assert.equal(e.break_minutes, 0); assert.equal(e.break_set, true, 'geen pauze is niet vastgelegd');
    await p.click('[data-eedit="pe2"]'); assert.equal(await p.inputValue('dialog[open] [name=break_minutes]'), '0', 'na opslaan komt de geplande pauze terug');
    await p.click('dialog[open] [data-close]');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('directie past alleen de notitie aan: doorgegeven tijd blijft open, pauze blijft automatisch', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const x = new Date(); x.setDate(x.getDate() - 1); const ds = x.toLocaleDateString('sv-SE');
      const at = t => new Date(ds + 'T' + t).toISOString();
      db.entries.push({ id: 'nn1', employee_id: sanne.id, clock_in: at('12:00'), clock_out: at('19:00'), break_minutes: 0, break_started_at: null, flags: [], reason: null, status: 'pending', manager_note: null, edited: false,
        corr_status: 'requested', corr_in: at('12:00'), corr_out: at('20:00'), corr_break: 0, corr_reason: 'later klaar' });
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Mark');
    await tab(p, 'klokken'); await p.waitForSelector('[data-eedit="nn1"]');
    assert.ok(await p.$('.corrbox:has-text("geen pauze")'), 'doorgegeven pauze 0 niet zichtbaar');
    await p.click('[data-eedit="nn1"]'); await p.fill('dialog[open] [name=manager_note]', 'gebeld'); await p.click('dialog[open] button[value=save]');
    await p.waitForSelector('dialog[open]', { state: 'detached' });
    const { db } = await demoDb(p); const e = db.entries.find(x => x.id === 'nn1');
    assert.equal(e.corr_status, 'requested', 'notitie aanpassen sloot de doorgegeven tijd');
    assert.ok(!e.break_set, 'notitie aanpassen legde de pauze vast');
    assert.equal(e.manager_note, 'gebeld');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('doorgegeven pauze + overuren: duidelijke volgorde en tot hoe laat het telt', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const x = new Date(); x.setDate(x.getDate() - 2); const ds = x.toLocaleDateString('sv-SE');
      const at = t => new Date(ds + 'T' + t).toISOString();
      db.shifts = db.shifts.filter(s => !(s.employee_id === sanne.id && s.date === ds));
      db.entries = db.entries.filter(e => !(e.employee_id === sanne.id && new Date(e.clock_in).toLocaleDateString('sv-SE') === ds));   // geen andere kloktijd die overlapt
      db.shifts.push({ ...db.shifts[0], id: 'am1', employee_id: sanne.id, date: ds, start_time: '16:30', end_time: '21:30', published: true, note: null });
      db.entries.push({ id: 'am1e', employee_id: sanne.id, clock_in: at('16:31'), clock_out: at('22:04'), break_minutes: 0, break_started_at: null, flags: [], reason: null, status: 'pending', manager_note: null, edited: false,
        overtime_status: 'requested', overtime_reason: 'langer gebleven', corr_status: 'requested', corr_in: at('16:31'), corr_out: at('22:04'), corr_break: 30, corr_reason: '30 min pauze gehad' });
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Mark');
    const toWeek = async sel => { await p.waitForSelector('[data-act=prev]'); await p.waitForTimeout(400); if (!await p.$(sel)) await p.click('[data-act=prev]'); await p.waitForSelector(sel); };   // maandag: de dienst viel vorige week
    await tab(p, 'klokken'); await toWeek('[data-corrok="am1e"]');
    const box = await p.locator('.corrbox:has([data-corrok="am1e"]) strong').innerText();
    assert.ok(/geeft 30\s*min pauze door \(nu 0\s*min\)\. De tijden blijven 16:31 – 22:04/.test(box), box);
    assert.ok(await p.$('article:has([data-corrok="am1e"]) .corrfirst'), 'geen uitleg dat je eerst moet kiezen');
    await p.click('[data-corrok="am1e"]'); await p.waitForSelector('[data-eok="am1e|approved"]');
    assert.match(await p.locator('[data-eok="am1e|approved"]').innerText(), /\(tot 22:00\)/);
    assert.match(await p.locator('[data-eok="am1e|rejected"]').innerText(), /\(tot 21:30\)/);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await tab(p, 'klokken'); await toWeek('[data-eok="am1e|approved"]');
    assert.match(await p.locator('[data-eok="am1e|approved"]').innerText(), /Approve with overtime \(until 22:00\)/);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('vaste medewerker: geen beschikbaarheid doorgeven, oude "niet beschikbaar" telt niet in de planning', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Mehmet');
    assert.ok(!(await p.$('[data-tab=beschikbaar]')), 'tab Beschikbaar zichtbaar voor vaste medewerker');
    await p.evaluate(() => { location.hash = '#beschikbaar'; }); await p.evaluate(() => window.__rooster && 0);
    await p.click('[data-more]').catch(() => {}); assert.ok(!(await p.$('main#view [data-mgo=beschikbaar]')), 'Beschikbaar staat in Meer');
    const m = watch(await ctx.newPage()); await m.setViewportSize({ width: 1280, height: 900 });
    await m.goto(URL + '#directie'); await m.waitForSelector('[data-demo]'); await login(m, 'Mark');
    await setDemoDb(m, `const e = db.employees.find(x => x.name.startsWith('Mehmet')); const mon = new Date(); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7) + 7);
      db.availability.push({ employee_id: e.id, date: mon.toLocaleDateString('sv-SE'), kind: 'niet', note: null });`);
    await m.reload(); await m.waitForSelector('#view > *', { state: 'attached' }); await m.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(m, 'planning'); await m.click('[data-act=next], [data-w="1"]').catch(() => {}); await m.waitForTimeout(800);
    assert.ok(!/Mehmet[^·]*· niet beschikbaar/.test(await m.textContent('#view')), 'niet beschikbaar van vaste medewerker telt mee');
    assert.equal(await m.locator('.mleaves .leave.niet:has-text("Mehmet")').count(), 0, 'niet beschikbaar van vaste medewerker staat bij Niet inzetbaar');
    await ctx.close(); pages.splice(pages.indexOf(p), 1); pages.splice(pages.indexOf(m), 1);
  });
  await test('taal wisselen: je blijft op dezelfde pagina', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'klokken'); await p.waitForSelector('h1:has-text("Klokken")');
    await p.locator('[data-langflag]:visible').first().click(); await p.waitForLoadState('load'); await p.waitForSelector('#view h1');
    assert.match(await p.textContent('#view h1'), /Clock/i, 'na het wisselen niet meer op Klokken');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('bezetting per dagdeel: lunch en avond apart geteld', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('[data-staffform]', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    for (let wd = 0; wd < 7; wd++) { await p.fill(`[data-staff="${wd}"][data-pos="Bediening"]`, '1'); await p.fill(`[data-lstaff="${wd}"][data-pos="Bediening"]`, '2'); }
    await p.click('[data-staffform] button.primary'); await p.waitForSelector('.toast:has-text("Bezetting opgeslagen")');
    let { db } = await demoDb(p);
    assert.equal(db.settings.staffing.lunch['2'].Bediening, 2); assert.equal(db.settings.staffing.at.lunch, '12:30');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const wk = [...Array(7)].map((_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x.toLocaleDateString('sv-SE'); });
      db.shifts = db.shifts.filter(s => !wk.includes(s.date));
      db.shifts.push({ id: 'dl1', employee_id: sanne.id, date: wk[2], start_time: '11:00', end_time: '15:00', break_minutes: 0, position: 'Bediening', note: '', published: true },
        { id: 'dl2', employee_id: sanne.id, date: wk[2], start_time: '17:00', end_time: '22:00', break_minutes: 0, position: 'Bediening', note: '', published: true });
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Mark');
    await tab(p, 'planning'); await p.waitForSelector('.covp');
    assert.ok(await p.$('.covp.short:has-text("Bediening lunch 1/2")'), 'lunch 1/2 niet zichtbaar');
    assert.ok(await p.$('.covp.ok:has-text("Bediening avond 1/1")'), 'avond 1/1 niet zichtbaar');
    assert.ok(await p.$('.afdcnt:has-text("L 1/2 · A 1/1")'), 'telling per dagdeel in de afdelingsrij ontbreekt');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      db.shifts.find(s => s.id === 'dl2').break_minutes = 30; localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Mark');
    await tab(p, 'uren'); await p.waitForSelector('#view h1'); await p.click('[data-src=gepland]'); await p.waitForTimeout(400);
    const sanneRow = await p.evaluate(() => [...document.querySelectorAll('tr, li')].map(r => r.textContent.replace(/\s+/g, ' ')).find(t => t.includes('Sanne')) || '');
    assert.ok(/9 u/.test(sanneRow), 'geplande uren rekenen niet met de pauzeregel (4 u + 5 u = 9 u): ' + sanneRow);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('nieuwe afspraken: pop-up met wat er veranderd is en direct akkoord', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const td = new Date().toLocaleDateString('sv-SE'); db.shifts = db.shifts.filter(x => !(x.employee_id === sanne.id && x.date === td)); db.settings.rules_version = 2; db.rulesAcks = [{ employee_id: sanne.id, version: 1, at: new Date().toISOString() }];
      localStorage.setItem(k, JSON.stringify(db)); Object.keys(localStorage).filter(x => x.startsWith('rulesNag:')).forEach(x => localStorage.removeItem(x)); });
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Sanne');
    await p.waitForSelector('dialog[open] .rulesnews li:has-text("Pauze klok je niet")');
    assert.ok(!(await p.$('[data-clock="pauze_start"]')), 'Pauze-knop staat er nog');
    await p.click('dialog[open] [data-rulesok]'); await p.waitForSelector('.toast:has-text("akkoord")');
    const { db } = await demoDb(p); const sanne = db.employees.find(e => e.name.startsWith('Sanne'));
    assert.ok(db.rulesAcks.some(r => r.employee_id === sanne.id && r.version === 2), 'akkoord op versie 2 niet opgeslagen');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('invullen uit beschikbaarheid: open dienst krijgt iemand die kan, blijft concept', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    // rekenregels direct
    const r = await p.evaluate(() => { const { fillPlan } = window.__rooster; const d = new Date(); d.setDate(d.getDate() + 3); const ds = d.toLocaleDateString('sv-SE');
      const E = [{ id: 'a', name: 'Anna', position: 'Bediening', contract_hours: 20 }, { id: 'b', name: 'Bob', position: 'Bediening', contract_hours: 20 }, { id: 'c', name: 'Cas', position: 'Keuken' }, { id: 'm', name: 'Mo', position: 'Bediening', role: 'manager' }];
      const open = [{ id: 'o1', date: ds, start_time: '17:00', end_time: '22:00', position: 'Bediening' }, { id: 'o2', date: ds, start_time: '17:00', end_time: '22:00', position: 'Bediening' }, { id: 'o3', date: ds, start_time: '11:00', end_time: '15:00', position: 'Bediening' }];
      const shifts = [{ id: 'x', employee_id: 'b', date: ds, start_time: '11:00', end_time: '15:00' }];
      const av = [{ employee_id: 'a', date: ds, kind: 'avond' }, { employee_id: 'b', date: ds, kind: 'hele_dag' }, { employee_id: 'c', date: ds, kind: 'hele_dag' }, { employee_id: 'm', date: ds, kind: 'hele_dag' }];
      return fillPlan(open, E, shifts, [], av).map(x => x.shift.id + ':' + x.emp.id); });
    assert.deepStrictEqual(r, ['o1:a'], 'verkeerd voorstel: ' + r.join(','));
    // contract afgelopen telt niet mee; een dienst van vandaag die al begonnen is ook niet
    const r2 = await p.evaluate(() => { const { fillPlan } = window.__rooster; const d = new Date(); d.setDate(d.getDate() + 3); const ds = d.toLocaleDateString('sv-SE'), today = new Date().toLocaleDateString('sv-SE');
      const E = [{ id: 'a', name: 'Anna', position: 'Bediening', contract_end: today }, { id: 'b', name: 'Bob', position: 'Bediening' }];
      const open = [{ id: 'o1', date: ds, start_time: '17:00', end_time: '22:00', position: 'Bediening' }, { id: 'o0', date: today, start_time: '00:00', end_time: '23:30', position: 'Bediening' }];
      const av = [{ employee_id: 'a', date: ds, kind: 'hele_dag' }, { employee_id: 'b', date: ds, kind: 'hele_dag' }, { employee_id: 'a', date: today, kind: 'hele_dag' }, { employee_id: 'b', date: today, kind: 'hele_dag' }];
      return fillPlan(open, E, [], [], av).map(x => x.shift.id + ':' + x.emp.id); });
    assert.deepStrictEqual(r2, ['o1:b'], 'contract/begonnen niet goed: ' + r2.join(','));
    // in de app
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k));
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); const m = new Date(); m.setDate(m.getDate() - ((m.getDay() + 6) % 7) + 9); const ds = m.toLocaleDateString('sv-SE');
      db.shifts = db.shifts.filter(s => s.date !== ds); db.availability = db.availability.filter(a => a.date !== ds);
      db.shifts.push({ id: 'af1', employee_id: null, date: ds, start_time: '17:00', end_time: '22:00', break_minutes: 0, position: sanne.position, note: 'Pas 1', published: false });
      db.availability.push({ id: 'av1', employee_id: sanne.id, date: ds, kind: 'hele_dag' });
      localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('[data-demo], #view > *', { state: 'attached' }); if (await p.$('[data-demo]')) await login(p, 'Mark');
    await tab(p, 'planning'); await p.click('[data-act=next]'); await p.waitForTimeout(500);
    await p.click('[data-autofill]');
    await p.waitForSelector('dialog[open] .fillplan li:has-text("Sanne")');
    await p.click('dialog[open] button[value=save]'); await p.waitForSelector('.toast:has-text("ingevuld")');
    const { db } = await demoDb(p); const sh = db.shifts.find(x => x.id === 'af1'), sanne = db.employees.find(e => e.name.startsWith('Sanne'));
    assert.equal(sh.employee_id, sanne.id, 'open dienst niet ingevuld'); assert.equal(sh.published, false, 'dienst werd gepubliceerd');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('Engels: open diensten, aanmelden en datums vertaald', async () => {
    const ctx = await browser.newContext({ ...require('playwright').devices['iPhone 13'], locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#diensten'); await login(p, 'Sanne');
    await setDemoDb(p, `const s = db.employees.find(e => e.name.startsWith('Sanne')); const d = new Date(Date.now() + 8 * 864e5).toLocaleDateString('sv-SE');
      db.shifts.push({ id: 'eo1', employee_id: null, date: d, start_time: '17:30', end_time: '22:00', break_minutes: 0, position: s.position, note: '', published: true });`);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en'));
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.waitForTimeout(800);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    if (!/#diensten/.test(p.url())) { await p.goto(p.url().replace(/#.*$/, '') + '#diensten'); await p.waitForTimeout(800); }
    const txt = await p.evaluate(() => document.body.innerText);
    assert.ok(/Open shifts/.test(txt), 'kop open diensten niet vertaald');
    assert.ok(!/Open diensten|Aanmelden|\b(ma|di|wo|do|vr|za|zo) \d{1,2} (jan|feb|mrt|apr|mei|jun|jul|aug|sep|okt|nov|dec)\b/.test(txt), 'nog Nederlands: ' + (txt.match(/Open diensten|Aanmelden|\b(ma|di|wo|do|vr|za|zo) \d{1,2} \w+/) || [])[0]);
    assert.ok(!/Rooster ·/.test(txt), 'kop onder logo niet vertaald');
    await ctx.close();
  });
  await test('kaart als tekst met de pdf eronder (alleen als dat is aangezet)', async () => {
    const ctx = await browser.newContext({ ...require('playwright').devices['iPhone 13'], locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#kaarten'); await login(p, 'Sanne');
    await setDemoDb(p, `db.menuCards = db.menuCards || []; db.menuCards.push({ id: 'kaas', title: 'Kaasplateau', sort: 9, file_path: 'static:kaarten/Lilou-kaasplateau-team.pdf', file_name: 'Lilou-kaasplateau-team.pdf', file_type: 'application/pdf', show_pdf: true,
      items: [1, 2, 3].map(n => ({ group: 'Kaasplateau', section: 'De kazen', sub: '', name: n + ' Kaas ' + n, tag: '', lines: ['Zo vertel je hem: test ' + n], price: '', allergens: 'Melk' })) });`);
    await p.reload(); await p.waitForSelector('[data-kopen]'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('.kcard:has-text("Kaasplateau") [data-kopen]');
    await p.waitForSelector('dialog.menulist[open] .ml-item');
    assert.ok(/Zo vertel je hem: test 2/.test(await p.$eval('dialog.menulist .ml-body', e => e.innerText)), 'tekst van de kaart ontbreekt');
    await p.click('dialog.menulist [data-mlpdf]');
    await p.waitForSelector('dialog.viewer[open]:not(.menulist) canvas.viewer-page', { timeout: 15000 });
    // in het Engels: knop vertaald, kaarttekst zelf blijft zoals ingevoerd
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-kopen]'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('.kcard:has-text("Kaasplateau") [data-kopen]'); await p.waitForSelector('dialog.menulist[open] [data-mlpdf]'); await p.waitForTimeout(300);
    assert.strictEqual((await p.textContent('dialog.menulist [data-mlpdf]')).trim(), 'View the PDF');
    assert.ok(/Zo vertel je hem: test 2/.test(await p.$eval('dialog.menulist .ml-body', e => e.innerText)), 'kaarttekst is vertaald of verdwenen');
    await ctx.close();
  });
  await test('overzicht: wie ziek is gemeld staat als ziek bij het rooster van vandaag, niet als niet ingeklokt (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    // dienst die een uur geleden begon (rond middernacht slaat de test dit over)
    const h = new Date().getHours(); if (h < 2 || h > 21) { await ctx.close(); return; }
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Sanne')); const t = new Date().toLocaleDateString('sv-SE'); const pad = n => String(n).padStart(2, '0'); const hh = new Date().getHours();
      db.shifts = db.shifts.filter(s => !(s.employee_id === e.id && s.date === t)); db.entries = db.entries.filter(x => x.employee_id !== e.id || x.clock_out);
      db.shifts.push({ id: 'zk1', employee_id: e.id, date: t, start_time: pad(hh - 1) + ':00', end_time: pad(hh + 2) + ':00', break_minutes: 0, position: e.position, note: '', published: true });
      db.requests.push({ id: 'zk-r', employee_id: e.id, type: 'ziek', start_date: t, end_date: t, open_end: true, status: 'approved', note: '', created_at: new Date().toISOString() });`);
    await p.reload(); await p.waitForSelector('.dhome .rrow'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const row = await p.$eval('.dhome .rrow:has-text("Sanne")', el => el.textContent);
    assert.ok(/ziek/.test(row) && !/niet ingeklokt/.test(row), 'zieke staat als niet ingeklokt: ' + row);
    // alleen de regel bij Aandacht zelf tellen (een collega die nog niet is ingeklokt mag er wel staan)
    assert.ok(!(await p.$$eval('.dhome strong', l => l.some(x => /Nog niet ingeklokt:.*Sanne/.test(x.textContent)))), 'zieke staat bij Aandacht');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('.dhome .rrow'); await p.waitForTimeout(400);
    const rowEn = await p.$eval('.dhome .rrow:has-text("Sanne") .rstat', el => el.textContent.trim());
    assert.strictEqual(rowEn, 'sick', 'ziek niet vertaald: ' + rowEn);
    await ctx.close();
  });
  await test('training: tegels onder Meer, pdf opent in de app, quiz telt de score (ook in het Engels en voor de directie)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.click('#view [data-mgo=training]'); await p.waitForSelector('#view h1:has-text("Training")');
    assert.strictEqual((await p.$$('#view [data-trdoc]')).length, 6, 'geen zes documenten bij Training');
    assert.ok(/15 vragen/.test(await p.textContent('#view [data-trquiz]')), 'quiztegel klopt niet');
    assert.strictEqual(await p.getAttribute('#view [data-trchef]', 'href'), 'https://lilou-ede.nl/teamquiz', 'link naar de Lilou-quiz ontbreekt');
    // een document opent als pdf in de app
    await p.click('#view [data-trdoc=huiswijnen]'); await p.waitForSelector('dialog[open] .viewer-body canvas', { timeout: 20000 }); await p.click('dialog[open] [data-vclose]');
    // quiz: alles goed beantwoorden behalve de laatste vraag
    const A = [[0, 1, 2], [4, 5, 6], [2], [0], [1], [2], [2], [0], [2], [1], [1], [0], [0, 4], [2], [0]];
    await p.click('#view [data-trquiz]');
    for (let i = 0; i < A.length; i++) {
      await p.waitForSelector(`#view .qlabel:has-text("Vraag ${i + 1} van 15")`);
      if (A[i].length > 1) { assert.ok(await p.$('#view [data-qcheck][disabled]'), 'Controleer kan al zonder keuze'); for (const k of A[i]) await p.click(`#view [data-qopt="${k}"]`); await p.click('#view [data-qcheck]'); }
      else await p.click(`#view [data-qopt="${A[i][0]}"]`);
      await p.waitForSelector('#view .qres');
      const good = await p.$('#view .qres.ok');
      assert.ok(i === 14 ? !good : good, 'vraag ' + (i + 1) + ' verkeerd beoordeeld');
      if (i === 14) assert.ok(await p.$('#view [data-qopt="6"].ok') && await p.$('#view [data-qopt="0"].bad'), 'goede antwoord niet groen');
      await p.click('#view [data-qnext]');
    }
    await p.waitForSelector('#view .qscore'); assert.ok(/14\s*\/\s*15/.test(await p.textContent('#view .qscore')) && /je kent de huiswijnen/.test(await p.textContent('#view .qend')), 'score klopt niet');
    await p.click('#view [data-qstop]'); await p.waitForSelector('#view [data-trquiz]:has-text("Beste score: 14 van 15")');
    // Engels: vragen, antwoorden en knoppen
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('.segtabs'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.click('#view [data-mgo=training]'); await p.waitForSelector('#view [data-trquiz]'); await p.waitForTimeout(300);
    let en = await p.$eval('#view', e => e.innerText);
    assert.ok(/Start here/i.test(en) && !/Wedstrijd|Oefen je kennis|meedoen kan/.test(en) && /House wines quiz/.test(en) && /Best score: 14 of 15/.test(en) && /Complete wine guide/.test(en) && !/Begin hier|Wijnadvies|Alles bij|Beste score/i.test(en), 'Training niet vertaald: ' + en.replace(/\s+/g, ' ').slice(0, 300));
    await p.click('#view [data-trquiz]'); await p.waitForSelector('#view .qq'); await p.waitForTimeout(200);
    for (const k of [0, 1, 3]) await p.click(`#view [data-qopt="${k}"]`);
    await p.click('#view [data-qcheck]'); await p.waitForSelector('#view .qres.bad'); await p.waitForTimeout(200);
    en = await p.$eval('#view', e => e.innerText);
    assert.ok(/Question 1 of 15/i.test(en) && /Tap our three white house wines/.test(en) && /Not correct\. The right answer is green\./.test(en) && /Next/.test(en) && !/Vraag|Niet goed|Volgende|Stoppen/.test(en), 'quiz niet vertaald: ' + en.replace(/\s+/g, ' ').slice(0, 300));
    await ctx.close();
    // directie en shiftleader vinden Training ook onder Meer
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const m = watch(await c2.newPage());
    await fresh(m, '#personeel'); await login(m, 'Eva'); await m.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await m.click('[data-more]'); await m.click('#view [data-mgo=training]'); await m.waitForSelector('#view [data-trquiz]');
    await m.click('#view [data-trback]'); await m.waitForSelector('#view [data-mgo=training]');
    await c2.close();
  });
  await test('documenten: alleen de directie ziet de functieprofielen, met tabel en afvinkpunten (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mariska'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.click('#view [data-mgo=documenten]'); await p.waitForSelector('#view h1:has-text("Documenten")');
    assert.strictEqual((await p.$$('#view [data-doc]')).length, 3, 'geen drie documenten');
    assert.deepStrictEqual(await p.$$eval('#view .meer-h', l => l.map(x => x.textContent)), ['Functieprofielen', 'Overzichten', 'Takenlijsten'], 'groepen kloppen niet');
    await p.click('#view [data-doc=bedrijfsleider]'); await p.waitForSelector('#view .docbody');
    assert.strictEqual(await p.textContent('#view h1'), 'Bedrijfsleider');
    assert.strictEqual((await p.$$('#view .docbody h2')).length, 5, 'kopjes kloppen niet');
    assert.strictEqual((await p.$$('#view .docbody .doctab tbody tr')).length, 2, 'tabel klopt niet');
    assert.strictEqual((await p.$$('#view .docbody .doctodo li')).length, 2, 'afvinkpunten kloppen niet');
    assert.strictEqual(await p.getAttribute('#view .docbody a', 'href'), 'https://khn.nl/kennis/cao', 'link klopt niet');
    assert.ok(await p.$('#view .docbody p strong') && !/\*\*|\| ---|\[ \]/.test(await p.textContent('#view .docbody')), 'opmaaktekens blijven staan');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'document is breder dan het scherm');
    await p.click('#view [data-docback]'); await p.waitForSelector('#view [data-doc]');
    // Engels
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-more]'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.waitForSelector('#view [data-mgo=documenten]'); await p.waitForTimeout(300);
    assert.ok(/Documents/.test(await p.$eval('#view [data-mgo=documenten]', e => e.innerText)) && /Job profiles and task lists/.test(await p.$eval('#view [data-mgo=documenten]', e => e.innerText)), 'Meer-rij niet vertaald');
    await p.click('#view [data-mgo=documenten]'); await p.waitForSelector('#view [data-doc]'); await p.waitForTimeout(300);
    const en = await p.$eval('#view', e => e.innerText);
    assert.ok(/Documents/.test(en) && /Only visible to management/.test(en) && /Job profiles/i.test(en) && /Task lists/i.test(en) && /Overviews/i.test(en) && !/Documenten|Alleen zichtbaar|Functieprofielen|Takenlijsten|Overzichten/i.test(en), 'Documenten niet vertaald: ' + en.replace(/\s+/g, ' ').slice(0, 300));
    await p.click('#view [data-doc=bediening]'); await p.waitForSelector('#view .docbody'); await p.waitForTimeout(300);
    assert.ok(/All documents/.test(await p.textContent('#view [data-docback]')) && /Neemt bestellingen op/.test(await p.textContent('#view .docbody')), 'document in het Engels klopt niet');
    await ctx.close();
    // computer: tab in het menu bovenin
    const c3 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const d = watch(await c3.newPage());
    await fresh(d, '#directie'); await login(d, 'Mariska'); await d.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    await d.click('.tabs [data-tab=documenten]'); await d.waitForSelector('#view [data-doc]');
    await c3.close();
    // medewerker en shiftleader: geen tab, geen rij onder Meer, en het scherm blijft leeg
    for (const who of ['Sanne', 'Daan']) {
      const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const m = watch(await c2.newPage());
      await fresh(m, '#personeel');
      if (who === 'Daan') { await setDemoDb(m, `db.employees.find(x => x.name === 'Daan Jansen').role = 'planner';`); await m.reload(); await m.waitForSelector('[data-demo]'); }
      await login(m, who); await m.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
      assert.ok(!(await m.$('[data-tab=documenten]')), who + ' heeft een tab Documenten');
      await m.click('[data-more]'); await m.waitForSelector('#view h1'); assert.ok(!(await m.$('#view [data-mgo=documenten]')), who + ' ziet Documenten onder Meer');
      await m.evaluate(() => window.__rooster.go('documenten')); await m.waitForTimeout(400);
      assert.ok(!(await m.$('#view [data-doc]')) && !(await m.$('#view .docbody')), who + ' kan documenten openen');
      assert.strictEqual(await m.evaluate(() => window.__rooster.store.documents().then(l => l.length)), 0, who + ' krijgt documenten uit de opslag');
      await c2.close();
    }
  });
  await test('offertes en facturen: shiftleader maakt offerte en factuur, btw splitsen, nummer bij definitief; directie zet op betaald; medewerker ziet niets (ook in het Engels)', async () => {
    const LEAD = `db.employees.find(x => x.name === 'Daan Jansen').role = 'planner';`;
    const yes = async p => { await p.waitForSelector('dialog[open] button[value=save]'); await p.click('dialog[open] button[value=save]'); };
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await setDemoDb(p, LEAD); await p.reload(); await p.waitForSelector('[data-demo]'); await login(p, 'Daan'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    assert.ok(/Offertes & facturen/.test(await p.textContent('.tabs [data-tab=offertes]')), 'tabblad ontbreekt bij de shiftleader');
    await p.click('.tabs [data-tab=offertes]'); await p.waitForSelector('#view [data-offnew=q]');
    assert.ok(!(await p.$('#view [data-offtab=o]')) && !(await p.$('#view [data-offpresets]')), 'shiftleader ziet overzicht of beheer van vaste regels');
    await p.click('#view [data-offnew=q]'); await p.waitForSelector('#view [data-offform]');
    assert.strictEqual(await p.inputValue('#view [name=contact]'), 'Daan', 'contact Lilou is niet de ingelogde shiftleader');
    await p.click('#view [data-offact=save]'); await p.waitForSelector('.toast.error');
    assert.ok(/Vul in voor wie de offerte is/.test(await p.textContent('.toast.error')), 'geen melding zonder klant');
    await p.fill('#view [name=klant]', 'Voorbeeld B.V.'); await p.fill('#view [name=gasten]', '14');
    await p.click('#view [data-lpre] >> text=Menu Lilou 3 gangen'); await p.click('#view [data-lpre] >> text=Glas champagne Rothschild');
    assert.strictEqual(await p.$$eval('#view .off-line', l => l.length), 2, 'vaste regel vult de lege regel niet');
    assert.strictEqual(await p.inputValue('#view .off-line >> nth=0 >> [data-lk=q]'), '14', 'aantal gasten niet overgenomen');
    const tot = () => p.$eval('#view [data-tot]', e => e.innerText.replace(/\s+/g, ' '));
    assert.ok(/Totaal excl\. btw € 987,93 Btw 9% over € 744,95 € 67,05 Btw 21% over € 242,98 € 51,02 Totaal incl\. btw € 1\.106,00/.test(await tot()), 'totalen kloppen niet: ' + await tot());
    await p.click('#view [data-offact=save]'); await p.waitForSelector('#view h1:has-text("Offerte OFF-")');
    const nr = (await p.textContent('#view h1')).replace('Offerte ', '');
    assert.ok(new RegExp('^OFF-' + new Date().getFullYear() + '-001$').test(nr), 'offertenummer: ' + nr);
    await p.click('#view [data-offact="st:verstuurd"]'); await p.waitForSelector('#view .od-page');
    assert.ok(!(await p.$('#view [data-offform]')), 'verstuurde offerte is nog aan te passen');
    assert.strictEqual(await p.$$eval('#view .od-page', l => l.length), 1, 'offerte past niet op één pagina');
    assert.ok(/Offerte/.test(await p.textContent('#view .od-h1')) && /Voor akkoord/.test(await p.textContent('#view .od-ak')) && /€ 1\.106,00/.test(await p.textContent('#view .od-f')), 'document klopt niet');
    assert.strictEqual(await p.evaluate(() => getComputedStyle(document.querySelector('#view .od-h1')).fontFamily.includes('LilouVonca') && document.fonts.check('36pt LilouVonca') && document.fonts.check('10pt LilouDMS')), true, 'lettertypes niet geladen');
    // van offerte naar factuur; daarna is alles aanpasbaar
    await p.click('#view [data-offact=toinv]'); await yes(p); await p.waitForSelector('#view h1:has-text("Factuur (concept)")'); await p.waitForSelector('#view [data-offform]');
    assert.strictEqual(await p.inputValue('#view [name=klant]'), 'Voorbeeld B.V.');
    assert.strictEqual(await p.inputValue('#view [name=kenmerk]'), 'Offerte ' + nr);
    await p.click('#view .off-line >> nth=0 >> [data-lsplit]'); await p.waitForSelector('dialog[open] [name=p9]');
    await p.fill('dialog[open] [name=p9]', '48'); assert.strictEqual(await p.inputValue('dialog[open] [name=p21]'), '€ 10,00');
    await yes(p); await p.waitForFunction(() => document.querySelectorAll('#view .off-line').length === 3);
    assert.deepStrictEqual(await p.$$eval('#view .off-line [data-lk=n]', l => l.map(x => x.value)), ['Menu Lilou 3 gangen (eten)', 'Menu Lilou 3 gangen (dranken)', 'Glas champagne Rothschild']);
    assert.ok(/Btw 9% over € 616,51 € 55,49 Btw 21% over € 358,68 € 75,32 Totaal te voldoen € 1\.106,00/.test(await tot()), 'totalen na splitsen: ' + await tot());
    await p.click('#view [data-ladd]'); await p.fill('#view .off-line >> nth=3 >> [data-lk=n]', 'Extra gast'); await p.fill('#view .off-line >> nth=3 >> [data-lk=p]', '58');
    await p.click('#view [data-offact=final]'); await yes(p); await p.waitForSelector('#view h1:has-text("Factuur 1007")');
    assert.ok(!(await p.$('#view [data-offform]')) && !(await p.$('#view [data-offact=paid]')) && !(await p.$('#view [data-offact=del]')), 'definitieve factuur: aanpassen, betaald of verwijderen kan nog');
    assert.ok(/Factuurnummer\s*1007/.test(await p.$eval('#view .od-meta', e => e.innerText)) && /€ 1\.164,00/.test(await p.textContent('#view .od-f')) && /onder vermelding van factuurnummer 1007/.test(await p.textContent('#view .od-note')), 'factuurdocument klopt niet');
    const inv = await p.evaluate(() => window.__rooster.store.invoices().then(l => l.find(i => i.nr === 1007)));
    assert.ok(await p.evaluate(i => window.__rooster.store.saveInvoice({ ...i, klant: 'Ander' }).then(() => false, e => /niet meer wijzigen/.test(e.message)), inv), 'definitieve factuur is toch te wijzigen');
    assert.ok(await p.evaluate(i => window.__rooster.store.deleteInvoice(i.id).then(() => false, e => /niet verwijderen/.test(e.message)), inv), 'definitieve factuur is toch te verwijderen');
    assert.ok(await p.evaluate(i => window.__rooster.store.setInvoicePaid(i.id, true).then(() => false, e => /Alleen de directie/.test(e.message)), inv), 'shiftleader kan op betaald zetten');
    // losse factuur: volgend nummer; de offerte zelf is niet veranderd
    await p.click('#view [data-offback]'); await p.waitForSelector('#view [data-offnew=i]'); await p.click('#view [data-offnew=i]'); await p.waitForSelector('#view [data-offform]');
    await p.fill('#view [name=klant]', 'Gemeente Ede'); await p.click('#view [data-lhead]'); await p.fill('#view .off-line.head input', 'Tafel 11');
    await p.fill('#view .off-line >> nth=0 >> [data-lk=n]', 'Lunch'); await p.fill('#view .off-line >> nth=0 >> [data-lk=p]', '32,50'); await p.fill('#view .off-line >> nth=0 >> [data-lk=q]', '2');
    await p.click('#view [data-offact=final]'); await yes(p); await p.waitForSelector('#view h1:has-text("Factuur 1008")');
    const q = await p.evaluate(() => window.__rooster.store.quotes().then(l => l[0]));
    assert.ok(q.status === 'gefactureerd' && q.lines.length === 2 && q.lines[0].p === 58 && q.invoice_id === inv.id, 'offerte is veranderd door de factuur');
    // lange factuur loopt door op meer pagina's, met kolomkoppen en voetregel op elke pagina
    const long = await p.evaluate(async () => { window.__offNoPrint = true; const d = { klant: 'Lang', datum: '2026-12-18', vervaldatum: '2027-01-01', kenmerk: '', boekingsregel: '', kassabon: '', nr: 1, status: 'definitief', lines: Array.from({ length: 70 }, (_, i) => ({ q: 1, n: 'Regel ' + i, p: 10, b: 9 })) };
      await window.__rooster.offPrint('i', d); const pg = [...document.querySelectorAll('#offprint .od-page')];
      const r = { n: pg.length, th: pg.filter(x => x.querySelector('.od-it thead th')).length >= 2 && pg.every(x => !x.querySelector('.od-it tbody tr') || x.querySelector('.od-it thead th')), ft: pg.every(x => /KvK 94197644/.test(x.querySelector('.od-ft').textContent)), rows: document.querySelectorAll('#offprint .od-it tbody tr').length, fits: pg.every(x => x.querySelector('.od-body').getBoundingClientRect().bottom <= x.querySelector('.od-ft').getBoundingClientRect().top), pn: pg[1] && pg[1].querySelector('.od-pn').textContent };
      window.dispatchEvent(new Event('afterprint')); return r; });
    assert.ok(long.n >= 2 && long.th && long.ft && long.rows === 70 && long.fits && /pagina 2 van \d/.test(long.pn), 'lange factuur loopt niet goed door: ' + JSON.stringify(long));
    await ctx.close();
    // directie op de telefoon: betaald zetten, creditfactuur, overzicht; daarna in het Engels
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const d = watch(await c2.newPage());
    await fresh(d, '#directie'); await login(d, 'Mariska'); await d.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    const seed = async pg => pg.evaluate(async () => { const st = window.__rooster.store; const L = [{ q: 2, n: 'Lunch', p: 32.5, b: 9 }, { q: 2, n: 'Wijn', p: 8.5, b: 21 }];
      const a = await st.saveInvoice({ klant: 'Gemeente Ede', datum: '2026-11-01', vervaldatum: '2026-11-15', lines: L }); await st.finalizeInvoice(a.id);
      const b = await st.saveInvoice({ klant: 'BMV Makelaars', lines: L }); await st.finalizeInvoice(b.id); await st.saveQuote({ klant: 'Offerteklant', lines: L }); });
    await seed(d);
    await d.click('[data-more]'); await d.waitForSelector('#view [data-mgo=offertes]');
    assert.ok(/Voor groepen en bedrijven, als pdf/.test(await d.textContent('#view [data-mgo=offertes]')), 'rij onder Meer klopt niet');
    await d.click('#view [data-mgo=offertes]'); await d.waitForSelector('#view [data-offtab=i]'); await d.click('#view [data-offtab=i]'); await d.waitForSelector('#view [data-offopen]');
    assert.ok(/1007[^]*Gemeente Ede[^]*dagen te laat/.test(await d.$eval('#view [data-offopen] >> nth=0', e => e.innerText)), 'te late factuur staat niet bovenaan');
    assert.ok((await d.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'lijst is te breed op de telefoon');
    await d.click('#view [data-offopen] >> nth=0'); await d.waitForSelector('#view [data-offact=paid]'); await d.click('#view [data-offact=paid]'); await d.waitForSelector('#view [data-offact=unpaid]');
    assert.ok(/Betaald/.test(await d.textContent('#view .off-st')), 'status betaald ontbreekt');
    await d.click('#view [data-offact=credit]'); await yes(d); await d.waitForSelector('#view h1:has-text("Creditfactuur (concept)")');
    assert.strictEqual(await d.inputValue('#view .off-line >> nth=0 >> [data-lk=q]'), '-2', 'creditfactuur heeft geen min-aantallen');
    assert.strictEqual(await d.inputValue('#view [name=kenmerk]'), 'Creditfactuur bij factuur 1007');
    await d.click('#view [data-offact=final]'); await yes(d); await d.waitForSelector('#view h1:has-text("Creditfactuur 1009")');
    assert.ok(/Creditfactuur/.test(await d.textContent('#view .od-h1')) && /− € 82,00/.test(await d.textContent('#view .od-f')), 'creditdocument klopt niet');
    await d.click('#view [data-offback]'); await d.click('#view [data-offtab=o]'); await d.waitForSelector('#view .off-tab');
    assert.ok(/Openstaand\s*€ 82,00/.test(await d.$eval('#view .off-open', e => e.innerText)), 'openstaand klopt niet: ' + await d.$eval('#view .off-open', e => e.innerText));
    assert.ok((await d.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'overzicht is te breed op de telefoon');
    // Engels: geen Nederlands meer op de schermen (het document zelf blijft Nederlands)
    await d.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await d.reload(); await d.waitForSelector('[data-more]'); await d.waitForTimeout(300); await d.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    const NL = /\b(offerte|offertes|factuur|facturen|btw|regel|regels|opslaan|verwijderen|nieuwe|klant|datum|aantal|prijs|totaal|betaald|definitief|voorwaarden|gegevens|maak|alle|zoek|voor|aan|door|maand|dagen|omschrijving|kopje|ruimte|gasten|bedrijf|adres|plaats|tijd|geldig|vervaldatum|kenmerk|kassabon|snel)\b/i;
    const dutch = () => d.evaluate(() => { const out = []; const w = document.createTreeWalker(document.querySelector('#view'), NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const n = w.currentNode; if (n.parentElement.closest('[data-noi18n], option[data-noi18n]')) continue; const t = n.textContent.trim(); if (t) out.push(t); }
      document.querySelectorAll('#view [placeholder], #view [aria-label]').forEach(e => { if (!e.closest('[data-noi18n]') || e.matches('input,select,textarea')) ['placeholder', 'aria-label'].forEach(a => e.getAttribute(a) && out.push(e.getAttribute(a))); });
      return out; });
    const check = async where => { await d.waitForTimeout(350); const bad = (await dutch()).filter(t => NL.test(t)); assert.deepStrictEqual(bad, [], 'Nederlands in het Engels (' + where + ')'); };
    await d.evaluate(() => window.__rooster.go('offertes')); await d.waitForSelector('#view [data-offtab=i]'); await check('overzicht');
    assert.ok(/Quotes & invoices/.test(await d.$eval('#view h1', e => e.innerText)), 'titel niet vertaald');
    await d.click('#view [data-offtab=q]'); await d.waitForSelector('#view [data-offopen]'); await check('offertes');
    await d.click('#view [data-offopen] >> nth=0'); await d.waitForSelector('#view [data-offform]'); await check('offerte invullen');
    assert.ok(/Quote OFF-/.test(await d.$eval('#view h1', e => e.innerText)), 'offertetitel niet vertaald');
    await d.click('#view [data-offback]'); await d.click('#view [data-offtab=i]'); await d.waitForSelector('#view [data-offopen]'); await check('facturen');
    await d.click('#view [data-offopen]:has-text("BMV")'); await d.waitForSelector('#view .od-page'); await check('factuur bekijken');
    assert.ok(/Factuur/.test(await d.textContent('#view .od-h1')), 'het document zelf moet Nederlands blijven');
    await c2.close();
    // medewerker: geen tab, geen gegevens
    const c3 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const m = watch(await c3.newPage());
    await fresh(m, '#personeel'); await login(m, 'Sanne'); await m.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    await m.evaluate(() => window.__rooster.go('offertes')); await m.waitForTimeout(400);
    assert.ok(!(await m.$('#view [data-offnew]')), 'medewerker ziet het scherm Offertes & facturen');
    assert.deepStrictEqual(await m.evaluate(() => Promise.all([window.__rooster.store.quotes(), window.__rooster.store.invoices(), window.__rooster.store.quotePresets()])), [[], [], []], 'medewerker krijgt offertes of facturen');
    assert.ok(await m.evaluate(() => window.__rooster.store.saveInvoice({ klant: 'x', lines: [] }).then(() => false, () => true)), 'medewerker kan een factuur maken');
    await m.click('[data-more]'); await m.waitForTimeout(300);
    assert.ok(!(await m.$('#view [data-mgo=offertes]')), 'medewerker ziet de rij onder Meer');
    await c3.close();
  });
  await test('planningsregels zaal: directie stelt ze in, het inplanvenster waarschuwt (ook in het Engels), medewerker krijgt ze niet', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('[data-rulesform]', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    const idOf = n => p.evaluate(n => window.__rooster.store.employees().then(l => l.find(e => e.name.startsWith(n)).id), n);
    const sanne = await idOf('Sanne'), noor = await idOf('Noor');
    await p.check(`[name=rfix][value="${sanne}"]`, { force: true }); await p.check(`[name=rfix][value="${noor}"]`, { force: true });
    for (const t of ['11:00', '13:00', '16:00']) { await p.click('[data-fixadd]'); await p.fill('.fixrow >> nth=-1 >> [name=fstart]', t); }
    await p.check('[name=rpos][value=Bediening]', { force: true }); await p.check('[name=rpos][value=Bar]', { force: true });
    const eva = await idOf('Eva');
    await p.check(`[name=rno][value="${eva}"]`, { force: true });
    await p.selectOption('[name=barPos]', 'Bar'); await p.check('[name=rbar][value="5"]', { force: true });
    await p.click('[data-rulesform] button.primary'); await p.waitForSelector('.toast:has-text("Planningsregels opgeslagen")');
    const setShift = (name, st, en, pos) => p.evaluate(([name, st, en, pos]) => { const f = document.querySelector('dialog[open] form'); f.employee_id.value = [...f.employee_id.options].find(x => x.textContent.startsWith(name)).value; f.start_time.value = st; f.end_time.value = en; f.position.value = pos; f.dispatchEvent(new Event('change', { bubbles: true })); }, [name, st, en, pos]);
    const warn = () => p.textContent('dialog[open] [data-warn]');
    await tab(p, 'planning'); await p.click('td.cell.editable >> nth=0'); await p.waitForSelector('dialog [name=position]');
    await setShift('Daan', '12:00', '23:30', 'Bediening');
    assert.ok(/parttimers beginnen tussen 17:00 en 18:00/.test(await warn()) && /parttimers werken tot uiterlijk 23:00/.test(await warn()), 'geen waarschuwing voor parttimer: ' + await warn());
    await setShift('Daan', '17:00', '23:00', 'Bediening'); assert.ok(!/parttimers/.test(await warn()), 'onterechte waarschuwing: ' + await warn());
    await setShift('Daan', '12:00', '17:00', 'Keuken'); assert.ok(!/parttimers/.test(await warn()), 'regel geldt ook buiten de zaal: ' + await warn());
    await setShift('Sanne', '14:00', '21:00', 'Bediening'); assert.ok(/Sanne begint op een vaste tijd: 11:00, 13:00, 16:00/.test(await warn()) && !/parttimers/.test(await warn()), 'vaste bezetting: ' + await warn());
    await setShift('Sanne', '13:00', '21:00', 'Bediening'); assert.ok(!/vaste tijd|vaste team/.test(await warn()), 'vaste tijd klopt, toch waarschuwing: ' + await warn());
    // rouleren: twee van het vaste team op dezelfde begintijd geeft een waarschuwing
    await p.click('dialog[open] button[value=save]'); await p.waitForSelector('dialog[open] [data-close]'); await p.click('dialog[open] [data-close]'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await p.click('td.cell.editable >> nth=0'); await p.waitForSelector('dialog [name=position]');
    await setShift('Noor', '13:00', '21:00', 'Keuken'); assert.ok(/er begint al iemand van het vaste team om 13:00/.test(await warn()), 'dubbele begintijd niet gemeld: ' + await warn());
    await setShift('Noor', '16:00', '23:00', 'Keuken'); assert.ok(!/vaste team|vaste tijd/.test(await warn()), 'andere tijd, toch waarschuwing: ' + await warn());
    await setShift('Eva', '17:00', '22:00', 'Bediening'); assert.ok(/Eva plannen we niet in als Bediening/.test(await warn()), 'niet-inplannen ontbreekt: ' + await warn());
    await setShift('Eva', '17:00', '22:00', 'Afwas'); assert.ok(!/plannen we niet in/.test(await warn()), 'afwas mag wel: ' + await warn());
    await setShift('Daan', '17:00', '23:00', 'Bar'); assert.ok(/functie Bar alleen op za/.test(await warn()), 'bar doordeweeks: ' + await warn());
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // Engels
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-usermenu]'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-usermenu]'); await p.click('[data-gosettings]'); await p.waitForSelector('[data-rulesform]', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('details.setsec').forEach(d => (d.open = true)));
    const sec = await p.textContent('details[data-k=rules]');
    assert.ok(/Scheduling rules front of house/.test(sec) && /Fixed staff/.test(sec) && /Part-timers/.test(sec) && !/Vaste bezetting|Parttimers|Uiterlijk|Aparte bar|Begint|wisselen/.test(sec), 'instellingen niet in het Engels: ' + sec.slice(0, 300));
    assert.equal(await p.inputValue('.fixrow [name=fstart]'), '11:00'); assert.equal(await p.$$eval('.fixrow', l => l.length), 3);
    await tab(p, 'planning'); await p.click('td.cell.editable >> nth=0'); await p.waitForSelector('dialog [name=position]');
    await setShift('Daan', '12:00', '23:30', 'Bediening'); await p.waitForFunction(() => /part-timers start between 17:00 and 18:00/.test(document.querySelector('dialog[open] [data-warn]').textContent));
    assert.ok(!/parttimers|uiterlijk/.test(await warn()), 'waarschuwing niet in het Engels: ' + await warn());
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // vast team en parttimers: gegroepeerd bij Team, kostenfilter bij Cijfers en Uren & export
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl')); await p.reload(); await p.waitForSelector('[data-usermenu]'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'team'); await p.waitForSelector('tr.grp');
    const grps = await p.$$eval('tr.grp th', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.ok(/^Vast team \(\d+\)$/.test(grps[0]) && /^Parttimers \(\d+\)$/.test(grps[1]) && /^Directie/.test(grps[2]), 'groepen bij Team kloppen niet: ' + grps.join(' | '));
    const partNames = await p.evaluate(() => { const o = []; let g = ''; document.querySelectorAll('table.list tbody tr').forEach(r => { if (r.classList.contains('grp')) g = r.textContent; else if (/Parttimers/.test(g)) o.push(r.querySelector('.nm').textContent); }); return o.join(','); });
    assert.ok(/Sanne/.test(partNames) && /Eva/.test(partNames) && !/Mark/.test(partNames), 'oproepkrachten staan niet bij de parttimers: ' + partNames);
    await tab(p, 'uren'); await p.waitForSelector('[data-hgrp=part]'); await p.click('[data-src=gepland]'); await p.waitForSelector('[data-src=gepland].active');
    const nAll = await p.$$eval('table.list tbody tr', l => l.length);
    await p.click('[data-hgrp=part]'); await p.waitForSelector('[data-hgrp=part].on');
    const nPart = await p.$$eval('table.list tbody tr', l => l.length), txtPart = await p.textContent('table.list tbody');
    assert.ok(nPart > 0 && nPart < nAll && /Sanne/.test(txtPart) && !/Mark/.test(txtPart), `filter parttimers werkt niet (${nPart} van ${nAll})`);
    await p.click('[data-hgrp=vast]'); await p.waitForSelector('[data-hgrp=vast].on');
    assert.ok(!/Sanne/.test(await p.textContent('table.list tbody')), 'filter vast team toont parttimers');
    await p.click('[data-hgrp=all]');
    await tab(p, 'overzicht'); await p.click('[data-dcijfers]'); await p.waitForSelector('[data-cgrp=part]');
    const costOfTile = () => p.evaluate(() => document.querySelector('.pw span.muted.small').textContent);
    const cAll = await costOfTile(); await p.click('[data-cgrp=part]'); await p.waitForSelector('[data-cgrp=part].on'); const cPart = await costOfTile();
    assert.ok(await p.$('.grphint') && cAll !== cPart, `kostenfilter verandert niets (${cAll} / ${cPart})`);
    await p.click('[data-cgrp=all]'); await p.waitForSelector('[data-cgrp=all].on'); assert.equal(await costOfTile(), cAll);
    // medewerker krijgt de regels niet
    await logout(p, '#personeel'); await login(p, 'Sanne');
    assert.equal(await p.evaluate(() => window.__rooster.store.settings().then(s => 'plan_rules' in s)), false, 'medewerker ziet de planningsregels');
    await ctx.close();
  });

  await test('tijd voor tijd: gewerkt min contract vanaf de datum in dienst, verlof en ziekte tellen mee, correctie door de directie', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const r = await p.evaluate(() => {
      const { tvtBalance, leaveBalance } = window.__rooster, st = { plan_leading: false };
      const e = { id: 'x', contract_type: 'vast', role: 'staff', contract_hours: 38, contract_start: '2026-12-01' };
      const ent = (d, a, b, status = 'approved') => ({ id: d + a, employee_id: 'x', clock_in: new Date(`${d}T${a}:00`).toISOString(), clock_out: new Date(`${d}T${b}:00`).toISOString(), break_minutes: 0, break_set: true, status, flags: [] });
      // di 1 t/m zo 13 dec = 13 dagen → 38 × 13 / 7 = 70,57 → 70,5 u contract
      const E = [ent('2026-12-01', '12:00', '22:00'), ent('2026-12-02', '12:00', '22:00'), ent('2026-12-08', '10:00', '22:00'), ent('2026-12-09', '12:00', '20:00', 'pending'), ent('2026-11-27', '12:00', '22:00'), ent('2026-12-15', '12:00', '22:00')];
      const b0 = tvtBalance(e, {}, E, [], [], st, '2026-12-13');
      const ziek = [{ employee_id: 'x', type: 'ziek', status: 'approved', start_date: '2026-12-10', end_date: '2026-12-11' }, { employee_id: 'x', type: 'vakantie', status: 'approved', start_date: '2026-12-12', end_date: '2026-12-12', leave_hours: 8 }];
      const b1 = tvtBalance(e, { tvt_correction: -4 }, E, [], ziek, st, '2026-12-13');
      return { b0, b1, flex: tvtBalance({ ...e, contract_type: 'oproep' }, {}, E, [], [], st, '2026-12-13'), noStart: tvtBalance({ ...e, contract_start: null }, {}, E, [], [], st, '2026-12-13'),
        before: tvtBalance(e, {}, E, [], [], st, '2026-11-29'),
        lv: [leaveBalance(e, { leave_hours_year: 190, leave_year: 2026, leave_opening: 0 }, [], 2026).entitlement, leaveBalance({ ...e, contract_hours: 40 }, { leave_hours_year: 200, leave_year: 2026, leave_opening: 0 }, [], 2026).entitlement, leaveBalance(e, { leave_hours_year: 190, leave_year: 2026, leave_opening: 0 }, [], 2027).rest, leaveBalance(e, { leave_hours_year: 190 }, [], 2025).entitlement] };
    });
    assert.equal(r.b0.worked, 32, 'alleen goedgekeurde uren binnen de periode tellen: ' + JSON.stringify(r.b0)); assert.equal(r.b0.target, 70.5); assert.equal(r.b0.saldo, -38.5); assert.equal(r.b0.pending, 1);
    // 2 dagen ziek = 38 × 2/7 = 10,86; verlof 8 → contract 70,57 − 18,86 = 51,71 → 51,75; saldo 32 − 51,75 − 4 = −23,75
    assert.equal(r.b1.target, 51.75, JSON.stringify(r.b1)); assert.equal(r.b1.saldo, -23.75);
    assert.equal(r.flex, null, 'oproepkracht heeft geen tijd voor tijd'); assert.equal(r.noStart, null); assert.equal(r.before.saldo, 0);
    assert.deepEqual(r.lv, [16, 17, 206, 0], 'verlof naar rato (cao): dec 2026, 40 u, 2027 incl. meegenomen, jaar ervoor');
    // parttimers zonder vaste uren: verlof per gewerkt uur (0,096); met vaste uren of een eigen jaarbedrag niet
    const ac = await p.evaluate(async () => {
      const { leaveBalance, store } = window.__rooster, Y = new Date().getFullYear();
      const eva = (await store.employees()).find(e => e.name.startsWith('Eva'));
      await store.saveEmployee({ ...eva, contract_hours: null });
      const e2 = (await store.employees()).find(e => e.id === eva.id);
      return { e2, vast: leaveBalance({ id: 'v', contract_type: 'vast', contract_hours: 38 }, {}, [], Y).perHour, eigen: leaveBalance({ ...e2 }, { leave_hours_year: 50 }, [], Y).entitlement };
    });
    assert.equal(ac.vast, false); assert.equal(ac.eigen, 50);
    await tab(p, 'planning'); await tab(p, 'team'); await p.waitForSelector(`tr[data-id="${ac.e2.id}"]`);
    const evaBal = await p.evaluate(async id => { const { leaveBalance, store } = window.__rooster; const pr = (await store.privates()).find(x => x.employee_id === id); const e = (await store.employees()).find(x => x.id === id); const en = await store.entries(new Date().getFullYear() + '-01-01', new Date().getFullYear() + '-12-31'); return { b: leaveBalance(e, { ...pr, leave_hours_year: null }, []), n: en.filter(x => x.employee_id === id && x.clock_out && x.status === 'approved').length }; }, ac.e2.id);
    assert.equal(evaBal.b.perHour, true, 'nuluren zonder vaste uren bouwt per gewerkt uur op');
    assert.ok(evaBal.n ? evaBal.b.entitlement > 0 && evaBal.b.entitlement < evaBal.n * 16 * 0.096 + 0.25 : evaBal.b.entitlement === 0, 'opbouw past niet bij de gewerkte uren: ' + JSON.stringify(evaBal));
    // scherm: Mehmet (vast team) krijgt een datum in dienst, de kolom en het venster tonen het saldo
    const meh = await p.evaluate(() => window.__rooster.store.employees().then(l => l.find(e => e.name.startsWith('Mehmet'))));
    await p.evaluate(async id => { const { store } = window.__rooster; const e = (await store.employees()).find(x => x.id === id); const d = new Date(); d.setDate(d.getDate() - 28); await store.saveEmployee({ ...e, contract_start: d.toISOString().slice(0, 10) }); }, meh.id);
    await tab(p, 'planning'); await tab(p, 'team'); await p.waitForSelector(`tr[data-id="${meh.id}"]`);
    const cell = await p.$eval(`tr[data-id="${meh.id}"] td:nth-child(8)`, x => x.textContent.trim());
    assert.ok(/^[+−]?\d/.test(cell), 'kolom Tijd voor tijd is leeg voor het vaste team: ' + cell);
    await p.click(`tr[data-id="${meh.id}"]`); await p.waitForSelector('dialog [name=tvt_correction]', { state: 'attached' });
    const hint = (await p.textContent('dialog[open]')).replace(/\s+/g, ' ');
    assert.ok(/Tijd voor tijd t\/m .{4,12}: [+−]?\d/.test(hint) && /Hoe is dit berekend\? .*Tijd voor tijd: .+ gewerkt − .+ contract = /.test(hint), 'venster toont geen berekening: ' + (hint.match(/Tijd voor tijd.{0,120}/) || [''])[0]);
    await p.fill('dialog[open] [name=tvt_correction]', '8'); await p.click('dialog[open] button[value=save]'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const pv = await p.evaluate(id => window.__rooster.store.privates().then(l => l.find(x => x.employee_id === id).tvt_correction), meh.id);
    assert.equal(pv, 8, 'correctie is niet opgeslagen');
    await tab(p, 'planning'); await tab(p, 'team'); await p.click(`tr[data-id="${meh.id}"]`); await p.waitForSelector('dialog [name=tvt_correction]', { state: 'attached' });
    assert.ok(/\+ 8 u correctie = /.test((await p.textContent('dialog[open]')).replace(/\s+/g, ' ')), 'correctie staat niet in de berekening');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const sanne = await p.evaluate(() => window.__rooster.store.employees().then(l => l.find(e => e.name.startsWith('Sanne')).id));
    await p.click(`tr[data-id="${sanne}"]`); await p.waitForSelector('dialog [name=contract_start]', { state: 'attached' });
    assert.equal(await p.$('dialog[open] [name=tvt_correction]'), null, 'parttimer heeft geen tijd voor tijd');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-usermenu]'); await p.waitForTimeout(400); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'team'); await p.click(`tr[data-id="${meh.id}"]`); await p.waitForSelector('dialog [name=tvt_correction]', { state: 'attached' }); await p.waitForTimeout(300);
    const en = (await p.textContent('dialog[open]')).replace(/\s+/g, ' ');
    assert.ok(/Time off in lieu up to .+: [+−]?\d/.test(en) && /How is this calculated\? .*Time off in lieu: .+ worked − .+ contract \+ 8 h correction = /.test(en) && /Time off \d{4}: .+ left/.test(en) && !/Tijd voor tijd|gewerkt|correctie|Verlof|meegenomen/.test(en), 'niet in het Engels: ' + en.slice(en.indexOf('Wage includes'), en.indexOf('Wage includes') + 900));
    assert.ok(/Time off in lieu/.test(await p.textContent('#view thead')), 'kolomkop niet in het Engels');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await ctx.close();
  });
  await test('verlof naar rato: directie vult "in dienst sinds" in, medewerker ziet het juiste saldo (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const noor = await p.evaluate(() => window.__rooster.store.employees().then(l => l.find(e => e.name.startsWith('Noor'))));
    assert.ok(Number(noor.contract_hours) > 0, 'Noor heeft contracturen nodig voor deze test');
    const Y = new Date().getFullYear(), exp = String(Math.round(4 * noor.contract_hours / 12 * 10) / 10).replace('.', ',');
    await tab(p, 'team'); await p.click(`tr[data-id="${noor.id}"]`); await p.waitForSelector('dialog [name=contract_start]', { state: 'attached' });
    assert.ok(!/naar rato/.test(await p.textContent('dialog[open]')), 'zonder datum in dienst geen naar rato');
    await p.evaluate(d => { document.querySelector('dialog[open] [name=contract_start]').value = d; }, `${Y}-12-01`);
    await p.click('dialog[open] button[value=save]'); await p.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
    await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    const saved = await p.evaluate(id => window.__rooster.store.employees().then(l => l.find(e => e.id === id).contract_start), noor.id);
    assert.equal(saved, `${Y}-12-01`, 'datum in dienst is niet opgeslagen');
    await tab(p, 'team'); await p.click(`tr[data-id="${noor.id}"]`); await p.waitForSelector('dialog [name=contract_start]', { state: 'attached' });
    const hint = (await p.textContent('dialog[open]')).replace(/\s+/g, ' ');
    assert.ok(/\+ 11 u recht \(naar rato, in dienst sinds .{0,4}1 dec/.test(hint), 'venster toont geen recht naar rato (' + exp + '): ' + (hint.match(/Verlof \d{4}:.{0,160}/) || [''])[0]);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await logout(p, '#personeel'); await login(p, 'Noor'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'aanvragen'); await p.waitForSelector('#view > *'); await p.waitForTimeout(300);
    const nl = (await p.textContent('#view')).replace(/\s+/g, ' ');
    assert.ok(/Wettelijk \d{4} ?Vervalt [^·]+11 u/.test(nl) && !/4 × je uren per week|Tegoed .* opgenomen|naar rato/.test(nl), 'medewerker ziet rekenregels of geen saldo naar rato: ' + nl.slice(0, 500));
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-usermenu]'); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'aanvragen'); await p.waitForTimeout(400);
    const en = (await p.textContent('#view')).replace(/\s+/g, ' ');
    assert.ok(/Expires /.test(en) && !/naar rato|in dienst|Vervalt|Tegoed/.test(en), 'niet in het Engels: ' + en.slice(0, 600));
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await ctx.close();
  });
  await test('functieprofiel: wie is aangewezen ziet alleen het eigen profiel, de directie ziet bij wie het zichtbaar is (ook in het Engels)', async () => {
    const VIEW = `db.docViewers = { bedrijfsleider: [db.employees.find(x => x.name === 'Daan Jansen').id], bediening: [db.employees.find(x => x.name.startsWith('Sanne')).id] }; db.employees.find(x => x.name === 'Daan Jansen').role = 'planner';`;
    // shiftleader op de telefoon: rij onder Meer, opent meteen het eigen profiel
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await setDemoDb(p, VIEW); await p.reload(); await p.waitForSelector('[data-demo]'); await login(p, 'Daan'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.waitForSelector('#view [data-mgo=documenten]');
    assert.ok(/Functieprofiel/.test(await p.textContent('#view [data-mgo=documenten]')) && /Jouw taken en verantwoordelijkheden/.test(await p.textContent('#view [data-mgo=documenten]')), 'rij onder Meer klopt niet');
    await p.click('#view [data-mgo=documenten]'); await p.waitForSelector('#view .docbody');
    assert.strictEqual(await p.textContent('#view h1'), 'Bedrijfsleider');
    assert.ok(!(await p.$('#view [data-docback]')) && !(await p.$('#view .docnote')), 'terugknop of directie-regel bij het eigen profiel');
    assert.deepStrictEqual(await p.evaluate(() => window.__rooster.store.documents().then(l => l.map(d => d.slug))), ['bedrijfsleider'], 'shiftleader krijgt meer dan het eigen profiel');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-more]'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.waitForSelector('#view [data-mgo=documenten]'); await p.waitForTimeout(300);
    assert.ok(/Job profile/.test(await p.$eval('#view [data-mgo=documenten]', e => e.innerText)) && /Your tasks and responsibilities/.test(await p.$eval('#view [data-mgo=documenten]', e => e.innerText)), 'rij niet vertaald');
    await ctx.close();
    // shiftleader op de computer: tabblad in het menu
    const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const d = watch(await c2.newPage());
    await fresh(d, '#personeel'); await setDemoDb(d, VIEW); await d.reload(); await d.waitForSelector('[data-demo]'); await login(d, 'Daan'); await d.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    assert.ok(/Functieprofiel/.test(await d.textContent('.tabs [data-tab=documenten]')), 'tabblad Functieprofiel ontbreekt');
    await d.click('.tabs [data-tab=documenten]'); await d.waitForSelector('#view .docbody');
    await c2.close();
    // medewerker: rij onder Meer
    const c3 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const m = watch(await c3.newPage());
    await fresh(m, '#personeel'); await setDemoDb(m, VIEW); await m.reload(); await m.waitForSelector('[data-demo]'); await login(m, 'Sanne'); await m.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    await m.click('[data-more]'); await m.click('#view [data-mgo=documenten]'); await m.waitForSelector('#view .docbody');
    assert.strictEqual(await m.textContent('#view h1'), 'Medewerker bediening');
    await c3.close();
    // directie ziet bij wie het zichtbaar is
    const c4 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const g = watch(await c4.newPage());
    await fresh(g, '#directie'); await setDemoDb(g, VIEW); await g.reload(); await g.waitForSelector('[data-demo]'); await login(g, 'Mariska'); await g.evaluate(() => document.querySelectorAll('dialog[open]').forEach(x => x.close()));
    await g.click('[data-more]'); await g.click('#view [data-mgo=documenten]'); await g.waitForSelector('#view [data-doc]');
    assert.strictEqual((await g.$$('#view [data-doc]')).length, 3, 'directie ziet niet alle documenten');
    assert.ok(/Ook zichtbaar voor: Daan Jansen/.test(await g.textContent('#view [data-doc=bedrijfsleider]')) && !/Ook zichtbaar/.test(await g.textContent('#view [data-doc=taakverdeling]')), 'naam staat niet bij het document');
    await g.click('#view [data-doc=bedrijfsleider]'); await g.waitForSelector('#view .docbody');
    assert.ok(/Ook zichtbaar voor: Daan Jansen/.test(await g.textContent('#view .docnote')), 'naam staat niet boven het document');
    await c4.close();
  });
  await test('medewerker: tijdens de dienst wijst Mijn met één regel naar Klokken; ziek gemeld: beter melden bij Klokken en Meer (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = watch(await ctx.newPage());
    await fresh(p, '#personeel'); await login(p, 'Sanne');
    const h = new Date().getHours(); if (h < 2 || h > 21) { await ctx.close(); return; }   // rond middernacht past de testdienst niet op één dag
    await setDemoDb(p, `const e = db.employees.find(x => x.name.startsWith('Sanne')); const t = new Date().toLocaleDateString('sv-SE'); const pad = n => String(n).padStart(2, '0'); const hh = new Date().getHours();
      db.shifts = db.shifts.filter(s => !(s.employee_id === e.id && s.date === t)); db.entries = db.entries.filter(x => x.employee_id !== e.id || x.clock_out);
      db.requests = db.requests.filter(r => !(r.employee_id === e.id && r.type === 'ziek'));
      db.shifts.push({ id: 'ks1', employee_id: e.id, date: t, start_time: pad(hh - 1) + ':00', end_time: pad(hh + 2) + ':00', break_minutes: 0, position: e.position, note: '', published: true });`);
    await p.reload(); await p.waitForSelector('.klokstrip'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    assert.ok(/Je dienst is begonnen om/.test(await p.textContent('.klokstrip')) && !(await p.$('#view [data-clock]')), 'regel naar Klokken klopt niet');
    await p.click('.klokstrip'); await p.waitForSelector('#view [data-clock=in]'); assert.ok(await p.$('.tab[data-tab=klokken].active'), 'niet op Klokken');
    // ziek melden via Meer: daarna staat er Beter melden, en bij Klokken de knop Ik ben weer beter
    await p.click('[data-more]'); await p.click('#view [data-msick]'); await p.waitForSelector('dialog [name=open_end]'); await p.click('dialog button[value=save]'); await p.waitForSelector('.sickbanner');
    assert.ok(!(await p.$('.klokstrip')), 'ziek gemeld: regel naar Klokken staat er nog');
    await p.click('[data-tab=klokken]'); await p.waitForSelector('#view .sickbanner [data-better]'); assert.ok(!(await p.$('#view [data-clock=in]')), 'ziek gemeld maar inklokken kan');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('.sickbanner'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-more]'); await p.waitForSelector('#view [data-mbetter]'); await p.waitForTimeout(300);
    const en = await p.$eval('#view', e => e.innerText);
    assert.ok(/Quick links/i.test(en) && /Report better/.test(en) && /News/.test(en) && /Working at/i.test(en) && !/Snel naar|Beter melden|Nieuws|Werken bij|Vrij vragen|Bellen of appen/.test(en), 'Meer niet vertaald: ' + en.replace(/\s+/g, ' ').slice(0, 400));
    assert.ok(!(await p.$('#view [data-msick]')), 'Ziek melden staat er nog terwijl je ziek gemeld bent');
    await p.click('#view [data-mbetter]'); await p.click('dialog[open] button[value=save]'); await p.waitForSelector('#view [data-msick]');
    const { db } = await demoDb(p); const e = db.employees.find(x => x.name.startsWith('Sanne'));
    assert.ok(db.requests.filter(r => r.employee_id === e.id && r.type === 'ziek').every(r => r.recovered_at), 'niet beter gemeld');
    await ctx.close();
  });
  await test('tekstkaart: directie vervangt of verwijdert de pdf in de app, de tekst blijft staan (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#kaarten'); await login(p, 'Mark');
    await setDemoDb(p, `db.menuCards = db.menuCards || []; db.menuCards.push({ id: 'kaas2', title: 'Kaasplateau', sort: 9, file_path: 'static:kaarten/Lilou-kaasplateau-team.pdf', file_name: 'Lilou-kaasplateau-team.pdf', file_type: 'application/pdf', show_pdf: true,
      items: [1, 2, 3].map(n => ({ group: 'Kaasplateau', section: 'De kazen', sub: '', name: n + ' Kaas ' + n, tag: '', lines: ['Zo vertel je hem: test ' + n], price: '', allergens: 'Melk' })) });`);
    await p.reload(); await p.waitForSelector('[data-kedit=kaas2]'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // pdf vervangen: de tekst blijft
    await p.click('[data-kedit=kaas2]'); await p.waitForSelector('dialog[open] [data-pdfdel]');
    assert.ok(/De tekst in de app blijft staan/.test(await p.textContent('dialog[open]')), 'uitleg ontbreekt');
    await p.setInputFiles('dialog[open] [name=file]', path.join(ROOT, 'kaarten', 'Lilou-bites-app.pdf')); await p.click('dialog[open] button[value=save]');
    await p.waitForSelector('.toast:has-text("Kaart bijgewerkt")');
    let c = (await demoDb(p)).db.menuCards.find(x => x.id === 'kaas2');
    assert.ok(c.items.length === 3 && c.show_pdf && !c.file_path.startsWith('static:') && c.file_name === 'Lilou-bites-app.pdf', 'pdf niet vervangen of tekst weg: ' + JSON.stringify([c.items && c.items.length, c.show_pdf, c.file_path, c.file_name]));
    await p.click('.kcard:has-text("Kaasplateau") [data-kopen]'); await p.waitForSelector('dialog.menulist[open] [data-mlpdf]');
    assert.ok(/Zo vertel je hem: test 2/.test(await p.$eval('dialog.menulist .ml-body', e => e.innerText)), 'tekst weg na vervangen');
    await p.click('dialog.menulist [data-mlpdf]'); await p.waitForSelector('dialog.viewer[open]:not(.menulist) canvas.viewer-page', { timeout: 15000 });
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // pdf verwijderen (in het Engels): de knop onder de tekst is weg, de tekst blijft
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('[data-kedit=kaas2]'); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.click('[data-kedit=kaas2]'); await p.waitForSelector('dialog[open] [data-pdfdel]'); await p.waitForTimeout(300);
    const en = await p.$eval('dialog[open]', e => e.innerText);
    assert.ok(/Remove pdf/.test(en) && /The text in the app stays/.test(en) && !/blijft staan|Nieuwe pdf|verwijderen/.test(en), 'venster niet vertaald: ' + en.replace(/\s+/g, ' ').slice(0, 300));
    await p.click('dialog[open] [data-pdfdel]'); await p.click('dialog[open]:has-text("Remove the pdf under this card?") button[value=save]');
    await p.waitForSelector('.toast:has-text("Pdf removed")');
    c = (await demoDb(p)).db.menuCards.find(x => x.id === 'kaas2');
    assert.ok(c.items.length === 3 && c.file_path === '', 'pdf niet verwijderd of tekst weg');
    await p.click('.kcard:has-text("Kaasplateau") [data-kopen]'); await p.waitForSelector('dialog.menulist[open] .ml-item');
    assert.ok(!(await p.$('dialog.menulist [data-mlpdf]')), 'pdf-knop staat er nog');
    assert.ok(/Zo vertel je hem: test 2/.test(await p.$eval('dialog.menulist .ml-body', e => e.innerText)), 'tekst weg na verwijderen');
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    // daarna kan er weer een pdf bij
    await p.click('[data-kedit=kaas2]'); await p.waitForSelector('dialog[open] [name=file]'); assert.ok(!(await p.$('dialog[open] [data-pdfdel]')), 'verwijderknop zonder pdf');
    await p.setInputFiles('dialog[open] [name=file]', path.join(ROOT, 'kaarten', 'Lilou-bites-app.pdf')); await p.click('dialog[open] button[value=save]'); await p.waitForSelector('.toast:has-text("Menu updated")');
    c = (await demoDb(p)).db.menuCards.find(x => x.id === 'kaas2'); assert.ok(c.file_path && c.items.length === 3, 'pdf niet opnieuw toegevoegd');
    await ctx.close();
  });
  await test('overuren goedgekeurd: te vroeg inklokken telt niet, laat uitklokken naar beneden op het halve uur', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#klokken'); await login(p, 'Mark');
    await setDemoDb(p, `const t = new Date(); t.setDate(t.getDate() - 1); const ds = t.toISOString().slice(0, 10);
      const sanne = db.employees.find(e => e.name.startsWith('Sanne'));
      db.shifts.push({ id: 'otsh', employee_id: sanne.id, date: ds, start_time: '14:00', end_time: '22:00', break_minutes: 0, position: 'Bediening', published: true });
      const at = hm => new Date(ds + 'T' + hm + ':00').toISOString();
      db.entries = db.entries.filter(e => !(e.employee_id === sanne.id && e.clock_in.slice(0, 10) === ds));
      db.entries.push({ id: 'ot1', employee_id: sanne.id, clock_in: at('13:48'), clock_out: at('23:40'), break_minutes: 0, break_started_at: null, flags: [], status: 'approved', overtime_status: 'approved', overtime_reason: 'Tot sluit' });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'klokken'); await p.click('[data-clockfilter=alle], button:has-text("Alles")').catch(() => {});
    await p.waitForTimeout(400); if (!await p.$('[data-eedit="ot1"]')) await p.click('[data-act=prev]');   // maandag: gisteren viel vorige week
    await p.waitForSelector('[data-eedit="ot1"]');
    const card = await p.$eval('[data-eedit="ot1"]', b => b.closest('.req, .card, li, article').innerText);
    assert.ok(/Telt mee\s*14:00\s*–\s*23:30/i.test(card), 'telt niet vanaf 14:00: ' + card.replace(/\s+/g, ' '));
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('kloktijden per 10 minuten naar beneden (22:13 → 22:10), totaal per medewerker op hele kwartieren (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    const prep = `const t = new Date(); const ds = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-01';
      const sanne = db.employees.find(e => e.name.startsWith('Sanne')); db.private[sanne.id] = { ...(db.private[sanne.id] || {}), hourly_wage: 12, monthly_salary: null };
      const at = hm => new Date(ds + 'T' + hm + ':00').toISOString();
      db.shifts = db.shifts.filter(x => x.employee_id !== sanne.id); db.entries = db.entries.filter(x => x.employee_id !== sanne.id);
      const base = { employee_id: sanne.id, break_minutes: 0, break_set: true, break_started_at: null, flags: [], status: 'approved' };
      db.entries.push({ ...base, id: 'cr1', clock_in: at('13:36'), clock_out: at('22:13') }, { ...base, id: 'cr2', clock_in: at('22:30'), clock_out: at('22:41') });`;
    // dienst op het kwartier (17:45–22:15), geklokt 17:46–22:17: afronden per 10 minuten maakt de dienst niet korter
    const daan = `const daan = db.employees.find(e => e.name.startsWith('Daan')); db.shifts = db.shifts.filter(x => x.employee_id !== daan.id); db.entries = db.entries.filter(x => x.employee_id !== daan.id);
      db.shifts.push({ id: 'crs', employee_id: daan.id, date: ds, start_time: '17:45', end_time: '22:15', break_minutes: 0, position: 'Bar', note: '', published: true });
      db.entries.push({ ...base, employee_id: daan.id, id: 'cr3', clock_in: at('17:46'), clock_out: at('22:17') });`;
    const rowOf = async () => { await tab(p, 'planning'); await tab(p, 'uren'); await p.waitForSelector('table.list tbody tr'); return (await p.locator('table.list tbody tr', { hasText: 'Sanne' }).innerText()).replace(/\s+/g, ' '); };
    // zonder afronden van kloktijden: 8 u 37 + 11 min = 8 u 48 → totaal op kwartier: 8 u 45
    await setDemoDb(p, prep + 'db.settings.clock_round = 0;'); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    let row = await rowOf(); assert.match(row, /8 u 45 min/, row); assert.match(row, /€\s?105,00/, 'loon rekent met het afgeronde totaal (8,75 × 12): ' + row);
    assert.match(await p.locator('#view').innerText(), /naar beneden afgerond op hele kwartieren/);
    // per 10 minuten: 13:30–22:10 = 8 u 40, 22:30–22:40 = 10 min → 8 u 50 → 8 u 45; met alleen de eerste: 8 u 40 → 8 u 30
    await setDemoDb(p, prep + daan + "db.settings.clock_round = 10; db.entries = db.entries.filter(x => x.id !== 'cr2');"); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    row = await rowOf(); assert.match(row, /8 u 30 min/, row);
    const rowD = (await p.locator('table.list tbody tr', { hasText: 'Daan' }).innerText()).replace(/\s+/g, ' '); assert.match(rowD, /4 u 30 min/, 'dienst op het kwartier telt volledig: ' + rowD);
    const paid = await p.evaluate(async () => { const { store } = window.__rooster; const y = new Date().getFullYear(); return (await store.entries(y + '-01-01', y + '-12-31')).find(x => x.id === 'cr1').clock_out; });
    assert.ok(/:13:00/.test(new Date(paid).toTimeString()), 'de echte kloktijd blijft bewaard: ' + paid);
    await tab(p, 'klokken'); await p.click('[data-clockfilter=alle], button:has-text("Alles")').catch(() => {}); await p.waitForTimeout(400); for (let i = 0; i < 6 && !await p.$('[data-eedit="cr1"]'); i++) { await p.click('[data-act=prev]'); await p.waitForTimeout(250); }
    const card = await p.$eval('[data-eedit="cr1"]', b => b.closest('.req, .card, li, article').innerText);
    assert.ok(/Telt mee\s*13:30\s*–\s*22:10/i.test(card), 'kloktijd telt per 10 minuten: ' + card.replace(/\s+/g, ' '));
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await tab(p, 'planning'); await tab(p, 'uren'); await p.waitForSelector('table.list tbody tr');
    assert.match(await p.locator('#view').innerText(), /rounded down to whole quarter hours/);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('directie legt vast of iemand vakkracht is (cao); onder de 18 kan dat niet (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'team'); await p.click('tr.click:has-text("Sanne")'); await p.waitForSelector('dialog[open] [name=cao_status]');
    await p.selectOption('dialog[open] [name=cao_status]', 'vakkracht'); await p.click('dialog[open] button[value=save]'); await p.waitForTimeout(600);
    { const d = (await demoDb(p)).db; assert.strictEqual(Object.values(d.private || {}).find(x => x.cao_status)?.cao_status, 'vakkracht', 'open: ' + await p.locator('dialog[open]').count() + ' ' + (await p.locator('body').innerText()).slice(-300).replace(/\s+/g, ' ')); }
    assert.match((await p.locator('tr.click', { hasText: 'Sanne' }).innerText()), /vakkracht/);
    // onder de 18: geweigerd
    await p.click('tr.click:has-text("Sanne")'); await p.waitForSelector('dialog[open] [name=birth_date]');
    const y = new Date().getFullYear() - 16; await p.fill('dialog[open] [name=birth_date]', y + '-01-01'); await p.click('dialog[open] button[value=save]'); await p.waitForTimeout(500);
    assert.match(await p.locator('body').innerText(), /Onder de 18 kan iemand volgens de cao geen vakkracht zijn/);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'team'); await p.click('tr.click:has-text("Sanne")'); await p.waitForSelector('dialog[open] [name=cao_status]');
    const txt = await p.locator('dialog[open]').innerText(); assert.match(txt, /Skilled worker under the collective agreement/); assert.ok(!/Vakkracht volgens/.test(txt));
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('directie zet het volgende factuurnummer; een gebruikt nummer kan niet opnieuw (ook in het Engels)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    await tab(p, 'offertes'); await p.click('[data-offnrset]'); await p.waitForSelector('dialog[open] [name=invoice_start]');
    assert.strictEqual(await p.inputValue('dialog[open] [name=invoice_start]'), '1007');
    await p.fill('dialog[open] [name=invoice_start]', '1010'); await p.click('dialog[open] button[value=save]'); await p.waitForTimeout(500);
    const L = [{ n: 'Diner', q: 2, p: 50, b: 9 }];
    const nrs = await p.evaluate(async L => { const st = window.__rooster.store; const a = await st.saveInvoice({ klant: 'Klant A', lines: L }); const n1 = await st.finalizeInvoice(a.id);
      await st.saveSettings({ invoice_start: 1002 }); const b = await st.saveInvoice({ klant: 'Klant B', lines: L }); return [n1, await st.finalizeInvoice(b.id)]; }, L);
    assert.deepStrictEqual(nrs, [1010, 1011], 'eerst het ingestelde nummer, daarna doortellen, ook als de teller te laag staat');
    await tab(p, 'planning'); await tab(p, 'offertes'); await p.click('[data-offnrset]'); await p.waitForSelector('dialog[open] [name=invoice_start]');
    assert.strictEqual(await p.inputValue('dialog[open] [name=invoice_start]'), '1012');
    await p.evaluate(() => { const i = document.querySelector('dialog[open] [name=invoice_start]'); i.removeAttribute('min'); i.value = '1010'; });
    await p.click('dialog[open] button[value=save]'); await p.waitForTimeout(400);
    assert.match(await p.locator('body').innerText(), /Nummer 1010 is al gebruikt/);
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'offertes'); await p.click('[data-offnrset]'); await p.waitForSelector('dialog[open] [name=invoice_start]');
    const txt = await p.locator('dialog[open]').innerText(); assert.match(txt, /Next invoice gets number/); assert.match(txt, /Highest number in the app: 1011/); assert.ok(!/Hoogste|Volgende/.test(txt), txt);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });
  await test('shiftleader ziet de knop Factuurnummer niet', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mariska'); await tab(p, 'offertes');
    assert.strictEqual(await p.locator('[data-offnrset]').count(), 1, 'directie ziet de knop');
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k)); db.employees.find(x => x.name.startsWith('Mariska')).role = 'planner'; localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await tab(p, 'offertes');
    assert.strictEqual(await p.locator('[data-offnrset]').count(), 0, 'shiftleader ziet de knop niet');
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('directie ziet het verlofoverzicht: recht, opgenomen, aangevraagd en nog over, plus al het verlof (ook in het Engels); shiftleader niet', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' }); const p = watch(await ctx.newPage());
    await fresh(p, '#directie'); await login(p, 'Mark');
    const y = new Date().getFullYear();
    await setDemoDb(p, `const m = db.employees.find(e => e.name.startsWith('Mehmet')); db.private ||= {}; db.private[m.id] = { ...(db.private[m.id] || { employee_id: m.id }), leave_hours_year: 100, leave_opening: 10, leave_year: ${y} };
      db.requests = db.requests.filter(r => r.employee_id !== m.id);
      db.requests.push({ id: 'lv1', employee_id: m.id, type: 'vakantie', start_date: '${y}-03-02', end_date: '${y}-03-06', status: 'approved', leave_hours: 24, note: '', created_at: '${y}-01-15T10:00:00.000Z' }, { id: 'lv2', employee_id: m.id, type: 'vrij', start_date: '${y}-12-31', end_date: '${y}-12-31', status: 'pending', note: '', created_at: '${y}-02-01T10:00:00.000Z' });`);
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'aanvragen'); await p.click('[data-f=saldo]'); await p.waitForSelector('table.list');
    const row = (await p.locator('table.list >> nth=0').locator('tr', { hasText: 'Mehmet' }).innerText()).replace(/\s+/g, ' ');
    assert.match(row, /110 u 24 u 1 86 u/, row);
    const all = (await p.locator('table.list >> nth=1').innerText()).replace(/\s+/g, ' '); assert.match(all, /Mehmet[^]*24 u[^]*Goedgekeurd/); assert.match(all, /aangevraagd op/i); assert.match(all, /15 jan/, all); assert.match(all, /Mehmet[^]*Openstaand/, all);
    await p.click(`[data-lvyear="${y + 1}"]`); await p.waitForTimeout(400); assert.match(await p.locator('#view').innerText(), new RegExp('Al het verlof in ' + (y + 1)));
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'en')); await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await tab(p, 'aanvragen'); await p.click('[data-f=saldo]'); await p.waitForSelector('table.list');
    const en = await p.locator('#view').innerText(); assert.match(en, /Time-off overview/); assert.match(en, /All time off in/); assert.ok(!/Nog over|Opgenomen|Verlofoverzicht|Al het verlof/.test(en), 'geen Nederlands meer');
    await p.evaluate(() => localStorage.setItem('lilou-lang', 'nl'));
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('lilou-rooster-demo-')); const db = JSON.parse(localStorage.getItem(k)); db.employees.find(x => x.name.startsWith('Mark')).role = 'planner'; localStorage.setItem(k, JSON.stringify(db)); });
    await p.reload(); await p.waitForSelector('#view > *', { state: 'attached' }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await tab(p, 'aanvragen');
    assert.strictEqual(await p.locator('[data-f=saldo]').count(), 0, 'shiftleader ziet geen verlofoverzicht'); assert.strictEqual(await p.locator('table.list').count(), 0);
    await ctx.close(); pages.splice(pages.indexOf(p), 1);
  });

  await test('geen JavaScript-fouten', async () => assert.deepStrictEqual(errors, []));
  await browser.close(); server.close();
  console.log(`\n${passed} tests geslaagd${process.exitCode ? ', maar er zijn FOUTEN' : ''}`);
})().catch(e => { console.error(e); process.exit(1); });
