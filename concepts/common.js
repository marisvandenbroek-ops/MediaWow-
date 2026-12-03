// Scroll-gestuurde animaties (deterministisch, ook goed op te nemen)
(function(){
  const els=[...document.querySelectorAll('[data-r]')];
  const par=[...document.querySelectorAll('[data-p]')];
  function tick(){
    const vh=innerHeight;
    const intro=window.__intro!==undefined?window.__intro:1;
    document.documentElement.style.setProperty('--intro',intro);
    els.forEach(e=>{const r=e.getBoundingClientRect();const k=Math.min(1,Math.max(0,(vh*0.95-r.top)/(vh*0.35)));e.style.setProperty('--k',e.dataset.r==='intro'?intro:k)});
    par.forEach(e=>{const r=e.getBoundingClientRect();const c=(r.top+r.height/2-vh/2)/vh;e.style.transform=`translateY(${c*parseFloat(e.dataset.p)}px) scale(${e.dataset.s||1})`});
    document.querySelectorAll('[data-m]').forEach(e=>e.style.transform=`translateX(${-(scrollY*parseFloat(e.dataset.m))%1000}px)`);
    requestAnimationFrame(tick)}
  window.__render=tick; tick();
})();
