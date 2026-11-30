(function () {
  "use strict";
  const KEY = "futbolTotal.career.v1";
  const DAY = new Date().toLocaleDateString("en-CA");
  const MODE_IDS = ["draft","guess","flags","memory","grid","connections","link"];
  const MODE_NAMES = {draft:"Draft",guess:"Adivina",flags:"Bandera",memory:"Memoria",grid:"Grid",connections:"Conexiones",link:"Cadena"};
  const defaults = {xp:0,level:1,streak:0,lastDay:"",dailyDay:"",dailyModes:[],dailyWins:0,totalWins:0,claimed:[]};
  let data;
  try { data = {...defaults,...JSON.parse(localStorage.getItem(KEY)||"{}")}; } catch(e) { data={...defaults}; }
  if (data.dailyDay !== DAY) { data.dailyDay=DAY; data.dailyModes=[]; data.dailyWins=0; }
  if (data.lastDay !== DAY) {
    const yesterday = new Date(Date.now()-86400000).toLocaleDateString("en-CA");
    data.streak = data.lastDay===yesterday ? data.streak+1 : 1;
    data.lastDay=DAY;
  }
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(data));}catch(e){}};
  const levelFor=x=>Math.floor(x/100)+1;
  const xpInto=x=>x%100;
  const appMode=()=>MODE_IDS.find(id=>{const el=document.getElementById("app-"+id);return el&&!el.hidden;})||"draft";
  const style=document.createElement("style");
  style.textContent=`
    .player-progress{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-left:auto;padding:8px 12px;border:1px solid rgba(123,244,164,.2);border-radius:13px;background:linear-gradient(135deg,rgba(24,78,47,.82),rgba(4,23,13,.9));min-width:210px}
    .progress-level{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;align-items:center;min-width:105px}
    .progress-level b{color:#9cffbd;font-size:.85rem}.progress-level small{color:#a5c4af;font-size:.65rem;letter-spacing:.08em}
    .progress-track{grid-column:1/-1;height:6px;border-radius:9px;background:rgba(255,255,255,.1);overflow:hidden}.progress-fill{height:100%;width:0;background:linear-gradient(90deg,#54dc8c,#f0d17b);border-radius:9px;transition:width .35s}
    .progress-stat{font-size:.75rem;color:#d6eadc;white-space:nowrap}.progress-stat strong{color:#ffe49b}
    .daily-missions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin:0 auto 18px;padding:10px 12px;max-width:1000px;border:1px solid rgba(135,220,158,.15);border-radius:13px;background:rgba(3,18,10,.55)}
    .daily-missions span{font-size:.72rem;color:#a9c7b2}.daily-missions b{color:#e9f6ec}.daily-missions .done{color:#8effb5}
    .progress-toast{position:fixed;z-index:1000;right:20px;bottom:20px;max-width:min(360px,calc(100vw - 32px));padding:14px 18px;border:1px solid rgba(255,226,151,.45);border-radius:14px;background:linear-gradient(135deg,#204d31,#091d12);color:#fff2c7;box-shadow:0 15px 45px rgba(0,0,0,.4);font-weight:800;animation:progress-in .25s ease}
    @keyframes progress-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
    @media(max-width:760px){.player-progress{margin:8px 0 0;width:100%;justify-content:space-between}.topbar{align-items:stretch}.daily-missions{margin:0 10px 14px}}
    @media(prefers-reduced-motion:reduce){.progress-fill,.progress-toast{animation:none;transition:none}}
  `;
  document.head.appendChild(style);
  const hud=document.getElementById("player-progress");
  function render(){
    data.level=levelFor(data.xp);
    hud.innerHTML='<div class="progress-level"><b>NV. '+data.level+'</b><small>'+xpInto(data.xp)+' / 100 XP</small><div class="progress-track"><div class="progress-fill" style="width:'+xpInto(data.xp)+'%"></div></div></div><span class="progress-stat">⚡ <strong>'+data.xp+'</strong> XP</span><span class="progress-stat">🔥 <strong>'+data.streak+'</strong> días</span>';
    const old=document.querySelector(".daily-missions"); if(old) old.remove();
    const missions=document.createElement("div");missions.className="daily-missions";
    const modesDone=data.dailyModes.length>=3,winsDone=data.dailyWins>=2;
    missions.innerHTML='<span>🎯 RETOS DE HOY</span><span class="'+(modesDone?'done':'')+'">'+(modesDone?'✓':'○')+' Probá 3 modos ('+Math.min(3,data.dailyModes.length)+'/3)</span><span class="'+(winsDone?'done':'')+'">'+(winsDone?'✓':'○')+' Ganá 2 desafíos ('+Math.min(2,data.dailyWins)+'/2)</span>';
    const header=document.querySelector(".topbar"); if(header&&header.nextSibling) header.parentNode.insertBefore(missions,header.nextSibling);
    else document.body.insertBefore(missions,document.body.firstChild);
  }
  function toast(message){
    const el=document.createElement("div");el.className="progress-toast";el.textContent=message;document.body.appendChild(el);
    setTimeout(()=>el.remove(),2600);
  }
  function award(amount,message){
    data.xp+=amount;save();render();toast("+"+amount+" XP · "+message);
  }
  function modeUsed(id){
    if(!MODE_IDS.includes(id)||data.dailyModes.includes(id))return;
    data.dailyModes.push(id);save();render();
    if(data.dailyModes.length===3)award(15,"¡Reto diario de explorador completado!");
  }
  document.addEventListener("click",e=>{
    const btn=e.target.closest("#mode-draft,#mode-guess,#mode-flags,#mode-memory,#mode-grid,#mode-connections,#mode-link");
    if(btn){const id=btn.id.replace("mode-","");modeUsed(id);}
  });
  const rewarded=new WeakMap();
  function inspectResult(node){
    if(!node||!node.classList||!node.classList.contains("win"))return;
    const signature=(node.textContent||"").trim();
    if(!signature||rewarded.get(node)===signature)return;
    rewarded.set(node,signature);
    data.dailyWins++;data.totalWins++;save();award(25,"¡Desafío superado!");
    if(data.dailyWins===2)award(20,"¡Completaste los retos diarios!");
    if(data.totalWins===10&&!data.claimed.includes("10wins")){data.claimed.push("10wins");award(50,"Insignia: goleador de desafíos");}
  }
  const observer=new MutationObserver(records=>{
    for(const record of records){
      const target=record.target.nodeType===1?record.target:record.target.parentElement;
      if(target&&target.matches&&target.matches(".guess-result"))inspectResult(target);
      if(target&&target.querySelectorAll)target.querySelectorAll(".guess-result.win").forEach(inspectResult);
    }
  });
  document.querySelectorAll(".guess-result").forEach(el=>observer.observe(el,{attributes:true,childList:true,characterData:true,subtree:true}));
  const resultObserver=new MutationObserver(()=>document.querySelectorAll(".guess-result").forEach(el=>{
    if(!rewarded.has(el))observer.observe(el,{attributes:true,childList:true,characterData:true,subtree:true});
    inspectResult(el);
  }));
  resultObserver.observe(document.body,{childList:true,subtree:true});
  const draftResult=document.getElementById("screen-result");
  if(draftResult){
    let seen="";
    const draftObserver=new MutationObserver(()=>{
      if(draftResult.classList.contains("active")){
        const content=(document.getElementById("result-title")?.textContent||"")+(document.getElementById("result-text")?.textContent||"");
        if(content&&content!==seen){seen=content;if(/campe[oó]n|victoria|ganaste|clasificad/i.test(content.toLowerCase())){data.dailyWins++;data.totalWins++;save();award(25,"¡Torneo completado!");}}
      }
    });
    draftObserver.observe(draftResult,{attributes:true,childList:true,subtree:true,characterData:true});
  }
  save();render();
})();