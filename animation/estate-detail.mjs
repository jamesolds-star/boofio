// Shared by the WebGL palettes and the GLB animation baker. Each eyelid strip
// carries a travel vector measured between this model's corresponding lid edges.
import {elbowContour} from './boofio-elbow-contour.mjs'

const neutral=[0,0,0,1]
const zero=[0,0,0]
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
const smooth=(lo,hi,x)=>{const t=clamp((x-lo)/(hi-lo));return t*t*(3-2*t)}
const bell=(lo,pk,hi,t)=>smooth(lo,pk,t)*(1-smooth(pk,hi,t))
const plus=(a,b)=>a.map((x,i)=>x+b[i])
const scale=(a,f)=>a.map(x=>x*f)
function axisAngle(a,angle){
 const t=angle/2
 return [a[0]*Math.sin(t),a[1]*Math.sin(t),a[2]*Math.sin(t),Math.cos(t)]
}
function partialRotation(q,f){
 const sign=q[3]<0?-1:1,len=Math.hypot(q[0],q[1],q[2])
 if(len<1e-8)return neutral
 return axisAngle(q.slice(0,3).map(v=>v/len*sign),f*2*Math.atan2(len,Math.abs(q[3])))
}

function signals(clip,phase,time,reduced){
 const idle=clip==='Idle',birdie=clip==='Result_birdie',bogey=clip==='Result_bogey'
 const result=clip.startsWith('Result')
 const t=((time%8.4)+8.4)%8.4
 const blink=idle?Math.max(bell(2.59,2.69,2.84,t),bell(6.02,6.125,6.28,t)):
  result?bell(.27,.32,.40,phase):bell(.86,.9,.96,phase)
 const glance=idle?(smooth(.5,.94,t)-smooth(1.7,2.22,t))*.86-(smooth(4.25,4.47,t)-smooth(4.75,5.23,t))*.56:
  result?Math.sin(Math.PI*phase)*.32:smooth(.69,.94,phase)
 const smile=result?bell(.025,.43,1,phase)*(birdie?1:bogey?-.64:.48):
  idle?.15*Math.sin(t/8.4*Math.PI*2):.16*Math.sin(phase*Math.PI)
 const brow=idle?.16+.64*glance:result?(birdie?.86:bogey?-.68:.24)*Math.sin(Math.PI*phase):
  -.28*bell(.16,.63,.84,phase)+.53*smooth(.77,.96,phase)
 return {blink:reduced?0:blink,glance:reduced?0:glance,smile:reduced?0:smile,brow:reduced?0:brow}
}

export function detailFrameKey({clip='Idle',phase=0,time=0,reducedMotion=false}={}){
 return clip+':'+(clip==='Idle'?Math.floor((reducedMotion?0:time)*30+.000001):phase)+':'+Boolean(reducedMotion)
}

export function createDetailPose(helperNodes){
 const rest=helperNodes.map(n=>({name:n.name,translation:[...n.translation],role:n.extras.boofioDetail}))
 // The closed lid seam lies near the surface of the rounded eyes. They
 // need the globe to settle behind the hood while its skin travels.
 const retreat=Object.fromEntries(['L','R'].map(side=>{
  const globe=rest.find(n=>n.role.role==='eye'&&n.role.side===side).translation
  const edge=rest.find(n=>n.name===side+'_lid_upper_04').translation
  return [side,scale(edge.map((v,i)=>v-globe[i]),-.34)]
 }))
 return function sample(joints,{clip='Idle',phase=0,time=0,reducedMotion=false}={}){
  if(clip==='Idle')time=Math.floor(time*30+.000001)/30
  const {blink,glance,smile,brow}=signals(clip,phase,time,reducedMotion)
  const arms=elbowContour(joints,{clip,phase,time})
  return rest.map(node=>{
   const info=node.role,sgn=info.side==='L'?1:-1
   let displacement=zero,rotation=neutral
   switch(info.role){
    case 'lid':{
     // Follow the convex cornea while travelling from the open seam to the
     // closed seam. Both eyes close fully, with a slight timing asymmetry.
     const b=blink+(sgn>0?.034:-.034)*Math.sin(Math.PI*blink)
     displacement=plus(scale(info.travel,b),scale(info.outward,.0026*Math.sin(Math.PI*b)))
     break
    }
    case 'eye':
     rotation=axisAngle([.10,.995,0],.062*glance)
     displacement=scale(retreat[info.side],blink*blink)
     break
    case 'brow':
     displacement=[sgn*.0009*brow,(info.outer?.0064:.0038)*(sgn>0?1:.70)*brow-.0017*blink,.0009*brow]
     break
    case 'smile':
     displacement=[sgn*.0045*smile,.0072*smile,.0019*smile]
     break
    case 'cheek':
     displacement=[sgn*.0016*smile,.0038*smile+.0017*blink,.0025*smile]
     break
    case 'jaw':
     rotation=axisAngle([1,0,0],.048*Math.max(0,smile)+.012*Math.min(0,smile))
     break
    case 'upperContour':
    case 'foreContour':{
     const part=arms?.[info.side]?.[info.role==='upperContour'?'upper':'fore']
     if(part){rotation=part.rotation;displacement=part.translation}
     break
    }
    case 'twist':{
     // Distribute the wrist's remaining axial rotation along the forearm.
     // The five fingers and the solved wrist retain their original transforms.
     const q=joints[sgn>0?23:40].rotation
     const twist=clamp(2*Math.atan2(q[0]*(q[3]<0?-1:1),Math.abs(q[3])),-1.05,1.05)
     rotation=axisAngle([1,0,0],twist*(info.part===0?.24:.57))
     break
    }
    case 'sleeve':
     // Relative to its moving upper-arm parent, the sleeve travels partway
     // back toward the clavicle's orientation, rounding the shoulder seam.
     rotation=partialRotation(joints[sgn>0?21:38].rotation,-.25)
     break
   }
   return {name:node.name,translation:plus(node.translation,displacement),rotation}
  })
 }
}
