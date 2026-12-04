import {readFileSync, writeFileSync} from 'node:fs';
import {createSwingSampler} from './boofio-swing.mjs';
import {createReactionSampler,reactionPhase,scoreReaction} from './boofio-reaction.mjs';
import assert from 'node:assert/strict';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const rig=json('./skeleton.json'),cat=json('./clubs/catalogue.json'),base=createSwingSampler(rig,cat)('putter',1);
const sample=createReactionSampler(rig,cat);
const byName=new Map(rig.joints.map((j,i)=>[j.name,i])),parents=rig.joints.map(j=>j.parent===null?-1:byName.get(j.parent));
function mul(a,b){
 const [x,y,z,w]=a,[u,v,s,t]=b;
 return [w*u+x*t+y*s-z*v,w*v-x*s+y*t+z*u,w*s+x*v-y*u+z*t,w*t-x*u-y*v-z*s];
}
const rot=(q,v)=>mul(mul(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3);
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]);
function fk(pose){const p=[],q=[];pose.joints.forEach((j,i)=>{const k=parents[i];q[i]=k<0?j.rotation:mul(q[k],j.rotation);p[i]=k<0?j.translation:add(p[k],rot(q[k],j.translation));});return {p,q};}
const before=fk(base),result={};const temp={};const gear=cat.variants.find(x=>x.type==='putter');
for(const type of ['birdie','par','bogey']){
 const opening=sample(type,0),o=fk(opening);
 const delta={birdie:-2,par:0,bogey:3}[type];
 assert.equal(scoreReaction(4+delta,4),type);
 assert.equal(reactionPhase(type,-.1),0);
 assert.equal(reactionPhase(type,opening.duration*.5),.5);
 assert.equal(reactionPhase(type,opening.duration+.1),1);
 assert.deepEqual(opening.ball,base.ball);
 assert(Math.max(...o.p.map((p,i)=>Math.hypot(...sub(p,before.p[i]))))<.001);
 let lift=0,sink=0,gripError=0,fistHeight=-2,faceFloor=5;
 for(let k=0;k<=240;k++){
   const pose=sample(type,k/240),w=fk(pose),heel=w.p[56][1]-before.p[56][1],c=pose.club;
   assert(pose.joints.every(j=>j.rotation.every(Number.isFinite)&&Math.abs(Math.hypot(...j.rotation)-1)<1e-6));
   assert(Math.abs(w.p[62][1]-before.p[62][1]-heel)<1e-5);
   lift=Math.max(lift,heel);sink=Math.min(sink,heel);gripError=Math.max(gripError,Math.abs(Math.hypot(...sub(w.p[34],c.translation))-.008));
   fistHeight=Math.max(fistHeight,w.p[51][1]-w.p[38][1]);
   faceFloor=Math.min(faceFloor,add(c.translation,rot(c.rotation,gear.face_anchor_m))[1]);
 }
 assert(sink>-.001);
 assert(gripError<.0001);
 assert(faceFloor>-.002);
 if(type==='birdie'){assert(lift>.079); assert(fistHeight>.21);}else assert(lift<.001);
 const end=fk(sample(type,1));assert(Math.hypot(...sub(end.p[56],before.p[56]))<.001);
 result[type]={sampled_frames:241,peak_ankle_lift_m:lift,lowest_ankle_vs_start_m:sink,peak_right_fist_above_shoulder_m:fistHeight,max_change_to_lead_palm_grip_offset_m:gripError,minimum_putter_face_height_m:faceFloor};
 if(type==='birdie'){
   const fistHeightAt=t=>{const w=fk(sample(type,t));return w.p[51][1]-w.p[38][1]};
   const recoil=fistHeightAt(.53)-fistHeightAt(.68), rebound=fistHeightAt(.84)-fistHeightAt(.68);
   assert(recoil>.13 && rebound>.13,'the right fist should absorb the landing and rebound');
   Object.assign(result[type],{fist_recoil_m:recoil,fist_rebound_m:rebound});
 }
 if(type==='bogey'){
   const heading=t=>{const d=rot(fk(sample(type,t)).q[5],[0,0,1]);return Math.atan2(d[0],d[2])*180/Math.PI};
   const left=heading(.40),right=heading(.62),settle=heading(.90);
   assert(left>18 && right<-3 && settle>4,'the second look should reverse direction and then settle');
   result[type].head_shake_degrees=left-right;
 }
 temp[type]=[0,.24,.44,.52,.7,.95].map(x=>sample(type,x));
}
if(process.env.PPG_REACTION_POSES)writeFileSync(process.env.PPG_REACTION_POSES,JSON.stringify(temp));
console.log(JSON.stringify(result,null,2));
