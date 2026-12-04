import {shotFacts} from './shot-rules.mjs'

const finite = Number.isFinite
const atAddress = e => (e.kind === 'address' || e.kind === 'idle') && e.phase === 'ready'
const rough = lie => lie === 'Rough' || lie === 'Deep rough' || lie === 'Deep Rough'
const wedge = shot => /wedge/i.test(shot?.club || '')
const arcId = n => 'ARC-' + String(n).padStart(3, '0')
const beginnings = [1, 4, 7, 10, 13, 16]
const snapshots = new WeakMap()
function facts(e) {
  if (!snapshots.has(e)) snapshots.set(e, shotFacts(e.kind === 'idle' ? {...e, kind:'address'} : e))
  return snapshots.get(e)
}
const originalShot = entry => entry?.shot ?? entry

function live(e) {
  return !!e && typeof e.roundId === 'string' && !!e.roundId && e.holeId != null &&
    e.playerId === 'player' && Number.isSafeInteger(e.strokeId) && e.strokeId > 0 &&
    finite(e.nowMs) && !e.hidden && !e.muted && !e.paused && !e.replay &&
    (!e.venue || e.venue === 'course')
}

function samePoint(a, b) {
  return a != null && b != null && [a.x, a.z, b.x, b.z].every(finite) &&
    Math.hypot(a.x - b.x, a.z - b.z) < 0.001
}

// The live bridge keeps original solver objects in history. Identity also distinguishes
// repeating a stroke with identical inputs after restarting a hole.
function immediatelyFollows(e, previous) {
  return e.strokeId === previous.strokeId + 1 && previous.shot?.status === 'Stopped' &&
    Array.isArray(e.history) && originalShot(e.history.at(-1)) === previous.shot &&
    samePoint(previous.shot.end, e.shot?.from)
}

function finishedAfter(e, previous) {
  return e.kind === 'score' && e.shot?.status === 'Holed' && e.strokeId > previous.strokeId &&
    Array.isArray(e.history) && e.history.some(entry => originalShot(entry) === previous.shot)
}

function sameSetup(e, setup) {
  return e.strokeId === setup.strokeId && samePoint(setup.address, e.shot?.from)
}

function fairwayMiddle(e) {
  const end = e.shot?.end
  if (!end || typeof e.centre !== 'function' || typeof e.zone !== 'function') return false
  const mid = e.centre(end.z)
  // The mapped fairway centre is the midpoint of its widest horizontal chord.
  // Require a safety margin in every direction too (doglegs and bunker intrusions).
  return finite(mid) && Math.abs(mid - end.x) <= 4 &&
    [[0,0],[-4,0],[4,0],[0,-4],[0,4]].every(([dx,dz]) => e.zone(end.x + dx, end.z + dz) === 'Fairway')
}

function grounded(e) {
  return e.kind === 'rest' && e.shot?.status === 'Stopped'
}

function eligible(n, e, previous) {
  switch (n) {
    case 1:
      return atAddress(e) && e.kind === 'idle' && e.strokeId === 1 && e.idleSeconds >= 4 &&
        e.read?.surface === 'Tee' && Array.isArray(e.history) && e.history.length === 0
    case 2:
      return grounded(e) && sameSetup(e, previous) && facts(e).driveFairway
    case 3:
    case 12:
      return finishedAfter(e, previous)
    case 4:
      return atAddress(e) && e.putts === 0 && e.club?.name === 'Putter' && e.read?.surface === 'Green' &&
        facts(e).downhillPutt
    case 5:
      return grounded(e) && sameSetup(e, previous) && e.putts === 1 &&
        e.shot.club === 'Putter' && facts(e).downhillPutt && facts(e).pastCupLong
    case 6:
      return (e.kind === 'cup' || e.kind === 'score') && e.putts === 2 &&
        immediatelyFollows(e, previous) && (e.kind === 'cup' ? facts(e).puttHoled :
          e.shot?.club === 'Putter' && e.shot.status === 'Holed')
    case 7:
      return grounded(e) && facts(e).roughRest
    case 8: {
      if (!grounded(e) || !immediatelyFollows(e, previous)) return false
      const f = facts(e)
      return f.roughRecovery && rough(f.startLie) && ['Fairway', 'Green'].includes(f.endLie)
    }
    case 9:
      return finishedAfter(e, previous) && wedge(previous.shot) && Number.isSafeInteger(e.par) &&
        e.strokeId <= e.par
    case 10:
      return e.kind === 'flight' && e.phase === 'flight' && finite(e.elapsed) && e.elapsed > 0 && e.elapsed <= .9 &&
        ['backspin', 'super-backspin'].includes(e.shot?.spin) && facts(e).airborne
    case 11:
      return grounded(e) && e.strokeId === previous.strokeId &&
        e.shot === previous.shot && facts(e).pullback
    case 13:
      return grounded(e) && facts(e).greensideBunker && facts(e).bunkerId != null
    case 14: {
      if (!grounded(e) || !immediatelyFollows(e, previous)) return false
      const f = facts(e)
      return f.greensideEscape && f.endLie === 'Green' &&
        f.startBunkerId != null && f.startBunkerId === facts(previous).bunkerId
    }
    case 15:
      return finishedAfter(e, previous) && Number.isSafeInteger(e.par) && e.strokeId === e.par
    case 16:
      return atAddress(e) && e.windRight >= 2 && e.windRight >= Math.abs(e.windForward) * 1.25 &&
        facts(e).crosswindRight
    case 17:
      return e.kind === 'flight' && sameSetup(e, previous) && facts(e).airborne && facts(e).neutralRightDrift
    case 18:
      return grounded(e) && e.strokeId === previous.strokeId && e.shot === previous.shot &&
        facts(e).fairwayRest && fairwayMiddle(e)
    default:
      return false
  }
}

function completed(record, now) {
  return !!record && live(record.event) && finite(record.completedAt) &&
    record.event.nowMs <= record.completedAt && record.completedAt <= now
}

// A receipt is created only after the player finishes hearing an entire line.
// Replay/interrupt/hidden starts never grant receipts. One story per hole. A
// finished or abandoned story does not restart later in this round.
export function callbackCandidates(event, heard) {
  if (!live(event) || !(heard instanceof Map)) return []
  const unused = []
  for (const start of beginnings) {
    const setup = heard.get(arcId(start))
    if (!completed(setup, event.nowMs) || setup.event.roundId !== event.roundId) {
      unused.push(start)
      continue
    }
    if (setup.event.holeId !== event.holeId) continue
    if (!eligible(start, setup.event)) return []
    let previous = setup
    for (let n = start + 1; n <= start + 2; n++) {
      const record = heard.get(arcId(n))
      if (!record || record.event?.roundId !== event.roundId || record.event.holeId !== event.holeId) {
        return eligible(n, event, previous.event) ? [arcId(n)] : []
      }
      if (!completed(record, event.nowMs) || previous.completedAt > record.event.nowMs ||
          !eligible(n, record.event, previous.event)) return []
      previous = record
    }
    return []
  }
  return unused.filter(start => eligible(start, event)).map(arcId)
}
