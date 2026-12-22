import * as THREE from 'three';
import { shared } from '../core/shared';
import { FullscreenPass, passMaterial } from '../core/shaders';
import type { TerrainData } from './TerrainData';
import frag from './terrainShade.glsl?raw';
/** Deferred terrain shading: rebuilds the surface point from the distance buffer and evaluates the expensive material once per visible pixel. */
export class TerrainShading {
  readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private u; private pass: FullscreenPass;
  constructor(extra: Record<string, THREE.IUniform>) {
    const T = () => ({ value: null as THREE.Texture | null }); this.u = { tColor: T(), tDist: T(), uInvVP: { value: new THREE.Matrix4() }, uSize: { value: new THREE.Vector2() }, uJit: { value: new THREE.Vector2() }, tSat: T(), tCover: T(), tProv: T(), uProvView: { value: 0 } };
    this.pass = new FullscreenPass(passMaterial(frag, { ...shared, ...extra, ...this.u }));
  }
  attachMaps(d: TerrainData) { this.u.tSat.value = d.sat; this.u.tCover.value = d.cover; this.u.tProv.value = d.provenance; }
  set provenance(v: boolean) { this.u.uProvView.value = v ? 1 : 0; }
  setSize(w: number, h: number) { this.target.setSize(w, h); this.u.uSize.value.set(w, h); }
  render(r: THREE.WebGLRenderer, color: THREE.Texture, dist: THREE.Texture, invVP: THREE.Matrix4, jitter: THREE.Vector2) { this.u.tColor.value = color; this.u.tDist.value = dist; this.u.uInvVP.value.copy(invVP); this.u.uJit.value.copy(jitter); this.pass.render(r, this.target); }
  dispose() { this.target.dispose(); this.pass.material.dispose(); }
}
