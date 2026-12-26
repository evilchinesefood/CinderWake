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
  /** Rough weather: 1 eruption, 2 dust storm, 3 rain. Then a veil of blowing dust over the picture: color and strength. */
  storm?: 1 | 2 | 3; veil?: [string, number];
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
/** The other version of each map. It changes how the place looks and sounds, never how it plays. */
export const WILD: Record<string, { name: string } & Partial<Biome>> = {
  throat: {
    name: 'Eruption', storm: 1, sun: '#ffd0aa', sunK: 3, sky: '#9c94ac', under: '#7a3a22', skyK: 1.6, warm: '#ff6a2a', warmK: 1.35, fog: '#110706', grade: [1.05, 0.99, 0.94],
    air: { color: '#ff8a34', k: 2.8, add: 1, size: 1.25, rate: 30, wind: [0.6, -0.6, 0.12] }, mist: ['#5c2e24', 0.15], mini: ['#38211d', '#7c584e'], veil: ['#5a2a1c', 0.06],
  },
  ossuary: {
    name: 'Dust storm', storm: 2, sun: '#ffd09a', sunK: 2.9, sky: '#cdb28a', under: '#8a6a44', skyK: 1.6, warm: '#ffb06a', warmK: 0.7, fog: '#171009', grade: [1.08, 0.99, 0.87],
    air: { color: '#e6c896', k: 0.6, add: 0, size: 0.9, rate: 44, wind: [6.5, 0.05, 1.5] }, mist: ['#b8935c', 0.2], mini: ['#54432e', '#a88c60'], veil: ['#c79a5e', 0.27],
  },
  sump: {
    name: 'Night downpour', storm: 3, sun: '#a4c6ff', sunK: 2.6, sky: '#6d90b4', under: '#1e2832', skyK: 1.55, warm: '#ffa45e', warmK: 0.9, fog: '#04070c', grade: [0.92, 1, 1.12],
    air: { color: '#a9c9dc', k: 0.5, add: 0.3, size: 0.5, rate: 6, wind: [0.5, -0.6, 0.1] }, mist: ['#4e6a80', 0.15], mini: ['#151d25', '#4a5963'],
  },
};
export const biomeOf = (id: string, storm = false): Biome => { const b = BIOMES[id] ?? BIOMES.throat, w = WILD[id]; return storm && w ? { ...b, ...w } : b; };
