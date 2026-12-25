import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { kit } from './models.js';
import { STYLES } from './styles.js';

const q = new URLSearchParams(location.search), S = STYLES[q.get('style') ?? 'forge'], W = innerWidth, H = innerHeight, only = q.get('icon');
let seed = 11; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
const R = new THREE.WebGLRenderer({ antialias: true, alpha: !!only, preserveDrawingBuffer: true });
R.setPixelRatio(devicePixelRatio); R.setSize(W, H); document.body.append(R.domElement);
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = S.toon ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; R.toneMappingExposure = S.exposure;

const scene = new THREE.Scene(); if (!only) { scene.background = new THREE.Color(S.back); scene.fog = new THREE.Fog(...S.fog); }
const ramp = new THREE.DataTexture(new Uint8Array([88, 165, 255]), 3, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const inked = {}, toon = c => (inked[c] ??= c[0] === '!' ? new THREE.MeshBasicMaterial({ color: c.slice(1) }) : new THREE.MeshToonMaterial({ color: c, gradientMap: ramp, side: 2 }));
const cores = {}, faction = f => n => { const v = n === 'core' ? (cores[f] ??= S.core[f]?.() ?? S.mats('glow')) : S.mats(n); return S.toon ? toon(v) : v; };
const outline = S.outline && new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { t: { value: S.outline } }, vertexShader: 'uniform float t;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);p.xyz+=n*t*(-p.z/22.);gl_Position=projectionMatrix*p;}', fragmentShader: 'void main(){gl_FragColor=vec4(.055,.035,.075,1.);}' });
const lineMats = {}, welded = new Map();

function finish(g) {
  const list = []; g.traverse(o => o.isMesh && list.push(o));
  for (const o of list) {
    if (outline && !['glow', 'ichorline', 'hum'].includes(o.userData.mat)) {
      let geo = welded.get(o.geometry); if (!geo) { geo = o.geometry.clone(); for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k); geo = mergeVertices(geo, 1e-3); geo.computeVertexNormals(); welded.set(o.geometry, geo); }
      o.add(new THREE.Mesh(geo, outline));
    }
    const e = S.edges?.[o.userData.mat];
    if (e) {
      const m = (lineMats[e] ??= new LineMaterial({ color: new THREE.Color(e).multiplyScalar(1.05), linewidth: 1.15 * devicePixelRatio, transparent: true, opacity: 0.8, resolution: new THREE.Vector2(W * devicePixelRatio, H * devicePixelRatio) }));
      const l = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(o.geometry, 32)), m); o.add(l);
    }
  }
  return g;
}
const K = { compact: kit(faction('compact')), bloom: kit(faction('bloom')), choir: kit(faction('choir')) };
const rot = d => (d * Math.PI) / 180;
for (const [k, a, b, c, d] of S.lights) {
  if (k === 'hemi') { scene.add(new THREE.HemisphereLight(a, b, c)); continue; }
  const l = new THREE.DirectionalLight(a, b); l.position.set(...c); void d; scene.add(l);
  if (k === 'sun') { l.castShadow = true; l.shadow.mapSize.set(4096, 4096); Object.assign(l.shadow.camera, { left: -22, right: 22, top: 16, bottom: -16, near: 0.1, far: 60 }); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.03; l.shadow.radius = S.toon ? 0.5 : 3; l.position.multiplyScalar(1.5); }
}

if (only) {
  const [f, n] = only.split('.'), g = finish(K[f][n]()); g.rotation.y = rot(-32); scene.add(g);
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.OrthographicCamera(-r, r, r, -r, 0.1, 50); cam.position.copy(c).add(new THREE.Vector3(0, 9, 8)); cam.lookAt(c); cam.zoom = 1.25; cam.updateProjectionMatrix(); R.setClearColor(0, 0); R.render(scene, cam); document.title = 'done';
} else battle();

function battle() {
  // Terrain: rolling ash with raised, terraced mesas.
  const n2 = (x, y) => Math.sin(x * 1.3 + Math.sin(y * 0.9) * 1.4) * Math.cos(y * 1.1 + Math.sin(x * 0.7)) * 0.5;
  const mesas = [[-5.5, -9.5, 7.2, 3.2, 2.6], [7.5, -11.5, 8, 3.2, 3.1], [-15.5, 6.2, 4.6, 3.8, 2.2], [1.5, 9.6, 5.2, 2.2, 1.5], [-17, -5, 3.4, 3, 2.4], [19, 6, 4, 4, 2.6]];
  const height = (x, z) => {
    let y = n2(x * 0.5, z * 0.5) * 0.14 + n2(x * 1.7, z * 1.7) * 0.05;
    for (const [mx, mz, rx, rz, h] of mesas) {
      const d = 1 - Math.hypot((x - mx) / rx, (z - mz) / rz) + n2(x * 1.1 + mx, z * 1.1) * 0.14 + n2(x * 3.1, z * 3.1) * 0.05;
      const k = THREE.MathUtils.smoothstep(d, 0, 0.09) * 0.55 + THREE.MathUtils.smoothstep(d, 0.17, 0.25) * 0.45; y += k * h * (1 + n2(x * 0.9, z * 0.9) * 0.16);
    } return y;
  };
  const tg = new THREE.PlaneGeometry(64, 46, 760, 540); tg.rotateX(-Math.PI / 2); const p = tg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); tg.computeVertexNormals();
  const land = new THREE.Mesh(tg, S.ground(ramp)); land.receiveShadow = land.castShadow = true; scene.add(land);
  const put = (f, n, x, z, deg = 0, s = 1, y = 0) => { const g = finish(K[f][n]()); g.position.set(x, height(x, z) + y, z); g.rotation.y = rot(-deg); g.scale.setScalar(s); scene.add(g); return g; };
  for (let i = 0; i < 150; i++) { const x = rnd(-20, 20), z = rnd(-11, 9), h = height(x, z); if (h > 0.4 && rnd() > 0.4) continue; const g = finish(K.compact.rock(i % 9)); g.position.set(x, h - 0.02, z); g.scale.setScalar(rnd() ** 3 * 0.42 + 0.05); g.rotation.set(rnd(0, 3), rnd(0, 6), 0); scene.add(g); }

  // The battle: Compact on the left, the Bloom on the right, a Choir pair arriving above.
  const U = 1.22, F = '#5ce1ff', E = '#ff4d5e', rings = [];
  const unit = (f, n, x, z, deg, r, hp = 1, y = 0) => { const g = put(f, n, x, z, deg, U, y); rings.push([x, z, r * U, f === 'compact' ? F : E, hp, height(x, z) + y, n]); return g; };
  put('compact', 'muster', -9.6, -2.9, 28); put('compact', 'nailmast', -5.4, 4.6, -12, 1.05);
  unit('compact', 'breaker', -1.5, -0.7, -3, 0.62, 0.55); unit('compact', 'breaker', -1.3, 1.6, 4, 0.62, 0.8); unit('compact', 'riveter', -3.5, -1.9, 4, 0.46); unit('compact', 'riveter', -3.6, 0.4, -2, 0.46, 0.9); unit('compact', 'riveter', -3.3, 2.7, -7, 0.46); unit('compact', 'pilehammer', -6.3, 0.7, 0, 0.72); unit('compact', 'skiff', 0.4, 4.3, -24, 0.55, 0.7); unit('compact', 'gallows', -1.1, -3.7, 6, 0.62, 1, 2.1); unit('compact', 'hauler', -7.4, 3.6, 130, 0.4); unit('compact', 'hauler', -10.3, 2.3, 60, 0.4);
  put('bloom', 'heartreef', 11.4, -1.6, 0, 1.12); put('bloom', 'barbpolyp', 7.6, -4.4, 180, 0.95);
  for (const [x, z, h] of [[1.1, -0.5, 0.4], [1.3, 0.9, 0.7], [1.7, 2.2, 1], [2.6, -1.6, 1], [2.8, 0.3, 0.8]]) unit('bloom', 'husk', x, z, 180 + z * 5, 0.46, h);
  for (const [x, z] of [[4.4, -0.9], [4.7, 0.9], [4.2, 2.6]]) unit('bloom', 'spitcap', x, z, 180, 0.42); for (const [x, z, a] of [[2.3, 4.0, 170], [3.2, 4.9, 200], [3.4, 3.9, 185]]) unit('bloom', 'threadling', x, z, a, 0.4);
  unit('bloom', 'burstpod', 7.6, 1.0, 180, 0.68); unit('bloom', 'driftveil', 3.5, -3.5, 180, 0.46, 1, 1.9); unit('bloom', 'driftveil', 5.0, -2.9, 185, 0.46, 0.6, 1.7);
  unit('choir', 'dirge', 6.0, 4.7, 185, 0.55, 0.85); unit('choir', 'dirge', 6.2, 3.2, 180, 0.55); unit('choir', 'cantor', 7.6, 4.3, 185, 0.48); unit('choir', 'cantor', 7.7, 2.9, 180, 0.48); unit('choir', 'requiem', 9.3, 3.4, 190, 0.7, 1, 1.7);
  for (const [x, z] of [[-12.4, 1.4], [-12.8, 2.7], [-12.2, 4.0], [-11.0, 4.9], [-9.6, 5.2]]) put('compact', 'cinder', x, z, rnd(0, 360), rnd(1.05, 1.35)); put('compact', 'well', -5.2, -4.9);

  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(0.12, 'rgba(255,255,255,.55)'); r.addColorStop(0.4, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const a = rnd(0, 6.3), d = rnd(0, 34), r = rnd(12, 28), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, 'rgba(255,255,255,.3)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); })();
  const puff = (x, y, z, s, c, o = 1, add = true, k = 1) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: add ? glowTex : smokeTex, color: new THREE.Color(c).multiplyScalar(k), opacity: o, transparent: true, depthWrite: false, blending: add ? 2 : 1, rotation: rnd(0, 6) })); sp.position.set(x, y, z); sp.scale.setScalar(s); scene.add(sp); };
  const burst = (x, y, z, r, cols) => cols.forEach((c, i) => { const s = new THREE.Shape(), n = 11, R0 = r * (1 - i * 0.29); for (let k = 0; k < n * 2; k++) { const a = (k / (n * 2)) * 6.283 + i, d = R0 * (k % 2 ? 0.56 : 1 + 0.25 * Math.sin(k * 5 + i)); k ? s.lineTo(Math.cos(a) * d, Math.sin(a) * d) : s.moveTo(Math.cos(a) * d, Math.sin(a) * d); } const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, y + i * 0.05, z + i * 0.05); m.quaternion.copy(cam.quaternion); scene.add(m); });
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200); const [cy, cz, look] = S.cam ?? [20.5, 18.15, 1.3]; cam.position.set(-0.6, cy, cz); cam.lookAt(-0.6, 0, look); cam.updateMatrixWorld();
  const beam = (a, b, [c, k], r = 0.035) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.6, d.length(), 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); scene.add(m); if (S.toon) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r * 2, r * 1.6, A.distanceTo(B) * 0.98, 8), new THREE.MeshBasicMaterial({ color: '#0e0913', side: 1 })); o.position.copy(m.position); o.quaternion.copy(m.quaternion); scene.add(o); burst(...a, 0.26, [c, '#fff']); } else { puff(...a, 1.5, c, 0.9, true, 1.1); puff(...b, 1.0, c, 0.8, true, 1.1); const l = new THREE.PointLight(c, 2.6, 3.4); l.position.set(a[0], a[1] + 0.3, a[2]); scene.add(l); } };
  const fx = S.fx;
  beam([-2.6, 0.65, -1.5], [-0.0, 0.55, -1.25], fx.shot); beam([-1.0, 0.55, -1.1], [0.9, 0.5, -0.55], fx.shot); beam([-2.7, 0.65, 0.85], [0.95, 0.5, 0.9], fx.shot); beam([-0.35, 1.9, -3.65], [3.1, 2.0, -3.5], fx.shot); beam([-4.3, 1.15, 4.4], [1.9, 0.35, 3.95], fx.shot);
  beam([4.0, 0.7, -0.8], [-0.8, 0.6, -0.5], fx.spit, 0.04); beam([4.3, 0.7, 1.0], [-0.65, 0.55, 1.5], fx.spit, 0.04); beam([5.6, 0.95, 4.65], [1.1, 0.6, 4.25], fx.hum, 0.045); beam([7.2, 0.85, 2.85], [-0.6, 0.6, 1.95], fx.hum, 0.03);
  const boom = (x, z, s) => {
    const y = height(x, z);
    if (S.toon) { for (let i = 0; i < 7; i++) { const a = i * 0.9; const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34 * s * rnd(0.7, 1.2), 1), toon(i % 2 ? '#4a3854' : '#6d5470')); m.position.set(x + Math.cos(a) * 0.85 * s, y + 0.3 + rnd(0, 0.7) * s, z + Math.sin(a) * 0.6 * s); m.userData.mat = 'rock'; scene.add(finish(new THREE.Group().add(m))); } burst(x, y + 0.9 * s, z, 1.15 * s, ['#0e0913', fx.fire[2], fx.fire[1], fx.fire[0]]); return; }
    for (let i = 0; i < 15; i++) puff(x + rnd(-0.8, 0.8) * s, y + rnd(0.5, 2.1) * s, z + rnd(-0.7, 0.5) * s, rnd(1.2, 2.3) * s, fx.smoke[0], fx.smoke[1], false);
    for (let i = 0; i < 12; i++) puff(x + rnd(-0.5, 0.5) * s, y + rnd(0.15, 1) * s, z + rnd(-0.4, 0.4) * s, rnd(1.2, 2.5) * s, fx.fire[i % 2], 0.8, true, 1.1); puff(x, y + 0.5, z, 1.5 * s, '#fff3d8', 1, true, 2);
    for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), d = rnd(0.6, 1.9) * s; puff(x + Math.cos(a) * d, y + rnd(0.1, 1.8) * s, z + Math.sin(a) * d, rnd(0.07, 0.19), fx.fire[0], 1, true, 3); }
    const l = new THREE.PointLight(fx.fire[1], 46 * s, 9); l.position.set(x, y + 1.1, z); scene.add(l);
  };
  boom(5.5, 0.1, 0.92); boom(-0.1, -2.35, 0.5);
  puff(-5.15, 1.85, 0.7, 2, fx.fire[0], S.toon ? 0 : 0.9, true, 1.3); if (S.toon) burst(-5.05, 1.6, 0.7, 0.5, [fx.fire[1], fx.fire[0]]);
  if (!S.toon) { for (let i = 0; i < 130; i++) puff(rnd(-17, 17), rnd(0.3, 5), rnd(-10, 8), rnd(0.05, 0.13), fx.fire[i % 2], rnd(0.3, 0.9), true, 2.2); for (const [x, z] of [[-10.0, -4.4], [-9.7, -4.6]]) for (let i = 0; i < 6; i++) puff(x + i * 0.28, 2.5 + i * 0.36, z - i * 0.05, 0.7 + i * 0.3, fx.smoke[0], 0.4, false); }
  for (const [x, z, k, c] of [[-12, 3, 9, '#ff6a2a'], [-5.2, -4.9, 9, '#3f6cff']]) if (!S.toon) { const l = new THREE.PointLight(c, k, 6); l.position.set(x, 1.1, z); scene.add(l); }

  // Friend and foe rings plus health bars, the same information the game shows now.
  const flat = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(S.fx.ring), transparent: true, opacity: 0.9, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4 });
  const hud = document.getElementById('bars');
  for (const [x, z, r, c, hp, y] of rings) {
    const o = new THREE.Mesh(new THREE.RingGeometry(r - 0.045, r + 0.015, 44), flat(c)); o.rotation.x = -Math.PI / 2; o.position.set(x, height(x, z) + 0.07, z); scene.add(o);
    const v = new THREE.Vector3(x, y + 1.35, z).project(cam), b = document.createElement('i'); b.style.cssText = `left:${(v.x * 0.5 + 0.5) * W - 15}px;top:${(-v.y * 0.5 + 0.5) * H}px`; b.innerHTML = `<b style="width:${hp * 100}%;background:${c === F ? (hp > 0.6 ? '#6dff9e' : '#ffd257') : '#ff4d5e'}"></b>`; if (hp < 1) hud.append(b);
  }

  const comp = new EffectComposer(R, new THREE.WebGLRenderTarget(W * devicePixelRatio, H * devicePixelRatio, { samples: 4, type: THREE.HalfFloatType })); comp.setPixelRatio(1); comp.setSize(W * devicePixelRatio, H * devicePixelRatio);
  comp.addPass(new RenderPass(scene, cam));
  if (S.ao) { const a = new GTAOPass(scene, cam, W * devicePixelRatio, H * devicePixelRatio); a.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.4, scale: 1.3, samples: 16 }); a.blendIntensity = 1; const hide = []; const rd = a.render.bind(a); a.render = (...v) => { scene.traverse(o => { if ((o.isSprite || o.isLine2 || o.isLineSegments2) && o.visible) { o.visible = false; hide.push(o); } }); rd(...v); hide.splice(0).forEach(o => (o.visible = true)); }; comp.addPass(a); }
  if (S.bloom) comp.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), ...S.bloom));
  comp.addPass(new OutputPass());
  comp.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, toon: { value: S.toon ? 1 : 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform float toon;varying vec2 u;float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
    void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.3,.59,.11));vec2 p=gl_FragCoord.xy;
    if(toon>.5){mat2 r=mat2(.8,-.6,.6,.8);vec2 g=fract(r*p/7.)-.5;float d=smoothstep(.02,-.02,length(g)-(.5-l*1.25)*.72);c=mix(c,c*vec3(.55,.45,.62),d*step(l,.4)*.75);c*=.97+.05*h(floor(p/2.));}
    else c+=(h(p)-.5)*.022;
    vec2 v=u-.5;c*=1.-dot(v,v)*${S.toon ? '.45' : '.8'};gl_FragColor=vec4(c,1.);}` }));
  comp.render(); document.title = 'done';
}
