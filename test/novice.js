import { HOLE, timeRate, isSwallowed, clamp } from '../src/core/time.js';
import { Recording, Echo } from '../src/core/echo.js';
import { Resonance } from '../src/core/resonance.js';
import { createLevel, inBand, isJammed } from '../src/core/stages.js';
import { guide } from '../src/core/tutorial.js';

/**
 * Partie simulée sans 3D : un débutant ne fait que suivre le guide,
 * avec un temps de réaction irrégulier. Renvoie { won, time, log }.
 */
export function playNovice(count, difficulty, seed = 1, limit = 420) {
  let r = seed * 7919;
  const random = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const level = createLevel(count, difficulty);
  const dt = 1 / 60;
  const s = {
    level, lit: 0, radius: HOLE.start, at: level.home, flying: false, near: false, selected: level.ref,
    charge: 1, shadow: false, recording: null, chain: 0, echoes: level.planets.map(() => null),
    planets: level.planets.map((p) => ({ orbit: p.start, target: p.start, rate: 1, charge: 1, by: '' })),
  };
  const fresh = () => { const st = level.stages[s.lit]; return st && new Resonance(st.required, st.count, level.rules.window); };
  let res = fresh();
  let rec = null; let flight = 0; let to = 0; let walk = 1.4; let wanted = ''; let delay = 0; let paradoxes = 0;
  const log = [];
  const judge = (x) => {
    if (x !== 'resonance' || !res.done) return;
    s.lit++;
    s.radius = Math.max(HOLE.start, s.radius - HOLE.relief);
    log.push(`étoile ${s.lit}`);
    res = fresh();
  };
  const ring = (i, by, now) => {
    const st = level.stages[s.lit];
    s.planets[i].charge = 0;
    s.planets[i].by = by;
    if (st?.required.includes(i) && inBand(st, i, s.planets[i].orbit)) judge(res.strike(i, now));
  };
  const stop = () => {
    if (rec && rec.t >= 0.8) { s.echoes[rec.planet] = new Echo(rec); s.planets[rec.planet].charge = 1; }
    rec = null;
  };
  const pose = { dir: [0, 1, 0], head: [0, 0, 1], h: 0, speed: 0 };
  for (let now = 0; now < limit; now += dt) {
    if (s.lit >= 3) return { won: true, time: now, log, paradoxes };
    if (!(res.chain > 0)) s.radius += HOLE.growth * level.rules.growth * dt;
    const danger = s.planets.map((p, i) => clamp((s.radius - 16) / (p.orbit - level.planets[i].radius * 0.5 - 16), 0, 1));
    s.danger = { value: Math.max(...danger), planet: danger.indexOf(Math.max(...danger)) };
    if (flight > 0) { flight -= dt; if (flight <= 0) { s.selected = s.selected === to ? s.at : s.selected; s.at = to; walk = 1.4; } }
    s.flying = flight > 0;
    s.near = walk <= 0;
    s.planets.forEach((p, i) => {
      p.orbit += (p.target - p.orbit) * (1 - Math.exp(-dt * 5));
      if (isSwallowed(p.orbit, level.planets[i].radius, s.radius)) throw Error(`${level.planets[i].name} englouti à ${now.toFixed(0)} s`);
      p.rate = timeRate(p.orbit, s.radius);
      p.charge = Math.min(1, p.charge + (dt * p.rate) / 1.2);
      if (rec?.planet === i) rec.push(dt * p.rate, pose);
      const e = s.echoes[i];
      if (e && e.advance(dt * p.rate)) {
        if (p.charge < 1 && p.by === 'player') { paradoxes++; s.echoes[i] = null; } else ring(i, 'echo', now);
      }
    });
    if (!res) continue;
    res.update(now);
    s.chain = res.chain;
    s.charge = s.planets[s.at].charge;
    s.recording = rec && { real: rec.t / s.planets[s.at].rate, strikes: rec.strikes.length };
    const g = guide(s);
    if (!g) continue;
    if (g.keys[0] === 'Z') { walk -= dt; wanted = ''; continue; }
    if (g.wait !== undefined) { wanted = ''; continue; }
    const id = g.keys[0] + g.text;
    if (id !== wanted) { wanted = id; delay = 0.12 + random() * 0.18; }
    delay -= dt;
    if (delay > 0) continue;
    wanted = '';
    const k = g.keys[0];
    const st = level.stages[s.lit];
    if (/^\d$/.test(k)) s.selected = k - 1;
    else if (k === 'F') { stop(); to = s.selected; if (to !== s.at) flight = 2.3; }
    else if (k === 'X') s.echoes[s.selected] = null;
    else if (k === 'T') { s.echoes.forEach((e) => { if (e) e.phase = 0; }); res.breakChain(); }
    else if (k === 'R') {
      if (rec) stop();
      else {
        if (isJammed(st, s.at, s.planets[s.at].orbit)) throw Error('le guide fait enregistrer en zone dorée');
        s.echoes[s.at] = null;
        s.planets[s.at].charge = 1;
        rec = new Recording(s.at);
        rec.push(0, pose);
      }
    } else if (k === 'E') { if (s.planets[s.at].charge >= 1) { rec?.strike(); ring(s.at, 'player', now); } }
    else {
      const d = level.planets[s.selected];
      const p = s.planets[s.selected];
      p.target = clamp(p.target + (k.includes('↑') ? 1 : -1) * (d.max - d.min) * 0.02, d.min, d.max);
      delay = 0;
    }
  }
  return { won: false, time: limit, log, paradoxes, last: guide(s) };
}
