import { timeRate } from './time.js';
import { inBand, isJammed } from './stages.js';
import { meetings } from './resonance.js';

const REACT = 0.25; // on dit « maintenant » un peu avant : temps de réaction
const NOTCH = 0.02; // un cran de molette, en part de la course de l'orbite

/** Frappes passées (toutes fraîches) et à venir de plusieurs échos, en secondes. */
export function strikeTimes(s, ids, horizon = 30) {
  return ids.map((i) => {
    const e = s.echoes[i];
    const rate = s.planets[i].rate;
    const past = -e.sinceStrike / rate;
    return [...(past > -s.level.rules.window ? [past] : []), ...e.upcoming(rate, horizon)];
  });
}

/**
 * Renvoie l'unique chose à faire maintenant :
 * { keys, text, aim, phase:[n,total,titre], wait?, now? }
 *
 * s : { level, lit, radius, at, flying, near, selected, charge, shadow, danger:{value,planet},
 *       recording:{real,strikes}|null, chain, planets:[{orbit,target,rate}], echoes:[Echo|null] }
 */
export function guide(s) {
  const { level } = s;
  const stage = level.stages[s.lit];
  if (!stage || s.flying) return null;
  const { window } = level.rules;
  const { required } = stage;
  const name = (i) => level.planets[i].name;
  let phase = [1, 3, ''];
  const say = (keys, text, more = {}) => ({ keys, text, phase, ...more });
  const has = (i) => Boolean(s.echoes[i]?.strikes.length);
  const pick = (i, text, more) => say([String(i + 1)], text, more);

  const go = (i) => (s.selected !== i
    ? pick(i, `Choisis la planète ${name(i)}`, { aim: { planet: i } })
    : say(['F'], `Envole-toi vers ${name(i)}`, { aim: { planet: i } }));
  const walk = () => say(['Z'], 'Suis la flèche jusqu’au cristal. Tourne avec la souris.', { aim: { crystal: true } });
  const dissolve = (i, why) => (s.selected !== i
    ? pick(i, `Choisis ${name(i)}, pour effacer son écho`)
    : say(['X'], why));
  const wheel = (i, up, text) => (s.selected !== i
    ? pick(i, `Choisis ${name(i)}, pour régler son orbite`)
    : say([up ? 'Molette ↑' : 'Molette ↓'], text));

  const record = (goal) => {
    const r = s.recording;
    if (!r) {
      if (isJammed(stage, s.at, s.planets[s.at].orbit)) {
        const [lo, hi] = stage.bands[s.at];
        const p = level.planets[s.at];
        return wheel(s.at, p.max - hi > lo - p.min, `Sors ${name(s.at)} de la zone dorée pour pouvoir enregistrer`);
      }
      return s.near ? say(['R'], 'Commence à enregistrer tes gestes') : walk();
    }
    if (!r.strikes) {
      if (!s.near) return walk();
      const wait = goal.strike - r.real;
      return wait > 0
        ? say(['E'], 'Ne bouge pas, prépare-toi à frapper…', { wait })
        : say(['E'], 'Frappe le cristal !', { now: true });
    }
    const wait = goal.total - r.real;
    return wait > 0
      ? say(['R'], 'Bien ! Attends encore un peu…', { wait })
      : say(['R'], 'Termine : ton écho va prendre vie', { now: true });
  };

  const strike = (starts, who) => {
    const t = starts.find((x) => x > (s.charge < 1 ? 0.3 : -window * 0.5));
    if (t === undefined) return null;
    return t <= REACT
      ? say(['E'], 'MAINTENANT !', { now: true })
      : say(['E'], `Attends… frappe en même temps que ${who}`, { wait: t });
  };
  const crowd = (n) => (n > 1 ? `tes ${n} échos` : 'ton écho');

  if (s.shadow) {
    phase = [0, 0, 'Danger'];
    const to = s.selected !== s.at ? s.selected : (s.at + 1) % level.count;
    return { ...go(to), text: 'L’ombre te poursuit : change de planète !' };
  }
  if (s.danger.value > 0.85 && !s.recording) {
    const p = s.danger.planet;
    if (s.planets[p].target < level.planets[p].max - 0.1) {
      phase = [0, 0, 'Danger'];
      return wheel(p, true, `Éloigne ${name(p)} du trou noir, vite !`);
    }
  }

  // ---------- un seul accord à réussir : T suffit à aligner les échos ----------
  if (stage.count === 1) {
    const goal = { strike: 1, total: 3 };
    const n = required.length;
    phase = [1, 3, n > 2 ? `Crée ${n - 1} échos` : 'Crée ton écho'];
    if (s.recording) return record(goal);
    const done = required.filter(has);
    if (done.length < n - 1) {
      if (required.includes(s.at) && !has(s.at)) return record(goal);
      phase = done.length || n > 2 ? phase : [1, 3, 'Rejoins une planète'];
      return go(required.find((i) => i !== s.at && !has(i)));
    }
    if (done.length === n) {
      return required.includes(s.at)
        ? dissolve(s.at, 'Efface l’écho d’ici : c’est à toi de frapper')
        : dissolve(level.home, 'Efface cet écho : c’est toi qui frapperas là-bas');
    }
    phase = [2, 3, 'Rejoins le dernier cristal'];
    const free = required.find((i) => !has(i));
    if (s.at !== free) return go(free);
    if (!s.near) return walk();
    phase = [3, 3, 'Frappez ensemble'];
    const who = done.length === 1 ? `ton écho de ${name(done[0])}` : crowd(done.length);
    const soon = strike(meetings(strikeTimes(s, done), window * 0.8).filter((t) => t < 12), who);
    if (soon) return soon;
    const first = done.map((i) => s.echoes[i].strikes[0] / s.planets[i].rate);
    if (Math.max(...first) - Math.min(...first) <= window * 0.7) return say(['T'], 'Fais repartir tes échos ensemble');
    const mean = first.reduce((a, b) => a + b, 0) / first.length;
    const odd = done[first.reduce((b, x, k) => (Math.abs(x - mean) > Math.abs(first[b] - mean) ? k : b), 0)];
    return dissolve(odd, 'Tes échos n’ont pas le même rythme : efface celui-ci pour le refaire');
  }

  // ---------- plusieurs accords de suite : toutes les boucles doivent durer pareil ----------
  const { home, ref } = level;
  const others = required.filter((i) => i !== home);
  const tight = Object.keys(stage.bands).length > 0;
  const rateAt = (orbit) => timeRate(orbit, s.radius);
  const mid = (i) => {
    const b = stage.bands[i];
    return b ? (b[0] + b[1]) / 2 : s.planets[i].target;
  };
  const shape = (i, orbit) => {
    const e = s.echoes[i];
    return e?.strikes.length === 1 ? { period: e.duration / rateAt(orbit), frac: e.strikes[0] / e.duration } : null;
  };
  /** Orbite où l'écho i boucle en `period` secondes. */
  const orbitFor = (i, period) => {
    const rate = s.echoes[i].duration / period / 1.3;
    return rate >= 1 ? Infinity : s.radius / (1 - rate ** (2 / 3));
  };
  const tempo = shape(ref, mid(ref));
  // plus court, le cristal n'aurait pas le temps de se recharger
  const tempoOk = tempo && tempo.period > (tight ? 3.7 : 2.6) && tempo.period < 9 && tempo.frac > 0.2 && tempo.frac < 0.8;
  const fits = (i) => {
    if (i === ref) return tempoOk;
    const mine = shape(i, mid(i));
    if (!mine) return false;
    const [lo, hi] = stage.bands[i] ?? [level.planets[i].min, level.planets[i].max];
    const o = orbitFor(i, tempo.period);
    return o > lo + 0.3 && o < hi - 0.3 && Math.abs(mine.frac - tempo.frac) * tempo.period < window * 0.36;
  };
  const goalFor = (i) => {
    const model = i !== ref && tempoOk ? tempo : { period: tight ? 5.5 : 4, frac: 0.5 };
    const total = (model.period * rateAt(mid(i))) / s.planets[i].rate;
    return { strike: total * model.frac, total };
  };
  phase = [1, 4, `Crée ${others.length > 1 ? `${others.length} échos` : 'ton écho'}`];
  if (s.recording) return record(goalFor(s.at));
  if (s.chain === 0) {
    const redo = tempoOk ? others.filter((i) => !fits(i)) : [ref];
    if (redo.length) return redo.includes(s.at) ? record(goalFor(s.at)) : go(redo.at(-1));
  }
  phase = [2, 4, `Rejoins ${name(home)}`];
  if (has(home)) return dissolve(home, `Efface l’écho de ${name(home)} : c’est toi qui frapperas là-bas`);
  if (s.at !== home) return go(home);
  if (!s.near) return walk();

  const banded = others.every((i) => inBand(stage, i, s.planets[i].orbit));
  const next = others.every(has) ? meetings(strikeTimes(s, others), window * (s.chain ? 1 : 0.85)) : [];
  if (s.chain > 0 || (banded && next.length >= Math.min(3, stage.count))) {
    phase = [4, 4, `Accords de suite : ${s.chain} sur ${stage.count}`];
    const hit = strike(next, crowd(others.length));
    if (hit) return hit;
  }
  phase = [3, 4, 'Accorde les orbites'];
  const b = stage.bands[ref];
  const at = s.planets[ref].target;
  if (b && Math.abs(at - mid(ref)) > (b[1] - b[0]) * 0.32) {
    return wheel(ref, at < mid(ref), `Amène ${name(ref)} au milieu de sa zone dorée`);
  }
  const period = s.echoes[ref].duration / rateAt(at);
  // la plus proche du trou noir en dernier : c'est elle qui dérive le plus vite
  for (const i of [...others].reverse()) {
    if (i === ref) continue;
    const { min, max } = level.planets[i];
    const want = orbitFor(i, period);
    const now = s.planets[i].target;
    if (Math.abs(now - want) > (max - min) * NOTCH * 0.8) {
      return wheel(i, now < want, `Règle ${name(i)} : sa boucle doit durer autant que celle de ${name(ref)}`);
    }
  }
  return say(['T'], others.length > 1 ? 'Fais repartir tes échos ensemble' : 'Relance ton écho');
}
