// Local, deterministic stroke-play rivals on the same Richmond terrain and ball solver as Boofio.
import {tee, pin, hole, centre, clubs, zone, distance, bearing, simulate, putterForDistance, clamp} from '../richmond/src/course.mjs';
import {canTapIn, tapInStroke} from '../richmond/src/short-game.mjs';

const profiles = [
  {id:'clementine', name:'Clementine', specialty:'Power', teeCarry:232, aimSpread:.026, powerSpread:.032, approachSpin:'standard', shape:-.24, greenTarget:4.2},
  {id:'kush', name:'Kush', specialty:'Accuracy', teeCarry:205, aimSpread:.010, powerSpread:.016, approachSpin:'backspin', shape:.04, greenTarget:4.8},
  {id:'haze', name:'Haze', specialty:'Spin', teeCarry:219, aimSpread:.017, powerSpread:.022, approachSpin:'super-backspin', shape:.30, greenTarget:3.6},
];
export const holeId='richmond-princes-8';

function randomFor(seed){
  let state=2166136261;
  for(const c of String(seed)){ state=Math.imul(state^c.charCodeAt(0),16777619); }
  return () => {
    state=(state+0x6d2b79f5)>>>0;
    let x=Math.imul(state^(state>>>15),1|state);
    x^=x+Math.imul(x^(x>>>7),61|x);
    return ((x^(x>>>14))>>>0)/4294967296;
  };
}
const variation=rng=>rng()+rng()-1;
const point=p=>({x:p.x,z:p.z});

function targetFor(from, profile, rng, swings){
  if(swings===0 || distance(from,tee)<.001){
    const z=tee.z+profile.teeCarry+variation(rng)*8;
    return {x:centre(z)+variation(rng)*4,z};
  }
  if(zone(from.x,from.z)==='Green' || distance(from)<35)return pin;
  const phase=rng()*Math.PI*2, radius=profile.greenTarget*(.6+.7*rng());
  const safe={x:pin.x+Math.cos(phase)*radius,z:pin.z+Math.sin(phase)*radius};
  return zone(safe.x,safe.z)==='Green'?safe:pin;
}

function chooseClub(from,target){
  const lie=zone(from.x,from.z), d=distance(from,target);
  if(lie==='Green')return putterForDistance(clubs[4],distance(from));
  if(lie==='Tee')return clubs[0];
  if(lie==='Bunker' || d<77)return clubs[3];
  if(d<152)return clubs[2];
  if(d<220)return clubs[1];
  return clubs[0];
}

function plan(from,target,club,options){
  const d=distance(from,target), putt=club.name==='Putter', heading=bearing(from,target);
  let best=null, bestCost=Infinity;
  function evaluate(a,p){
    const aim=a, power=clamp(p,putt?.002:.025,1);
    const shot=simulate(from,club,aim,power,{...options,record:false});
    let cost=distance(shot.end,target);
    if(shot.status==='Penalty')cost+=180;
    if(shot.status==='Holed')cost=-100;
    if(!putt && target!==pin && zone(target.x,target.z)==='Fairway' && shot.lie!=='Fairway')cost+=2.7;
    if(cost<bestCost){bestCost=cost;best={aim,power,shot};}
    return {aim,power,shot};
  }
  const estimate=putt?d/club.puttRangeMetres:Math.sqrt(d/club.range)*.94;
  evaluate(heading,estimate);
  // Use local derivatives of the actual final point. Bunkers and green edges can be
  // discontinuous; keep the best legal trial across all iterations and nearby powers.
  for(const offset of (putt?[.11,-.10]:[-.11,.09]))evaluate(heading,estimate+offset);
  for(let n=0;n<4 && bestCost> .035;n++){
    const anchor=best, a=anchor.aim,p=anchor.power;
    const da=putt?.018:.010, dp=(p>.97?-1:1)*(putt?.018:.024);
    const sa=evaluate(a+da,p),sp=evaluate(a,p+dp);
    const xa=(sa.shot.end.x-anchor.shot.end.x)/da, za=(sa.shot.end.z-anchor.shot.end.z)/da;
    const xp=(sp.shot.end.x-anchor.shot.end.x)/(sp.power-p || dp),zp=(sp.shot.end.z-anchor.shot.end.z)/(sp.power-p || dp);
    const dx=target.x-anchor.shot.end.x,dz=target.z-anchor.shot.end.z,det=xa*zp-xp*za;
    if(Math.abs(det)>.001){
      const aStep=clamp((dx*zp-xp*dz)/det,-.25,.25),pStep=clamp((xa*dz-dx*za)/det,-.26,.26);
      evaluate(a+aStep,p+pStep);
      if(best===anchor)evaluate(a+aStep*.5,p+pStep*.5);
    }else{
      const turn=bearing(from,target)-bearing(from,anchor.shot.end);
      evaluate(a+clamp(turn,-.19,.19),p*clamp(Math.sqrt(d/Math.max(.06,distance(from,anchor.shot.end))),.8,1.25));
    }
  }
  return best;
}

function scoreRound(profile,seed,weather,putting){
  const rng=randomFor(seed+'|'+profile.id);
  let from=point(tee), penalties=0,holed=false;
  const shots=[];
  // A safety limit yields an explicit unfinished score when weather makes a hole unplayable.
  for(let swings=0;swings<14 && !holed;swings++){
    const lie=zone(from.x,from.z),target=targetFor(from,profile,rng,swings),club=chooseClub(from,target);
    const putt=club.name==='Putter';
    const spin=putt?'standard':club===clubs[0]?'standard':profile.approachSpin;
    const shape=putt?0:profile.shape*(club===clubs[3]?.3:1);
    const options={weather,spin,shape,putting,record:false};
    const tap=putt && canTapIn(from)?tapInStroke(from,club,weather,putting):null;
    const trial=tap ?? plan(from,target,club,options);
    const aim=trial.aim+(tap?0:profile.aimSpread*variation(rng)*(putt?.50:1));
    const power=clamp(trial.power*(1+(tap?0:profile.powerSpread*variation(rng)*(putt?1.65:1))),.001,1);
    const result=simulate(from,club,aim,power,options);
    const penalty=result.status==='Penalty'?1:0;
    shots.push({number:shots.length+1+penalties,from:point(from),startLie:lie,target:point(target),club:club.name,rangeFeet:club.rangeFeet??null,aim,power,shape,spin,tapIn:!!tap,status:result.status,penalty,penaltyReason:result.penaltyReason,endpoint:point(result.end),nextLie:penalty?lie:result.lie,elapsed:result.elapsed,carry:result.carry,roll:result.roll,cupEntry:result.cupEntry??null});
    penalties+=penalty;
    if(!penalty)from=point(result.end); // Player's stroke-and-distance rule replays from the last legal address.
    holed=result.status==='Holed';
  }
  const strokes=shots.length+penalties;
  return {id:profile.id,name:profile.name,specialty:profile.specialty,strokes,penalties,holed,scoreToPar:holed?strokes-hole.par:null,shots};
}

export function playRivalMatch({seed='richmond-cup',weather={wind:hole.wind,wetness:0},putting='classic'}={}){
  const snapshot=JSON.parse(JSON.stringify(weather??{wind:hole.wind,wetness:0}));
  return {replayVersion:1,...(putting==='arcade'?{putting}:{}),seed:String(seed),weather:snapshot,par:hole.par,holeId,competitors:profiles.map(p=>scoreRound(p,String(seed),snapshot,putting))};
}

export function rankMatch(match,player){
  const rivals=match.competitors.map(({id,name,strokes,holed,penalties})=>({id,name,strokes,holed,penalties}));
  const rows=player?[...rivals,{id:'player',...player}]:rivals;
  const score=r=>r.holed && Number.isFinite(r.strokes)?r.strokes:Infinity;
  rows.sort((a,b)=>(score(a)-score(b))||a.name.localeCompare(b.name));
  let last=null,place=0;
  return rows.map((row,i)=>{
    const s=score(row);if(s!==last)place=i+1;last=s;
    return {...row,place:Number.isFinite(s)?place:null,scoreToPar:Number.isFinite(s)?s-match.par:null};
  });
}
