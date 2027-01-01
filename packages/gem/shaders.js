// GLSL: the vertex shader (VS) and one fragment shader per pass (FS).

import { MAX_BUBBLES, SPECKS } from './geometry.js';
import { SCARS } from './wear.js';
import { MIRROR_STEPS } from './metal.js';
import { WAYS } from './optics.js';
import { PLACE_GLSL } from './places.js';

export const VS = `#version 300 es
out vec2 vUv;
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,0,1);}`;
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
in vec2 vUv;out vec4 o;uniform bool uEnc;
// Samples are averaged as c/(1+max c), close to what the tone map shows, so the edge of a light far brighter than
// white is as smooth as any other edge. fold/unfold work on colour weighted by coverage a.
float peak(vec3 c){return max(c.r,max(c.g,c.b));}
vec4 fold(vec3 c,float a){return vec4(c/(1.+peak(c)),a);}
vec3 unfold(vec4 t){if(t.a<=0.)return vec3(0);vec3 c=t.rgb/t.a;return c/max(1.-peak(c),1e-3);}
vec3 dec(vec3 c){return uEnc?c/max(1.-c,vec3(1e-3)):c;}
vec3 enc(vec3 c){return uEnc?c/(1.+c):c;}
`;
// Each channel takes this share of the channels' mean before the curve, as film dyes do: a bright pure red then runs
// through orange towards white instead of sticking at (1,0,0) as one flat colour. packages/reference/render.py has its own copy.
const BLEED = 0.05;
const CURVE = `
vec3 bleed(vec3 x){return mix(x,vec3(dot(x,vec3(1./3.))),float(${BLEED}));}
vec3 reinhard(vec3 x){return x/(1.+peak(x));}
`;
/**
 * GLSL that undoes CURVE, for a reader of the core's picture that needs the radiance back. It is exact for `tone: 'reinhard'`,
 * `sat: 1`, `exp: 1` and no glow, on colour that is linear again and not premultiplied: unbleed(unreinhard(c, most)).
 * At white the curve has no inverse: `most` is the brightest radiance that is told apart.
 */
export const UNCURVE = `
vec3 unreinhard(vec3 c,float most){return c/max(1.-max(c.r,max(c.g,c.b)),1./(most+1.));}
vec3 unbleed(vec3 x){return max(x-float(${BLEED})*dot(x,vec3(1./3.)),0.)/float(${1 - BLEED});}
`;
/**
 * GLSL that finds where a ray enters and leaves the solid of buildGeometry(). A surface is told by an ivec2: a plane's
 * place in the arrays, or DOME. `round` adds the ellipsoid of a cabochon; it is not a uniform, because a branch that
 * is never taken still makes every other cut 4-8% slower to draw.
 */
export const solid = round => (round ? '#define ROUND\n' : '') + `
// the planes n·x <= d in fours, one component per array, so a ray meets four of them in one step
uniform vec4 uPX[30],uPY[30],uPZ[30],uPD[30];uniform int uNQ;
vec3 facet(ivec2 f){return vec3(uPX[f.x][f.y],uPY[f.x][f.y],uPZ[f.x][f.y]);}
// Distances at which the line q + t·e goes into the unit ball and out of it; into > out when it misses. Measured from
// the point nearest the centre, since the usual b² - ac loses the rays that only graze the outline to rounding.
vec2 ball(vec3 q,vec3 e){
 float a=dot(e,e),b=dot(q,e)/a;vec3 h=q-b*e;float s=1.-dot(h,h);
 if(s<0.)return vec2(1e20,-1e20);
 s=sqrt(s/a);return vec2(-b-s,-b+s);
}
#ifdef ROUND
// its centre and 1 / its half-axes
uniform vec3 uDomeC,uDomeI;
const ivec2 DOME=ivec2(0,-1);
vec2 dome(vec3 p,vec3 d){return ball((p-uDomeC)*uDomeI,d*uDomeI);}
#endif
// Unit normal, outward, of surface f at its point x.
vec3 normal(ivec2 f,vec3 x){
#ifdef ROUND
 if(f.y<0)return normalize((x-uDomeC)*uDomeI*uDomeI);
#endif
 return facet(f);
}
// Whether the ray O + t·D from outside meets the solid, and the distance and the surface where it does.
bool enter(vec3 O,vec3 D,out float tN,out ivec2 iN){
 tN=-1e20;iN=ivec2(-1);float tF=1e20;
 for(int i=0;i<uNQ;i++)for(int j=0;j<4;j++){
  vec3 n=facet(ivec2(i,j));float dn=dot(n,D),dist=uPD[i][j]-dot(n,O);
  if(abs(dn)<1e-9){if(dist<0.)tF=-1e20;continue;}
  float t=dist/dn;
  if(dn<0.){if(t>tN){tN=t;iN=ivec2(i,j);}}else tF=min(tF,t);
 }
#ifdef ROUND
 vec2 k=dome(O,D);if(k.x>tN){tN=k.x;iN=DOME;}tF=min(tF,k.y);
#endif
 return iN.x>=0&&tN<=tF&&tF>=0.;
}
// The surface a ray from inside leaves through, and the distance to it: the plane with the largest 1/distance, or the dome.
ivec2 leave(vec3 pos,vec3 dir,out float t){
 float best=0.;ivec2 f=ivec2(-1);
 for(int i=0;i<uNQ;i++){
  vec4 x=uPX[i],y=uPY[i],z=uPZ[i];
  vec4 k=(x*dir.x+y*dir.y+z*dir.z)/max(uPD[i]-x*pos.x-y*pos.y-z*pos.z,1e-7);
  float m=max(max(k.x,k.y),max(k.z,k.w));
  if(m>best){best=m;f=ivec2(i,k.x==m?0:k.y==m?1:k.z==m?2:3);}
 }
#ifdef ROUND
 float k=1./max(dome(pos,dir).y,1e-7);if(k>best){best=k;f=DOME;}
#endif
 t=1./max(best,1e-9);return f;
}
`;
const ACES = `vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}`;
/**
 * The place around the gem, without the gem but with its shadow: the colour as it is shown, linear.
 * Lengths are those of places.js; uK is the length of one of them.
 */
export const placeFS = kind => HEAD + solid(kind.includes('ROUND')) + PLACE_GLSL + ACES + `
const float NEAR_BLUR=2.;
uniform int uKind,uPersp,uTurns;uniform float uR,uK,uView,uCamD,uUp,uFloor,uCeil;uniform vec2 uJit,uTurn;uniform mat3 uV,uM;uniform vec4 uLamp[RAYS];
uniform sampler2D uPhoto,uTop;uniform vec3 uSun,uGrain;uniform vec2 uFar;uniform int uDusk;uniform float uNear;
float dice(vec2 p){p=fract(p*vec2(.1031,.103));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float cloud(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(dice(i),dice(i+vec2(1,0)),f.x),mix(dice(i+vec2(0,1)),dice(i+vec2(1,1)),f.x),f.y);}
// How much lighter or darker the top of a table is at m, in mm, for its weave, its pores or its grains: uGrain = the
// size of the finest of them in mm, how many times longer they are along x, and how strong. w = the width, in mm, that
// a pixel or the blur of the lens covers there: what is smaller than that does not show, so a top seen from far is
// even, and one seen from near shows its finest grain where it is sharp and only the coarser before and behind.
float grain(vec2 m,float w){
 float sum=0.;m.x/=uGrain.y;
 for(int i=0;i<5;i++){float size=uGrain.x*exp2(float(i));sum+=(cloud(m/size+float(i)*17.3)-.5)*smoothstep(.5,3.,size/w)*.35;}
 return 1.+sum*uGrain.z;
}
float open(vec3 x){                       // the share of the light, or the light, that reaches the point x of the floor
 mat3 T=transpose(uM)*uV;vec3 O=T*(x*uK);float sum=0.;
 for(int i=0;i<RAYS;i++){
  vec3 l=uLamp[i].xyz-x*uLamp[i].w,D=T*normalize(l);
  float b=dot(O,D),t;ivec2 f;
  bool lit=b>0.||dot(O,O)-b*b>uR*uR||!enter(O,D,t,f);
  if(lit)sum+=uLamp[i].w>0.?l.y*l.y/pow(dot(l,l),2.):1.;
 }
 return sum/float(RAYS);
}
// 1 on a light square of the face across axis a
float marks(vec3 x,int a){
 vec3 q=vec3(x.x,x.y-uFloor,x.z)/CELL,on=vec3(a==0?0.:1.,a==1?0.:1.,a==2?0.:1.);
 return mod(dot(floor(q+1e-6),on),2.);
}
// the photograph in the direction d, blurred by an angle
vec3 photo(vec3 d,float blur){
 vec3 sum=vec3(0);const float N=12.;float turn=uJit.x*4e3;
 vec3 u=normalize(cross(d,vec3(0,1,0))),v=cross(u,d);
 for(float i=0.;i<N;i++){
  float r=blur*2.*sqrt((i+.5)/N),f=i*2.39996+turn;vec3 e=normalize(d+r*(cos(f)*u+sin(f)*v));
  sum+=min(textureLod(uPhoto,vec2(atan(e.z,e.x)*.15915494+.5,acos(clamp(e.y,-1.,1.))*.31830989),blur*120.>1.?1.:0.).rgb,uFar.x);
 }
 return sum/N*uFar.y;
}
void main(){
 vec2 p=(vUv+uJit)*2.-1.;p.y-=uUp;
 vec3 o0=uPersp==1?vec3(0,0,uCamD):vec3(p*uView,uCamD),d0=uPersp==1?normalize(vec3(p*uView,-1)):vec3(0,0,-1);
 mat3 W=transpose(uV);vec3 e=W*o0/uK,d=W*d0;
 if(uKind==2){
  float t=(uFloor-e.y)/min(d.y,-1e-4);vec2 q=(e+d*t).xz;float rad=length(q),far=length(e);
  // Sharp at the gem, as a lens focused on it; a share of the picture. The nearer a lens is to what it is focused on,
  // the more it blurs what lies before and behind: up to NEAR_BLUR times, or a small stone would lie in a haze.
  float blur=.03*min(uNear,NEAR_BLUR)*min(abs(1.-far/t),.75);
  float w=clamp(fwidth(rad)*max(1.,blur*1.6/fwidth(vUv.x)),1e-4,2.),on=d.y<-1e-4?smoothstep(-w,w,TABLE-rad):0.;
  vec2 uv=q/5.+.5,s=vec2(max(1.,blur*2.5/fwidth(vUv.x)));vec2 dx=dFdx(uv)*s,dy=dFdy(uv)*s;
  vec3 c=on<1.?photo(d,blur*2.*uView):vec3(0);
  if(on>0.){float l=open(vec3(q.x,uFloor+1e-3,q.y));if(uDusk==1)l*=.35+.75*exp(-rad*rad/9.);vec3 top=textureGrad(uTop,uv,dx,dy).rgb;
   if(uGrain.z>0.)top*=grain(q*MM,max(length(dFdx(q)),length(dFdy(q)))*MM*max(1.,blur/fwidth(vUv.x)));
   c=mix(c,top*uSun*l,on);}
  o=vec4(aces(c),1);return;
 }
 // the camera may stand outside the room: only the faces beyond the gem are drawn
 vec3 far=(mix(vec3(-HALF,uFloor,-HALF),vec3(HALF,uCeil,HALF),step(0.,d))-e)/(d+vec3(equal(d,vec3(0)))*1e-9);
 int a=far.x<far.y&&far.x<far.z?0:far.y<far.z?1:2;vec3 x=e+d*(a==0?far.x:a==1?far.y:far.z);
 bool ground=a==1;float rad=length(x.xz),disc=2.3,rim=0.;vec3 y=x;
 if(uTurns==1&&ground){
  if(rad<disc)y.xz=vec2(uTurn.x*x.x-uTurn.y*x.z,uTurn.y*x.x+uTurn.x*x.z);
  rim=exp(-pow((rad-disc)/.018,2.));
 }
 float lit=ground?open(vec3(x.x,uFloor+1e-3,x.z))*(uKind==0?30.:26.):.25*exp(-(x.y-uFloor)/2.5),m=marks(y,a);
 if(uKind==0){if(!ground)lit*=.45;o=vec4((.006+.034*lit+.8*m*(.004+.04*lit))*vec3(.96,1,1.06),1);}
 else o=vec4((m>0.?.24:.085)*(1.-.8*rim)*(.05+.62*lit)*vec3(1,1,1.02),1);
}`;
/** The gem's shader. `kind` is 'gem' and the parts it needs, ROUND, MILK, MOTTLE, PATCHES, BUBBLES, OPAL and UNDER, which are not uniforms as told at solid(). */
export const gemFS = kind => HEAD + ['MILK', 'MOTTLE', 'PATCHES', 'BUBBLES', 'OPAL', 'UNDER'].map(part => kind.includes(part) ? `#define ${part}\n` : '').join('') + solid(kind.includes('ROUND')) + `
uniform float uR;uniform mat3 uM;
uniform float uView,uUp;uniform vec2 uJit;uniform int uPersp;uniform float uCamD;uniform int uDof;uniform vec2 uLens;uniform float uFocD;
uniform sampler2D uEnv;uniform mat3 uEnvM;uniform float uEnvI;uniform float uHS;
uniform vec3 uAbs;uniform int uPol;uniform vec3 uAbs2;uniform float uFl;uniform float uSk;uniform int uBn;uniform int uNS;uniform float uCA,uCB;uniform int uSub;uniform float uU;uniform int uBgEnv;
const float PI=3.14159265359;
float lobe(float x,float m,float a,float b){float t=(x-m)/(x<m?a:b);return exp(-.5*t*t);}
// linear sRGB of a monochromatic light of wavelength l (nm): an analytic fit to the CIE 1931 matching functions
vec3 cie(float l){
 float X=1.056*lobe(l,599.8,37.9,31.)+.362*lobe(l,442.,16.,26.7)-.065*lobe(l,501.1,20.4,26.2);
 float Y=.821*lobe(l,568.8,46.9,40.5)+.286*lobe(l,530.9,16.3,31.1);
 float Z=1.217*lobe(l,437.,11.8,36.)+.681*lobe(l,459.,26.,13.8);
 return max(vec3(3.2406*X-1.5372*Y-.4986*Z,-.9689*X+1.8758*Y+.0415*Z,.0557*X-.204*Y+1.057*Z),0.);
}
// Wavelength s of uNS sits at offset u in the s-th of uNS equal bands of 410-690 nm (stratified). u is uU plus
// j/uSub², where j numbers this fragment within its uSub × uSub block, so the block covers uSub² offsets. The block
// is the supersample block that fin averages, or 2 × 2 output pixels in a drawToCanvas without supersampling: on a
// screen whose pixels can be seen, a dither of hues that looks like an interlaced picture until comp evens it out.
float waveOffset(){ivec2 q=ivec2(gl_FragCoord.xy)%uSub;return fract(uU+float(q.y*uSub+q.x)/float(uSub*uSub));}
float wavelength(int s,float u){return 410.+(float(s)+u)*280./float(uNS);}
// The environment, blurred by lod where it has mipmaps (see blurable() in the renderer).
#ifdef UNDER
uniform vec4 uUnder;
#endif
vec3 blurred(vec3 d,float lod){
 vec3 e=uEnvM*d;
 vec2 uv=vec2(atan(e.z,e.x)*(.5/PI)+.5,acos(clamp(e.y,-1.,1.))/PI);
 vec3 c=textureLod(uEnv,uv,lod).rgb;
#ifdef UNDER
 c+=uUnder.w*smoothstep(.7,.85,dot(d,uUnder.xyz));
#endif
 return c*uEnvI*(1.-uHS*smoothstep(.90,.985,d.z));
}
vec3 env(vec3 d){return blurred(d,0.);}
#ifdef MILK
uniform float uMilk,uWall;uniform vec3 uWay[${WAYS.length}],uGlow[${2 * WAYS.length}];
// The light that scattering has spread evenly over all directions at the point x inside, for the absorption a: what
// diffuses in from the two ends of each line of WAYS through x, where the blurred environment (uGlow) shines on the
// surface. Along one line this is the exact answer for a slab whose light falls off by k per unit length and whose
// surfaces, which throw most of the light back inside, stand as if far further out. The lines are averaged, near ends first.
// k² is a third of the 3·a·s of diffusion, as light is lost along three axes at once; with all of it the stone comes out too dark.
vec3 seeped(vec3 x,vec3 a){
 a=max(a,1e-4);vec3 s=a+uMilk,k=sqrt(a*s),far=uWall/s,kf=k*far,lit=vec3(0),all=vec3(0);
 for(int i=0;i<${WAYS.length};i++){
  float t,u;leave(x,uWay[i],t);leave(x,-uWay[i],u);
  vec3 p=exp(-k*t),q=exp(-k*u),pp=p*p,qq=q*q,w=1./(t+far)+1./(u+far);
  lit+=w*(uGlow[2*i]*p*(1.-qq+kf*(1.+qq))+uGlow[2*i+1]*q*(1.-pp+kf*(1.+pp)))/((1.+kf*kf)*(1.-pp*qq)+2.*kf*(1.+pp*qq));
  all+=w;
 }
 return lit/all;
}
#endif
float fres(float ci,float eta){
 float s2=(1.-ci*ci)/(eta*eta); if(s2>=1.) return 1.;
 float ct=sqrt(1.-s2);
 float rs=(ci-eta*ct)/(ci+eta*ct), rp=(eta*ci-ct)/(eta*ci+ct);
 return .5*(rs*rs+rp*rp);
}
#ifdef BUBBLES
// Each bubble: its centre and 1 / its radius; the axis it is squeezed along and by how much, 1 / flat - 1.
uniform vec4 uBubC[${MAX_BUBBLES}],uBubA[${MAX_BUBBLES}];uniform int uBubN;
// turns bubble i into the unit ball
vec3 unsqueeze(int i,vec3 v){vec4 a=uBubA[i];return (v+a.xyz*a.w*dot(a.xyz,v))*uBubC[i].w;}
vec3 rind(int i,vec3 x){return normalize(unsqueeze(i,unsqueeze(i,x-uBubC[i].xyz)));}
// The first bubble but \`but\` that the ray from p along d meets before the distance t, which then ends there; or -1.
int strike(vec3 p,vec3 d,int but,inout float t){
 int hit=-1;
 for(int i=0;i<uBubN;i++){
  if(i==but)continue;
  float s=ball(unsqueeze(i,p-uBubC[i].xyz),unsqueeze(i,d)).x;
  if(s>0.&&s<t){t=s;hit=i;}
 }
 return hit;
}
#endif
vec3 absorbed(vec3 d){return uPol==1?mix(uAbs,uAbs2,1.-d.y*d.y):uAbs;}
#if defined(MOTTLE)||defined(PATCHES)||defined(OPAL)
uniform highp sampler3D uSpecks;
// smooth noise, 0-1, with one value of uSpecks per unit cell; computed here instead, it would take seconds to compile
float noise(vec3 x){vec3 c=floor(x),f=x-c;return texture(uSpecks,(c+f*f*f*(f*(f*6.-15.)+10.)+.5)/float(${SPECKS})).r;}
#endif
#if defined(MOTTLE)||defined(PATCHES)
#define UNEVEN
#ifdef MOTTLE
uniform float uMottle;
#endif
#ifdef PATCHES
uniform float uPatch;
#endif
// How much more than its mean the gem absorbs at x.
float mottled(vec3 x){
 float e=0.;
#ifdef MOTTLE
 {// clouds, drawn out along one slanted direction and bent by a coarser noise, then patches with an edge, then fibres and grain
  vec3 q=vec3(.8*x.x+.6*x.z,x.y,.8*x.z-.6*x.x);
  q+=.5*(vec3(noise(q*1.3+7.),noise(q*1.3+31.),noise(q*1.3+53.))-.5);
  float n=.42*(noise(q*vec3(1.4,2.2,2.4)+11.)-.5);
  float a=noise(q*vec3(3.4,5.,5.4)+23.),b=noise(q*vec3(8.,15.,16.)+41.),c=noise(q*vec3(17.,29.,31.)+3.);
  e+=uMottle*6.*(n+.1*(smoothstep(.4,.6,a+.3*(b-.5))-.5)+.2*(b-.5)+.2*(c-.5));}
#endif
#ifdef PATCHES
 {// a few tones side by side, with a soft edge between them, and faint clusters of small specks
  vec3 y=x+.12*(vec3(noise(x*5.+7.),noise(x*5.+31.),noise(x*5.+53.))-.5);
  float n=.45*(smoothstep(.36,.64,noise(y*2.24+11.))-.5)+.3*(smoothstep(.41,.69,noise(y*3.64+23.))-.4)+.2*(noise(x*4.+3.)-.5);
  n+=.35*smoothstep(.55,.85,.7*noise(x*21.+41.)+.3*noise(x*43.+9.))*smoothstep(.5,.75,noise(x*2.4+19.));
  e+=uPatch*6.*n;}
#endif
 return exp(e);
}
// The same, averaged over the stretch of length t from p along d.
float mottledAlong(vec3 p,vec3 d,float t){return .25*(mottled(p+d*t*.12)+mottled(p+d*t*.37)+mottled(p+d*t*.63)+mottled(p+d*t*.88));}
#endif
#if defined(BUBBLES)||defined(OPAL)
// The light coming in through the surface of the stone along a ray that is followed no further than to there, a distance t away.
vec3 arriving(vec3 p,vec3 d,float eta,float lod,out float t){
 ivec2 f=leave(p,d,t);vec3 n=normal(f,p+d*t);float F=fres(dot(d,n),1./eta);
 vec3 e=F*blurred(uM*reflect(d,n),lod);if(F<1.)e+=(1.-F)*blurred(uM*refract(d,-n,eta),lod);
 return e;
}
#endif
#ifdef BUBBLES
vec3 glimpse(vec3 p,vec3 d,float eta){float t;vec3 e=arriving(p,d,eta,0.,t);return e*exp(-absorbed(d)*t);}
#endif
#ifdef OPAL
uniform float uOpal,uSoft,uSize,uShare,uCrowd,uGain,uVeil,uGloss;uniform vec2 uHues;
vec4 speck(ivec3 c){return texelFetch(uSpecks,c&(${SPECKS}-1),0);}
// The flake that q lies in, a cell round one point in every unit cube, and how far q is from its border.
ivec3 flakeAt(vec3 q,out float edge){
 ivec3 c=ivec3(floor(q-.5)),id=c;float best=1e9,next=1e9;
 for(int i=0;i<8;i++){
  ivec3 g=c+ivec3(i&1,i>>1&1,i>>2);vec4 h=speck(g);
  vec3 v=vec3(g)+.5+.8*(h.gba-.5)-q;float s=dot(v,v)-.35*h.r;
  if(s<best){next=best;best=s;id=g;}else next=min(next,s);
 }
 edge=next-best;return id;
}
// The light that the flakes along the first stretch of a ray mirror. They are looked for at a few depths under the surface,
// each with flakes of a size of its own. lost = what the stone takes per unit of length, haze = the light its cloudiness
// gives back; kept = the share of the light that passes all flakes, sent = the share that they mirror.
vec3 play(vec3 p,vec3 d,float tx,float eta,vec3 lost,vec3 haze,out vec3 kept,out vec3 sent){
 vec3 lit=vec3(0);kept=vec3(1);sent=vec3(0);
 const float deep[5]=float[5](.01,.03,.055,.1,.18),fine[5]=float[5](3.2,1.,6.,1.7,.6);
 for(int j=0;j<5;j++){
  float m=deep[j];if(m>=tx)break;
  // noise frays the borders of the cells
  vec3 x=p+d*m,y=x*fine[j]/uSize+float(j)*9.3;
  y+=.9*(vec3(noise(y*.9+7.),noise(y*.9+31.),noise(y*.9+53.))-.5)+.4*(vec3(noise(y*3.1+3.),noise(y*3.1+17.),noise(y*3.1+43.))-.5);
  float edge;ivec3 id=flakeAt(y,edge);vec4 h=speck(id+ivec3(5,11,17)),k=speck(id+ivec3(19,3,23));
  float dense=smoothstep(.3,.75,noise(x*2.3+13.)*.65+noise(x*5.1+29.)*.35);
  if(k.r>uShare*(.25+1.5*dense))continue;
  // Its layers lie within 33° of level, as cutters turn the stone to show the most colour from above. Those of a crowd lie
  // nearly alike and flash together.
  float c=1.-h.r*.16,s=sqrt(1.-c*c),turn=2.*PI*h.g;
  vec3 up=vec3(s*cos(turn),c,s*sin(turn)),near=vec3(noise(x*1.7+71.),noise(x*1.7+97.),noise(x*1.9+83.))-.5;
  up=normalize(mix(up,normalize(vec3(near.x*1.3,1.,near.y*1.3)),.75*uCrowd));
  float hue=mix(h.b,clamp(.5+1.6*near.z+.35*(h.b-.5),0.,1.),.85*uCrowd);
  // within a flake the spacing of the layers drifts, and stripes of it mirror less
  vec3 along=vec3(cos(k.b*6.3),.3,sin(k.b*6.3)),q=y*1.4+along*dot(y,along)*11.;
  float stripe=mix(1.,smoothstep(.3,.62,noise(q)*.6+noise(q*2.7+5.)*.4),uCrowd),rim=smoothstep(0.,.06+.45*uCrowd,edge-.3*uCrowd*noise(q*1.9+21.)),drift=noise(y*1.3+61.)-.5;
  // Bragg's law: the wavelength mirrored falls with the cosine of the angle to the layers
  float l=mix(uHues.x,uHues.y,hue)*(1.+.12*drift)*abs(dot(d,up));
  vec3 back=1.-exp(-uOpal*(.25+.75*k.g)*stripe*rim*cie(l)/vec3(2.5,1.6,1.9));
  float t;vec3 r=reflect(d,up),w=kept*back*exp(-lost*m),e=arriving(x,r,eta,uSoft,t),z=exp(-lost*(min(t,m*2.)+uVeil));
  // a flake that faces the dark does not show as a hole in the glow around it
  lit+=w*(max(e*uGain,haze)*z+haze*(1.-z));sent+=w;kept*=1.-back;
 }
 return lit;
}
#endif
void main(){
 vec2 p=(vUv+uJit)*2.-1.;p.y-=uUp;
 vec3 ro,rd;
 if(uPersp==1){
  ro=vec3(0,0,uCamD);rd=normalize(vec3(p*uView,-1.));
  // thin lens: every point on the lens sees the pixel's point on the focal plane
  if(uDof==1){vec3 f=ro+rd*(uFocD/-rd.z);ro+=vec3(uLens,0);rd=normalize(f-ro);}
 }
 else{ro=vec3(p*uView,uCamD);rd=vec3(0,0,-1);}
 vec4 bg=uBgEnv==1?fold(env(rd),1.):vec4(0);
 mat3 Mi=transpose(uM);
 vec3 O=Mi*ro,Dd=Mi*rd;
 float b=dot(O,Dd),c=dot(O,O)-uR*uR;
 if(b*b-c<0.){o=bg;return;}
 float tN;ivec2 iN;
 if(!enter(O,Dd,tN,iN)){o=bg;return;}
 vec3 X=O+Dd*tN,N=normal(iN,X);float ci=-dot(Dd,N);
#ifdef OPAL
 vec3 eR=blurred(uM*reflect(Dd,N),uGloss);
#else
 vec3 eR=env(uM*reflect(Dd,N));
#endif
 vec3 col=vec3(0);
 // the weights are normalised per u, so their sum over s stays white for every u
 float u=waveOffset();vec3 sum=vec3(0);
 if(uNS>1){for(int s=0;s<uNS;s++)sum+=cie(wavelength(s,u));sum=mix(sum,vec3(1),vec3(equal(sum,vec3(0))));}
 for(int s=0;s<uNS;s++){
  float eta=uCA;vec3 w=vec3(1);
  if(uNS>1){float l=wavelength(s,u),m=l*.001;eta+=uCB/(m*m);w=cie(l)/sum;}
  float F=fres(ci,eta);col+=w*F*eR;
  vec3 dir=refract(Dd,N,1./eta),pos=X,thr=w*(1.-F);
#ifdef MILK
  // A cloudy stone is dark enough to show what a ray leaves out, and rays given up by the weight of their wavelength leave it tinted.
  float least=.002*peak(w);
#else
  const float least=.02;
#endif
  int k=0;
#ifdef BUBBLES
  int last=-1;
#endif
  for(;k<uBn;k++){
   float tx;ivec2 ix=leave(pos,dir,tx);
   if(ix.x<0)break;
#ifdef BUBBLES
   last=strike(pos,dir,last,tx);
#endif
#ifdef MILK
   {
    // what gets through is written as 1 - gone below: held in a variable of its own it makes a stone with bubbles 7-10% slower
    vec3 ab=absorbed(dir);
#ifdef UNEVEN
    vec3 even=ab;ab*=mottledAlong(pos,dir,tx);
#endif
    vec3 lost=ab+uMilk,gone=1.-exp(-lost*tx);
    // the scattered light is taken from the mean depth at which this stretch scatters
    float m=uMilk+dot(ab,vec3(1./3.)),q=exp(-m*tx),depth=m*tx<.01?.5*tx:1./m-tx*q/(1.-q);
#ifdef UNEVEN
    // the scattered light has the colour of where it is scattered
    vec3 near=even*mottled(pos+dir*depth);
#else
    vec3 near=ab;
#endif
#ifdef OPAL
    vec3 haze=uMilk/lost*seeped(pos+dir*depth,near),kept,sent;
    kept=vec3(1);sent=vec3(0);if(k==0)col+=thr*play(pos,dir,tx,eta,lost,haze,kept,sent);vec3 past=(1.-gone)*kept;gone=1.-past-sent;
    col+=thr*gone*haze;
#else
    col+=thr*gone*uMilk/lost*seeped(pos+dir*depth,near);
#endif
    if(uFl>0.){vec3 a=thr*gone*ab/lost*env(uM*dir);col.r+=uFl*(a.g+a.b);}
#ifdef OPAL
    thr*=past;
#else
    thr*=1.-gone;
#endif
    pos+=dir*tx;
   }
#else
#ifdef OPAL
   vec3 kept=vec3(1),sent;if(k==0)col+=thr*play(pos,dir,tx,eta,absorbed(dir),vec3(0),kept,sent);
#endif
   // pleochroism: the absorption depends on the angle between the ray and the optical axis (y)
   vec3 t0=thr;
#ifdef UNEVEN
   thr*=exp(-absorbed(dir)*tx*mottledAlong(pos,dir,tx));
#else
   thr*=exp(-absorbed(dir)*tx);
#endif
   pos+=dir*tx;
   // fluorescence: green and blue absorbed on this stretch come back as deep red
   if(uFl>0.){vec3 a=(t0-thr)*env(uM*dir);col.r+=uFl*(a.g+a.b);}
#ifdef OPAL
   thr*=kept;
#endif
#endif
   // silk: needles lying in the plane across the axis, three directions 60° apart, scatter a share that grows with
   // the stretch's length. A needle keeps a ray's angle to its own direction and spreads it around the cone of that
   // angle, so the light seen comes from three more points on each needle's cone (turned a quarter, half and three
   // quarters of a turn about the needle).
   if(uSk>0.){
    float sc=1.-exp(-uSk*tx);vec3 e=vec3(0);
    for(int j=0;j<3;j++){
     float a=float(j)*PI/3.;vec3 ax=vec3(cos(a),0,sin(a)),pa=dot(dir,ax)*ax,u=dir-pa,v=cross(ax,dir);
     e+=env(uM*(pa+v))+env(uM*(pa-u))+env(uM*(pa-v));
    }
    col+=thr*sc*e/9.;thr*=1.-sc;
   }
#ifdef BUBBLES
   // A bubble splits the ray into one thrown back and one that goes on behind it; the stronger is followed. What is thrown
   // back inside the bubble is left in the ray behind it.
   if(last>=0){
    vec3 n=rind(last,pos),back=reflect(dir,n);float F=fres(-dot(dir,n),1./eta);
    if(F<1.){
     vec3 d=refract(dir,n,eta);
     vec3 x=pos+d*ball(unsqueeze(last,pos-uBubC[last].xyz),unsqueeze(last,d)).y;
     vec3 on=refract(d,-rind(last,x),1./eta);
     if(F<.5){col+=thr*F*glimpse(pos,back,eta);pos=x;dir=on;}
     else{col+=thr*(1.-F)*glimpse(x,on,eta);dir=back;}
     thr*=max(F,1.-F);
    }else dir=back;
    if(peak(thr)<least)break;
    continue;
   }
#endif
   vec3 n=normal(ix,pos);float c2=dot(dir,n);
   float Fi=fres(c2,1./eta);
#ifdef OPAL
   if(Fi<1.)col+=thr*(1.-Fi)*blurred(uM*refract(dir,-n,eta),uGloss);
#else
   if(Fi<1.)col+=thr*(1.-Fi)*env(uM*refract(dir,-n,eta));
#endif
   thr*=Fi;dir=reflect(dir,n);
   if(peak(thr)<least)break;
  }
  col+=thr*env(uM*dir)*.5;
 }
 o=fold(col,1.);
}`;
/**
 * GLSL, after solid(), that finds where a ray meets a bar with its edges rounded (rounding() in geometry.js): the nearest
 * of its flat faces, each as far as its edges begin to turn, and of the rods of radius uRound with round ends that lie
 * along its edges.
 */
export const ROUNDED = `
uniform vec3 uEdgeA[12],uEdgeB[12];uniform float uRound;
// Whether the ray O + t·D from outside meets the bar, and the distance and the unit normal where it does.
bool meet(vec3 O,vec3 D,out float t,out vec3 n){
 // Every crossing is worked out as the distance s from the point C of the ray nearest the middle of the bar, and not
 // from the eye: numbers as small as the bar keep more of their digits. The eye is at s = back.
 float back=dot(O,D),best=1e20;vec3 C=O-back*D;
 t=1e20;n=vec3(0);
 for(int i=0;i<uNQ;i++)for(int j=0;j<4;j++){
  vec3 f=facet(ivec2(i,j));float dn=dot(f,D);
  if(dn>-1e-9)continue;
  float s=(uPD[i][j]-dot(f,C))/dn;
  if(s<back)continue;
  vec3 x=C+D*s;bool flat_=true;
  for(int a=0;a<uNQ;a++)for(int b=0;b<4;b++){
   if(a==i&&b==j)continue;
   vec3 g=facet(ivec2(a,b));
   if(dot(g,x)>uPD[a][b]-uRound*(1.-dot(f,g))+1e-6)flat_=false;
  }
  // Outside this face there is nothing of the bar, so no rod is met before it. Beside its end a rod lies so little
  // under it that rounding would make the rod the nearer one, and the normal that of the rod.
  if(flat_){t=s-back;n=f;return true;}
 }
 for(int e=0;e<12;e++){
  vec3 A=uEdgeA[e],ax=uEdgeB[e]-A,w=C-A;float len=length(ax);ax/=len;
  vec3 dp=D-dot(D,ax)*ax,wp=w-dot(w,ax)*ax;
  float a=dot(dp,dp),along;
  if(a>1e-12){
   // measured from the point of the ray nearest the rod's axis, as in ball()
   float b=dot(wp,dp)/a;vec3 near=wp-b*dp;float h=uRound*uRound-dot(near,near);
   if(h<0.)continue;
   float s=-b-sqrt(h/a);along=dot(w+D*s,ax);
   if(along>=0.&&along<=len){if(s>back&&s<best){best=s;n=(wp+dp*s)/uRound;}continue;}
  }else{if(dot(wp,wp)>uRound*uRound)continue;along=dot(D,ax)>0.?-1.:len+1.;}
  vec3 q=C-(along<0.?A:A+ax*len);
  float s=ball(q/uRound,D/uRound).x;
  if(s>back&&s<best){best=s;n=(q+D*s)/uRound;}
 }
 t=best-back;
 return best<1e19;
}
`;
/** How many grains the skin of an uneven face has along a length of 1 (a bar is 1 wide). */
const SKIN_GRAINS = 160;
/** A scratch: how steep its sides are at its rims, as a tangent, and half the width of a fine one of middling width. */
const GROOVE_SLOPE = (0.6).toFixed(4), TICK_WIDTH = (0.0014).toFixed(5);
/**
 * A scratch along the length of a solid: how far from its middle a face still shows it, and how wide the cell is that
 * holds it. A quarter of that width is left free around the middle: the widest scratch and the reach of the faces
 * together are less than that, so that no scratch ends at the wall of its cell.
 */
const DRAG_DEEP = (0.003).toFixed(4), DRAG_CELL = (0.016).toFixed(4);
/** How matt a face is inside a scratch, and how much more matt under a film at `wear` 1: both as `rough`. */
const GROOVE_ROUGH = (0.4).toFixed(4), FILM_ROUGH = (0.16).toFixed(4);
/** A turn by `angle` about a slanted axis, as a GLSL mat3. */
function slanted(angle) {
  const [x, y, z] = [0.48, 0.6, 0.64], c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return `mat3(${[t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c].map(v => v.toFixed(5)).join(',')})`;
}
/**
 * The shader of a solid of metal: no light goes in, and the surface mirrors the place around it. `kind` is 'metal' and the
 * parts it needs: ROUND as in solid(), EDGES for the rounded edges of a bar (rounding() in geometry.js), RIPPLE for
 * uneven faces, WEAR for the film and the scratches that use leaves and STAMP for the marks in the top of a bar.
 * A matt surface is a crowd of mirrors too small to see, each tilted a little (the GGX distribution). A pass looks at TAPS
 * of the tilts that face the eye and takes from the environment, for each, the mean over the directions which that tap
 * stands for, so that a few of them already give an even blur.
 */
export const metalFS = kind => HEAD + ['EDGES', 'RIPPLE', 'WEAR', 'STAMP'].map(part => kind.includes(part) ? `#define ${part}\n` : '').join('') + solid(kind.includes('ROUND')) + `
uniform float uR;uniform mat3 uM;
uniform float uView,uUp;uniform vec2 uJit;uniform int uPersp;uniform float uCamD;uniform int uDof;uniform vec2 uLens;uniform float uFocD;
uniform sampler2D uEnv;uniform mat3 uEnvM;uniform float uEnvI;uniform float uHS;uniform int uBgEnv;
uniform vec3 uMirror[${MIRROR_STEPS}];uniform float uRough,uTexels;uniform vec2 uTilts;
const float PI=3.14159265359;const int TAPS=8;
vec3 blurred(vec3 d,float lod){
 vec3 e=uEnvM*d;
 vec2 uv=vec2(atan(e.z,e.x)*(.5/PI)+.5,acos(clamp(e.y,-1.,1.))/PI);
 return textureLod(uEnv,uv,lod).rgb*uEnvI*(1.-uHS*smoothstep(.90,.985,d.z));
}
// the colour the metal gives to light that meets a mirror of it at the cosine c
vec3 mirrored(float c){float x=clamp(c,0.,1.)*float(${MIRROR_STEPS - 1});int i=min(int(x),${MIRROR_STEPS - 2});return mix(uMirror[i],uMirror[i+1],x-float(i));}
#ifdef EDGES
${ROUNDED}
#endif
#if defined(RIPPLE)||defined(WEAR)
uniform highp sampler3D uSpecks;
// Four smooth fields that have nothing to do with one another, each with one value of uSpecks per unit cell. They tell
// where there is more of a thing and where less, so that no part of the solid is like another.
vec4 fields(vec3 x){vec3 c=floor(x),f=x-c;return texture(uSpecks,(c+f*f*(3.-2.*f)+.5)/${SPECKS}.);}
// What lies turned does not show the cells it is made of along the edges of a bar.
const mat3 TURNED=${slanted(3.7)};
#endif
#ifdef RIPPLE
uniform vec3 uSwell,uLumps;uniform float uSkin;
float speck(ivec3 c){return texelFetch(uSpecks,c&(${SPECKS}-1),0).r;}
// How a smooth field with one value of uSpecks per unit cell changes along each axis at x. The values are mixed here
// and not by the texture, which mixes in steps: between two near points they would show as terraces.
vec3 slope(vec3 x){
 vec3 c=floor(x),f=x-c,u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);ivec3 i=ivec3(c);
 float a=speck(i),b=speck(i+ivec3(1,0,0)),c2=speck(i+ivec3(0,1,0)),d=speck(i+ivec3(1,1,0));
 float e=speck(i+ivec3(0,0,1)),g=speck(i+ivec3(1,0,1)),h=speck(i+ivec3(0,1,1)),k=speck(i+ivec3(1,1,1));
 float low=mix(a,b,u.x),high=mix(c2,d,u.x),low2=mix(e,g,u.x),high2=mix(h,k,u.x);
 return du*vec3(mix(mix(b-a,d-c2,u.y),mix(g-e,k-h,u.y),u.z),mix(high-low,high2-low2,u.z),mix(low2,high2,u.y)-mix(low,high,u.y));
}
// How the height of an uneven face changes at x. The face is highest where it is nearest the middle of the solid: its
// normal leans away from that middle, by uSwell for each unit of distance along each axis, so that it mirrors a wider
// part of the room than a flat one and the room moves across it as it turns. On it lies a skin of grains (uSkin = how
// steep), ${SKIN_GRAINS} to the unit: too small to count, they show as the fine sheen of a casting. Under the grains the
// face has dimples, lumps and waves, each about three times as wide as the last (uLumps = how steep each). How much a
// part of the solid has of each of the four changes slowly from part to part, between half and one and a half times
// (\`more\`): none is smooth, and no two are alike.
vec3 uneven(vec3 x){
 vec4 more=.35+1.3*smoothstep(.3,.7,fields(x*1.3+23.));
 vec3 y=TURNED*x;
 return (uSkin*more.a*slope(y*${SKIN_GRAINS}.+29.)+uLumps.x*more.r*slope(y*53.+3.)+uLumps.y*more.g*slope(y*17.+11.)+uLumps.z*more.b*slope(y*5.5+19.))*TURNED-uSwell*x;
}
#endif
#ifdef WEAR
uniform float uWear;uniform int uScars;
uniform vec4 uScarAt[${SCARS}],uScarTo[${SCARS}];
// A turn about the length of the solid (its x): the faces of a bar then cut the cells of the scratches along it at a slant.
const mat3 ROLLED=mat3(1,0,0,0,.8525,.5227,0,-.5227,.8525);
// How much of a film lies on the face at x, 0-1: what hands and cloths leave, which dulls it. No part is without it,
// a few have much of it, and one passes into the other without a rim. It lies in thin streaks along the length that
// waver, as wiping leaves it.
float film(vec3 x){
 float where=.15+.85*smoothstep(.35,.75,.6*fields(x*.45+11.).g+.4*fields(x*1.9+3.).b);
 vec3 y=vec3(x.x*.9,x.yz*70.+.7*fields(x*.9+17.).rg);
 return where*(.6+.4*smoothstep(.3,.7,.6*fields(y).r+.4*fields(y*vec3(1.7,.37,.37)+9.).a));
}
// A scratch across x: q = where x lies between its sides, -1 to 1, m = how much is left of it towards its ends,
// across = the direction across it. Its sides slope down to its middle.
void scratched(float q,float m,vec3 across,inout vec3 g,inout float groove){
 if(abs(q)>=1.||m<=0.)return;
 g+=${GROOVE_SLOPE}*sqrt(m)*q*across;groove=max(groove,(1.-q*q)*min(1.,4.*m));
}
// The fine scratch of the cell of side \`cell\` around x, on a face that looks towards n. much = the share of the cells
// that have one. Its middle keeps a quarter of the cell away from the sides, and it is no longer than that: it stays
// inside. r and s tell it from the others.
void tick(vec3 x,vec3 n,float cell,float much,inout vec3 g,inout float groove){
 vec3 y=TURNED*x/cell+7.,c=floor(y);ivec3 i=ivec3(c);
 vec4 r=texelFetch(uSpecks,i&(${SPECKS}-1),0),s=texelFetch(uSpecks,(i+ivec3(13,7,19))&(${SPECKS}-1),0);
 if(s.w>=much)return;
 vec3 d=(y-c-.25-.5*r.xyz)*cell*TURNED;
 vec3 t=s.xyz*2.-1.;t-=dot(t,n)*n;float l=dot(t,t);if(l<.02)return;t*=inversesqrt(l);
 float reach=cell*(.08+.17*r.w),al=dot(d,t),up=dot(d,n);vec3 across=cross(n,t);
 scratched(dot(d,across)/(${TICK_WIDTH}*(.5+fract(r.w*7.3))),1.-(al*al+up*up)/(reach*reach),across,g,groove);
}
// The scratch along the length of the solid that the cell around x holds, on a face that looks towards n; x and n are as
// ROLLED has turned them. cell = how long the cell is and how wide, much = the share of the cells that hold a scratch.
// It is from a third of the cell to all of it long. A face that looks along the length shows none.
void drag(vec3 x,vec3 n,vec3 cell,float much,inout vec3 g,inout float groove){
 float l=1.-n.x*n.x;if(l<.5)return;
 vec3 y=x/cell+7.,c=floor(y);ivec3 i=ivec3(c);
 vec4 r=texelFetch(uSpecks,i&(${SPECKS}-1),0),s=texelFetch(uSpecks,(i+ivec3(13,7,19))&(${SPECKS}-1),0);
 if(s.w>=much)return;
 float reach=.15+.35*r.w;
 vec3 d=(y-c-vec3(.5+(s.x-.5)*(1.-2.*reach),.25+.5*r.yz))*cell;
 vec3 t=(vec3(1,0,0)-n.x*n)*inversesqrt(l),across=cross(n,t);
 float al=dot(d,t)/(reach*cell.x),up=dot(d,n)/${DRAG_DEEP};
 if(abs(al)>=1.||abs(up)>=1.)return;
 scratched(dot(d,across)/(${TICK_WIDTH}*(.5+fract(r.w*7.3))),(1.-al*al)*(1.-up*up)*smoothstep(.5,.8,l),across,g,groove);
}
// What use has done to the face at x, which looks towards n: it adds to g how the height changes there, and groove = how
// far inside a scratch x is, 0-1. The longer scratches (uScarAt = middle and half the length, uScarTo = the direction
// across and half the width), each a little bent, and fine scratches of two sizes: some everywhere, more where the
// solid was rubbed. Then the scratches along the length, as sliding leaves them, of three lengths: few in most parts
// and many in some (slid). Where they lie is bent a little (w), so that they are not all of one direction.
void worn(vec3 x,vec3 n,inout vec3 g,inout float groove){
 for(int i=0;i<uScars;i++){
  vec4 at=uScarAt[i],to=uScarTo[i];vec3 d=x-at.xyz;float r2=dot(d,d)/(at.w*at.w);
  if(r2>=1.)continue;
  float ac=dot(d,to.xyz);ac+=.3*(fract(float(i)*.618034)-.5)*(r2*at.w-ac*ac/at.w);
  scratched(ac/to.w,1.-r2,to.xyz,g,groove);
 }
 float rubbed=uWear*(.3+.8*smoothstep(.35,.65,fields(x*.7+61.).r));
 tick(x,n,.08,rubbed,g,groove);tick(x+31.,n,.27,rubbed,g,groove);
 vec4 w=.09*(fields(x*.6+41.)-.5);float slid=uWear*(.2+1.7*smoothstep(.4,.75,fields(vec3(x.x*.35,x.yz*1.6)+71.).g));
 vec3 xr=ROLLED*x,nr=ROLLED*n,gr=vec3(0);
 drag(xr+vec3(0,w.rg),nr,vec3(2.4,${DRAG_CELL},${DRAG_CELL}),slid,gr,groove);
 drag(xr+vec3(31.,w.ba+31.),nr,vec3(1.2,${DRAG_CELL},${DRAG_CELL}),slid,gr,groove);
 drag(xr+vec3(57.,w.gb+57.),nr,vec3(.6,${DRAG_CELL},${DRAG_CELL}),slid,gr,groove);
 g+=gr*ROLLED;
}
#endif
#ifdef STAMP
uniform sampler2D uStamp;uniform vec4 uStampAt;uniform float uStampD;
#endif
// One of the tilted mirrors that the eye sees from the direction v, as a normal; z is the normal of the surface
// (the visible normals of GGX, after Heitz 2018). a = the width of the slopes, u = two numbers in [0,1).
vec3 tilted(vec3 v,float a,vec2 u){
 vec3 h=normalize(vec3(a*v.xy,v.z));
 float l=dot(h.xy,h.xy);vec3 e1=l>1e-12?vec3(-h.y,h.x,0)/sqrt(l):vec3(1,0,0),e2=cross(h,e1);
 float r=sqrt(u.x),f=2.*PI*u.y,p=r*cos(f),q=r*sin(f),k=.5*(1.+h.z);
 q=(1.-k)*sqrt(max(0.,1.-p*p))+k*q;
 vec3 m=p*e1+q*e2+sqrt(max(0.,1.-p*p-q*q))*h;
 return normalize(vec3(a*m.xy,max(m.z,1e-6)));
}
// the share of the mirrors that the others do not hide from the direction with the cosine c to the normal
float unhidden(float c,float a){return 2.*c/(c+sqrt(a*a+(1.-a*a)*c*c));}
void main(){
 vec2 p=(vUv+uJit)*2.-1.;p.y-=uUp;
 vec3 ro,rd;
 if(uPersp==1){
  ro=vec3(0,0,uCamD);rd=normalize(vec3(p*uView,-1.));
  if(uDof==1){vec3 f=ro+rd*(uFocD/-rd.z);ro+=vec3(uLens,0);rd=normalize(f-ro);}
 }
 else{ro=vec3(p*uView,uCamD);rd=vec3(0,0,-1);}
 vec4 bg=uBgEnv==1?fold(blurred(rd,0.),1.):vec4(0);
 mat3 Mi=transpose(uM);
 vec3 O=Mi*ro,D=Mi*rd;
 float b=dot(O,D),c=dot(O,O)-uR*uR;
 if(b*b-c<0.){o=bg;return;}
 float t;vec3 N;
#ifdef EDGES
 if(!meet(O,D,t,N)){o=bg;return;}
#else
 ivec2 f;if(!enter(O,D,t,f)){o=bg;return;}
 N=normal(f,O+D*t);
#endif
 vec3 X=O+D*t,face=N;
 float pressed=0.;
#ifdef STAMP
 // The marks: uStampAt = their middle on the top (x, z) and half their size. Where their depth changes the face leans.
 vec2 q=(X.xz-uStampAt.xy)/uStampAt.zw*.5+.5;
 if(N.y>.9999&&q==clamp(q,0.,1.)){
  vec2 d=2./vec2(textureSize(uStamp,0));
  pressed=textureLod(uStamp,q,0.).r;
  N=normalize(N+uStampD*vec3(textureLod(uStamp,q+vec2(d.x,0),0.).r-textureLod(uStamp,q-vec2(d.x,0),0.).r,0,textureLod(uStamp,q+vec2(0,d.y),0.).r-textureLod(uStamp,q-vec2(0,d.y),0.).r));
 }
#endif
 float rough=uRough;
#if defined(RIPPLE)||defined(WEAR)
 {
  vec3 g=vec3(0);float groove=0.;
#ifdef RIPPLE
  g=uneven(X);
#endif
#ifdef WEAR
  worn(X,face,g,groove);rough+=${FILM_ROUGH}*uWear*film(X);
#endif
  // the stamp has pressed its own even face into the metal; a scratch is matt inside
  N=normalize(N-(1.-pressed)*(g-dot(g,N)*N));rough=mix(rough,max(rough,${GROOVE_ROUGH}),(1.-pressed)*groove);
 }
#endif
 vec3 V=-D;
 // the surface as a frame, and the eye in it
 vec3 e1=normalize(cross(N,abs(N.y)<.9?vec3(0,1,0):vec3(1,0,0))),e2=cross(N,e1);
 vec3 v=vec3(dot(V,e1),dot(V,e2),max(dot(V,N),1e-4));
 float a=max(rough*rough,1e-4),seen=unhidden(v.z,a);
 int taps=rough<.02?1:TAPS;
 // Every pass shifts the taps by another amount (uTilts), so that what one misses another finds. The pixels of a pass
 // all shift them alike: what a pass misses then changes as slowly as the face turns, and a single pass shows no grain.
 vec3 col=vec3(0);
 for(int i=0;i<taps;i++){
  vec2 u=fract(vec2((float(i)+.5)/float(taps),float(i)*.754877666)+uTilts);
  vec3 m=tilted(v,a,u),l=reflect(-v,m);
  if(l.z<=0.)continue;
  // how many texels of the environment this tap stands for: the solid angle it takes of all the taps, over that of one texel
  float k=m.z*m.z*(a*a-1.)+1.,dense=seen*a*a/(PI*k*k*4.*v.z);
  float lod=rough<.02?0.:max(0.,.5*log2(uTexels/(float(taps)*dense))+1.);
  col+=mirrored(dot(v,m))*unhidden(l.z,a)*blurred(uM*(l.x*e1+l.y*e2+l.z*N),lod);
 }
 o=fold(col/float(taps),1.);
}`;
export const FS = {
bright: HEAD + `
uniform sampler2D uSrc;uniform vec2 uTx;uniform float uThr,uKnee;
void main(){
 vec3 c=vec3(0);
 for(int k=0;k<4;k++){vec4 t=texture(uSrc,vUv+uTx*(vec2(k&1,k>>1)-.5));c+=.25*unfold(t)*t.a;}
 c=min(c,vec3(12.));float m=max(c.r,max(c.g,c.b));
 float k=clamp(m-uThr+uKnee,0.,2.*uKnee);k=k*k/(4.*uKnee+1e-4);
 o=vec4(enc(c*max(k,m-uThr)/max(m,1e-4)),1);
}`,
down: HEAD + `
uniform sampler2D uSrc;uniform vec2 uH;
void main(){
 vec3 s=dec(texture(uSrc,vUv).rgb)*4.+dec(texture(uSrc,vUv-uH).rgb)+dec(texture(uSrc,vUv+uH).rgb)+dec(texture(uSrc,vUv+vec2(uH.x,-uH.y)).rgb)+dec(texture(uSrc,vUv-vec2(uH.x,-uH.y)).rgb);
 o=vec4(enc(s/8.),1);
}`,
up: HEAD + `
uniform sampler2D uSrc,uAdd;uniform vec2 uH;uniform float uKeep;
vec3 T(vec2 d){return dec(texture(uSrc,vUv+d*uH).rgb);}
void main(){
 vec3 s=T(vec2(-2,0))+T(vec2(2,0))+T(vec2(0,-2))+T(vec2(0,2))+2.*(T(vec2(-1,1))+T(vec2(1,1))+T(vec2(1,-1))+T(vec2(-1,-1)));
 o=vec4(enc(uKeep*s/12.+dec(texture(uAdd,vUv).rgb)),1);
}`,
streak: HEAD + `
uniform sampler2D uSrc;uniform vec2 uTx,uDir;uniform float uStep,uAtt,uRain;uniform int uLast;
vec3 hue(float x){return .5+.5*cos(6.28318*(x+vec3(0,.33,.67)));}
void main(){
 vec3 c=vec3(0);float ws=0.;
 for(int s=0;s<4;s++){
  float f=float(s),w=pow(uAtt,uStep*f*4.);
  vec3 t=dec(texture(uSrc,vUv+uDir*uTx*uStep*f).rgb);
  if(uLast==1)t*=mix(vec3(1),hue(f*.25+.1)*1.6,uRain);
  c+=t*w;ws+=w;
 }
 o=vec4(enc(c/ws),1);
}`,
add: HEAD + `
uniform sampler2D uA,uB;uniform float uG;
void main(){o=vec4(enc(dec(texture(uA,vUv).rgb)+uG*dec(texture(uB,vUv).rgb)),1);}`,
// the brighter of A and of the share uW of B
held: HEAD + `
uniform sampler2D uA,uB;uniform float uW;
void main(){o=vec4(enc(max(dec(texture(uA,vUv).rgb),uW*dec(texture(uB,vUv).rgb))),1);}`,
// what A has more than B
beyond: HEAD + `
uniform sampler2D uA,uB;
void main(){o=vec4(enc(max(dec(texture(uA,vUv).rgb)-dec(texture(uB,vUv).rgb),0.)),1);}`,
avg: HEAD + `
uniform sampler2D uA,uB;uniform float uW;
void main(){ivec2 q=ivec2(gl_FragCoord.xy);o=mix(texelFetch(uA,q,0),texelFetch(uB,q,0),uW);}`,
ring: HEAD + `
uniform sampler2D uR0,uR1,uR2,uR3,uR4,uR5,uR6,uR7;uniform int uN;
void main(){
 ivec2 q=ivec2(gl_FragCoord.xy);
 #define R(i,t) if(uN>i)o+=texelFetch(t,q,0);
 o=vec4(0);R(0,uR0)R(1,uR1)R(2,uR2)R(3,uR3)R(4,uR4)R(5,uR5)R(6,uR6)R(7,uR7)
 o/=float(uN);
}`,
comp: HEAD + CURVE + `
uniform sampler2D uHdr,uBloom,uStar,uLinger;uniform float uExp,uBI,uSI,uSat;uniform int uTone,uBg,uEven;uniform vec3 uBgC;uniform sampler2D uPlace;
${ACES}
vec3 shown(vec3 x){
 x=bleed(x)*uExp;vec3 f=uTone==0?aces(x):uTone==1?reinhard(x):clamp(x,0.,1.);
 return clamp(mix(vec3(dot(f,vec3(.2126,.7152,.0722))),f,uSat),0.,1.);
}
// Weights 1 2 1 along each side take out what alternates from pixel to pixel, and nothing else as completely.
vec4 evened(){
 ivec2 q=ivec2(gl_FragCoord.xy),e=textureSize(uHdr,0)-1;vec4 c=vec4(0);
 for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)c+=texelFetch(uHdr,clamp(q+ivec2(x,y),ivec2(0),e),0)*float((2-abs(x))*(2-abs(y)));
 return c/16.;
}
void main(){
 vec4 g=uEven==1?evened():texture(uHdr,vUv);float m=g.a;
 vec3 glow=dec(texture(uBloom,vUv).rgb)*uBI+dec(texture(uStar,vUv).rgb)*uSI;
 glow+=dec(texture(uLinger,vUv).rgb);
 // the gem's share of the pixel and the bare share beside it are toned apart, then mixed by coverage
 vec3 f=shown(unfold(g)+glow),b=shown(glow);float ba=peak(b);
 if(uBg==1||uBg==3){b=min(b+(uBg==3?texture(uPlace,vUv).rgb:uBgC)*(1.-ba),1.);ba=1.;}
 o=vec4(mix(b,f,m),uBg==2?1.:mix(ba,1.,m));
}`,
fin: HEAD + `
uniform sampler2D uComp;uniform int uSS,uPre;
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
 ivec2 b=ivec2(gl_FragCoord.xy)*uSS;vec4 a=vec4(0);
 for(int y=0;y<uSS;y++)for(int x=0;x<uSS;x++)a+=texelFetch(uComp,b+ivec2(x,y),0);
 a/=float(uSS*uSS);
 vec3 s=a.a>1e-5?srgb(clamp(a.rgb/a.a,0.,1.)):vec3(0);
 o=uPre==1?vec4(s*a.a,a.a):vec4(s,a.a);
}`
};
