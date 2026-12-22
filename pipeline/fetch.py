"""Downloads every measured input of the terrain pipeline into data/ (about 1.2 GB once unpacked). Files that exist are kept.

  python pipeline/fetch.py            download what is missing
  python pipeline/fetch.py --check    only ask the servers whether each file is there and has the size of the local copy
"""
import json, os, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
UA = {'User-Agent': 'terrain-pipeline/1.0'}; CHECK = '--check' in sys.argv
E0, N0 = 642335, 4540553  # summit, UTM 18S: the origin of the world
TILES = ['S49_00_W073', 'S49_00_W074', 'S50_00_W073', 'S50_00_W074']
COP = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{t}_00_DEM/'
S2 = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/18/F/XL/{y}/{m}/{s}_0_L2A/{b}.tif'
OSM = '''[out:json][timeout:50];(node["natural"="peak"](-49.45,-73.3,-49.1,-72.8);way["natural"~"ridge|arete|glacier|water"](-49.36,-73.2,-49.2,-72.9);relation["natural"~"glacier|water"](-49.36,-73.2,-49.2,-72.9);way["waterway"="river"](-49.4,-73.2,-49.15,-72.85););out geom;'''

def request(url, method='GET', data=None): return urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA, method=method), timeout=180)
def get(job):
    path, url, data = job
    if CHECK:
        if data: return f'{path}: query, not checked'
        with request(url, 'HEAD') as r: n = int(r.headers.get('Content-Length') or 0)
        have = os.path.getsize(path) if os.path.exists(path) else None
        return f'{path}: server {n}, local {have}{"" if have in (None, n) else "  DIFFERENT"}'
    if os.path.exists(path): return f'{path}: kept'
    with request(url, data=data, method='POST' if data else 'GET') as r: body = r.read()
    with open(path + '.part', 'wb') as f: f.write(body)
    os.replace(path + '.part', path); return f'{path}: {len(body)} bytes'
def sentinel(job):
    import numpy as np, rasterio
    from rasterio.windows import from_bounds
    s, b, half, px = job; path = f'data/work/s2_{s[10:18]}_{b}_{half}.npy'; url = S2.format(y=s[10:14], m=int(s[14:16]), s=s, b=b)
    if CHECK:
        with request(url, 'HEAD') as r: return f'{path}: source {r.status}, local {os.path.exists(path)}'
    if os.path.exists(path): return f'{path}: kept'
    n = int(2 * half / px)
    with rasterio.open(url) as d: a = d.read(1, window=from_bounds(E0 - half, N0 - half, E0 + half, N0 + half, d.transform), out_shape=(n, n), boundless=True, fill_value=0)
    np.save(path, a); return f'{path}: {a.shape}'
def copernicus_10m():
    """20 km crop resampled to 10 m, used by the photo calibration"""
    path = 'data/raw/cop_10m.npy'
    if CHECK or os.path.exists(path): return
    import glob, numpy as np, rasterio
    from rasterio.merge import merge
    from rasterio.transform import from_origin
    from rasterio.warp import Resampling, reproject
    m, t = merge(sorted(glob.glob('data/raw/Copernicus*S50*DEM.tif'))); o = np.zeros((2000, 2000), 'f4')
    reproject(m[0].astype('f4'), o, src_transform=t, src_crs='EPSG:4326', dst_transform=from_origin(E0 - 10000, N0 + 10000, 10, 10), dst_crs='EPSG:32718', resampling=Resampling.cubic); np.save(path, o); print(path)

if __name__ == '__main__':
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='60')
    for d in ('data/raw', 'data/work', 'data/ref/photos'): os.makedirs(d, exist_ok=True)
    jobs = [(f'data/raw/Copernicus_DSM_COG_10_{t}_00_DEM.tif', COP.format(t=t) + f'Copernicus_DSM_COG_10_{t}_00_DEM.tif', None) for t in TILES]
    jobs += [(f'data/raw/aux_{t}_{k}.tif', COP.format(t=t) + f'AUXFILES/Copernicus_DSM_COG_10_{t}_00_{k}.tif', None) for t in TILES for k in ('EDM', 'FLM', 'HEM', 'WBM')]
    jobs.append(('data/raw/osm.json', 'https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': OSM}).encode()))
    scenes = [(s, b, 10240, 10) for s in ('S2A_18FXL_20200101', 'S2A_18FXL_20220127', 'S2B_18FXL_20210226') for b in ('B02', 'B03', 'B04', 'B08', 'B11')] + [('S2A_18FXL_20220127', b, 32768, 32) for b in ('B02', 'B03', 'B04', 'B08', 'B11')]
    photos = [(f"data/ref/photos/{p['id']:02d}.jpg", 'https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote(p['title']) + f"?width={p['width']}", None) for p in json.load(open('pipeline/photos.json', encoding='utf8'))]
    failed = 0
    for fn, work, n in ((get, jobs, 6), (sentinel, scenes, 6), (get, photos, 1)):  # one photo at a time: Wikimedia limits bulk downloads
        with ThreadPoolExecutor(n) as pool:
            for j, f in [(j, pool.submit(fn, j)) for j in work]:
                try: print(f.result())
                except Exception as e: failed += 1; print('FAILED', j[0], e)
    copernicus_10m(); sys.exit(1 if failed else 0)
