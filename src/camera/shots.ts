/**
 * Cinematic shots as plain data. World metres: x = east, y = a.s.l., z = SOUTH, origin = Fitz Roy.
 * Each key gives EITHER `y` (absolute) or `agl` (above terrain.height). Whatever is authored, the compiled path is
 * lifted wherever it would come closer to the ground than `clearance`.
 */
export interface ShotKey { x: number; z: number; y?: number; agl?: number; }
export interface Shot {
  id: string; name: string;
  /** seconds */ duration: number;
  /** vertical fov in degrees, constant or [start, end] */ fov: number | [number, number];
  /** minimum metres above ground anywhere on the path */ clearance: number;
  /** 0 = constant ground speed, 1 = speed fully proportional to height (constant perceived speed). Default .4 */ perceptual?: number;
  path: ShotKey[]; look: ShotKey[];
}

export const FITZROY_SHOTS: Shot[] = [
  { // Long lens from the Rio Blanco side. Poincenot (z +690) stands to the LEFT of Fitz Roy when seen from the east.
    id: 'sunrise', name: 'First light on Chaltén', duration: 32, fov: [28, 26], clearance: 120, perceptual: 0,
    path: [{ x: 7250, y: 1240, z: 2820 }, { x: 7080, y: 1275, z: 2560 }, { x: 6900, y: 1320, z: 2280 }],
    look: [{ x: 0, y: 2480, z: 420 }, { x: 0, y: 2560, z: 340 }],
  },
  {
    id: 'orbit', name: 'Around the east face', duration: 40, fov: 46, clearance: 180, perceptual: 0,
    path: [{ x: 4300, y: 2500, z: -2900 }, { x: 5300, y: 2480, z: -900 }, { x: 5500, y: 2500, z: 1100 }, { x: 4800, y: 2540, z: 3100 }, { x: 3300, y: 2620, z: 4700 }],
    look: [{ x: 0, y: 2650, z: 150 }, { x: 50, y: 2700, z: 350 }],
  },
  { // Climbs the outer slope of the moraine, crests it, and the lake and the wall open up together.
    id: 'reveal', name: 'Laguna de los Tres', duration: 30, fov: [52, 58], clearance: 9, perceptual: .5,
    path: [{ x: 5000, agl: 26, z: 1270 }, { x: 4720, agl: 18, z: 1180 }, { x: 4460, agl: 16, z: 1130 }, { x: 4232, agl: 42, z: 1090 }, { x: 3960, agl: 120, z: 1040 }],
    look: [{ x: 3000, y: 1850, z: 800 }, { x: 1200, y: 2250, z: 500 }, { x: 0, y: 2350, z: 300 }],
  },
  {
    id: 'valley', name: 'Up the Río Blanco', duration: 36, fov: 50, clearance: 48, perceptual: .5,
    path: [{ x: 8300, agl: 150, z: 3800 }, { x: 7760, agl: 95, z: 3300 }, { x: 7350, agl: 70, z: 2700 }, { x: 6750, agl: 64, z: 2200 }, { x: 6150, agl: 70, z: 1800 }, { x: 5700, agl: 110, z: 1450 }],
    look: [{ x: 3000, y: 1500, z: 1300 }, { x: 1000, y: 1950, z: 700 }, { x: 0, y: 2300, z: 300 }],
  },
  {
    id: 'torre', name: 'Glaciar Torre', duration: 40, fov: [54, 46], clearance: 60, perceptual: .5,
    path: [{ x: 3900, agl: 80, z: 6250 }, { x: 2700, agl: 85, z: 6000 }, { x: 1500, agl: 110, z: 5680 }, { x: 500, agl: 170, z: 5050 }, { x: -350, agl: 280, z: 4300 }, { x: -1150, agl: 480, z: 3500 }],
    look: [{ x: -2500, y: 1500, z: 3600 }, { x: -3800, y: 2150, z: 2700 }, { x: -4070, y: 2550, z: 2350 }],
  },
  {
    id: 'above', name: 'Above the clouds', duration: 34, fov: [40, 44], clearance: 400, perceptual: .3,
    path: [{ x: 3300, y: 3450, z: 1900 }, { x: 5200, y: 3750, z: 3000 }, { x: 8000, y: 4350, z: 4600 }, { x: 11600, y: 5200, z: 6600 }],
    look: [{ x: 0, y: 2950, z: 250 }, { x: -600, y: 2500, z: 500 }],
  },
  {
    id: 'icefield', name: 'The Torres from the ice', duration: 36, fov: 42, clearance: 200, perceptual: .2,
    path: [{ x: -8100, y: 2150, z: -900 }, { x: -8500, y: 2250, z: 900 }, { x: -8500, y: 2380, z: 2700 }, { x: -8000, y: 2550, z: 4500 }],
    look: [{ x: -3900, y: 2350, z: 1700 }, { x: -4000, y: 2500, z: 2500 }],
  },
];
