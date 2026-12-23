// Hand-drawn anime world: two-tone cel shading with a rim of sky light, painted clouds, rolling grass, street. Ink lines come from
// the shared line pass (engine.js), so this shader writes colour (alpha: ready-made ink) and geometry (normal, depth, part id).
// Used by the duel look (duel.js) and other anime looks. Primitives are shared with world.glsl.js.
(function (root) {
  root.INK_ANIME = root.INK_COMMON + `
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oGeo;
uniform vec2 R; uniform float T, focal; uniform vec3 camP; uniform mat3 camM;
uniform vec3 sunD, sunC, shadeC, rimC, skyLo, skyHi, cloudC, cloudD, fogC, hillC, groundC, groundD;
uniform float fogD, clouds, wind, rain, grassH, bolt, mode, roofY, shift, cut; uniform int ground, hills; // ground: 0 none 1 grass 2 street 3 snow or sand 4 water 5 room floor 6 polished tiles
uniform vec4 disc, road, marks[6]; uniform vec3 discC, wallC; // marks: x, z, radius, amount of pressed or burnt ground
uniform int nPrim,nGrp; uniform vec4 pA[120],pQ[120],pS[120],pC[120],pK[120],gB[14],gR[14];
` + root.INK_PRIMS + `
float gh(vec2 p){if(ground==4)return .10*sin(p.x*1.1+T*1.3+2.*vn(p*.5))+.07*sin(p.y*1.7-T*1.1);if(ground==1||ground==3){float h=.5*(vn(p*.11)-.5)+(ground==3?.10*vn(p*.7+3.):0.);float a=0.;for(int i=0;i<6;i++)if(marks[i].w>0.){float d=length(p-marks[i].xy)/marks[i].z;a+=marks[i].w*.16*(smoothstep(1.,.75,d)-.9*smoothstep(1.35,1.,d)*smoothstep(.75,1.,d));}return h*smoothstep(4.,16.,length(p))-a*.8;}return 0.;}
vec3 map(vec3 p){vec3 r=vec3(1e3,0,0);if(nPrim>0){vec2 q=prims(p);r=vec3(q.x,40.,q.y);}if(ground>0){float g=(p.y-gh(p.xz))*(ground==2||ground==5?1.:.85);if(g<r.x)r=vec3(g,30.,0.);}
  if(ground==5){float w=p.z+wallC.x*0.+4.2;if(w<r.x)r=vec3(w,31.,0.);}return r;}
vec3 normalAt(vec3 p,float e){vec2 k=vec2(1,-1);return normalize(k.xyy*map(p+k.xyy*e).x+k.yyx*map(p+k.yyx*e).x+k.yxy*map(p+k.yxy*e).x+k.xxx*map(p+k.xxx*e).x);}
// Hard-edged on purpose: far groups answer with their bounding sphere, which would paint false half-shadows
float shadow(vec3 p,vec3 d,float mx){float s=1.,t=.05;for(int i=0;i<60;i++){float h=map(p+d*t).x;if(h<.0015)s=0.;t+=clamp(h,.012,.9);if(s<.01||t>mx||(roofY>0.&&p.y+d.y*t>roofY))break;}return clamp(s,0.,1.);}
float ao(vec3 p,vec3 n){float o=0.,k=1.;for(int i=1;i<5;i++){float h=.08*float(i);o+=(h-map(p+n*h).x)*k;k*=.7;}return clamp(1.-1.7*o,0.,1.);}
// Clouds painted in flat tones: a lit edge, a body and a dark belly
vec3 sky(vec3 d){
  float y=max(d.y,0.);vec3 c=mix(skyLo,skyHi,pow(smoothstep(-.02,.75,y),.75));
  float s=dot(d,disc.xyz);if(disc.w<1.){float w=1.-disc.w;c+=discC*(.35*exp(-(1.-s)/(w*7.)));c=mix(c,discC,smoothstep(disc.w-w*.08,disc.w,s));}
  vec2 q=vec2(d.x,d.z<0.?-d.z:d.z+2.)/(y+.24);q+=.35*vec2(fbm(q*1.3+T*.02),fbm(q*1.1+9.));q.x+=T*.035*wind;
  float n=fbm(q*vec2(1.15,1.9)),m=fbm(q*vec2(2.7,4.6)+4.),k=n*.72+m*.36,l=fbm(q*vec2(1.15,1.9)+vec2(.10,.16))*.72+fbm(q*vec2(2.7,4.6)+4.15)*.36;
  float a=smoothstep(.60-.34*clouds,.73-.30*clouds,k)*smoothstep(-.01,.05,d.y);float t=smoothstep(.0,.045,k-l+.012)+.45*smoothstep(.02,.09,k-l);
  vec3 cc=mix(cloudD,cloudC,clamp(t*.75+.18*m,0.,1.));cc=mix(cc,cloudD*.8,smoothstep(.62,.86,k)*.55);c=mix(c,mix(cc,skyLo,.55*exp(-y*7.)),a);
  if(bolt>0.){float x=d.x/max(.2,abs(d.z)),b=0.;float bx=.24*(h11(floor(T*3.))-.5)+.22*(vn(vec2(y*9.,floor(T*3.)))-.5)+.07*(vn(vec2(y*31.,3.))-.5);b=smoothstep(.012,.0,abs(x-bx))*step(.02,y);c+=bolt*(vec3(.8,.9,1.)*b*3.+cloudC*.35*smoothstep(.8,.0,abs(x-bx)));}
  if(hills>0){float az=atan(d.x,-d.z)*2.6;for(int i=0;i<3;i++){float f=float(i),h=(.105-.03*f)*(.35+1.1*vn(vec2(az*(1.5+f*.9)+f*7.3,f)))+.016*vn(vec2(az*11.,f+3.))+.005*vn(vec2(az*37.,f));float e=smoothstep(.0016,-.0016,d.y-h);vec3 hc=mix(hillC,skyLo,.62-.24*f);hc*=.86+.28*smoothstep(.35,.65,fbm(vec2(az*9.+f*3.,d.y*34.)));c=mix(c,mix(hc,skyLo,.5*smoothstep(h,0.,d.y)),e);}}
  if(rain>0.){float v=vn(vec2(d.x*5.+d.y*1.2-T*.12,3.));c=mix(c,skyLo*.92,rain*.35*smoothstep(.55,.8,v)*smoothstep(.55,.05,y));}
  return c;
}
float ridge(float x){return 1.-abs(fract(x)*2.-1.);}
// Meadow: long bent strokes that follow the wind, dark hollows and pale crests rolling away
vec3 meadow(vec3 p,float t,vec2 uv){
  vec2 w=p.xz;float gust=fbm(vec2(w.x*.16-T*.55*wind,w.y*.11+T*.1)),far=smoothstep(4.,45.,t);
  float a=atan(p.x-camP.x,abs(p.z-camP.z)+.4);float st=0.,z=log(t+1.);for(int i=0;i<3;i++){float f=pow(2.,float(i));st+=ridge(a*(46.*f)+1.6*vn(vec2(a*20.*f,z*(9.+3.*f)))+z*(2.+f)+.8*sin(T*2.2*wind+z*7.+a*6.))*smoothstep(.2,.7,vn(vec2(a*34.*f+3.,z*(16.+9.*f))))*(.5-.12*float(i));}
  float k=.30+.55*st*(1.-.65*far)+.95*(gust-.45);k+=.25*smoothstep(.55,.8,vn(vec2(w.x*.35-T*.9*wind,w.y*.9)));
  vec3 c=mix(groundD,groundC,smoothstep(.12,.5,k));c=mix(c,groundC*1.5+rimC*.05,smoothstep(.62,.95,k));
  for(int i=0;i<6;i++)if(marks[i].w>0.){float d=length(w-marks[i].xy)/marks[i].z;c=mix(c,mix(groundD,groundC,.22)*(.8+.4*vn(vec2(atan(w.y-marks[i].y,w.x-marks[i].x)*22.,d*5.))),marks[i].w*smoothstep(1.03,.93,d));c+=groundC*.45*marks[i].w*smoothstep(.07,.0,abs(d-1.02));}
  return c;
}
void main(){
  if(gl_FragCoord.y<cut){oCol=vec4(0);oGeo=vec4(.5,.5,99.,.5);return;}vec2 uv=(gl_FragCoord.xy-.5*R)/R.y-vec2(0,shift);vec3 rd=normalize(camM*vec3(uv,focal)),ro=camP,p,n=vec3(0,1,0),col;float t=.04,far=120.,ink=0.,pid=.005;vec3 h=vec3(0);bool hit=false;
  for(int i=0;i<170;i++){p=ro+rd*t;h=map(p);if(h.x<.0007*t+.0004){hit=true;break;}t+=h.x*.93;if(t>far)break;}
  if(!hit&&t<far&&h.x<.02*t)hit=true;
  if(hit){
    p=ro+rd*t;map(p);vec3 v=-rd,alb,emi=vec3(0);float spec=0.,gl=30.,ow=1.;int id=int(h.y+.5);
    if(id==40){n=normalAt(p,.0009*t+.0006);int i=int(h.z+.5),m=int(pC[i].w);vec3 q=plocal(p,i),b=pC[i].rgb;alb=b;pid=(floor(pK[i].y+.5)>0.?pK[i].y:mod(h.z,90.)+2.)/100.;
      if(m==4){spec=1.1;gl=26.;float g=vn(vec2(q.x*9.,q.y*2.));alb=b*(.88+.2*step(.5,g));}
      else if(m==9||m==21){spec=.9;gl=60.;}
      else if(m==16){float f=sin(atan(q.x,q.z)*6.+q.y*3.+vn(q.xy*4.)*3.);alb=b*(.9+.13*smoothstep(-.2,.3,f));}
      else if(m==5){alb=b*(.82+.3*step(.5,vn(vec2(q.x*26.,q.y*2.5))));}
      else if(m==8){alb=b*(.8+.34*smoothstep(.42,.6,fbm3(p*2.4)));}
      else if(m==6){emi=b;alb=vec3(0);}
      else if(m==17){alb=b;ow=.0;}
      else if(m==3){alb=b*(.86+.26*step(.5,vn(vec2(atan(q.x,q.z)*9.,q.y*6.))));}
      else if(m==7){vec3 d=normalize(q);float r=length(d.xy);alb=d.z>0.&&r<.58?mix(b,vec3(.01),step(r,.3)):vec3(.95);spec=.6;}
      else if(m==23){vec2 g=vec2(q.x*5.+.5*mod(floor(q.y*13.),2.),q.y*13.);vec2 f=fract(g);alb=b*(.92+.14*h21(floor(g)))*(1.-.35*max(step(f.x,.03),step(f.y,.09)));} // siding, bricks, shelf goods
      else if(m==24){vec2 s=vec2(.23,.3),g=q.xy/s;vec2 c=floor(g),f=g-c-.5;float r=h21(c+floor(h.z)),u=step(abs(f.x),.40)*step(f.y,.32*r+.1)*step(-.46,f.y);vec3 k=.55+.45*cos(6.283*(r*3.7+vec3(0,.33,.67)));k=mix(vec3(dot(k,vec3(.33))),k,.55);alb=mix(b*.35,mix(k,b,.35)*(.75+.35*step(abs(f.y+.1),.12)),u);} // rows of goods
      else if(m==25){vec2 g=vec2(q.x*2.4,q.y*.5+.5),f=fract(g);float e=max(step(f.x,.035),step(f.y,.0)),v=step(abs(f.x-.5),.24)*step(.80,f.y)*step(f.y,.9)*step(.5,fract(q.y*16.)),k=step(length((f-vec2(.84,.46))*vec2(1.,4.8)),.055);alb=b*(.92+.13*h21(floor(g)))*(1.-.55*max(e,v))*(1.-.7*k);spec=.35;gl=30.;} // lockers
      else if(m==12){vec2 g=vec2((abs(q.x)>abs(q.z)*1.2?q.z:q.x)*2.1+20.,q.y*1.5+20.),f=fract(g)-.5;float o=step(max(abs(f.x)-.27,abs(f.y)-.3),0.);alb=mix(b,vec3(.12,.17,.24),o);emi=o*step(.62,h21(floor(g)))*vec3(1.1,.75,.35)*(1.-smoothstep(.2,.7,sunC.g));}
    }else if(id==31){n=vec3(0,0,1);alb=wallC*(.95+.05*step(.5,fract(p.x*1.4)));pid=.9;ow=.4;}
    else{pid=1.;ow=.5;n=vec3(0,1,0);
      if(ground==1){alb=meadow(p,t,uv);n=normalize(vec3(0,1,.0));}
      else if(ground==2){float s=vn(p.xz*18.);alb=groundC*(.9+.16*step(.52,fbm(p.xz*1.3))+.06*s);if(p.x>road.y||p.x<road.x){alb=mix(groundD,groundD*1.12,step(.5,vn(p.xz*6.)));float e=min(abs(p.x-road.y),abs(p.x-road.x));vec2 g=fract(vec2(p.x*.6,p.z*.6));if(e<1.4){alb=vec3(.74,.71,.64)*(1.-.22*max(step(g.y,.025),step(g.x,.0)));if(e<.09)alb=vec3(.58,.56,.52);}}}
      else if(ground==3){float d=fbm(p.xz*vec2(.5,1.4)+3.);alb=mix(groundD,groundC,smoothstep(.36,.52,d+.12*vn(p.xz*5.)));for(int i=0;i<6;i++)if(marks[i].w>0.){float q=length(p.xz-marks[i].xy)/marks[i].z;alb=mix(alb,groundD*.8,marks[i].w*smoothstep(1.02,.9,q));}}
      else if(ground==4){n=normalAt(p,.01);vec3 r=reflect(rd,n);r.y=abs(r.y);alb=mix(groundD,groundC,smoothstep(.45,.6,fbm(p.xz*vec2(.7,2.2)+T*.2)));emi=sky(r)*.28;emi+=rimC*.6*step(.71,fbm(p.xz*vec2(1.6,4.)-T*.25));}
      else if(ground==6){vec2 g=p.xz*1.15,f=abs(fract(g)-.5);alb=mix(groundC,groundD,.35*step(.5,h21(floor(g))));alb*=1.-.35*step(.485,max(f.x,f.y));vec3 r=reflect(rd,vec3(0,1,0));float q=(roofY-p.y)/max(r.y,.02);vec2 l=p.xz+r.xz*q;emi=skyLo*.20*smoothstep(.55,.0,abs(abs(l.x)-.75))*smoothstep(.02,.2,r.y)+rimC*.02*smoothstep(.55,.7,fbm(p.xz*vec2(.8,.3)));}
      else{vec2 g=vec2(p.x*1.6,p.z*.4);alb=groundC*(.86+.24*h21(vec2(floor(g.x),floor(g.y+.5*mod(floor(g.x),2.)))))*(1.-.3*step(fract(g.x),.03));}
    }
    float d=dot(n,sunD),o=ow>0.?ao(p,n):1.,sh=d>-.1?shadow(p+n*(.012+.002*t),sunD,16.):0.;
    float lit=smoothstep(.02,.07,d*smoothstep(.25,.5,sh)-(1.-o)*.25);if(id==30&&ground==1)lit=smoothstep(.3,.55,sh)*.9+.1;
    vec3 L=mix(shadeC,sunC,lit);col=alb*L*(.72+.28*smoothstep(.2,.55,o));if(ow<.01)col=alb;
    col+=spec*sunC*smoothstep(.45,.55,pow(max(dot(n,normalize(sunD+v)),0.),gl))*(.35+.65*lit);
    if(id==40&&ow>0.){float f=1.-max(dot(n,v),0.);col+=rimC*smoothstep(.62,.70,f*(.72+.45*max(n.y,0.)))*(.35+.65*smoothstep(-.2,.5,n.y+.4*n.x))*.5;col+=spec*rimC*.35*smoothstep(.5,.6,vn(vec2(n.x*3.+n.y*4.,2.)));}
    col+=emi;float f=1.-exp(-pow(t*fogD,1.4));col=mix(col,mix(fogC,sky(normalize(vec3(rd.x,max(rd.y,.02),rd.z))),.35),clamp(f,0.,1.));
  }else{col=sky(rd);t=far;pid=1.;n=vec3(0,1,0);}
  // Grass standing between the camera and whatever was hit: dark blades with lit tips, so feet sink into the meadow
  if(ground==1&&grassH>0.&&camP.y<3.2){vec3 fw=normalize(vec3(camM[2].x,0.,camM[2].z)),rt=vec3(-fw.z,0.,fw.x);
    for(int i=13;i>=0;i--){float fi=float(i),D=.75*pow(1.262,fi);float den=dot(rd,fw);if(den<.05)continue;float s=D/den;if(s>t)continue;vec3 q=ro+rd*s;float u=dot(q,rt)+fi*3.7,base=gh(q.xz);if(q.y>base+grassH*1.3||q.y<base-.05)continue;
      bool pressed=false;for(int m=0;m<6;m++)if(marks[m].w>.5&&length(q.xz-marks[m].xy)<marks[m].z)pressed=true;if(pressed)continue;
      float hh=(q.y-base)/grassH,bend=(.10+.10*sin(T*2.6*wind+u*1.3+fi))*wind*hh*hh;float bl=0.,tip=0.;for(int j=0;j<2;j++){float x=(u-bend+float(j)*.031)*(15.+5.*float(j)),c=floor(x),r=h21(vec2(c,fi+float(j)*7.)),H=.35+.75*r,w=.42*(1.-hh/H);if(hh<H&&abs(fract(x)-.5+.25*(r-.5)*hh)<w){bl=1.;tip=max(tip,hh/H);}}
      if(bl>0.){vec3 g=mix(groundD*.75,groundC*1.05,smoothstep(.45,.95,tip)*(.45+.55*step(.5,h21(vec2(floor(u*15.),fi)))));g=mix(g,groundC*1.6,step(.93,tip)*.4);float f=1.-exp(-pow(s*fogD,1.4)),z=mix(1.,smoothstep(.1,.75,hh),smoothstep(1.2,3.5,s))*(1.-.75*smoothstep(8.,17.,s));col=mix(col,mix(g*mix(shadeC,sunC,.55),fogC,f),z);if(z>.5){t=s;pid=1.;n=vec3(0,1,0);}}}
  }
  if(any(isnan(col))||any(isinf(col)))col=fogC;oCol=vec4(max(col,0.),ink);oGeo=vec4(n.xy*.5+.5,t,pid);
}`;
})(typeof window !== 'undefined' ? window : globalThis);
