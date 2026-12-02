/*
 * Penales de Conocimiento
 * Reglas propias de Fútbol Total:
 * - Tanda de 5 penales por lado (y muerte súbita si hay empate).
 * - TU PATEADA: elegís la dificultad de la pregunta (1 a 3 ⚽). Si respondés mal, el penal se pierde.
 *   Si respondés bien, elegís palo. Si el arquero adivina el lado, puede atajar: cuanto más
 *   difícil fue la pregunta, menos probable es que la ataje.
 * - TU ATAJADA: respondés una pregunta. Si acertás, elegís hacia dónde tirarte;
 *   si adivinás el lado del rival, atajás casi seguro. Si fallás, el rival convierte (salvo que la tire afuera).
 * - Cada pregunta tiene 15 segundos.
 * - Las preguntas salen de la base de Mundiales del proyecto (sedes, campeones, premios, grupos, planteles).
 */
(function () {
  "use strict";
  const ftEmit = (type, detail) => document.dispatchEvent(new CustomEvent("ft:" + type, { detail: Object.assign({ mode: "penalties" }, detail || {}) }));
  const root = document.getElementById("penalties-content");
  if (!root) return;

  const ROUNDS = 5;
  const QUESTION_SECONDS = 15;
  const SIDES = [{ id: 0, label: "Palo izquierdo" }, { id: 1, label: "Al medio" }, { id: 2, label: "Palo derecho" }];
  const SAVE_WHEN_GUESSED = { 1: 0.7, 2: 0.45, 3: 0.2 }; // probabilidad de atajada si el arquero adivina el lado
  const MATCH = {
    easy: { label: "Fácil", keeperMult: 0.8, rivalMiss: 0.18, defenseLevels: [1, 1, 2] },
    normal: { label: "Normal", keeperMult: 1, rivalMiss: 0.1, defenseLevels: [1, 2, 2, 3] },
    hard: { label: "Difícil", keeperMult: 1.2, rivalMiss: 0.05, defenseLevels: [2, 3, 3] },
  };
  const RIVALS = ["Selección del Resto del Mundo", "Combinado Sudamericano", "Combinado Europeo", "Los Históricos FC", "Club Atlético Pizarra"];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rnd = (a) => a[Math.floor(Math.random() * a.length)];
  const shuffle = (a) => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
  const flag = (t) => (window.TEAM_FLAG && window.TEAM_FLAG[t]) || "";

  // ---------------------------------------------------------------- Banco de preguntas

  let W, YEARS, notable;
  function prepare() {
    W = window.WORLD_CUPS || {};
    YEARS = Object.keys(W).filter((y) => W[y].winner).sort();
    notable = [];
    for (const y of YEARS) {
      const ed = W[y];
      for (const team of Object.keys(ed.players || {})) {
        for (const name of ed.players[team]) {
          const r = window.playerRating ? window.playerRating(y, team, name) : 0;
          const pos = ed.positions && ed.positions[team] && ed.positions[team][name];
          if (r >= 86 && pos) notable.push({ year: y, team, name, pos });
        }
      }
    }
  }
  function options(correct, pool) {
    const others = shuffle(Array.from(new Set(pool.filter((x) => x && x !== correct)))).slice(0, 3);
    if (others.length < 3) return null;
    return shuffle([correct, ...others]);
  }
  const POS_ES = { GK: "Arquero", DF: "Defensor", MF: "Mediocampista", FW: "Delantero" };

  const GENERATORS = {
    1: [
      () => { const y = rnd(YEARS); return { key: "champ" + y, q: `¿Qué selección ganó el Mundial ${y}?`, a: W[y].winner, opts: options(W[y].winner, W[y].teams) }; },
      () => { const y = rnd(YEARS); return { key: "host" + y, q: `¿Dónde se jugó el Mundial ${y}?`, a: W[y].host, opts: options(W[y].host, YEARS.map((x) => W[x].host)) }; },
    ],
    2: [
      () => { const y = rnd(YEARS); return { key: "runner" + y, q: `¿Quién fue subcampeón del Mundial ${y}?`, a: W[y].runnerUp, opts: options(W[y].runnerUp, W[y].teams) }; },
      () => { const p = rnd(notable); return { key: "team" + p.name + p.year, q: `¿Para qué selección jugó ${p.name} en el Mundial ${p.year}?`, a: p.team, opts: options(p.team, W[p.year].teams) }; },
      () => {
        const y = rnd(YEARS), groups = W[y].groups, letter = rnd(Object.keys(groups)), team = rnd(groups[letter]);
        const mate = rnd(groups[letter].filter((t) => t !== team));
        const outside = W[y].teams.filter((t) => !groups[letter].includes(t));
        return { key: "group" + y + team, q: `¿Qué selección compartió grupo con ${team} en el Mundial ${y}?`, a: mate, opts: options(mate, outside) };
      },
    ],
    3: [
      () => { const y = rnd(YEARS); const a = W[y].goldenBoot; return { key: "boot" + y, q: `¿Quién ganó la Bota de Oro del Mundial ${y}?`, a, opts: options(a, YEARS.flatMap((x) => [W[x].goldenBoot, W[x].goldenBall])) }; },
      () => { const y = rnd(YEARS); const a = W[y].goldenBall; return { key: "ball" + y, q: `¿Quién fue elegido mejor jugador (Balón de Oro) del Mundial ${y}?`, a, opts: options(a, YEARS.flatMap((x) => [W[x].goldenBall, W[x].goldenBoot])) }; },
      () => { const y = rnd(YEARS); return { key: "hostyear" + y, q: `¿En qué año fue sede ${W[y].host}?`, a: y, opts: options(y, YEARS) }; },
      () => { const p = rnd(notable); const a = POS_ES[p.pos]; return { key: "pos" + p.name + p.year, q: `¿En qué puesto figuraba ${p.name} (${p.team}) en el Mundial ${p.year}?`, a, opts: shuffle(Object.values(POS_ES)) }; },
    ],
  };
  function question(level) {
    for (let i = 0; i < 40; i++) {
      const q = rnd(GENERATORS[level])();
      if (q && q.a && q.opts && q.opts.includes(q.a) && !st.asked.has(q.key)) { st.asked.add(q.key); q.level = level; return q; }
    }
    const q = GENERATORS[1][0](); q.level = 1; return q;
  }

  // ---------------------------------------------------------------- Estado y flujo

  let difficulty = "normal";
  let st = null;
  let timer = null;

  function newMatch() {
    if (!W) prepare();
    stopTimer();
    st = {
      rival: rnd(RIVALS),
      you: [], opp: [],          // true = gol, false = errado/atajado
      turn: "you",               // quién patea
      phase: "choose",           // choose | question | aim | result | over
      q: null, level: 1, timeLeft: QUESTION_SECONDS,
      asked: new Set(),
      outcome: null,
    };
    render();
  }
  const goals = (arr) => arr.filter(Boolean).length;

  function decided() {
    const y = goals(st.you), o = goals(st.opp), ny = st.you.length, no = st.opp.length;
    if (ny <= ROUNDS && no <= ROUNDS) {
      if (y + (ROUNDS - ny) < o) return "opp";
      if (o + (ROUNDS - no) < y) return "you";
      if (ny === ROUNDS && no === ROUNDS && y !== o) return y > o ? "you" : "opp";
      return null;
    }
    if (ny === no && y !== o) return y > o ? "you" : "opp"; // muerte súbita
    return null;
  }

  function startQuestion(level) {
    st.level = level;
    st.q = question(level);
    st.phase = "question";
    st.timeLeft = QUESTION_SECONDS;
    render();
    startTimer();
  }
  function startTimer() {
    stopTimer();
    timer = setInterval(() => {
      st.timeLeft--;
      const el = root.querySelector("#pk-time");
      if (el) el.textContent = String(st.timeLeft);
      const bar = root.querySelector("#pk-timebar");
      if (bar) bar.style.width = (st.timeLeft / QUESTION_SECONDS) * 100 + "%";
      if (st.timeLeft <= 0) answer(null);
    }, 1000);
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function answer(opt) {
    if (st.phase !== "question") return;
    stopTimer();
    const ok = opt === st.q.a;
    st.lastAnswer = { ok, given: opt, correct: st.q.a, timeout: opt === null };
    if (ok) { ftEmit("correct"); st.phase = "aim"; render(); return; }
    ftEmit("error");
    if (st.turn === "you") resolve(false, null, null, "Respuesta incorrecta: el penal se perdió.");
    else {
      const miss = Math.random() < MATCH[difficulty].rivalMiss;
      resolve(!miss, null, rnd(SIDES).id, miss ? "No llegaste a reaccionar… ¡pero el rival la tiró afuera!" : "No llegaste a reaccionar: gol del rival.");
    }
  }

  function aim(side) {
    if (st.phase !== "aim") return;
    if (st.turn === "you") {
      const keeper = rnd(SIDES).id;
      let scored = true, text;
      if (keeper === side) {
        const p = Math.min(0.95, SAVE_WHEN_GUESSED[st.level] * MATCH[difficulty].keeperMult);
        scored = Math.random() >= p;
        text = scored ? "El arquero adivinó el lado, pero el remate fue imposible. ¡GOOOL!" : "¡Atajó el arquero! Adivinó el palo.";
      } else text = "Arquero para un lado, pelota para el otro. ¡GOOOL!";
      resolve(scored, side, keeper, text);
    } else {
      const shot = rnd(SIDES).id;
      if (Math.random() < MATCH[difficulty].rivalMiss) return resolve(false, side, shot, "¡La tiró afuera el rival!");
      const saved = shot === side && Math.random() < 0.85;
      resolve(!saved, side, shot, saved ? "¡ATAJADÓN! Adivinaste el lado." : shot === side ? "Llegaste, pero entró pegada al palo." : "Te tiraste al otro lado: gol del rival.");
    }
  }

  function resolve(goal, yourSide, otherSide, text) {
    if (st.turn === "you") st.you.push(goal); else st.opp.push(goal);
    st.outcome = { goal, text, turn: st.turn, ball: st.turn === "you" ? yourSide : otherSide, keeper: st.turn === "you" ? otherSide : yourSide };
    const winner = decided();
    if (winner) {
      st.phase = "over";
      st.winner = winner;
      ftEmit(winner === "you" ? "win" : "lose", { difficulty, score: goals(st.you) + "-" + goals(st.opp) });
    } else {
      st.phase = "result";
    }
    render();
  }

  function nextKick() {
    st.turn = st.turn === "you" ? "opp" : "you";
    st.outcome = null;
    st.lastAnswer = null;
    if (st.turn === "you") { st.phase = "choose"; render(); }
    else startQuestion(rnd(MATCH[difficulty].defenseLevels));
  }

  // ---------------------------------------------------------------- Vista

  function marks(arr) {
    const total = Math.max(ROUNDS, st.you.length, st.opp.length);
    return Array.from({ length: total }, (_, i) => i < arr.length ? `<i class="pk-mark ${arr[i] ? "goal" : "miss"}">${arr[i] ? "●" : "✕"}</i>` : '<i class="pk-mark"></i>').join("");
  }
  function goalHtml() {
    const o = st.outcome;
    const ball = o && o.ball !== null && o.ball !== undefined ? o.ball : null;
    const keeper = o && o.keeper !== null && o.keeper !== undefined ? o.keeper : 1;
    const aimMode = st.phase === "aim";
    return `<div class="pk-goal ${o ? (o.goal ? "is-goal" : "is-saved") : ""}">
      <div class="pk-net">${SIDES.map((s) => aimMode ? `<button type="button" class="pk-zone" data-side="${s.id}">${st.turn === "you" ? "Patear" : "Tirarme"}<small>${s.label}</small></button>` : '<span class="pk-zone-static"></span>').join("")}</div>
      <span class="pk-keeper pk-pos-${keeper}">🧤</span>
      ${ball !== null ? `<span class="pk-ball pk-pos-${ball}">⚽</span>` : '<span class="pk-ball pk-spot">⚽</span>'}
    </div>`;
  }
  function stageHtml() {
    if (st.phase === "choose") {
      return `<div class="pk-stage"><span class="eyebrow">TE TOCA PATEAR</span><h3>Elegí la dificultad de tu pregunta</h3><p class="subtitle">Si respondés bien, elegís palo. Cuanto más difícil la pregunta, más difícil de atajar.</p>
        <div class="pk-levels">${[1, 2, 3].map((l) => `<button type="button" class="pk-level" data-level="${l}"><b>${"⚽".repeat(l)}</b><span>${["Fácil", "Media", "Difícil"][l - 1]}</span><small>Si el arquero adivina: ${Math.round(Math.min(.95, SAVE_WHEN_GUESSED[l] * MATCH[difficulty].keeperMult) * 100)}% de atajada</small></button>`).join("")}</div></div>`;
    }
    if (st.phase === "question") {
      return `<div class="pk-stage"><span class="eyebrow">${st.turn === "you" ? "PARA PATEAR" : "PARA ATAJAR"} · PREGUNTA ${"⚽".repeat(st.q.level)}</span><h3 class="pk-question">${esc(st.q.q)}</h3>
        <div class="pk-timer"><span>⏱ <b id="pk-time">${st.timeLeft}</b>s</span><i><em id="pk-timebar" style="width:${(st.timeLeft / QUESTION_SECONDS) * 100}%"></em></i></div>
        <div class="pk-options">${st.q.opts.map((o) => `<button type="button" class="flag-option-btn pk-opt" data-opt="${esc(o)}">${flag(o) ? flag(o) + " " : ""}${esc(o)}</button>`).join("")}</div></div>`;
    }
    if (st.phase === "aim") {
      return `<div class="pk-stage"><span class="eyebrow">✓ RESPUESTA CORRECTA</span><h3>${st.turn === "you" ? "¿A dónde la ponés?" : "¿Hacia dónde te tirás?"}</h3><p class="subtitle">Tocá una zona del arco.</p></div>`;
    }
    const o = st.outcome;
    const ans = st.lastAnswer && !st.lastAnswer.ok ? `<p class="pk-answer">${st.lastAnswer.timeout ? "Se terminó el tiempo." : "Respondiste «" + esc(st.lastAnswer.given) + "»."} La respuesta correcta era <b>${esc(st.lastAnswer.correct)}</b>.</p>` : "";
    if (st.phase === "result") {
      return `<div class="pk-stage"><div class="guess-result ${o.goal === (o.turn === "you") ? "" : "error"} pk-outcome">${esc(o.text)}</div>${ans}<button type="button" id="pk-next" class="btn btn-primary">${st.turn === "you" ? "Ir al arco →" : "Patear el próximo →"}</button></div>`;
    }
    const won = st.winner === "you";
    return `<div class="pk-stage"><div class="guess-result pk-outcome">${esc(o.text)}</div>${ans}<div class="guess-result ${won ? "win" : "lose"}">${won ? "🏆 ¡Ganaste la tanda" : "Perdiste la tanda"} ${goals(st.you)} a ${goals(st.opp)} contra ${esc(st.rival)}.</div><button type="button" id="pk-new" class="btn btn-accent">Nueva tanda</button></div>`;
  }

  function render() {
    root.innerHTML = `
      <div class="nt-diffs">${Object.keys(MATCH).map((k) => `<button type="button" class="pill-btn ${k === difficulty ? "active" : ""}" data-pk-diff="${k}">${MATCH[k].label}</button>`).join("")}</div>
      <div class="pk-board">
        <div class="pk-team"><span>VOS</span><b>${goals(st.you)}</b><div class="pk-marks">${marks(st.you)}</div></div>
        <div class="pk-vs">${st.you.length > ROUNDS || st.opp.length > ROUNDS ? "MUERTE SÚBITA" : "TANDA"}</div>
        <div class="pk-team"><span>${esc(st.rival)}</span><b>${goals(st.opp)}</b><div class="pk-marks">${marks(st.opp)}</div></div>
      </div>
      ${goalHtml()}
      ${stageHtml()}`;
    root.querySelectorAll("[data-pk-diff]").forEach((b) => b.addEventListener("click", () => { difficulty = b.dataset.pkDiff; newMatch(); }));
    root.querySelectorAll(".pk-level").forEach((b) => b.addEventListener("click", () => startQuestion(Number(b.dataset.level))));
    root.querySelectorAll(".pk-opt").forEach((b) => b.addEventListener("click", () => answer(b.dataset.opt)));
    root.querySelectorAll(".pk-zone").forEach((b) => b.addEventListener("click", () => aim(Number(b.dataset.side))));
    const next = root.querySelector("#pk-next"); if (next) next.addEventListener("click", nextKick);
    const again = root.querySelector("#pk-new"); if (again) again.addEventListener("click", newMatch);
  }

  let initialized = false;
  function init() {
    if (!initialized) { initialized = true; newMatch(); return; }
    if (st && st.phase === "question" && !timer) startTimer();
  }
  document.addEventListener("penaltiesmode:shown", init);
  document.addEventListener("penaltiesmode:hidden", stopTimer);
  if (document.getElementById("app-penalties") && !document.getElementById("app-penalties").hidden) init();
})();
