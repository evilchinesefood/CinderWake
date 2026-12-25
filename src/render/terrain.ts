// The battlefield floor. Rock, ash and burning cracks are painted once per match into a texture;
// living mire, fog and light are added on top every frame.
import * as THREE from 'three';
import type { MapData } from '../sim/map.ts';
import { PARS, shared } from './surface.ts';

/** Ground drawn past the playable area, in tiles, so any spot on the map can be centered. */
export const RIM = 14;
const STEP = 1 / 3, SUN = [-10, 12, -8];
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const wob = (x: number, y: number) => Math.sin(x * 1.3 + Math.sin(y * 0.9) * 1.4) * Math.cos(y * 1.1 + Math.sin(x * 0.7)) * 0.5;

/** Ground height. Walls rise as terraced mesas exactly where the rules say you cannot walk. */
export function heights(map: MapData): (x: number, z: number) => number {
  const { w, h } = map, walls = map.def.walls.flatMap(([x, y, rx, ry]) => [[x, y, rx, ry], [w - x, h - y, rx, ry]]);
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
    return Math.max(top, rise) - smooth(0.3, 1.3, south) * 1.6 - smooth(2.6, 4, south) * 1.5 - 0.05 + wob(x * 0.5, z * 0.5) * 0.045;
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

export interface Terrain { mesh: THREE.Mesh; height: (x: number, z: number) => number; show(z0: number, z1: number, lite: boolean): void; repaint(): void; dispose(): void }
export function makeTerrain(gl: THREE.WebGLRenderer, map: MapData): Terrain {
  const { w, h } = map, W = w + RIM * 2, H = h + RIM * 2, height = heights(map);
  const nx = Math.round(W / STEP) + 1, nz = Math.round(H / STEP) + 1, ys = new Float32Array(nx * nz);
  for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++) ys[i++] = height(k * STEP - RIM, j * STEP - RIM);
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

  // Base sites stay calm, so units and buildings are easy to read where you spend the most time.
  const calm = map.starts.map(([x, y]) => new THREE.Vector3(x, y, 9));
  const bake = () => paint(gl, 2048, Math.round((2048 * H) / W / 4) * 4, `${NOISE}${CRACK.replace('WRAP', '')}
uniform vec2 size;uniform vec3 calm[2];
void main(){vec2 p=vec2(u.x,1.-u.y)*size-${RIM}.;p=vec2(p.x,p.y);
float big=fbm(vec3(p*.22,1.)),mid=fbm(vec3(p*1.1,4.)),fine=fbm(vec3(p*6.,9.));
vec3 c=mix(vec3(.026,.029,.036),vec3(.07,.071,.08),smoothstep(.25,.75,big*.45+mid*.6));c=mix(c,c*vec3(1.75,1.3,.95)+vec3(.012,.006,.0),smoothstep(.4,.7,fbm(vec3(p*.12+9.,2.))+(mid-.5)*.25)*.55);
c*=mix(.7,1.25,fine);
float ck=crack(p*.62+fbm(vec3(p*.9,2.))*.9),zone=smoothstep(.55,.68,fbm(vec3(p*.2+3.,6.)));
for(int i=0;i<2;i++)zone*=smoothstep(calm[i].z*.75,calm[i].z*1.25,length(p-calm[i].xy));
c*=mix(1.,.5,(1.-smoothstep(0.,.09,ck))*(.2+.65*zone));
gl_FragColor=vec4(sqrt(c),clamp(ck*4.+(1.-zone)*.5,0.,1.));}`, { size: { value: new THREE.Vector2(W, H) }, calm: { value: calm } });
  const uBase = { value: null as THREE.Texture | null }; let rt = bake(); uBase.value = rt.texture;

  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, { uBase });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLit;varying vec2 vLit;varying vec3 vW,vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vN=normal;vLit=aLit;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uBase;varying vec2 vLit;varying vec3 vW,vN;\n${PARS}\nfloat gM;vec3 gE;`)
      .replace('#include <color_fragment>', `
vec2 uvb=(vW.xz+uMap.xy)*uMap.zw;vec4 b=texture2D(uBase,vec2(uvb.x,1.-uvb.y));vec3 c=b.rgb*b.rgb;
vec4 n1=texture2D(uNoise,vW.xz*.31),n2=texture2D(uNoise,vW.xz*1.13+.4);
// Hairline fractures and loose grit keep the floor sharp when the camera is close.
#ifndef LITE
float hair=(1.-smoothstep(.0,.085,texture2D(uNoise,vW.xz*.19+(n1.rg-.5)*.05).b))*smoothstep(.42,.56,n1.r),grit=smoothstep(.7,.86,texture2D(uNoise,vW.xz*.37).a)*smoothstep(.4,.55,n1.g);
c*=mix(.72,1.3,n2.r)*mix(.8,1.2,n2.g)*(1.-.62*hair);c=mix(c,c*1.7+.012,grit*.7);
#endif
float cliff=1.-smoothstep(.66,.93,vN.y);
if(cliff>.01){float strata=texture2D(uNoise,vec2((vW.x+vW.z)*.09,vW.y*.75)).r*.65+texture2D(uNoise,vec2((vW.x-vW.z)*.4,vW.y*1.6)).g*.35;
c=mix(c,vec3(.094,.1,.122)*mix(.5,1.6,smoothstep(.28,.7,strata))*mix(.75,1.25,n2.g),cliff);}
// High ground is paler, so walls read as walls even from straight above.
c=mix(c,c*1.5+vec3(.012,.014,.018),smoothstep(.5,1.,vW.y)*(1.-cliff));
float ck=b.a*.25+(n2.g-.5)*.012;
gE=vec3(1.,.102,.013)*(1.-smoothstep(.0,.034,ck))*(1.-cliff)*(1.6+.9*sin(uTime*.7+n1.r*22.))*(.55+n2.r);
gE+=vec3(1.,.1,.01)*.05*(1.-smoothstep(.0,.13,ck))*(1.-cliff);
vec3 st=texture2D(uState,uvb).rgb;float edge=(n1.r-.5)*.9+(n2.r-.5)*.35;
float m0=smoothstep(.42,.62,st.g+edge*step(.01,st.g)),m1=smoothstep(.42,.62,st.b+edge*step(.01,st.b));gM=max(m0,m1)*(1.-cliff*.6);
if(gM>.01){vec4 v=texture2D(uNoise,vW.xz*.2+(n1.rg-.5)*.07);float vein=(1.-smoothstep(.0,.05+.2*n2.r,v.b))*smoothstep(.36,.6,n1.r+n2.g*.18),beat=.6+.4*sin(uTime*1.5-length(vW.xz)*.5+v.r*8.);
// Two turned copies of the noise, so its grid never lines up into stripes.
float a1=texture2D(uNoise,mat2(.8,.6,-.6,.8)*vW.xz*.083).r,a2=texture2D(uNoise,mat2(.47,-.88,.88,.47)*vW.xz*.23).g;
vec3 mire=mix(vec3(.012,.021,.0105),vec3(.05,.075,.028),smoothstep(.3,.7,a1*.4+a2*.35+n2.g*.25));mire*=mix(.55,1.,smoothstep(0.,.5,v.b));mire=mix(mire,vec3(.11,.14,.05),vein*.55);
vec3 lum=vec3(.1,.2,.03);if(m1>m0){mire=mire.brg*vec3(.7,1.15,1.);lum=vec3(.02,.17,.15);}
c=mix(c,mire,gM);gE=mix(gE,lum*vein*beat*.55,gM);float lip=gM*(1.-gM)*4.;c*=1.-lip*.45;}
diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(1.,.62,n2.g),.42+n2.r*.3,gM);')
      .replace('#include <normal_fragment_maps>', `
#ifndef LITE
{vec2 e=vec2(.0045,0.);vec4 a=texture2D(uNoise,vW.xz*1.13+.4+e),d=texture2D(uNoise,vW.xz*1.13+.4+e.yx);vec2 r=vec2(dot(a.rg-n2.rg,vec2(1.)),dot(d.rg-n2.rg,vec2(1.)));normal=normalize(normal-(viewMatrix*vec4(r.x,0.,r.y,0.)).xyz*mix(2.6,3.6,gM));}
#endif`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE+diffuseColor.rgb*flashes(vW,vN);')
      .replace('#include <opaque_fragment>', 'outgoingLight=(outgoingLight-totalEmissiveRadiance)*mix(.34,1.,vLit.x)*vLit.y+totalEmissiveRadiance;outgoingLight=veil(outgoingLight,vW);\n#include <opaque_fragment>');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false;
  /** Draws only the rows on screen, and skips the finest detail on weaker phones. */
  const show = (z0: number, z1: number, lite: boolean) => {
    const row = (z: number) => Math.max(0, Math.min(nz - 1, z)), a = row(Math.floor((z0 + RIM) / STEP) - 6), b = row(Math.ceil((z1 + RIM) / STEP) + 6);
    geo.setDrawRange(a * (nx - 1) * 6, (b - a) * (nx - 1) * 6);
    if (lite !== !!mat.defines?.LITE) { mat.defines = { STANDARD: '' }; if (lite) mat.defines.LITE = 1; mat.needsUpdate = true; }
  };
  return { mesh, height, show, repaint() { rt.dispose(); rt = bake(); uBase.value = rt.texture; }, dispose() { rt.dispose(); geo.dispose(); mat.dispose(); } };
}
