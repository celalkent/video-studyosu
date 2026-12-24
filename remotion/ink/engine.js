// WebGL2 pipeline: world -> painterly filter -> ink lines -> mist puffs and paper actors by depth -> bloom, grade, captions.
(function (root) {
  const W = 1080, H = 1920;
  const V = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}';

  // Anisotropy-free Kuwahara: keeps edges, flattens the rest into brush dabs
  const PAINT = root.INK_COMMON + `out vec4 o;uniform sampler2D A;uniform vec2 R;
void main(){ivec2 c=ivec2(gl_FragCoord.xy),mx=ivec2(R)-1;vec3 best=vec3(0);float bv=1e9;float nk=texelFetch(A,c,0).a;const int r=4;
  for(int q=0;q<4;q++){vec3 m=vec3(0),s=vec3(0);int sx=(q&1)==0?-1:1,sy=(q&2)==0?-1:1;
    for(int j=0;j<=r;j++)for(int i=0;i<=r;i++){vec3 k=min(texelFetch(A,clamp(c+ivec2(i*sx,j*sy),ivec2(0),mx),0).rgb,vec3(3));m+=k;s+=k*k;}
    m/=25.;s=abs(s/25.-m*m);float v=s.r+s.g+s.b;if(v<bv){bv=v;best=m;}}
  o=vec4(best,nk);}`;

  const COMP = root.INK_COMMON + `out vec4 o;uniform sampler2D A,G,S,S2;uniform vec2 R;uniform float T,actZ,act2Z,focal,lineK;uniform vec3 inkC,puffLit,puffDk;uniform vec4 puff[40];uniform vec4 puffX[40];uniform int nP;uniform vec3 camP;uniform mat3 camM;
float edge(vec2 u,float w){vec2 e=w/R;vec4 c=texture(G,u),r=texture(G,u+vec2(e.x,0)),l=texture(G,u-vec2(e.x,0)),t=texture(G,u+vec2(0,e.y)),b=texture(G,u-vec2(0,e.y));
  float i=step(.015,abs(r.w-l.w))+step(.015,abs(t.w-b.w));float z=c.z,d=max(abs(r.z+l.z-2.*z),abs(t.z+b.z-2.*z))/(.02*z+.03);
  float n=length(r.xy-l.xy)+length(t.xy-b.xy);bool wa=abs(c.w-1.)<.01||abs(c.w-30.)<.01;if(wa){d*=.3;n*=.0;}
  float k=max(max(min(i,1.),smoothstep(1.2,2.6,d)),smoothstep(.62,1.05,n)*.8);return k;}
vec4 mist(vec2 uv,float zMin,float zMax){vec4 a=vec4(0);
  for(int i=0;i<nP;i++){vec4 p=puff[i];float z=p.z;if(z<zMin||z>=zMax||puffX[i].x<=0.)continue;vec2 d=(uv-p.xy)/p.w;float l=length(d);if(l>1.35)continue;
    float sd=puffX[i].y,an=atan(d.y,d.x);float e=1.-.16*vn(vec2(an*2.2+sd*9.,sd*31.+T*.4))-.1*vn(vec2(an*5.,sd*17.));float m=smoothstep(e,e-puffX[i].z,l)*puffX[i].x;
    float gz=texture(G,uv/vec2(R.x/R.y,1.)+.5).z;m*=smoothstep(-.5*p.w*z,.35*p.w*z,gz-z);
    float li=smoothstep(-.9,.8,d.y+.35*d.x+.5*(vn(d*3.+sd*20.)-.5));vec3 c=mix(puffDk,puffLit,li);a.rgb=mix(a.rgb,c,m);a.a=a.a+m*(1.-a.a);}
  return a;}
void main(){vec2 u=gl_FragCoord.xy/R,uv=(gl_FragCoord.xy-.5*R)/R.y;vec4 c=texture(A,u);vec4 g=texture(G,u);vec3 col=c.rgb;
  vec2 wb=(vec2(vn(gl_FragCoord.xy*.035+floor(T*8.)*7.),vn(gl_FragCoord.xy*.035+40.+floor(T*8.)*7.))-.5)*3.2/R;
  float k=max(edge(u+wb,1.15),.0);float fade=mix(1.,.12,smoothstep(20.,85.,g.z));k*=fade;k=max(k,c.a);
  float brk=.7+.3*smoothstep(.25,.5,vn(gl_FragCoord.xy*.02+3.));col=mix(col,inkC,clamp(k*brk*lineK,0.,1.));
  vec4 m=mist(uv,actZ,1e4);col=col*(1.-m.a)+m.rgb*m.a;col=mix(col,inkC,clamp(k*brk*lineK*.42*m.a,0.,1.));
  vec4 s2=texture(S2,vec2(u.x,1.-u.y));if(g.z>act2Z)col=col*(1.-s2.a)+s2.rgb;
  vec4 s=texture(S,vec2(u.x,1.-u.y));float vis=smoothstep(-.02,.02,g.z-actZ);col=col*(1.-s.a*vis)+s.rgb*vis;
  m=mist(uv,0.,actZ);col=col*(1.-m.a)+m.rgb*m.a;col=mix(col,inkC,clamp(k*brk*lineK*.3*m.a,0.,1.));
  o=vec4(col,1);}`;

  const BLUR = root.INK_COMMON + `out vec4 o;uniform sampler2D A;uniform vec2 D,R;uniform float th;void main(){vec2 u=gl_FragCoord.xy/R;vec3 s=vec3(0);float w=0.;for(int i=-9;i<=9;i++){float k=exp(-float(i*i)/32.);vec3 c=texture(A,u+D*float(i)).rgb;c=max(c-th,0.);s+=min(c,vec3(2))*k;w+=k;}o=vec4(s/w,1);}`;

  const FINAL = root.INK_COMMON + `out vec4 o;uniform sampler2D A,B,O;uniform vec2 R;uniform float T,flash,blurX,fade,sat,zoomB;uniform vec3 tint;
void main(){vec2 u=gl_FragCoord.xy/R;vec3 c=vec3(0);
  if(blurX>0.){for(int i=-12;i<=12;i++)c+=texture(A,clamp(u+vec2(float(i)*blurX,0),.001,.999)).rgb;c/=25.;}
  else if(zoomB>0.){for(int i=0;i<16;i++)c+=texture(A,mix(u,vec2(.5),float(i)*zoomB)).rgb;c/=16.;}
  else c=texture(A,u).rgb;
  c+=texture(B,u).rgb*.75;c*=tint;float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,sat);
  float mc=max(max(c.r,max(c.g,c.b)),1e-4),x=1.18*mc*(1.+mc*.12)/(1.+mc*.42),nm=x/pow(1.+pow(x,6.),1./6.);c=mix(c*(nm/mc),vec3(nm),.6*smoothstep(.8,2.4,mc));c=pow(clamp(c,0.,1.),vec3(.94));c=mix(c,c*c*(3.-2.*c),.28);
  float gr=fbm(gl_FragCoord.xy*.45)-.5;c*=1.+gr*.07;c+=(h21(gl_FragCoord.xy+fract(T)*90.)-.5)*.012;
  vec2 q=u-.5;c*=1.-.42*smoothstep(.32,.78,length(q*vec2(1.,.92)));c=mix(c,vec3(1.,.96,.88),flash);c*=1.-fade;
  vec4 t=texture(O,vec2(u.x,1.-u.y));o=vec4(c*(1.-t.a)+t.rgb,1);}`;

  // Anime looks: crisper paint, thinner steady lines, a figure mask in alpha and two-colour impact frames
  const swap = (s, ...r) => r.reduce((a, [x, y]) => { if (!a.includes(x)) throw new Error('shader parçası yok: ' + x); return a.split(x).join(y); }, s);
  const PAINT_A = swap(PAINT, ['r=4', 'r=2'], ['25.', '9.']);
  const COMP_A = swap(COMP, ['step(.015', 'step(.006'], ['*3.2/R', '*1.1/R'], ['wa=abs(c.w-1.)<.01||abs(c.w-30.)<.01', 'wa=abs(c.w-1.)<.01||abs(c.w-.9)<.005'], ['+s.rgb*vis', '+s.rgb*vis*1.3'], ['o=vec4(col,1)', 'o=vec4(col,step(g.w,.89))']);
  const FINAL_A = swap(FINAL, ['uniform vec3 tint;', 'uniform vec3 tint;uniform float mono;'], ['c+=texture(B,u).rgb*.75;', 'c+=texture(B,u).rgb*.55;'], ['1.+gr*.07', '1.+gr*.035'], ['.42*smoothstep(.32,.78', '.24*smoothstep(.36,.8'],
    ['c*=1.-fade;', 'c=pow(clamp(c,0.,1.),vec3(.96));if(mono>.5){float m=texture(A,u).a,L=dot(c,vec3(.3,.59,.11));vec3 w=mix(vec3(.96),vec3(smoothstep(.55,.62,L)*.94+.015),m),d=mix(mix(vec3(.10,0.,.004),vec3(.90,.014,.02),smoothstep(.16,.60,L+.16*(fbm(u*vec2(9.,5.)+vec2(u.y*7.,T))-.5))),vec3(.012,.004,.006)+vec3(.5,.01,.015)*smoothstep(.50,.6,L),m);c=mono>2.5?vec3(smoothstep(1.2,2.4,texture(A,u).r))*vec3(.97,.98,.94):mono>1.5?d:w;}c*=1.-fade;']);

  const FINAL_R = swap(FINAL, ['c+=texture(B,u).rgb*.75;', 'c+=texture(B,u).rgb*.34;'], ['1.+gr*.07', '1.+gr*.02'], ['.42*smoothstep(.32,.78', '.26*smoothstep(.36,.82'], ['c=mix(c,c*c*(3.-2.*c),.28);', 'c=mix(c,c*c*(3.-2.*c),.12);']);
  // Cinematic looks: smoke, spray and dust as soft lit clouds that sit at their own depth, plus one drawn layer at depth actZ
  const AIR = root.INK_COMMON + `out vec4 o;uniform sampler2D A,G,S;uniform vec2 R;uniform float T,actZ,shift;uniform vec4 puff[64],puffX[64],puffC[64];uniform int nP;
void main(){vec2 u=gl_FragCoord.xy/R,uv=(gl_FragCoord.xy-.5*R)/R.y-vec2(0,shift);vec3 c=texture(A,u).rgb;float gz=texture(G,u).z;vec4 s=texture(S,vec2(u.x,1.-u.y));bool done=false;
  for(int i=0;i<=nP;i++){float z=i<nP?puff[i].z:-1.;if(!done&&z<actZ){float v=smoothstep(-.02,.02,gz-actZ);c=c*(1.-s.a*v)+s.rgb*v*1.15;done=true;}if(i==nP)break;vec4 p=puff[i];vec2 d=(uv-p.xy)/p.w;float l=length(d);if(l>1.)continue;float sd=puffX[i].y,n=fbm(d*1.5+sd*17.+vec2(0,-T*.25)),k=fbm(d*3.7+sd*31.);
    float m=smoothstep(1.,.05,l+(n-.45)*1.15*puffX[i].z)*(.55+.75*k)*puffX[i].x;m*=smoothstep(-.35*p.w*z,.35*p.w*z,gz-z);float li=.62+.55*smoothstep(-.8,.8,d.y+.3*d.x+1.4*(n-.45));c=mix(c,puffC[i].rgb*li,clamp(m,0.,1.));}
  o=vec4(c,1);}`;

  function create(canvas, look) { // look 'fener': lantern-doll world with focus blur instead of paint and ink; 'anime': cel-shaded world; 'real': cinematic world (real.glsl.js)
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!g) throw new Error('WebGL2 yok'); if (!g.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float yok'); g.getExtension('OES_texture_float_linear');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const prog = (f) => { const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, V)); g.attachShader(p, sh(g.FRAGMENT_SHADER, f)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p)); const u = {}; const n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = g.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = { l: g.getUniformLocation(p, a.name), t: a.type }; } return { p, u }; };
    const soft = look === 'fener', real = look === 'real', P = { ...(real ? { world: prog(root.INK_REAL), dof: prog(root.INK_DOF), air: prog(AIR), paint: prog(PAINT) } : soft ? { world: prog(root.INK_LANTERN), dof: prog(root.INK_DOF) } : look === 'anime' ? { world: prog(root.INK_ANIME), paint: prog(PAINT_A), comp: prog(COMP_A) } : { world: prog(root.INK_WORLD), paint: prog(PAINT), comp: prog(COMP) }), blur: prog(BLUR), final: prog(look === 'anime' ? FINAL_A : real ? FINAL_R : FINAL) };
    const tex = (w, h, fmt = g.RGBA16F, lin = true) => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, fmt, w, h); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, lin ? g.LINEAR : g.NEAREST], [g.TEXTURE_MAG_FILTER, lin ? g.LINEAR : g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); return t; };
    const fbo = (...t) => { const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); t.forEach((x, i) => g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, x, 0)); g.drawBuffers(t.map((_, i) => g.COLOR_ATTACHMENT0 + i)); return f; };
    const tCol = tex(W, H), tGeo = tex(W, H, g.RGBA32F, false), tPaint = tex(W, H), tComp = tex(W, H), bw = W / 4, bh = H / 4, tB1 = tex(bw, bh), tB2 = tex(bw, bh);
    const F = { world: fbo(tCol, tGeo), paint: fbo(tPaint), comp: fbo(tComp), b1: fbo(tB1), b2: fbo(tB2) };
    const canv = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return { c, x: c.getContext('2d'), t: tex(W, H, g.RGBA8) }; };
    const layers = { act: canv(), act2: canv(), over: canv() };
    g.bindVertexArray(g.createVertexArray());
    const set = (pr, vals) => { for (const [k, v] of Object.entries(vals)) { const u = pr.u[k]; if (!u) continue; switch (u.t) { case g.FLOAT: g.uniform1f(u.l, v); break; case g.INT: case g.SAMPLER_2D: g.uniform1i(u.l, v); break; case g.FLOAT_VEC2: g.uniform2fv(u.l, v); break; case g.FLOAT_VEC3: g.uniform3fv(u.l, v); break; case g.FLOAT_VEC4: g.uniform4fv(u.l, v); break; case g.FLOAT_MAT3: g.uniformMatrix3fv(u.l, false, v); break; } } };
    const bind = (...t) => t.forEach((x, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x); });
    const run = (pr, fb, w, h, vals) => { g.bindFramebuffer(g.FRAMEBUFFER, fb); g.viewport(0, 0, w, h); g.useProgram(pr.p); set(pr, { R: [w, h], ...vals }); };
    const tri = () => g.drawArrays(g.TRIANGLES, 0, 3);
    const up = (l) => { g.bindTexture(g.TEXTURE_2D, l.t); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, l.c); };

    function realFrame(s) { // world -> brush strokes (optional) -> air -> focus blur -> bloom and grade
      let src = tCol; if (s.paint) { run(P.paint, F.paint, W, H, { A: 0 }); bind(tCol); tri(); src = tPaint; } g.activeTexture(g.TEXTURE0); up(layers.act); up(layers.over);
      run(P.air, F.comp, W, H, { A: 0, G: 1, S: 2, T: s.world.T, shift: s.world.shift || 0, ...s.air }); bind(src, tGeo, layers.act.t); tri(); run(P.dof, F.paint, W, H, { A: 0, G: 1, ...s.dof }); bind(tComp, tGeo); tri(); return tPaint;
    }
    function frame(s) {
      run(P.world, F.world, W, H, s.world);
      g.enable(g.SCISSOR_TEST); for (let y = 0; y < 8; y++) { g.scissor(0, y * 240, W, 240); tri(); g.flush(); } g.disable(g.SCISSOR_TEST); let pic = tComp; // short draw calls: no driver timeout
      if (real) pic = realFrame(s);
      else if (soft) { g.activeTexture(g.TEXTURE0); up(layers.over); run(P.dof, F.comp, W, H, { A: 0, G: 1, ...s.dof }); bind(tCol, tGeo); tri(); }
      else {
      run(P.paint, F.paint, W, H, { A: 0 }); bind(tCol); tri();
      g.activeTexture(g.TEXTURE0); up(layers.act); up(layers.act2); up(layers.over);
      run(P.comp, F.comp, W, H, { A: 0, G: 1, S: 2, S2: 3, T: s.world.T, camP: s.world.camP, camM: s.world.camM, focal: s.world.focal, ...s.comp }); bind(tPaint, tGeo, layers.act.t, layers.act2.t); tri();
      }
      run(P.blur, F.b1, bw, bh, { A: 0, D: [2 / bw, 0], th: 0.82 }); bind(pic); tri();
      run(P.blur, F.b2, bw, bh, { A: 0, D: [0, 2 / bh], th: 0 }); bind(tB1); tri();
      run(P.final, null, W, H, { A: 0, B: 1, O: 2, T: s.world.T, ...s.final }); bind(pic, tB2, layers.over.t); tri();
    }
    return { g, frame, layers, W, H };
  }
  root.InkEngine = { create, W, H };
})(window);
