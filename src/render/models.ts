// Original 3D models for Cinderwake, built from code. Units face +x, y is up, 1 unit = 1 map tile.
// `m(name)` returns the material for a surface, so one model works in every art style.
// `q` scales how finely curves are cut: 1 for stills, lower in the game.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type G3 = THREE.Group;
type Pts = number[][];
/** How a part moves. The numbers after it depend on the kind; see `flex` in surface.ts. */
export const FLEX = { none: 0, gun: 1, tread: 2, sway: 3, spin: 4, leg: 5, pulse: 6, head: 7, drift: 8, door: 9, crane: 10 } as const;
type Flex = keyof typeof FLEX;

const T = Math.PI * 2;
export function kit(m: (name: string) => THREE.Material | undefined, q = 1) {
  const N = (n: number, min = 3) => Math.max(min, Math.round(n * q));
  const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: string, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m(mat)); o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = o.receiveShadow = true; o.userData.mat = mat; g.add(o); return o;
  };
  /** Mark a part, or everything in a group, as moving. */
  const mv = <T extends THREE.Object3D>(o: T, kind: Flex, a = 0, b = 0, c = 0): T => { o.traverse(k => { k.userData.flex = [FLEX[kind], a, b, c]; }); return o; };
  const box = (w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, q < 1 ? 1 : 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
  const cyl = (a: number, b: number, h: number, n = 20) => new THREE.CylinderGeometry(a, b, h, n <= 8 ? n : N(n, 8));
  const sph = (r: number, w = 24, h = 16) => new THREE.SphereGeometry(r, N(w, 6), N(h, 4));
  const tor = (r: number, t: number, arc = T, n = 40) => new THREE.TorusGeometry(r, t, N(10, 5), N(n, 10), arc);
  const tube = (pts: Pts, r: number, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), N(n, 4), r, N(8, 5));
  /** Flat outline given as x,z pairs, extruded upward with a beveled edge. */
  const slab = (pts: Pts, h: number, bev = 0.03) => {
    const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: q < 1 ? 1 : 2 });
    g.rotateX(-Math.PI / 2); g.translate(0, bev, 0); return g;
  };
  /** Sphere pushed in and out by waves, for anything grown rather than built. */
  const lump = (r: number, amp: number, freq: number, sy = 1, seed = 0) => {
    const g = new THREE.SphereGeometry(r, N(56, 16), N(36, 9)), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), e = v.y / r, flat = Math.sqrt(Math.max(0, 1 - e * e));
      const k = 1 + amp * flat * (Math.sin(a * freq + seed) + 0.4 * Math.sin(a * freq * 2 + e * 5 + seed)) + amp * 0.35 * Math.sin(e * 9 + seed);
      p.setXYZ(i, v.x * k, v.y * k * sy, v.z * k);
    }
    g.computeVertexNormals(); return g;
  };
  const lathe = (pts: Pts, n = 40) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n <= 8 ? n : N(n, 10));
  /** Fat power lines that snake from a building's base out over the plating. */
  const cables = (g: G3, n: number) => {
    for (let i = 0; i < n; i++) { const a = (i / n) * T + 0.5, c = Math.cos(a), s = Math.sin(a), at = (r: number, o: number, y: number): [number, number, number] => [c * r - s * o, y, s * r + c * o]; add(g, tube([at(1.1, 0, 0.12), at(1.55, 0.1, 0.04), at(1.85, -0.22, 0.04), at(2.2, 0.12, 0.03)], 0.05, 12), 'dark'); add(g, box(0.26, 0.14, 0.26), 'trim', ...at(2.2, 0.12, 0.05), 0, -a, 0); }
  };
  const track = (g: G3, z: number, len = 1.1, h = 0.26, w = 0.24) => {
    add(g, box(len, h, w, 0.12), 'dark', 0, h / 2 + 0.01, z);
    for (let i = 0; i < 9; i++) mv(add(g, box(0.05, 0.03, w + 0.03, 0.01), 'steel', -len / 2 + 0.12 + (i * (len - 0.24)) / 8, h + 0.012, z), 'tread', (len - 0.24) / 8);
    for (const x of [-0.36, -0.12, 0.12, 0.36]) add(g, cyl(0.085, 0.085, w + 0.04, 14), 'steel', x * len, h / 2, z, Math.PI / 2);
  };
  const G = () => new THREE.Group();

  return {
    // Fighters take a level, 0 to 2, and wear their upgrades: plates and longer guns first, then lit crests in the owner's color.
    // ---- The Compact: salvage plate, treads, work lamps
    riveter(lv = 0) {
      const g = G();
      for (const z of [-0.2, 0.2]) { mv(add(g, box(0.34, 0.09, 0.17), 'dark', 0.03, 0.05, z), 'leg', z > 0 ? 0 : 3.14, 0.4); mv(add(g, box(0.12, 0.3, 0.12), 'steel', -0.04, 0.2, z, 0, 0, 0.25), 'leg', z > 0 ? 0 : 3.14, 0.4); }
      add(g, slab([[-0.36, -0.14], [-0.18, -0.33], [0.2, -0.24], [0.3, 0], [0.2, 0.24], [-0.18, 0.33], [-0.36, 0.14]], 0.3), 'hull', 0, 0.32, 0);
      add(g, box(0.3, 0.12, 0.28), 'paint', -0.08, 0.66, 0); add(g, box(0.05, 0.05, 0.16, 0.01), 'glow', 0.09, 0.665, 0); add(g, box(0.22, 0.06, 0.2, 0.02), 'paint', -0.02, 0.62, 0.33);
      mv(add(g, cyl(0.065, 0.065, 0.72, 14), 'steel', 0.32, 0.5, 0.33, 0, 0, Math.PI / 2), 'gun', -0.14); mv(add(g, cyl(0.095, 0.095, 0.2, 14), 'dark', 0.6, 0.5, 0.33, 0, 0, Math.PI / 2), 'gun', -0.14);
      add(g, box(0.34, 0.19, 0.17), 'hull', 0.04, 0.5, 0.33); add(g, cyl(0.13, 0.13, 0.16, 18), 'trim', -0.12, 0.52, -0.38, Math.PI / 2);
      add(g, cyl(0.045, 0.06, 0.24, 10), 'dark', -0.32, 0.74, 0.13); 
      if (lv > 0) { add(g, box(0.09, 0.26, 0.5, 0.02), 'paint', 0.27, 0.48, -0.06, 0, 0, 0.2); add(g, box(0.36, 0.24, 0.07, 0.02), 'paint', 0.04, 0.52, 0.47); mv(add(g, cyl(0.085, 0.085, 0.36, 12), 'steel', 0.84, 0.5, 0.33, 0, 0, Math.PI / 2), 'gun', -0.14); mv(add(g, cyl(0.12, 0.12, 0.09, 12), 'dark', 1.0, 0.5, 0.33, 0, 0, Math.PI / 2), 'gun', -0.14); }
      if (lv > 1) { mv(add(g, cyl(0.08, 0.08, 0.86, 12), 'steel', 0.42, 0.5, -0.38, 0, 0, Math.PI / 2), 'gun', -0.14); mv(add(g, cyl(0.12, 0.12, 0.09, 12), 'dark', 0.84, 0.5, -0.38, 0, 0, Math.PI / 2), 'gun', -0.14); for (const z of [-0.13, 0.13]) add(g, box(0.34, 0.06, 0.06, 0.02), 'crest', -0.1, 0.74, z); }
      return g;
    },
    breaker(lv = 0) {
      const g = G(); track(g, -0.3, 0.86); track(g, 0.3, 0.86);
      add(g, slab([[-0.42, -0.26], [0.22, -0.3], [0.22, 0.3], [-0.42, 0.26]], 0.34), 'hull', 0, 0.22, 0); add(g, box(0.3, 0.16, 0.3), 'paint', -0.16, 0.63, 0); add(g, box(0.04, 0.05, 0.2, 0.01), 'glow', 0.0, 0.64, 0);
      for (const z of [-0.2, 0.2]) add(g, cyl(0.04, 0.04, 0.3, 10), 'steel', 0.33, 0.36, z, 0, 0, Math.PI / 2);
      const s = mv(add(g, slab([[0, -0.52], [0.13, -0.38], [0.16, 0], [0.13, 0.38], [0, 0.52], [-0.05, 0.52], [0.06, 0], [-0.05, -0.52]], 0.62), 'hull', 0.44, 0.08, 0), 'gun', 0.16); s.rotation.z = -0.1;
      for (const z of [-0.26, 0, 0.26]) mv(add(g, box(0.05, 0.46, 0.11), 'paint', 0.6, 0.38, z, 0, 0, -0.1), 'gun', 0.16);
      add(g, cyl(0.045, 0.06, 0.2, 10), 'dark', -0.36, 0.68, -0.14); 
      if (lv > 0) { for (const z of [-0.45, 0.45]) add(g, slab([[-0.44, -0.03], [0.34, -0.03], [0.4, 0.03], [-0.44, 0.03]], 0.24), 'paint', 0, 0.12, z); mv(add(g, box(0.09, 0.2, 0.82, 0.03), 'hull', 0.46, 0.76, 0, 0, 0, 0.12), 'gun', 0.16); for (const z of [-0.36, 0, 0.36]) mv(add(g, box(0.16, 0.15, 0.13, 0.02), 'steel', 0.57, 0.17, z), 'gun', 0.16); }
      if (lv > 1) { mv(add(g, box(0.06, 0.07, 0.86, 0.02), 'crest', 0.5, 0.89, 0), 'gun', 0.16); add(g, box(0.34, 0.1, 0.44, 0.03), 'steel', -0.18, 0.75, 0); for (const z of [-0.13, 0.13]) add(g, box(0.26, 0.05, 0.05, 0.01), 'crest', -0.18, 0.82, z); add(g, cyl(0.05, 0.065, 0.3, 10), 'dark', -0.36, 0.74, 0.16); }
      return g;
    },
    skiff(lv = 0) {
      const g = G();
      add(g, slab([[0.72, 0], [0.1, -0.24], [-0.5, -0.27], [-0.5, 0.27], [0.1, 0.24]], 0.17), 'hull', 0, 0.3, 0); add(g, slab([[0.3, 0], [-0.02, -0.13], [-0.32, -0.11], [-0.32, 0.11], [-0.02, 0.13]], 0.15), 'paint', 0, 0.45, 0);
      add(g, box(0.05, 0.05, 0.12, 0.01), 'glow', 0.12, 0.55, 0);
      for (const z of [-0.36, 0.36]) { add(g, cyl(0.1, 0.13, 0.46, 16), 'dark', -0.24, 0.34, z, 0, 0, Math.PI / 2); add(g, cyl(0.075, 0.075, 0.03, 16), 'glow', -0.48, 0.34, z, 0, 0, Math.PI / 2); }
      mv(add(g, cyl(0.03, 0.03, 0.4, 8), 'steel', 0.42, 0.27, 0.12, 0, 0, Math.PI / 2), 'gun', -0.12); 
      if (lv > 0) { for (const s of [-1, 1]) add(g, slab([[0.2, 0.44 * s], [-0.34, 0.5 * s], [-0.62, 0.78 * s], [-0.46, 0.44 * s]], 0.07, 0.02), 'paint', 0, 0.36, 0); mv(add(g, cyl(0.045, 0.045, 0.6, 8), 'steel', 0.56, 0.27, -0.12, 0, 0, Math.PI / 2), 'gun', -0.12); }
      if (lv > 1) { add(g, cyl(0.13, 0.16, 0.5, 14), 'dark', -0.4, 0.52, 0, 0, 0, Math.PI / 2); add(g, cyl(0.1, 0.1, 0.03, 14), 'glow', -0.66, 0.52, 0, 0, 0, Math.PI / 2); for (const s of [-1, 1]) add(g, box(0.62, 0.05, 0.05, 0.01), 'crest', 0.28, 0.47, 0.13 * s, 0, 0.27 * s, 0); }
      return g;
    },
    pilehammer(lv = 0) {
      const g = G(); track(g, -0.4, 1.2, 0.32, 0.28); track(g, 0.4, 1.2, 0.32, 0.28);
      add(g, slab([[-0.52, -0.28], [0.44, -0.28], [0.54, 0], [0.44, 0.28], [-0.52, 0.28]], 0.24), 'hull', 0, 0.22, 0); add(g, cyl(0.3, 0.34, 0.16, 24), 'trim', -0.08, 0.52, 0);
      const t = G(); t.position.set(-0.12, 0.6, 0); t.rotation.z = 0.5; g.add(t);
      add(t, box(0.4, 0.3, 0.36), 'hull'); add(t, box(0.3, 0.05, 0.39, 0.02), 'paint', -0.02, 0.14, 0); add(t, cyl(0.13, 0.17, 0.78, 20), 'steel', 0.46, 0, 0, 0, 0, -Math.PI / 2); add(t, cyl(0.185, 0.185, 0.16, 20), 'paint', 0.8, 0, 0, 0, 0, Math.PI / 2); add(t, cyl(0.1, 0.1, 0.02, 20), 'black', 0.885, 0, 0, 0, 0, Math.PI / 2);
      mv(t, 'gun', -0.2, -0.11);
      for (const z of [-0.23, 0.23]) add(g, cyl(0.03, 0.03, 0.44, 8), 'steel', 0.12, 0.62, z, 0, 0, 0.9);
      add(g, box(0.05, 0.07, 0.16, 0.01), 'glow', 0.5, 0.38, 0); 
      if (lv > 0) { for (const z of [-0.57, 0.57]) add(g, slab([[-0.6, -0.03], [0.5, -0.03], [0.58, 0.03], [-0.6, 0.03]], 0.26), 'paint', 0, 0.12, z); mv(add(t, cyl(0.15, 0.13, 0.42, 18), 'steel', 1.06, 0, 0, 0, 0, -Math.PI / 2), 'gun', -0.2, -0.11); mv(add(t, cyl(0.21, 0.21, 0.13, 18), 'dark', 1.24, 0, 0, 0, 0, Math.PI / 2), 'gun', -0.2, -0.11); mv(add(t, cyl(0.12, 0.12, 0.02, 16), 'black', 1.31, 0, 0, 0, 0, Math.PI / 2), 'gun', -0.2, -0.11); }
      if (lv > 1) { for (const x of [0.3, 0.52, 0.98]) mv(add(t, tor(0.18, 0.032, T, 20), 'crest', x, 0, 0, 0, Math.PI / 2), 'gun', -0.2, -0.11); add(g, box(0.16, 0.26, 0.7, 0.03), 'hull', 0.5, 0.42, 0, 0, 0, 0.35); for (const z of [-0.2, 0, 0.2]) { add(g, cyl(0.075, 0.075, 0.34, 10), 'steel', -0.56, 0.5, z); add(g, sph(0.075, 10, 6), 'molten', -0.56, 0.68, z); } }
      return g;
    },
    gallows(lv = 0) {
      const g = G();
      add(g, slab([[0.72, -0.1], [0.72, 0.1], [0.05, 0.2], [-0.35, 0.12], [-0.35, -0.12], [0.05, -0.2]], 0.24), 'hull', 0, 0, 0); add(g, box(0.26, 0.11, 0.18), 'paint', 0.2, 0.27, 0); add(g, box(0.04, 0.05, 0.13, 0.01), 'glow', 0.34, 0.27, 0);
      for (const s of [-1, 1]) {
        add(g, slab([[0.02, 0.1 * s], [-0.12, 0.12 * s], [-0.62, 0.66 * s], [-0.36, 0.7 * s]], 0.09), 'hull', 0, 0.09, 0);
        add(g, cyl(0.19, 0.16, 0.18, 22), 'dark', -0.5, 0.13, 0.7 * s); add(g, tor(0.19, 0.035), 'paint', -0.5, 0.22, 0.7 * s, Math.PI / 2); add(g, cyl(0.13, 0.13, 0.02, 20), 'glow', -0.5, 0.03, 0.7 * s);
      }
      add(g, box(0.06, 0.2, 0.06), 'steel', 0.28, -0.1, 0); mv(add(g, cyl(0.055, 0.055, 0.6, 12), 'steel', 0.4, -0.2, 0, 0, 0, Math.PI / 2), 'gun', -0.16); add(g, box(0.24, 0.14, 0.16), 'dark', 0.24, -0.2, 0); 
      if (lv > 0) { mv(add(g, cyl(0.07, 0.07, 0.86, 12), 'steel', 0.52, -0.2, 0.17, 0, 0, Math.PI / 2), 'gun', -0.16); add(g, box(0.3, 0.14, 0.16), 'paint', 0.2, -0.2, 0.17); add(g, slab([[0.86, 0], [0.56, -0.17], [0.2, -0.2], [0.2, 0.2], [0.56, 0.17]], 0.08, 0.02), 'paint', 0, 0.2, 0); }
      if (lv > 1) { for (const s of [-1, 1]) { add(g, tor(0.255, 0.032, T, 22), 'crest', -0.5, 0.17, 0.7 * s, Math.PI / 2); add(g, slab([[0.3, 0.14 * s], [0.02, 0.2 * s], [-0.1, 0.52 * s], [0.06, 0.5 * s]], 0.07, 0.02), 'steel', 0, 0.02, 0); } add(g, slab([[-0.1, -0.02], [-0.5, -0.02], [-0.5, 0.02], [-0.1, 0.02]], 0.3, 0.01), 'paint', 0, 0.2, 0); }
      return g;
    },
    hauler() {
      const g = G(); track(g, -0.2, 0.6, 0.18, 0.14); track(g, 0.2, 0.6, 0.18, 0.14); add(g, box(0.5, 0.22, 0.34), 'hull', -0.04, 0.27, 0); add(g, box(0.18, 0.16, 0.26), 'paint', 0.08, 0.44, 0); add(g, box(0.03, 0.05, 0.18, 0.01), 'glow', 0.18, 0.45, 0);
      for (const z of [-0.14, 0.14]) mv(add(g, box(0.28, 0.05, 0.05), 'steel', 0.34, 0.2, z, 0, z * -1.2, 0), 'gun', 0.09); return g;
    },
    muster() {
      const g = G(); cables(g, 3); add(g, slab([[-1.4, -1.4], [1.1, -1.4], [1.4, -1.1], [1.4, 1.4], [-1.1, 1.4], [-1.4, 1.1]], 0.16, 0.05), 'dark');
      add(g, box(2, 0.85, 1.9, 0.05), 'hull', -0.1, 0.56, 0);
      for (const s of [-1, 1]) { add(g, box(2.14, 0.09, 1.12, 0.03), 'trim', -0.1, 1.2, 0.48 * s, 0.42 * s); for (let i = 0; i < 5; i++) add(g, box(i % 2 ? 0.2 : 0.07, 0.07, 1.1, 0.02), i % 2 ? 'paint' : 'steel', -0.95 + i * 0.425, 1.25, 0.48 * s, 0.42 * s); }
      add(g, box(0.12, 0.66, 1.0, 0.02), 'black', 0.9, 0.5, 0); add(g, box(0.03, 0.5, 0.86, 0.01), 'molten', 0.955, 0.44, 0); mv(add(g, box(0.05, 0.62, 0.98, 0.01), 'dark', 0.975, 0.5, 0), 'door', 0, 0.52, 0); for (let i = 0; i < 4; i++) mv(add(g, box(0.04, 0.03, 0.96, 0.01), 'glow', 0.99, 0.28 + i * 0.16, 0), 'door', 0, 0.52, 0);
      for (const z of [-0.62, 0.62]) add(g, box(0.18, 0.9, 0.14), 'steel', 0.94, 0.6, z);
      for (const [x, z] of [[-0.75, -0.7], [-0.45, -0.7]]) { add(g, cyl(0.11, 0.14, 0.8, 16), 'steel', x, 1.45, z); add(g, cyl(0.12, 0.12, 0.05, 16), 'dark', x, 1.86, z); }
      add(g, cyl(0.06, 0.08, 1.7, 10), 'steel', 1.18, 0.95, -1.1); add(g, box(1.1, 0.09, 0.09), 'steel', 0.75, 1.78, -1.1); mv(add(g, cyl(0.014, 0.014, 0.6, 6), 'dark', 0.62, 1.45, -1.1), 'crane', 0.32, 0, 0.9); mv(add(g, box(0.26, 0.2, 0.26), 'paint', 0.62, 1.06, -1.1), 'crane', 0.32, 0, 0.9);
      for (const [x, z] of [[1.24, 1.24], [-1.24, 1.2]]) { add(g, cyl(0.03, 0.03, 0.5, 8), 'steel', x, 0.35, z); add(g, sph(0.07, 12, 8), 'glow', x, 0.63, z); } return g;
    },
    nailmast() {
      const g = G(); add(g, cyl(0.72, 0.88, 0.26, 8), 'dark', 0, 0.13, 0); add(g, cyl(0.34, 0.5, 0.6, 8), 'hull', 0, 0.5, 0); add(g, tor(0.42, 0.035), 'glow', 0, 0.8, 0, Math.PI / 2);
      mv(add(g, box(0.62, 0.36, 0.5, 0.05), 'hull', -0.05, 1.02, 0), 'head'); mv(add(g, box(0.34, 0.12, 0.42), 'paint', -0.12, 1.25, 0), 'head');
      for (const z of [-0.14, 0.14]) { mv(add(g, cyl(0.05, 0.06, 0.8, 12), 'steel', 0.6, 1.04, z, 0, 0, Math.PI / 2), 'head', -0.16); mv(add(g, cyl(0.08, 0.08, 0.14, 12), 'dark', 0.96, 1.04, z, 0, 0, Math.PI / 2), 'head', -0.16); } return g;
    },
    /** Core: a salvaged hull held in a gantry, being cut up and rebuilt. */
    drydock() {
      const g = G(); cables(g, 5); add(g, slab([[-1.45, -1.1], [-1.1, -1.45], [1.1, -1.45], [1.45, -1.1], [1.45, 1.1], [1.1, 1.45], [-1.1, 1.45], [-1.45, 1.1]], 0.2, 0.05), 'dark');
      add(g, slab([[1.36, 0], [0.7, -0.5], [-0.95, -0.56], [-1.15, -0.3], [-1.15, 0.3], [-0.95, 0.56], [0.7, 0.5]], 0.62, 0.06), 'hull', 0, 0.3, 0);
      add(g, slab([[0.5, 0], [0.2, -0.26], [-0.7, -0.3], [-0.7, 0.3], [0.2, 0.26]], 0.34, 0.05), 'paint', 0, 0.92, 0); add(g, box(0.05, 0.09, 0.34, 0.01), 'glow', 0.24, 1.12, 0);
      for (const z of [-0.58, 0.58]) for (let i = 0; i < 4; i++) add(g, box(0.2, 0.06, 0.03, 0.01), 'glow', -0.75 + i * 0.4, 0.62, z);
      for (const x of [-0.62, 0.46]) { for (const z of [-1.08, 1.08]) { add(g, box(0.16, 1.7, 0.16), 'steel', x, 1.02, z); add(g, box(0.34, 0.16, 0.34), 'trim', x, 0.26, z); } add(g, box(0.2, 0.17, 2.4), 'trim', x, 1.88, 0); for (const z of [-0.6, 0, 0.6]) add(g, box(0.06, 0.22, 0.06), 'steel', x, 1.72, z); }
      add(g, box(1.3, 0.1, 0.12), 'steel', -0.08, 1.98, 0.7); add(g, box(1.3, 0.1, 0.12), 'steel', -0.08, 1.98, -0.7);
      for (const [b, y, n] of [[box(0.34, 0.22, 0.44), 2.08, 'paint'], [cyl(0.016, 0.016, 0.6, 6), 1.68, 'dark'], [box(0.18, 0.12, 0.18), 1.36, 'trim']] as [THREE.BufferGeometry, number, string][]) mv(add(g, b, n, -0.08, y, 0.7), 'crane', 0.5, 0, 0.8);
      mv(add(g, box(0.06, 0.4, 0.9, 0.02), 'dark', 1.1, 0.5, 0), 'door', 0, -0.4, 0); add(g, box(0.05, 0.22, 0.6, 0.01), 'molten', 1.07, 0.46, 0);
      add(g, cyl(0.17, 0.21, 0.95, 16), 'steel', -1.1, 0.68, -0.86); add(g, cyl(0.14, 0.14, 0.03, 16), 'glow', -1.1, 1.17, -0.86); for (const [x, z] of [[1.22, 1.0], [1.22, -1.0], [-1.18, 1.05]]) { add(g, cyl(0.03, 0.03, 0.55, 8), 'steel', x, 0.45, z); add(g, sph(0.075, 12, 8), 'glow', x, 0.75, z); } return g;
    },
    /** Well pump: a nodding beam over a caged blue tank. */
    bleeder() {
      const g = G(); add(g, cyl(0.86, 0.94, 0.16, 12), 'dark', 0, 0.08, 0); add(g, tor(0.8, 0.06), 'steel', 0, 0.18, 0, Math.PI / 2); add(g, cyl(0.34, 0.34, 0.72, 20), 'ichor', 0, 0.5, 0); for (const y of [0.24, 0.52, 0.82]) add(g, tor(0.37, 0.05, T, 24), 'paint', 0, y, 0, Math.PI / 2);
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; add(g, box(0.09, 1.15, 0.09), 'steel', Math.cos(a) * 0.46, 0.66, Math.sin(a) * 0.46, Math.sin(a) * -0.28, 0, Math.cos(a) * 0.28); }
      add(g, box(0.36, 0.16, 0.36), 'hull', 0, 1.24, 0); mv(add(g, box(1.35, 0.14, 0.2), 'hull', 0.1, 1.42, 0), 'drift', 2.2, 0, 0.07); mv(add(g, box(0.26, 0.34, 0.26), 'trim', 0.74, 1.3, 0), 'drift', 2.2, 0, 0.07); mv(add(g, cyl(0.03, 0.03, 0.9, 8), 'steel', 0.74, 0.75, 0), 'drift', 2.2, 0, 0.07);
      add(g, box(0.34, 0.4, 0.4), 'hull', -0.62, 0.36, 0.3); add(g, box(0.03, 0.05, 0.22, 0.01), 'glow', -0.8, 0.46, 0.3); return g;
    },
    /** Forge: furnace hall with two fat stacks and an open molten door. */
    heavyworks() {
      const g = G(); cables(g, 4); add(g, slab([[-1.42, -1.42], [1.42, -1.42], [1.42, 1.1], [1.1, 1.42], [-1.1, 1.42], [-1.42, 1.1]], 0.18, 0.05), 'dark');
      add(g, box(1.7, 1.05, 2.3, 0.07), 'hull', -0.35, 0.68, 0); add(g, box(1.86, 0.13, 2.46, 0.04), 'trim', -0.35, 1.26, 0); add(g, box(0.72, 0.62, 1.5, 0.05), 'hull', 0.72, 0.46, 0);
      add(g, box(0.06, 0.42, 1.06, 0.02), 'black', 1.07, 0.42, 0); add(g, box(0.05, 0.2, 0.96, 0.01), 'molten', 1.1, 0.33, 0); for (const z of [-0.36, 0, 0.36]) mv(add(g, box(0.09, 0.44, 0.07), 'steel', 1.11, 0.42, z), 'door', 0, 0.42, 0);
      for (const z of [-0.62, 0.62]) { add(g, cyl(0.3, 0.4, 1.0, 20), 'steel', -0.6, 1.75, z); add(g, tor(0.31, 0.06, T, 24), 'paint', -0.6, 2.22, z, Math.PI / 2); add(g, cyl(0.25, 0.25, 0.03, 20), 'molten', -0.6, 2.22, z); add(g, tor(0.37, 0.05, T, 24), 'paint', -0.6, 1.62, z, Math.PI / 2); }
      mv(add(g, box(0.36, 0.5, 0.62), 'paint', 0.44, 1.62, 0), 'drift', 3, 0, 0.1); for (const z of [-0.42, 0.42]) add(g, box(0.1, 0.95, 0.1), 'steel', 0.44, 1.75, z); add(g, box(0.18, 0.14, 1.06), 'steel', 0.44, 2.24, 0);
      for (const z of [-1.18, 1.18]) add(g, cyl(0.1, 0.1, 1.5, 12), 'steel', 0.1, 0.5, z, 0, 0, Math.PI / 2); for (const z of [-1.2, 1.15]) { add(g, cyl(0.03, 0.03, 0.5, 8), 'steel', 1.22, 0.38, z); add(g, sph(0.07, 12, 8), 'glow', 1.22, 0.66, z); } return g;
    },
    // ---- The Bloom: shells, caps, fronds. Rooted sea life, no jaws or claws.
    husk(lv = 0) {
      const g = G(); for (let i = 0; i < 9; i++) { const a = (i / 9) * T; add(g, tube([[Math.cos(a) * 0.12, 0.2, Math.sin(a) * 0.12], [Math.cos(a) * 0.3, 0.14, Math.sin(a) * 0.3], [Math.cos(a + 0.25) * 0.42, 0.02, Math.sin(a + 0.25) * 0.42]], 0.042, 10), 'skin'); }
      add(g, lump(0.32, 0.12, 7, 0.95), 'shell', 0, 0.4, 0); for (const [r, y] of [[0.3, 0.5], [0.22, 0.64], [0.12, 0.73]]) add(g, tor(r, 0.05, T, 30), 'paint', 0, y, 0, Math.PI / 2);
      add(g, sph(0.13, 18, 12), 'core', 0.24, 0.42, 0); add(g, tor(0.15, 0.04, T, 22), 'skin', 0.27, 0.42, 0, 0, Math.PI / 2); 
      if (lv > 0) { for (let i = 0; i < 5; i++) { const a = (i / 5) * T + 0.63, h = G(); h.position.set(Math.cos(a) * 0.33, 0.36, Math.sin(a) * 0.33); h.rotation.y = -a; g.add(h); const p = add(h, lump(0.2, 0.08, 4, 0.9, i), 'paint'); p.scale.set(0.42, 1.05, 0.95); p.rotation.z = -0.35; } }
      if (lv > 1) { for (let i = 0; i < 6; i++) { const a = (i / 6) * T + 0.3; add(g, tube([[Math.cos(a) * 0.12, 0.72, Math.sin(a) * 0.12], [Math.cos(a) * 0.24, 0.92, Math.sin(a) * 0.24], [Math.cos(a) * 0.3, 1.06, Math.sin(a) * 0.3]], 0.034, 8), 'shell'); add(g, sph(0.062, 10, 8), 'crest', Math.cos(a) * 0.31, 1.08, Math.sin(a) * 0.31); } }
      return g;
    },
    spitcap(lv = 0) {
      const g = G(); add(g, lathe([[0.24, 0], [0.13, 0.08], [0.09, 0.3], [0.12, 0.46]]), 'skin');
      const c = G(); c.position.set(0.02, 0.46, 0); c.rotation.z = -0.42; g.add(c);
      add(c, lathe([[0, 0.24], [0.14, 0.22], [0.28, 0.13], [0.36, 0], [0.34, -0.05], [0.2, 0.02], [0.04, 0.03]]), 'shell');
      add(c, tor(0.335, 0.035, T, 26), 'paint', 0, 0.02, 0, Math.PI / 2); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.09 + (i % 3) * 0.075; add(c, sph(0.03 + (i % 2) * 0.014, 10, 8), 'spot', Math.cos(a) * r, 0.225 - r * 0.42, Math.sin(a) * r); }
      add(c, sph(0.09, 14, 10), 'core', 0.33, 0.07, 0); mv(c, 'gun', -0.1, -0.03); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.7; add(g, tube([[0, 0.05, 0], [Math.cos(a) * 0.2, 0.05, Math.sin(a) * 0.2], [Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33]], 0.034, 8), 'skin'); } 
      if (lv > 0) { add(c, lathe([[0, 0.4], [0.1, 0.38], [0.2, 0.31], [0.24, 0.22], [0.12, 0.24], [0, 0.26]], 24), 'paint'); add(c, tor(0.4, 0.05, T, 26), 'shell', 0, -0.02, 0, Math.PI / 2); mv(c, 'gun', -0.1, -0.03); }
      if (lv > 1) { for (const s of [-1, 1]) { add(g, tube([[0, 0.12, 0.05 * s], [-0.06, 0.24, 0.26 * s], [0.02, 0.4, 0.36 * s]], 0.05, 10), 'skin'); add(g, lathe([[0, 0.1], [0.12, 0.06], [0.16, 0], [0, 0.01]], 16), 'shell', 0.02, 0.4, 0.36 * s); } for (let i = 0; i < 6; i++) { const a = (i / 6) * T; mv(add(c, sph(0.055, 10, 8), 'crest', Math.cos(a) * 0.3, 0.15, Math.sin(a) * 0.3), 'gun', -0.1, -0.03); } }
      return g;
    },
    threadling(lv = 0) {
      const g = G(); for (let k = 0; k < 4; k++) { const a = (k / 4) * T, p: Pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([0.42 - t * 0.95, 0.17 + Math.sin(t * 7 + a) * 0.075 + 0.05, Math.cos(t * 7 + a) * 0.09 * (1 - t * 0.2) + (t > 0.7 ? (t - 0.7) * Math.sin(a + 0.6) * 0.9 : 0)]); } add(g, tube(p, 0.05 - k * 0.004, 26), k % 2 ? 'paint' : 'shell'); }
      add(g, sph(0.095, 14, 10), 'core', 0.38, 0.23, 0); 
      if (lv > 0) { for (const [x, r] of [[0.24, 0.15], [0.02, 0.17], [-0.2, 0.14]]) { const o = add(g, tor(r, 0.045, T, 18), 'paint', x, 0.24, 0); o.rotation.y = Math.PI / 2; } }
      if (lv > 1) { for (const s of [-1, 0, 1]) { add(g, tube([[-0.36, 0.26, 0.05 * s], [-0.62, 0.42 + (s ? 0 : 0.12), 0.24 * s], [-0.86, 0.46 + (s ? 0 : 0.2), 0.42 * s]], 0.042, 10), 'shell'); add(g, sph(0.075, 10, 8), 'crest', -0.87, 0.47 + (s ? 0 : 0.2), 0.43 * s); } add(g, sph(0.06, 10, 8), 'crest', 0.16, 0.42, 0); }
      return g;
    },
    burstpod(lv = 0) {
      const g = G(); add(g, lump(0.5, 0.1, 5, 0.62, 1), 'shell', 0, 0.3, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * T; add(g, tube([[Math.cos(a) * 0.36, 0.2, Math.sin(a) * 0.36], [Math.cos(a) * 0.56, 0.12, Math.sin(a) * 0.56], [Math.cos(a + 0.2) * 0.68, 0.02, Math.sin(a + 0.2) * 0.68]], 0.06, 10), 'skin'); }
      for (const [x, z, r] of [[0.2, -0.2, 0.2], [0.22, 0.2, 0.17], [-0.16, 0.02, 0.24]]) { add(g, lathe([[r * 1.3, 0], [r * 1.02, 0.14], [r * 1.08, 0.22]], 26), 'paint', x, 0.46, z); add(g, sph(r, 20, 14), 'core', x, 0.66, z); } 
      if (lv > 0) { for (let i = 0; i < 7; i++) { const a = (i / 7) * T + 0.2, h = G(); h.position.set(Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5); h.rotation.y = -a; g.add(h); const p = add(h, lump(0.24, 0.07, 4, 0.8, i), i % 2 ? 'shell' : 'paint'); p.scale.set(0.4, 1.05, 0.9); p.rotation.z = -0.5; } }
      if (lv > 1) { add(g, lathe([[0.16, 0], [0.13, 0.24], [0.17, 0.4]], 18), 'paint', 0.06, 0.66, 0); add(g, sph(0.2, 18, 12), 'core', 0.06, 1.1, 0); for (const [x, z, r] of [[0.2, -0.2, 0.2], [0.22, 0.2, 0.17], [-0.16, 0.02, 0.24]]) add(g, tor(r * 1.12, 0.032, T, 20), 'crest', x, 0.7, z, Math.PI / 2); }
      return g;
    },
    driftveil(lv = 0) {
      const g = G(); add(g, lathe([[0, 0.3], [0.2, 0.27], [0.36, 0.13], [0.42, -0.04], [0.37, -0.07], [0.3, 0.04], [0, 0.12]]), 'veil'); add(g, tor(0.41, 0.03, T, 28), 'paint', 0, -0.05, 0, Math.PI / 2); add(g, sph(0.13, 16, 12), 'core', 0, 0.1, 0);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * T, r = 0.34; add(g, tube([[Math.cos(a) * r, -0.03, Math.sin(a) * r], [Math.cos(a) * r * 0.8 - 0.12, -0.24, Math.sin(a) * r * 0.9], [Math.cos(a) * r * 0.6 - 0.36, -0.36 - (i % 3) * 0.06, Math.sin(a) * r * 1.05]], 0.022, 14), 'skin'); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * T; add(g, sph(0.035, 8, 6), 'spot', Math.cos(a) * 0.4, -0.04, Math.sin(a) * 0.4); } 
      if (lv > 0) { add(g, lathe([[0, 0.46], [0.12, 0.44], [0.2, 0.35], [0.22, 0.27], [0.1, 0.3], [0, 0.32]], 22), 'paint'); add(g, tor(0.46, 0.05, T, 28), 'shell', 0, -0.03, 0, Math.PI / 2); }
      if (lv > 1) { for (let i = 0; i < 5; i++) { const a = (i / 5) * T + 0.3; add(g, tube([[Math.cos(a) * 0.3, -0.05, Math.sin(a) * 0.3], [Math.cos(a) * 0.34 - 0.2, -0.3, Math.sin(a) * 0.4], [Math.cos(a) * 0.3 - 0.52, -0.42, Math.sin(a) * 0.46]], 0.035, 12), 'shell'); add(g, sph(0.07, 10, 8), 'crest', Math.cos(a) * 0.3 - 0.54, -0.43, Math.sin(a) * 0.47); } add(g, sph(0.075, 10, 8), 'crest', 0, 0.5, 0); }
      return g;
    },
    heartreef() {
      const g = G();
      for (const [n, r, y, s, tilt] of [[11, 1.12, 0.12, 0.62, 0.5], [9, 0.78, 0.34, 0.54, 0.95], [7, 0.44, 0.62, 0.44, 1.25]]) for (let i = 0; i < n; i++) {
        const a = (i / n) * T + r, h = G(); h.position.set(Math.cos(a) * r, y, Math.sin(a) * r); h.rotation.y = -a; g.add(h);
        const p = add(h, lump(s, 0.07, 5, 0.22, i), n === 9 && i % 3 === 0 || n === 7 && i % 2 ? 'paint' : i % 2 ? 'shell' : 'skin'); p.scale.set(0.95, 1, 0.68); p.rotation.z = tilt;
      }
      add(g, lump(0.44, 0.09, 8, 1), 'core', 0, 1.0, 0); for (let i = 0; i < 9; i++) { const a = (i / 9) * T + 0.3; add(g, tube([[Math.cos(a) * 1.2, 0.14, Math.sin(a) * 1.2], [Math.cos(a) * 1.6, 0.1, Math.sin(a) * 1.6], [Math.cos(a + 0.2) * 2.05, 0.0, Math.sin(a + 0.2) * 2.05]], 0.1, 12), 'skin'); } return g;
    },
    barbpolyp() {
      const g = G(); add(g, lump(0.62, 0.12, 6, 0.4), 'shell', 0, 0.16, 0); add(g, lathe([[0.36, 0], [0.22, 0.3], [0.2, 0.7], [0.32, 0.92]]), 'skin', 0, 0.1, 0); add(g, tor(0.31, 0.06, T, 24), 'paint', 0, 1.0, 0, Math.PI / 2); add(g, sph(0.25, 18, 14), 'core', 0, 1.05, 0);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * T; add(g, tube([[Math.cos(a) * 0.26, 0.95, Math.sin(a) * 0.26], [Math.cos(a) * 0.5, 1.18, Math.sin(a) * 0.5], [Math.cos(a) * 0.66, 1.42, Math.sin(a) * 0.66]], 0.036, 10), i % 2 ? 'skin' : 'spot'); } return g;
    },
    tender() {
      const g = G(); add(g, lump(0.27, 0.12, 5, 0.85), 'shell', -0.04, 0.27, 0); add(g, tor(0.17, 0.045, T, 20), 'paint', -0.05, 0.44, 0, Math.PI / 2); add(g, sph(0.1, 14, 10), 'core', -0.05, 0.5, 0);
      for (const a of [-0.7, 0, 0.7]) mv(add(g, tube([[Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2], [Math.cos(a) * 0.4, 0.36, Math.sin(a) * 0.42], [Math.cos(a * 0.6) * 0.56, 0.16, Math.sin(a * 0.6) * 0.5]], 0.036, 10), 'skin'), 'gun', 0.09, -0.04);
      for (let i = 0; i < 5; i++) { const a = i * 1.2 + 1.2; add(g, tube([[Math.cos(a) * 0.1, 0.14, Math.sin(a) * 0.1], [Math.cos(a) * 0.26, 0.09, Math.sin(a) * 0.26], [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36]], 0.034, 8), 'skin'); } return g;
    },
    /** Well tap: roots braided out of the pool into a swollen blue bulb. */
    siphonroot() {
      const g = G(); for (let i = 0; i < 9; i++) { const a = (i / 9) * T; add(g, tube([[Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95], [Math.cos(a + 0.3) * 0.62, 0.22, Math.sin(a + 0.3) * 0.62], [Math.cos(a + 1.1) * 0.26, 0.6, Math.sin(a + 1.1) * 0.26], [Math.cos(a + 1.9) * 0.3, 1.0, Math.sin(a + 1.9) * 0.3]], 0.085, 18), i % 2 ? 'skin' : 'shell'); }
      mv(add(g, lump(0.42, 0.08, 6, 1.05), 'ichor', 0, 1.12, 0), 'pulse', 0, 1.12, 0); for (let i = 0; i < 6; i++) { const a = (i / 6) * T; add(g, tube([[Math.cos(a) * 0.3, 0.76, Math.sin(a) * 0.3], [Math.cos(a) * 0.5, 1.12, Math.sin(a) * 0.5], [Math.cos(a) * 0.24, 1.62, Math.sin(a) * 0.24]], 0.06, 12), 'paint'); } return g;
    },
    /** Hall: three half-open folds, each cradling something about to walk. */
    birthfold() {
      const g = G(); add(g, lump(1.18, 0.07, 9, 0.2), 'shell', 0, 0.14, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * T + 0.5, h = G(); h.position.set(Math.cos(a) * 0.68, 0.3, Math.sin(a) * 0.68); h.rotation.y = -a; g.add(h);
        const c = add(h, lathe([[0, -0.05], [0.34, 0.02], [0.56, 0.24], [0.6, 0.5], [0.52, 0.52], [0.46, 0.28], [0.2, 0.12], [0, 0.1]], 30), i % 2 ? 'shell' : 'paint'); c.rotation.z = -0.35; c.scale.set(1, 1.1, 0.86);
        add(h, lump(0.32, 0.07, 6, 1.05, i), 'core', 0.08, 0.36, 0); for (let k = -2; k <= 2; k++) { const b = k * 0.52; add(h, tube([[Math.cos(b) * 0.5, 0.2, Math.sin(b) * 0.46], [Math.cos(b) * 0.82, 0.56, Math.sin(b) * 0.7], [Math.cos(b) * 0.68, 0.98, Math.sin(b) * 0.56]], 0.05, 10), k % 2 ? 'spot' : 'skin'); }
      }
      add(g, lump(0.3, 0.12, 5, 1.5), 'shell', 0, 0.66, 0); for (let i = 0; i < 9; i++) { const a = (i / 9) * T; add(g, tube([[Math.cos(a), 0.12, Math.sin(a)], [Math.cos(a) * 1.3, 0.1, Math.sin(a) * 1.3], [Math.cos(a + 0.15) * 1.55, 0, Math.sin(a + 0.15) * 1.55]], 0.08, 10), 'skin'); } return g;
    },
    /** Forge: a coiled chamber shell that winds up and inward. */
    deepfold() {
      const g = G(); add(g, lump(1.15, 0.08, 7, 0.18, 2), 'skin', 0, 0.12, 0);
      let px = 0, py = 0, pz = 0; for (let i = 0; i < 26; i++) { const t = i / 25, a = t * 9.6, r = 1.02 * (1 - t) ** 0.8, s = 0.5 - t * 0.32, x = Math.cos(a) * r, y = 0.36 + t * 1.25, z = Math.sin(a) * r; const p = add(g, lump(s, 0.05, 6, 0.95, i), i % 2 ? 'shell' : 'skin', x, y, z, 0, -a, 0); p.scale.x = 0.9; px = x; py = y; pz = z; }
      add(g, sph(0.2, 16, 12), 'core', px, py + 0.24, pz); add(g, lathe([[0.32, 0], [0.5, 0.16], [0.58, 0.42], [0.5, 0.44], [0.4, 0.2], [0, 0.1]], 26), 'paint', 1.12, 0.36, -0.34, 0, 0, -1.1); add(g, sph(0.3, 18, 14), 'core', 1.26, 0.46, -0.34);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * T; add(g, tube([[Math.cos(a) * 0.95, 0.12, Math.sin(a) * 0.95], [Math.cos(a) * 1.3, 0.12, Math.sin(a) * 1.3], [Math.cos(a - 0.2) * 1.52, 0, Math.sin(a - 0.2) * 1.52]], 0.085, 10), 'shell'); } return g;
    },
    // ---- The Choir: tuned masses and resonant arcs that hang apart from each other
    dirge(lv = 0) {
      const g = G(); add(g, lathe([[0, 0], [0.1, 0.24], [0.27, 0.62], [0.1, 1.0], [0, 1.26]], 6), 'stone'); add(g, sph(0.1, 16, 12), 'core', 0.23, 0.63, 0);
      for (const s of [0, Math.PI]) { const o = mv(add(g, tor(0.47, 0.06, 1.7, 26), 'paint', 0, 0.63, 0), 'spin', 0, 0, 0.7); o.rotation.set(Math.PI / 2, 0, s - 0.85); } add(g, tor(0.34, 0.018), 'hum', 0, 0.63, 0, Math.PI / 2); 
      if (lv > 0) { const o = mv(add(g, tor(0.4, 0.055, 4.4, 26), 'paint', 0, 0.98, 0), 'spin', 0, 0, -0.8); o.rotation.set(Math.PI / 2, 0, 0); for (const s of [-1, 1]) mv(add(g, lathe([[0, -0.26], [0.11, -0.05], [0.09, 0.12], [0, 0.34]], 4), 'stone', 0.05, 0.62, 0.36 * s, 0.3 * s), 'drift', 1.4, s, 0.03); }
      if (lv > 1) { mv(add(g, tor(0.6, 0.032, T, 32), 'crest', 0, 0.36, 0, Math.PI / 2), 'drift', 1.4, 0, 0.05); for (let i = 0; i < 4; i++) { const a = (i / 4) * T + 0.78; mv(add(g, lathe([[0, -0.12], [0.055, 0], [0, 0.18]], 4), 'crest', Math.cos(a) * 0.26, 1.24, Math.sin(a) * 0.26), 'spin', 0, 0, 0.9); } }
      return g;
    },
    cantor(lv = 0) {
      const g = G(); add(g, lathe([[0, 0.12], [0.13, 0.36], [0.17, 0.6], [0.05, 0.86], [0, 0.92]], 5), 'stone'); add(g, sph(0.075, 14, 10), 'core', 0.12, 0.62, 0);
      for (const [x, r] of [[0.26, 0.2], [0.42, 0.29]]) { const o = add(g, tor(r, 0.03, 2.4, 22), x < 0.3 ? 'paint' : 'hum', x - 0.12, 0.6, 0); o.rotation.set(0, Math.PI / 2, 0.37); } mv(add(g, tor(0.24, 0.028, 4.4, 26), 'metal', 0, 0.3, 0, Math.PI / 2), 'spin', 0, 0, -1.1); 
      if (lv > 0) { const o = add(g, tor(0.38, 0.04, 2.4, 24), 'paint', 0.46, 0.6, 0); o.rotation.set(0, Math.PI / 2, 0.37); for (const s of [-1, 1]) mv(add(g, lathe([[0, -0.2], [0.08, -0.04], [0, 0.26]], 4), 'stone', -0.12, 0.62, 0.26 * s, 0.35 * s), 'drift', 1.4, s, 0.03); }
      if (lv > 1) { mv(add(g, tor(0.36, 0.028, T, 28), 'crest', 0, 0.2, 0, Math.PI / 2), 'drift', 1.4, 0, 0.04); for (let i = 0; i < 3; i++) { const a = (i / 3) * T; mv(add(g, lathe([[0, -0.1], [0.05, 0], [0, 0.17]], 4), 'crest', Math.cos(a) * 0.16, 1.06, Math.sin(a) * 0.16), 'spin', 0, 0, 1.1); } }
      return g;
    },
    requiem(lv = 0) {
      const g = G(); add(g, lathe([[0, -0.36], [0.13, -0.1], [0.19, 0.1], [0, 0.44]], 6), 'stone', 0, 0, 0, 0, 0, -1.2); add(g, sph(0.12, 16, 12), 'core', 0.08, 0.06, 0);
      for (const [r, t] of [[0.48, 0.05], [0.7, 0.035]]) { const o = add(g, tor(r, t, 3.5, 36), r < 0.6 ? 'paint' : 'hum', -0.05, 0, 0); o.rotation.set(Math.PI / 2, 0, -1.75); } 
      if (lv > 0) { const o = add(g, tor(0.6, 0.045, 3.5, 34), 'paint', -0.05, 0.16, 0); o.rotation.set(Math.PI / 2, 0, -1.75); for (const s of [-1, 1]) mv(add(g, lathe([[0, -0.3], [0.09, -0.05], [0, 0.4]], 4), 'stone', 0.1, 0, 0.32 * s, 0, 0.25 * s, -Math.PI / 2), 'drift', 1.3, s, 0.04); }
      if (lv > 1) { for (const [x, z] of [[0.36, 0], [-0.5, -0.58], [-0.5, 0.58], [-0.78, 0]]) mv(add(g, lathe([[0, -0.13], [0.065, 0], [0, 0.2]], 4), 'crest', x, 0.1, z), 'drift', 1.3, x * 4, 0.05); const o = add(g, tor(0.8, 0.026, 3.5, 34), 'crest', -0.05, 0.02, 0); o.rotation.set(Math.PI / 2, 0, -1.75); }
      return g;
    },
    murmur() {
      const g = G(); add(g, lathe([[0, 0.08], [0.17, 0.3], [0.13, 0.46], [0, 0.62]], 5), 'stone'); add(g, sph(0.075, 12, 8), 'core', 0.14, 0.36, 0);
      mv(add(g, tor(0.31, 0.04, 4.2, 24), 'paint', 0, 0.34, 0, Math.PI / 2), 'spin', 0, 0, 1.3); return g;
    },
    shrill(lv = 0) {
      const g = G(); add(g, lathe([[0, -0.3], [0.13, -0.12], [0.16, 0.05], [0, 0.78]], 4), 'stone', 0.06, 0.4, 0, 0, 0, -Math.PI / 2); add(g, sph(0.08, 12, 8), 'core', 0.1, 0.53, 0);
      for (const a of [-0.75, 0, 0.75]) { const f = add(g, lathe([[0, -0.34], [0.05, -0.1], [0.045, 0.1], [0, 0.36]], 4), a ? 'paint' : 'hum', -0.36, 0.42 + (a ? 0 : 0.24), Math.sin(a) * 0.36, 0, 0, 0); f.rotation.set(0, a * 0.8, Math.PI / 2 + (a ? 0.15 : 0.45)); }
      add(g, tor(0.24, 0.024, 3.4, 22), 'hum', -0.1, 0.4, 0, 0, Math.PI / 2, -0.13); 
      if (lv > 0) { for (const s of [-1, 1]) { const f = add(g, lathe([[0, -0.4], [0.06, -0.1], [0.05, 0.12], [0, 0.44]], 4), 'paint', -0.3, 0.54, 0.36 * s); f.rotation.set(0, 0.5 * s, Math.PI / 2 + 0.42); } add(g, tor(0.32, 0.038, 3.4, 24), 'paint', 0.06, 0.4, 0, 0, Math.PI / 2, -0.13); }
      if (lv > 1) { add(g, tor(0.36, 0.026, T, 28), 'crest', -0.24, 0.42, 0, 0, Math.PI / 2, 0); for (const s of [-1, 1]) mv(add(g, lathe([[0, -0.16], [0.05, 0], [0, 0.3]], 4), 'crest', 0.42, 0.42, 0.2 * s, 0, 0, -Math.PI / 2), 'drift', 1.7, s, 0.02); }
      return g;
    },
    /** Siege: a hung bell with one long tuned horn. */
    knell(lv = 0) {
      const g = G(); add(g, lathe([[0, 1.02], [0.12, 0.98], [0.2, 0.8], [0.25, 0.5], [0.42, 0.24], [0.4, 0.2], [0.2, 0.42], [0, 0.6]], 12), 'stone'); add(g, sph(0.13, 14, 10), 'core', 0, 0.27, 0); mv(add(g, tor(0.31, 0.024, T, 28), 'hum', 0, 0.42, 0, Math.PI / 2), 'spin', 0, 0, 0.6);
      const r = add(g, tor(0.62, 0.06, 4.9, 38), 'paint', -0.02, 0.62, 0); r.rotation.set(Math.PI / 2, 0, 0.7); mv(add(g, lathe([[0, 0], [0.13, 0.04], [0.09, 0.4], [0.05, 0.75], [0, 0.95]], 6), 'metal', 0.16, 0.66, 0, 0, 0, -Math.PI / 2 + 0.12), 'gun', -0.2);
      
      if (lv > 0) { const o = add(g, tor(0.5, 0.05, 4.9, 34), 'paint', -0.02, 0.86, 0); o.rotation.set(Math.PI / 2, 0, 0.7); mv(add(g, tor(0.15, 0.04, T, 18), 'stone', 0.62, 0.72, 0, 0, Math.PI / 2), 'gun', -0.2); mv(add(g, lathe([[0, 0], [0.09, 0.05], [0.05, 0.3], [0, 0.42]], 6), 'metal', 1.0, 0.76, 0, 0, 0, -Math.PI / 2 + 0.12), 'gun', -0.2); }
      if (lv > 1) { for (const x of [0.8, 1.0]) mv(add(g, tor(0.13, 0.028, T, 16), 'crest', x, 0.74 + (x - 0.8) * 0.12, 0, 0, Math.PI / 2), 'gun', -0.2); mv(add(g, tor(0.74, 0.028, T, 38), 'crest', -0.02, 0.36, 0, Math.PI / 2), 'drift', 1.2, 0, 0.05); for (let i = 0; i < 5; i++) { const a = (i / 5) * T + 0.6; mv(add(g, lathe([[0, -0.2], [0.05, 0], [0, 0.12]], 4), 'stone', Math.cos(a) * 0.46, 0.18, Math.sin(a) * 0.46), 'drift', 1.2, i, 0.04); } }
      return g;
    },
    /** Core: a floating spire inside a broken circle of standing stones. */
    cathedra() {
      const g = G(); add(g, cyl(1.42, 1.5, 0.12, 6), 'stone', 0, 0.06, 0); add(g, cyl(1.12, 1.2, 0.14, 6), 'dark', 0, 0.16, 0); add(g, cyl(0.62, 0.74, 0.2, 6), 'stone', 0, 0.28, 0);
      mv(add(g, lathe([[0, 0], [0.2, 0.3], [0.42, 0.95], [0.2, 1.7], [0, 2.3]], 6), 'stone', 0, 0.5, 0), 'drift', 0.9, 0, 0.05); mv(add(g, sph(0.17, 18, 12), 'core', 0.37, 1.42, 0), 'drift', 0.9, 0, 0.05);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * T + 0.26, h = i % 2 ? 1.05 : 1.4; const s = add(g, lathe([[0, 0], [0.15, 0.08], [0.19, h * 0.6], [0, h]], 4), 'stone', Math.cos(a) * 1.12, 0.14, Math.sin(a) * 1.12); s.rotation.y = -a; add(g, box(0.03, h * 0.42, 0.05, 0.01), 'hum', Math.cos(a) * 0.98, 0.14 + h * 0.42, Math.sin(a) * 0.98, 0, -a, 0); }
      mv(add(g, tor(0.78, 0.06, 4.6, 44), 'paint', 0, 1.42, 0, Math.PI / 2), 'spin', 0, 0, 0.35); mv(add(g, tor(0.98, 0.03, 3.6, 44), 'hum', 0, 1.72, 0, Math.PI / 2), 'spin', 0, 0, -0.25); return g;
    },
    undertone() {
      const g = G(); add(g, cyl(0.84, 0.92, 0.12, 6), 'stone', 0, 0.06, 0); mv(add(g, sph(0.32, 22, 16), 'ichor', 0, 0.84, 0), 'pulse', 0, 0.84, 0); for (const s of [0, Math.PI]) { const o = add(g, tor(0.62, 0.08, 2.3, 30), 'stone', 0, 0.8, 0); o.rotation.set(0, 0.6, s + 0.42); }
      mv(add(g, tor(0.5, 0.04, 4.8, 32), 'paint', 0, 0.84, 0, Math.PI / 2), 'spin', 0, 0, 0.8); add(g, tor(0.72, 0.022, T, 36), 'hum', 0, 0.15, 0, Math.PI / 2); return g;
    },
    /** Hall: three nested arches with nothing inside but light. */
    stall() {
      const g = G(); add(g, slab([[-1.4, -1.3], [1.4, -1.3], [1.4, 1.3], [-1.4, 1.3]], 0.14, 0.05), 'stone');
      [[1.2, 0.17, -0.85, 'stone'], [0.96, 0.13, -0.15, 'paint'], [0.72, 0.13, 0.5, 'stone']].forEach(([r, t, x, m]) => { const R = r as number, k = t as number, X = x as number, go = m === 'paint'; for (const o of [add(g, tor(R, k, Math.PI, 36), m as string, X, 0.6, 0, 0, Math.PI / 2, 0), ...[-R, R].map(z => add(g, box(k * 1.9, 0.62, k * 1.9), m as string, X, 0.36, z))]) if (go) mv(o, 'door', 0.75, 0, 0); });
      add(g, tor(0.84, 0.026, Math.PI, 32), 'hum', -0.5, 0.6, 0, 0, Math.PI / 2, 0); add(g, tor(0.56, 0.026, Math.PI, 32), 'hum', 0.58, 0.6, 0, 0, Math.PI / 2, 0);
      mv(add(g, lathe([[0, 0], [0.13, 0.26], [0.1, 0.5], [0, 0.72]], 5), 'stone', -0.15, 0.5, 0), 'drift', 1.2, 0, 0.06); mv(add(g, sph(0.12, 14, 10), 'core', 0.0, 0.86, 0), 'drift', 1.2, 0, 0.06); for (const z of [-1.1, 1.1]) add(g, lathe([[0, 0], [0.12, 0.06], [0.14, 0.4], [0, 0.72]], 4), 'stone', 1.12, 0.12, z); return g;
    },
    /** Forge: a rank of black pipes, tallest in the middle. */
    organ() {
      const g = G(); add(g, slab([[-1.35, -1.35], [0.9, -1.35], [1.38, -0.6], [1.38, 0.6], [0.9, 1.35], [-1.35, 1.35]], 0.16, 0.05), 'stone'); add(g, slab([[-1, -1.15], [0.1, -1.15], [0.42, 0], [0.1, 1.15], [-1, 1.15]], 0.4, 0.06), 'dark', 0, 0.14, 0);
      [0.95, 1.5, 2.1, 2.55, 2.1, 1.5, 0.95].forEach((h, i) => { const z = (i - 3) * 0.33, x = -0.5 + 0.1 * Math.cos(i - 3); add(g, lathe([[0, 0], [0.13, 0], [0.165, h * 0.82], [0.06, h], [0, h]], 6), 'stone', x, 0.4, z); add(g, box(0.03, 0.26, 0.09, 0.01), 'hum', x + 0.145, 0.4 + h * 0.36, z); });
      mv(add(g, tor(0.34, 0.05, 4.7, 30), 'paint', 0.72, 0.8, 0, Math.PI / 2), 'spin', 0.72, 0, 0.9); mv(add(g, sph(0.17, 16, 12), 'core', 0.72, 0.8, 0), 'pulse', 0.72, 0.8, 0); add(g, lathe([[0, 0], [0.16, 0.04], [0.1, 0.34], [0, 0.46]], 6), 'stone', 0.72, 0.16, 0); return g;
    },
    tollspire() {
      const g = G(); add(g, cyl(0.7, 0.86, 0.18, 6), 'stone', 0, 0.09, 0); add(g, lathe([[0.3, 0], [0.2, 0.3], [0.1, 0.95], [0, 1.15]], 6), 'stone', 0, 0.16, 0); mv(add(g, lathe([[0, 0], [0.15, 0.24], [0.12, 0.5], [0, 0.85]], 5), 'stone', 0, 1.28, 0), 'drift', 1.1, 0, 0.05);
      mv(add(g, sph(0.12, 14, 10), 'core', 0, 1.3, 0), 'pulse', 0, 1.3, 0); mv(add(g, tor(0.46, 0.055, 4.4, 34), 'paint', 0, 1.42, 0, Math.PI / 2), 'spin', 0, 0, 1.1); mv(add(g, tor(0.62, 0.026, 3.2, 34), 'hum', 0, 1.18, 0, Math.PI / 2), 'spin', 0, 0, -0.7); return g;
    },
    // ---- World
    cinder() { const g = G(); for (const [x, z, h, r, t] of [[0, 0, 0.8, 0.17, 0.08], [0.2, 0.1, 0.52, 0.13, -0.42], [-0.2, 0.06, 0.6, 0.13, 0.4], [0.04, -0.21, 0.4, 0.11, 0.1], [-0.04, 0.24, 0.36, 0.1, -0.1]]) add(g, lathe([[0, 0], [r, 0.04], [r * 0.86, h * 0.72], [0, h]], 6), 'cinder', x, -0.05, z, z * 1.6, x * 9, -t); return g; },
    well() { const g = G(); add(g, tor(0.86, 0.16, T, 40), 'rock', 0, 0.04, 0, Math.PI / 2); add(g, cyl(0.82, 0.82, 0.06, 40), 'ichor', 0, 0.03, 0); add(g, tor(0.52, 0.02), 'ichorline', 0, 0.075, 0, Math.PI / 2); add(g, tor(0.28, 0.02), 'ichorline', 0, 0.075, 0, Math.PI / 2); return g; },
    rock(seed = 0) { const g = G(), geo = new THREE.IcosahedronGeometry(1, q < 1 ? 1 : 2), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.2 * Math.sin(x * 4 + seed) * Math.cos(z * 3.4 + seed) + 0.12 * Math.sin(y * 7 + x * 3 + seed); p.setXYZ(i, x * k, y * k * 0.75, z * k); } geo.computeVertexNormals(); add(g, geo, ['rock', 'bone', 'rust'][Math.floor(seed / 10)] ?? 'rock'); return g; },
    /** Broken pieces thrown out when something dies: two each for plate, shell and stone. */
    shard(seed = 0) {
      const g = G();
      if (seed < 2) { add(g, slab(seed ? [[-0.5, -0.2], [0.1, -0.35], [0.5, 0.05], [0, 0.4]] : [[-0.45, -0.3], [0.4, -0.2], [0.3, 0.3], [-0.2, 0.25]], 0.12), seed ? 'hull' : 'dark', 0, -0.06, 0); if (!seed) add(g, cyl(0.07, 0.07, 0.7, 8), 'steel', 0, 0.08, 0, 0, 0.6, Math.PI / 2); }
      else if (seed < 4) { add(g, new THREE.IcosahedronGeometry(0.38, 0), 'shell').scale.set(1, 0.32, seed === 2 ? 0.7 : 0.45); add(g, new THREE.IcosahedronGeometry(0.2, 0), 'skin', 0.12, 0.08, 0.06).scale.y = 0.6; }
      else add(g, lathe([[0, -0.4], [0.2, -0.12], [0.16, 0.2], [0, 0.5]], seed), 'stone', 0, 0, 0, 0, 0, 1.2);
      return g;
    },
    // ---- What gathers around a base as it grows; see dress.ts. Pipes run along x and are one tile long.
    crate(seed = 0) {
      const g = G(), one = (w: number, h: number, x: number, y: number, z: number, a: number, m: string) => { const t = G(); t.position.set(x, y, z); t.rotation.y = a; g.add(t); add(t, box(w, h, w, 0.02), m, 0, h / 2, 0); for (const s of [-1, 1]) { add(t, box(0.035, h + 0.015, w + 0.02, 0.008), 'dark', s * w * 0.32, h / 2, 0); add(t, box(w * 0.3, 0.05, 0.012, 0.004), 'steel', 0, h * 0.62, s * (w / 2 + 0.004)); } };
      if (seed === 0) { one(0.34, 0.26, -0.03, 0, 0.02, 0.1, 'hull'); one(0.25, 0.2, 0, 0.26, 0, 0.5, 'paint'); }
      else if (seed === 1) { for (const [x, z, h] of [[-0.1, -0.07, 0.4], [0.12, -0.05, 0.36], [0, 0.12, 0.38]]) { add(g, cyl(0.1, 0.1, h, 12), 'rust', x, h / 2, z); for (const y of [0.1, 0.72]) add(g, tor(0.1, 0.012, T, 14), 'steel', x, h * y, z, Math.PI / 2); } }
      else { one(0.3, 0.2, 0.03, 0, 0.05, -0.2, 'paint'); for (const z of [-0.13, 0.02]) { add(g, cyl(0.055, 0.055, 0.44, 10), 'trim', -0.17, 0.24, z); add(g, sph(0.055, 10, 6), 'steel', -0.17, 0.46, z); } add(g, tor(0.1, 0.03, T, 16), 'dark', 0.03, 0.225, 0.05, Math.PI / 2); }
      return g;
    },
    post() {
      const g = G(); add(g, cyl(0.075, 0.1, 0.1, 8), 'dark', 0, 0.05, 0); add(g, cyl(0.025, 0.035, 1.12, 8), 'steel', 0, 0.6, 0); add(g, box(0.2, 0.03, 0.03, 0.01), 'steel', 0.08, 1.13, 0);
      add(g, box(0.17, 0.07, 0.12, 0.02), 'paint', 0.17, 1.15, 0); add(g, box(0.13, 0.025, 0.09, 0.008), 'glow', 0.17, 1.105, 0); return g;
    },
    duct() {
      const g = G(); for (const [z, r, m] of [[-0.075, 0.062, 'rust'], [0.075, 0.045, 'steel']] as [number, number, string][]) { add(g, cyl(r, r, 1.02, 10), m, 0, 0.065, z, 0, 0, Math.PI / 2); add(g, cyl(r + 0.022, r + 0.022, 0.06, 10), 'dark', -0.25, 0.065, z, 0, 0, Math.PI / 2); }
      add(g, box(0.07, 0.07, 0.3, 0.015), 'dark', 0.26, 0.035, 0); return g;
    },
    elbow() { const g = G(); add(g, box(0.34, 0.17, 0.34, 0.04), 'trim', 0, 0.085, 0); add(g, cyl(0.09, 0.09, 0.03, 12), 'dark', 0, 0.18, 0); add(g, cyl(0.03, 0.03, 0.02, 10), 'glow', 0, 0.2, 0); return g; },
    pod(seed = 0) {
      const g = G(); for (const [x, z, r] of [[[-0.08, 0, 0.17], [0.13, 0.08, 0.12], [0.06, -0.14, 0.1]], [[0, 0.02, 0.2], [-0.17, -0.1, 0.09], [0.17, -0.06, 0.08]], [[-0.12, 0.08, 0.13], [0.09, 0.1, 0.14], [0, -0.12, 0.15]]][seed % 3]) { add(g, lump(r, 0.08, 5, 1.25, seed + x * 9), 'shell', x, r * 0.95, z); add(g, lump(r * 0.55, 0.05, 5, 0.8, seed), 'skin', x, r * 1.95, z); add(g, sph(r * 0.22, 8, 6), 'spot', x, r * 2.3, z); } return g;
    },
    bulb() {
      const g = G(); add(g, lump(0.13, 0.14, 5, 0.6, 2), 'shell', 0, 0.04, 0); add(g, tube([[0, 0.02, 0], [-0.05, 0.4, 0.02], [0.03, 0.78, 0], [0.17, 0.95, 0]], 0.035, 14), 'skin');
      add(g, lump(0.12, 0.07, 5, 0.7), 'skin', 0.19, 0.99, 0); add(g, sph(0.09, 12, 8), 'spot', 0.2, 0.91, 0); return g;
    },
    root() {
      const g = G(); add(g, tube([[-0.52, 0.05, 0], [-0.26, 0.085, 0.055], [0, 0.05, 0], [0.26, 0.085, -0.055], [0.52, 0.05, 0]], 0.055, 12), 'skin'); add(g, tube([[-0.52, 0.045, 0.02], [-0.2, 0.05, -0.1], [0.1, 0.04, 0.09], [0.52, 0.045, 0.02]], 0.03, 12), 'shell');
      add(g, sph(0.045, 8, 6), 'spot', 0.02, 0.105, 0); return g;
    },
    urn(seed = 0) {
      const g = G(); for (const [x, z, h, r] of [[[0, 0, 0.52, 0.13], [0.17, 0.1, 0.3, 0.09], [-0.12, 0.15, 0.22, 0.08]], [[-0.07, 0, 0.36, 0.13], [0.14, -0.06, 0.56, 0.1], [0.08, 0.17, 0.2, 0.08]], [[0, 0.03, 0.42, 0.16], [-0.16, -0.12, 0.26, 0.08], [0.17, -0.1, 0.32, 0.08]]][seed % 3]) add(g, lathe([[0, 0], [r * 0.8, 0.01], [r, h * 0.62], [r * 0.45, h * 0.8], [0, h]], 5), 'stone', x, 0, z, 0, x * 7, 0);
      add(g, tor(0.2, 0.013, T, 18), 'hum', 0, 0.12, 0.02, Math.PI / 2); return g;
    },
    lantern() {
      const g = G(); add(g, lathe([[0, 0], [0.13, 0.01], [0.09, 0.16], [0.035, 0.6], [0, 0.66]], 5), 'stone'); mv(add(g, lathe([[0, 0], [0.075, 0.13], [0, 0.32]], 4), 'hum', 0, 0.82, 0), 'drift', 1.5, 0, 0.035);
      mv(add(g, tor(0.13, 0.014, 4.6, 18), 'metal', 0, 0.96, 0, Math.PI / 2), 'spin', 0, 0, 0.8); return g;
    },
    inlay() { const g = G(); for (const x of [-0.25, 0.25]) { add(g, slab([[-0.24, -0.13], [0.17, -0.13], [0.24, 0], [0.17, 0.13], [-0.24, 0.13], [-0.17, 0]], 0.07, 0.014), 'metal', x, 0, 0); add(g, box(0.09, 0.012, 0.05, 0.004), 'hum', x, 0.073, 0); } return g; },
    // ---- Scenery. Always on ground nobody can walk on.
    column(seed = 0) {
      const g = G(); for (let i = 0; i < 9; i++) { const a = i * 2.4 + seed, r = i ? 0.24 + 0.22 * Math.sqrt(i) : 0, h = 1.5 - r * 0.95 + 0.4 * Math.sin(i * 5.1 + seed * 2); add(g, cyl(0.25, 0.29, h, 6), 'rock', Math.cos(a) * r, h / 2 - 0.1, Math.sin(a) * r, Math.sin(a) * 0.08, i, -Math.cos(a) * 0.08); } return g;
    },
    vent(seed = 0) {
      const g = G(), c = add(g, lathe([[1.05, -0.1], [0.8, 0.12], [0.58, 0.44], [0.42, 0.74], [0.32, 0.78], [0.26, 0.62], [0, 0.56]], 26), 'rock'), p = c.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + 0.14 * Math.sin(Math.atan2(z, x) * 5 + seed) + 0.07 * Math.sin(p.getY(i) * 13); p.setX(i, x * k); p.setZ(i, z * k); } c.geometry.computeVertexNormals();
      add(g, cyl(0.29, 0.29, 0.03, 16), 'molten', 0, 0.62, 0); for (let i = 0; i < 3; i++) { const a = i * 2.1 + seed; add(g, tube([[Math.cos(a) * 0.32, 0.75, Math.sin(a) * 0.32], [Math.cos(a + 0.1) * 0.62, 0.42, Math.sin(a + 0.1) * 0.62], [Math.cos(a - 0.1) * 0.95, 0.06, Math.sin(a - 0.1) * 0.95]], 0.05, 10), 'molten'); } return g;
    },
    /** A stretch of spine with ribs curling up out of the silt. */
    ribs(seed = 0) {
      const g = G(); for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.52, k = 1 - Math.abs(i - 2.2) * 0.13; add(g, lump(0.2 * k, 0.16, 4, 0.9, i), 'bone', x, 0.05, 0);
        for (const s of [-1, 1]) if ((i * 3 + seed + (s > 0 ? 1 : 0)) % 7) add(g, tube([[x, 0.05, 0.1 * s], [x + 0.06, 0.5 * k, 0.78 * s * k], [x + 0.14, 1.15 * k, 0.72 * s * k], [x + 0.24, 1.5 * k, 0.26 * s * k]], 0.075 * k, 14), 'bone');
      } return g;
    },
    tusk(seed = 0) { const g = G(); for (const [s, h] of [[-1, 1.5], [1, 1.1]]) add(g, tube([[0.3 * s, -0.1, 0], [0.75 * s, h * 0.45, 0.1], [0.62 * s, h * 0.85, 0.2 + seed * 0.05], [0.2 * s, h * 1.1, 0.35]], 0.13, 16), 'bone'); add(g, lump(0.42, 0.14, 4, 0.55, seed), 'bone', 0, 0.06, -0.05); return g; },
    tank(seed = 0) {
      const g = G(), t = G(); t.rotation.set(0.12, seed, 0.16); g.add(t); add(t, cyl(0.78, 0.78, 1.25, 26), 'rust', 0, 0.5, 0); for (const y of [0.05, 0.5, 0.98]) add(t, tor(0.79, 0.045, T, 30), 'steel', 0, y, 0, Math.PI / 2); add(t, sph(0.76, 26, 10), 'rust', 0, 1.02, 0).scale.y = 0.3;
      add(t, cyl(0.12, 0.12, 0.3, 10), 'steel', 0.25, 1.32, 0.1); for (const z of [-0.12, 0.12]) add(t, box(0.03, 1.2, 0.03, 0.01), 'dark', 0.82, 0.55, z); for (let i = 0; i < 5; i++) add(t, box(0.03, 0.03, 0.26, 0.01), 'dark', 0.82, 0.12 + i * 0.22, 0); return g;
    },
    pipes(seed = 0) {
      const g = G(); for (const [z, y, r, l] of [[-0.42, 0.26, 0.3, 2.4], [0.34, 0.2, 0.22, 1.9], [0, 0.66, 0.17, 2.1]]) { const x = Math.sin(seed + z * 9) * 0.25; add(g, cyl(r, r, l, 16), 'rust', x, y, z, 0, 0, Math.PI / 2); for (const e of [-0.5, -0.05, 0.5]) add(g, cyl(r + 0.05, r + 0.05, 0.09, 16), 'steel', x + e * l, y, z, 0, 0, Math.PI / 2); add(g, cyl(r * 0.8, r * 0.8, 0.02, 14), 'black', x + l * 0.52, y, z, 0, 0, Math.PI / 2); }
      add(g, box(0.16, 0.5, 1.3), 'dark', -0.6, 0.2, 0); add(g, box(0.16, 0.5, 1.3), 'dark', 0.7, 0.2, 0); return g;
    },
    pylon(seed = 0) {
      const g = G(), t = G(); t.rotation.set(0.1, seed * 1.3, -0.14); g.add(t); for (const x of [-1, 1]) for (const z of [-1, 1]) add(t, box(0.07, 2.3, 0.07), 'rust', x * 0.24, 1, z * 0.24, z * -0.11, 0, x * 0.11);
      for (let i = 0; i < 4; i++) { const y = 0.2 + i * 0.52, w = 0.66 - i * 0.12; for (const s of [-1, 1]) { add(t, box(w, 0.04, 0.04, 0.01), 'steel', 0, y, s * w * 0.48); add(t, box(0.04, 0.04, w, 0.01), 'steel', s * w * 0.48, y, 0); } }
      add(t, box(1.1, 0.07, 0.07), 'steel', 0.2, 2.0, 0); add(t, sph(0.06, 8, 6), 'molten', 0.72, 2.08, 0); return g;
    },
    /** Fungus the size of trees, lit from under the cap. */
    caps(seed = 0) {
      const g = G(); for (const [x, z, h, r] of [[0, 0, 2, 1.12], [0.95, 0.45, 1.25, 0.68], [-0.8, 0.6, 0.9, 0.52], [0.25, -0.9, 0.72, 0.4]]) {
        const lean = 0.16 * Math.sin(seed * 2.1 + x * 5), tx = x + lean, k = r * (0.94 + 0.1 * Math.sin(seed + z * 7));
        add(g, tube([[x, -0.1, z], [x + lean * 0.2, h * 0.5, z + 0.04], [tx, h, z]], 0.1 + r * 0.1, 10), 'stalk');
        add(g, lathe([[0, 0.42], [0.42, 0.36], [0.8, 0.17], [1, -0.05], [0.93, -0.09], [0.6, 0.03], [0, 0.06]].map(([a, b]) => [a * k, b * k]), 22), 'cap', tx, h, z, lean * 0.5, 0, -lean); add(g, cyl(k * 0.7, k * 0.5, 0.03, 18), 'gill', tx, h - k * 0.07, z, lean * 0.5, 0, -lean);
        for (let i = 0; i < 6; i++) { const b = i * 1.05 + seed + x, e = 0.3 + 0.28 * (i % 2); add(g, sph(k * (0.075 - 0.02 * (i % 2)), 8, 6), 'gill', tx + Math.cos(b) * k * e, h + k * (0.4 - e * e * 0.42), z + Math.sin(b) * k * e).scale.y = 0.45; }
      } return g;
    },
    /** Leaning points of bare rock. */
    spike(seed = 0) { const g = G(); for (const [x, z, h, r] of [[0, 0, 1.9, 0.42], [0.55, 0.25, 1.15, 0.3], [-0.45, 0.4, 0.85, 0.26], [0.1, -0.5, 0.7, 0.24]]) add(g, lathe([[r, -0.1], [r * 0.72, h * 0.3], [r * 0.45, h * 0.62], [0, h]], 6), 'rock', x, 0, z, z * 0.22, seed + x * 3, -x * 0.24 + 0.05); return g; },
    /** Ice forced up into blades. */
    shards(seed = 0) {
      const g = G(); for (let i = 0; i < 7; i++) { const a = i * 2.4 + seed, d = i ? 0.2 + i * 0.09 : 0, h = i ? 1.35 - i * 0.12 + 0.2 * Math.sin(i * 4 + seed) : 1.75; add(g, lathe([[0, -0.1], [0.23, 0.05], [0.19, h * 0.72], [0, h]], 5), 'ice', Math.cos(a) * d, 0, Math.sin(a) * d, Math.sin(a) * (0.2 + i * 0.07), i, -Math.cos(a) * (0.2 + i * 0.07)); } return g;
    },
    /** A cutting crane, long out of work. */
    gantry(seed = 0) {
      const g = G(), t = G(); t.rotation.set(0.05, seed * 1.7, 0.07); g.add(t); for (const x of [-0.8, 0.8]) for (const z of [-0.42, 0.42]) add(t, box(0.1, 1.9, 0.1), 'rust', x, 0.85, z, z * 0.24, 0, x * -0.1);
      for (const z of [-0.3, 0.3]) add(t, box(2.6, 0.13, 0.09), 'rust', 0.25, 1.82, z); for (let i = 0; i < 6; i++) add(t, box(0.06, 0.06, 0.6, 0.01), 'steel', -0.9 + i * 0.44, 1.82, 0); for (const x of [-0.8, 0.8]) add(t, box(0.06, 0.06, 0.8, 0.01), 'steel', x, 0.75, 0);
      add(t, box(0.42, 0.3, 0.5), 'dark', 0.95, 1.68, 0); add(t, cyl(0.02, 0.02, 0.8, 6), 'steel', 0.95, 1.2, 0); add(t, tor(0.12, 0.035, 4.4, 14), 'steel', 0.95, 0.76, 0); add(t, sph(0.05, 8, 6), 'molten', -0.98, 1.95, 0.3); return g;
    },
    /** The bare frames of a hull, standing where it was opened. */
    keel(seed = 0) {
      const g = G(); add(g, box(3, 0.16, 0.22), 'rust', 0, 0.06, 0, 0, 0, 0.02);
      for (let i = 0; i < 6; i++) { const x = -1.25 + i * 0.5, k = 1 - Math.abs(i - 2.5) * 0.09; for (const s of [-1, 1]) if ((i * 2 + seed + (s > 0 ? 1 : 0)) % 5) add(g, tube([[x, 0.08, 0.05 * s], [x, 0.18, 0.62 * s * k], [x, 0.8 * k, 0.86 * s * k], [x + 0.03, 1.45 * k, 0.78 * s * k]], 0.055, 12), i % 2 ? 'rust' : 'steel'); }
      for (const s of [-1, 1]) add(g, slab([[-0.7, -0.05], [0.55, -0.05], [0.5, 0.05], [-0.6, 0.05]], 0.5, 0.02), 'rust', 0.1 * s, 0.32, 0.78 * s, 0, 0, 0); return g;
    },
    /** A floodlight tower, still burning. */
    mast(seed = 0) {
      const g = G(), t = G(); t.rotation.set(0.03, seed * 2.1, -0.04); g.add(t); add(t, cyl(0.34, 0.46, 0.3, 8), 'dark', 0, 0.1, 0); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(t, box(0.07, 2.7, 0.07), 'steel', x * 0.15, 1.4, z * 0.15, z * -0.03, 0, x * 0.03);
      for (let i = 0; i < 5; i++) add(t, box(0.36 - i * 0.03, 0.04, 0.36 - i * 0.03, 0.01), 'dark', 0, 0.45 + i * 0.5, 0); add(t, box(0.24, 0.62, 1.2), 'dark', 0, 2.95, 0, 0, 0, -0.3);
      for (const z of [-0.38, 0, 0.38]) for (const y of [-0.14, 0.15]) add(t, cyl(0.12, 0.12, 0.05, 12), 'glow', 0.13 + y * 0.3, 2.92 + y, z, 0, 0, Math.PI / 2 - 0.3); return g;
    },
    /** A black standing stone with one lit seam. */
    obelisk(seed = 0) {
      const g = G(), t = G(); t.rotation.set(0.05 * Math.sin(seed * 4), seed * 0.8, 0.07 * Math.cos(seed * 3)); g.add(t); add(t, box(1.05, 0.22, 1.05), 'slag', 0, 0.06, 0); add(t, cyl(0.24, 0.42, 2.1 + seed * 0.25, 4), 'slag', 0, 1.15 + seed * 0.12, 0, 0, Math.PI / 4); add(t, cyl(0, 0.24, 0.34, 4), 'slag', 0, 2.36 + seed * 0.25, 0, 0, Math.PI / 4);
      for (const s of [-1, 1]) add(t, box(0.02, 1.2, 0.05, 0.005), 'glow', s * 0.262, 1.2, 0, 0, 0, s * 0.06); add(g, lump(0.3, 0.2, 3, 0.6, seed), 'slag', 0.8, 0.05, 0.35); return g;
    },
    /** A bridge along x, nine tiles long and six wide. Its deck lies level with the ground. */
    bridge() {
      const g = G(); for (let i = 0; i < 9; i++) { const x = (i - 4) * 1.02; add(g, box(0.98, 0.16, 5.9, 0.02), i % 3 === 1 ? 'rust' : 'dark', x, -0.075, 0); for (const z of [-2.2, 2.2]) add(g, box(0.5, 0.02, 0.14, 0.005), 'steel', x, 0.012, z); }
      for (const s of [-1, 1]) {
        const z = s * 3.02; add(g, box(9.3, 0.42, 0.2), 'steel', 0, -0.06, z); add(g, box(8.8, 0.3, 0.26), 'rust', 0, -0.75, s * 2.3); for (let i = 0; i < 8; i++) add(g, box(1.25, 0.09, 0.12, 0.01), 'rust', (i - 3.5) * 1.08, -0.45, s * 2.3, 0, 0, i % 2 ? 0.5 : -0.5);
        for (let i = 0; i < 8; i++) add(g, box(0.08, 0.5, 0.08, 0.01), 'dark', (i - 3.5) * 1.1, 0.38, z); add(g, box(8.6, 0.06, 0.08, 0.01), 'steel', 0, 0.62, z);
        for (const x of [-1, 1]) { add(g, box(0.42, 2.5, 0.42, 0.04), 'dark', x * 4.05, 1, z + s * 0.3); add(g, box(0.54, 0.16, 0.54), 'steel', x * 4.05, 2.28, z + s * 0.3); add(g, sph(0.13, 12, 8), 'glow', x * 4.05, 2.46, z + s * 0.3); add(g, box(0.5, 3.4, 0.5), 'dark', x * 1.7, -2.4, s * 2.3); }
        add(g, tube([[-4.05, 2.2, z + s * 0.3], [-2.2, 1.22, z + s * 0.12], [0, 0.86, z], [2.2, 1.22, z + s * 0.12], [4.05, 2.2, z + s * 0.3]], 0.045, 30), 'steel'); for (const x of [-2.6, -1.3, 1.3, 2.6]) add(g, box(0.03, 0.5 + Math.abs(x) * 0.18, 0.03, 0.005), 'steel', x, 0.72 + Math.abs(x) * 0.08, z + s * 0.08);
      } return g;
    },
    /** The bow of something that did not make it. */
    hulk(seed = 0) {
      const g = G(), t = G(); t.rotation.set(0.24, seed * 0.9, 0.2); g.add(t); add(t, slab([[1.6, 0], [0.7, -0.62], [-0.9, -0.7], [-0.7, -0.2], [-1.05, 0.1], [-0.75, 0.7], [0.7, 0.62]], 0.75, 0.06), 'rust', 0, 0, 0); add(t, slab([[0.7, 0], [0.2, -0.34], [-0.6, -0.36], [-0.6, 0.36], [0.2, 0.34]], 0.4, 0.05), 'dark', 0, 0.76, 0);
      for (let i = 0; i < 4; i++) { const x = -1.05 - i * 0.32; add(t, tube([[x, 0.02, -0.62], [x, 0.7 - i * 0.12, -0.6 + i * 0.05], [x, 0.85 - i * 0.16, -0.1]], 0.05, 10), 'steel'); add(t, tube([[x, 0.02, 0.62], [x, 0.6 - i * 0.1, 0.62]], 0.05, 6), 'steel'); } add(t, box(1.5, 0.07, 0.07), 'steel', -1.4, 0.04, 0); return g;
    },
  };
}
