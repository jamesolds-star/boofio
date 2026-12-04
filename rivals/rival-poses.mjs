// Original cub golfers. Local space is metres, Y up, Z toward the ball, X down the target line.
import { RIGS, SOCKETS } from './rival-pose-data.mjs'

export const RIVAL_IMPACT_PHASE = .68
const TAU = Math.PI * 2
const plus = (a,b) => a.map((v,i) => v + b[i])
const minus = (a,b) => a.map((v,i) => v - b[i])
const times = (v,s) => v.map(x => x * s)
const dot = (a,b) => a.reduce((s,x,i) => s + x*b[i],0)
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const norm = v => Math.hypot(...v)
const normalized = v => times(v,1/(norm(v)||1))
const inverse = q => [-q[0],-q[1],-q[2],q[3]]
function compose(a,b) {
  const u=a.slice(0,3), v=b.slice(0,3)
  return [...plus(plus(times(u,b[3]),times(v,a[3])),cross(u,v)), a[3]*b[3]-dot(u,v)]
}
function rotate(q,v) {
  const xyz=q.slice(0,3), t=times(cross(xyz,v),2)
  return plus(v,plus(times(t,q[3]),cross(xyz,t)))
}
function angle(axis,degrees) {
  const h=TAU*degrees/720
  return [...times(normalized(axis),Math.sin(h)),Math.cos(h)]
}
function align(from,to) {
  const a=normalized(from), b=normalized(to), d=dot(a,b)
  if (d < -.999999) return angle(cross(a,Math.abs(a[1])<.8?[0,1,0]:[1,0,0]),180)
  return normalized([...cross(a,b),1+d])
}

// The replay offers a short address before takeaway. Each cub makes a distinct
// head-only read there. The neck chain is a sibling of both clavicles.
export function rivalAddressIdle(base,id,secondsToTakeaway,reducedMotion=false) {
  if (reducedMotion || !Number.isFinite(secondsToTakeaway) || secondsToTakeaway<=.035 ||
      secondsToTakeaway>=.60 || !Object.hasOwn(RIGS,id)) return base
  const t=(.60-secondsToTakeaway)/(.60-.035)
  const bell=Math.sin(Math.PI*t)**2
  let pitch,yaw,tilt
  if (id==='clementine') {
    // Lift the visor and take one confident look down the target line.
    pitch=-9*bell; yaw=33*bell; tilt=-3*bell
  } else if (id==='kush') {
    // A deliberate, sighting-eye dip to check the alignment of the face.
    pitch=20*bell; yaw=6*bell; tilt=15*bell
  } else {
    // Trace the intended curve with a cocked cap, turning as the chin rises.
    pitch=-5*bell; yaw=(18-37*t)*bell; tilt=-23*bell
  }
  const joints=base.joints.slice()
  for (const [bone,fraction] of [['neck',.58],['head',.42]]) {
    const i=RIGS[id].names.indexOf(bone)
    const delta=compose(angle([0,1,0],yaw*fraction),
      compose(angle([1,0,0],pitch*fraction),angle([0,0,1],tilt*fraction)))
    joints[i]={...joints[i],rotation:normalized(compose(joints[i].rotation,delta))}
  }
  return {...base,joints}
}

// Shape-preserving cubic tangents carry the club through contact at continuous speed.
function curve(keys,t) {
  if (t<=keys[0][0]) return keys[0][1]
  if (t>=keys.at(-1)[0]) return keys.at(-1)[1]
  const i=keys.findIndex(key=>key[0]>=t)-1
  const rate=j=>(keys[j+1][1]-keys[j][1])/(keys[j+1][0]-keys[j][0])
  const tangent=j=>{
    if (j===0 || j===keys.length-1) return 0
    const a=rate(j-1), b=rate(j)
    return a*b<=0?0:2*a*b/(a+b)
  }
  const h=keys[i+1][0]-keys[i][0], s=(t-keys[i][0])/h, u=1-s
  return u*u*(1+2*s)*keys[i][1]+s*u*u*h*tangent(i)+s*s*(3-2*s)*keys[i+1][1]-s*s*u*h*tangent(i+1)
}
const arc = [[0,0],[.06,0],[.25,-27],[.45,-80],[.53,-96],[.59,-75],[.635,-44],[.68,0],[.75,56],[.86,94],[.97,105],[1,105]]
const hinge = [[0,0],[.18,0],[.37,-28],[.50,-56],[.57,-64],[.62,-46],[.655,-18],[.68,0],[.75,10],[.88,50],[.97,61],[1,61]]
const puttArc = [[0,0],[.07,0],[.30,-7],[.46,-12],[.56,-9],[.68,0],[.82,11],[.96,17],[1,17]]
const turn = [[0,0],[.16,-5],[.39,-31],[.53,-42],[.59,-28],[.68,0],[.8,40],[.96,55],[1,55]]
const hipUnwind = [[0,0],[.18,-3],[.42,-15],[.52,-19],[.59,-9],[.63,2],[.68,12],[.82,28],[.97,33],[1,33]]
const weightShift = [[0,0],[.20,-.004],[.52,-.021],[.59,-.010],[.68,.013],[.83,.033],[.97,.040],[1,.040]]
const form = {
  clementine:{length:1.035,hinge:1.03,turn:1,plane:.46},
  kush:{length:.92,hinge:.85,turn:.9,plane:.42},
  haze:{length:1,hinge:1.12,turn:1.05,plane:.52}
}
const swing = {
  driver:{width:1,hinge:1,tee:.050,duration:1.60},
  iron:{width:.91,hinge:.9,tee:.021335,duration:1.48},
  wedge:{width:.65,hinge:.65,tee:.021335,duration:1.26},
  putter:{width:0,hinge:0,tee:.021335,duration:1.06}
}
function category(name) {
  const key=String(name).toLowerCase().replace(/[ _-]/g,'')
  if (/^(?:[1-9])?iron$/.test(key)) return 'iron'
  if (Object.hasOwn(swing,key)) return key
  throw new RangeError('Expected driver, iron, wedge or putter.')
}
function globals(joints,parents) {
  const p=[], q=[]
  for (let i=0;i<joints.length;i++) {
    const up=parents[i], j=joints[i]
    q[i]=up<0?j.rotation:compose(q[up],j.rotation)
    p[i]=up<0?j.translation:plus(p[up],rotate(q[up],j.translation))
  }
  return {p,q}
}

/** Build once per cub. A sample returns a fresh pose in original glTF skin order.
 *  restNodes is optional and can verify a loaded skin's joint names before binding. */
export function createRivalSampler(id,restNodes) {
  const key=String(id).toLowerCase()
  if (!Object.hasOwn(RIGS,key)) throw new RangeError('Unknown rival golfer.')
  const rig=RIGS[key], style=form[key], index=Object.fromEntries(rig.names.map((n,i)=>[n,i]))
  if (restNodes && (restNodes.length!==rig.names.length || rig.names.some((name,i)=>name!==restNodes[i].name))) {
    throw new Error('The loaded skin does not match the rival address rig.')
  }
  const {parents,offsets}=rig, neutral=rig.neutral.map(normalized)
  const baseJoints=rig.names.map((name,i)=>({name,translation:offsets[i],rotation:neutral[i]}))
  const neutralWorld=globals(baseJoints,parents)
  const arms=['L','R'].map((side,i)=>{
    const upper=index[side+'_upperarm'], fore=index[side+'_forearm'], hand=index[side+'_hand'], palm=index[side+'_palm_socket']
    return {upper,fore,hand,palm,glove:neutralWorld.q[hand],pole:[i?-.15:.15,-.035,-.17],trail:i===1}
  })
  const legs=['L','R'].map(side=>{
    const thigh=index[side+'_thigh'], shin=index[side+'_shin'], foot=index[side+'_foot']
    const hip=neutralWorld.p[thigh], knee=neutralWorld.p[shin], ankle=neutralWorld.p[foot]
    const dir=normalized(minus(ankle,hip)), upper=minus(knee,hip)
    return {thigh,shin,foot,ankle,upper,lower:minus(ankle,knee),
      pole:normalized(minus(upper,times(dir,dot(dir,upper)))),a:norm(upper),b:norm(minus(ankle,knee))}
  })
  return function sample(clubName,phase) {
    if (!Number.isFinite(phase)) throw new RangeError('Expected a finite swing phase.')
    const type=category(clubName), c=swing[type], sockets=SOCKETS[type], putt=type==='putter'
    const t=Math.max(0,Math.min(1,phase)), s=rig.scale
    const motion=putt?curve(puttArc,t):curve(arc,t)*c.width*style.length
    const lag=curve(hinge,t)*c.hinge*style.hinge, yaw=curve(turn,t)*c.width*style.turn
    const axis=normalized([0,putt?.09:style.plane,1])
    const arcQ=angle(axis,motion), clubTurn=angle(axis,motion+lag)
    // The gallery GLB strike face looks toward -X in the authored grip. Turn only the
    // shaft in the hands so the real grooved face strikes down the course's +X axis.
    const fitQ=compose(rig.clubQ,angle(minus(sockets.trail,sockets.lead),180))
    const clubQ=compose(clubTurn,fitQ)
    // A small change in hand height and a club-specific visual fit keep every head on the lie.
    // The original five-iron grip height anchors the refit.
    const reach=rotate(fitQ,sockets.face)
    const grip0=rig.grip.slice()
    grip0[1]+=(c.tee-reach[1]*s-grip0[1])*.32
    const clubScale=(c.tee-grip0[1])/reach[1]
    const face=plus(grip0,rotate(fitQ,times(sockets.face,clubScale)))
    // Tangent at the rear of the ball, as in the Boofio fitter.
    const ball=plus(face,[.021335,0,0])
    const centre=times(putt?[0,1.16,.16]:[0,1.16,.145],s)
    let grip=plus(centre,rotate(arcQ,minus(grip0,centre)))
    const joints=rig.names.map((name,i)=>({name,translation:offsets[i].slice(),rotation:neutral[i].slice()}))
    const y=[0,1,0], z=[0,0,1]
    const hips=curve(hipUnwind,t)*c.width*style.turn
    const shift=curve(weightShift,t)*c.width*s
    joints[index.pelvis].translation=plus(joints[index.pelvis].translation,[shift,-Math.abs(hips)*.00050*s,0])
    joints[index.pelvis].rotation=compose(angle(y,-hips),neutral[index.pelvis])
    const spineTurn=compose(angle(y,-(yaw-hips)*.43),angle(z,putt?motion*.24:motion*.045))
    const chestTurn=compose(angle(y,-(yaw-hips)*.57),angle(z,putt?motion*.23:motion*.025))
    joints[index.spine].rotation=compose(neutral[index.spine],spineTurn)
    joints[index.chest].rotation=compose(neutral[index.chest],chestTurn)
    // Counterrotate the eyes during the takeaway. The head then follows the flight.
    const observe=putt?0:curve([[0,0],[.69,0],[.86,16],[1,29]],t)*c.width
    joints[index.neck].rotation=compose(neutral[index.neck],angle(y,yaw*.62+observe))
    let world=globals(joints,parents)
    // Planted soles bound how high the moving hips may be. Preserve a small amount
    // of knee flex, even at full follow-through on the shorter lead leg.
    let lower=0
    for (const leg of legs) {
      const [dx,dy,dz]=minus(world.p[leg.thigh],leg.ankle)
      const maxY=Math.sqrt(Math.max(0,(leg.a+leg.b-.00008)**2-dx*dx-dz*dz))
      lower=Math.max(lower,dy-maxY)
    }
    if (lower>0) {
      joints[index.pelvis].translation[1]-=lower
      world=globals(joints,parents)
    }
    function setWorld(i,q) {
      joints[i].rotation=normalized(compose(inverse(world.q[parents[i]]),q))
      world.q[i]=q
    }
    for (const leg of legs) {
      const hip=world.p[leg.thigh], delta=minus(leg.ankle,hip), d=norm(delta), direction=normalized(delta)
      const pole=rotate(angle(y,-hips*.46),leg.pole)
      const bend=normalized(minus(pole,times(direction,dot(direction,pole))))
      const along=(leg.a*leg.a-leg.b*leg.b+d*d)/(2*d)
      const knee=plus(hip,plus(times(direction,along),times(bend,Math.sqrt(Math.max(0,leg.a*leg.a-along*along)))))
      setWorld(leg.thigh,compose(align(leg.upper,minus(knee,hip)),neutralWorld.q[leg.thigh]))
      setWorld(leg.shin,compose(align(leg.lower,minus(leg.ankle,knee)),neutralWorld.q[leg.shin]))
      setWorld(leg.foot,neutralWorld.q[leg.foot])
    }
    const targets=arms.map(arm=>{
      const glove=compose(clubTurn,arm.glove)
      const contact=rotate(clubQ,times(arm.trail?sockets.trail:sockets.lead,clubScale))
      return {...arm,glove,wristFromGrip:minus(contact,rotate(glove,offsets[arm.palm])),
        shoulder:world.p[arm.upper],a:norm(offsets[arm.fore]),b:norm(offsets[arm.hand])}
    })
    // The two palms share one rigid handle. Constrain that common handle before solving the elbows.
    for (let iteration=0;iteration<12;iteration++) {
      let changed=false
      for (const arm of targets) {
        const d=minus(plus(grip,arm.wristFromGrip),arm.shoulder), length=norm(d)
        const max=arm.a+arm.b-.00008, min=Math.abs(arm.a-arm.b)+.00008
        if (length>max || length<min) {
          grip=plus(grip,times(d,(Math.max(min,Math.min(length,max))-length)/(length||1)))
          changed=true
        }
      }
      if (!changed) break
    }
    for (const arm of targets) {
      const wrist=plus(grip,arm.wristFromGrip), reach=minus(wrist,arm.shoulder), d=norm(reach), dir=normalized(reach)
      const pole=rotate(angle(y,-yaw),arm.pole)
      const outward=normalized(minus(pole,times(dir,dot(dir,pole))))
      const along=(arm.a*arm.a-arm.b*arm.b+d*d)/(2*d)
      const elbow=plus(arm.shoulder,plus(times(dir,along),times(outward,Math.sqrt(Math.max(0,arm.a*arm.a-along*along)))))
      setWorld(arm.upper,align(offsets[arm.fore],minus(elbow,arm.shoulder)))
      setWorld(arm.fore,align(offsets[arm.hand],minus(wrist,elbow)))
      setWorld(arm.hand,arm.glove)
    }
    return {joints,club:{translation:grip,rotation:clubQ,scale:[clubScale,clubScale,clubScale]},ball,
      impactPhase:RIVAL_IMPACT_PHASE,duration:c.duration}
  }
}
