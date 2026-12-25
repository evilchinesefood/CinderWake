// Full screen, wherever the browser allows it. The choice is remembered and picked up again at the next match.
import { play } from './audio.ts';
import { el, store } from './dom.ts';

// Older Safari, including on iPad, only knows the prefixed names.
type Doc = Document & { webkitFullscreenElement?: Element; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type Root = HTMLElement & { webkitRequestFullscreen?: () => void };
const doc = document as Doc, root = document.documentElement as Root;
const isFull = () => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
const allowed = () => !!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled) && !!(root.requestFullscreen ?? root.webkitRequestFullscreen);
/** Opened from the home screen icon, so there is no browser around the game to hide. */
const installed = () => matchMedia('(display-mode: fullscreen),(display-mode: standalone)').matches && !isFull() || (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function enter(): Promise<boolean> {
  try { if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' }); else root.webkitRequestFullscreen!(); return true; } catch { return false; }
}
/** Browsers only allow this straight after a tap, so call it from one. */
export function keepFull() { if (store.get('full', false) && allowed() && !isFull() && !installed()) void enter(); }

function why(): string {
  const phone = /iPhone|iPod/.test(navigator.userAgent), framed = window.top !== window;
  if (phone && framed) return 'iPhone only lets a web game fill the screen from its own home screen icon, and this shared page cannot make one.';
  if (phone) return 'On iPhone, tap Share in Safari, then Add to Home Screen. Open the game from its new icon and it fills the screen.';
  if (framed) return 'The page this game is shown in does not allow full screen.';
  return 'This browser does not allow full screen. Try adding the game to your home screen.';
}
/** A full screen button, and a line of help shown only where the browser refuses. Empty when already installed. */
export function fullScreen(): HTMLElement[] {
  if (installed()) return [];
  const help = el('p', { class: 'fullhelp', role: 'status', hidden: true });
  const say = () => { b.textContent = isFull() ? 'Exit full screen' : 'Full screen'; };
  const b = el('button', { type: 'button', onclick: async () => {
    play('tap');
    if (isFull()) { store.set('full', false); if (doc.exitFullscreen) await doc.exitFullscreen(); else doc.webkitExitFullscreen?.(); return; }
    if (allowed() && await enter()) { store.set('full', true); help.hidden = true; } else { help.textContent = why(); help.hidden = false; }
  } });
  const watch = () => { if (b.isConnected) say(); else for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.removeEventListener(n, watch); };
  for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, watch);
  say(); return [b, help];
}
