(function(){
  const vhF=()=>innerHeight;
  const els=[...document.querySelectorAll('[data-r]')], par=[...document.querySelectorAll('[data-p]')], mq=[...document.querySelectorAll('[data-m]')];
  function tick(){
    const vh=vhF(); const intro=window.__intro!==undefined?window.__intro:1;
    document.documentElement.style.setProperty('--intro',intro);
    for(const e of els){const r=e.getBoundingClientRect();const k=Math.min(1,Math.max(0,(vh*0.98-r.top)/(vh*0.3)));e.style.setProperty('--k',e.dataset.r==='intro'?intro:Math.max(.35,k))}
    for(const e of par){const r=e.getBoundingClientRect();const c=(r.top+r.height/2-vh/2)/vh;e.style.transform=`translateY(${c*parseFloat(e.dataset.p)}px)`}
    for(const e of mq){e.style.transform=`translateX(${-((scrollY*parseFloat(e.dataset.m))%600)}px)`}
    requestAnimationFrame(tick)}
  tick();
  const btn=document.querySelector('.menu-btn'), panel=document.querySelector('.menu-panel');
  if(btn&&panel){btn.addEventListener('click',()=>{const o=panel.classList.toggle('open');btn.setAttribute('aria-expanded',o);btn.textContent=o?'Sluit':'Menu'});
    panel.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{panel.classList.remove('open');btn.textContent='Menu'}))}
  document.querySelectorAll('form').forEach(f=>f.addEventListener('submit',ev=>{ev.preventDefault();const m=f.querySelector('.ok');if(m){m.hidden=false;m.textContent=f.dataset.ok||'Dank je! Dit is een conceptwebsite, er is niets verstuurd.'}}));
})();
