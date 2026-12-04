import test from 'node:test'
import assert from 'node:assert/strict'
import {setupCandidates, reservedSetup} from '../../src/ash/setup-rules.mjs'
import {tee, pin, height, zone, clubs, simulate} from '../../src/course.mjs'

const ready = {
  kind:'address', phase:'ready', venue:'course', playerId:'player', firstRound:true, action:'setup-entry',
  stroke:1, holeId:'richmond-princes-8', par:4, club:clubs[0], read:{surface:'Tee'}, address:tee,
  clubHistory:['Driver'], aim:0, aimPoint:pin, targetSurface:'Fairway', scan:0, overhead:false,
  windForward:1, windRight:1, zone, height, pin
}
const observe = (changes={}) => setupCandidates({...ready,...changes})
const is = (changes,id,expected=true) => assert.equal(observe(changes).includes(id),expected,id)
const golfShot = {
  ...ready, kind:'flight', phase:'flight', elapsed:1.35,
  shot:{club:'Driver',spin:'standard',power:.77,from:tee,firstLanding:{time:3}}
}
const air = (shot={}, event={}) => setupCandidates({...golfShot,...event,shot:{...golfShot.shot,...shot}})
const idle = {...ready,kind:'idle',idleSeconds:19,speechQuietSeconds:Infinity}
const map = {action:'map',overhead:true,scan:0}
const scan = {action:'scan',scan:1,overhead:false}

test('the opening refers to the right course, hole, par and completed prior round',()=>{
  assert.deepEqual(observe(),['TEE-002','TEE-001','TEE-003','TEE-006'])
  assert.deepEqual(observe({firstRound:false,lastRoundCompleted:true}),['TEE-005','TEE-004','TEE-003','TEE-006'])
  assert.deepEqual(observe({firstRound:false,lastRoundCompleted:false,holeId:'another-course',par:3}),[])
  assert.deepEqual(observe({stroke:2}),[])
  assert.deepEqual(observe({read:{surface:'Fairway'}}),[])
  assert.deepEqual(observe({action:'return'}),[])
})

test('survey comments match the committed view, map count, target elevation and lie',()=>{
  is({...map,mapOpens:1,roundMapOpens:1},'TEE-007')
  is({...map,mapOpens:1,roundMapOpens:2},'TEE-007',false)
  is({...map,mapOpens:3,roundMapOpens:5},'TEE-009')
  is({...map,mapOpens:4,roundMapOpens:5},'TEE-009',false)
  is({...map,mapOpens:3,overhead:false},'TEE-009',false)
  is({...map,mapOpens:3,club:clubs[4]},'TEE-009',false)
  assert.deepEqual(observe({...scan,targetRise:1.5,targetSurface:'Green'}),['TEE-010','TEE-008'])
  assert.deepEqual(observe({...scan,targetRise:5,targetSurface:'Rough'}),['TEE-008'])
  assert.deepEqual(observe({...scan,targetRise:-1.5,action:'aim'}),['TEE-011'])
  assert.deepEqual(observe({...scan,targetRise:-1.49,action:'aim'}),[])
})

test('wind advice uses a measured horizontal wind vector relative to THIS shot',()=>{
  const readyShot={action:'aim',aimChanges:0}
  for (const [id,along,across] of [['TEE-012',-3,1],['TEE-013',3,1],['TEE-014',0,3],['TEE-015',.22,.1]]) {
    const facts={...readyShot,windForward:along,windRight:across}
    is(facts,id)
    is({...facts,windRight:undefined},id,false)
    is({...facts,windForward:NaN},id,false)
    is({...facts,club:clubs[4]},id,false)
    is({...facts,club:clubs[3],halfWedge:true},id,false)
  }
  is({...readyShot,windForward:0,windRight:-4},'TEE-014',false)
  is({...readyShot,windForward:3,windRight:4},'TEE-013',false)
  is({...readyShot,windForward:-3,windRight:4},'TEE-012',false)
  is({...readyShot,windForward:.4,windRight:.4},'TEE-015',false)
})

test('club and aim banter requires an explicit choice or repeated completed gestures',()=>{
  const choose={action:'choose'}
  is({...choose,clubHistory:['7 Iron','Driver']},'SWG-001')
  is({...choose,clubHistory:['Driver']},'SWG-001',false)
  is({...choose,club:clubs[2],clubHistory:['Driver','7 Iron']},'SWG-002')
  is({...choose,club:clubs[2],clubHistory:['Wedge','7 Iron']},'SWG-002',false)
  is({...choose,club:clubs[2],clubHistory:['5 Iron','7 Iron','5 Iron','7 Iron']},'SWG-003')
  is({...choose,club:clubs[2],clubHistory:['5 Iron','7 Iron','Wedge','7 Iron']},'SWG-003',false)
  is({...choose,club:clubs[3],halfWedge:true},'SWG-004')
  is({...choose,club:clubs[2],halfWedge:true},'SWG-004',false)
  is({action:'aim',aimChanges:4},'SWG-005')
  is({action:'aim',aimChanges:3},'SWG-005',false)
  is({action:'choose',aimChanges:8},'SWG-005',false)
  const approach={action:'aim',stroke:2,read:{surface:'Fairway'},club:clubs[2],
    aimPoint:{x:0,z:146},targetSurface:'Green',windForward:-4,windRight:0}
  is(approach,'SWG-006')
  is({...approach,targetSurface:'Rough'},'SWG-006',false)
  is({...approach,aimPoint:{x:0,z:56}},'SWG-006',false)
  is({...approach,club:clubs[1]},'SWG-006',false)
})

test('power, risk and spin observations use the committed shot after impact',()=>{
  assert.ok(air({power:.77},{targetMark:.765}).includes('SWG-007'))
  assert.ok(!air({power:.77},{targetMark:undefined}).includes('SWG-007'))
  assert.ok(!air({power:.77},{targetMark:.80}).includes('SWG-007'))
  assert.ok(air({power:.449}).includes('SWG-008'))
  assert.ok(!air({power:.45}).includes('SWG-008'))
  assert.ok(!air({power:.2},{stroke:2}).includes('SWG-008'))
  assert.ok(air({power:.90}).includes('SWG-009'))
  assert.ok(!air({power:.89}).includes('SWG-009'))
  assert.ok(air({power:.83},{read:{surface:'Rough'}}).includes('SWG-009'))
  assert.ok(air({spin:'topspin'}).includes('SWG-010'))
  assert.ok(!air({spin:'topspin'},{halfWedge:true}).includes('SWG-010'))
  const approach={stroke:2,read:{surface:'Fairway'},targetSurface:'Green'}
  assert.ok(air({club:'Wedge',spin:'backspin'},approach).includes('SWG-011'))
  assert.ok(air({club:'Wedge',spin:'super-backspin'},approach).includes('SWG-012'))
  assert.ok(!air({club:'Wedge',spin:'super-backspin'},approach).includes('SWG-011'))
  assert.ok(!air({club:'Wedge',spin:'backspin'},{...approach,targetSurface:'Fairway'}).includes('SWG-011'))
  for (const event of [{elapsed:.4},{elapsed:3},{kind:'impact'},{phase:'charging'},{phase:'swing'},{phase:'shaping'}]) {
    assert.deepEqual(air({power:1,spin:'topspin'},event),[])
  }
  assert.deepEqual(air({club:'Putter',spin:'topspin'}),[])
})

test('the draw must have a known right-handed golfer, a one-way command and an observed bend',()=>{
  const shot=simulate(tee,clubs[0],0,1,{shape:-.7,shapeBands:[-.7,-.7,-.7],weather:{wind:[0,0]}})
  const flight={...golfShot,shot,elapsed:4.85,handedness:'right'}
  is(flight,'SWG-013')
  is({...flight,handedness:undefined},'SWG-013',false)
  is({...flight,handedness:'left'},'SWG-013',false)
  is({...flight,shot:{...shot,shapeBands:[-.7,.1,-.7]}},'SWG-013',false)
  is({...flight,shot:{...shot,shapeBands:[0,0,0]}},'SWG-013',false)
  is({...flight,shot:{...shot,samples:shot.samples.map(p=>({...p,x:0}))}},'SWG-013',false)
  // Future samples describe a clear draw, but the golfer has not yet seen it.
  is({...flight,elapsed:1.35,shot:{...shot,samples:shot.samples.filter(p=>p.t>1.35)}},'SWG-013',false)
})

test('idle lines need measured input AND voice silence, weather-specific evidence and the right view',()=>{
  is({...idle,clubChanges:1},'IDL-001')
  is({...idle,clubChanges:0},'IDL-001',false)
  is({...idle,idleSeconds:12,speechQuietSeconds:12},'IDL-002')
  is({...idle,idleSeconds:11.99},'IDL-002',false)
  is({...idle,speechQuietSeconds:11.99},'IDL-002',false)
  is(idle,'IDL-003')
  is({...idle,stroke:2},'IDL-003',false)
  is({...idle,windForward:3,windRight:.1},'IDL-005')
  is({...idle,windForward:2.999,windRight:.1},'IDL-005',false)
  const rain={kind:'rain',rain:.44,wetness:.6}
  for(const id of ['IDL-006','IDL-007']){
    is({...idle,weather:rain},id)
    is({...idle,weather:{kind:'clear',rain:0,wetness:1}},id,false)
    is({...idle,weather:{kind:'rain',rain:0}},id,false)
  }
  is({...idle,windForward:0,windRight:-5},'IDL-008')
  is({...idle,windForward:-5,windRight:3},'IDL-008',false)
  const firstRead={...idle,scan:1,idleSeconds:10,speechQuietSeconds:10,greenReadSeconds:10,targetSurface:'Green'}
  is(firstRead,'IDL-009')
  is({...firstRead,greenReadSeconds:9.99},'IDL-009',false)
  is({...firstRead,targetSurface:'Fairway'},'IDL-009',false)
  is({...firstRead,greenReadSeconds:14,idleSeconds:14,speechQuietSeconds:14},'IDL-010')
  is({...idle,overhead:true,club:clubs[4],read:{surface:'Green'},greenReadSeconds:14},'IDL-010')
  is({...idle,overhead:true,club:clubs[4],read:{surface:'Fairway'},greenReadSeconds:14},'IDL-010',false)
  assert.deepEqual(observe({...idle,speechQuietSeconds:undefined}),[])
  assert.deepEqual(observe({...idle,phase:'shaping'}),[])
})

test('unverified facts and other actors never qualify',()=>{
  const testEvents=[ready,idle,{...golfShot,handedness:'right'}, {...ready,targetRise:-12},
    {...idle,lastRoundCompleted:true,windForward:0,windRight:0,practice:true}]
  for (const e of testEvents) {
    assert.deepEqual(setupCandidates({...e,playerId:'kush'}),[])
    for(const id of setupCandidates(e)) assert.equal(Object.hasOwn(reservedSetup,id),false)
  }
  assert.ok(['TEE-016','IDL-004','IDL-011','IDL-012'].every(id=>reservedSetup[id]?.length))
  assert.deepEqual(setupCandidates(undefined),[])
})
