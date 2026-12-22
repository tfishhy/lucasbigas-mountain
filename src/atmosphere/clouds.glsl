#ifndef PAT_CLOUDS
#define PAT_CLOUDS
/* Cloud density and lighting. Needs pat_common, pat_terrain, pat_shadow, pat_atmosphere, pat_air. */
uniform highp sampler3D tClShape; uniform mediump sampler3D tClDetail;
uniform mediump sampler2D tClWeather; uniform mediump sampler2D tClCirrus; uniform highp sampler2D tClOro;
uniform vec4 uCl;      // coverage, base, thickness, extinction 1/m
uniform vec4 uClB;     // overcast 0..1, cirrus amount, cirrus altitude, orographic amount
uniform vec4 uClOff;   // accumulated wind offset: xz low clouds, zw cirrus
uniform vec4 uClOro;   // centre xz, size, evolution time
uniform vec2 uClOroY;  // altitude range of the orographic clouds
uniform vec3 uClAmbTop,uClAmbBot;
#define CL_FAR 78000.
float clCoverage(vec2 xz){
  vec2 p=xz-uClOff.xy; float a=textureLod(tClWeather,p/41000.,0.).r, b=textureLod(tClWeather,vec2(p.x*.8-p.y*.6,p.x*.6+p.y*.8)/14700.+.37,0.).r;
  float w=a*.55+b*.45, th=mix(.86,-.12,uCl.x); return saturate((w-th)/.34); }
/* p.y must already include Earth curvature. lod = texture lod bias, full = with detail erosion */
float clLayer(vec3 p,float lod,bool full){
  float ov=uClB.x; /* a stratus deck has a torn, uneven underside */
  float sag=ov>0.?ov*(textureLod(tClShape,vec3(p.x-uClOff.x,900.,p.z-uClOff.y)/vec3(11000.,9000.,8000.),3.).r*420.+textureLod(tClShape,vec3(p.z-uClOff.y,300.,p.x-uClOff.x)/3900.,2.5).r*150.-150.):0.;
  float h=(p.y-uCl.y-max(sag,0.))/uCl.z; if(h<=0.||h>=1.) return 0.;
  float c=clCoverage(p.xz); if(c<=0.) return 0.;
  float top=mix(mix(.22,1.,c*c),.8,ov);
  float hr=h/top; if(hr>=1.) return 0.;
  float prof=smoothstep(0.,mix(.13,.22,ov),h)*(1.-smoothstep(mix(.35,.55,ov),1.,hr));
  vec3 q=vec3(p.x-uClOff.x+h*160.,p.y,p.z-uClOff.y);
  vec2 s2=textureLod(tClShape,q/vec3(7300.,5600.,7300.),lod).rg; float s=s2.r;
  float big=textureLod(tClShape,q.zyx/vec3(19100.,15000.,19100.)+.23,lod).r, mid=textureLod(tClShape,q.xzy/vec3(3100.,3100.,2500.)+.61,lod).g;
  s=mix(s,big,.3)*.86+mid*.2;
  float n=remap(s*mix(.55+.45*prof,1.,ov),1.-c*mix(.70,.80,ov),1.,0.,1.);
  if(ov>0.) n=mix(n,(s-.30)*1.25+.12,ov);
  n*=prof; if(n<=0.) return 0.;
  if(full){ /* wispy at the base, billowing towards the top */
    vec3 w=vec3(0,-uTime*1.2,0); vec2 d1=textureLod(tClDetail,(q+w)/1130.,lod).rg; vec3 qq=q+(d1.g-.5)*110.; float d2=textureLod(tClDetail,(qq.zxy+w)/390.+.3,lod).r, d3=lod<1.5?textureLod(tClDetail,(qq+w)/131.,lod).r:.5;
    float e=d1.r*.52+d2*.31+d3*.17; e=mix(e,1.-e,saturate(h*4.-.2)); n-=e*mix(.36,.22,ov)*(1.-.65*smoothstep(.25,.7,n)); }
  return smoothstep(0.,mix(.26,.5,ov),n)*mix(.5,1.,h)*(1.+.6*c); }
/* small ragged clouds that condense around and downwind of high spires */
float clOro(vec3 p,float lod,bool full){
  if(uClB.w<=0.||p.y<uClOroY.x||p.y>uClOroY.y) return 0.;
  vec2 uv=(p.xz-uClOro.xy)/uClOro.z+.5; if(any(greaterThan(abs(uv-.5),vec2(.49)))) return 0.;
  vec2 o=textureLod(tClOro,uv,0.).rg; if(o.g<=.02) return 0.;
  float d=(p.y-o.r*1000.)/mix(150.,260.,o.g); d=d>0.?d*1.25:d; float prof=exp(-d*d)*o.g; if(prof<.04) return 0.;
  vec3 q=vec3(p.x-uClOff.x*1.5,p.y-uTime*2.,p.z-uClOff.y*1.5);
  float s=textureLod(tClShape,q/vec3(2900.,2100.,2900.),lod).r, m=textureLod(tClShape,vec3(p.xz*.7-uClOff.xy,uClOro.w*900.).xzy/9000.,0.).r;
  float a=uClB.w*smoothstep(.36,.62,m); q+=(textureLod(tClDetail,q/900.,lod).rgr-.5)*170.; float n=saturate(remap(s*(.55+.45*prof),1.-prof*a*.92,1.,0.,1.)); if(n<=0.) return 0.;
  if(full){ float e=textureLod(tClDetail,q/520.,lod).r, e2=textureLod(tClDetail,q.zxy/171.,lod).r; n=saturate(remap(n,mix(e,1.-e2,.4)*.82,1.,0.,1.)); }
  return n*.75*smoothstep(.45,.9,a/uClB.w); } /* no stray puffs where the field only just reaches the threshold */
float clDensity(vec3 p,float lod,bool full){ return clLayer(p,lod,full)+clOro(p,lod,full); }
float clSunTau(vec3 p,float j,float lod){
  float t=0.,s=34.; vec3 L=vec3(uKeyDir.x,max(uKeyDir.y,-.02),uKeyDir.z); float x=s*(.35+.65*j);
  for(int i=0;i<CL_LIGHT;i++){ t+=clDensity(p+L*x,lod+float(i)*.35,i<2)*s; float n=s*1.9; x+=(s+n)*.5; s=n; }
  return t*uCl.w; }
/* roots of altitude(t)=h ; returns (-1,-1) when never reached */
vec2 clRoots(float y0,float dy,float h){ float a=max((1.-dy*dy)/(2.*EARTH_R),1e-12),c=y0-h,D=dy*dy-4.*a*c; if(D<0.) return vec2(-1.); float q=-.5*(dy+(dy<0.?-1.:1.)*sqrt(D)); float r0=q/a,r1=abs(q)>1e-12?c/q:0.; return vec2(min(r0,r1),max(r0,r1)); }
vec2 clShell(float y0,float dy,float lo,float hi){
  vec2 H=clRoots(y0,dy,hi),L=clRoots(y0,dy,lo); if(H.y<=0.) return vec2(0.,-1.);
  if(y0<lo) return vec2(max(L.y,0.),H.y);
  float a=max(H.x,0.); return vec2(a,L.x>a?L.x:H.y); }
/* returns premultiplied radiance (with air in front included), transmittance, and mean distance */
vec4 clMarch(vec3 ro,vec3 rd,float tmax,float j,int steps,bool shadows,out float dist){
  dist=0.; tmax=min(tmax,CL_FAR); vec3 L=vec3(0); float T=1.,wd=0.,ws=0.;
  vec2 A=clShell(ro.y,rd.y,uCl.y,uCl.y+uCl.z), B=vec2(0.,-1.);
  if(uClB.w>0.){ B=clShell(ro.y,rd.y,uClOroY.x,uClOroY.y); vec2 oc=ro.xz-uClOro.xy; float a=max(dot(rd.xz,rd.xz),1e-8),b=dot(oc,rd.xz),R=uClOro.z*.5,D=b*b-a*(dot(oc,oc)-R*R);
    if(D<=0.) B=vec2(0.,-1.); else { D=sqrt(D); B=vec2(max(B.x,(-b-D)/a),min(B.y,(-b+D)/a)); } }
  A.y=min(A.y,tmax); B.y=min(B.y,tmax); bool hA=A.y>A.x,hB=B.y>B.x; if(!hA&&!hB) return vec4(0,0,0,1);
  float t0=hA?(hB?min(A.x,B.x):A.x):B.x, t1=hA?(hB?max(A.y,B.y):A.y):B.y;
  float k=max(log((t1+1800.)/(t0+1800.))/float(steps)*1.25,.0025), t=t0, c=dot(rd,uKeyDir);
  float mn=max(16.,(t1-t0)/float(steps)*.35);
  float ph[3]; ph[0]=mix(hg(c,.82),hg(c,-.18),.36); ph[1]=mix(hg(c,.45),hg(c,-.1),.42)*.95; ph[2]=mix(hg(c,.2),1./(4.*PI),.5)*1.25;
  float dt=max(mn,(t+1800.)*k); t+=dt*2.4*j; float px=.0011,back=t0; int fine=0;
  for(int i=0;i<steps;i++){
    if(t>=t1||T<.012) break;
    if(!(hA&&t>=A.x&&t<=A.y)&&!(hB&&t>=B.x&&t<=B.y)){ float nx=1e9; if(hA&&A.x>t) nx=min(nx,A.x); if(hB&&B.x>t) nx=min(nx,B.x); if(nx>t1) break; t=nx+dt*2.4*j; back=nx; fine=0; continue; }
    dt=max(mn,(t+1800.)*k);
    vec3 p=vec3(ro.x+rd.x*t,curvedY(ro,rd,t),ro.z+rd.z*t); float lod=log2(max(t*px/54.,1.))*.9;
    
    /* long strides through empty air with the cheap density, then step back and refine */
    if(fine<=0){ if(clDensity(p,lod,false)<=0.){ back=t; t+=dt*2.4; } else { fine=5; t=back+dt*fract(j*3.7+.3); } continue; }
    float d=clDensity(p,lod,true);
    if(d>.003){
      float ext=d*uCl.w, tau=clSunTau(p,fract(j*7.13+float(i)*.618),lod), h=saturate((p.y-uCl.y)/uCl.z);
      float sh=shadows?terrainShadow(p):1.; vec3 E=keyLight(p)*sh;
      float pw=1.-.55*exp(-tau*2.2-d*1.5)*(.5-.5*c);   // powder: only visible away from the sun
      vec3 S=E*pw*(ph[0]*exp(-tau)+ph[1]*exp(-tau*.32)+ph[2]*exp(-tau*.09)*1.15);
      float up=exp(-(1.-h)*d*1.5); S+=mix(uClAmbBot,uClAmbTop,.25+.75*h)*(.35+.65*up);
      float a=exp(-ext*dt), w=T*(1.-a)*(1.-smoothstep(48000.,CL_FAR,t)); L+=w*S; wd+=w*t; ws+=w; T-=w; back=t; t+=dt; fine=5; }
    else { fine--; back=t; t+=dt; } }
  if(ws<1e-4) return vec4(0,0,0,1);
  dist=wd/ws; vec3 Ta,La=airLight(ro,rd,dist,Ta); return vec4(L*Ta+La*(1.-T),T); }
/* thin high ice cloud, a single sheet */
vec4 clCirrus(vec3 ro,vec3 rd){
  if(uClB.y<=0.||rd.y<.0) return vec4(0,0,0,1); vec2 r=clRoots(ro.y,rd.y,uClB.z); float t=r.y; if(t<=0.||t>260000.) return vec4(0,0,0,1);
  vec2 p=ro.xz+rd.xz*t-uClOff.zw; p=vec2(p.x*.86+p.y*.5,-p.x*.5+p.y*.86); vec2 a=textureLod(tClCirrus,p/61000.,0.).rg, b=textureLod(tClCirrus,p.yx/vec2(23000.,31000.)+.4,0.).rg;
  float n=a.r*mix(.55,1.,b.r)*smoothstep(.45-uClB.y*.35,1.05-uClB.y*.3,mix(a.g,b.g,.35)); n*=smoothstep(.0,.09,rd.y);
  float c=dot(rd,uKeyDir), tau=n*n*.55*uClB.y/max(rd.y,.16); float T=exp(-tau); vec3 pp=vec3(0,uClB.z,0);
  vec3 S=keyLight(pp)*(hg(c,.7)*.5+hg(c,.1)*.5+.03)+uClAmbTop*.8; vec3 Ta,La=airLight(ro,rd,min(t,90000.),Ta); return vec4((S*Ta+La)*(1.-T),T); }
#endif
