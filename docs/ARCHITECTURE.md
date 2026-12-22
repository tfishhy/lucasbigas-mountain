# Shared architecture (contract for every subsystem)

Real-time explorer of the Fitz Roy massif. TypeScript, React (UI only), Vite, three.js r188
`WebGLRenderer` (WebGL2), hand-written GLSL 3.00 ES. Target: GTX 1660 Ti, 1080p, 60 FPS (min 30).

## World space
Metres. `x` = east, `y` = elevation above sea level, `z` = SOUTH (north is -z). Origin x=z=0 is the Fitz Roy
summit, UTM 18S (EPSG:32718) E 642335, N 4540553. Summit is y=3405. Lakes ~ y 420..1200.

## Devices

`src/core/device.ts` decides once, before any shader is built. Phones, and GPUs that cannot filter float textures, get the lite path: 2048x2048 terrain
levels and height sampling written out by hand. Integrated GPUs start in Low. In Auto, `Performance.ts` first changes the resolution and then asks for
another preset; a preset that proved too slow is not tried again. A lost WebGL context stops the loop and offers a reload.

## Terrain levels (sampler2DArray, 4096x4096; 2048x2048 in lite, 3 layers; layer index = level)
| level | size | texel | centre x,z |
|---|---|---|---|
| 0 far | 65536 m | 16 m | 0,0 |
| 1 mid | 20480 m | 5 m | 0,0 |
| 2 core | 8192 m | 2 m | -1800,+900 |
Array row 0 is NORTH (min z). uv = (xz - centre)/size + .5

## GLSL modules
Shaders are `.glsl` files imported with `?raw` and registered by name in `THREE.ShaderChunk` through
`registerChunk(name, src)` (`src/core/shaders.ts`); use `#include <name>`. Prefix all your functions/uniforms if
they are private to your system. Materials are `RawShaderMaterial` with `glslVersion: THREE.GLSL3`.
Opaque materials write MRT: `layout(location=0) out vec4 oColor;` (linear HDR radiance)
and `layout(location=1) out float oDist;` (distance from camera to fragment in METRES; sky = cleared to 0).
Never apply fog, tone mapping or sRGB in an opaque material: post does that.

Uniforms shared by every system live in ONE object, `shared` (`src/core/shared.ts`); spread it into
`uniforms: {...shared, ...mine}` so values are by-reference. Texture-unit budget is 16 per material: terrain is tight.

| chunk | owner | functions |
|---|---|---|
| `pat_common` | core | hash/noise/remap/PI, shared uniform declarations |
| `pat_terrain` | core | `float terrainHeight(vec2 xz)`, `vec4 terrainNormalAO(vec2 xz)` |
| `pat_shadow` | core | `float terrainShadow(vec3 wp)` 1 = key light visible; works for ANY 3D point, also in air |
| `pat_atmosphere` | atmosphere | `vec3 keyLight(vec3 wp)` irradiance of sun/moon after atmosphere at wp, NO terrain/cloud shadow; `vec3 skyIrradiance(vec3 n)`; `vec3 skyRadiance(vec3 dir)`; `float cloudShadow(vec3 wp)` |
| `pat_lighting` | core | `vec3 shade(Surface s, vec3 wp, vec3 V)` |
| `pat_surface` | materials | `struct Surface`, `evalSurface`, `surfaceDisplacement` |

Units: top-of-atmosphere key irradiance is `uKeyIrradiance` (vec3; ~20 for the sun, artistically ~0.02 for the moon).

## Frame
1. `ShadowSystem` updates shadow-height maps when the light moves. `Atmosphere.update()` updates LUTs and the cloud shadow. Its CPU copies are read back once at start for nine haze levels and interpolated: a readback while running stalls a frame.
2. Opaque: terrain (distance only, CDLOD quadtree), trees, boulders -> MRT HDR + distance, jittered for TAA.
3. `TerrainShading` rebuilds each terrain point from the distance buffer and evaluates the material once per visible pixel.
4. `VolumetricPass`: sky, aerial perspective, mist, clouds, screen-space contact shadows. Water traces its reflections through the height field.
5. TAA -> bloom -> exposure, AgX tone mapping, grade -> screen.

D3D compiles slowly when code is inlined many times. In `surface.glsl` repeated texture layers and noises go through `SF_LOOP`; keep it that way (12 s instead of 27 s).

## Module rules
Each system is a class in its own folder, implements `System` from `src/core/types.ts`, and never imports another
system's internals, only `src/core/*`. Only edit files in your own folder. No per-frame allocations.
Quality switches come from `ctx.quality`. Mountain-specific values belong in `config/fitzroy.ts`, never in engine code.

## Testing
All tools drive installed Chrome headless on the GPU. `tools/views.mjs <dir> <view,view>` (fixed views from `views.json`), `tools/tour.mjs` (interface and
camera modes), `tools/bench.mjs`, `tools/bench-motion.mjs`, `tools/hitch.mjs`, `tools/profile.mjs` (cost per system), `tools/startup.mjs`, `tools/links.mjs` (shader
compile times), `tools/cold.mjs`. `dev/*.html` are standalone pages for single systems.
