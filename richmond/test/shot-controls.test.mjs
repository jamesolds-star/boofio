import test from 'node:test'
import assert from 'node:assert/strict'
import {switchPad,nextPuttRange,enteredStickStep,lockSpin,accumulateShape,shapeArrow} from '../src/shot-controls.mjs'
import {shapeSegment} from '../src/stroke-timing.mjs'
import {halfWedge,canTapIn,tapInStroke} from '../src/short-game.mjs'
import {tee,pin,clubs,putterForDistance,simulate} from '../src/course.mjs'
import {solveFlight} from '../src/ball-flight.mjs'

const zeros=()=>[0,0,0]
test('the four Switch face buttons map to physical positions and spin locks are authoritative',()=>{
 assert.deepEqual([switchPad.confirm,switchPad.back,switchPad.map,switchPad.shotType],[1,0,3,2])
 assert.deepEqual([lockSpin('A'),lockSpin('A',true),lockSpin('B'),lockSpin('B',true)],['standard','topspin','backspin','super-backspin'])
})
test('club stick steps latch until neutral, and range cycling starts from displayed range',()=>{
 let latch=0,steps=[]
 for (const sample of [-.1,-.75,-.85,-.5,-.26,-.75,.8]){
  const next=enteredStickStep(sample,latch)
  if(next&&next!==latch)steps.push(next)
  latch=next
 }
 assert.deepEqual(steps,[-1,-1,1])
 assert.deepEqual([30,100,200].map(nextPuttRange),[100,200,30])
})
test('time-weighted shaping supports pressure, three lengths, opposite inputs and an independent later section',()=>{
 const x=zeros(),y=zeros()
 accumulateShape(x,y,0,.07,1,0);assert.equal(shapeArrow(x[0],y[0]),'→')
 accumulateShape(x,y,.07,.14,1,0);assert.equal(shapeArrow(x[0],y[0]),'→→')
 accumulateShape(x,y,.14,.22,1,0);assert.equal(shapeArrow(x[0],y[0]),'→→→')
 accumulateShape(x,y,.22,.30,-1,0);assert.equal(shapeArrow(x[0],y[0]),'→→')
 accumulateShape(x,y,1/3,2/3,-1,1);assert.equal(shapeArrow(x[1],y[1]),'↖↖↖')
 const a=zeros(),b=zeros();accumulateShape(a,b,0,.22,.5,0);assert.ok(Math.abs(a[0]-.5)<1e-6)
 assert.equal(x[2],0);assert.equal(y[2],0)
})
test('a partial final section accrues only its share of the actual sweep regardless of frame rate',()=>{
 const a=zeros(),b=zeros(),c=zeros(),d=zeros()
 accumulateShape(a,b,.28,.34,1,.25)
 for (let frame=28;frame<34;frame++)accumulateShape(c,d,frame/100,(frame+1)/100,1,.25)
 a.forEach((v,i)=>assert.ok(Math.abs(v-c[i])<1e-12));b.forEach((v,i)=>assert.ok(Math.abs(v-d[i])<1e-12))
 assert.ok(a[0]>a[1]);assert.ok(a[1]>0);assert.equal(a[2],0)
 assert.equal(shapeSegment(.9,.34),0);assert.equal(shapeSegment(1,.34),1)
})
test('half wedge halves carry on a level dry fairway and retains wedge bounce and spin',()=>{
 const flat={height:()=>0,normal:()=>[0,1,0],zone:()=>'Fairway',pin:{x:200,z:200},bounds:{minX:-500,maxX:500,minZ:-500,maxZ:500},wind:[0,0]}
 const full=solveFlight(flat,tee,clubs[3],0,1),half=solveFlight(flat,tee,halfWedge(clubs[3]),0,1)
 assert.ok(Math.abs(half.carry/full.carry-.5)<.002)
 assert.equal(half.club,'Wedge');assert.equal(halfWedge(clubs[3]).range,40)
 assert.ok(half.firstLanding&&half.impactEvents.length>0)
})
test('tap-ins physically cross the mapped cup from every side in dry and wet conditions',()=>{
 assert.equal(canTapIn(tee),false)
 for(const d of [.08,.35,.79])for(let n=0;n<10;n++){
  const a=n*Math.PI/5,from={x:pin.x+d*Math.sin(a),z:pin.z+d*Math.cos(a)}
  const putter=putterForDistance(clubs[4],d)
  assert.equal(canTapIn(from),true)
  for(const wetness of [0,1]){
   const weather={wetness,wind:[0,0]},tap=tapInStroke(from,putter,weather)
   assert.ok(tap);const shot=simulate(from,putter,tap.aim,tap.power,{weather})
   assert.equal(shot.status,'Holed');assert.ok(shot.cupEntry.time>0);assert.equal(shot.samples[0].x,from.x)
  }
 }
 assert.equal(canTapIn({x:pin.x+.81,z:pin.z}),false)
})
