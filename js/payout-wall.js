// The payout cards in 3D for the Payouts page: the tunnel they fly past in, the giant screen they land as, and the ring that turns
// behind the car. Plain WebGL2, one canvas. The car itself is payout-car.js. payouts-page.js loads this when the page is opened.
// draw(t, s) only depends on what it's given: t is seconds, s says where everything is (see "s:" below).
"use strict";

window.PayoutWall=(canvas)=>{
const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});
if(!gl)throw Error('WebGL 2 is not available');
let N=0,NT=0,ACC=[],T=null,blur=1.1; // cards, cards without the grey one at the end, their colours, their pictures
const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;precision highp sampler2DArray;\n'+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o)+s);return o};
const prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const n=gl.getActiveUniform(p,i).name;u[n]=gl.getUniformLocation(p,n)}return{p,u}};
const tile=prog(`layout(location=0)in vec2 a;layout(location=1)in vec4 pos;layout(location=2)in vec4 q;layout(location=3)in vec4 sz;layout(location=4)in vec4 uvr;layout(location=5)in vec2 ex;
uniform mat4 P;uniform vec3 nrm,org;uniform float mir,floorY;out float H;out vec2 uv;out vec3 w;flat out float L,B,E;out vec2 e;
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){float x=a.x*sz.x,k=sz.z;vec3 p=abs(k)<1e-4?vec3(x,a.y*sz.y,0.):vec3(sin(x*k)/k,a.y*sz.y,(1.-cos(x*k))/k);
p=rot(q,p)+pos.xyz;H=dot(p-org,nrm);if(mir>.5)p-=2.*H*nrm;w=p;uv=uvr.xy+vec2(a.x+.5,.5-a.y)*uvr.zw;e=a+.5;L=pos.w;B=sz.w;E=ex.x;gl_Position=P*vec4(p,1.);}`,
`in float H;in vec2 uv;in vec3 w;in vec2 e;flat in float L,B,E;uniform sampler2DArray T;uniform vec3 tint;uniform float room,mir,floorY,mk,fogk,two,fall;out vec4 o;
void main(){if(H<0.)discard;bool bk=!gl_FrontFacing;vec2 U=uv;if(bk&&two>.5)U.x=1.-U.x;vec3 c=texture(T,vec3(U,L)).rgb;c=pow(c,vec3(2.1));float d=length(w);
vec2 g=min(e,1.-e);vec2 fw=fwidth(e);float ed=min(g.x/fw.x,g.y/fw.y);c+=vec3(.16)*(1.-smoothstep(.6,2.,ed))*E;
if(bk)c=two>.5?c*.42:c*.12+tint*.05;
c*=B;float f=smoothstep(2.4,8.,d)*(1.-room)*fogk;c*=mix(1.,.05,f);c*=mix(smoothstep(.1,1.9,d),1.,room);
if(mir>.5)c*=mk*exp(-H*fall);
o=vec4(pow(c,vec3(1./2.2)),mir>.5?.9:1.);}`);
// light around each card in its own colours, taken from a blurred copy of the card
const glow=prog(`layout(location=0)in vec2 a;layout(location=1)in vec4 pos;layout(location=2)in vec4 q;layout(location=3)in vec4 sz;
uniform mat4 P;uniform vec3 nrm,org;uniform float mir;out vec2 v;out float H;flat out vec2 hs;flat out float L;
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){hs=sz.xy*.5;L=pos.w;v=a*(sz.xy+2.4*step(.01,sz.x));vec3 p=rot(q,vec3(v,0.))+pos.xyz;H=dot(p-org,nrm);if(mir>.5)p-=2.*H*nrm;gl_Position=P*vec4(p,1.);}`,
`in vec2 v;in float H;flat in vec2 hs;flat in float L;uniform sampler2DArray T;uniform float mir,amt;out vec4 o;
void main(){if(H<0.)discard;float d=length(max(abs(v)-hs,0.));vec2 u=clamp(v/hs,-.9,.9)*.5+.5;vec3 c=textureLod(T,vec3(u.x,1.-u.y,L),6.).rgb;c*=c;c/=max(max(c.r,max(c.g,c.b)),.10)*.6+.4;
float k=(.62*exp(-d*9.)+.38*exp(-d*2.8))*smoothstep(1.2,.3,d)*amt;o=vec4(c*k*(mir>.5?.55:1.),1.);}`);
const FS=`layout(location=0)in vec2 a;out vec2 p;void main(){p=a*2.;gl_Position=vec4(p,.9999,1.);}`;
const back=prog(FS,`in vec2 p;uniform vec3 tint,nrm,org;uniform float asp,foc,room,pulse,lit,globe;uniform vec4 scr;uniform vec4 car[5];uniform float nc,S;out vec4 o;
vec3 ray(vec2 p){return vec3(p.x*asp/foc,p.y/foc,-1.);}
float hitT(vec3 d){float k=dot(d,nrm);return k<-.0005?dot(org,nrm)/k:-1.;}
float h(vec2 v){return fract(sin(dot(v,vec2(12.9,78.2)))*43758.5);}
float ns(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec2 rt(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}
float bx(vec2 v,vec2 b){vec2 q=abs(v)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
void main(){vec2 q=vec2(p.x*asp,p.y);vec2 sd=abs(q-scr.xy)-scr.zw;float ds=length(max(sd,0.));

vec3 wall=(tint*(.006+.15*exp(-ds*3.4)+.02*exp(-ds*1.))+vec3(.0025))*room;
vec3 c=wall;vec3 d=ray(p);float t=hitT(d);
if(t>0.){vec3 w=d*t-org;vec3 e2=vec3(0.,-nrm.z,nrm.y);vec2 f=vec2(w.x,dot(w,e2));float aa=max(fwidth(f.x),fwidth(f.y))*.8+.002;float r=length(f);
 vec3 base=mix(vec3(.050,.050,.053),tint*.12+.003,room);
 float pool=mix(exp(-r*r*.10),exp(-dot(f*vec2(.34,.5),f*vec2(.34,.5))*.9),room);
 vec3 fl=base*(pool+.05);
 // every car's shadow: wide and soft from high up, tight when it's down
 for(int i=0;i<5;i++){if(float(i)>=nc)break;float ht=car[i].w;vec2 v=rt(f-car[i].xy-vec2(.16,.10)*ht,car[i].z);float e=bx(v,vec2(.84,2.25)*S);float sf=.05+ht*.30;float sh=smoothstep(sf,-sf*.7,e)*(.97/(1.+ht*.16));fl*=1.-sh;}
 fl+=(tint*.5+.5)*pulse*.12*exp(-r*r*.5);
 c=mix(fl,wall,smoothstep(7.,16.,t)*room)*mix(1.,smoothstep(20.,8.,t),globe)*mix(1.,lit,1.-room);}
o=vec4(pow(c,vec3(1./2.2))+(h(p*991.)-.5)*.012,1.);}`);
const post=prog(FS,`in vec2 p;uniform sampler2D C,D;uniform vec3 nrm,org;uniform vec2 px;uniform float asp,foc,fd,amt,dead,RS;out vec4 o;
vec3 ray(vec2 p){return vec3(p.x*asp/foc,p.y/foc,-1.);}
float hitT(vec3 d){float k=dot(d,nrm);return k<-.0005?dot(org,nrm)/k:-1.;}
float dist(vec2 u){float z=texture(D,u).r;if(z>.9999){float t=hitT(ray(u*2.-1.));return t>0.?min(t,40.):40.;}return 60.*.05/(60.-z*(60.-.05));}
float coc(float d){float k=abs(1./fd-1./d)*fd;return min(max(k-dead,0.)*amt,1.)*MAXR;}
void main(){vec2 u=p*.5+.5;float cd=dist(u),cs=coc(cd);vec3 c=texture(C,u).rgb;c=c*c;float n=1.,r=RS,a=6.2831*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)*.35;
if(RS>.01)for(int i=0;i<90;i++){if(r>=MAXR)break;vec2 v=u+vec2(cos(a),sin(a))*px*r;float sd=dist(v),ss=coc(sd);if(sd>cd)ss=min(ss,cs*2.);vec3 q=texture(C,v).rgb;c+=mix(c/n,q*q,smoothstep(r-.5,r+.5,ss));n+=1.;a+=2.39996;r+=RS/r;}
o=vec4(sqrt(c/n),1.);}`.replace(/MAXR/g,'13.'));
const over=prog(FS,`in vec2 p;uniform vec3 tint;uniform float asp,hole,k;uniform vec4 scr;uniform float room;out vec4 o;
void main(){vec2 q=vec2(p.x*asp,p.y);float r=length(q)/hole;vec3 c=tint*exp(-r*1.05)*.55*k;vec2 s=abs(q-scr.xy)-scr.zw;c+=tint*exp(-length(max(s,0.))*2.6)*.035*room;
float v=1.-.34*dot(p,p)*.5;o=vec4(pow(c,vec3(1./1.6)),1.-v);}`);
const SEG=8,v=[];for(let i=0;i<SEG;i++){const x0=i/SEG-.5,x1=(i+1)/SEG-.5;v.push(x0,-.5,x1,-.5,x1,.5,x0,-.5,x1,.5,x0,.5)}
const RINGS=40,PER=14,M=RINGS*PER,COL=8,ROW=6,ST=18,data=new Float32Array(M*ST);
const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
const ib=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);[4,4,4,4,2].reduce((o,n,i)=>{gl.enableVertexAttribArray(i+1);gl.vertexAttribPointer(i+1,n,gl.FLOAT,false,ST*4,o*4);gl.vertexAttribDivisor(i+1,1);return o+n},0);
const qv=gl.createVertexArray();gl.bindVertexArray(qv);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-.5,-.5,.5,-.5,.5,.5,-.5,-.5,.5,.5,-.5,.5]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
const an=gl.getExtension('EXT_texture_filter_anisotropic');
// The pictures of the cards, newest last. The one at the very end is the grey "Your first payout goes here".
const setCards=(cards)=>{if(T)gl.deleteTexture(T);N=cards.length;NT=N-1;ACC=cards.map(c=>rgb(c.acc));T=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,T);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
gl.texStorage3D(gl.TEXTURE_2D_ARRAY,10,gl.RGBA8,1024,640,N);cards.forEach((c,i)=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,i,1024,640,1,gl.RGBA,gl.UNSIGNED_BYTE,c.c));gl.generateMipmap(gl.TEXTURE_2D_ARRAY);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);for(const w of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D_ARRAY,w,gl.CLAMP_TO_EDGE);if(an)gl.texParameterf(gl.TEXTURE_2D_ARRAY,an.TEXTURE_MAX_ANISOTROPY_EXT,8)};
// --- maths
const rnd=(i,k)=>{const x=Math.sin(i*127.1+k*311.7)*43758.5453;return x-Math.floor(x)},cl=x=>Math.min(1,Math.max(0,x)),ss=x=>{x=cl(x);return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t,eo=x=>1-Math.pow(1-cl(x),4);
const ax=(x,y,z,a)=>{const s=Math.sin(a/2);return[x*s,y*s,z*s,Math.cos(a/2)]},mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const nl=(a,b,t)=>{const d=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]<0?-1:1,r=a.map((v,i)=>v*(1-t)+b[i]*d*t),l=Math.hypot(...r)||1;return r.map(v=>v/l)};
const rgb=h=>[1,3,5].map(i=>Math.pow(parseInt(h.slice(i,i+2),16)/255,2.2)),DARK=[.05,.05,.053];
// s: spin, flow: the tunnel. loose 0..1: tunnel to floating. land 0..1: floating to the giant screen. cur, next, flip 0..1: the card on it.
//    now, solid, fill 0..1: the car and how much of it you've earned. to, toSolid, toFill, swap 0..1: the car driving in.
//    goal, hit: it's being unlocked, and the seconds since it dropped. side: loose cards beside the screen. own: cars parked beside it.
//    globe, turn, face: the ring instead, how far it has turned, and the car's angle.
const draw=(t,s,car)=>{const G=s.globe?1:0;const W=canvas.width,H=canvas.height,asp=W/H,ph=asp<1,room=ss(s.land*1.3),lo=s.loose;gl.viewport(0,0,W,H);
const fov=mix(ph?1.62:1.5,ph?1.18:.92,G?1:ss(lo*.6+s.land*.4)),f=1/Math.tan(fov/2),zn=.05,zf=60,P=new Float32Array([f/asp,0,0,0,0,f,0,0,0,0,(zf+zn)/(zn-zf),-1,0,0,2*zf*zn/(zn-zf),0]);
const Z=-6.4,hv=6.4*Math.tan(fov/2),WW=ph?hv*2*asp*1.02:Math.min(6.1,hv*2*asp*.58),WH=WW*.625,cy=ph?1.2:.98,RW=ph?5.2:5.6,floorY=ph?cy-WH/2-.62:-1.72;
const fl=s.flip,acc=ACC[s.cur].map((v,i)=>mix(v,ACC[s.next][i],ss((fl-.2)*1.6))),hm=ss(s.land*1.5),tint=DARK.map((v,i)=>mix(v,acc[i],hm)*(1-.55*Math.sin(hm*Math.PI)));
const SC=(ph?2.3:3.1)/4.943,FAR=30,DN=ph?4.1:4.4,D=FAR*Math.pow(DN/FAR,Math.pow(cl(t/5),1.1)),EXIT=Math.min(11.4,D/(SC*4.943*.72));
const GAP=.285,TW=2*Math.PI/PER*.955,TH=.264;let big=(COL*ROW);
const COLS=ph?12:14,cw=ph?3.25:3.0,chh=cw*.625,GR=COLS*(cw+.10)/(2*Math.PI),GC=[0,ph?-1.02:-1.5,ph?-5.3:-5.9]; // GC: where the car stands
if(G){for(let i=0;i<M;i++){if(i>=COLS*2){data.fill(0,i*ST,i*ST+ST);continue}
 const c=i%COLS,rw=i<COLS?0:1,a=c/COLS*2*Math.PI+s.turn,y=GC[1]+.42+chh*.5+(1-rw)*(chh+.10)+(c%2?.17:0),p=[Math.sin(a)*GR,y,GC[2]-Math.cos(a)*GR];
 data.set([...p,(c+(rw?Math.max(1,NT>>1):0))%NT,...ax(0,1,0,-a),cw,chh,0,1.14,0,0,1,1,.5,0],i*ST)}}
else for(let i=0;i<M;i++){const r=Math.floor(i/PER),k=i%PER;let z=((r*GAP-s.flow)%(RINGS*GAP)+RINGS*GAP)%(RINGS*GAP);z-=.35;
 const a=k/PER*2*Math.PI+s.spin+z*.13+(r%2)*.0,lay=(k*5+r*3+(r%3)*k)%NT;
 let p=[Math.sin(a),Math.cos(a),-z],q=mul(ax(0,0,1,-a),ax(1,0,0,Math.PI/2)),bend=1,w=TW,h=TH,B=1.12,L=lay,uv=[0,0,1,1],E=1;{const o=ss((EXIT-z)/.5+.5);w*=o;h*=o}
 // floating: a dome of loose certificates
 if(lo>0){const d=rnd(i,1)*.45,m=ss((lo-d)/.55),th=(rnd(i,2)<.5?-1:1)*mix(ph?.1:.4,1.5,Math.abs(rnd(i,2)-.5)*2),u=rnd(i,3),rad=mix(3.6,9.5,Math.sqrt(rnd(i,4))),bob=Math.sin(t*.7+i)*.09;
  const sp=[Math.sin(th)*rad,mix(ph?-4.6:-2.9,ph?5.2:3.6,u)+bob,-Math.abs(Math.cos(th))*rad-1.1];const sz=mix(.75,1.25,rnd(i,5))*(ph?.78:.95);
  const ax3=[rnd(i,6)-.5,rnd(i,7)-.5,rnd(i,8)-.5],l=Math.hypot(...ax3);const sq=mul(ax(0,1,0,-th*.8+Math.sin(t*.5+i*3)*.25),ax(ax3[0]/l,ax3[1]/l,ax3[2]/l,(rnd(i,9)-.5)*1.5+Math.sin(t*.6+i)*.16));
  const arc=Math.sin(m*Math.PI);p=p.map((v,j)=>mix(v,sp[j],m));p[2]-=arc*.9;const tw=ax(ax3[0]/l,ax3[1]/l,ax3[2]/l,arc*2.2);q=mul(nl(q,sq,m),tw);bend=mix(bend,.25,m);w=mix(w,sz,m);h=mix(h,sz*.625,m);B=mix(B,.95,m);{const far=mix(1,ss((-p[2]-.5)/1.5),ss(m*5));w*=far;h*=far}
  const gi=(i*37)%M; // which ones make the screen
  if(s.land>0){const onS=gi<big;if(onS){const c=gi%COL,rw=Math.floor(gi/COL),d2=(c/COL*.5+rnd(i,10)*.25+(ROW-rw)/ROW*.1),n=eo((s.land-d2*.7)/.5),x=((c+.5)/COL-.5)*WW,an2=x/RW;
    const tp=[RW*Math.sin(an2),cy+(.5-(rw+.5)/ROW)*WH,Z+RW*(1-Math.cos(an2))];
    let tq=ax(0,1,0,-an2);let swap=s.cur;if(fl>0){const g=ss((fl-(c/COL*.52+rnd(i,11)*.12))/.34);const A=g*Math.PI;tq=mul(tq,ax(1,0,0,g<.5?A:A-Math.PI));tp[2]+=Math.sin(A)*.45;tp[0]+=Math.sin(A)*.12*(rnd(i,12)-.5);if(g>=.5)swap=s.next}
    p=p.map((v,j)=>mix(v,tp[j],n));q=nl(q,tq,n);bend=mix(bend,1/RW,n);w=mix(w,WW/COL*.987,n);h=mix(h,WH/ROW*.984,n);B=mix(B,1.12,n);
    if(n>.02){const e=ss((s.land-.15-d2*.35)/.22);if(e>.5){L=swap;uv=[c/COL,rw/ROW,1/COL,1/ROW]}E=mix(1,.25,n)}}
   else{const n=ss((s.land-rnd(i,13)*.3)/.6),sd=rnd(i,14)<.5?-1:1,u2=rnd(i,15),far=rnd(i,16);
    const tp=ph?[sd*far*3.4,mix(cy+WH/2+.55,7.5,u2)+bob,-mix(5.5,9.5,rnd(i,17))]:[sd*mix(5.2,9.5,far),mix(floorY+.35,7,u2)+bob,-mix(4.5,11,rnd(i,17))];const tq=mul(ax(0,1,0,-sd*mix(.5,1.1,far)),ax(0,0,1,(rnd(i,18)-.5)*.3));p=p.map((v,j)=>mix(v,tp[j],n));q=nl(q,tq,n);B=mix(B,i%(ph?4:3)?0:.2,n);if(s.side===0)B*=1-n;if(B<.01)w=h=0;E=mix(1,.3,n)}}}
 data.set([...p,L,...q,w,h,bend,B,...uv,E,0],i*ST)}
gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
const hole=mix(.17*f,ph?1.5:1.1,ss(lo*1.2)),scr=[0,cy*f/6.4,WW/2*f/6.4*.98,WH/2*f/6.4],flp=floorY*f/7.2;
const E=s.land,dn=ss(E/.8),near=ss(t/3.4),hit=s.hit;
const fall=s.goal?Math.pow(cl((E-.76)/.14),2):0,hover=dn*(1-fall)*(s.goal?.42:.20+Math.sin(t*1.3)*.025);
const scl=SC;let at0=[mix(0,ph?0:.2,dn),mix(0,floorY,dn),mix(-D,ph?-4.9:-5.1,dn)];
let air=Math.sin(Math.min(1,lo*.8+E*1.1)*Math.PI),tl=mix(Math.PI/2,0,dn),yaw0=2.3*(1-ss(t/3.4))+2*Math.PI*ss((t-3.2)/2.6),YF=2*Math.PI+(ph?-.62:-.72),yaw=mix(yaw0,YF,dn);
// the floor is a real plane: straight below while you fall, and it swings level with the camera
let nrm=[0,Math.cos(tl),Math.sin(tl)],e2=[0,-Math.sin(tl),Math.cos(tl)],high=mix(mix(3.2,1.5,ss(t/5)),0,dn),org=at0.map((v,i)=>v-nrm[i]*high),on3=(x,z,y)=>[org[0]+x,org[1]+e2[1]*z+nrm[1]*y,org[2]+e2[2]*z+nrm[2]*y];
if(G){tl=0;at0=GC;nrm=[0,1,0];e2=[0,0,1];high=0;org=GC}
const SLOT=ph?[[.98,-1.2,-.62],[-.98,-1.2,-.62],[0,-1.75,-.62],[1.9,-2,-.62]]:[[2.35,-.55,-.72],[-2.1,-1.0,-.72],[4.3,-.95,-.72],[-4.2,-1.1,-.72]];
const on=s.goal&&hit>.3?(hit<.38?.7:hit<.5?0:hit<.56?.9:hit<.64?.15:ss((hit-.64)/.25)):0,sus=hit>0&&s.goal?-.12*Math.exp(-4.5*hit)*Math.sin(Math.min(hit,2)*13+.25):0;
if(hit>0&&s.goal){const k=Math.exp(-7*hit);P[9]+=.016*k*Math.sin(hit*48);P[8]+=.006*k*Math.sin(hit*37)}
const lvl=ss((E-.72)/.2),park=ss(s.park||0),list=[],shd=[],bays=[];
// s.own: cars you've unlocked, s.now: the one you're earning, s.next: what appears once that one is parked
if(G){list.push({id:s.now,pos:at0,scale:SC*(ph?1:1.06),tilt:0,yaw:s.face,edge:s.solid?1:s.fill,x:1,lamp:s.solid?1:0,refl:1});shd.push([0,0,s.face,high])}
else s.own.forEach((id,i)=>{const[x,z,y]=SLOT[i];list.push({id,pos:on3(x,z,0),scale:SC,tilt:tl,yaw:y,edge:1,x:1,lamp:0,refl:lvl});shd.push([x,z,y,0]);bays.push([x,z,y,1])});
if(!G){const sw=s.swap||0,dir=[Math.sin(YF),Math.cos(YF)],wob=Math.sin(t*2.6)*.12*air*(1-dn),xr=mix(.7,1,near)*mix(1,ph?.5:.68,dn);
 const put=(id,k,fl,o)=>{const X=dir[0]*k,Z=dir[1]*k,hv=(fl?high+(o.hover??.2+Math.sin(t*1.3)*.025):0);list.push({id,pos:dn<1?at0.map((v,i)=>v+nrm[i]*hover):on3(X,Z,hv),scale:scl,tilt:tl+wob,roll:Math.sin(t*3.1+.6)*.14*air*(1-dn),yaw,x:xr,refl:1,...o});shd.push([X,Z,yaw,hv])};
 if(sw<1)put(s.now,sw*sw*9,!s.solid,s.solid?{edge:1,lamp:1,sus:0}:{hover,edge:s.fill*ss((E-.22)/.5),lamp:on,sus});
 if(sw>0){const k=Math.pow(1-sw,3);put(s.to,-k*9,!s.toSolid,{edge:s.toSolid?1:s.toFill||0,lamp:s.toSolid?1:0,sus:s.toSolid?Math.sin(sw*9)*.02*(1-sw):0})}
 bays.push([0,0,YF,ss((t-1)/2)])}
const pad=a=>{const o=a.flat();while(o.length<20)o.push(0);return new Float32Array(o.slice(0,20))},plane={nrm,org,asp,foc:f};
car.begin(W,H,acc);
gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.clear(gl.DEPTH_BUFFER_BIT);gl.bindVertexArray(qv);
const U=(p,o)=>{gl.useProgram(p.p);for(const k in o){if(p.u[k]===undefined)continue;const v=o[k];typeof v==='number'?gl.uniform1f(p.u[k],v):v.length===3?gl.uniform3fv(p.u[k],v):v.length===4?gl.uniform4fv(p.u[k],v):gl.uniformMatrix4fv(p.u[k],false,v)}};
U(back,{...plane,globe:G,tint:tint.map(v=>v),room,pulse:hit>0&&s.goal?Math.exp(-5*hit):0,lit:G?(s.lit??1.):mix(.55,1,near),scr,nc:shd.length,S:SC});gl.uniform4fv(back.u['car[0]'],pad(shd));gl.drawArrays(gl.TRIANGLES,0,6);
const C=mir=>car.draw(P,list,mir,nrm,org);
const Ti=mir=>{gl.bindVertexArray(vao);gl.useProgram(tile.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,T);gl.bindSampler(0,null);gl.uniform1i(tile.u.T,0);U(tile,{P,tint,room,mir,floorY,nrm,org,mk:G?.42:mix(.26,.34,room),fall:G?.34:mix(.55,1.,room),two:G,fogk:G?0:1-.75*ss(lo*1.1)});gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.drawArraysInstanced(gl.TRIANGLES,0,SEG*6,M)};
const Gl=mir=>{if(!G)return;gl.bindVertexArray(vao);gl.useProgram(glow.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,T);gl.bindSampler(0,null);gl.uniform1i(glow.u.T,0);U(glow,{P,nrm,org,mir,amt:s.glow??.62});gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.drawArraysInstanced(gl.TRIANGLES,0,SEG*6,M);gl.depthMask(true);gl.disable(gl.BLEND)};
Gl(1);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);Ti(1);gl.disable(gl.BLEND);C(1);gl.clear(gl.DEPTH_BUFFER_BIT);
Gl(0);Ti(0);C(0);
{const[c,d]=car.textures();gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,c);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,d);gl.useProgram(post.p);gl.uniform1i(post.u.C,2);gl.uniform1i(post.u.D,3);gl.uniform2f(post.u.px,H/850/W,H/850/H);
gl.bindVertexArray(qv);U(post,{...plane,RS:blur,fd:G?Math.hypot(...at0):1/mix(1/2.4,1/Math.hypot(...at0),ss((t-1.4)/2)),amt:G?.5:mix(mix(.09,1.1,ss(lo*1.5)),1.4,room),dead:G?.56:mix(mix(.4,.12,ss(lo*1.5)),.34,ss(E))});gl.drawArrays(gl.TRIANGLES,0,6);gl.activeTexture(gl.TEXTURE0)}
gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(qv);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);U(over,{tint,asp,hole,scr,room,k:G?0:(1-room)*(1-lo*.5)});gl.drawArrays(gl.TRIANGLES,0,6);gl.disable(gl.BLEND)};
// step: how far apart the blur's samples are. Bigger is faster, 0 turns it off.
return{gl,draw,setCards,blur(step){blur=step}}};
