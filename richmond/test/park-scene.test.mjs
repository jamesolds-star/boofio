import assert from 'node:assert/strict'
import test from 'node:test'
import {clubs,simulate,ballAt,tee,pin,height} from '../src/course.mjs'
import {shotCamera,viewProjection} from '../src/scene.mjs'

test('the approach camera stays continuous through the first bounce and rollout',()=>{
 const address={x:2,z:226},club=clubs.find(c=>c.name==='7 Iron')
 const shot=simulate(address,club,0,.93)
 const contact=shot.contacts[0]
 assert.ok(contact>0)
 let last
 for(let t=contact-.72;t<=contact+1.04;t+=.01){
  const ball=ballAt(shot,t)
  const camera=shotCamera({ball,address,shot,aim:0,club:club.name,inMotion:true,clock:t,stroke:2})
  if(last){
   assert.ok(Math.hypot(...camera.eye.map((n,i)=>n-last.eye[i]))<.8)
   assert.ok(Math.hypot(...camera.target.map((n,i)=>n-last.target[i]))<.8)
  }
  last=camera
 }
})

test('the rangefinder sight line uses the terrain at the actual target and lie',()=>{
 const target={x:pin.x-4,z:pin.z-12}
 const camera=shotCamera({view:'scan',ball:tee,address:tee,aimPoint:target})
 assert.deepEqual(camera.eye,[tee.x,height(tee.x,tee.z)+1.67,tee.z])
 assert.deepEqual(camera.target,[target.x,height(target.x,target.z)+.08,target.z])
})

test('the iron launch stays in view as the address camera moves into its chase',()=>{
 const address={x:2,z:226},club=clubs.find(c=>c.name==='7 Iron')
 const shot=simulate(address,club,0,.93)
 for(let t=0;t<1.5;t+=1/60){
  const ball=ballAt(shot,t)
  const camera=shotCamera({ball,address,shot,aim:0,club:club.name,inMotion:true,clock:t})
  const matrix=viewProjection(camera,16/9)
  const clipY=matrix[1]*ball.x+matrix[5]*ball.y+matrix[9]*ball.z+matrix[13]
  const clipW=matrix[3]*ball.x+matrix[7]*ball.y+matrix[11]*ball.z+matrix[15]
  assert.ok(Math.abs(clipY/clipW)<.85)
 }
})

test('the lofted shot holds its tripod for the first 0.70 seconds',()=>{
 const shot=simulate(tee,clubs[0],0,.87)
 const cameraAt=t=>shotCamera({ball:ballAt(shot,t),address:tee,shot,aim:0,club:'Driver',clock:t,inMotion:t>0})
 const address=cameraAt(0)
 for(const t of [.01,.28,.51,.68,.6999])assert.deepEqual(cameraAt(t).eye,address.eye)
 assert.ok(Math.hypot(...cameraAt(.70).eye.map((v,i)=>v-address.eye[i]))>5)
})

test('the putting view turns side-on just after impact and faces the cup',()=>{
 const address={x:pin.x,z:pin.z-4},shot=simulate(address,clubs.at(-1),0,.45)
 const cameraAt=t=>shotCamera({ball:ballAt(shot,t),address,shot,aim:0,club:'Putter',clock:t,inMotion:t>0})
 const setup=cameraAt(0),close=cameraAt(.23)
 assert.ok(Math.hypot(...close.eye.map((v,i)=>v-setup.eye[i]))>2)
 const mat=viewProjection(close,16/9)
 const project=p=>{
  const y=p.y??height(p.x,p.z)
  const w=mat[3]*p.x+mat[7]*y+mat[11]*p.z+mat[15]
  return (mat[0]*p.x+mat[4]*y+mat[8]*p.z+mat[12])/w
 }
 assert.ok(project(ballAt(shot,.23))<project(pin))
})

test('indexed WebGL terrain reconstructs every sampled vertex without a position or material change',async()=>{
 const {indexTerrain,scenery}=await import('../src/scene.mjs')
 const source=scenery().ground,{vertices,indices}=indexTerrain(source)
 assert.ok(vertices.length*4<source.length)
 assert.equal(indices.length*10,source.length)
 for(let i=0;i<indices.length;i++){
  for(let c=0;c<10;c++)if(source[10*i+c]!==vertices[10*indices[i]+c])assert.fail('terrain attribute changed at '+i+'/'+c)
 }
})
