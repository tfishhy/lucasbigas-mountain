import * as THREE from 'three';
import { rng } from './rand';
/**
 * Procedural foliage atlas, 4x2 tiles. Channels: R = leaf tone (< .2 means twig wood), G,B = leaf tilt, A = coverage.
 * Tiles: 0-3 beech sprays (seen from above, stem at the bottom), 4 bare twigs, 5 tussock grass, 6 low shrub, 7 sparse spray.
 * Mips are built here so that every tile keeps the alpha-tested coverage of its level 0.
 */
export const TILES_X = 4, TILES_Y = 2, T = 512;
export function buildFoliageAtlas(anisotropy = 4): THREE.DataTexture {
  const c = document.createElement('canvas'); c.width = T; c.height = T; const g = c.getContext('2d', { willReadFrequently: true })!;
  const W = T * TILES_X, H = T * TILES_Y; const base = new Uint8Array(W * H * 4);
  const col = (v: number, nx: number, ny: number) => `rgb(${Math.round(v * 255)},${Math.round((nx * .5 + .5) * 255)},${Math.round((ny * .5 + .5) * 255)})`;
  for (let tile = 0; tile < 8; tile++) {
    const r = rng(911 + tile * 77); g.clearRect(0, 0, T, T); g.lineCap = 'round';
    if (tile === 5) grass(r); else if (tile === 4) bare(r); else if (tile === 6) shrub(r); else spray(r, tile === 7 ? .62 : 1);
    const px = g.getImageData(0, 0, T, T).data; const ox = (tile % 4) * T, oy = (tile >> 2) * T;
    // canvas row 0 is the top; texture v goes up
    for (let y = 0; y < T; y++) base.set(px.subarray((T - 1 - y) * T * 4, (T - y) * T * 4), ((oy + y) * W + ox) * 4);
  }
  function line(x0: number, y0: number, x1: number, y1: number, w: number, v: number) { g.strokeStyle = col(v, 0, 0); g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (y1 - y0) * .05, (y0 + y1) / 2, x1, y1); g.stroke(); }
  function leaf(r: () => number, x: number, y: number, a: number, s: number, tone: number) {
    if (x < 12 || y < 12 || x > T - 12 || y > T - 12) return;
    const n = r() * 6.283, m = r() * .75, w = s * (.5 + r() * .22) * (1 - m * .25);
    const v = Math.min(1, Math.max(.3, tone + (r() - .5) * .28));
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col(v, Math.cos(n) * m, Math.sin(n) * m);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(s * .35, -w * 1.25, s * 1.35, -w * 1.05, s * 1.9, 0); g.bezierCurveTo(s * 1.35, w * 1.05, s * .35, w * 1.25, 0, 0); g.fill();
    g.strokeStyle = col(Math.min(1, v + .1), Math.cos(n) * m, Math.sin(n) * m); g.lineWidth = .8; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 1.6, 0); g.stroke(); g.restore();
  }
  function leafyTwig(r: () => number, x: number, y: number, a: number, len: number, tone: number, dens: number) {
    let px = x, py = y, side = 1; const step = 4.9;
    for (let d = 0; d < len; d += step) {
      a += (r() - .5) * .16; const nx = px + Math.cos(a) * step, ny = py + Math.sin(a) * step; line(px, py, nx, ny, 1.2 * (1 - d / len) + 1.5, .09); px = nx; py = ny; side = -side;
      if (r() < dens) leaf(r, px, py, a + side * (.7 + r() * .5), 3.9 + r() * 2.1, tone);
      if (r() < dens * .45) leaf(r, px, py, a - side * (.5 + r() * .8), 3.4 + r() * 1.9, tone + .06);
    }
    leaf(r, px, py, a, 5, tone + .1);
  }
  function spray(r: () => number, dens: number) {
    // three depth passes: shaded lower twigs first, bright upper ones last
    for (let pass = 0; pass < 3; pass++) {
      const tone = .42 + pass * .17; let x = T / 2 + (r() - .5) * 30, y = T - 8, a = -Math.PI / 2 + (r() - .5) * .3, side = r() < .5 ? -1 : 1; const L = 420;
      for (let d = 0; d < L; d += 14) {
        a += (r() - .5) * .22; a += (-Math.PI / 2 - a) * .12; const nx = x + Math.cos(a) * 14, ny = y + Math.sin(a) * 14; line(x, y, nx, ny, 5 * (1 - d / L) + 1, .1); x = nx; y = ny; side = -side;
        const u = d / L, len = 215 * Math.pow(Math.sin(Math.PI * Math.min(1, u * .82 + .16)), .8) * (.32 + r() * .95);
        if (r() < .34 + (1 - dens) * .4) continue;
        const sa = a + side * (.75 + r() * .4), ex = x + Math.cos(sa) * len, ey = y + Math.sin(sa) * len; line(x, y, (x + ex) / 2, (y + ey) / 2, 2, .1);
        leafyTwig(r, x + Math.cos(sa) * 10, y + Math.sin(sa) * 10, sa, len, tone, .9 * dens);
        for (let k = 0; k < 4; k++) { const q = .2 + k * .19 + r() * .1, s2 = k & 1 ? 1 : -1; if (r() < .8 * dens) leafyTwig(r, x + (ex - x) * q, y + (ey - y) * q, sa + s2 * (.6 + r() * .4), len * (.42 - k * .07), tone + .04, .9 * dens); }
      }
      leafyTwig(r, x, y, a, 40, tone + .1, dens);
    }
  }
  function twigRec(r: () => number, x: number, y: number, a: number, len: number, w: number, lv: number) {
    const n = 7; for (let i = 0; i < n; i++) {
      a += (r() - .5) * .42; const nx = x + Math.cos(a) * len / n, ny = y + Math.sin(a) * len / n; if (nx < 10 || nx > T - 10 || ny < 10) return;
      line(x, y, nx, ny, Math.max(1.9, w * (1 - i / n * .6)), .05 + r() * .12); x = nx; y = ny;
      if (lv > 0 && i > 0) twigRec(r, x, y, a + (i & 1 ? 1 : -1) * (.5 + r() * .5), len * (.35 + r() * .25), w * .5, lv - 1);
    }
  }
  function bare(r: () => number) { twigRec(r, T / 2, T - 4, -Math.PI / 2, 440, 9, 3); }
  function grass(r: () => number) {
    for (let i = 0; i < 620; i++) {
      const q = i / 620, a = -Math.PI / 2 + (r() + r() - 1) * 1.15, L = (190 + r() * 270) * (1 - .35 * q), x = T / 2 + (r() + r() - 1) * 95, y = T - 3;
      const ex = x + Math.cos(a) * L * 1.0, ey = y + Math.sin(a) * L, dr = (ex - x) * .35 + (r() - .5) * 40; const v = .34 + q * .4 + r() * .24;
      const gr = g.createLinearGradient(x, y, ex, ey); gr.addColorStop(0, col(v * .5, 0, 0)); gr.addColorStop(.5, col(v, dr / 200, 0)); gr.addColorStop(1, col(Math.min(1, v + .12), dr / 160, 0));
      g.strokeStyle = gr; g.lineWidth = 1.7 + r() * 1.7; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (ex - x) * .35, y + (ey - y) * .7, Math.min(T - 12, Math.max(12, ex + dr)), Math.max(12, ey + Math.abs(dr) * .4)); g.stroke();
    }
  }
  function shrub(r: () => number) {
    for (let i = 0; i < 46; i++) {
      const a = -Math.PI / 2 + (r() + r() - 1) * 1.25, L = 210 + r() * 230, x = T / 2 + (r() - .5) * 150, y = T - 3, q = i / 46;
      line(x, y, x + Math.cos(a) * L * .8, y + Math.sin(a) * L * .8, 3, .08);
      for (let k = 0; k < 6; k++) { const s = .2 + k * .14; leafyTwig(r, x + Math.cos(a) * L * s, y + Math.sin(a) * L * s, a + (k & 1 ? 1 : -1) * (.3 + r() * .7), 40 + r() * 40, .36 + q * .4, .85); }
    }
  }
  // ---- mips (alpha weighted colour, coverage preserving) ----
  const mips: { data: Uint8Array; width: number; height: number }[] = [];
  let w = W, h = H, f = new Float32Array(W * H * 4); // premultiplied
  for (let i = 0; i < f.length; i += 4) { const a = base[i + 3] / 255; f[i] = base[i] * a; f[i + 1] = base[i + 1] * a; f[i + 2] = base[i + 2] * a; f[i + 3] = a; }
  const cov0 = new Float32Array(8), mean = new Float32Array(8 * 3);
  for (let lv = 0; lv < 8; lv++) {
    const tw = w / TILES_X, out = new Uint8Array(w * h * 4);
    for (let t = 0; t < 8; t++) {
      const ox = (t % 4) * tw, oy = (t >> 2) * tw; const hist = new Uint32Array(257); let s0 = 0, s1 = 0, s2 = 0, sa = 0;
      for (let y = 0; y < tw; y++) for (let x = 0; x < tw; x++) { const i = ((oy + y) * w + ox + x) * 4; hist[Math.min(256, Math.round(f[i + 3] * 256))]++; s0 += f[i]; s1 += f[i + 1]; s2 += f[i + 2]; sa += f[i + 3]; }
      let thr = .5;
      if (lv === 0) { let n = 0; for (let b = 128; b <= 256; b++) n += hist[b]; cov0[t] = n / (tw * tw); mean[t * 3] = s0 / sa; mean[t * 3 + 1] = s1 / sa; mean[t * 3 + 2] = s2 / sa; }
      else { let n = 0, b = 256; for (; b > 8; b--) { n += hist[b]; if (n >= cov0[t] * tw * tw) break; } thr = Math.max(b / 256, .05); }
      const k = .5 / thr;
      for (let y = 0; y < tw; y++) for (let x = 0; x < tw; x++) {
        const i = ((oy + y) * w + ox + x) * 4, a = f[i + 3], e = 1e-3;
        for (let c2 = 0; c2 < 3; c2++) out[i + c2] = (f[i + c2] + mean[t * 3 + c2] * e) / (a + e); out[i + 3] = Math.min(255, a * k * 255);
      }
    }
    mips.push({ data: out, width: w, height: h });
    const nw = w >> 1, nh = h >> 1, nf = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const o = (y * nw + x) * 4, a = (y * 2 * w + x * 2) * 4, b = a + w * 4; for (let k = 0; k < 4; k++) nf[o + k] = (f[a + k] + f[a + 4 + k] + f[b + k] + f[b + 4 + k]) * .25; }
    w = nw; h = nh; f = nf;
  }
  const tex = new THREE.DataTexture(mips[0].data, W, H, THREE.RGBAFormat); tex.mipmaps = mips as unknown as typeof tex.mipmaps; tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = anisotropy; tex.needsUpdate = true; return tex;
}
