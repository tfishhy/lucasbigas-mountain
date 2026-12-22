// node dev/camera-test.mjs [http://localhost:5184] : invariants on procedural + real DEM terrain, then real browser input.
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://localhost:5184', only = process.argv[3]; let bad = 0;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.on('pageerror', e => { bad++; console.log('PAGEERROR', e.stack); }); p.on('console', m => m.type() === 'error' && console.log(m.text()));
for (const [n, u] of [['procedural', '?notlive=1'], ['ALOS DEM', '?notlive=1&dem=1']]) {
  await p.goto(base + '/dev/camera.html' + u); await p.waitForFunction('window.ready', null, { timeout: 60000 });
  const r = await p.evaluate(o => window.runTests(o), only); bad += r.fails.length; console.log('\n== ' + n); console.table(r.res); console.table(r.shots); console.log(r.info); console.log(r.fails.length ? 'FAILS\n' + r.fails.join('\n') : 'no failures');
}
if (!only) { // trusted events on the live page
  await p.goto(base + '/dev/camera.html'); await p.waitForFunction('window.ready', null, { timeout: 60000 }); await p.waitForTimeout(800);
  const st = () => p.evaluate(() => ({ ...window.d.state, pos: window.cam.position.toArray() })), check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
  const a = await st(); await p.mouse.move(800, 500); await p.mouse.down(); await p.mouse.move(1000, 480, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(900); const c = await st(); check(Math.abs(a.heading - c.heading) > 10, `drag orbits ${a.heading.toFixed(1)} -> ${c.heading.toFixed(1)}`);
  await p.mouse.wheel(0, -600); await p.waitForTimeout(900); const w = await st(); check(Math.hypot(w.pos[0], w.pos[2]) < Math.hypot(c.pos[0], c.pos[2]) * .8, 'wheel zooms');
  await p.mouse.dblclick(800, 650); await p.waitForTimeout(300); check((await st()).flying, 'double-click flies'); await p.waitForTimeout(6000);
  await p.evaluate(() => window.d.setMode('fly')); await p.keyboard.down('w'); await p.waitForTimeout(1200); const f = await st(); check(f.velocity > 20, `W flies ${f.velocity.toFixed(0)} m/s`); await p.keyboard.up('w');
  await p.mouse.click(800, 500); await p.waitForTimeout(500); console.log('     pointer lock granted: ' + (await st()).pointerLocked);
  await p.evaluate(() => window.d.setMode('cinematic')); await p.waitForTimeout(500); check(!(await st()).pointerLocked, 'lock released'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(100); check((await st()).mode === 'orbit', 'key leaves cinematic');
}
await b.close(); console.log(bad ? `\n${bad} PROBLEMS` : '\nALL PASSED'); process.exit(bad ? 1 : 0);
