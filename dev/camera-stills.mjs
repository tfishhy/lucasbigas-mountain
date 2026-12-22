// node dev/camera-stills.mjs <outDir> : start / middle / end of every shot on the ALOS DEM
import { chromium } from 'playwright-core';
const out = process.argv[2], b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } });
p.on('pageerror', e => console.log(e.stack)); await p.goto('http://localhost:5184/dev/camera.html?dem=1'); await p.waitForFunction('window.ready', null, { timeout: 60000 });
await p.addStyleTag({ content: '#ui,#hud{display:none!important}' });
for (const id of await p.evaluate(() => window.d.shots.map(s => s.id))) for (const f of [0, .35, .65, 1]) { await p.evaluate(([i, f]) => window.still(i, f), [id, f]); for (let k = 0; k < 3; k++) await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot(); await p.screenshot({ path: `${out}/${id}_${f}.png` }); }
await b.close();
