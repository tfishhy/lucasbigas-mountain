import * as THREE from 'three';
export interface Device { /** phones, or no filtering of float textures: quarter-size terrain maps and hand-written filtering */ lite: boolean; /** quality to begin with in Auto */ start: 'low' | 'high'; /** why it cannot run, if it cannot */ problem: string | null }
/** Decide once, before any shader is built. ?lite forces the light mode for testing. */
export function detectDevice(r: THREE.WebGLRenderer): Device {
  const gl = r.getContext() as WebGL2RenderingContext, e = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, linear = !!gl.getExtension('OES_texture_float_linear');
  const lite = phone || !linear || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096 || new URLSearchParams(location.search).has('lite');
  /* integrated and software renderers begin low; Auto raises them when there is room */
  const weak = lite || /Intel|UHD|Iris|Radeon(\(TM\))? Graphics|Vega \d|Adreno|Mali|PowerVR|Apple GPU|SwiftShader|llvmpipe|Basic Render/i.test(name) && !/Arc/i.test(name);
  if (lite) { const c = THREE.ShaderChunk as unknown as Record<string, string>; if (!c.pat_terrain.startsWith('#define PAT_LITE')) c.pat_terrain = '#define PAT_LITE\n' + c.pat_terrain; }
  return { lite, start: weak ? 'low' : 'high', problem: gl.getExtension('EXT_color_buffer_float') ? null : 'The graphics chip in this device cannot draw to high-range images, which the lighting depends on.' };
}
