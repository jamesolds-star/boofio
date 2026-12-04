import assert from 'node:assert/strict'
import test from 'node:test'
import {duration,filmState,fps,scenes,shots} from '../tools/film-plan.mjs'
import {secondTapSeconds} from '../src/stroke-timing.mjs'
import {ballAt,clubs,simulate} from '../src/course.mjs'
import {shotCamera,viewProjection} from '../src/scene.mjs'
import {weather} from '../tools/film-plan.mjs'

test('replay spin input arrives during the same double-tap window used to play the iron',()=>{
 const sections=scenes.filter(section=>section.kind==='Shot')
 assert.equal(sections.length,shots.length)
 for(const section of sections){
  const shot=shots[section.index],double=shot.spin==='super-backspin'||shot.spin==='topspin'
  assert.equal(section.audioInputs.length,double?1:0)
  if(double){
   const input=section.audioInputs[0]
   assert.equal(input.spin,shot.spin)
   assert.ok(input.time>section.lockAt&&input.time<section.lockAt+secondTapSeconds)
   assert.equal(filmState(input.time).state.meter,'SET')
  }
 }
})

test('each contact lands on its recorded frame and the closing putt drops before the result',()=>{
 const last=scenes.at(-2)
 for(const section of scenes.slice(0,-1)){
  assert.ok(Math.abs(section.contact*fps-Math.round(section.contact*fps))<1e-8)
  assert.equal(filmState(section.contact).state.clock,0)
 }
 assert.equal(shots.at(-1).status,'Holed')
 assert.ok(last.contact+shots.at(-1).cupEntry.time<scenes.at(-1).start)
 assert.equal(filmState(duration-1/fps).state.stage,'Result')
})

test('the crosswind tee shot bends beyond the same-power unshaped drive and finishes on fairway',()=>{
 const drive=shots[0],a=drive.angle
 const across=p=>(p.x-drive.from.x)*Math.cos(a)-(p.z-drive.from.z)*Math.sin(a)
 const along=p=>(p.x-drive.from.x)*Math.sin(a)+(p.z-drive.from.z)*Math.cos(a)
 const plain=simulate(drive.from,clubs[0],a,drive.power,{weather,spin:drive.spin,shape:0})
 const landing=drive.firstLanding
 assert.ok(across(landing)-across(plain.firstLanding)>15)
 const departure=drive.samples.filter(p=>p.t<landing.time).map(p=>Math.abs(across(p)-along(p)*across(landing)/along(landing)))
 assert.ok(Math.max(...departure)>8)
 assert.equal(drive.lie,'Fairway')
 assert.equal(shots[1].impactEvents[0].surface,'Green')
})

test('the rail camera keeps all three moving balls visible across wide and narrow viewports',()=>{
 for(const aspect of [.78,4/3,16/9,21/9]){
  for(const s of shots){
   const finish=s.cupEntry?.time??s.elapsed
   for(let t=0;t<finish;t+=1/30){
    const ball=ballAt(s,t)
    const cam=shotCamera({ball,address:s.from,aim:s.angle,clock:t,club:s.club,shot:s,inMotion:t>0},aspect)
    const mat=viewProjection(cam,aspect)
    const position=row=>mat[row]*ball.x+mat[4+row]*ball.y+mat[8+row]*ball.z+mat[12+row]
    const w=position(3)
    assert.ok(w>.11&&Math.abs(position(0)/w)<.87&&Math.abs(position(1)/w)<.86)
   }
  }
 }
})
