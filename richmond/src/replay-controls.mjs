import * as padModule from '../../controller/powerwave.js'

const P = globalThis.PowerwaveInput || padModule.default
const portraitIds = new Set(['clementine', 'kush', 'haze'])
const phaseLabels = {
  loading: 'Loading', address: 'At address', swing: 'Swing', flight: 'Ball in play',
  settle: 'At rest', done: 'Shot complete', error: 'Replay unavailable'
}
const get = id => document.getElementById(id)
const put = (element, text) => {
  if (element.textContent !== text) element.textContent = text
}
const option = (label, value) => new Option(label, String(value))
const toggleHidden = (element, hidden) => {
  if (element.hidden !== hidden) element.hidden = hidden
}
function focus(element) {
  if (element?.isConnected && !element.disabled && element.getClientRects().length) {
    element.focus({preventScroll:true})
    return true
  }
  return false
}

/**
 * Display controls for read-only match data. The game supplies playback and
 * scene restoration through callbacks. shotIndex is an index into rival.shots.
 */
export function createReplayControls({onWatch, onStep, onExit}) {
  const overlay = get('rival-replay-overlay')
  const result = get('round-result')
  const previous = get('rival-replay-prev')
  const next = get('rival-replay-next')
  const exit = get('rival-replay-exit')
  const portrait = get('rival-replay-portrait')
  const nameLabel = get('rival-replay-name')
  const shotLabel = get('rival-replay-stroke')
  const clubLabel = get('rival-replay-club')
  const phaseLabel = get('rival-replay-phase')
  const selectors = ['pause','result'].map(source => ({
    source, container:get(source+'-replay-picker'), rival:get(source+'-replay-rival'),
    stroke:get(source+'-replay-stroke'), auto:get(source+'-replay-auto'), watch:get(source+'-replay-watch')
  }))
  const resultPicker = selectors[1]
  const navigation = new P.MenuNavigator()
  const listeners = new AbortController()
  const listen=(target,event,fn,capture=false)=>target.addEventListener(event,fn,{capture,signal:listeners.signal})
  let competitors = new Map(), lastMatch, returnTo = null, origin = null, live = null

  function setStrokes(surface, id, index=0) {
    const rival=competitors.get(id)
    if(!rival)return
    surface.rival.value=id
    surface.stroke.replaceChildren(...rival.shots.map((shot,i)=>
      option('Stroke '+(shot.number??i+1)+' · '+(shot.club||'Club'),i)))
    surface.stroke.value=String(Math.max(0,Math.min(rival.shots.length-1,index)))
  }
  function select(source, id, index) {
    for (const surface of selectors) {
      if(surface.rival.value!==id || surface===source && surface.stroke.options.length!==competitors.get(id)?.shots.length)
        setStrokes(surface,id,index)
      else surface.stroke.value=String(index)
    }
  }
  function setMatch(match) {
    if(match===lastMatch)return
    lastMatch=match
    const entries=(match?.competitors||[]).filter(r=>r?.id && Array.isArray(r.shots) && r.shots.length)
    competitors=new Map(entries.map(r=>[r.id,r]))
    const id=entries[0]?.id
    for(const surface of selectors){
      surface.container.open=false;surface.auto.checked=false
      surface.rival.replaceChildren(...entries.map(r=>option(r.name,r.id)))
      surface.stroke.replaceChildren()
      if(id)setStrokes(surface,id)
      toggleHidden(surface.container,!id)
    }
    navigation.reset()
    if(!id){returnTo=null;origin=null}
  }
  for(const surface of selectors){
    listen(surface.rival,'change',()=>{
      setStrokes(surface,surface.rival.value)
      select(surface,surface.rival.value,0)
    })
    listen(surface.stroke,'change',()=>select(surface,surface.rival.value,Number(surface.stroke.value)))
    listen(surface.watch,'click',()=>{
      const rival=competitors.get(surface.rival.value),index=Number(surface.stroke.value)
      if(!rival?.shots[index])return
      origin=surface;returnTo=surface.watch
      onWatch(rival.id,index,surface.source,surface.auto.checked)
    })
  }

  function step(direction) {
    if(!live || direction<0 && previous.disabled || direction>0 && next.disabled)return
    onStep(direction)
  }
  listen(previous,'click',()=>step(-1))
  listen(next,'click',()=>step(1))
  listen(exit,'click',()=>{if(live)onExit()})

  function show({rivalId,shotIndex=0,phase='loading',detail=''}) {
    const rival=competitors.get(rivalId),shot=rival?.shots[shotIndex]
    const opening=overlay.hidden
    if(opening && !returnTo && document.activeElement!==document.body)returnTo=document.activeElement
    if(rival && shot){
      if(live?.rivalId!==rivalId || live?.shotIndex!==shotIndex)select(null,rivalId,shotIndex)
      put(nameLabel,rival.name)
      put(shotLabel,'Stroke '+(shot.number??shotIndex+1))
      put(clubLabel,shot.club||'')
      if(portraitIds.has(rival.id)){
        const src=new URL('../../rivals/portraits/'+rival.id+'.webp',import.meta.url).href
        if(portrait.src!==src)portrait.src=src
        portrait.hidden=false
      }else portrait.hidden=true
    }else{
      put(nameLabel,'Rival replay')
      put(shotLabel,'');put(clubLabel,'');portrait.hidden=true
    }
    const phaseText=phaseLabels[phase] || String(phase)
    // A failure reason can be announced without turning every distance tick into a live message.
    put(phaseLabel,phase==='error' && detail ? phaseText+' · '+detail : phaseText)
    previous.disabled=!rival || shotIndex<1
    next.disabled=!rival || shotIndex+1>=rival.shots.length
    live={rivalId,shotIndex}
    overlay.hidden=false
    overlay.closest('.viewport').classList.add('watching-rival')
    if(opening){delete overlay.dataset.input;navigation.reset();focus(exit)}
  }

  function hide() {
    if(!live && overlay.hidden)return
    live=null;overlay.hidden=true
    overlay.closest('.viewport').classList.remove('watching-rival')
    navigation.reset()
    const previousFocus=returnTo,previousOrigin=origin
    returnTo=null;origin=null
    queueMicrotask(()=>{
      if(live)return
      if(focus(previousFocus))return
      if(previousOrigin && focus(previousOrigin.container.querySelector('summary')))return
      focus(get('pause-layer').open?get('resume'):get('score-clubhouse'))
    })
  }

  function replayPad(frame) {
    if(!live)return false
    const keys=frame.pressed
    if(frame.ready && (!overlay.dataset.input || keys.size))overlay.dataset.input='pad'
    if(keys.has('B') || keys.has('Plus'))onExit()
    else if(keys.has('Left') || keys.has('ZL'))step(-1)
    else if(keys.has('Right') || keys.has('ZR'))step(1)
    else if(keys.has('A') && overlay.contains(document.activeElement))
      document.activeElement.click()
    return true
  }

  function resultChoices() {
    // A collapsed details element can still report geometry for its descendants in some engines.
    const elements=[get('score-clubhouse'),get('score-replay')]
    if(!resultPicker.container.hidden){
      elements.push(resultPicker.container.querySelector('summary'))
      if(resultPicker.container.open)elements.push(resultPicker.rival,resultPicker.stroke,resultPicker.auto,resultPicker.watch)
    }
    return elements.filter(e=>!e.disabled && e.getClientRects().length)
  }
  function moveResult(direction) {
    const target=document.activeElement, back=direction==='Up'||direction==='Left'
    if((direction==='Left'||direction==='Right') && (target===resultPicker.rival || target===resultPicker.stroke)){
      const n=target.options.length
      if(n){target.selectedIndex=(target.selectedIndex+(back?-1:1)+n)%n;target.dispatchEvent(new Event('change',{bubbles:true}))}
      return
    }
    const choices=resultChoices()
    if(!choices.length)return
    const old=choices.indexOf(target)
    const index=old<0 ? (back?choices.length-1:0) : (old+(back?-1:1)+choices.length)%choices.length
    choices[index].focus()
  }
  function resultPad(frame,now=performance.now()) {
    if(result.hidden||live)return false
    if(frame.pressed.has('Plus'))return false
    if(frame.pressed.has('B') && resultPicker.container.open){
      resultPicker.container.open=false;focus(resultPicker.container.querySelector('summary'));return true
    }
    const direction=navigation.tick(frame,now)
    if(direction){moveResult(direction);return true}
    if(frame.pressed.has('A')){
      const target=document.activeElement
      if(result.contains(target)){
        if(target.tagName==='SELECT')moveResult('Right')
        else if(target.matches('summary,button,input[type=checkbox]'))target.click()
      }else focus(resultChoices()[0])
      return true
    }
    return false
  }
  listen(result,'keydown',event=>{
    if(event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || live || event.target.tagName==='SELECT')return
    const direction={ArrowLeft:'Left',ArrowRight:'Right',ArrowUp:'Up',ArrowDown:'Down'}[event.key]
    if(direction){event.preventDefault();event.stopPropagation();moveResult(direction)}
  })
  listen(window,'keydown',event=>{
    if(!live||event.altKey||event.metaKey||event.ctrlKey)return
    overlay.dataset.input='key'
    if(event.key==='Tab'){
      const choices=[previous,next,exit].filter(b=>!b.disabled),i=choices.indexOf(document.activeElement)
      event.preventDefault();event.stopImmediatePropagation()
      focus(choices[i<0?0:(i+(event.shiftKey?-1:1)+choices.length)%choices.length])
      return
    }
    // Gameplay and pause shortcuts must not reach the underlying live round during playback.
    event.stopImmediatePropagation()
    if(['Escape','ArrowLeft','ArrowRight',' ','Enter','p','P'].includes(event.key)){
      event.preventDefault()
      if(event.repeat)return
      if(event.key==='Escape'||event.key.toLowerCase()==='p')onExit()
      else if(event.key==='ArrowLeft')step(-1)
      else if(event.key==='ArrowRight')step(1)
      else if(overlay.contains(document.activeElement) && document.activeElement.tagName==='BUTTON')document.activeElement.click()
    }
  },true)

  return {setMatch,show,hide,replayPad,resultPad,
    destroy(){listeners.abort();hide()},
    get isOpen(){return live!==null}
  }
}
