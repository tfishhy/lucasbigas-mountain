import * as THREE from 'three';
import surface from './surface.glsl?raw';
import { registerChunk } from '../core/shaders';
registerChunk('pat_surface', surface);

export interface GraniteBody { /** axis of the intrusion in plan, world metres */ x0: number; z0: number; x1: number; z1: number; radius: number }
export interface TerrainMaterialOptions {
  /** where bedrock is pale granite; everywhere else it is darker country rock (max 4) */ granite?: GraniteBody[];
  /** elevation above which rime plasters steep faces */ rimeAltitude?: number;
  textureBase?: string; anisotropy?: number;
}
/** The two texture arrays and uniforms behind `#include <pat_surface>`. Usable from vertex and fragment shaders. */
export class TerrainMaterials {
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(private opts: TerrainMaterialOptions = {}) {
    const g = opts.granite ?? [];
    this.uniforms = {
      tMatAlbedo: { value: null }, tMatNormal: { value: null },
      uSfGranite: { value: [0, 1, 2, 3].map(i => g[i] ? new THREE.Vector4(g[i].x0, g[i].z0, g[i].x1, g[i].z1) : new THREE.Vector4()) },
      uSfGraniteR: { value: new THREE.Vector4(...[0, 1, 2, 3].map(i => g[i]?.radius ?? 0)) },
      uSfTune: { value: new THREE.Vector4(1, 1, 0.3, opts.rimeAltitude ?? 2850) },
    };
  }
  async load(renderer: THREE.WebGLRenderer): Promise<void> {
    const base = this.opts.textureBase ?? `${import.meta.env.BASE_URL}textures/`; const bptc = renderer.extensions.has('EXT_texture_compression_bptc');
    const get = (n: string, srgb: boolean) => bptc ? loadPtex(`${base}${n}.ptex`, srgb) : loadStacked(`${base}${n}_512.webp`, srgb);
    const [a, n] = await Promise.all([get('terrain_albedo', true), get('terrain_normal', false)]);
    for (const t of [a, n]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = Math.min(this.opts.anisotropy ?? 8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; renderer.initTexture(t);
    }
    this.uniforms.tMatAlbedo.value = a; this.uniforms.tMatNormal.value = n;
  }
  setAnisotropy(v: number) { for (const k of ['tMatAlbedo', 'tMatNormal']) { const t = this.uniforms[k].value as THREE.Texture | null; if (t && t.anisotropy !== v) { t.anisotropy = v; t.needsUpdate = true; } } }
  dispose() { for (const k of ['tMatAlbedo', 'tMatNormal']) { (this.uniforms[k].value as THREE.Texture | null)?.dispose(); this.uniforms[k].value = null; } }
}

async function loadPtex(url: string, srgb: boolean): Promise<THREE.Texture> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const buf = await r.arrayBuffer(); const h = new Uint32Array(buf, 0, 8);
  if (h[0] !== 0x31585450) throw new Error(`${url} is not a PTX1 file`);
  const [, w, ht, layers, mips] = h; let off = 32; const levels: { data: Uint8Array; width: number; height: number }[] = [];
  for (let m = 0; m < mips; m++) {
    const mw = Math.max(1, w >> m), mh = Math.max(1, ht >> m), size = ((mw + 3) >> 2) * ((mh + 3) >> 2) * 16 * layers;
    levels.push({ data: new Uint8Array(buf, off, size), width: mw, height: mh }); off += size;
  }
  const t = new THREE.CompressedArrayTexture(levels as unknown as THREE.CompressedTextureMipmap[], w, ht, layers, THREE.RGBA_BPTC_Format, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
}
/** Fallback for GPUs without BC7: 512 px, uncompressed on the GPU (~28 MB for both arrays). */
async function loadStacked(url: string, srgb: boolean): Promise<THREE.Texture> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const n = bmp.width / 2, layers = bmp.height / n;
  const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(bmp, 0, 0); bmp.close();
  const px = c.getImageData(0, 0, n * 2, n * layers).data, out = new Uint8Array(n * n * layers * 4);
  for (let y = 0, o = 0; y < n * layers; y++) for (let x = 0; x < n; x++, o += 4) { const i = (y * n * 2 + x) * 4; out[o] = px[i]; out[o + 1] = px[i + 1]; out[o + 2] = px[i + 2]; out[o + 3] = px[i + n * 4]; }
  const t = new THREE.DataArrayTexture(out, n, n, layers); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.generateMipmaps = true;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
}
