// Start-up time with an empty browser cache and no compiled shaders. node tools/cold.mjs [url]
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); let bytes = 0;
p.on('response', async (r) => { bytes += +(r.headers()['content-length'] ?? 0); if (r.status() >= 400) console.log(r.status(), r.url()); }); p.on('pageerror', (e) => console.log('PAGEERROR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 200)); }); const t = Date.now();
await p.goto(process.argv[2] ?? 'http://localhost:4173/'); await p.waitForFunction('window.engine?.loading.ready', null, { timeout: 110000 }); console.log('cold start', ((Date.now() - t) / 1000).toFixed(1), 's, transferred', (bytes / 1e6).toFixed(1), 'MB (content-length)'); await b.close();
