// One material draws every unit, building and rock. Color, wear, glow and motion are stored per
// vertex, so a whole army of one unit type costs a single draw call.
import * as THREE from 'three';
import type { FactionId } from '../sim/data.ts';
import { FLEX } from './models.ts';
import { surfaceOf } from './palette.ts';

export const LIGHTS = 6;
/** Values shared by every shader in the scene. */
export const shared = {
  uTime: { value: 0 }, uNoise: { value: null as THREE.Texture | null }, uState: { value: null as THREE.Texture | null },
  /** Map offset and scale into the fog texture, then whether fog applies (icons skip it). */
  uMap: { value: new THREE.Vector4(0, 0, 1, 1) }, uFogOn: { value: 0 }, uFog: { value: new THREE.Color() },
  uLP: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, -99, 0, 1)) }, uLC: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector3()) },
};
export const PARS = `
uniform float uTime,uFogOn;uniform sampler2D uNoise,uState;uniform vec4 uMap;uniform vec3 uFog;uniform vec4 uLP[${LIGHTS}];uniform vec3 uLC[${LIGHTS}];
vec3 flashes(vec3 p,vec3 n){vec3 s=vec3(0.);for(int i=0;i<${LIGHTS};i++){vec3 d=uLP[i].xyz-p;float l=length(d),k=max(0.,1.-l/uLP[i].w);s+=uLC[i]*k*k*max(0.,.35+.65*dot(n,d/max(l,.01)));}return s;}
vec3 veil(vec3 c,vec3 p){
  if(uFogOn<.5)return c;
  float f=texture2D(uState,(p.xz+uMap.xy)*uMap.zw).r,n=texture2D(uNoise,p.xz*.045+vec2(uTime*.004,0.)).r;
  f=clamp(f+(n-.5)*1.5*f*(1.-f),0.,1.);
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(.8,.92,1.1),min(1.,f*1.5)*.92);
  return mix(c,uFog,f);
}`;

const FLEXER = `
attribute vec4 aFlex;
#ifdef USE_INSTANCING
attribute vec4 iA;attribute vec4 iB;attribute vec2 iC;
#else
const vec4 iA=vec4(0.);const vec4 iB=vec4(0.);const vec2 iC=vec2(99.,1.);
#endif
uniform float uTime;varying vec3 vL;varying vec2 vC;
void turn(inout vec3 v,float a){float c=cos(a),s=sin(a);v.xz=vec2(c*v.x-s*v.z,s*v.x+c*v.z);}
// iA: phase, distance traveled, recoil, aim angle
void flex(inout vec3 p,inout vec3 n){
  vL=p;float k=aFlex.x,t=uTime+iA.x;
  if(k<.5){}
  else if(k<1.5)p.xy+=aFlex.yz*iA.z;
  else if(k<2.5)p.x+=fract(-iA.y/aFlex.y)*aFlex.y;
  else if(k<3.5){float w=aFlex.y*smoothstep(.1,.7,length(p.xz))+aFlex.z*p.y;p.x+=sin(t*1.9+p.z*3.+p.y*2.)*w;p.z+=cos(t*1.6+p.x*3.)*w;p.y+=sin(t*2.3+p.x*4.)*w*.35;}
  else if(k<4.5){float a=t*aFlex.w;p.x-=aFlex.y;turn(p,a);p.x+=aFlex.y;turn(n,a);}
  else if(k<5.5){float s=sin(iA.y*9.+aFlex.y);p.x+=s*.16*max(0.,aFlex.z-p.y)/aFlex.z;p.y+=max(0.,cos(iA.y*9.+aFlex.y))*.05*step(.0001,abs(iA.y));}
  else if(k<6.5)p=mix(aFlex.yzw,p,1.+.055*sin(t*2.6)-.16*iA.z);
  else if(k<7.5){p.x+=aFlex.y*iA.z;turn(p,iA.w);turn(n,iA.w);}
  else p.y+=sin(t*aFlex.y+aFlex.z)*aFlex.w;
  vC=iC;
}`;
/** Drops fragments above the build line, and thins out see-through ghosts in a fixed pattern. */
const CUT = 'if(vL.y>vC.x)discard;if(vC.y<.99){vec2 g=mod(floor(gl_FragCoord.xy),4.);float d=mod(g.x*5.+g.y*7.+mod(g.x+g.y,2.)*4.,16.)/16.;if(d>=vC.y)discard;}';

export function makeSurface(): { surface: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const surface = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 });
  surface.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aGlow;attribute vec4 aSurf;varying vec3 vG,vW,vLN;varying vec4 vS,vT;\n${FLEXER}`)
      .replace('#include <beginnormal_vertex>', 'vec3 fp=position,objectNormal=normal;flex(fp,objectNormal);vG=aGlow;vS=aSurf;vT=iB;vLN=normal;vL.z+=iA.x*.37;')
      .replace('#include <begin_vertex>', 'vec3 transformed=fp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_INSTANCING
vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
#else
vW=(modelMatrix*vec4(transformed,1.)).xyz;
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL,vG,vW,vLN;varying vec4 vS,vT;varying vec2 vC;\n${PARS}`)
      .replace('#include <clipping_planes_fragment>', CUT)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 an=abs(vLN);vec2 q=an.y>an.x&&an.y>an.z?vL.xz:an.x>an.z?vL.zy:vL.xy;
float wn=texture2D(uNoise,q*.8).r,wf=texture2D(uNoise,q*2.7+.31).g,wk=vS.w;
diffuseColor.rgb*=mix(1.-vS.z,1.+vS.z*.55,smoothstep(.3,.68,wn));
if(wk>.5&&wk<1.5){vec3 g=abs(fract(vL*2.6)-.5);diffuseColor.rgb*=mix(.5,1.,smoothstep(0.,.035,min(g.x,min(g.y,g.z))));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.085,.09),smoothstep(.56,.68,wf*.6+wn*.45)*.75);}
else if(wk>1.5&&wk<2.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.3,.28),smoothstep(.57,.68,wf*.6+wn*.45)*.7);
else if(wk>2.5&&wk<3.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.08,.08),smoothstep(.57,.7,wf*.6+wn*.45)*.7);
// Grime gathers low, which also seats everything on the ground.
diffuseColor.rgb*=mix(.5,1.,smoothstep(-.02,.42,vL.y));diffuseColor.rgb=mix(diffuseColor.rgb,vT.rgb,vT.w*.6);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vS.y+(wf-.5)*.6,.1,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vS.x;')
      .replace('#include <emissivemap_fragment>', `vec3 wN=inverseTransformDirection(normal,viewMatrix);float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.5);
// A painted sky for metal to reflect: cold floodlight above, warm ground below.
vec3 rd=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);vec3 sky=mix(vec3(.2,.13,.09),vec3(.42,.5,.66),smoothstep(-.25,.75,rd.y))+vec3(.9,1.,1.25)*smoothstep(.72,.95,dot(rd,vec3(-.58,.69,-.43)));
totalEmissiveRadiance+=sky*mix(vec3(.03),diffuseColor.rgb,metalnessFactor)*(1.25-roughnessFactor)*1.15*smoothstep(-.1,.5,vL.y);
totalEmissiveRadiance+=vG*(wk>3.5?.4+rim*3.:1.)+diffuseColor.rgb*flashes(vW,wN)+vT.rgb*vT.w*(.25+rim*.8)+vec3(.1,.13,.18)*rim*step(wk,3.5);
totalEmissiveRadiance+=vec3(1.,.62,.3)*smoothstep(.09,0.,vC.x-vL.y)*2.5;`)
      .replace('#include <opaque_fragment>', 'outgoingLight=veil(outgoingLight,vW);\n#include <opaque_fragment>');
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = s => {
    s.uniforms.uTime = shared.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FLEXER}`).replace('#include <begin_vertex>', 'vec3 transformed=position,fn=vec3(0.,1.,0.);flex(transformed,fn);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;varying vec2 vC;').replace('#include <clipping_planes_fragment>', CUT);
  };
  return { surface, depth };
}

export interface Model { geo: THREE.BufferGeometry; /** Half width, half depth and height, before scaling. */ rx: number; rz: number; top: number }
/** Melts a model's parts into one mesh that carries its own colors and motion. */
export function meld(root: THREE.Object3D, f: FactionId, alt: boolean): Model {
  root.updateMatrixWorld(true);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], glo: number[] = [], sur: number[] = [], fle: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3(), c = new THREE.Color(), e = new THREE.Color(), nm = new THREE.Matrix3();
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = o.userData.mat as string, s = surfaceOf(name, f, alt), base = pos.length / 3;
    let g = o.geometry as THREE.BufferGeometry;
    if (s.flat && g.index) { g = g.toNonIndexed(); g.computeVertexNormals(); }
    c.set(s.color); e.set(s.glow?.[0] ?? '#000000').multiplyScalar(s.glow?.[1] ?? 0); nm.getNormalMatrix(o.matrixWorld);
    // Parts that were not given a motion get one that suits what they are made of.
    let flex = o.userData.flex as number[] | undefined;
    if (!flex) { const m = v.setFromMatrixPosition(o.matrixWorld); flex = name === 'core' && f !== 'compact' ? [FLEX.pulse, m.x, m.y, m.z] : f === 'bloom' && name === 'skin' ? [FLEX.sway, 0.035, 0.012, 0] : f === 'choir' && (name === 'metal' || name === 'hum') ? [FLEX.drift, 1.6, m.x * 3, 0.03] : [0, 0, 0, 0]; }
    const p = g.attributes.position, n = g.attributes.normal, flip = o.matrixWorld.determinant() < 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b); glo.push(e.r, e.g, e.b); sur.push(s.metal, s.rough, s.wear, s.kind); fle.push(flex[0], flex[1], flex[2], flex[3]);
    }
    const count = g.index?.count ?? p.count, at = (i: number) => base + (g.index ? g.index.getX(i) : i);
    for (let i = 0; i < count; i += 3) idx.push(at(i), at(i + (flip ? 2 : 1)), at(i + (flip ? 1 : 2)));
  });
  const geo = new THREE.BufferGeometry(), set = (n: string, a: number[], k: number) => geo.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  set('position', pos, 3); set('normal', nor, 3); set('color', col, 3); set('aGlow', glo, 3); set('aSurf', sur, 4); set('aFlex', fle, 4); geo.setIndex(idx);
  geo.computeBoundingBox(); const b = geo.boundingBox!;
  return { geo, rx: Math.max(-b.min.x, b.max.x), rz: Math.max(-b.min.z, b.max.z), top: b.max.y };
}

/** Every copy of one model, drawn together. */
export class Batch {
  mesh: THREE.InstancedMesh; private a!: THREE.InstancedBufferAttribute; private b!: THREE.InstancedBufferAttribute; private c!: THREE.InstancedBufferAttribute; private cap = 0;
  private scene: THREE.Scene; model: Model; private mat: THREE.Material; private depth: THREE.Material;
  constructor(scene: THREE.Scene, model: Model, mat: THREE.Material, depth: THREE.Material) {
    this.scene = scene; this.model = model; this.mat = mat; this.depth = depth; this.mesh = this.grow(16);
  }
  private grow(cap: number): THREE.InstancedMesh {
    const old = this.mesh as THREE.InstancedMesh | undefined, g = new THREE.BufferGeometry(), m = this.model.geo;
    for (const [n, a] of Object.entries(m.attributes)) g.setAttribute(n, a); g.setIndex(m.index);
    const attr = (n: string, k: number, was?: THREE.InstancedBufferAttribute) => { const d = new Float32Array(cap * k); if (was) d.set(was.array as Float32Array); const a = new THREE.InstancedBufferAttribute(d, k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = attr('iA', 4, this.a); this.b = attr('iB', 4, this.b); this.c = attr('iC', 2, this.c);
    const mesh = new THREE.InstancedMesh(g, this.mat, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) { (mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array); this.scene.remove(old); old.geometry.dispose(); old.dispose(); }
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = this.depth;
    this.cap = cap; this.scene.add(mesh); return mesh;
  }
  clear() { this.mesh.count = 0; }
  /** Angles follow the map: 0 points right, a quarter turn points down the screen. */
  put(x: number, y: number, z: number, yaw: number, scale: number, look: { phase?: number; dist?: number; recoil?: number; aim?: number; tint?: THREE.Color; mix?: number; cut?: number; alpha?: number; lean?: number } = {}) {
    if (this.mesh.count >= this.cap) { const n = this.mesh.count; this.mesh = this.grow(this.cap * 2); this.mesh.count = n; }
    const i = this.mesh.count++, m = this.mesh.instanceMatrix.array as Float32Array, o = i * 16, c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale, l = (look.lean ?? 0) * scale;
    m[o] = c; m[o + 1] = l; m[o + 2] = s; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = scale; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = -s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const t = look.tint;
    this.a.setXYZW(i, look.phase ?? 0, (look.dist ?? 0) / scale, look.recoil ?? 0, look.aim ?? 0); this.b.setXYZW(i, t?.r ?? 0, t?.g ?? 0, t?.b ?? 0, t ? look.mix ?? 0 : 0); this.c.setXY(i, look.cut ?? 99, look.alpha ?? 1);
  }
  commit() {
    const n = this.mesh.count; this.mesh.visible = n > 0; if (!n) return;
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.a, 4], [this.b, 4], [this.c, 2]] as [THREE.InstancedBufferAttribute, number][]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
