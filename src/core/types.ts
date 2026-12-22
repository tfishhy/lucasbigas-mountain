import type * as THREE from 'three';
export interface EnvironmentState {
  /** local solar time, hours 0..24 */ timeOfDay: number;
  /** degrees added to the real solar azimuth */ sunAzimuthOffset: number;
  /** 0..1 */ cloudCoverage: number;
  /** cloud base, metres a.s.l. */ cloudAltitude: number;
  /** m/s */ windSpeed: number;
  /** 0..1 valley mist + height fog */ fogDensity: number;
  /** 0..1, .5 = what the satellite saw in summer */ snowCoverage: number;
  /** 0 hazy .. 1 crystal */ clarity: number;
  /** vertical fov, degrees */ fov: number;
  /** stops */ exposure: number;
}
export type QualityName = 'low' | 'balanced' | 'high' | 'ultra';
export interface QualitySettings {
  name: QualityName; /** internal render scale before TAA */ renderScale: number;
  /** pixels of allowed geometric error */ terrainError: number; patchSize: number;
  cloudSteps: number; cloudResolution: number; fogSteps: number;
  treeDistance: number; treeDensity: number; waterReflectionSteps: number; shadowSize: number; anisotropy: number;
}
export interface TerrainQuery {
  height(x: number, z: number): number;
  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3;
  /** distance along dir or -1 */ raycast(o: THREE.Vector3, d: THREE.Vector3, max?: number): number;
}
export interface FrameContext {
  renderer: THREE.WebGLRenderer; camera: THREE.PerspectiveCamera; scene: THREE.Scene;
  time: number; dt: number; frame: number; env: EnvironmentState; quality: QualitySettings; terrain: TerrainQuery;
  /** render-target size in px */ width: number; height: number;
}
export interface System { init?(ctx: FrameContext): void | Promise<void>; update(ctx: FrameContext): void; resize?(w: number, h: number): void; dispose(): void; }
export interface Poi { id: string; name: string; kind: 'peak' | 'lake' | 'glacier' | 'viewpoint' | 'valley'; x: number; z: number; /** a.s.l. */ y: number;
  /** summit/viewpoint mode: eye height above ground, look-at */ lookAt?: [number, number, number]; note?: string; }
export interface MountainConfig {
  id: string; name: string; altName?: string; region: string; lat: number; lon: number; elevation: number; dayOfYear: number;
  dataPath: string; levels: { size: number; cx: number; cz: number }[]; pois: Poi[];
}
