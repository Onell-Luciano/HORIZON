import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const UP = new THREE.Vector3(0, 1, 0);

const NOISE_GLSL = /* glsl */ `
float ph(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float pn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
 return mix(mix(mix(ph(i),ph(i+vec3(1,0,0)),f.x),mix(ph(i+vec3(0,1,0)),ph(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(ph(i+vec3(0,0,1)),ph(i+vec3(1,0,1)),f.x),mix(ph(i+vec3(0,1,1)),ph(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

const THEMES = {
  cendre: { low: '#2a1512', mid: '#3a2c2c', high: '#6b5450', amp: 0.75, freq: 1.9, lava: 1, atmo: '#ff5a24', rock: '#33272a', sun: '#ffb27a' },
  seve: { low: '#0c3b3f', mid: '#1f6b4c', high: '#a2b45e', amp: 0.6, freq: 1.35, lava: 0, atmo: '#35ffc0', rock: '#4c5f58', sun: '#ffd3a6' },
  givre: { low: '#39568c', mid: '#8fb0d8', high: '#eef5ff', amp: 0.7, freq: 1.7, lava: 0, atmo: '#6f9cff', rock: '#9db4d6', sun: '#dbe6ff', rough: 0.38 },
  spore: { low: '#1c1238', mid: '#4a2560', high: '#96508a', amp: 0.65, freq: 1.5, lava: 0, atmo: '#e85cff', rock: '#4b3a63', sun: '#ffd0c4' },
  soufre: { low: '#4a3a12', mid: '#8f7a24', high: '#e2d27a', amp: 0.5, freq: 1.15, lava: 0, atmo: '#c8d83a', rock: '#6d6233', sun: '#ffe2b0' },
};

export class Planet {
  constructor(def, scene) {
    this.def = def;
    this.id = def.id;
    this.R = def.radius;
    this.orbit = def.start;
    this.target = def.start;
    this.localTime = 0;
    this.rate = 1;
    this.charge = 1;
    this.theme = THEMES[def.id];
    this.color = new THREE.Color(def.color);
    this.random = rng(1000 + def.seed * 77);
    this.noise = new SimplexNoise({ random: this.random });

    const az = THREE.MathUtils.degToRad(def.azimuth);
    this.axis = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    this.sunDir = this.axis.clone().negate();
    const tangent = new THREE.Vector3().crossVectors(UP, this.sunDir);
    this.crystalDir = this.sunDir.clone().multiplyScalar(0.3).addScaledVector(UP, 0.95).normalize();
    // en marchant vers le cristal, on voit le trou noir se lever derrière lui
    this.landingDir = this.sunDir.clone().multiplyScalar(-0.58).addScaledVector(tangent, 0.2).addScaledVector(UP, 0.8).normalize();

    this.group = new THREE.Group();
    scene.add(this.group);
    this.uniforms = {
      uTime: { value: 0 }, uSun: { value: this.sunDir }, uCrystal: { value: this.crystalDir },
      uWave: { value: 9 }, uWaveColor: { value: this.color.clone() }, uFeet: { value: new THREE.Vector3(0, -999, 0) },
      uDanger: { value: 0 },
    };
    this.buildSurface();
    this.buildFlora();
    this.buildCrystal();
    this.buildAir();

    this.light = new THREE.SpotLight(this.theme.sun, 5.2, 0, 0.3, 0.25, 0);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.04;
    this.light.target = this.group;
    scene.add(this.light);

    const pts = Array.from({ length: 257 }, (_, i) => {
      const a = (i / 256) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    });
    this.ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: this.color, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    scene.add(this.ring);
    this.updateOrbit(0);
  }

  /** Rayon du sol dans la direction donnée (unitaire). */
  ground(d) {
    const { amp, freq, lava } = this.theme;
    const n = this.noise;
    const f = freq;
    let v = n.noise3d(d.x * f, d.y * f, d.z * f) * 0.62
      + n.noise3d(d.x * f * 2.2 + 9, d.y * f * 2.2, d.z * f * 2.2) * 0.26
      + n.noise3d(d.x * f * 5 + 3, d.y * f * 5, d.z * f * 5) * 0.08;
    if (lava) v = 0.35 - Math.abs(v) * 1.5;
    const flat = Math.max(smooth(0.9, 0.975, d.dot(this.crystalDir)), smooth(0.95, 0.99, d.dot(this.landingDir)));
    return this.R + amp * v * (1 - flat);
  }

  buildSurface() {
    let geo = new THREE.IcosahedronGeometry(1, 56);
    geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    geo = mergeVertices(geo, 1e-4);
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    const [low, mid, high] = ['low', 'mid', 'high'].map((k) => new THREE.Color(this.theme[k]));
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const g = this.ground(v);
      const e = (g - this.R) / this.theme.amp;
      if (e < 0) c.lerpColors(mid, low, smooth(0, 0.6, -e));
      else c.lerpColors(mid, high, smooth(0, 0.6, e));
      c.toArray(colors, i * 3);
      v.multiplyScalar(g);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: this.theme.rough ?? 0.92 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal=position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vLocal; uniform float uTime,uWave,uDanger; uniform vec3 uCrystal,uWaveColor; ${NOISE_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float grain=pn(vLocal*3.)*.5+pn(vLocal*9.)*.3+pn(vLocal*26.)*.2;
          diffuseColor.rgb*=.55+grain*.95;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 lq=vLocal*.62+vec3(pn(vLocal*1.7),pn(vLocal*1.7+5.),pn(vLocal*1.7+9.))*.8;
          float crack=1.-smoothstep(.0,.055,abs(pn(lq)-.5));
          float glow=1.-smoothstep(.0,.2,abs(pn(lq)-.5));
          float hot=${this.theme.lava ? '1.' : 'uDanger'};
          float throb=.65+.35*sin(uTime*1.3+pn(vLocal)*9.);
          totalEmissiveRadiance+=hot*throb*(vec3(1.,.27,.04)*crack*3.2+vec3(.5,.05,.01)*glow*.35);
          float wa=acos(clamp(dot(normalize(vLocal),uCrystal),-1.,1.));
          float wv=exp(-pow((wa-uWave)*7.,2.))*smoothstep(3.2,.3,uWave);
          totalEmissiveRadiance+=uWaveColor*wv*1.8;`);
    };
    mat.customProgramCacheKey = () => `planet-${this.theme.lava}`;
    this.surface = new THREE.Mesh(geo, mat);
    this.surface.castShadow = true;
    this.surface.receiveShadow = true;
    this.group.add(this.surface);
  }

  randomDir(out, clear = 0.965) {
    const r = this.random;
    do {
      out.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    } while (out.lengthSq() > 1 || out.lengthSq() < 0.01 || out.normalize().dot(this.crystalDir) > clear);
    return out;
  }

  scatter(mesh, count, { clear, scale, sink = 0, tilt = 0.2, accept }) {
    const d = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const s = new THREE.Vector3();
    let n = 0;
    for (let tries = 0; n < count && tries < count * 6; tries++) {
      this.randomDir(d, clear);
      const g = this.ground(d);
      if (accept && !accept(d, (g - this.R) / this.theme.amp)) continue;
      q.setFromUnitVectors(UP, d);
      q2.setFromEuler(new THREE.Euler((this.random() - 0.5) * tilt, this.random() * 6.28, (this.random() - 0.5) * tilt));
      pos.copy(d).multiplyScalar(g - sink);
      scale(s, this.random);
      m.compose(pos, q.multiply(q2), s);
      mesh.setMatrixAt(n++, m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
    return mesh;
  }

  buildFlora() {
    const rock = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({ color: this.theme.rock, roughness: 0.85, flatShading: true }),
      70,
    );
    rock.castShadow = rock.receiveShadow = true;
    this.scatter(rock, 70, {
      clear: 0.93, sink: 0.05, tilt: 2, scale: (s, r) => { const k = 0.35 + r() * r() * 1.5; s.set(k, k * (0.6 + r() * 0.6), k); },
    });

    if (this.id === 'seve') this.buildGrass(24000, '#07342c', '#3fe0a0', '#b4ffd0', 0.62);
    if (this.id === 'cendre') this.buildGrass(3800, '#160a08', '#5a1c10', '#ff6a24', 0.42, 0.055);
    if (this.id === 'spore') this.buildMushrooms();
    if (this.id === 'soufre') this.buildColumns();
    if (this.id === 'givre') {
      this.buildGrass(4200, '#2a4a86', '#a7c8ff', '#e6f3ff', 0.32, 0.05);
      const ice = new THREE.InstancedMesh(
        new THREE.ConeGeometry(0.16, 1.3, 6, 1).translate(0, 0.55, 0),
        new THREE.MeshPhysicalMaterial({
          color: '#a9ccff', roughness: 0.12, clearcoat: 1, flatShading: true, emissive: '#1b3f96', emissiveIntensity: 0.55,
        }), 210,
      );
      ice.castShadow = true;
      this.scatter(ice, 210, {
        clear: 0.9, tilt: 0.8, sink: 0.1,
        accept: (d) => this.noise.noise3d(d.x * 2.4 + 40, d.y * 2.4, d.z * 2.4) > 0.22,
        scale: (s, r) => { const k = 0.35 + r() * 1.1; s.set(k, k * (0.7 + r()), k); },
      });
    }
  }

  buildMushrooms() {
    this.buildGrass(9000, '#170b2c', '#7a3a9c', '#ffa6ee', 0.4, 0.06);
    const n = 170;
    const stem = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.055, 0.1, 0.9, 8, 3).translate(0, 0.42, 0),
      new THREE.MeshStandardMaterial({ color: '#d9c3e6', roughness: 0.7 }), n,
    );
    const profile = [[0.001, 1.13], [0.17, 1.1], [0.33, 0.98], [0.42, 0.8], [0.36, 0.79], [0.12, 0.85], [0.001, 0.86]]
      .map(([x, y]) => new THREE.Vector2(x, y)).reverse();
    const cap = new THREE.InstancedMesh(
      new THREE.LatheGeometry(profile, 20),
      new THREE.MeshStandardMaterial({ color: '#c2408f', roughness: 0.35, emissive: '#ff4fc4', emissiveIntensity: 0.5, side: THREE.DoubleSide }), n,
    );
    stem.castShadow = cap.castShadow = true;
    this.scatter(stem, n, {
      clear: 0.9, tilt: 0.5, sink: 0.05,
      accept: (d) => this.noise.noise3d(d.x * 2.2 + 20, d.y * 2.2, d.z * 2.2) > -0.05,
      scale: (v, r) => { const k = 0.35 + r() ** 3 * 2; v.set(k, k * (0.8 + r() * 0.6), k); },
    });
    cap.instanceMatrix = stem.instanceMatrix;
    cap.count = stem.count;
    this.group.add(cap);
  }

  buildColumns() {
    this.buildGrass(5200, '#2c240a', '#8d8a2a', '#f4ff8a', 0.42, 0.045);
    const n = 330;
    const col = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.21, 0.23, 1, 6, 1).translate(0, 0.35, 0),
      new THREE.MeshStandardMaterial({ color: '#b9a23c', roughness: 0.6, flatShading: true, emissive: '#3b3a06', emissiveIntensity: 0.5 }), n,
    );
    col.castShadow = col.receiveShadow = true;
    this.scatter(col, n, {
      clear: 0.9, tilt: 0.1, sink: 0.15,
      accept: (d) => this.noise.noise3d(d.x * 2.6 + 60, d.y * 2.6, d.z * 2.6) > 0.3,
      scale: (v, r) => { const k = 0.8 + r() * 0.5; v.set(k, 0.4 + r() ** 2 * 2.1, k); },
    });
  }

  buildGrass(count, base, mid, tip, height, width = 0.075) {
    const geo = new THREE.PlaneGeometry(width, height, 1, 4).translate(0, height / 2, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - (p.getY(i) / height) * 0.92));
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        ...this.uniforms, uBase: { value: new THREE.Color(base) }, uMid: { value: new THREE.Color(mid) },
        uTip: { value: new THREE.Color(tip) }, uH: { value: height },
      },
      vertexShader: /* glsl */ `
        varying float vK, vSun, vWaveK, vRnd;
        uniform float uTime,uH,uWave; uniform vec3 uSun,uFeet,uCrystal;
        void main(){
          float k=position.y/uH; vK=k;
          vec3 root=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
          vec3 up=normalize(root);
          vRnd=fract(sin(dot(root,vec3(12.9,78.2,37.7)))*43758.5);
          vec3 pos=(instanceMatrix*vec4(position,1.)).xyz;
          // uTime est le temps local : le vent ralentit avec la planète
          float w=sin(uTime*2.1+root.x*1.3+root.z*1.1)+.5*sin(uTime*4.3+root.y*3.+vRnd*6.);
          vec3 side=normalize(cross(up,vec3(.31,.2,.93)));
          pos+=side*w*k*k*uH*.22;
          vec3 away=root-uFeet; float fd=length(away);
          float push=(1.-smoothstep(.15,.95,fd))*k;
          pos+=(normalize(away+.001)*.42-up*.25)*push*uH*1.3;
          float a=acos(clamp(dot(up,uCrystal),-1.,1.));
          vWaveK=exp(-pow((a-uWave)*5.,2.))*smoothstep(3.2,.3,uWave);
          pos+=up*vWaveK*k*uH*.35;
          vSun=clamp(dot(up,uSun)*.75+.3,0.,1.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
        }`,
      fragmentShader: /* glsl */ `
        varying float vK, vSun, vWaveK, vRnd;
        uniform vec3 uBase,uMid,uTip,uWaveColor;
        void main(){
          vec3 c=mix(uBase,uMid,smoothstep(0.,.75,vK)); c=mix(c,uTip,smoothstep(.55,1.,vK)*(.3+vRnd*.6));
          vec3 lit=c*(vec3(.13,.17,.25)+vec3(1.,.8,.62)*1.55*vSun);
          lit+=uTip*pow(vK,5.)*step(.93,vRnd)*1.7;
          lit+=uWaveColor*vWaveK*vK*2.6;
          gl_FragColor=vec4(lit,1.);
        }`,
    });
    this.grass = this.scatter(new THREE.InstancedMesh(geo, mat, count), count, {
      clear: 0.975, tilt: 0.7, sink: 0.03,
      accept: (d, e) => (this.id === 'seve' ? e > -0.75 : e > 0.02 && this.noise.noise3d(d.x * 3, d.y * 3 + 8, d.z * 3) > -0.1),
      scale: (s, r) => { const k = 0.55 + r() * 0.75; s.set(1, k, 1); },
    });
  }

  buildCrystal() {
    const g = new THREE.Group();
    g.position.copy(this.crystalDir).multiplyScalar(this.ground(this.crystalDir));
    g.quaternion.setFromUnitVectors(UP, this.crystalDir);
    this.group.add(g);
    this.crystal = g;
    this.crystalMat = new THREE.MeshPhysicalMaterial({
      color: this.color.clone().lerp(new THREE.Color('#fff'), 0.25), emissive: this.color, emissiveIntensity: 1,
      roughness: 0.08, metalness: 0, clearcoat: 1, flatShading: true,
    });
    this.core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62).scale(0.78, 1.75, 0.78), this.crystalMat);
    this.core.castShadow = true;
    g.add(this.core);
    this.shards = new THREE.Group();
    this.shards.position.y = 1.75;
    g.add(this.shards);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.13).scale(0.7, 1.9, 0.7), this.crystalMat);
      s.position.set(Math.cos(a) * 1.05, Math.sin(i * 2.1) * 0.3, Math.sin(a) * 1.05);
      this.shards.add(s);
    }
    const stone = new THREE.MeshStandardMaterial({ color: '#20222e', roughness: 0.55, metalness: 0.3 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 0.26, 8), stone);
    base.position.y = 0.06;
    base.castShadow = base.receiveShadow = true;
    this.runeMat = new THREE.MeshBasicMaterial({ color: this.color.clone() });
    const rune = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.022, 8, 48).rotateX(Math.PI / 2), this.runeMat);
    rune.position.y = 0.2;
    g.add(base, rune);
    this.glow = new THREE.PointLight(this.color, 10, 9, 1.8);
    this.glow.position.y = 1.9;
    g.add(this.glow);
  }

  buildAir() {
    this.air = new THREE.Mesh(
      new THREE.SphereGeometry(this.R * 1.32, 64, 40),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uC: { value: new THREE.Color(this.theme.atmo) }, uSun: this.uniforms.uSun, uK: { value: 0.57 } },
        vertexShader: `varying vec3 vN,vW; void main(){ vN=normalize(mat3(modelMatrix)*position); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 vN,vW; uniform vec3 uC,uSun;
          void main(){ float d=dot(normalize(vN),normalize(vW-cameraPosition));
            float a=pow(smoothstep(0.,.66,d),3.2)*(.3+.9*clamp(dot(vN,uSun)*.7+.4,0.,1.));
            // de l'intérieur, l'air reste une brume légère
            gl_FragColor=vec4(uC*min(a,.62)*.42,1.); }`,
      }),
    );
    this.group.add(this.air);

    const n = 260;
    const pos = new Float32Array(n * 3);
    const d = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      this.randomDir(d, 2).multiplyScalar(this.R + 0.5 + this.random() * 2.6).toArray(pos, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.group.add(new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.uniforms.uTime, uC: { value: this.color.clone() } },
      vertexShader: `uniform float uTime; varying float vA; void main(){ vec3 p=position; float s=dot(p,vec3(3.1,1.7,2.3));
        p+=vec3(sin(uTime*.7+s),cos(uTime*.5+s*1.3),sin(uTime*.6+s*.7))*.38; vA=.35+.65*sin(uTime*1.7+s*5.);
        vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(26.,75./-m.z); }`,
      fragmentShader: `varying float vA; uniform vec3 uC; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(uC*2.2*max(vA,0.)*smoothstep(.5,0.,d)*smoothstep(.5,0.,d),1.); }`,
    })));
  }

  /** Une planète hors partie n'est ni dessinée ni éclairée. */
  setActive(on) {
    this.group.visible = this.ring.visible = this.light.visible = on;
    this.shadowReady = false;
  }

  updateOrbit(dt) {
    this.orbit += (this.target - this.orbit) * (dt ? 1 - Math.exp(-dt * 5) : 1);
    this.group.position.copy(this.axis).multiplyScalar(this.orbit);
    this.group.position.y = Math.sin(this.def.seed * 2.1) * 3;
    this.light.angle = Math.asin(Math.min(0.9, (this.R * 1.5) / this.orbit));
    this.light.shadow.camera.near = this.orbit - this.R * 1.6;
    this.light.shadow.camera.far = this.orbit + this.R * 1.5;
    this.ring.scale.setScalar(this.orbit);
    this.ring.position.y = this.group.position.y;
    this.group.updateMatrixWorld();
  }

  /** Détail complet seulement là où se trouve le joueur. */
  setDetail(near, density, shadows) {
    this.grassTotal ??= this.grass.count;
    this.grass.count = Math.round(this.grassTotal * density * (near ? 1 : 0.3));
    // ombres des planètes lointaines : figées, sauf si leur orbite change
    const sh = this.light.shadow;
    const moving = Math.abs(this.target - this.orbit) > 0.01;
    sh.autoUpdate = shadows && (near || moving);
    if (!this.shadowReady) { sh.needsUpdate = true; this.shadowReady = true; }
  }

  wave() {
    this.uniforms.uWave.value = 0;
  }

  /** active : le cristal compte pour l'étoile en cours (et sa zone est bonne). */
  update(dt, dtLocal, active, danger) {
    this.localTime += dtLocal;
    const t = this.localTime;
    this.uniforms.uTime.value = t;
    this.uniforms.uDanger.value += (danger - this.uniforms.uDanger.value) * Math.min(1, dt * 2);
    this.uniforms.uWave.value = Math.min(9, this.uniforms.uWave.value + dtLocal * 2.6);
    this.charge = Math.min(1, this.charge + dtLocal / 1.2);
    const flash = (1 - this.charge) ** 2;
    this.core.position.y = 1.75 + Math.sin(t * 1.4) * 0.12;
    this.core.rotation.y = t * 0.5;
    this.core.scale.setScalar(1 + flash * 0.35);
    this.shards.rotation.y = -t * 0.8;
    this.shards.scale.setScalar(1 + flash * 0.9);
    const power = active ? 1 : 0.12;
    this.crystalMat.emissiveIntensity = power * (0.75 + 0.25 * Math.sin(t * 2)) + flash * 2.5;
    this.glow.intensity = power * 10 + flash * 40;
    this.runeMat.color.copy(this.color).multiplyScalar(active ? 1.6 : 0.15);
  }

  worldPoint(dir, height, out) {
    return out.copy(dir).multiplyScalar(this.ground(dir) + height).add(this.group.position);
  }
}
