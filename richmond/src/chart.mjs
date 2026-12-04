import { tee, pin, hole, bounds, height, normal, zone, bunkers, greenBounds, courseFeatures } from './real-course.mjs'
import { distance } from './course.mjs'

const ink='#172d28', cream='#f3ecda', muted='#a9baa4', gold='#edc67e'
const swatches={Water:[59,106,111],Bunker:[218,195,146],Green:[159,184,131],
 Fringe:[117,150,103],Tee:[142,160,110],Fairway:[126,153,105],Rough:[90,112,83]}
const greenPadding=4
const greenExt={
 minX:greenBounds.minX-greenPadding,maxX:greenBounds.maxX+greenPadding,
 minZ:greenBounds.minZ-greenPadding,maxZ:greenBounds.maxZ+greenPadding
}
export function chartMeasure(w,h,mode='hole'){
 const ext=mode==='green'?greenExt:bounds
 const width=ext.maxX-ext.minX,depth=ext.maxZ-ext.minZ
 const pad=Math.min(w,h)<200?3:9
 const scale=Math.min((w-2*pad)/width,(h-2*pad)/depth)
 const ox=(w-scale*width)/2,oy=(h-scale*depth)/2
 return {at:(x,z)=>[ox+(x-ext.minX)*scale,oy+(ext.maxZ-z)*scale],
   world:(x,y)=>({x:ext.minX+(x-ox)/scale,z:ext.maxZ-(y-oy)/scale}),scale,ext,ox,oy}
}
export function trueNorthOnChart(){
 const radians=hole.bearingDegrees*Math.PI/180
 return [-Math.sin(radians),-Math.cos(radians)]
}
function label(ctx,s,x,y,color=cream,px=12,bold=false){
 ctx.fillStyle=color;ctx.font=(bold?'600 ':'')+px+'px sans-serif';ctx.fillText(s,x,y)
}
function marker(ctx,x,y,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
function polyline(ctx,points,c,lineWidth=1){
 ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=c;ctx.lineWidth=lineWidth;ctx.stroke()
}
function tag(ctx,s,x,y){
 ctx.font='600 11px sans-serif'
 const tw=ctx.measureText(s).width
 x=Math.max(3,Math.min(ctx.canvas.width-tw-14,x))
 y=Math.max(15,Math.min(ctx.canvas.height-7,y))
 ctx.fillStyle=ink;ctx.fillRect(x,y-12,tw+10,17);label(ctx,s,x+5,y,cream,11,true)
}
function inside(ext,x,z){
 return x>=ext.minX&&x<=ext.maxX&&z>=ext.minZ&&z<=ext.maxZ
}
function clipPlot(ctx,m,w,h){
 ctx.beginPath();ctx.rect(m.ox,m.oy,w-2*m.ox,h-2*m.oy);ctx.clip()
}
function bunkerNotes(ctx,m){
 const w=ctx.canvas.width
 for(const bunker of bunkers){
  const [x,y]=m.at(bunker.x,bunker.z)
  const right=bunker.x>=0,side=right?1:-1
  const turn=right?w-m.ox+3:m.ox-3
  const end=right?w-7:7
  const name=distance(bunker,pin)<40?'Greenside bunker':'Fairway bunker'
  const metres=Math.round(distance(tee,bunker))+' m'
  const lineY=y+(bunker.z>330?8:-3)
  polyline(ctx,[[x,y],[turn,lineY],[end,lineY]],'#d2be8ca0',.8)
  marker(ctx,x,y,1.8,'#e8c98b')
  ctx.textAlign=right?'left':'right'
  label(ctx,name,turn+side*3,lineY-4,cream,10,true)
  label(ctx,metres,turn+side*3,lineY+12,muted,10)
 }
 ctx.textAlign='left'
}
export function chartBase(canvas, mode='hole'){
 const {width:w,height:h}=canvas,ctx=canvas.getContext('2d'),m=chartMeasure(w,h,mode)
 const {ext,scale,ox,oy}=m,im=ctx.createImageData(w,h),data=im.data
 const interval=mode==='green'?.25:2
 const previousRow=new Float64Array(w)
 for(let y=0;y<h;y++){
  let previous=NaN
  const z=ext.maxZ-(y-oy)/scale
  for(let x=0;x<w;x++){
   const worldX=ext.minX+(x-ox)/scale,i=(y*w+x)*4
   data[i+3]=255
   if(!inside(ext,worldX,z)){
    data[i]=24;data[i+1]=46;data[i+2]=39;previous=NaN;previousRow[x]=NaN;continue
   }
   const land=zone(worldX,z),color=swatches[land],e=height(worldX,z)
   const left=Number.isFinite(previous)?previous:e
   const above=y>0&&Number.isFinite(previousRow[x])?previousRow[x]:e
   const band=Math.floor(e/interval)
   const contour=land!=='Water'&&(Math.floor(left/interval)!==band||Math.floor(above/interval)!==band)
   const relief=Math.max(-.1,Math.min(.1,((above-e)*.63+(left-e)*.34)*scale))
   const tone=1+relief-(contour?.23:0)
   for(let k=0;k<3;k++)data[i+k]=color[k]*tone
   previous=e;previousRow[x]=e
  }
 }
 ctx.putImageData(im,0,0)
 ctx.save();clipPlot(ctx,m,w,h)
 const grid=mode==='green'?2:20
 for(let x=Math.ceil(ext.minX/grid)*grid;x<ext.maxX;x+=grid){
  const [px]=m.at(x,ext.maxZ);polyline(ctx,[[px,oy],[px,h-oy]],'#e6edcc29',.7)
 }
 for(let z=Math.ceil(ext.minZ/grid)*grid;z<ext.maxZ;z+=grid){
  const [,py]=m.at(ext.minX,z);polyline(ctx,[[ox,py],[w-ox,py]],'#e6edcc29',.7)
 }
 for(const f of courseFeatures){
  if(!f.primary||f.type==='hole')continue
  const stroke=f.type==='bunker'?'#736547':f.type==='green'?'#426548':'#587152'
  polyline(ctx,f.points.map(([x,z])=>m.at(x,z)),stroke,f.type==='green'?1.2:.8)
 }
 ctx.restore()
 if(mode==='hole'&&w>=300&&h>=300)bunkerNotes(ctx,m)
}
export function downhillAt(x,z){
 const n=normal(x,z),slope=Math.hypot(n[0],n[2])
 if(slope<.004)return null
 return {dx:n[0]/slope,dy:-n[2]/slope,grade:slope/n[1]}
}
// The green and survey normals do not change while the guide dots animate.
const greenDirections=new Map()
function arrowsForSpacing(step){
 if(!greenDirections.has(step)){
  const arrows=[],gb=greenBounds
  for(let x=Math.ceil(gb.minX/step)*step;x<=gb.maxX;x+=step){
   for(let z=Math.ceil(gb.minZ/step)*step;z<=gb.maxZ;z+=step){
    if(zone(x,z)!=='Green')continue
    const dir=downhillAt(x,z)
    if(dir)arrows.push({x,z,...dir})
   }
  }
  greenDirections.set(step,arrows)
 }
 return greenDirections.get(step)
}
function greenArrows(ctx,m,time){
 const step=m.scale<5?4:2
 for(const {x,z,dx,dy,grade} of arrowsForSpacing(step)){
   const [cx,cy]=m.at(x,z)
   const half=Math.min(m.scale*step*.29,3.6+grade*55)
   const tip=[cx+half*dx,cy+half*dy], wing=Math.min(2.7,half*.75)
   const color='rgba(35,67,50,'+Math.min(.85,.5+grade*4)+')'
   polyline(ctx,[[cx-dx*half,cy-dy*half],tip],color,1.25)
   polyline(ctx,[[tip[0]-(dx+dy*.72)*wing,tip[1]-(dy-dx*.72)*wing],tip,
    [tip[0]-(dx-dy*.72)*wing,tip[1]-(dy+dx*.72)*wing]],color,1.25)
   const t=((time*(.65+Math.min(.3,grade*2))+(x+z)*.09)%1+1)%1
   marker(ctx,cx+(2*t-1)*half*dx,cy+(2*t-1)*half*dy,1.15,'#f4edd1')
 }
}
function compass(ctx,w,mini){
 const size=mini?6:9,cx=w-(mini?13:19),cy=mini?14:22
 const [dx,dy]=trueNorthOnChart(),tip=[cx+size*dx,cy+size*dy]
 polyline(ctx,[[cx-size*dx,cy-size*dy],tip],cream,1.5)
 polyline(ctx,[[tip[0]-4*dx-3*dy,tip[1]-4*dy+3*dx],tip,
  [tip[0]-4*dx+3*dy,tip[1]-4*dy-3*dx]],cream,1.4)
 ctx.textAlign='center'
 label(ctx,'N',cx+(size+6)*dx,cy+(size+6)*dy+3,cream,mini?8:10,true)
 ctx.textAlign='left'
}
export function paintChart(canvas,base,state,mode='hole'){
 const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas,m=chartMeasure(w,h,mode)
 const mini=Math.min(w,h)<200
 ctx.clearRect(0,0,w,h);ctx.drawImage(base,0,0,w,h)
 const at=p=>m.at(p.x,p.z),target=state.aimPoint??pin
 const ball=at(state.ball),flag=at(pin),aim=at(target),start=at(tee)
 ctx.save();clipPlot(ctx,m,w,h)
 if(mode==='green')greenArrows(ctx,m,state.time??0)
 if(state.range&&mode==='hole'){
  ctx.strokeStyle='#f1deac77';ctx.lineWidth=1;ctx.setLineDash([3,5]);ctx.beginPath();ctx.arc(...ball,m.scale*state.range,0,2*Math.PI);ctx.stroke()
 }
 // Hold the original sight line in world space after impact. A line from the
 // moving ball to the target continually re-aims and conceals a draw or fade.
 const struck=state.inMotion&&state.shot?.from
 const sightOrigin=struck?at(state.shot.from):ball
 ctx.setLineDash([4,4]);polyline(ctx,[sightOrigin,aim],struck?'#c3ad78':'#ffe3a3',mini?1:1.4);ctx.setLineDash([])
 if(state.history?.length)polyline(ctx,[...state.history.map(at),ball],'#fff2ce',mini?1.4:2.1)
 ctx.restore()
 if(mode==='hole'){
  marker(ctx,...start,mini?2.3:4,ink)
  if(!mini)tag(ctx,'TEE',start[0]+8,start[1]+13)
 }
 const flagHeight=mini?8:13
 marker(ctx,...flag,mini?2.7:4,ink);marker(ctx,...flag,mini?1.4:2.3,gold)
 polyline(ctx,[flag,[flag[0],flag[1]-flagHeight],[flag[0]+flagHeight*.7,flag[1]-flagHeight*.8],[flag[0],flag[1]-flagHeight*.55]],cream,mini?1:1.6)
 if(mode==='hole'&&!mini)tag(ctx,'PIN',flag[0]+10,flag[1]-5)
 if(inside(m.ext,state.ball.x,state.ball.z)){
  marker(ctx,...ball,mini?3:5.3,ink);marker(ctx,...ball,mini?1.9:3,'#fff5db')
 }
 if(state.showAim&&inside(m.ext,target.x,target.z)){
  marker(ctx,...aim,4.5,'#ffe2a0');marker(ctx,...aim,2,ink)
  const length=distance(state.ball,target)
  tag(ctx,length.toFixed(mode==='green'?1:0)+' m',aim[0]+10,aim[1]+12)
 }
 const size=mode==='green'?5:50,li=m.scale*size,x=mini?7:13,y=h-(mini?10:17)
 label(ctx,size+' m',x,y-2,cream,mini?8:10,true)
 polyline(ctx,[[x,y+1],[x,y+5],[x+li,y+5],[x+li,y+1]],cream)
 compass(ctx,w,mini)
}
export function paintProfile(ctx,x,y,w,h,from,target,{showLabels=true}={}){
 const step=30
 const samples=Array.from({length:step+1},(_,i)=>{
  const f=i/step
  return height(from.x+(target.x-from.x)*f,from.z+(target.z-from.z)*f)
 })
 const a=Math.min(...samples)-1,b=Math.max(...samples)+1
 const points=samples.map((v,i)=>[x+2+i/step*(w-4),y+5+(h-24)*(1-(v-a)/(b-a))])
 ctx.save()
 const base=y+h-14
 ctx.beginPath();ctx.moveTo(x,base)
 points.forEach(([px,py])=>ctx.lineTo(px,py));ctx.lineTo(x+w,base);ctx.closePath()
 const fade=ctx.createLinearGradient(0,y,0,base);fade.addColorStop(0,'#83a0837d');fade.addColorStop(1,'#6887791b')
 ctx.fillStyle=fade;ctx.fill()
 polyline(ctx,points,'#e7d6a0',1.5)
 polyline(ctx,[[x,base],[x+w,base]],'#90ab9580')
 for(const pt of [points[0],points.at(-1)])marker(ctx,...pt,2.8,'#f2c77c')
 if(showLabels){
  const font=10,status=distance(from,target)
  if(ctx.canvas.width>=260){
   label(ctx,'0 m',x,base+13,muted,font)
   const text=status.toFixed(status<25?1:0)+' m'
   ctx.font=font+'px sans-serif';label(ctx,text,x+w-ctx.measureText(text).width,base+13,muted,font)
  }
 }
 ctx.restore()
}
