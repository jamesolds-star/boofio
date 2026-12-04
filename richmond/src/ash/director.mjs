import {CUES} from './bank.mjs'
import {setupCandidates, reservedSetup} from './setup-rules.mjs'
import {shotCandidates, reservedShot} from './shot-rules.mjs'
import {callbackCandidates} from './callback-rules.mjs'
import {careerCandidates, reservedCareer} from './career-rules.mjs'

const bank = new Map(CUES.map(cue => [cue.id, cue]))
const reserved = {...reservedSetup, ...reservedShot, ...reservedCareer}
const critical = new Set(['charging', 'shaping', 'swing'])
const onCard = kind => ['payout', 'cup.result'].includes(kind)

function policy(e) {
  // Delays protect the corresponding physical sound. Expiry is the latest audible start.
  if (e.kind === 'career.rivalRest' && e.venue === 'rival' && e.witnessed) return {bucket:'spectator', priority:75, delay:280, ttl:1400}
  if (['career.finishPreview','career.dailyRetry','career.cupIntro'].includes(e.kind)) return {bucket:'intro', priority:36, delay:350, ttl:2200}
  if (e.venue === 'clubhouse' && e.kind.startsWith('career.')) return {bucket:'shop', priority:65, delay:160, ttl:1600}
  if (onCard(e.kind)) return {bucket:'card', priority:e.kind === 'cup.result' ? 91 : 86, delay:850, ttl:8000}
  if (['score','cup'].includes(e.kind)) return {bucket:'finish', priority:100, delay:350, ttl:3200}
  if (e.kind === 'rest') return {bucket:'rest', priority:80, delay:230, ttl:1900}
  if (e.kind === 'impact') return {bucket:'contact', priority:58, delay:240, ttl:800}
  if (e.kind === 'flight') return {bucket:'air', priority:45, delay:120, ttl:840}
  if (e.kind === 'idle') return {bucket:'idle', priority:10, delay:250, ttl:1600}
  if (e.kind === 'address') return {bucket:'setup', priority:25, delay:280, ttl:2000}
  return null
}

function fitsBeforeSound(cue, e, rule, measured) {
  if (!['air','contact'].includes(rule.bucket) || !Number.isFinite(e.elapsed)) return true
  const shot=e.shot
  if (!shot) return false
  const boundaries=[shot.firstLanding?.time, shot.cupEntry?.time, shot.elapsed, ...(shot.impactEvents??[]).map(impact=>impact.time)]
  const next=Math.min(...boundaries.filter(t=>Number.isFinite(t) && t>e.elapsed))
  const ms=measured?.(cue) ?? (450 + cue.text.split(/\s+/).length*355)
  // Future timestamps are only used to reserve an acoustic gap, never to choose what Ash says.
  return (next-e.elapsed)*1000 >= rule.delay+ms+220
}

function defaultMatches(e, heard) {
  if (e.kind.startsWith('career.') || onCard(e.kind)) return [careerCandidates(e)]
  const threads = callbackCandidates(e, heard)
  const payoffs = threads.filter(id => (Number(id.slice(-3)) - 1) % 3 !== 0)
  // A heard setup gets first refusal on its earned payoff. Specific shot/score lines
  // precede general barks within each rule family.
  return [
    payoffs,
    [...threads.filter(id => !payoffs.includes(id)), ...careerCandidates(e), ...shotCandidates(e), ...setupCandidates(e)]
  ]
}

function allowedInView(slot, view) {
  const a = slot.event
  if (!view || a.roundId !== view.roundId || a.holeId !== view.holeId) return false
  if ((view.venue || 'course') !== (a.venue || 'course')) return false
  if (view.hidden || view.muted) return false
  if (slot.bucket === 'spectator') return view.venue === 'rival' && a.rivalId === view.rivalId &&
    a.rivalStroke === view.rivalStroke && ['settle','done'].includes(view.phase)
  if (view.replay || (view.paused && view.venue !== 'clubhouse')) return false
  if (a.venue === 'clubhouse') return slot.bucket==='shop'
  if (critical.has(view.phase)) return false
  const sameStroke = a.strokeId === view.strokeId
  switch (slot.bucket) {
    case 'air':
      if (!sameStroke || view.phase !== 'flight') return false
      // The post-bounce portion of a wedge can still be a valid flight observation.
      // A line explicitly selected before first contact must stop at the first bounce.
      return !slot.beforeLanding || !(view.elapsed >= a.shot?.firstLanding?.time)
    case 'contact': return sameStroke && ['flight','settle'].includes(view.phase)
    case 'rest': {
      const next = a.strokeId + (a.shot?.status === 'Penalty' ? 2 : 1)
      return ['ready','settle','flight'].includes(view.phase) && (sameStroke || (view.phase === 'ready' && next === view.strokeId))
    }
    case 'finish': return sameStroke && ['flight','settle','holed'].includes(view.phase)
    case 'card': return sameStroke && view.phase === 'holed'
    default: return sameStroke && view.phase === 'ready'
  }
}

export function createAshDirector({player, matches=defaultMatches, clock=()=>performance.now(), random=Math.random, observe=()=>{}}) {
  const heard = new Map()
  const lastUse = new Map()
  const playedSlots = new Set()
  let currentRound, view, active=null, pending=null, card=null, counter=0, lastEnd=-Infinity, lastSpokenMs=0
  const trace = (state, slot) => {
    try { observe({state, id:slot.cue.id, kind:slot.event.kind, roundId:slot.event.roundId,
      holeId:slot.event.holeId, strokeId:slot.event.strokeId, atMs:clock()}) } catch {}
  }

  function markSilence(live) {
    lastEnd=clock()
    lastSpokenMs=Math.max(0,lastEnd-live.startedAt)
  }
  function gapFor(slot) {
    if(slot.bucket==='card')return 900
    if(['setup','idle','shop','intro'].includes(slot.bucket))return Math.min(1800,300+lastSpokenMs*.19)
    return Math.min(800,220+lastSpokenMs*.08)
  }
  function stop() {
    if (!active) return
    const old = active
    active = null
    if (old.started) {markSilence(old); trace('interrupted', old)}
    old.controller.abort()
  }

  function suspend() { stop(); pending=null; card=null; view=null }
  function reset(roundId) {
    suspend(); heard.clear(); playedSlots.clear(); currentRound=roundId
  }
  function valid(slot, now) {
    return slot && !playedSlots.has(slot.key) && now <= slot.expires && allowedInView(slot,view)
  }
  const measuredLength = cue => player.lengthMs?.(cue)
  function fitsAtStart(slot,now) {
    if(!['air','contact'].includes(slot.bucket))return true
    const elapsed=Number.isFinite(view?.elapsed)?view.elapsed:slot.event.elapsed+(now-slot.event.nowMs)/1000
    return fitsBeforeSound(slot.cue,{...slot.event,elapsed},{bucket:slot.bucket,delay:0},measuredLength)
  }
  function choose(groups, e, rule) {
    for (const group of groups) {
      const eligible = [...new Set(group)].map(id=>bank.get(id)).filter(c=>c && !reserved[c.id] && player.canPlay(c) && fitsBeforeSound(c,e,rule,measuredLength))
      if (!eligible.length) continue
      // Prefer the first concrete observation, and rotate through the next few accurate
      // alternatives on subsequent strokes before repeating that performance.
      const shortlist=eligible.slice(0,4)
      const leastUsed=Math.min(...shortlist.map(c=>lastUse.get(c.id) || 0))
      const fresh=shortlist.filter(c=>(lastUse.get(c.id) || 0)===leastUsed)
      return fresh.length>1 && random()<0.30 ? fresh[Math.floor(random()*fresh.length)] : fresh[0]
    }
    return null
  }
  function begin(slot) {
    const live={...slot,controller:new AbortController(),started:false}
    active=live
    const onStart=()=>{
      if (active!==live || live.started) return
      if (!valid(live,clock()) || !fitsAtStart(live,clock())) {stop(); return}
      live.started=true;live.startedAt=clock()
      playedSlots.add(live.key)
      lastUse.set(live.cue.id,++counter)
      trace('started',live)
    }
    let promise
    try {promise=player.play(live.cue,{signal:live.controller.signal,onStart})} catch {if(active===live) active=null;return}
    Promise.resolve(promise).then(completed=>{
      if (active!==live) return
      active=null
      if (live.started) markSilence(live)
      if (completed===true && live.started && !live.controller.signal.aborted) {
        heard.set(live.cue.id,{event:live.event, completedAt:clock()})
        trace('completed',live)
      }
    },()=>{if(active===live){active=null;if(live.started)markSilence(live)}})
  }
  function pump(now) {
    if (active && (!allowedInView(active,view) || (!active.started && now>active.expires))) stop()
    // The verified card stays true while its score is visible. Give it a short start window
    // after a genuinely playing finish, even when a recorded reaction lasts over eight seconds.
    if(card && active?.started && active.bucket==='finish' && allowedInView(card,view))
      card.expires=Math.max(card.expires,now+2000)
    if (!valid(pending,now)) pending=null
    if (!valid(card,now)) card=null
    if (active) return
    for (const slot of [pending,card]) {
      if (!slot || (slot.event.kind==='cup' && view.phase!=='holed') || now<slot.due || now-lastEnd < gapFor(slot)) continue
      if (slot===card) card=null; else pending=null
      if(!fitsAtStart(slot,now))continue
      begin(slot)
      return
    }
  }
  function update(event) {
    if (!event || event.roundId!==currentRound || event.holeId==null || !Number.isFinite(event.nowMs)) return
    const now=event.nowMs
    view=event
    if (event.fast || event.hidden || event.muted || (event.replay && event.venue!=='rival') || (event.paused && !['clubhouse','rival'].includes(event.venue)) ||
        (!['clubhouse','rival'].includes(event.venue) && critical.has(event.phase))) {suspend();return}
    if (event.kind==='score' && pending?.event.kind==='cup' && pending.event.strokeId===event.strokeId)
      pending.due=Math.max(pending.due,now+350)
    if (event.kind==='tick') {pump(now);return}
    const rule=policy(event)
    if (!rule) {pump(now);return}
    const e={...event,speechQuietSeconds:active?.started?0:(now-lastEnd)/1000}
    let suffix=''
    if (rule.bucket==='shop') suffix=String(e.interactionId??e.actionId??now)
    if (rule.bucket==='spectator') suffix=JSON.stringify([e.rivalId,e.rivalStroke])
    // Single slot per stroke, except one outcome and one optional standings/reward line.
    const key=JSON.stringify([currentRound,e.holeId,e.strokeId,rule.bucket,suffix])
    if (playedSlots.has(key) || active?.key===key) {pump(now);return}
    const cue=choose(matches(e,heard), e, rule)
    if (cue) {
      const slot={event:e,cue,key,...rule,due:now+rule.delay,expires:now+rule.ttl,
        beforeLanding:!!e.shot?.firstLanding && e.elapsed<e.shot.firstLanding.time}
      if (allowedInView(slot,view)) {
        if (rule.bucket==='card') {
          if (!valid(card,now) || slot.priority>card.priority) card=slot
        } else if (!valid(pending,now) || slot.priority>pending.priority ||
                   (rule.bucket==='shop' && slot.key!==pending.key)) pending=slot
      }
    }
    pump(now)
  }
  function forgetCallbacks() { heard.clear() }
  return {update,reset,suspend,forgetCallbacks}
}
