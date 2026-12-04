import test from 'node:test'
import assert from 'node:assert/strict'
import {clubs,simulate,tee} from '../src/course.mjs'
import {airSpinDecay} from '../src/ball-flight.mjs'
import {appendShotEffects,ballPaintBasis,ballMarkSharpness,flightTrace} from '../src/shot-effects.mjs'

const ballRadius=.02135
const address={x:0,y:0,z:0}
function straightPutt(){
 const samples=Array.from({length:51},(_,i)=>({x:0,z:ballRadius*Math.PI*i/50,y:ballRadius,t:i*.02}))
 return {club:'Putter',angle:0,from:address,power:.55,contacts:[],impactEvents:[],samples,elapsed:1,end:samples.at(-1)}
}
function meshFor(state){
 const mesh=[]
 const record=(type)=>(out,...values)=>out.push({type,values})
 appendShotEffects(mesh,state,record('triangle'),record('cylinder'),record('ribbon'))
 return mesh
}

test('the painted line rolls exactly half a turn over half a ball circumference and can be rewound',()=>{
 const shot=straightPutt()
 const end=ballPaintBasis(shot,1)
 const middle=ballPaintBasis(shot,.5)
 assert.ok(Math.abs(end[1][1]+1)<1e-8)
 assert.ok(Math.abs(middle[1][2]-1)<1e-8)
 assert.deepEqual(ballPaintBasis(shot,1.5),end)
 assert.deepEqual(ballPaintBasis(shot,1),end)
})
test('clean putts have no dirt burst or airborne trail; water gets one timed, replayable splash',()=>{
 const shot=straightPutt()
 const state={shot,address,ball:shot.end,club:'Putter',stroke:2,clock:.20,inMotion:true}
 assert.deepEqual(meshFor(state),[])
 assert.deepEqual(flightTrace(shot,.2,true),[])
 const water={...shot,penaltyReason:'Water'}
 assert.deepEqual(meshFor({...state,shot:water,clock:.9}),[])
 const splash=meshFor({...state,shot:water,clock:1.12})
 assert.equal(splash.filter(o=>o.type==='ribbon').length,2)
 assert.ok(splash.filter(o=>o.type==='triangle').length>10)
 assert.deepEqual(splash,meshFor({...state,shot:water,clock:1.12}))
 assert.deepEqual(meshFor({...state,shot:water,clock:2}),[])
})
test('a clean low bounce sheds nothing; sand and wet grass each shed different material',()=>{
 const putt=straightPutt()
 const state={address,ball:putt.end,club:'7 Iron',stroke:2,clock:.38,inMotion:true}
 const at={x:0,y:0,z:0,time:.27}
 function debris(surface,normalSpeed,wetness){
  const shot={...putt,club:'7 Iron',wetness,impactEvents:[{...at,surface,normalSpeed}]}
  return meshFor({...state,shot}).filter(p=>p.type==='triangle')
 }
 assert.equal(debris('Fairway',.8,0).length,0)
 const green=debris('Green',17,.35),sand=debris('Bunker',17,.35)
 assert.ok(sand.length>green.length)
 assert.ok(sand.every(p=>p.values[3][0]>.61))
})
test('a checked shot starts a fresh short tracer on the first hop while normal shots clear the old path',()=>{
 const shot={...straightPutt(),club:'7 Iron',contacts:[.5],spin:'backspin'}
 assert.deepEqual(flightTrace(shot,.42,false),[])
 assert.equal(flightTrace(shot,.42,true).length,19)
 assert.deepEqual(flightTrace({...shot,spin:'standard'},.56,true),[])
 const hop=flightTrace(shot,.56,true)
 assert.equal(hop.length,19)
 assert.ok(Math.abs(hop[0][2]-shot.samples[25].z)<1e-7)
 assert.ok(hop.at(-1)[2]>hop[0][2])
})

test('launch-monitor RPM and tilted spin axis reach the painted ball without affecting measured trajectories',()=>{
 const launch={speedMps:41,spinRpm:3900,axisDeg:13,loftDeg:20}
 const shot=simulate(tee,clubs[2],0,.80,{launch})
 const sparse=simulate(tee,clubs[2],0,.80,{launch,record:false})
 assert.deepEqual(sparse.end,shot.end)
 assert.deepEqual(sparse.initialSpin,shot.initialSpin)
 const omega=launch.spinRpm*Math.PI/30,tilt=launch.axisDeg*Math.PI/180,t=.01
 assert.ok(Math.abs(shot.initialSpin.radPerSecond-omega)<1e-12)
 assert.ok(Math.abs(shot.initialSpin.axisTilt-tilt)<1e-12)
 const basis=ballPaintBasis(shot,t)
 const phase=omega*(1-Math.exp(-t*airSpinDecay))/airSpinDecay
 assert.ok(Math.abs(basis[0][0]-(Math.cos(phase)+Math.cos(tilt)**2*(1-Math.cos(phase))))<1e-8)
 assert.ok(ballMarkSharpness(shot,t)<.15)
 assert.equal(ballMarkSharpness(shot,shot.elapsed+.03),1)
})
