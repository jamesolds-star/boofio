import assert from 'node:assert/strict'
import test from 'node:test'
import {solveFlight,positionOnFlight} from '../src/ball-flight.mjs'
import {clubs,demoRound,tee,pin,zone,readLie,putterForDistance,simulate,hole} from '../src/course.mjs'
import {courseWind} from '../src/weather.mjs'

const origin={x:0,z:0}
const dry={wind:[0,0],wetness:0,temperatureC:15}
function bed(surface='Green', grade=0) {
 const length=Math.hypot(1,grade)
 return {
  pin:{x:40,z:480},bounds:{minX:-300,maxX:300,minZ:-50,maxZ:500},
  height:(x,z)=>z*grade,normal:()=>[0,1/length,-grade/length],zone:()=>surface,
 }
}
function stroke(ground, club, power, options={}, angle=0){
 return solveFlight(ground,origin,club,angle,power,{weather:dry,...options})
}
const iron=clubs[2],putter=clubs[4]

test('draw and fade establish mirrored air curvature, progressively rather than an aim offset',()=>{
 const terrain=bed()
 const left=stroke(terrain,iron,.9,{shape:-1}), right=stroke(terrain,iron,.9,{shape:1})
 const straight=stroke(terrain,iron,.9)
 assert.ok(Math.abs(straight.firstLanding.x)<.001)
 assert.ok(Math.abs(left.firstLanding.x+right.firstLanding.x)<.001)
 assert.ok(right.firstLanding.x>12)
 assert.ok(Math.abs(positionOnFlight(left,.1).x)<.04)
 assert.ok(positionOnFlight(left,2).x < -2)
})
test('late shape bands preserve early flight and bend only the later trajectory',()=>{
 const terrain=bed()
 const neutral=stroke(terrain,iron,.9)
 const late=stroke(terrain,iron,.9,{shapeBands:[0,0,1]})
 assert.deepEqual(positionOnFlight(neutral,2),positionOnFlight(late,2))
 assert.ok(late.firstLanding.x>1)
 const same=stroke(terrain,iron,.9,{shapeBands:[.4,.4,.4]})
 assert.deepEqual(same.end,stroke(terrain,iron,.9,{shape:.4}).end)
})
test('spin choices alter post-carry travel and a high-spin wedge can come back',()=>{
 const t=bed()
 const standard=stroke(t,iron,.9), back=stroke(t,iron,.9,{spin:'backspin'}), top=stroke(t,iron,.9,{spin:'topspin'})
 assert.ok(top.roll>standard.roll && standard.roll>back.roll)
 const wedge=stroke(t,clubs[3],.84,{spin:'super-backspin'})
 const furthest=Math.max(...wedge.samples.map(p=>p.z))
 assert.ok(furthest>wedge.firstLanding.z && wedge.end.z<furthest-.5)
})
test('air-relative crosswind drifts a ball downwind; headwind cuts carry',()=>{
 const t=bed()
 const straight=stroke(t,iron,.9)
 const cross=stroke(t,iron,.9,{weather:{...dry,wind:[7,0]}})
 const head=stroke(t,iron,.9,{weather:{...dry,wind:[0,-7]}})
 const tail=stroke(t,iron,.9,{weather:{...dry,wind:[0,7]}})
 assert.ok(cross.firstLanding.x>8)
 assert.ok(head.carry<straight.carry && straight.carry<tail.carry)
})
test('green, fringe, fairway, rough and sand progressively shorten a level putt; wet turf checks sooner',()=>{
 let last=Infinity
 for(const name of ['Green','Fringe','Fairway','Rough','Bunker']){
  const t=bed(name)
  const s=stroke(t,putter,.55), wet=stroke(t,putter,.55,{weather:{...dry,wetness:1}})
  assert.ok(s.roll<last && wet.roll<s.roll)
  assert.ok(s.contacts.length===0 && s.carry===0)
  last=s.roll
 }
 const slope=bed('Green',.035)
 assert.ok(stroke(slope,putter,.5,{},0).travel < stroke(slope,putter,.5,{},Math.PI).travel)
 const stop=stroke(slope,putter,0)
 assert.equal(stop.travel,0)
})
test('putts have no airborne spin control and do not respond to wind',()=>{
 const t=bed(), clean=stroke(t,putter,.5)
 const other=stroke(t,putter,.5,{weather:{...dry,wind:[9,8]},shape:-1,shapeBands:[-1,1,0],spin:'super-backspin'})
 assert.deepEqual(clean.end,other.end)
 assert.equal(other.shape,0);assert.equal(other.spin,'standard')
})
test('impact times, sample interpolation and travelled distance remain consistent across rebounds',()=>{
 const t=bed('Fairway'), s=stroke(t,iron,.9,{shape:.7})
 assert.ok(s.contacts.length>=2)
 assert.equal(s.contacts[0],s.firstLanding.time)
 assert.deepEqual(s.contacts,s.impactEvents.map(event=>event.time))
 assert.ok(s.impactEvents.every(event=>event.surface==='Fairway' && event.normalSpeed>=0))
 assert.ok(s.samples.every((p,i)=>!i || p.t>s.samples[i-1].t))
 assert.deepEqual(positionOnFlight(s,s.elapsed+10),s.end)
 assert.ok(Math.abs(s.travel-(s.carry+s.roll))<2)
 assert.ok(s.groundRoll<=s.roll)
 assert.ok(Math.abs(s.samples.at(-1).t-s.elapsed)<.000001)
})
test('a slow central putt drops, a fast putt and a putt outside the cup lip continue',()=>{
 const t={...bed(),pin:{x:0,z:3}}
 assert.equal(stroke(t,putter,.35).status,'Holed')
 assert.equal(stroke(t,putter,.85).status,'Stopped')
 t.pin.x=.10
 assert.equal(stroke(t,putter,.35).status,'Stopped')
})
test('crossing water in the air is legal; water contact and each outer boundary produce explicit penalties',()=>{
 const strip={...bed('Fairway'),zone:(x,z)=>z>25&&z<43?'Water':'Fairway',waterLevel:()=>0}
 assert.equal(stroke(strip,iron,.86).status,'Stopped')
 const pond={...strip,zone:(x,z)=>z>5?'Water':'Fairway'}
 assert.equal(stroke(pond,iron,.86).penaltyReason,'Water')
 for(const heading of [0,Math.PI*.5,Math.PI,-Math.PI*.5]){
  const t={...bed(),bounds:{minX:-2,maxX:2,minZ:-2,maxZ:2}}
  assert.equal(stroke(t,putter,.8,{},heading).penaltyReason,'Out of bounds')
 }
})

test('mapped Richmond Park par 4 plays from tee through all three shots in dry and rain presets',()=>{
 for(const weather of [dry,{wind:[-3.1,2.6],temperatureC:12,wetness:.76}]){
  const [drive,approach,putt]=demoRound(weather)
  assert.equal(zone(tee.x,tee.z),'Tee')
  assert.equal(zone(pin.x,pin.z),'Green')
  assert.equal(drive.lie,'Fairway')
  assert.equal(approach.lie,'Green')
  assert.equal(zone(approach.firstLanding.x,approach.firstLanding.z),'Green')
  assert.equal(putt.status,'Holed')
  assert.deepEqual(approach.from,drive.end)
  assert.deepEqual(putt.from,approach.end)
  assert.ok(drive.impactEvents.length>0 && approach.impactEvents.length>0 && putt.impactEvents.length===0)
  const report=readLie(tee,0)
  assert.ok(Number.isFinite(report.alongSlope) && Number.isFinite(report.crossSlope))
 }
})

test('73-yard sand wedge reproduces observed flight, two rebound intervals and delayed check',()=>{
 // Nintendo spinshot.mp4 frames 53 (strike), 368 (first impact HUD), 438 and ~469.
 // The 59.94-fps capture rounds distances to whole yards. Only this launch is calibrated.
 const s=stroke(bed(),clubs[3],.9072,{spin:'super-backspin'}),yard=.9144
 const [first,second,third]=s.contacts
 const maxRelease=Math.max(...s.samples.map(p=>p.z))-s.firstLanding.z
 assert.ok(Math.abs(first-315*1001/60000)<.04)
 assert.ok(Math.abs(second-first-70*1001/60000)<.05)
 assert.ok(Math.abs(third-second-31*1001/60000)<.05)
 assert.ok(Math.abs(s.carry/yard-73)<.5)
 assert.ok(Math.abs(maxRelease/yard-5)<.5)
 assert.ok(Math.abs((s.end.z-s.firstLanding.z)/yard-4)<.5)
})

test('height shaping alters the selected segment and leaves a neutral launch unchanged',()=>{
 const t=bed('Fairway'),base=stroke(t,iron,.9)
 const neutral=stroke(t,iron,.9,{heightBands:[0,0,0]})
 assert.deepEqual(base.samples,neutral.samples)
 const high=stroke(t,iron,.9,{heightBands:[1,0,0]})
 const low=stroke(t,iron,.9,{heightBands:[-1,0,0]})
 assert.ok(high.apex>base.apex+2 && low.apex<base.apex-2)
 const late=stroke(t,iron,.9,{heightBands:[0,0,-1]})
 assert.deepEqual(positionOnFlight(late,1),positionOnFlight(base,1))
 assert.ok(late.firstLanding.time<base.firstLanding.time)
})

test('measured launch bypasses club, power, terrain boost and selected shaping',()=>{
 const launch={speedMps:60.35,loftDeg:11.1,spinRpm:4800,axisDeg:-2.5}
 const factory=surface=>({...bed(),zone:(x,z)=>z<1?surface:'Fairway'})
 const a=stroke(factory('Rough'),clubs[3],.23,{launch,shape:-1,heightBands:[0,1,1]})
 const b=stroke(factory('Tee'),clubs[0],1,{launch,shape:1,heightBands:[-1,0,0]})
 assert.deepEqual(a.samples,b.samples)
 assert.ok(a.firstLanding.x<0 && a.carry>150)
})

test('ranged putters deliver proportional distance and choose the smallest sufficient meter',()=>{
 for(const [metres,feet] of [[6,30],[18,100],[40,200]]){
  const c=putterForDistance(putter,metres)
  assert.equal(c.rangeFeet,feet)
  const roll=stroke(bed(),c,.5).roll
  assert.ok(Math.abs(roll-.5*.3048*feet)<.1)
 }
 assert.equal(putterForDistance(putter,3,100).rangeFeet,100)
 assert.equal(putterForDistance(putter,70).rangeFeet,200)
})

test('53.5 percent on the 30-foot meter reproduces the observed 15.3-foot putt pace',()=>{
 const gap=15.3*.3048,t={...bed(),pin:{x:0,z:gap}}
 const s=stroke(t,putterForDistance(putter,gap),.535)
 assert.equal(s.status,'Holed');assert.equal(s.puttRangeFeet,30)
 assert.ok(Math.abs(s.cupEntry.time-2)<.05)
 assert.ok(s.elapsed-s.cupEntry.time>.85)
 assert.ok(Math.abs(Math.hypot(s.end.x,s.end.z-gap)-.031)<1e-7)
 const settling=s.samples.filter(p=>p.t>s.cupEntry.time+.29)
 assert.ok(settling.length>=25 && settling.some(p=>p.y>s.end.y+.001))
 assert.ok(settling.every(p=>Math.hypot(p.x,p.z-gap)>=.0309))
})

test('standard driver keeps early distance checkpoints, extends late flight and preserves bounce intervals',()=>{
 const t=bed('Fairway'),options={weather:{...dry,wind:[-3.12928,0]}}
 const paced=stroke(t,clubs[0],.8421,options)
 const physical=stroke(t,{...clubs[0],name:'Reference physics'},.8421,options)
 assert.ok(Math.abs(paced.firstLanding.time-7.19)<.025)
 assert.ok(Math.abs(paced.carry/.9144-207)<.1)
 assert.deepEqual(paced.end,physical.end)
 for(const time of [1,2,3.39]){
  const a=positionOnFlight(paced,time),b=positionOnFlight(physical,time)
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<1e-5)
 }
 assert.ok(Math.abs((paced.contacts[1]-paced.contacts[0])-(physical.contacts[1]-physical.contacts[0]))<1e-8)
 assert.ok(paced.samples.every((s,i)=>!i||s.t>paced.samples[i-1].t))
 const minimal=stroke(t,clubs[0],.8421,{...options,record:false})
 assert.equal(minimal.elapsed,paced.elapsed)
 assert.equal(minimal.firstLanding.time,paced.firstLanding.time)
})

test('ordinary Richmond 7-iron can ride the preset crosswind or turn back across its aim line',()=>{
 const breeze={...dry,wind:courseWind(6.2,58,hole.bearingDegrees)}
 const land=(weather,shape)=>simulate(tee,iron,0,.90,{weather,shape}).firstLanding.x
 const calm=land(dry,0),windOnly=land(breeze,0),left=land(breeze,-.5),right=land(breeze,.5)
 assert.ok(windOnly-calm>13&&windOnly-calm<16)
 assert.ok(left<0&&right>30)
 assert.ok(windOnly-left>16&&right-windOnly>16)
})
test('a late command bends the descent, and opposed bands reverse the heading on a calm carry',()=>{
 const level=bed('Fairway')
 const neutral=stroke(level,iron,.9)
 const late=stroke(level,iron,.9,{shapeBands:[0,0,1]})
 assert.deepEqual(positionOnFlight(late,2),positionOnFlight(neutral,2))
 assert.ok(late.firstLanding.x>3.6&&late.firstLanding.x<5)
 const zig=stroke(level,iron,.9,{shapeBands:[1,-1,-1]})
 const delta=t=>positionOnFlight(zig,t+.02).x-positionOnFlight(zig,t).x
 assert.ok(delta(zig.firstLanding.time*.25)>.04)
 assert.ok(delta(zig.firstLanding.time*.9)<-.025)
})
test('firm-fairway release approaches both filmed Treehouse drives and stays shorter in wet, rough and sand',()=>{
 const make=(club,power,surface,wetness=0)=>{
  const turf={...bed(surface),zone:(x,z)=>z<.03?'Tee':surface}
  return stroke(turf,club,power,{weather:{...dry,wind:[-3.12928,0],wetness}})
 }
 const yd=.9144,release=s=>Math.hypot(s.end.x-s.firstLanding.x,s.end.z-s.firstLanding.z)
 for(const [power,carry,time,run] of [[.84203,207,7.19,22],[.81533,199,6.99,20]]){
  const s=make(clubs[0],power,'Fairway')
  assert.ok(Math.abs(s.carry/yd-carry)<.1)
  assert.ok(Math.abs(s.firstLanding.time-time)<.025)
  assert.ok(Math.abs(release(s)/yd-run)<1.5)
  assert.ok(s.groundRoll>4.5)
 }
 const dryFair=make(clubs[0],.84203,'Fairway'),damp=make(clubs[0],.84203,'Fairway',1)
 const rough=make(clubs[0],.84203,'Rough'),deep=make(clubs[0],.84203,'Deep rough')
 const bunker=make(clubs[0],.84203,'Bunker')
 for(const shot of [damp,rough,deep,bunker])assert.deepEqual(shot.firstLanding,dryFair.firstLanding)
 assert.ok(release(damp)<.55*release(dryFair)&&release(damp)>release(rough))
 assert.ok(release(rough)<.43*release(dryFair)&&release(deep)<.53*release(rough))
 assert.ok(release(bunker)<.4*release(deep))
})
