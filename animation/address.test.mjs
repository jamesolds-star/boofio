import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createSwingSampler} from './boofio-swing.mjs'
import {createAddressAnimator} from './boofio-address.mjs'
const json=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)))
const rig=json('./skeleton.json'), catalogue=json('./clubs/catalogue.json'),sample=createSwingSampler(rig,catalogue)
const parents=rig.joints.map(j=>rig.joints.findIndex(p=>p.name===j.parent))
function product(a,b){
 const [x,y,z,w]=a,[u,v,s,t]=b
 return [w*u+x*t+y*s-z*v,w*v-x*s+y*t+z*u,w*s+x*v-y*u+z*t,w*t-x*u-y*v-z*s]
}
const inverse=q=>[-q[0],-q[1],-q[2],q[3]]
const rotate=(q,point)=>product(product(q,[...point,0]),inverse(q)).slice(0,3)
function fk(pose){
 const result=[]
 pose.joints.forEach((j,i)=>{
  const src=result[parents[i]]
  if(!src){result.push({p:j.translation,q:j.rotation});return}
  const r=src.q, offset=product(product(r,[...j.translation,0]),[-r[0],-r[1],-r[2],r[3]])
  result.push({p:src.p.map((v,k)=>v+offset[k]),q:product(r,j.rotation)})
 })
 return result
}
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const rad=(a,b)=>2*Math.acos(Math.min(1,Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))))*180/Math.PI
function relativeToClub(point,club) {
 return rotate(inverse(club.rotation),point.map((v,i)=>v-club.translation[i]))
}
test('four address poses keep the soles planted and both palms fixed to the moving shaft during the waggle',()=>{
 for(const type of ['driver','iron','wedge','putter']){
  const pose=sample(type,0),baseline=fk(pose),sampleAddress=createAddressAnimator()
  let headTurn=0,changeInChest=0,changeInFingers=0,peakWaggle=0
  for(let n=0;n<300;n++){
   const shown=sampleAddress(pose,{type,phase:'ready',time:n/60}),actual=fk(shown)
   for(const id of [34,51]){
    assert(dist(relativeToClub(actual[id].p,shown.club),relativeToClub(baseline[id].p,pose.club))<1e-9)
    const originalQ=product(inverse(pose.club.rotation),baseline[id].q),shownQ=product(inverse(shown.club.rotation),actual[id].q)
    assert(rad(originalQ,shownQ)<.00001)
   }
   for(const id of [56,62]){
    assert(dist(actual[id].p,baseline[id].p)<1e-10)
    assert(rad(actual[id].q,baseline[id].q)<.00001)
   }
   peakWaggle=Math.max(peakWaggle,rad(shown.club.rotation,pose.club.rotation))
   assert.equal(shown.ball,pose.ball)
   headTurn=Math.max(headTurn,rad(actual[5].q,baseline[5].q));changeInChest=Math.max(changeInChest,dist(actual[4].p,baseline[4].p));changeInFingers=Math.max(changeInFingers,rad(actual[28].q,baseline[28].q))
  }
  assert(headTurn>(type==='putter'?22:32));assert(changeInChest>.001);assert(changeInFingers>3.5)
  assert(peakWaggle>(type==='putter'?1.8:4));assert(peakWaggle<(type==='putter'?2.8:7))
 }
})
test('a rehearsal clears the ball and turf and settles when the meter starts',()=>{
 for(const type of ['driver','iron','wedge','putter']){
  const base=sample(type,0),address=createAddressAnimator(),head=catalogue.variants.find(v=>v.type===type).face_anchor_m
  const face=pose=>rotate(pose.club.rotation,head).map((v,k)=>v+pose.club.translation[k])
  const start=face(base)
  let last,travel=0
  for(let frame=0;frame<=45;frame++){
   last=address(base,{type,phase:'ready',time:frame/60})
   const p=face(last)
   assert(p[1]>=start[1]-1e-8)
   assert(dist(p,base.ball)>=dist(start,base.ball)-1e-8)
   travel=Math.max(travel,dist(p,start))
  }
  assert(travel>(type==='driver'?.08:type==='putter'?.025:.045))
  assert.deepEqual(address(base,{type,phase:'charging',time:46/60}).club,last.club)
  assert.equal(address(base,{type,phase:'charging',time:46/60+.28}),base)
 }
})
test('idle palette identity changes at most 24 times per second on a 120 Hz clock',()=>{
 const type='driver',phase='ready',base=sample(type,0),address=createAddressAnimator(),seen=new Set()
 for(let frame=0;frame<120;frame++)seen.add(address(base,{phase,type,time:frame/120}).joints)
 assert(seen.size>=22&&seen.size<=24)
})
test('pressing swing at peak gaze returns smoothly to one cached meter pose, preserving shot contact',()=>{
 const type='wedge',base=sample(type,0),address=createAddressAnimator()
 let last
 for(let frame=0;frame<=110;frame++)last=address(base,{type,phase:'ready',time:frame/60})
 const locked=address(base,{type,phase:'charging',time:111/60})
 assert.deepEqual(locked,last)
 const firstTurn=rad(locked.joints[5].rotation,base.joints[5].rotation)
 const middle=address(base,{type,phase:'charging',time:111/60+.14})
 assert(rad(middle.joints[5].rotation,base.joints[5].rotation)<firstTurn)
 for(let i=0;i<60;i++)assert.equal(address(base,{type,phase:'charging',time:111/60+.27+i/120}),base)
 for(let i=0;i<60;i++){
  const f=i/59,stroke=sample(type,f)
  assert.equal(address(stroke,{type,phase:'swing',time:3.2+i/60,swingPhase:f}),stroke)
 }
})
test('reduced motion, reset, backwards time and score screens respect the supplied underlying pose',()=>{
 const sampleAddress=createAddressAnimator(),type='putter',base=sample(type,0)
 sampleAddress(base,{time:1,phase:'ready',type})
 assert.equal(sampleAddress(base,{time:2,phase:'ready',type,reducedMotion:true}),base)
 assert.equal(sampleAddress(base,{time:3,phase:'ready',type}),base)
 sampleAddress(base,{time:4,phase:'ready',type})
 assert.equal(sampleAddress(base,{time:0,phase:'ready',type}),base)
 assert.equal(sampleAddress(base,{time:.1,phase:'holed',type}),base)
})
