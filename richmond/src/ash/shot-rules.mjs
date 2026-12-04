// Golf distances and heights are metres. The live solver already knows the future:
// a flight event may inspect only samples and contacts whose presentation time passed.
export const reservedShot=Object.freeze({
 'FLT-013':'A hook and right-handed avatar are observable, but the current game has no practice-only round.',
 'LIE-004':'The mapped hole labels ordinary rough only; it provides no deep-rough surface.',
 'LIE-026':'The course, distance, club and dry preset are observable; the preset also awards career progress and does not establish a practice round.',
 'GRN-011':'The solver reports capture and near misses, but has no rejected rim-contact event.',
 'SNP-006':'A scouting view or a holed putt does not confirm the read and pressure described by the line.',
})
const finite=Number.isFinite
const valid=p=>p && finite(p.x) && finite(p.z)
const dist=(a,b)=>valid(a)&&valid(b)?Math.hypot(a.x-b.x,a.z-b.z):NaN
const projected=(p,o,x,z)=>valid(p)&&valid(o)?(p.x-o.x)*x+(p.z-o.z)*z:NaN
const isRough=name=>name==='Rough'||name==='Deep rough'
const isIron=name=>typeof name==='string'&&/iron/i.test(name)
const direction=(from,to)=>valid(from)&&valid(to)&&dist(from,to)>.001?Math.atan2(to.x-from.x,to.z-from.z):NaN
const signedTurn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const greenOrFringe=name=>name==='Green'||name==='Fringe'
const surface=(e,p)=>valid(p)&&typeof e.zone==='function'?e.zone(p.x,p.z):undefined
const level=(e,p)=>valid(p)&&typeof e.height==='function'?e.height(p.x,p.z):NaN
const rayPoint=(o,a,d)=>({x:o.x+d*Math.sin(a),z:o.z+d*Math.cos(a)})
const rawHistory=e=>(Array.isArray(e.history)?e.history:[]).filter(row=>row &&
 (!row.roundId||!e.roundId||row.roundId===e.roundId)&&(!row.holeId||!e.holeId||row.holeId===e.holeId)
).map(row=>row.shot??row).filter(s=>s!==e.shot && s.status && valid(s.from) && valid(s.end))
const factCache=new WeakMap()
function inside(points,p){
 if(!valid(p)||!Array.isArray(points)||points.length<3)return false
 let result=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  if(!Array.isArray(points[i])||!Array.isArray(points[j]))return false
  const [a,b]=points[i],[c,d]=points[j]
  if((b>p.z)!==(d>p.z) && p.x<(c-a)*(p.z-b)/(d-b)+a)result=!result
 }
 return result
}
function bunkerId(e,p){
 if(!valid(p)||surface(e,p)!=='Bunker')return undefined
 if(typeof e.bunkerAt==='function'){const b=e.bunkerAt(p.x,p.z);return typeof b==='string'?b:b?.osmId}
 const b=Array.isArray(e.bunkers)?e.bunkers.find(b=>inside(b?.points,p)):undefined
 return b?.osmId??b?.id
}
function nextToGreen(e,p){
 if(surface(e,p)!=='Bunker')return false
 if(dist(p,e.pin)<19)return true
 const b=Array.isArray(e.bunkers)?e.bunkers.find(b=>inside(b?.points,p)):undefined
 if(!b||!Array.isArray(e.greenPoints))return false
 return b.points.some(p=>Array.isArray(p)&&e.greenPoints.some(g=>Array.isArray(g)&&Math.hypot(g[0]-p[0],g[1]-p[1])<=10))
}
function visibleSamples(s,time){
 const points=[]
 for(const p of Array.isArray(s?.samples)?s.samples:[]){
  if(!p||!finite(p.t)||p.t>time)break
  if(valid(p)&&finite(p.y))points.push(p)
 }
 return points
}
function segmentProjection(a,b,p){
 const dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz
 const frac=den?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/den)):0
 return {x:a.x+frac*dx,z:a.z+frac*dz}
}
// Signed heading changes between substantial travelled chords, not a silhouette or a HUD request.
function curvature(points,minChord,minRadians){
 let last=points[0],previousHeading,early,nextTurn=0,left=0,right=0,span=0
 let leftThenRight=false,rightThenLeft=false
 for(let i=1;last&&i<points.length;i++){
  const p=points[i],step=dist(last,p)
  if(step<minChord)continue
  const angle=direction(last,p)
  if(previousHeading!==undefined){
   const turn=signedTurn(previousHeading,angle)
   if(Math.abs(turn)>.8)break
   const sign=turn>.00015?1:turn<-.00015?-1:0
   if(sign&&sign!==Math.sign(nextTurn))nextTurn=0
   nextTurn+=turn
   if(nextTurn>=minRadians){right=Math.max(right,nextTurn);if(early===-1)leftThenRight=true;early??=1}
   if(nextTurn<=-minRadians){left=Math.max(left,-nextTurn);if(early===1)rightThenLeft=true;early??=-1}
  }
  span+=step;last=p;previousHeading=angle
 }
 return {left:left>0,right:right>0,leftThenRight,rightThenLeft,span}
}
function inspectedPutt(e,points,pin,from,head){
 const s=Math.sin(head),c=Math.cos(head),gap=dist(from,pin)
 let minimum=Infinity,atPlane=NaN,largestLineError=0
 if(valid(pin))for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],near=segmentProjection(a,b,pin)
  minimum=Math.min(minimum,dist(near,pin))
  largestLineError=Math.max(largestLineError,Math.abs(projected(b,from,c,-s)))
  const u=projected(a,from,s,c),v=projected(b,from,s,c)
  if(!finite(atPlane)&&u<=gap && v>u && v>=gap){
   const f=(gap-u)/(v-u)
   atPlane=projected({x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f},pin,c,-s)
  }
 }
 let crossGrade=NaN
 if(valid(pin)&&finite(head)){
  crossGrade=(level(e,rayPoint(pin,head+Math.PI/2,.5))-level(e,rayPoint(pin,head-Math.PI/2,.5)))
 }
 const bend=curvature(points,Math.max(.18,Math.min(1.1,gap/9)),.038)
 const late=curvature(points.filter(p=>projected(p,from,s,c)>=gap*.47),Math.max(.13,Math.min(.70,gap/16)),.04)
 return {minimum,atPlane,crossGrade,bend,late,trackedLine:points.length>=2&&largestLineError<=.22}
}
function terminalEvent(e,s){
 if(!s||!finite(s.elapsed)||!valid(s.end))return false
 if(e.kind==='rest')return !finite(e.elapsed)||e.elapsed+1e-5>=s.elapsed
 // At the accepted rim entry the score is known; exclude unsettled external/predicted strokes.
 return (e.kind==='cup'||e.kind==='score') && s.status==='Holed' && finite(s.cupEntry?.time)&&finite(e.elapsed)&&e.elapsed+1e-5>=s.cupEntry.time
}
function factsFor(e){
 const shot=e.shot,isAddress=e.kind==='address',terminal=terminalEvent(e,shot)
 const from=isAddress?e.address:shot?.from
 const club=(isAddress?e.club?.name??e.club:shot?.club)??''
 const putter=club==='Putter',wedge=club==='Wedge',driver=club==='Driver'
 const pin=e.pin,aim=finite(e.aim)?e.aim:NaN,head=direction(from,pin)
 const stopped=terminal&&shot.status==='Stopped',holed=terminal&&shot.status==='Holed'&&finite(shot.cupEntry?.time)
 const active=e.kind==='flight'||e.kind==='impact'
 const time=terminal?Math.min(finite(e.elapsed)?e.elapsed:shot.elapsed,shot.elapsed):active&&finite(e.elapsed)?e.elapsed:-1
 const points=visibleSamples(shot,time)
 const impacts=(Array.isArray(shot?.impactEvents)?shot.impactEvents:[]).filter(p=>valid(p)&&finite(p.time)&&p.time<=time+1e-6)
 const landing=impacts[0],air=putter?[]:points.filter(p=>!landing||p.t<=landing.time)
 const airShape=curvature(air,4,.05)
 const baseLevel=level(e,from),lastAir=air.at(-1)
 const high=air.length?air.reduce((top,p)=>Math.max(top,p.y),-Infinity)-baseLevel:NaN
 const startDistance=dist(from,pin),endDistance=terminal?dist(shot.end,pin):NaN
 const startLie=surface(e,from),endLie=terminal?shot.lie:undefined
 const history=rawHistory(e),previous=history.at(-1)
 const wind=e.weather?.wind??shot?.wind
 const wx=Array.isArray(wind)&&finite(wind[0])?wind[0]:NaN
 const wz=Array.isArray(wind)&&finite(wind[1])?wind[1]:NaN
 const windForward=wx*Math.sin(aim)+wz*Math.cos(aim),windRight=wx*Math.cos(aim)-wz*Math.sin(aim)
 const neutral=Array.isArray(shot?.shapeBands)&&shot.shapeBands.length===3&&shot.shapeBands.every(v=>Math.abs(v)<.06)
 const slope=putter&&startDistance>.10?(level(e,pin)-baseLevel)/startDistance:NaN
 const end=terminal?shot.end:undefined,forward=projected(end,pin,Math.sin(head),Math.cos(head)),cross=projected(end,pin,Math.cos(head),-Math.sin(head))
 const intendedGreen=surface(e,e.aimPoint)==='Green'||dist(e.aimPoint,pin)<.75
 const approach=!putter && !driver && (isIron(club)||wedge) && startLie!=='Tee' && intendedGreen
 const greensideBunker=stopped && nextToGreen(e,end)
 const startBunkerId=bunkerId(e,from),endBunkerId=terminal?bunkerId(e,end):undefined
 const bunkerEscape=stopped && startLie==='Bunker'&&endLie==='Green'
 const pointsOnGround=terminal&&landing?points.filter(p=>p.t>=landing.time):[]
 // Project along the actual carry line: a downhill sideways release is not a pullback.
 const carryAngle=landing?direction(from,landing):NaN
 const alongX=Math.sin(carryAngle),alongZ=Math.cos(carryAngle)
 let maxForward=0,maxRadial=0
 for(const p of pointsOnGround){
  maxForward=Math.max(maxForward,projected(p,landing,alongX,alongZ))
  maxRadial=Math.max(maxRadial,dist(p,from))
 }
 const reversal=landing&&pointsOnGround.length>1?
  Math.min(maxForward-projected(end,landing,alongX,alongZ),maxRadial-dist(from,end)):NaN
 const puttPoints=putter&&terminal?points.filter(p=>!holed||p.t<shot.cupEntry.time):[]
 const pRead=putter&&terminal?inspectedPutt(e,puttPoints,pin,from,head):{}
 const nearMiss=stopped && putter && pRead.minimum>=.054 && pRead.minimum<=.105
 // A flown-over approach can be checked against the projected map footprint only once it settles.
 const crossing=approach&&stopped&&!greenOrFringe(endLie)&&Array.isArray(e.greenPoints)&&e.greenPoints.length>=3&&valid(from)&&finite(head) ?
  e.greenPoints.filter(p=>Array.isArray(p)&&p.every(finite)).map(([x,z])=>projected({x,z},pin,Math.sin(head),Math.cos(head))):[]
 const reachedGreen=crossing.length>0&&air.some(p=>inside(e.greenPoints,p))
 const flewOver=approach&&stopped&&crossing.length>0&& endLie!=='Green'&& forward>Math.max(...crossing)+.5&&
  reachedGreen&&landing&&projected(landing,pin,Math.sin(head),Math.cos(head))>Math.max(...crossing)
 const cameUpShort=approach&&stopped&&!greenOrFringe(endLie)&&!reachedGreen&&crossing.length>0&&forward<Math.min(...crossing)-2
 const lateral=valid(end)?projected(end,from,Math.cos(aim),-Math.sin(aim)):NaN
 const drift=lastAir?projected(lastAir,from,Math.cos(aim),-Math.sin(aim)):NaN
 const straightDrive=driver&&stopped&&startLie==='Tee'&&endLie==='Fairway'&&shot.carry>=150&&Math.abs(lateral)<=4&&
  air.length>2&&air.every(p=>Math.abs(projected(p,from,Math.cos(aim),-Math.sin(aim)))<=4)
 const dryFairway=stopped && endLie==='Fairway' && landing?.surface==='Fairway' && shot.wetness===0 &&
  finite(e.weather?.rainMmH)&&e.weather.rainMmH===0&&shot.groundRoll>=12 && pointsOnGround.length>1 && pointsOnGround.every(p=>surface(e,p)==='Fairway')
 const checked=wedge&&stopped&&endLie==='Green'&&landing?.surface==='Green'&&impacts.length>=2 &&
  landing.speed>8&&finite(impacts[1].speed)&&impacts[1].speed<=landing.speed*.37&&dist(landing,end)<3
 const pntSpan=air.length?dist(air[0],lastAir):0
 const airborne=active&&Array.isArray(shot?.impactEvents)&&!landing&&!putter&&air.length>1&&lastAir.y>level(e,lastAir)+.4
 const neutralRightDrift=neutral&&windRight>=2&&drift>2.5&&pntSpan>32&&airShape.right&&
  finite(shot.angle)&&finite(aim)&&Math.abs(signedTurn(shot.angle,aim))<.025
 const tapIn=stopped&&endLie==='Green'&&endDistance<=.8
 const pastCupLong=stopped&&putter&&forward>=1.25&&pRead.minimum<=.70
 const puttingGradePoints=valid(from)&&finite(head)&&startDistance>1 && typeof e.height==='function'
 const downhillPutt=putter&&startLie==='Green'&&puttingGradePoints&&slope<=-.008
 const parSave=holed&&finite(e.par)&&e.strokes===e.par&&history.some(s=>s.status==='Stopped'&&s.lie==='Green'&&surface(e,s.from)==='Bunker')
 return {terminal,stopped,holed,active,airborne,putter,wedge,driver,approach,from,end,head,aim,pin,club,points,landing,impacts,air,airShape,
  leftCurve:airShape.left,rightCurve:airShape.right,high,pntSpan,lastAir,windForward,windRight,crosswindRight:windRight>=2,neutralRightDrift,
  startDistance,endDistance,startLie,endLie,history,previous,forward,cross,reversal,pRead,nearMiss,slope,checked,dryFairway,intendedGreen,
  flewOver,cameUpShort,straightDrive,pointsOnGround,lateral,drift,downhillPutt,parSave,tapIn,pastCupLong,
  uphillPutt:putter&&startLie==='Green'&&puttingGradePoints&&slope>=.008,driveFairway:driver&&startLie==='Tee'&&stopped&&endLie==='Fairway',
  fairwayRest:stopped&&endLie==='Fairway',roughRest:stopped&&isRough(endLie),
  roughRecovery:stopped&&isRough(startLie)&&(endLie==='Green'||endLie==='Fairway'),startBunkerId,endBunkerId,bunkerId:endBunkerId,
  greensideBunker,bunkerEscape,greensideEscape:bunkerEscape&&nextToGreen(e,from),pullback:stopped&&!putter&&reversal>=.5,
  puttHoled:holed&&putter,puttBreak:holed&&putter&&(pRead.bend.left||pRead.bend.right)}
}
// Useful to the callback director as well as individual cues. No session state is retained here.
export function shotFacts(e={}){
 if(!e||typeof e!=='object')return factsFor({})
 if(!factCache.has(e))factCache.set(e,factsFor(e))
 return factCache.get(e)
}
function addressIds(e,f){
 const ids=[],add=(id,on)=>{if(on)ids.push(id)}
 const p=f.previous, green=f.startLie==='Green'
 add('LIE-024',p?.status==='Penalty'&&dist(f.from,p.from)<.12)
 add('LIE-009',f.wedge&&nextToGreen(e,f.from))
 add('LIE-007',f.putter&&f.startLie==='Fringe'&&f.intendedGreen)
 add('GRN-012',f.putter&&green&&f.startDistance<=.8&&p?.club==='Putter'&&p.status==='Stopped'&&dist(f.from,p.end)<.12)
 add('GRN-001',f.uphillPutt);add('GRN-002',f.downhillPutt)
 return ids
}
function flightIds(e,f){
 const ids=[],add=(id,on)=>{if(on)ids.push(id)}
 const s=e.shot
 if(!s||f.putter)return ids
 if(e.kind==='impact'&&e.impact&&f.impacts.length===1&&Math.abs(e.impact.time-f.landing.time)<.001&&nextToGreen(e,f.landing))add('SNP-004',f.landing.surface==='Bunker')
 if(!f.airborne)return ids
 const initial=f.air.find(p=>dist(p,f.from)>=8),decided=initial&&valid(e.aimPoint)&&f.pntSpan>42
 // Compare final visible tangent against the direction that remains to the chosen target.
 const early=f.air.find(p=>dist(p,f.from)>=f.pntSpan*.60)
 const targetLine=direction(f.from,e.aimPoint)
 const originalMiss=p=>projected(p,f.from,Math.cos(targetLine),-Math.sin(targetLine))
 const aimError=decided&&early?Math.abs(signedTurn(direction(early,f.lastAir),direction(f.lastAir,e.aimPoint))):Infinity
 const prevMiss=decided&&early?originalMiss(early):NaN, nowMiss=decided?originalMiss(f.lastAir):NaN
 add('FLT-002',f.airShape.leftThenRight)
 add('FLT-001',decided&&s.shapeBands?.some(v=>v>.2)&&f.rightCurve&&prevMiss<-.9&&Math.abs(nowMiss)<Math.abs(prevMiss)-.3&&aimError<.16)
 add('SNP-007',e.handedness==='right'&&decided&&s.shapeBands?.some(v=>v<-.2)&&f.leftCurve&&prevMiss>.9&&Math.abs(nowMiss)<Math.abs(prevMiss)-.3&&aimError<.16)
 add('FLT-007',f.neutralRightDrift)
 add('FLT-005',f.driver&&s.power>=.80&&e.elapsed>=4.8)
 add('FLT-004',f.high>=28)
 return ids
}
export function shotCandidates(e={}){
 if(!e||!['address','impact','flight','rest','cup'].includes(e.kind)||
  e.replay||e.hidden||e.muted||e.paused||e.fast||(e.venue&&e.venue!=='course')||
  (e.playerId&&e.playerId!=='player'))return []
 const f=shotFacts(e),s=e.shot
 if(e.kind==='address')return addressIds(e,f)
 if(e.kind==='flight'||e.kind==='impact')return flightIds(e,f)
 if(!f.terminal||!s)return []
 const ids=[],add=(id,on)=>{if(on)ids.push(id)}
 if(s.status==='Penalty'){
  add('LIE-022',s.penaltyReason==='Water'&&surface(e,s.end)==='Water')
  add('LIE-023',s.penaltyReason==='Out of bounds')
  return ids
 }
 if(f.holed){
  if(f.putter){
   add('GRN-013',f.pRead.bend.leftThenRight||f.pRead.bend.rightThenLeft)
   add('GRN-018',f.puttBreak);add('GRN-014',f.startDistance>3)
  }
  return ids
 }
 if(!f.stopped)return ids
 if(f.putter){
  const p=f.pRead
  const onLine=Math.abs(f.cross)<.12&&p.trackedLine
  add('GRN-016',f.forward<-.054&&f.endDistance<=.054+.0427&&Math.abs(f.cross)<.035)
  add('GRN-005',f.startDistance>=8&&f.tapIn)
  add('GRN-010',f.nearMiss);add('SNP-005',f.nearMiss&&p.minimum<=.085)
  add('GRN-004',f.uphillPutt&&p.bend.left)
  add('GRN-003',p.late.right)
  add('GRN-006',Math.abs(p.crossGrade)>=.012&&p.atPlane*p.crossGrade>0&&Math.abs(p.atPlane)>=.08&&Math.abs(p.atPlane)<.8)
  add('GRN-007',Math.abs(p.crossGrade)>=.012&&p.atPlane*p.crossGrade<0&&Math.abs(p.atPlane)>=.08&&Math.abs(p.atPlane)<.8)
  add('GRN-009',f.pastCupLong&&p.minimum<.24)
  add('GRN-017',f.pastCupLong)
  add('SNP-003',onLine&&f.startDistance<=3.5&&f.forward<-.09)
  add('GRN-008',onLine&&f.forward<-.09&&f.endDistance<Math.min(f.startDistance*.45,1.7))
  add('GRN-015',onLine&&f.forward<-.09&&f.endDistance<2.7)
  return ids
 }
 const a=f.approach,highWedge=f.wedge&&f.high>=8
 const pinHigh=a&&Math.abs(f.forward)<=1.4&&Math.abs(f.cross)>=1.8
 add('LIE-027',f.club==='7 Iron'&&a&&f.endLie==='Green'&&f.endDistance>=3&&f.endDistance<4)
 add('LIE-012',f.bunkerEscape&&f.tapIn);add('LIE-011',f.bunkerEscape)
 add('LIE-010',!!f.startBunkerId&&f.startBunkerId===f.endBunkerId)
 add('LIE-013',f.startLie==='Bunker'&&f.flewOver)
 add('LIE-021',a&&s.spin?.includes('backspin')&&f.reversal>=1)
 add('LIE-016',f.wedge&&f.pullback)
 add('LIE-015',f.checked&&f.impacts.length===2)
 add('SNP-002',f.checked)
 add('LIE-020',a&&f.wedge&&f.tapIn)
 add('LIE-014',highWedge&&f.endLie==='Green'&&f.landing?.surface==='Green'&&dist(f.landing,f.end)<=2)
 add('LIE-025',f.endLie==='Green'&&f.landing?.surface==='Green'&&e.weather?.rainMmH>.025&&s.wetness>.35&&finite(s.roll)&&s.roll<=2.2)
 add('LIE-019',f.wedge&&f.cameUpShort)
 add('LIE-018',pinHigh);add('SNP-001',pinHigh)
 add('LIE-006',a&&f.endLie==='Fringe')
 add('LIE-005',isRough(f.landing?.surface)&&isRough(f.endLie)&&finite(s.roll)&&s.roll<=2.5)
 add('LIE-017',s.spin?.includes('topspin')&&s.groundRoll>=6&&s.roll>=11)
 add('LIE-003',f.roughRest&&!isRough(f.startLie)&&f.history.some(h=>h.status==='Stopped'&&isRough(h.lie)))
 add('LIE-001',f.roughRecovery&&f.endLie==='Fairway')
 add('LIE-008',f.endLie==='Bunker');add('LIE-002',f.roughRest)
 add('FLT-006',f.lateral< -20&&Math.abs(f.lateral)>s.carry*.105)
 add('FLT-011',f.flewOver)
 add('FLT-012',f.cameUpShort&&f.endDistance>=25)
 add('FLT-009',f.straightDrive&&s.carry>=180&&typeof e.centre==='function'&&Math.abs(f.end.x-e.centre(f.end.z))<3.5)
 add('FLT-008',f.straightDrive&&f.landing?.surface==='Fairway')
 add('FLT-010',f.driver&&s.carry>=200)
 add('FLT-014',f.dryFairway)
 add('FLT-003',!f.wedge&&f.windForward<=-3&&s.carry>=70&&f.high>0&&f.high<=10&&s.heightBands?.some(v=>v<-.25))
 return ids
}
