// Depth-aware lens for the course view. The ball, club, player and HTML HUD
// stay sharp at address. Downrange geometry softens like the garden reference.
const vertex = `#version 300 es
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`
const fragment = `#version 300 es
precision highp float;
uniform sampler2D frame,depthMap;
uniform vec2 pixel;
uniform float focus,amount;
in vec2 uv;out vec4 outColor;
float distanceAt(vec2 at){
 float z=texture(depthMap,at).r;
 return .11*3600./max(.10,3600.-z*(3600.-.11));
}
void main(){
 vec3 center=texture(frame,uv).rgb;
 float depth=distanceAt(uv);
 float radius=amount*smoothstep(focus+2.1,focus+37.,depth);
 if(radius<.12){outColor=vec4(center,1);return;}
 vec2 stepPx=pixel*radius;
 const vec2 disk[10]=vec2[10](vec2(.38,.02),vec2(-.18,.44),vec2(-.31,-.35),vec2(.55,-.46),
  vec2(.76,.50),vec2(-.04,.94),vec2(-.81,.42),vec2(-.85,-.38),vec2(-.15,-.96),vec2(.95,-.18));
 vec3 sum=center*1.2;float weight=1.2;
 for(int i=0;i<10;i++){
  vec2 tap=uv+disk[i]*stepPx;
  // Background blur cannot pull a near golfer/club silhouette into the sky.
  float accept=smoothstep(focus+1.,focus+4.,distanceAt(tap));
  vec3 c=texture(frame,tap).rgb;
  float w=accept*(1.+.17*smoothstep(.57,.92,max(c.r,max(c.g,c.b))));
  sum+=c*w;weight+=w;
 }
 outColor=vec4(sum/weight,1);
}`

export function createTeeLens(gl){
 const program=gl.createProgram()
 for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(kind)
  gl.shaderSource(shader,source);gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
  gl.attachShader(program,shader);gl.deleteShader(shader)
 }
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 const loc=Object.fromEntries(['frame','depthMap','pixel','focus','amount'].map(key=>[key,gl.getUniformLocation(program,key)]))
 const quad=gl.createVertexArray()
 let width=0,height=0,frame=null,depthMap=null,resolved=null,sampled=null,colorMs=null,depthMs=null
 let maxRadius=0,focus=0
 const options=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA8,gl.SAMPLES)
 const depthOptions=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES)
 const samples=Array.from(options??[]).filter(n=>n<=4 && n>=2 && depthOptions?.includes(n)).sort((a,b)=>a-b)[0]??0
 function release(){
  for(const tex of [frame,depthMap])if(tex)gl.deleteTexture(tex)
  for(const fbo of [resolved,sampled])if(fbo)gl.deleteFramebuffer(fbo)
  for(const rb of [colorMs,depthMs])if(rb)gl.deleteRenderbuffer(rb)
  frame=depthMap=resolved=sampled=colorMs=depthMs=null
 }
 function allocate(w,h){
  release();width=w;height=h
  const active=gl.getParameter(gl.ACTIVE_TEXTURE)
  gl.activeTexture(gl.TEXTURE15)
  const makeTexture=(format,filter)=>{
   const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h)
   for(const pname of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,pname,filter)
   for(const pname of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,pname,gl.CLAMP_TO_EDGE)
   return tex
  }
  frame=makeTexture(gl.RGBA8,gl.LINEAR);depthMap=makeTexture(gl.DEPTH_COMPONENT24,gl.NEAREST)
  gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(active)
  resolved=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,resolved)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,frame,0)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depthMap,0)
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){release();gl.bindFramebuffer(gl.FRAMEBUFFER,null);return}
  if(samples){
   sampled=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,sampled)
   const attach=(format,point)=>{
    const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER,samples,format,w,h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,point,gl.RENDERBUFFER,rb);return rb
   }
   colorMs=attach(gl.RGBA8,gl.COLOR_ATTACHMENT0);depthMs=attach(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT)
   gl.bindRenderbuffer(gl.RENDERBUFFER,null)
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
    gl.deleteFramebuffer(sampled);sampled=null
    gl.deleteRenderbuffer(colorMs);gl.deleteRenderbuffer(depthMs);colorMs=depthMs=null
   }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 }
 return {
  begin(state,camera,w,h){
   const origin=state.address??state.ball
   const visible=state.view==='3d' && state.club!=='Putter' && !state.rival && !state.hideGolfer && state.celebrate==null
   const travel=state.inMotion?Math.min(1,Math.max(0,(state.clock??0)/.5)):0
   maxRadius=visible?Math.min(1.75,h*.00145)*(1-travel):0
   if(maxRadius<.12 || !origin || !Number.isFinite(origin.y))return false
   if(w!==width||h!==height)allocate(w,h)
   if(!resolved)return false
   focus=Math.hypot(camera.eye[0]-origin.x,camera.eye[1]-origin.y,camera.eye[2]-origin.z)
   gl.bindFramebuffer(gl.FRAMEBUFFER,sampled??resolved)
   return true
  },
  present(courseProgram){
   if(sampled){
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,sampled);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,resolved)
    gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.useProgram(program);gl.bindVertexArray(quad)
   gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.disable(gl.BLEND)
   gl.activeTexture(gl.TEXTURE14);gl.bindTexture(gl.TEXTURE_2D,frame);gl.uniform1i(loc.frame,14)
   gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,depthMap);gl.uniform1i(loc.depthMap,15)
   gl.uniform2f(loc.pixel,1/width,1/height);gl.uniform1f(loc.focus,focus);gl.uniform1f(loc.amount,maxRadius)
   gl.drawArrays(gl.TRIANGLES,0,3)
   gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE14);gl.bindTexture(gl.TEXTURE_2D,null)
   gl.activeTexture(gl.TEXTURE6);gl.bindVertexArray(null);gl.useProgram(courseProgram);gl.enable(gl.DEPTH_TEST);gl.depthMask(true)
  }
 }
}
