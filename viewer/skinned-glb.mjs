import {createDetailPose,detailFrameKey} from '../animation/estate-detail.mjs'
// Local, glTF 2.0 draw path for the Boofio equipment pack. All transforms are column-major.
export const identity = () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1])
export function multiply(a,b,out=new Float32Array(16)) {
 for(let c=0;c<4;c++) for(let r=0;r<4;r++) out[c*4+r]=a[r]*b[c*4]+a[r+4]*b[c*4+1]+a[r+8]*b[c*4+2]+a[r+12]*b[c*4+3]
 return out
}
export function transform(translation=[0,0,0],q=[0,0,0,1],s=[1,1,1],out=new Float32Array(16)) {
 const [x,y,z,w]=q
 out.set([(1-2*(y*y+z*z))*s[0],2*(x*y+w*z)*s[0],2*(x*z-w*y)*s[0],0,
  2*(x*y-w*z)*s[1],(1-2*(x*x+z*z))*s[1],2*(y*z+w*x)*s[1],0,
  2*(x*z+w*y)*s[2],2*(y*z-w*x)*s[2],(1-2*(x*x+y*y))*s[2],0,...translation,1])
 return out
}

const actorVS=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in uvec4 aJoints;
layout(location=4) in vec4 aWeights;
layout(location=5) in vec4 aColor;
uniform highp sampler2D uPalette;
uniform mat4 uWorld,uVp,uPart;
uniform bool uSkinned,uCaster;
uniform vec3 uSunLocal;
out vec3 vNormal,vWorld,vShadow;
out vec4 vColor;
out vec2 vUV;
mat4 joint(int j){
 return mat4(texelFetch(uPalette,ivec2(0,j),0),texelFetch(uPalette,ivec2(1,j),0),
             texelFetch(uPalette,ivec2(2,j),0),texelFetch(uPalette,ivec2(3,j),0));
}
void main(){
 mat4 pose=uPart;
 if(uSkinned){
  pose=joint(int(aJoints.x))*aWeights.x+joint(int(aJoints.y))*aWeights.y+
       joint(int(aJoints.z))*aWeights.z+joint(int(aJoints.w))*aWeights.w;
 }
 vec3 local=(pose*vec4(aPosition,1)).xyz;
 vUV=aUV;vColor=aColor;
 // Both a point and all points on its sun ray project onto the same floor texel.
 // Local elevation then supplies a strictly ordered depth along that ray.
 vec2 shadow=local.xz-uSunLocal.xz*(local.y/max(.18,uSunLocal.y));
 float lightZ=clamp(.75-local.y*.72,-.985,.985);
 vShadow=vec3(shadow/7.+.5,lightZ*.5+.5);
 if(uCaster){
  gl_Position=vec4(shadow/3.5,lightZ,1); vNormal=vec3(0,1,0); vWorld=vec3(0);
 }else{
  vec4 world=uWorld*vec4(local,1);vWorld=world.xyz;
  vNormal=mat3(uWorld*pose)*aNormal;gl_Position=uVp*world;
 }
}`
const actorFS=`#version 300 es
precision highp float;
uniform sampler2D uBase,uNormalMap,uOrm;
uniform float uAoStrength;
uniform highp sampler2DShadow uLightDepth;
uniform float uTranslucency;
uniform float uNormalScale,uMetal,uRough;
uniform bool uTextured,uCaster,uSelfShadow;
uniform int uSurface;
uniform vec4 uFactor;
uniform vec3 uEye,uSun,uWeather;
in vec2 vUV;in vec3 vNormal,vWorld,vShadow;in vec4 vColor;
out vec4 frag;
vec3 linearToDisplay(vec3 c){return mix(12.92*c,1.055*pow(max(c,vec3(.0001)),vec3(1./2.4))-.055,step(vec3(.0031308),c));}
float sunVisibility(vec3 geometricNormal){
 if(!uSelfShadow || any(lessThan(vShadow.xy,vec2(.003))) || any(greaterThan(vShadow.xy,vec2(.997))))return 1.;
 vec2 texel=1./vec2(textureSize(uLightDepth,0));
 // The comparison uses light-space depth. A normal-dependent bias takes the
 // steep side of the cheek and the narrow doubled brim out of self acne.
 float z=vShadow.z-mix(.0032,.0012,max(dot(geometricNormal,uSun),0.));
 const vec2 taps[8]=vec2[8](vec2(-.26,-.96),vec2(.66,-.70),vec2(.95,.17),vec2(.38,.86),
   vec2(-.48,.73),vec2(-.90,.18),vec2(-.40,-.22),vec2(.24,.17));
 float sum=0.;
 float radius=uSurface==1?mix(2.4,3.9,uTranslucency):2.2;
 for(int i=0;i<8;i++){
  sum+=texture(uLightDepth,vec3(vShadow.xy+taps[i]*texel*radius,z));
 }
 return sum*.125;
}
void main(){
 vec4 base=uFactor*vColor*(uTextured?texture(uBase,vUV):vec4(1));
 if(base.a<.32)discard;
 if(uCaster){frag=vec4(1);return;}
 vec3 geometricNormal=normalize(vNormal),n=geometricNormal;
 if(uNormalScale>0.){
  vec3 dp1=dFdx(vWorld),dp2=dFdy(vWorld);
  vec2 uv1=dFdx(vUV),uv2=dFdy(vUV);
  vec3 dx=cross(dp2,n),dy=cross(n,dp1);
  vec3 tangent=dx*uv1.x+dy*uv2.x,bitangent=dx*uv1.y+dy*uv2.y;
  float span=max(dot(tangent,tangent),dot(bitangent,bitangent));
  if(span>1.e-18){
   vec3 detail=texture(uNormalMap,vUV).xyz*2.-1.;
   n=normalize((tangent*detail.x+bitangent*detail.y)*inversesqrt(span)*uNormalScale+n*detail.z);
  }
 }
 vec3 view=normalize(uEye-vWorld),halfVector=normalize(view+uSun);
 float ndl=dot(n,uSun),nv=clamp(dot(n,view),0.,1.),nh=max(dot(n,halfVector),0.);
 float skyWeight=smoothstep(-.85,.93,n.y);
 float cloud=uWeather.x,wet=uWeather.y,night=uWeather.z;
 float sun=(1.-.93*cloud)*(1.-.91*night);
 float visibility=sunVisibility(geometricNormal);
 float key=max(ndl,0.)*sun*mix(visibility,sqrt(visibility),uSurface==1?.55:.0);
 vec3 albedo=base.rgb*mix(vec3(1),vec3(.78,.84,.89),wet*(1.-uMetal)*.64);
 // Cool light from the sky and the soft bounce from the grass still reach
 // the player below the brim. The right shoulder gets the direct amber key.
 vec3 fill=mix(vec3(.225,.209,.145),vec3(.59,.65,.71),skyWeight);
 fill=mix(fill,vec3(.48,.52,.57),cloud*.62);
 float viewFill=max(dot(n,normalize(vec3(-.68,.36,-.63))),0.);
 fill+=viewFill*vec3(.19,.15,.128);
 vec3 skyDiffuse=albedo*fill;
 vec3 keyColor=mix(vec3(1.42,1.14,.74),vec3(.89,.92,.98),cloud);
 vec3 color=skyDiffuse+albedo*keyColor*key;
 // Large areas of sunlit ivory stone and grass open onto the golfer from the
 // near side. This broad, world-fixed reflection models the cheek in the brim's shade.
 vec3 openSky=normalize(vec3(.65,.64,-.46));
 float openN=clamp((dot(n,openSky)+.18)/1.18,0.,1.);
 float openLight=(1.-.65*cloud)*(1.-.85*night);
 vec3 reflectedHalf=normalize(view+openSky);
 float reflectedSpec=max(dot(n,reflectedHalf),0.);
 vec3 reflection=reflect(-view,n);
 float horizon=exp(-12.*abs(reflection.y-.06));
 vec3 environment=mix(vec3(.11,.145,.082),vec3(.62,.74,.88),smoothstep(-.20,.49,reflection.y))+horizon*vec3(.23,.22,.17);
 vec3 orm=texture(uOrm,vUV).rgb;
 float metal=uMetal*orm.b;
 float rough=clamp(orm.g*uRough*(1.-wet*.12),.035,1.);
 float grazing=pow(1.-nv,3.);
 if(uSurface==1){
  // Red and amber scatter farther than blue across the diffuse terminator.
  // Preserve the form under the brim; a low-frequency bounce lights the brow and nose.
  vec3 wrapped=clamp((vec3(ndl)+vec3(.39,.25,.15))/vec3(1.39,1.25,1.15),0.,1.);
  vec3 skinAmbience=albedo*fill*vec3(.89,.84,.84);
  color=skinAmbience+albedo*keyColor*wrapped*sun*mix(visibility,sqrt(visibility),.38);
  color+=albedo*vec3(.62,.50,.43)*pow(openN,1.4)*openLight;
  float scatter=uTranslucency*(1.-nv)*(1.-nv)*smoothstep(-.85,.45,-ndl);
  color+=albedo*vec3(.35,.077,.029)*scatter*sun;
  // Broad skin oil lobe and a smaller highlight on the nose and moist lip.
  color+=vec3(.19,.12,.089)*pow(reflectedSpec,mix(43.,17.,rough))*openLight;
  color+=vec3(.15,.093,.068)*pow(nh,mix(65.,24.,rough))*sun*visibility;
 }else if(uSurface==2){
  float glint=pow(reflectedSpec,115.);
  float orbitalShade=mix(.73,1.,visibility);
  color=albedo*(fill*.92+keyColor*key+vec3(.37,.34,.32)*openN*openLight)*orbitalShade;
  color+=vec3(.90,.91,.86)*glint*(1.-.75*night);
  color+=vec3(.56,.61,.59)*pow(nh,145.)*sun*visibility+.045*grazing*environment;
 }else if(uSurface==3){
  // At the edge of a felt cap individual fibres catch low sunlight even where
  // the cloth underneath is dark. Its diffuse colour still reads through the sheen.
  float fuzz=pow(1.-nv,2.6);
  color+=albedo*vec3(.20,.17,.13)*openN*openLight;
  float rim=fuzz*(.20+.80*sun)*(.28+.72*skyWeight)*(.47+.53*visibility);
  color+=vec3(.28,.221,.136)*rim;
 }else if(uSurface==4){
  color+=vec3(.22,.15,.093)*pow(nh,24.)*sun*visibility+.035*environment*grazing;
 }else if(uSurface==5){
  color+=vec3(.09,.054,.030)*pow(nh,18.)*sun*visibility;
 }else{
  vec3 fres=mix(vec3(.028),albedo,metal);
  color=color*mix(1.,.31,metal)+fres*(environment*(.50+metal)+
    pow(nh,mix(122.,13.,rough))*mix(4.,.42,rough)*sun*visibility);
 }
 color*=mix(1.,orm.r,uAoStrength);
 color*=mix(vec3(1),vec3(.44,.53,.72),night);
 color=color/(1.+.13*color);
 frag=vec4(linearToDisplay(color),1);
}`
const floorVS=`#version 300 es
uniform mat4 uVp,uWorld;
uniform vec2 uGround;
out vec2 uv;
void main(){
 uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 vec2 xz=(uv*2.-1.)*3.5;
 gl_Position=uVp*uWorld*vec4(xz.x,dot(uGround,xz)+.004,xz.y,1.);
}`
const floorFS=`#version 300 es
precision highp float;
uniform sampler2D uShadow;
uniform float uShadowStrength;
in vec2 uv;out vec4 frag;
void main(){
 if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1)))) discard;
 float a=0.; for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++){
  a+=texture(uShadow,uv+vec2(i,j)*.0028).r/25.;
 }
 if(a<.004)discard;
 frag=vec4(.075,.115,.087,.44*a*uShadowStrength);
}`

export function program(gl,vert,frag) {
 const p=gl.createProgram()
 for(const [type,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
  const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh)
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
  gl.attachShader(p,sh);gl.deleteShader(sh)
 }
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p
}
function locations(gl,p,names) {
 return Object.fromEntries(names.split(' ').map(n=>[n,gl.getUniformLocation(p,n)]))
}
function surfaceKind(role){
 if(role==='skin')return 1
 if(role==='eyes')return 2
 if(['cap','cap_trim','shirt','shirt_trim','thread','trousers','socks','glove'].includes(role))return 3
 if(['shoes','shoe_sole','waistband'].includes(role))return 4
 if(role==='hair')return 5
 return 0
}
const componentSizes={5121:1,5123:2,5125:4,5126:4}
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
async function asset(gl,url) {
 const res=await fetch(url);if(!res.ok)throw Error('Could not load '+url+' ('+res.status+')')
 const file=await res.arrayBuffer(),header=new DataView(file)
 if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2)throw Error('Expected binary glTF 2.0')
 const jsonBytes=header.getUint32(12,true),binary=28+jsonBytes
 const data=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,jsonBytes)))
 const srgbSources=new Set(data.materials.map(m=>m.pbrMetallicRoughness?.baseColorTexture?.index).filter(i=>i!==undefined).map(i=>data.textures[i].source))
 const textures=await Promise.all((data.images||[]).map(async (im,index)=>{
  const v=data.bufferViews[im.bufferView]
  const blob=new Blob([new Uint8Array(file,binary+(v.byteOffset||0),v.byteLength)],{type:im.mimeType})
  const image=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'})
  const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE9);const previous=gl.getParameter(gl.TEXTURE_BINDING_2D)
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.texImage2D(gl.TEXTURE_2D,0,srgbSources.has(index)?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,image);image.close()
  gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.bindTexture(gl.TEXTURE_2D,previous);gl.activeTexture(active)
  return tex
 }))
 const vaos=[],buffers=[],cache=new Map()
 function bindView(index,target){
  const key=index+'-'+target
  if(cache.has(key)){gl.bindBuffer(target,cache.get(key));return}
  const buf=gl.createBuffer(),v=data.bufferViews[index];buffers.push(buf);cache.set(key,buf)
  gl.bindBuffer(target,buf);gl.bufferData(target,new Uint8Array(file,binary+(v.byteOffset||0),v.byteLength),gl.STATIC_DRAW)
 }
 const oldVao=gl.getParameter(gl.VERTEX_ARRAY_BINDING),oldArray=gl.getParameter(gl.ARRAY_BUFFER_BINDING)
 const parts=[]
 for(const node of data.nodes.filter(n=>n.mesh!==undefined)){
  for(const p of data.meshes[node.mesh].primitives){
   const vao=gl.createVertexArray();vaos.push(vao);gl.bindVertexArray(vao)
   for(const [slot,key] of ['POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0','COLOR_0'].entries()){
    if(p.attributes[key]===undefined)continue
    const a=data.accessors[p.attributes[key]],v=data.bufferViews[a.bufferView]
    bindView(a.bufferView,gl.ARRAY_BUFFER);gl.enableVertexAttribArray(slot)
    if(key==='JOINTS_0')gl.vertexAttribIPointer(slot,widths[a.type],a.componentType,v.byteStride||0,a.byteOffset||0)
    else gl.vertexAttribPointer(slot,widths[a.type],a.componentType,!!a.normalized,v.byteStride||0,a.byteOffset||0)
   }
   const ix=data.accessors[p.indices];bindView(ix.bufferView,gl.ELEMENT_ARRAY_BUFFER)
   const mat=data.materials[p.material].pbrMetallicRoughness||{}
   const tex=mat.baseColorTexture&&textures[data.textures[mat.baseColorTexture.index].source]
   const normal=data.materials[p.material].normalTexture
   const role=data.materials[p.material].extras?.wardrobeRole
   const materialName=data.materials[p.material].name??''
   const translucency=role!=='skin'?0:/ear|concha|waterline/i.test(materialName)?.88:/nose|alar|lip/i.test(materialName)?.66:.36
   const packed=mat.metallicRoughnessTexture
   const orm=packed && textures[data.textures[packed.index].source]
   const ao=data.materials[p.material].occlusionTexture
   parts.push({vao,ix,tex,mat,orm,aoStrength:ao && packed?.index===ao.index ? (ao.strength??1) : 0,role,kind:surfaceKind(role),translucency,normal:normal&&textures[data.textures[normal.index].source],normalScale:normal?.scale??1})
  }
 }
 gl.bindVertexArray(oldVao);gl.bindBuffer(gl.ARRAY_BUFFER,oldArray)
 let rig=null
 if(data.skins?.length){
  const s=data.skins[0],a=data.accessors[s.inverseBindMatrices],v=data.bufferViews[a.bufferView]
  const bind=new Float32Array(file,binary+(v.byteOffset||0)+(a.byteOffset||0),s.joints.length*16)
  const parent=new Map();data.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent.set(c,i)))
  const joints=s.joints.map(index=>data.nodes[index])
  const parents=s.joints.map(i=>s.joints.indexOf(parent.get(i)))
  if(parents.some((par,i)=>par>=i))throw Error('The Boofio skeleton must be in parent-first order.')
  const detailCount=s.extras?.detailRig==='estate-portrait-v1'?joints.length-s.extras.baseJointCount:0
  const baseCount=joints.length-detailCount
  if(detailCount<0 || (detailCount && joints.slice(baseCount).some(n=>!n.extras?.boofioDetail?.role)))throw Error('Incomplete Boofio detail skin')
  const detail=detailCount?createDetailPose(joints.slice(baseCount)):null
  rig={joints,parents,baseCount,detail,ib:joints.map((_,i)=>bind.slice(i*16,i*16+16)),global:joints.map(identity),pal:new Float32Array(joints.length*16)}
 }
 return {parts,rig,dispose(){vaos.forEach(v=>gl.deleteVertexArray(v));buffers.forEach(b=>gl.deleteBuffer(b));textures.forEach(t=>gl.deleteTexture(t))}}
}

export async function loadGolfActor(gl,playerURL,clubURL,{jointCount=66}={}) {
 let player=await asset(gl,playerURL)
 let current,requestId=0,closed=false
 try{current=await asset(gl,clubURL)}catch(error){player.dispose();throw error}
 let rig=player.rig
 if(!rig||rig.baseCount!==jointCount||rig.joints.length>256){player.dispose();current.dispose();throw Error('Expected a '+jointCount+'-joint golfer rig.')}
 const main=program(gl,actorVS,actorFS),ground=program(gl,floorVS,floorFS)
 const u=locations(gl,main,'uWorld uVp uPart uSkinned uCaster uPalette uBase uOrm uAoStrength uNormalMap uNormalScale uTranslucency uEye uSun uSunLocal uWeather uTextured uFactor uMetal uRough uSurface uSelfShadow uLightDepth')
 const gu=locations(gl,ground,'uVp uWorld uShadow uGround uShadowStrength')
 const initialActive=gl.getParameter(gl.ACTIVE_TEXTURE),initialFb=gl.getParameter(gl.FRAMEBUFFER_BINDING)
 gl.activeTexture(gl.TEXTURE9);const initialTex=gl.getParameter(gl.TEXTURE_BINDING_2D)
 const white=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,white);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 const palette=gl.createTexture(),shadowTex=gl.createTexture(),lightDepth=gl.createTexture(),clearDepth=gl.createTexture(),fbo=gl.createFramebuffer(),blankVao=gl.createVertexArray()
 function surface(tex,format,w,h,filter){
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 }
 const shadowSize=896
 function shadowSurface(texture,size){
  surface(texture,gl.DEPTH_COMPONENT24,size,size,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
 }
 surface(palette,gl.RGBA32F,4,jointCount===66?256:rig.joints.length,gl.NEAREST);surface(shadowTex,gl.R8,shadowSize,shadowSize,gl.LINEAR)
 shadowSurface(clearDepth,1);shadowSurface(lightDepth,shadowSize)
 gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadowTex,0)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,lightDepth,0)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Could not allocate character shadow target.')
 gl.bindFramebuffer(gl.FRAMEBUFFER,initialFb);gl.bindTexture(gl.TEXTURE_2D,initialTex);gl.activeTexture(initialActive)
 const unit=8,local=identity(),hand=identity(),staticIdentity=identity()
 const diagnostics={bodyPrimitives:player.parts.length,triangles:player.parts.reduce((n,p)=>n+p.ix.count/3,0),joints:rig.joints.length,paletteUploadBytesPerPose:rig.pal.byteLength,bodyVertexUploadsPerFrame:0,poseUploads:0}
 let lastPose=null,lastDetailKey=null,playerRequest=0
 function drawParts(model,skinned,world,wardrobe){
  gl.uniform1i(u.uSkinned,skinned?1:0);gl.uniformMatrix4fv(u.uPart,false,world)
  gl.vertexAttrib4f(5,1,1,1,1) // glTF default for primitives without COLOR_0
  if(!skinned)gl.vertexAttribI4ui(3,0,0,0,0)
  for(const {vao,ix,mat,tex,orm,aoStrength,normal,normalScale,role,kind,translucency} of model.parts){
   gl.bindVertexArray(vao);gl.activeTexture(gl.TEXTURE0+unit+1);gl.bindTexture(gl.TEXTURE_2D,tex||white)
   gl.activeTexture(gl.TEXTURE0+unit+2);gl.bindTexture(gl.TEXTURE_2D,normal||white);gl.uniform1f(u.uNormalScale,normal?normalScale:0);
   gl.activeTexture(gl.TEXTURE0+unit+4);gl.bindTexture(gl.TEXTURE_2D,orm||white);gl.uniform1f(u.uAoStrength,aoStrength);
   gl.uniform1i(u.uSurface,kind);gl.uniform1f(u.uTranslucency,translucency);gl.uniform1i(u.uTextured,tex?1:0);gl.uniform4fv(u.uFactor,wardrobe?.[role]||mat.baseColorFactor||[1,1,1,1])
   gl.uniform1f(u.uMetal,mat.metallicFactor??1);gl.uniform1f(u.uRough,mat.roughnessFactor??1)
   gl.drawElements(gl.TRIANGLES,ix.count,ix.componentType,ix.byteOffset||0)
  }
 }
 // Camera movement does not alter the local shadow. Meter frames often share a
 // quantized pose. Reuse its shadow map until a light, club, outfit or pose changes.
 let cachedCaster=null,cachedEquipment=null,cachedJoints=null,cachedDetailKey=null,cachedWardrobe
 const cachedHand=new Float32Array(16),cachedSun=new Float32Array(3)
 function shadowChanged(joints,detailKey,wardrobe,sunLocal){
  if(player===cachedCaster && current===cachedEquipment && joints===cachedJoints && detailKey===cachedDetailKey && wardrobe===cachedWardrobe){
   let moved=false
   for(let i=0;i<16&&!moved;i++)moved=hand[i]!==cachedHand[i]
   for(let i=0;i<3&&!moved;i++)moved=Math.abs(sunLocal[i]-cachedSun[i])>1.e-5
   if(!moved)return false
  }
  cachedCaster=player;cachedEquipment=current;cachedJoints=joints;cachedDetailKey=detailKey;cachedWardrobe=wardrobe
  cachedHand.set(hand);cachedSun.set(sunLocal)
  return true
 }
 function draw({vp,world=staticIdentity,joints,detailState,club,eye,shadow=true,ground:grade=[0,0],sun=[-.57,.76,.32],weather,wardrobe}){
  const previous={program:gl.getParameter(gl.CURRENT_PROGRAM),vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING),active:gl.getParameter(gl.ACTIVE_TEXTURE),
   framebuffer:gl.getParameter(gl.FRAMEBUFFER_BINDING),viewport:gl.getParameter(gl.VIEWPORT),depth:gl.isEnabled(gl.DEPTH_TEST),blend:gl.isEnabled(gl.BLEND),cull:gl.isEnabled(gl.CULL_FACE),
   mask:gl.getParameter(gl.DEPTH_WRITEMASK),blendSrc:gl.getParameter(gl.BLEND_SRC_RGB),blendDst:gl.getParameter(gl.BLEND_DST_RGB),blendSrcAlpha:gl.getParameter(gl.BLEND_SRC_ALPHA),blendDstAlpha:gl.getParameter(gl.BLEND_DST_ALPHA)}
  const bindings=[unit,unit+1,unit+2,unit+3,unit+4].map(i=>{gl.activeTexture(gl.TEXTURE0+i);return gl.getParameter(gl.TEXTURE_BINDING_2D)})
  gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,palette)
  const detailKey=rig.detail?detailFrameKey(detailState):null
  if(lastPose!==joints||lastDetailKey!==detailKey){
   const details=rig.detail?.(joints,detailState)
   for(let i=0;i<rig.joints.length;i++){
    const j=i<rig.baseCount?joints[i]:details[i-rig.baseCount];if(j.name!==rig.joints[i].name)throw Error('Unexpected joint '+j.name+' at '+i)
    transform(j.translation,j.rotation,[1,1,1],local)
    const p=rig.parents[i];if(p<0)rig.global[i].set(local);else multiply(rig.global[p],local,rig.global[i])
    multiply(rig.global[i],rig.ib[i],rig.pal.subarray(i*16,i*16+16))
   }
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,4,rig.joints.length,gl.RGBA,gl.FLOAT,rig.pal)
   diagnostics.poseUploads++;lastPose=joints;lastDetailKey=detailKey
  }
  transform(club.translation,club.rotation,club.scale,hand)
  const clamp01=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0))
  const cloud=clamp01(((weather?.cloud??.21)-.26)/.68),rain=clamp01(weather?.rain)
  const overcast=Math.max(cloud*cloud*(3-2*cloud),rain*.74)
  const wet=Math.max(rain,clamp01(weather?.wetness)),night=weather?.isDay===false?1:0
  const sunLen=Math.hypot(...sun),dir=sun.map(n=>n/sunLen)
  const sunLocal=[0,1,2].map(i=>(world[i*4]*dir[0]+world[i*4+1]*dir[1]+world[i*4+2]*dir[2])/Math.hypot(world[i*4],world[i*4+1],world[i*4+2]))
  gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.useProgram(main)
  gl.uniform1i(u.uLightDepth,unit+3);gl.uniform1i(u.uSelfShadow,0);
  gl.activeTexture(gl.TEXTURE0+unit+3);gl.bindTexture(gl.TEXTURE_2D,clearDepth);
  gl.uniform1i(u.uPalette,unit);gl.uniform1i(u.uBase,unit+1);gl.uniform1i(u.uOrm,unit+4);gl.uniform1i(u.uNormalMap,unit+2);gl.uniform3fv(u.uEye,eye);gl.uniform3fv(u.uSun,dir);gl.uniform3fv(u.uSunLocal,sunLocal);gl.uniform3f(u.uWeather,overcast,wet,night)
  gl.uniformMatrix4fv(u.uWorld,false,world);gl.uniformMatrix4fv(u.uVp,false,vp)
  if(shadow){
   if(shadowChanged(joints,detailKey,wardrobe,sunLocal)){
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,shadowSize,shadowSize);gl.enable(gl.DEPTH_TEST);gl.depthMask(true)
    gl.clearBufferfv(gl.DEPTH,0,new Float32Array([1]))
    gl.clearBufferfv(gl.COLOR,0,new Float32Array([0,0,0,0]))
    gl.uniform1i(u.uCaster,1);drawParts(player,true,staticIdentity,wardrobe);drawParts(current,false,hand)
    gl.bindFramebuffer(gl.FRAMEBUFFER,previous.framebuffer);gl.viewport(...previous.viewport)
   }
   gl.useProgram(ground);gl.bindVertexArray(blankVao);gl.activeTexture(gl.TEXTURE0+unit+1)
   gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.uniform1i(gu.uShadow,unit+1)
   gl.uniformMatrix4fv(gu.uWorld,false,world);gl.uniformMatrix4fv(gu.uVp,false,vp);gl.uniform2fv(gu.uGround,grade);gl.uniform1f(gu.uShadowStrength,(1.-.76*overcast)*(1.-.62*night))
   gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND)
   gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.TRIANGLES,0,3)
  }
  gl.useProgram(main);gl.uniform1i(u.uSelfShadow,shadow?1:0);gl.activeTexture(gl.TEXTURE0+unit+3);gl.bindTexture(gl.TEXTURE_2D,shadow?lightDepth:clearDepth);
  gl.uniform1i(u.uCaster,0);gl.disable(gl.BLEND);gl.depthMask(true);gl.enable(gl.DEPTH_TEST)
  drawParts(player,true,staticIdentity,wardrobe);drawParts(current,false,hand)
  gl.bindVertexArray(previous.vao);gl.useProgram(previous.program)
  for(const [flag,enabled] of [[gl.CULL_FACE,previous.cull],[gl.DEPTH_TEST,previous.depth],[gl.BLEND,previous.blend]]){if(enabled)gl.enable(flag);else gl.disable(flag)}
  gl.blendFuncSeparate(previous.blendSrc,previous.blendDst,previous.blendSrcAlpha,previous.blendDstAlpha);gl.depthMask(previous.mask)
  for(let i=0;i<bindings.length;i++){gl.activeTexture(gl.TEXTURE0+unit+i);gl.bindTexture(gl.TEXTURE_2D,bindings[i])}gl.activeTexture(previous.active)
 }
 return {draw,diagnostics,get restJoints(){return rig.joints.map((joint,i)=>({
  name:joint.name,parent:rig.parents[i],translation:[...(joint.translation||[0,0,0])],rotation:[...(joint.rotation||[0,0,0,1])]
 }))},async setPlayer(url){
  const token=++playerRequest,next=await asset(gl,url);
  if(token!==playerRequest||closed){next.dispose();return false}
  if(!next.rig||next.rig.baseCount!==rig.baseCount||next.rig.joints.length>(jointCount===66?256:jointCount)||rig.joints.slice(0,rig.baseCount).some((j,i)=>j.name!==next.rig.joints[i].name)){next.dispose();throw Error('Outfit must use the Boofio fit skeleton.')}
  player.dispose();player=next;rig=next.rig;lastPose=null;lastDetailKey=null;diagnostics.joints=rig.joints.length;diagnostics.paletteUploadBytesPerPose=rig.pal.byteLength;diagnostics.bodyPrimitives=next.parts.length;diagnostics.triangles=next.parts.reduce((n,p)=>n+p.ix.count/3,0);return true
 },async setClub(url){const token=++requestId,next=await asset(gl,url)
  if(token!==requestId||closed){next.dispose();return false}current.dispose();current=next;return true},
  dispose(){closed=true;requestId++;player.dispose();current.dispose();gl.deleteProgram(main);gl.deleteProgram(ground);gl.deleteTexture(white);gl.deleteTexture(palette);gl.deleteTexture(shadowTex);gl.deleteTexture(lightDepth);gl.deleteTexture(clearDepth);gl.deleteFramebuffer(fbo);gl.deleteVertexArray(blankVao)}}
}
