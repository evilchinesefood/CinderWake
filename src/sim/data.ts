// All balance numbers live in this file. Distances are in tiles, times in seconds.
export const TICK = 20;
export const DT = 1 / TICK;
export const POP_MAX = 80;

export type FactionId = 'compact' | 'bloom' | 'choir';
export type Role = 'worker' | 'front' | 'ranged' | 'raider' | 'siege' | 'flyer';
export type BuildingRole = 'core' | 'tap' | 'hall' | 'forge' | 'turret';

export interface UnitDef {
  id: string; name: string; faction: FactionId; role: Role;
  hp: number; speed: number; radius: number; sight: number;
  damage: number; cooldown: number; range: number; minRange: number; splash: number;
  cinder: number; ichor: number; pop: number; time: number;
  /** Units produced per order. Cost, pop and time cover the whole batch. */
  batch: number;
  blurb: string;
}
export interface BuildingDef {
  id: string; name: string; faction: FactionId; role: BuildingRole;
  hp: number; size: number; cinder: number; ichor: number; time: number; pop: number;
  sight: number; damage: number; cooldown: number; range: number;
  blurb: string;
}
export interface FactionDef {
  id: FactionId; name: string; tagline: string; trait: string; traitText: string;
  color: string; alt: string; core: string;
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  compact: {
    id: 'compact', name: 'The Compact', tagline: 'Salvage crews who strip dead worlds, and bury their own in the hulls.',
    trait: 'Dig In', traitText: 'Units that stand still take 25% less damage. Haulers repair damaged units and buildings near home.',
    color: '#ffb04a', alt: '#ff6f61', core: '#ffe9c9',
  },
  bloom: {
    id: 'bloom', name: 'The Bloom', tagline: 'A drowned reef that learned to walk. It grows on whatever dies.',
    trait: 'Mire', traitText: 'Buildings spread living mire. Bloom units on it move 20% faster and heal. Most units grow in batches.',
    color: '#9dff57', alt: '#3dffc5', core: '#ff5d73',
  },
  choir: {
    id: 'choir', name: 'The Choir', tagline: 'A funeral song that never ended. Now it has a shape.',
    trait: 'Resonance', traitText: 'Each nearby ally, up to four, adds 5% damage and 4% protection. Few and costly, so keep them together.',
    color: '#b6a4ff', alt: '#ffb3ec', core: '#ffffff',
  },
};

/** Damage multipliers. This table is the whole counter system. */
export const STRONG = 1.5;
export const STRONG_VS: Record<Role, Role[]> = {
  worker: [],
  front: ['raider'],
  ranged: ['front', 'flyer'],
  raider: ['ranged', 'siege', 'worker'],
  siege: ['front'],
  flyer: ['siege', 'front'],
};
export const VS_BUILDING: Record<Role, number> = {
  worker: 0.5, front: 0.9, ranged: 0.6, raider: 0.6, siege: 2, flyer: 0.7,
};
/** Which roles can shoot at flyers. Turrets always can. */
export const HITS_AIR: Role[] = ['ranged', 'flyer'];

export const TRAITS = {
  digInDelay: 1.5, digInReduce: 0.25, repairPerSec: 9, repairRange: 14,
  mireSpeed: 1.2, mireHeal: 1.6, mireCore: 9, mireOther: 6, mireGrow: 0.4,
  resoRange: 4.1, resoMax: 4, resoDamage: 0.05, resoReduce: 0.04,
};
export const UPGRADE = {
  id: '@upgrade', levels: [
    { cinder: 120, ichor: 80, time: 32 },
    { cinder: 180, ichor: 140, time: 42 },
  ], damage: 0.12, toughness: 0.08,
};
export const ECON = {
  /** Cinder a second from a core that has no field left within `reach`, so nobody is ever stuck with nothing. */ sift: 2, reach: 11,
  carry: 5, mineTime: 2, tapPerSec: 0.8, startCinder: 200, startWorkers: 6, cancelRefund: 0.75, workerIdle: 4,
};

type U = Omit<UnitDef, 'id' | 'faction' | 'minRange' | 'splash' | 'batch' | 'sight'>
  & Partial<Pick<UnitDef, 'minRange' | 'splash' | 'batch' | 'sight'>>;
const units: UnitDef[] = [];
const u = (faction: FactionId, id: string, d: U) =>
  units.push({ minRange: 0, splash: 0, batch: 1, sight: 8, ...d, id, faction });

u('compact', 'hauler', { name: 'Hauler', role: 'worker', hp: 60, speed: 2.7, radius: 0.32, damage: 4, cooldown: 1, range: 0.8, cinder: 50, ichor: 0, pop: 1, time: 9, blurb: 'Gathers, builds and repairs on its own.' });
u('compact', 'breaker', { name: 'Breaker', role: 'front', hp: 170, speed: 2.4, radius: 0.45, damage: 15, cooldown: 1, range: 1.2, cinder: 85, ichor: 0, pop: 2, time: 13, blurb: 'Hull-cutter in sealed plate. Holds the line.' });
u('compact', 'riveter', { name: 'Riveter', role: 'ranged', hp: 80, speed: 2.5, radius: 0.36, damage: 11, cooldown: 0.9, range: 5, cinder: 75, ichor: 0, pop: 2, time: 12, blurb: 'Drives hot bolts into armor and anything airborne.' });
u('compact', 'skiff', { name: 'Skiff', role: 'raider', hp: 95, speed: 4.6, radius: 0.42, damage: 9, cooldown: 0.6, range: 2, cinder: 80, ichor: 15, pop: 2, time: 13, blurb: 'Fast hover sled. Runs down shooters and workers.' });
u('compact', 'pilehammer', { name: 'Pilehammer', role: 'siege', hp: 140, speed: 1.6, radius: 0.55, damage: 52, cooldown: 2.8, range: 8.5, minRange: 2.5, splash: 0.95, cinder: 140, ichor: 70, pop: 4, time: 24, blurb: 'Lobs demolition charges. Helpless up close.' });
u('compact', 'gallows', { name: 'Gallows', role: 'flyer', hp: 175, speed: 3.3, radius: 0.55, damage: 17, cooldown: 1, range: 4, cinder: 130, ichor: 80, pop: 4, time: 24, blurb: 'Hanging gun platform. Ignores terrain.' });

u('bloom', 'tender', { name: 'Tender', role: 'worker', hp: 50, speed: 2.8, radius: 0.32, damage: 4, cooldown: 1, range: 0.8, cinder: 50, ichor: 0, pop: 1, time: 9, blurb: 'Gathers and builds on its own.' });
u('bloom', 'husk', { name: 'Husk', role: 'front', hp: 98, speed: 2.7, radius: 0.36, damage: 7.6, cooldown: 0.9, range: 1, cinder: 90, ichor: 0, pop: 2, time: 13, batch: 2, blurb: 'Empty shells, still walking. Grown in pairs.' });
u('bloom', 'spitcap', { name: 'Spitcap', role: 'ranged', hp: 48, speed: 2.6, radius: 0.3, damage: 5.8, cooldown: 0.9, range: 4.6, cinder: 80, ichor: 0, pop: 2, time: 12, batch: 2, blurb: 'Spits caustic seed at armor and flyers. Grown in pairs.' });
u('bloom', 'threadling', { name: 'Threadling', role: 'raider', hp: 39, speed: 4.9, radius: 0.27, damage: 4, cooldown: 0.6, range: 1, cinder: 80, ichor: 15, pop: 3, time: 13, batch: 3, blurb: 'Loose, hungry fibers. Grown in threes.' });
u('bloom', 'burstpod', { name: 'Burstpod', role: 'siege', hp: 131, speed: 1.8, radius: 0.52, damage: 38, cooldown: 2.7, range: 8, minRange: 2.5, splash: 1.6, cinder: 125, ichor: 65, pop: 3, time: 22, blurb: 'Hurls rupturing pods with a wide burst.' });
u('bloom', 'driftveil', { name: 'Driftveil', role: 'flyer', hp: 97, speed: 3.4, radius: 0.42, damage: 9, cooldown: 0.9, range: 3.2, cinder: 130, ichor: 80, pop: 4, time: 24, batch: 2, blurb: 'Pale bells trailing hooks. Grown in pairs.' });

u('choir', 'murmur', { name: 'Murmur', role: 'worker', hp: 65, speed: 2.7, radius: 0.32, damage: 4, cooldown: 1, range: 0.8, cinder: 50, ichor: 0, pop: 1, time: 9, blurb: 'Gathers and builds on its own.' });
u('choir', 'dirge', { name: 'Dirge', role: 'front', hp: 272, speed: 2.2, radius: 0.52, damage: 27, cooldown: 1.1, range: 1.2, cinder: 150, ichor: 0, pop: 3, time: 21, blurb: 'A low note you can break bones on.' });
u('choir', 'cantor', { name: 'Cantor', role: 'ranged', hp: 122, speed: 2.4, radius: 0.42, damage: 18, cooldown: 1, range: 5.4, cinder: 130, ichor: 0, pop: 3, time: 19, blurb: 'Sings a line that splits armor and wings.' });
u('choir', 'shrill', { name: 'Shrill', role: 'raider', hp: 136, speed: 4.4, radius: 0.42, damage: 15, cooldown: 0.65, range: 1.8, cinder: 130, ichor: 25, pop: 3, time: 20, blurb: 'A scream given legs. Hunts shooters and workers.' });
u('choir', 'knell', { name: 'Knell', role: 'siege', hp: 170, speed: 1.5, radius: 0.6, damage: 57, cooldown: 3.2, range: 9, minRange: 3, splash: 1.45, cinder: 185, ichor: 95, pop: 5, time: 32, blurb: 'Tolls once. Walls fall.' });
u('choir', 'requiem', { name: 'Requiem', role: 'flyer', hp: 245, speed: 3, radius: 0.65, damage: 26, cooldown: 1.1, range: 4.4, cinder: 190, ichor: 115, pop: 5, time: 34, blurb: 'Drifting chord that unpicks siege and armor.' });

const buildings: BuildingDef[] = [];
const BASE: Record<BuildingRole, Omit<BuildingDef, 'id' | 'name' | 'faction' | 'role' | 'blurb'>> = {
  core: { hp: 1500, size: 3, cinder: 350, ichor: 0, time: 40, pop: 30, sight: 10, damage: 0, cooldown: 1, range: 0 },
  tap: { hp: 420, size: 2, cinder: 60, ichor: 0, time: 14, pop: 0, sight: 7, damage: 0, cooldown: 1, range: 0 },
  hall: { hp: 800, size: 3, cinder: 130, ichor: 0, time: 20, pop: 10, sight: 8, damage: 0, cooldown: 1, range: 0 },
  forge: { hp: 800, size: 3, cinder: 160, ichor: 60, time: 25, pop: 10, sight: 8, damage: 0, cooldown: 1, range: 0 },
  turret: { hp: 450, size: 2, cinder: 110, ichor: 0, time: 15, pop: 0, sight: 9, damage: 17, cooldown: 0.9, range: 6.5 },
};
const BLURB: Record<BuildingRole, string> = {
  core: 'Trains workers and receives cinder. Lose your last one and the match is over.',
  tap: 'Built on a well. Draws ichor with no workers needed.',
  hall: 'Trains frontline, ranged and raider units. Raises army cap by 10.',
  forge: 'Trains siege and flyers, and researches the upgrade. Raises army cap by 10.',
  turret: 'Fixed defense. Hits ground and air.',
};
const b = (faction: FactionId, hpMul: number, names: Record<BuildingRole, [string, string]>) => {
  for (const role of Object.keys(BASE) as BuildingRole[])
    buildings.push({ ...BASE[role], hp: Math.round(BASE[role].hp * hpMul), id: names[role][0], name: names[role][1], faction, role, blurb: BLURB[role] });
};
b('compact', 1.1, { core: ['drydock', 'Drydock'], tap: ['bleeder', 'Bleeder Pump'], hall: ['muster', 'Muster Yard'], forge: ['heavyworks', 'Heavy Works'], turret: ['nailmast', 'Nail Mast'] });
b('bloom', 0.95, { core: ['heartreef', 'Heartreef'], tap: ['siphonroot', 'Siphon Root'], hall: ['birthfold', 'Birthing Fold'], forge: ['deepfold', 'Deep Fold'], turret: ['barbpolyp', 'Barb Polyp'] });
b('choir', 1, { core: ['cathedra', 'Cathedra'], tap: ['undertone', 'Undertone'], hall: ['stall', 'Hollow Stall'], forge: ['organ', 'Black Organ'], turret: ['tollspire', 'Tollspire'] });

export const UNITS: Record<string, UnitDef> = Object.fromEntries(units.map(d => [d.id, d]));
export const BUILDINGS: Record<string, BuildingDef> = Object.fromEntries(buildings.map(d => [d.id, d]));
export const FACTION_IDS = Object.keys(FACTIONS) as FactionId[];
export const unitsOf = (f: FactionId) => units.filter(d => d.faction === f);
export const buildingsOf = (f: FactionId) => buildings.filter(d => d.faction === f);
export const unitFor = (f: FactionId, r: Role) => units.find(d => d.faction === f && d.role === r)!;
export const buildingFor = (f: FactionId, r: BuildingRole) => buildings.find(d => d.faction === f && d.role === r)!;
export const PRODUCER: Record<Role, BuildingRole> = {
  worker: 'core', front: 'hall', ranged: 'hall', raider: 'hall', siege: 'forge', flyer: 'forge',
};
export const ROLE_NAME: Record<Role, string> = {
  worker: 'Worker', front: 'Frontline', ranged: 'Ranged', raider: 'Raider', siege: 'Siege', flyer: 'Flyer',
};
