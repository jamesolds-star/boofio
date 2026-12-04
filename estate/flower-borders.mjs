// Decorative planting in mapped course metres. Each drift sits on the rough;
// ground and shot masks remain the original course survey.
import {zone,courseFeatures} from '../richmond/src/real-course.mjs'

export const cultivars=Object.freeze([
 {name:'copper',height:1.83,spread:1.46},
 {name:'violet',height:1.37,spread:1.59},
 {name:'frost',height:1.63,spread:1.48},
 {name:'honey',height:2.12,spread:1.50},
])
export const bloomLods=['','-mid','-far']
export const bloomAssets=cultivars.flatMap(({name})=>bloomLods.map(suffix=>'bloom-'+name+suffix))

// x, z, half-width, half-length, turn, dominant cultivar, number of plants, mature scale.
// The bends, bunkers and back of green receive distinct runs of colour with open gaps between them.
const beds={
 tee:[
  [-5.9,5.9,2.5,3.7,-.38,1,12,1.03],[4.9,9.2,2.7,4.0,.29,2,13,.98],
  [-10.0,13.0,2.8,5.1,-.32,3,14,1.08],[8.7,17.3,3.1,6.1,.31,0,15,1.16],
  [-14.1,24.5,3.4,5.1,-.2,0,13,1.11],[12.7,28.1,3.5,5.6,.24,1,17,.95],
  [-20,33.8,4.6,7.1,-.37,2,16,1.25],[16.3,39,3.2,6.8,-.15,3,11,1.05],
 ],
 walk:[
  [-19.4,49,4.9,8.3,.48,2,19,1.12],[19.0,53,3.0,5.7,.10,1,14,.95],
  [-19.1,73,4.6,8.6,-.14,0,19,1.11],[14.1,83,4.9,6.1,-.37,3,18,1.22],
  [-28.5,102,5.0,7.5,-.60,1,19,.96],[16.7,111,4.3,8.2,.35,0,20,1.23],
  [-31.1,129,4.6,7.7,.18,3,19,1.20],[17.2,136,3.9,6.5,.24,2,17,1.15],
 ],
 fairway:[
  [-30.3,150,3.7,8.4,-.31,3,21,1.13],[15.8,158,4.1,9.4,.4,1,20,1.13],
  [-34.2,172,4.9,8.4,.24,2,19,1.06],[14.4,177,3.2,5.2,-.35,0,13,1.02],
  [20.7,189.5,3.4,4.4,-.12,1,18,.90],[14.2,198,3.7,5.4,-.23,2,14,.98],
  [-31.0,197,4.5,8.8,.32,0,20,1.18],[-24.7,218.0,3.4,6.5,-.35,3,19,.98],
  [-22.5,230.5,4.1,4.8,.4,1,17,.91],[16.0,227.5,4.3,8.5,.18,0,19,1.12],
  [-33.0,249,3.9,8.6,-.41,2,17,1.15],[15.6,257.1,4.4,9.1,-.24,3,21,1.22],
  [-32.7,275,4.1,7.3,.43,1,17,.95],[14.7,287.5,4.6,8.1,.25,2,20,1.11],
  [-30.3,302,4.2,7.0,.20,0,18,1.14],[16.2,311,3.8,6.1,-.41,3,16,1.07],
 ],
 approach:[
  [-28,320,4.0,7.4,-.21,1,17,1.01],[21.8,326.0,3.5,6.2,.35,0,16,1.10],
  [-18.6,337.5,4.1,6.7,.52,2,17,1.04],[23.3,342.2,3.3,7.2,.13,3,18,1.05],
  [-12.1,347.0,2.8,3.7,-.24,1,15,.79],[-14.6,354,3.9,4.8,-.18,0,16,.98],
 ],
 green:[
  [-15.6,363.0,3.3,4.8,-.35,2,16,.95],[18.0,359.1,3.4,4.6,-.60,1,17,.95],
  [17.2,371.0,2.8,5.4,.38,0,15,1.05],[-15.1,375.7,3.8,4.3,-.5,1,17,1.10],
  [-4.1,382.0,3.6,2.1,-.18,2,14,1.06],[8.4,383.1,5.0,2.1,.21,3,15,1.14],
 ],
 terrace:[
  [-29.5,389.5,4.3,5.5,.65,0,17,1.15],[21.8,386.2,3.8,5.3,.36,2,18,1.20],
  [-47.5,401,4.1,9.5,-.75,1,21,1.28],[44.5,402,4.4,7.3,.72,3,19,1.23],
  [-61,409,5.3,8.2,-.60,3,21,1.32],[61,414.0,5.4,8.9,.48,2,19,1.15],
 ],
}
const paths=[]
for(const feature of courseFeatures.filter(f=>f.type==='path')){
 for(let i=1;i<feature.points.length;i++){
  const [ax,az]=feature.points[i-1],[bx,bz]=feature.points[i]
  if(Math.min(ax,bx)>74||Math.max(ax,bx)<-74||Math.min(az,bz)>423||Math.max(az,bz)<0)continue
  paths.push([ax,az,bx-ax,bz-az,1/Math.max(.001,(bx-ax)**2+(bz-az)**2)])
 }
}
const walkClearance=(x,z,radius)=>{
 for(const [ax,az,dx,dz,inv] of paths){
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)*inv))
  if((x-ax-dx*t)**2+(z-az-dz*t)**2<(radius+1.25)**2)return false
 }
 return true
}
function roughClearance(x,z,r){
 const diagonal=r*.708
 return zone(x,z)==='Rough' && zone(x-r,z)==='Rough' && zone(x+r,z)==='Rough' &&
   zone(x,z-r)==='Rough' && zone(x,z+r)==='Rough' &&
   zone(x-diagonal,z-diagonal)==='Rough' && zone(x+diagonal,z-diagonal)==='Rough' &&
   zone(x-diagonal,z+diagonal)==='Rough' && zone(x+diagonal,z+diagonal)==='Rough'
}
export function plantFlowerBorders(){
 let seed=138035419
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
 const sites=[],cells=new Map()
 const key=(x,z)=>Math.floor(x/2.6)+1024*Math.floor(z/2.6)
 function place(x,z,side,scale,angle,region){
  const plant=cultivars[side],radius=plant.spread*scale*.5
  if(!roughClearance(x,z,radius+.28)||!walkClearance(x,z,radius))return false
  // Preserve the tee camera's view down the first stretch of open ground.
  if(z<27 && x>Math.min(-1.7,-z*.22) && x<Math.max(1.55,z*.105))return false
  const k=key(x,z)
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
   const neighbours=cells.get(k+dx+dz*1024)
   if(neighbours)for(const p of neighbours){
    const gap=.78*(p.radius+radius)
    if((x-p.x)**2+(z-p.z)**2<gap*gap)return false
   }
  }
  const rooted={x,z,scale,angle,cultivar:side,radius,region}
  sites.push(rooted)
  if(!cells.has(k))cells.set(k,[])
  cells.get(k).push(rooted)
  return true
 }
 // Place real specimens at the edges of the tee composition. Short inner
 // plants make room for the golfer; taller heads sit in the back row.
 for(const [x,z,side,s] of [[-5.18,4.05,1,1.15],[-5.42,6.56,3,.93],[-6.62,5.15,0,1.21],[-4.69,6.62,2,.79],
   [1.83,9.25,1,1.11],[2.75,7.35,1,1.02],[3.55,8.85,2,1.20],[4.28,10.49,3,1.01],[2.40,10.73,0,.89]]){
  place(x,z,side,s,random()*6.2831853,'tee')
 }
 for(const [region,drifts] of Object.entries(beds))for(const [cx,cz,width,length,turn,main,count,maturity] of drifts){
  const c=Math.cos(turn),s=Math.sin(turn)
  for(let placed=0,attempt=0;placed<count && attempt<count*11;attempt++){
   const a=random()*6.2831853, r=Math.sqrt(random())
   const u=Math.cos(a)*width*r, v=Math.sin(a)*length*r
   const x=cx+u*c+v*s,z=cz-u*s+v*c
   const cultivar=random()<.63?main:(main+(random()<.67?1:3))%cultivars.length
   const scale=maturity*(.61+.65*random())*(1.03-.14*r)
   if(place(x,z,cultivar,scale,random()*6.2831853,region))placed++
  }
 }
 return sites
}

let landscape
export function estateFlowerSites(){return landscape??=plantFlowerBorders()}

// The GPU uses complementary screens of pixels while a specimen changes geometry.
// Projected height is measured as a fraction of viewport height, including zoom.
export function bloomWeights(projected,weights){
 const near=Math.min(1,Math.max(0,(projected-.192)/.055))
 const middle=Math.min(1,Math.max(0,(projected-.024)/.012))
 const far=Math.min(1,Math.max(0,(projected-.0021)/.0022))
 weights[0]=near
 weights[1]=(1-near)*middle
 weights[2]=(1-middle)*far
}
export function createFlowerField(height){
 const sites=estateFlowerSites().map(p=>({...p,soil:height(p.x,p.z)-.024*p.scale}))
 // Existing garden progression places the mature specimen on its actual planter rim.
 for(const [x,z,pot,cultivar] of [[1.98,6.08,1,1],[50,399,3.2,2]]){
  sites.push({x,z,scale:pot*.84,cultivar,angle:.21,soil:height(x,z)+.47*pot,radius:.5*pot,stage:2})
 }
 const capacities=cultivars.map((_,i)=>sites.filter(p=>p.cultivar===i).length)
 const batches=bloomAssets.map((_,i)=>({positions:new Float32Array(capacities[Math.floor(i/3)]*8),count:0}))
 for(const site of sites){
  site.cos=Math.cos(site.angle);site.sin=Math.sin(site.angle)
  const h=cultivars[site.cultivar].height*site.scale
  site.center=site.soil+.5*h
  site.bound=Math.hypot(h*.5,site.radius)+.12*site.scale
  site.height=h*(.94+.06*site.sin)
  site.level=-1;site.lastLevel=-1;site.changedAt=-Infinity
  // Slightly offset each transition so a whole row never changes mesh together.
  site.switchPoint=.5+.18*Math.sin(site.x*1.479+site.z*.917)
 }
 const weights=new Float32Array(3), previousMatrix=new Float32Array(16), lengths=new Float32Array(6)
 let previousStage=-1,lastAnchorX=NaN,lastAnchorZ=NaN,settling=false,previousTime=-Infinity
 function update(camera,vp,planes,stage,anchor,now=0){
  const ax=anchor?.x??Infinity,az=anchor?.z??Infinity
  let moved=stage!==previousStage || ax!==lastAnchorX || az!==lastAnchorZ
  if(!moved)for(let i=0;i<16;i++)if(vp[i]!==previousMatrix[i]){moved=true;break}
  if(!moved && (!settling || now===previousTime))return false
  const animate=now>=previousTime && now-previousTime<.45
  settling=false;previousTime=now
  previousMatrix.set(vp);previousStage=stage;lastAnchorX=ax;lastAnchorZ=az
  for(const b of batches)b.count=0
  for(let i=0;i<planes.length;i++){const p=planes[i];lengths[i]=Math.hypot(p[0],p[1],p[2])}
  const [ex,ey,ez]=camera.eye
  const focal=.5/Math.tan((camera.fov??52)*Math.PI/360)
  for(const s of sites){
   if(s.stage!=null && s.stage!==stage)continue
   let visible=true
   for(let j=0;j<planes.length;j++){
    const p=planes[j]
    if(p[0]*s.x+p[1]*s.center+p[2]*s.z+p[3]<-s.bound*lengths[j]){visible=false;break}
   }
   if(!visible)continue
   const distance=Math.hypot(s.x-ex,s.center-ey,s.z-ez)
   const projected=s.height*focal/Math.max(.1,distance)
   if(projected<.0021)continue
   // Leave room around both the active shot and a chase camera entering the rough.
   const cameraGap=Math.min(1,Math.max(0,(distance-s.bound-.50)/1.15))
   const shotGap=Math.min(1,Math.max(0,(Math.hypot(s.x-ax,s.z-az)-s.radius-1.9)/1.2))
   const clear=Math.min(cameraGap,shotGap)
   if(clear<=0)continue
   bloomWeights(projected,weights)
   const hold=.075
   const nearAt=s.switchPoint+(s.level===0?-hold:hold)
   const middleAt=s.switchPoint+(s.level===1?-hold:hold)
   const desired=weights[0]>nearAt?0:(weights[0]>0||weights[1]>middleAt?1:2)
   if(s.level!==desired){
    s.lastLevel=s.level;s.level=desired;s.changedAt=animate?now:-Infinity
   }
   // Finish every transition in time, even after the camera stops. Static
   // close-ups must use one solid mesh and show the coloured flower surfaces.
   const mix=s.lastLevel>=0?Math.max(0,Math.min(1,(now-s.changedAt)/.14)):1
   if(mix<1)settling=true
   const farVisibility=Math.min(1,weights[0]+weights[1]+weights[2])
   let from=0
   for(let level=0;level<3;level++){
    const coverage=(level===s.level?mix:0)+(level===s.lastLevel?1-mix:0)
    const w=coverage*clear*farVisibility
    if(w<=0)continue
    const batch=batches[3*s.cultivar+level],data=batch.positions,at=batch.count++*8
    data[at]=s.x;data[at+1]=s.soil;data[at+2]=s.z;data[at+3]=s.scale
    data[at+4]=s.sin;data[at+5]=s.cos;data[at+6]=from;data[at+7]=Math.min(1,from+w);from+=w
   }
  }
  return true
 }
 return {batches,update}
}
