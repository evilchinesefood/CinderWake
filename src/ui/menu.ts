import { FACTIONS, FACTION_IDS, unitsOf } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import type { Level } from '../sim/ai.ts';
import { MAPS, buildMap } from '../sim/map.ts';
import { icon, stage } from '../render/stage.ts';
import type { Gfx } from '../render/stage.ts';
import { play, setSound, unlock } from './audio.ts';
import { el, glyph, store } from './dom.ts';
import { fullScreen } from './screen.ts';
import type { MatchResult, MatchSetup } from './game.ts';

export interface Choice { mine: FactionId; theirs: FactionId | 'any'; level: Level; map: string; sound: boolean; gfx: Gfx }
export const choice: Choice = { mine: 'compact', theirs: 'any', level: 'easy', map: MAPS[0].id, sound: true, gfx: 'auto', ...store.get<Partial<Choice>>('choice', {}) };
if (!FACTIONS[choice.mine]) choice.mine = 'compact';
if (!MAPS.some(m => m.id === choice.map)) choice.map = MAPS[0].id;
setSound(choice.sound);
const save = () => store.set('choice', choice);
const LEVEL_TEXT: Record<Level, string> = { easy: 'Slow to build and slow to attack', normal: 'Expands, counters and retreats', hard: 'Fast, greedy and rarely idle' };

/** Smoldering horizon behind the menus. */
function backdrop(): [HTMLCanvasElement, () => void] {
  const cv = el('canvas', { class: 'back' }), c = cv.getContext('2d')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, w = 0, h = 0, still: HTMLCanvasElement;
  const embers = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), s: 0.02 + Math.random() * 0.05, r: 0.6 + Math.random() * 1.8, p: Math.random() * 6 }));
  const paint = () => {
    const d = Math.min(2, devicePixelRatio || 1), b = cv.getBoundingClientRect();
    w = cv.width = Math.max(1, b.width * d); h = cv.height = Math.max(1, b.height * d);
    still = document.createElement('canvas'); still.width = w; still.height = h;
    const g = still.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#07080f'); sky.addColorStop(0.45, '#1a0f1e'); sky.addColorStop(0.68, '#5a1f1c'); sky.addColorStop(0.78, '#c9542a'); sky.addColorStop(1, '#2a0f12');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const sx = w * 0.74, sy = h * 0.5, sr = Math.min(w, h) * 0.3, sun = g.createRadialGradient(sx, sy, sr * 0.9, sx, sy, sr * 2.2);
    sun.addColorStop(0, 'rgba(255,140,80,.4)'); sun.addColorStop(1, 'rgba(255,120,70,0)'); g.fillStyle = sun; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0b0a14'; g.beginPath(); g.arc(sx, sy, sr, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,170,110,.85)'; g.lineWidth = 2 * d; g.beginPath(); g.arc(sx, sy, sr, 0.5, 3.6); g.stroke();
    // Three ridges, darker as they come closer.
    ['#4a1a1e', '#26101a', '#0a0911'].forEach((col, i) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let k = 0; k <= 60; k++) {
        const t = k / 60, y = 0.7 + i * 0.08 - 0.07 * Math.abs(Math.sin(t * (5 + i * 3) + i * 2)) - 0.03 * Math.sin(t * 31 + i) + (k % 2) * 0.008;
        g.lineTo(t * w, y * h);
      }
      g.lineTo(w, h); g.fill();
    });
  };
  const draw = (t: number) => {
    c.drawImage(still, 0, 0);
    for (const e of embers) {
      const y = (e.y - (t / 1000) * e.s) % 1, x = e.x + Math.sin(t / 1500 + e.p) * 0.012;
      c.fillStyle = `rgba(255,${130 + e.r * 40},90,${0.35 + 0.35 * Math.sin(t / 400 + e.p)})`; c.beginPath(); c.arc(x * w, (y < 0 ? y + 1 : y) * h, e.r * (h / 700 + 0.6), 0, 7); c.fill();
    }
    if (!calm) raf = requestAnimationFrame(draw);
  };
  const ro = new ResizeObserver(() => { paint(); if (calm) draw(0); });
  ro.observe(cv);
  requestAnimationFrame(() => { paint(); draw(0); });
  return [cv, () => { cancelAnimationFrame(raf); ro.disconnect(); }];
}

const button = (label: string, fn: () => void, cls = '') => el('button', { type: 'button', class: cls, onclick: () => { unlock(); play('tap'); fn(); } }, label);

export function showMenu(host: HTMLElement, start: (s: MatchSetup) => void, page: 'home' | 'setup' = 'home') {
  const [cv, stop] = backdrop(), body = el('div', { class: 'screen' }), root = el('div', { class: 'menu' }, cv, body);
  const close = () => { stop(); root.remove(); };
  const go = (fn: () => HTMLElement[]) => { body.replaceChildren(...fn()); body.scrollTop = 0; };

  const home = () => {
    body.className = 'screen home';
    const sound = button(`Sound ${choice.sound ? 'on' : 'off'}`, () => { choice.sound = !choice.sound; setSound(choice.sound); save(); sound.textContent = `Sound ${choice.sound ? 'on' : 'off'}`; });
    const gfx = button(`Graphics ${choice.gfx}`, () => { choice.gfx = choice.gfx === 'auto' ? 'high' : choice.gfx === 'high' ? 'light' : 'auto'; save(); gfx.textContent = `Graphics ${choice.gfx}`; });
    return [el('h1', {}, 'Cinderwake'), el('p', { class: 'lead' }, 'Three factions fight over what still burns. Build fast, scout, and break the enemy core.'),
      el('nav', {}, button('Play', () => go(setup), 'primary'), button('How to play', () => go(help)), button('Factions', () => go(factions)), sound, gfx, ...fullScreen())];
  };
  const head = (t: string, extra?: HTMLElement) => el('header', {}, el('button', { type: 'button', class: 'round', 'aria-label': 'Back', onclick: () => { play('tap'); go(home); } }, glyph('back')), el('h2', {}, t), extra);

  const setup = () => {
    body.className = 'screen setup';
    const pick = el('div', { class: 'facs', role: 'radiogroup', 'aria-label': 'Your faction' }), opts = el('div', { class: 'opts' });
    const draw = () => {
      pick.replaceChildren(...FACTION_IDS.map(id => {
        const f = FACTIONS[id];
        return el('button', { type: 'button', role: 'radio', 'aria-checked': String(choice.mine === id), class: 'fac', style: `--fac:${f.color}`, onclick: () => { choice.mine = id; save(); play('tap'); draw(); } },
          el('div', { class: 'troop' }, ...unitsOf(id).filter(u => ['front', 'siege', 'flyer'].includes(u.role)).map(u => el('img', { src: icon(u.id), alt: '' }))),
          el('strong', {}, f.name), el('span', { class: 'trait' }, f.trait), el('span', { class: 'say' }, f.traitText));
      }));
      const seg = <T extends string>(label: string, list: [T, string][], cur: T, set: (v: T) => void) => el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, el('small', {}, label),
        el('div', {}, ...list.map(([v, n]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === cur), onclick: () => { set(v); save(); play('tap'); draw(); } }, n))));
      const map = MAPS.find(m => m.id === choice.map)!;
      opts.replaceChildren(
        seg('Opponent', [['any', 'Random'], ...FACTION_IDS.map(id => [id, FACTIONS[id].name.replace('The ', '')] as [FactionId, string])], choice.theirs, v => { choice.theirs = v; }),
        seg('Difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], choice.level, v => { choice.level = v; }),
        seg('Map', MAPS.map(m => [m.id, m.name]), choice.map, v => { choice.map = v; }),
        el('div', { class: 'brief' }, mapThumb(choice.map), el('p', {}, el('b', {}, map.name), ' ', map.blurb, el('br'), `${LEVEL_TEXT[choice.level]}.`)));
    };
    draw();
    return [head('New match', button('Start match', () => { close(); start(resolve()); }, 'primary go')), pick, opts];
  };
  const help = () => {
    body.className = 'screen text';
    const rows: [string, string][] = [
      ['Look', 'Drag with one finger to move the view. Pinch to zoom. Tap the minimap to jump.'],
      ['Select', 'Tap a unit. Double-tap to take every unit of that type on screen. Hold still, then drag, to box-select.'],
      ['Advance', 'Tap the ground. Units fight anything they meet on the way.'],
      ['Run', 'Double-tap the ground. Units keep moving and do not stop to fight.'],
      ['Focus', 'Tap an enemy to attack it first.'],
      ['Squads', 'With units selected, tap an empty 1, 2 or 3 to save them. Hold a number to replace that squad.'],
      ['Train', 'Orders go to the building with the shortest queue. If they are level, the one closest to a rally point goes first. Tap a building, then the ground, to set its rally point.'],
      ['Counters', 'Frontline beats raiders. Raiders beat ranged and siege. Ranged beats frontline and flyers. Siege beats frontline and buildings. Flyers beat siege and frontline.'],
      ['Economy', 'Workers gather cinder on their own. Ichor comes from wells. Build a second core at another field to grow faster.'],
      ['Win', 'Destroy every enemy core before you lose yours.'],
    ];
    return [head('How to play'), el('dl', {}, ...rows.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])),
      button('Show in-match tips again', () => { store.set('tipsDone', false); go(home); })];
  };
  const factions = () => {
    body.className = 'screen text';
    return [head('Factions'), ...FACTION_IDS.map(id => { const f = FACTIONS[id]; return el('section', { style: `--fac:${f.color}` }, el('h3', {}, f.name), el('p', {}, f.tagline), el('p', {}, el('b', {}, `${f.trait}. `), f.traitText),
      el('ul', {}, ...unitsOf(id).map(u => el('li', {}, el('img', { src: icon(u.id), alt: '' }), el('div', {}, el('b', {}, u.name), el('span', {}, u.blurb)))))); })];
  };
  host.append(root); go(page === 'setup' ? setup : home);
}
/** Throws when the browser has no 3D graphics, so call it where that can be explained. */
export function prepareGraphics() { stage().mode = choice.gfx; }
export function resolve(): MatchSetup {
  const theirs = choice.theirs === 'any' ? FACTION_IDS[Math.floor(Math.random() * 3)] : choice.theirs;
  return { mine: choice.mine, theirs, level: choice.level, map: MAPS.find(m => m.id === choice.map)!, seed: Math.floor(Math.random() * 1e9) };
}
function mapThumb(id: string) {
  const m = buildMap(MAPS.find(v => v.id === id)!), cv = el('canvas', { width: m.w * 3, height: m.h * 3 }), c = cv.getContext('2d')!;
  c.scale(3, 3); c.fillStyle = '#23262c'; c.fillRect(0, 0, m.w, m.h); c.fillStyle = '#646b76';
  m.wall.forEach((v, i) => { if (v) c.fillRect(i % m.w, Math.floor(i / m.w), 1, 1); });
  c.fillStyle = '#ff7a3d'; for (const [x, y] of m.nodes) c.fillRect(x, y, 1, 1);
  c.fillStyle = '#5b8cff'; for (const [x, y] of m.wells) c.fillRect(x - 1, y - 1, 2, 2);
  m.starts.forEach(([x, y], i) => { c.fillStyle = i ? '#ff4d5e' : '#5ce1ff'; c.fillRect(x - 1.5, y - 1.5, 3, 3); });
  return cv;
}
export function showResult(host: HTMLElement, r: MatchResult, again: () => void, menu: () => void) {
  const rows: [string, number][] = [['Cinder gathered', r.stats.gathered], ['Units trained', r.stats.trained], ['Enemies destroyed', r.stats.killed], ['Losses', r.stats.lost]];
  const root = el('div', { class: `veil end ${r.won ? 'won' : 'lost'}` }, el('div', { class: 'panel' }, el('h2', {}, r.won ? 'Victory' : 'Defeat'),
    el('p', {}, `${r.won ? 'Their core is ash.' : 'Your core went dark.'} The match lasted ${Math.floor(r.time / 60)} min ${Math.floor(r.time % 60)} s.`),
    el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v.toLocaleString())])),
    button('Play again', () => { root.remove(); again(); }, 'primary'), button('Change setup', () => { root.remove(); menu(); })));
  host.append(root);
}
