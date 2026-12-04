// Only the backdrop outside the original shot bounds rises into the parkland ridges.
const ramp=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
export function estateBackdrop(x,z){
 const edge=Math.max(Math.abs(x)-103,z-405,-35-z)
 if(edge<=0)return 0
 const shoulder=ramp(edge/85)
 const crest=(cx,cz,sx,sz,a)=>a*Math.exp(-(((x-cx)/sx)**2+((z-cz)/sz)**2))
 return shoulder*(crest(-245,260,155,268,39)+crest(296,400,176,185,52)+
  crest(-149,635,190,129,72)+crest(164,718,210,155,57)+crest(-428,668,235,188,61)+
  2.3*Math.sin(x*.024+.67*Math.sin(z*.016))*Math.cos(z*.014))
}
