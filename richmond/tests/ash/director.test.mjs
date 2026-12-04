import test from 'node:test'
import assert from 'node:assert/strict'
import {createAshDirector} from '../../src/ash/director.mjs'

function fixture(matches, autoStart=true, durations={}) {
  let now=0, roundId='1', heard
  const calls=[]
  const player={
    canPlay:()=>true,
    lengthMs:cue=>durations[cue.id],
    play(cue,{signal,onStart}) {
      const call={cue,signal,onStart}
      calls.push(call)
      return new Promise(resolve=>{
        call.finish=resolve
        if (autoStart) onStart()
      })
    }
  }
  const director=createAshDirector({player, clock:()=>now, random:()=>.9,
    matches(e,h) {heard=h;return [matches(e)]}})
  director.reset(roundId)
  function event(kind,ms,props={}) {
    now=ms
    director.update({kind,nowMs:now,roundId,holeId:'eight',strokeId:1,phase:'ready',...props})
  }
  return {director,calls,event,heard:()=>heard,setRound(id){roundId=id;director.reset(id)}}
}
test('a setup cannot start after the player has begun charging, even if the native start was delayed',()=>{
 const f=fixture(e=>e.kind==='address'?['TEE-001']:[],false)
 f.event('address',0); f.event('tick',300)
 const late=f.calls[0];assert.ok(late)
 f.event('tick',320,{phase:'charging'}); late.onStart(); assert.ok(late.signal.aborted)
})
test('an expired candidate drops on a delayed frame rather than narrating old events',()=>{
 const f=fixture(()=>['TEE-001']); f.event('address',0);f.event('tick',2400)
 assert.equal(f.calls.length,0)
})
test('only a fully heard line unlocks a callback, including after a native late end on restart',async()=>{
 const f=fixture(()=>['ARC-013'])
 for(const [i,shouldComplete] of [[1,false],[2,true]]) {
   f.setRound(String(i)); f.event('rest',1000*i,{phase:'settle',shot:{status:'Stopped'}})
   f.event('tick',1000*i+300,{strokeId:2})
   const call=f.calls.at(-1)
   if (!shouldComplete) f.director.suspend()
   call.finish(true); await Promise.resolve()
   assert.equal(f.heard().has('ARC-013'),shouldComplete)
 }
 f.director.forgetCallbacks();assert.equal(f.heard().size,0)
})
test('a rest reaction fits the next ready stance and stops on the next swing',()=>{
 const f=fixture(()=>['LIE-002'])
 f.event('rest',10,{phase:'settle',shot:{status:'Stopped'}})
 f.event('tick',256,{strokeId:2});assert.equal(f.calls[0].cue.id,'LIE-002')
 f.event('tick',300,{strokeId:2,phase:'swing'});assert.ok(f.calls[0].signal.aborted)
})
test('a stale flight line is cancelled if the first bounce happened before its start',()=>{
 const f=fixture(()=>['FLT-004'])
 const shot={firstLanding:{time:2}}
 f.event('flight',1000,{phase:'flight',elapsed:1.95,shot})
 f.event('tick',1150,{phase:'flight',elapsed:2.10,shot})
 assert.equal(f.calls.length,0)
})
test('result and payout arbitration uses the real tie once the standings have arrived',()=>{
 const f=fixture(e=>e.kind==='payout'?['CLB-001']:e.kind==='cup.result'?['CLB-022']:[])
 const p={phase:'holed',strokeId:3}
 f.event('payout',0,p);f.event('cup.result',90,p);f.event('tick',1030,p)
 assert.deepEqual(f.calls.map(c=>c.cue.id),['CLB-022'])
 f.event('cup.result',1100,p);f.event('tick',5500,p);assert.equal(f.calls.length,1)
})
test('a spectator line is confined to the viewed rival and stroke',()=>{
 const f=fixture(()=>['CLB-018'])
 const replay={venue:'rival',phase:'settle',witnessed:true,replay:true,rivalId:'clementine',rivalStroke:1}
 f.event('career.rivalRest',10,replay);f.event('tick',350,{...replay,rivalStroke:2})
 assert.equal(f.calls.length,0)
 f.event('career.rivalRest',400,replay);f.event('tick',800,replay)
 assert.equal(f.calls.length,1)
 f.event('tick',850,{venue:'course',phase:'holed'})
 assert.ok(f.calls[0].signal.aborted)
})
test('no recording, reserved event and stale round are all silent',()=>{
 const player={canPlay:()=>false,play:()=>assert.fail('attempted playback')}
 const d=createAshDirector({player,matches:()=>[['GRN-011','TEE-001']],clock:()=>500})
 d.reset('new')
 for(const roundId of ['old','new']) for(const [kind,nowMs] of [['address',0],['tick',500]])d.update({kind,nowMs,roundId,holeId:'8',strokeId:1,phase:'ready'})
})

test('a long flight quip stays silent when it would be cut off by an imminent bounce',()=>{
 const f=fixture(()=>['FLT-005'])
 const shot={firstLanding:{time:4.1},elapsed:9}
 f.event('flight',500,{phase:'flight',elapsed:3.4,shot})
 f.event('tick',750,{phase:'flight',elapsed:3.65,shot})
 assert.equal(f.calls.length,0)
})
test('fast-forward clears even previously eligible airborne commentary',()=>{
 const f=fixture(()=>['FLT-005'])
 const shot={firstLanding:{time:12},elapsed:14}
 f.event('flight',500,{phase:'flight',elapsed:2,shot})
 f.event('tick',650,{phase:'flight',elapsed:2.15,shot})
 assert.equal(f.calls.length,1)
 f.event('tick',780,{phase:'flight',elapsed:2.54,shot,fast:true})
 assert.equal(f.calls[0].signal.aborted,true)
})
test('a holed-putt reaction waits through the drop and for the scoring flourish',()=>{
 const f=fixture(e=>e.kind==='cup'?['GRN-014']:[])
 const p={phase:'flight',strokeId:3,elapsed:1}
 f.event('cup',1000,p);f.event('tick',1450,p)
 assert.equal(f.calls.length,0)
 f.event('score',2300,{phase:'holed',strokeId:3});f.event('tick',2520,{phase:'holed',strokeId:3})
 assert.equal(f.calls.length,0)
 f.event('tick',2700,{phase:'holed',strokeId:3});assert.equal(f.calls[0].cue.id,'GRN-014')
})
test('actual recorded lengths reserve the next physical rebound and permit a fitting truthful variant',()=>{
 const f=fixture(()=>['FLT-004','SNP-007'],true,{'FLT-004':7800,'SNP-007':1250})
 const shot={firstLanding:{time:2},impactEvents:[{time:2},{time:5.4}],elapsed:16}
 f.event('impact',500,{phase:'flight',elapsed:2.3,shot})
 f.event('tick',770,{phase:'flight',elapsed:2.57,shot})
 assert.deepEqual(f.calls.map(c=>c.cue.id),['SNP-007'])
})
test('native MP3 start that no longer has room before the bounce is rejected before it can become heard',()=>{
 const f=fixture(()=>['FLT-004'],false,{'FLT-004':5000})
 const shot={firstLanding:{time:6},elapsed:12}
 f.event('flight',100,{phase:'flight',elapsed:.5,shot})
 f.event('tick',230,{phase:'flight',elapsed:.63,shot})
 const call=f.calls[0];assert.ok(call)
 f.event('tick',510,{phase:'flight',elapsed:.91,shot})
 call.onStart()
 assert.equal(call.signal.aborted,true)
 assert.equal(f.heard().size,0)
})
test('a long genuine score line can finish before jointly first is announced on the same card',async()=>{
 const f=fixture(e=>e.kind==='score'?['CRD-006']:e.kind==='cup.result'?['CLB-022']:[],true,{'CRD-006':10000,'CLB-022':5500})
 const card={phase:'holed',strokeId:3}
 f.event('score',0,card);f.event('tick',400,card)
 f.event('cup.result',430,card)
 for(let t=600;t<=10400;t+=200)f.event('tick',t,card)
 assert.deepEqual(f.calls.map(c=>c.cue.id),['CRD-006'])
 f.calls[0].finish(true);await Promise.resolve()
 f.event('tick',11000,card);assert.equal(f.calls.length,1)
 f.event('tick',11400,card);assert.equal(f.calls[1].cue.id,'CLB-022')
})
test('a long finish never carries its queued standings into a new round',()=>{
 const f=fixture(e=>e.kind==='score'?['CRD-006']:e.kind==='cup.result'?['CLB-022']:[])
 const p={phase:'holed',strokeId:3}
 f.event('score',0,p);f.event('tick',400,p);f.event('cup.result',430,p)
 f.event('tick',7500,p);f.setRound('new');f.event('tick',10000,p)
 assert.equal(f.calls[0].signal.aborted,true);assert.equal(f.calls.length,1)
})
test('a missing recording falls through to a truthful installed observation and never grants a callback',async()=>{
 let now=0
 const playLog=[],player={
  canPlay:cue=>cue.id==='FLT-010',
  play(cue,{onStart}){onStart();playLog.push(cue.id);return Promise.resolve(true)}
 }
 const director=createAshDirector({player,clock:()=>now,random:()=>.9,matches:(event,heard)=>{
  assert.equal(heard.has('ARC-001'),false)
  return event.kind==='address'?[['ARC-001']]:[['ARC-002'],['FLT-010']]
 }})
 director.reset('round')
 const update=(kind,time,strokeId=1)=>{
  now=time;director.update({kind,roundId:'round',holeId:'eight',nowMs:time,strokeId,phase:'ready',shot:{status:'Stopped'}})
 }
 update('address',0);update('tick',450);assert.deepEqual(playLog,[])
 update('rest',10000);update('tick',10300,2);await Promise.resolve()
 assert.deepEqual(playLog,['FLT-010'])
})
