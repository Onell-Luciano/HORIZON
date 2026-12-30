// Dilatation du temps : formule de jeu inspirée de Schwarzschild, accentuée
// pour que les écarts entre planètes se sentent à l'œil nu.
export const HOLE = { start: 20, growth: 1.2 / 60, relief: 5 };

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function timeRate(orbit, holeRadius) {
  const k = Math.max(0, 1 - holeRadius / orbit);
  return clamp(1.3 * Math.pow(k, 1.5), 0.05, 1.2);
}

export const isSwallowed = (orbit, planetRadius, holeRadius) =>
  orbit - planetRadius * 0.5 <= holeRadius;
