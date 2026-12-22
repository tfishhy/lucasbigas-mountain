import * as THREE from 'three';
import type { MountainConfig, TerrainQuery } from '../core/types';
import { FullscreenPass, passMaterial } from '../core/shaders';
import { shared } from '../core/shared';
import gen from './normals.glsl?raw';

export interface LakeInfo { id: string; name: string; level: number; minX: number; maxX: number; minZ: number; maxZ: number; area: number; color: [number, number, number]; turbidity: number }
interface Meta { heights: Record<'far' | 'mid' | 'core', { n: number; min: number; max: number }>; lakes: LakeInfo[]; provenance: { n: number } }
export const LEVEL_NAMES = ['far', 'mid', 'core'] as const;

async function gunzip(url: string, onBytes?: (n: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok || !r.body) throw new Error(`Could not load ${url} (${r.status})`);
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(c, k) { onBytes?.(c.byteLength); k.enqueue(c); } });
  const body = r.body.pipeThrough(count);
  // some servers label .gz files with Content-Encoding and the browser has already inflated them
  const inflated = r.headers.get('content-encoding') === 'gzip';
  return new Response(inflated ? body : body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Streams the height pyramid, keeps a CPU copy for collision, and derives normals and sky visibility on the GPU. */
export class TerrainData implements TerrainQuery {
  readonly N: number;
  readonly height2D: THREE.WebGLArrayRenderTarget; readonly normalRT: THREE.WebGLArrayRenderTarget;
  meta!: Meta; provenance: THREE.DataTexture | null = null; sat: THREE.DataArrayTexture | null = null; cover: THREE.DataArrayTexture | null = null;
  /** signed distance to the lake shores */ shore: THREE.DataTexture | null = null; coverData: Uint8Array[] = []; levelsReady = 0;
  /** CPU heights at reduced resolution (every level 2048²) */
  private cpu: (Float32Array | null)[] = [null, null, null]; private readonly M = 2048;
  constructor(private r: THREE.WebGLRenderer, readonly cfg: MountainConfig, private lite = false) {
    const N = this.N = lite ? 2048 : 4096, filter = lite ? THREE.NearestFilter : THREE.LinearFilter;
    this.height2D = new THREE.WebGLArrayRenderTarget(N, N, 3, { format: THREE.RedFormat, type: THREE.FloatType, internalFormat: 'R32F', minFilter: filter, magFilter: filter, depthBuffer: false });
    this.normalRT = new THREE.WebGLArrayRenderTarget(N, N, 3, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false });
    this.normalRT.texture.anisotropy = 8;
    cfg.levels.forEach((l, i) => shared.uLevels.value[i].set(l.cx, l.cz, l.size));
    shared.tHeight.value = this.height2D.texture; shared.tNormalAO.value = this.normalRT.texture; shared.uMaxLevel.value = 0;
  }
  async load(progress: (f: number, label: string) => void, onLevel: (l: number) => void): Promise<void> {
    const base = this.cfg.dataPath; this.meta = await (await fetch(`${base}/terrain.json`)).json();
    let got = 0; const total = 36e6; const tick = (label: string) => (n: number) => { got += n; progress(Math.min(got / total, .97), label); };
    const cover = Promise.all([this.loadCover(tick('Satellite land cover')), this.loadSat()]);
    const files = LEVEL_NAMES.map((n) => gunzip(`${base}/height_${n}.bin.gz`, tick('Elevation')));
    const prov = gunzip(`${base}/provenance.bin.gz`), shore = gunzip(`${base}/water.bin.gz`);
    for (let l = 0; l < 3; l++) { await this.addLevel(l, new Uint8Array(await files[l])); onLevel(l); await new Promise((k) => setTimeout(k)); }
    await cover; const p = new Uint8Array(await prov), n = this.meta.provenance.n;
    this.provenance = new THREE.DataTexture(p, n, n, THREE.RedFormat, THREE.UnsignedByteType); this.provenance.minFilter = this.provenance.magFilter = THREE.LinearFilter; this.provenance.unpackAlignment = 1; this.provenance.needsUpdate = true;
    this.shore = new THREE.DataTexture(new Uint8Array(await shore), 2048, 2048, THREE.RedFormat, THREE.UnsignedByteType); this.shore.minFilter = this.shore.magFilter = THREE.LinearFilter; this.shore.needsUpdate = true;
  }
  private async addLevel(l: number, bytes: Uint8Array) {
    const m = this.meta.heights[LEVEL_NAMES[l]], N = m.n * m.n, k = (m.max - m.min) / 65535; let n = m.n, h = new Float32Array(N);
    for (let y = 0; y < n; y++) { let v = 0; for (let x = 0, i = y * n; x < n; x++, i++) { const z = (bytes[i] << 8) | bytes[N + i]; v = (v + ((z >>> 1) ^ -(z & 1))) & 65535; h[i] = m.min + v * k; } }
    const M = this.M;
    if (n === M) this.cpu[l] = h; else { const c = new Float32Array(M * M); for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = 2 * y * n + 2 * x; c[y * M + x] = Math.max(h[i], h[i + 1], h[i + n], h[i + n + 1]); } this.cpu[l] = c; }
    if (this.lite && n > this.N) { const c = new Float32Array(this.N * this.N); for (let y = 0; y < this.N; y++) for (let x = 0; x < this.N; x++) { const i = 2 * y * n + 2 * x; c[y * this.N + x] = (h[i] + h[i + 1] + h[i + n] + h[i + n + 1]) / 4; } h = c; n = this.N; }
    const t = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType); t.internalFormat = 'R32F'; t.minFilter = t.magFilter = this.lite ? THREE.NearestFilter : THREE.LinearFilter; t.needsUpdate = true;
    const copy = new FullscreenPass(passMaterial(`precision highp float;precision highp sampler2D;in vec2 vUv;uniform sampler2D t;uniform float n,same;out vec4 o;
      vec4 w4(float v){vec4 n=vec4(1.,2.,3.,4.)-v;vec4 s=n*n*n;float x=s.x,y=s.y-4.*s.x,z=s.z-4.*s.y+6.*s.x,w=6.-x-y-z;return vec4(x,y,z,w)/6.;}
      void main(){ if(same>.5){o=vec4(texelFetch(t,ivec2(gl_FragCoord.xy),0).r);return;}
        vec2 p=vUv*n-.5,f=fract(p);p-=f;vec4 X=w4(f.x),Y=w4(f.y);vec4 c=p.xxyy+vec2(-.5,1.5).xyxy;vec4 s=vec4(X.xz+X.yw,Y.xz+Y.yw);vec4 q=(c+vec4(X.yw,Y.yw)/s)/n;
        float a=s.x/(s.x+s.y),b=s.z/(s.z+s.w);
        o=vec4(mix(mix(texture(t,q.yw).r,texture(t,q.xw).r,a),mix(texture(t,q.yz).r,texture(t,q.xz).r,a),b)); }`, { t: { value: t }, n: { value: n }, same: { value: n === this.N ? 1 : 0 } }));
    copy.render(this.r, this.height2D, l); t.dispose(); copy.material.dispose();
    await this.bakeNormals(l); shared.uMaxLevel.value = l; this.levelsReady = l + 1;
  }
  /** normals + horizon-based sky visibility, computed in tiles so the GPU never stalls long enough to trip a watchdog */
  private async bakeNormals(l: number) {
    const mat = passMaterial(`precision highp float;precision highp int;\n#include <pat_common>\n#include <pat_terrain>\n${gen}`, { ...shared, uL: { value: l } });
    const p = new FullscreenPass(mat), rt = this.normalRT, N = this.N, T = 1024; rt.scissorTest = true; const save = shared.uMaxLevel.value; shared.uMaxLevel.value = l;
    for (let y = 0; y < N; y += T) { for (let x = 0; x < N; x += T) { rt.scissor.set(x, y, T, T); p.render(this.r, rt, l); } this.r.getContext().flush(); await new Promise((k) => setTimeout(k)); }
    rt.scissorTest = false; rt.scissor.set(0, 0, N, N); shared.uMaxLevel.value = save; mat.dispose(); this.r.setRenderTarget(null);
    const gl = this.r.getContext() as WebGL2RenderingContext, tex = (this.r.properties.get(rt.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
    this.r.state.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.r.state.unbindTexture();
  }
  private async loadCover(tick: (n: number) => void) {
    const [far, mid] = await Promise.all(['far', 'mid'].map(async (n) => new Uint8Array(await gunzip(`${this.cfg.dataPath}/cover_${n}.bin.gz`, tick))));
    this.coverData = [far, mid]; const d = new Uint8Array(far.length * 2); d.set(far); d.set(mid, far.length); this.cover = this.arrayTex(d, 2048, false);
  }
  private async loadSat() {
    const n = 2048, d = new Uint8Array(n * n * 8), c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true })!;
    for (const [i, k] of ['far', 'mid'].entries()) { const b = await createImageBitmap(await (await fetch(`${this.cfg.dataPath}/sat_${k}.webp`)).blob(), { colorSpaceConversion: 'none' }); g.drawImage(b, 0, 0); d.set(g.getImageData(0, 0, n, n).data, i * n * n * 4); b.close(); }
    this.sat = this.arrayTex(d, n, true);
  }
  private arrayTex(d: Uint8Array<ArrayBuffer>, n: number, srgb: boolean) { const t = new THREE.DataArrayTexture(d, n, n, 2); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; }
  private sampleLevel(l: number, x: number, z: number) {
    const L = this.cfg.levels[l], M = this.M, a = this.cpu[l]!; const u = Math.min(Math.max(((x - L.cx) / L.size + .5) * M - .5, 0), M - 1.001), v = Math.min(Math.max(((z - L.cz) / L.size + .5) * M - .5, 0), M - 1.001);
    const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * M + i; return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + M] * (1 - f) + a[k + M + 1] * f) * g;
  }
  height(x: number, z: number): number {
    for (let l = 2; l > 0; l--) { const L = this.cfg.levels[l]; if (this.cpu[l] && Math.max(Math.abs(x - L.cx), Math.abs(z - L.cz)) < L.size * .465) return this.sampleLevel(l, x, z); }
    return this.cpu[0] ? this.sampleLevel(0, x, z) : 0;
  }
  normal(x: number, z: number, out: THREE.Vector3) { const e = 6; return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize(); }
  raycast(o: THREE.Vector3, d: THREE.Vector3, max = 60000): number {
    let t = 0, p = 0; for (let i = 0; i < 1200 && t < max; i++) { const y = o.y + d.y * t; if (y > 3700 && d.y >= 0) return -1; const g = y - this.height(o.x + d.x * t, o.z + d.z * t); if (g < 0) { let a = p, b = t; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (o.y + d.y * m < this.height(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return b; } p = t; t += Math.max(3, g * .3, t * .0015); }
    return -1;
  }
  /** min/max height over a square, from the CPU copy (coarse sampling), used for culling */
  cpuLevel(l: number) { return this.cpu[l]; }
}
