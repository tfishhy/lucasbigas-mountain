precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o;
uniform sampler2D tCur,tHist,tDist; uniform vec2 uIn,uOut,uJit; uniform mat4 uInvVP,uPrevVP; uniform vec3 uCam; uniform float uValid;
vec3 T(vec3 c){return c/(1.+max(c.r,max(c.g,c.b))*.35);} vec3 iT(vec3 c){return c/max(1.-max(c.r,max(c.g,c.b))*.35,1e-3);}
vec3 Y(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0,-.5)),dot(c,vec3(-.25,.5,-.25)));} vec3 iY(vec3 c){float t=c.x-c.z;return vec3(t+c.y,c.x+c.z,t-c.y);}
vec3 hist(vec2 uv){ vec2 p=uv*uOut,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w=w1+w2,t0=(c-1.)/uOut,t3=(c+2.)/uOut,t=(c+w2/w)/uOut;
 vec4 r=vec4(0); r+=vec4(texture(tHist,vec2(t.x,t0.y)).rgb,1)*w.x*w0.y; r+=vec4(texture(tHist,vec2(t0.x,t.y)).rgb,1)*w0.x*w.y; r+=vec4(texture(tHist,t).rgb,1)*w.x*w.y; r+=vec4(texture(tHist,vec2(t3.x,t.y)).rgb,1)*w3.x*w.y; r+=vec4(texture(tHist,vec2(t.x,t3.y)).rgb,1)*w.x*w3.y; return max(r.rgb/r.a,0.); }
void main(){
  vec2 p=vUv*uIn; ivec2 c=ivec2(p); ivec2 M=ivec2(uIn)-1; vec3 m1=vec3(0),m2=vec3(0),mn=vec3(1e9),mx=vec3(-1e9); vec4 cur=vec4(0); float near=1e9,far=0.;
  /* samples sit at texel centre - jitter; reconstruct at the output pixel with a tight gaussian */
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=clamp(c+ivec2(x,y),ivec2(0),M); vec3 s=Y(T(texelFetch(tCur,q,0).rgb)); vec2 d=vec2(q)+.5-uJit-p; float w=exp(-2.4*dot(d,d)); cur+=vec4(s*w,w); m1+=s; m2+=s*s; mn=min(mn,s); mx=max(mx,s); float z=texelFetch(tDist,q,0).r; if(z>0.) near=min(near,z); }
  vec3 s=cur.rgb/max(cur.a,1e-4); m1/=9.; vec3 sg=sqrt(max(m2/9.-m1*m1,0.)); vec3 lo=max(m1-1.35*sg,mn),hi=min(m1+1.35*sg,mx);
  float z=near>1e8?2e5:near; vec4 f=uInvVP*vec4(vUv*2.-1.,1.,1.); vec3 w=uCam+normalize(f.xyz/f.w-uCam)*z; vec4 h=uPrevVP*vec4(w,1.); vec2 pu=h.xy/h.w*.5+.5;
  float ok=uValid*float(h.w>0.&&pu.x>0.&&pu.y>0.&&pu.x<1.&&pu.y<1.); if(ok<.5){o=vec4(iT(iY(s)),1);return;}
  vec3 H=Y(T(hist(pu))); vec3 ce=.5*(lo+hi),e=.5*(hi-lo)+1e-5,v=H-ce,a=abs(v/e); float k=max(a.x,max(a.y,a.z)); if(k>1.) H=ce+v/k;
  float mot=length((pu-vUv)*uOut); float al=mix(.055,.16,clamp(mot/24.,0.,1.))*clamp(cur.a*1.3,.35,1.); al=max(al,k>1.?.1:0.);
  o=vec4(iT(iY(mix(H,s,al))),1.); if(any(isnan(o))) o=vec4(0,0,0,1); }
