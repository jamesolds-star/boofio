// Seconds on the presentation clock; world physics runs on its own fixed time step.
export const chargeSeconds=1.52
export const secondTapSeconds=.245
export const lockHoldSeconds=.50
export const strikeDelay=.25
export const puttLockSeconds=.95
export function shapingSeconds(power){return Math.max(.04,Math.min(1,power)*1.50)}
export function windupSeconds(putter){return putter ? .36 : .78}
export function shapeSegment(progress,power){
 const occupied=Math.ceil(Math.max(.025,Math.min(1,power))*3)
 return Math.min(occupied-1,Math.floor(Math.max(0,progress)*Math.min(1,power)*3))
}
// On-course tuning for one player. The area expands with an awkward lie or longer club.
export function shiftRisk(clubName,surface){
 if(clubName==='Putter')return 1
 const base={Driver:.89,'5 Iron':.91,'7 Iron':.93,Wedge:.94}[clubName]??.92
 return base-({Bunker:.19,Rough:.09,'Deep rough':.15,Fringe:.025}[surface]??0)
}
export function headingShift(power,threshold,sample){
 if(power<=threshold||threshold>=1)return 0
 const fraction=(power-threshold)/(1-threshold)
 return (sample*2-1)*fraction*fraction*2.0*Math.PI/180
}
export function flightBands(values,power){
 const n=shapeSegment(1,power)+1
 if(n===1)return [values[0],values[0],values[0]]
 if(n===2)return [values[0],(values[0]+values[1])/2,values[1]]
 return values.slice()
}

export function swingPose(clock,pre=.45){
 const unit=value=>Math.max(0,Math.min(1,value))
 return clock<0?.59*unit((clock+pre)/pre):.59+.41*unit(clock/.54)
}
