// Add fitted club props, four golf swings, three score reactions and a looped breathing idle.
import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createSwingSampler} from '../../../animation/boofio-swing.mjs'
import {createReactionSampler} from '../../../animation/boofio-reaction.mjs'
import {createDetailPose} from '../../../animation/estate-detail.mjs'
import {createAddressAnimator} from '../../../animation/boofio-address.mjs'
const at=relative=>fileURLToPath(new URL(relative,import.meta.url))
const runtime=process.argv[2]||at('../Boofie_Estate_Golfer.glb')
const out=process.argv[3]||at('../Boofie_Estate_Golfer_Animated.glb')
execFileSync(process.execPath,[at('../../../animation/bake-motion.mjs'),runtime,out])
const file=readFileSync(out),jsonLength=file.readUInt32LE(12)
const g=JSON.parse(file.subarray(20,20+jsonLength)),old=file.subarray(28+jsonLength,28+jsonLength+g.buffers[0].byteLength)
const blocks=[old];let bytes=old.length
function field(rows,type){
 const pad=Buffer.alloc((4-bytes%4)%4);blocks.push(pad);bytes+=pad.length
 const values=Buffer.from(Float32Array.from(rows.flat()).buffer)
 const v=g.bufferViews.length;g.bufferViews.push({buffer:0,byteOffset:bytes,byteLength:values.length})
 bytes+=values.length;blocks.push(values)
 const spec={bufferView:v,componentType:5126,count:rows.length,type}
 if(type==='SCALAR'){spec.min=[rows[0]];spec.max=[rows.at(-1)]}
 return g.accessors.push(spec)-1
}
const json=path=>JSON.parse(readFileSync(at(path)))
const base=createSwingSampler(json('../../../animation/skeleton.json'),json('../../../animation/clubs/catalogue.json'))('driver',0)
const animate=createAddressAnimator()
// Both head glances and both club rehearsals settle before wrapping the idle clip.
const duration=8.4,steps=252
const times=Array.from({length:steps+1},(_,i)=>i*duration/steps)
const frames=times.map(t=>animate(base,{type:'driver',phase:t<duration-.40?'ready':'charging',swingPhase:0,time:t}))
const idle={name:'Idle',samplers:[],channels:[],extras:{loop:true,duration_seconds:duration,
 description:'A two-handed club waggle, target glance and settling breath, looping through still address.'}}
const clock=field(times,'SCALAR'),bookends=field([0,duration],'SCALAR')
const match=(a,b)=>a.every((v,i)=>Math.abs(b[i]-v)<1e-7)
function chan(node,path,rows){
 const constant=rows.every(r=>match(r,rows[0]))
 if(constant)rows=[rows[0],rows[0]]
 if(path==='rotation')for(let i=1;i<rows.length;i++)if(rows[i].reduce((s,x,k)=>s+x*rows[i-1][k],0)<0)rows[i]=rows[i].map(v=>-v)
 idle.channels.push({sampler:idle.samplers.length,target:{node,path}})
 idle.samplers.push({input:constant?bookends:clock,interpolation:'LINEAR',output:field(rows,path==='rotation'?'VEC4':'VEC3')})
}
// Reset every property that the other clips write, so switching back to Idle also works.
const nodes=g.skins[0].joints,mount=g.nodes.findIndex(n=>n.name==='Club_Motion_Mount')
const required=g.animations[0].channels.map(c=>c.target)
for(const {node,path} of required){
 const j=nodes.indexOf(node)
 if(j>=0)chan(node,path,frames.map(p=>p.joints[j][path]))
 else if(node===mount)chan(node,path,frames.map(p=>p.club[path]))
 else if(path==='scale'){
  const enabled=node===g.nodes[mount].children[0]?1:0
  chan(node,path,[[enabled,enabled,enabled]])
 }
}
for(const j of [4,5,20,37,24,26,28,32,41,43,45,49])for(const path of ['rotation','translation']){
 if(required.some(r=>r.node===nodes[j]&&r.path===path))continue
 const rows=frames.map(p=>p.joints[j][path])
 if(!rows.every(r=>match(r,rows[0])))chan(nodes[j],path,rows)
}
g.animations.unshift(idle)
const skin=g.skins[0]
if(skin.extras?.detailRig==='estate-portrait-v1'){
 const originalRig=json('../../../animation/skeleton.json'),clubs=json('../../../animation/clubs/catalogue.json')
 const swing=createSwingSampler(originalRig,clubs),reaction=createReactionSampler(originalRig,clubs)
 const extras=skin.joints.slice(skin.extras.baseJointCount),detail=createDetailPose(extras.map(i=>g.nodes[i]))
 const neutral=detail(base.joints,{clip:'Idle',time:0})
 for(const [i,node] of extras.entries()){
  g.nodes[node].rotation=neutral[i].rotation;g.nodes[node].translation=neutral[i].translation
 }
 for(const clip of g.animations){
  const isIdle=clip===idle, isSwing=clip.name.startsWith('Swing_'), key=clip.name.split('_')[1]
  const motion=isSwing?swing:reaction
  const length=isIdle?duration:motion(key,0).duration
  const samples=isIdle?times:Array.from(new Set([...Array.from({length:Math.ceil(length*60)},(_,i)=>i/60),.68*length,length])).sort((a,b)=>a-b)
  const input=field(samples,'SCALAR'),ends=field([0,length],'SCALAR')
  const sequence=samples.map((time,k)=>{
   const phase=time/length,body=isIdle?frames[k]:motion(key,phase)
   return detail(body.joints,{clip:clip.name,phase,time})
  })
  for(const [i,node] of extras.entries())for(const path of ['rotation','translation']){
   let rows=sequence.map(f=>f[i][path])
   const constant=rows.every(r=>match(r,rows[0]))
   if(constant)rows=[rows[0],rows[0]]
   else if(path==='rotation')for(let k=1;k<rows.length;k++)if(rows[k].reduce((sum,x,j)=>sum+x*rows[k-1][j],0)<0)rows[k]=rows[k].map(x=>-x)
   clip.channels.push({sampler:clip.samplers.length,target:{node,path}})
   clip.samplers.push({input:constant?ends:input,output:field(rows,path==='rotation'?'VEC4':'VEC3'),interpolation:'LINEAR'})
  }
 }
}
g.nodes[mount].name='Club_Motion_Mount'
g.asset.extras={...g.asset.extras,title:'Boofio • Glasshouse Estate',version:'3.0',runtimeRig:'boofio-right-handed-v1',restPose:'Static scene is the two-handed driver address. Skin inverse binds retain the rest T pose.',
 clips:g.animations.map(a=>a.name)}
g.buffers=[{byteLength:bytes}]
const j=Buffer.from(JSON.stringify(g)),js=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]),bin=Buffer.concat([...blocks,Buffer.alloc((4-bytes%4)%4)])
const h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+js.length+bin.length,8);h.writeUInt32LE(js.length,12);h.write('JSON',16)
const h2=Buffer.alloc(8);h2.writeUInt32LE(bin.length);h2.write('BIN\0',4)
writeFileSync(out,Buffer.concat([h,js,h2,bin]))
console.log(out,g.animations.map(a=>a.name))
