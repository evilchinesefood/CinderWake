// What makes each map its own place: ground, light, air and scenery. Purely visual.
export interface Biome {
  /** How the ground behaves: 0 burning cracks, 1 dry dust, 2 standing water. */
  kind: 0 | 1 | 2;
  /** Ground from dark to light, a third color drifting through it, and bare cliff rock. Linear light. */
  lo: [number, number, number]; hi: [number, number, number]; drift: [number, number, number]; rock: [number, number, number];
  sun: string; sunK: number; sky: string; under: string; skyK: number; warm: string; warmK: number;
  fog: string; grade: [number, number, number]; heat: number;
  /** Loose bits in the air: color, brightness, how much they glow, size, how many, and wind. */
  air: { color: string; k: number; add: number; size: number; rate: number; wind: [number, number, number] };
  mist: [string, number];
  /** Scenery for high ground inside the map, then for the far edges. */
  high: string[]; edge: string[]; stone: 0 | 1 | 2; mini: [string, string];
}
export const BIOMES: Record<string, Biome> = {
  // Black basalt over live fire.
  throat: {
    kind: 0, lo: [0.034, 0.031, 0.033], hi: [0.1, 0.089, 0.088], drift: [0.115, 0.07, 0.052], rock: [0.1, 0.088, 0.09],
    sun: '#ffe3cc', sunK: 3.5, sky: '#a9adc8', under: '#5a3326', skyK: 1.75, warm: '#ff7a3a', warmK: 0.85, fog: '#0a0708', grade: [1.05, 1, 0.96], heat: 1,
    air: { color: '#ff7a2a', k: 2.6, add: 1, size: 1, rate: 13, wind: [0.35, 0.3, 0.03] }, mist: ['#4a3632', 0.1],
    high: ['column', 'vent', 'column'], edge: ['column', 'vent', 'hulk', 'column'], stone: 0, mini: ['#2b2425', '#6b5a58'],
  },
  // A dead sea floor: pale silt and the ribs of something enormous.
  ossuary: {
    kind: 1, lo: [0.1, 0.086, 0.068], hi: [0.235, 0.205, 0.165], drift: [0.2, 0.15, 0.11], rock: [0.25, 0.215, 0.17],
    sun: '#fff0d6', sunK: 3.3, sky: '#b9c4d6', under: '#6e5a44', skyK: 1.35, warm: '#ffc48a', warmK: 0.5, fog: '#0c0a08', grade: [1.03, 1, 0.95], heat: 0,
    air: { color: '#d8c6a4', k: 0.55, add: 0, size: 0.8, rate: 20, wind: [1.5, 0.04, 0.25] }, mist: ['#a08c6c', 0.12],
    high: ['ribs', 'tusk', 'ribs'], edge: ['ribs', 'tusk', 'hulk', 'ribs'], stone: 1, mini: ['#4a4136', '#9a8a70'],
  },
  // A drowned works: rust, black water and cold mist.
  sump: {
    kind: 2, lo: [0.03, 0.034, 0.034], hi: [0.088, 0.085, 0.074], drift: [0.13, 0.062, 0.03], rock: [0.088, 0.086, 0.082],
    sun: '#d3ecf0', sunK: 3.1, sky: '#9cc0c6', under: '#37382c', skyK: 1.8, warm: '#ff9a52', warmK: 0.6, fog: '#060a0b', grade: [0.96, 1.02, 1.02], heat: 0,
    air: { color: '#a9c9cc', k: 0.7, add: 0.3, size: 0.6, rate: 16, wind: [0.2, -0.5, 0.05] }, mist: ['#6d8a8c', 0.15],
    high: ['tank', 'pipes', 'pylon'], edge: ['tank', 'pylon', 'pipes', 'hulk'], stone: 2, mini: ['#20282a', '#5e6a68'],
  },
};
export const biomeOf = (id: string): Biome => BIOMES[id] ?? BIOMES.throat;
