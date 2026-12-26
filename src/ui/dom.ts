type Kid = Node | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = String(v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style' || k.includes('-') || k === 'role') e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
/** Dragging out of a button. Positions are in page pixels. */
export interface Drag { /** Return false to refuse. */ start(): boolean; move(x: number, y: number): void; end(drop: boolean): void }
const PULL = 14;
/** Tap, long-press and, if asked for, drag on one button. */
export function press(e: HTMLElement, tap: () => void, hold?: () => void, release?: () => void, drag?: Drag) {
  let timer = 0, held = false, id = -1, x = 0, y = 0, pull = false, moved = false;
  e.addEventListener('pointerdown', v => {
    if (drag && id >= 0) return; held = moved = false;
    // Where a drag may still follow, a long press only counts once the finger lifts.
    if (hold) timer = window.setTimeout(() => { held = true; if (drag) navigator.vibrate?.(8); else hold(); }, 380);
    if (drag && id < 0 && !v.button) { id = v.pointerId; x = v.clientX; y = v.clientY; try { e.setPointerCapture(id); } catch { /* synthetic events have no capture */ } }
  });
  const end = () => { clearTimeout(timer); if (held) release?.(); };
  const drop = (v: PointerEvent, ok: boolean) => { if (v.pointerId !== id) return; id = -1; if (pull) { pull = false; if (ok) drag!.move(v.clientX, v.clientY); drag!.end(ok); } };
  if (drag) e.addEventListener('pointermove', v => {
    if (v.pointerId !== id) return;
    if (!moved && Math.hypot(v.clientX - x, v.clientY - y) > PULL) { moved = true; held = false; clearTimeout(timer); pull = drag.start(); }
    if (pull) drag.move(v.clientX, v.clientY);
  });
  e.addEventListener('pointerup', v => { if (drag && held && v.pointerId === id) hold?.(); end(); drop(v, true); }); e.addEventListener('pointercancel', v => { end(); drop(v, false); }); e.addEventListener('pointerleave', end);
  e.addEventListener('click', () => { if (held || moved) { held = moved = false; return; } tap(); });
  e.addEventListener('contextmenu', v => v.preventDefault());
}
/** Seconds as minutes and seconds. */
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const SVG: Record<string, string> = {
  // Corners around a group: take everyone.
  all: '<path d="M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3"/><circle cx="12" cy="8.8" r="1.9"/><circle cx="8.4" cy="14.8" r="1.9"/><circle cx="15.6" cy="14.8" r="1.9"/>',
  attack: '<circle cx="12" cy="12" r="6"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  hold: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  retreat: '<path d="M10 5l-6 6 6 6M4 11h10a6 6 0 016 6v2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M4 12l6 6L20 6"/>',
  army: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>',
  train: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-5 3-7 7-7s7 2 7 7M19 4v7M15.5 7.5h7"/>',
  build: '<path d="M13.2 10.8L5.6 18.4a1.9 1.9 0 002.7 2.7l7.6-7.6M9.5 6.5C11.5 3.5 15 3 17 4.5l-1.5 2 4.8 4.8-3 3-6.8-6.8z"/>',
  repeat: '<path d="M4 11V9a4 4 0 014-4h11M16 2l3 3-3 3M20 13v2a4 4 0 01-4 4H5M8 22l-3-3 3-3"/>',
  up: '<path d="M5 13l7-7 7 7M5 20l7-7 7 7"/>', home: '<path d="M3 12l9-8 9 8M6 10v10h12V10M10 20v-6h4v6"/>', back: '<path d="M14 5l-7 7 7 7"/>', next: '<path d="M10 5l7 7-7 7"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', plus: '<path d="M12 5v14M5 12h14"/>', swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>', any: '<path d="M8.5 9a3.5 3.5 0 116 2.5c-1.2 1-2.5 1.7-2.5 3.5M12 19v.01"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>', mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
  grow: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>', shrink: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.7a2.6 2.6 0 114.2 2c-.9.7-1.7 1.2-1.7 2.3M12 16.8v.01"/>', flag: '<path d="M6 21V4M6 4.5c4-2.5 7 2.5 12 0v9c-5 2.5-8-2.5-12 0"/>',
  note: '<path d="M9 18V5.5l10-2v12.5"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  medal: '<circle cx="12" cy="15" r="6"/><path d="M8.5 10L5 3h5l2 4 2-4h5l-3.5 7M12 12.5l.9 1.7 1.9.3-1.4 1.3.3 1.9-1.7-.9-1.7.9.3-1.9-1.4-1.3 1.9-.3z"/>',
  // Pictures on the medals.
  spark: '<path d="M12 3c1 4 5 5.5 5 10.5a5 5 0 01-10 0c0-2 1-3 2-4 .3 1.5 1 2 1.7 2C10.5 9 10.5 6 12 3z"/>', root: '<path d="M12 3v7M12 10c-1 4-6 3-7 9M12 10c1 4 6 3 7 9M12 10v10M8.5 14.5c-2 .5-3.5 0-4.5-1M15.5 14.5c2 .5 3.5 0 4.5-1"/>',
  gem: '<path d="M12 2.5l5 7-5 12-5-12zM7 9.5h10"/>', peak: '<path d="M2.5 19.5L9 7l3.5 6 2.5-4 6.5 10.5zM7 11l2 1.5 2-1.5"/>', crown: '<path d="M4 18.5L3 7l5 4 4-6.5L16 11l5-4-1 11.5z"/>', bolt: '<path d="M13.5 2.5L5 13.5h6l-1 8 8.5-11h-6z"/>',
  storm: '<path d="M6.5 14.5a4 4 0 01.5-8 5 5 0 019.5 1.3 3.4 3.4 0 01.5 6.7M9 17l-1.5 4M13 14.5L11.5 18h2.5L12.5 21.5M17 17l-1.5 4"/>', chain: '<path d="M10 8L8 6a3.5 3.5 0 00-5 5l3 3a3.5 3.5 0 005 0M14 16l2 2a3.5 3.5 0 005-5l-3-3a3.5 3.5 0 00-5 0M9.5 14.5l5-5"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8v6M9 11h6"/>',
};
export function glyph(name: string): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = SVG[name];
  return s;
}
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('cinderwake.' + k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } },
  /** Says whether it was kept. */
  set(k: string, v: unknown): boolean { try { localStorage.setItem('cinderwake.' + k, JSON.stringify(v)); return true; } catch { return false; /* private mode, or full */ } },
  drop(k: string) { try { localStorage.removeItem('cinderwake.' + k); } catch { /* private mode */ } },
};
