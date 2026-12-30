// Full screen, wherever the browser allows it, and putting the game on the phone's own home screen.
// The full screen choice is remembered and picked up again at the next match.
import { store } from './dom.ts';

// Older Safari, including on iPad, only knows the prefixed names.
type Doc = Document & { webkitFullscreenElement?: Element; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type Root = HTMLElement & { webkitRequestFullscreen?: () => void };
const doc = document as Doc, root = document.documentElement as Root;
// Limit extra rendering to the space outside the visible game on iOS.
if (CSS.supports('-webkit-touch-callout', 'none')) {
  const measure = () => root.style.setProperty('--screen-height', screen.height + 'px');
  measure();
  addEventListener('resize', measure);
}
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
export const full = {
  /** False when opened from its own icon, where there is nothing left to hide. */
  needed: () => !installed(),
  on: isFull,
  /** Switches it. Where the browser refuses, returns what to do instead. */
  async toggle(): Promise<string | null> {
    if (isFull()) { store.set('full', false); if (doc.exitFullscreen) await doc.exitFullscreen(); else doc.webkitExitFullscreen?.(); return null; }
    if (allowed() && await enter()) { store.set('full', true); return null; }
    return why();
  },
  /** Calls `say` whenever it changes, for as long as `e` is on the page. */
  watch(e: HTMLElement, say: () => void) {
    const names = ['fullscreenchange', 'webkitfullscreenchange'], on = () => { if (e.isConnected) say(); else for (const n of names) document.removeEventListener(n, on); };
    for (const n of names) document.addEventListener(n, on);
  },
};

/** Android and desktop browsers hand over an offer to install, which can only be used from a tap. */
interface Offer extends Event { prompt(): Promise<unknown> }
let offer: Offer | null = null, told: (() => void) | null = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as Offer; told?.(); });
addEventListener('appinstalled', () => { offer = null; told?.(); });
export const install = {
  /** True where the game can be given its own icon: the browser offers it, or it is Safari on iPhone. */
  ready: () => !installed() && (!!offer || (/iPhone|iPod/.test(navigator.userAgent) && window.top === window)),
  changed(fn: () => void) { told = fn; },
  /** Shows the browser's own question, or returns the steps where there is none. */
  async ask(): Promise<string | null> {
    if (!offer) return 'Tap Share in Safari, then Add to Home Screen. Open the game from its new icon and it fills the screen.';
    const o = offer; offer = null; await o.prompt().catch(() => {}); told?.(); return null;
  },
};
