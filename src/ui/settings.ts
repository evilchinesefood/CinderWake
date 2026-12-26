// What the player has chosen, and the switches that change it. The same switches appear on the home screen and in the pause panel.
import { FACTIONS } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import type { Level } from '../sim/ai.ts';
import { MAPS } from '../sim/map.ts';
import { stage } from '../render/stage.ts';
import type { Gfx } from '../render/stage.ts';
import { play, setSound, unlock } from './audio.ts';
import { el, store } from './dom.ts';
import { full } from './screen.ts';

export interface Choice { mine: FactionId; theirs: FactionId | 'any'; level: Level; map: string; storm: boolean; sound: boolean; gfx: Gfx; shake: boolean }
export const choice: Choice = { mine: 'compact', theirs: 'any', level: 'easy', map: MAPS[0].id, storm: false, sound: true, gfx: 'auto', shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, ...store.get<Partial<Choice>>('choice', {}) };
if (!FACTIONS[choice.mine]) choice.mine = 'compact';
if (!MAPS.some(m => m.id === choice.map)) choice.map = MAPS[0].id;
setSound(choice.sound);
export const save = () => store.set('choice', choice);
export const flipSound = () => { choice.sound = !choice.sound; setSound(choice.sound); save(); };

export const button = (label: string, fn: () => void, cls = '') => el('button', { type: 'button', class: cls, onclick: () => { unlock(); play('tap'); fn(); } }, label);

const GFX: Record<Gfx, string> = { auto: 'Lowers the detail by itself if your phone slows down', high: 'Shadows, glow and full detail, always', light: 'Simpler picture. Runs smoother and saves battery' };

/** `drawn` runs after the picture quality changes. `tips` is the switch for tips during a match. */
export function settingRows(drawn: () => void, tips: { get: () => boolean; set: (v: boolean) => void }): HTMLElement[] {
  const flip = (name: string, note: string, get: () => boolean, set: () => void | Promise<void>) => {
    const say = () => row.setAttribute('aria-checked', String(get()));
    const row = el('button', { type: 'button', class: 'set', role: 'switch', 'aria-label': name, onclick: async () => { unlock(); await set(); say(); play('tap'); } }, el('span', {}, el('b', {}, name), el('small', {}, note)), el('i', { class: 'knob' }));
    say(); return { row, say };
  };
  const note = el('small', {}), seg = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Graphics' });
  const draw = () => {
    note.textContent = GFX[choice.gfx];
    seg.replaceChildren(el('div', {}, ...(['auto', 'high', 'light'] as Gfx[]).map(g => el('button', { type: 'button', role: 'radio', 'aria-checked': String(g === choice.gfx), onclick: () => { choice.gfx = g; save(); play('tap'); try { stage().mode = g; drawn(); } catch { /* no 3D here */ } draw(); } }, g[0].toUpperCase() + g.slice(1)))));
  };
  draw();
  const help = el('p', { class: 'fullhelp', role: 'status', hidden: true });
  const wide = flip('Full screen', 'Hides the browser around the game', full.on, async () => { const why = await full.toggle(); help.textContent = why ?? ''; help.hidden = !why; });
  full.watch(wide.row, wide.say);
  return [
    flip('Sound', 'Effects and the hum of the place', () => choice.sound, flipSound).row,
    el('div', { class: 'set' }, el('span', {}, el('b', {}, 'Graphics'), note), seg),
    flip('Screen shake', 'Big blasts shake the view a little', () => choice.shake, () => { choice.shake = !choice.shake; save(); try { stage().shake = choice.shake; } catch { /* no 3D here */ } }).row,
    ...(full.needed() ? [wide.row, help] : []),
    flip('Tips', 'Short hints during a match', tips.get, () => tips.set(!tips.get())).row,
  ];
}
