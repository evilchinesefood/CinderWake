// Everything the war leaves on the ground: tracks, footprints, burns and craters. Each one is stamped once
// into a single texture over the whole map, so a mark costs nothing after it is made and lasts all match.
import * as THREE from 'three';
import type { UnitDef } from '../sim/data.ts';
import { shared } from './surface.ts';

export const PRINT = { tread: 0, foot: 1, trail: 2, groove: 3, burn: 4, crater: 5 } as const;
export type Print = keyof typeof PRINT;
const MAX = 400, STRIDE = 8;
/** How a unit marks the ground: kind, how far apart, half width, and how deep. Flyers leave nothing. */
const GAIT: Record<string, [Print, number, number, number]> = {
  breaker: ['tread', 0.5, 0.52, 0.62], pilehammer: ['tread', 0.6, 0.72, 0.75], hauler: ['tread', 0.4, 0.3, 0.16], riveter: ['foot', 0.42, 0.17, 0.8], skiff: ['groove', 0.7, 0.34, 0.4],
  husk: ['trail', 0.5, 0.36, 0.5], spitcap: ['trail', 0.45, 0.24, 0.45], threadling: ['groove', 0.5, 0.18, 0.6], burstpod: ['trail', 0.6, 0.56, 0.6], tender: ['trail', 0.45, 0.22, 0.13],
  dirge: ['groove', 0.7, 0.4, 0.55], cantor: ['groove', 0.7, 0.26, 0.5], shrill: ['groove', 0.7, 0.22, 0.5], knell: ['groove', 0.7, 0.5, 0.62], murmur: ['groove', 0.7, 0.2, 0.13],
};

export class Prints {
  private rt: THREE.WebGLRenderTarget; private gl: THREE.WebGLRenderer; private data = new Float32Array(MAX * STRIDE); private buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); private geo = new THREE.InstancedBufferGeometry(); private mat: THREE.ShaderMaterial;
  private scene = new THREE.Scene(); private cam = new THREE.Camera(); private n = 0; private wait = 0; private last = new Map<number, { x: number; y: number; side: number; seen: number }>(); private beat = 0;

  /** `wide` is the texture's width in pixels. The map is `w` by `h` tiles. */
  constructor(gl: THREE.WebGLRenderer, w: number, h: number, wide: number) {
    this.gl = gl; this.rt = new THREE.WebGLRenderTarget(wide, Math.round((wide * h) / w), { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.buf.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); this.geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    // Red is pressed ground, green is burnt, blue is pale upturned dust. Each layer only ever adds up, and never past full.
    this.mat = new THREE.ShaderMaterial({ uniforms: { uNoise: shared.uNoise, size: { value: new THREE.Vector2(w, h) } }, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
      vertexShader: 'attribute vec4 iA,iB;uniform vec2 size;varying vec2 q,p;varying vec4 k;void main(){q=position.xy;k=vec4(iB.xyz,iA.w/iA.z);float c=cos(iB.y),s=sin(iB.y);vec2 o=q*iA.zw;p=iA.xy+vec2(c*o.x-s*o.y,s*o.x+c*o.y);gl_Position=vec4(p/size*2.-1.,0.,1.);}',
      fragmentShader: `uniform sampler2D uNoise;varying vec2 q,p;varying vec4 k;
void main(){float t=k.x,l=length(q),n=texture2D(uNoise,p*.33).r,g=texture2D(uNoise,p*1.3).g;vec3 o=vec3(0.);vec2 e=abs(q);
if(t<.5){float belt=smoothstep(.4,.46,e.y)*smoothstep(1.,.94,e.y);o.r=belt*(.5+.5*step(.4,fract(q.x*1.5+.25)))*smoothstep(1.02,.94,e.x);o.b=.55*smoothstep(.3,.37,e.y)*smoothstep(.44,.38,e.y)*smoothstep(1.,.8,e.x)*(.4+.6*g);}
else if(t<1.5)o.r=smoothstep(1.,.75,l);
else if(t<2.5){float w=l+(n-.5)*.9;o.r=smoothstep(.85,.5,w)*(.55+.6*g);o.b=.35*smoothstep(.7,.86,w)*smoothstep(1.,.88,l)*g;}
else if(t<3.5){float line=smoothstep(1.,.2,e.y+(n-.5)*.7);o.r=line*smoothstep(1.,.75,e.x)*.8;o.b=.4*smoothstep(.55,.8,e.y)*smoothstep(1.,.85,e.y)*smoothstep(1.,.6,e.x)*g;}
else if(t<4.5){
  // Soot thrown outward: a solid middle, streaks around it, and a few flecks past the edge.
  float a=atan(q.y,q.x),ray=texture2D(uNoise,vec2(a*1.1+k.y,l*.18)).r;o.g=smoothstep(.62,.36,l+(n-.5)*.6)*(.75+.35*g)+smoothstep(1.,.5,l+(.62-ray)*1.5)*smoothstep(1.,.75,l)*.6;}
else{
  // A bowl lit from the upper left, like everything else: near wall dark, far wall bright, then rays of thrown dust.
  float a=atan(q.y,q.x),r=l+(n-.5)*.2,bowl=smoothstep(.5,.36,r),rim=smoothstep(.4,.49,r)*smoothstep(.66,.53,r),c=cos(k.y),s=sin(k.y),lit=dot(q/max(l,.01),vec2(-.72*c-.69*s,.72*s-.69*c));
  float ray=smoothstep(.35,.75,texture2D(uNoise,vec2(a*.9+k.y,.3)).r)*smoothstep(1.,.45,r)*smoothstep(.4,.55,r);
  o.g=clamp(bowl*smoothstep(-.75,.5,lit+(.3-r)*.8)+rim*smoothstep(.1,.8,-lit)*.8+.45*smoothstep(1.,.5,r+(.5-n)*.5)*(1.-bowl)*(1.-rim),0.,1.);o.b=clamp(rim*smoothstep(-.2,.7,lit)*1.+bowl*smoothstep(.1,.9,-lit)*.55+ray*.5,0.,1.);
}
gl_FragColor=vec4(clamp(o*k.z,0.,1.),0.);}` });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m); this.wipe();
  }
  get texture() { return this.rt.texture; }
  /** Starts clean. Also needed after the browser takes the graphics chip away and gives it back. */
  wipe() {
    const { gl } = this, was = gl.getClearColor(new THREE.Color()), a = gl.getClearAlpha(); gl.setClearColor('#000000', 0); gl.setRenderTarget(this.rt); gl.clear(); gl.setRenderTarget(null); gl.setClearColor(was, a);
  }
  stamp(kind: Print, x: number, y: number, rx: number, ry: number, rot: number, k: number) { if (this.n < MAX) this.data.set([x, y, rx, ry, PRINT[kind], rot, k, 0], this.n++ * STRIDE); }
  /** Follows a unit and marks each step it takes. Call only for units the player can see. */
  walk(id: number, def: UnitDef, x: number, y: number) {
    const g = GAIT[def.id]; if (!g) return; const p = this.last.get(id); if (!p) { this.last.set(id, { x, y, side: 1, seen: this.beat }); return; }
    const [kind, gap, half, deep] = g, dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); p.seen = this.beat;
    // A long jump means it was out of sight in between, so nothing is known about the way it took.
    if (d > gap * 4) { p.x = x; p.y = y; return; } if (d < gap) return;
    const a = Math.atan2(dy, dx), mx = (x + p.x) / 2, my = (y + p.y) / 2; p.side = -p.side; p.x = x; p.y = y;
    if (kind === 'foot') this.stamp(kind, x - Math.sin(a) * half * p.side, y + Math.cos(a) * half * p.side, 0.15, 0.1, a, deep); else this.stamp(kind, mx, my, d * (kind === 'trail' ? 0.85 : 0.56), half, a, deep);
  }
  /** Sends waiting marks to the texture a few times a second, which phones handle far better than every frame. */
  step(dt: number) {
    if ((this.wait -= dt) > 0) return; this.wait = 0.2; this.beat++;
    if (this.beat % 50 === 0) for (const [id, p] of this.last) if (this.beat - p.seen > 50) this.last.delete(id);
    if (!this.n) return; const { gl } = this, auto = gl.autoClear;
    this.geo.instanceCount = this.n; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * STRIDE); this.buf.needsUpdate = true; this.n = 0;
    gl.autoClear = false; gl.setRenderTarget(this.rt); gl.render(this.scene, this.cam); gl.setRenderTarget(null); gl.autoClear = auto;
  }
  dispose() { this.rt.dispose(); this.geo.dispose(); this.mat.dispose(); }
}
