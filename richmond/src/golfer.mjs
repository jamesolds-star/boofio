import { height } from './course.mjs'
// Marlow Finch is an original sculpted arcade golfer. Local +Z points from the player to the ball.
const SKIN=2.12, KNIT=2.23, TWILL=2.33, METAL=2.42
const TAU=Math.PI*2
const addP=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
const subP=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const scaleP=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const normP=v=>scaleP(v,1/(Math.hypot(...v)||1))
const dotP=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const crossP=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const blendP=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
const pint=(a,b,t)=>a+(b-a)*t
function easeP(t){t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
function ptRecord(p,c,mat){return {p,c,mat}}
// Integer vertex tag carries two ten-bit garment coordinates; decoding happens before raster interpolation.
function fabricTag(style,u,v){
 return 1048576*(style+1)+1024*Math.round(1023*Math.max(0,Math.min(1,u)))+Math.round(1023*Math.max(0,Math.min(1,v)))
}
function gridP(mesh,nx,ny,sample,wrap=true){
 const vertices=[]
 for(let j=0;j<=ny;j++){
  const row=[]
  for(let i=0;i<=nx;i++)row.push(sample(i/nx,j/ny))
  vertices.push(row)
 }
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
  const row=vertices[j],prev=wrap?(i+nx-1)%nx:Math.max(0,i-1),next=wrap?(i+1)%nx:Math.min(nx,i+1)
  const across=subP(row[next].p,row[prev].p)
  const up=subP(vertices[Math.min(ny,j+1)][i].p,vertices[Math.max(0,j-1)][i].p)
  row[i].n=normP(crossP(across,up))
 }
 function vertex(j,i){const q=vertices[j][i];mesh.push(...q.p,...q.n,...q.c,q.mat)}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  vertex(j,i);vertex(j,i+1);vertex(j+1,i+1);vertex(j,i);vertex(j+1,i+1);vertex(j+1,i)
 }
}
function ringSurface(mesh,rings,n,mat,paint){
 gridP(mesh,n,rings.length-1,(u,v)=>{
  const k=Math.round(v*(rings.length-1)), [y,rx,rz,z=0,x=0]=rings[k],ang=u*TAU
  const tweak=paint(u,v,ang,k)
  const rad=tweak[1]??1
  return ptRecord([x+Math.sin(ang)*rx*rad,y+(tweak[2]??0),z+Math.cos(ang)*rz*rad],tweak[0],tweak[3]!=null?fabricTag(tweak[3],u,v):mat)
 })
}
function orbP(mesh,center,r,c,mat=2,n=12,s=7,brush,rotate=0){
 const co=Math.cos(rotate),si=Math.sin(rotate)
 gridP(mesh,n,s,(u,v)=>{
  const a=(v-.5)*Math.PI*.999,b=TAU*u, x=Math.sin(b)*Math.cos(a),y=Math.sin(a),z=Math.cos(b)*Math.cos(a)
  return ptRecord(addP(center,[x*r[0]*co-y*r[1]*si,x*r[0]*si+y*r[1]*co,z*r[2]]),brush?brush(x,y,z):c,mat)
 })
}
function basisAlong(start,end){
 const y=normP(subP(end,start)),hint=Math.abs(y[2])>.9?[1,0,0]:[0,0,1]
 const x=normP(crossP(y,hint)),z=crossP(x,y)
 return [x,y,z]
}
function strokeP(mesh,centres,radii,colour,kind=2,sides=6){
 const frames=centres.map((p,i)=>basisAlong(centres[Math.max(0,i-1)],centres[Math.min(centres.length-1,i+1)]))
 gridP(mesh,sides,centres.length-1,(u,v)=>{
  const i=Math.round(v*(centres.length-1)),[ax,,az]=frames[i],a=TAU*u,r=radii[i]
  return ptRecord(addP(centres[i],addP(scaleP(ax,Math.sin(a)*r), scaleP(az,Math.cos(a)*r))),colour,kind)
 })
}
function modelPart(build){const mesh=[];build(mesh);return new Float32Array(mesh)}
const skin=[.793,.538,.402], warm=[.673,.362,.289], cheek=[.849,.473,.381]
const hair=[.216,.120,.115], hairLight=[.321,.186,.153], cocoa=[.139,.082,.097]
const gold=[.868,.583,.180], goldLight=[.967,.721,.305], ochre=[.650,.373,.139]
const cream=[.952,.902,.756], pearl=[.986,.958,.860], sole=[.387,.280,.270]
const plum=[.345,.202,.308], aubergine=[.216,.141,.211], piping=[.604,.407,.413]
const chromed=[.692,.740,.739], graphite=[.095,.127,.137]
const iris=[.373,.213,.122], pupil=[.084,.062,.082]
let characterParts

function sampleRings(rings,y){
 let k=0
 while(k<rings.length-2 && y>rings[k+1][0]) k++
 const t=Math.max(0,Math.min(1,(y-rings[k][0])/(rings[k+1][0]-rings[k][0])))
 return rings[k].map((x,i)=>pint(x,rings[k+1][i],t))
}
// The swept locks and eyebrows are single sculpted ribbons. They taper from a broad root to a point.
function sweep(m,path,width,depth,color){
 const count=path.length
 gridP(m,12,count-1,(u,v)=>{
  const i=Math.round(v*(count-1)),p=path[i],a=TAU*u
  const tangent=normP(subP(path[Math.min(i+1,count-1)],path[Math.max(i-1,0)]))
  const lateral=normP(crossP(tangent,[0,0,1])),front=normP(crossP(lateral,tangent))
  return ptRecord(addP(p,addP(scaleP(lateral,width[i]*Math.sin(a)),scaleP(front,depth[i]*Math.cos(a)))),
   scaleP(color,.92+.10*Math.cos(a)+.03*Math.sin(Math.PI*v)),TWILL)
 })
}
function flagPatch(m,center,width,height,yaw=0){
 const place=(x,y,z)=>addP(center,rotatedP([x,y,z],yaw))
 const pole=[place(-.26*width,-.38*height,.001),place(-.34*width,.35*height,.001)]
 strokeP(m,pole,[.052*width,.052*width],cream,TWILL,6)
 // A split tail cut into the fly is echoed on the glove tab and the back of the jacket.
 const points=[[-.31,.34],[.46,.30],[.27,.095],[.49,-.03],[-.28,.07]]
 function polygon(a,b,c){
  const pa=place(...a.map((v,i)=>v*(i?height:width)),.0025)
  const pb=place(...b.map((v,i)=>v*(i?height:width)),.0025)
  const pc=place(...c.map((v,i)=>v*(i?height:width)),.0025)
  const normal=normP(crossP(subP(pb,pa),subP(pc,pa)))
  for(const p of [pa,pb,pc])m.push(...p,...(normal[2]*Math.cos(yaw)+normal[0]*Math.sin(yaw)<0?scaleP(normal,-1):normal),...cream,TWILL)
 }
 polygon(points[0],points[4],points[2]);polygon(points[0],points[2],points[1]);polygon(points[4],points[3],points[2])
}
const headSections=[[-.150,.006,.010,.034,.000],[-.142,.065,.062,.028,-.001],[-.124,.099,.086,.025,-.002],[-.102,.124,.105,.020,-.002],
  [-.066,.150,.128,.013,-.002],[-.035,.159,.139,.006,-.001],[.004,.155,.145,-.002,0],[.047,.150,.143,-.007,.002],
  [.095,.147,.136,-.008,.003],[.137,.133,.120,-.011,.003],[.164,.089,.089,-.012,.002],[.181,.004,.008,-.011,0]]
// Use the same cheek and lip relief for the face and mouth. This is expressed in the sculpt, not a mapped facial image.
function faceDepth(x,y){
 const [,rx,rz,cz,dx]=sampleRings(headSections,y), sn=(x-dx)/rx, cs=Math.sqrt(Math.max(0,1-sn*sn))
 const gauss=(x,width)=>Math.exp(-((x/width)**2))
 const cheekBulge=cs*gauss(y+.039,.040)*sn*sn
 const cheeks=.012*gauss(Math.abs(x)-.077,.039)*gauss(y+.040,.032)
 const lip=.0055*gauss(x,.051)*gauss(y+.094,.009)
 const groove=-.0045*gauss(x,.050)*gauss(y+.078-.2*x,.008)
 // One soft button nose rises directly from the cheeks, its bridge rounded into two small wings.
 const bridge=.020*gauss(x,.024)*gauss(y+.001,.031),tip=.032*gauss(x+.002,.039)*gauss(y+.020,.028)
 const wings=.011*gauss(Math.abs(x)-.029,.014)*gauss(y+.024,.014)
 return cz+cs*(rz+.006*cheekBulge)+(cheeks+lip+groove+bridge+tip+wings)*cs
}
function facialParts(m){
 const sections=headSections
 gridP(m,70,55,(u,v)=>{
  const y=pint(-.15,.181,v),[,rx,rz,cz,dx]=sampleRings(sections,y),a=u*TAU,cs=Math.cos(a),sn=Math.sin(a)
  const cheekBulge=Math.max(0,cs)*Math.exp(-(((y+.039)/.040)**2))*Math.abs(sn)**2
  const warmPatch=cheekBulge*.45+.11*Math.max(0,-sn)*Math.exp(-(((y+.05)/.04)**2))
  return ptRecord([dx+sn*(rx+.014*cheekBulge),y,cs>0?faceDepth(dx+sn*rx,y):cz+cs*rz],
   blendP(skin,cheek,warmPatch),SKIN)
 })
 for(const s of [-1,1]){
  orbP(m,[s*.151,-.017,-.010],[.037,.052,.030],skin,SKIN,18,10,undefined,-s*.23)
  orbP(m,[s*.173,-.015,.006],[.016,.030,.012],warm,SKIN,14,8,undefined,-s*.23)
  orbP(m,[s*.172,-.024,.013],[.012,.016,.009],skin,SKIN,12,7)
 }
 // The rounded tip overhangs the two alar creases, catching light as the player turns in profile.
 orbP(m,[-.002,-.023,.159],[.036,.025,.042],blendP(skin,cheek,.18),SKIN,27,15)
 // Very soft alar creases occupy two small patches on the upward tip.
 for(const side of [-1,1]){
  const x=side*.022,y=-.035
  orbP(m,[x,y,faceDepth(x,y)-.0007],[.0055,.0017,.0019],blendP(skin,warm,.63),SKIN,10,6)
 }
 // The hairline is a shaped scalloped shell. A small number of solid locks hold their silhouette from all angles.
 gridP(m,48,12,(u,v)=>{
  const a=TAU*u,s=Math.sin(a),c=Math.cos(a),low=-.005+.113*c-.014*Math.cos(6*a)+.011*Math.sin(2*a+.6)
  const y=pint(low,.177,v),[,rx,rz,cz,x]=sampleRings(sections,y)
  return ptRecord([x+s*(rx+.009),y,cz+c*(rz+.008)],scaleP(hair,.92+.11*v+.035*Math.cos(a*5)),TWILL)
 })
 for(const s of [-1,1]){
  const lock=[[s*.128,.086,.069],[s*.139,.060,.067],[s*.146,.035,.059],[s*.151,.014,.046],[s*.150,-.006,.030],[s*.140,-.015,.018]]
  sweep(m,lock,[.008,.015,.019,.017,.011,.001],[.006,.013,.015,.014,.009,.001],hair)
 }
 for(let j=0;j<5;j++){
  const a=Math.PI+(j-2)*.40,sy=Math.sin(a),cy=Math.cos(a)
  orbP(m,[sy*.132,-.026+.018*Math.cos(a*2),cy*.122-.002],[.059,.067,.046],
   scaleP(hair,.88+.05*(j%2)),TWILL,17,11,undefined,-.20*sy)
 }
 // Two plum-shaped swoops give the character her identifying fringe under the peak.
 sweep(m,[[-.110,.074,.106],[-.098,.101,.121],[-.067,.116,.136],[-.030,.112,.148],[.006,.099,.150],[.032,.091,.145],[.057,.096,.135]],
  [.004,.021,.031,.028,.021,.013,.001],[.004,.021,.027,.028,.019,.011,.001],hair)
 sweep(m,[[-.128,.055,.075],[-.134,.081,.089],[-.128,.103,.111],[-.112,.117,.128],[-.092,.114,.134],[-.081,.102,.130]],
  [.002,.014,.023,.023,.015,.001],[.003,.015,.020,.020,.013,.001],hairLight)
 // Kiss the crest of each large, graphic lock with a shaped glint. Hair remains a solid silhouette on the far tee camera.
 sweep(m,[[-.101,.114,.139],[-.085,.126,.149],[-.062,.131,.157],[-.042,.128,.164],[-.024,.120,.166]],
  [.0005,.0018,.0026,.0022,.0003],[.001,.0015,.0020,.0013,.0004],hairLight)
 for(const side of [-1,1]){
  const path=[[side*.148,.062,-.045],[side*.148,.022,-.062],[side*.139,-.014,-.080],[side*.121,-.043,-.088],[side*.108,-.053,-.081]]
  sweep(m,path,[.008,.018,.018,.013,.001],[.008,.012,.014,.010,.001],blendP(hair,hairLight,.31))
 }

}
function eyebrow(m,side){
 const path=[[-.047,-.006,.004],[-.033,.002,.006],[-.015,.007,.008],[.003,.010,.009],[.020,.010,.007],[.039,.004,.003],[.047,.001,0]]
 sweep(m,path.map(([x,y,z])=>[side*x,y,z]),[.003,.010,.012,.012,.011,.007,.001],[.004,.008,.008,.009,.008,.006,.001],hair)
}
function eyeWhite(m){
 orbP(m,[0,0,0],[.040,.044,.012],blendP(skin,warm,.25),SKIN,22,13)
 orbP(m,[0,-.001,.004],[.037,.040,.015],pearl,2,22,14)
 // The upper lids overlap the iris in depth. Their arched lash line makes a relaxed almond shape.
 const rim=(u)=>{
  const x=(u-.5)*.076,oval=Math.sqrt(Math.max(0,1-(x/.040)**2))
  return [x,.009+.0155*oval,.018+.013*oval]
 }
 gridP(m,22,7,(u,v)=>{
  const [x,y,z]=rim(u),oval=Math.sqrt(Math.max(0,1-(x/.0405)**2))
  return ptRecord([x,pint(y,.045*oval+.001,v),z-.022*v],blendP(skin,warm,.12-.05*v),SKIN)
 },false)
 const upper=Array.from({length:23},(_,i)=>rim(i/22))
 strokeP(m,upper,upper.map((p,i)=>.0008+.0020*Math.sin(i/22*Math.PI)),hair,TWILL,6)
}
function eyeColor(m){
 orbP(m,[0,0,0],[.023,.027,.005],iris,2,21,12)
 orbP(m,[0,.001,.0035],[.016,.020,.004],pupil,2,18,11)
 orbP(m,[-.006,.012,.007],[.005,.006,.003],pearl,2,12,7)
}
function mouthPart(m,smiling){
 const width=smiling?.099:.071
 const points=Array.from({length:25},(_,i)=>{
  const u=i/24,x=(u-.5)*width,corner=(2*u-1)**2
  const y=-.081+(smiling?.012:.006)*corner+.014*(u-.4)
  return [x,y,faceDepth(x,y)+.0019]
 })
 if(smiling){
  gridP(m,24,9,(u,v)=>{
   const [x,top]=points[Math.round(u*24)],gap=.020*Math.sin(Math.PI*u)**.86
   const y=top-gap*(1-v),color=v>.60&&u>.09&&u<.93?cream:[.384,.196,.191]
   return ptRecord([x,y,faceDepth(x,y)+.0023],color,TWILL)
  },false)
  const lip=points.map(([x,y],i)=>{
   const u=i/24,yy=y-.020*Math.sin(Math.PI*u)**.86-.0017
   return [x,yy,faceDepth(x,yy)+.0026]
  })
  strokeP(m,lip,lip.map((v,i)=>.0003+.0029*Math.sin(Math.PI*i/24)),blendP(skin,cheek,.6),SKIN,7)
 }
 strokeP(m,points,points.map((p,i)=>.00035+.0018*Math.sin(i*Math.PI/24)),[.466,.248,.225],TWILL,7)
 const dimple=points.at(-1)
 strokeP(m,[addP(dimple,[-.003,-.001,0]),dimple,addP(dimple,[.003,.003,-.0017])],[.0005,.0018,.0003],warm,SKIN,5)
}
function headwearParts(m){
 // Soft six-panel touring cap, tilted slightly to one side. The lower band follows the skull.
 const shell=[[.076,.135,.127,-.011,.004],[.086,.151,.144,-.010,.003],[.107,.160,.155,-.010,.002],[.153,.170,.162,-.013,-.004],
  [.182,.163,.153,-.019,-.011],[.211,.145,.137,-.025,-.018],[.237,.107,.106,-.033,-.025],[.255,.047,.053,-.038,-.025],[.260,.009,.011,-.039,-.025]]
 gridP(m,48,26,(u,v)=>{
  const y=pint(.076,.260,v),[,rx,rz,cz,dx]=sampleRings(shell,y),a=u*TAU
  const indent=.005*Math.exp(-((Math.sin(3*a)/.17)**2))*Math.sin(Math.PI*v)
  return ptRecord([dx+Math.sin(a)*(rx-indent),y,cz+Math.cos(a)*(rz-indent)],
   scaleP(plum,1.02+.11*v+.055*Math.cos(a*3+.3)),fabricTag(3,u,v))
 })
 ringSurface(m,[[.074,.141,.130,-.011,.005],[.080,.150,.141,-.011,.003],[.089,.155,.147,-.011,.003],[.103,.159,.153,-.011,.003]],
  44,TWILL,(u,v)=>[v<.3?piping:aubergine,1,0,3])
 for(let seam=0;seam<6;seam++){
  const a=seam*TAU/6,line=[],w=[]
  for(let i=0;i<=20;i++){
   const v=i/20,y=.105+.151*v,[,rx,rz,cz,dx]=sampleRings(shell,y)
   line.push([dx+Math.sin(a)*(rx+.0008),y,cz+Math.cos(a)*(rz+.0008)])
   w.push(.0014*(.8+.2*Math.sin(Math.PI*v)))
  }
  strokeP(m,line,w,scaleP(plum,1.145),TWILL,5)
 }
 orbP(m,[-.026,.258,-.038],[.013,.006,.014],aubergine,TWILL,13,7)
 for(const layer of [-1,1]){
  const edge=[]
  gridP(m,36,8,(u,v)=>{
   const a=(u-.5)*2.67,s=Math.sin(a),c=Math.cos(a)
   const p=[s*(.136+.044*v*c),.101+.012*c-.015*v*v-.009*s*s-(layer<0?.006:0),.003+c*(.140+.074*v*c)]
   if(v===1)edge.push(p)
   return ptRecord(p,layer===1?plum:ochre,TWILL)
  },false)
  if(layer===1)strokeP(m,edge,edge.map(()=>.0035),aubergine,TWILL,7)
 }
 // Front club patch and side brass rivets stay legible in tee, result and yardage-book views.
 const badge=[.004,.153,.150]
 orbP(m,badge,[.030,.032,.0037],aubergine,TWILL,18,11)
 flagPatch(m,[.004,.153,.154],.052,.051)
 for(const side of [-1,1])orbP(m,[side*.159,.145,-.010],[.003,.006,.006],ochre,METAL,10,5)
}
function buildMarlowParts(){
 if(characterParts)return characterParts
 const head=modelPart(facialParts),cap=modelPart(headwearParts),white=modelPart(eyeWhite),color=modelPart(eyeColor)
 const brow=[-1,1].map(s=>modelPart(m=>eyebrow(m,s)))
 const mouth=modelPart(m=>mouthPart(m,false)),smile=modelPart(m=>mouthPart(m,true))
 const torso=[[0,.151,.129,0],[.020,.171,.140,-.001],[.052,.181,.150,-.004],[.092,.195,.163,-.003],[.16,.202,.166,-.004],
  [.23,.207,.161,-.002],[.32,.218,.155,.002],[.390,.221,.147,.006],[.442,.206,.132,.006],[.479,.165,.102,.009],[.495,.105,.082,.014]]
 const jacketPoint=(angle,y,offset=0)=>{
  const [,rx,rz,z]=sampleRings(torso,y)
  return [Math.sin(angle)*(rx+offset),y,z+Math.cos(angle)*(rz+offset)]
 }
 const body=modelPart(m=>{
  gridP(m,48,27,(u,v)=>{
   const y=v*.495,a=u*TAU,fold=.002*Math.sin(a*6+.8)*Math.sin(Math.PI*v*1.3)**2
   const panel=v>.78?goldLight:gold
   const colored=v<.061?aubergine:v<.091?cream:panel
   return ptRecord(jacketPoint(a,y,fold),scaleP(colored,.94+.055*v+.025*Math.cos(a*2)),fabricTag(v<.09?2:1,u,v))
  })
  // Jacket seams are sewn into the contoured front. The diagonal pockets remain visible at three-quarter address.
  for(const s of [-1,1]){
   const yoke=[],pocket=[],band=[]
   for(let i=0;i<=19;i++){
    const t=i/19
    yoke.push(jacketPoint(s*(.32+2.65*t),.399-.042*Math.sin(Math.PI*t),.0028))
    pocket.push(jacketPoint(s*(.49+.43*t),.144+.070*t,.0034))
    band.push(jacketPoint(s*(.47+.43*t),.138+.068*t,.0038))
   }
   strokeP(m,yoke,yoke.map(()=>.0024),ochre,TWILL,6)
   strokeP(m,pocket,pocket.map(()=>.0048),aubergine,TWILL,6)
   strokeP(m,band,band.map(()=>.0028),goldLight,TWILL,6)
  }
  const zip=Array.from({length:18},(_,i)=>jacketPoint(0,.037+.451*i/17,.003))
  strokeP(m,zip,zip.map(()=>.0057),ochre,TWILL,8);strokeP(m,zip,zip.map(()=>.0023),cream,TWILL,6)
  orbP(m,[.003,.412,.155],[.007,.021,.004],aubergine,METAL,14,8,undefined,-.16)
  // Round split collar and contrast neck rib.
  ringSurface(m,[[.465,.095,.074,.014],[.478,.094,.077,.014],[.489,.088,.075,.014],[.510,.076,.063,.012]],30,KNIT,(u,v)=>[v<.35?plum:cream,1,0,2])
  for(const s of [-1,1]){
   gridP(m,10,8,(u,v)=>{
    const track=s<0?u:1-u,a=s*(.055+.700*track),y=.497-(.056*(1-track*.54)*v)-.007*Math.sin(Math.PI*track)
    return ptRecord(jacketPoint(a,Math.min(.495,y),.008+.006*v),cream,KNIT)
   },false)
  }
  const cy=.348,yaw=-.46,badge=jacketPoint(yaw,cy,.003)
  const patch=[]
  orbP(patch,[0,0,0],[.026,.029,.003],plum,TWILL,16,10)
  flagPatch(patch,[0,0,.004],.042,.045)
  for(let i=0;i<patch.length;i+=10){
   const p=addP(badge,rotatedP(patch.slice(i,i+3),yaw)),n=rotatedP(patch.slice(i+3,i+6),yaw)
   m.push(...p,...n,...patch.slice(i+6,i+10))
  }
 })
 const pelvis=modelPart(m=>{
  ringSurface(m,[[-.112,.152,.123,-.005],[-.077,.177,.143,-.007],[0,.178,.146,-.004],[.067,.163,.128,0],[.085,.149,.120,.004]],
   32,TWILL,(_,v,a)=>[scaleP(plum,.94+.06*v+.04*Math.cos(3*a)),1,0,4])
 })
 function sleevePart(rings,c,kind=TWILL,n=24,style){
  return modelPart(m=>ringSurface(m,rings,n,kind,(_,v,a)=>[scaleP(c,.97+.035*v+.025*Math.cos(a*3+v)),1,0,style]))
 }
 const thigh=modelPart(m=>{
  const rings=[[0,.070,.073,.001],[.055,.076,.079,.001],[.095,.076,.081,0],[.15,.101,.101,0],[.28,.112,.121,-.003],[.54,.118,.122,-.006],
   [.74,.119,.124,-.006],[.91,.111,.115,-.002],[1,.102,.108,.001]]
  ringSurface(m,rings,28,TWILL,(u,v,a,k)=>[scaleP(k<3?aubergine:plum,.97+.06*v+.034*Math.cos(a*5+v*4)),1+.025*Math.cos(a*5+v*3),0,k<3?2:4])
 })
 const shin=modelPart(m=>ringSurface(m,[[0,.041,.049,0],[.13,.046,.050,-.002],[.31,.050,.056,-.006],[.56,.060,.070,-.011],
  [.74,.070,.075,-.009],[.88,.068,.070,-.005],[1,.060,.063,.001]],23,KNIT,(u,v,a,k)=>[k===5?ochre:k===6?plum:cream,1,0,2]))
 const kneeCap=modelPart(m=>orbP(m,[0,0,0],[.070,.088,.074],plum,TWILL,17,10))
 const sleeve=modelPart(m=>ringSurface(m,[[0,.081,.085,0],[.12,.093,.091,0],[.30,.094,.090,0],[.54,.083,.084,0],[.78,.077,.079,0],[.87,.070,.071,0],[.93,.070,.070,0],[1,.070,.070,0]],
  24,KNIT,(u,v,a,k)=>[k===6?plum:k>4?cream:scaleP(gold,.97+.04*Math.cos(a*3+v)),1,0,k>4?2:1]))
 const sleeveCap=modelPart(m=>orbP(m,[0,0,0],[.087,.090,.086],gold,KNIT,19,11))
 const upperArm=sleevePart([[0,.053,.055,0],[.5,.057,.058,0],[1,.049,.050,0]],skin,SKIN,18)
 const forearm=sleevePart([[0,.050,.054,0],[.14,.056,.059,-.001],[.38,.057,.058,-.003],[.70,.044,.044,-.002],[1,.039,.038,0]],skin,SKIN,20)
 const elbowCap=modelPart(m=>orbP(m,[0,0,0],[.051,.056,.052],skin,SKIN,14,8))
 const neck=sleevePart([[0,.077,.067,0],[.030,.072,.067,.004],[.092,.066,.068,.005],[.118,.071,.071,.002]],skin,SKIN,22)
 function handPiece(gloved){
  return modelPart(m=>{
   const pal=gloved?pearl:skin, shadow=gloved?cream:blendP(skin,warm,.13),mat=gloved?TWILL:SKIN
   orbP(m,[0,0,0],[.047,.058,.037],pal,mat,16,10)
   for(let i=0;i<4;i++){
    const x=(i-1.5)*.019,reach=.022+.006*Math.sin((i+.25)*.83)
    orbP(m,[x,-.024,.024],[.0125,reach,.0175],shadow,mat,11,8,undefined,(i-1.5)*.085)
   }
   orbP(m,[-.035,.009,.020],[.017,.038,.018],pal,mat,12,8,undefined,-.38)
   if(gloved){
    orbP(m,[0,.024,-.028],[.033,.013,.010],plum,TWILL,13,7)
    orbP(m,[.009,.023,-.036],[.008,.006,.003],goldLight,TWILL,9,5)
   }
  })
 }
 const glove=handPiece(true),hand=handPiece(false)
 const shoe=modelPart(m=>{
  ringSurface(m,[[0,.062,.137,.035],[.009,.074,.155,.037],[.020,.076,.158,.038],[.032,.076,.157,.039],[.048,.071,.153,.038]],
   32,TWILL,(_,v,a,k)=>[k<2?sole:k===2?ochre:cream])
  ringSurface(m,[[.038,.070,.151,.041],[.059,.074,.153,.040],[.081,.067,.137,.030],[.101,.057,.108,.012],[.124,.054,.070,-.015],[.132,.050,.059,-.020]],
   30,TWILL,(_,v,a)=>[Math.cos(a)<-.63?scaleP(plum,1+.1*v):pearl])
  for(const s of [-1,1]){
   const p=[[s*.066,.055,.006],[s*.067,.069,.009],[s*.061,.086,.008],[s*.047,.101,-.004],[s*.031,.112,-.009]]
   strokeP(m,p,[.010,.012,.013,.011,.007],plum,TWILL,9)
  }
  for(let i=0;i<3;i++){
   const z=.001+i*.021,y=.113-i*.0064
   strokeP(m,[[-.032,y-.004,z],[0,y+.004,z+.008],[.032,y-.004,z+.013]],[.0038,.0042,.0037],cream,TWILL,6)
  }
 })
 const shaft=modelPart(m=>{
  ringSurface(m,[[0,.012,.012,0],[.032,.012,.012,0],[.21,.009,.009,0],[.24,.008,.008,0],[.83,.005,.005,0],[1,.004,.004,0]],10,METAL,(_,v)=>[v<.54?graphite:chromed])
 })
 const driver=modelPart(m=>{
  ringSurface(m,[[-.032,.052,.050,.004],[-.014,.065,.059,.003],[.011,.066,.061,-.003],[.029,.054,.049,-.008],[.041,.026,.028,-.010]],17,METAL,(_,v,a)=>[v>.67?[.115,.140,.146]:Math.sin(a)<-.65?chromed:[.32,.36,.35]])
 })
 const iron=modelPart(m=>{
  ringSurface(m,[[-.009,.023,.045,.000],[.003,.024,.060,.000],[.042,.018,.060,-.004],[.053,.016,.041,-.008]],14,METAL,()=>[chromed])
 })
 const putter=modelPart(m=>{
  ringSurface(m,[[-.016,.028,.066,0],[-.005,.029,.072,0],[.022,.029,.073,-.002],[.028,.022,.068,-.003]],14,METAL,()=>[[.46,.49,.47]])
  strokeP(m,[[-.013,.028,.000],[.015,.028,.000]],[.0018,.0018],pearl,3,5)
 })
 characterParts={head,cap,white,color,brow,mouth,smile,body,pelvis,shoe,thigh,shin,kneeCap,neck,sleeve,sleeveCap,upperArm,forearm,elbowCap,glove,hand,shaft,driver,iron,putter}
 const paired=[white,color,shoe,thigh,shin,kneeCap,sleeve,sleeveCap,upperArm,forearm,elbowCap]
 const singles=[head,cap,...brow,smile,body,pelvis,neck,glove,hand,shaft]
 characterParts.capacity=paired.reduce((n,part)=>n+2*part.length,0)+singles.reduce((n,part)=>n+part.length,0)
                        +Math.max(driver.length,iron.length,putter.length)
 return characterParts
}
const fullKeys=[
 [0,[-.040,.875,.410],[-.023,-.744,.668],0,0],
 [.155,[.107,.894,.415],[.817,-.408,.406],.29,.11],
 [.304,[.320,1.201,.320],[.849,.503,.163],.87,.28],
 [.394,[.350,1.432,.195],[-.690,.718,-.086],1.15,.42],
 [.435,[.350,1.426,.195],[-.275,.953,-.128],1.00,.23],
 [.515,[.227,1.088,.323],[.926,.233,.297],.312,-.09],
 [.590,[-.040,.875,.410],[-.055,-.741,.669],-.22,-.38],
 [.682,[-.254,1.053,.408],[-.882,-.201,.428],-.87,-.56],
 [.820,[-.356,1.368,.330],[-.718,.618,.320],-1.30,-.80],
 [1,[-.297,1.490,.195],[.262,.919,-.294],-1.48,-.96]
]
const puttKeys=[
 [0,[-.049,.775,.341],[-.035,-.896,.440],0,0],
 [.38,[.014,.779,.340],[.190,-.883,.429],.042,.012],
 [.59,[-.049,.775,.341],[-.055,-.896,.440],-.010,0],
 [1,[-.125,.793,.341],[-.256,-.872,.416],-.069,-.008]
]
function hermite(k,i,j,a,u){
 const pre=k[Math.max(0,i-1)],nex=k[Math.min(k.length-1,i+2)]
 const span=k[i+1][0]-k[i][0]
 const value=(key,idx)=>j===1?key[1][idx]:key[j]
 const m0=i===0?0:(value(k[i+1],a)-value(pre,a))*span/(k[i+1][0]-pre[0])
 const m1=i+2>=k.length?0:(value(nex,a)-value(k[i],a))*span/(nex[0]-k[i][0])
 const p0=value(k[i],a),p1=value(k[i+1],a),u2=u*u,u3=u2*u
 return (2*u3-3*u2+1)*p0+(u3-2*u2+u)*m0+(-2*u3+3*u2)*p1+(u3-u2)*m1
}
function interpolatePose(keys,t){
 let i=0
 while(i<keys.length-2&&t>keys[i+1][0])i++
 const a=keys[i],b=keys[i+1],u=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])))
 const d0=normP(a[2]),d1=normP(b[2]),cosine=Math.max(-1,Math.min(1,dotP(d0,d1))),ang=Math.acos(cosine)
 const direction=ang<.005?d0:addP(scaleP(d0,Math.sin((1-u)*ang)/Math.sin(ang)),scaleP(d1,Math.sin(u*ang)/Math.sin(ang)))
 return [[0,1,2].map(j=>hermite(keys,i,1,j,u)),normP(direction),hermite(keys,i,3,0,u),hermite(keys,i,4,0,u)]
}
function clubStance(club){return club==='Putter'?.728:club==='Driver'?.954:.894}
export function golferShadowState(state){
 const aim=state.aim??0, s=Math.sin(aim),c=Math.cos(aim),p=state.address??state.ball
 const enabled=!state.hideGolfer&&(!state.inMotion||state.club==='Putter'||state.clock<=1.65)
 const offset=clubStance(state.club)
 return [p.x-offset*c-.10*s,p.z+offset*s-.10*c,state.celebrate==null?aim:1.23,enabled?1:0]
}
function rotatedP(local,yaw,pitch=0,roll=0){
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch),sr=Math.sin(roll),cr=Math.cos(roll)
 const x=local[0]*cr-local[1]*sr,y=local[0]*sr+local[1]*cr
 const z=local[2]*cp+y*sp,yy=y*cp-local[2]*sp
 return [x*cy+z*sy,yy,-x*sy+z*cy]
}
function eulerP(yaw,pitch=0,roll=0){return [[1,0,0],[0,1,0],[0,0,1]].map(v=>rotatedP(v,yaw,pitch,roll))}
const identityP=[[1,0,0],[0,1,0],[0,0,1]]
function copyP(out,source,base,basis,scale=[1,1,1]){
 const [x,y,z]=basis, dst=base, sx=scale[0],sy=scale[1],sz=scale[2]
 const buf=out.buffer
 let k=out.offset
 for(let i=0;i<source.length;i+=10){
  const a=source[i]*sx,b=source[i+1]*sy,c=source[i+2]*sz
  let nx=source[i+3]/sx,ny=source[i+4]/sy,nz=source[i+5]/sz
  if(sx!==1||sy!==1||sz!==1){
   const l=1/(Math.hypot(nx,ny,nz)||1);nx*=l;ny*=l;nz*=l
  }
  buf[k++]=dst[0]+a*x[0]+b*y[0]+c*z[0]
  buf[k++]=dst[1]+a*x[1]+b*y[1]+c*z[1]
  buf[k++]=dst[2]+a*x[2]+b*y[2]+c*z[2]
  buf[k++]=nx*x[0]+ny*y[0]+nz*z[0]
  buf[k++]=nx*x[1]+ny*y[1]+nz*z[1]
  buf[k++]=nx*x[2]+ny*y[2]+nz*z[2]
  buf[k++]=source[i+6];buf[k++]=source[i+7];buf[k++]=source[i+8];buf[k++]=source[i+9]
 }
 out.offset=k
}
let lastModel
function emitPose(mesh,pose,breath){
 const b=pose.buffer,anchor=pose.footY+1.06
 let k=mesh.length
 mesh.length=k+pose.count
 for(let i=0;i<pose.count;i+=10){
  const w=Math.min(1,Math.max(0,(b[i+1]-anchor)*2.2))
  mesh[k++]=b[i];mesh[k++]=b[i+1]+breath*w;mesh[k++]=b[i+2]
  mesh[k++]=b[i+3];mesh[k++]=b[i+4];mesh[k++]=b[i+5]
  mesh[k++]=b[i+6];mesh[k++]=b[i+7];mesh[k++]=b[i+8];mesh[k++]=b[i+9]
 }
}
export function golferPose(state,ground){
 const play=state.swing??0,putt=state.club==='Putter',celebrating=state.celebrate!=null
 if(state.inMotion&&!putt&&state.clock>1.65)return
 const address=state.address??state.ball, aim=celebrating?1.23:state.aim??0,parts=buildMarlowParts()
 const time=state.time??0
 // Effects tied to the character clock are quantised only for the cached stationary mesh.
 const blinkClock=(time+1.17)%4.63, blinkBeat=blinkClock<.17?blinkClock:blinkClock>3.6&&blinkClock<3.74?blinkClock-3.6:1
 const blink=blinkBeat<.17?Math.round(8*Math.sin(blinkBeat*Math.PI/.17)**2)/8:0
 const waggle=(!celebrating&&play===0&&!putt)?Math.round(14*Math.max(0,1-Math.abs((time%4.9)-1.70)/.28))/14:0
 const key=[blink,waggle,aim,address.x,address.z,ground,play,state.club,state.celebrate,(state.meter==='POWER'||state.phase==='charging')?Math.round((state.power??0)*65):0].join('|')
 const breath=play<.025&&!celebrating?.0045*Math.sin(time*1.72)*(1-easeP(play/.025)):0
 if(lastModel?.key===key)return {model:lastModel,breath}
 const body={buffer:lastModel?.buffer??new Float32Array(parts.capacity),offset:0},forward=[Math.sin(aim),0,Math.cos(aim)],right=[Math.cos(aim),0,-Math.sin(aim)]
 const [ox,oz]=golferShadowState(state),origin=[ox,height(ox,oz),oz]
 const ax=scaleP(forward,-1),az=right
 const toWorld=v=>[ax[0]*v[0]+az[0]*v[2],v[1],ax[2]*v[0]+az[2]*v[2]]
 const draw=(part,local,axes=identityP,scale)=>copyP(body,part,addP(origin,toWorld(local)),axes.map(toWorld),scale)
 const limb=(part,a,b)=>{
  const distance=Math.hypot(...subP(b,a))
  draw(part,a,basisAlong(a,b),[1,distance,1])
 }
 const keys=putt?puttKeys:fullKeys
 const contact=keys.find(k=>k[0]===.59)
 let [grip,direction,twist,hips]=interpolatePose(keys,play)
 const distance=clubStance(state.club), shaftLength=putt?.854:state.club==='Driver'?1.045:.980
 // Anchor the sweet spot at the actual lie on tilted ground. The club face touches the ball on phase .59.
 const ballLocal=[-.052,ground-origin[1]+(putt?.037:.045),distance]
 const impactGrip=subP(ballLocal,scaleP(normP(contact[2]),shaftLength))
 const gripCorrection=subP(impactGrip,contact[1])
 const extendsAway=putt?1:1-.42*easeP(Math.min(play,Math.abs(play-.59))/.18)
 grip=addP(grip,scaleP(gripCorrection,extendsAway))
 // A quiet rehearsal rolls the clubhead clear of the lie before the real takeaway.
 if(waggle){
  direction=normP(addP(direction,[.038*waggle,.020*waggle,.006*waggle]))
  grip=addP(grip,[.006*waggle,.0025*waggle,.001*waggle])
 }
 let release=putt?0:easeP((play-.59)/.36)
 const tip=celebrating?easeP(Math.min(state.celebrate/.57,1)):0, settle=celebrating?easeP((state.celebrate-.69)/.31):0
 if(celebrating){
  grip=[-.302,.905,.102];direction=normP([-.135,-.984,.106]);twist=-.070;hips=-.043;release=0
 }
 const pivot=putt||celebrating?0:Math.sin(Math.PI*Math.min(1,play/.57))**2
 const compression=putt||celebrating?0:Math.exp(-(((play-.52)/.095)**2))
 const salute=celebrating?Math.sin(Math.PI*easeP((state.celebrate-.14)/.57)):0
 const makeRoom=celebrating?Math.sin(Math.PI*easeP(state.celebrate/.60)):0
 const transfer= -.138*release+.055*pivot-.031*compression+.041*salute,stance=putt?.164:.225
 const seat=[transfer,.674-.012*(putt?1:0)-.038*compression+.069*release-.027*makeRoom+.018*salute,-.091+.055*release-.015*pivot]
 const chest=addP(seat,[-.006,.050,.038])
 const trunkPitch=celebrating?.025+.10*makeRoom-.052*salute:(putt?.43:.40)-.343*release+.032*compression
 const trunkRoll=celebrating?-.028+.075*salute:.058+.092*pivot-.070*compression-.162*release
 const trunkAxes=eulerP(twist,trunkPitch,trunkRoll),hipAxes=eulerP(hips,.055)
 draw(parts.pelvis,seat,hipAxes)
 for(const side of [-1,1]){
  const trailing=side===1?release:0, lead=side===-1?release:0
  const foot=[side*stance+.035*trailing,.006+.077*trailing,-.014-side*.015]
  const world=addP(origin,toWorld(foot));foot[1]+=height(world[0],world[2])-origin[1]
  draw(parts.shoe,foot,eulerP(side*.15+.68*trailing,-.50*trailing),[1.08,1.07,1.04])
  const ankle=addP(foot,[.003*side,.085,-.026])
  const knee=addP(seat,[side*.166+.024*twist-.074*trailing+.010*lead,-.289-.022*lead,.149+.048*trailing+.021*compression-.036*lead])
  const hip=addP(seat,rotatedP([side*.083,-.012,0],hips,.05))
  const upperKnee=blendP(knee,ankle,.165)
  draw(parts.kneeCap,knee);limb(parts.shin,ankle,knee)
  limb(parts.thigh,upperKnee,hip)


 }
 draw(parts.body,chest,trunkAxes)
 const neck=addP(chest,rotatedP([0,.482,.016],twist,trunkPitch,trunkRoll))
 const targetLook=putt?0:(1-easeP(play/.21))*((state.meter==='POWER'||state.phase==='charging')?(1-easeP((state.power??0)/.82)):1)
 const headYaw=celebrating?-.10-.21*tip+.08*settle:.23+.055*twist-.36*targetLook-1.42*release
 const headPitch=celebrating?-.040+.14*makeRoom-.09*salute+.020*settle:(putt?.42:.39)-.12*targetLook-.40*release+.012*waggle
 const headRoll=celebrating?.030+.090*salute-.025*settle:.055+.035*pivot-.105*release
 const headAxes=eulerP(headYaw,headPitch,headRoll),headScale=[1.47,1.45,1.46]
 const headPos=addP(neck,rotatedP([.003,.236,.010],headYaw,trunkPitch*.50,headRoll*.4))
 draw(parts.neck,neck,eulerP(headYaw*.48,trunkPitch*.33,headRoll*.35))
 const headPoint=p=>addP(headPos,rotatedP(p.map((v,i)=>v*headScale[i]),headYaw,headPitch,headRoll))
 const partAxes=(yaw,pitch=0,roll=0)=>eulerP(yaw,pitch,roll).map(a=>rotatedP(a,headYaw,headPitch,headRoll))
 draw(parts.head,headPos,headAxes,headScale)
 const grin=celebrating && state.celebrate>.22
 draw(grin?parts.smile:parts.mouth,headPos,headAxes,headScale)
 for(const side of [-1,1]){
  const openness=(celebrating?.89:.94)-.81*blink-.055*compression
  const eyeYaw=.38*side, eyePosition=[side*.066,.037,.123]
  const yTravel=.004*(1-openness),sideGaze=celebrating?-.002:-.0035*targetLook-.002*release
  const lookDown=celebrating?.0005:putt?-.007:-.006+.005*release
  const scale=[headScale[0],headScale[1]*openness,headScale[2]]
  const marker=(p)=>headPoint(addP(eyePosition,rotatedP(p,eyeYaw)))
  draw(parts.white,marker([0,-yTravel,0]),partAxes(eyeYaw,0,-side*.065),scale)
  draw(parts.color,marker([sideGaze-.0035*side,lookDown*openness-yTravel,.020]),partAxes(eyeYaw*.63,0,-side*.055),scale)
  const rise=.008*salute*(side===1?1.25:.32)-.005*compression+.002*release
  draw(parts.brow[side<0?0:1],marker([0,.046+rise+side*.0025,.010]),partAxes(eyeYaw,0,side*(celebrating?-.13+.07*salute:.020+.06*compression)),headScale)
 }
 const capLift=tip*(1-.87*settle)
 const capPos=headPoint([-.002*capLift,.021+.020*capLift,.002*capLift])
 draw(parts.cap,capPos,partAxes(0,-.111*capLift,.051*capLift),headScale)
 const clubEnd=addP(grip,scaleP(direction,celebrating?.872:shaftLength))
 const shaftTop=addP(grip,scaleP(direction,-.109))
 for(const side of [-1,1]){
  const shoulder=addP(chest,rotatedP([side*.186,.418,.008],twist,trunkPitch,trunkRoll))
  let hand=addP(grip,addP(scaleP(direction,side===-1?-.036:.026),[side*.018,0,0]))
  if(celebrating&&side===1){
   const brim=headPoint([.138,.110+.024*capLift,.119])
   const waiting=[.281,.783,.119]
   const onCap=blendP(waiting,brim,.15+.85*tip)
   const lower=easeP((state.celebrate-.64)/.36)
   const hipRest=[.259,.777,.038]
   hand=blendP(onCap,hipRest,lower)
   hand[0]+=.059*Math.sin(Math.PI*lower)
  }
  const delta=subP(hand,shoulder),d=Math.hypot(...delta),u=normP(delta)
  const pole=celebrating&&side===1?[.95,-.38,-.3]:[side*(side===1?.52:.31),-.93,-.34+.14*Math.abs(twist)]
  const bend=normP(subP(pole,scaleP(u,dotP(pole,u))))
  const upper=.283,lower=.271
  const along=Math.max(.01,Math.min(d-.01,(upper*upper-lower*lower+d*d)/(2*d)))
  const fold=celebrating?1:putt?.38:(side===-1?.23:.34)+(side===-1?.77:.66)*easeP(Math.min(1,Math.abs(twist)*1.45))
  const perpendicular=fold*Math.sqrt(Math.max(0,upper*upper-along*along))
  const elbow=addP(addP(shoulder,scaleP(u,along)),scaleP(bend,perpendicular))
  const sleeveEnd=blendP(shoulder,elbow,.75)
  draw(parts.sleeveCap,shoulder,trunkAxes)
  limb(parts.sleeve,shoulder,sleeveEnd)
  limb(parts.upperArm,blendP(shoulder,elbow,.70),elbow)
  draw(parts.elbowCap,elbow);limb(parts.forearm,elbow,hand)
  const handAxes=celebrating&&side===1?eulerP(-.6+.40*settle,.13-.31*settle,.20+.4*settle):basisAlong(subP(hand,scaleP(direction,.1)),hand)
  draw(side===-1?parts.glove:parts.hand,hand,handAxes,[1.13,1.13,1.13])
 }
 limb(parts.shaft,shaftTop,clubEnd)
 draw((putt||celebrating)?parts.putter:state.club==='Driver'?parts.driver:parts.iron,clubEnd,
  eulerP(-.05+.58*twist,Math.min(.60,Math.max(-.41,direction[0]*.52)),.045))
 lastModel={key,buffer:body.buffer,count:body.offset,footY:origin[1]}
 return {model:lastModel,breath}
}

export function appendGolfer(mesh,state,ground){
 const pose=golferPose(state,ground)
 if(pose)emitPose(mesh,pose.model,pose.breath)
}

// A typed join avoids expanding the clothed actor to over a million JS numbers on every browser frame.
// The order of the cup, flag, ball, actor and overlays remains identical to the original append route.
export function joinGolfer(scene,before,state,ground){
 const pose=golferPose(state,ground)
 if(!pose)return new Float32Array(scene)
 const {model,breath}=pose, result=new Float32Array(scene.length+model.count)
 for(let i=0;i<before;i++)result[i]=scene[i]
 result.set(model.buffer.subarray(0,model.count),before)
 if(breath){
  const anchor=model.footY+1.06
  for(let i=before+1;i<before+model.count;i+=10){
   const y=result[i];result[i]=y+breath*Math.min(1,Math.max(0,(y-anchor)*2.2))
  }
 }
 for(let i=before;i<scene.length;i++)result[model.count+i]=scene[i]
 return result
}

// Earlier film scripts can still use their original entry points.
export const appendPip=appendGolfer
export const pipShadowState=golferShadowState
