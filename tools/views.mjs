// Capture several named views in one browser session. usage: node tools/views.mjs <outdir> <view,view|all> [--url ..] [--w --h --settle ms --scale 1]
// A view's y below zero means "that many metres above ground".
import { chromium } from 'playwright-core'; import { mkdirSync, readFileSync } from 'node:fs';
const [dir, names, ...r] = process.argv.slice(2); const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i].slice(2)] = r[i + 1];
const V = JSON.parse(readFileSync('tools/views.json', 'utf8')); mkdirSync(dir, { recursive: true });
const b = await chromium.launchPersistentContext(process.env.TEMP + '/patagonia-shots-' + (o.id ?? 0), { viewport: { width: +(o.w ?? 1600), height: +(o.h ?? 900) }, channel: 'chrome', headless: true, args: ['--use-angle=' + (process.env.ANGLE ?? 'd3d11'), '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage(); let n = 0;
p.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && n++ < 12) console.log(m.type() + ': ' + m.text().slice(0, 1800)); }); p.on('pageerror', e => console.log('PAGEERROR ' + e.stack));
await p.goto((o.url ?? 'http://localhost:4173/') + '?free'); await p.waitForFunction('window.engine?.loading.ready', null, { timeout: 110000 }).catch(e => console.log('load: ' + e.message.split('\n')[0]));
await p.evaluate(s => { document.querySelector('#ui').style.display = 'none'; engine.setQuality('high'); engine.ctx.quality.renderScale = s; }, +(o.scale ?? 1));
for (const k of names === 'all' ? Object.keys(V) : names.split(',')) {
  const v = V[k]; if (!v) { console.log('no view ' + k); continue; }
  await p.evaluate(v => { engine.applyPreset(v.preset); engine.anim = null; Object.assign(engine.env, engine.defaults, v.env ?? {}); engine.shadows.invalidate(); engine.override = { p: v.p, t: v.t, fov: v.fov ?? 46 }; engine.post.reset(); if (v.prov !== undefined) engine.setProvenanceView(v.prov); }, v);
  await p.waitForTimeout(+(o.settle ?? 1800)); await p.screenshot({ path: `${dir}/${k}.jpg`, type: 'jpeg', quality: 92, timeout: 60000 });
  const t = await p.evaluate(() => { const t = engine.telemetry(); return `gpu ${t.gpuMs?.toFixed(1)} ms  frame ${t.frameMs.toFixed(1)} ms  tris ${(t.triangles / 1e6).toFixed(2)}M  tiles ${t.tiles}  calls ${t.drawCalls}`; }); console.log(k.padEnd(14), t);
}
await b.close();
