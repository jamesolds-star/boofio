import test from 'node:test'
import assert from 'node:assert/strict'
import {callbackCandidates} from '../../src/ash/callback-rules.mjs'
import {createAshGameBridge} from '../../src/ash/game-bridge.mjs'

const point = (z,x=0) => ({x,y:0,z})
const pin = point(40)
const zone = (x,z) => z < 2 ? 'Tee' : z >= 10 && z < 20 ? 'Rough' :
  z >= 24 && z < 29 ? 'Bunker' : z >= 35 ? 'Green' : 'Fairway'
const height = (x,z) => -.02*z
const bunker = {osmId:'sand-left',points:[[-3,24],[3,24],[3,29],[-3,29]]}
const ball = (from,end,club,extra={}) => ({from,end,club,angle:0,power:.75,lie:zone(end.x,end.z),
  status:'Stopped',elapsed:3,samples:[{...from,t:0},{...end,t:3}],impactEvents:[],
  shapeBands:[0,0,0],spin:'standard',...extra})
const sunk = (from=point(38)) => ball(from,pin,'Putter',{status:'Holed',cupEntry:{time:1}})
const row = shot => ({...shot, shot, startLie:zone(shot.from.x,shot.from.z)})
const event = (kind,strokeId,nowMs,extra={}) => ({kind,venue:'course',phase:
  ['idle','address'].includes(kind) ? 'ready' : kind === 'score' ? 'holed' : kind === 'rest' ? 'settle' : 'flight',
  roundId:'round',holeId:'richmond-princes-8',playerId:'player',par:4,strokeId,strokes:strokeId,
  nowMs,putts:0,pin,address:point(0),aimPoint:pin,aim:0,zone,height,centre:()=>0,
  bunkers:[bunker],history:[],weather:{wind:[0,0]},windRight:0,windForward:0,
  read:{surface:'Tee'},club:{name:'Driver'},...extra})
const cue = n => 'ARC-' + String(n).padStart(3,'0')
function accept(heard,n,e) {
  assert.ok(callbackCandidates(e,heard).includes(cue(n)), 'expected ' + cue(n))
  heard.set(cue(n),{event:e,completedAt:e.nowMs+2})
}

test('photograph uses the first tee, its own fairway drive, and its own scored hole',()=>{
  const heard=new Map(), setup=event('idle',1,100,{idleSeconds:5}), drive=ball(point(0),point(6),'Driver')
  const settle=event('rest',1,200,{shot:drive,elapsed:3})
  const score=event('score',4,300,{shot:sunk(),history:[row(drive)]})
  accept(heard,1,setup)
  assert.deepEqual(callbackCandidates({...settle,strokeId:2},heard),[])
  assert.deepEqual(callbackCandidates({...settle,roundId:'other'},heard),[])
  assert.deepEqual(callbackCandidates({...settle,shot:{...drive,from:point(1)}},heard),[])
  accept(heard,2,settle)
  assert.deepEqual(callbackCandidates({...score,history:[row({...drive})]},heard),[])
  assert.deepEqual(callbackCandidates({...score,kind:'tick'},heard),[])
  accept(heard,3,score)
  assert.deepEqual(callbackCandidates({...score,nowMs:500},heard),[])
  assert.deepEqual(callbackCandidates({...setup,holeId:'next',nowMs:500},heard),[])
})

test('edible needs downhill first putt past the cup, then exactly the second putt holed',()=>{
  const heard=new Map(),from=point(35),end=point(42,.2)
  const setup=event('address',3,100,{address:from,club:{name:'Putter'},read:{surface:'Green'}})
  const miss=ball(from,end,'Putter',{samples:[{...from,t:0},{...point(40,.2),t:1.8},{...end,t:3}]})
  const rest=event('rest',3,200,{putts:1,shot:miss,elapsed:3})
  const cup=event('cup',4,300,{putts:2,shot:sunk(end),elapsed:1,history:[row(miss)]})
  accept(heard,4,setup)
  assert.deepEqual(callbackCandidates({...rest,putts:2},heard),[])
  assert.deepEqual(callbackCandidates({...rest,shot:{...miss,end:point(38)}},heard),[])
  accept(heard,5,rest)
  assert.deepEqual(callbackCandidates({...cup,elapsed:.05},heard),[])
  assert.deepEqual(callbackCandidates({...cup,strokeId:5},heard),[])
  assert.deepEqual(callbackCandidates({...cup,putts:3},heard),[])
  assert.deepEqual(callbackCandidates({...cup,history:[row(miss),row(miss),row({...miss})]},heard),[])
  assert.deepEqual(callbackCandidates({...cup,kind:'score',phase:'holed'},heard),[cue(6)])
  accept(heard,6,cup)
})

test('rug recovery must start at that actual rough lie, mentioning the wedge only after one was used',()=>{
  const rough=ball(point(0),point(14),'Driver'), recovery=ball(rough.end,point(36),'Wedge')
  const setup=event('rest',1,100,{shot:rough,elapsed:3})
  const green=event('rest',2,200,{shot:recovery,elapsed:3,history:[row(rough)]})
  const score=event('score',4,300,{shot:sunk(),history:[row(rough),row(recovery)]})
  const heard=new Map()
  accept(heard,7,setup)
  assert.deepEqual(callbackCandidates({...green,shot:{...recovery,from:point(12)}},heard),[])
  assert.deepEqual(callbackCandidates({...green,shot:{...recovery,lie:'Fringe'}},heard),[])
  assert.deepEqual(callbackCandidates({...green,strokeId:3},heard),[])
  accept(heard,8,green)
  assert.deepEqual(callbackCandidates({...score,par:3},heard),[])
  assert.deepEqual(callbackCandidates({...score,par:5},heard),[cue(9)])
  accept(heard,9,score)
  const second=new Map()
  accept(second,7,setup)
  const iron={...recovery,club:'7 Iron'}
  accept(second,8,{...green,shot:iron})
  assert.deepEqual(callbackCandidates({...score,history:[row(rough),row(iron)]},second),[])
})

test('grinder requires visible airborne backspin selection then visible ground reversal on that shot',()=>{
  const heard=new Map(), from=point(14), end=point(35), landing={...point(36),surface:'Green',time:1.8}
  const wedge=ball(from,end,'Wedge',{spin:'super-backspin',firstLanding:landing,impactEvents:[landing],
    samples:[{...from,t:0},{...point(25),y:6,t:.4},{...point(36),t:1.8},{...point(39),t:2.4},{...end,t:3}]})
  const air=event('flight',2,100,{shot:wedge,elapsed:.4})
  const green=event('rest',2,200,{shot:wedge,elapsed:3})
  const score=event('score',3,300,{shot:sunk(),history:[row(wedge)]})
  assert.deepEqual(callbackCandidates({...air,elapsed:2},heard),[])
  assert.deepEqual(callbackCandidates({...air,shot:{...wedge,spin:'topspin'}},heard),[])
  accept(heard,10,air)
  assert.deepEqual(callbackCandidates({...green,elapsed:2},heard),[])
  assert.deepEqual(callbackCandidates({...green,shot:{...wedge}},heard),[])
  accept(heard,11,green)
  accept(heard,12,score)
})

test('Beige Regret needs one escape from that mapped bunker and a completed par',()=>{
  const heard=new Map(), sand=ball(point(0),point(27),'Driver'), escape=ball(sand.end,point(36),'Wedge')
  const shot=event('rest',1,100,{shot:sand,elapsed:3})
  const out=event('rest',2,200,{shot:escape,elapsed:3,history:[row(sand)]})
  const card=event('score',4,300,{shot:sunk(),history:[row(sand),row(escape)]})
  assert.deepEqual(callbackCandidates({...shot,bunkers:[]},heard),[])
  accept(heard,13,shot)
  assert.deepEqual(callbackCandidates({...out,bunkers:[{...bunker,osmId:'other-bunker'}]},heard),[])
  assert.deepEqual(callbackCandidates({...out,shot:{...escape,lie:'Fairway'}},heard),[])
  assert.deepEqual(callbackCandidates({...out,strokeId:3},heard),[])
  accept(heard,14,out)
  assert.deepEqual(callbackCandidates({...card,par:3},heard),[])
  assert.deepEqual(callbackCandidates({...card,par:5},heard),[])
  accept(heard,15,card)
})

test('rolling paper needs the forecast, neutral observable bend, and a safe central fairway finish on the same shot',()=>{
  const heard=new Map(), weather={wind:[5,0]}, fullZone=(x,z)=>z<2?'Tee':'Fairway'
  const config={weather,windRight:5,windForward:0,zone:fullZone,centre:()=>8}
  const launch=point(0),end=point(61,8),landing={...point(53,6),time:2.8,surface:'Fairway'}
  const shot=ball(launch,end,'Driver',{lie:'Fairway',firstLanding:landing,impactEvents:[landing],
    samples:[{...launch,t:0},{...point(6),y:2,t:.3},{...point(15,.2),y:4,t:.6},
      {...point(28,1),y:7,t:1.2},{...point(46,4),y:3,t:2.2},{...landing,t:2.8},{...end,t:3}]})
  const setup=event('address',1,100,config)
  const flight=event('flight',1,200,{...config,shot,elapsed:2.2})
  const landed=event('rest',1,300,{...config,shot,elapsed:3})
  accept(heard,16,setup)
  assert.deepEqual(callbackCandidates({...flight,elapsed:.3},heard),[])
  assert.deepEqual(callbackCandidates({...flight,elapsed:2.9},heard),[])
  assert.deepEqual(callbackCandidates({...flight,shot:{...shot,shapeBands:[.4,0,0]}},heard),[])
  accept(heard,17,flight)
  assert.deepEqual(callbackCandidates({...landed,shot:{...shot}},heard),[])
  assert.deepEqual(callbackCandidates({...landed,centre:()=>2},heard),[])
  assert.deepEqual(callbackCandidates({...landed,zone:(x,z)=>x>=11?'Rough':fullZone(x,z)},heard),[])
  accept(heard,18,landed)
})

test('hidden, interrupted, out-of-order, foreign and rival receipts cannot earn a callback',()=>{
  const start=event('rest',1,100,{shot:ball(point(0),point(27),'Driver'),elapsed:3})
  const out=event('rest',2,200,{shot:ball(start.shot.end,point(36),'Wedge'),elapsed:3,history:[row(start.shot)]})
  for (const patch of [{hidden:true},{muted:true},{paused:true},{replay:true},{playerId:'rival'},{roundId:''}]) {
    assert.deepEqual(callbackCandidates({...start,...patch},new Map()),[])
    assert.ok(!callbackCandidates(out,new Map([[cue(13),{event:{...start,...patch},completedAt:150}]])).includes(cue(14)))
  }
  assert.ok(!callbackCandidates(out,new Map()).includes(cue(14)))
  for(const completedAt of [undefined,90,210]) {
    const heard=new Map([[cue(13),{event:start,completedAt}]])
    assert.ok(!callbackCandidates(out,heard).includes(cue(14)))
  }
  const heard=new Map()
  accept(heard,13,start)
  assert.deepEqual(callbackCandidates({...out,roundId:'new'},heard),[])
  assert.deepEqual(callbackCandidates({...out,holeId:'new'},heard),[])
  assert.deepEqual(callbackCandidates({...start,nowMs:180},heard),[])
})

test('actual bridge and director carry all three heard bunker beats through a four-stroke hole',async()=>{
  const {createAshDirector}=await import('../../src/ash/director.mjs')
  let now=0
  const completed=[], wanted=new Set([cue(13),cue(14),cue(15)])
  const director=createAshDirector({clock:()=>now,random:()=>0,player:{
    canPlay(c){return wanted.has(c.id)},
    play(c,{onStart}){onStart();return Promise.resolve(true)}
  },observe(row){if(row.state==='completed')completed.push(row.id)}})
  const bridge=createAshGameBridge({director,voice:{setPaused(){}},venue:()=>'course',clock:()=>now})
  bridge.reset(7,{holeId:'richmond-princes-8',par:4,playerId:'player'})
  const sand=ball(point(0),point(27),'Driver'), escape=ball(sand.end,point(36),'Wedge')
  const firstPutt=ball(escape.end,point(38),'Putter'), lastPutt=sunk(firstPutt.end)
  const strokes=[sand,escape,firstPutt,lastPutt]
  for (const [index,shot] of strokes.entries()) {
    const strokeId=index+1, phase=shot.status==='Holed'?'holed':'settle'
    const snapshot=()=>({strokeId,strokes:strokeId,phase:'ready',club:{name:shot.club},
      address:shot.from,aim:0,aimPoint:pin,read:{surface:zone(shot.from.x,shot.from.z)},
      weather:{wind:[0,0]},pin,zone,height,centre:()=>0,bunkers:[bunker]})
    const frame={strokeId,shot,phase,elapsed:shot.elapsed,fast:false,readyToPlay:true}
    now+=2000
    bridge.sync();bridge.begin(shot,snapshot())
    bridge.finish(shot,strokeId)
    bridge.frame(frame,snapshot)
    now+=500
    bridge.frame(frame,snapshot)
    await Promise.resolve()
  }
  assert.deepEqual(completed,[cue(13),cue(14),cue(15)])
})
