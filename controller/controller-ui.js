'use strict';
(() => {
 const P=window.PowerwaveInput,$=id=>document.getElementById(id);
 const input=new P.Input(),menu=new P.MenuNavigator(),prefix='ppg.powerwave.profile.v1/';
 const named={A:'A',B:'B',X:'X',Y:'Y',R:'R',ZL:'ZL',ZR:'ZR',Plus:'+',Up:'D-pad ↑',Down:'D-pad ↓',Left:'D-pad ←',Right:'D-pad →'};
 const axisText={LX:'left stick fully right',LY:'left stick fully down',RX:'right stick fully right',RY:'right stick fully down'};
 const known=Object.entries(named).map(([key,title])=>{const e=document.createElement('div');e.className='key';e.textContent=title;$('buttons').append(e);return {key,e};});
 let selected=null,selectedIndex=null,profile=null,cal=null,practice=null,calVerified=false;
 let history=[],ever=new Set(),ranges=[],runs=[],deviceList='',lastPaint=0,hangFocus=false,finishedLayout=null;
 let lastApiMessage='',discovered=[];
 function status(s){$('status').textContent=s;}
 function keyFor(pad){return prefix+P.signature(pad);}
 function getStored(pad){
   try{const p=JSON.parse(localStorage.getItem(keyFor(pad)));return p&&!P.validate(p,pad)?p:null;}catch{return null;}
 }
 function save(p) {
   profile=p;input.reset();menu.reset();
   try{localStorage.setItem(prefix+p.device,JSON.stringify(p));return true;}catch{return false;}
 }
 function archiveSession(){
   if(!selected)return;
   // Never mix evidence from two devices or from two separate connections in one report.
   history=[];ever=new Set();ranges=[];runs=[];calVerified=false;finishedLayout=null;
 }
 function selectedChanged(pad) {
   cancelFlow(false);archiveSession();selected=pad||null;
   profile=pad ? getStored(pad)||P.standard(pad) : null;
   if(profile && P.validate(profile,pad))profile=null;
   input.reset();menu.reset();
   if(pad){selectedIndex=pad.index;$('zone').value=(profile?.deadzone??.16)*100;}
   updateControls();
   status(pad ? (profile ? 'Move a stick or press a button to check the live mapping.' : 'This layout needs calibration before gameplay input can be read.') : 'Pair the controller and press a button while this page is focused.');
 }
 function updateControls(){
   const flow=!!(cal||practice), ready=!!(selected&&profile);
   $('calibrate').disabled=!selected||flow;$('practice').disabled=!ready||flow;$('device').disabled=flow||!selected;
   $('profile').disabled=!ready||flow;$('report').disabled=!selected||flow;$('zone').disabled=!selected||flow;
   $('importer').disabled=!selected||flow;$('zoneValue').textContent=$('zone').value+'%';
   $('layout').textContent=profile ? (profile.layout==='calibrated'?'Custom button mapping':'Standard position mapping') : (selected?'Custom mapping needed':'Waiting for input');
 }
 function showFlow(title) {
   $('task').hidden=false;$('taskTitle').textContent=title;$('task').focus({preventScroll:true});updateControls();
 }
 function finishFlow(message){
   $('task').hidden=true;$('skip').hidden=true;cal=null;practice=null;input.reset();menu.reset();updateControls();status(message);
 }
 function cancelFlow(announce=true) {
   if(cal||practice)finishFlow(announce?'Session cancelled. The saved mapping is unchanged.':'Session ended.');
 }
 $('device').onchange=()=>{const i=Number($('device').value);selectedChanged(discovered.find(p=>p.index===i));};
 $('zone').oninput=()=>{
   const v=Number($('zone').value)/100;
   if(profile&&!save({...profile,deadzone:v}))status('Setting active for this visit. Export the profile to keep it.');
   updateControls();
 };
 $('calibrate').onclick=()=>{if(!selected)return;input.reset();cal=new P.Calibration(selected,Number($('zone').value)/100);showFlow('Map the printed controls');};
 $('practice').onclick=()=>{if(!profile)return;practice=new P.Rehearsal();input.reset();showFlow('Shot control rehearsal');};
 $('skip').onclick=()=>cal?.skip();$('cancel').onclick=()=>cancelFlow();
 addEventListener('keydown',e=>{if(e.key==='Escape'&&(practice||cal)){e.preventDefault();cancelFlow();}else if(e.key.toLowerCase()==='s'&&cal&&cal.skip()){e.preventDefault();}});
 $('importer').onclick=()=>$('importFile').click();
 $('importFile').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f||!selected)return;
   try{
     if(f.size>65536)throw new Error('Choose a controller profile under 64 KB.');
     const pad=selected,p=JSON.parse(await f.text());
     if(!selected||selected.index!==pad.index||P.signature(selected)!==P.signature(pad))throw new Error('Controller changed. Load the profile again.');
     const err=P.validate(p,pad);if(err)throw new Error(err);
     const saved=save(p);$('zone').value=p.deadzone*100;updateControls();
     calVerified=false;finishedLayout=null;runs=[];history=[];ever.clear();
     status(saved?'Profile loaded and saved for this device.':'Profile loaded for this visit.');
   }catch(err){status('Could not load this profile. '+err.message);}
 };
 function download(name,data){
   const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 $('profile').onclick=()=>{if(profile)download('Powerwave_Profile.json',profile);};
 $('report').onclick=()=>{
   if(!selected)return;
   download('Powerwave_Input_Report.json',{
     version:1,capturedAt:new Date().toISOString(),source:'Browser Gamepad API observations. The page cannot authenticate physical hardware.',
     browser:navigator.userAgent,device:{id:selected.id,mapping:selected.mapping,buttons:selected.buttons.length,axes:selected.axes.length},
     calibrationCompletedHere:calVerified,layoutCalibratedHere:finishedLayout,activeProfile:profile,logicalButtonsObserved:[...ever],
     rawAxisRanges:ranges,buttonEdges:history,rehearsals:runs,
     scope:'Input wiring and edge timing only. The owner can confirm controller model and Bluetooth transport.'
   });
 };
 function resetFocus(){
   input.reset();menu.reset();practice?.resetTransient();hangFocus=true;
   if(cal)cancelFlow();
 }
 addEventListener('blur',resetFocus);document.addEventListener('visibilitychange',()=>{if(document.hidden)resetFocus();});
 addEventListener('gamepaddisconnected',e=>{if(e.gamepad.index===selectedIndex){selectedChanged(null);selectedIndex=null;}});
 addEventListener('storage',e=>{if(selected && e.key===keyFor(selected)&&!cal){
   const n=getStored(selected)||P.standard(selected);
   if(!n||P.validate(n,selected))return;
   if(practice)cancelFlow();profile=n;input.reset();calVerified=false;finishedLayout=null;history=[];runs=[];ever.clear();$('zone').value=n.deadzone*100;updateControls();
 }});
 function devices(){
   try{
     if(!navigator.getGamepads){lastApiMessage='Gamepad API unavailable here. Open this page on localhost using the included instructions.';return [];}
     const pads=Array.from(navigator.getGamepads()).filter(p=>p&&p.connected!==false);lastApiMessage='';return pads;
   }catch(e){lastApiMessage='Browser blocked controller access. Open this page directly on localhost.';return [];}
 }
 function setDeviceList(pads){
   discovered=pads;
   const list=pads.map(p=>p.index+':'+P.signature(p)).join('|');
   if(list===deviceList)return;
   deviceList=list;$('device').replaceChildren();
   for(const p of pads){const o=document.createElement('option');o.value=p.index;o.text=p.id+' · slot '+(p.index+1);$('device').append(o);}
   if(!pads.length){const o=document.createElement('option');o.text='No controller detected';$('device').append(o);}
   if(pads.some(p=>p.index===selectedIndex))$('device').value=String(selectedIndex);
 }
 function menuFocus(frame,now){
   // Keep calibration/rehearsal inputs confined to those modes. The game can share this policy.
   if(cal||practice)return;
   const direction=menu.tick(frame,now);
   const buttons=[...document.querySelectorAll('button')].filter(b=>!b.disabled && b.getClientRects().length);
   if(direction&&buttons.length){
     const i=buttons.indexOf(document.activeElement),forward=['Down','Right'].includes(direction);
     const next=i<0?(forward?0:buttons.length-1):(i+(forward?1:-1)+buttons.length)%buttons.length;
     buttons[next].focus();
   }
   if(frame.pressed.has('A') && buttons.includes(document.activeElement))document.activeElement.click();
 }
 function calibration(now,pad) {
   if(!cal)return;
   cal.tick(pad,now);
   if(cal.done){
     const mapped=cal.profile(), err=P.validate(mapped,pad);
     if(err){finishFlow('Calibration incomplete. '+err);return;}
     const stored=save(mapped);calVerified=true;finishedLayout=mapped;history=[];ever.clear();runs=[];
     finishFlow(stored?'Calibration saved for this controller. Try a shot rehearsal.':'Mapping active for this visit. Export the profile to keep it.');return;
   }
   const title=cal.key;
   $('count').textContent=Math.min(cal.position+1,P.steps.length)+' / '+P.steps.length;
   const say=cal.state==='neutral'?'Set the controller down briefly with all controls released.':
     cal.state==='release'?'Release the control and centre both sticks.':
     axisText[title]?'Push the '+axisText[title]+' and hold briefly.':'Press and briefly hold '+named[title]+' on your controller.';
   const phrase=say+(cal.message?' '+cal.message:'');
   if($('instruction').textContent!==phrase)$('instruction').textContent=phrase;
   $('skip').hidden=cal.state!=='capture'||!P.optional.has(title);
 }
 function paint(f,raw){
   $('connected').textContent=selected?'Connected · slot '+(selected.index+1):'Waiting for a controller';
   for(const {key,e} of known)e.classList.toggle('down',f.held.has(key));
   $('seen').textContent=ever.size+' / '+known.length+' buttons observed';
   for(const [k,l] of [['left','L'],['right','R']]){
     const x=f.axes[l+'X'],y=f.axes[l+'Y'];$(k+'Dot').style.transform='translate('+x*19+'px,'+y*19+'px)';$(k+'Reading').textContent=x.toFixed(2)+', '+y.toFixed(2);
   }
   if(raw)$('raw').textContent='Buttons  '+raw.buttons.map((v,i)=>i+'='+v.toFixed(2)).join('  ')+'\nAxes     '+raw.axes.map((v,i)=>i+'='+v.toFixed(2)).join('  ');
   else $('raw').textContent='Waiting for a controller';
 }
 function loop(now) {
   const pads=devices();setDeviceList(pads);
   let pad=pads.find(p=>p.index===selectedIndex)||pads[0]||null;
   if((!!pad)!==(!!selected)|| (pad&&selected&&(pad.index!==selected.index || P.signature(pad)!==P.signature(selected))))selectedChanged(pad);
   selected=pad;
   if(pad)$('device').value=String(pad.index);
   if(lastApiMessage)status(lastApiMessage);
   const active=!document.hidden && document.hasFocus();
   if(hangFocus && active)hangFocus=false;
   const raw=pad?P.snapshot(pad):null;
   const f=input.sample(pad,profile,{active:active&&!hangFocus&&!cal});
   if(active&&raw){
     raw.axes.forEach((v,i)=>{if(!ranges[i])ranges[i]={axis:i,min:v,max:v};ranges[i].min=Math.min(ranges[i].min,v);ranges[i].max=Math.max(ranges[i].max,v);});
     for(const key of f.pressed){ever.add(key);history.push({ms:Math.round(now),key,type:'down'});}
     for(const key of f.released)history.push({ms:Math.round(now),key,type:'up'});
     if(history.length>500)history.splice(0,history.length-500);
     if(cal)calibration(now,pad);
     else if(practice){
       practice.tick(f,now);
       if(practice.step){
         if($('instruction').textContent!==practice.step.label+'.')$('instruction').textContent=practice.step.label+'.';$('count').textContent=(practice.position+1)+' / '+P.rehearsals.length;
       }else{
         runs.push({completedAt:new Date().toISOString(),steps:practice.results});
         finishFlow('All 12 rehearsal steps completed. Save the test report for Claude.');
       }
     }else menuFocus(f,now);
   }
   if(now-lastPaint>65){paint(f,raw);lastPaint=now;}
   requestAnimationFrame(loop);
 }
 updateControls();requestAnimationFrame(loop);
})();
