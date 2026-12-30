import * as THREE from 'three';
import { rng } from './planet.js';

const MAX = 900;

/** Étincelles, faisceaux de résonance, astéroïdes et étoiles à rallumer. */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.pos = new Float32Array(MAX * 3).fill(9999);
    this.col = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.span = new Float32Array(MAX).fill(1);
    this.base = new Float32Array(MAX * 3);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 color; varying vec3 vC; void main(){ vC=color; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(40.,110./-m.z); }`,
      fragmentShader: `varying vec3 vC; void main(){ float d=smoothstep(.5,0.,length(gl_PointCoord-.5)); gl_FragColor=vec4(vC*d*d,1.); }`,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.beams = [];
    this.buildStars();
    this.buildAsteroids();
  }

  buildStars() {
    this.stars = [[-140, 150, -230], [40, 200, -250], [210, 130, -170]].map((p, i) => {
      const u = { uLit: { value: 0 }, uTime: { value: i * 10 }, uC: { value: new THREE.Color(['#4dffc3', '#ffb35c', '#cfe0ff'][i]) } };
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(11, 48, 32), new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: `varying vec3 vN,vV,vP; void main(){ vP=position; vec4 m=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-m.xyz; gl_Position=projectionMatrix*m; }`,
        fragmentShader: `varying vec3 vN,vV,vP; uniform float uLit,uTime; uniform vec3 uC;
          void main(){ float f=pow(1.-max(dot(normalize(vN),normalize(vV)),0.),2.);
            float g=.5+.5*sin(vP.x*.9+sin(vP.y*1.3+uTime)*1.6+uTime*.6)*sin(vP.z*1.1+uTime*.4);
            vec3 dead=vec3(.03,.032,.05)*(.6+g)+vec3(.16,.2,.36)*f;
            gl_FragColor=vec4(mix(dead,uC*(1.6+g*2.4+f*2.),uLit),1.); }`,
      }));
      mesh.position.set(...p);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: haloTexture(), color: u.uC.value, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
      }));
      halo.scale.setScalar(120);
      mesh.add(halo);
      this.scene.add(mesh);
      return { mesh, halo, u, lit: 0 };
    });
  }

  buildAsteroids() {
    const r = rng(42);
    const m = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.6, 1),
      // éclairés par le disque, au centre du monde
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: `varying vec3 vW; void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));
          float s=max(dot(n,-normalize(vW)),0.);
          gl_FragColor=vec4(vec3(.02,.022,.045)+vec3(.62,.36,.2)*s,1.); }`,
      }), 700,
    );
    const o = new THREE.Object3D();
    for (let i = 0; i < 700; i++) {
      const a = r() * Math.PI * 2;
      const d = 40 + r() * 130;
      const y = (r() - 0.5) * 16;
      // l'anneau passe au-dessus et au-dessous du plan des planètes
      o.position.set(Math.cos(a) * d, y + Math.sign(y) * 15, Math.sin(a) * d);
      o.rotation.set(r() * 6, r() * 6, r() * 6);
      const k = 0.3 + r() * r() * 1.7;
      o.scale.set(k, k * (0.65 + r() * 0.5), k * (0.65 + r() * 0.5));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    this.asteroids = m;
    this.scene.add(m);
  }

  burst(point, color, count = 60, speed = 5, span = 1.1, push) {
    for (let i = 0; i < count; i++) {
      const k = this.next = (this.next + 1) % MAX;
      const v = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.3 + Math.random() * 0.8));
      if (push) v.add(push);
      v.toArray(this.vel, k * 3);
      point.toArray(this.pos, k * 3);
      color.toArray(this.base, k * 3);
      this.life[k] = this.span[k] = span * (0.5 + Math.random() * 0.7);
    }
  }

  beam(from, to, color) {
    const len = from.distanceTo(to);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, len, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.scene.add(mesh);
    this.beams.push({ mesh, t: 0 });
  }

  setLit(n) {
    this.stars.forEach((s, i) => { s.target = i < n ? 1 : 0; });
  }

  update(dt, time) {
    for (let k = 0; k < MAX; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      const f = Math.max(0, this.life[k] / this.span[k]);
      const drag = Math.exp(-dt * 1.8);
      for (let j = k * 3; j < k * 3 + 3; j++) {
        this.vel[j] *= drag;
        this.pos[j] = f > 0 ? this.pos[j] + this.vel[j] * dt : 9999;
        this.col[j] = this.base[j] * f * 3;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    this.beams = this.beams.filter((b) => {
      b.t += dt;
      const k = b.t / 2.4;
      b.mesh.material.opacity = Math.max(0, 1 - k);
      b.mesh.scale.set(1 + k * 3, 1, 1 + k * 3);
      if (k < 1) return true;
      b.mesh.removeFromParent();
      b.mesh.geometry.dispose();
      b.mesh.material.dispose();
      return false;
    });
    for (const s of this.stars) {
      s.lit += ((s.target ?? 0) - s.lit) * Math.min(1, dt * 1.3);
      s.u.uLit.value = s.lit;
      s.u.uTime.value += dt;
      s.halo.material.opacity = s.lit * (0.6 + Math.sin(time * 1.5) * 0.06);
    }
    this.asteroids.rotation.y = time * 0.006;
  }
}

let halo;
function haloTexture() {
  if (halo) return halo;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,.9)');
  g.addColorStop(0.15, 'rgba(255,255,255,.35)');
  g.addColorStop(0.45, 'rgba(255,255,255,.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  halo = new THREE.CanvasTexture(c);
  return halo;
}
