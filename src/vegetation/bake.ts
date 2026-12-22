import * as THREE from 'three';
import { FullscreenPass, passMaterial } from '../core/shaders';
import type { TreeMesh } from './treeGen';
/** Multi-view impostors: N x N hemi-octahedral orthographic views per variant, 4x4 supersampled, premultiplied by coverage. */
export const VIEWS = 9, COLS = 32, ROWS = 16;
export interface ImpostorAtlas { target: THREE.WebGLRenderTarget; frame: number; }
const VERT = `precision highp float; uniform mat4 viewMatrix, projectionMatrix; in vec3 position,normal; in vec2 uv; in vec4 aData; out vec2 vUv; out vec3 vN,vP; out vec4 vD;
void main(){ vUv=uv; vN=normal; vP=position; vD=aData; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const FRAG = `precision highp float; precision highp sampler2D;
#include <pat_common>
#include <pat_veg_bark>
uniform sampler2D tVegAtlas; uniform vec3 uDir; uniform vec2 uFrameSize; in vec2 vUv; in vec3 vN,vP; in vec4 vD; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec3 N=normalize(vN); float bark=0.,tone; if(vD.w>.75){ bark=1.; tone=vegBarkTone(vP,vUv,100.,N); } else { vec4 t=texture(tVegAtlas,vUv); if(t.a<.5) discard; tone=t.r; if(vD.w>.25){bark=1.;tone=.02+tone*1.6;} else { vec2 n=t.gb*2.-1.; N=normalize(N+vec3(n.x,0.,n.y)*.75); bark=(1.-smoothstep(.16,.28,tone))*.6; } }
 o0=vec4(clamp(tone,0.,1.),vD.z,bark,1.); o1=vec4(N*.5+.5,clamp(dot(vP-vec3(0,uFrameSize.y,0),uDir)/uFrameSize.x*.5+.5,0.,1.)); }`;
const DOWN = `precision highp float; uniform sampler2D tA,tB; uniform vec4 uRect; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ ivec2 p=(ivec2(gl_FragCoord.xy)-ivec2(uRect.xy))*4; vec4 a=vec4(0),b=vec4(0); for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec4 s=texelFetch(tA,p+ivec2(x,y),0); a+=vec4(s.rgb*s.a,s.a); b+=texelFetch(tB,p+ivec2(x,y),0)*s.a; } o0=a/16.; o1=b/16.; }`;
export function frameDir(i: number, j: number, out: THREE.Vector3) { const ex = i / (VIEWS - 1) * 2 - 1, ez = j / (VIEWS - 1) * 2 - 1, x = (ex + ez) / 2, z = (ex - ez) / 2; return out.set(x, 1 - Math.abs(x) - Math.abs(z), z).normalize(); }
export function bakeImpostors(r: THREE.WebGLRenderer, trees: TreeMesh[], uniforms: Record<string, THREE.IUniform>, vars: THREE.Vector4[], frame: number, atlas: THREE.IUniform): ImpostorAtlas {
  const opt = { count: 2, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace } as const;
  const big = new THREE.WebGLRenderTarget(frame * 4, frame * 4, { ...opt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
  const target = new THREE.WebGLRenderTarget(COLS * frame, ROWS * frame, { ...opt, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  const dir = new THREE.Vector3(), size = new THREE.Vector2();
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...uniforms, tVegAtlas: atlas, uDir: { value: dir }, uFrameSize: { value: size } } });
  const down = passMaterial(DOWN, { tA: { value: big.textures[0] }, tB: { value: big.textures[1] }, uRect: { value: new THREE.Vector4() } }), pass = new FullscreenPass(down);
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(trees[0].geometry, mat), cam = new THREE.OrthographicCamera(); mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = true;
  const old = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0, 0); r.autoClear = false;
  target.scissorTest = true; const right = new THREE.Vector3(), up = new THREE.Vector3(), m = new THREE.Matrix4();
  const total = trees.length * VIEWS * VIEWS;
  for (let k = 0; k < total; k++) {
    const v = Math.floor(k / (VIEWS * VIEWS)), q = k % (VIEWS * VIEWS), V = vars[v]; frameDir(q % VIEWS, Math.floor(q / VIEWS), dir);
    if (dir.y > .9999) right.set(1, 0, 0); else right.set(dir.z, 0, -dir.x).normalize(); up.crossVectors(dir, right);
    mesh.geometry = trees[v].geometry; size.set(V.x, V.y); m.makeBasis(right, up, dir); cam.quaternion.setFromRotationMatrix(m); cam.position.set(0, V.y, 0).addScaledVector(dir, 60);
    cam.left = -V.x; cam.right = V.x; cam.top = V.x; cam.bottom = -V.x; cam.near = 1; cam.far = 120; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    r.setRenderTarget(big); r.clear(); r.render(scene, cam);
    const x = (k % COLS) * frame, y = Math.floor(k / COLS) * frame; target.viewport.set(x, y, frame, frame); target.scissor.set(x, y, frame, frame); (down.uniforms.uRect.value as THREE.Vector4).set(x, y, frame, frame); down.uniformsNeedUpdate = true;
    if (k === total - 1) for (const t of target.textures) t.generateMipmaps = true; // three builds the chain when this last render ends
    pass.render(r, target);
  }
  r.setRenderTarget(old); r.autoClear = ac; r.setClearColor(cc, ca); mat.dispose(); down.dispose(); big.dispose(); return { target, frame };
}
