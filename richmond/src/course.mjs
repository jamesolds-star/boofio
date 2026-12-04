import {solveFlight,positionOnFlight,puttSpeedForMetres} from './ball-flight.mjs'
import {tee as mappedTee,pin as mappedPin,hole as mappedHole,bounds as mapBounds,playBounds,height as mapHeight,normal as mapNormal,zone as mapZone,centre as fairwayCentre,greenRadius as mappedGreenRadius,sandRadius as mappedSandRadius,fairwayMask as mappedFairwayMask,bunkers as mappedBunkers,coast as mapCoast,shore as mapShore} from './real-course.mjs'

export const tee=mappedTee
export const pin=mappedPin
export const hole=mappedHole
export const bounds=mapBounds
export const height=mapHeight
export const normal=mapNormal
export const zone=mapZone
export const centre=fairwayCentre
export const greenRadius=mappedGreenRadius
export const sandRadius=mappedSandRadius
export const fairwayMask=mappedFairwayMask
export const bunkers=mappedBunkers
export const shore=mapShore
export const coast=mapCoast
export const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n))
export const mix=(a,b,t)=>a+(b-a)*t
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export const distance = (a,b=pin) => Math.hypot(a.x-b.x,a.z-b.z)
export const bearing = (a,b=pin) => Math.atan2(b.x-a.x,b.z-a.z)
export const clubs = [
 {name:'Driver',speed:74,loft:18,rpm:2600,airDrag:1.25,airLift:1.30,range:232},
 {name:'5 Iron',speed:55.9,loft:18,rpm:4700,range:195},
 {name:'7 Iron',speed:47,loft:23,rpm:6200,range:154},
 {name:'Wedge',speed:34.5,loft:49,rpm:8400,range:80},
 {name:'Putter',speed:6.3,loft:0,rpm:0,range:23},
]
const putterRangesFeet=[30,100,200]
export function putterForDistance(baseClub,metres,rangeFeet='auto'){
 const manual=Number(rangeFeet)
 const feet=putterRangesFeet.includes(manual)?manual:
  (putterRangesFeet.find(f=>f*.3048>=metres)??200)
 const range=feet*.3048
 return {...baseClub,range,speed:puttSpeedForMetres(range),rangeFeet:feet,puttRangeMetres:range}
}
const model = {pin,bounds:playBounds,height,normal,zone,wind:hole.wind}
export function simulate(from,club,angle,power,options={}){
 return solveFlight(model,from,club,angle,power,options)
}
// Positive alongSlope rises toward the target; positive crossSlope rises to the player's right.
export function readLie(from,angle){
 const n=normal(from.x,from.z),east=-n[0]/Math.max(.001,n[1]),north=-n[2]/Math.max(.001,n[1])
 const forwardX=Math.sin(angle),forwardZ=Math.cos(angle)
 return {surface:zone(from.x,from.z), elevation:height(from.x,from.z),
  alongSlope:100*(east*forwardX+north*forwardZ),crossSlope:100*(east*forwardZ-north*forwardX)}
}
export const ballAt = positionOnFlight

// Coarse-to-fine search is exclusively for the recorded demo. Every candidate uses the game solver.
function shotTo(from, club, target, options, terminal){
 const heading=bearing(from,target)
 let bestAngle=heading, bestPower=.72, bestScore=Infinity
 const search=(a0,p0,da,dp,angles,powers)=>{
  for(let j=-angles;j<=angles;j++) for(let i=-powers;i<=powers;i++){
   const p=p0+i*dp
   if(p<.035 || p>1.000001)continue
   const a=a0+j*da
   const s=simulate(from,club,a,Math.min(1,p),{...options,record:false})
   const hit=s.status==='Holed', penalty=s.status==='Penalty'
   let score=distance(s.end,target)
   if(penalty) score+=500
   if(hit)score+=terminal==='cup'?-100+Math.abs(s.cupEntry.speed/(s.cupEntry.pace??1)-1.15):100
   else if(terminal==='fairway' && s.lie!=='Fairway') score+=25
   else if(terminal==='green'){
    if(s.lie!=='Green')score+=40
    if(!s.firstLanding || zone(s.firstLanding.x,s.firstLanding.z)!=='Green')score+=35
   }
   if(score < bestScore){bestScore=score;bestPower=Math.min(1,p);bestAngle=a}
  }
 }
 if(club.name==='Putter'){
  const estimated=clamp(Math.sqrt(2*distance(from,target)*.72)/club.speed,.04,.91)
  search(heading,estimated,.065,.054,6,7)
 }else search(heading,.70,.045,.06,5,5)
 for(const [da,dp,n] of [[.010,.015,5],[.0025,.004,4],[.0006,.0009,4],[.00015,.00022,3]]){
  if(bestScore< -99.98)break
  search(bestAngle,bestPower,da,dp,n,n)
 }
 return simulate(from,club,bestAngle,bestPower,options)
}
export function demoRound(weather={wind:hole.wind,wetness:0},practice='dry'){
 const distanceToPin=distance(tee)
 const forward=distanceToPin*.625
 const z=tee.z+Math.cos(bearing(tee))*forward
 const layup={x:centre(z),z}
 // On the crosswind practice round the stick is eased right, then held deeper
 // in successive bands. The search chooses where to aim; the solver decides the bend.
 const fade=practice==='breeze'
 const shape=fade?{shape:.77,shapeBands:[.32,.78,1]}:{shape:-.58}
 const drive=shotTo(tee,clubs[0],layup,{weather,...shape,spin:'standard'},'fairway')
 const aim=bearing(drive.end,pin)
 let approachTarget=pin
 for(const turn of [-.56,.56,1.5,-1.5,2.7]){
  const t={x:pin.x+5.35*Math.sin(aim+turn),z:pin.z+5.35*Math.cos(aim+turn)}
  if(zone(t.x,t.z)==='Green'){approachTarget=t;break}
 }
 const secondClub=distance(drive.end,approachTarget)>159?clubs[1]:clubs[2]
 const checkingIron={weather,shape:fade?-.59:.33,spin:'super-backspin'}
 let iron=shotTo(drive.end,secondClub,approachTarget,checkingIron,'green')
 if(fade&&iron.impactEvents[0]?.surface!=='Green'){
  const alternate=secondClub===clubs[1]?clubs[2]:clubs[1]
  const longerCarry=shotTo(drive.end,alternate,approachTarget,checkingIron,'green')
  if(longerCarry.impactEvents[0]?.surface==='Green'&&longerCarry.lie==='Green')iron=longerCarry
 }
 const putter=putterForDistance(clubs[4],distance(iron.end,pin))
 const putt=shotTo(iron.end,putter,pin,{weather},'cup')
 return [drive,iron,putt]
}
