#ifndef PAT_ATMOSPHERE
#define PAT_ATMOSPHERE
/* Public atmosphere API for materials. 3 samplers, everything else is uniform data prepared on the CPU. */
#define AT_N 12
uniform highp sampler2D tAtSky;          // sky-view LUT atlas: left half of v = sun, right half = moon
uniform mediump sampler2D tAtCloudShadow; // transmittance of the cloud deck towards the key light
uniform highp sampler2D tAtCloudEnv;     // hemi-octahedral clouds seen from the camera: rgb radiance, a transmittance
uniform vec3 uAtKey[AT_N];               // key irradiance against altitude
uniform vec3 uAtMs[AT_N];                // multiple-scattering source against altitude
uniform vec3 uAtSH[9];                   // irradiance SH (cosine lobe already applied)
uniform vec4 uAtShadow;                  // centre xz, size, reference altitude
uniform vec4 uAtShadow2;                 // top altitude, mean transmittance, strength, -
uniform float uAtCamKm; uniform float uAtMoon; uniform vec3 uAtGlow;
#define AT_RG 6371.
float atIndex(float y){ return sqrt(clamp(y/14000.,0.,1.))*float(AT_N-1); }
/* sun/moon irradiance at an altitude, after the atmosphere */
vec3 keyLight(vec3 wp){ float x=atIndex(wp.y); int i=min(int(x),AT_N-2); return mix(uAtKey[i],uAtKey[i+1],x-float(i)); }
vec3 atMsSource(float y){ float x=atIndex(y); int i=min(int(x),AT_N-2); return mix(uAtMs[i],uAtMs[i+1],x-float(i)); }
vec3 skyIrradiance(vec3 n){
  return max(uAtSH[0]+uAtSH[1]*n.y+uAtSH[2]*n.z+uAtSH[3]*n.x+uAtSH[4]*(n.x*n.y)+uAtSH[5]*(n.y*n.z)
    +uAtSH[6]*(3.*n.z*n.z-1.)+uAtSH[7]*(n.x*n.z)+uAtSH[8]*(n.x*n.x-n.y*n.y),vec3(0.)); }
/* direction -> uv inside one half of the atlas */
vec2 atSkyUv(vec3 dir,vec3 L){
  float r=AT_RG+uAtCamKm, beta=acos(clamp(sqrt(r*r-AT_RG*AT_RG)/r,-1.,1.)), zha=PI-beta, th=acos(clamp(dir.y,-1.,1.)), v;
  if(th<zha) v=(1.-sqrt(max(1.-th/zha,0.)))*.5; else v=.5+.5*sqrt(clamp((th-zha)/beta,0.,1.));
  vec2 a=dir.xz,b=L.xz; float c=dot(a,b)/max(length(a)*length(b),1e-6);
  return vec2(sqrt(clamp(.5-.5*c,0.,1.)),v); }
vec3 atSkyTap(vec2 uv,float slot){
  vec2 sz=vec2(textureSize(tAtSky,0)); float h=sz.y*.5;
  float lo=uv.y<.5?.5/h:.5+.5/h, hi=uv.y<.5?.5-.5/h:1.-.5/h;
  return textureLod(tAtSky,vec2(mix(.5/sz.x,1.-.5/sz.x,uv.x),(clamp(uv.y,lo,hi)+slot)*.5),0.).rgb; }
/* clear sky, no clouds, no discs */
vec3 atClearSky(vec3 dir){
  vec3 c=atSkyTap(atSkyUv(dir,uSunDir),0.);
  if(uAtMoon>.5) c+=atSkyTap(atSkyUv(dir,uKeyDir),1.);
  return c+uAtGlow*(.7+.5*exp(-abs(dir.y)*5.)); }
vec2 atHemiOct(vec3 d){ d.y=max(d.y,0.); vec2 p=d.xz/(abs(d.x)+abs(d.y)+abs(d.z)); return vec2(p.x+p.y,p.x-p.y)*.5+.5; }
/* sky for reflections and image-based lighting: clear sky with the clouds in front of it */
vec3 skyRadiance(vec3 dir){
  vec3 c=atClearSky(dir); vec4 k=textureLod(tAtCloudEnv,atHemiOct(dir)*(255./256.)+.5/256.,0.); return c*k.a+k.rgb; }
/* 1 = no cloud between wp and the key light */
float cloudShadow(vec3 wp){
  vec2 q=wp.xz+uKeyDir.xz/max(uKeyDir.y,.05)*(uAtShadow.w-wp.y); vec2 uv=(q-uAtShadow.xy)/uAtShadow.z+.5;
  vec2 e=abs(uv-.5); float edge=smoothstep(.42,.49,max(e.x,e.y));
  /* near the horizon one texel spans only metres of height: approach the mean instead of striping walls */
  edge=max(edge,1.-smoothstep(.02,.16,uKeyDir.y)*.85-.1);
  float s=mix(textureLod(tAtCloudShadow,uv,0.).r,uAtShadow2.y,edge);
  s=mix(s,1.,smoothstep(uAtShadow.w,uAtShadow2.x,wp.y)); return mix(1.,s,uAtShadow2.z); }
#endif
