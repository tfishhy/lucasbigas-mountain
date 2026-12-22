import * as THREE from 'three';
import type { FrameContext, System } from '../core/types';
import { registerChunk } from '../core/shaders';
import { shared } from '../core/shared';
import vegChunk from './veg.glsl?raw'; import barkChunk from './vegBark.glsl?raw';
import vegVert from './vegVert.glsl?raw'; import vegFrag from './vegFrag.glsl?raw'; import impVert from './impVert.glsl?raw'; import impFrag from './impFrag.glsl?raw';
import { buildFoliageAtlas } from './atlas'; import { SPECS, buildTree, buildShrub, type TreeMesh } from './treeGen';
import { bakeImpostors } from './bake'; import { Scatter, STRIDE, type Cell } from './scatter';
import { hash01, noise2, sat, sstep, lerp } from './rand';
registerChunk('pat_veg', vegChunk); registerChunk('pat_veg_bark', barkChunk);
export interface ForestCover { data: Uint8Array; size: number; worldSize: number; cx: number; cz: number }
/** Tunables; change before init() (sizes, distances) or at any time followed by rebuild() (placement). */
export const VEG_DEFAULTS = {
  /** upper limit of trees and the altitude span over which they shrink towards it, m */ treeline: 1190, shrinkSpan: 420,
  /** tan of the steepest slope */ maxSlope: Math.tan(38 * Math.PI / 180),
  /** LOD bands, m: detailed -> simple mesh, simple mesh -> impostor */ lod: [18, 26, 78, 96] as [number, number, number, number],
  /** all trees are drawn up to here, then the count falls with distance^-exponent */ fullDensity: 560, thinExponent: 1.35,
  /** how much surviving far trees may grow to keep the canopy closed */ maxGrow: 1.9,
  deadFraction: .035, shrubDistance: 85, impostorFrame: 128, maxImpostors: 120000, buildBudgetMs: 1.3,
};
class Batch {
  readonly mesh: THREE.Mesh; readonly data: Float32Array; private buf: THREE.InstancedInterleavedBuffer; private geo = new THREE.InstancedBufferGeometry(); private range = { start: 0, count: 0 }; n = 0;
  constructor(src: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, readonly tris: number, order: number) {
    for (const k of Object.keys(src.attributes)) this.geo.setAttribute(k, src.attributes[k]); this.geo.setIndex(src.index); this.data = new Float32Array(cap * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1); this.buf.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aPos', new THREE.InterleavedBufferAttribute(this.buf, 3, 0)); this.geo.setAttribute('aPack', new THREE.InterleavedBufferAttribute(this.buf, 2, 3));
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
  }
  push(d: Float32Array, o: number) { if (this.n >= this.cap) return; const t = this.n++ * STRIDE, q = this.data; q[t] = d[o]; q[t + 1] = d[o + 1]; q[t + 2] = d[o + 2]; q[t + 3] = d[o + 3]; q[t + 4] = d[o + 4]; }
  flush() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.range.count = this.n * STRIDE; this.buf.updateRanges.length = 0; this.buf.updateRanges.push(this.range); this.buf.needsUpdate = true; } }
  dispose() { this.geo.dispose(); }
}
export class VegetationSystem implements System {
  readonly object = new THREE.Group(); readonly stats = { instances: 0, triangles: 0, near: 0, mid: 0, impostors: 0, shrubs: 0, cpuMs: 0, building: false };
  readonly params = { ...VEG_DEFAULTS };
  /** optional exact water test, in addition to the zero-slope (flattened lake) and cover tests */ isWater: ((x: number, z: number) => boolean) | null = null;
  private cover: ForestCover | null = null; private ctx!: FrameContext; private trees: Scatter | null = null; private shrubs: Scatter | null = null; private ready = false; private range = 0; private maxLevel = -1;
  private lod0: (Batch | null)[] = []; private lod1: Batch[] = []; private imp!: Batch; private shr!: Batch; private atlas: THREE.Texture | null = null; private impTarget: THREE.WebGLRenderTarget | null = null; private mats: THREE.Material[] = []; private meshes: THREE.BufferGeometry[] = [];
  private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private planes = new Float32Array(24); private hgt: number[] = []; private rad: number[] = []; private d0 = 240;
  private u = {
    uVegVar: { value: Array.from({ length: 7 }, () => new THREE.Vector4(1, 1, 1, 1)) }, uVegEllC: { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, 1, 0, 1)) }, uVegEllR: { value: Array.from({ length: 7 }, () => new THREE.Vector3(1, 1, 1)) },
    uVegLod: { value: new THREE.Vector4() }, uVegThin: { value: new THREE.Vector4() }, uVegLook: { value: new THREE.Vector4(.36, .10, .95, 1.3) }, uVegGrow: { value: 2 }, uVegFrame: { value: 128 },
    tVegAtlas: { value: null as THREE.Texture | null }, tVegImpA: { value: null as THREE.Texture | null }, tVegImpB: { value: null as THREE.Texture | null },
  };
  private shrubThin = { value: new THREE.Vector4() };
  constructor(private extra: Record<string, THREE.IUniform>) { this.object.name = 'vegetation'; this.object.matrixAutoUpdate = false; }
  setCover(cover: ForestCover) { this.cover = cover; this.rebuild(); }
  rebuild() { this.trees?.reset(); this.shrubs?.reset(); }
  init(ctx: FrameContext) {
    this.ctx = ctx; const p = this.params, u = this.u; u.tVegAtlas.value = this.atlas = buildFoliageAtlas(Math.min(8, ctx.quality.anisotropy)); u.uVegLod.value.set(...p.lod); u.uVegGrow.value = p.maxGrow;
    const all = { ...shared, ...this.extra, ...u };
    const mk = (defs: Record<string, unknown>, thin?: THREE.IUniform) => { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vegVert, fragmentShader: vegFrag, uniforms: thin ? { ...all, uVegThin: thin } : all, defines: { NOLOD0: 0, ...defs }, side: THREE.DoubleSide }); this.mats.push(m); return m; };
    const m0 = mk({ LOD0: 1 }), m1 = mk({}), m1only = mk({ NOLOD0: 1 }), ms = mk({ SHRUB: 1 }, this.shrubThin);
    const full: TreeMesh[] = [];
    SPECS.forEach((sp, i) => {
      const single = i >= 4, a = buildTree(sp, 0), b = single ? a : buildTree(sp, 1); full.push(a); this.meshes.push(a.geometry, b.geometry);
      const S = Math.max(a.radius, a.height / 2) * 1.04; u.uVegVar.value[i].set(S, a.height / 2, a.radius, a.height / 2); u.uVegEllC.value[i].set(a.ellC.x, a.ellC.y, a.ellC.z, a.height); u.uVegEllR.value[i].copy(a.ellR); this.hgt[i] = a.height; this.rad[i] = a.radius;
      this.lod0[i] = single ? null : new Batch(a.geometry, m0, 420, a.tris, 1); this.lod1[i] = new Batch(b.geometry, single ? m1only : m1, 3000, b.tris, 2);
    });
    const sh = buildShrub(); this.meshes.push(sh.geometry); this.shr = new Batch(sh.geometry, ms, 9000, sh.tris, 3);
    const baked = bakeImpostors(ctx.renderer, full, all, u.uVegVar.value, p.impostorFrame, u.tVegAtlas); this.impTarget = baked.target; u.tVegImpA.value = baked.target.textures[0]; u.tVegImpB.value = baked.target.textures[1]; u.uVegFrame.value = p.impostorFrame;
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); this.meshes.push(quad);
    const mi = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: impVert, fragmentShader: impFrag, uniforms: all, side: THREE.DoubleSide }); this.mats.push(mi); this.imp = new Batch(quad, mi, p.maxImpostors, 2, 4);
    for (const b of [...this.lod0, ...this.lod1, this.shr, this.imp]) if (b) this.object.add(b.mesh);
    this.shrubs = new Scatter(32, p.shrubDistance, this.placeShrub, (x, z) => this.ctx.terrain.height(x, z), 2); this.ready = true;
  }
  /** bilinear cover channel, 0..1 */
  private sampleCover(x: number, z: number, ch: number): number {
    const c = this.cover!; const fx = ((x - c.cx) / c.worldSize + .5) * c.size - .5, fz = ((z - c.cz) / c.worldSize + .5) * c.size - .5; const ix = Math.floor(fx), iz = Math.floor(fz); if (ix < 0 || iz < 0 || ix >= c.size - 1 || iz >= c.size - 1) return 0;
    const u = fx - ix, v = fz - iz, i = (iz * c.size + ix) * 4 + ch, d = c.data, r = c.size * 4; return ((d[i] * (1 - u) + d[i + 4] * u) * (1 - v) + (d[i + r] * (1 - u) + d[i + r + 4] * u) * v) / 255;
  }
  private slopeOk(x: number, z: number, y: number, max: number): boolean { const t = this.ctx.terrain, gx = (t.height(x + 2, z) - y) / 2, gz = (t.height(x, z + 2) - y) / 2, g = Math.hypot(gx, gz); return g < max && g > 4e-4; }
  private placeTree = (x: number, z: number, rank: number, cx: number, cz: number, i: number, out: Float32Array, o: number): boolean => {
    if (!this.cover) return false; const p = this.params, k0 = cx * 1024 + i, r = this.sampleCover(x, z, 0); if (r < .05) return false;
    const clump = noise2(x / 46, z / 46, 3) * .6 + noise2(x / 15, z / 15, 4) * .4; if (hash01(k0, cz, 3) > sstep(.06, .62, r * (.42 + 1.05 * clump))) return false;
    const y = this.ctx.terrain.height(x, z), below = p.treeline + (noise2(x / 90, z / 90, 6) - .5) * 90 - y; if (below < 0) return false; if (!this.slopeOk(x, z, y, p.maxSlope * (.82 + .32 * hash01(k0, cz, 11))) || this.isWater?.(x, z)) return false;
    const grow = sat(below / p.shrinkSpan), h1 = hash01(k0, cz, 4), h2 = hash01(k0, cz, 5), h3 = hash01(k0, cz, 6), h4 = hash01(k0, cz, 7), edge = 1 - sstep(.25, .75, r * (.5 + clump));
    let v: number, s: number; const stand = noise2(x / 120, z / 120, 8);
    if (h1 < p.deadFraction * (.4 + 2.2 * noise2(x / 60, z / 60, 9))) { v = 5; s = lerp(.35, 1.1, grow) * (.7 + .5 * h2); }
    else if (h2 > sstep(.04, .42, grow + (stand - .5) * .2)) { v = 4; s = lerp(.55, 1.5, sat(grow * 2.4)) * (.7 + .6 * h3); }
    else if (h2 < .12 + edge * .5) { v = 2; s = lerp(.45, 1.05, grow) * (.7 + .55 * h3); }
    else { v = h3 < .4 ? 0 : h3 < .66 ? 3 : 1; s = lerp(.42, 1.12, Math.pow(grow, .8)) * (.72 + .5 * h4) * (.86 + .3 * stand); }
    const tint = sat(.14 + .5 * hash01(k0, cz, 8) + .5 * (noise2(x / 80, z / 80, 10) - .3) + (v === 2 || v === 4 ? .14 : 0)), dens = sat(r * (.55 + .8 * clump)) * (v === 4 ? .6 : 1);
    this.pack(out, o, x, y - .15, z, hash01(k0, cz, 9), tint, dens, s, v, rank, hash01(k0, cz, 10)); return true;
  };
  private placeShrub = (x: number, z: number, rank: number, cx: number, cz: number, i: number, out: Float32Array, o: number): boolean => {
    if (!this.cover) return false; const k0 = cx * 1024 + i, a = this.sampleCover(x, z, 3), f = this.sampleCover(x, z, 0); const n = noise2(x / 9, z / 9, 21), big = noise2(x / 34, z / 34, 22);
    if (hash01(k0, cz, 23) > (a * (.15 + 1.1 * n) + f * .28 * n) * .8) return false; const y = this.ctx.terrain.height(x, z); if (!this.slopeOk(x, z, y, .75) || this.isWater?.(x, z)) return false;
    const h = hash01(k0, cz, 24), kind = hash01(k0, cz, 25) < .72 * sstep(.35, .6, big + (f - a) * .25) + .08 ? 1 : 0; const s = kind ? .3 + .75 * h * h : .26 + .5 * h;
    this.pack(out, o, x, y - .03, z, hash01(k0, cz, 26), sat(.1 + .7 * hash01(k0, cz, 27) + .4 * (big - .5)), f, s, kind, rank, hash01(k0, cz, 28)); return true;
  };
  private pack(out: Float32Array, o: number, x: number, y: number, z: number, yaw: number, tint: number, dens: number, s: number, v: number, rank: number, wid: number) {
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = ((yaw * 255.99) | 0) + ((tint * 255) | 0) * 256 + ((dens * 255) | 0) * 65536;
    out[o + 4] = Math.min(255, Math.max(1, Math.round(s / 2.5 * 255))) + v * 256 + ((rank * 255.99) | 0) * 2048 + ((wid * 15.99) | 0) * 524288;
  }
  private frac = (d: number) => d <= this.d0 ? 1 : Math.pow(this.d0 / d, this.params.thinExponent);
  private shrubFrac = (d: number) => { const t = this.shrubThin.value; return d <= t.x ? 1 : Math.pow(t.x / d, t.y); };
  private sphereIn(x: number, y: number, z: number, r: number) { const p = this.planes; for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false; return true; }
  private boxIn(c: Cell, size: number, m: number) { const p = this.planes, x0 = c.cx * size - m, x1 = x0 + size + 2 * m, z0 = c.cz * size - m, z1 = z0 + size + 2 * m, y0 = c.ymin - 1, y1 = c.ymax; for (let i = 0; i < 24; i += 4) if ((p[i] > 0 ? x1 : x0) * p[i] + (p[i + 1] > 0 ? y1 : y0) * p[i + 1] + (p[i + 2] > 0 ? z1 : z0) * p[i + 2] + p[i + 3] < 0) return false; return true; }
  update(ctx: FrameContext) {
    if (!this.ready) return; const t0 = performance.now(); this.ctx = ctx; const p = this.params, q = ctx.quality, cam = ctx.camera;
    if (!this.trees || this.range !== q.treeDistance) { this.range = q.treeDistance; this.trees = new Scatter(128, this.range, this.placeTree, (x, z) => this.ctx.terrain.height(x, z), 17); }
    if (this.maxLevel !== shared.uMaxLevel.value) { this.maxLevel = shared.uMaxLevel.value; this.trees.reseat(); this.shrubs!.reseat(); }
    const td = Math.max(.1, q.treeDensity); this.d0 = p.fullDensity * Math.sqrt(td); this.u.uVegThin.value.set(this.d0, p.thinExponent, this.range * .8, this.range * .985); const sd = p.shrubDistance; this.shrubThin.value.set(sd * .42 * Math.min(1.5, td), 1.6, sd * .72, sd * .97);
    cam.updateMatrixWorld(); this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv, cam.coordinateSystem);
    for (let i = 0; i < 6; i++) { const f = this.frustum.planes[i], n = f.normal; this.planes[i * 4] = n.x; this.planes[i * 4 + 1] = n.y; this.planes[i * 4 + 2] = n.z; this.planes[i * 4 + 3] = f.constant; }
    const e = cam.matrixWorld.elements, X = e[12], Y = e[13], Z = e[14]; for (const b of this.lod0) if (b) b.n = 0; for (const b of this.lod1) b.n = 0; this.imp.n = 0; this.shr.n = 0;
    const [l0, l1, l2, l3] = p.lod, cap = p.maxImpostors, dst = this.imp.data;
    const nc = this.trees.update(X, Y, Z, p.buildBudgetMs, this.frac), cells = this.trees.visible;
    for (let ci = 0; ci < nc; ci++) {
      const c = cells[ci]; if (!c.count || !this.boxIn(c, 128, 6)) continue; const n = Scatter.prefix(c, this.frac(c.dist)), d = c.data;
      if (c.dist > l3) { const m = Math.min(n, cap - this.imp.n); if (m > 0) { const s = m * STRIDE; let t = this.imp.n * STRIDE; for (let k = 0; k < s; k++) dst[t++] = d[k]; this.imp.n += m; } continue; }
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE, b = d[o + 4], v = (b >> 8) & 7, s = (b & 255) * (2.5 / 255), h = this.hgt[v] * s * .5, x = d[o], y = d[o + 1] + h, z = d[o + 2]; if (!this.sphereIn(x, y, z, Math.max(h, this.rad[v] * s * 1.25) * 1.3)) continue;
        const dist = Math.hypot(x - X, y - Y, z - Z); const B = this.lod0[v]; if (B && dist < l1) B.push(d, o); if ((!B || dist > l0) && dist < l3) this.lod1[v].push(d, o); if (dist > l2 && this.imp.n < cap) this.imp.push(d, o);
      }
    }
    const ns = this.shrubs!.update(X, Y, Z, p.buildBudgetMs * .5, this.shrubFrac), sc = this.shrubs!.visible;
    for (let ci = 0; ci < ns; ci++) { const c = sc[ci]; if (!c.count || !this.boxIn(c, 32, 1)) continue; const n = Scatter.prefix(c, this.shrubFrac(c.dist)), d = c.data; for (let i = 0; i < n; i++) { const o = i * STRIDE; if (this.sphereIn(d[o], d[o + 1] + .4, d[o + 2], 1.6)) this.shr.push(d, o); } }
    let near = 0, mid = 0, tri = 0; for (const b of this.lod0) if (b) { b.flush(); near += b.n; tri += b.n * b.tris; } for (const b of this.lod1) { b.flush(); mid += b.n; tri += b.n * b.tris; } this.imp.flush(); this.shr.flush(); tri += this.imp.n * 2 + this.shr.n * this.shr.tris;
    const st = this.stats; st.near = near; st.mid = mid; st.impostors = this.imp.n; st.shrubs = this.shr.n; st.instances = near + mid + this.imp.n + this.shr.n; st.triangles = tri; st.building = this.trees.busy || this.shrubs!.busy; st.cpuMs = performance.now() - t0;
  }
  /** debug: baked impostor atlas / foliage atlas */ get debugTextures() { return { atlas: this.atlas, impostor: this.impTarget?.textures ?? [] }; }
  dispose() { for (const b of [...this.lod0, ...this.lod1, this.imp, this.shr]) b?.dispose(); this.mats.forEach(m => m.dispose()); this.meshes.forEach(m => m.dispose()); this.atlas?.dispose(); this.impTarget?.dispose(); this.object.clear(); this.ready = false; }
}
