precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
in vec3 vW; in vec3 vN; flat in vec2 vI; in float vH; layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_surface>
#include <pat_lighting>
void main(){ vec3 V=uCamPos-vW,N=normalize(vN),px=dFdx(vW),py=dFdy(vW); float dist=length(V); V/=dist; float fp=sqrt(length(px)*length(py)), k=fract(vI.x*3.17); bool gr=k<.45; { vec3 F=normalize(cross(px,py)); F*=dot(F,V)<0.?-1.:1.; N=normalize(mix(N,F,.6*(1.-smoothstep(.02,.12,fp)))); } /* broken faces, not pillows */
  SfLayer r=sfRock(vW+vI.x*40.,N,px,py,fp,gr,0.); vec3 c=gr?vec3(.40,.38,.35):mix(vec3(.25,.236,.215),mix(vec3(.33,.305,.27),vec3(.33,.245,.18),step(.93,k)),fract(k*9.7)); c*=mix(vec3(1),r.c,.5)*mix(.92,1.12,r.h); { float g=1.-smoothstep(.002,.010,fp),e=vnoise(vW*170.+vI.x*31.),q=vnoise(vW*61.+vI.x*17.); c*=1.+g*((e-.5)*.75+(q-.5)*.35); } /* mineral grains */
  c*=mix(1.12,.86,vnoise(vW*1.7+vI.x*5.));
  c*=1.-.3*smoothstep(.45,.75,vnoise(vW*7.+vI.x*9.))*step(.45,k); vec3 G=r.g; Surface s; s.normal=normalize(N-(G-dot(G,N)*N)*mix(.5,.12,smoothstep(.01,.09,fp))); s.albedo=clamp(c,.01,.9); s.roughness=r.r; s.snow=0.; s.ice=0.; s.forest=0.; s.sun=1.;
  s.ao=r.o*mix(.5,1.,smoothstep(-.1,.45,vH))*terrainNormalAO(vW.xz).w; oColor=vec4(shade(s,vW,V,vec3(0,1,0)),1.); oDist=dist; }
