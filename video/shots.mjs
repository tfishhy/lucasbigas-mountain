// 16 bars at 128 BPM = 30 s. bars: length; p: camera path; t: look-at path. A number is metres above sea level, 'a40' is 40 m above the ground.
// env0 -> env1 are blended over the shot. ease: 'out' starts fast and settles.
export const BAR = 60 / 128 * 4;
export const SHOTS = [
  { id: 'sunrise', bars: 4, preset: 'sunrise', p: [[8200, 2050, 3100], [7000, 1900, 2350], [5900, 1840, 1800]], t: [[-300, 2150, 500], [0, 2380, 350]], fov: [38, 34], env0: { timeOfDay: 4.33 }, env1: { timeOfDay: 4.56 } },
  { id: 'lake', bars: 2, preset: 'midday', p: [[4900, 'a30', 1270], [4420, 'a26', 1070], [4130, 'a32', 960]], t: [[600, 2250, 250], [300, 2420, 200]], fov: [58, 52], env0: { timeOfDay: 9.3, cloudCoverage: .22 }, env1: { timeOfDay: 9.4, cloudCoverage: .22 } },
  { id: 'wall', bars: 1, preset: 'midday', p: [[1050, 2350, 560], [900, 2900, 480], [780, 3330, 420]], t: [[0, 2750, 60], [0, 3230, 0]], fov: [58, 58], env0: { timeOfDay: 8.2 }, env1: { timeOfDay: 8.2 } },
  { id: 'forest', bars: 1, preset: 'sunrise', p: [[8300, 'a38', 3750], [7500, 'a30', 3300], [6800, 'a30', 2950]], t: [[1500, 1750, 900], [800, 1950, 700]], fov: [54, 50], env0: { fogDensity: .25, clarity: .88, timeOfDay: 5.7, cloudCoverage: .2 }, env1: { fogDensity: .25, clarity: .88, timeOfDay: 5.7, cloudCoverage: .2 } },
  { id: 'lapse', bars: 2, preset: 'golden', p: [[5200, 2300, 3900], [5000, 2260, 3400]], t: [[-200, 2180, 500], [-100, 2220, 400]], fov: [44, 42], env0: { timeOfDay: 17.3, cloudCoverage: .36, cloudAltitude: 3300, clarity: .85, windSpeed: 40 }, env1: { timeOfDay: 20.5, cloudCoverage: .3, cloudAltitude: 3300, clarity: .9, windSpeed: 40 }, linear: true },
  { id: 'torre', bars: 1, preset: 'sunrise', p: [[-900, 2150, 3500], [-1500, 2330, 3150]], t: [[-4100, 2350, 1900], [-4100, 2480, 1900]], fov: [46, 42], env0: { timeOfDay: 5.0, cloudCoverage: .15 }, env1: { timeOfDay: 5.05, cloudCoverage: .15 } },
  { id: 'data', bars: 1, preset: 'midday', provenance: true, p: [[5200, 2700, 2600], [4700, 2750, 1700]], t: [[-300, 2250, 400], [-300, 2250, 300]], fov: [44, 44], env0: { timeOfDay: 9 }, env1: { timeOfDay: 9 } },
  { id: 'orbit', bars: 2, preset: 'golden', p: [[2300, 3350, 2500], [2900, 3450, 600], [2300, 3560, -1500]], t: [[100, 2850, 300], [0, 2900, 0]], fov: [50, 48], env0: { timeOfDay: 5.4, cloudCoverage: .08, cloudAltitude: 2300, clarity: .85 }, env1: { timeOfDay: 5.55, cloudCoverage: .08, cloudAltitude: 2300, clarity: .85 } },
  { id: 'end', bars: 2, preset: 'moon', p: [[5600, 1750, 2300], [6500, 1900, 2700]], t: [[-100, 2650, 300], [-100, 2950, 300]], fov: [46, 50], env0: { cloudCoverage: .12 }, env1: { cloudCoverage: .12 } },
];
