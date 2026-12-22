/* geometry only: the surface is shaded once per visible pixel in terrainShade.glsl. alpha 0 marks "terrain, not lit yet" */
precision highp float; in vec3 vW; layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
uniform vec3 uCamPos;
void main(){ oColor=vec4(0); oDist=distance(uCamPos,vW); }
