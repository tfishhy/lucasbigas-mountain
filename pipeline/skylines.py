"""Extract the terrain/sky boundary from the calibrated photographs, column by column (NaN = unusable)."""
import numpy as np,json
from PIL import Image,ImageDraw
from scipy.ndimage import median_filter,gaussian_filter,binary_opening
def sky(i,a):
    r,g,b=[a[...,k] for k in range(3)]; lum=a.mean(-1)
    if i==14: return (b-r>45)
    if i==1:  return (b-r>75)
    if i==16:
        L=gaussian_filter(lum,.7); ref=np.percentile(L[:,1240:1290],50,axis=1)[:,None]; return L>ref-16-np.linspace(6,0,a.shape[0])[:,None]*0
    gy,gx=np.gradient(gaussian_filter(lum,1.0)); tex=gaussian_filter(np.hypot(gx,gy),1.5)
    return (b-r>28)|((b-r>2)&(lum>150)&(tex<5.5))
R={14:(330,1250,150,560),16:(766,1250,60,330),1:(490,1590,40,1000),6:(0,1920,220,690)}
# usable column ranges in photo 6 (cloud behind the ridge elsewhere) and a hand-traced Torre group
OK6=[(1092,1238),(1262,1445),(1470,1655),(1674,1705),(1722,1895)]
T6=np.array([(345,1605),(385,1570),(392,1500),(405,1470),(418,1485),(425,1530),(440,1590),(452,1560),(462,1540),(475,1570),(495,1570),(510,1600),(525,1620),(532,1600),(550,1582),(575,1600),(600,1640),(625,1690)],float)
T6=np.c_[T6[:,0]/.9896,(T6[:,1]-1240)/.9896+200]
out={}
for i,(x0,x1,y0,y1) in R.items():
    a=np.asarray(Image.open(f'data/ref/photos/{i:02d}.jpg').convert('RGB')).astype('f4'); s=sky(i,a); s=~binary_opening(~s,np.ones((3,3)))
    y=np.array([y0+np.argmax(~s[y0:y1,x]) for x in range(x0,x1)],'f4'); y=median_filter(y,5)
    if i==6:
        x=np.arange(x0,x1); ok=np.zeros(len(x),bool)
        for p,q in OK6: ok|=(x>=p)&(x<q)
        y=np.interp(x,x[ok],y[ok]).astype('f4'); y[x<1092]=np.nan; t=(x>=T6[0,0])&(x<=T6[-1,0]); y[t]=np.interp(x[t],*T6.T)
    out[i]=dict(x0=x0,y=[None if np.isnan(v) else float(v) for v in y])
    im=Image.fromarray(a.astype('u1'));d=ImageDraw.Draw(im);d.line([(x0+k,v) for k,v in enumerate(y) if not np.isnan(v)],fill=(255,0,0),width=1);im.crop((x0,y0-20,x1,y1)).save(f'data/ref/sl{i}.png')
json.dump(out,open('data/work/skylines.json','w'))
