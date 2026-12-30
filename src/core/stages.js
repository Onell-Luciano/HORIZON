// Orbites, rayons et règles des étoiles. Index : 0 Cendre, 1 Sève, 2 Givre.
export const PLANETS = [
  { name: 'Cendre', radius: 6, min: 34, max: 50, start: 45, azimuth: 90, color: '#ff7a3c', note: 146.83 },
  { name: 'Sève', radius: 7.5, min: 52, max: 80, start: 66, azimuth: 210, color: '#4dffc3', note: 220.0 },
  { name: 'Givre', radius: 7, min: 84, max: 130, start: 100, azimuth: 330, color: '#8fb8ff', note: 349.23 },
];

export const STAGES = [
  {
    name: 'Première étoile · Écho',
    goal: 'Fais sonner Sève et Givre en même temps.',
    required: [1, 2], count: 1, bands: {},
  },
  {
    name: 'Deuxième étoile · Accord',
    goal: 'Fais sonner les trois cristaux en même temps.',
    required: [0, 1, 2], count: 1, bands: {},
  },
  {
    name: 'Troisième étoile · Résonance',
    goal: 'Trois accords de suite, sans fausse note. Cendre et Givre ne sonnent que dans leur zone dorée, où l’enregistrement est brouillé : enregistre ailleurs, puis déplace la planète.',
    required: [0, 1, 2], count: 3, bands: { 0: [34, 39], 2: [116, 130] },
  },
];

export const inBand = (stage, planet, orbit) => {
  const b = stage?.bands[planet];
  return !b || (orbit >= b[0] && orbit <= b[1]);
};
/** Enregistrer est interdit dans une zone dorée. */
export const isJammed = (stage, planet, orbit) =>
  Boolean(stage?.bands[planet]) && inBand(stage, planet, orbit);
