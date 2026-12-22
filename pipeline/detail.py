"""Geologically informed sub-grid detail (NOT measured): slope-aligned gullies and vertical wall fluting."""
import numpy as np
from numba import njit,prange
@njit(fastmath=True)
def h2(i,j,k):
    n=(i*374761393+j*668265263+k*974634777)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; n^=n>>16
    return (n&0xffff)/65535., ((n>>16)&0xffff)/65535.
@njit(fastmath=True)
def gr(i,j,k,x,y):
    a=h2(i,j,k)[0]*6.2831853; return np.cos(a)*x+np.sin(a)*y
@njit(fastmath=True)
def vn(x,y,k):
    """gradient noise in 0..1, lattice rotated per octave so no axis shows"""
    t=.61+k*1.37;c=np.cos(t);q=np.sin(t);x,y=x*c-y*q+k*13.7,x*q+y*c-k*9.1
    i=int(np.floor(x));j=int(np.floor(y));u=x-i;v=y-j;fx=u*u*u*(u*(u*6-15)+10);fy=v*v*v*(v*(v*6-15)+10)
    a=gr(i,j,k,u,v);b=gr(i+1,j,k,u-1,v);c=gr(i,j+1,k,u,v-1);d=gr(i+1,j+1,k,u-1,v-1);r=a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy
    return min(max(.5+r*.85,0.),1.)
@njit(fastmath=True)
def samp(h,x,y):
    n,m=h.shape;x=min(max(x,0.),m-1.001);y=min(max(y,0.),n-1.001);j=int(x);i=int(y);u=x-j;v=y-i
    return (h[i,j]*(1-u)+h[i,j+1]*u)*(1-v)+(h[i+1,j]*(1-u)+h[i+1,j+1]*u)*v
@njit(parallel=True,fastmath=True)
def flute(h,gx,gz,amp,x0,z0,px,minl):
    """shift walls in and out horizontally by ridged noise: pillars, dihedrals and chimneys"""
    n,m=h.shape;o=np.empty_like(h)
    L=(210.,104.,51.,26.,13.,6.5);A=(17.,11.,6.5,3.6,1.8,.8)
    for i in prange(n):
        for j in range(m):
            a=amp[i,j]
            if a<.01: o[i,j]=h[i,j];continue
            X=x0+j*px;Z=z0+i*px;g=np.hypot(gx[i,j],gz[i,j])+1e-6;ux=gx[i,j]/g;uz=gz[i,j]/g;r=0.
            for k in range(6):
                if L[k]<minl: break
                q=abs(2*vn(X/L[k]+k*7.3,Z/L[k]-k*3.1,k)-1.); r+=A[k]*(1.-2.4*q) # sharp outward ribs
            o[i,j]=samp(h,j+ux*r*a/px,i+uz*r*a/px)
    return o
@njit(parallel=True,fastmath=True)
def gullies(h,gx,gz,amp,x0,z0,px,minl):
    n,m=h.shape;o=np.empty_like(h)
    for i in prange(n):
        for j in range(m):
            a=amp[i,j]
            if a<.01: o[i,j]=h[i,j];continue
            X=x0+j*px;Z=z0+i*px;sx=gx[i,j];sz=gz[i,j];add=0.;lam=380.;w=1.
            for k in range(7):
                if lam<minl: break
                g=np.hypot(sx,sz)+1e-5;px_=-sz/g;pz_=sx/g;cx=X/lam;cz=Z/lam;ci=int(np.floor(cx));cj=int(np.floor(cz));C=0.;Sn=0.;W=1e-6
                for q in range(-1,3):
                    for p in range(-1,3):
                        r1,r2=h2(ci+p,cj+q,k+40);dx=cx-(ci+p+r1*.5);dz=cz-(cj+q+r2*.5);ww=np.exp(-(dx*dx+dz*dz)*2.);ph=(dx*px_+dz*pz_)*6.2832*1.15
                        C+=np.cos(ph)*ww;Sn+=np.sin(ph)*ww;W+=ww
                C/=W;Sn/=W;mg=np.sqrt(C*C+Sn*Sn)+.15;C/=mg;Sn/=mg
                s=min(g,1.4);add+=C*lam*.052*s*w;sx-=Sn*px_*.42*s;sz-=Sn*pz_*.42*s;lam*=.5;w*=.93
            o[i,j]=h[i,j]+add*a
    return o
@njit(parallel=True,fastmath=True)
def rough(h,amp,x0,z0,px,minl):
    n,m=h.shape;o=np.empty_like(h)
    for i in prange(n):
        for j in range(m):
            s=0.;L=90.;A=2.6
            for k in range(6):
                if L<minl: break
                s+=A*(1-2*abs(2*vn((x0+j*px)/L,(z0+i*px)/L,k+80)-1.));L*=.5;A*=.55
            o[i,j]=h[i,j]+s*amp[i,j]
    return o
