import assert from 'node:assert/strict'
import test from 'node:test'
import {shotAudioScore,interfaceCue,parkWeather,parkPan,birdCalls} from '../src/audio-score.mjs'
import {renderVoice,renderPark,voiceRate,fieldRate} from '../src/audio-voices.mjs'
import {createCourseAudio} from '../src/audio.mjs'

function rms(samples){
 return Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/samples.length)
}
function rmsAt(buf,start,end,rate=voiceRate){
 return rms(buf.subarray(Math.round(rate*start),Math.round(rate*end)))
}
function residualAt(buf,start,end,rate=voiceRate){
 let sum=0
 for(let i=Math.round(start*rate);i<end*rate;i++)sum+=(buf[i]-buf[Math.max(0,i-1)])**2
 return Math.sqrt(sum/((end-start)*rate))
}
const samples=Array.from({length:51},(_,i)=>({t:i*.02,x:0,z:3*i*.02,y:.021}))
const base={club:'Putter',from:samples[0],angle:0,power:.46,lie:'Green',wetness:.1,
 elapsed:1.68,cupEntry:{time:.80,speed:.96},impactEvents:[],samples}
test('ball roll follows green and fringe borders and ends at the first cup crossing',()=>{
 const cues=shotAudioScore(base,(_,z)=>z<.70?'Fringe':'Green'),roll=cues.filter(e=>e.kind==='roll')
 assert.equal(cues.filter(e=>e.kind==='strike').length,1)
 assert.equal(cues.filter(e=>e.kind==='flight').length,0)
 assert.equal(roll.length,2)
 assert.equal(roll[0].at,0);assert.equal(roll[0].surface,'Fringe');assert.equal(roll[1].surface,'Green')
 assert.ok(Math.abs(roll[0].at+roll[0].length-roll[1].at)<1e-8)
 assert.ok(Math.abs(roll[1].at+roll[1].length-base.cupEntry.time)<1e-8)
 for(const r of roll)for(const speed of r.speeds)assert.ok(Math.abs(speed-3)<1e-5)
 assert.equal(cues.find(e=>e.kind==='cup').at,base.cupEntry.time)
})
test('rolling begins on the last bounce and each audible landing preserves its solver surface and speed',()=>{
 const impacts=[{time:.3,normalSpeed:13,surface:'Rough'},{time:.7,normalSpeed:2.3,surface:'Fringe'}]
 const cues=shotAudioScore({...base,club:'7 Iron',cupEntry:null,elapsed:1,impactEvents:impacts},()=> 'Fringe')
 assert.deepEqual(cues.filter(e=>e.kind==='landing').map(e=>[e.at,e.surface,e.speed]),impacts.map(e=>[e.time,e.surface,e.normalSpeed]))
 assert.equal(cues.find(e=>e.kind==='roll').at,.7)
 assert.equal(cues.find(e=>e.kind==='strike').at,0)
 assert.ok(cues[0].at<-.15)
 assert.ok(!cues.some(e=>e.kind==='cup'))
})
test('clubheads and surfaces remain audibly distinct and retain headroom',()=>{
 const event={power:.90,seed:502,kind:'strike',surface:'Fairway',wet:0}
 const driver=renderVoice({...event,club:'Driver'}),iron=renderVoice({...event,club:'7 Iron'}),putter=renderVoice({...event,club:'Putter'})
 assert.ok(rmsAt(driver,.023,.086)>rmsAt(iron,.023,.086)*1.8)
 assert.ok(rmsAt(iron,0,.016)>rmsAt(putter,0,.016)*1.5)
 for(const c of ['Driver','7 Iron','Wedge','Putter']){
  for(const seed of [1,19,833,9911]){
   const hit=renderVoice({...event,power:1,club:c,seed})
   assert.ok(hit.every(v=>Number.isFinite(v)&&Math.abs(v)<=.912))
  }
 }
 const b={kind:'landing',seed:807,wet:0,speed:4}
 const green=renderVoice({...b,surface:'Green'}),sand=renderVoice({...b,surface:'Bunker'}),path=renderVoice({...b,surface:'Path'})
 assert.ok(residualAt(sand,.045,.13)>residualAt(green,.045,.13)*1.2)
 assert.ok(residualAt(path,0,.025)>residualAt(green,0,.025)*1.2)
 assert.ok(rmsAt(renderVoice({...b,surface:'Green',speed:12}),0,.08)>rmsAt(green,0,.08)*1.4)
})
test('cup liner is audible at its modelled floor time and rolling fades as the ball slows',()=>{
 const cup=renderVoice({kind:'cup',seed:5,speed:1.4})
 assert.ok(rmsAt(cup,.279,.315)>rmsAt(cup,0,.03)*7)
 assert.ok(rmsAt(cup,.279,.315)>rmsAt(cup,.45,.50)*1.7)
 assert.ok(rmsAt(cup,.1,.26)<1e-4)
 const roll=renderVoice({kind:'roll',length:1,step:.1,speeds:[5,5,5,3,2,1,.6,.4,.3,.18],seed:5,surface:'Green',wet:0})
 assert.ok(rmsAt(roll,.055,.25)>rmsAt(roll,.8,.98)*3)
})
test('field obeys rain/daylight and ambience loop has no hard boundary spike',()=>{
 const dry=parkWeather({windSpeed:2,rain:0,isDay:true}),wet=parkWeather({rain:.92,windSpeed:7,isDay:false})
 assert.ok(birdCalls(45,dry).length>=3);assert.equal(birdCalls(45,wet).length,0)
 const field=renderPark(dry),rain=renderPark(wet)
 assert.notDeepEqual(field[0].subarray(150,350),field[1].subarray(150,350))
 assert.ok(residualAt(rain[0],.2,1,fieldRate)>residualAt(field[0],.2,1,fieldRate)*1.3)
 for(const channel of field)assert.ok(Math.abs(channel.at(-1)-channel[0])<.068)
})
function audioHost(){
 const sources=[],gains=[],contexts=[]
 const param=value=>({value,setValueAtTime(v){this.value=v},linearRampToValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v},cancelScheduledValues(){}})
 class Context{
  constructor(){this.currentTime=10;this.state='suspended';this.destination={};contexts.push(this)}
  resume(){this.state='running';return Promise.resolve()}
  suspend(){this.state='suspended';return Promise.resolve()}
  createGain(){const g={gain:param(1),connect(){},disconnect(){}};gains.push(g);return g}
  createBuffer(ch,n,rate){const out=Array.from({length:ch},()=>new Float32Array(n));return {getChannelData:i=>out[i],duration:n/rate}}
  createBufferSource(){
   const p={playbackRate:param(1),connect(){},disconnect(){},start(at,offset=0){this.at=at;this.offset=offset},stop(){this.stopped=true}}
   sources.push(p);return p
  }
 }
 return {contexts,sources,gains,platform:{AudioContext:Context,setTimeout(){return 1},clearTimeout(){}}}
}
test('audio lifecycle starts on unlock, survives mute and pause, and emits each club strike only once',()=>{
 const host=audioHost(),audio=createCourseAudio(host.platform)
 audio.setMuted(true);audio.setWeather({windSpeed:3});audio.update(base,0);audio.cue('charge')
 assert.equal(host.contexts.length,0)
 assert.equal(audio.unlock(),true);assert.equal(host.contexts.length,1)
 assert.equal(host.gains[0].gain.value,0)
 const context=host.contexts[0],count=()=>host.sources.filter(s=>Math.abs(s.buffer.duration-.27)<1e-5).length
 audio.setMuted(false);assert.equal(host.gains[0].gain.value,1)
 audio.update(base,-.15);audio.update(base,-.003);audio.update(base,.10)
 assert.equal(count(),1)
 audio.setPaused(true);assert.equal(context.state,'suspended')
 audio.update(base,.29);audio.setPaused(false);assert.equal(context.state,'running')
 audio.update(base,.28,3)
 assert.ok(host.sources.some(s=>s.playbackRate.value===3))
 audio.setMuted(true);audio.reset()
 assert.equal(host.gains[0].gain.value,0)
 audio.update(base,-.01);assert.equal(count(),1)
 audio.update(base,0);audio.update(base,.03);assert.equal(count(),2)
 assert.ok(host.sources.filter(s=>s.loop).length>=1)
 const score=rms(renderVoice(interfaceCue('result',{scoreDelta:-1})))
 assert.ok(score>.02)
})

test('the same crosswind occupies opposite ears when the golfer reverses their aim',()=>{
 const wind=parkWeather({windSpeed:7,windGust:13,wind:[7,0],isDay:true})
 assert.ok(parkPan(wind,0)>.25)
 assert.ok(parkPan(wind,Math.PI)<-.25)
 assert.ok(Math.abs(parkPan(wind,Math.PI/2))<1e-10)
 const still=parkWeather({windSpeed:0,windGust:0,wind:[0,0]})
 assert.equal(parkPan(still,0),0)
 const shelter=renderPark(still)[0],moving=renderPark(wind)[0]
 assert.ok(residualAt(moving,.5,1.5,fieldRate)>1.2*residualAt(shelter,.5,1.5,fieldRate))
})
test('green check adds horizontal grip only on the approach first landing',()=>{
 const b={...base,club:'7 Iron',spin:'super-backspin',cupEntry:null,impactEvents:[
  {time:.32,surface:'Green',speed:15,normalSpeed:9},
  {time:.66,surface:'Green',speed:3,normalSpeed:2}]}
 const c=shotAudioScore(b,()=> 'Green').filter(e=>e.kind==='landing')
 assert.ok(c[0].check>.8);assert.equal(c[1].check,0)
 const checked=renderVoice(c[0]),normal=renderVoice({...c[0],check:0})
 assert.ok(residualAt(checked,.044,.09)>residualAt(normal,.044,.09)*1.3)
 const grass=shotAudioScore({...b,impactEvents:[{...b.impactEvents[0],surface:'Fairway'}]},()=> 'Fairway')
 assert.equal(grass.find(e=>e.kind==='landing').check,0)
})
