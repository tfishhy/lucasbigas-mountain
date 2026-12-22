// GPU cost of each system at a fixed resolution, by switching it off. node tools/profile.mjs [view,view] [--w 1920 --h 1080 --q high]
// Uses timer queries on the real GPU; close other GPU work first.
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [names = 'hero', ...r] = process.argv.slice(2), o = {}; for (let i = 0; i < r.length; i += 2) o[r[i].slice(2)] = r[i + 1]; const V = JSON.parse(readFileSync('tools/views.json', 'utf8'));
const b = await chromium.launchPersistentContext(process.env.TEMP + '/fitz-roy-tools', { viewport: { width: +(o.w ?? 1920), height: +(o.h ?? 1080) }, channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage(); await p.goto((o.url ?? 'http://localhost:4173/') + '?free'); await p.waitForFunction('window.engine?.loading.ready', null, { timeout: 110000 });
for (const k of names.split(',')) console.log(k, JSON.stringify(await p.evaluate(async ([v, q]) => {
  const e = engine, w = (ms) => new Promise((r) => setTimeout(r, ms)); e.setQuality(q); e.applyPreset(v.preset); e.anim = null; Object.assign(e.env, e.defaults, v.env ?? {}); e.override = { p: v.p, t: v.t, fov: v.fov ?? 46 }; await w(2200);
  const m = async () => { await w(120); const s = []; for (let i = 0; i < 14; i++) { e.perf.gpuMs = null; await w(34); if (e.perf.gpuMs !== null) s.push(e.perf.gpuMs); } s.sort((a, b) => a - b); return +(s[s.length >> 1] ?? -1).toFixed(1); };
  const nop = () => {}, out = { size: e.iw + 'x' + e.ih, all: await m() }; const off = async (n, a, b) => { a(); out['-' + n] = +(out.all - await m()).toFixed(1); b(); };
  await off('terrain', () => { e.tiles.mesh.visible = false; }, () => { e.tiles.mesh.visible = true; }); { const f = e.ground.render; await off('ground', () => { e.ground.render = nop; }, () => { e.ground.render = f; }); } await off('trees', () => { e.vegetation.object.visible = false; }, () => { e.vegetation.object.visible = true; }); await off('rocks', () => { e.rocks.object.visible = false; }, () => { e.rocks.object.visible = true; }); await off('water', () => { e.water.object.visible = false; }, () => { e.water.object.visible = true; });
  const vp = e.volumetrics; for (const n of ['march', 'temporal', 'composite', 'envPass']) { const f = vp[n].render; await off(n, () => { vp[n].render = nop; }, () => { vp[n].render = f; }); } const pr = e.post.render; await off('post', () => { e.post.render = nop; }, () => { e.post.render = pr; }); return out;
}, [V[k], o.q ?? 'high'])));
await b.close();
