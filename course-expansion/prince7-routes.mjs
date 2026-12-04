// Deterministic fixture inputs. Each stroke starts at the previous physical rest position.
// Angles are radians clockwise from the hole's forward (+Z) direction.
import {tee,pin,zone,height} from './prince7.mjs'
import {playPrince7,positionOnFlight} from './prince7-flight.mjs'

export const dry={wind:[0,0],wetness:0,temperatureC:16}
export const wet={wind:[4,-2],wetness:.78,temperatureC:12}
export const routes=[
  {id:'dry-tee-to-cup',start:tee,weather:dry,strokes:[
    {club:'Driver',angle:.12621661,power:.9308},
    {club:'7 Iron',angle:-.04331646,power:.9664,spin:'backspin'},
    {club:'Putter',angle:.51636844,power:.668}
  ]},
  {id:'wet-crosswind-tee-to-cup',start:tee,weather:wet,strokes:[
    {club:'Driver',angle:.03611661,power:1},
    {club:'5 Iron',angle:-.12859904,power:.875,spin:'backspin'},
    {club:'Putter',angle:.50100851,power:.795}
  ]},
  {id:'greenside-bunker-recovery',start:{x:-11.36,z:376.36},weather:dry,strokes:[
    {club:'Wedge',angle:.85051285,power:.6054,spin:'backspin'},
    {club:'Putter',angle:-.31388772,power:.418}
  ]}
]
export function runRoute(route){
  const shots=[]
  let from=route.start
  for(const stroke of route.strokes){
    const result=playPrince7(from,stroke,route.weather)
    if(result.kind!=='played')throw Error(route.id+' left measured coverage')
    shots.push(result.shot)
    from=result.shot.end
  }
  return shots
}

const rnd=n=>Number(n.toFixed(3))
const pt=p=>[rnd(p.x),rnd(p.y),rnd(p.z)]
function describe(shot){
  const landing=shot.firstLanding
  return {club:shot.club,fromXZ:[rnd(shot.from.x),rnd(shot.from.z)],startingLie:zone(shot.from.x,shot.from.z),
    endXYZ:pt(shot.end),finishingLie:shot.lie,status:shot.status,carryM:rnd(shot.carry),rollM:rnd(shot.roll),
    peakAboveStartM:rnd(shot.apex),elapsedS:rnd(shot.elapsed), halfwayXYZ:pt(positionOnFlight(shot,shot.elapsed*.5)),
    firstImpact:landing?{timeS:rnd(landing.time),surface:zone(landing.x,landing.z),xz:[rnd(landing.x),rnd(landing.z)]}:null,
    cupEntry:shot.cupEntry?{timeS:rnd(shot.cupEntry.time),speedMps:rnd(shot.cupEntry.speed),
      rimRadiusM:rnd(Math.hypot(shot.cupEntry.x-pin.x,shot.cupEntry.z-pin.z))}:null}
}

export function fixtureReport(){
  const completed=routes.map(runRoute)
  const comparison=completed[0].map((original,i)=>{
    const result=playPrince7(original.from,routes[0].strokes[i],wet)
    if(result.kind!=='played')throw Error('Fixed input comparison left coverage')
    const altered=result.shot
    return {club:original.club,originXZ:[rnd(original.from.x),rnd(original.from.z)],
      carryM:[rnd(original.carry),rnd(altered.carry)],rollM:[rnd(original.roll),rnd(altered.roll)],
      endDisplacementXZ:[rnd(altered.end.x-original.end.x),rnd(altered.end.z-original.end.z)],
      status:[original.status,altered.status],endSurface:[original.lie,altered.lie],
      finishDistanceToPinM:[original,altered].map(s=>rnd(Math.hypot(s.end.x-pin.x,s.end.z-pin.z)))}
  })
  return {course:'Richmond Park · Prince’s 7',stage:'Survey-backed simulator fixtures',distances:'metres',
    verticalDatum:'heights relative to mapped tee, local Y up',rollMetric:'path after first impact, or full putting path',cupSurfaceHeightM:rnd(height(pin.x,pin.z)),
    weatherPresets:{dry,wet},routes:routes.map((r,i)=>({id:r.id,strokes:completed[i].map(describe)})),
    pairedWeather:{basis:'Each dry stroke replayed from its original lie, with identical club, heading, power and spin. Pairs are [dry,wet]. Conditions are fixtures.',shots:comparison},
    surveyExitExample:playPrince7(tee,{club:'Driver',angle:Math.PI/2,power:.95},dry)}
}
