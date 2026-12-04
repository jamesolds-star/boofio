import test from 'node:test'
import assert from 'node:assert/strict'
import {createAshVoice} from '../../src/ash/voice.mjs'

const line={id:'TEE-002',text:'I brought three things.'}
const clips={'TEE-002':'assets/ash/ash_tee_002.wav'}
class Control extends EventTarget{
 constructor(){super();this.value='';this.textContent='';this.disabled=false;this.attrs={}}
 setAttribute(k,v){this.attrs[k]=v}
 contains(target){return target===this}
}
function rig(recordings={},voices=[{lang:'en-AU',localService:true,name:'Tester'}]){
 const app=new EventTarget(),doc=new EventTarget(),synth=new EventTarget()
 const entries=new Map(),controls=Object.fromEntries(['ash-voice-mode','ash-voice-preview','ash-voice-status'].map(k=>[k,new Control()]))
 const device={utterances:[],players:[],cancelled:0,time:10}
 let pendingTimer=0;const timers=new Map()
 Object.assign(doc,{hidden:false,getElementById:id=>controls[id]})
 Object.assign(synth,{
  speaking:false,pending:false,getVoices:()=>voices,
  speak(u){this.speaking=true;device.utterances.push(u)},
  cancel(){this.speaking=false;device.cancelled++;device.utterances.at(-1)?.onend?.({})}
 })
 class U{constructor(text){this.text=text}}
 class Audio{
  constructor(){device.players.push(this);this.duration=.8;this.ended=false;this.paused=true}
  play(){this.paused=false;this.ended=false;return Promise.resolve()}
  pause(){this.paused=true;this.onpause?.()}
 }
 Object.assign(app,{document:doc,Audio,SpeechSynthesisUtterance:U,speechSynthesis:synth,
  performance:{now:()=>device.time},localStorage:{getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v)},
  setTimeout(fn,ms){timers.set(++pendingTimer,{fn,ms});return pendingTimer},clearTimeout(id){timers.delete(id)}})
 const voice=createAshVoice({platform:app,recordings})
 const triggerTimeout=()=>[...timers.values()].forEach(t=>t.fn())
 return {voice,app,doc,synth,device,entries,controls,triggerTimeout}
}
test('system source starts on the engine event and completes one promise on a real end',async()=>{
 const {voice,synth,device}=rig();let starts=0
 assert.equal(voice.mode,'preview');assert.equal(voice.canPlay(line),true)
 const result=voice.play(line,{onStart:()=>starts++});const u=device.utterances[0]
 assert.equal(starts,0);assert.equal(u.text,line.text);assert.equal(u.voice.lang,'en-AU')
 assert.equal(voice.canPlay(line),true);assert.equal(await voice.play(line),false)
 u.onstart();u.onstart();assert.equal(starts,1);synth.speaking=false;u.onend()
 assert.equal(await result,true);assert.equal(voice.canPlay(line),true)
})
test('cancellation before or after start can never count as a heard line',async()=>{
 for(const start of [false,true]){
  const {voice,device}=rig();let starts=0;const ac=new AbortController()
  const result=voice.play(line,{signal:ac.signal,onStart:()=>starts++})
  const u=device.utterances[0],lateEnd=u.onend,lateStart=u.onstart
  if(start)u.onstart()
  ac.abort();lateStart();lateEnd()
  assert.equal(await result,false);assert.equal(starts,Number(start));assert.equal(device.cancelled,1)
 }
})
test('mute, pause, visibility, input and teardown all release the current speech',async()=>{
 for(const why of ['mute','pause','visibility','pointer','stop','destroy']){
  const {voice,device,doc}=rig(),result=voice.play(line)
  device.utterances[0].onstart()
  if(why==='mute')voice.setMuted(true)
  if(why==='pause')voice.setPaused(true)
  if(why==='visibility'){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'))}
  if(why==='pointer')doc.dispatchEvent(new Event('pointerdown'))
  if(why==='stop')voice.stop()
  if(why==='destroy')voice.destroy()
  assert.equal(await result,false,why)
 }
})
test('unavailable or rejected sources never fire a start or claim completion',async()=>{
 const {voice,device,triggerTimeout}=rig();let count=0
 const p=voice.play(line,{onStart:()=>count++});triggerTimeout()
 assert.equal(await p,false);assert.equal(count,0);assert.equal(voice.canPlay(line),false)
 const h=rig();const p2=h.voice.play(line,{onStart:()=>count++})
 h.device.utterances[0].onend();assert.equal(await p2,false);assert.equal(count,0)
 voice.setMode('recorded');assert.equal(voice.canPlay(line),false);assert.equal(await voice.play(line),false)
 assert.equal(device.players.length,0)
})
test('recorded mode probes only the manifest and waits for playing and ended',async()=>{
 const {voice,device}=rig(clips);assert.equal(voice.mode,'recorded')
 for(let i=0;i<100;i++)assert.ok(voice.canPlay(line))
 assert.equal(voice.canPlay({...line,id:'missing'}),false);assert.equal(device.players.length,0)
 let started=0;const p=voice.play(line,{onStart:()=>started++}),audio=device.players[0]
 assert.ok(audio.src.endsWith('/richmond/assets/ash/ash_tee_002.wav'));assert.equal(started,0)
 audio.onplaying();assert.equal(started,1);audio.ended=true;audio.onended();assert.equal(await p,true)
 const p2=voice.play(line);assert.equal(device.players.length,1);audio.ended=true;audio.onended();assert.equal(await p2,false)
})
test('stopped clips cannot complete a replacement when stale callbacks arrive',async()=>{
 const {voice,device}=rig(clips);const p=voice.play(line);const old=device.players[0],late=old.onended
 old.onplaying();voice.stop();const next=voice.play(line);late();assert.equal(await p,false)
 assert.equal(voice.canPlay(line),true);assert.equal(await voice.play(line),false)
 const replacement=device.players[0];assert.equal(device.players.length,1);replacement.onpause();replacement.onabort();replacement.onplaying();replacement.ended=true;replacement.onended()
 assert.equal(await next,true)
})
test('failed recordings stay quiet until retried and the Settings audition works while paused',async()=>{
 const {voice,device,controls}=rig(clips)
 const p=voice.play(line);device.players[0].onerror();assert.equal(await p,false);assert.equal(voice.canPlay(line),false)
 voice.setPaused(true);controls['ash-voice-preview'].dispatchEvent(new Event('click'))
 assert.equal(device.players.length,1);device.players[0].onplaying();assert.equal(controls['ash-voice-preview'].textContent,'Stop test')
 voice.setPaused(false);assert.equal(device.players[0].paused,true)
})
test('muting in settings survives a second adapter and restored recordings are used by default',()=>{
 const {voice,app,controls,device}=rig(clips)
 controls['ash-voice-mode'].value='off';controls['ash-voice-mode'].dispatchEvent(new Event('change'))
 const other=createAshVoice({platform:app,recordings:clips,bindSettings:false});assert.equal(other.mode,'off')
 assert.equal(other.canPlay(line),false);assert.equal(device.players.length,0)
 voice.setMode('preview');assert.equal(voice.mode,'preview');voice.destroy();other.destroy()
})
test('both actual transport start events duck once and a later engine error releases the identical token',async()=>{
 for(const mode of ['preview','recorded']){
  const {voice,app,doc,device}=rig(mode==='recorded'?clips:{})
  app.CustomEvent=CustomEvent
  const events=[]
  doc.addEventListener('ppg:ash-voice',e=>events.push(e.detail))
  const done=voice.play(line)
  const transport=mode==='recorded'?device.players[0]:device.utterances[0]
  assert.deepEqual(events,[])
  const start=transport.onplaying||transport.onstart
  start();start();const late=transport.onerror;late({error:'synthesis-failed'});late({})
  assert.equal(await done,false)
  assert.deepEqual(events.map(e=>e.audible),[true,false])
  assert.equal(events[0].token,events[1].token)
 }
})
test('the first recorded edition upgrades old preview, preserves old Off, and honors a new explicit preview',()=>{
 const {app,entries}=rig(clips)
 const legacy='puttputtgive.ash.voice-mode.v1'
 entries.set(legacy,'preview')
 const fresh=createAshVoice({platform:app,recordings:clips,bindSettings:false})
 assert.equal(fresh.mode,'recorded')
 fresh.setMode('preview')
 assert.equal(createAshVoice({platform:app,recordings:clips,bindSettings:false}).mode,'preview')
 entries.delete('puttputtgive.ash.voice-mode.v2');entries.set(legacy,'off')
 assert.equal(createAshVoice({platform:app,recordings:clips,bindSettings:false}).mode,'off')
})
test('a delayed native start rejected by the scheduler never ducks the music',async()=>{
 const {voice,device,doc,app}=rig(clips);app.CustomEvent=CustomEvent
 const ac=new AbortController(),heard=[]
 doc.addEventListener('ppg:ash-voice',e=>heard.push(e.detail))
 const p=voice.play(line,{signal:ac.signal,onStart:()=>ac.abort()})
 device.players[0].onplaying()
 assert.equal(await p,false);assert.deepEqual(heard,[])
})
test('Ash volume is independent, persistent and zero starts no transport or callback',async()=>{
 for(const mode of ['recorded','preview']){
  const recordings=mode==='recorded'?clips:{}
  const {voice,device,doc,app}=rig(recordings);app.CustomEvent=CustomEvent
  const events=[];doc.addEventListener('ppg:ash-voice',e=>events.push(e.detail.audible))
  voice.setVolume(.45)
  const p=voice.play(line),a=mode==='recorded'?device.players[0]:device.utterances[0]
  assert.equal(a.volume,.45);(a.onplaying||a.onstart)()
  voice.setVolume(0);assert.equal(await p,false);assert.deepEqual(events,[true,false])
  assert.equal(voice.canPlay(line),false)
  assert.equal(await voice.play(line,{onStart:()=>assert.fail('silent line was consumed')}),false)
  assert.deepEqual(events,[true,false])
  const restored=createAshVoice({platform:app,recordings,bindSettings:false})
  assert.equal(restored.volume,0);assert.equal(restored.mode,mode)
  restored.setVolume(.65);assert.equal(restored.canPlay(line),true)
 }
})
