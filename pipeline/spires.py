"""Rebuild the granite towers that no open DEM resolves.
Every calibrated photo gives an upper bound for terrain along each line of sight (its skyline). The crest heights are
sampled from that bound along the surveyed aretes, walls fall away from the crest, and the bound is applied again
(visual hull). Copernicus stays untouched wherever it is a genuine radar measurement."""
import numpy as np,json,sys,glob
sys.path.insert(0,'pipeline')
from geo import *
import rasterio
from numba import njit,prange
from rasterio.merge import merge
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from scipy.ndimage import distance_transform_edt,gaussian_filter,gaussian_filter1d
CX,CZ,SIZE,N=-1800,900,8192,2048; PX=SIZE/N
gx=CX-SIZE/2+(np.arange(N)+.5)*PX; gz=CZ-SIZE/2+(np.arange(N)+.5)*PX; GX,GZ=np.meshgrid(gx,gz)
def warp(pat,rs,nod=None):
    m,t=merge(sorted(glob.glob(pat)));o=np.zeros((N,N),'f4')
    reproject(m[0].astype('f4'),o,src_transform=t,src_crs='EPSG:4326',dst_transform=from_origin(X0+CX-SIZE/2,Y0-CZ+SIZE/2,PX,PX),dst_crs='EPSG:32718',resampling=rs);return o
J=json.load(open('data/work/cameras.json'));SK=json.load(open('data/work/skylines.json'));P=J['peaks']
def hull_view(k,x,z):
    """highest terrain allowed by photo k at x,z (inf where it says nothing)"""
    c=J['cameras'][k];s=SK[k];r,u,f=cam_axes(c['yaw'],c['pitch'],c['roll']);col=np.arange(len(s['y']))+s['x0'];y=np.array([np.nan if v is None else v for v in s['y']])
    a=(col-960)/c['f'];b=(c['h']/2-y)/c['f'];ad,bd=a.copy(),b.copy()
    for _ in range(12): q=1+c['k1']*(ad*ad+bd*bd);ad,bd=a/q,b/q
    D=f[:,None]+r[:,None]*ad+u[:,None]*bd; az=np.arctan2(D[0],-D[2]);el=D[1]/np.hypot(D[0],D[2]);o=np.argsort(az);az,el=az[o],el[o]
    dx,dz=x-c['x'],z-c['z'];d=np.hypot(dx,dz);A=np.arctan2(dx,-dz);A=(A-az[0]+np.pi)%(2*np.pi)-np.pi+az[0]
    e=np.interp(A,az,el,left=np.nan,right=np.nan);h=c['y']+e*d+drop(d);return np.where(np.isnan(h),np.inf,h)
def hull(x,z,views,slack=0.):
    h=np.full(np.shape(x),np.inf)
    for k in views: h=np.minimum(h,hull_view(k,x,z)+slack)
    return h
p=lambda n:(P[n][0],P[n][1])
# crest polylines: (x,z,cap height or None=photo skyline), wall slopes (deg) on the left/right of travel direction, views
FITZ=['14','16','6'];TOR=['1','6']
CR=[
 # main divide, south to north: de la S .. Guillaumet
 dict(v=FITZ,pts=[(571,2905,2163),(380,2640,2230),(*p('S'),None),(225,2180,None),(265,1990,None),(*p('Exupery'),None),(225,1760,None),(190,1640,None),(*p('Juarez'),None),(190,1370,None),(215,1210,None),(*p('Poincenot'),None),(222,960,None),(213,874,None),(205,760,None),(195,640,None),(130,500,None),(90,350,None),(60,180,None),(*p('FitzRoy'),None),(50,-90,None),(95,-190,None),(150,-330,None),(200,-430,None),(*p('ValBiois'),None),(300,-620,None),(400,-760,None),(*p('Mermoz'),None),(600,-960,None),(*p('Guillaumet'),None),(850,-1230,2400),(900,-1330,2250)],W=72,E=73),
 # Fitz Roy broad summit mass and western buttresses (surveyed aretes, heights interpolated to published summits)
 dict(v=FITZ,pts=[(-3,0,3400),(-60,-40,3330),(-130,-80,3180),(-250,-150,2850),(-420,-190,2500),(-650,-330,2200)],W=70,E=70),
 dict(v=FITZ,pts=[(-3,0,None),(-35,60,None),(-70,125,None),(-100,190,None),(-125,240,None),(-140,290,None)],W=74,E=74),
 dict(v=FITZ,pts=[(-3,0,3400),(-35,70,3340),(-90,130,3200),(-170,170,3000),(-300,150,2700),(-480,60,2450)],W=70,E=70),
 dict(v=FITZ,pts=[(-354,483,2938),(-300,380,2790),(-200,250,2830)],W=70,E=70),
 dict(v=[],pts=[(-440,750,2520),(-425,769,2550),(-405,800,2530)],W=71,E=71),
 dict(v=[],pts=[(140,1480,2440),(0,1530,2330),(-140,1560,2200)],W=66,E=66),
 dict(v=FITZ,pts=[(P['Poincenot'][0],P['Poincenot'][1],None),(170,1070,2900),(90,1080,2700),(-40,1060,2450)],W=70,E=70),
 # Torre chain, south to north
 dict(v=TOR,pts=[(-4400,2850,2700),(-4330,2650,2560),(-4230,2420,2620),(-4150,2280,None),(P['Torre'][0],P['Torre'][1],None),(-4090,2080,None),(-4075,2000,None),(P['Egger'][0],P['Egger'][1],None),(-4075,1850,None),(P['Herron'][0],P['Herron'][1],None),(-4010,1730,None),(P['Standhardt'][0],P['Standhardt'][1],None),(-3890,1560,None),(-3900,1440,2420),(-3940,1250,2250),(-3985,1000,2230),(-4063,782,2394),(-4100,730,2310),(-4126,702,2360),(-4171,638,2330),(-4150,525,2340),(-4120,460,2240),(-4095,401,2300),(-4060,290,2170),(-3998,161,2281),(-4060,60,2150),(-4237,-143,2275)],W=74,E=74),
 # Torre SE ridge towards El Mocho; Egger/Standhardt east pillars
 dict(v=TOR,pts=[(P['Torre'][0],P['Torre'][1],None),(-3990,2210,2820),(-3860,2260,2480),(-3700,2300,2300),(-3480,2310,2120)],W=72,E=70),
 dict(v=[],pts=[(-2750,2330,1900),(-2673,2346,1953),(-2590,2350,1900)],W=72,E=72),
]
@njit(parallel=True,fastmath=True)
def walls(out,I,J,x,z,H,tx,tz,fx,fz,gain,tW,tE):
    """height left standing at every pixel by faceted walls falling from each crest sample"""
    x0=CX-SIZE/2+PX/2;z0=CZ-SIZE/2+PX/2
    for k in prange(len(I)):
        px=x0+J[k]*PX;pz=z0+I[k]*PX;best=out[I[k],J[k]]
        for n in range(len(x)):
            dx=px-x[n];dz=pz-z[n];d2=dx*dx+dz*dz
            if d2>760*760: continue
            d=np.sqrt(d2)
            if H[n]-(.7*d-5)*min(tW,tE)*.8<best: continue
            dp=-1e9
            for q in range(len(fx)):
                v=(dx*fx[q]+dz*fz[q])*gain[q]
                if v>dp: dp=v
            dp=.8*dp+.2*d;w=.5-.5*(dx*tz[n]-dz*tx[n])/max(d,1e-3);f=max(dp-5,0.)*(tW*(1-w)+tE*w)
            if f>1150: f=1150+(f-1150)*.6
            if H[n]-f>best: best=H[n]-f
        out[I[k],J[k]]=best
def build():
    cop=warp('data/raw/Copernicus*S50*DEM.tif',Resampling.cubic_spline); flm=np.maximum(warp('data/raw/aux_S50*_FLM.tif',Resampling.nearest),0)
    void=np.round(flm)>2; dist_meas=distance_transform_edt(void)*PX   # metres inside a void
    out=np.full((N,N),-1e4,'f4'); crest_dbg=[]
    rng=np.random.default_rng(7); todo_i,todo_j=np.nonzero(distance_transform_edt(~void)*PX<90)
    for c in CR:
        nf=9; ang=(np.arange(nf)+rng.uniform(-.32,.32,nf))*2*np.pi/nf; gain=rng.uniform(.9,1.12,nf); fx,fz=np.cos(ang),np.sin(ang)
        q=np.array([[a,b,np.nan if h is None else h] for a,b,h in c['pts']],float); L=np.r_[0,np.cumsum(np.hypot(*np.diff(q[:,:2],axis=0).T))]; t=np.arange(0,L[-1],5.)
        x,z=np.interp(t,L,q[:,0]),np.interp(t,L,q[:,1]); known=~np.isnan(q[:,2]); H=hull(x,z,c['v']) if c['v'] else np.full(len(t),np.inf)
        cap=np.full(len(t),np.inf)
        for i in range(len(q)-1):
            m=(t>=L[i])&(t<=L[i+1])
            if known[i] and known[i+1]: cap[m]=np.interp(t[m],L[i:i+2],q[i:i+2,2])
        H=np.minimum(H,cap); bad=~np.isfinite(H)
        if bad.all(): continue
        if bad.any(): H[bad]=np.interp(t[bad],t[~bad],H[~bad])
        tx,tz=np.gradient(gaussian_filter1d(x,6)),np.gradient(gaussian_filter1d(z,6)); n=np.hypot(tx,tz);tx/=n;tz/=n
        crest_dbg.append((x,z,H)); walls(out,todo_i,todo_j,x,z,H,tx,tz,fx,fz,gain,np.tan(np.radians(c['W'])),np.tan(np.radians(c['E'])))
    up=np.minimum(hull(GX,GZ,FITZ,6.),np.inf); ut=hull(GX,GZ,TOR,4.)
    fit=np.where(GX>-2500,up,ut); out=np.where(out>fit,fit-.3*np.minimum(out-fit,250),out)
    k=28.; rec=np.where(out>cop-150,np.maximum(out,cop)+k*np.exp(-np.abs(out-cop)/k)*.5,cop)
    # trust radar away from voids: allow at most a little growth, ramping up inside the void
    W=np.clip((dist_meas+25)/45,0,1); W=gaussian_filter(W,2.)
    lim=cop+W*4000*W; h=np.minimum(rec,np.maximum(lim,cop)); 
    prov=np.where(void,.5,0).astype('f4'); prov=np.maximum(prov,np.clip((h-cop)/20,0,1))
    return cop,h.astype('f4'),void,prov,crest_dbg
def skyline_of(h,k):
    """re-project the model into photo k: skyline row per column"""
    c=J['cameras'][k];r,u,f=cam_axes(c['yaw'],c['pitch'],c['roll']);X=np.c_[GX.ravel()-c['x'],h.ravel()-c['y'],GZ.ravel()-c['z']];d=np.hypot(X[:,0],X[:,2]);X[:,1]-=drop(d)
    w=X@f;ok=w>1500;X,w=X[ok],w[ok];a,b=X@r/w,X@u/w;q=1+c['k1']*(a*a+b*b);px,py=960+c['f']*a*q,c['h']/2-c['f']*b*q
    y=np.full(1920,1e9);m=(px>=0)&(px<1920);np.minimum.at(y,px[m].astype(int),py[m]);
    for s in (1,2,3,4):
        y=np.where(y>1e8,np.minimum(np.roll(y,s),np.roll(y,-s)),y)
    return y
if __name__=='__main__':
    from PIL import Image,ImageDraw
    cop,h,void,prov,dbg=build(); np.savez_compressed('data/work/spires.npz',cop=cop,h=h,void=void,prov=prov)
    i=np.unravel_index(h.argmax(),h.shape);print('max',h.max(),'at',GX[i],GZ[i],'changed km2',(np.abs(h-cop)>10).sum()*PX*PX/1e6)
    ims=[]
    for k in('14','16','6','1'):
        y0=skyline_of(cop,k);y=skyline_of(h,k);s=SK[k];ref=np.array([np.nan if v is None else v for v in s['y']]);x=np.arange(len(ref))+s['x0'];c=J['cameras'][k]
        e=y[x]-ref;g=np.isfinite(e)&(np.abs(e)<1e4);D=np.hypot(c['x'],c['z']) if k!='1' else np.hypot(c['x']+4100,c['z']-2150);m=D/c['f'];e0=(y0[x]-ref)[g]
        print(f"photo {k}: skyline error median {np.median(np.abs(e[g]))*m:.0f} m, p90 {np.percentile(np.abs(e[g]),90)*m:.0f} m | raw Copernicus median {np.median(np.abs(e0))*m:.0f} m, p90 {np.percentile(np.abs(e0),90)*m:.0f} m")
        im=Image.open(f'data/ref/photos/{int(k):02d}.jpg').convert('RGB');d=ImageDraw.Draw(im)
        for yy,col in((y0,(0,80,255)),(y,(255,0,0))): d.line([(q,float(np.clip(yy[q],-50,3000))) for q in range(1920)],fill=col,width=2)
        bx={'14':(330,180,1290,620),'16':(720,90,1320,365),'6':(0,200,1920,700),'1':(0,60,1920,1400)}[k];q=im.crop(bx);ims.append(q.resize((950,int(q.height*950/q.width)),3))
    hy,hx=np.gradient(h,PX);sh=np.clip((1+hx*.7+hy*.7)/np.sqrt(1+hx**2+hy**2)/1.7,0,1)*255
    S=Image.new('RGB',(1900,1560));S.paste(ims[0],(0,0));S.paste(ims[1],(950,0));S.paste(ims[2],(0,440));S.paste(ims[3].resize((620,int(620*ims[3].height/950))),(950,440))
    hs=Image.fromarray(sh.astype('u1'));S.paste(hs.crop((1200,300,2048,1300)).resize((720,849)),(0,700));S.paste(hs.crop((200,700,900,1250)).resize((840,660)),(740,890));S.save('data/ref/spire_check.png')
