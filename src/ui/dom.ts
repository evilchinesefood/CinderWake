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
const SVG: Record<string, string> = {
  all: '<circle cx="12" cy="7" r="3"/><circle cx="5.5" cy="15" r="3"/><circle cx="18.5" cy="15" r="3"/>',
  attack: '<circle cx="12" cy="12" r="6"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  hold: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  retreat: '<path d="M10 5l-6 6 6 6M4 11h10a6 6 0 016 6v2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M4 12l6 6L20 6"/>',
  train: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>',
  build: '<path d="M4 20h16M6 20V10l6-5 6 5v10M10 20v-5h4v5"/>',
  repeat: '<path d="M4 11V9a4 4 0 014-4h11M16 2l3 3-3 3M20 13v2a4 4 0 01-4 4H5M8 22l-3-3 3-3"/>',
  up: '<path d="M5 13l7-7 7 7M5 20l7-7 7 7"/>', home: '<path d="M12 4v3M12 17v3M4 12h3M17 12h3"/><rect x="8" y="8" width="8" height="8" rx="1.5"/>', back: '<path d="M14 5l-7 7 7 7"/>',
};
export function glyph(name: string): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = SVG[name];
  return s;
}
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('cinderwake.' + k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('cinderwake.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
