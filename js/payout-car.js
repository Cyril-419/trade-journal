// The car on the Payouts page: the real 3D model, see-through until you've earned it. It draws into the same WebGL context as the
// cards (payout-wall.js), so they can reflect in the same floor. Uses three.js from vendor/. The models are in cars/3d/.
"use strict";

window.PayoutCar=async(canvas,gl,files)=>{
const T=await import(new URL('vendor/three-0.188.0.min.js',document.baseURI).href);
const r=new T.WebGLRenderer({canvas,context:gl});r.autoClear=false;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.05;r.setPixelRatio(1);
const load=async id=>{const res=await fetch(files(id));if(!res.ok)throw Error(`The 3D ${id} didn't load (${res.status})`);const buf=await res.arrayBuffer(),hl=new DataView(buf).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,hl)));
const meshes=head.map(m=>{const b=4+hl,g=new T.BufferGeometry(),p=new Int16Array(buf,b+m.o[0],m.v*3),P=new Float32Array(m.v*3);for(let i=0;i<P.length;i++)P[i]=p[i]*3/32767;
 g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(new Int8Array(buf,b+m.o[2],m.v*3),3,true));g.setIndex(new T.BufferAttribute(new(m.w===4?Uint32Array:Uint16Array)(buf,b+m.o[1],m.i),1));return{geometry:g,material:{name:m.k}}});return meshes};
const scene=new T.Scene(),cam=new T.PerspectiveCamera();cam.matrixAutoUpdate=false;
// the studio the paint reflects: long softboxes overhead and at the sides, and the giant screen behind
const env=new T.Scene(),box=(w,h,x,y,z,k)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(k,k,k),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);env.add(m);return m};
env.add(new T.Mesh(new T.SphereGeometry(30,16,8),new T.MeshBasicMaterial({color:0x050506,side:T.BackSide})));
box(1.3,11,-2.4,6,1,9);box(1.3,11,2.4,6,1,9);box(8,.8,0,3.4,9,7);box(1,5,-9,1.6,3,6);box(1,5,9,1.6,3,5);
const scr=box(11,7,0,3,-7,1),fl=new T.Mesh(new T.CircleGeometry(14,32),new T.MeshBasicMaterial({color:0x020202}));fl.rotation.x=-Math.PI/2;fl.position.y=-1;env.add(fl);
const pm=new T.PMREMGenerator(r);let er=null,key='';
const setEnv=a=>{const k=a.map(v=>Math.round(v*14)).join();if(k===key)return;key=k;scr.material.color.setRGB(a[0]*3.2+.1,a[1]*3.2+.1,a[2]*3.2+.1);const n=pm.fromScene(env,.015);if(er)er.dispose();er=n;scene.environment=n.texture};
const P=(c,m,ro,o={})=>new T.MeshPhysicalMaterial({color:new T.Color(...[].concat(c).length===3?c:[c,c,c]),metalness:m,roughness:ro,side:T.DoubleSide,...o});
const PAINT={aventador:[.028,.028,.029],laferrari:[.05,.05,.054],revuelto:[.022,.022,.023],chiron:[.034,.035,.04]},SIZE={aventador:4.943,laferrari:4.702,revuelto:4.947,chiron:4.544};
const kit=paint=>({paint:P(paint,.55,.3,{clearcoat:1,clearcoatRoughness:.03}),carbon:P(.01,.1,.35,{clearcoat:.8,clearcoatRoughness:.08}),gloss:P(.008,0,.12),trim:P(.012,0,.5),rubber:P(.012,0,.78),chrome:P(.5,1,.14),rim:P(.09,1,.28),disc:P(.25,1,.35),
caliper:P([.3,.006,.008],.1,.3,{clearcoat:1}),cabin:P(.02,0,.7),badge:P(.4,1,.25),lampin:P(.3,1,.25),glass:P(.004,0,.03,{transparent:true,opacity:.72}),lens:P(.02,0,.02,{transparent:true,opacity:.14}),
led:P(.9,0,.4,{emissive:new T.Color(1,1,1),emissiveIntensity:7}),tail:P([.15,.002,.003],0,.2,{emissive:new T.Color(1,.02,.02),emissiveIntensity:.5})});
// how bright each part glows while the car is see-through: [colour, rim glow, inner glow, sharpness]
const X={paint:[[1,1,1],.62,.012,2.6],carbon:[[1,1,1],.26,.008,2.2],glass:[[1,1,1],.5,.02,2.2],rim:[[1,1,1],.5,.05,1.3],rubber:[[1,1,1],.5,.02,1.8],disc:[[1,1,1],.5,.06,1.3],chrome:[[1,.98,.95],.34,.03,1.4],caliper:[[1,.10,.07],1.5,.5,1],cabin:[[1,1,1],.7,.09,1.3],tail:[[1,.06,.05],.5,.12,1],led:[[1,1,1],1,1,1],lampin:[[1,1,1],.2,.02,1.5],lens:[[1,1,1],.2,0,2],trim:[[1,1,1],.3,.025,1.4],badge:[[1,1,1],.2,.02,1],gloss:[[1,1,1],.2,.01,1.5]};
const WP='vCar=position;vWy=dot((modelMatrix*vec4(position,1.)).xyz,uPl.xyz)-uPl.w;';
const root=new T.Group();scene.add(root);
// headlight glow
const hc=document.createElement('canvas');hc.width=hc.height=128;{const x=hc.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.06,'rgba(255,255,255,1)');g.addColorStop(.15,'rgba(255,255,255,.42)');g.addColorStop(.4,'rgba(255,255,255,.1)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,128,128)}
const hT=new T.CanvasTexture(hc);
// light the headlamps throw on the floor ahead
const bc=document.createElement('canvas');bc.width=256;bc.height=256;{const x=bc.getContext('2d'),d=x.createImageData(256,256);for(let j=0;j<256;j++)for(let i=0;i<256;i++){const u=1-i/255,v=(j/255-.5)*2,w=.34+u*.6,e=Math.max(0,1-Math.abs(v)/w),a=Math.pow(e,1.3)*Math.pow(1-u,1.6)*Math.min(1,u*9);const k=(j*256+i)*4;d.data[k]=d.data[k+1]=d.data[k+2]=255;d.data[k+3]=a*255}x.putImageData(d,0,0)}
const bT=new T.CanvasTexture(bc);
const make=async id=>{const meshes=await load(id),S=kit(PAINT[id]),LEN=SIZE[id],U={edge:{value:-9},dim:{value:1},pl:{value:new T.Vector4(0,1,0,0)},fade:{value:1},x:{value:1}};
const solid=new T.Group(),ray=new T.Group(),sprung=[];
for(const o of meshes){const k=o.material.name,g=o.geometry,m=S[k]||S.trim;
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,{uEdge:U.edge,uDim:U.dim,uPl:U.pl,uFade:U.fade});s.vertexShader='uniform vec4 uPl;varying vec3 vCar;varying float vWy;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+WP);
  s.fragmentShader='varying vec3 vCar;varying float vWy;uniform float uEdge,uDim,uFade;\n'+s.fragmentShader.replace('void main() {','void main() {\nif(vCar.x>uEdge)discard;').replace('#include <opaque_fragment>','#include <opaque_fragment>\ngl_FragColor.rgb+=vec3(1.)*smoothstep(.07,0.,uEdge-vCar.x)*1.6;if(uDim<1.)gl_FragColor.rgb*=uFade*uDim*exp(vWy*1.5);')};
 const a=new T.Mesh(g,m);a.frustumCulled=false;if(m.transparent)a.renderOrder=2;solid.add(a);if(!/rubber|rim|disc|caliper/.test(k))sprung.push(a);
 const c=X[k]||X.trim,b=new T.Mesh(g,new T.ShaderMaterial({uniforms:{uEdge:U.edge,x:U.x,sh:{value:/paint|glass/.test(k)?1:0},c:{value:new T.Vector3(...c[0])},k:{value:new T.Vector3(c[1],c[2],c[3])}},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false,
  vertexShader:'varying vec3 n,v,q;void main(){q=position;vec4 m=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-m.xyz;gl_Position=projectionMatrix*m;}',
  fragmentShader:'varying vec3 n,v,q;uniform float uEdge,x,sh;uniform vec3 c,k;void main(){if(q.x<uEdge)discard;float f=1.-abs(dot(normalize(n),normalize(v)));float e=smoothstep(.06,0.,q.x-uEdge);vec3 rr=reflect(-normalize(v),normalize(n)*sign(dot(n,v)));float gl=sh*(smoothstep(.10,.16,abs(rr.x))*smoothstep(.42,.30,abs(rr.x))*.20+smoothstep(.3,.5,rr.y)*smoothstep(.75,.55,rr.y)*.12);gl_FragColor=vec4(c*(pow(f,k.z)*k.x+k.y+gl)*x+vec3(e*.25),1.);}'}));b.frustumCulled=false;b.renderOrder=1;ray.add(b);
 if(/^(paint|glass|lens)$/.test(k)){const l=new T.LineSegments(new T.EdgesGeometry(g,k==='paint'?32:40),new T.ShaderMaterial({uniforms:{uEdge:U.edge,x:U.x,a:{value:k==='paint'?.3:k==='glass'?.6:.25}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:'varying float q;void main(){q=position.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float q;uniform float uEdge,x,a;void main(){if(q<uEdge)discard;gl_FragColor=vec4(vec3(a*x),1.);}'}));l.frustumCulled=false;l.renderOrder=2;ray.add(l)}
 if(/paint|carbon|glass|rubber|trim/.test(k)){const d=new T.Mesh(g,new T.ShaderMaterial({uniforms:{uEdge:U.edge},transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:'varying float q;void main(){q=position.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float q;uniform float uEdge;void main(){if(q<uEdge)discard;gl_FragColor=vec4(.004,.004,.006,.42);}'}));d.frustumCulled=false;ray.add(d)}}
// writes depth only, so the blur knows where a see-through car is
for(const o of meshes)if(/paint|glass|rubber|carbon/.test(o.material.name)){const d=new T.Mesh(o.geometry,new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide}));d.material.transparent=true;d.renderOrder=7;d.frustumCulled=false;ray.add(d)}
sprung.push(...ray.children);const turn=new T.Group();turn.rotation.y=Math.PI/2;turn.add(solid,ray);const body=new T.Group();body.add(turn);root.add(body);
const led=meshes.find(o=>o.material.name==='led'),pa=led?led.geometry.attributes.position:{count:0},L=led?[[0,0,0,0],[0,0,0,0]]:[[-LEN/2+.62,.60,-.70,1],[-LEN/2+.62,.60,.70,1]];for(let i=0;i<pa.count;i++){const h=L[pa.getZ(i)>0?1:0];h[0]+=pa.getX(i);h[1]+=pa.getY(i);h[2]+=pa.getZ(i);h[3]++}
const glow=L.map(h=>{const s=new T.Sprite(new T.SpriteMaterial({map:hT,blending:T.AdditiveBlending,transparent:true,depthWrite:false,depthTest:false,toneMapped:false}));s.renderOrder=9;s.position.set(h[0]/h[3]-.05,h[1]/h[3],h[2]/h[3]);turn.add(s);return s});
const beam=new T.Mesh(new T.PlaneGeometry(4.6,3.6),new T.MeshBasicMaterial({map:bT,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));beam.rotation.x=-Math.PI/2;beam.position.set(-LEN/2-2.05,.006,0);turn.add(beam);
return{solid,ray,sprung,body,glow,beam,U,LEN}};
const cars={},coming={};
const add=id=>coming[id]??=make(id).then(c=>{c.body.visible=false;cars[id]=c},e=>{delete coming[id];throw e});
// everything is drawn into this target first: colour plus depth, for the blur at the end
const SAMPLES=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)),old=[];let rt=null,ms,rs,tc,td;const target=(W,H)=>{if(rt&&rt.width===W&&rt.height===H)return;if(rt){rt.dispose();old.forEach(([kill,x])=>gl[kill](x));old.length=0}rt=new T.WebGLRenderTarget(W,H,{depthBuffer:true});rt.isXRRenderTarget=true;rt.texture.colorSpace=T.SRGBColorSpace;
 const rb=(f,a)=>{const b=gl.createRenderbuffer();old.push(['deleteRenderbuffer',b]);gl.bindRenderbuffer(gl.RENDERBUFFER,b);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,SAMPLES,f,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,a,gl.RENDERBUFFER,b)};
 const tx=(f,a)=>{const x=gl.createTexture();old.push(['deleteTexture',x]);gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,x);gl.texStorage2D(gl.TEXTURE_2D,1,f,W,H);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,a===gl.DEPTH_ATTACHMENT?gl.NEAREST:gl.LINEAR],[gl.TEXTURE_MAG_FILTER,a===gl.DEPTH_ATTACHMENT?gl.NEAREST:gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);gl.framebufferTexture2D(gl.FRAMEBUFFER,a,gl.TEXTURE_2D,x,0);return x};
 ms=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,ms);rb(gl.RGBA8,gl.COLOR_ATTACHMENT0);rb(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT);
 rs=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,rs);tc=tx(gl.RGBA8,gl.COLOR_ATTACHMENT0);td=tx(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT);old.push(['deleteFramebuffer',ms],['deleteFramebuffer',rs]);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);r.setRenderTargetFramebuffer(rt,ms)};
const bind=()=>{r.resetState();r.setRenderTarget(rt);gl.viewport(0,0,rt.width,rt.height)};
const done=()=>{r.resetState();gl.depthMask(true);gl.colorMask(true,true,true,true);gl.frontFace(gl.CCW);gl.disable(gl.CULL_FACE);gl.blendEquation(gl.FUNC_ADD)};
return{add,has:id=>Boolean(cars[id]),begin(W,H,acc){target(W,H);r.resetState();setEnv(acc);bind();done();gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.viewport(0,0,W,H)},
 textures(){const w=rt.width,h=rt.height;gl.bindFramebuffer(gl.READ_FRAMEBUFFER,ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,rs);gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);return[tc,td]},
 // list: {id, pos, scale, tilt, yaw, roll, edge 0..1 solid, x see-through brightness, lamp, sus, refl}
 draw(Pm,list,mir,n,org){const pd=n[0]*org[0]+n[1]*org[1]+n[2]*org[2];bind();cam.projectionMatrix.fromArray(Pm);cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
 root.matrixAutoUpdate=false;if(mir){const[a,b,c]=n;root.matrix.set(1-2*a*a,-2*a*b,-2*a*c,2*pd*a,-2*a*b,1-2*b*b,-2*b*c,2*pd*b,-2*a*c,-2*b*c,1-2*c*c,2*pd*c,0,0,0,1)}else root.matrix.identity();root.matrixWorldNeedsUpdate=true;for(const c of Object.values(cars))c.body.visible=false;
 for(const o of list){const c=cars[o.id];if(!c)continue;if(mir&&!(o.refl>0))continue;c.body.visible=true;c.body.position.set(...o.pos);c.body.scale.setScalar(o.scale);c.body.rotation.set(o.tilt,o.yaw,o.roll||0,'XYZ');c.sprung.forEach(m=>m.position.y=o.sus||0);
  const h=c.LEN/2+.18;c.U.edge.value=-h+o.edge*2*h;c.U.dim.value=mir?.42:1;c.U.fade.value=mir?o.refl:1;c.U.pl.value.set(n[0],n[1],n[2],pd);c.U.x.value=o.x*(mir?.3:1)*(o.id==='revuelto'?.5:o.id==='chiron'?.5:1);c.solid.visible=o.edge>0;c.ray.visible=o.edge<1;
  c.glow.forEach(g=>{g.visible=!mir&&o.lamp>.01;g.material.opacity=o.lamp;g.scale.setScalar(o.lamp*1.5)});c.beam.visible=!mir&&o.lamp>.01;c.beam.material.opacity=o.lamp*.4}
 r.render(scene,cam);done();gl.bindFramebuffer(gl.FRAMEBUFFER,ms);gl.viewport(0,0,rt.width,rt.height)}}};
