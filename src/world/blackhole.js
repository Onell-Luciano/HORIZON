import * as THREE from 'three';

export const VISUAL_SCALE = 0.3; // rayon de Schwarzschild affiché / rayon de jeu
const DISK_TILT = THREE.MathUtils.degToRad(20);
// incliné pour passer nettement au-dessus de Cendre (azimut 90°)
export const DISK_NORMAL = new THREE.Vector3(0, Math.cos(DISK_TILT), -Math.sin(DISK_TILT));

const VERT = /* glsl */ `
varying vec2 vNdc;
void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vNdc;
uniform vec3 uCam, uDiskN;
uniform mat4 uCamWorld;
uniform vec2 uTan, uShift;
uniform float uRs, uTime, uPulse, uSky;
uniform int uSteps;

float hash(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
vec3 hash3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }

vec3 starLayer(vec3 d, float scale, float density){
  vec3 q=d*scale, id=floor(q), f=fract(q)-.5;
  vec3 h=hash3(id);
  if(h.x>density) return vec3(0.);
  float dist=length(f-(h.yzx-.5)*.5);
  float b=pow(hash(id+7.),6.)*5.+.25;
  vec3 tint=mix(vec3(1.,.62,.4),vec3(.55,.72,1.),hash(id+3.));
  return tint*b*smoothstep(.13,.0,dist);
}
vec3 sky(vec3 d, float clean){
  float c=cos(uSky), s=sin(uSky);
  d=vec3(c*d.x-s*d.z, d.y, s*d.x+c*d.z);
  vec3 col=vec3(.0025,.003,.008);
  float n=fbm(d*2.6+4.), m=fbm(d*5.+n*2.2+11.);
  float band=exp(-pow((d.y*.85+d.x*.42)*2.3,2.));
  col+=vec3(.07,.022,.13)*pow(n,2.)*1.6*(.25+band);
  col+=vec3(.01,.085,.12)*pow(m,3.)*2.6*(.15+band);
  col+=vec3(.26,.09,.05)*pow(max(n*m*2.1-.32,0.),2.)*2.4*band;
  col+=clean*(starLayer(d,55.,.10+.12*band)+starLayer(d,110.,.10+.2*band)*.55);
  return col;
}

vec4 disk(vec3 q, vec3 dir){
  float r=length(q);
  const float RI=2.9, RO=6.5;
  float k=(r-RI)/(RO-RI);
  if(k<0.||k>1.) return vec4(0.);
  vec3 ax=normalize(cross(uDiskN,vec3(1.,0.,0.))), ay=cross(uDiskN,ax);
  float ang=atan(dot(q,ay),dot(q,ax));
  float w=2.6/pow(r,1.5);
  // deux phases fondues : l'enroulement ne dégénère jamais
  float T=26., t=uTime, dens=0.;
  for(int i=0;i<2;i++){
    float ph=fract(t/T+float(i)*.5);
    float a=ang-ph*T*w-r*.55;
    vec3 np=vec3(cos(a)*r*.55, sin(a)*r*.55, r*3.4+float(i)*31.);
    float n=fbm(np*vec3(1.,1.,1.3));
    dens+=(1.-abs(2.*ph-1.))*smoothstep(.22,.78,n);
  }
  float edge=smoothstep(0.,.07,k)*pow(1.-k,1.35);
  vec3 vel=normalize(cross(uDiskN,q));
  float beam=pow(1.+.52*dot(vel,-normalize(dir)),3.);
  vec3 hot=mix(vec3(1.,.83,.62),vec3(1.,.34,.07),smoothstep(0.,.42,k));
  hot=mix(hot,vec3(.5,.05,.035),smoothstep(.35,1.,k));
  float e=(.25+1.6*dens*dens)*edge*(1.+1.7*exp(-k*7.));
  return vec4(hot*e*beam*(1.15+uPulse*2.5), clamp(edge*(.3+dens*1.3),0.,.95));
}

void main(){
  vec3 dir=normalize(mat3(uCamWorld)*vec3((vNdc+uShift)*uTan,-1.));
  vec3 p=uCam/uRs, d=dir;
  vec3 hv=cross(p,d); float h2=dot(hv,hv);
  vec3 col=vec3(0.); float trans=1.; bool captured=false;
  float side=dot(p,uDiskN), order=1.;
  for(int i=0;i<160;i++){
    if(i>=uSteps) break;
    float r=length(p);
    if(r<1.){ captured=true; break; }
    if(r>16.&&dot(p,d)>0.) break;
    float st=max(.045,(r-.85)*.13);
    d+=-1.5*h2*p/pow(r,5.)*st;
    vec3 np=p+d*st;
    float ns=dot(np,uDiskN);
    if(ns*side<0.){
      vec4 c=disk(mix(p,np,side/(side-ns)),d);
      // l'anneau de photons est plus fin qu'un pixel : on l'atténue pour éviter les points
      col+=trans*c.rgb*(order>2.5?.06:1.); trans*=1.-c.a; order+=1.;
    }
    side=ns; p=np;
  }
  // très près de l'ombre, les étoiles lentillées ne seraient que du bruit
  if(!captured){ vec3 e=normalize(d); col+=trans*sky(e,smoothstep(-.1,.6,dot(e,dir))); }
  gl_FragColor=vec4(min(col,vec3(3.2)),1.);
}`;

/** Fond lentillé calculé en basse résolution puis agrandi. */
export class BlackHole {
  constructor(scene) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        uCam: { value: new THREE.Vector3() }, uDiskN: { value: DISK_NORMAL },
        uCamWorld: { value: new THREE.Matrix4() }, uTan: { value: new THREE.Vector2() },
        uShift: { value: new THREE.Vector2() },
        uRs: { value: 6 }, uTime: { value: 0 }, uPulse: { value: 0 }, uSky: { value: 0 },
        uSteps: { value: 110 },
      },
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.pre = new THREE.Scene();
    const quad = new THREE.Mesh(tri, this.material);
    quad.frustumCulled = false;
    this.pre.add(quad);
    this.dummyCam = new THREE.Camera();

    const bg = new THREE.Mesh(tri, new THREE.ShaderMaterial({
      vertexShader: VERT, depthTest: false, depthWrite: false,
      uniforms: { t: { value: this.rt.texture } },
      fragmentShader: 'varying vec2 vNdc; uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vNdc*.5+.5).rgb,1.); }',
    }));
    bg.frustumCulled = false;
    bg.renderOrder = -1000;
    scene.add(bg);

    // écrit seulement la profondeur : cache ce qui passe derrière l'ombre du trou
    this.occluder = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.MeshBasicMaterial({ colorWrite: false }),
    );
    this.occluder.renderOrder = -999;
    scene.add(this.occluder);
    this.scale = 0.6;
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    this.rt.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
  }

  setQuality(scale, steps) {
    this.scale = scale;
    this.material.uniforms.uSteps.value = steps;
    if (this.w) this.setSize(this.w, this.h);
  }

  render(renderer, camera, radius, time, pulse) {
    const u = this.material.uniforms;
    const rs = radius * VISUAL_SCALE;
    u.uCam.value.copy(camera.position);
    u.uCamWorld.value.copy(camera.matrixWorld);
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    u.uTan.value.set(t * camera.aspect, t);
    // suit setViewOffset (menu)
    const e = camera.projectionMatrix.elements;
    u.uShift.value.set(e[8], e[9]);
    u.uRs.value = rs;
    u.uTime.value = time;
    u.uSky.value = time * 0.004;
    u.uPulse.value = pulse;
    this.occluder.scale.setScalar(rs * 2.55);
    renderer.setRenderTarget(this.rt);
    renderer.render(this.pre, this.dummyCam);
    renderer.setRenderTarget(null);
  }
}
