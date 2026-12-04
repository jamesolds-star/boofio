// Staged physics only. The survey crop is a coverage boundary, not a golf ruling.
import {solveFlight,positionOnFlight} from '../richmond/src/ball-flight.mjs'
import {clubs,putterForDistance} from '../richmond/src/course.mjs'
import {pin,bounds,inside,height,normal,zone} from './prince7.mjs'

export {positionOnFlight}

class UnmappedSample extends Error {
  constructor(x,z){super('No mapped terrain at the requested flight sample.');this.point={x,z}}
}

function boundaryCrossing(start,end){
  const dx=end.x-start.x,dz=end.z-start.z
  const fractions=[1]
  if(end.x<bounds.minX)fractions.push((bounds.minX-start.x)/dx)
  if(end.x>bounds.maxX)fractions.push((bounds.maxX-start.x)/dx)
  if(end.z<bounds.minZ)fractions.push((bounds.minZ-start.z)/dz)
  if(end.z>bounds.maxZ)fractions.push((bounds.maxZ-start.z)/dz)
  const t=Math.min(...fractions)
  return {x:Math.max(bounds.minX,Math.min(bounds.maxX,start.x+t*dx)),
          z:Math.max(bounds.minZ,Math.min(bounds.maxZ,start.z+t*dz))}
}

/** The same public club, aim, meter, spin and weather inputs used at Richmond 8.
 * Angles use radians from local +Z. Wind is a local [x,z] vector in m/s.
 * A coverage result has no simulated endpoint, penalty, or guessed off-survey height.
 */
export function playPrince7(from,input,weather={},options={}){
  if(!Number.isFinite(from?.x)||!Number.isFinite(from?.z))throw new TypeError('Expected finite from.x and from.z.')
  if(!inside(from.x,from.z))return {kind:'outside-survey',from:{x:from.x,z:from.z}}
  const {club:name,angle,power,spin='standard',shape=0,shapeBands,heightBands,rangeFeet='auto'}=input
  if(!Number.isFinite(angle)||!Number.isFinite(power)||power<0||power>1)throw new RangeError('Expected finite aim and a power fraction from 0 to 1.')
  const baseClub=clubs.find(c=>c.name===name)
  if(!baseClub)throw new RangeError('Unknown course club '+name)
  const club=name==='Putter'?putterForDistance(baseClub,Math.hypot(from.x-pin.x,from.z-pin.z),rangeFeet):baseClub
  let lastX=from.x,lastZ=from.z
  function requireMapped(sample,x,z){
    const value=sample(x,z)
    if(value===null)throw new UnmappedSample(x,z)
    return value
  }
  const terrain={pin,bounds,wind:[0,0],height:(x,z)=>requireMapped(height,x,z),
    normal:(x,z)=>requireMapped(normal,x,z),zone(x,z){
    // Every prospective integration step requests its surface before elevation.
    // Stop at the first airborne or rolling sample that leaves measured coverage.
    const surface=requireMapped(zone,x,z)
    lastX=x;lastZ=z
    return surface
  }}
  try{
    const shot=solveFlight(terrain,{x:from.x,z:from.z},club,angle,power,
      {spin,shape,shapeBands,heightBands,weather,record:options.record!==false})
    return {kind:'played',shot}
  }catch(error){
    if(!(error instanceof UnmappedSample))throw error
    const lastInside={x:lastX,z:lastZ}
    return {kind:'survey-edge',lastInside,edge:boundaryCrossing(lastInside,error.point),attempted:error.point}
  }
}
