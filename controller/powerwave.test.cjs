'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('./powerwave.js');
const pad=(mapping='standard',index=0)=>({id:'Fixture Powerwave',mapping,index,connected:true,buttons:Array.from({length:18},()=>({value:0,pressed:false})),axes:[0,0,0,0]});
function press(p,i,on=true){p.buttons[i]={value:on?1:0,pressed:on};}
const fresh=()=>{const p=pad(),profile=P.standard(p),input=new P.Input();input.sample(p,profile);return {p,profile,input};};
test('physical printed Switch positions and literal direction names',()=>{
 const {p,profile,input}=fresh();
 assert.equal(P.validate(profile,p),'');
 for(const [i,k] of [[1,'A'],[0,'B'],[3,'X'],[2,'Y'],[5,'R'],[6,'ZL'],[7,'ZR'],[9,'Plus'],[12,'Up'],[13,'Down'],[14,'Left'],[15,'Right']]){
  press(p,i);assert.deepEqual([...input.sample(p,profile).pressed],[k]);assert.equal(input.sample(p,profile).pressed.size,0);
  press(p,i,false);assert.deepEqual([...input.sample(p,profile).released],[k]);
 }
});
test('button with a nonbinary value has a hysteretic press and release',()=>{
 const {p,profile,input}=fresh();
 p.buttons[7]={value:.52,pressed:false};assert.equal(input.sample(p,profile).pressed.size,0);
 p.buttons[7].value=.60;assert(input.sample(p,profile).pressed.has('ZR'));
 p.buttons[7].value=.40;assert(input.sample(p,profile).held.has('ZR'));
 p.buttons[7].value=.30;assert(input.sample(p,profile).released.has('ZR'));
});
test('held controls do not leak through initial connection, tab refocus, profile change or reconnect',()=>{
 const {p,profile,input}=fresh();
 for(const boundary of ['focus','profile','reconnect','slot']){
  let pr=profile;press(p,0);input.sample(p,pr);p.axes[0]=.94;
  if(boundary==='focus')input.sample(p,pr,{active:false});
  if(boundary==='profile')pr={...pr};
  if(boundary==='reconnect')input.sample(null,null);
  if(boundary==='slot')p.index++;
  const first=input.sample(p,pr);
  assert.equal(first.held.size,0);assert.equal(first.axes.LX,0);assert.equal(first.value.B,0);
  press(p,0,false);p.axes[0]=0;input.sample(p,pr);
  press(p,0);assert(input.sample(p,pr).pressed.has('B'));press(p,0,false);input.sample(p,pr);
 }
});
test('unknown mapping cannot be silently called standard',()=>{
 const p=pad('');assert.equal(P.standard(p),null);const foreign=pad();const inp=new P.Input();
 assert.equal(inp.sample(p,P.standard(foreign)).ready,false);
 const profile=P.standard(foreign);profile.device=P.signature(p);assert(P.validate(profile,p));
});
test('radial dead zone and normalized diagonals preserve aim polarity',()=>{
 const {p,profile,input}=fresh();p.axes=[.09,.09,1,1];
 const a=input.sample(p,profile).axes;assert.equal(a.LX,0);assert.equal(a.LY,0);assert(Math.abs(Math.hypot(a.RX,a.RY)-1)<1e-9);
 p.axes=[1,-.6,-.2,.3];const b=input.sample(p,profile).axes;assert(b.LY<0);assert(b.RX<0);assert.equal(b.RY,.3);
});
test('invalid bindings, duplicate inputs, alien device and corrupted profiles are rejected',()=>{
 const {p,profile}=fresh();
 for(const bad of [null,{...profile,deadzone:NaN},{...profile,bindings:{...profile.bindings,A:profile.bindings.B}},{...profile,bindings:{...profile.bindings,LY:{kind:'stick',index:12,end:1,rest:0}}},{...profile,device:'unrelated'}])assert(P.validate(bad,p));
 const reused={...profile,bindings:{...profile.bindings,X:{kind:'trigger',index:0,end:1,rest:0}}};assert(P.validate(reused,p));
});
test('complete remap with swapped face buttons, inverted stick, D-pad hat, analog triggers and optional right stick',()=>{
 const p=pad('');p.axes=[.025,.03,0,0,3.28,-1,1];const c=new P.Calibration(p);
 let now=0;const tick=(n=9)=>{for(let i=0;i<n;i++)c.tick(p,now+=20);};
 tick(26);assert.equal(c.state,'capture');
 const raw={A:0,B:1,X:3,Y:2,R:5,Plus:9};
 const hats={Up:-1,Down:.142857,Left:.714285,Right:-.428571};
 for(const k of P.steps){
  assert.equal(c.key,k);
  if(k==='RX'||k==='RY'){assert(c.skip());tick();continue;}
  else if(k in raw)press(p,raw[k]);
  else if(k in hats)p.axes[4]=hats[k];
  else if(k==='ZL')p.axes[5]=1;
  else if(k==='ZR')p.axes[6]=-1;
  else if(k==='LX')p.axes[0]=-1;
  else if(k==='LY')p.axes[1]=1;
  tick();
  assert.equal(c.state,'release','accept '+k);p.axes=[.025,.03,0,0,3.28,-1,1];p.buttons.forEach((_,i)=>press(p,i,false));tick();
 }
 assert(c.done);const profile=c.profile();assert.equal(P.validate(profile,p),'');
 const inp=new P.Input();inp.sample(p,profile);press(p,0);p.axes[4]=hats.Left;p.axes[0]=-.75;
 p.axes[6]=.1;
 const f=inp.sample(p,profile);assert(f.pressed.has('A'));assert(f.pressed.has('Left'));assert(!f.held.has('B'));assert(f.axes.LX>.7);
 assert(Math.abs(f.value.ZR-.45)<1e-6);assert(f.axes.RX===0&&f.axes.RY===0);
});
test('user may release between stages safely, repeated assignment cannot steal the next key',()=>{
 const p=pad('');let n=0;const c=new P.Calibration(p),tick=(k)=>{for(let i=0;i<k;i++)c.tick(p,n+=20);};
 press(p,1);tick(30);assert.equal(c.state,'neutral');
 press(p,1,false);tick(27);press(p,1);tick(11);assert.equal(c.key,'B');assert.equal(c.state,'release');
 tick(12);assert.equal(c.state,'release');press(p,1,false);tick(9);press(p,1);tick(15);
 assert.equal(c.state,'capture');assert.match(c.message,/already assigned/);
});
test('menu direction repeats once per tick after its dwell and hysteresis',()=>{
 const n=new P.MenuNavigator(),f=P.blank();f.axes.LY=.7;
 assert.equal(n.tick(f,0),'Down');assert.equal(n.tick(f,200),null);f.axes.LY=.4;
 assert.equal(n.tick(f,379),null);assert.equal(n.tick(f,381),'Down');assert.equal(n.tick(f,400),null);
 f.axes.LY=.28;assert.equal(n.tick(f,455),null);f.axes.LX=-1;assert.equal(n.tick(f,470),'Left');
});
test('complete rehearsal uses actual per-frame edge and hold semantics',()=>{
 const {p,profile,input}=fresh(),re=new P.Rehearsal();let now=0;
 const tick=(ms=17)=>re.tick(input.sample(p,profile),now+=ms);
 const tap=(k,ms=20)=>{press(p,P.controls[k]);tick(ms);press(p,P.controls[k],false);tick();};
 tap('A');assert.equal(re.position,1);
 tap('A');tap('B');tap('A');assert.equal(re.position,1);tap('A',246);assert.equal(re.position,1);tap('A',115);assert.equal(re.position,2);
 p.axes[2]=.85;tick();p.axes[2]=0;tick();
 tap('B');assert.equal(re.position,3);press(p,0);tick();tick(360);press(p,0,false);tick();assert.equal(re.position,4);
 tap('A');tap('B');tap('B',90);for(const k of ['X','R','Y','A','A','Plus'])tap(k);
 assert.equal(re.position,12);assert.equal(re.results.length,12);assert(re.results[1].intervalMs<=245);assert(re.results[3].holdMs>=350);
});
test('focus loss disarms an incomplete double tap and held fast-forward',()=>{
 const re=new P.Rehearsal();re.position=1;const f=P.blank();f.ready=true;f.pressed.add('A');re.tick(f,100);
 re.tick(P.blank(),130);re.tick(f,160);assert.equal(re.position,1);
 re.position=3;re.resetTransient();const down=P.blank();down.ready=true;down.pressed.add('B');down.held.add('B');
 re.tick(down,800);down.pressed.clear();re.tick(down,1200);re.tick(P.blank(),1220);
 const up=P.blank();up.ready=true;up.released.add('B');assert.equal(re.tick(up,1230),false);
});
