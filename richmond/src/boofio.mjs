import { createAddressAnimator } from '../../animation/boofio-address.mjs'
import { createReactionSampler,scoreReaction } from '../../animation/boofio-reaction.mjs'
import { equippedFinish, equippedGolfer, equippedLook } from './round-career.mjs'
import { loadGolfActor } from '../../viewer/skinned-glb.mjs'
import { createSwingSampler } from '../../animation/boofio-swing.mjs'
import { clubType, rigPhase } from './boofio-placement.mjs'
import { hole } from './course.mjs'
import { swingPose,windupSeconds } from './stroke-timing.mjs'
import { fittedStrikeWorld } from './strike-presentation.mjs'

const file = relative => new URL(relative, import.meta.url).href
async function json(url) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Could not load ' + url)
  return response.json()
}

export async function createBoofio(gl, announce) {
  const clubFile = (type, finish) => file('../../animation/clubs/' + type + '_' + finish + '.glb')
  const initialGolfer=equippedGolfer()
  const [skeleton, catalogue, mesh] = await Promise.all([
    json(file('../../characters/boofio/skeleton.json')),
    json(file('../../animation/clubs/catalogue.json')),
    loadGolfActor(gl, file(initialGolfer), clubFile('driver','seed'))
  ])
  const sample = createSwingSampler(skeleton,catalogue)
  const reaction=createReactionSampler(skeleton,catalogue)
  const addressFrame=createAddressAnimator()
  const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const base = Object.fromEntries(['driver','iron','wedge','putter'].map(type => [type,sample(type,0)]))
  const headIndex = base.driver.joints.findIndex(joint => joint.name === 'head_aimcont_06')
  let cachedHeadPose, cachedHeadWeight, cachedHeadJoints
  function addressPortrait(joints,phase,celebrating) {
    if(celebrating || headIndex < 0 || phase >= .78 || !loadedPlayer.includes('/boofie-estate/')) return joints
    const release = Math.max(0,(phase-.30)/.48)
    const weight = 1 - release*release*(3-2*release)
    if(joints===cachedHeadPose && weight===cachedHeadWeight) return cachedHeadJoints
    // Let the far eye read in the address portrait. Release the turn as the
    // head follows the shot. The arms, club socket and collision sampler use the original pose.
    const head = joints[headIndex]
    const [x,y,z,w] = head.rotation
    const angle = -24*weight*Math.PI/360
    const s = Math.sin(angle), c = Math.cos(angle)
    cachedHeadJoints = joints.slice()
    cachedHeadJoints[headIndex] = {...head,rotation:[x*c-z*s,y*c+w*s,z*c+x*s,w*c-y*s]}
    cachedHeadPose = joints
    cachedHeadWeight = weight
    return cachedHeadJoints
  }
  const finishMenu = document.getElementById('practice-finish')
  let wantedClub='driver_seed', loadedClub=wantedClub
  let wantedPlayer=initialGolfer, loadedPlayer=initialGolfer
  let failedKey='', pending=false
  async function sync() {
    pending = true
    try {
      while(wantedClub!==loadedClub || wantedPlayer!==loadedPlayer) {
        const club=wantedClub, golfer=wantedPlayer
        if(club!==loadedClub) {
          const split=club.indexOf('_')
          await mesh.setClub(clubFile(club.slice(0,split),club.slice(split+1)))
          loadedClub=club
        }
        if(golfer!==loadedPlayer) {
          await mesh.setPlayer(file(golfer))
          loadedPlayer=golfer
        }
      }
      failedKey=''
    } catch(error) {
      failedKey=wantedClub+'|'+wantedPlayer
      announce('Could not equip this selection. '+error.message)
    } finally {pending=false}
  }
  let addressRadius=.046
  function faceTrace(state) {
    const t=state.clock,type=clubType(state.club),putting=type==='putter'
    if(!state.shot||state.celebrate!=null||state.view!=='3d'||!['swing','flight'].includes(state.phase)||
       !Number.isFinite(t)||t<-.045||t>(putting?.022:.047)||loadedClub!==wantedClub)return
    const power=state.power??1
    if(power<.12)return
    const rig=base[type],world=fittedStrikeWorld(rig.ball,state,t<=0?state.displayRadius:addressRadius)
    const points=[]
    // Only the fitted club's sweet spot is sampled. The skin and arm IK are
    // evaluated once by draw, regardless of how many points form the afterimage.
    for(let i=0;i<7;i++){
      const time=t-(1-i/6)*(putting?.034:.027)
      const phase=rigPhase(swingPose(time,windupSeconds(putting)),rig.impactPhase)
      const [x,y,z]=sample.face(type,phase,power)
      points.push([0,1,2].map(k=>world[k]*x+world[4+k]*y+world[8+k]*z+world[12+k]))
    }
    const envelope=Math.max(0,Math.min(1,(t+.045)/.018,((putting?.022:.047)-t)/.030))
    return {points,opacity:envelope*(putting?.48:.7)*Math.sqrt(power)}
  }
  function draw(state, camera, vp) {
    const requestedType=clubType(state.club)
    const finish=finishMenu.value==='equipped'?equippedFinish(state.club):finishMenu.value
    wantedClub=requestedType+'_'+finish
    wantedPlayer=equippedGolfer()
    if(!pending && (wantedClub!==loadedClub || wantedPlayer!==loadedPlayer) && failedKey!==wantedClub+'|'+wantedPlayer)void sync()
    // The renderer retains the previous club until the replacement is resident.
    // Keep drawing its fitted pose so Boofio never disappears during a club change.
    const type=loadedClub.slice(0,loadedClub.indexOf('_'))
    if(state.view==='3d'&&(!state.inMotion||state.clock===0)&&state.celebrate==null)addressRadius=state.displayRadius??.046
    const phase = rigPhase(state.swing ?? 0, base[type].impactPhase)
    const strokePose = state.celebrate!=null ? reaction(scoreReaction(state.stroke,hole.par),state.celebrate,type,state.power) : phase === 0 ? base[type] : sample(type,phase,state.power)
    const pose = addressFrame(strokePose,{time:state.time, phase:state.phase, type, swingPhase:phase, reducedMotion:reducedMotion?.matches})
    const world = fittedStrikeWorld(pose.ball,state,addressRadius)
    const look=equippedLook()
    const clip=state.celebrate!=null?'Result_'+scoreReaction(state.stroke,hole.par):phase>0?'Swing_'+type:'Idle'
    const detailState={clip,phase:state.celebrate??phase,time:state.time??0,reducedMotion:reducedMotion?.matches}
    const view = {detailState,wardrobe:look.factors,vp,world,joints:addressPortrait(pose.joints,phase,state.celebrate!=null),club:pose.club,eye:camera.eye,ground:[0,0],sun:[.780,.430,.454],weather:state.weather}
    mesh.draw({...view,shadow:true})
    if (gl.canvas.dataset.actor !== 'Boofio') gl.canvas.dataset.actor='Boofio'
    gl.canvas.dataset.skinJoints=String(mesh.diagnostics.joints)
    gl.canvas.dataset.equipment=loadedClub
    gl.canvas.dataset.kit=look.kit
    gl.canvas.dataset.model=loadedPlayer.split('/').pop()
    return {type,phase,finish}
  }
  return {draw,faceTrace}
}
