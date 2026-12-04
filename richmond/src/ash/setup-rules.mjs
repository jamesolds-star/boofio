// The bridge emits committed player choices and already-visible ball events.
// This matcher is pure: candidate order prefers an observation specific to this action.
import {shiftRisk} from '../stroke-timing.mjs'
import {shotFacts} from './shot-rules.mjs'

export const reservedSetup = Object.freeze({
  'TEE-016': 'The opening target on the only playable hole drops about 1.2 m over 216 m. No first steep-drop encounter is tracked.',
  'IDL-004': 'Even in perfectly calm conditions the rendered flag still waves.',
  'IDL-011': 'A weather preset or round reset does not identify a clean restart of a practice hole.',
  'IDL-012': 'Ash does not play a scored ball. There is no pair of completed brother scores.'
})

const irons = new Set(['5 Iron', '7 Iron'])
const fullClubs = new Set(['Driver', ...irons, 'Wedge'])
const distance = (a, b) => Math.hypot(a?.x - b?.x, a?.z - b?.z)
const onFirstTee = e => e.stroke === 1 && e.read?.surface === 'Tee'

function relativeWind(e) {
  const {windForward: along, windRight: across} = e
  if (!Number.isFinite(along) || !Number.isFinite(across)) return {}
  const speed = Math.hypot(along, across)
  const alongDominates = Math.abs(along) >= Math.abs(across) * 1.5
  return {
    calm: speed < .5,
    head: along <= -3 && alongDominates, tail: along >= 3 && alongDominates,
    right: across >= 3 && across >= Math.abs(along) * 1.5,
    cross: Math.abs(across) >= 4 && Math.abs(across) >= Math.abs(along) * 1.5
  }
}

function atAddress(e) {
  const ids = []
  const tee = onFirstTee(e)
  const club = e.club?.name
  const surveying = e.scan > 0 || e.overhead === true
  if (e.action === 'map' && e.overhead === true && e.scan === 0 && club !== 'Putter') {
    if (e.mapOpens === 3) ids.push('TEE-009')
    if (e.roundMapOpens === 1 && e.mapOpens === 1) ids.push('TEE-007')
  }
  if (e.scan > 0 && (e.action === 'scan' || e.action === 'aim')) {
    if (e.targetRise >= 1.5 && e.targetSurface === 'Green') ids.push('TEE-010')
    if (e.targetRise <= -1.5) ids.push('TEE-011')
    if (e.action === 'scan') ids.push('TEE-008')
  }
  if (surveying) return ids

  if (e.action === 'choose') {
    const history = e.clubHistory || []
    const last = history.at(-1), prior = history.at(-2)
    const alternating = history.slice(-4)
    if (last === club && alternating.length === 4 &&
        alternating.every((name,i) => irons.has(name) && (i === 0 || name !== alternating[i-1]))) {
      ids.push('SWG-003')
    }
    if (e.halfWedge === true && club === 'Wedge') ids.push('SWG-004')
    if (tee && prior === 'Driver' && last === club && irons.has(club)) ids.push('SWG-002')
    if (tee && club === 'Driver' && last === club && prior && prior !== club) ids.push('SWG-001')
  }
  if (e.action === 'aim' && e.aimChanges >= 4) ids.push('SWG-005')

  if (e.action === 'setup-entry' && tee) {
    if (e.firstRound === false && e.lastRoundCompleted === true) {
      // The current playable hole is Richmond Prince’s 8th throughout a session.
      if (e.holeId === 'richmond-princes-8') ids.push('TEE-005')
      ids.push('TEE-004')
    }
    if (e.firstRound === true) ids.push('TEE-002', 'TEE-001')
    if (e.holeId === 'richmond-princes-8' && e.par === 4) ids.push('TEE-003')
    if (e.par === 4) ids.push('TEE-006')
  }
  if (fullClubs.has(club) && e.halfWedge !== true) {
    const wind = relativeWind(e)
    const approach = e.stroke > 1 && e.targetSurface === 'Green' &&
      e.read?.surface !== 'Green' && distance(e.address, e.aimPoint) >= 115
    if (wind.head && club === '7 Iron' && approach) ids.unshift('SWG-006')
    if (wind.head) ids.push('TEE-012')
    if (wind.tail) ids.push('TEE-013')
    if (wind.right) ids.push('TEE-014')
    if (wind.calm) ids.push('TEE-015')
  }
  return ids
}

function whileIdle(e) {
  const ids = []
  // Input silence and voice silence are independent. A spoken setup can finish
  // several seconds after the golfer put the controller down.
  if (!(e.idleSeconds >= 10 && e.speechQuietSeconds >= 10)) return ids
  const greenScan = e.scan > 0 && e.targetSurface === 'Green'
  const puttingGrid = e.overhead === true && e.club?.name === 'Putter' && e.read?.surface === 'Green'
  if (greenScan && e.greenReadSeconds >= 10) ids.push('IDL-009')
  if ((greenScan || puttingGrid) && e.greenReadSeconds >= 13 && e.idleSeconds >= 13) ids.push('IDL-010')
  if (e.scan > 0 || e.overhead === true || e.idleSeconds < 12 || e.speechQuietSeconds < 12) return ids

  const wind = relativeWind(e)
  const raining = e.weather?.rain > 0 && (e.weather.kind === 'rain' || e.weather.kind === 'storm')
  if (raining && e.idleSeconds >= 15) ids.push('IDL-006', 'IDL-007')
  if (fullClubs.has(e.club?.name) && e.halfWedge !== true) {
    if (wind.tail) ids.push('IDL-005')
    if (wind.cross) ids.push('IDL-008')
  }
  if (onFirstTee(e) && e.idleSeconds >= 18) ids.push('IDL-003')
  if (e.clubChanges > 0 && e.idleSeconds >= 15) ids.push('IDL-001')
  ids.push('IDL-002')
  return ids
}

function afterContact(e) {
  const s = e.shot
  // Late enough to hear impact, and only while the ball is still in its first flight.
  if (!s || !fullClubs.has(s.club) || !Number.isFinite(s.power) ||
      s.power <= 0 || s.power > 1 || !Number.isFinite(e.elapsed) || e.elapsed < .9 ||
      !(e.elapsed < s.firstLanding?.time)) return []
  const ids = []
  const bands = s.shapeBands
  if (e.handedness === 'right' && Array.isArray(bands) && bands.length === 3 &&
      bands.every(x => Number.isFinite(x) && x <= 0) && bands.some(x => x <= -.25) &&
      shotFacts(e).leftCurve) ids.push('SWG-013')

  const approach = e.stroke > 1 && e.targetSurface === 'Green' && e.read?.surface &&
    e.read.surface !== 'Green' && e.read.surface !== 'Tee'
  if (s.spin === 'super-backspin' && approach) ids.push('SWG-012')
  if (s.spin === 'backspin' && approach) ids.push('SWG-011')
  if (s.spin === 'topspin' && e.halfWedge !== true) ids.push('SWG-010')
  if (s.club === 'Driver' && onFirstTee(e) && s.power < .45) ids.push('SWG-008')
  if (Number.isFinite(e.targetMark) && e.targetMark > 0 && e.targetMark <= 1 &&
      Math.abs(s.power - e.targetMark) <= .0125) ids.push('SWG-007')
  if (e.read?.surface && s.power > shiftRisk(s.club, e.read.surface)) ids.push('SWG-009')
  return ids
}

export function setupCandidates(e) {
  if (e?.playerId !== 'player') return []
  if (e.phase === 'ready' && e.kind === 'address') return atAddress(e)
  if (e.phase === 'ready' && e.kind === 'idle') return whileIdle(e)
  if (e.phase === 'flight' && e.kind === 'flight') return afterContact(e)
  return []
}
