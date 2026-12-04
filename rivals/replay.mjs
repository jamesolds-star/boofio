// Pure spectator playback for compact Richmond scorecards. It never invokes the live
// stroke controller, persistence layer, awards, AI shot planning or random number generator.
import {tee, pin, hole, height, zone, distance, clubs, putterForDistance, simulate, ballAt} from '../richmond/src/course.mjs';
import {windupSeconds} from '../richmond/src/stroke-timing.mjs';
import {canTapIn} from '../richmond/src/short-game.mjs';
import {holeId} from './match.mjs';

export class ReplayMismatchError extends Error {
  constructor(message) { super(message); this.name='ReplayMismatchError'; }
}
const NEAR_POSITION = 0.0001; // metres. Inputs are full precision in compact scores.
const NEAR_TIME = 0.00005;   // seconds, well below the 20 ms trajectory sampling interval.
function check(condition,message) { if(!condition)throw new ReplayMismatchError(message); }
function point(p) {return !!p && Number.isFinite(p.x) && Number.isFinite(p.z);}
function near(a,b,tol) {return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=tol;}
const nearPoint=(a,b)=>point(a)&&point(b)&&distance(a,b)<=NEAR_POSITION;

function validateCard(card,par) {
  check(Array.isArray(card.shots) && card.shots.length>0,'This rival has no recorded strokes.');
  let previousAddress=tee,total=0,penalties=0,holed=false;
  for(const entry of card.shots){
    check(entry && !holed && entry.number===total+1,'Stroke order disagrees with the scorecard.');
    check(nearPoint(entry.from,previousAddress),'Address disagrees with the previous legal lie.');
    check(entry.startLie===zone(entry.from.x,entry.from.z),'Starting lie disagrees with the course.');
    check(point(entry.endpoint) && ['Stopped','Holed','Penalty'].includes(entry.status),'Recorded stroke outcome is incomplete.');
    const penalty=entry.status==='Penalty'?1:0;
    check(entry.penalty===penalty,'Penalty disagrees with the scorecard.');
    const next=penalty?entry.from:entry.endpoint;
    check(entry.nextLie===zone(next.x,next.z),'Finishing lie disagrees with the scorecard.');
    total+=1+penalty;penalties+=penalty;previousAddress=next;
    holed=entry.status==='Holed';
  }
  check(card.holed===holed && card.strokes===total && card.penalties===penalties &&
    card.scoreToPar===(holed?total-par:null),'Rival totals disagree with the recorded strokes.');
}

export function buildRivalReplay(match,playerId,strokeIndex) {
  check(match && match.holeId===holeId && match.par===hole.par && Array.isArray(match.competitors),
    'The scorecard is unavailable or belongs to another course.');
  check(match.replayVersion===undefined||match.replayVersion===1,'Unsupported rival replay format.');
  check(match.putting===undefined || ['classic','arcade'].includes(match.putting),'Unknown putting rule in rival scorecard.');
  const matching=match.competitors.filter(row=>row?.id===playerId);
  check(matching.length===1,'Rival ID is missing or ambiguous in this cup.');
  const card=matching[0];
  validateCard(card,match.par);
  check(Number.isInteger(strokeIndex)&&strokeIndex>=0&&strokeIndex<card.shots.length,'Stroke index outside this rival’s card.');
  const record=structuredClone(card.shots[strokeIndex]);
  check(Number.isFinite(record.aim)&&Number.isFinite(record.power)&&record.power>0&&record.power<=1&&
    Number.isFinite(record.shape)&&Math.abs(record.shape)<=1,'Recorded shot input is invalid.');
  check(['standard','backspin','super-backspin','topspin','super-topspin'].includes(record.spin),'Unknown spin mode.');
  const sourceClub=clubs.find(option=>option.name===record.club);
  check(sourceClub,'Unknown recorded club.');
  const putt=sourceClub.name==='Putter';
  check(putt?[30,100,200].includes(record.rangeFeet):record.rangeFeet==null,'Recorded club range is invalid.');
  check(typeof record.tapIn==='boolean' && (!record.tapIn || (putt && canTapIn(record.from))),
    'Tap-in is incompatible with the recorded lie.');
  const club=putt?putterForDistance(sourceClub,distance(record.from,pin),record.rangeFeet):{...sourceClub};
  const weather=structuredClone(match.weather);
  check(weather && typeof weather==='object' && !Array.isArray(weather),'Missing weather snapshot.');
  if(weather.wind!==undefined)check(Array.isArray(weather.wind) && weather.wind.length===2 &&
    weather.wind.every(Number.isFinite),'Invalid wind snapshot.');
  if(weather.wetness!==undefined)check(Number.isFinite(weather.wetness),'Invalid turf snapshot.');
  // Tap-ins preserve the exact chosen aim and pace. Re-running the tap-in search
  // could choose another solution after a future tuning change.
  const shot=simulate({...record.from},club,record.aim,record.power,{weather,spin:record.spin,shape:record.shape,putting:match.putting,record:true});
  check(shot.status===record.status && nearPoint(shot.end,record.endpoint),'This trajectory no longer matches its scored outcome.');
  check(record.penaltyReason===shot.penaltyReason,'Penalty reason changed since the original stroke.');
  check(near(record.carry,shot.carry,NEAR_POSITION)&&near(record.roll,shot.roll,NEAR_POSITION),
    'Carry or roll changed since the original stroke.');
  if(match.replayVersion===1 || Object.hasOwn(record,'elapsed')) {
    check(near(record.elapsed,shot.elapsed,NEAR_TIME),'Flight duration changed since the original stroke.');
  }
  if(record.cupEntry || shot.cupEntry){
    check(record.cupEntry && shot.cupEntry && nearPoint(record.cupEntry,shot.cupEntry) &&
      near(record.cupEntry.time,shot.cupEntry.time,NEAR_TIME) &&
      near(record.cupEntry.speed,shot.cupEntry.speed,NEAR_POSITION),'Cup entry changed since the original stroke.');
  }
  const address={...record.from,y:height(record.from.x,record.from.z)+.047};
  const windup=windupSeconds(putt),impactAt=.60+windup;
  const settleAt=impactAt+shot.elapsed;
  const duration=settleAt+(shot.status==='Holed'?.68:.86);
  return {playerId:card.id,name:card.name,strokeIndex,strokeNumber:record.number,strokeCount:card.shots.length,
    club,clubName:club.name,address,aim:record.aim,shot,weather,record,tapIn:record.tapIn,windup,impactAt,settleAt,duration};
}

// Clock is relative to impact, as in Richmond's existing camera. Hold the final
// landing camera at completion. The host decides whether to return to the result.
export function sampleRivalReplay(replay,seconds) {
  if(!Number.isFinite(seconds))throw new RangeError('Replay time must be finite.');
  const t=Math.max(0,Math.min(seconds,replay.duration)),clock=t-replay.impactAt;
  const done=t>=replay.duration;
  const phase=done?'done':t>=replay.settleAt?'settle':clock>=0?'flight':
    t>=replay.impactAt-replay.windup?'swing':'address';
  const clamp01=value=>Math.min(1,Math.max(0,value));
  // Same normalized pose clock consumed by Boofio and used in scene.swingPose.
  const swing=clock<0?.59*clamp01((clock+replay.windup)/replay.windup):.59+.41*clamp01(clock/.54);
  const ball=clock<0?{...replay.address}:ballAt(replay.shot,clock);
  return {phase,clock,swing,ball,inMotion:phase!=='address',done};
}
