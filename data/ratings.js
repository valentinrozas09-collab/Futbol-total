// Valoraciones OVR del Draft según el rendimiento en CADA edición del Mundial.
// La base disponible registra campeón, subcampeón, Balón de Oro, Bota de Oro
// y goleadores. No contiene minutos, partidos disputados ni estadísticas completas
// por jugador; por eso no se inventan esos datos ni se usa la fama histórica del futbolista.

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

function playerRating(year, team, name) {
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

if (typeof window !== "undefined") {
  window.playerRating = playerRating;
  window.WORLD_CUP_TOP_SCORERS = WORLD_CUP_TOP_SCORERS;
  window.WORLD_CUP_GOLDEN_BOOT_WINNERS = WORLD_CUP_GOLDEN_BOOT_WINNERS;
}
if (typeof module !== "undefined" && module.exports) module.exports = playerRating;
