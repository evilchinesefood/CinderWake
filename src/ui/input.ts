// Turns fingers into intentions. Knows nothing about the game rules.
export interface InputHandler {
  tap(x: number, y: number, double: boolean): void;
  pan(dx: number, dy: number): void;
  zoom(factor: number, x: number, y: number): void;
  box(x0: number, y0: number, x1: number, y1: number, done: boolean): void;
  boxCancel(): void;
  /** Return true to take over this one-finger drag, for example to move a building ghost. */
  grab(x: number, y: number): boolean;
  drag(x: number, y: number): void;
  command(x: number, y: number): void;
}
const SLOP = 10, HOLD = 240;
/** Two taps closer together than this, in milliseconds, count as one double tap. */
export const DOUBLE = 320;

export function attachInput(el: HTMLElement, h: InputHandler): () => void {
  const pts = new Map<number, { x: number; y: number }>();
  let mode: 'none' | 'wait' | 'pan' | 'box' | 'pinch' | 'grab' = 'none';
  let sx = 0, sy = 0, lx = 0, ly = 0, t0 = 0, timer = 0, gap = 0, lastTap = { t: 0, x: 0, y: 0 };
  let vx = 0, vy = 0, lastMove = 0, glide = 0;
  const pos = (e: PointerEvent | WheelEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pair = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

  const down = (e: PointerEvent) => {
    e.preventDefault();
    cancelAnimationFrame(glide);
    const p = pos(e);
    if (e.pointerType === 'mouse' && e.button === 2) { h.command(p.x, p.y); return; }
    if (e.button) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events have no capture */ }
    pts.set(e.pointerId, p);
    clearTimeout(timer);
    if (pts.size === 1) {
      sx = lx = p.x; sy = ly = p.y; t0 = e.timeStamp; vx = vy = 0;
      if (h.grab(p.x, p.y)) { mode = 'grab'; return; }
      mode = 'wait';
      timer = window.setTimeout(() => {
        if (mode !== 'wait') return;
        mode = 'box'; navigator.vibrate?.(12); h.box(sx, sy, lx, ly, false);
      }, HOLD);
    } else if (pts.size === 2) {
      if (mode === 'box') h.boxCancel();
      mode = 'pinch'; const q = pair(); gap = q.d; lx = q.x; ly = q.y;
    }
  };
  const move = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    const p = pos(e); pts.set(e.pointerId, p);
    if (mode === 'pinch' && pts.size >= 2) {
      const q = pair(); h.pan(q.x - lx, q.y - ly); if (gap > 0) h.zoom(q.d / gap, q.x, q.y);
      gap = q.d; lx = q.x; ly = q.y; return;
    }
    // On a slow frame the hold timer can beat a finger that was already moving. The event's own clock settles it.
    if (mode === 'box' && e.timeStamp - t0 < HOLD) { h.boxCancel(); mode = 'wait'; }
    if (mode === 'wait') {
      const d = Math.hypot(p.x - sx, p.y - sy); if (d <= SLOP) return;
      // Everything past the dead zone counts, or a quick swipe on a slow frame would lose its start.
      clearTimeout(timer); mode = 'pan'; h.pan((p.x - sx) * (1 - SLOP / d), (p.y - sy) * (1 - SLOP / d)); lx = p.x; ly = p.y; lastMove = e.timeStamp;
      return;
    }
    if (mode === 'pan') {
      const dt = Math.max(1, e.timeStamp - lastMove); lastMove = e.timeStamp;
      vx = vx * 0.6 + ((p.x - lx) / dt) * 0.4; vy = vy * 0.6 + ((p.y - ly) / dt) * 0.4;
      h.pan(p.x - lx, p.y - ly);
    } else if (mode === 'box') h.box(sx, sy, p.x, p.y, false);
    else if (mode === 'grab') h.drag(p.x, p.y);
    lx = p.x; ly = p.y;
  };
  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return;
    clearTimeout(timer);
    const cancelled = e.type === 'pointercancel';
    if (mode === 'pinch') { if (!pts.size) mode = 'none'; return; }
    if (mode === 'box' && e.timeStamp - t0 < HOLD) { h.boxCancel(); mode = 'wait'; }
    if (mode === 'wait' && !cancelled) {
      const now = e.timeStamp, dbl = now - lastTap.t < DOUBLE && Math.hypot(sx - lastTap.x, sy - lastTap.y) < 30;
      lastTap = { t: dbl ? 0 : now, x: sx, y: sy };
      h.tap(sx, sy, dbl);
    } else if (mode === 'box') { if (cancelled) h.boxCancel(); else h.box(sx, sy, lx, ly, true); }
    else if (mode === 'pan' && e.timeStamp - lastMove < 60) {
      let t = performance.now();
      const run = (n: number) => { const dt = Math.min(40, n - t); t = n; h.pan(vx * dt, vy * dt); const k = Math.pow(0.993, dt); vx *= k; vy *= k; if (Math.hypot(vx, vy) > 0.02) glide = requestAnimationFrame(run); };
      glide = requestAnimationFrame(run);
    }
    mode = 'none';
  };
  const wheel = (e: WheelEvent) => { e.preventDefault(); const p = pos(e); h.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y); };
  const stop = (e: Event) => e.preventDefault();
  const on: [string, EventListener][] = [
    ['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', up as EventListener],
    ['pointercancel', up as EventListener], ['wheel', wheel as EventListener], ['contextmenu', stop],
    // iOS Safari still runs its own gestures unless these are stopped.
    ['touchstart', stop], ['gesturestart', stop],
  ];
  for (const [n, f] of on) el.addEventListener(n, f, { passive: false });
  return () => { clearTimeout(timer); cancelAnimationFrame(glide); for (const [n, f] of on) el.removeEventListener(n, f); };
}
