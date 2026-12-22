precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
in vec3 vW; flat in vec4 vC; flat in float vMask; layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
#include <pat_common>
#include <pat_terrain>
#include <pat_shadow>
#include <pat_atmosphere>
uniform sampler2DArray tSat, tCover; uniform sampler2D tWater; uniform int uWtSteps;
/* gradient of value noise */
vec2 wtGrad(vec2 p){ vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.),d=30.*f*f*(f*(f-2.)+1.); float a=hash12(i),b=hash12(i+vec2(1,0)),c=hash12(i+vec2(0,1)),e=hash12(i+1.);
  return d*(vec2(b-a,c-a)+(a-b-c+e)*u.yx); }
/* surface slope from wind ripples; whatever is finer than a pixel is returned as slope variance instead */
vec2 wtSlope(vec2 p,float fp,float wind,out float var){
  vec2 w=length(uWind)>.1?normalize(uWind):vec2(1,0),s=vec2(0); var=0.; float L=11.,A=.022;
  for(int i=0;i<7;i++){ float t=.9*float(i)-1.6; vec2 dir=mat2(cos(t*.45),sin(t*.45),-sin(t*.45),cos(t*.45))*w; vec2 X=vec2(dot(p,dir),dot(p,vec2(-dir.y,dir.x))*.55)/L; X.x-=uTime*sqrt(9.81*L*.159+.0004/L)/L*.8;
    float k=1.-smoothstep(.15,.55,fp/L),a=A*wind; vec2 g=wtGrad(X+float(i)*17.3)*a; s+=(dir*g.x+vec2(-dir.y,dir.x)*g.y*.55)*k; var+=a*a*.55*(1.-k*k); L*=.52; A*=1.04; }
  return s; }
/* reflected terrain: march the height field, shade the hit from the satellite colour */
vec4 wtReflect(vec3 o,vec3 d){
  float t=1.5,pt=0.; int n=uWtSteps; float grow=pow(14000./6.,1./float(n)),st=6.; bool hit=false;
  for(int i=0;i<n;i++){ vec3 p=o+d*t; if(p.y>3650.) break; float h=terrainHeight(p.xz); if(p.y<h){ hit=true; break; } pt=t; t+=max(st*(grow-1.)*1.2,(p.y-h)*.35); st*=grow; }
  if(!hit) return vec4(0);
  for(int i=0;i<6;i++){ float m=(pt+t)*.5; vec3 p=o+d*m; if(p.y<terrainHeight(p.xz)) t=m; else pt=m; }
  vec3 p=o+d*t; vec4 na=terrainNormalAO(p.xz); vec2 u0=levelUv(p.xz,0),u1=levelUv(p.xz,1); float w=levelWeight(p.xz,1),lod=clamp(log2(t/900.),0.,4.);
  vec4 cv=mix(textureLod(tCover,vec3(u0,0.),lod),textureLod(tCover,vec3(u1,1.),lod),w); vec3 a=mix(textureLod(tSat,vec3(u0,0.),lod),textureLod(tSat,vec3(u1,1.),lod),w).rgb;
  a=mix(a*.9,vec3(.80,.82,.85),saturate(cv.g*smoothstep(.35,.7,na.y))); a=mix(a,vec3(.028,.04,.014),cv.r*.8);
  float nl=saturate(dot(na.xyz,uKeyDir)); vec3 c=a/PI*(keyLight(p)*nl*terrainShadow(p)*cloudShadow(p)+skyIrradiance(na.xyz)*na.w);
  c=mix(c,atClearSky(normalize(vec3(d.x,.06,d.z))),1.-exp(-t/42000.)); return vec4(c,1.); }
void main(){
  vec2 mu=(vW.xz-uLevels[1].xy)/uLevels[1].z+.5; float shore=vMask>.5?(texture(tWater,mu).r*255.-128.)*.5:60.; if(shore<-34.) discard;
  vec3 V=uCamPos-vW; float dist=length(V); V/=dist; float depth=max(vW.y-terrainHeight(vW.xz),.0);
  float fp=max(length(dFdx(vW.xz)),length(dFdy(vW.xz)));
  /* gust patches: calm, mirror-like water next to ruffled water; the lee of the shore is always calmer */
  float gust=fbm(vec2(vW.xz-uWind*uTime*.6)/210.,3)+.35*(vnoise(vW.xz/47.-uWind*uTime*.03)-.5); float wind=clamp(length(uWind)/9.,.06,2.2)*mix(.22,1.25,smoothstep(.36,.68,gust))*mix(.35,1.,smoothstep(0.,40.,shore));
  float var; vec2 s=wtSlope(vW.xz,fp,wind,var); vec3 N=normalize(vec3(-s.x,1.,-s.y)); float nv=max(dot(N,V),.012);
  float sh=terrainShadow(vW+vec3(0,.5,0)); if(sh>0.) sh*=cloudShadow(vW); vec3 key=keyLight(vW)*sh, sky=skyIrradiance(vec3(0,1,0));
  float a=sqrt(var*2.+.00004), F=.02+.98*pow(1.-nv,5.)/(1.+a*9.);
  /* reflection; unresolved waves tilt the mirror upwards at grazing angles */
  vec3 R=reflect(-V,normalize(N+vec3(0,0,0))); R.y=abs(R.y)+a*.35; R=normalize(R); vec4 r=wtReflect(vW+vec3(0,.3,0),R); vec3 refl=mix(skyRadiance(R),r.rgb,r.a);
  /* water body: glacial flour scatters light back, the bed shows through where it is shallow */
  float tb=vC.a, path=depth*(1.+1./max(sqrt(1.-(1.-nv*nv)*.56),.3)); vec3 sig=mix(vec3(.30,.055,.04),vec3(.62,.33,.30),tb); vec3 Tr=exp(-path*sig);
  float cs=saturate(uKeyDir.y); vec3 E=key*cs*(1.-.02-.6*pow(1.-cs,5.))+sky*.94; vec3 bed=vec3(.20,.18,.15)*(.7+.6*vnoise(vW.xz/1.7)*step(fp,2.)+.0);
  vec3 body=mix(vec3(dot(vC.rgb,vec3(.33))),vC.rgb,.82)*mix(.30,.42,tb); vec3 below=E/PI*(body*(1.-Tr)+bed*Tr*.8);
  vec3 H=normalize(V+uKeyDir); float nh=saturate(dot(N,H)),a2=max(a*a,.00006),d=nh*nh*(a2-1.)+1.; float D=a2/(PI*d*d); float spec=min(D,2500.)*(.02+.98*pow(1.-saturate(dot(V,H)),5.))/(4.*max(nv,.15)+.2);
  vec3 c=mix(below,refl,F)+key*spec*step(0.,uKeyDir.y);
  /* thin wet line where ripples meet the shore */
  float foam=smoothstep(.16,.02,depth)*smoothstep(.45,.75,vnoise(vW.xz*1.3+uTime*.35))*wind*.35*step(fp,.8); c=mix(c,E/PI*.55,saturate(foam));
  oColor=vec4(max(c,0.),1.); oDist=dist; }
