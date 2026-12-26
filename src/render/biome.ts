// What makes each map its own place: ground, light, air and scenery. Purely visual.
export type Storm = 1 | 2 | 3 | 4;
export interface Biome {
  /** How the ground behaves: 0 glowing cracks, 1 dry dust, 2 standing water, 3 ice under snow, 4 dust over old deck plating. */
  kind: 0 | 1 | 2 | 3 | 4;
  /** What shines out of the cracks. Fire when left out. */ glow?: [number, number, number];
  /** Ground from dark to light, a third color drifting through it, and bare cliff rock. Linear light. */
  lo: [number, number, number]; hi: [number, number, number]; drift: [number, number, number]; rock: [number, number, number];
  /** Light at the bottom of a chasm. */ deep?: [number, number, number]; /** Radius of the stone rings set into the middle of an arena. */ ring?: number;
  sun: string; sunK: number; sky: string; under: string; skyK: number; warm: string; warmK: number;
  fog: string; grade: [number, number, number]; heat: number;
  /** Loose bits in the air: color, brightness, how much they glow, size, how many, and wind. */
  air: { color: string; k: number; add: number; size: number; rate: number; wind: [number, number, number] };
  mist: [string, number];
  /** Scenery for high ground inside the map, then for the far edges. */
  high: string[]; edge: string[]; stone: 0 | 1 | 2; mini: [string, string];
  /** Rough weather: 1 eruption, 2 anything blown sideways, 3 rain, 4 glowing spores. Then a veil over the picture: color and strength. */
  storm?: Storm; veil?: [string, number];
  /** What the wind of a storm carries: its color in the air, then lying on the ground. */ blown?: [string, [number, number, number]];
  /** Behind the menus: the horizon, the upper sky and the dead star. */ heaven: [string, string, string];
}
export const BIOMES: Record<string, Biome> = {
  // Black basalt over live fire.
  throat: {
    kind: 0, lo: [0.034, 0.031, 0.033], hi: [0.1, 0.089, 0.088], drift: [0.115, 0.07, 0.052], rock: [0.1, 0.088, 0.09],
    sun: '#ffe3cc', sunK: 3.5, sky: '#a9adc8', under: '#5a3326', skyK: 1.75, warm: '#ff7a3a', warmK: 0.85, fog: '#0a0708', grade: [1.05, 1, 0.96], heat: 1,
    air: { color: '#ff7a2a', k: 2.6, add: 1, size: 1, rate: 13, wind: [0.35, 0.3, 0.03] }, mist: ['#4a3632', 0.1],
    high: ['column', 'vent', 'column'], edge: ['column', 'vent', 'hulk', 'column'], stone: 0, mini: ['#2b2425', '#6b5a58'], heaven: ['#46190f', '#090507', '#ff7a38'],
  },
  // A dead sea floor: pale silt and the ribs of something enormous.
  ossuary: {
    kind: 1, lo: [0.1, 0.086, 0.068], hi: [0.235, 0.205, 0.165], drift: [0.2, 0.15, 0.11], rock: [0.25, 0.215, 0.17],
    sun: '#fff0d6', sunK: 3.3, sky: '#b9c4d6', under: '#6e5a44', skyK: 1.35, warm: '#ffc48a', warmK: 0.5, fog: '#0c0a08', grade: [1.03, 1, 0.95], heat: 0,
    air: { color: '#d8c6a4', k: 0.55, add: 0, size: 0.8, rate: 20, wind: [1.5, 0.04, 0.25] }, mist: ['#a08c6c', 0.12],
    high: ['ribs', 'tusk', 'ribs'], edge: ['ribs', 'tusk', 'hulk', 'ribs'], stone: 1, mini: ['#4a4136', '#9a8a70'], heaven: ['#6e5b42', '#14151a', '#ffdfae'],
  },
  // A drowned works: rust, black water and cold mist.
  sump: {
    kind: 2, lo: [0.03, 0.034, 0.034], hi: [0.088, 0.085, 0.074], drift: [0.13, 0.062, 0.03], rock: [0.088, 0.086, 0.082],
    sun: '#d3ecf0', sunK: 3.1, sky: '#9cc0c6', under: '#37382c', skyK: 1.8, warm: '#ff9a52', warmK: 0.6, fog: '#060a0b', grade: [0.96, 1.02, 1.02], heat: 0,
    air: { color: '#a9c9cc', k: 0.7, add: 0.3, size: 0.6, rate: 16, wind: [0.2, -0.5, 0.05] }, mist: ['#6d8a8c', 0.15],
    high: ['tank', 'pipes', 'pylon'], edge: ['tank', 'pylon', 'pipes', 'hulk'], stone: 2, mini: ['#20282a', '#5e6a68'], heaven: ['#22383b', '#04080a', '#a8d8d6'],
  },
  // Deep under the crust, where the only light is alive.
  hollow: {
    kind: 0, lo: [0.03, 0.03, 0.036], hi: [0.092, 0.086, 0.098], drift: [0.05, 0.075, 0.062], rock: [0.11, 0.1, 0.112], glow: [0.05, 0.62, 0.34],
    sun: '#dcebe0', sunK: 2.9, sky: '#8fb0ac', under: '#2c3a34', skyK: 1.75, warm: '#8affc8', warmK: 0.55, fog: '#050908', grade: [0.97, 1.03, 1], heat: 0,
    air: { color: '#8affc4', k: 1.5, add: 1, size: 0.8, rate: 12, wind: [0.15, 0.22, 0.05] }, mist: ['#4a7a6a', 0.1],
    high: ['caps', 'spike', 'caps'], edge: ['caps', 'spike', 'hulk', 'caps'], stone: 0, mini: ['#1f2624', '#66756f'], heaven: ['#16382e', '#040807', '#9affd0'],
  },
  // Ash that fell as snow, over a sea frozen mid-swell.
  whitefall: {
    kind: 3, lo: [0.085, 0.092, 0.108], hi: [0.2, 0.213, 0.24], drift: [0.13, 0.15, 0.19], rock: [0.115, 0.12, 0.14],
    sun: '#e6eeff', sunK: 3.1, sky: '#9db2d8', under: '#46505f', skyK: 1.45, warm: '#ffb684', warmK: 0.55, fog: '#070a10', grade: [0.98, 1, 1.05], heat: 0,
    air: { color: '#e4ecfa', k: 0.7, add: 0, size: 0.75, rate: 22, wind: [0.5, -0.55, 0.15] }, mist: ['#9aabc4', 0.1],
    high: ['shards', 'spike', 'shards'], edge: ['shards', 'spike', 'hulk', 'shards'], stone: 0, mini: ['#4a515e', '#a7b2c4'], heaven: ['#4a5a78', '#0a0e18', '#dfeaff'],
  },
  // Where the old fleets were cut apart. Rust-red dust over miles of deck.
  yards: {
    kind: 4, lo: [0.062, 0.041, 0.034], hi: [0.155, 0.102, 0.08], drift: [0.125, 0.07, 0.048], rock: [0.125, 0.09, 0.076],
    sun: '#ffe0bd', sunK: 3.3, sky: '#a9a3b4', under: '#5c3e30', skyK: 1.5, warm: '#ff9e62', warmK: 0.65, fog: '#0b0706', grade: [1.03, 1, 0.97], heat: 0,
    air: { color: '#cda58c', k: 0.5, add: 0, size: 0.75, rate: 15, wind: [1.1, 0.04, 0.2] }, mist: ['#80584a', 0.11],
    high: ['gantry', 'tank', 'keel'], edge: ['keel', 'gantry', 'hulk', 'tank'], stone: 2, mini: ['#36261f', '#8d6a58'], heaven: ['#5c3222', '#0f0a0c', '#ffc08a'],
  },
  // The crust split here and never closed. Violet slate on both sides of a very long drop.
  span: {
    kind: 1, lo: [0.04, 0.038, 0.056], hi: [0.118, 0.112, 0.15], drift: [0.078, 0.066, 0.118], rock: [0.105, 0.096, 0.138], deep: [0.24, 0.13, 0.85],
    sun: '#efe6ff', sunK: 3.2, sky: '#a3a4d6', under: '#3f3560', skyK: 1.7, warm: '#c9a0ff', warmK: 0.55, fog: '#08070d', grade: [1, 0.99, 1.04], heat: 0,
    air: { color: '#b9b0e6', k: 0.7, add: 0.4, size: 0.65, rate: 15, wind: [0.8, 0.22, 0.12] }, mist: ['#6f659c', 0.12],
    high: ['spike', 'pylon', 'spike'], edge: ['spike', 'pylon', 'hulk', 'spike'], stone: 0, mini: ['#2c2a3a', '#7c769c'], heaven: ['#3d3460', '#0a0812', '#d8c4ff'],
  },
  // A fighting ground older than the war: gold sand, black stone, lamps that still burn.
  ring: {
    kind: 1, lo: [0.088, 0.06, 0.026], hi: [0.205, 0.148, 0.068], drift: [0.15, 0.088, 0.036], rock: [0.058, 0.052, 0.056], ring: 13,
    sun: '#ffeecb', sunK: 3.3, sky: '#b4b2c0', under: '#6a4a26', skyK: 1.4, warm: '#ffb85c', warmK: 0.7, fog: '#0c0906', grade: [1.04, 1, 0.94], heat: 0,
    air: { color: '#e0b870', k: 0.6, add: 0.1, size: 0.7, rate: 14, wind: [0.7, 0.06, 0.2] }, mist: ['#94703c', 0.09],
    high: ['mast', 'column', 'obelisk'], edge: ['obelisk', 'column', 'hulk', 'mast'], stone: 0, mini: ['#4b3a1f', '#1d191a'], heaven: ['#6e4a1c', '#120d0b', '#ffd68a'],
  },
};
/** The other version of each map. It changes how the place looks and sounds, never how it plays. */
export const WILD: Record<string, { name: string } & Partial<Biome>> = {
  throat: {
    name: 'Eruption', storm: 1, sun: '#ffd0aa', sunK: 3, sky: '#9c94ac', under: '#7a3a22', skyK: 1.6, warm: '#ff6a2a', warmK: 1.35, fog: '#110706', grade: [1.05, 0.99, 0.94],
    air: { color: '#ff8a34', k: 2.8, add: 1, size: 1.25, rate: 30, wind: [0.6, -0.6, 0.12] }, mist: ['#5c2e24', 0.15], mini: ['#38211d', '#7c584e'], veil: ['#5a2a1c', 0.06], heaven: ['#74280f', '#130605', '#ff8a3a'],
  },
  ossuary: {
    name: 'Dust storm', storm: 2, sun: '#ffd09a', sunK: 2.9, sky: '#cdb28a', under: '#8a6a44', skyK: 1.6, warm: '#ffb06a', warmK: 0.7, fog: '#171009', grade: [1.08, 0.99, 0.87],
    air: { color: '#e6c896', k: 0.6, add: 0, size: 0.9, rate: 44, wind: [6.5, 0.05, 1.5] }, mist: ['#b8935c', 0.2], mini: ['#54432e', '#a88c60'], veil: ['#c79a5e', 0.27], blown: ['#e8c48c', [0.33, 0.25, 0.155]], heaven: ['#8c6c40', '#2c2318', '#ffd79a'],
  },
  sump: {
    name: 'Night downpour', storm: 3, sun: '#a4c6ff', sunK: 2.6, sky: '#6d90b4', under: '#1e2832', skyK: 1.55, warm: '#ffa45e', warmK: 0.9, fog: '#04070c', grade: [0.92, 1, 1.12],
    air: { color: '#a9c9dc', k: 0.5, add: 0.3, size: 0.5, rate: 6, wind: [0.5, -0.6, 0.1] }, mist: ['#4e6a80', 0.15], mini: ['#151d25', '#4a5963'], heaven: ['#122031', '#03060b', '#86acd0'],
  },
  hollow: {
    name: 'Spore bloom', storm: 4, sun: '#c8f0dc', sunK: 2.5, sky: '#7fc0ae', under: '#2f5a48', skyK: 1.7, warm: '#7dffc0', warmK: 1.05, fog: '#04100c', grade: [0.94, 1.05, 1.01],
    air: { color: '#9dffce', k: 2.4, add: 1, size: 1.35, rate: 40, wind: [0.4, 0.35, 0.15] }, mist: ['#3f8a70', 0.2], mini: ['#16302a', '#5a8a7a'], veil: ['#2f7a60', 0.12], heaven: ['#1f5a48', '#05100d', '#b4ffdc'],
  },
  whitefall: {
    name: 'Blizzard', storm: 2, sun: '#d2def4', sunK: 2.6, sky: '#a9b8d2', under: '#66707f', skyK: 1.6, warm: '#ffc49a', warmK: 0.5, fog: '#0d121b', grade: [0.96, 1, 1.07],
    air: { color: '#f0f5ff', k: 0.75, add: 0, size: 0.9, rate: 54, wind: [6, -0.8, 1.4] }, mist: ['#a9b7cc', 0.2], mini: ['#5c6473', '#b9c3d4'], veil: ['#a9b8cf', 0.24], blown: ['#e6eeff', [0.34, 0.365, 0.41]], heaven: ['#74839c', '#20262f', '#eef4ff'],
  },
  yards: {
    name: 'Rust storm', storm: 2, sun: '#ffb98a', sunK: 2.9, sky: '#c08a72', under: '#7a4630', skyK: 1.55, warm: '#ff8a50', warmK: 0.8, fog: '#150906', grade: [1.08, 0.98, 0.9],
    air: { color: '#d89070', k: 0.6, add: 0, size: 0.9, rate: 44, wind: [6.5, 0.05, 1.5] }, mist: ['#9c5a40', 0.18], mini: ['#45281e', '#a06a50'], veil: ['#a35a3a', 0.23], blown: ['#e09a74', [0.24, 0.125, 0.075]], heaven: ['#7c3c22', '#24120c', '#ffb07a'],
  },
  span: {
    name: 'Gale', storm: 2, sun: '#cfc4f0', sunK: 2.7, sky: '#a9a2d0', under: '#544a7a', skyK: 1.65, warm: '#b48cff', warmK: 0.75, fog: '#0d0b16', grade: [0.98, 0.98, 1.08], deep: [0.36, 0.2, 1.25],
    air: { color: '#cfc6f2', k: 0.65, add: 0.1, size: 0.85, rate: 46, wind: [6.5, 0.3, 1.2] }, mist: ['#8a80b8', 0.18], mini: ['#3a3650', '#8f88b4'], veil: ['#8a7fb8', 0.2], blown: ['#d6ccf6', [0.2, 0.185, 0.27]], heaven: ['#5c5088', '#181428', '#e6d8ff'],
  },
  ring: {
    name: 'Sandstorm', storm: 2, sun: '#ffcf86', sunK: 2.9, sky: '#c8a468', under: '#8a622e', skyK: 1.55, warm: '#ffa648', warmK: 0.8, fog: '#170f06', grade: [1.08, 0.99, 0.87],
    air: { color: '#edc070', k: 0.6, add: 0, size: 0.9, rate: 44, wind: [6, 0.05, 1.6] }, mist: ['#b8863c', 0.18], mini: ['#5a431f', '#2a2220'], veil: ['#c08a3c', 0.23], blown: ['#f0c67c', [0.31, 0.21, 0.09]], heaven: ['#94642a', '#2a1c0e', '#ffdc96'],
  },
};
export const biomeOf = (id: string, storm = false): Biome => { const b = BIOMES[id] ?? BIOMES.throat, w = WILD[id]; return storm && w ? { ...b, ...w } : b; };
/** How dark it is this many seconds into a match: dusk at first, full night after seven minutes. */
export const nightfall = (seconds: number) => { const k = Math.max(0, Math.min(1, (seconds - 20) / 400)); return k * k * (3 - 2 * k); };
