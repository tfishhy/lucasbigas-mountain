/* pale grey bark: vertical fissures broken into plates, fine grain, lichen blotches; perturbs N when close */
float vegBarkH(vec3 p){ vec3 q=vec3(p.xz*17.,p.y*3.1).xzy; q.xz+=vnoise(p*5.)*1.6; float a=1.-abs(vnoise(q)*2.-1.), b=1.-abs(vnoise(q*vec3(2.3,3.4,2.3)+9.)*2.-1.); return a*.62+b*.38; }
float vegBarkTone(vec3 p,vec2 uv,float dist,inout vec3 N){
  float bl=vnoise(p*1.9+3.); if(dist>45.) return .30+.42*bl;
  float k=1.-smoothstep(12.,45.,dist), e=.012, h=vegBarkH(p); vec3 T=normalize(vec3(-N.z,0,N.x)+1e-4);
  if(dist<14.){ float hx=vegBarkH(p+T*e), hy=vegBarkH(p+vec3(0,e*2.5,0)); N=normalize(N+(T*(hx-h)*1.5+vec3(0,1,0)*(hy-h)*.8)*k); }
  float g=vnoise(p*vec3(70.,38.,70.)), li=smoothstep(.56,.70,vnoise(p*6.5+11.)+.25*(g-.5));
  float t=(.12+.52*(1.-smoothstep(.55,.95,h)))*(.72+.56*g)*(.65+.6*bl)+.30*li*(.7+.6*g); return saturate(mix(.30+.42*bl,t+.06,k)); }
