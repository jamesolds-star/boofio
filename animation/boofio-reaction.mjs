import {createSwingSampler} from './boofio-swing.mjs';

// Start from the pose and equipped club used on the scoring stroke.
const add=(a,b)=>a.map((x,i)=>x+b[i]), sub=(a,b)=>a.map((x,i)=>x-b[i]);
const scale=(a,k)=>a.map(x=>x*k), dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const unit=a=>scale(a,1/(Math.hypot(...a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const I=[0,0,0,1], inv=q=>[-q[0],-q[1],-q[2],q[3]];
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
function mul(a,b){
  const u=a.slice(0,3),v=b.slice(0,3);
  return [...add(add(scale(v,a[3]),scale(u,b[3])),cross(u,v)),a[3]*b[3]-dot(u,v)];
}
const rot=(q,v)=>mul(mul(q,[...v,0]),inv(q)).slice(0,3);
function axis(v,degrees){
  const a=degrees*Math.PI/360;return [...scale(unit(v),Math.sin(a)),Math.cos(a)];
}
function shortest(a,b){
  const x=unit(a),y=unit(b),c=dot(x,y);
  if(c<-.9999)return axis(Math.abs(x[1])<.8?cross(x,[0,1,0]):cross(x,[1,0,0]),180);
  return unit([...cross(x,y),1+c]);
}
function blend(a,b,t){
  if(dot(a,b)<0)b=scale(b,-1);
  const d=clamp(dot(a,b),-1,1);
  if(d>.9995)return unit(add(scale(a,1-t),scale(b,t)));
  const theta=Math.acos(d), sin=Math.sin(theta);
  return add(scale(a,Math.sin((1-t)*theta)/sin),scale(b,Math.sin(t*theta)/sin));
}
const ease=x=>{const y=clamp(x);return y*y*(3-2*y)};
const ramp=(t,start,end)=>ease((t-start)/(end-start));
function bell(t,start,peak,end){return ramp(t,start,peak)*(1-ramp(t,peak,end))}

const durations=Object.freeze({birdie:1.72,par:1.34,bogey:1.52});
export const scoreReaction=(strokes,par)=>strokes<par?'birdie':strokes===par?'par':'bogey';
export const reactionPhase=(outcome,elapsed)=>clamp(elapsed/durations[outcome]);

export function createReactionSampler(skeleton,gear){
  const swing=createSwingSampler(skeleton,gear);
  const rig=skeleton.joints, index=new Map(rig.map((j,i)=>[j.name,i]));
  const parents=rig.map(j=>j.parent===null?-1:index.get(j.parent));
  const binds=rig.map((j,i)=>parents[i]<0?j.rest_world_m:sub(j.rest_world_m,rig[parents[i]].rest_world_m));
  function space(joints){
    const p=[],q=[];
    function bone(i){
      const k=parents[i], j=joints[i];
      q[i]=k<0?j.rotation:mul(q[k],j.rotation);
      p[i]=k<0?j.translation:add(p[k],rot(q[k],j.translation));
    }
    function world(i,orientation){joints[i].rotation=unit(mul(inv(q[parents[i]]),orientation));bone(i)}
    function all(){for(let i=0;i<joints.length;i++)bone(i)}
    all();return {p,q,bone,world,all};
  }
  let lastClub, lastPower, base, source;
  return function sampleReward(outcome,progress,clubType='putter',power=1){
    if(!Object.hasOwn(durations,outcome)||!Number.isFinite(progress))throw RangeError('Expected birdie, par or bogey and a finite phase');
    if(clubType!==lastClub || power!==lastPower){
      base=swing(clubType,1,power);
      source=space(base.joints);
      lastClub=clubType;
      lastPower=power;
    }
    const t=clamp(progress),birdie=outcome==='birdie',par=outcome==='par';
    const duration=durations[outcome];
    const joints=base.joints.map(j=>({name:j.name,rotation:j.rotation.slice(),translation:j.translation.slice()}));
    const sp=space(joints);
    // Rise and land in the same stance. Feet lift only through the ballistic portion.
    const lift=birdie?ramp(t,.10,.43):ramp(t,.10,.53);
    const hold=lift*(1-(birdie?.30:par?.35:.22)*ramp(t,.71,.98));
    const airT=clamp((t-.34)/.29),jump=birdie?.080*4*airT*(1-airT):0;
    const squat=birdie?-.032*bell(t,.08,.26,.34)-.028*bell(t,.63,.70,.84):0;
    const rise=(birdie?.028:par?.021:.009)*hold;
    const sway=(birdie?-.013:par?.008:-.007)*hold;
    joints[3].translation=add(base.joints[3].translation,[sway,rise+squat+jump,0]);sp.all();
    const nod=par?18*bell(t,.38,.55,.78):0;
    const dip=birdie?-10*bell(t,.26,.48,.85):par?0:16*bell(t,.20,.54,.86);
    // A bogey draws a delayed two-sided head shake while the player lowers the club.
    const shake=birdie||par?0:16*bell(t,.26,.40,.55)-14*bell(t,.49,.62,.76)+4*bell(t,.70,.80,.91);
    sp.world(4,mul(axis([1,0,0],birdie?-17*hold:par?-12*hold:-3*hold),sp.q[4]));
    sp.bone(5);
    sp.world(5,mul(axis([0,1,0],(birdie?-11:par?-7:9)*hold+shake),mul(axis([1,0,0],dip+nod-(par?4:3)*hold),source.q[5])));
    sp.all();
    for(const [s,hip,knee,foot] of [[1,54,55,56],[-1,60,61,62]]){
      const target=add(source.p[foot],[0,jump,0]),line=sub(target,sp.p[hip]),dir=unit(line);
      const a=Math.hypot(...binds[knee]),b=Math.hypot(...binds[foot]),d=clamp(Math.hypot(...line),Math.abs(a-b)+1e-6,a+b-1e-6);
      const radial=(d*d+a*a-b*b)/(2*d), oldKnee=sub(source.p[knee],source.p[hip]);
      const baseDir=unit(sub(source.p[foot],source.p[hip]));
      const pole=unit(sub(oldKnee,scale(baseDir,dot(oldKnee,baseDir))));
      const stretch=unit(sub(pole,scale(dir,dot(pole,dir))));
      const mid=add(add(sp.p[hip],scale(dir,radial)),scale(stretch,Math.sqrt(Math.max(0,a*a-radial*radial))));
      sp.world(hip,mul(shortest(rot(source.q[hip],binds[knee]),sub(mid,sp.p[hip])),source.q[hip]));
      sp.bone(knee);sp.world(knee,mul(shortest(rot(source.q[knee],binds[foot]),sub(target,mid)),source.q[knee]));
      sp.bone(foot);sp.world(foot,source.q[foot]);sp.bone(foot+1);
    }
    sp.all();
    // Rotate the release arm away and curl its fingers into the celebratory fist.
    // On landing the elbow absorbs the raised fist, then punches it back up.
    const pump=birdie?bell(t,.56,.68,.86):0;
    const armAngles=birdie?
      [[38,39,[-.73,.57-.57*pump,.15+.12*pump]],[39,40,[-.19,.95-.25*pump,.19+.52*pump]],[40,51,[-.18,.94-.26*pump,.16+.49*pump]]]:
      par?[[38,39,[-.49,-.87,.06]],[39,40,[-.25,-.87,.34]],[40,51,[-.40,-.72,.35]]]:
      [[38,39,[-.70,-.61,.12]],[39,40,[-.52,-.40,.56]],[40,51,[-.65,-.25,.34]]];
    for(const [joint,next,dir] of armAngles){
      sp.bone(joint);
      const goal=mul(shortest(rot(source.q[joint],binds[next]),dir),source.q[joint]);
      sp.world(joint,blend(sp.q[joint],goal,hold));
    }
    for(const [bone,amount] of [[41,80],[42,68],[43,84],[44,70],[45,83],[46,70],[49,75],[50,67]]){
      const curl=birdie?amount:par?22:8;
      joints[bone].rotation=blend(base.joints[bone].rotation,axis([0,0,1],curl),hold);
    }
    const lead=birdie?[[21,22,[.72,-.64,.19]],[22,23,[.72,.08,.55]]]:
      [[21,22,[.52,-.76,.18]],[22,23,[.34,-.61,.52]]];
    for(const [joint,next,dir] of lead){
      sp.bone(joint);
      const goal=mul(shortest(rot(source.q[joint],binds[next]),dir),source.q[joint]);
      sp.world(joint,blend(sp.q[joint],goal,hold));
    }
    sp.bone(23);
    const carry=mul(axis([0,0,1],(birdie?111:par?35:49)*hold),source.q[23]);
    sp.world(23,carry);sp.bone(34);sp.all();
    // The club is now rigidly attached to its starting transform in the lead palm.
    const dq=mul(sp.q[34],inv(source.q[34]));
    const club={translation:add(sp.p[34],rot(dq,sub(base.club.translation,source.p[34]))),rotation:mul(dq,base.club.rotation),scale:[1,1,1]};
    return {joints,club,ball:base.ball.slice(),impactPhase:base.impactPhase,duration};
  };
}
