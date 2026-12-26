// Shots, fire, smoke, light and ground marks. Purely cosmetic, so it may use real randomness.
import * as THREE from 'three';
import type { FactionId } from '../sim/data.ts';
import type { Biome } from './biome.ts';
import type { Glow } from './glow.ts';
import { FIRE } from './palette.ts';
import { LIGHTS, PARS, shared } from './surface.ts';

const cache = new Map<string, THREE.Color>();
/** Hex color as linear light, cached. */
export const lin = (hex: string) => { let c = cache.get(hex); if (!c) cache.set(hex, (c = new THREE.Color(hex))); return c; };
const lum = new THREE.Color();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A pile of flat cards drawn in one call. `layout` lists each per-card attribute and its size. */
class Cards {
  mesh: THREE.Mesh; n = 0; private buf: THREE.InstancedInterleavedBuffer; private data: Float32Array; private stride: number; private max: number; private geo = new THREE.InstancedBufferGeometry();
  constructor(layout: [string, number][], max: number, vertex: string, fragment: string, order: number, offset = false) {
    this.stride = layout.reduce((s, l) => s + l[1], 0); this.max = max; this.data = new Float32Array(max * this.stride);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, this.stride); this.buf.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    let o = 0; for (const [name, k] of layout) { this.geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buf, k, o)); o += k; }
    const mat = new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: `${layout.map(([n, k]) => `attribute ${k > 1 ? `vec${k}` : 'float'} ${n};`).join('')}varying vec2 q;varying vec4 vC,vP;varying vec3 vW;uniform float uTime;\n${vertex}`, fragmentShader: `varying vec2 q;varying vec4 vC,vP;varying vec3 vW;\n${PARS}\n${fragment}`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: offset, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  push(...v: number[]) { if (this.n < this.max) this.data.set(v, this.n++ * this.stride); }
  commit() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * this.stride); this.buf.needsUpdate = true; this.n = 0; }
  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

export const MARK = { shade: 0, ring: 1, glow: 2, corners: 3, arc: 4, plot: 5 } as const;
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; r0: number; r1: number; spin: number; rot: number; t: number; life: number; r: number; g: number; b: number; a: number; add: number; tex: number; grav: number; drag: number }
interface Streak { a: [number, number, number]; b: [number, number, number]; c: THREE.Color; k: number; w: number; t: number; life: number; style: number }
interface Flash { x: number; y: number; z: number; c: THREE.Color; k: number; r: number; t: number; life: number }
interface Ping { x: number; z: number; r: number; c: THREE.Color; t: number; life: number }
type P3 = [number, number, number];

export class Fx {
  private bits: Bit[] = []; private streaks: Streak[] = []; private flashes: Flash[] = []; private pings: Ping[] = [];
  private marks = new Cards([['iP', 3], ['iS', 2], ['iC', 4], ['iK', 3]], 900, `
void main(){q=position.xy;vC=iC;vP=vec4(iK,iS.x);float c=cos(iK.z),s=sin(iK.z);vec2 o=position.xy*iS;vec3 p=iP+vec3(c*o.x-s*o.y,0.,s*o.x+c*o.y);vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, `
void main(){float k=vP.x,l=length(q),a=0.,px=fwidth(l)*1.2,add=0.;
if(k<.5)a=pow(max(0.,1.-l),1.3);
else if(k<1.5){float w=vP.y/vP.w;a=smoothstep(px,0.,abs(l-1.+w)-w*.5)+.06*step(l,1.);}
else if(k<2.5){a=pow(max(0.,1.-l),2.2);add=1.;}
else if(k<3.5){vec2 e=abs(q);float m=max(e.x,e.y),w=vP.y/vP.w;a=smoothstep(0.,fwidth(m),m-1.+w)*step(1.-.55/vP.w,min(e.x,e.y))+.018;}
else if(k<4.5){float w=vP.y/vP.w;a=smoothstep(px,0.,abs(l-1.+w)-w*.5)*smoothstep(.66,.72,q.x/max(l,.01));}
else{vec2 e=abs(q);float m=max(e.x,e.y),w=vP.y/vP.w;a=.22+.78*step(1.-w,m)+.14*step(.92,max(fract(q.x*vP.w+vP.w),fract(q.y*vP.w+vP.w)));}
a*=vC.a;if(a<.004)discard;gl_FragColor=vec4(vC.rgb*a,a*(1.-add));}`, 1, true);
  private cards = new Cards([['iP', 3], ['iS', 2], ['iC', 4], ['iK', 2]], 1100, `
void main(){q=position.xy;vC=iC;vP=vec4(iK,iS.y,0.);float c=cos(iS.y),s=sin(iS.y);vec4 v=viewMatrix*vec4(iP,1.);v.xy+=vec2(c*q.x-s*q.y,s*q.x+c*q.y)*iS.x;vW=iP;gl_Position=projectionMatrix*v;
// Test depth as if the puff sat nearer the camera, so the ground never slices it in a straight line.
v.z+=iS.x*1.1;vec4 n=projectionMatrix*v;gl_Position.z=n.z/n.w*gl_Position.w;}`, `
void main(){float l=length(q);if(l>1.)discard;float a;
if(vP.y<.5)a=pow(1.-l,2.4);
else if(vP.y<1.5){float n=texture2D(uNoise,q*.16+vP.z*.7).r;a=smoothstep(1.,.15,l+(n-.5)*1.5)*smoothstep(1.,.45,l);}
else a=smoothstep(1.,.4,l);
a*=vC.a;gl_FragColor=vec4(vC.rgb*a,a*(1.-vP.x));}`, 3);
  private lines = new Cards([['iA', 3], ['iB', 3], ['iC', 4], ['iK', 3]], 420, `
void main(){vec4 a=viewMatrix*vec4(iA,1.),b=viewMatrix*vec4(iB,1.);vec2 d=b.xy-a.xy;float len=max(length(d),.001);d/=len;float t=position.x*.5+.5;q=vec2(t,position.y);vC=iC;vP=vec4(iK,len);
vec4 v=mix(a,b,t);v.xy+=vec2(-d.y,d.x)*position.y*iK.x*4.+d*position.x*iK.x*2.;vW=mix(iA,iB,t);gl_Position=projectionMatrix*v;}`, `
void main(){float y=abs(q.y)*4.,k=vP.y,s=1.;
if(vP.z<.5){float h=k*1.5;s=smoothstep(h-.5,h,q.x)*smoothstep(h+.03,h,q.x);}
else if(vP.z<1.5){y=abs(q.y*4.+sin(q.x*vP.w*5.-uTime*40.)*.8*sin(q.x*3.14));s=1.-k;}
else if(vP.z>2.5){s=smoothstep(0.,.35,q.x)*smoothstep(1.,.8,q.x);y=abs(q.y)*2.;}
else{float h=k*1.35;s=smoothstep(h-.3,h,q.x)*smoothstep(h+.04,h,q.x);y=abs(q.y*4.+sin(q.x*vP.w*7.)*.5);}
float core=smoothstep(1.1,.5,y),halo=pow(max(0.,1.-y/4.),2.)*.3;vec3 c=mix(vC.rgb,vec3(dot(vC.rgb,vec3(.6))),core*.45)*core+vC.rgb*halo;gl_FragColor=vec4(c*s*vC.a,0.);}`, 2);
  height: (x: number, z: number) => number = () => 0;
  /** Weather: embers, dust or drizzle, and low mist, set by the map. */
  air: Biome['air'] | null = null; mist: Biome['mist'] | null = null; private drift = 0; private clock = 0;
  /** Rough weather, and whether this device can afford all of it. */ storm: Biome['storm']; rich = true; /** The color of what a sideways storm carries. */ blown = '#e8c48c'; private view: [number, number, number, number] = [0, 0, 1, 1];
  /** How hard the ground just shook, 0 to 1. The renderer turns it into camera motion. */
  jolt: (x: number, z: number, k: number) => void = () => {};

  /** Where light that falls on the surroundings goes. */
  glow: Glow | null = null;
  /** Marks the ground for good: a burn, or a crater where the blast was big enough. */
  scar: (x: number, z: number, r: number, crater: boolean) => void = () => {};

  constructor(scene: THREE.Scene) { scene.add(this.marks.mesh, this.lines.mesh, this.cards.mesh); }
  dispose() { for (const c of [this.marks, this.cards, this.lines]) { c.mesh.removeFromParent(); c.dispose(); } }

  mark(kind: keyof typeof MARK, x: number, z: number, rx: number, color: THREE.Color, k: number, a: number, width = 0.05, rot = 0, rz = rx, y = 0.03) { this.marks.push(x, y, z, rx, rz, color.r * k, color.g * k, color.b * k, a, MARK[kind], width, rot); }
  card(x: number, y: number, z: number, r: number, color: THREE.Color, k: number, a: number, add = 1, tex = 0, rot = 0) { this.cards.push(x, y, z, r, rot, color.r * k, color.g * k, color.b * k, a, add, tex); }
  private bit(x: number, y: number, z: number, v: number, up: number, r0: number, r1: number, life: number, color: string, k: number, a: number, add: number, tex: number, grav = 0, drag = 2) {
    if (this.bits.length > 700) return;
    const h = Math.random() * 6.283, s = v * (0.3 + Math.random() * 0.7), c = lin(color);
    this.bits.push({ x, y, z, vx: Math.cos(h) * s, vy: up * (0.5 + Math.random() * 0.6), vz: Math.sin(h) * s, r0, r1, spin: rnd(-1, 1), rot: Math.random() * 6, t: 0, life: life * rnd(0.7, 1.2), r: c.r * k, g: c.g * k, b: c.b * k, a, add, tex, grav, drag });
  }
  flash(x: number, y: number, z: number, color: string, k: number, r: number, life: number) { this.flashes.push({ x, y, z, c: lin(color), k, r, t: 0, life }); }
  ping(x: number, z: number, color: string, r = 0.9, life = 0.5) { this.pings.push({ x, z, r, c: lin(color), t: 0, life }); }

  shot(a: P3, b: P3, f: FactionId, heavy: boolean, melee: boolean) {
    const [hot, body] = FIRE[f];
    if (melee) {
      for (let i = 0; i < 5; i++) this.bit(...b, 2.4, 1.6, 0.07, 0.02, 0.3, hot, 3, 1, 1, 2, 7);
      this.flashes.push({ x: b[0], y: b[1], z: b[2], c: lin(body), k: 1.4, r: 1.6, t: 0, life: 0.12 }); this.bit(...b, 0, 0, 0.36, 0.5, 0.12, hot, 1.4, 0.8, 1, 0); return;
    }
    this.streaks.push({ a, b, c: lin(f === 'choir' ? body : hot), k: f === 'choir' ? 4 : 4.5, w: heavy ? 0.045 : 0.03, t: 0, life: f === 'choir' ? 0.24 : f === 'bloom' ? 0.2 : 0.13, style: f === 'compact' ? 0 : f === 'choir' ? 1 : 2 });
    this.bit(...a, 0, 0, heavy ? 0.62 : 0.46, 0.3, 0.09, hot, 2, 1, 1, 0); this.flash(...a, body, 1.6, 2.4, 0.1);
    this.bit(...b, 0, 0, 0.4, 0.6, 0.14, body, 1.5, 0.9, 1, 0); for (let i = 0; i < 3; i++) this.bit(...b, 2, 1.8, 0.055, 0.02, 0.3, hot, 3, 1, 1, 2, 7);
  }
  launch(a: P3, f: FactionId) {
    const [hot, body] = FIRE[f]; this.flash(...a, body, 5, 4, 0.2); this.bit(...a, 0, 0, 1.1, 0.7, 0.14, hot, 2.4, 1, 1, 0);
    for (let i = 0; i < 6; i++) this.bit(...a, 0.8, 0.7, 0.25, 0.8, 0.9, f === 'compact' ? '#4a4845' : body, f === 'compact' ? 1 : 0.35, 0.4, f === 'compact' ? 0 : 1, 1);
  }
  blast(x: number, z: number, r: number, f: FactionId, big = 1) {
    const [hot, body] = FIRE[f], y = 0.35, n = Math.round(9 * big), dust = f === 'compact' ? '#25221f' : f === 'bloom' ? '#2b3418' : '#2a2640';
    this.flash(x, 1.1, z, body, 9 * big, r * 3.4 + 1.5, 0.45); this.bit(x, y + 0.3, z, 0, 0, r * 1.3, r * 1.7, 0.2, hot, 3, 1, 1, 0);
    for (let i = 0; i < n; i++) this.bit(x + rnd(-r, r) * 0.4, y, z + rnd(-r, r) * 0.4, r * 1.6, 1.2, r * 0.45, r * 0.85, 0.42, i % 2 ? hot : body, 1.7, 0.85, 1, 1, 0, 3);
    for (let i = 0; i < n; i++) this.bit(x + rnd(-r, r) * 0.5, y, z + rnd(-r, r) * 0.5, r * 0.8, 1.1, r * 0.4, r * 1.2, 1.3 * big, dust, 1, 0.6, 0, 1, -0.2, 1.6);
    for (let i = 0; i < n * 1.6; i++) this.bit(x, y, z, r * 4, 4.5, 0.075, 0.02, 0.7, hot, 4, 1, 1, 2, 9, 0.6);
    this.scar(x, z, r * (big < 1 ? 1.1 : 1.5), r >= 1 && big >= 1); this.pings.push({ x, z, r: r * 1.6, c: lin(body), t: 0, life: 0.35 }); this.jolt(x, z, Math.min(1, 0.22 * r * big));
    // A skirt of dust races outward along the ground, and clods jump out of the middle.
    for (let i = 0; i < 12 * big; i++) { const h = (i / (12 * big)) * 6.283, v = r * rnd(2.2, 3.2); if (this.bits.length < 700) { const c = lin(dust); this.bits.push({ x: x + Math.cos(h) * r * 0.4, y: 0.15, z: z + Math.sin(h) * r * 0.4, vx: Math.cos(h) * v, vy: 0.25, vz: Math.sin(h) * v, r0: r * 0.22, r1: r * 0.75, spin: rnd(-1, 1), rot: h, t: 0, life: rnd(0.7, 1.1), r: c.r * 1.5, g: c.g * 1.5, b: c.b * 1.5, a: 0.5, add: 0, tex: 1, grav: 0, drag: 3.2 }); } }
    for (let i = 0; i < 7 * big; i++) this.bit(x, 0.2, z, r * 2, 5.5, 0.11, 0.09, 0.9, '#17151a', 1, 1, 0, 2, 11, 0.4);
  }
  death(x: number, y: number, z: number, size: number, f: FactionId, building: boolean) {
    if (building) { this.blast(x, z, size * 0.9, f, 2.2); for (let i = 0; i < 16; i++) this.bit(x + rnd(-size, size), 0.5, z + rnd(-size, size), 0.3, 1.1, 0.7, 1.7, 3.2, '#1b1a1c', 1, 0.7, 0, 1, -0.25, 0.9); return; }
    const [hot, body] = FIRE[f], dust = f === 'compact' ? '#23211f' : f === 'bloom' ? '#5b2030' : '#2b2744';
    this.flash(x, y + 0.6, z, body, 4, 3, 0.25); this.bit(x, y + 0.3, z, 0, 0, size * 2, size * 2.6, 0.2, hot, 2.2, 1, 1, 0);
    for (let i = 0; i < 5; i++) { this.bit(x, y + 0.3, z, 1.2, 0.9, size * 0.7, size * 1.1, 0.35, i % 2 ? hot : body, 1.5, 0.8, 1, 1); this.bit(x, y + 0.3, z, 0.8, 0.8, size * 0.6, size * 1.7, 1.2, dust, 1, 0.55, 0, 1, -0.15, 1.6); }
    for (let i = 0; i < 9; i++) this.bit(x, y + 0.3, z, 3.4, 3.6, 0.07, 0.03, 0.6, i % 3 ? hot : dust, i % 3 ? 3 : 1, 1, i % 3 ? 1 : 0, 2, 9, 0.6);
    this.scar(x, z, size * 1.8, false);
  }
  /** Slow plume from chimneys and damaged buildings. */
  smoke(x: number, y: number, z: number, fire = false) { this.bit(x, y, z, 0.12, 0.75, 0.16, 0.62, 2.4, '#33343a', 1, 0.34, 0, 1, -0.12, 0.3); if (fire) for (let i = 0; i < 2; i++) this.bit(x + rnd(-0.2, 0.2), y - 0.2, z + rnd(-0.2, 0.2), 0.2, 0.9, 0.24, 0.07, 0.55, i ? '#ff6a26' : '#ffb765', 1.7, 0.8, 1, 1); }
  spark(x: number, y: number, z: number, color: string) { this.bit(x, y, z, 1.6, 1.8, 0.055, 0.02, 0.45, color, 3.5, 1, 1, 2, 7); }

  step(dt: number, view: [number, number, number, number]) {
    for (const a of [this.bits, this.streaks, this.flashes, this.pings] as { t: number; life: number }[][]) { let n = 0; for (const p of a) if ((p.t += dt) < p.life) a[n++] = p; a.length = n; }
    for (const b of this.bits) {
      const k = Math.exp(-b.drag * dt); b.vx *= k; b.vz *= k; if (b.grav <= 0) b.vy *= k; b.vy -= b.grav * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rot += b.spin * dt;
      if (b.y < 0.04) { b.y = 0.04; b.vy *= -0.35; }
    }
    this.clock += dt; this.view = view; if (!this.air) return; this.drift += dt * this.air.rate;
    while (this.drift > 1) { this.drift--; const x = rnd(view[0], view[2]), z = rnd(view[1], view[3]); const { color, k, add, size, wind } = this.air, c = lin(color), s = rnd(0.6, 1.4); if (this.bits.length < 420) this.bits.push({ x, y: wind[1] < 0 ? rnd(1.5, 4) : rnd(0.1, 1.6), z, vx: wind[0] * s, vy: wind[1] * rnd(0.6, 1.3), vz: wind[2] * s + rnd(-0.1, 0.1), r0: rnd(0.025, 0.05) * size, r1: 0.02 * size, spin: 0, rot: 0, t: 0, life: rnd(3, 6), r: c.r * k, g: c.g * k, b: c.b * k, a: 0.75, add, tex: 2, grav: 0, drag: 0 }); }
  }
  /** Low mist. Each bank keeps its place in the world and wraps around as the view moves. */
  haze(x: number, z: number, span: number) {
    if (!this.mist) return; const [color, a] = this.mist, c = lin(color), W = span * 2.6, H = span * 1.9;
    for (let i = 0; i < 11; i++) {
      const wx = i * 7.31 + this.clock * (0.12 + (i % 3) * 0.06), wz = i * 11.7 + this.clock * 0.03, px = x + ((((wx - x) % W) + W) % W) - W / 2, pz = z + ((((wz - z) % H) + H) % H) - H / 2;
      const edge = Math.min(1, (W / 2 - Math.abs(px - x)) / 4, (H / 2 - Math.abs(pz - z)) / 4); if (edge > 0) this.card(px, 0.1, pz, 4.4 + (i % 4) * 0.8, c, 1, a * edge, 0, 1, i + this.clock * 0.012);
    }
  }
  /** A fountain of fire from a vent. */
  spew(x: number, y: number, z: number) { this.bit(x, y, z, 1.7, 6.2, 0.1, 0.03, 1.5, Math.random() < 0.6 ? '#ff7a26' : '#ffb765', 3.4, 1, 1, 2, 7, 0.25); }
  /** Rain and blowing sand. Every streak is worked out from the clock, so nothing has to be remembered between frames. */
  private weather() {
    if (this.storm !== 2 && this.storm !== 3) return; const [x0, z0, x1, z1] = this.view, W = x1 - x0, H = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, t = this.clock, hash = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); }, wrap = (v: number, c: number, s: number) => c - s / 2 + ((((v - c) % s) + s * 1.5) % s);
    if (this.storm === 3) {
      const c = lin('#9dc3e6'), n = this.rich ? 150 : 80;
      for (let i = 0; i < n; i++) {
        const p = t * (1.7 + hash(i) * 0.5) + hash(i + 0.3) * 9, k = p % 1, d = Math.floor(p) * 7.7 + i, x = wrap(hash(d + 0.1) * 97, cx, W), z = wrap(hash(d + 0.6) * 83, cz, H), y = 7 * (1 - k);
        // Falls for most of its beat, then rings where it landed.
        if (k < 0.82) { const h = y - 1.25; this.lines.push(x - h * 0.16, h, z, x - y * 0.16, y, z, c.r * 0.5, c.g * 0.5, c.b * 0.5, 0.42, 0.011, 0, 3); }
        else if (this.rich || i % 2) { const q = (k - 0.82) / 0.18; this.mark('ring', x + 0.2, z, 0.05 + 0.16 * q, c, 0.45, 0.45 * (1 - q), 0.022); }
      }
      return;
    }
    const c = lin(this.blown), n = this.rich ? 70 : 36, gust = 0.6 + 0.4 * Math.sin(t * 0.5) * Math.sin(t * 0.23 + 1);
    for (let i = 0; i < n; i++) { const v = 8 + hash(i) * 7, x = wrap(hash(i + 0.1) * 97 + t * v, cx, W + 6), z = wrap(hash(i + 0.6) * 83 + t * v * 0.23, cz, H), y = 0.15 + hash(i + 0.8) ** 2 * 2.6, l = 1.3 + hash(i + 0.4) * 2; this.lines.push(x, y, z, x + l, y + 0.03, z + l * 0.23, c.r * 0.55, c.g * 0.55, c.b * 0.55, 0.16 * gust + 0.05, 0.02 + hash(i + 0.2) * 0.025, 0, 3); }
  }
  /** Queues everything alive this frame. Call after the renderer has added its own marks. */
  draw() {
    this.weather();
    for (const p of this.pings) { const k = p.t / p.life; this.mark('ring', p.x, p.z, p.r * (0.3 + 0.7 * Math.sqrt(k)), p.c, 1, 1 - k, 0.08); }
    for (const b of this.bits) { const k = b.t / b.life, fade = b.tex === 1 ? Math.min(1, k * 6) * (1 - k) : 1 - k * k; this.cards.push(b.x, b.y, b.z, b.r0 + (b.r1 - b.r0) * k, b.rot, b.r, b.g, b.b, b.a * fade, b.add, b.tex); }
    for (const s of this.streaks) { const k = s.t / s.life; this.lines.push(...s.a, ...s.b, s.c.r * s.k, s.c.g * s.k, s.c.b * s.k, 1, s.w, k, s.style); }
    const L = [...this.flashes].sort((p, q) => q.k * (1 - q.t / q.life) - p.k * (1 - p.t / p.life));
    // The biggest few light things from where they really are. The rest go to the light map, which has room for all of them.
    for (let i = 0; i < LIGHTS; i++) if (!L[i]) shared.uLC.value[i].set(0, 0, 0);
    L.forEach((f, i) => { const k = f.k * (1 - f.t / f.life) ** 2; if (i < LIGHTS) { shared.uLP.value[i].set(f.x, f.y, f.z, f.r); shared.uLC.value[i].set(f.c.r * k, f.c.g * k, f.c.b * k); this.mark('glow', f.x, f.z, f.r * 0.8, f.c, k * 0.09, 1); } else this.glow?.add(f.x, f.z, f.r, f.c, k * 0.8); });
    // Fire gives off light for as long as it burns.
    if (this.glow) for (const b of this.bits) if (b.add && b.tex === 1 && b.r0 + b.r1 > 0.9) { const k = b.t / b.life; this.glow.add(b.x, b.z, 1.6 + (b.r0 + b.r1), lum.setRGB(b.r, b.g, b.b), 0.22 * (1 - k), false); }
    this.marks.commit(); this.cards.commit(); this.lines.commit();
  }
}
