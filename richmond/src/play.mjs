import '../../estate/music/install.mjs'
import {installEstateHud} from '../../estate/ui/hud.mjs'
import {mountScout} from './scout.mjs'
import {cupCard} from './cup.mjs'
import {createCupPlayback} from './cup-playback.mjs'
import {createReplayControls} from './replay-controls.mjs'
import { equippedGardenStage, initCareer, startCareerRound, challengeWeather } from './round-career.mjs'
import {tee,pin,hole,zone,distance,bearing,height,centre,clamp,clubs,simulate,ballAt,readLie,putterForDistance} from './course.mjs'
import {getCourseWeather,previewWeather} from './weather.mjs'
import {chargeSeconds,lockHoldSeconds,shapingSeconds,strikeDelay,puttLockSeconds,windupSeconds,secondTapSeconds,shapeSegment,flightBands,shiftRisk,headingShift} from './stroke-timing.mjs'
import {switchPad,nextPuttRange,enteredStickStep,lockSpin,accumulateShape,shapeArrow} from './shot-controls.mjs'
import {createControllerBridge,standardSnapshot,handlePausePad,enablePauseKeys} from './controller-bridge.mjs'
import {halfWedge,canTapIn,tapInStroke} from './short-game.mjs'
import {createCourseAudio} from './audio.mjs'
import {createAshDirector} from './ash/director.mjs'
import {createAshVoice} from './ash/voice.mjs'
import {createAshGameBridge} from './ash/game-bridge.mjs'
import {courseFeatures,bunkers} from './real-course.mjs'
import {renderStrokeEntry} from './stroke-card.mjs'
import {makeRadar} from './radar.mjs'
import {physicalRadius} from './strike-presentation.mjs'
import {reactionPhase,scoreReaction} from '../../animation/boofio-reaction.mjs'
import {browserRenderer,swingPose} from './scene.mjs'
import {chartMeasure,chartBase,paintChart,paintProfile} from './chart.mjs'

const q=id=>document.getElementById(id)
mountScout(q('scout-seven'))
const select=q('club'), slider=q('aim'), button=q('swing'), chart=q('chart')
const profile=q('profile'), profileContext=profile.getContext('2d')
const trailToggle=q('flight-trail')
try{trailToggle.checked=localStorage.getItem('caddie-club.trail')!=='off'}catch{}
trailToggle.onchange=()=>{try{localStorage.setItem('caddie-club.trail',trailToggle.checked?'on':'off')}catch{}}

const markers=Array.from(q('shape-bands').children), held=new Set(), bases={}
const courseLocation={latitude:hole.teeLatitude,longitude:hole.teeLongitude,northBearingDeg:hole.bearingDegrees,timeZone:'Europe/London'}
const rad=Math.PI/180, drawRadar=makeRadar(q('mini-hole'))
const clubCodes=['1W','5I','7I','SW','PT']
const bagToggle=q('bag-toggle'),clubCard=q('estate-club')
function showBag(open){
 clubCard.classList.toggle('bag-open',open)
 bagToggle.setAttribute('aria-expanded',String(open))
 bagToggle.setAttribute('aria-label',open?'Close club bag':'Open club bag')
}
bagToggle.onclick=()=>showBag(!clubCard.classList.contains('bag-open'))
document.addEventListener('pointerdown',event=>{
 if(clubCard.classList.contains('bag-open')&&!clubCard.contains(event.target))showBag(false)
})
const rail=clubs.map((club,index)=>{
 const item=document.createElement('button')
 item.type='button';item.textContent=clubCodes[index];item.setAttribute('aria-label',club.name)
 item.onclick=()=>{chooseClub(index);showBag(false);button.focus({preventScroll:true})}
 q('club-rail').append(item)
 return item
})
const estateHud=installEstateHud({choose:chooseClub,current:()=>Number(select.value),focus:()=>button.focus({preventScroll:true})})
// The estate shot strip drives the same preset used by the Richmond yardage book.
const curvePreset=q('curve-preset'), shapeSelect=q('shape')
curvePreset.onclick=()=>{
 if(shapeSelect.disabled)return
 shapeSelect.selectedIndex=(shapeSelect.selectedIndex+1)%shapeSelect.options.length
 shapeSelect.dispatchEvent(new Event('change',{bubbles:true}))
 button.focus({preventScroll:true})
}
let controllerHints=false
function useKeyboardHints(){controllerHints=false}
document.addEventListener('keydown',useKeyboardHints)
document.addEventListener('pointerdown',useKeyboardHints)
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
const idleBall=p=>({...p,y:height(p.x,p.z)+physicalRadius})
const aimable=()=>playing.phase==='ready'&&pausedAt===null
const clubIndex=()=>Number(select.value)
function activeClub(){
 const club=clubs[clubIndex()]
 if(club.name==='Putter')return putterForDistance(club,distance(playing.address),q('putt-range').value)
 return club.name==='Wedge'&&playing.halfWedge?halfWedge(club):club
}
const atAngle=(p,a,d)=>({x:p.x+Math.sin(a)*d,z:p.z+Math.cos(a)*d})
const degreesLabel=n=>(n>0?'+':'')+n.toFixed(1)
let playing,shot,renderer,lastPlayFrame,artReady=false,weatherReady=false,serial=0
let mode='hole',previous=0,profileKey='',fade,touchAxis=0,oldPad=[],historyN=0
let guideKey='',guideData,lastMapFrame
let touchLift=0,estimateKey='', estimateChanged=0, estimateDone=false
let pausedAt=null,pausedSeconds=0,stickStep=0,padX=0,padY=0,controlZoom=1
const touchDirections=new Map()
const courseAudio=createCourseAudio()
const ashVoice=createAshVoice()
const ashDirector=createAshDirector({player:ashVoice})
let ashFocused=true, ashReplay=false, ashSpectator=null, armedFinish=null, pendingDaily=null, shotTargetMark=null, assistedTap=false
const greenPoints=courseFeatures.find(f=>f.osmId==='w793278544')?.points
function ashVenue(){
 if(document.hidden||!ashFocused)return 'silent'
 if(ashReplay){
  const view=q('course').dataset
  return ashSpectator && ashSpectator.rivalId===view.replayRival && ashSpectator.index===view.replayStroke &&
   ['done','settle'].includes(view.replayPhase)?'rival':'silent'
 }
 if(careerUI?.isOpen)return 'clubhouse'
 return pausedAt===null?'course':'silent'
}
const ashBridge=createAshGameBridge({director:ashDirector,voice:ashVoice,venue:ashVenue})
let muted=false
try{muted=localStorage.getItem('caddie-club.sound')==='off'}catch{}
function applySoundPreference(){
 courseAudio.setMuted(muted)
 ashVoice.setMuted(muted)
 if(muted)ashDirector.suspend()
 q('sound').setAttribute('aria-pressed',String(!muted))
 q('sound').title=muted?'Turn course sound on':'Mute course sound'
 text('sound-label',muted?'Sound off':'Sound on')
}
applySoundPreference()
function unlockCourseAudio(){if(!muted)courseAudio.unlock()}
document.addEventListener('pointerdown',unlockCourseAudio,{once:true})
document.addEventListener('keydown',unlockCourseAudio,{once:true})
q('sound').onclick=()=>{
 muted=!muted
 applySoundPreference()
 unlockCourseAudio()
 try{localStorage.setItem('caddie-club.sound',muted?'off':'on')}catch{}
}
function syncAudioPause(){
 courseAudio.setPaused(pausedAt!==null || document.hidden)
 ashBridge.sync()
}
window.addEventListener('blur',()=>{ashFocused=false;pendingDaily=null;ashBridge.sync()})
window.addEventListener('focus',()=>{ashFocused=true;ashBridge.sync()})
window.addEventListener('pagehide',()=>{ashFocused=false;ashBridge.sync()})
window.addEventListener('pageshow',()=>{ashFocused=true;ashBridge.sync()})
document.addEventListener('keydown',()=>ashBridge.input(),true)
document.addEventListener('pointerdown',()=>ashBridge.input(),true)
q('practice-finish').addEventListener('change',e=>{
 armedFinish=['acapulco-gold','diamond-dust'].includes(e.target.value)?e.target.value:null
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pendingDaily=null;syncAudioPause()})
function gameTime(raw=performance.now()/1000){return (pausedAt??raw)-pausedSeconds}
function pauseGame(){
 if(!playing)return
 const t=performance.now()/1000
 if(pausedAt===null){captureShape(gameTime(t));pausedAt=t;held.clear();touchDirections.clear();touchAxis=touchLift=padX=padY=0;playing.fast=false}
 else {pausedSeconds+=t-pausedAt;pausedAt=null;previous=gameTime(t)}
 syncAudioPause()
 q('pause-layer').hidden=pausedAt===null;q('pause').setAttribute('aria-pressed',String(pausedAt!==null))
 if(pausedAt!==null){
  q('pause-layer').showModal()
  q('resume').focus()
 }else{
  q('pause-layer').close()
  const focusTarget=button.disabled?q('course'):button
  focusTarget.focus({preventScroll:true})
 }
}
q('pause').onclick=q('resume').onclick=pauseGame
q('pause-layer').oncancel=ev=>{ev.preventDefault();if(careerUI?.isOpen){careerUI.close();q('open-bud-club').focus()}else if(pausedAt!==null)pauseGame()}
q('aim-left').onclick=()=>{shiftAim(Number(slider.value)-1.25);button.focus({preventScroll:true})}
q('aim-right').onclick=()=>{shiftAim(Number(slider.value)+1.25);button.focus({preventScroll:true})}
clubs.forEach((club,index)=>select.add(new Option(club.name+(club.name==='Putter'?'':' · '+club.range+' m'),String(index))))
function text(id,value){const el=q(id);if(el.textContent!==value)el.textContent=value}
function inform(value){text('notification',value);q('notification').hidden=!value}
function setMode(next){
 mode=next
 if(!bases[next]){
  const base=document.createElement('canvas');base.width=chart.width;base.height=chart.height
  chartBase(base,next);bases[next]=base
 }
 q('hole-tab').setAttribute('aria-pressed',String(next==='hole'))
 q('green-tab').setAttribute('aria-pressed',String(next==='green'))
 text('map-title',next==='green'?'Green read':'Hole map')
 text('terrain-note',next==='green'?'Arrows point downhill · Tap to read a putt':'2 m contours · Tap to set a target')
}
function setAim(target){
 playing.aimPoint={x:target.x,z:target.z}
 playing.aim=bearing(playing.address,target);slider.value=playing.aim/rad
 courseAudio.setHeading(playing.aim)
 text('aim-value',Math.round(playing.aim/rad)+'°')
}
function shiftAim(degrees){
 if(aimable())setAim(atAngle(playing.address,clamp(degrees,-180,180)*rad,Math.max(1,distance(playing.address,playing.aimPoint))))
}
function showWeather(w){
 courseAudio.setWeather(w)
 text('wx-title',w.condition);text('wx-source',w.stampLabel)
 text('wx-temp',w.temperatureC.toFixed(1)+' °C')
 text('wind',w.windFromCompass+' · '+Math.round(w.windSpeed*3.6)+' km/h')
 q('wind').title='Gusts to '+Math.round(w.windGust*3.6)+' km/h'
 text('wx-rain',w.rainMmH.toLocaleString('en-GB',{maximumFractionDigits:2})+' mm/h')
 text('wx-turf',w.wetness<.13?'Dry':w.wetness<.42?'Damp':w.wetness<.77?'Wet':'Saturated')
 text('wind-short',Math.round(w.windSpeed*3.6)+' km/h')
}
let careerUI, journal, activeChallenge=null
const careerReady=initCareer(challenge=>restart(challenge)).then(c=>{careerUI=c.ui;return c}).catch(error=>{
 q('open-bud-club').textContent='Clubhouse storage unavailable'
 console.info(error.message)
 return null
})
const replayControls=createReplayControls({
 onWatch:(id,index,source,playThrough)=>{clearSpectator();void playback.watch(id,index,source,playThrough)},
 onStep:delta=>{clearSpectator();playback.step(delta)},
 onExit:()=>playback.exit()
})
const playback=createCupPlayback({
 canvas:q('course'),controls:replayControls,getRenderer:()=>renderer,
 freezePlayer:freezeForReplay,audio:createCourseAudio(),isMuted:()=>muted,showTrail:()=>trailToggle.checked
})
document.addEventListener('visibilitychange',()=>playback.visibility())
const cup=cupCard(q('cup-status'),q('cup-board'),match=>playback.setMatch(match))

function clearSpectator(){
 ashSpectator=null
 ashBridge.sync()
}
function freezeForReplay(){
 ashReplay=true;clearSpectator();ashDirector.forgetCallbacks()
 const dialog=q('pause-layer'),wasOpen=dialog.open
 const alreadyPaused=pausedAt!==null
 if(!alreadyPaused)pausedAt=performance.now()/1000
 if(wasOpen){dialog.close();dialog.hidden=true}
 held.clear();touchDirections.clear();touchAxis=touchLift=padX=padY=0
 coursePad.reset();syncAudioPause()
 return ()=>{
  if(!alreadyPaused){
   const time=performance.now()/1000
   pausedSeconds+=time-pausedAt
   pausedAt=null
   previous=gameTime(time)
  }else if(wasOpen){
   dialog.hidden=false
   dialog.showModal()
  }
  ashReplay=false;clearSpectator();coursePad.reset();syncAudioPause()
  if(lastPlayFrame && artReady)renderer?.(lastPlayFrame)
 }
}
const puttingPreference=q('putting-style')
try {if(localStorage.getItem('ppg-putting-style')==='classic')puttingPreference.value='classic'} catch {}
puttingPreference.onchange=()=>{try {localStorage.setItem('ppg-putting-style',puttingPreference.value)}catch {}}
q('play-cup').onclick=()=>restart(null,true)
function restart(challenge=null,isCup=false){
 cup.reset(isCup===true)
 activeChallenge=challenge?.conditions?challenge:null
 journal=startCareerRound(careerReady,activeChallenge)
 document.body.classList.remove('has-score')
 q('round-result').hidden=true
 q('round-payout').textContent=''

 if(q('pause-layer').open)q('pause-layer').close()
 const id=++serial, selection=q('conditions').value, ball=idleBall(tee)
 armedFinish=null;pendingDaily=null;shotTargetMark=null;assistedTap=false;ashSpectator=null
 ashBridge.reset(id,{holeId:'richmond-princes-8',par:hole.par,playerId:'player',playerName:'Boofio',
  isCup:isCup===true,weatherMode:activeChallenge?'daily':selection,practice:false})
 pausedAt=null;pausedSeconds=0;controlZoom=1;stickStep=0;oldPad=[];q('pause-layer').hidden=true;q('pause').setAttribute('aria-pressed','false');touchDirections.clear()
 courseAudio.reset();syncAudioPause()
 q('stroke-list').replaceChildren();q('score-empty').hidden=false
 playing={phase:'ready',putting:puttingPreference.value,halfWedge:false,ball,address:ball,power:0,stroke:1,history:[],time:performance.now()/1000,
  scan:0,overhead:false,bands:[0,0,0],heights:[0,0,0],shift:0,weather:previewWeather(courseLocation,selection==='live'?'dry':selection)}
 weatherReady=false;shot=undefined;fade=undefined;touchAxis=touchLift=0;held.clear();button.disabled=true
 q('transition').style.opacity='0'
 select.value='0';q('putt-range').value='auto';q('spin').value='standard';q('shape').value='0'
 setAim({x:centre(216),z:216});inform('');profileKey='';estimateKey=''
 if(selection==='live'){
  text('wx-title','Checking Richmond Park…');text('wx-source','Looking up conditions at the tee')
  for(const name of ['wx-temp','wind','wx-rain','wx-turf','wind-short'])text(name,'—')
 }
 getCourseWeather(courseLocation,{mode:activeChallenge?'dry':selection,timeoutMs:6000}).then(w=>{
  if(id!==serial)return
  playing.weather=activeChallenge?challengeWeather(w,activeChallenge,hole.bearingDegrees):w;weatherReady=true;showWeather(playing.weather);cup.start(playing.weather,'richmond-'+new Date().toISOString().slice(0,10),playing.putting)
 }).catch(()=>{
  if(id!==serial)return
  playing.weather=previewWeather(courseLocation,'fallback');weatherReady=true;showWeather(playing.weather);cup.start(playing.weather,'richmond-'+new Date().toISOString().slice(0,10),playing.putting)
 })
 setMode('hole')
}
const veilSwitch=.48, resultFadeSeconds=.42
function veil(callback,duration=.55){
 if(reducedMotion){callback();return}
 fade={time:gameTime(),duration,callback,changed:false}
}
function stepVeil(now){
 if(!fade)return
 const f=fade,t=clamp((now-f.time)/f.duration)
 if(!f.changed&&t>=veilSwitch){f.changed=true;f.callback()}
 const k=t<veilSwitch?t/veilSwitch:(1-t)/(1-veilSwitch)
 q('transition').style.opacity=(.72*k*k*(3-2*k)).toFixed(3)
 if(t>=1)fade=undefined
}
function scan(){
 if(!aimable()||fade)return
 veil(()=>{playing.overhead=false;playing.scan=(playing.scan+1)%3},.24)
}
function overhead(){
 if(!aimable()||fade)return
 veil(()=>{playing.scan=0;controlZoom=1;playing.overhead=!playing.overhead},.24)
}
function chooseClub(index){
 if(!aimable()||playing.scan||playing.overhead)return
 select.value=String(clamp(index,0,clubs.length-1));playing.halfWedge=false
}
select.onchange=()=>{playing.halfWedge=false}
function changeShotType(){
 if(!aimable()||playing.overhead||playing.scan)return
 const club=activeClub()
 if(club.name==='Putter')q('putt-range').value=String(nextPuttRange(club.rangeFeet))
 if(club.name==='Wedge')playing.halfWedge=!playing.halfWedge
}
function rangeDistance(amount){
 const d=distance(playing.address,playing.aimPoint)
 setAim(atAngle(playing.address,playing.aim,clamp(d+amount,1,440)))
}
function zoomMap(amount){controlZoom=clamp(controlZoom+amount,1,4)}
function changeVertical(direction){
 if(!aimable()||fade)return
 if(playing.overhead)zoomMap(-direction*.45)
 else if(playing.scan)rangeDistance(-direction*Math.max(1,distance(playing.address,playing.aimPoint)*.06))
 else chooseClub(clubIndex()+direction)
}
q('shot-type').onclick=changeShotType
q('nearer').onclick=()=>changeVertical(1)
q('farther').onclick=()=>changeVertical(-1)
q('overhead').onclick=overhead
q('back-input').onclick=()=>action('B')
q('score-clubhouse').onclick=()=>{if(pausedAt===null)pauseGame();if(careerUI)void careerUI.open()};q('score-replay').onclick=()=>restart();q('restart').onclick=()=>restart();q('conditions').onchange=restart;q('scan').onclick=scan
q('hole-tab').onclick=()=>setMode('hole');q('green-tab').onclick=()=>setMode('green')
chart.onclick=ev=>{
 if(playing.phase!=='ready')return
 const box=chart.getBoundingClientRect(),m=chartMeasure(chart.width,chart.height,mode)
 const target=m.world((ev.clientX-box.left)*chart.width/box.width,(ev.clientY-box.top)*chart.height/box.height)
 if(target.x>=m.ext.minX&&target.x<=m.ext.maxX&&target.z>=m.ext.minZ&&target.z<=m.ext.maxZ)setAim(target)
}
slider.oninput=()=>{
 if(playing.phase==='ready')setAim(atAngle(playing.address,Number(slider.value)*rad,Math.max(1,distance(playing.address,playing.aimPoint))))
}
function powerAt(now){
 const t=((now-playing.epoch)/chargeSeconds)%2;return clamp(t<=1?t:2-t)
}
function buildShot(){
 const club=activeClub(),power=playing.power
 return simulate(playing.address,club,playing.aim+playing.shift,power,{shape:Number(q('shape').value),
  shapeBands:flightBands(playing.bands,power),heightBands:flightBands(playing.heights,power),
  spin:club.name==='Putter'?'standard':q('spin').value,putting:playing.putting,weather:playing.weather})
}
function ashSnapshot(){
 const club=activeClub(),address=playing.address,aim=playing.aim,aimPoint=playing.aimPoint
 const read=readLie(address,aim),wind=playing.weather.wind
 const right=wind[0]*Math.cos(aim)-wind[1]*Math.sin(aim)
 const forward=wind[0]*Math.sin(aim)+wind[1]*Math.cos(aim)
 return {strokeId:playing.stroke,stroke:playing.stroke,strokes:playing.stroke,phase:playing.phase,club,
  address,aim,aimPoint,read,windRight:right,windForward:forward,weather:playing.weather,pin,zone,height,centre,
  greenPoints,bunkers,startLie:read.surface,targetSurface:zone(aimPoint.x,aimPoint.z),targetRise:height(aimPoint.x,aimPoint.z)-read.elevation,
  halfWedge:playing.halfWedge,targetMark:shotTargetMark,assistedTap,handedness:q('course').dataset.actor==='Boofio'?'right':undefined}
}
document.addEventListener('ppg:ash-career',e=>{
 const detail=e.detail
 if(!playing||!detail||typeof detail.kind!=='string'||document.hidden||!ashFocused)return
 const kind=detail.kind
 if(ashReplay){
  if(kind!=='career.rivalRest'||!detail.witnessed||!detail.replay)return
  const view=q('course').dataset
  if(detail.rivalId!==view.replayRival||!['done','settle'].includes(view.replayPhase))return
  ashSpectator={rivalId:detail.rivalId,rivalStroke:detail.rivalStroke,index:view.replayStroke}
  ashBridge.present(kind,{...detail,phase:view.replayPhase,strokeId:playing.stroke},'rival')
  return
 }
 if(kind==='career.rivalRest')return
 if(kind==='career.dailyRetry'){
  if(activeChallenge?.day===detail.day&&playing.stroke===1&&ashVenue()==='course')pendingDaily={id:serial,detail}
  return
 }
 const venue=kind==='career.shop'||kind==='career.dailyVisit'?'clubhouse':'course'
 ashBridge.present(kind,{...ashSnapshot(),...detail},venue)
})
function launch(){
 shot=buildShot()
 ashBridge.begin(shot,ashSnapshot())
 playing.phase='swing';playing.fast=false;playing.extraClock=0;playing.history=[];historyN=0;playing.scan=0;playing.overhead=false
}
function action(key='A'){
 if(playback.active||!artReady||!weatherReady||fade)return
 if(pausedAt!==null)return
 const now=gameTime(),putter=clubs[clubIndex()].name==='Putter'
 if(playing.phase==='ready'){
  if(key!=='A')return
  ashBridge.input();assistedTap=false
  if(estimateKey!==rangeKey(activeClub()))shotTargetMark=null
  unlockCourseAudio();playing.scan=0;playing.overhead=false;inform('')
  if(putter&&canTapIn(playing.address)){
   const assisted=tapInStroke(playing.address,activeClub(),playing.weather,playing.putting)
   if(assisted){
    assistedTap=true;shotTargetMark=null;setAim(atAngle(playing.address,assisted.aim,distance(playing.address)))
    playing.power=assisted.power;playing.shift=0;playing.hit=now+puttLockSeconds;launch();return
   }
  }
  playing.phase='charging';playing.epoch=now;playing.power=0
  courseAudio.cue('charge')
 }else if(playing.phase==='charging'){
  if(putter&&key!=='A')return
  playing.power=clamp(powerAt(now),.025,1)
  playing.bands=Array(3).fill(Number(q('shape').value));playing.heights=[0,0,0]
  const threshold=shiftRisk(clubs[clubIndex()].name,zone(playing.address.x,playing.address.z))
  playing.shift=headingShift(playing.power,threshold,Math.random())
  playing.lockedAt=now;playing.lockButton=key;playing.doubled=false
  q('spin').value=putter?'standard':lockSpin(key)
  courseAudio.cue(q('spin').value==='backspin'?'backspin':'lock')
  playing.lastShapeCue=-1
  playing.sampledUntil=0
  if(putter){playing.hit=now+puttLockSeconds;launch()}
  else{
   playing.phase='shaping';playing.shapeAt=now+lockHoldSeconds
   playing.hit=playing.shapeAt+shapingSeconds(playing.power)+strikeDelay
  }
 }else if(!putter&&playing.phase==='shaping'&&key===playing.lockButton&&!playing.doubled&&now-playing.lockedAt<=secondTapSeconds){
  playing.doubled=true;q('spin').value=lockSpin(key,true);courseAudio.cue(q('spin').value)
 }
}
button.onclick=()=>action('A')
const leftKeys=['ArrowLeft','KeyA'], rightKeys=['ArrowRight','KeyD']
const upKeys=['ArrowUp','KeyW'],downKeys=['ArrowDown','KeyS']
const anyHeld=keys=>keys.some(k=>held.has(k))
function captureShape(now){
 if(playing.phase!=='shaping'||pausedAt!==null)return
 const fill=clamp((now-playing.shapeAt)/shapingSeconds(playing.power))*playing.power
 if(fill<=playing.sampledUntil)return
 const x=touchAxis||Number(anyHeld(rightKeys))-Number(anyHeld(leftKeys))||padX
 const y=touchLift||Number(anyHeld(upKeys))-Number(anyHeld(downKeys))||padY
 accumulateShape(playing.bands,playing.heights,playing.sampledUntil,fill,x,y)
 playing.sampledUntil=fill
}
document.addEventListener('keydown',ev=>{
 if(playback.active)return
 if(ev.code==='Escape'||ev.code==='KeyP'){
  if(!ev.repeat){ev.preventDefault();pauseGame()}
  return
 }
 if(pausedAt!==null||ev.target.matches('input,select,textarea')&&aimable())return
 if(ev.code==='Space'){
  if(ev.target.tagName==='BUTTON'&&ev.target!==button)return
  ev.preventDefault();if(playing.phase==='flight'){if(!ev.repeat)playing.fast=true}else if(!ev.repeat)action()
 }else if(ev.code==='KeyB'&&!ev.repeat){ev.preventDefault();if(playing.phase==='flight')playing.fast=true;else action('B')}
 else if([...upKeys,...downKeys,...leftKeys,...rightKeys].includes(ev.code)){
  ev.preventDefault();captureShape(gameTime());held.add(ev.code)
  if(aimable()&&!ev.repeat&&!fade){
   if(leftKeys.includes(ev.code)||rightKeys.includes(ev.code))shiftAim(Number(slider.value)+(leftKeys.includes(ev.code)?-1:1)*1.25)
   else changeVertical(upKeys.includes(ev.code)?-1:1)
  }
 }else if(ev.code==='KeyR'&&!ev.repeat)scan()
 else if(ev.code==='KeyX'&&!ev.repeat)overhead()
 else if(ev.code==='KeyY'&&!ev.repeat)changeShotType()
})
document.addEventListener('keyup',ev=>{if(playback.active)return;captureShape(gameTime());held.delete(ev.code);if(ev.code==='Space'||ev.code==='KeyB')playing.fast=false})
function sumTouches(){
 touchAxis=touchLift=0
 for(const [x,y] of touchDirections.values()){touchAxis+=x;touchLift+=y}
 touchAxis=clamp(touchAxis,-1,1);touchLift=clamp(touchLift,-1,1)
}
window.addEventListener('blur',()=>{captureShape(gameTime());held.clear();touchDirections.clear();touchAxis=touchLift=padX=padY=0;playing.fast=false})
for(const b of q('touch-shape').querySelectorAll('button')){
 b.onpointerdown=e=>{
  e.preventDefault();captureShape(gameTime());b.setPointerCapture(e.pointerId)
  touchDirections.set(e.pointerId,[Number(b.dataset.side||0),Number(b.dataset.lift||0)]);sumTouches()
 }
 b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>{captureShape(gameTime());touchDirections.delete(e.pointerId);sumTouches()}
}
const speedButton=q('fast')
speedButton.onpointerdown=e=>{if(playing.phase==='flight'){e.preventDefault();speedButton.setPointerCapture(e.pointerId);playing.fast=true}}
speedButton.onpointerup=speedButton.onpointercancel=speedButton.onlostpointercapture=()=>{playing.fast=false}
const coursePad=createControllerBridge()
enablePauseKeys(q('pause-layer'),()=>!!careerUI?.isOpen)
window.addEventListener('blur',()=>coursePad.reset())
document.addEventListener('visibilitychange',()=>{if(document.hidden)coursePad.reset()})
window.addEventListener('storage',event=>{
 if(event.key===null || event.key.startsWith('ppg.powerwave.profile.v1/'))coursePad.refresh()
})
window.addEventListener('gamepaddisconnected',()=>coursePad.reset())
function padInput(now){
 const clubUI=careerUI
 const context=clubUI?.isOpen?'career':pausedAt!==null?'pause':playing.phase==='holed'?'result':'play'
 const frame=coursePad.poll(context)
 if(!frame.ready){
  if(oldPad[switchPad.back])playing.fast=false
  oldPad=[];stickStep=0;padX=padY=0
  if(context==='career')clubUI.gamepad(null)
  return
 }
 const axis=frame.axes
 if(frame.pressed.size||Object.values(axis).some(value=>Math.abs(value)>.28)){
  controllerHints=true
  ashBridge.input()
 }
 if(context==='career'){
  padX=padY=stickStep=0;oldPad=[]
  clubUI.gamepad(standardSnapshot(frame))
  return
 }
 if(context==='pause'){
  padX=padY=stickStep=0;oldPad=[]
  handlePausePad(q('pause-layer'),frame,coursePad.menu,performance.now(),pauseGame)
  return
 }
 if(context==='result' && replayControls.resultPad(frame,performance.now()))return
 if(frame.pressed.has('Plus')){pauseGame();return}
 if(frame.pressed.has('A'))action('A')
 if(playing.phase==='flight'&&frame.held.has('B'))playing.fast=true
 else if(frame.pressed.has('B'))action('B')
 if(frame.released.has('B') || (oldPad[switchPad.back]&&!frame.held.has('B')))playing.fast=false
 oldPad[switchPad.back]=frame.held.has('B')
 if(frame.pressed.has('Y'))changeShotType()
 if(frame.pressed.has('X'))overhead()
 if(frame.pressed.has('R'))scan()
 const x=axis.LX,y=axis.LY,dt=clamp(now-previous,0,.1)
 if(aimable()&&!fade){
  const up=frame.pressed.has('Up'),down=frame.pressed.has('Down')
  const step=enteredStickStep(y,stickStep)
  if(up||down)changeVertical(down?1:-1)
  else if(playing.overhead){
   const trigger=frame.value.ZR-frame.value.ZL
   zoomMap((trigger-y)*dt*2)
  }else if(playing.scan&&y)rangeDistance(-y*dt*Math.max(8,distance(playing.address,playing.aimPoint)*.8))
  else if(step&&step!==stickStep)chooseClub(clubIndex()+step)
  if(x)shiftAim(Number(slider.value)+x*46*dt)
  stickStep=step
 }
 const useRight=axis.RX!==0||axis.RY!==0
 padX=useRight?axis.RX:x;padY=-(useRight?axis.RY:y)
}
function scoreName(strokes){
 const s=strokes-hole.par
 return ({'-3':'Albatross','-2':'Eagle','-1':'Birdie','0':'Par','1':'Bogey','2':'Double bogey'})[s]??(s>0?'+'+s:String(s))
}
function finish(){
 const roundAtFinish=serial, ashOutcome=ashSnapshot()
 journal(playing.stroke,shot).then(receipt=>{
  if(receipt && serial===roundAtFinish) {
    q('round-payout').textContent='+'+(receipt.baseBP+receipt.bonusBP)+' BP  ·  +'+(receipt.baseSeed+receipt.bonusSeed)+' Seed Money'
    ashBridge.present('payout',{...ashOutcome,phase:'holed',receipt,awardedBP:receipt.baseBP+receipt.bonusBP,
     awardedSeed:receipt.baseSeed+receipt.bonusSeed})
    if(careerUI?.isOpen)void careerUI.refresh()
  }
 }).catch(error=>{if(serial===roundAtFinish){q('round-payout').textContent='Career save unavailable';console.error(error)}})

 renderStrokeEntry(q('stroke-list'),q('score-empty'),playing.stroke,shot)
 if(shot.status==='Holed'){
  playing.phase='holed';playing.finishedAt=playing.time
  q('round-result').hidden=false
  document.body.classList.add('has-score')
  q('score-name').textContent=scoreName(playing.stroke)
  cup.finish(playing.stroke)
  q('score-line').textContent='Prince’s 8th · '+playing.stroke+' strokes · Par '+hole.par

  inform(scoreName(playing.stroke)+' · '+playing.stroke+' strokes')
  courseAudio.cue('result',{scoreDelta:playing.stroke-hole.par});ashBridge.finish(shot,playing.stroke);return
 }
 ashBridge.finish(shot,playing.stroke)
 if(shot.status==='Penalty'){
  courseAudio.cue('penalty')
  playing.stroke++;playing.ball=idleBall(playing.address);inform((shot.penaltyReason||'Penalty')+' · Stroke and distance')
 }else{
  playing.ball=idleBall(shot.end)
  const n=distance(playing.ball);inform(shot.lie+' · '+n.toFixed(n<20?1:0)+' m to pin')
 }
 shotTargetMark=null;assistedTap=false
 playing.stroke++;playing.phase='ready';playing.address=playing.ball;playing.history=[];playing.power=0
 playing.bands=[0,0,0];playing.heights=[0,0,0];playing.shift=0;playing.halfWedge=false;playing.fast=false;playing.extraClock=0;q('shape').value='0';q('spin').value='standard';shot=undefined
 const d=distance(playing.address),onGreen=zone(playing.ball.x,playing.ball.z)==='Green'
 select.value=String(onGreen?4:d>205?0:d>160?1:d>87?2:3);setMode(onGreen?'green':'hole')
 setAim(pin)
}
// The range mark is a scalar guide along the aim line. Lateral miss and speed at the cup still matter.
function rangeKey(club){
 const from=playing.address,target=playing.aimPoint
 return [serial,from.x,from.z,target.x.toFixed(2),target.z.toFixed(2),club.name,club.range,q('spin').value,q('shape').value].join('/')
}
function updateRangeMark(now,club){
 if(!weatherReady||!artReady||playing.phase!=='ready')return
 const from=playing.address,target=playing.aimPoint,angle=playing.aim
 const key=rangeKey(club)
 if(key!==estimateKey){
  estimateKey=key;estimateChanged=now;estimateDone=false;shotTargetMark=null
  q('target-tick').hidden=true;text('range-hint','')
 }
 if(estimateDone||now-estimateChanged<.16)return
 estimateDone=true
 const d=distance(from,target), options={record:false,putting:playing.putting,spin:q('spin').value,shape:Number(q('shape').value),weather:playing.weather}
 const x=Math.sin(angle),z=Math.cos(angle)
 const forward=p=>{
  const s=simulate(from,club,angle,p,options)
  // The resting ball sits beside the flagstick. A verified capture reaches a cup target
  // even when its final few centimetres project on the near side of the pin.
  const captured=s.status==='Holed' && distance(target,pin)<.055
  return {d:captured?d:(s.end.x-from.x)*x+(s.end.z-from.z)*z,safe:s.status!=='Penalty'}
 }
 let previousPower=0,previousDistance=0,mark
 for(let i=1;i<=8;i++){
  const power=i/8,r=forward(power)
  if(r.safe&&previousDistance<=d&&r.d>=d){
   let lo=previousPower,hi=power
   for(let n=0;n<4;n++){const middle=(lo+hi)/2;const sample=forward(middle);if(sample.d>=d)hi=middle;else lo=middle}
   mark=(lo+hi)/2;break
  }
  previousPower=power;previousDistance=r.safe?r.d:Infinity
 }
 if(mark!==undefined){
  shotTargetMark=mark;const pct=Math.round(100*mark);q('target-tick').style.bottom=pct+'%';q('target-tick').hidden=false
  text('range-hint','Target ≈ '+pct+'% power.')
 }else text('range-hint','Target outside estimated range.')
}
function landingGuide(club){
 const p=playing.address,a=playing.aim
 const key=[serial,p.x,p.z,a.toFixed(4),club.name,club.range,q('shape').value,q('spin').value].join('/')
 if(guideKey!==key){
  guideKey=key
  const s=simulate(p,club,a,1,{putting:playing.putting,shape:Number(q('shape').value),spin:q('spin').value,weather:playing.weather})
  guideData=s.firstLanding?{landing:s.firstLanding,runRadius:Math.hypot(s.end.x-s.firstLanding.x,s.end.z-s.firstLanding.z)}:undefined
 }
 return guideData
}
function approachHelp(putter){
 if(playing.phase==='charging'&&!putter)return 'Set power now. Swing once for normal or twice for topspin. Backspin once for backspin or twice for super backspin.'
 if(playing.phase==='shaping')return 'Shape the flight · '+q('spin').selectedOptions[0].textContent
 if(playing.phase==='flight'&&shot&&shot.club==='Putter')return 'Putt in play.'
 if(playing.phase==='flight'&&shot){
  const arrows=shot.shapeBands.map((x,i)=>shapeArrow(x,shot.heightBands[i]))
  return q('spin').selectedOptions[0].textContent+' · '+(arrows.every(a=>a==='•')?'Straight':arrows.join('  '))
 }
 if(playing.phase==='holed')return 'Restart the hole for another round.'
 if(putter&&canTapIn(playing.address))return 'At the cup. Press once to tap in.'
 if(putter)return 'Read the downhill arrows, aim, then set putt power.'
 return 'Aim on the map. Start the meter, then press again to set power.'
}
function update(ms){
 if(playback.active){
  const frame=coursePad.poll('replay')
  if(frame.ready){
   if(frame.pressed.size||Object.values(frame.axes).some(v=>Math.abs(v)>.28))ashBridge.input()
   replayControls.replayPad(frame)
  }
  if(playback.active){
   playback.draw(ms/1000)
   const view=q('course').dataset
   if(!['done','settle'].includes(view.replayPhase))clearSpectator()
   ashBridge.frame({phase:view.replayPhase,strokeId:playing.stroke,rivalId:ashSpectator?.rivalId,rivalStroke:ashSpectator?.rivalStroke},ashSnapshot)
  }
  requestAnimationFrame(update)
  return
 }
 const now=gameTime(ms/1000)
 captureShape(now);padInput(now)
 if(pausedAt!==null){
  ashBridge.frame({phase:'pause',strokeId:playing.stroke,readyToPlay:false},ashSnapshot)
  requestAnimationFrame(update);return
 }
 if(playing.phase==='flight'&&playing.fast)playing.extraClock+=2*Math.min(.15,Math.max(0,now-previous))
 previous=now;playing.time=now
 stepVeil(now)
 if(playing.phase==='charging')playing.power=powerAt(now)
 let shapingT=0, section=-1
 if(playing.phase==='shaping'){
  shapingT=clamp((now-playing.shapeAt)/shapingSeconds(playing.power))
  if(now>=playing.shapeAt){
   section=shapeSegment(shapingT,playing.power)
   if(section!==playing.lastShapeCue&&Math.hypot(playing.bands[section],playing.heights[section])>.35){
    playing.lastShapeCue=section;courseAudio.cue('shape')
   }
  }
  if(shapingT>=1)launch()
 }
 // Present the exact contact pose once on the first display refresh that crosses it.
 // Audio, Ash, ball and skeleton all read this clock. Long background gaps keep their
 // elapsed position so resuming a hidden tab never replays an old shot at impact.
 if(playing.phase==='swing'&&now>=playing.hit&&now-playing.hit<.25)playing.hit=now
 const clock=(shot||playing.phase==='shaping')?now-playing.hit+(playing.extraClock||0):0
 if(shot&&['swing','flight','settle'].includes(playing.phase))courseAudio.update(shot,clock,playing.fast?3:1)
 if(playing.phase==='swing'&&clock>=0){
  playing.phase='flight'
 }
 if(playing.phase==='settle'&&shot?.status==='Holed')playing.ball=ballAt(shot,clock)
 if(playing.phase==='flight'){
  playing.ball=ballAt(shot,clock)
  const end=Math.min(shot.samples.length-1,Math.floor(clock/.02))
  for(;historyN<=end;historyN+=10)playing.history.push(shot.samples[historyN])
  const holed=shot.status==='Holed'
  // The captured ball already rims and drops for about nine tenths of a second.
  // Let it move through the fade and cut on the end of the actual solver samples.
  const settleAt=holed?shot.elapsed-(reducedMotion?0:resultFadeSeconds*veilSwitch):shot.elapsed+.76
  if(clock>=settleAt){
   playing.phase='settle';veil(finish,holed?resultFadeSeconds:.64)
  }
 }
 const moving=playing.phase==='flight'||playing.phase==='settle', active=playing.phase==='swing'||moving
 const club=activeClub(),putter=club.name==='Putter',scanning=playing.scan>0&&aimable(),over=playing.overhead&&aimable()
 const state={...playing,reducedMotion,gardenStage:equippedGardenStage(),showTrail:trailToggle.checked,mapZoom:controlZoom,club:club.name,range:club.range,showAim:!active&&playing.phase!=='holed',
  shot,clock,view:scanning?(playing.scan===2?'scan-terrain':'scan'):over?(putter?'grid':'map'):'3d',inMotion:moving,swing:active||playing.phase==='shaping'?swingPose(clock,windupSeconds(putter)):0,hideGolfer:false,
  celebrate:playing.phase==='holed'?reactionPhase(scoreReaction(playing.stroke,hole.par),now-playing.finishedAt):null}
 if(over&&!putter&&weatherReady)state.landingGuide=landingGuide(club)
 lastPlayFrame=state
 if(artReady)renderer?.(state)
 const mapChanged=!lastMapFrame||lastMapFrame.mode!==mode||lastMapFrame.ball!==state.ball||
  lastMapFrame.target!==state.aimPoint||lastMapFrame.range!==state.range||lastMapFrame.showAim!==state.showAim
 if(mapChanged||(mode==='green'&&now-lastMapFrame.time>=1/30)){
  paintChart(chart,bases[mode],state,mode)
  if(mapChanged)drawRadar(state)
  lastMapFrame={mode,ball:state.ball,target:state.aimPoint,range:state.range,showAim:state.showAim,time:now}
 }
 const key=[playing.ball.x,playing.ball.z,playing.aimPoint.x,playing.aimPoint.z].map(n=>n.toFixed(1)).join('/')
 if(key!==profileKey){
  profileContext.clearRect(0,0,profile.width,profile.height)
  paintProfile(profileContext,3,0,profile.width-6,profile.height,playing.ball,playing.aimPoint)
  profileKey=key
 }
 const remaining=distance(playing.ball),targetMetres=distance(playing.ball,playing.aimPoint)
 const rise=height(playing.aimPoint.x,playing.aimPoint.z)-height(playing.ball.x,playing.ball.z)
 const surface=zone(playing.aimPoint.x,playing.aimPoint.z)
 text('distance',remaining.toFixed(remaining<20?1:0)+' m')
 text('lie',moving&&shot&&clock<(shot.contacts[0]??0)?'IN FLIGHT':zone(playing.ball.x,playing.ball.z).toUpperCase())
 text('count',playing.phase==='holed'?playing.stroke+' strokes':'Stroke '+playing.stroke)
 text('target',targetMetres.toFixed(mode==='green'?1:0)+' m');text('rise',degreesLabel(rise)+' m');text('target-lie',surface)
 q('overhead').setAttribute('aria-pressed',String(over));q('reticle').hidden=!scanning||playing.scan===2;q('scan-result').hidden=!scanning;q('scan').setAttribute('aria-pressed',String(scanning))
 if(scanning){
  const lie=readLie(playing.aimPoint,playing.aim)
  text('scan-result',(playing.scan===2?'Elevation · ':'')+targetMetres.toFixed(1)+' m · '+surface+' · '+degreesLabel(rise)+' m · '+Math.abs(lie.alongSlope).toFixed(1)+'% '+(lie.alongSlope>=0?'up':'down'))
 }
 updateRangeMark(now,club)
 const w=playing.weather
 const relativeWind=Math.atan2(w.wind[0],w.wind[1])-playing.aim
 q('wind-arrow').style.transform='rotate('+(relativeWind/rad).toFixed(1)+'deg)'
 q('wind-arrow').style.opacity=w.windSpeed<.5?'.36':'1'
 const windDirection=Math.round(relativeWind/(Math.PI/4))
 const windText=['Tailwind','Helping right','Left to right','Hurting right','Headwind','Hurting left','Right to left','Helping left']
 text('wind-intent',!weatherReady?'':w.windSpeed<.5?'Calm':windText[(windDirection%8+8)%8])
 const percent=Math.round(playing.power*100)+'%',shaping=playing.phase==='shaping'
 const meter=q('meter'),risk=shiftRisk(club.name,zone(playing.address.x,playing.address.z))
 q('fill').style.height=percent;text('meter-number',percent);text('meter-phase',shaping?'SHAPE':'POWER')
 meter.classList.toggle('shaping',shaping);meter.classList.toggle('putter',putter);meter.style.setProperty('--shape-progress',(shapingT*playing.power*100).toFixed(1)+'%')
 meter.style.setProperty('--locked-fill',percent);meter.style.setProperty('--risk-start',(risk*100).toFixed(1)+'%')
 const cross=readLie(playing.address,playing.aim).crossSlope
 meter.style.transform='rotate('+clamp(-cross*.52,-10,10).toFixed(2)+'deg)'
 const scaleRange=putter?club.rangeFeet:club.range,unit=putter?' ft':' m'
 text('max-scale',scaleRange+unit);text('half-scale',Math.round(scaleRange/2)+unit)
 q('shot-type').hidden=!aimable()||over||scanning||!putter&&club.name!=='Wedge'
 text('shot-type',putter?'Putt range · '+club.rangeFeet+' ft':playing.halfWedge?'Half wedge':'Full wedge')
 q('view-adjust').hidden=!over&&!scanning;text('nearer',over?'Zoom out':'Nearer');text('farther',over?'Zoom in':'Farther')
 q('putt-label').hidden=!putter;q('spin-label').hidden=putter;q('putt-range').disabled=!aimable()
 const bagReady=aimable()&&!over&&!scanning
 bagToggle.disabled=!bagReady
 if(!bagReady&&clubCard.classList.contains('bag-open'))showBag(false)
 estateHud(club.name,bagReady)
 rail.forEach((el,i)=>{
  const selected=i===clubIndex(),label=selected?clubCodes[i]+'  '+Math.round(scaleRange)+unit:clubCodes[i]
  const bagLabel=clubCard.classList.contains('bag-open')?clubs[i].name+(selected?' · '+Math.round(scaleRange)+unit:''):label
  if(el.textContent!==bagLabel)el.textContent=bagLabel
  el.classList.toggle('on',selected);el.setAttribute('aria-pressed',String(selected))
  el.disabled=!aimable()||over||scanning
 })
 q('aim-pad').hidden=!aimable()||over||scanning
 text('hud-stroke','Stroke '+playing.stroke)
 text('hud-score',playing.phase==='holed'?scoreName(playing.stroke):'E')
 const traveling=playing.phase==='flight'||playing.phase==='settle'
 // Let the player see the club and departing ball before bringing up distance.
 q('shot-distance').hidden=!traveling||clock<.18
 q('overhead').hidden=q('scan').hidden=traveling;speedButton.hidden=playing.phase!=='flight'
 if(traveling){
  const at=distance(playing.address,playing.ball),landed=shot.contacts.length&&clock>=shot.contacts[0]
  text('shot-distance',putter?'Putt · '+at.toFixed(1)+' m':landed?'Carry '+Math.round(shot.carry)+' m   ·   Run '+(at-shot.carry).toFixed(1)+' m':Math.round(at)+' m')
 }
 const secondTapOpen=shaping&&!playing.doubled&&now-playing.lockedAt<=secondTapSeconds
 q('back-input').hidden=putter||!(playing.phase==='charging'||secondTapOpen&&playing.lockButton==='B')
 q('touch-shape').hidden=!shaping;q('range-hint').hidden=active||shaping||playing.phase==='holed'
 if(shaping)markers.forEach((b,i)=>{
  const x=playing.bands[i],y=playing.heights[i],low=i/3,high=Math.min(playing.power,(i+1)/3)
  b.textContent=shapeArrow(x,y);b.style.bottom=((low+high)*50/playing.power)+'%'
  b.classList.toggle('active',i===section);b.style.display=i<=shapeSegment(1,playing.power)?'':'none'
 })
 const locked=!aimable(), loading=!artReady||!weatherReady
 select.disabled=slider.disabled=q('overhead').disabled=q('scan').disabled=locked
 q('spin').disabled=true;shapeSelect.disabled=locked||putter
 curvePreset.hidden=putter
 curvePreset.disabled=shapeSelect.disabled
 text('curve-preset',shapeSelect.selectedOptions[0].textContent)
 button.disabled=loading||locked&&playing.phase!=='charging'&&!(secondTapOpen&&playing.lockButton==='A')
 const label=loading?(!weatherReady?'Checking weather…':'Preparing course…'):playing.phase==='charging'?'Set power':secondTapOpen&&playing.lockButton==='A'?'Tap for topspin':shaping?'Shape flight':active?'Shot in play':playing.phase==='holed'?'Hole complete':putter&&canTapIn(playing.address)?'Tap in':'Start swing'
 const actionKey=controllerHints?'A':'Space'
 if(button.dataset.key!==actionKey||button.dataset.label!==label){
  button.dataset.key=actionKey
  button.dataset.label=label;button.replaceChildren(document.createTextNode((label==='Start swing' && playing.stroke===1?'Tee-HC Off':label)+' '))
  if(!button.disabled){const k=document.createElement('kbd');k.textContent=actionKey;button.append(k)}
 }
 text('shot-help',approachHelp(putter))
 if(pendingDaily && artReady && weatherReady && !fade){
  if(pendingDaily.id===serial && playing.stroke===1 && aimable() && ashVenue()==='course'){
   ashBridge.present('career.dailyRetry',{...ashSnapshot(),...pendingDaily.detail})
  }
  pendingDaily=null
 }
 if(armedFinish && aimable() && !fade && artReady && q('practice-finish').value===armedFinish &&
    q('course').dataset.equipment?.endsWith('_'+armedFinish)){
  ashBridge.present('career.finishPreview',{...ashSnapshot(),finish:armedFinish,preview:true});armedFinish=null
 }
 ashBridge.frame({phase:playing.phase,strokeId:playing.stroke,shot,elapsed:clock,fast:playing.fast,
  readyToPlay:artReady&&weatherReady&&!fade,clubName:club.name,range:club.range,aim:playing.aim,
  aimDistance:targetMetres,scan:playing.scan,overhead:playing.overhead,halfWedge:playing.halfWedge,
  greenRead:putter&&over || scanning&&playing.scan===2 && surface==='Green'},ashSnapshot)
 requestAnimationFrame(update)
}
restart()
function showMapFallback(){
  q('fallback').hidden=false;q('map-fallback').hidden=false;q('map-fallback').append(chart)
}
try{renderer=browserRenderer(q('course'));if(!renderer)showMapFallback()}catch(error){showMapFallback();console.info(error.message)}
Promise.resolve(renderer?.ready).then(()=>{artReady=!!renderer}).catch(error=>{
 renderer=undefined
 const status=q('fallback');status.textContent='Could not load the golfer or course. '+error.message
 status.hidden=false;status.setAttribute('role','alert')
 console.error(error)
})
requestAnimationFrame(update)
