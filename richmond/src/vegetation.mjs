import {canopyCrowns} from './park-canopy.mjs'
import {height,zone,courseFeatures} from './real-course.mjs'

let planted
export function planting(){
 if(planted)return planted
 let seed=71941
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const instances=[]
 function place(x,z,h,w,species){
  const y=height(x,z)-(species<3?.06:h*.06)
  instances.push({x,z,y,w,h,species,flip:random()<.5,tone:.81+random()*.19})
 }
 for(const [x,z,h,width] of canopyCrowns){
  if(!['Rough','Fringe'].includes(zone(x,z)))continue
  const species=random()<.12 && h<19 ? 1 : random()<.48 ? 2 : 0
  place(x,z,h,Math.min(h*1.55,Math.max(h*.60,width)),species)
 }
 // Small tufts and blackthorn represent ground cover beneath and between crowns.
 // Individual plants below survey resolution are an art pass.
 for(let j=0;j<110;j++){
  const x=-142+random()*284,z=-39+random()*462
  const species=random()<.87?4:3
  const h=species===3?.45+random()*.42:.10+random()*.20
  for(let k=0;k<2+random()*4;k++){
   const px=x+(random()-.5)*7,pz=z+(random()-.5)*9
   if(zone(px,pz)==='Rough' && (species!==4 || Math.hypot(px,pz)>22))place(px,pz,h,h*(1.05+random()*.64),species)
  }
 }
 // Mapped woodland continues outside the survey capture. Render its distant belt
 // along the polygon edges only where no first-return data was retained.
 for(const feature of courseFeatures.filter(f=>f.type==='wood')){
  for(let i=1;i<feature.points.length;i++){
   const [ax,az]=feature.points[i-1],[bx,bz]=feature.points[i]
   const length=Math.hypot(bx-ax,bz-az), steps=Math.ceil(length/12)
   for(let k=0;k<steps;k++){
    const t=(k+random()*.45)/steps,x=ax+(bx-ax)*t,z=az+(bz-az)*t
    if((x>-231&&x<220&&z>-132&&z<530)||Math.abs(x)>610||z< -480||z>830)continue
    const h=9+random()*10
    place(x,z,h,h*(.90+random()*.48),random()<.6?0:2)
   }
  }
 }
 // Original, low native planting on unmown margins. These shrubs sit below
 // the 4.2 m crown-extraction threshold and use the surveyed terrain as their base.
 for(const [x,z,h,w] of [[-5.9,4.8,3.14,4.8],[-8.6,7.8,1.66,4.9],[-9.7,12.1,1.09,4.7],
    [7.0,7.1,.68,2.7],[8.8,10.5,1.04,3.2],[12.7,14.4,.72,2.6],
    [-27,57,2.22,5.5],[28,115,1.23,3.6],[-31,214,1.9,4.8],[23,355,1.27,3.75]]){
  if(zone(x,z)==='Rough')instances.push({x,y:height(x,z)-.018,z,w,h,species:3,hero:true,flip:random()<.5,tone:.86+random()*.09})
 }
 return planted=instances
}
export function appendVegetation(mesh,instances=planting()){
 for(const plant of instances){
  if(plant.hero&&plant.h>1.27)continue
  const {x,y,z,h,w,species,flip,tone}=plant
  const col=species%3,row=Math.floor(species/3)
  // Fit both feet of every billboard to the local terrain.
  const anchored=Math.abs(height(x,z)-y)<1
  const pack=grade=>Math.max(0,Math.min(127,Math.round(grade*64)+64))
  const sx=anchored?(height(x+.45,z)-height(x-.45,z))/.9:0
  const sz=anchored?(height(x,z+.45)-height(x,z-.45))/.9:0
  const groundSlope=128*pack(sx)+pack(sz)
  const rim=.012
  for(const [cx,cy] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
   const u=(col+rim+(flip?1-cx:cx)*(1-2*rim))/3
   const v=(row+rim+(1-cy)*(1-2*rim))/2
   mesh.push(x,y,z,(cx-.5)*w,cy*h,groundSlope,u,v,tone,7)
  }
 }
}
