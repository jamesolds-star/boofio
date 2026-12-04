// Source files contain complete loop phrases. Web Audio repeats decoded PCM without a media-element restart.
export const TRACKS = Object.freeze({
  menu:    {file:'menu.mp3',    seconds:60,          bpm:120, gain:.43},
  fairway: {file:'fairway.mp3', seconds:88,          bpm:120, gain:.29},
  green:   {file:'green.mp3',   seconds:44.11990930, bpm:87,  gain:.33}
})

const DUCK_GAIN=.25
const REPLAY_GAIN=.62
function glide(parameter,target,when,seconds) {
  parameter.setTargetAtTime(target,when,seconds)
}

export function createEstateScore(platform=globalThis) {
  let context,bed,voiceBus,speakers
  let volume=.75,scene='fairway',muted=false,visible=true,replay=false,disposed=false
  let current,requestId=0,loading='',lastFailure=-Infinity
  const voices=new Set(),players=new Set(),buffers=new Map()

  function mix() {
    if(!context)return
    const now=context.currentTime
    glide(bed.gain,TRACKS[scene].gain*(replay?REPLAY_GAIN:1),now,.14)
    glide(voiceBus.gain,voices.size?DUCK_GAIN:1,now,voices.size ? .023 : .23)
    glide(speakers.gain,visible&&!muted?volume/.75:0,now,.012)
  }

  function decoded(name) {
    if(buffers.has(name))return buffers.get(name)
    const url=new URL('./'+TRACKS[name].file,import.meta.url)
    const promise=platform.fetch(url).then(response=>{
      if(!response.ok)throw Error('Missing music '+name)
      return response.arrayBuffer()
    }).then(bytes=>context.decodeAudioData(bytes))
    buffers.set(name,promise)
    promise.catch(()=>{if(buffers.get(name)===promise)buffers.delete(name)})
    // Limit retained decoded PCM to two tracks. Playing nodes retain their own buffers.
    if(buffers.size>2)buffers.delete(buffers.keys().next().value)
    return promise
  }

  async function select() {
    if(!context||context.state!=='running'||muted||!visible||disposed||current?.name===scene||loading===scene)return
    const id=++requestId,name=scene
    loading=name
    try{
      const buffer=await decoded(name)
      if(id!==requestId||disposed||muted||!visible||scene!==name||context.state!=='running')return
      const now=context.currentTime,out=current
      // A change starts on the next beat of the outgoing music. The decay overlaps its new downbeat.
      const beat=out?60/TRACKS[out.name].bpm:0
      const start=out?out.start+Math.ceil((now+.025-out.start)/beat)*beat:now+.018
      const node=context.createBufferSource(),level=context.createGain()
      node.buffer=buffer;node.loop=true
      node.loopEnd=Math.min(TRACKS[name].seconds,buffer.duration)
      node.connect(level);level.connect(bed)
      level.gain.value=0
      const fade=out ? .43 : .27
      level.gain.setValueAtTime(0,start);level.gain.linearRampToValueAtTime(1,start+fade)
      const next={name,node,level,start}
      players.add(next)
      node.onended=()=>{players.delete(next);node.disconnect();level.disconnect()}
      node.start(start);current=next
      if(out){
        const old=out.level.gain
        // A quick reversal may arrive while this source is still fading in.
        if(typeof old.cancelAndHoldAtTime==='function')old.cancelAndHoldAtTime(start)
        else {const v=Math.max(0,Math.min(1,(start-out.start)/.43));old.cancelScheduledValues(start);old.setValueAtTime(v,start)}
        old.linearRampToValueAtTime(0,start+fade)
        out.node.stop(start+fade+.01)
      }
    }catch {if(id===requestId)lastFailure=Date.now()}
    finally{if(id===requestId)loading=''}
  }

  async function unlock() {
    if(disposed||muted||!visible)return false
    try{
      if(!context){
        const Engine=platform.AudioContext||platform.webkitAudioContext
        if(!Engine)return false
        context=new Engine({sampleRate:32000,latencyHint:'playback'})
        bed=context.createGain();voiceBus=context.createGain();speakers=context.createGain()
        bed.connect(voiceBus);voiceBus.connect(speakers);speakers.connect(context.destination)
        bed.gain.value=TRACKS[scene].gain*(replay?REPLAY_GAIN:1)
        voiceBus.gain.value=voices.size?DUCK_GAIN:1;speakers.gain.value=visible&&!muted?volume/.75:0
      }
      if(context.state!=='running')await context.resume()
      if(!visible||muted||disposed)return false
      if(Date.now()-lastFailure>2000)void select()
      return context.state==='running'
    }catch{return false}
  }

  function setScene(name,isReplay=false) {
    if(!Object.hasOwn(TRACKS,name)||disposed)return
    if(name===scene&&isReplay===replay)return
    if(name!==scene){scene=name;requestId++;loading='';lastFailure=-Infinity}
    replay=isReplay;mix();void select()
  }
  function setMuted(value) {
    value=!!value
    if(muted===value)return
    muted=value;requestId++;loading='';mix()
    if(!muted)void select()
  }
  function setVisible(value) {
    value=!!value
    if(visible===value)return
    visible=value;requestId++;loading=''
    if(!visible)voices.clear()
    mix()
    if(!context)return
    if(!visible){context.suspend().then(()=>{if(visible&&!muted&&!disposed)void unlock()}).catch(()=>{});return}
    if(!muted)void unlock()
  }
  function setVolume(value) {
    if(!Number.isFinite(value))return
    volume=Math.min(1,Math.max(0,value));mix()
  }
  function setSpeech(token,audible) {
    if(!token)return
    if(audible){if(voices.has(token))return;voices.add(token)}
    else if(!voices.delete(token))return
    mix()
  }
  function destroy(){
    disposed=true;requestId++;loading='';voices.clear();buffers.clear()
    for(const player of players)try{player.node.stop()}catch{}
    current=null
    if(context)void context.close().catch(()=>{})
  }
  return {unlock,setScene,setMuted,setVisible,setVolume,setSpeech,destroy}
}
