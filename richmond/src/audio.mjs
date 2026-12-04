import {shotAudioScore,interfaceCue,parkWeather,parkPan,birdCalls} from './audio-score.mjs'
import {voiceRate,fieldRate,renderVoice,renderPark,stereoGain} from './audio-voices.mjs'

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export function createCourseAudio(platform=globalThis){
 let context,master,ambience,weather=parkWeather(),muted=false,paused=false
 let heading=0,fieldBalance,fieldPan
 let currentShot,events=[],next=0,birdIndex=0,birdTimer,sessionStarted=0
 let bird,rate=1,lastClock,fieldDirty=false
 const movingSounds=new Map()
 const active=new Set(),fixedBuffers=new Map()
 const now=()=>context.currentTime
 function detach(player){
  active.delete(player)
  try{player.disconnect()}catch{}
  movingSounds.delete(player)
 }
 function stop(player,when){
  if(!player)return
  try{player.stop(when)}catch{}
 }
 function twoChannelBuffer(channels,sampleRate){
  const result=context.createBuffer(2,channels[0].length,sampleRate)
  result.getChannelData(0).set(channels[0]);result.getChannelData(1).set(channels[1])
  return result
 }
 function voiceBuffer(e){
  const cacheKey=e.seed===3079&&e.kind!=='result'?e.kind:undefined
  if(cacheKey&&fixedBuffers.has(cacheKey))return fixedBuffers.get(cacheKey)
  const raw=renderVoice(e),gains=stereoGain(e.pan)
  const out=context.createBuffer(2,raw.length,voiceRate)
  for(let channel=0;channel<2;channel++){
   const data=out.getChannelData(channel)
   for(let i=0;i<raw.length;i++)data[i]=raw[i]*gains[channel]
  }
  if(cacheKey)fixedBuffers.set(cacheKey,out)
  return out
 }
 function voice(e,at,offset=0,tempo=1){
  if(!context||paused)return
  const buffer=voiceBuffer(e)
  if(offset>=buffer.duration-.003)return
  const player=context.createBufferSource()
  player.buffer=buffer;player.playbackRate.value=tempo;player.connect(master)
  player.onended=()=>detach(player);active.add(player)
  player.start(Math.max(0,at),Math.max(0,offset))
  return player
 }
 function scheduleBird(){
  if(birdTimer!==undefined)platform.clearTimeout(birdTimer)
  birdTimer=undefined
  if(paused||!context||!weather.day||weather.rain>.6)return
  const elapsed=now()-sessionStarted
  const calls=birdCalls(elapsed+27,weather)
  while(birdIndex<calls.length&&calls[birdIndex].at<elapsed-.15)birdIndex++
  const call=calls[birdIndex]
  if(!call)return
  birdTimer=platform.setTimeout(()=>{
   birdTimer=undefined
   if(paused||!context)return
   // Suspended AudioContexts keep their own clock frozen (background tab and autoplay policies).
   if(now()-sessionStarted>=call.at-.07){
    bird=voice(call,now());birdIndex++
   }
   scheduleBird()
  },Math.max(60,(sessionStarted+call.at-now())*1000))
 }
 function field(){
  if(!context||paused)return
  fieldDirty=false
  const at=now(),old=ambience
  const source=context.createBufferSource(),level=context.createGain()
  source.buffer=twoChannelBuffer(renderPark(weather),fieldRate);source.loop=true
  source.connect(level);level.connect(fieldBalance??master)
  level.gain.setValueAtTime(0,at);level.gain.linearRampToValueAtTime(1,at+.3)
  source.start(at);ambience={source,level}
  if(old){
   old.level.gain.cancelScheduledValues(at)
   old.level.gain.setValueAtTime(old.level.gain.value,at);old.level.gain.linearRampToValueAtTime(0,at+.28)
   old.source.onended=()=>{old.source.disconnect();old.level.disconnect()}
   stop(old.source,at+.30)
  }
 }
 function resume(){if(context&&context.state!=='running')context.resume().catch(()=>{})}
 function unlock(){
  if(!context){
   const Audio=platform.AudioContext??platform.webkitAudioContext
   if(!Audio)return false
   try{
    context=new Audio({latencyHint:'interactive'})
    master=context.createGain();master.gain.value=muted?0:1;master.connect(context.destination)
    fieldBalance=context.createStereoPanner?.()
    if(fieldBalance){fieldPan=parkPan(weather,heading);fieldBalance.pan.value=fieldPan;fieldBalance.connect(master)}
    if(!paused)resume()
    sessionStarted=now();field();scheduleBird()
   }catch{context=undefined;return false}
  }else if(!paused)resume()
  return true
 }
 function setWeather(input){
  const fresh=parkWeather(input)
  const fieldChanged=Math.abs(fresh.wind-weather.wind)>=.018||Math.abs(fresh.gust-weather.gust)>=.035||Math.abs(fresh.rain-weather.rain)>=.015||fresh.day!==weather.day
  if(!fieldChanged){
   weather=fresh;setHeading(heading);return
  }
  weather=fresh;fieldDirty=true;setHeading(heading)
  if(!paused)field()
  stop(bird);scheduleBird()
 }
 function setHeading(value){
  if(!Number.isFinite(value))return
  heading=value
  if(!fieldBalance)return
  const pan=parkPan(weather,heading)
  if(Math.abs(pan-fieldPan)<1e-4)return
  fieldPan=pan;fieldBalance.pan.setTargetAtTime(pan,now(),.09)
 }
 function setMuted(value){
  muted=Boolean(value)
  if(master){
   const at=now();master.gain.cancelScheduledValues(at)
   master.gain.setTargetAtTime(muted?0:1,at,.009)
  }
 }
 function reset(){
  for(const player of active)stop(player)
  active.clear();movingSounds.clear();currentShot=undefined;events=[];next=0;lastClock=undefined;rate=1
 }
 function setPaused(value){
  const v=Boolean(value)
  if(paused===v)return
  paused=v
  if(!context)return
  if(v){
   if(birdTimer!==undefined){platform.clearTimeout(birdTimer);birdTimer=undefined}
   context.suspend().catch(()=>{})
  }else{
   context.resume().catch(()=>{})
   if(!ambience||fieldDirty)field()
   scheduleBird()
  }
 }
 function cue(kind,options={}){
  if(!context||paused)return
  voice(interfaceCue(kind,options),now())
 }
 function update(shot,clock,playbackRate=1){
  if(!context||paused||!shot||!Number.isFinite(clock))return
  const speed=clamp(playbackRate,1,4),at=now()
  if(shot!==currentShot||lastClock!==undefined&&clock<lastClock-.08){
   for(const player of movingSounds.keys())stop(player)
   movingSounds.clear();currentShot=shot;events=shotAudioScore(shot);next=0;lastClock=undefined
  }
  for(const [player,end] of movingSounds){
   if(clock>end+.08){stop(player);movingSounds.delete(player)}
   else if(speed!==rate)player.playbackRate.setValueAtTime(speed,at)
  }
  rate=speed
  const span=clock-(lastClock??clock)
  while(next<events.length&&events[next].at<=clock+.018*speed){
   // The swing can be scheduled ahead, but the transient waits for the frame
   // which actually presents the fitted club against the ball.
   if(events[next].kind==='strike'&&clock<0)break
   const e=events[next++],late=clock-e.at
   if(e.kind==='roll'||e.kind==='flight'){
    if(late<e.length-.003){
     const source=voice(e,at+Math.max(0,-late/speed),Math.max(0,late),speed)
     if(source)movingSounds.set(source,e.at+e.length)
    }
   }else{
    // A throttled tab should resume at the new lie instead of firing a backlog of old strikes.
    if(late>Math.max(.13,.11*speed)&&span>.22)continue
    const offset=e.kind==='swing'?Math.max(0,late):0
    voice(e,at+Math.max(0,-late/speed),offset)
   }
  }
  lastClock=clock
 }
 return {unlock,setMuted,setPaused,setWeather,setHeading,reset,cue,update}
}
