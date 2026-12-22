/* Hillaire 2020 lookup tables. Distances in km. One PASS_* define selects the program. */
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
#define PI 3.14159265359
#define RG 6371.
#define RT 6471.
uniform vec2 uMie; // scattering, extinction at sea level /km
const vec3 BR=vec3(6.9,13.4,31.5)*1e-3, BO=vec3(1.25,2.0,.09)*1e-3;
float sph(vec3 o,vec3 d,float R){ float b=dot(o,d),c=dot(o,o)-R*R,D=b*b-c; if(D<0.) return -1.; D=sqrt(D); float n=-b-D; return n>0.?n:(-b+D>0.?-b+D:-1.); }
float groundHit(vec3 o,vec3 d){ float b=dot(o,d),c=dot(o,o)-RG*RG,D=b*b-c; if(D<0.||b>0.) return -1.; return max(-b-sqrt(D),0.); }
void medium(float h,out vec3 sR,out float sM,out vec3 ext){ h=max(h,0.); float r=exp(-h/8.),m=exp(-h/1.2);
  sR=BR*r; sM=uMie.x*m; ext=sR+uMie.y*m+BO*max(0.,1.-abs(h-25.)/15.); }
#ifdef PASS_TRANS
void main(){
  float H=sqrt(RT*RT-RG*RG), rho=H*vUv.y, r=sqrt(rho*rho+RG*RG), dm=RT-r, dM=rho+H, d=dm+vUv.x*(dM-dm);
  float mu=d<=0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.);
  vec3 p=vec3(0,r,0),v=vec3(sqrt(1.-mu*mu),mu,0),t=vec3(0); const int N=64; float pt=0.;
  for(int i=0;i<N;i++){ float a=(float(i)+1.)/float(N); a=a*a*d; float dt=a-pt; vec3 q=p+v*(pt+dt*.5); pt=a; vec3 sR,e; float sM; medium(length(q)-RG,sR,sM,e); t+=e*dt; }
  o=vec4(exp(-t),1.); }
#else
uniform sampler2D tTrans;
vec3 sunT(vec3 p,vec3 L){
  float r=clamp(length(p),RG+.001,RT-.001), mu=dot(p,L)/r, H=sqrt(RT*RT-RG*RG), rho=sqrt(max(r*r-RG*RG,0.)), mh=-rho/r;
  float vis=smoothstep(-.006,.006,mu-mh); mu=max(mu,mh+.0005);
  float d=max(-r*mu+sqrt(max(r*r*(mu*mu-1.)+RT*RT,0.)),0.), dm=RT-r, dM=rho+H; vec2 uv=vec2((d-dm)/(dM-dm),rho/H);
  return vis*textureLod(tTrans,mix(vec2(.5/256.,.5/64.),vec2(1.-.5/256.,1.-.5/64.),uv),0.).rgb; }
#ifdef PASS_MS
void main(){
  vec2 uv=clamp((vUv*32.-.5)/31.,0.,1.); float mu=uv.x*1.4-.4, r=RG+.01+uv.y*uv.y*(RT-RG-.02);
  vec3 p=vec3(0,r,0),L=vec3(sqrt(max(1.-mu*mu,0.)),mu,0),l2=vec3(0),f=vec3(0); const int S=8;
  for(int i=0;i<S;i++) for(int j=0;j<S;j++){
    float a=2.*PI*(float(i)+.5)/float(S), c=1.-2.*(float(j)+.5)/float(S), s=sqrt(1.-c*c); vec3 d=vec3(cos(a)*s,c,sin(a)*s);
    float g=groundHit(p,d), tm=g>=0.?g:sph(p,d,RT); vec3 T=vec3(1),lA=vec3(0),fA=vec3(0); const int N=24; float pt=0.;
    for(int k=0;k<N;k++){ float x=(float(k)+1.)/float(N); x=x*x*tm; float dt=x-pt; vec3 q=p+d*(pt+dt*.5); pt=x;
      vec3 sR,e; float sM; medium(length(q)-RG,sR,sM,e); vec3 sg=sR+sM, ts=exp(-e*dt), I=(1.-ts)/e; lA+=T*sg*sunT(q,L)*I/(4.*PI); fA+=T*sg*I; T*=ts; }
    if(g>=0.){ vec3 q=p+d*g, n=normalize(q); lA+=T*sunT(q+n*.01,L)*max(dot(n,L),0.)*.3/PI; }
    l2+=lA; f+=fA; }
  l2/=float(S*S); f/=float(S*S); o=vec4(l2/(1.-f),1.); }
#endif
#ifdef PASS_SKY
uniform sampler2D tMs; uniform vec3 uSunDir,uKeyDir,uSunE,uKeyIrradiance; uniform float uAtCamKm,uAtMoon;
vec3 ms(vec3 p,vec3 L){ float r=length(p); vec2 uv=vec2((dot(p,L)/r+.4)/1.4,sqrt(clamp((r-RG)/(RT-RG),0.,1.))); return textureLod(tMs,(clamp(uv,0.,1.)*31.+.5)/32.,0.).rgb; }
void main(){
  float s=vUv.y<.5?0.:1.; if(s>.5&&uAtMoon<.5){ o=vec4(0); return; }
  vec2 sz=vec2(SKY_W,SKY_H); vec2 px=vec2(vUv.x*sz.x,fract(vUv.y*2.)*sz.y); vec2 uv=vec2((px.x-.5)/(sz.x-1.),px.y/sz.y);
  vec3 L=s<.5?uSunDir:uKeyDir, E=s<.5?uSunE:uKeyIrradiance;
  float r=RG+uAtCamKm, beta=acos(sqrt(r*r-RG*RG)/r), zha=PI-beta, th;
  if(uv.y<.5){ float c=1.-2.*uv.y; th=zha*(1.-c*c); } else { float c=2.*uv.y-1.; th=zha+beta*c*c; }
  float cp=1.-2.*uv.x*uv.x, sp=sqrt(max(1.-cp*cp,0.)), sl=length(L.xz); vec3 LL=vec3(sl,L.y,0.), d=vec3(sin(th)*cp,cos(th),sin(th)*sp), p=vec3(0,r,0);
  float g=uv.y<.5?-1.:groundHit(p,d), tm=g>=0.?g:sph(p,d,RT);
  float c=dot(d,LL), pR=3./(16.*PI)*(1.+c*c), G=.8, pM=3./(8.*PI)*(1.-G*G)*(1.+c*c)/((2.+G*G)*pow(1.+G*G-2.*G*c,1.5));
  vec3 T=vec3(1),A=vec3(0); const int N=64; float pt=0.;
  for(int k=0;k<N;k++){ float x=(float(k)+1.)/float(N); x=x*x*tm; float dt=x-pt; vec3 q=p+d*(pt+dt*.5); pt=x;
    vec3 sR,e; float sM; medium(length(q)-RG,sR,sM,e); vec3 S=(sR*pR+sM*pM)*sunT(q,LL)+(sR+sM)*ms(q,LL), ts=exp(-e*dt); A+=T*S*(1.-ts)/e; T*=ts; }
  o=vec4(A*E,1.); }
#endif
#endif
