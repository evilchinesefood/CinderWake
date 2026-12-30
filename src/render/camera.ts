// A tilted view over a flat battlefield. Map x is screen right, map y runs toward the viewer.
// From afar it looks steeply down, like a map. Zooming in lowers it toward the horizon, so a fight up close fills the view.
const RAD = Math.PI / 180, HIGH = 54 * RAD, LOW = 35 * RAD, FOV = 28 * RAD, HALF = Math.tan(FOV / 2);
/** Tiles across the short side of the screen where the view starts to lower, and where it is as low as it goes. */
const FROM = 10.4, TO = 5;
export const VIEW = { fov: FOV / RAD };

export class Camera {
  /** The map spot in the middle of the screen, and how many pixels one tile covers there. */
  x = 0; y = 0; zoom = 30; vw = 1; vh = 1; mapW = 1; mapH = 1;
  /** Screen space covered by the interface at the top and bottom, in pixels. */
  top = 0; bottom = 0;
  private goal: { x: number; y: number } | null = null;
  resize(w: number, h: number) { this.vw = w; this.vh = h; this.clamp(); }
  get minZoom() { return Math.max(14, Math.min(this.vw / (this.mapW + 4), this.vh / Math.sin(HIGH) / (this.mapH + 4))); }
  /** Big screens may go closer, so they reach the low view too. */
  get maxZoom() { return Math.max(84, Math.min(this.vw, this.vh) / 6); }
  /** How far the view has lowered: 0 from afar, 1 as close as a phone goes. */
  get low() { const k = Math.max(0, Math.min(1, (FROM - Math.min(this.vw, this.vh) / this.zoom) / (FROM - TO))); return k * k * (3 - 2 * k); }
  /** Angle between the view and the ground. */
  get tilt() { return HIGH + (LOW - HIGH) * this.low; }
  get sin() { return Math.sin(this.tilt); }
  get cos() { return Math.cos(this.tilt); }
  /** Distance from the eye to the spot it looks at. */
  get dist() { return this.vh / 2 / HALF / this.zoom; }
  clamp() {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom));
    // Any spot on the map may be centered. The ground carries on past the edge.
    this.x = Math.max(0, Math.min(this.mapW, this.x));
    const s = this.shift(); this.y = Math.max(0, Math.min(this.mapH, this.y - s)) + s;
  }
  /** How far the camera sits from its subject, so the subject lands in the middle of the uncovered part of the screen. */
  private shift() { return this.y - this.toWorld(this.vw / 2, (this.top + this.vh - this.bottom) / 2)[1]; }
  /** Center a spot in the part of the screen the interface leaves clear. */
  look(x: number, y: number, glide = false) {
    if (glide) { this.goal = { x, y }; return; }
    this.clamp(); this.goal = null; this.x = x; this.y = y + this.shift(); this.clamp();
  }
  stop() { this.goal = null; }
  /** The spot `look` would need to bring this view back. */
  spot(): [number, number] { return [this.x, this.y - this.shift()]; }
  pan(dx: number, dy: number) { this.stop(); this.x -= dx / this.zoom; this.y -= dy / (this.zoom * this.sin); this.clamp(); }
  step(dt: number) {
    if (!this.goal) return;
    const { x, y } = this.goal, ox = this.x, oy = this.y, k = 1 - Math.exp(-dt * 11);
    this.x += (x - this.x) * k; this.y += (y + this.shift() - this.y) * k; this.clamp();
    if (Math.abs(this.x - ox) + Math.abs(this.y - oy) < 0.004) this.goal = null;
  }
  /** Map spot under a screen point, at height `h` above the ground. */
  toWorld(sx: number, sy: number, h = 0): [number, number] {
    const S = this.sin, C = this.cos, f = this.vh / 2 / HALF, a = (sx - this.vw / 2) / f, b = (this.vh / 2 - sy) / f, d = this.dist, t = (h - S * d) / (b * C - S);
    return [this.x + a * t, this.y + C * d + (-C - b * S) * t];
  }
  toScreen(x: number, y: number, h = 0): [number, number] {
    const S = this.sin, C = this.cos, f = this.vh / 2 / HALF, dz = y - this.y, k = f / (this.dist - h * S - dz * C);
    return [this.vw / 2 + (x - this.x) * k, this.vh / 2 - (h * C - dz * S) * k];
  }
  /** Map rectangle that holds everything on screen. */
  bounds(pad: number, drawHeight = this.vh): [number, number, number, number] {
    const [x0, y0] = this.toWorld(0, 0), [x1] = this.toWorld(this.vw, 0), [, y1] = this.toWorld(0, drawHeight);
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad * 1.6];
  }
}
