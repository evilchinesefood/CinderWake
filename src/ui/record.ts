// What you have done so far: every finished match, best times, and medals.
import type { Level } from '../sim/ai.ts';
import { FACTIONS, FACTION_IDS } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import { MAPS } from '../sim/map.ts';
import { store } from './dom.ts';

export interface Past { mine: FactionId; theirs: FactionId; level: Level; map: string; storm: boolean; won: boolean; time: number; killed: number; lost: number; when: number }
export interface Tally { played: number; won: number }
export interface Book {
  played: number; won: number; streak: number; longest: number; killed: number;
  by: Partial<Record<FactionId, Tally>>; best: Partial<Record<Level, { time: number; map: string; mine: FactionId }>>;
  /** Maps won on, and factions that have won on Hard. */ maps: string[]; hard: FactionId[];
  /** When each medal was earned. */ medals: Record<string, number>; last: Past[];
}
const EMPTY: Book = { played: 0, won: 0, streak: 0, longest: 0, killed: 0, by: {}, best: {}, maps: [], hard: [], medals: {}, last: [] };
export const book = (): Book => ({ ...structuredClone(EMPTY), ...store.get<Partial<Book>>('record', {}) });

export interface Medal { id: string; name: string; how: string; art: string; /** Decided after the match is in the book. */ got: (b: Book, m: Past) => boolean; /** Progress, for medals that take more than one match. */ far?: (b: Book) => [number, number] }
const as = (id: FactionId, f: FactionId, name: string, art: string): Medal => ({ id, name, how: `Win as ${FACTIONS[f].name.replace('The', 'the')}`, art, got: (_, m) => m.won && m.mine === f });
const QUICK = 6 * 60, FEW = 12, MANY = 1000;
export const MEDALS: Medal[] = [
  { id: 'first', name: 'First Spark', how: 'Win a match', art: 'spark', got: (_, m) => m.won },
  as('compact', 'compact', 'Iron Oath', 'gear'), as('bloom', 'bloom', 'Deep Roots', 'root'), as('choir', 'choir', 'Full Choir', 'gem'),
  { id: 'hard', name: 'Hard Won', how: 'Win on Hard', art: 'peak', got: (_, m) => m.won && m.level === 'hard' },
  { id: 'crowns', name: 'Three Crowns', how: 'Win on Hard with every faction', art: 'crown', got: b => b.hard.length >= FACTION_IDS.length, far: b => [b.hard.length, FACTION_IDS.length] },
  { id: 'quick', name: 'Flashpoint', how: 'Win in under 6 minutes on Normal or Hard', art: 'bolt', got: (_, m) => m.won && m.level !== 'easy' && m.time < QUICK },
  { id: 'few', name: 'Held Together', how: `Win on Normal or Hard with fewer than ${FEW} losses`, art: 'hold', got: (_, m) => m.won && m.level !== 'easy' && m.lost < FEW },
  { id: 'storm', name: 'Stormborn', how: 'Win in rough weather', art: 'storm', got: (_, m) => m.won && m.storm },
  { id: 'maps', name: 'Every Corner', how: 'Win on every map', art: 'flag', got: b => MAPS.every(m => b.maps.includes(m.id)), far: b => [MAPS.filter(m => b.maps.includes(m.id)).length, MAPS.length] },
  { id: 'streak', name: 'Unbroken', how: 'Win three matches in a row', art: 'chain', got: b => b.longest >= 3, far: b => [Math.min(3, Math.max(b.longest, b.streak)), 3] },
  { id: 'many', name: 'Ash Count', how: `Destroy ${MANY.toLocaleString('en-US')} enemies in all`, art: 'attack', got: b => b.killed >= MANY, far: b => [Math.min(MANY, b.killed), MANY] },
];
/** Adds a finished match. Returns what it earned: new medals, and whether it was the fastest win on this difficulty. */
export function enter(m: Past): { medals: Medal[]; best: boolean } {
  const b = book(), t = (b.by[m.mine] = { played: 0, won: 0, ...b.by[m.mine] }), old = b.best[m.level];
  b.played++; t.played++; b.killed += m.killed; const best = m.won && (!old || m.time < old.time);
  if (m.won) {
    b.won++; t.won++; b.streak++; b.longest = Math.max(b.longest, b.streak);
    if (!b.maps.includes(m.map)) b.maps.push(m.map); if (m.level === 'hard' && !b.hard.includes(m.mine)) b.hard.push(m.mine);
    if (best) b.best[m.level] = { time: m.time, map: m.map, mine: m.mine };
  } else b.streak = 0;
  b.last = [m, ...b.last].slice(0, 20);
  const medals = MEDALS.filter(d => !b.medals[d.id] && d.got(b, m)); for (const d of medals) b.medals[d.id] = m.when;
  store.set('record', b);
  // A first win is always the best one so far, so it is not worth shouting about.
  return { medals, best: best && !!old };
}
