import * as shared from '../../controller/powerwave.js'

const P=globalThis.PowerwaveInput || shared.default
const prefix='ppg.powerwave.profile.v1/'

function fromStorage(pad,read){
 const fallback=P.standard(pad)
 let saved=null
 try{saved=JSON.parse(read(prefix+P.signature(pad)))}catch{}
 if(saved && !P.validate(saved,pad))return saved
 return fallback && !P.validate(fallback,pad)?fallback:null
}

export function standardSnapshot(frame){
 if(!frame.ready)return null
 const buttons=Array.from({length:16},()=>({pressed:false,value:0}))
 for(const [key,index] of Object.entries(P.controls)){
  buttons[index]={pressed:frame.held.has(key),value:frame.value[key]||0}
 }
 return {mapping:'standard',buttons,axes:P.axes.map(key=>frame.axes[key])}
}

export function createControllerBridge({
 getPads=()=>navigator.getGamepads?.()??[],
 read=key=>localStorage.getItem(key),
 active=()=>!document.hidden && document.hasFocus()
}={}){
 const profiles=new Map(),reader=new P.Input(),menu=new P.MenuNavigator()
 let slot=null,context=null
 function reset(){reader.reset();menu.reset()}
 function refresh(){profiles.clear();slot=null;reset()}
 function poll(nextContext){
  if(nextContext!==context){context=nextContext;reset()}
  let pads=[]
  try{pads=Array.from(getPads()).filter(p=>p && p.connected!==false)}catch{}
  const available=[]
  for(const pad of pads){
   const signature=P.signature(pad)
   if(!profiles.has(signature))profiles.set(signature,fromStorage(pad,read))
   const profile=profiles.get(signature)
   if(profile)available.push({pad,profile})
  }
  const choice=available.find(c=>c.pad.index===slot) ||
    available.find(c=>c.profile.layout==='calibrated') || available[0]
  slot=choice?.pad.index??null
  return reader.sample(choice?.pad,choice?.profile,{active:active()})
 }
 return {poll,reset,refresh,menu}
}

// Native buttons are still available by Tab/Enter. On a controller, put the two
// most frequent choices first and make the live controls reachable by a single cycle.
function choices(dialog){
 const visible=[...dialog.querySelectorAll('button,summary,select,input,a[href]')]
  .filter(e=>!e.disabled && e.getClientRects().length && !e.closest('[hidden]'))
 const first=[dialog.querySelector('#resume'),dialog.querySelector('#open-bud-club')].filter(e=>visible.includes(e))
 return [...first,...visible.filter(e=>!first.includes(e))]
}
function movePauseFocus(dialog,direction){
 const list=choices(dialog)
 if(!list.length)return
 const current=list.indexOf(document.activeElement),forward=direction==='Down'||direction==='Right'
 const index=current<0?(forward?0:list.length-1):(current+(forward?1:-1)+list.length)%list.length
 list[index].focus()
}
function alterValue(target,sign){
 if(target.tagName==='SELECT'){
  const enabled=[...target.options].filter(o=>!o.disabled)
  if(!enabled.length)return false
  const index=enabled.findIndex(o=>o.selected)
  target.value=enabled[(index+sign+enabled.length)%enabled.length].value
 }else if(target.matches('input[type=range]')){
  if(sign>0)target.stepUp();else target.stepDown()
 }else return false
 target.dispatchEvent(new Event('input',{bubbles:true}))
 target.dispatchEvent(new Event('change',{bubbles:true}))
 return true
}
export function handlePausePad(dialog,frame,navigator,now,resume){
 if(frame.pressed.has('B') || frame.pressed.has('Plus')){resume();return}
 const direction=navigator.tick(frame,now)
 const target=document.activeElement
 if(direction){
  const horizontal=direction==='Left'||direction==='Right'
  if(!(horizontal && dialog.contains(target) && alterValue(target,direction==='Right'?1:-1)))movePauseFocus(dialog,direction)
 }
 const focused=document.activeElement
 if(frame.pressed.has('A') && dialog.contains(focused)){
  if(focused.tagName==='SELECT')alterValue(focused,1)
  else if(focused.matches('button,summary,input[type=checkbox],a[href]'))focused.click()
 }
}
export function enablePauseKeys(dialog,isCareerOpen){
 dialog.addEventListener('keydown',event=>{
  if(!dialog.open||isCareerOpen()||event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey)return
  const direction={ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right'}[event.key]
  if(!direction || event.target.matches('input,select,textarea'))return
  event.preventDefault();event.stopPropagation();movePauseFocus(dialog,direction)
 })
}
