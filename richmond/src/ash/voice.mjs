import {RECORDINGS,CLIP_MS} from './recordings.mjs'
import {CUES} from './bank.mjs'

const preferenceKey='puttputtgive.ash.voice-mode.v2'
const legacyPreferenceKey='puttputtgive.ash.voice-mode.v1'
const volumeKey='puttputtgive.ash.voice-volume.v1'
const validModes=new Set(['preview','recorded','off'])
const audition=CUES.find(cue=>cue.id==='TEE-002')??CUES[0]
const cueText=cue=>typeof cue?.text==='string'?cue.text.trim():typeof cue?.line==='string'?cue.line.trim():''
const printable=id=>typeof id==='string'&&id.length>0

function recordedPath(clips,id){
 if(!printable(id)||!Object.hasOwn(clips,id))return null
 const path=clips[id]
 return typeof path==='string'&&/^assets\/ash\/[A-Za-z0-9_.-]+\.(wav|mp3|ogg|m4a)$/i.test(path)?path:null
}
function systemVoice(synth){
 let voices
 try{voices=synth?.getVoices?.()??[]}catch{return null}
 // Use the player's Australian system voice when installed, otherwise an English voice or device default.
 const english=voices.filter(v=>/^en(?:[-_]|$)/i.test(v.lang))
 const order=v=>(/^en[-_]AU$/i.test(v.lang)?8:0)+(v.localService?4:0)+(v.default?1:0)
 return english.sort((a,b)=>order(b)-order(a))[0]??null
}

export function createAshVoice({platform=globalThis,recordings=RECORDINGS,durations=CLIP_MS,bindSettings=true}={}){
 const doc=platform.document,synth=platform.speechSynthesis,Utterance=platform.SpeechSynthesisUtterance
 const recordedIds=Object.keys(recordings).filter(id=>recordedPath(recordings,id))
 const defaultMode=recordedIds.length?'recorded':'preview'
 let mode=defaultMode,volume=1,muted=false,paused=false,destroyed=false,active=null,unavailableUntil=0
 let selected=systemVoice(synth),hint='',media=null
 const failedRecordings=new Map(),listeners=[]
 const element=id=>bindSettings?doc?.getElementById?.(id):null
 const selector=element('ash-voice-mode'),button=element('ash-voice-preview'),note=element('ash-voice-status')
 const slider=element('ash-voice-volume'),level=element('ash-volume-level')
 try{
  const savedVolume=platform.localStorage?.getItem(volumeKey)
  if(savedVolume!=null&&savedVolume.trim()!==''&&Number.isFinite(+savedVolume))volume=Math.min(1,Math.max(0,+savedVolume))
  const stored=platform.localStorage?.getItem(preferenceKey)
  if(validModes.has(stored))mode=stored
  else {
   const legacy=platform.localStorage?.getItem(legacyPreferenceKey)
   // The former preview was the only audible source. Explicit choices in this release take precedence.
   if(validModes.has(legacy))mode=legacy==='preview'&&recordedIds.length?'recorded':legacy
  }
 }catch{}
 const now=()=>platform.performance?.now?.()??Date.now()
 function notifyMix(run,audible){
  // Only actual transport starts duck the music. The same token releases it on every exit.
  if(!doc?.dispatchEvent||typeof platform.CustomEvent!=='function')return
  doc.dispatchEvent(new platform.CustomEvent('ppg:ash-voice',{detail:{token:run.mixToken,id:run.id,audible}}))
 }
 const speechAvailable=()=>!!synth&&typeof synth.speak==='function'&&typeof Utterance==='function'
 function listen(target,type,callback,options){
  if(!target?.addEventListener)return
  target.addEventListener(type,callback,options)
  listeners.push(()=>target.removeEventListener(type,callback,options))
 }
 function refreshSettings(){
  if(selector&&selector.value!==mode)selector.value=mode
  if(slider){
   const percent=String(Math.round(volume*100));if(slider.value!==percent)slider.value=percent
   slider.setAttribute('aria-valuetext',volume?percent+'%':'Muted')
   if(level)level.textContent=percent+'%'
  }
  if(note){
   const normal=mode==='off'?'Ash commentary is off.':mode==='recorded'?(recordedIds.length?
    recordedIds.length+' recorded '+(recordedIds.length===1?'line':'lines')+' installed.':'No Ash recordings are installed.'):
    speechAvailable()?'Your browser reads Ash’s lines with a system voice.':'Voice preview is unavailable in this browser.'
   note.textContent=hint||normal
  }
  if(button){
   const testing=!!active?.audition
   button.textContent=testing?'Stop test':'Test voice'
   button.disabled=!testing&&(muted||!volume||mode==='off'||(mode==='recorded'?!recordedIds.length:!speechAvailable()))
   button.setAttribute('aria-label',testing?'Stop Ash voice test':'Test Ash commentary voice')
  }
 }
 function usable(cue,isAudition=false){
  if(!cue||destroyed||muted||!volume||doc?.hidden||mode==='off'||(paused&&!isAudition))return false
  if(mode==='recorded')return typeof platform.Audio==='function'&&!!recordedPath(recordings,cue.id)&&
   (isAudition||now()>=(failedRecordings.get(cue.id)??0))
  return speechAvailable()&&!!cueText(cue)&&(isAudition||now()>=unavailableUntil)
 }
 function stop(){active?.finish(false)}
 function setMode(value){
  if(!validModes.has(value)||mode===value)return
  stop();mode=value;hint='';unavailableUntil=0;failedRecordings.clear()
  try{platform.localStorage?.setItem(preferenceKey,value)}catch{}
  refreshSettings()
 }
 function setVolume(value){
  if(!Number.isFinite(value))return
  const next=Math.min(1,Math.max(0,value))
  if(next===volume)return
  volume=next
  if(!volume)stop()
  else if(active?.transport)active.transport.volume=volume
  try{platform.localStorage?.setItem(volumeKey,String(volume))}catch{}
  refreshSettings()
 }
 function setMuted(value){
  const next=Boolean(value)
  if(next===muted)return
  muted=next;hint='';if(muted)stop()
  refreshSettings()
 }
 function setPaused(value){
  const next=Boolean(value)
  if(next===paused)return
  paused=next
  // Leaving the paused settings screen also ends any explicit audition.
  if(paused||active?.audition)stop()
 }
 function playOne(cue,{signal,onStart}={},isAudition=false){
  if(signal?.aborted||active||!usable(cue,isAudition))return Promise.resolve(false)
  if(mode==='preview'&&(synth.speaking||synth.pending))return Promise.resolve(false)
  const sourceMode=mode
  return new Promise(resolve=>{
   let timer,clean=()=>{},transport,completed=false
   const run={audition:isAudition,started:false,ducked:false,id:cue.id,sourceMode,finish,mixToken:Symbol('ash')}
   active=run
   const abort=()=>finish(false)
   function setTimer(ms,callback){
    platform.clearTimeout(timer);timer=platform.setTimeout(callback,ms)
   }
   function finish(ok){
    if(completed)return
    completed=true
    const success=!!ok&&run.started&&!signal?.aborted&&!muted&&volume>0&&!doc?.hidden
    platform.clearTimeout(timer);signal?.removeEventListener('abort',abort)
    if(active===run)active=null
    // Clear handlers before stop/cancel. Engines may synchronously dispatch end or abort.
    clean(success)
    if(run.ducked)notifyMix(run,false)
    refreshSettings()
    resolve(success)
   }
   function failure(message,blocked=false){
    if(completed)return
    if(sourceMode==='recorded')failedRecordings.set(cue.id,now()+(blocked?1200:30000))
    else unavailableUntil=now()+(blocked?1200:12000)
    if(isAudition)hint=message
    finish(false)
   }
   function didStart(timeout){
    if(completed||signal?.aborted||muted||!volume||doc?.hidden||paused&&!isAudition){finish(false);return}
    if(run.started)return
    run.started=true
    setTimer(timeout,()=>failure('Playback stopped before the line finished.'))
    refreshSettings()
    try{onStart?.()}catch{finish(false)}
    // A delayed native start may be rejected synchronously by the director.
    if(!completed){run.ducked=true;notifyMix(run,true)}
   }
   signal?.addEventListener('abort',abort,{once:true})
   setTimer(5000,()=>failure(sourceMode==='recorded'?'The recorded clip could not start.':'Your browser could not start a system voice.'))
   refreshSettings()
   try{
    if(sourceMode==='recorded'){
     const path=recordedPath(recordings,cue.id)
     // One final lookup keeps the standalone packer's logical URL intact. Resolve only on play.
     const src=new URL('../../'+path,import.meta.url).href
     // WebKit grants continued playback to the media element the user unlocked.
     // Retain that element when switching sources so later hole commentary can speak.
     const player=media??(media=new platform.Audio())
     const ownsSource=()=>!player.currentSrc||player.currentSrc===src
     transport=player
     clean=success=>{
      player.onplaying=player.onended=player.onerror=player.onabort=player.onpause=null
      if(!success)try{player.pause()}catch{}
     }
     player.preload='auto';player.volume=volume
     player.onplaying=()=>{
      if(ownsSource()&&!player.paused)didStart(Number.isFinite(player.duration)&&player.duration>0?
       Math.max(5000,(player.duration+4)*1000):60000)
     }
     player.onended=()=>{if(ownsSource()&&player.ended)finish(true)}
     player.onpause=()=>{if(ownsSource()&&player.paused&&!player.ended&&run.started)finish(false)}
     // Loading a new URL may deliver abort/emptied for the previous URL. The watchdog
     // covers a failed new load; only an explicit current media error aborts this run.
     player.onabort=()=>{if(ownsSource()&&player.error?.code===1)abort()}
     player.onerror=()=>{if(ownsSource())failure('This Ash recording could not be played.')}
     player.src=src
     const p=player.play()
     p?.catch?.(err=>failure(err?.name==='NotAllowedError'?'Press Test voice to allow audio.':'This Ash recording could not be played.',err?.name==='NotAllowedError'))
    }else{
     const text=cueText(cue),utterance=new Utterance(text)
     transport=utterance
     if(selected){utterance.voice=selected;utterance.lang=selected.lang}
     else utterance.lang='en-AU'
     utterance.rate=.98;utterance.pitch=.94;utterance.volume=volume
     clean=success=>{
      utterance.onstart=utterance.onend=utterance.onerror=null
      if(!success)try{synth.cancel()}catch{}
     }
     utterance.onstart=()=>didStart(Math.max(12000,Math.min(180000,5000+text.length*180)))
     utterance.onend=()=>finish(true)
     utterance.onerror=e=>failure(e?.error==='not-allowed'?'Press Test voice to allow speech.':'Your browser could not play a system voice.',e?.error==='not-allowed')
     synth.speak(utterance)
    }
    // Chromium/Safari retain event callbacks inconsistently when a native utterance is garbage-collected.
    run.transport=transport
   }catch{failure(sourceMode==='recorded'?'This Ash recording could not be played.':'System speech is unavailable.')}
  })
 }
 function updateVoices(){selected=systemVoice(synth);unavailableUntil=0;hint='';refreshSettings()}
 listen(synth,'voiceschanged',updateVoices)
 for(const type of ['pointerdown','touchstart','keydown']){
  listen(doc,type,event=>{
   // Leave the audition running until the test button handles its own Stop click.
   if(active?.audition&&button?.contains?.(event.target)&&(type!=='keydown'||['Enter',' '].includes(event.key)))return
   stop()
  },{capture:true,passive:true})
 }
 listen(doc,'visibilitychange',()=>{if(doc.hidden)stop()})
 listen(platform,'pagehide',stop)
 listen(slider,'input',()=>setVolume(Number(slider.value)/100))
 listen(selector,'change',()=>setMode(selector.value))
 listen(button,'click',()=>{
  if(active?.audition){stop();return}
  stop();hint=''
  const cue=mode==='recorded'?{id:recordedPath(recordings,audition.id)?audition.id:recordedIds[0]}:audition
  void playOne(cue,{},true)
 })
 refreshSettings()
 return {
  get mode(){return mode},
  get volume(){return volume},
  canPlay:cue=>usable(cue),
  lengthMs:cue=>mode==='recorded'&&durations[cue?.id]>0?durations[cue.id]:undefined,
  play:(cue,options)=>playOne(cue,options),
  stop,setMuted,setPaused,setMode,setVolume,
  destroy(){if(destroyed)return;destroyed=true;stop();if(media){media.removeAttribute?.('src');media.load?.();media=null}listeners.splice(0).forEach(remove=>remove())}
 }
}
