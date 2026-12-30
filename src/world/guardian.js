import * as THREE from 'three';

const HOLO_VERT = /* glsl */ `
varying vec3 vN, vV; varying float vY;
uniform float uTime, uGlitch;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vY=position.y+modelMatrix[3].y*0.;
  float j=step(.93,fract(sin(floor(uTime*14.)+floor(position.y*9.))*4375.5))*uGlitch;
  vec4 mv=viewMatrix*w; mv.x+=j*.18;
  vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz);
  gl_Position=projectionMatrix*mv;
}`;
const HOLO_FRAG = /* glsl */ `
varying vec3 vN, vV; varying float vY;
uniform vec3 uColor; uniform float uTime, uAlpha, uDark;
void main(){
  float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.7);
  float scan=.72+.28*sin(gl_FragCoord.y*1.1-uTime*9.);
  vec3 c=uColor*(.16+f*2.1)*scan;
  float a=(.22+f*.9)*uAlpha;
  if(uDark>.5){ c=mix(vec3(.004,0.,.006),uColor*3.,pow(f,2.4)); a=uAlpha*.96; }
  gl_FragColor=vec4(c,a);
}`;

function hologram(color, dark) {
  return new THREE.ShaderMaterial({
    vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG, transparent: true,
    depthWrite: dark, blending: dark ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: dark ? THREE.FrontSide : THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uAlpha: { value: 1 },
      uDark: { value: dark ? 1 : 0 }, uGlitch: { value: dark ? 1.6 : 0.6 },
    },
  });
}

const _x = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Personnage procédural. kind : 'player' | 'echo' | 'shadow'. */
export class Guardian {
  constructor(kind, color = '#ffe2b0') {
    this.kind = kind;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.run = 0;
    this.holo = kind === 'player' ? null : hologram(color, kind === 'shadow');
    const std = (c, o = {}) => this.holo ?? new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    const cloth = std('#dfe4ee', { roughness: 0.75 });
    const dark = std('#1d2233', { roughness: 0.35, metalness: 0.5 });
    const gold = std('#d9a441', { roughness: 0.25, metalness: 0.95 });
    const glow = this.holo ?? new THREE.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: 4 });
    const mk = (geo, mat, x = 0, y = 0, z = 0, parent = this.body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = kind === 'player';
      parent.add(m);
      return m;
    };
    const profile = [[0.001, 0.3], [0.3, 0.3], [0.315, 0.36], [0.25, 0.62], [0.2, 0.86], [0.22, 0.98], [0.13, 1.06], [0.001, 1.08]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    mk(new THREE.LatheGeometry(profile, 28), cloth);
    mk(new THREE.TorusGeometry(0.262, 0.022, 10, 32).rotateX(Math.PI / 2), gold, 0, 0.6);
    mk(new THREE.TorusGeometry(0.16, 0.035, 10, 28).rotateX(Math.PI / 2), gold, 0, 1.05);
    mk(new THREE.SphereGeometry(0.205, 28, 20), dark, 0, 1.24);
    mk(new THREE.SphereGeometry(0.17, 24, 12, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.36, Math.PI * 0.26), glow, 0, 1.245, 0.05);
    mk(new THREE.OctahedronGeometry(0.055), glow, 0, 0.84, 0.215);

    this.legs = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.position.set(s * 0.11, 0.4, 0);
      this.body.add(g);
      mk(new THREE.CapsuleGeometry(0.062, 0.24, 4, 10), dark, 0, -0.18, 0, g);
      mk(new THREE.SphereGeometry(0.085, 12, 8).scale(1, 0.65, 1.4), dark, 0, -0.345, 0.035, g);
      return g;
    });
    this.arms = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.position.set(s * 0.225, 0.95, 0);
      this.body.add(g);
      mk(new THREE.CapsuleGeometry(0.052, 0.27, 4, 10), cloth, s * 0.03, -0.17, 0, g);
      mk(new THREE.SphereGeometry(0.06, 12, 8), dark, s * 0.035, -0.36, 0, g);
      return g;
    });
    // bâton du gardien, tenu dans la main gauche du modèle (x > 0)
    const staff = new THREE.Group();
    staff.position.set(0.05, -0.36, 0.02);
    this.arms[1].add(staff);
    mk(new THREE.CylinderGeometry(0.018, 0.022, 1.15, 8), gold, 0, 0.12, 0, staff);
    mk(new THREE.OctahedronGeometry(0.085).scale(0.8, 1.5, 0.8), glow, 0, 0.8, 0, staff);
    mk(new THREE.TorusGeometry(0.11, 0.012, 8, 24), gold, 0, 0.8, 0, staff);

    this.cape = new THREE.PlaneGeometry(0.46, 0.85, 6, 10);
    this.capeRest = this.cape.attributes.position.array.slice();
    mk(this.cape, this.holo ?? new THREE.MeshStandardMaterial({
      color: '#a5243a', roughness: 0.8, side: THREE.DoubleSide, emissive: '#30060d',
    }), 0, 0.6, -0.2);
  }

  place(pos, up, heading) {
    _z.copy(heading).addScaledVector(up, -heading.dot(up)).normalize();
    _x.crossVectors(up, _z);
    _m.makeBasis(_x, up, _z);
    this.group.quaternion.setFromRotationMatrix(_m);
    this.group.position.copy(pos);
  }

  /** strike : secondes depuis la dernière frappe. */
  animate(dt, time, { speed = 0, h = 0, strike = 99, alpha = 1 }) {
    const k = Math.min(1, speed / 6);
    this.run += dt * (2 + speed * 1.75);
    const air = h > 0.05;
    const s = Math.sin(this.run);
    const swing = air ? 0.55 : s * 0.85 * k;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = air ? -0.35 : -swing;
    this.arms[0].rotation.x = air ? -1.1 : -swing * 0.8;
    this.arms[0].rotation.z = air ? -0.7 : -0.12;
    const hit = strike < 0.5 ? Math.sin((strike / 0.5) * Math.PI) : 0;
    this.arms[1].rotation.x = (air ? -0.5 : swing * 0.3) - 0.15 - hit * 1.7;
    this.arms[1].rotation.z = 0.12;
    this.body.position.y = Math.abs(s) * 0.06 * k + (k < 0.1 ? Math.sin(time * 2) * 0.008 : 0);
    this.body.rotation.x = k * 0.16 + hit * 0.22;

    const p = this.cape.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = this.capeRest[i * 3 + 1];
      const x = this.capeRest[i * 3];
      const d = 0.425 - y;
      p.setX(i, x * (0.75 + d * 0.75));
      p.setZ(i, -d * (0.16 + k * 0.62 + (air ? 0.3 : 0)) + Math.sin(d * 7 - time * (4 + speed) + x * 4) * 0.05 * d * (1 + k));
    }
    p.needsUpdate = true;
    if (!this.holo) this.cape.computeVertexNormals();
    if (this.holo) {
      this.holo.uniforms.uTime.value = time;
      this.holo.uniforms.uAlpha.value = alpha;
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => o.geometry?.dispose());
    this.holo?.dispose();
  }
}
