// Coordinates for the visible ball and the fitted club. No solver quantities are changed.
import {height, normal, pin, smooth, zone} from './course.mjs'
import {golferWorld} from './boofio-placement.mjs'

export const physicalRadius=.02135
const fittedRadius=.021335

export function ballDisplay(state,radius,atAddress=false) {
 const address=state.address??state.ball
 const ball=atAddress?address:state.ball
 const floor=height(ball.x,ball.z)
 const moving=!atAddress&&state.inMotion
 const clearance=moving?(ball.y??floor+physicalRadius)-floor:physicalRadius
 // Keep the pin and liner visible throughout the actual cup drop.
 if(moving&&Math.hypot(ball.x-pin.x,ball.z-pin.z)<.066)
  return [ball.x,floor+clearance,ball.z]
 const teed=state.stroke===1&&state.club!=='Putter'&&zone(address.x,address.z)==='Tee'
 const peg=teed?.032*(moving?1-smooth(0,.12,state.clock??0):1):0
 const turfLift=Math.max(0,radius-physicalRadius)*(1-smooth(physicalRadius,.20,clearance))
 return [ball.x,floor+clearance+turfLift+peg,ball.z]
}

export function fittedStrikeWorld(localBall,state,radius) {
 const address=state.address??state.ball, up=normal(address.x,address.z)
 const center=ballDisplay(state,radius,true)
 const frame=golferWorld(localBall,center,state.aim??0,up)
 const centerHeight=(center[1]-height(address.x,address.z))*frame[5]
 // Keep the soles on the plane. A putter meets the enlarged display ball low
 // on its rear hemisphere, a driver meets a teed ball nearer its equator.
 const depth=Math.max(-.88*radius,Math.min(.88*radius,localBall[1]-centerHeight))
 const rear=Math.sqrt(radius*radius-depth*depth)
 for(let i=0;i<3;i++)frame[12+i]+=frame[i]*(fittedRadius-rear)+frame[4+i]*depth
 return frame
}
