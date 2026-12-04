import {createEstateScore} from './score.mjs'

const doc=globalThis.document
if(doc)install(doc,globalThis)

function install(doc,platform) {
  const score=createEstateScore(platform),get=id=>doc.getElementById(id)
  const pause=get('pause-layer'),career=get('bud-club'),card=get('round-result')
  const replay=get('rival-replay-overlay'),club=get('rival-replay-club'),lie=get('lie'),master=get('sound')
  let course='fairway',lastMaster,volume=.75

  function sync() {
    if(doc.hidden)return
    const muted=master?.getAttribute('aria-pressed')==='false'
    if(muted!==lastMaster){score.setMuted(muted);lastMaster=muted}
    if(replay&&!replay.hidden){
      score.setScene(club?.textContent?.toLowerCase().includes('putter')?'green':'fairway',true)
      return
    }
    if(pause?.open||(career&&!career.hidden)||(card&&!card.hidden)){
      score.setScene('menu');return
    }
    const surface=lie?.textContent.trim().toUpperCase()
    // The ball keeps its shot's musical setting in flight. Change when the ground lie is displayed.
    if(surface==='GREEN')course='green'
    else if(['TEE','FAIRWAY','FRINGE','ROUGH','HEAVY ROUGH','BUNKER','WATER'].includes(surface))course='fairway'
    score.setScene(course)
  }
  function gesture(ev){
    if(!ev.isTrusted)return
    sync();void score.unlock()
  }
  for(const type of ['pointerdown','keydown','click','touchend'])doc.addEventListener(type,gesture,{passive:true})
  platform.addEventListener('gamepadconnected',gesture)
  doc.addEventListener('ppg:ash-voice',e=>score.setSpeech(e.detail?.token,e.detail?.audible))
  function visibility(){score.setVisible(!doc.hidden);if(!doc.hidden)sync()}
  doc.addEventListener('visibilitychange',visibility)
  platform.addEventListener('pagehide',()=>score.setVisible(false))
  platform.addEventListener('pageshow',visibility)
  // The HUD text helper only edits the lie node when it changes. Observe that node and the
  // existing controls directly instead of traversing the animated HUD on each animation frame.
  const observer=new platform.MutationObserver(sync)
  for(const elem of [pause,career,card,replay,master])if(elem)observer.observe(elem,{attributes:true,attributeFilter:['hidden','open','aria-pressed']})
  for(const elem of [lie,club])if(elem)observer.observe(elem,{subtree:true,characterData:true,childList:true})
  try{
    const saved=platform.localStorage?.getItem('ppg.estate.music.volume')
    if(saved!=null&&Number.isFinite(+saved))volume=Math.max(0,Math.min(1,+saved))
  }catch{}
  score.setVolume(volume)
  const audioRow=get('ash-voice-mode')?.closest('.round-actions')
  if(audioRow){
    const row=doc.createElement('div');row.className='round-actions'
    const label=doc.createElement('label');label.htmlFor='estate-music-volume';label.textContent='Music volume'
    const input=doc.createElement('input');input.type='range';input.id=label.htmlFor
    input.min=0;input.max=100;input.step=5;input.value=Math.round(volume*100)
    input.setAttribute('aria-valuetext',input.value+'%')
    input.addEventListener('input',()=>{
      const value=Number(input.value)/100;score.setVolume(value)
      input.setAttribute('aria-valuetext',input.value+'%')
      try{platform.localStorage?.setItem('ppg.estate.music.volume',String(value))}catch{}
    })
    row.append(label,input);audioRow.before(row)
    const credits=doc.createElement('details');credits.id='estate-music-credits';credits.className='sources'
    const title=doc.createElement('summary');title.textContent='Music credits';credits.append(title)
    function credit(song,artist,source,license,url,edit) {
      const p=doc.createElement('p'),a=doc.createElement('a'),l=doc.createElement('a')
      a.href=source;a.textContent=song;l.href=url;l.textContent=license
      for(const link of [a,l]){link.target='_blank';link.rel='noopener noreferrer'}
      p.append(a,' by '+artist+' · ',l,'. '+edit);credits.append(p)
    }
    const cc0='https://creativecommons.org/publicdomain/zero/1.0/'
    credit('Catchy Swing','Doge','https://opengameart.org/content/catchy-swing','CC0 1.0',cc0,'Loop mastered for the menus.')
    credit('Buy Something!','Cleyton Kauffman','https://opengameart.org/content/shop-theme','CC0 1.0',cc0,'Loop mastered for the fairway.')
    credit('Sneaky Snitch','Kevin MacLeod','https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100772','CC BY 4.0','https://creativecommons.org/licenses/by/4.0/','Excerpt edited, looped and level-adjusted for the green.')
    get('ash-voice-status')?.after(credits)
  }
  visibility();sync()
  if(platform.navigator?.userActivation?.hasBeenActive)void score.unlock()
}
