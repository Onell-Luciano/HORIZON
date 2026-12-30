export const MAX_RECORDING = 20; // secondes locales
export const MIN_RECORDING = 0.8;
const SAMPLE_STEP = 1 / 30;

const lerp = (a, b, k) => a + (b - a) * k;

// Tout est enregistré en temps LOCAL et en coordonnées locales à la planète :
// déplacer la planète change donc la vitesse de l'écho sans le désaligner.
export class Recording {
  constructor(planet) {
    this.planet = planet;
    this.t = 0;
    this.samples = [];
    this.strikes = [];
  }

  /** pose = { dir:[x,y,z], head:[x,y,z], h, speed } */
  push(dtLocal, pose) {
    this.t = Math.min(MAX_RECORDING, this.t + (this.samples.length ? dtLocal : 0));
    const last = this.samples[this.samples.length - 1];
    if (!last || this.t - last.t >= SAMPLE_STEP) {
      this.samples.push({
        t: this.t, dir: [...pose.dir], head: [...pose.head], h: pose.h, speed: pose.speed,
      });
    }
    return this.t >= MAX_RECORDING;
  }

  strike() {
    this.strikes.push(this.t);
  }
}

export class Echo {
  constructor(rec) {
    this.planet = rec.planet;
    this.samples = rec.samples;
    this.duration = rec.t;
    // une frappe à l'instant exact de la fin doit rester dans la boucle
    this.strikes = rec.strikes.map((s) => Math.min(s, rec.t - 1e-4));
    this.phase = 0;
    this.sinceStrike = 99;
  }

  /** Avance de dtLocal et renvoie le nombre de frappes franchies. */
  advance(dtLocal) {
    let hits = 0;
    let left = dtLocal;
    this.sinceStrike += dtLocal;
    while (left > 0) {
      const end = Math.min(this.duration, this.phase + left);
      for (const s of this.strikes) if (s >= this.phase && s < end) hits++;
      left -= end - this.phase;
      this.phase = end;
      if (this.phase >= this.duration) this.phase = 0;
      else break;
    }
    if (hits) this.sinceStrike = 0;
    return hits;
  }

  /** Pose interpolée à la phase courante. */
  pose() {
    const s = this.samples;
    let lo = 0;
    let hi = s.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid].t <= this.phase) lo = mid;
      else hi = mid;
    }
    const a = s[lo];
    const b = s[hi];
    const k = b.t > a.t ? Math.min(1, Math.max(0, (this.phase - a.t) / (b.t - a.t))) : 0;
    const mix = (u, v) => u.map((x, i) => lerp(x, v[i], k));
    return {
      dir: mix(a.dir, b.dir), head: mix(a.head, b.head),
      h: lerp(a.h, b.h, k), speed: lerp(a.speed, b.speed, k),
    };
  }

  /** 0 aux extrémités de la boucle, 1 au milieu : sert au fondu. */
  presence(fade = 0.35) {
    return Math.min(1, this.phase / fade, (this.duration - this.phase) / fade);
  }

  period(rate) {
    return this.duration / rate;
  }

  /** Délais (secondes globales) des frappes à venir. */
  upcoming(rate, horizon) {
    const out = [];
    for (const s of this.strikes) {
      let t = s - this.phase;
      if (t < 0) t += this.duration;
      for (; t / rate <= horizon; t += this.duration) out.push(t / rate);
    }
    return out.sort((a, b) => a - b);
  }
}
