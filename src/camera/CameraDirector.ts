import { Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three';
import type { Poi, TerrainQuery } from '../core/types';
import { PathTable, clamp, compileShot, cruise, groundMax, smoother, wrapPi } from './paths';
import { FITZROY_SHOTS, type Shot } from './shots';

export type CameraMode = 'orbit' | 'fly' | 'cinematic' | 'summit';
export interface FlyToOptions {
  /** metres from the target */ distance?: number;
  /** where the camera stands as seen from the target, radians, 0 = south, PI/2 = east */ azimuth?: number;
  /** elevation of the camera seen from the target, radians */ pitch?: number;
  /** seconds */ duration?: number;
}
export interface SetModeOptions { poi?: string; shot?: string; /** orbit: ignore the current view, return to the default framing */ reset?: boolean; }
export interface CameraState {
  mode: CameraMode; /** true north, degrees 0..360 */ heading: number; /** degrees, up positive */ pitch: number;
  altitude: number; heightAboveGround: number; /** fly speed setting, m/s */ speed: number; /** measured, m/s */ velocity: number;
  currentPoi: string | null; shotId: string | null; shotName: string | null; /** 0..1 */ shotProgress: number;
  /** a transition flight is under way */ flying: boolean; pointerLocked: boolean; fov: number;
}
export interface CameraDirectorOptions {
  shots?: Shot[]; target?: [number, number, number]; distance?: number; azimuth?: number; pitch?: number;
  /** degrees to add to a grid bearing to get a true bearing, see utmConvergence() */ gridConvergence?: number;
}
/** UTM meridian convergence in degrees: true bearing = grid bearing + convergence */
export function utmConvergence(lat: number, lon: number) {
  const r = Math.PI / 180, cm = Math.floor((lon + 180) / 6) * 6 - 177;
  return Math.atan(Math.tan((lon - cm) * r) * Math.sin(lat * r)) / r;
}

const MIN_DIST = 120, MAX_DIST = 25000, P_LO = -1.2, P_HI = 1.5, LOOK_MAX = 1.5;
const H = 1 / 120;
const CLEAR: Record<CameraMode, number> = { orbit: 9, fly: 5, cinematic: 5, summit: 2 };
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
const LOOK_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const AHEAD = [.1, .25, .5, .9, 1.5];
const FADE = .9;
interface Pose { p: Vector3; yaw: number; pitch: number; fov: number; }
const pose = (): Pose => ({ p: new Vector3(), yaw: 0, pitch: 0, fov: 50 });
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/**
 * Every mode produces a pose as position + yaw + pitch (+ a separately damped bank), never a free quaternion:
 * the horizon cannot roll by accident and there is no gimbal/shortest-arc ambiguity.
 */
export class CameraDirector {
  readonly state: Readonly<CameraState>;
  readonly shots: { id: string; name: string }[];
  /** 0..1 black amount for shot changes */ onCut: ((alpha: number) => void) | null = null;
  autoRotate = false; /** look speed multiplier */ sensitivity = 1; pointerLock = true;

  private s: CameraState; private m: CameraMode = 'orbit'; private shotData: Shot[];
  private listeners = new Set<(s: Readonly<CameraState>) => void>();
  // current pose
  private pos = new Vector3(); private yaw = 0; private pitch = 0; private roll = 0; private fov = 50; private envFov = 50;
  private vel = new Vector3(); private prev = new Vector3(); private yawVel = 0; private pitchVel = 0;
  private clear = CLEAR.orbit; private radius = 4;
  // orbit: current and goal
  private T = new Vector3(); private Tg = new Vector3(); private az = 0; private azg = 0; private el = 0; private elg = 0;
  private ld = 0; private ldg = 0; private lift = 0; private azV = 0; private elV = 0; private TV = new Vector3(); private idle = 0;
  private home: { t: Vector3; d: number; az: number; el: number };
  // fly
  private yawG = 0; private pitchG = 0; private acc = new Vector3(); private flySpeed = 140; private keys = new Set<string>(); private touchMove = new Vector2();
  // summit
  private summitPoi: Poi | null = null; private zoomG = 50; private sway = 0; private time = 0; private eye = new Vector3();
  // cinematic
  private shotPos = new PathTable(700); private shotLook = new PathTable(200); private shot = 0; private shotT = 0; private startSpeed = 0;
  private cutGoal = 0; private cut = 0; private nextShot = -1;
  // flight
  private flight = { on: false, t: 0, dur: 1, a: pose(), b: pose(), v: new Vector3(), yv: 0, pv: 0, track: false, look: new Vector3(), yt: 0, path: new PathTable(256), fovEnv: true };
  private ground = new Float64Array(256);
  // input
  private ptr = [{ id: -1, x: 0, y: 0 }, { id: -1, x: 0, y: 0 }]; private button = 0; private pan = false; private moved = 0; private lastMove = 0; private pinch = 0;
  private ray = new Raycaster(); private ndc = new Vector2();
  private v1 = new Vector3(); private v2 = new Vector3(); private v3 = new Vector3(); private n = new Vector3(); private tmp = pose();
  private reduced = false; private mq: MediaQueryList | null = null; private cleanup: (() => void)[] = [];

  constructor(readonly camera: PerspectiveCamera, private dom: HTMLElement, private terrain: TerrainQuery, private pois: Poi[], opts: CameraDirectorOptions = {}) {
    this.shotData = opts.shots ?? FITZROY_SHOTS; this.shots = this.shotData.map(({ id, name }) => ({ id, name }));
    this.convergence = opts.gridConvergence ?? 0;
    this.home = { t: new Vector3(...(opts.target ?? [0, 2700, 0])), d: opts.distance ?? 9500, az: opts.azimuth ?? 1.32, el: opts.pitch ?? -.02 };
    this.s = { mode: 'orbit', heading: 0, pitch: 0, altitude: 0, heightAboveGround: 0, speed: this.flySpeed, velocity: 0, currentPoi: null, shotId: null, shotName: null, shotProgress: 0, flying: false, pointerLocked: false, fov: camera.fov };
    this.state = this.s; this.fov = this.envFov = camera.fov;
    this.setOrbit(this.home.t, this.home.d, this.home.az, this.home.el); this.orbitPose(this.tmp, CLEAR.orbit);
    this.pos.copy(this.tmp.p); this.prev.copy(this.pos); this.yaw = this.tmp.yaw; this.pitch = this.tmp.pitch;
    this.bind(); this.apply(0);
  }
  private convergence: number;

  // ------------------------------------------------------------------ public API
  get mode() { return this.m; }
  set mode(m: CameraMode) { this.setMode(m); }
  get speed() { return this.flySpeed; }
  set speed(v: number) { if (Number.isFinite(v)) { this.flySpeed = clamp(v, 2, 2500); this.s.speed = this.flySpeed; this.emit(); } }
  onChange(cb: (s: Readonly<CameraState>) => void) { this.listeners.add(cb); return () => { this.listeners.delete(cb); }; }

  setMode(m: CameraMode, opts: SetModeOptions = {}) {
    if (m === this.m && !opts.poi && !opts.shot && !opts.reset) return;
    if (m !== 'fly' && document.pointerLockElement === this.dom) document.exitPointerLock();
    if (m === 'summit') return this.enterSummit(this.pois.find(p => p.id === opts.poi) ?? this.nearestStand());
    if (m === 'cinematic') return this.enterCinematic(opts.shot ? this.shotData.findIndex(s => s.id === opts.shot) : this.shot);
    if (m === 'fly') { this.adoptFly(); if (opts.poi) this.focusPoi(opts.poi); return; }
    if (opts.poi) { this.leave('orbit'); return this.focusPoi(opts.poi); }
    if (this.m === 'summit' && this.summitPoi && !opts.reset) { const id = this.summitPoi.id; this.leave('orbit'); return this.focusPoi(id); }
    if (!opts.reset) {
      const fwd = this.forward(this.v1), hit = this.terrain.raycast(this.pos, fwd, 14000);
      if (hit > 0) return this.adoptOrbit(hit);
    }
    this.leave('orbit'); const h = this.home; this.s.currentPoi = null;
    this.flyToOrbit(h.t, h.d, h.az, h.el);
  }

  /** Smooth flight that ends looking at `target`. Stays in fly mode when flying, otherwise ends in orbit around it. */
  flyTo(target: Vector3, opts: FlyToOptions = {}) {
    if (!(Number.isFinite(target.x) && Number.isFinite(target.y) && Number.isFinite(target.z))) return;
    this.s.currentPoi = null; const to = this.m === 'fly' ? 'fly' : 'orbit'; if (this.m !== to) this.leave(to);
    const d = clamp(opts.distance ?? 1500, MIN_DIST, MAX_DIST);
    const bearing = opts.azimuth ?? Math.atan2(this.pos.x - target.x, this.pos.z - target.z);
    let az = bearing, el = opts.pitch ?? .3;
    if (opts.azimuth === undefined || opts.pitch === undefined) this.findView(target, d, bearing, opts, (a, e) => { az = a; el = e; });
    this.flyToOrbit(target, d, az, el, opts.duration);
  }

  focusPoi(id: string, opts: FlyToOptions = {}) {
    const p = this.pois.find(q => q.id === id); if (!p) return;
    if (this.m === 'summit' && (p.kind === 'peak' || p.kind === 'viewpoint')) return this.enterSummit(p);
    const d = opts.distance ?? ({ peak: 3200, lake: 2000, glacier: 3800, viewpoint: 1100, valley: 4500 } as const)[p.kind];
    this.v2.set(p.x, Math.max(p.y, this.terrain.height(p.x, p.z)) - (p.kind === 'peak' ? d * .06 : 0), p.z);
    this.flyTo(this.v2.clone(), { ...opts, distance: d }); this.s.currentPoi = id; this.emit();
  }

  setShot(id: string) {
    const i = this.shotData.findIndex(s => s.id === id); if (i < 0) return;
    if (this.m !== 'cinematic' || this.flight.on) return this.enterCinematic(i);
    this.nextShot = i; this.cutGoal = 1;
  }

  /** `fov` = env.fov; cinematic shots and the summit zoom override it */
  update(dt: number, fov: number) {
    if (!(dt > 0)) dt = 0; dt = Math.min(dt, .1); if (Number.isFinite(fov) && fov > 1) this.envFov = fov;
    const own = this.m === 'fly' && !this.flight.on; this.time += dt; this.prev.copy(this.pos); const y0 = this.yaw, p0 = this.pitch;
    const near = this.camera.near, corner = near * Math.hypot(1, Math.tan(this.fov * Math.PI / 360) * Math.hypot(1, this.camera.aspect));
    const k = damp(4, dt); this.clear += (CLEAR[this.m] - this.clear) * k; this.radius += ((this.m === 'summit' ? 4 : Math.max(4, corner)) - this.radius) * k;
    if (this.flight.on) this.stepFlight(dt);
    else if (this.m === 'cinematic') this.stepCinematic(dt);
    else {
      const v = this.vel.length(), n = Math.min(40, Math.max(1, Math.ceil(dt / H - 1e-6), Math.ceil(v * dt / 10))), h = dt / n;
      if (h > 0) for (let i = 0; i < n; i++) { if (this.m === 'orbit') this.stepOrbit(h); else if (this.m === 'fly') this.stepFly(h); else this.stepSummit(h); }
      if (this.m !== 'summit') this.fov += (this.envFov - this.fov) * damp(3.5, dt);
    }
    if (this.m !== 'fly' || this.flight.on) this.roll *= Math.exp(-4 * dt);
    if (this.cut !== this.cutGoal) { this.cut = clamp(this.cut + Math.sign(this.cutGoal - this.cut) * dt / FADE, 0, 1); this.onCut?.(this.cut); }
    const f = groundMax(this.terrain, this.pos.x, this.pos.z, this.radius) + this.clear; if (this.pos.y < f) this.pos.y = f;
    if (dt > 0) {
      if (!this.cutNow) { if (!own) this.vel.subVectors(this.pos, this.prev).divideScalar(dt); this.yawVel = wrapPi(this.yaw - y0) / dt; this.pitchVel = (this.pitch - p0) / dt; }
      else { this.vel.setScalar(0); this.yawVel = this.pitchVel = 0; }
    }
    this.cutNow = false; this.apply(dt);
  }
  private cutNow = false;

  dispose() { for (const f of this.cleanup) f(); this.cleanup.length = 0; this.listeners.clear(); if (document.pointerLockElement === this.dom) document.exitPointerLock(); }

  // ------------------------------------------------------------------ shared
  private emit() { for (const l of this.listeners) l(this.state); }
  private forward(o: Vector3, yaw = this.yaw, pitch = this.pitch) { const c = Math.cos(pitch); return o.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c); }
  private leave(m: CameraMode) {
    this.m = this.s.mode = m; this.flight.on = this.s.flying = false; this.cutGoal = 0; this.nextShot = -1; this.idle = 0;
    this.azV = this.elV = 0; this.TV.setScalar(0); this.lift = 0; this.touchMove.set(0, 0);
    if (m !== 'cinematic') { this.s.shotId = this.s.shotName = null; this.s.shotProgress = 0; }
    if (m !== 'summit') this.summitPoi = null;
    this.emit();
  }
  private apply(_dt: number) {
    const c = this.camera, s = this.s; c.position.copy(this.pos); c.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    if (Math.abs(c.fov - this.fov) > 1e-4) { c.fov = this.fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
    s.heading = ((-this.yaw * 180 / Math.PI + this.convergence) % 360 + 360) % 360; s.pitch = this.pitch * 180 / Math.PI;
    s.altitude = this.pos.y; s.heightAboveGround = this.pos.y - this.terrain.height(this.pos.x, this.pos.z);
    s.velocity = this.vel.length(); s.flying = this.flight.on; s.fov = this.fov;
  }

  // ------------------------------------------------------------------ orbit
  private setOrbit(t: Vector3, d: number, az: number, el: number) {
    this.T.copy(t); this.Tg.copy(t); this.az = this.azg = az; this.el = el; this.elg = clamp(el, P_LO, P_HI);
    this.ld = Math.log(d); this.ldg = clamp(this.ld, Math.log(MIN_DIST), Math.log(MAX_DIST)); this.lift = 0; this.azV = this.elV = 0; this.TV.setScalar(0);
  }
  /** nominal orbit position for the given parameters; returns how far the ground pushes it up */
  private orbitAt(o: Vector3, t: Vector3, d: number, az: number, el: number, clear: number) {
    const c = Math.cos(el) * d; o.set(t.x + Math.sin(az) * c, t.y + Math.sin(el) * d, t.z + Math.cos(az) * c);
    return Math.max(0, groundMax(this.terrain, o.x, o.z, this.radius) + clear - o.y);
  }
  private orbitPose(o: Pose, clear: number) {
    const d = Math.exp(this.ld); this.lift = Math.max(this.lift, this.orbitAt(o.p, this.T, d, this.az, this.el, clear)); o.p.y += this.lift;
    o.yaw = this.az; o.pitch = clamp(Math.atan2(this.T.y - o.p.y, Math.cos(this.el) * d), -1.55, 1.55); o.fov = this.envFov;
  }
  private stepOrbit(h: number) {
    const K = this.keys, rate = .7 * h;
    if (K.has('ArrowLeft')) this.azg -= rate; if (K.has('ArrowRight')) this.azg += rate;
    if (K.has('ArrowUp')) this.elg = Math.min(P_HI, this.elg + rate); if (K.has('ArrowDown') && this.lift < 1) this.elg = Math.max(P_LO, this.elg - rate);
    this.idle += h; if (this.autoRotate && !this.reduced && this.ptr[0].id < 0) this.azg += .012 * h * smoother(clamp((this.idle - 8) / 5, 0, 1));
    const e = Math.exp(-3.2 * h), glide = (1 - e) / 3.2;
    if (this.ptr[0].id < 0) { this.azg += this.azV * glide; this.elg = clamp(this.elg + this.elV * glide, P_LO, P_HI); this.azV *= e; this.elV *= e; }
    // carried translation (from fly/cinematic): moves target and goal together, so the camera keeps its velocity
    const k = damp(11, h), kz = damp(7, h), d0 = Math.exp(this.ld), y0 = this.pos.y, maxClimb = (160 + d0 * .9) * h;
    let a = 1;
    for (let i = 0; i < 7; i++) {
      if (i === 6) a = 0;
      const t = this.v1.copy(this.T).addScaledVector(this.v2.subVectors(this.Tg, this.T), k * a).addScaledVector(this.TV, glide * a);
      const az = this.az + (this.azg - this.az) * k * a, el = this.el + (this.elg - this.el) * k * a, ld = this.ld + (this.ldg - this.ld) * kz * a;
      const need = this.orbitAt(this.v3, t, Math.exp(ld), az, el, this.clear);
      if (a === 0 || need <= 0 || this.v3.y + need - y0 <= maxClimb) {
        this.T.copy(t); this.Tg.addScaledVector(this.TV, glide * a); this.TV.multiplyScalar(e); this.az = az; this.el = el; this.ld = ld;
        this.lift = need >= this.lift ? need : need + (this.lift - need) * Math.exp(-2.5 * h); break;
      }
      a *= .5;
    }
    if (a < 1) { // terrain resists: bleed off the push instead of storing it
      const b = damp(5, h) * (1 - a); this.Tg.lerp(this.T, b); this.azg += (this.az - this.azg) * b; this.elg += (this.el - this.elg) * b; this.ldg += (this.ld - this.ldg) * b; this.azV *= 1 - b; this.elV *= 1 - b; this.TV.multiplyScalar(1 - b);
    }
    this.orbitPose(this.tmp, this.clear); this.pos.copy(this.tmp.p); this.yaw = this.tmp.yaw; this.pitch = this.tmp.pitch;
  }
  /** take over the current pose without moving; `d` = distance to the new pivot along the view axis */
  private adoptOrbit(d: number) {
    const v = this.v3.copy(this.vel), f = this.forward(this.v1); this.leave('orbit'); d = clamp(d, MIN_DIST, MAX_DIST);
    this.setOrbit(this.v2.copy(this.pos).addScaledVector(f, d), d, this.yaw, -this.pitch);
    this.TV.copy(v).clampLength(0, 1500); this.s.currentPoi = null; this.emit();
  }
  /** pivot for adopting: the ground in the middle of the view, else abeam of the home target */
  private pivot() {
    const f = this.forward(this.v1), hit = this.terrain.raycast(this.pos, f, 20000);
    return hit > 0 ? hit : clamp(this.v2.subVectors(this.home.t, this.pos).dot(f), 1500, 15000);
  }
  /** choose a camera bearing/elevation from which the target is actually visible, starting from the present side */
  private findView(t: Vector3, d: number, az: number, o: FlyToOptions, out: (a: number, e: number) => void) {
    let best = Infinity, ba = az, be = o.pitch ?? .3;
    for (let i = 0; i < 13; i++) for (let j = 0; j < 5; j++) {
      const a = o.azimuth ?? az + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * .5, e = o.pitch ?? .16 + j * .17; let bad = 0;
      const ce = Math.cos(e), se = Math.sin(e);
      for (let q = 1; q <= 40; q++) { const s = d * (.03 + .97 * q / 40); bad += Math.max(0, this.terrain.height(t.x + Math.sin(a) * ce * s, t.z + Math.cos(a) * ce * s) + Math.min(25, s * .06) - t.y - se * s) / d; }
      const cost = bad * 40 + Math.ceil(i / 2) * .3 + j * .22; if (cost < best) { best = cost; ba = a; be = e; }
    }
    out(ba, be);
  }
  private flyToOrbit(t: Vector3, d: number, az: number, el: number, dur?: number) {
    const v = this.v3.copy(this.vel); this.setOrbit(t, d, this.yaw + wrapPi(az - this.yaw), el);
    const b = this.flight.b; this.orbitPose(b, CLEAR[this.m]); this.startFlight(v, t, true, dur); this.emit();
  }

  // ------------------------------------------------------------------ flights
  /** plan a terrain-clearing path pos -> flight.b */
  private startFlight(v: Vector3, look: Vector3 | null, fovEnv: boolean, dur?: number) {
    const F = this.flight, A = F.a, B = F.b, n = F.path.n, raw = F.path.raw, w = F.path.weight, ground = this.ground;
    A.p.copy(this.pos); A.yaw = this.yaw; A.pitch = this.pitch; A.fov = this.fov; F.fovEnv = fovEnv;
    const flat = Math.hypot(B.p.x - A.p.x, B.p.z - A.p.z), arc = Math.min(1100, flat * .1), margin = Math.min(180, 25 + flat * .025);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = A.p.x + (B.p.x - A.p.x) * u, z = A.p.z + (B.p.z - A.p.z) * u, e = Math.min(u, 1 - u) * flat;
      const st = 1 / (3 * (n - 1)), dx = (B.p.x - A.p.x) * st, dz = (B.p.z - A.p.z) * st;
      const g = Math.max(groundMax(this.terrain, x, z, this.radius), this.terrain.height(x + dx, z + dz), this.terrain.height(x - dx, z - dz));
      ground[i] = g; raw[i * 3 + 1] = Math.min(margin, 2 + e * .5);
      raw[i * 3] = x; raw[i * 3 + 2] = z;
    }
    // floor profile, widened by a few samples so the path is already up when a cliff arrives (weight array = scratch, flights bake unweighted)
    for (let i = 0; i < n; i++) { let g = ground[i]; for (let j = Math.max(1, i - 4); j <= Math.min(n - 2, i + 4); j++) g = Math.max(g, ground[j]); w[i] = g + raw[i * 3 + 1]; }
    for (let i = 0; i < n; i++) { const u = i / (n - 1); raw[i * 3 + 1] = i === 0 ? A.p.y : i === n - 1 ? B.p.y : Math.max(w[i], A.p.y + (B.p.y - A.p.y) * u + arc * 4 * u * (1 - u)); }
    for (let k = 0; k < 60; k++) for (let i = 1; i < n - 1; i++) { const y = i * 3 + 1; raw[y] = Math.max(w[i], .25 * raw[y - 3] + .5 * raw[y] + .25 * raw[y + 3]); }
    F.path.bake();
    // keep the target in frame on the way, unless the path passes nearly over it (yaw would whip round)
    F.track = false; if (look) {
      F.look.copy(look); let m = Infinity; for (let i = 0; i < n; i++) m = Math.min(m, Math.hypot(raw[i * 3] - look.x, raw[i * 3 + 2] - look.z));
      F.track = m > .45 * Math.hypot(B.p.x - look.x, B.p.z - look.z);
    }
    F.yt = this.yaw + wrapPi((F.track ? this.yawTo(this.pos, F.look) : B.yaw) - this.yaw);
    const turn = Math.abs(F.yt - this.yaw) + Math.abs(B.pitch - this.pitch);
    F.v.copy(v).clampLength(0, 2500); F.yv = clamp(this.yawVel, -2, 2); F.pv = clamp(this.pitchVel, -2, 2);
    F.t = 0; F.dur = Math.max(.3, dur ?? clamp(Math.max(1.6 + .05 * Math.sqrt(F.path.length), 1.2 + turn * 1.1), 1.6, 8)); F.on = this.s.flying = true;
  }
  private yawTo(p: Vector3, t: Vector3) { return Math.atan2(p.x - t.x, p.z - t.z); }
  private stepFlight(dt: number) {
    const F = this.flight; F.t += dt; const u = Math.min(1, F.t / F.dur), e = smoother(u), fin = (1 - u) * (1 - u), carry = F.t * Math.exp(-3 * F.t) * fin;
    F.path.at(e, this.pos).addScaledVector(F.v, carry);
    let yt = F.b.yaw, pt = F.b.pitch;
    if (F.track) { yt = this.yawTo(this.pos, F.look); pt = Math.atan2(F.look.y - this.pos.y, Math.hypot(F.look.x - this.pos.x, F.look.z - this.pos.z)); }
    F.yt += wrapPi(yt - F.yt);
    this.yaw = F.a.yaw + (F.yt - F.a.yaw) * e + F.yv * carry; this.pitch = F.a.pitch + (pt - F.a.pitch) * e + F.pv * carry;
    this.fov = F.a.fov + ((F.fovEnv ? this.envFov : F.b.fov) - F.a.fov) * e;
    if (u < 1) return;
    F.on = false; this.pos.copy(F.b.p); this.yaw = F.b.yaw; this.pitch = F.b.pitch;
    this.yawG = this.eyeYaw = this.yaw; this.pitchG = this.eyePitch = this.pitch; this.vel.setScalar(0); this.acc.setScalar(0); this.sway = 0; this.shotT = 0;
  }

  // ------------------------------------------------------------------ fly
  private adoptFly() {
    const yv = this.yawVel; this.leave('fly'); this.s.currentPoi = null; this.pitch = clamp(this.pitch, -1.55, 1.55);
    this.yawG = this.yaw + clamp(yv, -1, 1) * .07; this.pitchG = clamp(this.pitch, -LOOK_MAX, LOOK_MAX); this.vel.clampLength(0, 2500); this.acc.setScalar(0); this.emit();
  }
  private floor(x: number, z: number) { return groundMax(this.terrain, x, z, this.radius) + this.clear; }
  private stepFly(h: number) {
    const K = this.keys, v = this.vel, p = this.pos, rate = 1.1 * h;
    if (K.has('ArrowLeft')) this.yawG += rate; if (K.has('ArrowRight')) this.yawG -= rate; if (K.has('ArrowUp')) this.pitchG += rate; if (K.has('ArrowDown')) this.pitchG -= rate;
    this.pitchG = clamp(this.pitchG, -LOOK_MAX, LOOK_MAX); const kl = damp(16, h), dy = (this.yawG - this.yaw) * kl; this.yaw += dy; this.pitch += (this.pitchG - this.pitch) * kl;
    const ax = +K.has('KeyD') - +K.has('KeyA') + this.touchMove.x, az = +K.has('KeyW') - +K.has('KeyS') + this.touchMove.y, ay = +K.has('KeyE') - +K.has('KeyQ');
    const agl = Math.max(1, p.y - this.terrain.height(p.x, p.z)), boost = K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1;
    const sp = Math.min(3000, this.flySpeed * boost * clamp(Math.pow(agl / 300, .3), .35, 2.5));
    const g = this.forward(this.v1).multiplyScalar(az); g.x += Math.cos(this.yaw) * ax; g.z -= Math.sin(this.yaw) * ax; g.y += ay; if (g.lengthSq() > 1) g.normalize(); g.multiplyScalar(sp);
    // exact critically damped spring on velocity
    const w = 6.5, ex = Math.exp(-w * h);
    for (let i = 0; i < 3; i++) { const G = g.getComponent(i), y = v.getComponent(i) - G, a = this.acc.getComponent(i), b = a + w * y; v.setComponent(i, G + (y + b * h) * ex); this.acc.setComponent(i, (a - w * b * h) * ex); }
    // look ahead along the velocity: climb over slopes, shed the into-the-wall part on steep faces
    const s = v.length();
    if (s > .5) for (let i = 0; i < AHEAD.length; i++) {
      const t = AHEAD[i], x = p.x + v.x * t, z = p.z + v.z * t, pen = this.terrain.height(x, z) + this.clear + 2 + s * .02 - (p.y + v.y * t); if (pen <= 0) continue;
      const n = this.terrain.normal(x, z, this.n), nh = Math.hypot(n.x, n.z), steep = clamp((nh - .6) / .3, 0, 1);
      if (nh > 1e-3) { const nx = n.x / nh, nz = n.z / nh, into = v.x * nx + v.z * nz; if (into < 0) { const r = into * steep * damp(5 / (.35 + t), h); v.x -= nx * r; v.z -= nz * r; } }
      const want = Math.min(pen / t, s * .8 + 10); if (v.y < want) v.y += (want - v.y) * damp(7 / (.3 + t), h);
    }
    const x = p.x + v.x * h, z = p.z + v.z * h, y = p.y + v.y * h, f = this.floor(x, z), step = (s * 1.3 + 12) * h;
    if (y >= f) p.set(x, y, z);
    else if (f - p.y <= step) { p.set(x, f, z); if (v.y < 0) v.y = 0; }
    else { // too steep to ride up: move along the contour
      const n = this.terrain.normal(x, z, this.n), nh = Math.hypot(n.x, n.z) || 1, tx = -n.z / nh, tz = n.x / nh, vt = v.x * tx + v.z * tz;
      const xs = p.x + tx * vt * h, zs = p.z + tz * vt * h, fs = this.floor(xs, zs), ys = p.y + Math.max(0, v.y) * h + step * .25;
      if (fs - p.y <= step) p.set(xs, Math.max(p.y, fs), zs); else p.y = Math.max(ys, this.floor(p.x, p.z));
      const k = damp(14, h); v.x += (tx * vt - v.x) * k; v.z += (tz * vt - v.z) * k;
    }
    const bank = this.reduced ? 0 : clamp(dy / h * .11 * Math.min(1, s / 80), -.13, .13); this.roll += (bank - this.roll) * damp(3.5, h);
  }

  // ------------------------------------------------------------------ summit
  private nearestStand() {
    let best: Poi | null = null, bd = Infinity; const cur = this.pois.find(p => p.id === this.s.currentPoi);
    if (cur && (cur.kind === 'peak' || cur.kind === 'viewpoint')) return cur;
    for (const p of this.pois) if (p.kind === 'peak' || p.kind === 'viewpoint') { const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  private enterSummit(p: Poi | null) {
    if (!p || (p.kind !== 'peak' && p.kind !== 'viewpoint')) return;
    this.leave('summit'); this.summitPoi = p; this.s.currentPoi = p.id; const b = this.flight.b;
    this.eye.set(p.x, groundMax(this.terrain, p.x, p.z, 4) + CLEAR.summit, p.z); b.p.copy(this.eye);
    const L = this.v2; if (p.lookAt) L.set(...p.lookAt); else {
      let q: Poi | null = null, s = -Infinity; for (const o of this.pois) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (o.kind === 'peak' && d > 400 && o.y - d * .02 > s) { s = o.y - d * .02; q = o; } }
      if (q) L.set(q.x, q.y, q.z); else L.set(p.x - 1000, b.p.y, p.z);
    }
    b.yaw = this.yawTo(b.p, L); b.pitch = clamp(Math.atan2(L.y - b.p.y, Math.hypot(L.x - b.p.x, L.z - b.p.z)), -1, 1); b.fov = this.zoomG = this.envFov;
    this.startFlight(this.v3.copy(this.vel), null, false); this.azV = this.elV = 0; this.emit();
  }
  private stepSummit(h: number) {
    const K = this.keys, rate = .8 * h * this.fov / 50;
    if (K.has('ArrowLeft')) this.yawG += rate; if (K.has('ArrowRight')) this.yawG -= rate; if (K.has('ArrowUp')) this.pitchG += rate; if (K.has('ArrowDown')) this.pitchG -= rate;
    if (this.ptr[0].id < 0) { const e = Math.exp(-3.5 * h), g = (1 - e) / 3.5; this.yawG += this.azV * g; this.pitchG += this.elV * g; this.azV *= e; this.elV *= e; }
    this.pitchG = clamp(this.pitchG, -1.35, 1.45);
    const k = damp(12, h); this.eyeYaw += (this.yawG - this.eyeYaw) * k; this.eyePitch += (this.pitchG - this.eyePitch) * k;
    this.fov += (this.zoomG - this.fov) * damp(6, h);
    this.sway = this.reduced ? 0 : Math.min(1, this.sway + h / 4); const a = this.sway * this.sway, t = this.time, z = this.fov / 50;
    this.eye.y += (groundMax(this.terrain, this.eye.x, this.eye.z, 4) + this.clear - this.eye.y) * damp(5, h);
    this.pos.set(this.eye.x, this.eye.y + a * .03 * (1 + Math.sin(t * 1.45)), this.eye.z);
    this.yaw = this.eyeYaw + a * z * .0013 * (Math.sin(t * .53) + .6 * Math.sin(t * .91 + 1.3)); this.pitch = this.eyePitch + a * z * .0011 * (Math.sin(t * 1.45 + .6) + .5 * Math.sin(t * .67));
  }
  private eyeYaw = 0; private eyePitch = 0;

  // ------------------------------------------------------------------ cinematic
  private loadShot(i: number) {
    this.shot = i; const s = this.shotData[i]; compileShot(this.terrain, s, this.shotPos, this.shotLook);
    this.shotT = 0; this.s.shotId = s.id; this.s.shotName = s.name; this.s.shotProgress = 0; this.emit();
  }
  private shotPose(o: Pose, u: number) {
    const s = this.shotData[this.shot], e = cruise(u, this.startSpeed, .5); this.shotPos.at(e, o.p); const L = this.shotLook.at(e, this.v2);
    o.yaw = this.yawTo(o.p, L); o.pitch = Math.atan2(L.y - o.p.y, Math.hypot(L.x - o.p.x, L.z - o.p.z));
    o.fov = typeof s.fov === 'number' ? s.fov : s.fov[0] + (s.fov[1] - s.fov[0]) * smoother(u);
  }
  private enterCinematic(i: number) {
    if (!this.shotData.length) return; const v = this.v3.copy(this.vel); this.leave('cinematic'); this.s.currentPoi = null; this.startSpeed = 0;
    this.loadShot(clamp(i, 0, this.shotData.length - 1)); this.shotPose(this.flight.b, 0); this.startFlight(v, null, false);
  }
  private stepCinematic(dt: number) {
    const s = this.shotData[this.shot]; this.shotT += dt;
    if (this.cutGoal === 0 && this.shotT > s.duration - FADE) { this.nextShot = (this.shot + 1) % this.shotData.length; this.cutGoal = 1; }
    if (this.cutGoal === 1 && this.cut >= 1) { this.startSpeed = .5; this.loadShot(this.nextShot); this.nextShot = -1; this.cutGoal = 0; this.cutNow = true; }
    const u = clamp(this.shotT / this.shotData[this.shot].duration, 0, 1); this.shotPose(this.tmp, u);
    this.pos.copy(this.tmp.p); this.yaw = this.tmp.yaw; this.pitch = this.tmp.pitch; this.fov = this.tmp.fov; this.s.shotProgress = u;
  }

  // ------------------------------------------------------------------ input
  /** any gesture: leave cinematic / cancel a flight from exactly where the camera is */
  private interrupt() {
    this.idle = 0;
    if (this.m === 'summit') return !this.flight.on; // short flight, let it land
    if (this.m === 'cinematic' || (this.flight.on && this.m === 'orbit')) this.adoptOrbit(this.pivot());
    else if (this.flight.on) this.adoptFly();
    return true;
  }
  private on<K extends string>(t: EventTarget, type: K, f: (e: never) => void, o?: AddEventListenerOptions) {
    t.addEventListener(type, f as EventListener, o); this.cleanup.push(() => t.removeEventListener(type, f as EventListener, o));
  }
  private bind() {
    const d = this.dom, ta = d.style.touchAction; d.style.touchAction = 'none'; this.cleanup.push(() => { d.style.touchAction = ta; });
    this.mq = matchMedia('(prefers-reduced-motion: reduce)'); this.reduced = this.mq.matches; this.on(this.mq, 'change', () => { this.reduced = this.mq!.matches; });
    this.on(d, 'pointerdown', this.down); this.on(d, 'pointermove', this.move); this.on(d, 'pointerup', this.up); this.on(d, 'pointercancel', this.up); this.on(d, 'lostpointercapture', this.up);
    this.on(d, 'wheel', this.wheel, { passive: false }); this.on(d, 'dblclick', this.dbl); this.on(d, 'contextmenu', (e: Event) => e.preventDefault());
    this.on(window, 'keydown', this.keydown); this.on(window, 'keyup', (e: KeyboardEvent) => { this.keys.delete(e.code); });
    this.on(window, 'blur', this.release); this.on(document, 'visibilitychange', this.release);
    this.on(document, 'pointerlockchange', () => { this.s.pointerLocked = document.pointerLockElement === d; this.emit(); });
  }
  private release = () => { this.keys.clear(); this.ptr[0].id = this.ptr[1].id = -1; this.touchMove.set(0, 0); };
  private keydown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && t.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="slider"],[role="textbox"]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const mv = MOVE_KEYS.has(e.code), lk = LOOK_KEYS.has(e.code);
    if (mv && this.m !== 'orbit') { if (this.m === 'cinematic' || this.m === 'summit' || this.flight.on) this.adoptFly(); }
    else if (lk) { if (!this.interrupt()) return; e.preventDefault(); }
    else if (e.code !== 'ShiftLeft' && e.code !== 'ShiftRight') return;
    this.keys.add(e.code);
  };
  private down = (e: PointerEvent) => {
    if (e.button > 2 || !this.interrupt()) return;
    const i = this.ptr[0].id < 0 ? 0 : 1, q = this.ptr[i]; if (i === 1 && q.id >= 0) return; if (i === 1 && e.pointerType !== 'touch') return;
    q.id = e.pointerId; q.x = e.clientX; q.y = e.clientY; try { this.dom.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    this.button = e.button; this.pan = e.button === 2 || e.shiftKey; this.moved = 0; this.azV = this.elV = 0; this.pinch = this.spread();
  };
  private spread() { const [a, b] = this.ptr; return b.id < 0 ? 0 : Math.hypot(a.x - b.x, a.y - b.y); }
  private move = (e: PointerEvent) => {
    const locked = document.pointerLockElement === this.dom, i = this.ptr[0].id === e.pointerId ? 0 : this.ptr[1].id === e.pointerId ? 1 : -1;
    if (locked && this.m === 'fly') { this.look(e.movementX, e.movementY); return; }
    if (i < 0) return; const q = this.ptr[i], dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; this.moved += Math.abs(dx) + Math.abs(dy); this.idle = 0;
    if (this.ptr[1].id >= 0) {
      const s = this.spread(), r = this.pinch > 10 && s > 10 ? s / this.pinch : 1; this.pinch = s;
      if (this.m === 'orbit') { this.zoom(1 / r); this.panBy(dx * .5, dy * .5); }
      else if (this.m === 'summit') this.zoomG = clamp(this.zoomG / r, 8, 75);
      else { this.touchMove.x = clamp(this.touchMove.x + dx / 160, -1, 1); this.touchMove.y = clamp(this.touchMove.y - dy / 160, -1, 1); }
      return;
    }
    if (this.m === 'orbit' && this.pan) return this.panBy(dx, dy);
    const dt = clamp((e.timeStamp - this.lastMove) / 1000, .004, .1), k = 1 - Math.exp(-dt / .04); this.lastMove = e.timeStamp;
    if (this.m === 'orbit') {
      const g = Math.PI / Math.max(300, this.dom.clientHeight) * this.sensitivity, a = -dx * g, b = dy * g;
      this.azg += a; if (b > 0 || this.lift < 1) this.elg = clamp(this.elg + b, P_LO, P_HI); this.azV += (clamp(a / dt, -4, 4) - this.azV) * k; this.elV += (clamp(b / dt, -3, 3) - this.elV) * k;
    } else {
      const g = this.look(dx, dy); if (this.m === 'summit') { this.azV += (clamp(dx * g / dt, -3, 3) - this.azV) * k; this.elV += (clamp(dy * g / dt, -3, 3) - this.elV) * k; }
    }
  };
  /** fly: turn towards the pointer movement (same with and without pointer lock); summit: drag the panorama */
  private look(dx: number, dy: number) {
    const lock = document.pointerLockElement === this.dom, g = (this.m === 'fly' ? -1 : 1) * this.fov * Math.PI / 180 / Math.max(300, this.dom.clientHeight) * (lock ? 1.6 : 1.25) * this.sensitivity;
    this.yawG += clamp(dx, -300, 300) * g; this.pitchG = clamp(this.pitchG + clamp(dy, -300, 300) * g, -LOOK_MAX, LOOK_MAX); return g;
  }
  private up = (e: PointerEvent) => {
    const [a, b] = this.ptr;
    if (b.id === e.pointerId) b.id = -1; else if (a.id === e.pointerId) { a.id = b.id; a.x = b.x; a.y = b.y; b.id = -1; } else return;
    if (b.id < 0) this.touchMove.set(0, 0); if (a.id >= 0) return;
    if (e.timeStamp - this.lastMove > 70 || this.pan) this.azV = this.elV = 0;
    if (e.type === 'pointerup' && this.m === 'fly' && this.pointerLock && this.moved < 4 && this.button === 0 && e.pointerType === 'mouse' && !document.pointerLockElement)
      try { (this.dom.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => { }); } catch { /* not allowed here: drag still works */ }
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault(); if (!this.interrupt()) return;
    const n = clamp(e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), -400, 400) * (e.ctrlKey ? 6 : 1);
    if (this.m === 'orbit') this.zoom(Math.exp(n * .0016)); else if (this.m === 'summit') this.zoomG = clamp(this.zoomG * Math.exp(n * .0012), 8, 75); else this.speed = this.flySpeed * Math.exp(-n * .0014);
  };
  private zoom(f: number) {
    if (f < 1) {
      if (this.lift > 1) f = Math.sqrt(f);
      // the pivot may be inside the mountain: when close, move it to the visible surface (same view axis, so nothing jumps)
      const d = Math.exp(this.ld), a = this.forward(this.v1), hit = d < 9000 && this.lift < .5 && this.Tg.distanceTo(this.T) < d * .02 ? this.terrain.raycast(this.pos, a, d) : -1;
      if (hit > 20 && hit < d * .97 && Math.exp(this.ldg) * f < d - hit + Math.max(400, hit * .35)) {
        const q = this.ldg - this.ld, nd = Math.max(MIN_DIST, hit); this.v2.copy(this.pos).addScaledVector(a, nd); const az = this.azg, el = this.elg, av = this.azV, ev = this.elV;
        this.lift = 0; this.T.copy(this.v2); this.Tg.copy(this.v2); this.ld = Math.log(nd); this.ldg = this.ld + Math.max(-.7, q); this.az = this.yaw; this.el = -this.pitch; this.azg = az; this.elg = el; this.azV = av; this.elV = ev; this.s.currentPoi = null;
      }
    }
    this.ldg = clamp(this.ldg + Math.log(f), Math.log(MIN_DIST), Math.log(MAX_DIST));
  }
  private panBy(dx: number, dy: number) {
    const d = Math.exp(this.ldg), m = 2 * d * Math.tan(this.fov * Math.PI / 360) / Math.max(300, this.dom.clientHeight), s = Math.sin(this.az), c = Math.cos(this.az), fy = dy * m / Math.max(.35, Math.sin(Math.abs(this.el)));
    const r = clamp(d * .06, 30, 500), g = this.Tg, off = g.y - this.smoothGround(g.x, g.z, r);
    g.x = clamp(g.x - dx * m * c - fy * s, -32000, 32000); g.z = clamp(g.z + dx * m * s - fy * c, -32000, 32000);
    g.y = this.smoothGround(g.x, g.z, r) + off * Math.exp(-(Math.abs(dx * m) + Math.abs(fy)) / (d * .5)); if (this.s.currentPoi) { this.s.currentPoi = null; this.emit(); }
  }
  private smoothGround(x: number, z: number, r: number) {
    const t = this.terrain, q = r * .7; return (t.height(x, z) * 2 + t.height(x + r, z) + t.height(x - r, z) + t.height(x, z + r) + t.height(x, z - r) + t.height(x + q, z + q) + t.height(x - q, z + q) + t.height(x + q, z - q) + t.height(x - q, z - q)) / 10;
  }
  private dbl = (e: MouseEvent) => {
    if (this.m !== 'orbit') return; const r = this.dom.getBoundingClientRect();
    this.ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); this.ray.setFromCamera(this.ndc, this.camera);
    let best: Poi | null = null, bd = 56;
    for (const p of this.pois) {
      const w = this.v1.set(p.x, p.y, p.z), dist = w.distanceTo(this.pos), dir = this.v2.subVectors(w, this.pos).divideScalar(dist); if (dir.dot(this.forward(this.v3)) < .1) continue;
      w.project(this.camera); const px = Math.hypot((w.x - this.ndc.x) * r.width, (w.y - this.ndc.y) * r.height) / 2; if (px >= bd) continue;
      const h = this.terrain.raycast(this.pos, dir, dist); if (h > 0 && h < dist * .96 - 120) continue; bd = px; best = p;
    }
    if (best) return this.focusPoi(best.id);
    const o = this.ray.ray, h = this.terrain.raycast(o.origin, o.direction, 40000); if (h <= 0) return;
    this.flyTo(o.at(h, new Vector3()), { distance: clamp(h * .4, 260, 5000) });
  };
}
