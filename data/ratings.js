// Valoraciones OVR (única fuente para el Draft y el resto de los juegos).
// La base disponible registra campeón, subcampeón, Balón de Oro, Bota de Oro,
// goleadores y los planteles de cada Mundial. No contiene minutos, partidos ni
// estadísticas de club; por eso no se inventan esos datos.
//
// El OVR de una edición = rendimiento en ESA edición (fórmula original del Draft)
//                        + bono de TRAYECTORIA mundialista (datos reales de la base):
//   · +3 por cada Mundial adicional jugado
//   · +2 por cada título mundial en otras ediciones
//   · +3 por cada Balón de Oro o Bota de Oro en otras ediciones
//
// Ícono / Activo: la base no registra retiros. Se usa una regla acordada con el
// responsable del proyecto: es ÍCONO quien jugó su último Mundial en 2014 o antes;
// ACTIVO quien jugó 2018, 2022 o 2026. Es una inferencia, no un dato confirmado.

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

const ICON_LAST_WORLD_CUP = 2014;      // último Mundial ≤ 2014 → Ícono (regla acordada)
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

function playerRating(year, team, name) {
  const base = editionRating(year, team, name);
  const c = playerCareer(team, name);
  if (!c) return base;
  const y = String(year);
  const extraCups = Math.max(0, c.years.length - 1);
  const otherTitles = c.titles.filter((t) => t !== y).length;
  const otherAwards = c.awards.filter((a) => !a.startsWith(y + ":")).length;
  const bonus = extraCups * 3 + otherTitles * 2 + otherAwards * 3;
  return Math.max(60, Math.min(99, Math.round(base + bonus)));
}

// true = Ícono (último Mundial ≤ 2014); false = Activo
function isIconPlayer(team, name) {
  const c = playerCareer(team, name);
  return !!c && c.last <= ICON_LAST_WORLD_CUP;
}

if (typeof window !== "undefined") {
  window.playerRating = playerRating;
  window.isIconPlayer = isIconPlayer;
  window.playerCareer = playerCareer;
  window.WORLD_CUP_TOP_SCORERS = WORLD_CUP_TOP_SCORERS;
  window.WORLD_CUP_GOLDEN_BOOT_WINNERS = WORLD_CUP_GOLDEN_BOOT_WINNERS;
}
if (typeof module !== "undefined" && module.exports) module.exports = playerRating;
