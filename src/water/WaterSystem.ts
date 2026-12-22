import * as THREE from 'three';
import { shared } from '../core/shared';
import type { FrameContext, System } from '../core/types';
import vert from './waterVert.glsl?raw';
import frag from './waterFrag.glsl?raw';
export interface Lake { level: number; minX: number; maxX: number; minZ: number; maxZ: number; color: [number, number, number]; turbidity: number }
/**
 * Lakes: one flat quad each. The shoreline is where the quad meets the carved bed in the depth buffer; a shore-distance
 * mask keeps the quad from reappearing in lower valleys. Reflections are traced against the height field, not the screen.
 */
export class WaterSystem implements System {
  readonly object = new THREE.Group(); private geo = new THREE.InstancedBufferGeometry(); private mat: THREE.RawShaderMaterial; private u = { tSat: { value: null as THREE.Texture | null }, tCover: { value: null as THREE.Texture | null }, tWater: { value: null as THREE.Texture | null }, uWtSteps: { value: 36 } };
  constructor(atmosphere: Record<string, THREE.IUniform>) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]), 2)); this.geo.setIndex([0, 1, 2, 2, 1, 3]); this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms: { ...shared, ...atmosphere, ...this.u } });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; m.renderOrder = 10; this.object.add(m);
  }
  setMaps(sat: THREE.Texture, cover: THREE.Texture, shore: THREE.Texture) { this.u.tSat.value = sat; this.u.tCover.value = cover; this.u.tWater.value = shore; }
  setLakes(lakes: Lake[]) {
    const n = lakes.length, r = new Float32Array(n * 4), c = new Float32Array(n * 4), l = new Float32Array(n * 2), M = shared.uLevels.value[1], h = M.z / 2;
    lakes.forEach((k, i) => { r.set([k.minX - 30, k.minZ - 30, k.maxX + 30, k.maxZ + 30], i * 4); c.set([...k.color, k.turbidity], i * 4); l.set([k.level, k.minX > M.x - h && k.maxX < M.x + h && k.minZ > M.y - h && k.maxZ < M.y + h ? 1 : 0], i * 2); });
    this.geo.setAttribute('aRect', new THREE.InstancedBufferAttribute(r, 4)); this.geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(c, 4)); this.geo.setAttribute('aLevel', new THREE.InstancedBufferAttribute(l, 2)); this.geo.instanceCount = n;
  }
  update(ctx: FrameContext) { this.u.uWtSteps.value = ctx.quality.waterReflectionSteps; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
