"""Solve camera poses of the CC reference photographs from surveyed summits (bundle adjustment)."""
import numpy as np,json,sys
sys.path.insert(0,'pipeline')
from geo import *
from scipy.optimize import least_squares
# lat, lon, published height, sigma(position m), sigma(height m)
PK={'FitzRoy':(-49.27125,-73.04321,3405,15,3),'Poincenot':(-49.28045,-73.03979,3002,30,6),'Exupery':(-49.28818,-73.03882,2558,30,15),
'Juarez':(-49.28447,-73.03978,2482,30,30),'S':(-49.29277,-73.03957,2335,30,20),'Mermoz':(-49.26362,-73.03712,2732,40,20),'Guillaumet':(-49.2609,-73.03298,2579,40,20),
'ValBiois':(-49.2668,-73.04067,2653,40,60),'Torre':(-49.29194,-73.09923,3102,40,15),'Egger':(-49.29089,-73.09913,2850,80,60),'Herron':(-49.28853,-73.0983,2750,80,60),
'Standhardt':(-49.28672,-73.09648,2730,60,60)}
W,H=1920,None
PH={14:dict(h=1280,gps=(-49.283428,-72.986046),sg=60,sy=90,sk=.15,f=1000,p=dict(FitzRoy=(1010.4,251.8),Poincenot=(800.2,290.6),Exupery=(578.4,366.1),Juarez=(700.5,401.9),S=(456.9,415.5),Mermoz=(1221,354),ValBiois=(1129,385.5))),
16:dict(h=1273,gps=(-49.302324,-72.930368),sg=80,sy=20,f=2200,p=dict(FitzRoy=(970.5,129),Poincenot=(815.5,164),Mermoz=(1137,241),Guillaumet=(1200,263),ValBiois=(1065,256),Juarez=(733,252))),
5:dict(h=1080,gps=(-49.344667,-72.86),sg=150,f=2000,p=dict(FitzRoy=(1035,276.6),Poincenot=(920.6,314.8),Exupery=(802.8,371.7),Juarez=(856.4,389.6),Torre=(537.7,378.2),Mermoz=(1183,367.6),Guillaumet=(1243,385.5),Egger=(565,410.7))),
6:dict(h=1080,gps=(-49.397333,-72.7635),sg=300,f=5000,p=dict(FitzRoy=(1568,275.8),Poincenot=(1339,368.8),Exupery=(1101,490),Juarez=(1205.5,527),Torre=(411,432),Egger=(467,503),Herron=(500,533),Standhardt=(556,547.6),Mermoz=(1879,483))),
1:dict(h=1687,gps=(-49.327,-72.99),sg=2500,f=4000,p=dict(Torre=(776,104),Egger=(996,392),Herron=(1094,508),Standhardt=(1312,558)))}
names=list(PK); P0=np.array([[*local(a,b),c] for a,b,c,_,_ in PK.values()]); sp=np.array([[s,s,t] for *_,s,t in PK.values()])
cop=np.load('data/raw/cop_10m.npy')
def ground(x,z):
    j,i=int((x+10000)/10),int((z+10000)/10); return float(cop[i,j]) if 0<=i<2000 and 0<=j<2000 else 420.
C=[]
for k,v in PH.items():
    x,z=local(*v['gps']); t=P0[names.index('FitzRoy' if 'FitzRoy' in v['p'] else 'Torre' if k==1 else 'Poincenot')]
    C+= [x,z,ground(x,z)+2,np.arctan2(t[0]-x,-(t[1]-z)),.05,0,v['f'],0.]
C=np.array(C)
def proj(c,p,h):
    r,u,f=cam_axes(*c[3:6]); d=np.array([p[0]-c[0],0,p[1]-c[1]]); d[1]=p[2]-c[2]-drop(np.hypot(d[0],d[2])); w=d@f
    a,b=(d@r)/w,(d@u)/w; k=1+c[7]*(a*a+b*b); return np.array([960+c[6]*a*k, h/2-c[6]*b*k])
def res(q):
    p=q[:P0.size].reshape(P0.shape);cs=q[P0.size:].reshape(-1,8);r=[((p-P0)/sp).ravel()]
    for (k,v),c,c0 in zip(PH.items(),cs,C.reshape(-1,8)):
        r.append((c[:2]-c0[:2])/v['sg']); r.append([(c[2]-ground(c[0],c[1])-2)/v.get('sy',15),c[5]/.03,(c[6]/v['f']-1)/1.,c[7]/v.get('sk',1e-3)])
        for n,uv in v['p'].items(): r.append((proj(c,p[names.index(n)],v['h'])-uv)/1.5)
    return np.concatenate(r)
if __name__=='__main__':
    s=least_squares(res,np.concatenate([P0.ravel(),C]),loss='soft_l1',x_scale='jac',max_nfev=300)
    p=s.x[:P0.size].reshape(P0.shape);cs=s.x[P0.size:].reshape(-1,8);out={}
    for n,a,b in zip(names,p,P0): print(f'{n:11s} moved {a[0]-b[0]:6.0f} {a[1]-b[1]:6.0f}  height {a[2]:6.0f} (published {b[2]:.0f})')
    for (k,v),c in zip(PH.items(),cs):
        e=[np.hypot(*(proj(c,p[names.index(n)],v['h'])-uv)) for n,uv in v['p'].items()]
        x,z=local(*v['gps']);dist=np.hypot(c[0],c[1])
        print(f"photo {k:2d} rms {np.sqrt(np.mean(np.square(e))):.2f}px (={np.sqrt(np.mean(np.square(e)))/c[6]*dist:.1f} m at summit) max {max(e):.1f}  moved {c[0]-x:.0f},{c[1]-z:.0f}  y {c[2]:.0f} yaw {np.degrees(c[3])%360:.1f} f {c[6]:.0f} k1 {c[7]:.3f}")
        out[k]=dict(x=c[0],z=c[1],y=c[2],yaw=c[3],pitch=c[4],roll=c[5],f=c[6],k1=c[7],w=1920,h=v['h'])
    json.dump(dict(cameras=out,peaks={n:list(a) for n,a in zip(names,p)}),open('data/work/cameras.json','w'),indent=1)
