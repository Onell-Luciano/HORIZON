// Planètes disponibles, de la plus proche à la plus lointaine du trou noir.
export const CATALOG = {
  cendre: { id: 'cendre', name: 'Cendre', radius: 6, min: 34, max: 50, start: 45, azimuth: 90, color: '#ff7a3c', note: 146.83, seed: 0, band: [34, 39] },
  seve: { id: 'seve', name: 'Sève', radius: 7.5, min: 52, max: 80, start: 66, azimuth: 210, color: '#4dffc3', note: 220.0, seed: 1 },
  spore: { id: 'spore', name: 'Spore', radius: 6.5, min: 60, max: 92, start: 76, azimuth: 150, color: '#ff7ad9', note: 293.66, seed: 3 },
  givre: { id: 'givre', name: 'Givre', radius: 7, min: 84, max: 130, start: 100, azimuth: 330, color: '#8fb8ff', note: 349.23, seed: 2, band: [116, 130] },
  soufre: { id: 'soufre', name: 'Soufre', radius: 7, min: 96, max: 145, start: 118, azimuth: 30, color: '#e6f060', note: 440.0, seed: 4 },
};

const SETS = {
  2: ['seve', 'givre'],
  3: ['cendre', 'seve', 'givre'],
  4: ['cendre', 'seve', 'spore', 'givre'],
  5: ['cendre', 'seve', 'spore', 'givre', 'soufre'],
};
// planètes demandées par la deuxième étoile
const SECOND = {
  2: ['seve', 'givre'],
  3: ['cendre', 'seve', 'givre'],
  4: ['seve', 'spore', 'givre'],
  5: ['seve', 'spore', 'givre', 'soufre'],
};
export const COUNTS = [2, 3, 4, 5];

/**
 * window : tolérance de simultanéité (s) · growth : croissance du trou noir (×)
 * shadow : vitesse des ombres · chain : accords de suite pour la dernière étoile
 */
export const DIFFICULTIES = {
  easy: { name: 'Facile', window: 1.3, growth: 0.4, shadow: 5, chain: 2, bands: false, guide: true, about: 'Le trou noir grandit lentement et les accords sont tolérants.' },
  medium: { name: 'Moyenne', window: 0.9, growth: 1, shadow: 6.6, chain: 3, bands: true, guide: true, about: 'Deux planètes ne sonnent que dans leur zone dorée.' },
  hard: { name: 'Difficile', window: 0.7, growth: 1.8, shadow: 8, chain: 4, bands: true, guide: false, about: 'Accords stricts, trou noir vorace, ombres rapides. Guide masqué au départ.' },
};

export const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`);
const NUMBER = ['', 'Un accord', 'Deux accords', 'Trois accords', 'Quatre accords', 'Cinq accords'];

/** Décrit une partie. Les planètes y sont désignées par leur rang (0, 1, 2…). */
export function createLevel(count = 3, difficulty = 'medium') {
  const rules = DIFFICULTIES[difficulty] ?? DIFFICULTIES.medium;
  const ids = SETS[count] ?? SETS[3];
  const planets = ids.map((id) => CATALOG[id]);
  const slots = (names) => names.map((id) => ids.indexOf(id));
  const all = planets.map((_, i) => i);
  const duo = ids.length === 2;
  const bands = {};
  if (rules.bands) planets.forEach((p, i) => { if (p.band) bands[i] = p.band; });
  const banded = Object.keys(bands).map((i) => planets[i].name);
  const second = slots(SECOND[ids.length]);
  const names = (r) => (r.length > 3 && r.length === ids.length ? 'toutes les planètes' : list(r.map((i) => planets[i].name)));
  const goal = (required, n) => (n === 1
    ? `Fais sonner ${names(required)} en même temps.`
    : `${NUMBER[n]} de suite sur ${names(required)}, sans fausse note.`);
  const last = rules.chain + (duo ? 1 : 0);
  const first = slots(['seve', 'givre']);
  return {
    count: ids.length, difficulty: rules === DIFFICULTIES[difficulty] ? difficulty : 'medium', rules, planets,
    home: ids.indexOf('seve'), // là où le joueur commence et joue en direct
    ref: ids.indexOf('givre'), // l'écho qui donne le tempo aux autres
    stages: [
      { name: 'Première étoile', theme: 'Écho', required: first, count: 1, bands: {}, goal: goal(first, 1) },
      { name: 'Deuxième étoile', theme: 'Accord', required: second, count: duo ? 2 : 1, bands: {}, goal: goal(second, duo ? 2 : 1) },
      {
        name: 'Troisième étoile', theme: 'Résonance', required: all, count: last, bands,
        goal: goal(all, last) + (banded.length
          ? ` ${list(banded)} ne ${banded.length > 1 ? 'sonnent' : 'sonne'} que dans la zone dorée, où l’on ne peut pas enregistrer.` : ''),
      },
    ],
  };
}

export const inBand = (stage, planet, orbit) => {
  const b = stage?.bands[planet];
  return !b || (orbit >= b[0] && orbit <= b[1]);
};
/** Enregistrer est interdit dans une zone dorée. */
export const isJammed = (stage, planet, orbit) =>
  Boolean(stage?.bands[planet]) && inBand(stage, planet, orbit);
