export const WINDOW = 0.9; // tolérance de simultanéité, secondes globales

/**
 * Une résonance = tous les cristaux requis frappés dans la même fenêtre.
 * Une frappe isolée (fenêtre expirée) est une dissonance : la chaîne retombe à 0.
 */
export class Resonance {
  constructor(required, count) {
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
    if (this.pending.size && now - this.start > WINDOW) {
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

/** Instants où toutes les listes de frappes coïncident (aide visuelle du HUD). */
export function alignments(lists) {
  if (lists.length < 2) return [];
  return lists[0].filter((t) => {
    const near = lists.map((l) => l.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), Infinity));
    return Math.max(...near) - Math.min(...near) <= WINDOW;
  });
}
