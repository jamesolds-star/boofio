// Timestamp club and ball sounds from the playable solver, in seconds relative to impact.
import {zone} from './course.mjs'

const limit=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
const clampShape=x=>limit(x??0,-1,1)
function shotSeed(shot){
 return (Math.round((shot.from.x+317)*1049+(shot.from.z+79)*331+shot.power*7027+shot.angle*83)|0)>>>0
}

function rollingEvents(shot,from,to,surfaceAt,seed){
 const points=shot.samples
 if(!points?.length||to-from<.045)return []
 const step=.075, events=[]
 let cursor=1, lastSurface, event
 function pointAt(time){
  while(cursor<points.length-1&&points[cursor].t<time)cursor++
  const a=points[cursor-1],b=points[cursor],mix=limit((time-a.t)/(b.t-a.t||1),0,1)
  return {x:a.x+(b.x-a.x)*mix,z:a.z+(b.z-a.z)*mix}
 }
 let a=pointAt(from)
 for(let time=from;time<to-1e-5;time+=step){
  const end=Math.min(to,time+step),b=pointAt(end)
  const speed=Math.hypot(b.x-a.x,b.z-a.z)/(end-time)
  const surface=surfaceAt((a.x+b.x)/2,(a.z+b.z)/2)
  if(surface!==lastSurface){
   event={kind:'roll',at:time,length:0,step,speeds:[],surface,wet:shot.wetness??0,seed:seed+301+events.length,pan:.07}
   events.push(event);lastSurface=surface
  }
  event.speeds.push(speed);event.length=end-event.at;a=b
 }
 return events.filter(e=>e.length>.022)
}

export function shotAudioScore(shot,surfaceAt=zone){
 if(!shot)return []
 const seed=shotSeed(shot),putting=shot.club==='Putter',power=shot.power,wet=shot.wetness??0
 const surface=surfaceAt(shot.from.x,shot.from.z)
 const lead=putting?.115:.17+.065*power
 const cues=[
  {at:-lead,kind:'swing',length:lead,club:shot.club,power,surface,wet,seed,pan:-.16},
  {at:0,kind:'strike',club:shot.club,power,surface,wet,seed:seed+1,pan:-.10},
 ]
 const firstGround=shot.firstLanding?.time
 if(!putting&&firstGround>1.05){
  // The camera cuts behind the flying ball at 42–43 frames in the referenced tee shot.
  const cross=(shot.wind?.[0]??0)*Math.cos(shot.angle)-(shot.wind?.[1]??0)*Math.sin(shot.angle)
  const length=firstGround-.738,step=.25,velocities=[],samples=shot.samples??[]
  let cursor=1
  for(let t=.706;t<firstGround&&samples.length>1;t+=step){
   while(cursor<samples.length-1&&samples[cursor].t<t)cursor++
   const a=samples[cursor-1],b=samples[cursor],dt=Math.max(.001,b.t-a.t)
   velocities.push(Math.hypot((b.x-a.x)/dt-(shot.wind?.[0]??0),(b.y-a.y)/dt,(b.z-a.z)/dt-(shot.wind?.[1]??0)))
  }
  cues.push({kind:'flight',at:.706,length,power,step,velocities,cross,shape:shot.shape??0,seed:seed+4,
   pan:limit(.13*clampShape(shot.shape)+cross*.018,-.4,.4)})
 }
 const impacts=shot.impactEvents??[]
 for(const [index,impact] of impacts.entries()){
  if(impact.normalSpeed<.22)continue
  const sa=impact.speed??impact.normalSpeed
  const tangential=Math.sqrt(Math.max(0,sa*sa-impact.normalSpeed*impact.normalSpeed))
  const checked=impact.surface==='Green'&&index===0&&['backspin','super-backspin'].includes(shot.spin)
  cues.push({kind:'landing',at:impact.time,surface:impact.surface,speed:impact.normalSpeed,skid:tangential,
   check:checked?limit((shot.spin==='super-backspin'?1:.61)*tangential/13,0,1):0,wet,seed:seed+12+index,pan:.05})
 }
 const groundAt=putting?0:impacts.at(-1)?.time
 const groundEnd=shot.cupEntry?.time??shot.elapsed
 if(Number.isFinite(groundAt)&&groundEnd>groundAt)cues.push(...rollingEvents(shot,groundAt,groundEnd,surfaceAt,seed))
 if(shot.cupEntry)cues.push({kind:'cup',at:shot.cupEntry.time,speed:shot.cupEntry.speed,seed:seed+73,pan:.035})
 return cues.sort((a,b)=>a.at-b.at)
}

// A score event carries only its intent and timing. Both renderers use the same synthesizer.
export function interfaceCue(kind,options={}){
 return {kind,seed:3079,pan:0,...options}
}

export function parkWeather(weather={}){
 const x=weather.wind?.[0]??0,z=weather.wind?.[1]??0
 const speed=weather.windSpeed??(Math.hypot(x,z)||3)
 return {wind:limit(speed/12,0,1),gust:limit(((weather.windGust??speed)-speed)/7,0,1),
  direction:Math.atan2(x,z),directional:Math.hypot(x,z)>.2,
  rain:limit(weather.rain??0,0,1),day:weather.isDay!==false}
}

// Local +X is right of the hole bearing. Grass rustling in the downwind canopy
// occupies that side of the stereo field. A head/tailwind stays centred.
export function parkPan(weather,heading){
 return weather.directional?Math.sin(weather.direction-heading)*weather.wind*.53:0
}
export function birdCalls(seconds,weather){
 const calls=[]
 if(!weather.day||weather.rain>.6)return calls
 // Seeded uneven gaps avoid a repeating bird superimposed on the wind loop.
 let t=3.25,i=0
 while(t<seconds){
  const seed=3371+i*7129
  calls.push({at:t,kind:'bird',seed,pan:Math.sin(1.32+i*2.52)*.76,variant:i%3})
  t+=10.8+3.9*Math.sin(i*1.83+.34)**2;i++
 }
 return calls
}
