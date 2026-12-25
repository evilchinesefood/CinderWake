import '@fontsource/saira-condensed/latin-500.css';
import '@fontsource/saira-condensed/latin-700.css';
import './style.css';
import { ambience, unlock } from './ui/audio.ts';
import { Game } from './ui/game.ts';
import type { MatchSetup } from './ui/game.ts';
import { resolve, showMenu, showResult } from './ui/menu.ts';

const host = document.getElementById('app')!;
let game: Game | null = null;

function start(s: MatchSetup) {
  unlock();
  game = new Game(host, s, r => {
    if (!r) { game?.destroy(); game = null; showMenu(host, start, 'setup'); return; }
    ambience(false);
    const close = () => { game?.destroy(); game = null; };
    showResult(host, r, () => { close(); start(resolve()); }, () => { close(); showMenu(host, start, 'setup'); });
  });
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { game });
}
showMenu(host, start);
addEventListener('pointerdown', unlock);
// Stop iOS from zooming the page when buttons are tapped quickly.
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());

if (!__SINGLE__ && import.meta.env.PROD && 'serviceWorker' in navigator)
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* still playable online */ }); });
