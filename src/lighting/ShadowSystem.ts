import * as THREE from 'three';
import type { FrameContext, System } from '../core/types';
import { FullscreenPass, passMaterial } from '../core/shaders';
import { shared } from '../core/shared';

/** side of the turned grid relative to the level (covers its corners) and its resolution */
const TURN = 1.4, WORK = 1.375, work = (n: number) => Math.round(n * WORK);
/**
 * Cascaded "shadow height" maps for a heightfield. For every column we store how high the shadow of the terrain
 * reaches (a pair, for the two edges of the sun disc, which gives physically growing penumbrae). max-propagation with
 * doubling steps covers any shadow length in log2(N) passes, so 30 km dawn shadows cost the same as noon ones.
 * The propagation runs on a grid turned towards the sun: every hop is a whole texel, nothing is interpolated on the way.
 */
export class ShadowSystem implements System {
  readonly target: THREE.WebGLArrayRenderTarget; private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private size = 0;
  private first: FullscreenPass; private step: FullscreenPass; private out: FullscreenPass; private last = new THREE.Vector3(); private queue: number[] = [0, 1, 2]; private work = new THREE.Vector3();
  private u = { t: { value: null as THREE.Texture | null }, uL: { value: 0 }, uOff: { value: 0 }, uTan: { value: new THREE.Vector2() }, uDirXZ: { value: new THREE.Vector2() }, uN: { value: 0 } };
  constructor(size: number) {
    const head = `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;in vec2 vUv;\n#include <pat_common>\n#include <pat_terrain>\nuniform sampler2D t;uniform highp sampler2DArray tShadow;uniform int uL;uniform float uOff,uN;uniform vec2 uTan,uDirXZ;layout(location=0) out vec4 o;
      vec2 coarse(vec2 xz){ if(uL==0) return vec2(-1e3); vec2 u=levelUv(xz,uL-1); if(min(u.x,u.y)<0.||max(u.x,u.y)>1.){ if(uL==1) return vec2(-1e3); u=levelUv(xz,0); return textureLod(tShadow,vec3(u,0.),0.).rg*1000.;} return textureLod(tShadow,vec3(u,float(uL-1)),0.).rg*1000.; }
      /* turned grid: +x of the texture points at the sun */
      vec2 toXZ(vec2 u){vec2 q=(u-.5)*uLevels[uL].z*TURN; return uLevels[uL].xy+uDirXZ*q.x+vec2(-uDirXZ.y,uDirXZ.x)*q.y;}
      vec2 toTurn(vec2 xz){vec2 q=xz-uLevels[uL].xy; return vec2(dot(q,uDirXZ),dot(q,vec2(-uDirXZ.y,uDirXZ.x)))/(uLevels[uL].z*TURN)+.5;}\n`;
    const uni = { ...shared, ...this.u } as Record<string, THREE.IUniform>, def = { TURN: TURN.toFixed(3) };
    this.first = new FullscreenPass(passMaterial(head + `void main(){ float d=uLevels[uL].z*TURN/uN; vec2 xz=toXZ(vUv+vec2(1./uN,0.)),u=levelUv(xz,uL); float h=min(u.x,u.y)>0.&&max(u.x,u.y)<1.?heightTap(vec3(u,float(uL))):uL==0?-1e3:heightTap(vec3(clamp(levelUv(xz,uL-1),0.,1.),float(uL-1))); o=vec4(vec2(h)-uTan*d,0.,1.); }`, uni, def));
    this.step = new FullscreenPass(passMaterial(head + `void main(){ ivec2 p=ivec2(gl_FragCoord.xy),q=p+ivec2(int(uOff),0); float d=uOff*uLevels[uL].z*TURN/uN; vec2 s=q.x>=int(uN)?coarse(toXZ((vec2(q)+.5)/uN)):texelFetch(t,q,0).rg; o=vec4(max(texelFetch(t,p,0).rg,s-uTan*d),0.,1.); }`, uni, def));
    this.out = new FullscreenPass(passMaterial(head + `void main(){ vec2 p=toTurn(uLevels[uL].xy+(vUv-.5)*uLevels[uL].z)*uN-.5,f=fract(p); ivec2 a=ivec2(floor(p)),e=ivec2(1,0); vec2 v=mix(mix(texelFetch(t,a,0).rg,texelFetch(t,a+e,0).rg,f.x),mix(texelFetch(t,a+e.yx,0).rg,texelFetch(t,a+1,0).rg,f.x),f.y); o=vec4(v/1000.,0.,1.); }`, uni, def));
    this.target = new THREE.WebGLArrayRenderTarget(size, size, 3, { format: THREE.RGFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const o = { format: THREE.RGFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false } as const;
    const w = work(size); this.a = new THREE.WebGLRenderTarget(w, w, o); this.b = new THREE.WebGLRenderTarget(w, w, o); this.size = size; this.u.uN.value = w; shared.tShadow.value = this.target.texture;
  }
  invalidate() { this.queue = [0, 1, 2]; }
  setSize(n: number) { if (n === this.size) return; this.size = n; const w = work(n); this.u.uN.value = w; this.target.setSize(n, n, 3); this.a.setSize(w, w); this.b.setSize(w, w); this.invalidate(); }
  update(ctx: FrameContext) {
    this.setSize(ctx.quality.shadowSize); const d = shared.uKeyDir.value;
    if (this.last.angleTo(d) > .0012 && this.queue.length === 0) this.queue.push(0, 1, 2);
    if (this.queue[0] === 0 || this.queue.length === 3) { this.work.copy(d); this.last.copy(d); }
    const n = ctx.frame < 4 ? 3 : 1; for (let i = 0; i < n && this.queue.length; i++) this.render(ctx.renderer, this.queue.shift()!);
  }
  private render(r: THREE.WebGLRenderer, l: number) {
    const d = this.work, h = Math.hypot(d.x, d.z) || 1e-4, alt = Math.atan2(d.y, h), soft = .0062, u = this.u; if (alt < -.03) { /* key light below the horizon: fades out anyway */ }
    u.uL.value = l; u.uDirXZ.value.set(d.x / h, d.z / h); u.uTan.value.set(Math.tan(Math.max(alt + soft, -.02)), Math.tan(Math.max(alt - soft, -.03)));
    this.first.render(r, this.a); let s = this.a, t = this.b;
    for (let o = 1; o < u.uN.value; o *= 2) { u.t.value = s.texture; u.uOff.value = o; this.step.render(r, t); const q = s; s = t; t = q; }
    u.t.value = s.texture; shared.tShadow.value = null; this.out.render(r, this.target, l); shared.tShadow.value = this.target.texture;
  }
  dispose() { this.target.dispose(); this.a.dispose(); this.b.dispose(); }
}
