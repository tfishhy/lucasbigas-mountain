# Monte Fitz Roy

A real-time 3D reconstruction of Monte Fitz Roy (Cerro Chaltén) in Patagonia, built from satellite elevation, satellite images and
photographs. It runs in the browser: TypeScript, React, three.js and hand-written GLSL, with a Python pipeline for the terrain.

**[Open it live](https://lucasbigas-mountain.vercel.app)** · [Watch the 30 second demo](video/fitz-roy-demo.mp4)

![Flying around Monte Fitz Roy](docs/media/demo.gif)

| | |
|---|---|
| ![Laguna de los Tres](docs/media/lake.jpg) | ![Cerro Torre in the morning](docs/media/torre.jpg) |
| ![The east face](docs/media/wall.jpg) | ![After sunset](docs/media/dusk.jpg) |

![The interface: time of day, places, light and camera modes](docs/media/interface.jpg)

## What is real and what is not

![Data view](docs/media/data.jpg)

The app can colour the ground by where its shape comes from. **Blue** is radar elevation with generated fine detail, **yellow** is where the
radar was unreliable or slightly corrected, and **red** marks towers reconstructed from photographs, because the 30 m satellite model cuts
them off. Single trees, boulders and everything smaller than about 30 m are generated. No photograph, video or generated image is shown as
scenery. Details, errors and licences are in [docs/DATA.md](docs/DATA.md).

## Engineering

- **Terrain.** Three nested 4096² height maps, 65 km down to 8 km across, drawn as a quadtree with continuous level of detail.
- **Shading once per pixel.** The ground is first drawn as distance only and its material is worked out afterwards for the visible pixels.
  That took the main view from 23.6 to 8.9 ms of GPU time.
- **Stutter.** Changing the light caused 50 ms frames, traced to reading the sky back from the GPU. Precomputed haze tables removed them.
- **Loading.** One shader took 27 s to compile. Restructuring its loops cut the cold start from 33 s to about 15 s.
- **Light and air.** Physically based sky, ray-marched clouds and mist, sun shadows over the whole range, temporal anti-aliasing.
- **Towers from photographs.** Camera positions are solved from known peaks, then the terrain is carved to match the skylines.
- **Weaker devices.** Phones get quarter-size terrain maps (about 370 MB of GPU memory instead of 830). Auto quality measures the GPU and
  moves resolution and quality up or down.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Built with AI assistance (Claude Code).

## Add your own mountain

There is a Claude Code plugin for this. It takes a peak name and builds the scene from free satellite data:

```
/plugin marketplace add tfishhy/lucasbigas-mountain
/plugin install mountain-maker@lucasbigas-mountain
```

Then say "add Mount Assiniboine", or whichever peak you like. Without Claude: `python pipeline/mountain.py "Mount Assiniboine"`.
This part is new and has not been run end to end on another mountain yet. See [docs/ADD-A-MOUNTAIN.md](docs/ADD-A-MOUNTAIN.md).

## Run it

Needs Node 22 or newer and a browser with WebGL2. The processed terrain is included in `public/data`, so Python is not needed.

```
npm install
npm run dev        # development, http://localhost:5173
npm run build      # type check and production build in dist/
npm run preview    # serve dist/, http://localhost:4173
```

The first start takes about 15 s, nearly all of it shader compilation. `?free` skips the opening shot, `?lite` forces the phone version, `?preset=pink` starts with a given light
(morning, sunrise, midday, overcast, golden, pink, blue, moon).

## Controls

| | |
|---|---|
| Orbit | drag to turn, scroll to zoom, double-click to focus |
| Free flight | W A S D move, Q E down and up, Shift faster, drag to look, scroll to change speed |
| Summit | stand on a peak or viewpoint, drag to look, arrows to change place |
| Cinematic | seven camera moves, arrows to change |
| Keys | 1 to 4 mode, H hide the interface, F full screen, ` performance panel, Esc close |

Time of day is the line at the bottom. Clouds, wind, fog, snow, clarity, field of view, exposure and quality are under Environment.

## Performance

Measured on an NVIDIA GeForce GTX 1660 Ti with an i5-9600K, Windows 11, headless Chrome (ANGLE, D3D11), 1920x1080, adaptive resolution off.
GPU milliseconds, median of fixed views; 16.7 ms is 60 fps.

| Quality | Internal size | Fitz Roy at sunrise | Laguna de los Tres | Valley | Overcast | Inside the forest |
|---|---|---|---|---|---|---|
| Low | 1152x648 | 4.0 | 4.6 | 4.2 | 4.4 | |
| Balanced | 1440x810 | 5.6 | 6.4 | 6.9 | 6.8 | |
| High | 1920x1080 | | | | | 13.5 |
| Ultra | 1920x1080 | 12.7 | 13.0 | 14.9 | 16.4 | 16.1 |

High was measured at 1728x972 for the first four views (7.8, 8.7, 10.0, 9.7 ms) before it was raised to full resolution.
With the camera moving in Auto quality: 82 to 100 fps on average, 99 % of frames under 20 ms, with an occasional single frame of 35 to 45 ms.
The terrain shader and close-up rocks were changed after these runs; their cost in spot checks did not change. No other hardware has been tested.
Repeat with `node tools/bench.mjs` and `node tools/bench-motion.mjs` while `npm run preview` is running (they use installed Chrome).

Phones are supported and touch was tested in an emulated phone on a desktop GPU. No real phone has been tested yet.
`node tools/devices.mjs` repeats those checks.

## Demo video

Rendered from the app frame by frame at a fixed clock and Ultra quality, so it is smoother and sharper than a live session on the same machine.
The music is original and synthesised by a script.

```
node video/render.mjs                        # frames, with npm run preview running
python video/music.py video/out/music.wav    # soundtrack
node video/edit.mjs                          # titles, cut and sound (needs ffmpeg)
```

## Rebuild the terrain

Python 3.12 or newer. The downloads need about 1.2 GB.

```
python -m pip install numpy scipy pillow rasterio pyproj numba
python pipeline/fetch.py                     # measured inputs
python pipeline/build_terrain.py cover       # satellite colour and land cover
python pipeline/calibrate_photos.py          # camera positions
python pipeline/skylines.py                  # skylines in the photographs
python pipeline/build_terrain.py spires      # carve the towers
python pipeline/build_terrain.py height      # all height levels and lakes
python pipeline/build_terrain.py water       # shore distance
```

Sources, licences, accuracy and limits: [docs/DATA.md](docs/DATA.md). How the engine is put together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
