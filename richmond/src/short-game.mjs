import {bearing,distance,pin,simulate,zone} from './course.mjs'

// Conservative local tap-in radius. The Switch publishes the action but
// does not document its distance or grade cutoffs.
export const tapInMetres=.8
export function canTapIn(from){return distance(from,pin)<=tapInMetres&&zone(from.x,from.z)==='Green'}
export function tapInStroke(from,putter,weather,putting){
 // Use the live cup, turf and incline solver so the animation is continuous
 // from this lie. Search from a positive pace that would roll just past the lip.
 const line=bearing(from,pin),metres=distance(from,pin)
 for(const extra of [.19,.31,.065,.48,.75]){
  const power=Math.min(1,(metres+extra)/putter.puttRangeMetres)
  for(const adjust of [0,-.035,.035,-.10,.10,-.21,.21]){
   const aim=line+adjust
   const preview=simulate(from,putter,aim,power,{weather,putting,record:false})
   if(preview.status==='Holed')return {aim,power}
  }
 }
 return null
}
export function halfWedge(club){
 // Calibrated on a level dry lie for half the carry of this wedge.
 return {...club,speed:club.speed*.6215,range:Math.round(club.range/2)}
}
