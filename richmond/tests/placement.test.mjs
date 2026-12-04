import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSwingSampler} from '../../animation/boofio-swing.mjs';
import {clubType,rigPhase,golferWorld} from '../src/boofio-placement.mjs';
import {swingPose,viewProjection} from '../src/scene.mjs';
import {clubs,tee,pin,height,normal} from '../src/course.mjs';

const load=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const catalogue=load('../../animation/clubs/catalogue.json');
const sample=createSwingSampler(load('../../animation/skeleton.json'),catalogue);
const vector=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const norm=v=>{const length=Math.hypot(...v);return v.map(x=>x/length)};
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const near=(a,b,epsilon=2e-5)=>assert.ok(Math.abs(a-b)<epsilon,'measured '+a+' vs '+b);
function mul(M,v){return Array.from({length:4},(_,i)=>v.reduce((sum,n,j)=>sum+n*M[j*4+i],0));}
function transform(M,v){return mul(M,[...v,1]).slice(0,3);}
function rotate(q,v){
 const [x,y,z,w]=q;
 const m=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];
 return m.map(r=>dot(r,v));
}

test('all clubs in the mapped bag bind to an available fitted prop',()=>{
 assert.deepEqual(clubs.map(c=>clubType(c.name)),['driver','iron','iron','wedge','putter']);
 for (const c of clubs)assert(catalogue.variants.some(v=>v.type===clubType(c.name)));
});
test('the actual host strike frame aligns to the fitted golfer for all club clocks',()=>{
 for(const c of clubs){
  const pose=sample(clubType(c.name),0);
  for(const lead of [.18,.36,.45,.78]){
   near(rigPhase(swingPose(-lead,lead),pose.impactPhase),0);
   near(rigPhase(swingPose(0,lead),pose.impactPhase),pose.impactPhase);
   near(rigPhase(swingPose(.54,lead),pose.impactPhase),1);
   const phases=Array.from({length:161},(_,i)=>rigPhase(swingPose(-lead+(lead+.54)*i/160,lead),pose.impactPhase));
   assert(phases.every((v,i)=>i===0||v>=phases[i-1]));
  }
 }
 near(rigPhase(-1,.68),0);near(rigPhase(2,.68),1);
});
test('mapped ball anchor, local ground normal and forward aim agree over course slopes',()=>{
 for(const spot of [tee,{x:-7,z:145},{x:9,z:260},pin]){
  const up=norm(normal(spot.x,spot.z)),worldBall=[spot.x,height(spot.x,spot.z)+.047,spot.z];
  for(const aim of [-Math.PI,-1.7,-.42,0,.87,Math.PI/2,2.8]){
   const aimFlat=[Math.sin(aim),0,Math.cos(aim)];
   const expected=norm(vector(aimFlat,up.map(v=>v*dot(up,aimFlat))));
   for(const c of clubs){
    const type=clubType(c.name),pose=sample(type,rigPhase(swingPose(0),.68)), M=golferWorld(pose.ball,worldBall,aim,up);
    const ex=[...M.slice(0,3)],ey=[...M.slice(4,7)],ez=[...M.slice(8,11)];
    near(dot(ex,ey),0);near(dot(ey,ez),0);near(dot(ez,ex),0);
    near(dot(ex,expected),1);near(dot(ey,up),1);near(Math.hypot(...ez),1);
    near(Math.hypot(...vector(transform(M,pose.ball),worldBall)),0,3e-5);
    const meta=catalogue.variants.find(v=>v.type===type);
    const face=add(pose.club.translation,rotate(pose.club.rotation,meta.face_anchor_m));
    const target=vector(worldBall,expected.map(v=>.021335*v));
    near(Math.hypot(...vector(transform(M,face),target)),0,3e-5);
   }
  }
 }
});
test('the address player stays screen-left of the ball under the actual course projection',()=>{
 const pose=sample('driver',0),w=[0,.047,0],M=golferWorld(pose.ball,w,0,[0,1,0]);
 const camera={eye:[0,1.20,-3.5],target:[0,.60,0],fov:48};
 const vp=viewProjection(camera,16/9);
 const pixelX=p=>{const clip=mul(vp,[...p,1]);return clip[0]/clip[3]};
 assert(pixelX(transform(M,[0,.65,0]))<pixelX(w));
});
