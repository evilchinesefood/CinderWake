// Three art directions. Same models, same battle, different light, materials and finish.
import * as THREE from 'three';

const NOISE = `
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}
vec2 h22(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float crack(vec2 x){vec2 n=floor(x),f=fract(x),mg,mr;float md=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h22(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}md=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+h22(n+g)-f;if(dot(mr-r,mr-r)>.00001)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}return md;}
`;
/** Adds wear, grime and panel seams to any standard or toon material, using position instead of textures. */
function weather(mat, { amount = 0.35, scale = 7, rough = 0.25, seams = 0, edge = null } = {}) {
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position+modelMatrix[3].xyz*.37;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float wn=fbm(vP*float(${scale})),wf=fbm(vP*float(${scale})*4.);
diffuseColor.rgb*=mix(1.-float(${amount}),1.+float(${amount})*.55,smoothstep(.25,.7,wn));
${edge ? `diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${edge}),smoothstep(.6,.72,wf*.6+wn*.45)*.75);` : ''}
${seams ? `{vec3 q=abs(fract(vP*float(${seams}))-.5);float l=min(q.x,min(q.y,q.z));diffuseColor.rgb*=mix(.55,1.,smoothstep(.0,.035,l));}` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(wf-.5)*float(${rough})*2.,.08,1.);`);
  };
  mat.customProgramCacheKey = () => [amount, scale, rough, seams, edge].join();
  return mat;
}
/** Ground shader: strata, dust, burning cracks, and living mire around the reef. */
function ground(mat, o) {
  const v = c => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vUp=normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;varying float vUp;\n${NOISE}\nfloat gMire,gHot;`)
      .replace('#include <color_fragment>', `
float big=fbm(vec3(vP.xz*.22,1.)),mid=fbm(vec3(vP.xz*1.1,4.)),fine=fbm(vec3(vP.xz*6.,9.));
${o.flat ? 'mid=floor(mid*5.)/5.;big=floor(big*5.)/5.;fine=.5;' : ''}
vec3 col=mix(${v(o.low)},${v(o.high)},smoothstep(.3,.68,big*.55+mid*.5));
col*=mix(.72,1.2,fine);
float cliff=1.-smoothstep(.62,.9,vUp);
col=mix(col,${v(o.cliff)}*mix(.6,1.3,fbm(vec3(vP.x*1.5,vP.y*7.,vP.z*1.5))),cliff);
float ck=crack(vP.xz*.62+fbm(vec3(vP.xz*.9,2.))*.9),zone=smoothstep(.47+float(${o.calm ?? 0}),.6+float(${o.calm ?? 0}),fbm(vec3(vP.xz*.2+3.,6.)))*(1.-cliff);
col*=mix(1.,.45,(1.-smoothstep(.0,.09,ck))*(float(${o.calm ? 0.12 : 0.35})+.65*zone));
gHot=(1.-smoothstep(.0,${o.flat ? '.028' : '.034'},ck))*zone;
vec2 mc=vP.xz-vec2(${o.mire});float md=length(mc)+(fbm(vec3(vP.xz*.8,3.))-.5)*5.;
gMire=(1.-smoothstep(${o.flat ? '6.9,7.' : '5.4,7.4'},md))*(1.-cliff);
float vein=(1.-smoothstep(.0,.07,crack(vP.xz*1.5+mid)))*float(${o.veins ?? 1});
vec3 mire=mix(${v(o.mireLow)},${v(o.mireHigh)},smoothstep(.3,.7,mid));mire=mix(mire,${v(o.vein)},vein*.55);
col=mix(col,mire,gMire);gHot*=1.-gMire;
diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.95,.7,fine),.52,gMire);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=${v(o.hot)}*gHot*float(${o.heat})*(.5+fine);${o.mireGlow ? `totalEmissiveRadiance+=${v(o.vein)}*vein*gMire*float(${o.mireGlow});` : ''}`);
  };
  mat.customProgramCacheKey = () => 'ground' + JSON.stringify(o);
  return mat;
}
const glow = (c, k) => { const m = new THREE.MeshBasicMaterial({ color: c }); m.color.multiplyScalar(k); m.toneMapped = true; return m; };
const std = (c, metalness, roughness, w, extra = {}) => weather(new THREE.MeshStandardMaterial({ color: c, metalness, roughness, ...extra }), w);
const memo = f => { const c = {}; return n => (c[n] ??= f(n)); };

export const STYLES = {
  forge: {
    name: 'Forged Neon', exposure: 1.3, bloom: [0.42, 0.5, 0.8], fog: ['#0b1026', 26, 62], back: '#070a18', ao: true, edges: { hull: '#ffb04a', trim: '#ffb04a', stone: '#b6a4ff' },
    lights: [['hemi', '#6a7ce0', '#2a1826', 1.9], ['sun', '#a9bcff', 3.2, [-9, 15, -8]], ['dir', '#ff5a8a', 0.9, [12, 6, 9]]],
    mats: memo(n => ({
      hull: () => std('#8a6238', 0.45, 0.42, { amount: 0.4, seams: 2.6 }), trim: () => std('#4a4852', 0.6, 0.45, { amount: 0.4 }), steel: () => std('#59606e', 0.9, 0.35, {}), dark: () => std('#1a1b24', 0.6, 0.6, {}), black: () => std('#050509', 0.1, 0.9, {}),
      glow: () => glow('#ffc36b', 3.4), shell: () => std('#2c6b34', 0.15, 0.4, { amount: 0.5 }, { emissive: '#2c7a1a', emissiveIntensity: 0.5 }), skin: () => std('#4f9a35', 0.1, 0.38, { amount: 0.4 }, { emissive: '#5fdc2f', emissiveIntensity: 0.42 }),
      veil: () => new THREE.MeshStandardMaterial({ color: '#7dff8a', emissive: '#38d94e', emissiveIntensity: 0.7, transparent: true, opacity: 0.62, roughness: 0.2, side: 2 }), spot: () => glow('#c8ff7a', 1.9),
      core: () => null, stone: () => std('#2b2848', 0.5, 0.25, { amount: 0.3 }), metal: () => std('#7a70c8', 0.9, 0.22, { amount: 0.2 }, { emissive: '#6a55ff', emissiveIntensity: 0.7 }), hum: () => glow('#b9a8ff', 2.6),
      cinder: () => std('#ff6a2a', 0.1, 0.25, { amount: 0.3 }, { emissive: '#ff4a12', emissiveIntensity: 1.7 }), ichor: () => glow('#2d5cff', 1.5), ichorline: () => glow('#9dbcff', 2.2), rock: () => std('#252a42', 0.1, 0.9, { amount: 0.4, scale: 2 }),
    })[n]()), core: { bloom: () => glow('#ff4a68', 2.4), choir: () => glow('#ffffff', 3) },
    ground: () => ground(new THREE.MeshStandardMaterial({ roughness: 1 }), { low: '#0d1124', high: '#262d4a', cliff: '#2a3155', hot: '#ff5a1e', heat: 2.6, mire: '11.5,-1.5', mireLow: '#0b2415', mireHigh: '#1c4a22', vein: '#3f9a34', mireGlow: 0.16 }),
    fx: { shot: ['#ffd08a', 4], spit: ['#b6ff5a', 3.4], hum: ['#c4b6ff', 4], fire: ['#ffb45e', '#ff5a2a', '#4a1a2a'], smoke: ['#1c1a2c', 0.8], ring: 1.9 },
  },
  dusk: {
    name: 'Ember Dusk', exposure: 1.0, bloom: [0.28, 0.6, 0.86], fog: ['#a8664a', 24, 78], back: '#3a2420', ao: true,
    lights: [['hemi', '#9db0d8', '#5a3526', 1.15], ['sun', '#ffbf85', 4.6, [-13, 9.5, 5]], ['dir', '#7fa0ff', 0.7, [10, 8, -10]]],
    mats: memo(n => ({
      hull: () => std('#c98a34', 0.25, 0.52, { amount: 0.38, seams: 2.6, edge: '.16,.13,.115' }), trim: () => std('#ded3bd', 0.1, 0.6, { amount: 0.35, edge: '.2,.15,.12' }), steel: () => std('#7d8089', 0.85, 0.42, { amount: 0.4 }), dark: () => std('#35343a', 0.45, 0.7, {}), black: () => std('#0c0b0d', 0.1, 0.9, {}),
      glow: () => glow('#ffd894', 2.2), shell: () => std('#5d7f3a', 0, 0.42, { amount: 0.5, scale: 9 }), skin: () => std('#a9b45a', 0, 0.48, { amount: 0.45, scale: 8, edge: '.42,.2,.17' }),
      veil: () => new THREE.MeshPhysicalMaterial({ color: '#d8e8a0', transparent: true, opacity: 0.7, roughness: 0.18, clearcoat: 1, side: 2 }), spot: () => std('#f0ecb8', 0, 0.5, { amount: 0.2 }),
      core: () => null, stone: () => std('#4b4668', 0.3, 0.22, { amount: 0.35 }), metal: () => std('#cbbfe6', 0.95, 0.2, { amount: 0.2 }), hum: () => glow('#c9bcff', 1.5),
      cinder: () => std('#e2602a', 0.05, 0.2, { amount: 0.35 }, { emissive: '#ff3c0a', emissiveIntensity: 0.55 }), ichor: () => new THREE.MeshPhysicalMaterial({ color: '#2a55c8', roughness: 0.06, clearcoat: 1, emissive: '#1a48d0', emissiveIntensity: 0.5 }), ichorline: () => glow('#a9c4ff', 0.9), rock: () => std('#8a6656', 0, 0.95, { amount: 0.4, scale: 2 }),
    })[n]()), core: { bloom: () => std('#e0435a', 0, 0.25, { amount: 0.3 }, { emissive: '#ff2848', emissiveIntensity: 0.55 }), choir: () => glow('#fff6e8', 1.8) },
    ground: () => ground(new THREE.MeshStandardMaterial({ roughness: 1 }), { low: '#54382f', high: '#a3765a', cliff: '#8f5f49', hot: '#ff6a20', heat: 1.7, mire: '11.5,-1.5', mireLow: '#2f3d1c', mireHigh: '#667338', vein: '#a4a653', mireGlow: 0 }),
    fx: { shot: ['#fff0c4', 3], spit: ['#cdf07a', 1.8], hum: ['#dcd2ff', 2.6], fire: ['#ffdc9a', '#ff8433', '#5a3a30'], smoke: ['#2c211e', 0.95], ring: 1 },
  },
  ink: {
    name: 'Ash and Ink', exposure: 1, toon: true, flat: true, fog: ['#3b2436', 34, 84], back: '#1a1220', outline: 0.026,
    lights: [['hemi', '#ffffff', '#c8b8d8', 1.5], ['sun', '#ffe9cf', 3.0, [-9, 13, 6]]],
    mats: memo(n => ({ hull: '#f0a02e', trim: '#fff1d6', steel: '#8b93ad', dark: '#3b3850', black: '#15111c', glow: '!#fff6c8', shell: '#4c9a4a', skin: '#a6d957', veil: '#c9f08e', spot: '!#f4ffc4', core: null, stone: '#5a4a9e', metal: '#d3c4ff', hum: '!#efe8ff', cinder: '!#ff6a33', ichor: '!#3c78ff', ichorline: '!#c3d8ff', rock: '#73567a' })[n]),
    core: { bloom: () => '!#ff4a6a', choir: () => '!#ffffff' },
    ground: t => ground(new THREE.MeshToonMaterial({ gradientMap: t }), { flat: true, low: '#5a4160', high: '#8a6480', cliff: '#9a6f86', hot: '#ff7a35', heat: 1.1, mire: '11.5,-1.5', mireLow: '#2c5a46', mireHigh: '#46805a', vein: '#9ad85a', mireGlow: 0 }),
    fx: { shot: ['#fff6c8', 1], spit: ['#d8ff6a', 1], hum: ['#efe8ff', 1], fire: ['#fff3b8', '#ff8a2e', '#e2404a'], smoke: ['#2c2036', 1], ring: 1 },
  },
};

/** Same base as another style, with some surfaces replaced. */
const vary = (base, over, rest) => { const own = memo(n => over[n]?.()); return { ...STYLES[base], ...rest, mats: n => own(n) ?? STYLES[base].mats(n) }; };
const CLOSE = [16.2, 13.6, 1.25];

STYLES.blacksite = vary('forge', {
  hull: () => std('#94754c', 0.35, 0.5, { amount: 0.5, seams: 2.6, edge: '.09,.085,.09' }), trim: () => std('#565a61', 0.5, 0.5, { amount: 0.45, edge: '.32,.3,.28' }), steel: () => std('#6c727c', 0.9, 0.38, { amount: 0.4 }), dark: () => std('#24262c', 0.5, 0.62, {}),
  glow: () => glow('#ffb765', 4.2), shell: () => std('#344a34', 0, 0.36, { amount: 0.55, scale: 9 }), skin: () => std('#76875a', 0, 0.42, { amount: 0.5, scale: 8, edge: '.2,.08,.08' }, { emissive: '#4c7a1e', emissiveIntensity: 0.18 }), spot: () => glow('#b9e86a', 1.3),
  veil: () => new THREE.MeshPhysicalMaterial({ color: '#9fc7a0', emissive: '#2d6b3a', emissiveIntensity: 0.5, transparent: true, opacity: 0.6, roughness: 0.15, clearcoat: 1, side: 2 }),
  stone: () => std('#38344f', 0.4, 0.2, { amount: 0.35 }), metal: () => std('#a9a3c4', 0.95, 0.2, { amount: 0.25 }, { emissive: '#5a48d8', emissiveIntensity: 0.25 }), rock: () => std('#3e424b', 0, 0.85, { amount: 0.45, scale: 2 }),
  cinder: () => std('#c9481c', 0.05, 0.22, { amount: 0.4 }, { emissive: '#ff4210', emissiveIntensity: 0.95 }),
}, {
  name: 'Blacksite', exposure: 1.2, bloom: [0.34, 0.6, 0.85], fog: ['#1b222d', 20, 52], back: '#0c0f14', edges: null, cam: CLOSE,
  lights: [['hemi', '#8c9dbd', '#2b221e', 1.35], ['sun', '#c4d4f5', 3.6, [-10, 12, -8]], ['dir', '#ff9a5a', 0.85, [11, 5, 8]]],
  core: { bloom: () => std('#c4304a', 0, 0.2, { amount: 0.35 }, { emissive: '#ff1f3e', emissiveIntensity: 1.1 }), choir: () => glow('#ffffff', 2.6) },
  ground: () => ground(new THREE.MeshStandardMaterial({ roughness: 1 }), { low: '#1d2026', high: '#4b4e56', cliff: '#565a64', hot: '#ff5a1e', heat: 2.2, calm: 0.09, mire: '11.5,-1.5', mireLow: '#141d15', mireHigh: '#37432b', vein: '#5b6b38', veins: 0.45, mireGlow: 0.05 }),
  fx: { shot: ['#ffd9a0', 3.4], spit: ['#b9ee62', 2.4], hum: ['#cfc4ff', 3.2], fire: ['#ffc070', '#ff6426', '#3a2622'], smoke: ['#15161a', 0.9], ring: 0.85 },
});
STYLES.signal = vary('forge', {
  hull: () => std('#2f3140', 0.7, 0.34, { amount: 0.25 }), trim: () => std('#c9762a', 0.4, 0.4, { amount: 0.25 }), glow: () => glow('#ffcf80', 3.6), steel: () => std('#7e88a0', 0.9, 0.28, { amount: 0.2 }),
  shell: () => std('#16503f', 0.1, 0.3, { amount: 0.35 }, { emissive: '#0d8f63', emissiveIntensity: 0.3 }), skin: () => std('#3fd08a', 0.05, 0.35, { amount: 0.25 }, { emissive: '#25e08a', emissiveIntensity: 0.35 }), rock: () => std('#2a2c4c', 0.1, 0.8, { amount: 0.3, scale: 2 }),
}, {
  name: 'Signal', exposure: 1.3, bloom: [0.4, 0.45, 0.82], fog: ['#141336', 22, 56], back: '#0b0a1e', edges: { hull: '#ff9d3c', stone: '#a08cff' }, cam: CLOSE,
  lights: [['hemi', '#7a86ff', '#26143c', 1.7], ['sun', '#8fe6ff', 3.4, [-10, 12, -8]], ['dir', '#ff3f8e', 2.0, [12, 5, 6]]],
  ground: () => ground(new THREE.MeshStandardMaterial({ roughness: 1 }), { low: '#17173a', high: '#2b2a5a', cliff: '#4a4488', hot: '#ff5a3c', heat: 2, calm: 0.13, mire: '11.5,-1.5', mireLow: '#0a2b33', mireHigh: '#0f4a45', vein: '#2be0a0', veins: 0.5, mireGlow: 0.14 }),
});
