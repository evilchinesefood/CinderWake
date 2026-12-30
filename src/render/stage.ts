// The one 3D canvas. It outlives matches, so models and shaders are only ever prepared once.
import * as THREE from 'three';
import { BUILDINGS, UNITS } from '../sim/data.ts';
import type { FactionId } from '../sim/data.ts';
import type { Biome } from './biome.ts';
import { kit } from './models.ts';
import { FOG, PAINT } from './palette.ts';
import { Post } from './post.ts';
import { Batch, makeSurface, meld, shared } from './surface.ts';
import type { Model } from './surface.ts';
import { paintNoise } from './terrain.ts';

export type Gfx = 'auto' | 'high' | 'light';
interface Tier { dpr: number; samples: number; shadow: number; bloom: boolean }
const TIERS: Tier[] = [{ dpr: 1, samples: 0, shadow: 0, bloom: false }, { dpr: 1.5, samples: 2, shadow: 1024, bloom: true }, { dpr: 2, samples: 4, shadow: 2048, bloom: true }];
type Kit = Record<string, (seed?: number) => THREE.Group>;

const tint = new THREE.Color();

export class Stage {
  canvas = document.createElement('canvas'); gl: THREE.WebGLRenderer; post: Post; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera();
  surface: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial; sun = new THREE.DirectionalLight('#c4d4f5', 3.6); tier = 2;
  private kit = kit(() => undefined, 0.42) as Kit; private models = new Map<string, Model>(); private icons = new Map<string, string>(); private noise: THREE.WebGLRenderTarget; /** Starts below zero so the first moments of loading do not count. */ private slow = -1; private last = 0; private frames = 0; private spent = 0;
  mode: Gfx = 'auto'; /** Whether big blasts may shake the view. */ shake = true; /** Whether a match runs from dusk into the night. */ nights = true; onRestore: (() => void) | null = null;

  constructor() {
    this.canvas.className = 'field';
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.25; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.autoClear = true;
    shared.uFog.value.set(FOG); this.gl.setClearColor(FOG, 1);
    this.noise = paintNoise(this.gl); shared.uNoise.value = this.noise.texture;
    const m = makeSurface(); this.surface = m.surface; this.depth = m.depth; this.post = new Post(this.gl);
    this.amb = this.light(this.scene); this.sun.castShadow = true; this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.03; this.sun.shadow.radius = 2; this.scene.add(this.sun, this.sun.target);
    // Without a graphics chip, start light. Otherwise start high and step down only if frames run late.
    const info = this.gl.getContext().getExtension('WEBGL_debug_renderer_info');
    if (/swiftshader|llvmpipe|software|basic render/i.test(info ? String(this.gl.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL)) : '')) this.tier = 0;
    this.canvas.addEventListener('webglcontextrestored', () => { this.noise = paintNoise(this.gl); shared.uNoise.value = this.noise.texture; this.onRestore?.(); });
  }
  private amb: [THREE.HemisphereLight, THREE.DirectionalLight];
  private light(s: THREE.Scene): [THREE.HemisphereLight, THREE.DirectionalLight] { const sky = new THREE.HemisphereLight('#a0b0d0', '#3a2f2a', 1.7), warm = new THREE.DirectionalLight('#ff9a5a', 0.6); warm.position.set(11, 5, 8); s.add(sky, warm); return [sky, warm]; }
  /** Lights the scene for one map, at dusk. */
  mood(b: Biome) {
    this.bio = b; if (b.veil) { const c = new THREE.Color(b.veil[0]); this.post.veil.set(c.r, c.g, c.b, b.veil[1]); } else this.post.veil.set(0, 0, 0, 0);
    const [sky, warm] = this.amb; sky.groundColor.set(b.under); warm.color.set(b.warm); shared.uFog.value.set(b.fog); this.gl.setClearColor(b.fog, 1); this.post.heat = b.heat; this.hour(0);
  }
  private dark = 0;
  /** How far the night has come, 0 at dusk to 1. The last of the sun is warm; what follows is blue and faint, so lamps, crystals and gunfire carry the picture. */
  hour(night: number, warm = (1 - night) ** 2) {
    const b = this.bio; if (!b) return; const [sky] = this.amb, n = (this.dark = night), up = warm; shared.uNight.value = n;
    this.sun.color.set(b.sun).lerp(tint.set('#ff9c5e'), 0.24 * up).lerp(tint.set('#7d9bff'), 0.6 * n); sky.color.set(b.sky).lerp(tint.set('#5f78c8'), 0.45 * n);
    this.post.grade.set(b.grade[0] * (1 - 0.05 * n), b.grade[1] * (1 - 0.01 * n), b.grade[2] * (1 + 0.05 * n)); this.flare(0);
  }
  private bio: Biome | null = null;
  /** Lifts the light for a moment: lightning, or fire bursting out of the ground. 0 is normal. */
  flare(k: number) {
    const b = this.bio, [sky, warm] = this.amb, n = this.dark; if (!b) return; const hot = b.storm === 1;
    // Lightning is as bright at night as it is at dusk.
    this.sun.intensity = b.sunK * (1 - 0.56 * n + k * (hot ? 0.12 : 1.1)); sky.intensity = b.skyK * (1 - 0.44 * n + k * (hot ? 0.2 : 1.5)); warm.intensity = b.warmK * (1 - 0.5 * n + k * (hot ? 1.6 : 0));
  }
  get level() { return TIERS[this.mode === 'high' ? 2 : this.mode === 'light' ? 0 : this.tier]; }
  drawHeight = 1;
  resize(w: number, viewportHeight: number) {
    // Show more ground below the play area without stretching it or shifting taps.
    const h = this.drawHeight = Math.max(viewportHeight, this.canvas.getBoundingClientRect().height);
    const t = this.level, d = Math.min(t.dpr, window.devicePixelRatio || 1); this.gl.setPixelRatio(d); this.gl.setSize(w, h, false);
    this.post.resize(Math.max(1, Math.round(w * d)), Math.max(1, Math.round(h * d)), t.samples, t.bloom);
    this.sun.castShadow = t.shadow > 0; if (t.shadow && this.sun.shadow.mapSize.x !== t.shadow) { this.sun.shadow.mapSize.set(t.shadow, t.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.cam.setViewOffset(w, viewportHeight, 0, 0, w, h);
  }
  /** Watches real frame times. Returns true when the picture should drop a level. */
  pace(): boolean {
    const now = performance.now(), dt = (now - this.last) / 1000; this.last = now;
    // A gap this long means the game was in the background, not that drawing was slow.
    if (this.mode !== 'auto' || this.tier === 0 || dt > 0.6) return false;
    this.spent += dt; this.frames++; if (this.spent < 1.2) return false;
    const mean = this.spent / this.frames; this.frames = this.spent = 0;
    // Some phones cap at 30 frames per second to save power, which is not a reason to look worse.
    this.slow = mean > 0.039 ? this.slow + 1 : 0; if (this.slow < 2) return false;
    this.slow = -1; this.tier--; return true;
  }
  private fine: Kit | null = null;
  /** `fine` cuts the model smoother, for looking at one up close. */
  model(name: string, f: FactionId, alt = false, seed?: number, fine = false): Model {
    const key = `${name}|${f}|${alt}|${seed ?? ''}|${fine}`; let m = this.models.get(key);
    if (!m) { m = meld((fine ? (this.fine ??= kit(() => undefined, 1) as Kit) : this.kit)[name](seed), f, alt); this.models.set(key, m); } return m;
  }
  /** Model scale that fits a unit's or building's place in the rules. */
  scale(id: string): number {
    const u = UNITS[id], b = BUILDINGS[id], m = this.model(id, (u ?? b).faction);
    return u ? (u.radius * 1.56) / ((m.rx + m.rz) / 2) : (b.size / 2) * (b.faction === 'bloom' ? 1.1 : 0.98) / Math.min(Math.max(m.rx, m.rz), b.faction === 'compact' ? 1.45 : 9); // cables may run past the walls
  }
  /** Small portrait for buttons, drawn from the real model in its owner's paint: yours, or the enemy's. `alt` is for mirror matches. */
  icon(id: string, foe = false, alt = false): string {
    const key = `${id}|${foe}|${alt}`, hit = this.icons.get(key); if (hit) return hit;
    const f = (UNITS[id] ?? BUILDINGS[id]).faction, m = this.model(id, f, alt), N = 192, rt = new THREE.WebGLRenderTarget(N, N, { samples: 4, type: THREE.HalfFloatType }), flat = new THREE.WebGLRenderTarget(N, N);
    const s = new THREE.Scene(), one = new Batch(s, m, this.surface, this.depth), yaw = UNITS[id] ? 0.55 : 1.15, turn = new THREE.Matrix4().makeRotationY(-yaw); one.put(0, 0, 0, yaw, 1, { team: new THREE.Color(PAINT[foe ? 1 : 0]), lit: 0.3 }); one.commit(); this.light(s); const sun = new THREE.DirectionalLight('#dbe6ff', 4.6); sun.position.set(-6, 11, 7); s.add(sun);
    const box = m.geo.boundingBox!.clone().applyMatrix4(turn), c = box.getCenter(new THREE.Vector3()), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60); eye.position.copy(c).add(new THREE.Vector3(0, 12, 12)); eye.lookAt(c); eye.updateMatrixWorld();
    let r = 0; const v = new THREE.Vector3(), p = m.geo.attributes.position; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(turn).applyMatrix4(eye.matrixWorldInverse); r = Math.max(r, Math.abs(v.x), Math.abs(v.y)); }
    r *= 1.04; eye.left = eye.bottom = -r; eye.right = eye.top = r; eye.updateProjectionMatrix();
    const { gl } = this, fog = shared.uFogOn.value, tone = new THREE.ShaderMaterial({ uniforms: { t: { value: rt.texture } }, depthTest: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;varying vec2 u;void main(){vec4 c=texture2D(t,u);vec3 x=c.rgb/max(c.a,.001)*1.15;x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);gl_FragColor=vec4(pow(x,vec3(.4545)),c.a);}' });
    const haze = shared.uHaze.value.y, glow = shared.uGlowK.value, night = shared.uNight.value; shared.uHaze.value.y = shared.uGlowK.value = shared.uNight.value = 0; shared.uFogOn.value = 0; gl.setClearColor('#000000', 0); gl.setRenderTarget(rt); gl.clear(); gl.render(s, eye);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tone), qs = new THREE.Scene(); q.frustumCulled = false; qs.add(q); gl.setRenderTarget(flat); gl.clear(); gl.render(qs, new THREE.Camera());
    const px = new Uint8Array(N * N * 4); gl.readRenderTargetPixels(flat, 0, 0, N, N, px); gl.setRenderTarget(null); gl.setClearColor(shared.uFog.value, 1); shared.uFogOn.value = fog; shared.uHaze.value.y = haze; shared.uGlowK.value = glow; shared.uNight.value = night;
    const big = document.createElement('canvas'); big.width = big.height = N; const g = big.getContext('2d')!, d = g.createImageData(N, N);
    for (let y = 0; y < N; y++) d.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4); g.putImageData(d, 0, 0);
    const out = document.createElement('canvas'); out.width = out.height = 128; const o = out.getContext('2d')!; o.imageSmoothingQuality = 'high'; o.drawImage(big, 0, 0, 128, 128);
    for (const x of [rt, flat, one]) x.dispose(); tone.dispose(); q.geometry.dispose();
    const url = out.toDataURL(); this.icons.set(key, url); return url;
  }
}
let one: Stage | null = null;
export const stage = (): Stage => (one ??= new Stage());
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
/** Portrait of a unit or building, or a blank one where 3D is unavailable. */
export function icon(id: string, foe = false, alt = false): string { try { return stage().icon(id, foe, alt); } catch { return BLANK; } }
