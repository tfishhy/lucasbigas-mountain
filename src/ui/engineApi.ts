import type { EnvironmentState, MountainConfig, Poi, QualityName } from '../core/types';

export type CameraMode = 'orbit' | 'fly' | 'summit' | 'cinematic';

export interface Telemetry {
  /** degrees, 0 = north, clockwise */ heading: number;
  /** camera, metres a.s.l. */ altitude: number;
  /** metres above ground */ agl: number;
  /** m/s */ speed: number;
  lat: number; lon: number; mode: CameraMode;
  /** id of the place in focus */ poi: string | null;
  /** id of the running shot */ shot: string | null;
  fps: number; frameMs: number; gpuMs: number | null;
  triangles: number; drawCalls: number; textures: number; tiles: number;
  renderScale: number; instances: number; gpuMemMB: number;
}

/** Everything the interface knows about the engine. Implemented by core. */
export interface EngineApi {
  /** Name, coordinates, summit elevation and day of year shown by the interface. */
  mountain: Pick<MountainConfig, 'name' | 'altName' | 'lat' | 'lon' | 'elevation' | 'dayOfYear'> & { skyline?: string };
  /** Live state. Read every frame, so it may be mid-animation. */
  env: EnvironmentState;
  /** What double-click returns a control to: the last applied preset, or the start state. */
  defaults: EnvironmentState;
  setEnv(patch: Partial<EnvironmentState>, animate?: boolean): void;
  presets: { id: string; name: string; /** hours */ time: number }[];
  applyPreset(id: string): void;
  activePreset(): string | null;
  quality: QualityName; setQuality(q: QualityName | 'auto'): void; autoQuality: boolean;
  camera: {
    mode: CameraMode; setMode(m: CameraMode): void;
    /** Move to a place. In summit mode, stand on it. */ focusPoi(id: string): void;
    setShot(id: string): void; shots: { id: string; name: string }[];
    /** free-flight cruise speed, m/s */ speed: number; setSpeed(v: number): void;
  };
  pois: Poi[];
  /** CSS pixels from the top left of the viewport. visible = in front of the camera and not behind terrain. */
  projectPoi(id: string, out: { x: number; y: number; visible: boolean }): void;
  /** Called once per frame; may return the same object each time. */
  telemetry(): Telemetry;
  /** degrees; azimuth from north clockwise, including sunAzimuthOffset */
  sun(): { azimuth: number; elevation: number };
  loading: { /** 0..1 */ progress: number; label: string; ready: boolean };
  /** Notify on discrete changes: mode, preset, quality, loading.ready, provenanceView. Returns unsubscribe. */
  subscribe(cb: () => void): () => void;
  provenanceView: boolean; setProvenanceView(b: boolean): void;
  credits: { name: string; detail: string; url: string }[];
  /** Replaces the default explanation in the Data panel. */
  dataNote?: { measured: string; reconstructed: string };
}
