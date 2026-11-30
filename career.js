(function(){
"use strict";
const KEY="futbolTotal.playerCareer.v1";
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const POS={Delantero:["Definición","Ritmo","Regate","Pase","Físico"],Extremo:["Ritmo","Regate","Definición","Pase","Físico"],Mediocampista:["Pase","Regate","Físico","Definición","Ritmo"],Defensor:["Defensa","Físico","Pase","Ritmo","Regate"],Arquero:["Reflejos","Atajada","Saque","Físico","Juego aéreo"]};
const CLUBS=["Atlético del Sur","Deportivo Barrial","Unión del Parque","Sportivo Central","Juventud FC","Estrella del Oeste"];
const defaults=()=>({name:"",country:"Argentina",position:"Delantero",age:17,club:"",league:"Primera D",season:1,month:0,ovr:58,potential:84,energy:90,confidence:62,morale:70,money:1200,goals:0,assists:0,apps:0,wins:0,trophies:0,awards:0,history:[],stats:{Ritmo:58,Definición:60,Regate:58,Pase:55,Físico:57,Defensa:42,Reflejos:55,Atajada:55,Saque:55,"Juego aéreo":52},lastEvent:"",retired:false});
let slots=[];try{slots=JSON.parse(localStorage.getItem(KEY)||"[]");if(!Array.isArray(slots))slots=[];}catch(e){slots=[];}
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
  p.ovr=avg(p);slots.push(p);current=slots.length-1;save();dashboard();
 };
}
function dashboard(){
 const p=player();if(!p)return startScreen();
 const monthNames=["Agosto","Septiembre","Octubre","Noviembre","Diciembre","Enero","Febrero","Marzo","Abril","Mayo"];
 const statCards=Object.entries(p.stats).filter(([k])=>(POS[p.position]||POS.Delantero).includes(k)).map(([k,v])=>'<div class="pc-stat"><span>'+esc(k)+'</span><b>'+v+'</b><i><em style="width:'+v+'%"></em></i></div>').join("");
 const next=monthNames[p.month]||"Fin de temporada";
 const seasonDone=p.month>=10;
 setView('<div class="pc-dashboard"><div class="pc-player-card"><div class="pc-player-card-top"><span>FÚTBOL TOTAL · PLAYER</span><span class="pc-live">● '+(p.retired?"RETIRADO":"EN ACTIVIDAD")+'</span></div><div class="pc-card-main"><div class="pc-avatar">'+(p.position==="Arquero"?"🧤":p.position==="Defensor"?"🛡️":p.position==="Mediocampista"?"🎯":p.position==="Extremo"?"⚡":"⚽")+'</div><div><small>'+esc(p.country)+' · '+esc(p.position)+'</small><h2>'+esc(p.name)+'</h2><span>'+esc(p.club)+' · '+esc(p.league)+'</span></div><strong class="pc-ovr">'+p.ovr+'<small>OVR</small></strong></div><div class="pc-card-footer"><span>EDAD <b>'+p.age+'</b></span><span>TEMPORADA <b>'+p.season+'</b></span><span>CONFIANZA <b>'+p.confidence+'%</b></span><span>ENERGÍA <b>'+p.energy+'%</b></span></div></div><div class="pc-section-head"><div><span class="pc-kicker">CENTRO DE RENDIMIENTO</span><h3>Tu temporada</h3></div><span class="pc-season-tag">'+esc(p.league)+' · '+p.season+'</span></div><div class="pc-progress"><div><span>Temporada '+p.season+'</span><b>'+(p.month*10)+'%</b></div><i><em style="width:'+(p.month*10)+'%"></em></i><small>Próximo mes: '+(seasonDone?"Mercado de pases":next)+'</small></div><div class="pc-stat-grid">'+statCards+'</div><div class="pc-career-stats"><div><b>'+p.apps+'</b><small>Partidos</small></div><div><b>'+p.goals+'</b><small>Goles</small></div><div><b>'+p.assists+'</b><small>Asistencias</small></div><div><b>'+p.trophies+'</b><small>Títulos</small></div><div><b>$'+p.money.toLocaleString("es-AR")+'</b><small>Saldo</small></div></div><div class="pc-actions"><button class="btn btn-primary" id="pc-next">'+(seasonDone?"Cerrar temporada →":"Jugar "+next+" →")+'</button><button class="btn btn-secondary" id="pc-train">🏋️ Entrenar</button><button class="btn btn-secondary" id="pc-event">💬 Decisión de carrera</button><button class="btn btn-quiet" id="pc-history">📋 Historial</button><button class="btn btn-quiet" id="pc-slots">Cambiar carrera</button></div><p class="pc-muted">Los resultados se calculan con tus atributos, energía y confianza. Cada decisión puede cambiar tu camino.</p></div>');
 $("pc-next").onclick=()=>seasonDone?closeSeason():playMonth();
 $("pc-train").onclick=train;
 $("pc-event").onclick=careerEvent;
 $("pc-history").onclick=history;
 $("pc-slots").onclick=startScreen;
}
function train(){
 const p=player(),keys=POS[p.position]||POS.Delantero;
 setView('<div class="pc-subview"><span class="pc-kicker">PLAN DE ENTRENAMIENTO</span><h2>Elegí qué mejorar</h2><p>Entrenar aumenta un atributo, pero consume energía.</p><div class="pc-training-list">'+keys.map(k=>'<button class="pc-training" data-stat="'+esc(k)+'"><span>＋</span><b>'+esc(k)+'</b><small>Mejorar '+esc(k)+'</small></button>').join("")+'</div><button class="btn btn-quiet" id="pc-cancel">Volver al vestuario</button></div>');
 document.querySelectorAll("[data-stat]").forEach(b=>b.onclick=()=>{const k=b.dataset.stat;if(p.energy<15){alert("Necesitás recuperar energía antes de entrenar.");return;}p.stats[k]=Math.min(99,p.stats[k]+(Math.random()<.3?2:1));p.energy=Math.max(0,p.energy-15);p.ovr=avg(p);save();dashboard();});
 $("pc-cancel").onclick=dashboard;
}
function playMonth(){
 const p=player();if(p.energy<15){p.energy=Math.min(100,p.energy+35);p.confidence=Math.max(25,p.confidence-2);save();toast("El cuerpo pidió descanso. Recuperaste energía.");dashboard();return;}
 const rating=Math.max(4.5,Math.min(9.8,5.4+(p.ovr-55)*.075+(p.confidence-50)*.012+(p.energy-60)*.008+(Math.random()-.48)*2));
 const goals=p.position==="Delantero"||p.position==="Extremo"?Math.max(0,Math.floor((rating-6.5)*Math.random()*1.8)):Math.random()<.12?1:0;
 const assists=Math.random()<(p.stats.Pase||55)/180?1:0;
 const win=rating>=6.7&&Math.random()<.58;
 p.apps++;p.goals+=goals;p.assists+=assists;if(win)p.wins++;
 p.energy=Math.max(15,p.energy-18);p.confidence=Math.max(25,Math.min(98,p.confidence+(rating>=7?5:-3)));p.morale=Math.max(20,Math.min(100,p.morale+(win?4:-3)));
 if(rating>=7.5){const k=(POS[p.position]||POS.Delantero).sort((a,b)=>p.stats[b]-p.stats[a])[0];p.stats[k]=Math.min(99,p.stats[k]+1);p.ovr=avg(p);}
 p.history.push({season:p.season,month:p.month+1,rating:Number(rating.toFixed(1)),goals,assists,win});
 p.month++;save();
 const result=rating>=7.5?"¡Actuación destacada! Tu entrenador quedó impresionado.":rating<6?"Mes complicado. Vas a tener que recuperar tu lugar.":"Cumpliste y sumaste minutos.";
 setView('<div class="pc-match-report"><span class="pc-kicker">INFORME DEL MES · '+p.season+'</span><h2>'+esc(["Agosto","Septiembre","Octubre","Noviembre","Diciembre","Enero","Febrero","Marzo","Abril","Mayo"][p.month-1])+'</h2><div class="pc-rating">'+rating.toFixed(1)+'<small>CALIFICACIÓN</small></div><div class="pc-report-line"><span>Resultado</span><b>'+(win?"Victoria":rating<6?"Derrota":"Empate")+'</b></div><div class="pc-report-line"><span>Goles</span><b>'+goals+'</b></div><div class="pc-report-line"><span>Asistencias</span><b>'+assists+'</b></div><div class="pc-report-line"><span>Confianza del DT</span><b>'+p.confidence+'%</b></div><p class="pc-event-copy">'+result+'</p><button class="btn btn-primary" id="pc-report-ok">Continuar →</button></div>');
 $("pc-report-ok").onclick=dashboard;
}
function closeSeason(){
 const p=player();const seasonGoals=p.history.filter(h=>h.season===p.season).reduce((n,h)=>n+h.goals,0);
 const promoted=p.ovr>=65&&p.wins>=4&&Math.random()<.62;
 const old=p.league;
 if(promoted){p.league=p.league==="Primera D"?"Primera C":p.league==="Primera C"?"Primera B":p.league==="Primera B"?"Primera Nacional":p.league==="Primera Nacional"?"Primera":"Primera";p.club=CLUBS[Math.floor(Math.random()*CLUBS.length)];}
 p.season++;p.month=0;p.age++;p.energy=100;p.confidence=Math.min(90,p.confidence+8);p.money+=Math.max(400,p.ovr*18);if(seasonGoals>=8){p.awards++;p.trophies+=Math.random()<.25?1:0;}
 const msg=promoted?"¡Ascendiste! "+old+" → "+p.league+".":"Terminaste la temporada en "+p.league+".";
 save();setView('<div class="pc-match-report"><span class="pc-kicker">FIN DE TEMPORADA</span><h2>Temporada '+(p.season-1)+' completada</h2><div class="pc-season-summary"><b>'+p.ovr+' OVR</b><span>'+p.apps+' partidos · '+p.goals+' goles · '+p.assists+' asistencias</span></div><p class="pc-event-copy">'+msg+'</p><p>Nuevo contrato: $'+p.money.toLocaleString("es-AR")+' disponibles. Tu carrera continúa.</p><button class="btn btn-primary" id="pc-season-ok">Comenzar temporada '+p.season+' →</button></div>');
 $("pc-season-ok").onclick=dashboard;
}
const EVENTS=[
 {q:"Un periodista te pregunta por la falta de minutos. ¿Qué respondés?",a:"Voy a trabajar para ganarme el lugar",b:"Exijo ser titular",good:0},
 {q:"Un representante te ofrece una prueba en otro club. ¿Qué hacés?",a:"Me concentro en mi equipo actual",b:"Escucho la propuesta",good:1},
 {q:"El DT te pide jugar en una posición distinta.",a:"Acepto el desafío",b:"Me niego: quiero jugar en mi puesto",good:0},
 {q:"Tenés una semana libre. ¿Cómo la aprovechás?",a:"Entreno por mi cuenta",b:"Descanso con amigos",good:0}
];
function careerEvent(){
 const p=player(),e=EVENTS[Math.floor(Math.random()*EVENTS.length)];
 setView('<div class="pc-subview"><span class="pc-kicker">FUERA DE LA CANCHA</span><h2>Una decisión importante</h2><p class="pc-event-copy">'+e.q+'</p><div class="pc-choice-list"><button class="pc-choice" data-choice="0">'+e.a+'</button><button class="pc-choice" data-choice="1">'+e.b+'</button></div><button class="btn btn-quiet" id="pc-cancel">Dejar para después</button></div>');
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
document.addEventListener("click",e=>{if(e.target.closest("#mode-career"))document.dispatchEvent(new CustomEvent("career:shown"));});
if($("app-career")&&!$("app-career").hidden)startScreen();
})();