import type { MountainConfig, EnvironmentState, Poi } from '../src/core/types';
import type { TerrainMaterialOptions } from '../src/materials/materials';
import type { AtmosphereOptions } from '../src/atmosphere/Atmosphere';
import type { Shot } from '../src/camera/shots';
const p = (id: string, name: string, kind: Poi['kind'], x: number, z: number, y: number, lookAt?: Poi['lookAt'], note?: string): Poi => ({ id, name, kind, x, z, y, lookAt, note });
export interface Preset { id: string; name: string; time: number; env: Partial<EnvironmentState> }
/** everything the app needs to know about one mountain; config/mountains/*.json have the same shape */
export interface Mountain extends MountainConfig {
  presets: Preset[]; start: string; materials: TerrainMaterialOptions; credits: { name: string; detail: string; url: string }[]; dataNote: { measured: string; reconstructed: string };
  /** hour at which the opening begins */ dawn?: number; shots?: Shot[]; /** loading-screen outline, points in a 1914 x 600 box */ skyline?: string; atmosphere?: Partial<AtmosphereOptions>;
}
export const fitzroy: Mountain = {
  id: 'fitzroy', name: 'Monte Fitz Roy', altName: 'Cerro Chaltén', region: 'Patagonia, Argentina / Chile', lat: -49.27125, lon: -73.04321, elevation: 3405, dayOfYear: 27,
  dataPath: 'data/fitzroy',
  levels: [{ size: 65536, cx: 0, cz: 0 }, { size: 20480, cx: 0, cz: 0 }, { size: 8192, cx: -1800, cz: 900 }],
  pois: [
    p('fitzroy', 'Monte Fitz Roy', 'peak', -3, 4, 3405, [4200, 1200, 1300]), p('poincenot', 'Aguja Poincenot', 'peak', 230, 1064, 3002, [0, 3200, 0]),
    p('exupery', 'Aguja Saint-Exupéry', 'peak', 273, 1972, 2558, [230, 2900, 1064]), p('mermoz', 'Aguja Mermoz', 'peak', 509, -869, 2732, [0, 3100, 0]), p('guillaumet', 'Aguja Guillaumet', 'peak', 801, -1139, 2579, [100, 3000, 0]),
    p('torre', 'Cerro Torre', 'peak', -4094, 2151, 3102, [0, 3000, 0]), p('egger', 'Torre Egger', 'peak', -4085, 1909, 2850), p('standhardt', 'Cerro Standhardt', 'peak', -3929, 1646, 2730),
    p('solo', 'Cerro Solo', 'peak', 1210, 7985, 2121, [-4094, 2700, 2151]), p('madsen', 'Cerro Madsen', 'peak', 3680, -110, 1806, [0, 2800, 0]), p('electrico', 'Cerro Eléctrico', 'peak', 2460, -2115, 2257, [300, 2800, -300]),
    p('lagtres', 'Laguna de los Tres', 'lake', 3930, 880, 1162), p('sucia', 'Laguna Sucia', 'lake', 2960, 1600, 879), p('lagtorre', 'Laguna Torre', 'lake', 2900, 6500, 634), p('madre', 'Laguna Madre', 'lake', 6360, 2950, 730),
    p('glaciar-torre', 'Glaciar Torre', 'glacier', -900, 4300, 900), p('piedras', 'Glaciar Piedras Blancas', 'glacier', 2100, -900, 1700),
    p('mirador-tres', 'Mirador de los Tres', 'viewpoint', 4205, 1000, 1196, [100, 2500, 300], 'Moraine above two lakes'), p('mirador-capri', 'Laguna Capri', 'viewpoint', 8300, 3620, 760, [100, 2500, 300]),
    p('tumbado', 'Loma del Pliegue Tumbado', 'viewpoint', 5590, 9810, 1500, [-1500, 2300, 1500]), p('mirador-torre', 'Mirador Maestri', 'viewpoint', 2150, 5550, 850, [-4000, 2300, 2100]),
  ],
  start: 'sunrise',
  presets: [
    { id: 'morning', name: 'Early morning', time: 6.1, env: { cloudCoverage: .24, cloudAltitude: 2750, windSpeed: 7, fogDensity: .38, clarity: .78, exposure: 0 } },
    { id: 'sunrise', name: 'Golden sunrise', time: 4.5, env: { cloudCoverage: .3, cloudAltitude: 3000, windSpeed: 6, fogDensity: .5, clarity: .84, exposure: .4 } },
    { id: 'midday', name: 'Clear midday', time: 12.6, env: { cloudCoverage: .12, cloudAltitude: 3400, windSpeed: 8, fogDensity: .06, clarity: .92, exposure: 0 } },
    { id: 'overcast', name: 'Overcast afternoon', time: 15.4, env: { cloudCoverage: .86, cloudAltitude: 2380, windSpeed: 15, fogDensity: .34, clarity: .42, exposure: 0 } },
    { id: 'golden', name: 'Golden hour', time: 18.7, env: { cloudCoverage: .3, cloudAltitude: 3100, windSpeed: 9, fogDensity: .26, clarity: .66, exposure: 0 } },
    { id: 'pink', name: 'Pink sunset', time: 19.58, env: { cloudCoverage: .42, cloudAltitude: 3500, windSpeed: 7, fogDensity: .28, clarity: .7, exposure: 0 } },
    { id: 'blue', name: 'Blue hour', time: 20.42, env: { cloudCoverage: .2, cloudAltitude: 3100, windSpeed: 5, fogDensity: .45, clarity: .8, exposure: 0 } },
    { id: 'moon', name: 'Moonlit night', time: 0.4, env: { cloudCoverage: .18, cloudAltitude: 3000, windSpeed: 5, fogDensity: .36, clarity: .9, exposure: 0 } },
  ],
  materials: { granite: [{ x0: 760, z0: -1300, x1: 230, z1: 2700, radius: 900 }, { x0: -4200, z0: -100, x1: -4100, z1: 2300, radius: 620 }, { x0: -4000, z0: 2200, x1: -2500, z1: 2400, radius: 420 }], rimeAltitude: 2750 },
  dataNote: {
    measured: 'Elevation is Copernicus GLO-30, a radar survey with 30 m spacing. Snow, ice, forest and colour come from Sentinel-2 images at 10 m. Peak positions come from OpenStreetMap and heights from published figures.',
    reconstructed: 'Radar could not see the granite towers. Their shape was carved from the skylines of four calibrated photographs, so the outline seen from the east is typically within 5 to 15 m of those photographs, while the western faces are estimated. All relief finer than 30 m, and all lake depths, are generated.',
  },
  credits: [
    { name: 'Copernicus DEM GLO-30', detail: '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA', url: 'https://registry.opendata.aws/copernicus-dem/' },
    { name: 'Sentinel-2 L2A', detail: 'Contains modified Copernicus Sentinel data 2020-2022', url: 'https://registry.opendata.aws/sentinel-2-l2a-cogs/' },
    { name: 'OpenStreetMap', detail: 'Peaks, ridges and lakes, © OpenStreetMap contributors, ODbL', url: 'https://www.openstreetmap.org/copyright' },
    { name: 'Skyline photographs', detail: 'Wikimedia Commons, CC BY and CC BY-SA. Full list in docs/DATA.md', url: 'https://commons.wikimedia.org/wiki/Category:Mount_Fitz_Roy' },
    { name: 'Surface textures', detail: 'CC0 scans, listed in public/textures/CREDITS.md', url: 'https://ambientcg.com/' },
  ],
};
export default fitzroy;
