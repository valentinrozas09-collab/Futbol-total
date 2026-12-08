/*
 * Fútbol Arena 4v4 — juego propio de Fútbol Total (fútbol de discos visto desde arriba).
 * - Dos equipos de 4: arquero (ARQ), defensor (DEF), mediocampista (MED) y delantero (DEL).
 * - Controlás un puesto (o uno al azar); tus 3 compañeros y los 4 rivales son IA especializada.
 * - Controles: flechas/WASD para moverte, Espacio/X para patear (mantener = patea al tocar la pelota),
 *   P para pausar. En pantallas táctiles: joystick a la izquierda y botón de patear a la derecha.
 */
(function () {
  "use strict";
  const ftEmit = (type, detail) => document.dispatchEvent(new CustomEvent("ft:" + type, { detail: Object.assign({ mode: "arena" }, detail || {}) }));
  const root = document.getElementById("arena-content");
  if (!root) return;

  // ---------------------------------------------------------------- Constantes del campo y la física
  const W = 960, H = 520;                     // tamaño lógico del lienzo
  const FX0 = 50, FX1 = W - 50, FY0 = 40, FY1 = H - 40; // límites de la cancha
  const CX = W / 2, CY = H / 2;
  const GOAL_H = 140, GOAL_D = 34;            // alto del arco y profundidad de la red
  const GY0 = CY - GOAL_H / 2, GY1 = CY + GOAL_H / 2;
  const PR = 15, BR = 9, POST_R = 6;          // radios: jugador, pelota, palo
  // Jugadores: aceleración hacia la velocidad deseada, frenado más fuerte al soltar o al cambiar de sentido
  const P_ACCEL = 0.3, P_BRAKE = 0.42, P_MAX = 3.0;
  // Pelota: resistencia del aire (proporcional) + rozamiento del césped (constante) hasta detenerse
  const B_DAMP = 0.992, B_ROLL = 0.018, B_STOP = 0.05, B_MAX = 15;
  const SUBSTEPS = 3;                       // subpasos por cuadro: evita que la pelota atraviese palos o jugadores
  const WALL_REST = 0.72, WALL_FRICTION = 0.92, POST_REST = 0.8;
  const KICK = 11, KICK_RANGE = PR + BR + 5, KICK_COOLDOWN = 10;
  const ROLES = ["GK", "DF", "MF", "FW"];
  const ROLE_ES = { GK: "ARQ", DF: "DEF", MF: "MED", FW: "DEL" };
  const ROLE_NAME = { GK: "Arquero", DF: "Defensor", MF: "Mediocampista", FW: "Delantero" };
  // Atributos por puesto (se aplican a la IA y también a tu jugador según el puesto que elijas).
  // speed: velocidad · mass: fuerza en los choques · passAcc/shotAcc: error de pase/remate (menos = más preciso)
  // power: fuerza de remate · control: control de pelota · carry: cuadros máximos conduciendo · react: rapidez de reacción
  const ROLE_ATTR = {
    GK: { speed: 0.94, mass: 1.6,  passAcc: 0.8, shotAcc: 1.0,  power: 1.08, control: 0.8, carry: 30, react: 0.5 },
    DF: { speed: 0.97, mass: 1.35, passAcc: 0.7, shotAcc: 1.2,  power: 1.0,  control: 0.9, carry: 40, react: 1 },
    MF: { speed: 1.03, mass: 1.0,  passAcc: 0.4, shotAcc: 0.85, power: 1.0,  control: 1.1, carry: 60, react: 0.75 },
    FW: { speed: 1.07, mass: 0.9,  passAcc: 0.8, shotAcc: 0.5,  power: 1.1,  control: 1.6, carry: 90, react: 1 },
  };
  const ROLE_SKILL = {
    GK: "Reflejos y salidas: barre el área y lanza el contraataque",
    DF: "Fuerza y quite: le saca la pelota al rival que conduce cerca",
    MF: "Visión: pase más preciso y pase filtrado al espacio",
    FW: "Velocidad y definición: desmarque al espacio, remate fuerte y mejor control",
  };
  const DIFF = {
    easy:   { label: "Fácil",   rival: { speed: 0.82, react: 8,  noise: 0.28, power: 0.85 }, mate: { speed: 0.95, react: 4, noise: 0.14, power: 0.95 } },
    normal: { label: "Normal",  rival: { speed: 0.97, react: 4,  noise: 0.14, power: 0.95 }, mate: { speed: 0.97, react: 4, noise: 0.14, power: 0.95 } },
    hard:   { label: "Difícil", rival: { speed: 1.14, react: 2,  noise: 0.04, power: 1.08 }, mate: { speed: 1.0,  react: 3, noise: 0.1,  power: 1.0 } },
  };
  const DURATIONS = [2, 3, 5];
  const POSTS = [[FX0, GY0], [FX0, GY1], [FX1, GY0], [FX1, GY1]];

  // ---------------------------------------------------------------- Estado
  let cfg = { role: "random", difficulty: "normal", minutes: 3 };
  let st = null, raf = null, lastT = 0, acc = 0, visible = false;
  const keys = {};
  const touch = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, kick: false, foul: false };

  const len = (x, y) => Math.hypot(x, y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a) => a[Math.floor(Math.random() * a.length)];

  function makeTeam(side) {
    return ROLES.map((role, i) => ({ side, role, x: 0, y: 0, vx: 0, vy: 0, cool: 0, human: false, ai: { tx: 0, ty: 0, timer: i * 2, kickT: null } }));
  }
  // Lado 0 = tu equipo, ataca hacia la derecha. Lado 1 = rival, ataca hacia la izquierda.
  const attackDir = (side) => (side === 0 ? 1 : -1);
  const ownGoalX = (side) => (side === 0 ? FX0 : FX1);
  const oppGoalX = (side) => (side === 0 ? FX1 : FX0);

  function newMatch() {
    const role = cfg.role === "random" ? rnd(ROLES) : cfg.role;
    st = {
      teams: [makeTeam(0), makeTeam(1)],
      ball: { x: CX, y: CY, vx: 0, vy: 0 },
      score: [0, 0], time: cfg.minutes * 60, frames: 0,
      phase: "kickoff", phaseT: 90, kickoffSide: Math.random() < 0.5 ? 0 : 1,
      paused: false, over: false, msg: "", lastTouch: null, humanRole: role,
      fouls: [0, 0], foulCool: 0, set: null,
    };
    st.teams[0].find((p) => p.role === role).human = true;
    resetPositions();
    render();
    start();
  }

  function resetPositions() {
    const b = st.ball; b.x = CX; b.y = CY; b.vx = b.vy = 0;
    for (const team of st.teams) {
      for (const p of team) {
        const d = attackDir(p.side), own = ownGoalX(p.side), L = FX1 - FX0;
        const depth = { GK: 0.03, DF: 0.2, MF: 0.34, FW: 0.46 }[p.role];
        p.x = own + d * L * depth;
        p.y = CY + ({ GK: 0, DF: -50, MF: 60, FW: -20 }[p.role]) * (p.side === 0 ? 1 : -1);
        p.vx = p.vy = 0; p.cool = 0;
      }
    }
    // El equipo que saca pone a su delantero junto a la pelota
    const taker = st.teams[st.kickoffSide].find((p) => p.role === "FW");
    taker.x = CX - attackDir(st.kickoffSide) * (PR + BR + 2); taker.y = CY;
    b.px = b.x; b.py = b.y; b.trail = [];
    for (const team of st.teams) for (const p of team) { p.px = p.x; p.py = p.y; p.dir = p.side === 0 ? 0 : Math.PI; }
    st.phase = "kickoff"; st.phaseT = 75;
  }

  // ---------------------------------------------------------------- Entrada del jugador
  function humanInput() {
    let x = 0, y = 0;
    if (keys.ArrowLeft || keys.KeyA) x -= 1;
    if (keys.ArrowRight || keys.KeyD) x += 1;
    if (keys.ArrowUp || keys.KeyW) y -= 1;
    if (keys.ArrowDown || keys.KeyS) y += 1;
    if (touch.active) { x = touch.dx; y = touch.dy; }
    const l = len(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y, kick: !!(keys.Space || keys.KeyX || touch.kick), foul: !!(keys.KeyF || touch.foul) };
  }

  // ---------------------------------------------------------------- IA por puesto
  // Utilidades de geometría y predicción
  function allPlayers() { return st.teams[0].concat(st.teams[1]); }
  const goalCenter = (x) => ({ x, y: CY });
  function distToSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1);
    return { d: len(px - (ax + vx * t), py - (ay + vy * t)), t };
  }
  // Posición de la pelota dentro de t cuadros (con el frenado del césped)
  // Avance de la pelota según el modelo de frenado (aire + césped)
  function ballSpeedAfter(v) { v *= B_DAMP; return v > B_ROLL + B_STOP ? v - B_ROLL : 0; }
  // Trayectoria prevista de la pelota (se calcula una vez por cuadro y se reutiliza)
  let predCache = { frame: -1, pts: null };
  function predictBall(t) {
    const b = st.ball;
    if (predCache.frame !== st.frames || predCache.pts === null || predCache.ref !== b) {
      const pts = [{ x: b.x, y: b.y }];
      let x = b.x, y = b.y, sp = len(b.vx, b.vy); const ux = sp ? b.vx / sp : 0, uy = sp ? b.vy / sp : 0;
      for (let i = 1; i <= 130; i++) { sp = ballSpeedAfter(sp); x += ux * sp; y += uy * sp; pts.push({ x, y }); }
      predCache = { frame: st.frames, pts, ref: b };
    }
    const q = predCache.pts[Math.min(t, 130)];
    return { x: clamp(q.x, FX0 + BR, FX1 - BR), y: clamp(q.y, FY0 + BR, FY1 - BR) };
  }
  // Velocidad inicial para que la pelota recorra "dist" y llegue con "arrive" de velocidad
  const PASS_ARRIVE = 3.2; // velocidad con la que el pase llega al compañero (firme, difícil de cortar)
  const PASS_TABLE = (() => {
    const out = [];
    for (let v0 = 2; v0 <= B_MAX; v0 += 0.05) { let v = v0, d = 0; while (v > PASS_ARRIVE) { v = ballSpeedAfter(v); d += v; } out.push([v0, d]); }
    return out;
  })();
  // Cuadros que tarda la pelota en recorrer "dist" con velocidad inicial v0
  function travelFrames(v0, dist) {
    let v = v0, d = 0, f = 0;
    while (d < dist && v > 0 && f < 300) { v = ballSpeedAfter(v); d += v; f++; }
    return f;
  }
  function speedForDistance(dist) {
    for (const [v0, d] of PASS_TABLE) if (d >= dist) return v0;
    return B_MAX;
  }
  const speedOf = (p) => P_MAX * ROLE_ATTR[p.role].speed * (p.human ? 1 : (p.side === 0 ? DIFF[cfg.difficulty].mate : DIFF[cfg.difficulty].rival).speed);
  // Primer punto de la trayectoria de la pelota al que el jugador llega a tiempo
  function interceptFor(p) {
    const sp = speedOf(p);
    for (let t = 0; t <= 120; t += 4) {
      const q = predictBall(t);
      if (len(q.x - p.x, q.y - p.y) - (PR + BR) <= sp * t + 6) return { x: q.x, y: q.y, t };
    }
    const q = predictBall(120); return { x: q.x, y: q.y, t: 999 };
  }
  function nearestOpp(side, x, y) {
    let best = null, d = Infinity;
    for (const o of st.teams[1 - side]) { const dd = len(o.x - x, o.y - y); if (dd < d) { d = dd; best = o; } }
    return { p: best, d };
  }
  // Quién controla la pelota (jugador pegado a ella y más cerca que nadie)
  function ballOwner() {
    const b = st.ball; let best = null, d = Infinity;
    for (const p of allPlayers()) { const dd = len(p.x - b.x, p.y - b.y); if (dd < d) { d = dd; best = p; } }
    return d < PR + BR + 14 ? best : null;
  }
  // Va a la pelota; cerca de su propio arco entra por el lado del arco para no empujarla adentro
  function safeApproach(p, it) {
    const own = ownGoalX(p.side), d = attackDir(p.side);
    const distOwn = len(it.x - own, it.y - CY);
    if (distOwn < 230 && (p.x - it.x) * d > -PR) {
      // Está "delante" de la pelota mirando a su arco: primero se pone entre la pelota y el arco
      const gx = own - it.x, gy = CY - it.y, l = len(gx, gy) || 1;
      p.ai.tx = it.x + gx / l * (PR + BR + 8); p.ai.ty = it.y + gy / l * (PR + BR + 8);
      return;
    }
    p.ai.tx = it.x; p.ai.ty = it.y;
  }
  function inOwnBox(side, x, y) {
    const own = ownGoalX(side);
    return Math.abs(x - own) < 130 && y > CY - 150 && y < CY + 150;
  }

  // ---------- Evaluación de remate: busca el rincón que el arquero cubre peor y sin piernas en el medio
  function bestShot(p) {
    const b = st.ball, d = attackDir(p.side), gx = oppGoalX(p.side);
    const dist = Math.abs(gx - b.x);
    if (dist > 360 || (gx - b.x) * d < 0) return null;
    const angle = Math.abs(Math.atan2(GY1 - b.y, Math.abs(gx - b.x)) - Math.atan2(GY0 - b.y, Math.abs(gx - b.x))); // ángulo visible del arco
    let best = null;
    for (const ay of [GY0 + 13, CY - 32, CY + 32, GY1 - 13]) {
      let block = Infinity, gkCover = Infinity;
      for (const o of st.teams[1 - p.side]) {
        const r = distToSegment(o.x, o.y, b.x, b.y, gx, ay);
        if (r.t < 0.02) continue;
        if (o.role === "GK") gkCover = Math.min(gkCover, r.d - r.t * 55); // el arquero llega más lejos si el tiro es largo
        else block = Math.min(block, r.d);
      }
      const q = (block < PR + BR + 2 ? 0.1 : 1) * clamp((gkCover + 10) / 45, 0.05, 1.2);
      if (!best || q > best.q) best = { x: gx + d * 12, y: ay, q };
    }
    best.q *= clamp(angle / 0.45, 0, 1.3) * clamp(1.15 - dist / 380, 0, 1);
    best.shot = true; best.power = KICK;
    return best;
  }

  // ---------- Evaluación de pase: línea libre de rivales, pase al espacio por delante del compañero
  function bestPass(p, prof) {
    const b = st.ball, d = attackDir(p.side);
    let best = null;
    const pressured = nearestOpp(p.side, b.x, b.y).d < 60;
    for (const m of st.teams[p.side]) {
      if (m === p) continue;
      if (m.role === "GK" && (b.x - ownGoalX(p.side)) * d > 200) continue; // al arquero solo si estamos atrás
      const lead = m.role === "FW" || m.role === "MF" ? 28 : 12;
      const fx = m.x + m.vx * 10, fy = m.y + m.vy * 10;
      // Destinos posibles: al pie con ventaja (el de siempre), al espacio por delante y a cada costado
      const targets = [[fx + d * lead, fy], [fx + d * (lead + 35), fy], [fx + d * 15, fy - 35], [fx + d * 15, fy + 35]];
      for (let ti = 0; ti < targets.length; ti++) { const [rx, ry] = targets[ti];
        const extra = ti === 0 ? 0 : 1; // destinos nuevos: más exigentes que el pase al pie
        const tx = clamp(rx, FX0 + 20, FX1 - 20), ty = clamp(ry, FY0 + 20, FY1 - 20);
        const segLen = len(tx - b.x, ty - b.y);
        // Pases cortos (desde 30 px) para combinar
        if (segLen < 30 || segLen > (p.role === "GK" && m.role === "FW" ? 650 : 430)) continue;
        const power = clamp(speedForDistance(segLen), 3.6, KICK * 0.95);
        // El receptor tiene que poder llegar al destino, y antes que cualquier rival
        const recvT = Math.max(0, len(m.x - tx, m.y - ty) - PR) / speedOf(m);
        if (recvT > travelFrames(power, segLen) + 6) continue;
        let oppToTarget = Infinity;
        for (const o of st.teams[1 - p.side]) oppToTarget = Math.min(oppToTarget, Math.max(0, len(o.x - tx, o.y - ty) - PR) / speedOf(o));
        if (recvT > oppToTarget - (extra ? 10 : 4)) continue;
        // Regla de seguridad original: cuanto más lejos va la pelota, más tiempo tiene el rival para cortarla
        let lane = Infinity;
        for (const o of st.teams[1 - p.side]) {
          const r = distToSegment(o.x, o.y, b.x, b.y, tx, ty);
          lane = Math.min(lane, r.d - r.t * segLen * 0.135 * (speedOf(o) / 2.75));
        }
        if (lane < (extra ? 36 : 26)) continue;
        const progress = (tx - b.x) * d;
        const free = Math.min(nearestOpp(p.side, tx, ty).d, 140);
        const shotThreat = Math.max(0, 1 - Math.abs(oppGoalX(p.side) - tx) / 330) * (Math.abs(ty - CY) < 150 ? 1 : 0.4);
        let v = progress * 0.55 + free * 0.7 + Math.min(lane, 90) * 0.4 + shotThreat * 120 - segLen * 0.08;
        // Pases hacia atrás solo si no hay otra opción (bajo presión, el pase de seguridad pesa menos en contra)
        if (progress < -20) v -= pressured ? 20 : 60;
        // Devolución de la pared: el compañero que acaba de pasar y pica hacia adelante es buena opción
        if (m.ai.giveGo > st.frames && progress > 0) v += 35;
        if (!best || v > best.v) best = { x: tx, y: ty, v, pass: true, to: m, power };
      }
    }
    // Pase filtrado al espacio detrás del último defensor (especialidad del mediocampista).
    // Vale si el delantero llega a tiempo a recibir y ningún rival de campo llega antes que la pelota.
    if (p.role === "MF" || p.role === "GK" || p.role === "DF") {
      const fw = st.teams[p.side].find((m) => m.role === "FW" && m !== p);
      const defs = st.teams[1 - p.side].filter((o) => o.role !== "GK");
      if (fw && defs.length) {
        const lastDef = defs.reduce((a, o) => ((o.x - a.x) * d > 0 ? o : a));
        const edge = oppGoalX(p.side) - d * 140; // el área es del arquero
        const maxLen = p.role === "MF" ? 480 : 650;
        for (const ahead of [40, 75, 110]) {
          let tx = lastDef.x + d * ahead; if ((tx - edge) * d > 0) tx = edge;
          tx = clamp(tx, FX0 + 70, FX1 - 70);
          for (const ty of [fw.y, (fw.y + CY) / 2, fw.y + (fw.y < CY ? 60 : -60)]) {
            const yy = clamp(ty, CY - 150, CY + 150);
            const segLen = len(tx - b.x, yy - b.y);
            if (segLen < 90 || segLen > maxLen || (tx - b.x) * d < 50) continue;
            const power = clamp(speedForDistance(segLen) * 0.9, 4, KICK);
            const tBall = travelFrames(power, segLen);
            const fwT = (len(fw.x - tx, fw.y - yy) - PR) / speedOf(fw);
            if (fwT > tBall + 12) continue; // el delantero no llega a recibir
            let safe = true;
            for (const o of defs) {
              // ¿Algún defensor corta la trayectoria antes que la pelota pase por ahí?
              const r = distToSegment(o.x, o.y, b.x, b.y, tx, yy);
              const tReach = Math.max(0, r.d - PR - BR) / speedOf(o);
              if (tReach < r.t * tBall + 6) { safe = false; break; }
            }
            if (!safe) continue;
            const v = (tx - b.x) * d * 0.55 + 150 + (p.role === "MF" ? 40 : 0) - segLen * 0.05;
            if (!best || v > best.v) best = { x: tx, y: yy, v, pass: true, through: true, to: fw, power };
          }
        }
      }
    }
    return best;
  }

  // ---------- Conducción: elige la dirección con más espacio hacia el arco rival
  function bestCarry(p) {
    const b = st.ball, d = attackDir(p.side), gx = oppGoalX(p.side);
    const base = Math.atan2(CY - b.y, gx - b.x);
    let best = null;
    for (const off of [0, -0.45, 0.45, -0.9, 0.9]) {
      const a = base + off, ex = b.x + Math.cos(a) * 90, ey = b.y + Math.sin(a) * 90;
      if (ex < FX0 + 15 || ex > FX1 - 15 || ey < FY0 + 20 || ey > FY1 - 20) continue;
      let clear = Infinity;
      for (const o of st.teams[1 - p.side]) clear = Math.min(clear, distToSegment(o.x, o.y, b.x, b.y, ex, ey).d);
      const v = Math.min(clear, 90) - Math.abs(off) * 22;
      if (!best || v > best.v) best = { a, v, clear };
    }
    return best;
  }

  // ---------- Decisión con la pelota, según el puesto
  function decideWithBall(p, prof) {
    const b = st.ball, d = attackDir(p.side);
    const pressure = nearestOpp(p.side, b.x, b.y).d;
    const shot = p.role === "GK" ? null : bestShot(p);
    const pass = bestPass(p, prof);
    const carry = bestCarry(p);
    const carrying = p.ai.carryStart !== undefined ? st.frames - p.ai.carryStart : 0;
    const shootMin = { FW: 0.3, MF: 0.45, DF: 0.8, GK: 9 }[p.role];
    let plan = null;
    if (shot && shot.q >= shootMin) plan = shot;
    else if (carrying > ROLE_ATTR[p.role].carry) {
      // Ya condujo bastante: remata si hay algo de arco, si no pasa, si no despeja
      plan = (shot && shot.q > 0.08) ? shot : pass || clearBall(p);
    } else if (p.role === "GK") {
      plan = pass && (pass.v > 20 || pass.through) ? pass : clearBall(p);
    } else if (p.role === "DF") {
      // Juega simple: pasa casi siempre; conduce solo con mucho espacio; si no, despeja
      if (pass) plan = pass;
      else if (carry && carry.clear > 90) plan = { carry: carry.a };
      else plan = pass || clearBall(p);
    } else if (p.role === "MF") {
      // Organizador: pase primero, remate de media distancia, conducción si hay campo libre
      if (pass && (pass.v > 10 || pressure < 110)) plan = pass;
      else if (shot && shot.q > 0.28) plan = shot;
      else if (carry && carry.clear > 70) plan = { carry: carry.a };
      else plan = pass || (shot && shot.q > 0.1 ? shot : null) || (carry ? { carry: carry.a } : clearBall(p));
    } else {
      // Delantero: remata en cuanto tiene ángulo; descarga si un compañero queda mejor; encara si hay espacio
      if (shot && shot.q > 0.15 && Math.abs(oppGoalX(p.side) - b.x) < 300) plan = shot;
      else if (pass && (pass.v > 70 || pressure < 55)) plan = pass;
      else if (carry && carry.clear > 45) plan = { carry: carry.a };
      else if (shot && shot.q > 0.08) plan = shot;
      else plan = pass || (carry ? { carry: carry.a } : shot || clearBall(p));
    }
    // Avisa a los compañeros si no tiene ningún pase (para que alguno se ofrezca)
    if (!pass) p.ai.noPass = st.frames + 20;
    // Lleva la cuenta del tiempo de conducción
    if (plan && plan.carry !== undefined) { if (p.ai.carryStart === undefined) p.ai.carryStart = st.frames; }
    else p.ai.carryStart = undefined;
    return plan;
  }
  function clearBall(p) {
    const d = attackDir(p.side), b = st.ball;
    const y = b.y < CY ? FY0 + 50 : FY1 - 50;
    return { x: b.x + d * 380, y, clear: true, power: KICK };
  }

  // ---------- Ejecución: ubicarse detrás de la pelota mirando al objetivo y patear o conducir
  function executeOnBall(p, plan) {
    const b = st.ball;
    let ax, ay;
    if (plan.carry !== undefined) { ax = Math.cos(plan.carry); ay = Math.sin(plan.carry); }
    else { ax = plan.x - b.x; ay = plan.y - b.y; const l = len(ax, ay) || 1; ax /= l; ay /= l; }
    const bx = b.x + b.vx * 3, by = b.y + b.vy * 3;
    const rx = p.x - bx, ry = p.y - by;
    const behind = -(rx * ax + ry * ay); // >0 si el jugador está detrás de la pelota respecto del objetivo
    const lateral = Math.abs(rx * -ay + ry * ax);
    if (plan.carry === undefined) {
      const dl = len(rx, ry) || 1, aligned = behind / dl;
      if (aligned > (plan.pass ? 0.78 : 0.62) && dl < KICK_RANGE + 6) { p.ai.tx = bx + ax * 4; p.ai.ty = by + ay * 4; p.ai.slow = 1; p.ai.kickT = plan; return; }
    }
    if (behind < PR * 0.6 || lateral > PR + BR) {
      // Rodear la pelota sin empujarla hacia atrás
      const sideSign = (rx * -ay + ry * ax) >= 0 ? 1 : -1;
      const wide = behind < 0 ? 1 : 0.4;
      p.ai.tx = bx - ax * (PR + BR + 6) + -ay * sideSign * (PR + BR) * wide;
      p.ai.ty = by - ay * (PR + BR + 6) + ax * sideSign * (PR + BR) * wide;
      p.ai.kickT = null; p.ai.slow = 1;
      return;
    }
    if (plan.carry !== undefined) {
      // Conducción: toques cortos empujando la pelota, sin dejarla escapar
      p.ai.tx = bx + ax * 12; p.ai.ty = by + ay * 12; p.ai.kickT = null;
      p.ai.slow = len(b.vx, b.vy) > speedOf(p) * 0.9 ? 1 : 0.82;
      return;
    }
    p.ai.tx = bx + ax * 4; p.ai.ty = by + ay * 4; p.ai.slow = 1;
    p.ai.kickT = plan;
  }

  // ---------- Posicionamiento sin pelota
  // Línea de pase desde la pelota hasta (x, y), con la misma regla de seguridad que usa el pase
  function passLane(side, x, y) {
    const b = st.ball, segLen = len(x - b.x, y - b.y);
    let lane = Infinity;
    for (const o of st.teams[1 - side]) {
      const r = distToSegment(o.x, o.y, b.x, b.y, x, y);
      lane = Math.min(lane, r.d - r.t * segLen * 0.135 * (speedOf(o) / 2.75));
    }
    return lane;
  }
  function supportSpot(p, owner) {
    // Busca, alrededor de la pelota, un lugar libre al que se le pueda pasar con seguridad
    const b = st.ball, d = attackDir(p.side);
    let best = null;
    for (const radius of p.role === "MF" ? [100, 140, 190] : [130, 180, 230]) {
      for (const a of [-1.2, -0.75, -0.35, 0, 0.35, 0.75, 1.2]) {
        const ang = (d > 0 ? 0 : Math.PI) + a;
        const x = clamp(b.x + Math.cos(ang) * radius, FX0 + 40, FX1 - 40), y = clamp(b.y + Math.sin(ang) * radius, FY0 + 35, FY1 - 35);
        const lane = passLane(p.side, x, y);
        const space = Math.min(nearestOpp(p.side, x, y).d, 120);
        let crowd = 0; for (const m of st.teams[p.side]) if (m !== p && m !== owner) crowd += Math.max(0, 90 - len(m.x - x, m.y - y));
        // Premia que la línea supere el umbral del pase (26): ahí el compañero sí le puede pasar
        const v = space + Math.min(lane, 80) + (lane >= 30 ? 40 : 0) + (x - b.x) * d * 0.2 - crowd - len(p.x - x, p.y - y) * 0.15;
        if (!best || v > best.v) best = { x, y, v };
      }
    }
    return best;
  }

  function aiThink(p, prof) {
    const b = st.ball, d = attackDir(p.side), own = ownGoalX(p.side), opp = oppGoalX(p.side);
    const owner = ballOwner();
    const weHave = owner && owner.side === p.side;
    const theyHave = owner && owner.side !== p.side;
    p.ai.kickT = null; p.ai.slow = 1;

    // ---- Pelota parada (tiro libre o penal)
    if (st.phase === "setpiece") {
      const S = st.set;
      if (p === S.taker) {
        if (S.t < 40) { p.ai.tx = p.x; p.ai.ty = p.y; return; } // se acomoda antes de patear
        if (S.t > 240 && !p.human) {
          // Plan B: no pudo acomodarse (por ejemplo, pegado a una banda): juega la pelota hacia adelante
          const bb = st.ball, ax = d * 0.85, ay = bb.y < CY ? 0.5 : -0.5, al = len(ax, ay);
          bb.vx = ax / al * 6; bb.vy = ay / al * 6; st.lastTouch = p; p.kickFx = 12; st.phase = "play";
          return;
        }
        if (S.type === "penalty") return executeOnBall(p, { x: opp + d * 12, y: S.aimY, shot: true, power: KICK });
        return executeOnBall(p, decideWithBall(p, prof));
      }
      if (S.type === "penalty") {
        if (p.role === "GK" && p.side !== S.side) {
          // Arquero en el penal: sobre la línea; se juega a un palo poco antes del remate
          p.ai.tx = own + d * 10;
          p.ai.ty = S.t > 34 ? S.gkDive : CY;
        } else { p.ai.tx = p.x; p.ai.ty = p.y; }
        return;
      }
      // Tiro libre: el resto juega normal (los rivales respetan la distancia)
    }

    // ¿Quién de mi equipo va a la pelota? El que llega antes (el arquero solo dentro de su área)
    let chaser = null, bestT = Infinity;
    for (const m of st.teams[p.side]) {
      if (m.role === "GK" && !inOwnBox(p.side, b.x, b.y)) continue;
      const it = m.human ? { t: len(m.x - b.x, m.y - b.y) / speedOf(m) } : interceptFor(m);
      const w = m.role === "GK" ? 1.3 : 1;
      if (it.t * w < bestT) { bestT = it.t * w; chaser = m; }
    }
    if (weHave && owner !== p && !owner.human) chaser = owner;
    const humanMate = st.teams[p.side].find((m) => m.human);
    if (humanMate && humanMate === owner) chaser = humanMate;

    // ---- Arquero
    if (p.role === "GK") {
      const vxToGoal = st.ball.vx * -d;
      // Remate hacia el arco: va al punto por donde va a cruzar la línea
      if (vxToGoal > 2.5) {
        const t = Math.abs((own - b.x) / (b.vx || 1e-6));
        const yAt = b.y + b.vy * t;
        if (t < 90 && yAt > GY0 - 25 && yAt < GY1 + 25) { p.ai.tx = own + d * 24; p.ai.ty = clamp(yAt, GY0 + 4, GY1 - 4); return; }
      }
      if (chaser === p || (owner === p)) {
        const close = len(p.x - b.x, p.y - b.y);
        // Pelota encima en su área: despeje inmediato hacia afuera (sin acomodarse)
        if (close < KICK_RANGE + 2 && inOwnBox(p.side, b.x, b.y)) {
          const pass = bestPass(p, prof);
          if (pass && pass.v > 40 && nearestOpp(p.side, b.x, b.y).d > 60) return executeOnBall(p, pass);
          const ox = b.x - own, oy = b.y - CY, ol = len(ox, oy) || 1;
          p.ai.tx = b.x; p.ai.ty = b.y; p.ai.kickT = { x: b.x + ox / ol * 300, y: b.y + oy / ol * 300, clear: true, power: KICK };
          return;
        }
        if (owner === p || close < PR + BR + 10) return executeOnBall(p, decideWithBall(p, prof));
        return safeApproach(p, interceptFor(p));
      }
      // Barre el área: si la pelota suelta va a entrar en su zona y llega antes que los rivales, sale a cortarla
      if (!theyHave) {
        const it = interceptFor(p);
        if (it.t < 70 && inOwnBox(p.side, it.x, it.y) && Math.abs(it.x - own) < 150) {
          let oppT = Infinity; for (const o of st.teams[1 - p.side]) oppT = Math.min(oppT, len(o.x - it.x, o.y - it.y) / speedOf(o));
          if (it.t + 4 < oppT) { if (st.track && !p.ai.sweeping) st.track.event("sweep", p); p.ai.sweeping = true; return safeApproach(p, it); }
        }
      }
      p.ai.sweeping = false;
      // Mano a mano: sale a achicar si un rival encara solo
      if (theyHave && Math.abs(b.x - own) < 200 && Math.abs(b.y - CY) < 120) {
        p.ai.tx = own + d * Math.min(70, Math.abs(b.x - own) * 0.45); p.ai.ty = CY + (b.y - CY) * 0.6; return;
      }
      // Bisectriz del ángulo: entre la pelota y el centro del arco
      const dist = len(b.x - own, b.y - CY), depth = clamp(dist * 0.12, 14, 46);
      p.ai.tx = own + d * depth; p.ai.ty = clamp(CY + (b.y - CY) * depth / Math.max(dist, 1) * 1.6, GY0 + 6, GY1 - 6);
      return;
    }

    // ---- Con la pelota (o llegando primero a ella)
    if (chaser === p) {
      const close = len(p.x - b.x, p.y - b.y) < PR + BR + 22;
      if (close) return executeOnBall(p, decideWithBall(p, prof));
      return safeApproach(p, interceptFor(p));
    }

    // ---- Sin la pelota
    if (weHave) {
      // Pared: acaba de pasar y pica al espacio para recibir la devolución
      if (p.ai.giveGo > st.frames && owner && owner !== p) {
        const fx = clamp(p.x + d * 120, FX0 + 60, FX1 - 60);
        let best = null;
        for (const yy of [p.y - 60, p.y, p.y + 60]) {
          const y2 = clamp(yy, FY0 + 40, FY1 - 40), v = Math.min(nearestOpp(p.side, fx, y2).d, 120);
          if (!best || v > best.v) best = { y: y2, v };
        }
        p.ai.tx = fx; p.ai.ty = best.y; return;
      }
      // Ofrecerse: si el compañero con la pelota no tiene ningún pase, el compañero más cercano baja a pedirla
      if (owner && owner !== p && owner.ai && owner.ai.noPass > st.frames && p.role !== "GK") {
        const mates = st.teams[p.side].filter((m) => m !== owner && m.role !== "GK");
        mates.sort((a1, a2) => len(a1.x - b.x, a1.y - b.y) - len(a2.x - b.x, a2.y - b.y));
        if (mates[0] === p) {
          let best = null;
          for (const a of [-1.6, -1, -0.5, 0, 0.5, 1, 1.6]) {
            const ang = (d > 0 ? 0 : Math.PI) + a, x = clamp(b.x + Math.cos(ang) * 95, FX0 + 40, FX1 - 40), y = clamp(b.y + Math.sin(ang) * 95, FY0 + 35, FY1 - 35);
            const v = passLane(p.side, x, y) - len(p.x - x, p.y - y) * 0.2;
            if (!best || v > best.v) best = { x, y, v };
          }
          p.ai.tx = best.x; p.ai.ty = best.y; return;
        }
      }
      // Salida del defensor: si el compañero con la pelota está presionado, se ofrece atrás y al costado
      if (p.role === "DF" && owner && owner !== p && owner.role !== "GK" && nearestOpp(p.side, owner.x, owner.y).d < 60) {
        const ox = owner.x - d * 100, oy = owner.y + (owner.y < CY ? 70 : -70);
        p.ai.tx = clamp(ox, FX0 + 40, FX1 - 40); p.ai.ty = clamp(oy, FY0 + 40, FY1 - 40); return;
      }
      if (p.role === "FW") {
        // Desmarque: si un compañero tiene la pelota, corre al espacio detrás del último defensor
        const defs = st.teams[1 - p.side].filter((o) => o.role !== "GK");
        if (owner && owner !== p && defs.length) {
          const lastDef = defs.reduce((a, o) => ((o.x - a.x) * d > 0 ? o : a));
          const runX = lastDef.x + d * 55;
          if ((opp - runX) * d > 70 && (runX - b.x) * d > 40) {
            const ry = lastDef.y < CY ? clamp(lastDef.y + 70, CY - 120, CY + 120) : clamp(lastDef.y - 70, CY - 120, CY + 120);
            p.ai.tx = runX; p.ai.ty = ry; p.ai.run = true; return;
          }
        }
        // Ataca el espacio en la zona de remate, lejos de los defensores
        let best = null;
        for (const yy of [CY - 110, CY - 55, CY, CY + 55, CY + 110]) {
          const xx = clamp(opp - d * 150, FX0 + 60, FX1 - 60);
          const v = Math.min(nearestOpp(p.side, xx, yy).d, 130) - Math.abs(yy - b.y) * 0.1 + (passLane(p.side, xx, yy) >= 30 ? 45 : 0);
          if (!best || v > best.v) best = { x: xx, y: yy, v };
        }
        // No se adelanta demasiado respecto de la pelota para poder recibir
        const maxAhead = 260;
        if ((best.x - b.x) * d > maxAhead) best.x = b.x + d * maxAhead;
        p.ai.tx = best.x; p.ai.ty = best.y; return;
      }
      if (p.role === "MF") { const s = supportSpot(p, owner); p.ai.tx = s.x; p.ai.ty = s.y; return; }
      // Defensor: retaguardia, sin dejar el arco desprotegido
      p.ai.tx = d > 0 ? Math.max(own + 90, Math.min(b.x - 140, CX + 40)) : Math.min(own - 90, Math.max(b.x + 140, CX - 40));
      p.ai.ty = CY + (b.y - CY) * 0.35; return;
    }

    // Defendiendo (el rival tiene la pelota o está suelta)
    const attackers = st.teams[1 - p.side].filter((o) => o.role !== "GK" && o !== owner);
    if (p.role === "DF") {
      // Marca al rival más peligroso: el más cercano a su arco, parándose entre él y el arco
      attackers.sort((a, c) => len(a.x - own, a.y - CY) - len(c.x - own, c.y - CY));
      const t = attackers[0];
      if (t && len(t.x - own, t.y - CY) < 430) {
        const gx = own, gy = CY, vx = gx - t.x, vy = gy - t.y, l = len(vx, vy) || 1;
        p.ai.tx = t.x + vx / l * 32; p.ai.ty = t.y + vy / l * 32; return;
      }
      p.ai.tx = own + d * 170; p.ai.ty = CY + (b.y - CY) * 0.5; return;
    }
    if (p.role === "MF") {
      // Corta la línea de pase hacia el rival más libre
      let best = null;
      for (const o of attackers) { const free = Math.min(nearestOpp(o.side, o.x, o.y).d, 150); if (!best || free > best.free) best = { o, free }; }
      if (best) { p.ai.tx = b.x + (best.o.x - b.x) * 0.55; p.ai.ty = b.y + (best.o.y - b.y) * 0.55; }
      else { p.ai.tx = CX; p.ai.ty = CY; }
      // Nunca más adelantado que la pelota cuando defiende
      if ((p.ai.tx - b.x) * d > 0) p.ai.tx = b.x - d * 30;
      return;
    }
    // Delantero: presiona la salida tapando el pase corto, sin bajar demasiado
    const backPass = st.teams[1 - p.side].filter((o) => o !== owner).sort((a, c) => len(a.x - b.x, a.y - b.y) - len(c.x - b.x, c.y - b.y))[0];
    if (backPass) { p.ai.tx = b.x + (backPass.x - b.x) * 0.4; p.ai.ty = b.y + (backPass.y - b.y) * 0.4; }
    if ((p.ai.tx - CX) * d < -80) p.ai.tx = CX - d * 80;
  }

  // ---------------------------------------------------------------- Simulación
  function step() {
    const diff = DIFF[cfg.difficulty];
    for (const p of allPlayers()) if (p.kickFx) p.kickFx--;
    if (st.netHit && st.netHit.t > 0) st.netHit.t--;
    const b0 = st.ball; b0.trail = b0.trail || []; b0.trail.push({ x: b0.x, y: b0.y, s: len(b0.vx, b0.vy) }); if (b0.trail.length > 7) b0.trail.shift();
    if (st.foulCool > 0) st.foulCool--;
    if (st.phase === "kickoff") { if (--st.phaseT <= 0) st.phase = "play"; }
    else if (st.phase === "setpiece" && ++st.set.t > 420) { if (st.track) st.track.event("stuck", st.set.taker); st.phase = "play"; } // nadie pateó: se reanuda igual
    else if (st.phase === "goal") { if (--st.phaseT <= 0) { resetPositions(); } return integrate(true); }
    if (st.phase === "play") {
      st.frames++;
      if (st.frames % 60 === 0) {
        st.time--;
        if (st.time <= 0) return endMatch();
      }
    }
    const frozen = st.phase !== "play";
    for (const p of allPlayers()) {
      const prof = p.side === 0 ? diff.mate : diff.rival;
      let ix = 0, iy = 0, kick = false;
      if (p.human) {
        const h = humanInput(); ix = h.x; iy = h.y; kick = h.kick;
        if (p.foulCool > 0) p.foulCool--;
        if (h.foul && !(p.foulCool > 0) && st.phase === "play") tryHumanFoul(p);
      }
      else {
        // Cerca de la pelota decide más seguido (para conducir y patear con precisión)
        const near = len(p.x - st.ball.x, p.y - st.ball.y) < 70;
        if (--p.ai.timer <= 0) { const r = Math.max(1, Math.round(prof.react * ROLE_ATTR[p.role].react)); p.ai.timer = near ? Math.min(r, 2) : r; aiThink(p, prof); }
        // Separación entre compañeros para no amontonarse
        let sx = 0, sy = 0;
        for (const m of st.teams[p.side]) if (m !== p) { const dx = p.x - m.x, dy = p.y - m.y, dd = len(dx, dy); if (dd < 60 && dd > 0) { sx += dx / dd * (60 - dd) / 60; sy += dy / dd * (60 - dd) / 60; } }
        let dx = p.ai.tx - p.x + sx * 30, dy = p.ai.ty - p.y + sy * 30;
        const dl = len(dx, dy);
        if (dl > 4) { ix = dx / dl; iy = dy / dl; if (dl < 30) { ix *= dl / 30; iy *= dl / 30; } }
        if (p.ai.kickT) kick = true;
        // Ve el aviso de contacto prolongado: se separa del rival antes de cometer la falta
        if (p.holdWarn) {
          let near = null, nd = Infinity;
          for (const o of st.teams[1 - p.side]) { const dd = len(o.x - p.x, o.y - p.y); if (dd < nd) { nd = dd; near = o; } }
          if (near) { const ax = p.x - near.x, ay = p.y - near.y, al = len(ax, ay) || 1; ix = ax / al; iy = ay / al; kick = false; }
        }
      }
      if (frozen && st.phase === "kickoff") {
        // Durante el saque solo se mueve el que saca, y nadie puede tocar la pelota todavía
        ix = iy = 0; kick = false;
      }
      if (st.phase === "setpiece") {
        // Pelota parada: solo el ejecutante puede patear; en el penal nadie más se mueve (salvo el arquero, sobre la línea)
        if (p !== st.set.taker) kick = false;
        if (st.set.type === "penalty" && p !== st.set.taker && !(p.role === "GK" && p.side !== st.set.side)) { ix = iy = 0; }
      }
      const speed = (p.human ? 1 : prof.speed * (p.ai.slow || 1)) * ROLE_ATTR[p.role].speed;
      const max = P_MAX * speed * (kick ? 0.85 : 1);
      const wantX = ix * max, wantY = iy * max;
      // Si suelta los controles o cambia de sentido frena más fuerte que cuando acelera
      const reversing = wantX * p.vx + wantY * p.vy < 0;
      const rate = (ix === 0 && iy === 0) || reversing ? P_BRAKE : P_ACCEL * Math.max(0.6, speed);
      let ddx = wantX - p.vx, ddy = wantY - p.vy; const dd = len(ddx, ddy);
      if (dd > rate) { ddx *= rate / dd; ddy *= rate / dd; }
      p.vx += ddx; p.vy += ddy;
      if (Math.abs(p.vx) < 0.01) p.vx = 0; if (Math.abs(p.vy) < 0.01) p.vy = 0;
      p.dir = (ix || iy) ? Math.atan2(iy, ix) : (len(p.vx, p.vy) > 0.3 ? Math.atan2(p.vy, p.vx) : p.dir);
      if (p.cool > 0) p.cool--;
      p.kicking = kick;
      if (kick && p.cool === 0 && (st.phase === "play" || (st.phase === "setpiece" && p === st.set.taker))) tryKick(p, prof);
      else if (!p.human && p.role === "DF" && p.cool === 0 && st.phase === "play") tryTackle(p);
    }
    if (st.phase === "setpiece") enforceSetPiece();
    checkContactFouls(); // antes de resolver el choque, con las velocidades con que llegan
    checkHolding();
    if (st.phase === "setpiece" && st.set.t === 0) return integrate(true);
    integrate(false);
    if (st.phase === "setpiece") {
      // Si el ejecutante movió la pelota sin patear (la tocó), la jugada se reanuda
      if (len(st.ball.x - st.set.x, st.ball.y - st.set.y) > 3) st.phase = "play";
      else enforceSetPiece();
    }
  }

  const TACKLE_CHANCE = 0.55;
  // ---------------------------------------------------------------- Faltas, tiros libres y penales
  const FREEKICK_DIST = 70;   // distancia que deben respetar los rivales en un tiro libre
  const PEN_DIST = 105;       // distancia del punto penal a la línea de gol
  const FOUL_REACH = PR * 2 + 12;
  // Cobra la falta: penal si fue dentro del área de quien la cometió, si no, tiro libre donde ocurrió
  function callFoul(offender, victim) {
    if (st.phase !== "play" || st.foulCool > 0) return;
    st.fouls[offender.side]++; st.foulCool = 45;
    if (st.track) st.track.event("foul", offender);
    if (inOwnBox(offender.side, victim.x, victim.y)) setupPenalty(victim.side);
    else setupFreeKick(victim.side, victim.x, victim.y, victim);
    updateHud();
  }
  function freezeAll() { for (const q of allPlayers()) { q.vx = q.vy = 0; q.px = q.x; q.py = q.y; q.ai.kickT = null; } const b = st.ball; b.vx = b.vy = 0; b.px = b.x; b.py = b.y; }
  function setupFreeKick(side, x, y, taker) {
    const b = st.ball, d = attackDir(side);
    b.x = clamp(x, FX0 + 30, FX1 - 30); b.y = clamp(y, FY0 + 25, FY1 - 25);
    taker.x = clamp(b.x - d * (PR + BR + 6), FX0 - 10, FX1 + 10); taker.y = b.y;
    st.set = { type: "free", side, taker, x: b.x, y: b.y, t: 0 };
    st.phase = "setpiece";
    st.msg = side === 0 ? "Falta · tiro libre para tu equipo" : "Falta · tiro libre del rival";
    enforceSetPiece(); freezeAll();
    if (st.track) st.track.event("freekick", taker);
  }
  function setupPenalty(side) {
    const b = st.ball, d = attackDir(side), goal = oppGoalX(side);
    b.x = goal - d * PEN_DIST; b.y = CY;
    const team = st.teams[side];
    const taker = team.find((q) => q.human) || team.find((q) => q.role === "FW");
    taker.x = b.x - d * (PR + BR + 8); taker.y = CY;
    const gk = st.teams[1 - side].find((q) => q.role === "GK");
    gk.x = goal - d * 10; gk.y = CY;
    // El resto, fuera del área y detrás de la pelota
    const ys = [CY - 130, CY - 50, CY + 50, CY + 130]; let i = 0;
    for (const q of allPlayers()) {
      if (q === taker || q === gk) continue;
      // El arquero del equipo que patea se queda en su arco
      if (q.role === "GK") { q.x = ownGoalX(side) + d * 22; q.y = CY; continue; }
      q.x = goal - d * 175; q.y = ys[i++ % ys.length] + (q.side === side ? 0 : 22);
    }
    // El ejecutante elige un palo y el arquero adivina un lado (o se queda en el medio) una sola vez
    st.set = { type: "penalty", side, taker, x: b.x, y: b.y, t: 0, aimY: Math.random() < 0.5 ? GY0 + 14 : GY1 - 14, gkDive: [GY0 + 20, CY, GY1 - 20][Math.floor(Math.random() * 3)] };
    st.phase = "setpiece";
    st.msg = side === 0 ? "¡Penal para tu equipo!" : "Penal para el rival";
    freezeAll();
    if (st.track) st.track.event("penalty", taker);
  }
  // Reglas de la pelota parada: distancia en el tiro libre; en el penal, todos quietos y el arquero en la línea
  function enforceSetPiece() {
    const S = st.set, b = st.ball;
    if (S.type === "free") {
      for (const q of st.teams[1 - S.side]) {
        const dx = q.x - b.x, dy = q.y - b.y, dd = len(dx, dy) || 1;
        if (dd < FREEKICK_DIST) { q.x = b.x + dx / dd * FREEKICK_DIST; q.y = b.y + dy / dd * FREEKICK_DIST; }
      }
      // La pelota queda quieta en su lugar hasta que el ejecutante patee
      b.x = S.x; b.y = S.y; b.vx = b.vy = 0;
    } else {
      const goal = oppGoalX(S.side), d = attackDir(S.side);
      const gk = st.teams[1 - S.side].find((q) => q.role === "GK");
      gk.x = clamp(gk.x, Math.min(goal - d * 14, goal - d * 4), Math.max(goal - d * 14, goal - d * 4));
      gk.y = clamp(gk.y, GY0 + 4, GY1 - 4);
      b.x = S.x; b.y = S.y; b.vx = b.vy = 0;
    }
  }
  // Falta por choque: entrar fuerte por detrás al rival que lleva la pelota
  function checkContactFouls() {
    if (st.phase !== "play" || st.foulCool > 0) return;
    const b = st.ball;
    for (const a of st.teams[0]) for (const c of st.teams[1]) {
      if (len(a.x - c.x, a.y - c.y) > PR * 2 + 4) continue;
      for (const [carrier, other] of [[a, c], [c, a]]) {
        if (len(carrier.x - b.x, carrier.y - b.y) > PR + BR + 6 || carrier.role === "GK" && inOwnBox(carrier.side, carrier.x, carrier.y)) continue;
        const nx = carrier.x - other.x, ny = carrier.y - other.y, nl = len(nx, ny) || 1;
        // Velocidad propia con la que el otro llega hacia el que lleva la pelota (no la relativa)
        const charge = (other.vx * nx + other.vy * ny) / nl;
        const cs = len(carrier.vx, carrier.vy);
        const fromBehind = cs > 0.8 && (carrier.vx * nx + carrier.vy * ny) / (cs * nl) > 0.5;
        // La IA presiona con cuidado (rara vez comete falta); el jugador del usuario, la mitad de las veces
        if (charge > 2.7 && fromBehind && Math.random() < (other.human ? 0.5 : 0.015)) { callFoul(other, carrier); return; }
      }
    }
  }
  // Contacto prolongado: quedarse pegado a un rival más de 1,5 s con la pelota cerca es falta (agarrar/trabar)
  const HOLD_FRAMES = 90, HOLD_WARN = 50;
  function checkHolding() {
    if (st.phase !== "play") { st.holds = {}; return; }
    st.holds = st.holds || {};
    const b = st.ball, seen = {};
    for (const a of st.teams[0]) for (const c of st.teams[1]) {
      const dist = len(a.x - c.x, a.y - c.y);
      const key = a.role + "-" + c.role;
      const nearBall = len((a.x + c.x) / 2 - b.x, (a.y + c.y) / 2 - b.y) < 110;
      if (dist < PR * 2 + 3 && nearBall) {
        seen[key] = true;
        const h = st.holds[key] = (st.holds[key] || 0) + 1;
        // Quién comete la falta: el que no lleva la pelota; si nadie la lleva, el que empuja contra el otro
        const aHas = len(a.x - b.x, a.y - b.y) < PR + BR + 8, cHas = len(c.x - b.x, c.y - b.y) < PR + BR + 8;
        let off;
        if (aHas && !cHas) off = c; else if (cHas && !aHas) off = a;
        else {
          const nx = c.x - a.x, ny = c.y - a.y;
          off = (a.vx * nx + a.vy * ny) >= (-(c.vx * nx + c.vy * ny)) ? a : c;
        }
        off.holdWarn = h >= HOLD_WARN ? h : 0;
        if (h >= HOLD_FRAMES) {
          st.holds = {}; off.holdWarn = 0;
          if (st.track) st.track.event("hold", off);
          callFoul(off, off === a ? c : a);
          return;
        }
      }
    }
    // Se separaron: se reinicia la cuenta (y el aviso)
    for (const k in st.holds) if (!seen[k]) delete st.holds[k];
    for (const q of allPlayers()) if (q.holdWarn) { const any = Object.keys(st.holds).length; if (!any) q.holdWarn = 0; }
  }

  // Falta intencional del usuario (botón FALTA): solo si hay un rival al alcance
  function tryHumanFoul(p) {
    let victim = null, best = FOUL_REACH;
    for (const o of st.teams[1 - p.side]) { const dd = len(o.x - p.x, o.y - p.y); if (dd <= best) { best = dd; victim = o; } }
    p.foulCool = 40;
    if (victim) { p.kickFx = 12; callFoul(p, victim); }
  }

  // Parte de los quites fallidos son falta (el defensor llega tarde); en su propia área se cuida más
  const TACKLE_FOUL = 0.25, TACKLE_FOUL_BOX = 0.1;
  // Quite (especialidad del defensor): si un rival conduce a su alcance, le saca la pelota de un toque
  function tryTackle(p) {
    const b = st.ball;
    if (len(b.x - p.x, b.y - p.y) > KICK_RANGE + 3) return;
    const rival = st.teams[1 - p.side].find((o) => len(o.x - b.x, o.y - b.y) < PR + BR + 8);
    if (!rival) return;
    // El quite no siempre sale: si falla, el defensor queda medio segundo sin poder volver a intentarlo
    p.cool = 30;
    if (Math.random() > TACKLE_CHANCE) {
      if (st.track) st.track.event("tackleMiss", p);
      if (Math.random() < (inOwnBox(p.side, rival.x, rival.y) ? TACKLE_FOUL_BOX : TACKLE_FOUL)) callFoul(p, rival);
      return;
    }
    const d = attackDir(p.side);
    let kx = b.x - rival.x + d * 22, ky = b.y - rival.y; const kl = len(kx, ky) || 1; kx /= kl; ky /= kl;
    b.vx = kx * 6.5; b.vy = ky * 6.5;
    p.kickFx = 12; st.lastTouch = p;
    if (st.track) st.track.event("tackle", p);
  }

  function tryKick(p, prof) {
    const b = st.ball; const dx = b.x - p.x, dy = b.y - p.y, d = len(dx, dy);
    if (d > KICK_RANGE) return;
    let kx = dx / d, ky = dy / d, power = KICK;
    if (st.phase === "setpiece") { if (st.set.type === "penalty") st.lastPenalty = { frame: st.frames, side: p.side }; st.phase = "play"; }
    const plan = p.human ? null : p.ai.kickT;
    if (!p.human && p.ai.kickT) {
      // La IA patea hacia su objetivo (con error según dificultad) si el ángulo es razonable
      let tx = p.ai.kickT.x - b.x, ty = p.ai.kickT.y - b.y; const tl = len(tx, ty) || 1; tx /= tl; ty /= tl;
      if (kx * tx + ky * ty < 0.62) return;
      // Error de puntería según dificultad (los pases son más precisos que los remates)
      const A = ROLE_ATTR[p.role];
      const err = prof.noise * (p.ai.kickT.pass ? A.passAcc : A.shotAcc);
      const ang = Math.atan2(ty, tx) + (Math.random() - 0.5) * 2 * err;
      kx = Math.cos(ang); ky = Math.sin(ang);
      power = (p.ai.kickT.power || KICK) * prof.power * (p.ai.kickT.shot || p.ai.kickT.clear ? A.power : 1);
      if (p.ai.kickT.pass && !p.ai.kickT.through && p.role !== "GK") p.ai.giveGo = st.frames + 75; // pared: pica para la devolución
      if (st.track && p.ai.kickT.through) st.track.event("through", p);
      // La IA controla la dirección: el remate apenas conserva la velocidad previa de la pelota
      b.vx *= 0.2; b.vy *= 0.2;
      p.ai.kickT = null;
    } else {
      // Pateo del usuario: conserva algo de la velocidad previa y suma el impulso de la carrera
      b.vx = b.vx * 0.35 + p.vx * 0.3; b.vy = b.vy * 0.35 + p.vy * 0.3;
      power = KICK * ROLE_ATTR[p.role].power;
    }
    b.vx += kx * power; b.vy += ky * power;
    p.kickFx = 12;
    const bs = len(b.vx, b.vy); if (bs > B_MAX) { b.vx *= B_MAX / bs; b.vy *= B_MAX / bs; }
    p.cool = KICK_COOLDOWN; st.lastTouch = p;
    if (p.human) st.kickFlash = 8;
    if (st.track) st.track.kick(p, p.human ? "human" : plan ? (plan.shot ? "shot" : plan.pass ? "pass" : "clear") : "other");
  }

  function integrate(onlyBall) {
    const b = st.ball, ps = allPlayers();
    // Guardar posición anterior para dibujar con suavizado entre cuadros
    b.px = b.x; b.py = b.y; for (const p of ps) { p.px = p.x; p.py = p.y; }
    // Frenado de la pelota: aire + césped (se detiene del todo a baja velocidad)
    const sp = len(b.vx, b.vy);
    if (sp > 0) { const ns = ballSpeedAfter(sp); b.vx *= ns / sp; b.vy *= ns / sp; }
    for (let k = 0; k < SUBSTEPS; k++) {
      if (!onlyBall) for (const p of ps) {
        p.x += p.vx / SUBSTEPS; p.y += p.vy / SUBSTEPS;
        // Los jugadores no salen de la cancha (pueden pisar apenas la línea de fondo)
        p.x = clamp(p.x, FX0 - 20, FX1 + 20); p.y = clamp(p.y, FY0 - 20, FY1 + 20);
      }
      b.x += b.vx / SUBSTEPS; b.y += b.vy / SUBSTEPS;
      ballWalls(b);
      for (const [px, py] of POSTS) collideStatic(b, BR, px, py, POST_R, POST_REST);
      if (!onlyBall) {
        for (let i = 0; i < ps.length; i++) {
          for (let j = i + 1; j < ps.length; j++) collide(ps[i], PR, ROLE_ATTR[ps[i].role].mass, ps[j], PR, ROLE_ATTR[ps[j].role].mass, 0.3);
          collide(ps[i], PR, 3, b, BR, 1, 0, true);
          ballControl(ps[i], b);
          for (const [px, py] of POSTS) collideStatic(ps[i], PR, px, py, POST_R, 0.2);
        }
      }
      // ¿Gol? (se revisa en cada subpaso)
      if (st.phase === "play") {
        if (b.x < FX0 - BR && b.y > GY0 && b.y < GY1) { goal(1); break; }
        if (b.x > FX1 + BR && b.y > GY0 && b.y < GY1) { goal(0); break; }
      }
    }
    const bs = len(b.vx, b.vy); if (bs > 0.5) b.rot = (b.rot || 0) + bs / BR;
  }

  // Control de pelota: con contacto suave, la pelota acompaña el movimiento del pie (permite girar conduciendo).
  // Solo actúa a baja velocidad relativa, así que no frena pases ni remates.
  function ballControl(p, b) {
    const dx = b.x - p.x, dy = b.y - p.y, gap = len(dx, dy) - PR - BR;
    if (gap > 2.5 || p.cool > KICK_COOLDOWN - 4) return;
    const rvx = b.vx - p.vx, rvy = b.vy - p.vy, rel = len(rvx, rvy);
    if (rel > 3 || len(p.vx, p.vy) < 0.4) return;
    const k = 0.14 * ROLE_ATTR[p.role].control / SUBSTEPS;
    b.vx -= rvx * k; b.vy -= rvy * k;
    // Mantiene la pelota apoyada en el borde del jugador (sin pegarla del todo)
    const d = len(dx, dy) || 1, want = PR + BR + 1;
    b.x = p.x + dx / d * (d + (want - d) * 0.15); b.y = p.y + dy / d * (d + (want - d) * 0.15);
  }

  // Rebote en las bandas: pierde velocidad normal (rebote) y un poco de la tangencial (fricción)
  function ballWalls(b) {
    const inMouth = b.y > GY0 && b.y < GY1;
    if (b.y < FY0 + BR) { b.y = FY0 + BR; b.vy = Math.abs(b.vy) * WALL_REST; b.vx *= WALL_FRICTION; }
    if (b.y > FY1 - BR) { b.y = FY1 - BR; b.vy = -Math.abs(b.vy) * WALL_REST; b.vx *= WALL_FRICTION; }
    if (!inMouth) {
      if (b.x < FX0 + BR) { b.x = FX0 + BR; b.vx = Math.abs(b.vx) * WALL_REST; b.vy *= WALL_FRICTION; }
      if (b.x > FX1 - BR) { b.x = FX1 - BR; b.vx = -Math.abs(b.vx) * WALL_REST; b.vy *= WALL_FRICTION; }
    } else {
      // Red del arco: absorbe casi todo el impulso
      if (b.x < FX0 - GOAL_D + BR) { b.x = FX0 - GOAL_D + BR; b.vx = Math.abs(b.vx) * 0.2; b.vy *= 0.6; st.netHit = { side: 0, t: 14 }; }
      if (b.x > FX1 + GOAL_D - BR) { b.x = FX1 + GOAL_D - BR; b.vx = -Math.abs(b.vx) * 0.2; b.vy *= 0.6; st.netHit = { side: 1, t: 14 }; }
      if (b.x < FX0 || b.x > FX1) { if (b.y < GY0 + BR) { b.y = GY0 + BR; b.vy = Math.abs(b.vy) * 0.4; } if (b.y > GY1 - BR) { b.y = GY1 - BR; b.vy = -Math.abs(b.vy) * 0.4; } }
    }
  }

  function collide(a, ra, ma, c, rc, mc, rest, isBall) {
    const dx = c.x - a.x, dy = c.y - a.y, d = len(dx, dy), min = ra + rc;
    if (d >= min || d === 0) return;
    const nx = dx / d, ny = dy / d, overlap = min - d, tm = ma + mc;
    a.x -= nx * overlap * (mc / tm); a.y -= ny * overlap * (mc / tm);
    c.x += nx * overlap * (ma / tm); c.y += ny * overlap * (ma / tm);
    const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
    if (rv > 0) return;
    // Pelota, según la fuerza del contacto:
    //  · contacto de carrera o conducción (< 3,4): queda pegada al contorno del jugador
    //  · pase que llega (< 6,5) y el jugador no está pateando: lo amortigua con cualquier parte del cuerpo
    //  · remate fuerte: rebota (los desvíos siguen siendo realistas)
    const strong = -rv >= 6.5;
    if (isBall) rest = -rv < 3.4 ? 0.02 : (!strong && !a.kicking ? 0.08 : 0.42);
    const imp = -(1 + rest) * rv / (1 / ma + 1 / mc);
    if (isBall) {
      // Agarre en todo el contorno: la pelota toma el movimiento lateral del jugador (y pierde el suyo)
      const tx = -ny, ty = nx, tv = (a.vx - c.vx) * tx + (a.vy - c.vy) * ty;
      const grip = strong ? 0.08 : 0.4;
      c.vx += tx * tv * grip; c.vy += ty * tv * grip;
    }
    a.vx -= imp * nx / ma; a.vy -= imp * ny / ma;
    c.vx += imp * nx / mc; c.vy += imp * ny / mc;
    if (isBall && st) {
      st.lastTouch = a;
      // Atajada del arquero: si la pelota iba hacia su arco, la desvía hacia afuera y al costado
      if (a.role === "GK" && !a.human) {
        const d = attackDir(a.side);
        if (c.vx * d < 0 && Math.abs(a.x - ownGoalX(a.side)) < 140) {
          const sp = Math.max(3, len(c.vx, c.vy) * 0.6);
          if (st.track && len(c.vx, c.vy) > 4) st.track.event("save", a);
          const side = c.y >= a.y ? 1 : -1;
          c.vx = d * sp * 0.75; c.vy = side * sp * 0.65;
        }
      }
    }
  }
  function collideStatic(o, r, px, py, pr, rest) {
    const dx = o.x - px, dy = o.y - py, d = len(dx, dy), min = r + pr;
    if (d >= min || d === 0) return;
    const nx = dx / d, ny = dy / d; o.x = px + nx * min; o.y = py + ny * min;
    const vn = o.vx * nx + o.vy * ny; if (vn < 0) { o.vx -= (1 + rest) * vn * nx; o.vy -= (1 + rest) * vn * ny; }
  }

  function goal(scoringSide) {
    st.score[scoringSide]++;
    st.phase = "goal"; st.phaseT = 110; st.kickoffSide = 1 - scoringSide;
    const scorer = st.lastTouch && st.lastTouch.side === scoringSide ? st.lastTouch : null;
    st.msg = scoringSide === 0
      ? (scorer ? (scorer.human ? "¡GOOOL! ¡Lo hiciste vos!" : "¡GOOOL del " + ROLE_NAME[scorer.role].toLowerCase() + "!") : "¡GOOOL! (en contra)")
      : "Gol del rival";
    ftEmit(scoringSide === 0 ? "correct" : "error");
    updateHud();
  }

  function endMatch() {
    st.over = true; stop();
    const [a, b] = st.score;
    st.msg = a > b ? "¡Ganaste " + a + " a " + b + "!" : a < b ? "Perdiste " + a + " a " + b + "." : "Empate " + a + " a " + b + ".";
    if (a !== b) ftEmit(a > b ? "win" : "lose", { difficulty: cfg.difficulty, score: a + "-" + b });
    render();
  }

  // ---------------------------------------------------------------- Dibujo
  let canvas, ctx, hud;
  const lerp = (a, b, t) => a + (b - a) * t;
  function draw(alpha) {
    if (!ctx) return;
    const t = alpha === undefined ? 1 : clamp(alpha, 0, 1);
    const b = st.ball;
    const bx = lerp(b.px ?? b.x, b.x, t), by = lerp(b.py ?? b.y, b.y, t);
    ctx.clearRect(0, 0, W, H);
    // Césped liso con dos tonos suaves
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#14532d"); g.addColorStop(1, "#166534");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2;
    ctx.strokeRect(FX0, FY0, FX1 - FX0, FY1 - FY0);
    ctx.beginPath(); ctx.moveTo(CX, FY0); ctx.lineTo(CX, FY1); ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, CY, 60, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeRect(FX0, CY - 150, 130, 300); ctx.strokeRect(FX1 - 130, CY - 150, 130, 300);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    for (const px of [FX0 + PEN_DIST, FX1 - PEN_DIST]) { ctx.beginPath(); ctx.arc(px, CY, 3, 0, Math.PI * 2); ctx.fill(); }
    if (st.phase === "setpiece" && st.set.type === "free") {
      ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = "rgba(255,215,0,.7)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(st.set.x, st.set.y, FREEKICK_DIST, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    // Arcos con red (la red se sacude cuando la pelota pega en ella)
    for (const side of [0, 1]) {
      const x0 = side === 0 ? FX0 - GOAL_D : FX1, hit = st.netHit && st.netHit.side === side ? st.netHit.t : 0;
      const shake = hit ? Math.sin(hit * 1.3) * hit * 0.25 : 0;
      ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.fillRect(x0, GY0, GOAL_D, GOAL_H);
      ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 1;
      for (let yy = GY0 + 10; yy < GY1; yy += 10) { ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x0 + GOAL_D, yy + shake); ctx.stroke(); }
      for (let xx = x0 + 8; xx < x0 + GOAL_D; xx += 8) { ctx.beginPath(); ctx.moveTo(xx + shake, GY0); ctx.lineTo(xx + shake, GY1); ctx.stroke(); }
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 2; ctx.strokeRect(x0, GY0, GOAL_D, GOAL_H);
    }
    ctx.fillStyle = "#f8fafc"; for (const [px, py] of POSTS) { ctx.beginPath(); ctx.arc(px, py, POST_R, 0, Math.PI * 2); ctx.fill(); }
    // Sombras
    ctx.fillStyle = "rgba(0,0,0,.22)";
    for (const p of allPlayers()) { const x = lerp(p.px ?? p.x, p.x, t), y = lerp(p.py ?? p.y, p.y, t); ctx.beginPath(); ctx.ellipse(x + 3, y + 4, PR, PR * 0.85, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(bx + 2.5, by + 3, BR, BR * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    // Jugadores
    for (const p of allPlayers()) {
      const x = lerp(p.px ?? p.x, p.x, t), y = lerp(p.py ?? p.y, p.y, t);
      if (p.kickFx) { const k = 1 - p.kickFx / 12; ctx.beginPath(); ctx.arc(x, y, PR + 4 + k * 14, 0, Math.PI * 2); ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 3; ctx.stroke(); }
      const grad = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, PR);
      if (p.side === 0) { grad.addColorStop(0, "#6ee7b7"); grad.addColorStop(1, "#059669"); } else { grad.addColorStop(0, "#fde68a"); grad.addColorStop(1, "#d97706"); }
      ctx.beginPath(); ctx.arc(x, y, PR, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill();
      ctx.lineWidth = p.kicking ? 3.5 : 2; ctx.strokeStyle = p.kicking ? "#ffffff" : "rgba(9,13,22,.9)"; ctx.stroke();
      // Marca de orientación (hacia dónde se mueve o mira)
      if (p.dir !== undefined) {
        const dx = Math.cos(p.dir), dy = Math.sin(p.dir);
        ctx.beginPath(); ctx.moveTo(x + dx * (PR + 5), y + dy * (PR + 5)); ctx.lineTo(x + dx * PR - dy * 5, y + dy * PR + dx * 5); ctx.lineTo(x + dx * PR + dy * 5, y + dy * PR - dx * 5); ctx.closePath();
        ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fill();
      }
      if (p.human) { ctx.beginPath(); ctx.arc(x, y, PR + 7, 0, Math.PI * 2); ctx.strokeStyle = "#ffd700"; ctx.lineWidth = 2.5; ctx.stroke(); }
      if (p.holdWarn && st.phase === "play") {
        const k = clamp((p.holdWarn - HOLD_WARN) / (HOLD_FRAMES - HOLD_WARN), 0, 1);
        ctx.beginPath(); ctx.arc(x, y, PR + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.strokeStyle = "rgba(239,68,68,.95)"; ctx.lineWidth = 3.5; ctx.stroke();
      }
      ctx.fillStyle = "#0b1120"; ctx.font = "bold 10px Inter, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ROLE_ES[p.role], x, y + 1);
    }
    // Estela de la pelota cuando va rápida
    if (b.trail) b.trail.forEach((q, i) => { if (q.s > 5) { ctx.beginPath(); ctx.arc(q.x, q.y, BR * (0.4 + i / 14), 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${0.05 + i * 0.03})`; ctx.fill(); } });
    // Pelota con giro visible al rodar
    ctx.beginPath(); ctx.arc(bx, by, BR, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(bx, by, BR, 0, Math.PI * 2); ctx.clip();
    const rot = b.rot || 0; ctx.fillStyle = "#1f2937";
    for (let i = 0; i < 3; i++) { const a = rot + i * 2.094; ctx.beginPath(); ctx.arc(bx + Math.cos(a) * BR * 0.55, by + Math.sin(a) * BR * 0.55, BR * 0.28, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(bx, by, BR, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = "#0b1120"; ctx.stroke();
    // Mensajes centrales
    let text = "";
    if (st.paused) text = "PAUSA";
    else if (st.phase === "goal") text = st.msg;
    else if (st.phase === "kickoff") text = st.kickoffSide === 0 ? "Saca tu equipo" : "Saca el rival";
    else if (st.phase === "setpiece" && st.set.t < 70) text = st.msg;
    if (text) {
      ctx.fillStyle = "rgba(9,13,22,.7)"; ctx.fillRect(CX - 220, CY - 34, 440, 56);
      ctx.fillStyle = "#ffd700"; ctx.font = "italic 700 30px 'Barlow Condensed', sans-serif"; ctx.textAlign = "center";
      ctx.fillText(text.toUpperCase(), CX, CY - 4);
    }
  }
  function updateHud() {
    if (!hud || !st) return;
    const m = Math.floor(Math.max(0, st.time) / 60), s = String(Math.max(0, st.time) % 60).padStart(2, "0");
    const f = st.fouls || [0, 0];
    hud.innerHTML = `<span class="ar-team you">VOS <b>${st.score[0]}</b></span><span class="ar-clock">${m}:${s}<small class="ar-fouls">Faltas ${f[0]} - ${f[1]}</small></span><span class="ar-team rival"><b>${st.score[1]}</b> RIVAL</span>`;
  }

  // ---------------------------------------------------------------- Bucle
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (!lastT) lastT = t;
    acc += Math.min(100, t - lastT); lastT = t;
    const prevTime = st.time;
    while (acc >= 1000 / 60) { acc -= 1000 / 60; if (!st.paused && !st.over) step(); if (st.over) break; }
    if (st.time !== prevTime) updateHud();
    draw(st.paused || st.over ? 1 : acc / (1000 / 60));
  }
  function start() { stop(); if (!visible || !st || st.over) return; lastT = 0; acc = 0; raf = requestAnimationFrame(loop); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  // ---------------------------------------------------------------- Vista y controles
  function render() {
    const playing = st && !st.over;
    root.innerHTML = `
      <div class="ar-setup">
        <div class="ar-row"><span class="difficulty-label">Tu jugador</span><div class="nt-diffs">${["GK", "DF", "MF", "FW", "random"].map((r) => `<button type="button" class="pill-btn ${cfg.role === r ? "active" : ""}" data-ar-role="${r}">${r === "random" ? "🎲 Al azar" : ROLE_NAME[r]}</button>`).join("")}</div></div>
        <div class="ar-row"><span class="difficulty-label">Dificultad rival</span><div class="nt-diffs">${Object.keys(DIFF).map((k) => `<button type="button" class="pill-btn ${cfg.difficulty === k ? "active" : ""}" data-ar-diff="${k}">${DIFF[k].label}</button>`).join("")}</div></div>
        <div class="ar-row"><span class="difficulty-label">Duración</span><div class="nt-diffs">${DURATIONS.map((m) => `<button type="button" class="pill-btn ${cfg.minutes === m ? "active" : ""}" data-ar-min="${m}">${m} min</button>`).join("")}</div></div>
      </div>
      <div class="ar-skills">${ROLES.map((r) => `<div class="ar-skill${st && st.humanRole === r ? " is-you" : ""}"><b>${ROLE_ES[r]}</b><span>${ROLE_SKILL[r]}</span></div>`).join("")}</div>
      ${st ? `<p class="ar-you">Jugás de <b>${ROLE_NAME[st.humanRole]}</b> (anillo dorado). Tu equipo es el verde y ataca hacia la derecha.</p>` : ""}
      <div class="ar-hud" id="ar-hud"></div>
      <div class="ar-stage">
        <canvas id="ar-canvas" width="${W}" height="${H}" aria-label="Cancha de Fútbol Arena"></canvas>
        <div class="ar-touch" aria-hidden="true"><div class="ar-stick" id="ar-stick"><span id="ar-knob"></span></div><div class="ar-touch-btns"><button type="button" class="ar-foul" id="ar-foul">FALTA</button><button type="button" class="ar-kick" id="ar-kick">PATEAR</button></div></div>
      </div>
      ${st && st.over ? `<div class="guess-result ${st.score[0] > st.score[1] ? "win" : st.score[0] < st.score[1] ? "lose" : ""}">${st.msg}</div>` : ""}
      <div class="ar-actions">
        <button type="button" class="btn ${st ? "btn-accent" : "btn-primary"}" id="ar-start">${st ? (st.over ? "Jugar otro partido" : "Reiniciar partido") : "▶ Jugar partido"}</button>
        ${playing ? `<button type="button" class="btn btn-hint" id="ar-pause">${st.paused ? "Reanudar" : "Pausa (P)"}</button>` : ""}
      </div>
      <p class="ar-help">⌨️ Flechas o WASD para moverte · <b>Espacio</b> o <b>X</b> para patear (si lo mantenés, patea al tocar la pelota) · <b>F</b> hacer falta (si hay un rival cerca) · <b>P</b> pausa. En el celular: joystick a la izquierda y botones FALTA y PATEAR (girá el teléfono para ver la cancha más grande). Falta lejos del arco: tiro libre. Falta dentro del área: penal. Quedarse pegado a un rival más de 1,5 s también es falta (el anillo rojo avisa).</p>`;
    canvas = root.querySelector("#ar-canvas"); ctx = canvas.getContext("2d"); hud = root.querySelector("#ar-hud");
    root.querySelectorAll("[data-ar-role]").forEach((b) => b.addEventListener("click", () => { cfg.role = b.dataset.arRole; render(); }));
    root.querySelectorAll("[data-ar-diff]").forEach((b) => b.addEventListener("click", () => { cfg.difficulty = b.dataset.arDiff; render(); }));
    root.querySelectorAll("[data-ar-min]").forEach((b) => b.addEventListener("click", () => { cfg.minutes = Number(b.dataset.arMin); render(); }));
    root.querySelector("#ar-start").addEventListener("click", newMatch);
    const pause = root.querySelector("#ar-pause"); if (pause) pause.addEventListener("click", togglePause);
    bindTouch();
    if (st) { updateHud(); draw(); } else drawIdle();
  }
  function drawIdle() {
    st = null;
    const tmp = { teams: [makeTeam(0), makeTeam(1)], ball: { x: CX, y: CY, vx: 0, vy: 0 }, score: [0, 0], time: cfg.minutes * 60, kickoffSide: 0, phase: "kickoff", paused: false, fouls: [0, 0] };
    st = tmp; resetPositions(); draw(); st = null;
    hud.innerHTML = '<span class="ar-team you">VOS <b>0</b></span><span class="ar-clock">' + cfg.minutes + ':00</span><span class="ar-team rival"><b>0</b> RIVAL</span>';
  }
  function togglePause() { if (!st || st.over) return; st.paused = !st.paused; const b = root.querySelector("#ar-pause"); if (b) b.textContent = st.paused ? "Reanudar" : "Pausa (P)"; draw(); }

  function bindTouch() {
    const stick = root.querySelector("#ar-stick"), knob = root.querySelector("#ar-knob"), kickBtn = root.querySelector("#ar-kick"), foulBtn = root.querySelector("#ar-foul");
    foulBtn.addEventListener("pointerdown", (e) => { touch.foul = true; e.preventDefault(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => foulBtn.addEventListener(ev, () => { touch.foul = false; }));
    const R = 45;
    const move = (cx, cy) => {
      const rect = stick.getBoundingClientRect();
      let dx = cx - (rect.left + rect.width / 2), dy = cy - (rect.top + rect.height / 2);
      const l = len(dx, dy); if (l > R) { dx = dx / l * R; dy = dy / l * R; }
      touch.dx = dx / R; touch.dy = dy / R; knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    stick.addEventListener("pointerdown", (e) => { touch.active = true; touch.id = e.pointerId; stick.setPointerCapture(e.pointerId); move(e.clientX, e.clientY); e.preventDefault(); });
    stick.addEventListener("pointermove", (e) => { if (touch.active && e.pointerId === touch.id) move(e.clientX, e.clientY); });
    const end = () => { touch.active = false; touch.dx = touch.dy = 0; knob.style.transform = ""; };
    stick.addEventListener("pointerup", end); stick.addEventListener("pointercancel", end);
    kickBtn.addEventListener("pointerdown", (e) => { touch.kick = true; e.preventDefault(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => kickBtn.addEventListener(ev, () => { touch.kick = false; }));
  }

  // Teclado: solo mientras el modo está visible y el foco no está en un campo de texto
  const GAME_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "KeyX", "KeyF"];
  document.addEventListener("keydown", (e) => {
    if (!visible || !st || st.over) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.code === "KeyP") { togglePause(); return; }
    if (GAME_KEYS.includes(e.code)) { keys[e.code] = true; e.preventDefault(); }
  });
  document.addEventListener("keyup", (e) => { if (GAME_KEYS.includes(e.code)) keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; touch.kick = false; });

  let initialized = false;
  document.addEventListener("arenamode:shown", () => {
    visible = true;
    if (!initialized) { initialized = true; render(); }
    else if (st && !st.over) start();
  });
  document.addEventListener("arenamode:hidden", () => {
    visible = false; stop(); for (const k in keys) keys[k] = false;
    if (st && !st.over && !st.paused) { st.paused = true; const b = root.querySelector("#ar-pause"); if (b) b.textContent = "Reanudar"; }
  });

  // Gancho de prueba: permite simular partidos IA vs IA sin dibujar (no se usa en el juego)
  window.FT_ARENA_TEST = {
    // Escenarios de física aislados (no afectan al partido en curso)
    physics() {
      const saved = st, out = {};
      const fresh = () => { st = { teams: [makeTeam(0), makeTeam(1)], ball: { x: CX, y: CY, vx: 0, vy: 0 }, score: [0, 0], time: 1e9, frames: 0, phase: "test", phaseT: 0, kickoffSide: 0, paused: false, over: false, lastTouch: null, fouls: [0, 0], foulCool: 0, set: null }; for (const p of allPlayers()) { p.x = -500; p.y = -500; } };
      const clampOff = () => { for (const p of allPlayers()) if (p.x < 0) { p.x = -500; p.y = -500; p.vx = p.vy = 0; } };
      // 1) Pelota a máxima velocidad contra un palo
      fresh(); let b = st.ball; b.x = FX1 - 60; b.y = GY0; b.vx = B_MAX; b.vy = 0;
      for (let i = 0; i < 20; i++) { integrate(true); }
      out.palo = b.vx < 0 ? "rebota" : "lo atraviesa";
      // 2) Pelota a máxima velocidad contra un jugador quieto (lejos de las bandas)
      fresh(); b = st.ball; const pl = st.teams[1][1]; pl.x = CX + 100; pl.y = CY; b.x = CX - 40; b.y = CY; b.vx = B_MAX; b.vy = 0;
      for (let i = 0; i < 20; i++) { integrate(false); clampOff(); pl.vx = pl.vy = 0; pl.x = CX + 100; pl.y = CY; }
      out.jugador = b.x < pl.x ? "rebota" : "lo atraviesa";
      // 3) Pelota rodando: ¿se detiene?
      fresh(); b = st.ball; b.x = FX0 + 100; b.y = CY - 100; b.vx = 6; b.vy = 0;
      let f = 0; while ((b.vx || b.vy) && f < 2000) { integrate(true); f++; }
      out.frenado = f < 2000 ? "se detiene en " + (f / 60).toFixed(1) + " s tras " + Math.round(b.x - FX0 - 100) + " px" : "no se detiene";
      // 4) Conducción: un jugador camina hacia la pelota y sigue empujando
      fresh(); b = st.ball; const dr = st.teams[0][2]; dr.x = CX - 200; dr.y = CY; b.x = CX - 150; b.y = CY;
      let maxGap = 0, touched = false;
      for (let i = 0; i < 150; i++) {
        const max = P_MAX * 0.8; let ddx = max - dr.vx, ddy = -dr.vy; const dd = len(ddx, ddy); if (dd > P_ACCEL) { ddx *= P_ACCEL / dd; ddy *= P_ACCEL / dd; } dr.vx += ddx; dr.vy += ddy;
        integrate(false); clampOff();
        const gap = len(b.x - dr.x, b.y - dr.y) - PR - BR;
        if (gap < 1) touched = true; else if (touched) maxGap = Math.max(maxGap, gap);
      }
      out.conduccion = touched ? "separación máxima " + maxGap.toFixed(0) + " px" : "no llegó a tocarla";
      // 5) Roce contra el palo a máxima velocidad (pasa casi tangente)
      let crossed = 0;
      for (let off = 12; off <= 14.6; off += 0.2) for (let ph = 0; ph < 15; ph += 1) {
        fresh(); b = st.ball; b.x = FX1 - off; b.y = GY0 - 200 + ph; b.vx = 0; b.vy = B_MAX;
        let hit = false; for (let i = 0; i < 25; i++) { integrate(true); if (Math.abs(b.vx) > 0.01) hit = true; }
        if (!hit) crossed++;
      }
      out.roce_palo = crossed ? crossed + " de 210 roces atraviesan el palo" : "ningún roce lo atraviesa";
      // 6) Conducción con giro de 90°: ¿la pelota acompaña al jugador?
      fresh(); b = st.ball; const tr = st.teams[0][2]; tr.x = CX - 200; tr.y = CY; b.x = CX - 175; b.y = CY;
      let lost = -1;
      for (let i = 0; i < 160; i++) {
        const wantX = i < 50 ? P_MAX * 0.75 : 0, wantY = i < 50 ? 0 : P_MAX * 0.75;
        let ddx = wantX - tr.vx, ddy = wantY - tr.vy; const dd = len(ddx, ddy); if (dd > P_ACCEL) { ddx *= P_ACCEL / dd; ddy *= P_ACCEL / dd; } tr.vx += ddx; tr.vy += ddy;
        integrate(false); clampOff();
        if (i > 50 && lost < 0 && len(b.x - tr.x, b.y - tr.y) - PR - BR > 40) lost = i;
      }
      out.giro = lost < 0 ? "la pelota acompaña el giro" : "la pelota se escapa a los " + ((lost - 50) / 60).toFixed(1) + " s del giro";
      // 7) Empujar con distintas partes del contorno: el jugador avanza a la derecha y la pelota está
      //    delante con un desvío vertical (0 = de frente, 21 = casi en el borde).
      out.superficie = {};
      for (const off of [0, 8, 14, 18, 21]) {
        fresh(); b = st.ball; const s1 = st.teams[0][2]; s1.x = CX - 150; s1.y = CY; b.x = CX - 110; b.y = CY - off;
        for (let i = 0; i < 70; i++) {
          let ddx = P_MAX - s1.vx, ddy = -s1.vy; const dd = len(ddx, ddy); if (dd > P_ACCEL) { ddx *= P_ACCEL / dd; ddy *= P_ACCEL / dd; } s1.vx += ddx; s1.vy += ddy;
          integrate(false); clampOff();
        }
        const ang = Math.round(Math.abs(Math.atan2(b.y - (CY - off), b.x - (CX - 110))) * 180 / Math.PI);
        const gap = Math.round(len(b.x - s1.x, b.y - s1.y) - PR - BR);
        out.superficie["desvío " + off] = "se va a " + ang + "° · queda a " + gap + " px";
      }
      // 8) Arrastre de costado: pelota apoyada en el costado derecho; el jugador sube
      fresh(); b = st.ball; const s2 = st.teams[0][2]; s2.x = CX; s2.y = CY; b.x = CX + PR + BR; b.y = CY;
      for (let i = 0; i < 40; i++) {
        let ddx = -s2.vx, ddy = -P_MAX * 0.7 - s2.vy; const dd = len(ddx, ddy); if (dd > P_ACCEL) { ddx *= P_ACCEL / dd; ddy *= P_ACCEL / dd; } s2.vx += ddx; s2.vy += ddy;
        integrate(false); clampOff();
      }
      out.arrastre_costado = "la pelota sube " + Math.round(CY - b.y) + " px (el jugador sube " + Math.round(CY - s2.y) + ")";
      // 9) Empujar hacia atrás: pelota detrás del jugador, que retrocede
      fresh(); b = st.ball; const s3 = st.teams[0][2]; s3.x = CX; s3.y = CY; b.x = CX - PR - BR - 2; b.y = CY + 6;
      for (let i = 0; i < 40; i++) {
        let ddx = -P_MAX * 0.7 - s3.vx, ddy = -s3.vy; const dd = len(ddx, ddy); if (dd > P_ACCEL) { ddx *= P_ACCEL / dd; ddy *= P_ACCEL / dd; } s3.vx += ddx; s3.vy += ddy;
        integrate(false); clampOff();
      }
      out.taco = "la pelota retrocede " + Math.round(CX - PR - BR - 2 - b.x) + " px y queda a " + Math.round(len(b.x - s3.x, b.y - s3.y) - PR - BR) + " px";
      // 10) Recibir con el costado: el jugador está quieto y le llega un pase a velocidad media
      // 11) Falta por choque: un jugador entra fuerte por detrás al rival que lleva la pelota
      fresh(); st.phase = "play"; b = st.ball; const car = st.teams[1][2], hit = st.teams[0][3]; hit.human = true;
      car.x = CX + 60; car.y = CY; b.x = car.x - PR - BR - 1; b.y = CY; car.vx = -2; hit.x = CX + 120; hit.y = CY; hit.vx = -P_MAX;
      let fouled = false; for (let i = 0; i < 30 && !fouled; i++) { car.vx = -2; hit.vx = -P_MAX; checkContactFouls(); if (st.phase === "setpiece") { fouled = true; break; } integrate(false); clampOff(); }
      out.choque_por_detras = fouled ? "falta (" + st.set.type + ")" : "no se cobró";
      // 12) Botón de falta con un rival cerca, y sin nadie cerca
      fresh(); st.phase = "play"; const hu = st.teams[0][1], vi = st.teams[1][3]; hu.x = CX; hu.y = CY; vi.x = CX + 30; vi.y = CY;
      tryHumanFoul(hu); out.boton_cerca = st.phase === "setpiece" ? "falta → " + (st.set.type === "penalty" ? "penal" : "tiro libre") : "nada";
      fresh(); st.phase = "play"; const hu2 = st.teams[0][1]; hu2.x = CX; hu2.y = CY; tryHumanFoul(hu2);
      out.boton_lejos = st.phase === "setpiece" ? "falta (no debería)" : "no pasa nada (correcto)";
      // 13) Falta dentro del área = penal; fuera = tiro libre
      fresh(); st.phase = "play"; const of1 = st.teams[1][1], vf1 = st.teams[0][3]; vf1.x = FX1 - 80; vf1.y = CY; of1.x = FX1 - 60; of1.y = CY; callFoul(of1, vf1);
      out.falta_en_area = st.set ? st.set.type : "nada";
      fresh(); st.phase = "play"; const of2 = st.teams[1][1], vf2 = st.teams[0][3]; vf2.x = CX; vf2.y = CY; of2.x = CX + 20; of2.y = CY; callFoul(of2, vf2);
      out.falta_lejos = st.set ? st.set.type : "nada";
      // 14) Pegado a un rival: el rival (sin pelota) se queda empujando al que la lleva
      const holdTest = (frames) => {
        fresh(); st.phase = "play"; st.holds = {}; b = st.ball; const car2 = st.teams[0][2], hol = st.teams[1][1];
        car2.x = CX; car2.y = CY; b.x = CX + PR + BR + 1; b.y = CY; hol.x = CX - PR * 2 - 1; hol.y = CY;
        for (let i = 0; i < frames && st.phase === "play"; i++) { hol.vx = 1.2; hol.vy = 0; car2.vx = car2.vy = 0; checkHolding(); integrate(false); clampOff(); b.x = car2.x + PR + BR + 1; b.y = car2.y; b.vx = b.vy = 0; }
        return st.phase === "setpiece" ? "falta " + (st.set.side === 0 ? "del rival" : "de tu equipo") : "no se cobró";
      };
      out.pegado_2s = holdTest(120);
      out.pegado_1s = holdTest(60);
      out.recepcion = {};
      for (const [label, sp] of [["pase suave", 3], ["pase firme", 5], ["pase fuerte", 7]]) {
        fresh(); b = st.ball; const s4 = st.teams[0][2]; s4.x = CX; s4.y = CY; b.x = CX + 10; b.y = CY - 140; b.vx = 0; b.vy = sp;
        for (let i = 0; i < 90; i++) { integrate(false); clampOff(); s4.vx = s4.vy = 0; s4.x = CX; s4.y = CY; }
        out.recepcion[label] = "queda a " + Math.round(len(b.x - s4.x, b.y - s4.y) - PR - BR) + " px del jugador";
      }
      st = saved; return out;
    },
    forcePenalty(side) { if (st && !st.over) { st.phase = "play"; st.foulCool = 0; setupPenalty(side); } },
    finishSoon(scoreYou, scoreRival) { if (!st) return; st.score = [scoreYou, scoreRival]; st.time = 1; st.phase = "play"; st.frames = 59; },
    human() { if (!st) return null; const h = st.teams[0].find((p) => p.human); return h ? { x: Math.round(h.x), y: Math.round(h.y), role: h.role } : null; },
    simulate(frames, difficulty) {
      cfg.difficulty = difficulty || "normal";
      const saved = st;
      st = { teams: [makeTeam(0), makeTeam(1)], ball: { x: CX, y: CY, vx: 0, vy: 0 }, score: [0, 0], time: 1e9, frames: 0, phase: "kickoff", phaseT: 0, kickoffSide: 0, paused: false, over: false, msg: "", lastTouch: null, humanRole: "FW", fouls: [0, 0], foulCool: 0, set: null };
      resetPositions();
      const touches = { GK: 0, DF: 0, MF: 0, FW: 0 }, goalsBy = { GK: 0, DF: 0, MF: 0, FW: 0 };
      const m = { passes: 0, passOk: 0, shots: 0, onTarget: 0, ownGoals: 0, shotsBy: { GK: 0, DF: 0, MF: 0, FW: 0 }, passesBy: { GK: 0, DF: 0, MF: 0, FW: 0 } };
      let pendingPass = null, pendingShot = null;
      let holdStart = 0; m.holdSum = 0; m.holdN = 0;
      m.events = { hold: { GK: 0, DF: 0, MF: 0, FW: 0 }, stuck: { GK: 0, DF: 0, MF: 0, FW: 0 }, foul: { GK: 0, DF: 0, MF: 0, FW: 0 }, freekick: { GK: 0, DF: 0, MF: 0, FW: 0 }, penalty: { GK: 0, DF: 0, MF: 0, FW: 0 }, tackleMiss: { GK: 0, DF: 0, MF: 0, FW: 0 }, tackle: { GK: 0, DF: 0, MF: 0, FW: 0 }, through: { GK: 0, DF: 0, MF: 0, FW: 0 }, sweep: { GK: 0, DF: 0, MF: 0, FW: 0 }, save: { GK: 0, DF: 0, MF: 0, FW: 0 } };
      st.track = { event(type, p) { m.events[type][p.role]++; }, kick(p, type) {
        if (!p.human && type !== "other") { m.holdSum += st.frames - holdStart; m.holdN++; }
        m.side = m.side || { kicks: [0, 0], shots: [0, 0], passes: [0, 0], clears: [0, 0] };
        m.side.kicks[p.side]++; if (type === "shot") m.side.shots[p.side]++; if (type === "pass") m.side.passes[p.side]++; if (type === "clear") m.side.clears[p.side]++;
        if (type === "pass") { m.passes++; m.passesBy[p.role]++; pendingPass = p; }
        if (type === "shot") { m.shots++; m.shotsBy[p.role]++; pendingShot = { p, frame: st.frames }; }
      } };
      let lastSc = 0, lastToucher = null;
      let ctrlOwner = null, ctrlFrames = 0;
      for (let i = 0; i < frames; i++) {
        step();
        // Conducción larga: el mismo jugador con la pelota pegada al pie más de 1,5 s seguidos
        const bb = st.ball; let own = null;
        for (const pl of allPlayers()) if (len(pl.x - bb.x, pl.y - bb.y) - PR - BR < 6) { own = pl; break; }
        if (own && own === ctrlOwner) { if (++ctrlFrames === 90) m.longHolds = (m.longHolds || 0) + 1; } else { ctrlOwner = own; ctrlFrames = 0; }
        if (st.lastTouch && st.lastTouch !== lastToucher) {
          const t = st.lastTouch;
          if (pendingPass && t !== pendingPass) { if (t.side === pendingPass.side) m.passOk++; pendingPass = null; }
          if (pendingShot && t !== pendingShot.p) { if (t.side !== pendingShot.p.side && t.role === "GK") m.onTarget++; pendingShot = null; }
          lastToucher = t; touches[t.role]++; holdStart = st.frames;
        }
        const sc = st.score[0] + st.score[1];
        if (sc !== lastSc) {
          lastSc = sc;
          if (pendingShot) { m.onTarget++; pendingShot = null; }
          if (st.lastPenalty && st.frames - st.lastPenalty.frame < 120) { m.penGoals = (m.penGoals || 0) + 1; st.lastPenalty = null; }
          if (lastToucher) { goalsBy[lastToucher.role]++; const scorer = st.score[0] > (st._s0 || 0) ? 0 : 1; if (lastToucher.side !== scorer) { m.ownGoals++; m.ownBy = (m.ownBy || "") + lastToucher.role + lastToucher.side + " "; } }
          st._s0 = st.score[0]; pendingPass = null;
        }
      }
      const out = { score: st.score.slice(), touches, goalsBy, m };
      st = saved; return out;
    },
  };
})();
