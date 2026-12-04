// The survey is kept in its own frame, separate from the current round and its input.
import {bounds, frame, tee, pin, geometry, card, height, normal, zone} from '../../course-expansion/prince7.mjs'

const clamp = (v,min,max) => Math.max(min,Math.min(max,v))
const colors = {tee:'#709d60',fairway:'#86a453',green:'#acc777',bunker:'#e4cd96'}
const selected = {x:0,z:0}
const field = {left:16,top:16,width:864,height:238}
const toMap = (x,z) => [
  field.left + (z-bounds.minZ)/(bounds.maxZ-bounds.minZ)*field.width,
  field.top + (x-bounds.minX)/(bounds.maxX-bounds.minX)*field.height
]
function chooseInterior(feature) {
  const poly = feature.local_m
  const x=poly.reduce((a,v)=>a+v[0],0)/poly.length
  const z=poly.reduce((a,v)=>a+v[1],0)/poly.length
  if(zone(x,z)?.toLowerCase()===feature.kind) return {x,z}
  for(const [a,b] of poly){
    const p={x:.8*a+.2*x,z:.8*b+.2*z}
    if(zone(p.x,p.z)?.toLowerCase()===feature.kind)return p
  }
  return {x:poly[0][0],z:poly[0][1]}
}
function surveyBackdrop() {
  const layer=document.createElement('canvas')
  layer.width=896;layer.height=276
  const c=layer.getContext('2d')
  c.fillStyle='#15382f';c.fillRect(0,0,layer.width,layer.height)
  for(let y=0;y<field.height;y+=4){
    for(let x=0;x<field.width;x+=4){
      const wx=bounds.minX+(y+.5)/field.height*(bounds.maxX-bounds.minX)
      const wz=bounds.minZ+(x+.5)/field.width*(bounds.maxZ-bounds.minZ)
      const n=normal(wx,wz), h=height(wx,wz)
      const light=clamp(126*n[0]-68*n[2]+2*h,-17,21)
      c.fillStyle='rgb('+Math.round(62+light)+' '+Math.round(92+light)+' '+Math.round(60+light)+')'
      c.fillRect(field.left+x,field.top+y,4,4)
    }
  }
  for(const feature of geometry.filter(f=>colors[f.kind])){
    c.beginPath()
    feature.local_m.forEach(([x,z],i)=>{
      const p=toMap(x,z);if(!i)c.moveTo(...p);else c.lineTo(...p)
    })
    c.closePath();c.fillStyle=colors[feature.kind];c.fill()
    c.strokeStyle=feature.kind==='bunker'?'#7c6e46':'#466947';c.lineWidth=1.7;c.stroke()
  }
  const [fx,fy]=toMap(pin.x,pin.z)
  c.fillStyle='#fdf6d6';c.fillRect(fx,fy-17,2,17)
  c.fillStyle='#d88438';c.beginPath();c.moveTo(fx+2,fy-18);c.lineTo(fx+15,fy-14);c.lineTo(fx+2,fy-10);c.fill()
  const p=toMap(tee.x,tee.z)
  c.fillStyle='#f8f2d9';c.fillRect(p[0]-3,p[1]-3,6,6)
  return layer
}
export function mountScout(panel) {
  const canvas=panel.querySelector('canvas'), ctx=canvas.getContext('2d'), out=panel.querySelector('output')
  let backdrop=null
  selected.x=tee.x;selected.z=tee.z
  const targets={tee,green:pin}
  const fairway=geometry.find(f=>f.kind==='fairway')
  targets.fairway=chooseInterior(fairway)
  const bunkers=geometry.filter(f=>f.kind==='bunker').map(chooseInterior).sort((a,b)=>a.z-b.z)
  bunkers.forEach((p,i)=>targets['bunker'+i]=p)
  function paint(){
    if(!panel.open)return
    if(!backdrop)backdrop=surveyBackdrop()
    ctx.drawImage(backdrop,0,0)
    const {x,z}=selected,[sx,sy]=toMap(x,z),[tx,ty]=toMap(tee.x,tee.z)
    ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(sx,sy)
    ctx.setLineDash([6,6]);ctx.strokeStyle='#ecdfb7';ctx.lineWidth=2;ctx.stroke();ctx.setLineDash([])
    ctx.beginPath();ctx.arc(sx,sy,7,0,2*Math.PI);ctx.fillStyle='#18362a';ctx.fill();ctx.strokeStyle='#ffe7a0';ctx.lineWidth=3;ctx.stroke()
    const fromTee=Math.hypot(x-tee.x,z-tee.z),toPin=Math.hypot(x-pin.x,z-pin.z),rise=height(x,z)
    out.textContent=zone(x,z)+' · '+Math.round(fromTee)+' m from mapped tee · '+Math.round(toPin)+' m to pin · '+(rise>=0?'+':'')+rise.toFixed(1)+' m elevation change'
  }
  function aim(x,z){selected.x=clamp(x,bounds.minX,bounds.maxX);selected.z=clamp(z,bounds.minZ,bounds.maxZ);paint()}
  panel.addEventListener('toggle',paint)
  canvas.addEventListener('pointerdown',event=>{
    const rect=canvas.getBoundingClientRect(),cx=(event.clientX-rect.left)/rect.width*canvas.width,cy=(event.clientY-rect.top)/rect.height*canvas.height
    aim(bounds.minX+(cy-field.top)/field.height*(bounds.maxX-bounds.minX),bounds.minZ+(cx-field.left)/field.width*(bounds.maxZ-bounds.minZ))
  })
  canvas.addEventListener('keydown',event=>{
    const offset={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[event.key]
    if(!offset)return
    event.preventDefault();event.stopPropagation()
    const step=event.shiftKey?10:2
    aim(selected.x+step*offset[0],selected.z+step*offset[1])
  })
  for(const button of panel.querySelectorAll('[data-scout]')){
    button.addEventListener('click',()=>{const p=targets[button.dataset.scout];if(p)aim(p.x,p.z)})
  }
  const cards=panel.querySelector('[data-cards]')
  cards.textContent=Object.entries(card).filter(([key])=>['white','yellow','red'].includes(key)).map(([key,r])=>key[0].toUpperCase()+key.slice(1)+' '+r.yards+' yd · par '+r.par).join('   /   ')
  canvas.setAttribute('aria-label','Prince’s 7th survey, '+Math.round(frame.length)+' m from mapped tee to pin. Click to measure or move the cursor with the arrow keys.')
}
