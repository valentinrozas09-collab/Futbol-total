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
  const P_ACCEL = 0.36, P_DAMP = 0.9, P_MAX = 3.0;
  const B_DAMP = 0.99, B_MAX = 15;          // la pelota corre más y frena menos
  const KICK = 11, KICK_RANGE = PR + BR + 5, KICK_COOLDOWN = 10;
  const ROLES = ["GK", "DF", "MF", "FW"];
  const ROLE_ES = { GK: "ARQ", DF: "DEF", MF: "MED", FW: "DEL" };
  const ROLE_NAME = { GK: "Arquero", DF: "Defensor", MF: "Mediocampista", FW: "Delantero" };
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
  const touch = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, kick: false };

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
    return { x, y, kick: !!(keys.Space || keys.KeyX || touch.kick) };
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
  function predictBall(t) {
    const b = st.ball, f = (1 - Math.pow(B_DAMP, t)) / (1 - B_DAMP);
    return { x: clamp(b.x + b.vx * f, FX0 + BR, FX1 - BR), y: clamp(b.y + b.vy * f, FY0 + BR, FY1 - BR) };
  }
  const speedOf = (p) => P_MAX * (p.human ? 1 : (p.side === 0 ? DIFF[cfg.difficulty].mate : DIFF[cfg.difficulty].rival).speed);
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
    for (const m of st.teams[p.side]) {
      if (m === p) continue;
      if (m.role === "GK" && (b.x - ownGoalX(p.side)) * d > 200) continue; // al arquero solo si estamos atrás
      const lead = m.role === "FW" || m.role === "MF" ? 28 : 12;
      const tx = clamp(m.x + m.vx * 10 + d * lead, FX0 + 20, FX1 - 20), ty = clamp(m.y + m.vy * 10, FY0 + 20, FY1 - 20);
      const segLen = len(tx - b.x, ty - b.y);
      if (segLen < 55 || segLen > 430) continue;
      let lane = Infinity;
      for (const o of st.teams[1 - p.side]) {
        const r = distToSegment(o.x, o.y, b.x, b.y, tx, ty);
        // Cuanto más lejos va la pelota, más tiempo tiene el rival para cortarla (y cuanto más rápido es, más cubre)
        lane = Math.min(lane, r.d - r.t * segLen * 0.135 * (speedOf(o) / 2.75));
      }
      if (lane < 26) continue;
      const progress = (tx - b.x) * d;
      const free = Math.min(nearestOpp(p.side, tx, ty).d, 140);
      const shotThreat = Math.max(0, 1 - Math.abs(oppGoalX(p.side) - tx) / 330) * (Math.abs(ty - CY) < 150 ? 1 : 0.4);
      let v = progress * 0.55 + free * 0.7 + Math.min(lane, 90) * 0.4 + shotThreat * 120 - segLen * 0.08;
      if (progress < -20) v -= 60; // pases hacia atrás solo si no hay otra opción
      if (!best || v > best.v) best = { x: tx, y: ty, v, pass: true, to: m, power: clamp(segLen * (1 - B_DAMP) + 2.6, 3.6, KICK * 0.95) };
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
    const shootMin = { FW: 0.32, MF: 0.5, DF: 0.8, GK: 9 }[p.role];
    if (shot && shot.q >= shootMin) return shot;
    if (p.role === "GK") {
      if (pass && pass.v > 20) return pass;
      return clearBall(p);
    }
    if (p.role === "DF") {
      // Juega simple; si lo presionan cerca de su arco y no hay pase, despeja a la banda
      if (pass && (pressure < 80 || pass.v > 60)) return pass;
      if (pressure < 45 && inOwnBox(p.side, b.x, b.y)) return clearBall(p);
      if (carry && carry.clear > 55) return { carry: carry.a };
      return pass || clearBall(p);
    }
    if (p.role === "MF") {
      // Organizador: prioriza el pase que hace progresar; conduce si tiene espacio
      if (pass && (pass.v > 55 || pressure < 60)) return pass;
      if (carry && carry.clear > 45) return { carry: carry.a };
      if (shot && shot.q > 0.3) return shot;
      return pass || (carry ? { carry: carry.a } : clearBall(p));
    }
    // Delantero: encara y remata; descarga solo si está muy presionado o un compañero queda mejor
    if (shot && shot.q > 0.2 && Math.abs(oppGoalX(p.side) - b.x) < 250) return shot;
    if (carry && carry.clear > 35) return { carry: carry.a };
    if (pass && (pressure < 40 || (pass.to && pass.to.role === "FW"))) return pass;
    if (shot && shot.q > 0.12) return shot;
    return carry ? { carry: carry.a } : pass || shot || clearBall(p);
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
  function supportSpot(p, owner) {
    // Busca, alrededor de la pelota, un lugar libre y con línea de pase limpia
    const b = st.ball, d = attackDir(p.side);
    const radius = p.role === "MF" ? 130 : 170;
    let best = null;
    for (const a of [-1.1, -0.6, -0.2, 0.2, 0.6, 1.1]) {
      const ang = (d > 0 ? 0 : Math.PI) + a;
      const x = clamp(b.x + Math.cos(ang) * radius, FX0 + 40, FX1 - 40), y = clamp(b.y + Math.sin(ang) * radius, FY0 + 35, FY1 - 35);
      let lane = Infinity;
      for (const o of st.teams[1 - p.side]) lane = Math.min(lane, distToSegment(o.x, o.y, b.x, b.y, x, y).d);
      const space = Math.min(nearestOpp(p.side, x, y).d, 120);
      let crowd = 0; for (const m of st.teams[p.side]) if (m !== p && m !== owner) crowd += Math.max(0, 90 - len(m.x - x, m.y - y));
      const v = space + Math.min(lane, 80) + (x - b.x) * d * 0.2 - crowd - len(p.x - x, p.y - y) * 0.15;
      if (!best || v > best.v) best = { x, y, v };
    }
    return best;
  }

  function aiThink(p, prof) {
    const b = st.ball, d = attackDir(p.side), own = ownGoalX(p.side), opp = oppGoalX(p.side);
    const owner = ballOwner();
    const weHave = owner && owner.side === p.side;
    const theyHave = owner && owner.side !== p.side;
    p.ai.kickT = null; p.ai.slow = 1;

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
      if (p.role === "FW") {
        // Ataca el espacio en la zona de remate, lejos de los defensores
        let best = null;
        for (const yy of [CY - 110, CY - 55, CY, CY + 55, CY + 110]) {
          const xx = clamp(opp - d * 150, FX0 + 60, FX1 - 60);
          const v = Math.min(nearestOpp(p.side, xx, yy).d, 130) - Math.abs(yy - b.y) * 0.1;
          if (!best || v > best.v) best = { x: xx, y: yy, v };
        }
        // No se adelanta demasiado respecto de la pelota para poder recibir
        const maxAhead = 260;
        if ((best.x - b.x) * d > maxAhead) best.x = b.x + d * maxAhead;
        p.ai.tx = best.x; p.ai.ty = best.y; return;
      }
      if (p.role === "MF") { const s = supportSpot(p, owner); p.ai.tx = s.x; p.ai.ty = s.y; return; }
      // Defensor: retaguardia, sin dejar el arco desprotegido
      p.ai.tx = d > 0 ? Math.max(own + 90, Math.min(b.x - 210, CX + 40)) : Math.min(own - 90, Math.max(b.x + 210, CX - 40));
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
    if (st.phase === "kickoff") { if (--st.phaseT <= 0) st.phase = "play"; }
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
      if (p.human) { const h = humanInput(); ix = h.x; iy = h.y; kick = h.kick; }
      else {
        // Cerca de la pelota decide más seguido (para conducir y patear con precisión)
        const near = len(p.x - st.ball.x, p.y - st.ball.y) < 70;
        if (--p.ai.timer <= 0) { p.ai.timer = near ? Math.min(prof.react, 2) : prof.react; aiThink(p, prof); }
        // Separación entre compañeros para no amontonarse
        let sx = 0, sy = 0;
        for (const m of st.teams[p.side]) if (m !== p) { const dx = p.x - m.x, dy = p.y - m.y, dd = len(dx, dy); if (dd < 60 && dd > 0) { sx += dx / dd * (60 - dd) / 60; sy += dy / dd * (60 - dd) / 60; } }
        let dx = p.ai.tx - p.x + sx * 30, dy = p.ai.ty - p.y + sy * 30;
        const dl = len(dx, dy);
        if (dl > 4) { ix = dx / dl; iy = dy / dl; if (dl < 30) { ix *= dl / 30; iy *= dl / 30; } }
        if (p.ai.kickT) kick = true;
      }
      if (frozen && st.phase === "kickoff") {
        // Durante el saque solo se mueve el que saca, y nadie puede tocar la pelota todavía
        ix = iy = 0; kick = false;
      }
      const speed = p.human ? 1 : prof.speed * (p.ai.slow || 1);
      p.vx = (p.vx + ix * P_ACCEL * speed) * P_DAMP; p.vy = (p.vy + iy * P_ACCEL * speed) * P_DAMP;
      const sp = len(p.vx, p.vy), max = P_MAX * speed * (kick ? 0.85 : 1);
      if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
      if (p.cool > 0) p.cool--;
      p.kicking = kick;
      if (kick && p.cool === 0 && st.phase === "play") tryKick(p, prof);
    }
    integrate(false);
  }

  function tryKick(p, prof) {
    const b = st.ball; const dx = b.x - p.x, dy = b.y - p.y, d = len(dx, dy);
    if (d > KICK_RANGE) return;
    let kx = dx / d, ky = dy / d, power = KICK;
    const plan = p.human ? null : p.ai.kickT;
    if (!p.human && p.ai.kickT) {
      // La IA patea hacia su objetivo (con error según dificultad) si el ángulo es razonable
      let tx = p.ai.kickT.x - b.x, ty = p.ai.kickT.y - b.y; const tl = len(tx, ty) || 1; tx /= tl; ty /= tl;
      if (kx * tx + ky * ty < 0.62) return;
      // Error de puntería según dificultad (los pases son más precisos que los remates)
      const err = prof.noise * (p.ai.kickT.pass ? 0.6 : 1);
      const ang = Math.atan2(ty, tx) + (Math.random() - 0.5) * 2 * err;
      kx = Math.cos(ang); ky = Math.sin(ang);
      power = (p.ai.kickT.power || KICK) * prof.power;
      // La IA controla la dirección: el remate apenas conserva la velocidad previa de la pelota
      b.vx *= 0.2; b.vy *= 0.2;
      p.ai.kickT = null;
    }
    b.vx += kx * power; b.vy += ky * power;
    const bs = len(b.vx, b.vy); if (bs > B_MAX) { b.vx *= B_MAX / bs; b.vy *= B_MAX / bs; }
    p.cool = KICK_COOLDOWN; st.lastTouch = p;
    if (p.human) st.kickFlash = 8;
    if (st.track) st.track.kick(p, p.human ? "human" : plan ? (plan.shot ? "shot" : plan.pass ? "pass" : "clear") : "other");
  }

  function integrate(onlyBall) {
    const b = st.ball;
    if (!onlyBall) for (const p of allPlayers()) {
      p.x += p.vx; p.y += p.vy;
      // Los jugadores no salen de la cancha (pueden pisar apenas la línea de fondo)
      p.x = clamp(p.x, FX0 - 20, FX1 + 20); p.y = clamp(p.y, FY0 - 20, FY1 + 20);
    }
    b.vx *= B_DAMP; b.vy *= B_DAMP;
    b.x += b.vx; b.y += b.vy;
    // Paredes de la cancha, con la boca del arco abierta
    const inMouth = b.y > GY0 && b.y < GY1;
    if (b.y < FY0 + BR) { b.y = FY0 + BR; b.vy = Math.abs(b.vy) * 0.7; }
    if (b.y > FY1 - BR) { b.y = FY1 - BR; b.vy = -Math.abs(b.vy) * 0.7; }
    if (!inMouth) {
      if (b.x < FX0 + BR) { b.x = FX0 + BR; b.vx = Math.abs(b.vx) * 0.7; }
      if (b.x > FX1 - BR) { b.x = FX1 - BR; b.vx = -Math.abs(b.vx) * 0.7; }
    } else {
      // Red del arco
      if (b.x < FX0 - GOAL_D + BR) { b.x = FX0 - GOAL_D + BR; b.vx = Math.abs(b.vx) * 0.3; }
      if (b.x > FX1 + GOAL_D - BR) { b.x = FX1 + GOAL_D - BR; b.vx = -Math.abs(b.vx) * 0.3; }
      if (b.x < FX0 || b.x > FX1) { if (b.y < GY0 + BR) { b.y = GY0 + BR; b.vy = Math.abs(b.vy) * 0.5; } if (b.y > GY1 - BR) { b.y = GY1 - BR; b.vy = -Math.abs(b.vy) * 0.5; } }
    }
    for (const [px, py] of POSTS) collideStatic(b, BR, px, py, POST_R, 0.8);
    if (!onlyBall) {
      const ps = allPlayers();
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) collide(ps[i], PR, 1, ps[j], PR, 1, 0.5);
        collide(ps[i], PR, 3, b, BR, 1, 0.45, true);
        for (const [px, py] of POSTS) collideStatic(ps[i], PR, px, py, POST_R, 0.3);
      }
    }
    // ¿Gol?
    if (st.phase === "play") {
      if (b.x < FX0 - BR && b.y > GY0 && b.y < GY1) goal(1);
      else if (b.x > FX1 + BR && b.y > GY0 && b.y < GY1) goal(0);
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
    const imp = -(1 + rest) * rv / (1 / ma + 1 / mc);
    a.vx -= imp * nx / ma; a.vy -= imp * ny / ma;
    c.vx += imp * nx / mc; c.vy += imp * ny / mc;
    if (isBall && st) {
      st.lastTouch = a;
      // Atajada del arquero: si la pelota iba hacia su arco, la desvía hacia afuera y al costado
      if (a.role === "GK" && !a.human) {
        const d = attackDir(a.side);
        if (c.vx * d < 0 && Math.abs(a.x - ownGoalX(a.side)) < 140) {
          const sp = Math.max(3, len(c.vx, c.vy) * 0.6);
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
  function draw() {
    if (!ctx) return;
    const b = st.ball;
    ctx.clearRect(0, 0, W, H);
    // Césped liso con dos tonos suaves
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#14532d"); g.addColorStop(1, "#166534");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2;
    ctx.strokeRect(FX0, FY0, FX1 - FX0, FY1 - FY0);
    ctx.beginPath(); ctx.moveTo(CX, FY0); ctx.lineTo(CX, FY1); ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, CY, 60, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeRect(FX0, CY - 150, 130, 300); ctx.strokeRect(FX1 - 130, CY - 150, 130, 300);
    // Arcos
    ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.fillRect(FX0 - GOAL_D, GY0, GOAL_D, GOAL_H); ctx.strokeRect(FX0 - GOAL_D, GY0, GOAL_D, GOAL_H);
    ctx.fillRect(FX1, GY0, GOAL_D, GOAL_H); ctx.strokeRect(FX1, GY0, GOAL_D, GOAL_H);
    ctx.fillStyle = "#f8fafc"; for (const [px, py] of POSTS) { ctx.beginPath(); ctx.arc(px, py, POST_R, 0, Math.PI * 2); ctx.fill(); }
    // Jugadores
    for (const p of allPlayers()) {
      ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2);
      ctx.fillStyle = p.side === 0 ? "#10b981" : "#f59e0b"; ctx.fill();
      ctx.lineWidth = p.kicking ? 4 : 2; ctx.strokeStyle = p.kicking ? "#ffffff" : "rgba(9,13,22,.9)"; ctx.stroke();
      if (p.human) { ctx.beginPath(); ctx.arc(p.x, p.y, PR + 6, 0, Math.PI * 2); ctx.strokeStyle = "#ffd700"; ctx.lineWidth = 2.5; ctx.stroke(); }
      ctx.fillStyle = "#0b1120"; ctx.font = "bold 10px Inter, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ROLE_ES[p.role], p.x, p.y + 1);
    }
    // Pelota
    ctx.beginPath(); ctx.arc(b.x, b.y, BR, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "#0b1120"; ctx.stroke();
    // Mensajes centrales
    let text = "";
    if (st.paused) text = "PAUSA";
    else if (st.phase === "goal") text = st.msg;
    else if (st.phase === "kickoff") text = st.kickoffSide === 0 ? "Saca tu equipo" : "Saca el rival";
    if (text) {
      ctx.fillStyle = "rgba(9,13,22,.7)"; ctx.fillRect(CX - 220, CY - 34, 440, 56);
      ctx.fillStyle = "#ffd700"; ctx.font = "italic 700 30px 'Barlow Condensed', sans-serif"; ctx.textAlign = "center";
      ctx.fillText(text.toUpperCase(), CX, CY - 4);
    }
  }
  function updateHud() {
    if (!hud || !st) return;
    const m = Math.floor(Math.max(0, st.time) / 60), s = String(Math.max(0, st.time) % 60).padStart(2, "0");
    hud.innerHTML = `<span class="ar-team you">VOS <b>${st.score[0]}</b></span><span class="ar-clock">${m}:${s}</span><span class="ar-team rival"><b>${st.score[1]}</b> RIVAL</span>`;
  }

  // ---------------------------------------------------------------- Bucle
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (!lastT) lastT = t;
    acc += Math.min(100, t - lastT); lastT = t;
    const prevTime = st.time;
    while (acc >= 1000 / 60) { acc -= 1000 / 60; if (!st.paused && !st.over) step(); if (st.over) break; }
    if (st.time !== prevTime) updateHud();
    draw();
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
      ${st ? `<p class="ar-you">Jugás de <b>${ROLE_NAME[st.humanRole]}</b> (anillo dorado). Tu equipo es el verde y ataca hacia la derecha.</p>` : ""}
      <div class="ar-hud" id="ar-hud"></div>
      <div class="ar-stage">
        <canvas id="ar-canvas" width="${W}" height="${H}" aria-label="Cancha de Fútbol Arena"></canvas>
        <div class="ar-touch" aria-hidden="true"><div class="ar-stick" id="ar-stick"><span id="ar-knob"></span></div><button type="button" class="ar-kick" id="ar-kick">PATEAR</button></div>
      </div>
      ${st && st.over ? `<div class="guess-result ${st.score[0] > st.score[1] ? "win" : st.score[0] < st.score[1] ? "lose" : ""}">${st.msg}</div>` : ""}
      <div class="ar-actions">
        <button type="button" class="btn ${st ? "btn-accent" : "btn-primary"}" id="ar-start">${st ? (st.over ? "Jugar otro partido" : "Reiniciar partido") : "▶ Jugar partido"}</button>
        ${playing ? `<button type="button" class="btn btn-hint" id="ar-pause">${st.paused ? "Reanudar" : "Pausa (P)"}</button>` : ""}
      </div>
      <p class="ar-help">⌨️ Flechas o WASD para moverte · <b>Espacio</b> o <b>X</b> para patear (si lo mantenés, patea al tocar la pelota) · <b>P</b> pausa. En el celular: joystick a la izquierda y botón PATEAR (girá el teléfono para ver la cancha más grande).</p>`;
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
    const tmp = { teams: [makeTeam(0), makeTeam(1)], ball: { x: CX, y: CY, vx: 0, vy: 0 }, score: [0, 0], time: cfg.minutes * 60, kickoffSide: 0, phase: "kickoff", paused: false };
    st = tmp; resetPositions(); draw(); st = null;
    hud.innerHTML = '<span class="ar-team you">VOS <b>0</b></span><span class="ar-clock">' + cfg.minutes + ':00</span><span class="ar-team rival"><b>0</b> RIVAL</span>';
  }
  function togglePause() { if (!st || st.over) return; st.paused = !st.paused; const b = root.querySelector("#ar-pause"); if (b) b.textContent = st.paused ? "Reanudar" : "Pausa (P)"; draw(); }

  function bindTouch() {
    const stick = root.querySelector("#ar-stick"), knob = root.querySelector("#ar-knob"), kickBtn = root.querySelector("#ar-kick");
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
  const GAME_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "KeyX"];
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
    finishSoon(scoreYou, scoreRival) { if (!st) return; st.score = [scoreYou, scoreRival]; st.time = 1; st.phase = "play"; st.frames = 59; },
    human() { if (!st) return null; const h = st.teams[0].find((p) => p.human); return h ? { x: Math.round(h.x), y: Math.round(h.y), role: h.role } : null; },
    simulate(frames, difficulty) {
      cfg.difficulty = difficulty || "normal";
      const saved = st;
      st = { teams: [makeTeam(0), makeTeam(1)], ball: { x: CX, y: CY, vx: 0, vy: 0 }, score: [0, 0], time: 1e9, frames: 0, phase: "kickoff", phaseT: 0, kickoffSide: 0, paused: false, over: false, msg: "", lastTouch: null, humanRole: "FW" };
      resetPositions();
      const touches = { GK: 0, DF: 0, MF: 0, FW: 0 }, goalsBy = { GK: 0, DF: 0, MF: 0, FW: 0 };
      const m = { passes: 0, passOk: 0, shots: 0, onTarget: 0, ownGoals: 0, shotsBy: { GK: 0, DF: 0, MF: 0, FW: 0 }, passesBy: { GK: 0, DF: 0, MF: 0, FW: 0 } };
      let pendingPass = null, pendingShot = null;
      let holdStart = 0; m.holdSum = 0; m.holdN = 0;
      st.track = { kick(p, type) {
        if (!p.human && type !== "other") { m.holdSum += st.frames - holdStart; m.holdN++; }
        m.side = m.side || { kicks: [0, 0], shots: [0, 0], passes: [0, 0], clears: [0, 0] };
        m.side.kicks[p.side]++; if (type === "shot") m.side.shots[p.side]++; if (type === "pass") m.side.passes[p.side]++; if (type === "clear") m.side.clears[p.side]++;
        if (type === "pass") { m.passes++; m.passesBy[p.role]++; pendingPass = p; }
        if (type === "shot") { m.shots++; m.shotsBy[p.role]++; pendingShot = { p, frame: st.frames }; }
      } };
      let lastSc = 0, lastToucher = null;
      for (let i = 0; i < frames; i++) {
        step();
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
          if (lastToucher) { goalsBy[lastToucher.role]++; const scorer = st.score[0] > (st._s0 || 0) ? 0 : 1; if (lastToucher.side !== scorer) { m.ownGoals++; m.ownBy = (m.ownBy || "") + lastToucher.role + lastToucher.side + " "; } }
          st._s0 = st.score[0]; pendingPass = null;
        }
      }
      const out = { score: st.score.slice(), touches, goalsBy, m };
      st = saved; return out;
    },
  };
})();
