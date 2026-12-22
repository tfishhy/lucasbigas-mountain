import * as THREE from 'three';
import type { EnvironmentState, FrameContext, Poi, QualityName } from './types';
import type { CameraMode, EngineApi, Telemetry } from '../ui/engineApi';
import type { Mountain } from '../../config/fitzroy';
import { shared } from './shared';
import { FullscreenPass, registerChunk } from './shaders';
import lighting from '../lighting/lighting.glsl?raw';
import { direction, solarPosition } from './sun';
import { QUALITY } from './quality';
import { PerformanceManager } from './Performance';
import { TerrainData } from '../terrain/TerrainData';
import { TerrainRenderer } from '../terrain/TerrainRenderer';
import { detectDevice, type Device } from './device';
import { TerrainShading } from '../terrain/TerrainShading';
import { TerrainMaterials } from '../materials/materials';
import { Atmosphere } from '../atmosphere/Atmosphere';
import { VolumetricPass } from '../atmosphere/VolumetricPass';
import { ShadowSystem } from '../lighting/ShadowSystem';
import { PostPipeline } from '../lighting/PostPipeline';
import { VegetationSystem } from '../vegetation/VegetationSystem';
import { WaterSystem } from '../water/WaterSystem';
import { BoulderSystem } from '../vegetation/Boulders';
import { CameraDirector, utmConvergence } from '../camera/CameraDirector';
registerChunk('pat_lighting', lighting);

const BASE: EnvironmentState = { timeOfDay: 4.4, sunAzimuthOffset: 0, cloudCoverage: .25, cloudAltitude: 3000, windSpeed: 6, fogDensity: .4, snowCoverage: .5, clarity: .8, fov: 46, exposure: 0 };
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Owns the renderer and frame graph, connects the independent systems and exposes them to the interface. */
export class Engine implements EngineApi {
  readonly env: EnvironmentState; defaults: EnvironmentState; readonly presets; readonly pois: Poi[]; readonly mountain; readonly credits; readonly dataNote;
  quality: QualityName = 'high'; readonly device: Device; private ceiling = 2; autoQuality = true; provenanceView = false; loading = { progress: 0, label: 'Preparing', ready: false };
  readonly renderer: THREE.WebGLRenderer; readonly cam = new THREE.PerspectiveCamera(46, 1, 1, 120000); readonly scene = new THREE.Scene();
  readonly terrain: TerrainData; readonly tiles: TerrainRenderer; readonly ground: TerrainShading; readonly atmosphere: Atmosphere; readonly volumetrics: VolumetricPass; readonly shadows: ShadowSystem; readonly post = new PostPipeline(); readonly perf: PerformanceManager;
  readonly materials: TerrainMaterials; readonly vegetation: VegetationSystem; readonly water: WaterSystem; readonly rocks: BoulderSystem; director!: CameraDirector; readonly camera: EngineApi['camera'];
  private ctx: FrameContext; private opaque: THREE.WebGLRenderTarget; private lit: THREE.WebGLRenderTarget; private subs = new Set<() => void>(); private preset: string | null; private anim: { from: EnvironmentState; to: EnvironmentState; t: number; dur: number } | null = null;
  private vp = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private prev = new THREE.Matrix4(); private jit = new THREE.Vector2(); private last = 0; private sunA = { azimuth: 0, elevation: 0 }; private iw = 0; private ih = 0; private hasPrev = false;
  private occ = new Map<string, boolean>(); private occI = 0; private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private tel!: Telemetry; private gridConv: number; private running = false; private clearA = new THREE.Color(0, 0, 0);
  /** test hook: fixed time step and frozen clock */ freeze = false; override: { p: [number, number, number]; t: [number, number, number]; fov: number } | null = null;
  constructor(readonly canvas: HTMLCanvasElement, readonly cfg: Mountain) {
    const start = cfg.presets.find((p) => p.id === cfg.start)!; this.env = { ...BASE, ...start.env, timeOfDay: start.time }; this.defaults = { ...this.env }; this.preset = start.id;
    this.presets = cfg.presets.map(({ id, name, time }) => ({ id, name, time })); this.pois = cfg.pois; this.mountain = cfg; this.credits = cfg.credits; this.dataNote = cfg.dataNote; this.gridConv = utmConvergence(cfg.lat, cfg.lon);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.info.autoReset = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.extensions.has('EXT_color_buffer_float'); r.extensions.has('OES_texture_float_linear');
    this.device = detectDevice(r); this.quality = this.device.start;
    this.perf = new PerformanceManager(r.getContext() as WebGL2RenderingContext);
    this.terrain = new TerrainData(r, cfg, this.device.lite); this.shadows = new ShadowSystem(QUALITY[this.quality].shadowSize); this.atmosphere = new Atmosphere({ latitude: cfg.lat, ...cfg.atmosphere }); this.volumetrics = new VolumetricPass(this.atmosphere); this.materials = new TerrainMaterials(cfg.materials);
    this.tiles = new TerrainRenderer(this.terrain, this.materials.uniforms); this.ground = new TerrainShading({ ...this.atmosphere.uniforms, ...this.materials.uniforms }); this.vegetation = new VegetationSystem(this.atmosphere.uniforms); this.water = new WaterSystem(this.atmosphere.uniforms);
    this.rocks = new BoulderSystem({ ...this.atmosphere.uniforms, ...this.materials.uniforms }); this.scene.add(this.rocks.object, this.tiles.mesh, this.vegetation.object, this.water.object); this.scene.matrixWorldAutoUpdate = true;
    const o = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.opaque = new THREE.WebGLRenderTarget(4, 4, { ...o, count: 2, type: THREE.HalfFloatType, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
    this.opaque.textures[1].format = THREE.RedFormat; this.opaque.textures[1].type = THREE.FloatType; this.opaque.textures[1].internalFormat = 'R32F';
    this.lit = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.ctx = { renderer: r, camera: this.cam, scene: this.scene, time: 0, dt: .016, frame: 0, env: this.env, quality: { ...QUALITY[this.quality] }, terrain: this.terrain, width: 4, height: 4 };
    const self = this; this.camera = { get mode() { return (self.director?.mode ?? 'orbit') as CameraMode; }, setMode: (m) => this.director?.setMode(m), focusPoi: (id) => this.director?.focusPoi(id), setShot: (id) => { this.director?.setMode('cinematic', { shot: id }); }, get shots() { return self.director?.shots ?? []; }, get speed() { return self.director?.speed ?? 140; }, setSpeed: (v) => { if (this.director) this.director.speed = v; } };
  }
  async start() {
    if (this.device.problem) throw new Error(this.device.problem);
    const mats = this.materials.load(this.renderer);
    await this.terrain.load((f, label) => { this.loading.progress = f * .4; this.loading.label = label; }, () => { this.tiles.buildBounds(); this.shadows.invalidate(); });
    this.loading.label = 'Surface materials'; await mats; this.tiles.attachMaps(); this.ground.attachMaps(this.terrain); this.water.setMaps(this.terrain.sat!, this.terrain.cover!, this.terrain.shore!); this.water.setLakes(this.terrain.meta.lakes);
    this.snapPois(); this.rocks.setGround({ data: this.terrain.coverData[1], size: 2048, worldSize: 20480, cx: 0, cz: 0 }, this.terrain.meta.lakes);
    this.vegetation.setCover({ data: this.terrain.coverData[1], size: 2048, worldSize: 20480, cx: 0, cz: 0 }); this.vegetation.init(this.ctx); 
    this.director = new CameraDirector(this.cam, this.canvas, this.terrain, this.pois, { gridConvergence: this.gridConv, shots: this.cfg.shots }); this.director.onCut = (a) => { this.post.fade = a; }; this.director.onChange(() => this.emit());
    this.loading.label = 'Compiling shaders'; this.loading.progress = .42; await new Promise((k) => setTimeout(k, 30));
    await Promise.all([this.renderer.compileAsync(this.scene, this.cam), FullscreenPass.compileAll(this.renderer, (n, all) => { this.loading.progress = .42 + .55 * n / all; })]);
    this.running = true; this.last = performance.now(); this.frame(this.last); this.frame(this.last + 16); (this.renderer.getContext() as WebGL2RenderingContext).finish();
    /* a full graphics card makes programs fail without a message and the picture stays black */
    if (this.renderer.info.programs?.some((p) => (p as { diagnostics?: { runnable: boolean } }).diagnostics?.runnable === false)) { this.running = false; throw new Error('The graphics card could not prepare the view. Close other programs that use it, then reload.'); }
    this.loading.progress = 1; this.loading.ready = true; this.emit(); this.renderer.setAnimationLoop((t) => this.frame(t));
  }
  /** surveyed positions carry some metres of error against the terrain: put peaks on their local summit and viewpoints on the ground */
  private snapPois() {
    const T = this.terrain; for (const p of this.pois) {
      if (p.kind === 'peak') { let b = -1, X = p.x, Z = p.z; for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) { const d = Math.hypot(i, j) * 12; if (d > 360) continue; const h = T.height(p.x + i * 12, p.z + j * 12) - d * .12; if (h > b) { b = h; X = p.x + i * 12; Z = p.z + j * 12; } } p.x = X; p.z = Z; }
      else if (p.kind === 'viewpoint') p.y = Math.round(T.height(p.x, p.z));
    }
  }
  private light(ctx: FrameContext) {
    const e = this.env, s = solarPosition(this.cfg.lat, this.cfg.dayOfYear, e.timeOfDay); this.sunA.azimuth = (s.azimuth + e.sunAzimuthOffset + 720) % 360; this.sunA.elevation = s.elevation;
    direction(this.sunA.azimuth - this.gridConv, s.elevation, shared.uSunDir.value);
    if (s.elevation > -7) { shared.uKeyDir.value.copy(shared.uSunDir.value); shared.uKeyIrradiance.value.setScalar(20 * sstep(-5.5, -2.5, s.elevation)); }
    else { const h = ((e.timeOfDay + 12) % 24), m = solarPosition(this.cfg.lat, this.cfg.dayOfYear + 10, h); direction(m.azimuth - 28, Math.max(m.elevation * .7, 14), shared.uKeyDir.value); const k = .02 * sstep(-8.5, -15, s.elevation); shared.uKeyIrradiance.value.set(k * .82, k * .93, k * 1.12); }
    shared.uWind.value.set(e.windSpeed * .94, e.windSpeed * .34); shared.uSnow.value = e.snowCoverage; shared.uTime.value = ctx.time; shared.uFrame.value = ctx.frame;
  }
  private size() {
    const c = this.canvas, d = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(16, Math.round(c.clientWidth * d)), h = Math.max(16, Math.round(c.clientHeight * d));
    if (c.width !== w || c.height !== h) { this.renderer.setSize(w, h, false); this.post.resize(w, h); this.cam.aspect = w / h; }
    const s = this.ctx.quality.renderScale * this.perf.scale, iw = Math.round(w * s / 2) * 2, ih = Math.round(h * s / 2) * 2;
    if (iw !== this.iw || ih !== this.ih) { this.iw = iw; this.ih = ih; this.opaque.setSize(iw, ih); this.lit.setSize(iw, ih); this.ground.setSize(iw, ih); this.ctx.width = iw; this.ctx.height = ih; }
  }
  frame(now: number) {
    if (!this.running) return; const raw = now - this.last; this.last = now; const ctx = this.ctx, r = this.renderer, cam = this.cam; this.perf.frame(raw); this.autoStep();
    ctx.dt = Math.min(Math.max(raw / 1000, 1e-3), .1); if (!this.freeze) ctx.time += ctx.dt; ctx.frame++; r.info.reset();
    if (this.anim) { const a = this.anim; a.t = Math.min(1, a.t + ctx.dt / a.dur); const k = sstep(0, 1, a.t); for (const q of Object.keys(a.to) as (keyof EnvironmentState)[]) this.env[q] = a.from[q] + (a.to[q] - a.from[q]) * k; this.env.timeOfDay = (this.env.timeOfDay + 24) % 24; if (a.t >= 1) this.anim = null; }
    this.size(); this.director.update(ctx.dt, this.env.fov); if (this.override) { const o = this.override; cam.position.fromArray(o.p); if (o.p[1] < 0) cam.position.y = this.terrain.height(o.p[0], o.p[2]) - o.p[1]; cam.fov = o.fov; cam.up.set(0, 1, 0); cam.lookAt(...o.t); }
    const agl = cam.position.y - this.terrain.height(cam.position.x, cam.position.z); cam.near = Math.min(Math.max(agl * .22, .5), 40); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    shared.uCamPos.value.copy(cam.position); this.light(ctx); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.inv.copy(this.vp).invert(); if (!this.hasPrev) { this.prev.copy(this.vp); this.hasPrev = true; }
    this.perf.begin(); this.shadows.update(ctx); this.atmosphere.update(ctx); this.tiles.update(ctx); this.vegetation.update(ctx); this.rocks.update(ctx); this.water.update(ctx);
    const i = ctx.frame % 16 + 1; this.jit.set(halton(i, 2) - .5, halton(i, 3) - .5); cam.projectionMatrix.elements[8] -= 2 * this.jit.x / this.iw; cam.projectionMatrix.elements[9] -= 2 * this.jit.y / this.ih; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.setRenderTarget(this.opaque); r.setClearColor(this.clearA, 0); r.clear(true, true, false); r.render(this.scene, cam); cam.updateProjectionMatrix();
    this.ground.render(r, this.opaque.textures[0], this.opaque.textures[1], this.inv, this.jit);
    this.volumetrics.render(ctx, this.ground.target.texture, this.opaque.textures[1], this.inv, this.prev, this.lit);
    const el = this.sunA.elevation; this.post.twilight = (1 - sstep(-6.5, -3, el)) * sstep(-15, -10, el); this.post.cool = sstep(-16, -7, el) * (1 - sstep(4, 16, el));
    this.post.render(ctx, this.lit.texture, this.opaque.textures[1], this.iw, this.ih, this.jit, this.inv, this.prev, this.env.exposure); this.perf.end(); this.prev.copy(this.vp);
    this.occlusion();
  }
  private occlusion() { const p = this.pois[this.occI++ % this.pois.length], c = this.cam.position, d = this.v2.set(p.x, p.y + 30, p.z).sub(c), L = d.length(); d.multiplyScalar(1 / L); const h = this.terrain.raycast(c, d, L); this.occ.set(p.id, h < 0 || h > L * .97 - 60); }
  // ---------------------------------------------------------------- interface
  private emit() { for (const f of this.subs) f(); }
  subscribe(cb: () => void) { this.subs.add(cb); return () => { this.subs.delete(cb); }; }
  setEnv(patch: Partial<EnvironmentState>, animate = false) {
    if (animate) this.animate({ ...this.env, ...patch }, 1.6); else { this.anim = null; Object.assign(this.env, patch); }
    if (Object.keys(patch).some((k) => k !== 'fov' && k !== 'exposure') && this.preset) { this.preset = null; this.emit(); }
  }
  private animate(to: EnvironmentState, dur: number) { const from = { ...this.env }; let d = to.timeOfDay - from.timeOfDay; if (d > 12) d -= 24; if (d < -12) d += 24; this.anim = { from, to: { ...to, timeOfDay: from.timeOfDay + d }, t: 0, dur }; }
  applyPreset(id: string) { const p = this.cfg.presets.find((q) => q.id === id); if (!p) return; this.defaults = { ...BASE, ...p.env, timeOfDay: p.time, fov: this.env.fov, snowCoverage: this.env.snowCoverage }; this.preset = id; this.animate(this.defaults, 3.2); this.emit(); }
  /** opening: the sun climbs while the first shot plays, so the light runs down the walls */
  dawn(seconds: number, from: number) { const to = { ...this.env }; this.env.timeOfDay = from; this.animate(to, seconds); }
  activePreset() { return this.preset; }
  setQuality(q: QualityName | 'auto') { this.autoQuality = q === 'auto'; this.perf.adaptive = this.autoQuality; this.ceiling = 2; this.useQuality(q === 'auto' ? this.device.start : q); }
  private useQuality(q: QualityName) { this.quality = q; Object.assign(this.ctx.quality, QUALITY[q]); this.materials.setAnisotropy(this.ctx.quality.anisotropy); this.perf.restart(); this.emit(); }
  /** Auto: change the preset when resolution alone is not enough. A level that proved too slow is not tried again. */
  private autoStep() { const w = this.perf.wants; if (!w || !this.autoQuality) return; const L: QualityName[] = ['low', 'balanced', 'high'], i = L.indexOf(this.quality); if (w < 0 && i > 0) { this.ceiling = i - 1; this.useQuality(L[i - 1]); } else if (w > 0 && i < Math.min(this.ceiling, this.device.lite ? 1 : 2)) this.useQuality(L[i + 1]); else this.perf.wants = 0; }
  projectPoi(id: string, out: { x: number; y: number; visible: boolean }) { const p = this.pois.find((q) => q.id === id); if (!p) { out.visible = false; return; } this.v.set(p.x, p.y, p.z).applyMatrix4(this.vp); out.x = (this.v.x * .5 + .5) * this.canvas.clientWidth; out.y = (.5 - this.v.y * .5) * this.canvas.clientHeight; out.visible = this.v.z < 1 && Math.abs(this.v.x) < 1 && Math.abs(this.v.y) < 1 && (this.occ.get(id) ?? false); }
  sun() { return this.sunA; }
  setProvenanceView(b: boolean) { this.provenanceView = b; this.ground.provenance = b; this.emit(); }
  telemetry(): Telemetry {
    const t = (this.tel ??= {} as Telemetry), s = this.director?.state, c = this.cam.position, k = this.renderer.info, la = this.cfg.lat, w = this.gridConv * Math.PI / 180;
    const e = c.x * Math.cos(w) - c.z * Math.sin(w), n = -c.z * Math.cos(w) - c.x * Math.sin(w); t.lat = la + n / 111220; t.lon = this.cfg.lon + e / (111320 * Math.cos(la * Math.PI / 180));
    t.heading = s?.heading ?? 0; t.altitude = c.y; t.agl = s?.heightAboveGround ?? 0; t.speed = s?.velocity ?? 0; t.mode = this.camera.mode; t.poi = s?.currentPoi ?? null; t.shot = s?.shotId ?? null;
    t.fps = this.perf.fps; t.frameMs = this.perf.frameMs; t.gpuMs = this.perf.gpuMs; t.triangles = k.render.triangles; t.drawCalls = k.render.calls; t.textures = k.memory.textures; t.tiles = this.tiles.tiles; t.renderScale = this.ctx.quality.renderScale * this.perf.scale; t.instances = this.vegetation.stats.instances; t.gpuMemMB = this.memory(); return t;
  }
  /** estimate from the sizes of everything allocated here; browsers do not expose the real figure */
  private memory() { const px = this.iw * this.ih, out = this.canvas.width * this.canvas.height, s = this.ctx.quality.shadowSize ** 2; return Math.round((this.terrain.N ** 2 * 3 * (4 + 4 * 1.33) + 2048 * 2048 * 4 * 4 * 1.33 + s * (3 * 4 + 16) + px * (8 + 4 + 4 + 8 + 8) + out * 16 + 130e6) / 1048576); }
}
