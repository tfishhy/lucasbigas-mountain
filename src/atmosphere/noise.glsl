/* Tileable noise volumes and maps, rendered once at start-up. */
precision highp float; in vec2 vUv; out vec4 o; uniform float uZ;
uint uh(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v.x^(v.y<<7)^(v.z>>3); }
vec3 h3(vec3 p){ uvec3 v=uvec3(ivec3(p)+ivec3(4096)); v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return vec3(v>>8u)/16777215.; }
float perlin(vec3 p,float n){ vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.); float r[8];
  for(int k=0;k<8;k++){ vec3 c=vec3(k&1,(k>>1)&1,(k>>2)&1); r[k]=dot(normalize(h3(mod(i+c,n))*2.-1.+1e-4),f-c); }
  return mix(mix(mix(r[0],r[1],u.x),mix(r[2],r[3],u.x),u.y),mix(mix(r[4],r[5],u.x),mix(r[6],r[7],u.x),u.y),u.z); }
float worley(vec3 p,float n){ vec3 i=floor(p),f=p-i; float d=9.; for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec3 g=vec3(x,y,z),q=g+h3(mod(i+g,n)+vec3(0,0,37.*0.))-f; d=min(d,dot(q,q)); } return 1.-min(sqrt(d),1.); }
float wfbm(vec3 p,float n){ return worley(p*n,n)*.625+worley(p*n*2.,n*2.)*.25+worley(p*n*4.,n*4.)*.125; }
float pfbm(vec3 p,float n,int oc,float g){ float a=1.,s=0.,w=0.; for(int i=0;i<oc;i++){ s+=a*perlin(p*n+float(i)*0.,n); w+=a; a*=g; n*=2.; } return s/w; }
float remap(float x,float a,float b,float c,float d){ return c+(x-a)/(b-a)*(d-c); }
#ifdef PASS_SHAPE
void main(){ vec3 p=vec3(vUv,uZ);
  float pf=clamp(pfbm(p,4.,4,.55)*1.35+.5,0.,1.); float w=wfbm(p,5.), pw=clamp(remap(pf,0.,1.,w*.9,1.),0.,1.);
  float w2=wfbm(p,9.);
  o=vec4(clamp(remap(pw,.28+.0,.95,0.,1.)-(1.-w2)*.22+.1,0.,1.),w2,0,1); }
#endif
#ifdef PASS_DETAIL
void main(){ vec3 p=vec3(vUv,uZ); float w=wfbm(p,4.); float q=clamp(pfbm(p,3.,3,.6)*1.4+.5,0.,1.); o=vec4(w,q,0,1); }
#endif
#ifdef PASS_WEATHER
void main(){ vec3 p=vec3(vUv,.37);
  float a=pfbm(p,3.,7,.55)*1.9+.5, w=wfbm(p,7.); float c=clamp(a*.72+w*.42-.1,0.,1.);
  float t=clamp(pfbm(p+vec3(0,0,.31),2.,5,.5)*1.8+.5,0.,1.);
  o=vec4(smoothstep(0.02,.98,c),t,0,1); }
#endif
#ifdef PASS_CIRRUS
void main(){
  vec2 u=vUv; vec3 q=vec3(u,.13); vec2 w=vec2(pfbm(q,2.,5,.5),pfbm(q+vec3(0,0,.4),2.,5,.5));
  vec2 v=u+w*.16; float s=0.,a=.5,n=0.;
  /* stretched octaves: fibres along x, tileable because every frequency is an integer */
  for(int i=0;i<6;i++){ float f=pow(2.,float(i)); vec2 g=vec2(3.*f,9.*f); vec2 pp=v*g+vec2(0.,w.x*6.); vec3 r=vec3(pp,float(i)*3.7);
    vec3 b=floor(r),e=r-b; e=e*e*(3.-2.*e); vec3 m=vec3(g,64.); float z=b.z;
    #define HH(I,J) h3(vec3(mod(b.x+I,g.x),mod(b.y+J,g.y),z)).x
    s+=a*mix(mix(HH(0.,0.),HH(1.,0.),e.x),mix(HH(0.,1.),HH(1.,1.),e.x),e.y); n+=a; a*=.58; }
  s/=n; float patches=clamp(pfbm(vec3(u,.71),3.,4,.5)*2.4+.5,0.,1.);
  o=vec4(clamp((s-.34)*2.1,0.,1.),patches,0,1); }
#endif
