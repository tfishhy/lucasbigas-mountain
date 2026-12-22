// Mock engine over a still backdrop. ?bg=14|06|snow|night &t=hours &mode= &load=0..1 &unsupported
import { mountUI, mountUnsupported } from '../src/ui/App';
import { solarDay } from '../src/ui/lib';
import type { EngineApi, Telemetry } from '../src/ui/engineApi';
import type { EnvironmentState, Poi } from '../src/core/types';
const q = new URLSearchParams(location.search), bg = q.get('bg') ?? '14', view = document.getElementById('view')!;
view.style.background = bg === 'night' ? '#04070b' : bg === 'snow' ? '#f4f7fa' : `center/cover url(/data/ref/photos/${bg}.jpg)`;
const env: EnvironmentState = { timeOfDay: +(q.get('t') ?? 9.4), sunAzimuthOffset: 0, cloudCoverage: .35, cloudAltitude: 2600, windSpeed: 12, fogDensity: .2, snowCoverage: .5, clarity: .8, fov: 45, exposure: 0 };
const P = (id: string, name: string, kind: Poi['kind'], y: number, sx: number, sy: number) => ({ id, name, kind, y, x: sx, z: sy });
const pois: Poi[] = [
  P('fitz', 'Monte Fitz Roy', 'peak', 3405, .524, .195), P('torre', 'Cerro Torre', 'peak', 3102, -1, 0), P('poin', 'Aguja Poincenot', 'peak', 3002, .415, .226), P('mermoz', 'Aguja Mermoz', 'peak', 2732, .63, .275), P('kakito', 'Aguja Kakito', 'peak', 2700, .438, .262),
  P('guill', 'Aguja Guillaumet', 'peak', 2579, .685, .29), P('exup', 'Aguja Saint-Exupéry', 'peak', 2558, .302, .286), P('raf', 'Aguja Rafael Juárez', 'peak', 2450, .365, .315), P('s', 'Aguja de la S', 'peak', 2330, .237, .325), P('egger', 'Torre Egger', 'peak', 2850, -1, 0),
  P('tres', 'Laguna de los Tres', 'lake', 1170, .8, .57), P('sucia', 'Laguna Sucia', 'lake', 980, .26, .69), P('ltorre', 'Laguna Torre', 'lake', 630, -1, 0), P('rio', 'Glaciar Río Blanco', 'glacier', 1500, .2, .42), P('blanco', 'Valle del Río Blanco', 'valley', 760, -1, 0)];
const vps: [string, string, number][] = [['v1', 'Shore of Laguna de los Tres', 1185], ['v2', 'Fitz Roy summit', 3405], ['v3', 'Mirador Maestri', 820]];
for (const [id, n, y] of vps) pois.push({ ...P(id, n, 'viewpoint', y, -1, 0), lookAt: [0, 3000, 0] });
const subs = new Set<() => void>(), emit = () => subs.forEach(f => f()); let active: string | null = null, anim = 0;
const day = solarDay(-49.27, 355), t0 = performance.now();
const tel: Telemetry = { heading: 262, altitude: 1240, agl: 48, speed: 0, lat: -49.2799, lon: -72.9856, mode: 'orbit', poi: 'fitz', shot: null, fps: 60, frameMs: 16.6, gpuMs: 11.2, triangles: 2_413_880, drawCalls: 214, textures: 38, tiles: 412, renderScale: .85, instances: 84210, gpuMemMB: 1412 };
const load = q.get('load');
const engine: EngineApi = {
  mountain: { name: 'Monte Fitz Roy', altName: 'Cerro Chaltén', lat: -49.27, lon: -73.043, elevation: 3405, dayOfYear: 355 },
  env, defaults: { ...env },
  setEnv(p, a) { active = null; if (a) glide(p); else Object.assign(env, p); emit(); },
  presets: [['early', 'Early morning', 4.8], ['sunrise', 'Golden sunrise', 5.4], ['noon', 'Clear midday', 12.5], ['overcast', 'Overcast afternoon', 15.5], ['golden', 'Golden hour', 18.7], ['pink', 'Pink sunset', 19.8], ['blue', 'Blue hour', 20.7], ['moon', 'Moonlit night', 23.4]].map(([id, name, time]) => ({ id: id as string, name: name as string, time: time as number })),
  applyPreset(id) { glide({ timeOfDay: engine.presets.find(p => p.id === id)!.time }); active = id; emit(); }, activePreset: () => active,
  quality: 'high', autoQuality: true, setQuality(v) { engine.autoQuality = v === 'auto'; if (v !== 'auto') engine.quality = v; emit(); },
  camera: { mode: (q.get('mode') as Telemetry['mode']) ?? 'orbit', setMode(m) { engine.camera.mode = m; tel.shot = m === 'cinematic' ? 'a' : null; emit(); }, focusPoi(id) { tel.poi = id; emit(); }, setShot(id) { tel.shot = id; emit(); }, shots: [{ id: 'a', name: 'First light on the east face' }, { id: 'b', name: 'Over Laguna de los Tres' }, { id: 'c', name: 'Around the summit' }], speed: 120, setSpeed(v) { engine.camera.speed = v; } },
  pois,
  projectPoi(id, o) { const p = pois.find(p => p.id === id)!; const s = Math.max(innerWidth / 1920, innerHeight / 1280); o.x = innerWidth / 2 + (p.x - .5) * 1920 * s; o.y = innerHeight / 2 + (p.z - .5) * 1280 * s; o.visible = bg !== '06' && p.x > 0; },
  telemetry() { const n = (performance.now() - t0) / 1000; if (!q.has('still')) tel.heading = 262 + Math.sin(n * .3) * 20; tel.altitude = +(q.get('alt') ?? 1240 + Math.sin(n * .2) * 30); tel.frameMs = 16.6 + Math.sin(n * 7) * 1.5 + (Math.random() > .97 ? 9 : 0); tel.mode = engine.camera.mode; return tel; },
  sun: () => ({ azimuth: (((180 - (env.timeOfDay - 12) * 15 + 180) % 360) + env.sunAzimuthOffset + 360) % 360, elevation: day.elevation(env.timeOfDay) }),
  loading: { progress: load ? +load : 1, label: load ? 'Loading elevation, level 2 of 3' : '', ready: !load },
  subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
  provenanceView: false, setProvenanceView(b) { engine.provenanceView = b; emit(); },
  credits: [{ name: 'Copernicus DEM GLO-30', detail: 'Elevation. © DLR and Airbus, provided under Copernicus by the EU and ESA', url: 'https://dataspace.copernicus.eu' }, { name: 'ALOS World 3D 30 m', detail: 'Elevation. © JAXA', url: 'https://www.eorc.jaxa.jp/ALOS/en/dataset/aw3d30/aw3d30_e.htm' }],
};
function glide(p: Partial<EnvironmentState>) { cancelAnimationFrame(anim); const a = { ...env }, s = performance.now(); const f = () => { const k = Math.min(1, (performance.now() - s) / 1200), e = k * k * (3 - 2 * k); for (const key of Object.keys(p) as (keyof EnvironmentState)[]) env[key] = a[key] + (p[key]! - a[key]) * e; if (k < 1) anim = requestAnimationFrame(f); }; f(); }
Object.assign(window, { engine, emit });
if (q.has('unsupported')) mountUnsupported(document.getElementById('ui')!); else mountUI(document.getElementById('ui')!, engine);
