// The living scene behind the menus: a small camp of the chosen faction on the chosen map's ground.
import * as THREE from 'three';
import { UNITS, buildingFor, unitFor } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import { MAPS, buildMap } from '../sim/map.ts';
import { biomeOf } from './biome.ts';
import type { Biome } from './biome.ts';
import { Fx, lin } from './fx.ts';
import { Glow } from './glow.ts';
import { FIRE, PAINT } from './palette.ts';
import { stage } from './stage.ts';
import type { Stage } from './stage.ts';
import { Batch, shared } from './surface.ts';
import { RIM, makeTerrain } from './terrain.ts';
import type { Terrain } from './terrain.ts';

const W = 40, H = 44, CX = 21, CZ = 19;
/** Where the single unit on the faction screen stands. */
const PX = 12, PZ = 25;
interface Actor { id: string; x: number; z: number; yaw: number; h: number; k: number; phase: number; roam: number }

export class Diorama {
  private s: Stage; private fx: Fx; private glow: Glow; private land: Terrain | null = null; private batches = new Map<string, Batch>(); private cam = new THREE.PerspectiveCamera(30, 1, 0.5, 90); private dome: THREE.Mesh; private dish: THREE.ShaderMaterial;
  private host: HTMLElement; private f: FactionId; private map = ''; private solo: string | null = null; private actors: Actor[] = []; private bio: Biome = biomeOf(''); private state: THREE.DataTexture; private watch: ResizeObserver;
  private raf = 0; private last = 0; private time = 0; private glide = 1; private at = new THREE.Vector3(); private eye = new THREE.Vector3(); private spin = 0; private shell = 3; private w = 1; private h = 1; private slow = 0; private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Stops drawing while a page covers the scene. */
  asleep = false;

  constructor(host: HTMLElement, f: FactionId, map: string, storm = false) {
    this.host = host; this.s = stage(); this.f = f; this.fx = new Fx(this.s.scene); this.fx.glow = this.glow = new Glow(this.s.gl, W, H);
    this.dish = new THREE.ShaderMaterial({ depthWrite: false, side: THREE.BackSide, uniforms: { lo: { value: new THREE.Color() }, hi: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, uNoise: shared.uNoise, uTime: shared.uTime },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}',
      fragmentShader: `varying vec3 d;uniform vec3 lo,hi,sun;uniform sampler2D uNoise;uniform float uTime;
void main(){vec3 v=normalize(d);float y=max(0.,v.y);vec3 c=mix(lo,hi,1.-exp(-y*7.));
// A dead star, burnt black in the middle, with cloud drifting across it.
float a=length(vec2(v.x-.16,(v.y-.13)));float cl=texture2D(uNoise,vec2(v.x*.5+uTime*.002,v.y*1.7)).r;
c+=sun*(smoothstep(.012,.0,abs(a-.1))*1.1*smoothstep(-.09,.09,.16-v.x+(v.y-.13)*.6)+.35*exp(-abs(a-.1)*16.)*step(.1,a));c*=mix(1.,.15,smoothstep(.1,.094,a));
c+=lo*smoothstep(.5,.72,cl)*exp(-y*4.)*.7;gl_FragColor=vec4(c,1.);}` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 12), this.dish); this.dome.renderOrder = -10; this.dome.frustumCulled = false; this.s.scene.add(this.dome);
    // The same ground a base claims in a match, laid out once around the camp.
    const w = W + RIM * 2, h = H + RIM * 2, px = new Uint8Array(w * h * 4); this.state = new THREE.DataTexture(px, w, h); this.state.magFilter = this.state.minFilter = THREE.LinearFilter;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let near = 9; for (const [bx, bz, r] of [[CX, CZ - 3, 4.6], [CX + 6, CZ - 5.5, 3.6], [CX - 5, CZ - 7, 3.6], [PX, PZ, 3]]) near = Math.min(near, Math.hypot(x + 0.5 - RIM - bx, y + 0.5 - RIM - bz) - r); px[(y * w + x) * 4 + 1] = Math.max(0, Math.min(1, 0.6 - near * 0.5)) * 255; }
    this.state.needsUpdate = true;
    this.s.onRestore = () => { this.land?.repaint(); if (this.land) this.glow.bake(this.land.base, this.bio); this.state.needsUpdate = true; };
    this.s.canvas.classList.add('back'); host.prepend(this.s.canvas); this.watch = new ResizeObserver(() => { this.size(); this.wake(); }); this.watch.observe(host); this.watch.observe(this.s.canvas);
    this.set(f, map, storm); this.size(); this.wake();
  }
  /** Changes who is camped here, and on what ground. */
  set(f: FactionId, map: string, storm = false) {
    const place = `${map}|${storm}`; if (f === this.f && place === this.map && this.actors.length) return;
    if (place !== this.map) {
      this.map = place; const b = (this.bio = biomeOf(map, storm)); this.land?.mesh.removeFromParent(); this.land?.dispose();
      const walls: [number, number, number, number][] = [[5, 5.5, 6, 2.6], [20, 3, 7, 2.2], [35, 6, 6, 3], [39, 17, 2.4, 4], [1, 17, 2.6, 3.4]], def = { ...MAPS[0], id: map, w: W, h: H, start: [CX, CZ] as [number, number], walls, nodes: [], wells: [] };
      this.land = makeTerrain(this.s.gl, buildMap(def), b); this.s.scene.add(this.land.mesh); this.glow.bake(this.land.base, b); this.fx.height = this.land.height; this.fx.air = b.air; this.fx.mist = b.mist; this.fx.storm = b.storm; if (b.blown) this.fx.blown = b.blown[0]; this.s.mood(b);
      const [lo, hi, sun] = b.heaven; this.dish.uniforms.lo.value.copy(lin(lo)); this.dish.uniforms.hi.value.copy(lin(hi)); this.dish.uniforms.sun.value.copy(lin(sun)); shared.uHazeC.value.copy(lin(lo)); this.s.gl.setClearColor(lo, 1);
    }
    this.f = f; const B = (r: Parameters<typeof buildingFor>[1], x: number, z: number, yaw: number): Actor => { const id = buildingFor(f, r).id; return { id, x: CX + x, z: CZ + z, yaw, h: 0, k: this.s.scale(id), phase: x, roam: 0 }; };
    const U = (r: Parameters<typeof unitFor>[1], x: number, z: number, yaw = 2.2): Actor => { const id = unitFor(f, r).id; return { id, x: CX + x, z: CZ + z, yaw, h: r === 'flyer' ? 2.3 : 0, k: this.s.scale(id) * 1.15, phase: x * 3 + z, roam: r === 'flyer' ? 1 : 0 }; };
    this.actors = [B('core', 0, -3, Math.PI / 2), B('hall', 6, -5.5, 1.9), B('forge', -5, -7, 1.3), B('turret', 4.6, -0.6, 2.2),
      U('siege', 1.9, 1.6), U('front', -2.1, 1.6), U('front', -0.6, 2.9), U('ranged', -3.2, 0.2), U('ranged', 0.4, 0.9), U('ranged', 3.6, 2.9), U('raider', -1.9, 4.1, 2.5), U('worker', 5.4, 1.9, 0.6), U('flyer', -3.6, -2.2), U('flyer', 3.4, -3.2)];
    shared.uStyle.value.set(f === 'compact' ? 2 : f === 'choir' ? 3 : 0, 0);
    for (const b of this.batches.values()) b.dispose(); this.batches.clear(); this.wake();
  }
  /** Brings one unit up close, or returns to the camp. */
  show(id: string | null) { if (id !== this.solo) { this.glide = !this.solo || !id ? 0 : this.glide; this.solo = id; this.spin = 0.9; } this.wake(); }
  size() {
    const b = this.host.getBoundingClientRect(); this.w = Math.max(1, b.width); this.h = Math.max(1, b.height); this.s.resize(this.w, this.h);
  }
  private wake() { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick); }
  private tick = (now: number) => {
    if (this.asleep) return; if (!this.still || this.glide < 1) this.raf = requestAnimationFrame(this.tick);
    // Half speed is plenty for a backdrop and saves the battery for the match.
    if (!this.still && now - this.last < 30) return; const gap = now - this.last, dt = Math.min(0.1, gap / 1000 || 0.016); this.last = now;
    // A device that cannot keep up even on the lightest setting gets a still picture, so taps stay quick.
    if (!this.still && this.s.level.shadow === 0 && gap < 1000) { this.slow = gap > 75 ? this.slow + 1 : 0; if (this.slow > 5) this.still = true; }
    if (this.s.pace()) this.size(); this.draw(this.still ? 1 : dt);
  };
  private batch(name: string, seed?: number, fine = false) {
    const key = `${name}|${seed ?? ''}|${fine}`; let b = this.batches.get(key); if (!b) { b = new Batch(this.s.scene, this.s.model(name, this.f, false, seed, fine), this.s.surface, this.s.depth); this.batches.set(key, b); } return b;
  }
  private draw(dt: number) {
    const { fx, s, cam } = this, tall = this.h > this.w, t = (this.time += dt), blue = lin(PAINT[0]), lit = s.level.shadow > 0; fx.rich = lit; shared.uTime.value = t; shared.uState.value = this.state; shared.uMap.value.set(RIM, RIM, 1 / (W + RIM * 2), 1 / (H + RIM * 2)); shared.uFogOn.value = 0; for (const b of this.batches.values()) b.clear();
    this.glide = Math.min(1, this.glide + dt * 1.4); const ease = this.glide * this.glide * (3 - 2 * this.glide), sway = Math.sin(t * 0.13);
    const at = this.solo ? new THREE.Vector3(PX, 0.95, PZ) : new THREE.Vector3(CX + 0.4, tall ? 1.4 : 1.7, CZ - 1), eye = this.solo ? new THREE.Vector3(PX + 0.4, 2.7, PZ + 7) : new THREE.Vector3(CX - 1.6 + sway * 1.5, 4.1, CZ + (tall ? 17.5 : 12.5)), k = this.glide >= 1 ? 1 : ease * ease;
    if (!this.at.lengthSq()) { this.at.copy(at); this.eye.copy(eye); } this.at.lerp(at, k); this.eye.lerp(eye, k);
    cam.position.copy(this.eye); cam.lookAt(this.at); cam.aspect = this.w / this.h; cam.fov = this.solo ? (tall ? 44 : 30) : tall ? 42 : 30;
    // The subject sits beside the text on a wide screen, and clear of it on a tall one.
    const [fx0, fy0] = tall ? [0.5, this.solo ? 0.27 : 0.74] : [this.solo ? 0.76 : 0.71, this.solo ? 0.48 : 0.6]; cam.setViewOffset(this.w, this.h, (0.5 - fx0) * this.w, (0.5 - fy0) * this.h, this.w, s.drawHeight); cam.updateMatrixWorld();
    shared.uHaze.value.set(this.solo ? 9 : 15, this.solo ? 0.05 : 0.032); this.land?.show(-RIM, H + RIM, !lit);
    for (const p of this.scenery()) this.batch(p.name, p.seed).put(p.x, p.y, p.z, p.a, p.r, { phase: p.seed });
    for (const a of this.actors) {
      const unit = a.id in UNITS, drift = a.roam ? Math.sin(t * 0.4 + a.phase) : 0;
      this.batch(a.id, undefined, unit && s.level.samples > 2).put(a.x + drift * 0.5, a.h + (a.roam ? Math.sin(t * 1.3 + a.phase) * 0.12 : 0), a.z + drift * 0.2, a.yaw + drift * 0.15, a.k, { phase: a.phase + 9, aim: unit ? Math.sin(t * 0.35 + a.phase) * 0.35 : a.yaw + Math.sin(t * 0.3) * 0.6, lit: 0.4, team: blue, work: unit ? 0 : 1, recoil: !unit && a.x > CX + 5 ? Math.max(0, Math.sin(t * 0.7)) * (this.f === 'bloom' ? -0.7 : 1) : 0 });
      if (unit) this.glow.add(a.x, a.z, this.f === 'compact' && !a.h ? 3.4 : 2, lin(FIRE[this.f][1]), 0.6, this.f === 'compact' && !a.h, a.yaw); else this.glow.add(a.x + Math.cos(a.yaw) * 1.3, a.z + Math.sin(a.yaw) * 1.3, 4, lin(FIRE[this.f][1]), 1.5 + 0.2 * Math.sin(t * 1.7 + a.phase));
      if (!lit || a.h) fx.mark('shade', a.x, a.z, unit ? 0.9 : 2.1, BLACK, 1, a.h ? 0.35 : 0.6);
    }
    if (this.solo) {
      this.spin += dt * 0.55; const u = UNITS[this.solo], m = s.model(this.solo, u.faction), air = u.role === 'flyer', size = Math.min(1.45 / Math.max(m.rx, m.rz), 2.3 / Math.max(0.6, m.top));
      this.batch(this.solo, undefined, true).put(PX, air ? 1 + Math.sin(t * 1.4) * 0.07 : 0.06, PZ, -this.spin, size, { phase: 3, dist: t * 0.4, lit: 1, team: blue, aim: 0 }); fx.mark('shade', PX, PZ, 1.7, BLACK, 1, 0.6); fx.mark('ring', PX, PZ, 2, lin(FIRE[this.f][1]), 1.2, 0.9, 0.05); fx.mark('glow', PX, PZ, 3, lin(FIRE[this.f][1]), 0.12, 1);
    }
    // War on the far side of the ridge.
    if ((this.shell -= dt) < 0 && !this.solo) { this.shell = 2.5 + Math.random() * 5; fx.blast(CX - 14 + Math.random() * 30, -4 - Math.random() * 5, 1.6 + Math.random(), this.f, 1); }
    if (!this.still) { fx.step(dt, [this.eye.x - 9, this.eye.z - 16, this.eye.x + 9, this.eye.z - 2]); } fx.draw(); this.glow.draw(0.9); for (const b of this.batches.values()) b.commit();
    const o = s.sun.shadow.camera, span = this.solo ? 5 : 13; s.sun.shadow.bias = -0.003; s.sun.intensity = this.bio.sunK * 0.85; if (this.solo) s.sun.position.set(this.at.x - 14, 15, this.at.z + 5); else s.sun.position.set(this.at.x - 17, 12, this.at.z - 5); s.sun.target.position.set(this.at.x, 0, this.at.z - (this.solo ? 0 : 2)); if (o.right !== span) { o.left = o.bottom = -span; o.right = o.top = span; o.near = 4; o.far = 60; o.updateProjectionMatrix(); }
    s.post.render(s.scene, cam, t);
  }
  private scenery() {
    const { high, edge } = this.bio, h = this.land!.height, put = (name: string, x: number, z: number, r: number, a: number, seed: number) => ({ name, x, z, y: h(x, z) - 0.06, r, a, seed });
    return [put(high[0], 13, 5, 1.2, 0.4, 0), put(edge[1], 27, 3.6, 1.3, 2, 1), put(high[1], 33.5, 6.5, 1.3, 0.2, 2), put(edge[0], 6, 6.5, 1.4, 1.1, 1), put(edge[3], 20, -5, 1.7, 0.3, 2), put(edge[2], 34, -7, 2.2, 2.4, 0), put(high[0], 6.5, -6, 2, 0.8, 2)];
  }
  dispose() {
    cancelAnimationFrame(this.raf); this.watch.disconnect(); for (const b of this.batches.values()) b.dispose(); this.fx.dispose(); this.glow.dispose(); this.land?.mesh.removeFromParent(); this.land?.dispose(); this.dome.removeFromParent(); this.dome.geometry.dispose(); this.dish.dispose(); this.state.dispose();
    this.s.onRestore = null; shared.uState.value = null; shared.uStyle.value.set(0, 0); shared.uHaze.value.set(0, 0); this.s.sun.shadow.camera.right = 0; this.s.sun.shadow.bias = -0.0008; this.s.canvas.classList.remove('back'); this.s.canvas.remove();
  }
}
const BLACK = new THREE.Color('#000000');
