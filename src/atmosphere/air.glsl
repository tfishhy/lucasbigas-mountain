#ifndef PAT_AIR
#define PAT_AIR
/* Clear-air scattering between the camera and a point, without terrain or cloud shadows. Smooth, no textures. */
uniform vec2 uAtMie; // scattering, extinction at sea level, 1/m
const vec3 AIR_R=vec3(6.9,13.4,31.5)*1e-6;
#define EARTH_R 6371000.
float curvedY(vec3 ro,vec3 rd,float t){ return ro.y+rd.y*t+t*t*(1.-rd.y*rd.y)/(2.*EARTH_R); }
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(max(1.+g2-2.*g*c,1e-4),1.5)); }
float phaseR(float c){ return 3./(16.*PI)*(1.+c*c); }
float phaseM(float c){ const float G=.8; return 3./(8.*PI)*(1.-G*G)*(1.+c*c)/((2.+G*G)*pow(1.+G*G-2.*G*c,1.5)); }
void airCoeff(float y,out vec3 r,out float m){ y=max(y,0.); r=AIR_R*exp(-y/8000.); m=exp(-y/1200.); }
vec3 airLight(vec3 ro,vec3 rd,float d,out vec3 T){
  float c=dot(rd,uKeyDir), pR=phaseR(c), pM=phaseM(c); vec3 L=vec3(0); T=vec3(1); float pt=0.; const int N=9;
  for(int i=0;i<N;i++){ float x=(float(i)+1.)/float(N); x=d*x*mix(x,1.,.35); float dt=x-pt, y=curvedY(ro,rd,pt+dt*.5); pt=x;
    vec3 r; float m; airCoeff(y,r,m); vec3 e=r+uAtMie.y*m+1e-9; float sm=uAtMie.x*m;
    vec3 S=(r*pR+sm*pM)*keyLight(vec3(0,y,0))+(r+sm)*atMsSource(y), ts=exp(-e*dt); L+=T*S*(1.-ts)/e; T*=ts; }
  return L; }
/* distances at which a ray starting y0 metres above a curved ground meets it; x<0 when it never does */
vec2 airGround(float y0,float dy){ float a=max((1.-dy*dy)/(2.*EARTH_R),1e-12),D=dy*dy-4.*a*y0; if(D<0.||dy>=0.||y0<=0.) return vec2(-1.); float q=-.5*(dy-sqrt(D)); return vec2(y0/q,q/a); }
#endif
