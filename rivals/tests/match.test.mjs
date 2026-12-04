import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {playRivalMatch,rankMatch} from '../match.mjs';
import {simulate,clubs,tee,pin,distance,zone,putterForDistance} from '../../richmond/src/course.mjs';
const archived=JSON.parse(fs.readFileSync(new URL('./richmond-weather.json',import.meta.url))).weather;
function independentReplay(match){
 for(const card of match.competitors){
  let addr=tee,cost=0,penalties=0;
  for(const shot of card.shots){
   assert.equal(shot.number,cost+1);assert.ok(distance(shot.from,addr)<1e-7);
   let club=clubs.find(c=>c.name===shot.club);if(club.name==='Putter')club=putterForDistance(club,distance(addr,pin),shot.rangeFeet);
   assert.equal(zone(addr.x,addr.z),shot.startLie);
   const s=simulate(addr,club,shot.aim,shot.power,{weather:match.weather,shape:shot.shape,spin:shot.spin,record:true});
   assert.equal(shot.status,s.status);assert.ok(distance(shot.endpoint,s.end)<1e-6);assert.ok(s.samples.length>1);
   const pen=s.status==='Penalty'?1:0;assert.equal(shot.penalty,pen);penalties+=pen;cost+=1+pen;
   if(!pen)addr=s.end;
   if(s.status==='Holed'){assert.ok(s.cupEntry);assert.ok(distance(s.end,pin)<.107);assert.equal(shot,card.shots.at(-1));}
  }
  assert.equal(card.strokes,cost);assert.equal(card.penalties,penalties);assert.equal(card.holed,card.shots.at(-1).status==='Holed');
  assert.equal(card.scoreToPar,card.holed?cost-match.par:null);
 }
}
test('all rivals complete an imported rainy-weather round and every input replays in the normal solver',()=>{
 const params={seed:'London model · 3 December 04:00',weather:structuredClone(archived)};
 const m=playRivalMatch(params);assert.deepEqual(m.weather,archived);assert.deepEqual(m.competitors.map(c=>c.holed),[true,true,true]);independentReplay(m);
 assert.deepEqual(m,playRivalMatch(params));
 params.weather.wind[0]=99;assert.notEqual(m.weather.wind[0],99);
});
test('seed and profile change shot decisions reproducibly',()=>{
 const a=playRivalMatch({seed:'cup-1',weather:{wind:[0,0],wetness:0}});
 const b=playRivalMatch({seed:'cup-2',weather:{wind:[0,0],wetness:0}});
 assert.ok(a.competitors.every(c=>c.holed));assert.notDeepEqual(a.competitors.map(c=>c.shots[0].power),b.competitors.map(c=>c.shots[0].power));
 assert.equal(new Set(a.competitors.map(c=>c.shots[0].shape)).size,3);independentReplay(a);
});
test('actual out-of-bounds events cost one stroke, restore the address and leave unfinished rivals unranked',()=>{
 const m=playRivalMatch({seed:'gust1',weather:{wind:[45,0],wetness:.85,temperatureC:9}});
 assert.ok(m.competitors.some(c=>c.penalties>0));independentReplay(m);
 for(const r of rankMatch(m))if(!r.holed)assert.equal(r.place,null);
});
test('leaderboard ranks tied finishers jointly and keeps unfinished current player out of places',()=>{
 const m={par:4,competitors:[{id:'clementine',name:'Clementine',strokes:3,holed:true},{id:'haze',name:'Haze',strokes:4,holed:true},{id:'kush',name:'Kush',strokes:3,holed:true}]};
 let rows=rankMatch(m,{name:'Boofio',strokes:2,holed:false});assert.deepEqual(rows.map(r=>r.place),[1,1,3,null]);
 rows=rankMatch(m,{name:'Boofio',strokes:3,holed:true});assert.deepEqual(rows.map(r=>r.place),[1,1,1,4]);
});
