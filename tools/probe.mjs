// Evaluate an expression in the running app: node tools/probe.mjs "js" [profileId]
import { chromium } from 'playwright-core';
const b = await chromium.launchPersistentContext(process.env.TEMP + '/patagonia-shots-' + (process.argv[3] ?? 1), { viewport: { width: 1280, height: 720 }, channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('PAGEERROR ' + e.stack)); p.on('response', r => { if (r.status() >= 400) console.log(r.status(), r.url()); }); await p.goto('http://localhost:4173/?free'); await p.waitForFunction('window.engine?.loading.ready', null, { timeout: 110000 });
console.log(JSON.stringify(await p.evaluate(process.argv[2]), null, 1)); await b.close();
