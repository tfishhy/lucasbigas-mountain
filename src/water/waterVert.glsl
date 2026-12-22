precision highp float; precision highp int; precision highp sampler2DArray;
in vec2 position; in vec4 aRect; in vec4 aColor; in vec2 aLevel; /* rect: x0,z0,x1,z1; level: y, 1 when the shore mask covers the lake */
uniform mat4 projectionMatrix, viewMatrix; out vec3 vW; flat out vec4 vC; flat out float vMask;
void main(){ vec2 xz=mix(aRect.xy,aRect.zw,position); vW=vec3(xz.x,aLevel.x,xz.y); vC=aColor; vMask=aLevel.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }
