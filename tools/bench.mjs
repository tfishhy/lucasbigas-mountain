// Honest GPU cost per quality preset. node tools/bench.mjs [--url http://localhost:4173/] [--w 1920 --h 1080]
// Adaptive resolution is off, nothing else should be using the GPU. Prints median and 95th percentile of raw timer queries.
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const o = {}; process.argv.slice(2).forEach((a, i, l) => { if (a.startsWith('--')) o[a.slice(2)] = l[i + 1]; }); const V = JSON.parse(readFileSync('tools/views.json', 'utf8')), names = (o.views ?? 'hero,tres,valley,overcast').split(',');
const b = await chromium.launchPersistentContext(process.env.TEMP + '/fitz-roy-tools', { viewport: { width: +(o.w ?? 1920), height: +(o.h ?? 1080) }, channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage(); p.on('requestfailed', (r) => console.log('failed ' + r.url())); p.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()); }); p.on('pageerror', (e) => console.log('PAGEERROR ' + e.message)); const t0 = Date.now();
await p.goto((o.url ?? 'http://localhost:4173/') + '?free'); await p.waitForFunction('window.engine?.loading.ready', null, { timeout: 110000 }); console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1), 's');
console.log(await p.evaluate(() => { const g = engine.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); }));
for (const q of (o.q ?? 'low,balanced,high,ultra').split(',')) for (const k of names) console.log(q.padEnd(9), k.padEnd(9), await p.evaluate(async ([v, q]) => {
  const e = engine, w = (ms) => new Promise((r) => setTimeout(r, ms)); e.setQuality(q); e.applyPreset(v.preset); e.anim = null; Object.assign(e.env, e.defaults, v.env ?? {}); e.override = { p: v.p, t: v.t, fov: v.fov ?? 46 }; await w(1700);
  const s = [], f = []; let l = performance.now(); const end = l + 1500; while (performance.now() < end) { e.perf.gpuMs = null; await new Promise(requestAnimationFrame); const n = performance.now(); f.push(n - l); l = n; if (e.perf.gpuMs !== null) s.push(e.perf.gpuMs); } const Q = (a, x) => a.sort((m, n) => m - n)[Math.min(a.length - 1, Math.floor(a.length * x))]?.toFixed(1);
  return `${e.iw}x${e.ih}  gpu median ${Q(s, .5)}  p95 ${Q(s, .95)} ms (${s.length} samples)  frame median ${Q(f, .5)}  p95 ${Q(f, .95)} ms  tris ${(e.telemetry().triangles / 1e6).toFixed(2)}M`;
}, [V[k], q]));
await b.close();
