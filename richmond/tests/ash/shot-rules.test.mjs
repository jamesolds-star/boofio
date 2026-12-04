import test from 'node:test'
import assert from 'node:assert/strict'
import {shotCandidates, shotFacts, reservedShot} from '../../src/ash/shot-rules.mjs'
import {demoRound, pin, zone, height, centre, bunkers} from '../../src/course.mjs'
import {courseFeatures} from '../../src/real-course.mjs'

const flat = () => 0
const at = (x,z,t,y=.02135) => ({x,z,t,y})
const origin = at(0,0,0)
const event = (kind,shot,extra={}) => ({
  kind, shot, elapsed:shot?.elapsed, club:shot?.club, address:shot?.from, aim:0,
  pin:{x:0,z:4}, aimPoint:{x:0,z:4}, height:flat, zone:()=>'Green', history:[],
  playerId:'player', holeId:'richmond-princes-8', roundId:'example', ...extra,
})
const shot = (samples, overrides={}) => ({
  from:samples[0], end:samples.at(-1), elapsed:samples.at(-1).t, samples, impactEvents:[],
  status:'Stopped', lie:'Green', club:'Putter', angle:0, power:.8, spin:'standard',
  shapeBands:[0,0,0], heightBands:[0,0,0], ...overrides,
})
const includes = (ids,...checks) => checks.forEach(id => assert.ok(ids.includes(id), id+' missing in '+ids.join(', ')))
const excludes = (ids,...checks) => checks.forEach(id => assert.ok(!ids.includes(id), id+' incorrectly present in '+ids.join(', ')))
const polygon = (x0,z0,x1,z1) => [[x0,z0],[x1,z0],[x1,z1],[x0,z1]]

test('normal recorded Richmond three-stroke round confirms drive carry and the long putt strictly on time', () => {
  const round = demoRound()
  const [drive,iron,putt] = round
  const mapped = {pin,aimPoint:pin,zone,height,centre,bunkers,greenPoints:courseFeatures.find(f=>f.osmId==='w793278544').points}
  const driveEnd = event('rest',drive,{...mapped,aim:drive.angle})
  assert.ok(drive.carry>200)
  includes(shotCandidates(driveEnd),'FLT-010')
  assert.equal(shotFacts(driveEnd).driveFairway,true)
  for (const elapsed of [0,1.35,drive.firstLanding.time-.01,drive.firstLanding.time+.1,drive.elapsed-.1]) {
    excludes(shotCandidates({...driveEnd,kind:'flight',elapsed}),'FLT-010','FLT-008','FLT-009')
    assert.equal(shotFacts({...driveEnd,kind:'flight',elapsed}).endLie,undefined)
    assert.deepEqual(shotCandidates({...driveEnd,elapsed}),[])
  }
  const ironEnd = event('rest',iron,mapped)
  assert.equal(shotFacts(ironEnd).endLie,'Green')
  assert.equal(putt.status,'Holed')
  const rim = event('cup',putt,{...mapped,history:[drive,iron],elapsed:putt.cupEntry.time})
  includes(shotCandidates(rim),'GRN-014')
  assert.equal(shotFacts(rim).puttHoled,true)
  assert.deepEqual(shotCandidates({...rim,elapsed:putt.cupEntry.time-.002}),[])
  assert.deepEqual(shotCandidates({...rim,kind:'score'}),[])
})

test('in-flight curvature is inferred from visible headings, not future samples or selected shape', () => {
  const samples=[origin],slopes=[0,-.18,-.40,-.60,-.62,-.48,-.21,.12,.5]
  slopes.forEach((slope,i)=>samples.push(at(samples.at(-1).x+8*slope,(i+1)*8,(i+1)*.4,10)))
  const s=shot(samples,{club:'Driver',shapeBands:[-1,0,1],lie:'Fairway'})
  const early=event('flight',s,{elapsed:1.6})
  assert.equal(shotFacts(early).leftCurve,true)
  assert.equal(shotFacts(early).rightCurve,false)
  excludes(shotCandidates(early),'FLT-002')
  includes(shotCandidates({...early,elapsed:3.3}),'FLT-002')
  const noTurn=shot(samples.map(p=>({...p,x:0})),{club:'Driver',shapeBands:[-1,0,1]})
  excludes(shotCandidates(event('flight',noTurn,{elapsed:3.3})),'FLT-002','SNP-007','FLT-001')
})

test('wind drift needs measured curvature, neutral shape and an unshifted aim', () => {
  const samples=Array.from({length:12},(_,i)=>at(.083*i*i,7*i,i*.3,10))
  const s=shot(samples,{club:'Driver',shapeBands:[0,0,0],lie:'Fairway'})
  const e=event('flight',s,{elapsed:2.7,weather:{wind:[4,0]}})
  includes(shotCandidates(e),'FLT-007')
  assert.equal(shotFacts(e).neutralRightDrift,true)
  assert.equal(shotFacts({...e,elapsed:.6}).neutralRightDrift,false)
  assert.equal(shotFacts({...e,shot:{...s,angle:.12}}).neutralRightDrift,false)
  assert.equal(shotFacts({...e,shot:{...s,shapeBands:[0,.6,0]}}).neutralRightDrift,false)
  assert.equal(shotFacts({...e,weather:{wind:[-4,0]}}).neutralRightDrift,false)
})

test('narrow rim misses, cross-slope high and low and running long have separate evidence', () => {
  const samples=[at(.06,0,0),at(.06,3.3,1),at(.06,4.9,2),at(.06,5.8,3)]
  const s=shot(samples)
  const e=event('rest',s)
  includes(shotCandidates(e),'GRN-010','SNP-005','GRN-009','GRN-017')
  excludes(shotCandidates(e),'GRN-011','GRN-006','GRN-007')
  const wider=shot(samples.map(p=>({...p,x:.2})))
  const high=event('rest',wider,{height:x=>x*.04})
  includes(shotCandidates(high),'GRN-006')
  excludes(shotCandidates(high),'GRN-007','GRN-010')
  includes(shotCandidates({...high,height:x=>-x*.04}),'GRN-007')
  const fastOverCentre=shot(samples.map(p=>({...p,x:0})))
  excludes(shotCandidates(event('rest',fastOverCentre)),'GRN-010','GRN-011')
  assert.deepEqual(shotCandidates({...e,kind:'flight',elapsed:1}),[])
})

test('front rim, ordinary short putt, and tap-in after a prior miss are distinct', () => {
  const s=shot([origin,at(0,3,1),at(0,3.92,2)])
  includes(shotCandidates(event('rest',s)),'GRN-016')
  excludes(shotCandidates(event('rest',shot([origin,at(.30,3.92,2)]))),'GRN-016')
  const face=event('address',undefined,{address:s.end,club:{name:'Putter'},history:[s]})
  includes(shotCandidates(face),'GRN-012')
  for (const history of [[],[{...s,club:'7 Iron'}],[{roundId:'other',shot:s}]]) {
    excludes(shotCandidates({...face,history}),'GRN-012')
  }
  const hill={...face,address:origin,height:(x,z)=>z*.025}
  includes(shotCandidates(hill),'GRN-001')
  excludes(shotCandidates(hill),'GRN-002')
  includes(shotCandidates({...hill,height:(x,z)=>-z*.025}),'GRN-002')
})

test('pullback requires motion towards the golfer after visible ground contact', () => {
  const samples=[origin,at(0,40,1,15),at(0,60,2),at(0,64,2.7,.2),at(0,62,3.5)]
  const landing={...samples[2],time:2,surface:'Green',speed:20}
  const s=shot(samples,{club:'Wedge',spin:'super-backspin',impactEvents:[landing]})
  const e=event('rest',s,{pin:{x:0,z:62},aimPoint:{x:0,z:62},zone:(x,z)=>z>50?'Green':'Fairway'})
  assert.equal(shotFacts(e).pullback,true)
  includes(shotCandidates(e),'LIE-016','LIE-021')
  assert.equal(shotFacts({...e,kind:'flight',elapsed:2.6}).pullback,false)
  const noReturn=shot([...samples.slice(0,-1),at(0,66,3.5)],{club:'Wedge',spin:'super-backspin',impactEvents:[landing]})
  assert.equal(shotFacts({...e,shot:noReturn}).pullback,false)
  excludes(shotCandidates({...e,shot:noReturn}),'LIE-016','LIE-021')
})

test('same bunker requires mapped identity; the first-bounce line is scoped to actual contact', () => {
  const bunkers=[{osmId:'north',points:polygon(-3,1,3,7)},{osmId:'south',points:polygon(-3,12,3,18)}]
  const zone=(x,z)=>z>=1&&z<=7||z>=12&&z<=18?'Bunker':'Fairway'
  const samples=[at(0,3,0),at(0,3.8,.9,3),at(0,4.5,1.7),at(0,5,2)]
  const landing={...samples[2],time:1.7,surface:'Bunker',speed:4}
  const s=shot(samples,{club:'Wedge',lie:'Bunker',impactEvents:[landing]})
  const e=event('rest',s,{zone,bunkers})
  includes(shotCandidates(e),'LIE-010','LIE-008')
  const moved=shot([...samples.slice(0,-1),at(0,13,2)],{club:'Wedge',lie:'Bunker',impactEvents:[landing]})
  excludes(shotCandidates({...e,shot:moved}),'LIE-010')
  excludes(shotCandidates({...e,bunkers:[]}),'LIE-010')
  const impact={...e,kind:'impact',elapsed:1.701,impact:landing}
  includes(shotCandidates(impact),'SNP-004')
  excludes(shotCandidates({...impact,elapsed:1}),'SNP-004')
  const other={...landing,time:1.85}
  excludes(shotCandidates({...impact,shot:{...s,impactEvents:[landing,other]},impact:other,elapsed:1.86}),'SNP-004')
})

test('penalties, relief and repeat rough depend on the recorded ruling and previous shot', () => {
  const water=shot([origin,at(2,6,2)],{club:'7 Iron',lie:'Water',status:'Penalty',penaltyReason:'Water'})
  const e=event('rest',water,{zone:()=> 'Water'})
  includes(shotCandidates(e),'LIE-022')
  excludes(shotCandidates({...e,zone:()=> 'Rough'}),'LIE-022','LIE-023')
  includes(shotCandidates({...e,shot:{...water,penaltyReason:'Out of bounds'}}),'LIE-023')
  const relief=event('address',undefined,{club:{name:'Driver'},address:origin,history:[water]})
  includes(shotCandidates(relief),'LIE-024')
  excludes(shotCandidates({...relief,address:{x:0,z:10}}),'LIE-024')
  const rough=shot([origin,at(2,6,2)],{club:'7 Iron',lie:'Rough'})
  const finish=event('rest',rough,{zone:()=> 'Fairway',history:[water]})
  includes(shotCandidates(finish),'LIE-002')
  excludes(shotCandidates(finish),'LIE-003')
  includes(shotCandidates({...finish,history:[{...rough}]}),'LIE-003')
})

test('short and overlong approaches use the actual green polygon, crossing and first landing', () => {
  const greenPoints=polygon(-5,51,5,61),pin={x:0,z:56}
  const zone=(x,z)=>Math.abs(x)<5&&z>51&&z<61?'Green':'Fairway'
  const make=(xs,zs,landAt)=> {
    const samples=zs.map((z,i)=>at(xs[i],z,i,i<landAt?8:.02135))
    return shot(samples,{club:'7 Iron',lie:'Fairway',impactEvents:[{...samples[landAt],time:landAt,surface:'Fairway',speed:22}]})
  }
  const long=make([0,0,0,0,0],[0,35,54,65,72],3)
  const e=event('rest',long,{pin,aimPoint:pin,zone,greenPoints})
  includes(shotCandidates(e),'FLT-011')
  const carriedWide=make([0,6,12,10,8],[0,35,54,65,72],3)
  excludes(shotCandidates({...e,shot:carriedWide}),'FLT-011')
  const short=make([0,0,0],[0,25,29],1)
  includes(shotCandidates({...e,shot:short,elapsed:short.elapsed}),'FLT-012')
  excludes(shotCandidates({...e,shot:short,elapsed:short.elapsed,aimPoint:{x:0,z:29}}),'FLT-012')
  excludes(shotCandidates({...e,greenPoints:undefined}),'FLT-011')
})

test('nearby firm fairway and wet green lines need actual contact, water state and release evidence', () => {
  const samples=[origin,at(0,30,1,12),at(0,60,3),at(0,66,4),at(0,74,5)]
  const fs={...samples[2],time:3,surface:'Fairway',speed:20}
  const s=shot(samples,{club:'Driver',lie:'Fairway',carry:60,roll:14,groundRoll:14,wetness:0,impactEvents:[fs]})
  const e=event('rest',s,{zone:()=> 'Fairway',weather:{rainMmH:0}})
  includes(shotCandidates(e),'FLT-014')
  excludes(shotCandidates({...e,weather:{}}),'FLT-014')
  excludes(shotCandidates({...e,zone:(x,z)=>z>63&&z<70?'Rough':'Fairway'}),'FLT-014')
  const wet=shot([...samples.slice(0,3),at(0,61,4)],{club:'Wedge',lie:'Green',roll:1,wetness:.8,impactEvents:[{...fs,surface:'Green'}]})
  const green=event('rest',wet,{weather:{rainMmH:2.6}})
  includes(shotCandidates(green),'LIE-025')
  excludes(shotCandidates({...green,weather:{rainMmH:0}}),'LIE-025')
})

test('missing observations, other players and forecast-only views fail silent', () => {
  for(const kind of ['flight','impact','address','rest','cup','score','nonsense',undefined]){
    assert.deepEqual(shotCandidates({kind}),[])
    assert.doesNotThrow(()=>shotFacts({kind,shot:{}}))
    assert.doesNotThrow(()=>shotCandidates({kind,shot:{samples:[null],impactEvents:[null]},bunkers:null,pin:{}}))
  }
  const broken=shot([origin],{status:'Holed',cupEntry:undefined})
  assert.deepEqual(shotCandidates(event('rest',broken)),[])
  const s=shot([origin,at(0,3.92,2)])
  const e=event('rest',s)
  for(const mask of [{fast:true},{replay:true},{venue:'rival'},{playerId:'rival'},{hidden:true},{muted:true},{paused:true}]) {
    assert.deepEqual(shotCandidates({...e,...mask}),[])
  }
  assert.deepEqual(Object.keys(reservedShot).sort(),['FLT-013','GRN-011','LIE-004','LIE-026','SNP-006'])
  const practice=event('address',undefined,{address:{x:0,z:-139},club:{name:'7 Iron'},zone:()=> 'Deep rough',weatherMode:'dry'})
  assert.deepEqual(shotCandidates(practice),[])
})

test('one multi-consumer flight observation costs bounded map lookups independently of sample count', () => {
  const samples=Array.from({length:301},(_,i)=>at(0,.4*i,i/60,10))
  const s=shot(samples,{club:'Driver'})
  let heightCalls=0,zoneCalls=0
  const e=event('flight',s,{elapsed:4.85,height:()=>{heightCalls++;return 0},zone:()=>{zoneCalls++;return 'Fairway'}})
  const facts=shotFacts(e),ids=shotCandidates(e)
  includes(ids,'FLT-005')
  assert.equal(facts,shotFacts(e))
  assert.ok(heightCalls<=3,'height calls '+heightCalls)
  assert.ok(zoneCalls<=4,'surface calls '+zoneCalls)
})
