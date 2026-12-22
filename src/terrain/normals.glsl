in vec2 vUv; uniform int uL; layout(location=0) out vec4 o;
/* own-level sampling with fall-through beyond its border */
float H(vec2 xz){ vec2 u=levelUv(xz,uL); if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.) return heightTap(vec3(u,float(uL))); return heightTap(vec3(levelUv(xz,max(uL-1,0)),float(max(uL-1,0)))); }
void main(){
  float px=uLevels[uL].z/float(textureSize(tHeight,0).x); vec2 xz=uLevels[uL].xy+(vUv-.5)*uLevels[uL].z; float h=H(xz);
  float a=H(xz+vec2(-px,-px)),b=H(xz+vec2(0,-px)),c=H(xz+vec2(px,-px)),d=H(xz+vec2(-px,0)),e=H(xz+vec2(px,0)),f=H(xz+vec2(-px,px)),g=H(xz+vec2(0,px)),i=H(xz+vec2(px,px));
  vec2 s=vec2((c+2.*e+i)-(a+2.*d+f),(f+2.*g+i)-(a+2.*b+c))/(8.*px); vec3 n=normalize(vec3(-s.x,1.,-s.y));
  /* cosine-weighted sky visibility: horizon scan in 12 directions out to ~2.5 km */
  float vis=0.; float j=hash12(gl_FragCoord.xy);
  for(int k=0;k<12;k++){ float t=(float(k)+j)*PI/6.; vec2 q=vec2(cos(t),sin(t)); float hor=0.; float r=px*1.6;
    for(int m=0;m<13;m++){ float hh=H(xz+q*r)-h-.6; hor=max(hor,hh/sqrt(hh*hh+r*r)); r*=1.68; if(r>3200.) break; }
    float tang=dot(vec3(q.x,0,q.y),n); float lo=max(hor,0.); vis+=(1.-lo*lo)*.75+(1.-lo)*.25*(1.+tang); }
  vis/=12.;
  /* convexity: + on ridges, - in gullies; .5 neutral */
  float cv=h*2.-.5*(H(xz+vec2(px*4.,0))+H(xz-vec2(px*4.,0))+H(xz+vec2(0,px*4.))+H(xz-vec2(0,px*4.)));
  o=vec4(n.xz*.5+.5,saturate(vis),saturate(.5+cv/(px*9.))); }
