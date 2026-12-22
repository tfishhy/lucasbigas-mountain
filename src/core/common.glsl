#ifndef PAT_COMMON
#define PAT_COMMON
#define PI 3.14159265359
#define saturate(x) clamp(x,0.,1.)
uniform float uTime; uniform float uFrame; uniform vec3 uCamPos; uniform vec3 uSunDir; uniform vec3 uKeyDir;
uniform vec3 uKeyIrradiance; uniform vec2 uWind; uniform float uSnow; uniform vec3 uLevels[3]; uniform float uMaxLevel;
float remap(float x,float a,float b,float c,float d){return c+(x-a)/(b-a)*(d-c);}
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float hash13(vec3 q){q=fract(q*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 hash33(vec3 q){q=fract(q*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+1.),f.x),f.y);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0,1);
 return mix(mix(mix(hash13(i),hash13(i+e.yxx),f.x),mix(hash13(i+e.xyx),hash13(i+e.yyx),f.x),f.y),mix(mix(hash13(i+e.xxy),hash13(i+e.yxy),f.x),mix(hash13(i+e.xyy),hash13(i+e.yyy),f.x),f.y),f.z);}
float fbm(vec2 p,int o){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<o;i++){s+=a*vnoise(p);p=m*p;a*=.5;}return s;}
float fbm(vec3 p,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*vnoise(p);p=p*2.03+17.1;a*=.5;}return s;}
float ign(vec2 px){return fract(52.9829189*fract(dot(px+5.588238*mod(uFrame,64.),vec2(.06711056,.00583715))));}
#endif
