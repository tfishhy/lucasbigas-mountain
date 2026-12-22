"""Builds any mountain on Earth from free data, in one command.

  python pipeline/mountain.py "Matterhorn"                              look the peak up by name
  python pipeline/mountain.py "Matterhorn" --lat 45.9765 --lon 7.6586   when the name is ambiguous or unknown
  options: --id matterhorn  --ele 4478  --alt "Monte Cervino"  --region "Switzerland / Italy"  --from find|fetch|cover|height|config

Steps: find (mountains/<id>.json), fetch (data/<id>, a few hundred MB), cover, height (public/data/<id>), config (config/mountains/<id>.json).
Finished downloads are kept, so an interrupted run can simply be started again. Then: npm run dev, http://localhost:5173/?mountain=<id>
"""
import argparse, json, math, os, re, subprocess, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
UA = {'User-Agent': 'terrain-pipeline/1.0'}; STEPS = ['find', 'fetch', 'cover', 'height', 'config']
COP = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{t}_00_DEM/'; BANDS = ('blue', 'green', 'red', 'nir', 'swir16'); LAYERS = 3

def call(url, data=None, headers={}, tries=4):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={**UA, **headers}), timeout=180).read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or i == tries - 1: raise
        except (urllib.error.URLError, TimeoutError):
            if i == tries - 1: raise
        time.sleep(8 * (i + 1))
def load(p): return json.load(open(p, encoding='utf8'))
def save(p, o): os.makedirs(os.path.dirname(p), exist_ok=True); json.dump(o, open(p, 'w', encoding='utf8', newline='\n'), indent=1, ensure_ascii=False)
def slug(s): return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()).strip('-')
def number(s):
    m = re.match(r'\s*(\d+(?:[.,]\d+)?)\s*(m|ft|\')?', str(s or '')); return None if not m else float(m[1].replace(',', '.')) * (.3048 if m[2] in ('ft', "'") else 1)

# ---------------------------------------------------------------- 1 find
def find(a):
    from pyproj import Transformer
    lat, lon, region = a.lat, a.lon, a.region or ''
    if lat is None:
        r = json.loads(call('https://nominatim.openstreetmap.org/search?' + urllib.parse.urlencode(dict(q=a.name, format='jsonv2', limit=10, addressdetails=1, **{'accept-language': 'en'}))))
        r = [q for q in r if q.get('type') in ('peak', 'volcano', 'ridge', 'mountain_range')]
        if not r: sys.exit(f'No peak called "{a.name}" in OpenStreetMap. Give --lat and --lon.')
        for q in r: print(f"  {float(q['lat']):.4f} {float(q['lon']):.4f}  {q['display_name']}")
        if len(r) > 1: print('Using the first one. If that is wrong, run again with --lat and --lon.')
        lat, lon = float(r[0]['lat']), float(r[0]['lon']); d = r[0].get('address', {}); region = region or ', '.join(x for x in (d.get('state') or d.get('county'), d.get('country')) if x)
    if abs(lat) > 80 or abs(lon) > 179.4: sys.exit('Polar regions and the date line are not supported.')
    zone = int((lon + 180) // 6) + 1; epsg = (32600 if lat >= 0 else 32700) + zone; T = Transformer.from_crs(4326, epsg, always_xy=True)
    dy = .115; dx = dy / math.cos(math.radians(lat)); B = f'({lat - dy:.4f},{lon - dx:.4f},{lat + dy:.4f},{lon + dx:.4f})'
    q = f'[out:json][timeout:90];(nwr["natural"="peak"]["name"]{B};nwr["natural"="volcano"]["name"]{B};way["natural"="water"]{B};relation["natural"="water"]["name"]{B};nwr["natural"="glacier"]["name"]{B};node["tourism"="viewpoint"]["name"]{B};);out geom;'
    raw = f'data/{a.id}/raw'; os.makedirs(raw, exist_ok=True); body = None
    for host in ('https://overpass-api.de', 'https://overpass.private.coffee'):
        try: body = call(host + '/api/interpreter', urllib.parse.urlencode({'data': q}).encode(), tries=2); break
        except Exception as e: print(host, 'did not answer:', e)
    if body is None: sys.exit('OpenStreetMap is busy. Try again in a few minutes.')
    open(f'{raw}/osm.json', 'wb').write(body); E = json.loads(body)['elements']
    def xy(la, lo): e, n = T.transform(lo, la); return e, n
    def centre(e):
        if 'lat' in e: return e['lat'], e['lon']
        g = e.get('geometry') or [p for m in e.get('members', []) for p in m.get('geometry') or []]; g = [p for p in g if p]
        return (sum(p['lat'] for p in g) / len(g), sum(p['lon'] for p in g) / len(g)) if g else None
    def size(e): b = e.get('bounds'); return 0 if not b else (b['maxlat'] - b['minlat']) * (b['maxlon'] - b['minlon'])
    named = lambda key, *v: [(e, centre(e)) for e in E if e.get('tags', {}).get(key) in v and e['tags'].get('name') and centre(e)]
    name = lambda e: e['tags'].get('name:en') or e['tags']['name']
    e0, n0 = xy(lat, lon); near = sorted(((math.dist(xy(*c), (e0, n0)), i, e, c) for i, (e, c) in enumerate(named('natural', 'peak', 'volcano'))))
    top = near[0] if near and near[0][0] < 400 else None
    if top: lat, lon = top[3]; e0, n0 = xy(lat, lon)
    ele = a.ele or (number(top[2]['tags'].get('ele')) if top else None); e0, n0 = round(e0), round(n0); at = lambda c: tuple(round(v) for v in (lambda e, n: (e - e0, n0 - n))(*xy(*c)))
    peaks = [dict(name=a.name, x=0, z=0, ele=ele)] if ele else []
    for q in sorted((q for q in near if q is not top and number(q[2]['tags'].get('ele'))), key=lambda q: -number(q[2]['tags']['ele'])):
        x, z = at(q[3])
        if max(abs(x), abs(z)) < 10500: peaks.append(dict(name=name(q[2]), x=x, z=z, ele=number(q[2]['tags']['ele'])))
    lakes = [dict(name=name(e), lat=c[0], lon=c[1], color=[.06, .18, .2], size=size(e)) for e, c in sorted(named('natural', 'water'), key=lambda q: -size(q[0])) if e['tags'].get('water') not in ('river', 'wastewater')][:40]
    pick = lambda L, n: [dict(name=name(e), **dict(zip(('x', 'z'), at(c)))) for e, c in L if max(map(abs, at(c))) < 10000][:n]
    s = dict(id=a.id, name=a.name, altName=a.alt, region=region, lat=lat, lon=lon, elevation=ele, epsg=epsg, e=e0, n=n0, core=[0, 0], layers=LAYERS, peaks=peaks, lakes=lakes,
        glaciers=pick(sorted(named('natural', 'glacier'), key=lambda q: -size(q[0])), 5), viewpoints=pick(sorted(named('tourism', 'viewpoint'), key=lambda q: math.dist(xy(*q[1]), (e0, n0))), 40))
    save(f'mountains/{a.id}.json', s); print(f"{a.name}: {lat:.5f} {lon:.5f}, {ele or 'height unknown'} m, UTM {zone}, {len(peaks)} peaks, {len(lakes)} named lakes, {len(s['glaciers'])} glaciers")

# ---------------------------------------------------------------- 2 fetch
def fetch(a):
    import numpy as np, rasterio
    from pyproj import Transformer
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.vrt import WarpedVRT
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='60', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='3'); s = load(f'mountains/{a.id}.json'); raw, work = f'data/{a.id}/raw', f'data/{a.id}/work'; os.makedirs(work, exist_ok=True); os.makedirs(f'data/{a.id}/ref', exist_ok=True)
    I = Transformer.from_crs(s['epsg'], 4326, always_xy=True); R = 33400; edge = [I.transform(s['e'] + x, s['n'] + y) for x in (-R, 0, R) for y in (-R, 0, R)]; lo = [min(p[k] for p in edge) for k in (0, 1)]; hi = [max(p[k] for p in edge) for k in (0, 1)]
    tiles = [f"{'N' if la >= 0 else 'S'}{abs(la):02d}_00_{'E' if ln >= 0 else 'W'}{abs(ln):03d}" for la in range(math.floor(lo[1]), math.floor(hi[1]) + 1) for ln in range(math.floor(lo[0]), math.floor(hi[0]) + 1)]
    def get(job):
        path, url = job
        if os.path.exists(path): return f'{path}: kept'
        try: body = call(url)
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): return f'{path}: not there (open sea)'
            raise
        open(path + '.part', 'wb').write(body); os.replace(path + '.part', path); return f'{path}: {len(body) / 1e6:.1f} MB'
    jobs = [(f'{raw}/Copernicus_DSM_COG_10_{t}_00_DEM.tif', COP.format(t=t) + f'Copernicus_DSM_COG_10_{t}_00_DEM.tif') for t in tiles] + [(f'{raw}/aux_{t}_{k}.tif', COP.format(t=t) + f'AUXFILES/Copernicus_DSM_COG_10_{t}_00_{k}.tif') for t in tiles for k in ('FLM', 'WBM')]
    with ThreadPoolExecutor(6) as p:
        for m in p.map(get, jobs): print(m, flush=True)
    # the clearest summer images of every satellite tile that touches the area
    months = range(1, 13) if abs(s['lat']) < 23 else (7, 8, 9) if s['lat'] > 0 else (1, 2, 3); found = {}
    for y in range(2025, 2018, -1):
        for lim in ((6, 12) if len(months) > 3 else (months[-1],)):
            m0 = lim - 5 if len(months) > 3 else months[0]; q = dict(collections=['sentinel-2-l2a'], bbox=[*lo, *hi], limit=200, datetime=f'{y}-{m0:02d}-01T00:00:00Z/{y}-{lim:02d}-28T23:59:59Z', query={'eo:cloud_cover': {'lt': 25}, 's2:nodata_pixel_percentage': {'lt': 40}})
            for f in json.loads(call('https://earth-search.aws.element84.com/v1/search', json.dumps(q).encode(), {'content-type': 'application/json'}))['features']: found.setdefault(f['properties']['grid:code'], []).append(f)
    if not found: sys.exit('No clear satellite image found.')
    cost = lambda f: f['properties']['eo:cloud_cover'] + .4 * f['properties'].get('s2:nodata_pixel_percentage', 0) + .25 * f['properties'].get('s2:snow_ice_percentage', 0); chosen = {}
    for g, L in found.items():
        L.sort(key=cost); days, keep = set(), []
        for f in L:
            d = f['properties']['datetime'][:10]
            if d not in days: days.add(d); keep.append(f)
        chosen[g] = keep[:LAYERS]
    save(f'data/{a.id}/scenes.json', {g: [f['id'] for f in L] for g, L in chosen.items()}); print(len(chosen), 'satellite tiles,', sum(map(len, chosen.values())), 'images', flush=True)
    s['imagery'] = sorted({f['properties']['datetime'][:4] for L in chosen.values() for f in L}); save(f'mountains/{a.id}.json', s)
    for half, n in ((10240, 2048), (32768, 2048)):
        tr = from_origin(s['e'] - half, s['n'] + half, 2 * half / n, 2 * half / n); ed = [I.transform(s['e'] + x, s['n'] + y) for x in (-half, half) for y in (-half, half)]; bb = [min(p[0] for p in ed), min(p[1] for p in ed), max(p[0] for p in ed), max(p[1] for p in ed)]
        for k in range(LAYERS):
            path = f'{work}/layer_{half}_{k}.npz'
            if os.path.exists(path): print(path, 'kept'); continue
            items = [L[k] for L in chosen.values() if len(L) > k and L[k]['bbox'][0] < bb[2] and L[k]['bbox'][2] > bb[0] and L[k]['bbox'][1] < bb[3] and L[k]['bbox'][3] > bb[1]]
            def read(j):
                f, b = j; pr = f['properties']; off = 0 if pr.get('earthsearch:boa_offset_applied', True) or str(pr.get('s2:processing_baseline', '0')) < '04.00' else 1000
                for t in range(4):
                    try:
                        with rasterio.open(f['assets'][b]['href']) as d, WarpedVRT(d, crs=f"EPSG:{s['epsg']}", transform=tr, width=n, height=n, resampling=Resampling.average if half > 20000 else Resampling.bilinear) as v: x = v.read(1)
                        return np.where(x > 0, np.maximum(x.astype('i4') - off, 1), 0).astype('u2')
                    except rasterio.errors.RasterioIOError:
                        if t == 3: raise
                        time.sleep(5)
            with ThreadPoolExecutor(8) as p: A = list(p.map(read, [(f, b) for f in items for b in BANDS]))
            o = np.zeros((5, n, n), 'u2'); area = []; sun = []
            for i, f in enumerate(items):
                B = np.stack(A[i * 5:i * 5 + 5]); m = (o[0] == 0) & (B.min(0) > 0); o[:, m] = B[:, m]; area.append(m.sum()); sun.append((f['properties']['view:sun_elevation'], f['properties']['view:sun_azimuth']))
            w = np.array(area) + 1.; np.savez_compressed(path, b=o, sun=np.average(np.array(sun), axis=0, weights=w)); print(path, f'{(o[0] > 0).mean():.0%} covered from {len(items)} images', flush=True)

# ---------------------------------------------------------------- 5 config: places, light and camera moves
def sun(lat, day, hour):
    g = 2 * math.pi / 365 * (day - 1 + (hour - 12) / 24); d = .006918 - .399912 * math.cos(g) + .070257 * math.sin(g) - .006758 * math.cos(2 * g) + .000907 * math.sin(2 * g); H = math.radians((hour - 12) * 15); p = math.radians(lat)
    el = math.asin(max(-1, min(1, math.sin(p) * math.sin(d) + math.cos(p) * math.cos(d) * math.cos(H)))); return math.degrees(el), math.degrees(math.atan2(-math.cos(d) * math.sin(H), math.sin(d) * math.cos(p) - math.cos(d) * math.sin(p) * math.cos(H))) % 360
def config(a):
    import numpy as np
    s = load(f'mountains/{a.id}.json'); T = load(f'public/data/{a.id}/terrain.json'); w = f'data/{a.id}/work'; core, mid = np.load(f'{w}/h_core.npy', mmap_mode='r'), np.load(f'{w}/h_mid.npy', mmap_mode='r'); far = np.load(f'{w}/h_far.npy', mmap_mode='r'); cx, cz = s['core']
    def H(x, z):
        for h, ax, az, S in ((core, cx, cz, 8192), (mid, 0, 0, 20480), (far, 0, 0, 65536)):
            n = h.shape[0]; j, i = int((x - ax + S / 2) / S * n), int((z - az + S / 2) / S * n)
            if 0 <= i < n and 0 <= j < n: return float(h[i, j])
        return float(far.min())
    top = s['elevation'] or round(H(0, 0)); ring = np.array([H(r * math.sin(t), -r * math.cos(t)) for r in (3000, 5000, 7000) for t in np.linspace(0, 6.283, 48, False)]); floor = float(np.percentile(ring, 15)); rel = max(500., top - float(np.median(ring))); day = 200 if s['lat'] >= 0 else 27; lat = s['lat']
    # the light of the Fitz Roy presets, moved to the hours when the sun stands equally high here
    noon = sun(lat, day, 12)[0]; low = sun(lat, day, 0)[0]
    def hour(el, pm):
        el = min(max(el, low + .3), noon - .3); A, B = (12., 24.) if pm else (0., 12.)
        for _ in range(40): m = (A + B) / 2; up = sun(lat, day, m)[0] > el; A, B = (m, B) if up == pm else (A, m)
        return round(A, 2)
    el0 = lambda t: sun(-49.27125, 27, t)[0]; ca = lambda h: round(max(floor + 900, top - (3405 - h)) / 50) * 50; dusk = min(20.42, 24)
    E = lambda c, alt, wi, f, cl, ex: dict(cloudCoverage=c, cloudAltitude=ca(alt), windSpeed=wi, fogDensity=f, clarity=cl, exposure=ex)
    presets = [('morning', 'Early morning', hour(el0(6.1), 0), E(.24, 2750, 7, .38, .78, 0)), ('sunrise', 'Golden sunrise', hour(el0(4.5), 0), E(.3, 3000, 6, .5, .84, .4)), ('midday', 'Clear midday', 12.6, E(.12, 3400, 8, .06, .92, 0)), ('overcast', 'Overcast afternoon', 15.4, E(.86, 2380 if rel > 900 else 3300, 15, .34, .42, 0)),
        ('golden', 'Golden hour', hour(el0(18.7), 1), E(.3, 3100, 9, .26, .66, 0)), ('pink', 'Pink sunset', hour(el0(19.58), 1), E(.42, 3500, 7, .28, .7, 0)), ('blue', 'Blue hour', hour(el0(dusk), 1), E(.2, 3100, 5, .45, .8, 0)), ('moon', 'Moonlit night', .4, E(.18, 3000, 5, .36, .9, 0))]
    # camera side: where the morning sun lights the face and nothing stands in between
    aim = top - .35 * rel; R = min(max(rel * 2.7, 3000), 9000); az0 = sun(lat, day, presets[1][2] + .6)[1]; P = lambda az, r: (r * math.sin(math.radians(az)), -r * math.cos(math.radians(az)))
    def view(az, r):
        x, z = P(az, r); y = max(H(x, z) + 160, top - .62 * rel); worst = min((y + (aim - y) * f) - H(x * (1 - f), z * (1 - f)) for f in np.linspace(.03, .86, 60)); return worst, y
    best = max(range(-50, 75, 5), key=lambda d: min(view(az0 + d, R)[0], .12 * rel) - abs(d - 12) * rel * .0012); az = az0 + best
    key = lambda q, r, **k: dict(x=round(P(q, r)[0]), z=round(P(q, r)[1]), **k); at = lambda f: dict(x=0, z=0, y=round(top - f * rel))
    y0 = view(az, R)[1]; shots = [dict(id='sunrise', name='First light', duration=32, fov=[34, 31], clearance=120, perceptual=0, path=[key(az - 5, R * 1.06, y=round(y0)), key(az, R * 1.03, y=round(y0 + 30)), key(az + 5, R, y=round(y0 + 70))], look=[at(.34), at(.3)]),
        dict(id='orbit', name='Around the summit', duration=44, fov=46, clearance=180, perceptual=0, path=[key(az + d, R * .8, y=round(top - .22 * rel)) for d in (-90, -45, 0, 45, 90)], look=[at(.24), at(.2)]),
        dict(id='approach', name='Up the valley', duration=36, fov=50, clearance=60, perceptual=.5, path=[key(az + d, R * r, agl=g) for d, r, g in ((14, 1.5, 170), (9, 1.3, 130), (4, 1.1, 110), (0, .92, 130), (-3, .76, 190))], look=[at(.5), at(.3)]),
        dict(id='above', name='Above the clouds', duration=34, fov=[40, 44], clearance=400, perceptual=.3, path=[key(az + 8, R * r, y=round(top + h)) for r, h in ((.75, 60), (1.2, 400), (1.9, 1000), (2.7, 1900))], look=[at(.12), at(.3)])]
    # the outline on the loading screen: the same mountain seen from the first shot
    ex, ez = P(az, R * 1.06); half = math.radians(17); pts = []
    for i in range(170):
        q = math.radians(az + 180) - half + 2 * half * i / 169; pts.append(max((H(ex + d * math.sin(q), ez - d * math.cos(q)) - y0 - d * d / 14e6) / d for d in np.arange(R * .35, R * 2.2, 25)))
    v = np.array(pts); v = np.convolve(np.pad(v, 1, 'edge'), [.2, .6, .2], 'valid'); v = (v - v.min()) / (np.ptp(v) + 1e-9); line = ' '.join(f'{324 + 1266 * i / 169:.0f},{484 - 222 * q:.0f}' for i, q in enumerate(v))
    pois, used = [], []
    def add(kind, name, x, z, y, gap, **k):
        if any(math.dist((x, z), u) < gap for u in used) or any(p['name'] == name for p in pois): return False
        used.append((x, z)); pois.append(dict(id=slug(name) or f'p{len(pois)}', name=name, kind=kind, x=round(x), z=round(z), y=round(y), **k)); return True
    add('peak', s['name'], 0, 0, top, 0, lookAt=[round(P(az, 4000)[0]), round(H(*P(az, 4000))), round(P(az, 4000)[1])]); used.clear(); used.append((0, 0)); n = 0
    for q in s['peaks'][1:] if s['elevation'] else s['peaks']: n += n < 9 and add('peak', q['name'], q['x'], q['z'], q['ele'], 700, lookAt=[0, round(top - .2 * rel), 0])
    used.clear(); n = 0
    for l in sorted((l for l in T['lakes'] if l['name']), key=lambda l: -l['area']): x, z = (l['minX'] + l['maxX']) / 2, (l['minZ'] + l['maxZ']) / 2; n += n < 6 and max(abs(x), abs(z)) < 10000 and add('lake', l['name'], x, z, l['level'], 300)
    for g in s['glaciers']: add('glacier', g['name'], g['x'], g['z'], H(g['x'], g['z']), 900)
    n = 0
    for g in s['viewpoints']: n += n < 4 and 600 < math.hypot(g['x'], g['z']) and add('viewpoint', g['name'], g['x'], g['z'], H(g['x'], g['z']), 900, lookAt=[0, round(aim), 0])
    seen = set()
    for p in pois:
        while p['id'] in seen: p['id'] += '-2'
        seen.add(p['id'])
    yrs = s.get('imagery', ['']); credit = lambda n, d, u: dict(name=n, detail=d, url=u)
    c = dict(id=s['id'], name=s['name'], **({'altName': s['altName']} if s.get('altName') else {}), region=s['region'], lat=s['lat'], lon=s['lon'], elevation=round(top), dayOfYear=day, dataPath=f"data/{s['id']}", levels=[dict(size=65536, cx=0, cz=0), dict(size=20480, cx=0, cz=0), dict(size=8192, cx=cx, cz=cz)],
        pois=pois, start='sunrise', dawn=round(max(0, presets[1][2] - .14), 2), presets=[dict(id=i, name=nm, time=t, env=e) for i, nm, t, e in presets], shots=shots, skyline=line, materials=dict(granite=[], rimeAltitude=round(max(top - .25 * rel, 2600 if abs(lat) > 30 else 4800))),
        atmosphere=dict(orographicAltitude=round(top - .5 * rel), orographicTop=round(top + 450), mistAltitude=round(floor + 60)),
        dataNote=dict(measured='Elevation is Copernicus GLO-30, a radar survey with 30 m spacing. Snow, ice, forest and colour come from Sentinel-2 images at 10 m. Names, lakes and published heights come from OpenStreetMap.', reconstructed='Radar rounds off sharp summits, so peaks were raised to their published height with a narrow cap. All relief finer than 30 m, single trees and boulders, and all lake depths are generated. Steep walls are the least exact part.'),
        credits=[credit('Copernicus DEM GLO-30', '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA', 'https://registry.opendata.aws/copernicus-dem/'), credit('Sentinel-2 L2A', f'Contains modified Copernicus Sentinel data {yrs[0]}' + (f'-{yrs[-1]}' if yrs[-1] != yrs[0] else ''), 'https://registry.opendata.aws/sentinel-2-l2a-cogs/'),
            credit('OpenStreetMap', 'Peaks, lakes, glaciers and viewpoints, © OpenStreetMap contributors, ODbL', 'https://www.openstreetmap.org/copyright'), credit('Surface textures', 'CC0 scans, listed in public/textures/CREDITS.md', 'https://ambientcg.com/')])
    save(f'config/mountains/{a.id}.json', c); print(f"config/mountains/{a.id}.json: {len(pois)} places, camera from {az % 360:.0f} degrees at {R:.0f} m, relief {rel:.0f} m")

def build(a, *steps):
    for q in steps: subprocess.run([sys.executable, 'pipeline/build_terrain.py', q], env={**os.environ, 'MOUNTAIN': a.id}, check=True)
if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8'); p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('name'); p.add_argument('--id'); p.add_argument('--alt'); p.add_argument('--region'); p.add_argument('--from', dest='start', choices=STEPS, default='find')
    for k in ('lat', 'lon', 'ele'): p.add_argument('--' + k, type=float)
    a = p.parse_args(); a.id = slug(a.id or a.name)
    if a.id == 'fitzroy' or not a.id: sys.exit('Choose another --id.')
    if (a.lat is None) != (a.lon is None): sys.exit('Give both --lat and --lon.')
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); t = time.time()
    for q in STEPS[STEPS.index(a.start):]:
        print(f'--- {q} ({time.time() - t:.0f} s)', flush=True); {'find': find, 'fetch': fetch, 'config': config, 'cover': lambda a: build(a, 'cover'), 'height': lambda a: build(a, 'height', 'water')}[q](a)
    print(f'Done in {(time.time() - t) / 60:.1f} min. npm run dev, then http://localhost:5173/?mountain={a.id}')
