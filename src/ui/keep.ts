// The match you walked away from. It is written down while you play, so closing the game loses nothing.
import { AI } from '../sim/ai.ts';
import type { Level, SavedAI } from '../sim/ai.ts';
import { FACTIONS } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import { MAPS } from '../sim/map.ts';
import { World } from '../sim/world.ts';
import type { SavedWorld } from '../sim/world.ts';
import { store } from './dom.ts';
import type { MatchSetup } from './game.ts';

/** Where the player was looking and what they had set up, beside the match itself. */
export interface Seat { squads: number[][]; spot: [number, number, number]; foes: number[]; tip: number }
export interface Saved extends Seat { v: number; mine: FactionId; theirs: FactionId; level: Level; map: string; storm: boolean; seed: number; world: SavedWorld; ai: SavedAI }
export interface Kept { setup: MatchSetup; world: World; ai: AI; seat: Seat }
/** Raise this when an older save can no longer be read. */
const V = 1;

/** Says whether it could be written. Private windows and full phones may refuse. */
export function keep(s: MatchSetup, world: World, ai: AI, seat: Seat): boolean {
  const d: Saved = { v: V, mine: s.mine, theirs: s.theirs, level: s.level, map: s.map.id, storm: !!s.storm, seed: s.seed, world: world.save(), ai: ai.save(), ...seat };
  return store.set('match', d);
}
export const forget = () => store.drop('match');
/** The saved match, for showing. Anything this version cannot read counts as none. */
export function waiting(): Saved | null {
  const d = store.get<Saved | null>('match', null); if (!d) return null;
  return d.v === V && FACTIONS[d.mine] && FACTIONS[d.theirs] && MAPS.some(m => m.id === d.map) && d.world?.winner === null ? d : null;
}
/** Brings the saved match back to life, or throws it away if that fails. */
export function reopen(): Kept | null {
  const d = waiting(); if (!d) return null;
  try {
    const map = MAPS.find(m => m.id === d.map)!, world = World.load(d.world, map), ai = AI.load(world, 1, d.level, d.ai), { squads, spot, foes, tip } = d;
    return { setup: { mine: d.mine, theirs: d.theirs, level: d.level, map, storm: d.storm, seed: d.seed }, world, ai, seat: { squads, spot, foes, tip } };
  } catch (e) { console.warn('The saved match could not be opened:', e); forget(); return null; }
}
