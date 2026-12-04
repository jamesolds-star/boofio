import test from 'node:test'
import assert from 'node:assert/strict'
import {createCupPlayback} from '../src/cup-playback.mjs'
import {playRivalMatch} from '../../rivals/match.mjs'
import {previewWeather} from '../src/weather.mjs'

const match = playRivalMatch({seed:'spectator',weather:previewWeather({latitude:51.45,longitude:-.25,timeZone:'Europe/London',northBearingDeg:140},'dry')})
const noop=()=>{}
function harness(t, delay=false) {
  const document=globalThis.document
  globalThis.document={hidden:false,body:{classList:{add:noop,remove:noop}}}
  t.after(()=>{if(document===undefined)delete globalThis.document;else globalThis.document=document})
  const views=[],draws=[],loads=[],pauses=[],counts={frozen:0,restored:0,closed:0}
  const canvas={dataset:{}}
  const renderer=state=>draws.push(state)
  renderer.prepareRival=(id,club)=>{
    if(!id)return
    if(!delay)return Promise.resolve(true)
    return new Promise(resolve=>loads.push({id,club,resolve}))
  }
  const playback=createCupPlayback({
    canvas,controls:{show:view=>views.push(view),hide:()=>counts.closed++,setMatch:noop},
    getRenderer:()=>renderer,freezePlayer:()=>{counts.frozen++;return ()=>counts.restored++},
    audio:{reset:noop,setMuted:noop,unlock:noop,setWeather:noop,setHeading:noop,setPaused:p=>pauses.push(p),update:noop},
    isMuted:()=>false,showTrail:()=>true
  })
  playback.setMatch(match)
  return {canvas,playback,counts,views,draws,loads,pauses}
}
test('an expired model request cannot replace the visible player, club or phase',async t=>{
  const h=harness(t,true)
  const first=h.playback.watch('clementine',0,'pause')
  const second=h.playback.watch('haze',1,'pause')
  h.loads[1].resolve(true);await second
  h.loads[0].resolve(true);await first
  h.playback.draw(performance.now()/1000)
  assert.equal(h.draws.at(-1).rival.id,'haze')
  assert.equal(h.views.at(-1).phase,'address')
  assert.equal(h.canvas.dataset.replayStroke,'2')
  h.playback.exit()
  assert.equal(h.counts.frozen,1);assert.equal(h.counts.restored,1)
  assert.deepEqual(h.canvas.dataset,{})
})
test('changing cups during model preparation discards both replay and late audio',async t=>{
  const h=harness(t,true), pending=h.playback.watch('kush',0,'result')
  h.playback.setMatch(null);h.loads[0].resolve(true);await pending
  h.playback.draw(performance.now()/1000+60)
  assert.equal(h.playback.active,false);assert.equal(h.draws.length,0)
  assert.equal(h.pauses.at(-1),true);assert.equal(h.counts.closed,1)
})
test('play through advances on the real scorecard, holds the final lie and restores the player once',async t=>{
  const h=harness(t),before=JSON.stringify(match),card=match.competitors[0]
  await h.playback.watch(card.id,0,'result',true)
  for(let i=0;i<card.shots.length;i++){
    h.playback.draw(performance.now()/1000+100)
    await Promise.resolve()
    assert.equal(h.draws.at(-1).stroke,card.shots[i].number)
  }
  assert.equal(h.views.at(-1).phase,'done');assert.equal(h.counts.frozen,1)
  assert.equal(h.draws.at(-1).shot.status,'Holed')
  h.playback.exit();h.playback.exit()
  assert.equal(h.counts.restored,1);assert.equal(JSON.stringify(match),before)
})
