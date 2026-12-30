import test from 'node:test';
import assert from 'node:assert/strict';
import { timeRate, isSwallowed } from '../src/core/time.js';
import { Recording, Echo, MAX_RECORDING } from '../src/core/echo.js';
import { Resonance, alignments, WINDOW } from '../src/core/resonance.js';
import { PLANETS, STAGES, inBand, isJammed } from '../src/core/stages.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const pose = (x = 0) => ({ dir: [x, 1, 0], head: [0, 0, 1], h: 0, speed: 0 });
function record(duration, strikes, step = 0.01) {
  const r = new Recording(0);
  r.push(0, pose());
  const todo = [...strikes];
  for (let i = 1; i <= Math.round(duration / step); i++) {
    r.push(step, pose(i * step));
    if (todo.length && r.t >= todo[0] - 1e-9) { r.strike(); todo.shift(); }
  }
  return new Echo(r);
}

test('le temps ralentit près du trou noir et quand il grossit', () => {
  assert.ok(timeRate(34, 20) < timeRate(66, 20) && timeRate(66, 20) < timeRate(130, 20));
  assert.ok(timeRate(45, 25) < timeRate(45, 20));
  assert.ok(timeRate(10, 20) > 0);
});

test('une boucle rejoue chaque frappe exactement une fois, quel que soit le pas', () => {
  for (const step of [0.004, 0.016, 0.05, 0.37]) {
    const e = record(3, [0.5, 1.7, 3]);
    let hits = 0;
    const n = Math.round(30 / step);
    for (let i = 0; i < n; i++) hits += e.advance(30 / n);
    assert.ok(Math.abs(hits - 30) <= 1, `pas ${step}: ${hits}`);
  }
});

test('la pose est interpolée', () => {
  const e = record(2, []);
  e.advance(1.234);
  near(e.pose().dir[0], 1.234, 0.002);
});

test('la prévision correspond à la simulation', () => {
  const e = record(4, [1, 2.5]);
  e.advance(1.3);
  const rate = 0.6;
  const predicted = e.upcoming(rate, 20);
  const seen = [];
  const dt = 0.001;
  for (let t = 0; t < 20; t += dt) if (e.advance(dt * rate)) seen.push(t);
  assert.equal(seen.length, predicted.length);
  seen.forEach((t, i) => near(t, predicted[i], 0.01));
});

test('un enregistrement est plafonné', () => {
  const r = new Recording(0);
  let full = false;
  for (let i = 0; i < 3000 && !full; i++) full = r.push(0.01, pose());
  assert.ok(full);
  near(r.t, MAX_RECORDING);
});

test('résonance : fenêtre, frappes répétées, planètes non requises', () => {
  const r = new Resonance([1, 2], 1);
  assert.equal(r.strike(0, 0), null);
  assert.equal(r.strike(1, 1), null);
  assert.equal(r.strike(1, 1.2), null);
  assert.equal(r.strike(2, 1 + WINDOW), 'resonance');
  assert.ok(r.done);
});

test('une fausse note brise la chaîne', () => {
  const r = new Resonance([0, 1], 3);
  r.strike(0, 0); r.strike(1, 0.1);
  assert.equal(r.chain, 1);
  r.strike(0, 5);
  assert.equal(r.update(5 + WINDOW + 0.01), 'broken');
  assert.equal(r.chain, 0);
  // frappe tardive : elle ouvre une nouvelle fenêtre au lieu de compléter l'ancienne
  r.strike(0, 10);
  assert.equal(r.strike(1, 12), 'dissonance');
  assert.equal(r.strike(0, 12.1), 'resonance');
});

test('les alignements prévus respectent la fenêtre', () => {
  assert.deepEqual(alignments([[1, 5, 9], [1.5, 7, 9.2]]), [1, 9]);
  assert.deepEqual(alignments([[1], []]), []);
});

test('la 3e étoile est soluble : un même écho change assez de période', () => {
  const stage = STAGES[2];
  for (const i of [0, 2]) {
    const p = PLANETS[i];
    const [lo, hi] = stage.bands[i];
    assert.ok(lo >= p.min && hi <= p.max);
    assert.ok(isJammed(stage, i, (lo + hi) / 2) && !isJammed(stage, i, p.start));
    assert.ok(!inBand(stage, i, p.start) && inBand(stage, 1, 60));
    assert.ok(timeRate((lo + hi) / 2, 20) !== timeRate(p.start, 20));
  }
  assert.ok(!isSwallowed(34, 6, 20) && isSwallowed(34, 6, 31.5));
});
