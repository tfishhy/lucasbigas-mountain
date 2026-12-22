import './style.css';
import { Engine } from './core/Engine';
import { pickMountain } from '../config';
import { hasWebGL2, mountUI, mountUnsupported } from './ui/App';
const mountain = pickMountain(location.search); document.title = `${mountain.name} in 3D`;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, ui = document.querySelector<HTMLElement>('#ui')!;
const make = () => { try { return hasWebGL2() ? new Engine(canvas, mountain) : null; } catch (e) { console.error(e); return null; } }, engine = make();
if (!engine) mountUnsupported(ui, mountain.name);
else {
  mountUI(ui, engine);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); engine.renderer.setAnimationLoop(null); const d = document.createElement('div'); d.className = 'lost'; d.setAttribute('role', 'alert'); d.innerHTML = '<p>The graphics card stopped drawing, usually because it ran out of memory.</p><button type="button">Reload</button>' + (engine.device.lite ? '' : '<button type="button">Open the light version</button>'); const [again, light] = d.querySelectorAll('button'); again.onclick = () => location.reload(); if (light) light.onclick = () => { const u = new URL(location.href); u.searchParams.set('lite', ''); location.href = u.href; }; document.body.append(d); });
  const q = new URLSearchParams(location.search); (window as unknown as { engine: Engine }).engine = engine;
  engine.start().then(() => { if (q.has('preset')) engine.applyPreset(q.get('preset')!); if (!q.has('free')) { engine.camera.setShot('sunrise'); engine.dawn(26, mountain.dawn ?? 4.36); } }).catch((e) => { console.error(e); engine.loading.label = engine.device.problem ?? (String(e?.message).startsWith('The graphics card') ? e.message : null) ?? 'Could not load the terrain. Reload to try again.'; });
}
