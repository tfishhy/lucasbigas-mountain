// Vegetation test bench. ?x&z&h (eye height above ground)&yaw&pitch&fov&sunaz&sunel&aa=1&fly=m/s&view=atlas|impA|impB&q=high
import * as THREE from 'three';
import { FullscreenPass, passMaterial, registerChunk } from '../src/core/shaders';
import { shared } from '../src/core/shared';
import type { FrameContext, QualitySettings } from '../src/core/types';
import { noise2, sstep, sat } from '../src/vegetation/rand';
registerChunk('pat_atmosphere', `#ifndef PAT_ATMOSPHERE
#define PAT_ATMOSPHERE
vec3 keyLight(vec3 wp){return uKeyIrradiance*vec3(.86,.78,.66);}
vec3 skyRadiance(vec3 d){float h=max(d.y,0.);return mix(vec3(1.15,1.35,1.6),vec3(.32,.62,1.35),pow(h,.45));}
vec3 skyIrradiance(vec3 n){return mix(vec3(.75,.72,.55),vec3(1.9,2.7,4.1),n.y*.5+.5);}
float cloudShadow(vec3 wp){return 1.;}
#endif`);
const { VegetationSystem } = await import('../src/vegetation/VegetationSystem');
const P = new URLSearchParams(location.search), num = (k: string, d: number) => P.has(k) ? +P.get(k)! : d;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); renderer.setSize(innerWidth, innerHeight, false); document.body.appendChild(renderer.domElement); const W = innerWidth, H = innerHeight;
const fbm = (x: number, z: number, o: number, s: number) => { let a = .5, v = 0; for (let i = 0; i < o; i++) { v += a * noise2(x, z, s + i); x = x * 2.03 + 7.1; z = z * 2.03 + 3.7; a *= .5; } return v; };
const height = (x: number, z: number) => { const b = fbm(x / 1500 + 5, z / 1500 + 9, 5, 40), v = 560 + 640 * Math.pow(sat((b - .28) * 1.75), 1.5); return Math.max(v, 640 + (v - 640) * .0) === 640 ? 640 : v + noise2(x / 14, z / 14, 60) * 1.1; };
const S = 1024, WS = 12000, cov = new Uint8Array(S * S * 4);
for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = ((i + .5) / S - .5) * WS, z = ((j + .5) / S - .5) * WS, y = height(x, z), k = (j * S + i) * 4; const f = y > 641 ? sstep(.36, .5, fbm(x / 420, z / 420, 4, 80) + .12) * (1 - sstep(1120, 1230, y)) : 0; cov[k] = f * 255; cov[k + 3] = y > 641 ? (1 - f * .8) * (1 - sstep(1100, 1350, y)) * 255 : 0; }
const covTex = new THREE.DataTexture(cov, S, S); covTex.minFilter = covTex.magFilter = THREE.LinearFilter; covTex.needsUpdate = true;
const sh = new THREE.DataArrayTexture(new Float32Array([-1, -.9, -1, -.9, -1, -.9]), 1, 1, 3); sh.format = THREE.RGFormat; sh.type = THREE.FloatType; sh.needsUpdate = true; shared.tShadow.value = sh;
const el = num('sunel', 42) * Math.PI / 180, az = num('sunaz', 60) * Math.PI / 180; shared.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); shared.uKeyDir.value.copy(shared.uSunDir.value);
const cam = new THREE.PerspectiveCamera(num('fov', 50), W / H, .3, 30000), px = num('x', 0), pz = num('z', 0), yaw = num('yaw', 0) * Math.PI / 180, pitch = num('pitch', 0) * Math.PI / 180;
cam.position.set(px, height(px, pz) + num('h', 2), pz); cam.lookAt(cam.position.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))));
const scene = new THREE.Scene(); { // ground: grid warped around the camera
  const n = 700, g = new THREE.BufferGeometry(), pos = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6), w = (t: number) => { const a = t * 2 - 1; return Math.sign(a) * (Math.abs(a) * 60 + Math.pow(Math.abs(a), 4) * 6500); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = px + w(i / (n - 1)), z = pz + w(j / (n - 1)), k = (j * n + i) * 3; pos[k] = x; pos[k + 1] = height(x, z); pos[k + 2] = z; }
  let q = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], q); q += 6; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...shared, tCov: { value: covTex } }, vertexShader: `precision highp float; in vec3 position,normal; uniform mat4 viewMatrix,projectionMatrix; out vec3 vP,vN; void main(){vP=position;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float; precision highp sampler2DArray;
#include <pat_common>
#include <pat_atmosphere>
uniform sampler2D tCov; in vec3 vP,vN; layout(location=0) out vec4 o; layout(location=1) out float d;
void main(){ vec4 c=texture(tCov,vP.xz/${WS}.+.5); float dist=length(vP-uCamPos),n=fbm(vP.xz*.6,4),m=fbm(vP.xz*6.,3); vec3 a=mix(vec3(.11,.088,.05),vec3(.075,.08,.03),smoothstep(.35,.6,n))*(.6+.8*m); a=mix(a,vec3(.05,.036,.022)*(.5+m),c.r*.85); a=mix(a,vec3(.16,.145,.13)*(.7+.5*n),smoothstep(.72,.62,normalize(vN).y)); float cl=fbm(vP.xz*.03,4);
 float far=smoothstep(500.,1500.,dist)*smoothstep(.2,.6,c.r); a=mix(a,vec3(.034,.052,.015)*(.55+.9*cl),far); if(vP.y<640.2) a=vec3(.02,.05,.06);
 float sh=exp(-2.6*c.r*c.r*(1.-far)); vec3 N=normalize(vN); o=vec4(a/PI*(keyLight(vP)*max(dot(N,uKeyDir),0.)*sh*mix(1.,.6,far)+skyIrradiance(N)*mix(1.,.45,c.r)),1.); d=dist; }` }); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 9; scene.add(mesh); }
const Q: Record<string, Partial<QualitySettings>> = { low: { treeDistance: 900, treeDensity: .4 }, balanced: { treeDistance: 1500, treeDensity: .7 }, high: { treeDistance: 2200, treeDensity: 1 }, ultra: { treeDistance: 2800, treeDensity: 1.5 } };
const quality = { name: 'high', anisotropy: 8, ...Q[P.get('q') ?? 'high'] } as QualitySettings;
const terrain = { height, normal: (_x: number, _z: number, o: THREE.Vector3) => o.set(0, 1, 0), raycast: () => -1 };
const ctx = { renderer, camera: cam, scene, time: 0, dt: 1 / 60, frame: 0, env: {}, quality, terrain, width: W, height: H } as unknown as FrameContext;
shared.uTime.value = num('t', 3); const veg = new VegetationSystem({}); if (P.has("lod")) veg.params.lod = P.get("lod")!.split(",").map(Number) as [number, number, number, number]; if (!P.has("fly")) veg.params.buildBudgetMs = 25; veg.setCover({ data: cov, size: S, worldSize: WS, cx: 0, cz: 0 }); const t0 = performance.now(); veg.init(ctx); console.log('[init]', (performance.now() - t0).toFixed(0) + 'ms'); if (P.get('off') !== '1') scene.add(veg.object);
const rt = new THREE.WebGLRenderTarget(W, H, { count: 2, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); rt.textures[1].format = THREE.RedFormat; rt.textures[1].type = THREE.FloatType;
const acc = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false }));
const inv = new THREE.Matrix4(); const comp = new FullscreenPass(passMaterial(`precision highp float; precision highp sampler2DArray;
#include <pat_common>
#include <pat_atmosphere>
uniform sampler2D tC,tD,tP; uniform float uK; uniform mat4 uInv; in vec2 vUv; out vec4 o; void main(){ vec3 c=texture(tC,vUv).rgb; float d=texture(tD,vUv).r; vec4 q=uInv*vec4(vUv*2.-1.,1.,1.); vec3 v=normalize(q.xyz/q.w-uCamPos); vec3 s=skyRadiance(v)+uKeyIrradiance*30.*smoothstep(.99995,.99998,dot(v,uSunDir)); if(d<=0.) c=s; else { vec3 T=exp(-d*vec3(1.6,2.8,5.)*1e-5); c=c*T+vec3(.55,.8,1.2)*(1.-T); } o=vec4(mix(texture(tP,vUv).rgb,min(c,vec3(60)),uK),1.); }`, { ...shared, tC: { value: rt.textures[0] }, tD: { value: rt.textures[1] }, tP: { value: null }, uK: { value: 1 }, uInv: { value: inv } }));
const out = new FullscreenPass(passMaterial(`precision highp float; uniform sampler2D tC; uniform float uRaw,uEx; in vec2 vUv; out vec4 o; void main(){ vec3 c=texture(tC,vUv).rgb; if(uRaw>.5){ o=vec4(c,1.); return; } c*=uEx; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }`, { tC: { value: null }, uRaw: { value: 0 }, uEx: { value: num('ex', .42) } }));
renderer.setClearColor(0, 0); const aa = P.get('aa') !== '0', fly = num('fly', 0), hal = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }; let still = 0, last = performance.now(), worst = 0; const info = document.getElementById('s')!; const g2 = renderer.getContext() as WebGL2RenderingContext;
const view = P.get('view'); Object.assign(window, { veg, ctx, __stats: () => ({ ...veg.stats, calls, worst, still }) }); let calls = 0;
function frame() {
  requestAnimationFrame(frame); const now = performance.now(), dt = (now - last) / 1000; last = now; ctx.frame++; ctx.dt = dt;
  if (fly) { cam.position.x += Math.sin(yaw) * fly * dt; cam.position.z -= Math.cos(yaw) * fly * dt; cam.position.y = height(cam.position.x, cam.position.z) + num('h', 2); shared.uTime.value += dt; still = 0; }
  if (veg.stats.building || veg.stats.instances === 0) still = 0; shared.uFrame.value = aa ? ctx.frame : 0; shared.uCamPos.value.copy(cam.position);
  if (aa) cam.setViewOffset(W, H, hal(ctx.frame % 64 + 1, 2) - .5, hal(ctx.frame % 64 + 1, 3) - .5, W, H); cam.updateMatrixWorld(); veg.update(ctx); if (ctx.frame > 60) worst = Math.max(worst, veg.stats.cpuMs);
  if (view) { const t = veg.debugTextures; out.material.uniforms.tC.value = view === 'atlas' ? t.atlas : t.impostor[view === 'impA' ? 0 : 1]; out.material.uniforms.uRaw.value = 1; out.render(renderer, null); return; }
  renderer.setRenderTarget(rt); renderer.clear(); renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, cam); calls = renderer.info.render.calls;
  inv.copy(cam.projectionMatrix).invert().premultiply(cam.matrixWorld); const a = ctx.frame & 1; comp.material.uniforms.tP.value = acc[1 - a].texture; comp.material.uniforms.uK.value = aa && still < 48 ? 1 / (still + 1) : aa ? 1 / 48 : 1; still++; comp.render(renderer, acc[a]);
  out.material.uniforms.tC.value = acc[a].texture; out.render(renderer, null); if (ctx.frame % 20 === 0) info.textContent = JSON.stringify(veg.stats); void g2;
}
frame();
