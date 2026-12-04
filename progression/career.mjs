import {CLUBS, FAMILIES, FINISHES, WARDROBE, dailyGrind, courseDay} from './catalogue.mjs';

function requireField(ok, message) {
  if (!ok) throw new RangeError(message);
}
function requireBalance(value) {
  requireField(Number.isSafeInteger(value) && value >= 0, 'Invalid or overflowing currency balance');
  return value;
}
function requireClub(id) {
  requireField(Object.hasOwn(CLUBS, id), 'Unknown club');
}
export function newProfile() {
  return {schema: 2, player: 'boofio', bp: 0, seedMoney: 0, holes: 0,
    bag: Object.fromEntries(Object.keys(CLUBS).map(id => [id, {tier: 0, family: 'hybrid-lie'}])),
    owned: [], worn: {hat: null, outerwear: null}};
}
// The explicit legacy format can be produced by an adapter for older saves.
// The host game owns its unrelated settings, rounds and other save fields.
export function readProfile(raw) {
  if (raw === undefined) return newProfile();
  requireField(raw && typeof raw === 'object', 'Unreadable career data');
  if (raw.schema === 1) {
    const result = newProfile();
    requireField(['marlow','boofio'].includes(raw.player?.toLowerCase()), 'Unrecognised legacy player');
    result.bp = requireBalance(raw.xp);
    result.seedMoney = requireBalance(raw.coins);
    result.holes = requireBalance(raw.holes ?? 0);
    if (raw.clubTiers) {
      for (const [id, tier] of Object.entries(raw.clubTiers)) {
        requireClub(id);
        requireField(Number.isInteger(tier) && FINISHES[tier], 'Unknown legacy club tier');
        result.bag[id].tier = tier;
      }
    }
    return result;
  }
  requireField(raw.schema === 2, 'Unsupported career schema. Original save preserved.');
  requireField(raw.player === 'boofio', 'Unexpected player in career');
  requireBalance(raw.bp); requireBalance(raw.seedMoney); requireBalance(raw.holes);
  for (const id of Object.keys(CLUBS)) {
    const club = raw.bag?.[id];
    requireField(club && Number.isInteger(club.tier) && FINISHES[club.tier] &&
      Object.hasOwn(FAMILIES, club.family), 'Invalid saved club');
  }
  requireField(Array.isArray(raw.owned) && raw.owned.every(id => Object.hasOwn(WARDROBE,id)), 'Invalid saved wardrobe');
  for (const slot of ['hat','outerwear']) {
    const kit = raw.worn?.[slot];
    requireField(kit === null || (raw.owned.includes(kit) && WARDROBE[kit].slot === slot), 'Invalid equipped kit');
  }
  return raw;
}
export function shopAction(profile, command) {
  const spend = price => {
    requireField(profile.seedMoney >= price, 'Insufficient Seed Money');
    return profile.seedMoney - price;
  };
  switch (command.kind) {
    case 'upgrade': {
      const {clubId, fromTier} = command;
      requireClub(clubId);
      requireField(Number.isInteger(fromTier) && fromTier >= 0 && fromTier < FINISHES.length, 'Invalid expected tier');
      const club = profile.bag[clubId];
      // Capture fromTier when the menu is drawn. Repeated taps cannot buy the next tier.
      if (club.tier !== fromTier) return {profile, changed: false};
      const next = FINISHES[fromTier + 1];
      requireField(next, 'Club already at Diamond Dust');
      return {changed: true, profile: {...profile, seedMoney: spend(next.cost),
        bag: {...profile.bag, [clubId]: {...club, tier: fromTier + 1}}}};
    }
    case 'family': {
      const {clubId, family} = command;
      requireClub(clubId);
      requireField(Object.hasOwn(FAMILIES, family), 'Unknown club family');
      const club = profile.bag[clubId];
      if (club.family === family) return {profile, changed:false};
      return {changed: true, profile: {...profile, bag: {...profile.bag, [clubId]: {...club, family}}}};
    }
    case 'buy': {
      const {item} = command;
      requireField(Object.hasOwn(WARDROBE,item), 'Unknown wardrobe item');
      if (profile.owned.includes(item)) return {profile, changed: false};
      return {changed:true, profile: {...profile, seedMoney:spend(WARDROBE[item].cost), owned:[...profile.owned,item]}};
    }
    case 'wear': {
      const {slot,item} = command;
      requireField(['hat','outerwear'].includes(slot), 'Unknown wardrobe slot');
      requireField(item === null || (profile.owned.includes(item) && WARDROBE[item]?.slot === slot),
        'Item must be owned and match its slot');
      if (profile.worn[slot] === item) return {profile, changed:false};
      return {changed:true, profile:{...profile,worn:{...profile.worn,[slot]:item}}};
    }
    default: throw new RangeError('Unknown shop action');
  }
}

export function createRound({id, mode = 'stroke', started = Date.now(), course='richmond-princes-8'}) {
  requireField(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id), 'A stable round ID is required');
  requireField(mode === 'stroke' || mode === 'daily', 'Unknown mode');
  requireField(Number.isSafeInteger(started) && Number.isFinite(new Date(started).valueOf()), 'Invalid start time');
  const pars={'richmond-princes-8':4,'glasshouse-8':4,'glasshouse-9':3,'glasshouse-10':5};
  requireField(Object.hasOwn(pars,course) && (mode!=='daily'||course==='richmond-princes-8'),'Unknown course for this round');
  return {id, started, mode, par:pars[course], course, nextStroke:1,
    daily: mode === 'daily' ? dailyGrind(courseDay(started)) : null, strokes:[], receipt:null};
}
// Accept only a compact statement of the observed Richmond terminal shot. Never retain the flight sample arrays.
export function strokeEvent(number, shot) {
  requireField(Number.isSafeInteger(number) && number >= 1, 'Invalid scorecard stroke number');
  requireField(shot && ['Stopped','Penalty','Holed'].includes(shot.status), 'Stroke must reach a terminal outcome');
  requireField(typeof shot.lie === 'string' && shot.lie.length > 0 && shot.lie.length <= 60, 'Invalid finishing lie');
  requireField(typeof shot.club === 'string' && shot.club.length > 0 && shot.club.length <= 60, 'Invalid club');
  const conditions = Array.isArray(shot.wind) && shot.wind.length === 2 && shot.wind.every(Number.isFinite) &&
    Number.isFinite(shot.wetness) ? {wind:[...shot.wind], wetness:shot.wetness} : null;
  return {number, status:shot.status, lie:shot.lie, club:shot.club, conditions};
}
function dailySuccess(round, strokes) {
  switch (round.daily.goal.id) {
    case 'clean-card': return strokes.every(s => s.status !== 'Penalty');
    case 'par-or-better': return strokes.at(-1).number <= round.par;
    case 'first-fairway': return strokes[0].status !== 'Penalty' &&
      (strokes[0].status === 'Holed' || ['Fairway','Green'].includes(strokes[0].lie));
    case 'green-in-regulation': return strokes.some(s => s.number <= round.par - 2 &&
      s.status !== 'Penalty' && (s.status === 'Holed' || s.lie === 'Green'));
    default: throw new Error('Unknown daily objective');
  }
}
export function recordStroke(profile, round, dayBoard, number, shot) {
  requireField(round, 'Start this round before recording strokes');
  const event = strokeEvent(number, shot);
  const previous = round.strokes.find(stroke => stroke.number === number);
  if (previous) {
    requireField(JSON.stringify(previous) === JSON.stringify(event), 'Conflicting result for recorded stroke');
    return {changed:false, profile,round, dayBoard, credited:null};
  }
  requireField(!round.receipt, 'Round already complete');
  requireField(number === round.nextStroke, 'Unexpected stroke number. Check committed scorecard, including penalties.');
  if (round.daily) {
    const target = round.daily.conditions;
    const seen = event.conditions;
    requireField(seen && Math.abs(seen.wetness-target.wetness)<1e-5 &&
      seen.wind.every((v,i) => Math.abs(v-target.wind[i])<1e-5), 'Daily Grind weather differs from its challenge');
  }
  const strokes = [...round.strokes,event];
  if (event.status !== 'Holed') return {changed:true, profile, dayBoard, credited:null,
    round:{...round, strokes, nextStroke:number+(event.status === 'Penalty' ? 2 : 1)}};
  const delta = number - round.par;
  const bracket = delta <= -2 ? [110,65] : delta === -1 ? [85,47] : delta === 0 ? [65,38] : [45,30];
  let updatedBoard = dayBoard;
  let bonus = false;
  let objectiveMet = null;
  if (round.daily) {
    const key = round.daily.key;
    const board = dayBoard ?? {key, attempts:0, bestStrokes:null, bonusRoundId:null};
    requireField(board.key === key, 'Daily scorecard key mismatch');
    objectiveMet = dailySuccess(round,strokes);
    bonus = objectiveMet && board.bonusRoundId === null;
    updatedBoard = {...board, attempts:board.attempts+1, bestStrokes:Math.min(board.bestStrokes ?? number,number),
      bonusRoundId:bonus ? round.id : board.bonusRoundId};
  }
  const receipt = {roundId:round.id, strokes:number, par:round.par, baseBP:bracket[0], baseSeed:bracket[1],
    bonusBP:bonus ? 30 : 0, bonusSeed:bonus ? 20 : 0, dailyObjectiveMet:objectiveMet};
  return {changed:true, credited:receipt, dayBoard:updatedBoard,
    round:{...round, strokes, nextStroke:null, receipt},
    profile:{...profile, bp:requireBalance(profile.bp+receipt.baseBP+receipt.bonusBP),
      seedMoney:requireBalance(profile.seedMoney+receipt.baseSeed+receipt.bonusSeed),holes:requireBalance(profile.holes+1)}};
}
