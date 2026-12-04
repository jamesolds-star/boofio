import {bloomAssets,cultivars,createFlowerField,estateFlowerSites} from './flower-borders.mjs'
// All estate coordinates are in the same Y-up course metres as the ball simulation.
const files=['nursery-planter','nursery-seedling','nursery-fan','glasshouse','balustrade-terrace','terrace-parasol','estate-oak','keeper-oak','seven-leaf-border','seven-leaf-border-lod','foxglove-bed','foxglove-bed-lod','estate-tee-marker',...bloomAssets]
const hall = {x:23,z:455,scale:4.65,turn:.42}
const treeSites=[
 [-5.65,11.7,.96,-.20],[11.3,16.8,1.17,1.4],[16.1,29.0,1.13,4.14],[-19.4,48,1.5,3.9],[35,59,1.42,1.8],
 [-36,102,1.67,.85],[28,120,1.44,3.1],[-43,165,1.64,2.4],[36,188,1.53,3.8],
 [-44,245,1.75,3.9],[30,266,1.56,2.6],[-37,311,1.72,2.9],[-30,340,1.32,3.2],[30,348,1.52,.4],
 [-43,372,1.88,3.5],[98,383,2.0,.5],[-61,400,2.1,1.7],[-75,437,2.2,2.1],[131,428,2.15,.8],
 [-79,491,2.4,3.9],[151,481,2.33,.75],[112,522,2.14,2.1],[89,548,2.1,2.7],[-12,555,2.2,1.1]]
export const estateMarkerXs=[-1.72,1.16]
export const estateMarkerZ=.31
export function estateShadowPlants(){
 const shadows=treeSites.map(([x,z,s],i)=>({x,z,w:i===0?14.7:s*9.8,h:i===0?12.8:s*8.45,species:0}))
 for(const p of estateFlowerSites()){
  const type=cultivars[p.cultivar]
  shadows.push({x:p.x,z:p.z,w:p.scale*type.spread,h:p.scale*type.height,species:3})
 }
 const garden=layout(()=>0)
 // These extents are measured from each plant's asset. Use its authored
 // world placement and scale so the bed and its sunward shadow remain joined.
 for(const [name,width,top] of [['seven-leaf-border',2.30,1.66],['foxglove-bed',1.82,.90],
     ['nursery-planter',.81,.50]]){
  for(const instance of garden[name]){
   if(instance.stage!=null)continue
   const [x,,z,s]=instance
   shadows.push({x,z,w:s*width,h:s*top,species:3})
  }
 }
 return shadows
}
export function keepEstateTree(p){
 if(p.species>=3) return !(Math.abs(p.x)<10 && p.z>-4 && p.z<17)
 // Reopen the distant sightline and the first tee's framing trees, preserving the park's outer woodland.
 if(p.z>-10 && p.z<38 && Math.abs(p.x)<17) return false
 if(p.z>42 && p.z<526){
  const left=-.044*p.z-2,right=.25*p.z+1
  if(p.x+p.w*.49>left && p.x-p.w*.49<right)return false
 }
 return true
}
function layout(height){
 const groups=Object.fromEntries(files.map(n=>[n,[]]))
 // Set the front plinth into the hillside so the low green camera sees the glass bays above it.
 const floor=height(hall.x,hall.z-15*hall.scale)+2.08*hall.scale
 const add=(name,x,z,s,angle=0,y=height(x,z),stage=null)=>{
  const instance=[x,y,z,s,Math.sin(angle),Math.cos(angle)];instance.stage=stage;groups[name].push(instance)
 }
 add('glasshouse',hall.x,hall.z,hall.scale,hall.turn,floor+.08)
 add('balustrade-terrace',hall.x,hall.z,hall.scale,hall.turn,floor)
 // Keep the parasols and chairs at garden furniture scale on the raised deck.
 const deckSurface=floor+.05*hall.scale
 for(const centre of [-16.8,-12,-7.2,7.2,12,16.8]){
  const cs=Math.cos(hall.turn),sn=Math.sin(hall.turn)
  for(const lane of [-1,1]){
   const x=centre+lane*.71, z=-6.53+lane*.36
   add('terrace-parasol',hall.x+(cs*x+sn*z)*hall.scale,hall.z+(cs*z-sn*x)*hall.scale,1.12,x*.24,deckSurface)
  }
 }
 for(const [i,[x,z,s,a]] of treeSites.entries()){
  // The tee landmark has individual bark plates and leaf lobes; distant views use its economical stand-in.
  if(i===0)add('keeper-oak',x,z,s,a,height(x,z)-.19)
  add('estate-oak',x,z,i===0?s*1.61:s,i===0?a+.21:a)
 }
 groups['estate-oak'][0].keeperStandIn=true
 // The near fans sit apart as individual hero plants. Lower flowers pin the soil
 // line; drifts farther up the fairway join them into an irregular planted margin.
 const borders=[
  [-5.9,3.9,.72],[5.1,6.1,.78],[-9.4,16.1,.87],[8.9,18.6,.84],
  [-5.45,6.2,1.06],[4.57,9.6,1.08],[-6.9,7.55,.83],[5.64,11.9,1.02],
  [-8.8,12.6,1.07],[8.24,15.1,.92],[-12.4,21.5,1.20],[10.3,23.0,1.06],
  [-19,38,.98],[18.4,43,1.11],[-24,88,1.20],[27.3,88,1.1],[-31,173,1.13],[24,186,1.02],
  [-30,219,1.13],[25,245,1.22],[-26.7,322,1.13],[-24.9,325,.95],[27.8,347,1.20],
  [29.5,349,.88],[-22,354,1.18],[-23,361,.88],[25,376,1.22],[-25,375,1.1]]
 function fan(x,z,scale,angle,y=height(x,z)){
  add('seven-leaf-border',x,z,scale,angle,y)
  add('seven-leaf-border-lod',x,z,scale,angle,y)
 }
 for(const [i,[x,z,scale]] of borders.entries()){
  const angle=(2.3*i)%6.28,outer=Math.sign(x)
  fan(x,z,scale,angle)
  add('foxglove-bed',x+outer*.67,z+.22,scale*1.25,angle+.67)
  if(i%3!==1)add('foxglove-bed',x-outer*.80,z+.48,scale*.76,angle-.4)
 }
 // Follow the glasshouse's real rotation. Previously its flower beds were planted
 // on a world-space line and vanished behind the tall masonry at the green camera.
 const cs=Math.cos(hall.turn),sn=Math.sin(hall.turn)
 function terraceSite(u,v){
  return [hall.x+(cs*u+sn*v)*hall.scale,hall.z+(cs*v-sn*u)*hall.scale]
 }
 for(const side of [-1,1]){
  for(let j=0;j<11;j++){
   const u=side*(4.1+j*1.53), v=-10.71-.31*Math.sin(j*1.9+side)
   const [x,z]=terraceSite(u,v)
   const scale=1.92+.39*Math.sin(j*1.52)
   add('foxglove-bed',x,z,scale*1.32,j*.81,height(x,z)+.04)
   if(j%3!==1)fan(x+side*1.08,z+.32,scale*1.14,j*1.77)
  }
  // The lower border breaks the wall's broad lower silhouette from putting height.
  for(let j=0;j<9;j++){
   const u=side*(4.4+j*1.97),v=-12.1-.72*Math.cos(j*1.82)
   const [x,z]=terraceSite(u,v)
   const scale=1.82+.46*Math.sin(j*1.41+side*.8)
   add('foxglove-bed',x,z,scale,j*1.54)
   if(j%2===0)fan(x+.7*side,z+.4,scale*1.03,j*.92+.5)
  }
 }
 for(const x of estateMarkerXs)add('estate-tee-marker',x,estateMarkerZ,1.01,0)
 for(const [x,z] of [[1.98,6.08],[hall.x+18,hall.z-56]]){
  const far=z>100,scale=far?3.2:1,base=height(x,z)
  add('nursery-planter',x,z,scale,0,base)
  add('nursery-seedling',x,z,scale,0,base+.47*scale,0)
  add('nursery-fan',x,z,scale,0,base+.47*scale,1)
 }
 groups['foxglove-bed-lod']=groups['foxglove-bed']
 return groups
}

// Shared by the glTF loader and both shader stages. Stone has no cutout texture.
export const estateSurfaces=Object.freeze({
 ordinary:0,glass:1,oak:2,leaf:3,trunk:4,petal:5,heroOakLeaf:6,heroOakBark:7,stone:8,yew:9,bloomLeaf:10,bloomFlower:11,bloomPistil:12,bloomStem:13
})
export function estateMaterialSurface(material){
 const kind=material.extras?.estateSurface
 if(kind!=='ordinary' && Object.hasOwn(estateSurfaces,kind))return estateSurfaces[kind]
 const family=material.name?.split(',')[0]
 if(family==='Leaf'||family==='Bud')return estateSurfaces.leaf
 if(family==='Trunk')return estateSurfaces.trunk
 if(family==='Flower')return estateSurfaces.petal
 if(family==='Yew')return estateSurfaces.yew
 if(family==='Limestone'||family==='Sandstone')return estateSurfaces.stone
 return estateSurfaces.ordinary
}

const vs=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in vec2 uv;
layout(location=4) in vec4 material;
layout(location=5) in vec4 instance;
layout(location=6) in vec4 rotation;
uniform mat4 vp;uniform vec2 wind;uniform float time;
out vec3 world;out vec3 norm;out vec3 col;out vec2 tex;flat out vec4 mat;flat out vec2 coverage;out float crown;
void main(){
 mat2 turn=mat2(rotation.y,-rotation.x,rotation.x,rotation.y);
 vec3 loc=pos*instance.w;
 world=vec3(0.,loc.y,0.)+instance.xyz;world.xz+=turn*loc.xz;
 norm=normalize(vec3(0.,normal.y,0.)+vec3((turn*normal.xz).x,0.,(turn*normal.xz).y));
 float leaf=(material.z==${estateSurfaces.oak}.?1.:material.z==${estateSurfaces.heroOakLeaf}.?.68:material.z==${estateSurfaces.leaf}.?.22:0.);
 world.xz+=wind*leaf*.015*clamp(pos.y*.39,0.,1.8)*sin(time*.91+world.x*.55+world.z*.36);
 if(material.z>=${estateSurfaces.bloomLeaf}.){
  vec2 gust=wind*.009;
  float rootPhase=instance.x*.91+instance.z*.43;
  float bend=pos.y*pos.y*(.57*sin(time*1.43+rootPhase)+.25*sin(time*2.18+rootPhase*2.7));
  world.xz+=gust*bend*instance.w;
 }
 crown=clamp(pos.y*.61,.0,1.);
 coverage=rotation.zw;
 col=color;mat=material;tex=uv;gl_Position=vp*vec4(world,1.);
}`
const fs=`#version 300 es
precision highp float;
in vec3 world;in vec3 norm;in vec3 col;in vec2 tex;flat in vec4 mat;flat in vec2 coverage;in float crown;
uniform vec3 eye;uniform float cloud;uniform float lightLevel;uniform sampler2D leaves;uniform sampler2D barkMap;
out vec4 outColor;
void main(){
 if(coverage.x>.0001||coverage.y<.9999){
  float threshold=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(threshold<coverage.x || threshold>=coverage.y)discard;
 }
 vec3 v=normalize(eye-world);vec3 n=normalize(norm);
 if(!gl_FrontFacing&&mat.z!=${estateSurfaces.oak}.)n=-n;
 vec3 l=normalize(vec3(.780,.430,.454));vec3 h=normalize(v+l);
 float lam=max(dot(n,l),0.),up=clamp(.48+.52*n.y,0.,1.);
 vec3 c=pow(max(col,vec3(0.)),vec3(.4545));
 float alpha=mat.w;
 if(mat.z==${estateSurfaces.oak}.){
  vec4 a=texture(leaves,tex);if(a.a<.39)discard;
  float outside=.44+.29*abs(dot(n,l))+.20*up;
  vec3 tint=mix(vec3(.73,.83,.78),vec3(1.25,1.12,.83),outside);
  c=a.rgb*c*tint*(.86+.24*outside);
 }else if(mat.z==${estateSurfaces.heroOakLeaf}.){
  vec4 skin=texture(leaves,tex);
  if(skin.a<.38)discard;
  // Bark-side leaves stay cool; light catches the exposed top and travels through their thin tips.
  float lightFacing=abs(dot(normalize(norm),l));
  float sky=clamp(.50+.50*normalize(norm).y,0.,1.);
  float canopy=mix(.72,1.12,sky)*(.86+.28*lightFacing);
  float translucence=pow(max(0.,dot(-v,l)),2.)*lightFacing;
  c=c*skin.rgb*canopy*mix(vec3(.86,.96,.82),vec3(1.23,1.07,.76),lightFacing*.64);
  c+=c*vec3(.44,.29,.045)*translucence;
 }else if(mat.z==${estateSurfaces.heroOakBark}.){
  vec2 barkUV=vec2(tex.x*2.0,tex.y*.35);
  vec4 bark=texture(barkMap,barkUV);
  vec2 stepUV=max(fwidth(barkUV)*.68,vec2(1./512.));
  float reliefX=texture(barkMap,barkUV+vec2(stepUV.x,0)).a-texture(barkMap,barkUV-vec2(stepUV.x,0)).a;
  float reliefY=texture(barkMap,barkUV+vec2(0,stepUV.y)).a-texture(barkMap,barkUV-vec2(0,stepUV.y)).a;
  vec3 around=cross(vec3(0,1,0),n);
  vec3 raised=normalize(n+.97*reliefX*around-.47*reliefY*cross(n,around));
  float sun=max(0.,dot(raised,l));
  float shade=mix(.60,.78,cloud)+mix(.88,.32,cloud)*sun;
  c*=shade*mix(vec3(.86,.95,1.02),vec3(1.24,1.07,.88),sun);
  c*=.88*bark.rgb+.32;
  c+=vec3(.037,.032,.023)*max(bark.a-.42,0.)*clamp(lam+.45,0.,1.);
 }else if(mat.z==${estateSurfaces.glass}.){
  vec3 r=reflect(-v,n);
  float fres=pow(1.-abs(dot(v,n)),3.);
  vec3 reflection=mix(vec3(.27,.37,.25),vec3(.64,.78,.83),smoothstep(-.12,.53,r.y));
  reflection=mix(reflection,vec3(.96,.82,.62),.25*pow(max(0.,dot(r,l)),3.));
  float glint=pow(max(0.,dot(h,n)),36.);
  float amber=smoothstep(.10,.31,c.r-c.b);
  float reflectedCloud=.5+.5*sin(r.x*13.+r.z*9.+2.3*sin(r.z*8.));
  reflection+=vec3(.075,.071,.06)*reflectedCloud;
  c=mix(c*vec3(1.06,1.025,.98),reflection,.30+.50*fres);
  c=mix(c,vec3(1.,.79,.47),amber*.49)+vec3(.98,.83,.58)*glint*.71;
  // At the green the lower panes reveal the orangery. The broad sky
  // reflection stays stronger at grazing angles and high on the barrel vault.
  float skylight=smoothstep(-.08,.5,r.y);
  float treeline=.04+.12*sin(r.x*12.+r.z*4.)+.045*sin(r.x*46.-r.z*27.);
  float reflectedLeaves=(1.-smoothstep(treeline-.12,treeline+.08,r.y));
  c=mix(c,vec3(.24,.34,.24),reflectedLeaves*(.13+.16*fres)*(1.-.45*cloud));
  // Sunset transmits through the lower panes while the curved roof reflects skylight.
  float transmission=(1.-fres)*(1.-skylight*.72)*(1.-cloud)*lightLevel;
  c+=vec3(.145,.078,.018)*transmission;
  alpha=clamp(.23+.065*amber+.26*skylight+.22*fres+.15*glint,.23,.88);
 }else if(mat.z>=${estateSurfaces.bloomLeaf}.){
  float shade=(.80+.20*crown)*(.65+.24*up+.24*lam);
  float sunFace=abs(dot(n,l)), back=max(-dot(n,l),0.);
  float clear=1.-cloud*.78;
  if(mat.z==${estateSurfaces.bloomLeaf}.){
   vec4 blade=texture(leaves,tex);if(blade.a<.36)discard;
   c*=blade.rgb*shade*mix(vec3(.86,.98,1.0),vec3(1.13,1.06,.85),lam*clear);
   c+=c*vec3(.44,.39,.12)*back*(.42+.58*max(dot(-v,l),0.))*clear;
   c+=vec3(.070,.084,.056)*pow(max(dot(n,h),0.),26.)*clear;
  }else if(mat.z==${estateSurfaces.bloomFlower}.){
   // Bracts have a silvery directional bloom. Their underlying cultivar tones
   // and the orange or pink threads stay legible against the dark fan leaves.
   float velvet=pow(1.-abs(dot(n,v)),2.9)*(.39+.61*sunFace);
   if(tex.x>.66)c*=texture(leaves,tex).rgb;
   c*=shade*mix(vec3(.92,.97,1.),vec3(1.15,1.06,.93),lam*clear);
   c+=vec3(.102,.116,.106)*velvet*clear+vec3(.068,.065,.052)*pow(max(dot(n,h),0.),32.)*clear;
  }else if(mat.z==${estateSurfaces.bloomPistil}.){
   c*=.82+.22*lam+.13*up;
   c+=vec3(.054,.032,.012)*pow(max(dot(n,h),0.),15.)*clear;
  }else c*=shade*vec3(.97,1.02,.90);
 }else{
  float metal=mat.x,rough=mat.y;
  float key=mix(.47,.75,cloud)+mix(.72,.29,cloud)*lam;
  float spec=pow(max(0.,dot(n,h)),mix(76.,13.,rough));
  c=c*key*mix(vec3(.83,.93,.94),vec3(1.10,1.014,.82),.21+.79*lam)*(.91+.12*up);
  c+=spec*(.06+metal*.66)*vec3(1.,.83,.58)*(1.-.46*cloud);
  if(mat.z==${estateSurfaces.trunk}.){
   float furrow=sin((world.x+world.z)*32.+1.7*sin(world.y*4.8+world.z*6.8)+.8*sin(world.y*12.1+world.x*4.2));
   float fine=.5+.5*sin((world.x-world.z)*162.+world.y*5.3+furrow*2.);
   c*=.84+.18*smoothstep(-.94,.52,furrow)+.07*fine;
   c+=vec3(.045,.037,.018)*pow(max(0.,furrow),6.)*up;
  }
  if(mat.z==${estateSurfaces.leaf}.){
   vec3 leafBase=pow(max(col,vec3(0.)),vec3(.4545));
   float sunFace=max(dot(n,l),0.), back=max(-dot(n,l),0.);
   float halfView=pow(max(dot(-v,l),0.),3.);
   float sheen=pow(max(dot(n,h),0.),18.);
   vec3 diffuse=mix(vec3(.69,.79,.76),vec3(1.14,1.10,.86),.17+.76*sunFace);
   float illumination=.68+.39*sunFace+.11*up;
   c=leafBase*diffuse*illumination;
   c+=leafBase*vec3(.40,.33,.09)*back*(.46+.72*halfView)*(1.-.70*cloud);
   c+=vec3(.13,.14,.065)*sheen*(1.-.55*cloud);
  }
  if(mat.z==${estateSurfaces.petal}.){
   vec3 petal=pow(max(col,vec3(0.)),vec3(.4545));
   c=petal*(.66+.30*max(dot(n,l),0.)+.14*up)+petal*vec3(.23,.13,.08)*max(-dot(n,l),0.);
  }
  if(mat.z==${estateSurfaces.stone}.){
   // Soft mineral veining and variations smaller than the joints of the ashlar.
   float veins=sin(world.x*.31+world.z*.17+.65*sin(world.y*1.8))*.5+sin(world.y*1.24+world.x*.12)*.5;
   c*=.97+.048*veins;
   c+=vec3(.026,.020,.010)*up;
  }
  if(mat.z==${estateSurfaces.yew}.){
   vec3 p=world*vec3(4.7,5.1,4.);
   float planes=.5*sin(p.x+.8*sin(p.y)+.7*p.z)+.5*sin(p.y*.79+1.8*sin(p.z*.85));
   float fade=1.-smoothstep(.22,1.5,length(fwidth(p)));
   float woven=.5+.5*sin(p.x*3.1+sin(p.y*1.4))*sin(p.z*2.5+p.y*.7);
   c=pow(max(col,vec3(0.)),vec3(.4545))*(.73+.34*lam+.11*up);
   c*=1.+fade*(.080*planes+.057*(woven-.5));
   c+=vec3(.090,.092,.031)*smoothstep(.57,.98,planes*.5+.5)*lam*fade;
  }
  if(metal>.3)c+=metal*vec3(.19,.16,.115)*pow(1.-abs(dot(n,v)),4.)*(.4+.6*up);
 }
 c*=lightLevel;float mist=clamp(length(world-eye)*.00028,0.,.32);
 c=mix(c,vec3(.77,.78,.67)*lightLevel,mist);
 outColor=vec4(c,alpha);
}`
function programFor(gl){
 const pg=gl.createProgram()
 for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
  const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh)
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Estate shader: '+gl.getShaderInfoLog(sh))
  gl.attachShader(pg,sh);gl.deleteShader(sh)
 }
 gl.linkProgram(pg)
 if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw Error('Estate materials: '+gl.getProgramInfoLog(pg))
 return pg
}
function parse(buffer){
 const dv=new DataView(buffer),n=dv.getUint32(12,true)
 if(dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2)throw Error('Invalid estate GLB')
 return {doc:JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n))),buffer,bin:28+n}
}
function elements({doc,bin,buffer},idx){
 const a=doc.accessors[idx],bv=doc.bufferViews[a.bufferView],lanes={VEC2:2,VEC3:3,VEC4:4,SCALAR:1}[a.type]
 const ctor={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
 return {data:new ctor(buffer,bin+(bv.byteOffset||0)+(a.byteOffset||0),a.count*lanes),lanes,normalized:a.normalized}
}
function batchGeometry(gl,vertices,indices,instanceBuffer,isBloom){
 const vao=gl.createVertexArray();gl.bindVertexArray(vao)
 const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
 const stride=15*4
 for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,3,24],[3,2,36],[4,4,44]]){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,stride,offset)
 }
 const ib=gl.createBuffer(),Index=vertices.length/15>65535?Uint32Array:Uint16Array
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
 gl.bindBuffer(gl.ARRAY_BUFFER,instanceBuffer)
 for(const [i,size,offset] of [[5,4,0],[6,isBloom?4:2,16]]){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,isBloom?32:24,offset);gl.vertexAttribDivisor(i,1)
 }
 gl.bindVertexArray(null)
 return {vao,count:indices.length,type:Index===Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT}
}
async function estateTexture(gl,image){
 const bitmap=await createImageBitmap(image,{premultiplyAlpha:'none'})
 const lastUnit=gl.getParameter(gl.ACTIVE_TEXTURE)
 gl.activeTexture(gl.TEXTURE7)
 const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap)
 gl.generateMipmap(gl.TEXTURE_2D)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 bitmap.close();gl.activeTexture(lastUnit)
 return texture
}
async function loadAsset(gl,name,sites,field){
 const url=new URL('./assets/'+name+'.glb',import.meta.url)
 const response=await fetch(url);if(!response.ok)throw Error('Could not load '+name+' ('+response.status+')')
 const asset=parse(await response.arrayBuffer()),doc=asset.doc
 const init=()=>({size:0,indexSize:0,at:0,indexAt:0})
 const solids=init(),glass=init(),ib=gl.createBuffer()
 const primitives=doc.meshes[0].primitives.map(mp=>{
  const m=doc.materials[mp.material],bucket=m.extras.estateSurface==='glass'?glass:solids
  const offset=bucket.size
  bucket.size+=doc.accessors[mp.attributes.POSITION].count;bucket.indexSize+=doc.accessors[mp.indices].count
  return {mp,m,bucket,offset}
 })
 for(const bucket of [solids,glass]){
  bucket.v=new Float32Array(bucket.size*15)
  bucket.ix=bucket.size>65535?new Uint32Array(bucket.indexSize):new Uint16Array(bucket.indexSize)
 }
 for(const {mp,m,bucket,offset} of primitives){
  const pbr=m.pbrMetallicRoughness,col=pbr.baseColorFactor
  const attrs=Object.fromEntries(Object.entries(mp.attributes).map(([k,i])=>[k,elements(asset,i)])),ps=attrs.POSITION.data,ns=attrs.NORMAL.data,c=attrs.COLOR_0,uv=attrs.TEXCOORD_0?.data
  const surface=estateMaterialSurface(m)
  const vertex=bucket.v,normFactor=c?.normalized?1/255:1
  for(let j=0;j<ps.length/3;j++){
   const k=bucket.at,a=j*3
   for(let q=0;q<3;q++){
    vertex[k+q]=ps[a+q];vertex[k+3+q]=ns[a+q]
    vertex[k+6+q]=col[q]*(c?c.data[j*c.lanes+q]*normFactor:1)
   }
   vertex[k+9]=uv?.[2*j]||0;vertex[k+10]=uv?.[2*j+1]||0
   vertex[k+11]=pbr.metallicFactor;vertex[k+12]=pbr.roughnessFactor;vertex[k+13]=surface;vertex[k+14]=col[3]
   bucket.at+=15
  }
  for(const index of elements(asset,mp.indices).data)bucket.ix[bucket.indexAt++]=index+offset
 }
 const textures=[]
 for(const im of doc.images??[]){
  const v=doc.bufferViews[im.bufferView],start=asset.bin+(v.byteOffset||0)
  const image=new Blob([new Uint8Array(asset.buffer,start,v.byteLength)],{type:im.mimeType})
  // All twelve portable plant assets embed the same leaf palette and silhouettes.
  // The real-time course decodes them into one texture shared by the field.
  const isFlower=bloomAssets.includes(name)
  const promise=isFlower?(field.atlas??=estateTexture(gl,image)):estateTexture(gl,image)
  textures.push(await promise)
 }
 const [texture,barkTexture]=textures
 const patchIndex=bloomAssets.indexOf(name)
 const bed=field.batches[patchIndex]
 const make=b=>b.ix.length?batchGeometry(gl,b.v,b.ix,ib,!!bed):null
 if(bed){
  gl.bindBuffer(gl.ARRAY_BUFFER,ib)
  gl.bufferData(gl.ARRAY_BUFFER,bed.positions.byteLength,gl.DYNAMIC_DRAW)
 }
 return {name,solid:make(solids),glass:make(glass),texture,barkTexture,ib,sites,bed,visible:new Float32Array(6*sites.length),count:0}
}
const bounds={'glasshouse':[0,6,22],'balustrade-terrace':[0,0,28],'terrace-parasol':[0,1.5,2.4],'estate-oak':[0,4,6.5],'keeper-oak':[0,6.1,11.7],'estate-tee-marker':[0,.1,.30]}
export function createEstateWorld(gl,height){
 const pg=programFor(gl),u=Object.fromEntries(['vp','eye','time','cloud','lightLevel','wind','leaves','barkMap'].map(n=>[n,gl.getUniformLocation(pg,n)]))
 const groups=layout(height),field=createFlowerField(height);let assets=[],stage=0
 const ready=Promise.all(files.map(n=>loadAsset(gl,n,groups[n],field))).then(result=>{
  assets=result;gl.canvas.dataset.estateAssets=String(assets.length)
 })
 function draw(state,camera,vp,planes,light){
  if(!assets.length)return
  if(Number.isInteger(state.gardenStage))stage=Math.max(0,Math.min(2,state.gardenStage))
  if(gl.canvas.dataset.estateGardenStage!==String(stage))gl.canvas.dataset.estateGardenStage=String(stage)
  const moved=field.update(camera,vp,planes,stage,state.address??state.ball,state.time??0)
  const planeSize=planes.map(p=>Math.hypot(p[0],p[1],p[2]))
  gl.useProgram(pg);gl.uniformMatrix4fv(u.vp,false,vp);gl.uniform3fv(u.eye,camera.eye)
  gl.uniform1f(u.time,state.time||0);gl.uniform1f(u.cloud,light.conditions[0])
  gl.uniform1f(u.lightLevel,light.weatherLight[0]>.5?.46:1.005);gl.uniform2fv(u.wind,light.localWind);gl.uniform1i(u.leaves,7);gl.uniform1i(u.barkMap,8)
  gl.activeTexture(gl.TEXTURE7);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.depthMask(true)
  for(const a of assets){
   if(a.bed){
    const count=a.count=a.bed.count
    if(!count)continue
    if(moved){
     gl.bindBuffer(gl.ARRAY_BUFFER,a.ib)
     gl.bufferSubData(gl.ARRAY_BUFFER,0,a.bed.positions,0,count*8)
    }
    if(a.texture)gl.bindTexture(gl.TEXTURE_2D,a.texture)
    gl.bindVertexArray(a.solid.vao)
    gl.drawElementsInstanced(gl.TRIANGLES,a.solid.count,a.solid.type,0,count)
    continue
   }
   const [cx,cy,r]=bounds[a.name]??[0,.8,2.2];let n=0
   for(const t of a.sites){
    if(t.stage!==null && t.stage!==stage)continue
    const x=t[0]+cx*t[3],y=t[1]+cy*t[3],z=t[2],rad=r*t[3],d=Math.hypot(x-camera.eye[0],y-camera.eye[1],z-camera.eye[2])
    if(a.name==='keeper-oak'||t.keeperStandIn){
     // Choose both forms from the same ground position so no angle or zoom can open a hole between LODs.
     const range=Math.hypot(t[0]-camera.eye[0],t[2]-camera.eye[2])
     if(a.name==='keeper-oak'?range>65:range<=65)continue
    }
    if(a.name==='seven-leaf-border'&&d>17 || a.name==='seven-leaf-border-lod'&&d<=17)continue
    if(a.name==='foxglove-bed'&&d>13 || a.name==='foxglove-bed-lod'&&(d<=13 || d>155 && t[3]<2.4))continue
    if(planes.some((p,i)=>p[0]*x+p[1]*y+p[2]*z+p[3]<-rad*planeSize[i]))continue
    a.visible.set(t,n*6);n++
   }
   a.count=n;if(!n)continue
   gl.bindBuffer(gl.ARRAY_BUFFER,a.ib);gl.bufferData(gl.ARRAY_BUFFER,a.visible.subarray(0,n*6),gl.DYNAMIC_DRAW)
   if(a.barkTexture){gl.activeTexture(gl.TEXTURE8);gl.bindTexture(gl.TEXTURE_2D,a.barkTexture);gl.activeTexture(gl.TEXTURE7)}
   if(a.texture)gl.bindTexture(gl.TEXTURE_2D,a.texture)
   if(a.solid){gl.bindVertexArray(a.solid.vao);gl.drawElementsInstanced(gl.TRIANGLES,a.solid.count,a.solid.type,0,n)}
  }
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)
  for(const a of assets)if(a.count && a.glass){gl.bindVertexArray(a.glass.vao);gl.drawElementsInstanced(gl.TRIANGLES,a.glass.count,a.glass.type,0,a.count)}
  gl.bindVertexArray(null);gl.disable(gl.BLEND);gl.depthMask(true)
 }
 return {ready,draw}
}
