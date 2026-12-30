export const WINDOW = 0.9; // tolérance par défaut, secondes globales

/**
 * Une résonance = tous les cristaux requis frappés dans la même fenêtre.
 * Une frappe isolée (fenêtre expirée) est une dissonance : la chaîne retombe à 0.
 */
export class Resonance {
  constructor(required, count, window = WINDOW) {
    this.window = window;
    this.required = required;
    this.count = count;
    this.chain = 0;
    this.pending = new Set();
    this.start = 0;
  }

  get done() {
    return this.chain >= this.count;
  }

  strike(planet, now) {
    if (this.done || !this.required.includes(planet)) return null;
    const expired = this.update(now);
    if (!this.pending.size) this.start = now;
    this.pending.add(planet);
    if (this.pending.size === this.required.length) {
      this.pending.clear();
      this.chain++;
      return 'resonance';
    }
    return expired;
  }

  update(now) {
    if (this.pending.size && now - this.start > this.window) {
      this.pending.clear();
      const broke = this.chain > 0;
      this.chain = 0;
      return broke ? 'broken' : 'dissonance';
    }
    return null;
  }

  breakChain() {
    const had = this.chain > 0;
    this.chain = 0;
    this.pending.clear();
    return had;
  }
}

/** Débuts des moments où toutes les listes de frappes coïncident. */
export function meetings(lists, spread = WINDOW) {
  if (!lists.length) return [];
  const out = [];
  for (const t of lists[0]) {
    const near = lists.map((l) => l.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), Infinity));
    const start = Math.min(...near);
    if (Math.max(...near) - start <= spread) out.push(start);
  }
  return out;
}
