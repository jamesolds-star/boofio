import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {bloomAssets,cultivars,estateFlowerSites,plantFlowerBorders,bloomWeights,createFlowerField} from './flower-borders.mjs'
import {estateMaterialSurface,estateSurfaces} from './estate-world.mjs'
import {height,pin,zone} from '../richmond/src/real-course.mjs'
import {shotCamera,viewProjection} from '../richmond/src/scene.mjs'

test('flowering drifts flank the full mapped hole and leave space around fairway, tees, bunkers and green',()=>{
 const sites=estateFlowerSites(),regions=new Map()
 assert.deepEqual(plantFlowerBorders(),sites)
 for(const p of sites){
  const counts=regions.get(p.region)??[0,0,0,0];counts[p.cultivar]++;regions.set(p.region,counts)
  const r=p.radius+.24
  for(const [dx,dz] of [[0,0],[r,0],[0,r],[-r,0],[0,-r],[r*.706,r*.706],[-r*.706,-r*.706]]){
   assert.equal(zone(p.x+dx,p.z+dz),'Rough')
  }
  assert.ok(Math.hypot(p.x-pin.x,p.z-pin.z)>11)
  assert.ok(Math.hypot(p.x,p.z)>5)
 }
 assert.ok(sites.length>=700)
 assert.deepEqual([...regions.keys()],['tee','walk','fairway','approach','green','terrace'])
 for(const counts of regions.values())assert.ok(counts.every(n=>n>0))
 for(let z=10;z<400;z+=30){
  const strip=sites.filter(p=>Math.abs(p.z-z)<16)
  assert.ok(strip.some(p=>p.x<0) && strip.some(p=>p.x>0),'Empty side of hole near '+z)
 }
 assert.ok(Math.max(...sites.map(p=>p.scale* cultivars[p.cultivar].height))>2)
 assert.ok(Math.min(...sites.map(p=>p.scale* cultivars[p.cultivar].height))<1)
})

function cameraFor(stroke,x,z,club){
 const camera=shotCamera({ball:{x,y:height(x,z),z},stroke,club,aim:0,view:'3d'},16/9)
 const m=viewProjection(camera,16/9),planes=[]
 for(let i=0;i<3;i++)for(const s of [-1,1]){
  planes.push([m[3]+s*m[i],m[7]+s*m[i+4],m[11]+s*m[i+8],m[15]+s*m[i+12]])
 }
 return {camera,m,planes}
}

test('projected-size levels crossfade with complementary coverage; a fixed camera reuses its buffers',()=>{
 const w=new Float32Array(3)
 for(let p=.005;p<.5;p+=.00029){
  bloomWeights(p,w)
  assert.ok(Math.abs(w[0]+w[1]+w[2]-1)<1e-6)
  assert.ok(Array.from(w).filter(value=>value>0).length<=2)
 }
 const field=createFlowerField(height), tee={x:0,z:0}
 const {camera,m,planes}=cameraFor(1,0,0,'Driver')
 assert.equal(field.update(camera,m,planes,0,tee),true)
 assert.equal(field.update(camera,m,planes,0,tee),false)
 const levelBySite=new Map()
 for(const [index,b] of field.batches.entries())for(let i=0;i<b.count;i++){
  const k=8*i,site=b.positions[k]+','+b.positions[k+2]
  assert.ok(!levelBySite.has(site),'stationary plant rendered in two detail levels')
  levelBySite.set(site,index%3)
 }
 const counts=field.batches.map(b=>b.count)
 assert.ok(counts.filter((_,i)=>i%3===0).reduce((a,b)=>a+b,0)>0)
 assert.ok(counts.filter((_,i)=>i%3===2).reduce((a,b)=>a+b,0)>10)
 assert.equal(field.update(camera,m,planes,2,tee),true)
 assert.ok(field.batches.some((b,i)=>b.count>counts[i]))
 const p=estateFlowerSites().find(q=>q.z<12&&q.x>0)
 field.update(camera,m,planes,2,p)
 assert.ok(field.batches.every(b=>{
  for(let i=0;i<b.count;i++){
   if(Math.hypot(b.positions[8*i]-p.x,b.positions[8*i+2]-p.z)<1)return false
  }
  return true
 }))
})

test('twelve portable meshes have progressively simpler geometry, original blossom materials and one shared leaf atlas',()=>{
 let sharedAtlas,lastTriangles,firstHeight
 for(const [i,name] of bloomAssets.entries()){
  const bytes=readFileSync(new URL('./assets/'+name+'.glb',import.meta.url))
  const n=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+n))
  const image=g.bufferViews[g.images[0].bufferView],j=28+n+image.byteOffset
  const hash=createHash('sha256').update(bytes.subarray(j,j+image.byteLength)).digest('hex')
  if(!i)sharedAtlas=hash
  assert.equal(hash,sharedAtlas)
  const triangles=g.meshes[0].primitives.reduce((s,p)=>s+g.accessors[p.indices].count/3,0)
  const top=Math.max(...g.meshes[0].primitives.map(p=>g.accessors[p.attributes.POSITION].max[1]))
  if(i%3){assert.ok(triangles<lastTriangles*.65);assert.ok(Math.abs(top-firstHeight)<.13)}
  else {firstHeight=top;assert.ok(triangles>1500)}
  lastTriangles=triangles
  for(const name of ['bloomFlower','bloomLeaf','bloomStem']){
   assert.ok(g.materials.some(m=>estateMaterialSurface(m)===estateSurfaces[name]),name)
  }
 }
})
