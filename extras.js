/*
 * Fútbol Total — Extras
 * Audio sintetizado (Web Audio, sin archivos externos), economía (monedas FT y comodines),
 * Ranking FIFA, Pizarra del DT (misiones diarias), Mi Museo / Vitrina y Buzón del Hincha.
 *
 * Los minijuegos no dependen de este módulo: solo emiten eventos "ft:*" en document
 * (win, lose, error, correct, timer) y exponen ganchos opcionales en window.FT_HOOKS
 * para los comodines. Si este archivo no carga, los juegos siguen funcionando igual.
 */
(function () {
  "use strict";

  const KEY = "futbolTotal.extras.v1";
  const FORMSPREE_URL = "TU_URL_DE_FORMSPREE"; // Reemplazar por https://formspree.io/f/xxxxxxx
  const MODE_LABELS = {
    draft: "Draft", guess: "Adivina el Jugador", flags: "Bandera Mystery", memory: "Memoria",
    grid: "Grid Mundialista", connections: "Conexiones", link: "Cadena Mundialista",
    nations: "Once de Naciones", penalties: "Penales", arena: "Arena 4v4",
  };
  const COST_VAR = 50;
  const COST_SWAP = 40;
  const WELCOME_COINS = 100;
  const FIFA_MAX_POINTS = 6000; // puntos necesarios para llegar al #1
  const DIFF_POINTS = { easy: 10, normal: 20, medium: 20, hard: 35 };

  // ---------------------------------------------------------------- Estado

  const defaults = () => ({
    coins: WELCOME_COINS, fifaPoints: 0, muted: false,
    stats: {}, trophies: {}, jokersUsed: 0, coinsEarned: 0,
    daily: { day: "", ids: [], progress: {}, claimed: [] },
  });
  let data;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    data = Object.assign(defaults(), saved || {});
  } catch (e) { data = defaults(); }
  data.stats = data.stats || {};
  data.trophies = data.trophies || {};
  data.daily = Object.assign({ day: "", ids: [], progress: {}, claimed: [] }, data.daily || {});

  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} }
  function statFor(mode) {
    data.stats[mode] = Object.assign({ played: 0, wins: 0, losses: 0, correct: 0, errors: 0 }, data.stats[mode] || {});
    return data.stats[mode];
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------------------------------------------------------- Audio sintetizado

  let actx = null;
  function ctx() {
    if (data.muted) return null;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function noiseBuffer(c, seconds) {
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    return buf;
  }
  function envGain(c, t0, peak, attack, decay) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    return g;
  }

  const SFX = {
    // Toque suave de pelota: golpe grave con caída de tono + "clic" de cuero.
    kick() {
      const c = ctx(); if (!c) return;
      const t = c.currentTime;
      const o = c.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
      const g = envGain(c, t, 0.22, 0.004, 0.14);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.18);
      const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 0.03);
      const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1800;
      const gn = envGain(c, t, 0.05, 0.002, 0.025);
      n.connect(f).connect(gn).connect(c.destination); n.start(t);
    },
    // Pitazo de árbitro: tono agudo con vibrato rápido (la "bolita" del silbato).
    whistle(pattern) {
      const c = ctx(); if (!c) return;
      const blows = pattern || [0.45];
      let t = c.currentTime + 0.02;
      for (const len of blows) {
        const o = c.createOscillator(); o.type = "sine"; o.frequency.value = 2900;
        const lfo = c.createOscillator(); lfo.frequency.value = 32;
        const lfoGain = c.createGain(); lfoGain.gain.value = 140;
        lfo.connect(lfoGain).connect(o.frequency);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
        g.gain.setValueAtTime(0.12, t + len - 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(c.destination);
        o.start(t); lfo.start(t); o.stop(t + len + 0.02); lfo.stop(t + len + 0.02);
        t += len + 0.12;
      }
    },
    // "Pelota en el palo": parciales inarmónicos con caída larga + golpe seco.
    post() {
      const c = ctx(); if (!c) return;
      const t = c.currentTime;
      [523, 1307, 2141, 3020, 4170].forEach((freq, i) => {
        const o = c.createOscillator(); o.type = "sine"; o.frequency.value = freq;
        const g = envGain(c, t, 0.09 / (i + 1), 0.002, 0.9 - i * 0.12);
        o.connect(g).connect(c.destination); o.start(t); o.stop(t + 1);
      });
      const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 0.06);
      const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900;
      const gn = envGain(c, t, 0.18, 0.002, 0.06);
      n.connect(f).connect(gn).connect(c.destination); n.start(t);
    },
    // Ovación + acorde triunfal: arpegio mayor, acorde sostenido y "tribuna" de ruido filtrado.
    cheer() {
      const c = ctx(); if (!c) return;
      const t = c.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = freq;
        const st = t + i * 0.11;
        const g = envGain(c, st, 0.11, 0.015, 0.35);
        o.connect(g).connect(c.destination); o.start(st); o.stop(st + 0.4);
      });
      [261.63, 329.63, 392, 523.25].forEach((freq) => {
        const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = freq;
        const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
        const st = t + 0.45;
        const g = envGain(c, st, 0.035, 0.05, 1.1);
        o.connect(f).connect(g).connect(c.destination); o.start(st); o.stop(st + 1.2);
      });
      const n = c.createBufferSource(); n.buffer = noiseBuffer(c, 2.2);
      const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1100; f.Q.value = 0.6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
      n.connect(f).connect(g).connect(c.destination); n.start(t);
    },
  };
  window.FT_SFX = SFX;

  // Toque de pelota en cada botón (delegado; no interfiere con los handlers de cada juego).
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (btn && !btn.disabled && !btn.classList.contains("ft-mute")) SFX.kick();
  }, true);

  // ---------------------------------------------------------------- Ranking FIFA

  function fifaRank(points) {
    const ratio = Math.min(Math.max(points, 0), FIFA_MAX_POINTS) / FIFA_MAX_POINTS;
    return Math.max(1, Math.ceil(210 - 209 * Math.sqrt(ratio)));
  }

  // ---------------------------------------------------------------- Toasts

  let toastStack = null;
  function toast(msg, kind) {
    if (!toastStack) {
      toastStack = document.createElement("div");
      toastStack.className = "ft-toast-stack";
      toastStack.setAttribute("aria-live", "polite");
      document.body.appendChild(toastStack);
    }
    const el = document.createElement("div");
    el.className = "ft-toast" + (kind ? " " + kind : "");
    el.textContent = msg;
    toastStack.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  // ---------------------------------------------------------------- Economía

  function addCoins(n, reason) {
    if (!n) return;
    data.coins += n;
    data.coinsEarned += n;
    save();
    if (reason) toast(`🪙 +${n} monedas · ${reason}`);
    renderHud();
  }
  function spendCoins(n) {
    if (data.coins < n) return false;
    data.coins -= n; save(); renderHud();
    return true;
  }
  function addFifa(points, reason) {
    if (!points) return;
    const before = fifaRank(data.fifaPoints);
    data.fifaPoints += points;
    save();
    const after = fifaRank(data.fifaPoints);
    if (after < before) toast(`🌍 Ranking FIFA: subiste del #${before} al #${after} (+${points} pts${reason ? " · " + reason : ""})`, "gold");
    renderHud();
  }

  // ---------------------------------------------------------------- Pizarra del DT (misiones)

  const MISSIONS = [
    { id: "draft_win", text: "Ganá 1 torneo de Draft", goal: 1, reward: 60, on: (t, d) => t === "win" && d.mode === "draft" && d.champion },
    { id: "flags_streak5", text: "Acertá 5 banderas seguidas", goal: 5, reward: 40, max: true, on: (t, d) => t === "correct" && d.mode === "flags" ? d.streak : 0 },
    { id: "link_done", text: "Completá una cadena", goal: 1, reward: 40, on: (t, d) => t === "win" && d.mode === "link" },
    { id: "conn_win", text: "Resolvé una ronda de Conexiones", goal: 1, reward: 40, on: (t, d) => t === "win" && d.mode === "connections" },
    { id: "guess_win", text: "Adiviná 1 jugador", goal: 1, reward: 40, on: (t, d) => t === "win" && d.mode === "guess" },
    { id: "memory_win", text: "Completá una partida de Memoria", goal: 1, reward: 30, on: (t, d) => t === "win" && d.mode === "memory" },
    { id: "grid_6", text: "Lográ 6 o más aciertos en una Grid", goal: 1, reward: 50, on: (t, d) => d.mode === "grid" && (t === "win" || t === "lose") && d.correct >= 6 },
    { id: "flags_10", text: "Acertá 10 banderas hoy", goal: 10, reward: 30, on: (t, d) => t === "correct" && d.mode === "flags" },
    { id: "nations_done", text: "Completá un Once de Nacionalidades", goal: 1, reward: 50, on: (t, d) => t === "win" && d.mode === "nations" },
    { id: "penalties_win", text: "Ganá una tanda de penales", goal: 1, reward: 50, on: (t, d) => t === "win" && d.mode === "penalties" },
    { id: "arena_win", text: "Ganá un partido de Arena 4v4", goal: 1, reward: 60, on: (t, d) => t === "win" && d.mode === "arena" },
    { id: "any_3", text: "Ganá 3 desafíos de cualquier modo", goal: 3, reward: 50, on: (t) => t === "win" },
  ];

  function todayKey() {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }
  // Selección determinística por fecha: las 3 misiones del día son las mismas aunque se recargue la página.
  function pickDailyIds(day) {
    let h = 2166136261;
    for (const ch of day) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    const ids = MISSIONS.map((m) => m.id);
    for (let i = ids.length - 1; i > 0; i--) {
      h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
      const j = h % (i + 1);
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids.slice(0, 3);
  }
  function syncDaily() {
    const day = todayKey();
    if (data.daily.day !== day) {
      data.daily = { day, ids: pickDailyIds(day), progress: {}, claimed: [] };
      save();
    }
  }
  function trackMissions(type, detail) {
    syncDaily();
    let changed = false;
    for (const id of data.daily.ids) {
      const m = MISSIONS.find((x) => x.id === id);
      if (!m || data.daily.claimed.includes(id)) continue;
      const r = m.on(type, detail);
      if (!r) continue;
      const cur = data.daily.progress[id] || 0;
      const next = m.max ? Math.max(cur, Number(r) || 0) : cur + 1;
      if (next === cur) continue;
      data.daily.progress[id] = Math.min(next, m.goal);
      changed = true;
      if (data.daily.progress[id] >= m.goal) {
        data.daily.claimed.push(id);
        save();
        toast(`📋 Pizarra del DT: «${m.text}» completada`, "gold");
        addCoins(m.reward, "misión diaria");
      }
    }
    if (changed) { save(); renderPizarra(); }
  }

  function pizarraHtml() {
    syncDaily();
    return data.daily.ids.map((id) => {
      const m = MISSIONS.find((x) => x.id === id);
      if (!m) return "";
      const done = data.daily.claimed.includes(id);
      const prog = Math.min(data.daily.progress[id] || 0, m.goal);
      return `<li class="ft-mission${done ? " done" : ""}"><span class="ft-mission-check">${done ? "✓" : "○"}</span><span class="ft-mission-text">${esc(m.text)}<small>${prog}/${m.goal}</small></span><b>🪙 ${m.reward}</b></li>`;
    }).join("");
  }
  function renderPizarra() {
    let el = document.getElementById("ft-pizarra");
    const header = document.querySelector(".topbar");
    if (!el && header) {
      el = document.createElement("section");
      el.id = "ft-pizarra";
      el.className = "ft-pizarra";
      el.setAttribute("aria-label", "Pizarra del DT: misiones diarias");
      // Debajo de la barra de retos existente (progress.js la reinserta siempre pegada al header).
      const anchor = document.querySelector(".daily-missions") || header;
      anchor.parentNode.insertBefore(el, anchor.nextSibling);
    }
    if (el) el.innerHTML = `<div class="ft-pizarra-title">📋 PIZARRA DEL DT <small>se renueva cada día</small></div><ul>${pizarraHtml()}</ul>`;
    const museumBoard = document.getElementById("museum-pizarra");
    if (museumBoard) museumBoard.innerHTML = pizarraHtml();
  }

  // ---------------------------------------------------------------- Trofeos

  const TROPHIES = [
    { id: "rimet", name: "Copa Jules Rimet", how: "Ganá el Draft en dificultad Difícil", svg: svgRimet() },
    { id: "balon", name: "Balón de Oro", how: "Racha de 15 aciertos en Bandera Mystery", svg: svgBalon() },
    { id: "botin", name: "Botín de Oro", how: "Completá una Grid sin errores (9/9)", svg: svgBotin() },
    { id: "guante", name: "Guante de Oro", how: "Completá la Memoria sin fallar ningún par", svg: svgGuante() },
  ];
  function unlock(id) {
    if (data.trophies[id]) return;
    data.trophies[id] = todayKey();
    save();
    const t = TROPHIES.find((x) => x.id === id);
    toast(`🏆 ¡Trofeo desbloqueado: ${t ? t.name : id}! Miralo en Mi Museo.`, "gold");
    addCoins(100, "trofeo");
    renderMuseum();
  }

  // SVG propios (dibujos simples), con degradé dorado. Bloqueados se muestran como silueta gris vía CSS.
  function gold(id) {
    return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".45" stop-color="#f2c94c"/><stop offset="1" stop-color="#a8741a"/></linearGradient></defs>`;
  }
  function svgRimet() {
    return `<svg viewBox="0 0 64 64" aria-hidden="true">${gold("gR")}<rect x="20" y="52" width="24" height="7" rx="1.5" fill="#3b2a12"/><rect x="23" y="47" width="18" height="6" rx="1" fill="url(#gR)"/><path d="M28 47 L30 34 L34 34 L36 47 Z" fill="url(#gR)"/><path d="M32 35 C22 31 14 22 15 12 C21 18 26 22 31 24 Z" fill="url(#gR)"/><path d="M32 35 C42 31 50 22 49 12 C43 18 38 22 33 24 Z" fill="url(#gR)"/><path d="M24 8 H40 L37 20 C35 24 29 24 27 20 Z" fill="url(#gR)" stroke="#8a5f14" stroke-width="1"/><circle cx="32" cy="27" r="3" fill="url(#gR)"/></svg>`;
  }
  function svgBalon() {
    return `<svg viewBox="0 0 64 64" aria-hidden="true">${gold("gB")}<circle cx="32" cy="32" r="24" fill="url(#gB)" stroke="#8a5f14" stroke-width="1.5"/><path d="M32 22 L41 28.5 L37.5 39 H26.5 L23 28.5 Z" fill="#7a5212"/><path d="M32 22 V9 M41 28.5 L53 24 M37.5 39 L45 50 M26.5 39 L19 50 M23 28.5 L11 24" stroke="#7a5212" stroke-width="2" fill="none"/><path d="M27 9.5 L32 9 L37 9.5 M50 18 L53 24 L54 30 M47 47 L45 50 L40 54 M24 54 L19 50 L16.5 46 M10 30 L11 24 L14 18" stroke="#7a5212" stroke-width="2" fill="none"/></svg>`;
  }
  function svgBotin() {
    return `<svg viewBox="0 0 64 64" aria-hidden="true">${gold("gK")}<path d="M14 12 H30 L31 30 C38 32 48 34 54 38 C58 41 58 47 54 48 H12 C9 48 8 45 9 42 Z" fill="url(#gK)" stroke="#8a5f14" stroke-width="1.5"/><path d="M18 20 L28 22 M18 26 L29 28 M31 33 L35 30 M36 35 L40 32" stroke="#7a5212" stroke-width="2" stroke-linecap="round"/><path d="M14 48 v5 M24 48 v5 M36 48 v5 M48 48 v5" stroke="#5a3c0c" stroke-width="3" stroke-linecap="round"/></svg>`;
  }
  function svgGuante() {
    return `<svg viewBox="0 0 64 64" aria-hidden="true">${gold("gG")}<path d="M20 58 V44 C14 40 10 34 11 28 C12 25 15 25 17 28 L20 33 V14 C20 10 25 10 25 14 V28 V9 C25 5 31 5 31 9 V28 V10 C31 6 37 6 37 10 V29 V14 C37 10 43 10 43 14 V36 C43 42 41 46 38 48 V58 Z" fill="url(#gG)" stroke="#8a5f14" stroke-width="1.5" stroke-linejoin="round"/><rect x="18" y="50" width="22" height="8" rx="2" fill="#7a5212"/></svg>`;
  }

  // ---------------------------------------------------------------- Procesamiento de eventos

  function diffOf(d) { return d.difficulty && DIFF_POINTS[d.difficulty] ? d.difficulty : "normal"; }

  function onGameEvent(type, detail) {
    const mode = detail.mode;
    const st = statFor(mode);
    if (type === "win" || type === "lose") {
      st.played++;
      if (type === "win") st.wins++; else st.losses++;
    }
    if (type === "correct") st.correct++;
    if (type === "error") st.errors++;

    // --- Sonidos
    if (type === "error") SFX.post();
    if (type === "win") SFX.cheer();
    if (type === "timer") {
      if (detail.phase === "start") SFX.whistle([0.5]);
      else { SFX.whistle([0.18, 0.18, 0.7]); if (detail.record) setTimeout(SFX.cheer, 1400); }
    }

    // --- Monedas, Ranking FIFA y estadísticas por modo
    if (type === "correct") {
      if (mode === "flags") {
        addCoins(2);
        st.bestStreak = Math.max(st.bestStreak || 0, detail.streak || 0);
        if (detail.streak && detail.streak % 5 === 0) {
          addCoins(10, `racha de ${detail.streak} banderas`);
          addFifa(10, "racha");
        }
        if ((detail.streak || 0) >= 15) unlock("balon");
      } else {
        addCoins(2);
      }
    }
    if (type === "win") {
      const diff = diffOf(detail);
      let coins = 15, pts = DIFF_POINTS[diff];
      if (mode === "draft") {
        coins = { easy: 40, normal: 60, hard: 90 }[diff] || 60;
        pts = DIFF_POINTS[diff] * 4;
        if (diff === "hard") unlock("rimet");
      }
      if (mode === "grid") {
        st.best = Math.max(st.best || 0, detail.correct || 0);
        if (detail.perfect) { coins += 15; unlock("botin"); }
      }
      if (mode === "memory") {
        st.bestMoves = st.bestMoves ? Math.min(st.bestMoves, detail.moves) : detail.moves;
        if (detail.perfect) unlock("guante");
      }
      if (mode === "connections" && detail.mistakesUsed === 0) coins += 10;
      if (mode === "link" && detail.steps === detail.optimal) coins += 10;
      if (mode === "nations") st.bestOvr = Math.max(st.bestOvr || 0, detail.ovr || 0);
      if (mode === "guess") st.bestAttempts = st.bestAttempts ? Math.min(st.bestAttempts, detail.attempts) : detail.attempts;
      save();
      addCoins(coins, `victoria en ${MODE_LABELS[mode] || mode}`);
      addFifa(pts, MODE_LABELS[mode]);
    }
    if (type === "lose" && mode === "grid") st.best = Math.max(st.best || 0, detail.correct || 0);
    if (type === "timer" && detail.phase === "end") {
      st.played++;
      st.bestTimed = Math.max(st.bestTimed || 0, detail.correct || 0);
      if (detail.correct) { addCoins(detail.correct, `${detail.correct} aciertos contrarreloj`); addFifa(detail.correct * 2, "contrarreloj"); }
    }
    save();
    trackMissions(type, detail);
    refreshJokers();
    renderMuseum();
  }
  ["win", "lose", "error", "correct", "timer"].forEach((t) => {
    document.addEventListener("ft:" + t, (e) => onGameEvent(t, e.detail || {}));
  });

  // ---------------------------------------------------------------- Comodines

  const JOKERS = [
    { mode: "connections", kind: "var", anchor: ".connections-controls", where: "afterend" },
    { mode: "link", kind: "var", anchor: "#link-screen .hint-box", where: "beforeend" },
    { mode: "guess", kind: "swap", anchor: "#guess-screen .hint-box", where: "afterbegin" },
    { mode: "draft", kind: "swap", anchor: "#btn-spin", where: "afterend" },
  ];
  const jokerButtons = [];
  function mountJokers() {
    for (const j of JOKERS) {
      const anchor = document.querySelector(j.anchor);
      if (!anchor) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn ft-joker ft-joker-" + j.kind;
      const isVar = j.kind === "var";
      const cost = isVar ? COST_VAR : COST_SWAP;
      const help = isVar ? "Anula un error" : j.mode === "draft" ? "Opciones de mejor nivel" : "Revela una letra extra";
      btn.innerHTML = `${isVar ? "📺 Pedir el VAR" : "🔄 Cambio táctico"} <span class="ft-joker-cost">🪙 ${cost}</span><small>${help}</small>`;
      btn.title = `${help} (${cost} monedas)`;
      btn.addEventListener("click", () => useJoker(j, cost));
      if (j.where === "afterend" || j.where === "afterbegin" || j.where === "beforeend") {
        const wrap = j.where === "afterend" ? document.createElement("div") : null;
        if (wrap) { wrap.className = "ft-jokers"; wrap.appendChild(btn); anchor.insertAdjacentElement("afterend", wrap); }
        else anchor.insertAdjacentElement(j.where, btn);
      }
      jokerButtons.push({ j, btn });
    }
    refreshJokers();
  }
  function hookFor(j) {
    const h = window.FT_HOOKS && window.FT_HOOKS[j.mode];
    if (!h) return null;
    return j.kind === "var" ? { can: h.canVar, use: h.useVar } : { can: h.canSwap, use: h.useSwap };
  }
  function refreshJokers() {
    for (const { j, btn } of jokerButtons) {
      const h = hookFor(j);
      const available = !!(h && h.can && h.can());
      btn.disabled = !available;
      btn.classList.toggle("ft-poor", available && data.coins < (j.kind === "var" ? COST_VAR : COST_SWAP));
    }
  }
  function useJoker(j, cost) {
    const h = hookFor(j);
    if (!h || !h.can()) { toast("Ahora no se puede usar este comodín."); return; }
    if (!spendCoins(cost)) { toast(`Te faltan ${cost - data.coins} monedas para este comodín.`); return; }
    h.use();
    data.jokersUsed++;
    save();
    toast(j.kind === "var" ? `📺 VAR usado (−${cost} 🪙)` : `🔄 Cambio táctico (−${cost} 🪙)`);
    refreshJokers();
  }
  // Re-evaluar disponibilidad tras cualquier interacción (los juegos cambian estado al hacer clic/enviar).
  document.addEventListener("click", () => setTimeout(refreshJokers, 0));
  document.addEventListener("submit", () => setTimeout(refreshJokers, 0));
  ["guessmode:shown", "connectionsmode:shown", "linkmode:shown"].forEach((ev) => document.addEventListener(ev, () => setTimeout(refreshJokers, 0)));

  // ---------------------------------------------------------------- HUD superior

  function renderHud() {
    const hud = document.getElementById("ft-hud");
    if (!hud) return;
    const rank = fifaRank(data.fifaPoints);
    hud.innerHTML =
      `<span class="ft-hud-item" title="Monedas FT">🪙 <strong>${data.coins}</strong></span>` +
      `<button type="button" class="ft-hud-item ft-hud-rank" id="ft-rank-open" title="Ranking FIFA · ${data.fifaPoints} puntos">🌍 FIFA <strong>#${rank}</strong></button>` +
      `<button type="button" class="ft-hud-item ft-mute" id="ft-mute" aria-pressed="${data.muted}" title="${data.muted ? "Activar sonido" : "Silenciar"}">${data.muted ? "🔇" : "🔊"}</button>`;
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("#ft-mute")) {
      data.muted = !data.muted; save(); renderHud();
      if (!data.muted) SFX.kick();
    }
    if (e.target.closest("#ft-rank-open")) {
      const b = document.getElementById("mode-museum");
      if (b) b.click();
    }
  });

  // ---------------------------------------------------------------- Mi Museo / Vitrina

  const LEGENDS = [
    { name: "Lionel Scaloni", pts: 5400, note: "Campeón del Mundo 2022" },
    { name: "Sir Alex Ferguson", pts: 5000, note: "26 años en el Manchester United" },
    { name: "Pep Guardiola", pts: 4600, note: "El tiki-taka hecho sistema" },
    { name: "Carlo Ancelotti", pts: 4200, note: "Rey de la Champions" },
    { name: "Carlos Bilardo", pts: 3200, note: "Campeón del Mundo 1986" },
  ];

  function modeStatsRows() {
    return Object.keys(MODE_LABELS).map((m) => {
      const s = statFor(m);
      const extra = [];
      if (m === "flags") { extra.push(`Mejor racha: ${s.bestStreak || 0}`); extra.push(`Récord contrarreloj: ${s.bestTimed || 0}`); }
      if (m === "grid") extra.push(`Mejor grilla: ${s.best || 0}/9`);
      if (m === "memory") extra.push(`Mejor: ${s.bestMoves ? s.bestMoves + " mov." : "—"}`);
      if (m === "guess") extra.push(`Menos intentos: ${s.bestAttempts || "—"}`);
      if (m === "connections" || m === "link") extra.push(`Errores totales: ${s.errors || 0}`);
      if (m === "nations") extra.push(`Mejor once: ${s.bestOvr ? s.bestOvr + " OVR" : "—"}`);
      if (m === "penalties") extra.push(`Respuestas correctas: ${s.correct || 0}`);
      if (m === "arena") extra.push(`Goles a favor: ${s.correct || 0} · en contra: ${s.errors || 0}`);
      const pct = s.played ? Math.round((s.wins / s.played) * 100) : 0;
      return `<tr><th scope="row">${esc(MODE_LABELS[m])}</th><td>${s.played}</td><td>${s.wins}</td><td>${s.played ? pct + "%" : "—"}</td><td>${s.correct || 0}</td><td class="ft-extra">${extra.map(esc).join(" · ") || "—"}</td></tr>`;
    }).join("");
  }

  function renderMuseum() {
    const root = document.getElementById("museum-content");
    const app = document.getElementById("app-museum");
    if (!root || !app || app.hidden) return;
    syncDaily();
    const rank = fifaRank(data.fifaPoints);
    const toNext = (() => {
      if (rank === 1) return "¡Sos el #1 del mundo!";
      for (let p = data.fifaPoints + 1; p <= FIFA_MAX_POINTS; p++) if (fifaRank(p) < rank) return `Te faltan ${p - data.fifaPoints} pts para llegar al #${fifaRank(p)}`;
      return "";
    })();
    const board = LEGENDS.map((l) => ({ ...l, me: false }))
      .concat([{ name: "Vos", pts: data.fifaPoints, note: `Ranking FIFA #${rank}`, me: true }])
      .sort((a, b) => b.pts - a.pts);
    const unlocked = TROPHIES.filter((t) => data.trophies[t.id]).length;

    root.innerHTML = `
      <div class="ft-museum-top">
        <div class="ft-kpi"><span>Ranking FIFA</span><b>#${rank}</b><small>${data.fifaPoints} pts · ${esc(toNext)}</small><i><em style="width:${Math.round(((210 - rank) / 209) * 100)}%"></em></i></div>
        <div class="ft-kpi"><span>Monedas FT</span><b>🪙 ${data.coins}</b><small>${data.coinsEarned} ganadas · ${data.jokersUsed} comodines usados</small></div>
        <div class="ft-kpi"><span>Trofeos</span><b>${unlocked}/${TROPHIES.length}</b><small>Desbloqueá los cuatro</small></div>
      </div>

      <h3 class="ft-sec">🏆 Vitrina de trofeos</h3>
      <div class="ft-trophies">${TROPHIES.map((t) => {
        const got = data.trophies[t.id];
        return `<figure class="ft-trophy${got ? "" : " locked"}">${t.svg}<figcaption><b>${esc(t.name)}</b><small>${got ? "Ganado el " + esc(got) : esc(t.how)}</small></figcaption></figure>`;
      }).join("")}</div>

      <h3 class="ft-sec">📋 Pizarra del DT · hoy</h3>
      <ul id="museum-pizarra" class="ft-museum-pizarra">${pizarraHtml()}</ul>

      <h3 class="ft-sec">📊 Estadísticas históricas</h3>
      <div class="ft-table-wrap"><table class="ft-table">
        <thead><tr><th scope="col">Modo</th><th scope="col">Jugadas</th><th scope="col">Ganadas</th><th scope="col">% Vict.</th><th scope="col">Aciertos</th><th scope="col">Récords</th></tr></thead>
        <tbody>${modeStatsRows()}</tbody>
      </table></div>
      <p class="ft-note">Las estadísticas se cuentan desde que se activó el Museo en este navegador (no incluyen partidas anteriores).</p>

      <h3 class="ft-sec">🎩 Tabla contra DTs históricos</h3>
      <div class="ft-table-wrap"><table class="ft-table ft-legends">
        <thead><tr><th scope="col">#</th><th scope="col">Entrenador</th><th scope="col">Puntos</th></tr></thead>
        <tbody>${board.map((r, i) => `<tr class="${r.me ? "me" : ""}"><td>${i + 1}</td><td><b>${esc(r.name)}</b><small>${esc(r.note)}</small></td><td>${r.pts}</td></tr>`).join("")}</tbody>
      </table></div>
      <p class="ft-note">Tu puntaje es el total de Puntos FIFA acumulados. Los puntajes de los DTs son fijos y simbólicos.</p>`;
  }
  document.addEventListener("museum:shown", renderMuseum);

  // ---------------------------------------------------------------- Buzón del Hincha (Contacto)

  function openContact() {
    if (document.querySelector(".ft-modal-backdrop")) return;
    const back = document.createElement("div");
    back.className = "ft-modal-backdrop";
    back.innerHTML = `
      <div class="ft-modal" role="dialog" aria-modal="true" aria-labelledby="ft-contact-title">
        <div class="ft-modal-head"><h2 id="ft-contact-title">📬 Buzón del Hincha</h2><button type="button" class="ft-modal-close" aria-label="Cerrar">✕</button></div>
        <form id="ft-contact-form" class="ft-contact-form" action="${esc(FORMSPREE_URL)}" method="POST">
          <label>Nombre<input name="nombre" type="text" maxlength="80" required autocomplete="name"></label>
          <label>Motivo
            <select name="motivo" required>
              <option value="Sugerir jugador">Sugerir jugador</option>
              <option value="Reportar error">Reportar error</option>
              <option value="Idea">Idea</option>
            </select>
          </label>
          <label>Mensaje<textarea name="mensaje" rows="5" maxlength="2000" required></textarea></label>
          <input type="text" name="_gotcha" tabindex="-1" autocomplete="off" class="ft-honeypot" aria-hidden="true">
          <button type="submit" class="btn btn-primary">Enviar</button>
          <p class="ft-contact-status" aria-live="polite"></p>
        </form>
      </div>`;
    document.body.appendChild(back);
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    back.querySelector(".ft-modal-close").addEventListener("click", close);
    const form = back.querySelector("form");
    const status = back.querySelector(".ft-contact-status");
    form.querySelector("input[name=nombre]").focus();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!/^https:\/\/formspree\.io\//.test(form.action)) {
        status.textContent = "El formulario todavía no está conectado a Formspree (falta configurar la URL).";
        status.className = "ft-contact-status err";
        return;
      }
      status.textContent = "Enviando…"; status.className = "ft-contact-status";
      try {
        const res = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(String(res.status));
        status.textContent = "¡Gracias! Tu mensaje llegó al vestuario.";
        status.className = "ft-contact-status ok";
        form.reset();
      } catch (err) {
        status.textContent = "No se pudo enviar. Probá de nuevo en un rato.";
        status.className = "ft-contact-status err";
      }
    });
  }
  document.addEventListener("click", (e) => { if (e.target.closest("#btn-contact")) openContact(); });

  // ---------------------------------------------------------------- Inicio

  syncDaily();
  save();
  renderHud();
  renderPizarra();
  mountJokers();
  // progress.js recrea su barra de retos; mantenemos la pizarra debajo de ella.
  new MutationObserver(() => {
    const pz = document.getElementById("ft-pizarra");
    const dm = document.querySelector(".daily-missions");
    if (pz && dm && dm.nextSibling !== pz) dm.parentNode.insertBefore(pz, dm.nextSibling);
  }).observe(document.body, { childList: true });
})();
