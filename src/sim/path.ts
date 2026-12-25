/** Flow-field pathing: one field per destination, shared by every unit heading there. */
const INF = 0x3fffffff;
const NB: [number, number, number][] = [
  [1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14],
];

export class PathGrid {
  w: number; h: number;
  blocked: Uint8Array;
  private near: Uint8Array;
  private cache = new Map<string, Int32Array>();

  constructor(w: number, h: number, wall: Uint8Array) {
    this.w = w; this.h = h;
    this.blocked = wall.slice();
    this.near = new Uint8Array(w * h);
    this.refresh();
  }
  /** Call after editing `blocked`. */
  refresh() {
    this.cache.clear();
    const { w, h } = this;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0;
      for (const [dx, dy] of NB) if (this.isBlocked(x + dx, y + dy)) { n = 1; break; }
      this.near[y * w + x] = n;
    }
  }
  isBlocked(x: number, y: number) {
    return x < 0 || y < 0 || x >= this.w || y >= this.h || this.blocked[y * this.w + x] !== 0;
  }
  blockedAt(x: number, y: number) { return this.isBlocked(Math.floor(x), Math.floor(y)); }

  /** Closest open cell to a point, as a cell center. */
  nearestFree(x: number, y: number): [number, number] {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (!this.isBlocked(cx, cy)) return [x, y];
    let best: [number, number] = [x, y], bd = Infinity;
    for (let r = 1; r < Math.max(this.w, this.h); r++) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || this.isBlocked(cx + i, cy + j)) continue;
        const px = cx + i + 0.5, py = cy + j + 0.5, d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bd) { bd = d; best = [px, py]; }
      }
      if (bd < Infinity) return best;
    }
    return best;
  }

  /** Cost-to-reach field for a rectangle of goal cells. Goal cells may themselves be blocked. */
  field(cx: number, cy: number, size = 1): Int32Array {
    const key = `${cx},${cy},${size}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const { w, h } = this;
    const cost = new Int32Array(w * h).fill(INF);
    // Dial's algorithm: step costs are at most 14 + 8, so 32 rotating buckets are enough.
    const buckets: number[][] = Array.from({ length: 32 }, () => []);
    let pending = 0;
    for (let y = cy; y < cy + size; y++) for (let x = cx; x < cx + size; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      cost[y * w + x] = 0; buckets[0].push(y * w + x); pending++;
    }
    for (let d = 0; pending > 0; d++) {
      const q = buckets[d & 31];
      for (let k = 0; k < q.length; k++) {
        const i = q[k]; pending--;
        if (cost[i] !== d) continue;
        const x = i % w, y = (i / w) | 0;
        for (const [dx, dy, c] of NB) {
          const nx = x + dx, ny = y + dy;
          if (this.isBlocked(nx, ny)) continue;
          if (dx && dy && (this.isBlocked(x + dx, y) || this.isBlocked(x, y + dy))) continue;
          const ni = ny * w + nx, nc = d + c + (this.near[ni] ? 8 : 0);
          if (nc < cost[ni]) { cost[ni] = nc; buckets[nc & 31].push(ni); pending++; }
        }
      }
      q.length = 0;
    }
    if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, cost);
    return cost;
  }

  /** True if a straight walk between two points crosses no blocked cell. */
  clear(x0: number, y0: number, x1: number, y1: number): boolean {
    const dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
    const n = Math.ceil(len / 0.4);
    if (n === 0) return true;
    const ox = (-dy / len) * 0.3, oy = (dx / len) * 0.3;
    for (let i = 1; i <= n; i++) {
      const x = x0 + (dx * i) / n, y = y0 + (dy * i) / n;
      if (this.blockedAt(x + ox, y + oy) || this.blockedAt(x - ox, y - oy)) return false;
    }
    return true;
  }

  /** Next point to walk toward when following a field, looking a few cells ahead. */
  next(f: Int32Array, x: number, y: number): [number, number] | null {
    let cx = Math.floor(x), cy = Math.floor(y), out: [number, number] | null = null;
    for (let s = 0; s < 5; s++) {
      let bc = f[cy * this.w + cx], bx = -1, by = -1;
      for (const [dx, dy] of NB) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        if (dx && dy && (this.isBlocked(cx + dx, cy) || this.isBlocked(cx, cy + dy))) continue;
        const c = f[ny * this.w + nx];
        if (c < bc) { bc = c; bx = nx; by = ny; }
      }
      if (bx < 0) break;
      const px = bx + 0.5, py = by + 0.5;
      if (s > 0 && !this.clear(x, y, px, py)) break;
      out = [px, py]; cx = bx; cy = by;
      if (bc === 0) break;
    }
    return out;
  }
  reachable(f: Int32Array, x: number, y: number) { return f[Math.floor(y) * this.w + Math.floor(x)] < INF; }
}
