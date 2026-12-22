precision highp float; precision highp int; precision highp sampler2D;
#include <pat_common>
#include <pat_veg>
uniform sampler2D tVegAtlas;
in vec2 vUv; in vec3 vN; in vec3 vRel; in vec3 vLp; in vec4 vD; in vec3 vKey; in vec3 vSkyU; in vec3 vSkyD; flat in vec4 vFade; flat in vec4 vI;
layout(location=0) out vec4 oColor; layout(location=1) out float oDist;
#include <pat_veg_bark>
void main(){
  float dz=ign(gl_FragCoord.xy); if(dz>=vFade.x||dz<vFade.y||1.-dz>vFade.z) discard;
  float leaf=1.; vec3 alb,N=normalize(vN); float ao=vD.x,T=vD.z,tint=vD.w; vec3 V=-normalize(vRel);
  if(vD.y>.75){ leaf=0.; float t=vegBarkTone(vLp,vUv,vI.y,N); alb=vegBark(t,tint); }
  else { vec4 t=texture(tVegAtlas,vUv); float n=vnoise(vLp*vec3(2.3,3.1,2.3)+vI.x*61.), n2=vnoise(vLp*7.+vI.x*37.), far=smoothstep(25.,90.,vI.y); if(t.a<.5+(n2-.5)*.7*far*(1.-abs(vD.y))) discard; float tone=t.r;
    if(vD.y>.25){ leaf=0.; alb=vegBark(.02+tone*1.6,tint); }
    else { vec2 nl=t.gb*2.-1.; N=normalize(N+vec3(nl.x,0.,nl.y)*.75);
      if(vD.y<-.5){ alb=mix(vec3(.17,.125,.055),vec3(.085,.10,.030),smoothstep(.35,.9,tint))*(.25+1.1*tone); leaf=.6; }
      else { alb=vegLeaf(tone,tint); float wd=1.-smoothstep(.16,.28,tone); alb=mix(alb,vec3(.085,.068,.052),wd); leaf=1.-wd; }
      ao*=mix(1.,(.45+.8*n)*(.6+.8*n2),.12+.78*far); T=saturate(T+(smoothstep(.3,.7,n)-.5)*2.2*T*(1.-T)); ao*=.82+.36*tone; } }
  oColor=vec4(vegShade(alb,leaf,N,V,ao,T,vKey,vSkyU,vSkyD),1.); oDist=length(vRel);
}
