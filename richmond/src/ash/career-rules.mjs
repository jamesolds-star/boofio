// These facts are supplied by the live host only after presentation or transaction commit.
import {getLevel} from '../../../progression/catalogue.mjs'

export const reservedCareer = Object.freeze({
  'CLB-019': 'All Richmond rivals take Driver from the tee. Kush cannot take less club than Boofio.'
})

const meters = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
function breakingPutt(shot) {
  if (shot?.club !== 'Putter' || !shot.cupEntry || !shot.from || !Array.isArray(shot.samples)) return false
  const {from,cupEntry:cup} = shot
  const length = meters(from,cup)
  if (!(length >= 1)) return false
  // Maximum sideways deviation from the straight line between address and cup entry.
  return shot.samples.some(p => p.t < cup.time && Math.abs(
    (p.x-from.x)*(cup.z-from.z) - (p.z-from.z)*(cup.x-from.x)
  ) / length >= .075)
}

function scoring(e) {
  if (!Number.isSafeInteger(e.strokes) || e.strokes < 1 || !Number.isSafeInteger(e.par) || e.par < 1) return []
  const delta = e.strokes-e.par
  const ids = []
  if (e.strokes === 1) ids.push('CRD-010')
  if (delta === -1) {
    if (e.previousScoreDelta === -1) ids.push('CRD-015')
    if (e.previousScoreDelta === 1) ids.push('CRD-012')
    if (breakingPutt(e.shot)) ids.push('CRD-004')
  }
  if (e.putts === 3) ids.push('CRD-011')
  if (e.strokes === 7) ids.push('CRD-014')
  if (delta === -2) ids.push('CRD-009')
  if (delta === -1) {
    if (e.par === 4) ids.push('CRD-005')
    ids.push('CRD-006','CRD-013')
  }
  if (delta === 0) {
    if (e.startLie === 'Bunker' || e.history?.some(s => s.startLie === 'Bunker')) ids.push('CRD-003')
    if (e.par === 4) ids.push('CRD-001')
    ids.push('CRD-002')
  }
  if (delta === 1) ids.push('CRD-007')
  if (delta === 2) ids.push('CRD-008')
  return ids
}

// Follow only contiguous committed balances. An existing save or a missed commit
// from a second tab can leave older reward history unknown.
export function createAwardTracker(profile) {
  let last = profile
  let seen85 = profile.holes === 0 ? false : undefined
  return (after, receipt) => {
    const bp = receipt.baseBP + receipt.bonusBP
    if (last.holes+1 !== after.holes || last.bp+bp !== after.bp) seen85 = undefined
    const is85 = bp === 85 && receipt.strokes === receipt.par-1
    const first = is85 && (seen85 === false || after.holes === 1)
    if (is85) seen85 = true
    last = after
    return first
  }
}

function rewards(receipt) {
  if (!receipt?.roundId) return []
  const {baseBP,bonusBP,baseSeed,bonusSeed,totalBPAfter,totalHolesAfter,strokes,par} = receipt
  if (![baseBP,bonusBP,baseSeed,bonusSeed].every(n => Number.isSafeInteger(n) && n >= 0)) return []
  const bp = baseBP+bonusBP
  const money = baseSeed+bonusSeed
  const levelKnown = Number.isSafeInteger(totalBPAfter) && totalBPAfter >= bp
  const levelUp = levelKnown && getLevel(totalBPAfter).level > getLevel(totalBPAfter-bp).level
  const ids = []
  if ((receipt.first85 || totalHolesAfter === 1) && strokes === par-1 && bp === 85) ids.push('CLB-025')
  if (bonusBP > 0 && bonusSeed > 0 && receipt.dailyObjectiveMet === true) ids.push('CLB-016')
  if (levelUp) ids.push('CLB-003')
  if (money > 0 && levelKnown && !levelUp) ids.push('CLB-002')
  if (bp > 0) ids.push('CLB-001')
  return ids
}

const kits = {'founding-buds':'CLB-004', 'purple-haze':'CLB-005', 'acapulco-gold':'CLB-006'}
const families = {'sativa-flight':'CLB-012', 'indica-touch':'CLB-013'}
const drivers = {sprout:['CLB-007'],flower:['CLB-008'],'acapulco-gold':['CLB-009'],'diamond-dust':['CLB-010','CLB-024']}

function shop(e) {
  if (!e.committed) return []
  if (e.action === 'wear' && Object.hasOwn(kits,e.item)) return [kits[e.item]]
  if (e.action === 'family' && Object.hasOwn(families,e.family)) return [families[e.family]]
  if (e.action === 'buy' && e.item === 'founding-buds' && e.firstCap) return ['CLB-023']
  if (e.action === 'upgrade') {
    const ids = e.clubId === 'driver' && Object.hasOwn(drivers,e.finish) ? [...drivers[e.finish]] : []
    if (e.finish === 'diamond-dust') ids.push('SNP-008')
    return ids
  }
  return []
}

function cupResult(standings) {
  if (!Array.isArray(standings) || standings.length !== 4) return []
  const ids = new Set(standings.map(r=>r.id))
  if (!['player','clementine','kush','haze'].every(id => ids.has(id))) return []
  const first = standings.filter(row => row.place === 1 && row.holed === true)
  if (!first.some(row => row.id === 'player')) return []
  return first.length === 1 ? ['CLB-021'] : ['CLB-022']
}

function checkedApproach(shot) {
  const hit = shot?.impactEvents?.[0]
  if (shot?.status !== 'Stopped' || shot.lie !== 'Green' || hit?.surface !== 'Green' || shot.roll > 4 || !shot.samples?.length) return false
  // Compare measured horizontal speeds on either side of first contact, not the selected spin.
  const samples = shot.samples
  const before = samples.findLast(s=>s.t<=hit.time-.11)
  const after = samples.find(s=>s.t>=hit.time+.42) ?? samples.at(-1)
  const measured = samples.find(s=>s.t>=hit.time+.12)
  if (!before || !measured || after.t <= measured.t || !Number.isFinite(shot.roll)) return false
  const arriving = meters(before,hit)/(hit.time-before.t)
  const leaving = meters(after,measured)/(after.t-measured.t)
  return arriving >= 6 && leaving <= .27*arriving && leaving <= 2.2
}

export function careerCandidates(e = {}) {
  // Spectator outcomes are isolated from every player/career branch.
  if (e.kind === 'career.rivalRest') {
    if (!e.witnessed || !e.shot || e.shot.status === 'Penalty') return []
    if (e.rivalId === 'clementine' && e.club === 'Driver' && e.startLie === 'Tee' && e.shot.lie === 'Fairway' && e.shot.carry >= 210) return ['CLB-018']
    if (e.rivalId === 'haze' && e.startLie !== 'Tee' && e.startLie !== 'Green' && e.club !== 'Putter' && checkedApproach(e.shot)) return ['CLB-020']
    return []
  }
  if (e.replay || e.rivalId || e.actor && !['player','boofio','Boofio'].includes(e.actor)) return []
  switch (e.kind) {
    case 'score': return scoring(e)
    case 'payout': return rewards(e.receipt)
    case 'cup.result': return cupResult(e.standings)
    case 'career.shop': return shop(e)
    case 'career.dailyVisit': return e.firstVisit ? ['CLB-014'] : []
    case 'career.dailyRetry': return e.priorAttempts > 0 ? ['CLB-015'] : []
    case 'career.cupIntro': return ['CLB-017']
    case 'career.finishPreview': return e.preview && ['acapulco-gold','diamond-dust'].includes(e.finish) ? ['CLB-011'] : []
    default: return []
  }
}
