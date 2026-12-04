import {courseFeatures,tee,pin,hole} from './real-course.mjs'

const fill={green:'#b7ca5b',fairway:'#709448',tee:'#ccd793',bunker:'#ead6a4',wood:'#203d2c',water:'#54817b'}
export function makeRadar(canvas){
 const ctx=canvas.getContext('2d'),size=canvas.width
 const back=document.createElement('canvas');back.width=back.height=size
 const bg=back.getContext('2d'),span=420,scale=size/span
 const turn=.29,ct=Math.cos(turn),st=Math.sin(turn)
 const at=(x,z)=>{const along=z-(tee.z+pin.z)/2,side=x*1.75;return [size*.5+(side*ct+along*st)*scale,size*.5+(side*st-along*ct)*scale]}
 const field=bg.createRadialGradient(size*.35,size*.27,2,size*.55,size*.56,size*.68);field.addColorStop(0,'#49643a');field.addColorStop(1,'#152f25');bg.fillStyle=field;bg.fillRect(0,0,size,size)
 for(const type of ['wood','water','fairway','tee','green','bunker'])for(const f of courseFeatures){
  if(f.type!==type || (!f.primary && type!=='wood' && type!=='water'))continue
  bg.beginPath();f.points.forEach(([x,z],i)=>{const [u,v]=at(x,z);if(i)bg.lineTo(u,v);else bg.moveTo(u,v)})
  bg.closePath();bg.fillStyle=fill[type];bg.fill();if(type!=='wood'){bg.strokeStyle=type==='fairway'?'#b8b87588':'#2e41275c';bg.lineWidth=.8;bg.stroke()}
 }
 const [px,py]=at(pin.x,pin.z)
 bg.fillStyle='#f2ecd9';bg.fillRect(px,py-6,1.8,7);bg.fillStyle='#fbe264'
 bg.beginPath();bg.moveTo(px+1,py-8);bg.lineTo(px+9,py-5);bg.lineTo(px+1,py-3);bg.fill()
 const north=turn-hole.bearingDegrees*Math.PI/180
 bg.save();bg.translate(size*.76,size*.78);bg.rotate(north);bg.fillStyle='#f6df9b';bg.beginPath();bg.moveTo(0,-7);bg.lineTo(3.5,3);bg.lineTo(0,1.4);bg.lineTo(-3.5,3);bg.fill();bg.restore()
 bg.font='italic bold 10px Georgia';bg.textAlign='center';bg.fillStyle='#ffedbb';bg.fillText('N',size*.76,size*.78+12)
 return state=>{
  ctx.drawImage(back,0,0)
  const [bx,by]=at(state.ball.x,state.ball.z),[tx,ty]=at(state.aimPoint.x,state.aimPoint.z)
  const struck=state.inMotion&&state.shot?.from
  if(state.showAim||struck){
   const origin=struck?at(state.shot.from.x,state.shot.from.z):[bx,by]
   ctx.strokeStyle='#e9d8a7aa';ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(...origin);ctx.lineTo(tx,ty);ctx.stroke();ctx.setLineDash([])
  }
  if(state.history.length>1){
   ctx.strokeStyle='#fff2ce';ctx.lineWidth=1.4;ctx.beginPath()
   state.history.forEach((p,i)=>{const [u,v]=at(p.x,p.z);if(i)ctx.lineTo(u,v);else ctx.moveTo(u,v)});ctx.lineTo(bx,by);ctx.stroke()
  }
  ctx.beginPath();ctx.arc(bx,by,3.4,0,2*Math.PI);ctx.fillStyle='#fff8de';ctx.fill();ctx.strokeStyle='#1b3128';ctx.lineWidth=1;ctx.stroke()
 }
}
