// Standard Gamepad indices describe physical positions, including on controllers
// whose printed face labels differ from a Switch Pro Controller.
export const switchPad={confirm:1,back:0,shotType:2,map:3,finder:5,zoomOut:6,zoomIn:7,pause:9,up:12,down:13}
export const puttFeet=[30,100,200]
export function nextPuttRange(current){return puttFeet[(puttFeet.indexOf(Number(current))+1)%puttFeet.length]}
export function enteredStickStep(y,prior=0){
 if(prior===1&&y>.30)return 1
 if(prior===-1&&y<-.30)return -1
 return y>.65?1:y<-.65?-1:0
}
export function deadAxis(value){return Number.isFinite(value)&&Math.abs(value)>.16?value:0}
export function lockSpin(key,second=false){
 if(key==='B')return second?'super-backspin':'backspin'
 return second?'topspin':'standard'
}
// Each section occupies one third of the full gauge on this golfer, even when
// the chosen power only exposes a narrow part of the last available section.
export function accumulateShape(bands,heights,from,to,x,y){
 const strength=Math.hypot(x,y)
 if(!strength||to<=from)return
 const durationForFull=.33
 const dx=x/Math.max(1,strength),dy=y/Math.max(1,strength)
 for(let i=0;i<3;i++){
  const part=Math.min(to,(i+1)/3)-Math.max(from,i/3)
  if(part<=0)continue
  // 1.50 seconds is the time for a full-height shaping sweep.
  const elapsed=1.50*part/durationForFull
  const nx=bands[i]+dx*elapsed,ny=heights[i]+dy*elapsed,limit=Math.max(1,Math.hypot(nx,ny))
  bands[i]=nx/limit;heights[i]=ny/limit
 }
}
export function shapeArrow(x,y){
 const len=Math.hypot(x,y),n=Math.min(3,Math.round(len*3))
 if(n===0)return '•'
 const arrows=['→','↗','↑','↖','←','↙','↓','↘']
 return arrows[(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%8].repeat(n)
}
