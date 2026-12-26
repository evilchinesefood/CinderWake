import '@fontsource/saira-condensed/latin-500.css';
import '@fontsource/saira-condensed/latin-700.css';
import './style.css';
import { ambience, music, unlock } from './ui/audio.ts';
import { el } from './ui/dom.ts';
import { AI } from './sim/ai.ts';
import { BUILDINGS, UNITS } from './sim/data.ts';
import { Game } from './ui/game.ts';
import type { MatchSetup } from './ui/game.ts';
import { forget, reopen } from './ui/keep.ts';
import type { Kept } from './ui/keep.ts';
import { keepFull } from './ui/screen.ts';
import { prepareGraphics, resolve, showMenu, showResult } from './ui/menu.ts';
import { choice } from './ui/settings.ts';

const host = document.getElementById('app')!;
let game: Game | null = null;

const menu = (page: 'home' | 'setup' | 'help') => { music(choice.mine); showMenu(host, start, resume, page); };
/** Carries on the saved match. */
function resume() { const k = reopen(); if (k) start(k.setup, k); else menu('home'); }
function start(s: MatchSetup, from?: Kept) {
  unlock(); keepFull();
  try { prepareGraphics(); game = new Game(host, s, r => {
    if (!r) { game?.destroy(); game = null; menu('home'); return; }
    ambience(false);
    const close = () => { game?.destroy(); game = null; };
    showResult(host, r, () => { close(); start(resolve()); }, () => { close(); menu('setup'); });
  }, from); } catch (e) {
    console.error(e); host.replaceChildren(el('div', { class: 'veil' }, el('div', { class: 'panel' }, el('h2', {}, 'No 3D graphics'), el('p', {}, 'Cinderwake needs WebGL 2, which this browser has turned off or does not support. Try updating the browser, or open the game in another one.'), el('button', { type: 'button', onclick: () => { location.reload(); } }, 'Try again'))));
    return;
  }
  // Only once the new match is really there does the one that was waiting go.
  if (!from) forget();
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { game, defs: { UNITS, BUILDINGS }, AI });
}
// The phone's own menu on the app icon can open a page directly.
const wish = new URLSearchParams(location.search).get('go');
menu(wish === 'setup' || wish === 'help' ? wish : 'home');
// Which of the two counts as a touch for sound depends on the browser.
addEventListener('pointerdown', unlock); addEventListener('pointerup', unlock);
// Stop iOS from zooming the page when buttons are tapped quickly.
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());

if (!__SINGLE__ && import.meta.env.PROD && 'serviceWorker' in navigator)
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* still playable online */ }); });
