import * as THREE from 'three';
import type { FrameContext } from '../core/types';
import { FullscreenPass, passMaterial } from '../core/shaders';
import taa from './taa.glsl?raw';
import tone from './tonemap.glsl?raw';
const HDR = { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;
const H = `precision highp float;precision highp sampler2D;in vec2 vUv;layout(location=0) out vec4 o;\n`;
/** Temporal anti-aliasing with upsampling, eye adaptation, bloom, filmic tone mapping and grading. */
export class PostPipeline {
  private hist: THREE.WebGLRenderTarget[]; private bloom: THREE.WebGLRenderTarget[] = []; private lum: THREE.WebGLRenderTarget; private ad: THREE.WebGLRenderTarget[]; private flip = 0; private valid = false;
  private taa: FullscreenPass; private down: FullscreenPass; private up: FullscreenPass; private lumP: FullscreenPass; private adP: FullscreenPass; private tone: FullscreenPass; private copy: FullscreenPass; private w = 0; private h = 0;
  fade = 0; vignette = 1; /** 0..1 split-tone strength */ cool = 0; /** 0..1 blue-hour grade */ twilight = 0;
  /** how fast the exposure follows the light, per second */ eyeSpeed = 1.6;
  constructor() {
    const T = () => ({ value: null as THREE.Texture | null }), V2 = () => ({ value: new THREE.Vector2() });
    this.hist = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, HDR)); this.ad = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...HDR, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.lum = new THREE.WebGLRenderTarget(128, 64, { ...HDR, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.taa = new FullscreenPass(passMaterial(taa, { tCur: T(), tHist: T(), tDist: T(), uIn: V2(), uOut: V2(), uJit: V2(), uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uValid: { value: 0 } }));
    this.down = new FullscreenPass(passMaterial(H + `uniform sampler2D t;uniform vec2 px;uniform float first;vec3 S(vec2 d){vec3 c=min(texture(t,vUv+d*px).rgb,vec3(4e3));return c;}float K(vec3 c){return first>.5?1./(1.+dot(c,vec3(.3))):1.;}
      void main(){vec3 a=S(vec2(-1,-1)),b=S(vec2(1,-1)),c=S(vec2(-1,1)),d=S(vec2(1,1)),e=S(vec2(0));float A=K(a),B=K(b),C=K(c),D=K(d),E=K(e)*4.;o=vec4((a*A+b*B+c*C+d*D+e*E)/(A+B+C+D+E),1.);}`, { t: T(), px: V2(), first: { value: 0 } }));
    this.up = new FullscreenPass(passMaterial(H + `uniform sampler2D t,b;uniform vec2 px;void main(){vec3 c=texture(t,vUv).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;c+=texture(t,vUv+d*px).rgb+2.*texture(t,vUv+(i<2?vec2(d.x,0)*float(1-i*2>0?1:-1):vec2(0,d.y)*float(i==2?-1:1))*px).rgb;}o=vec4(c/16.*.72+texture(b,vUv).rgb*.5,1.);}`, { t: T(), b: T(), px: V2() }));
    this.lumP = new FullscreenPass(passMaterial(H + `uniform sampler2D t;void main(){vec3 c=texture(t,vUv).rgb;float l=dot(c,vec3(.2126,.7152,.0722));float w=exp(-3.*dot(vUv-vec2(.5,.46),vUv-vec2(.5,.46)));o=vec4(log2(clamp(l,1e-6,40.))*w,w,0,1);}`, { t: T() }));
    this.adP = new FullscreenPass(passMaterial(H + `uniform sampler2D t,p;uniform float k;void main(){vec2 a=textureLod(t,vec2(.5),7.).rg;float l=a.x/a.y;float q=texelFetch(p,ivec2(0),0).r;o=vec4(k>=1.?l:mix(q,l,k));}`, { t: T(), p: T(), k: { value: 1 } }));
    this.tone = new FullscreenPass(passMaterial(tone, { t: T(), tBloom: T(), tAd: T(), uExp: { value: 0 }, uFade: { value: 0 }, uFrameN: { value: 0 }, uPx: V2(), uVig: { value: 1 }, uCool: { value: 0 }, uTwi: { value: 0 } }));
    this.copy = new FullscreenPass(passMaterial(H + `uniform sampler2D t;void main(){o=texture(t,vUv);}`, { t: T() }));
  }
  resize(w: number, h: number) { if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.hist.forEach((t) => t.setSize(w, h)); this.valid = false; this.bloom.forEach((b) => b.dispose()); this.bloom = []; for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && b > 8; i++, a >>= 1, b >>= 1) this.bloom.push(new THREE.WebGLRenderTarget(a, b, { ...HDR })); }
  reset() { this.valid = false; }
  render(ctx: FrameContext, color: THREE.Texture, dist: THREE.Texture, iw: number, ih: number, jit: THREE.Vector2, invVP: THREE.Matrix4, prevVP: THREE.Matrix4, exposure: number) {
    const r = ctx.renderer, u = this.taa.material.uniforms, a = this.hist[this.flip], b = this.hist[1 - this.flip]; this.flip = 1 - this.flip;
    u.tCur.value = color; u.tHist.value = a.texture; u.tDist.value = dist; u.uIn.value.set(iw, ih); u.uOut.value.set(this.w, this.h); u.uJit.value.copy(jit); u.uInvVP.value.copy(invVP); u.uPrevVP.value.copy(prevVP); u.uCam.value.copy(ctx.camera.position); u.uValid.value = this.valid ? 1 : 0; this.taa.render(r, b);
    this.lumP.material.uniforms.t.value = b.texture; this.lumP.render(r, this.lum); const A = this.adP.material.uniforms; A.t.value = this.lum.texture; A.p.value = this.ad[0].texture; A.k.value = this.valid ? 1 - Math.exp(-ctx.dt * this.eyeSpeed) : 1; this.adP.render(r, this.ad[1]); this.ad.reverse(); this.valid = true;
    const D = this.down.material.uniforms; let src: THREE.WebGLRenderTarget = b; this.bloom.forEach((t, i) => { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.down.render(r, t); src = t; });
    // upsample chain writes into scratch history-free targets by reading the smaller mip and the same-size mip (copied through blending)
    const U = this.up.material.uniforms; for (let i = this.bloom.length - 2; i >= 0; i--) { const s = this.bloom[i + 1], t = this.bloom[i]; U.t.value = s.texture; U.b.value = null; U.px.value.set(1 / s.width, 1 / s.height); this.up.material.blending = THREE.CustomBlending; this.up.material.blendSrc = THREE.OneFactor; this.up.material.blendDst = THREE.ConstantColorFactor; this.up.material.blendColor.setScalar(.5); this.up.render(r, t); }
    const t = this.tone.material.uniforms; t.t.value = b.texture; t.tBloom.value = this.bloom[0].texture; t.tAd.value = this.ad[0].texture; t.uExp.value = exposure; t.uFade.value = this.fade; t.uFrameN.value = ctx.frame % 1024; t.uPx.value.set(1 / this.w, 1 / this.h); t.uVig.value = this.vignette; t.uCool.value = this.cool; t.uTwi.value = this.twilight; this.tone.render(r, null);
  }
}
