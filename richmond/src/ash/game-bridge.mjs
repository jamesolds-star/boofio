// Observations follow the displayed ball clock; a precomputed outcome is never itself a cue.
const flightBeats = [.4, 1.35, 2.65, 4.85, 5.5]
const courseVenue = 'course'

export function createAshGameBridge({director, voice, venue, clock = () => performance.now()}) {
  let roundId, round, previousScoreDelta, lastScoreDelta, where = 'silent'
  let history = [], putts = 0, active, ready, intro, pending = [], mapOpens = 0
  let lastTick = -Infinity, lastInput = 0, skipInterval = false

  function sync() {
    const next = venue()
    if (next === where) return
    where = next
    pending = []
    director.suspend()
    voice.setPaused(next === 'silent')
    lastInput = clock()
    if (ready) {
      ready.readSince = lastInput
      ready.idleAt = lastInput + 4500
      if (next === 'silent') ready.dirty = false
    }
    skipInterval = true
  }

  function input() {
    sync()
    lastInput = clock()
    director.suspend()
  }

  function reset(id, config) {
    previousScoreDelta = lastScoreDelta
    lastScoreDelta = undefined
    roundId = String(id)
    round = {...config, roundId, firstRound: id === 1, lastRoundCompleted: Number.isFinite(previousScoreDelta)}
    history = []; putts = 0; mapOpens = 0
    active = undefined; ready = undefined; intro = !!config.isCup; pending = []
    lastTick = -Infinity; lastInput = clock(); skipInterval = false
    director.reset(roundId)
  }

  function common() {
    return {...round, previousScoreDelta, history, putts, venue: where, nowMs: clock()}
  }

  function deliver(kind, data) {
    director.update({...common(), ...data, kind, type:kind})
  }

  function present(kind, data, intendedVenue = courseVenue) {
    sync()
    if (where === intendedVenue) pending.push({kind, data, intendedVenue})
  }

  function begin(shot, snapshot) {
    ready = undefined
    active = {shot, snapshot:{...snapshot, history, startLie: snapshot.read.surface},
      nextBeat:0, nextImpact:0, cupSeen:false, lastElapsed:-Infinity, counted:false}
    skipInterval = false
  }

  function countStroke() {
    if (active && !active.counted) {
      active.counted = true
      if (active.shot.club === 'Putter' && active.snapshot.startLie === 'Green') putts++
    }
  }

  function inShot(elapsed, phase) {
    const i = active.nextImpact - 1
    return {...active.snapshot, shot:active.shot, elapsed, phase, impactIndex:i, contactIndex:i,
      lastContact:active.shot.impactEvents?.[i] ?? null, putts}
  }

  function finish(shot, strokes) {
    if (active?.shot !== shot) return
    countStroke()
    const holed = shot.status === 'Holed'
    const data = {...inShot(shot.elapsed, holed ? 'holed' : 'settle'), strokes}
    if (holed) lastScoreDelta = strokes - round.par
    present(holed ? 'score' : 'rest', data)
    // Replace, do not mutate the array referenced by the previous shot's observations.
    history = [...history, {...shot, shot, startLie:active.snapshot.startLie}]
    active = undefined
    ready = undefined
    lastInput = clock()
  }

  function addressFrame(now, state, snapshot) {
    const {clubName, range, aim, aimDistance, scan, overhead, halfWedge, strokeId} = state
    const view = overhead ? 'map' : scan ? 'scan' + scan : 'address'
    const readView = !!state.greenRead
    if (!ready || ready.strokeId !== strokeId) {
      ready = {strokeId, action:'setup-entry', dirty:true, keyAt:now - 650, clubHistory:[clubName],
        aimChanges:0, clubChanges:0, mapOpens:0, idleAt:now+4500, readSince:now,
        clubName, range, aim, aimDistance, view, halfWedge, readView}
    } else {
      let action
      if (clubName !== ready.clubName || range !== ready.range || halfWedge !== ready.halfWedge) {
        action = 'choose'
        if (clubName !== ready.clubName) {
          ready.clubChanges++
          ready.clubHistory.push(clubName)
        }
      }
      if (Math.abs(aim - ready.aim) > .005 || Math.abs(aimDistance - ready.aimDistance) > .65) {
        action = 'aim'
        // Count completed gestures, not each step of a held analog stick.
        if (now - (ready.lastAimAt ?? -Infinity) > 440) ready.aimChanges++
        ready.lastAimAt = now
      }
      if (ready.view !== view) {
        action = overhead ? 'map' : scan ? 'scan' : 'return'
        if (overhead && ready.view !== 'map') {
          ready.mapOpens++
          mapOpens++
        }
      }
      if (readView !== ready.readView) ready.readSince = now
      if (action) {
        ready.dirty = true; ready.action = action; ready.keyAt = now; lastInput = now
        Object.assign(ready,{clubName,range,aim,aimDistance,view,halfWedge,readView})
      }
    }
    const idleSeconds = Math.max(0, (now - lastInput) / 1000)
    const idle = now >= ready.idleAt && idleSeconds >= 3
    if (ready.dirty && now - ready.keyAt < 450 || !ready.dirty && !idle) return
    const data = {...snapshot(), action:ready.action, idleSeconds, halfWedge, scan, overhead,
      clubChanges:ready.clubChanges, clubHistory:[...ready.clubHistory], aimChanges:ready.aimChanges,
      mapOpens:ready.mapOpens, roundMapOpens:mapOpens, greenReadSeconds:readView ? (now-ready.readSince)/1000 : 0}
    if (ready.dirty) {
      ready.dirty = false
      deliver('address',data)
      if (intro) {intro = false; deliver('career.cupIntro',data)}
    } else deliver('idle',data)
    ready.idleAt = now + 2800
  }

  function flightFrame(state) {
    if (!active || state.shot !== active.shot || state.elapsed < 0) return
    if (state.fast && !active.wasFast) director.suspend()
    active.wasFast = !!state.fast
    const elapsed = state.elapsed, shot = active.shot
    const impacts = shot.impactEvents || []
    const fresh = !skipInterval && !state.fast && (active.lastElapsed >= 0 ?
      elapsed-active.lastElapsed < .50 : elapsed < .50)
    countStroke()
    while (active.nextImpact < impacts.length && impacts[active.nextImpact].time <= elapsed) {
      const impact = impacts[active.nextImpact++]
      if (fresh && elapsed-impact.time < .23) deliver('impact',{...inShot(elapsed,state.phase),impact})
    }
    while (active.nextBeat < flightBeats.length && flightBeats[active.nextBeat] <= elapsed) {
      const beat = flightBeats[active.nextBeat++]
      if (fresh && elapsed < shot.elapsed && elapsed-beat < .23) deliver('flight',inShot(elapsed,state.phase))
    }
    if (!active.cupSeen && shot.cupEntry && elapsed >= shot.cupEntry.time) {
      active.cupSeen = true
      if (fresh && elapsed-shot.cupEntry.time < .23) deliver('cup',inShot(elapsed,state.phase))
    }
    active.lastElapsed = elapsed
    skipInterval = false
  }

  function frame(state, snapshot) {
    sync()
    if (where === 'silent') return
    const now = clock()
    if (where === courseVenue && state.readyToPlay && state.phase !== 'holed' && !state.fast) {
      if (state.phase === 'ready') addressFrame(now,state,snapshot)
      else if (state.phase === 'flight' || state.phase === 'settle') flightFrame(state)
    } else if (state.fast && active) {
      skipInterval = true
      flightFrame(state)
    }
    if (pending.length) {
      const batch = pending; pending = []
      for (const item of batch) if (item.intendedVenue === where) deliver(item.kind,item.data)
    }
    if (now-lastTick >= 90) {
      lastTick = now
      const i = (active?.nextImpact ?? 0)-1
      deliver('tick',{phase:where === 'clubhouse' ? 'clubhouse' : state.phase, strokeId:state.strokeId,
        rivalId:state.rivalId, rivalStroke:state.rivalStroke, elapsed:state.elapsed, shot:where === courseVenue ? active?.shot : undefined, fast:state.fast, contactIndex:i, impactIndex:i, lastContact:active?.shot.impactEvents?.[i] ?? null})
    }
  }
  return {reset, sync, input, begin, finish, present, frame, get previousScoreDelta(){return previousScoreDelta}}
}
