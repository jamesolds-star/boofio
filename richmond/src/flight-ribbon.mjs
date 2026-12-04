// A triangle strip duplicated into the actor stream. The GPU extrudes it in
// viewport pixels so apparent thickness is independent of the chase-camera lens.
export function appendFlightRibbon(out,points,opacity=1){
 if(!points||points.length<2||opacity<=0)return 0
 const start=out.length,last=points.length-1
 function vertex(i,side){
  const p=points[i],before=points[Math.max(0,i-1)],after=points[Math.min(last,i+1)]
  out.push(...p,after[0]-before[0],after[1]-before[1],after[2]-before[2],side,i/last,opacity,3.44)
 }
 for(let i=1;i<=last;i++){
  vertex(i-1,-1);vertex(i-1,1);vertex(i,1)
  vertex(i-1,-1);vertex(i,1);vertex(i,-1)
 }
 return (out.length-start)/10
}
