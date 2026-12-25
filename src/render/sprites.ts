// Every unit and building is drawn here in code, facing right, then baked once into a small
// canvas with its glow. Drawing a baked sprite is far cheaper on a phone than live glow.
import { BUILDINGS, FACTIONS, UNITS } from '../sim/data.ts';
import type { BuildingRole, FactionId, Role } from '../sim/data.ts';

type C = CanvasRenderingContext2D;
export interface Sprite { canvas: HTMLCanvasElement; /** Width of the sprite in tiles. */ span: number }
const RES = 72; // sprite pixels per tile
const cache = new Map<string, Sprite>();
const TAU = Math.PI * 2;

export const factionColor = (f: FactionId, alt: boolean) => (alt ? FACTIONS[f].alt : FACTIONS[f].color);
const poly = (c: C, p: number[], close = true) => {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  if (close) c.closePath();
};
const ring = (c: C, x: number, y: number, r: number, a = 0, b = TAU) => { c.beginPath(); c.arc(x, y, r, a, b); };
interface Ink { line: string; core: string; dark: string }
const body = (c: C, k: Ink) => { c.fillStyle = k.dark; c.fill(); c.stroke(); };
const dot = (c: C, k: Ink, x: number, y: number, r: number) => { ring(c, x, y, r); c.fillStyle = k.core; c.fill(); };
/** Closed lumpy outline used by the Bloom. */
const lump = (c: C, r: number, n: number, amp: number, sx = 1, sy = 1, ph = 0) => {
  c.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU, q = r * (1 + amp * Math.sin(a * n + ph));
    c.lineTo(Math.cos(a) * q * sx, Math.sin(a) * q * sy);
  }
  c.closePath();
};

// Unit shapes are drawn in a space where the unit's radius is 1.
const UNIT_ART: Record<FactionId, Record<Role, (c: C, k: Ink) => void>> = {
  // Compact: riveted plates, asymmetry, exposed tools.
  compact: {
    worker(c, k) {
      poly(c, [-0.8, -0.6, 0.3, -0.6, 0.3, 0.6, -0.8, 0.6]); body(c, k);
      poly(c, [0.3, -0.45, 0.95, -0.7, 0.75, -0.3], false); c.stroke();
      poly(c, [0.3, 0.45, 0.95, 0.7, 0.75, 0.3], false); c.stroke();
      dot(c, k, -0.25, 0, 0.18);
    },
    front(c, k) {
      poly(c, [-0.75, -0.55, 0.1, -0.7, 0.1, 0.7, -0.75, 0.55]); body(c, k);
      poly(c, [0.3, -0.95, 0.7, -0.75, 0.7, 0.75, 0.3, 0.95]); body(c, k);
      poly(c, [0.1, 0, 1.15, 0], false); c.stroke();
      dot(c, k, -0.3, 0, 0.17);
    },
    ranged(c, k) {
      poly(c, [-0.8, -0.35, -0.3, -0.75, 0.3, -0.5, 0.3, 0.5, -0.3, 0.75, -0.8, 0.35]); body(c, k);
      poly(c, [0.1, 0.35, 1.25, 0.35], false); c.lineWidth *= 1.7; c.stroke(); c.lineWidth /= 1.7;
      dot(c, k, -0.2, -0.1, 0.17);
    },
    raider(c, k) {
      poly(c, [1.15, 0.1, -0.5, -0.5, -0.9, -0.15, -0.9, 0.5, -0.2, 0.55]); body(c, k);
      poly(c, [-0.3, -0.85, 0.45, -0.75], false); c.stroke();
      poly(c, [-0.05, -0.75, -0.05, -0.35], false); c.stroke();
      dot(c, k, 0.1, 0.05, 0.16);
    },
    siege(c, k) {
      poly(c, [-0.9, -0.85, 0.5, -0.85, 0.5, -0.5, -0.9, -0.5]); body(c, k);
      poly(c, [-0.9, 0.5, 0.5, 0.5, 0.5, 0.85, -0.9, 0.85]); body(c, k);
      poly(c, [-0.65, -0.5, 0.25, -0.5, 0.25, 0.5, -0.65, 0.5]); body(c, k);
      poly(c, [-0.3, -0.22, 1.1, -0.3, 1.1, 0.3, -0.3, 0.22]); body(c, k);
      dot(c, k, -0.35, 0, 0.14);
    },
    flyer(c, k) {
      poly(c, [-0.95, -0.9, -0.5, -0.9, -0.2, -0.3, -0.2, 0.3, -0.5, 0.9, -0.95, 0.9, -0.7, 0]); body(c, k);
      poly(c, [-0.2, -0.3, 0.9, -0.18, 0.9, 0.18, -0.2, 0.3]); body(c, k);
      dot(c, k, 0.25, 0, 0.14); dot(c, k, -0.6, -0.65, 0.1); dot(c, k, -0.6, 0.65, 0.1);
    },
  },
  // Bloom: lumps, fronds and gills. Nothing with legs or jaws.
  bloom: {
    worker(c, k) {
      lump(c, 0.65, 5, 0.12); body(c, k);
      for (const a of [-0.6, 0, 0.6]) { c.beginPath(); c.moveTo(Math.cos(a) * 0.6, Math.sin(a) * 0.6); c.quadraticCurveTo(Math.cos(a) * 1, Math.sin(a) * 0.8, Math.cos(a * 1.5) * 1.1, Math.sin(a * 1.5) * 1.1); c.stroke(); }
      dot(c, k, 0, 0, 0.2);
    },
    front(c, k) {
      lump(c, 0.85, 7, 0.1, 0.9, 1.05); body(c, k);
      for (const r of [0.3, 0.55]) { ring(c, -0.15, 0, r, -1.2, 1.2); c.stroke(); }
      dot(c, k, -0.3, 0, 0.17);
    },
    ranged(c, k) {
      ring(c, -0.15, 0, 0.8, 0.6, TAU - 0.6); c.quadraticCurveTo(0.2, 0, 0.51, 0.45); body(c, k);
      for (const a of [-0.7, 0, 0.7]) { poly(c, [-0.5, a * 0.4, 0.05, a * 0.7], false); c.stroke(); }
      dot(c, k, 0.75, 0, 0.2);
    },
    raider(c, k) {
      c.beginPath(); c.moveTo(1.1, 0); c.bezierCurveTo(0.3, -0.7, -0.2, 0.7, -1.1, -0.1); c.bezierCurveTo(-0.2, 1, 0.4, 0.4, 1.1, 0); body(c, k);
      c.beginPath(); c.moveTo(0.4, -0.2); c.quadraticCurveTo(-0.2, -0.8, -0.8, -0.6); c.stroke();
      dot(c, k, 0.55, 0, 0.18);
    },
    siege(c, k) {
      lump(c, 0.9, 4, 0.12, 1, 1, 0.8); body(c, k);
      for (const [x, y] of [[0.3, -0.3], [0.35, 0.3], [-0.2, 0]]) { ring(c, x, y, 0.27); c.stroke(); dot(c, k, x, y, 0.13); }
    },
    flyer(c, k) {
      for (const y of [-0.5, -0.17, 0.17, 0.5]) { c.beginPath(); c.moveTo(-0.1, y); c.bezierCurveTo(-0.6, y * 1.5, -0.7, y * 0.5, -1.2, y * 1.4); c.stroke(); }
      ring(c, -0.1, 0, 0.8, -1.7, 1.7); c.quadraticCurveTo(0.15, 0, -0.2, -0.79); body(c, k);
      dot(c, k, 0.35, 0, 0.17);
    },
  },
  // Choir: standing waves, arcs and gaps. Shapes that never quite touch.
  choir: {
    worker(c, k) { ring(c, 0, 0, 0.7, 0.5, TAU - 0.5); body(c, k); dot(c, k, 0.1, 0, 0.2); },
    front(c, k) {
      poly(c, [0, -0.95, 0.35, 0, 0, 0.95, -0.35, 0]); body(c, k);
      ring(c, -0.1, 0, 0.95, -0.75, 0.75); c.stroke(); ring(c, 0.1, 0, 0.95, Math.PI - 0.7, Math.PI + 0.7); c.stroke();
      dot(c, k, 0, 0, 0.15);
    },
    ranged(c, k) {
      poly(c, [0.6, 0, -0.35, -0.5, -0.1, 0, -0.35, 0.5]); body(c, k);
      for (const r of [0.75, 1]) { ring(c, 0, 0, r, -0.5, 0.5); c.stroke(); }
      dot(c, k, 0.15, 0, 0.13);
    },
    raider(c, k) {
      poly(c, [1.15, 0, -0.1, -0.28, -0.1, 0.28]); body(c, k);
      poly(c, [-0.3, -0.25, -0.95, -0.75], false); c.stroke(); poly(c, [-0.3, 0.25, -0.95, 0.75], false); c.stroke();
      poly(c, [-0.35, 0, -0.9, 0], false); c.stroke();
      dot(c, k, 0.25, 0, 0.12);
    },
    siege(c, k) {
      ring(c, 0, 0, 0.9, 0.35, TAU - 0.35); c.stroke();
      ring(c, 0, 0, 0.58); body(c, k);
      poly(c, [0.2, -0.15, 1.1, 0, 0.2, 0.15]); body(c, k);
      dot(c, k, -0.1, 0, 0.17);
    },
    flyer(c, k) {
      for (const [r, o] of [[1, 0.9], [0.7, 0.6]]) { ring(c, -0.2, 0, r, -Math.PI / 2 - o * 0.6, Math.PI / 2 + o * 0.6); c.stroke(); }
      poly(c, [0.45, 0, -0.35, -0.35, -0.15, 0, -0.35, 0.35]); body(c, k);
      dot(c, k, 0.05, 0, 0.12);
    },
  },
};

// Building shapes use a space where half the footprint is 1.
const BUILD_ART: Record<FactionId, (c: C, k: Ink, role: BuildingRole) => void> = {
  compact(c, k, role) {
    const cut = role === 'turret' ? 0.5 : 0.28, r = 0.9;
    poly(c, [-r + cut, -r, r, -r, r, r - cut, r - cut, r, -r, r, -r, -r + cut]); body(c, k);
    if (role === 'core') {
      poly(c, [-0.55, -0.45, 0.55, -0.45, 0.55, 0.45, -0.55, 0.45]); c.stroke();
      for (const x of [-0.3, 0, 0.3]) { poly(c, [x, -0.45, x, 0.45], false); c.stroke(); }
      dot(c, k, 0.72, -0.72, 0.08); dot(c, k, -0.72, 0.72, 0.08);
    } else if (role === 'hall') {
      poly(c, [-0.6, 0.6, -0.6, -0.1, 0, -0.55, 0.6, -0.1, 0.6, 0.6]); c.stroke();
      poly(c, [-0.25, 0.6, -0.25, 0.1, 0.25, 0.1, 0.25, 0.6], false); c.stroke(); dot(c, k, 0, -0.2, 0.09);
    } else if (role === 'forge') {
      for (const [x, y] of [[-0.35, -0.3], [0.35, 0.3]]) { ring(c, x, y, 0.32); c.stroke(); dot(c, k, x, y, 0.1); }
      poly(c, [-0.1, -0.5, 0.6, -0.5], false); c.stroke(); poly(c, [-0.6, 0.5, 0.1, 0.5], false); c.stroke();
    } else if (role === 'tap') {
      ring(c, 0, 0, 0.5); c.stroke(); poly(c, [-0.75, 0, 0.75, 0], false); c.stroke(); dot(c, k, 0, 0, 0.2);
    } else { ring(c, 0, 0, 0.4); c.stroke(); poly(c, [0, -0.12, 0.95, -0.12, 0.95, 0.12, 0, 0.12]); body(c, k); dot(c, k, 0, 0, 0.15); }
  },
  bloom(c, k, role) {
    const lobes = { core: 9, hall: 6, forge: 5, tap: 7, turret: 4 }[role];
    lump(c, 0.84, lobes, 0.1); body(c, k);
    if (role === 'core') {
      for (const r of [0.6, 0.38]) { lump(c, r, 9, 0.14, 1, 1, r * 9); c.stroke(); } dot(c, k, 0, 0, 0.16);
    } else if (role === 'hall') {
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; c.save(); c.translate(Math.cos(a) * 0.4, Math.sin(a) * 0.4); c.rotate(a); lump(c, 0.26, 2, 0.12, 1.1, 0.8); c.stroke(); dot(c, k, 0, 0, 0.09); c.restore(); }
    } else if (role === 'forge') {
      c.beginPath(); for (let i = 0; i < 70; i++) { const a = i * 0.2, r = 0.1 + i * 0.0085; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); dot(c, k, 0, 0, 0.13);
    } else if (role === 'tap') {
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; c.beginPath(); c.moveTo(Math.cos(a) * 0.25, Math.sin(a) * 0.25); c.quadraticCurveTo(Math.cos(a + 0.5) * 0.5, Math.sin(a + 0.5) * 0.5, Math.cos(a) * 0.72, Math.sin(a) * 0.72); c.stroke(); } dot(c, k, 0, 0, 0.18);
    } else {
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; poly(c, [Math.cos(a) * 0.35, Math.sin(a) * 0.35, Math.cos(a) * 0.95, Math.sin(a) * 0.95], false); c.stroke(); } dot(c, k, 0, 0, 0.22);
    }
  },
  choir(c, k, role) {
    if (role === 'core') {
      for (let i = 0; i < 6; i++) { ring(c, 0, 0, 0.9, (i / 6) * TAU + 0.12, ((i + 1) / 6) * TAU - 0.12); c.stroke(); }
      ring(c, 0, 0, 0.62); body(c, k); poly(c, [0, -0.55, 0.2, 0, 0, 0.55, -0.2, 0]); c.stroke(); dot(c, k, 0, 0, 0.1);
    } else if (role === 'hall') {
      ring(c, 0, 0.1, 0.8, Math.PI, TAU); c.lineTo(0.8, 0.85); c.lineTo(-0.8, 0.85); c.closePath(); body(c, k);
      for (const r of [0.55, 0.3]) { ring(c, 0, 0.1, r, Math.PI, TAU); c.stroke(); } dot(c, k, 0, 0.35, 0.1);
    } else if (role === 'forge') {
      [0.35, 0.6, 0.85, 0.6, 0.35].forEach((h, i) => { const x = (i - 2) * 0.36; poly(c, [x - 0.13, h, x, -h, x + 0.13, h]); body(c, k); }); dot(c, k, 0, 0.35, 0.09);
    } else if (role === 'tap') {
      for (const r of [0.8, 0.56]) { ring(c, 0, 0, r, 0.4, Math.PI - 0.4); c.stroke(); ring(c, 0, 0, r, Math.PI + 0.4, TAU - 0.4); c.stroke(); } ring(c, 0, 0, 0.3); body(c, k); dot(c, k, 0, 0, 0.14);
    } else {
      poly(c, [0, -0.9, 0.3, 0, 0, 0.9, -0.3, 0]); body(c, k); for (const s of [0, Math.PI]) { ring(c, 0, 0, 0.72, s - 0.6, s + 0.6); c.stroke(); } dot(c, k, 0, 0, 0.13);
    }
  },
};

export function sprite(id: string, alt: boolean): Sprite {
  const key = id + (alt ? '~' : '');
  const hit = cache.get(key);
  if (hit) return hit;
  const ud = UNITS[id], bd = BUILDINGS[id], f = (ud ?? bd).faction;
  const r = ud ? ud.radius * 1.12 : bd.size / 2, span = r * 2 + (ud ? 0.55 : 0.7);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.ceil(span * RES);
  const c = canvas.getContext('2d')!, line = factionColor(f, alt);
  const k: Ink = { line, core: FACTIONS[f].core, dark: shade(line, 0.17) };
  c.translate(canvas.width / 2, canvas.height / 2);
  c.scale(r * RES, r * RES);
  c.lineWidth = (ud ? 0.055 : 0.075) / r; c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = line;
  const draw = () => (ud ? UNIT_ART[f][ud.role](c, k) : BUILD_ART[f](c, k, bd.role));
  c.shadowColor = line; c.shadowBlur = RES * 0.2; draw();
  c.shadowBlur = 0; draw();
  const s = { canvas, span };
  cache.set(key, s);
  return s;
}
export function icon(id: string): string { return sprite(id, false).canvas.toDataURL(); }

/** Mix a #rrggbb color toward near-black. Higher `a` keeps more of the color. */
export function shade(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16), base = [8, 9, 14];
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v * a + base[i] * (1 - a))).join(',')})`;
}
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
