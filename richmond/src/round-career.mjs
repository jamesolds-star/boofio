import {estateWardrobe} from '../../estate/wardrobe.mjs'
import { openCareer } from '../../progression/storage.mjs'
import { mountClubhouse } from '../../progression/clubhouse.mjs'
import { FINISHES } from '../../progression/catalogue.mjs'
import { createAwardTracker } from './ash/career-rules.mjs'

let profile
const names = {'Driver':'driver','5 Iron':'5-iron','7 Iron':'7-iron','Wedge':'wedge','Putter':'putter'}
export function equippedFinish(club) {
  return FINISHES[profile?.bag[names[club]]?.tier ?? 0].id
}
export function equippedGolfer() {
  return '../../characters/boofie-estate/Boofie_Estate_Golfer.glb'
}

export function equippedGardenStage() {
  const holes=profile?.holes ?? 0
  return holes>=3?2:holes>=1?1:0
}

export function equippedLook() {
  return estateWardrobe(profile?.worn)
}

export async function initCareer(startDaily) {
  const db = await openCareer()
  profile = await db.profile()
  const first85 = createAwardTracker(profile)
  const trigger = document.getElementById('open-bud-club')
  const ui = mountClubhouse(document.getElementById('bud-club'),{
    career:db,
    onEquip(updated) {
      profile=updated
      document.getElementById('practice-finish').value='equipped'
    },
    onClose() {trigger.focus()},
    onDaily:startDaily
  })
  trigger.disabled=false
  trigger.onclick=()=>ui.open()
  return {db,ui,first85,remember(updated){profile=updated}}
}

export function startCareerRound(ready,challenge) {
  const roundId=crypto.randomUUID()
  const session=ready.then(async c => c?{career:c,round:await c.db.start({id:roundId,mode:challenge?'daily':'stroke',started:challenge ? Date.parse(challenge.day+'T12:00:00Z') : Date.now()})}:null)
  let tail=session
  // Keep each round's event stream separate across a quick weather change or restart.
  return (stroke,shot)=>{
    const result=tail.then(async ctx=>{
      if(!ctx) return null
      const out=await ctx.career.db.shot(ctx.round.id,stroke,shot)
      if(out.credited)ctx.career.remember(out.profile)
      return out.credited ? {...out.credited,totalBPAfter:out.profile.bp,totalHolesAfter:out.profile.holes,
        first85:ctx.career.first85?.(out.profile,out.credited) ?? false} : out.credited
    })
    tail=result.then(()=>session,()=>session)
    return result
  }
}

export function challengeWeather(base, challenge, bearing) {
  const [x,z]=challenge.conditions.wind
  const speed=Math.hypot(x,z)
  const from=(Math.atan2(x,z)*180/Math.PI+bearing+180+360)%360
  const dirs=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW']
  return {...base,sourceLabel:'Daily Grind',condition:'Challenge weather',stampLabel:'Daily Grind · '+challenge.day,
    wind:[x,z],windSpeed:speed,windGust:speed,windFromDeg:from,windFromCompass:dirs[Math.round(from/22.5)%16],
    wetness:challenge.conditions.wetness}
}
