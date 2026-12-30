import { describe, expect, it } from 'vitest';
import { biomeOf, nightfall } from '../src/render/biome.ts';
import { Camera } from '../src/render/camera.ts';
import { dress } from '../src/render/dress.ts';
import type { Site } from '../src/render/dress.ts';
import { AI } from '../src/sim/ai.ts';
import { FACTION_IDS } from '../src/sim/data.ts';
import { MAPS } from '../src/sim/map.ts';
import { World } from '../src/sim/world.ts';

const SCREENS = [[852, 393], [667, 331], [393, 760], [1600, 900]];
const cam = ([w, h]: number[], zoom: number) => { const c = new Camera(); c.mapW = 72; c.mapH = 46; c.top = 60; c.bottom = 80; c.resize(w, h); c.zoom = zoom; c.look(20, 25); return c; };

describe('camera', () => {
  it('looks steeply down from afar and lowers as it closes in', () => {
    for (const s of SCREENS) {
      const tilts = [20, 28, 35, 50, 65, 84, 999].map(z => cam(s, z).tilt); for (let i = 1; i < tilts.length; i++) expect(tilts[i]).toBeLessThanOrEqual(tilts[i - 1] + 1e-9);
      expect((tilts[0] * 180) / Math.PI).toBeCloseTo(54); expect((tilts[6] * 180) / Math.PI).toBeLessThan(39);
    }
  });
  it('finds the same spot from the screen as it draws there, at every distance', () => {
    for (const s of SCREENS) for (const z of [20, 35, 60, 999]) for (const h of [0, 1.5]) { const c = cam(s, z), [x, y] = c.toScreen(22, 26.5, h), [wx, wy] = c.toWorld(x, y, h); expect(wx).toBeCloseTo(22, 5); expect(wy).toBeCloseTo(26.5, 5); }
  });
  it('puts whatever it looks at in the middle of the clear part of the screen, map edges included', () => {
    for (const s of SCREENS) for (const z of [20, 35, 60, 999]) for (const [x, y] of [[20, 25], [0, 0], [72, 46], [13.5, 23.5]]) { const c = cam(s, z); c.look(x, y); const [sx, sy] = c.toScreen(x, y); expect(sx).toBeCloseTo(s[0] / 2, 3); expect(sy).toBeCloseTo((60 + s[1] - 80) / 2, 3); }
  });
  it('includes the ground under Safari controls without changing the playable viewport', () => {
    for (const size of SCREENS) {
      const c = cam(size, 35), h = c.vh + 112, normal = c.bounds(0), extended = c.bounds(0, h);
      expect(extended.slice(0, 3)).toEqual(normal.slice(0, 3));
      expect(extended[3]).toBeGreaterThan(normal[3]);
      expect(extended[3]).toBeCloseTo(c.toWorld(0, h)[1]);
      expect(c.vh).toBe(size[1]);
    }
  });
  it('centers right even when asked to go closer than it can', () => { const c = cam(SCREENS[0], 30); c.zoom = 999; c.look(20, 25); expect(c.toScreen(20, 25)[1]).toBeCloseTo((60 + 393 - 80) / 2, 3); });
  it('never shows past the horizon or past the end of the ground', () => {
    for (const s of SCREENS) for (const z of [35, 60, 999]) { const c = cam(s, z); c.look(0, 0); const [x0, y0] = c.toWorld(0, 0), [, y1] = c.toWorld(0, s[1]); expect(y0).toBeLessThan(y1); if (z > 35) { expect(y0).toBeGreaterThan(-17); expect(x0).toBeGreaterThan(-17); } }
  });
});

describe('nightfall', () => {
  it('starts at dusk, only ever gets darker, and is full night after seven minutes', () => {
    expect(nightfall(0)).toBe(0); expect(nightfall(420)).toBe(1); expect(nightfall(3000)).toBe(1); for (let t = 0; t < 420; t += 10) expect(nightfall(t + 10)).toBeGreaterThanOrEqual(nightfall(t));
    expect(biomeOf('throat').sunK).toBeGreaterThan(0);
  });
});

describe('what gathers around a base', () => {
  const grown = FACTION_IDS.flatMap(f => MAPS.slice(0, 3).map(m => { const w = new World(m, [f, 'compact'], 7), a = new AI(w, 0, 'hard', 7); for (let i = 0; i < 20 * 250; i++) { a.step(); w.step(); w.events.length = 0; } return { f, w }; }));
  const sites = (w: World): Site[] => w.buildings.filter(b => b.team === 0 && b.done).map(b => ({ id: b.id, x: b.x, y: b.y, size: b.def.size, role: b.def.role }));
  const free = (w: World) => (x: number, y: number) => !w.grid.blocked[Math.floor(y) * w.map.w + Math.floor(x)];
  it('keeps everything tall on ground nobody can walk on, and pipes off other buildings', () => {
    for (const { f, w } of grown) {
      const all = dress(f, sites(w), 9, free(w)); expect(all.length).toBeGreaterThan(8); expect(all.some(p => p.pipe)).toBe(true); expect(all.some(p => p.lamp)).toBe(true);
      for (const p of all) if (!p.pipe && !/\de\d/.test(p.key)) expect(free(w)(p.x, p.y), `${f} ${p.name}`).toBe(false); else if (!p.h) expect(free(w)(p.x, p.y), `${f} ${p.name}`).toBe(true);
      expect(new Set(all.map(p => p.key)).size).toBe(all.length);
    }
  });
  it('grows with the base and never changes on its own', () => {
    for (const { f, w } of grown) { const n = [1, 2, 3, 5, 7, 9].map(s => dress(f, sites(w), s, free(w)).length); expect(n[0]).toBe(0); for (let i = 1; i < n.length; i++) expect(n[i]).toBeGreaterThanOrEqual(n[i - 1]); expect(n[5]).toBeGreaterThan(n[1]); expect(dress(f, sites(w), 6, free(w))).toEqual(dress(f, sites(w), 6, free(w))); }
  });
});
