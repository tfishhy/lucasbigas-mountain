import * as THREE from 'three';
import type { FrameContext, System } from '../core/types';
import { shared } from '../core/shared';
import { Scatter, STRIDE } from './scatter';
import { hash01, noise2, rng, sstep } from './rand';
import vert from './rockVert.glsl?raw';
import frag from './rockFrag.glsl?raw';
export interface RockCover { data: Uint8Array; size: number; worldSize: number; cx: number; cz: number }
const RADIUS = 210, CELL = 26, CAP = 9000, KINDS = 4;
/** Loose blocks on moraine and scree near the camera (generated, not surveyed). Big ones survive with distance, pebbles only underfoot. */
export class BoulderSystem implements System {
  readonly object = new THREE.Group(); count = 0; private cover: RockCover | null = null; private lakes: { level: number; minX: number; maxX: number; minZ: number; maxZ: number }[] = []; private ctx!: FrameContext; private grid: Scatter;
  private batches: { geo: THREE.InstancedBufferGeometry; buf: THREE.InstancedInterleavedBuffer; data: Float32Array; n: number }[] = []; private mat: THREE.RawShaderMaterial; private level = -1; private fr = new THREE.Frustum(); private m = new THREE.Matrix4(); private s = new THREE.Sphere();
  constructor(uniforms: Record<string, THREE.IUniform>) {
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms: { ...shared, ...uniforms } });
    for (let k = 0; k < KINDS; k++) {
      const src = rock(k + 1), geo = new THREE.InstancedBufferGeometry(); geo.setIndex(src.index); geo.setAttribute('position', src.attributes.position); geo.setAttribute('normal', src.attributes.normal);
      const data = new Float32Array(CAP * STRIDE), buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1); buf.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPos', new THREE.InterleavedBufferAttribute(buf, 3, 0)); geo.setAttribute('aPack', new THREE.InterleavedBufferAttribute(buf, 2, 3)); geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, this.mat); mesh.frustumCulled = false; this.object.add(mesh); this.batches.push({ geo, buf, data, n: 0 });
    }
    this.grid = new Scatter(CELL, RADIUS, this.place, (x, z) => this.ctx.terrain.height(x, z), 3);
  }
  setGround(cover: RockCover, lakes: BoulderSystem['lakes']) { this.cover = cover; this.lakes = lakes; this.grid.reset(); }
  private frac = (d: number) => d < 22 ? 1 : Math.pow(22 / d, 1.75);
  private place = (x: number, z: number, rank: number, cx: number, cz: number, i: number, out: Float32Array, o: number) => {
    const c = this.cover!, ix = Math.floor(((x - c.cx) / c.worldSize + .5) * c.size), iz = Math.floor(((z - c.cz) / c.worldSize + .5) * c.size); if (ix < 0 || iz < 0 || ix >= c.size || iz >= c.size) return false;
    const q = (iz * c.size + ix) * 4, d = c.data, bare = 1 - Math.min(1, (d[q] * 1.6 + d[q + 1] * 2.2 + d[q + 2] * 2.2 + d[q + 3] * 1.1) / 255), field = noise2(x / 31, z / 31, 51) * .6 + noise2(x / 8, z / 8, 52) * .4; if (hash01(cx * 1024 + i, cz, 53) > (.03 + bare * .8) * sstep(.25, .72, field)) return false;
    const T = this.ctx.terrain, y = T.height(x, z), g = Math.hypot(T.height(x + 2, z) - y, T.height(x, z + 2) - y) / 2; if (g > .85) return false; for (const l of this.lakes) if (y < l.level + .1 && x > l.minX && x < l.maxX && z > l.minZ && z < l.maxZ) return false;
    const h = hash01(cx * 1024 + i, cz, 54), size = (.10 + .16 * h + 1.5 * Math.pow(1 - rank, 26) * (.35 + h) + .34 * Math.pow(1 - rank, 5)) * (.75 + .5 * field); out[o] = x; out[o + 1] = y + size * .12; out[o + 2] = z; out[o + 3] = hash01(cx * 1024 + i, cz, 55); out[o + 4] = size; return true;
  };
  update(ctx: FrameContext) {
    if (!this.cover) return; this.ctx = ctx; if (this.level !== shared.uMaxLevel.value) { this.level = shared.uMaxLevel.value; this.grid.reset(); } const c = ctx.camera, p = c.position; for (const b of this.batches) b.n = 0; this.count = 0;
    if (p.y - ctx.terrain.height(p.x, p.z) < RADIUS) {
      this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem); const n = this.grid.update(p.x, p.y, p.z, .8, this.frac), V = this.grid.visible;
      for (let i = 0; i < n; i++) { const s = V[i]; if (!s.count) continue; this.s.center.set((s.cx + .5) * CELL, (s.ymin + s.ymax) / 2, (s.cz + .5) * CELL); this.s.radius = CELL * .75 + (s.ymax - s.ymin) / 2; if (!this.fr.intersectsSphere(this.s)) continue;
        const k = Scatter.prefix(s, this.frac(s.dist)), d = s.data; for (let j = 0; j < k; j++) { const o = j * STRIDE, b = this.batches[(d[o + 3] * 977.7 | 0) % KINDS]; if (b.n >= CAP) continue; const t = b.n++ * STRIDE; for (let e = 0; e < STRIDE; e++) b.data[t + e] = d[o + e]; } }
    }
    this.object.children.forEach((m, i) => { const b = this.batches[i]; m.visible = b.n > 0; b.geo.instanceCount = b.n; this.count += b.n; if (b.n) { b.buf.clearUpdateRanges(); b.buf.addUpdateRange(0, b.n * STRIDE); b.buf.needsUpdate = true; } });
  }
  dispose() { this.batches.forEach((b) => b.geo.dispose()); this.mat.dispose(); }
}
/** a sphere cut by random planes: fractured faces with slightly worn edges */
function rock(seed: number) {
  const R = rng(seed * 7919), n = 9, V: number[] = [], I: number[] = [], P = Array.from({ length: 11 }, () => { const u = R() * 2 - 1, a = R() * 6.2832, s = Math.sqrt(1 - u * u); return [Math.cos(a) * s, u, Math.sin(a) * s, .42 + R() * .36]; });
  for (let f = 0; f < 6; f++) { const b = V.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = i / n * 2 - 1, c = j / n * 2 - 1; const v = [[1, a, c], [-1, c, a], [c, 1, a], [a, -1, c], [a, c, 1], [c, a, -1]][f], l = Math.hypot(...v); let [x, y, z] = v.map((q) => q / l);
      for (let k = 0; k < 2; k++) for (const p of P) { const d = x * p[0] + y * p[1] + z * p[2] - p[3]; if (d > 0) { x -= p[0] * d * .97; y -= p[1] * d * .97; z -= p[2] * d * .97; } } V.push(x, y, z); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = b + j * (n + 1) + i; I.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); g.computeVertexNormals(); const N = g.attributes.normal as THREE.BufferAttribute, key = new Map<string, number[]>();
  // weld normals across cube-face borders; make sure they point outwards
  for (let i = 0; i < N.count; i++) { const k = [0, 1, 2].map((e) => Math.round(V[i * 3 + e] * 400)).join(); (key.get(k) ?? key.set(k, []).get(k)!).push(i); }
  let flip = 0; for (let i = 0; i < N.count; i++) flip += N.getX(i) * V[i * 3] + N.getY(i) * V[i * 3 + 1] + N.getZ(i) * V[i * 3 + 2]; if (flip < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } g.setIndex(I); for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); }
  for (const L of key.values()) if (L.length > 1) { let x = 0, y = 0, z = 0; for (const i of L) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); } const l = Math.hypot(x, y, z) || 1; for (const i of L) N.setXYZ(i, x / l, y / l, z / l); }
  return g;
}
