// The battlefield floor. Rock, ash and burning cracks are painted once per match into a texture;
// living mire, fog and light are added on top every frame.
import * as THREE from 'three';
import { inBox } from '../sim/map.ts';
import type { MapData } from '../sim/map.ts';
import type { Biome } from './biome.ts';
import { PARS, shared } from './surface.ts';

/** Ground drawn past the playable area, in tiles, so any spot on the map can be centered. */
export const RIM = 14;
const STEP = 1 / 3, SUN = [-10, 12, -8];
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const wob = (x: number, y: number) => Math.sin(x * 1.3 + Math.sin(y * 0.9) * 1.4) * Math.cos(y * 1.1 + Math.sin(x * 0.7)) * 0.5;

/** Ground height. Walls rise as terraced mesas exactly where the rules say you cannot walk, and chasms drop away, also under a bridge. */
export function heights(map: MapData): (x: number, z: number) => number {
  const { w, h } = map, twice = (l: MapData['def']['walls']) => l.flatMap(([x, y, a, b]) => [[x, y, a, b], [w - x, h - y, a, b]]), pits = twice([...(map.def.gaps ?? []), ...(map.def.decks ?? []).map(([x, y, a, b]): [number, number, number, number] => [x, y, a - 1, b + 1])]), walls = map.def.walls.flatMap(([x, y, rx, ry]) => [[x, y, rx, ry], [w - x, h - y, rx, ry]]);
  return (x, z) => {
    let top = 0;
    for (const [mx, mz, rx, rz] of walls) {
      const r = Math.min(rx, rz), e = (1 - Math.hypot((x - mx) / rx, (z - mz) / rz)) * r + wob(x * 1.9 + mx, z * 1.9) * 0.22;
      if (e < -0.2) continue;
      top = Math.max(top, (smooth(-0.12, 0.3, e) * 0.6 + smooth(0.62, 0.95, e) * 0.4) * Math.min(1.75, 0.95 + r * 0.22) * (1 + wob(x * 0.9, z * 0.9) * 0.14));
    }
    // Cliffs close the far edges. The near edge drops away, so it never hides the action.
    const out = Math.max(-x, x - w, -z) + wob(x * 0.9 + 3, z * 0.9) * 0.5, south = z - h + wob(x * 0.8, 5) * 0.5;
    const rise = (smooth(0.15, 0.7, out) * 0.55 + smooth(1.5, 2.1, out) * 0.45) * 1.9 * (1 - smooth(-1, 1.5, south));
    let pit = 0; for (const [px, pz, a, b] of pits) if (Math.abs(x - px) < a + 1 && Math.abs(z - pz) < b + 1) pit = Math.max(pit, smooth(-0.05, 0.75, inBox(x - px, z - pz, a, b) + wob(x * 1.7, z * 1.7) * 0.3) * 0.62 + smooth(1, 1.9, inBox(x - px, z - pz, a, b)) * 0.38);
    return Math.max(top, rise) - pit * 3.6 - smooth(0.3, 1.3, south) * 1.6 - smooth(2.6, 4, south) * 1.5 - 0.05 + wob(x * 0.5, z * 0.5) * 0.045;
  };
}

const NOISE = `
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const CRACK = `
vec2 h22(vec2 p){WRAP return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float crack(vec2 x){vec2 n=floor(x),f=fract(x),mg,mr;float md=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h22(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}md=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+h22(n+g)-f;if(dot(mr-r,mr-r)>.00001)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}return md;}`;

/** Runs a fragment shader once into a texture. `u` is 0 to 1 across it. */
export function paint(gl: THREE.WebGLRenderer, w: number, h: number, body: string, uniforms: Record<string, THREE.IUniform> = {}, repeat = false): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: repeat ? 1000 : 1001, wrapT: repeat ? 1000 : 1001, anisotropy: 4 });
  const mat = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;\n${body}` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
  gl.setRenderTarget(rt); gl.render(scene, new THREE.Camera()); gl.setRenderTarget(null); mat.dispose(); quad.geometry.dispose();
  return rt;
}
/** Tiling noise used by everything: soft clouds, fine grain, crack distance, pits. */
export const paintNoise = (gl: THREE.WebGLRenderer) => paint(gl, 512, 512, `
float h(vec2 p,float w){p=mod(p,w);return fract(sin(dot(p,vec2(127.1,311.7))+w)*43758.5453);}
float vn(vec2 x,float w){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h(i,w),h(i+vec2(1,0),w),f.x),mix(h(i+vec2(0,1),w),h(i+vec2(1,1),w),f.x),f.y);}
float tf(float w){float a=.53,s=0.;for(int i=0;i<4;i++){s+=a*vn(u*w,w);w*=2.;a*=.5;}return s;}
${CRACK.replace('WRAP', 'p=mod(p,8.);')}
void main(){gl_FragColor=vec4(tf(6.),tf(16.),clamp(crack(u*8.)*3.,0.,1.),vn(u*64.,64.));}`, {}, true);

export interface Terrain { mesh: THREE.Mesh; /** The painted ground, for whatever wants to know where it burns. */ readonly base: THREE.Texture; height: (x: number, z: number) => number; show(z0: number, z1: number, lite: boolean): void; repaint(): void; dispose(): void }
/** `prints` is the texture of marks left on the playable part of the map. */
export function makeTerrain(gl: THREE.WebGLRenderer, map: MapData, bio: Biome, prints?: THREE.Texture): Terrain {
  const { w, h } = map, W = w + RIM * 2, H = h + RIM * 2, ground = heights(map);
  // Whatever happens on a bridge happens on its deck, not on the bottom far below.
  const height = (x: number, z: number) => (x > 0 && z > 0 && x < w && z < h && map.deck[Math.floor(z) * w + Math.floor(x)] ? 0 : ground(x, z)), chasm = !!map.def.gaps?.length;
  const nx = Math.round(W / STEP) + 1, nz = Math.round(H / STEP) + 1, ys = new Float32Array(nx * nz);
  for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++) ys[i++] = ground(k * STEP - RIM, j * STEP - RIM);
  const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), lit = new Float32Array(nx * nz * 2), idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  const at = (k: number, j: number) => ys[Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, k))];
  // Shadows of the cliffs and soft darkening at their feet never change, so they are worked out here once.
  const sl = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / sl, sz = SUN[2] / sl, climb = (SUN[1] / sl) * STEP, shade = new Float32Array(nx * nz);
  for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) {
    const y = ys[i]; let s = 1;
    for (let t = 1; t < 10; t++) { const d = at(Math.round(k + sx * t), Math.round(j + sz * t)) - y - climb * t; if (d > 0) { s = Math.min(s, 1 - Math.min(1, d * 5)); if (s <= 0) break; } }
    shade[i] = s;
  }
  for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) {
    pos[i * 3] = k * STEP - RIM; pos[i * 3 + 1] = ys[i]; pos[i * 3 + 2] = j * STEP - RIM;
    const dx = (at(k - 1, j) - at(k + 1, j)) / (2 * STEP), dz = (at(k, j - 1) - at(k, j + 1)) / (2 * STEP), l = Math.hypot(dx, 1, dz);
    nor[i * 3] = dx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = dz / l;
    let s = 0, n = 0, over = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = Math.max(0, Math.min(nz - 1, j + b)) * nx + Math.max(0, Math.min(nx - 1, k + a)); s += shade[q]; n++; over += Math.max(0, at(k + a * 2, j + b * 2) - ys[i]); }
    lit[i * 2] = s / n; lit[i * 2 + 1] = 1 - Math.min(0.6, (over / 9) * 1.1);
  }
  for (let j = 0, i = 0; j < nz - 1; j++) for (let k = 0; k < nx - 1; k++) { const a = j * nx + k; idx[i++] = a; idx[i++] = a + nx; idx[i++] = a + 1; idx[i++] = a + 1; idx[i++] = a + nx; idx[i++] = a + nx + 1; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('aLit', new THREE.BufferAttribute(lit, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));

  const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
  // Base sites stay calm, so units and buildings are easy to read where you spend the most time.
  const calm = map.starts.map(([x, y]) => new THREE.Vector3(x, y, 9));
  const bake = () => paint(gl, 2048, Math.round((2048 * H) / W / 4) * 4, `${NOISE}${CRACK.replace('WRAP', '')}
uniform vec2 size,heart;uniform vec3 calm[2],lo,hi,dr,inlay;uniform float kind,ring;
void main(){vec2 p=vec2(u.x,1.-u.y)*size-${RIM}.;p=vec2(p.x,p.y);
float big=fbm(vec3(p*.22,1.)),mid=fbm(vec3(p*1.1,4.)),fine=fbm(vec3(p*6.,9.));
vec3 c=mix(lo,hi,smoothstep(.25,.75,big*.45+mid*.6));c=mix(c,dr*(.6+mid*.8),smoothstep(.4,.7,fbm(vec3(p*.12+9.,2.))+(mid-.5)*.25)*.6);
// Wind has combed the dry ground into low ripples.
if(kind>.5&&kind<1.5)c*=1.+.13*sin(p.y*3.4+p.x*.9+fbm(vec3(p*.35,3.))*9.)*smoothstep(.35,.6,big);
c*=mix(.7,1.25,fine);
// Rings of dark stone set into the floor of an arena, worn away in places.
if(ring>0.){vec2 q=p-heart;float d=length(q),a=atan(q.y,q.x),tick=(1.-smoothstep(.1,.16,abs(fract(a*3.8197+.5)-.5)*d/3.8197))*step(ring-1.7,d)*step(d,ring);
float band=max(max(1.-smoothstep(.3,.37,abs(d-ring)),1.-smoothstep(.16,.22,abs(d-ring+1.7))),max(tick,1.-smoothstep(.2,.27,abs(d-ring*.34))));
c=mix(c,inlay*(.7+.8*fine),band*smoothstep(.3,.5,mid*.7+big*.35)*.88);}
float ck=crack(p*.62+fbm(vec3(p*.9,2.))*.9),zone=smoothstep(.55,.68,fbm(vec3(p*.2+3.,6.)));
for(int i=0;i<2;i++)zone*=smoothstep(calm[i].z*.75,calm[i].z*1.25,length(p-calm[i].xy));
c*=mix(1.,.5,(1.-smoothstep(0.,.09,ck))*(.2+.65*zone));
float a=clamp(ck*4.+(1.-zone)*.5,0.,1.);
// On wet ground the last channel holds how deep the standing water is.
if(kind>1.5&&kind<3.5){a=fbm(vec3(p*.17+21.,7.))*.8+big*.25+(mid-.5)*.12;for(int i=0;i<2;i++)a-=.16*(1.-smoothstep(calm[i].z*.35,calm[i].z*.95,length(p-calm[i].xy)));c=mix(c,c*vec3(.5,.52,.5),smoothstep(.46,.56,a));}
// Where old decking still shows through the dust.
if(kind>3.5)a=fbm(vec3(p*.13+31.,5.))*.85+big*.2+(mid-.5)*.1;
gl_FragColor=vec4(sqrt(c),clamp(a,0.,1.));}`, { size: { value: new THREE.Vector2(W, H) }, calm: { value: calm }, lo: { value: v3(bio.lo) }, hi: { value: v3(bio.hi) }, dr: { value: v3(bio.drift) }, kind: { value: bio.kind }, heart: { value: new THREE.Vector2(w / 2, h / 2) }, inlay: { value: v3(bio.rock) }, ring: { value: bio.ring ?? 0 } });
  const uBase = { value: null as THREE.Texture | null }; let rt = bake(); uBase.value = rt.texture;

  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.customProgramCacheKey = () => `ground ${bio.kind} ${bio.storm ?? 0} ${!!bio.glow} ${!!prints} ${chasm}`;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, { uBase, uRock: { value: v3(bio.rock) }, uVein: { value: v3(bio.glow ?? [1, 0.102, 0.013]) }, uBlown: { value: v3(bio.blown?.[1] ?? [0, 0, 0]) }, uDeep: { value: v3(bio.deep ?? [0, 0, 0]) }, uPrints: { value: prints ?? null }, uSpan: { value: new THREE.Vector2(w, h) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLit;varying vec2 vLit;varying vec3 vW,vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vN=normal;vLit=aLit;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uBase;uniform vec3 uRock,uVein,uBlown,uDeep;uniform vec2 uStyle;varying vec2 vLit;varying vec3 vW,vN;\n#define KIND ${bio.kind}\n#define STORM ${bio.storm ?? 0}\n${bio.glow ? '#define ALIVE\n' : ''}${chasm ? '#define CHASM\n' : ''}${prints ? '#define PRINTS\nuniform sampler2D uPrints;uniform vec2 uSpan;' : ''}\n${PARS}\nfloat gM,gR;vec3 gE;
float hs(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
// Ground a base has claimed: riveted plating, or slabs of carved stone.
void claim(vec2 ch,float style,vec4 n1,vec4 n2,inout vec3 c){
  if(style<1.5||vN.y<.9)return;
  if(style<2.5){
    vec2 g=vW.xz,cell=floor(g);float big=step(.55,hs(cell+3.));if(big<.5){g*=2.;cell=floor(g);}
    float k=big>.5?1.:2.,on=step(.3+.4*hs(cell),dot(texture2D(uState,((cell+.5)/k+uMap.xy)*uMap.zw).gb,ch));if(on<.5)return;
    vec2 f=abs(fract(g)-.5);float m=max(f.x,f.y),w=.022*k,rv=length(f-.4)*(1./k);
    vec3 p=vec3(.105,.108,.115)*(.62+.5*hs(cell+9.))*(.7+.6*n2.r);p=mix(p,vec3(.15,.07,.032),smoothstep(.5,.68,n1.g*.6+n2.g*.5)*.7);
    p*=1.-.8*smoothstep(.5-w*1.6,.5-w*.4,m);p+=.05*smoothstep(.5-w*3.4,.5-w*2.2,m)*step(m,.5-w*1.5);p=mix(p,vec3(.2,.2,.21),smoothstep(.03,.018,rv)*.7);
    c=p;gR=.5;gE*=.0;
  }else{
    vec2 g=vW.xz*.92,r=vec2(1.,1.732),h=r*.5,a=mod(g,r)-h,b=mod(g-h,r)-h,q=dot(a,a)<dot(b,b)?a:b,cell=g-q;
    float on=step(.3+.4*hs(floor(cell*4.+.5)),dot(texture2D(uState,(cell/.92+uMap.xy)*uMap.zw).gb,ch));if(on<.5)return;
    vec2 d=abs(q);float e=.5-max(dot(d,vec2(.5,.866)),d.x),tone=hs(floor(cell*4.+.5)+5.);
    vec3 p=mix(vec3(.05,.045,.078),vec3(.105,.095,.15),tone)*(.7+.6*n2.r);p*=.3+.7*smoothstep(.01,.035,e);p+=vec3(.035,.032,.05)*smoothstep(.035,.05,e)*smoothstep(.085,.06,e);
    float ring=tone>.62?smoothstep(.016,.004,abs(length(q)-.25)):0.;c=p;gR=.45;gE=vec3(.24,.15,.95)*ring*(.35+.3*sin(uTime*1.1-length(cell)*.8));
  }
}`)
      .replace('#include <color_fragment>', `
vec2 uvb=(vW.xz+uMap.xy)*uMap.zw;vec4 b=texture2D(uBase,vec2(uvb.x,1.-uvb.y));vec3 c=b.rgb*b.rgb;
gR=-1.;gE=vec3(0.);vec4 n1=texture2D(uNoise,vW.xz*.31),n2=texture2D(uNoise,vW.xz*1.13+.4);
// Hairline fractures and loose grit keep the floor sharp when the camera is close.
#ifndef LITE
float hair=(1.-smoothstep(.0,.085,texture2D(uNoise,vW.xz*.19+(n1.rg-.5)*.05).b))*smoothstep(.42,.56,n1.r),grit=smoothstep(.7,.86,texture2D(uNoise,vW.xz*.37).a)*smoothstep(.4,.55,n1.g);
c*=mix(.72,1.3,n2.r)*mix(.8,1.2,n2.g)*(1.-.62*hair);c=mix(c,c*1.7+.012,grit*.7);
#endif
float cliff=1.-smoothstep(.66,.93,vN.y);
if(cliff>.01){float strata=texture2D(uNoise,vec2((vW.x+vW.z)*.09,vW.y*.75)).r*.65+texture2D(uNoise,vec2((vW.x-vW.z)*.4,vW.y*1.6)).g*.35;
c=mix(c,uRock*mix(.5,1.6,smoothstep(.28,.7,strata))*mix(.75,1.25,n2.g),cliff);}
// High ground is paler, so walls read as walls even from straight above.
c=mix(c,c*1.4+uRock*.16,smoothstep(.5,1.,vW.y)*(1.-cliff));
#ifdef CHASM
// Far down, light drifts through the dark.
{float dk=(1.-smoothstep(-2.9,-.45,vW.y))*step(vW.z,uSpan.y)*step(0.,vW.z);if(dk>.01){float fl=texture2D(uNoise,vW.xz*.075+vec2(uTime*.006,-uTime*.014)).r*.6+texture2D(uNoise,vW.xz*.19-vec2(uTime*.01,uTime*.021)).g*.4;float low=1.-smoothstep(-3.55,-2.3,vW.y);c*=1.-.86*dk;gE+=uDeep*(.03*dk+low*low*(.05+.55*smoothstep(.46,.78,fl)));}}
#endif
#if KIND==0
float ck=b.a*.25+(n2.g-.5)*.012;
gE+=uVein*(1.-smoothstep(.0,.034,ck))*(1.-cliff)*(1.6+.9*sin(uTime*.7+n1.r*22.))*(.55+n2.r);
gE+=uVein*.05*(1.-smoothstep(.0,.13,ck))*(1.-cliff);
#ifdef ALIVE
// A living mat spreads between the cracks, pale and faintly lit.
{float mat=smoothstep(.5,.64,n1.r*.55+texture2D(uNoise,vW.zx*.075).g*.5)*(1.-cliff),web=1.-smoothstep(.0,.16,texture2D(uNoise,vW.xz*.42+(n1.rg-.5)*.1).b);c=mix(c,vec3(.105,.125,.108)*(.55+.8*n2.r),mat*.72);c+=mat*web*vec3(.06,.085,.07);gE+=uVein*mat*(web*.07+.5*smoothstep(.8,.9,texture2D(uNoise,vW.xz*.23).a)*smoothstep(.5,.62,n2.g));}
#endif
#if STORM==1||STORM==4
// Light rises through the cracks in slow waves.
{float wave=pow(.5+.5*sin(uTime*.55-dot(vW.xz,vec2(.16,.1))+n1.r*3.),5.);gE=gE*(1.25+1.6*wave)+uVein*1.1*(1.-smoothstep(.0,.06,ck))*(1.-cliff)*(.25+.9*wave);}
#endif
#elif KIND==1
float dry=(1.-smoothstep(.0,.05,b.a*.25+(n2.g-.5)*.014))*(1.-cliff);c*=1.-dry*.72;
#elif KIND==3
// Bare ice: deep and glassy, with pale fractures frozen into it, and snow banked up everywhere else.
float sheet=smoothstep(.55,.6,b.a+(n2.g-.5)*.04)*(1.-cliff)*step(vW.y,.4),rim=smoothstep(.47,.55,b.a+(n1.g-.5)*.05)*(1.-sheet)*(1.-cliff),bank=smoothstep(.4,.62,n1.r*.6+n2.r*.25+vW.y*.22)*(1.-cliff);
c=mix(c,vec3(.235,.252,.288)*mix(.88,1.1,n1.g)*mix(.95,1.04,n2.g),max(rim*.65,(.35+.6*bank)*(1.-sheet)));
if(sheet>.01){float fr=(1.-smoothstep(.0,.05,texture2D(uNoise,vW.xz*.085+(n1.rg-.5)*.03).b))+.6*(1.-smoothstep(.0,.04,texture2D(uNoise,vW.xz*.21+.3).b));c=mix(c,mix(vec3(.016,.03,.046),vec3(.052,.08,.105),n1.g)+vec3(.17,.2,.24)*fr*smoothstep(.35,.6,n1.r),sheet);gE=sheet*vec3(.008,.016,.026)*(1.+smoothstep(.45,.8,n1.r));if(sheet>.5)gR=.24;}
#elif KIND==4
// Deck plates, scoured clean in places: seams, bolts, scorch and rust.
{float bare=smoothstep(.5,.6,b.a+(n1.g-.5)*.16+(n2.r-.5)*.1)*(1.-cliff)*step(.9,vN.y)*step(vW.y,.4);
if(bare>.01){vec2 id=floor(vW.xz/3.),f=fract(vW.xz/3.),sz=vec2(3.);float cut=hs(id+2.);
// Big plates, some of them cut in two one way or the other, so they never line up like bricks.
if(cut>.7){id.x+=.5*floor(f.x*2.);f.x=fract(f.x*2.);sz.x=1.5;}else if(cut>.4){id.y+=.5*floor(f.y*2.);f.y=fract(f.y*2.);sz.y=1.5;}
vec2 qd=min(f,1.-f)*sz;float ed=min(qd.x,qd.y),tone=hs(id*2.+5.);
vec3 pl=mix(vec3(.05,.056,.066),vec3(.105,.112,.122),tone)*(.62+.75*n2.r);pl=mix(pl,vec3(.125,.055,.03),smoothstep(.52,.72,n1.g*.6+n2.g*.45)*.75);
if(tone>.8)pl=mix(pl,vec3(.21,.14,.03),step(.5,fract((vW.x+vW.z)*.95))*smoothstep(.62,.56,f.y*sz.y)*smoothstep(.38,.55,n1.r+n2.g*.3)*.75);
pl*=1.-.88*smoothstep(.06,.02,ed);pl+=.055*smoothstep(.055,.08,ed)*smoothstep(.15,.1,ed);pl=mix(pl,vec3(.2,.2,.205),smoothstep(.07,.045,length(qd-.26))*.7);
c=mix(c,pl,bare*.92);if(bare>.6)gR=.52;}}
#endif
#if KIND==1||KIND==3||KIND==4
#if STORM==2
// Sheets of whatever the wind carries race over the ground.
{vec2 g=vec2(dot(vW.xz,vec2(.974,.225)),dot(vW.xz,vec2(-.225,.974)));float sh=texture2D(uNoise,vec2(g.x*.035-uTime*.2,g.y*.24)).r*.6+texture2D(uNoise,vec2(g.x*.09-uTime*.47,g.y*.7)).g*.4;c=mix(c,uBlown,smoothstep(.46,.68,sh)*.42*(1.-cliff*.6));}
#endif
#elif KIND==2
// Black water: dark, glassy, with slow light sliding over it and a rusty tide line.
float pool=smoothstep(.555,.59,b.a+(n2.g-.5)*.03)*(1.-cliff)*step(vW.y,.4),tide=smoothstep(.5,.555,b.a+(n1.g-.5)*.05)*(1.-pool)*(1.-cliff);
c=mix(c,vec3(.085,.038,.016),tide*.55);c=mix(c,vec3(.005,.011,.012),pool*.92);
float wv=texture2D(uNoise,vW.xz*.16+vec2(uTime*.012,uTime*.007)).r,wx=texture2D(uNoise,vW.zx*.43-vec2(uTime*.016,0.)).g;
gE=pool*(vec3(.018,.034,.036)+vec3(.05,.085,.09)*smoothstep(.45,.85,wv*.6+wx*.45));if(pool>.5)gR=.3;
#if STORM==3
// Rain: everything is darker and slick, water gathers in the low spots, and drops ring where they land.
{float wet=smoothstep(.4,.62,n1.r*.6+b.a*.5)*(1.-cliff)*(1.-pool);c*=mix(.8,.5,wet);if(pool<.5)gR=mix(.6,.38,wet);gE+=wet*vec3(.012,.02,.03)*smoothstep(.45,.8,wx);
#ifndef LITE
for(int i=0;i<2;i++){vec2 g=vW.xz*(1.7+float(i)*.9)+float(i)*3.7,id=floor(g);float s=hs(id+float(i)*17.),t=fract(uTime*(1.1+s*.5)+s*7.),r=length(fract(g)-.5-.2*(vec2(s,fract(s*7.))-.5));gE+=(pool+wet*.25)*vec3(.075,.12,.165)*smoothstep(.055,.0,abs(r-t*.4))*(1.-t)*(1.-t);}
#endif
}
#endif
#endif
vec3 st=texture2D(uState,uvb).rgb;claim(vec2(1.,0.),uStyle.x,n1,n2,c);claim(vec2(0.,1.),uStyle.y,n1,n2,c);
st.gb*=step(uStyle,vec2(1.5));float edge=(n1.r-.5)*.9+(n2.r-.5)*.35;
float m0=smoothstep(.42,.62,st.g+edge*step(.01,st.g)),m1=smoothstep(.42,.62,st.b+edge*step(.01,st.b));gM=max(m0,m1)*(1.-cliff*.6);
if(gM>.01){vec4 v=texture2D(uNoise,vW.xz*.2+(n1.rg-.5)*.07);float vein=(1.-smoothstep(.0,.05+.2*n2.r,v.b))*smoothstep(.36,.6,n1.r+n2.g*.18),beat=.6+.4*sin(uTime*1.5-length(vW.xz)*.5+v.r*8.);
// Two turned copies of the noise, so its grid never lines up into stripes.
float a1=texture2D(uNoise,mat2(.8,.6,-.6,.8)*vW.xz*.083).r,a2=texture2D(uNoise,mat2(.47,-.88,.88,.47)*vW.xz*.23).g;
vec3 mire=mix(vec3(.012,.021,.0105),vec3(.05,.075,.028),smoothstep(.3,.7,a1*.4+a2*.35+n2.g*.25));mire*=mix(.55,1.,smoothstep(0.,.5,v.b));mire=mix(mire,vec3(.11,.14,.05),vein*.55);
vec3 lum=vec3(.1,.2,.03);if((m1>m0?uStyle.y:uStyle.x)>.5){mire=mire.brg*vec3(.7,1.15,1.);lum=vec3(.02,.17,.15);}
c=mix(c,mire,gM);gE=mix(gE,lum*vein*beat*.55,gM);float lip=gM*(1.-gM)*4.;c*=1.-lip*.45;}
#ifdef PRINTS
vec2 mu=vW.xz/uSpan;
if(mu.x>0.&&mu.y>0.&&mu.x<1.&&mu.y<1.&&(gR<0.||gR>.35)){vec3 mk=texture2D(uPrints,mu).rgb;
c+=(uRock*.7+c*1.1)*mk.b*(.6+.6*n2.g);c*=1.-min(mk.r,.86)*.8*(.75+.4*n2.r);
float ch=min(1.,mk.g*(.85+.4*n2.g));c=mix(c,vec3(.0085,.0075,.008),ch*.92);gE*=1.-ch*.9;}
#endif
diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR>0.?gR:mix(mix(1.,.62,n2.g),.42+n2.r*.3,gM);')
      .replace('#include <normal_fragment_maps>', `
#ifndef LITE
{vec2 e=vec2(.0045,0.);vec4 a=texture2D(uNoise,vW.xz*1.13+.4+e),d=texture2D(uNoise,vW.xz*1.13+.4+e.yx);vec2 r=vec2(dot(a.rg-n2.rg,vec2(1.)),dot(d.rg-n2.rg,vec2(1.)));normal=normalize(normal-(viewMatrix*vec4(r.x,0.,r.y,0.)).xyz*mix(2.6,3.6,gM)*(gR>0.&&gR<.35?.25:1.));}
#endif`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE+diffuseColor.rgb*(flashes(vW,vN)+spill(vW,vN));')
      .replace('#include <opaque_fragment>', 'float sky=1.;\n#ifndef LITE\n// Slow cloud shadows wander over the ground.\nsky=mix(.62,1.12,smoothstep(.4,.6,texture2D(uNoise,vW.xz*.017+vec2(uTime*.0032,uTime*.0013)).r));\n#endif\noutgoingLight=(outgoingLight-totalEmissiveRadiance)*mix(.34,1.,vLit.x)*vLit.y*sky+totalEmissiveRadiance;outgoingLight=veil(outgoingLight,vW);\n#include <opaque_fragment>');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false;
  /** Draws only the rows on screen, plus those further back that show at the bottom of a chasm, and skips the finest detail on weaker phones. */
  const show = (z0: number, z1: number, lite: boolean) => {
    const row = (z: number) => Math.max(0, Math.min(nz - 1, z)), a = row(Math.floor((z0 + RIM) / STEP) - (chasm ? 22 : 6)), b = row(Math.ceil((z1 + RIM) / STEP) + 6);
    geo.setDrawRange(a * (nx - 1) * 6, (b - a) * (nx - 1) * 6);
    if (lite !== !!mat.defines?.LITE) { mat.defines = { STANDARD: '' }; if (lite) mat.defines.LITE = 1; mat.needsUpdate = true; }
  };
  return { mesh, height, show, get base() { return rt.texture; }, repaint() { rt.dispose(); rt = bake(); uBase.value = rt.texture; }, dispose() { rt.dispose(); geo.dispose(); mat.dispose(); } };
}
