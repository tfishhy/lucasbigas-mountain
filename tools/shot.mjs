// Headless screenshot in the installed Chrome, on the real GPU.
import { chromium } from 'playwright-core';
const [url, out, ...r] = process.argv.slice(2); const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i].slice(2)] = r[i + 1];
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: +(o.w ?? 1920), height: +(o.h ?? 1080) } });
p.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning' || t.startsWith('[')) console.log(m.type() + ': ' + t.slice(0, 3000)); }); p.on('pageerror', e => console.log('PAGEERROR ' + e.stack));
await p.goto(url); if (o.until) await p.waitForFunction(o.until, null, { timeout: +(o.timeout ?? 45000) }).catch(e => console.log('until: ' + e.message));
await p.waitForTimeout(+(o.wait ?? 1500));
if (o.eval) { console.log('eval:', JSON.stringify(await p.evaluate(o.eval))); await p.waitForTimeout(+(o.wait2 ?? 800)); }
await p.screenshot({ path: out }); await b.close();
