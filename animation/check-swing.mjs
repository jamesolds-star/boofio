// Runs against the shipped geometry and skeleton. Node.js, standard library only.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createSwingSampler} from './boofio-swing.mjs';
const here=path=>fileURLToPath(new URL(path,import.meta.url));
const skeletonPath=process.argv.slice(2).find(x=>!x.startsWith('--'))??here('./skeleton.json');
const rig=JSON.parse(readFileSync(skeletonPath)), cat=JSON.parse(readFileSync(here('./clubs/catalogue.json')));
const sample=createSwingSampler(rig,cat), parents=rig.joints.map(j=>rig.joints.findIndex(p=>p.name===j.parent));
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function times(a,b) {
  const [x,y,z,w]=a,[u,v,s,t]=b;
  return [w*u+x*t+y*s-z*v,w*v-x*s+y*t+z*u,w*s+x*v-y*u+z*t,w*t-x*u-y*v-z*s];
}
function rot(q,v){return times(times(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3)}
function add(a,b){return a.map((x,i)=>x+b[i])}
function fk(joints){const p=[],q=[];for(let i=0;i<joints.length;i++){const j=joints[i],k=parents[i];q.push(k<0?j.rotation:times(q[k],j.rotation));p.push(k<0?j.translation:add(p[k],rot(q[k],j.translation)));}return p}
const summary={};
for(const type of ['driver','iron','wedge','putter']){
  const asset=cat.variants.find(q=>q.type===type), p0=sample(type,0), steps=500;
  let maxLead=0,maxTrail=0,atLead=0,atTrail=0,maxStride=0,prev;
  let minFoot=10,maxFoot=-10, pin=0, under=0;
  for(let i=0;i<=steps;i++) {
    const phase=i/steps,pos=sample(type,phase),w=fk(pos.joints),c=pos.club;
    for(const j of pos.joints)if(j.rotation.some(v=>!Number.isFinite(v))||Math.abs(Math.hypot(...j.rotation)-1)>.00001)throw Error(type+' invalid rotation');
    const lead=distance(w[34],c.translation), trail=distance(w[51],add(c.translation,rot(c.rotation,asset.trail_anchor_m)));
    if(lead>maxLead){maxLead=lead;atLead=phase} if(trail>maxTrail){maxTrail=trail;atTrail=phase}
    const face=add(c.translation,rot(c.rotation,asset.face_anchor_m));
    if(prev){maxStride=Math.max(maxStride,...w.map((p,j)=>distance(prev[j],p)))}prev=w;
    const pinTarget=[pos.ball[0]-.021335,pos.ball[1],pos.ball[2]];
    if(Math.abs(phase-.68)<1e-6) pin=distance(face,pinTarget);
    minFoot=Math.min(minFoot,w[56][1]);maxFoot=Math.max(maxFoot,w[56][1]);
    under=Math.max(under,-face[1]);
  }
  const before=sample(type,.6799).club,after=sample(type,.6801).club;
  const faceAt=c=>add(c.translation,rot(c.rotation,asset.face_anchor_m));
  const v=faceAt(after).map((x,i)=>(x-faceAt(before)[i])/(.0002*p0.duration));
  summary[type]={maxLeadPalmToShaft_m:maxLead,maxTrailPalmToShaft_m:maxTrail,atLead,atTrail,maxJointStep_m:maxStride,impactFaceError_m:pin,leadFootHeightRange_m:maxFoot-minFoot,faceUnderGround_m:under,impactVelocity_m_s:v};
}
console.log(JSON.stringify(summary,null,2));
if(process.env.PPG_POSES) {
 const out={};for(const type of Object.keys(summary))out[type]=[0,.28,.52,.63,.68,.76,.95].map(t=>sample(type,t));writeFileSync(process.env.PPG_POSES,JSON.stringify(out));
}
if (process.argv.includes('--assert')) {
 for (const [type,v] of Object.entries(summary)) {
  if(v.impactFaceError_m>.001|| v.impactVelocity_m_s[0]<.1 ||v.maxLeadPalmToShaft_m>.02||v.maxTrailPalmToShaft_m>.02||v.maxJointStep_m>.06||v.leadFootHeightRange_m>.002)throw Error(type+' pose exceeds the specified contact bounds');
 }
}
