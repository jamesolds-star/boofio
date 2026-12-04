// All distances are metres, wind vectors blow toward local +X/+Z in m/s, and times are seconds.
const ballRadius = .02135
const mass = .0459
const section = Math.PI * ballRadius ** 2
const gravity = 9.81
const stepTime = .01
const sampleTime = stepTime * 2
const cupRadius = .054
const radians = Math.PI / 180
const rpmToRad = Math.PI / 30
export const airSpinDecay = .042
export const impactSpinRetention = .25
const bound = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t

// Empirical game tuning. Speed losses at impact and rolling resistance have separate units.
// [launch factor, normal restitution, tangent retention, low-speed rolling resistance in m/s², speed damping]
const surfaces = {
 Tee: [1, .32, .80, 1.47, .095],
 Fairway: [1, .31, .64, 1.62, .102],
 Fringe: [.99, .29, .76, 1.03, .065],
 Green: [1, .25, .74, .60, .041],
 Rough: [.84, .20, .52, 3.36, .27],
 'Deep rough': [.71, .14, .43, 5.35, .31],
 Bunker: [.66, .075, .32, 6.65, .45],
 'Cliff edge': [.70, .26, .52, 5.5, .24],
 Path: [1, .63, .91, .81, .035],
}
const surfaceAt = name => surfaces[name] ?? surfaces.Rough
const spinBias = {standard: 0, backspin: 1, 'super-backspin': 1.65, topspin: -1, 'super-topspin': -1.38}
const smoothMix = v => {const t=bound(v,0,1);return t*t*(3-2*t)}
function bandValue(bands,phase){
 const late=phase>.50, middle=late?2/3:1/3
 return lerp(bands[late?1:0],bands[late?2:1],smoothMix((phase-middle+.08)/.16))
}

// Weather is a 10 m observation. Scale the mean wind down near the grass and
// up through the apex; the short-grass profile stays bounded over steep terrain.
function windExposure(heightAboveTurf){
 return bound(((1+Math.max(0,heightAboveTurf))/11)**.14,.69,1.32)
}
function shapeTilt(input){
 return input*32*radians
}
function shapeAlongFlight(bands,elapsed,window){
 const fraction=bound(elapsed/window,0,1)
 // The gauge divides the carry path into thirds. The early third covers more
 // metres per second than the final third once air drag slows the ball.
 const distancePhase=fraction*(1+.42*(1-fraction))
 return bandValue(bands,distancePhase)
}

function inBounds(x, z, b) {
 return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
}

function getWeather(input, fallbackWind) {
 const source = input ?? {}
 const wind = source.wind ?? fallbackWind ?? [0, 0]
 const temperature = Number.isFinite(source.temperatureC) ? bound(source.temperatureC, -30, 45) : 15
 return {
  wind: [0, 1].map(i => Number.isFinite(wind[i]) ? bound(wind[i], -55, 55) : 0),
  wetness: Number.isFinite(source.wetness) ? bound(source.wetness, 0, 1) : 0,
  density: 1.225 * 288.15 / (temperature + 273.15),
 }
}

// On a reference level dry green, integrate dx/dv = v / rolling-deceleration.
const puttSpeedStep=.025
const flatPuttDistances=(()=>{
 const values=[0],green=surfaces.Green
 for(let step=1;values[step-1]<65;step++){
  const v=(step-.5)*puttSpeedStep
  values.push(values[step-1]+puttSpeedStep*v/(green[3]+green[4]*v+.006*v*v))
 }
 return values
})()
export function puttSpeedForMetres(metres){
 if(metres<=0)return 0
 let lo=0,hi=flatPuttDistances.length-1
 while(hi-lo>1){const mid=(lo+hi)>>1;if(flatPuttDistances[mid]<metres)lo=mid;else hi=mid}
 const mix=bound((metres-flatPuttDistances[lo])/(flatPuttDistances[hi]-flatPuttDistances[lo]),0,1)
 return (lo+mix)*puttSpeedStep
}

function crossedCup(x, y, z, nx, ny, nz, terrain, speed) {
 const pin = terrain.pin, dx = nx - x, dz = nz - z
 if (Math.abs(pin.x - nx) > Math.abs(dx) + cupRadius || Math.abs(pin.z - nz) > Math.abs(dz) + cupRadius) return null
 const f = bound(((pin.x - x) * dx + (pin.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
 const miss = Math.hypot(lerp(x, nx, f) - pin.x, lerp(z, nz, f) - pin.z)
 const crossTrack=Math.abs((x-pin.x)*dz-(z-pin.z)*dx)/(Math.hypot(dx,dz)||1)
 const rimLimit = 1.75 * Math.sqrt(Math.max(0, 1 - (crossTrack / cupRadius) ** 2))
 if (miss >= cupRadius || speed > rimLimit || lerp(y, ny, f) - terrain.height(pin.x, pin.z) > ballRadius + .025) return null
 // Interpolate the first rim crossing in this tick. Returning the segment's closest
 // point moves a centred putt too far into the hole before its drop animation starts.
 const vx=x-pin.x,vz=z-pin.z,aa=dx*dx+dz*dz
 if(vx*vx+vz*vz<=cupRadius*cupRadius || aa<1e-12)return 0
 const bb=vx*dx+vz*dz
 return bound((-bb-Math.sqrt(Math.max(0,bb*bb-aa*(vx*vx+vz*vz-cupRadius*cupRadius))))/aa,0,1)
}

// The two public clips agree on early driver pace. Standard-play full drives slow
// gently through the late chase. Keep the calibrated carry geometry and 50 Hz clock.
function timeDriverChase(shot){
 const first=shot.firstLanding?.time,start=3.4
 if(!(first>start))return shot
 const delay=1.14*smoothMix((first-start)/1.8)
 const clock=t=>t<=start?t:t>=first?t+delay:t+delay*smoothMix((t-start)/(first-start))
 shot.initialSpin.chaseWarp={start,first,delay}
 const original=shot.samples
 if(original.length){
  const timestamps=original.map(p=>clock(p.t)),retimed=[]
  let cursor=1
  for(let frame=0;frame*sampleTime<shot.elapsed+delay-1e-8;frame++){
   const t=frame*sampleTime
   while(cursor<original.length-1 && timestamps[cursor]<t)cursor++
   const a=original[cursor-1],b=original[cursor]
   const k=bound((t-timestamps[cursor-1])/(timestamps[cursor]-timestamps[cursor-1]||1),0,1)
   retimed.push({x:lerp(a.x,b.x,k),y:lerp(a.y,b.y,k),z:lerp(a.z,b.z,k),t})
  }
  retimed.push({...shot.end,t:shot.elapsed+delay})
  shot.samples=retimed
 }
 shot.elapsed+=delay
 shot.firstLanding.time+=delay
 for(let i=0;i<shot.contacts.length;i++)shot.contacts[i]+=delay
 for(const impact of shot.impactEvents)impact.time+=delay
 if(shot.cupEntry)shot.cupEntry.time+=delay
 return shot
}

export function solveFlight(terrain, from, club, angle, power, options = {}) {
 const putt = club.name === 'Putter', record = options.record !== false
 const shape = putt ? 0 : bound(Number(options.shape) || 0, -1, 1)
 const spin = !putt && Object.hasOwn(spinBias, options.spin) ? options.spin : 'standard'
 const suppliedBands = !putt && Array.isArray(options.shapeBands) && options.shapeBands.length === 3
 const shapeBands = suppliedBands ? options.shapeBands.map(v => Number.isFinite(v) ? bound(v,-1,1) : shape) : [shape,shape,shape]
 // Calibration callers can replay a launch-monitor record without club or lie inference.
 const input=options.launch
 const rawLaunch=!putt && input && [input.speedMps,input.loftDeg,input.spinRpm,input.axisDeg].every(Number.isFinite) ? input : null
 const heightBands=!putt && !rawLaunch && Array.isArray(options.heightBands) && options.heightBands.length===3
  ? options.heightBands.map(v=>Number.isFinite(v)?bound(v,-1,1):0) : [0,0,0]
 const shapeHeight=heightBands.some(v=>v!==0)
 const dynamicShape = !rawLaunch && (shapeBands[0] !== shapeBands[1] || shapeBands[1] !== shapeBands[2])
 const bias = spinBias[spin], weather = getWeather(options.weather, terrain.wind), wetness = weather.wetness
 const sx = Math.sin(angle), sz = Math.cos(angle)
 power = bound(Number(power) || 0, 0, 1)
 const fromSurface = terrain.zone(from.x, from.z)
 const initialSurface = surfaceAt(fromSurface)
 const guidedPutt = putt && options.putting === 'arcade' && fromSurface === 'Green'
 // Restore the earlier putting tempo while preserving the three bar lengths on normal turf.
 // Scaling launch speed by p and acceleration by p² leaves the spatial putt unchanged.
 const puttPace=putt&&club.puttRangeMetres?Math.sqrt(1.31/surfaces.Green[3]):1
 const paceSquared=puttPace*puttPace
 const launch = rawLaunch ? bound(rawLaunch.speedMps,0,125) : putt && club.puttRangeMetres ?
  puttPace*puttSpeedForMetres(club.puttRangeMetres*power) : club.speed * power * (putt ? 1 : initialSurface[0])
 const li = terrain.normal(from.x,from.z)
 const uphill = -(li[0]*sx + li[2]*sz) / Math.max(.15,li[1])
 const sidehillTilt = putt ? 0 : bound((li[0]*sz - li[2]*sx)*.9,-.14,.14)
 const loft = rawLaunch ? bound(rawLaunch.loftDeg,-89,89)*radians : putt ? 0 : (club.loft + 1.6*bias) * radians + bound(Math.atan(uphill)*.38,-.070,.070)
 // The named topspin input is a release shot. A lofted full shot still leaves with some backspin.
 const rpm = rawLaunch ? bound(rawLaunch.spinRpm,0,20000) : (club.rpm ?? 5000) * (.56 + .44 * power) * (bias < 0 ? 1+.36*bias : 1+.38*bias)
 const flightWindow = Math.max(.36,2*launch*Math.sin(loft)/gravity*(1.35+.29*bound((42-club.loft)/25,0,1)))
 const firstTilt = rawLaunch ? bound(rawLaunch.axisDeg,-180,180)*radians : shapeTilt(shapeBands[0])+sidehillTilt
 let vertical = Math.cos(firstTilt), lateral = Math.sin(firstTilt)
 const dragScale = .5 * weather.density * section / mass
 const dragResponse=rawLaunch?1:(club.airDrag??1),liftResponse=rawLaunch?1:(club.airLift??1)
 let omega = putt ? 0 : rpm * rpmToRad
 let x = from.x, z = from.z, y = terrain.height(x, z) + ballRadius
 let groundBelow = y-ballRadius
 const hasWind=weather.wind[0]!==0||weather.wind[1]!==0
 let vx = launch * Math.cos(loft) * sx, vz = launch * Math.cos(loft) * sz, vy = launch * Math.sin(loft)
 // Residual spin after a checked green approach can continue to brake the ball on the turf.
 let checkBudget=0,checkX=0,checkZ=0,checkFriction=0
 let rolling = putt, elapsed = 0, status = 'Stopped', penaltyReason = null, firstLanding = null
 let cupEntry=null
 let roll = 0, groundRoll = 0, travel = 0, maxHeight = y, stopped = false
 const samples = record ? [{x, y, z, t: 0}] : [], contacts = [], impactEvents = []
 const segment = (nx, nz) => {
  const len = Math.hypot(nx - x, nz - z)
  travel += len
  if (putt || firstLanding) roll += len
  if (rolling) groundRoll += len
 }
 const sample = () => {
  if (!record) return
  const last = samples.at(-1)
  if (!last || elapsed > last.t + 1e-8) samples.push({x, y, z, t: elapsed})
  else Object.assign(last, {x, y, z, t: elapsed})
 }
 for (let step = 1; step <= 3600 && !stopped; step++) {
  let dt = stepTime
  // A bounce can happen between ticks. Advance the unresolved fraction using the new velocity.
  for (let substep = 0; dt > 1e-8 && substep < 3 && !stopped; substep++) {
   let nextVX = vx, nextVY = vy, nextVZ = vz
   if (rolling) {
    const materialName = terrain.zone(x,z)
    const n = terrain.normal(x,z), surface = surfaceAt(materialName)
    // A rolling sphere gains 5/7 of tangential gravity because some energy is rotational.
    const descentX = paceSquared * gravity * 5/7 * n[1] * n[0], descentZ = paceSquared * gravity * 5/7 * n[1] * n[2]
    const groundSpeed = Math.hypot(vx, vz)
    const resistance = paceSquared*surface[3] * (1 + wetness * .36) + checkFriction
    if (groundSpeed < .032 && checkBudget<=0 && Math.hypot(descentX, descentZ) <= resistance) {
     stopped = true; break
    }
    // Apply gravity first, then bounded resistance opposite the provisional velocity. Static friction
    // holds a resting ball on a shallow slope without repeatedly reversing its direction.
    nextVX += descentX * dt; nextVZ += descentZ * dt
    if(checkBudget>0){
     const impulse=Math.min(checkBudget,11*dt)
     nextVX-=checkX*impulse; nextVZ-=checkZ*impulse; checkBudget-=impulse
    }
    const speed = Math.hypot(nextVX, nextVZ)
    const loss = (resistance + puttPace*surface[4] * speed + .006 * speed * speed) * dt
    const retain = speed > 0 ? Math.max(0, 1 - loss / speed) : 0
    nextVX *= retain; nextVZ *= retain
    // A gentle assist bends a playable near-miss over its last 85 cm. Rotation
    // preserves speed: an underhit putt still stops short and a blast rolls through.
    if (guidedPutt && materialName === 'Green' && retain > 0) {
     const dx=terrain.pin.x-x, dz=terrain.pin.z-z, gap=Math.hypot(dx,dz)
     const pace=speed*retain/puttPace
     if (gap < .85 && pace < 1.95 && gap > cupRadius) {
      const forward=(dx*nextVX+dz*nextVZ)/(speed*retain)
      const side=(dz*nextVX-dx*nextVZ)/(speed*retain)
      const paceWeight=bound((1.95-pace)/.65,0,1)
      const lane=.055+.18*paceWeight
      if (forward > 0 && Math.abs(side) > .022 && Math.abs(side) < lane) {
       const edge=bound((lane-Math.abs(side))/.045,0,1)
       const approach=bound((.85-gap)/.23,0,1)
       const yaw=-Math.atan2(side,forward)*Math.min(1,10*dt)*paceWeight*edge*approach
       const cos=Math.cos(yaw),sin=Math.sin(yaw),vxBefore=nextVX
       nextVX=cos*vxBefore+sin*nextVZ
       nextVZ=cos*nextVZ-sin*vxBefore
      }
     }
    }
    nextVY = 0
   } else {
    const exposure=hasWind?windExposure(y-groundBelow):1
    const rx = vx - exposure*weather.wind[0], rz = vz - exposure*weather.wind[1]
    const relative = Math.hypot(rx, vy, rz), horiz = Math.hypot(rx, rz)
    if (relative > .001 && horiz > .001) {
     const spinRatio = bound(ballRadius * omega / relative, 0, .7)
     const cd = .218 + .095 * spinRatio
     const cl = Math.min(.30, 1.13 * spinRatio)
     const drag = dragScale * dragResponse * cd * relative
     const lift = dragScale * liftResponse * cl * relative * relative
     // Rotate the backspin lift vector about the direction of relative flight. At zero tilt this
     // produces lift perpendicular to the airflow in the vertical flight plane; tilt adds curve.
     if(dynamicShape && !firstLanding){
      const tilt=shapeTilt(shapeAlongFlight(shapeBands,elapsed,flightWindow))+sidehillTilt
      vertical=Math.cos(tilt);lateral=Math.sin(tilt)
     }
     const liftX = -rx / horiz * vy / relative * vertical + rz / horiz * lateral
     const liftY = horiz / relative * vertical
     const liftZ = -rz / horiz * vy / relative * vertical - rx / horiz * lateral
     nextVX += (-drag * rx + lift * liftX) * dt
     nextVY += (-drag * vy + lift * liftY) * dt
     nextVZ += (-drag * rz + lift * liftZ) * dt
     if(shapeHeight && !firstLanding){
      const change=shapeAlongFlight(heightBands,elapsed,flightWindow)*.15*dragScale*relative*relative
      nextVX-=change*rx/horiz*vy/relative*dt
      nextVY+=change*horiz/relative*dt
      nextVZ-=change*rz/horiz*vy/relative*dt
     }
    }
    nextVY -= gravity * dt
   }
   const nx = x + (vx + nextVX) * .5 * dt, nz = z + (vz + nextVZ) * .5 * dt
   const surface = terrain.zone(nx, nz)
   const water = surface === 'Water'
   const groundAt = (gx, gz) => water && terrain.waterLevel ? terrain.waterLevel(gx, gz) : terrain.height(gx, gz)
   groundBelow=groundAt(nx,nz)
   const ground = groundBelow + ballRadius
   const ny = rolling ? ground : y + (vy + nextVY) * .5 * dt
   if (rolling && !water) {
    const cup = crossedCup(x, y, z, nx, ny, nz, terrain, Math.hypot(vx, vz)/puttPace)
    if (cup !== null) {
     const cx=lerp(x,nx,cup),cz=lerp(z,nz,cup),speed=Math.hypot(vx,vz)
     segment(cx,cz);elapsed+=cup*dt
     cupEntry={time:elapsed,x:cx,z:cz,speed,pace:puttPace}
     x=cx;z=cz;y=terrain.height(x,z)+ballRadius;status='Holed';stopped=true;break
    }
   }
   const touches = !rolling && (ny < ground - .000001 || (ny <= ground && nextVY <= 0))
   let fraction = 1
   if (touches) {
    const prev = y - (groundAt(x, z) + ballRadius), next = ny - ground
    fraction = bound(prev / (prev - next || 1), 0, 1)
   }
   const tx = lerp(x, nx, fraction), tz = lerp(z, nz, fraction)
   const passed = dt * fraction
   segment(tx, tz); elapsed += passed
   vx = lerp(vx, nextVX, fraction); vy = lerp(vy, nextVY, fraction); vz = lerp(vz, nextVZ, fraction)
   x = tx; z = tz; y = touches ? groundAt(x, z) + ballRadius : ny
   maxHeight = Math.max(maxHeight, y)
   if ((rolling || touches) && (water || !inBounds(x, z, terrain.bounds))) {
    status = 'Penalty'; penaltyReason = water ? 'Water' : 'Out of bounds'; stopped = true; break
   }
   if (!rolling) omega *= Math.exp(-airSpinDecay * passed)
   if (!touches) { dt = 0; continue }
   const name = terrain.zone(x, z), material = surfaceAt(name), n = terrain.normal(x, z)
   const velocity = Math.hypot(vx, vy, vz)
   const normalSpeed = Math.max(0, -(vx * n[0] + vy * n[1] + vz * n[2]))
   const tangentX = vx + normalSpeed * n[0], tangentY = vy + normalSpeed * n[1], tangentZ = vz + normalSpeed * n[2]
   const tangentSpeed = Math.hypot(tangentX, tangentY, tangentZ)
   // Low-speed hops retain a larger fraction of their vertical speed on a firm green.
   const restitution=name==='Green' ? .278+.24*Math.exp(-((normalSpeed/9)**2)) : material[1]
   const bounce = normalSpeed * restitution * (1 - .42 * wetness)
   const groundFirmness = 1 - .17 * wetness
   const incidence = normalSpeed / (velocity || 1)
   const spinSlip = ballRadius * omega
   const checked=name==='Green' && bias>0 && !rawLaunch
   const firstGrip=.445-.319*smoothMix((club.loft-23)/26)
   const grip = checked ? (firstLanding===null?firstGrip:.24) : name==='Green'?.47:.23
   const bite=grip*spinSlip*(.45+incidence)
   // On a closely mown fairway a glancing late hop loads fewer blades. A
   // normal-speed-only rebound followed by the same tangential loss on every
   // hop bleeds off speed even as the ball practically skims the turf. Wet
   // blades retain more of their braking effect. Long rough keeps its grab.
   const skim=name==='Fairway'?.18*(1-.75*wetness)*smoothMix(1-normalSpeed/8):0
   const retained=(material[2]+skim-.12*incidence)*groundFirmness
   const outSpeed=Math.max(0,tangentSpeed*retained-bite)
   if(checked && firstLanding===null && incidence>.45 && tangentSpeed>.01){
    const horiz=Math.hypot(tangentX,tangentZ)||1
    checkX=tangentX/horiz;checkZ=tangentZ/horiz
    checkFriction=.83*Math.min(1,bias/1.65)*(club.loft/49)
    checkBudget=Math.min(2.8,spinSlip*.034*bias*incidence*(club.loft/49))*Math.sqrt((.60+checkFriction)/.60)*(1-.26*wetness)
   }
   const k = tangentSpeed > 0 ? outSpeed / tangentSpeed : 0
   if (!firstLanding) firstLanding = {x, z, time: elapsed}
   contacts.push(elapsed)
   if (record) impactEvents.push({time:elapsed, surface:name, speed:velocity, normalSpeed, x, y, z})
   rolling = bounce < .85 || normalSpeed < .24
   vx = tangentX * k + (rolling ? 0 : n[0] * bounce)
   vz = tangentZ * k + (rolling ? 0 : n[2] * bounce)
   vy = rolling ? 0 : tangentY * k + n[1] * bounce
   omega *= impactSpinRetention
   if (!rolling) y += .00015
   dt -= passed
  }
  if (step % 2 === 0 && !cupEntry) sample()
 }
 if(cupEntry){
  const dx=x-terrain.pin.x,dz=z-terrain.pin.z,radius=Math.hypot(dx,dz)
  const floor=terrain.height(terrain.pin.x,terrain.pin.z), entryAngle=Math.atan2(dx,dz)
  const incidence=bound((dz*vx-dx*vz)/((radius*cupEntry.speed)||1),-1,1)
  const duration=.88+.06*Math.abs(incidence),endTime=cupEntry.time+duration
  const restRadius=.031,side=incidence<0?-1:1
  // The 43 mm ball rests between the cup liner and flagstick. Skipping the pole's
  // occupied centre keeps the visible final settle faithful to the captured putt.
  if(record){
   for(let t=(samples.length)*sampleTime;t<endTime-1e-8;t+=sampleTime){
    const age=bound(t-cupEntry.time,0,duration)
    const radiusAt=restRadius+(radius-restRadius)*Math.exp(-8*age)*(1-age/duration)
    const yaw=side*(.75+1.2*Math.abs(incidence))*Math.sin(Math.PI*age/duration)*Math.exp(-2.2*age)
    x=terrain.pin.x+Math.sin(entryAngle+yaw)*radiusAt
    z=terrain.pin.z+Math.cos(entryAngle+yaw)*radiusAt
    const fall=bound((age-.065)/.215,0,1),bottom=Math.max(0,age-.28)
    y=floor+ballRadius-(.09+ballRadius)*fall*fall+
      .014*Math.exp(-5.2*bottom)*Math.abs(Math.sin(24*bottom))*(1-age/duration)
    elapsed=t;sample()
   }
  }
  x=terrain.pin.x+Math.sin(entryAngle)*restRadius;z=terrain.pin.z+Math.cos(entryAngle)*restRadius;y=floor-.09;elapsed=endTime
 }
 sample()
 const shot={samples, from:{...from}, end:{x,y,z}, club:club.name, angle,power,shape,shapeBands,heightBands,spin,elapsed,status,penaltyReason,
  initialSpin:{radPerSecond:putt?0:rpm*rpmToRad,axisTilt:firstTilt},
  contacts,impactEvents,firstLanding,cupEntry,puttRangeFeet:putt?(club.rangeFeet??null):null,lie:terrain.zone(x,z),carry:firstLanding?Math.hypot(firstLanding.x-from.x,firstLanding.z-from.z):0,
  roll,groundRoll,travel,apex:maxHeight-(terrain.height(from.x,from.z)+ballRadius),wind:weather.wind,wetness}
 return club.name==='Driver'&&!rawLaunch?timeDriverChase(shot):shot
}

export function positionOnFlight(shot, seconds) {
 const samples = shot.samples
 if (!samples?.length) return { ...shot.end }
 if (seconds >= shot.elapsed) return {...shot.end}
 const i = bound(Math.floor(Math.max(0,seconds)/sampleTime),0,samples.length-1)
 const a = samples[i], b = samples[Math.min(i+1,samples.length-1)]
 const f = a.t === b.t ? 0 : bound((seconds-a.t)/(b.t-a.t),0,1)
 return {x:lerp(a.x,b.x,f),y:lerp(a.y,b.y,f),z:lerp(a.z,b.z,f)}
}
