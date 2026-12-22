"""Builds the terrain material arrays from CC0 PBR scans (ambientCG, Poly Haven).

  python -m pip install numpy pillow scipy etcpak texture2ddecoder
  python tools/build-textures.py <download-dir> [--download]

Outputs in public/textures/:
  terrain_albedo.ptex   BC7 sRGB, layers: detail albedo (rgb, normalised so the layer mean is .35 linear) + height (a)
  terrain_normal.ptex   BC7 linear: normal.xy (GL, *.5+.5), roughness (widened with the mip normal variance), ao
  terrain_*_512.webp    fallback: layers stacked vertically, rgb in the left half and alpha in the right half
.ptex = 'PTX1', u32 width,height,layers,mips,srgb,0,0, then for each mip all layers' BC7 blocks.
"""
import sys, os, io, json, struct, zipfile, urllib.request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
import etcpak

SRC = sys.argv[1]; OUT = 'public/textures'; N = 1024
# name, source, blur sigma in px for de-lighting, chroma kept, contrast, normal strength
LAYERS = [
  ('granite',  'marble_cliff_05',   60, .75, 1.10, 1.25),
  ('cliff',    'marble_cliff_01',   90, .45, 0.85, 1.00),
  ('country',  'marble_cliff_02',   70, .55, 0.90, 1.00),
  ('moraine',  'rocks_ground_01',   90, .85, 1.00, 1.00),
  ('soil',     'forrest_ground_01', 70, .55, 1.00, 1.00),
  ('shrub',    'Moss002',           60, .45, 0.90, 1.00),
  ('snow',     'Snow010A',          60, .30, 0.60, 1.00),
  ('ice',      'Snow014',           60, .60, 0.70, 1.20),
]
H = {'User-Agent': 'Mozilla/5.0 texture-build'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=180).read()
def download():
    for _, a, *_r in LAYERS:
        d = f'{SRC}/{a}'; os.makedirs(d, exist_ok=True)
        if a[0].islower():
            j = json.loads(get(f'https://api.polyhaven.com/files/{a}'))
            for k, n in (('Diffuse','color'),('nor_gl','normal'),('Rough','rough'),('AO','ao'),('Displacement','height')):
                e = j[k]['2k']; open(f'{d}/{n}.jpg', 'wb').write(get((e.get('jpg') or e['png'])['url']))
        else:
            z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={a}_2K-JPG.zip')))
            for m in z.namelist():
                for k, n in (('Color','color'),('NormalGL','normal'),('Roughness','rough'),('AmbientOcclusion','ao'),('Displacement','height')):
                    if m.endswith(f'_{k}.jpg'): open(f'{d}/{n}.jpg', 'wb').write(z.read(m))
if '--download' in sys.argv: download()

lin = lambda c: np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4)
srgb = lambda c: np.where(c <= .0031308, c*12.92, 1.055*np.maximum(c, 1e-9)**(1/2.4)-.055)
def load(p, ch):
    im = Image.open(p); a = np.asarray(im).astype(np.float32)
    a = a/(65535. if a.max() > 255 else 255.)
    if a.ndim == 3: a = a[..., :ch] if ch > 1 else a[..., 0]
    elif ch > 1: a = np.repeat(a[..., None], ch, -1)
    return a
def down(a): return (a[0::2, 0::2]+a[1::2, 0::2]+a[0::2, 1::2]+a[1::2, 1::2])*.25
def fit(a):
    while a.shape[0] > N: a = down(a)
    return a
blur = lambda a, s: gaussian_filter(a, (s, s)+(0,)*(a.ndim-2), mode='wrap')

A, B = [], []   # per layer: [linear rgb, h], [n.xyz, rough, ao]
for name, src, sig, chroma, contrast, nstr in LAYERS:
    d = f'{SRC}/{src}'
    c = fit(lin(load(f'{d}/color.jpg', 3))); L = c @ np.array([.2126, .7152, .0722])
    low = blur(L, sig); ratio = L/np.maximum(low, 1e-3)
    tint = c/np.maximum(L[..., None], 1e-3); tint /= tint.mean((0, 1)); tint = tint/blur(tint, sig*2)**.6
    alb = (np.maximum(ratio, 1e-3)**contrast)[..., None]*np.maximum(tint, .05)**chroma
    alb *= .35/alb.mean((0, 1))
    h = fit(load(f'{d}/height.jpg', 1)); h = h-blur(h, 140)*.8; lo, hi = np.percentile(h, [.5, 99.5]); h = np.clip((h-lo)/(hi-lo), 0, 1)
    n = load(f'{d}/normal.jpg', 3)*2-1; n /= np.linalg.norm(n, axis=-1, keepdims=True); n = fit(n)
    nz = np.maximum(n[..., 2:3], .15); s = n[..., :2]/nz*nstr; s -= s.mean((0, 1)); n = np.concatenate([s, np.ones_like(nz)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # height amplitude in texture periods: least squares of slopes against the height gradient (image y is down, GL normal y is up)
    gx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*N/2; gy = (np.roll(h, 1, 0)-np.roll(h, -1, 0))*N/2
    sx, sy = blur(-s[..., 0], 2), blur(-s[..., 1], 2); gx, gy = blur(gx, 2), blur(gy, 2)
    k = ((sx*gx).sum()+(sy*gy).sum())/((gx**2).sum()+(gy**2).sum())
    r = fit(load(f'{d}/rough.jpg', 1)); ao = fit(load(f'{d}/ao.jpg', 1)) if os.path.exists(f'{d}/ao.jpg') else np.ones((N, N), np.float32)
    print(f'{name:8s} {src:18s} mean rgb {c.mean((0,1)).round(3)} height amp {k:.4f} periods, mean h {h.mean():.2f}, rough {r.mean():.2f}, ao {ao.mean():.2f}, slope rms {np.sqrt((s**2).sum(-1).mean()):.2f}')
    A.append(np.dstack([alb, h])); B.append(np.dstack([n, r, ao]))

u8 = lambda a: (np.clip(a, 0, 1)*255+.5).astype(np.uint8)
def encA(m): return u8(np.dstack([srgb(np.clip(m[..., :3], 0, 1)), m[..., 3]]))
def encB(m):
    n = m[..., :3]; l = np.clip(np.linalg.norm(n, axis=-1), .05, 1); n = n/l[..., None]
    var = (1-l)/l; r = np.sqrt(np.clip(m[..., 3]**4+var*1.5, 0, 1))**.5   # alpha^2 += variance
    return u8(np.dstack([n[..., :2]*.5+.5, r, m[..., 4]]))
params = etcpak.BC7CompressBlockParams(); params.init_linear_weights()
def bc7(img):
    h, w = img.shape[:2]
    if w < 4: img = np.tile(img, (4//h, 4//w, 1)); h = w = 4
    return etcpak.compress_bc7(np.ascontiguousarray(img).tobytes(), w, h, params)  # RGBA in, checked by decoding below
def write(name, layers, enc, isSrgb):
    mips = []; cur = layers
    while True:
        mips.append([bc7(enc(m)) for m in cur])
        if cur[0].shape[0] == 1: break
        cur = [down(m) for m in cur]
    with open(f'{OUT}/{name}.ptex', 'wb') as f:
        f.write(b'PTX1'+struct.pack('<7I', N, N, len(layers), len(mips), isSrgb, 0, 0))
        for m in mips: f.write(b''.join(m))
    half = [enc(down(m)) for m in layers]
    im = np.concatenate([np.concatenate([x[..., :3], np.repeat(x[..., 3:], 3, -1)], 1) for x in half], 0)
    Image.fromarray(im).save(f'{OUT}/{name}_512.webp', quality=88, method=6)
    print(name, os.path.getsize(f'{OUT}/{name}.ptex')/1e6, 'MB')
os.makedirs(OUT, exist_ok=True)
write('terrain_albedo', A, encA, 1); write('terrain_normal', B, encB, 0)
