// Compare saved OpenGolfSim Developer API result events with the local neutral-range solver.
import {readFileSync} from 'node:fs'
import {solveFlight} from '../src/ball-flight.mjs'

const choices=new Set(['Fairway','Green','Rough','Bunker','Fringe','Tee'])
const args=process.argv.slice(2)
const surfaceArg=args.indexOf('--surface')
const surface=surfaceArg<0?'Fairway':args[surfaceArg+1]
if(surfaceArg>=0)args.splice(surfaceArg,2)
if(!choices.has(surface))throw Error('Choose --surface Fairway, Green, Rough, Bunker, Fringe or Tee.')
const terrain={height:()=>0,normal:()=>[0,1,0],zone:()=>surface,pin:{x:500,z:1500},
 bounds:{minX:-1750,maxX:1750,minZ:-1750,maxZ:1750},wind:[0,0]}
const start={x:0,z:0},radians=Math.PI/180
function compare(event){
 if(event.type!=='result')throw Error('Expected a completed OpenGolfSim result event.')
 if(event.unit&&!['metric','imperial'].includes(event.unit))throw Error('Unknown shot speed unit.')
 const {shot,result}=event.data??{}
 if(!shot||!result)throw Error('The event needs both input shot and result fields.')
 for(const name of ['ballSpeed','verticalLaunchAngle','horizontalLaunchAngle','spinSpeed','spinAxis']){
  if(!Number.isFinite(shot[name]))throw Error('Invalid launch measurement '+name)
 }
 const launch={speedMps:shot.ballSpeed*(event.unit==='metric'?1:.44704),
  loftDeg:shot.verticalLaunchAngle,spinRpm:shot.spinSpeed,axisDeg:shot.spinAxis}
 const trial=solveFlight(terrain,start,{name:'Measured launch',speed:launch.speedMps,loft:launch.loftDeg,rpm:launch.spinRpm},
  shot.horizontalLaunchAngle*radians,1,{launch,weather:{temperatureC:15,wetness:0,wind:[0,0]}})
 const local={carry:trial.carry,height:trial.apex,roll:trial.roll,total:Math.hypot(trial.end.x,trial.end.z),lateral:trial.end.x}
 const metres={}
 for(const [name,value] of Object.entries(local)){
  if(!Number.isFinite(result[name])||!Number.isFinite(value))throw Error('Missing comparison metric '+name)
  const round=n=>Number(n.toFixed(2))
  metres[name]={reference:round(result[name]),local:round(value),difference:round(value-result[name])}
 }
 return {surface,launch,metres}
}
const defaultFile=new URL('../tests/fixtures/opengolfsim-example.json',import.meta.url)
for(const path of args.length?args:[defaultFile]){
 const input=readFileSync(path,'utf8').trim()
 let events
 try{const parsed=JSON.parse(input);events=Array.isArray(parsed)?parsed:[parsed]}
 catch{events=input.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))}
 for(const event of events)process.stdout.write(JSON.stringify(compare(event),null,2)+'\n')
}
