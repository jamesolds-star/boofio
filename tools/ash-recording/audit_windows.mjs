// Compare physical presentation windows with actual measured takes using the real
// director and solver. Independent trials test fit; normal commentary cooldowns
// would make a real round quieter than this upper bound.
import {readFileSync,writeFileSync} from 'node:fs'
import {bearing,bunkers,centre,clubs,demoRound,distance,height,hole,pin,readLie,tee,zone} from '../../richmond/src/course.mjs'
import {courseFeatures} from '../../richmond/src/real-course.mjs'
import {createAshDirector} from '../../richmond/src/ash/director.mjs'
import {setupCandidates} from '../../richmond/src/ash/setup-rules.mjs'
import {shotCandidates} from '../../richmond/src/ash/shot-rules.mjs'
import {previewWeather} from '../../richmond/src/weather.mjs'
const data=JSON.parse(readFileSync(new URL('../../evidence/ash-mastering.json',import.meta.url),'utf8'))
const duration=new Map(data.clips.map(r=>[r.id,r.playable_ms]))
const profile={latitude:hole.teeLatitude,longitude:hole.teeLongitude,northBearingDeg:hole.bearingDegrees,timeZone:'Europe/London'}
const greenPoints=courseFeatures.find(f=>f.osmId==='w793278544')?.points
const flightBeats=[.4,1.35,2.65,4.85,5.5]

function allows(id,e){
 let now=10000,started=false
 const player={canPlay:()=>true,lengthMs:c=>duration.get(c.id),play(cue,opts){
  opts.onStart?.();started=true;return Promise.resolve(true)
 }}
 const director=createAshDirector({player,matches:()=>[[id]],clock:()=>now,random:()=>0})
 director.reset(e.roundId)
 director.update({...e,nowMs:now})
 for(let k=1;k<=10&&!started;k++){
  now=10000+50*k
  director.update({...e,kind:'tick',elapsed:e.elapsed+k*.05,nowMs:now})
 }
 return started
}
const examples=[]
for(const mode of ['dry','breeze','rain']){
 const weather=previewWeather(profile,mode)
 const shots=demoRound(weather,mode)
 for(const [i,shot] of shots.entries()){
  let target=pin
  if(i===0){
   const z=tee.z+Math.cos(bearing(tee))*distance(tee)*.625
   target={x:centre(z),z}
  }else if(i===1){
   const a=bearing(shot.from,pin)
   for(const turn of [-.56,.56,1.5,-1.5,2.7]){
    const p={x:pin.x+5.35*Math.sin(a+turn),z:pin.z+5.35*Math.cos(a+turn)}
    if(zone(p.x,p.z)==='Green'){target=p;break}
   }
  }
  const span=distance(shot.from,target)
  const aimPoint={x:shot.from.x+span*Math.sin(shot.angle),z:shot.from.z+span*Math.cos(shot.angle)}
  const common={playerId:'player',aimPoint,targetSurface:zone(aimPoint.x,aimPoint.z),roundId:'audit-'+mode,holeId:'richmond-princes-8',strokeId:i+1,stroke:i+1,strokes:i+1,par:hole.par,phase:'flight',venue:'course',
   putts:shot.club==='Putter'?1:0,shot,history:shots.slice(0,i),club:clubs.find(c=>c.name===shot.club),address:shot.from,
   read:readLie(shot.from,shot.angle),aim:shot.angle,pin,height,zone,centre,bunkers,greenPoints,weather,weatherMode:mode,handedness:'right'}
  const events=[
   ...flightBeats.filter(t=>t<shot.elapsed).map(elapsed=>({kind:'flight',elapsed})),
   ...shot.impactEvents.map((impact,impactIndex)=>({kind:'impact',elapsed:impact.time,impact,impactIndex,contactIndex:impactIndex}))
  ].sort((a,b)=>a.elapsed-b.elapsed)
  const trials=[]
  for(const e of events){
   const facts={...common,...e}
   const next=Math.min(...[shot.firstLanding?.time,shot.cupEntry?.time,shot.elapsed].filter(t=>Number.isFinite(t)&&t>e.elapsed))
   const ids=[...new Set([...setupCandidates(facts),...shotCandidates(facts)])].filter(id=>duration.has(id))
   if(!ids.length)continue
   trials.push({kind:e.kind,at_s:+e.elapsed.toFixed(3),next_boundary_s:Number.isFinite(next)?+next.toFixed(3):null,
    eligible_facts:ids,allowed_by_director:ids.filter(id=>allows(id,facts))})
  }
  examples.push({weather:mode,stroke:i+1,club:shot.club,elapsed_s:+shot.elapsed.toFixed(3),
     first_landing_s:shot.firstLanding?+shot.firstLanding.time.toFixed(3):null,trials})
 }
}
const opportunities=examples.flatMap(e=>e.trials)
const offered=[...new Set(opportunities.flatMap(x=>x.eligible_facts))].sort()
const fitting=[...new Set(opportunities.flatMap(x=>x.allowed_by_director))].sort()
const result={mastered_clips:data.clips.length,scope:'Three solver demo holes. Normal-speed player flight/impact only. Tests individual factual candidates independently; not a guarantee of playback or cue availability in other events, holes, practice, career or callbacks.',
 trial_positions:opportunities.length,potential_cue_ids:offered,ids_fitting_at_least_once:fitting,ids_without_a_fit_in_these_trials:offered.filter(x=>!fitting.includes(x)),examples}
const report=new URL('../../evidence/ash-audio-windows.json',import.meta.url)
writeFileSync(report,JSON.stringify(result,null,2)+'\n')
console.log('Measured '+offered.length+' candidate IDs across '+opportunities.length+' factual observation positions; '+fitting.length+' IDs fit at least once.')
