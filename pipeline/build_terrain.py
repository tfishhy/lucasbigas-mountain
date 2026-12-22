"""Fuse everything into the runtime terrain levels.  usage: build_terrain.py cover|spires|height|water
MOUNTAIN=<id> in the environment builds mountains/<id>.json instead of Fitz Roy (pipeline/mountain.py does this)."""
import numpy as np,json,sys,gzip,glob,os,time
sys.path.insert(0,'pipeline')
from geo import *
import rasterio
from rasterio.merge import merge
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from scipy.ndimage import gaussian_filter as G,zoom,distance_transform_edt as edt,label,binary_dilation,map_coordinates
from PIL import Image,ImageDraw
OUT=os.environ.get('OUT',f'public/data/{ID}');os.makedirs(OUT,exist_ok=True);T0=time.time()
def log(*a): print(f'{time.time()-T0:5.1f}s',*a,flush=True)
LV=dict(far=(0,0,65536,2048),mid=(0,0,20480,4096),core=(*((-1800,900) if FITZROY else SITE.get('core',(0,0))),8192,4096))
def warp(pat,cx,cz,size,n,rs):
    m,t=merge(sorted(glob.glob(pat)));o=np.zeros((n,n),'f4')
    reproject(m[0].astype('f4'),o,src_transform=t,src_crs='EPSG:4326',dst_transform=from_origin(X0+cx-size/2,Y0-cz+size/2,size/n,size/n),dst_crs=f'EPSG:{EPSG}',resampling=rs,num_threads=4);return o
def sm(x,a,b): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def resample(a,src,dst):
    """a on level src -> grid of level dst (bilinear)"""
    (cx,cz,s,_),(dx,dz,d,n)=src,dst;N=a.shape[0];q=dx-d/2+(np.arange(n)+.5)*d/n;r=dz-d/2+(np.arange(n)+.5)*d/n
    u=(q-cx+s/2)/s*N-.5;v=(r-cz+s/2)/s*N-.5;j=np.clip(u,0,N-1.001);i=np.clip(v,0,N-1.001);j0=j.astype(int);i0=i.astype(int);fu=(j-j0)[None].astype('f4');fv=(i-i0)[:,None].astype('f4')
    A=a[i0];B=a[i0+1];return (A[:,j0]*(1-fu)+A[:,j0+1]*fu)*(1-fv)+(B[:,j0]*(1-fu)+B[:,j0+1]*fu)*fv
def dump(name,a):
    open(f'{OUT}/{name}.bin.gz','wb').write(gzip.compress(a.tobytes(),6));log(name,a.shape,round(os.path.getsize(f'{OUT}/{name}.bin.gz')/1e6,2),'MB')
# ---------------------------------------------------------------- land cover from Sentinel-2
SUN={'20200101':(54,48),'20220127':(47.5,50),'20210226':(39,43)} # elevation, azimuth (deg)
def cover():
    dm=warp(f'{RAW}/Copernicus*S50*DEM.tif' if FITZROY else f'{RAW}/Copernicus*DEM.tif',0,0,20480,2048,Resampling.cubic);df=warp(f'{RAW}/Copernicus*DEM.tif',0,0,65536,2048,Resampling.cubic)
    def correct(b,dem,px,el,az):
        """brightness each pixel would have on flat ground"""
        el,az=np.radians((el,az));gz,gx=np.gradient(G(dem,1),px);n=1/np.sqrt(1+gx**2+gz**2);L=(np.sin(az)*np.cos(el),np.sin(el),-np.cos(az)*np.cos(el));ci=np.clip((-gx*L[0]+L[1]-gz*L[2])*n,0,1)
        return np.clip((np.sin(el)+.35)/(ci+.35),.6,2.2)
    def scene(date,h,dem,px):
        if not FITZROY: # layers already mosaicked from several satellite tiles; the sun is stored with them
            z=np.load(f'{WORK}/layer_{h}_{date}.npz');return z['b'].astype('f4')/1e4,correct(None,dem,px,*z['sun'])
        b=np.stack([np.load(f'{WORK}/s2_{date}_{k}_{h}.npy').astype('f4')/1e4 for k in('B02','B03','B04','B08','B11')]);return b,correct(b,dem,px,*SUN[date])
    for name,h,dem,px,dates in(('mid',10240,dm,10,('20200101','20220127','20210226') if FITZROY else range(SITE['layers'])),('far',32768,df,32,('20220127',) if FITZROY else range(SITE['layers']))):
        R,Cv=[],[]
        for d in dates:
            b,k=scene(d,h,dem,px);B,Gr,Rd,N,Sw=b;ndsi=(Gr-Sw)/(Gr+Sw+1e-3);ndvi=(N-Rd)/(N+Rd+1e-3);ndwi=(Gr-N)/(Gr+N+1e-3)
            lum=(B+Gr+Rd)/3;shade=lum<.12
            snow=sm(ndsi,.3,.6)*sm(lum*k,.16,.4); ice=snow*sm((B-Rd)/(B+Rd+.01),.02,.12)*(1-sm(lum*k,.55,.85))
            forest=sm(ndvi,.58,.74)*(1-sm(Gr*k,.075,.125));grass=sm(ndvi,.2,.5)*(1-forest)
            if not FITZROY: gap=B<=0;k=np.where(gap,np.nan,k);forest,snow,ice,grass=(np.where(gap,np.nan,q) for q in(forest,snow,ice,grass))
            R.append(np.stack([Rd,Gr,B])*k);Cv.append(np.stack([forest,snow,ice,grass]))
        if FITZROY: R=np.median(R,0) if len(R)>1 else R[0];Cv=np.median(Cv,0) if len(Cv)>1 else Cv[0]
        else: R,Cv=(np.nan_to_num(np.nanmedian(q,0)) for q in(R,Cv))
        R=np.clip(R,0,1);s=np.where(R<=.0031308,R*12.92,1.055*R**(1/2.4)-.055);Image.fromarray((s.transpose(1,2,0)*255).astype('u1')).save(f'{OUT}/sat_{name}.webp',quality=92,method=4)
        c=(np.clip(Cv,0,1).transpose(1,2,0)*255).astype('u1');dump(f'cover_{name}',c);np.save(f'{WORK}/cover_{name}.npy',c)
    Image.fromarray(np.hstack([np.asarray(Image.open(f'{OUT}/sat_mid.webp'))[::2,::2],np.load(f'{WORK}/cover_mid.npy')[::2,::2,:3]])).save(f'{REF}/cover.jpg')
# ---------------------------------------------------------------- lakes
NAMES=[('Laguna de los Tres',-49.2784,-72.9893,(.10,.42,.46)),('Laguna Sucia',-49.285,-73.0027,(.07,.33,.42)),('Laguna Torre',-49.329,-73.005,(.36,.40,.33)),('Laguna Capri',-49.302,-72.931,(.05,.13,.15)),
('Laguna Madre',-49.2964,-72.956,(.05,.17,.19)),('Laguna Hija',-49.306,-72.9525,(.05,.16,.18)),('Lago Eléctrico',-49.217,-73.04,(.22,.44,.42)),('Laguna Piedras Blancas',-49.2629,-72.9691,(.24,.42,.40)),('Lago Viedma',-49.5,-72.65,(.25,.42,.43)),('Laguna Pollone',-49.2302,-73.0541,(.2,.42,.4)),('Laguna Cóndor',-49.1955,-72.9452,(.05,.15,.18)),('Laguna Azul',-49.2152,-72.9801,(.05,.2,.24)),('Laguna Nieta',-49.3089,-72.9496,(.05,.16,.18))]
if not FITZROY: NAMES=[(r['name'],r['lat'],r['lon'],r['color']) for r in SITE['lakes']] or [('',0,0,(.06,.18,.2))]
def lakes(dem):
    """label image on the mid grid from Copernicus water mask + OSM polygons"""
    cx,cz,s,n=LV['mid'];px=s/n;w=warp(f'{RAW}/aux_S50*_WBM.tif' if FITZROY else f'{RAW}/aux_*_WBM.tif',cx,cz,s,n,Resampling.nearest)==2;w=G(w.astype('f4'),4)>.5
    im=Image.new('L',(n,n));d=ImageDraw.Draw(im)
    for e in json.load(open(f'{RAW}/osm.json',encoding='utf8'))['elements']:
        t=e.get('tags',{})
        if e['type']=='way' and t.get('natural')=='water' and t.get('water') not in('river','wastewater'):
            P=[local(g['lat'],g['lon']) for g in e['geometry']];P=[((x-cx+s/2)/px,(z-cz+s/2)/px) for x,z in P];a=.5*abs(sum(P[i][0]*P[i-1][1]-P[i-1][0]*P[i][1] for i in range(len(P))))*px*px
            if a>4000: d.polygon(P,fill=1)
    w|=np.asarray(im)>0;w=G(w.astype('f4'),1.2)>.5;L,k=label(w);out=[];M=np.zeros_like(L)
    for q in range(1,k+1):
        m=L==q if False else None
    from scipy.ndimage import find_objects
    for q,sl in enumerate(find_objects(L),1):
        m=L[sl]==q;A=m.sum()*px*px
        if A<4000: continue
        lvl=float(np.percentile(dem[sl][m],35));i,j=np.nonzero(m);x=cx-s/2+(j.mean()+sl[1].start)*px;z=cz-s/2+(i.mean()+sl[0].start)*px
        best=min(NAMES,key=lambda r:np.hypot(*(np.array(local(r[1],r[2]))-(x,z))));dd=np.hypot(*(np.array(local(best[1],best[2]))-(x,z)));nm=best if dd<max(500,.5*A**.5) else None
        bb=[cx-s/2+sl[1].start*px-30,cx-s/2+sl[1].stop*px+30,cz-s/2+sl[0].start*px-30,cz-s/2+sl[0].stop*px+30]
        M[sl][m]=len(out)+1;out.append(dict(id=f'lake{len(out)}',name=nm[0] if nm else '',level=round(lvl,2),minX=bb[0],maxX=bb[1],minZ=bb[2],maxZ=bb[3],area=round(A),color=nm[3] if nm else (.06,.18,.2),turbidity=.8 if nm and nm[3][0]>.2 else .35 if nm else .3))
    return M,out
# ---------------------------------------------------------------- heights
def summits(H):
    """30 m radar rounds sharp summits off. Raise each surveyed peak to its published height with a narrow cap; returns where that was done."""
    cx,cz,s,n=LV['core'];P=np.zeros((n,n),'f4')
    for q in SITE['peaks']:
        if max(abs(q['x']),abs(q['z']))>10000: continue
        k='core' if max(abs(q['x']-cx),abs(q['z']-cz))<s/2-300 else 'mid';ax,az,S,N=LV[k];px=S/N;r=int(180/px);j=int((q['x']-ax+S/2)/px);i=int((q['z']-az+S/2)/px)
        if min(i,j)<r or max(i,j)>=N-r: continue
        w=H[k][i-r:i+r,j-r:j+r];a,b=np.unravel_index(w.argmax(),w.shape);up=q['ele']-float(w[a,b])
        if not 3<up<200: log(q['name'],'published',q['ele'],'radar',round(q['ele']-up),'left as it is');continue
        x,z=ax-S/2+(j-r+b+.5)*px,az-S/2+(i-r+a+.5)*px;R=float(np.clip(up*1.6,45,170));q['x'],q['z']=x,z;log(q['name'],'raised by',round(up),'m')
        for L,(ax,az,S,N) in LV.items():
            px=S/N;X=ax-S/2+(np.arange(N)+.5)*px-x;Z=az-S/2+(np.arange(N)+.5)*px-z;u=np.nonzero(abs(X)<R*5)[0];v=np.nonzero(abs(Z)<R*5)[0]
            if not len(u) or not len(v): continue
            b=up*np.exp(-(np.hypot(X[u][None],Z[v][:,None])/R)**1.25);sl=np.s_[v[0]:v[-1]+1,u[0]:u[-1]+1];H[L][sl]+=b
            if L=='core': P[sl]=np.maximum(P[sl],.5*np.clip(b/8,0,1))
    return P
def spires():
    import spires as q
    c,h,v,p,_=q.build();np.savez_compressed(f'{WORK}/spires.npz',cop=c,h=h,void=v,prov=p);log('spires',h.max())
def height():
    from detail import flute,gullies,rough
    if FITZROY: from spires import hull,FITZ,TOR
    H={k:warp(f'{RAW}/Copernicus*DEM.tif' if k=='far' else f'{RAW}/Copernicus*S50*DEM.tif' if FITZROY else f'{RAW}/Copernicus*DEM.tif',*v,Resampling.cubic_spline) for k,v in LV.items()};log('warped')
    sp=(LV['core'][0],LV['core'][1],8192,2048);edge=lambda l:(lambda d:1-sm(d,.44,.49))(np.maximum(*np.meshgrid(*[np.abs((np.arange(LV[l][3])+.5)/LV[l][3]-.5)]*2)))
    if FITZROY: Z=np.load(f'{WORK}/spires.npz');H['core']+=resample(Z['h']-Z['cop'],sp,LV['core']);prov=resample(Z['prov'],sp,LV['core'])
    else: prov=summits(H);prov=np.maximum(prov,.5*(np.round(warp(f'{RAW}/aux_*_FLM.tif',*LV['core'],Resampling.nearest))>2))
    lk,meta=lakes(H['mid']);cm=np.load(f'{WORK}/cover_mid.npy').astype('f4')/255;cf=np.load(f'{WORK}/cover_far.npy').astype('f4')/255;log(len(meta),'lakes')
    # mid-level mask fields
    cv=[resample(cm[...,k],(0,0,20480,2048),LV['mid']) for k in range(4)];wat=(lk>0)
    for k in('mid','core'):
        cx,cz,s,n=LV[k];px=s/n;h=H[k];x0=cx-s/2+px/2;z0=cz-s/2+px/2
        c=cv if k=='mid' else [resample(a,LV['mid'],LV['core']) for a in cv];w=wat.astype('f4') if k=='mid' else resample(wat.astype('f4'),LV['mid'],LV['core'])
        if k=='mid' and FITZROY: h+=resample(np.pad((Z['h']-Z['cop'])[1:-1,1:-1],1),sp,LV['mid'])*(resample(np.pad(np.ones((2046,2046),'f4'),1),sp,LV['mid'])>.99)
        dry=1-sm(G(w,30/px),.02,.3)
        gs=G(h,24/px);gz,gx=np.gradient(gs,px);sl=np.hypot(gx,gz);soft=np.clip(c[1]*(1-sm(sl,.6,1.1))+.85*c[0],0,1)
        ridge=np.clip((gs-G(h,90/px))/25+.6,.35,1)
        h=gullies(h,gx,gz,(sm(sl,.22,.6)*(1-.75*sm(sl,1.6,2.6))*(1-.88*soft)*dry*ridge).astype('f4'),x0,z0,px,px*3.2);log(k,'gullies')
        gz,gx=np.gradient(G(h,9/px),px);sl=np.hypot(gx,gz)
        h=flute(h,gx.astype('f4'),gz.astype('f4'),(sm(sl,.85,1.7)*dry).astype('f4'),x0,z0,px,px*2.6);log(k,'flutes')
        h=rough(h,((.25+.75*sm(sl,.3,.8))*(1-.8*soft)*dry).astype('f4'),x0,z0,px,px*3)
        if k=='core' and FITZROY:
            m=prov>.55;ii,jj=np.nonzero(m);X=x0+jj*px;ZZ=z0+ii*px;e=X>-2500;lim=np.where(e,hull(X,ZZ,FITZ,5.),hull(X,ZZ,TOR,4.));v=h[m];h[m]=np.where(v>lim,lim-.3*np.minimum(v-lim,60),v);log('hull clip')
        H[k]=h.astype('f4')
    # glue levels: finer data flows into coarser ones
    e=edge('core');mc=resample(np.pad(np.ones((4094,4094),'f4'),1),LV['core'],LV['mid'])*0
    core_f=G(H['core'],1.1);cx,cz,s,n=LV['mid'];q=np.abs(cx-s/2+(np.arange(n)+.5)*5-LV['core'][0])/8192;r=np.abs(cz-s/2+(np.arange(n)+.5)*5-LV['core'][1])/8192;W=1-sm(np.maximum(q[None],r[:,None]),.40,.47)
    H['mid']=H['mid']*(1-W)+resample(core_f,LV['core'],LV['mid'])*W
    # lakes: flatten, carve plausible basins (bathymetry is NOT measured)
    d=edt(wat)*5.;do,idx=edt(~wat,return_indices=True);do*=5;lab=lk[tuple(idx)];lv=np.array([0]+[m['level'] for m in meta],'f4')[lab];mx=np.array([0]+[min(55,3+.075*m['area']**.5) for m in meta],'f4')[lab]
    bed=lv-mx*(1-np.exp(-d*.30/np.maximum(mx,1)))-.05;sh=np.maximum(H['mid'],lv+.15+do*.035);bl=1-sm(do,15,60);np.save(f'{WORK}/lk.npy',lk)
    LF=dict(bed=bed-H['mid'],);H0=H['mid'];H['mid']=np.where(wat,bed,H0*(1-bl)+sh*bl)
    wc=resample(wat.astype('f4'),LV['mid'],LV['core']);bc=resample(H['mid'],LV['mid'],LV['core']);dc=resample((1-sm(do,15,60)).astype('f4'),LV['mid'],LV['core']);H['core']=H['core']*(1-dc)+bc*dc;log('lakes carved')
    q=np.abs(np.arange(2048)+.5-1024)/2048*65536/20480;W=1-sm(np.maximum(q[None],q[:,None]),.40,.47);H['far']=H['far']*(1-W)+resample(G(H['mid'],2.5),LV['mid'],LV['far'])*W
    # far-level lakes (Viedma)
    wf=warp(f'{RAW}/aux_*_WBM.tif',0,0,65536,2048,Resampling.nearest);wf=(wf==2)|(wf==1);L,k=label(wf);from scipy.ndimage import find_objects
    for i,sl in enumerate(find_objects(L),1):
        m=L[sl]==i;A=m.sum()*32*32;x0,x1=sl[1].start*32-32768,sl[1].stop*32-32768;z0,z1=sl[0].start*32-32768,sl[0].stop*32-32768
        if A<3e5 or (max(abs(x0),abs(x1))<10240 and max(abs(z0),abs(z1))<10240): continue
        l=float(np.median(H['far'][sl][m]));H['far'][sl]=np.where(m,l-np.minimum(edt(m)*32*.2,60)-.5,H['far'][sl])
        if any(a['level']>l-6 and a['level']<l+6 and a['minX']<x1 and a['maxX']>x0 and a['minZ']<z1 and a['maxZ']>z0 for a in meta): meta[:]=[a for a in meta if not(a['level']>l-6 and a['level']<l+6 and a['minX']<x1 and a['maxX']>x0 and a['minZ']<z1 and a['maxZ']>z0)]
        v=A>1e8;meta.append(dict(id=f'far{i}',name='Lago Viedma' if v and FITZROY else '',level=round(l,2),minX=x0-60,maxX=x1+60,minZ=z0-60,maxZ=z1+60,area=round(A),color=(.25,.42,.43),turbidity=.8))
    info={}
    for k,h in H.items():
        a,b=float(h.min()),float(h.max());q=np.round((h-a)/(b-a)*65535).astype('u2');dl=q.copy();dl[:,1:]-=q[:,:-1];np.save(f'{WORK}/h_{k}.npy',h)
        z=((dl.astype('i2')<<1)^(dl.astype('i2')>>15)).astype('u2');dump(f'height_{k}',np.concatenate([(z>>8).astype('u1').ravel(),(z&255).astype('u1').ravel()]));info[k]=dict(n=h.shape[0],min=a,max=b)
    p=(np.clip(prov,0,1)*255).astype('u1')[::4,::4];dump('provenance',p)
    json.dump(dict(heights=info,lakes=meta,provenance=dict(n=1024)),open(f'{OUT}/terrain.json','w',encoding='utf8'),indent=1,ensure_ascii=False)
    i=np.unravel_index(H['core'].argmax(),H['core'].shape);log('summit',H['core'].max(),'named lakes',[(m['name'],m['level']) for m in meta if m['name']])
    h=H['core'];gz,gx=np.gradient(h,2);sh=np.clip((1+gx*.7+gz*.7)/np.sqrt(1+gx**2+gz**2)/1.7,0,1)*255;Image.fromarray(sh.astype('u1')).save(f'{REF}/core_hs.png')
def water():
    """signed distance to the shore, 10 m grid over the mid level: 128 = shoreline, +1 = .5 m into the lake"""
    w=np.load(f'{WORK}/lk.npy')>0;d=(edt(w)-edt(~w))*5.;d=d.reshape(2048,2,2048,2).mean((1,3));dump('water',np.clip(np.round(128+d*2),0,255).astype('u1'))
if __name__=='__main__': globals()[sys.argv[1]]()
