import { BUILDINGS } from '../sim/data.ts';
import type { BuildingDef } from '../sim/data.ts';
import { isAir } from '../sim/world.ts';
import type { Building, Team, Unit, World } from '../sim/world.ts';
import { Fx } from './fx.ts';
import { factionColor, rgba, sprite } from './sprites.ts';

export const FRIEND = '#5ce1ff', FOE = '#ff4d5e', ORE = '#ff7a3d', ICHOR = '#5b8cff';
export interface Ghost { def: BuildingDef; cx: number; cy: number; ok: boolean }
export interface ViewState {
  me: Team; selected: Set<number>; ghost: Ghost | null;
  box: { x0: number; y0: number; x1: number; y1: number } | null;
}

/** Rocky border drawn past the playable area, in tiles. It lets any spot on the map be centered. */
const RIM = 14;

export class Camera {
  x = 0; y = 0; zoom = 30; vw = 1; vh = 1; mapW = 1; mapH = 1;
  /** Screen space covered by the interface at the top and bottom, in pixels. */
  top = 0; bottom = 0;
  private goal: { x: number; y: number } | null = null;
  resize(w: number, h: number) { this.vw = w; this.vh = h; this.clamp(); }
  get minZoom() { return Math.max(12, Math.min(this.vw / (this.mapW + 4), this.vh / (this.mapH + 4))); }
  clamp() {
    this.zoom = Math.max(this.minZoom, Math.min(74, this.zoom));
    const hold = (v: number, size: number, half: number) => { const m = Math.min(size / 2, Math.max(0, half - RIM + 1)); return Math.max(m, Math.min(size - m, v)); };
    const shift = this.shift();
    this.x = hold(this.x, this.mapW, this.vw / this.zoom / 2);
    this.y = hold(this.y - shift, this.mapH, this.vh / this.zoom / 2) + shift;
  }
  /** How far the camera sits from its subject, so the subject lands in the uncovered part of the screen. */
  private shift() { return (this.bottom - this.top) / 2 / this.zoom; }
  /** Center a spot in the part of the screen the interface leaves clear. */
  look(x: number, y: number, glide = false) {
    if (glide) { this.goal = { x, y }; return; }
    this.goal = null; this.x = x; this.y = y + this.shift(); this.clamp();
  }
  stop() { this.goal = null; }
  step(dt: number) {
    if (!this.goal) return;
    const { x, y } = this.goal, ox = this.x, oy = this.y, k = 1 - Math.exp(-dt * 11);
    this.x += (x - this.x) * k; this.y += (y + this.shift() - this.y) * k; this.clamp();
    if (Math.abs(this.x - ox) + Math.abs(this.y - oy) < 0.004) this.goal = null;
  }
  toWorld(sx: number, sy: number): [number, number] { return [(sx - this.vw / 2) / this.zoom + this.x, (sy - this.vh / 2) / this.zoom + this.y]; }
  toScreen(x: number, y: number): [number, number] { return [(x - this.x) * this.zoom + this.vw / 2, (y - this.y) * this.zoom + this.vh / 2]; }
}

const BG = 22; // baked ground pixels per tile

export class Renderer {
  canvas: HTMLCanvasElement; c: CanvasRenderingContext2D; cam = new Camera(); fx = new Fx();
  world: World; view: ViewState; dpr = 1; time = 0;
  private ground: HTMLCanvasElement; private fog: HTMLCanvasElement; private fogPx: ImageData; private fogA: Float32Array;
  private mire: HTMLCanvasElement; private mireV = -1; private miniBase: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, world: World, view: ViewState) {
    this.canvas = canvas; this.c = canvas.getContext('2d', { alpha: false })!;
    this.world = world; this.view = view;
    const { w, h } = world.map;
    this.cam.mapW = w; this.cam.mapH = h;
    this.ground = this.bakeGround();
    this.fog = document.createElement('canvas'); this.fog.width = w + RIM * 2; this.fog.height = h + RIM * 2;
    this.fogPx = new ImageData(w + RIM * 2, h + RIM * 2); this.fogA = new Float32Array(w * h).fill(1);
    this.mire = document.createElement('canvas'); this.mire.width = w; this.mire.height = h;
    this.miniBase = document.createElement('canvas'); this.miniBase.width = w; this.miniBase.height = h;
    const mc = this.miniBase.getContext('2d')!;
    mc.fillStyle = '#10131f'; mc.fillRect(0, 0, w, h); mc.fillStyle = '#2f3654';
    for (let i = 0; i < w * h; i++) if (world.map.wall[i]) mc.fillRect(i % w, (i / w) | 0, 1, 1);
    this.resize();
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr);
    this.cam.resize(r.width, r.height);
  }
  /** Mirror matches recolor the other side so the armies stay easy to tell apart. */
  alt(team: Team) { return team !== this.view.me && this.world.teams[0].faction === this.world.teams[1].faction; }
  color(team: Team) { return factionColor(this.world.teams[team].faction, this.alt(team)); }

  private bakeGround(): HTMLCanvasElement {
    const { w: mw, h: mh } = this.world.map, w = mw + RIM * 2, h = mh + RIM * 2, g = document.createElement('canvas');
    g.width = w * BG; g.height = h * BG;
    const c = g.getContext('2d')!;
    c.fillStyle = '#0d101c'; c.fillRect(0, 0, g.width, g.height);
    // Cheap repeatable noise, so a map always looks the same.
    let s = w * 73 + h; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 170; i++) {
      const x = rnd() * g.width, y = rnd() * g.height, r = (2 + rnd() * 6) * BG, k = c.createRadialGradient(x, y, 0, x, y, r);
      k.addColorStop(0, i % 3 ? 'rgba(52,60,104,.17)' : 'rgba(96,44,60,.14)'); k.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = k; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.strokeStyle = 'rgba(120,140,210,.055)'; c.lineWidth = 1;
    for (let x = 0; x <= w; x += 2) { c.beginPath(); c.moveTo(x * BG, 0); c.lineTo(x * BG, g.height); c.stroke(); }
    for (let y = 0; y <= h; y += 2) { c.beginPath(); c.moveTo(0, y * BG); c.lineTo(g.width, y * BG); c.stroke(); }
    c.strokeStyle = 'rgba(255,120,70,.1)';
    for (let i = 0; i < 44; i++) {
      let x = rnd() * g.width, y = rnd() * g.height, a = rnd() * 6;
      c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 7; k++) { a += rnd() * 1.4 - 0.7; x += Math.cos(a) * BG * 0.8; y += Math.sin(a) * BG * 0.8; c.lineTo(x, y); }
      c.stroke();
    }
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(150,165,220,${rnd() * 0.2})`; c.fillRect(rnd() * g.width, rnd() * g.height, 2, 2); }
    // Walls: traced as smooth ellipses with a lit rim.
    const { walls } = this.world.map.def;
    const shapes = walls.flatMap(([x, y, rx, ry]) => [[x + RIM, y + RIM, rx, ry], [mw - x + RIM, mh - y + RIM, rx, ry]]);
    const trace = (grow: number) => { for (const [x, y, rx, ry] of shapes) { c.beginPath(); c.ellipse(x * BG, y * BG, (rx + grow) * BG, (ry + grow) * BG, 0, 0, 7); c.fill(); } border(grow); };
    // The same rock closes off the map: a rough ring just outside the playable area.
    const edge = (t: number) => 0.35 + 0.3 * Math.sin(t * 0.9) + 0.22 * Math.sin(t * 2.3 + 1);
    const border = (grow: number) => {
      c.beginPath(); c.rect(0, 0, g.width, g.height);
      const pt = (x: number, y: number) => c.lineTo(x * BG, y * BG), o = -grow;
      c.moveTo((RIM - edge(0) + o) * BG, (RIM - edge(0) + o) * BG);
      for (let y = 0; y <= mh; y += 0.5) pt(RIM - edge(y) - o, RIM + y);
      for (let x = 0; x <= mw; x += 0.5) pt(RIM + x, RIM + mh + edge(x + 40) + o);
      for (let y = mh; y >= 0; y -= 0.5) pt(RIM + mw + edge(y + 90) + o, RIM + y);
      for (let x = mw; x >= 0; x -= 0.5) pt(RIM + x, RIM - edge(x + 7) - o);
      c.fill('evenodd');
    };
    c.shadowColor = '#4a63d8'; c.shadowBlur = 16; c.fillStyle = '#5b72d6'; trace(0.05); c.shadowBlur = 0;
    c.fillStyle = '#141a30'; trace(-0.06); c.fillStyle = '#0d1122'; trace(-0.6); c.fillStyle = '#080a14'; trace(-1.2);
    return g;
  }

  private visible(x: number, y: number) { return this.world.teams[this.view.me].visible[this.world.cell(x, y)] !== 0; }

  consume(events: { k: string }[]) {
    for (const e of events as World['events']) {
      if (!('x' in e) && e.k !== 'shot') continue;
      if (e.k === 'alert' || e.k === 'launch') continue;
      const x = e.k === 'shot' ? e.x1 : e.x, y = e.k === 'shot' ? e.y1 : e.y;
      if (e.team !== this.view.me && !this.visible(x, y)) continue;
      this.fx.add(e, this.color(e.team));
    }
  }

  draw(alpha: number, dt: number) {
    const { c, cam, world: w, view } = this;
    this.time += dt; this.fx.step(dt); cam.step(dt);
    const z = cam.zoom * this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#05060b'; c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(z, 0, 0, z, this.canvas.width / 2 - cam.x * z, this.canvas.height / 2 - cam.y * z);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.ground, -RIM, -RIM, w.map.w + RIM * 2, w.map.h + RIM * 2);
    if (this.mireV !== w.mireVersion) this.bakeMire();
    if (w.teams.some(t => t.faction === 'bloom')) { c.globalAlpha = 0.9; c.drawImage(this.mire, 0, 0, w.map.w, w.map.h); c.globalAlpha = 1; }

    const [x0, y0] = cam.toWorld(0, 0), [x1, y1] = cam.toWorld(cam.vw, cam.vh);
    const on = (x: number, y: number, r: number) => x > x0 - r && x < x1 + r && y > y0 - r && y < y1 + r;
    const ex = w.teams[view.me].explored;
    for (const o of w.wells) if (on(o.x, o.y, 2) && ex[w.cell(o.x, o.y)] && !o.building) this.drawWell(o.x, o.y);
    for (const n of w.nodes) if (on(n.x, n.y, 1) && ex[w.cell(n.x, n.y)]) this.drawOre(n.x, n.y, 0.55 + 0.45 * (n.amount / n.max), n.id);
    for (const b of w.buildings) if (on(b.x, b.y, 3) && w.canSee(view.me, b)) this.drawBuilding(b);
    // Enemy buildings remembered from earlier scouting.
    for (const g of w.teams[view.me].seen.values()) {
      const b = w.byId.get(g.id);
      if (!on(g.x, g.y, 3) || (b && w.canSee(view.me, b))) continue;
      const s = sprite(g.def.id, this.alt((1 - view.me) as Team));
      c.globalAlpha = 0.45; c.drawImage(s.canvas, g.x - s.span / 2, g.y - s.span / 2, s.span, s.span); c.globalAlpha = 1;
    }
    const lerp = (u: Unit): [number, number] => [u.px + (u.x - u.px) * alpha, u.py + (u.y - u.py) * alpha];
    const seen = w.units.filter(u => w.canSee(view.me, u));
    this.drawOrders(lerp);
    for (const air of [false, true]) for (const u of seen) if (isAir(u) === air) { const [x, y] = lerp(u); if (on(x, y, 1.5)) this.drawUnit(u, x, y); }
    for (const p of w.shells) {
      const k = 1 - (p.t - alpha) / p.total, x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * 1.3;
      if (!this.visible(x, y) && p.team !== view.me) continue;
      c.fillStyle = rgba(this.color(p.team), 0.4); c.beginPath(); c.arc(x, y, 0.26, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 0.12, 0, 7); c.fill();
    }
    this.fx.draw(c);
    this.drawFog(dt);
    this.drawBars(seen, lerp);
    if (view.ghost) this.drawGhost();
    if (view.box) {
      const b = view.box, [ax, ay] = cam.toWorld(b.x0, b.y0), [bx, by] = cam.toWorld(b.x1, b.y1);
      c.fillStyle = rgba(FRIEND, 0.12); c.strokeStyle = FRIEND; c.lineWidth = 1.5 / cam.zoom;
      c.fillRect(ax, ay, bx - ax, by - ay); c.strokeRect(ax, ay, bx - ax, by - ay);
    }
  }

  private bakeMire() {
    const w = this.world, c = this.mire.getContext('2d')!, px = c.createImageData(w.map.w, w.map.h);
    this.mireV = w.mireVersion;
    for (const t of [0, 1] as Team[]) {
      if (w.teams[t].faction !== 'bloom') continue;
      const n = parseInt(this.color(t).slice(1), 16);
      w.mire[t].forEach((v, i) => { if (v) { px.data[i * 4] = (n >> 16) * 0.55; px.data[i * 4 + 1] = ((n >> 8) & 255) * 0.5; px.data[i * 4 + 2] = (n & 255) * 0.6 + 20; px.data[i * 4 + 3] = 62 + ((i * 7919) % 23); } });
    }
    c.putImageData(px, 0, 0);
  }
  private drawWell(x: number, y: number) {
    const { c } = this, p = 0.5 + 0.5 * Math.sin(this.time * 1.8 + x);
    c.lineWidth = 0.07;
    for (const [r, a] of [[0.9, 0.35], [0.6, 0.6], [0.3, 0.9]]) { c.strokeStyle = rgba(ICHOR, a); c.beginPath(); c.arc(x, y, r + p * 0.07, 0, 7); c.stroke(); }
    c.fillStyle = rgba(ICHOR, 0.22 + 0.15 * p); c.beginPath(); c.arc(x, y, 0.75, 0, 7); c.fill();
  }
  private drawOre(x: number, y: number, k: number, id: number) {
    const { c } = this;
    c.save(); c.translate(x, y); c.rotate((id * 1.7) % 6); c.scale(k, k);
    c.fillStyle = rgba(ORE, 0.16); c.beginPath(); c.arc(0, 0, 0.62, 0, 7); c.fill();
    c.strokeStyle = ORE; c.lineWidth = 0.06; c.fillStyle = '#3a160c';
    for (const p of [[-0.4, 0.2, -0.15, -0.42, 0.1, 0.25], [0, 0.32, 0.25, -0.2, 0.45, 0.28]]) { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.lineTo(p[4], p[5]); c.closePath(); c.fill(); c.stroke(); }
    c.restore();
  }
  private drawBuilding(b: Building) {
    const { c, view } = this, s = sprite(b.def.id, this.alt(b.team)), hs = b.def.size / 2;
    const tint = b.team === view.me ? FRIEND : FOE;
    c.fillStyle = rgba(tint, 0.06); c.fillRect(b.x - hs, b.y - hs, hs * 2, hs * 2);
    // Corner brackets mark whose building it is without relying on hull color.
    c.strokeStyle = rgba(tint, view.selected.has(b.id) ? 1 : 0.55); c.lineWidth = view.selected.has(b.id) ? 0.1 : 0.05;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = b.x + i * hs, y = b.y + j * hs;
      c.beginPath(); c.moveTo(x - i * 0.5, y); c.lineTo(x, y); c.lineTo(x, y - j * 0.5); c.stroke();
    }
    const turn = b.def.role === 'turret' && b.def.faction === 'compact' && b.target ? this.world.byId.get(b.target) : undefined;
    c.save(); c.translate(b.x, b.y);
    if (turn) c.rotate(Math.atan2(turn.y - b.y, turn.x - b.x));
    if (!b.done) c.globalAlpha = 0.25 + 0.5 * b.progress;
    else if (b.def.faction !== 'compact') { const p = 1 + 0.018 * Math.sin(this.time * 2 + b.id); c.scale(p, p); }
    c.drawImage(s.canvas, -s.span / 2, -s.span / 2, s.span, s.span);
    c.restore();
    if (!b.done) { c.strokeStyle = '#fff'; c.lineWidth = 0.09; c.beginPath(); c.arc(b.x, b.y, hs * 0.75, -Math.PI / 2, -Math.PI / 2 + b.progress * Math.PI * 2); c.stroke(); }
    if (view.selected.has(b.id) && b.rally) {
      c.setLineDash([0.25, 0.2]); c.strokeStyle = rgba(FRIEND, 0.7); c.lineWidth = 0.05;
      c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.rally[0], b.rally[1]); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.arc(b.rally[0], b.rally[1], 0.3, 0, 7); c.stroke();
    }
  }
  private drawUnit(u: Unit, x: number, y: number) {
    const { c, view } = this, s = sprite(u.def.id, this.alt(u.team)), mine = u.team === view.me, sel = view.selected.has(u.id);
    const r = u.def.radius, air = isAir(u);
    if (air) { c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(x + 0.12, y + 0.45, r * 0.9, r * 0.6, 0, 0, 7); c.fill(); y -= 0.18 + 0.05 * Math.sin(this.time * 2.4 + u.id); }
    c.beginPath(); c.arc(x, y, r * 1.12, 0, 7);
    c.fillStyle = rgba(mine ? FRIEND : FOE, sel ? 0.3 : 0.1); c.fill();
    c.strokeStyle = sel ? '#fff' : rgba(mine ? FRIEND : FOE, 0.5); c.lineWidth = sel ? 0.08 : 0.045; c.stroke();
    if (this.world.teams[u.team].faction === 'compact' && u.def.role !== 'worker' && u.still >= 30) {
      c.strokeStyle = rgba(this.color(u.team), 0.8); c.lineWidth = 0.07;
      const a = Math.atan2(u.dy, u.dx); c.beginPath(); c.arc(x, y, r * 1.4, a - 0.7, a + 0.7); c.stroke();
    }
    c.save(); c.translate(x, y); c.rotate(Math.atan2(u.dy, u.dx));
    c.drawImage(s.canvas, -s.span / 2, -s.span / 2, s.span, s.span);
    c.restore();
    if (u.carry) { c.fillStyle = ORE; c.beginPath(); c.arc(x - u.dx * 0.3, y - u.dy * 0.3, 0.12, 0, 7); c.fill(); }
  }
  private drawOrders(lerp: (u: Unit) => [number, number]) {
    const { c, world: w, view } = this;
    c.lineWidth = 0.035; c.setLineDash([0.2, 0.25]);
    for (const id of view.selected) {
      const u = w.byId.get(id);
      if (!u || u.kind !== 'unit') continue;
      const o = u.order; let to: [number, number] | null = null, col = FRIEND;
      if (o.t === 'move') { to = [o.gx, o.gy]; if (!o.run) col = '#ffd27a'; } else if (o.t === 'attack') { to = [o.lx, o.ly]; col = FOE; }
      if (!to) continue;
      const [x, y] = lerp(u);
      c.strokeStyle = rgba(col, 0.4); c.beginPath(); c.moveTo(x, y); c.lineTo(to[0], to[1]); c.stroke();
    }
    c.setLineDash([]);
  }
  private drawBars(seen: Unit[], lerp: (u: Unit) => [number, number]) {
    const { c, view, world: w } = this;
    const bar = (x: number, y: number, wd: number, k: number, mine: boolean) => {
      c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(x - wd / 2, y, wd, 0.14);
      c.fillStyle = !mine ? FOE : k > 0.5 ? '#6dff9e' : k > 0.25 ? '#ffd257' : '#ff8a4d';
      c.fillRect(x - wd / 2, y, wd * Math.max(0, Math.min(1, k)), 0.14);
    };
    for (const u of seen) if (u.hp < u.def.hp || view.selected.has(u.id)) { const [x, y] = lerp(u); bar(x, y - u.def.radius - (isAir(u) ? 0.55 : 0.35), Math.max(0.7, u.def.radius * 2), u.hp / u.def.hp, u.team === view.me); }
    for (const b of w.buildings) if ((b.hp < b.def.hp * 0.995 || view.selected.has(b.id)) && w.canSee(view.me, b)) bar(b.x, b.y - b.def.size / 2 - 0.3, b.def.size * 0.8, b.hp / b.def.hp, b.team === view.me);
    for (const b of w.buildings) if (b.team === view.me && b.queue.length) {
      const q = b.queue[0]; c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(b.x - b.def.size * 0.4, b.y + b.def.size / 2 + 0.1, b.def.size * 0.8, 0.12);
      c.fillStyle = '#fff'; c.fillRect(b.x - b.def.size * 0.4, b.y + b.def.size / 2 + 0.1, b.def.size * 0.8 * (1 - q.left / q.total), 0.12);
    }
  }
  private drawGhost() {
    const { c } = this, g = this.view.ghost!, s = sprite(g.def.id, false), x = g.cx + g.def.size / 2, y = g.cy + g.def.size / 2, col = g.ok ? '#6dff9e' : FOE;
    if (g.def.role === 'tap') for (const o of this.world.wells) if (!o.building && this.world.teams[this.view.me].explored[this.world.cell(o.x, o.y)]) { c.strokeStyle = '#fff'; c.lineWidth = 0.08; c.beginPath(); c.arc(o.x, o.y, 1.3 + 0.12 * Math.sin(this.time * 5), 0, 7); c.stroke(); }
    c.fillStyle = rgba(col, 0.25); c.fillRect(g.cx, g.cy, g.def.size, g.def.size);
    c.strokeStyle = col; c.lineWidth = 0.08; c.strokeRect(g.cx, g.cy, g.def.size, g.def.size);
    if (g.def.range) { c.strokeStyle = rgba(col, 0.5); c.beginPath(); c.arc(x, y, g.def.range + 1, 0, 7); c.stroke(); }
    c.globalAlpha = 0.8; c.drawImage(s.canvas, x - s.span / 2, y - s.span / 2, s.span, s.span); c.globalAlpha = 1;
  }
  private drawFog(dt: number) {
    const { world: w, fogA, fogPx } = this, ts = w.teams[this.view.me], k = Math.min(1, dt * 7);
    for (let i = 0; i < fogA.length; i++) {
      const want = ts.visible[i] ? 0 : ts.explored[i] ? 0.5 : 0.93;
      fogA[i] += (want - fogA[i]) * k;
    }
    // Past the edge, fog follows the nearest map tile and closes in with distance.
    const { w: mw, h: mh } = w.map, px = fogPx.data;
    for (let y = -RIM, i = 0; y < mh + RIM; y++) for (let x = -RIM; x < mw + RIM; x++, i += 4) {
      const cx = x < 0 ? 0 : x >= mw ? mw - 1 : x, cy = y < 0 ? 0 : y >= mh ? mh - 1 : y, out = Math.max(Math.abs(x - cx), Math.abs(y - cy)), f = fogA[cy * mw + cx];
      px[i] = 4; px[i + 1] = 5; px[i + 2] = 10; px[i + 3] = (f + (1 - f) * Math.min(1, out / (RIM - 3))) * 255;
    }

    this.fog.getContext('2d')!.putImageData(fogPx, 0, 0);
    this.c.drawImage(this.fog, -RIM, -RIM, w.map.w + RIM * 2, w.map.h + RIM * 2);
  }

  minimap(cv: HTMLCanvasElement, pings: { x: number; y: number; t: number }[]) {
    const { world: w, view, cam } = this, c = cv.getContext('2d')!, k = cv.width / w.map.w;
    c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false;
    c.drawImage(this.miniBase, 0, 0);
    const ex = w.teams[view.me].explored;
    c.fillStyle = ORE; for (const n of w.nodes) if (ex[n.cy * w.map.w + n.cx]) c.fillRect(n.cx, n.cy, 1, 1);
    c.fillStyle = ICHOR; for (const o of w.wells) if (ex[w.cell(o.x, o.y)]) c.fillRect(o.x - 1, o.y - 1, 2, 2);
    c.imageSmoothingEnabled = true; c.drawImage(this.fog, -RIM, -RIM);
    for (const g of w.teams[view.me].seen.values()) { const s = BUILDINGS[g.def.id].size; c.fillStyle = FOE; c.fillRect(g.x - s / 2, g.y - s / 2, s, s); }
    c.fillStyle = FRIEND; for (const b of w.buildings) if (b.team === view.me) c.fillRect(b.cx, b.cy, b.def.size, b.def.size);
    for (const u of w.units) if (w.canSee(view.me, u)) { c.fillStyle = u.team === view.me ? '#c9f5ff' : '#ff8792'; c.fillRect(u.x - 0.6, u.y - 0.6, 1.3, 1.3); }
    for (const p of pings) { c.strokeStyle = FOE; c.lineWidth = 0.8; c.beginPath(); c.arc(p.x, p.y, 2 + (p.t % 1) * 5, 0, 7); c.stroke(); }
    c.strokeStyle = '#fff'; c.lineWidth = 0.6;
    c.strokeRect(cam.x - cam.vw / cam.zoom / 2, cam.y - cam.vh / cam.zoom / 2, cam.vw / cam.zoom, cam.vh / cam.zoom);
  }
}
