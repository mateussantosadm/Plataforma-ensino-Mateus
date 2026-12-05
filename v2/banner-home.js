/* Scope: home banner only. No changes to accounts, content, study or sync. */
(() => {
  'use strict';
  const root=document.documentElement;
  const ownScript=document.currentScript;
  const base=new URL('./assets/',ownScript ? ownScript.src : document.baseURI);
  const ns='http://www.w3.org/2000/svg';
  const artFor={masculino:{file:'banner-blue.webp',x:801,y:471,tint:'#071b29'},feminino:{file:'banner-rose.webp',x:828,y:485,tint:'#270514'}};
  let queued=false, seq=0;
  function refresh(){
    queued=false;
    const hero=document.querySelector('#app .hero.hero-multi.visual-hero[data-visual-art="home"]');
    if(!hero)return;
    const theme=root.dataset.visual;
    const cfg=artFor[theme];
    const existing=hero.querySelector(':scope > .banner-home-art');
    if(root.dataset.theme!=='dark'||root.dataset.screen!=='home'||!cfg){existing?.remove();hero.classList.remove('banner-photo-ready');return;}
    if(existing?.dataset.theme===theme)return;
    existing?.remove();hero.classList.remove('banner-photo-ready');
    const svg=document.createElementNS(ns,'svg');
    const id='banner-home-'+(++seq);
    svg.classList.add('banner-home-art');svg.dataset.theme=theme;
    svg.setAttribute('viewBox','0 0 1439 810');svg.setAttribute('preserveAspectRatio','xMidYMax slice');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    svg.innerHTML=`<defs>
      <linearGradient id="${id}-shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${cfg.tint}" stop-opacity=".83"/><stop offset=".30" stop-color="${cfg.tint}" stop-opacity=".63"/><stop offset=".47" stop-color="${cfg.tint}" stop-opacity=".30"/><stop offset=".66" stop-color="${cfg.tint}" stop-opacity="0"/></linearGradient>
      <linearGradient id="${id}-vapor" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff7e9" stop-opacity=".12"/><stop offset=".34" stop-color="#fff9f2" stop-opacity=".47"/><stop offset=".70" stop-color="#fff9f2" stop-opacity=".24"/><stop offset="1" stop-color="#fff9f2" stop-opacity="0"/></linearGradient>
      <filter id="${id}-soft" x="-90%" y="-40%" width="280%" height="180%"><feGaussianBlur stdDeviation="3.5"/></filter>
      <filter id="${id}-wisps" x="-90%" y="-40%" width="280%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".026 .012" numOctaves="2" seed="9" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="14" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.4"/></filter>
    </defs>
    <image width="1439" height="810" preserveAspectRatio="none"/>
    <rect width="1439" height="810" fill="url(#${id}-shade)"/>
    <g transform="translate(${cfg.x} ${cfg.y})" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="url(#${id}-vapor)">
      <g class="coffee-wisp"><path d="M-10 0 C-27 -29 28 -42 10 -67 S-24 -99 -8 -128 S34 -152 12 -183" stroke-width="21" filter="url(#${id}-soft)"/><path d="M-9 0 C-25 -30 26 -46 7 -68 S-22 -101 -9 -127 S33 -153 13 -184" stroke-width="7" filter="url(#${id}-wisps)"/></g>
      <g class="coffee-wisp"><path d="M7 0 C29 -28 -25 -48 -8 -77 S22 -108 7 -132 S-28 -154 -15 -184" stroke-width="23" filter="url(#${id}-soft)"/><path d="M9 0 C26 -30 -24 -49 -6 -76 S22 -109 7 -133 S-27 -155 -14 -183" stroke-width="8" filter="url(#${id}-wisps)"/></g>
      <g class="coffee-wisp"><path d="M-2 0 C-16 -31 23 -56 1 -89 S-19 -111 1 -149 S20 -171 9 -195" stroke-width="18" filter="url(#${id}-soft)"/><path d="M-2 0 C-16 -32 21 -56 0 -89 S-18 -114 1 -149 S18 -170 9 -194" stroke-width="6" filter="url(#${id}-wisps)"/></g>
    </g>`;
    const image=svg.querySelector('image');
    const url=new URL(cfg.file,base).href;
    image.setAttribute('href',url);
    // The fallback remains readable until the actual photo loads.
    const probe=new Image();probe.onload=()=>{if(svg.isConnected&&root.dataset.visual===theme&&root.dataset.theme==='dark'&&root.dataset.screen==='home')hero.classList.add('banner-photo-ready');};
    probe.onerror=()=>{if(svg.isConnected)hero.classList.remove('banner-photo-ready');};
    hero.prepend(svg);probe.src=url;
  }
  function schedule(){if(!queued){queued=true;queueMicrotask(refresh);}}
  function start(){
    const app=document.getElementById('app');if(!app)return;
    new MutationObserver(schedule).observe(app,{childList:true,subtree:true});
    new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['data-visual','data-theme','data-screen']});
    schedule();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
