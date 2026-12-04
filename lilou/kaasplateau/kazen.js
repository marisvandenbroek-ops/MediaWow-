// Gedeelde gegevens + plattegrond voor de gasten- en teamkaart.
window.KAZEN = [
  {n:1, naam:'Red Leicester', herkomst:'Engeland · koemelk',
   gast:'Mild, licht zoet en nootachtig. Herkenbaar aan de oranje kleur.',
   tafel:'Een Engelse koemelkkaas: mild, licht zoet en nootachtig.',
   vraag:['Waarom oranje?', 'Door annatto, een natuurlijke kleurstof uit de zaden van de achiote-struik.']},
  {n:2, naam:'Morbier AOP', herkomst:'Franse Jura · rauwe koemelk',
   gast:'Smeuïg en zacht van smaak, met een streepje plantaardige kool.',
   tafel:'Smeuïge kaas van rauwe koemelk uit de Jura. Let op het donkere streepje.',
   vraag:['Wat is dat streepje?', 'Vroeger strooiden boeren as over de wrongel van de ochtend, tot de avondmelk erbij kwam. Nu is het plantaardige kool.']},
  {n:3, naam:'Testun al Barolo', herkomst:'Piemonte',
   gast:'Stevig, gerijpt onder de druivenschillen van de Nebbiolo. Fruitig.',
   tafel:'Gerijpt onder de schillen van de Nebbiolo-druif. Daardoor fruitig, met een wijnaroma.',
   vraag:['Wat betekent Testun?', 'Piëmontees dialect voor koppig. Een stevige kaas met karakter.']},
  {n:4, naam:'Langres AOP', herkomst:'Champagne · koemelk',
   gast:'Romig, met een gewassen korst en een kuiltje: la fontaine.',
   tafel:'Romige kaas met een gewassen korst. Het kuiltje bovenop heet de fontaine.',
   vraag:['Waarom dat kuiltje?', 'De kaas wordt tijdens het rijpen niet gekeerd, dus het midden zakt in. Sommigen schenken er een scheutje champagne in.']},
  {n:5, naam:'Époisses Berthaut AOP', herkomst:'Bourgogne · koemelk',
   gast:'Vol en smeuïg, gewassen met Marc de Bourgogne. De krachtigste.',
   tafel:'De krachtigste van het plateau. De korst wordt gewassen met Marc de Bourgogne.',
   vraag:['Waarom ruikt hij zo sterk?', 'De korst wordt tijdens het rijpen steeds opnieuw gewassen met marc. Dat geeft de oranje korst en het krachtige aroma.']},
];
// terracotta van licht naar vol = van mild naar krachtig
window.TINT = ['#E9C9B8','#D59A7F','#BC6644','#A23F1D','#8F2509'];

window.plattegrond = function (el, opt) {
  const R = opt.r || 100, labels = opt.labels, pad = labels ? 120 : 34;
  const S = 2 * (R + pad);
  const pos = (i, r) => { const a = (-90 + i * 72) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
  let s = `<svg viewBox="${-S/2} ${-S/2} ${S} ${S}" width="${opt.size}" height="${opt.size}" xmlns="http://www.w3.org/2000/svg">`;
  // bord
  s += `<circle r="${R}" fill="#FFFDF8" stroke="#17110E" stroke-opacity=".22" stroke-width="1"/>`;
  s += `<circle r="${R*0.86}" fill="none" stroke="#17110E" stroke-opacity=".08" stroke-width="1"/>`;
  // pijl met de klok mee
  const ra = R + 14, a0 = (-90 + 14) * Math.PI/180, a1 = (-90 + 4*72 - 10) * Math.PI/180;
  const [x0,y0] = [ra*Math.cos(a0), ra*Math.sin(a0)], [x1,y1] = [ra*Math.cos(a1), ra*Math.sin(a1)];
  s += `<path d="M${x0} ${y0} A${ra} ${ra} 0 1 1 ${x1} ${y1}" fill="none" stroke="#8F2509" stroke-width="1" stroke-dasharray="2 4" stroke-linecap="round"/>`;
  const t = a1 + Math.PI/2, h = 6;
  s += `<path d="M${x1 + h*Math.cos(t-2.6)} ${y1 + h*Math.sin(t-2.6)} L${x1} ${y1} L${x1 + h*Math.cos(t+2.6)} ${y1 + h*Math.sin(t+2.6)}" fill="none" stroke="#8F2509" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  // 12 uur markering
  s += `<text x="0" y="${-R-26}" text-anchor="middle" font-family="DM Sans" font-weight="600" font-size="7.5" letter-spacing="2" fill="#8F2509">12</text>`;
  // kazen
  KAZEN.forEach((k, i) => {
    const [x, y] = pos(i, R * 0.56), rr = R * 0.2;
    s += `<circle cx="${x}" cy="${y}" r="${rr}" fill="${TINT[i]}"/>`;
    s += `<text x="${x}" y="${y + rr*0.36}" text-anchor="middle" font-family="Vonca" font-weight="300" font-size="${rr*1.05}" fill="${i < 2 ? '#8F2509' : '#FFFDF8'}">${k.n}</text>`;
    if (labels) {
      const [lx, ly] = pos(i, R + 40), anchor = Math.abs(lx) < 8 ? 'middle' : lx > 0 ? 'start' : 'end';
      const dy = i === 0 ? -12 : 0;
      s += `<text x="${lx}" y="${ly + dy}" text-anchor="${anchor}" font-family="Vonca" font-weight="400" font-size="13" fill="#17110E">${k.naam.replace(' AOP','').replace(' Berthaut','')}</text>`;
    }
  });
  // logo in het midden
  const L = R * 0.34; s += `<image href="logo-o-terra.png" x="${-L/2}" y="${-L*0.955/2}" width="${L}" height="${L*0.955}"/>`;
  el.innerHTML = s + '</svg>';
};
window.kracht = (n) => [1,2,3,4,5].map(i => `<i style="background:${i <= n ? TINT[n-1] : 'transparent'};border-color:${TINT[n-1]}"></i>`).join('');
