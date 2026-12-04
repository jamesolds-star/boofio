// The course spans this rectangle in world metres. Red stores direct-light occlusion.
export const plantShadowWidth = 1536
export const plantShadowHeight = 2048
export const plantShadowBounds = { x:-288, z:-144, width:576, depth:720 }

function shadowHash(x,z){
 let value=Math.imul(x,0x1f1f1f1f)^Math.imul(z,0x6c8e9cf5)
 value=Math.imul(value^(value>>>16),0x45d9f3b)
 return ((value^(value>>>16))>>>0)/4294967295
}
function shadowNoise(x,z){
 const ix=Math.floor(x),iz=Math.floor(z)
 let u=x-ix,v=z-iz
 u=u*u*(3-2*u);v=v*v*(3-2*v)
 const a=shadowHash(ix,iz),b=shadowHash(ix+1,iz)
 const c=shadowHash(ix,iz+1),d=shadowHash(ix+1,iz+1)
 return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v
}
export function bakePlantShadows(plants){
 const sizeX=plantShadowWidth,sizeZ=plantShadowHeight,rect=plantShadowBounds
 const mask=new Uint8Array(sizeX*sizeZ)
 const sx=sizeX/rect.width, sz=sizeZ/rect.depth
 const rayX=-.86425,rayZ=-.50305 // Horizontal projection of the same sun used by the course shader.
 function stamp(x,z,along,across,strength,seed,irregular){
  const extentX=Math.abs(rayX*along)+Math.abs(rayZ*across)
  const extentZ=Math.abs(rayZ*along)+Math.abs(rayX*across)
  const x0=Math.max(0,Math.floor((x-extentX-rect.x)*sx))
  const x1=Math.min(sizeX-1,Math.ceil((x+extentX-rect.x)*sx))
  const z0=Math.max(0,Math.floor((z-extentZ-rect.z)*sz))
  const z1=Math.min(sizeZ-1,Math.ceil((z+extentZ-rect.z)*sz))
  for(let j=z0;j<=z1;j++){
   const dz=rect.z+(j+.5)/sz-z
   for(let i=x0;i<=x1;i++){
    const dx=rect.x+(i+.5)/sx-x
    const u=(dx*rayX+dz*rayZ)/along,v=(dz*rayX-dx*rayZ)/across
    const q=u*u+v*v
    if(q>1)continue
    let opacity=Math.min(1,(1-q)*2.7)*strength
    if(irregular){
     const foliage=shadowNoise(dx*1.38+seed,dz*1.38+seed*.7)
     const crown=shadowNoise(u*2.44+seed,v*2.44-seed)
     opacity*=Math.max(.06,Math.min(1,.09+.94*foliage+.57*crown-.35*q))
    }
    const index=j*sizeX+i
    mask[index]+=Math.round((255-mask[index])*opacity)
   }
  }
 }
 for(const plant of plants){
  const {x,z,w,h,species}=plant
  if(!(w>0&&h>0))continue
  const seed=shadowHash(Math.round(x*7),Math.round(z*11))*64
  const isTree=species<3
  // Project crowns from their centre height and preserve gaps near trunks.
  const offset=h*(isTree?1.60:1.05)
  const length=Math.max(.23,isTree?Math.max(.63*w,1.03*h):.42*w+.56*h)
  const width=Math.max(.18,w*(isTree?.47:.43))
  if(isTree && Math.abs(x)<65 && (z<45||z>310)){
   // Distinct projected lobes keep the near tee and green shadow edges dappled.
   stamp(x+offset*rayX,z+offset*rayZ,length*.90,width*.79,.37,seed,true)
   for(let j=0;j<12;j++){
    const angle=j*2.399963+seed,spread=.3+.60*shadowHash(j,Math.round(seed*10))
    const u=Math.cos(angle)*length*.75*spread,v=Math.sin(angle)*width*.88*spread
    stamp(x+offset*rayX+u*rayX-v*rayZ,z+offset*rayZ+u*rayZ+v*rayX,
     length*.40,width*.45,.77,seed+j*1.37,true)
   }
  }else stamp(x+offset*rayX,z+offset*rayZ,length,width,isTree?.94:.66,seed,true)
  stamp(x+.13*h*rayX,z+.13*h*rayZ,Math.max(.26,w*(isTree?.18:.37)),
    Math.max(.19,w*(isTree?.11:.33)),isTree?.68:.45,seed,false)
 }
 return mask
}
