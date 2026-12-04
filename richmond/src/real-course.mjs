import {estateBackdrop} from '../../estate/backdrop.mjs'
import {sourceFrame,mappedFeatures,landGrid,greenGrid} from './richmond-data.mjs'

export const tee={x:0,z:0}
export const pin={x:0,z:sourceFrame.length}
export const bounds={minX:-64,maxX:64,minZ:-22,maxZ:391}
export const terrainBounds={minX:-246,maxX:230,minZ:-138,maxZ:538}
export const playBounds={minX:-103,maxX:103,minZ:-35,maxZ:405}
export const hole={
  name:'Prince’s Course', venue:'Richmond Park', city:'London', country:'England',
  number:8, par:4, metres:Math.round(sourceFrame.length), mappedMetres:sourceFrame.length,
  cardYards:{white:402,yellow:379,red:361}, teeLatitude:sourceFrame.teeWGS84[1],
  teeLongitude:sourceFrame.teeWGS84[0], bearingDegrees:sourceFrame.bearing, wind:[0,0],
  teeElevation:sourceFrame.teeElevation,pinElevation:sourceFrame.pinElevation
}
export const courseFeatures=mappedFeatures

// E/N metres in OS National Grid (EPSG:27700); x is right of the tee-to-pin line.
export function toBritishNationalGrid(x,z){
 const [e,n]=sourceFrame.origin,[fx,fz]=sourceFrame.forward,[rx,rz]=sourceFrame.right
 return [e+x*rx+z*fx,n+x*rz+z*fz]
}

function samples(grid){
 const bytes=Uint8Array.from(atob(grid.data),character=>character.charCodeAt(0))
 const dv=new DataView(bytes.buffer)
 const values=new Float32Array(grid.width*grid.height)
 for(let i=0;i<values.length;i++)values[i]=dv.getInt16(i*2,true)*.01
 return {...grid,values}
}
const ground=samples(landGrid),fine=samples(greenGrid)
function interpolate(grid,x,z){
 const u=Math.max(0,Math.min(grid.width-1,(x-grid.x0)/grid.step))
 const v=Math.max(0,Math.min(grid.height-1,(z-grid.z0)/grid.step))
 const col=Math.min(grid.width-2,Math.floor(u)),row=Math.min(grid.height-2,Math.floor(v))
 const dx=u-col,dz=v-row, a=row*grid.width+col,b=a+grid.width,s=grid.values
 return ((1-dx)*s[a]+dx*s[a+1])*(1-dz)+((1-dx)*s[b]+dx*s[b+1])*dz
}
export function height(x,z){
 const coarse=interpolate(ground,x,z)
 const edge=Math.min(x-fine.x0,fine.x0+fine.width-1-x,z-fine.z0,fine.z0+fine.height-1-z)
 if(edge<=0)return coarse+estateBackdrop(x,z)
 const weight=Math.min(1,edge/2)
 return coarse+(interpolate(fine,x,z)-coarse)*weight+estateBackdrop(x,z)
}
export function normal(x,z){
 const dx=(height(x+.5,z)-height(x-.5,z)), dz=(height(x,z+.5)-height(x,z-.5))
 const len=Math.hypot(dx,1,dz)
 return [-dx/len,1/len,-dz/len]
}

function bbox(points){
 const xs=points.map(p=>p[0]),zs=points.map(p=>p[1])
 return {minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)}
}
const greenWay=courseFeatures.find(f=>f.osmId==='w793278544')
const fairwayWay=courseFeatures.find(f=>f.osmId==='w793278545')
export const greenBounds=bbox(greenWay.points)
export const bunkers=courseFeatures.filter(f=>f.primary&&f.type==='bunker').map(f=>{
 const b=bbox(f.points)
 return {x:(b.minX+b.maxX)/2,z:(b.minZ+b.maxZ)/2,rx:(b.maxX-b.minX)/2,
         rz:(b.maxZ-b.minZ)/2,turn:0,points:f.points,osmId:f.osmId}
})

const cell=24,pad=12
const index=new Map()
function block(i,j){return (i+1024)*2048+j+1024}
for(const feature of courseFeatures){
 if(!['tee','green','fairway','bunker','water'].includes(feature.type))continue
 const b=bbox(feature.points), candidate={...feature,bbox:b}
 for(let i=Math.floor((b.minX-pad)/cell);i<=Math.floor((b.maxX+pad)/cell);i++){
  for(let j=Math.floor((b.minZ-pad)/cell);j<=Math.floor((b.maxZ+pad)/cell);j++){
   const key=block(i,j)
   if(!index.has(key))index.set(key,[])
   index.get(key).push(candidate)
  }
 }
}
const empty=[]
function nearby(x,z){return index.get(block(Math.floor(x/cell),Math.floor(z/cell)))||empty}
function outside(f,x,z,margin=0){
 const b=f.bbox
 return x<b.minX-margin||x>b.maxX+margin||z<b.minZ-margin||z>b.maxZ+margin
}
function pointInside(points,x,z){
 let inside=false
 for(let i=1;i<points.length;i++){
  const [ax,az]=points[i-1],[bx,bz]=points[i]
  if((az>z)!==(bz>z)&&x<ax+(z-az)*(bx-ax)/(bz-az))inside=!inside
 }
 return inside
}
// Signed distance in metres to a mapped polygon, negative inside.
function segmentDistance(f,x,z){
 let nearest=Infinity, inside=false
 const points=f.points
 for(let i=1;i<points.length;i++){
  const [ax,az]=points[i-1],[bx,bz]=points[i],dx=bx-ax,dz=bz-az
  if((az>z)!==(bz>z)&&x<ax+(z-az)*dx/dz)inside=!inside
  const denom=dx*dx+dz*dz
  const t=denom?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/denom)):0
  const ex=x-ax-t*dx,ez=z-az-t*dz
  nearest=Math.min(nearest,ex*ex+ez*ez)
 }
 return (inside?-1:1)*Math.sqrt(nearest)
}
function surfaceDistance(type,x,z,margin=pad){
 let best=Infinity
 for(const f of nearby(x,z)){
  if(f.type!==type||outside(f,x,z,margin))continue
  best=Math.min(best,segmentDistance(f,x,z))
 }
 return best
}
export function fairwayMask(x,z){
 const d=surfaceDistance('fairway',x,z,2)
 return Math.max(0,Math.min(1,.55-d*.55))
}
export function teeMask(x,z){
 const d=surfaceDistance('tee',x,z,1)
 return Math.max(0,Math.min(1,.56-d))
}
export function greenRadius(x,z){return Math.max(0,Math.min(5,1+surfaceDistance('green',x,z)/10))}
export function sandRadius(x,z){return Math.max(0,Math.min(5,1+surfaceDistance('bunker',x,z)/6))}
export function zone(x,z){
 let fairway=false,teeBox=false,green=false
 const features=nearby(x,z)
 for(const f of features){
  if(outside(f,x,z)||!pointInside(f.points,x,z))continue
  if(f.type==='water')return 'Water'
  if(f.type==='bunker')return 'Bunker'
  if(f.type==='green')green=true
  if(f.type==='tee')teeBox=true
  if(f.type==='fairway')fairway=true
 }
 if(green)return 'Green'
 if(teeBox)return 'Tee'
 // A narrow modelled apron makes a playable transition at the mapped edge.
 if(surfaceDistance('green',x,z,1)<=1)return 'Fringe'
 return fairway?'Fairway':'Rough'
}
// Horizontal chord midpoints keep aiming suggestions inside the actual fairway.
export function centre(z){
 const hits=[]
 for(let i=1;i<fairwayWay.points.length;i++){
  const [ax,az]=fairwayWay.points[i-1],[bx,bz]=fairwayWay.points[i]
  if((az>z)!==(bz>z))hits.push(ax+(z-az)*(bx-ax)/(bz-az))
 }
 if(hits.length>=2){
  hits.sort((a,b)=>a-b)
  let low=hits[0],high=hits[1]
  for(let i=2;i+1<hits.length;i+=2){if(hits[i+1]-hits[i]>high-low){low=hits[i];high=hits[i+1]}}
  return (low+high)/2
 }
 return 0
}
// Compatibility with the original coastal renderer. Only actual mapped water is wet ground here.
export function shore(x,z){return surfaceDistance('water',x,z,12)}
export function coast(){return 1e6}
