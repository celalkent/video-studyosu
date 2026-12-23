// 3D world of the ink-outlined "absurd guide" videos: one ray-marched scene (sea, underwater cutaway, bathroom) with
// tentacles, rowing boat, barrel and kraken head. Writes colour + a geometry buffer that the ink pass turns into lines.
(function (root) {
  const COMMON = `#version 300 es
precision highp float; precision highp int;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h31(vec3 q){q=fract(q*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.;a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn3(p);p=p*2.03+5.;a*=.5;}return s;}
`;

  const PRIMS = `
bool skipGlow=false; // true while shadow rays leave a light source: glass, paper and flames let it through
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float dot2(vec3 v){return dot(v,v);}

// Data-driven primitives (models.js): 0 round cone, 1 box, 2 ellipsoid, 3 cylinder, 4 ring, 5 triangle plate, 6 flat cone / pyramid
vec3 qinv(vec4 q,vec3 v){vec3 t=2.*cross(-q.xyz,v);return v+q.w*t+cross(-q.xyz,t);}
vec3 plocal(vec3 p,int i){p-=pA[i].xyz;return int(pA[i].w)==5?p:qinv(pQ[i],p);}
float prim(vec3 p,int i){
  int t=int(pA[i].w);vec4 s=pS[i];p=plocal(p,i);
  if(t==0){float b=(s.x-s.z)/s.y,a=sqrt(max(1.-b*b,1e-4));vec2 q=vec2(length(p.xz),p.y);float k=dot(q,vec2(-b,a));if(abs(b)>=1.)return b>0.?length(p)-s.x:length(p-vec3(0,s.y,0))-s.z;if(k<0.)return length(q)-s.x;if(k>a*s.y)return length(q-vec2(0,s.y))-s.z;return dot(q,vec2(a,b))-s.x;}
  if(t==1){vec3 q=abs(p)-s.xyz+s.w;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-s.w;}
  if(t==2){float k0=length(p/s.xyz),k1=length(p/(s.xyz*s.xyz));return k0<1e-3?-min(s.x,min(s.y,s.z)):k0*(k0-1.)/k1;}
  if(t==3){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(s.x,s.y)+s.w;return min(max(d.x,d.y),0.)+length(max(d,0.))-s.w;}
  if(t==4)return length(vec2(length(p.xz)-s.x,p.y))-s.y;
  if(t==6){vec2 q=vec2(s.w>0.?max(abs(p.x),abs(p.z)):length(p.xz),p.y),k1=vec2(s.z,s.y),k2=vec2(s.z-s.x,2.*s.y),ca=vec2(q.x-min(q.x,q.y<0.?s.x:s.z),abs(q.y)-s.y),cb=q-k1+k2*clamp(dot(k1-q,k2)/dot(k2,k2),0.,1.);return (cb.x<0.&&ca.y<0.?-1.:1.)*sqrt(min(dot(ca,ca),dot(cb,cb)));}
  if(t==7){float r=length(p.xz),y=p.y/s.y,q=s.x*(.74+.26*(1.-min(y*y,1.))),a=atan(p.z,p.x),n=s.w,f=(fract(a*n/6.2832)-.5)*6.2832/n*r,b=max(length(vec2(r-q,f)),abs(p.y)-s.y)-s.z,o=length(vec2(r-s.x*.74,abs(p.y)-s.y))-s.z*1.5;o=min(o,length(vec2(r-s.x,p.y))-s.z);
    o=min(o,max(r-s.x*.78,abs(p.y+s.y)-s.z*1.6));float u=p.y-s.y;o=min(o,max(r-s.x*.74*(1.-u/(s.y*.62)),-u)*.8);o=min(o,length(vec2(length(p.xy-vec2(0,s.y*2.))-s.y*.42,p.z))-s.z*.8);return min(b,o)*.75;}
  if(t==8){float k=clamp(p.y/s.y,0.,1.);p.x+=s.x*.5*k*k*sin(T*9.+float(i)*2.+k*3.);p.z+=s.x*.3*k*k*sin(T*7.+float(i));return max(length(p.xz)-s.x*2.6*sqrt(k)*(1.-k),max(-p.y,p.y-s.y))*.55;}
  if(t==9){return -smin(s.x-length(p),p.y,s.x*.14);} // half ball: eyelid, open side down
  vec3 B=s.xyz,D=pQ[i].xyz,ba=B,pa=p,cb=D-B,pb=p-B,ac=-D,pc=p-D,n=cross(ba,ac);
  return sqrt((sign(dot(cross(ba,n),pa))+sign(dot(cross(cb,n),pb))+sign(dot(cross(ac,n),pc))<2.)?min(min(dot(ba*clamp(dot(ba,pa)/dot(ba,ba),0.,1.)-pa,ba*clamp(dot(ba,pa)/dot(ba,ba),0.,1.)-pa),dot(cb*clamp(dot(cb,pb)/dot(cb,cb),0.,1.)-pb,cb*clamp(dot(cb,pb)/dot(cb,cb),0.,1.)-pb)),dot(ac*clamp(dot(ac,pc)/dot(ac,ac),0.,1.)-pc,ac*clamp(dot(ac,pc)/dot(ac,ac),0.,1.)-pc)):dot(n,pa)*dot(n,pa)/dot(n,n))-s.w;
}
vec2 prims(vec3 p){ // distance, primitive index
  float best=1e3,bi=-1.;
  for(int g=0;g<nGrp;g++){float b=length(p-gB[g].xyz)-gB[g].w;if(b>.4){if(b<best){best=b;bi=gR[g].x;}continue;}
    float d=1e3,nd=1e3,ni=0.;for(int i=int(gR[g].x);i<int(gR[g].y);i++){int m=int(pC[i].w);if(skipGlow&&(m==6||m==15||int(pA[i].w)==7))continue;float e=prim(p,i);if((m==3||m==10)&&e<.4){vec3 q=plocal(p,i);e-=.09*vn3(q*vec3(7.,2.6,7.))+.03*vn3(q*17.);}
      if(m==15&&e<.2){vec3 q=plocal(p,i);e+=.016*pS[i].y*(.5+.5*cos(q.y/pS[i].y*24.));}if(m==16&&e<.2){vec3 q=plocal(p,i);if(int(pA[i].w)==6)e-=.02*smoothstep(.5,-1.,q.y/pS[i].y)*sin(atan(q.x,q.z)*7.+2.*vn(q.xz*3.));e-=.012*(vn3(q*9.)-.5);}
      if(m==19&&e<.2){vec3 q=plocal(p,i);float a=min(pS[i].x,.5);if(int(pA[i].w)==1)a=.4*min(a,min(pS[i].y,pS[i].z));e-=a*(.07*(vn3(q*4.)-.5)+.022*(vn3(q*15.)-.5));}
      if(e<nd-.004){nd=e;ni=float(i);}float k=pK[i].x;d=k>0.?smin(d,e,k):min(d,e);}
    if(d<best){best=d;bi=ni;}}
  return vec2(best*.85,bi);
}
`;

  const WORLD = COMMON + `
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oGeo;
uniform vec2 R; uniform float T, focal; uniform vec3 camP; uniform mat3 camM; uniform int env;
uniform vec3 sunD, sunC, skyLo, skyHi, fogC, seaLo, seaHi, ambC; uniform float fogD, storm, stars, sunSize;
uniform int nT; uniform vec4 C[60]; uniform vec4 F[60]; uniform vec4 bs[10]; // F: sucker side carried along the arm, w = sucker count up to join i
uniform int hasBoat; uniform vec3 boatP; uniform mat3 boatM; uniform float grease, lamp;
uniform int hasBarrel; uniform vec3 barP; uniform mat3 barM;
uniform int hasHead; uniform vec3 headP; uniform float headS, lid; uniform vec2 gaze;
uniform int ground,nPrim,nGrp,room; uniform vec3 flatC; uniform vec4 pA[120],pQ[120],pS[120],pC[120],pK[120],gB[14],gR[14],cave; // ground: 0 sea 1 sand 2 snow 3 grass 4 moon 5 lava; cave: centre x,y and radii
uniform vec4 ring[6]; uniform vec3 soapP; uniform mat3 soapM; 

` + PRIMS + `
// Closest point on a quadratic curve : distance squared and parameter (coarse samples, then Gauss-Newton; stays smooth on nearly straight arms)
vec2 bez(vec3 pos,vec3 A,vec3 B,vec3 D){
  vec3 c=2.*(B-A),b=A-2.*B+D,d=A-pos;float bt=0.,bd=1e9;
  for(int i=0;i<5;i++){float t=float(i)*.25,e=dot2(d+(c+b*t)*t);if(e<bd){bd=e;bt=t;}}
  for(int i=0;i<5;i++){vec3 q=d+(c+b*bt)*bt,v=c+2.*b*bt;float vv=dot2(v);bt=clamp(bt-dot(q,v)/max(vv+2.*dot(q,b),.2*vv+1e-5),0.,1.);}
  return vec2(dot2(d+(c+b*bt)*bt),bt);
}
// Tentacle k: (distance, sucker mask, along, around)
vec4 tentacle(vec3 p,int k){
  float best=1e9,t=0.;int s=0;
  for(int i=0;i<4;i++){int o=k*6+i;vec3 A=i==0?C[o].xyz:(C[o].xyz+C[o+1].xyz)*.5,D=i==3?C[o+2].xyz:(C[o+1].xyz+C[o+2].xyz)*.5;
    vec2 r=bez(p,A,C[o+1].xyz,D);
    float w0=i==0?C[o].w:(C[o].w+C[o+1].w)*.5,w2=i==3?C[o+2].w:(C[o+1].w+C[o+2].w)*.5,e=sqrt(r.x)-mix(mix(w0,C[o+1].w,r.y),mix(C[o+1].w,w2,r.y),r.y);if(e<best){best=e;t=r.y;s=i;}}
  int o=k*6+s;vec4 A=s==0?C[o]:(C[o]+C[o+1])*.5,B=C[o+1],D=s==3?C[o+2]:(C[o+1]+C[o+2])*.5;
  vec4 q=mix(mix(A,B,t),mix(B,D,t),t);float r=q.w,d=best;
  if(d>r*.6)return vec4(d-r*.1,0,0,0);
  vec3 v0=B.xyz-A.xyz,v1=D.xyz-B.xyz,tn=normalize(mix(v0,v1,t)+1e-5),off=p-q.xyz;vec3 f0=s==0?F[o].xyz:(F[o].xyz+F[o+1].xyz)*.5,f1=F[o+1].xyz,f2=s==3?F[o+2].xyz:(F[o+1].xyz+F[o+2].xyz)*.5,f=mix(mix(f0,f1,t),mix(f1,f2,t),t),N=normalize(f-tn*dot(f,tn)+1e-5),Bn=cross(tn,N);
  float ang=atan(dot(off,Bn),dot(off,N)),a0=length(v0)/A.w,a1=length(v1)/D.w,u=mix(F[o].w,F[o+1].w,(a0*t+(a1-a0)*t*t*.5)/max((a0+a1)*.5,1e-4))*.82;
  float m=0.,bump=0.;
  for(int j=0;j<2;j++){float sg=j==0?1.:-1.,fu=fract(u+(j==0?0.:.5))-.5;vec2 l=vec2(fu/.82,(ang-sg*.47)*1.02);float e=length(l);
    bump+=.17*smoothstep(.47,.38,e)-.15*smoothstep(.3,.16,e);m=max(m,smoothstep(.5,.44,e)+(e<.27?1.:0.));}
  float belly=smoothstep(1.25,.95,abs(ang));                      // soft pale strip under the suckers
  bump+=.03*sin(u*9.)*(1.-belly)+.02*sin(u*23.+ang*3.)*(1.-belly);
  return vec4((d-r*bump)*.72,m+belly*.01,u,ang);
}
float wave(vec2 p){
  float t=T,h=0.;p+=.35*vec2(vn(p*.5+t*.2),vn(p*.5-t*.17+9.));
  h+=.42*(1.-abs(sin(dot(p,vec2(.32,.21))+t*.8)))*storm;h+=.26*(1.-abs(sin(dot(p,vec2(-.38,.52))+t*1.05)))*storm;
  h+=.13*(1.-abs(sin(dot(p,vec2(1.05,.72))-t*1.4)))*(.3+.7*storm);h+=.07*sin(dot(p,vec2(-1.7,1.35))+t*1.9)*(.4+.6*storm);
  return h-.35*storm;
}
float waveFine(vec2 p){return wave(p)+(.05*vn(p*2.6+T*.7)+.028*vn(p*6.-T))*(.35+.65*storm);}
float vesica(vec2 p){p=abs(p);const float r=3.156,d=2.356,b=2.1;return (p.x-b)*d>p.y*b?length(p-vec2(b,0)):length(p-vec2(0,-d))-r;}
float rimY(float x){return .32+.3*pow(abs(x)/2.1,2.2);}
// Clinker-built rowing boat: x distance, y material (2 wood, 12 rail, 13 inside), z plank number
vec3 boat(vec3 p){
  float b=box(p-vec3(0,.15,0),vec3(2.4,.8,1.1),.1);if(b>.7)return vec3(b,2,0);
  float ry=rimY(p.x),v=clamp((ry-p.y)/(.86),0.,1.),shr=.8*(1.-sqrt(max(1.-v*v,0.)))*.95+.05*v,o=vesica(p.xz)+shr;
  float pl=v*6.,f=fract(pl);o-=.028*(1.-f)*step(v,.99);
  float sh=max(max(abs(o+.05)-.05,p.y-ry),-(p.y+.62));
  vec3 r=vec3(sh*.62,o+.05<0.?13.:2.,floor(pl)+(o+.05<0.?9.:0.));
  float rail=length(vec2(vesica(p.xz)+.03,p.y-ry))-.055;if(rail*.8<r.x)r=vec3(rail*.8,12,0);
  float fl=max(box(p-vec3(0,-.3,0),vec3(2.,.04,.8),.01),o+.06);if(fl*.7<r.x)r=vec3(fl*.7,13,floor(p.z*6.)+40.);
  for(int i=0;i<2;i++){float be=max(box(p-vec3(i==0?-.95:.95,.12,0),vec3(.17,.035,.9),.01),o+.05);if(be*.7<r.x)r=vec3(be*.7,12,float(i)+3.);}
  return r;
}
vec3 lampPos(){return boatP+boatM*vec3(2.02,1.42,0);}
vec2 lantern(vec3 p){
  p-=vec3(2.02,.5,0);float b=length(p-vec3(0,.6,0))-.95;if(b>.3)return vec2(b,7);
  float pole=max(length(p.xz)-.03,abs(p.y-.55)-.72),g=max(length(p.xz)-.13,abs(p.y-.92)-.15),cap=max(length(p.xz)-.17+(p.y-1.12)*.7,abs(p.y-1.14)-.07),base=max(length(p.xz)-.16,abs(p.y-.75)-.03);
  float m=min(pole,min(cap,base));return g<m?vec2(g,7):vec2(m,14);
}
vec2 barrel(vec3 p){
  float b=length(p)-.95;if(b>.3)return vec2(b,6);
  float r=.46-.12*p.x*p.x*1.6,rr=length(p.yz),a=atan(p.y,p.z),st=abs(fract(a*2.228)-.5);
  float d=max(rr-r+.012*smoothstep(.42,.5,st),abs(p.x)-.62);d=max(d,-max(rr-r+.06,.57-abs(p.x)));
  float bd=min(abs(abs(p.x)-.3),abs(abs(p.x)-.54));float band=max(rr-r-.02,bd-.045);
  return band<d?vec2(band*.8,14):vec2(d*.8,6);
}
// Kraken head: broad dome swept back, crown of spines, heavy brows, two eyes with lids. Local units: eye radius about .3
vec2 head(vec3 p){
  p=(p-headP)/headS;float b=length(p-vec3(0,.5,-.4))-2.7;if(b>.5)return vec2(b*headS,3);
  float ax=abs(p.x);vec3 q=p-vec3(0,.42,-.72);float d=(length(q/vec3(1.62,1.06,1.05))-1.)*.98;
  d=smin(d,(length((p-vec3(0,-.28,-.2))/vec3(1.28,.6,.85))-1.)*.6,.45);
  float a=atan(q.y+.5,q.x),cr=abs(fract(a*3.5)-.5);                                   // ridges run from the brow to the crown
  d-=.05*smoothstep(.28,.0,cr)*smoothstep(-.1,.7,q.y);
  for(int i=0;i<4;i++){float an=.24+float(i)*.4;vec3 o=vec3(sin(an)*1.5,cos(an)*.98,-.12),u=normalize(vec3(o.x*.8,o.y*1.2,.1));vec3 e=vec3(ax,q.yz)-o;float h=clamp(dot(e,u),-.1,.5);float sp=length(e-u*h)-(.15-.27*h);d=smin(d,sp*.85,.12);}
  vec3 e=vec3(ax,p.yz)-vec3(.6,.02,.3);
  vec3 be=e-vec3(.02,.27,.02);be.y+=.35*(.2-be.x)*.6;float br=length(be/vec3(.5,.13,.3))-1.;d=smin(d,br*.12,.12);
  d=smin(d,length(e-vec3(0,-.03,-.12))-.38,.14);
  float ball=length(e)-.3,o=lid*.27,ly=abs(e.y+.02*cos(e.x*7.))-o*sqrt(max(1.-e.x*e.x*9.5,0.));
  float ld=max(length(e)-.345,-ly);ld-=.012*smoothstep(.05,.0,ly);d=max(d,-(length(e)-.315));d=min(d,ld);
  if(ball<d)return vec2(ball*headS*.9,5);return vec2(d*headS*.62,3);
}
float foamH(vec2 p){return .16*vn(p*5.)+.08*vn(p*11.);}
vec2 bath(vec3 p){
  float w=min(p.z+1.9,p.y+1.25);vec2 r=vec2(w,p.z+1.9<p.y+1.25?8.:15.);
  if(room==1)return r;
  if(room==2)return vec2(min(p.z+5.,p.y),p.z+5.<p.y?22.:23.);
  vec3 q=p-vec3(0,-.55,-.2);float o=box(q,vec3(1.65,.62,.82),.34),in_=box(q-vec3(0,.2,0),vec3(1.5,.66,.67),.28),tub=max(o,-in_);tub=max(tub,q.y-.6);
  float rim=box(q-vec3(0,.58,0),vec3(1.74,.055,.9),.05);rim=max(rim,-in_);tub=min(tub,rim);if(tub<r.x)r=vec2(tub,9);
  for(int i=0;i<2;i++){vec3 f=q-vec3(i==0?-1.15:1.15,-.62,.55);float ft=length(f/vec3(1.,1.1,1.))-.17;if(ft<r.x)r=vec2(ft,14);}
  float fm=max(q.y-.42-foamH(p.xz)*1.3,in_);if(fm*.6<r.x)r=vec2(fm*.6,11);
  vec3 s=transpose(soapM)*(p-soapP);float sp=box(s,vec3(.36,.13,.22),.12);sp=max(sp,-(length(s-vec3(0,.44,0))-.335));if(sp<r.x)r=vec2(sp,10);
  // tap and rubber duck
  vec3 t=p-vec3(1.25,.45,-1.);float tp=min(max(length(t.xz)-.07,abs(t.y)-.4),length(vec2(length(t.xy-vec2(-.2,.38))-.2,t.z))-.065);tp=max(tp,-(t.y-.9));if(tp*.8<r.x)r=vec2(tp*.8,14);
  vec3 d=p-vec3(-1.15,.13,.1);float dk=smin(length(d/vec3(1.25,.85,1.))-.2,length(d-vec3(.13,.24,0))-.14,.06);if(dk*.8<r.x)r=vec2(dk*.8,17);
  float bk=length((d-vec3(.29,.22,0))/vec3(1.3,.55,1.))-.06;if(bk*.5<r.x)r=vec2(bk*.5,18);
  return r;
}
// Everything but the water
vec4 solids(vec3 p){
  vec4 r=vec4(1e3,0,0,0);
  if(env==2){vec2 b=bath(p);r=vec4(b,0,0);}
  if(hasBoat==1){vec3 q=transpose(boatM)*(p-boatP);vec3 b=boat(q);if(b.x<r.x)r=vec4(b,0);vec2 l=lantern(q);if(l.x<r.x)r=vec4(l,0,0);}
  if(hasBarrel==1){vec2 b=barrel(transpose(barM)*(p-barP));if(b.x<r.x)r=vec4(b,0,0);}
  if(hasHead==1){vec2 b=head(p);if(b.x<r.x)r=vec4(b,0,0);}
  if(nPrim>0){vec2 q=prims(p);if(q.x<r.x)r=vec4(q.x,40,q.y,0);}
  if(env==3){vec3 c=(p-vec3(cave.xy,-1.2))/vec3(cave.zw,3.4);float w=max((1.-length(c)-.1*vn3(p*1.3))*min(cave.w,2.6)*.7,p.y+.6);if(p.y<-.6&&w<r.x)r=vec4(w,31,0,0);}
  for(int k=0;k<nT;k++){float b=length(p-bs[k].xyz)-bs[k].w;if(b>.35){if(b<r.x)r=vec4(b,3,0,0);continue;}
    vec4 t=tentacle(p,k);if(t.x<r.x)r=vec4(t.x,t.y>.9?(t.y>1.5?19.:4.):t.y>.004?20.:3.,t.z,float(k)+t.w*.01);}
  return r;
}
float water(vec3 p){float h=waveFine(p.xz);if(hasBoat==1){vec3 q=transpose(boatM)*(p-boatP);float v=vesica(q.xz);h-=1.1*smoothstep(.02,-.1,v);}return (p.y-h)*.62;}
float land(vec2 p){
  if(ground==7)return -1e3;if(ground==6||ground==8)return -.02;
  float d=length((p-flatC.xz)*vec2(1.,.8)),far=smoothstep(7.,34.,d),h=0.;
  if(ground==1)h=far*(4.2*vn(p*.045+3.)+1.6*vn(p*.11)-1.6)+.05*sin(p.y*5.+p.x*1.4+3.*vn(p*.5))*vn(p*.3+7.)-.06;
  else if(ground==2)h=far*(5.*vn(p*.05+9.)-1.6)+.12*vn(p*.8)-.12;
  else if(ground==3)h=far*(4.*vn(p*.05+1.)-1.4)+.1*vn(p*1.1)+.07*vn(p*7.)-.09;
  else if(ground==4){h=far*(3.*vn(p*.06+5.)-1.);for(int i=0;i<2;i++){float s=i==0?.16:.42;vec2 q=p*s+float(i)*7.,c=floor(q);q=fract(q)-.5-(vec2(h21(c),h21(c+3.))-.5)*.4;float r=length(q)/(.16+.16*h21(c+9.));h+=(smoothstep(1.35,1.,r)*.5-smoothstep(1.,.55,r)*.85)*(i==0?.32+far*.6:.12);}h-=.1;}
  else h=far*(5.*vn(p*.06+2.)-1.6)+.22*vn(p*.9)-.16*smoothstep(.06,.0,abs(vn(p*.55+4.)-.5))-.2;
  return h;
}
vec4 map(vec3 p){vec4 r=solids(p);if((env==0||env==3)&&ground>0){if(env==0||p.y>-.6){float w=(p.y-land(p.xz))*.75;if(env==3)w=max(w,p.z);if(w<r.x)r=vec4(w,30,0,0);}}else if(env==0){float w=water(p);if(w<r.x)r=vec4(w,1,0,0);}return r;}
vec3 normalAt(vec3 p,float e){vec2 k=vec2(1,-1);return normalize(k.xyy*map(p+k.xyy*e).x+k.yyx*map(p+k.yyx*e).x+k.yxy*map(p+k.yxy*e).x+k.xxx*map(p+k.xxx*e).x);}
float shadow(vec3 p,vec3 d,float mx){float s=1.,t=.06;for(int i=0;i<34;i++){float h=solids(p+d*t).x;s=min(s,9.*h/t);t+=clamp(h,.05,1.2);if(s<.02||t>mx)break;}return smoothstep(0.,1.,s);}
float ao(vec3 p,vec3 n){float o=0.,k=1.;for(int i=1;i<5;i++){float h=.11*float(i);o+=(h-map(p+n*h).x)*k;k*=.7;}return clamp(1.-1.3*o,0.,1.);}

vec3 sky(vec3 d){
  if(ground==7){float nb=fbm(d.xy*2.6+d.z+3.),n3=fbm(d.yx*4.+nb*2.);vec3 c=mix(skyHi,skyLo,smoothstep(.35,.8,nb)*.8)+vec3(.3,.1,.34)*smoothstep(.5,.85,n3)*.5;for(int k=0;k<2;k++){vec2 g=d.xy/(1.3-abs(d.z)*.3)*(k==0?38.:72.)+float(k)*9.;vec2 i=floor(g);float r=h21(i);vec2 f=fract(g)-.5-(vec2(h21(i+3.),h21(i+7.))-.5)*.6;c+=step(k==0?.82:.7,r)*smoothstep(.11*r,.0,length(f))*(.6+.4*sin(T*2.+r*60.))*(k==0?1.1:.5);}return c;}
  float y=max(d.y,0.);vec3 c=mix(skyLo,skyHi,pow(smoothstep(0.,.75,y),.75));
  vec2 q=d.xz/(d.y+.16);float n=fbm(q*.55+vec2(T*.03,0)),n2=fbm(q*1.5+n*2.+vec2(T*.05,2.));
  float cl=smoothstep(.42,.72,n*.65+n2*.45)*smoothstep(-.02,.16,d.y);vec3 lit=mix(skyLo*1.25,sunC,.35),dk=skyHi*.62;
  c=mix(c,mix(dk,lit,smoothstep(.35,.75,n2+.25*dot(d,sunD))),cl*.8*(.6+.4*storm));
  if(ground>0){float az=atan(d.x,-d.z)*6.;for(int i=0;i<3;i++){float fi=float(i),x=az*(1.+fi*.45)+fi*9.,hh;
      if(ground==8){float q=x*1.9,b=floor(q),f=abs(fract(q)-.5),k=h21(vec2(b,fi+2.)),w=.05+.03*step(.5,fract(q*14.));hh=w;if(k<.42){float r=.3+.12*k;hh=max(hh,.075+.2*(.4+k)*sqrt(max(r*r-f*f,0.))/r*.55+.05*smoothstep(.025,.0,f));}else if(k<.72){hh=max(hh,step(f,.13)*(.13+.09*k)+max(0.,.13-f)*.9*step(f,.16));}else hh=max(hh,step(f,.36)*(.1+.05*k-.09*f));}
      else if(ground==6){float q=x*2.6,b=floor(q);hh=.05+.2*h21(vec2(b,fi+2.))*(.5+.5*h21(vec2(b,fi+5.)))+.03*step(.62,h21(vec2(b,fi+8.)))*step(abs(fract(q)-.5),.05);}
      else if(ground==1){float m=vn(vec2(floor(x*1.3+.25*vn(vec2(x*6.,1.))),fi+3.));hh=.02+.11*smoothstep(.45,.62,m)*(.6+m)+.006*vn(vec2(x*9.,2.));}
      else if(ground==3){hh=.045+.05*vn(vec2(x*.8,fi))+.05*(1.-abs(fract(x*3.4+.4*vn(vec2(x,5.)))*2.-1.))*(.5+vn(vec2(floor(x*3.4),fi)));}
      else hh=.03+.15*pow(1.-abs(vn(vec2(x*.75,fi+2.))*2.-1.),1.6)+.02*vn(vec2(x*5.,fi))*(ground==4?.4:1.);
      hh*=1.25-.3*fi;float m=smoothstep(.0025,-.0025,d.y-hh);vec3 rc=mix(mix(skyLo,seaLo,.42+.2*fi),skyHi,.12);if(ground==6){rc=mix(skyLo,vec3(.2,.22,.33),.38+.22*fi);vec2 g=vec2(x*15.6,d.y*95.);float lit=step(stars>0.?.45:.8,h21(floor(g)+fi*7.))*step(.25,fract(g.x))*step(.35,fract(g.y));rc=mix(rc,stars>0.?vec3(1.3,.95,.45):rc*.62,lit*(.35+.3*fi));}if(ground==8)rc=mix(skyLo,stars>0.?vec3(.05,.06,.13):vec3(.42,.27,.22),.35+.24*fi);if(ground==2)rc=mix(rc,vec3(.8,.9,1.)*(ambC*1.6+.1),smoothstep(-.05,.0,d.y-hh)*.65);if(ground==5&&i==1)rc+=vec3(1.,.3,.05)*.5*smoothstep(.03,.0,abs(d.y-hh+.02))*step(.55,vn(vec2(x*.75,fi+2.)));c=mix(c,rc,m*(.75+.1*fi));}}
  float s=max(dot(d,sunD),0.);c+=sunC*(pow(s,6.)*.22+pow(s,60.)*.35)*(1.-.4*cl);if(ground==0||d.y>.12)c=mix(c,sunC*1.5,smoothstep(sunSize,sunSize+.0006,s)*(1.-cl*.6));
  if(stars>0.){vec2 g=d.xy/(1.+d.z*.0)*46.;vec2 i=floor(g);float r=h21(i);vec2 f=fract(g)-.5-(vec2(h21(i+3.),h21(i+7.))-.5)*.6;c+=stars*step(.86,r)*smoothstep(.09*r,.0,length(f))*(.5+.5*sin(T*2.+r*60.))*smoothstep(.05,.3,d.y);}
  return c;
}
// Water seen in section (world x,y at the front pane): currents drawn as layers, light shafts, plankton
vec3 depthCol(vec2 p,out float line){
  float dp=max(-p.y,0.);vec3 c=mix(seaHi,seaLo,1.-exp(-dp*.085));
  float bend=0.;for(int i=0;i<6;i++){if(ring[i].w<=0.)continue;float r=length(p-ring[i].xy)-ring[i].z;bend+=ring[i].w*exp(-r*r*2.2)*sin(r*3.)*.5;}
  float w=p.y*.62+1.1*fbm(vec2(p.x*.09,p.y*.12)+3.)+.35*fbm(vec2(p.x*.3-T*.06,p.y*.4))+bend;
  float f=fract(w),id=floor(w);c*=.86+.3*h11(id+3.)*exp(-dp*.03);c+=seaHi*.16*smoothstep(.55,1.,f)*exp(-dp*.06);
  c*=.9+.2*fbm(vec2(p.x*.5+T*.05,w*6.));
  line=smoothstep(.045,.0,min(f,1.-f)/max(fwidth(w)*18.,.35))*.75;
  float a=p.x*.8+p.y*.22,sh=smoothstep(.45,.85,vn(vec2(a*.9+T*.12,1.)))*.6+smoothstep(.5,.9,vn(vec2(a*2.3-T*.1,5.)))*.4;
  c+=sunC*sh*.42*exp(-dp*.13);
  return c;
}
vec3 strata(vec2 p,out float line){
  float bend=0.;for(int i=0;i<6;i++){if(ring[i].w<=0.)continue;float r=length(p-ring[i].xy)-ring[i].z;bend+=ring[i].w*exp(-r*r*2.2)*sin(r*3.)*.35;}
  float w=p.y*.8+1.3*fbm(vec2(p.x*.1,p.y*.12)+3.)+.25*fbm(vec2(p.x*.6,p.y*.5))+bend,f=fract(w),id=floor(w);vec3 c=mix(seaHi,seaLo,clamp(-p.y*.055,0.,1.))*(.72+.55*h11(id+3.));
  c*=.82+.36*fbm(vec2(p.x*1.1,w*9.));line=.85*smoothstep(.06,.0,min(f,1.-f)/max(fwidth(w)*14.,.3));
  if(h11(id*1.7)>.55){vec2 g=vec2(p.x*3.,w*5.);vec2 i=floor(g);vec2 q=fract(g)-.5-(vec2(h21(i),h21(i+5.))-.5)*.5;float r=.1+.24*h21(i+2.),l=length(q*vec2(1.,1.3));c=mix(c,mix(c*1.5+.1,vec3(.6,.55,.5)*ambC*2.,h21(i+8.)),smoothstep(r,r-.05,l)*step(.35,h21(i+4.)));}
  if(ground==5){float v=smoothstep(.05,.0,abs(vn(p*.6+3.)-.5)-.0)*smoothstep(-1.,-5.,p.y);c+=vec3(1.4,.42,.06)*v;}
  float top=smoothstep(.5,.0,-p.y);c=mix(c,seaHi*1.35,top*.7);return c;
}
vec3 woodCol(vec3 p,float id,vec3 a,vec3 b){float g=fbm(vec2(p.x*1.6+id*7.,p.y*14.+p.z*12.));float k=h11(id*3.7+1.);vec3 c=mix(a,b,g*.75+k*.35);c*=.86+.28*smoothstep(.3,.8,fbm(p.xy*vec2(1.2,3.)+id));return c;}

void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;vec3 rd=normalize(camM*vec3(uv,focal)),ro=camP;
  float t=.05,far=env==2?(room==2?45.:14.):env==1?90.:130.;bool cut=false,inCave=false;if(env==3){float tp=-ro.z/min(rd.z,-1e-3);vec2 q=(ro+rd*tp).xy;float gy=land(vec2(q.x,0.));if(q.y<gy){vec2 c=(q-cave.xy)/cave.zw;float e=length(c)+.12*(vn(q*1.6)-.5);inCave=e<1.;cut=!inCave;t=tp;}}vec4 h=vec4(0);bool hit=false;
  if(env==0&&ground==0&&nPrim==0&&ro.y>1.3&&hasBoat+hasBarrel+hasHead+nT==0)t=max(t,(ro.y-1.)/max(-rd.y,1e-3));
  if(!cut)for(int i=0;i<150;i++){vec3 p=ro+rd*t;h=map(p);if(h.x<.0011*t+.0004){hit=true;break;}t+=h.x*.94;if(t>far)break;}
  if(!cut&&!hit&&t<far&&h.x<.02*t){hit=true;}
  vec3 col;vec3 n=vec3(0,0,1);float id=0.,ink=0.;vec3 p=ro+rd*t;
  float mist=fbm(uv*3.+T*.05);
  float pane=0.;vec2 pp=vec2(0);bool below=false;
  if(env==1){float tp=-ro.z/min(rd.z,-1e-3);pp=(ro+rd*tp).xy;float s=wave(vec2(pp.x,0.));below=pp.y<s;pane=pp.y-s;}
  if(hit){
    id=h.y;float e=.0012*t+.0006;n=normalAt(p,id==1.?max(e,.01):e*1.6);vec3 v=-rd;
    vec3 alb=vec3(.5),emi=vec3(0);float spec=.15,gl=18.,rimK=.35;
    float br=fbm3(p*vec3(3.,3.,3.)),st=fbm(vec2(dot(p,vec3(.7,.2,.6))*2.,p.y*9.));
    if(id==30.){
      float hh=land(p.xz),nn=fbm(p.xz*1.7),fine=fbm(p.xz*9.);alb=mix(seaLo,seaHi,smoothstep(.15,.8,nn*.7+n.y*.35));spec=.05;float ln=0.,k=exp(-t*.045);
      if(ground==1){float s=fract(p.z*1.9+p.x*.45+1.6*fbm(p.xz*.35));ln=smoothstep(.12,.0,abs(s-.5))*.5*smoothstep(.35,.6,vn(p.xz*.45+3.));alb*=.88+.22*smoothstep(.2,.8,s);}
      else if(ground==2){alb*=.94+.1*fine;ln=.25*smoothstep(.03,.0,abs(fract(nn*5.)-.5));spec=.5;}
      else if(ground==3){float g=fbm(vec2(p.x*14.,p.z*3.));alb*=.7+.65*g;ln=.35*smoothstep(.64,.72,vn(vec2(p.x*26.,p.z*5.)))*smoothstep(.5,.7,nn);alb=mix(alb,vec3(.95,.8,.3),step(.93,h21(floor(p.xz*4.)))*smoothstep(.2,.1,length(fract(p.xz*4.)-.5))*k);}
      else if(ground==4){alb*=.8+.35*fine;}
      else if(ground==6||ground==8){vec2 g=p.xz*(ground==8?1.5:.95);g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g);float m=min(min(f.x,1.-f.x),min(f.y,1.-f.y));alb*=.82+.3*h21(floor(g))+.12*fine;ln=.75*smoothstep(.035,.012,m);}
      else{float cr=smoothstep(.07,.0,abs(vn(p.xz*.55+4.)-.5));alb*=.7+.5*fine;emi+=vec3(2.2,.55,.07)*cr*(.75+.25*sin(T*2.+p.x));ln=.5*smoothstep(.13,.09,abs(vn(p.xz*.55+4.)-.5))*(1.-cr);}
      ink=ln*k;float ob=solids(p+vec3(0,.03,0)).x;alb*=.6+.4*smoothstep(.0,.5,ob);
      float dif=max(dot(n,sunD),0.),sh=shadow(p+n*.05,sunD,24.);dif=mix(dif,smoothstep(.1,.5,dif),.4);col=alb*(ambC*1.25+sunC*dif*1.1*sh)+emi;if(ground==2){col+=sunC*step(.985,h21(floor(p.xz*22.)))*.35*sh*k;}
      for(int i=0;i<nPrim;i++)if(int(pC[i].w)==6){vec3 L=pA[i].xyz-p;float dd=dot(L,L);col+=alb*pC[i].rgb*max(dot(n,normalize(L))*.6+.4,0.)*.7*pS[i].x*4./(1.+dd*.9);}
      emi=vec3(0);
    }else if(id==1.){
      float fr=pow(1.-max(dot(n,v),0.),4.);float hh=waveFine(p.xz);alb=mix(seaLo,seaHi,smoothstep(-.35,.5,hh+.25*(br-.5)));
      vec3 rf=sky(normalize(reflect(rd,n)*vec3(1,1,1)+vec3(0,.08,0)));float ob=solids(p).x;
      float cr=smoothstep(.1,.42,hh/max(storm,.3)+.35*(fbm(p.xz*2.2+T*.2)-.5));
      float sw=fract(hh*7.+fbm(p.xz*.8)*2.);ink=.35*smoothstep(.09,.0,abs(sw-.5))*exp(-t*.05);
      float dif=max(dot(n,sunD),0.),sh=shadow(p+n*.05,sunD,22.);
      col=alb*(ambC*1.15+sunC*dif*.75*sh);col=mix(col,rf,fr*.72+.07);
      col+=sunC*pow(max(dot(reflect(rd,n),sunD),0.),90.)*1.1*sh;
      float fo=smoothstep(.52,.66,fbm(p.xz*3.4+vec2(T*.3,-T*.2)))*cr*storm;float nw=.07+.24*fbm(p.xz*2.5-T*.5);fo=max(fo,smoothstep(nw,nw*.55,ob));
      fo=max(fo,.6*smoothstep(.05,.0,abs(ob-nw*1.7-.06*sin(T*2.)))*smoothstep(.35,.6,vn(p.xz*5.)));
      col=mix(col,(ambC*1.1+sunC*.75*(.35+.65*sh))*vec3(.95,1.,.98),clamp(fo,0.,1.)*.9);
      if(lamp>0.&&hasBoat==1){vec3 L=lampPos()-p;float dd=length(L);col+=vec3(1.,.55,.18)*lamp*max(dot(n,L/dd)*.7+.3,0.)*1.7/(1.+dd*dd*.8)*(alb*2.+.15);}
    }else{
      if(id==2.||id==12.||id==13.){vec3 q=transpose(boatM)*(p-boatP);alb=woodCol(q,h.z,vec3(.27,.12,.055),vec3(.62,.32,.13));if(id==12.)alb=woodCol(q,h.z,vec3(.4,.2,.08),vec3(.78,.46,.2));if(id==13.)alb*=.72;
        if(id==2.&&h.z<1.)alb=mix(vec3(.62,.13,.09),vec3(.82,.24,.14),st);            // painted top strake
        float fr=mix(-2.6,2.7,grease)+.5*(fbm(q.xy*vec2(1.,5.))-.5),g=grease>0.?smoothstep(.12,-.12,q.x-fr):0.;g*=smoothstep(.3,.42,fbm(vec2(q.x*5.,q.y*.8+T*.05))+.16+q.y*.3);alb=mix(alb,alb*vec3(1.5,1.1,.45)+vec3(.3,.17,.015),g*.85);spec=mix(.12,1.9,g);gl=mix(14.,40.,g);float sl=fract(q.x*.55-q.y*1.7+.3*fbm(q.xy*4.));emi+=g*vec3(1.,.74,.3)*(smoothstep(.12,.0,abs(sl-.5))*.34+.05)*smoothstep(-.45,.1,q.y);
        float wet=smoothstep(.1,-.25,q.y);alb*=1.-.35*wet;}
      else if(id==3.||id==20.||id==4.||id==19.){
        float sp=smoothstep(.54,.62,fbm(vec2(h.z*1.3,h.w*20.)+br*1.5));vec3 a=mix(vec3(.36,.07,.13),vec3(.66,.17,.17),br),b=vec3(.24,.05,.16);
        alb=mix(a,b,sp*.8);alb=mix(alb,vec3(.86,.36,.2),.35*smoothstep(.6,.8,st));
        if(id==20.)alb=mix(vec3(.86,.53,.42),vec3(.95,.7,.55),br);if(id==4.)alb=mix(vec3(.93,.66,.53),vec3(1.,.82,.68),st);if(id==19.)alb=vec3(.52,.2,.21);
        if(hasHead==1&&h.z==0.&&id==3.){alb=mix(vec3(.4,.08,.15),vec3(.72,.22,.18),br);alb=mix(alb,vec3(.22,.05,.17),.7*smoothstep(.52,.6,fbm(p.xy/headS*3.+4.)));}
        spec=.75;gl=30.;rimK=.9;}
      else if(id==5.){vec3 q=(p-headP)/headS;float sx=sign(q.x);vec3 e=vec3(abs(q.x),q.yz)-vec3(.6,.02,.3);e.x*=sx;e.xy-=gaze*.1;float r=length(e.xy),a=atan(e.y,e.x);
        float ir=fbm(vec2(a*7.,r*9.));alb=mix(vec3(.95,.42,.05),vec3(1.,.83,.25),ir*.8+.3*smoothstep(.05,.2,r));alb=mix(alb,vec3(.35,.1,.03),smoothstep(.17,.23,r));alb=mix(alb,vec3(.9,.8,.62),smoothstep(.235,.25,r));
        float pu=abs(e.y+.035*cos(e.x*22.))-.048*sqrt(max(1.-e.x*e.x*38.,0.));alb=mix(vec3(.015,.01,.02),alb,smoothstep(-.004,.006,pu));if(pu<0.)id=21.;emi=alb*vec3(.75,.5,.2)*smoothstep(.24,.1,r);spec=1.6;gl=80.;}
      else if(id==6.){vec3 q=transpose(barM)*(p-barP);alb=woodCol(q.xzy,floor(atan(q.y,q.z)*2.228),vec3(.36,.17,.07),vec3(.74,.42,.17));}
      else if(id==7.){alb=vec3(1.,.7,.3);emi=vec3(1.6,.95,.35)*(.6+lamp)*(.94+.06*sin(T*17.));}
      else if(id==31.){float w=p.y*.8+1.3*fbm(vec2(p.x*.1,p.y*.12)+3.);alb=mix(seaLo,seaHi,.35)*(.45+.4*h11(floor(w)+3.))*(.7+.5*br);ink=.5*smoothstep(.06,.0,min(fract(w),1.-fract(w)));rimK=.1;}
      else if(id==40.){int i=int(h.z+.5),m=int(pC[i].w);vec3 q=plocal(p,i);vec3 b=pC[i].rgb;alb=b*(.78+.4*br);float lod=exp(-t*.03);
        if(m==1){alb=mix(alb,b*.55,.75*smoothstep(.55,.62,fbm3(q*1.7+3.)));spec=.4;gl=24.;rimK=.7;}
        else if(m==2){float r=max(pS[i].x,.2);vec2 g=vec2(atan(q.x,q.z)*r*3.4,q.y*3.);g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g)-vec2(.5,.0);float e=length(f*vec2(1.,.85));alb*=.8+.5*smoothstep(.75,.1,e);ink=.6*smoothstep(.1,.0,abs(e-.62))*lod;alb=mix(alb,b*.5,.6*smoothstep(.56,.64,fbm3(q*1.2+7.)));spec=.7;gl=26.;rimK=.8;}
        else if(m==3||m==10){float s=vn(vec2(atan(q.x,q.z)*14.,q.y*2.4+q.x*2.));alb*=.72+.5*s;ink=.5*smoothstep(.2,.1,s)*lod;rimK=.9;spec=.05;}
        else if(m==4){alb=b*(.6+.7*st);spec=1.6;gl=44.;rimK=.9;}
        else if(m==5){alb=woodCol(q.yxz,h.z,b*.5,b*1.35);}
        else if(m==6){emi=b*1.5*(.92+.08*sin(T*15.+h.z));alb=b;}
        else if(m==7){vec3 d=normalize(q);float r=length(d.xy);if(d.z>0.){alb=mix(b*1.1,b*.45,smoothstep(.2,.62,r))*(.8+.4*fbm(vec2(atan(d.y,d.x)*5.,r*6.)));alb=mix(alb,vec3(.93,.88,.76),smoothstep(.62,.68,r));float pu=length(d.xy*vec2(2.3,1.))-.46;alb=mix(vec3(.02),alb,smoothstep(-.02,.02,pu));emi=pu>0.&&r<.62?b*.45:vec3(0);}else alb=vec3(.93,.88,.76);spec=1.5;gl=70.;}
        else if(m==8){alb=b*(.55+.8*fbm3(p*2.4));ink=.6*smoothstep(.03,.0,abs(vn3(p*1.6)-.5));}
        else if(m==14){float f=vn3(q*13.+2.*vn3(q*6.)),g=abs(f-.5);alb=b*(.7+.45*smoothstep(.0,.13,g));ink=.75*smoothstep(.035,.012,g)*lod;spec=.6;gl=26.;rimK=.6;}
        else if(m==11){vec3 d=normalize(q);float c=fbm3(d*2.3+4.),k=smoothstep(.46,.5,c);alb=mix(b,mix(vec3(.3,.5,.16),vec3(.72,.58,.3),smoothstep(.52,.66,c)),k);alb=mix(alb,vec3(.95),smoothstep(.8,.9,abs(d.y)+.12*c));alb=mix(alb,vec3(1.),.75*smoothstep(.54,.66,fbm3(d*vec3(3.,5.,3.)+vec3(T*.03,9.,0.))));ink=.5*smoothstep(.02,.0,abs(c-.48));spec=.3;rimK=1.1;}
        else if(m==12){float u=abs(q.x)>abs(q.z)?q.z:q.x,w=max(pS[i].x,.02);vec2 g=vec2(u/w*2.+20.,q.y/w*1.7+20.),f=fract(g)-.5;float dw=max(abs(f.x)-.27,abs(f.y)-.32),o=smoothstep(.02,.0,dw),on=step(.45,h21(floor(g)));vec3 wc=mix(vec3(.16,.22,.32),vec3(1.,.8,.4),on);alb=mix(alb,wc,o);emi=wc*on*o*(stars>0.?.9:.25);ink=.7*smoothstep(.06,.0,abs(dw))*lod;}
        else if(m==13){float u=abs(q.x)>abs(q.z)?q.z:q.x,w=max(max(pS[i].x,pS[i].y),.02);vec2 g=vec2(u/w*3.5,q.y/w*7.);g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g);alb*=.72+.5*h21(floor(g));ink=.7*max(smoothstep(.07,.02,f.x),smoothstep(.12,.04,f.y))*lod;}
        else if(m==9){spec=1.1;gl=40.;rimK=.6;}}
      else if(id==14.){alb=mix(vec3(.2,.2,.24),vec3(.46,.42,.4),br);if(env==2)alb=mix(vec3(.75,.55,.2),vec3(.95,.8,.42),st);spec=1.3;gl=40.;}
      else if(id==8.){vec2 g=p.xy*vec2(2.1,2.1);vec2 i=floor(g);g=fract(g);float m=min(min(g.x,1.-g.x),min(g.y,1.-g.y));alb=mix(vec3(.16,.42,.47),vec3(.27,.58,.6),h21(i)*.8+.2*st);if(mod(i.x+i.y,2.)<.5)alb*=.86;if(i.y==1.)alb=mix(vec3(.93,.62,.24),vec3(1.,.74,.35),st);ink=smoothstep(.035,.015,m)*.8;spec=.6;gl=30.;}
      else if(id==22.){vec2 g=p.xy;float dado=step(g.y,1.15);alb=mix(seaLo,seaLo*1.12,step(.5,fract(g.x*1.1)))*(.92+.14*st);alb=mix(alb,woodCol(p.yxz,floor(g.x*2.2),vec3(.34,.18,.09),vec3(.6,.36,.18)),dado);ink=.7*max(smoothstep(.03,.01,abs(g.y-1.15)),dado*smoothstep(.03,.01,abs(fract(g.x*2.2)-.5)));if(abs(g.y-1.15)<.06)alb=vec3(.72,.47,.25);
        for(int k=0;k<2;k++){vec2 w=g-vec2(k==0?-1.55:1.75,k==0?2.9:2.75),hs=k==0?vec2(.75,.95):vec2(.6,.5);float dw=max(abs(w.x)-hs.x,abs(w.y)-hs.y);if(dw<.1){alb=vec3(.6,.38,.2);ink=.8*smoothstep(.025,.005,min(abs(dw),abs(dw-.09)));if(dw<0.){if(k==0){float cr=min(abs(w.x),abs(w.y));if(cr>.04){alb=vec3(.02);emi=mix(vec3(.95,.85,.62),vec3(.4,.66,.86),clamp(w.y*.6+.5,0.,1.))*.95*(ambC.r<.35?.25:1.);}}else{alb=mix(vec3(.86,.62,.3),vec3(.3,.5,.52),smoothstep(-.02,.02,w.y+.12*sin(w.x*5.)));if(length(w-vec2(.2,.2))<.13)alb=vec3(.95,.4,.2);}}}}spec=.05;}
      else if(id==23.){alb=woodCol(p.zyx*vec3(.7,1.,1.),floor(p.x*2.2),vec3(.36,.19,.09),vec3(.66,.4,.2));ink=.6*smoothstep(.03,.01,min(fract(p.x*2.2),1.-fract(p.x*2.2)));float e=length((p.xz-vec2(0.,.2))/vec2(2.1,1.7));if(e<1.){alb=mix(seaHi,seaHi*1.5,step(.5,fract(e*5.)));ink=max(.6*smoothstep(.02,.0,abs(e-.985)),.35*smoothstep(.05,.0,abs(fract(e*5.)-.5)));}spec=.2;}
      else if(id==15.){vec2 g=p.xz*1.5;vec2 i=floor(g);alb=mod(i.x+i.y,2.)<.5?vec3(.85,.78,.66):vec3(.25,.3,.38);}
      else if(id==9.){alb=mix(vec3(.62,.6,.56),vec3(.76,.74,.68),st);spec=.5;gl=50.;rimK=.3;}
      else if(id==10.){alb=mix(vec3(.86,.2,.34),vec3(.95,.36,.44),st);spec=.8;gl=50.;rimK=.8;}
      else if(id==11.){alb=mix(vec3(.55,.7,.78),vec3(.74,.84,.88),br);rimK=.3;}
      else if(id==17.){alb=mix(vec3(1.,.72,.1),vec3(1.,.85,.25),st);spec=.8;}
      else if(id==18.)alb=vec3(.95,.4,.1);
      float dif=max(dot(n,sunD),0.),sh=dif>0.?shadow(p+n*(id==40.?.16:.02)*max(1.,t*.1),sunD,env==2?6.:20.):0.,o=ao(p,n);
      float l=dif*sh;l=mix(l,smoothstep(.08,.38,l)*.75+.25*l,.65);                       // painter's two-tone light
      col=alb*(ambC*(.55+.45*n.y+.35)*(.35+.65*o)+sunC*l*1.15);
      col+=alb*seaHi*.35*max(-n.y,0.)*o;
      float hf=pow(max(dot(n,normalize(sunD+v)),0.),gl);hf=mix(hf,smoothstep(.35,.6,hf),.6);col+=sunC*spec*hf*sh*.65;
      float rm=pow(1.-max(dot(n,v),0.),3.);col+=rimK*rm*mix(skyLo,sunC,.4)*(.35+.65*max(dot(n,sunD)*.5+.5,0.))*.55*o;
      if(lamp>0.&&hasBoat==1&&id!=7.){vec3 L=lampPos()-p;float dd=length(L);L/=dd;col+=alb*vec3(1.,.55,.18)*lamp*max(dot(n,L)*.8+.2,0.)*3.6/(1.+dd*dd*.55);}
      col+=emi;
      ink=max(ink,(1.-smoothstep(.0,.35,l+.25))*.16*smoothstep(.42,.5,fract((p.x+p.y*1.3+p.z*.6)*7./max(1.,t*.12))));   // faint hatching in the shade
      if(env==0&&ground==0&&id!=7.){float up=waveFine(p.xz);col=mix(col,col*.55+seaHi*.18,smoothstep(.22,.0,p.y-up)*.7);}
    }
    if(env==0||(env==3&&!inCave)){float f=1.-exp(-pow(t*fogD,1.35));vec3 fc=mix(fogC,sky(normalize(vec3(rd.x,max(rd.y,.02),rd.z))),.35);col=mix(col,fc,clamp(f,0.,1.));ink*=1.-f;}
  }else{
    col=env==0||env==3?sky(rd):fogC;t=far;id=0.;n=vec3(0);
  }
  if(env==3){float tp=-ro.z/min(rd.z,-1e-3);vec2 q=(ro+rd*tp).xy;float gy=land(vec2(q.x,0.)),e=length((q-cave.xy)/cave.zw)+.12*(vn(q*1.6)-.5);
    if(cut){float ln;col=strata(q,ln);ink=ln;col*=.55+.45*smoothstep(1.,1.35,e);col+=vec3(1.,.6,.25)*.12*smoothstep(1.3,1.,e);t=tp;id=32.;}
    if(q.y<gy)for(int i=0;i<6;i++){if(ring[i].w<=0.)continue;float r=length(q-ring[i].xy)-ring[i].z;col+=(sunC*.8+.15)*ring[i].w*(smoothstep(.1,.0,abs(r))*.8+exp(-r*r*1.6)*.3+smoothstep(.05,.0,abs(r+.45))*.35);}
    if(abs(q.y-gy)<.035||(q.y<gy&&abs(e-1.)<.02))ink=1.;}
  if(env==1){
    float ln;vec3 w=depthCol(pp,ln);
    if(below){float dist=hit?max(t+ro.z/max(-rd.z,.2)*0.-ro.z,0.):60.;float f=hit?1.-exp(-dist*fogD):1.;
      if(hit){vec3 q=col*mix(vec3(1),seaHi*1.6,.45*smoothstep(0.,-6.,p.y));col=mix(q,w,clamp(f,0.,.97));ink=mix(ink,ln,f*f*f);}else{col=w;ink=ln*.8;}
      float lp=smoothstep(.14,.0,abs(pane+.07));col=mix(col,seaHi*1.9+.12,lp*.85);
      for(int i=0;i<6;i++){if(ring[i].w<=0.)continue;float r=length(pp-ring[i].xy)-ring[i].z;float a=ring[i].w;col+=(seaHi*1.2+sunC*.45)*a*(smoothstep(.09,.0,abs(r))*.9+exp(-r*r*1.6)*.28+smoothstep(.05,.0,abs(r+.45))*.4);}
      vec2 g=pp*2.2+vec2(T*.1,T*.16);vec2 i=floor(g);vec2 fr=fract(g)-.5-(vec2(h21(i),h21(i+5.))-.5)*.7;float r=h21(i+11.);col+=step(.72,r)*smoothstep(.05*r,.0,length(fr))*(seaHi+.2)*.8;
    }else{if(!hit)col=sky(normalize(vec3(rd.x*.6,max(pp.y*.05,0.)+.03,-1.)));if(hit)ink*=1.;}
    if(abs(pane)<.03)ink=1.;
  }
  if(any(isnan(col))||any(isinf(col)))col=fogC;
  oCol=vec4(max(col,0.),ink);
  if(id==40.){int i=int(h.z+.5);float g=0.;for(int j=0;j<nGrp;j++)if(h.z>=gR[j].x)g+=.08;id=40.+g+fract(dot(pC[i].rgb,vec3(3.1,5.7,9.3)))*3.;}
  oGeo=vec4(n.xy*.5+.5,t,id+(id==3.||id==2.||id==13.||id==12.?fract(h.z*.137)*.4*float(id!=3.):0.)+(id==3.||id==20.?floor(h.w+.5)*.04:0.));
}`;

  root.INK_COMMON = COMMON; root.INK_PRIMS = PRIMS; root.INK_WORLD = WORLD;
})(typeof window !== 'undefined' ? window : globalThis);
