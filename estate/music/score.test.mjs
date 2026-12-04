import test from 'node:test'
import assert from 'node:assert/strict'
import {createEstateScore,TRACKS} from './score.mjs'

const flush=()=>new Promise(resolve=>setImmediate(resolve))
function setup(){
  const seen={requests:[],gains:[],nodes:[],contexts:0},pending=new Map()
  class Gain{
    constructor(){this.gain={value:1,events:[],setTargetAtTime(v,t,s){this.events.push([v,t,s])},
      setValueAtTime(){},linearRampToValueAtTime(){},cancelAndHoldAtTime(){}};seen.gains.push(this)}
    connect(){} disconnect(){}
  }
  class Context{
    constructor(){this.state='running';this.currentTime=2;this.destination={};seen.contexts++;seen.context=this}
    createGain(){return new Gain()}
    async decodeAudioData(bytes){return {duration:bytes.seconds}}
    createBufferSource(){const n={connect(){},disconnect(){},start(t){this.started=t},stop(t){this.stopped=t}};seen.nodes.push(n);return n}
    async resume(){this.state='running'}
    async suspend(){this.state='suspended'}
    async close(){this.state='closed'}
  }
  const platform={AudioContext:Context,fetch:async url=>{
    const name=url.href.split('/').at(-1).split('.')[0]
    seen.requests.push(name)
    return await new Promise(resolve=>pending.set(name,()=>resolve({ok:true,arrayBuffer:async()=>({seconds:TRACKS[name].seconds})})))
  }}
  return {score:createEstateScore(platform),seen,resolve:name=>pending.get(name)()}
}
test('no context or network before unlock, and a later scene wins a slow background decode',async()=>{
  const {score,seen,resolve}=setup()
  score.setScene('menu');assert.deepEqual(seen.requests,[]);assert.equal(seen.contexts,0)
  await score.unlock();score.setScene('fairway');resolve('fairway');await flush();resolve('menu');await flush()
  assert.equal(seen.nodes.length,1);assert.equal(seen.nodes[0].loopEnd,88)
  seen.context.currentTime=2.72;score.setScene('menu');await flush()
  assert.equal(seen.nodes.length,2);assert.ok(Math.abs(seen.nodes[1].started-3.018)<1e-7)
  assert.ok(seen.nodes[0].stopped>seen.nodes[1].started);assert.equal(seen.nodes[1].loop,true)
  score.destroy()
})
test('a natural end or interruption releases only the voice which actually started',async()=>{
  const {score,seen,resolve}=setup()
  await score.unlock();resolve('fairway');await flush()
  const mix=seen.gains[1].gain,one=Symbol(),two=Symbol()
  score.setSpeech(one,true);assert.deepEqual(mix.events.at(-1),[.25,2,.023])
  score.setSpeech(two,true);score.setSpeech(one,false);assert.equal(mix.events.at(-1)[0],.25)
  score.setSpeech(two,false);assert.deepEqual(mix.events.at(-1),[1,2,.23])
  score.setMuted(true);assert.equal(seen.gains[2].gain.events.at(-1)[0],0)
  score.setSpeech(one,true);score.setVisible(false);await flush();assert.equal(seen.context.state,'suspended')
  score.setVisible(true);assert.equal(seen.context.state,'suspended')
  score.setMuted(false);await score.unlock();assert.equal(seen.context.state,'running')
  assert.equal(mix.events.at(-1)[0],1);score.setVolume(0);assert.equal(seen.gains[2].gain.events.at(-1)[0],0)
  score.destroy()
})
test('a muted page cannot unlock or fetch and replay attenuates the chosen scene',async()=>{
  const {score,seen,resolve}=setup();score.setMuted(true);assert.equal(await score.unlock(),false)
  assert.deepEqual(seen.requests,[]);score.setMuted(false);await score.unlock();resolve('fairway');await flush()
  score.setScene('green',true);resolve('green');await flush()
  assert.equal(seen.gains[0].gain.events.at(-1)[0],TRACKS.green.gain*.62)
  score.setScene('green');assert.equal(seen.gains[0].gain.events.at(-1)[0],TRACKS.green.gain)
  score.destroy()
})
