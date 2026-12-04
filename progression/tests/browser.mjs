import {openCareer} from '../storage.mjs';
import {mountClubhouse} from '../clubhouse.mjs';

const report=document.getElementById('report'),launch=document.getElementById('launch'),host=document.getElementById('host');
window.qa = {openCareer,mountClubhouse,launch,host};
const test=(ok,msg)=>{if(!ok) throw new Error(msg);};
const shot=(status='Holed',lie='Green',weather={})=>({status,lie,club:'Putter',...weather});
async function run() {
  const name='ppg-qa-'+crypto.randomUUID(),a=await openCareer({name}),b=await openCareer({name});
  let c;
  const checks=[];
  try {
    const start=await a.start({id:'hole-1'});
    const finishes=await Promise.all([a.shot(start.id,1,shot()),b.shot(start.id,1,shot())]);
    test(finishes.filter(x=>x.credited).length===1,'Committed same-round reward twice');
    test((await b.profile()).bp===110,'Same-round balance');checks.push('Two IDB connections settle one racing cup entry once.');
    const upgrades=await Promise.all([a.shop({kind:'upgrade',clubId:'driver',fromTier:0}),b.shop({kind:'upgrade',clubId:'driver',fromTier:0})]);
    test(upgrades.filter(x=>x.changed).length===1,'Double upgrade');
    test((await a.profile()).seedMoney===35,'Expected single purchase');checks.push('Concurrent upgrade spends once.');
    const attempts=await Promise.all(['daily-a','daily-b'].map(id=>a.start({id,mode:'daily',started:Date.UTC(2026,11,3)})));
    const daily=await Promise.all(attempts.map((r,i)=>(i?a:b).shot(r.id,1,shot('Holed','Green',r.daily.conditions))));
    test(daily.reduce((n,r)=>n+r.credited.bonusBP,0)===30,'Daily bonus duplicated');
    test((await a.dailyBoard(attempts[0].daily.key)).attempts===2,'Missing daily attempt');checks.push('Two daily rounds update the same leaderboard and bonus atomically.');
    let dbError=false;
    try {await a.shot('hole-1',1,shot('Stopped','Fairway'));}catch{dbError=true;}
    test(dbError && (await b.round('hole-1')).receipt.strokes===1,'Rollback lost receipt');checks.push('A conflicting stroke aborts the entire transaction.');
    a.close();b.close();c=await openCareer({name});
    test((await c.profile()).bag.driver.tier===1,'Reopened purchase lost');checks.push('Profile, receipt and upgraded club survive closing and reopening IndexedDB.');
    let observed=null;
    const club=mountClubhouse(host,{career:c,onEquip:(p,ch)=>{observed=ch;}});
    launch.hidden=false;launch.onclick=()=>club.open();launch.focus();await club.open();
    test(host.contains(document.activeElement),'Initial focus escaped overlay');
    const press=(idx,down)=>{const buttons=Array.from({length:16},()=>({pressed:false}));if(down) buttons[idx].pressed=true;return {buttons,axes:[0,0]};};
    club.gamepad(press(1,false),0);const before=document.activeElement.dataset.key;
    club.gamepad(press(13,true),10);test(document.activeElement.dataset.key!==before,'Down did not move focus');
    club.gamepad(press(13,false),30);club.gamepad(press(1,true),60);club.gamepad(press(1,false),90);
    test(host.querySelector('h4')?.textContent==='Founding Buds','Face A did not open wardrobe');
    const until=async match=>{for(let i=0;i<100;i++){if(match())return;await new Promise(r=>setTimeout(r,10));}throw new Error('Timed out waiting for UI state');};
    host.querySelector('[data-key="item-founding-buds"]').click();
    await until(()=>host.querySelector('[data-key="item-founding-buds"]').textContent==='Equip');
    host.querySelector('[data-key="item-founding-buds"]').click();
    await until(()=>host.querySelector('[data-key="item-founding-buds"]').textContent==='Remove');
    test(observed?.action==='wear' && (await c.profile()).worn.hat==='founding-buds','Wardrobe hook lost equip');
    club.gamepad(press(0,true),120);test(host.hidden && document.activeElement===launch,'Back/focus restore failed');
    checks.push('Virtual Powerwave buttons navigate the menu. Actual buy, equip and return-focus paths pass.');
    const reopening=club.open();
    test(!host.querySelector('[data-key="item-founding-buds"]'),'Stale balance-backed controls appeared during fresh profile read');
    await reopening;host.querySelector('[data-key="tab-bag"]').click();
    checks.push('Reopened menu clears stale purchase controls before presenting the fresh balance.');
    test(document.body.scrollWidth<=window.innerWidth+1,'Overlay exceeded viewport width');checks.push('Clubhouse fits the browser viewport.');
    return {name,db:c,club,checks};
  } catch(e) {a.close();b.close();c?.close();throw e;}
}
if(!location.search.includes('client')) {
 run().then(result=>{
   report.textContent=result.checks.join('\n');report.hidden=true;launch.style.visibility='hidden';window.qaResult={passed:true,checks:result.checks};
   window.cleanupTest=()=>{report.hidden=false;launch.style.visibility='';result.club.close();result.db.close();indexedDB.deleteDatabase(result.name);};
 }).catch(e=>{report.textContent=e.stack;window.qaResult={passed:false,error:e.message};});
}
