// The scene is drawn in high range, then bright spots bleed into a cheap blur and the result is
// toned like film. Tuned for phones: a handful of small passes with few samples.
import * as THREE from 'three';
import { shared } from './surface.ts';

const VERT = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: `varying vec2 u;\n${frag}`, depthTest: false, depthWrite: false, blending });
const LEVELS = 5;

export class Post {
  private gl: THREE.WebGLRenderer; private main: THREE.WebGLRenderTarget | null = null; private mips: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private scene = new THREE.Scene(); private cam = new THREE.Camera(); private bloom = true;
  private down = pass(`uniform sampler2D t;uniform vec2 px;uniform float first;
vec3 s(vec2 o){vec3 c=min(texture2D(t,u+o*px).rgb,vec3(24.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.75,1.5,l);c/=1.+l*.06;}return c;}
void main(){gl_FragColor=vec4(s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  private up = pass(`uniform sampler2D t;uniform vec2 px;uniform float k;vec3 s(float x,float y){return texture2D(t,u+vec2(x,y)*px).rgb;}
void main(){gl_FragColor=vec4((s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))/16.*k,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, THREE.CustomBlending);
  /** Color balance, and how strongly the air shimmers over fire. */ grade = new THREE.Vector3(1, 1, 1); heat = 0;
  /** Dust blowing past the camera: color, then strength. `at` keeps it in place while the view moves. */ veil = new THREE.Vector4(0, 0, 0, 0); at = new THREE.Vector2();
  private mix = pass(`uniform sampler2D t,b,n;uniform float k,time,heat;uniform vec3 grade;uniform vec4 veil;uniform vec2 at;
float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
void main(){vec2 p=u;
if(heat>0.){vec3 g=texture2D(b,u-vec2(0.,.02)).rgb;float m=smoothstep(.02,.3,g.r-g.b*1.4)*heat;if(m>.01)p+=(texture2D(n,u*vec2(9.,5.)-vec2(0.,time*.35)).rg-.5)*vec2(.0055,.0035)*m;}
vec3 c=texture2D(t,p).rgb;c+=texture2D(b,u).rgb*k;
if(veil.a>0.){vec2 g=(u+at)*vec2(.55,.8);float d=texture2D(n,g+vec2(-time*.13,time*.012)).r*.6+texture2D(n,g*2.3+vec2(-time*.37,time*.02)).r*.4;c=mix(c,veil.rgb,veil.a*smoothstep(.36,.7,d)*mix(.2,1.,smoothstep(.006,.07,dot(c,vec3(.33)))));}
c*=grade;vec2 v=u-.5;c*=1.-dot(v,v)*.62;gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb+=(h(gl_FragCoord.xy+fract(time)*61.)-.5)*.02;}`, { t: { value: null }, b: { value: null }, k: { value: 0 }, time: { value: 0 }, n: shared.uNoise, heat: { value: 0 }, grade: { value: this.grade }, veil: { value: this.veil }, at: { value: this.at } });
  constructor(gl: THREE.WebGLRenderer) {
    this.gl = gl; this.quad.frustumCulled = false; this.scene.add(this.quad);
    Object.assign(this.up, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  }
  resize(w: number, h: number, samples: number, bloom: boolean) {
    this.free(); this.bloom = bloom;
    const half = this.gl.extensions.has('EXT_color_buffer_float') || this.gl.extensions.has('EXT_color_buffer_half_float'), type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.main = new THREE.WebGLRenderTarget(w, h, { samples, type });
    if (bloom) for (let i = 1; i <= LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(1, w >> i), Math.max(1, h >> i), { type, depthBuffer: false }));
  }
  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.scene, this.cam); }
  render(scene: THREE.Scene, cam: THREE.Camera, time: number) {
    const { gl, main, mips } = this; if (!main) return;
    gl.setRenderTarget(main); gl.clear(); gl.render(scene, cam);
    if (this.bloom) {
      const d = this.down.uniforms, p = this.up.uniforms; let from = main;
      mips.forEach((m, i) => { d.t.value = from.texture; d.px.value.set(1 / from.width, 1 / from.height); d.first.value = i ? 0 : 1; this.run(this.down, m); from = m; });
      for (let i = mips.length - 1; i > 0; i--) { p.t.value = mips[i].texture; p.px.value.set(1 / mips[i].width, 1 / mips[i].height); p.k.value = 0.85; this.run(this.up, mips[i - 1]); }
    }
    const u = this.mix.uniforms; u.t.value = main.texture; u.b.value = this.bloom ? mips[0].texture : main.texture; u.k.value = this.bloom ? 0.3 : 0; u.time.value = time; u.heat.value = this.bloom ? this.heat : 0; this.run(this.mix, null);
  }
  private free() { this.main?.dispose(); this.main = null; for (const m of this.mips.splice(0)) m.dispose(); }
}
