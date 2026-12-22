import * as THREE from 'three';
import { shared } from '../core/shared';
import { FullscreenPass, passMaterial } from '../core/shaders';
import type { FrameContext } from '../core/types';
import type { Atmosphere } from './Atmosphere';
import src from './volumetric.glsl?raw';

/** Sky, aerial perspective, valley mist and clouds over an opaque HDR image. */
export class VolumetricPass {
  private march; private temporal; private composite; private envPass;
  private cur: THREE.WebGLRenderTarget; private hist: THREE.WebGLRenderTarget[]; private flip = 0; private reset = 2; private envTile = 0;
  private u;
  constructor(private atmosphere: Atmosphere) {
    const a = atmosphere, base = { ...shared, ...a.uniforms, ...a.cloudUniforms }, tex = () => ({ value: null as THREE.Texture | null });
    const low = () => { const t = new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); t.textures[1].format = THREE.RGFormat; return t; };
    this.cur = low(); this.hist = [low(), low()];
    this.u = { uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() }, uFullSize: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, uMist: { value: new THREE.Vector4() }, uCloudSteps: { value: 64 }, uFogSteps: { value: 24 }, uReset: { value: 1 }, uPixel: { value: .001 },
      tDist: tex(), tColor: tex(), tCur: { value: this.cur.textures[0] }, tCurD: { value: this.cur.textures[1] }, tHist: tex(), tHistD: tex(), tVol: tex(), tVolD: tex() };
    this.march = new FullscreenPass(passMaterial(src, { ...base, ...this.u }, { PASS_MARCH: 1 }));
    this.temporal = new FullscreenPass(passMaterial(src, { ...shared, ...this.u }, { PASS_TEMPORAL: 1 }));
    this.composite = new FullscreenPass(passMaterial(src, { ...base, ...a.skyUniforms, ...this.u }, { PASS_COMPOSITE: 1 }));
    const em = passMaterial(src, base, { PASS_ENV: 1 }); em.blending = THREE.CustomBlending; em.blendSrc = THREE.ConstantAlphaFactor; em.blendDst = THREE.OneMinusConstantAlphaFactor; em.blendEquation = THREE.AddEquation; em.blendAlpha = 1; em.transparent = true;
    this.envPass = new FullscreenPass(em);
  }
  /** call after a teleport or any other discontinuity */
  resetHistory() { this.reset = 2; }
  render(ctx: FrameContext, colorTex: THREE.Texture, distTex: THREE.Texture, invViewProj: THREE.Matrix4, prevViewProj: THREE.Matrix4, target: THREE.WebGLRenderTarget) {
    const r = ctx.renderer, u = this.u, q = ctx.quality, W = target.width, H = target.height, w = Math.max(2, Math.round(W * q.cloudResolution)), h = Math.max(2, Math.round(H * q.cloudResolution));
    if (w !== this.cur.width || h !== this.cur.height) { [this.cur, ...this.hist].forEach(t => t.setSize(w, h)); this.reset = 2; }
    const ac = r.autoClear; r.autoClear = false; const o = this.atmosphere.options, f = Math.min(Math.max(ctx.env.fogDensity, 0), 1);
    u.uInvVP.value.copy(invViewProj); u.uPrevVP.value.copy(prevViewProj); u.uVP.value.copy(invViewProj).invert(); u.uFullSize.value.set(W, H); u.uSize.value.set(w, h); u.uCloudSteps.value = q.cloudSteps; u.uFogSteps.value = q.fogSteps; u.uReset.value = this.reset > 0 ? 1 : 0; if (this.reset) this.reset--;
    u.uMist.value.set(f < .005 ? 0 : .0021 * Math.pow(f, 1.6), o.mistAltitude + 350 * f, o.mistScaleHeight * (.6 + .8 * f), o.mistAltitude + 350 * f + o.mistScaleHeight * (.6 + .8 * f) * 4);
    u.uPixel.value = 2 * Math.tan(ctx.camera.fov * Math.PI / 360) / H; u.tColor.value = colorTex; u.tDist.value = distTex;
    /* one 64 px tile of the reflection sky per frame; full strength on the first round */
    const i = this.envTile++, e = this.atmosphere.cloudEnv, m = this.envPass.material; m.blendAlpha = i < 16 ? 1 : .3; e.scissorTest = true; e.scissor.set((i * 5 % 16 % 4) * 64, ((i * 5 % 16) >> 2) * 64, 64, 64); this.envPass.render(r, e);
    this.march.render(r, this.cur);
    const a = this.hist[this.flip], b = this.hist[1 - this.flip]; this.flip = 1 - this.flip; u.tHist.value = a.textures[0]; u.tHistD.value = a.textures[1]; this.temporal.render(r, b);
    u.tVol.value = b.textures[0]; u.tVolD.value = b.textures[1]; this.composite.render(r, target); r.autoClear = ac;
  }
  dispose() { [this.cur, ...this.hist].forEach(t => t.dispose()); [this.march, this.temporal, this.composite, this.envPass].forEach(p => p.material.dispose()); }
}
