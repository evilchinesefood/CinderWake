// What gathers around a base as it grows: lamps and crates in the corners of buildings, and pipes from one to the next.
// Purely visual. Anything tall stands on ground its building already blocks, so nobody ever walks through it.
import type { BuildingRole, FactionId } from '../sim/data.ts';

/** A finished building, as far as the viewer knows. */
export interface Site { id: number; x: number; y: number; size: number; role: BuildingRole }
/** One piece. `h` lifts it off the ground, `lamp` means it gives light, and a `pipe` lies flat enough to walk over or hangs high enough to walk under. */
export interface Piece { key: string; name: string; seed: number; x: number; y: number; h: number; a: number; k: number; lamp: boolean; pipe: boolean }
const SET: Record<FactionId, { store: string; lamp: string; pipe: string; bend: string | null; air: number }> = {
  compact: { store: 'crate', lamp: 'post', pipe: 'duct', bend: 'elbow', air: 1 },
  bloom: { store: 'pod', lamp: 'bulb', pipe: 'root', bend: 'pod', air: 0 },
  choir: { store: 'urn', lamp: 'lantern', pipe: 'inlay', bend: null, air: 0.8 },
};
const hash = (n: number) => { const v = Math.sin(n * 57.31) * 43758.5; return v - Math.floor(v); };
/** Corners of a building in turn: front left, back right, front right, back left. The viewer looks from the front. */
const CORNERS: [number, number][] = [[-1, 1], [1, -1], [1, 1], [-1, -1]];
/** Pipes from an ichor tap run further than the rest. */
const NEAR = 6.5, FAR = 10;

/** `size` is how many finished buildings the base has had at its largest, and `free` says whether a pipe may lie on a spot. */
export function dress(f: FactionId, sites: Site[], size: number, free: (x: number, y: number) => boolean): Piece[] {
  const out: Piece[] = [], s = SET[f], list = [...sites].sort((a, b) => a.id - b.id), add = (key: string, name: string, x: number, y: number, a: number, k = 1, h = 0, lamp = false, seed = 0) => out.push({ key, name, seed, x, y, h, a, k, lamp, pipe: name === s.pipe });
  for (const b of list) {
    const hs = b.size / 2, small = b.size < 3, r = hs - (small ? 0.2 : 0.22), first = hash(b.id) < 0.5 ? 0 : 2, late = b.id % 2;
    if (b.role === 'tap') continue;
    const at = (i: number): [number, number] => [b.x + CORNERS[i][0] * r, b.y + CORNERS[i][1] * r];
    // One more corner fills with every step the base takes. A turret only ever gets its lamp.
    if (size >= (small ? 5 : 2)) add(`${b.id}a`, s.lamp, ...at(first), first ? Math.PI : 0, small ? 0.85 : 1, 0, true);
    if (small) continue;
    if (size >= 3 + late) add(`${b.id}b`, s.store, ...at(1), hash(b.id + 0.2) * 0.5 - 0.25, 1, 0, false, Math.floor(hash(b.id + 0.4) * 3));
    if (size >= 5 + late) add(`${b.id}c`, s.store, ...at(3), Math.PI + hash(b.id + 0.6) * 0.5, 0.92, 0, false, Math.floor(hash(b.id + 0.8) * 3));
    if (size >= 7 + late) add(`${b.id}d`, s.lamp, ...at(2 - first), first ? 0 : Math.PI, 0.9, 0, true);
  }
  if (size < 3) return out;
  const inside = (x: number, y: number, b: Site) => Math.abs(x - b.x) < b.size / 2 + 0.05 && Math.abs(y - b.y) < b.size / 2 + 0.05;
  list.forEach((b, i) => {
    if (!i) return; const tap = b.role === 'tap', reach = (o: Site) => Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y));
    const to = list.slice(0, i).filter(o => o.role !== 'tap' && reach(o) <= (tap ? FAR : NEAR)).sort((o, q) => Math.hypot(o.x - b.x, o.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y) || o.id - q.id)[0]; if (!to) return;
    const dx = to.x - b.x, dy = to.y - b.y, half = (b.size + to.size) / 2, gx = Math.abs(dx) - half, gy = Math.abs(dy) - half;
    // Side by side and close together: straight across, high enough to walk under.
    const flat = gx > gy, gap = flat ? gx : gy, over = half - Math.abs(flat ? dy : dx);
    if (!tap && over > 0.9 && gap <= 3.2) {
      if (gap < 0.4) return; const n = Math.max(1, Math.round(gap + 0.3)), step = (gap + 0.5) / n, sx = Math.sign(dx), sy = Math.sign(dy), lo = flat ? Math.max(b.y - b.size / 2, to.y - to.size / 2) : Math.max(b.x - b.size / 2, to.x - to.size / 2), line = lo + over * 0.5;
      for (let q = 0; q < n; q++) { const t = b.size / 2 - 0.25 + step * (q + 0.5), x = flat ? b.x + sx * t : line, y = flat ? line : b.y + sy * t; if (s.air || free(x, y)) add(`${b.id}o${to.id}.${q}`, s.pipe, x, y, flat ? 0 : Math.PI / 2, step > 1.12 ? 1.15 : 1, s.air); }
      return;
    }
    // Otherwise along the ground, around one corner, whichever way is clear.
    for (const across of hash(b.id + 0.1) < 0.5 ? [true, false] : [false, true]) {
      const mx = across ? to.x : b.x, my = across ? b.y : to.y, legs: [number, number, number, number][] = [[b.x, b.y, mx, my], [mx, my, to.x, to.y]], bits: [number, number, number][] = []; let ok = true;
      for (const [x0, y0, x1, y1] of legs) { const l = Math.abs(x1 - x0) + Math.abs(y1 - y0), n = Math.round(l); for (let q = 0; q < n && ok; q++) { const t = (q + 0.5) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; if (inside(x, y, b) || inside(x, y, to)) continue; if (!free(x, y)) ok = false; else bits.push([x, y, x0 === x1 ? Math.PI / 2 : 0]); } }
      if (!ok || !bits.length) continue;
      bits.forEach(([x, y, a], q) => add(`${b.id}g${to.id}${across ? 'x' : 'y'}${q}`, s.pipe, x, y, a, 1.04));
      if (s.bend && Math.abs(dx) > 0.6 && Math.abs(dy) > 0.6 && !inside(mx, my, b) && !inside(mx, my, to)) add(`${b.id}e${to.id}${across ? 'x' : 'y'}`, s.bend, mx, my, 0, f === 'bloom' ? 0.55 : 1);
      return;
    }
  });
  return out;
}
