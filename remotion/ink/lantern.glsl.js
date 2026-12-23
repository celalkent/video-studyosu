// World of the lantern-doll look: miniature night sets lit by point lights (lanterns, windows, fire), no ink lines.
// Shares the primitives of world.glsl.js; writes colour and depth, the depth drives the miniature focus blur.
(function (root) {
  root.INK_LANTERN = root.INK_COMMON + `
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oGeo;
uniform vec2 R; uniform float T, focal; uniform vec3 camP; uniform mat3 camM;
uniform vec3 sunD, sunC, skyLo, skyHi, fogC, ambC, wallC, floorC, houseC, roofC, discC; uniform vec3 cloudC; uniform float leaves, clouds, dust; uniform float scroll, fogD, stars, snow, lit, storm, hills; uniform vec4 disc; // disc: moon or sun, direction and cosine of its radius
uniform int ground, room, wallT, nL; uniform vec4 win; uniform vec2 vill, trees; uniform vec4 Lp[8], Lc[8]; // ground: 0 none 1 hills 2 sea 3 flat; vill, trees: z where they start, 0/1; Lc.w: casts shadows
uniform int nPrim,nGrp; uniform vec4 pA[120],pQ[120],pS[120],pC[120],pK[120],gB[14],gR[14];
` + root.INK_PRIMS + `
const vec2 CS=vec2(3.3,3.7);
float slope(float z){return vill.y>0.?max(vill.x-z,0.)*.17:0.;}
float wave(vec2 p){float h=0.;p+=.4*vec2(vn(p*.4+T*.2),vn(p*.4-T*.2+9.));h+=.3*(1.-abs(sin(dot(p,vec2(.42,.3))+T*.7)))+.17*(1.-abs(sin(dot(p,vec2(-.6,.8))+T*.95)))+.08*sin(dot(p,vec2(-2.1,1.5))+T*1.7)+.05*vn(p*2.6+T*.6);return (h-.3)*storm;}
float gh(vec2 p){
  if(ground==2)return wave(p);float h=slope(p.y);if(ground==3)return h;
  float d=length(p*vec2(.8,1.)-vec2(0.,-1.)),f=smoothstep(3.,16.,d);return h+f*(2.2*vn(p*.12+4.)-.7)*hills+.09*vn(p*.8)+.025*vn(p*3.)-.07;
}
// Gabled houses on a grid: distance, material (50 wall, 51 roof, 52 snow, 53 chimney), local point in hq, house number in hid
vec3 hq;float hid,hh_;
vec2 village(vec3 p){
  if(p.z>vill.x+1.5)return vec2(p.z-vill.x-1.,50.);float top=p.y-slope(p.z)-4.3;if(top>0.)return vec2(top+.5,50.);
  float row=floor(p.z/CS.y);vec2 q=p.xz;q.x+=mod(row,2.)*CS.x*.5;vec2 c=floor(q/CS),f=q-(c+.5)*CS;float edge=min(CS.x*.5-abs(f.x),CS.y*.5-abs(f.y))+.22;if((c.y+.5)*CS.y>vill.x-1.6)return vec2(max(edge,.22),50.);
  float r=h21(c+7.),r2=h21(c+19.),h=1.15+1.*r,a=(r2-.5)*.45;vec3 l=vec3(f.x-.25*(r2-.5),p.y-slope((c.y+.5)*CS.y)+.15,f.y);if(l.y>h+2.)return vec2(min(l.y-h-1.4,edge),50.);l.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*l.xz;
  vec2 u=vec2(abs(l.x),l.y-h);const vec2 n=vec2(.6862,.7274);
  float body=max(max(abs(l.x)-.92,abs(l.z)-.95),max(dot(u-vec2(0.,.95),n)+.04,-l.y));
  vec2 A=vec2(0.,.97),B=vec2(1.2,-.16),ba=B-A,pa=u-A;float s=clamp(dot(pa,ba)/dot(ba,ba),0.,1.),sg=length(pa-ba*s),z=abs(l.z)-1.1;float roof=max(sg-.055,z);
  vec2 res=vec2(body,50.);if(roof<res.x)res=vec2(roof,51.);
  if(snow>0.){vec2 pb=pa-n*.085;float k=clamp(dot(pb,ba)/dot(ba,ba),0.,1.),sn=max(length(pb-ba*k)-.055-.03*vn(vec2(l.z*3.,k*5.)+c),z+.03);if(sn<res.x)res=vec2(sn,52.);}
  float ch=max(max(abs(l.x-.45)-.12,abs(l.z-.1)-.12),abs(l.y-h-.85)-.35);if(ch<res.x)res=vec2(ch,53.);
  hq=l;hid=r*13.+r2*7.;hh_=h;return vec2(min(res.x,edge),res.y);
}
float pines(vec3 p){
  p.x-=scroll;
  if(p.z>trees.x+1.5)return p.z-trees.x-1.;float top=p.y-6.5;if(top>0.)return top+.5;
  vec2 c=floor(p.xz/2.6),f=p.xz-(c+.5)*2.6;float r=h21(c+3.),edge=1.3-max(abs(f.x),abs(f.y))+.2;if(r<.34||(c.y+.5)*2.6>trees.x)return max(edge,.2);
  f-=(vec2(h21(c+5.),h21(c+8.))-.5)*.8;float H=1.7+1.6*h21(c+11.),y=p.y-gh((c+.5)*2.6),l=length(f),d=max(l-.09,y-.6);
  for(int i=0;i<4;i++){float b=.35+float(i)*H*.2,w=(.75-.15*float(i))*(.75+.12*H),hh=H*.36;d=min(d,max(dot(vec2(l,y-b-hh),normalize(vec2(hh,w))),b-y+.06*sin(atan(f.y,f.x)*7.+r*20.)));}
  return min(d*.8,edge);
}
// Interior: back wall with one opening (win: centre x,y, half size); room 2 is a long hall with tall windows on the right
float walls(vec3 p){
  float d;if(room==2){d=max(p.z+13.,p.x-2.4);float z=mod(p.z,2.1)-1.05,h=max(abs(z)-.5,abs(p.y-2.5)-1.45);d=min(d,max(max(2.2-p.x,p.x-2.28),-h));d=min(d,p.x+2.9);float bar=min(length(vec2(abs(z)-.17,p.x-2.24))-.022,length(vec2(mod(p.y,.62)-.31,p.x-2.24))-.022);d=min(d,max(bar,h));return d;}
  d=max(p.z+2.4,-(p.z+2.65));float h=max(abs(p.x-win.x)-win.z,abs(p.y-win.y)-win.w);d=max(p.z+2.4,-h);d=max(d,-(p.z+2.62));return min(d,min(p.x+3.1,3.1-p.x));
}
vec3 map(vec3 p){ // distance, material, primitive
  vec3 r=vec3(1e3,0.,0.);if(nPrim>0){vec2 q=prims(p);r=vec3(q.x,40.,q.y);}
  if(room>0){float w=walls(p);if(w<r.x)r=vec3(w,60.,0.);if((room==2||p.z>-2.6)){float fl=room==2?max(p.y,p.x-2.4):p.y;if(fl<r.x)r=vec3(fl,61.,0.);}}
  if(ground>0&&(room==0||(room==1&&p.z<-2.5))){float g=(p.y-gh(p.xz))*(ground==2?.6:.75);if(g<r.x)r=vec3(g,ground==2?1.:30.,0.);if(vill.y>0.){vec2 v=village(p);if(v.x*.85<r.x)r=vec3(v.x*.85,v.y,0.);}if(trees.y>0.){float v=pines(p);if(v*.8<r.x)r=vec3(v*.8,54.,0.);}}
  return r;
}
vec3 normalAt(vec3 p,float e){vec2 k=vec2(1,-1);return normalize(k.xyy*map(p+k.xyy*e).x+k.yyx*map(p+k.yyx*e).x+k.yxy*map(p+k.yxy*e).x+k.xxx*map(p+k.xxx*e).x);}
float shadow(vec3 p,vec3 d,float mx,float k){float s=1.,t=.04;for(int i=0;i<30;i++){float h=map(p+d*t).x;s=min(s,k*h/t);t+=clamp(h,.03,.9);if(s<.01||t>mx)break;}s=clamp(s,0.,1.);return s*s*(3.-2.*s);}
float ao(vec3 p,vec3 n){float o=0.,k=1.;for(int i=1;i<5;i++){float h=.09*float(i);o+=(h-map(p+n*h).x)*k;k*=.72;}return clamp(1.-1.5*o,0.,1.);}
vec3 sky(vec3 d){
  float y=max(d.y,0.);vec3 c=mix(skyLo,skyHi,pow(smoothstep(-.02,.62,y),.7));float n=fbm(vec2(d.x*2.4,d.y*5.)+T*.012);c*=.86+.3*n;
  if(clouds>0.){vec2 q=d.xz/(max(d.y,0.)+.22);float k=fbm(q*vec2(.9,2.1)+vec2(T*.01,3.));c=mix(c,cloudC*(.45+.9*smoothstep(.45,.8,k)),clouds*smoothstep(.4,.66,k)*smoothstep(.0,.1,d.y));}
  float s=dot(d,disc.xyz),w=1.-disc.w;c+=discC*(.28*exp(-(1.-s)/(w*5.))+.12*exp(-(1.-s)/(w*26.)))*(stars>0.?1.:.4);float m=smoothstep(disc.w-w*.06,disc.w+w*.04,s);c=mix(c,discC*(1.02+.16*(fbm(d.xy*26.)-.5)),m);
  if(stars>0.){vec2 g=d.xy/(1.05+d.z*.3)*34.;vec2 i=floor(g);float r=h21(i);vec2 f=fract(g)-.5-(vec2(h21(i+3.),h21(i+7.))-.5)*.7;c+=stars*(1.-m)*step(.8,r)*smoothstep(.1*r,.0,length(f))*(.55+.45*sin(T*2.+r*60.))*smoothstep(.03,.25,d.y);}
  if(hills>0.&&ground!=2){float az=atan(d.x,-d.z)*3.;for(int i=0;i<3;i++){float fi=float(i),h=.035+.13*vn(vec2(az*(1.1+fi*.5)+fi*7.,fi))*(1.2-.3*fi)+.012*vn(vec2(az*9.,fi));c=mix(c,mix(skyLo*(.95-.2*fi),fogC*.55,.25+.2*fi),smoothstep(.003,-.003,d.y-h+.03*fi)*.9);}}
  return c;
}
vec3 fallen(vec3 c,vec2 p){ // autumn leaves lying about
  for(int k=0;k<2;k++){vec2 g=p*(3.1+1.3*float(k))+float(k)*5.3,i=floor(g);float r=h21(i+9.);if(r>leaves)continue;vec2 f=g-i-.5-(vec2(h21(i),h21(i+3.))-.5)*.35;float a=r*90.;f=mat2(cos(a),sin(a),-sin(a),cos(a))*f;f.y+=.25*f.x*f.x;float x=clamp(f.x/.34,-1.,1.),e=.15*(1.-x*x)*(1.-.35*x)*(.88+.12*sin(f.x*70.)),l=abs(f.y);float m=smoothstep(e,e-.018,l)*step(abs(f.x),.34);
    c*=1.-.35*smoothstep(e+.07,e,l)*step(abs(f.x),.36);c=mix(c,mix(vec3(.5,.14,.04),vec3(.66,.38,.08),h21(i+5.))*(.6+.5*vn(p*30.))*(1.-.45*smoothstep(.012,.0,l))*(.85+.25*step(0.,f.y)),m);}
  return c;}
vec3 mott(vec3 c,vec3 p,float k){float n=fbm3(p*2.1),m=fbm3(p*7.+3.);return c*(1.-k*.5+k*smoothstep(.2,.8,n))*(.9+.2*m);} // cloudy hand-painted surface
vec3 wood(vec3 q,vec3 b,float id){float g=fbm(vec2(q.y*1.6+id*7.,q.x*15.+q.z*13.));return b*(.55+.8*g)*(.9+.2*h11(id*3.7+1.));}

void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;vec3 rd=normalize(camM*vec3(uv,focal)),ro=camP,p,n=vec3(0,0,1),col;float t=.05,far=room>0?60.:95.;vec3 h=vec3(0);bool hit=false;
  for(int i=0;i<170;i++){p=ro+rd*t;h=map(p);if(h.x<.0008*t+.0004){hit=true;break;}t+=h.x*.92;if(t>far)break;}
  if(!hit&&t<far&&h.x<.02*t)hit=true;
  if(hit){
    p=ro+rd*t;map(p);vec3 lq=hq;float hi=hid,hH=hh_;n=normalAt(p,.0011*t+.0008);vec3 v=-rd,alb=vec3(.5),emi=vec3(0);float spec=.08,gl=14.,sss=0.;int id=int(h.y+.5);
    if(id==40){int i=int(h.z+.5),m=int(pC[i].w);vec3 q=plocal(p,i),b=pC[i].rgb;alb=mott(b,q,.35);
      if(m==15){float y=q.y/pS[i].y,rb=.5+.5*cos(y*24.);alb=vec3(1.,.9,.72)*(.93+.1*fbm3(q*9.));float f=max(dot(n,v),0.);emi=b*vec3(1.,.8,.52)*(.42+.3*f)*(1.-.17*y)*(1.-.2*rb);sss=.4;}
      else if(m==16){alb=b*(.62+.6*fbm3(q*3.+1.))*(.88+.24*vn3(q*46.));sss=.15;spec=.03;}
      else if(m==17){alb=b;spec=.22;gl=60.;}
      else if(m==19){alb=b*(.72+.5*fbm3(q*6.));n=normalize(n+.13*(vec3(vn3(q*38.),vn3(q*38.+7.),vn3(q*38.+13.))-.5));alb=mix(alb,vec3(.5,.38,.3),dust*.75*smoothstep(.3,.95,n.y)*smoothstep(.34,.6,fbm3(q*8.+2.)));spec=.2;gl=16.;sss=.35;}
      else if(m==20){float y=q.y*5.4,f=fract(y),w=floor(y);alb=b*(.72+.4*vn(vec2(q.x*2.,w*7.)));alb=mix(alb,vec3(.16,.12,.1),smoothstep(.57,.63,fbm(vec2(q.x*3.4+w*5.,q.y*10.))));alb*=mix(.3,1.,smoothstep(.0,.14,1.-f))*(.86+.14*f);n=normalize(n-vec3(0,.2,0));}
      else if(m==22){vec3 d=normalize(q);float r=d.z>0.?length(d.xy):2.;float w=atan(d.y,d.x);alb=mix(vec3(.88,.85,.8),b*(.7+.7*vn(vec2(w*7.,r*3.)))*(.6+1.1*smoothstep(.3,.5,r)),smoothstep(.55,.52,r));alb=mix(alb,vec3(.01),max(smoothstep(.34,.31,r),.75*smoothstep(.06,.0,abs(r-.535))));spec=1.5;gl=110.;}
      else if(m==21){alb=b;spec=1.7;gl=110.;}
      else if(m==8&&leaves>0.){alb=b*(.55+.75*fbm3(p*3.))*(.85+.3*vn3(p*30.));if(n.y>.8)alb=fallen(alb,p.xz);}
      else if(m==4){alb=b*(.6+.6*fbm3(q*4.));spec=1.1;gl=34.;}
      else if(m==5){alb=wood(q,b,h.z);spec=.12;}
      else if(m==6){emi=b*1.35*(.94+.06*sin(T*13.+h.z));if(int(pA[i].w)==8)emi=mix(vec3(1.5,1.1,.55),vec3(1.35,.62,.16),smoothstep(.15,.95,q.y/pS[i].y))*(1.05+.08*sin(T*17.+h.z));alb=vec3(0);}
      else if(m==8){alb=b*(.5+.85*fbm3(p*3.));}
      else if(m==3||m==10){alb*=.7+.6*vn(vec2(atan(q.x,q.z)*14.,q.y*3.));}
      else if(m==9){spec=.6;gl=40.;}
      else if(m==7){vec3 d=normalize(q);float r=length(d.xy);alb=d.z>0.&&r<.62?mix(b,vec3(.02),step(length(d.xy*vec2(2.,1.)),.46)):vec3(.93,.88,.76);spec=.9;gl=60.;}
      else if(m==11){vec3 d=normalize(q);float c=fbm3(d*2.3+4.);alb=mix(b,mix(vec3(.3,.5,.16),vec3(.72,.58,.3),smoothstep(.52,.66,c)),smoothstep(.46,.5,c));alb=mix(alb,vec3(1.),.7*smoothstep(.54,.66,fbm3(d*vec3(3.,5.,3.)+9.)));}
      else if(m==12){float u=abs(q.x)>abs(q.z)?q.z:q.x,w=max(pS[i].x,.02);vec2 g=vec2(u/w*2.+20.,q.y/w*1.7+20.),f=fract(g)-.5;float o=smoothstep(.02,.0,max(abs(f.x)-.27,abs(f.y)-.32)),on=step(.4,h21(floor(g)));alb=mix(alb,vec3(.1,.13,.2),o);emi=vec3(1.1,.72,.3)*on*o;}
      else if(m==13){float u=abs(q.x)>abs(q.z)?q.z:q.x,w=max(max(pS[i].x,pS[i].y),.02);vec2 g=vec2(u/w*3.5,q.y/w*7.);g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g);alb*=(.7+.5*h21(floor(g)))*(1.-.55*max(smoothstep(.07,.02,f.x),smoothstep(.12,.04,f.y)));}
      else if(m==18){vec2 g=floor(q.xz*vec2(3.2,2.7)+.5);float r=h21(g+3.);alb=(r<.25?vec3(.45,.08,.12):r<.5?vec3(.08,.3,.42):r<.75?vec3(.5,.36,.08):vec3(.1,.3,.24))*(.65+.6*fbm3(q*4.));vec2 f=abs(fract(q.xz*vec2(3.2,2.7)+.5)-.5);alb*=1.-.4*smoothstep(.46,.49,max(f.x,f.y));}
    }else if(id==30){alb=mott(floorC,p,.4);if(leaves>0.){alb*=.7+.6*vn(p.xz*16.);alb=fallen(alb,p.xz);}else if(ground==3){vec2 g=p.xz*1.5;g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g);alb*=mix(1.,.8+.3*h21(floor(g)),1.-snow)*(1.-.5*(1.-snow)*smoothstep(.06,.02,min(min(f.x,1.-f.x),min(f.y,1.-f.y))));}spec=snow*.12;if(snow>0.)emi+=ambC*step(.988,h21(floor(p.xz*36.)))*exp(-t*.2)*.8;}
    else if(id==1){float w=(p.y/max(storm,.1))+.3;alb=mix(floorC*.5,floorC*1.5,smoothstep(-.1,.5,w));vec3 rf=reflect(rd,n);rf.y=abs(rf.y);float fr=pow(1.-max(dot(n,v),0.),4.);emi=sky(rf)*(fr*.75+.06);emi+=vec3(.7,.85,.9)*(ambC*1.6+.02)*smoothstep(.62,.76,fbm(p.xz*2.6+vec2(T*.2,-T*.15))+.25*w);spec=1.2;gl=70.;}
    else if(id==50){alb=mott(houseC*(.75+.5*h11(hi)),p,.7);vec3 a=abs(lq);bool fz=a.z>.93;float u=fz?lq.x:lq.z;vec2 w=vec2(abs(u)-.44,mod(lq.y-.15,.82)-.42);float o=step(max(abs(w.x)-.15,abs(w.y)-.19),0.),fr=step(max(abs(w.x)-.2,abs(w.y)-.24),0.),lv=floor((lq.y-.15)/.82);if(lq.y>hH+.05||lq.y<.2){o=0.;fr=0.;}
      float beam=step(abs(u),.035)*step(.95,lq.y)+step(abs(lq.y-1.02),.035)+step(abs(abs(u)-.86),.05)+step(abs(lq.y-hH),.045);alb=mix(alb,roofC*.6,min(beam,1.));alb=mix(alb,roofC*.75,fr);
      if(fz&&abs(u)<.17&&lq.y<.66){alb=roofC*.5;o=0.;}float on=step(1.-lit,h11(hi*1.7+lv*3.1+step(0.,u)*5.3+(fz?0.:9.)));alb=mix(alb,vec3(.06,.08,.13),o);emi=o*on*vec3(1.25,.8,.36);if(o>0.&&min(abs(w.x),abs(w.y))<.018)emi*=.15;}
    else if(id==51){alb=mott(roofC,p,.5);float s=fract(lq.z*4.);alb*=.8+.3*smoothstep(.0,.2,s);}
    else if(id==52)alb=vec3(.8,.87,.98);
    else if(id==53){alb=mott(houseC*vec3(1.1,.8,.7),p,.5);if(snow>0.&&n.y>.6)alb=vec3(.8,.87,.98);}
    else if(id==54){alb=mott(vec3(.07,.16,.15),p,.5);if(snow>0.)alb=mix(alb,vec3(.72,.82,.95),smoothstep(.25,.6,n.y+.3*vn3(p*5.)));}
    else if(id==60){float u=abs(n.x)>.7?p.z:p.x;alb=mott(wallC,p,.75);bool jamb=abs(n.z)<.5&&p.z<-2.4&&room==1;
      if(!jamb&&wallT==1){vec2 g=vec2(u*1.9,p.y*4.2);g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g);float r=min(min(f.x,1.-f.x)*.5,min(f.y,1.-f.y)*.24);alb*=(.55+.75*h21(floor(g)))*mix(.22,1.,smoothstep(.012,.05,r));n=normalize(n+.35*vec3((smoothstep(.12,.0,1.-f.x)-smoothstep(.12,.0,f.x))*step(.7,abs(n.z)),smoothstep(.2,.0,1.-f.y)-smoothstep(.2,.0,f.y),0.));}
      if(wallT==2&&p.y<1.95&&!jamb){vec2 g=vec2(u,p.y)*3.1,f=fract(g);float r=min(min(f.x,1.-f.x),min(f.y,1.-f.y));alb=mix(vec3(.2,.17,.14),vec3(.07,.38,.37)*(.7+.6*h21(floor(g))),smoothstep(.025,.05,r));spec=.7;gl=30.;}
      if(wallT==3&&!jamb){float g=u*2.4;alb=wood(vec3(fract(g),p.y,0.),wallC*1.4,floor(g))*(1.-.6*smoothstep(.06,.02,min(fract(g),1.-fract(g))));}}
    else if(id==61){vec2 g=room==2?p.xz*1.15:vec2(p.x*2.2,p.z*.35);if(room==2){vec2 f=fract(g);alb=mott(floorC,p,.5)*(.75+.4*h21(floor(g)))*(1.-.6*smoothstep(.03,.012,min(min(f.x,1.-f.x),min(f.y,1.-f.y))));spec=.5;gl=26.;}else{alb=wood(vec3(fract(g.x),p.z,0.),floorC*1.3,floor(g.x))*(1.-.6*smoothstep(.05,.015,min(fract(g.x),1.-fract(g.x))));spec=.15;}}
    float o=ao(p,n),dif=dot(n,sunD);vec3 off=p+n*(.012+.002*t);float w=max(mix(dif,dif*.5+.5,sss*.7),0.),sh=w>0.?shadow(off,sunD,room>0?9.:16.,9.):0.;
    col=alb*(ambC*(.62+.38*n.y)*(.3+.7*o)*1.5+sunC*w*mix(sh,1.,sss*.25));col+=sunC*spec*pow(max(dot(n,normalize(sunD+v)),0.),gl)*sh;
    skipGlow=true;for(int i=0;i<nL;i++){vec3 L=Lp[i].xyz-p;float dd=length(L);L/=dd;float a=Lp[i].w/(.12+dd*dd)*smoothstep(12.,5.,dd);if(a<.004)continue;float d=dot(n,L);d=max(mix(d,d*.55+.45,max(sss,.12)),0.);float s=Lc[i].w>0.&&d>0.?shadow(off,L,dd-.12,7.):1.;col+=Lc[i].rgb*a*(alb*d*mix(s,1.,.1)*(.45+.55*o)+spec*.6*pow(max(dot(n,normalize(L+v)),0.),gl)*s);}skipGlow=false;
    float rm=pow(1.-max(dot(n,v),0.),3.);col+=rm*o*alb*mix(skyLo,sunC,.5)*.6;col+=emi;
    float f=1.-exp(-pow(t*fogD,1.3));vec3 fc=mix(fogC,sky(normalize(vec3(rd.x,max(rd.y,.03),rd.z))),room>0?0.:.5);col=mix(col,fc,clamp(f,0.,1.));
  }else{col=sky(rd);t=far;}
  for(int i=0;i<nL;i++){vec3 L=Lp[i].xyz-ro;float b=dot(L,rd);if(Lc[i].w<0.||b<0.||b>t+.4)continue;float d2=max(dot(L,L)-b*b,0.);col+=Lc[i].rgb*Lp[i].w*(.011/(.02+d2)+.006/(.3+d2));}
  if(any(isnan(col))||any(isinf(col)))col=fogC;oCol=vec4(max(col,0.),0.);oGeo=vec4(n.xy*.5+.5,t,1.);
}`;
  // Thin-lens gather: sharp at the focus distance, soft bokeh in front and behind; also smooths edges
  root.INK_DOF = root.INK_COMMON + `out vec4 o;uniform sampler2D A,G;uniform vec2 R;uniform float focus,dof;
float coc(float z){return clamp(abs(1./focus-1./z)*dof,.55,17.);}
void main(){vec2 u=gl_FragCoord.xy/R;float z=texture(G,u).z,c=coc(z);vec3 s=min(texture(A,u).rgb,vec3(4)),w=vec3(1);float mx=c;for(int i=0;i<4;i++){float a=float(i)*1.571+.4;mx=max(mx,coc(texture(G,u+vec2(cos(a),sin(a))*11./R).z));}
  float j=h21(gl_FragCoord.xy)*6.28;const int N=44;for(int i=0;i<N;i++){float r=sqrt((float(i)+.5)/float(N)),a=float(i)*2.39996+j*step(3.,mx);vec2 q=u+vec2(cos(a),sin(a))*r*mx/R;float zz=texture(G,q).z,cc=coc(zz);if(zz>z)cc=min(cc,c);float k=smoothstep(r*mx-.7,r*mx+.3,cc);vec3 g=min(texture(A,q).rgb,vec3(4));k*=1.+1.6*smoothstep(.7,1.6,max(g.r,g.g))*step(3.,cc);s+=g*k;w+=k;}
  o=vec4(s/w,0.);}`;
})(typeof window !== 'undefined' ? window : globalThis);
