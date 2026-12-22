precision highp float; precision highp int; precision highp sampler2D;
#include <pat_common>
#include <pat_veg>
uniform sampler2D tVegImpA, tVegImpB; uniform float uVegFrame;
in vec4 vUvAB; in vec2 vUvC; in vec3 vP; in vec3 vRel; flat in vec3 vCell; flat in vec3 vW; flat in vec4 vI; flat in vec4 vFade; flat in vec4 vRot; flat in vec3 vL; flat in vec3 vVl;
in vec3 vKey; flat in vec3 vSkyU; flat in vec3 vSkyD;
layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
const float VN=9.;
vec3 fdir(float id){ float k=mod(id,VN*VN); vec2 e=vec2(mod(k,VN),floor(k/VN))/(VN-1.)*2.-1.; vec2 p=vec2(e.x+e.y,e.x-e.y)*.5; return normalize(vec3(p.x,1.-abs(p.x)-abs(p.y),p.y)); }
void main(){
  float dz=ign(gl_FragCoord.xy); vec2 dx=dFdx(vUvAB.xy),dy=dFdy(vUvAB.xy);
  if(dz>=vFade.x) discard;
  /* one of the three nearest baked views per pixel, weighted, resolved by TAA */
  float h=ign(gl_FragCoord.xy+floor(vRot.z*91.)); vec2 uv=vUvAB.xy; float id=vCell.x; if(h>vW.x){ uv=vUvAB.zw; id=vCell.y; } if(h>vW.x+vW.y){ uv=vUvC; id=vCell.z; }
  if(any(lessThan(uv,vec2(.004)))||any(greaterThan(uv,vec2(.996)))) discard;
  float lod=clamp(.5*log2(max(dot(dx,dx),dot(dy,dy)))+log2(uVegFrame)-.35,0.,5.);
  vec2 cell=vec2(mod(id,32.),floor(id/32.)); vec2 pad=vec2(.5*exp2(lod)/uVegFrame); vec2 at=(cell+clamp(uv,pad,1.-pad))/vec2(32.,16.);
  int v=int(vI.w+.5);
  /* parallax: walk the view ray onto the depth stored in the chosen view, so that the views agree */
  vec3 d=fdir(id), r=d.y>.9999?vec3(1,0,0):normalize(vec3(d.z,0.,-d.x)); float S=uVegVar[v].x, pd=dot(vP,d)/S, vd=max(dot(vVl,d),.5); vec2 sh=vec2(dot(vVl,r),dot(vVl,cross(d,r)))*.5/vd, uv0=uv; float pl=max(lod,1.);
  for(int i=0;i<2;i++){ vec4 q=textureLod(tVegImpB,at,pl); float ca=textureLod(tVegImpA,at,pl).a; if(ca<.06) break; uv=uv0+sh*((q.w/ca*2.-1.)-pd); at=(cell+clamp(uv,pad,1.-pad))/vec2(32.,16.); }
  vec4 a=textureLod(tVegImpA,at,lod); vec3 lp0=vP+vec3(0,uVegVar[v].y,0); float n2=vnoise(lp0*3.5+vRot.z*37.); if(a.a*(1.+lod*.16)<.42+(n2-.5)*.34) discard; vec4 b=textureLod(tVegImpB,at,lod)/a.a; a.rgb/=a.a;
  vec3 Nl=normalize(b.xyz*2.-1.); vec3 lp=lp0+vVl*(b.w*2.-1.)*uVegVar[v].x;
  vec3 N=vec3(vRot.x*Nl.x+vRot.y*Nl.z,Nl.y,-vRot.y*Nl.x+vRot.x*Nl.z);
  float T=vegTransmit(lp,vL,v,vI.z,vI.y); float n=vnoise(lp*vec3(2.3,3.1,2.3)+vRot.z*61.); float nk=2.2*exp2(-lod*.6); T=saturate(T+(smoothstep(.3,.7,n)-.5)*nk*T*(1.-T));
  float ao=a.g*mix(1.,(.45+.8*n)*(.6+.8*n2),.9*exp2(-lod*.3))*vegCanopyAO(lp.y,v,vI.y)*(.82+.36*a.r); vec3 alb=mix(vegLeaf(a.r,vI.x),vegBark(a.r,vI.x),smoothstep(.2,.9,a.b));
  oColor=vec4(vegShade(alb,1.-saturate(a.b*1.4),N,-normalize(vRel),ao,T,vKey,vSkyU,vSkyD),1.); oDist=length(vRel);
}
