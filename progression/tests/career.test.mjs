import test from 'node:test';
import assert from 'node:assert/strict';
import {newProfile,createRound,recordStroke,readProfile,shopAction} from '../career.mjs';
import {CLUBS,FINISHES,getLevel,courseDay,dailyGrind,clubCard,playerRatings} from '../catalogue.mjs';

const swing = (status = 'Stopped', lie = 'Fairway', club = 'Driver', conditions = {}) => ({status,lie,club,...conditions});
function play(round, statuses, p=newProfile(), b=undefined) {
  let out={round,profile:p,dayBoard:b};
  for(const [status,lie] of statuses) out=recordStroke(out.profile,out.round,out.dayBoard,out.round.nextStroke,
    swing(status,lie,'Driver',round.daily?.conditions));
  return out;
}
const fresh = () => createRound({id:'A',started:0});
const win = () => swing('Holed','Green','Putter');
test('real finish counts penalty strokes and credits a persisted scorecard once', () => {
  let r=fresh(),p=newProfile();
  r=recordStroke(p,r,null,1,swing('Penalty','Rough')).round;
  assert.equal(r.nextStroke,3);
  assert.throws(()=>recordStroke(p,r,null,2,win()), /Unexpected/);
  const final=recordStroke(p,r,null,3,win());
  assert.equal(final.credited.strokes,3); assert.equal(final.profile.bp,85);
  const retry=recordStroke(final.profile,structuredClone(final.round),null,3,win());
  assert.equal(retry.changed,false); assert.equal(retry.credited,null); assert.equal(retry.profile.holes,1);
  assert.throws(()=>recordStroke(final.profile,final.round,null,3,swing('Holed','Rough')), /Conflicting/);
  assert.throws(()=>recordStroke(final.profile,final.round,null,4,win()), /already complete/);
  assert.equal(p.holes,0);
});
test('all interrupted intermediate states can be resumed; previews cannot receive rewards', () => {
  const p=newProfile(),r=fresh(),s=swing();
  const a=recordStroke(p,r,null,1,s);
  assert.equal(a.profile,p);assert.equal(a.credited,null);
  assert.equal(recordStroke(p,structuredClone(a.round),null,1,s).changed,false);
  assert.throws(()=>recordStroke(p,r,null,1,swing('Predicted')), /terminal/);
  assert.throws(()=>recordStroke(p,r,null,1,{}), /terminal/);
  assert.throws(()=>recordStroke(p,null,null,1,win()), /Start/);
});
test('the first completed hole covers a starter purchase regardless of score', () => {
  const statuses=Array.from({length:9},()=>['Stopped','Rough']);statuses.push(['Holed','Green']);
  const {profile}=play(fresh(),statuses);
  const bought=shopAction(profile,{kind:'buy',item:'founding-buds'});
  assert.equal(bought.profile.seedMoney,0); assert.equal(bought.profile.bp,profile.bp);
});
test('XP level boundaries and capped independent ratings', () => {
  assert.deepEqual(getLevel(99),{level:1,floorBP:0,nextBP:100});
  assert.equal(getLevel(100).level,2); assert.equal(getLevel(299).level,2); assert.equal(getLevel(300).level,3);
  const profile=newProfile();assert.deepEqual(Object.keys(playerRatings(profile)),['Power','Accuracy','Spin','Touch']);
  for(const id of Object.keys(CLUBS)) for(const family of ['hybrid-lie','sativa-flight','indica-touch']) for(let tier=0;tier<5;tier++){
    profile.bag[id]={tier,family};const card=clubCard(profile,id);
    assert.ok(Object.values(card.stats).every(value=>value>=0&&value<=100));
    assert.equal(card.nextUpgrade?.id ?? null,FINISHES[tier+1]?.id ?? null);
  }
  assert.throws(()=>clubCard(profile,'__proto__'));
});
test('upgrade idempotency, per-club gold/diamond and complete financial accounting', () => {
  let p={...newProfile(),seedMoney:1000,bp:530};
  for(const clubId of ['driver','putter']) {
    const tiers=clubId==='driver'?3:4;
    for(let fromTier=0;fromTier<tiers;fromTier++) {
      const cmd={kind:'upgrade',clubId,fromTier};const x=shopAction(p,cmd);p=x.profile;
      assert.equal(shopAction(p,cmd).changed,false);
    }
  }
  assert.equal(p.seedMoney,415);assert.equal(p.bp,530);
  p=shopAction(p,{kind:'family',clubId:'driver',family:'sativa-flight'}).profile;
  assert.match(clubCard(p,'driver').modelFile,/driver_acapulco-gold.glb$/);
  assert.match(clubCard(p,'putter').modelFile,/putter_diamond-dust.glb$/);
  assert.equal(p.bag['7-iron'].tier,0);assert.equal(clubCard(p,'7-iron').modelFile,null);
  assert.throws(()=>shopAction(p,{kind:'upgrade',clubId:'putter',fromTier:4}),/Diamond/);
  assert.throws(()=>shopAction(newProfile(),{kind:'upgrade',clubId:'driver',fromTier:0}),/Insufficient/);
});
test('distinct wardrobe slots, repeated buys, removals and insufficient funds', () => {
  let p={...newProfile(),seedMoney:130};
  const buy=item=>({kind:'buy',item});const wear=(slot,item)=>({kind:'wear',slot,item});
  assert.throws(()=>shopAction(p,wear('hat','founding-buds')),/owned/);
  p=shopAction(p,buy('founding-buds')).profile;
  assert.equal(shopAction(p,buy('founding-buds')).changed,false);
  p=shopAction(p,buy('purple-haze')).profile;assert.equal(p.seedMoney,5);
  p=shopAction(p,wear('hat','founding-buds')).profile;
  p=shopAction(p,wear('outerwear','purple-haze')).profile;
  assert.deepEqual(p.worn,{hat:'founding-buds',outerwear:'purple-haze'});
  assert.throws(()=>shopAction(p,wear('hat','purple-haze')));
  p=shopAction(p,wear('outerwear',null)).profile;assert.equal(p.worn.hat,'founding-buds');
  assert.throws(()=>shopAction(p,buy('acapulco-gold')),/Insufficient/);
});
test('course day uses London’s clock at BST midnight and GMT midnight', () => {
  assert.equal(courseDay(new Date('2026-06-10T22:59Z')),'2026-06-10');
  assert.equal(courseDay(new Date('2026-06-10T23:01Z')),'2026-06-11');
  assert.equal(courseDay(new Date('2026-12-10T23:01Z')),'2026-12-10');
  assert.throws(()=>dailyGrind('2026-02-31'));
  const days=Array.from({length:28},(_,i)=>dailyGrind(`2026-12-${String(i+1).padStart(2,'0')}`));
  assert.equal(new Set(days.map(d=>d.goal.id)).size,4);
  assert.ok(new Set(days.map(d=>d.conditions.wind.join(','))).size>1);
  assert.deepEqual(dailyGrind('2026-12-01'),dailyGrind('2026-12-01'));
});
test('daily board combines attempts, personal best and a single bonus across different round IDs', () => {
  for(let i=1;i<=10;i++) {
    const started=Date.UTC(2026,11,i,23,59);
    const r=createRound({id:'daily-1',mode:'daily',started});
    let a=play(r,[['Stopped','Fairway'],['Stopped','Green'],['Holed','Green']]);
    assert.equal(a.credited.dailyObjectiveMet,true);assert.equal(a.credited.bonusBP,30);
    assert.equal(a.dayBoard.attempts,1);assert.equal(a.profile.seedMoney,67);
    const r2=createRound({id:'daily-2',mode:'daily',started});
    a=play(r2,[['Stopped','Green'],['Holed','Green']],a.profile,a.dayBoard);
    assert.equal(a.credited.bonusBP,0);assert.equal(a.dayBoard.bestStrokes,2);assert.equal(a.dayBoard.attempts,2);
    assert.equal(a.profile.holes,2);
    const duplicate=recordStroke(a.profile,a.round,a.dayBoard,2,swing('Holed','Green','Driver',r2.daily.conditions));
    assert.equal(duplicate.changed,false);assert.equal(duplicate.dayBoard.attempts,2);
    const ordinary=play(createRound({id:'normal',started}),[['Holed','Green']],a.profile);
    assert.equal(ordinary.credited.dailyObjectiveMet,null);
  }
});
test('failed daily objectives still pay the normal round and allow a later successful attempt', () => {
  for(let i=1;i<=10;i++) {
    const started=Date.UTC(2026,11,i);const r=createRound({id:'daily-loss',mode:'daily',started});
    const fail=play(r,[['Penalty','Rough'],['Stopped','Rough'],['Stopped','Rough'],['Holed','Green']]);
    assert.equal(fail.credited.dailyObjectiveMet,false);assert.equal(fail.credited.bonusSeed,0);
    assert.equal(fail.dayBoard.bonusRoundId,null);assert.equal(fail.profile.seedMoney,30);
    const second=play(createRound({id:'later',mode:'daily',started}),[['Holed','Green']],fail.profile,fail.dayBoard);
    assert.equal(second.credited.bonusSeed,20);
  }
});
test('daily enforces the issued preset and survives a date rollover', () => {
  const r=createRound({id:'daily',mode:'daily',started:Date.UTC(2026,11,3,23,59)});
  assert.throws(()=>recordStroke(newProfile(),r,null,1,win()), /weather/);
  assert.equal(r.daily.day,'2026-12-03');
  const tomorrow=createRound({id:'next',mode:'daily',started:Date.UTC(2026,11,4)});
  assert.notEqual(tomorrow.daily.key,r.daily.key);
});
test('explicit migration preserves declared BP, money, club tiers and current-data safety', () => {
  const old={schema:1,player:'Marlow',xp:121,coins:40,holes:2,clubTiers:{driver:3}};
  const p=readProfile(old); assert.equal(p.player,'boofio');assert.equal(p.bag.driver.tier,3);
  assert.equal(p.bp,121);assert.equal(p.seedMoney,40);assert.equal(p.holes,2);assert.equal(old.player,'Marlow');
  assert.deepEqual(readProfile(p),p);assert.throws(()=>readProfile(null));
  assert.throws(()=>readProfile({...old,xp:NaN}));assert.throws(()=>readProfile({...p,bp:-1}));
  assert.throws(()=>readProfile({...p,schema:3}),/Unsupported/);
});
