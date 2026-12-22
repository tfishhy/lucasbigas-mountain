"""Shared geometry. World: x east, z south, metres from the summit. The mountain is Fitz Roy unless MOUNTAIN names a file in mountains/."""
import json,os
import numpy as np
from pyproj import Transformer
ID=os.environ.get('MOUNTAIN','fitzroy'); FITZROY=ID=='fitzroy'
SITE=dict(e=642335.,n=4540553.,epsg=32718) if FITZROY else json.load(open(f'mountains/{ID}.json',encoding='utf8'))
X0,Y0,EPSG=SITE['e'],SITE['n'],SITE['epsg']
BASE='data' if FITZROY else f'data/{ID}'; RAW,WORK,REF=f'{BASE}/raw',f'{BASE}/work',f'{BASE}/ref'
_T=Transformer.from_crs(4326,EPSG,always_xy=True); _I=Transformer.from_crs(EPSG,4326,always_xy=True)
def local(lat,lon):
    e,n=_T.transform(lon,lat); return e-X0,Y0-n
def geographic(x,z):
    lon,lat=_I.transform(x+X0,Y0-z); return lat,lon
R_EFF=6371000/ (1-.13)  # curvature with standard refraction
def drop(d): return d*d/(2*R_EFF)
def cam_axes(yaw,pitch,roll):
    """yaw clockwise from north, pitch up, roll; returns right, up, forward (x,y,z)"""
    f=np.array([np.sin(yaw)*np.cos(pitch),np.sin(pitch),-np.cos(yaw)*np.cos(pitch)])
    r=np.array([np.cos(yaw),0,np.sin(yaw)]); u=np.cross(r,f); c,s=np.cos(roll),np.sin(roll)
    return r*c+u*s, u*c-r*s, f
