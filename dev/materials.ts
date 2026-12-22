/** Material test bench. ?cam=spire5k|spire500|spire50|spire3|slope..|glacier..|forest..&snow=.5&az=60&el=35&t=<s>&debug=1..6
 *  Exports the procedural stand-in world so that dev/water.ts can reuse it. */
import * as THREE from 'three';
import { FullscreenPass, passMaterial, registerChunk } from '../src/core/shaders';
import { shared } from '../src/core/shared';
import { TerrainMaterials } from '../src/materials/materials';

export const Q = new URLSearchParams(location.search);
export const num = (k: string, d: number) => (Q.has(k) ? +Q.get(k)! : d);
registerChunk('pat_atmosphere', `#ifndef PAT_ATMOSPHERE
#define PAT_ATMOSPHERE
vec3 keyLight(vec3 wp){ float m=1./max(uKeyDir.y+.05,.05); return uKeyIrradiance*exp(-vec3(.045,.085,.17)*m*exp(-wp.y/8000.)*1.3); }
vec3 skyRadiance(vec3 d){ float y=max(d.y,0.); vec3 c=mix(vec3(1.35,1.75,2.3),vec3(.22,.52,1.35),pow(y,.42)); float s=max(dot(d,uKeyDir),0.); c+=vec3(1.,.8,.55)*(pow(s,8.)*.5+pow(s,90.)*2.);
  float cl=smoothstep(.55,.75,fbm(d.xz/(d.y+.25)*1.8,4))*smoothstep(.02,.2,d.y); c=mix(c,vec3(3.2),cl*.8); return d.y<0.?c*mix(1.,.5,saturate(-d.y*4.)):c; }
vec3 skyIrradiance(vec3 n){ return mix(vec3(.75,.68,.6),vec3(1.7,2.5,4.1),n.y*.5+.5)*.8; }
float cloudShadow(vec3 wp){ return 1.; }
#endif`);

// ---------------------------------------------------------------- procedural world
const RT = new Float32Array(65536).map((_, i) => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); }); const H = (x: number, y: number) => RT[((x * 57 + (y >> 8) * 7) & 255) * 256 ^ ((y * 131 + x) & 255) ^ ((x * 211) & 65535)];
const vn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = H(i, j), b = H(i + 1, j), c = H(i, j + 1), d = H(i + 1, j + 1); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; };
const fbm = (x: number, y: number, o: number, ridge = false) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { const v = vn(x, y); s += a * (ridge ? 1 - Math.abs(2 * v - 1) : v); [x, y] = [1.6 * x - 1.2 * y + 5.1, 1.2 * x + 1.6 * y + 1.7]; a *= .5; } return s; };
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const LAKE = { x: 1100, z: 2900, r: 620, level: 1180 };
const tower = (x: number, z: number, cx: number, cz: number, R: number, hgt: number, seed: number) => {
  let r = 0; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + H(seed, i) * .8; r = Math.max(r, ((x - cx) * Math.cos(a) + (z - cz) * Math.sin(a)) / (R * (.75 + .5 * H(i, seed)))); }
  r += (fbm(x / 160, z / 160, 3) - .45) * .22; return hgt * (1 - ss(.12, 1, r) * .93) * (r < 1.6 ? 1 : 0) - (r < .3 ? r * 260 : 78) * (r < 1.6 ? 1 : 0) * .5 + (r >= 1 ? 0 : 0);
};
export function height(x: number, z: number): number {
  if (sample) return sample(x, z);
  const d = Math.hypot(x, z); let h = 480 + 1500 * Math.exp(-d * d / (2 * 2300 * 2300)) + (fbm(x / 1900 + 3, z / 1900, 7, true) - .5) * 1100 * (1 - .5 * Math.exp(-d * d / 4e6)) + 250 * ss(9000, 26000, d) * fbm(x / 5000, z / 5000, 4, true) * 6;
  h = Math.max(h, tower(x, z, 0, 0, 620, 1420, 1) + 1950 * ss(1.6 * 700, 500, d), tower(x, z, -520, 760, 330, 900, 2) + 1750 * ss(700, 260, Math.hypot(x + 520, z - 760)));
  const l = Math.hypot(x - LAKE.x, (z - LAKE.z) * 1.35) / LAKE.r + (fbm(x / 260, z / 260, 4) - .45) * .55;
  if (l < 2.2) { const bed = LAKE.level + (l - 1) * (l < 1 ? 62 : 150) + (fbm(x / 23, z / 23, 4) - .45) * 5; h = bed + (Math.max(h, LAKE.level + 12) - bed) * ss(1.05, 2.2, l); }
  return h;
}
export const REAL = Q.get('world') === 'real';
const devTex: Record<string, THREE.IUniform> = { tDevCover: { value: null }, tDevSat: { value: null } };
export let lakesJson: { id: string; name: string; level: number; minX: number; maxX: number; minZ: number; maxZ: number; color: [number, number, number]; turbidity: number }[] = [];
async function gunzip(url: string) { const b = new Uint8Array(await (await fetch(url)).arrayBuffer()); if (b[0] !== 0x1f || b[1] !== 0x8b) return b; return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
let sample: ((x: number, z: number) => number) | null = null;
/** the pipeline's real terrain at half resolution, when public/data/fitzroy exists */
async function loadReal(n: number, hd: Float32Array) {
  const base = '/data/fitzroy/', info = await (await fetch(base + 'terrain.json')).json(); lakesJson = info.lakes;
  await Promise.all(['far', 'mid', 'core'].map(async (k, l) => {
    const { n: m, min, max } = info.heights[k], b = await gunzip(`${base}height_${k}.bin.gz`), f = m / n, N = m * m, row = new Uint16Array(m);
    for (let j = 0; j < m; j++) { let v = 0; for (let i = 0; i < m; i++) { const z = (b[j * m + i] << 8) | b[N + j * m + i]; v = (v + ((z >> 1) ^ -(z & 1))) & 65535; row[i] = v; } const J = Math.floor(j / f); for (let i = 0; i < m; i++) hd[l * n * n + J * n + Math.floor(i / f)] += (min + (max - min) * row[i] / 65535) / (f * f); }
  }));
  const cov = new Uint8Array(2048 * 2048 * 8), sat = new Uint8Array(2048 * 2048 * 8);
  await Promise.all(['far', 'mid'].map(async (k, l) => {
    cov.set(await gunzip(`${base}cover_${k}.bin.gz`), l * 2048 * 2048 * 4); const im = await createImageBitmap(await (await fetch(`${base}sat_${k}.webp`)).blob()); const c = new OffscreenCanvas(2048, 2048).getContext('2d')!; c.drawImage(im, 0, 0, 2048, 2048); sat.set(c.getImageData(0, 0, 2048, 2048).data, l * 2048 * 2048 * 4);
  }));
  const T = (d: Uint8Array) => { const t = new THREE.DataArrayTexture(d as never, 2048, 2048, 2); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  devTex.tDevCover.value = T(cov); devTex.tDevSat.value = T(sat);
  sample = (x, z) => { for (let l = 2; l >= 0; l--) { const v = shared.uLevels.value[l], u = (x - v.x) / v.z + .5, w = (z - v.y) / v.z + .5; if (Math.min(u, w) > .06 && Math.max(u, w) < .94) return hd[l * n * n + Math.floor(w * n) * n + Math.floor(u * n)]; } return 0; };
}
export async function buildWorld() {
  const n = REAL ? 2048 : Math.round(num('res', 1024)), lv = shared.uLevels.value, hd = new Float32Array(n * n * 3), nd = new Uint8Array(n * n * 12);
  if (REAL) await loadReal(n, hd);
  for (let l = 0; l < 3; l++) {
    const { x: cx, y: cz, z: s } = lv[l], t = s / n, o = l * n * n;
    if (!REAL) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hd[o + j * n + i] = height(cx - s / 2 + (i + .5) * t, cz - s / 2 + (j + .5) * t);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const g = (a: number, b: number) => hd[o + Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))];
      const nx = (g(i - 1, j) - g(i + 1, j)) / (2 * t), nz = (g(i, j - 1) - g(i, j + 1)) / (2 * t), k = 1 / Math.hypot(nx, 1, nz); let oc = 0;
      for (const r of [3, 9, 24]) { const m = (g(i - r, j) + g(i + r, j) + g(i, j - r) + g(i, j + r)) / 4 - g(i, j); oc += Math.max(0, m / (r * t)); }
      const q = (o + j * n + i) * 4; nd[q] = (nx * k * .5 + .5) * 255; nd[q + 1] = (nz * k * .5 + .5) * 255; nd[q + 2] = 255 / (1 + oc * .9); nd[q + 3] = 255;
    }
  }
  const T = (d: Float32Array | Uint8Array, f: THREE.PixelFormat, ty: THREE.TextureDataType, mip: boolean, m = n) => { const t = new THREE.DataArrayTexture(d as never, m, m, 3); t.format = f; t.type = ty; t.magFilter = THREE.LinearFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mip; t.anisotropy = mip ? 8 : 1; t.needsUpdate = true; return t; };
  shared.tHeight.value = T(hd, THREE.RedFormat, THREE.FloatType, false); shared.tNormalAO.value = T(nd, THREE.RGBAFormat, THREE.UnsignedByteType, true);
  // light
  const az = num('az', 60) * Math.PI / 180, el = num('el', 38) * Math.PI / 180, L = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  shared.uSunDir.value.copy(L); shared.uKeyDir.value.copy(L); shared.uSnow.value = num('snow', .5); shared.uWind.value.set(num('wind', 8), num('wind', 8) * .35); shared.uTime.value = num('t', 12);
  const m = 512, sd = new Float32Array(m * m * 6);
  for (let l = 0; l < 3; l++) {
    const { x: cx, y: cz, z: s } = lv[l], o = l * n * n, k = Math.hypot(L.x, L.z), dx = L.x / k, dz = L.z / k, tan = L.y / k, st = s / m * .8, samp = (x: number, z: number) => { const i = Math.floor((x - cx + s / 2) / s * n), j = Math.floor((z - cz + s / 2) / s * n); return i < 0 || j < 0 || i >= n || j >= n ? -1e4 : hd[o + j * n + i]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const x = cx - s / 2 + (i + .5) * s / m, z = cz - s / 2 + (j + .5) * s / m; let mx = -1e4, mg = -1e4;
      for (let q = 1; q < 170; q++) { const D = q * st; if (4200 - D * tan < Math.max(mx, 300)) break; const h = samp(x + dx * D, z + dz * D); mx = Math.max(mx, h - D * tan - D * .005 * 2); mg = Math.max(mg, h - D * tan + D * .005); }
      const q = (l * m * m + j * m + i) * 2; sd[q] = mx / 1000; sd[q + 1] = mg / 1000;
    }
  }
  shared.tShadow.value = T(sd, THREE.RGFormat, THREE.FloatType, false, m);
}

// ---------------------------------------------------------------- terrain stand-in
const COVER = REAL ? `
uniform mediump sampler2DArray tDevCover,tDevSat;
void devCover(vec3 p,vec3 n,out vec4 cover,out vec3 sat){ float w=levelWeight(p.xz,1); vec3 a=vec3(levelUv(p.xz,0),0.),b=vec3(levelUv(p.xz,1),1.);
#ifdef DEV_VERT
 cover=mix(textureLod(tDevCover,a,0.),textureLod(tDevCover,b,0.),w); sat=vec3(.2);
#else
 cover=mix(texture(tDevCover,a),texture(tDevCover,b),w); sat=pow(mix(texture(tDevSat,a),texture(tDevSat,b),w).rgb,vec3(2.2));
#endif
}` : `
void devCover(vec3 p,vec3 n,out vec4 cover,out vec3 sat){
  float w=fbm(p.xz/260.,4)-.47, st=n.y;
  float g=smoothstep(1500.,1800.,p.y+w*900.+(n.x*.4+n.z*.7)*350.)*smoothstep(.42,.74,st+w*.2);
  float b=g*smoothstep(.45,.6,vnoise(p.xz/520.+7.))*smoothstep(2150.,1850.,p.y);
  float r=smoothstep(1050.,860.,p.y+w*500.)*smoothstep(.70,.82,st);
  float a=smoothstep(1500.,1150.,p.y+w*500.)*smoothstep(.72,.88,st)*(1.-r)*(.35+.65*smoothstep(.4,.6,vnoise(p.xz/140.)));
  float lake=smoothstep(${(LAKE.level + 14).toFixed(1)},${(LAKE.level + 5).toFixed(1)},p.y)*step(length(p.xz-vec2(${LAKE.x}.,${LAKE.z}.)),900.); a*=1.-lake; r*=1.-lake; g*=1.-lake; b*=1.-lake;
  float gr=smoothstep(1700.,1300.,length(p.xz)); vec3 rock=mix(vec3(.15,.128,.108),vec3(.33,.31,.285),gr)*(.8+.5*vnoise(p.xz/60.));
  sat=mix(rock,vec3(.115,.105,.06),a); sat=mix(sat,vec3(.03,.045,.02),r); sat=mix(sat,vec3(.8,.83,.87),g); sat=mix(sat,vec3(.55,.63,.68),b); cover=vec4(r,g,b,a); }`;
export const SHADE = `
vec3 devShade(Surface s,vec3 wp,vec3 V){ vec3 L=uKeyDir; float nl=max(dot(s.normal,L),0.); float sh=terrainShadow(wp+s.normal*2.); vec3 H=normalize(L+V);
  float a=s.roughness*s.roughness,a2=a*a,nh=max(dot(s.normal,H),0.),nv=max(dot(s.normal,V),.05); float D=a2/(PI*pow(nh*nh*(a2-1.)+1.,2.)); float F=.04+.96*pow(1.-max(dot(V,H),0.),5.); float G=.25/max(mix(nl*nv,.25*(nl+nv)*2.,.5),.05);
  vec3 c=s.albedo/PI*(keyLight(wp)*nl*sh+skyIrradiance(s.normal)*s.ao*PI*.5); return c+keyLight(wp)*nl*sh*min(D*F*G,4.); }`;
export function terrainMaterial(mats: TerrainMaterials, extra = '') {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...shared, ...mats.uniforms, ...devTex, uRing: { value: new THREE.Vector4() }, uInner: { value: 0 }, uDebug: { value: 0 } }, side: THREE.DoubleSide,
    vertexShader: `#define DEV_VERT
precision highp float; precision highp int; precision highp sampler2DArray; in vec3 position; uniform mat4 projectionMatrix,viewMatrix; uniform vec4 uRing; out vec3 vW; out vec2 vXZ; out float vD;
#include <pat_common>
#include <pat_terrain>
#include <pat_surface_vertex>
${COVER}
void main(){ vec2 xz=position.xz*uRing.z+uRing.xy; vXZ=xz; vec3 p=vec3(xz.x,terrainHeight(xz),xz.y); vec3 n=textureLod(tNormalAO,vec3(levelUv(xz,2),2.),1.).xyz; vec2 q=n.xy*2.-1.; if(levelWeight(xz,2)<1.){ q=textureLod(tNormalAO,vec3(levelUv(xz,1),1.),0.).xy*2.-1.; } vec3 N=normalize(vec3(q.x,sqrt(max(1.-dot(q,q),.003)),q.y));
 vec4 c; vec3 s; devCover(p,N,c,s); vD=surfaceDisplacement(p,N,c)*levelWeight(xz,1); p+=N*vD; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1); }`.replace('#include <pat_surface_vertex>', THREE.ShaderChunk['pat_surface' as never] ? (THREE.ShaderChunk as never as Record<string, string>)['pat_surface'].replace(/dFdx\(wp\)|dFdy\(wp\)/g, 'vec3(1)') : ''),
    fragmentShader: `precision highp float; precision highp int; precision highp sampler2DArray; in vec3 vW; in vec2 vXZ; in float vD; uniform vec4 uRing; uniform float uInner,uDebug; layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_surface>
${COVER}${SHADE}
void main(){ vec2 e=abs(vXZ-uRing.xy); if(max(e.x,e.y)<uInner) discard; vec4 na=terrainNormalAO(vXZ); vec4 c; vec3 s; devCover(vW,na.xyz,c,s); float d=distance(vW,uCamPos);
 Surface S=evalSurface(vW,na.xyz,na.w,d,c,s); vec3 V=normalize(uCamPos-vW); oColor=vec4(devShade(S,vW,V),1); oDist=d; ${extra}
 int D=int(uDebug); if(D>0) oColor.rgb=D==1?S.albedo*4.:D==2?S.normal*2.+2.:D==3?vec3(S.roughness)*4.:D==4?vec3(S.ao)*4.:D==5?vec3(S.forest,S.snow,S.ice)*4.:na.xyz*2.+2.; }` });
}
export function addTerrain(scene: THREE.Scene, mats: TerrainMaterials, fx: number, fz: number, extra = '') {
  const n = Math.round(num('grid', 500)), geo = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2); const rings = [120, 700, 3600, 16000]; const out: THREE.RawShaderMaterial[] = [];
  rings.forEach((r, i) => { const m = terrainMaterial(mats, extra); m.uniforms.uRing.value.set(fx, fz, r, 0); m.uniforms.uInner.value = i ? rings[i - 1] * .995 : 0; const me = new THREE.Mesh(geo, m); me.frustumCulled = false; scene.add(me); out.push(m); }); return out;
}
/** renders `frames` jittered frames and averages them, like a converged TAA */
export async function present(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, frames: number): Promise<string> {
  (window as never as { done: boolean }).done = false;
  const w = innerWidth, h = innerHeight; const o = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
  const gb = new THREE.WebGLRenderTarget(w, h, { ...o, count: 2 }); gb.textures[1].format = THREE.RedFormat; gb.textures[1].type = THREE.FloatType; gb.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);
  const acc = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType, depthBuffer: false });
  const add = passMaterial(`precision highp float; precision highp int; in vec2 vUv; out vec4 o; uniform sampler2D tC,tD; uniform mat4 uInv; uniform float uW;
#include <pat_common>
#include <pat_atmosphere>
void main(){ vec3 c=texture(tC,vUv).rgb; float d=texture(tD,vUv).r; vec4 q=uInv*vec4(vUv*2.-1.,1,1); vec3 dir=normalize(q.xyz/q.w-uCamPos); if(d<=0.) c=skyRadiance(dir); else { vec3 t=exp(-d*vec3(.9,1.5,2.9)*1e-5*exp(-uCamPos.y/9000.)); c=c*t+(1.-t)*vec3(1.25,1.65,2.2); } o=vec4(min(c,vec3(30.))*uW,1); }`, { ...shared, tC: { value: gb.textures[0] }, tD: { value: gb.textures[1] }, uInv: { value: new THREE.Matrix4() }, uW: { value: 1 / frames } });
  add.blending = THREE.CustomBlending; add.blendSrc = add.blendDst = THREE.OneFactor; add.transparent = true;
  const fin = passMaterial(`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tC; uniform float uE; void main(){ vec3 x=texture(tC,vUv).rgb*uE; x=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14); o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),1); }`, { tC: { value: acc.texture }, uE: { value: num('ev', .11) } });
  const A = new FullscreenPass(add), F = new FullscreenPass(fin); renderer.autoClear = false;
  const gl = renderer.getContext() as WebGL2RenderingContext, tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); const qs: WebGLQuery[] = [];
  renderer.setRenderTarget(acc); renderer.setClearColor(0, 0); renderer.clear();
  for (let i = 0; i < frames; i++) {
    shared.uFrame.value = i; cam.setViewOffset(w, h, ((i * .7548777) % 1) - .5, ((i * .5698403) % 1) - .5, w, h); cam.updateMatrixWorld(); add.uniforms.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    renderer.setRenderTarget(gb); renderer.setClearColor(0, 0); renderer.clear(); const q = gl.createQuery()!; if (tq) gl.beginQuery(tq.TIME_ELAPSED_EXT, q); renderer.render(scene, cam); if (tq) { gl.endQuery(tq.TIME_ELAPSED_EXT); qs.push(q); } A.render(renderer, acc);
  }
  F.render(renderer, null);
  await new Promise(r => setTimeout(r, 250)); const t = qs.filter(q => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)).map(q => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6).sort((a, b) => a - b);
  gb.dispose(); acc.dispose(); (window as never as { done: boolean }).done = true; const msg = `opaque pass median ${t[t.length >> 1]?.toFixed(2)} ms (min ${t[0]?.toFixed(2)}) over ${t.length}; ${cam.position.toArray().map(Math.round)}`; console.log('[gpu]', msg); return msg;
}
export const GRANITE = REAL ? [{ x0: 200, z0: -1900, x1: -500, z1: 2300, radius: 1250 }, { x0: -4300, z0: -300, x1: -4000, z1: 4200, radius: 1300 }] : [{ x0: 0, z0: -300, x1: -520, z1: 760, radius: 900 }];
export function makeRenderer() { const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); r.setSize(innerWidth, innerHeight); document.body.appendChild(r.domElement); r.debug.checkShaderErrors = true; return r; }
export function look(cam: THREE.PerspectiveCamera, tx: number, tz: number, azDeg: number, dist: number, up: number, tyOff = 0) {
  const a = azDeg * Math.PI / 180, ty = height(tx, tz) + tyOff; let x = tx + Math.sin(a) * dist, z = tz - Math.cos(a) * dist; const y = Math.max(ty + up, height(x, z) + 1.7); cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); shared.uCamPos.value.copy(cam.position);
}
if (document.body.dataset.page === 'materials') {
  await new Promise(r => setTimeout(r, 300)); const renderer = makeRenderer(); const t0 = performance.now(); await buildWorld(); console.log('[world]', Math.round(performance.now() - t0), 'ms'); const mats = new TerrainMaterials({ granite: GRANITE }); await mats.load(renderer);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(num('fov', 45), innerWidth / innerHeight, .1, 60000);
  const spots: Record<string, [number, number, number]> = { spire: [260, -60, 700], country: [1500, -1300, 0], scree: [900, 1900, 0], glacier: [-300, -1500, 0], forest: [3600, 2600, 0], grass: [2100, 2300, 0] };
  const rings = addTerrain(scene, mats, 0, 0);
  /** re-render with other URL parameters without rebuilding the world: used by scripted screenshots */
  const shoot = async (qs: string) => {
    for (const k of [...Q.keys()]) Q.delete(k); new URLSearchParams(qs).forEach((v, k) => Q.set(k, v));
    const s = spots[Q.get('spot') ?? 'spire'] ?? spots.spire; const d = num('d', 5000), x = num('x', s[0]), z = num('z', s[1]); shared.uSnow.value = num('snow', .5);
    cam.fov = num('fov', 45); cam.updateProjectionMatrix(); look(cam, x, z, num('a', 75), d, num('up', d * .12), num('ty', 0)); mats.uniforms.uSfTune.value.w = num('rime', 2850); if (Q.has('ex')) { cam.position.set(num('ex', 0), 0, num('ez', 0)); cam.position.y = height(cam.position.x, cam.position.z) + num('eh', 2); cam.lookAt(x, height(x, z) + num('ty', 0), z); shared.uCamPos.value.copy(cam.position); }
    const near = Q.has('ex') && num('ring', 0) === 0; rings.forEach(m => { m.uniforms.uRing.value.x = near ? num('ex', 0) : x; m.uniforms.uRing.value.y = near ? num('ez', 0) : z; m.uniforms.uDebug.value = num('debug', 0); }); return present(renderer, scene, cam, num('n', 16));
  };
  (window as never as { shoot: typeof shoot }).shoot = shoot; await shoot(location.search);
}
