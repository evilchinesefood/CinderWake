// Turns the state of a match into a picture: 3D scene below, thin 2D layer for bars and lines above.
import * as THREE from 'three';
import { BUILDINGS, FACTIONS, TICK, UNITS } from '../sim/data.ts';
import type { BuildingDef, FactionId, UnitDef } from '../sim/data.ts';
import { isAir } from '../sim/world.ts';
import type { Building, Team, Unit, World } from '../sim/world.ts';
import { biomeOf, nightfall } from './biome.ts';
import type { Biome } from './biome.ts';
import { Camera, VIEW } from './camera.ts';
import { dress } from './dress.ts';
import type { Piece, Site } from './dress.ts';
import { Fx, lin } from './fx.ts';
import { Glow, REACH } from './glow.ts';
import { FIRE, FOE, FRIEND, GAP, GOLD, ICHOR, ORE, PAINT, rgba } from './palette.ts';
import { Prints } from './prints.ts';
import { stage } from './stage.ts';
import type { Stage } from './stage.ts';
import { Batch, shared } from './surface.ts';
import { RIM, makeTerrain } from './terrain.ts';
import type { Terrain } from './terrain.ts';

export { FOE, FRIEND, GOLD, ORE };
export interface Ghost { def: BuildingDef; cx: number; cy: number; ok: boolean }
/** A group being dragged from its button: who, where to, the enemy under the finger, and the finger itself in screen pixels. */
export interface Send { ids: number[]; x: number; y: number; foe: number; /** False while over the buttons, where letting go cancels. */ on: boolean; fx: number; fy: number }
export interface ViewState {
  me: Team; selected: Set<number>; ghost: Ghost | null;
  box: { x0: number; y0: number; x1: number; y1: number } | null; send: Send | null;
}
/** What the eye remembers about a unit between frames: smoothed facing, travel, kick and damage. */
interface Seen { yaw: number; dist: number; kick: number; flash: number; hp: number; x: number; y: number; aim: number; frame: number; puff: number; /** Doors: seconds left open, and how open. Then how busy the building looks. */ hold: number; door: number; work: number }
/** Something destroyed: a burnt unit on its side, or a building going down. */
interface Wreck { name: string; team: Team; lv: number | undefined; f: FactionId; alt: boolean; building: boolean; x: number; y: number; h: number; vh: number; vx: number; vy: number; yaw: number; tip: number; to: number; k: number; top: number; size: number; t: number; life: number; next: number }
interface Shard { seed: number; f: FactionId; alt: boolean; x: number; h: number; y: number; vx: number; vh: number; vy: number; yaw: number; tip: number; spin: number; k: number; t: number; life: number; hot: number }
/** The end of a match: the view flies to the last core and slows down while it comes apart. Times are in seconds. */
interface Finale { t: number; x: number; y: number; size: number; f: FactionId; team: Team; body: Wreck; from: [number, number, number]; zoom: number; cut: boolean; /** Units of the losing side and when each goes down. */ falls: Map<number, number>; gone: Set<number>; began: number }
/** Scenery that shines: how far, how strongly, in what color, and where its lamps are. */
const SHINE: Record<string, { c: string; r: number; k: number; at?: [number, number][] }> = {
  vent: { c: '#ff5a1c', r: 3.6, k: 3 }, mast: { c: '#ffd9a6', r: 5, k: 2.2 }, caps: { c: '#4affb0', r: 3.4, k: 1.5 }, bridge: { c: '#ffd9a6', r: 3.4, k: 2.6, at: [[-4.05, -3.3], [4.05, -3.3], [-4.05, 3.3], [4.05, 3.3]] },
};
/** What has gathered around one base: the pieces, when each appeared, the largest the base has been, and what the list was worked out from. */
interface Decor { pieces: Piece[]; born: Map<string, number>; size: number; key: string }
const FLIGHT = 1.3, CURTAIN = 4.9;
const FLY = 1.55;
/** Height shots leave from, by role. */
const MUZZLE: Record<string, number> = { worker: 0.3, front: 0.45, ranged: 0.6, raider: 0.42, siege: 0.8, flyer: 0, turret: 1.15 };
const turn = (a: number, b: number, k: number) => { let d = (b - a) % 6.28318; if (d > 3.14159) d -= 6.28318; if (d < -3.14159) d += 6.28318; return a + d * k; };
const spot = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
/** Light of raw cinder, and of a work lamp. */
const EMBER = '#ff5414', LAMP = '#ffdcae';
const WHITE = new THREE.Color('#ffffff'), GREY = new THREE.Color('#1b2028'), GOOD = new THREE.Color('#38d977'), BAD = new THREE.Color('#ff3b4e'), BLACK = new THREE.Color('#000000'), pale = PAINT.map(c => new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.25));

export class Renderer {
  canvas: HTMLCanvasElement; over = document.createElement('canvas'); cam = new Camera(); fx: Fx; world: World; view: ViewState; time = 0;
  private s: Stage; private land: Terrain; private glow: Glow; /** How dark it is, and the last value the light was set for. */ private night = 0; private lit = -1; private prints: Prints; private tread = 0; private batches = new Map<string, Batch>(); private eye = new Map<number, Seen>(); private c: CanvasRenderingContext2D; private frame = 0; private dpr = 1;
  private state: THREE.DataTexture; private px: Uint8Array<ArrayBuffer>; private fogA: Float32Array; private mireA: [Float32Array, Float32Array];
  private fog = document.createElement('canvas'); private fogPx: ImageData; private miniBase = document.createElement('canvas');
  private rocks: { x: number; y: number; z: number; r: number; a: number; k: number }[] = []; private props: { name: string; seed: number; x: number; y: number; z: number; r: number; a: number }[] = [];
  private wrecks: Wreck[] = []; private shards: Shard[] = []; private bio: Biome; private claims: [Float32Array, Float32Array]; private claimT = 0;
  private decor: [Decor, Decor] = [{ pieces: [], born: new Map(), size: 0, key: '' }, { pieces: [], born: new Map(), size: 0, key: '' }];
  /** How much camera shake is left. */ private shake = 0;
  private finale: Finale | null = null; /** No thunder or tremors: the match is paused, or the results are up. */ calm = false;
  /** Sounds that belong to the ending, which runs on its own clock. */ cue: (n: 'fall' | 'blast' | 'death' | 'thunder' | 'rumble') => void = () => {};

  /** Seconds to the next lightning or tremor, how far into it we are, and when its sound arrives. */ private sky = { wait: 6, t: 9, boom: -1 }; private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(world: World, view: ViewState, storm = false) {
    this.world = world; this.view = view; this.s = stage(); this.canvas = this.s.canvas; this.over.className = 'over'; this.c = this.over.getContext('2d')!;
    const { w, h } = world.map; this.cam.mapW = w; this.cam.mapH = h;
    this.bio = biomeOf(world.map.def.id, storm); this.s.mood(this.bio); this.prints = new Prints(this.s.gl, w, h, this.s.level.shadow > 0 ? 2048 : 1024);
    this.land = makeTerrain(this.s.gl, world.map, this.bio, this.prints.texture); this.s.scene.add(this.land.mesh); this.glow = new Glow(this.s.gl, w, h); this.glow.bake(this.land.base, this.bio); this.s.onRestore = () => { this.land.repaint(); this.glow.bake(this.land.base, this.bio); this.prints.wipe(); };
    this.fx = new Fx(this.s.scene); this.fx.glow = this.glow; this.fx.height = this.land.height; this.fx.air = this.bio.air; this.fx.mist = this.bio.mist; this.fx.storm = this.bio.storm; if (this.bio.blown) this.fx.blown = this.bio.blown[0];
    this.fx.jolt = (x, z, k) => { const far = Math.hypot(x - this.cam.x, z - this.cam.y); this.shake = Math.min(1, Math.max(this.shake, k * Math.max(0, 1 - far / 16))); };
    this.fx.scar = (x, z, r, crater) => this.prints.stamp(crater ? 'crater' : 'burn', x, z, r, r, Math.random() * 6.28, crater ? 0.9 : 0.78);
    const style = (t: Team) => { const f = world.teams[t].faction; return f === 'compact' ? 2 : f === 'choir' ? 3 : this.alt(t) ? 1 : 0; }; shared.uStyle.value.set(style(view.me), style((1 - view.me) as Team));
    const W = w + RIM * 2, H = h + RIM * 2; this.px = new Uint8Array(W * H * 4); this.state = new THREE.DataTexture(this.px, W, H); this.state.magFilter = this.state.minFilter = THREE.LinearFilter;
    shared.uState.value = this.state; shared.uMap.value.set(RIM, RIM, 1 / W, 1 / H); shared.uFogOn.value = 1;
    this.fogA = new Float32Array(w * h).fill(1); this.mireA = [new Float32Array(w * h), new Float32Array(w * h)]; this.claims = [new Float32Array(w * h), new Float32Array(w * h)];
    this.fog.width = this.miniBase.width = w; this.fog.height = this.miniBase.height = h; this.fogPx = new ImageData(w, h);
    const m = this.miniBase.getContext('2d')!; m.fillStyle = this.bio.mini[0]; m.fillRect(0, 0, w, h); m.fillStyle = this.bio.mini[1]; for (let i = 0; i < w * h; i++) if (world.map.wall[i]) m.fillRect(i % w, (i / w) | 0, 1, 1);
    for (let i = 0; i < w * h; i++) if (world.map.gap[i] || world.map.deck[i]) { m.fillStyle = world.map.gap[i] ? GAP : this.bio.mini[1]; m.fillRect(i % w, (i / w) | 0, 1, 1); }
    this.scatter(); for (let i = 0; i < 40; i++) this.sight(0.1);
  }
  /** Loose stone. Anything big enough to look solid sits on ground that already is. */
  private scatter() {
    const { w, h, wall, gap, deck } = this.world.map;
    const many = Math.round((520 * (w + RIM * 2) * (h + RIM * 2)) / 7300); for (let i = 0; i < many; i++) {
      const x = -RIM + spot(i) * (w + RIM * 2), z = -RIM + spot(i + 0.5) * (h + RIM * 2), cx = Math.floor(x), cy = Math.floor(z), off = cx < 0 || cy < 0 || cx >= w || cy >= h, solid = off || wall[cy * w + cx]; if (!off && (gap[cy * w + cx] || deck[cy * w + cx])) continue;
      const r = solid ? 0.12 + spot(i + 0.2) ** 2 * 0.5 : 0.04 + spot(i + 0.2) ** 3 * 0.11; if (!solid && spot(i + 0.7) > 0.7) continue;
      this.rocks.push({ x, z, r, y: this.land.height(x, z) + r * 0.1, a: spot(i + 0.9) * 6.28, k: (i % 4) + this.bio.stone * 10 });
    }
    // Big scenery stands only where nobody can walk: on the walls, and past the far edges.
    const set = (name: string, i: number, x: number, z: number, r: number) => this.props.push({ name, seed: i % 3, x, z, r, y: this.land.height(x, z) - 0.06, a: ['ribs', 'pipes', 'hulk', 'keel'].includes(name) ? (spot(i + 0.31) - 0.5) * 1.3 + (spot(i + 0.4) > 0.5 ? 3.14 : 0) : spot(i + 0.31) * 6.28 });
    const seen = new Set<string>(); for (const [x, y] of this.world.map.def.decks ?? []) for (const [bx, by] of [[x, y], [w - x, h - y]]) { if (!seen.has(`${bx},${by}`)) this.props.push({ name: 'bridge', seed: 0, x: bx, z: by, r: 1, y: 0, a: 0 }); seen.add(`${bx},${by}`); }
    let n = 0;
    for (const [wx, wy, rx, ry] of this.world.map.def.walls) for (const [ex, ey] of [[wx, wy], [w - wx, h - wy]]) {
      const count = Math.max(1, Math.round((rx * ry) / 4.2));
      for (let j = 0; j < count; j++) {
        const i = n++, a = spot(i + 0.11) * 6.28, d = count > 1 ? 0.3 + spot(i + 0.17) * 0.3 : 0, x = ex + Math.cos(a) * rx * d, z = ey + Math.sin(a) * ry * d;
        if (x > 0 && z > 0 && x < w && z < h) set(this.bio.high[i % this.bio.high.length], i, x, z, Math.min(1.05, Math.min(rx, ry) * 0.42));
      }
    }
    const n2 = Math.round((46 * (w + h)) / 116); for (let j = 0; j < n2; j++) {
      const i = 100 + j, side = j % 4, t = spot(i + 0.13), deep = 2.6 + spot(i + 0.19) * (RIM - 5);
      const [x, z] = side < 2 ? [-6 + t * (w + 12), -deep] : side === 2 ? [-deep, t * h * 0.92] : [w + deep, t * h * 0.92];
      set(this.bio.edge[(j >> 2) % this.bio.edge.length], i, x, z, 0.9 + spot(i + 0.23) * 1.1);
    }
  }
  dispose() {
    for (const b of this.batches.values()) b.dispose(); this.fx.dispose(); this.prints.dispose(); this.glow.dispose(); this.s.hour(0); shared.uHaze.value.set(0, 0); this.land.mesh.removeFromParent(); this.land.dispose(); this.state.dispose(); this.s.onRestore = null; shared.uFogOn.value = 0; shared.uStyle.value.set(0, 0);
    this.canvas.remove(); this.over.remove();
  }
  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect(); if (!r.width || !r.height) return;
    this.s.resize(r.width, r.height); this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.over.width = Math.round(r.width * this.dpr); this.over.height = Math.round(r.height * this.dpr); this.cam.resize(r.width, r.height);
  }
  /** Mirror matches recolor the other side so the armies stay easy to tell apart. */
  alt(team: Team) { return team !== this.view.me && this.world.teams[0].faction === this.world.teams[1].faction; }
  color(team: Team) { const f = FACTIONS[this.world.teams[team].faction]; return this.alt(team) ? f.alt : f.color; }
  private batch(name: string, f: FactionId = 'compact', alt = false, seed?: number): Batch {
    const key = `${name}|${alt}|${seed ?? ''}`; let b = this.batches.get(key);
    if (!b) { b = new Batch(this.s.scene, this.s.model(name, f, alt, seed), this.s.surface, this.s.depth); this.batches.set(key, b); } return b;
  }
  /** The match stops with its last core, and what can be seen stops changing with it, so the ending lights its own circle. */
  private visible(x: number, y: number) { const F = this.finale; if (F && Math.hypot(x - F.x, y - F.y) < 11) return true; return this.world.teams[this.view.me].visible[this.world.cell(x, y)] !== 0; }
  /** Which version of a unit to draw. Workers do not fight, so theirs never changes. */
  private level(d: UnitDef, team: Team) { return d.role === 'worker' ? undefined : this.world.teams[team].upgrade || undefined; }
  /** Height of a unit's middle, for aiming taps at what is drawn. */
  lift(u: Unit) { return isAir(u) ? FLY : 0.25; }

  consume(events: World['events']) {
    const me = this.view.me;
    // Runs once per step of the match, so units leave tracks even while you are looking elsewhere.
    if (++this.tread % 3 === 0) for (const u of this.world.units) if (this.world.canSee(me, u)) this.prints.walk(u.id, u.def, u.x, u.y);
    const over = events.find(e => e.k === 'over');
    for (const e of events) {
      if (e.k === 'alert' || e.k === 'over') continue;
      if (over && !this.finale && e.k === 'death' && e.building && e.team !== over.winner && BUILDINGS[e.def].role === 'core') { this.end(e); continue; }
      if (e.k === 'upgraded') {
        // New parts arrive with a flash on every fighter you can see.
        for (const u of this.world.units) if (u.team === e.team && u.def.role !== 'worker' && this.world.canSee(me, u)) { const h = isAir(u) ? FLY : 0.4; this.fx.ping(u.x, u.y, e.team === me ? FRIEND : FOE, u.def.radius * 3.4); this.fx.flash(u.x, h + 0.7, u.y, '#ffffff', 2, 2.4, 0.4); for (let i = 0; i < 4; i++) this.fx.spark(u.x, h + 0.2, u.y, '#ffffff'); }
        continue;
      }
      if (e.k === 'shot' || e.k === 'launch') { const s = this.eye.get(e.id); if (s) s.kick = 1; }
      const x = e.k === 'shot' ? e.x1 : e.x, y = e.k === 'shot' ? e.y1 : e.y, f = this.world.teams[e.team].faction;
      if (e.team !== me && !this.visible(x, y)) continue;
      if (e.k === 'shot' || e.k === 'launch') {
        const u = UNITS[e.def], role = u?.role ?? 'turret', x0 = e.k === 'shot' ? e.x0 : e.x, y0 = e.k === 'shot' ? e.y0 : e.y, a = e.k === 'shot' ? Math.atan2(y - y0, x - x0) : this.eye.get(e.id)?.yaw ?? 0, reach = u ? u.radius * 1.25 : 0.95;
        const from: [number, number, number] = [x0 + Math.cos(a) * reach, role === 'flyer' ? FLY - 0.1 : MUZZLE[role], y0 + Math.sin(a) * reach];
        if (e.k === 'launch') { this.fx.launch(from, f); continue; }
        this.fx.shot(from, [x, e.air ? FLY : 0.4, y], f, (u?.damage ?? 17) > 15, !!u && u.range < 2.2 && role !== 'raider' || role === 'worker');
      } else if (e.k === 'blast') this.fx.blast(e.x, e.y, e.r, f);
      else if (e.k === 'death') { this.fx.death(e.x, UNITS[e.def]?.role === 'flyer' ? FLY : 0, e.y, e.size, f, e.building); this.wreck(e); }
      else if (e.k === 'trained') this.open(e.x, e.y, e.team);
      if (e.k === 'trained' || e.k === 'built') this.fx.ping(e.x, e.y, FIRE[f][0], e.k === 'built' ? 2.6 : 0.9);
    }
  }

  /** The last core has been beaten. From here on the picture runs by itself, since the match has stopped. */
  private end(e: { x: number; y: number; def: string; team: Team; size: number; building: boolean }) {
    const { cam, world: w } = this, body = this.wreck(e, -1); body.life = Infinity; body.next = -0.9;
    this.finale = { t: 0, x: e.x, y: e.y, size: e.size, f: body.f, team: e.team, body, from: [cam.x, cam.y, cam.zoom], zoom: Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.vh / 8.6, cam.vw / 7.5)), cut: matchMedia('(prefers-reduced-motion: reduce)').matches, gone: new Set(), began: performance.now(),
      falls: new Map(w.units.filter(u => u.team === e.team).map(u => [u.id, Math.min(CURTAIN - 0.4, 2 + Math.hypot(u.x - e.x, u.y - e.y) / 9 + Math.random() * 0.4)])) };
    cam.stop(); cam.top = cam.bottom = 0; this.cue('fall');
  }
  /** True once the ending has played, or right away when there is none to play. */
  get settled() { const F = this.finale; return !F || F.t >= CURTAIN || performance.now() - F.began > 9000; }
  get ending() { return !!this.finale; }
  /** Jumps to the last picture of the ending. */
  settle() {
    const F = this.finale; if (!F || F.t >= CURTAIN) return; F.t = CURTAIN; if (F.body.t < 0) this.burst(F.body, 20); F.body.t = Math.max(F.body.t, 1.6); F.body.next = 0;
    for (const id of F.falls.keys()) F.gone.add(id); F.falls.clear();
  }
  /** Moves the ending along and returns how much time passes in the picture, which is less than on the clock. */
  private direct(dt: number): number {
    const F = this.finale!, { cam, world: w } = this, ease = (a: number, b: number) => { const k = Math.max(0, Math.min(1, (F.t - a) / (b - a))); return k * k * (3 - 2 * k); }; F.t += dt;
    // Closing in, then stepping aside to leave room for the results.
    const go = F.cut ? 1 : ease(0, FLIGHT), side = ease(CURTAIN - 0.6, CURTAIN + 0.5), z = F.zoom * (F.cut ? 1 : 1 + 0.08 * ease(FLIGHT, CURTAIN)), [x, y, zoom] = F.from, wide = cam.vw > cam.vh;
    cam.zoom = zoom * (z / zoom) ** go; cam.x = x + (F.x + (wide ? (side * cam.vw * 0.17) / cam.zoom : 0) - x) * go; cam.y = y + (F.y - 0.5 + (wide ? 0 : (side * cam.vh * 0.2) / (cam.zoom * cam.sin)) - y) * go;
    for (const [id, at] of F.falls) if (F.t >= at) {
      F.falls.delete(id); F.gone.add(id); const u = w.byId.get(id); if (u?.kind !== 'unit' || !w.canSee(this.view.me, u)) continue;
      this.fx.death(u.x, isAir(u) ? FLY : 0, u.y, u.def.radius, u.def.faction, false); this.wreck({ x: u.x, y: u.y, def: u.def.id, team: u.team, size: u.def.radius, building: false }); this.cue('death');
    }
    return dt * (1 - 0.55 * ease(0.2, FLIGHT) + 0.55 * ease(CURTAIN - 1, CURTAIN));
  }
  /** Holds the nearest building's door open for a unit that just came out. */
  private open(x: number, y: number, team: Team) {
    let best = 9, who = 0; for (const b of this.world.buildings) if (b.team === team && b.done) { const d = Math.hypot(b.x - x, b.y - y) - b.def.size / 2; if (d < best) { best = d; who = b.id; } }
    const s = this.eye.get(who); if (s) s.hold = 0.9;
  }
  /** Leaves something behind: the burnt body, and pieces that fly off, bounce and settle. */
  private wreck(e: { x: number; y: number; def: string; team: Team; size: number; building: boolean }, t = 0): Wreck {
    const u = UNITS[e.def], d = u ?? BUILDINGS[e.def], f = d.faction, alt = this.alt(e.team), air = u?.role === 'flyer', k = this.s.scale(e.def), h = air ? FLY : 0;
    let yaw = e.building ? (BUILDINGS[e.def].role === 'turret' ? 0 : Math.PI / 2) : Math.random() * 6.28; if (u) { let near = 0.8; for (const s of this.eye.values()) { const q = Math.hypot(s.x - e.x, s.y - e.y); if (q < near) { near = q; yaw = s.yaw; } } }
    if (this.wrecks.length > 44) this.wrecks.splice(this.wrecks[0] === this.finale?.body ? 1 : 0, 1);
    if (e.building) this.prints.stamp('burn', e.x, e.y, e.size * 1.7, e.size * 1.7, yaw, 0.95);
    const body: Wreck = { name: e.def, team: e.team, lv: u ? this.level(u, e.team) : undefined, f, alt, building: e.building, x: e.x, y: e.y, h, vh: air ? 0.6 : 0, vx: Math.cos(yaw) * (air ? 1.4 : 0), vy: Math.sin(yaw) * (air ? 1.4 : 0), yaw, tip: 0, to: (Math.random() < 0.5 ? -1 : 1) * (e.building ? 0.1 : 0.16 + Math.random() * 0.2), k, top: this.s.model(e.def, f, alt).top * k, size: e.size, t, life: e.building ? 26 : f === 'bloom' ? 9 : 17, next: 0.15 }; this.wrecks.push(body);
    if (t >= 0) this.burst(body, e.building ? 20 : u.role === 'worker' ? 3 : 4 + Math.round(e.size * 3));
    return body;
  }
  private burst(e: Wreck, n: number) {
    const { f, alt, h } = e, base = f === 'compact' ? 0 : f === 'bloom' ? 2 : 4;
    for (let i = 0; i < n; i++) {
      if (this.shards.length > 150) this.shards.shift(); const a = Math.random() * 6.28, v = (e.building ? 3.4 : 2.2) * (0.35 + Math.random());
      this.shards.push({ seed: base + (i % 2), f, alt, x: e.x + Math.cos(a) * e.size * 0.5, y: e.y + Math.sin(a) * e.size * 0.5, h: h + 0.3 + Math.random() * (e.building ? 1.2 : 0.3), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: 2.5 + Math.random() * (e.building ? 4 : 2.6), yaw: a, tip: a, spin: (Math.random() - 0.5) * 16, k: (e.building ? 0.5 : 0.3) * (0.5 + Math.random() * 0.8), t: 0, life: (e.building ? 20 : 11) * (0.7 + Math.random() * 0.5), hot: Math.random() < 0.5 ? 1 : 0 });
    }
  }
  private remains(dt: number, on: (x: number, y: number, r?: number) => boolean) {
    const { fx } = this, keep = <T extends { t: number; life: number }>(a: T[]) => { let n = 0; for (const p of a) if ((p.t += dt) < p.life) a[n++] = p; a.length = n; }; keep(this.wrecks); keep(this.shards);
    for (const w of this.wrecks) {
      const sink = Math.max(0, w.t - w.life + 3) / 3, see = on(w.x, w.y, 2) && this.visible(w.x, w.y);
      if (w.building) {
        // Down in stages: it shudders, drops, and stays as a burnt stump until the ground takes it.
        const go = Math.max(0, Math.min(1, w.t / 1.5)), fall = go * go, shiver = (1 - go) * 0.07;
        if (w === this.finale?.body) {
          // The last one goes off twice: when it gives way, and when it hits the ground.
          const was = w.t - dt, r = w.size;
          if (was < 0 && w.t >= 0) { fx.death(w.x, 0, w.y, r, w.f, true); this.burst(w, 26); fx.ping(w.x, w.y, FIRE[w.f][0], r * 5, 1.1); this.cue('blast'); }
          if (was < 1.4 && w.t >= 1.4) { fx.blast(w.x, w.y, r * 0.8, w.f, 1.8); this.burst(w, 18); fx.ping(w.x, w.y, FIRE[w.f][1], r * 7, 1.4); this.cue('blast'); }
          fx.flash(w.x, 1.4, w.y, FIRE[w.f][0], w.t < 1.5 ? 3 + 2 * Math.sin(w.t * 23) : 1.2, r * 4.5, 0.07);
        }
        if (w.t < 1.5 && w.t > w.next && see) { w.next += 0.16; const a = Math.random() * 6.28, r = Math.random() * w.size; fx.blast(w.x + Math.cos(a) * r, w.y + Math.sin(a) * r, 0.45 + Math.random() * 0.4, w.f, 0.5); }
        else if (w.t > 1.5 && w.t > w.next && see) { w.next = w.t + 0.35; if (sink < 0.4) fx.smoke(w.x + (Math.random() - 0.5) * w.size, w.top * 0.2, w.y + (Math.random() - 0.5) * w.size, w.t < 9); }
        if (see) this.batch(w.name, w.f, w.alt).put(w.x + Math.sin(w.t * 71) * shiver, -w.top * ((w === this.finale?.body ? 0.56 : 0.76) * fall + 0.4 * sink), w.y + Math.cos(w.t * 57) * shiver, w.yaw + fall * 0.05, w.k, { tip: w.to * fall, harm: w.t < 1.5 ? 0.6 + 0.3 * go : 0.995, team: lin(PAINT[w.team === this.view.me ? 0 : 1]) });
        continue;
      }
      if (w.h > 0) { w.vh -= dt * 7; w.h += w.vh * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.tip -= dt * 0.9; if (see && Math.random() < dt * 30) fx.smoke(w.x, w.h, w.y, true); if (w.h <= 0) { w.h = 0; if (see) fx.blast(w.x, w.y, 0.6, w.f, 0.5); } }
      else w.tip += (w.to - w.tip) * Math.min(1, dt * 9);
      if (!see) continue;
      if (w.t < 5 && w.f === 'compact' && Math.random() < dt * 3) fx.smoke(w.x, 0.3, w.y);
      this.batch(w.name, w.f, w.alt, w.lv).put(w.x, w.h - 0.05 - sink * (w.top + 0.3), w.y, w.yaw, w.k, { tip: w.tip, harm: 0.995 }); fx.mark('shade', w.x, w.y, w.size * 1.5, BLACK, 1, 0.5 * (1 - sink));
    }
    for (const p of this.shards) {
      if (p.vh || p.h > 0.06) {
        p.vh -= dt * 11; p.h += p.vh * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.tip += p.spin * dt; p.yaw += p.spin * 0.4 * dt;
        if (p.h < 0.06) { p.h = 0.06; if (p.vh < -1.4) { p.vh *= -0.32; p.vx *= 0.5; p.vy *= 0.5; p.spin *= 0.5; } else { p.vh = 0; p.tip = Math.round(p.tip / Math.PI) * Math.PI + (p.seed % 2 ? 0.2 : -0.12); } }
        if (p.hot && p.t < 0.8 && Math.random() < dt * 14 && on(p.x, p.y)) fx.spark(p.x, p.h, p.y, FIRE[p.f][1]);
      }
      if (on(p.x, p.y) && this.visible(p.x, p.y)) this.batch('shard', p.f, p.alt, p.seed).put(p.x, p.h - Math.max(0, p.t - p.life + 2) * 0.2, p.y, p.yaw, p.k, { tip: p.tip, harm: p.hot * 0.4 * Math.exp(-p.t * 1.5) + 0.02 });
    }
  }

  private recall(id: number, x: number, y: number, yaw: number, hp: number): Seen {
    let s = this.eye.get(id); if (!s) { s = { yaw, dist: 0, kick: 0, flash: 0, hp, x, y, aim: 0, frame: 0, puff: Math.random(), hold: 0, door: 0, work: 0 }; this.eye.set(id, s); }
    if (hp < s.hp - 0.01) s.flash = Math.min(1, s.flash + 0.55); s.hp = hp; s.frame = this.frame; return s;
  }

  /** Lightning over the drowned works, tremors over the live crater. Slow, soft and far apart, so it never strobes. */
  private rage(dt: number) {
    const { sky, fx, cam } = this, kind = this.bio.storm; if (kind !== 1 && kind !== 3) return; if (this.calm) { this.s.flare(0); sky.t = 9; sky.boom = -1; return; } sky.t += dt;
    if (sky.boom > 0 && (sky.boom -= dt) <= 0) { this.cue(kind === 3 ? 'thunder' : 'rumble'); if (kind === 1) fx.jolt(cam.x, cam.y, 0.34); }
    if ((sky.wait -= dt) <= 0) { sky.wait = (kind === 3 ? 9 : 13) + Math.random() * 10; sky.t = 0; sky.boom = kind === 3 ? 0.5 + Math.random() * 1.1 : 0.05; }
    const t = sky.t, k = kind === 1 ? (t < 3 ? Math.sin((t / 3) * Math.PI) : 0) : this.still ? 0 : 0.75 * Math.min(1, t / 0.07) * Math.exp(-t * 5) + (t > 0.42 ? 0.45 * Math.min(1, (t - 0.42) / 0.09) * Math.exp(-(t - 0.42) * 3.5) : 0);
    this.s.flare(k > 0.004 ? k : 0);
  }

  draw(alpha: number, dt: number) {
    if (this.s.pace()) this.resize();
    const real = dt, F = this.finale; if (F) dt = this.direct(dt);
    const { cam, world: w, view, fx } = this, me = view.me, now = (this.time += dt); this.frame++; shared.uTime.value = now % 900;
    cam.step(dt); this.sight(dt); this.prints.step(dt); this.dusk(); this.rage(dt); this.s.post.at.set((cam.x * cam.zoom) / cam.vw, (-cam.y * cam.zoom * cam.sin) / cam.vh);
    // Shake moves the whole view, bars included, and is put back before anyone taps.
    this.shake *= Math.exp(-real * 5.5); const q = this.s.shake && this.shake > 0.01 ? (this.shake * this.shake * 9) / cam.zoom : 0, jx = Math.sin(now * 61) * q, jy = Math.cos(now * 47) * q; cam.x += jx; cam.y += jy;
    const box = cam.bounds(1.5, this.s.drawHeight), on = (x: number, y: number, r = 0) => x > box[0] - r && x < box[2] + r && y > box[1] - r && y < box[3] + r; fx.step(dt, box);
    for (const b of this.batches.values()) b.clear();
    const lamps = 0.6 + 0.6 * this.night, lit = this.s.level.shadow > 0, blob = lit ? 0.45 : 0.75, ex = w.teams[me].explored; fx.rich = lit; const friend = lin(FRIEND), foe = lin(FOE);

    for (const r of this.rocks) if (on(r.x, r.z)) this.batch('rock', 'compact', false, r.k).put(r.x, r.y, r.z, r.a, r.r, { phase: r.k });
    for (const o of w.wells) if (on(o.x, o.y, REACH) && ex[w.cell(o.x, o.y)]) { const k = 0.26 + 0.08 * Math.sin(now * 1.8 + o.x); this.batch('well').put(o.x, 0, o.y, 0, 0.98); fx.mark('glow', o.x, o.y, 1.7, lin(ICHOR), k * 0.6, 1); this.glow.add(o.x, o.y, 3.7, lin(ICHOR), k * 8); }
    for (const p of this.props) if (on(p.x, p.z, p.name === 'bridge' ? 9 : 5)) { const g = SHINE[p.name]; if (g) for (const [ax, az] of g.at ?? [[0, 0]]) this.glow.add(p.x + ax, p.z + az, g.r * Math.max(1, p.r), lin(g.c), g.k * lamps * (p.name === 'vent' ? 1 + 0.2 * Math.sin(now * 3 + p.x) : 1)); this.batch(p.name, 'compact', false, p.seed).put(p.x, p.y, p.z, p.a, p.r, { phase: p.seed }); if (p.name === 'vent' && Math.random() < dt * 1.6) { fx.smoke(p.x, p.y + 0.9 * p.r, p.z); if (Math.random() < 0.6) fx.spark(p.x, p.y + 0.8 * p.r, p.z, '#ff7a26'); } if (p.name === 'vent' && this.bio.storm === 1 && Math.random() < dt * (this.sky.t < 3 ? 60 : 12)) fx.spew(p.x, p.y + 0.9 * p.r, p.z); }
    this.remains(dt, on); if (lit) fx.haze(cam.x, cam.y, Math.max(cam.vw, cam.vh) / cam.zoom);
    for (const n of w.nodes) if (on(n.x, n.y, 3) && ex[w.cell(n.x, n.y)]) { const k = 0.55 + 0.45 * (n.amount / n.max); this.batch('cinder').put(n.x, 0, n.y, n.id * 1.7, k * 1.25, { phase: n.id % 9 }); fx.mark('glow', n.x, n.y, 1.1, lin(EMBER), 0.09 * k, 1); this.glow.add(n.x, n.y, 2.6, lin(EMBER), 1.7 * k); }

    for (const b of w.buildings) if (on(b.x, b.y, REACH) && w.canSee(me, b)) { this.shine(b, now, lamps); if (on(b.x, b.y, 2)) this.building(b, dt, blob, b.team === me ? friend : foe); }
    this.clutter(on, lamps);
    // Enemy buildings remembered from earlier scouting, drawn cold and dim.
    for (const g of w.teams[me].seen.values()) {
      const b = w.byId.get(g.id); if (!on(g.x, g.y, 2) || (F && g.x === F.x && g.y === F.y) || (b && w.canSee(me, b))) continue;
      const t = (1 - me) as Team; this.batch(g.def.id, g.def.faction, this.alt(t)).put(g.x, 0, g.y, g.def.role === 'turret' ? 0 : Math.PI / 2, this.s.scale(g.def.id), { tint: GREY, mix: 1.2 }); fx.mark('corners', g.x, g.y, g.def.size / 2, foe, 0.6, 0.8, 0.05);
    }
    const bars: [number, number, number, number, number, boolean][] = [], turnK = 1 - Math.exp(-dt * 13);
    for (const u of w.units) {
      if (!w.canSee(me, u) || F?.gone.has(u.id)) continue;
      const x = u.px + (u.x - u.px) * alpha, y = u.py + (u.y - u.py) * alpha; if (!on(x, y)) continue;
      const mine = u.team === me, sel = view.selected.has(u.id), air = isAir(u), r = u.def.radius, s = this.recall(u.id, x, y, Math.atan2(u.dy, u.dx), u.hp);
      const step = Math.hypot(x - s.x, y - s.y); if (step < 2) s.dist += step; s.x = x; s.y = y; s.yaw = turn(s.yaw, Math.atan2(u.dy, u.dx), turnK); s.kick *= Math.exp(-dt * 9); s.flash *= Math.exp(-dt * 10);
      // Units without a gun to kick back throw their whole weight at the target instead.
      const lunge = u.def.range < 2.2 && u.def.faction !== 'compact' ? s.kick * 0.22 : 0, hum = u.def.faction === 'choir' || u.def.id === 'skiff' ? 0.05 + 0.035 * Math.sin(now * 2.2 + u.id) : 0;
      const h = air ? FLY + 0.07 * Math.sin(now * 2.1 + u.id) : hum, dx = Math.cos(s.yaw), dy = Math.sin(s.yaw);
      this.batch(u.def.id, u.def.faction, this.alt(u.team), this.level(u.def, u.team)).put(x + dx * lunge, h, y + dy * lunge, s.yaw, this.s.scale(u.def.id), { phase: (u.id * 1.7) % 40, dist: s.dist, recoil: s.kick, tint: s.flash > 0.03 ? WHITE : undefined, mix: s.flash * 0.75, lit: 1, team: lin(PAINT[mine ? 0 : 1]), harm: Math.max(0, 0.7 - u.hp / u.def.hp) * 0.6 });
      fx.mark('shade', x + (air ? 0.35 : 0), y + (air ? 0.3 : 0), r * (air ? 1.3 : 1.55), BLACK, 1, air ? 0.5 : blob, 0, 0, r * (air ? 1.1 : 1.35));
      fx.mark('ring', x, y, r * 1.42, sel ? WHITE : mine ? friend : foe, sel ? 0.95 : 0.6, 1, sel ? 0.055 : 0.045);
      if (u.def.faction === 'compact' && u.def.role !== 'worker' && u.still >= 1.5 * TICK) fx.mark('arc', x, y, r * 1.62, lin(GOLD), 1.2, 0.9, 0.08, s.yaw);
      // Machines drive behind their own lamps. Everything else gives off a little light of its own.
      if (u.def.faction === 'compact' && !air) this.glow.add(x + dx * r * 0.8, y + dy * r * 0.8, 3.4, lin(LAMP), 1.7 * this.night + 0.25, true, s.yaw); else this.glow.add(x, y, r + 1.3, lin(FIRE[u.def.faction][1]), 0.35 + 0.75 * this.night);
      if (u.carry) { this.glow.add(x, y, 1.3, lin(EMBER), 0.9); const cx = x - dx * 0.24, cy = y - dy * 0.24; this.batch('cinder').put(cx, h + 0.36, cy, u.id, 0.34); fx.card(cx, h + 0.5, cy, 0.3, lin(ORE), 0.9, 0.7); }
      if (sel || u.hp < u.def.hp) bars.push([x, y, h + 0.62 + r * 0.9, Math.max(0.7, r * 2), u.hp / u.def.hp, mine]);
      if (u.def.role === 'worker' && u.order.t === 'gather' && u.order.phase === 'mine' && Math.random() < dt * 7) { s.kick = 1; fx.spark(x + dx * 0.45, 0.3, y + dy * 0.45, '#ff7a30'); }
      if (u.hp < u.def.hp * 0.4 && u.def.faction === 'compact' && Math.random() < dt * 4) fx.smoke(x, h + 0.5, y);
    }
    if (!F) for (const p of w.shells) {
      const k = Math.max(0, Math.min(1, 1 - (p.t - alpha) / p.total)), x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k, f = p.def.faction; if (p.team !== me && !this.visible(x, y)) continue;
      const h = 0.9 * (1 - k) + Math.sin(k * Math.PI) * 2.6; fx.card(x, h, y, 0.34, lin(FIRE[f][1]), 2.4, 1); fx.card(x, h, y, 0.13, lin(FIRE[f][0]), 4, 1); this.glow.add(x, y, 2 + h * 0.7, lin(FIRE[f][1]), 3 / (1 + h * 0.4)); fx.mark('shade', x, y, 0.4, BLACK, 1, 0.5); fx.mark('ring', p.x1, p.y1, p.def.splash, lin(p.team === me ? GOLD : FOE), 0.8, 0.35 * k, 0.05);
      if (Math.random() < dt * 40) fx.spark(x, h, y, FIRE[f][1]);
    }
    if (this.frame % 60 === 0) for (const [id, s] of this.eye) if (this.frame - s.frame > 600) this.eye.delete(id);
    if (view.ghost) this.ghost(view.ghost);
    if (view.send?.on) { const s = view.send, c = lin(s.foe ? FOE : GOLD), beat = (now * 1.1) % 1; fx.mark('ring', s.x, s.y, 1.5, c, 1.5, 1, 0.09); fx.mark('ring', s.x, s.y, 1.5 + beat * 0.9, c, 1.2, 1 - beat, 0.06); fx.mark('glow', s.x, s.y, 2.6, c, 0.22, 1); }
    for (const id of view.selected) { const b = w.byId.get(id); if (b?.kind === 'building' && b.rally) fx.mark('ring', b.rally[0], b.rally[1], 0.4, friend, 1.4, 1, 0.08); }
    fx.draw(); this.glow.draw(0.85 + 0.35 * this.night, 0.42); for (const b of this.batches.values()) b.commit();
    this.land.show(box[1], box[3], this.s.level.shadow === 0); this.aim(); this.s.post.render(this.s.scene, this.s.cam, now); this.paper(alpha, bars); cam.x -= jx; cam.y -= jy;
  }
  private aim() {
    const { cam, s } = this, d = cam.dist, c = s.cam, low = cam.low; c.fov = VIEW.fov; c.near = d * 0.2; c.far = d * 3.4; c.position.set(cam.x, d * cam.sin, cam.y + d * cam.cos); c.rotation.set(-cam.tilt, 0, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
    // Down low, the far ground sinks into the air of the place.
    shared.uHaze.value.set(d * 1.12, 0.055 * low); shared.uHazeC.value.copy(lin(this.bio.heaven[0])).multiplyScalar(0.55 - 0.25 * this.night);
    // The shadow window follows the view and snaps to whole texels, which stops edges from crawling.
    const span = Math.min(26, (Math.max(cam.vw, cam.vh) / cam.zoom) * (0.62 + 0.24 * low) + 2), t = (span * 2) / s.sun.shadow.mapSize.x, o = s.sun.shadow.camera, x = Math.round(cam.x / t) * t, z = Math.round((cam.y - 0.8) / t) * t;
    s.sun.position.set(x - 20, 24, z - 16); s.sun.target.position.set(x, 0, z); if (o.right !== span) { o.left = o.bottom = -span; o.right = o.top = span; o.near = 4; o.far = 74; o.updateProjectionMatrix(); }
  }
  /** Follows the clock of the match from dusk into the night. */
  private dusk() {
    const on = this.s.nights, n = on ? nightfall(this.world.tick / TICK) : 0, key = on ? n : -2; if (Math.abs(key - this.lit) > 0.004) { this.lit = key; this.night = n; this.s.hour(n, on ? undefined : 0); }
  }
  /** The light a building throws on whatever stands around it. */
  private shine(b: Building, now: number, lamps: number) {
    const hs = b.def.size / 2, F = this.finale, f = b.def.faction, c = lin(b.def.role === 'tap' ? ICHOR : f === 'choir' ? '#a99bf2' : FIRE[f][1]), k = f === 'choir' ? 0.7 : 1;
    if (F && b.team === F.team && F.t > 1.8 + Math.hypot(b.x - F.x, b.y - F.y) / 11) return;
    if (!b.done) { this.glow.add(b.x, b.y, hs + 1.8, lin(FIRE[f][0]), 1.4 + 0.5 * Math.sin(now * 23 + b.id) * Math.sin(now * 7)); return; }
    this.glow.add(b.x, b.y + hs * 0.7, hs + 2.2, c, (b.queue.length ? 2 + 0.6 * Math.sin(now * 5) : 1.25) * lamps * k);
    if (b.hp < b.def.hp * 0.5) this.glow.add(b.x, b.y, hs + 2, lin(EMBER), 1.6 + 0.5 * Math.sin(now * 11 + b.id) + 0.3 * Math.sin(now * 27));
  }
  private building(b: Building, dt: number, blob: number, tint: THREE.Color) {
    const { world: w, fx, view } = this, hs = b.def.size / 2, k = this.s.scale(b.def.id), m = this.s.model(b.def.id, b.def.faction), sel = view.selected.has(b.id), s = this.recall(b.id, b.x, b.y, 0, b.done ? b.hp : 0), yaw = b.def.role === 'turret' ? 0 : Math.PI / 2;
    const foe = b.target ? w.byId.get(b.target) : undefined; if (foe) s.aim = turn(s.aim, Math.atan2(foe.y - b.y, foe.x - b.x), 1 - Math.exp(-dt * 9)); s.kick *= Math.exp(-dt * 8); s.flash *= Math.exp(-dt * 10);
    // The door is up just before a unit is ready and while it walks out. Lamps and cranes run while there is work.
    const q = b.queue[0], turret = b.def.role === 'turret'; s.hold -= dt; s.door += ((s.hold > 0 || (q && q.left < TICK * 0.45) ? 1 : 0) - s.door) * (1 - Math.exp(-dt * 8)); s.work += ((b.done && (q || b.def.role === 'tap') ? 1 : 0) - s.work) * (1 - Math.exp(-dt * 3));
    // When the last core falls, the rest of that base loses power from the middle outward.
    const F = this.finale, out = F && b.team === F.team ? Math.max(0, Math.min(1, (F.t - 1.8 - Math.hypot(b.x - F.x, b.y - F.y) / 11) * 1.6)) : 0;
    if (out > 0) { this.batch(b.def.id, b.def.faction, this.alt(b.team)).put(b.x, 0, b.y, yaw, k, { phase: (b.id * 1.7) % 40, aim: s.aim, team: lin(PAINT[b.team === this.view.me ? 0 : 1]), harm: 0.25 + 0.35 * out, tint: GREY, mix: out * 0.8, cut: b.done ? undefined : 0.12 + b.progress * m.top }); fx.mark('shade', b.x + 0.1, b.y + 0.08, hs * 1.6, BLACK, 1, blob + 0.15); s.puff += dt; if (s.puff > 0.25) { s.puff = 0; fx.smoke(b.x + (Math.random() - 0.5) * hs, m.top * k * 0.6, b.y, out < 0.9); } return; }
    this.batch(b.def.id, b.def.faction, this.alt(b.team)).put(b.x, 0, b.y, yaw, k, { phase: (b.id * 1.7) % 40, recoil: turret ? s.kick : b.def.faction === 'bloom' ? s.door * -0.9 : s.door, aim: s.aim, work: s.work, lit: 0.45, team: lin(PAINT[b.team === this.view.me ? 0 : 1]), harm: b.done ? Math.max(0, 0.72 - b.hp / b.def.hp) * 1.1 : 0, tint: s.flash > 0.03 ? WHITE : undefined, mix: s.flash * 0.45, cut: b.done ? undefined : 0.12 + b.progress * m.top });
    fx.mark('shade', b.x + 0.1, b.y + 0.08, hs * 1.6, BLACK, 1, blob + 0.15); fx.mark('corners', b.x, b.y, hs + 0.08, sel ? WHITE : tint, sel ? 1.4 : 0.9, 1, sel ? 0.1 : 0.06);
    if (!b.done) { fx.mark('plot', b.x, b.y, hs, tint, 0.5, 0.5, 0.05); if (Math.random() < dt * 9) fx.spark(b.x + (Math.random() - 0.5) * hs * 1.6, 0.1 + b.progress * m.top * k, b.y + (Math.random() - 0.5) * hs * 1.6, FIRE[b.def.faction][0]); return; }
    if (b.def.role !== 'turret') fx.mark('glow', b.x, b.y + hs * 0.9, hs * 1.7, lin(b.def.role === 'tap' ? ICHOR : FIRE[b.def.faction][1]), b.queue.length ? 0.1 + 0.04 * Math.sin(this.time * 5) : 0.05, 1);
    // Chimneys smoke while a building works; anything badly hurt burns.
    s.puff += dt; const hurt = b.hp < b.def.hp * 0.5;
    if (s.puff > (hurt ? 0.16 : 0.3)) { s.puff = 0; if (hurt) fx.smoke(b.x + Math.sin(b.id + this.time) * hs * 0.5, m.top * k * 0.6, b.y, true); else if (b.def.faction === 'compact' && (b.queue.length || b.def.role === 'forge') && b.def.role !== 'tap') { const [px, pz] = b.def.role === 'forge' ? [(Math.random() < 0.5 ? -0.62 : 0.62) * k, -0.6 * k] : b.def.role === 'core' ? [0.86 * k, -1.1 * k] : [0.7 * k, -0.6 * k]; fx.smoke(b.x + px, m.top * k * (b.def.role === 'core' ? 0.6 : 0.98), b.y + pz); } }
  }
  private ghost(g: Ghost) {
    const { fx, world: w } = this, x = g.cx + g.def.size / 2, y = g.cy + g.def.size / 2, c = g.ok ? GOOD : BAD;
    if (g.def.role === 'tap') for (const o of w.wells) if (!o.building && w.teams[this.view.me].explored[w.cell(o.x, o.y)]) fx.mark('ring', o.x, o.y, 1.35 + 0.12 * Math.sin(this.time * 5), WHITE, 1.4, 1, 0.09);
    this.batch(g.def.id, g.def.faction).put(x, 0.02, y, g.def.role === 'turret' ? 0 : Math.PI / 2, this.s.scale(g.def.id), { tint: c, mix: 0.8, alpha: 0.62 });
    fx.mark('plot', x, y, g.def.size / 2, c, 1.1, 0.9, 0.08); if (g.def.range) fx.mark('ring', x, y, g.def.range + 1, c, 0.8, 0.7, 0.07);
  }
  /** Works out what stands around each base. For the enemy, only from what has been scouted. */
  private furnish() {
    const { world: w } = this, me = this.view.me, m = w.map, first = !this.time;
    const free = (x: number, y: number) => { const cx = Math.floor(x), cy = Math.floor(y); return cx >= 0 && cy >= 0 && cx < m.w && cy < m.h && !w.grid.blocked[cy * m.w + cx] && !m.deck[cy * m.w + cx] && !w.wells.some(o => Math.hypot(o.x - x, o.y - y) < 1.3); };
    for (const t of [0, 1] as Team[]) {
      const d = this.decor[t], known = new Map<number, Site>(); for (const b of w.buildings) if (b.team === t && b.done && (t === me || w.canSee(me, b))) known.set(b.id, { id: b.id, x: b.x, y: b.y, size: b.def.size, role: b.def.role });
      if (t !== me) for (const g of w.teams[me].seen.values()) { const b = w.byId.get(g.id); if (!known.has(g.id) && !(b?.kind === 'building' && !b.done)) known.set(g.id, { id: g.id, x: g.x, y: g.y, size: g.def.size, role: g.def.role }); }
      d.size = Math.max(d.size, known.size); const key = `${[...known.keys()].sort((a, b) => a - b)}|${d.size}|${w.buildings.length}`; if (key === d.key) continue; d.key = key;
      d.pieces = dress(w.teams[t].faction, [...known.values()], d.size, free);
      const born = new Map<string, number>(); for (const p of d.pieces) born.set(p.key, d.born.get(p.key) ?? (first || t !== me ? -9 : this.time)); d.born = born;
    }
  }
  private clutter(on: (x: number, y: number, r?: number) => boolean, lamps: number) {
    const { world: w, fx, finale: F } = this, me = this.view.me;
    for (const t of [0, 1] as Team[]) {
      const f = w.teams[t].faction, paint = lin(PAINT[t === me ? 0 : 1]), shine = f === 'compact' ? lin(LAMP) : pale[t === me ? 0 : 1], bright = f === 'compact' ? 1.5 : 1.3;
      for (const p of this.decor[t].pieces) {
        if (!on(p.x, p.y, REACH)) continue; const seen = this.visible(p.x, p.y), age = this.time - (this.decor[t].born.get(p.key) ?? -9), dead = !!F && F.team === t && F.t > 1.8 + Math.hypot(p.x - F.x, p.y - F.y) / 11;
        if (p.lamp && seen && !dead && age > 1.2) this.glow.add(p.x + Math.cos(p.a) * 0.17, p.y, 3.3, shine, bright * lamps); if (!on(p.x, p.y, 1)) continue;
        // New pieces rise from the ground the way buildings do.
        this.batch(p.name, f, this.alt(t), p.seed).put(p.x, p.h, p.y, p.a, p.k, { phase: (p.x * 3 + p.y) % 40, team: paint, tint: seen && !dead ? undefined : GREY, mix: seen ? 0.7 : 1.2, cut: age < 1.2 ? 0.02 + age : undefined, lit: 0.25 });
        if (!p.pipe) fx.mark('shade', p.x + 0.05, p.y + 0.04, 0.34, BLACK, 1, 0.5);
      }
    }
  }
  /** Marks the ground each base has claimed. Enemy ground shows only around buildings you have seen. */
  private stake() {
    const { world: w } = this, me = this.view.me, { w: mw, h: mh } = w.map;
    for (const t of [0, 1] as Team[]) {
      const c = this.claims[t]; c.fill(0); if (w.teams[t].faction === 'bloom') continue;
      const at = [...w.buildings.filter(b => b.team === t && (t === me || w.canSee(me, b))).map(b => [b.x, b.y, b.def.size / 2 + (b.done ? 1.9 : 0.5 + b.progress * 1.2)]), ...(t === me ? [] : [...w.teams[me].seen.values()].map(g => [g.x, g.y, g.def.size / 2 + 1.9]))];
      for (const [x, y, r] of at) for (let j = Math.max(0, Math.floor(y - r - 1)); j < Math.min(mh, y + r + 1); j++) for (let i = Math.max(0, Math.floor(x - r - 1)); i < Math.min(mw, x + r + 1); i++) { const q = j * mw + i; if (!w.map.wall[q]) c[q] = Math.max(c[q], Math.min(1, Math.max(0, r + 0.6 - Math.hypot(i + 0.5 - x, j + 0.5 - y)))); }
    }
  }
  /** Eases fog and mire toward the current state and hands them to the ground shader. */
  private sight(dt: number) {
    const { world: w, fogA, px } = this, { w: mw, h: mh } = w.map, ts = w.teams[this.view.me], k = Math.min(1, dt * 7), g = Math.min(1, dt * 1.6), F = this.finale;
    for (let i = 0; i < fogA.length; i++) { fogA[i] += ((ts.visible[i] || (F && Math.hypot((i % mw) + 0.5 - F.x, Math.floor(i / mw) + 0.5 - F.y) < 11) ? 0 : ts.explored[i] ? 0.44 : 0.8) - fogA[i]) * k; for (const t of [0, 1]) this.mireA[t][i] += (Math.max(w.mire[t][i], this.claims[t][i]) - this.mireA[t][i]) * g; }
    if ((this.claimT -= dt) <= 0) { this.claimT = 0.4; this.stake(); this.furnish(); }
    const me = this.view.me, m0 = this.mireA[me], m1 = this.mireA[1 - me];
    for (let y = -RIM, i = 0; y < mh + RIM; y++) for (let x = -RIM; x < mw + RIM; x++, i += 4) {
      const cx = x < 0 ? 0 : x >= mw ? mw - 1 : x, cy = y < 0 ? 0 : y >= mh ? mh - 1 : y, out = Math.max(Math.abs(x - cx), Math.abs(y - cy)), q = cy * mw + cx;
      const l = cx ? -1 : 0, r = cx < mw - 1 ? 1 : 0, u = cy ? -mw : 0, d = cy < mh - 1 ? mw : 0;
      const f = (fogA[q] * 4 + (fogA[q + l] + fogA[q + r] + fogA[q + u] + fogA[q + d]) * 2 + fogA[q + u + l] + fogA[q + u + r] + fogA[q + d + l] + fogA[q + d + r]) / 16, far = Math.min(1, Math.max(0, out - 1) / (RIM - 4));
      px[i] = (f + (1 - f) * far) * 255; const a = out ? 0 : m0[q] * 255, b = out ? 0 : m1[q] * 255; px[i + 1] = a; px[i + 2] = b;
    }
    this.state.needsUpdate = true;
  }

  /** Bars, order lines and the selection box: crisp, flat and always on top. */
  private paper(alpha: number, bars: [number, number, number, number, number, boolean][]) {
    const { c, cam, world: w, view } = this, d = this.dpr; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.over.width, this.over.height); if (this.finale) return; c.setTransform(d, 0, 0, d, 0, 0);
    c.lineWidth = 1.3; c.setLineDash([5, 6]); c.lineDashOffset = -this.time * 14;
    for (const id of view.selected) {
      const u = w.byId.get(id); if (!u) continue; let to: [number, number] | null = null, col = FRIEND, x = u.x, y = u.y;
      if (u.kind === 'building') to = u.rally; else { const o = u.order; x = u.px + (u.x - u.px) * alpha; y = u.py + (u.y - u.py) * alpha; if (o.t === 'move') { to = [o.gx, o.gy]; if (!o.run) col = GOLD; } else if (o.t === 'attack') { to = [o.lx, o.ly]; col = FOE; } }
      if (!to) continue; const [ax, ay] = cam.toScreen(x, y), [bx, by] = cam.toScreen(to[0], to[1]); c.strokeStyle = rgba(col, 0.42); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
    }
    c.setLineDash([]);
    const bar = (x: number, y: number, h: number, wide: number, k: number, col: string, tall = 4) => { const [sx, sy] = cam.toScreen(x, y, h), W = Math.max(18, wide * cam.zoom); if (sx < -W || sx > cam.vw + W || sy < -9 || sy > cam.vh + 9) return; c.fillStyle = 'rgba(4,5,8,.82)'; c.fillRect(sx - W / 2 - 1, sy - 1, W + 2, tall + 2); c.fillStyle = col; c.fillRect(sx - W / 2, sy, W * Math.max(0, Math.min(1, k)), tall); };
    for (const [x, y, h, wide, k, mine] of bars) bar(x, y, h, wide, k, !mine ? FOE : k > 0.5 ? '#6dff9e' : k > 0.25 ? '#ffd257' : '#ff8a4d');
    for (const b of w.buildings) {
      const mine = b.team === view.me; if (!w.canSee(view.me, b)) continue; const top = this.s.model(b.def.id, b.def.faction).top * this.s.scale(b.def.id), k = b.hp / b.def.hp;
      if (!b.done) bar(b.x, b.y, 0.2 + top * b.progress, b.def.size * 0.7, b.progress, '#ffffff', 4); else if (k < 0.995 || view.selected.has(b.id)) bar(b.x, b.y, top + 0.35, b.def.size * 0.7, k, !mine ? FOE : k > 0.5 ? '#6dff9e' : k > 0.25 ? '#ffd257' : '#ff8a4d');
      if (mine && b.queue.length) { const q = b.queue[0]; bar(b.x, b.y + b.def.size / 2 + 0.25, 0, b.def.size * 0.7, 1 - q.left / q.total, '#ffb765', 3); }
    }
    if (view.send) this.lead(view.send, alpha);
    if (view.box) { const b = view.box; c.fillStyle = rgba(FRIEND, 0.12); c.strokeStyle = FRIEND; c.lineWidth = 1.5; c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); c.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  }

  /** The line from a dragged group to the finger, and a label above it that says what letting go will do. */
  private lead(s: Send, alpha: number) {
    const { c, cam, world: w } = this, us = s.ids.map(i => w.byId.get(i)).filter((u): u is Unit => u?.kind === 'unit'); if (!us.length) return;
    const x = us.reduce((n, u) => n + u.px + (u.x - u.px) * alpha, 0) / us.length, y = us.reduce((n, u) => n + u.py + (u.y - u.py) * alpha, 0) / us.length, col = !s.on ? '#a8adb6' : s.foe ? FOE : GOLD;
    if (s.on) {
      const [ax, ay] = cam.toScreen(x, y), [bx, by] = cam.toScreen(s.x, s.y), d = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / d, uy = (by - ay) / d, r = Math.min(d, 1.5 * cam.zoom), ex = bx - ux * r, ey = by - uy * r;
      c.strokeStyle = c.fillStyle = rgba(col, 0.9); c.lineWidth = 3; c.lineCap = 'round'; c.setLineDash([2, 9]); c.lineDashOffset = -this.time * 40; c.beginPath(); c.moveTo(ax, ay); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]); c.lineCap = 'butt';
      if (d > r + 14) { c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex - ux * 13 - uy * 8, ey - uy * 13 + ux * 8); c.lineTo(ex - ux * 13 + uy * 8, ey - uy * 13 - ux * 8); c.fill(); }
    }
    const text = !s.on ? 'Let go to cancel' : `${s.foe ? 'Attack with' : 'Send'} ${us.length}`; c.font = '700 16px "Saira Condensed", system-ui, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center';
    // Above the finger, or below it where there is no room.
    const wide = c.measureText(text).width / 2 + 11, px = Math.max(wide + 6, Math.min(cam.vw - wide - 6, s.fx)), py = s.fy > 92 ? s.fy - 62 : s.fy + 58;
    c.fillStyle = 'rgba(12,14,18,.92)'; c.strokeStyle = rgba(col, 0.9); c.lineWidth = 1.5; c.beginPath(); c.roundRect(px - wide, py - 14, wide * 2, 28, 9); c.fill(); c.stroke(); c.fillStyle = '#f2f1ee'; c.fillText(text, px, py + 1);
  }

  minimap(cv: HTMLCanvasElement, pings: { x: number; y: number; t: number }[]) {
    const { world: w, view, cam } = this, c = cv.getContext('2d')!, k = cv.width / w.map.w, ex = w.teams[view.me].explored, f = this.fogPx.data;
    for (let i = 0; i < this.fogA.length; i++) { f[i * 4] = 5; f[i * 4 + 1] = 6; f[i * 4 + 2] = 9; f[i * 4 + 3] = this.fogA[i] * 235; } this.fog.getContext('2d')!.putImageData(this.fogPx, 0, 0);
    c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(this.miniBase, 0, 0);
    c.fillStyle = ORE; for (const n of w.nodes) if (ex[n.cy * w.map.w + n.cx]) c.fillRect(n.cx, n.cy, 1, 1);
    c.fillStyle = ICHOR; for (const o of w.wells) if (ex[w.cell(o.x, o.y)]) c.fillRect(o.x - 1, o.y - 1, 2, 2);
    c.imageSmoothingEnabled = true; c.drawImage(this.fog, 0, 0);
    for (const g of w.teams[view.me].seen.values()) { const s = BUILDINGS[g.def.id].size; c.fillStyle = FOE; c.fillRect(g.x - s / 2, g.y - s / 2, s, s); }
    c.fillStyle = FRIEND; for (const b of w.buildings) if (b.team === view.me) c.fillRect(b.cx, b.cy, b.def.size, b.def.size);
    for (const u of w.units) if (w.canSee(view.me, u)) { c.fillStyle = u.team === view.me ? '#c9f5ff' : '#ff8792'; c.fillRect(u.x - 0.6, u.y - 0.6, 1.3, 1.3); }
    for (const p of pings) { c.strokeStyle = FOE; c.lineWidth = 0.8; c.beginPath(); c.arc(p.x, p.y, 2 + (p.t % 1) * 5, 0, 7); c.stroke(); }
    if (view.send?.on) { const s = view.send; c.strokeStyle = s.foe ? FOE : GOLD; c.lineWidth = 1; c.beginPath(); c.arc(s.x, s.y, 3, 0, 7); c.stroke(); }
    c.strokeStyle = '#fff'; c.lineWidth = 0.6; c.beginPath(); for (const [x, y] of [[0, 0], [cam.vw, 0], [cam.vw, cam.vh], [0, cam.vh]]) c.lineTo(...cam.toWorld(x, y)); c.closePath(); c.stroke();
  }
}
