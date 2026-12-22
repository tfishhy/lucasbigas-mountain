import * as THREE from 'three';
/** Uniforms shared by reference between every material. Mutate .value, never replace the entry. */
export const shared = {
  uTime: { value: 0 }, uFrame: { value: 0 }, uCamPos: { value: new THREE.Vector3() },
  /** unit vector TOWARDS the sun */ uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  /** unit vector TOWARDS the active key light (sun by day, moon by night) */ uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
  uKeyIrradiance: { value: new THREE.Vector3(20, 20, 20) },
  /** xz wind direction * m/s */ uWind: { value: new THREE.Vector2(8, 3) },
  uSnow: { value: 0.5 },
  /** xy = centre xz, z = size, per level */ uLevels: { value: [new THREE.Vector3(0, 0, 65536), new THREE.Vector3(0, 0, 20480), new THREE.Vector3(-1800, 900, 8192)] },
  /** finest level streamed in so far (0..2) */ uMaxLevel: { value: 2 },
  tHeight: { value: null as THREE.Texture | null }, tNormalAO: { value: null as THREE.Texture | null },
  tShadow: { value: null as THREE.Texture | null },
};
export type Shared = typeof shared;
