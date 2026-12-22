// Stand-alone camera test bench. ?dem=1 uses data/raw/alos_10m.npy (10 m, +-10 km) instead of the procedural terrain.
import * as THREE from 'three';
import type { Poi, TerrainQuery } from '../src/core/types';
import { CameraDirector, utmConvergence } from '../src/camera/CameraDirector';
import { FITZROY_SHOTS } from '../src/camera/shots';
import { PathTable, compileShot, groundMax } from '../src/camera/paths';

const q = new URLSearchParams(location.search);
class Terrain implements TerrainQuery {
  constructor(readonly height: (x: number, z: number) => number) { }
  normal(x: number, z: number, o: THREE.Vector3) { return o.set(this.height(x - 5, z) - this.height(x + 5, z), 10, this.height(x, z - 5) - this.height(x, z + 5)).normalize(); }
  raycast(o: THREE.Vector3, d: THREE.Vector3, max = 40000) {
    let t = 0, p = 0;
    while (t < max) { const g = o.y + d.y * t - this.height(o.x + d.x * t, o.z + d.z * t); if (g < 0) { let a = p, b = t; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.height(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return b; } p = t; t += Math.max(4, g * .25); if (o.y + d.y * t > 5000 && d.y > 0) return -1; }
    return -1;
  }
}
/** nasty on purpose: 80+ degree walls, spires, ridges, deep valleys */
const proc = (x: number, z: number) => {
  let h = 900 + 260 * Math.sin(x * .0011 + 1) * Math.cos(z * .0013) + 120 * Math.sin(x * .004 + z * .003) + 25 * Math.sin(x * .021) * Math.sin(z * .019);
  const spire = (cx: number, cz: number, H: number, r: number, w: number) => { const d = Math.hypot(x - cx, z - cz); h += H / (1 + Math.exp((d - r) / w)); };
  spire(0, 0, 1900, 480, 45); spire(0, 0, 500, 180, 30); spire(230, 690, 1500, 260, 35); spire(-4070, 2240, 1900, 200, 25); spire(-4000, 3000, 1500, 220, 25); spire(2400, -1500, 900, 700, 60);
  return h;
};
async function dem() {
  const b = await (await fetch('/data/raw/alos_10m.npy')).arrayBuffer(), n = 2000, a = new Float32Array(b, b.byteLength - n * n * 4);
  return (x: number, z: number) => { const u = Math.min(n - 1.001, Math.max(0, (x + 10000) / 10 - .5)), v = Math.min(n - 1.001, Math.max(0, (z + 10000) / 10 - .5)), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * n + i; return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + n] * (1 - f) + a[k + n + 1] * f) * g; };
}
const terrain = new Terrain(q.has('dem') ? await dem() : proc);
const top = (x: number, z: number) => terrain.height(x, z);
const poi = (id: string, name: string, kind: Poi['kind'], x: number, z: number): Poi => ({ id, name, kind, x, z, y: top(x, z) });
const pois: Poi[] = [poi('fitzroy', 'Fitz Roy', 'peak', 0, 0), poi('poincenot', 'Poincenot', 'peak', 230, 690), poi('torre', 'Cerro Torre', 'peak', -4070, 2240), poi('l3', 'Laguna de los Tres', 'lake', 4100, 1100), poi('mirador', 'Mirador', 'viewpoint', 4450, 1140), poi('gt', 'Glaciar Torre', 'glacier', -700, 4300)];

// ---------------------------------------------------------------- deterministic simulation
const fails: string[] = []; const info: Record<string, unknown> = {};
const ok = (c: boolean, m: string) => { if (!c && fails.length < 60) fails.push(m); };
class Sim {
  dom = document.createElement('div'); cam = new THREE.PerspectiveCamera(50, 16 / 9, 1, 60000); d: CameraDirector; clock = 1000; cut = 0; worst = { step: 0, ang: 0, acc: 0, clear: 1e9, near: 1e9, roll: 0 };
  private p = new THREE.Vector3(); private qv = new THREE.Quaternion(); private lp = new THREE.Vector3(); private lq = new THREE.Quaternion(); private lv = new THREE.Vector3(); private v = new THREE.Vector3(); private c = new THREE.Vector3(); private first = true;
  constructor(readonly fps: number, readonly label: string) {
    this.dom.style.cssText = 'position:fixed;left:0;top:0;width:1600px;height:900px;visibility:hidden'; document.body.append(this.dom);
    this.d = new CameraDirector(this.cam, this.dom, terrain, pois); this.d.onCut = a => { this.cut = a; }; this.d.pointerLock = false;
  }
  run(sec: number, during?: (t: number) => void) { const n = Math.round(sec * this.fps); for (let i = 0; i < n; i++) { during?.(i / this.fps); this.step(); } return this; }
  step() {
    const dt = 1 / this.fps; this.clock += dt * 1000; const wasCut = this.cut >= 1, shot = this.d.state.shotId; this.d.update(dt, 50); const { cam, p, qv, lp, lq, v, lv } = this, L = `${this.label}@${this.fps} t=${((this.clock - 1000) / 1000).toFixed(2)} ${this.d.mode}${this.d.state.flying ? '*' : ''}`;
    p.copy(cam.position); qv.copy(cam.quaternion); ok([p.x, p.y, p.z, qv.x, qv.y, qv.z, qv.w, cam.fov, this.d.state.heading].every(Number.isFinite), 'NaN ' + L);
    const cl = p.y - top(p.x, p.z); this.worst.clear = Math.min(this.worst.clear, cl); ok(cl > 1.5, `below ground ${cl.toFixed(2)} ${L}`);
    cam.updateMatrixWorld(); for (const x of [-1, 1]) for (const y of [-1, 1]) { this.c.set(x, y, -1).unproject(cam); const g = this.c.y - top(this.c.x, this.c.z); this.worst.near = Math.min(this.worst.near, g); ok(g > 0, `near plane in ground ${g.toFixed(2)} ${L}`); }
    const right = this.c.set(1, 0, 0).applyQuaternion(qv).y; this.worst.roll = Math.max(this.worst.roll, Math.abs(right)); ok(Math.abs(right) < .15, `roll ${right.toFixed(3)} ${L}`);
    const cutFrame = wasCut || (shot !== this.d.state.shotId && this.cut >= 1);
    if (!this.first && !cutFrame) {
      v.subVectors(p, lp).divideScalar(dt); const sp = v.length(), ang = 2 * Math.acos(Math.min(1, Math.abs(qv.dot(lq)))) / dt, a = this.skip ? 0 : this.c.subVectors(v, lv).length();
      this.worst.step = Math.max(this.worst.step, sp); this.worst.ang = Math.max(this.worst.ang, ang); if (a > this.worst.acc) { this.worst.acc = a; info[`${this.label}@${this.fps} worst dv`] = `${a.toFixed(0)} m/s of ${sp.toFixed(0)} ${L}`; }
      // a discontinuity is a ONE-frame spike: much faster than both neighbours (a fast but smooth gesture is not)
      ok(!(this.s1 > 3 * Math.max(this.s2, sp) + 900), `position jump ${this.s1.toFixed(0)} m/s between ${this.s2.toFixed(0)} and ${sp.toFixed(0)} ${L}`); ok(!(this.a1 > 3 * Math.max(this.a2, ang) + .4), `orientation jump ${this.a1.toFixed(2)} between ${this.a2.toFixed(2)} and ${ang.toFixed(2)} rad/s ${L}`);
      // and nothing moves fast by itself: without a gesture in the last 2 s only planned flights and fly mode move the camera
      if (this.clock - this.lastEv > 2000) { ok(sp < 9000, `too fast unprompted ${sp.toFixed(0)} m/s ${L}`); ok(ang < 2.5, `too fast turn unprompted ${ang.toFixed(2)} ${L}`); }
      this.s2 = this.s1; this.a2 = this.a1; this.s1 = sp; this.a1 = ang; this.skip = false; lv.copy(v);
    } else { this.skip = true; this.s1 = this.s2 = this.a1 = this.a2 = 0; }
    this.first = false; lp.copy(p); lq.copy(qv);
  }
  skip = true; s1 = 0; s2 = 0; a1 = 0; a2 = 0; lastEv = 0;
  ev(type: string, x = 0, y = 0, o: Record<string, unknown> = {}) {
    const init = { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true, cancelable: true, ...o }; const e = type === 'wheel' ? new WheelEvent(type, init) : type.startsWith('pointer') ? new PointerEvent(type, init) : new MouseEvent(type, init);
    Object.defineProperty(e, 'timeStamp', { value: this.clock }); this.lastEv = this.clock; this.dom.dispatchEvent(e); return this;
  }
  key(code: string, down = true, t: EventTarget = window) { t.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true })); return this; }
  drag(x0: number, y0: number, x1: number, y1: number, sec: number, o: Record<string, unknown> = {}) { this.ev('pointerdown', x0, y0, o); this.run(sec, t => this.ev('pointermove', x0 + (x1 - x0) * t / sec, y0 + (y1 - y0) * t / sec, o)); this.ev('pointermove', x1, y1, o); return this.ev('pointerup', x1, y1, o); }
  end() { this.d.dispose(); this.dom.remove(); return { pos: this.cam.position.toArray(), quat: this.cam.quaternion.toArray(), worst: this.worst }; }
}
type Scenario = (s: Sim) => void;
const scenarios: Record<string, Scenario> = {
  orbit: s => { s.run(1).drag(800, 450, 1300, 300, .6).run(2).drag(800, 450, 700, 900, .8).run(2); for (let i = 0; i < 24; i++) s.ev('wheel', 0, 0, { deltaY: -120 }).run(.1); s.run(2).drag(800, 450, 100, 500, 1).run(3).drag(200, 450, 1500, 700, .5).run(3); for (let i = 0; i < 40; i++) s.ev('wheel', 0, 0, { deltaY: 200 }).run(.05); s.run(2); },
  pan: s => { s.run(.5).drag(800, 450, 1200, 200, 1, { button: 2 }).run(1).drag(800, 450, 300, 800, 1, { shiftKey: true }).run(2); ok(s.d.state.currentPoi === null, 'pan keeps poi'); },
  touch: s => { const b = { pointerId: 2, pointerType: 'touch' }, a = { pointerType: 'touch' }; s.ev('pointerdown', 700, 400, a).ev('pointerdown', 900, 400, b).run(1, t => { s.ev('pointermove', 700 - 200 * t, 400, a).ev('pointermove', 900 + 200 * t, 420, b); }).ev('pointermove', 500, 400, a).ev('pointermove', 1100, 420, b).ev('pointerup', 500, 400, a).run(.3).ev('pointermove', 1000, 420, b).ev('pointerup', 1000, 420, b).run(2); },
  dblclick: s => { s.run(.2).ev('dblclick', 800, 700).run(.4); ok(s.d.state.flying, 'dblclick did not fly'); s.run(8); const c = new THREE.Vector3(pois[0].x, pois[0].y, pois[0].z).project(s.cam); s.ev('dblclick', (c.x + 1) * 800, (1 - c.y) * 450).run(8); info['dbl poi@' + s.fps] = s.d.state.currentPoi; },
  pois: s => { for (const p of pois) { s.d.focusPoi(p.id); s.run(9); ok(!s.d.state.flying && s.d.state.currentPoi === p.id, 'poi ' + p.id); const c = new THREE.Vector3(p.x, p.y, p.z), dir = c.clone().sub(s.cam.position), L = dir.length(), h = terrain.raycast(s.cam.position, dir.normalize(), L); ok(h < 0 || h > L - 150, `poi ${p.id} hidden: hit ${h.toFixed(0)} of ${L.toFixed(0)}`); } },
  fly: s => { s.d.setMode('fly'); s.run(.5).key('KeyW').run(4); s.key('ShiftLeft').run(9).key('ShiftLeft', false).drag(800, 450, 1500, 470, .8).run(4).drag(800, 450, 100, 500, .4).run(3).key('KeyW', false).run(1.5); ok(s.d.state.velocity < .5, 'does not stop ' + s.d.state.velocity); },
  walls: s => { // full speed at every spire from many bearings
    for (let i = 0; i < 10; i++) { const a = i * .63, t = pois[i % 3], D = 2500; s.d.setMode('orbit', { reset: true }); s.run(.1); s.d.flyTo(new THREE.Vector3(t.x, t.y - 700, t.z), { distance: D, azimuth: a, pitch: .02 }); s.run(8.5); s.d.setMode('fly'); s.d.speed = 40 * 3 ** (i % 4); s.key('KeyW').key('ShiftLeft').run(7).key('KeyA').run(3).key('KeyW', false).key('KeyA', false).key('KeyQ').run(2).key('KeyQ', false).key('ShiftLeft', false).run(.6); } },
  modes: s => { const D = s.d; D.setMode('cinematic'); s.run(12); ok(!D.state.flying && D.state.shotProgress > 0, 'cinematic not running'); s.drag(800, 450, 900, 460, .3); ok(D.mode === 'orbit', 'drag does not leave cinematic'); s.run(1); D.setMode('cinematic', { shot: 'valley' }); s.run(2); s.ev('wheel', 0, 0, { deltaY: 100 }); ok(D.mode === 'orbit', 'wheel does not leave flight'); s.run(1); D.setMode('cinematic', { shot: 'reveal' }); s.run(14).key('KeyW'); ok(D.mode === 'fly', 'W does not enter fly'); s.run(2).key('KeyW', false);
    D.setMode('summit', { poi: 'fitzroy' }); s.run(9); ok(Math.abs(s.cam.position.y - groundMax(terrain, 0, 0, 4) - 2) < .15, `summit eye ${s.cam.position.y - groundMax(terrain, 0, 0, 4)}`); s.drag(800, 450, 1400, 500, .5).run(2); for (let i = 0; i < 8; i++) s.ev('wheel', 0, 0, { deltaY: -120 }).run(.1); s.run(2); ok(s.cam.fov < 30, 'no zoom ' + s.cam.fov); D.setMode('orbit'); s.run(3); D.setMode('fly'); s.run(1); D.setMode('summit', { poi: 'torre' }); s.run(9); D.setMode('fly'); s.run(1); D.setMode('orbit'); s.run(2); D.setMode('summit', { poi: 'mirador' }); s.run(3); D.setMode('cinematic', { shot: 'icefield' }); s.run(9); D.setMode('orbit', { reset: true }); s.run(8); },
  cinema: s => { s.d.setMode('cinematic'); const seen = new Set<string>(); s.run(8 + FITZROY_SHOTS.reduce((a, b) => a + b.duration, 0) + 4, () => { if (s.d.state.shotId) seen.add(s.d.state.shotId); }); ok(seen.size === FITZROY_SHOTS.length, 'not all shots'); ok(s.d.state.shotId === FITZROY_SHOTS[0].id, 'no loop: ' + s.d.state.shotId); s.d.setShot('torre'); s.run(3); ok(s.d.state.shotId === 'torre' && s.cut === 0, 'setShot'); },
  typing: s => { const f = document.getElementById('field')!; s.d.setMode('fly'); s.run(1); const p = s.cam.position.clone(); s.key('KeyW', true, f).run(1); ok(p.distanceTo(s.cam.position) < .5, 'moves while typing'); s.key('KeyW').run(.5); window.dispatchEvent(new Event('blur')); s.run(2); ok(s.d.state.velocity < .5, 'blur keeps keys'); },
};
const W = window as unknown as Record<string, unknown>;
W.runTests = (only?: string) => {
  fails.length = 0; const res: Record<string, unknown> = {};
  for (const [name, f] of Object.entries(scenarios)) {
    if (only && only !== name) continue; const ends = [30, 60, 144].map(fps => { const s = new Sim(fps, name); try { f(s); } catch (e) { fails.push(name + ' threw ' + (e as Error).stack); } return s.end(); });
    const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i])), w = ends[1].worst;
    res[name] = { spread30: +dist(ends[0].pos, ends[1].pos).toFixed(2), spread144: +dist(ends[2].pos, ends[1].pos).toFixed(2), clear: +Math.min(...ends.map(e => e.worst.clear)).toFixed(2), near: +Math.min(...ends.map(e => e.worst.near)).toFixed(2), maxSpeed: Math.round(w.step), maxTurn: +w.ang.toFixed(2), maxDv: Math.round(w.acc), roll: +w.roll.toFixed(3) };
  }
  const a = new PathTable(700), b = new PathTable(200), v = new THREE.Vector3(), l = new THREE.Vector3(), o = new THREE.Vector3(), shots: Record<string, unknown> = {};
  for (const s of FITZROY_SHOTS) {
    const lifted = compileShot(terrain, s, a, b); let c = 1e9, near = 1e9, blocked = 0; let vmin = 1e9, vmax = 0;
    for (let i = 0; i <= 3000; i++) { a.at(i / 3000, v); c = Math.min(c, v.y - groundMax(terrain, v.x, v.z, 4)); b.at(i / 3000, l); near = Math.min(near, Math.hypot(v.x - l.x, v.z - l.z)); if (i) { const d = v.distanceTo(o) * 3000 / s.duration; vmin = Math.min(vmin, d); vmax = Math.max(vmax, d); } o.copy(v); if (i % 100 === 0) { const L = l.distanceTo(v), h = terrain.raycast(v, l.clone().sub(v).normalize(), L); if (h > 0 && h < L * .5) blocked++; } }
    ok(c >= s.clearance - .5, `shot ${s.id} clearance ${c.toFixed(1)} < ${s.clearance}`); ok(near > 300, `shot ${s.id} passes its look-at`);
    shots[s.id] = { lifted: +lifted.toFixed(0), clear: +c.toFixed(0), length: Math.round(a.length), speed: [Math.round(vmin), Math.round(vmax)], blockedOf31: blocked };
  }
  return { fails, res, shots, info };
};

// ---------------------------------------------------------------- live view
if (!q.has('notlive')) {
  const canvas = document.getElementById('c') as HTMLCanvasElement, r = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 1, 60000);
  r.setSize(innerWidth, innerHeight, false); scene.background = new THREE.Color(0x9fb8d8); scene.fog = new THREE.Fog(0xa9bdd6, 3000, 26000); const sun = new THREE.DirectionalLight(0xffe2b8, 3); sun.position.set(1, .45, .35); scene.add(sun, new THREE.HemisphereLight(0xbcd2ff, 0x554433, 1));
  const N = 1000, g = new THREE.PlaneGeometry(20000, 20000, N, N).rotateX(-Math.PI / 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, top(P.getX(i), P.getZ(i))); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xb8aca0 })));
  const d = new CameraDirector(cam, canvas, terrain, pois, { gridConvergence: utmConvergence(-49.2713, -73.0432) }); W.d = d; W.cam = cam; d.onCut = a => { document.getElementById('black')!.style.opacity = String(a); };
  const ui = document.getElementById('ui')!, btn = (t: string, f: () => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; ui.append(b); };
  (['orbit', 'fly', 'cinematic', 'summit'] as const).forEach(m => btn(m, () => d.setMode(m))); pois.forEach(p => btn(p.name, () => d.focusPoi(p.id))); d.shots.forEach(s => btn('▶ ' + s.name, () => d.setShot(s.id)));
  /** jump straight to a fraction of a shot, for stills */
  W.still = (id: string, f: number) => { W.paused = true; d.setMode('orbit', { reset: true }); d.setShot(id); const s = FITZROY_SHOTS.find(x => x.id === id)!; for (let i = 0; i < 30 * 9 && d.state.flying; i++) d.update(1 / 30, 50); while (d.state.shotId === id && d.state.shotProgress < f && d.state.shotProgress < 1 - 1 / s.duration) d.update(1 / 30, 50); document.getElementById('black')!.style.opacity = '0'; };
  let last = performance.now(); const hud = document.getElementById('hud')!;
  const loop = (t: number) => { if (!W.paused) d.update((t - last) / 1000, 50); last = t; r.render(scene, cam); hud.textContent = JSON.stringify(d.state, (_, v) => typeof v === 'number' ? +v.toFixed(2) : v); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
}
W.ready = true;
