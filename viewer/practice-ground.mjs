import {program,multiply} from './skinned-glb.mjs'
export function groundY(x,z) {
 const f=Math.min(1,Math.max(0,(Math.hypot(x,z)-3)/16));return f*f*(3-2*f)*(.48*Math.sin(.056*x+.031*z)+.66*Math.sin(.038*z-.021*x)+2.7*(1-Math.exp(-Math.abs(z)*.007)))
}
const normalize=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0)
export function cameraMatrix(eye,target,aspect,fov) {
 const f=normalize(target.map((v,i)=>v-eye[i])),r=normalize(cross(f,[0,1,0])),u=cross(r,f)
 const v=[r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,-dot(r,eye),-dot(u,eye),dot(f,eye),1]
 const tan=Math.tan(fov*Math.PI/360),near=.055,far=450
 return {vp:multiply([1/(tan*aspect),0,0,0,0,1/tan,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0],v),f,r,u,tan}
}
const vs=`#version 300 es
layout(location=0)in vec3 pos;layout(location=1)in vec2 uv;layout(location=2)in float key;layout(location=3)in vec4 tint;
uniform mat4 mvp;uniform vec3 right;uniform float clock;out vec3 at;out vec2 tc;out vec4 c;flat out float id;
void main(){at=pos;tc=uv;c=tint;id=key;
 if(key>1.5&&key<3.5){
 float tip=uv.y;float breeze=.09*tip*tip*sin(pos.x*.23+pos.z*.17+clock*.85);
 at+=right*((uv.x-.5)*tint.x+breeze)+vec3(0,tip*tint.y,0);
 }
 gl_Position=mvp*vec4(at,1);}`
const fs=`#version 300 es
precision highp float;
in vec3 at;in vec2 tc;in vec4 c;flat in float id;
uniform sampler2D turf,trees;uniform vec3 eye,ball;uniform float green;out vec4 color;
float noise(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
 float dist=distance(eye,at);vec3 rgb;
 if(id<.5){
 vec2 p=at.xz;
 float fair=1.-smoothstep(9.,15.,abs(p.y-1.8*sin(p.x*.074)));
 float tee=1.-smoothstep(.98,1.02,length(p/vec2(4.5,3.3)));
 vec2 gp=(p-vec2(44.,0.))/vec2(8.,7.5);
 float putting=max(1.-smoothstep(.99,1.03,length(gp)),green*(1.-smoothstep(.97,1.02,length(p/vec2(14,10)))));
 float bunker=1.-smoothstep(.99,1.02,length((p-vec2(37.,8.2))/vec2(5.4,2.5))+sin(p.x*1.14)*.06);
 float stripe=.5+.5*tanh(sin((p.x*.66+p.y*.095))*3.3);
 float teeStripe=.5+.5*tanh(2.8*sin(p.y*3.65+p.x*.93));
 float tex=texture(turf,fract(p*.46)*.468+vec2(.016,.016)).r;
 float macro=texture(turf,fract(p*.035)*.46+vec2(.018,.018)).r;
 float br=.94+.27*(tex-.45)*(1.-smoothstep(4.,40.,dist))+.105*(macro-.46);
 vec3 rough=vec3(.286,.394,.164),fairColor=mix(vec3(.337,.466,.206),vec3(.41,.532,.25),stripe);
 rgb=mix(rough,fairColor,fair);rgb=mix(rgb,mix(vec3(.361,.49,.233),vec3(.410,.539,.26),teeStripe),tee);
 rgb=mix(rgb,mix(vec3(.405,.54,.26),vec3(.43,.556,.279),stripe),putting);rgb=mix(rgb,vec3(.796,.705,.507),bunker)*br;
 float ds=distance(p,ball.xz),height=max(0.,ball.y-at.y);rgb*=1.-.28*exp(-pow(ds/(.027+height*.045),2.))*exp(-height*2.);
 }else if(id<1.5){rgb=c.rgb;}
 else{
 float tile=floor(c.z+.01);vec2 atlas=(vec2(mod(tile,3.),floor(tile/3.))+vec2(.014+.972*tc.x,.013+.971*(1.-tc.y)))/vec2(3.,2.);
 vec4 tex=texture(trees,atlas);if(tex.a<.54)discard;
 rgb=tex.rgb*vec3(1.04,1.02,.88)*(c.w*(.83+.22*tc.y));
 }
 rgb=mix(rgb,vec3(.65,.74,.73),smoothstep(15.,260.,dist)*.54);
 color=vec4(rgb,1);
}`
const skyV=`#version 300 es
out vec2 p;void main(){vec2 v=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));p=v*2.-1.;gl_Position=vec4(p,.9999,1);}`
const skyF=`#version 300 es
precision highp float;in vec2 p;uniform vec3 f,r,u;uniform vec2 spread;uniform sampler2D sky;out vec4 color;
void main(){vec3 d=normalize(f+r*p.x*spread.x+u*p.y*spread.y);float az=atan(d.z,d.x)/6.283185;
float h=asin(clamp(d.y,-1.,1.));vec3 c=texture(sky,vec2(fract(az+.61),clamp(.943-h*.9,0.,.995))).rgb;
c=mix(c,vec3(.77,.80,.73),.12*(1.-smoothstep(0.,.46,d.y)));color=vec4(c,1.);}`
async function texture(gl,file){
 const res=await fetch(new URL('../richmond/assets/'+file,import.meta.url));if(!res.ok)throw Error('Missing practice artwork '+file)
 const image=await createImageBitmap(await res.blob()),t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);image.close()
 gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);return t
}
const assetUniforms=(gl,p,keys)=>Object.fromEntries(keys.split(' ').map(n=>[n,gl.getUniformLocation(p,n)]))
export async function makePracticeGround(gl){
 const [sky,grass,plant]=await Promise.all(['sky.webp','materials.webp','plants.webp'].map(f=>texture(gl,f)))
 const skyP=program(gl,skyV,skyF),groundP=program(gl,vs,fs)
 const s=assetUniforms(gl,skyP,'f r u spread sky'),g=assetUniforms(gl,groundP,'mvp right clock turf trees eye ball green')
 function mesh(rows){
 const v=gl.createVertexArray(),b=gl.createBuffer();gl.bindVertexArray(v);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(rows),gl.STATIC_DRAW)
 for(const [i,n,offset] of [[0,3,0],[1,2,12],[2,1,20],[3,4,24]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,offset)}
 return {v,count:rows.length/10}
 }
 let rows=[]
 function vert(x,y,z,u,v,k,c=[1,1,1,1]){rows.push(x,y,z,u,v,k,...c)}
 const terrain=(x,z)=>vert(x,groundY(x,z),z,0,0,0)
 for(let x=-160;x<160;x+=3)for(let z=-160;z<160;z+=3){terrain(x,z);terrain(x+3,z+3);terrain(x+3,z);terrain(x,z);terrain(x,z+3);terrain(x+3,z+3)}
 let seed=3738123
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function card(x,z,h,w,t,light){const color=[w,h,t,light],y=groundY(x,z)-.045;for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]])vert(x,y,z,u,v,2,color)}
 for(let i=0;i<860;i++){
 let x=random()*290-145,z=random()*290-145;const near=Math.abs(z)<(17+2.8*Math.sin(x*.065))&&x>-24&&x<108;
 if(near||Math.hypot(x,z)<15)continue;let h=4.5+random()*7.2;
 card(x,z,h,h*(.65+random()*.45),Math.floor(random()*3),.77+random()*.27)
 }
 for(let i=0;i<350;i++){
 const x=random()*140-64,z=(13+random()*30)*(random()>.5?1:-1);if(Math.hypot(x,z)<9)continue
 const h=.35+random()*1.65;card(x,z,h,h*(.75+random()*.9),3+Math.floor(random()*3),.8+.22*random())
 }
 function flag(x,z,h){
 const y=groundY(x,z);for(let i=0;i<8;i++){const a=i*Math.PI/4,b=a+Math.PI/4;for(const [t,v] of [[a,0],[b,0],[b,1],[a,0],[b,1],[a,1]])vert(x+Math.cos(t)*.014,y+h*v,z+Math.sin(t)*.014,0,0,1,[.91,.883,.72,1])}
 for(let i=0;i<10;i++){const at=t=>[x+t*.52,y+h-.07*t,z+.08*Math.sin(t*4.9)],a=i/10,b=(i+1)/10;for(const [t,v] of [[a,0],[b,0],[b,1],[a,0],[b,1],[a,1]]){const q=at(t);vert(q[0],q[1]-v*.30*(1-t*.52),q[2],0,0,1,[1.,.455,.11,1])}}
 }
 function marker(x,z,paint){
 const y=groundY(x,z); for(let i=0;i<12;i++){
  const a=i*Math.PI/6,b=a+Math.PI/6;
  const rings=[[0,.09],[.07,.069],[.081,.065]];
  for(let j=0;j<2;j++){for(const [t,k] of [[a,j],[b,j],[b,j+1],[a,j],[b,j+1],[a,j+1]]){
   const [up,r]=rings[k];vert(x+r*Math.cos(t),y+up,z+r*Math.sin(t),0,0,1,j===1?paint:[.90,.863,.70,1])
  }}
  for(const [t,r] of [[0,0],[a,.065],[b,.065]])vert(x+r*Math.cos(t),y+.081,z+r*Math.sin(t),0,0,1,paint)
 }
 }
 marker(.02,-1.42,[.93,.52,.12,1]);marker(.02,1.72,[.93,.52,.12,1]);
 flag(44,0,2.26);const stage=mesh(rows);rows=[];flag(5.35,.48,1.58);const closePin=mesh(rows)
 rows=[];for(let i=0;i<24;i++){
 let a=i*Math.PI/12,b=(i+1)*Math.PI/12;for(const [r,t] of [[0,0],[.054,a],[.054,b]])vert(5.35+r*Math.cos(t),groundY(5.35,.48)+.012,.48+r*Math.sin(t),0,0,1,[.065,.096,.047,1])
 }const cup=mesh(rows)
 rows=[]
 function ballPoint(phi,theta){const p=[Math.cos(phi)*Math.cos(theta),Math.sin(phi),Math.cos(phi)*Math.sin(theta)];const l=.74+.24*Math.max(0,dot(p,[-.4,.75,.35]));vert(...p,0,0,1,[l,l*.99,l*.938,1])}
 for(let i=0;i<14;i++)for(let j=0;j<24;j++){const a=i*Math.PI/14-Math.PI/2,b=a+Math.PI/14,o=j*Math.PI/12,p=o+Math.PI/12;for(const q of [[a,o],[b,o],[b,p],[a,o],[b,p],[a,p]])ballPoint(...q)}
 const sphere=mesh(rows),blank=gl.createVertexArray()
 const drawVao=o=>{gl.bindVertexArray(o.v);gl.drawArrays(gl.TRIANGLES,0,o.count)}
 return ({cam,eye,aspect,ball,clock,putt})=>{
 gl.viewport(0,0,gl.canvas.width,gl.canvas.height);gl.clearColor(.56,.73,.75,1);gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND)
 gl.useProgram(skyP);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(blank);gl.uniform3fv(s.f,cam.f);gl.uniform3fv(s.r,cam.r);gl.uniform3fv(s.u,cam.u);gl.uniform2f(s.spread,cam.tan*aspect,cam.tan);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sky);gl.uniform1i(s.sky,0);gl.drawArrays(gl.TRIANGLES,0,3)
 gl.useProgram(groundP);gl.enable(gl.DEPTH_TEST);gl.uniformMatrix4fv(g.mvp,false,cam.vp);gl.uniform3fv(g.right,normalize(cross(cam.f,[0,1,0])))
 gl.uniform1f(g.green,putt?1:0);gl.uniform1f(g.clock,clock);gl.uniform3fv(g.eye,eye);gl.uniform3fv(g.ball,ball)
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,grass);gl.uniform1i(g.turf,1);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,plant);gl.uniform1i(g.trees,2)
 drawVao(stage);if(putt){drawVao(closePin);drawVao(cup)}
 const radius=.02135,ballMatrix=[radius,0,0,0,0,radius,0,0,0,0,radius,0,...ball,1];gl.uniformMatrix4fv(g.mvp,false,multiply(cam.vp,ballMatrix));drawVao(sphere)
 gl.bindVertexArray(null)
 }
}
