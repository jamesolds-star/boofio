// One skinned mesh per visited opponent. Replay changes wait for the selected club;
// an out-of-date loader can finish warming the cache without displaying the wrong golfer.
import {loadGolfActor} from '../../viewer/skinned-glb.mjs'
import {createRivalSampler,rivalAddressIdle} from '../../rivals/rival-poses.mjs'
import {height,normal} from './course.mjs'
import {windupSeconds} from './stroke-timing.mjs'
import {clubType,golferWorld,rigPhase} from './boofio-placement.mjs'

const roster = {clementine:'Clementine',kush:'Kush',haze:'Haze'}
const rootFile=relative=>new URL(relative,import.meta.url).href
const clubFile=type=>rootFile('../../equipment/'+type+'_seed.glb')

export function createRivalActors(gl){
 const cache=new Map()
 const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
 let serial=0,prepared=null,disposed=false
 function load(id,type){
  const name=roster[id]
  if(!name)return Promise.reject(new Error('Unknown golfer '+id))
  let entry=cache.get(id)
  if(!entry){
   entry={name,id,club:type,wanted:type,actor:null,base:null,work:null}
   cache.set(id,entry)
  }
  entry.wanted=type
  if(!entry.work){
   const job=async()=>{
    if(!entry.actor){
     const actor=await loadGolfActor(gl,rootFile('../../rivals/lod/'+name+'.glb'),clubFile(entry.club),{jointCount:34})
     if(disposed){actor.dispose();return null}
     entry.actor=actor
     entry.sample=createRivalSampler(id,actor.restJoints)
     entry.base=new Map()
    }
    while(!disposed&&entry.club!==entry.wanted){
     const desired=entry.wanted
     if(await entry.actor.setClub(clubFile(desired)))entry.club=desired
    }
    return entry
   }
   entry.work=job().catch(error=>{
    entry.actor?.dispose();cache.delete(id);throw error
   }).finally(()=>{entry.work=null})
  }
  return entry.work
 }
 async function prepare(id,clubName='Driver'){
  const ticket=++serial
  prepared=null
  if(!id||disposed)return false
  const type=clubType(clubName)
  const entry=await load(id,type)
  if(disposed||ticket!==serial||entry?.club!==type)return false
  prepared=entry
  return true
 }
 function draw(state,camera,vp){
  const id=state.rival?.id,type=clubType(state.club),entry=prepared
  if(!entry||entry.id!==id||entry.club!==type)return false
  if(!entry.base.has(type))entry.base.set(type,entry.sample(type,0))
  const address=state.address??state.ball,base=entry.base.get(type)
  const phase=rigPhase(state.swing??0,base.impactPhase)
  let pose=phase>0?entry.sample(type,phase):base
  if (state.phase==='address' && phase===0) {
    const toTakeaway=-state.clock-windupSeconds(type==='putter')
    pose=rivalAddressIdle(base,id,toTakeaway,reducedMotion?.matches)
  }
  const surface=normal(address.x,address.z),floor=height(address.x,address.z)
  const world=golferWorld(pose.ball,[address.x,floor+pose.ball[1],address.z],state.aim??0,surface)
  entry.actor.draw({vp,world,joints:pose.joints,club:pose.club,eye:camera.eye,weather:state.weather,shadow:true,ground:[0,0],sun:[.780,.430,.454]})
  gl.canvas.dataset.actor=entry.name
  gl.canvas.dataset.equipment=type+'_seed'
  gl.canvas.dataset.kit=id
  return true
 }
 function dispose(){disposed=true;serial++;prepared=null;for(const entry of cache.values())entry.actor?.dispose();cache.clear()}
 return {prepare,draw,dispose}
}
