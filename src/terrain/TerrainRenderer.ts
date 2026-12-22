import * as THREE from 'three';
import type { FrameContext, System } from '../core/types';
import type { TerrainData } from './TerrainData';
import { shared } from '../core/shared';
import vert from './terrainVert.glsl?raw';
import frag from './terrainFrag.glsl?raw';

const MAX = 2600, BOOST = 2.4, ROOT = 65536, MAX_DEPTH = 11, SKIRT_LEVELS = 8;
/**
 * CDLOD: a quadtree over the whole area picks square patches by projected size; every patch is the same grid mesh,
 * displaced on the GPU and morphed towards its parent's grid before a switch, so there are no cracks and no pops.
 */
export class TerrainRenderer implements System {
  readonly mesh: THREE.InstancedMesh | THREE.Mesh; readonly material: THREE.RawShaderMaterial; tiles = 0; triangles = 0;
  private geo = new THREE.InstancedBufferGeometry(); private inst: THREE.InstancedBufferAttribute; private grid = 0;
  private bounds: { min: Float32Array; max: Float32Array }[] = []; private planes = new THREE.Frustum(); private box = new THREE.Box3(); private m = new THREE.Matrix4(); private cam = new THREE.Vector3(); private range = new Float32Array(MAX_DEPTH + 1);
  constructor(private data: TerrainData, extra: Record<string, THREE.IUniform>) {
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.inst.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('aTile', this.inst);
    this.material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms: { ...shared, ...extra, tCover: { value: null }, uGrid: { value: 64 }, uBoost: { value: BOOST - 1 } } });
    this.mesh = new THREE.Mesh(this.geo, this.material); this.mesh.frustumCulled = false; this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); this.setGrid(64);
  }
  private setGrid(n: number) {
    if (n === this.grid) return; this.grid = n; const v = n + 1, p = new Float32Array(v * v * 2), ix = new Uint16Array(n * n * 6);
    for (let y = 0, k = 0; y < v; y++) for (let x = 0; x < v; x++) { p[k++] = x / n; p[k++] = y / n; }
    // alternate diagonals: straighter ridges than a single diagonal direction
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * v + x, b = a + 1, c = a + v, d = c + 1; if ((x + y) & 1) { ix[k++] = a; ix[k++] = c; ix[k++] = b; ix[k++] = b; ix[k++] = c; ix[k++] = d; } else { ix[k++] = a; ix[k++] = c; ix[k++] = d; ix[k++] = a; ix[k++] = d; ix[k++] = b; } }
    this.geo.setAttribute('position', new THREE.BufferAttribute(p, 2)); this.geo.setIndex(new THREE.BufferAttribute(ix, 1)); this.material.uniforms.uGrid.value = n;
  }
  /** min/max pyramids for culling; call when a height level arrives */
  buildBounds() {
    this.bounds = [];
    for (let d = 0; d <= SKIRT_LEVELS; d++) { const n = 1 << d; this.bounds.push({ min: new Float32Array(n * n).fill(1e9), max: new Float32Array(n * n).fill(-1e9) }); }
    const n = 1 << SKIRT_LEVELS, L = this.bounds[SKIRT_LEVELS];
    for (let l = 0; l < this.data.levelsReady; l++) {
      const a = this.data.cpuLevel(l)!, c = this.data.cfg.levels[l], M = 2048, s = c.size / M;
      for (let y = 0; y < M; y++) { const j = Math.floor((c.cz - c.size / 2 + (y + .5) * s + ROOT / 2) / ROOT * n); for (let x = 0; x < M; x++) { const i = j * n + Math.floor((c.cx - c.size / 2 + (x + .5) * s + ROOT / 2) / ROOT * n), h = a[y * M + x]; if (h < L.min[i]) L.min[i] = h; if (h > L.max[i]) L.max[i] = h; } }
    }
    for (let d = SKIRT_LEVELS - 1; d >= 0; d--) { const m = 1 << d, P = this.bounds[d], C = this.bounds[d + 1]; for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * m + x, k = 2 * y * 2 * m + 2 * x; P.min[i] = Math.min(C.min[k], C.min[k + 1], C.min[k + 2 * m], C.min[k + 2 * m + 1]); P.max[i] = Math.max(C.max[k], C.max[k + 1], C.max[k + 2 * m], C.max[k + 2 * m + 1]); } }
  }
  attachMaps() { this.material.uniforms.tCover.value = this.data.cover; }
  update(ctx: FrameContext) {
    if (!this.bounds.length) return; this.setGrid(ctx.quality.patchSize);
    const c = ctx.camera; this.cam.copy(c.position); this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.planes.setFromProjectionMatrix(this.m, c.coordinateSystem, c.reversedDepth);
    // distance at which one grid step of a node covers `terrainError` px
    const k = ctx.height / (2 * Math.tan(c.fov * Math.PI / 360)) / ctx.quality.terrainError;
    for (let d = 0; d <= MAX_DEPTH; d++) this.range[d] = Math.max(ROOT / (1 << d) / this.grid * k, ROOT / (1 << d) * 1.45);
    this.tiles = 0; this.visit(0, 0, 0);
    this.geo.instanceCount = this.tiles; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, this.tiles * 4); this.inst.needsUpdate = true; this.triangles = this.tiles * this.grid * this.grid * 2;
  }
  private visit(d: number, i: number, j: number) {
    if (this.tiles >= MAX) return; const s = ROOT / (1 << d), x = -ROOT / 2 + i * s, z = -ROOT / 2 + j * s, q = Math.min(d, SKIRT_LEVELS), sh = d - q, B = this.bounds[q], k = (j >> sh) * (1 << q) + (i >> sh), lo = B.min[k] - 25, hi = B.max[k] + 25;
    this.box.min.set(x - 20, lo, z - 20); this.box.max.set(x + s + 20, hi, z + s + 20); if (!this.planes.intersectsBox(this.box)) return;
    const r = this.range[d + 1] ?? 0, cx = Math.max(x - this.cam.x, 0, this.cam.x - x - s), cz = Math.max(z - this.cam.z, 0, this.cam.z - z - s), cy = Math.max(lo - this.cam.y, 0, this.cam.y - hi);
    const L = this.data.cfg.levels[2], H = L.size * .49, b = x < L.cx + H && x + s > L.cx - H && z < L.cz + H && z + s > L.cz - H ? BOOST : 1;
    if (d < MAX_DEPTH && cx * cx + cy * cy + cz * cz < (r * 2 * b) ** 2 && r > 0) { const D = d + 1, I = i * 2, J = j * 2; /* nearest child first: front-to-back order lets the depth test reject what is hidden */
      const a = this.cam.x > x + s / 2 ? 1 : 0, c = this.cam.z > z + s / 2 ? 1 : 0; this.visit(D, I + a, J + c); this.visit(D, I + 1 - a, J + c); this.visit(D, I + a, J + 1 - c); this.visit(D, I + 1 - a, J + 1 - c); return; }
    const a = this.inst.array as Float32Array, o = this.tiles++ * 4; a[o] = x; a[o + 1] = z; a[o + 2] = s; a[o + 3] = this.range[d] * 2;
  }
  dispose() { this.geo.dispose(); this.material.dispose(); }
}
