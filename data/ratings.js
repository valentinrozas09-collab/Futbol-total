// Valoraciones OVR (única fuente para el Draft y el resto de los juegos).
//
// 1) RENDIMIENTO en cada Mundial (data/wc_stats.js): minutos jugados sobre el total
//    posible, goles (valen más para defensores y mediocampistas), figura del partido,
//    victorias y empates mientras jugaba, vallas invictas (arqueros y defensores),
//    tarjetas, instancia de la selección (campeón / subcampeón) y premios oficiales.
//    Fuente: formaciones y resultados publicados en Wikipedia (CC BY-SA 4.0).
//    Los convocados que no jugaron ningún minuto quedan con la valoración mínima (60).
// 2) TRAYECTORIA mundialista: +1 por cada Mundial adicional (máximo +4), +1 por cada
//    título y +1 por cada Balón/Bota de Oro en otras ediciones.
// 3) Techo suave: por encima de 85 los puntos cuentan a la mitad (máximo 99).
// Si una edición no tiene estadísticas cargadas, se usa la fórmula anterior (premios).

const WORLD_CUP_TOP_SCORERS = {
  1982: [{ name: "Paolo Rossi", goals: 6 }],
  1986: [{ name: "Gary Lineker", goals: 6 }],
  1990: [{ name: "Salvatore Schillaci", goals: 6 }],
  1994: [
    { name: "Hristo Stoichkov", goals: 6 },
    { name: "Oleg Salenko", goals: 6 },
  ],
  1998: [{ name: "Davor Šuker", goals: 6 }],
  2002: [{ name: "Ronaldo", goals: 8 }],
  2006: [{ name: "Miroslav Klose", goals: 5 }],
  2010: [
    { name: "Thomas Müller", goals: 5 },
    { name: "David Villa", goals: 5 },
    { name: "Wesley Sneijder", goals: 5 },
    { name: "Diego Forlán", goals: 5 },
  ],
  2014: [{ name: "James Rodríguez", goals: 6 }],
  2018: [{ name: "Harry Kane", goals: 6 }],
  2022: [{ name: "Kylian Mbappé", goals: 8 }],
  2026: [
    { name: "Kylian Mbappé", goals: 10 },
    { name: "Lionel Messi", goals: 8 },
    { name: "Jude Bellingham", goals: 7 },
    { name: "Erling Haaland", goals: 7 },
    { name: "Harry Kane", goals: 6 },
    { name: "Ousmane Dembélé", goals: 6 },
  ],
};

const WORLD_CUP_GOLDEN_BOOT_WINNERS = {
  1982: ["Paolo Rossi"],
  1986: ["Gary Lineker"],
  1990: ["Salvatore Schillaci"],
  1994: ["Hristo Stoichkov", "Oleg Salenko"],
  1998: ["Davor Šuker"],
  2002: ["Ronaldo"],
  2006: ["Miroslav Klose"],
  2010: ["Thomas Müller"],
  2014: ["James Rodríguez"],
  2018: ["Harry Kane"],
  2022: ["Kylian Mbappé"],
  2026: ["Kylian Mbappé"],
};

function normalizePlayerName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function goalsScoredBonus(year, edition, name) {
  // Si la edición ya contiene goleadores, esa información tiene prioridad.
  const scorers = Array.isArray(edition.topScorers)
    ? edition.topScorers
    : WORLD_CUP_TOP_SCORERS[year] || [];
  const key = normalizePlayerName(name);
  const entry = scorers.find((item) => normalizePlayerName(item.name) === key);
  return entry ? Math.min(18, entry.goals * 1.5) : 0;
}

function editionRating(year, team, name) {
  const edition = window.WORLD_CUPS && window.WORLD_CUPS[year];
  if (!edition) return 68;

  // Base moderada: el OVR no se infla por la fama del jugador.
  let rating = 68;

  // El resultado colectivo influye, pero menos que el rendimiento individual.
  if (edition.winner && team === edition.winner) rating += 5;
  else if (edition.runnerUp && team === edition.runnerUp) rating += 2;

  const sameName = (a, b) => normalizePlayerName(a) === normalizePlayerName(b);

  // Premios individuales oficiales de esa edición.
  if (edition.goldenBall && sameName(edition.goldenBall, name)) rating += 18;

  const scorers = Array.isArray(edition.topScorers)
    ? edition.topScorers
    : WORLD_CUP_TOP_SCORERS[year] || [];
  const scorer = scorers.find((item) => sameName(item.name, name));
  const goldenBootWinners = WORLD_CUP_GOLDEN_BOOT_WINNERS[year]
    || (edition.goldenBoot ? [edition.goldenBoot] : []);
  const wonGoldenBoot = goldenBootWinners.some((winner) => sameName(winner, name));

  if (scorer) rating += goalsScoredBonus(year, edition, name);
  if (wonGoldenBoot) rating += 8;

  return Math.max(60, Math.min(99, Math.round(rating)));
}


// ---------------------------------------------------------------- Trayectoria mundialista

const LINEAGE_MAX_GAP = 12;            // años máximos para unir un jugador entre selecciones sucesoras
// Selecciones que cambiaron de nombre o se dividieron: un jugador puede continuar en una sucesora.
const TEAM_SUCCESSORS = {
  "Alemania Occidental": ["Alemania"],
  "Unión Soviética": ["Rusia", "Ucrania"],
  "Checoslovaquia": ["Chequia", "Eslovaquia"],
  "Yugoslavia": ["Serbia y Montenegro", "Serbia", "Croacia", "Eslovenia", "Bosnia y Herzegovina", "Montenegro"],
  "Serbia y Montenegro": ["Serbia", "Montenegro"],
};

let careerIndex = null;
function buildCareerIndex() {
  const W = (typeof window !== "undefined" && window.WORLD_CUPS) || {};
  const byKey = {};
  const predecessorsOf = {};
  for (const [pred, list] of Object.entries(TEAM_SUCCESSORS)) {
    for (const t of list) (predecessorsOf[t] = predecessorsOf[t] || []).push(pred);
  }
  for (const year of Object.keys(W).sort()) {
    const ed = W[year];
    for (const team of Object.keys(ed.players || {})) {
      for (const name of ed.players[team]) {
        const key = team + "|" + normalizePlayerName(name);
        let id = byKey[key];
        if (!id) {
          // ¿Es el mismo jugador que venía de una selección antecesora? (solo si la brecha es razonable)
          for (const pred of predecessorsOf[team] || []) {
            const prev = byKey[pred + "|" + normalizePlayerName(name)];
            if (prev && Number(year) - prev.last <= LINEAGE_MAX_GAP) { id = prev; break; }
          }
          if (!id) id = { years: [], titles: [], awards: [], last: 0 };
          byKey[key] = id;
        }
        if (!id.years.includes(year)) id.years.push(year);
        id.last = Math.max(id.last, Number(year));
        if (ed.winner === team && !id.titles.includes(year)) id.titles.push(year);
        const n = normalizePlayerName(name);
        const boot = WORLD_CUP_GOLDEN_BOOT_WINNERS[year] || (ed.goldenBoot ? [ed.goldenBoot] : []);
        if (ed.goldenBall && normalizePlayerName(ed.goldenBall) === n) id.awards.push(year + ":ball");
        if (boot.some((b) => normalizePlayerName(b) === n)) id.awards.push(year + ":boot");
      }
    }
  }
  return byKey;
}
function playerCareer(team, name) {
  if (!careerIndex) careerIndex = buildCareerIndex();
  return careerIndex[team + "|" + normalizePlayerName(name)] || null;
}

// ---------------------------------------------------------------- Rendimiento por Mundial
function sameName(a, b) { return !!a && !!b && normalizePlayerName(a) === normalizePlayerName(b); }

const MIN_RATING = 60;

function performanceRating(year, team, name) {
  const W = (typeof window !== "undefined" && window.WORLD_CUPS) || {};
  const ed = W[year];
  const teamMatches = ((typeof window !== "undefined" && window.WC_TEAM_MATCHES) || {})[year];
  if (!ed || !teamMatches || !teamMatches[team]) return null; // edición o selección sin estadísticas
  const tm = teamMatches[team];
  const s = (((window.WC_STATS || {})[year] || {})[team] || {})[name];
  const pos = (ed.positions && ed.positions[team] && ed.positions[team][name]) || "MF";
  if (!s || !(s[1] > 0)) {
    // Si en esa selección hubo jugadores que no se pudieron asociar por nombre, no se sabe
    // con certeza si este jugó: se usa la fórmula anterior en lugar del mínimo.
    const unsure = ((window.WC_UNMATCHED_TEAMS || {})[year] || []).includes(team);
    return unsure ? null : MIN_RATING; // convocado sin minutos: valoración mínima
  }
  let r;
  {
    const [mins, , , goals, motm, wins, draws, cleanSheets, yellows, reds] = s;
    const share = Math.min(1, mins / (tm * 90));
    r = 66 + 12 * share;
    const goalValue = pos === "FW" ? 2.5 : pos === "MF" ? 3 : 4;
    r += Math.min(15, goals * goalValue);
    r += motm * 2;
    r += wins * 0.7 + draws * 0.2;
    r += cleanSheets * (pos === "GK" ? 1.5 : 0.7);
    r -= reds * 2 + yellows * 0.3;
  }
  if (ed.winner === team) r += 3;
  else if (ed.runnerUp === team) r += 1.5;
  if (sameName(ed.goldenBall, name)) r += 6;
  const boots = WORLD_CUP_GOLDEN_BOOT_WINNERS[year] || (ed.goldenBoot ? [ed.goldenBoot] : []);
  if (boots.some((b) => sameName(b, name))) r += 3;
  return r;
}

function playerRating(year, team, name) {
  const perf = performanceRating(year, team, name);
  if (perf === MIN_RATING) return MIN_RATING; // no jugó: sin bonos de trayectoria
  const base = perf !== null ? perf : editionRating(year, team, name);
  const c = playerCareer(team, name);
  let bonus = 0;
  if (c) {
    const y = String(year);
    bonus = Math.min(4, Math.max(0, c.years.length - 1))
      + c.titles.filter((t) => t !== y).length * 1
      + c.awards.filter((a) => !a.startsWith(y + ":")).length * 1;
  }
  let r = base + bonus;
  if (r > 85) r = 85 + (r - 85) * 0.5;
  return Math.max(60, Math.min(99, Math.round(r)));
}

if (typeof window !== "undefined") {
  window.playerRating = playerRating;
  window.playerCareer = playerCareer;
  window.WORLD_CUP_TOP_SCORERS = WORLD_CUP_TOP_SCORERS;
  window.WORLD_CUP_GOLDEN_BOOT_WINNERS = WORLD_CUP_GOLDEN_BOOT_WINNERS;
}
if (typeof module !== "undefined" && module.exports) module.exports = playerRating;
