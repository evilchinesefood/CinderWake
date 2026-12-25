import { UNITS } from '../sim/data.ts';
import type { GameEvent } from '../sim/world.ts';
import { rgba } from './sprites.ts';

interface Beam { x0: number; y0: number; x1: number; y1: number; color: string; t: number; life: number; w: number }
interface Bit { x: number; y: number; vx: number; vy: number; color: string; t: number; life: number; r: number }
interface Ring { x: number; y: number; r: number; color: string; t: number; life: number; fill: boolean }

/** Short-lived visual effects. Purely cosmetic, so it may use real randomness. */
export class Fx {
  beams: Beam[] = []; bits: Bit[] = []; rings: Ring[] = [];
  add(e: GameEvent, color: string) {
    if (e.k === 'shot') {
      const near = Math.hypot(e.x1 - e.x0, e.y1 - e.y0) < 2.4;
      this.beams.push({ x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, color, t: 0, life: near ? 0.1 : 0.14, w: (UNITS[e.def]?.damage ?? 14) > 15 ? 0.09 : 0.055 });
      this.burst(e.x1, e.y1, color, 2, 2, 0.06);
    } else if (e.k === 'blast') {
      this.rings.push({ x: e.x, y: e.y, r: e.r, color, t: 0, life: 0.4, fill: true });
      this.burst(e.x, e.y, color, 10, 5, 0.09);
    } else if (e.k === 'death') {
      this.rings.push({ x: e.x, y: e.y, r: e.size * 2.4, color, t: 0, life: e.building ? 0.9 : 0.45, fill: e.building });
      this.burst(e.x, e.y, color, e.building ? 46 : 9, e.building ? 7 : 3.6, e.building ? 0.13 : 0.08);
    } else if (e.k === 'built' || e.k === 'trained') this.ping(e.x, e.y, color, e.k === 'built' ? 2.6 : 0.9);
  }
  ping(x: number, y: number, color: string, r = 0.9) { this.rings.push({ x, y, r, color, t: 0, life: 0.45, fill: false }); }
  private burst(x: number, y: number, color: string, n: number, v: number, r: number) {
    if (this.bits.length > 350) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, s = v * (0.3 + Math.random() * 0.7);
      this.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color, t: 0, life: 0.25 + Math.random() * 0.4, r });
    }
  }
  step(dt: number) {
    for (const a of [this.beams, this.bits, this.rings] as { t: number; life: number }[][]) {
      let n = 0;
      for (const p of a) if ((p.t += dt) < p.life) a[n++] = p;
      a.length = n;
    }
    for (const b of this.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.93; b.vy *= 0.93; }
  }
  draw(c: CanvasRenderingContext2D) {
    c.lineCap = 'round';
    for (const r of this.rings) {
      const k = r.t / r.life, rad = r.r * (0.25 + 0.75 * Math.sqrt(k));
      c.beginPath(); c.arc(r.x, r.y, rad, 0, 7);
      if (r.fill) { c.fillStyle = rgba(r.color, 0.35 * (1 - k)); c.fill(); }
      c.strokeStyle = rgba(r.color, 1 - k); c.lineWidth = 0.09; c.stroke();
    }
    for (const b of this.beams) {
      const k = 1 - b.t / b.life;
      c.beginPath(); c.moveTo(b.x0, b.y0); c.lineTo(b.x1, b.y1);
      c.strokeStyle = rgba(b.color, 0.35 * k); c.lineWidth = b.w * 3.2; c.stroke();
      c.strokeStyle = `rgba(255,255,255,${0.85 * k})`; c.lineWidth = b.w; c.stroke();
    }
    for (const b of this.bits) {
      c.fillStyle = rgba(b.color, 1 - b.t / b.life);
      c.fillRect(b.x - b.r / 2, b.y - b.r / 2, b.r, b.r);
    }
  }
}
