// Small address overlays for the fitted golfer. The supplied pose and its club remain immutable.
const clamp = x => Math.max(0, Math.min(1, x))
const ease = x => { const t=clamp(x); return t*t*(3-2*t) }
const windowed = (t,start,peak,end,done) => ease((t-start)/(peak-start))*(1-ease((t-end)/(done-end)))
const secondsPerSample = 1/24
const settleSeconds = .26

function mul(a,b) {
  const [x,y,z,w]=a,[u,v,s,t]=b
  return [w*u+x*t+y*s-z*v,w*v-x*s+y*t+z*u,w*s+x*v-y*u+z*t,w*t-x*u-y*v-z*s]
}
const inverse = q => [-q[0],-q[1],-q[2],q[3]]
const rotate = (q,v) => mul(mul(q,[...v,0]),inverse(q)).slice(0,3)
function axis(which,degrees) {
  const t=degrees*Math.PI/360,q=[0,0,0,Math.cos(t)]
  q[which]=Math.sin(t)
  return q
}
const plus=(a,b)=>a.map((v,i)=>v+b[i])
const minus=(a,b)=>a.map((v,i)=>v-b[i])

function cues(seconds) {
  // The golfer looks up along the line once shortly after arriving at the lie.
  // Later glances are spaced further apart; breath continues between them.
  const cycle = seconds<6 ? seconds : (seconds-6)%11.8-3.1
  const gaze = windowed(cycle,1.00,1.63,2.12,2.83)
  const breathe = Math.sin(seconds*Math.PI*2/4.2)*ease(seconds/.45)
  const fingers = windowed(cycle,.17,.46,.52,.94)+.65*windowed(cycle,2.88,3.09,3.15,3.61)
  // A look back at the hole, a sideways thought, then the chin settles on the ball.
  const aside=windowed(cycle,3.63,4.09,4.45,5.08)
  const nod=windowed(cycle,.28,.64,.80,1.19)
  // Rehearse the takeaway, settle, glance up, then make one smaller rehearsal.
  const waggle=windowed(cycle,.28,.72,.76,1.12)+.62*windowed(cycle,2.89,3.21,3.26,3.61)
  return [gaze,breathe,fingers,aside,nod,waggle]
}
function overlay(pose, amount, type) {
  const [gaze,breath,grip,aside=0,nod=0,waggle=0] = amount
  if(amount.every(value=>Math.abs(value)<1e-8))return pose
  const joints=pose.joints.slice()
  const chest=joints[4]
  const breathRotation=mul(axis(0,-2.45*breath),axis(1,1.45*gaze-1.25*aside))
  const chestShift=[.0032*aside,.0034*breath,.0027*breath]
  joints[4]={...chest,translation:plus(chest.translation,chestShift),rotation:mul(chest.rotation,breathRotation)}

  // Move both arms and the held club as one frame about the shoulder midpoint.
  // The feet, ball and unanimated head stay completely independent of the waggle.
  let club=pose.club
  const halfSpan=plus(joints[20].translation,joints[37].translation).map(n=>n*.5)
  let shoulderTurn=[0,0,0,1]
  if(waggle>1e-8){
    let chestQ=[0,0,0,1], chestP=[0,0,0]
    for(let i=0;i<=4;i++){
      chestP=plus(chestP,rotate(chestQ,pose.joints[i].translation))
      chestQ=mul(chestQ,pose.joints[i].rotation)
    }
    const pivot=plus(chestP,rotate(chestQ,halfSpan))
    const amplitude=({driver:1,iron:.86,wedge:.65,putter:.34})[type]??1
    const turn=mul(axis(2,-5.6*waggle*amplitude),axis(0,-3.5*waggle*amplitude))
    shoulderTurn=mul(inverse(chestQ),mul(turn,chestQ))
    club={...club,translation:plus(pivot,rotate(turn,minus(club.translation,pivot))),rotation:mul(turn,club.rotation)}
  }
  // Compensate the two clavicles for breathing. Position and orientation of each
  // palm relative to the shaft stay exact throughout the two-handed rehearsal.
  const chestLocalShift=rotate(inverse(chest.rotation),chestShift)
  const cancel=inverse(breathRotation)
  for(const i of [20,37]) {
    const j=joints[i]
    const shoulder=plus(halfSpan,rotate(shoulderTurn,minus(j.translation,halfSpan)))
    joints[i]={...j,translation:rotate(cancel,minus(shoulder,chestLocalShift)),rotation:mul(cancel,mul(shoulderTurn,j.rotation))}
  }
  const head=joints[5],look=type==='putter'?23:34
  joints[5]={...head,rotation:mul(head.rotation,mul(axis(1,look*gaze-12*aside),mul(axis(0,-12.5*gaze+2.9*nod+.7*breath),axis(2,4*aside))))}
  // Brows move independently of the grip and support the sleepy, asymmetric expression.
  for(const [index,amount] of [[8,.0027*gaze+.0015*aside],[11,.002*gaze-.001*aside]]){
    if(Math.abs(amount)>.00001){const j=joints[index];joints[index]={...j,translation:plus(j.translation,[0,amount,0])}}
  }
  if(Math.abs(grip)>.0001) {
    for(const [i,deg] of [[24,-3],[26,-3.7],[28,-4.0],[32,-2],[41,1.8],[43,2.9],[45,3.4],[49,1.2]]) {
      const j=joints[i];joints[i]={...j,rotation:mul(j.rotation,axis(2,deg*grip))}
    }
  }
  return {...pose,joints,club}
}

export function createAddressAnimator(){
  let typeKey,readyAt,releaseAt,lastTime,latest=[0,0,0],tickKey,lastPose,lastBase
  function clear(){
    readyAt=undefined;releaseAt=undefined;latest=[0,0,0];tickKey=undefined;lastPose=undefined;lastBase=undefined
  }
  function cached(key,base,type,weights) {
    if(lastBase!==base||tickKey!==key) {
      lastBase=base;lastPose=overlay(base,weights,type);tickKey=key
    }
    return lastPose
  }
  return function addressFrame(base,{time,phase,type,swingPhase=0,reducedMotion=false}) {
    if(!Number.isFinite(time)||reducedMotion){clear();return base}
    if(type!==typeKey || time<lastTime || time-lastTime>1.5)clear()
    lastTime=time;typeKey=type
    if(phase==='ready' && swingPhase===0) {
      if(readyAt===undefined){readyAt=time;tickKey=undefined}
      releaseAt=undefined
      const tick=Math.floor((time-readyAt)/secondsPerSample+1e-8)
      if(lastBase===base && tickKey===tick)return lastPose
      latest=cues(tick*secondsPerSample)
      return cached(tick,base,type,latest)
    }
    if(readyAt!==undefined){readyAt=undefined;releaseAt=time;tickKey=undefined}
    if(releaseAt===undefined || !['charging','shaping','swing'].includes(phase) || swingPhase>=.14){
      if(lastPose!==undefined||releaseAt!==undefined)clear()
      return base
    }
    const elapsed=time-releaseAt
    if(elapsed>=settleSeconds){clear();return base}
    const tick=Math.floor(elapsed/secondsPerSample+1e-8)
    const fade=(1-ease(tick*secondsPerSample/settleSeconds))*(1-ease(swingPhase/.14))
    return cached(-1-tick,base,type,latest.map(x=>x*fade))
  }
}
