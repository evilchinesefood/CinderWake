// The whole match lives here. No DOM, no clock, no Math.random: the same seed and the same
// commands always give the same match, which is what tests, balance runs and future online play need.
import {
  BUILDINGS, DT, ECON, HITS_AIR, POP_MAX, PRODUCER, STRONG, STRONG_VS, TICK, TRAITS, UNITS, UPGRADE,
  VS_BUILDING, buildingFor, unitFor,
} from './data.ts';
import type { BuildingDef, FactionId, UnitDef } from './data.ts';
import { buildMap } from './map.ts';
import type { MapData, MapDef } from './map.ts';
import { find, pack, strip, unpack } from './pack.ts';
import { PathGrid } from './path.ts';
import { Rng } from './rng.ts';

export type Team = 0 | 1;
export type Order =
  | { t: 'idle' }
  | { t: 'hold' }
  | { t: 'move'; run: boolean; fx: number; fy: number; gx: number; gy: number }
  | { t: 'attack'; id: number; lx: number; ly: number }
  | { t: 'gather'; node: number; phase: 'to' | 'mine' | 'back'; timer: number }
  | { t: 'build'; id: number }
  | { t: 'repair'; id: number };

export interface Unit {
  kind: 'unit'; id: number; team: Team; def: UnitDef;
  x: number; y: number; px: number; py: number; dx: number; dy: number;
  hp: number; order: Order; target: number; cd: number; lastHit: number;
  still: number; reso: number; carry: number; ax: number; ay: number;
  stuck: number; pushed: boolean; idle: number; dead: boolean;
}
export interface QueueItem { id: string; left: number; total: number }
export interface Building {
  kind: 'building'; id: number; team: Team; def: BuildingDef;
  x: number; y: number; cx: number; cy: number; hp: number; progress: number; done: boolean;
  queue: QueueItem[]; rally: [number, number] | null; target: number; cd: number;
  builder: number; well: number; spread: number; lastHit: number; dead: boolean;
}
export type Entity = Unit | Building;
export interface OreNode { id: number; x: number; y: number; cx: number; cy: number; amount: number; max: number }
export interface Well { id: number; x: number; y: number; building: number }
export interface Shell { x0: number; y0: number; x1: number; y1: number; t: number; total: number; team: Team; def: UnitDef; dmg: number }
export interface Seen { id: number; def: BuildingDef; x: number; y: number; done: boolean }
export interface TeamState {
  faction: FactionId; cinder: number; ichor: number; upgrade: number; alive: boolean;
  visible: Uint8Array; explored: Uint8Array; seen: Map<number, Seen>;
  /** Units that keep training by themselves. The first one is next in line. */
  repeat: string[];
  stats: { gathered: number; trained: number; lost: number; killed: number; built: number };
}
export type Command =
  | { t: 'move'; ids: number[]; x: number; y: number; run: boolean }
  | { t: 'attack'; ids: number[]; target: number }
  | { t: 'hold'; ids: number[] }
  | { t: 'gather'; ids: number[]; node: number }
  | { t: 'assist'; ids: number[]; building: number }
  | { t: 'train'; unit: string; building?: number }
  | { t: 'repeat'; unit: string; on: boolean }
  | { t: 'cancel'; building: number }
  | { t: 'build'; def: string; cx: number; cy: number }
  | { t: 'rally'; building: number; x: number; y: number };
export type GameEvent =
  | { k: 'shot'; id: number; x0: number; y0: number; x1: number; y1: number; def: string; team: Team; air: boolean }
  | { k: 'launch'; id: number; x: number; y: number; def: string; team: Team }
  | { k: 'blast'; x: number; y: number; r: number; def: string; team: Team }
  | { k: 'death'; x: number; y: number; def: string; team: Team; size: number; building: boolean }
  | { k: 'trained'; x: number; y: number; team: Team; def: string }
  | { k: 'built'; x: number; y: number; team: Team; def: string }
  | { k: 'upgraded'; team: Team }
  | { k: 'alert'; x: number; y: number; team: Team }
  | { k: 'over'; winner: Team };

const s = (v: number) => Math.round(v * TICK);
export const isAir = (e: Entity) => e.kind === 'unit' && e.def.role === 'flyer';
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);

export type SavedWorld = ReturnType<World['save']>;

export class World {
  map: MapData; grid: PathGrid; rng: Rng; tick = 0; winner: Team | null = null;
  units: Unit[] = []; buildings: Building[] = []; nodes: OreNode[] = []; wells: Well[] = [];
  shells: Shell[] = []; teams: [TeamState, TeamState]; byId = new Map<number, Entity>();
  /** Living reef per team, used only by the Bloom. */
  mire: [Uint8Array, Uint8Array]; mireVersion = 0;
  events: GameEvent[] = [];
  private nextId = 1;
  private hash: Unit[][] = [];
  private hw: number; private hh: number;
  private lastAlert = [-999, -999];

  constructor(map: MapDef, factions: [FactionId, FactionId], seed: number) {
    this.map = buildMap(map);
    this.rng = new Rng(seed);
    const { w, h } = this.map;
    this.hw = (w >> 1) + 1; this.hh = (h >> 1) + 1;
    for (let i = 0; i < this.hw * this.hh; i++) this.hash.push([]);
    this.grid = new PathGrid(w, h, this.map.wall);
    this.mire = [new Uint8Array(w * h), new Uint8Array(w * h)];
    const team = (f: FactionId): TeamState => ({
      faction: f, cinder: ECON.startCinder, ichor: 0, upgrade: 0, alive: true,
      visible: new Uint8Array(w * h), explored: new Uint8Array(w * h), seen: new Map(), repeat: [],
      stats: { gathered: 0, trained: 0, lost: 0, killed: 0, built: 0 },
    });
    this.teams = [team(factions[0]), team(factions[1])];
    for (const [cx, cy] of this.map.nodes) {
      this.nodes.push({ id: this.nextId++, x: cx + 0.5, y: cy + 0.5, cx, cy, amount: 900, max: 900 });
      this.grid.blocked[cy * w + cx] = 1;
    }
    for (const [x, y] of this.map.wells) this.wells.push({ id: this.nextId++, x, y, building: 0 });
    for (const t of [0, 1] as Team[]) {
      const [x, y] = this.map.starts[t];
      const core = this.placeBuilding(t, buildingFor(factions[t], 'core'), Math.floor(x - 1), Math.floor(y - 1));
      core.done = true; core.progress = 1; core.hp = core.def.hp; core.spread = TRAITS.mireCore;
      for (let i = 0; i < ECON.startWorkers; i++) this.spawn(core, unitFor(factions[t], 'worker'));
    }
    this.updateMire();
    this.updateVision();
    this.events.length = 0;
  }

  // ---------------------------------------------------------------- queries

  get<T extends Entity>(id: number): T | undefined { return this.byId.get(id) as T | undefined; }
  popCap(team: Team) {
    let c = 0;
    for (const b of this.buildings) if (b.team === team && b.done) c += b.def.pop;
    return Math.min(POP_MAX, c);
  }
  /** Army size including everything already in production. */
  pop(team: Team) {
    let p = 0;
    for (const u of this.units) if (u.team === team) p += u.def.pop / u.def.batch;
    for (const b of this.buildings) if (b.team === team) for (const q of b.queue) if (UNITS[q.id]) p += UNITS[q.id].pop;
    return Math.round(p);
  }
  has(team: Team, role: string) { return this.buildings.some(b => b.team === team && b.done && b.def.role === role); }
  cell(x: number, y: number) {
    const cx = Math.max(0, Math.min(this.map.w - 1, Math.floor(x))), cy = Math.max(0, Math.min(this.map.h - 1, Math.floor(y)));
    return cy * this.map.w + cx;
  }
  canSee(team: Team, e: Entity): boolean {
    if (e.team === team) return true;
    const v = this.teams[team].visible;
    if (e.kind === 'unit') return v[this.cell(e.x, e.y)] !== 0;
    for (let y = e.cy; y < e.cy + e.def.size; y++) for (let x = e.cx; x < e.cx + e.def.size; x++)
      if (v[y * this.map.w + x]) return true;
    return false;
  }
  /** Edge-to-edge distance between a unit and any entity. */
  gap(a: { x: number; y: number; def: { radius?: number } }, e: Entity): number {
    const r = a.def.radius ?? 0;
    if (e.kind === 'unit') return dist(a.x, a.y, e.x, e.y) - r - e.def.radius;
    const hs = e.def.size / 2;
    const dx = Math.max(0, Math.abs(a.x - e.x) - hs), dy = Math.max(0, Math.abs(a.y - e.y) - hs);
    return Math.sqrt(dx * dx + dy * dy) - r;
  }

  /** Why a unit or upgrade can't be queued right now, or null if it can. */
  trainBlock(team: Team, id: string, building?: number): string | null {
    const ts = this.teams[team];
    if (id === UPGRADE.id) {
      if (!this.has(team, 'forge')) return `Needs ${buildingFor(ts.faction, 'forge').name}`;
      const busy = this.buildings.some(b => b.team === team && b.queue.some(q => q.id === id));
      if (busy) return 'In progress';
      const lvl = UPGRADE.levels[ts.upgrade];
      if (!lvl) return 'Fully upgraded';
      if (ts.cinder < lvl.cinder) return 'Not enough cinder';
      if (ts.ichor < lvl.ichor) return 'Not enough ichor';
      return null;
    }
    const d = UNITS[id];
    if (!d || d.faction !== ts.faction) return 'Unavailable';
    const from = PRODUCER[d.role];
    if (!this.has(team, from)) return `Needs ${buildingFor(ts.faction, from).name}`;
    if (this.pop(team) + d.pop > this.popCap(team)) return this.popCap(team) >= POP_MAX ? 'Army is full' : 'Army cap reached';
    if (ts.cinder < d.cinder) return 'Not enough cinder';
    if (ts.ichor < d.ichor) return 'Not enough ichor';
    if (!this.producer(team, from, building)) return 'Queue is full';
    return null;
  }
  /** Spreads orders out: the shortest queue wins, and ties go to the building closest to a rally point. */
  private producer(team: Team, role: string, prefer?: number): Building | null {
    const all = this.buildings.filter(b => b.team === team && b.done && b.def.role === role), set = all.flatMap(b => b.rally ? [b.rally] : []);
    // A building without its own rally point is measured against the others', or the middle of the map if none are set.
    const goals: [number, number][] = set.length ? set : [[this.map.w / 2, this.map.h / 2]];
    const away = (b: Building) => Math.min(...(b.rally ? [b.rally] : goals).map(([x, y]) => dist(b.x, b.y, x, y)));
    let best: Building | null = null, near = 0;
    for (const b of all) {
      if (b.queue.length >= 5) continue;
      if (b.id === prefer) return b;
      const d = away(b);
      if (!best || b.queue.length < best.queue.length || (b.queue.length === best.queue.length && d < near)) { best = b; near = d; }
    }
    return best;
  }
  buildBlock(team: Team, id: string): string | null {
    const ts = this.teams[team], d = BUILDINGS[id];
    if (!d || d.faction !== ts.faction) return 'Unavailable';
    if (d.role === 'forge' && !this.has(team, 'hall')) return `Needs ${buildingFor(ts.faction, 'hall').name}`;
    if (ts.cinder < d.cinder) return 'Not enough cinder';
    if (ts.ichor < d.ichor) return 'Not enough ichor';
    return null;
  }
  canPlace(team: Team, d: BuildingDef, cx: number, cy: number): boolean {
    const { w, h } = this.map, ex = this.teams[team].explored;
    if (cx < 0 || cy < 0 || cx + d.size > w || cy + d.size > h) return false;
    for (let y = cy; y < cy + d.size; y++) for (let x = cx; x < cx + d.size; x++)
      if (this.grid.blocked[y * w + x] || this.map.deck[y * w + x] || !ex[y * w + x]) return false;
    if (d.role === 'tap') return this.wells.some(o => !o.building && o.x === cx + 1 && o.y === cy + 1);
    return !this.wells.some(o => o.x > cx - 1 && o.x < cx + d.size + 1 && o.y > cy - 1 && o.y < cy + d.size + 1);
  }

  // ---------------------------------------------------------------- commands

  /** Runs one player command. Returns an error message for the player, or null. */
  issue(team: Team, c: Command): string | null {
    if (this.winner !== null) return 'Match is over';
    const mine = (ids: number[]) => ids.map(i => this.byId.get(i)).filter((e): e is Unit => !!e && e.kind === 'unit' && e.team === team);
    switch (c.t) {
      case 'move': return this.moveGroup(mine(c.ids), c.x, c.y, c.run);
      case 'attack': {
        const e = this.byId.get(c.target);
        if (!e || e.team === team || !this.canSee(team, e)) return 'No target';
        let any = false;
        for (const u of mine(c.ids)) {
          if (!this.canHit(u.def, e)) continue;
          this.drop(u); u.order = { t: 'attack', id: e.id, lx: e.x, ly: e.y }; u.target = e.id; any = true;
        }
        return any ? null : 'These units cannot hit flyers';
      }
      case 'hold':
        for (const u of mine(c.ids)) { this.drop(u); u.order = { t: 'hold' }; u.target = 0; }
        return null;
      case 'gather': {
        if (!this.nodes.some(n => n.id === c.node)) return 'Nothing left there';
        for (const u of mine(c.ids)) if (u.def.role === 'worker') {
          this.drop(u); u.order = { t: 'gather', node: c.node, phase: u.carry ? 'back' : 'to', timer: 0 };
        }
        return null;
      }
      case 'assist': {
        const b = this.byId.get(c.building);
        if (!b || b.kind !== 'building' || b.team !== team) return 'No target';
        for (const u of mine(c.ids)) if (u.def.role === 'worker') {
          this.drop(u);
          if (!b.done) { u.order = { t: 'build', id: b.id }; b.builder = u.id; }
          else if (this.teams[team].faction === 'compact') u.order = { t: 'repair', id: b.id };
        }
        return null;
      }
      case 'train': {
        const why = this.trainBlock(team, c.unit, c.building);
        if (why) return why;
        const ts = this.teams[team], up = c.unit === UPGRADE.id;
        const cost = up ? UPGRADE.levels[ts.upgrade] : UNITS[c.unit];
        const b = this.producer(team, up ? 'forge' : PRODUCER[UNITS[c.unit].role], c.building);
        if (!b) return 'Queue is full';
        ts.cinder -= cost.cinder; ts.ichor -= cost.ichor;
        b.queue.push({ id: c.unit, left: s(cost.time), total: s(cost.time) });
        return null;
      }
      case 'repeat': {
        const d = UNITS[c.unit], ts = this.teams[team];
        if (!c.on) { ts.repeat = ts.repeat.filter(id => id !== c.unit); return null; }
        if (!d || d.faction !== ts.faction) return 'Unavailable';
        if (!this.has(team, PRODUCER[d.role])) return `Needs ${buildingFor(ts.faction, PRODUCER[d.role]).name}`;
        if (!ts.repeat.includes(c.unit)) ts.repeat.push(c.unit);
        return null;
      }
      case 'cancel': {
        const b = this.byId.get(c.building);
        if (!b || b.kind !== 'building' || b.team !== team) return 'Nothing to cancel';
        const ts = this.teams[team];
        if (!b.done) {
          ts.cinder += Math.floor(b.def.cinder * ECON.cancelRefund); ts.ichor += Math.floor(b.def.ichor * ECON.cancelRefund);
          this.removeBuilding(b);
          return null;
        }
        const q = b.queue.pop();
        if (!q) return 'Nothing to cancel';
        const cost = q.id === UPGRADE.id ? UPGRADE.levels[ts.upgrade] : UNITS[q.id];
        ts.cinder += cost.cinder; ts.ichor += cost.ichor;
        // Taking back the only order means stop, or repeat would place it again at once.
        if (!b.queue.length) ts.repeat = ts.repeat.filter(id => id !== q.id);
        return null;
      }
      case 'build': {
        const why = this.buildBlock(team, c.def);
        if (why) return why;
        const d = BUILDINGS[c.def];
        if (!this.canPlace(team, d, c.cx, c.cy)) return d.role === 'tap' ? 'Place it on an ichor well' : 'Cannot build there';
        if (!this.units.some(u => u.team === team && u.def.role === 'worker')) return 'No workers left';
        const ts = this.teams[team];
        ts.cinder -= d.cinder; ts.ichor -= d.ichor;
        this.assignBuilder(this.placeBuilding(team, d, c.cx, c.cy));
        return null;
      }
      case 'rally': {
        const b = this.byId.get(c.building);
        if (!b || b.kind !== 'building' || b.team !== team) return 'No building';
        b.rally = [c.x, c.y];
        return null;
      }
    }
  }

  private moveGroup(us: Unit[], x: number, y: number, run: boolean): string | null {
    if (!us.length) return 'Nothing selected';
    x = Math.max(0.5, Math.min(this.map.w - 0.5, x)); y = Math.max(0.5, Math.min(this.map.h - 0.5, y));
    const [fx, fy] = this.grid.nearestFree(x, y);
    // Slots spiral out from the target. Tanky units take the inner slots, so they lead.
    let biggest = 0;
    for (const u of us) biggest = Math.max(biggest, u.def.radius);
    const step = biggest * 2.2 + 0.2, slots: [number, number][] = [];
    for (let r = 0; slots.length < us.length && r < 40; r++)
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++)
        if (Math.max(Math.abs(i), Math.abs(j)) === r) slots.push([i * step, j * step]);
    const free = [...us];
    for (const [ox, oy] of slots) {
      if (!free.length) break;
      let bi = 0, bd = Infinity;
      for (let i = 0; i < free.length; i++) {
        const d = dist(free[i].x, free[i].y, fx + ox, fy + oy);
        if (d < bd) { bd = d; bi = i; }
      }
      const u = free.splice(bi, 1)[0];
      let gx = Math.max(0.5, Math.min(this.map.w - 0.5, fx + ox)), gy = Math.max(0.5, Math.min(this.map.h - 0.5, fy + oy));
      if (u.def.role !== 'flyer') [gx, gy] = this.grid.nearestFree(gx, gy);
      this.drop(u);
      u.order = { t: 'move', run: run || u.def.role === 'worker', fx, fy, gx, gy };
      u.target = 0; u.stuck = 0;
    }
    return null;
  }
  /** Release anything a worker was committed to before it takes a new order. */
  private drop(u: Unit) {
    if (u.order.t === 'build') {
      const b = this.byId.get(u.order.id);
      if (b && b.kind === 'building' && b.builder === u.id) b.builder = 0;
    }
    u.idle = 0;
  }

  // ---------------------------------------------------------------- creation and removal

  private placeBuilding(team: Team, def: BuildingDef, cx: number, cy: number): Building {
    const b: Building = {
      kind: 'building', id: this.nextId++, team, def, cx, cy, x: cx + def.size / 2, y: cy + def.size / 2,
      hp: Math.round(def.hp * 0.1), progress: 0, done: false, queue: [], rally: null, target: 0, cd: 0,
      builder: 0, well: 0, spread: 0, lastHit: -999, dead: false,
    };
    this.stamp(b, 1);
    if (def.role === 'tap') {
      const o = this.wells.find(v => v.x === b.x && v.y === b.y);
      if (o) { o.building = b.id; b.well = o.id; }
    }
    this.buildings.push(b); this.byId.set(b.id, b);
    return b;
  }
  private stamp(b: Building, v: number) {
    for (let y = b.cy; y < b.cy + b.def.size; y++) for (let x = b.cx; x < b.cx + b.def.size; x++)
      this.grid.blocked[y * this.map.w + x] = v;
    this.grid.refresh();
  }
  private removeBuilding(b: Building) {
    b.dead = true;
    this.byId.delete(b.id);
    this.buildings = this.buildings.filter(o => o !== b);
    this.stamp(b, 0);
    const o = this.wells.find(v => v.building === b.id);
    if (o) o.building = 0;
  }
  private spawn(b: Building, def: UnitDef) {
    const to = b.rally ?? [this.map.w / 2, this.map.h / 2];
    const d = dist(b.x, b.y, to[0], to[1]) || 1, r = b.def.size / 2 + 0.7;
    const [x, y] = this.grid.nearestFree(
      b.x + ((to[0] - b.x) / d) * r + this.rng.range(-0.4, 0.4), b.y + ((to[1] - b.y) / d) * r + this.rng.range(-0.4, 0.4));
    const u: Unit = {
      kind: 'unit', id: this.nextId++, team: b.team, def, x, y, px: x, py: y, dx: (to[0] - b.x) / d, dy: (to[1] - b.y) / d,
      hp: def.hp, order: { t: 'idle' }, target: 0, cd: 0, lastHit: -999, still: 0, reso: 0, carry: 0,
      ax: x, ay: y, stuck: 0, pushed: false, idle: 999, dead: false,
    };
    this.units.push(u); this.byId.set(u.id, u);
    if (def.role !== 'worker') {
      const home = b.rally ?? this.defaultRally(b);
      this.moveGroup([u], home[0] + this.rng.range(-1, 1), home[1] + this.rng.range(-1, 1), false);
    }
    this.events.push({ k: 'trained', x, y, team: b.team, def: def.id });
  }
  private defaultRally(b: Building): [number, number] {
    const d = dist(b.x, b.y, this.map.w / 2, this.map.h / 2) || 1, r = b.def.size / 2 + 2;
    return [b.x + ((this.map.w / 2 - b.x) / d) * r, b.y + ((this.map.h / 2 - b.y) / d) * r];
  }

  // ---------------------------------------------------------------- combat

  canHit(d: { role: string }, e: Entity) { return !isAir(e) || d.role === 'turret' || (HITS_AIR as string[]).includes(d.role); }

  private damage(src: { team: Team; id: number; x: number; y: number } | null, role: string, amount: number, e: Entity) {
    if (e.dead) return;
    const ts = this.teams[e.team];
    if (e.kind === 'unit') {
      if ((STRONG_VS as Record<string, string[]>)[role]?.includes(e.def.role)) amount *= STRONG;
      amount /= 1 + UPGRADE.toughness * ts.upgrade;
      if (ts.faction === 'compact' && e.still >= s(TRAITS.digInDelay)) amount *= 1 - TRAITS.digInReduce;
      if (ts.faction === 'choir') amount *= 1 - TRAITS.resoReduce * e.reso;
      const t = e.order.t;
      if (src && !e.target && (t === 'idle' || (t === 'move' && !e.order.run))) {
        const a = this.byId.get(src.id);
        if (a && e.def.role !== 'worker' && this.canHit(e.def, a) && this.canSee(e.team, a)) e.target = a.id;
      }
    } else amount *= (VS_BUILDING as Record<string, number>)[role] ?? 0.6;
    e.hp -= amount; e.lastHit = this.tick;
    if (this.tick - this.lastAlert[e.team] > s(8)) {
      this.lastAlert[e.team] = this.tick;
      this.events.push({ k: 'alert', x: e.x, y: e.y, team: e.team });
    }
    if (e.hp > 0) return;
    e.dead = true;
    if (src) this.teams[src.team].stats.killed++;
    ts.stats.lost++;
    this.events.push({ k: 'death', x: e.x, y: e.y, def: e.def.id, team: e.team, building: e.kind === 'building', size: e.kind === 'unit' ? e.def.radius : e.def.size / 2 });
    if (e.kind === 'building') this.removeBuilding(e);
    else { this.drop(e); this.byId.delete(e.id); }
  }

  private pickTarget(a: Unit | Building, reach: number): number {
    const r = a.kind === 'unit' ? a.def.radius : a.def.size / 2;
    let best = 0, bs = Infinity;
    const strong: string[] = a.kind === 'unit' ? STRONG_VS[a.def.role] : [];
    for (const e of this.near(a.x, a.y, reach + r + 1)) {
      if (e.team === a.team || e.dead || !this.canHit(a.def, e)) continue;
      const g = dist(a.x, a.y, e.x, e.y) - r - e.def.radius;
      if (g > reach || !this.canSee(a.team, e)) continue;
      if (a.kind === 'unit' && a.def.minRange && g < a.def.minRange) continue;
      let sc = g + (g > a.def.range ? 3 : 0) - (strong.includes(e.def.role) ? 2 : 0) + (e.def.role === 'worker' ? 1.5 : 0);
      if (e.id === a.target) sc -= 1.5;
      if (sc < bs) { bs = sc; best = e.id; }
    }
    if (a.kind === 'unit') for (const e of this.buildings) {
      if (e.team === a.team) continue;
      const g = this.gap(a, e);
      if (g > reach || g < a.def.minRange - 1 || !this.canSee(a.team, e)) continue;
      const sc = g + (g > a.def.range ? 3 : 0) + (e.def.role === 'turret' && e.done ? 1.5 : 7) - (a.def.role === 'siege' ? 4 : 0) - (e.id === a.target ? 1.5 : 0);
      if (sc < bs) { bs = sc; best = e.id; }
    }
    return best;
  }

  private fire(a: Unit | Building, e: Entity) {
    const ts = this.teams[a.team];
    a.cd = s(a.def.cooldown);
    let dmg = a.def.damage * (1 + UPGRADE.damage * ts.upgrade);
    if (a.kind === 'unit') {
      if (ts.faction === 'choir') dmg *= 1 + TRAITS.resoDamage * a.reso;
      if (a.def.splash) {
        const t = Math.max(6, s(dist(a.x, a.y, e.x, e.y) / 11));
        this.shells.push({ x0: a.x, y0: a.y, x1: e.x, y1: e.y, t, total: t, team: a.team, def: a.def, dmg });
        this.events.push({ k: 'launch', id: a.id, x: a.x, y: a.y, def: a.def.id, team: a.team });
        return;
      }
    }
    this.events.push({ k: 'shot', id: a.id, x0: a.x, y0: a.y, x1: e.x, y1: e.y, def: a.def.id, team: a.team, air: isAir(e) });
    this.damage(a, a.def.role, dmg, e);
  }

  private stepShells() {
    if (!this.shells.length) return;
    for (const p of this.shells) {
      if (--p.t > 0) continue;
      this.events.push({ k: 'blast', x: p.x1, y: p.y1, r: p.def.splash, def: p.def.id, team: p.team });
      for (const e of this.near(p.x1, p.y1, p.def.splash + 1)) {
        if (e.team === p.team || e.dead || isAir(e)) continue;
        const g = dist(p.x1, p.y1, e.x, e.y) - e.def.radius;
        if (g <= p.def.splash) this.damage({ team: p.team, id: 0, x: p.x0, y: p.y0 }, 'siege', p.dmg * (g < p.def.splash * 0.4 ? 1 : 0.6), e);
      }
      for (const b of [...this.buildings])
        if (b.team !== p.team && Math.abs(p.x1 - b.x) <= b.def.size / 2 && Math.abs(p.y1 - b.y) <= b.def.size / 2)
          this.damage({ team: p.team, id: 0, x: p.x0, y: p.y0 }, 'siege', p.dmg, b);
    }
    this.shells = this.shells.filter(p => p.t > 0);
  }

  // ---------------------------------------------------------------- movement

  private rehash() {
    for (const c of this.hash) c.length = 0;
    for (const u of this.units) if (!u.dead) this.hash[(Math.floor(u.y) >> 1) * this.hw + (Math.floor(u.x) >> 1)].push(u);
  }
  /** Units in the hash cells around a point. Callers still check exact distance. */
  near(x: number, y: number, r: number): Unit[] {
    const out: Unit[] = [];
    const x0 = Math.max(0, Math.floor(x - r) >> 1), x1 = Math.min(this.hw - 1, Math.floor(x + r) >> 1);
    const y0 = Math.max(0, Math.floor(y - r) >> 1), y1 = Math.min(this.hh - 1, Math.floor(y + r) >> 1);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) for (const u of this.hash[j * this.hw + i]) out.push(u);
    return out;
  }
  speed(u: Unit) {
    return u.def.speed * (this.mire[u.team][this.cell(u.x, u.y)] ? TRAITS.mireSpeed : 1);
  }
  /** Walk toward a point, following `field` whenever the straight line is blocked. */
  private walk(u: Unit, x: number, y: number, field: () => Int32Array) {
    let tx = x, ty = y;
    if (u.def.role !== 'flyer') {
      if (this.grid.blockedAt(u.x, u.y)) [tx, ty] = this.grid.nearestFree(u.x, u.y);
      else if (!this.grid.clear(u.x, u.y, x, y)) {
        const n = this.grid.next(field(), u.x, u.y);
        if (n) [tx, ty] = n;
      }
    }
    const d = dist(u.x, u.y, tx, ty);
    if (d < 1e-4) return;
    const st = Math.min(d, this.speed(u) * DT);
    u.dx = (tx - u.x) / d; u.dy = (ty - u.y) / d;
    this.shift(u, u.dx * st, u.dy * st);
    u.still = 0;
  }
  private walkTo(u: Unit, e: Entity) {
    this.walk(u, e.x, e.y, () => e.kind === 'building'
      ? this.grid.field(e.cx, e.cy, e.def.size) : this.grid.field(Math.floor(e.x), Math.floor(e.y)));
  }
  private shift(u: Unit, dx: number, dy: number) {
    const { w, h } = this.map;
    const nx = Math.max(0.3, Math.min(w - 0.3, u.x + dx)), ny = Math.max(0.3, Math.min(h - 0.3, u.y + dy));
    if (u.def.role === 'flyer' || !this.grid.blockedAt(nx, ny) || this.grid.blockedAt(u.x, u.y)) { u.x = nx; u.y = ny; }
    else if (!this.grid.blockedAt(nx, u.y)) u.x = nx;
    else if (!this.grid.blockedAt(u.x, ny)) u.y = ny;
  }
  private separate() {
    for (const a of this.units) {
      if (a.dead || a.order.t === 'gather') continue;
      const air = isAir(a);
      for (const b of this.near(a.x, a.y, a.def.radius + 0.8)) {
        if (b.id <= a.id || b.dead || isAir(b) !== air || b.order.t === 'gather') continue;
        const min = (a.def.radius + b.def.radius) * 1.12;
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d >= min) continue;
        if (d < 0.01) { dx = (a.id % 3) - 1 || 0.5; dy = (b.id % 3) - 1 || 0.5; d = Math.sqrt(dx * dx + dy * dy); }
        const push = Math.min(0.09, (min - d) * 0.35) / d;
        // Units standing their ground give way less than units on the move.
        const wa = a.order.t === 'hold' ? 0.15 : a.still > 4 ? 0.6 : 1, wb = b.order.t === 'hold' ? 0.15 : b.still > 4 ? 0.6 : 1;
        this.shift(a, -dx * push * wa, -dy * push * wa);
        this.shift(b, dx * push * wb, dy * push * wb);
      }
    }
  }

  // ---------------------------------------------------------------- unit behavior

  private stepUnit(u: Unit) {
    if (u.cd > 0) u.cd--;
    u.still++;
    if (u.def.role === 'worker') { this.stepWorker(u); return; }
    const o = u.order;
    if (o.t !== 'move' || !o.run) {
      let e = u.target ? this.byId.get(u.target) : undefined;
      if (e && !this.canSee(u.team, e)) e = undefined;
      if (o.t === 'attack') {
        const main = this.byId.get(o.id);
        if (!main) { u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; u.target = 0; return; }
        if (this.canSee(u.team, main)) { e = main; o.lx = main.x; o.ly = main.y; } else e = undefined;
      } else if (!e || (this.tick + u.id) % 5 === 0) {
        const reach = o.t === 'hold' ? u.def.range : Math.max(u.def.range + 1.5, 6.5);
        u.target = this.pickTarget(u, reach) || (e && o.t !== 'hold' && this.gap(u, e) < 11 ? e.id : 0);
        e = u.target ? this.byId.get(u.target) : undefined;
      }
      if (e) {
        const g = this.gap(u, e);
        if (g <= u.def.range && g >= u.def.minRange - (e.kind === 'building' ? 1 : 0)) {
          const d = dist(u.x, u.y, e.x, e.y) || 1;
          u.dx = (e.x - u.x) / d; u.dy = (e.y - u.y) / d;
          if (u.cd <= 0) this.fire(u, e);
          return;
        }
        if (o.t !== 'hold' && g > u.def.range) this.walkTo(u, e);
        return;
      }
      if (o.t === 'attack') {
        if (dist(u.x, u.y, o.lx, o.ly) < 1.5) { u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; }
        else this.walk(u, o.lx, o.ly, () => this.grid.field(Math.floor(o.lx), Math.floor(o.ly)));
        return;
      }
    }
    if (o.t === 'move') this.stepMove(u);
    else if (o.t === 'idle' && dist(u.x, u.y, u.ax, u.ay) > 2.5)
      this.walk(u, u.ax, u.ay, () => this.grid.field(Math.floor(u.ax), Math.floor(u.ay)));
  }

  private stepMove(u: Unit) {
    const o = u.order;
    if (o.t !== 'move') return;
    const d = dist(u.x, u.y, o.gx, o.gy), before = [u.x, u.y];
    if (d > 0.12) this.walk(u, o.gx, o.gy, () => this.grid.field(Math.floor(o.fx), Math.floor(o.fy)));
    const moved = dist(before[0], before[1], u.x, u.y);
    // Crowded arrivals settle where they are instead of shoving forever.
    if (d < 3 && (moved < 0.02 || u.pushed)) u.stuck++;
    if (d <= 0.12 || u.stuck > 12) { u.order = { t: 'idle' }; u.ax = u.x; u.ay = u.y; u.stuck = 0; u.idle = 0; }
    else if (d < 3 && this.near(u.x, u.y, 1).some(v => v !== u && v.team === u.team && v.order.t === 'idle' && v.still > 6 && isAir(v) === isAir(u)
      && dist(u.x, u.y, v.x, v.y) < u.def.radius + v.def.radius + 0.05)) u.stuck++;
  }

  private stepWorker(u: Unit) {
    const o = u.order;
    switch (o.t) {
      case 'move': this.stepMove(u); return;
      case 'hold': return;
      case 'attack': u.order = { t: 'idle' }; return;
      case 'idle':
        if (++u.idle > s(ECON.workerIdle)) this.findWork(u);
        return;
      case 'build': {
        const b = this.byId.get(o.id);
        if (!b || b.kind !== 'building' || b.done) { this.findWork(u); return; }
        if (this.gap(u, b) > 0.5) { this.walkTo(u, b); return; }
        const add = 1 / s(b.def.time);
        b.progress = Math.min(1, b.progress + add);
        b.hp = Math.min(b.def.hp, b.hp + b.def.hp * 0.9 * add);
        this.face(u, b.x, b.y);
        if (b.progress >= 1) {
          b.done = true; b.builder = 0;
          this.teams[b.team].stats.built++;
          this.events.push({ k: 'built', x: b.x, y: b.y, team: b.team, def: b.def.id });
          this.findWork(u);
        }
        return;
      }
      case 'repair': {
        const e = this.byId.get(o.id), max = e?.def.hp ?? 0;
        if (!e || e.hp >= max || dist(u.x, u.y, e.x, e.y) > TRAITS.repairRange + 4) { this.findWork(u); return; }
        if (this.gap(u, e) > 0.7) { this.walkTo(u, e); return; }
        e.hp = Math.min(max, e.hp + TRAITS.repairPerSec * DT);
        this.face(u, e.x, e.y);
        return;
      }
      case 'gather': {
        if (o.phase === 'back') {
          const core = this.nearestCore(u);
          if (!core) { u.order = { t: 'idle' }; u.idle = 0; return; }
          if (this.gap(u, core) > 0.25) { this.walkTo(u, core); return; }
          const ts = this.teams[u.team];
          ts.cinder += u.carry; ts.stats.gathered += u.carry; u.carry = 0; o.phase = 'to';
          return;
        }
        const n = this.nodes.find(v => v.id === o.node);
        if (!n) { if (u.carry) o.phase = 'back'; else this.findWork(u); return; }
        if (o.phase === 'to') {
          if (dist(u.x, u.y, n.x, n.y) > 1.15) this.walk(u, n.x, n.y, () => this.grid.field(n.cx, n.cy));
          else { o.phase = 'mine'; o.timer = s(ECON.mineTime); }
          return;
        }
        this.face(u, n.x, n.y);
        if (--o.timer > 0) return;
        u.carry = Math.min(ECON.carry, n.amount); n.amount -= u.carry; o.phase = 'back';
        if (n.amount <= 0) {
          this.nodes = this.nodes.filter(v => v !== n);
          this.grid.blocked[n.cy * this.map.w + n.cx] = 0; this.grid.refresh();
        }
      }
    }
  }
  private face(u: Unit, x: number, y: number) {
    const d = dist(u.x, u.y, x, y) || 1;
    u.dx = (x - u.x) / d; u.dy = (y - u.y) / d;
  }
  private nearestCore(u: Unit): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.buildings) if (b.team === u.team && b.done && b.def.role === 'core') {
      const d = dist(u.x, u.y, b.x, b.y);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  /** Sends a worker to the least crowded cinder near one of its own cores. */
  private findWork(u: Unit) {
    u.idle = 0;
    if (u.carry) { u.order = { t: 'gather', node: 0, phase: 'back', timer: 0 }; return; }
    const load = new Map<number, number>();
    for (const w of this.units) if (w !== u && w.team === u.team && w.order.t === 'gather') load.set(w.order.node, (load.get(w.order.node) ?? 0) + 1);
    let best = 0, bs = Infinity;
    for (const b of this.buildings) {
      if (b.team !== u.team || !b.done || b.def.role !== 'core') continue;
      for (const n of this.nodes) {
        const d = dist(b.x, b.y, n.x, n.y);
        if (d > 11) continue;
        const k = load.get(n.id) ?? 0;
        const sc = d + dist(u.x, u.y, n.x, n.y) * 0.15 + (k >= 2 ? 30 + k * 10 : k * 1.5);
        if (sc < bs) { bs = sc; best = n.id; }
      }
    }
    u.order = best ? { t: 'gather', node: best, phase: 'to', timer: 0 } : { t: 'idle' };
  }
  private assignBuilder(b: Building) {
    let best: Unit | null = null, bs = Infinity;
    for (const u of this.units) {
      if (u.team !== b.team || u.def.role !== 'worker' || u.dead || u.order.t === 'build' || u.order.t === 'hold') continue;
      const sc = dist(u.x, u.y, b.x, b.y) + (u.carry ? 2 : 0) + (u.order.t === 'move' ? 8 : 0);
      if (sc < bs) { bs = sc; best = u; }
    }
    if (best) { this.drop(best); best.order = { t: 'build', id: b.id }; b.builder = best.id; }
  }

  // ---------------------------------------------------------------- buildings and team upkeep

  private stepBuilding(b: Building) {
    if (!b.done) return;
    if (b.cd > 0) b.cd--;
    if (b.def.role === 'tap') this.teams[b.team].ichor += ECON.tapPerSec * DT;
    if (b.def.role === 'turret') {
      if ((this.tick + b.id) % 5 === 0) b.target = this.pickTarget(b, b.def.range);
      const e = b.target ? this.byId.get(b.target) : undefined;
      if (e && b.cd <= 0 && dist(b.x, b.y, e.x, e.y) <= b.def.range + b.def.size / 2 + 0.6) this.fire(b, e);
    }
    const q = b.queue[0];
    if (q && --q.left <= 0) {
      b.queue.shift();
      const ts = this.teams[b.team];
      if (q.id === UPGRADE.id) { ts.upgrade++; this.events.push({ k: 'upgraded', team: b.team }); }
      else {
        const d = UNITS[q.id];
        for (let i = 0; i < d.batch; i++) this.spawn(b, d);
        ts.stats.trained += d.batch;
      }
    }
  }

  /** Hands idle buildings the next unit on repeat. Taking turns keeps cheap units from starving costly ones. */
  private keepTraining(team: Team) {
    const ts = this.teams[team];
    for (const id of [...ts.repeat]) {
      const d = UNITS[id], b = this.producer(team, PRODUCER[d.role]);
      if (!b || b.queue.length || this.pop(team) + d.pop > this.popCap(team)) continue;
      if (d.role === 'worker' && !this.wantsWorkers(team)) continue;
      // Waiting for ichor holds nobody else up. Waiting for cinder does, so the one next in line can be paid for.
      if (ts.ichor < d.ichor) continue;
      if (ts.cinder < d.cinder) return;
      this.issue(team, { t: 'train', unit: id });
      ts.repeat = [...ts.repeat.filter(v => v !== id), id];
    }
  }
  /** Finished cores that have no cinder left to dig nearby. */
  dry(team: Team): number { return this.buildings.filter(b => b.team === team && b.done && b.def.role === 'core' && !this.nodes.some(n => dist(b.x, b.y, n.x, n.y) <= ECON.reach)).length; }
  /** Two workers can share a cinder patch. Any more would only fill the army cap. */
  private wantsWorkers(team: Team): boolean {
    const mine = this.buildings.filter(b => b.team === team), cores = mine.filter(b => b.done && b.def.role === 'core');
    const patches = this.nodes.filter(n => cores.some(c => dist(c.x, c.y, n.x, n.y) <= ECON.reach)).length;
    const have = this.units.filter(u => u.team === team && u.def.role === 'worker').length + mine.reduce((n, b) => n + b.queue.filter(q => UNITS[q.id]?.role === 'worker').length, 0);
    return have < patches * 2;
  }

  private updateMire() {
    const { w, h } = this.map;
    let changed = false;
    for (const t of [0, 1] as Team[]) {
      if (this.teams[t].faction !== 'bloom') continue;
      const m = this.mire[t], next = new Uint8Array(w * h);
      for (const b of this.buildings) {
        if (b.team !== t || !b.done) continue;
        b.spread = Math.min(b.def.role === 'core' ? TRAITS.mireCore : TRAITS.mireOther, b.spread + TRAITS.mireGrow);
        this.stampCircle(next, b.x, b.y, b.spread + b.def.size / 2 - 1);
      }
      for (let i = 0; i < next.length; i++) if (this.map.wall[i]) next[i] = 0;
      for (let i = 0; i < next.length; i++) if (m[i] !== next[i]) { changed = true; m[i] = next[i]; }
    }
    if (changed) this.mireVersion++;
  }
  private stampCircle(a: Uint8Array, x: number, y: number, r: number) {
    const { w, h } = this.map, r2 = r * r;
    const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.floor(y + r));
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.floor(x + r));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = i + 0.5 - x, dy = j + 0.5 - y;
      if (dx * dx + dy * dy <= r2) a[j * w + i] = 1;
    }
  }
  private updateVision() {
    for (const t of [0, 1] as Team[]) {
      const ts = this.teams[t], v = ts.visible;
      v.fill(0);
      for (const u of this.units) if (u.team === t) this.stampCircle(v, u.x, u.y, u.def.sight);
      for (const b of this.buildings) if (b.team === t) this.stampCircle(v, b.x, b.y, b.done ? b.def.sight : 3);
      for (let i = 0; i < v.length; i++) if (v[i]) ts.explored[i] = 1;
      for (const b of this.buildings) if (b.team !== t && this.canSee(t, b))
        ts.seen.set(b.id, { id: b.id, def: b.def, x: b.x, y: b.y, done: b.done });
      for (const [id, g] of ts.seen) if (!this.byId.has(id) && v[this.cell(g.x, g.y)]) ts.seen.delete(id);
    }
  }
  private upkeep() {
    // Once a second: traits, repairs, unattended construction sites, and ash sifted by cores that ran dry.
    for (const t of [0, 1] as Team[]) { const n = this.dry(t) * ECON.sift, ts = this.teams[t]; ts.cinder += n; ts.stats.gathered += n; }
    for (const u of this.units) {
      const f = this.teams[u.team].faction;
      if (f === 'bloom' && u.hp < u.def.hp && this.mire[u.team][this.cell(u.x, u.y)]) u.hp = Math.min(u.def.hp, u.hp + TRAITS.mireHeal);
    }
    for (const b of [...this.buildings]) {
      if (!b.done) {
        const w = b.builder ? this.byId.get(b.builder) : undefined;
        if (!w || w.kind !== 'unit' || w.order.t !== 'build' || w.order.id !== b.id) this.assignBuilder(b);
      }
    }
    for (const t of [0, 1] as Team[]) {
      if (this.teams[t].faction !== 'compact') continue;
      const crews = new Map<number, number>();
      let busy = 0;
      for (const u of this.units) if (u.team === t && u.order.t === 'repair') { crews.set(u.order.id, (crews.get(u.order.id) ?? 0) + 1); busy++; }
      const hurt: Entity[] = [
        ...this.buildings.filter(b => b.team === t && b.done && b.hp < b.def.hp * 0.95),
        ...this.units.filter(u => u.team === t && u.def.role !== 'worker' && u.hp < u.def.hp * 0.9 && u.order.t === 'idle' && u.still > 20 && this.tick - u.lastHit > s(4)),
      ];
      for (const e of hurt) {
        if (busy >= 4) break;
        if ((crews.get(e.id) ?? 0) >= 2) continue;
        let best: Unit | null = null, bd = TRAITS.repairRange;
        for (const u of this.units) if (u.team === t && u.order.t === 'gather' && !u.carry) {
          const d = dist(u.x, u.y, e.x, e.y);
          if (d < bd) { bd = d; best = u; }
        }
        if (best) { best.order = { t: 'repair', id: e.id }; busy++; }
      }
    }
  }
  private updateResonance() {
    for (const u of this.units) {
      if (u.dead || this.teams[u.team].faction !== 'choir' || u.def.role === 'worker') continue;
      let n = 0;
      for (const v of this.near(u.x, u.y, TRAITS.resoRange))
        if (v !== u && v.team === u.team && v.def.role !== 'worker' && dist(u.x, u.y, v.x, v.y) <= TRAITS.resoRange) n++;
      u.reso = Math.min(TRAITS.resoMax, n);
    }
  }

  step() {
    if (this.winner !== null) return;
    this.tick++;
    for (const u of this.units) { u.px = u.x; u.py = u.y; }
    this.rehash();
    if (this.tick % 5 === 0) this.updateResonance();
    // Alternate who acts first so neither side gains from list order.
    const us = this.units, n = us.length, rev = this.tick & 1;
    for (let i = 0; i < n; i++) { const u = us[rev ? n - 1 - i : i]; if (!u.dead) this.stepUnit(u); }
    this.separate();
    for (const b of [...this.buildings]) if (!b.dead) this.stepBuilding(b);
    for (const t of [0, 1] as Team[]) if (this.teams[t].repeat.length) this.keepTraining(t);
    this.stepShells();
    if (this.units.some(u => u.dead)) this.units = this.units.filter(u => !u.dead);
    if (this.tick % 4 === 0) this.updateVision();
    if (this.tick % TICK === 0) { this.updateMire(); this.upkeep(); }
    for (const t of [0, 1] as Team[]) {
      if (this.buildings.some(b => b.team === t && b.def.role === 'core')) continue;
      this.teams[t].alive = false;
      this.winner = (1 - t) as Team;
      this.events.push({ k: 'over', winner: this.winner });
      break;
    }
  }

  /** Everything needed to carry on later, as plain JSON. A restored match plays out exactly as this one would have. */
  save() {
    const { map, tick, winner, nodes, wells, mireVersion, nextId } = this;
    return {
      map: map.def.id, tick, winner, nodes, wells, mireVersion, nextId, rng: this.rng.s, alert: this.lastAlert,
      units: this.units.map(strip), buildings: this.buildings.map(strip), shells: this.shells.map(strip),
      mire: this.mire.map(pack), wall: pack(map.wall), blocked: pack(this.grid.blocked),
      teams: this.teams.map(t => ({ ...t, visible: pack(t.visible), explored: pack(t.explored), seen: [...t.seen.values()].map(strip) })),
    };
  }
  /** Rebuilds a match from `save()`. Throws when the save does not fit this version of the game. */
  static load(d: SavedWorld, map: MapDef): World {
    const w = new World(map, [d.teams[0].faction, d.teams[1].faction], 0), size = w.map.w * w.map.h;
    if (d.map !== map.id || d.wall !== pack(w.map.wall) || d.wells.length !== w.wells.length) throw new Error('The map has changed');
    w.tick = d.tick; w.winner = d.winner; w.nodes = d.nodes; w.wells = d.wells; w.mireVersion = d.mireVersion; w.nextId = d.nextId; w.rng.s = d.rng; w.lastAlert = [...d.alert];
    w.units = d.units.map(u => { const def = find(UNITS, u.def); return { ...u, def, hp: Math.min(u.hp, def.hp) }; }); w.buildings = d.buildings.map(b => ({ ...b, def: find(BUILDINGS, b.def) })); w.shells = d.shells.map(p => ({ ...p, def: find(UNITS, p.def) }));
    w.mire = [unpack(d.mire[0], size), unpack(d.mire[1], size)]; w.grid.blocked.set(unpack(d.blocked, size)); w.grid.refresh();
    w.teams = d.teams.map(t => ({ ...t, visible: unpack(t.visible, size), explored: unpack(t.explored, size), seen: new Map(t.seen.map(g => [g.id, { ...g, def: find(BUILDINGS, g.def) }])) })) as [TeamState, TeamState];
    w.byId = new Map([...w.units, ...w.buildings].sort((a, b) => a.id - b.id).map(e => [e.id, e])); w.rehash();
    return w;
  }

  /** Cheap fingerprint of the match state, for replay checks. */
  checksum(): number {
    let c = this.tick;
    const mix = (v: number) => { c = (Math.imul(c, 31) + Math.floor(v * 1000)) | 0; };
    for (const u of this.units) { mix(u.id); mix(u.x); mix(u.y); mix(u.hp); }
    for (const b of this.buildings) { mix(b.id); mix(b.hp); }
    for (const t of this.teams) { mix(t.cinder); mix(t.ichor); }
    return c;
  }
}
