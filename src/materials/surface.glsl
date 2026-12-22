#ifndef PAT_SURFACE
#define PAT_SURFACE
/* Terrain surface model. Needs pat_common before it. Private names are prefixed sf / SF_ / uSf.
   Texture layers hold DETAIL only (mean = 1 after decoding); every colour below is a real reflectance. */
uniform highp sampler2DArray tMatAlbedo; /* rgb: detail albedo * .35, a: height */
uniform highp sampler2DArray tMatNormal; /* rg: tangent normal (GL), b: roughness, a: ao */
uniform vec4 uSfGranite[4];   /* granite intrusions as capsules in plan: x0,z0,x1,z1 */
uniform vec4 uSfGraniteR;     /* their radii, m (0 = unused) */
uniform vec4 uSfTune;         /* x normal strength, y displacement scale, z satellite hue influence, w rime altitude (m) */

#define SF_GRANITE 0.
#define SF_CLIFF 1.
#define SF_COUNTRY 2.
#define SF_MORAINE 3.
#define SF_SOIL 4.
#define SF_SHRUB 5.
#define SF_SNOW 6.
#define SF_ICE 7.
/* the two largest cliff scales are real geometry too (surfaceDisplacement): period (m), vertical stretch, amplitude (m) */
#define SF_P4 230.
#define SF_ST4 1.9
#define SF_A4 12.5
#define SF_P3 61.
#define SF_ST3 1.6
#define SF_A3 2.6
#define SF_K1 .0638 /* height amplitude of the cliff layer in periods: ties displacement to the normal map */

struct Surface { vec3 albedo; vec3 normal; float roughness; float ao; float snow; float ice; float forest; /* share of the key light that gets through the canopy */ float sun; };
/* c: albedo ratio, h: height 0..1, g: world-space height gradient, r: roughness, o: ao */
struct SfLayer { vec3 c; float h; vec3 g; float r; float o; };

/* value noise on a tilted lattice: its cells never line up with walls, ledges or each other */
float sfN(vec3 p){ const mat3 A=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6), B=mat3(.6,0.,.8,.64,.6,-.48,-.48,.8,.36); return vnoise(A*p)*.64+vnoise(B*p*1.93+7.7)*.36; }
float sfGranite(vec2 xz){
  float d=1e6; for(int i=0;i<4;i++){ if(uSfGraniteR[i]<=0.) continue; vec4 c=uSfGranite[i]; vec2 a=xz-c.xy,b=c.zw-c.xy;
    d=min(d,length(a-b*saturate(dot(a,b)/max(dot(b,b),1.)))-uSfGraniteR[i]); }
  return smoothstep(500.,-500.,d); }

/* Stochastic tiling: noise picks two shifted copies of the tile and blends them in narrow seams. 1 fetch pair in most places. */
void sfSeam(vec2 uv,float layer,out vec2 oa,out vec2 ob,out float f){
  float k=vnoise(uv*.73+layer*13.7)*5.; float i=floor(k); f=smoothstep(.32,.68,k-i); oa=hash22(vec2(i,layer+3.)); ob=hash22(vec2(i+1.,layer+3.)); }
void sfFetch(float layer,vec2 uv,vec2 dx,vec2 dy,out vec4 a,out vec4 n){
  vec2 oa,ob; float f; sfSeam(uv,layer,oa,ob,f); a=vec4(0); n=vec4(0);
  if(f<1.){ a=textureGrad(tMatAlbedo,vec3(uv+oa,layer),dx,dy); n=textureGrad(tMatNormal,vec3(uv+oa,layer),dx,dy); }
  if(f>0.){ vec4 a2=textureGrad(tMatAlbedo,vec3(uv+ob,layer),dx,dy),n2=textureGrad(tMatNormal,vec3(uv+ob,layer),dx,dy);
    f=f<1.?smoothstep(.2,.8,f+(a2.a-a.a)*.5):1.; a=mix(a,a2,f); n=mix(n,n2,f); }
  a.rgb*=2.857; n.xy=n.xy*2.-1.; n.xy=-n.xy/sqrt(max(1.-dot(n.xy,n.xy),.08)); }
/* 1 while a texture of period p still has detail above the pixel footprint fp */
float sfFade(float fp,float p){ return 1.-smoothstep(.02,.16,fp/p); }
float sfOver(float w,float top,float bottom,float soft){ float x=w+(top-bottom)*2.4*w*(1.-w); return smoothstep(.5-soft,.5+soft,x); }

/* adds one scale of one wall plane. ax=0: plane yz (u=z), ax=1: plane xy (u=x), ax=2: plan view (u=x, v=z) */
void sfScale(inout SfLayer s,int ax,float layer,float period,float stretch,vec3 p,vec3 px,vec3 py,float w,float nstr){
  vec2 k=1./vec2(period,period*stretch);
  vec2 uv=(ax==0?vec2(p.z,-p.y):ax==1?vec2(p.x,-p.y):p.xz)*k;
  vec2 dx=(ax==0?vec2(px.z,-px.y):ax==1?vec2(px.x,-px.y):px.xz)*k, dy=(ax==0?vec2(py.z,-py.y):ax==1?vec2(py.x,-py.y):py.xz)*k;
  vec4 a,n; sfFetch(layer,uv,dx,dy,a,n); vec2 g=n.xy*nstr*w*vec2(1.,ax==2?1.:1./stretch);
  s.c*=mix(vec3(1),a.rgb,w); s.h+=(a.a-.5)*w; s.g+=ax==0?vec3(0,g.y,g.x):ax==1?vec3(g.x,g.y,0):vec3(g.x,0,-g.y);
  s.r=mix(s.r,n.z,w*.6); s.o*=mix(1.,n.w,w); }
/* plan-view layer with an arbitrary rotation (cs = cos,sin): different scales never line up */
void sfPlan(inout SfLayer s,float layer,float period,vec2 cs,vec3 p,vec3 px,vec3 py,float w,float nstr){
  vec2 r0=vec2(cs.x,cs.y)/period,r1=vec2(-cs.y,cs.x)/period;
  vec4 a,n; sfFetch(layer,vec2(dot(p.xz,r0),dot(p.xz,r1)),vec2(dot(px.xz,r0),dot(px.xz,r1)),vec2(dot(py.xz,r0),dot(py.xz,r1)),a,n);
  vec2 g=n.xy*nstr*w; vec2 q=(g.x*r0-g.y*r1)*period;
  s.c*=mix(vec3(1),a.rgb,w); s.h+=(a.a-.5)*w; s.g+=vec3(q.x,0,q.y); s.r=mix(s.r,n.z,w*.6); s.o*=mix(1.,n.w,w); }

/* Several plan layers through ONE copy of the sampling code. The D3D compiler inlines every call and unrolls constant loops, which
   cost 25 s of start-up; a bound that depends on a uniform keeps the loop. K: layer, period, weight, normal strength; C: cos, sin */
#define SF_LOOP(n) (uSfTune.x>-1.?(n):0)
void sfPlans(inout SfLayer s,vec4 K[4],vec4 C01,vec4 C23,int n,vec3 p,vec3 px,vec3 py){
  int N=SF_LOOP(n); for(int i=0;i<N;i++){ vec4 k=K[i]; if(k.z>=.01){ vec4 c=i<2?C01:C23; sfPlan(s,k.x,k.y,(i&1)==0?c.xy:c.zw,p,px,py,k.z,k.w); } } }

/* ---- geometry ---- */
float sfCliffH(vec2 uv,float lod){ vec2 oa,ob; float f; sfSeam(uv,SF_CLIFF,oa,ob,f);
  float a=f<1.?textureLod(tMatAlbedo,vec3(uv+oa,SF_CLIFF),lod).a:0., b=f>0.?textureLod(tMatAlbedo,vec3(uv+ob,SF_CLIFF),lod).a:0.;
  if(f>0.&&f<1.) f=smoothstep(.2,.8,f+(b-a)*.5); return mix(a,b,f)-.6; }
float sfSteep(vec3 n){ return smoothstep(.88,.56,n.y); }
/* metres along gN. Cheap: 4..8 textureLod. Zero on slopes below ~37 deg, forest and water. */
float surfaceDisplacement(vec3 wp,vec3 gN,vec4 cover){
  float s=sfSteep(gN)*(1.-cover.r)*(1.-cover.b); if(s<.01) return 0.;
  s*=mix(.75,1.,sfGranite(wp.xz))*uSfTune.y; vec2 w=pow(abs(gN.xz),vec2(4)); w/=w.x+w.y+1e-5; float d=0.;
  if(w.x>.02){ vec2 q=vec2(wp.z,-wp.y); d+=w.x*(sfCliffH(q/vec2(SF_P4,SF_P4*SF_ST4),4.)*SF_A4+sfCliffH(q/vec2(SF_P3,SF_P3*SF_ST3),5.)*SF_A3); }
  if(w.y>.02){ vec2 q=vec2(wp.x,-wp.y); d+=w.y*(sfCliffH(q/vec2(SF_P4,SF_P4*SF_ST4),4.)*SF_A4+sfCliffH(q/vec2(SF_P3,SF_P3*SF_ST3),5.)*SF_A3); }
  return d*s; }

/* ---- rock ---- */
SfLayer sfRock(vec3 p,vec3 n,vec3 px,vec3 py,float fp,bool granite,float dispW){
  vec3 aw=pow(abs(n),vec3(5)); aw.y*=.8; aw/=aw.x+aw.y+aw.z;
  /* biplanar: drop the smallest axis */
  float mn=min(aw.x,min(aw.y,aw.z)); aw=max(aw-mn,0.); aw/=aw.x+aw.y+aw.z;
  float f0=1.-smoothstep(.004,.02,fp),f1=sfFade(fp,3.3),f2=sfFade(fp,19.),slab=granite?mix(.30,1.,smoothstep(.36,.62,sfN(p*vec3(1.,.45,1.)/95.+3.))):1.,f3=sfFade(fp,SF_P3)*slab,f4=sfFade(fp,SF_P4)*mix(.6,1.,slab); /* clean slabs between broken zones */
  SfLayer r=SfLayer(vec3(0),0.,vec3(0),0.,0.);
  /* layer, period, stretch, weight ; normal strength. The last one is for walls only */
  vec4 K[5]; float B[5]; K[0]=vec4(granite?SF_GRANITE:SF_COUNTRY,.83,1.,f0*.7); B[0]=.8;
  if(granite){ K[1]=vec4(SF_GRANITE,3.3,1.,f1*.8); B[1]=.9; K[2]=vec4(SF_GRANITE,19.,1.35,f2*.95); B[2]=1.25; K[3]=vec4(SF_CLIFF,SF_P3,SF_ST3,f3*.8); B[3]=SF_A3/(SF_K1*SF_P3); }
  else { K[1]=vec4(SF_COUNTRY,4.1,1.,f1*.95); B[1]=1.35; K[2]=vec4(SF_COUNTRY,23.,1.1,f2); B[2]=1.9; K[3]=vec4(SF_COUNTRY,97.,1.2,f3*.9); B[3]=2.1; }
  K[4]=vec4(SF_CLIFF,SF_P4,SF_ST4,f4*mix(.35,.75,dispW)); B[4]=SF_A4/(SF_K1*SF_P4)*1.15;
  int N3=SF_LOOP(3); for(int i=0;i<N3;i++){ int ax=i==0?0:i==1?1:2; float w=i==0?aw.x:i==1?aw.z:aw.y; if(w>=.03){
    SfLayer s=SfLayer(vec3(1),.5,vec3(0),.85,1.); bool wall=ax<2; int n=SF_LOOP(wall?5:4);
    for(int j=0;j<n;j++){ vec4 k=K[j]; float b=B[j]; if(j==3&&granite&&!wall){ k.x=SF_GRANITE; b*=.6; } if(k.w>=.01) sfScale(s,ax,k.x,k.y,k.z,p,px,py,k.w,b); }
    r.c+=s.c*w; r.h+=s.h*w; r.g+=s.g*w; r.r+=s.r*w; r.o+=s.o*w; } }
  float t=max(aw.x*step(.03,aw.x)+aw.y*step(.03,aw.y)+aw.z*step(.03,aw.z),.01); r.c/=t; r.h/=t; r.g/=t; r.r/=t; r.o/=t;
  return r; }

/* n noises through one copy of the code: xyz in, value out in w */
void sfNoises(inout vec4 q[7],int n){ int N=SF_LOOP(n); for(int i=0;i<N;i++) q[i].w=sfN(q[i].xyz); }
vec3 sfGraniteColor(vec3 p,float h,float fp,vec4 z[7]){
  float a=z[0].w,b=z[1].w,c=z[2].w;
  vec3 col=mix(vec3(.40,.385,.365),vec3(.53,.495,.445),smoothstep(.25,.75,a*.55+b*.45));
  float ox=smoothstep(.50,.80,a*.5+z[3].w*.38+c*.16+(h-.5)*.12);
  col=mix(col,mix(vec3(.50,.39,.28),vec3(.42,.29,.19),smoothstep(.45,.8,c)),ox*.5);
  /* water streaks: narrow, tens of metres long, starting under ledges */
  float fs=1.-smoothstep(1.2,5.,fp); float st=z[4].w*mix(.5,1.,fs)+z[5].w*.9;
  col*=mix(1.,.60,smoothstep(.98,1.36,st+(z[6].w-.5)*.7));
  return col; }
vec3 sfCountryColor(vec3 p,float h,vec4 z[7]){
  float w=z[0].w*3.4+z[1].w*1.1+z[2].w*.25; float b=dot(p,vec3(.24,.90,.36))/34.+w;
  float band=vnoise(vec2(b,p.x/900.)),band2=vnoise(vec2(b*2.7+31.,p.z/700.)); float patchy=z[3].w;
  vec3 col=mix(vec3(.105,.096,.088),vec3(.185,.170,.152),smoothstep(.3,.75,band));
  return mix(col,vec3(.215,.128,.078),smoothstep(.52,.85,band2*.6+patchy*.5+(h-.5)*.2)*.75); }

/* ---- main ---- */
Surface evalSurface(vec3 wp,vec3 gN,float ao,float dist,vec4 cover,vec3 sat){
#ifdef SF_DERIV
  vec3 px=gDx,py=gDy;
#else
  vec3 px=dFdx(wp),py=dFdy(wp);
#endif
  float fp=max(sqrt(length(px)*length(py)),dist*4e-4);
  /* keep degenerate silhouettes from producing giant footprints */
  float lim=max(dist*.03,.05); px*=min(1.,lim/max(length(px),1e-5)); py*=min(1.,lim/max(length(py),1e-5));
  Surface S; S.sun=1.; vec3 N=gN; float ny=gN.y, alt=wp.y;
  float satL=max(dot(sat,vec3(.2126,.7152,.0722)),.004); vec3 satHue=clamp(sat/satL,vec3(.5),vec3(1.7));
  float steepSat=smoothstep(.75,.45,ny); { float bl=max(satHue.b-min(satHue.r,.95),0.)*max(steepSat,.4)*(1.-cover.g); satHue=mix(satHue,vec3(1.04,1.,.93),saturate(bl*4.)); }
  vec4 nz[7]; nz[0]=vec4(wp/43.,0); nz[1]=vec4(wp/9.3+11.,0); nz[2]=vec4(wp*vec3(1,.4,1)/75.+61.,0); nz[3]=nz[4]=nz[5]=nz[6]=vec4(0); sfNoises(nz,3);
  float n40=nz[0].w,n9=nz[1].w,n2=mix(.5,vnoise(wp/2.1+5.),1.-smoothstep(.3,1.2,fp));
  float brk=n40*.5+n9*.32+n2*.18;                      /* breaks every transition, .5 mean */

  /* --- weights --- */
  float gRegion=sfGranite(wp.xz);
  float gran=gRegion*1.1+smoothstep(.13,.30,satL)*(1.-cover.g)*.35*step(cover.a+cover.r,.5)*gRegion+(n40-.5)*.5+(vnoise(wp/310.)-.5)*.5-.1;
  bool isGran=gran>.5;
  float wRock=smoothstep(.86,.70,ny+(brk-.5)*.26+cover.a*.06);
  float wForest=smoothstep(.22,.62,cover.r+(brk-.5)*.35)*smoothstep(.45,.62,ny);
  float wGrass=smoothstep(.12,.75,cover.a+(brk-.5)*.5)*smoothstep(.62,.84,ny+(n9-.5)*.12);

  /* --- snow amount before texture detail --- */
  float lee=dot(gN.xz,vec2(.55,.83));                  /* south-east faces keep their snow, west wind strips the others */
  float expo=lee*380.+(1.-ao)*420.+(n40-.5)*260.+(vnoise(wp.xz/370.)-.5)*380.;
  float sn=max(cover.g,cover.b*.75)*mix(.12,1.,smoothstep(.20,.66,ny+(n40-.5)*.22+(1.-ao)*.25));
  if(uSnow>.5){ float b=(uSnow-.5)*2.; float line=mix(2500.,250.,sqrt(b));
    sn=max(sn,smoothstep(line-250.,line+420.,alt+expo)*smoothstep(.22,.66,ny)*saturate(b*4.)); }
  else { float m=(.5-uSnow)*2.; float line=mix(-1500.,3300.,m); sn*=smoothstep(line-350.,line+500.,alt+expo*1.3); }
  float rime=smoothstep(uSfTune.w-350.,uSfTune.w+250.,alt-lee*330.+(n40-.5)*500.)*smoothstep(.45,.8,nz[2].w*.75+n9*.35)*saturate(uSnow*2.);
  float hold=smoothstep(.10,.62,ny);                    /* how much a slope can carry */
  float full=sn*smoothstep(.45,.7,ny);

  SfLayer L=SfLayer(vec3(1),.5,vec3(0),.9,1.); vec3 col=vec3(.2);
  bool buried=full>.93&&rime<.01&&dist>4.;              /* nothing below the snow can show */
  float rockVis=0.;
  if(!buried){
    if(wRock<.995){                                     /* ---- loose ground ---- */
      float f1=sfFade(fp,2.4),f2=sfFade(fp,11.),f3=sfFade(fp,58.);
      SfLayer m=SfLayer(vec3(1),.5,vec3(0),.9,1.); vec3 mc;
      if(wGrass<.98){
        vec4 K[4]; K[0]=vec4(SF_MORAINE,.71,(1.-smoothstep(.004,.02,fp))*.55,.7); K[1]=vec4(SF_MORAINE,2.4,f1*.9,1.); K[2]=vec4(SF_MORAINE,11.,f2*mix(.5,1.,n40),1.5); K[3]=vec4(SF_MORAINE,58.,f3*.7,1.5);
        sfPlans(m,K,vec4(.6,-.8,.94,.34),vec4(-.42,.91,.2,-.98),4,wp,px,py);
      }
      mc=mix(mix(vec3(.245,.232,.214),vec3(.185,.169,.150),n40),satHue*clamp(satL*1.1,.10,.36),uSfTune.z+.2);
      L=m; col=mc*m.c;
      if(wGrass>.01){
        SfLayer s=SfLayer(vec3(1),.5,vec3(0),.92,1.);
        float sh=smoothstep(.42,.66,vnoise(wp.xz/7.)*.6+n40*.5+cover.a*.1);
        vec4 K[4]; K[0]=vec4(SF_SOIL,2.2,f1*(1.-sh*.6),1.); K[1]=vec4(SF_SHRUB,6.5,f2*sh,1.6); K[2]=vec4(SF_SHRUB,31.,f3*.55,1.2); K[3]=vec4(0);
        sfPlans(s,K,vec4(.8,.6,.5,-.866),vec4(-.7,.714,1.,0.),3,wp,px,py);
        vec3 gc=mix(vec3(.165,.140,.075),vec3(.078,.088,.034),sh*.8+(n9-.5)*.3);
        gc=mix(gc,satHue*clamp(satL*1.05,.035,.20),uSfTune.z+.25);
        float w=sfOver(wGrass,s.h,m.h,mix(.14,.45,smoothstep(.05,3.,fp)));
        L.c=mix(L.c,s.c,w); L.g=mix(L.g,s.g,w); L.h=mix(L.h,s.h,w); L.r=mix(L.r,s.r,w); L.o=mix(L.o,s.o,w); col=mix(col,gc*s.c,w);
      }
    }
    if(wRock>.005){                                     /* ---- bedrock ---- */
      SfLayer r=sfRock(wp,gN,px,py,fp,isGran,sfSteep(gN)*mix(.45,1.,gRegion));
      vec4 z[7]; if(isGran){ vec3 q=wp*vec3(1,.16,1); z[0]=vec4(q/165.+3.1,0); z[1]=vec4(q/41.+17.,0); z[2]=vec4(wp*vec3(1,.3,1)/11.+5.,0); z[3]=vec4(q/63.+41.,0); z[4]=vec4(wp/vec3(5.5,95.,5.5),0); z[5]=vec4(wp/vec3(17.,210.,17.)+9.,0); z[6]=vec4(q/120.+77.,0); }
      else { z[0]=vec4(wp/210.,0); z[1]=vec4(wp/47.+7.,0); z[2]=vec4(wp/13.,0); z[3]=vec4(wp/88.+23.,0); z[4]=z[5]=z[6]=vec4(0); }
      sfNoises(z,isGran?7:4);
      vec3 rc; if(isGran){ rc=sfGraniteColor(wp,r.h,fp,z); rc=mix(rc,rc*satHue*sqrt(clamp(satL/.27,.45,1.5)),uSfTune.z*1.4*(1.-cover.g)); }
      else { rc=sfCountryColor(wp,r.h,z); rc=mix(rc,satHue*clamp(satL,.07,.26),(uSfTune.z+.15)*(1.-cover.g)); }
      float w=sfOver(wRock,r.h,L.h,mix(.12,.45,smoothstep(.05,4.,fp)));
      /* lichen-dark cavities, pale edges */
      rc*=r.c*mix(.72,1.12,saturate(r.h*.9+.08));
      col=mix(col,rc,w); L.g=mix(L.g,r.g,w); L.h=mix(L.h,r.h,w); L.r=mix(L.r,mix(r.r,.80,.4),w); L.o=mix(L.o,r.o,w); rockVis=w;
    }
  }

  { float g=(1.-smoothstep(.002,.012,fp))*(1.-full); if(g>.01){ float e=vnoise(wp*150.),q=vnoise(wp*47.+3.); col*=1.+g*((e-.5)*.55+(q-.5)*.35); } } /* grains underfoot */

  /* ---- forest: lumpy crowns from afar, litter and shrubs underfoot (the trees themselves are meshes there) ---- */
  if(wForest>.01&&full<.98){
    float far=smoothstep(140.,420.,dist); vec3 fc=vec3(.034,.046,.017); vec3 fg=vec3(0); float fo=1.,fh=.5; vec3 lit=vec3(1);
    if(far<1.){ SfLayer s=SfLayer(vec3(1),.5,vec3(0),.95,1.); vec4 K[4]; K[0]=vec4(SF_SOIL,2.6,sfFade(fp,2.6),1.); K[1]=vec4(SF_SHRUB,7.7,sfFade(fp,7.7)*smoothstep(.4,.6,n9),1.5); K[2]=vec4(0); K[3]=vec4(0); sfPlans(s,K,vec4(.8,.6,.3,-.954),vec4(1.,0.,1.,0.),2,wp,px,py);
      lit=mix(vec3(.105,.078,.045),vec3(.055,.066,.024),smoothstep(.4,.6,n9))*s.c; fg=s.g*(1.-far); fo=mix(s.o,1.,far); fh=s.h; }
    if(far>0.){ float cf=1.-smoothstep(1.6,6.,fp); vec2 q=(wp.xz+(vec2(n9,n2)-.5)*5.)/8.2,ip=floor(q); float best=0.; vec2 bg=vec2(0); float id=.5;
      if(cf>.01) for(int k=0,kn=SF_LOOP(9);k<kn;k++){ vec2 c=ip+vec2(k%3-1,k/3-1); vec2 o=hash22(c); vec2 d=q-(c+.5+(o-.5)*.8); float rad=.36+.5*o.x*o.x+.12*o.y; float hh=(1.-dot(d,d)/(rad*rad))*(.35+.65*o.y); if(hh>best){best=hh; bg=-2.*d/(rad*rad)*(.35+.65*o.y); id=fract(o.x*7.+o.y*3.);} }
      best=mix(.45,best,cf); id=mix(.5,id,cf);
      vec3 crown=mix(vec3(.030,.044,.014),vec3(.070,.078,.024),id*.55+n40*.45); crown=mix(crown,satHue*clamp(satL,.022,.075),uSfTune.z+.1);
      fc=mix(crown*.42,crown*1.2,smoothstep(.0,.7,best+(n2-.5)*.4)); fg+=(vec3(bg.x,0,bg.y)*.26+(vec3(n2,0,vnoise(wp/1.9+31.))-vec3(.5,0,.5))*1.3)*cf*far; fo*=mix(1.,mix(.35,1.,smoothstep(0.,.6,best)),far); fh=mix(fh,best,far); }
    fc=mix(lit,fc,far); float w=sfOver(wForest,fh,L.h,.35); w*=1.-rockVis*.5;
    col=mix(col,fc,w); L.g=mix(L.g,fg,w); L.r=mix(L.r,.93,w); L.o=mix(L.o,fo,w); L.h=mix(L.h,fh,w); S.forest=w;
  } else S.forest=0.;

  /* ---- snow and ice ---- */
  S.snow=0.; S.ice=0.; vec3 G=L.g; float rough=L.r,occ=L.o;
  float any=max(sn,rime);
  if(any>.01){
    vec3 rn=normalize(gN-(L.g-dot(L.g,gN)*gN)); float ledge=buried?0.:rn.y-ny;       /* locally flatter than the face: a ledge */
    float hollow=buried?0.:.5-L.h;
    float t=sn*mix(.50,1.15,hold)+(brk-.5)*.62*(1.-.6*full)+ledge*.95*(1.-hold*.5)+hollow*mix(.45,.22,hold)-.05;
    t=max(t,rime*1.05+(brk-.5)*.35+ledge*.5-.06); t+=(sn-.5)*.35*hold;
    float soft=mix(.045,.22,smoothstep(.03,5.,fp)); float snow=smoothstep(.46-soft,.46+soft,t)*smoothstep(0.,.10,any);
    if(buried) snow=1.;
    if(snow>.004){
      /* bare ice: where the satellite saw it, more on steep and wind-scoured convex parts, or after melt */
      float bare=saturate(cover.b*1.35-.2+(.80-ny)*.9*cover.b+(brk-.5)*.7*cover.b-max(uSnow-.5,0.)*1.6);
      SfLayer s=SfLayer(vec3(1),.5,vec3(0),.7,1.);
      vec2 wd=uWind/max(length(uWind),.01); wd=length(uWind)>.2?wd:vec2(1,0);
      vec4 K[4]; K[0]=vec4(SF_SNOW,2.7,sfFade(fp,2.7)*.8,1.25); K[1]=vec4(SF_SNOW,17.,sfFade(fp,17.)*.9,1.3); K[2]=vec4(bare>.3?SF_ICE:SF_SNOW,120.,sfFade(fp,120.)*.9,1.3); K[3]=vec4(0);
      sfPlans(s,K,vec4(-wd.y,wd.x,-wd.y,wd.x),vec4(.77,.64,1.,0.),3,wp,px,py);
      vec3 sc=mix(vec3(.80,.82,.845),vec3(.885,.90,.915),saturate(s.h+.15)); sc*=mix(1.,.94,cover.b); sc=mix(sc,sc*vec3(.95,.93,.90),(1.-hold)*.3); vec3 sg=s.g; float sr=.62,so=1.;
      vec3 ic=mix(vec3(.50,.63,.70),vec3(.68,.75,.78),saturate(s.h+(n9-.5)*.6)); ic*=mix(vec3(1),vec3(.80,.77,.72),smoothstep(.6,.85,vnoise(wp/27.+3.))*.6); /* debris-stained */
      sc=mix(sc,ic,bare); sr=mix(sr,.38,bare); sg*=mix(1.,1.7,bare);
      /* crevasses follow the contour lines (tension is downslope): the phase is warped elevation */
      float cz=max(cover.b,cover.g*smoothstep(.5,.68,vnoise(wp.xz/260.+9.)))*smoothstep(.992,.955,ny)*smoothstep(.66,.82,ny);
      if(cz>.02){ float cw=vnoise(wp.xz/74.)*3.4+vnoise(wp.xz/21.+3.)*.9+vnoise(wp.xz/6.)*.16; float dyC=7.5;
        for(int i=0,ci=SF_LOOP(2);i<ci;i++){ float ph=alt/dyC+cw+float(i)*.37; float e=abs(fract(ph)-.5); float id=floor(ph);
          float slopeT=sqrt(max(1.-ny*ny,.0025)); float m=e*dyC/slopeT;            /* metres from the crevasse axis, along the slope */
          float seg=smoothstep(.50,.66,vnoise(vec2(dot(wp.xz,vec2(.8,.6))/(i==0?46.:17.),dot(wp.xz,vec2(-.6,.8))/(i==0?46.:17.))+id*7.3));
          float wid=mix(1.1,3.2,hash12(vec2(id,float(i))))*seg*(i==0?1.:.45); float aa=max(fp*.8,.12);
          float cr=seg*cz*(1.-smoothstep(wid-aa,wid+aa,m))*saturate(wid/max(fp*.7,.01));
          sc=mix(sc,mix(vec3(.10,.27,.36),vec3(.38,.62,.72),saturate(m/max(wid,.1))),cr*.9); so*=1.-.62*cr; 
          float lip=seg*cz*exp(-abs(m-wid)/max(wid*.7,fp))*(1.-smoothstep(1.,5.,fp)); sg.y+=lip*(fract(ph)<.5?-1.:1.)*.9; bare=max(bare,cr*.6);
          dyC=2.9; cw=cw*1.7+5.; } }
      /* sun sparkle: rare mirror-like grains, only underfoot */
      if(dist<40.&&bare<.5){ vec3 cell=floor(wp*mix(160.,40.,smoothstep(2.,30.,dist))); vec3 h=hash33(mod(cell,977.)); if(h.x>.985){ sg+=(h.zyx-.5)*1.3*(1.-dist/40.); sr=.22; } }
      col=mix(col,sc,snow); G=mix(L.g,sg+L.g*mix(.16,.0,full),snow); rough=mix(rough,sr,snow); occ=mix(occ,mix(so,occ,.15*(1.-full)),snow);
      S.snow=snow*(1.-bare); S.ice=snow*bare; S.forest*=1.-snow;
    }
  }
  G*=uSfTune.x; float gl=length(G); G*=min(1.,1.9/max(gl,1e-4));
  N=normalize(gN-(G-dot(G,gN)*gN));
  S.albedo=clamp(col,vec3(.008),vec3(.93)); S.normal=N; S.roughness=clamp(rough,.12,1.); S.ao=ao*occ;
  /* under the trees: dappled light, little sky. Fades out where the crowns themselves are drawn into the ground */
  float can=S.forest*(1.-smoothstep(220.,520.,dist)); if(can>.01){ float dp=smoothstep(.56,.74,vnoise(wp.xz/2.3)*.6+vnoise(wp.xz/.7+9.)*.4); S.sun=1.-can*(1.-.10-.75*dp); S.ao*=1.-.55*can; }
  return S; }
#endif
