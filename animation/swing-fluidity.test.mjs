import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createSwingSampler, IMPACT_PHASE} from './boofio-swing.mjs'
import {createReactionSampler} from './boofio-reaction.mjs'

const json=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))
const rig=json('./skeleton.json'), catalogue=json('./clubs/catalogue.json')
const sample=createSwingSampler(rig,catalogue)
const parents=rig.joints.map(j=>rig.joints.findIndex(p=>p.name===j.parent))
const types=['driver','iron','wedge','putter'], strengths=[0,.05,.2,.5,.85,1]
const add=(a,b)=>a.map((v,i)=>v+b[i])
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const norm=a=>Math.hypot(...a)
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
function product([x,y,z,w],[u,v,s,t]){
  return [w*u+x*t+y*s-z*v,w*v-x*s+y*t+z*u,w*s+x*v-y*u+z*t,w*t-x*u-y*v-z*s]
}
const rotate=(q,v)=>product(product(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3)
function world(pose){
  const result=[]
  for(const [i,j] of pose.joints.entries()){
    const parent=result[parents[i]]
    result.push(parent?{p:add(parent.p,rotate(parent.q,j.translation)),q:product(parent.q,j.rotation)}:{p:j.translation,q:j.rotation})
  }
  return result
}
const angularGap=(a,b)=>2*Math.acos(Math.min(1,Math.abs(dot(a,b))))*180/Math.PI
const yaw=q=>{const f=rotate(q,[0,0,1]);return Math.atan2(f[0],f[2])*180/Math.PI}

test('every power squares the fitted face on the stationary ball with continuous, forward impact velocity',()=>{
  const d=.0001
  for (const type of types) for(const power of strengths){
    const shot=sample(type,IMPACT_PHASE,power)
    const face=sample.face(type,IMPACT_PHASE,power)
    const target=sub(shot.ball,[.021335,0,0])
    assert(norm(sub(face,target))<1e-6)
    const incoming=sub(face,sample.face(type,IMPACT_PHASE-d,power))
    const outgoing=sub(sample.face(type,IMPACT_PHASE+d,power),face)
    assert(incoming[0]>0 && outgoing[0]>0)
    assert(dot(incoming,outgoing) / (norm(incoming)*norm(outgoing))>.999)
    assert(Math.abs(norm(incoming)/norm(outgoing)-1)<.025)
    const socket=catalogue.variants.find(v=>v.type===type).face_anchor_m
    for(const t of [.44,.60,.70,.98]){
      const p=sample(type,t,power).club
      assert(norm(sub(sample.face(type,t,power),add(p.translation,rotate(p.rotation,socket))))<1e-9)
    }
  }
})

test('pressure returns to the lead side, then the hips unwind while the shoulders still load',()=>{
  const top=t=>world(sample('driver',t))
  const [early,shift,hips,chest]=[.405,.46,.50,.52].map(top)
  assert(shift[3].p[0]>early[3].p[0])
  assert(yaw(hips[3].q)>yaw(shift[3].q)+1.2)
  assert(yaw(chest[4].q)<yaw(shift[4].q)-1.4)
  assert(hips[3].p[1]-top(.59)[3].p[1]>.003)
  assert(Math.abs(yaw(top(.68)[5].q))<5)
  assert(yaw(top(.90)[5].q)>30)
  assert(angularGap(top(.60)[22].q,top(.74)[22].q)>25)
})

test('short strokes have less travel and the putter stays quiet through impact',()=>{
  for(const type of types){
    const tip=t=>norm(sub(sample.face(type,t,.05),sample.face(type,IMPACT_PHASE,.05)))
    const full=t=>norm(sub(sample.face(type,t,1),sample.face(type,IMPACT_PHASE,1)))
    assert(tip(.47)<full(.47)*.89,type)
    assert(tip(.75)<full(.75)*.86,type)
  }
  const a=sample('putter',.53,.22), b=sample('putter',.74,.22)
  assert(angularGap(a.joints[3].rotation,b.joints[3].rotation)<.001)
  assert(angularGap(a.joints[5].rotation,b.joints[5].rotation)<7)
})

test('grip contacts and shoe pivots survive club and power variation',()=>{
  for(const type of types) for(const power of strengths){
    const grip=catalogue.variants.find(v=>v.type===type).trail_anchor_m
    const coords=pose=>{
      const w=world(pose)
      const toeLocal=[0,-rig.joints[62].rest_world_m[1],.213]
      return {w, toe:add(w[62].p,rotate(w[62].q,toeLocal))}
    }
    const start=coords(sample(type,0,power))
    for(let i=0;i<=100;i++){
      const pose=sample(type,i/100,power),{w,toe}=coords(pose)
      assert(norm(sub(toe,start.toe))<1e-5)
      assert(norm(sub(w[56].p,start.w[56].p))<1e-5)
      assert(norm(sub(w[34].p,pose.club.translation))<.020)
      assert(norm(sub(w[51].p,add(pose.club.translation,rotate(pose.club.rotation,grip))))<.020)
    }
  }
})

test('score reaction opens from the exact scoring club and stroke length',()=>{
  const reaction=createReactionSampler(rig,catalogue)
  for(const type of types) for(const power of [.12,.8]){
    const finish=sample(type,1,power), start=reaction('birdie',0,type,power)
    assert(norm(sub(finish.club.translation,start.club.translation))<1e-5)
    assert(angularGap(finish.club.rotation,start.club.rotation)<.001)
    const a=world(finish),b=world(start)
    assert(Math.max(...a.map((p,i)=>norm(sub(p.p,b[i].p))))<1e-5)
  }
})

// Grip-distance checks alone cannot catch a wrist spinning about a correctly placed socket.
test('both wrists turn continuously through the top and release across power settings',()=>{
  for(const type of types) for(const power of [.12,.5,.86,1]){
    let previous=sample(type,0,power)
    for(let step=1;step<=500;step++){
      const next=sample(type,step/500,power)
      for(const bone of [22,23,39,40]){
        const angle=angularGap(next.joints[bone].rotation,previous.joints[bone].rotation)
        assert(angle<14,`${type} at ${power} power, phase ${step/500}, bone ${bone}, step ${angle}°`)
      }
      previous=next
    }
  }
})
