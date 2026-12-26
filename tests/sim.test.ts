import { describe, expect, it } from 'vitest';
import { AI } from '../src/sim/ai.ts';
import { ECON, FACTION_IDS, STRONG_VS, TICK, TRAITS, UPGRADE, buildingFor, unitFor, unitsOf } from '../src/sim/data.ts';
import type { FactionId } from '../src/sim/data.ts';
import { MAPS, PAD, buildMap } from '../src/sim/map.ts';
import { PathGrid } from '../src/sim/path.ts';
import { World, dist } from '../src/sim/world.ts';
import type { Unit } from '../src/sim/world.ts';

const world = (a: FactionId = 'compact', b: FactionId = 'compact', seed = 1) => new World(MAPS[0], [a, b], seed);
const run = (w: World, sec: number) => { for (let i = 0; i < sec * TICK; i++) w.step(); };
const own = (w: World, team = 0) => w.units.filter(u => u.team === team);
const core = (w: World, team = 0) => w.buildings.find(b => b.team === team && b.def.role === 'core')!;
/** Drops a finished unit straight onto the field. */
function add(w: World, team: 0 | 1, id: string, x: number, y: number): Unit {
  const f = w.teams[team].faction, d = unitsOf(f).find(v => v.id === id)!;
  const u: Unit = { kind: 'unit', id: 90000 + w.units.length, team, def: d, x, y, px: x, py: y, dx: 1, dy: 0, hp: d.hp, order: { t: 'hold' }, target: 0, cd: 0, lastHit: -999, still: 0, reso: 0, carry: 0, ax: x, ay: y, stuck: 0, pushed: false, idle: 0, dead: false };
  w.units.push(u); w.byId.set(u.id, u);
  return u;
}

describe('data', () => {
  it('gives every faction the same six roles, each fighter strong and weak to something', () => {
    for (const f of FACTION_IDS) expect(unitsOf(f).map(u => u.role).sort()).toEqual(['flyer', 'front', 'raider', 'ranged', 'siege', 'worker']);
    for (const r of ['front', 'ranged', 'raider', 'siege', 'flyer'] as const) {
      expect(STRONG_VS[r].length).toBeGreaterThan(0);
      expect(Object.values(STRONG_VS).some(v => v.includes(r))).toBe(true);
    }
  });
});

describe.each(MAPS)('map $id', def => {
  const m = buildMap(def);
  it('is the same for both players', () => {
    const n = m.w * m.h;
    for (let i = 0; i < n; i++) expect(m.wall[i]).toBe(m.wall[n - 1 - i]);
    expect(m.starts).toHaveLength(2);
    const [a, b] = new World(def, ['compact', 'compact'], 1).buildings; expect([a.x + b.x, a.y + b.y]).toEqual([m.w, m.h]);
    expect(m.nodes.length % 2).toBe(0);
  });
  it('keeps every base, field and well reachable and off the walls', () => {
    const w = new World(def, ['compact', 'compact'], 1), f = new PathGrid(m.w, m.h, w.grid.blocked).field(Math.floor(m.starts[0][0]) - 1, Math.floor(m.starts[0][1]) - 1, 3);
    const open = (x: number, y: number) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const cx = Math.floor(x) + i, cy = Math.floor(y) + j; if (cx >= 0 && cy >= 0 && cx < m.w && cy < m.h && f[cy * m.w + cx] < 0x3fffffff) return true; } return false; };
    for (const [x, y] of [...m.starts, ...m.nodes, ...m.wells]) expect(open(x, y)).toBe(true);
    for (const [x, y] of m.nodes) expect(m.wall[y * m.w + x]).toBe(0);
    for (const [x, y] of m.wells) for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) expect(m.wall[(y + j) * m.w + x + i]).toBe(0);
  });
});

describe('chasms and bridges', () => {
  const def = MAPS.find(m => m.id === 'span')!, over = (x: number, y: number) => ({ x: def.w / 2 + x, y: def.h / 2 + y });
  it('lets ground units over the bridge but not over the drop, and flyers over both', () => {
    const w = new World(def, ['compact', 'compact'], 1), a = over(-6, 0), b = over(6, 0), low = over(-6, 9), far = over(6, 9);
    const walk = add(w, 0, 'breaker', a.x, a.y), fly = add(w, 0, 'gallows', low.x, low.y), stop = add(w, 0, 'breaker', low.x, low.y); // This one has to go round by the bridge.
    w.issue(0, { t: 'move', ids: [walk.id], x: b.x, y: b.y, run: true }); w.issue(0, { t: 'move', ids: [fly.id, stop.id], x: far.x, y: far.y, run: true });
    let fell = false, bridged = false; for (let i = 0; i < 6 * TICK; i++) { w.step(); for (const u of [walk, stop]) fell ||= !!w.map.gap[w.cell(u.x, u.y)]; bridged ||= !!w.map.deck[w.cell(stop.x, stop.y)]; }
    expect(fell).toBe(false); expect(dist(walk.x, walk.y, b.x, b.y)).toBeLessThan(1.5); expect(dist(fly.x, fly.y, far.x, far.y)).toBeLessThan(2); expect(bridged).toBe(true);
  });
  it('refuses buildings on the bridge, so it cannot be walled off', () => {
    const w = new World(def, ['compact', 'compact'], 1), d = buildingFor('compact', 'turret'), at = over(0, 0), side = over(-9, 0); w.teams[0].explored.fill(1);
    expect(w.canPlace(0, d, Math.floor(at.x), Math.floor(at.y))).toBe(false); expect(w.canPlace(0, d, Math.floor(side.x), Math.floor(side.y))).toBe(true);
  });
});

describe('economy', () => {
  it('has workers gather without orders', () => { const w = world(); run(w, 30); expect(w.teams[0].cinder).toBeGreaterThan(ECON.startCinder + 60); });
  it('charges for units, trains them and enforces the cap', () => {
    const w = world(), before = w.teams[0].cinder;
    expect(w.issue(0, { t: 'train', unit: 'hauler' })).toBeNull();
    expect(w.teams[0].cinder).toBe(before - 50);
    run(w, 10); expect(own(w)).toHaveLength(ECON.startWorkers + 1);
    w.teams[0].cinder = 9999; let n = 0; while (!w.issue(0, { t: 'train', unit: 'hauler' })) n++;
    expect(n).toBe(5);
  });
  it('refuses what cannot be paid for or is not unlocked', () => {
    const w = world(); w.teams[0].cinder = 10;
    expect(w.issue(0, { t: 'train', unit: 'hauler' })).toBe('Not enough cinder');
    expect(w.issue(0, { t: 'train', unit: 'breaker' })).toMatch(/Needs/);
    expect(w.issue(0, { t: 'train', unit: 'husk' })).toBe('Unavailable');
    expect(w.teams[0].cinder).toBe(10);
  });
  it('builds, unlocks and refunds', () => {
    const w = world(), d = buildingFor('compact', 'hall'), c = core(w); w.teams[0].cinder = 500;
    expect(w.issue(0, { t: 'build', def: d.id, cx: c.cx + 5, cy: c.cy - 5 })).toBeNull();
    run(w, 30); expect(w.has(0, 'hall')).toBe(true);
    const cash = w.teams[0].cinder;
    expect(w.issue(0, { t: 'train', unit: 'breaker' })).toBeNull();
    const hall = w.buildings.find(b => b.def === d)!;
    expect(w.issue(0, { t: 'cancel', building: hall.id })).toBeNull();
    expect(w.teams[0].cinder).toBe(cash);
  });
  it('keeps a gather point set while the building was still going up', () => {
    const w = world(), c = core(w), d = buildingFor('compact', 'hall'); w.teams[0].cinder = 5000;
    let b: ReturnType<typeof core> | undefined;
    for (let r = 4; r < 9 && !b; r++) for (let a = 0; a < 6.28 && !b; a += 0.4) if (w.issue(0, { t: 'build', def: d.id, cx: Math.round(c.cx + Math.cos(a) * r), cy: Math.round(c.cy + Math.sin(a) * r) }) === null) b = w.buildings.find(v => v.def === d);
    expect(b?.done).toBe(false); const at: [number, number] = [c.x + 5, c.y - 5];
    expect(w.issue(0, { t: 'rally', building: b!.id, x: at[0], y: at[1] })).toBeNull();
    for (let i = 0; i < 90 * TICK && !b!.done; i++) w.step();
    expect(b!.done).toBe(true); expect(b!.rally).toEqual(at);
    w.issue(0, { t: 'train', building: b!.id, unit: unitFor('compact', 'front').id }); run(w, 40);
    const u = own(w).find(v => v.def.role === 'front')!; expect(dist(u.x, u.y, at[0], at[1])).toBeLessThan(2);
  });
  it('spreads training across buildings, nearest the rally point first', () => {
    const w = world(), d = buildingFor('compact', 'hall'), c = core(w); w.teams[0].cinder = 5000;
    for (const [x, y] of [[5, -5], [5, 2]]) expect(w.issue(0, { t: 'build', def: d.id, cx: c.cx + x, cy: c.cy + y })).toBeNull();
    run(w, 45); const [a, b] = w.buildings.filter(v => v.def === d && v.done); expect(b).toBeDefined();
    const train = () => expect(w.issue(0, { t: 'train', unit: 'breaker' })).toBeNull();
    w.teams[0].cinder = 5000; w.issue(0, { t: 'rally', building: b.id, x: b.x + 2, y: b.y + 2 });
    train(); expect([a.queue.length, b.queue.length]).toEqual([0, 1]);
    train(); expect([a.queue.length, b.queue.length]).toEqual([1, 1]);
    train(); train(); expect([a.queue.length, b.queue.length]).toEqual([2, 2]);
    // Moving the rally point next to the other building flips which one goes first.
    for (const v of [a, a, b, b]) w.issue(0, { t: 'cancel', building: v.id });
    w.issue(0, { t: 'rally', building: b.id, x: a.x + 1, y: a.y + 2 }); train(); expect([a.queue.length, b.queue.length]).toEqual([1, 0]);
  });
  it('keeps training a unit on repeat until told to stop', () => {
    const w = world(), c = core(w), n = () => own(w).length; w.teams[0].cinder = 5000;
    expect(w.issue(0, { t: 'repeat', unit: 'breaker', on: true })).toMatch(/Needs/);
    expect(w.issue(0, { t: 'repeat', unit: 'husk', on: true })).toBe('Unavailable');
    expect(w.issue(0, { t: 'repeat', unit: 'hauler', on: true })).toBeNull(); w.step(); expect(c.queue.length).toBe(1);
    run(w, 40); expect(n()).toBeGreaterThanOrEqual(ECON.startWorkers + 4); expect(c.queue.length).toBe(1);
    // It stops by itself once every cinder patch near a core has two workers, well before the army cap.
    run(w, 200); const patches = w.nodes.filter(o => dist(o.x, o.y, c.x, c.y) <= 11).length; expect(n()).toBe(patches * 2); expect(n()).toBeLessThan(w.popCap(0));
    const u = own(w)[0]; w.units.splice(w.units.indexOf(u), 1); w.byId.delete(u.id); w.step(); expect(c.queue.length).toBe(1);
    expect(w.issue(0, { t: 'repeat', unit: 'hauler', on: false })).toBeNull(); c.queue.length = 0; run(w, 5); expect(c.queue.length).toBe(0);
  });
  it('shares repeat orders between buildings and takes turns between units', () => {
    const w = world(), d = buildingFor('compact', 'hall'), c = core(w); w.teams[0].cinder = 9000;
    for (const [x, y] of [[5, -5], [5, 2]]) expect(w.issue(0, { t: 'build', def: d.id, cx: c.cx + x, cy: c.cy + y })).toBeNull();
    run(w, 45); const halls = w.buildings.filter(v => v.def === d && v.done); expect(halls.length).toBe(2);
    for (const unit of ['breaker', 'riveter']) w.issue(0, { t: 'repeat', unit, on: true });
    run(w, 1); expect(halls.map(h => h.queue.map(q => q.id).join()).sort()).toEqual(['breaker', 'riveter']);
    run(w, 60); const made = (id: string) => own(w).filter(u => u.def.id === id).length; expect(Math.abs(made('breaker') - made('riveter'))).toBeLessThanOrEqual(1); expect(made('breaker')).toBeGreaterThan(2);
    // Taking back the order a building is on turns that unit's repeat off.
    const h = halls[0], id = h.queue[0].id; w.issue(0, { t: 'cancel', building: h.id }); expect(w.teams[0].repeat).not.toContain(id);
  });
  it('saves up for a costly unit on repeat, but never waits on ichor', () => {
    const w = world(), t = w.teams[0], c = core(w), put = (r: 'hall' | 'forge', x: number, y: number) => { const d = buildingFor('compact', r); t.cinder = 9000; t.ichor = 9000; expect(w.issue(0, { t: 'build', def: d.id, cx: c.cx + x, cy: c.cy + y })).toBeNull(); run(w, 45); };
    put('hall', 5, -5); put('forge', 5, 2); for (const u of own(w)) u.order = { t: 'hold' }; t.cinder = 100; t.ichor = 100;
    w.issue(0, { t: 'repeat', unit: 'pilehammer', on: true }); w.issue(0, { t: 'repeat', unit: 'breaker', on: true });
    run(w, 1); expect(t.cinder).toBe(100); t.cinder = 140; w.step(); expect(t.cinder).toBe(0);
    t.cinder = 85; w.step(); expect(t.cinder).toBe(0);
    t.ichor = 0; for (const b of w.buildings) b.queue.length = 0; t.repeat = ['pilehammer', 'breaker']; t.cinder = 85; w.step(); expect(t.cinder).toBe(0);
  });
  it('only allows a tap on a well', () => {
    const w = world(), d = buildingFor('compact', 'tap'), o = w.wells[0]; w.teams[0].cinder = 500;
    expect(w.issue(0, { t: 'build', def: d.id, cx: o.x + 3, cy: o.y - 6 })).toBe('Place it on an ichor well');
    expect(w.issue(0, { t: 'build', def: d.id, cx: o.x - 1, cy: o.y - 1 })).toBeNull();
    run(w, 30); expect(w.teams[0].ichor).toBeGreaterThan(3);
  });
  it('sends another worker if the builder dies', () => {
    const w = world(), c = core(w); w.teams[0].cinder = 500;
    w.issue(0, { t: 'build', def: 'muster', cx: c.cx + 5, cy: c.cy - 5 });
    const b = w.buildings[w.buildings.length - 1], u = w.byId.get(b.builder)!; u.hp = 0; u.dead = true; w.byId.delete(u.id);
    run(w, 40); expect(b.done).toBe(true);
  });
});

describe('combat', () => {
  it('walks around walls to reach a destination', () => {
    const w = world(), u = add(w, 0, 'skiff', PAD + 22, PAD + 20);
    w.issue(0, { t: 'move', ids: [u.id], x: PAD + 38, y: PAD + 20, run: true }); run(w, 12);
    expect(dist(u.x, u.y, PAD + 38, PAD + 20)).toBeLessThan(0.6);
  });
  it('advances into fights but runs past them', () => {
    for (const go of [false, true]) {
      const w = world(), u = add(w, 0, 'riveter', PAD + 20, PAD + 26), e = add(w, 1, 'hauler', PAD + 25, PAD + 27);
      w.issue(0, { t: 'move', ids: [u.id], x: PAD + 32, y: PAD + 26, run: go }); run(w, 4);
      expect(e.hp < e.def.hp).toBe(!go);
    }
  });
  it('lets only ranged units and flyers hit flyers', () => {
    const w = world(), f = add(w, 1, 'gallows', PAD + 25, PAD + 27), a = add(w, 0, 'breaker', PAD + 24, PAD + 27), b = add(w, 0, 'riveter', PAD + 23, PAD + 27);
    run(w, 1);
    expect(w.issue(0, { t: 'attack', ids: [a.id], target: f.id })).toMatch(/cannot hit flyers/);
    expect(w.issue(0, { t: 'attack', ids: [b.id], target: f.id })).toBeNull();
  });
  it('hides enemies in the fog', () => {
    const w = world(), e = add(w, 1, 'breaker', PAD + 50, PAD + 10), u = add(w, 0, 'breaker', PAD + 12, PAD + 28); run(w, 1);
    expect(w.canSee(0, e)).toBe(false);
    expect(w.issue(0, { t: 'attack', ids: [u.id], target: e.id })).toBe('No target');
  });
  it('ends when the last core falls', () => {
    const w = world(), c = core(w, 1), s = add(w, 0, 'pilehammer', c.x - 6, c.y + 2); c.hp = 20;
    s.order = { t: 'idle' }; run(w, 12);
    expect(w.winner).toBe(0); expect(w.issue(0, { t: 'train', unit: 'hauler' })).toBe('Match is over');
  });
});

describe('faction traits', () => {
  it('Compact digs in when still', () => {
    const hurt = (wait: number) => { const w = world(), a = add(w, 0, 'breaker', PAD + 25, PAD + 27); run(w, wait); add(w, 1, 'riveter', PAD + 28, PAD + 27); run(w, 1); return a.def.hp - a.hp; };
    expect(hurt(3)).toBeCloseTo(hurt(0) * (1 - TRAITS.digInReduce), 3);
  });
  it('Compact haulers repair damaged buildings', () => { const w = world(), c = core(w); c.hp = 1000; run(w, 15); expect(c.hp).toBeGreaterThan(1050); });
  it('Bloom heals on its own mire only', () => {
    const w = world('bloom', 'compact'), c = core(w), a = add(w, 0, 'husk', c.x + 5, c.y - 1), b = add(w, 0, 'husk', PAD + 30, PAD + 26); a.hp = b.hp = 20; run(w, 5);
    expect(a.hp).toBeGreaterThan(25); expect(b.hp).toBe(20);
  });
  it('Choir grows stronger together', () => {
    const w = world('choir', 'compact'), us = [0, 1, 2].map(i => add(w, 0, 'dirge', PAD + 25 + i, PAD + 27)), solo = add(w, 0, 'dirge', PAD + 40, PAD + 27); run(w, 1);
    expect(us.map(u => u.reso)).toEqual([2, 2, 2]); expect(solo.reso).toBe(0);
  });
  it('upgrades twice, then stops', () => {
    const w = world(), c = core(w); Object.assign(w.teams[0], { cinder: 9999, ichor: 9999 });
    w.issue(0, { t: 'build', def: 'muster', cx: c.cx + 5, cy: c.cy - 5 }); run(w, 30);
    w.issue(0, { t: 'build', def: 'heavyworks', cx: c.cx + 9, cy: c.cy - 1 }); run(w, 40);
    for (const l of UPGRADE.levels) { expect(w.issue(0, { t: 'train', unit: UPGRADE.id })).toBeNull(); expect(w.issue(0, { t: 'train', unit: UPGRADE.id })).toBe('In progress'); run(w, l.time + 1); }
    expect(w.teams[0].upgrade).toBe(2); expect(w.trainBlock(0, UPGRADE.id)).toBe('Fully upgraded');
  });
});

describe('computer player', () => {
  it.each(FACTION_IDS)('%s saves its ichor for the forge instead of spending it on raiders', f => {
    for (const seed of [500, 631, 762, 893]) {
      const w = world(f, f, seed), a = [new AI(w, 0, 'hard', seed), new AI(w, 1, 'hard', seed + 1)];
      const built = () => w.buildings.some(b => b.team === 0 && b.def.role === 'forge');
      while (!built() && w.tick < 200 * TICK) { a.forEach(v => v.step()); w.step(); }
      expect(w.tick / TICK).toBeLessThan(125);
    }
  });
});

describe('running dry', () => {
  it('sifts a little cinder from the ash once a core has no field left, and only then', () => {
    const w = world(), t = w.teams[0]; w.units = w.units.filter(u => u.team !== 0);
    let had = t.cinder; run(w, 10); expect(t.cinder).toBe(had); expect(w.dry(0)).toBe(0);
    w.nodes = []; had = t.cinder; run(w, 10); expect(w.dry(0)).toBe(1); expect(t.cinder - had).toBe(10 * ECON.sift);
  });
});

describe('determinism', () => {
  it('replays a match exactly from the same seed', () => {
    const play = (seed: number) => { const w = world('bloom', 'choir', seed), a = [new AI(w, 0, 'hard', seed), new AI(w, 1, 'normal', seed + 1)]; for (let i = 0; i < 200 * TICK; i++) { a.forEach(v => v.step()); w.step(); } return w.checksum(); };
    expect(play(7)).toBe(play(7)); expect(play(7)).not.toBe(play(8));
  });
  it.each([['compact', 'bloom', 0], ['bloom', 'choir', 1], ['choir', 'compact', 2]] as const)('puts a match of %s against %s away every 40 seconds and always carries on exactly', (a, b, m) => {
    const w = new World(MAPS[m], [a, b], 21), ais = [new AI(w, 0, 'hard', 3), new AI(w, 1, 'normal', 4)], all = () => ({ w: w.save(), a: ais.map(v => v.save()) }); let copy: { w: World; a: AI[] } | null = null, shots = 0, stops = 0;
    for (let i = 0; i < 900 * TICK && w.winner === null; i++) {
      if (i % (40 * TICK + 1) === 0) {
        if (copy) expect({ w: copy.w.save(), a: copy.a.map(v => v.save()) }).toEqual(all());
        const d = JSON.parse(JSON.stringify(all())), x = World.load(d.w, MAPS[m]); copy = { w: x, a: [AI.load(x, 0, 'hard', d.a[0]), AI.load(x, 1, 'normal', d.a[1])] }; stops++;
      }
      ais.forEach(v => v.step()); w.step(); copy!.a.forEach(v => v.step()); copy!.w.step(); shots += w.events.length; expect(copy!.w.events).toEqual(w.events); w.events = []; copy!.w.events = [];
    }
    expect(w.winner).not.toBeNull(); expect(copy!.w.winner).toBe(w.winner); expect(copy!.w.checksum()).toBe(w.checksum()); expect(stops).toBeGreaterThan(4); expect(shots).toBeGreaterThan(300);
  });
  it('refuses a saved match that no longer fits the game', () => {
    const d = JSON.parse(JSON.stringify(world().save()));
    expect(() => World.load(d, MAPS[1])).toThrow(); expect(() => World.load({ ...d, wall: '0.1' }, MAPS[0])).toThrow();
    d.units[0].def = 'gone'; expect(() => World.load(d, MAPS[0])).toThrow();
  });
  it('brings a unit saved with more health than it can have now down to its limit', () => {
    const d = JSON.parse(JSON.stringify(world().save())); d.units[0].hp = 999;
    const w = World.load(d, MAPS[0]); expect(w.units[0].hp).toBe(w.units[0].def.hp);
  });
  it('starts each faction with its own worker', () => { for (const f of FACTION_IDS) expect(own(world(f, 'compact')).every(u => u.def === unitFor(f, 'worker'))).toBe(true); });
});
