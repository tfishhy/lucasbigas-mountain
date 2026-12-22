import type { Vector3 } from 'three';
import type { TerrainQuery } from '../core/types';
import type { Shot, ShotKey } from './shots';

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
/** wrap to -PI..PI */
export const wrapPi = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** highest ground in a disc of radius r around x,z (centre + 8 rim samples). Continuous whenever height() is. */
export function groundMax(t: TerrainQuery, x: number, z: number, r: number) {
  const d = r * Math.SQRT1_2; let h = t.height(x, z);
  h = Math.max(h, t.height(x + r, z), t.height(x - r, z), t.height(x, z + r), t.height(x, z - r));
  return Math.max(h, t.height(x + d, z + d), t.height(x - d, z + d), t.height(x + d, z - d), t.height(x - d, z - d));
}

/** Fixed-capacity polyline, resampled uniformly by (weighted) arc length. All storage is allocated once. */
export class PathTable {
  readonly raw: Float64Array; readonly weight: Float64Array; length = 0;
  private cum: Float64Array; private pts: Float64Array; private scratch: Float64Array;
  constructor(readonly n: number) {
    this.raw = new Float64Array(n * 3); this.pts = new Float64Array(n * 3); this.cum = new Float64Array(n);
    this.weight = new Float64Array(n).fill(1); this.scratch = new Float64Array(n);
  }
  /** `raw` (+ optional `weight`) -> uniform table */
  bake(weighted = false) {
    const { n, raw, cum, pts, weight } = this; let len = 0; cum[0] = 0;
    for (let i = 1; i < n; i++) {
      const a = i * 3, d = Math.hypot(raw[a] - raw[a - 3], raw[a + 1] - raw[a - 2], raw[a + 2] - raw[a - 1]);
      len += d; cum[i] = cum[i - 1] + (weighted ? d * .5 * (weight[i] + weight[i - 1]) : d);
    }
    this.length = len; const total = cum[n - 1];
    for (let i = 0, j = 0; i < n; i++) {
      if (total < 1e-6) { pts[i * 3] = raw[0]; pts[i * 3 + 1] = raw[1]; pts[i * 3 + 2] = raw[2]; continue; }
      const s = total * i / (n - 1); while (j < n - 2 && cum[j + 1] < s) j++;
      const f = clamp((s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]), 0, 1);
      for (let k = 0; k < 3; k++) pts[i * 3 + k] = raw[j * 3 + k] + (raw[j * 3 + 3 + k] - raw[j * 3 + k]) * f;
    }
  }
  /** u 0..1, cubic between table entries */
  at(u: number, out: Vector3) {
    const { n, pts } = this, s = clamp(u, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(s)), f = s - i;
    const a = Math.max(0, i - 1) * 3, b = i * 3, c = b + 3, d = Math.min(n - 1, i + 2) * 3, f2 = f * f, f3 = f2 * f;
    const w0 = -.5 * f3 + f2 - .5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1, w2 = -1.5 * f3 + 2 * f2 + .5 * f, w3 = .5 * f3 - .5 * f2;
    return out.set(pts[a] * w0 + pts[b] * w1 + pts[c] * w2 + pts[d] * w3, pts[a + 1] * w0 + pts[b + 1] * w1 + pts[c + 1] * w2 + pts[d + 1] * w3,
      pts[a + 2] * w0 + pts[b + 2] * w1 + pts[c + 2] * w2 + pts[d + 2] * w3);
  }
  /** Lift `raw` so it is nowhere closer to the ground than `clear`; the correction is spread out so no bump shows. */
  liftAbove(t: TerrainQuery, clear: number, radius: number) {
    const { n, raw, scratch: s, cum: tmp } = this, w = Math.max(3, Math.round(n * .04)); let worst = 0;
    for (let i = 0; i < n; i++) { s[i] = Math.max(0, groundMax(t, raw[i * 3], raw[i * 3 + 2], radius) + clear - raw[i * 3 + 1]); worst = Math.max(worst, s[i]); }
    if (worst > 0) {
      // max filter then two box filters of half its width: always >= the lift needed, and C1-smooth
      for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.max(0, i - 2 * w); j <= Math.min(n - 1, i + 2 * w); j++) m = Math.max(m, s[j]); tmp[i] = m; }
      for (let pass = 0; pass < 2; pass++) {
        const src = pass ? s : tmp, dst = pass ? tmp : s;
        for (let i = 0; i < n; i++) { let m = 0; for (let j = -w; j <= w; j++) m += src[clamp(i + j, 0, n - 1)]; dst[i] = m / (2 * w + 1); }
      }
      for (let i = 0; i < n; i++) raw[i * 3 + 1] += tmp[i];
    }
    return worst;
  }
}

/** Centripetal Catmull-Rom (alpha = .5, Barry-Goldman) through K keys, written densely into table.raw */
export function catmullInto(table: PathTable, keys: ArrayLike<number>) {
  const K = keys.length / 3, { n, raw } = table;
  const P = (i: number, k: number): number => i < 0 ? 2 * keys[k] - keys[3 + k] : i >= K ? 2 * keys[(K - 1) * 3 + k] - keys[(K - 2) * 3 + k] : keys[i * 3 + k];
  const knot = (i: number) => Math.max(1e-4, Math.sqrt(Math.hypot(P(i + 1, 0) - P(i, 0), P(i + 1, 1) - P(i, 1), P(i + 1, 2) - P(i, 2))));
  for (let i = 0; i < n; i++) {
    if (K === 1) { for (let k = 0; k < 3; k++) raw[i * 3 + k] = keys[k]; continue; }
    const s = i / (n - 1) * (K - 1), g = Math.min(K - 2, Math.floor(s)), t1 = knot(g - 1), t2 = t1 + knot(g), t3 = t2 + knot(g + 1), t = t1 + (s - g) * (t2 - t1);
    for (let k = 0; k < 3; k++) {
      const p0 = P(g - 1, k), p1 = P(g, k), p2 = P(g + 1, k), p3 = P(g + 2, k);
      const a1 = (p0 * (t1 - t) + p1 * t) / t1, a2 = (p1 * (t2 - t) + p2 * (t - t1)) / (t2 - t1), a3 = (p2 * (t3 - t) + p3 * (t - t2)) / (t3 - t2);
      const b1 = (a1 * (t2 - t) + a2 * t) / t2, b2 = (a2 * (t3 - t) + a3 * (t - t1)) / (t3 - t1);
      raw[i * 3 + k] = (b1 * (t2 - t) + b2 * (t - t1)) / (t2 - t1);
    }
  }
}

const RAMP = .1, rampInt = (x: number) => x * x * x - .5 * x * x * x * x;
function cruiseRaw(x: number, e0: number, e1: number) {
  let s = e0 * Math.min(x, RAMP) + (1 - e0) * RAMP * rampInt(Math.min(1, x / RAMP));
  if (x > RAMP) s += Math.min(x, 1 - RAMP) - RAMP;
  if (x > 1 - RAMP) { const y = 1 - x; s += (e1 * RAMP + (1 - e1) * RAMP * .5) - (e1 * y + (1 - e1) * RAMP * rampInt(y / RAMP)); }
  return s;
}
/** Constant speed with smooth ramps; e0/e1 = relative speed at the two ends (0 = from rest). */
export const cruise = (u: number, e0: number, e1: number) => cruiseRaw(clamp(u, 0, 1), e0, e1) / cruiseRaw(1, e0, e1);

const resolveKeys = (t: TerrainQuery, keys: ShotKey[]) => {
  const a = new Float64Array(keys.length * 3);
  keys.forEach((k, i) => { a[i * 3] = k.x; a[i * 3 + 1] = k.y ?? t.height(k.x, k.z) + (k.agl ?? 50); a[i * 3 + 2] = k.z; });
  return a;
};
/** Resolve and validate a shot against the terrain as it is NOW. Returns the largest correction, in metres. */
export function compileShot(t: TerrainQuery, shot: Shot, pos: PathTable, look: PathTable) {
  catmullInto(pos, resolveKeys(t, shot.path)); catmullInto(look, resolveKeys(t, shot.look)); look.bake();
  const lifted = pos.liftAbove(t, shot.clearance + 1, 5), k = shot.perceptual ?? .4;
  for (let i = 0; i < pos.n; i++) pos.weight[i] = Math.pow(1 / Math.max(20, pos.raw[i * 3 + 1] - t.height(pos.raw[i * 3], pos.raw[i * 3 + 2])), k);
  // local height is noisy: smooth the speed profile so it never surges over single boulders
  const w = Math.round(pos.n * .05), src = Float64Array.from(pos.weight);
  for (let i = 0; i < pos.n; i++) { let m = 0; for (let j = -w; j <= w; j++) m += src[clamp(i + j, 0, pos.n - 1)]; pos.weight[i] = m / (2 * w + 1); }
  pos.bake(true); return lifted;
}
