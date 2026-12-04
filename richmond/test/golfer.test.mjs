import assert from 'node:assert/strict'
import test from 'node:test'
import {height,tee} from '../src/course.mjs'
import {appendGolfer,joinGolfer} from '../src/golfer.mjs'

test('typed actor submission keeps the mesh and surrounding draw order bit-for-bit',()=>{
 const floor=height(tee.x,tee.z),surroundings=[1,2,3,4,5,6,7,8]
 const state={club:'Driver',time:1,aim:.28,ball:tee,address:tee,swing:.59}
 const expected=surroundings.slice(0,3)
 appendGolfer(expected,state,floor)
 expected.push(...surroundings.slice(3))
 const actual=joinGolfer(surroundings,3,state,floor)
 assert.equal(actual.length,expected.length)
 assert.equal(Buffer.compare(Buffer.from(actual.buffer),Buffer.from(new Float32Array(expected).buffer)),0)
 assert.ok(actual.every(Number.isFinite))
 const away=joinGolfer(surroundings,3,{...state,inMotion:true,clock:3},floor)
 assert.deepEqual(Array.from(away),surroundings)
})

test('each club reaches the visible ball at the shared strike frame, with the player rotated on the lie',()=>{
 const ground=height(tee.x,tee.z)
 for(const [club,headVertices] of [['Driver',17*4*6],['7 Iron',14*3*6],['Putter',14*3*6+5*6]]){
  for(const aim of [-.72,.35,1.30]){
   const state={club,aim,ball:tee,address:tee,swing:.59,time:1}
   const mesh=joinGolfer([],0,state,ground)
   // Clubheads are submitted after the shaft. The tee camera shows the ball at a 31 mm radius.
   let nearest=Infinity
   for(let i=mesh.length-headVertices*10;i<mesh.length;i+=10){
    nearest=Math.min(nearest,Math.hypot(mesh[i]-tee.x,mesh[i+1]-ground-.022,mesh[i+2]-tee.z))
   }
   assert.ok(nearest<.031,club+' missed by '+nearest.toFixed(4)+' m')
  }
 }
})

test('a blink moves the sculpted face independently of shoes and clubhead',()=>{
 const ground=height(tee.x,tee.z),state={club:'Putter',aim:0,ball:tee,address:tee,swing:0}
 // Equal breathing phase is unnecessary because it affects vertical positions only.
 const open=joinGolfer([],0,{...state,time:0},ground)
 const closed=joinGolfer([],0,{...state,time:3.545},ground)
 assert.equal(open.length,closed.length)
 let changed=0
 for(let i=0;i<open.length;i+=10){
  if(open[i]!==closed[i]||open[i+2]!==closed[i+2]){
   changed++
   assert.ok(open[i+1]>ground+1,'a blink altered the stance')
  }
 }
 assert.ok(changed>100,'the lids did not move')
})

test('breathing moves the resident mesh exactly like the forward film submission',async()=>{
 const {golferPose}=await import('../src/golfer.mjs')
 const ground=height(tee.x,tee.z), ready={club:'Driver',aim:0,swing:0,ball:tee}
 const a=golferPose({...ready,time:.22},ground),b=golferPose({...ready,time:.34},ground)
 assert.equal(a.model,b.model)
 assert.notEqual(a.breath,b.breath)
 const cpu=joinGolfer([],0,{...ready,time:.34},ground),src=b.model.buffer
 for(let i=0;i<cpu.length;i+=10){
  const lift=Math.min(1,Math.max(0,(src[i+1]-b.model.footY-1.06)*2.2))
  assert.ok(Math.abs(cpu[i+1]-(src[i+1]+b.breath*lift))<.000002)
 }
})
