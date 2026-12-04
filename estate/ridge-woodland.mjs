// Decorative stands outside the mapped hole. Widely spaced mature crowns form
// the skyline; lower companion trees fill the darker bands between them.
export function ridgeWoodland(height){
 let seed=1737
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 const stands=[
  [-270,464,45,23],[-202,503,49,21],[-167,548,42,16],[-118,573,47,19],
  [-64,605,54,17],[-257,613,61,24],[-186,641,42,15],[-99,650,38,12],
  [122,569,40,15],[194,563,52,23],[242,608,57,24],[80,661,45,12]
 ]
 const trees=[]
 for(const [cx,cz,width,count] of stands){
  for(let i=0;i<count;i++){
   const angle=random()*Math.PI*2,r=Math.sqrt(random())
   const x=cx+Math.cos(angle)*r*width,z=cz+Math.sin(angle)*r*width*.64
   const h=(10+13*random())*(1-.24*r),w=h*(.88+random()*.51)
   trees.push({x,z,y:height(x,z)-.18,w,h,species:random()<.72?0:2,flip:random()<.5,tone:.76+random()*.16})
  }
 }
 return trees
}
