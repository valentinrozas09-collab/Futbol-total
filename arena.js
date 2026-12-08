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
  const P_ACCEL = 0.42, P_DAMP = 0.9, P_MAX = 3.6;
  const B_DAMP = 0.988, B_MAX = 13;
  const KICK = 9.5, KICK_RANGE = PR + BR + 5, KICK_COOLDOWN = 14;
  const ROLES = ["GK", "DF", "MF", "FW"];
  const ROLE_ES = { GK: "ARQ", DF: "DEF", MF: "MED", FW: "DEL" };
  const ROLE_NAME = { GK: "Arquero", DF: "Defensor", MF: "Mediocampista", FW: "Delantero" };
  const DIFF = {
    easy:   { label: "Fácil",   rival: { speed: 0.82, react: 14, noise: 0.28, power: 0.85 }, mate: { speed: 0.95, react: 8, noise: 0.14, power: 0.95 } },
    normal: { label: "Normal",  rival: { speed: 0.97, react: 8,  noise: 0.14, power: 0.95 }, mate: { speed: 0.97, react: 8, noise: 0.14, power: 0.95 } },
    hard:   { label: "Difícil", rival: { speed: 1.14, react: 3,  noise: 0.04, power: 1.08 }, mate: { speed: 1.0,  react: 6, noise: 0.1,  power: 1.0 } },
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

  function formationSpot(p, bx) {
    // Posición base del puesto según dónde está la pelota (la formación sube y baja con el juego).
    const d = attackDir(p.side), own = ownGoalX(p.side);
    const L = FX1 - FX0;
    const progress = (bx - own) * d / L; // 0 = pelota en su arco, 1 = en el arco rival
    const depth = { GK: 0.03, DF: 0.22 + progress * 0.22, MF: 0.38 + progress * 0.3, FW: 0.55 + progress * 0.33 }[p.role];
    return own + d * L * clamp(depth, 0.02, 0.92);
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
  function allPlayers() { return st.teams[0].concat(st.teams[1]); }
  function nearestOpponentDist(side, x, y) {
    let m = Infinity; for (const o of st.teams[1 - side]) m = Math.min(m, len(o.x - x, o.y - y)); return m;
  }
  // Tiempo aproximado hasta la pelota, con preferencia por puesto según la zona del balón
  function chaseScore(p) {
    const b = st.ball, d = attackDir(p.side);
    const dist = len(b.x + b.vx * 8 - p.x, b.y + b.vy * 8 - p.y);
    const zone = (b.x - ownGoalX(p.side)) * d / (FX1 - FX0); // 0 propio arco .. 1 arco rival
    let w = 1;
    if (p.role === "GK") w = inOwnBox(p.side, b.x, b.y) ? 0.6 : 99;
    if (p.role === "DF") w = zone < 0.5 ? 0.85 : 1.6;
    if (p.role === "MF") w = 0.95;
    if (p.role === "FW") w = zone > 0.45 ? 0.8 : 1.5;
    return dist * w;
  }
  function inOwnBox(side, x, y) {
    const own = ownGoalX(side);
    return Math.abs(x - own) < 130 && y > CY - 150 && y < CY + 150;
  }
  function chaserOf(side) {
    let best = null, bs = Infinity;
    for (const p of st.teams[side]) { const s = chaseScore(p); if (s < bs) { bs = s; best = p; } }
    return best;
  }

  // Elige a dónde mandar la pelota: remate (con el palo lejos del arquero) o pase a un compañero mejor ubicado.
  function chooseTarget(p, prof) {
    const d = attackDir(p.side), goalX = oppGoalX(p.side);
    const gk = st.teams[1 - p.side].find((o) => o.role === "GK");
    const farY = gk.y < CY ? GY1 - 18 : GY0 + 18;
    const distGoal = Math.abs(goalX - st.ball.x);
    const shootRange = p.role === "FW" ? 330 : p.role === "MF" ? 260 : 170;
    if (distGoal < shootRange && Math.abs(st.ball.y - CY) < 210) return { x: goalX + d * 10, y: farY, shot: true };
    // Pase: compañero más adelantado y libre
    let best = null, bestV = -Infinity;
    for (const m of st.teams[p.side]) {
      if (m === p || m.role === "GK") continue;
      const ahead = (m.x - p.x) * d;
      if (ahead < 10) continue;
      const free = nearestOpponentDist(p.side, m.x, m.y);
      const v = ahead * 0.6 + Math.min(free, 120) - len(m.x - p.x, m.y - p.y) * 0.25;
      if (free > 45 && v > bestV) { bestV = v; best = m; }
    }
    if (best && (p.role !== "FW" || distGoal > 360)) return { x: best.x + d * 25, y: best.y, pass: true };
    // Sin pase claro: el defensor y el arquero despejan hacia una banda, el resto conduce al arco
    if (p.role === "DF" || p.role === "GK") return { x: p.x + d * 400, y: p.y < CY ? FY0 + 60 : FY1 - 60, clear: true };
    return { x: goalX, y: CY + (Math.random() - 0.5) * 60, dribble: true };
  }

  function aiThink(p, prof) {
    const b = st.ball, d = attackDir(p.side), own = ownGoalX(p.side);
    const humanMate = st.teams[p.side].find((m) => m.human);
    let chaser = chaserOf(p.side);
    // Si el humano está más cerca de la pelota que el elegido, los compañeros no le "roban" la pelota
    if (humanMate && chaser !== humanMate && len(humanMate.x - b.x, humanMate.y - b.y) < len(chaser.x - b.x, chaser.y - b.y) + 10) chaser = humanMate;
    p.ai.kickT = null;

    if (p.role === "GK") {
      const dangerous = inOwnBox(p.side, b.x, b.y) && (chaser === p || len(b.x - p.x, b.y - p.y) < 70);
      if (dangerous) return goForBall(p, prof);
      // Línea de arco: se ubica entre la pelota y el centro del arco
      const t = clamp((b.x - own) * d / 400, 0, 1);
      p.ai.tx = own + d * (22 + t * 18);
      p.ai.ty = clamp(CY + (b.y - CY) * (0.55 - t * 0.2), GY0 + 8, GY1 - 8);
      return;
    }
    if (p === chaser) return goForBall(p, prof);

    const fx = formationSpot(p, b.x);
    if (p.role === "DF") {
      // Entre la pelota y su arco, marcando al rival más adelantado
      const threat = st.teams[1 - p.side].filter((o) => o.role !== "GK").sort((a, c) => (a.x - c.x) * d - (c.x - a.x) * d)[0];
      let ty = CY + (b.y - CY) * 0.45;
      if (threat && (threat.x - own) * d < (fx - own) * d + 120) ty = (ty + threat.y) / 2;
      p.ai.tx = Math.min((fx - own) * d, (b.x - own) * d - 40) * d + own;
      p.ai.ty = ty;
    } else if (p.role === "MF") {
      // Apoyo: un poco detrás de la jugada, del lado contrario a la pelota para abrir una línea de pase
      p.ai.tx = clamp(b.x - d * 90, FX0 + 60, FX1 - 60);
      if ((p.ai.tx - own) * d < (fx - own) * d - 60) p.ai.tx = fx - d * 60;
      p.ai.ty = b.y < CY ? CY + 70 : CY - 70;
    } else {
      // Delantero: se ofrece arriba, cerca del área rival, lejos de su marcador
      p.ai.tx = clamp(Math.max((fx - own) * d, (b.x - own) * d + 110) * d + own, FX0 + 80, FX1 - 80);
      const marker = st.teams[1 - p.side].find((o) => o.role === "DF");
      p.ai.ty = marker ? (marker.y < CY ? CY + 55 : CY - 55) : CY;
    }
  }

  function goForBall(p, prof) {
    const b = st.ball;
    const tgt = chooseTarget(p, prof);
    // Punto detrás de la pelota mirando al objetivo
    let ax = tgt.x - b.x, ay = tgt.y - b.y; const al = len(ax, ay) || 1; ax /= al; ay /= al;
    const bx = b.x + b.vx * 4, by = b.y + b.vy * 4;
    const behindX = bx - ax * (PR + BR - 2), behindY = by - ay * (PR + BR - 2);
    // Si está del lado equivocado de la pelota, la rodea (evita empujarla hacia su propio arco)
    const rx = p.x - bx, ry = p.y - by;
    const wrongSide = (rx * ax + ry * ay) > 0;
    if (wrongSide && len(rx, ry) < 60) {
      const side = (rx * -ay + ry * ax) > 0 ? 1 : -1;
      p.ai.tx = bx + -ay * side * 40 - ax * 30; p.ai.ty = by + ax * side * 40 - ay * 30;
    } else { p.ai.tx = behindX; p.ai.ty = behindY; }
    const aligned = ((bx - p.x) * ax + (by - p.y) * ay) / (len(bx - p.x, by - p.y) || 1);
    if (aligned > (tgt.shot ? 0.88 : 0.8) && !tgt.dribble) p.ai.kickT = tgt;
    if (tgt.dribble) { p.ai.tx = b.x + ax * 6; p.ai.ty = b.y + ay * 6; if (aligned > 0.9 && Math.abs(oppGoalX(p.side) - b.x) < 360) p.ai.kickT = { x: oppGoalX(p.side), y: CY + (Math.random() - 0.5) * 80, shot: true }; }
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
        if (--p.ai.timer <= 0) { p.ai.timer = prof.react; aiThink(p, prof); }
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
      const speed = p.human ? 1 : prof.speed;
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
    if (!p.human && p.ai.kickT) {
      // La IA patea hacia su objetivo (con error según dificultad) si el ángulo es razonable
      let tx = p.ai.kickT.x - b.x, ty = p.ai.kickT.y - b.y; const tl = len(tx, ty) || 1; tx /= tl; ty /= tl;
      if (kx * tx + ky * ty < 0.55) return;
      const ang = Math.atan2(ty, tx) + (Math.random() - 0.5) * 2 * prof.noise;
      kx = Math.cos(ang); ky = Math.sin(ang);
      power = KICK * prof.power * (p.ai.kickT.pass ? clamp(tl / 260, 0.55, 0.95) : 1);
    }
    b.vx += kx * power; b.vy += ky * power;
    const bs = len(b.vx, b.vy); if (bs > B_MAX) { b.vx *= B_MAX / bs; b.vy *= B_MAX / bs; }
    p.cool = KICK_COOLDOWN; st.lastTouch = p;
    if (p.human) st.kickFlash = 8;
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
    if (isBall && st) st.lastTouch = a;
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
      let lastSc = 0, lastToucher = null;
      for (let i = 0; i < frames; i++) {
        step();
        if (st.lastTouch && st.lastTouch !== lastToucher) { lastToucher = st.lastTouch; touches[st.lastTouch.role]++; }
        const sc = st.score[0] + st.score[1];
        if (sc !== lastSc) { lastSc = sc; if (lastToucher) goalsBy[lastToucher.role]++; }
      }
      const out = { score: st.score.slice(), touches, goalsBy };
      st = saved; return out;
    },
  };
})();
