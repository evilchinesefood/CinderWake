// Light that spills onto whatever stands near it: crystals, wells, lamps, fire and shots. Every source is a soft
// spot in a small picture of the map seen from above, and every surface reads that picture. However many lights
// there are, a surface looks once, so a hundred cost a phone no more than one.
import * as THREE from 'three';
import type { Biome } from './biome.ts';
import { shared } from './surface.ts';
import { RIM, paint } from './terrain.ts';

const PER = 2, MAX = 420, STRIDE = 8;
/** How far beyond its middle a light must be off screen before it can be skipped. */
export const REACH = 5;

export class Glow {
  private gl: THREE.WebGLRenderer; private rt: THREE.WebGLRenderTarget; private still: THREE.WebGLRenderTarget | null = null; private w: number; private h: number;
  private data = new Float32Array(MAX * STRIDE); private buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); private geo = new THREE.InstancedBufferGeometry(); private n = 0;
  private back: THREE.ShaderMaterial; private scene = new THREE.Scene(); private cam = new THREE.Camera(); private floor: THREE.Mesh; private spots: THREE.Mesh;

  /** `w` and `h` are the map's size without its rim. */
  constructor(gl: THREE.WebGLRenderer, w: number, h: number) {
    this.gl = gl; this.w = w + RIM * 2; this.h = h + RIM * 2;
    const half = gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
    this.rt = new THREE.WebGLRenderTarget(this.w * PER, this.h * PER, { depthBuffer: false, type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.back = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, c: { value: new THREE.Vector3() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D t;uniform vec3 c;void main(){gl_FragColor=vec4(c*texture2D(t,u).r,1.);}' });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.back); this.floor.frustumCulled = false;
    this.buf.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('iP', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); this.geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    const mat = new THREE.ShaderMaterial({ uniforms: { size: { value: new THREE.Vector2(this.w, this.h) } }, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 iP,iC;varying vec2 q;varying vec4 c;uniform vec2 size;void main(){q=position.xy;c=iC;float a=cos(iP.w),b=sin(iP.w);vec2 o=(q+vec2(iC.a*.86,0.))*iP.z;vec2 p=(iP.xy+vec2(a*o.x-b*o.y,b*o.x+a*o.y)+${RIM}.)/size*2.-1.;gl_Position=vec4(p,0.,1.);}`,
      // A lamp spreads evenly. A headlight fans out ahead and fades.
      fragmentShader: `varying vec2 q;varying vec4 c;void main(){float a;if(c.a<.5){a=max(0.,1.-length(q));a*=a;}else{float d=q.x*.5+.5,w=.1+.6*d;a=smoothstep(w,w*.25,abs(q.y))*(1.-d)*(1.-d)*smoothstep(0.,.14,d)*1.5;}gl_FragColor=vec4(c.rgb*a,1.);}` });
    this.spots = new THREE.Mesh(this.geo, mat); this.spots.frustumCulled = false; this.spots.renderOrder = 1; this.scene.add(this.floor, this.spots);
    shared.uGlow.value = this.rt.texture;
  }
  /** Light from the ground itself, worked out once from the picture the ground was painted into. */
  bake(base: THREE.Texture, bio: Biome) {
    this.still?.dispose(); this.still = null; if (bio.kind) return; const [r, g, b] = bio.glow ?? [1, 0.102, 0.013]; (this.back.uniforms.c.value as THREE.Vector3).set(r, g, b);
    this.still = paint(this.gl, this.w * PER, this.h * PER, `uniform sampler2D t;uniform vec2 size;void main(){float s=0.,k=0.;for(int i=0;i<144;i++){vec2 o=(vec2(mod(float(i),12.),floor(float(i)/12.))-5.5)*.27;float g=exp(-dot(o,o)*.9);vec2 p=u+o/size;s+=g*(1.-smoothstep(.03,.16,texture2D(t,vec2(p.x,1.-p.y)).a));k+=g;}gl_FragColor=vec4(vec3(min(1.,s/k*2.6)),1.);}`, { t: { value: base }, size: { value: new THREE.Vector2(this.w, this.h) } });
  }
  /** One light for this frame. With `ahead` it becomes a headlight pointing along `yaw`. */
  add(x: number, z: number, r: number, c: THREE.Color, k: number, ahead = false, yaw = 0) {
    if (this.n >= MAX || k <= 0.004) return; const o = this.n++ * STRIDE, d = this.data;
    d[o] = x; d[o + 1] = z; d[o + 2] = ahead ? r / 2 : r; d[o + 3] = yaw; d[o + 4] = c.r * k; d[o + 5] = c.g * k; d[o + 6] = c.b * k; d[o + 7] = ahead ? 1 : 0;
  }
  /** `k` is how strongly surfaces take the light. */
  draw(k: number, ground = 0.5) {
    const { gl } = this; shared.uGlow.value = this.rt.texture; shared.uGlowK.value = k; this.geo.instanceCount = this.n; this.spots.visible = this.n > 0; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * STRIDE); this.buf.needsUpdate = true; this.n = 0;
    this.back.uniforms.t.value = this.still?.texture ?? null; const c = this.back.uniforms.c.value as THREE.Vector3; if (!this.still) c.set(0, 0, 0); else c.setLength(ground);
    gl.setRenderTarget(this.rt); gl.render(this.scene, this.cam); gl.setRenderTarget(null);
  }
  dispose() { shared.uGlow.value = null; shared.uGlowK.value = 0; this.still?.dispose(); this.rt.dispose(); this.geo.dispose(); this.floor.geometry.dispose(); this.back.dispose(); (this.spots.material as THREE.Material).dispose(); }
}
