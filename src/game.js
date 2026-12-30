import * as THREE from 'three';
import { HOLE, timeRate, isSwallowed, clamp } from './core/time.js';
import { Recording, Echo, MIN_RECORDING } from './core/echo.js';
import { Resonance } from './core/resonance.js';
import { PLANETS, STAGES, inBand, isJammed } from './core/stages.js';
import { Planet } from './world/planet.js';
import { Guardian } from './world/guardian.js';
import { Effects } from './world/effects.js';

const REACH = 2.7;
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const RED = new THREE.Color('#ff2233');

export class Game {
  constructor(scene, camera, input, hud, sound) {
    Object.assign(this, { scene, camera, input, hud, sound });
    this.planets = PLANETS.map((d, i) => new Planet(d, i, scene));
    this.fx = new Effects(scene);
    this.guardian = new Guardian('player');
    scene.add(this.guardian.group);
    this.lantern = new THREE.PointLight('#ffd9a0', 5, 7, 1.6);
    scene.add(this.lantern);
    this.echoes = [null, null, null];
    this.ghosts = [null, null, null];
    this.camFwd = new THREE.Vector3();
    this.camUp = new THREE.Vector3(0, 1, 0);
    this.onEnd = () => {};
    this.time = 0;
    this.reset();
  }

  reset() {
    this.clock = 0;
    this.radius = HOLE.start;
    this.lit = 0;
    this.over = null;
    this.density ??= 1;
    this.shadows ??= true;
    this.recording = null;
    this.flight = null;
    this.selected = 2;
    this.echoCount = 0;
    this.flash = 0;
    this.shake = 0;
    this.pulse = 0;
    this.hintStep = 0;
    this.sinceStrike = 99;
    this.planets.forEach((p, i) => {
      this.dissolve(i);
      p.shadow?.model.dispose();
      p.shadow = null;
      p.target = p.def.start;
      p.updateOrbit(0);
      p.charge = 1;
    });
    this.fx.setLit(0);
    this.setStage(0);
    this.landOn(1);
    this.camUp.copy(this.dir);
    this.pitch = 0.2;
    this.dist = 6.5;
  }

  get stage() { return STAGES[this.lit] ?? null; }
  get planet() { return this.planets[this.at]; }

  setStage(n) {
    this.lit = n;
    this.resonance = this.stage ? new Resonance(this.stage.required, this.stage.count) : null;
    this.hud.stage(this.stage, n);
  }

  landOn(i) {
    this.at = i;
    const p = this.planets[i];
    this.dir = p.landingDir.clone();
    this.head = p.crystalDir.clone().addScaledVector(this.dir, -p.crystalDir.dot(this.dir)).normalize();
    this.camFwd.copy(this.head);
    this.h = 0;
    this.vy = 0;
    this.speed = 0;
  }

  // ---------- actions ----------
  act(a) {
    if (a >= '1' && a <= '3') this.selected = Number(a) - 1;
    else if (a === 'jump') this.jump();
    else if (a === 'e') this.strike();
    else if (a === 'r') this.toggleRecording();
    else if (a === 'f') this.launch(this.selected);
    else if (a === 't') this.sync();
    else if (a === 'x') {
      if (this.echoes[this.selected]) { this.dissolve(this.selected); this.hud.toast('Écho dissous', 1200); }
    } else if (a === 'm') this.hud.toast(this.sound.toggle() ? 'Son coupé' : 'Son activé', 1000);
    else if (a === 'h') this.onHelp?.();
  }

  jump() {
    if (this.flight || this.h > 0.02) return;
    this.vy = 7.2;
    this.h = 0.03;
    this.sound.jump();
  }

  nearCrystal() {
    return !this.flight && this.dir.angleTo(this.planet.crystalDir) * this.planet.R < REACH;
  }

  strike() {
    if (this.flight || this.sinceStrike < 0.45) return;
    this.sinceStrike = 0;
    if (!this.nearCrystal() || this.planet.charge < 1) return;
    this.recording?.strike();
    this.ring(this.at, 'player');
  }

  ring(i, by) {
    const p = this.planets[i];
    const counts = Boolean(this.stage?.required.includes(i)) && inBand(this.stage, i, p.orbit);
    p.charge = 0;
    p.lastBy = by;
    p.wave();
    p.crystal.getWorldPosition(v1).addScaledVector(p.crystalDir, 1.75);
    this.fx.burst(v1, p.color, counts || !this.stage ? 70 : 22, 5);
    this.sound.bell(p.def.note, counts || !this.stage, i === this.at ? 1 : 0.6);
    if (by === 'player' && this.stage && !counts && this.stage.required.includes(i)) {
      this.hud.toast(`Cristal muet : amène ${p.def.name} dans sa zone dorée`);
    }
    if (counts) this.judge(this.resonance.strike(i, this.clock));
  }

  judge(result) {
    if (result === 'broken') {
      this.sound.wrong();
      this.hud.toast('Fausse note : la chaîne est rompue');
    } else if (result === 'resonance') {
      this.flash = 1;
      this.pulse = 1;
      this.shake = 0.35;
      this.sound.resonance(this.resonance.chain - 1);
      const star = this.fx.stars[this.lit];
      for (const i of this.stage.required) {
        const p = this.planets[i];
        p.crystal.getWorldPosition(v1).addScaledVector(p.crystalDir, 1.75);
        this.fx.beam(v1.clone(), star.mesh.position, p.color);
      }
      if (this.resonance.done) this.lightStar();
      else this.hud.toast(`Accord ${this.resonance.chain} sur ${this.stage.count}`);
    }
  }

  lightStar() {
    const n = this.lit + 1;
    this.fx.setLit(n);
    this.radius = Math.max(HOLE.start, this.radius - HOLE.relief);
    this.setStage(n);
    if (this.stage) this.hud.toast('Une étoile se rallume. Le trou noir recule.', 4200);
    else {
      this.over = 'win';
      this.stopRecording(true);
      setTimeout(() => this.over === 'win' && this.onEnd('win'), 4200);
      this.hud.toast('Les trois étoiles brillent', 4000);
    }
  }

  // ---------- échos ----------
  toggleRecording() {
    if (this.recording) return this.stopRecording();
    if (this.flight) return undefined;
    if (isJammed(this.stage, this.at, this.planet.orbit)) {
      this.sound.wrong();
      return this.hud.toast('Enregistrement brouillé : sors la planète de la zone dorée');
    }
    this.dissolve(this.at);
    this.planet.charge = 1; // sinon l'ancien écho pourrait bloquer notre première frappe
    this.recording = new Recording(this.at);
    this.sound.record(true);
    return undefined;
  }

  stopRecording(discard = false) {
    const rec = this.recording;
    this.recording = null;
    if (!rec || discard) return;
    if (rec.t < MIN_RECORDING) { this.hud.toast('Trop court : enregistre au moins une seconde', 1600); return; }
    const i = rec.planet;
    this.echoes[i] = new Echo(rec);
    this.ghosts[i] = new Guardian('echo', PLANETS[i].color);
    this.scene.add(this.ghosts[i].group);
    this.planets[i].charge = 1;
    this.echoCount++;
    this.sound.record(false);
    this.hud.toast(rec.strikes.length ? 'Ton écho prend vie' : 'Écho créé, mais il ne frappe aucun cristal', 1800);
  }

  dissolve(i) {
    if (!this.echoes[i]) return;
    const g = this.ghosts[i];
    this.fx.burst(g.group.position, this.planets[i].color, 40, 2.5);
    g.dispose();
    this.echoes[i] = this.ghosts[i] = null;
  }

  sync() {
    if (!this.echoes.some(Boolean)) return;
    this.echoes.forEach((e) => { if (e) e.phase = 0; });
    const broke = this.resonance?.breakChain();
    this.hud.toast(broke ? 'Échos relancés : la chaîne repart de zéro' : 'Tous les échos repartent ensemble', 1600);
    this.sound.record(true);
  }

  paradox(i) {
    const p = this.planets[i];
    const from = this.echoes[i].pose();
    this.dissolve(i);
    p.shadow?.model.dispose();
    const model = new Guardian('shadow', '#ff2233');
    this.scene.add(model.group);
    p.shadow = { model, dir: new THREE.Vector3(...from.dir).normalize(), head: new THREE.Vector3(...from.head), life: 25, wait: 1.3 };
    p.worldPoint(p.shadow.dir, 0.8, v1);
    this.fx.burst(v1, RED, 120, 6, 1.5);
    this.shake = 0.6;
    this.sound.paradox();
    this.hud.toast('Paradoxe ! Tu as volé la frappe de ton écho. Fuis l’ombre.', 3400);
  }

  updateShadow(p, i, dt, dl) {
    const s = p.shadow;
    s.life -= dl;
    s.wait -= dl;
    const target = i === this.at && !this.flight ? this.dir : p.crystalDir;
    const angle = s.dir.angleTo(target);
    let speed = 0;
    if (s.wait < 0 && angle > 0.03) {
      speed = 6.6; // en temps local : plus la planète est lente, plus elle est facile à fuir
      v1.crossVectors(s.dir, target).normalize();
      if (v1.lengthSq() > 0.5) {
        q1.setFromAxisAngle(v1, Math.min(angle, (speed * dl) / p.R));
        s.dir.applyQuaternion(q1).normalize();
        s.head.crossVectors(v1, s.dir);
      }
    }
    p.worldPoint(s.dir, 0, v2);
    s.model.place(v2, s.dir, s.head);
    s.model.animate(dl, this.time, { speed, alpha: clamp(s.life, 0, 1) });
    if (Math.random() < dt * 40) this.fx.burst(v2.addScaledVector(s.dir, 0.7), RED, 1, 1.2, 0.8);
    if (s.wait < 0 && i === this.at && !this.flight && this.h < 1.1 && s.dir.angleTo(this.dir) * p.R < 0.75) {
      this.stopRecording(true);
      this.resonance?.breakChain();
      this.radius += 1;
      this.shake = 1;
      this.sound.hurt();
      this.hud.toast('L’ombre t’a rattrapé : le trou noir grandit', 2600);
      this.launch((i + 1) % 3, true);
      s.life = 0;
    }
    if (s.life <= 0) { s.model.dispose(); p.shadow = null; }
  }

  // ---------- mouvement ----------
  launch(to, forced = false) {
    if (this.flight) return;
    if (to === this.at) { if (!forced) this.hud.toast('Choisis une autre planète avec 1, 2 ou 3', 1500); return; }
    this.stopRecording();
    const p = this.planet;
    this.flight = { from: this.at, up: this.dir.clone(), dir: this.dir.clone(), h: this.h, to, t: 0, span: 2.3, vel: new THREE.Vector3(), last: null };
    p.worldPoint(this.dir, 0.3, v1);
    this.fx.burst(v1, p.color, 90, 6, 1.2);
    this.sound.launch();
    this.shake = 0.4;
  }

  updateFlight(dt) {
    const f = this.flight;
    f.t = Math.min(1, f.t + dt / f.span);
    const a = this.planets[f.from];
    const b = this.planets[f.to];
    const p0 = a.worldPoint(f.dir, f.h, new THREE.Vector3());
    const p3 = b.worldPoint(b.landingDir, 0, new THREE.Vector3());
    const reach = p0.distanceTo(p3) * 0.42;
    const p1 = v1.copy(p0).addScaledVector(f.dir, reach);
    const p2 = v2.copy(p3).addScaledVector(b.landingDir, reach);
    const s = f.t * f.t * (3 - 2 * f.t) * 0.6 + f.t * 0.4;
    const m = 1 - s;
    const pos = p0.multiplyScalar(m * m * m).addScaledVector(p1, 3 * m * m * s).addScaledVector(p2, 3 * m * s * s).addScaledVector(p3, s * s * s);
    if (f.last) f.vel.copy(pos).sub(f.last).divideScalar(Math.max(dt, 1e-4));
    f.last = pos;
    f.up = v3.copy(f.dir).lerp(b.landingDir, s).normalize().clone();
    // on regarde la trajectoire, puis le cristal d'arrivée
    const aim = f.t < 0.55 ? v1.copy(f.vel) : v1.copy(b.crystalDir).addScaledVector(b.landingDir, -b.crystalDir.dot(b.landingDir));
    if (aim.lengthSq() > 0.01) this.camFwd.lerp(aim.normalize(), Math.min(1, dt * 5)).normalize();
    this.fx.burst(pos, this.guardianTrail ??= new THREE.Color('#ffc56b'), 2, 0.8, 0.9);
    this.pos = pos;
    if (f.t >= 1) {
      this.landOn(f.to);
      this.flight = null;
      this.selected = this.selected === f.to ? f.from : this.selected;
      this.fx.burst(pos, b.color, 70, 5);
      this.sound.land();
      this.shake = 0.35;
    }
  }

  updateWalk(dt) {
    const p = this.planet;
    const { x, z } = this.input.axis();
    const right = v1.crossVectors(this.camFwd, this.dir).normalize();
    const move = v2.copy(this.camFwd).multiplyScalar(z).addScaledVector(right, x);
    const want = move.lengthSq() > 0 ? (this.input.has('ShiftLeft', 'ShiftRight') ? 8.5 : 5.6) : 0;
    this.speed += (want - this.speed) * Math.min(1, dt * 12);
    if (want) this.head.lerp(move.normalize(), Math.min(1, dt * 13)).normalize();
    if (this.speed > 0.05) {
      const axis = v3.crossVectors(this.dir, this.head).normalize();
      q1.setFromAxisAngle(axis, (this.speed * dt) / p.R);
      this.dir.applyQuaternion(q1).normalize();
      this.head.applyQuaternion(q1);
      this.camFwd.applyQuaternion(q1);
    }
    // le socle du cristal est solide
    const min = 1.15 / p.R;
    if (this.dir.angleTo(p.crystalDir) < min) {
      const axis = v3.crossVectors(p.crystalDir, this.dir);
      if (axis.lengthSq() < 1e-8) axis.crossVectors(p.crystalDir, this.head);
      this.dir.copy(p.crystalDir).applyQuaternion(q1.setFromAxisAngle(axis.normalize(), min));
    }
    if (this.h > 0 || this.vy > 0) {
      this.vy -= 15 * dt;
      this.h += this.vy * dt;
      if (this.h <= 0) { this.h = 0; this.vy = 0; }
    }
    this.head.addScaledVector(this.dir, -this.head.dot(this.dir)).normalize();
    this.camFwd.addScaledVector(this.dir, -this.camFwd.dot(this.dir)).normalize();
    this.pos = p.worldPoint(this.dir, this.h, new THREE.Vector3());
  }

  updateCamera(dt, look) {
    const f = this.flight;
    const up = f ? f.up : this.dir;
    this.camUp.lerp(up, 1 - Math.exp(-dt * (f ? 6 : 14))).normalize();
    this.camFwd.applyAxisAngle(this.camUp, -look.x * 0.0024);
    this.pitch = clamp(this.pitch + look.y * 0.002, -0.12, 1.25);
    const fwd = v1.copy(this.camFwd).addScaledVector(this.camUp, -this.camFwd.dot(this.camUp)).normalize();
    this.dist += ((f ? 9.5 : 6) - this.dist) * Math.min(1, dt * 3);
    const eye = this.camera.position.copy(this.pos)
      .addScaledVector(this.camUp, 1.35 + Math.sin(this.pitch) * this.dist)
      .addScaledVector(fwd, -Math.cos(this.pitch) * this.dist);
    // jamais sous le relief
    for (const p of this.planets) {
      const d = v2.copy(eye).sub(p.group.position);
      const r = d.length();
      if (r > p.R + 3) continue;
      const g = p.ground(d.divideScalar(r)) + 0.35;
      if (r < g) eye.addScaledVector(d, g - r);
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    if (this.shake) eye.addScaledVector(v2.randomDirection(), this.shake * this.shake * 0.35);
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(v2.copy(this.pos).addScaledVector(this.camUp, 2.15).addScaledVector(fwd, 1.5));
    const fov = 60 + (f ? Math.sin(f.t * Math.PI) * 22 : clamp((this.speed - 5.6) * 1.6, 0, 5));
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  // ---------- boucle ----------
  update(dt) {
    this.time += dt;
    this.clock += dt;
    const { actions, look, wheel } = this.input.take();
    for (const a of actions) this.act(a);

    const keys = (this.input.has('ArrowUp') ? 1 : 0) - (this.input.has('ArrowDown') ? 1 : 0);
    if (wheel || keys) {
      const p = this.planets[this.selected];
      const span = p.def.max - p.def.min;
      // la molette donne des crans fins, les flèches un mouvement continu
      p.target = clamp(p.target - wheel * span * 0.02 + keys * dt * span * 0.3, p.def.min, p.def.max);
      this.movedOrbit = true;
    }

    const frozen = !this.stage || this.resonance.chain > 0;
    if (!frozen) this.radius += HOLE.growth * dt;

    const dangers = this.planets.map((p) => clamp((this.radius - HOLE.start * 0.8) / (p.orbit - p.R * 0.5 - HOLE.start * 0.8), 0, 1));
    this.sinceStrike += dt;
    if (this.flight) this.updateFlight(dt);
    else this.updateWalk(dt);

    this.planets.forEach((p, i) => {
      p.updateOrbit(dt);
      p.rate = timeRate(p.orbit, this.radius);
      const dl = dt * p.rate;
      const active = !this.stage || (this.stage.required.includes(i) && inBand(this.stage, i, p.orbit));
      p.uniforms.uFeet.value.set(0, -999, 0);
      if (i === this.at && !this.flight) p.uniforms.uFeet.value.copy(this.dir).multiplyScalar(p.ground(this.dir) + this.h);
      p.update(dt, dl, active, clamp((dangers[i] - 0.7) / 0.3, 0, 1));
      p.setDetail(i === this.at || i === this.flight?.to, this.density, this.shadows);
      p.ring.material.opacity = this.selected === i ? 0.42 : 0.1;

      if (this.recording?.planet === i && !this.flight) {
        const full = this.recording.push(dl, { dir: this.dir.toArray(), head: this.head.toArray(), h: this.h, speed: this.speed });
        if (full) this.stopRecording();
      }
      if (p.shadow) this.updateShadow(p, i, dt, dl);
      const e = this.echoes[i];
      if (!e) return;
      let hits = e.advance(dl);
      while (hits-- > 0) {
        if (p.charge < 1 && p.lastBy === 'player') { this.paradox(i); return; }
        this.ring(i, 'echo');
        if (this.over) break;
      }
      const pose = e.pose();
      const dir = new THREE.Vector3(...pose.dir).normalize();
      this.ghosts[i].place(p.worldPoint(dir, pose.h, v1), dir, v2.set(...pose.head));
      this.ghosts[i].animate(dl, this.time, { speed: pose.speed, h: pose.h, strike: e.sinceStrike, alpha: e.presence() });
    });
    if (this.resonance) this.judge(this.resonance.update(this.clock));

    // la planète peut avoir bougé sous les pieds du joueur
    if (!this.flight) this.pos = this.planet.worldPoint(this.dir, this.h, new THREE.Vector3());
    const up = this.flight ? this.flight.up : this.dir;
    const head = this.flight ? (this.flight.vel.lengthSq() > 1 ? this.flight.vel : this.camFwd) : this.head;
    this.guardian.place(this.pos, up, head);
    this.guardian.animate(dt, this.time, { speed: this.speed, h: this.flight ? 1 : this.h, strike: this.sinceStrike });
    this.lantern.position.copy(this.pos).addScaledVector(up, 1.8);
    this.updateCamera(dt, look);
    this.fx.update(dt, this.time);
    this.flash = Math.max(0, this.flash - dt * 1.1);
    this.pulse = Math.max(0, this.pulse - dt * 0.5);
    this.sound.setRate(this.planet.rate);

    const eaten = this.planets.find((p) => isSwallowed(p.orbit, p.R, this.radius));
    if (eaten && !this.over) {
      this.over = 'lose';
      this.sound.paradox();
      this.onEnd('lose', eaten.def.name);
    }

    const worst = dangers.indexOf(Math.max(...dangers));
    this.hud.update({
      planets: this.planets, echoes: this.echoes, stage: this.stage, selected: this.selected,
      here: this.flight ? -1 : this.at, chain: this.resonance?.chain ?? 0, recording: this.recording,
      danger: dangers[worst], threat: PLANETS[worst].name, frozen,
      hint: this.hint(), prompt: this.prompt(),
    });
  }

  prompt() {
    if (this.flight || !this.nearCrystal()) return '';
    if (this.echoes[this.at]?.strikes.length) return 'Ton écho frappe ici. Le devancer crée un paradoxe (X : le dissoudre)';
    return this.planet.charge < 1 ? 'Le cristal se recharge' : 'E : frapper le cristal';
  }

  hint() {
    const e = this.echoes;
    const rec = this.recording;
    if (this.flight) return '';
    if (this.lit === 0) {
      const here = this.at;
      const other = here === 1 ? 2 : 1;
      if (here === 0) return 'Cendre dort encore. Appuie sur 2, puis F pour rejoindre Sève.';
      if (rec) return rec.strikes.length ? 'Appuie sur R pour donner vie à ton écho.' : 'Rejoins le cristal et frappe-le avec E.';
      if (e[other]?.strikes.length) {
        return this.nearCrystal()
          ? `Regarde la ligne ${PLANETS[other].name} en bas : frappe quand son trait touche la barre blanche.`
          : 'Ton écho travaille sur l’autre planète. Rejoins ce cristal-ci.';
      }
      if (e[here]?.strikes.length) return `Ton écho frappe en boucle. Appuie sur ${other + 1}, puis F pour rejoindre ${PLANETS[other].name}.`;
      return this.nearCrystal() ? 'Appuie sur R pour enregistrer tes gestes.' : 'Marche jusqu’au cristal lumineux.';
    }
    if (this.lit === 1) {
      const n = e.filter((x) => x?.strikes.length).length;
      if (n < 2) return 'Il te faut deux échos qui frappent, puis toi sur la troisième planète.';
      return 'Aligne les deux échos : change une orbite avec la molette, ou relance-les avec T.';
    }
    if (this.lit === 2) {
      const live = [0, 1, 2].filter((i) => e[i]?.strikes.length);
      if (live.length < 2) return 'Enregistre hors des zones dorées. Une boucle courte est plus simple à accorder.';
      const out = [0, 2].find((i) => !inBand(this.stage, i, this.planets[i].orbit));
      if (out !== undefined) return `Amène ${PLANETS[out].name} dans sa zone dorée : son écho changera de vitesse.`;
      return 'Règle les orbites jusqu’à ce que les boucles aient la même durée, puis complète l’accord.';
    }
    return '';
  }
}
