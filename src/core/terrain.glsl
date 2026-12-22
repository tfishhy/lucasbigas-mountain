#ifndef PAT_TERRAIN
#define PAT_TERRAIN
uniform highp sampler2DArray tHeight; uniform highp sampler2DArray tNormalAO;
#ifdef PAT_LITE
float heightTap(vec3 u){ vec2 n=vec2(textureSize(tHeight,0).xy),p=u.xy*n-.5,f=fract(p); ivec2 a=ivec2(floor(p)),m=ivec2(n)-1,b=min(a+1,m); a=max(a,ivec2(0)); int l=int(u.z);
  return mix(mix(texelFetch(tHeight,ivec3(a,l),0).r,texelFetch(tHeight,ivec3(b.x,a.y,l),0).r,f.x),mix(texelFetch(tHeight,ivec3(a.x,b.y,l),0).r,texelFetch(tHeight,ivec3(b,l),0).r,f.x),f.y); }
#else
float heightTap(vec3 u){ return textureLod(tHeight,u,0.).r; }
#endif
vec2 levelUv(vec2 xz,int l){return (xz-uLevels[l].xy)/uLevels[l].z+.5;}
/* 1 well inside the level, fading to 0 at its border */
float levelWeight(vec2 xz,int l){ if(float(l)>uMaxLevel) return 0.; vec2 d=abs(xz-uLevels[l].xy)/uLevels[l].z; return 1.-smoothstep(.44,.49,max(d.x,d.y)); }
float terrainHeight(vec2 xz){
  float w2=levelWeight(xz,2); if(w2>=1.) return heightTap(vec3(levelUv(xz,2),2.));
  float w1=levelWeight(xz,1);
  float h=w1<1.?heightTap(vec3(levelUv(xz,0),0.)):0.;
  if(w1>0.) h=mix(h,heightTap(vec3(levelUv(xz,1),1.)),w1);
  if(w2>0.) h=mix(h,heightTap(vec3(levelUv(xz,2),2.)),w2);
  return h; }
/* xyz unit world normal, w = ambient sky visibility */
vec4 terrainNormalAO(vec2 xz){
  vec2 u0=levelUv(xz,0),u1=levelUv(xz,1),u2=levelUv(xz,2); float w1=levelWeight(xz,1),w2=levelWeight(xz,2);
  vec4 a=texture(tNormalAO,vec3(u0,0.)),b=texture(tNormalAO,vec3(u1,1.)),c=texture(tNormalAO,vec3(u2,2.));
  a=mix(mix(a,b,w1),c,w2); vec2 n=a.xy*2.-1.; return vec4(normalize(vec3(n.x,sqrt(max(1.-dot(n,n),.003)),n.y)),a.z); }
#endif
