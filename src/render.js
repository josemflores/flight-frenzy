// WebGL2 renderer. The whole 3D scene is drawn at ~270p into one small buffer, then a post
// pass adds sprite outlines, ordered dithering and 15-bit colour (what a SNES could show).
// The browser upscales the canvas with nearest-neighbour, so shading cost stays tiny.
import { ATLAS_W, bake } from './voxel.js';
import { buildModels, PAL } from './models.js';
import { GLYPHS } from './font.js';
import { rng } from './level.js';
import { basis } from './attitude.js';

const HEAD = `#version 300 es
precision highp float;precision highp int;
uniform vec3 uR,uU,uF,uSun,uHor,uLight,uAmb;uniform vec2 uProj,uBend;uniform float uT;
`;
const PROJECT = `
vec4 project(vec3 p){float z=max(p.z,0.);p.xy+=uBend*z*z;
 vec3 q=vec3(dot(p,uR),dot(p,uU),dot(p,uF));
 return vec4(q.xy*uProj,q.z*1.001-.8,q.z);}
float fogAt(vec3 p){return smoothstep(170.,620.,length(p));}
`;
const GROUND = `
uniform vec4 uRiver;uniform vec3 uCam;
float riverX(float s){return 70.*sin(s*.0031+uRiver.x)+34.*sin(s*.0079+uRiver.y);}
float ground(float x,float s){float a=abs(x);
 float h=12.+9.*sin(x*.021+s*.013)+8.*sin(s*.019-x*.008)+4.*sin(s*.043+x*.037);
 return max(0.,h)*smoothstep(50.,170.,a)*smoothstep(14.,60.,abs(x-riverX(s)));}
`;

const SRC = {
  stack: [HEAD + PROJECT + `
layout(location=0)in vec3 a;layout(location=1)in vec3 uv;
layout(location=2)in vec4 iR;layout(location=3)in vec4 iU;layout(location=4)in vec4 iF;layout(location=5)in vec4 iC;
uniform vec2 uAtlas;
out vec2 vUV;flat out float vK;flat out mat3 vN;flat out vec4 vC;out float vFog;
void main(){vec3 p=(iR.xyz*a.x+iU.xyz*a.y+iF.xyz*a.z)*.25+vec3(iR.w,iU.w,iF.w);
 vUV=uv.xy/uAtlas;vK=1.-.1*uv.z;vN=mat3(normalize(iR.xyz),normalize(iU.xyz),normalize(iF.xyz));vC=iC;vFog=fogAt(p);
 gl_Position=project(p);}`, HEAD + `
in vec2 vUV;flat in float vK;flat in mat3 vN;flat in vec4 vC;in float vFog;out vec4 o;
uniform sampler2D uTex,uPal;uniform float uShadow;
void main(){vec4 t=texture(uTex,vUV);int i=int(t.r*255.+.5);if(i==0)discard;
 if(uShadow>0.){ivec2 q=ivec2(gl_FragCoord.xy);if(((q.x+q.y)&1)==0)discard;o=vec4(mix(uAmb*.18,uHor,vFog),0.);return;}
 vec3 c=texelFetch(uPal,ivec2(i,0),0).rgb;
 if(i>=40&&i<50)c*=vC.rgb;
 float flash=floor(vC.a)*.1,id=fract(vC.a);
 if(i<48){vec3 n=(t.gba*255.-128.)/127.;float ao=min(1.,length(n));n=vN*n/max(ao,.01);
  float l=dot(n,uSun)*.62+n.y*.2+.42;l=clamp(l,0.,1.)*mix(.5,1.,ao);
  l=floor(l*5.+.5)/5.; // flat light bands, like a hand-made palette ramp
  c*=mix(uAmb,uLight,l)*vK;} // odd slices a touch darker: the stack stays readable
 c=mix(c,vec3(1.),flash);
 o=vec4(mix(c,uHor,vFog*.92),id*(1.-smoothstep(.0,.3,vFog)));}`],

  land: [HEAD + PROJECT + GROUND + `
layout(location=0)in vec2 a;uniform float uSnap;
out vec2 vW;out float vL,vFog,vH;
void main(){float s=a.y+uSnap,h=ground(a.x,s);
 vec3 n=normalize(vec3(ground(a.x-4.,s)-ground(a.x+4.,s),8.,ground(a.x,s-4.)-ground(a.x,s+4.)));
 vL=dot(n,uSun)*.62+n.y*.2+.42;vH=h;vW=vec2(a.x,s);
 vec3 p=vec3(a.x,h,s)-uCam;vFog=fogAt(p);gl_Position=project(p);}`, HEAD + GROUND + `
in vec2 vW;in float vL,vFog,vH;out vec4 o;
uniform mediump sampler2DArray uTiles;uniform vec3 uGround;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
vec3 tile(float l){return texture(uTiles,vec3(vW/32.,l)).rgb;}
void main(){vec2 w=floor(vW*2.)*.5;float ax=abs(w.x);
 vec2 cs=vec2(58.,76.),c=floor(vW/cs),f=fract(vW/cs);float h=hash(c+uRiver.z);
 float l=h<.38?0.:h<.52?1.:h<.68?2.:h<.8?3.:4.;
 vec2 e=min(f,1.-f)*cs;
 vec3 g=tile(l);if(vH>9.)g=tile(0.);
 if(min(e.x,e.y)<.9&&vH<9.)g*=vec3(.62,.72,.6);
 float rw=(9.+4.*sin(w.y*.011))*smoothstep(360.,560.,w.y),rd=abs(w.x-riverX(w.y));
 if(rd<rw+2.5){g=rd<rw?texture(uTiles,vec3(vW.x/32.+sin(vW.y*.12+uT)*.02,vW.y/32.-uT*.05,5.)).rgb:tile(6.);}
 float s=w.y;
 if(s>-260.&&s<300.){
  if(ax<70.)g=tile(0.)*1.06;
  if(ax<14.||(w.x>14.&&w.x<52.&&s>4.&&s<112.)){g=tile(7.);
   if(ax<14.){if(ax>12.4&&ax<13.4)g=vec3(.93);
    if(ax<.6&&mod(s,18.)<9.)g=vec3(.95);
    if(((s>-2.&&s<10.)||(s>276.&&s<288.))&&ax<11.&&mod(ax,3.)<1.7)g=vec3(.95);}
   else if(abs(w.x-14.5)<.6||abs(s-5.)<.6||abs(s-111.)<.6)g=vec3(.96,.78,.25);}}
 float b=floor(clamp(vL,0.,1.)*6.+.5)/6.;
 o=vec4(mix(g*uGround*mix(uAmb,uLight,b),uHor,vFog),0.);}`],

  sky: [`#version 300 es
out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(v,.99999,1.);}`, HEAD + `
in vec2 v;out vec4 o;uniform vec3 uTop,uMid,uSunC;uniform float uHead;
float ridge(float a,float k){return abs(sin(a*k))*.5+abs(sin(a*k*2.3+1.))*.3+abs(sin(a*k*5.1+2.))*.12;}
void main(){vec3 d=uF+uR*(v.x/uProj.x)+uU*(v.y/uProj.y);
 float az=atan(d.x,d.z)+uHead,el=d.y/length(d.xz);
 vec3 c=mix(uHor,uMid,smoothstep(0.,.22,el));c=mix(c,uTop,smoothstep(.18,.9,el));
 vec3 n=normalize(d);float s=dot(n,normalize(uSun));
 c+=uSunC*.16*smoothstep(.86,1.,s);c=mix(c,uSunC,step(.9965,s));
 float w=sin(az*9.+el*50.)*.012+el;
 float ci=smoothstep(.55,.9,sin(az*3.+1.)*sin(az*7.+w*30.))*step(.16,el)*step(abs(fract(w*9.)-.5),.16);
 c=mix(c,uHor*1.1,ci*.35);
 float m=.035+.1*ridge(az+.4,2.);
 if(el<m){vec3 r=mix(uMid,uAmb,.32);if(el>.094+.008*sin(az*90.)*sin(az*37.))r=mix(vec3(1.),uHor,.25);c=mix(r,uHor,.5-.3*smoothstep(0.,.1,el));}
 m=.008+.05*ridge(az+2.,3.1);
 if(el<m)c=mix(mix(uMid,uAmb,.6),uHor,.42-.2*smoothstep(0.,.05,el));
 if(el<.0)c=uHor;
 o=vec4(c,0.);}`],

  dots: [HEAD + PROJECT + `
layout(location=0)in vec4 a;layout(location=1)in vec4 c;out vec4 vC;
void main(){vC=c;gl_Position=project(a.xyz);gl_PointSize=clamp(a.w*uProj.y*uT/gl_Position.w,1.,18.);
 if(gl_Position.w<9.)gl_Position=vec4(2.,2.,2.,1.);} // nothing right in front of the lens`, HEAD + `
in vec4 vC;out vec4 o;
void main(){vec2 p=gl_PointCoord-.5;if(dot(p,p)>.25)discard;
 ivec2 q=ivec2(gl_FragCoord.xy);int b=((q.x^q.y)&1)*2+(q.y&1);if((float(b)+.5)/4.>vC.a)discard;
 o=vec4(vC.rgb*(p.y>.12?.86:1.),0.);}`],

  post: [`#version 300 es
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`, `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uTex;uniform vec4 uFlash;out vec4 o;
float A(ivec2 p){return texelFetch(uTex,clamp(p,ivec2(0),textureSize(uTex,0)-1),0).a;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(uTex,p,0);
 float m=max(max(A(p+ivec2(1,0)),A(p-ivec2(1,0))),max(A(p+ivec2(0,1)),A(p-ivec2(0,1))));
 if(m-c.a>.15)c.rgb=mix(c.rgb,vec3(.08,.06,.16),min(1.,m*1.15));
 c.rgb=mix(c.rgb,uFlash.rgb,uFlash.a);
 int x=p.x&3,y=(p.x^p.y)&3;float b=float(((y&1)<<3)|((x&1)<<2)|(y&2)|(x>>1))/16.-.47;
 o=vec4(floor(clamp(c.rgb,0.,1.)*31.+.5+b*.95)/31.,1.);}`],

  ui: [`#version 300 es
layout(location=0)in vec4 r;layout(location=1)in vec4 u;layout(location=2)in vec4 c;uniform vec2 uRes;out vec2 vU;flat out vec4 vC;flat out float vS;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);vec2 p=(r.xy+q*r.zw)/uRes*2.-1.;vU=u.xy+q*u.zw;vC=c;vS=u.x;gl_Position=vec4(p.x,-p.y,0.,1.);}`, `#version 300 es
precision highp float;in vec2 vU;flat in vec4 vC;flat in float vS;out vec4 o;uniform sampler2D uTex;
void main(){if(vS<0.){o=vC;return;}
 vec2 t=texelFetch(uTex,ivec2(vU),0).rg;if(t.r>0.)o=vec4(vC.rgb*t.r,vC.a);else if(t.g>0.)o=vec4(.07,.05,.15,vC.a);else discard;}`],
};

/** Ground textures: eight 64x64 pixel-art tiles, painted in code. */
function groundTiles() {
  const N = 64, L = 8, d = new Uint8Array(N * N * 4 * L), r = rng(5);
  const pal = [[0x6cb84c, 0x62ac46, 0x7cc858], [0xe8c860, 0xd4b050, 0xf4dc80], [0x4c9c48, 0x7cc050, 0x3c8440], [0xa87850, 0x94683f, 0xb88c60],
    [0x8cc860, 0x7cba54, 0xf8f0a0], [0x3c84d0, 0x4c98dc, 0xa8e0f4], [0xe0cc94, 0xd0ba80, 0xecdcac], [0x6c7084, 0x666a7e, 0x747890]];
  for (let l = 0; l < L; l++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = r(); let c = n < .2 ? 1 : n > .93 ? 2 : 0;
    if (l === 1) c = (x & 3) === 0 ? 1 : n > .8 ? 2 : 0;
    if (l === 2) c = (x & 7) < 3 ? (n > .3 ? 0 : 2) : n > .15 ? 1 : 0;
    if (l === 3) c = (y & 3) < 1 ? 1 : n > .85 ? 2 : 0;
    if (l === 5) c = (Math.sin((x + 3 * Math.sin(y / N * 12.566)) / N * 25.13) + Math.sin(y / N * 37.7 + x / N * 12.566)) > 1.35 ? 2 : n < .25 ? 1 : 0;
    const v = pal[l][c];
    d.set([v >> 16, v >> 8 & 255, v & 255, 255], (l * N * N + y * N + x) * 4);
  }
  return d;
}

/** Font atlas: R = fill (with a vertical shade), G = outline. Rows 0-3 regular, 4-7 bold. */
export const CW = 10, CH = 10;
const FW = 160;
function fontAtlas() {
  const H = CH * 8, d = new Uint8Array(FW * H * 2);
  GLYPHS.forEach((g, i) => {
    for (let b = 0; b < 2; b++) {
      const ox = (i % 16) * CW, oy = ((i >> 4) + b * 4) * CH;
      const on = (x, y) => y >= 0 && y < 7 && (((g[x] || 0) >> y & 1) || (b && ((g[x - 1] || 0) >> y & 1)));
      for (let y = -1; y < 8; y++) for (let x = -1; x < 9; x++) {
        const o = ((oy + y + 1) * FW + ox + x + 1) * 2;
        if (on(x, y)) d[o] = b ? [255, 255, 255, 244, 214, 196, 176][y] : 255;
        else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) || (b && on(x - 1, y - 1))) d[o + 1] = 255;
      }
    }
  });
  return [d, H];
}
export const GLYPH_W = GLYPHS.map((g, i) => {
  if (i === 0) return 3;
  if (i >= 16 && i < 26) return 5; // digits stay monospaced so scores do not jitter
  let w = g.length; while (w > 1 && !g[w - 1]) w--;
  return w;
});
export const GLYPH_X = GLYPHS.map((g, i) => { if (i >= 16 && i < 26) return 0; let x = 0; while (x < 4 && !g[x]) x++; return i ? x : 0; });

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('webgl2');
    this.canvas = canvas;
    this.P = {};
    for (const k in SRC) this.P[k] = program(gl, SRC[k][0], SRC[k][1], k);
    const B = bake(buildModels());
    this.models = B.models;

    // unit 0 slices, 1 palette, 2 ground tiles, 3 scene, 4 font
    const tex = (unit, target, setup, min = gl.NEAREST) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); setup(target);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    const edge = t => { gl.texParameteri(t, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(t, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    tex(0, gl.TEXTURE_2D, t => { gl.texImage2D(t, 0, gl.RGBA8, ATLAS_W, B.atlasH, 0, gl.RGBA, gl.UNSIGNED_BYTE, B.atlas); edge(t); });
    tex(1, gl.TEXTURE_2D, t => { gl.texImage2D(t, 0, gl.RGBA8, 64, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, PAL); edge(t); });
    tex(2, gl.TEXTURE_2D_ARRAY, t => { gl.texImage3D(t, 0, gl.RGBA8, 64, 64, 8, 0, gl.RGBA, gl.UNSIGNED_BYTE, groundTiles()); gl.generateMipmap(t); }, gl.NEAREST_MIPMAP_LINEAR);
    this.sceneTex = tex(3, gl.TEXTURE_2D, edge);
    const [fd, fh] = fontAtlas();
    tex(4, gl.TEXTURE_2D, t => { gl.texImage2D(t, 0, gl.RG8, FW, fh, 0, gl.RG, gl.UNSIGNED_BYTE, fd); edge(t); });
    this.fbo = gl.createFramebuffer(); this.depth = gl.createRenderbuffer();

    const use = (k, o) => { gl.useProgram(this.P[k].p); for (const n in o) gl.uniform1i(this.P[k].u[n], o[n]); };
    use('stack', { uTex: 0, uPal: 1 }); gl.uniform2f(this.P.stack.u.uAtlas, ATLAS_W, B.atlasH);
    use('land', { uTiles: 2 }); use('post', { uTex: 3 }); use('ui', { uTex: 4 });

    // slices
    const buf = (target, data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; };
    this.vaoS = gl.createVertexArray(); gl.bindVertexArray(this.vaoS);
    buf(gl.ARRAY_BUFFER, B.verts); buf(gl.ELEMENT_ARRAY_BUFFER, B.idx);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.SHORT, false, 12, 6);
    this.inst = new Float32Array(16 * 2048);
    this.instB = buf(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 2; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }

    // ground grid: columns bunch up near the course, rows near the camera
    const xs = [], zs = []; let x = -716, z = -36; // far enough sideways that you can look (and fly) in any direction
    while (x < 716) { xs.push(x); const a = Math.abs(x + 1); x += a < 50 ? 50 : a < 182 ? 12 : a < 260 ? 26 : 57; } xs.push(716);
    while (z < 680) { zs.push(z); z += 12; } zs.push(z);
    const gv = new Float32Array(xs.length * zs.length * 2), gi = [];
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const k = j * xs.length + i; gv[k * 2] = x; gv[k * 2 + 1] = z;
      if (i && j) gi.push(k - xs.length - 1, k - xs.length, k - 1, k - 1, k - xs.length, k);
    }));
    this.vaoG = gl.createVertexArray(); gl.bindVertexArray(this.vaoG);
    buf(gl.ARRAY_BUFFER, gv); buf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(gi)); this.gn = gi.length;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // particles
    this.MAXP = 700; this.pd = new Float32Array(this.MAXP * 8);
    this.vaoP = gl.createVertexArray(); gl.bindVertexArray(this.vaoP);
    this.pb = buf(gl.ARRAY_BUFFER, this.pd.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    // ui quads
    this.ud = new Float32Array(12 * 1500); this.un = 0;
    this.vaoU = gl.createVertexArray(); gl.bindVertexArray(this.vaoU);
    this.ub = buf(gl.ARRAY_BUFFER, this.ud.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
    this.vaoN = gl.createVertexArray();

    // Instance buckets: one per (model, stack axis), plus a mirror set for ground shadows.
    this.bk = Array.from({ length: this.models.length * 6 }, () => ({ a: null, n: 0 }));
    this.cam = { x: 0, y: 0, s: 0, R: new Float32Array(9), fx: 1, fy: 1 };
    this.shadowY = 0; this.W = this.H = 0; this.stats = { draws: 0, inst: 0 };
  }

  resize(W, H) {
    if (W === this.W && H === this.H) return;
    const gl = this.gl;
    this.W = this.canvas.width = W; this.H = this.canvas.height = H;
    gl.activeTexture(gl.TEXTURE3); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    gl.viewport(0, 0, W, H);
  }

  camera(x, y, s, yaw, pitch, roll, zoom) {
    const c = this.cam; c.x = x; c.y = y; c.s = s; basis(yaw, pitch, roll, c.R);
    c.fy = zoom; c.fx = zoom * this.H / this.W; c.k = 1 / c.fx;
    for (const b of this.bk) b.n = 0;
    this.un = 0;
  }

  /** World point -> [screen x, screen y, depth], through the same bend the shaders use. */
  project(x, y, s, E, o) {
    const c = this.cam, R = c.R, z = s - c.s, q = z > 0 ? z * z : 0, dx = x - c.x + E.bx * q, dy = y - c.y + E.by * q;
    const w = dx * R[6] + dy * R[7] + z * R[8], a = Math.max(.1, Math.abs(w));
    o[0] = this.W / 2 * (1 + (dx * R[0] + dy * R[1] + z * R[2]) * c.fx / a); o[1] = this.H / 2 * (1 - (dx * R[3] + dy * R[4] + z * R[5]) * c.fy / a); o[2] = w;
    return o;
  }

  _slot(i) {
    const b = this.bk[i];
    if (!b.a) b.a = new Float32Array(16 * 8);
    else if ((b.n + 1) * 16 > b.a.length) { const a = new Float32Array(b.a.length * 2); a.set(b.a); b.a = a; }
    return b;
  }

  /** Queue one sprite stack. B = 9-float basis at offset 0; w = outline id (0..0.99) + flash (0..10). */
  put(m, x, y, s, B, k, r, g, b, w, shadow) {
    const c = this.cam, M = this.models[m], dx = x - c.x, dy = y - c.y, dz = s - c.s, rad = M.r * k;
    // cull against a cone around the view direction
    const R = c.R, vz = dx * R[6] + dy * R[7] + dz * R[8];
    if (vz < -rad || vz > 660) return;
    const vx = dx * R[0] + dy * R[1] + dz * R[2];
    if (Math.abs(vx) - rad * 1.6 > (vz > 0 ? vz : 0) * c.k + vz * vz * .0008) return;
    k *= M.s;
    // draw the stack whose slices face the viewer most
    const a0 = Math.abs(dx * B[0] + dy * B[1] + dz * B[2]), a1 = Math.abs(dx * B[3] + dy * B[4] + dz * B[5]), a2 = Math.abs(dx * B[6] + dy * B[7] + dz * B[8]);
    const ax = a2 >= a0 ? (a2 >= a1 ? 2 : 1) : a0 >= a1 ? 0 : 1;
    let q = this._slot(m * 6 + ax), a = q.a, o = q.n++ * 16;
    a[o] = B[0] * k; a[o + 1] = B[1] * k; a[o + 2] = B[2] * k; a[o + 3] = dx;
    a[o + 4] = B[3] * k; a[o + 5] = B[4] * k; a[o + 6] = B[5] * k; a[o + 7] = dy;
    a[o + 8] = B[6] * k; a[o + 9] = B[7] * k; a[o + 10] = B[8] * k; a[o + 11] = dz;
    a[o + 12] = r; a[o + 13] = g; a[o + 14] = b; a[o + 15] = w;
    if (shadow && vz < 260) { // same stack squashed flat onto the grass
      const b0 = Math.abs(B[1]), b1 = Math.abs(B[4]), b2 = Math.abs(B[7]);
      q = this._slot(m * 6 + 3 + (b1 >= b0 && b1 >= b2 ? 1 : b0 >= b2 ? 0 : 2)); a = q.a; o = q.n++ * 16;
      a[o] = B[0] * k; a[o + 1] = 0; a[o + 2] = B[2] * k; a[o + 3] = dx;
      a[o + 4] = B[3] * k; a[o + 5] = 0; a[o + 6] = B[5] * k; a[o + 7] = .12 + this.shadowY - c.y;
      a[o + 8] = B[6] * k; a[o + 9] = 0; a[o + 10] = B[8] * k; a[o + 11] = dz;
    }
  }

  _env(u, E) {
    const gl = this.gl, R = this.cam.R;
    gl.uniform3f(u.uR, R[0], R[1], R[2]); gl.uniform3f(u.uU, R[3], R[4], R[5]); gl.uniform3f(u.uF, R[6], R[7], R[8]);
    gl.uniform2f(u.uProj, this.cam.fx, this.cam.fy); gl.uniform2f(u.uBend, E.bx, E.by); gl.uniform1f(u.uT, E.t);
    gl.uniform3fv(u.uSun, E.sun); gl.uniform3fv(u.uHor, E.hor); gl.uniform3fv(u.uLight, E.light); gl.uniform3fv(u.uAmb, E.amb);
  }

  _stacks(from) {
    const gl = this.gl;
    for (let i = 0; i < this.bk.length; i++) {
      const b = this.bk[i];
      if (!b.n || (i % 6 >= 3) !== from) continue;
      const m = this.models[i / 6 | 0].ax[i % 3];
      for (let j = 0; j < 4; j++) gl.vertexAttribPointer(2 + j, 4, gl.FLOAT, false, 64, b.o * 64 + j * 16);
      gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, m.first * 2, b.n);
      this.stats.draws++; this.stats.inst += b.n;
    }
  }

  scene(E, L, np) {
    const gl = this.gl, c = this.cam, P = this.P;
    this.stats.draws = this.stats.inst = 0;
    let n = 0;
    for (const b of this.bk) if (b.n) {
      if ((n + b.n) * 16 > this.inst.length) { const a = new Float32Array(this.inst.length * 2); a.set(this.inst); this.inst = a; this.grow = 1; }
      this.inst.set(b.a.subarray(0, b.n * 16), n * 16); b.o = n; n += b.n;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // Front to back by layer: stacks, ground, shadows, sky. Hidden pixels are never shaded.
    gl.useProgram(P.stack.p); this._env(P.stack.u, E); gl.uniform1f(P.stack.u.uShadow, 0);
    gl.bindVertexArray(this.vaoS); gl.bindBuffer(gl.ARRAY_BUFFER, this.instB);
    if (this.grow) { gl.bufferData(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW); this.grow = 0; }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.inst, 0, n * 16);
    this._stacks(false);

    gl.useProgram(P.land.p); this._env(P.land.u, E);
    gl.uniform3f(P.land.u.uCam, c.x, c.y, c.s); gl.uniform4f(P.land.u.uRiver, L.ra, L.rb, L.seed % 97, 0);
    gl.uniform3fv(P.land.u.uGround, E.ground); gl.uniform1f(P.land.u.uSnap, (Math.floor(c.s / 12) - Math.round(E.back / 12)) * 12);
    gl.bindVertexArray(this.vaoG); gl.drawElements(gl.TRIANGLES, this.gn, gl.UNSIGNED_SHORT, 0);

    gl.useProgram(P.stack.p); gl.uniform1f(P.stack.u.uShadow, 1);
    gl.bindVertexArray(this.vaoS); gl.bindBuffer(gl.ARRAY_BUFFER, this.instB);
    gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4);
    this._stacks(true); gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.useProgram(P.sky.p); this._env(P.sky.u, E); gl.uniform3fv(P.sky.u.uTop, E.top); gl.uniform3fv(P.sky.u.uMid, E.mid);
    gl.uniform3fv(P.sky.u.uSunC, E.sunC); gl.uniform1f(P.sky.u.uHead, E.head);
    gl.bindVertexArray(this.vaoN); gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (np) {
      gl.useProgram(P.dots.p); this._env(P.dots.u, E); gl.uniform1f(P.dots.u.uT, this.H / 2);
      gl.bindVertexArray(this.vaoP); gl.bindBuffer(gl.ARRAY_BUFFER, this.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pd, 0, np * 8);
      gl.drawArrays(gl.POINTS, 0, np);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(P.post.p); gl.uniform4fv(P.post.u.uFlash, E.flash);
    gl.bindVertexArray(this.vaoN); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** One UI quad. u < 0 = solid colour. */
  quad(x, y, w, h, u, v, uw, vh, col, a = 1) {
    if (this.un >= 1500) return;
    const d = this.ud, o = this.un++ * 12;
    d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h; d[o + 4] = u; d[o + 5] = v; d[o + 6] = uw; d[o + 7] = vh;
    d[o + 8] = (col >> 16) / 255; d[o + 9] = (col >> 8 & 255) / 255; d[o + 10] = (col & 255) / 255; d[o + 11] = a;
  }
  flushUI() {
    if (!this.un) return;
    const gl = this.gl;
    gl.useProgram(this.P.ui.p); gl.uniform2f(this.P.ui.u.uRes, this.W, this.H);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vaoU); gl.bindBuffer(gl.ARRAY_BUFFER, this.ub); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ud, 0, this.un * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.un);
  }
}

function program(gl, vs, fs, name) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(name + ': ' + gl.getShaderInfoLog(o));
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(name + ': ' + gl.getProgramInfoLog(p));
  const u = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}
