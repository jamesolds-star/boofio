// Execute against the working project's course module to test real solver results.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createRound,newProfile,recordStroke} from '../career.mjs';
if(!process.argv[2])throw new Error('Usage: node tests/richmond.mjs /path/to/src/course.mjs');
const {demoRound}=await import(pathToFileURL(resolve(process.argv[2])));
const round=createRound({id:'richmond-solver-check',mode:'daily',started:Date.UTC(2026,11,3,12)});
const shots=demoRound(round.daily.conditions,'dry');
let out={profile:newProfile(),round,dayBoard:null};
for(const shot of shots)out=recordStroke(out.profile,out.round,out.dayBoard,out.round.nextStroke,shot);
assert.ok(out.credited);assert.equal(out.credited.strokes,shots.length);
assert.equal(out.profile.holes,1);assert.equal(out.credited.dailyObjectiveMet,true);
console.log(JSON.stringify({evidence:'Headless solver replay through career API',daily:round.daily,
  score:out.credited,shots:shots.map(({club,lie,status,carry})=>({club,lie,status,carry_m:Math.round(carry*10)/10}))},null,2));
