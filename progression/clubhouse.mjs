import {ATTRIBUTES,CLUBS,FAMILIES,FINISHES,WARDROBE,clubCard,courseDay,dailyGrind,getLevel,playerRatings} from './catalogue.mjs';

function node(tag,text,className) {
  const el=document.createElement(tag);
  if(text!==undefined) el.textContent=text;
  if(className) el.className=className;
  return el;
}
export function mountClubhouse(host,{career,onEquip,onClose,onDaily,artBase='./art/'}={}) {
  if(!host || !career) throw new TypeError('Mount into an empty element and supply the opened career store');
  host.hidden=true; host.classList.add('ppg-career');
  const panel=node('section',undefined,'ppg-career__panel');
  panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.setAttribute('aria-label','Bud Club');
  const top=node('header'), topLine=node('div',undefined,'ppg-career__topline');
  const title=node('h2','Bud Club');topLine.append(title);
  const tabs=node('nav',undefined,'ppg-career__tabs');tabs.setAttribute('aria-label','Clubhouse sections');
  const body=node('div',undefined,'ppg-career__body');const wallet=node('div',undefined,'ppg-career__wallet');
  const status=node('p','', 'ppg-career__status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  top.append(topLine,wallet,tabs); panel.append(top,body,status);host.replaceChildren(panel);
  let profile,board,active='bag',clubId='driver',busy=false,requestVersion=0,restoreTarget;
  let previousPad=null,repeatAt=0,viewGeneration=0;
  let dailySeen,lastDailyStart;
  function tell(detail) {
    if (!document.hidden) host.dispatchEvent(new CustomEvent('ppg:ash-career',{bubbles:true,detail}));
  }
  function firstDailyVisit(day) {
    if (dailySeen===day) return false;
    dailySeen=day;
    // Persist the course day across menu visits and reloads; private browsing can disallow storage.
    try {
      const key='ppg-ash-daily-screen-v1';
      if (globalThis.localStorage?.getItem(key)===day) return false;
      globalThis.localStorage?.setItem(key,day);
    } catch {}
    return true;
  }
  const tabLabels={bag:'The Stash',wardrobe:'High Street',daily:'Daily Grind',player:'Boofio'};
  function button(text,act,key,{selected=false,disabled=false,tone=''}={}) {
    const b=node('button',text,tone);b.type='button';b.dataset.key=key;
    if(selected) b.setAttribute('aria-pressed','true');
    b.disabled=disabled;b.addEventListener('click',()=>{ if(!busy) act(); });return b;
  }
  function close() {
    viewGeneration++;requestVersion++;host.hidden=true;previousPad=null;
    if(restoreTarget?.isConnected && !restoreTarget.closest('[hidden]'))restoreTarget.focus();
  }
  function goBack() {close();onClose?.();}
  topLine.append(button('Back  B',goBack,'back',{tone:'ppg-career__back'}));
  function setStatus(text) {status.textContent=text;}
  function focusKey(key) {
    const choices=[...panel.querySelectorAll('button:not(:disabled)')];
    const next=choices.find(b=>b.dataset.key===key) ?? choices.find(b=>b.dataset.key==='tab-'+active) ?? choices[0];
    next?.focus({preventScroll:true});next?.scrollIntoView({block:'nearest'});
  }
  function row(label,value) {
    const section=node('div',undefined,'ppg-career__row');section.append(node('span',label),node('strong',value));return section;
  }
  function stats(ratings) {
    const grid=node('div',undefined,'ppg-career__ratings');
    for(const name of ATTRIBUTES) {
      const line=node('div');const bar=node('meter');bar.min=0;bar.max=100;bar.value=ratings[name];bar.setAttribute('aria-label',name);
      line.append(node('span',name),bar,node('b',String(ratings[name])));grid.append(line);
    }
    return grid;
  }
  async function act(command,message,selection) {
    busy=true;
    const generation=viewGeneration;
    try {
      const out=await career.shop(command);profile=out.profile;
      let visualError;
      if(out.changed && selection) {
        try { await onEquip?.(profile,selection); } catch(error) { visualError=error; }
      }
      if(!host.hidden) {
        draw();
        setStatus(visualError?'Saved. Could not refresh the golfer: '+visualError.message:out.changed?message:'Already applied.');
        if(out.changed && !visualError && generation===viewGeneration) {
          const finish=command.kind==='upgrade' ? FINISHES[profile.bag[command.clubId].tier].id : undefined;
          const firstCap=command.kind==='buy' && command.item==='founding-buds' &&
            profile.owned.filter(id=>WARDROBE[id]?.slot==='hat').length===1;
          tell({kind:'career.shop',committed:true,action:command.kind,clubId:command.clubId,
            family:command.family,item:command.item,finish,firstCap});
        }
      }
    } catch(err) {if(!host.hidden)setStatus(err.message);}
    finally {busy=false;}
  }
  function illustration(filename,alt) {
    const im=node('img');
    im.src=new URL(filename,new URL(artBase,import.meta.url)).href;
    im.alt=alt;im.decoding='async';im.addEventListener('error',()=>im.remove(),{once:true});
    return im;
  }
  function drawBag() {
    const pick=node('div',undefined,'ppg-career__choices');
    for(const [id,c] of Object.entries(CLUBS)) pick.append(button(c.hostName,()=>{clubId=id;draw();setStatus('');},'club-'+id,{selected:id===clubId}));
    const card=clubCard(profile,clubId),model=profile.bag[clubId];
    const hero=node('div',undefined,'ppg-career__gear');
    const details=node('div');details.append(node('h3',card.name),node('strong',card.finish));
    hero.append(details);
    if(card.modelFile)hero.append(illustration(card.modelFile.split('/').pop().replace('.glb','.webp'),card.finish+' '+card.name));
    body.append(pick,hero,stats(card.stats));
    const label=node('h4','Set family'),families=node('div',undefined,'ppg-career__choices');
    for(const [family,info] of Object.entries(FAMILIES)) {
      families.append(button(info.name,()=>act({kind:'family',clubId,family},info.name+' equipped.',{action:'family',clubId}),
        'family-'+family,{selected:model.family===family}));
    }
    body.append(label,families);
    if(card.nextUpgrade) {
      const fromTier=model.tier, next=card.nextUpgrade;
      body.append(button('Upgrade to '+next.name+'  ·  '+next.cost+' Seed Money',()=>act({kind:'upgrade',clubId,fromTier},
        next.name+' equipped on '+card.name+'.',{action:'upgrade',clubId}),'upgrade',
        {disabled:profile.seedMoney<next.cost,tone:'ppg-career__primary'}));
      if(profile.seedMoney<next.cost)body.append(node('p','Earn '+(next.cost-profile.seedMoney)+' more Seed Money to upgrade.','ppg-career__hint'));
    } else body.append(node('p','Diamond Dust is the final finish.','ppg-career__hint'));
  }
  function drawWardrobe() {
    for(const [item,piece] of Object.entries(WARDROBE)) {
      const own=profile.owned.includes(item),equipped=profile.worn[piece.slot]===item;
      const tile=node('div',undefined,'ppg-career__item');
      const caption=node('div');caption.append(node('h4',piece.name),node('small',piece.slot==='hat'?'Cap':'Jacket'));
      let choice;
      if(equipped) choice=button('Remove',()=>act({kind:'wear',slot:piece.slot,item:null},piece.name+' removed.',
        {action:'wear',item:null,slot:piece.slot}),'item-'+item);
      else if(own) choice=button('Equip',()=>act({kind:'wear',slot:piece.slot,item},piece.name+' equipped.',
        {action:'wear',item,slot:piece.slot}),'item-'+item);
      else choice=button('Buy  ·  '+piece.cost+' Seed Money',()=>act({kind:'buy',item},piece.name+' added to your wardrobe.'),
        'item-'+item,{disabled:profile.seedMoney<piece.cost});
      tile.append(illustration(item+'.webp',piece.name),caption,choice);body.append(tile);
    }
  }
  function drawDaily() {
    const daily=dailyGrind(courseDay());
    body.append(node('h3',daily.goal.label),node('p','Richmond Park  ·  Prince’s 8th  ·  Par 4','ppg-career__hint'),
      row('Course day',daily.day),row('Daily bonus','30 BP  +  20 Seed Money'),
      row('Best hole',board?.bestStrokes ? String(board.bestStrokes)+' strokes':'No completed score'),
      row('Bonus status',board?.bonusRoundId?'Earned':'Available'));
    if(onDaily) body.append(button('Play Daily Grind',async()=>{
      busy=true;
      const priorAttempts=Math.max(board?.attempts ?? 0,lastDailyStart===daily.day ? 1 : 0);
      try {
        await onDaily(daily);lastDailyStart=daily.day;close();
        if(priorAttempts>0)tell({kind:'career.dailyRetry',priorAttempts,day:daily.day});
      } catch(err) {setStatus(err.message);} finally {busy=false;}
    },'start-daily',{tone:'ppg-career__primary'}));
    if(!document.hidden && firstDailyVisit(daily.day))tell({kind:'career.dailyVisit',firstVisit:true,day:daily.day});
  }
  function draw() {
    if(host.hidden || !profile)return;
    const key=document.activeElement?.dataset?.key;
    const level=getLevel(profile.bp);
    wallet.replaceChildren(node('span','Lv. '+level.level),node('span',profile.bp+' BP'),node('span',profile.seedMoney+' Seed Money'));
    tabs.replaceChildren();body.replaceChildren();
    for(const [k,name] of Object.entries(tabLabels)) tabs.append(button(name,()=>{
      active=k;setStatus('');
      if(k==='daily') {void refresh();}else draw();
    },'tab-'+k,{selected:active===k}));
    if(active==='bag')drawBag();
    if(active==='wardrobe')drawWardrobe();
    if(active==='daily')drawDaily();
    if(active==='player')body.append(row('Boofio','Level '+level.level),stats(playerRatings(profile)),
      row('Completed holes',String(profile.holes)),row('Next level',(level.nextBP-profile.bp)+' BP'));
    if(key)focusKey(key);
  }
  async function refresh() {
    const v=++requestVersion;
    try {
      const day=dailyGrind(courseDay());
      const [p,d]=await Promise.all([career.profile(),career.dailyBoard(day.key)]);
      if(v!==requestVersion || host.hidden) return;
      profile=p;board=d;draw();
    } catch(err){if(v===requestVersion)setStatus(err.message);}
  }
  async function open() {
    if(host.hidden) {
      restoreTarget=document.activeElement;
      // A result may have earned currency since the last visit. Only offer actions against the fresh balance.
      profile=undefined;board=undefined;
      wallet.replaceChildren();tabs.replaceChildren();body.replaceChildren();
    }
    host.hidden=false;previousPad=null;setStatus('');
    await refresh();
    if(!host.hidden)focusKey('tab-'+active);
  }
  function move(step) {
    const choices=[...panel.querySelectorAll('button:not(:disabled)')];
    if(!choices.length)return;
    const i=choices.indexOf(document.activeElement), next=choices[(i+step+choices.length)%choices.length];
    next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'});
  }
  const onKey=event=>{
    if(host.hidden)return;
    if(event.key==='Tab') {event.preventDefault();event.stopPropagation();move(event.shiftKey?-1:1);return;}
    if(event.key==='Escape') {event.preventDefault();event.stopPropagation();goBack();return;}
    if(['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].includes(event.key)){
      event.preventDefault();event.stopPropagation();move(['ArrowDown','ArrowRight'].includes(event.key)?1:-1);
    }
  };
  panel.addEventListener('keydown',onKey);
  function gamepad(pad, now=performance.now()) {
    if(host.hidden)return false;
    if(!pad){previousPad=null;return true;}
    const pressed=i=>Boolean(pad.buttons?.[i]?.pressed);
    const axes=pad.axes??[];
    const next={a:pressed(1),b:pressed(0),
      step:pressed(13)||pressed(15)||axes[1]>.55||axes[0]>.55 ? 1 :
        pressed(12)||pressed(14)||axes[1]<-.55||axes[0]<-.55 ? -1:0};
    if(previousPad) {
      if(next.b && !previousPad.b)goBack();
      else if(next.a && !previousPad.a && !busy && panel.contains(document.activeElement))document.activeElement.click();
      else if(next.step && (previousPad.step!==next.step || now>=repeatAt)) {
        move(next.step);repeatAt=now+(previousPad.step===next.step?175:400);
      }
    }
    previousPad=next;return true;
  }
  return {open,close,refresh,gamepad,get isOpen(){return !host.hidden;}};
}
