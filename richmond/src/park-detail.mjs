// Original botanical cards surround the mapped crowns in world space. A passing
// camera sees parallax between outer boughs, the inner crown and its woody limbs.
import {height,zone} from './real-course.mjs'

function sequence(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296}
}
function foliageCard(mesh,x,y,z,w,h,cell,tone,flipped,kind,lever=0){
 const c=cell%2,r=Math.floor(cell/2),inset=.021
 const put=(u,v)=>{
  const tx=(c+inset+(flipped?1-u:u)*(1-2*inset))*.5,ty=(r+inset+(1-v)*(1-2*inset))*.5
  mesh.push(x,y,z,(u-.5)*w,(kind===8?v-.5:v)*h,kind===8?lever:8256,tx,ty,tone,kind)
 }
 put(0,0);put(1,0);put(1,1);put(0,0);put(1,1);put(0,1)
}
export function appendCrownVolumes(mesh,plants,timber){
 const rand=sequence(98372),turn=Math.PI*(3-Math.sqrt(5))
 for(const {x,y,z,h,w,species} of plants){
  if(species>2)continue
  const toRoute=Math.hypot(x,Math.max(0,-z,z-373))
  const near=toRoute<89,hero=toRoute<49
  const birch=species===1,count=hero?(birch?39:47):near?(birch?21:27):toRoute<190?12:5,phase=rand()*6.283
  const shape=rand(),swell=.73+.34*rand()
  function limb(a,b,ra,rb,color,sides){
   const start=mesh.length;timber(mesh,a,b,ra,rb,color,2.025,sides)
   for(let i=start;i<mesh.length;i+=10)mesh[i+9]=18+Math.max(0,mesh[i+1]-y)
  }
  if(near){
   const bend=(rand()-.5)*w*.13,drift=(rand()-.5)*w*.1
   const trunk=[x+bend,y+h*.38,z+drift]
   const bark=birch?[.63,.59,.47]:[.255,.212,.145]
   limb([x,y-.04,z],trunk,h*(birch?.014:.023),h*.011,bark,hero?7:5)
   for(let j=0;j<5;j++){
    const a=phase+j*turn,r=.19*w*(.8+.3*rand()),c=Math.cos(a),s=Math.sin(a)
    const tip=[x+c*r,y+h*(.48+.19*rand()),z+s*r]
    const joint=[x+c*r*.48+bend*.6,y+h*(.40+.08*rand()),z+s*r*.48+drift*.6]
    limb(trunk,joint,h*.011,h*.0065,bark,5)
    limb(joint,tip,h*.0065,h*.002,bark,5)
    if(hero){
     const elbow=[tip[0]+c*w*.061,tip[1]+h*.034,tip[2]+s*w*.071]
     const end=[elbow[0]+(c+s*.6)*w*.062,elbow[1]+h*.046,elbow[2]+(s-c*.6)*w*.064]
     limb(tip,elbow,h*.0032,h*.0019,bark,4);limb(elbow,end,h*.0019,h*.00055,bark,4)
    }
   }
  }
  for(let j=0;j<count;j++){
   // Sample a slightly flattened shell. The light-facing edge and upper crowns are warmer.
   const t=(j+.5)/count,lat=-.79+1.77*t,r=Math.sqrt(Math.max(.03,1-lat*lat))
   const a=phase+j*turn+(rand()-.5)*.36, dx=Math.cos(a)*r,dz=Math.sin(a)*r
   // The same mapped crown can have a spreading shoulder on one side and a high fork on the other.
   const lobe=.97+.12*Math.sin(3*a+shape*6.28)+.055*Math.sin(5*a-.5)
   const radius=.396*w*(.83+.27*rand())*(birch?.80:1)*lobe
   const cy=y+h*(.664+.299*lat+.046*Math.sin(a*2+shape*3.8)*r)+(rand()-.5)*.059*h
   const cw=w*(.24+.15*rand())*(near?.96:1.32)*swell,ch=h*(birch?.31:.255)*(.85+.38*rand())
   const exposure=.865+.253*lat+.268*dx+.156*dz+.08*rand()
   foliageCard(mesh,x+dx*radius,cy,z+dz*radius,cw,ch,birch?1:0,exposure,rand()<.5,8,cy-y)
  }
 }
}
export function appendMeadow(mesh){
 const rand=sequence(19173)
 function spray(x,z,n,radius,patchSize,flowers){
  for(let i=0;i<n;i++){
   const angle=rand()*6.283,r=Math.sqrt(rand())*radius,px=x+r*Math.cos(angle),pz=z+r*Math.sin(angle)
   if(zone(px,pz)!=='Rough'||(pz<55&&Math.abs(px)<5.0))continue
   const h=patchSize*(.46+.75*rand()),w=h*(1.3+.89*rand())
   foliageCard(mesh,px,height(px,pz)-h*.04,pz,w,h,flowers&&rand()<.16?3:2,.82+.31*rand(),rand()<.5,9)
  }
 }
 // Close to the mown tee, grass remains low. Taller stems and flowers belong to the bank.
 for(let j=0;j<164;j++){
  const side=rand()<.49?-1:1
  const x=side*(4.3+rand()*17),z=-8+rand()*46
  spray(x,z,8,1.7+rand()*2.4,(.10+rand()*.22)*(.64+.36*Math.min(1,Math.abs(x)/13)),j%6===0)
 }
 // Banks around the three mapped sand hazards and the putting-green approach.
 for(const [cx,cz,spread] of [[12,188,14],[-19,222,14],[-4,348,15],[0,365,21]]){
  for(let j=0;j<96;j++){
   const a=rand()*6.283,r=(.5+rand())*spread
   spray(cx+r*Math.cos(a),cz+r*Math.sin(a),9,1.2+rand()*2,.105+rand()*.15,j%5===0)
  }
 }
 for(let i=0;i<245;i++)spray((rand()-.5)*135,-12+rand()*425,9,1.4+rand()*2.7,.12+rand()*.21,i%6===0)
}

// A thorn and dogwood understory frames the back tee without moving the mapped
// trees or the playing surface. Woody limbs join at each fork all the way to the twigs.
export function appendVergeShrubs(mesh,plants,timber){
 const rand=sequence(228)
 for(const {x,y,z,h,w,hero} of plants){
  if(!hero||h<=1.27)continue
  const phase=rand()*6.283,base=[x,y,z],bark=[.245,.193,.137],small=[.317,.252,.159]
  function link(a,b,r1,r2,pale=false){
   const start=mesh.length;timber(mesh,a,b,r1,r2,pale?small:bark,2.025,5)
   for(let i=start;i<mesh.length;i+=10)mesh[i+9]=18+Math.max(0,mesh[i+1]-y)
  }
  for(let j=0;j<8;j++){
   const a=phase+j*2.39996,len=(.58+.40*rand())*w*.50
   const tx=Math.cos(a)*len,tz=Math.sin(a)*len,top=h*(.48+.50*rand())
   const knee=[x+tx*.18,y+top*.28,z+tz*.18],fork=[x+tx*.52,y+top*.49,z+tz*.45]
   link(base,knee,h*.034,h*.023);link(knee,fork,h*.023,h*.015)
   for(let k=0;k<4;k++){
    const side=(k-1.45)*.26
    const mid=[x+tx*.82-tz*side*.52,y+top*(.61+.19*rand()),z+tz*.80+tx*side*.53]
    const tip=[x+tx-tz*side,y+top*(.81+.20*rand()),z+tz+tx*side]
    link(fork,mid,h*.013,h*.007);link(mid,tip,h*.007,h*.0018,true)
    // Inner, cooler leaf masses connect neighbouring tips around the visible branches.
    for(let t=0;t<2;t++){
     const u=.18+.50*rand(),wx=mid[0]+(tip[0]-mid[0])*u+(rand()-.5)*w*.12
     const wz=mid[2]+(tip[2]-mid[2])*u+(rand()-.5)*w*.09,wy=mid[1]+(tip[1]-mid[1])*u
     foliageCard(mesh,wx,wy,wz,(.19+.047*rand())*w,(.22+.045*rand())*h,0,
                 .68+.19*Math.cos(a-.32)+.07*t,rand()<.5,8,wy-y)
    }
    for(let t=0;t<3;t++){
     const leafX=tip[0]+(rand()-.48)*.17*w,leafZ=tip[2]+(rand()-.5)*.13*w
     const leafY=tip[1]+(rand()-.34)*h*.125
     link(tip,[leafX,leafY,leafZ],h*.0026,h*.00075,true)
     foliageCard(mesh,leafX,leafY,leafZ,(.112+.083*rand())*w,(.12+.092*rand())*h,0,
       .61+.139*(1+Math.cos(a))+.125*rand()+(leafY-y)/h*.15,rand()<.5,8,leafY-y)
    }
   }
  }
 }
}

// Curved, rooted ribbons catch light from either face in the rough. Their top vertices
// carry the lever arm used by the same wind field as the tree crowns.
export function appendFescue(mesh){
 const rand=sequence(60118)
 const clusters=[]
 // Keep the close bank under the sight line and allow taller seed heads in the distant rough.
 function patch(cx,cz,rx,rz,count,scale){
  for(let i=0;i<count;i++){
   const a=rand()*Math.PI*2,r=Math.sqrt(rand()),x=cx+r*rx*Math.cos(a),z=cz+r*rz*Math.sin(a)
   if(zone(x,z)!=='Rough')continue
   clusters.push([x,z,scale*(.57+.76*rand()),rand()])
  }
 }
 // These are artistic low grasses in the unsurveyed understory, not new mapped hazards.
 for(const [x,z,rx,rz,n,h] of [[-6.0,2.1,4.5,11,230,.23],[6.9,3.7,3.8,9,200,.18],[-12,18,5,13,110,.34],
  [10,13,5.2,12,125,.28],[-18,32,9,13,100,.32],[18,37,9,15,105,.30],[24,185,11,15,165,.32],
  [-27,218,12,15,160,.27],[-15,346,7,12,145,.24],[15,360,8,12,165,.21],[-17,370,10,15,120,.29],[5,384,18,8,140,.28]])patch(x,z,rx,rz,n,h)
 for(const [x,z,scale,warmth] of clusters){
  const ground=height(x,z)-.008,bladeCount=3+Math.floor(rand()*3),phase=rand()*6.283
  for(let j=0;j<bladeCount;j++){
   const angle=phase+2.39996*j+(rand()-.5)*.65,dx=Math.cos(angle),dz=Math.sin(angle)
   const reach=scale*(.22+.77*rand()),heightTip=scale*(.40+.78*rand()),half=scale*(.016+.019*rand())
   const rootX=x+dx*scale*(.025+.13*rand()),rootZ=z+dz*scale*(.025+.13*rand())
   const sunSide=.5+.5*(dx*.864+dz*.503)
   const base=[.228+.075*warmth,.307+.060*warmth,.163+.032*warmth]
   const tip=[.410+.268*warmth+.076*sunSide,.496+.128*warmth+.054*sunSide,.230+.090*warmth]
   const vertex=(t,side)=>{
    const width=half*(1-.80*t)*(t===1?0:1),curve=reach*(.23*t+.77*t*t)
    const col=base.map((a,i)=>a+(tip[i]-a)*(.16+.84*t))
    return [rootX+dx*curve+dz*width*side,ground+t*heightTip,rootZ+dz*curve-dx*width*side,
     -dz*.64,.768,dx*.64,...col,54+t*heightTip]
   }
   const a=vertex(0,1),b=vertex(0,-1),m=vertex(.55,1),n=vertex(.55,-1),t=vertex(1,0)
   mesh.push(...a,...b,...m,...b,...n,...m,...m,...n,...t)
  }
 }
}
