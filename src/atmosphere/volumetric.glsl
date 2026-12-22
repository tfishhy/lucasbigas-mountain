/* Programs of the volumetric pass, selected with one PASS_* define. */
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
in vec2 vUv;
#include <pat_common>
/* spatial IGN, golden-ratio sequence in time: every pixel converges quickly on its own */
float jit(vec2 px,float k){ return fract(52.9829189*fract(dot(px+k*37.,vec2(.06711056,.00583715)))+mod(uFrame,1024.)*.61803399); }
#ifdef PASS_MARCH
#define CL_LIGHT 6
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_air>
#include <pat_clouds>
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oDep; // depth km (0 sky), representative depth km
uniform sampler2D tDist; uniform mat4 uInvVP; uniform vec2 uFullSize; uniform vec4 uMist; // extinction, valley altitude, valley scale height, top
uniform int uCloudSteps,uFogSteps;
float mistDensity(vec3 p,bool full){
  if(p.y>uMist.w) return 0.; float g=terrainHeight(p.xz), a=max(p.y-g,0.);
  float pool=exp(-max(p.y-uMist.y,0.)/uMist.z), d=pool*(.25+.75*exp(-a/110.)); if(d<.004) return 0.;
  vec3 q=vec3(p.x-uClOff.x*.45,p.y*1.6-uTime*.5,p.z-uClOff.y*.45); float n=textureLod(tClShape,q/3100.,0.).r; if(full) n=n*.72+textureLod(tClDetail,q/620.,0.).r*.28;
  float big=textureLod(tClWeather,(p.xz-uClOff.xy*.3)/17000.,0.).r;
  return d*smoothstep(.70-.50*d-.25*big,1.0-.42*d-.25*big,n+.10)*2.6+d*.025; }
void main(){
  /* checkerboard near/far pick inside the 2x2 footprint keeps both sides of every ridge line in the buffer */
  ivec2 f=ivec2(clamp(floor(vUv*uFullSize-.5),vec2(0),uFullSize-2.)); float a=texelFetch(tDist,f,0).r,b=texelFetch(tDist,f+ivec2(1,0),0).r,c=texelFetch(tDist,f+ivec2(0,1),0).r,e=texelFetch(tDist,f+1,0).r;
  const float INF=1e7; vec4 v=vec4(a,b,c,e); v=mix(v,vec4(INF),lessThanEqual(v,vec4(0))); ivec2 ip=ivec2(gl_FragCoord.xy);
  float D=((ip.x+ip.y)&1)==0?min(min(v.x,v.y),min(v.z,v.w)):max(max(v.x,v.y),max(v.z,v.w)); bool sky=D>=INF*.5;
  vec4 w=uInvVP*vec4(vUv*2.-1.,.5,1.); vec3 rd=normalize(w.xyz/w.w-uCamPos), ro=uCamPos; float j=jit(gl_FragCoord.xy,0.), j2=jit(gl_FragCoord.yx,1.);
  float cd; vec4 cl=clMarch(ro,rd,sky?1e6:D,j,uCloudSteps,true,cd);
  if(sky){ vec4 ci=clCirrus(ro,rd); cl.rgb+=cl.a*ci.rgb; float ca=1.-cl.a; cl.a*=ci.a; }
  /* shadow shafts: what terrain and clouds remove from the clear-air scattering */
  float cosT=dot(rd,uKeyDir), pR=phaseR(cosT), pM=phaseM(cosT), end=min(D,42000.); vec3 S=vec3(0),T=vec3(1); float pt=0.; int n=max(uFogSteps/2,8);
  float cut=cl.a<.999?cd:1e9;
  for(int i=0;i<n;i++){ float x=(float(i)+1.)/float(n); x=x*mix(x,1.,.3)*end; float dt=x-pt, t=pt+dt*j2; pt=x; vec3 p=vec3(ro.x+rd.x*t,curvedY(ro,rd,t),ro.z+rd.z*t);
    vec3 r; float m; airCoeff(p.y,r,m); vec3 ex=r+uAtMie.y*m; float wv=1.;
    vec2 q=abs(p.xz-uLevels[0].xy)/uLevels[0].z; float vis=max(q.x,q.y)<.49?terrainShadow(p):1.; if(vis>0.) vis*=cloudShadow(p);
    S-=(1.-vis)*T*(r*pR+uAtMie.x*m*pM)*keyLight(p)*dt*(t>cut?cl.a:1.); T*=exp(-ex*dt); }
  cl.rgb+=S;
  /* valley mist: its own samples inside the slab where it can exist */
  float rep=cl.a<.97?cd:(sky?60000.:D);
  if(uMist.x>0.){
    float t0=0.,t1=min(D,36000.); if(ro.y>uMist.w){ if(rd.y>=0.) t1=-1.; else t0=(ro.y-uMist.w)/-rd.y; } else if(rd.y>0.) t1=min(t1,(uMist.w-ro.y)/rd.y);
    if(t1>t0){ float Tm=1.; vec3 M=vec3(0); int N=uFogSteps; float k=log((t1+500.)/(t0+500.))/float(N), md=0.,mw=0.;
      float ph=hg(cosT,.62)*.55+hg(cosT,.12)*.35+.012; vec3 amb=skyIrradiance(vec3(0,1,0))/PI;
      for(int i=0;i<N;i++){ if(Tm<.01) break; float a0=(t0+500.)*exp(k*float(i))-500.,dt=(a0+500.)*(exp(k)-1.),t=a0+dt*j; vec3 p=ro+rd*t; float d=mistDensity(p,t<9000.); if(d<=.0005) continue; d*=uMist.x;
        float vis=terrainShadow(p)*cloudShadow(p); float at=exp(-d*dt), wv=Tm*(1.-at)*(t>cut?cl.a:1.); M+=wv*(keyLight(p)*vis*ph+amb*.95); md+=wv*t; mw+=wv; Tm*=at; }
      if(mw>1e-4){ float dm=md/mw; vec3 Ta,La=airLight(ro,rd,dm,Ta); cl.rgb=cl.rgb*(cut<dm?1.:Tm)+M*Ta+La*mw; if(cut<dm) cl.a*=Tm; else cl.a*=Tm; if(mw>.5) rep=dm; } } }
  oCol=vec4(cl.rgb,cl.a); oDep=vec4(sky?0.:D*.001,rep*.001,0,1);
  if(any(isnan(oCol))||any(isinf(oCol))) oCol=vec4(0,0,0,1);
}
#endif
#ifdef PASS_ENV
#define CL_LIGHT 4
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
#include <pat_air>
#include <pat_clouds>
out vec4 oCol;
void main(){ vec2 e=vUv*2.-1.,p=vec2(e.x+e.y,e.x-e.y)*.5; vec3 d=normalize(vec3(p.x,max(1.-abs(p.x)-abs(p.y),.004),p.y)); float cd; vec4 c=clMarch(uCamPos,d,1e6,jit(gl_FragCoord.xy,0.),40,false,cd); vec4 k=clCirrus(uCamPos,d); oCol=vec4(c.rgb+c.a*k.rgb,c.a*k.a); }
#endif
#ifdef PASS_TEMPORAL
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oDep;
uniform sampler2D tCur,tCurD,tHist,tHistD; uniform mat4 uInvVP,uPrevVP; uniform vec2 uSize; uniform float uReset;
/* similarity of two opaque depths in km, 0 = sky */
float same(float a,float b){ if(a<=0.||b<=0.) return (a<=0.)==(b<=0.)?1.:0.; return smoothstep(.2,.05,abs(a-b)/min(a,b)); }
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy),mx=ivec2(uSize)-1; vec4 c=texelFetch(tCur,ip,0),d=texelFetch(tCurD,ip,0); oDep=d;
  /* clip box from neighbours on the same side of a depth edge */
  vec4 m=c,q=c*c,lo=c,hi=c; float w=1.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ if(x==0&&y==0) continue; ivec2 u=clamp(ip+ivec2(x,y)*(1+((x*y)==0?1:0)),ivec2(0),mx); float s=same(texelFetch(tCurD,u,0).r,d.r); if(s<.3) continue; vec4 v=texelFetch(tCur,u,0); m+=v; q+=v*v; w+=1.; lo=min(lo,v); hi=max(hi,v); }
  m/=w; vec4 sd=sqrt(max(q/w-m*m,0.));
  vec4 W=uInvVP*vec4(vUv*2.-1.,.5,1.); vec3 rd=normalize(W.xyz/W.w-uCamPos); vec4 pc=uPrevVP*vec4(uCamPos+rd*d.g*1000.,1.); vec2 uv=pc.xy/pc.w*.5+.5;
  float al=1.; vec4 h=c;
  if(uReset<.5&&pc.w>0.&&all(greaterThan(uv,vec2(0)))&&all(lessThan(uv,vec2(1)))){
    vec2 t=uv*uSize-.5; ivec2 b=ivec2(floor(t)); vec2 f=t-vec2(b); vec4 s=vec4(0); float sw=0.;
    for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1),u=clamp(b+o,ivec2(0),mx); vec2 g=mix(1.-f,f,vec2(o)); float ww=(g.x*g.y+1e-4)*same(texelFetch(tHistD,u,0).r,d.r); s+=ww*texelFetch(tHist,u,0); sw+=ww; }
    if(sw>.02){ h=s/sw; vec2 mv=(uv-vUv)*uSize; float mo=saturate(length(mv)*.5); vec4 e=sd*mix(2.6,1.15,mo)+abs(m)*mix(.02,.004,mo); h=clamp(h,m-e,m+e); al=mix(.055,.13,mo); } }
  oCol=mix(h,c,al); if(any(isnan(oCol))) oCol=vec4(0,0,0,1);
}
#endif
#ifdef PASS_COMPOSITE
#include <pat_atmosphere>
#include <pat_air>
out vec4 oCol;
uniform sampler2D tColor,tDist,tVol,tVolD; uniform mat4 uInvVP; uniform vec2 uSize; uniform mat3 uStar; uniform vec3 uSunDisc; uniform float uPixel,uStars; uniform vec3 uGround; uniform mat4 uVP;
/* short march through the depth buffer towards the light: grounds trees and blocks, darkens cracks */
float contact(vec3 p,float D){ if(D>1400.||uKeyDir.y<.01) return 1.; float len=min(1.2+D*.05,22.),j=ign(gl_FragCoord.xy),o=0.; vec2 sz=vec2(textureSize(tDist,0));
  for(int i=0;i<12;i++){ float x=(float(i)+j)/12.; vec3 q=p+uKeyDir*len*x*sqrt(x)+vec3(0,D*.0006,0); vec4 c=uVP*vec4(q,1.); vec2 u=c.xy/c.w*.5+.5; if(c.w<=0.||u.x<0.||u.y<0.||u.x>1.||u.y>1.) break; float d=texelFetch(tDist,ivec2(u*sz),0).r; if(d<=0.) continue; float e=length(q-uCamPos)-d; if(e>.015+D*.0016&&e<len*.35+.4){ o=1.-x*.5; break; } }
  return 1.-o*(1.-smoothstep(900.,1400.,D))*.66*uAtShadow2.y; }
vec3 stars(vec3 rd){
  vec3 d=uStar*rd; vec3 a=abs(d); vec2 p; float f; if(a.x>a.y&&a.x>a.z){p=d.yz/a.x;f=d.x>0.?0.:1.;} else if(a.y>a.z){p=d.xz/a.y;f=d.y>0.?2.:3.;} else {p=d.xy/a.z;f=d.z>0.?4.:5.;}
  vec3 s=vec3(0); float band=exp(-pow(dot(d,normalize(vec3(.45,.35,.82)))*3.6,2.));
  for(int k=0;k<2;k++){ float n=k==0?60.:170.; vec2 g=p*n,i=floor(g); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 c=i+vec2(x,y); vec3 h=hash33(vec3(c,f*31.+float(k)*7.)); if(h.z<(k==0?.72:.62-band*.3)) continue; vec2 q=c+.15+.7*h.xy; float r=length((g-q)/n); float w=max(uPixel*.62,.00045);
      float mag=pow(fract(h.z*91.7),k==0?9.:5.)*(k==0?1.:.12)+(k==0?.05:.016); vec3 tint=mix(vec3(1.,.8,.62),vec3(.72,.84,1.),fract(h.z*37.3)); s+=tint*mag*exp(-r*r/(w*w))*(.86+.14*sin(uTime*(3.+h.x*4.)+h.y*40.)); } }
  float mw=band*(.35+.9*fbm(d*5.+3.,5))*smoothstep(.2,.75,fbm(d*9.,5)+.18); return s*.012+vec3(.75,.82,1.)*mw*.00035; }
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy); float D=texelFetch(tDist,ip,0).r; vec4 W=uInvVP*vec4(vUv*2.-1.,.5,1.); vec3 rd=normalize(W.xyz/W.w-uCamPos),c;
  if(D>0.){ vec3 T,L=airLight(uCamPos,rd,D,T); c=texelFetch(tColor,ip,0).rgb*contact(uCamPos+rd*D,D)*T+L; }
  else {
    c=atClearSky(rd); float vis=smoothstep(-.012,.02,rd.y+sqrt(max(uCamPos.y,0.)*2./EARTH_R));
    /* land beyond the terrain data: a hazy steppe down to the true horizon */
    vec2 g=airGround(uCamPos.y-500.,rd.y); if(g.x>0.){ vec3 T,L=airLight(uCamPos,rd,min(g.x,160000.),T); vec2 q=uCamPos.xz+rd.xz*g.x; c=mix(c,uGround*(.75+.5*vnoise(q/3500.))*T+L,smoothstep(0.,.004,-rd.y-sqrt(max(uCamPos.y-500.,1.)*2./EARTH_R)+.002)); vis=0.; }
    float s=length(rd-uSunDir), m=length(rd-uKeyDir); float e=uPixel*.7;
    if(s<.02){ float x=s/.00465; float ld=.4+.6*sqrt(max(1.-x*x,0.)); c+=uSunDisc*vis*ld*smoothstep(.00465+e,.00465-e,s)*9000.; }
    if(uAtMoon>.5){ if(m<.0048+e){ vec3 r=normalize(cross(vec3(0,1,0),uKeyDir)),u=cross(uKeyDir,r); vec2 q=vec2(dot(rd,r),dot(rd,u))/.0047; float z=sqrt(max(1.-dot(q,q),0.)); float mar=smoothstep(.38,.62,fbm(q*1.7+4.,5)); float al=mix(1.,.55,mar)*(.9+.2*fbm(q*9.,3)); c=mix(c,keyLight(uCamPos)*42.*al*(.75+.25*z),smoothstep(.0047+e,.0047-e,m)*vis); }
      c+=keyLight(uCamPos)*(.35*exp(-m*55.)+.05*exp(-m*9.))*vis; }
    if(uStars>0.&&rd.y>-.03) c+=stars(rd)*uStars*exp(-.09/max(rd.y+.05,.03))*smoothstep(.0047,.0055,m); }
  /* depth-aware upsample */
  vec2 t=vUv*uSize-.5; ivec2 b=ivec2(floor(t)),mx=ivec2(uSize)-1; vec2 f=t-vec2(b); float dk=D*.001; vec4 s=vec4(0),bs=vec4(0); float sw=0.,bd=1e9;
  for(int y=-1;y<3;y++)for(int x=-1;x<3;x++){ ivec2 u=clamp(b+ivec2(x,y),ivec2(0),mx); float z=texelFetch(tVolD,u,0).r; vec4 v=texelFetch(tVol,u,0); vec2 g=max(1.-abs(vec2(x,y)-f)*.62,0.); g*=g; float w=g.x*g.y+1e-5, e;
    if(dk<=0.) e=z<=0.?0.:10.; else e=z<=0.?10.:abs(z-dk)/dk; float ew=e<.03?1.:exp(-(e-.03)*28.); s+=v*w*ew; sw+=w*ew; float r=e+length(vec2(x,y)-f)*.02; if(r<bd){ bd=r; bs=v; } }
  vec4 v=sw>.002?s/sw:bs; oCol=vec4(max(c*v.a+v.rgb,0.),1.); }
#endif
