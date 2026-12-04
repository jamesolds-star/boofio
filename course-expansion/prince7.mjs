// Staged cartography for Prince’s 7. World x is right of the hole axis, z heads to the pin.
// elevation returns absolute metres ODN. height returns metres relative to the mapped tee.
import { data } from './prince7-data.mjs'

export const frame = data.frame
export const tee = Object.freeze({x:0,z:0})
export const pin = Object.freeze({x:0,z:frame.length})
export const bounds = Object.freeze(data.bounds)
export const geometry = data.geometry
export const card = Object.freeze({
  venue:'Richmond Park',course:'Prince’s Course',hole:7,
  white:{yards:430,par:4,strokeIndex:1},
  yellow:{yards:409,par:4,strokeIndex:1},
  red:{yards:403,par:5,strokeIndex:7},
})
const grid=data.elevation
const packed=atob(grid.cmBase64)
const bytes=Uint8Array.from(packed,c=>c.charCodeAt(0))
const cells=new DataView(bytes.buffer)
export function inside(x,z) {
  return Number.isFinite(x)&&Number.isFinite(z)&&x>=bounds.minX&&x<=bounds.maxX&&z>=bounds.minZ&&z<=bounds.maxZ
}
export function toBritishGrid(x,z){
  return [frame.teeEN[0]+x*frame.right[0]+z*frame.forward[0],frame.teeEN[1]+x*frame.right[1]+z*frame.forward[1]]
}
function sample(x,z){
  const [e,n]=toBritishGrid(x,z),sx=e-grid.centerWest,sy=grid.centerNorth-n
  const i=Math.floor(sx),j=Math.floor(sy)
  if(!Number.isFinite(sx)||!Number.isFinite(sy)||i<0||j<0||i+1>=grid.width||j+1>=grid.height)return null
  const fx=sx-i, fy=sy-j
  const first=(j*grid.width+i)*2
  const a=cells.getInt16(first,true),b=cells.getInt16(first+2,true)
  const c=cells.getInt16(first+grid.width*2,true),d=cells.getInt16(first+grid.width*2+2,true)
  return ((1-fy)*(a+(b-a)*fx)+fy*(c+(d-c)*fx))/100
}
const originODN=sample(0,0)
export function elevation(x,z){return inside(x,z)?sample(x,z):null}
export function height(x,z){const e=elevation(x,z);return e===null?null:e-originODN}
export function normal(x,z){
  if(!inside(x,z))return null
  const dx=sample(x+.5,z)-sample(x-.5,z),dz=sample(x,z+.5)-sample(x,z-.5)
  const length=Math.hypot(dx,1,dz)
  return [-dx/length,1/length,-dz/length]
}
function containsPolygon(poly,x,z){
  let isInside=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [a,b]=poly[i],[c,d]=poly[j]
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)isInside=!isInside
  }
  return isInside
}
const priority=[['green','Green'],['bunker','Bunker'],['tee','Tee'],['fairway','Fairway']]
export function zone(x,z){
  if(!inside(x,z))return null
  for(const [key,label] of priority)for(const f of geometry)if(f.kind===key&&containsPolygon(f.local_m,x,z))return label
  return 'Rough'
}
