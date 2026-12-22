precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_veg>
uniform mat4 viewMatrix, projectionMatrix;
in vec3 position; in vec3 normal; in vec2 uv; in vec4 aData; in vec3 aPos; in vec2 aPack;
out vec2 vUv; out vec3 vN; out vec3 vRel; out vec3 vLp; out vec4 vD; out vec3 vKey; out vec3 vSkyU; out vec3 vSkyD; flat out vec4 vFade; flat out vec4 vI;
void main(){
  uint a=uint(aPack.x+.5), b=uint(aPack.y+.5); float yaw=float(a&255u)*(2.*PI/256.), tint=float((a>>8)&255u)/255., dens=float((a>>16)&255u)/255.;
  float s=float(b&255u)*(2.5/255.); int v=int((b>>8)&7u); float rank=float((b>>11)&255u)/256.; float wid=.82+float((b>>19)&15u)*(.42/15.);
  vec3 root=aPos-uCamPos; float dist=length(root+vec3(0,uVegEllC[v].w*s*.5,0));
  float cs=cos(yaw), sn=sin(yaw); mat3 R=mat3(cs,0,-sn, 0,1,0, sn,0,cs); /* local -> world */
  vec3 scl=vec3(s*wid,s,s*wid);
#ifdef SHRUB
  v=6; float kind=float((b>>8)&7u); scl=kind<.5?vec3(s*wid,s*1.05,s*wid):vec3(s*1.5*wid,s*.95,s*1.5*wid);
  scl.y*=1.-smoothstep(uVegThin.z,uVegThin.w,dist);
#endif
  vec3 lp=position*scl;
  float wind=length(uWind); vec2 wd=uWind/max(wind,.01); float ph=dot(aPos.xz,wd)*.035-uTime*.55, w1=min(wind,25.)/10.;
  float gust=.55+.45*sin(ph*2.1)+.25*sin(ph*5.3+rank*6.); float yh=position.y/uVegEllC[v].w;
  vec3 wl=R*lp; 
#ifdef SHRUB
  wl.xz+=wd*w1*aData.x*s*(.07*gust+.03*sin(uTime*3.7+rank*40.+aData.y*6.));
#else
  wl.xz+=wd*w1*yh*yh*uVegEllC[v].w*s*(.010*gust+.0035*sin(uTime*1.6+rank*50.));
  wl.y+=w1*aData.x*aData.x*s*.045*sin(uTime*2.1+aData.y*6.283+rank*30.)*gust;
  wl.xz+=w1*aData.x*s*.012*vec2(sin(uTime*5.3+aData.y*40.+uv.x*17.),cos(uTime*4.7+aData.y*31.+uv.y*23.));
#endif
  vRel=root+wl; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*vRel,1.);
  vec3 L=uKeyDir*R; vN=R*normal; vLp=position; vUv=uv;
  float bark=aData.w;
#ifdef SHRUB
  vUv=kind<.5?vec2(.25,.5)+uv*vec2(.25,.5):vec2(.5,.5)+uv*vec2(.25,.5); vD=vec4(aData.z*mix(1.,.35,dens),kind<.5?-1.:0.,mix(1.,.10,dens*dens)*(.35+.65*uv.y),tint);
#else
  vD=vec4(aData.z*vegCanopyAO(position.y,v,dens),bark,vegTransmit(position,L,v,s,dens),tint);
#endif
  vec3 wp=vRel+uCamPos; vKey=keyLight(wp)*terrainShadow(wp+vec3(0,1,0))*cloudShadow(wp); vSkyU=skyIrradiance(vec3(0,1,0)); vSkyD=skyIrradiance(normalize(vec3(-vRel.x,-1.*length(vRel.xz)-.01,-vRel.z)));
  float f=pow(uVegThin.x/max(dist,1.),uVegThin.y); vFade=vec4(1,0,1,0);
#ifdef SHRUB
  vFade.z=saturate((f-rank)/(.2*f));
#elif defined(LOD0)
  vFade.y=smoothstep(uVegLod.x,uVegLod.y,dist);
#else
  vFade.xy=vec2(NOLOD0>0?1.:smoothstep(uVegLod.x,uVegLod.y,dist),smoothstep(uVegLod.z,uVegLod.w,dist));
#endif
  vI=vec4(rank,dist,s,float(v));
}
