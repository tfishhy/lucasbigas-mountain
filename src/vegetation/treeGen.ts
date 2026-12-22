import * as THREE from 'three';
import { rng, lerp } from './rand';
/** Growth parameters of one tree variant; lengths in metres at instance scale 1. */
export interface TreeSpec {
  seed: number; height: number; stems: number; spread: number; twist: number; lean: number; trunkR: number;
  crownBase: number; crownR: number; profile: (u: number) => number; branches: number; layers: number; layering: number;
  rise: [number, number]; leaf: number; dead?: boolean; deadTwigs: number;
}
const dome = (u: number) => (.5 + .5 * Math.sin(Math.PI * Math.min(1, u * .8 + .16))) * (1 - .84 * Math.pow(u, 2.6));
const umbrella = (u: number) => (.45 + .62 * Math.pow(u, .7)) * (1 - .72 * Math.pow(u, 3.6));
const irregular = (u: number) => (.62 + .38 * Math.sin(u * 14 + 1)) * (1 - .8 * Math.pow(u, 2.4));
export const SPECS: TreeSpec[] = [
  { seed: 11, height: 14, stems: 1, spread: .1, twist: .16, lean: .05, trunkR: .19, crownBase: .33, crownR: 3.5, profile: dome, branches: 34, layers: 9, layering: .55, rise: [.25, .95], leaf: 1.2, deadTwigs: 5 },
  { seed: 27, height: 16, stems: 1, spread: .1, twist: .2, lean: .08, trunkR: .2, crownBase: .48, crownR: 3.6, profile: irregular, branches: 27, layers: 7, layering: .8, rise: [.12, .7], leaf: 1.2, deadTwigs: 9 },
  { seed: 35, height: 8.5, stems: 3, spread: .5, twist: .34, lean: .16, trunkR: .14, crownBase: .34, crownR: 3.9, profile: umbrella, branches: 36, layers: 5, layering: .75, rise: [.12, .5], leaf: 1.1, deadTwigs: 8 },
  { seed: 43, height: 12, stems: 2, spread: .24, twist: .24, lean: .1, trunkR: .165, crownBase: .34, crownR: 3.5, profile: dome, branches: 38, layers: 8, layering: .65, rise: [.2, .85], leaf: 1.15, deadTwigs: 7 },
  { seed: 58, height: 3.1, stems: 5, spread: 1.0, twist: .5, lean: .35, trunkR: .085, crownBase: .12, crownR: 2.5, profile: dome, branches: 46, layers: 4, layering: .4, rise: [.1, .7], leaf: .8, deadTwigs: 6 },
  { seed: 66, height: 10, stems: 1, spread: .2, twist: .3, lean: .14, trunkR: .2, crownBase: .3, crownR: 2.7, profile: irregular, branches: 15, layers: 12, layering: 0, rise: [.3, .9], leaf: 1.5, dead: true, deadTwigs: 14 },
];
export interface TreeMesh { geometry: THREE.BufferGeometry; tris: number; /** bounds */ height: number; radius: number; ellC: THREE.Vector3; ellR: THREE.Vector3; }
type V = THREE.Vector3; const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
interface Cluster { p: V; d: V; s: number; ph: number; fl: number; ao: number; bare: boolean }
class Builder {
  p: number[] = []; n: number[] = []; uv: number[] = []; d: number[] = []; i: number[] = [];
  vert(p: V, n: V, u: number, v: number, flex: number, ph: number, ao: number, bark: number) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.d.push(flex, ph, ao, bark); return this.p.length / 3 - 1; }
  tube(path: V[], rad: number[], sides: number, flex: (t: number) => number, ph: number, ao: (p: V) => number) {
    const T = v3(), A = v3(), B = v3(), N = v3(), P = v3(); let prev = -1, len = 0; A.set(1, 0, .3).normalize();
    for (let k = 0; k < path.length; k++) {
      T.subVectors(path[Math.min(k + 1, path.length - 1)], path[Math.max(k - 1, 0)]).normalize(); B.crossVectors(T, A); if (B.lengthSq() < 1e-4) B.set(0, 0, 1); B.normalize(); A.crossVectors(B, T).normalize();
      if (k) len += path[k].distanceTo(path[k - 1]); const f = flex(k / (path.length - 1)); let first = -1;
      for (let s = 0; s <= sides; s++) { const a = s / sides * Math.PI * 2; N.copy(A).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); P.copy(path[k]).addScaledVector(N, rad[k]); const q = this.vert(P, N, s / sides, len, f, ph, ao(P), 1); if (first < 0) first = q; }
      if (prev >= 0) for (let s = 0; s < sides; s++) this.i.push(prev + s, prev + s + 1, first + s, prev + s + 1, first + s + 1, first + s);
      prev = first;
    }
  }
}
export function buildTree(sp: TreeSpec, lod: 0 | 1): TreeMesh {
  const r = rng(sp.seed * 7919), b = new Builder(), H = sp.height, up = v3(0, 1, 0); const clusters: Cluster[] = [];
  const tubes: { path: V[]; rad: number[]; sides: number; f0: number; f1: number; ph: number; lv: number }[] = [];
  const at = (path: V[], t: number, out: V) => { const x = Math.min(.9999, Math.max(0, t)) * (path.length - 1), i = Math.floor(x); return out.copy(path[i]).lerp(path[i + 1], x - i); };
  const stems: { path: V[]; rad: number[]; top: number }[] = [];
  const az0 = r() * 6.28;
  for (let s = 0; s < sp.stems; s++) {
    const az = az0 + s / sp.stems * 6.283 + (r() - .5), top = s ? lerp(.72, .97, r()) : 1, n = 12, path: V[] = [], rad: number[] = [], r0 = sp.trunkR * (s ? .8 : 1);
    const p = v3(Math.cos(az) * .12 * s, -.35, Math.sin(az) * .12 * s), d = v3(Math.cos(az) * (sp.spread * (s ? 1 : .5) + sp.lean), 1, Math.sin(az) * (sp.spread * (s ? 1 : .5) + sp.lean)).normalize();
    for (let k = 0; k <= n; k++) {
      const t = k / n; path.push(p.clone()); rad.push(r0 * (Math.pow(1 - t, .85) * .95 + .05) * (1 + .75 * Math.exp(-t * H * 1.7)));
      p.addScaledVector(d, (H * top + .35) / n / Math.max(.75, d.y)); d.x += (r() - .5) * sp.twist * 2; d.z += (r() - .5) * sp.twist * 2; d.lerp(up, .16).normalize();
    }
    stems.push({ path, rad, top }); tubes.push({ path, rad, sides: lod ? 5 : 8, f0: 0, f1: .25, ph: r(), lv: 0 });
  }
  const P = v3(), D = v3(), S = v3();
  for (let i = 0; i < sp.branches; i++) {
    let u = (i + r()) / sp.branches; const lay = (Math.floor(u * sp.layers) + .55) / sp.layers; u = lerp(u, lay, sp.layering * (1 - u * u * .8));
    const st = stems[i % stems.length], t = sp.crownBase + (1 - sp.crownBase) * u * .97; at(st.path, t, P); const tr = st.rad[Math.min(12, Math.round(t * 12))];
    const az = i * 2.39996 + (r() - .5) * .9, L = sp.crownR * sp.profile(u) * (.5 + .75 * r()) / (1 + (stems.length > 1 ? .25 : 0)), ph = r(); if (L < .15) continue;
    let el = lerp(sp.rise[0], sp.rise[1], u * u) + (r() - .5) * .35, a = az; const n = 6, path: V[] = [], rad: number[] = []; const br = Math.min(tr * .62, .02 + L * .017);
    const p = P.clone(); const cut = sp.dead ? .35 + r() * .6 : 1;
    for (let k = 0; k <= n; k++) { path.push(p.clone()); rad.push(br * (1 - k / n * .85)); D.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)); p.addScaledVector(D, L * cut / n); el = el * .8 + (r() - .5) * .3; a += (r() - .5) * .45; }
    tubes.push({ path, rad, sides: lod ? 3 : 5, f0: .2, f1: .65, ph, lv: 1 });
    const nSub = Math.max(3, Math.round(L * 2.5));
    for (let s = 0; s < nSub; s++) {
      const q = .22 + .78 * (s + r() * .7) / nSub; at(path, q, P); const side = s & 1 ? 1 : -1, sa = a * .3 + az * .7 + side * (.55 + r() * .6), sl = (.25 + .34 * L * (1.15 - q * .7)) * (.7 + r() * .6), se = (r() - .35) * .35;
      const sub: V[] = [P.clone()], sr = [br * (1 - q * .8) * .6, .008, .004]; D.set(Math.cos(sa) * Math.cos(se), Math.sin(se), Math.sin(sa) * Math.cos(se));
      sub.push(P.clone().addScaledVector(D, sl * .5)); S.copy(D); S.y += (r() - .5) * .3; sub.push(sub[1].clone().addScaledVector(S.normalize(), sl * .5));
      if (sp.dead) { if (r() < .45) tubes.push({ path: sub, rad: sr, sides: 3, f0: .5, f1: .8, ph, lv: 2 }); continue; }
      tubes.push({ path: sub, rad: sr, sides: 3, f0: .5, f1: .9, ph, lv: 2 });
      clusters.push({ p: sub[2].clone(), d: D.clone(), s: sp.leaf * (.75 + r() * .45), ph: r(), fl: .85, ao: 1, bare: false });
      if (sl > .85) clusters.push({ p: sub[1].clone(), d: D.clone().applyAxisAngle(up, (r() - .5) * 1.4), s: sp.leaf * (.6 + r() * .4), ph: r(), fl: .7, ao: 1, bare: false });
    }
    if (!sp.dead) clusters.push({ p: path[n].clone(), d: D.set(Math.cos(a), .1, Math.sin(a)).normalize().clone(), s: sp.leaf * (.8 + r() * .4), ph: r(), fl: 1, ao: 1, bare: false });
  }
  if (!sp.dead) for (const st of stems) for (let k = 0; k < 4; k++) { const a = k * 1.7 + r(); at(st.path, 1 - k * .02, P); clusters.push({ p: P.clone(), d: v3(Math.cos(a), .7, Math.sin(a)).normalize(), s: sp.leaf * .8, ph: r(), fl: .8, ao: 1, bare: false }); }
  for (let k = 0; k < sp.deadTwigs; k++) { const t = sp.dead ? .3 + r() * .7 : sp.crownBase * (.45 + r() * .9), a = r() * 6.28; at(stems[k % stems.length].path, t, P); clusters.push({ p: P.clone().add(v3(Math.cos(a) * .5, .1, Math.sin(a) * .5)), d: v3(Math.cos(a), .25 + r() * .5, Math.sin(a)).normalize(), s: Math.min(sp.leaf * 1.1, H * .3), ph: r(), fl: .6, ao: 1, bare: true }); }
  // crown ellipsoid from the foliage distribution
  const box = new THREE.Box3(); for (const c of clusters) if (!c.bare || sp.dead) box.expandByPoint(c.p); const ellC = box.getCenter(v3()), ellR = box.getSize(v3()).multiplyScalar(.5).addScalar(sp.leaf * .45); ellR.x = ellR.z = (ellR.x + ellR.z) / 2;
  // occlusion of each cluster by the foliage above and around it
  const occ = (p: V, self: Cluster | null) => { let o = 0; for (const c of clusters) { if (c === self || c.bare) continue; const dx = c.p.x - p.x, dy = c.p.y - p.y, dz = c.p.z - p.z, d2 = dx * dx + dy * dy + dz * dz + .25, w = dy / Math.sqrt(d2) * .62 + .38; if (w > 0) o += w * c.s * c.s / (d2 + c.s * c.s * .6); } return Math.exp(-o * (sp.dead ? 0 : .072)); };
  for (const c of clusters) c.ao = occ(c.p, c) * (.62 + .5 * c.ph);
  const barkAO = (p: V) => .25 + .75 * Math.min(1, occ(p, null) * 1.3);
  const aoCache = lod ? () => .55 : barkAO;
  for (const t of tubes) { if (lod && t.lv === 2 && !sp.dead) continue; if (lod && t.lv === 1) { t.path = [t.path[0], t.path[3], t.path[6]]; t.rad = [t.rad[0], t.rad[3], t.rad[6]]; } const cheap = t.lv === 2 ? barkAO(t.path[0]) : 0; b.tube(t.path, t.rad, t.sides, x => lerp(t.f0, t.f1, x), t.ph, t.lv === 2 ? () => cheap : t.lv === 0 ? barkAO : aoCache); }
  const J = v3(), X = v3(), Y = v3(), Z = v3(), N = v3(), Q = v3(), sph = v3();
  let ci = 0;
  for (const c of clusters) {
    ci++; const ja = c.ph * 97; J.set(Math.sin(ja), Math.sin(ja * 2.3) * .5, Math.cos(ja * 1.7)); const cards = c.bare ? 2 : 3;
    for (let k = 0; k < cards; k++) {
      const h1 = r(), h2 = r(), h3 = r(), h4 = r(); // always drawn, so both LODs share the random stream
      if (lod && (c.bare ? k > 0 : (k + ci) % 5 > 1)) continue;
      const roll = c.bare ? k * 1.5 + h1 : k === 0 ? (h1 - .5) * .7 : (k === 1 ? 1 : -1) * (.75 + h1 * .55), s = c.s * (lod && !c.bare ? 1.42 : 1) * (.88 + h4 * .3);
      Z.copy(c.d); if (!c.bare) { Z.y = Z.y * .5 + (h2 - .5) * .5; Z.applyAxisAngle(up, (h3 - .5) * .9); } Z.normalize(); X.crossVectors(Z, up).normalize().applyAxisAngle(Z, roll); Y.crossVectors(X, Z).normalize(); if (Y.y < 0) Y.negate();
      const tile = c.bare ? 4 : h3 < .16 ? 7 : Math.floor(h2 * 3.99), tx = (tile % 4) / 4, ty = (tile >> 2) / 2, rows = lod ? 1 : 2, fx = h1 < .5 ? 1 : 0; let base = -1;
      for (let row = 0; row <= rows; row++) for (let q = 0; q < 2; q++) {
        const v = row / rows, u = q; Q.copy(c.p).addScaledVector(Z, (v - .38) * s).addScaledVector(X, (u - .5) * s).addScaledVector(Y, -(v - .5) * (v - .5) * s * .35 * (lod ? 0 : 1));
        sph.set((Q.x - ellC.x) / ellR.x, (Q.y - ellC.y) / ellR.y + .25, (Q.z - ellC.z) / ellR.z).normalize(); N.copy(sph).multiplyScalar(.7).addScaledVector(Y, .45).addScaledVector(J, .42).normalize();
        const edge = Math.min(1, Math.hypot((Q.x - ellC.x) / ellR.x, (Q.y - ellC.y) / ellR.y, (Q.z - ellC.z) / ellR.z)); const ao = c.ao * lerp(.6, 1.05, edge * .6 + v * .4);
        const id = b.vert(Q, N, tx + (fx ? 1 - u : u) / 4, ty + v / 2, c.fl * (.8 + .3 * v), c.ph, Math.min(1, ao), c.bare ? .5 : 0); if (base < 0) base = id;
      }
      for (let row = 0; row < rows; row++) { const o = base + row * 2; b.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.n.map(x => Math.round(x * 127))), 3, true));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(b.d.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255))), 4, true)); g.setIndex(b.i);
  let rad = 0, top = 0; for (let i = 0; i < b.p.length; i += 3) { rad = Math.max(rad, Math.hypot(b.p[i], b.p[i + 2])); top = Math.max(top, b.p[i + 1]); }
  return { geometry: g, tris: b.i.length / 3, height: top, radius: rad, ellC, ellR };
}
/** Unit clump of upright bent cards; the atlas tile is picked per instance (uv are tile-local). */
export function buildShrub(): TreeMesh {
  const r = rng(77), b = new Builder(), N = v3(), Q = v3();
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2 + r() * .5, out = k < 3 ? .05 : .2, lean = k < 3 ? .12 : .5, dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, w = .95 + r() * .2, h = k < 3 ? 1 : .8; let base = -1;
    for (let row = 0; row <= 2; row++) for (let q = 0; q < 2; q++) { const v = row / 2, o = out + lean * v * v * .8; Q.set(dx * o + sx * (q - .5) * w, v * h * (1 - lean * v * .25) - .04, dz * o + sz * (q - .5) * w); N.set(Q.x * .9, .55 + v * .5, Q.z * .9).normalize(); const id = b.vert(Q, N, k & 1 ? q : 1 - q, v, v * v, r(), .3 + .7 * v, 0); if (base < 0) base = id; }
    for (let row = 0; row < 2; row++) { const o = base + row * 2; b.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('aData', new THREE.Float32BufferAttribute(b.d, 4)); g.setIndex(b.i);
  return { geometry: g, tris: b.i.length / 3, height: 1, radius: .8, ellC: v3(0, .4, 0), ellR: v3(.8, .6, .8) };
}
