import { hash01 } from './rand';
export const SIDE = 32, CAND = SIDE * SIDE, STRIDE = 5;
/** Writes x,y,z,packA,packB at out[o]; returns false to reject the candidate. */
export type PlaceFn = (x: number, z: number, rank: number, cx: number, cz: number, i: number, out: Float32Array, o: number) => boolean;
export interface Cell { cx: number; cz: number; used: boolean; built: number; count: number; data: Float32Array; cand: Uint16Array; ymin: number; ymax: number; yc: number; rehash: number; dist: number; }
/** Owen-scrambled quadtree orders: every prefix of a cell's candidate list is an even, irregular subset of the cell. */
const ORDERS: Uint16Array[] = (() => {
  const res: Uint16Array[] = []; const perm = [0, 1, 2, 3];
  for (let s = 0; s < 8; s++) {
    const o = new Uint16Array(CAND);
    for (let n = 0; n < CAND; n++) {
      let x = 0, y = 0, path = 1, m = n; for (let l = 0; l < 5; l++) {
        const d = m & 3; m >>= 2; for (let k = 0; k < 4; k++) perm[k] = k; for (let k = 3; k > 0; k--) { const j = Math.floor(hash01(path, k, 900 + s) * (k + 1)), t = perm[k]; perm[k] = perm[j]; perm[j] = t; }
        const q = perm[d]; x = x * 2 + (q & 1); y = y * 2 + (q >> 1); path = path * 4 + d;
      } o[n] = y * SIDE + x;
    } res.push(o);
  } return res;
})();
/** Toroidal grid of cells around the camera, filled in amortised steps, nearest first. */
export class Scatter {
  private dim: number; private slots: Cell[] = []; private offs: Int16Array; readonly visible: Cell[]; private pending: Cell[]; private nPending = 0; readonly cellCount: number;
  busy = false;
  constructor(readonly cell: number, readonly radius: number, private place: PlaceFn, private height: (x: number, z: number) => number, private yPad: number) {
    const n = Math.ceil(radius / cell) + 1; this.dim = n * 2 + 1; const list: [number, number][] = [];
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * cell <= radius) list.push([i, j]);
    list.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]); this.offs = new Int16Array(list.flat()); this.cellCount = list.length;
    const empty = new Float32Array(0), e2 = new Uint16Array(0);
    for (let k = 0; k < this.dim * this.dim; k++) this.slots.push({ cx: 0, cz: 0, used: false, built: 0, count: 0, data: empty, cand: e2, ymin: 0, ymax: 0, yc: 0, rehash: -1, dist: 0 });
    this.visible = this.slots.slice(0, list.length); this.pending = this.slots.slice(0, list.length);
  }
  reset() { for (const s of this.slots) s.used = false; }
  /** terrain resolution changed: re-seat existing instances on the new surface */
  reseat() { for (const s of this.slots) if (s.used) { s.rehash = 0; s.yc = this.height((s.cx + .5) * this.cell, (s.cz + .5) * this.cell); } }
  /** Refreshes cells and builds missing candidates within budget (ms). frac(d) = fraction of candidates wanted at distance d. Cells land in `cellsInRange` order (near to far). */
  update(x: number, y: number, z: number, budget: number, frac: (d: number) => number): number {
    const c = this.cell, cx0 = Math.floor(x / c), cz0 = Math.floor(z / c), D = this.dim; let n = 0; this.nPending = 0;
    for (let k = 0; k < this.offs.length; k += 2) {
      const cx = cx0 + this.offs[k], cz = cz0 + this.offs[k + 1]; const s = this.slots[((cz % D) + D) % D * D + ((cx % D) + D) % D];
      if (!s.used || s.cx !== cx || s.cz !== cz) { s.used = true; s.cx = cx; s.cz = cz; s.built = 0; s.count = 0; s.rehash = -1; s.yc = this.height((cx + .5) * c, (cz + .5) * c); s.ymin = s.yc - 1; s.ymax = s.yc + this.yPad; }
      const dx = Math.max(cx * c - x, 0, x - (cx + 1) * c), dz = Math.max(cz * c - z, 0, z - (cz + 1) * c), dy = Math.max(s.ymin - y, 0, y - s.ymax); s.dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (s.dist > this.radius) continue; this.visible[n++] = s;
      if (s.built < Math.min(CAND, Math.ceil(frac(s.dist) * CAND)) || s.rehash >= 0) this.pending[this.nPending++] = s;
    }
    this.busy = this.nPending > 0; if (this.nPending) this.build(performance.now() + budget, frac); return n;
  }
  private build(end: number, frac: (d: number) => number) {
    const c = this.cell, step = c / SIDE;
    for (let p = 0; p < this.nPending; p++) {
      const s = this.pending[p]; if (!s.data.length) { s.data = new Float32Array(CAND * STRIDE); s.cand = new Uint16Array(CAND); }
      while (s.rehash >= 0) { const e = Math.min(s.count, s.rehash + 64); for (let i = s.rehash; i < e; i++) { const o = i * STRIDE; s.data[o + 1] = this.height(s.data[o], s.data[o + 2]) - .15; } s.rehash = e >= s.count ? -1 : e; if (performance.now() > end) return; }
      const want = Math.min(CAND, Math.ceil(frac(s.dist) * CAND * 1.06)), order = ORDERS[(hash01(s.cx, s.cz, 5) * 8) | 0];
      while (s.built < want) {
        const e = Math.min(want, s.built + 32);
        for (let i = s.built; i < e; i++) {
          const q = order[i], jx = hash01(s.cx * 1024 + q, s.cz, 1), jz = hash01(s.cx * 1024 + q, s.cz, 2); const o = s.count * STRIDE;
          if (this.place((s.cx + ((q % SIDE) + .5 + (jx - .5) * 1.25) / SIDE) * c, (s.cz + ((q / SIDE | 0) + .5 + (jz - .5) * 1.25) / SIDE) * c, i / CAND, s.cx, s.cz, q, s.data, o)) {
            const y = s.data[o + 1]; if (!s.count) { s.ymin = y; s.ymax = y + this.yPad; } else { if (y < s.ymin) s.ymin = y; if (y + this.yPad > s.ymax) s.ymax = y + this.yPad; } s.cand[s.count++] = i;
          }
        } s.built = e; if (performance.now() > end) return;
      }
    } void step;
  }
  /** number of leading instances whose candidate index is below frac */
  static prefix(s: Cell, frac: number): number { if (frac >= 1) return s.count; const lim = frac * CAND; let lo = 0, hi = s.count; while (lo < hi) { const m = (lo + hi) >> 1; if (s.cand[m] < lim) lo = m + 1; else hi = m; } return lo; }
}
