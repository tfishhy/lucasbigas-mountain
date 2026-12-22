import * as THREE from 'three';
import { shared } from '../src/core/shared';
import { FullscreenPass, passMaterial } from '../src/core/shaders';
import type { FrameContext } from '../src/core/types';
import { Atmosphere } from '../src/atmosphere/Atmosphere';
import { VolumetricPass } from '../src/atmosphere/VolumetricPass';
/* URL: t (hours) or elev+az, cov, base, fog, clar, cam=x,y,z, look=x,y,z, fov, ev, wind, steps, fogsteps, res, spin (camera motion deg/s), fly, adv (s of simulated time/frame), view=env|shadow|sky */
const P = new URLSearchParams(location.search), num = (k: string, d: number) => P.has(k) ? +P.get(k)! : d, v3 = (k: string, d: number[]) => new THREE.Vector3(...((P.get(k)?.split(',').map(Number) ?? d) as [number, number, number]));
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement); renderer.debug.checkShaderErrors = true;
renderer.getContext().getExtension('OES_texture_float_linear');
const W = innerWidth, H = innerHeight, n = 512;
/* ---- procedural massif ---- */
const fr = (x: number) => x - Math.floor(x), hs = (x: number, y: number) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const vn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return (hs(i, j) * (1 - f) + hs(i + 1, j) * f) * (1 - g) + (hs(i, j + 1) * (1 - f) + hs(i + 1, j + 1) * f) * g; };
const ridge = (x: number, y: number, o: number) => { let a = .5, s = 0, w = 1; for (let i = 0; i < o; i++) { let r = 1 - Math.abs(vn(x, y) * 2 - 1); r *= r; s += a * r * w; w = Math.min(1, r * 1.6); const t = x * 1.7 + y * 1.1; y = -x * 1.1 + y * 1.7; x = t + 11.3; a *= .5; } return s; };
const spires = [[0, 0, 3405, 420], [350, -620, 2950, 260], [-250, 640, 3000, 280], [700, 350, 2700, 240], [-420, 1250, 2560, 300], [900, -1200, 2580, 240], [-3300, 300, 3050, 280], [-3400, -500, 2850, 230], [-3200, 1100, 2700, 220], [-3500, -1500, 2550, 300]];
function height(x: number, z: number) {
  const d = Math.hypot(x + 1500, z), m = Math.exp(-((d / 7500) ** 2)), far = Math.min(1, Math.max(0, (12000 - x) / 22000)); let h = 520 + 1500 * ridge(x / 5200 + 3, z / 5200 + 7, 8) * (.25 + .9 * far) + 750 * m * (.5 + ridge(x / 2600, z / 2600, 7));
  const v = Math.exp(-(((x - 4500 - 900 * Math.sin(z / 3000)) / 1500) ** 2)); h = h * (1 - v * .75) + 480 * v * .75; const v2 = Math.exp(-(((x + 1700 - 200 * Math.sin(z / 900)) / 520) ** 2)); h -= v2 * 500 * m;
  for (const s of spires) { const q = Math.hypot(x - s[0], (z - s[1])) / s[3], w = Math.exp(-(q ** 1.5) * .55); if (w < .015) continue; const j = (ridge(x / 260 + s[0], z / 260, 6) - .45) * 420 * Math.min(1, q); h = Math.max(h, 1500 + (s[2] - 1500) * w + j * w * 1.2 - 40); } return Math.max(h, 400);
}
const data = new Float32Array(n * n * 3), lv = shared.uLevels.value;
for (let l = 0; l < 3; l++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[l * n * n + j * n + i] = height(lv[l].x + ((i + .5) / n - .5) * lv[l].z, lv[l].y + ((j + .5) / n - .5) * lv[l].z);
const tex = (d: Float32Array, s: number, f: THREE.PixelFormat) => { const t = new THREE.DataArrayTexture(d, s, s, 3); t.format = f; t.type = THREE.FloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
shared.tHeight.value = tex(data, n, THREE.RedFormat);
const sample = (l: number, x: number, z: number) => { const u = ((x - lv[l].x) / lv[l].z + .5) * n - .5, v = ((z - lv[l].y) / lv[l].z + .5) * n - .5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > n - 2 || j > n - 2) return -1; const f = u - i, g = v - j, o = l * n * n + j * n + i; return (data[o] * (1 - f) + data[o + 1] * f) * (1 - g) + (data[o + n] * (1 - f) + data[o + n + 1] * f) * g; };
const hAt = (x: number, z: number) => { for (let l = 2; l >= 0; l--) { const h = sample(l, x, z); if (h >= 0) return h; } return 0; };
/* ---- sun, moon ---- */
const lat = -49.27 * Math.PI / 180, dec = num('dec', -23) * Math.PI / 180; const hour = num('t', 10), HA = (hour - 12) * Math.PI / 12, sd = new THREE.Vector3();
sd.y = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(HA); sd.x = -Math.cos(dec) * Math.sin(HA); sd.z = -(Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(HA));
if (P.has('elev')) { const e = num('elev', 0) * Math.PI / 180, a = num('az', 90) * Math.PI / 180; sd.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); } sd.normalize();
shared.uSunDir.value.copy(sd); const night = sd.y < -.06; const me = num('melev', 32) * Math.PI / 180, ma = num('maz', 40) * Math.PI / 180;
if (night) { shared.uKeyDir.value.set(Math.sin(ma) * Math.cos(me), Math.sin(me), -Math.cos(ma) * Math.cos(me)); shared.uKeyIrradiance.value.set(.02, .021, .023); } else { shared.uKeyDir.value.copy(sd); shared.uKeyIrradiance.value.set(20, 20, 20); }
/* ---- shadow heights, brute force ---- */
{ const s = 512, sh = new Float32Array(s * s * 6), k = shared.uKeyDir.value, hl = Math.hypot(k.x, k.z), dx = k.x / hl, dz = k.z / hl, tn = k.y / hl;
  for (let l = 0; l < 3; l++) { const step = lv[l].z / s; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const x = lv[l].x + ((i + .5) / s - .5) * lv[l].z, z = lv[l].y + ((j + .5) / s - .5) * lv[l].z; let m = -1e4; for (let q = 1, d = step * 1.5; q < 70; q++) { const top = 3420 - d * tn; if (top < m || top < 300) break; const h = hAt(x + dx * d, z + dz * d); if (h > 0) m = Math.max(m, h - d * tn); d += step * Math.max(1, q * .12); } const o = (l * s * s + j * s + i) * 2; sh[o] = (m - 4) / 1000; sh[o + 1] = (m + 10) / 1000; } }
  shared.tShadow.value = tex(sh, s, THREE.RGFormat); }
const w = num('wind', 9); shared.uWind.value.set(w * .93, w * .37);
/* ---- scene ---- */
const atmosphere = new Atmosphere(), volumetric = new VolumetricPass(atmosphere);
const cam = new THREE.PerspectiveCamera(num('fov', 45), W / H, 1, 2e5), scene = new THREE.Scene();
const rt = new THREE.WebGLRenderTarget(W, H, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true }); rt.textures[1].format = THREE.RedFormat; rt.textures[1].type = THREE.FloatType;
const hdr = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const G = 1400, pos = new Float32Array(G * G * 3), idx = new Uint32Array((G - 1) * (G - 1) * 6), warp = (a: number) => { const s = a * 2 - 1; return Math.sign(s) * (Math.abs(s) * 6500 + Math.pow(Math.abs(s), 5) * 25000); };
for (let j = 0, o = 0; j < G; j++) for (let i = 0; i < G; i++) { pos[o++] = warp(i / (G - 1)) * 1.03; pos[o++] = 0; pos[o++] = warp(j / (G - 1)) * 1.03; }
for (let j = 0, o = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) { const a = j * G + i; idx.set([a, a + G, a + 1, a + 1, a + G, a + G + 1], o); o += 6; }
const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setIndex(new THREE.BufferAttribute(idx, 1));
const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...shared, ...atmosphere.uniforms }, vertexShader: `precision highp float; precision highp sampler2DArray; in vec3 position; uniform mat4 viewMatrix,projectionMatrix; out vec3 vP;
#include <pat_common>
#include <pat_terrain>
void main(){ vP=position; vP.y=terrainHeight(vP.xz); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`, fragmentShader: `precision highp float; precision highp sampler2D; precision highp sampler2DArray; in vec3 vP; layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
void main(){ float d=length(vP-uCamPos),e=max(8.,d*.0012); vec2 q=vP.xz; float hx=terrainHeight(q+vec2(e,0))-terrainHeight(q-vec2(e,0)),hz=terrainHeight(q+vec2(0,e))-terrainHeight(q-vec2(0,e));
 vec3 n=normalize(vec3(-hx,2.*e,-hz)); float b=fbm(vec3(vP.xz*.02,vP.y*.05),5)-.5; n=normalize(n+vec3(b,0,-b)*.5);
 float sn=smoothstep(.62,.8,n.y+b*.3)*smoothstep(1350.,1900.,vP.y+b*500.); vec3 a=mix(vec3(.30,.26,.22)*(.7+b),vec3(.10,.11,.055),smoothstep(.7,.9,n.y)*(1.-smoothstep(1000.,1500.,vP.y))); a=mix(a,vec3(.86,.89,.93),sn);
 float ndl=max(dot(n,uKeyDir),0.); vec3 c=a/PI*(keyLight(vP)*ndl*terrainShadow(vP)*cloudShadow(vP)+skyIrradiance(n)*(.55+.45*n.y)); oColor=vec4(c,1.); oDist=d; }` });
const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
const ctx = { renderer, camera: cam, scene, time: 0, dt: 1 / 60, frame: 0, width: W, height: H, terrain: null as unknown as FrameContext['terrain'],
  env: { timeOfDay: hour, sunAzimuthOffset: 0, cloudCoverage: num('cov', .35), cloudAltitude: num('base', 2500), windSpeed: w, fogDensity: num('fog', .15), snowCoverage: .5, clarity: num('clar', .75), fov: cam.fov, exposure: 0 },
  quality: { name: 'high', cloudSteps: num('steps', 80), fogSteps: num('fogsteps', 28), cloudResolution: num('res', .5) } as FrameContext['quality'] } as FrameContext;
const view = P.get('view') ?? '', out = new FullscreenPass(passMaterial(`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t,tV; uniform float uE;
vec3 agx(vec3 v){ v=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*v; v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
 float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(1.28)); v=l*.0+mix(vec3(dot(v,vec3(.2126,.7152,.0722))),v,1.28); v=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*v; return v; }
void main(){ vec3 c=agx(texture(t,vUv).rgb*uE); ${view ? 'c=pow(texture(tV,vUv).rgb*uE*(' + (view === 'shadow' ? '1./uE' : '1.') + '),vec3(.45));' : ''} float h=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); o=vec4(c+(h-.5)/255.,1.); }`, { t: { value: hdr.texture }, tV: { value: view === 'env' ? atmosphere.cloudEnv.texture : view === 'shadow' ? atmosphere.uniforms.tAtCloudShadow.value : atmosphere.uniforms.tAtSky.value }, uE: { value: 1 } }));
const inv = new THREE.Matrix4(), vp = new THREE.Matrix4(), prev = new THREE.Matrix4(), start = v3('cam', [9500, 1500, 5200]), look = v3('look', [-500, 2500, 0]), adv = num('adv', 1 / 60);
function frame() {
  ctx.frame++; ctx.dt = adv; ctx.time += adv; const f = ctx.frame; cam.position.copy(start); if (P.has('fly')) cam.position.x += Math.sin(f * .01) * num('fly', 0); cam.position.y = Math.max(cam.position.y, hAt(cam.position.x, cam.position.z) + 3); cam.lookAt(look); if (P.has('spin')) cam.rotateY(f * num('spin', 0) / 60 * Math.PI / 180); cam.updateMatrixWorld();
  shared.uTime.value = ctx.time; shared.uFrame.value = f; shared.uCamPos.value.copy(cam.position); vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); inv.copy(vp).invert(); if (f === 1) prev.copy(vp);
  atmosphere.update(ctx); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam);
  volumetric.render(ctx, rt.textures[0], rt.textures[1], inv, prev, hdr); prev.copy(vp);
  out.material.uniforms.uE.value = 1.5 / Math.pow(Math.max(atmosphere.sceneLuminance, 2e-5), .93) * 2 ** num('ev', 0); out.render(renderer, null);
  (window as unknown as { F: number }).F = f; if (f < num('frames', 1e9)) requestAnimationFrame(frame);
}
(window as unknown as { A: unknown }).A = atmosphere; frame();
