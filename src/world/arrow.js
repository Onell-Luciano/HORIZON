import * as THREE from 'three';

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Flèche dorée du guide et colonne de lumière au-dessus du cristal visé. */
export class GuideArrow {
  constructor(scene) {
    const shape = new THREE.Shape();
    [[0, 0.62], [0.42, 0.08], [0.17, 0.08], [0.17, -0.5], [-0.17, -0.5], [-0.17, 0.08], [-0.42, 0.08]]
      .forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3,
    }).translate(0, 0, -0.05).rotateX(Math.PI / 2); // pointe vers +z, à plat
    this.group = new THREE.Group();
    this.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffb02e' })));
    // liseré sombre : la flèche reste lisible devant le disque lumineux
    const edge = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#150a02', side: THREE.BackSide }));
    edge.scale.set(1.17, 1.9, 1.13);
    this.group.add(edge);
    this.group.visible = false;
    scene.add(this.group);

    this.column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 14, 24, 1, true).translate(0, 7, 0),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying vec2 vUv; uniform float uK; void main(){ gl_FragColor=vec4(vec3(1.,.62,.16)*pow(1.-vUv.y,1.6)*uK*.75,1.); }',
      }),
    );
    this.column.visible = false;
    scene.add(this.column);
  }

  update(aim, { pos, up, planet, planets, time, camFwd, eye }) {
    const bob = Math.sin(time * 5) * 0.12;
    this.column.visible = Boolean(aim?.crystal);
    this.group.visible = Boolean(aim);
    if (!aim) return;
    if (aim.crystal) {
      _z.copy(planet.crystalDir);
      this.column.position.copy(planet.crystal.position).add(planet.group.position);
      this.column.quaternion.setFromUnitVectors(_y.set(0, 1, 0), planet.crystalDir);
      this.column.material.uniforms.uK.value = 0.75 + Math.sin(time * 4) * 0.25;
    } else _z.copy(planets[aim.planet].group.position).sub(pos);
    _z.addScaledVector(up, -_z.dot(up));
    if (_z.lengthSq() < 1e-6) { this.group.visible = false; return; }
    _z.normalize();
    // façon GPS : vers le haut = tout droit, vers le bas = derrière soi
    _z.addScaledVector(up, _z.dot(camFwd) * 1.6).normalize();
    this.group.position.copy(pos).addScaledVector(up, 2.35).addScaledVector(_z, bob);
    // la face plate reste tournée vers la caméra
    _y.copy(eye).sub(this.group.position);
    _y.addScaledVector(_z, -_y.dot(_z)).normalize();
    _x.crossVectors(_y, _z);
    this.group.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
}
