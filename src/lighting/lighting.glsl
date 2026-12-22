#ifndef PAT_LIGHTING
#define PAT_LIGHTING
float D_GGX(float nh,float a){float a2=a*a,d=nh*nh*(a2-1.)+1.;return a2/(PI*d*d+1e-7);}
float V_Sm(float nl,float nv,float a){float a2=a*a;return .5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5);}
vec3 shade(Surface s,vec3 wp,vec3 V,vec3 gN){
  vec3 L=uKeyDir,N=s.normal; float nl=dot(N,L); float nv=max(dot(N,V),1e-3);
  float sh=surfaceShadow(wp,gN); if(sh>0.) sh*=cloudShadow(wp);
  vec3 key=keyLight(wp)*sh*s.sun;
  /* snow scatters light under its surface: softer terminator, slightly blue in the shade */
  float w=.28*s.snow+.12*s.ice+.25*s.forest; float dif=saturate((nl+w)/((1.+w)*(1.+w)));
  float micro=mix(1.,s.ao,.6*(1.-saturate(nl))); 
  vec3 c=s.albedo/PI*key*dif*micro;
  float a=max(s.roughness*s.roughness,.03); vec3 H=normalize(L+V); float nh=saturate(dot(N,H)),vh=saturate(dot(V,H)); float F=.04+.96*pow(1.-vh,5.);
  if(nl>0.) c+=key*nl*D_GGX(nh,a)*V_Sm(nl,nv,a)*F;
  /* ambient: sky dome with multi-bounce occlusion tinted by the surface itself */
  vec3 ao3=max(vec3(s.ao),((s.ao*(2.0404*s.albedo-.3324)-(4.7951*s.albedo-.6417))*s.ao+(2.7552*s.albedo+.6903))*s.ao);
  vec3 sky=skyIrradiance(N); c+=s.albedo/PI*sky*ao3;
  vec3 R=reflect(-V,N); float Fa=.04+(max(1.-s.roughness,.04)-.04)*pow(1.-nv,5.); c+=skyIrradiance(R)/PI*Fa*s.ao;
  /* light bounced off sunlit snow and rock around the point */
  c+=s.albedo/PI*keyLight(wp)*(.035+.05*s.snow)*(1.-s.ao)*saturate(uKeyDir.y*2.+.15);
  return c; }
#endif
