(function () {
  "use strict";
  const KEY="futbolTotal.career.v1";
  const MODES=["draft","guess","flags","memory","grid","connections","link"];
  const LABELS={draft:"Draft",guess:"Adivina el jugador",flags:"Bandera Mystery",memory:"Memoria",grid:"Grid Mundialista",connections:"Conexiones",link:"Cadena Mundialista"};
  const defaults={xp:0,streak:0,lastDay:"",dailyDay:"",dailyModes:[],dailyWins:0,totalWins:0,totalGames:0,modeWins:{},claimed:[],weeklyWins:0,weekKey:""};
  let data;
  try{data={...defaults,...JSON.parse(localStorage.getItem(KEY)||"{}")};}catch(e){data={...defaults};}
  data.modeWins=data.modeWins||{};data.claimed=data.claimed||[];data.dailyModes=data.dailyModes||[];
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const today=()=>dateKey(new Date());
  const mondayKey=()=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return dateKey(d);};
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(data));}catch(e){}};
  const level=()=>Math.floor(data.xp/100)+1;
  const rank=()=>{const n=level();if(n>=30)return"Leyenda";if(n>=20)return"Ídolo";if(n>=12)return"Estrella";if(n>=6)return"Profesional";return"Aficionado";};
  function syncPeriod(){
    const d=today();
    if(data.dailyDay!==d){data.dailyDay=d;data.dailyModes=[];data.dailyWins=0;}
    const w=mondayKey();if(data.weekKey!==w){data.weekKey=w;data.weeklyWins=0;}
  }
  function registerActivity(){
    const d=today();
    if(data.lastDay!==d){
      const prev=new Date();prev.setDate(prev.getDate()-1);
      data.streak=data.lastDay===dateKey(prev)?data.streak+1:1;
      data.lastDay=d;
    }
    syncPeriod();save();
  }
  const style=document.createElement("style");
  style.textContent=`
    .player-progress{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-left:auto;padding:8px 12px;border:1px solid rgba(123,244,164,.2);border-radius:13px;background:linear-gradient(135deg,rgba(24,78,47,.82),rgba(4,23,13,.9));min-width:220px}
    .progress-level{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;align-items:center;min-width:105px}.progress-level b{color:#9cffbd;font-size:.85rem}.progress-level small{color:#a5c4af;font-size:.65rem;letter-spacing:.08em}
    .progress-track{grid-column:1/-1;height:6px;border-radius:9px;background:rgba(255,255,255,.1);overflow:hidden}.progress-fill{height:100%;background:linear-gradient(90deg,#54dc8c,#f0d17b);border-radius:9px;transition:width .35s}
    .progress-stat{font-size:.75rem;color:#d6eadc;white-space:nowrap}.progress-stat strong{color:#ffe49b}
    .progress-profile-btn{border:1px solid rgba(255,220,130,.35);border-radius:9px;padding:7px 9px;background:#173d29;color:#ffe49b;font-weight:800;cursor:pointer}
    .daily-missions{display:flex;gap:9px;flex-wrap:wrap;justify-content:center;margin:0 auto 18px;padding:10px 12px;max-width:1000px;border:1px solid rgba(135,220,158,.15);border-radius:13px;background:rgba(3,18,10,.65)}
    .daily-missions span{font-size:.72rem;color:#a9c7b2}.daily-missions .done{color:#8effb5}
    .progress-toast{position:fixed;z-index:1000;right:20px;bottom:20px;max-width:min(360px,calc(100vw - 32px));padding:14px 18px;border:1px solid rgba(255,226,151,.45);border-radius:14px;background:linear-gradient(135deg,#204d31,#091d12);color:#fff2c7;box-shadow:0 15px 45px rgba(0,0,0,.4);font-weight:800;animation:progress-in .25s ease}
    .career-backdrop{position:fixed;inset:0;z-index:999;background:rgba(0,8,4,.82);display:grid;place-items:center;padding:18px}.career-panel{width:min(720px,100%);max-height:85vh;overflow:auto;padding:24px;border:1px solid rgba(138,224,158,.28);border-radius:20px;background:linear-gradient(145deg,#102d1d,#06150d);color:#e9f6ec;box-shadow:0 25px 90px #0009}
    .career-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.career-close{border:0;background:#254a33;color:white;border-radius:9px;padding:8px 12px;cursor:pointer}.career-rank{color:#ffe49b;font-size:1.1rem;font-weight:900}.career-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0}.career-stat{padding:14px;border-radius:12px;background:#ffffff0b;border:1px solid #ffffff14}.career-stat b{display:block;font-size:1.4rem;color:#9cffbd}.career-stat small{color:#a8c5b0}.career-badges{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:9px;margin-top:12px}.career-badge{padding:12px;border-radius:12px;background:#ffffff0b;border:1px solid #ffffff16}.career-badge.locked{opacity:.42;filter:grayscale(1)}.career-badge b{display:block;margin:5px 0;color:#ffe49b}.career-next{padding:13px;border-radius:12px;background:#173b27;margin-top:16px;color:#d5eadb}
    @keyframes progress-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
    @media(max-width:760px){.player-progress{margin:8px 0 0;width:100%;justify-content:space-between}.topbar{align-items:stretch}.daily-missions{margin:0 10px 14px}.career-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(prefers-reduced-motion:reduce){.progress-fill,.progress-toast{animation:none;transition:none}}
  `;
  document.head.appendChild(style);
  const hud=document.getElementById("player-progress");
  function toast(message){const el=document.createElement("div");el.className="progress-toast";el.textContent=message;document.body.appendChild(el);setTimeout(()=>el.remove(),2800);}
  function badgeList(){
    return [
      ["first","🥇","Debutante","Ganá tu primer desafío",data.totalWins>=1],
      ["wins10","🏆","Goleador","Gan 10 desafíos",data.totalWins>=10],
      ["wins50","👑","Leyenda del área","Gan 50 desafíos",data.totalWins>=50],
      ["streak3","🔥","En racha","Jugá 3 días diferentes",data.streak>=3],
      ["streak7","⚡","Imparable","Jugá 7 días diferentes",data.streak>=7],
      ["modes7","🎮","Todoterreno","Probá los 7 modos",MODES.every(m=>data.modeWins[m]>0)],
      ["level10","⭐","Figura","Alcanzá el nivel 10",level()>=10],
      ["level25","💎","Ídolo mundial","Alcanzá el nivel 25",level()>=25]
    ];
  }
  function render(){
    if(!hud)return;
    const into=data.xp%100;
    hud.innerHTML='<div class="progress-level"><b>NV. '+level()+'</b><small>'+into+' / 100 XP</small><div class="progress-track"><div class="progress-fill" style="width:'+into+'%"></div></div></div><span class="progress-stat">⚡ <strong>'+data.xp+'</strong> XP</span><span class="progress-stat">🔥 <strong>'+data.streak+'</strong></span><button class="progress-profile-btn" id="career-open" type="button">Mi carrera</button>';
    const old=document.querySelector(".daily-missions");if(old)old.remove();
    const missions=document.createElement("div");missions.className="daily-missions";
    const a=data.dailyModes.length>=3,b=data.dailyWins>=2,c=data.weeklyWins>=10;
    missions.innerHTML='<span>🎯 RETOS</span><span class="'+(a?"done":"")+'">'+(a?"✓":"○")+' Explorador '+Math.min(3,data.dailyModes.length)+'/3 modos · +15 XP</span><span class="'+(b?"done":"")+'">'+(b?"✓":"○")+' Doble victoria '+Math.min(2,data.dailyWins)+'/2 · +20 XP</span><span class="'+(c?"done":"")+'">'+(c?"✓":"○")+' Semana '+Math.min(10,data.weeklyWins)+'/10 victorias</span>';
    const header=document.querySelector(".topbar");if(header&&header.nextSibling)header.parentNode.insertBefore(missions,header.nextSibling);
  }
  function openCareer(){
    const backdrop=document.createElement("div");backdrop.className="career-backdrop";backdrop.setAttribute("role","dialog");backdrop.setAttribute("aria-modal","true");backdrop.setAttribute("aria-label","Mi carrera");
    const badges=badgeList();const unlocked=badges.filter(b=>b[4]).length;
    const next=100-(data.xp%100);
    backdrop.innerHTML='<section class="career-panel"><div class="career-head"><div><div class="eyebrow">FÚTBOL TOTAL · PERFIL</div><h2>Mi carrera</h2><div class="career-rank">'+rank()+' · Nivel '+level()+'</div></div><button class="career-close" type="button" aria-label="Cerrar">✕</button></div><div class="career-grid"><div class="career-stat"><b>'+data.xp+'</b><small>XP acumulados</small></div><div class="career-stat"><b>'+data.totalWins+'</b><small>Desafíos ganados</small></div><div class="career-stat"><b>'+data.streak+'</b><small>Días de racha</small></div><div class="career-stat"><b>'+data.totalGames+'</b><small>Victorias registradas</small></div><div class="career-stat"><b>'+unlocked+'/'+badges.length+'</b><small>Insignias</small></div><div class="career-stat"><b>'+data.weeklyWins+'/10</b><small>Reto semanal</small></div></div><h3>Vitrina de insignias</h3><div class="career-badges">'+badges.map(b=>'<div class="career-badge '+(b[4]?"":"locked")+'"><span>'+b[1]+'</span><b>'+b[2]+'</b><small>'+b[3]+'</small></div>').join("")+'</div><div class="career-next">🚀 Te faltan <strong>'+next+' XP</strong> para el próximo nivel. Las insignias se desbloquean jugando y mejorando tus marcas.</div></section>';
    document.body.appendChild(backdrop);
    const close=()=>backdrop.remove();backdrop.querySelector(".career-close").addEventListener("click",close);backdrop.addEventListener("click",e=>{if(e.target===backdrop)close();});document.addEventListener("keydown",function esc(e){if(e.key==="Escape"){close();document.removeEventListener("keydown",esc);}});
  }
  document.addEventListener("click",e=>{
    if(e.target.closest("#career-open"))openCareer();
    const btn=e.target.closest("#mode-draft,#mode-guess,#mode-flags,#mode-memory,#mode-grid,#mode-connections,#mode-link,#mode-nations,#mode-penalties,#mode-arena");
    if(btn){registerActivity();const id=btn.id.replace("mode-","");if(!data.dailyModes.includes(id)){data.dailyModes.push(id);save();if(data.dailyModes.length===3){award(15,"¡Reto Explorador completado!");return;}}render();}
  });
  function award(amount,message){const oldLevel=level();data.xp+=amount;save();render();toast("+"+amount+" XP · "+message);if(level()>oldLevel)setTimeout(()=>toast("🎉 ¡Subiste al nivel "+level()+"!"),450);}
  const rewarded=new WeakMap();
  function recordWin(node,kind){
    const signature=(node.textContent||"").trim();
    if(!signature||rewarded.get(node)===signature)return;
    rewarded.set(node,signature);registerActivity();data.totalWins++;data.dailyWins++;data.weeklyWins++;data.totalGames++;
    data.modeWins[kind]=(data.modeWins[kind]||0)+1;save();
    const dailyBonus=data.dailyWins===2?20:0,weeklyBonus=data.weeklyWins===10?40:0;
    award(20+(dailyBonus?dailyBonus:0)+(weeklyBonus?weeklyBonus:0),"¡Desafío superado!"+(dailyBonus?" Reto diario completado.":"")+(weeklyBonus?" Reto semanal completado.":""));
    const newBadges=badgeList().filter(b=>b[4]&&!data.claimed.includes(b[0]));
    newBadges.forEach(b=>{data.claimed.push(b[0]);save();award(30,"Insignia desbloqueada: "+b[2]);});
    if(data.dailyWins===2&&!document.querySelector(".daily-missions .done"))render();
  }
  const seenDraft={value:""};
  function scan(){
    document.querySelectorAll(".guess-result.win").forEach(node=>{
      const app=MODES.concat(["nations","penalties","arena"]).find(m=>{const el=document.getElementById("app-"+m);return el&&!el.hidden;})||"guess";
      recordWin(node,app);
    });
    const result=document.getElementById("screen-result"),title=document.getElementById("result-title");
    if(result&&result.classList.contains("active")&&title&&title.classList.contains("win")){
      const sig=(title.textContent||"")+(document.getElementById("result-text")?.textContent||"");
      if(sig&&sig!==seenDraft.value){seenDraft.value=sig;registerActivity();data.totalWins++;data.dailyWins++;data.weeklyWins++;data.totalGames++;data.modeWins.draft=(data.modeWins.draft||0)+1;save();award(80,"¡Campeón del Mundial!");}
    }
  }
  const observer=new MutationObserver(scan);observer.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true,attributeFilter:["class"]});
  syncPeriod();save();render();scan();
})();