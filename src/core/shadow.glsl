#ifndef PAT_SHADOW
#define PAT_SHADOW
/* tShadow: r = height (km) below which a point is fully shadowed, g = height above which it is fully lit */
uniform highp sampler2DArray tShadow;
float shLevel(vec3 wp,int l,float bias){vec2 s=texture(tShadow,vec3(levelUv(wp.xz,l),float(l))).rg*1000.;return smoothstep(s.r-bias,max(s.g,s.r+1.)+bias,wp.y+bias);}
float terrainShadow(vec3 wp){
  float w2=levelWeight(wp.xz,2); if(w2>=1.) return shLevel(wp,2,3.);
  float w1=levelWeight(wp.xz,1); float s=w1<1.?shLevel(wp,0,14.):0.;
  if(w1>0.) s=mix(s,shLevel(wp,1,5.),w1); if(w2>0.) s=mix(s,shLevel(wp,2,3.),w2); return s; }
/* for points on the ground: step off the wall by more than a shadow texel, or grazing light stripes steep faces */
float surfaceShadow(vec3 wp,vec3 n){ float w2=levelWeight(wp.xz,2),w1=levelWeight(wp.xz,1); float o=mix(mix(48.,15.,w1),6.5,w2); return terrainShadow(wp+n*vec3(o,o*.25,o)*smoothstep(.98,.7,n.y)); }
#endif
