// Two cosmetic skin helpers turn the arm around its shoulder-to-wrist line.
// The existing wrist, its five fingers and the club stay on their original tracks.
const chain = [[2,1],[3,2],[4,3],[20,4],[21,20],[22,21],[23,22],[37,4],[38,37],[39,38],[40,39]]
const mul=([x,y,z,w],[a,b,c,d])=>[w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
const inv=([x,y,z,w])=>[-x,-y,-z,w]
const rotate=(q,v)=>mul(mul(q,[...v,0]),inv(q)).slice(0,3)
const add=(a,b)=>a.map((v,i)=>v+b[i])
const sub=(a,b)=>a.map((v,i)=>v-b[i])
function world(joints) {
 const out=[]
 out[0]={p:joints[0].translation,q:joints[0].rotation}
 for(const [i,parent] of [[1,0],...chain]){
   const j=joints[i],b=out[parent]
   out[i]={q:mul(b.q,j.rotation),p:add(b.p,rotate(b.q,j.translation))}
 }
 return out
}
function localOffset(node,pivot,turn){
 const qinv=inv(node.q)
 const position=add(pivot,rotate(turn,sub(node.p,pivot)))
 return {rotation:mul(mul(qinv,turn),node.q),translation:rotate(qinv,sub(position,node.p))}
}
export function elbowContour(joints,{clip='Idle',phase=0}={}){
 if(clip.startsWith('Result') || (clip!=='Idle' && phase>=.45))return null
 const t=Math.max(0,Math.min(1,(phase-.055)/.395))
 const fade=clip==='Idle'?1:1-t*t*(3-2*t)
 const w=world(joints)
 const result={}
 for(const [side,upper,fore,hand,maxDegrees] of [['L',21,22,23,45],['R',38,39,40,-30]]){
   const s=w[upper],f=w[fore],axis=sub(w[hand].p,s.p)
   const length=Math.hypot(...axis)
   if(length<1e-5)continue
   const half=fade*maxDegrees*Math.PI/360
   const turn=[...axis.map(x=>Math.sin(half)*x/length),Math.cos(half)]
   result[side]={upper:localOffset(s,s.p,turn),fore:localOffset(f,s.p,turn)}
 }
 return result
}
