// Rebuild the standalone, standard glTF animation library, with no DCC dependencies.
// node bake-motion.mjs [Boofio_Skinned.glb] [output.glb]
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createSwingSampler} from './boofio-swing.mjs';
import {createReactionSampler} from './boofio-reaction.mjs';
const here=p=>fileURLToPath(new URL(p,import.meta.url));
const json=p=>JSON.parse(readFileSync(here(p)));
function open(path){
  const data=readFileSync(path), len=data.readUInt32LE(12), g=JSON.parse(data.subarray(20,20+len));
  return {g,bin:data.subarray(28+len,28+len+g.buffers[0].byteLength)};
}
const source=open(process.argv[2]??here('../characters/boofio/Boofio_Skinned.glb'));
const g=source.g, blocks=[source.bin];let bytes=source.bin.length;
function append(data){
  const pad=Buffer.alloc((4-bytes%4)%4);blocks.push(pad,data);bytes+=pad.length+data.length;
  return bytes-data.length;
}
const rig=json('./skeleton.json'),cat=json('./clubs/catalogue.json');
const swing=createSwingSampler(rig,cat),reward=createReactionSampler(rig,cat);
const props=[['driver','acapulco-gold'],['iron','sprout'],['wedge','flower'],['putter','diamond-dust']];
const mount=g.nodes.length; g.nodes.push({name:'Club_Motion_Mount',children:[]});
g.scenes[g.scene??0].nodes.push(mount);
for(const [type,finish] of props){
  const prop=open(here('./clubs/'+type+'_'+finish+'.glb')),p=prop.g;
  const offset=append(prop.bin),firstView=g.bufferViews.length,firstAccessor=g.accessors.length;
  const firstMesh=g.meshes.length, firstMaterial=g.materials.length, firstNode=g.nodes.length;
  for(const v of p.bufferViews)g.bufferViews.push({...v,byteOffset:(v.byteOffset??0)+offset});
  for(const a of p.accessors)g.accessors.push({...a,bufferView:a.bufferView+firstView});
  g.materials.push(...p.materials);
  for(const mesh of p.meshes){
    const primitives=mesh.primitives.map(v=>({...v,attributes:Object.fromEntries(Object.entries(v.attributes).map(([k,id])=>[k,id+firstAccessor])),indices:v.indices+firstAccessor,material:v.material+firstMaterial}));
    g.meshes.push({...mesh,primitives});
  }
  for(const n of p.nodes){
    const item={...n,name:type+'_'+n.name};
    if(n.mesh!==undefined)item.mesh=n.mesh+firstMesh;
    if(n.children)item.children=n.children.map(i=>i+firstNode);
    if(n.mesh!==undefined)item.scale=type==='driver'?[1,1,1]:[0,0,0];
    g.nodes.push(item);
  }
  g.nodes[mount].children.push(firstNode);
}
// Core club and full-body curves address the shared original golf rig. The
// estate character bakes its appended skin controls after these curves exist.
const jointNodes=g.skins[0].joints.slice(0,rig.joints.length);
const motions=[...props.map(([type])=>[type,'Swing_'+type,swing]),...['birdie','par','bogey'].map(s=>[s,'Result_'+s,reward])].map(([type,name,sampler])=>{
  const {duration}=sampler(type,0);const n=Math.ceil(duration*60);
  const times=Array.from(new Set([...Array.from({length:n},(_,i)=>i/60),duration*.68,duration])).sort((a,b)=>a-b);
  return {type,name,duration,times,poses:times.map(t=>sampler(type,t/duration))};
});
function field(values,type) {
  const arr=new Float32Array(values.flat()),buf=Buffer.from(arr.buffer);
  const view=g.bufferViews.length;g.bufferViews.push({buffer:0,byteOffset:append(buf),byteLength:buf.byteLength});
  const a={bufferView:view,componentType:5126,count:values.length,type};
  if(type==='SCALAR'){a.min=[arr[0]];a.max=[arr.at(-1)]}
  const ix=g.accessors.length;g.accessors.push(a);return ix;
}
function equal(a,b,epsilon=1e-7){return a.every((v,i)=>Math.abs(v-b[i])<=epsilon)}
const rest=motions[0].poses[0];
const animated=jointNodes.map((id,j)=>{
  const a=[];
  for(const key of ['rotation','translation']){
    const initial=rest.joints[j][key];
    g.nodes[id][key]=initial;
    if(motions.some(clip=>clip.poses.some(p=>!equal(p.joints[j][key],initial))))a.push(key);
  }
  return a;
});
Object.assign(g.nodes[mount],rest.club); g.animations=[];
for(const motion of motions){
  const {times,poses,type,duration}=motion, t=field(times,'SCALAR');
  const samplers=[],channels=[];
  function channel(node,path,rows){
    if(path==='rotation')rows=rows.reduce((all,q)=>{
      if(all.length && q.reduce((s,x,i)=>s+x*all.at(-1)[i],0)<0)q=q.map(x=>-x);
      all.push(q);return all;
    },[]);
    let input=t;
    if(rows.every(v=>equal(v,rows[0]))) {rows=[rows[0],rows[0]];input=field([0,duration],'SCALAR')}
    const out=field(rows,path==='rotation'?'VEC4':'VEC3');
    channels.push({sampler:samplers.length,target:{node,path}});
    samplers.push({input,output:out,interpolation:'LINEAR'});
  }
  jointNodes.forEach((id,j)=>{for(const path of animated[j])channel(id,path,poses.map(p=>p.joints[j][path]));});
  for(const path of ['rotation','translation'])channel(mount,path,poses.map(p=>p.club[path]));
  const active=props.some(([key])=>key===type)?type:'putter';
  props.forEach(([key],i)=>{const v=key===active?1:0;channel(g.nodes[mount].children[i],'scale',poses.map(()=>[v,v,v]))});
  const extras=motion.name.startsWith('Swing')?{event:'club_contact',time_seconds:duration*.68,ball_center_m:poses[0].ball,shot_direction:[1,0,0]}:{event:'holed_score_reaction',score:type};
  g.animations.push({name:motion.name,samplers,channels,extras});
}
g.asset.extras={...g.asset.extras,motion_credit:'Putt Putt Give / fitted club collection and seven keyed motions developed for this prototype.',clip_note:'Each swing contains an explicit key at its contact event. Prop visibility stays with the selected shot. Turn off the four prop nodes if supplying separate inventory gear.'};
g.buffers=[{byteLength:bytes}];
const string=Buffer.from(JSON.stringify(g)),js=Buffer.concat([string,Buffer.alloc((4-string.length%4)%4,32)]);
const bin=Buffer.concat([...blocks,Buffer.alloc((4-bytes%4)%4)]);
const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+js.length+bin.length,8);header.writeUInt32LE(js.length,12);header.write('JSON',16);
const bh=Buffer.alloc(8);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004e4942,4);
const output=process.argv[3]??here('./Boofio_Golf_Motion.glb');
writeFileSync(output,Buffer.concat([header,js,bh,bin]));console.log(output,g.animations.map(a=>a.name));
