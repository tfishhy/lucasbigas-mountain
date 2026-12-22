import * as THREE from 'three';
import { shared } from '../core/shared';
import { FullscreenPass, passMaterial, registerChunk } from '../core/shaders';
import type { FrameContext, System } from '../core/types';
import atmosphere from './atmosphere.glsl?raw';
import air from './air.glsl?raw';
import clouds from './clouds.glsl?raw';
import luts from './luts.glsl?raw';
import noise from './noise.glsl?raw';
registerChunk('pat_atmosphere', atmosphere); registerChunk('pat_air', air); registerChunk('pat_clouds', clouds);

export interface AtmosphereOptions {
  /** degrees, used to orient the stars */ latitude: number;
  /** top-of-atmosphere solar irradiance; the sky stays lit by it while the key light is the moon */ sunIrradiance: number;
  /** region where terrain-attached clouds may form: centre x, centre z, size (m) */ orographicArea: [number, number, number];
  /** ground above this altitude can grow banner clouds */ orographicAltitude: number; orographicTop: number;
  /** altitude of the valley floors where mist pools, and how fast it thins above */ mistAltitude: number; mistScaleHeight: number;
}
const DEFAULTS: AtmosphereOptions = { latitude: -49.27, sunIrradiance: 20, orographicArea: [0, 0, 24000], orographicAltitude: 2250, orographicTop: 3850, mistAltitude: 850, mistScaleHeight: 230 };

const N = 12, RG = 6371, RT = 6471, HT = Math.sqrt(RT * RT - RG * RG), PI = Math.PI;
/* effective coefficients for the sRGB primaries, not single wavelengths: keeps sunsets orange-pink and twilight blue */
const BR = [6.9e-3, 13.4e-3, 31.5e-3], BO = [1.25e-3, 2.0e-3, .09e-3];
const TW = 256, TH = 64, MS = 32, SW = 192, SH = 128;
const sat = (x: number) => Math.min(1, Math.max(0, x)), smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixn = (a: number, b: number, t: number) => a + (b - a) * t;
type V3 = [number, number, number];

const CLOUD_SHADOW = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
#define CL_LIGHT 1
in vec2 vUv; out vec4 o;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_air>
#include <pat_clouds>
void main(){ vec2 q=uAtShadow.xy+(vUv-.5)*uAtShadow.z; vec3 L=vec3(uKeyDir.x,max(uKeyDir.y,.05),uKeyDir.z); float len=min(uCl.z/L.y,5200.),dt=len/14.,t=0.,lod=1.5+3.*(1.-smoothstep(.05,.35,L.y)); /* the sun's disc blurs long shadows */
  for(int i=0;i<14;i++) t+=clLayer(vec3(q.x,uCl.y,q.y)+L*(float(i)+.5)*dt,lod,false); o=vec4(exp(-t*dt*uCl.w*.55)); }`;
const ORO = `precision highp float; precision highp sampler2DArray; in vec2 vUv; out vec4 o;
#include <pat_common>
#include <pat_terrain>
uniform vec4 uClOro; uniform vec2 uOroP;
void main(){ vec2 xz=uClOro.xy+(vUv-.5)*uClOro.z, wd=normalize(uWind+1e-4); float W=0.,H=0.,best=0.;
  for(int i=0;i<18;i++){ float s=float(i)*115.; vec2 q=xz-wd*s; float h=terrainHeight(q),a=0.; for(int k=0;k<8;k++){ float g=float(k)*.7854; a+=terrainHeight(q+vec2(cos(g),sin(g))*(k%2==0?650.:1250.)); } a/=8.;
    float w=smoothstep(150.,620.,h-a)*smoothstep(uOroP.x,uOroP.x+500.,h)*exp(-s/900.)*smoothstep(-120.,420.,s); W+=w*w; H+=w*w*(h-s*.05); best=max(best,w); }
  o=vec4(W>0.?H/W*.001:0.,best,0,1); }`;

export class Atmosphere implements System {
  readonly options: AtmosphereOptions;
  /** spread into every material that includes <pat_atmosphere> */
  readonly uniforms = {
    tAtSky: { value: null as THREE.Texture | null }, tAtCloudShadow: { value: null as THREE.Texture | null }, tAtCloudEnv: { value: null as THREE.Texture | null },
    uAtKey: { value: Array.from({ length: N }, () => new THREE.Vector3()) }, uAtMs: { value: Array.from({ length: N }, () => new THREE.Vector3()) },
    uAtSH: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) },
    uAtShadow: { value: new THREE.Vector4(0, 0, 40000, 2500) }, uAtShadow2: { value: new THREE.Vector4(3500, 1, 1, 0) },
    uAtCamKm: { value: 1 }, uAtMoon: { value: 0 }, uAtGlow: { value: new THREE.Vector3(1.5e-5, 2.1e-5, 2.6e-5) },
  };
  /** extra uniforms of the <pat_air> and <pat_clouds> chunks (volumetric pass only) */
  readonly cloudUniforms = {
    uAtMie: { value: new THREE.Vector2() }, tClShape: { value: null as THREE.Texture | null }, tClDetail: { value: null as THREE.Texture | null },
    tClWeather: { value: null as THREE.Texture | null }, tClCirrus: { value: null as THREE.Texture | null }, tClOro: { value: null as THREE.Texture | null },
    uCl: { value: new THREE.Vector4(.4, 2500, 1200, .045) }, uClB: { value: new THREE.Vector4(0, .5, 8800, 1) }, uClOff: { value: new THREE.Vector4() },
    uClOro: { value: new THREE.Vector4() }, uClOroY: { value: new THREE.Vector2() }, uClAmbTop: { value: new THREE.Vector3() }, uClAmbBot: { value: new THREE.Vector3() },
  };
  readonly skyUniforms = { uStar: { value: new THREE.Matrix3() }, uSunDisc: { value: new THREE.Vector3() }, uStars: { value: 1 }, uGround: { value: new THREE.Vector3() } };
  /** luminance (key on a facing surface + sky) at 1800 m, handy for auto exposure */
  sceneLuminance = 1;
  readonly cloudEnv: THREE.WebGLRenderTarget;
  private trans; private ms; private sky; private shadowRT; private oroRT; private noiseRTs: THREE.WebGLRenderTarget[] = [];
  private pTrans; private pMs; private pSky; private pShadow; private pOro;
  private mie = new THREE.Vector2(); private tT = new Float32Array(TW * TH * 4); private tM = new Float32Array(MS * MS * 4);
  private ready = false; private hazeT: Float32Array[] = []; private hazeM: Float32Array[] = []; private kClarity = -1; private kLight = new Float64Array(10); private kSky = new Float64Array(8); private kOro = [-1, 0, 0]; private oroTex: unknown = null; private lastOro = -1e9;
  private dirs: { d: V3; w: number }[] = []; private acc = new Float64Array(27); private r3: V3 = [0, 0, 0]; private s3: V3 = [0, 0, 0]; private m3: V3 = [0, 0, 0];
  private L: V3 = [0, 1, 0]; private K: V3 = [0, 1, 0]; private E: V3 = [0, 0, 0]; private KE: V3 = [0, 0, 0];

  constructor(options: Partial<AtmosphereOptions> = {}) {
    this.options = { ...DEFAULTS, ...options };
    const rt = (w: number, h: number, type: THREE.TextureDataType = THREE.HalfFloatType, format: THREE.PixelFormat = THREE.RGBAFormat, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping) =>
      new THREE.WebGLRenderTarget(w, h, { type, format, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap, depthBuffer: false, generateMipmaps: false });
    this.trans = rt(TW, TH); this.ms = rt(MS, MS); this.sky = rt(SW, SH * 2); this.shadowRT = rt(512, 512, THREE.UnsignedByteType, THREE.RedFormat); this.oroRT = rt(256, 256); this.cloudEnv = rt(256, 256);
    const uMie = { value: this.mie }, u = this.uniforms;
    this.pTrans = new FullscreenPass(passMaterial(luts, { uMie }, { PASS_TRANS: 1 }));
    this.pMs = new FullscreenPass(passMaterial(luts, { uMie, tTrans: { value: this.trans.texture } }, { PASS_MS: 1 }));
    const se = this.options.sunIrradiance;
    this.pSky = new FullscreenPass(passMaterial(luts, { uMie, tTrans: { value: this.trans.texture }, tMs: { value: this.ms.texture }, uSunDir: shared.uSunDir, uKeyDir: shared.uKeyDir, uKeyIrradiance: shared.uKeyIrradiance, uSunE: { value: new THREE.Vector3(se, se, se) }, uAtCamKm: u.uAtCamKm, uAtMoon: u.uAtMoon }, { PASS_SKY: 1, SKY_W: `${SW}.`, SKY_H: `${SH}.` }));
    this.pShadow = new FullscreenPass(passMaterial(CLOUD_SHADOW, { ...shared, ...u, ...this.cloudUniforms }));
    const o = this.options.orographicArea; this.cloudUniforms.uClOro.value.set(o[0], o[1], o[2], 0); this.cloudUniforms.uClOroY.value.set(this.options.orographicAltitude - 150, this.options.orographicTop);
    this.pOro = new FullscreenPass(passMaterial(ORO, { ...shared, uClOro: this.cloudUniforms.uClOro, uOroP: { value: new THREE.Vector2(this.options.orographicAltitude, 0) } }));
    u.tAtSky.value = this.sky.texture; u.tAtCloudShadow.value = this.shadowRT.texture; u.tAtCloudEnv.value = this.cloudEnv.texture; this.cloudUniforms.tClOro.value = this.oroRT.texture;
    const n = 96; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, a = i * 2.399963, s = Math.sqrt(1 - y * y); this.dirs.push({ d: [Math.cos(a) * s, y, Math.sin(a) * s], w: 4 * PI / n }); }
  }

  init(ctx: FrameContext) { this.build(ctx.renderer); this.update(ctx); }

  private build(r: THREE.WebGLRenderer) {
    if (this.ready) return; this.ready = true; const ac = r.autoClear; r.autoClear = false;
    const vol = (n: number, pass: string) => {
      const t = new THREE.WebGL3DRenderTarget(n, n, n, { format: THREE.RGFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: true });
      t.texture.wrapR = THREE.RepeatWrapping; const z = { value: 0 }, p = new FullscreenPass(passMaterial(noise, { uZ: z }, { [pass]: 1 }));
      for (let i = 0; i < n; i++) { z.value = (i + .5) / n; t.texture.generateMipmaps = i === n - 1; p.render(r, t, i); }
      p.material.dispose(); this.noiseRTs.push(t); return t.texture;
    };
    const map = (n: number, pass: string) => {
      const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RGFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
      const p = new FullscreenPass(passMaterial(noise, { uZ: { value: 0 } }, { [pass]: 1 })); p.render(r, t); p.material.dispose(); this.noiseRTs.push(t); return t.texture;
    };
    const c = this.cloudUniforms; c.tClShape.value = vol(128, 'PASS_SHAPE'); c.tClDetail.value = vol(64, 'PASS_DETAIL'); c.tClWeather.value = map(512, 'PASS_WEATHER'); c.tClCirrus.value = map(1024, 'PASS_CIRRUS');
    r.autoClear = ac;
  }

  update(ctx: FrameContext) {
    const r = ctx.renderer, env = ctx.env, u = this.uniforms, c = this.cloudUniforms; this.build(r);
    const ac = r.autoClear, target = r.getRenderTarget(); r.autoClear = false;
    /* cloud parameters */
    const cov = sat(env.cloudCoverage), ov = smooth(.66, .97, cov), dt = Math.min(ctx.dt, .1), w = shared.uWind.value;
    c.uCl.value.set(cov, env.cloudAltitude, mixn(mixn(650, 1450, smooth(.05, .5, cov)), 1000, ov), mixn(.034, .042, cov));
    c.uClB.value.set(ov, mixn(.85, .35, smooth(.1, .7, cov)), 8800, smooth(0, .5, cov) * .55 + .4);
    const o = c.uClOff.value; o.x += w.x * dt; o.y += w.y * dt; o.z += w.x * dt * 2.4; o.w += w.y * dt * 2.4; c.uClOro.value.w = ctx.time * .001;
    /* scattering tables follow the haze amount */
    const lightChanged = this.syncLight(cov);
    if (Math.abs(env.clarity - this.kClarity) > .002) {
      /* the CPU copies are read back once, for nine haze levels: reading while running stalls a frame by ~50 ms */
      if (!this.hazeT.length) for (let i = 0; i < 9; i++) { this.haze(i / 8); this.pTrans.render(r, this.trans); this.pMs.render(r, this.ms); const t = new Float32Array(this.tT.length), m = new Float32Array(this.tM.length); this.read(r, this.trans, t, TW, TH); this.read(r, this.ms, m, MS, MS); this.hazeT.push(t); this.hazeM.push(m); }
      this.kClarity = env.clarity; this.haze(env.clarity); this.pTrans.render(r, this.trans); this.pMs.render(r, this.ms);
      const x = sat(env.clarity) * 8, n = Math.min(x | 0, 7), f = x - n; for (const [out, all] of [[this.tT, this.hazeT], [this.tM, this.hazeM]] as const) { const a = all[n], b = all[n + 1]; for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * f; }
      this.kSky[0] = -1; this.tables(env.cloudAltitude, cov);
    } else if (lightChanged) this.tables(env.cloudAltitude, cov);
    /* sky-view table: camera altitude or light moved */
    const h = Math.min(Math.max(ctx.camera.position.y * .001, .2), 12), k = this.kSky, s = shared.uSunDir.value, q = shared.uKeyDir.value; u.uAtCamKm.value = h;
    if (k[0] < 0 || Math.abs(k[0] - h) > .004 || lightChanged) { k[0] = h; this.pSky.render(r, this.sky); }
    this.stars(s);
    this.sampleT(RG + h, Math.max(s.y, -.03), this.r3); this.skyUniforms.uSunDisc.value.set(...this.r3);
    /* banner-cloud map: when terrain data arrives or the wind turns */
    const ang = Math.atan2(w.y, w.x), lvl = shared.uMaxLevel.value;
    if (shared.tHeight.value && (this.oroTex !== shared.tHeight.value || this.kOro[0] !== lvl || Math.abs(this.kOro[1] - ang) > .05 || ctx.frame - this.lastOro > 240)) { this.oroTex = shared.tHeight.value; this.kOro[0] = lvl; this.kOro[1] = ang; this.lastOro = ctx.frame; this.pOro.render(r, this.oroRT); }
    /* cloud shadow map, centred where the light path of ground near the camera crosses the cloud base */
    if (ctx.frame % 3 === 0 || lightChanged) {
      const sz = 40000, tx = sz / 512, sl = Math.max(q.y, .05), f = (env.cloudAltitude - 1500) / sl, p = ctx.camera.position;
      u.uAtShadow.value.set(Math.round((p.x * .6 + q.x * f) / tx) * tx, Math.round((p.z * .6 + q.z * f) / tx) * tx, sz, env.cloudAltitude);
      u.uAtShadow2.value.set(env.cloudAltitude + c.uCl.value.z * .7, 1 - .88 * smooth(.12, .95, cov), cov > .02 ? 1 : 0, 0); this.pShadow.render(r, this.shadowRT);
    }
    r.autoClear = ac; r.setRenderTarget(target);
  }

  private syncLight(cov: number) {
    const s = shared.uSunDir.value, k = shared.uKeyDir.value, e = shared.uKeyIrradiance.value, p = this.kLight, v = [s.x, s.y, s.z, k.x, k.y, k.z, e.x, e.y, cov, shared.uSnow.value]; let ch = false;
    for (let i = 0; i < 10; i++) if (Math.abs(p[i] - v[i]) > (i < 6 ? 2e-5 : i < 8 ? Math.abs(v[i]) * .004 : .003)) ch = true;
    if (!ch) return false; for (let i = 0; i < 10; i++) p[i] = v[i];
    this.L = [s.x, s.y, s.z]; this.K = [k.x, k.y, k.z]; this.KE = [e.x, e.y, e.z]; const se = this.options.sunIrradiance; this.E = [se, se, se]; this.uniforms.uAtMoon.value = s.dot(k) < .99995 ? 1 : 0; return true;
  }
  private read(r: THREE.WebGLRenderer, t: THREE.WebGLRenderTarget, out: Float32Array, w: number, h: number) { const b = new Uint16Array(w * h * 4); r.readRenderTargetPixels(t, 0, 0, w, h, b); for (let i = 0; i < b.length; i++) out[i] = THREE.DataUtils.fromHalfFloat(b[i]); }
  private haze(clarity: number) { const k = .22 * Math.pow(26, 1 - sat(clarity)); this.mie.set(3.996e-3 * k, 4.44e-3 * k); this.cloudUniforms.uAtMie.value.set(this.mie.x * 1e-3, this.mie.y * 1e-3); }
  private tap(t: Float32Array, w: number, h: number, x: number, y: number, out: V3) {
    x = sat(x) * (w - 1); y = sat(y) * (h - 1); const i = Math.min(x | 0, w - 2), j = Math.min(y | 0, h - 2), f = x - i, g = y - j, a = (j * w + i) * 4, b = a + w * 4;
    for (let k = 0; k < 3; k++) out[k] = (t[a + k] * (1 - f) + t[a + 4 + k] * f) * (1 - g) + (t[b + k] * (1 - f) + t[b + 4 + k] * f) * g;
  }
  /** transmittance from radius r (km) towards zenith cosine mu, including the horizon cut */
  private sampleT(r: number, mu: number, out: V3) {
    r = Math.min(Math.max(r, RG + .001), RT - .001); const rho = Math.sqrt(r * r - RG * RG), mh = -rho / r, vis = smooth(-.006, .006, mu - mh); mu = Math.max(mu, mh + .0005);
    const d = Math.max(-r * mu + Math.sqrt(Math.max(r * r * (mu * mu - 1) + RT * RT, 0)), 0), dm = RT - r, dM = rho + HT; this.tap(this.tT, TW, TH, (d - dm) / (dM - dm), rho / HT, out); out[0] *= vis; out[1] *= vis; out[2] *= vis;
  }
  private sampleMs(r: number, mu: number, out: V3) { this.tap(this.tM, MS, MS, (mu + .4) / 1.4, Math.sqrt(sat((r - RG) / (RT - RG))), out); }
  /** clear-sky radiance at altitude h km (single march, softened Mie lobe) */
  private skyRad(d: V3, h: number, L: V3, E: V3, out: V3) {
    const r0 = RG + h, b = r0 * d[1], tm = -b + Math.sqrt(b * b - r0 * r0 + RT * RT), c = d[0] * L[0] + d[1] * L[1] + d[2] * L[2], pR = 3 / (16 * PI) * (1 + c * c), g = .55, pM = (1 - g * g) / (4 * PI * Math.pow(1 + g * g - 2 * g * c, 1.5));
    let T0 = 1, T1 = 1, T2 = 1, pt = 0; const n = 18, s = this.s3, m = this.m3;
    for (let i = 0; i < n; i++) {
      const x = ((i + 1) / n) ** 2 * tm, dt = x - pt, t = pt + dt * .5; pt = x; const px = d[0] * t, py = r0 + d[1] * t, pz = d[2] * t, r = Math.hypot(px, py, pz), y = r - RG, mu = (px * L[0] + py * L[1] + pz * L[2]) / r;
      this.sampleT(r, mu, s); this.sampleMs(r, mu, m); const eR = Math.exp(-y / 8), eM = Math.exp(-y / 1.2), oz = Math.max(0, 1 - Math.abs(y - 25) / 15), sm = this.mie.x * eM;
      for (let k = 0; k < 3; k++) { const sr = BR[k] * eR, ex = sr + this.mie.y * eM + BO[k] * oz, a = Math.exp(-ex * dt), T = k === 0 ? T0 : k === 1 ? T1 : T2; out[k] += E[k] * T * ((sr * pR + sm * pM) * s[k] + (sr + sm) * m[k]) * (1 - a) / ex; if (k === 0) T0 *= a; else if (k === 1) T1 *= a; else T2 *= a; }
    }
  }
  /** altitude tables, sky irradiance SH, cloud ambient: only when a light or the haze changed */
  private tables(base: number, cov: number) {
    const u = this.uniforms, c = this.cloudUniforms, moon = u.uAtMoon.value > .5, t = this.r3, ovE = smooth(.4, 1, cov) * .92;
    for (let i = 0; i < N; i++) {
      const y = (i / (N - 1)) ** 2 * 14, r = RG + y; this.sampleT(r, this.K[1], t); u.uAtKey.value[i].set(t[0] * this.KE[0], t[1] * this.KE[1], t[2] * this.KE[2]);
      this.sampleMs(r, this.L[1], t); const v = u.uAtMs.value[i].set(t[0] * this.E[0], t[1] * this.E[1], t[2] * this.E[2]); if (moon) { this.sampleMs(r, this.K[1], t); v.x += t[0] * this.KE[0]; v.y += t[1] * this.KE[1]; v.z += t[2] * this.KE[2]; }
      const g = u.uAtGlow.value; v.addScaledVector(g, .7); if (y * 1000 < base + 500) v.multiplyScalar(1 - .55 * ovE);
    }
    const h = 1.8, sky: V3 = [0, 0, 0], q: V3 = [0, 0, 0], rad: number[][] = [], glow = u.uAtGlow.value.toArray();
    for (const { d, w } of this.dirs) { if (d[1] <= 0) { rad.push([0, 0, 0]); continue; } q[0] = q[1] = q[2] = 0; this.skyRad(d, h, this.L, this.E, q); if (moon) this.skyRad(d, h, this.K, this.KE, q); for (let k = 0; k < 3; k++) { q[k] += glow[k]; sky[k] += q[k] * d[1] * w; } rad.push([...q]); }
    this.sampleT(RG + h, this.K[1], t); const mu = Math.max(this.K[1], 0), key: V3 = [t[0] * this.KE[0], t[1] * this.KE[1], t[2] * this.KE[2]], alb = mixn(.17, .42, shared.uSnow.value), acc = this.acc.fill(0);
    const E0 = [0, 0, 0].map((_, k) => .26 * (key[k] * mu + sky[k])), gr = [0, 0, 0].map((_, k) => alb / PI * mixn(key[k] * mu + sky[k], E0[k], ovE));
    this.dirs.forEach(({ d, w }, i) => { const Y = [.282095, .488603 * d[1], .488603 * d[2], .488603 * d[0], 1.092548 * d[0] * d[1], 1.092548 * d[1] * d[2], .315392 * (3 * d[2] * d[2] - 1), 1.092548 * d[0] * d[2], .546274 * (d[0] * d[0] - d[1] * d[1])];
      for (let k = 0; k < 3; k++) { const L = d[1] > 0 ? mixn(rad[i][k], E0[k] / PI * 3 / 7 * (1 + 2 * d[1]), ovE) : gr[k]; for (let j = 0; j < 9; j++) acc[j * 3 + k] += L * Y[j] * w; } });
    const A = [PI * .282095, 2 * PI / 3 * .488603, 2 * PI / 3 * .488603, 2 * PI / 3 * .488603, PI / 4 * 1.092548, PI / 4 * 1.092548, PI / 4 * .315392, PI / 4 * 1.092548, PI / 4 * .546274];
    for (let j = 0; j < 9; j++) u.uAtSH.value[j].set(acc[j * 3] * A[j], acc[j * 3 + 1] * A[j], acc[j * 3 + 2] * A[j]);
    c.uClAmbTop.value.set(sky[0], sky[1], sky[2]).multiplyScalar(1 / PI); c.uClAmbBot.value.set(gr[0], gr[1], gr[2]).addScaledVector(c.uClAmbTop.value, .25);
    this.skyUniforms.uGround.value.set(gr[0] * .95, gr[1] * .9, gr[2] * .78);
    const lum = (a: ArrayLike<number>) => a[0] * .2126 + a[1] * .7152 + a[2] * .0722; this.sceneLuminance = (lum(key) * (1 - .85 * ovE) + mixn(lum(sky), lum(E0), ovE)) / PI;
  }
  private X = new THREE.Vector3(); private Y = new THREE.Vector3(); private P = new THREE.Vector3();
  private stars(s: THREE.Vector3) { const la = this.options.latitude * PI / 180; this.P.set(0, Math.sin(Math.abs(la)), Math.cos(la) * (la < 0 ? 1 : -1)); this.X.copy(s).addScaledVector(this.P, -s.dot(this.P)).normalize(); this.Y.crossVectors(this.P, this.X); this.skyUniforms.uStar.value.set(this.X.x, this.X.y, this.X.z, this.P.x, this.P.y, this.P.z, this.Y.x, this.Y.y, this.Y.z); }

  dispose() { [this.trans, this.ms, this.sky, this.shadowRT, this.oroRT, this.cloudEnv, ...this.noiseRTs].forEach(t => t.dispose()); [this.pTrans, this.pMs, this.pSky, this.pShadow, this.pOro].forEach(p => p.material.dispose()); }
}
