precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o;
uniform sampler2D t,tBloom,tAd; uniform float uExp,uFade,uFrameN,uVig,uCool,uTwi; uniform vec2 uPx;
/* AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch */
vec3 agx(vec3 v){ v=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*v;
 v=clamp((log2(max(v,1e-10))+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
vec3 agxInv(vec3 v){ return mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*v; }
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec3 c=texture(t,vUv).rgb; vec3 n=(texture(t,vUv+vec2(uPx.x,0)).rgb+texture(t,vUv-vec2(uPx.x,0)).rgb+texture(t,vUv+vec2(0,uPx.y)).rgb+texture(t,vUv-vec2(0,uPx.y)).rgb)*.25;
  /* gentle contrast-limited sharpening to undo temporal softness */
  float l=dot(c,vec3(.3,.6,.1)),ln=dot(n,vec3(.3,.6,.1)); c*=1.+clamp((l-ln)/max(l,ln+1e-5),-.25,.25)*.75;
  c=mix(c,texture(tBloom,vUv).rgb,.045);
  float L=texelFetch(tAd,ivec2(0),0).r; float ev=-1.35-(L)*.80; c*=exp2(clamp(ev,-7.,11.)+uExp);
  vec2 d=(vUv-.5)*vec2(1.,.75); c*=1.-uVig*.55*dot(d,d);
  float ls=dot(c,vec3(.2126,.7152,.0722)); c*=mix(vec3(1),mix(vec3(.70,.93,1.36),vec3(1.03,.99,1.),smoothstep(-5.,.4,log2(ls+1e-6))),uCool);
  c*=mix(vec3(1),vec3(.62,1.08,1.02),uTwi); /* twilight: ozone blue instead of violet */
  c=agx(c); float y=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.42)); c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,mix(1.36,1.0,uTwi)); c=clamp(agxInv(c)*1.09-.006,0.,1.);
  c*=1.-uFade; c+=(h(gl_FragCoord.xy+uFrameN*1.7)+h(gl_FragCoord.yx*1.31+uFrameN*2.3)-1.)/255.;
  o=vec4(c,1.); }
