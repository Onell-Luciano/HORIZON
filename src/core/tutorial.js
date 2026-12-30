import { timeRate } from './time.js';
import { PLANETS, STAGES, inBand, isJammed } from './stages.js';

const NAME = PLANETS.map((p) => p.name);
const MID = { 0: 36.5, 2: 123 }; // orbites visées pour la 3e étoile
const REACT = 0.25; // on dit « maintenant » un peu avant : temps de réaction

/** Moments proches où toutes les listes de frappes coïncident. */
export function meetings(lists, spread) {
  const out = [];
  for (const t of lists[0]) {
    const near = lists.map((l) => l.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), Infinity));
    const start = Math.min(...near);
    if (Math.max(...near) - start <= spread) out.push(start);
  }
  return out;
}

/**
 * Renvoie l'unique chose à faire maintenant :
 * { keys, text, aim, phase:[n,total,titre], wait?, now? }
 *
 * s : { lit, radius, at, flying, near, selected, charge, shadow, danger:{value,planet},
 *       recording:{real,strikes}|null, chain, planets:[{orbit,target,rate}], echoes:[Echo|null] }
 */
export function guide(s) {
  const stage = STAGES[s.lit];
  if (!stage || s.flying) return null;
  let phase = [1, 3, ''];
  const say = (keys, text, more = {}) => ({ keys, text, phase, ...more });
  const has = (i) => Boolean(s.echoes[i]?.strikes.length);
  const pick = (i, text, more) => say([String(i + 1)], text, more);

  const go = (i) => (s.selected !== i
    ? pick(i, `Choisis la planète ${NAME[i]}`, { aim: { planet: i } })
    : say(['F'], `Envole-toi vers ${NAME[i]}`, { aim: { planet: i } }));
  const walk = () => say(['Z'], 'Suis la flèche jusqu’au cristal. Tourne avec la souris.', { aim: { crystal: true } });
  const dissolve = (i, why) => (s.selected !== i
    ? pick(i, `Choisis ${NAME[i]}, pour effacer son écho`)
    : say(['X'], why));
  const wheel = (i, up, text) => (s.selected !== i
    ? pick(i, `Choisis ${NAME[i]}, pour régler son orbite`)
    : say([up ? 'Molette ↑' : 'Molette ↓'], text));

  const record = (goal) => {
    const r = s.recording;
    if (!r) {
      if (isJammed(stage, s.at, s.planets[s.at].orbit)) {
        return wheel(s.at, s.at === 0, `Sors ${NAME[s.at]} de la zone dorée pour pouvoir enregistrer`);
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

  // frappes récentes comprises : une frappe toute fraîche peut encore être complétée
  const lists = (ids) => ids.map((i) => {
    const e = s.echoes[i];
    const rate = s.planets[i].rate;
    const past = -e.sinceStrike / rate;
    return [...(past > -0.9 ? [past] : []), ...e.upcoming(rate, 30)];
  });
  const strike = (starts, who) => {
    const t = starts.find((x) => x > (s.charge < 1 ? 0.3 : -0.5));
    if (t === undefined) return null;
    return t <= REACT
      ? say(['E'], 'MAINTENANT !', { now: true })
      : say(['E'], `Attends… frappe en même temps que ${who}`, { wait: t });
  };

  if (s.shadow) {
    const to = s.selected !== s.at ? s.selected : (s.at + 1) % 3;
    phase = [0, 0, 'Danger'];
    return { ...go(to), text: 'L’ombre te poursuit : change de planète !' };
  }
  if (s.danger.value > 0.85 && !s.recording) {
    phase = [0, 0, 'Danger'];
    const p = s.danger.planet;
    return wheel(p, true, `Éloigne ${NAME[p]} du trou noir, vite !`);
  }

  // ---------- étoile 1 : un écho + toi ----------
  if (s.lit === 0) {
    const total = 3;
    phase = [1, total, 'Crée ton écho'];
    if (s.at === 0) return go(has(1) && !has(2) ? 2 : 1);
    const other = 3 - s.at;
    if (s.recording || (!has(s.at) && !has(other))) return record({ strike: 1, total: 3 });
    if (has(s.at) && has(other)) return dissolve(s.at, 'Efface l’écho d’ici : c’est à toi de frapper');
    if (has(s.at)) { phase = [2, total, 'Change de planète']; return go(other); }
    phase = [3, total, 'Frappez ensemble'];
    if (!s.near) return walk();
    return strike(lists([other])[0], `ton écho de ${NAME[other]}`);
  }

  // ---------- étoile 2 : deux échos + toi ----------
  if (s.lit === 1) {
    phase = [1, 3, 'Crée deux échos'];
    const goal = { strike: 1, total: 3 };
    if (s.recording) return record(goal);
    const done = [0, 1, 2].filter(has);
    if (done.length < 2) {
      if (!has(s.at)) return record(goal);
      return go([2, 1, 0].find((i) => !has(i)));
    }
    if (done.length === 3) return dissolve(s.at, 'Efface l’écho d’ici : c’est à toi de frapper');
    phase = [2, 3, 'Rejoins le dernier cristal'];
    const free = [0, 1, 2].find((i) => !has(i));
    if (s.at !== free) return go(free);
    if (!s.near) return walk();
    phase = [3, 3, 'Frappez ensemble'];
    const soon = strike(meetings(lists(done), 0.7).filter((t) => t < 12), 'tes deux échos');
    if (soon) return soon;
    const first = done.map((i) => s.echoes[i].strikes[0] / s.planets[i].rate);
    if (Math.abs(first[0] - first[1]) <= 0.6) return say(['T'], 'Fais repartir tes deux échos ensemble');
    return dissolve(done[0], 'Tes échos n’ont pas le même rythme : efface celui-ci pour le refaire');
  }

  // ---------- étoile 3 : trois accords, zones dorées ----------
  const rateAt = (orbit) => timeRate(orbit, s.radius);
  const shape = (i) => {
    const e = s.echoes[i];
    if (e?.strikes.length !== 1) return null;
    const period = e.duration / rateAt(MID[i]);
    const frac = e.strikes[0] / e.duration;
    return period > 3.5 && period < 9 && frac > 0.2 && frac < 0.8 ? { period, frac } : null;
  };
  // orbite de Cendre qui donne aux deux boucles la même durée
  const cendreFor = (givreOrbit) => {
    const rate = (s.echoes[0].duration * rateAt(givreOrbit)) / s.echoes[2].duration;
    return rate >= 1.3 ? Infinity : s.radius / (1 - (rate / 1.3) ** (2 / 3));
  };
  const goalFor = (i) => {
    const model = shape(2 - i) ?? { period: 5.5, frac: 0.5 };
    const total = (model.period * rateAt(MID[i])) / s.planets[i].rate;
    return { strike: total * model.frac, total };
  };
  phase = [1, 4, 'Crée deux échos'];
  if (s.recording) return record(s.at === 1 ? { strike: 1, total: 3 } : goalFor(s.at));
  if (s.chain === 0) {
    const a = shape(0);
    const c = shape(2);
    let redo = [0, 2].filter((i) => !shape(i));
    if (a && c) {
      const o = cendreFor(MID[2]);
      if (o < 34.4 || o > 38.6 || Math.abs(a.frac - c.frac) * c.period > 0.45) redo = [s.at === 0 ? 0 : 2];
    }
    if (redo.length) {
      const to = redo.includes(s.at) ? s.at : redo[0];
      return s.at === to ? record(goalFor(to)) : go(to);
    }
  }
  phase = [2, 4, 'Rejoins Sève'];
  if (has(1)) return dissolve(1, 'Efface l’écho de Sève : c’est toi qui frapperas là-bas');
  if (s.at !== 1) return go(1);
  if (!s.near) return walk();

  const banded = [0, 2].every((i) => inBand(stage, i, s.planets[i].orbit));
  const next = meetings(lists([0, 2]), 0.8);
  const steady = banded && next.length >= 3;
  if (s.chain > 0 || steady) {
    phase = [4, 4, `Trois accords de suite (${s.chain}/3)`];
    const hit = strike(next, 'tes deux échos');
    if (hit) return hit;
  }
  phase = [3, 4, 'Accorde les orbites'];
  const givre = s.planets[2].target;
  if (givre < 119 || givre > 128) return wheel(2, givre < 119, 'Amène Givre au milieu de sa zone dorée');
  const want = cendreFor(givre);
  const cendre = s.planets[0].target;
  if (Math.abs(cendre - want) > 0.25) {
    return wheel(0, cendre < want, 'Règle Cendre : les deux boucles doivent durer pareil');
  }
  return say(['T'], 'Fais repartir tes deux échos ensemble');
}
