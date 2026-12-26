// The computer opponent. It plays through the same commands and the same fog as a person,
// and gets no bonus resources: difficulty only changes how fast and how well it thinks.
import { PRODUCER, STRONG_VS, TICK, UNITS, UPGRADE, buildingFor, buildingsOf, unitFor, unitsOf } from './data.ts';
import type { BuildingRole, Role } from './data.ts';
import { Rng } from './rng.ts';
import { dist } from './world.ts';
import type { Building, Team, Unit, World } from './world.ts';

export type Level = 'easy' | 'normal' | 'hard';
interface Tuning { think: number; workers: number; halls: number; firstPush: number; growth: number; counters: number; retreat: number; expandAt: number; turrets: number; wait: number; pushAfter: number; skip: number }
const LEVELS: Record<Level, Tuning> = {
  easy: { think: 50, workers: 8, halls: 1, firstPush: 14, growth: 5, counters: 0, retreat: 0, expandAt: 9999, turrets: 1, wait: 150, pushAfter: 240, skip: 0.55 },
  normal: { think: 24, workers: 14, halls: 2, firstPush: 20, growth: 8, counters: 0.6, retreat: 0.45, expandAt: 200, turrets: 1, wait: 60, pushAfter: 160, skip: 0.2 },
  hard: { think: 8, workers: 20, halls: 3, firstPush: 24, growth: 10, counters: 1.2, retreat: 0.65, expandAt: 130, turrets: 2, wait: 25, pushAfter: 0, skip: 0 },
};
const MIX: Record<Role, number> = { worker: 0, front: 3, ranged: 3.2, raider: 1.3, siege: 1.3, flyer: 1.5 };

export type SavedAI = ReturnType<AI['save']>;

export class AI {
  world: World; team: Team; tune: Tuning; rng: Rng;
  private mode: 'gather' | 'attack' = 'gather';
  private push: number; private lastPush = 0; private want: string | null = null;
  private hunt: [number, number] | null = null; private broke = false;
  /** Army it wants before attacking once the cinder has run out. Grows each time that fails. */
  private last = 12;
  /** No cinder left beside any core. Worked out again before every use. */ private dry = false;
  private spotted = new Map<number, { role: Role; pop: number }>();
  private bias: Record<string, number> = {};

  constructor(world: World, team: Team, level: Level, seed: number) {
    this.world = world; this.team = team; this.tune = LEVELS[level]; this.rng = new Rng(seed ^ 0x5bd1e995);
    this.push = this.tune.firstPush + this.rng.range(-3, 4);
    // Each match leans toward a different army so games do not repeat.
    for (const r of Object.keys(MIX)) this.bias[r] = this.rng.range(0.6, 1.5);
  }
  /** What it is thinking, for a match that is put away and picked up later. */
  save() {
    const { mode, push, last, lastPush, want, hunt, broke, bias } = this;
    return { mode, push, last, lastPush, want, hunt, broke, bias, rng: this.rng.s, spotted: [...this.spotted] };
  }
  static load(world: World, team: Team, level: Level, d: SavedAI): AI {
    const a = new AI(world, team, level, 0), { rng, spotted, ...rest } = d;
    Object.assign(a, rest); a.rng.s = rng; a.spotted = new Map(spotted); return a;
  }
  private get ts() { return this.world.teams[this.team]; }

  step() {
    const w = this.world;
    if (w.winner !== null || (w.tick + this.team * 3) % this.tune.think) return;
    const mine = w.buildings.filter(b => b.team === this.team);
    const cores = mine.filter(b => b.def.role === 'core');
    if (!cores.length) return;
    this.watch();
    this.economy(mine, cores);
    this.train(mine);
    this.army(mine, cores[0]);
  }

  private watch() {
    const w = this.world;
    for (const u of w.units) if (u.team !== this.team && u.def.role !== 'worker' && w.canSee(this.team, u))
      this.spotted.set(u.id, { role: u.def.role, pop: u.def.pop / u.def.batch });
    for (const id of this.spotted.keys()) if (!w.byId.has(id)) this.spotted.delete(id);
  }

  private economy(mine: Building[], cores: Building[]) {
    const w = this.world, f = this.ts.faction, time = w.tick / TICK;
    const count = (r: BuildingRole) => mine.filter(b => b.def.role === r).length;
    const workers = w.units.filter(u => u.team === this.team && u.def.role === 'worker').length
      + mine.reduce((n, b) => n + b.queue.filter(q => UNITS[q.id]?.role === 'worker').length, 0);
    const doneCores = cores.filter(c => c.done);
    const goal = Math.min(this.tune.workers + (doneCores.length - 1) * 7, 28);
    if (workers < goal) for (const c of doneCores) if (c.queue.length < 1) w.issue(this.team, { t: 'train', unit: unitFor(f, 'worker').id, building: c.id });

    this.want = null;
    const halls = count('hall'), forge = count('forge'), taps = count('tap');
    const near = (b: { x: number; y: number }) => doneCores.some(c => dist(c.x, c.y, b.x, b.y) < 10);
    const fields = w.nodes.filter(near).length;
    this.dry = fields === 0; this.broke = this.dry && this.ts.cinder < 150;
    const freeWell = w.wells.some(o => !o.building && near(o));
    const sites = mine.filter(b => !b.done).length;
    if (sites >= (time < 150 ? 1 : 2)) return;
    const cap = w.popCap(this.team), tight = cap < 80 && cap - w.pop(this.team) < 8;
    const plan: (BuildingRole | false)[] = [
      !halls && workers >= 7 && 'hall',
      halls > 0 && !taps && freeWell && workers >= 8 && 'tap',
      w.has(this.team, 'hall') && !forge && taps > 0 && time > 60 && 'forge',
      forge > 0 && tight && (halls <= forge ? 'hall' : 'forge'),
      // The second core waits for a quiet moment. Running out of cinder does not.
      time > this.tune.expandAt && (fields < 5 || (cores.length < 2 && this.mode === 'gather')) && 'core',
      forge > 0 && halls < this.tune.halls && halls <= forge + 1 && 'hall',
      freeWell && forge > 0 && 'tap',
      forge > 0 && count('turret') < this.tune.turrets && 'turret',
      forge > 0 && this.ts.cinder > 450 && halls + forge < 6 && 'hall',
    ];
    for (const next of plan) {
      if (!next) continue;
      const d = buildingFor(f, next);
      const at = this.site(next, doneCores[0] ?? cores[0]);
      if (!at) continue;
      const why = w.issue(this.team, { t: 'build', def: d.id, cx: at[0], cy: at[1] });
      if (why?.startsWith('Not enough')) this.want = d.id;
      return;
    }
  }

  private site(role: BuildingRole, core: Building): [number, number] | null {
    const w = this.world, d = buildingFor(this.ts.faction, role);
    if (role === 'tap') {
      let best: [number, number] | null = null, bd = Infinity;
      for (const o of w.wells) for (const c of w.buildings) if (c.team === this.team && c.def.role === 'core' && !o.building) {
        const g = dist(o.x, o.y, c.x, c.y);
        if (g < bd && w.canPlace(this.team, d, o.x - 1, o.y - 1)) { bd = g; best = [o.x - 1, o.y - 1]; }
      }
      return best;
    }
    let ox = core.x, oy = core.y, reach = 9;
    if (role === 'core') {
      const s = this.expansion(core);
      if (!s) return null;
      [ox, oy] = s; reach = 5;
      if (!this.ts.explored[w.cell(ox, oy)]) { this.scout(ox, oy); return null; }
    }
    const mx = w.map.w / 2, my = w.map.h / 2, md = dist(core.x, core.y, mx, my) || 1;
    let best: [number, number] | null = null, bs = Infinity;
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const cx = Math.floor(ox + i - d.size / 2), cy = Math.floor(oy + j - d.size / 2), x = cx + d.size / 2, y = cy + d.size / 2;
      const r = dist(x, y, ox, oy);
      if (role !== 'core' && r < 4.5) continue;
      if (!w.canPlace(this.team, d, cx, cy)) continue;
      // Leave walking room around every site.
      let ok = true;
      for (let q = -1; q <= d.size && ok; q++) for (let p = -1; p <= d.size && ok; p++) if (w.grid.isBlocked(cx + p, cy + q)) ok = false;
      if (!ok || w.nodes.some(n => dist(n.x, n.y, x, y) < (role === 'core' ? 3.4 : 3))) continue;
      const fwd = ((x - core.x) * (mx - core.x) + (y - core.y) * (my - core.y)) / md;
      const sc = role === 'core' ? r : role === 'turret' ? Math.abs(r - 6) - fwd : r * 0.6 - fwd * 0.25 + this.rng.range(0, 1.5);
      if (sc < bs) { bs = sc; best = [cx, cy]; }
    }
    return best;
  }
  /** Building needs explored ground, so walk one unit over there first. */
  private scout(x: number, y: number) {
    const w = this.world, own = w.units.filter(u => u.team === this.team);
    if (own.some(u => u.order.t === 'move' && u.order.run && dist(u.order.fx, u.order.fy, x, y) < 4)) return;
    const u = own.find(v => v.def.role !== 'worker' && !v.target) ?? own.find(v => v.order.t === 'gather' && !v.carry);
    if (u) w.issue(this.team, { t: 'move', ids: [u.id], x, y, run: true });
  }
  /** Center of the closest cinder field that has no core beside it. */
  private expansion(core: Building): [number, number] | null {
    const w = this.world;
    const open = w.nodes.filter(n => !w.buildings.some(b => b.def.role === 'core' && dist(b.x, b.y, n.x, n.y) < 12));
    let seed: { x: number; y: number } | null = null, bd = Math.max(34, w.map.w * 0.45);
    for (const n of open) { const d = dist(core.x, core.y, n.x, n.y); if (d < bd) { bd = d; seed = n; } }
    if (!seed) return null;
    const g = open.filter(n => dist(n.x, n.y, seed.x, seed.y) < 9);
    const x = g.reduce((a, n) => a + n.x, 0) / g.length, y = g.reduce((a, n) => a + n.y, 0) / g.length;
    const well = w.wells.find(o => dist(o.x, o.y, x, y) < 8);
    return well ? [(x * 2 + well.x) / 3, (y * 2 + well.y) / 3] : [x, y];
  }

  private train(mine: Building[]) {
    const w = this.world, ts = this.ts, f = ts.faction;
    // Saving for a building only holds back spending once there is some army on the field.
    const armyPop = w.units.reduce((n, u) => n + (u.team === this.team && u.def.role !== 'worker' ? u.def.pop / u.def.batch : 0), 0);
    const hold = this.want ? buildingsOf(f).find(b => b.id === this.want)! : null;
    const spare = ts.cinder - (hold && armyPop > 8 ? hold.cinder : 0);
    // Ichor for the forge is never spent on raiders. That used to put the forge off by up to half a minute.
    const ichor = ts.ichor - (hold?.ichor ?? 0);
    if (w.tick > 150 * TICK && armyPop > 14) w.issue(this.team, { t: 'train', unit: UPGRADE.id });
    const score: Partial<Record<Role, number>> = {};
    for (const d of unitsOf(f)) if (d.role !== 'worker') score[d.role] = MIX[d.role] * this.bias[d.role];
    let total = 0;
    for (const e of this.spotted.values()) total += e.pop;
    if (total > 4 && this.tune.counters) for (const e of this.spotted.values())
      for (const r of Object.keys(score) as Role[]) {
        if (STRONG_VS[r].includes(e.role)) score[r]! += (e.pop / total) * 3 * this.tune.counters;
        if (STRONG_VS[e.role].includes(r)) score[r]! -= (e.pop / total) * 1.2 * this.tune.counters;
      }
    const have: Partial<Record<Role, number>> = {};
    for (const u of w.units) if (u.team === this.team) have[u.def.role] = (have[u.def.role] ?? 0) + u.def.pop / u.def.batch;
    // On dry ground every bit of cinder counts, and ichor piles up. Siege and flyers use both, and siege is what breaks a base.
    const save = this.dry && ts.cinder < 400 && ts.ichor >= 60 && mine.some(b => b.done && b.def.role === 'forge');
    for (const b of mine) {
      if (save && b.def.role !== 'forge') continue;
      if (!b.done || b.queue.length > (ts.cinder > 400 ? 1 : 0)) continue;
      if (this.tune.skip && this.rng.next() < this.tune.skip * (this.tune.think / 50)) continue;
      const opts = unitsOf(f).filter(d => d.role !== 'worker' && PRODUCER[d.role] === b.def.role);
      opts.sort((p, q) => (have[p.role] ?? 0) / Math.max(0.2, score[p.role]!) - (have[q.role] ?? 0) / Math.max(0.2, score[q.role]!));
      for (const d of opts) {
        if (spare < d.cinder || (d.ichor && ichor < d.ichor)) continue;
        if (!w.issue(this.team, { t: 'train', unit: d.id, building: b.id })) { have[d.role] = (have[d.role] ?? 0) + d.pop; break; }
      }
    }
  }

  private army(mine: Building[], core: Building) {
    const w = this.world;
    const troops = w.units.filter(u => u.team === this.team && u.def.role !== 'worker');
    // Broke and beaten, it regroups instead of sending the next few in one by one.
    if (this.broke && this.mode === 'attack' && troops.length < 3) { this.mode = 'gather'; this.lastPush = w.tick; this.last = Math.min(40, this.last + 9); }
    if (!troops.length) return;
    const value = (us: Unit[]) => us.reduce((n, u) => n + (u.def.pop / u.def.batch) * (0.4 + 0.6 * (u.hp / u.def.hp)), 0);
    const foes = w.units.filter(u => u.team !== this.team && u.def.role !== 'worker' && w.canSee(this.team, u));

    // Defend first: anything hostile near a building pulls the army home.
    const threat = foes.find(e => mine.some(b => dist(b.x, b.y, e.x, e.y) < 10));
    if (threat && (this.mode === 'gather' || value(troops) < 30)) {
      const ids = troops.filter(u => u.order.t !== 'move' || dist(u.order.fx, u.order.fy, threat.x, threat.y) > 5).filter(u => !u.target).map(u => u.id);
      if (ids.length) w.issue(this.team, { t: 'move', ids, x: threat.x, y: threat.y, run: false });
      return;
    }
    const mx = w.map.w / 2, my = w.map.h / 2, md = dist(core.x, core.y, mx, my);
    const home: [number, number] = [core.x + ((mx - core.x) / md) * 8, core.y + ((my - core.y) / md) * 8];
    if (this.mode === 'gather') {
      const ids = troops.filter(u => u.order.t === 'idle' && dist(u.x, u.y, home[0], home[1]) > 5).map(u => u.id);
      if (ids.length) w.issue(this.team, { t: 'move', ids, x: home[0], y: home[1], run: false });
      const rested = w.tick - this.lastPush > this.tune.wait * TICK && w.tick > this.tune.pushAfter * TICK;
      const near = troops.filter(u => dist(u.x, u.y, home[0], home[1]) < 9);
      // Out of cinder, it goes with what it can scrape together, but not one by one.
      const full = w.pop(this.team) > 70 || (this.broke && value(near) >= this.last);
      if ((value(near) >= this.push && rested) || (full && rested)) { this.mode = 'attack'; this.lastPush = w.tick; }
      return;
    }
    const front = troops.reduce((a, u) => [a[0] + u.x / troops.length, a[1] + u.y / troops.length], [0, 0]);
    const local = troops.filter(u => dist(u.x, u.y, front[0], front[1]) < 11);
    const against = foes.filter(e => dist(e.x, e.y, front[0], front[1]) < 13);
    const guns = [...this.ts.seen.values()].filter(b => b.def.role === 'turret' && b.done && dist(b.x, b.y, front[0], front[1]) < 11).length;
    const losing = this.tune.retreat > 0 && !this.broke && w.tick - this.lastPush > 6 * TICK && value(local) < (value(against) + guns * 3) * this.tune.retreat;
    if (losing || (value(troops) < this.push * 0.25 && !this.broke)) {
      this.mode = 'gather'; this.lastPush = w.tick;
      this.push = Math.min(42, this.push + this.tune.growth);
      w.issue(this.team, { t: 'move', ids: troops.map(u => u.id), x: home[0], y: home[1], run: losing });
      return;
    }
    const goal = this.objective(front[0], front[1]);
    // Keep the column together: leaders wait for the pack before the final approach.
    const spread = troops.filter(u => dist(u.x, u.y, front[0], front[1]) < 8).length / troops.length;
    const idle = troops.filter(u => !u.target && (u.order.t === 'idle' || (u.order.t === 'move' && dist(u.order.fx, u.order.fy, goal[0], goal[1]) > 6)));
    if (!idle.length) return;
    if (spread < 0.6 && !against.length && this.tune.retreat > 0) {
      const stray = troops.filter(u => !u.target && u.order.t === 'idle').map(u => u.id);
      if (stray.length && stray.length < troops.length) { w.issue(this.team, { t: 'move', ids: stray, x: front[0], y: front[1], run: false }); return; }
    }
    w.issue(this.team, { t: 'move', ids: idle.map(u => u.id), x: goal[0], y: goal[1], run: false });
  }
  /** Nearest enemy building it knows about, otherwise the enemy start, otherwise unexplored fields. */
  private objective(x: number, y: number): [number, number] {
    const w = this.world;
    let best: [number, number] | null = null, bd = Infinity;
    for (const b of this.ts.seen.values()) {
      const d = dist(x, y, b.x, b.y) - (b.def.role === 'core' ? 4 : 0);
      if (d < bd) { bd = d; best = [b.x, b.y]; }
    }
    if (best) return best;
    const s = w.map.starts[1 - this.team];
    if (!this.ts.explored[w.cell(s[0], s[1])]) return s;
    // Nothing known is left standing, so sweep the map one place at a time.
    if (!this.hunt || this.ts.visible[w.cell(this.hunt[0], this.hunt[1])]) {
      const spots = [...w.map.nodes, ...w.map.wells, ...w.map.starts].filter(p => !this.ts.visible[w.cell(p[0], p[1])]);
      this.hunt = spots.length ? this.rng.pick(spots) : s;
    }
    return this.hunt;
  }
}
