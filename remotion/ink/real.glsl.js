// Cinematic world: soft light, skin, car paint, wet streets with real reflections, city canyons, crowds, meadows, moon, halls.
// Shared by the toy-dream, time-traveller, painting-flight, repair-shop and giant-hero looks (kit.js builds the people and props).
// Primitives come from world.glsl.js; writes colour and depth (alpha of colour: 0).
(function (root) {
  const N = 384, NG = 64;
  root.INK_REAL_MAX = [N, NG];
  // Shadow rays must not mistake a group's bounding sphere for a near surface: onPrim tells which one answered
  const P = root.INK_PRIMS.replace('float best=1e3,bi=-1.;', 'float best=1e3,bi=-1.;onPrim=0.;').replace('if(b<best){best=b;bi=gR[g].x;}', 'if(b<best){best=b;bi=gR[g].x;onPrim=0.;}').replace('if(d<best){best=d;bi=ni;}', 'if(d<best){best=d;bi=ni;onPrim=1.;}').replace('vec2 prims(vec3 p){', 'float onPrim=0.;\nvec2 prims(vec3 p){').replace('if(e<nd-.004)', 'if(m==35&&e<.06){vec3 q=plocal(p,i);float r=pS[i].x;e-=r*.2*(vn(vec2(atan(q.x,q.z)*7.+float(i)*3.,q.y/r*.9))-.5)+r*.07*(vn(vec2(atan(q.x,q.z)*22.,q.y/r*1.6))-.5);}if(e<d+(m==35?pK[i].x*.3:-.0001))');
  root.INK_REAL = root.INK_COMMON + `
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oGeo;
uniform vec2 R; uniform float T, focal, shift; uniform vec3 camP; uniform mat3 camM;
uniform vec3 sunD, sunC, skyLo, skyHi, ambC, fogC, cloudC, cloudD, discC, gC, gD, wallC, wallD, crowdC;
uniform float gK, fogD, clouds, stars, wet, hillsH, soft; uniform vec4 disc;
uniform int ground, skyT; // ground: 0 none 1 grass 2 street 3 sand 4 water 5 planks 6 marble 7 rock 8 moon 9 concrete 10 mud; skyT: 0 day 1 neon night 2 space 3 storm
uniform vec4 city, hall, crowd, veg; // city: street half width, block length, height, style (1 neon 2 glass 3 old brick); hall: half width, depth, height, wall (1 plaster 2 brick 3 tool wall 4 planks 5 marble columns 6 books)
uniform vec4 win; // opening in the back wall: x, y, half width, half height
uniform int nL; uniform vec4 Lp[8], Lc[8];
uniform int nPrim,nGrp; uniform vec4 pA[${N}],pQ[${N}],pS[${N}],pC[${N}],pK[${N}],gB[${NG}],gR[${NG}];
` + P + `
float sq(float x){return x*x;}
float craters(vec2 p){float h=0.;for(int k=0;k<3;k++){float s=.35*pow(2.6,float(k));vec2 g=p*s*.6+float(k)*7.,i=floor(g),f=g-i-.5-(vec2(h21(i),h21(i+3.))-.5)*.5;float r=.16+.2*h21(i+9.),d=length(f)/r;h+=step(.35,h21(i+5.))*(smoothstep(1.35,1.,d)*smoothstep(.75,1.,d)*.5-smoothstep(1.,.3,d))*r/s*.8;}return h;}
float wave(vec2 p){p+=.4*vec2(vn(p*.4+T*.2),vn(p*.4-T*.2+9.));return .16*(1.-abs(sin(dot(p,vec2(.42,.3))+T*.7)))+.09*(1.-abs(sin(dot(p,vec2(-.6,.8))+T*.95)))+.04*sin(dot(p,vec2(-2.1,1.5))+T*1.7)+.03*vn(p*2.6+T*.6);}
float gh(vec2 p){float l=soft>2.5?abs(p.x):length(p);
  if(ground==4)return wave(p)*hillsH;if(ground==8)return craters(p)*.8*(soft>2.5?smoothstep(1.2,4.5,l):1.)+.5*vn(p*.12)*smoothstep(3.,14.,l)+hillsH*smoothstep(16.,60.,l)*vn(p*.05+3.)*7.;
  if(ground==2||ground==5||ground==6||ground==9)return 0.;
  float f=smoothstep(3.,22.,l),h=f*hillsH*(3.4*vn(p*.07+4.)-1.1+.8*vn(p*.21));
  if(ground==7){float r=0.,a=.5;vec2 q=p*.55;for(int i=0;i<4;i++){r+=a*abs(vn(q)-.5)*2.;q=mat2(1.6,1.2,-1.2,1.6)*q+3.;a*=.5;}return h+(.35-r)*.9*smoothstep(.4,2.2,l)-.1;}
  if(ground==10)return h+.10*fbm(p*1.3)-.05;return h+.05*vn(p*1.4)-.02;}
// Street canyon along z: distance, material (70 facade, 71 sign), local point in cq (across, up, along), building number in cid
vec3 cq;float cid;
vec2 cityD(vec3 p){
  float W=city.x,B=city.y,s=p.x<0.?-1.:1.,a=abs(p.x)-W;if(a<-1.2)return vec2(-a-.6,70.);
  vec2 r=vec2(1e3,70.);float z=p.z+s*B*.23,c=floor(z/B),f=z-(c+.5)*B,id=h21(vec2(c,s*3.+7.)),H=city.z*(.55+.75*id),st=.7*h11(id*17.);
  vec3 q=vec3(a-st-4.,p.y-H*.5,f);float d=length(max(abs(q)-vec3(4.,H*.5,B*.5-.12),0.))+min(max(abs(q.x)-4.,max(abs(q.y)-H*.5,abs(q.z)-B*.5+.12)),0.);r.x=d;
  if(city.w<1.5){float y=mod(p.y-1.5,4.2)-2.1,k=floor((p.y-1.5)/4.2),h=h21(vec2(id*50.,k));if(h>.42&&p.y>1.5&&p.y<H){vec3 u=vec3(a-st+.42,y,f-(h-.7)*B*.8);float g=length(max(abs(u)-vec3(.36,h>.75?1.5:.42,.05+.5*step(h,.75)),0.))-.03;if(g<r.x)r=vec2(g,71.);}}
  else if(city.w>2.5){float u=abs(p.y-3.3);float g=length(max(vec2(abs(a-st+.35)-.45,u-.05),0.));g=max(g,abs(f)-B*.42);if(g<r.x)r=vec2(g,72.);}
  float up=a-st-4.6;vec2 b2=vec2(1e3);{float H2=city.z*(1.1+1.1*h11(id*31.+1.));vec3 w=vec3(a-13.,p.y-H2*.5,f);float e=length(max(abs(w)-vec3(3.8,H2*.5,B*.5-.4),0.));if(e<r.x)r=vec2(e,70.);if(e<d)id+=3.;}
  cq=vec3(a-st,p.y,f);cid=id;float edge=B*.5-abs(f)+.25;return vec2(min(r.x,max(edge,.25)),r.y);}
// Bystanders on a jittered grid, only where crowd says: z0..z1, |x| from gap outwards
float pid_;vec3 pq_;
float people(vec3 p){
  if(p.z>crowd.y+1.2)return p.z-crowd.y-.8;if(p.z<crowd.x-1.2)return crowd.x-p.z-.8;if(p.y>2.4)return p.y-2.;
  const float S=.82;vec2 g=p.xz/S,i=floor(g);float r=h21(i+2.);vec2 c=(i+.5)*S;vec2 o=(vec2(h21(i+5.),h21(i+8.))-.5)*.26;float edge=S*.5-max(abs(p.x-c.x),abs(p.z-c.y))+.12;
  if(r>crowd.w||c.y>crowd.y||c.y<crowd.x||abs(c.x)<crowd.z)return max(edge,.12);
  vec3 q=vec3(p.x-c.x-o.x,p.y/(.92+.16*h21(i+11.)),p.z-c.y-o.y);q.x+=.02*sin(T*1.3+r*40.)*q.y;float a=(h21(i+4.)-.5)*.9;q.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*q.xz;
  float d=length(q-vec3(0.,1.62,.01)*1.)-.105;vec3 t=q-vec3(0.,1.2,0.);d=min(d,length(vec3(t.x*.62,t.y*.42,t.z))-.135);t=q;t.x=abs(t.x);float k=clamp((t.y-.05)/.85,0.,1.);d=min(d,length(vec2(t.x-.085,t.z))-mix(.06,.095,k)+max(t.y-.95,0.));
  float arm=h21(i+14.);vec3 A=vec3(.21,1.42,0.),E=arm>.72?vec3(.16,1.58,.26):vec3(.26,.95,.05),ba=E-A,pa=t-A;d=min(d,length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-.045);
  pid_=r*71.+floor(c.x*3.);pq_=q;return min(d*.8,edge);}
float plants(vec3 p){ // ferns or cypress-like trees: veg = kind (1 fern, 2 round tree, 3 pine), clear radius, height, density
  float S=veg.x<1.5?1.35:4.6;vec2 i=floor(p.xz/S);vec2 c=(i+.5)*S;float r=h21(i+1.),edge=S*.5-max(abs(p.x-c.x),abs(p.z-c.y))+.15;if(p.y>veg.z*1.5+4.*hillsH)return p.y-veg.z*1.3-4.*hillsH;if(r>veg.w||(soft>2.5?abs(c.x)*1.3:length(c*vec2(1.3,1.)))<veg.y)return max(edge,.15);
  vec2 o=(vec2(h21(i+3.),h21(i+6.))-.5)*S*.35;vec3 q=vec3(p.x-c.x-o.x,p.y-gh(c),p.z-c.y-o.y);float H=veg.z*(.65+.6*h21(i+9.)),l=length(q.xz),a=atan(q.z,q.x);
  if(veg.x<1.5){float n=7.,f=(fract(a/6.2832*n+r)-.5)*6.2832/n*l;float y=H*(1.7*l/H-1.25*sq(l/H));float w=.17*H*(1.-l/(1.35*H))*(.55+.45*abs(sin(l*22./H)));float d=max(length(vec2(max(abs(f)-w,0.),q.y-y))-.012,l-1.35*H);return min(max(d*.55,-.1),edge);}
  float d=max(l-.09*H*.35,abs(q.y-H*.3)-H*.32);vec3 u=q-vec3(0.,H*.72,0.);float n=vn3(q*2.2+r*9.)*.35+.12*vn3(q*7.);if(veg.x>2.5){d=min(d,max(l-(H-q.y)*.24+.16*sin(q.y*6.)*.5,max(-q.y+H*.12,q.y-H)));}else d=min(d,length(u*vec3(1.,1.15,1.))-H*.36+n*H*.12*2.-.05);return min(d*.75,edge);}
// Closed room: back wall with an optional opening, side walls, ceiling
float walls(vec3 p){float h=max(abs(p.x-win.x)-win.z,abs(p.y-win.y)-win.w),b=p.z+hall.y;if(win.z>0.)b=max(max(b,-h),-(p.z+hall.y+.35));float s=hall.x-abs(p.x);
  if(hall.w>4.5&&hall.w<5.5){float z=mod(p.z,2.6)-1.3;vec2 q=vec2(abs(p.x)-hall.x+1.1,z);float r=.27+.05*smoothstep(.5,.15,min(p.y,hall.z-p.y))-.012*cos(atan(q.y,q.x)*16.);b=min(b,length(q)-r);}
  return min(min(b,s),hall.z-p.y);}
bool skipRoom=false; // the key light of a room comes through its walls
vec3 map(vec3 p){
  vec3 r=vec3(1e3,0.,0.);if(nPrim>0){vec2 q=prims(p);r=vec3(q.x,40.,q.y);}float sv=onPrim;
  if(ground>0){bool in_=hall.x<=0.||p.z>-hall.y-.1||win.z>0.;if(in_){float g=(p.y-gh(p.xz))*(ground==7||ground==8?.6:ground==4?.75:.9);if(g<r.x){r=vec3(g,30.,0.);sv=1.;}}}
  if(city.x>0.){vec2 c=cityD(p);if(c.x*.9<r.x){r=vec3(c.x*.9,c.y,0.);sv=1.;}}
  if(hall.x>0.&&!skipRoom){float w=walls(p);if(w<r.x){r=vec3(w,60.,0.);sv=1.;}}
  if(crowd.w>0.){float c=people(p);if(c<r.x){r=vec3(c,80.,0.);sv=1.;}}
  if(veg.x>0.){float c=plants(p);if(c<r.x){r=vec3(c,81.,0.);sv=1.;}}
  onPrim=sv;return r;}
vec3 normalAt(vec3 p,float e){vec2 k=vec2(1,-1);return normalize(k.xyy*map(p+k.xyy*e).x+k.yyx*map(p+k.yyx*e).x+k.yxy*map(p+k.yxy*e).x+k.xxx*map(p+k.xxx*e).x);}
float shadow(vec3 p,vec3 d,float mx,float k){float s=1.,t=.03;for(int i=0;i<42;i++){float h=map(p+d*t).x;if(onPrim>.5)s=min(s,k*h/t);t+=clamp(h,.02,1.4);if(s<.01||t>mx)break;}s=clamp(s,0.,1.);return s*s*(3.-2.*s);}
float ao(vec3 p,vec3 n){float o=0.,k=1.;for(int i=1;i<6;i++){float h=.05*float(i)*float(i)*.6,d=map(p+n*h).x;if(onPrim>.5)o+=max(h-d,0.)*k;k*=.7;}return clamp(1.-1.9*o,0.,1.);}
vec3 neon(float h){return h<.4?vec3(1.,.08,.52):h<.7?vec3(.06,.85,.8):h<.85?vec3(.25,.95,.45):vec3(.95,.9,.85);}
vec3 sky(vec3 d){
  float y=max(d.y,0.);vec3 c=mix(skyLo,skyHi,pow(smoothstep(-.02,.8,y),.65));
  if(stars>0.){vec3 a=abs(d);vec2 g=(a.z>a.x&&a.z>a.y?d.xy/a.z:a.x>a.y?d.zy/a.x:d.xz/a.y)*46.,i=floor(g);float r=h21(i);vec2 f=fract(g)-.5-(vec2(h21(i+3.),h21(i+7.))-.5)*.7;c+=stars*step(.72,r)*smoothstep(.11*r,.0,length(f))*(.35+.9*sq(h21(i+2.)))*(skyT==2?1.:smoothstep(.03,.3,d.y));}
  if(skyT==2){float n=fbm(d.xy*1.7+d.z+3.),m=fbm(d.yz*2.3+7.);c+=cloudC*sq(smoothstep(.4,.9,n))*.8+cloudD*sq(smoothstep(.45,.9,m))*.7;}
  float s=dot(d,disc.xyz),w=1.-disc.w;if(disc.w<1.){c+=discC*(.30*exp(-(1.-s)/(w*5.))+.10*exp(-(1.-s)/(w*40.)))*(skyT==2?.25:1.);float m=smoothstep(disc.w-w*.05,disc.w+w*.05,s);vec3 dc=discC;if(skyT==2){vec3 e=normalize(d-disc.xyz*s+disc.xyz*sqrt(max(w*2.-(1.-s*s),0.))*1.);float cl_=fbm(e.xy*7.+3.);dc=mix(discC,vec3(.9),smoothstep(.48,.62,cl_))*(.25+.95*smoothstep(-.3,.6,dot(normalize(vec3((d-disc.xyz).xy/sqrt(w*2.),.4)),normalize(vec3(-.6,.5,.4)))));}c=mix(c,dc,m);}
  if(clouds>0.&&d.y>-.05){vec2 q=d.xz/(y+.20);q+=.3*vec2(fbm(q*1.1+T*.01),fbm(q*.9+9.));q.x+=T*.01;float n=fbm(q*vec2(.8,1.2)),e=fbm(q*3.1+5.),k=n*.76+e*.3,l=fbm(q*vec2(.8,1.2)+.13*normalize(sunD.xz+.01))*.76+fbm(q*3.1+5.3)*.3;float a=smoothstep(.62-.34*clouds,.80-.22*clouds,k)*smoothstep(-.03,.10,d.y);float t=clamp(.55+(k-l)*4.5-.7*smoothstep(.6,.95,k),0.,1.);vec3 cc=mix(cloudD,cloudC,t);cc+=discC*.35*pow(max(s,0.),12.)*(1.-a*.6)*step(disc.w,.99999);c=mix(c,mix(cc,skyLo,.6*exp(-y*6.)),a);}
  if(skyT==1){float az=atan(d.x,-d.z);for(int i=0;i<3;i++){float f=float(i),q=az*(13.+7.*f)+f*9.,id=h21(vec2(floor(q),f)),H=(.10+.30*id)*(1.15-.25*f),x=fract(q);float e=step(d.y,H)*step(.05,x);if(e>0.){vec2 g=vec2(x*7.,d.y*(62.-10.*f)),k=floor(g),u=fract(g);float on=step(.70,h21(k+id*50.))*step(.25,u.x)*step(.35,u.y);vec3 b=mix(skyLo,skyHi,.4)*(.35+.25*f);b+=neon(h21(k*.37+id*9.))*on*(.25+.3*f);float sg=step(.90,h21(vec2(floor(d.y*14.),id*70.)))*step(.2,x)*step(x,.85);b+=neon(id)*sg*.7;c=mix(c,b,.9);}}}
  if(hillsH>0.&&skyT!=1&&skyT!=2){float az=atan(d.x,-d.z)*3.;for(int i=0;i<3;i++){float f=float(i),h=.02+.11*vn(vec2(az*(1.1+f*.6)+f*7.,f))*(1.2-.3*f)+.02*vn(vec2(az*7.,f));c=mix(c,mix(mix(gD,fogC,.5),skyLo,.68-.22*f)*(.9+.2*vn(vec2(az*20.,d.y*90.))),smoothstep(.0025,-.0025,d.y-h+.025*f));}}
  return c;}
vec3 brick(vec2 g,vec3 b,float gap){g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g);float m=max(smoothstep(gap,gap*.4,min(f.x,1.-f.x)),smoothstep(gap*2.,gap,min(f.y,1.-f.y)));return mix(b*(.7+.5*h21(floor(g))),vec3(.42,.4,.37),m*.6);}
vec3 facade(vec3 q,float id,vec3 rd,vec3 n,out vec3 emi,out float gls){
  emi=vec3(0);gls=0.;bool fr=q.x<.06;float u=fr?q.z:q.x;
  if(city.w<1.5){vec2 g=vec2(u*1.25,q.y*.95),i=floor(g),f=fract(g);float r=h21(i+id*91.),o=step(.12,f.x)*step(.22,f.y)*step(f.y,.85);vec3 b=vec3(.030,.045,.060)*(.7+.6*h11(id*7.));float lv=h21(vec2(floor(q.y*.95),id*33.));emi=o*step(.63,r)*mix(vec3(.45,.75,.8),neon(h11(r*77.)),step(.86,r))*(.35+.5*h11(r*13.));if(lv>.82&&f.y<.16)emi+=neon(h11(lv*51.))*1.1;if(q.y<3.2){emi+=o*step(.3,r)*neon(h11(id*19.+floor(u*.4)))*.8;}gls=.35*o;return b+.02*o;}
  if(city.w<2.5){vec2 g=vec2(u*.62,q.y*.62),i=floor(g),f=fract(g);float bar=max(step(f.x,.05),step(f.y,.09)),pn=h21(i+id*31.);n=normalize(n+.018*(vec3(h21(i),h21(i+3.),h21(i+5.))-.5));vec3 r=reflect(rd,n);vec3 rf=sky(vec3(r.x,abs(r.y)+.05,r.z));float ot=vn(vec2(r.x*7.+i.x*.02,r.y*5.))*step(r.y,.55);rf=mix(rf,vec3(.16,.21,.24)*(.6+.8*step(.45,fract(r.y*17.)))*skyHi*1.6,.55*step(.45,ot));gls=0.;emi=mix(rf*vec3(.62,.80,.84)*(.80+.2*pn),vec3(.09,.11,.12)*ambC*2.,bar)+(1.-bar)*step(.93,pn)*vec3(.5,.4,.24)*.5;return vec3(.05,.07,.08);}
  vec2 g=vec2(u*.5,q.y*.36),f=fract(g)-.5;vec3 b=brick(vec2(u*3.6,q.y*10.),mix(wallC,wallD,h11(id*5.)),.06);float o=step(max(abs(f.x)*1.0-.20,abs(f.y)-.27),0.),fm=step(max(abs(f.x)-.25,abs(f.y)-.32),0.);if(q.y<.4)o=fm=0.;b=mix(b,vec3(.62,.58,.50),fm);b=mix(b,vec3(.05,.07,.09),o);if(o>0.&&min(abs(f.x),abs(f.y+.05))<.018)b=vec3(.6,.56,.5);gls=.5*o;return b;}
vec3 planks(vec2 p,vec3 b,float w){float g=p.x*w,i=floor(g),z=p.y*.35+h11(i*3.1)*7.;float gr=fbm(vec2(p.y*1.3+i*7.,fract(g)*9.+i));return b*(.55+.75*gr)*(.8+.35*h21(vec2(i,floor(z))))*(1.-.75*smoothstep(.035,.0,min(fract(g),1.-fract(g))))*(1.-.6*smoothstep(.006,.0,abs(fract(z)-.5)));}
vec3 marble(vec3 p,vec3 b){float v=abs(fbm3(p*1.6+fbm3(p*3.))-.5);return b*(.86+.2*fbm3(p*2.5))*(1.-.35*smoothstep(.05,.0,v));}
struct Mt{vec3 alb;vec3 emi;float spec;float gl;float sss;float refl;};
// Surface of whatever was hit; n may be bent by relief
Mt surf(vec3 h,vec3 p,inout vec3 n,vec3 rd,float t){
  Mt m=Mt(vec3(.5),vec3(0),.10,18.,0.,0.);int id=int(h.y+.5);vec3 v=-rd;
  if(id==40){int i=int(h.z+.5),k=int(pC[i].w);vec3 q=plocal(p,i),b=pC[i].rgb;m.alb=b*(.9+.2*fbm3(q*7.));
    if(k==30){float f=fbm3(p*26.);vec3 bb=mix(vec3(dot(b,vec3(.35,.5,.15))),b,.62)*1.12;m.alb=bb*(.88+.2*fbm3(p*9.))*(.95+.1*f);n=normalize(n+.05*(vec3(vn3(p*120.),vn3(p*120.+7.),vn3(p*120.+13.))-.5));m.sss=.55;m.spec=.22;m.gl=22.;}
    else if(k==31){float fl=vn3(q*150.);m.alb=b*(.92+.1*fl);m.spec=1.4;m.gl=160.;m.refl=.35;}
    else if(k==32||k==4){m.alb=b*(.75+.35*fbm3(q*5.));m.spec=1.2;m.gl=60.;m.refl=k==32?.75:.22;}
    else if(k==33){m.alb=b*(.8+.3*vn3(q*40.));m.spec=.16;m.gl=12.;}
    else if(k==16||k==34){vec2 g=abs(n.y)>.7?p.xz:vec2(p.x+p.z,p.y);float w=.5+.25*(sin(g.x*340.)+sin(g.y*340.));m.alb=b*(.72+.46*fbm3(p*5.))*(.96+.05*w);if(k==34)m.alb*=.85+.3*fbm3(p*13.);float fo=fbm3(p*vec3(7.,3.2,7.)+2.);n=normalize(n+.42*(vec3(fo,vn3(p*6.),fbm3(p*vec3(7.,3.2,7.)+9.))-.5));m.spec=.04;m.gl=8.;m.sss=.08;}
    else if(k==35){float r=pS[i].x,a=atan(q.x,q.z),s=vn(vec2(a*30.,q.y/r*.8)),s2=vn(vec2(a*70.,q.y/r*1.4+5.));m.alb=b*(.45+.7*s+.5*s2)+.012;n=normalize(n+.7*vec3(s-.5,.3*(s2-.5),vn(vec2(a*30.+9.,q.y/r*.8))-.5));m.spec=.12;m.gl=14.;}
    else if(k==3||k==10){m.alb=b*(.55+.8*vn3(q*vec3(16.,7.,16.)));m.sss=.15;m.spec=.05;}
    else if(k==17){m.alb=b;m.spec=.0;}
    else if(k==18){m.alb=mix(b,vec3(.62,.42,.1),step(.5,fract(q.y*4.+abs(q.x)*2.)));m.spec=.15;}
    else if(k==22){vec3 d=normalize(q);float r=d.z>0.?length(d.xy):2.,w=atan(d.y,d.x);m.alb=mix(vec3(.80,.77,.73)*(1.-.25*smoothstep(.6,1.,r)),b*(.55+.95*vn(vec2(w*9.,r*5.)))*(.5+1.3*smoothstep(.22,.5,r)),smoothstep(.54,.50,r));m.alb=mix(m.alb,vec3(.006),max(smoothstep(.25,.22,r),.8*smoothstep(.06,.0,abs(r-.53))));m.spec=2.2;m.gl=260.;m.refl=.10;}
    else if(k==21){m.alb=b;m.spec=1.6;m.gl=180.;m.refl=.45;}
    else if(k==6){m.emi=b*1.4;m.alb=vec3(0);}
    else if(k==5||k==20){float g=fbm(vec2(q.y*2.2+h.z*7.,q.x*13.+q.z*11.));m.alb=b*(.55+.85*g);m.spec=.16;m.gl=24.;}
    else if(k==36){m.alb=b*(.7+.5*vn3(q*9.));n=normalize(n+.6*(vec3(vn3(q*16.),vn3(q*16.+5.),vn3(q*16.+9.))-.5));m.spec=1.6;m.gl=30.;m.refl=.3;}
    else if(k==37){m.alb=marble(p*2.,b);m.spec=.5;m.gl=50.;m.sss=.2;m.refl=.05;}
    else if(k==38){m.alb=b*(.75+.4*fbm3(q*12.));m.spec=.45;m.gl=26.;}
    else if(k==8){m.alb=b*(.5+.9*fbm3(p*2.6));n=normalize(n+.5*(vec3(fbm3(p*6.),fbm3(p*6.+4.),fbm3(p*6.+8.))-.5));m.spec=.05;}
    else if(k==9){m.spec=.9;m.gl=90.;m.refl=.10;}
    else if(k==24){float hy=clamp(p.y/16.,0.,1.),st=fbm(vec2(p.z*1.1+p.x*.6+.25*sin(p.y*.5),p.y*.16-T*.35)),s2=vn(vec2(p.z*5.+p.x*2.,p.y*.35-T*.8)),fo=smoothstep(.80,1.02,hy+.28*(st-.5)+.1*(s2-.5));m.alb=mix(vec3(.015,.10,.14),vec3(.05,.42,.44),hy)*(.55+.9*st)*(.85+.3*s2);m.alb=mix(m.alb,vec3(.86,.93,.95),max(fo,.5*smoothstep(.74,.9,st*.6+s2*.45)));m.emi=mix(vec3(.004,.05,.07),vec3(.05,.34,.36),hy)*(.35+.8*st)*(1.-fo);m.spec=.8;m.gl=60.;m.refl=.10;n=normalize(n+vec3(0.,.35*(s2-.5),.7*(st-.5)));}
    else if(k==19){m.sss=.35;m.spec=.2;}
    else if(k==23){m.alb=brick(vec2(q.x*4.,q.y*11.),b,.05);}
    else if(k==13){float u=abs(q.x)>abs(q.z)?q.z:q.x;m.alb=brick(vec2(u*4.,q.y*11.),b,.05);}
    else if(k==12){float u=abs(q.x)>abs(q.z)?q.z:q.x,w=max(pS[i].x,.02);vec2 g=vec2(u/w*2.+20.,q.y/w*1.7+20.),f=fract(g)-.5;float o=smoothstep(.02,.0,max(abs(f.x)-.27,abs(f.y)-.32));m.alb=mix(m.alb,vec3(.06,.09,.12),o);m.refl=.3*o;}
    else if(k==11){vec3 d=normalize(q);float c=fbm3(d*2.3+4.);m.alb=mix(b,mix(vec3(.16,.28,.08),vec3(.4,.3,.14),smoothstep(.52,.66,c)),smoothstep(.46,.5,c));m.alb=mix(m.alb,vec3(.9),.8*smoothstep(.54,.66,fbm3(d*vec3(3.,5.,3.)+9.)));}
    else if(k==39){float w=q.y/max(pS[i].y,.01);m.alb=b*(.7+.5*fbm3(vec3(q.x*3.,q.y*.8,q.z*3.)))*(1.-.45*smoothstep(.93,1.,abs(fract(w*4.)*2.-1.)));m.spec=.2;} // planked barrel: staves and hoops
  }else if(id==30){vec2 g=p.xz*gK;
    if(ground==1){float a=fbm(g*1.7),b=vn(g*vec2(38.,21.)),c=vn(g*vec2(90.,60.));m.alb=mix(gD,gC,smoothstep(.25,.75,a))*(.55+.5*b+.45*c);n=normalize(n+vec3(b-.5,0.,c-.5)*.7);m.sss=.3;m.spec=.02;}
    else if(ground==2){float a=fbm(g*2.2),cr=vn(g*70.);m.alb=gC*(.75+.35*a)*(.8+.35*cr);float pd=smoothstep(.42,.62,fbm(g*.42+2.))*wet;bool walk=city.x>0.&&abs(g.x)>city.x-1.3;if(walk){vec2 f=fract(g*.8);m.alb=gD*(.8+.25*a)*(1.-.5*step(min(f.x,f.y),.02));}else if(gD.x+gD.y>0.&&soft<1.5){float ln=step(abs(g.x),.07)*step(.45,fract(g.y*.16));m.alb=mix(m.alb,vec3(.62,.6,.52),ln*step(.35,cr+a*.5)*.8);}m.refl=mix(.10,.62,pd)*wet;m.spec=.3+wet;m.gl=mix(20.,120.,pd);n=normalize(vec3((vn(g*vec2(9.,3.)+T*.6)-.5)*.05*(1.-pd*.7),1.,(vn(g*vec2(9.,3.)+7.)-.5)*.05));m.alb*=1.-.55*wet;}
    else if(ground==3){m.alb=mix(gD,gC,fbm(g*vec2(.5,1.6)));n=normalize(n+vec3(0,0,.16*cos(p.z*9.+3.*vn(g*.8))));m.spec=.03;}
    else if(ground==4){n=normalAt(p,.012);n=normalize(n+vec3(vn(g*5.+T)-.5,0.,vn(g*5.-T+4.)-.5)*.14);float w=p.y/max(hillsH,.1);m.alb=mix(gD,gC,smoothstep(.0,.35,w));m.refl=.55;m.spec=1.4;m.gl=140.;float fo=smoothstep(.60,.75,fbm(g*2.2+vec2(T*.2,-T*.12))+.5*w);m.alb=mix(m.alb,vec3(.75,.82,.85),fo*.8);m.refl*=1.-fo;}
    else if(ground==5){m.alb=planks(g,gC,3.1);m.spec=.35;m.gl=30.;m.refl=.05;}
    else if(ground==6){vec2 f=fract(g*.62)-.5,i=floor(g*.62);float cc=mod(i.x+i.y,2.);m.alb=marble(p*1.3+i.xyx,mix(gC,gD,cc))*(1.-.5*step(.488,max(abs(f.x),abs(f.y))));m.refl=.16;m.spec=.7;m.gl=80.;}
    else if(ground==7){float a=fbm(g*3.),e=smoothstep(.55,.85,n.y+.25*(vn(g*4.)-.5));m.alb=mix(mix(gD*.7,gC*1.05,a),mix(vec3(.13,.17,.05),vec3(.30,.30,.10),fbm(g*5.)),e*.75*smoothstep(.35,.6,fbm(g*.9+3.)));n=normalize(n+.6*(vec3(fbm(g*8.),.5,fbm(g*8.+5.))-.5));m.spec=.04;}
    else if(ground==8){m.alb=gC*(.65+.5*fbm(g*4.));n=normalize(n+.35*(vec3(vn(g*22.),.5,vn(g*22.+5.))-.5));m.spec=0.;}
    else if(ground==9){float a=fbm(g*1.1);m.alb=gC*(.6+.7*a)*(.85+.25*vn(g*40.));m.alb=mix(m.alb,vec3(.03,.028,.025),.7*smoothstep(.62,.8,fbm(g*.9+7.)));vec2 f=fract(g*.33);m.alb*=1.-.45*step(min(f.x,f.y),.012);m.spec=.15;m.refl=.05*wet;}
    else{float a=fbm(g*1.6),pd=smoothstep(.50,.40,fbm(g*.7+3.))*wet;m.alb=mix(gD,gC,a)*(.7+.5*vn(g*14.));m.alb*=1.-.45*pd;m.refl=.55*pd;m.spec=.2+pd;m.gl=90.;if(pd>.5)n=normalize(vec3(0.,1.,0.)+.03*vec3(vn(g*9.+T)-.5,0.,vn(g*9.-T)-.5));}
  }else if(id==70){vec3 e;float g;vec3 q=cq;m.alb=facade(q,cid,rd,n,e,g);m.emi=e;m.refl=g;m.spec=.2;}
  else if(id==71){float a=h11(cid*77.+floor((p.y-1.5)/4.2)*3.1);vec2 g=vec2(p.z*4.+p.x*4.,p.y*4.);vec2 f=abs(fract(g)-.5);float o=step(.35,h21(floor(g*2.)))*step(max(f.x,f.y),.44);m.emi=neon(a)*(.35+1.3*o)*(.92+.08*sin(T*21.+a*50.));m.alb=vec3(0);}
  else if(id==72){float a=step(.5,fract(p.z*1.4));m.alb=mix(vec3(.72,.68,.6),wallD*1.3,a);}
  else if(id==60){float u=abs(n.x)>.7?p.z:p.x;int w=int(hall.w+.5);bool jb=abs(n.z)<.5&&p.z<-hall.y+.02&&abs(p.x)<hall.x-.05;m.alb=wallC*(.72+.45*fbm(vec2(u,p.y)*1.3))*(.93+.12*vn(vec2(u,p.y)*30.));
    if(n.y<-.7){m.alb=wallD*(.8+.2*vn(p.xz*5.));if(w==4||w==6)m.alb=planks(p.xz,wallD,2.);if(w==3){m.alb*=.6+.6*step(.06,fract(p.z*.7));}}
    else if(w==2)m.alb=brick(vec2(u*3.4,p.y*9.),wallC,.06);else if(w==4)m.alb=planks(vec2(u,p.y),wallC,2.6);
    else if(w==3&&!jb){vec2 g=vec2(u*2.4,p.y*2.1),i=floor(g),f=fract(g)-.5;float r=h21(i+3.),sh=step(.42,f.y+.5-.04)*step(f.y+.5,.10);m.alb*=.55;vec3 tc=r<.3?vec3(.42,.05,.03):r<.5?vec3(.05,.12,.28):r<.7?vec3(.5,.36,.05):r<.85?vec3(.35,.36,.38):vec3(.06,.16,.1);float bx=step(abs(f.x),.18+.24*h21(i+7.))*step(f.y,-.42+.5+.35*(r-.5))*step(-.42,f.y);float tl=step(abs(f.x-.2*(r-.5)),.045+.03*r)*step(abs(f.y),.36);float up=step(1.7,p.y);m.alb=mix(m.alb,tc*(.6+.6*vn(g*9.)),mix(bx,tl,up*step(.35,h21(i+11.))));if(abs(f.y+.46)<.035)m.alb=vec3(.10,.085,.07);}
    else if(w==6&&!jb){vec2 g=vec2(u*9.,p.y*2.2),i=floor(g),f=fract(g);float r=h21(i);vec3 bk=mix(vec3(.30,.06,.04),r<.5?vec3(.10,.16,.12):vec3(.34,.22,.09),h21(i+4.));m.alb=mix(vec3(.02),bk*(.7+.5*vn(g*3.)),step(f.y,.58+.32*r)*step(.05,f.x));m.alb=mix(m.alb,vec3(.55,.4,.14),step(abs(f.y-.42),.02)*step(.05,f.x)*.8);if(f.y>.93||f.y<.03)m.alb=planks(vec2(p.y,u),wallC,1.);}
    else if(w==5){m.alb=marble(p,wallC);m.spec=.4;m.gl=40.;}
    if(jb)m.alb=wallC*.9;}
  else if(id==80){vec3 q=pq_;float r=h11(pid_),r2=h11(pid_+3.3);vec3 cl_=mix(crowdC,vec3(r,h11(pid_+1.),h11(pid_+2.))*.42+.02,soft<.5?.5:.12)*(.5+.8*r2);m.alb=q.y<.92?cl_.bgr*.35+.015:cl_;if(q.y>1.50){m.alb=mix(vec3(.55,.34,.24),vec3(.22,.12,.08),step(.6,r2));if(q.y>1.675+.02*r||q.z<-.03)m.alb=mix(vec3(.03,.02,.015),vec3(.22,.13,.06),step(.7,r));}m.alb*=.8+.3*vn3(p*20.);}
  else if(id==81){float a=vn3(p*3.),b=vn3(p*17.);m.alb=mix(gD,gC,a)*(.45+.95*b)*(veg.x<1.5?vec3(1.05,1.15,.8):vec3(.8,.95,.6));n=normalize(n+.8*(vec3(b,vn3(p*17.+5.),vn3(p*17.+9.))-.5));m.sss=.5;m.spec=.08;}
  return m;}
vec3 light(Mt m,vec3 p,vec3 n,vec3 rd,float t,bool cheap){
  vec3 v=-rd,off=p+n*(.008+.002*t);float o=cheap?1.:ao(p,n),dif=dot(n,sunD);vec3 wrap=mix(vec3(0),vec3(.42,.27,.20),m.sss);vec3 w=clamp((vec3(dif)+wrap)/(1.+wrap),0.,1.);skipRoom=true;float sh=dif>-.5?(cheap?1.:shadow(off,sunD,hall.x>0.?6.:26.,11.)):0.;skipRoom=false;
  float up=.5+.5*n.y;vec3 am=ambC*mix(mix(gC,vec3(.5),.5)*.75,vec3(1.),up);vec3 col=m.alb*(am*(.25+.75*o)+sunC*w*mix(vec3(sh),vec3(1.),m.sss*vec3(.22,.08,.04)));vec3 hv=normalize(sunD+v);col+=sunC*m.spec*pow(max(dot(n,hv),0.),m.gl)*(m.gl+8.)*.022*sh*max(dif,0.);
  skipGlow=true;for(int i=0;i<nL;i++){vec3 L=Lp[i].xyz-p;float dd=length(L);L/=dd;float a=Lp[i].w/(.15+dd*dd)*smoothstep(26.,9.,dd);if(a<.003)continue;float d=dot(n,L);d=max((d+m.sss*.35)/(1.+m.sss*.35),0.);float s=Lc[i].w>0.&&d>0.&&!cheap?shadow(off,L,dd-.15,8.):1.;col+=Lc[i].rgb*a*(m.alb*d*s*(.4+.6*o)+m.spec*pow(max(dot(n,normalize(L+v)),0.),m.gl)*(m.gl+8.)*.016*s);}skipGlow=false;
  float f=pow(1.-max(dot(n,v),0.),4.);col+=f*o*(m.alb*.7+.02+.10*m.spec)*mix(skyLo,skyHi,up)*(hall.x>0.?.35:.9);return col+m.emi;}
vec3 fogged(vec3 c,vec3 rd,float t){float f=1.-exp(-pow(t*fogD,1.3));vec3 fc=hall.x>0.?fogC:mix(fogC,sky(normalize(vec3(rd.x,max(rd.y,.03),rd.z))),.5);return mix(c,fc,clamp(f,0.,1.));}
vec3 mirror(vec3 p,vec3 rd){float t=.05;for(int i=0;i<64;i++){vec3 q=p+rd*t;vec3 h=map(q);if(h.x<.003*t+.002){map(q);vec3 n=normalAt(q,.004*t+.004);map(q);Mt m=surf(h,q,n,rd,t);return fogged(light(m,q,n,rd,t,true),rd,t);}t+=max(h.x,.01);if(t>70.)break;}return hall.x>0.?fogC:sky(rd);}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y-vec2(0,shift);vec3 rd=normalize(camM*vec3(uv,focal)),ro=camP,p,n=vec3(0,0,1),col;float t=.03,far=hall.x>0.&&win.z<=0.?70.:150.;vec3 h=vec3(0);bool hit=false;
  for(int i=0;i<200;i++){p=ro+rd*t;h=map(p);if(h.x<.0006*t+.0003){hit=true;break;}t+=h.x*.9;if(t>far)break;}
  if(!hit&&t<far&&h.x<.02*t)hit=true;
  if(hit){p=ro+rd*t;n=normalAt(p,.0009*t+.0006);map(p);Mt m=surf(h,p,n,rd,t);col=light(m,p,n,rd,t,false);
    if(m.refl>.01){vec3 r=reflect(rd,n);if(int(h.y+.5)==30)r.y=abs(r.y);float fr=m.refl+(1.-m.refl)*pow(1.-max(dot(n,-rd),0.),5.)*min(1.,m.refl*3.);col=mix(col,mirror(p+n*(.01+.002*t),r)*(int(h.y+.5)==40&&int(pC[int(h.z+.5)].w)==32?pC[int(h.z+.5)].rgb*1.15:vec3(1)),clamp(fr,0.,.9));}
    col=fogged(col,rd,t);
  }else{col=sky(rd);t=far;}
  for(int i=0;i<nL;i++){vec3 L=Lp[i].xyz-ro;float b=dot(L,rd);if(Lc[i].w<0.||b<0.||b>t+.4)continue;float d2=max(dot(L,L)-b*b,0.);col+=Lc[i].rgb*Lp[i].w*(.006/(.02+d2)+.004/(.4+d2));}
  if(any(isnan(col))||any(isinf(col)))col=fogC;oCol=vec4(max(col,0.),0.);oGeo=vec4(n.xy*.5+.5,t,1.);
}`;
})(typeof window !== 'undefined' ? window : globalThis);
