// Surface colors for every faction. `kind` picks a wear pattern in surface.ts.
import type { FactionId } from '../sim/data.ts';

/** Deeper versions for painted armor, which sunlight would otherwise wash out. */
export const PAINT = ['#0f8fe0', '#d80f22'];
export const FRIEND = '#5ce1ff', FOE = '#ff4d5e', ORE = '#ff7a3d', ICHOR = '#5b8cff', GOLD = '#ffd27a';
/** What unexplored ground fades to. The page background matches it. */
export const FOG = '#07090c';
/** A chasm on the small map. */
export const GAP = '#050509';
export const WEAR = { plain: 0, plate: 1, trim: 2, grown: 3, veil: 4, /** Takes the owner's color: paint on armor, then lamps. */ team: 5, beacon: 6 } as const;
export interface Surface { color: string; metal: number; rough: number; wear: number; kind: number; glow?: [string, number]; flat?: boolean }
const s = (color: string, metal: number, rough: number, wear: number, kind = 0, glow?: [string, number], flat = false): Surface => ({ color, metal, rough, wear, kind, glow, flat });
const lamp = (color: string, k: number) => s('#000000', 0, 1, 0, 0, [color, k]), beacon = (color: string, k: number) => s('#000000', 0, 1, 0, WEAR.beacon, [color, k]);

const COMMON: Record<string, Surface> = {
  steel: s('#7f8691', 0.6, 0.4, 0.4), dark: s('#34373e', 0.35, 0.62, 0.35), black: s('#050509', 0.1, 0.9, 0), rock: s('#5a5458', 0, 0.85, 0.45), bone: s('#c9baa0', 0, 0.78, 0.4), rust: s('#8a5236', 0.25, 0.74, 0.7, WEAR.trim),
  stalk: s('#a79f94', 0, 0.8, 0.4), cap: s('#b9a7a4', 0, 0.5, 0.4, 0, ['#2a5a48', 0.25]), gill: lamp('#4dffb0', 1.7), ice: s('#a9c2dc', 0.05, 0.16, 0.3, 0, ['#3a6a9a', 0.18], true), slag: s('#1a1718', 0.1, 0.9, 0.5),
  cinder: s('#d9652b', 0.1, 0.3, 0.3, 0, ['#ff5210', 0.2], true), crest: beacon('#ffffff', 1.15), ichor: lamp('#2f62ff', 1.7), ichorline: lamp('#9dbcff', 2.4), glow: lamp('#ffb765', 4), molten: lamp('#ff5a1c', 3.4),
};
const FACTION: Record<FactionId, Record<string, Surface>> = {
  compact: { hull: s('#a89870', 0.3, 0.46, 0.34, WEAR.plate), trim: s('#747a84', 0.4, 0.5, 0.45, WEAR.trim), core: lamp('#ffb765', 4), paint: s('#c98a3a', 0.15, 0.5, 0.2, WEAR.team) },
  bloom: {
    shell: s('#4e7046', 0, 0.42, 0.42, WEAR.grown), skin: s('#93a468', 0, 0.46, 0.4, WEAR.grown, ['#4c7a1e', 0.2]), spot: beacon('#a9dc50', 0.85), paint: s('#b4c25a', 0, 0.4, 0.3, WEAR.team),
    veil: s('#9fc7a0', 0, 0.2, 0.2, WEAR.veil, ['#2d6b3a', 0.5]), core: s('#c98a24', 0, 0.22, 0.35, 0, ['#ffa81f', 0.45]),
  },
  choir: { stone: s('#57507c', 0.25, 0.44, 0.35, 0, undefined, true), metal: s('#a29bc2', 0.7, 0.36, 0.25, 0, ['#5a48d8', 0.16]), hum: beacon('#8b72ff', 2.1), core: lamp('#ffffff', 2.2), paint: s('#8f84d0', 0.4, 0.34, 0.2, WEAR.team) },
};
/** Second colors for the enemy when both sides play the same faction. */
const ALT: Record<FactionId, Record<string, Surface>> = {
  compact: { hull: s('#8d3f38', 0.35, 0.5, 0.5, WEAR.plate), core: lamp('#ff7d5c', 4), glow: lamp('#ff7d5c', 4) },
  bloom: { shell: s('#2f6a72', 0, 0.42, 0.42, WEAR.grown), skin: s('#5a9a92', 0, 0.42, 0.5, WEAR.grown, ['#1e7a6a', 0.25]), spot: beacon('#5ae8c8', 0.85), core: s('#c47a30', 0, 0.22, 0.35, 0, ['#ff9a1f', 0.45]) },
  choir: { stone: s('#74405f', 0.25, 0.44, 0.35, 0, undefined, true), metal: s('#c49ab4', 0.7, 0.36, 0.25, 0, ['#c03a90', 0.16]), hum: beacon('#ff6fce', 2.1) },
};
export const surfaceOf = (name: string, f: FactionId, alt: boolean): Surface => (alt ? ALT[f][name] : undefined) ?? FACTION[f][name] ?? COMMON[name] ?? COMMON.steel;
/** Colors for shots and explosions: hot core first, then the body of the flash. */
export const FIRE: Record<FactionId, [string, string]> = { compact: ['#ffd9a0', '#ff6a26'], bloom: ['#d4ff7a', '#86c93a'], choir: ['#e6deff', '#8f78ff'] };
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
