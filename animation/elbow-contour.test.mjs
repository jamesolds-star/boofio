import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {elbowContour} from './boofio-elbow-contour.mjs'
import {createSwingSampler} from './boofio-swing.mjs'

const data=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)))
const rig=data('./skeleton.json')
const sample=createSwingSampler(rig,data('./clubs/catalogue.json'))
const qmul=([x,y,z,w],[a,b,c,d])=>[w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
const spin=(q,p)=>qmul(qmul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3)
const add=(x,y)=>x.map((v,i)=>v+y[i])
const sub=(x,y)=>x.map((v,i)=>v-y[i])
function toWorld(joints) {
 const frames=[]
 for(const joint of joints){
   const i=frames.length
   const parent=rig.joints.findIndex(j=>j.name===rig.joints[i].parent)
   frames.push(parent<0?{p:joint.translation,q:joint.rotation}:{
     p:add(frames[parent].p,spin(frames[parent].q,joint.translation)),
     q:qmul(frames[parent].q,joint.rotation)
   })
 }
 return frames
}
function onSkin(f,p,d){
 return add(f.p,spin(f.q,add(d.translation,spin(d.rotation,p))))
}
test('elbow contours turn the visible arms while the club-side wrist and shoulder stay at their original coordinates',()=>{
 for(const club of ['driver','iron','wedge','putter']){
  for(const phase of [0,.05,.19,.42]){
   const pose=sample(club,phase),frames=toWorld(pose.joints)
   const motion=elbowContour(pose.joints,{clip:'Swing_'+club,phase})
   for(const [side,u,f,h] of [['L',21,22,23],['R',38,39,40]]){
    const arm=motion[side]
    const atShoulder=onSkin(frames[u],[0,0,0],arm.upper)
    const atWrist=onSkin(frames[f],pose.joints[h].translation,arm.fore)
    const elbowUpper=onSkin(frames[u],pose.joints[f].translation,arm.upper)
    const elbowFore=onSkin(frames[f],[0,0,0],arm.fore)
    assert.ok(Math.hypot(...sub(atShoulder,frames[u].p))<1e-7)
    assert.ok(Math.hypot(...sub(atWrist,frames[h].p))<1e-7)
    assert.ok(Math.hypot(...sub(elbowUpper,elbowFore))<1e-7)
    if(club==='driver' && phase===0)assert.ok(elbowFore[1]>frames[f].p[1]+.018)
   }
  }
  const pose=sample(club,.68)
  assert.equal(elbowContour(pose.joints,{clip:'Swing_'+club,phase:.68}),null)
  assert.equal(elbowContour(pose.joints,{clip:'Result_birdie',phase:0}),null)
 }
})
