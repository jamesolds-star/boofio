/* Putt Putt Give — Boofio, right-handed. Metres, +Y up, +Z facing ball, +X target.
   No dependencies. All returned arrays are independent snapshots. */
const I = [0, 0, 0, 1];
const radians = Math.PI / 180;
const add = (a,b) => a.map((v,i) => v+b[i]);
const sub = (a,b) => a.map((v,i) => v-b[i]);
const scale = (v,k) => v.map(x => x*k);
const dot = (a,b) => a.reduce((s,x,i) => s+x*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = v => scale(v,1/(Math.hypot(...v)||1));
const mix = (a,b,t) => add(scale(a,1-t),scale(b,t));
const clamp = (x,lo,hi) => Math.min(hi, Math.max(lo,x));
function mul(a,b) {
  const u=a.slice(0,3), v=b.slice(0,3);
  return [...add(add(scale(v,a[3]),scale(u,b[3])),cross(u,v)),a[3]*b[3]-dot(u,v)];
}
const inverse = q => [-q[0],-q[1],-q[2],q[3]];
function rotate(q,v) {
  const xyz=q.slice(0,3), t=scale(cross(xyz,v),2);
  return add(v,add(scale(t,q[3]),cross(xyz,t)));
}
const angle = (axis,degrees) => [...scale(unit(axis),Math.sin(degrees*radians/2)),Math.cos(degrees*radians/2)];
const rx = a=>angle([1,0,0],a), ry=a=>angle([0,1,0],a), rz=a=>angle([0,0,1],a);
function turn(a,b) {
  const from=unit(a),to=unit(b), d=dot(from,to);
  if(d < -.99999) return angle(Math.abs(from[1])<.7?cross(from,[0,1,0]):cross(from,[1,0,0]),180);
  return unit([...cross(from,to),1+d]);
}
// Cross the two axes to give the palm a stable normal even when the club changes lie.
function basis(xdir,zguide) {
  const x=unit(xdir), q=turn([1,0,0],x), z0=rotate(q,[0,0,1]);
  const z=unit(sub(zguide,scale(x,dot(zguide,x))));
  return mul(angle(x,Math.atan2(dot(cross(z0,z),x),dot(z0,z))/radians),q);
}
// Monotonic cubic Hermite interpolation avoids a pause at an intermediate key such as impact.
function track(keys,t) {
  if(t<=keys[0][0]) return keys[0][1];
  if(t>=keys.at(-1)[0]) return keys.at(-1)[1];
  const i=keys.findIndex(([at])=>at>=t)-1;
  const rate=j=>(keys[j+1][1]-keys[j][1])/(keys[j+1][0]-keys[j][0]);
  function slope(j) {
    if(j===0 || j===keys.length-1) return 0;
    const a=rate(j-1),b=rate(j);
    return a*b<=0 ? 0 : 2*a*b/(a+b);
  }
  const h=keys[i+1][0]-keys[i][0], s=(t-keys[i][0])/h, u=1-s;
  return (1+2*s)*u*u*keys[i][1]+s*u*u*h*slope(i)+s*s*(3-2*s)*keys[i+1][1]-s*s*u*h*slope(i+1);
}
const arc = [[0,0],[.055,0],[.20,-20],[.38,-78],[.495,-116],[.535,-119],[.58,-104],[.62,-72],[.655,-31],[.680,0],[.717,41],[.77,81],[.86,113],[.95,123],[1,122]];
const hinge = [[0,0],[.18,-2],[.34,-36],[.52,-93],[.57,-93],[.62,-74],[.651,-39],[.680,0],[.739,6],[.81,37],[.93,66],[1,65]];
const chest = [[0,-2],[.14,-6],[.38,-44],[.52,-55],[.575,-48],[.64,-16],[.68,11],[.76,49],[.91,70],[1,72]];
// Re-centre first, turn the belt next, unwind the chest, then let the club pass the hands.
const hips = [[0,-2],[.18,-6],[.43,-25],[.46,-26],[.51,-23],[.57,-12],[.64,5],[.68,20],[.81,46],[.95,53],[1,52]];
const slot = [[0,0],[.27,.26],[.45,.83],[.52,.58],[.61,-.67],[.68,0],[.78,-.16],[.91,.27],[1,.25]];
const compression = [[0,0],[.32,.12],[.47,.4],[.59,1],[.64,.74],[.68,.32],[.78,0],[1,0]];
const ribTilt = [[0,0],[.46,-4],[.53,-3],[.62,5],[.68,8],[.80,5],[.95,-2],[1,-1.6]];
const release = [[0,0],[.25,-.08],[.50,-.77],[.59,-1],[.65,-.61],[.68,0],[.74,.78],[.85,1],[.97,.67],[1,.60]];
const look = [[0,0],[.66,0],[.69,1],[.77,14],[.89,32],[.97,30],[1,29]];
const finish = [[0,0],[.62,0],[.68,.08],[.8,.65],[.95,1],[1,1]];
const weight = [[0,0],[.20,-.005],[.41,-.033],[.46,-.031],[.58,-.003],[.68,.015],[.83,.042],[.95,.049],[1,.048]];
const puttArc = [[0,0],[.08,0],[.39,-14],[.47,-16],[.55,-12],[.68,0],[.80,13],[.94,20],[1,20]];
const clubs = {
  driver:{duration:1.60,amplitude:1,hinge:1,stance:.183,lean:14,shaftTilt:7,gripZ:.320,tee:.055,forward:.026,planeChange:.13,roll:20,slotDepth:.020},
  iron:{duration:1.48,amplitude:.88,hinge:.91,stance:.17,lean:16,shaftTilt:7,gripZ:.315,tee:.021335,forward:.005,planeChange:.105,roll:16,slotDepth:.016},
  wedge:{duration:1.26,amplitude:.63,hinge:.68,stance:.151,lean:18,shaftTilt:7,gripZ:.306,tee:.021335,forward:-.004,planeChange:.075,roll:10,slotDepth:.010},
  putter:{duration:1.06,amplitude:.13,hinge:0,stance:.153,lean:19,shaftTilt:4,gripZ:.297,tee:.021335,forward:-.008,planeChange:0,roll:0,slotDepth:0}
};
export const IMPACT_PHASE = .68;
export function createSwingSampler(skeleton,catalogue) {
  if(catalogue.fit!=='boofio-right-handed-v1') throw Error('Use the Boofio right-handed fitted club catalogue.');
  const rig=skeleton.joints, byName=new Map(rig.map((j,i)=>[j.name,i]));
  const parent=rig.map(j=>j.parent===null?-1:byName.get(j.parent));
  const bind=rig.map((j,i)=>parent[i]<0?j.rest_world_m:sub(j.rest_world_m,rig[parent[i]].rest_world_m));
  const assets=Object.fromEntries(Object.keys(clubs).map(type=>[type,catalogue.variants.find(x=>x.type===type)]));
  const restHands={};
  function strokeFrame(type,progress,power) {
    if(!Object.hasOwn(clubs,type) || !Number.isFinite(progress) || !Number.isFinite(power)) throw RangeError('Expected a club type, finite swing phase and finite power');
    const c=clubs[type], shape=assets[type], t=clamp(progress,0,1), isPutt=type==='putter';
    // Power controls the length of the visual stroke. Timing and face contact use the same clock.
    const effort=Math.sqrt(clamp(power,0,1));
    const length=isPutt ? .26+.74*effort : .44+.56*effort;
    const amplitude=c.amplitude*length;
    const motion=isPutt?track(puttArc,t)*length:track(arc,t)*amplitude;
    const lag=track(hinge,t)*c.hinge*length;
    const roll=track(release,t)*c.roll*length;
    const shallowing=track(slot,t)*length;
    const bank=shallowing*c.planeChange;
    const plane=isPutt?unit([0,.09,1]):unit([0,.56+bank,.83-bank*.6]);
    const baseClub=mul(rx(-c.shaftTilt),ry(90)), impactOffset=rotate(baseClub,shape.face_anchor_m);
    const grip0=[c.forward, c.tee-impactOffset[1], c.gripZ];
    const ball=add(add(grip0,impactOffset),[.021335,0,0]);
    const centre=isPutt ? [c.forward,.83,.16] : [0,.765,.114];
    const arcQ=angle(plane,motion);
    const room=clamp((Math.abs(motion)-52)/62,0,1);
    const aroundHead=room*room*(3-2*room);
    const side=Math.sign(motion)*aroundHead;
    // Rotating about the shaft keeps both grip anchors fixed while opening and squaring the face.
    const shaftRoll=angle(shape.trail_anchor_m,roll*.45);
    const clubQ=mul(ry(-side*52),mul(angle(plane,motion+lag),mul(baseClub,shaftRoll)));
    const addressGap=track([[0,-.054],[.115,-.054],[.38,0],[1,0]],t);
    const extension=track([[0,0],[.68,0],[.85,.75],[1,1]],t)*(isPutt?0:amplitude);
    const finishRoom=type==='driver'?track([[0,0],[.81,0],[.95,1],[1,1]],t)*length:0;
    const grip=add(add(centre,rotate(arcQ,sub(grip0,centre))),[
      addressGap+side*(side<0?.078:.054)*amplitude+.039*finishRoom,
      .016*extension-.018*finishRoom,
      -.004*extension+.003*aroundHead-.045*finishRoom+c.slotDepth*shallowing
    ]);
    return {c,shape,t,isPutt,amplitude,motion,roll,arcQ,clubQ,grip,ball};
  }
  function sample(type,progress,power=1) {
    const {c,shape,t,isPutt,amplitude,motion,roll,arcQ,clubQ,grip,ball}=strokeFrame(type,progress,power);
    const follow=track(finish,t)*(isPutt?0:amplitude);
    const bodyYaw=isPutt?0:track(chest,t)*amplitude, hipYaw=isPutt?0:track(hips,t)*amplitude;
    const sway=isPutt?0:track(weight,t)*amplitude;
    const load=isPutt?0:track(compression,t)*amplitude;
    const bend=isPutt?0:track(ribTilt,t)*amplitude;
    const gripTrail=add(grip,rotate(clubQ,shape.trail_anchor_m));
    const downshaft=unit(sub(gripTrail,grip));
    const joints=rig.map((j,i)=>({name:j.name,translation:bind[i].slice(),rotation:I.slice()}));
    const worldP=[],worldQ=[];
    function evalBone(i) {
      const p=parent[i];worldQ[i]=p<0?joints[i].rotation:mul(worldQ[p],joints[i].rotation);
      worldP[i]=p<0?joints[i].translation:add(worldP[p],rotate(worldQ[p],joints[i].translation));
    }
    function setWorld(i,q) {
      const p=parent[i];joints[i].rotation=unit(p<0?q:mul(inverse(worldQ[p]),q));evalBone(i);
    }
    joints[3].translation=add(bind[3],[sway,-.061+.013*follow-.014*load,-.033-.007*load]);
    for(let i=0;i<rig.length;i++) evalBone(i);
    setWorld(3,mul(ry(hipYaw),mul(rx(7-5*follow+2*load),rz(-2*load))));
    evalBone(4);
    setWorld(4,mul(ry(bodyYaw),mul(rx(c.lean-11*follow+3*load),rz(isPutt?motion*.3:motion*.065+bend))));
    evalBone(5);
    setWorld(5,mul(ry(isPutt?0:bodyYaw*.11+track(look,t)*amplitude),mul(rx(12-follow*16),rz(isPutt?0:motion*.018))));
    for(let i=6;i<rig.length;i++) evalBone(i);
    function solveTwo(upper,middle,end,target,bendToward) {
      evalBone(upper);
      const base=worldP[upper], line=sub(target,base), dir=unit(line);
      const a=Math.hypot(...bind[middle]), b=Math.hypot(...bind[end]);
      const d=clamp(Math.hypot(...line),Math.abs(a-b)+1e-5,a+b-1e-5);
      const along=(a*a-b*b+d*d)/(2*d);
      const bend=unit(sub(bendToward,scale(dir,dot(bendToward,dir))));
      const elbow=add(add(base,scale(dir,along)),scale(bend,Math.sqrt(Math.max(0,a*a-along*along))));
      const parentQ=worldQ[parent[upper]];
      setWorld(upper,mul(turn(rotate(parentQ,bind[middle]),sub(elbow,base)),parentQ));
      evalBone(middle);
      setWorld(middle,mul(turn(rotate(worldQ[upper],bind[end]),sub(target,elbow)),worldQ[upper]));
      evalBone(end);
    }
    for(const [side,hip,knee,foot,toe] of [[1,54,55,56,57],[-1,60,61,62,63]]) {
      const yaw=side*(isPutt?4:10), lift=side===-1?follow:0;
      const footQ=mul(ry(yaw+14*lift),rx(27*lift));
      const sole=[0,-rig[foot].rest_world_m[1],.213];
      const ankle0=[side*c.stance,rig[foot].rest_world_m[1],.0075];
      const toeContact=add(ankle0,rotate(ry(yaw),sole));
      solveTwo(hip,knee,foot,sub(toeContact,rotate(footQ,sole)),[side*.22,0,1]);
      setWorld(foot,footQ); evalBone(toe);
    }
    for(const [side,clav,upper,fore,wrist,palm] of [[1,20,21,22,23,34],[-1,37,38,39,40,51]]) {
      joints[clav].rotation=mul(ry(side*(-12+3*load)),rz(side*(-3+8*follow)+bend*.24));evalBone(clav);evalBone(upper);
      // Each palm contacts the shaft on the opposite side of the cylinder.
      const shaftSide=rotate(arcQ,[side*.008,0,0]);
      const target=add(side===1?grip:gripTrail,shaftSide);
      // The shoulder blade glides outward as the arm extends, keeping a soft elbow
      // instead of snapping it straight at the end of its fixed two-bone reach.
      const armLine=sub(target,worldP[upper]);
      const reachFraction=clamp((Math.hypot(...armLine)-.430)/.050,0,1);
      const glide=.019*reachFraction*reachFraction*(3-2*reachFraction)
        *track([[0,0],[.12,0],[.30,1],[1,1]],t);
      const shift=rotate(inverse(worldQ[parent[clav]]),scale(unit(armLine),glide));
      joints[clav].translation=add(bind[clav],shift);evalBone(clav);evalBone(upper);
      const shoulder=worldP[upper];
      const reach=unit(sub(target,shoulder));
      const favoured=unit(add(reach,rotate(arcQ,[-side*.24,-.05,.08])));
      const maxReach=Math.hypot(...bind[fore])+Math.hypot(...bind[wrist])-.002;
      const rest=restHands[type]?.[side];
      // Carry the address palm frame with the shaft, then swing its long axis towards the
      // elbow. Re-projecting the thumb onto the reach plane each frame can flip a wrist when
      // those directions line up at the top of a half-power driver.
      const carried=rest && t>0 ? mul(clubQ,rest) : null;
      const carriedAxis=carried ? rotate(carried,[1,0,0]) : null;
      const thumbGuide=carried ? null : unit(add(downshaft,scale(rotate(clubQ,[0,0,1]),side*.68)));
      function handFrame(bias) {
        const direction=unit(mix(reach,favoured,bias));
        const handAxis=scale(direction,side);
        const orient=carried ? mul(turn(carriedAxis,handAxis),carried) : basis(handAxis,thumbGuide);
        return {q:orient,w:sub(target,rotate(orient,bind[palm]))};
      }
      let hand=handFrame(1);
      if(Math.hypot(...sub(hand.w,shoulder))>maxReach) {
        let low=0,high=1;
        for (let j=0;j<9;j++) {const trial=(low+high)*.5, candidate=handFrame(trial); if(Math.hypot(...sub(candidate.w,shoulder))<maxReach) low=trial; else high=trial;}
        hand=handFrame(low);
      }
      // Let the trail elbow tuck against the ribs on the way down. Axial forearm rotation
      // turns the glove cuff about the solved elbow–wrist line without breaking the grip.
      if(!rest){
        restHands[type]??={};
        restHands[type][side]=mul(inverse(clubQ),hand.q);
      }
      const tuck=side===-1?load:0;
      const pole=rotate(ry(bodyYaw*.70),[side*(.82-.29*tuck),-.40-.22*tuck,-.38+.15*tuck]);
      solveTwo(upper,fore,wrist,hand.w,pole);
      const foreAxis=sub(worldP[wrist],worldP[fore]);
      setWorld(fore,mul(angle(foreAxis,roll*(side===1?.95:.68)),worldQ[fore]));
      setWorld(wrist,hand.q);
      // Finger bends close toward the underside of the palm; thumb folds across the grip.
      const offset=side===1?0:17;
      for(const [id,amount] of [[24,73],[25,66],[26,78],[27,67],[28,81],[29,67],[32,58],[33,63]]) joints[id+offset].rotation=rz(-side*amount);
      joints[30+offset].rotation=mul(ry(side*18),rz(side*13));
      joints[31+offset].rotation=mul(ry(side*10),rz(side*25));
    }
    return {joints,club:{translation:grip,rotation:clubQ,scale:[1,1,1]},ball,impactPhase:IMPACT_PHASE,duration:c.duration};
  }
  // Rendering the fast clubhead sweep only needs the fitted club transform.
  sample.face=(type,phase,power=1)=>{
    const {grip,clubQ,shape}=strokeFrame(type,phase,power);
    return add(grip,rotate(clubQ,shape.face_anchor_m));
  };
  for(const type of Object.keys(clubs)) sample(type,0);
  return sample;
}
