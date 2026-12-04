// Draw the small gilt estate crest as a vector canvas, including the tiny leaf teeth.
export function paintEstateCrest(canvas) {
 const ctx=canvas.getContext('2d'), unit=canvas.width/100
 ctx.scale(unit,unit)
 const gold=ctx.createLinearGradient(18,20,78,89)
 gold.addColorStop(0,'#fff1a2');gold.addColorStop(.4,'#e9c36a');gold.addColorStop(.77,'#b97d31');gold.addColorStop(1,'#ffdf90')
 ctx.lineJoin='round'
 for(const [angle,length,width] of [[-71,30,4.3],[71,30,4.3],[-53,45,5],[53,45,5],[-32,57,5.8],[32,57,5.8],[0,68,6.6]]){
  ctx.save();ctx.translate(50,78);ctx.rotate(angle*Math.PI/180)
  ctx.beginPath();ctx.moveTo(0,0)
  for(const side of [1,-1]){
   for(let k=1;k<=18;k++){
    const t=side===1?k/18:1-k/18
    const w=Math.pow(Math.sin(Math.PI*t),.85)*width*(k%2?.78:1)
    ctx.lineTo(side*w,-t*length)
   }
  }
  ctx.closePath();ctx.fillStyle=gold;ctx.fill()
  ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(0,-length*.88)
  ctx.strokeStyle='#fff1a785';ctx.lineWidth=.9;ctx.stroke();ctx.restore()
 }
 ctx.beginPath();ctx.moveTo(50,74);ctx.quadraticCurveTo(51,85,46,91);ctx.strokeStyle='#e9c472';ctx.lineWidth=3.3;ctx.stroke()
}

function paintClub(canvas,type) {
 const ctx=canvas.getContext('2d')
 ctx.clearRect(0,0,126,85);ctx.save()
 ctx.translate(12,5);ctx.rotate(-.12)
 const metal=ctx.createLinearGradient(0,6,3,65)
 for(const [at,color] of [[0,'#fff3cd'],[.20,'#b7bdaa'],[.32,'#e6dfca'],[.52,'#787b71'],[.78,'#2b3433'],[.94,'#889183'],[1,'#ece5c9']])metal.addColorStop(at,color)
 ctx.strokeStyle='#e1c981';ctx.lineWidth=5;ctx.lineCap='round'
 ctx.beginPath();ctx.moveTo(90,35);ctx.lineTo(110,12);ctx.stroke()
 ctx.strokeStyle='#353e3b';ctx.lineWidth=2;ctx.stroke()
 ctx.fillStyle=metal;ctx.lineWidth=1.8;ctx.strokeStyle='#edd8a7';ctx.beginPath()
 if(type==='driver'){ctx.moveTo(12,34);ctx.bezierCurveTo(21,9,74,14,97,28);ctx.bezierCurveTo(104,37,84,65,62,69);ctx.bezierCurveTo(40,72,0,57,12,34)}
 else if(type==='putter'){ctx.moveTo(12,42);ctx.lineTo(89,34);ctx.lineTo(99,46);ctx.lineTo(85,60);ctx.lineTo(14,60);ctx.closePath()}
 else{ctx.moveTo(12,51);ctx.quadraticCurveTo(21,15,43,18);ctx.quadraticCurveTo(65,26,89,28);ctx.lineTo(94,41);ctx.quadraticCurveTo(68,62,24,68);ctx.quadraticCurveTo(12,68,12,51)}
 ctx.closePath();ctx.fill();ctx.stroke();ctx.save();ctx.clip()
 for(let i=0;i<8;i++){ctx.strokeStyle=i%2?'#cfd1c1':'#485255';ctx.lineWidth=i%2?.8:1.4;ctx.beginPath();ctx.moveTo(16,28+i*4);ctx.quadraticCurveTo(51,32+i*4,82,29+i*3);ctx.stroke()}
 ctx.restore();ctx.restore()
}

export function installEstateHud({choose, current, focus}) {
 document.querySelectorAll('canvas[data-estate-crest]').forEach(paintEstateCrest)
 const card=document.getElementById('estate-club'), title=document.getElementById('estate-club-name')
 const prev=document.getElementById('estate-prev'), next=document.getElementById('estate-next')
 let priorName, priorReady
 for(const [btn,delta] of [[prev,-1],[next,1]]) btn.addEventListener('click',()=>{
  if(!btn.disabled){choose((current()+delta+5)%5);focus()}
 })
 return (name,ready)=>{
  if(name!==priorName){
   card.dataset.club=name==='Driver'?'driver':name==='Putter'?'putter':name==='Wedge'?'wedge':'iron'
   paintClub(document.getElementById('estate-club-icon'),card.dataset.club)
   title.textContent=name;priorName=name
  }
  if(ready!==priorReady){prev.disabled=next.disabled=!ready;priorReady=ready}
 }
}
