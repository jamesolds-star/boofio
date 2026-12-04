import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createSwingSampler,IMPACT_PHASE} from '../../animation/boofio-swing.mjs'
import {ballAt,clubs,height,pin,simulate,tee} from '../src/course.mjs'
import {ballDisplay,fittedStrikeWorld,physicalRadius} from '../src/strike-presentation.mjs'
import {shotCamera,viewProjection} from '../src/scene.mjs'
import {appendShotEffects} from '../src/shot-effects.mjs'

const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)))
const rig=createSwingSampler(json('../../animation/skeleton.json'),json('../../animation/clubs/catalogue.json'))
const modelPoint=(m,[x,y,z])=>[0,1,2].map(i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i])
const diff=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))

test('the fitted face meets the visible surface at the strike and the launch center does not step off its peg',()=>{
 for(const [name,type,spot,stroke,teed] of [
  ['Driver','driver',tee,1,true],['7 Iron','iron',{x:7,z:175},2,false],
  ['Wedge','wedge',{x:4,z:263},3,false],['Putter','putter',{x:pin.x-1,z:pin.z-3},4,false]]){
  const shot=simulate(spot,clubs.find(c=>c.name===name),.76,.72)
  const atRest={ball:{...spot,y:height(spot.x,spot.z)+physicalRadius},address:spot,aim:.76,club:name,stroke}
  const contact={...atRest,clock:0,shot,ball:ballAt(shot,0),inMotion:true}
  for(const r of [.046,.065]){
   const center=ballDisplay(atRest,r)
   assert.ok(diff(center,ballDisplay(contact,r))<1e-8)
   assert.ok(Math.abs(center[1]-height(spot.x,spot.z)-r-(teed?.032:0))<1e-8)
   const world=fittedStrikeWorld(rig(type,0).ball,contact,r)
   const face=modelPoint(world,rig.face(type,IMPACT_PHASE,.72))
   assert.ok(Math.abs(diff(face,center)-r)<1e-5,name+' sweet spot')
   assert.ok(diff(face,modelPoint(world,rig.face(type,IMPACT_PHASE-.04,.72)))>.025)
  }
 }
})

test('swing glint is restricted to the actual strike and clean putts keep their quiet contact',()=>{
 const sample=simulate(tee,clubs[0],0,.8)
 const camera={eye:[0,17,-4]}
 function glints(time,club='Driver',reducedMotion=false){
  const emitted=[]
  const shot={...sample,club}
  appendShotEffects(emitted,{shot,clock:time,ball:ballAt(shot,time),address:tee,club,stroke:1,
   inMotion:time>=0,displayRadius:.046,reducedMotion},(out,a,b,c,tint,id)=>{if(id===3.53)out.push(tint)},()=>{},()=>{},camera)
  return emitted.length
 }
 assert.equal(glints(-.001),0)
 assert.equal(glints(0),4);assert.equal(glints(.034),4);assert.equal(glints(.06),0)
 assert.equal(glints(0,'Putter'),0);assert.equal(glints(0,'Driver',true),0)
})

test('the lofted camera cuts on time, matching the ball screen location on both sides',()=>{
 for(const aspect of [.7,1.33,16/9,2.33]){
  const shot=simulate(tee,clubs[0],.21,.88)
  function screen(t){
   const ball=ballAt(shot,t),m=viewProjection(shotCamera({ball,address:tee,shot,club:'Driver',aim:.21,stroke:1,clock:t,inMotion:true},aspect),aspect)
   const clip=[0,1,3].map(i=>m[i]*ball.x+m[i+4]*ball.y+m[i+8]*ball.z+m[i+12])
   return [clip[0]/clip[2],clip[1]/clip[2]]
  }
  assert.ok(diff(screen(.6999),screen(.7001))<.008)
 }
})

test('a tap-in holds its original camera tripod from putter strike to cup entry',()=>{
 const address={x:pin.x,z:pin.z-.45},shot=simulate(address,clubs.at(-1),0,.10)
 const setup={address,shot,aim:0,club:'Putter',stroke:4}
 const start=shotCamera({...setup,ball:address,inMotion:false})
 for(let t=0;t<shot.elapsed;t+=.017){
  const shotView=shotCamera({...setup,ball:ballAt(shot,t),clock:t,inMotion:true})
  assert.ok(diff(start.eye,shotView.eye)<1e-8)
 }
})
