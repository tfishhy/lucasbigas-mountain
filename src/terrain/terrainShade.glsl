precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D;
in vec2 vUv; layout(location=0) out vec4 oColor;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
/* derivatives come from the distance buffer, not from 2x2 quads, so silhouettes stay clean */
vec3 gDx,gDy;
#define SF_DERIV
#include <pat_surface>
#include <pat_lighting>
uniform sampler2D tColor,tDist; uniform mat4 uInvVP; uniform vec2 uSize,uJit;
uniform sampler2DArray tSat; uniform sampler2DArray tCover; uniform sampler2D tProv; uniform float uProvView;
vec3 ray(vec2 px){ vec4 w=uInvVP*vec4((px-uJit)/uSize*2.-1.,.5,1.); return normalize(w.xyz/w.w-uCamPos); }
vec3 side(ivec2 p,ivec2 d,vec3 c,float D){ float a=texelFetch(tDist,p+d,0).r,b=texelFetch(tDist,p-d,0).r; vec2 q=vec2(p)+.5; bool f=b<=0.||(a>0.&&abs(a-D)<abs(b-D)); float e=f?a:b; if(e<=0.) e=D; vec3 w=ray(q+(f?1.:-1.)*vec2(d))*e+uCamPos; return f?w-c:c-w; }
vec4 grad3(sampler2DArray t,vec2 uv,float l){ vec2 k=vec2(1./uLevels[int(l)].z); return textureGrad(t,vec3(uv,l),gDx.xz*k,gDy.xz*k); }
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy); vec4 c0=texelFetch(tColor,ip,0); float dist=texelFetch(tDist,ip,0).r; if(c0.a>.5||dist<=0.){ oColor=c0; return; }
  vec3 rd=ray(gl_FragCoord.xy), wp=uCamPos+rd*dist; gDx=side(ip,ivec2(1,0),wp,dist); gDy=side(ip,ivec2(0,1),wp,dist);
  float lim=dist*.06+.05; gDx*=min(1.,lim/max(length(gDx),1e-5)); gDy*=min(1.,lim/max(length(gDy),1e-5));
  vec2 u0=levelUv(wp.xz,0),u1=levelUv(wp.xz,1),u2=levelUv(wp.xz,2); float w1=levelWeight(wp.xz,1),w2=levelWeight(wp.xz,2);
  vec4 na=vec4(0),cov=vec4(0); vec3 sat=vec3(0);
  if(w1<1.){ na=grad3(tNormalAO,u0,0.); cov=grad3(tCover,u0,0.); sat=grad3(tSat,u0,0.).rgb; }
  if(w1>0.){ if(w2<1.) na=mix(na,grad3(tNormalAO,u1,1.),w1); cov=mix(cov,grad3(tCover,u1,1.),w1); sat=mix(sat,grad3(tSat,u1,1.).rgb,w1); }
  if(w2>0.) na=mix(na,grad3(tNormalAO,u2,2.),w2);
  vec2 n=na.xy*2.-1.; vec3 N=normalize(vec3(n.x,sqrt(max(1.-dot(n,n),.003)),n.y));
  Surface s=evalSurface(wp,N,na.z,dist,cov,sat); vec3 c=shade(s,wp,-rd,N);
  if(uProvView>.5){ float p=(u2.x>0.&&u2.y>0.&&u2.x<1.&&u2.y<1.)?textureLod(tProv,u2,0.).r:0.; float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),l*mix(vec3(.55,1.1,1.5),p>.75?vec3(2.4,.75,.25):vec3(1.7,1.35,.35),smoothstep(.2,.45,p)),.85); }
  oColor=vec4(min(c,vec3(6e4)),1.); }
