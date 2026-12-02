/*
 * Once de Nacionalidades
 * Reglas propias de Fútbol Total:
 * - Formación fija 4-3-3 (1 ARQ, 4 DEF, 3 MED, 3 DEL).
 * - En cada turno aparece un país al azar que todavía no usaste.
 *   Elegís un jugador de ese país (de cualquier Mundial de la base) y ocupa
 *   su puesto real de forma definitiva. No se repiten nacionalidades.
 * - Fácil: lista visible y 3 cambios de país. Normal: buscador con sugerencias y 1 cambio.
 *   Difícil: escribís el nombre sin ayuda, 0 cambios y 3 vidas.
 * - Al completar los 11 se calcula el OVR medio del equipo.
 */
(function () {
  "use strict";
  const ftEmit = (type, detail) => document.dispatchEvent(new CustomEvent("ft:" + type, { detail: Object.assign({ mode: "nations" }, detail || {}) }));
  const root = document.getElementById("nations-content");
  if (!root) return;

  const BEST_KEY = "futbolTotal.nations.best";
  const FORMATION = [
    { pos: "FW", n: 3, label: "Delanteros" },
    { pos: "MF", n: 3, label: "Mediocampistas" },
    { pos: "DF", n: 4, label: "Defensores" },
    { pos: "GK", n: 1, label: "Arquero" },
  ];
  const POS_ES = { GK: "ARQ", DF: "DEF", MF: "MED", FW: "DEL" };
  const DIFFS = {
    easy: { label: "Fácil", rerolls: 3, lives: Infinity, desc: "Lista de jugadores visible · 3 cambios de país" },
    normal: { label: "Normal", rerolls: 1, lives: Infinity, desc: "Buscador con sugerencias · 1 cambio de país" },
    hard: { label: "Difícil", rerolls: 0, lives: 3, desc: "Escribís el nombre sin ayuda · 3 vidas · sin cambios" },
  };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const flag = (t) => (window.TEAM_FLAG && window.TEAM_FLAG[t]) || "🏳️";
  const shuffle = (a) => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };

  // país -> [{ name, pos, ovr, years[] }] (un registro por jugador: mejor OVR, puesto del Mundial más reciente)
  let byCountry = null;
  function buildData() {
    byCountry = {};
    const W = window.WORLD_CUPS || {};
    for (const year of Object.keys(W).sort()) {
      const ed = W[year];
      for (const team of Object.keys(ed.players || {})) {
        const posMap = (ed.positions && ed.positions[team]) || {};
        const map = (byCountry[team] = byCountry[team] || {});
        for (const name of ed.players[team]) {
          const pos = posMap[name];
          if (!pos) continue;
          const ovr = window.playerRating ? window.playerRating(year, team, name) : 60;
          const prev = map[name];
          if (!prev) map[name] = { name, pos, ovr, years: [year], icon: !!(window.isIconPlayer && window.isIconPlayer(team, name)) };
          else { prev.years.push(year); prev.pos = pos; prev.ovr = Math.max(prev.ovr, ovr); }
        }
      }
    }
    for (const t of Object.keys(byCountry)) byCountry[t] = Object.values(byCountry[t]).sort((a, b) => b.ovr - a.ovr || a.name.localeCompare(b.name));
  }

  let st = null;
  let difficulty = "normal";

  function openCount(pos) { return st.slots.filter((s) => s.pos === pos && !s.player).length; }
  function openPositions() { return new Set(st.slots.filter((s) => !s.player).map((s) => s.pos)); }
  function eligibleCountries() {
    const open = openPositions();
    return Object.keys(byCountry).filter((c) => !st.used.has(c) && byCountry[c].some((p) => open.has(p.pos)));
  }
  function drawCountry() {
    const list = eligibleCountries();
    st.country = list.length ? list[Math.floor(Math.random() * list.length)] : null;
    st.message = "";
  }

  function newGame() {
    if (!byCountry) buildData();
    const d = DIFFS[difficulty];
    st = {
      slots: FORMATION.flatMap((f) => Array.from({ length: f.n }, () => ({ pos: f.pos, player: null, country: null }))),
      used: new Set(),
      country: null,
      rerolls: d.rerolls,
      lives: d.lives,
      over: false,
      won: false,
      message: "",
      msgClass: "",
      filter: "",
    };
    drawCountry();
    render();
  }

  function place(player) {
    if (st.over || !st.country) return;
    const slot = st.slots.find((s) => s.pos === player.pos && !s.player);
    if (!slot) {
      st.message = `Ya completaste los puestos de ${POS_ES[player.pos]}. Elegí un jugador de otro puesto.`;
      st.msgClass = "error";
      return render();
    }
    slot.player = player;
    slot.country = st.country;
    st.used.add(st.country);
    ftEmit("correct");
    if (st.slots.every((s) => s.player)) return finish(true);
    drawCountry();
    if (!st.country) return finish(true);
    render();
  }

  function finish(completed) {
    st.over = true;
    st.won = completed && st.slots.every((s) => s.player);
    st.country = null;
    const filled = st.slots.filter((s) => s.player);
    const avg = filled.length ? Math.round(filled.reduce((n, s) => n + s.player.ovr, 0) / filled.length) : 0;
    st.avg = avg;
    if (st.won) {
      let best = {};
      try { best = JSON.parse(localStorage.getItem(BEST_KEY) || "{}"); } catch (e) {}
      st.record = !best[difficulty] || avg > best[difficulty];
      if (st.record) { best[difficulty] = avg; try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) {} }
      ftEmit("win", { difficulty, ovr: avg });
    } else {
      ftEmit("lose", { difficulty });
    }
    render();
  }

  function submitName(raw) {
    if (st.over || !st.country) return;
    const q = norm(raw);
    if (!q) return;
    const list = byCountry[st.country];
    let match = list.find((p) => norm(p.name) === q);
    if (!match) {
      const bySurname = list.filter((p) => { const parts = norm(p.name).split(" "); return parts[parts.length - 1] === q; });
      if (bySurname.length === 1) match = bySurname[0];
    }
    if (!match) {
      if (difficulty === "hard") {
        st.lives--;
        ftEmit("error");
        if (st.lives <= 0) { st.message = `Sin vidas. «${raw}» no figura entre los mundialistas de ${st.country}.`; st.msgClass = "lose"; return finish(false); }
        st.message = `«${raw}» no figura entre los mundialistas de ${st.country}. Te quedan ${st.lives} vida(s).`;
      } else {
        st.message = `«${raw}» no figura entre los mundialistas de ${st.country}.`;
      }
      st.msgClass = "error";
      return render();
    }
    place(match);
  }

  function bestText() {
    try { const b = JSON.parse(localStorage.getItem(BEST_KEY) || "{}"); return b[difficulty] ? `${b[difficulty]} OVR` : "—"; } catch (e) { return "—"; }
  }

  function pitchHtml() {
    return `<div class="nt-pitch">${FORMATION.map((f) => `<div class="nt-line">${st.slots.filter((s) => s.pos === f.pos).map((s) => s.player
      ? `<div class="nt-slot filled${s.player.icon ? " is-icon" : ""}"><span class="nt-slot-flag">${flag(s.country)}</span><b>${esc(s.player.name)}</b><small>${s.player.icon ? "ÍCONO · " : ""}${POS_ES[s.pos]} · ${s.player.ovr}</small></div>`
      : `<div class="nt-slot"><span class="nt-slot-pos">${POS_ES[s.pos]}</span></div>`).join("")}</div>`).join("")}</div>`;
  }

  function pickerHtml() {
    if (st.over || !st.country) return "";
    const open = openPositions();
    const list = byCountry[st.country];
    const needs = FORMATION.slice().reverse().map((f) => `<span class="nt-need ${openCount(f.pos) ? "" : "done"}">${POS_ES[f.pos]} ${f.n - openCount(f.pos)}/${f.n}</span>`).join("");
    let body = "";
    if (difficulty === "easy") {
      const f = norm(st.filter);
      const rows = list.filter((p) => open.has(p.pos) && (!f || norm(p.name).includes(f))).slice(0, 60);
      body = `<input id="nt-filter" class="manual-filter" type="text" placeholder="Filtrar jugadores de ${esc(st.country)}..." value="${esc(st.filter)}" autocomplete="off">
        <div class="nt-list">${rows.map((p) => `<button type="button" class="nt-row" data-name="${esc(p.name)}"><span class="nt-pos">${POS_ES[p.pos]}</span><b>${esc(p.name)}${p.icon ? ' <span class="icon-tag">ÍCONO</span>' : ""}</b><small>${p.years.join(", ")}</small><strong>${p.ovr}</strong></button>`).join("") || '<p class="subtitle">Sin coincidencias.</p>'}</div>`;
    } else {
      body = `<form id="nt-form" class="guess-form" autocomplete="off"><div class="guess-input-wrap"><input id="nt-input" type="text" placeholder="${difficulty === "hard" ? "Escribí nombre y apellido (o apellido)" : "Escribí un jugador de " + esc(st.country) + "..."}" autocomplete="off" required>${difficulty === "normal" ? '<ul id="nt-suggestions" class="guess-suggestions" hidden></ul>' : ""}</div><button type="submit" class="btn btn-primary">Fichar</button></form>`;
    }
    return `<div class="nt-country"><span class="nt-country-flag">${flag(st.country)}</span><div><span class="eyebrow">PAÍS DEL TURNO ${st.slots.filter((s) => s.player).length + 1}/11</span><h3>${esc(st.country)}</h3><small>Elegí un mundialista de ${esc(st.country)} para un puesto libre.</small></div></div>
      <div class="nt-needs">${needs}</div>${body}
      <div class="nt-actions">${st.rerolls > 0 ? `<button type="button" id="nt-reroll" class="btn btn-hint">🎲 Cambiar país (${st.rerolls})</button>` : ""}${Number.isFinite(st.lives) ? `<span class="nt-lives">${"❤️".repeat(st.lives)}${"🖤".repeat(3 - st.lives)}</span>` : ""}</div>`;
  }

  function resultHtml() {
    if (!st.over) return st.message ? `<div class="guess-result ${st.msgClass}">${esc(st.message)}</div>` : "";
    if (st.won) {
      const label = st.avg >= 80 ? "Selección de ensueño" : st.avg >= 74 ? "Equipo candidato" : st.avg >= 70 ? "Equipo competitivo" : "Equipo en formación";
      return `<div class="guess-result win">🏆 ¡Once completo con 11 nacionalidades distintas! OVR medio <strong>${st.avg}</strong> · ${label}${st.record ? " · ¡Nuevo récord!" : ""}</div>`;
    }
    return `<div class="guess-result lose">${esc(st.message || "Partida terminada.")} Llegaste a ${st.slots.filter((s) => s.player).length}/11 jugadores.</div>`;
  }

  function render() {
    root.innerHTML = `
      <div class="nt-diffs">${Object.keys(DIFFS).map((k) => `<button type="button" class="pill-btn ${k === difficulty ? "active" : ""}" data-nt-diff="${k}">${DIFFS[k].label}</button>`).join("")}</div>
      <p class="nt-diff-desc">${DIFFS[difficulty].desc} · Récord: <strong>${bestText()}</strong></p>
      <div class="nt-layout"><div class="nt-main">${pickerHtml()}${resultHtml()}${st.over ? '<button type="button" id="nt-new" class="btn btn-accent">Armar otro once</button>' : ""}</div>${pitchHtml()}</div>`;
    bind();
  }

  function bind() {
    root.querySelectorAll("[data-nt-diff]").forEach((b) => b.addEventListener("click", () => { difficulty = b.dataset.ntDiff; newGame(); }));
    const newBtn = root.querySelector("#nt-new");
    if (newBtn) newBtn.addEventListener("click", newGame);
    const reroll = root.querySelector("#nt-reroll");
    if (reroll) reroll.addEventListener("click", () => { if (st.rerolls <= 0) return; st.rerolls--; st.used.add(st.country); drawCountry(); render(); });
    root.querySelectorAll(".nt-row").forEach((b) => b.addEventListener("click", () => {
      const p = byCountry[st.country].find((x) => x.name === b.dataset.name);
      if (p) place(p);
    }));
    const filter = root.querySelector("#nt-filter");
    if (filter) filter.addEventListener("input", () => {
      st.filter = filter.value;
      const pos = filter.selectionStart;
      render();
      const f2 = root.querySelector("#nt-filter");
      if (f2) { f2.focus(); f2.setSelectionRange(pos, pos); }
    });
    const form = root.querySelector("#nt-form");
    if (form) {
      const input = form.querySelector("#nt-input");
      const sug = form.querySelector("#nt-suggestions");
      form.addEventListener("submit", (e) => { e.preventDefault(); submitName(input.value); });
      if (sug) {
        input.addEventListener("input", () => {
          const q = norm(input.value);
          if (q.length < 2) { sug.hidden = true; sug.innerHTML = ""; return; }
          const open = openPositions();
          const m = byCountry[st.country].filter((p) => norm(p.name).includes(q)).slice(0, 8);
          sug.innerHTML = m.map((p) => `<li class="suggestion-item${open.has(p.pos) ? "" : " nt-full"}" data-name="${esc(p.name)}"><span class="suggestion-name">${esc(p.name)}</span><span class="suggestion-team">${POS_ES[p.pos]}${open.has(p.pos) ? "" : " · completo"}</span></li>`).join("");
          sug.hidden = !m.length;
        });
        sug.addEventListener("click", (e) => { const li = e.target.closest(".suggestion-item"); if (li) submitName(li.dataset.name); });
      }
      input.focus();
    }
  }

  let initialized = false;
  function init() { if (initialized) return; initialized = true; newGame(); }
  document.addEventListener("nationsmode:shown", init);
  if (document.getElementById("app-nations") && !document.getElementById("app-nations").hidden) init();
})();
