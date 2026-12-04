import {estateWardrobe} from '../estate/wardrobe.mjs'
import {createSwingSampler} from '../animation/boofio-swing.mjs'
import {loadGolfActor} from './skinned-glb.mjs'
import {makePracticeGround,groundY,cameraMatrix} from './practice-ground.mjs'
const $=id=>document.getElementById(id)
const canvas=$('course'),status=$('status')
const clubNames={driver:'High Driver',iron:'Pineapple Express 5 Iron',wedge:'Kief Catcher wedge',putter:'Pre-Roll putter'}
const finishNames={seed:'Seed',sprout:'Sprout',flower:'Flower','acapulco-gold':'Acapulco Gold','diamond-dust':'Diamond Dust'}
const views=['Three-quarter','Down the line','Face on','Grip close-up']
let type='driver',finish='acapulco-gold',outfit='default',view=0,phase=0,elapsed=0,playing=false,dragged=false,shotNumber=0,time=0
let voice=null,audioEvents=0
const sounds={},soundFiles={driver:"driver_crack",iron:"iron_snap",wedge:"iron_snap",putter:"putter_contact",air:"swing_air"}
function unlockAudio(){
 try{voice??=new AudioContext();if(voice.state==="suspended")voice.resume().catch(()=>{});
 for(const id of Object.values(soundFiles)){if(sounds[id])continue;sounds[id]=fetch(new URL("audio/"+id+".wav",import.meta.url)).then(r=>r.arrayBuffer()).then(b=>voice.decodeAudioData(b)).catch(()=>null)}
 }catch{/* The range remains usable on browsers with audio disabled. */}
}
async function cue(id,volume){
 const token=shotNumber,b=await sounds[soundFiles[id]];if(!b||!voice||token!==shotNumber||!playing)return;
 const src=voice.createBufferSource(),gain=voice.createGain();src.buffer=b;gain.gain.value=volume;src.connect(gain).connect(voice.destination);src.start()
}
let renderDriver,stage,sample,pose,needsPose=true,needsDraw=true,dprLimit=1.5,lastDraw=-1,tickHandle,lastFrame
const query=new URLSearchParams(location.search)
const manual=query.get('capture')==='1'
const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:manual})
const file=name=>new URL('../'+name,import.meta.url)
const readJSON=async path=>{let r=await fetch(file(path));if(!r.ok)throw Error('Missing '+path);return r.json()}
const clubFile=(t,f)=>file('animation/clubs/'+t+'_'+f+'.glb')
function setPhase(value){phase=Math.max(0,Math.min(1,value));needsPose=true;needsDraw=true;$('scrub').value=Math.round(phase*1000);$('percent').textContent=Math.round(phase*100)+'%'}
function changeView(v){view=(v+4)%4;$('views').textContent=views[view];$('cameraChoice').selectedIndex=view;needsDraw=true}
function stopAt(value){playing=false;dragged=true;setPhase(value);elapsed=value*(pose?.duration??1)}
function shoot(){if(!sample)return;unlockAudio();playing=true;dragged=false;elapsed=0;audioEvents=0;shotNumber++;setPhase(0)}
let kitIntent=0
async function equip(t,f){
 if(!(t in clubNames&&f in finishNames))throw Error('Unknown equipment.')
 const id=++kitIntent
 if(t!==type||f!==finish||!renderDriver){const ok=await renderDriver.setClub(clubFile(t,f));if(!ok||id!==kitIntent)return}
 type=t;finish=f;$('clubTitle').textContent=clubNames[type];$('finish').textContent=finishNames[finish];$('clubChoice').value=type;$('finishChoice').value=finish
 stopAt(0);dragged=false
}
async function equipOutfit(id){
 const choices=['default','founding_buds','purple_haze','acapulco_gold']
 if(!choices.includes(id))throw Error('Unknown outfit.')
 if(id===outfit)return
 outfit=id;$('outfitChoice').value=id;needsDraw=true;frame()
}
function stageCamera(){
 const aspect=canvas.width/canvas.height,portrait=aspect<1,zoom=portrait?1.32:1;
 let eye,target,fov
 if(view===0){eye=[-2.32,1.15,2.68];target=[.14,.70,.14];fov=32.5}
 if(view===1){eye=[-3.72,1.24,.36];target=[.90,.65,.31];fov=34}
 if(view===2){eye=[.29,1.05,3.15];target=[.06,.70,.04];fov=34}
 if(view===3){eye=[-1.18,1.02,1.54];target=[.02,.62,.28];fov=29.5}
 return {eye,cam:cameraMatrix(eye,target,aspect,fov*zoom),aspect}
}
function ballPosition(){
 const b=pose.ball.slice();if(shotNumber===0||dragged)return b
 const t=Math.max(0,elapsed-pose.duration*pose.impactPhase);if(!t)return b;
 if(type==='putter'){const u=Math.min(t/2.05,1);b[0]+=5.1*(1-(1-u)**2);b[2]-=.06*Math.sin(u*Math.PI);b[1]=groundY(b[0],b[2])+.02135;return b}
 const distance={driver:73,iron:48,wedge:20}[type],peak={driver:10,iron:8,wedge:5.4}[type],span={driver:2.8,iron:2.35,wedge:1.65}[type]
 const u=Math.min(1,t/span);b[0]+=distance*u;b[2]+=1.13*u*u;const after=Math.max(0,t-span);b[0]+=Math.min(2.7,after*2.1)
 b[1]=groundY(b[0],b[2])+.02135+4*peak*u*(1-u)+(after>0?.28*Math.exp(-after*5)*Math.abs(Math.sin(after*12)):0);return b
}
function frame(){
 if(!renderDriver||!stage||!sample)return
 const dpi=Math.min(dprLimit,devicePixelRatio||1),w=Math.max(1,Math.round(canvas.clientWidth*dpi)),h=Math.max(1,Math.round(canvas.clientHeight*dpi))
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;needsDraw=true}
 if(!needsDraw&&!needsPose)return
 if(needsPose||!pose){pose=sample(type,phase);needsPose=false}
 const {eye,cam,aspect}=stageCamera(),ball=ballPosition()
 stage({cam,eye,aspect,ball,clock:time,putt:type==='putter'})
 const item=outfit.replaceAll('_','-')
 const wardrobe=estateWardrobe(outfit==='founding_buds'?{hat:item}:{outerwear:item}).factors
 renderDriver.draw({vp:cam.vp,eye,joints:pose.joints,detailState:{clip:phase>0?'Swing_'+type:'Idle',phase,time},club:pose.club,wardrobe});needsDraw=false
}
function loop(now){
 if(lastFrame===undefined)lastFrame=now
 const dt=Math.min(.1,(now-lastFrame)/1000);lastFrame=now;time+=dt
 if(playing&&pose){elapsed+=dt;setPhase(elapsed/pose.duration);
 if(audioEvents===0&&elapsed>=pose.duration*pose.impactPhase-.14){audioEvents=1;if(type!=="putter")cue("air",.2)}
 if(audioEvents===1&&elapsed>=pose.duration*pose.impactPhase){audioEvents=2;cue(type,type==="putter"?.45:type==="wedge"?.5:.60)}if(elapsed>pose.duration+2.7){playing=false;needsDraw=true}}
 if(now-lastDraw>150&&!document.hidden){needsDraw=true;lastDraw=now}
 gamepad();frame();tickHandle=requestAnimationFrame(loop)
}
let padOld=[],padId=null
function gamepad(){
 let pad;try{pad=Array.from(navigator.getGamepads?.()||[]).find(x=>x?.connected&&x.mapping==='standard')}catch{return}
 if(!pad){padOld=[];padId=null;return}
 const vals=pad.buttons.map(b=>b.pressed),pressed=i=>vals[i]&&!padOld[i]
 if(pad.id===padId){if(pressed(1))shoot();if(pressed(3))changeView(view+1)}
 padId=pad.id;padOld=vals
}
function setMenu(up){$('menu').hidden=!up;$('settings').setAttribute('aria-expanded',String(up));if(up)$('clubChoice').focus();else $('settings').focus()}
$('swing').onclick=shoot;$('views').onclick=()=>changeView(view+1);$('settings').onclick=()=>setMenu($('menu').hidden);$('close').onclick=()=>setMenu(false)
$('address').onclick=()=>stopAt(0);$('impact').onclick=()=>stopAt(pose?.impactPhase??.68);$('finishBtn').onclick=()=>stopAt(1)
$('scrub').oninput=e=>stopAt(+e.target.value/1000);$('cameraChoice').onchange=e=>changeView(e.target.selectedIndex)
async function fromSelect(){try{await equip($('clubChoice').value,$('finishChoice').value);frame()}catch(e){fail(e)}}
$('outfitChoice').onchange=e=>equipOutfit(e.target.value).catch(fail);
$('clubChoice').onchange=fromSelect;$('finishChoice').onchange=fromSelect
addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('menu').hidden){setMenu(false);return}
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches('select,input,button'))return
 if(e.code==='Space'){e.preventDefault();if(!e.repeat)shoot()}
 if(e.key.toLowerCase()==='c'&&!e.repeat)changeView(view+1)
 if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();stopAt(phase+(e.key==='ArrowRight'?1:-1)/100)}
})
canvas.addEventListener('pointerdown',()=>{if(!$('menu').hidden)setMenu(false);document.activeElement.blur()})
const fail=e=>{status.textContent='Swing range could not open. '+e.message;console.error(e);window.rangeError=String(e)}
async function start(){
 if(!gl)throw Error('This browser needs WebGL 2.')
 const [skel,clubs,ground,hero]=await Promise.all([readJSON('characters/boofio/skeleton.json'),readJSON('animation/clubs/catalogue.json'),makePracticeGround(gl),loadGolfActor(gl,file('characters/boofie-estate/Boofie_Estate_Golfer.glb'),clubFile(type,finish))])
 sample=createSwingSampler(skel,clubs);renderDriver=hero;stage=ground;status.textContent='';frame()
 window.swingRange={
  get diagnostics(){return {...hero.diagnostics,type,finish,outfit,view:views[view],phase,shotNumber,playing,webglError:gl.getError(),dimensions:[canvas.width,canvas.height]}},
  async setup(t,f,which,kit='default'){await equip(t,f);await equipOutfit(kit);changeView(which);frame()},
  seek(p){stopAt(p);frame()},
  take(seconds){shotNumber=1;dragged=false;elapsed=seconds;setPhase(seconds/pose.duration);time=seconds;frame()},
  get timing(){return {duration:pose.duration,impact:pose.impactPhase}},
  draw(){needsDraw=true;frame()}
 }
 if(!manual)tickHandle=requestAnimationFrame(loop)
}
start().catch(fail)
