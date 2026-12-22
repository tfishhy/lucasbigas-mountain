import * as THREE from 'three';
import common from './common.glsl?raw';
import terrain from './terrain.glsl?raw';
import shadow from './shadow.glsl?raw';
export function registerChunk(name: string, src: string) { (THREE.ShaderChunk as unknown as Record<string, string>)[name] = src; }
registerChunk('pat_common', common); registerChunk('pat_terrain', terrain); registerChunk('pat_shadow', shadow);
/** Fullscreen-triangle vertex shader (use with a BufferGeometry of 3 verts, attribute position) */
export const FULLSCREEN_VERT = `precision highp float; in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export class FullscreenPass {
  private static geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  private static all = new Set<FullscreenPass>();
  /** start every program at once; drivers compile them on several threads */
  static compileAll(r: THREE.WebGLRenderer, tick: (done: number, total: number) => void = () => {}) { let n = 0; const a = [...this.all]; return Promise.all(a.map((p) => r.compileAsync(p.scene, p.cam).then(() => tick(++n, a.length)))); }
  private mesh: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.Camera();
  constructor(public material: THREE.RawShaderMaterial) { this.mesh = new THREE.Mesh(FullscreenPass.geo, material); this.mesh.frustumCulled = false; this.scene.add(this.mesh); FullscreenPass.all.add(this); material.addEventListener('dispose', () => FullscreenPass.all.delete(this)); }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, layer = 0) { r.setRenderTarget(target, layer); r.render(this.scene, this.cam); }
}
export function passMaterial(frag: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, unknown> = {}) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULLSCREEN_VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
}
