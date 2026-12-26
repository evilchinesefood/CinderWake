// How to play, in pictures. Shown from the home screen and from the pause panel.
import { STRONG_VS, unitsOf, ROLE_NAME } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import { icon } from '../render/stage.ts';
import { el, glyph } from './dom.ts';

// Every picture uses the same few parts, in the colors they have in a match: your units blue, the enemy red, a target gold.
const unit = (x: number, y: number, c = 'u') => `<circle class="${c} ring" cx="${x}" cy="${y}" r="8.5"/><path class="${c}" d="M${x} ${y - 5}l5 9-5-2.5-5 2.5z"/>`;
const finger = (x: number, y: number) => `<circle class="halo" cx="${x}" cy="${y}" r="9"/><circle class="tip" cx="${x}" cy="${y}" r="5"/>`;
const twice = (x: number, y: number) => `<circle class="halo" cx="${x}" cy="${y}" r="13"/>${finger(x, y)}`;
const goal = (x: number, y: number) => `<path class="t" d="M${x - 8} ${y - 8}l16 16M${x + 8} ${y - 8}l-16 16"/>`;
const arrow = (x0: number, y0: number, x1: number, y1: number, dash = false) => {
  const d = Math.hypot(x1 - x0, y1 - y0), a = (x1 - x0) / d, b = (y1 - y0) / d;
  return `<path class="go${dash ? ' dash' : ''}" d="M${x0} ${y0}L${x1} ${y1}"/><path class="go" d="M${x1 - a * 5 - b * 4} ${y1 - b * 5 + a * 4}L${x1} ${y1}L${x1 - a * 5 + b * 4} ${y1 - b * 5 - a * 4}"/>`;
};
const card = (x: number, y: number, on = false) => `<rect class="${on ? 'pick' : 'box'}" x="${x}" y="${y}" width="22" height="26" rx="4"/><path class="u" d="M${x + 11} ${y + 6}l6 11-6-3-6 3z"/>`;
const PIC: Record<string, string> = {
  look: finger(48, 28) + arrow(36, 28, 14, 28) + arrow(60, 28, 82, 28),
  zoom: finger(37, 28) + finger(59, 28) + arrow(26, 28, 10, 28) + arrow(70, 28, 86, 28),
  map: `<rect class="box" x="24" y="8" width="48" height="38" rx="4"/><path class="go" d="M32 15h20l3 13H29z"/>${finger(60, 36)}`,
  pick: unit(38, 26) + finger(50, 36),
  box: `<rect class="dash go" x="12" y="6" width="64" height="38" rx="2"/>${unit(28, 20)}${unit(50, 17)}${unit(40, 34)}${finger(76, 44)}`,
  go: unit(20, 28) + arrow(33, 28, 52, 28, true) + goal(68, 24) + finger(78, 35),
  run: unit(18, 28) + arrow(31, 24, 50, 24) + arrow(31, 32, 50, 32) + goal(66, 24) + twice(77, 35),
  hit: unit(20, 28) + arrow(33, 28, 52, 28, true) + unit(70, 26, 'e') + finger(80, 36),
  send: `<rect class="pick" x="8" y="20" width="24" height="24" rx="5"/><circle class="u" cx="20" cy="28" r="2.5"/><circle class="u" cx="15" cy="36" r="2.5"/><circle class="u" cx="25" cy="36" r="2.5"/>${arrow(34, 28, 56, 19, true)}${goal(70, 15)}${finger(80, 26)}`,
  save: unit(18, 20) + unit(34, 34) + arrow(47, 28, 58, 28) + '<rect class="pick" x="64" y="15" width="24" height="26" rx="5"/><path class="go" d="M73 24l4-3v14"/>',
  train: card(12, 14) + card(37, 14, true) + card(62, 14) + finger(56, 40),
  repeat: card(37, 14) + '<path class="go" d="M26 27v-9a12 12 0 0 1 12-12h28M61 1l5 5-5 5M70 27v9a12 12 0 0 1-12 12h-28M35 43l-5 5 5 5"/>',
  rally: `<path class="u" d="M8 40V22l12-9 12 9v18z"/>${arrow(38, 30, 56, 30, true)}<path class="go" d="M72 40V14"/><path class="t fill" d="M72 14l14 5-14 6z"/>`,
  well: '<ellipse class="well" cx="48" cy="33" rx="24" ry="13"/><ellipse class="well" cx="48" cy="33" rx="13" ry="7"/><path class="u" d="M42 32V14h12v18z"/>',
  grow: '<path class="u" d="M8 40V24l11-8 11 8v16zM52 40V24l11-8 11 8v16z"/><path class="c" d="M36 40l3-13 4 13zM42 40l3-8 3 8zM80 40l3-13 4 13z"/>',
  win: `<path class="e" d="M34 42V24l14-11 14 11v18z"/><path class="go" d="M24 14l6 6M72 14l-6 6M20 30h8M76 30h-8"/>`,
};
const PAGES: [string, [string, string, string][]][] = [
  ['Move the view', [
    ['look', 'Look around', 'Drag with one finger.'], ['zoom', 'Zoom', 'Pinch with two fingers.'], ['map', 'Jump', 'Tap the small map.'],
  ]],
  ['Command your army', [
    ['pick', 'Select', 'Tap a unit. Tap it twice to take every one of that kind, wherever they are.'],
    ['box', 'Select a group', 'Hold still until a box appears, then drag.'],
    ['send', 'Send everyone', 'Drag from Army onto the ground, an enemy or the small map. Go back to the buttons to cancel.'],
    ['go', 'Advance', 'Tap the ground. Units fight what they meet on the way.'],
    ['run', 'Run', 'Tap the ground twice. Units do not stop to fight.'],
    ['hit', 'Focus', 'Tap an enemy to attack it first.'],
    ['save', 'Save a squad', 'Select units and tap Save. Tap the number to get them back. Hold it to replace them.'],
  ]],
  ['Build your base', [
    ['train', 'Train', 'Tap a card. Orders go to your least busy building. Hold a card to read about the unit.'],
    ['repeat', 'Repeat', 'Keeps making a unit until you tap it again. Workers pause when there are enough.'],
    ['rally', 'Gather point', 'Tap a building, then the ground. New units go there. It works while the building is still going up. Tap the building twice to set all of that kind at once.'],
    ['well', 'Ichor', 'Build a pump on a blue well. Strong units and upgrades need it.'],
    ['grow', 'Grow', 'Workers dig cinder by themselves. A second core at another field brings more.'],
    ['win', 'Win', 'Destroy every enemy core before you lose yours.'],
  ]],
];

/** The whole guide, with what beats what shown in one faction's own units. */
export function guide(f: FactionId): HTMLElement[] {
  const us = unitsOf(f).filter(u => u.role !== 'worker');
  const picture = (id: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 96 54'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'pic'); s.innerHTML = PIC[id]; return s; };
  const page = ([title, list]: (typeof PAGES)[number]) => el('section', {}, el('h3', {}, title), el('ul', {}, ...list.map(([id, name, text]) => el('li', {}, picture(id), el('b', {}, name), el('p', {}, text)))));
  const beats = el('section', {}, el('h3', {}, 'What beats what'), el('p', { class: 'say' }, 'In a match, a green edge on a Train card means it beats what you have seen.'),
    el('ul', { class: 'beats' }, ...us.map(u => {
      const foes = us.filter(v => STRONG_VS[u.role].includes(v.role));
      return el('li', {}, el('img', { src: icon(u.id), alt: '' }), el('span', {}, el('b', {}, ROLE_NAME[u.role]), el('small', {}, u.name)), glyph('next'), ...foes.map(v => el('span', { class: 'foes' }, el('img', { src: icon(v.id, true), alt: '' }), el('small', {}, ROLE_NAME[v.role]))));
    })));
  return [...PAGES.slice(0, 2).map(page), beats, page(PAGES[2])];
}
