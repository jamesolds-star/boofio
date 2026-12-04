// node tools/compare-simulator.mjs PATH/TO/UNPACKED/Richmond-Tour-HUD
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL,fileURLToPath} from 'node:url';

if(!process.argv[2])throw Error('Pass the unpacked Richmond-Tour-HUD project directory.');
const previous=resolve(process.argv[2]), current=fileURLToPath(new URL('..',import.meta.url));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const tool='tools/simulator-check.mjs',fixture='tests/fixtures/opengolfsim-example.json';
const files=[tool,fixture,...['ball-flight','course','real-course','richmond-data','short-game','weather','shot-controls','stroke-timing'].map(n=>'src/'+n+'.mjs')];
const sources={};for(const p of files){
 const a=readFileSync(join(previous,p)),b=readFileSync(join(current,p));
 assert(a.equals(b),p+' differs from archive');
 sources[p]={identical_bytes:a.length,sha256:digest(a)};
}
const outputs={};for(const surface of ['Fairway','Tee','Green','Rough','Bunker','Fringe']){
 const args=surface==='Fairway'?[]:['--surface',surface];
 const run=folder=>execFileSync(process.execPath,[join(folder,tool),...args],{cwd:folder});
 const a=run(previous),b=run(current);assert(a.equals(b),surface+' simulator stdout differs');
 outputs[surface]={identical_bytes:a.length,stdout_sha256:digest(a)};
}
const load=p=>import(pathToFileURL(join(p,'src/course.mjs')));
const [first,next]=await Promise.all([load(previous),load(current)]);
const courseShots={};
const dry={temperatureC:15,wetness:0,wind:[0,0]},rain={temperatureC:7,wetness:.85,wind:[4.2,-2.5]};
const inputs=[
 ['stock_drive','Driver',0,0,0,.98,{weather:dry}],
 ['wind_draw','Driver',0,0,.05,.93,{weather:rain,shapeBands:[-.70,-.60,-.35],heightBands:[.1,.15,.35]}],
 ['wind_fade','5 Iron',-5,179,-.075,.91,{weather:rain,shapeBands:[.18,.58,.72],spin:'topspin'}],
 ['checking_seven','7 Iron',4,224,-.025,.87,{weather:dry,spin:'backspin'}],
 ['wet_wedge','Wedge',0,319,.09,.55,{weather:rain,spin:'super-backspin'}],
 ['near_cup_putt','Putter',0,next.pin.z-.35,0,.12,{weather:dry}],
 ['breaking_putt','Putter',2.6,next.pin.z-4.8,-.5,.46,{weather:rain}]
];
for(const [label,name,x,z,angle,power,opts] of inputs){
 function run(api){
  const club=api.clubs.find(c=>c.name===name);
  const actual=name==='Putter'?api.putterForDistance(club,Math.hypot(x-api.pin.x,z-api.pin.z),30):club;
  return api.simulate({x,z},actual,angle,power,opts);
 }
 const a=run(first),b=run(next);
 const atext=JSON.stringify(a),btext=JSON.stringify(b);
 assert.equal(digest(atext),digest(btext),label+' trajectory differs');
 assert(a.samples.length>1);courseShots[label]={sha256:digest(atext),samples:a.samples.length,elapsed_s:a.elapsed,ending_status:a.status,terminal_lie:first.zone(a.end.x,a.end.z)};
}
const report={
 baseline:'Richmond_Tour_HUD_Source.zip / Richmond-Tour-HUD',
 runtime:'This independent comparison covers the portable Richmond course. The later private Mac working tree is a separate baseline.',
 node:process.version,assertion:'The original simulator and fixture, six complete fixture stdout byte streams, seven complete mapped-course shot results including all trajectory samples, and the enumerated solver/source files match the archived baseline.',
 modules_and_fixture:sources,simulator_stdout:outputs,full_trajectory_results:courseShots,
 reproduce:'Run node tools/compare-simulator.mjs <unpacked-archived-project-directory> inside richmond. Run node --test tests/placement.test.mjs to verify the golfer bridge.'
};
process.stdout.write(JSON.stringify(report,null,2)+'\n');
