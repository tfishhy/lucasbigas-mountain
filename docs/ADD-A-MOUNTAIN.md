# Add your own mountain

The engine can show other mountains. One command finds a peak in OpenStreetMap, downloads free elevation and satellite images, builds the terrain
and writes the places, light and camera moves.

**Status:** only Fitz Roy has been built end to end. The general pipeline is new, so expect rough edges and please open an issue when something breaks.

## With Claude Code

```
/plugin marketplace add tfishhy/lucasbigas-mountain
/plugin install mountain-maker@lucasbigas-mountain
```

Then say, for example, "add Mount Assiniboine". Claude sets up the project, runs the pipeline, checks the result and tunes it with you.

## By hand

```
npm install
python -m pip install numpy scipy pillow rasterio pyproj numba
python pipeline/mountain.py "Mount Assiniboine"
npm run dev        # http://localhost:5173/?mountain=mount-assiniboine
```

The same steps, common problems and tuning options are described in [the plugin's guide](../plugin/skills/add-mountain/SKILL.md).
