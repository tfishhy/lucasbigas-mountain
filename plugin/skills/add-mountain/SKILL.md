---
name: add-mountain
description: Build a real mountain as an explorable 3D website with the Monte Fitz Roy engine. Use when someone asks to add, make or build their own mountain, peak or volcano in 3D from real terrain data.
---

# Add a mountain

Turns a peak name into an explorable 3D scene using free data: Copernicus elevation, Sentinel-2 images and OpenStreetMap. No account or key is needed.
Only Fitz Roy itself has been built end to end so far. Expect rough edges on other mountains, check each step, and tell the user what you saw.

## 1. Get the project

If the current folder has `pipeline/mountain.py`, use it. Otherwise ask where to put it, then:

```
git clone --depth 1 https://github.com/tfishhy/lucasbigas-mountain
cd lucasbigas-mountain
npm install
python -m pip install numpy scipy pillow rasterio pyproj numba
```

Needs Node 22+, Python 3.12+, 8 GB of memory and a few GB of disk. Use a virtual environment if the user has one.

## 2. Agree on the mountain

Ask for the name if it is missing. Tell the user it will download several hundred MB, and get a yes before starting. Steep, isolated peaks look best.
Polar regions and the date line are not supported.

## 3. Build it

```
python pipeline/mountain.py "Mountain name" --alt "Other name" --region "Country"
```

Run it in the background and read the output when it ends. The steps are find, fetch, cover, height, config.

| Problem | What to do |
|---|---|
| Wrong peak, or none found | Rerun with `--lat` and `--lon` of the summit |
| `height unknown` | Rerun with `--ele`, using a published height |
| A download failed or OpenStreetMap is busy | Run the same command again; finished files are kept |
| Only one step needs repeating | `--from cover`, `--from height` or `--from config` |

## 4. Look at it

`npm run dev`, then open `http://localhost:5173/?mountain=<id>`. Check with your own eyes, not only that it loads:

- the summit is a peak in the right place, at about its published height
- snow, forest and lakes are where they should be, without square seams or clouds baked into the ground
- the opening shot sees the mountain and no camera move flies into a slope

## 5. Tune it

Everything below is in `config/mountains/<id>.json`. `config/fitzroy.ts` is a finished example.

- `shots`: camera moves in metres from the summit, x east, z south. `y` is altitude, `agl` is height above ground.
- `presets`: hour (local solar time), clouds, fog and clarity for each light.
- `pois`: places. Remove clutter and keep the ones people know.
- `materials.granite`: circles or bands of pale rock. Leave empty for darker rock. `rimeAltitude` is where ice sticks to walls.
- `atmosphere.mistAltitude`: height of the valley floor.

Rerunning the `config` step overwrites these edits.

Peaks the radar flattened are raised to their published height automatically. Sheer towers may still look too soft. Fitz Roy's were carved from
photographs by `pipeline/spires.py`; that is manual work and specific to that mountain.

## 6. Make it theirs

To open on the new mountain by default, build with `VITE_MOUNTAIN=<id>`. Publish `dist/` on any static host, only when the user asks.
Keep the data credits: the licences require them. Never describe generated detail as measured.
