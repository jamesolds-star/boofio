import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRivalSampler,RIVAL_IMPACT_PHASE} from '../rival-poses.mjs'

const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const add=(a,b)=>a.map((v,i)=>v+b[i])
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const scale=(a,s)=>a.map(v=>v*s)
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0)
const names=['Clementine','Kush','Haze'], types=['driver','iron','wedge','putter']
function glb(relative) {
  const bytes=readFileSync(new URL(relative,import.meta.url)), size=bytes.readUInt32LE(12)
  return {doc:JSON.parse(bytes.toString('utf8',20,20+size)),bin:bytes.subarray(28+size)}
}
// Matrix implementation independent of runtime's quaternion math, in row-major test order.
function transform(joint) {
  const [x,y,z,w]=joint.rotation,[a,b,c]=joint.translation
  return [1-2*y*y-2*z*z,2*x*y-2*z*w,2*x*z+2*y*w,a,
    2*x*y+2*z*w,1-2*x*x-2*z*z,2*y*z-2*x*w,b,
    2*x*z-2*y*w,2*y*z+2*x*w,1-2*x*x-2*y*y,c,0,0,0,1]
}
function mm(a,b) {
  return Array.from({length:16},(_,i)=>{
    const row=i-(i%4), j=i%4
    return a[row]*b[j]+a[row+1]*b[4+j]+a[row+2]*b[8+j]+a[row+3]*b[12+j]
  })
}
function apply(m,v) {
  return [0,4,8].map(k=>m[k]*v[0]+m[k+1]*v[1]+m[k+2]*v[2]+m[k+3])
}
function world(joints,parents) {
  const result=[]
  joints.forEach((j,i)=>{const m=transform(j);result.push(parents[i]<0?m:mm(result[parents[i]],m))})
  return result
}
function skeleton(path) {
  const {doc,bin}=glb(path), nodes=doc.nodes, ids=doc.skins[0].joints
  const clip=doc.animations.find(a=>a.name==='Five iron address'), address=new Map()
  for (const channel of clip.channels) {
    const ac=doc.accessors[clip.samplers[channel.sampler].output]
    const ptr=(doc.bufferViews[ac.bufferView].byteOffset??0)+(ac.byteOffset??0)
    address.set(channel.target.node,Array.from({length:4},(_,i)=>bin.readFloatLE(ptr+i*4)))
  }
  return {parents:ids.map(id=>ids.findIndex(parent=>nodes[parent].children?.includes(id))),
    joints:ids.map(id=>({name:nodes[id].name,translation:nodes[id].translation,rotation:address.get(id)??[0,0,0,1]}))}
}
const skins=Object.fromEntries(names.map(name=>[name,skeleton('../'+name+'.glb')]))
const gear=Object.fromEntries(types.map(type=>{
  const {doc}=glb('../../equipment/'+type+'_seed.glb')
  return [type,Object.fromEntries(doc.nodes.slice(1).map(n=>[n.name,n.translation]))]
}))
const socket=(pose,local)=>apply(transform(pose.club),scale(local,pose.club.scale[0]))
const xyz=m=>[m[3],m[7],m[11]]

for (const name of names) {
  const skin=skins[name], sample=createRivalSampler(name,skin.joints)
  const get=(bones,n)=>bones[skin.joints.findIndex(j=>j.name===n)]
  test(name+' original address, stable arm spans, both grips and both soles throughout four swings',()=>{
    const anchor=world(skin.joints,skin.parents), address=world(sample('5 Iron',0).joints,skin.parents)
    for (const id of ['spine','chest','neck','head','L_foot','R_foot']) assert.ok(dist(get(anchor,id),get(address,id))<1e-6,id)
    for (const id of ['L_palm_socket','R_palm_socket']) assert.ok(dist(xyz(get(anchor,id)),xyz(get(address,id)))<.014,id)
    for (const type of types) {
      const markers=gear[type]
      let apex=0,minHeight=10
      for (let i=0;i<=120;i++) {
        const pose=sample(type,i/120), bones=world(pose.joints,skin.parents)
        assert.equal(pose.joints.length,34)
        for (const [k,j] of pose.joints.entries()) {
          assert.equal(j.name,skin.joints[k].name)
          if (j.name==='pelvis') assert.ok(dist(j.translation,skin.joints[k].translation)<.055)
          else assert.deepEqual(j.translation,skin.joints[k].translation)
          assert.ok(j.rotation.every(Number.isFinite) && Math.abs(Math.hypot(...j.rotation)-1)<5e-7)
        }
        for (const [id,point] of [['L_palm_socket',markers.Grip_Lead],['R_palm_socket',markers.Grip_Trail]]) {
          assert.ok(dist(xyz(get(bones,id)),socket(pose,point))<.0001,type+' '+id+' '+i)
        }
        for(const id of ['R_foot','L_foot','R_toe','L_toe']) assert.ok(dist(get(anchor,id),get(bones,id))<1e-6)
        const face=socket(pose,markers.Impact_Face)
        minHeight=Math.min(minHeight,face[1]);apex=Math.max(apex,face[1])
        // The entire line from the lead grip to the club face clears the cranium.
        const grip=socket(pose,markers.Grip_Lead), shaft=sub(face,grip), head=xyz(get(bones,'head'))
        const u=Math.max(0,Math.min(1,dot(sub(head,grip),shaft)/dot(shaft,shaft)))
        assert.ok(dist(head,add(grip,scale(shaft,u)))>.25,type+' head clearance')
      }
      assert.ok(minHeight>.008)
      if (type==='putter') assert.ok(apex<.11)
      if (type==='driver') {
        assert.ok(apex>1.7)
        const top=world(sample(type,.52).joints,skin.parents), finish=world(sample(type,.97).joints,skin.parents)
        assert.ok(xyz(get(finish,'pelvis'))[0]-xyz(get(top,'pelvis'))[0]>.047)
        assert.ok(dist(get(top,'L_shin'),get(finish,'L_shin'))>.09)
      }
    }
  })
  test(name+' original club surfaces arrive ball-tangent, grooved face leads and impact travels down the target line',()=>{
    for (const type of types) {
      const marker=gear[type].Impact_Face, impact=sample(type,RIVAL_IMPACT_PHASE)
      const face=socket(impact,marker)
      assert.ok(dist(add(face,[.021335,0,0]),impact.ball)<1e-7)
      assert.ok(Math.abs(impact.ball[1]-(type==='driver'?.050:.021335))<1e-7)
      const direction=sub(socket(impact,[0,0,1]),impact.club.translation)
      assert.ok(direction[0]/Math.hypot(...direction)>.96)
      const before=socket(sample(type,.679),marker), after=socket(sample(type,.681),marker)
      assert.ok(before[0]<face[0] && after[0]>face[0])
      assert.ok((after[0]-before[0])/.002>(type==='putter'?1.25:9))
      assert.ok(Math.abs(after[0]-face[0])/Math.abs(face[0]-before[0])>.9)
      assert.deepEqual(sample(type,.68),impact)
    }
  })
}
test('the three original swing signatures differ, both irons resolve, snapshots are isolated and invalid inputs fail',()=>{
  const angularWidths=names.map(n=>{
    const sample=createRivalSampler(n), frame=sample('Driver',.53)
    return frame.club.rotation[2]
  })
  assert.equal(new Set(angularWidths).size,3)
  const sample=createRivalSampler('KUSH')
  assert.deepEqual(sample('5 Iron',.5),sample('7-iron',.5))
  const pose=sample('wedge',0)
  assert.deepEqual(pose,sample('wedge',-2))
  pose.joints[1].translation[0]=300
  assert.notEqual(sample('wedge',0).joints[1].translation[0],300)
  assert.throws(()=>sample('driver',NaN),RangeError)
  assert.throws(()=>sample('hybrid',0),RangeError)
  assert.throws(()=>createRivalSampler('Boofio'),RangeError)
  assert.throws(()=>createRivalSampler('Haze',[]),/rig/)
})
