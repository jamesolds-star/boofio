// These details read the completed shot. Rewinding, skipping ahead and recording
// at a different frame rate all show the same divot, bounces and ball rotation.
import {ballAt,height,zone} from './course.mjs'
import {ballDisplay} from './strike-presentation.mjs'
import {airSpinDecay,impactSpinRetention} from './ball-flight.mjs'

const radius=.02135
const tau=2*Math.PI
const clamp01=v=>Math.max(0,Math.min(1,v))
const still=[0,0,0,1]
const rotations=new WeakMap()
const eventsByShot=new WeakMap()

function rotateBy(q,x,y,z,angle){
 const s=Math.sin(angle*.5),a=s*x,b=s*y,c=s*z,d=Math.cos(angle*.5)
 return [a*q[3]+d*q[0]+b*q[2]-c*q[1],b*q[3]+d*q[1]+c*q[0]-a*q[2],
  c*q[3]+d*q[2]+a*q[1]-b*q[0],d*q[3]-a*q[0]-b*q[1]-c*q[2]]
}
function rollBetween(q,a,b){
 // The rolling axis is perpendicular to travel. Integrating each chord keeps
 // the painted line moving through a breaking putt and through a spin reversal.
 const dx=b.x-a.x,dz=b.z-a.z,plan=Math.hypot(dx,dz)
 if(plan<.000001)return q
 const length=Math.hypot(dx,dz,b.y-a.y)
 return rotateBy(q,dz/plan,0,-dx/plan,length/radius)
}
function basisOf([x,y,z,w]){
 return [[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],
  [2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],
  [2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]]
}
function rollingTable(shot,begin,q){
 let previous=ballAt(shot,begin)
 const knots=[{p:{...previous,t:begin},q}]
 for(const sample of shot.samples){
  if(sample.t<=begin)continue
  q=rollBetween(q,previous,sample);knots.push({p:sample,q});previous=sample
 }
 return knots
}
function originalClock(shot,time){
 const warp=shot.initialSpin?.chaseWarp
 if(!warp || time<=warp.start)return time
 if(time>=warp.first+warp.delay)return time-warp.delay
 // Invert the driver's late presentation hold to integrate its launch RPM on
 // the physical clock used for lift. The mapping is monotonic.
 let lo=warp.start,hi=warp.first
 for(let i=0;i<22;i++){
  const physical=(lo+hi)*.5,u=(physical-warp.start)/(warp.first-warp.start)
  if(physical+warp.delay*u*u*(3-2*u)<time)lo=physical;else hi=physical
 }
 return (lo+hi)*.5
}
function airSpin(shot,time){
 let speed=shot.initialSpin?.radPerSecond??0,phase=0,from=0
 const integrate=duration=>{
  const retained=Math.exp(-airSpinDecay*duration)
  phase+=speed*(1-retained)/airSpinDecay;speed*=retained
 }
 for(const contact of shot.contacts??[]){
  if(contact>=time)break
  const instant=originalClock(shot,contact)
  integrate(instant-from);from=instant;speed*=impactSpinRetention
 }
 integrate(originalClock(shot,time)-from)
 return {phase,speed}
}
export function ballMarkSharpness(shot,time){
 if(!shot?.samples?.length||!(time>0))return 1
 const end=shot.club==='Putter'?0:(shot.contacts?.at(-1)??shot.elapsed)
 let speed
 if(time<end)speed=airSpin(shot,time).speed
 else{
  const a=ballAt(shot,time-.012),b=ballAt(shot,time+.012)
  speed=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/(.024*radius)
 }
 // A 1/120 s exposure softens moving ink at impact; its edges progressively
 // resolve as the spin slows on the green.
 return 1/(1+(speed/142)**2)
}
export function ballPaintBasis(shot,time,aim=0){
 const heading=shot?.angle??aim??0,start=rotateBy(still,0,1,0,heading)
 if(!shot?.samples?.length || !(time>0))return basisOf(start)
 const begin=shot.club==='Putter'?0:(shot.contacts?.at(-1)??shot.elapsed)
 const tilt=shot.initialSpin?.axisTilt??0,level=Math.cos(tilt)
 const axis=[-Math.cos(heading)*level,Math.sin(tilt),Math.sin(heading)*level]
 const airborne=rotateBy(start,...axis,airSpin(shot,Math.min(time,begin)).phase)
 if(time<=begin)return basisOf(airborne)
 let knots=rotations.get(shot)
 if(!knots){knots=rollingTable(shot,begin,airborne);rotations.set(shot,knots)}
 let low=0,high=knots.length
 while(low+1<high){const mid=(low+high)>>1;if(knots[mid].p.t<=time)low=mid;else high=mid}
 const {q,p}=knots[low]
 return basisOf(rollBetween(q,p,ballAt(shot,time)))
}

export function flightTrace(shot,time,moving){
 if(!moving||!shot.samples?.length||shot.club==='Putter'||!(time>0))return []
 const landing=shot.contacts?.[0]??shot.elapsed
 const checked=shot.spin==='backspin'||shot.spin==='super-backspin'
 const after=time>landing
 if(after&&(!checked||time>landing+.50))return []
 // Clear the airborne stroke at impact. A short new wisp follows the first
 // checked hop; a connecting tube through the ground would read as a skid.
 const window=after?.16:1.34,begin=Math.max(after?landing:0,time-window),points=[]
 for(let i=0;i<19;i++){
  const p=ballAt(shot,begin+(time-begin)*i/18)
  points.push([p.x,p.y+.015,p.z])
 }
 return points
}

function seeded(seed){
 let v=seed>>>0
 return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296}
}
const palette={
 grass:[[.36,.46,.18],[.47,.52,.24],[.26,.36,.14]],
 earth:[[.29,.24,.13],[.39,.31,.16]],
 sand:[[.83,.74,.54],[.71,.59,.42],[.90,.82,.63]],
 water:[[.68,.81,.78],[.79,.87,.84],[.51,.69,.70]]
}
function contact(time,where,surface,heading,energy,isStrike,seed){
 const sand=surface==='Bunker',water=surface==='Water',green=surface==='Green'
 const rough=surface==='Rough'||surface==='Deep rough'
 const count=water?20:sand?(isStrike?26:15):green?4:rough?15:isStrike?12:7
 const strength=Math.min(1.25,Math.max(.13,energy)),rand=seeded(seed),chips=[]
 const sx=Math.sin(heading),sz=Math.cos(heading)
 for(let i=0;i<count*strength;i++){
  const material=water?'water':sand?'sand':i%4===0&&!green?'earth':'grass'
  const colors=palette[material],color=colors[Math.floor(rand()*colors.length)]
  const spread=(rand()-.5)*(water?3.9:sand?3.4:2.4)*strength
  const along=(water?.15:isStrike?.9:.45)+(1.05+rand()*2.25)*strength
  const rise=(green?.55:water?2.9:sand?1.65:1.38)*(.49+.94*rand())*strength
  // Rooted blades shear forward; displaced water pushes out radially.
  const direction=rand()*tau
  const vx=water?Math.sin(direction)*along*.57:sx*along+sz*spread
  const vz=water?Math.cos(direction)*along*.57:sz*along-sx*spread
  const extent=(sand?.014:water?.020:green?.013:material==='earth'?.028:.039)*(.53+.80*rand())
  chips.push({vx,vz,rise,extent,width:extent*(material==='grass'?.27:.62),phase:rand()*tau,
   twist:(rand()-.5)*18,color,material})
 }
 return {time,x:where.x,z:where.z,y:height(where.x,where.z)+(water?.085:.012),surface,
  heading,energy:strength,isStrike,chips}
}
function motionHeading(shot,time){
 const before=ballAt(shot,Math.max(0,time-.07)),at=ballAt(shot,time)
 return Math.abs(at.x-before.x)+Math.abs(at.z-before.z)>.001?Math.atan2(at.x-before.x,at.z-before.z):shot.angle
}
function contactEvents(shot){
 let effects=eventsByShot.get(shot)
 if(effects)return effects
 effects=[]
 const {from,angle,power,club}=shot,origin=zone(from.x,from.z)
 const seed=1733+Math.round((from.x+410)*111+(from.z+50)*17+power*247)
 if(club!=='Putter'&&origin!=='Tee'&&origin!=='Green')
  effects.push(contact(0,from,origin,angle,.58+.47*power,true,seed))
 for(const [i,hit] of (shot.impactEvents??[]).entries()){
  if(hit.normalSpeed<1.6)continue
  effects.push(contact(hit.time,hit,hit.surface,motionHeading(shot,hit.time),
   Math.min(1,hit.normalSpeed/19),false,seed+123*i+37))
 }
 if(shot.penaltyReason==='Water')
  effects.push(contact(shot.elapsed,shot.end,'Water',motionHeading(shot,shot.elapsed),1,false,seed+641))
 eventsByShot.set(shot,effects)
 return effects
}
function drawContact(out,ev,age,wetness,triangle,ribbon){
 const sand=ev.surface==='Bunker',water=ev.surface==='Water'
 if(water&&age<.92){
  for(let j=0;j<2;j++){
   const t=age-j*.105
   if(t<0)continue
   const size=.078+.56*Math.sqrt(t),width=.016*(1-t)
   const ring=Array.from({length:23},(_,i)=>[ev.x+Math.sin(tau*i/22)*size,ev.z+Math.cos(tau*i/22)*size])
   ribbon(out,ring,width,[.55+.1*(1-t),.69+.08*(1-t),.66+.08*(1-t)],3,.091)
  }
 }
 if(age>.83)return
 const gravity=9.81*(1+.21*wetness)
 for(const chip of ev.chips){
  const vertical=chip.rise*age-.5*gravity*age*age
  if(vertical<-.004)continue
  const drift=age/(1+(water||sand?.9:.39)*age)
  const x=ev.x+chip.vx*drift,z=ev.z+chip.vz*drift,y=ev.y+vertical
  if(y<height(x,z)+(water?.081:.003))continue
  const direction=chip.phase+chip.twist*age
  const length=chip.extent,half=chip.width
  const tilt=water?.71:Math.sin(direction*.77)*.72
  const dx=Math.cos(direction)*length,dz=Math.sin(direction)*length,dy=tilt*length
  const sideX=-Math.sin(direction)*half,sideZ=Math.cos(direction)*half
  const tip=[x+dx,y+dy,z+dz],tail=[x-dx,y-dy,z-dz]
  const left=[x+sideX,y+half*.52,z+sideZ],right=[x-sideX,y+half*.27,z-sideZ]
  triangle(out,tip,left,tail,chip.color,3.02);triangle(out,tip,tail,right,chip.color,3.02)
 }
}
function drawTee(out,address,courseTime,heading,launched,cylinder){
 const ground=height(address.x,address.z),t=launched?Math.max(0,courseTime):0
 if(t>.63)return
 // A light wooden tee tumbles just ahead of its original socket, settling
 // below the grass before the fixed tee camera cuts to the airborne ball.
 const lift=launched?Math.max(0,2.30*t-4.9*t*t):0
 const drift=launched?Math.min(t,.47):0,forward=drift*.99,right=drift*.45
 const x=address.x+Math.sin(heading)*forward+Math.cos(heading)*right
 const z=address.z+Math.cos(heading)*forward-Math.sin(heading)*right
 const plane=heading+.8,spin=launched?Math.min(t,.47)*18.7:0
 const axis=[Math.sin(spin)*Math.sin(plane),Math.cos(spin),Math.sin(spin)*Math.cos(plane)]
 const middle=launched?height(x,z)+lift+.006:ground+.013
 const at=h=>[x+axis[0]*h,middle+axis[1]*h,z+axis[2]*h]
 cylinder(out,at(-.024),at(.011),.0024,.0042,[.75,.59,.37],3.01,7)
 cylinder(out,at(.011),at(.019),.0042,.009,[.92,.81,.60],3.01,7)
}
function drawStrikeGlint(out,state,time,camera,triangle) {
 const shot=state.shot
 if(!camera||state.reducedMotion||shot.club==='Putter'||time>.059)return
 const radius=state.displayRadius??.046,center=ballDisplay(state,radius,true)
 const dx=camera.eye[0]-center[0],dz=camera.eye[2]-center[2],length=Math.hypot(dx,dz)
 if(length<.1)return
 const right=[-dz/length,0,dx/length],size=radius*(.58+.42*shot.power)
 const age=time/.059, fade=(1-age)**2
 const point=(x,y)=>[center[0]+right[0]*x,center[1]+y,center[2]+right[2]*x]
 for(const [j,angle] of [.23,1.06,2.19,2.95].entries()){
  const x=Math.cos(angle),y=Math.sin(angle),inner=radius*(.82+age*.65)
  const extent=inner+size*(j%2===0?1.55:1.1)*fade,width=size*.11*fade
  triangle(out,point(x*inner-y*width,y*inner+x*width),point(x*extent,y*extent),
   point(x*inner+y*width,y*inner-x*width),j%2?[1,.88,.54]:[1,.98,.82],3.53)
 }
}
export function appendShotEffects(out,state,triangle,cylinder,ribbon,camera){
 if(state.celebrate!=null || state.view==='scan'||state.view==='scan-terrain')return
 const shot=state.shot,time=state.clock??0,address=state.address??state.ball
 if(state.stroke===1 && state.club!=='Putter' && zone(address.x,address.z)==='Tee')
  drawTee(out,address,time,shot?.angle??state.aim??0,Boolean(shot&&time>=0&&state.inMotion),cylinder)
 if(!shot?.samples?.length||!state.inMotion||time<0)return
 if(time<.06)drawStrikeGlint(out,state,time,camera,triangle)
 for(const ev of contactEvents(shot)){
  const age=time-ev.time
  if(age>=0&&age<=.92)drawContact(out,ev,age,shot.wetness??0,triangle,ribbon)
 }
}
