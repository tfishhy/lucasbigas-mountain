// Renders the demo from the app itself, one frame at a time with a fixed clock, so nothing depends on how fast this machine is.
//   node video/render.mjs still              three stills per shot -> video/out/still
//   node video/render.mjs [shot,shot]        60 fps lossless-ish clips -> video/out/<shot>.mp4
import { chromium } from 'playwright-core'; import { mkdirSync, writeFileSync } from 'node:fs'; import { spawn } from 'node:child_process'; import { SHOTS, BAR } from './shots.mjs';
const arg = process.argv[2], still = arg === 'still', only = still ? process.argv[3] : arg, FPS = 60, W = 1920, H = 1080; mkdirSync('video/out/still', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: still ? 1 : 1.5 })).newPage();
p.on('pageerror', (e) => console.log('PAGEERROR ' + e.message)); await p.goto((process.env.APP ?? 'http://localhost:4173/') + '?free'); await p.waitForFunction('window.engine?.loading.ready', null, { timeout: 110000 });
await p.evaluate(() => {
  const e = engine; e.renderer.setAnimationLoop(null); e.setQuality('ultra'); e.perf.adaptive = false; document.querySelector('#ui').style.display = 'none'; let now = performance.now(), S, G;
  const out = new OffscreenCanvas(1920, 1080), g = out.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high';
  const cr = (P, u) => { const n = P.length - 1, x = Math.min(u, .99999) * n, i = x | 0, f = x - i, q = (k) => P[Math.max(0, Math.min(n, k))]; const a = i ? q(i - 1) : q(0).map((v, k) => 2 * v - q(1)[k]), d = i + 2 <= n ? q(i + 2) : q(n).map((v, k) => 2 * v - q(n - 1)[k]); return q(i).map((v, k) => .5 * (2 * v + (q(i + 1)[k] - a[k]) * f + (2 * a[k] - 5 * v + 4 * q(i + 1)[k] - d[k]) * f * f + (3 * v - a[k] - 3 * q(i + 1)[k] + d[k]) * f * f * f)); };
  const pose = (u) => { const s = S, k = s.linear ? u : u * .86 + .14 * (u * u * (3 - 2 * u)), v = cr(s.P, k), t = cr(s.t, k); if (G) { const x = k * (G.length - 1), i = Math.min(x | 0, G.length - 2); v[1] = G[i] + (G[i + 1] - G[i]) * (x - i); } e.override = { p: v, t, fov: s.fov[0] + (s.fov[1] - s.fov[0]) * k }; for (const q of Object.keys(s.env0)) e.env[q] = s.env0[q] + (s.env1[q] - s.env0[q]) * u; if (s.env0.timeOfDay !== undefined) e.env.timeOfDay %= 24; };
  window.step = (u) => { pose(u); now += 1000 / 60; e.last = now - 1000 / 60; e.frame(now); };
  window.begin = async (s) => { S = s; G = null; e.post.eyeSpeed = s.linear ? 12 : 1.6; e.setProvenanceView(!!s.provenance); e.applyPreset(s.preset); e.anim = null; Object.assign(e.env, e.defaults, s.env0);
    if (s.p.some((q) => typeof q[1] === 'string')) { const c = s.p.map((q) => [q[0], +String(q[1]).replace('a', ''), q[2]]), n = 160, h = []; for (let i = 0; i <= n; i++) { const v = cr(c, i / n); let m = 0; for (const [a, d] of [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25]]) m = Math.max(m, e.terrain.height(v[0] + a, v[2] + d)); h.push(m + v[1]); } let a = h.map((_, i) => Math.max(...h.slice(Math.max(0, i - 8), i + 9))); for (let k = 0; k < 60; k++) a = a.map((v, i) => (a[Math.max(0, i - 1)] + v * 2 + a[Math.min(n, i + 1)]) / 4); G = a; s.P = c; } else s.P = s.p;
    await warm(0); };
  window.warm = async (u) => { e.post.reset(); for (let i = 0; i < 110; i++) { step(u); if (i % 4 === 0) await new Promise((r) => setTimeout(r, 6)); } };
  window.grab = async (q) => { g.drawImage(e.canvas, 0, 0, 1920, 1080); const b = await out.convertToBlob({ type: 'image/jpeg', quality: q }), a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
  window.shootFrame = async (u, q) => { step(u); return grab(q); };
});
for (const s of SHOTS) { if (only && !only.split(',').includes(s.id)) continue; const t0 = Date.now(), n = Math.round(s.bars * BAR * FPS); await p.evaluate((s) => begin(s), s);
  if (still) { for (const [i, u] of [.02, .5, .98].entries()) { await p.evaluate((u) => warm(u), u); writeFileSync(`video/out/still/${s.id}${i}.jpg`, Buffer.from(await p.evaluate((u) => shootFrame(u, .9), u), 'base64')); } console.log(s.id); continue; }
  const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p', `video/out/${s.id}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < n; i++) { const j = await p.evaluate(([u]) => shootFrame(u, .97), [i / (n - 1)]); if (!f.stdin.write(Buffer.from(j, 'base64'))) await new Promise((r) => f.stdin.once('drain', r)); }
  f.stdin.end(); await new Promise((r) => f.on('close', r)); console.log(s.id, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0), 's'); }
await b.close();
