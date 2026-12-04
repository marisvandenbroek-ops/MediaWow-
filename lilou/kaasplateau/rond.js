// Ronde tafelkaart (Ø 120 mm), voor- en achterkant, donker en licht. 1 eenheid = 0,1 mm.
const KAAS = [
  {n: 1, naam: 'Red Leicester', kort: 'Engeland · mild',
   verhaal: 'Mild, licht zoet en nootachtig. Zijn oranje kleur komt van annatto, uit de zaden van de achiote.'},
  {n: 2, naam: 'Morbier', kort: 'Jura · smeuïg',
   verhaal: 'Rauwe koemelk uit de Franse Jura. Het donkere streepje was vroeger as, tegenwoordig is het plantaardige kool.'},
  {n: 3, naam: 'Testun al Barolo', kort: 'Piemonte · fruitig',
   verhaal: 'Gerijpt onder de schillen van de Nebbiolo-druif. Testun is Piëmontees voor koppig.'},
  {n: 4, naam: 'Langres', kort: 'Champagne · romig',
   verhaal: 'Romig, met een gewassen korst. Het kuiltje bovenop heet la fontaine.'},
  {n: 5, naam: 'Époisses', kort: 'Bourgogne · krachtig',
   verhaal: 'De korst wordt gewassen met Marc de Bourgogne. De krachtigste van het plateau.'},
];
const THEMA = {
  donker: {bg: '#17110E', ink: '#FFFDF8', zacht: 'rgba(255,253,248,.62)', lijn: 'rgba(255,253,248,.16)',
           ramp: ['#F3E0D3', '#E3AC90', '#D07B57', '#BA532D', '#A63A18'], logo: '#E3AC90'},
  licht:  {bg: '#FFFDF8', ink: '#17110E', zacht: 'rgba(23,17,14,.62)', lijn: 'rgba(23,17,14,.14)',
           ramp: ['#D9A68C', '#C98467', '#B85E3B', '#A0401C', '#8F2509'], logo: '#8F2509'},
};
const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => 'rgb(' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t)).join(',') + ')';
const rampAt = (ramp, t) => { const x = t * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(x)); return mix(ramp[i], ramp[i + 1], x - i); };
const rad = (d) => d * Math.PI / 180;
const P = (r, d) => [r * Math.cos(rad(d)), r * Math.sin(rad(d))];

function voorkant(T, logo) {
  let s = `<circle r="600" fill="${T.bg}"/>`;
  // ring: van mild (net na 12 uur) naar krachtig (net voor 12 uur)
  const N = 120, a0 = -90 + 7, a1 = 270 - 7, rI = 548, rO = 574;
  for (let i = 0; i < N; i++) {
    const d0 = a0 + (a1 - a0) * i / N, d1 = a0 + (a1 - a0) * (i + 1) / N + .4;
    const [x0, y0] = P(rO, d0), [x1, y1] = P(rO, d1), [x2, y2] = P(rI, d1), [x3, y3] = P(rI, d0);
    s += `<path d="M${x0} ${y0} A${rO} ${rO} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${rI} ${rI} 0 0 0 ${x3} ${y3}Z" fill="${rampAt(T.ramp, i / (N - 1))}"/>`;
  }
  // pijlpunt aan het eind van de ring
  const [px, py] = P(561, a1 + 1.2), tA = rad(a1 + 1.2 + 90);
  s += `<path d="M${px - 22 * Math.cos(tA) + 16 * Math.cos(tA - Math.PI / 2)} ${py - 22 * Math.sin(tA) + 16 * Math.sin(tA - Math.PI / 2)} L${px + 6 * Math.cos(tA)} ${py + 6 * Math.sin(tA)} L${px - 22 * Math.cos(tA) - 16 * Math.cos(tA - Math.PI / 2)} ${py - 22 * Math.sin(tA) - 16 * Math.sin(tA - Math.PI / 2)}Z" fill="${T.ramp[4]}"/>`;
  s += `<text x="0" y="-578" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="15" letter-spacing="5" fill="${T.zacht}">XII</text>`;
  // fijne binnenring
  s += `<circle r="520" fill="none" stroke="${T.lijn}" stroke-width="1.6"/>`;
  // de vijf kazen: cijfer, naam, herkomst
  const defs = '';
  KAAS.forEach((k, i) => {
    const d = -90 + i * 72, [x, y] = P(388, d);
    s += `<text x="${x}" y="${y + 10}" text-anchor="middle" font-family="Vonca" font-weight="300" font-size="140" fill="${T.ramp[i]}">${k.n}</text>`;
    s += `<text x="${x}" y="${y + 66}" text-anchor="middle" font-family="Vonca" font-weight="400" font-size="36" fill="${T.ink}">${k.naam}</text>`;
    s += `<text x="${x}" y="${y + 100}" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="15" letter-spacing="4" fill="${T.zacht}">${k.kort.toUpperCase()}</text>`;
  });
  // midden
  s += `<image href="${logo}" x="-36" y="-205" width="72" height="69"/>`;
  s += `<text x="0" y="-52" text-anchor="middle" font-family="Vonca" font-weight="300" font-size="64" fill="${T.ink}">Van mild</text>`;
  s += `<text x="0" y="28" text-anchor="middle" font-family="Vonca" font-weight="300" font-size="64" fill="${T.ink}">naar <tspan font-style="italic" fill="${T.ramp[3]}">krachtig.</tspan></text>`;
  s += `<line x1="-30" x2="30" y1="78" y2="78" stroke="${T.ramp[2]}" stroke-width="2"/>`;
  s += `<text x="0" y="122" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="15.5" letter-spacing="4.5" fill="${T.zacht}">BEGIN BIJ TWAALF UUR</text>`;
  s += `<text x="0" y="150" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="15.5" letter-spacing="4.5" fill="${T.zacht}">PROEF MET DE KLOK MEE</text>`;
  return `<defs>${defs}</defs>` + s;
}

function achterkant(T, logo) {
  let s = `<circle r="600" fill="${T.bg}"/><circle r="574" fill="none" stroke="${T.lijn}" stroke-width="1.6"/>`;
  s += `<text x="0" y="-418" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="15.5" letter-spacing="5.5" fill="${T.ramp[2]}">LILOU · FROMAGES</text>`;
  s += `<text x="0" y="-350" text-anchor="middle" font-family="Vonca" font-weight="300" font-size="58" fill="${T.ink}">Vijf kazen, <tspan font-style="italic" fill="${T.ramp[3]}">één route.</tspan></text>`;
  const top = -280, stap = 128;
  KAAS.forEach((k, i) => {
    const y = top + i * stap;
    s += `<line x1="-400" x2="400" y1="${y}" y2="${y}" stroke="${T.lijn}" stroke-width="1.6"/>`;
    s += `<text x="-400" y="${y + 66}" font-family="Vonca" font-weight="300" font-size="64" fill="${T.ramp[i]}">${k.n}</text>`;
    s += `<text x="-342" y="${y + 44}" font-family="Vonca" font-weight="400" font-size="31" fill="${T.ink}">${k.naam}</text>`;
    // verhaal over twee regels
    const w = k.verhaal.split(' '); let r1 = '', r2 = '';
    for (const x of w) { if ((r1 + ' ' + x).length < 58 && !r2) r1 = (r1 ? r1 + ' ' : '') + x; else r2 = (r2 ? r2 + ' ' : '') + x; }
    s += `<text x="-342" y="${y + 78}" font-family="DM Sans" font-size="20.5" fill="${T.zacht}">${r1}</text>`;
    s += `<text x="-342" y="${y + 104}" font-family="DM Sans" font-size="20.5" fill="${T.zacht}">${r2}</text>`;
  });
  s += `<line x1="-400" x2="400" y1="${top + 5 * stap}" y2="${top + 5 * stap}" stroke="${T.lijn}" stroke-width="1.6"/>`;
  s += `<image href="${logo}" x="-24" y="${top + 5 * stap + 34}" width="48" height="46"/>`;
  s += `<text x="0" y="${top + 5 * stap + 116}" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="14" letter-spacing="5" fill="${T.zacht}">LILOU — C’EST TOUT.</text>`;
  return s;
}

window.kaart = function (thema, kant, snijlijn) {
  const T = THEMA[thema], logo = thema === 'donker' ? 'logo-o-licht.png' : 'logo-o-terra.png';
  const inhoud = kant === 'voor' ? voorkant(T, logo) : achterkant(T, logo);
  const snij = snijlijn ? `<circle r="600" fill="none" stroke="#999" stroke-width="1" stroke-dasharray="6 6"/>` : '';
  return `<svg viewBox="-650 -650 1300 1300" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block">${inhoud}${snij}</svg>`;
};
