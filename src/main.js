import '@fontsource/marcellus/latin-400.css';
import '@fontsource-variable/saira/wdth.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { BlackHole } from './world/blackhole.js';
import { Game } from './game.js';
import { Hud, clockText } from './hud.js';
import { COUNTS, DIFFICULTIES, createLevel } from './core/stages.js';
import { Input } from './input.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s);
const debug = new URLSearchParams(location.search).has('debug');
const canvas = $('#view');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
} catch (e) {
  $('#lead').textContent = 'HORIZON a besoin de WebGL 2. Active l’accélération matérielle du navigateur, puis recharge la page.';
  $('#play').hidden = true;
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
scene.add(new THREE.HemisphereLight('#8fa4ff', '#2b1a2e', 0.62));
const rim = new THREE.DirectionalLight('#7f9dff', 0.55);
rim.position.set(-0.4, 1, -0.7);
scene.add(rim);

const hole = new BlackHole(scene);
const input = new Input(canvas);
const hud = new Hud();
const sound = new Sound();
const game = new Game(scene, camera, input, hud, sound);

const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.24, 0.45, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSlow: { value: 0 }, uFlash: { value: 0 }, uShake: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }',
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uSlow,uFlash,uShake,uTime;
    void main(){
      vec2 c=vUv-.5; float r2=dot(c,c);
      vec2 o=c*r2*(.006+uSlow*.02+uFlash*.05+uShake*.06);
      vec3 col=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b);
      // temps lent = lumière décalée vers le rouge
      float l=dot(col,vec3(.3,.59,.11));
      col=mix(col,mix(vec3(l),col,.8)*vec3(1.13,.95,.83),uSlow);
      col+=vec3(1.,.86,.6)*uFlash*uFlash*.1;
      col*=1.-smoothstep(.16,.62,r2)*.62;
      col+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
      gl_FragColor=vec4(col,1.);
    }`,
});
composer.addPass(grade);

// ---------- qualité ----------
const LEVELS = [
  { name: 'low', dpr: 0.75, hole: 0.45, steps: 75, samples: 0, bloom: 0.5, grass: 0.45, shadows: true },
  { name: 'medium', dpr: 1, hole: 0.5, steps: 95, samples: 2, bloom: 0.5, grass: 0.75, shadows: true },
  { name: 'high', dpr: 1.75, hole: 0.7, steps: 130, samples: 4, bloom: 1, grass: 1, shadows: true },
];
let level = 2;
let auto = true;
function resize() {
  const q = LEVELS[level];
  const dpr = Math.min(devicePixelRatio, q.dpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(dpr);
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    if (rt.samples !== q.samples) { rt.samples = q.samples; rt.dispose(); }
  }
  composer.setSize(innerWidth, innerHeight);
  bloom.setSize(innerWidth * dpr * q.bloom, innerHeight * dpr * q.bloom);
  game.density = q.grass;
  game.shadows = q.shadows;
  hole.setQuality(q.hole, q.steps);
  hole.setSize(innerWidth * dpr, innerHeight * dpr);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
$('#quality').addEventListener('change', (e) => {
  auto = e.target.value === 'auto';
  level = auto ? 2 : LEVELS.findIndex((l) => l.name === e.target.value);
  slow = 0;
  resize();
});
resize();

let slow = 0;
function adapt(dt) {
  if (!auto || !level) return;
  // moins de 42 i/s pendant 2 s cumulées : on descend d'un cran
  slow = dt > 1 / 42 ? slow + dt : Math.max(0, slow - dt * 0.5);
  if (slow > 2) { slow = 0; level--; resize(); }
}

// ---------- menus ----------
let playing = false;
let started = false; // une partie est en cours derrière le menu
let mode = 'menu'; // 'menu' | 'pause' | 'end'
const overlay = $('#overlay');
const STORE = 'horizon';
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { return {}; } })();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* navigation privée */ } };
const choice = {
  count: COUNTS.includes(saved.count) ? saved.count : 3,
  difficulty: Object.hasOwn(DIFFICULTIES, saved.difficulty ?? '') ? saved.difficulty : 'easy',
};
const best = () => saved.best?.[`${choice.count}-${choice.difficulty}`];

function describe() {
  const time = best();
  $('#about').innerHTML = `${DIFFICULTIES[choice.difficulty].about}${time ? `<b>Ton record : ${clockText(Number(time))}</b>` : ''}`;
}
$('#counts').innerHTML = COUNTS.map((n) => `<label><input type="radio" name="count" value="${n}" ${n === choice.count ? 'checked' : ''}>
  <span><div class="orbs">${createLevel(n).planets.map((p) => `<i style="--c:${p.color}"></i>`).join('')}</div>${n}</span></label>`).join('');
$('#levels').innerHTML = Object.entries(DIFFICULTIES).map(([id, d]) => `<label><input type="radio" name="difficulty" value="${id}" ${id === choice.difficulty ? 'checked' : ''}>
  <span>${d.name}</span></label>`).join('');
$('#setup').addEventListener('submit', (e) => e.preventDefault());
$('#setup').addEventListener('change', (e) => {
  choice[e.target.name] = e.target.name === 'count' ? Number(e.target.value) : e.target.value;
  Object.assign(saved, choice);
  save();
  describe();
  // le décor derrière le menu montre tout de suite le système choisi
  if (mode === 'menu') game.configure(choice.count, choice.difficulty);
});

function show(next, title, text, button) {
  mode = next;
  playing = false;
  input.enabled = false;
  input.reset();
  document.exitPointerLock?.();
  $('.panel h1').textContent = title;
  $('#lead').textContent = text;
  $('#play').textContent = button;
  $('#setup').hidden = next === 'pause';
  $('#menu').hidden = next === 'menu';
  $('#help').open = next === 'pause';
  overlay.hidden = false;
  describe();
  if (next !== 'menu') $('#play').focus({ preventScroll: true });
}
function menu() {
  started = false;
  $('#hud').hidden = true;
  game.configure(choice.count, choice.difficulty);
  show('menu', 'HORIZON', 'Trois étoiles se sont éteintes autour d’un trou noir. Fais sonner les cristaux des planètes en même temps pour les rallumer. Tu es seul : joue avec tes propres échos.', 'Commencer');
}
const pause = () => show('pause', 'Pause', `${game.level.count} planètes, difficulté ${game.level.rules.name.toLowerCase()}. Le temps attend, pour une fois.`, 'Reprendre');
function play() {
  if (mode !== 'pause') game.configure(choice.count, choice.difficulty);
  overlay.hidden = true;
  $('#hud').hidden = false;
  document.activeElement?.blur();
  input.reset();
  input.enabled = true;
  playing = started = true;
  camera.clearViewOffset();
  sound.start();
  if (!debug) input.lock();
}
$('#play').addEventListener('click', play);
$('#menu').addEventListener('click', menu);
document.addEventListener('pointerlockchange', () => { if (!input.locked && playing && !debug) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && playing) pause(); });
game.onHelp = pause;
game.onEnd = (how, name) => {
  if (how === 'lose') return show('end', 'Englouti', `Le trou noir a avalé ${name}. Quand l’anneau du planétaire rougit, éloigne la planète menacée.`, 'Recommencer');
  const key = `${game.level.count}-${game.level.difficulty}`;
  const old = saved.best?.[key];
  const record = !old || game.clock < old;
  if (record) { saved.best = { ...saved.best, [key]: game.clock }; save(); }
  return show('end', 'Aube', `Les trois étoiles brillent de nouveau, en ${clockText(game.clock)} et ${game.echoCount} échos.${record ? ' C’est ton meilleur temps !' : ''}`, 'Rejouer');
};

// ---------- boucle ----------
let last = performance.now();
let menuTime = 0;
function menuCamera(dt) {
  menuTime += dt;
  const a = Math.sin(menuTime * 0.05) * 0.22;
  const far = game.level.count > 4 ? 178 : 142;
  camera.position.set(Math.cos(a) * far, far * 0.33 + Math.sin(menuTime * 0.1) * 5, Math.sin(a) * far);
  camera.up.set(0, 1, 0);
  camera.fov = 48;
  // décale la scène à droite du texte
  camera.setViewOffset(innerWidth, innerHeight, innerWidth > 900 ? -innerWidth * 0.2 : 0, 0, innerWidth, innerHeight);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  for (const p of game.planets) p.update(dt, dt * 0.7, true, 0);
  game.fx.update(dt, game.time += dt);
}
function frame(now) {
  const raw = Math.min(0.25, (now - last) / 1000);
  last = now;
  const dt = Math.min(raw, 0.05);
  if (playing) {
    game.update(dt);
    adapt(raw);
  } else if (!started) menuCamera(dt);
  render(dt);
  requestAnimationFrame(frame);
}
function render(dt) {
  hole.render(renderer, camera, game.radius, game.time, game.pulse);
  const u = grade.uniforms;
  const slowness = started ? Math.max(0, Math.min(1, (0.62 - game.planet.rate) / 0.35)) : 0;
  u.uSlow.value += (slowness - u.uSlow.value) * Math.min(1, dt * 2);
  u.uFlash.value = game.flash;
  u.uShake.value = game.shake;
  u.uTime.value = game.time;
  composer.render(dt);
}
menu();
requestAnimationFrame(frame);

// outils de test, uniquement avec ?debug
if (debug) window.HORIZON = { game, renderer, hole, composer, bloom, get level() { return LEVELS[level].name; } };
