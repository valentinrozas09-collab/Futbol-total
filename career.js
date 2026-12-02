(function(){
"use strict";
/*
 * Modo Carrera de jugador.
 * Mecánicas: entrenamiento/descanso, objetivos de temporada, ascensos, eventos de decisión,
 * personalidad, competencia por el puesto (rival), objetivos del entrenador, lesiones y recuperación,
 * representante, ofertas de clubes (mercado de pases) y premios individuales.
 * Los clubes, rivales y ligas son ficticios. Las carreras guardadas antes de estas mecánicas
 * se migran con valores por defecto (personalidad "Tranquilo", rival y objetivo nuevos).
 */
const KEY="futbolTotal.playerCareer.v1";
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const rnd=a=>a[Math.floor(Math.random()*a.length)];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const POS={Delantero:["Definición","Ritmo","Regate","Pase","Físico"],Extremo:["Ritmo","Regate","Definición","Pase","Físico"],Mediocampista:["Pase","Regate","Físico","Definición","Ritmo"],Defensor:["Defensa","Físico","Pase","Ritmo","Regate"],Arquero:["Reflejos","Atajada","Saque","Físico","Juego aéreo"]};
const CLUBS=["Atlético del Sur","Deportivo Barrial","Unión del Parque","Sportivo Central","Juventud FC","Estrella del Oeste","Racing del Puerto","Club Social Ribera","Defensores del Valle","Atlético Bahía","Real Pampa","Sporting Andino","Gimnasia del Norte","Ferro del Llano","Deportivo Costa Azul","Independiente del Cerro","Talleres de la Sierra","Olimpo del Río"];
const LEAGUES=["Primera D","Primera C","Primera B","Primera Nacional","Primera"];
const LEAGUE_OVR=[58,63,68,73,78];          // nivel medio de cada categoría
const LEAGUE_SALARY=[500,900,1500,2600,4500];// salario base por temporada
const MONTHS=["Agosto","Septiembre","Octubre","Noviembre","Diciembre","Enero","Febrero","Marzo","Abril","Mayo"];
const TRANSFER_WINDOW=4;                     // el representante puede buscar club hasta el mes 4
const FIRST=["Bruno","Tomás","Iván","Matías","Nahuel","Franco","Joaquín","Lucas","Facundo","Gael","Thiago","Santino","Emiliano","Ramiro"];
const LAST=["Ferreyra","Acosta","Medina","Quiroga","Benítez","Ledesma","Sosa","Ojeda","Correa","Vera","Paredes","Funes","Godoy","Arias"];
const PERSONALITIES={
 Profesional:{icon:"🧠",desc:"Entrena mejor y se lesiona menos.",trainCost:12,injury:.6,xp:1,rep:1,varMult:1,neg:1,pos:1},
 Ambicioso:{icon:"🔥",desc:"Gana más experiencia y reputación, y recibe más ofertas. Le duele más el banco.",trainCost:15,injury:1,xp:1.2,rep:1.4,varMult:1,neg:1.1,pos:1},
 Tranquilo:{icon:"🌿",desc:"Las malas noticias le afectan menos.",trainCost:15,injury:1,xp:1,rep:1,varMult:.85,neg:.6,pos:1},
 Conflictivo:{icon:"⚡",desc:"Partidos más extremos y relación tensa con el DT.",trainCost:15,injury:1.2,xp:1,rep:.9,varMult:1.35,neg:1.5,pos:.8}
};
const INJURIES=["Distensión muscular","Esguince de tobillo","Sobrecarga en el isquiotibial","Golpe en la rodilla","Contractura lumbar"];
const defaults=()=>({name:"",country:"Argentina",position:"Delantero",age:17,club:"",league:"Primera D",season:1,month:0,ovr:58,potential:84,energy:90,confidence:62,morale:70,money:1200,goals:0,assists:0,apps:0,wins:0,trophies:0,awards:0,careerXP:0,reputation:10,seasonStart:{apps:0,goals:0,assists:0,wins:0,starts:0},matchPrep:{trained:false,rested:false},history:[],stats:{Ritmo:58,Definición:60,Regate:58,Pase:55,Físico:57,Defensa:42,Reflejos:55,Atajada:55,Saque:55,"Juego aéreo":52},lastEvent:"",retired:false,
 personality:"Tranquilo",starts:0,injury:null,injuriesSeason:0,rival:null,coachGoal:null,salary:500,agentUsedSeason:0,offers:[],awardsList:[]});
const avg=p=>{const keys=POS[p.position]||POS.Delantero;return Math.round(keys.reduce((n,k)=>n+(p.stats[k]||50),0)/keys.length);};
const leagueIdx=p=>Math.max(0,LEAGUES.indexOf(p.league));
const pers=p=>PERSONALITIES[p.personality]||PERSONALITIES.Tranquilo;
function newRival(p,bias){return{name:rnd(FIRST)+" "+rnd(LAST),ovr:clamp(p.ovr+(bias===undefined?Math.round(Math.random()*4-1):bias),50,90)};}
function coachGoalFor(p){
 const attacker=p.position==="Delantero"||p.position==="Extremo";
 const pool=[
  {id:"rating",text:"Promedio de calificación de 6.8 o más (mínimo 4 partidos)",target:6.8},
  {id:"starts",text:"Ser titular en 6 fechas",target:6},
  attacker?{id:"goals",text:"Convertir 4 goles",target:4}:p.position==="Mediocampista"?{id:"contrib",text:"Sumar 3 entre goles y asistencias",target:3}:{id:"wins",text:"Conseguir 4 victorias",target:4},
  {id:"fitness",text:"Terminar la temporada sin lesiones",target:0}
 ];
 return rnd(pool);
}
function migrate(p){
 const d=defaults();
 const out={...d,...p};
 out.careerXP=p.careerXP||0;out.reputation=p.reputation||10;
 out.history=Array.isArray(p.history)?p.history:[];
 out.matchPrep=p.matchPrep||{trained:false,rested:false};
 out.seasonStart={starts:0,...(p.seasonStart||{apps:p.apps||0,goals:p.goals||0,assists:p.assists||0,wins:p.wins||0})};
 if(!PERSONALITIES[out.personality])out.personality="Tranquilo";
 if(!out.rival)out.rival=newRival(out);
 if(!out.coachGoal)out.coachGoal=coachGoalFor(out);
 if(!out.salary||out.salary<400)out.salary=Math.max(400,(out.ovr||58)*18);
 out.offers=Array.isArray(out.offers)?out.offers:[];
 out.awardsList=Array.isArray(out.awardsList)?out.awardsList:[];
 return out;
}
let slots=[];try{slots=JSON.parse(localStorage.getItem(KEY)||"[]");if(!Array.isArray(slots))slots=[];}catch(e){slots=[];}
slots=slots.map(migrate);
let current=-1;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(slots));}catch(e){}};
const player=()=>slots[current];
function setView(html){$("career-content").innerHTML=html;}

// ---------------------------------------------------------------- Cálculos de temporada
function seasonHistory(p){return p.history.filter(h=>h.season===p.season&&!h.injured&&!h.benched);}
function seasonAvg(p){const h=seasonHistory(p);return h.length?h.reduce((n,x)=>n+x.rating,0)/h.length:0;}
function seasonNumbers(p){const b=p.seasonStart||{};return{played:p.apps-(b.apps||0),goals:p.goals-(b.goals||0),assists:p.assists-(b.assists||0),wins:p.wins-(b.wins||0),starts:p.starts-(b.starts||0)};}
function coachGoalProgress(p){
 const g=p.coachGoal,s=seasonNumbers(p);if(!g)return{v:0,done:false,label:""};
 if(g.id==="rating"){const a=seasonAvg(p),n=seasonHistory(p).length;return{v:a,done:n>=4&&a>=g.target,label:(n?a.toFixed(2):"—")+" en "+n+" partido(s)"};}
 if(g.id==="starts")return{v:s.starts,done:s.starts>=g.target,label:s.starts+"/"+g.target};
 if(g.id==="goals")return{v:s.goals,done:s.goals>=g.target,label:s.goals+"/"+g.target};
 if(g.id==="contrib")return{v:s.goals+s.assists,done:s.goals+s.assists>=g.target,label:(s.goals+s.assists)+"/"+g.target};
 if(g.id==="wins")return{v:s.wins,done:s.wins>=g.target,label:s.wins+"/"+g.target};
 if(g.id==="fitness")return{v:p.injuriesSeason,done:!p.injuriesSeason,label:p.injuriesSeason?"Te lesionaste":"Sin lesiones por ahora"};
 return{v:0,done:false,label:""};
}
// Titularidad: compite tu OVR (más la confianza del DT) contra el de tu rival por el puesto.
function isStarter(p){if(p.injury)return false;return p.ovr+(p.confidence-50)/10>=p.rival.ovr;}

// ---------------------------------------------------------------- Pantallas
function startScreen(){
 const cards=slots.map((p,i)=>'<div class="pc-slot-wrap"><button class="pc-slot" data-slot="'+i+'"><span class="pc-slot-top">CARRERA '+(i+1)+' · '+pers(p).icon+' '+esc(p.personality)+(p.retired?' · RETIRADO':'')+'</span><b>'+esc(p.name||"Jugador")+'</b><small>'+esc(p.club)+' · '+esc(p.league)+'</small><strong>OVR '+p.ovr+'</strong></button><button class="pc-slot-delete" type="button" data-delete="'+i+'" aria-label="Eliminar la carrera de '+esc(p.name||"Jugador")+'">🗑 Eliminar</button></div>').join("");
 setView('<div class="pc-hero"><span class="pc-kicker">TU HISTORIA · TU CAMINO</span><h2>De promesa a leyenda</h2><p>Empezá en el ascenso, peleá el puesto, cumplí con el DT y elegí bien tus ofertas.</p><div class="pc-slot-grid">'+cards+'</div><button class="btn btn-primary" id="pc-create" '+(slots.length>=3?'disabled':'')+'>＋ Crear futbolista '+(slots.length>=3?'(3/3)':'')+'</button><p class="pc-muted">Hasta 3 carreras guardadas en este dispositivo.</p></div>');
 $("pc-create")?.addEventListener("click",createForm);
 document.querySelectorAll("[data-slot]").forEach(b=>b.addEventListener("click",()=>{current=Number(b.dataset.slot);dashboard();}));
 document.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteCareer(Number(b.dataset.delete))));
}
// Elimina una carrera guardada (pide confirmación: no se puede deshacer).
function deleteCareer(i){
 const p=slots[i];if(!p)return;
 if(!confirm("¿Eliminar la carrera de "+(p.name||"Jugador")+"?\n\nSe borra todo su progreso (temporadas, estadísticas y premios) y no se puede recuperar."))return;
 slots.splice(i,1);current=-1;save();toast("Carrera de "+(p.name||"Jugador")+" eliminada.");startScreen();
}
function createForm(){
 const persOpts=Object.keys(PERSONALITIES).map(k=>'<option value="'+k+'">'+PERSONALITIES[k].icon+' '+k+'</option>').join("");
 setView('<div class="pc-create"><span class="pc-kicker">NUEVO CONTRATO · 01</span><h2>Creá tu futbolista</h2><div class="pc-form-grid"><label>Nombre del jugador<input id="pc-name" maxlength="22" placeholder="Ej. Lautaro Gómez"></label><label>Nacionalidad<select id="pc-country"><option>Argentina</option><option>Uruguay</option><option>Brasil</option><option>Chile</option><option>Colombia</option><option>España</option><option>Francia</option><option>Inglaterra</option><option>Italia</option><option>Alemania</option></select></label><label>Posición<select id="pc-position"><option>Delantero</option><option>Extremo</option><option>Mediocampista</option><option>Defensor</option><option>Arquero</option></select></label><label>Edad inicial<select id="pc-age"><option>16</option><option selected>17</option><option>18</option><option>19</option></select></label><label>Personalidad<select id="pc-pers">'+persOpts+'</select></label><div class="pc-pers-desc" id="pc-pers-desc"></div></div><div class="pc-create-note"><b>Tu primer desafío</b><p>Vas a comenzar en Primera D con una valoración inicial de 58. Vas a tener un rival por el puesto y un objetivo del entrenador cada temporada.</p></div><button class="btn btn-primary" id="pc-sign">Firmar primer contrato →</button><button class="btn btn-quiet" id="pc-back">Volver</button></div>');
 const showDesc=()=>{$("pc-pers-desc").textContent=PERSONALITIES[$("pc-pers").value].desc;};
 $("pc-pers").onchange=showDesc;showDesc();
 $("pc-back").onclick=startScreen;
 $("pc-sign").onclick=()=>{
  const name=$("pc-name").value.trim();if(!name){$("pc-name").focus();return;}
  const p=defaults();p.name=name;p.country=$("pc-country").value;p.position=$("pc-position").value;p.age=Number($("pc-age").value);p.personality=$("pc-pers").value;p.club=rnd(CLUBS);
  p.stats={...p.stats};if(p.position==="Delantero"){p.stats.Definición=64;p.stats.Ritmo=61;}if(p.position==="Arquero"){p.stats.Reflejos=63;p.stats.Atajada=62;}
  p.ovr=avg(p);p.salary=LEAGUE_SALARY[0];p.rival=newRival(p,1);p.coachGoal=coachGoalFor(p);p.seasonStart={apps:0,goals:0,assists:0,wins:0,starts:0};
  slots.push(p);current=slots.length-1;save();dashboard();
 };
}
function agentAdvice(p){
 const s=seasonNumbers(p),cg=coachGoalProgress(p);
 if(p.injury)return"Hacé la recuperación completa. Volver antes de tiempo solo te expone a recaer.";
 if(p.energy<35)return"Estás con poca energía: descansá antes de la próxima fecha o vas a arriesgar una lesión.";
 if(!isStarter(p))return p.rival.name+" (OVR "+p.rival.ovr+") te está ganando el puesto. Entrená tus atributos principales y cuidá la confianza del DT.";
 if(!cg.done&&p.month>=5)return"El DT espera: «"+p.coachGoal.text+"». Todavía no lo cumpliste.";
 if(p.month<=TRANSFER_WINDOW&&p.agentUsedSeason!==p.season&&(seasonAvg(p)>=7||p.reputation>=35))return"Hay clubes mirándote. Si querés, salgo a buscarte ofertas mientras el mercado esté abierto.";
 if(s.played>=3&&seasonAvg(p)>=7)return"Venís muy bien. Si mantenés este nivel, al cierre te van a llover propuestas.";
 return"Paso a paso. Sumá minutos, cuidá el físico y cumplí con el DT: el resto llega solo.";
}
function dashboard(){
 const p=player();if(!p)return startScreen();
 const keys=POS[p.position]||POS.Delantero;
 const statCards=keys.map(k=>'<div class="pc-stat"><span>'+esc(k)+'</span><b>'+p.stats[k]+'</b><i><em style="width:'+p.stats[k]+'%"></em></i></div>').join("");
 const next=MONTHS[p.month]||"Fin de temporada",seasonDone=p.month>=10;
 const s=seasonNumbers(p);
 const goals=[{name:"Sumá minutos",desc:"Jugá 5 partidos esta temporada",v:s.played,target:5,reward:120},{name:"Goleador",desc:"Convertí 3 goles",v:s.goals,target:3,reward:160},{name:"Jugador de equipo",desc:"Dá 2 asistencias",v:s.assists,target:2,reward:130},{name:"Mentalidad ganadora",desc:"Conseguí 3 victorias",v:s.wins,target:3,reward:150}];
 const goalCards=goals.map(g=>'<div class="pc-quest '+(g.v>=g.target?'is-done':'')+'"><div class="pc-quest-icon">'+(g.v>=g.target?'✓':'★')+'</div><div class="pc-quest-info"><b>'+g.name+'</b><small>'+g.desc+'</small><i><em style="width:'+Math.min(100,g.v/g.target*100)+'%"></em></i></div><strong>'+(g.v>=g.target?'COMPLETO':'+'+g.reward+' XP')+'</strong></div>').join("");
 const xp=p.careerXP||0,level=1+Math.floor(xp/500),xpIn=xp%500;
 const retired=!!p.retired,prep=p.matchPrep||(p.matchPrep={trained:false,rested:false});
 const starter=isStarter(p),cg=coachGoalProgress(p);
 const status=p.injury?'<span class="pc-chip is-injured">🩹 Lesionado · '+p.injury.months+' fecha(s)</span>':starter?'<span class="pc-chip is-starter">✅ Titular</span>':'<span class="pc-chip is-bench">🪑 Suplente</span>';
 const myScore=p.ovr+(p.confidence-50)/10;
 const duel='<div class="pc-duel"><div><small>VOS</small><b>'+esc(p.name)+'</b><strong>'+myScore.toFixed(1)+'</strong><em>OVR '+p.ovr+' + confianza DT</em></div><span class="pc-duel-vs">VS</span><div><small>RIVAL</small><b>'+esc(p.rival.name)+'</b><strong>'+p.rival.ovr+'</strong><em>OVR</em></div></div>';
 const market=p.month<=TRANSFER_WINDOW&&p.agentUsedSeason!==p.season&&!retired;
 const pendingOffers=p.offers&&p.offers.length;
 const awards=(p.awardsList||[]).slice(-6).reverse().map(a=>'<span class="pc-award">🏅 '+esc(a.name)+' <small>T'+a.season+'</small></span>').join("");
 setView('<div class="pc-dashboard"><div class="pc-player-card"><div class="pc-player-card-top"><span>FÚTBOL TOTAL · PLAYER CAREER</span><span class="pc-live">'+(retired?'● RETIRADO':'● EN ACTIVIDAD')+'</span></div><div class="pc-card-main"><div class="pc-avatar">'+(p.position==="Arquero"?"🧤":p.position==="Defensor"?"🛡️":p.position==="Mediocampista"?"🎯":p.position==="Extremo"?"⚡":"⚽")+'</div><div class="pc-player-id"><small>'+esc(p.country)+' · '+esc(p.position)+' · '+pers(p).icon+' '+esc(p.personality)+'</small><h2>'+esc(p.name)+'</h2><span>'+esc(p.club)+' · '+esc(p.league)+'</span></div><strong class="pc-ovr">'+p.ovr+'<small>OVR</small></strong></div><div class="pc-card-footer"><span>EDAD <b>'+p.age+'</b></span><span>TEMPORADA <b>'+p.season+'</b></span><span>CONFIANZA DT <b>'+p.confidence+'%</b></span><span>ENERGÍA <b>'+p.energy+'%</b></span></div></div>'+
 '<div class="pc-status-row">'+status+'<span class="pc-chip">💰 $'+p.salary.toLocaleString("es-AR")+' / temporada</span><span class="pc-chip">😊 Moral '+p.morale+'%</span></div>'+
 (pendingOffers?'<button class="btn btn-accent pc-offers-btn" id="pc-offers">📨 Tenés '+p.offers.length+' oferta(s) sin responder</button>':'')+
 '<div class="pc-career-level"><div class="pc-level-emblem">LVL<br><b>'+level+'</b></div><div class="pc-level-info"><div><b>Reputación '+(p.reputation||10)+'</b><span>'+xp+' XP</span></div><i><em style="width:'+(xpIn/5)+'%"></em></i><small>Te faltan '+(500-xpIn)+' XP para el nivel '+(level+1)+'.</small></div></div>'+
 '<div class="pc-two-col"><div class="pc-season-panel"><div class="pc-season-panel-head"><div><span class="pc-kicker">COMPETENCIA POR EL PUESTO</span><h3>'+(starter?'Hoy el puesto es tuyo':'Hoy arrancás en el banco')+'</h3></div></div>'+duel+'<div class="pc-season-hint">Si tu valor supera al del rival, sos titular. El rival también mejora durante la temporada.</div></div>'+
 '<div class="pc-season-panel"><div class="pc-season-panel-head"><div><span class="pc-kicker">OBJETIVO DEL ENTRENADOR</span><h3>'+esc(p.coachGoal.text)+'</h3></div><b>'+(cg.done?'✓ EN CAMINO':'PENDIENTE')+'</b></div><div class="pc-season-hint">Progreso: <b>'+esc(cg.label)+'</b>. Se evalúa al cerrar la temporada: cumplirlo suma confianza del DT; fallarlo la baja.</div></div></div>'+
 '<div class="pc-agent"><span class="pc-agent-icon">🕴️</span><div><span class="pc-kicker">TU REPRESENTANTE</span><p>'+esc(agentAdvice(p))+'</p></div>'+(market?'<button class="btn btn-secondary" id="pc-agent">📞 Buscar ofertas</button>':'<small class="pc-muted">'+(p.month>TRANSFER_WINDOW?'Mercado cerrado hasta fin de temporada':'Ya buscó ofertas esta temporada')+'</small>')+'</div>'+
 '<div class="pc-section-head"><div><span class="pc-kicker">TU PRÓXIMO DESAFÍO</span><h3>Objetivos de temporada</h3></div><span class="pc-season-tag">'+esc(p.league)+' · T'+p.season+'</span></div><div class="pc-quest-board">'+goalCards+'</div>'+
 '<div class="pc-season-panel"><div class="pc-season-panel-head"><div><span class="pc-kicker">CAMINO AL ASCENSO</span><h3>Temporada '+p.season+'</h3></div><b>'+p.month+'/10 meses</b></div><div class="pc-progress"><i><em style="width:'+(p.month*10)+'%"></em></i><small>'+(seasonDone?"¡Temporada lista! Cerrala para conocer premios y ofertas.":"Siguiente fecha: "+next)+'</small></div></div>'+
 '<div class="pc-section-head"><div><span class="pc-kicker">TU FICHA</span><h3>Atributos del jugador</h3></div><span class="pc-overall-pill">OVR '+p.ovr+'</span></div><div class="pc-stat-grid">'+statCards+'</div><div class="pc-career-stats"><div><b>'+p.apps+'</b><small>Partidos</small></div><div><b>'+p.goals+'</b><small>Goles</small></div><div><b>'+p.assists+'</b><small>Asistencias</small></div><div><b>'+p.trophies+'</b><small>Títulos</small></div><div><b>$'+p.money.toLocaleString("es-AR")+'</b><small>Saldo</small></div></div>'+
 (awards?'<div class="pc-awards-row">'+awards+'</div>':'')+
 '<div class="pc-howto"><b>¿Cómo se juega?</b><span>Entre dos partidos podés hacer <strong>1 entrenamiento</strong> y <strong>1 descanso</strong>. Jugar con poca energía aumenta el riesgo de lesión. Como suplente jugás menos minutos.</span></div>'+
 '<div class="pc-actions"><button class="btn btn-primary" id="pc-next" '+(retired?'disabled':'')+'>'+(seasonDone?"🏆 Cerrar temporada →":p.injury?"🩹 Fecha de recuperación →":"⚽ Jugar próxima fecha →")+'</button><button class="btn btn-secondary" id="pc-train" '+(retired||prep.trained||p.injury?'disabled':'')+'>🏋️ '+(p.injury?'Lesionado':prep.trained?'Entrenamiento usado':'Entrenar · 1 uso')+'</button><button class="btn btn-secondary" id="pc-rest" '+(retired||prep.rested?'disabled':'')+'>🛌 '+(prep.rested?'Descanso usado':p.injury?'Fisioterapia · 1 uso':'Descansar · 1 uso')+'</button><button class="btn btn-quiet" id="pc-history">📋 Historial</button><button class="btn btn-quiet" id="pc-slots">Cambiar carrera</button></div><p class="pc-muted">Tu progreso se guarda automáticamente en este navegador.</p></div>');
 $("pc-next").onclick=()=>seasonDone?closeSeason():p.injury?recoverMonth():playMonth();
 $("pc-train").onclick=train;$("pc-rest").onclick=rest;$("pc-history").onclick=history;$("pc-slots").onclick=startScreen;
 if($("pc-agent"))$("pc-agent").onclick=agentSearch;
 if($("pc-offers"))$("pc-offers").onclick=()=>offersView("dashboard");
}
function train(){
 const p=player(),keys=POS[p.position]||POS.Delantero,cost=pers(p).trainCost;
 if(p.injury){toast("No podés entrenar lesionado.");return dashboard();}
 if(p.matchPrep?.trained){toast("Ya entrenaste antes de este partido. La opción vuelve después de jugar.");return dashboard();}
 setView('<div class="pc-subview"><span class="pc-kicker">CENTRO DE ENTRENAMIENTO</span><h2>Elegí tu especialidad</h2><div class="pc-guide-steps"><b>Tu preparación · 1 de 1 entrenamiento disponible</b><span>1. Elegí un atributo · 2. Gastá '+cost+' de energía · 3. Recibí experiencia y volvé al vestuario.</span></div><p>Mejorá un atributo en 1 punto. Los atributos no superan tu potencial ('+p.potential+').'+(p.energy<35?' <b>⚠️ Entrenar con menos de 35 de energía puede provocar una lesión.</b>':'')+'</p><div class="pc-training-list">'+keys.map(k=>'<button class="pc-training" data-stat="'+esc(k)+'"><span>＋</span><b>'+esc(k)+'</b><small>Actual: '+p.stats[k]+' · '+(p.stats[k]>=p.potential?'Potencial alcanzado':'Mejorar atributo')+'</small></button>').join("")+'</div><button class="btn btn-quiet" id="pc-cancel">Volver al vestuario</button></div>');
 document.querySelectorAll("[data-stat]").forEach(b=>b.onclick=()=>{
  const k=b.dataset.stat;if(p.energy<cost){toast("Te falta energía. Descansá antes de entrenar.");return;}if(p.stats[k]>=p.potential){toast("Ya alcanzaste tu potencial en este atributo.");return;}
  const risky=p.energy<35;
  p.stats[k]=Math.min(p.potential,p.stats[k]+1+(Math.random()<.25?1:0));p.energy=Math.max(0,p.energy-cost);p.matchPrep=p.matchPrep||{trained:false,rested:false};p.matchPrep.trained=true;const old=p.ovr;p.ovr=avg(p);p.careerXP=(p.careerXP||0)+Math.round(20*pers(p).xp);p.reputation=Math.min(99,(p.reputation||10)+1);
  if(risky&&Math.random()<.1*pers(p).injury){injure(p,"en el entrenamiento");save();toast("Te lesionaste entrenando cansado.");return dashboard();}
  save();if(p.ovr>old)toast("¡Subiste tu OVR! Ahora sos "+p.ovr+".");else toast("Entrenamiento completado.");dashboard();});
 $("pc-cancel").onclick=dashboard;
}
function rest(){
 const p=player();p.matchPrep=p.matchPrep||{trained:false,rested:false};if(p.matchPrep.rested){toast("Ya descansaste antes de este partido. La opción vuelve después de jugar.");return dashboard();}
 const gain=Math.min(100-p.energy,45);
 if(gain<=0&&!p.injury){toast("Ya tenés la energía al máximo.");return;}
 p.energy+=Math.max(0,gain);p.morale=Math.min(100,p.morale+3);p.matchPrep.rested=true;
 let extra="";
 if(p.injury&&p.injury.months>1&&Math.random()<.35){p.injury.months--;extra=" La fisioterapia aceleró tu recuperación.";}
 save();toast((p.injury?"Fisioterapia completada.":"Descanso completado: +"+gain+" de energía.")+extra);dashboard();
}
function injure(p,where){
 const months=1+Math.floor(Math.random()*3);
 p.injury={name:rnd(INJURIES),months,where};p.injuriesSeason=(p.injuriesSeason||0)+1;
 p.morale=clamp(p.morale-6,20,100);
}
function rivalGrowth(p){if(Math.random()<.28&&p.rival.ovr<88)p.rival.ovr++;}
function recoverMonth(){
 const p=player();
 p.month++;p.injury.months--;p.energy=clamp(p.energy+25,0,100);p.confidence=clamp(p.confidence-Math.round(2*pers(p).neg),20,98);rivalGrowth(p);
 p.history.push({season:p.season,month:p.month,rating:0,goals:0,assists:0,win:false,draw:false,xp:0,injured:true});
 const healed=p.injury.months<=0,name=p.injury.name;if(healed)p.injury=null;
 p.matchPrep={trained:false,rested:false};save();
 setView('<div class="pc-match-report"><span class="pc-kicker">PARTE MÉDICO · '+esc(MONTHS[p.month-1])+'</span><h2>'+(healed?'¡Alta médica!':'Seguís en recuperación')+'</h2><div class="pc-result-banner is-draw"><span>🩹</span><b>'+esc(name)+'</b><small>'+(healed?'Ya podés volver a jugar':'Te perdiste esta fecha')+'</small></div><p class="pc-event-copy">'+(healed?'El cuerpo médico te habilitó. Vas a tener que recuperar terreno frente a '+esc(p.rival.name)+'.':'Mientras tanto, '+esc(p.rival.name)+' aprovecha los minutos.')+'</p><button class="btn btn-primary" id="pc-report-ok">Continuar →</button></div>');
 $("pc-report-ok").onclick=dashboard;
}
function playMonth(){
 const p=player();if(p.energy<15){toast("No tenés energía suficiente. Descansá antes de jugar.");return dashboard();}
 const P=pers(p),starter=isStarter(p);
 // Como suplente: 30% de no ingresar; si ingresa, juega menos minutos.
 if(!starter&&Math.random()<.3){
  p.month++;p.confidence=clamp(p.confidence-Math.round(2*P.neg),20,98);p.morale=clamp(p.morale-Math.round(3*P.neg*(p.personality==="Ambicioso"?1.4:1)),20,100);p.energy=clamp(p.energy+10,0,100);rivalGrowth(p);
  p.history.push({season:p.season,month:p.month,rating:0,goals:0,assists:0,win:false,draw:false,xp:10,benched:true});p.careerXP=(p.careerXP||0)+10;
  p.matchPrep={trained:false,rested:false};save();
  setView('<div class="pc-match-report"><span class="pc-kicker">INFORME DE PARTIDO · TEMPORADA '+p.season+'</span><h2>'+esc(MONTHS[p.month-1])+'</h2><div class="pc-result-banner is-draw"><span>🪑</span><b>No ingresaste</b><small>Suplente sin minutos</small></div><p class="pc-event-copy">'+esc(p.rival.name)+' jugó los 90 minutos. Entrená y mejorá tu confianza para recuperar el puesto.</p><button class="btn btn-primary" id="pc-report-ok">Continuar →</button></div>');
  $("pc-report-ok").onclick=()=>maybeEvent(p);return;
 }
 const noise=(Math.random()-.48)*2*P.varMult;
 let rating=5.4+(p.ovr-55)*.075+(p.confidence-50)*.012+(p.energy-60)*.008+noise;
 if(!starter)rating=5.9+(rating-5.9)*.6; // menos minutos: menos impacto
 rating=Math.max(4.5,Math.min(9.8,rating));
 const minutesFactor=starter?1:.4;
 let goals=p.position==="Delantero"||p.position==="Extremo"?Math.max(0,Math.floor((rating-6.2)*Math.random()*1.8*minutesFactor+(starter?0:.2))):Math.random()<.16*minutesFactor?1:0;
 const assists=Math.random()<(p.stats.Pase||55)/180*minutesFactor?1:0;
 const win=rating>=6.7&&Math.random()<.58,draw=!win&&Math.random()<.45;
 p.apps++;if(starter)p.starts++;p.goals+=goals;p.assists+=assists;if(win)p.wins++;
 p.energy=Math.max(0,p.energy-(starter?18:9));
 const confDelta=rating>=7?5*P.pos:-3*P.neg;p.confidence=clamp(Math.round(p.confidence+confDelta),25,98);
 p.morale=clamp(p.morale+(win?4:draw?1:-Math.round(3*P.neg)),20,100);
 let improved="";if(rating>=7.5){const k=(POS[p.position]||POS.Delantero).slice().sort((a,b)=>p.stats[b]-p.stats[a])[0];if(p.stats[k]<p.potential){p.stats[k]=Math.min(p.potential,p.stats[k]+1);improved=" ¡Mejoraste "+k+"!";}p.ovr=avg(p);}
 const earned=Math.round((35+Math.round(rating*5)+(win?30:0)+goals*12+assists*8)*(starter?1:.6)*P.xp);p.careerXP=(p.careerXP||0)+earned;p.reputation=Math.min(99,(p.reputation||10)+Math.round((rating>=7.5?2:win?1:0)*P.rep));
 rivalGrowth(p);
 // Lesión: más probable con poca energía.
 const risk=(.02+(p.energy<35?(35-p.energy)*.012:0))*P.injury;
 let injuryText="";if(Math.random()<risk){injure(p,"en el partido");injuryText=" 🩹 Saliste lesionado: "+p.injury.name+" ("+p.injury.months+" fecha(s) afuera).";}
 p.history.push({season:p.season,month:p.month+1,rating:Number(rating.toFixed(1)),goals,assists,win,draw,xp:earned,starter});
 p.month++;p.matchPrep={trained:false,rested:false};save();
 const result=win?"Victoria":draw?"Empate":"Derrota";
 const feedback=(starter?"":"Entraste desde el banco. ")+(rating>=7.5?"¡Figura del partido! El cuerpo técnico quedó impresionado.":rating<6?"Partido difícil. Entrená para recuperar tu mejor nivel.":"Buen trabajo. Seguí sumando minutos y experiencia.");
 setView('<div class="pc-match-report"><span class="pc-kicker">INFORME DE PARTIDO · TEMPORADA '+p.season+' · '+(starter?'TITULAR':'SUPLENTE')+'</span><h2>'+esc(MONTHS[p.month-1])+'</h2><div class="pc-result-banner '+(win?'is-win':draw?'is-draw':'is-loss')+'"><span>'+(win?'🏆':draw?'🤝':'⚡')+'</span><b>'+result+'</b><small>Tu rendimiento en la fecha</small></div><div class="pc-rating">'+rating.toFixed(1)+'<small>CALIFICACIÓN</small></div><div class="pc-report-grid"><div><b>'+goals+'</b><small>Goles</small></div><div><b>'+assists+'</b><small>Asistencias</small></div><div><b>'+p.confidence+'%</b><small>Confianza DT</small></div><div><b>+'+earned+'</b><small>Experiencia XP</small></div></div><p class="pc-event-copy">'+feedback+improved+injuryText+'</p><button class="btn btn-primary" id="pc-report-ok">Continuar →</button></div>');
 $("pc-report-ok").onclick=()=>maybeEvent(p);
}
function maybeEvent(p){if(Math.random()<.32)careerEvent(rnd(EVENTS));else dashboard();}

// ---------------------------------------------------------------- Ofertas, representante y mercado
function makeOffers(p,count,context){
 const L=leagueIdx(p),avgR=seasonAvg(p)||6.3,offers=[],used=new Set([p.club]);
 for(let i=0;i<count;i++){
  let tier=L+(avgR>=7.2||p.reputation>=45?1:0)+(Math.random()<.2?1:0)-(Math.random()<.2?1:0);
  tier=clamp(tier,Math.max(0,L-1),LEAGUES.length-1);
  let club=rnd(CLUBS);for(let k=0;k<10&&used.has(club);k++)club=rnd(CLUBS);used.add(club);
  const diff=p.ovr-LEAGUE_OVR[tier];
  const role=diff>=2?"Titular asegurado":diff>=-2?"Rotación":"Suplente";
  const salary=Math.round(LEAGUE_SALARY[tier]*(1+(p.ovr-58)/40)*(.9+Math.random()*.3)/10)*10;
  offers.push({club,league:LEAGUES[tier],role,salary,context});
 }
 return offers;
}
function offerCount(p,base){let n=base;if(p.personality==="Ambicioso")n++;if(p.personality==="Conflictivo"&&Math.random()<.5)n--;return clamp(n,0,3);}
function agentSearch(){
 const p=player();p.agentUsedSeason=p.season;
 const avgR=seasonAvg(p),n=offerCount(p,(avgR>=7||p.reputation>=35)?2:avgR>=6.5?1:Math.random()<.5?1:0);
 p.offers=makeOffers(p,n,"Mercado de pases");save();
 if(!n){setView('<div class="pc-match-report"><span class="pc-kicker">TU REPRESENTANTE</span><h2>Por ahora no hay ofertas</h2><p class="pc-event-copy">«Llamé a varios clubes, pero quieren verte más partidos. Mejorá tu promedio y volvemos a intentarlo la próxima temporada.»</p><button class="btn btn-primary" id="pc-event-ok">Volver</button></div>');$("pc-event-ok").onclick=dashboard;return;}
 offersView("dashboard");
}
function offersView(back){
 const p=player();
 const cards=p.offers.map((o,i)=>'<div class="pc-offer"><span class="pc-kicker">'+esc(o.context)+'</span><b>'+esc(o.club)+'</b><small>'+esc(o.league)+(o.league!==p.league?(LEAGUES.indexOf(o.league)>leagueIdx(p)?' · ⬆️ categoría superior':' · ⬇️ categoría inferior'):' · misma categoría')+'</small><div class="pc-offer-meta"><span>'+esc(o.role)+'</span><span>$'+o.salary.toLocaleString("es-AR")+' / temp.</span></div><button class="btn btn-primary" data-offer="'+i+'">Firmar</button></div>').join("");
 setView('<div class="pc-subview"><span class="pc-kicker">📨 OFERTAS RECIBIDAS</span><h2>¿Dónde seguís tu carrera?</h2><p>Hoy jugás en <b>'+esc(p.club)+'</b> ('+esc(p.league)+') y cobrás $'+p.salary.toLocaleString("es-AR")+' por temporada. El rol define con cuánta confianza del DT arrancás.</p><div class="pc-offer-list">'+cards+'</div><button class="btn btn-quiet" id="pc-stay">Me quedo en '+esc(p.club)+'</button></div>');
 document.querySelectorAll("[data-offer]").forEach(b=>b.onclick=()=>{
  const o=p.offers[Number(b.dataset.offer)],old=p.club;
  p.club=o.club;p.league=o.league;p.salary=o.salary;
  p.confidence=o.role==="Titular asegurado"?70:o.role==="Rotación"?58:48;
  p.rival=newRival(p,o.role==="Titular asegurado"?-3:o.role==="Rotación"?0:3);
  p.offers=[];p.reputation=Math.min(99,p.reputation+2);save();
  setView('<div class="pc-match-report"><span class="pc-kicker">✍️ TRANSFERENCIA CONFIRMADA</span><h2>¡Nuevo club!</h2><div class="pc-result-banner is-win"><span>🤝</span><b>'+esc(old)+' → '+esc(o.club)+'</b><small>'+esc(o.league)+'</small></div><p class="pc-event-copy">Firmaste como «'+esc(o.role)+'». Tu nuevo rival por el puesto es '+esc(p.rival.name)+' (OVR '+p.rival.ovr+').</p><button class="btn btn-primary" id="pc-event-ok">Continuar →</button></div>');
  $("pc-event-ok").onclick=dashboard;
 });
 $("pc-stay").onclick=()=>{p.offers=[];save();back==="season"?dashboard():dashboard();};
}

// ---------------------------------------------------------------- Cierre de temporada y premios
function seasonAwards(p,s){
 const avgR=seasonAvg(p),games=seasonHistory(p).length,out=[];
 const leaderGoals=8+Math.floor(Math.random()*6);
 if(s.goals>=leaderGoals&&s.goals>0)out.push("Goleador de "+p.league);
 if(games>=7&&avgR>=7.4)out.push("Mejor jugador de "+p.league);
 if(p.age<=21&&games>=5&&avgR>=7.0)out.push("Revelación de la temporada");
 if(games>=6&&avgR>=7.0)out.push("Equipo ideal de "+p.league);
 return{list:out,leaderGoals};
}
function closeSeason(){
 const p=player(),s=seasonNumbers(p),P=pers(p);
 const objectives=[{name:"Sumá minutos",v:s.played,target:5,reward:120},{name:"Goleador",v:s.goals,target:3,reward:160},{name:"Jugador de equipo",v:s.assists,target:2,reward:130},{name:"Mentalidad ganadora",v:s.wins,target:3,reward:150}];
 const completed=objectives.filter(o=>o.v>=o.target);const bonus=completed.reduce((n,o)=>n+o.reward,0);
 const cg=coachGoalProgress(p),cgText=p.coachGoal.text;
 if(cg.done){p.confidence=clamp(p.confidence+10,20,98);p.reputation=Math.min(99,p.reputation+Math.round(3*P.rep));}
 else p.confidence=clamp(p.confidence-Math.round(10*P.neg),20,98);
 const aw=seasonAwards(p,s);
 aw.list.forEach(name=>{p.awards++;p.awardsList.push({season:p.season,name});});
 if(aw.list.length){p.reputation=Math.min(99,p.reputation+4*aw.list.length);p.money+=300*aw.list.length;}
 const promoted=p.ovr>=65&&s.wins>=4&&Math.random()<.62,old=p.league;
 if(promoted){const i=leagueIdx(p);p.league=LEAGUES[Math.min(LEAGUES.length-1,i+1)];if(Math.random()<.5)p.trophies++;}
 const avgR=seasonAvg(p);
 const nOffers=offerCount(p,avgR>=7.2||aw.list.length?3:avgR>=6.6?2:avgR>=6?1:0);
 const finishedSeason=p.season;
 p.season++;p.month=0;p.matchPrep={trained:false,rested:false};p.age++;p.energy=100;p.confidence=Math.min(90,p.confidence+8);p.money+=p.salary;p.careerXP=(p.careerXP||0)+bonus+100;
 p.seasonStart={apps:p.apps,goals:p.goals,assists:p.assists,wins:p.wins,starts:p.starts};
 p.injuriesSeason=0;p.agentUsedSeason=0;p.rival=newRival(p);p.coachGoal=coachGoalFor(p);
 p.offers=makeOffers(p,nOffers,"Cierre de temporada "+finishedSeason);
 const msg=promoted?"¡Tu equipo ascendió! "+old+" → "+p.league+".":"Terminaste la temporada en "+p.league+".";
 save();
 setView('<div class="pc-match-report"><span class="pc-kicker">CIERRE DE TEMPORADA '+finishedSeason+'</span><h2>¡Temporada completada!</h2><div class="pc-season-summary"><b>'+p.ovr+' OVR</b><span>'+s.played+' partidos · '+s.starts+' de titular · '+s.goals+' goles · '+s.assists+' asistencias · promedio '+(avgR?avgR.toFixed(2):"—")+'</span></div>'+
 '<div class="pc-season-awards"><b>Objetivos cumplidos: '+completed.length+'/4</b><strong>+'+(bonus+100)+' XP</strong></div><div class="pc-season-objectives">'+objectives.map(o=>'<div class="pc-season-objective"><span>'+(o.v>=o.target?'✓':'○')+' '+o.name+'</span><b>'+Math.min(o.v,o.target)+'/'+o.target+'</b></div>').join("")+
 '<div class="pc-season-objective"><span>'+(cg.done?'✓':'✕')+' Objetivo del DT: '+esc(cgText)+'</span><b>'+(cg.done?'+10 confianza':'−confianza')+'</b></div></div>'+
 '<h3>🏅 Premios individuales</h3><div class="pc-awards-row">'+(aw.list.length?aw.list.map(a=>'<span class="pc-award">🏅 '+esc(a)+'</span>').join(""):'<span class="pc-muted">Esta vez no hubo premios. El goleador de la liga hizo '+aw.leaderGoals+' goles.</span>')+'</div>'+
 '<p class="pc-event-copy">'+msg+' Cobraste $'+p.salary.toLocaleString("es-AR")+' de salario. Nuevo rival por el puesto: '+esc(p.rival.name)+' (OVR '+p.rival.ovr+'). Nuevo objetivo del DT: «'+esc(p.coachGoal.text)+'».</p>'+
 (p.offers.length?'<button class="btn btn-accent" id="pc-season-offers">📨 Ver '+p.offers.length+' oferta(s)</button>':'<p class="pc-muted">No llegaron ofertas de otros clubes.</p>')+
 '<button class="btn btn-primary" id="pc-season-ok">Comenzar temporada '+p.season+' →</button></div>');
 $("pc-season-ok").onclick=dashboard;
 if($("pc-season-offers"))$("pc-season-offers").onclick=()=>offersView("season");
}

// ---------------------------------------------------------------- Momentos importantes
// fx: conf (confianza DT), mor (moral), money, rep (reputación), energy, rival (OVR del rival), stat (+1 atributo principal)
const EVENTS=[
 {cat:"Prensa",q:"Un periodista te pregunta por la falta de minutos. ¿Qué respondés?",opts:[{t:"Voy a trabajar para ganarme el lugar",fx:{conf:6,mor:3},msg:"El DT valoró tu respuesta."},{t:"Exijo ser titular",fx:{conf:-6,rep:3},msg:"La frase se viralizó. Ganaste fama, pero el DT no quedó contento."}]},
 {cat:"Prensa",q:"Un medio te compara con una leyenda del club después de un gran partido.",opts:[{t:"Agradezco, pero me falta mucho",fx:{conf:4,mor:3},msg:"Humildad que suma en el vestuario."},{t:"Voy a superarlo",fx:{rep:4,conf:-3,mor:4},msg:"Los hinchas se ilusionan; el DT pide calma."}]},
 {cat:"Representante",q:"Un representante te ofrece una prueba en otro club. ¿Qué hacés?",opts:[{t:"Me concentro en mi equipo actual",fx:{conf:4},msg:"El club agradece tu compromiso."},{t:"Escucho la propuesta",fx:{rep:3,conf:-2},msg:"Tu nombre empieza a circular en el mercado."}]},
 {cat:"Contrato",q:"El club te ofrece renovar con un aumento modesto.",opts:[{t:"Firmo y sigo creciendo acá",fx:{money:300,conf:5},msg:"Renovaste. Estabilidad y confianza."},{t:"Pido más dinero",fx:{gamble:true},msg:""}]},
 {cat:"Contrato",q:"Una marca deportiva quiere tu imagen para una campaña.",opts:[{t:"Acepto la campaña",fx:{money:500,energy:-10,rep:2},msg:"Buen ingreso, aunque las sesiones de fotos cansan."},{t:"Prefiero enfocarme en jugar",fx:{conf:2},msg:"El DT nota tu enfoque."}]},
 {cat:"Compañeros",q:"Un compañero veterano te invita a quedarte después del entrenamiento para practicar.",opts:[{t:"Acepto y aprendo",fx:{stat:1,energy:-8},msg:"Aprendiste un truco nuevo."},{t:"Me voy a descansar",fx:{energy:6},msg:"Recuperaste energía."}]},
 {cat:"Compañeros",q:"Hay tensión en el vestuario por la distribución de los premios.",opts:[{t:"Intento mediar",fx:{mor:4,conf:3},msg:"El grupo te ve como un referente."},{t:"Me mantengo al margen",fx:{mor:-2},msg:"El clima sigue pesado."}]},
 {cat:"Entrenador",q:"El DT te pide jugar en una posición distinta.",opts:[{t:"Acepto el desafío",fx:{conf:7},msg:"El DT valora tu flexibilidad."},{t:"Me niego: quiero jugar en mi puesto",fx:{conf:-5,rep:1},msg:"La decisión generó dudas en el cuerpo técnico."}]},
 {cat:"Entrenador",q:"El DT decide rotarte y te avisa que vas al banco.",opts:[{t:"Lo acepto y espero mi oportunidad",fx:{conf:4,mor:-2},msg:"Paciencia que el DT anota."},{t:"Pido explicaciones",fx:{gamble2:true},msg:""}]},
 {cat:"Entrenador",q:"Llega un entrenador nuevo y pide máxima intensidad.",opts:[{t:"Duplico mis entrenamientos",fx:{energy:-15,conf:8,stat:1},msg:"El nuevo DT te tiene en cuenta."},{t:"Mantengo mi rutina",fx:{conf:-2},msg:"Pasaste desapercibido."}]},
 {cat:"Vida personal",q:"Tenés una semana libre. ¿Cómo la aprovechás?",opts:[{t:"Entreno por mi cuenta",fx:{stat:1,energy:-5},msg:"Llegás mejor preparado."},{t:"Descanso con amigos",fx:{mor:5,energy:10},msg:"Volvés con la cabeza fresca."}]},
 {cat:"Vida personal",q:"Te invitan a una fiesta la noche anterior al partido.",opts:[{t:"Me quedo en casa",fx:{energy:5,conf:2},msg:"Profesionalismo puro."},{t:"Voy un rato",fx:{energy:-20,mor:6,conf:-3},msg:"Te divertiste, pero llegás cansado."}]},
 {cat:"Rival",q:"Tu rival por el puesto se queda entrenando horas extra.",opts:[{t:"Lo imito: me quedo también",fx:{energy:-10,stat:1},msg:"La competencia te hace mejor."},{t:"Confío en lo que hago",fx:{rival:1},msg:"Tu rival se acerca un poco más."}]}
];
function applyFx(p,fx){
 const P=pers(p),scale=v=>v<0?Math.round(v*P.neg):Math.round(v*P.pos);const out=[];
 if(fx.gamble){if(Math.random()<.5){fx={money:900};out.push("¡El club aceptó tu pedido!");}else{fx={conf:-6,mor:-2};out.push("El club no aceptó y la relación se enfrió.");}}
 if(fx.gamble2){if(Math.random()<.5){fx={conf:5};out.push("El DT te explicó su plan y te dio más minutos.");}else{fx={conf:-7};out.push("El DT tomó mal el reclamo.");}}
 if(fx.conf)p.confidence=clamp(p.confidence+scale(fx.conf),20,99);
 if(fx.mor)p.morale=clamp(p.morale+scale(fx.mor),20,100);
 if(fx.money)p.money+=fx.money;
 if(fx.rep)p.reputation=Math.min(99,p.reputation+Math.round(fx.rep*P.rep));
 if(fx.energy)p.energy=clamp(p.energy+(fx.energy<0&&p.personality==="Profesional"?Math.round(fx.energy*.7):fx.energy),0,100);
 if(fx.rival)p.rival.ovr=Math.min(90,p.rival.ovr+fx.rival);
 if(fx.stat){const k=(POS[p.position]||POS.Delantero)[0];if(p.stats[k]<p.potential){p.stats[k]++;p.ovr=avg(p);out.push("+1 en "+k+".");}}
 return out.join(" ");
}
function careerEvent(e){
 const p=player();
 setView('<div class="pc-subview pc-surprise-event"><span class="pc-kicker">⚡ MOMENTO IMPORTANTE · '+esc(e.cat.toUpperCase())+'</span><h2>¡Tenés que decidir!</h2><p class="pc-event-intro">Lo que elijas puede afectar la confianza del DT, tu moral, tu reputación o tu físico. Tu personalidad ('+esc(p.personality)+') también influye.</p><p class="pc-event-copy">'+esc(e.q)+'</p><div class="pc-choice-list">'+e.opts.map((o,i)=>'<button class="pc-choice" data-choice="'+i+'"><small>OPCIÓN '+"AB"[i]+'</small>'+esc(o.t)+'</button>').join("")+'</div></div>');
 document.querySelectorAll("[data-choice]").forEach(b=>b.onclick=()=>{
  const o=e.opts[Number(b.dataset.choice)];const extra=applyFx(p,o.fx);p.lastEvent=e.q;save();
  setView('<div class="pc-match-report"><span class="pc-kicker">DECISIÓN REGISTRADA · '+esc(e.cat.toUpperCase())+'</span><h2>'+esc(o.t)+'</h2><p class="pc-event-copy">'+esc((o.msg+" "+extra).trim())+'</p><div class="pc-report-grid"><div><b>'+p.confidence+'%</b><small>Confianza DT</small></div><div><b>'+p.morale+'%</b><small>Moral</small></div><div><b>'+p.reputation+'</b><small>Reputación</small></div><div><b>'+p.energy+'%</b><small>Energía</small></div></div><button class="btn btn-primary" id="pc-event-ok">Volver</button></div>');
  $("pc-event-ok").onclick=dashboard;
 });
}
function history(){
 const p=player(),rows=p.history.slice().reverse().slice(0,20).map(h=>'<div class="pc-history-row"><span>T'+h.season+' · Mes '+h.month+'</span><b>'+(h.injured?'🩹':h.benched?'🪑':h.rating.toFixed(1))+'</b><small>'+(h.injured?'Lesionado':h.benched?'No ingresó':(h.goals?'⚽ '+h.goals:'—')+' '+(h.assists?'· 🎯 '+h.assists:'')+(h.starter===false?' · suplente':''))+'</small></div>').join("");
 const awards=(p.awardsList||[]).map(a=>'<span class="pc-award">🏅 '+esc(a.name)+' <small>T'+a.season+'</small></span>').join("");
 setView('<div class="pc-subview"><span class="pc-kicker">TU TRAYECTORIA</span><h2>Historial de partidos</h2><div class="pc-history-list">'+(rows||"<p>Todavía no jugaste partidos.</p>")+'</div><h3>🏅 Vitrina de premios</h3><div class="pc-awards-row">'+(awards||'<span class="pc-muted">Todavía sin premios individuales.</span>')+'</div><button class="btn btn-quiet" id="pc-cancel">Volver</button><button class="btn btn-danger" id="pc-retire">Retirarme</button></div>');
 $("pc-cancel").onclick=dashboard;
 $("pc-retire").onclick=()=>{if(confirm("¿Seguro que querés retirar a "+p.name+"? Esta carrera quedará archivada.")){p.retired=true;save();startScreen();}};
}
function toast(msg){const el=document.createElement("div");el.className="pc-toast";el.textContent=msg;document.body.appendChild(el);setTimeout(()=>el.remove(),2300);}
document.addEventListener("career:shown",startScreen);
if($("app-career")&&!$("app-career").hidden)startScreen();
})();
