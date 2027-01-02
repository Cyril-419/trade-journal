// Draws the payout cards for the Payouts page: 14 designs, 1024 by 640, used in turn. Also the grey card for the payout you don't have yet.
"use strict";

window.PayoutCards=async(list,{W=1024,H=640,font,picture})=>{
if(![...document.fonts].some(f=>f.family==='Bodoni')){const ff=new FontFace('Bodoni',`url(${font})`);await ff.load().then(()=>document.fonts.add(ff)).catch(()=>{})}
const img=s=>new Promise(r=>{if(!s)return r(null);const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=s});
const SANS='-apple-system,"SF Pro Display",Inter,"Helvetica Neue",Arial,sans-serif',SER='Bodoni,Didot,serif';
const day=d=>new Date(d+'T12:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
// each design: paper, ink, the colour it lights the room with, what's drawn on it, the layout
const D=[// bg, ink, accent (room light), draw
['#ff2d78','#fff','#ff2a74',(g)=>{g.fillStyle='#d10f57';for(let i=0;i<5;i++){g.beginPath();g.arc(W,H,720-i*140,0,7);g.fillStyle=i%2?'#ff2d78':'#e3185f';g.fill()}},'big'],
['#0b1026','#fff','#2f5bff',(g)=>{['#14205a','#2340b8','#5d86ff','#c9d8ff'].forEach((c,i)=>{g.fillStyle=c;const x=560+i*130;g.beginPath();g.moveTo(x+220,0);g.lineTo(x+360,0);g.lineTo(x+40,H);g.lineTo(x-100,H);g.fill()})},'std'],
['#f3ead6','#1d1710','#ffb55c',(g)=>frame(g,'#1d1710'),'ser'],
['#c6ff1a','#0d1400','#a5f000',(g)=>{g.fillStyle='#0d1400';for(let i=0;i<9;i++)g.fillRect(600+i*48,H-60-i*i*6.3,36,999)},'big'],
['#111','#fff','#ff8a1f',(g,a)=>cover(g,a.nap,.28),'pic','nap'],
['#04372c','#d8ffe9','#00c98a',(g)=>{g.strokeStyle='#19e58f';for(let i=0;i<26;i++){g.globalAlpha=.2+i/32;g.lineWidth=3;g.beginPath();for(let x=0;x<=W;x+=12){const y=H*.98-i*13-Math.sin(x/170+i*.13)*(20+i*6.5)-x*.12;x?g.lineTo(x,y):g.moveTo(x,y)}g.stroke()}g.globalAlpha=1},'std'],
['#ff5a1f','#fff','#ff5a1f',(g)=>{g.fillStyle='#ffd23d';g.beginPath();g.arc(790,330,230,0,7);g.fill();g.fillStyle='#ff5a1f';for(let i=0;i<7;i++)g.fillRect(500,360+i*32,600,6+i*3.4)},'std'],
['#efefef','#0a0a0a','#cfd6e6',(g)=>{g.fillStyle='#0a0a0a';for(let i=0;i<22;i++)g.fillRect(620+i*19,0,2+i*.72,H)},'std'],
['#111','#fff','#c89bff',(g,a)=>cover(g,a.wave,.42),'pic','wave'],
['#3a0ca3','#fff','#7b2cff',(g)=>{for(let i=0;i<6;i++){g.fillStyle=`hsl(${262+i*9} 95% ${34+i*8}%)`;const x=430+i*110;g.beginPath();g.moveTo(x,0);g.lineTo(x+170,0);g.lineTo(x+370,H/2);g.lineTo(x+170,H);g.lineTo(x,H);g.lineTo(x+200,H/2);g.fill()}},'std'],
['#f4c34a','#1a1000','#ffc23a',(g)=>{const q=g.createLinearGradient(0,0,W,H);q.addColorStop(0,'#ffe9a8');q.addColorStop(.45,'#e8ab2e');q.addColorStop(.6,'#fff0bd');q.addColorStop(1,'#c9851a');g.fillStyle=q;g.fillRect(0,0,W,H);frame(g,'#1a1000')},'ser'],
['#00b3ff','#fff','#00a8ff',(g)=>{for(let i=0;i<7;i++){g.fillStyle=i%2?'#00b3ff':'#0a63ff';g.beginPath();g.arc(840,120,560-i*80,0,7);g.fill()}},'big'],
['#111','#fff','#ff3b2f',(g,a)=>cover(g,a.mike,.2),'pic','mike'],
['#7a0019','#ffd9c7','#e3002f',(g)=>frame(g,'#ffb59a'),'ser']];
function frame(g,c){g.strokeStyle=c;g.lineWidth=7;g.strokeRect(34,34,W-68,H-68);g.lineWidth=2;g.strokeRect(50,50,W-100,H-100);g.save();g.translate(W/2,H/2);g.globalAlpha=.16;for(let i=0;i<60;i++){g.rotate(Math.PI/30);g.beginPath();g.ellipse(0,0,420,96,0,0,7);g.stroke()}g.restore()}
function cover(g,i,f){if(!i)return;const s=W/i.width;g.drawImage(i,0,-(i.height*s-H)*f,W,i.height*s);const q=g.createLinearGradient(0,0,W*.85,0);q.addColorStop(0,'rgba(0,0,0,.72)');q.addColorStop(.6,'rgba(0,0,0,.2)');q.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=q;g.fillRect(0,0,W,H)}
const art={nap:await img(picture('napoleon-crossing-the-alps')),wave:await img(picture('the-ninth-wave')),mike:await img(picture('saint-michael-the-archangel'))};
const logos=new Map();await Promise.all([...new Set(list.map(p=>p.logo))].map(async u=>logos.set(u,await img(u))));
const sheet=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return[c,c.getContext('2d')]};
// p: { design, title, amount, name, date, logo }. Every part but the design can be left out.
const cards=list.map(p=>{const[bg,ink,acc,draw,kind]=D[p.design%D.length],[c,g]=sheet();g.fillStyle=bg;g.fillRect(0,0,W,H);draw(g,art);g.fillStyle=ink;
 const T=(s,x,y,weight,size,face,{align='left',alpha=1,room=W-120}={})=>{if(!s)return;g.textAlign=align;g.globalAlpha=alpha;g.font=`${weight} ${size}px ${face}`;const w=g.measureText(s).width;if(w>room)g.font=`${weight} ${Math.floor(size*room/w)}px ${face}`;g.fillText(s,x,y);g.globalAlpha=1};
 const L=(x,y,s)=>{const i=logos.get(p.logo);if(!i)return;g.save();g.beginPath();g.roundRect(x,y,s,s,s*.22);g.clip();g.drawImage(i,x,y,s,s);g.restore()};
 const when=p.date?day(p.date):'',mid={align:'center',room:W-190};
 if('letterSpacing'in g)g.letterSpacing=kind==='ser'?'0px':'-2px';
 if(kind==='ser'){T(p.title,W/2,178,500,58,SER,mid);T(p.amount,W/2,362,500,184,SER,mid);T(p.name,W/2,446,500,50,SER,mid);T(when,W/2,500,500,32,SER,{...mid,alpha:.8});L(W/2-29,522,46)}
 else{CynMark.draw(g,58,52,74,ink);L(W-58-72,54,72);if(kind==='big')T(p.amount,46,H-196,800,280,SANS,{room:W-110});else{T(p.title,60,H-322,600,40,SANS);T(p.amount,52,H-170,700,168,SANS)}
 T(p.name,60,H-92,650,38,SANS);T(when,60,H-50,500,31,SANS,{alpha:.85})}
 return{c,acc}});
{const[c,x]=sheet(),g=x.createRadialGradient(512,300,30,512,320,640);g.addColorStop(0,'#55565b');g.addColorStop(1,'#232428');x.fillStyle=g;x.fillRect(0,0,W,H);x.strokeStyle='rgba(255,255,255,.5)';x.lineWidth=3;x.strokeRect(44,44,W-88,H-88);x.fillStyle='#fff';x.textAlign='center';x.font=`500 104px ${SER}`;x.fillText('Your first payout',512,300);x.fillText('goes here',512,412);cards.push({c,acc:'#9a9ca3'})}
return cards};
