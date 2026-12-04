import test from 'node:test';
import assert from 'node:assert/strict';
import {playRivalMatch,rankMatch} from '../match.mjs';
import {buildRivalReplay,sampleRivalReplay,ReplayMismatchError} from '../replay.mjs';
import {clubs,tee,zone,pin,distance,putterForDistance,simulate,ballAt} from '../../richmond/src/course.mjs';
import {swingPose} from '../../richmond/src/scene.mjs';

const match=playRivalMatch({seed:'richmond-cup',weather:{wind:[.6,1.8],wetness:.24}});
const extreme=playRivalMatch({seed:'gust1',weather:{wind:[45,0],wetness:.85}});
const copy=v=>structuredClone(v);
function freeze(obj){if(obj && typeof obj==='object'&&!Object.isFrozen(obj)){for(const val of Object.values(obj))freeze(val);Object.freeze(obj);}return obj;}

test('all three actual scorecards recover their complete scored shots and canonical clubs',()=>{
  freeze(match);
  let count=0;
  for(const rival of match.competitors)for(const [idx,r] of rival.shots.entries()){
    const replay=buildRivalReplay(match,rival.id,idx),s=replay.shot;count++;
    assert.equal(replay.playerId,rival.id);assert.equal(replay.strokeNumber,r.number);assert.equal(replay.strokeCount,rival.shots.length);
    assert.equal(s.elapsed,r.elapsed);assert.equal(s.status,r.status);assert.equal(s.carry,r.carry);assert.equal(s.roll,r.roll);
    assert.deepEqual(s.cupEntry,r.cupEntry);assert.equal(s.club,r.club);assert.equal(replay.clubName,r.club);
    assert.ok(distance(s.end,r.endpoint)<1e-8);assert.ok(s.samples.length>=2);
    assert.equal(replay.address.x,r.from.x);assert.equal(replay.address.z,r.from.z);assert.equal(replay.aim,r.aim);
    assert.deepEqual(replay.weather,match.weather);assert.ok(Number.isFinite(replay.address.y));
    assert.ok(s.samples.every((p,i,a)=>[p.x,p.y,p.z,p.t].every(Number.isFinite)&&(!i||p.t>=a[i-1].t)));
    if(r.club==='Putter')assert.equal(replay.club.rangeFeet,r.rangeFeet);
  }
  assert.ok(count>=9);
});
test('spectator timeline preserves warm-up, exact impact pose, flight clock, real hole descent, final hold and scrubbing',()=>{
  for(const rival of match.competitors)for(const [idx] of rival.shots.entries()){
    const replay=buildRivalReplay(match,rival.id,idx);
    assert.equal(sampleRivalReplay(replay,-20).phase,'address');
    const during=sampleRivalReplay(replay,replay.impactAt-replay.windup*.5);
    assert.equal(during.phase,'swing');assert.deepEqual(during.ball,replay.address);
    const impact=sampleRivalReplay(replay,replay.impactAt);
    assert.equal(impact.phase,'flight');assert.equal(impact.clock,0);assert.equal(impact.swing,.59);
    for(const t of [.5,replay.impactAt,replay.impactAt+replay.shot.elapsed*.45]){
      const state=sampleRivalReplay(replay,t);
      assert.equal(state.swing,swingPose(state.clock,replay.windup));
      if(state.clock>=0)assert.deepEqual(state.ball,ballAt(replay.shot,state.clock));
    }
    if(replay.shot.cupEntry){
      const cup=sampleRivalReplay(replay,replay.impactAt+replay.shot.cupEntry.time+.1);
      assert.equal(cup.phase,'flight');assert.ok(Number.isFinite(cup.ball.y));
    }
    const settled=sampleRivalReplay(replay,replay.settleAt+.1);
    assert.equal(settled.phase,'settle');assert.deepEqual(settled.ball,replay.shot.end);
    assert.equal(sampleRivalReplay(replay,replay.duration).done,true);
    assert.deepEqual(sampleRivalReplay(replay,replay.duration),sampleRivalReplay(replay,99999));
    assert.deepEqual(sampleRivalReplay(replay,replay.impactAt),impact);
    assert.throws(()=>sampleRivalReplay(replay,NaN),/finite/);
  }
});
test('a tied or reordered leaderboard identifies a golfer by id, and a Boofio summary cannot masquerade as a rival replay',()=>{
  const rival=match.competitors[0];const a=buildRivalReplay(match,rival.id,0).shot;
  const sorted=copy(match);sorted.competitors.reverse();
  assert.deepEqual(buildRivalReplay(sorted,rival.id,0).shot,a);
  const ranks=rankMatch(match,{name:'Boofio',holed:true,strokes:rival.strokes});
  assert.equal(ranks.find(r=>r.id==='player').place,ranks.find(r=>r.id===rival.id).place);
  for(const idx of [-1,1.1,1e5,NaN])assert.throws(()=>buildRivalReplay(match,rival.id,idx),ReplayMismatchError);
  assert.throws(()=>buildRivalReplay(match,'player',0),ReplayMismatchError);
  sorted.competitors.push(sorted.competitors.at(-1));assert.throws(()=>buildRivalReplay(sorted,rival.id,0),/ambiguous/);
});
test('penalty replays show the out-of-bounds endpoint while the next actual stroke replays from the last valid address',()=>{
  let sawPenalty=false;
  assert.ok(extreme.competitors.some(r=>!r.holed));
  for(const c of extreme.competitors)for(let i=0;i<c.shots.length;i++){
    const replay=buildRivalReplay(extreme,c.id,i);
    if(!replay.record.penalty)continue;
    sawPenalty=true;assert.equal(replay.shot.status,'Penalty');
    if(i+1<c.shots.length) {
      const next=buildRivalReplay(extreme,c.id,i+1);
      assert.equal(next.strokeNumber,replay.strokeNumber+2);
      assert.deepEqual(next.address,replay.address);
    }
  }
  assert.ok(sawPenalty);const c=extreme.competitors.find(r=>!r.holed);
  assert.throws(()=>buildRivalReplay(extreme,c.id,c.shots.length),ReplayMismatchError);
  assert.equal(rankMatch(extreme).find(row=>row.id===c.id).place,null);
});
test('the exact selected putter range survives replay, including 30, 100 and 200 foot settings',()=>{
  // A one-stroke unfinished card from the real solver isolates manual putter ranges.
  for(const feet of [30,100,200]){
    const club=putterForDistance(clubs[4],distance(tee,pin),feet),weather={wind:[0,0],wetness:0};
    const s=simulate(tee,club,0,.45,{weather,record:false});
    const entry={number:1,from:{x:tee.x,z:tee.z},endpoint:{x:s.end.x,z:s.end.z},startLie:zone(tee.x,tee.z),
      nextLie:s.lie,club:s.club,rangeFeet:feet,aim:0,power:.45,shape:0,spin:'standard',tapIn:false,status:s.status,
      penalty:0,penaltyReason:s.penaltyReason,carry:s.carry,roll:s.roll,cupEntry:s.cupEntry,elapsed:s.elapsed};
    const card={id:'kush',name:'Kush',shots:[entry],strokes:1,holed:false,penalties:0,scoreToPar:null};
    const fixture={replayVersion:1,par:4,holeId:'richmond-princes-8',weather,competitors:[card]};
    const result=buildRivalReplay(fixture,'kush',0);
    assert.equal(result.club.rangeFeet,feet);assert.equal(result.shot.elapsed,s.elapsed);
    entry.rangeFeet=12;assert.throws(()=>buildRivalReplay(fixture,'kush',0),/range/);
  }
});
test('real tap-in uses recorded aim and pace, including CupEntry timing',()=>{
  const tape=playRivalMatch({seed:'cup-2',weather:{wind:[0,0],wetness:0}});
  let found=false;
  for(const matchToCheck of [match,tape])for(const rival of matchToCheck.competitors){
    for(const [idx,entry] of rival.shots.entries())if(entry.tapIn){
      found=true;
      const replay=buildRivalReplay(matchToCheck,rival.id,idx);
      assert.equal(replay.tapIn,true);assert.equal(replay.aim,entry.aim);assert.equal(replay.shot.power,entry.power);
      assert.deepEqual(replay.shot.cupEntry,entry.cupEntry);assert.equal(replay.shot.status,'Holed');
    }
  }
  assert.ok(found);
});
test('legacy cards without durations replay; new versions with stale timings, total, weather or topology fail explicitly',()=>{
  const legacy=copy(match);delete legacy.replayVersion;
  for(const c of legacy.competitors)for(const e of c.shots)delete e.elapsed;
  assert.equal(buildRivalReplay(legacy,legacy.competitors[0].id,0).shot.elapsed,match.competitors[0].shots[0].elapsed);
  const corruptions=[
    (m,c)=>{m.replayVersion=99;},(m,c)=>{m.holeId='different';},
    (m,c)=>{c.strokes+=1;},(m,c)=>{c.shots[0].elapsed+=.25;},
    (m,c)=>{delete c.shots[0].elapsed;},(m,c)=>{c.shots[0].roll+=.05;},
    (m,c)=>{c.shots[0].from.x+=1;},(m,c)=>{c.shots[0].tapIn=true;},
    (m,c)=>{m.weather.wind=[32,17];},(m,c)=>{c.shots[0].shape=NaN;},
    (m,c)=>{c.shots[0].club='unknown';},(m,c)=>{c.shots[0].aim+=.02;},
    (m,c)=>{c.shots[0].endpoint.x+=.01;},(m,c)=>{c.shots[0].penaltyReason='bogus';}
  ];
  for(const change of corruptions){const m=copy(match),c=m.competitors[0];change(m,c);
    assert.throws(()=>buildRivalReplay(m,c.id,0),ReplayMismatchError);
  }
});
test('returned trajectories, labels and sampled vectors exclusively belong to the spectator',()=>{
  const original=JSON.stringify(match),r=buildRivalReplay(match,match.competitors[0].id,0);
  const state=sampleRivalReplay(r,0);state.ball.x=1000;
  r.record.from.x=1000;r.weather.wind[0]=50;r.shot.samples[0].z=2000;r.club.name='Other';
  assert.equal(JSON.stringify(match),original);assert.equal(clubs[0].name,'Driver');
  assert.notEqual(r.address.x,1000);
});
