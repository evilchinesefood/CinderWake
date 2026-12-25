// Original 3D models for Cinderwake, built from code. Units face +x, y is up, 1 unit = 1 map tile.
// `m(name)` returns the material for a surface, so one model works in every art style.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const T = Math.PI * 2;
export function kit(m) {
  const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m(mat)); o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = o.receiveShadow = true; o.userData.mat = mat; g.add(o); return o;
  };
  const box = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
  const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
  const sph = (r, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);
  const tor = (r, t, arc = T, n = 40) => new THREE.TorusGeometry(r, t, 10, n, arc);
  const tube = (pts, r, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 8);
  /** Flat outline given as x,z pairs, extruded upward with a beveled edge. */
  const slab = (pts, h, bev = 0.03) => {
    const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2); g.translate(0, bev, 0); return g;
  };
  /** Sphere pushed in and out by waves, for anything grown rather than built. */
  const lump = (r, amp, freq, sy = 1, seed = 0) => {
    const g = new THREE.SphereGeometry(r, 56, 36), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), e = v.y / r, flat = Math.sqrt(Math.max(0, 1 - e * e));
      const k = 1 + amp * flat * (Math.sin(a * freq + seed) + 0.4 * Math.sin(a * freq * 2 + e * 5 + seed)) + amp * 0.35 * Math.sin(e * 9 + seed);
      p.setXYZ(i, v.x * k, v.y * k * sy, v.z * k);
    }
    g.computeVertexNormals(); return g;
  };
  const lathe = (pts, n = 40) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
  const track = (g, z, len = 1.1, h = 0.26, w = 0.24) => {
    add(g, box(len, h, w, 0.12), 'dark', 0, h / 2 + 0.01, z);
    for (let i = 0; i < 9; i++) add(g, box(0.05, 0.03, w + 0.03, 0.01), 'steel', -len / 2 + 0.12 + (i * (len - 0.24)) / 8, h + 0.012, z);
    for (const x of [-0.36, -0.12, 0.12, 0.36]) add(g, cyl(0.085, 0.085, w + 0.04, 14), 'steel', x * len, h / 2, z, Math.PI / 2);
  };
  const G = () => new THREE.Group();

  const M = {
    // ---- The Compact: salvage plate, treads, work lamps
    riveter() {
      const g = G();
      for (const z of [-0.2, 0.2]) { add(g, box(0.34, 0.09, 0.17), 'dark', 0.03, 0.05, z); add(g, box(0.12, 0.3, 0.12), 'steel', -0.04, 0.2, z, 0, 0, 0.25); }
      add(g, slab([[-0.36, -0.14], [-0.18, -0.33], [0.2, -0.24], [0.3, 0], [0.2, 0.24], [-0.18, 0.33], [-0.36, 0.14]], 0.3), 'hull', 0, 0.32, 0);
      add(g, box(0.3, 0.12, 0.28), 'trim', -0.08, 0.66, 0); add(g, box(0.05, 0.05, 0.16, 0.01), 'glow', 0.09, 0.665, 0);
      add(g, cyl(0.065, 0.065, 0.72, 14), 'steel', 0.32, 0.5, 0.33, 0, 0, Math.PI / 2); add(g, cyl(0.095, 0.095, 0.2, 14), 'dark', 0.6, 0.5, 0.33, 0, 0, Math.PI / 2);
      add(g, box(0.34, 0.19, 0.17), 'hull', 0.04, 0.5, 0.33); add(g, cyl(0.13, 0.13, 0.16, 18), 'trim', -0.12, 0.52, -0.38, Math.PI / 2);
      add(g, cyl(0.045, 0.06, 0.24, 10), 'dark', -0.32, 0.74, 0.13); return g;
    },
    breaker() {
      const g = G(); track(g, -0.3, 0.86); track(g, 0.3, 0.86);
      add(g, slab([[-0.42, -0.26], [0.22, -0.3], [0.22, 0.3], [-0.42, 0.26]], 0.34), 'hull', 0, 0.22, 0); add(g, box(0.3, 0.16, 0.3), 'trim', -0.16, 0.63, 0); add(g, box(0.04, 0.05, 0.2, 0.01), 'glow', 0.0, 0.64, 0);
      for (const z of [-0.2, 0.2]) add(g, cyl(0.04, 0.04, 0.3, 10), 'steel', 0.33, 0.36, z, 0, 0, Math.PI / 2);
      const s = add(g, slab([[0, -0.52], [0.13, -0.38], [0.16, 0], [0.13, 0.38], [0, 0.52], [-0.05, 0.52], [0.06, 0], [-0.05, -0.52]], 0.62), 'hull', 0.44, 0.08, 0); s.rotation.z = -0.1;
      for (const z of [-0.26, 0, 0.26]) add(g, box(0.05, 0.46, 0.05), 'trim', 0.6, 0.38, z, 0, 0, -0.1);
      add(g, cyl(0.045, 0.06, 0.2, 10), 'dark', -0.36, 0.68, -0.14); return g;
    },
    skiff() {
      const g = G();
      add(g, slab([[0.72, 0], [0.1, -0.24], [-0.5, -0.27], [-0.5, 0.27], [0.1, 0.24]], 0.17), 'hull', 0, 0.3, 0); add(g, slab([[0.3, 0], [-0.02, -0.13], [-0.32, -0.11], [-0.32, 0.11], [-0.02, 0.13]], 0.15), 'trim', 0, 0.45, 0);
      add(g, box(0.05, 0.05, 0.12, 0.01), 'glow', 0.12, 0.55, 0);
      for (const z of [-0.36, 0.36]) { add(g, cyl(0.1, 0.13, 0.46, 16), 'dark', -0.24, 0.34, z, 0, 0, Math.PI / 2); add(g, cyl(0.075, 0.075, 0.03, 16), 'glow', -0.48, 0.34, z, 0, 0, Math.PI / 2); }
      add(g, cyl(0.03, 0.03, 0.4, 8), 'steel', 0.42, 0.27, 0.12, 0, 0, Math.PI / 2); return g;
    },
    pilehammer() {
      const g = G(); track(g, -0.4, 1.2, 0.32, 0.28); track(g, 0.4, 1.2, 0.32, 0.28);
      add(g, slab([[-0.52, -0.28], [0.44, -0.28], [0.54, 0], [0.44, 0.28], [-0.52, 0.28]], 0.24), 'hull', 0, 0.22, 0); add(g, cyl(0.3, 0.34, 0.16, 24), 'trim', -0.08, 0.52, 0);
      const t = G(); t.position.set(-0.12, 0.6, 0); t.rotation.z = 0.5; g.add(t);
      add(t, box(0.4, 0.3, 0.36), 'hull'); add(t, cyl(0.13, 0.17, 0.78, 20), 'steel', 0.46, 0, 0, 0, 0, -Math.PI / 2); add(t, cyl(0.185, 0.185, 0.16, 20), 'hull', 0.8, 0, 0, 0, 0, Math.PI / 2); add(t, cyl(0.1, 0.1, 0.02, 20), 'black', 0.885, 0, 0, 0, 0, Math.PI / 2);
      for (const z of [-0.23, 0.23]) add(g, cyl(0.03, 0.03, 0.44, 8), 'steel', 0.12, 0.62, z, 0, 0, 0.9);
      add(g, box(0.05, 0.07, 0.16, 0.01), 'glow', 0.5, 0.38, 0); return g;
    },
    gallows() {
      const g = G();
      add(g, slab([[0.72, -0.1], [0.72, 0.1], [0.05, 0.2], [-0.35, 0.12], [-0.35, -0.12], [0.05, -0.2]], 0.24), 'hull', 0, 0, 0); add(g, box(0.26, 0.11, 0.18), 'trim', 0.2, 0.27, 0); add(g, box(0.04, 0.05, 0.13, 0.01), 'glow', 0.34, 0.27, 0);
      for (const s of [-1, 1]) {
        add(g, slab([[0.02, 0.1 * s], [-0.12, 0.12 * s], [-0.62, 0.66 * s], [-0.36, 0.7 * s]], 0.09), 'hull', 0, 0.09, 0);
        add(g, cyl(0.19, 0.16, 0.18, 22), 'dark', -0.5, 0.13, 0.7 * s); add(g, tor(0.19, 0.03), 'trim', -0.5, 0.22, 0.7 * s, Math.PI / 2); add(g, cyl(0.13, 0.13, 0.02, 20), 'glow', -0.5, 0.03, 0.7 * s);
      }
      add(g, box(0.06, 0.2, 0.06), 'steel', 0.28, -0.1, 0); add(g, cyl(0.055, 0.055, 0.6, 12), 'steel', 0.4, -0.2, 0, 0, 0, Math.PI / 2); add(g, box(0.24, 0.14, 0.16), 'dark', 0.24, -0.2, 0); return g;
    },
    hauler() {
      const g = G(); track(g, -0.2, 0.6, 0.18, 0.14); track(g, 0.2, 0.6, 0.18, 0.14); add(g, box(0.5, 0.22, 0.34), 'hull', -0.04, 0.27, 0); add(g, box(0.18, 0.16, 0.26), 'trim', 0.08, 0.44, 0); add(g, box(0.03, 0.05, 0.18, 0.01), 'glow', 0.18, 0.45, 0);
      for (const z of [-0.14, 0.14]) add(g, box(0.28, 0.05, 0.05), 'steel', 0.34, 0.2, z, 0, z * -1.2, 0); add(g, new THREE.OctahedronGeometry(0.11), 'cinder', -0.2, 0.44, 0); return g;
    },
    muster() {
      const g = G(); add(g, slab([[-1.4, -1.4], [1.1, -1.4], [1.4, -1.1], [1.4, 1.4], [-1.1, 1.4], [-1.4, 1.1]], 0.16, 0.05), 'dark');
      add(g, box(2, 0.85, 1.9, 0.05), 'hull', -0.1, 0.56, 0);
      for (const s of [-1, 1]) { add(g, box(2.14, 0.09, 1.12, 0.03), 'trim', -0.1, 1.2, 0.48 * s, 0.42 * s); for (let i = 0; i < 5; i++) add(g, box(0.07, 0.07, 1.1, 0.02), 'steel', -0.95 + i * 0.425, 1.25, 0.48 * s, 0.42 * s); }
      add(g, box(0.12, 0.66, 1.0, 0.02), 'black', 0.9, 0.5, 0); for (let i = 0; i < 4; i++) add(g, box(0.04, 0.03, 0.96, 0.01), 'glow', 0.965, 0.28 + i * 0.16, 0);
      for (const z of [-0.62, 0.62]) add(g, box(0.18, 0.9, 0.14), 'steel', 0.94, 0.6, z);
      for (const [x, z] of [[-0.75, -0.7], [-0.45, -0.7]]) { add(g, cyl(0.11, 0.14, 0.8, 16), 'steel', x, 1.45, z); add(g, cyl(0.12, 0.12, 0.05, 16), 'dark', x, 1.86, z); }
      add(g, cyl(0.06, 0.08, 1.7, 10), 'steel', 1.18, 0.95, -1.1); add(g, box(1.1, 0.09, 0.09), 'steel', 0.75, 1.78, -1.1); add(g, cyl(0.014, 0.014, 0.6, 6), 'dark', 0.34, 1.45, -1.1); add(g, box(0.26, 0.2, 0.26), 'trim', 0.34, 1.06, -1.1);
      for (const [x, z] of [[1.24, 1.24], [-1.24, 1.2]]) { add(g, cyl(0.03, 0.03, 0.5, 8), 'steel', x, 0.35, z); add(g, sph(0.07, 12, 8), 'glow', x, 0.63, z); } return g;
    },
    nailmast() {
      const g = G(); add(g, cyl(0.72, 0.88, 0.26, 8), 'dark', 0, 0.13, 0); add(g, cyl(0.34, 0.5, 0.6, 8), 'hull', 0, 0.5, 0); add(g, tor(0.42, 0.035), 'glow', 0, 0.8, 0, Math.PI / 2);
      add(g, box(0.62, 0.36, 0.5, 0.05), 'hull', -0.05, 1.02, 0); add(g, box(0.3, 0.12, 0.3), 'trim', -0.12, 1.25, 0);
      for (const z of [-0.14, 0.14]) { add(g, cyl(0.05, 0.06, 0.8, 12), 'steel', 0.6, 1.04, z, 0, 0, Math.PI / 2); add(g, cyl(0.08, 0.08, 0.14, 12), 'dark', 0.96, 1.04, z, 0, 0, Math.PI / 2); } return g;
    },
    // ---- The Bloom: shells, caps, fronds. Rooted sea life, no jaws or claws.
    husk() {
      const g = G(); for (let i = 0; i < 9; i++) { const a = (i / 9) * T; add(g, tube([[Math.cos(a) * 0.12, 0.2, Math.sin(a) * 0.12], [Math.cos(a) * 0.3, 0.14, Math.sin(a) * 0.3], [Math.cos(a + 0.25) * 0.42, 0.02, Math.sin(a + 0.25) * 0.42]], 0.042, 10), 'skin'); }
      add(g, lump(0.32, 0.12, 7, 0.95), 'shell', 0, 0.4, 0); for (const [r, y] of [[0.3, 0.5], [0.22, 0.64], [0.12, 0.73]]) add(g, tor(r, 0.04, T, 30), 'skin', 0, y, 0, Math.PI / 2);
      add(g, sph(0.13, 18, 12), 'core', 0.24, 0.42, 0); add(g, tor(0.15, 0.04, T, 22), 'skin', 0.27, 0.42, 0, 0, Math.PI / 2); return g;
    },
    spitcap() {
      const g = G(); add(g, lathe([[0.24, 0], [0.13, 0.08], [0.09, 0.3], [0.12, 0.46]]), 'skin');
      const c = G(); c.position.set(0.02, 0.46, 0); c.rotation.z = -0.42; g.add(c);
      add(c, lathe([[0, 0.24], [0.14, 0.22], [0.28, 0.13], [0.36, 0], [0.34, -0.05], [0.2, 0.02], [0.04, 0.03]]), 'shell');
      for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.09 + (i % 3) * 0.075; add(c, sph(0.03 + (i % 2) * 0.014, 10, 8), 'spot', Math.cos(a) * r, 0.225 - r * 0.42, Math.sin(a) * r); }
      add(c, sph(0.09, 14, 10), 'core', 0.33, 0.07, 0); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.7; add(g, tube([[0, 0.05, 0], [Math.cos(a) * 0.2, 0.05, Math.sin(a) * 0.2], [Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33]], 0.034, 8), 'skin'); } return g;
    },
    threadling() {
      const g = G(); for (let k = 0; k < 4; k++) { const a = (k / 4) * T, p = []; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([0.42 - t * 0.95, 0.17 + Math.sin(t * 7 + a) * 0.075 + 0.05, Math.cos(t * 7 + a) * 0.09 * (1 - t * 0.2) + (t > 0.7 ? (t - 0.7) * Math.sin(a + 0.6) * 0.9 : 0)]); } add(g, tube(p, 0.05 - k * 0.004, 26), k % 2 ? 'skin' : 'shell'); }
      add(g, sph(0.095, 14, 10), 'core', 0.38, 0.23, 0); return g;
    },
    burstpod() {
      const g = G(); add(g, lump(0.5, 0.1, 5, 0.62, 1), 'shell', 0, 0.3, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * T; add(g, tube([[Math.cos(a) * 0.36, 0.2, Math.sin(a) * 0.36], [Math.cos(a) * 0.56, 0.12, Math.sin(a) * 0.56], [Math.cos(a + 0.2) * 0.68, 0.02, Math.sin(a + 0.2) * 0.68]], 0.06, 10), 'skin'); }
      for (const [x, z, r] of [[0.2, -0.2, 0.2], [0.22, 0.2, 0.17], [-0.16, 0.02, 0.24]]) { add(g, lathe([[r * 1.3, 0], [r * 1.02, 0.14], [r * 1.08, 0.22]], 26), 'skin', x, 0.46, z); add(g, sph(r, 20, 14), 'core', x, 0.66, z); } return g;
    },
    driftveil() {
      const g = G(); add(g, lathe([[0, 0.3], [0.2, 0.27], [0.36, 0.13], [0.42, -0.04], [0.37, -0.07], [0.3, 0.04], [0, 0.12]]), 'veil'); add(g, sph(0.13, 16, 12), 'core', 0, 0.1, 0);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * T, r = 0.34; add(g, tube([[Math.cos(a) * r, -0.03, Math.sin(a) * r], [Math.cos(a) * r * 0.8 - 0.12, -0.24, Math.sin(a) * r * 0.9], [Math.cos(a) * r * 0.6 - 0.36, -0.36 - (i % 3) * 0.06, Math.sin(a) * r * 1.05]], 0.022, 14), 'skin'); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * T; add(g, sph(0.035, 8, 6), 'spot', Math.cos(a) * 0.4, -0.04, Math.sin(a) * 0.4); } return g;
    },
    heartreef() {
      const g = G();
      for (const [n, r, y, s, tilt] of [[11, 1.12, 0.12, 0.62, 0.5], [9, 0.78, 0.34, 0.54, 0.95], [7, 0.44, 0.62, 0.44, 1.25]]) for (let i = 0; i < n; i++) {
        const a = (i / n) * T + r, h = G(); h.position.set(Math.cos(a) * r, y, Math.sin(a) * r); h.rotation.y = -a; g.add(h);
        const p = add(h, lump(s, 0.07, 5, 0.22, i), i % 2 ? 'shell' : 'skin'); p.scale.set(0.95, 1, 0.68); p.rotation.z = tilt;
      }
      add(g, lump(0.44, 0.09, 8, 1), 'core', 0, 1.0, 0); for (let i = 0; i < 9; i++) { const a = (i / 9) * T + 0.3; add(g, tube([[Math.cos(a) * 1.2, 0.14, Math.sin(a) * 1.2], [Math.cos(a) * 1.6, 0.1, Math.sin(a) * 1.6], [Math.cos(a + 0.2) * 2.05, 0.0, Math.sin(a + 0.2) * 2.05]], 0.1, 12), 'skin'); } return g;
    },
    barbpolyp() {
      const g = G(); add(g, lump(0.62, 0.12, 6, 0.4), 'shell', 0, 0.16, 0); add(g, lathe([[0.36, 0], [0.22, 0.3], [0.2, 0.7], [0.32, 0.92]]), 'skin', 0, 0.1, 0); add(g, sph(0.25, 18, 14), 'core', 0, 1.05, 0);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * T; add(g, tube([[Math.cos(a) * 0.26, 0.95, Math.sin(a) * 0.26], [Math.cos(a) * 0.5, 1.18, Math.sin(a) * 0.5], [Math.cos(a) * 0.66, 1.42, Math.sin(a) * 0.66]], 0.036, 10), i % 2 ? 'skin' : 'spot'); } return g;
    },
    // ---- The Choir: tuned masses and resonant arcs that hang apart from each other
    dirge() {
      const g = G(); add(g, lathe([[0, 0], [0.1, 0.24], [0.27, 0.62], [0.1, 1.0], [0, 1.26]], 6), 'stone'); add(g, sph(0.1, 16, 12), 'core', 0.23, 0.63, 0);
      for (const s of [0, Math.PI]) { const o = add(g, tor(0.47, 0.055, 1.7, 26), 'metal', 0, 0.63, 0); o.rotation.set(Math.PI / 2, 0, s - 0.85); } add(g, tor(0.34, 0.018), 'hum', 0, 0.63, 0, Math.PI / 2); return g;
    },
    cantor() {
      const g = G(); add(g, lathe([[0, 0.12], [0.13, 0.36], [0.17, 0.6], [0.05, 0.86], [0, 0.92]], 5), 'stone'); add(g, sph(0.075, 14, 10), 'core', 0.12, 0.62, 0);
      for (const [x, r] of [[0.26, 0.2], [0.42, 0.29]]) { const o = add(g, tor(r, 0.03, 2.4, 22), x < 0.3 ? 'metal' : 'hum', x - 0.12, 0.6, 0); o.rotation.set(0, Math.PI / 2, 0.37); } add(g, tor(0.24, 0.028, 4.4, 26), 'metal', -0.02, 0.3, 0, Math.PI / 2); return g;
    },
    requiem() {
      const g = G(); add(g, lathe([[0, -0.36], [0.13, -0.1], [0.19, 0.1], [0, 0.44]], 6), 'stone', 0, 0, 0, 0, 0, -1.2); add(g, sph(0.12, 16, 12), 'core', 0.08, 0.06, 0);
      for (const [r, t] of [[0.48, 0.05], [0.7, 0.035]]) { const o = add(g, tor(r, t, 3.5, 36), r < 0.6 ? 'metal' : 'hum', -0.05, 0, 0); o.rotation.set(Math.PI / 2, 0, -1.75); } return g;
    },
    // ---- World
    cinder() { const g = G(); for (const [x, z, h, r, t] of [[0, 0, 0.8, 0.17, 0.08], [0.2, 0.1, 0.52, 0.13, -0.42], [-0.2, 0.06, 0.6, 0.13, 0.4], [0.04, -0.21, 0.4, 0.11, 0.1], [-0.04, 0.24, 0.36, 0.1, -0.1]]) add(g, lathe([[0, 0], [r, 0.04], [r * 0.86, h * 0.72], [0, h]], 6), 'cinder', x, -0.05, z, z * 1.6, x * 9, -t); return g; },
    well() { const g = G(); add(g, tor(0.86, 0.16, T, 40), 'rock', 0, 0.04, 0, Math.PI / 2); add(g, cyl(0.82, 0.82, 0.06, 40), 'ichor', 0, 0.03, 0); add(g, tor(0.52, 0.02), 'ichorline', 0, 0.075, 0, Math.PI / 2); add(g, tor(0.28, 0.02), 'ichorline', 0, 0.075, 0, Math.PI / 2); return g; },
    rock(seed = 0) { const g = G(), geo = new THREE.IcosahedronGeometry(1, 2), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.2 * Math.sin(x * 4 + seed) * Math.cos(z * 3.4 + seed) + 0.12 * Math.sin(y * 7 + x * 3 + seed); p.setXYZ(i, x * k, y * k * 0.75, z * k); } geo.computeVertexNormals(); add(g, geo, 'rock'); return g; },
  };
  return M;
}
