(function(){
"use strict";
const KEY="futbolTotal.playerCareer.v1";
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const POS={Delantero:["Definición","Ritmo","Regate","Pase","Físico"],Extremo:["Ritmo","Regate","Definición","Pase","Físico"],Mediocampista:["Pase","Regate","Físico","Definición","Ritmo"],Defensor:["Defensa","Físico","Pase","Ritmo","Regate"],Arquero:["Reflejos","Atajada","Saque","Físico","Juego aéreo"]};
const CLUBS=["Atlético del Sur","Deportivo Barrial","Unión del Parque","Sportivo Central","Juventud FC","Estrella del Oeste"];
const defaults=()=>({name:"",country:"Argentina",position:"Delantero",age:17,club:"",league:"Primera D",season:1,month:0,ovr:58,potential:84,energy:90,confidence:62,morale:70,money:1200,goals:0,assists:0,apps:0,wins:0,trophies:0,awards:0,careerXP:0,reputation:10,seasonStart:{apps:0,goals:0,assists:0,wins:0},matchPrep:{trained:false,rested:false},history:[],stats:{Ritmo:58,Definición:60,Regate:58,Pase:55,Físico:57,Defensa:42,Reflejos:55,Atajada:55,Saque:55,"Juego aéreo":52},lastEvent:"",retired:false});
let slots=[];try{slots=JSON.parse(localStorage.getItem(KEY)||"[]");if(!Array.isArray(slots))slots=[];}catch(e){slots=[];}
slots=slots.map(p=>({...p,careerXP:p.careerXP||0,reputation:p.reputation||10,seasonStart:p.seasonStart||{apps:p.apps||0,goals:p.goals||0,assists:p.assists||0,wins:p.wins||0},history:Array.isArray(p.history)?p.history:[],matchPrep:p.matchPrep||{trained:false,rested:false}}));
let current=-1;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(slots));}catch(e){}};
const player=()=>slots[current];
const avg=p=>{const keys=POS[p.position]||POS.Delantero;return Math.round(keys.reduce((n,k)=>n+(p.stats[k]||50),0)/keys.length);};
function setView(html){$("career-content").innerHTML=html;}
function startScreen(){
 const cards=slots.map((p,i)=>'<button class="pc-slot" data-slot="'+i+'"><span class="pc-slot-top">CARRERA '+(i+1)+'</span><b>'+esc(p.name||"Jugador")+'</b><small>'+esc(p.club)+' · '+esc(p.league)+'</small><strong>OVR '+p.ovr+'</strong></button>').join("");
 setView('<div class="pc-hero"><span class="pc-kicker">TU HISTORIA · TU CAMINO</span><h2>De promesa a leyenda</h2><p>Empezá en el ascenso, ganate un lugar y construí una carrera que sea solo tuya.</p><div class="pc-slot-grid">'+cards+'</div><button class="btn btn-primary" id="pc-create" '+(slots.length>=3?'disabled':'')+'>＋ Crear futbolista '+(slots.length>=3?'(3/3)':'')+'</button><p class="pc-muted">Hasta 3 carreras guardadas en este dispositivo.</p></div>');
 $("pc-create")?.addEventListener("click",createForm);
 document.querySelectorAll("[data-slot]").forEach(b=>b.addEventListener("click",()=>{current=Number(b.dataset.slot);dashboard();}));
}
function createForm(){
 setView('<div class="pc-create"><span class="pc-kicker">NUEVO CONTRATO · 01</span><h2>Creá tu futbolista</h2><div class="pc-form-grid"><label>Nombre del jugador<input id="pc-name" maxlength="22" placeholder="Ej. Lautaro Gómez"></label><label>Nacionalidad<select id="pc-country"><option>Argentina</option><option>Uruguay</option><option>Brasil</option><option>Chile</option><option>Colombia</option><option>España</option><option>Francia</option><option>Inglaterra</option><option>Italia</option><option>Alemania</option></select></label><label>Posición<select id="pc-position"><option>Delantero</option><option>Extremo</option><option>Mediocampista</option><option>Defensor</option><option>Arquero</option></select></label><label>Edad inicial<select id="pc-age"><option>16</option><option selected>17</option><option>18</option><option>19</option></select></label></div><div class="pc-create-note"><b>Tu primer desafío</b><p>Vas a comenzar en Primera D con una valoración inicial de 58. Entrená, rendí en los partidos y aprovechá las oportunidades.</p></div><button class="btn btn-primary" id="pc-sign">Firmar primer contrato →</button><button class="btn btn-quiet" id="pc-back">Volver</button></div>');
 $("pc-back").onclick=startScreen;
 $("pc-sign").onclick=()=>{
  const name=$("pc-name").value.trim();if(!name){$("pc-name").focus();return;}
  const p=defaults();p.name=name;p.country=$("pc-country").value;p.position=$("pc-position").value;p.age=Number($("pc-age").value);p.club=CLUBS[Math.floor(Math.random()*CLUBS.length)];
  p.stats={...p.stats};if(p.position==="Delantero"){p.stats.Definición=64;p.stats.Ritmo=61;}if(p.position==="Arquero"){p.stats.Reflejos=63;p.stats.Atajada=62;}
  p.ovr=avg(p);p.seasonStart={apps:0,goals:0,assists:0,wins:0};slots.push(p);current=slots.length-1;save();dashboard();
 };
}
function dashboard(){
 const p=player();if(!p)return startScreen();
 const monthNames=["Agosto","Septiembre","Octubre","Noviembre","Diciembre","Enero","Febrero","Marzo","Abril","Mayo"];
 const keys=POS[p.position]||POS.Delantero;
 const statCards=keys.map(k=>'<div class="pc-stat"><span>'+esc(k)+'</span><b>'+p.stats[k]+'</b><i><em style="width:'+p.stats[k]+'%"></em></i></div>').join("");
 const next=monthNames[p.month]||"Fin de temporada",seasonDone=p.month>=10;
 const base=p.seasonStart||{apps:0,goals:0,assists:0,wins:0};
 const played=p.apps-base.apps,scored=p.goals-base.goals,assisted=p.assists-base.assists,won=p.wins-base.wins;
 const goals=[{name:"Sumá minutos",desc:"Jugá 5 partidos esta temporada",v:played,target:5,reward:120},{name:"Goleador",desc:"Convertí 3 goles",v:scored,target:3,reward:160},{name:"Jugador de equipo",desc:"Dá 2 asistencias",v:assisted,target:2,reward:130},{name:"Mentalidad ganadora",desc:"Conseguí 3 victorias",v:won,target:3,reward:150}];
 const goalCards=goals.map(g=>'<div class="pc-quest '+(g.v>=g.target?'is-done':'')+'"><div class="pc-quest-icon">'+(g.v>=g.target?'✓':'★')+'</div><div class="pc-quest-info"><b>'+g.name+'</b><small>'+g.desc+'</small><i><em style="width:'+Math.min(100,g.v/g.target*100)+'%"></em></i></div><strong>'+(g.v>=g.target?'COMPLETO':'+'+g.reward+' XP')+'</strong></div>').join("");
 const xp=p.careerXP||0,level=1+Math.floor(xp/500),xpIn=xp%500;
 const retired=!!p.retired,prep=p.matchPrep||(p.matchPrep={trained:false,rested:false});
 setView('<div class="pc-dashboard"><div class="pc-player-card"><div class="pc-player-card-top"><span>FÚTBOL TOTAL · PLAYER CAREER</span><span class="pc-live">'+(retired?'● RETIRADO':'● EN ACTIVIDAD')+'</span></div><div class="pc-card-main"><div class="pc-avatar">'+(p.position==="Arquero"?"🧤":p.position==="Defensor"?"🛡️":p.position==="Mediocampista"?"🎯":p.position==="Extremo"?"⚡":"⚽")+'</div><div class="pc-player-id"><small>'+esc(p.country)+' · '+esc(p.position)+'</small><h2>'+esc(p.name)+'</h2><span>'+esc(p.club)+' · '+esc(p.league)+'</span></div><strong class="pc-ovr">'+p.ovr+'<small>OVR</small></strong></div><div class="pc-card-footer"><span>EDAD <b>'+p.age+'</b></span><span>TEMPORADA <b>'+p.season+'</b></span><span>CONFIANZA <b>'+p.confidence+'%</b></span><span>ENERGÍA <b>'+p.energy+'%</b></span></div></div><div class="pc-career-level"><div class="pc-level-emblem">LVL<br><b>'+level+'</b></div><div class="pc-level-info"><div><b>Reputación '+(p.reputation||10)+'</b><span>'+xp+' XP</span></div><i><em style="width:'+(xpIn/5)+'%"></em></i><small>Te faltan '+(500-xpIn)+' XP para el nivel '+(level+1)+'. Jugá y completá objetivos para progresar.</small></div></div><div class="pc-section-head"><div><span class="pc-kicker">TU PRÓXIMO DESAFÍO</span><h3>Objetivos de temporada</h3></div><span class="pc-season-tag">'+esc(p.league)+' · T'+p.season+'</span></div><div class="pc-quest-board">'+goalCards+'</div><div class="pc-season-panel"><div class="pc-season-panel-head"><div><span class="pc-kicker">CAMINO AL ASCENSO</span><h3>Temporada '+p.season+'</h3></div><b>'+p.month+'/10 meses</b></div><div class="pc-progress"><i><em style="width:'+(p.month*10)+'%"></em></i><small>'+ (seasonDone?"¡Temporada lista! Cerrala para conocer tu futuro.":"Siguiente fecha: "+next)+'</small></div><div class="pc-season-hint">💡 <b>Consejo:</b> las buenas calificaciones mejoran tus atributos. Cuidá tu energía entrenando y descansando.</div></div><div class="pc-section-head"><div><span class="pc-kicker">TU FICHA</span><h3>Atributos del jugador</h3></div><span class="pc-overall-pill">OVR '+p.ovr+'</span></div><div class="pc-stat-grid">'+statCards+'</div><div class="pc-career-stats"><div><b>'+p.apps+'</b><small>Partidos</small></div><div><b>'+p.goals+'</b><small>Goles</small></div><div><b>'+p.assists+'</b><small>Asistencias</small></div><div><b>'+p.trophies+'</b><small>Títulos</small></div><div><b>$'+p.money.toLocaleString("es-AR")+'</b><small>Saldo</small></div></div><div class="pc-howto"><b>¿Cómo se juega?</b><span>Entre dos partidos podés hacer <strong>1 entrenamiento</strong> y <strong>1 descanso</strong>. Después de jugar, ambas opciones vuelven a estar disponibles. Las decisiones de carrera aparecerán de forma sorpresa durante la temporada.</span></div><div class="pc-actions"><button class="btn btn-primary" id="pc-next" '+(retired?'disabled':'')+'>'+(seasonDone?"🏆 Cerrar temporada →":"⚽ Jugar próxima fecha →")+'</button><button class="btn btn-secondary" id="pc-train" '+(retired||prep.trained?'disabled':'')+'>🏋️ '+(prep.trained?'Entrenamiento usado':'Entrenar · 1 uso')+'</button><button class="btn btn-secondary" id="pc-rest" '+(retired||prep.rested?'disabled':'')+'>🛌 '+(prep.rested?'Descanso usado':'Descansar · 1 uso')+'</button><button class="btn btn-quiet" id="pc-history">📋 Historial</button><button class="btn btn-quiet" id="pc-slots">Cambiar carrera</button></div><p class="pc-muted">Tu progreso se guarda automáticamente en este navegador.</p></div>');
 $("pc-next").onclick=()=>seasonDone?closeSeason():playMonth();
 $("pc-train").onclick=train;$("pc-rest").onclick=rest;$("pc-history").onclick=history;$("pc-slots").onclick=startScreen;
}
function train(){
 const p=player(),keys=POS[p.position]||POS.Delantero;
 if(p.matchPrep?.trained){toast("Ya entrenaste antes de este partido. La opción vuelve después de jugar.");return dashboard();}
 setView('<div class="pc-subview"><span class="pc-kicker">CENTRO DE ENTRENAMIENTO</span><h2>Elegí tu especialidad</h2><div class="pc-guide-steps"><b>Tu preparación · 1 de 1 entrenamiento disponible</b><span>1. Elegí un atributo · 2. Gastá 15 de energía · 3. Recibí experiencia y volvé al vestuario.</span></div><p>Mejorá un atributo en 1 punto. Cada sesión consume 15 de energía. Los atributos no superan tu potencial ('+p.potential+').</p><div class="pc-training-list">'+keys.map(k=>'<button class="pc-training" data-stat="'+esc(k)+'"><span>＋</span><b>'+esc(k)+'</b><small>Actual: '+p.stats[k]+' · '+(p.stats[k]>=p.potential?'Potencial alcanzado':'Mejorar atributo')+'</small></button>').join("")+'</div><button class="btn btn-quiet" id="pc-cancel">Volver al vestuario</button></div>');
 document.querySelectorAll("[data-stat]").forEach(b=>b.onclick=()=>{const k=b.dataset.stat;if(p.energy<15){toast("Te falta energía. Descansá antes de entrenar.");return;}if(p.stats[k]>=p.potential){toast("Ya alcanzaste tu potencial en este atributo.");return;}p.stats[k]=Math.min(p.potential,p.stats[k]+1+(Math.random()<.25?1:0));p.energy=Math.max(0,p.energy-15);p.matchPrep=p.matchPrep||{trained:false,rested:false};p.matchPrep.trained=true;const old=p.ovr;p.ovr=avg(p);p.careerXP=(p.careerXP||0)+20;p.reputation=Math.min(99,(p.reputation||10)+1);save();if(p.ovr>old)toast("¡Subiste tu OVR! Ahora sos "+p.ovr+".");else toast("Entrenamiento completado: +20 XP.");dashboard();});
 $("pc-cancel").onclick=dashboard;
}
function rest(){
 const p=player();p.matchPrep=p.matchPrep||{trained:false,rested:false};if(p.matchPrep.rested){toast("Ya descansaste antes de este partido. La opción vuelve después de jugar.");return dashboard();}
 const gain=Math.min(100-p.energy,45);
 if(gain<=0){toast("Ya tenés la energía al máximo.");return;}
 p.energy+=gain;p.morale=Math.min(100,p.morale+3);p.matchPrep.rested=true;save();toast("Descanso completado: +"+gain+" de energía.");dashboard();
}
function playMonth(){
 const p=player();if(p.energy<15){toast("No tenés energía suficiente. Usá Recuperar energía.");return dashboard();}
 const rating=Math.max(4.5,Math.min(9.8,5.4+(p.ovr-55)*.075+(p.confidence-50)*.012+(p.energy-60)*.008+(Math.random()-.48)*2));
 const goals=p.position==="Delantero"||p.position==="Extremo"?Math.max(0,Math.floor((rating-6.2)*Math.random()*1.8)):Math.random()<.16?1:0;
 const assists=Math.random()<(p.stats.Pase||55)/180?1:0;
 const win=rating>=6.7&&Math.random()<.58,draw=!win&&Math.random()<.45;
 p.apps++;p.goals+=goals;p.assists+=assists;if(win)p.wins++;
 p.energy=Math.max(0,p.energy-18);p.confidence=Math.max(25,Math.min(98,p.confidence+(rating>=7?5:-3)));p.morale=Math.max(20,Math.min(100,p.morale+(win?4:draw?1:-3)));
 let improved="";if(rating>=7.5){const k=keysForPosition(p).sort((a,b)=>p.stats[b]-p.stats[a])[0];if(p.stats[k]<p.potential){p.stats[k]=Math.min(p.potential,p.stats[k]+1);improved=" ¡Mejoraste "+k+"!";}p.ovr=avg(p);}
 const earned=35+Math.round(rating*5)+(win?30:0)+goals*12+assists*8;p.careerXP=(p.careerXP||0)+earned;p.reputation=Math.min(99,(p.reputation||10)+(rating>=7.5?2:win?1:0));
 p.history.push({season:p.season,month:p.month+1,rating:Number(rating.toFixed(1)),goals,assists,win,draw,xp:earned});
 p.month++;p.matchPrep={trained:false,rested:false};save();
 const result=win?"Victoria":draw?"Empate":"Derrota";
 const surprise=Math.random()<.32?EVENTS[Math.floor(Math.random()*EVENTS.length)]:null;
 const feedback=rating>=7.5?"¡Figura del partido! El cuerpo técnico quedó impresionado.":rating<6?"Partido difícil. Entrená para recuperar tu mejor nivel.":"Buen trabajo. Seguí sumando minutos y experiencia.";
 setView('<div class="pc-match-report"><span class="pc-kicker">INFORME DE PARTIDO · TEMPORADA '+p.season+'</span><h2>'+esc(["Agosto","Septiembre","Octubre","Noviembre","Diciembre","Enero","Febrero","Marzo","Abril","Mayo"][p.month-1])+'</h2><div class="pc-result-banner '+(win?'is-win':draw?'is-draw':'is-loss')+'"><span>'+ (win?'🏆':draw?'🤝':'⚡')+'</span><b>'+result+'</b><small>Tu rendimiento en la fecha</small></div><div class="pc-rating">'+rating.toFixed(1)+'<small>CALIFICACIÓN</small></div><div class="pc-report-grid"><div><b>'+goals+'</b><small>Goles</small></div><div><b>'+assists+'</b><small>Asistencias</small></div><div><b>'+p.confidence+'%</b><small>Confianza DT</small></div><div><b>+'+earned+'</b><small>Experiencia XP</small></div></div><p class="pc-event-copy">'+feedback+improved+'</p><button class="btn btn-primary" id="pc-report-ok">Continuar →</button></div>');
 $("pc-report-ok").onclick=()=>surprise?careerEvent(surprise):dashboard();
}
function keysForPosition(p){return POS[p.position]||POS.Delantero;}
function closeSeason(){
 const p=player(),base=p.seasonStart||{apps:0,goals:0,assists:0,wins:0};
 const played=p.apps-base.apps,seasonGoals=p.goals-base.goals,seasonWins=p.wins-base.wins,seasonAssists=p.assists-base.assists;
 const objectives=[{name:"Sumá minutos",v:played,target:5,reward:120},{name:"Goleador",v:seasonGoals,target:3,reward:160},{name:"Jugador de equipo",v:seasonAssists,target:2,reward:130},{name:"Mentalidad ganadora",v:seasonWins,target:3,reward:150}];
 const completed=objectives.filter(o=>o.v>=o.target);const bonus=completed.reduce((n,o)=>n+o.reward,0);
 const promoted=p.ovr>=65&&seasonWins>=4&&Math.random()<.62,old=p.league;
 if(promoted){p.league=p.league==="Primera D"?"Primera C":p.league==="Primera C"?"Primera B":p.league==="Primera B"?"Primera Nacional":p.league==="Primera Nacional"?"Primera":"Primera";p.club=CLUBS[Math.floor(Math.random()*CLUBS.length)];}
 p.season++;p.month=0;p.matchPrep={trained:false,rested:false};p.age++;p.energy=100;p.confidence=Math.min(90,p.confidence+8);p.money+=Math.max(400,p.ovr*18);p.careerXP=(p.careerXP||0)+bonus+100;if(seasonGoals>=8){p.awards++;p.trophies+=Math.random()<.25?1:0;}
 p.seasonStart={apps:p.apps,goals:p.goals,assists:p.assists,wins:p.wins};
 const msg=promoted?"¡Ascendiste! "+old+" → "+p.league+".":"Terminaste la temporada en "+p.league+".";
 save();setView('<div class="pc-match-report"><span class="pc-kicker">CIERRE DE TEMPORADA</span><h2>¡Temporada completada!</h2><div class="pc-season-summary"><b>'+p.ovr+' OVR</b><span>'+played+' partidos · '+seasonGoals+' goles · '+seasonAssists+' asistencias</span></div><div class="pc-season-awards"><b>Objetivos cumplidos: '+completed.length+'/4</b><strong>+'+(bonus+100)+' XP</strong></div><div class="pc-season-objectives">'+objectives.map(o=>'<div class="pc-season-objective"><span>'+(o.v>=o.target?'✓':'○')+' '+o.name+'</span><b>'+Math.min(o.v,o.target)+'/'+o.target+'</b></div>').join("")+'</div><p class="pc-event-copy">'+msg+'</p><p>Recibiste tu nuevo salario y recuperaste toda la energía. ¡A preparar la próxima temporada!</p><button class="btn btn-primary" id="pc-season-ok">Comenzar temporada '+p.season+' →</button></div>');
 $("pc-season-ok").onclick=dashboard;
}
const EVENTS=[
 {q:"Un periodista te pregunta por la falta de minutos. ¿Qué respondés?",a:"Voy a trabajar para ganarme el lugar",b:"Exijo ser titular",good:0},
 {q:"Un representante te ofrece una prueba en otro club. ¿Qué hacés?",a:"Me concentro en mi equipo actual",b:"Escucho la propuesta",good:1},
 {q:"El DT te pide jugar en una posición distinta.",a:"Acepto el desafío",b:"Me niego: quiero jugar en mi puesto",good:0},
 {q:"Tenés una semana libre. ¿Cómo la aprovechás?",a:"Entreno por mi cuenta",b:"Descanso con amigos",good:0}
];
function careerEvent(e){
 const p=player();
 setView('<div class="pc-subview pc-surprise-event"><span class="pc-kicker">⚡ EVENTO ALEATORIO · FUERA DE LA CANCHA</span><h2>¡Oportunidad inesperada!</h2><p class="pc-event-intro">En medio de la temporada apareció una situación que puede cambiar tu camino. Leé las opciones y elegí cómo actuar.</p><p class="pc-event-copy">'+e.q+'</p><div class="pc-choice-list"><button class="pc-choice" data-choice="0"><small>OPCIÓN A</small>'+e.a+'</button><button class="pc-choice" data-choice="1"><small>OPCIÓN B</small>'+e.b+'</button></div></div>');
 document.querySelectorAll("[data-choice]").forEach(b=>b.onclick=()=>{const ok=Number(b.dataset.choice)===e.good;p.confidence=Math.max(20,Math.min(99,p.confidence+(ok?7:-5)));p.morale=Math.max(20,Math.min(100,p.morale+(ok?5:-4)));p.money+=ok?100:0;p.lastEvent=e.q;save();setView('<div class="pc-match-report"><span class="pc-kicker">DECISIÓN REGISTRADA</span><h2>'+(ok?"Buena decisión":"No salió como esperabas")+'</h2><p>'+ (ok?"Tu entorno valora tu actitud.":"La decisión generó algunas dudas en el cuerpo técnico.")+'</p><button class="btn btn-primary" id="pc-event-ok">Volver</button></div>');$("pc-event-ok").onclick=dashboard;});
 $("pc-cancel").onclick=dashboard;
}
function history(){
 const p=player(),rows=p.history.slice().reverse().slice(0,20).map(h=>'<div class="pc-history-row"><span>T'+h.season+' · Mes '+h.month+'</span><b>'+h.rating.toFixed(1)+'</b><small>'+(h.goals?'⚽ '+h.goals:'—')+' '+(h.assists?'· 🎯 '+h.assists:'')+'</small></div>').join("");
 setView('<div class="pc-subview"><span class="pc-kicker">TU TRAYECTORIA</span><h2>Historial de partidos</h2><div class="pc-history-list">'+(rows||"<p>Todavía no jugaste partidos.</p>")+'</div><button class="btn btn-quiet" id="pc-cancel">Volver</button><button class="btn btn-danger" id="pc-retire">Retirarme</button></div>');
 $("pc-cancel").onclick=dashboard;
 $("pc-retire").onclick=()=>{if(confirm("¿Seguro que querés retirar a "+p.name+"? Esta carrera quedará archivada.")){p.retired=true;save();startScreen();}};
}
function toast(msg){const el=document.createElement("div");el.className="pc-toast";el.textContent=msg;document.body.appendChild(el);setTimeout(()=>el.remove(),2300);}
document.addEventListener("career:shown",startScreen);
if($("app-career")&&!$("app-career").hidden)startScreen();
})();