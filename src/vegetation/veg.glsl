#ifndef PAT_VEG
#define PAT_VEG
/* per variant: (frame half extent, centre height, quad half width, quad half height) */
uniform vec4 uVegVar[7]; uniform vec4 uVegEllC[7]; uniform vec3 uVegEllR[7]; /* EllC.w = height */
uniform vec4 uVegLod;   /* lod0->1 start,end ; lod1->impostor start,end */
uniform vec4 uVegThin;  /* full-density distance, exponent, fade start, fade end */
uniform vec4 uVegLook;  /* crown extinction, neighbour extinction, translucency, ambient */
/* fraction of the key light reaching local point p (model metres) through the own crown and through neighbours */
float vegTransmit(vec3 p,vec3 L,int v,float s,float dens){
  vec3 q=(p-uVegEllC[v].xyz)/uVegEllR[v], d=L/uVegEllR[v]; float A=dot(d,d),B=dot(q,d),C=dot(q,q)-1.,D=B*B-A*C;
  float path=D>0.?max(0.,(-B+sqrt(D))/A)*s:0.;
  float top=uVegEllC[v].w*.86*s, below=max(0.,top-p.y*s)/max(L.y,.2);
  return exp(-path*uVegLook.x/sqrt(max(s,.35))-uVegLook.y*dens*dens*max(0.,below-path*.7)); }
/* sky visibility lost to surrounding trees */
float vegCanopyAO(float y,int v,float dens){ float h=saturate(y/(uVegEllC[v].w*.9)); return mix(1.,.16+.84*h*h*(1.5-.5*h),dens*.9); }
vec3 vegLeaf(float tone,float tint){
  vec3 c=mix(vec3(.026,.044,.0135),vec3(.066,.080,.018),smoothstep(.0,1.,tint)); c=mix(c,vec3(.040,.062,.026),smoothstep(.86,1.,fract(tint*7.31))*.7);
  return c*vec3(.60,.53,.62)*(.38+1.2*tone*tone+.25*tone); }
vec3 vegBark(float tone,float tint){ return mix(vec3(.085,.074,.062),vec3(.30,.285,.255),tone)*(.72+.5*tint); }
vec3 vegShade(vec3 alb,float leaf,vec3 N,vec3 V,float ao,float T,vec3 key,vec3 skyU,vec3 skyD){
  float nl=dot(N,uKeyDir), w=mix(.12,.38,leaf); float dif=saturate((nl+w)/((1.+w)*(1.+w)));
  float back=pow(saturate(dot(-V,uKeyDir)),5.); vec3 tr=alb*vec3(1.22,1.2,.6)*leaf*uVegLook.z;
  vec3 c=alb*dif*T+tr*T*(saturate(.5-.5*nl)*.55+back*.95)+tr*.045*sqrt(T)*ao;
  vec3 H=normalize(V+uKeyDir); float sp=pow(saturate(dot(N,H)),22.)*.035*leaf*(.3+.7*pow(1.-saturate(dot(V,H)),3.)*6.);
  vec3 sky=mix(skyD,skyU,saturate(N.y*.5+.5)); return (c+sp*T)*key/PI+(alb+leaf*.006)*sky*ao*uVegLook.w/PI; }
#endif
