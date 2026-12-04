import fs from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {deflateRawSync} from 'node:zlib'
import {ballAt, clubs, demoRound, distance, height, hole, tee, pin, clamp, smooth} from '../src/course.mjs'
import {scenery, fragmentGLSL, vertexGLSL, viewProjection, shotCamera, celebrationCamera, swingPose, worldActors} from '../src/scene.mjs'
import {golferShadowState} from '../src/golfer.mjs'
import {previewWeather} from '../src/weather.mjs'
import {chargeSeconds,lockHoldSeconds,puttLockSeconds,shapingSeconds,strikeDelay,windupSeconds,shapeSegment,shiftRisk} from '../src/stroke-timing.mjs'
import * as lighting from '../src/scene.mjs'

export const fps=60
export const size=[1600,900]
const quantize=seconds=>Math.round(seconds*fps)/fps
export const courseInfo={
 course:hole.venue,route:hole.name,holeNumber:hole.number,clubLocation:hole.city+', '+hole.country,
 whiteYards:hole.cardYards.white,location:{
  latitude:hole.teeLatitude,longitude:hole.teeLongitude,
  timeZone:'Europe/London',northBearingDeg:hole.bearingDegrees
 }
}
export const weather=previewWeather(courseInfo.location,'breeze')
export const shots=demoRound(weather,'breeze')
if(!shots.length || shots.at(-1).status!=='Holed')throw Error('Film round must finish in the cup under the selected course conditions.')
const resultToPar=shots.length-hole.par
export const scoreName=resultToPar===-3?'Albatross':resultToPar===-2?'Eagle':resultToPar===-1?'Birdie':resultToPar===0?'Par':resultToPar===1?'Bogey':resultToPar>0?'+'+resultToPar:'−'+Math.abs(resultToPar)
export const scoreDelta=resultToPar<0?'−'+Math.abs(resultToPar):resultToPar===0?'E':'+'+resultToPar
export const scenes=[]
let cursor=0
function scene(kind,span,attributes={}){
 const start=cursor,end=quantize(start+span)
 const s={kind,start,end,...attributes}
 scenes.push(s);cursor=end
 return s
}
// All three shots run at the playable clock rate. The tee and green are seen from the player's lie.
for(const [index,shot] of shots.entries()){
 const putting=shot.club==='Putter'
 const readTime=putting?2.75:index===0?2.12:1.72
 const chargeAt=cursor+readTime,lockAt=chargeAt+shot.power*chargeSeconds
 const traceAt=lockAt+(putting?0:lockHoldSeconds)
 const contact=quantize(traceAt+(putting?puttLockSeconds:shapingSeconds(shot.power)+strikeDelay))
 const linger=putting?1.36:1.14
 const doubles=shot.spin==='super-backspin'||shot.spin==='topspin'
 const audioInputs=doubles?[{time:lockAt+.12,kind:'spin',spin:shot.spin}]:[]
 scene('Shot',contact-cursor+shot.elapsed+linger,{index,chargeAt,lockAt,traceAt,contact,audioInputs})
}
scene('Result',3.85,{index:shots.length-1})
export const duration=quantize(cursor)
export const marks={result:scenes.at(-1).start, contacts:scenes.filter(s=>s.kind==='Shot').map(s=>s.contact)}
const align=(shot,point)=>({x:shot.from.x+Math.sin(shot.angle)*distance(shot.from,point),z:shot.from.z+Math.cos(shot.angle)*distance(shot.from,point)})
export function filmState(time){
 const section=scenes.find(s=>time<s.end)??scenes.at(-1)
 const index=section.index??0,shot=shots[index],isPutt=shot.club==='Putter',club=clubs.find(c=>c.name===shot.club)
 const clock=section.kind==='Shot'?time-section.contact:section.kind==='Result'?shot.elapsed+.1:-1
 const address=shot.from,ball=clock<0?{...address,y:height(address.x,address.z)+.054}:ballAt(shot,clock)
 const putting=isPutt,active=section.kind==='Shot'
 const {chargeAt,lockAt,traceAt,contact}=scenes.find(s=>s.kind==='Shot'&&s.index===index)
 const charging=clamp((time-chargeAt)/(chargeSeconds*shot.power)),rising=clamp((time-traceAt)/shapingSeconds(shot.power))
 const scanPhase=!active?'IDLE':time<chargeAt?'AIM':time<lockAt?'POWER':putting?'PUTT':time<traceAt?'SET':time<contact-strikeDelay?'SHAPE':'LOCKED'
 const aimPoint=align(shot,isPutt?pin:shot.firstLanding??shot.end)
 const state={stage:section.kind,section,weather,time,stroke:index+1,ball,address,shot,aim:shot.angle,
  aimPoint,club:club.name,range:putting&&shot.puttRangeFeet?shot.puttRangeFeet*.3048:club.range,clock,power:shot.power*charging,meter:scanPhase,
  shapeProgress:rising,shapeSection:shapeSegment(rising,shot.power),risk:shiftRisk(club.name,index===0?'Tee':isPutt?'Green':'Fairway'),
  shape:shot.shape??0,spin:shot.spin??'standard',inMotion:clock>0,swing:swingPose(clock,windupSeconds(isPutt)),
  hideGolfer:false,showAim:active&&clock < -windupSeconds(isPutt),view:'3d'}
 state.history=clock>0&&!isPutt?shot.samples.slice(0,1+Math.floor(Math.max(0,clock)/.02)).filter((p,i)=>i%6===0):[]
 if(section.kind==='Result'){
  state.hideGolfer=false;state.inMotion=false;state.swing=0
  state.celebrate=smooth(0,1.35,time-section.start)
 }
 const cam=section.kind==='Result'?celebrationCamera(state):shotCamera(state)
 // After the camera has passed the golfer by more than twenty metres, both the actor
 // and its near-ground shadow fall behind the rear tracking camera. Skip the hidden mesh.
 if(state.inMotion&&!isPutt&&clock>1.5&&distance(address,ball)>35)state.hideGolfer=true
 return {state,cam}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const folder=process.argv[2]
 if(!folder)throw Error('Usage: node tools/film-plan.mjs <geometry directory> [frame indices]')
 fs.mkdirSync(folder,{recursive:true})
 for(const [name,mesh] of Object.entries(scenery()))fs.writeFileSync(folder+'/'+name+'.bin',Buffer.from(mesh.buffer))
 fs.writeFileSync(folder+'/vertex.glsl',vertexGLSL);fs.writeFileSync(folder+'/fragment.glsl',fragmentGLSL)
 const fd=fs.openSync(folder+'/actors.bin','w'),frames=[],selected=new Set(process.argv.slice(3).map(Number))
 let offset=0
 try{
  for(let index=0;index<Math.round(duration*fps);index++){
   const {state,cam}=filmState(index/fps)
   if(selected.size&&!selected.has(index)){frames.push({skip:true});continue}
   const actorMesh=worldActors(state)
   const packed=deflateRawSync(Buffer.from(actorMesh.buffer),{level:1});fs.writeSync(fd,packed)
   frames.push({compressed:true,traceCount:actorMesh.traceCount,offset,len:packed.length,ballShadow:lighting.ballShadowState?.(state),casterGround:lighting.casterGroundState?.(state),matrix:[...viewProjection(cam,size[0]/size[1])],eye:cam.eye,
    time:state.time,pipShadow:golferShadowState(state),weather:state.weather})
   offset+=packed.length
  }
 }finally{fs.closeSync(fd)}
 fs.writeFileSync(folder+'/frames.json',JSON.stringify(frames))
 fs.writeFileSync(folder+'/summary.json',JSON.stringify({marks,scenes,duration,fps,weather,courseInfo,shots:shots.map(({samples,...s})=>s)},null,2))
 const chapters=[';FFMETADATA1',`title=Marlow Finch at ${courseInfo.course} — ${courseInfo.route}, hole ${hole.number}`,'artist=Caddie Club']
 for(const section of scenes){
  const name=section.kind==='Shot'?['Tee shot','Approach','Putt'][section.index]+' · '+shots[section.index].club:section.kind
  chapters.push('[CHAPTER]',`TIMEBASE=1/${fps}`,`START=${Math.round(section.start*fps)}`,`END=${Math.round(section.end*fps)}`,`title=${name}`)
 }
 fs.writeFileSync(folder+'/chapters.txt',chapters.join('\n')+'\n')
 console.log(frames.length, 'frames,', (offset/1048576).toFixed(1),'MiB of animated meshes')
}
