precision highp float; precision highp int; precision highp sampler2DArray;
in vec2 position; in vec4 aTile; uniform mat4 projectionMatrix, viewMatrix; uniform float uGrid,uBoost;
#include <pat_common>
#include <pat_terrain>
/* evalSurface is fragment-only; give its derivatives a harmless meaning here */
#define dFdx(v) (v)
#define dFdy(v) (v)
#include <pat_surface>
uniform sampler2DArray tCover;
out vec3 vW; out vec2 vP;
void main(){
  vec2 g=position, xz=aTile.xy+g*aTile.z; float h=terrainHeight(xz);
  /* morph odd vertices onto the parent grid as the node nears its merge distance */
  float d=distance(uCamPos,vec3(xz.x,h,xz.y)); /* the walls of the finest level get a denser grid: a steep face covers many pixels per metre of plan */
  float m=smoothstep(.62,.94,d/(1.+uBoost*levelWeight(xz,2))/aTile.w);
  vec2 f=fract(g*uGrid*.5)*2./uGrid; xz-=f*aTile.z*m; h=terrainHeight(xz);
  vW=vec3(xz.x,h,xz.y); vP=xz;
  if(d<9000.){ vec3 n=normalize(vec3(terrainHeight(xz-vec2(5,0))-terrainHeight(xz+vec2(5,0)),10.,terrainHeight(xz-vec2(0,5))-terrainHeight(xz+vec2(0,5))));
    if(n.y<.72){ vec4 cov=textureLod(tCover,vec3(levelUv(xz,1),1.),1.); vW+=n*surfaceDisplacement(vW,n,cov)*(1.-smoothstep(6000.,9000.,d)); } } gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }
