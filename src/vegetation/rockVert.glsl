precision highp float; precision highp int; precision highp sampler2DArray;
#include <pat_common>
in vec3 position; in vec3 normal; in vec3 aPos; in vec2 aPack; uniform mat4 viewMatrix, projectionMatrix;
out vec3 vW; out vec3 vN; flat out vec2 vI; out float vH;
void main(){ float yaw=fract(aPack.x)*6.2832,s=aPack.y,c=cos(yaw),q=sin(yaw),t=fract(aPack.x*7.3)*1.6-.8; vec3 sc=s*vec3(1.,.62+.3*fract(aPack.x*13.7),.75+.25*fract(aPack.x*5.1));
  mat3 R=mat3(c,0,-q,0,1,0,q,0,c)*mat3(1,0,0,0,cos(t),sin(t),0,-sin(t),cos(t)); vec3 l=R*(position*sc); vN=normalize(R*(normal/sc)); vH=l.y/s; vW=aPos+l; vI=vec2(aPack.x,s); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }
