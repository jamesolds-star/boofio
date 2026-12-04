import test from 'node:test'
import assert from 'node:assert/strict'
import {solveFlight} from '../src/ball-flight.mjs'
import {clubs,putterForDistance,simulate,pin,tee,ballAt,height} from '../src/course.mjs'
import {shotCamera,visibleBallRadius} from '../src/scene.mjs'
import {buildRivalReplay} from '../../rivals/replay.mjs'
import {playRivalMatch} from '../../rivals/match.mjs'

const flat=(name='Green')=>({pin:{x:0,z:0},bounds:{minX:-100,maxX:100,minZ:-100,maxZ:100},height:()=>0,normal:()=>[0,1,0],zone:()=>name,wind:[0,0]})
function roll(gap,offset,extra,putting,terrain=flat(),record=false) {
 const putter=putterForDistance(clubs[4],gap)
 return solveFlight(terrain,{x:0,z:-gap},putter,Math.atan2(offset,gap),Math.min(1,(gap+extra)/putter.puttRangeMetres),{putting,record})
}
test('softly played near misses bend continuously through the physical rim; broad misses, blasts, and short putts still miss',()=>{
 const standard=roll(3,.14,.45,'classic',flat(),true),assisted=roll(3,.14,.45,'arcade',flat(),true)
 assert.equal(standard.status,'Stopped');assert.equal(assisted.status,'Holed')
 assert.ok(Math.abs(Math.hypot(assisted.cupEntry.x,assisted.cupEntry.z)-.054)<.001)
 for(let i=0;i<assisted.samples.length-1;i++){
  const a=assisted.samples[i],b=assisted.samples[i+1]
  if(a.t>=assisted.cupEntry.time)break
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.10)
 }
 assert.deepEqual(roll(3,.14,5,'arcade'),roll(3,.14,5,'classic'))
 assert.deepEqual(roll(3,.44,.45,'arcade'),roll(3,.44,.45,'classic'))
 assert.equal(roll(3,.1,-.3,'arcade').status,'Stopped')
 for(const lie of ['Fringe','Fairway','Rough','Bunker'])assert.deepEqual(roll(3,.14,.45,'arcade',flat(lie)),roll(3,.14,.45,'classic',flat(lie)))
 const wedge=(style)=>solveFlight(flat(),{x:0,z:-3},clubs[3],0,.18,{putting:style})
 assert.deepEqual(wedge('arcade'),wedge('classic'))
})
test('sampled gameplay and estimate-only planning agree across real slopes and ordinary distances',()=>{
 let oldTotal=0,newTotal=0,previouslyMade=0
 for(const distance of [1.5,3,6,9]) {
  let original=0,guided=0
  for(const lateral of [-.24,-.2,-.16,-.13,-.1,-.07,-.04,0,.04,.07,.1,.13,.16,.2,.24]){
   for(const pace of [.02,.10,.25,.45,.70,1,1.8]){
    const a=roll(distance,lateral,pace,'classic'),b=roll(distance,lateral,pace,'arcade')
    original+=a.status==='Holed'; guided+=b.status==='Holed'
    if(a.status==='Holed')assert.equal(b.status,'Holed')
   }
  }
  assert.ok(guided>2*original && guided<105)
 }
 for(const angle of [.1,.5,1,1.6,2.3,3.2]){
  const from={x:pin.x-3*Math.sin(angle),z:pin.z-3*Math.cos(angle)},club=putterForDistance(clubs[4],3)
  for(let i=-6;i<=6;i++)for(let j=0;j<=5;j++){
   const aim=angle+i*.015,power=(3.05+j*.20)/club.puttRangeMetres
   const original=simulate(from,club,aim,power,{putting:'classic',record:false})
   const live=simulate(from,club,aim,power,{putting:'arcade',record:true})
   const predicted=simulate(from,club,aim,power,{putting:'arcade',record:false})
   assert.equal(live.status,predicted.status);assert.deepEqual(live.end,predicted.end)
   oldTotal+=original.status==='Holed';newTotal+=live.status==='Holed'
   previouslyMade+=original.status==='Holed'&&live.status==='Holed'
  }
 }
 assert.equal(previouslyMade,oldTotal);assert.ok(newTotal>=oldTotal*2 && newTotal<468*.8)
})
test('classic and pre-assist rival recordings replay identically; Arcade scorecards carry their solver rule',()=>{
 const args={seed:'estate-green-check',weather:{wind:[1,0],wetness:.12}}
 assert.deepEqual(playRivalMatch({...args,putting:'classic'}),playRivalMatch(args))
 for(const putting of ['arcade','classic']){
  const match=playRivalMatch({...args,putting})
  assert.equal(match.putting,putting==='arcade'?'arcade':undefined)
  for(const c of match.competitors)for(let i=0;i<c.shots.length;i++){
   const actual=buildRivalReplay(match,c.id,i)
   assert.equal(actual.shot.status,c.shots[i].status)
   assert.equal(actual.shot.elapsed,c.shots[i].elapsed)
  }
 }
})
function projectedDiameter(ball,camera,radius,h) {
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),f=sub(camera.target,camera.eye),len=Math.hypot(...f)
 const p=sub([ball.x,ball.y,ball.z],camera.eye),depth=p.reduce((d,v,i)=>d+v*f[i]/len,0)
 return radius*h/(depth*Math.tan(camera.fov*Math.PI/360))
}
test('ball stays readable in address and flight under wide and zoomed cameras, then fits physically inside the cup',()=>{
 const shot=simulate(tee,clubs[0],0,.86),air=ballAt(shot,2),ground={...tee,y:height(tee.x,tee.z)+.02135}
 for(const viewport of [360,540,720,1080]) {
  for(const [ball,time,airborne] of [[ground,0,false],[air,2,true]]){
   const camera=shotCamera({ball,address:tee,aim:0,club:'Driver',shot,inMotion:airborne,clock:time,view:'3d'})
   for(const fov of [camera.fov,18,63]){
    const c={...camera,fov},r=visibleBallRadius(ball,c,viewport)
    const px=projectedDiameter(ball,c,r,viewport)
    assert.ok(px>=(airborne?12:8)-1e-6)
    assert.ok(r>=.045)
   }
  }
 }
 const byLip={...pin,y:height(pin.x,pin.z)+.02135}
 assert.equal(visibleBallRadius(byLip,{eye:[0,55,350],target:[0,0,361],fov:80},720),.02135)
})
