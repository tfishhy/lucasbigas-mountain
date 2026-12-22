precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_veg>
uniform mat4 viewMatrix, projectionMatrix; uniform float uVegGrow;
in vec3 position; in vec3 aPos; in vec2 aPack;
out vec4 vUvAB; out vec2 vUvC; out vec3 vP; out vec3 vRel; flat out vec3 vCell; flat out vec3 vW; flat out vec4 vI; flat out vec4 vFade; flat out vec4 vRot; flat out vec3 vL; flat out vec3 vVl;
out vec3 vKey; flat out vec3 vSkyU; flat out vec3 vSkyD;
const float N=9.;
vec3 fdir(vec2 c){ vec2 e=c/(N-1.)*2.-1.; vec2 p=vec2(e.x+e.y,e.x-e.y)*.5; return normalize(vec3(p.x,1.-abs(p.x)-abs(p.y),p.y)); }
vec2 fuv(vec2 c,vec3 P,float S){ vec3 d=fdir(c); vec3 r=d.y>.9999?vec3(1,0,0):normalize(vec3(d.z,0.,-d.x)); return vec2(dot(P,r),dot(P,cross(d,r)))/S*.5+.5; }
float fid(vec2 c,int v){ return float(v)*N*N+c.y*N+c.x; }
void main(){
  uint a=uint(aPack.x+.5), b=uint(aPack.y+.5); float yaw=float(a&255u)*(2.*PI/256.), tint=float((a>>8)&255u)/255., dens=float((a>>16)&255u)/255.;
  float s=float(b&255u)*(2.5/255.); int v=int((b>>8)&7u); float rank=float((b>>11)&255u)/256.; float wid=.82+float((b>>19)&15u)*(.42/15.);
  vec4 V=uVegVar[v]; vec3 root=aPos-uCamPos; float dist=length(root+vec3(0,uVegEllC[v].w*s*.5,0));
  float f=pow(uVegThin.x/max(dist,1.),uVegThin.y), g=min(uVegGrow,pow(min(f,1.),-.32)); s*=mix(g,1.,.45); wid*=pow(g,.55);
  s*=smoothstep(0.,1.,saturate((f-rank)/(.2*f)))*(1.-smoothstep(uVegThin.z,uVegThin.w,dist)); /* thinned-out trees shrink away: no ghosts on skylines */
  float cs=cos(yaw), sn=sin(yaw); mat3 R=mat3(cs,0,-sn, 0,1,0, sn,0,cs);
  vec3 cw=root+vec3(0,V.y*s,0), vw=-normalize(cw), vl=vw*R; vl.y=max(vl.y,.0); vl=normalize(vl);
  vec3 r=vl.y>.999?vec3(1,0,0):normalize(vec3(vl.z,0.,-vl.x)), u=cross(vl,r);
  float hh=min(V.x,V.w*sqrt(1.-vl.y*vl.y)+V.z*vl.y); vec3 P=(r*position.x*V.z+u*position.y*hh)*1.02;
  vP=P; vec3 wl=R*(P*vec3(wid,1,wid)*s); 
  float wind=length(uWind); vec2 wd=uWind/max(wind,.01); float ph=dot(aPos.xz,wd)*.035-uTime*.55, w1=min(wind,25.)/10., yh=saturate((P.y+V.y)/uVegEllC[v].w);
  wl.xz+=wd*w1*yh*yh*uVegEllC[v].w*s*(.010*(.55+.45*sin(ph*2.1)+.25*sin(ph*5.3+rank*6.))+.0035*sin(uTime*1.6+rank*50.));
  vRel=cw+wl; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*vRel,1.);
  vec2 p=vl.xz/(abs(vl.x)+vl.y+abs(vl.z)); vec2 e=(vec2(p.x+p.y,p.x-p.y)*.5+.5)*(N-1.); vec2 c0=min(floor(e),N-2.), q=e-c0;
  vec2 c1=c0+(q.x>q.y?vec2(1,0):vec2(0,1)), c2=c0+1.; vW=q.x>q.y?vec3(1.-q.x,q.x-q.y,q.y):vec3(1.-q.y,q.y-q.x,q.x);
  vCell=vec3(fid(c0,v),fid(c1,v),fid(c2,v)); vUvAB=vec4(fuv(c0,P,V.x),fuv(c1,P,V.x)); vUvC=fuv(c2,P,V.x);
  vI=vec4(tint,dens,s,float(v)); vRot=vec4(cs,sn,rank,dist); vL=uKeyDir*R; vVl=vl;
  vFade=vec4(smoothstep(uVegLod.z,uVegLod.w,dist),0,1,0);
  vec3 wp=vRel+uCamPos; vKey=keyLight(wp)*terrainShadow(wp+vec3(0,1,0))*cloudShadow(wp); vSkyU=skyIrradiance(vec3(0,1,0)); vSkyD=skyIrradiance(normalize(vec3(-cw.x,-1.*length(cw.xz)-.01,-cw.z)));
}
