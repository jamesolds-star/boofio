import {ridgeWoodland} from '../../estate/ridge-woodland.mjs'
import {createTeeLens} from '../../estate/tee-lens.mjs'
import {foregroundBlades} from './estate-turf.mjs'
import {createEstateWorld,estateMarkerXs,estateMarkerZ,estateShadowPlants,keepEstateTree} from '../../estate/estate-world.mjs'
import {appendFlightRibbon} from './flight-ribbon.mjs'
import {appendCrownVolumes,appendMeadow,appendVergeShrubs,appendFescue} from './park-detail.mjs'
import {appendVegetation,planting} from './vegetation.mjs'
import {uploadCourseArtwork} from './art-assets.mjs'
import {bakePlantShadows,plantShadowWidth,plantShadowHeight} from './shadow.mjs'
import {courseFeatures,greenBounds,teeMask,zone} from './real-course.mjs'
import {ballDisplay} from './strike-presentation.mjs'
import {appendShotEffects,ballPaintBasis,ballMarkSharpness,flightTrace} from './shot-effects.mjs'
import { createBoofio } from './boofio.mjs'
import { createRivalActors } from './rival-actor.mjs'
import { joinGolfer,golferShadowState } from './golfer.mjs'
import { tee, pin, height, normal, sandRadius, fairwayMask, greenRadius, clamp, mix, smooth, ballAt } from './course.mjs'

// The wind field is evaluated in course metres in both lighting and geometry.
// A broad gust rolls downwind, finer ripples move across leaf clusters on the same clock.
const courseWindGLSL=`
vec2 canopyLean(vec2 position,float lever){
 float speed=min(length(localWind),18.);
 vec2 direction=localWind/max(.001,length(localWind));
 float travel=dot(position,direction),across=dot(position,vec2(-direction.y,direction.x));
 float phase=.115*travel+.38*sin(across*.12)-clock*(.60+.105*speed);
 float gust=.71+.31*sin(phase)+.12*sin(2.09*phase+.092*across);
 return direction*lever*(.039*speed/(3.3+speed))*gust;
}
`
export const vertexGLSL=`#version 300 es
precision highp float;
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
layout(location=3) in float k;
uniform mat4 vp; uniform vec2 frameSize;
uniform vec4 pipShadow; uniform vec4 casterGround; uniform float casterPass; uniform vec2 golferBreath;
uniform vec3 eye; uniform float clock; uniform vec4 conditions; uniform vec4 weatherLight; uniform vec2 localWind;
out vec3 at; out vec3 nr; out vec3 col; out float kind; out vec2 garmentUV; flat out int fabric;
${courseWindGLSL}
void main(){
 at=p; nr=n; col=c; kind=k;
 at.y+=golferBreath.y*clamp((p.y-golferBreath.x)*2.2,0.,1.);
 garmentUV=vec2(0.);fabric=-1;
 if(k>=1048576.){
  int tag=int(k),code=tag/1048576;int uv=tag-code*1048576;
  fabric=code-1;garmentUV=vec2(float(uv/1024),float(uv%1024))/1023.;
  kind=fabric==5||fabric==7?2.12:fabric<=2?2.23:2.33;
 }
 // Timber and fescue carry their local height above the rooted base in the tag.
 if(k>=18. && k<60.){
  bool grass=k>=54.;float lever=grass?k-54.:k-18.;
  at.xz+=canopyLean(p.xz,lever*(grass?7.6:1.));
  kind=grass?2.015:2.025;
 }
 if(casterPass>.5){
  vec2 separation=p.xz-pipShadow.xy;
  float lift=at.y-casterGround.x-dot(separation,casterGround.yz);
  const vec2 ray=vec2(-.780,-.454)/.430;
  vec2 projected=separation+ray*max(.0,lift)/max(.32,1.+dot(casterGround.yz,ray));
  vec2 shadowMap=(projected-ray*.90)/5.;
  gl_Position=(dot(separation,separation)>9. || kind<1.51 || kind>=3. || lift<-.11)?
    vec4(3.,3.,0.,1.):vec4(shadowMap,0.,1.);
  return;
 }
 if(k>3.39 && k<3.49){
  vec4 centre=vp*vec4(p,1.),delta=vp*vec4(n,0.);
  vec2 direction=(delta.xy*centre.w-centre.xy*delta.w)*frameSize;
  vec2 across=vec2(-direction.y,direction.x)/max(.0001,length(direction));
  float halfWidth=clamp(frameSize.y/900.,.72,1.55)*mix(.50,1.38,smoothstep(.0,.87,c.y));
  centre.xy+=across*c.x*halfWidth*2.*centre.w/frameSize;
  gl_Position=centre;return;
 }
 if(k>6.5 && k<9.5){
  vec3 rad=normalize(vec3(p.z-eye.z,0.,eye.x-p.x)+vec3(.0001,0.,.0001));
  vec3 towardsEye=eye-p;
  float tilt=clamp(towardsEye.y/max(1.,length(towardsEye))*.46,0.,.35);
  vec3 up=normalize(vec3(0.,1.,0.)-normalize(vec3(towardsEye.x,.0001,towardsEye.z))*tilt);
  bool crown=k>7.5&&k<8.5;
  float top=n.y>.001?1.:0.;
  if(crown){vec3 sight=normalize(towardsEye+vec3(.0001,0.,0.));
   up=normalize(cross(sight,rad));if(up.y<0.)up=-up;
  }
  vec2 grade=(vec2(floor(n.z/128.),mod(n.z,128.))-vec2(64.))/64.;
  if(k<7.5)at.y+=dot(grade,rad.xz)*n.x*(1.-top);
  nr.z=top;
  float distanceToCard=distance(eye,p),finish=crown?n.z*8.+245.:108.;
  float detail=(crown||k>8.5)?1.-smoothstep(finish*.73,finish,distanceToCard):1.;
  if(detail<=.001){gl_Position=vec4(3.,3.,0.,1.);return;}
  at+=(rad*n.x+up*n.y)*detail;
  float speed=min(length(localWind),18.);
  vec2 downwind=localWind/max(.001,length(localWind));
  if(crown){
   // A whole bough leans from the trunk before its outer leaves flutter.
   at.xz+=canopyLean(p.xz,max(.02,n.z));
   float flutter=sin(dot(p.xz,vec2(.47,.33))+clock*(1.72+.16*speed));
   at.xz+=downwind*(.045*speed/(3.+speed))*n.y*(.34+.66*flutter);
  }else{
   bool meadow=k>8.5;
   at.xz+=canopyLean(p.xz,top*max(0.,n.y)*(meadow?7.6:1.));
  }
 }
 gl_Position=vp*vec4(at,1.);
}
`
export const fragmentGLSL=`#version 300 es
precision highp float;
in vec3 at; in vec3 nr; in vec3 col; in float kind; in vec2 garmentUV; flat in int fabric;
uniform sampler2D skyAtlas; uniform sampler2D plantAtlas;
uniform sampler2D cloudAtlas;
uniform sampler2D branchAtlas;
uniform bool canopyAA;
uniform vec2 frameSize; uniform float veil;
uniform vec3 eye; uniform float clock; uniform vec4 conditions; uniform vec4 weatherLight; uniform vec2 localWind;
uniform sampler2D plantShadows; uniform sampler2D casterShadows;
uniform float casterPass; uniform vec4 ballShadow; uniform vec4 casterGround;
uniform vec4 pipShadow;
out vec4 outColor;
${courseWindGLSL}

// Directional sunlight and overcast fill are mixed from the round-start observation.
const vec3 sun=vec3(.780,.430,.454);
vec3 horizonColour(){
 vec3 day=mix(vec3(.813,.825,.791),vec3(.673,.713,.718),conditions.x*.79+conditions.y*.21);
 return mix(day,vec3(.278,.326,.423),weatherLight.x*.81);
}
float hash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
 q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 i=floor(p), f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
mat2 octave=mat2(1.77,1.04,-1.04,1.77);
float fb(vec2 p){return .555*noise(p)+.285*noise(octave*p+13.)+.16*noise(octave*octave*p-7.);}
float resolved(float wave){return 1.-smoothstep(.75,3.0,fwidth(wave));}
float antialiasMask(float x,float edgeValue,float width){
 float widthAA=max(width,.82*fwidth(x));return 1.-smoothstep(edgeValue-widthAA,edgeValue+widthAA,x);
}
vec3 skyColour(vec3 dir){
 float h=max(0.,dir.y);
 vec3 color=mix(horizonColour(), vec3(.305,.548,.748), smoothstep(-.035,.69,pow(h,.68)));
 float sundot=max(0.,dot(dir,sun));color+=vec3(.19,.098,.025)*pow(sundot,11.);
 // High translucent threads and sunlit cumulus live at different distances.
 vec2 sheet=dir.xz/max(.036,dir.y+.08);
 float high=fb(sheet*vec2(.54,2.5)+vec2(7.,1.));
 color=mix(color,vec3(.859,.899,.934),smoothstep(.51,.80,high)*.26);
 vec2 wind=sheet*1.17+vec2(-4.8,3.72)+vec2(clock*.0016,0.);
 float body=fb(wind+vec2(noise(wind*.43),noise(wind*.43+6.))*.86);
 float rim=fb(wind*2.6+12.);
 float mask=smoothstep(.534,.675,body+rim*.086)*smoothstep(.004,.10,h);
 float shadow=clamp((fb(wind+vec2(.075,.10))-body)*3.+(body-.55)*1.61+.25,0.,1.);
 color=mix(color,mix(vec3(.923,.914,.865),vec3(.708,.756,.795),shadow),mask*.88);
 return color;
}
// Photographic material variations are stored around middle grey. World-space
// UVs keep the grain registered to the ground as the shot cameras move.
uniform sampler2D materialAtlas;
uniform sampler2D turfRelief;
vec3 tileVariation(vec2 uv,vec2 cell) {
 vec2 local=1.-abs(mod(uv,2.)-1.);
 const float pad=.004;
 vec2 atlasUv=(cell+pad+(1.-2.*pad)*local)*.5;
 // Explicit derivatives keep both sides of a mirrored tile at the same mip.
 return textureGrad(materialAtlas,atlasUv,dFdx(uv)*.496,dFdy(uv)*.496).rgb-vec3(.5);
}
vec3 turfColour(inout vec3 n,float footprint){
 vec2 p=at.xz;
 // The mesh provides three distance fields. Smooth filtering preserves clean bunker lips and collars at every zoom.
 float firstCut=smoothstep(.10,.29,col.r), fairway=smoothstep(.45,.61,col.r);
 float greenR=col.g, sandR=col.b;
 float green=antialiasMask(greenR,1.,.015), collar=antialiasMask(greenR,1.12,.016);
 float patches=fb(p*.087+9.);
 float grain=noise(p*4.8);
 float coverage=1.-smoothstep(.12,.68,footprint);
 // Subpixel blades fade into their average. Sampling irregular cells avoids
 // all directional banding when the turf is seen at a shallow angle.
 vec2 bladeUV=mat2(.920,.392,-.392,.920)*p*vec2(56.,29.);
 float lod=max(length(dFdx(bladeUV)),length(dFdy(bladeUV)));
 float flecks=smoothstep(.62,.89,noise(bladeUV))*(1.-smoothstep(.38,1.5,lod))*coverage;
 float offset=(grain-.5)*.024*coverage;
 float bunker=antialiasMask(sandR+offset,.997,.024);
 float bunkerLip=antialiasMask(sandR+offset,1.074,.021)*(1.-bunker);
 float mowing=sin(dot(p,vec2(.237,.288))+.86*sin(p.y*.029)+.24*sin(p.x*.028));
 float stripe=smoothstep(-.59,.59,mowing);
 vec2 mower=normalize(vec2(.237,.288));
 float alongCut=dot(normalize(eye.xz-p+vec2(.0001)),mower);
 float nap=.5+(stripe-.5)*(.44+.56*abs(alongCut));
 // Broad alternating diamond cuts follow the mown fairway; fine grain fades with distance.
 float transverse=dot(p,vec2(-.171,.142))+.49*sin(p.y*.020);
 float diamond=smoothstep(-.50,.50,sin(transverse));
 // Long fairway passes lead the eye from the tee to the conservatory.
 float lane=sin(p.x*.63+.64*sin(p.y*.018));
 float crosscut=smoothstep(-.57,.57,sin(p.y*.39+.19*sin(p.x*.16)));
 float estateCut=.66*smoothstep(-.55,.55,lane)+.34*crosscut;
 float lawn=mix(.59*nap+.41*diamond,estateCut,.65);
 float turfgrain=(grain-.5)*coverage;
 vec3 rough=mix(vec3(.207,.320,.162),vec3(.510,.509,.206),smoothstep(.21,.79,patches));
 float fescue=smoothstep(.62,.86,patches+.085*fb(p*.25));
 rough=mix(rough,vec3(.704,.610,.337),fescue*.63);
 rough+=vec3(.100,.103,.061)*flecks*(.3+patches)+vec3(.050,.057,.035)*turfgrain;
 vec3 semi=mix(vec3(.268,.399,.173),vec3(.483,.551,.229),patches);
 vec3 fair=mix(vec3(.274,.380,.128),vec3(.595,.659,.252),lawn);
 fair+=vec3(.113,.110,.065)*(patches-.5)+.021*turfgrain;
 float greenWeave=.50+.24*sin(p.x*.59-p.y*.22)+.11*sin(p.y*.52+p.x*.28)+.07*stripe;
 vec3 cutGreen=mix(vec3(.339,.494,.209),vec3(.559,.641,.303),greenWeave);
 // The tightly mown tee box catches an amber tip light. Broad mowing lines
 // follow the actual fairway beyond the stand, while near grass reads as turf.
 float apron=exp(-dot(p*vec2(.102,.087),p*vec2(.102,.087)));
 vec3 teeGrass=mix(vec3(.383,.446,.158),vec3(.558,.573,.230),.26+.40*stripe+.22*patches);
 float olive=fb(p*.21+vec2(-4.3,9.7))-.50;
 teeGrass+=olive*vec3(.057,.076,.035);
 fair=mix(fair,teeGrass,apron*.92);
 vec3 turf=mix(rough,semi,firstCut);turf=mix(turf,fair,fairway);
 turf=mix(turf,vec3(.250,.431,.238)+.033*patches,collar);
 turf=mix(turf,cutGreen+.025*turfgrain+.050*(patches-.50),green);
 // The darker edge and raking break up the high-albedo sand at grazing angles.
 float furrow=dot(p,vec2(9.5,20.))+2.*sin(p.x*.61+p.y*.22);
 float rake=sin(furrow)*resolved(furrow);
 vec3 sand=mix(vec3(.752,.602,.402),vec3(.896,.811,.628),.49+.25*patches+.19*grain+.06*rake);
 float lipShadow=smoothstep(.75,.995,sandR)*bunker;
 sand*=1.-.19*lipShadow;
 turf=mix(turf,turf*vec3(.78,.80,.72),bunkerLip*.90);
 float detailAmount=1.-smoothstep(.25,1.10,footprint);
 if(detailAmount>.001){
  vec2 cutCoord=vec2(.88*p.x-.36*p.y,.36*p.x+.88*p.y);
  float cut=max(green,max(collar,fairway));
  vec3 sampled;
  if(cut>.994){
   sampled=tileVariation(cutCoord*(.73+2.45*green),vec2(0.));
  }else if(cut<.006){
   sampled=tileVariation(cutCoord*vec2(.67,.75),vec2(1.,0.))*.29+tileVariation(p*vec2(.47,.43),vec2(1.,0.))*.16;
  }else{
   sampled=mix(tileVariation(cutCoord*vec2(.67,.75),vec2(1.,0.))*.38,
               tileVariation(cutCoord*.73,vec2(0.)),cut);
  }
  // Mown blades catch a fine directional sheen while longer rough has a warmer, fibrous finish.
  float micro=dot(sampled,vec3(.25,.61,.14));
  float longGrass=(1.-fairway)*(1.-green);
  // A dense tee has a continuous cropped nap. Keep the mottled photographic
  // material at full range in long turf and reduce its contrast on the stand.
  turf*=1.+sampled*detailAmount*mix(.83,.35,green)*(1.-.78*apron);
  vec2 lay=mat2(.956,.291,-.291,.956)*p;
  float whisker=noise(lay*vec2(38.,8.5)+.55*grain)*2.-1.;
  float patchHighlight=max(0.,micro+.05)*(.043+.087*longGrass)*(1.-.74*apron);
  turf+=vec3(1.,.96,.62)*(patchHighlight+.014*whisker*longGrass)*detailAmount;
  // Mower rollers tip adjoining blades into the same direction. Softly bent
  // streaks are broad enough to survive the shallow tee-camera pixel footprint.
  float grouping=noise(lay*vec2(3.15,.94)+vec2(.47*noise(p*.83),0.))-.5;
  float laySheen=grouping*(.52+.48*abs(alongCut))*apron*detailAmount;
  turf+=vec3(.060,.061,.034)*laySheen;
  if(bunker>.001)sand*=1.+.87*tileVariation(cutCoord*.54,vec2(1.,1.))*detailAmount;
 }
 vec2 grassX=dFdx(p), grassZ=dFdy(p);
 // A measured, repeating blade relief has a true averaged mip chain. Grazing
 // samples retain the 3D shading of the near tee without sparkling in flight.
 if(footprint<.55 && bunker<.999){
  float proximity=1.-smoothstep(.035,.55,footprint);
  vec2 layDir=normalize(vec2(.85,.51));
  vec2 sideDir=vec2(-layDir.y,layDir.x);
  vec2 tile=vec2(dot(p,layDir),dot(p,sideDir));
  vec2 ddx=vec2(dot(grassX,layDir),dot(grassX,sideDir));
  vec2 ddy=vec2(dot(grassZ,layDir),dot(grassZ,sideDir));
  vec3 field;
  if(green<.002)field=textureGrad(turfRelief,tile*1.08,ddx*1.08,ddy*1.08).rgb;
  else if(green>.998)field=textureGrad(turfRelief,tile*1.90,ddx*1.90,ddy*1.90).rgb;
  else field=mix(textureGrad(turfRelief,tile*1.08,ddx*1.08,ddy*1.08).rgb,
                 textureGrad(turfRelief,tile*1.90,ddx*1.90,ddy*1.90).rgb,green);
  float grainWeight=proximity*(1.-bunker);
  float bladeShade=field.r-.488;
  vec2 slopes=(field.gb*2.-1.);
  vec2 worldSlope=layDir*slopes.x+sideDir*slopes.y;
  n=normalize(n+vec3(worldSlope.x,0.,worldSlope.y)*grainWeight*mix(.122-.055*apron,.042,green));
  turf*=1.+bladeShade*grainWeight*mix(.72-.40*apron,.31,green);
  turf+=max(bladeShade,0.)*grainWeight*vec3(.046,.049,.032)*(1.-.21*apron);
 }
 // Low warm light catches tips following the lay of each mower pass.
 float grassGlint=noise((p+vec2(grain*.032))*52.)-.45;
 float fineGrain=(grassGlint+.28*turfgrain)*coverage;
 turf+=vec3(.065,.068,.047)*fineGrain*(1.-.82*apron);
 turf+=vec3(.020,.023,.014)*(stripe-.40)*(1.-green)*fairway;
 // Moisture darkens sand and increases the saturation of each cut.
 turf*=mix(vec3(1.),vec3(.71,.81,.74),conditions.z*(.78+.22*patches));
 sand*=mix(vec3(1.),vec3(.65,.66,.69),conditions.z*(.76+.24*grain));
 return mix(turf,sand,bunker);
}
vec2 golferOcclusion(vec2 p){
 if(pipShadow.w<.01)return vec2(0.);
 vec2 q=p-pipShadow.xy;
 vec2 uv=(q-vec2(-.780,-.454)*(.90/.430))*.10+.50;
 if(any(lessThan(uv,vec2(.002)))||any(greaterThan(uv,vec2(.998))))return vec2(0.);
 const vec2 ds=vec2(2.1/512.,0.);
 float silhouette=smoothstep(.006,.038,texture(casterShadows,uv).r)*.30;
 silhouette+=(smoothstep(.006,.038,texture(casterShadows,uv+ds).r)+smoothstep(.006,.038,texture(casterShadows,uv-ds).r)+
              smoothstep(.006,.038,texture(casterShadows,uv+ds.yx).r)+smoothstep(.006,.038,texture(casterShadows,uv-ds.yx).r))*.175;
 vec2 along=vec2(sin(pipShadow.z),cos(pipShadow.z)),right=vec2(along.y,-along.x);
 vec2 boot=vec2(abs(dot(q,along))-.198,dot(q,right)-.028)/vec2(.105,.161);
 float contact=.76*exp(-dot(boot,boot))+.16*exp(-dot(q,q)/.115);
 return vec2(min(contact,1.),silhouette)*pipShadow.w;
}
// The R8 map stores the highest point along the sun ray. Reuse it for cap-on-face
// and arm-on-jacket shading with a slope bias and four soft depth comparisons.
float actorSunShade(vec3 world,vec3 normal){
 vec2 separation=world.xz-pipShadow.xy;
 if(pipShadow.w<.5||dot(separation,separation)>2.8)return 0.;
 const vec2 ray=vec2(-.780,-.454)/.430;
 float h=world.y-casterGround.x-dot(separation,casterGround.yz);
 vec2 uv=(separation+ray*max(.0,h)/max(.32,1.+dot(casterGround.yz,ray))-ray*.90)*.10+.5;
 if(any(lessThan(uv,vec2(.004)))||any(greaterThan(uv,vec2(.996))))return 0.;
 float receiver=h+.15+.017+.017*(1.-max(0.,dot(normal,sun)));
 const vec2 offset=vec2(.74/512.,.36/512.);
 float shadow=smoothstep(.006,.046,3.20*texture(casterShadows,uv+offset).r-receiver);
 shadow+=smoothstep(.006,.046,3.20*texture(casterShadows,uv-offset).r-receiver);
 shadow+=smoothstep(.006,.046,3.20*texture(casterShadows,uv+vec2(-offset.y,offset.x)).r-receiver);
 shadow+=smoothstep(.006,.046,3.20*texture(casterShadows,uv+vec2(offset.y,-offset.x)).r-receiver);
 return .25*shadow;
}
float ballOcclusion(vec2 p){
 if(ballShadow.w<.5)return 0.;
 float h=ballShadow.z;
 vec2 d=p-ballShadow.xy-vec2(-.780,-.454)*(h/.430);
 float radius=.044+.027*h;
 return exp(-dot(d,d)/(radius*radius))/(1.+.09*h);
}
float streakLayer(vec2 uv,float scale,float speed,float slant){
 float x=(uv.x-uv.y*slant)*scale;
 vec2 coords=vec2(x,uv.y*scale*.26+clock*speed+hash(vec2(floor(x),.41))*7.);
 vec2 cell=floor(coords),f=fract(coords);
 float rnd=hash(cell),centre=.18+.64*hash(cell+vec2(76.,19.));
 float blade=1.-smoothstep(.012,.084,abs(f.x-centre));
 float tip=.35+.28*hash(cell+vec2(2.,6.));
 return blade*smoothstep(.12,.22,f.y)*(1.-smoothstep(.27,tip,f.y))*step(.83,rnd);
}
vec3 weatherPixel(vec3 color,float depth){
 float mist=conditions.w*.0059+conditions.y*.0018+weatherLight.x*.00045;
 float haze=1.-exp(-min(depth,850.)*(.00073+mist));
 color=mix(color,horizonColour(),haze*.94);
 float night=weatherLight.x;
 color=mix(color,color*vec3(.66,.73,.88)+vec3(.008,.011,.021),night*.69);
 if(conditions.y>.012 || weatherLight.y>.012){
  vec2 uv=(gl_FragCoord.xy-frameSize*.5)/max(1.,frameSize.y);
  float surfaceBehind=.20+.80*smoothstep(.45,11.,depth);
  float slant=clamp(weatherLight.z*.14,-.37,.37);
  float first=streakLayer(uv,64.,6.2,slant);
  float second=streakLayer(uv+vec2(.313,.075),127.,10.1,slant*1.18);
  // Two scales travel at different speeds. A handful of broad drops are visible
  // even against the sky; the small ones vanish over the foreground ball.
  float gust=sin(clock*.8+uv.y*2.)*.028*weatherLight.z;
  float nearRain=streakLayer(uv+vec2(gust,.081),35.,4.1,slant+gust);
  float drizzle=(.42*first+.30*second+.27*nearRain)*conditions.y*surfaceBehind;
  if(weatherLight.y>.012){
   vec2 grid=uv*43.+vec2(sin(clock*.65)*.50,clock*.96);
   vec2 cell=floor(grid);
   float flakes=(1.-smoothstep(.015,.13,length(fract(grid)-vec2(hash(cell),.50))))*step(.79,hash(cell+vec2(4.,15.)));
   drizzle+=flakes*weatherLight.y*.64*surfaceBehind;
  }
  color=mix(color,vec3(.87,.91,.94),clamp(drizzle,0.,.7));
 }
 return mix(color,vec3(.075,.122,.119),veil);
}
void main(){
 if(casterPass>.5){
  float h=at.y-casterGround.x-dot(at.xz-pipShadow.xy,casterGround.yz);
  outColor=vec4(clamp((h+.15)/3.20,.012,1.),0.,0.,1.);return;
 }
 if(kind>3.39 && kind<3.49){
  float edge=abs(col.x),coverage=1.-smoothstep(.27,1.,edge);
  float fade=smoothstep(.0,.82,col.y)*col.z;
  vec3 tint=mix(vec3(.96,.96,.83),vec3(.39,.54,.54),smoothstep(.2,.95,edge));
  outColor=vec4(tint,coverage*fade*.67);return;
 }
 if(kind>3.50 && kind<3.55){outColor=vec4(col,1.);return;}
 vec3 v=normalize(eye-at),n=normalize(nr),rgb;
 float depth=distance(eye,at);
 if(kind>7.5 && kind<9.5){
  vec4 sampleLeaf=texture(branchAtlas,col.xy,.12+.55*smoothstep(14.,180.,depth));
  bool crown=kind<8.5;
  float edge=mix(crown?.39:.32,.24,smoothstep(75.,240.,depth));
  float alpha=canopyAA?clamp(.5+(sampleLeaf.a-edge)/max(.095,fwidth(sampleLeaf.a)),0.,1.):step(edge,sampleLeaf.a);
  if(alpha<.01)discard;
  float lum=dot(sampleLeaf.rgb,vec3(.29,.60,.11));
  vec3 leaf=sampleLeaf.rgb;
  float diffuse=clamp(col.z,.48,1.35),overcast=smoothstep(.24,.97,conditions.x);
  leaf=mix(vec3(lum),leaf,crown?.86:.76);
  if(crown){
   float sunSide=smoothstep(.63,1.19,diffuse);
   vec3 shadeLeaf=mix(vec3(.048,.111,.111),leaf*vec3(.698,.839,.802),smoothstep(.015,.34,lum));
   vec3 sunLeaf=leaf*vec3(1.22,1.121,.871)+vec3(.055,.036,.008)*smoothstep(.31,.59,lum);
   leaf=mix(shadeLeaf,sunLeaf,mix(sunSide,.45+.28*sunSide,overcast));
   leaf*=mix(.91,1.12,smoothstep(.04,.71,lum));
  }else{
   leaf=mix(leaf,vec3(.464,.423,.232),.22);
   leaf*=mix(vec3(.72,.80,.76),vec3(1.21,1.095,.859),nr.z)*(.88+.19*diffuse);
   vec2 suv=(at.xz-vec2(-288.,-144.))/vec2(576.,720.);
   leaf*=1.-texture(plantShadows,suv).r*.35*(1.-.75*overcast);
  }
  leaf*=mix(vec3(1.05,1.02,.95),vec3(.85,.91,.90),.69*overcast+.30*conditions.z);
  outColor=vec4(weatherPixel(leaf,depth),alpha);return;
 }
 if(kind>6.5 && kind<7.5){
  vec4 plant=texture(plantAtlas,col.xy,.10+.42*smoothstep(40.,260.,depth));
  float cutoff=mix(.34,.19,smoothstep(90.,400.,length(eye-at)));
  float alpha=canopyAA?clamp(.5+(plant.a-cutoff)/max(.095,fwidth(plant.a)),0.,1.):step(cutoff,plant.a);
  if(alpha<.01)discard;
  float alphaEdge=1.-smoothstep(.26,.85,plant.a);
  vec3 leaf=plant.rgb*col.z*(1.-.14*alphaEdge);
  float daylight=1.-smoothstep(.26,.91,conditions.x);
  leaf*=mix(vec3(.93,.99,.96),vec3(1.16,1.032,.84),daylight);
  float leafValue=dot(leaf,vec3(.27,.60,.13));
  float body=smoothstep(.10,.63,leafValue);
  leaf=mix(leaf*vec3(.69,.83,.87)+vec3(.007,.008,.008),leaf*vec3(1.055,1.03,.93),body);
  leaf*=mix(.85,1.08,body);
  float tussock=step(.5,col.y)*step(.333,col.x)*(1.-step(.666,col.x));
  leaf*=mix(vec3(.97,1.04,.98),vec3(.77,.88,.74),tussock);
  leaf=mix(leaf,vec3(.31,.373,.205),tussock*(.30+.13*(1.-nr.z)));
  leaf=mix(leaf,leaf*vec3(.83,.87,.90),conditions.z*.64+.18*conditions.x);
  leaf*=vec3(.99,1.04,1.01)*(.72+.28*smoothstep(0.,.29,nr.z));
  outColor=vec4(weatherPixel(leaf,depth),alpha);
  return;
 }
 if(kind>4.5){
  vec3 dir=-v;
  float az=atan(dir.x,dir.z)/6.283185+.28;
  float u=1.-abs(2.*fract(az)-1.);
  float vv=clamp(.967-asin(clamp(dir.y,-1.,1.))*1.37,.018,.978);
  vec3 photographed=texture(skyAtlas,vec2(u,vv)).rgb;
  vec3 nimbus=texture(cloudAtlas,vec2(u,clamp(vv+.018*sin(clock*.015),.005,.995))).rgb;
  vec3 afternoon=pow(photographed,vec3(1.16,1.11,1.02))*vec3(.979,1.002,1.042);
  vec3 atmosphere=mix(skyColour(dir),afternoon,.93);
  float pearlHorizon=1.-smoothstep(.015,.24,dir.y);
  atmosphere=mix(atmosphere,vec3(.940,.817,.656),pearlHorizon*.19*(1.-conditions.x));
  float overcast=smoothstep(.32,.97,conditions.x);
  atmosphere=mix(atmosphere,nimbus,overcast);
  atmosphere=mix(atmosphere,atmosphere*vec3(.68,.72,.77),conditions.y*.59+weatherLight.w*.34);
  atmosphere=mix(atmosphere,horizonColour(),(.33+.40*conditions.w)*(1.-smoothstep(.02,.26,dir.y)));
  outColor=vec4(weatherPixel(atmosphere,280.),1.);return;
 }
 if(kind>3.5){
  // Inland surface water reflects the sky and receives soft circular rain ripples.
  float ripples=fb(at.xz*vec2(.42,.73)+clock*.047);
  float reflection=.12+.59*pow(1.-max(.0,v.y),2.);
  rgb=mix(vec3(.167,.271,.223)+vec3(.068)*ripples,horizonColour(),reflection);
  rgb+=vec3(.053)*sin(at.x*2.1+at.z*.81+clock*.6)*ripples*(.27+.73*conditions.y);
 }else if(kind<1.5){
  const vec2 pinOnMap=vec2(${pin.x.toFixed(6)},${pin.z.toFixed(6)});
  if(distance(at.xz,pinOnMap)<.0544)discard;
  float footprint=max(length(dFdx(at.xz)),length(dFdy(at.xz)));
  vec3 albedo=turfColour(n,footprint);
  float overcast=smoothstep(.20,.99,conditions.x);
  float breaks=fb(at.xz*.018+vec2(7.,clock*.002));
  float cloudShade=mix(.896+.153*smoothstep(.20,.79,breaks),1.,overcast);
  float sunlight=max(0.,dot(n,sun)),skyView=.65+.35*clamp(n.y,0.,1.);
  vec2 shadowUV=(at.xz-vec2(-288.,-144.))/vec2(576.,720.);
  // An attached shadow drifts a fraction of a metre with the same downwind bends as the trees.
  vec2 swaying=canopyLean(at.xz,6.5)/vec2(576.,720.);
  float canopy=texture(plantShadows,shadowUV-swaying).r;
  // Crown openings admit warm shafts. Variable penumbrae from mid-height
  // leaves give the high-resolution ground a pattern tied to planted oaks.
  float edgeLight=4.*canopy*(1.-canopy);
  float dapple=(.60*noise(at.xz*4.8-swaying*vec2(576.,720.))+.40*noise(at.xz*11.5))-.5;
  canopy=clamp(canopy+edgeLight*dapple*(1.-smoothstep(.055,.3,footprint))*.51,0.,1.);
  vec2 golfer=golferOcclusion(at.xz);
  float direct=(1.-.91*overcast)*(1.-weatherLight.x*.78);
  vec3 light=mix(vec3(.451,.535,.602),vec3(.841,.869,.883),overcast)*skyView*(1.-.19*canopy)*(1.-.42*golfer.x)+
             vec3(1.92,1.53,.998)*sunlight*direct*(1.-canopy)*(1.-.88*golfer.y);
  // The physical markers have arched, 31-cm brass crests. Anchor each
  // silhouette to the actual prop, then project it along the course sun.
  vec2 m=at.xz-vec2(at.x<-.28?${estateMarkerXs[0]}:${estateMarkerXs[1]},${estateMarkerZ});
  vec2 ray=-sun.xz/sun.y;
  float intercept=clamp(dot(m,ray)/dot(ray,ray),0.,.29);
  vec2 crest=(m-ray*intercept)/vec2(.180-.061*intercept/.29,.079);
  float propCast=1.-smoothstep(.80,1.45,dot(crest,crest));
  vec2 baseStamp=m/vec2(.205,.102);
  float propContact=exp(-dot(baseStamp,baseStamp)*.85);
  light*=1.-propContact*.31-propCast*.39*direct;
  // A low sun skims uphill faces and reveals a fairway crown before a ball reaches it.
  float litBank=smoothstep(.30,.46,sunlight)*(1.-overcast);
  light+=vec3(.045,.043,.020)*litBank;
  rgb=albedo*light*cloudShade*(1.-ballOcclusion(at.xz)*(.48-.20*overcast));
  // Keep the distant ridges cooler and quieter behind the glasshouse and flag.
  float parkEdge=max(abs(at.x)-103.,max(at.z-405.,-35.-at.z));
  float ridge=smoothstep(8.,126.,parkEdge);
  vec3 parkMeadow=mix(vec3(.202,.318,.210),vec3(.379,.467,.252),
                      .61*fb(at.xz*.017)+.39*smoothstep(.11,.57,sunlight));
  rgb=mix(rgb,parkMeadow*mix(vec3(.94,.98,1.01),vec3(.63,.75,.79),overcast),ridge*.72);
  float grazing=pow(1.-max(.01,dot(v,n)),3.);
  float wetSheen=conditions.z*grazing*(.027+.045*fb(at.xz*.30))*smoothstep(.30,.70,col.r);
  rgb+=horizonColour()*wetSheen;
  if(conditions.y>.08 && footprint<.3){
   vec2 rainGrid=at.xz*1.6,cell=floor(rainGrid);float seed=hash(cell);
   vec2 centre=.20+.59*vec2(seed,hash(cell+13.7));
   float age=fract(clock*(.68+.44*seed)+seed*7.);
   float radius=age*.32,dist=length(fract(rainGrid)-centre);
   float ring=1.-smoothstep(.008,.027,abs(dist-radius));
   rgb+=vec3(.16,.20,.17)*ring*(1.-age)*step(.72,seed)*conditions.y*conditions.z*grazing;
  }
 }else{
  float lambert=max(0.,dot(n,sun));
  float shade=smoothstep(.20,.99,conditions.x);
  vec3 light=mix(vec3(.58,.64,.68),vec3(.81,.83,.86),shade)*(.88+.12*n.y)+
             vec3(.69,.59,.47)*lambert*(1.-.90*shade);
  float rim=pow(1.-max(0.,dot(n,v)),3.)*max(0.,dot(n,sun))*.09;
  vec3 base=col;
  if(kind>2.030 && kind<2.040){
   vec2 suv=(at.xz-vec2(-288.,-144.))/vec2(576.,720.);
   float cover=texture(plantShadows,suv).r;
   float direct=(1.-shade*.91)*(1.-weatherLight.x*.78);
   light=mix(vec3(.451,.535,.602),vec3(.841,.869,.883),shade)*(1.-.19*cover)+
         vec3(1.92,1.53,.998)*(.23+.20*lambert)*direct*(1.-cover);
  }
  if(kind>2.05&&kind<2.48){
   // Diffuse sky still has an upper dome and cooler, weaker ground bounce under cloud.
   vec3 studio=normalize(vec3(-.45,.72,-.22));
   float sunLobe=max(0.,dot(n,sun)), hemi=dot(n,studio)*.5+.5;
   vec3 dome=mix(vec3(.399,.411,.439),vec3(.793,.829,.838),hemi);
   vec3 direct=vec3(.684,.547,.395)*sunLobe*(1.-.62*shade);
   vec3 bounce=vec3(.105,.079,.054)*(1.-max(0.,n.y));
   light=dome+direct+bounce;
   light=min(light,vec3(1.25,1.21,1.17));
   if(kind<2.17){
    // Broad, warm fill keeps the sculpted features readable in shadow.
    float wrap=max(0.,(dot(n,sun)+.40)/1.40);
    light=mix(light,vec3(.54,.435,.378)+vec3(.59,.49,.399)*wrap+vec3(.23,.27,.28)*hemi,.43);
    float blush=pow(1.-max(0.,dot(n,v)),2.8)*(.4+.6*sunLobe);
    base=mix(base,base*vec3(1.015,.991,.988),.56);
    base+=vec3(.045,.016,.006)*blush;
    rim+=pow(max(0.,dot(reflect(-sun,n),v)),22.)*.086*(1.-.53*shade);
   }else if(kind<2.28){
    if(fabric>=0){
     // The cable columns are bound to the sweater; the relief, heather and individual loops stay with the moving torso.
     vec2 uv=garmentUV;
     float lift=0.,fold=0.,yarn=0.;
     if(fabric==0){
      vec2 coarse=uv*vec2(14.,4.3);
      float row=cos(coarse.y*6.28318),swirl=.155*sin(coarse.y*6.28318);
      float lane=fract(coarse.x)-.5;
      float braid=exp(-85.*pow(lane-swirl,2.))+exp(-85.*pow(lane+swirl,2.));
      float coverage=1.-smoothstep(.11,.49,max(fwidth(coarse.x),fwidth(coarse.y)));
      lift=(braid*.069-.038+row*swirl*.034)*coverage;
      fold=sin(6.28318*(lane+swirl))*braid*.037*coverage;
      vec2 loop=uv*vec2(135.,70.);
      float valid=1.-smoothstep(.20,.75,max(fwidth(loop.x),fwidth(loop.y)));
      yarn=cos(6.28318*(loop.x+.30*abs(fract(loop.y)-.5)))*.055*valid;
     }else if(fabric==1){
      vec2 knit=uv*vec2(63.,35.);
      float valid=1.-smoothstep(.22,.78,max(fwidth(knit.x),fwidth(knit.y)));
      yarn=(sin(6.28318*knit.y)*.021+cos(6.28318*(knit.x+.26*abs(fract(knit.y)-.5)))*.036)*valid;
     }else{
      float rib=uv.x*88.,valid=1.-smoothstep(.20,.75,fwidth(rib));
      yarn=cos(6.28318*rib)*.074*valid;
     }
     base*=1.+lift+yarn+fold;
    }
    rim+=.068*pow(1.-max(0.,dot(v,n)),2.6)*(.5+.5*hemi);
   }else if(kind<2.37){
    if(fabric>=0){
     vec2 tw=garmentUV*(fabric==3?vec2(100.,15.):vec2(75.,56.));
     float valid=1.-smoothstep(.25,.8,max(fwidth(tw.x),fwidth(tw.y)));
     base*=1.+(.035*cos((tw.x+tw.y)*6.28318)+.018*sin(6.28318*(tw.x-tw.y)))*valid;
    }
    rim+=.029*pow(1.-max(0.,dot(v,n)),3.);
   }else{
    vec3 reflection=reflect(-v,n);
    vec3 environment=mix(vec3(.23,.246,.182),vec3(.775,.838,.864),smoothstep(-.20,.20,reflection.y));
    float hot=pow(max(0.,dot(reflect(-sun,n),v)),42.);
    base=mix(base,environment,.65)+vec3(.76,.65,.46)*hot;
    light=vec3(.99);
   }
  }
  if(kind>2.020&&kind<2.030){
   vec2 trunkUV=vec2((at.x+at.z*.50)*11.,at.y*1.9);
   float furrow=fb(trunkUV+vec2(fb(at.xz*.8)*2.,0.));
   base*=.83+.38*furrow;
  }else if(kind>2.010&&kind<2.020){
   float through=smoothstep(.08,.92,abs(dot(n,sun)));
   light=mix(light,vec3(.93,.91,.72)+vec3(.35,.18,.04)*through,.57*(1.-.40*shade));
  }
  if(kind<=2.48){
   float coverageShadow=actorSunShade(at,n)*(1.-.76*shade)*(1.-weatherLight.x*.55);
   light*=mix(vec3(1.),vec3(.678,.721,.804),coverageShadow);
   rim*=1.-.77*coverageShadow;
  }
  rgb=kind>2.5?col:base*light+vec3(.95,.82,.58)*rim;
 }
 if(kind>3.12 && kind<3.20){
  float l=max(0.,dot(n,sun))*.52+.62;
  vec2 ballUV=col.gb;  // longitude and colatitude move with the rolling ball.
  float pixel=max(length(dFdx(n)),length(dFdy(n)));
  float resolvable=(1.-smoothstep(.16,.36,pixel))*smoothstep(3.13,3.18,kind);
  float az=6.283185*ballUV.x, latitude=3.141593*ballUV.y;
  vec3 local=vec3(cos(az)*sin(latitude),cos(latitude),sin(az)*sin(latitude));
  float stripe=1.-smoothstep(.066,.13,abs(local.x));
  float accent=(1.-smoothstep(.03,.069,abs(local.x-.195)))*smoothstep(.30,.45,local.y);
  float section=smoothstep(-.36,-.11,local.y)*smoothstep(-.68,-.51,local.z);
  vec3 enamel=mix(vec3(.972,.969,.927),vec3(.20,.19,.24),stripe*section*resolvable*.9);
  enamel=mix(enamel,vec3(.50,.29,.18),accent*section*resolvable*.9);
  float row=ballUV.y*16., columns=max(7.,floor(40.*sin((floor(row)+.5)*3.141593/16.)));
  vec2 hole=fract(vec2(ballUV.x*columns+.5*mod(floor(row),2.),row))-.5;
  float hollow=1.-smoothstep(.18,.39,length(hole));
  float detail=1.-smoothstep(.025,.09,pixel);
  enamel*=1.-.10*hollow*detail;
  rgb=enamel*l+vec3(.11)*pow(max(0.,dot(reflect(-sun,n),v)),18.);

 }
 outColor=vec4(clamp(weatherPixel(rgb,depth),0.,1.),1.);
}
`
const vecAdd=(a,b)=>a.map((x,i)=>x+b[i])
const vector=(a,b)=>a.map((x,i)=>x-b[i])
const mult=(a,s)=>a.map(x=>x*s)
const unit=a=>mult(a,1/(Math.hypot(...a)||1))
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0)
const colour=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t))
export function position(p,h=0){return [p.x,(p.y??height(p.x,p.z))+h,p.z]}
function push(m,p,n,c,k){m.push(...p,...n,...c,k)}
function triangle(m,a,b,c,d,kind=2) {
 const n=unit(cross(vector(b,a),vector(c,a)))
 for(const p of [a,b,c])push(m,p,n,d,kind)
}
function ellipsoid(mesh,center,r,c,kind=2,basis=null,segments=12,stacks=7){
 const d=basis||[[1,0,0],[0,1,0],[0,0,1]]
 function vert(lat,lon){
   const a=lat/stacks*Math.PI,b=lon/segments*2*Math.PI
   const j=[Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)]
   const project=q=>[0,1,2].map(i=>q[0]*d[0][i]+q[1]*d[1][i]+q[2]*d[2][i])
   const p=vecAdd(center,project(j.map((n,i)=>n*r[i])))
   const n=unit(project(j.map((n,i)=>n/r[i])))
   push(mesh,p,n,typeof c==='function'?c(lat/stacks,lon/segments):c,kind)
 }
 for(let y=0;y<stacks;y++)for(let x=0;x<segments;x++){
  vert(y,x);vert(y+1,x);vert(y+1,x+1);vert(y,x);vert(y+1,x+1);vert(y,x+1)
 }
}
function cylinder(mesh,from,to,ra,rb,c,kind=2,sides=10){
 const axis=unit(vector(to,from)),side=unit(cross(axis,Math.abs(axis[1])>.90?[1,0,0]:[0,1,0])),front=cross(axis,side)
 function at(center,r,i){
  const a=i/sides*2*Math.PI
  return vecAdd(center,vecAdd(mult(side,Math.cos(a)*r),mult(front,Math.sin(a)*r)))
 }
 for(let i=0;i<sides;i++){
  const a=at(from,ra,i),b=at(from,ra,i+1),d=at(to,rb,i),e=at(to,rb,i+1)
  triangle(mesh,a,b,e,c,kind);triangle(mesh,a,e,d,c,kind)
 }
}
function terrainColor(x,z){
 return [Math.max(teeMask(x,z),fairwayMask(x,z)),Math.min(4,greenRadius(x,z)),Math.min(4,sandRadius(x,z))]
}
function groundAxis(bands){
 const result=[]
 for(let i=0;i<bands.length-1;i++){
  const [lo,step]=bands[i],hi=bands[i+1][0]
  for(let p=lo;p<hi;p+=step)result.push(p)
 }
 return [...result,bands.at(-1)[0]]
}
function surfaceRibbon(mesh,points,width,color,kind,lift){
 for(let i=1;i<points.length;i++){
  const [ax,az]=points[i-1],[bx,bz]=points[i], dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz)
  if(length<.015)continue
  const ox=-dz/length*width*.5,oz=dx/length*width*.5
  const steps=Math.ceil(length/1.5)
  const point=(t,edge)=>{
   const x=ax+dx*t+edge*ox,z=az+dz*t+edge*oz
   return [x,height(x,z)+lift,z]
  }
  for(let j=0;j<steps;j++){
   const t=j/steps,s=(j+1)/steps,a=point(t,1),b=point(t,-1),c=point(s,-1),d=point(s,1)
   triangle(mesh,a,b,c,color,kind);triangle(mesh,a,c,d,color,kind)
  }
 }
}
let cachedScenery
export function scenery(){
 if(cachedScenery)return cachedScenery
 const ground=[],objects=[],water=[],dome=[]
 // Densest tessellation follows the actual tee, bunkers, green and main fairway.
 // Nested rows are stitched to their neighbours so the travelling camera cannot expose cracks.
 const main=groundAxis([[-860,68],[-250,18],[-81,5],[-39,1.40],[35,5],[83,18],[245,68],[860,68]])
 const handling=groundAxis([[-860,68],[-250,18],[-81,5],[-31,1.05],[27,5],[83,18],[245,68],[860,68]])
 const across=groundAxis([[-860,68],[-245,20],[-86,8],[-36,3.5],[36,8],[86,20],[245,68],[860,68]])
 const far=groundAxis([[-860,90],[-245,24],[245,90],[860,90]])
 const zs=groundAxis([[-560,63],[-138,14],[-26,3.2],[-10,1.1],[46,2.15],[176,1.35],[234,1.9],[330,1.02],[387,6],[540,60],[920,60]])
 const row=z=>{
  const close=(z>=-10&&z<=45)||(z>=177&&z<=231)||(z>=331&&z<=386);
  const axis=close?handling:(z>=-25&&z<=400?main:(z>=-138&&z<=538?across:far))
  return axis.map(x=>[x,height(x,z),z,...normal(x,z),...terrainColor(x,z),1])
 }
 let prev=row(zs[0])
 for(let k=1;k<zs.length;k++){
  const next=row(zs[k]);let i=0,j=0
  while(i<prev.length-1||j<next.length-1){
   const a=prev[i+1]?.[0]??Infinity,b=next[j+1]?.[0]??Infinity
   if(a===b){ground.push(...prev[i],...next[j],...next[j+1],...prev[i],...next[j+1],...prev[i+1]);i++;j++}
   else if(a<b){ground.push(...prev[i],...next[j],...prev[i+1]);i++}
   else{ground.push(...prev[i],...next[j],...next[j+1]);j++}
  }
  prev=next
 }
 ellipsoid(dome,[0,10,180],[1750,1750,1750],[0,0,0],5,null,28,16)
 for(const f of courseFeatures){
  if(f.type==='path'){
   const pts=f.points
   for(let i=1;i<pts.length;i++){
    const [x,z]=pts[i]
    if(x< -250||x>250||z< -140||z>545)continue
    surfaceRibbon(objects,[pts[i-1],pts[i]],1.7,[.364,.320,.240],2,.042)
   }
  }
  if(f.type==='water'){
   // Clip each surface cell against the actual ring through the geometry query.
   const xs=f.points.map(p=>p[0]),zs=f.points.map(p=>p[1])
   const x0=Math.floor(Math.min(...xs)),x1=Math.ceil(Math.max(...xs))
   const z0=Math.floor(Math.min(...zs)),z1=Math.ceil(Math.max(...zs))
   for(let z=z0;z<z1;z+=1)for(let x=x0;x<x1;x+=1){
    if(zone(x+.5,z+.5)!=='Water')continue
    const p=(x,z)=>[x,height(x,z)+.08,z],c=[.26,.4,.3]
    triangle(water,p(x,z),p(x,z+1),p(x+1,z+1),c,4)
    triangle(water,p(x,z),p(x+1,z+1),p(x+1,z),c,4)
   }
  }
 }
 // A narrow earth face at the surveyed sand outline catches side light. Its
 // height stays within the source survey's vertical precision.
 for(const f of courseFeatures.filter(p=>p.primary&&p.type==='bunker')){
  for(let i=1;i<f.points.length;i++){
   const [ax,az]=f.points[i-1],[bx,bz]=f.points[i],dx=bx-ax,dz=bz-az,d=Math.hypot(dx,dz)
   if(d<.08)continue
   let nx=-dz/d,nz=dx/d
   if(zone((ax+bx)*.5+nx*.10,(az+bz)*.5+nz*.10)==='Bunker'){nx=-nx;nz=-nz}
   const edge=(x,z,e,l)=>[x+nx*e,height(x+nx*e,z+nz*e)+l,z+nz*e]
   const cuts=Math.ceil(d/.38)
   for(let j=0;j<cuts;j++){
    const a=j/cuts,b=(j+1)/cuts,x=ax+dx*a,z=az+dz*a,xx=ax+dx*b,zz=az+dz*b
    const m=.055+.016*Math.sin(x*1.6+z*2.47),n=.055+.016*Math.sin(xx*1.6+zz*2.47)
    const foot=edge(x,z,-.14,.014),other=edge(xx,zz,-.14,.014),lip=edge(x,z,.01,m),lip2=edge(xx,zz,.01,n)
    const soil=[.48,.365,.203]
    triangle(objects,foot,lip,other,soil,2.02);triangle(objects,lip,lip2,other,soil,2.02)
    const bank=edge(x,z,.16,.01),bank2=edge(xx,zz,.16,.01)
    triangle(objects,lip,bank,lip2,[.345,.396,.181],2);triangle(objects,bank,bank2,lip2,[.346,.396,.181],2)
   }
  }
 }
 const vegetation=planting().filter(keepEstateTree)
 appendVegetation(objects,vegetation)
 appendVegetation(objects,ridgeWoodland(height))
 appendCrownVolumes(objects,vegetation,cylinder)
 appendMeadow(objects)
 appendFescue(objects)
 appendVergeShrubs(objects,vegetation,cylinder)
 const blades=foregroundBlades(tee,height,zone)
 for(let i=0;i<blades.length;i++)objects.push(blades[i])
 return cachedScenery={ground:new Float32Array(ground),objects:new Float32Array(objects),
  water:new Float32Array(water),dome:new Float32Array(dome),shadow:bakePlantShadows([...vegetation,...estateShadowPlants()])}
}
export function ballShadowState(state){
 const b=state.ball,ground=height(b.x,b.z);
 const h=(b.y??ground+.02135)-ground;
 return [b.x,b.z,Math.max(0,h),h>=-.012&&h<16?1:0]
}
export function casterGroundState(state){
 const [x,z]=golferShadowState(state),up=normal(x,z)
 return [height(x,z),-up[0]/up[1],-up[2]/up[1],0]
}
// Readability uses the camera actually drawing this frame, including smoothed cuts and
// spectator zoom. CSS pixels give the same silhouette at high DPR and adaptive resolution.
export function visibleBallRadius(ball,camera,viewportHeight) {
 const point=position(ball),clearance=point[1]-height(ball.x,ball.z)
 const away=smooth(.075,.78,Math.hypot(ball.x-pin.x,ball.z-pin.z,Math.max(0,clearance-.08)))
 const air=smooth(.10,1.25,clearance)
 const worldRadius=mix(.046,.060,air)
 if(!camera || !(viewportHeight>0)) return mix(.02135,worldRadius,away)
 const sight=unit(vector(camera.target,camera.eye))
 const depth=Math.max(.01,dot(sight,vector(point,camera.eye)))
 const minDiameter=clamp(viewportHeight*.014,8,19)+air*clamp(viewportHeight*.007,4,9)
 const projectRadius=depth*Math.tan(camera.fov*Math.PI/360)*minDiameter/viewportHeight
 // The visible ball returns to regulation size at the physical rim and through its drop.
 return mix(.02135,Math.max(worldRadius,projectRadius),away)
}
export function worldActors(state,includeGolfer=true,camera,viewportHeight){
 const out=[],b=state.ball,address=state.address??b,t=state.time??0
 const floor=height(b.x,b.z),flag=position(pin),wind=state.weather?.wind??[2,1]
 const windSpeed=Math.hypot(...wind),windDirection=windSpeed>.15?wind.map(n=>n/windSpeed):[.91,.413]
 // The turf shader opens the same 108 mm hole as the solver. The veneer of
 // soil over a pale liner and a shaded floor give the falling ball visible depth.
 const cupPoint=(angle,r,h)=>[flag[0]+Math.cos(angle)*r,flag[1]+h,flag[2]+Math.sin(angle)*r]
 for(let j=0;j<32;j++){
  const a=j*Math.PI/16,b=(j+1)*Math.PI/16,ds=j%3===0?.003:0
  const surface=cupPoint(a,.0546,.0005),surfaceB=cupPoint(b,.0546,.0005)
  const dirt=cupPoint(a,.0533,-.023-ds),dirtB=cupPoint(b,.0533,-.023-ds)
  const base=cupPoint(a,.052,-.112),baseB=cupPoint(b,.052,-.112)
  triangle(out,surface,dirt,surfaceB,[.273,.231,.128],3);triangle(out,surfaceB,dirt,dirtB,[.273,.231,.128],3)
  triangle(out,dirt,base,dirtB,[.495,.502,.416],2);triangle(out,dirtB,base,baseB,[.388,.398,.325],2)
  triangle(out,base,[flag[0],flag[1]-.115,flag[2]],baseB,[.108,.122,.091],3)
 }
 cylinder(out,vecAdd(flag,[0,-.115,0]),vecAdd(flag,[0,2.32,0]),.0088,.012,[.88,.87,.80])
 cylinder(out,vecAdd(flag,[0,.55,0]),vecAdd(flag,[0,.87,0]),.020,.019,[.15,.20,.16])
 const reach=.56+.38*clamp(windSpeed/5),droop=.42-.32*clamp(windSpeed/6)
 const flagPoint=(u,v)=>{
  const wave=(.045+.055*clamp(windSpeed/7))*Math.sin(t*(2.2+.37*windSpeed)-u*8.3+v*.33)*u
  return vecAdd(flag,[windDirection[0]*u*reach+windDirection[1]*wave,
   2.31-.49*v-u*droop+wave*.26,-windDirection[0]*wave+windDirection[1]*u*reach])
 }
 for(let i=0;i<14;i++){
  const u=i/14,v=(i+1)/14
  const fabric=i<2?[.89,.85,.70]:[.52,.108,.142]
  triangle(out,flagPoint(u,0),flagPoint(u,1),flagPoint(v,1),fabric,2)
  triangle(out,flagPoint(u,0),flagPoint(v,1),flagPoint(v,0),fabric,2)
 }
 const clearance=(b.y??floor+.02135)-floor
 const nearCup=Math.hypot(b.x-pin.x,b.z-pin.z)
 if(clearance>=-.012 || (nearCup<.065&&clearance>-.120)){
  const radius=state.displayRadius??visibleBallRadius(b,camera,viewportHeight)
  const rendered=ballDisplay(state,radius)
  const basis=ballPaintBasis(state.shot,state.clock,state.aim)
  const paint=3.13+.05*ballMarkSharpness(state.shot,state.clock)
  ellipsoid(out,rendered,[radius,radius,radius],(lat,lon)=>[radius,lon,lat],paint,basis,16,10)
 }
 const golferStart=out.length, golferVisible=includeGolfer&&!state.hideGolfer&&state.view!=='scan'&&state.view!=='scan-terrain'
 const grid=state.celebrate==null&&(state.view==='grid'||(!state.inMotion&&state.swing<.03&&state.club==='Putter'&&state.view!=='scan'))
 if(grid){
  const ribbon=(a,b,w,c)=>surfaceRibbon(out,[a,b],w,c,3,.043)
  const step=1.65
  for(let x=Math.floor(greenBounds.minX/step)*step;x<=greenBounds.maxX;x+=step){
   for(let z=Math.floor(greenBounds.minZ/step)*step;z<=greenBounds.maxZ;z+=step){
    if(greenRadius(x,z)>.985)continue
    if(greenRadius(x+step,z)<1.02)ribbon([x,z],[x+step,z],.027,[.493,.61,.437])
    if(greenRadius(x,z+step)<1.02)ribbon([x,z],[x,z+step],.027,[.493,.61,.437])
    const n=normal(x,z),len=Math.hypot(n[0],n[2]);if(len<.004)continue
    const dx=n[0]/len,dz=n[2]/len,flash=.5+.5*Math.sin(t*2.7+(x+z)*1.21)
    const c=colour([.54,.71,.51],[.87,.86,.62],flash),tip=[x+dx*.28,z+dz*.28]
    ribbon([x-dx*.19,z-dz*.19],tip,.046,c)
    for(const k of [-1,1])ribbon([x+dz*k*.14,z-dx*k*.14],tip,.037,c)
   }
  }
  const guide=Math.min(14,Math.hypot(pin.x-b.x,pin.z-b.z)+1)
  const point=d=>[b.x+Math.sin(state.aim)*d,b.z+Math.cos(state.aim)*d]
  for(let j=.24;j<guide;j+=.46)ribbon(point(j),point(j+.22),.038,[.97,.94,.79])
 }
 const captured=state.shot?.cupEntry
 if(captured && typeof captured.time==='number' && state.celebrate==null){
  const u=(state.clock-captured.time)/.34
  if(u>=0&&u<1){
   const radial=.065+.235*(1-(1-u)**2),ring=[]
   for(let n=0;n<=40;n++){const a=n*Math.PI/20;ring.push([pin.x+Math.cos(a)*radial,pin.z+Math.sin(a)*radial])}
   surfaceRibbon(out,ring,.014*(1-u)+.001,colour([.91,.96,.80],[.50,.57,.33],u),3,.008)
  }
 }
 if(state.landingGuide && ['map','overhead'].includes(state.view)){
  const land=state.landingGuide.landing,r=clamp(state.landingGuide.runRadius,1,90),points=[]
  for(let j=0;j<=64;j++){const a=j*Math.PI/32;points.push([land.x+r*Math.cos(a),land.z+r*Math.sin(a)])}
  surfaceRibbon(out,points,Math.max(.08,r*.017),[.95,.82,.47],3,.065)
  surfaceRibbon(out,[[land.x-.65,land.z],[land.x+.65,land.z]],.12,[.93,.96,.85],3,.075)
  surfaceRibbon(out,[[land.x,land.z-.65],[land.x,land.z+.65]],.12,[.93,.96,.85],3,.075)
 }
 if(state.view==='scan-terrain'){
  const target=state.aimPoint??pin,span=Math.hypot(target.x-address.x,target.z-address.z)
  const step=span<30?1.15:span<130?2.05:3.2, mid=height(target.x,target.z),extent=6
  const ribbon=(a,b,w,c)=>surfaceRibbon(out,[a,b],w,c,3,.061)
  for(let iz=-extent;iz<extent;iz++)for(let ix=-extent;ix<extent;ix++){
   const x=target.x+ix*step,z=target.z+iz*step,high=height(x,z)-mid
   const c=high>=0?colour([.56,.81,.54],[.95,.48,.26],smooth(0,2.0,high)):
     colour([.56,.81,.54],[.28,.62,.85],smooth(0,2.0,-high))
   ribbon([x,z],[x+step,z],step*.013,c);ribbon([x,z],[x,z+step],step*.013,c)
   const up=normal(x,z),grade=Math.hypot(up[0],up[2])
   if(grade<.006||((ix+iz)%2))continue
   const dx=up[0]/grade,dz=up[2]/grade
   const u=((t*.85+ix*.29+iz*.46)%1)*step*.31
   const cx=x+.51*step+dx*u,cz=z+.51*step+dz*u
   const tip=[cx+dx*.18*step,cz+dz*.18*step]
   ribbon([cx-dx*.12*step,cz-dz*.12*step],tip,step*.018,c)
   for(const side of [-1,1])ribbon([cx+dz*side*.072*step,cz-dx*side*.072*step],tip,step*.018,c)
  }
 }
 appendShotEffects(out,state,triangle,cylinder,surfaceRibbon,camera)
 const trace=state.showTrail===false?null:state.shot?flightTrace(state.shot,state.clock,state.inMotion):state.trace
 const landing=state.shot?.contacts?.[0]??Infinity
 const hopAge=(state.clock??0)-landing
 const strength=hopAge>0?.40*(1-smooth(.10,.50,hopAge)):1
 const traceCount=appendFlightRibbon(out,trace,strength)+appendFlightRibbon(out,state.clubTrace?.points,state.clubTrace?.opacity)
 const result=golferVisible?joinGolfer(out,golferStart,state,height(address.x,address.z)):new Float32Array(out)
 result.traceCount=traceCount
 return result
}
export function viewProjection(camera,aspect) {
 const e=camera.eye, f=unit(vector(camera.target,e)), r=unit(cross(camera.up??[0,1,0],f)), u=cross(f,r)
 const view=[r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,-dot(r,e),-dot(u,e),dot(f,e),1]
 const tan=Math.tan((camera.fov??52)*Math.PI/360), near=.11,far=3600
 const p=[1/(tan*aspect),0,0,0,0,1/tan,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]
 const m=[]
 for(let col=0;col<4;col++)for(let row=0;row<4;row++)m.push([0,1,2,3].reduce((v,k)=>v+p[k*4+row]*view[col*4+k],0))
 return new Float32Array(m)
}
export {swingPose} from './stroke-timing.mjs'
export function celebrationCamera(state,aspect=16/9){
 const [x,z]=golferShadowState(state),a=state.aim??0,y=height(x,z)
 const forward=[Math.cos(a),0,-Math.sin(a)],downrange=[Math.sin(a),0,Math.cos(a)]
 const ease=smooth(0,1,state.celebrate??0)
 const eye=[x+forward[0]*(2.45-ease*.20)-downrange[0]*1.05,y+1.07+ease*.045,z+forward[2]*(2.45-ease*.20)-downrange[2]*1.05]
 return compose(eye,[x,y+.77,z],.39,.53,39,aspect)
}
const blendCamera=(a,b,t)=>({eye:colour(a.eye,b.eye,t),target:colour(a.target,b.target,t),
 up:unit(colour(a.up??[0,1,0],b.up??[0,1,0],t)),fov:mix(a.fov,b.fov,t)})
const raised=(x,z,y)=>[x,height(x,z)+y,z]

// Frame a subject at a measured screen position. Screen coordinates increase down/right.
function compose(eye,point,screenX,screenY,fov,aspect){
 const d=unit(vector(point,eye)),tan=Math.tan(fov*Math.PI/360)
 const sx=(2*screenX-1)*tan*aspect,sy=(1-2*screenY)*tan
 const base=mult(d,Math.hypot(1,sx,sy))
 let facing=d
 for(let i=0;i<5;i++){
  const right=unit(cross([0,1,0],facing)),up=unit(cross(facing,right))
  facing=unit(vector(vector(base,mult(right,sx)),mult(up,sy)))
 }
 return {eye,target:vecAdd(eye,mult(facing,Math.max(1,Math.hypot(...vector(point,eye))))),fov}
}
function keepInShot(camera,ball,aspect){
 const v=unit(vector(camera.target,camera.eye)),r=unit(cross([0,1,0],v)),u=unit(cross(v,r))
 const target=position(ball),d=vector(target,camera.eye),depth=Math.max(.10,dot(v,d))
 const scale=Math.tan(camera.fov*Math.PI/360)*depth
 const x=.5+.5*dot(r,d)/(scale*aspect),y=.5-.5*dot(u,d)/scale
 const safeX=clamp(x,.105,.88),safeY=clamp(y,.105,.855)
 if(Math.abs(x-safeX)+Math.abs(y-safeY)<.0001)return camera
 return compose(camera.eye,target,safeX,safeY,camera.fov,aspect)
}
export function courseFlyover(progress){
 const t=clamp(progress),curve=t*t*(3-2*t)
 const z=mix(91,302,curve),x=mix(58,-18,curve)+Math.sin(t*Math.PI)*23
 return {eye:raised(x,z,mix(48,31,curve)),target:raised(mix(-5,2,curve),mix(207,356,curve),.9),fov:mix(46,39,curve)}
}
export function shotCamera(state,aspect=16/9){
 const frame=(eye,point,x,y,fov)=>compose(eye,point,x,y,fov,aspect)
 if(state.celebrate!=null)return celebrationCamera(state,aspect)
 const p=state.ball,origin=state.address??p, a=state.aim??0
 const forward=[Math.sin(a),0,Math.cos(a)],right=[Math.cos(a),0,-Math.sin(a)]
 function eyeAt(point,back,high,across){
  const eye=vecAdd(position(point,high),vecAdd(mult(forward,-back),mult(right,across)))
  eye[1]=Math.max(eye[1],height(eye[0],eye[2])+.22)
  return eye
 }
 if(state.view==='map'){
  const zoom=clamp(state.mapZoom??1,1,4),weight=1-1/zoom,target=state.aimPoint??pin
  const x=mix(0,target.x,weight),z=mix(181,target.z,weight),y=height(x,z)*weight
  return {eye:[x,y+426/zoom,z],target:[x,y,z],up:[0,0,1],fov:50.5}
 }
 if(state.view==='grid'){
  const x=(greenBounds.minX+greenBounds.maxX)*.5,z=(greenBounds.minZ+greenBounds.maxZ)*.5
  return {eye:raised(x,z,32/clamp(state.mapZoom??1,1,4)),target:raised(x,z,.1),up:[0,0,1],fov:48}
 }
 if(state.view==='scan'||state.view==='scan-terrain'){
  const target=state.aimPoint??pin,span=Math.hypot(target.x-origin.x,target.z-origin.z)
  if(state.view==='scan-terrain'){
   return {eye:raised(target.x,target.z,clamp(span*.22,9,37)),target:raised(target.x,target.z,.08),up:forward,fov:49}
  }
  return {eye:raised(origin.x,origin.z,1.67),target:raised(target.x,target.z,.08),fov:mix(39,17,smooth(18,240,span))}
 }
 const putt=state.club==='Putter',ground=raised(origin.x,origin.z,.032),shot=state.shot,t=state.clock??0
 // Address: three-quarter rear, golfer left of the aim line, ball low and centred.
 const estateTee=!putt && state.stroke===1 && state.playerId!=='rival' && Math.hypot(origin.x-tee.x,origin.z-tee.z)<1
 const addressEye=eyeAt(origin,putt?3.50:estateTee?3.18:4.45,putt?1.26:estateTee?1.08:1.58,putt?-.18:estateTee?.86:-.36)
 const address=frame(addressEye,ground,putt?.485:estateTee?.463:.487,putt?.842:estateTee?.852:.827,putt?42:estateTee?36.4:41.5)
 if(!state.inMotion||!shot)return address
 if(putt){
  const puttLength=Math.hypot(shot.end.x-origin.x,shot.end.z-origin.z)
  // On a tap-in the cup is already in shot. Stay with the actual stroke and
  // roll; a long putt eventually earns the separate side-on destination view.
  const cutWeight=smooth(1.2,3.2,puttLength)
  if(cutWeight===0)return keepInShot(address,p,aspect)
  const remaining=Math.hypot(p.x-pin.x,p.z-pin.z)
  const hold=frame(addressEye,position(p,.025),.488,mix(.84,.56,smooth(0,.53,t)),42)
  const cupNearLine=remaining<13 || Math.hypot(shot.end.x-pin.x,shot.end.z-pin.z)<8
  const target=cupNearLine?pin:shot.end
  const dx=target.x-p.x,dz=target.z-p.z,span=Math.hypot(dx,dz)
  const pace=Math.min(span,9),toward=span>.14?[dx/span,0,dz/span]:forward
  // From the destination camera the ball enters on the left and the flag starts on the right.
  // The field narrows with the ball-cup separation, then holds still for the last few revolutions.
  const mid=raised(p.x+dx/Math.max(.00001,span)*pace*.50,p.z+dz/Math.max(.00001,span)*pace*.50,.029)
  const heading=unit(colour(forward,toward,smooth(.30,1.3,span)*.83))
  const side=[heading[2],0,-heading[0]],radius=Math.max(1.29,pace*1.26)
  const eye=vecAdd(mid,vecAdd(mult(side,.56*radius),mult(heading,-.09*radius)))
  eye[1]+=.82*radius
  const cup=frame(eye,mid,.50,.554,38)
  return keepInShot(blendCamera(hold,cup,cutWeight*smooth(.055,.205,t)),p,aspect)
 }
 const contact=shot.contacts?.[0]??shot.elapsed,flight=clamp(t/Math.max(.18,contact))
 // All three measured Nintendo lofted examples retain the address for 0.70 s.
 // Tilt only the lens at first so a steep iron can climb without leaving the address frame.
 const heldTarget=frame(addressEye,position(p,.005),.495,.215,41.5)
 const held=blendCamera(address,heldTarget,smooth(.035,.44,t))
 const heightAbove=clamp(p.y-height(p.x,p.z),0,55)
 const lag=ballAt(shot,Math.max(0,t-.13))
 // Keep the broad chase referenced to the launch heading. A small outside
 // shoulder lets the viewer see the changing tangent against the ground.
 const crossTrack=(p.x-origin.x)*right[0]+(p.z-origin.z)*right[2]
 const wide=smooth(.045,.36,flight)*(1-smooth(.67,.93,flight))
 const frameWidth=15+31*wide
 const lateral=frameWidth*.11*Math.tanh(crossTrack/(frameWidth*.48))-8.5*wide*Math.tanh(crossTrack/7)
 const follower={x:mix(p.x,lag.x,.36)-right[0]*lateral,
  y:p.y,z:mix(p.z,lag.z,.36)-right[2]*lateral}
 const travelPerSample=Math.max(.06,Math.hypot(p.x-lag.x,p.z-lag.z))
 const slopeOfFlight=(p.y-lag.y)/travelPerSample
 const baseUp=Math.max(-2.8,Math.min(3.4,-slopeOfFlight*12+1.7))
 const viewUp=mix(baseUp,1.9,smooth(.22,.5,flight))+8.15*smooth(.50,.95,flight)
 const followEye=eyeAt(follower,16+27*wide-6*smooth(.66,1,flight),viewUp+.9*wide,.38)
 const focus=position(p,.03)
 const across=.50+.215*Math.tanh(crossTrack/(12+7*wide))
 const follow=frame(followEye,focus,across,.32+.135*smooth(.1,.95,flight),45+6*wide)
 const cut=t+1e-8<.70?0:.66+.34*smooth(.70,.70+1/60,t)
 let chase=blendCamera(held,follow,cut)
 if(cut>0 && t<.94){
  // Match the ball's screen position across the observed camera cut. Keep
  // the 0.70 s tripod hold and move the subject into chase composition later.
  const finish=smooth(.70,.94,t)
  chase=frame(chase.eye,position(p,.005),mix(.495,across,finish),
   mix(.215,.32+.135*smooth(.1,.95,flight),finish),chase.fov)
 }
 const nearGreen=shot.firstLanding && Math.hypot(shot.end.x-pin.x,shot.end.z-pin.z)<32
 // On close approaches the destination angle is in place before the first hop.
 const near=nearGreen?1:0,rise=smooth(contact-.96,contact-.38,t)
 if(rise===0)return keepInShot(chase,p,aspect)
 const speed=Math.hypot(p.x-lag.x,p.z-lag.z)/.13
 const end=shot.end, horizon=clamp(speed*.105,.12,2.4)
 const lead=ballAt(shot,t+.14)
 const anchor={x:p.x+.49*(lead.x-p.x),z:p.z+.49*(lead.z-p.z)}
 const eye=eyeAt(anchor,mix(6.4,2.30,near)+horizon*.36,
  mix(4.65,2.72,near)+heightAbove*(1-.73*smooth(contact-.05,contact+.65,t)),mix(2.9,1.37,near))
 // The target follows the ground, not ball height. This reveals the height of each rebound.
 const settle=smooth(contact-.04,contact+1.1,t)
 const groundFocus=raised(anchor.x,anchor.z,.09+heightAbove*(1-settle*.69))
 const endWeight=(1-smooth(0,8,Math.hypot(p.x-end.x,p.z-end.z)))*.12
 const touchdown=frame(eye,colour(groundFocus,raised(end.x,end.z,.07),endWeight),.502,.59,mix(45,38,near))
 return keepInShot(blendCamera(chase,touchdown,rise),p,aspect)
}
export function weatherUniforms(weather,camera){
 const w=weather??{},wind=w.wind??[0,0],heading=unit(vector(camera.target,camera.eye))
 const lateral=wind[0]*heading[2]-wind[1]*heading[0]
 return {conditions:[w.cloud??.21,w.rain??0,w.wetness??0,w.fog??0],
  weatherLight:[w.isDay===false?1:0,w.snow??0,lateral,w.thunder?1:0],localWind:wind}
}
// Each sampled terrain coordinate has one position, grade and material. Preserve
// triangle order while sharing its vertex shader result with neighbouring faces.
export function indexTerrain(source){
 const rows=new Map(),packed=new Float32Array(source.length),indices=new Uint32Array(source.length/10)
 let count=0
 for(let v=0;v<indices.length;v++){
  const offset=v*10,x=source[offset],z=source[offset+2]
  let row=rows.get(z)
  if(!row){row=new Map();rows.set(z,row)}
  let index=row.get(x)
  if(index===undefined){
   index=count++;row.set(x,index)
   for(let k=0;k<10;k++)packed[index*10+k]=source[offset+k]
  }
  indices[v]=index
 }
 return {vertices:packed.subarray(0,count*10),indices:count<=65536?new Uint16Array(indices):indices}
}
// Group opaque static objects once. Normals on camera-facing reeds and tree
// cards encode geometry offsets, so bound the complete swept billboard.
export function courseObjectTiles(source){
 const bins=new Map(),placement=[],packed=new Float32Array(source.length)
 for(let v=0;v<source.length;v+=30){
  const x=(source[v]+source[v+10]+source[v+20])/3,z=(source[v+2]+source[v+12]+source[v+22])/3
  const key=Math.floor(x/56)+','+Math.floor(z/56)
  let bin=bins.get(key)
  if(!bin){bin={start:0,count:0,next:0,lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]};bins.set(key,bin)}
  placement.push(bin);bin.count+=3
  for(let j=v;j<v+30;j+=10){
   const kind=source[j+9]
   const pad=kind>6.5&&kind<9.5?Math.abs(source[j+3])+1.15*Math.abs(source[j+4])+.24:.02
   for(let a=0;a<3;a++){bin.lo[a]=Math.min(bin.lo[a],source[j+a]-pad);bin.hi[a]=Math.max(bin.hi[a],source[j+a]+pad)}
  }
 }
 const tiles=Array.from(bins.values());let start=0
 for(const tile of tiles){tile.start=start;tile.next=start*10;start+=tile.count}
 for(let tri=0;tri<placement.length;tri++){
  const tile=placement[tri];packed.set(source.subarray(tri*30,tri*30+30),tile.next);tile.next+=30
 }
 return {vertices:packed,tiles}
}
function cameraPlanes(m){
 const planes=[]
 for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
  planes.push([m[3]+sign*m[axis],m[7]+sign*m[4+axis],m[11]+sign*m[8+axis],m[15]+sign*m[12+axis]])
 }
 return planes
}
function tileInView(tile,planes){
 for(const [x,y,z,d] of planes){
  if(x*(x<0?tile.lo[0]:tile.hi[0])+y*(y<0?tile.lo[1]:tile.hi[1])+z*(z<0?tile.lo[2]:tile.hi[2])+d<0)return false
 }
 return true
}
export function browserRenderer(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false})
 if(!gl)throw Error('WebGL 2 is required for the 3D course view.')
 const program=gl.createProgram()
 for(const [type,source] of [[gl.VERTEX_SHADER,vertexGLSL],[gl.FRAGMENT_SHADER,fragmentGLSL]]){
  const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
  gl.attachShader(program,shader)
 }
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 let hero
 const rivals=createRivalActors(gl)
 const estate=createEstateWorld(gl,height)
 const teeLens=createTeeLens(gl)
 const artworkReady=uploadCourseArtwork(gl,program)
 const heroReady=artworkReady.then(async()=>{hero=await createBoofio(gl, message=>{
   document.getElementById('fallback').textContent=message
   document.getElementById('fallback').hidden=false
 })})
 const uniforms=Object.fromEntries(['vp','eye','clock','pipShadow','conditions','weatherLight','localWind','frameSize','veil','ballShadow','casterPass','casterGround','golferBreath'].map(name=>[name,gl.getUniformLocation(program,name)]))
 const scene=scenery(), bind=gl.createBuffer(), buffers=[]
 const shadowTexture=gl.createTexture()
 gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,shadowTexture)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,plantShadowWidth,plantShadowHeight,0,gl.RED,gl.UNSIGNED_BYTE,scene.shadow)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 gl.generateMipmap(gl.TEXTURE_2D)
 gl.uniform1i(gl.getUniformLocation(program,'plantShadows'),2)
 const casterMap=gl.createTexture(),casterFbo=gl.createFramebuffer(),blankMap=gl.createTexture()
 gl.activeTexture(gl.TEXTURE6)
 for(const [texture,size] of [[casterMap,512],[blankMap,1]]){
  gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,size,size,0,gl.RED,gl.UNSIGNED_BYTE,null)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 }
 gl.bindFramebuffer(gl.FRAMEBUFFER,casterFbo)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,casterMap,0)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Could not initialize actor lighting')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.uniform1i(gl.getUniformLocation(program,'casterShadows'),6)
 gl.activeTexture(gl.TEXTURE0)
 gl.enable(gl.DEPTH_TEST)
 const softenLeaves=gl.getParameter(gl.SAMPLES)>1
 gl.uniform1i(gl.getUniformLocation(program,'canopyAA'),softenLeaves?1:0)
 function attributes(){
  for(let i=0;i<4;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,i*12)}
 }
 // The sky is furthest away. Drawing it last lets the depth test avoid shading sky behind solid turf.
 for(const key of ['ground','water','objects','dome']){
  const buffer=gl.createBuffer(),terrain=key==='ground'?indexTerrain(scene.ground):null
  const objects=key==='objects'?courseObjectTiles(scene.objects):null
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,terrain?.vertices??objects?.vertices??scene[key],gl.STATIC_DRAW)
  let indexBuffer,type
  if(terrain){
   indexBuffer=gl.createBuffer();type=terrain.indices instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,terrain.indices,gl.STATIC_DRAW)
  }
  buffers.push({buffer,indexBuffer,type,tiles:objects?.tiles,count:scene[key].length/10})
 }
 const reducedCameraMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)')
 let previousCamera,previousView,segment,transition,lastTime=0,hadFlagShadow=false
 let renderScale=1,windowStart=0,frameCount=0,smoothSince=0,lastFrameTime
 function effectiveDpi(now){
  const native=Math.min(window.devicePixelRatio||1,1.65)
  if(lastFrameTime==null||now<lastFrameTime||now-lastFrameTime>1.5){windowStart=now;frameCount=0;smoothSince=0}
  else if(++frameCount>=8&&now-windowStart>=1.15){
   const secondsPerFrame=(now-windowStart)/frameCount
   if(secondsPerFrame>.044){renderScale=Math.max(.72,renderScale-.14);smoothSince=0}
   else if(secondsPerFrame<.020){
    if(!smoothSince)smoothSince=now
    if(now-smoothSince>=3.5){renderScale=Math.min(1,renderScale+.10);smoothSince=now}
   }else smoothSince=0
   frameCount=0;windowStart=now
  }
  lastFrameTime=now
  // Tiny displays keep their native CSS resolution. Large or high-density
  // surfaces sacrifice a little pixel fill only under sustained GPU pressure.
  const floor=canvas.clientWidth<510?1:.78
  return Math.max(Math.min(native,floor),native*renderScale)
 }
 const render=(state,overridden)=>{
  if(!canvas.clientWidth||!canvas.clientHeight)return
  let camera=overridden??shotCamera(state,canvas.clientWidth/canvas.clientHeight)
  let veil=0
  const currentTime=performance.now()/1000
  const address=state.address??state.ball
  const key=(state.rival?.id??'boofio')+':'+state.view+':'+(state.celebrate!=null?'result':address.x.toFixed(1)+','+address.z.toFixed(1))
  if(previousCamera&&segment!==key){
   const gap=Math.hypot(...vector(previousCamera.eye,camera.eye))
   // The map, finder and long penalty resets swap underneath the existing veil.
   // Distant views would otherwise race the length of the course in half a second.
   const nearby=!overridden&&!reducedCameraMotion?.matches&&previousView===state.view&&gap<24&&currentTime-lastTime<2
   transition=nearby?{camera:previousCamera,start:currentTime,duration:.44+.19*smooth(1,12,gap)}:undefined
  }
  if(transition&&!overridden){
   const t=clamp((currentTime-transition.start)/transition.duration),ease=t*t*t*(t*(t*6-15)+10)
   camera=blendCamera(transition.camera,camera,ease)
   const lift=Math.min(13,Math.hypot(...vector(transition.camera.eye,camera.eye))*.065)
   camera.eye[1]+=lift*Math.sin(Math.PI*t)
   camera.eye[1]=Math.max(camera.eye[1],height(camera.eye[0],camera.eye[2])+.38)
   veil=.105*Math.sin(t*Math.PI)**2
   if(t>=1)transition=undefined
  }
  previousCamera=camera;previousView=state.view;segment=key;lastTime=currentTime
  const dpi=effectiveDpi(currentTime), w=Math.round(canvas.clientWidth*dpi),h=Math.round(canvas.clientHeight*dpi)
  if(!w||!h)return
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  state={...state,reducedMotion:state.reducedMotion||reducedCameraMotion?.matches,
   displayRadius:visibleBallRadius(state.ball,camera,canvas.clientHeight)}
  if(hero&&!state.rival&&!reducedCameraMotion?.matches&&state.showTrail!==false)state.clubTrace=hero.faceTrace(state)
  const actors=worldActors(state,false,camera,canvas.clientHeight),caster=golferShadowState(state)
  const showPlayer=!state.hideGolfer&&state.view!=='scan'&&state.view!=='scan-terrain'&&caster[3]>.5
  gl.bindBuffer(gl.ARRAY_BUFFER,bind);gl.bufferData(gl.ARRAY_BUFFER,actors,gl.DYNAMIC_DRAW)
  gl.uniform4fv(uniforms.pipShadow,caster);gl.uniform4fv(uniforms.casterGround,casterGroundState(state))
  gl.uniform4fv(uniforms.ballShadow,ballShadowState(state))
  const nearFlag=caster[3]>.5 && Math.hypot(caster[0]-pin.x,caster[1]-pin.z)<3.1
  // Boofio owns his skinned shadow. Clear the flag map when leaving the green.
  gl.activeTexture(gl.TEXTURE6)
  if(nearFlag||hadFlagShadow){
   gl.bindTexture(gl.TEXTURE_2D,blankMap);gl.bindFramebuffer(gl.FRAMEBUFFER,casterFbo)
   gl.viewport(0,0,512,512);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
   gl.uniform1f(uniforms.casterPass,1)
   gl.enable(gl.BLEND);gl.blendEquation(gl.MAX)
   if(nearFlag){
    gl.bindBuffer(gl.ARRAY_BUFFER,bind);attributes();gl.uniform2f(uniforms.golferBreath,0,0)
    gl.drawArrays(gl.TRIANGLES,0,actors.length/10-actors.traceCount)
   }
   gl.blendEquation(gl.FUNC_ADD);gl.disable(gl.BLEND)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.uniform1f(uniforms.casterPass,0)
   hadFlagShadow=nearFlag
  }
  gl.bindTexture(gl.TEXTURE_2D,casterMap);gl.uniform2f(uniforms.golferBreath,0,0)
  const useLens=teeLens.begin(state,camera,w,h)
  gl.viewport(0,0,w,h)
  gl.clearColor(.59,.75,.79,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  const wstate=weatherUniforms(state.weather,camera)
  gl.uniform4fv(uniforms.conditions,wstate.conditions);gl.uniform4fv(uniforms.weatherLight,wstate.weatherLight)
  gl.uniform2fv(uniforms.localWind,wstate.localWind);gl.uniform2f(uniforms.frameSize,w,h);gl.uniform1f(uniforms.veil,veil)
  const vp=viewProjection(camera,w/h),planes=cameraPlanes(vp)
  gl.uniformMatrix4fv(uniforms.vp,false,vp)
  gl.uniform3fv(uniforms.eye,camera.eye);gl.uniform1f(uniforms.clock,state.time);gl.uniform4fv(uniforms.pipShadow,golferShadowState(state))
  if(softenLeaves)gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  for(const {buffer,indexBuffer,count,type,tiles} of buffers){
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);attributes()
   if(indexBuffer){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);gl.drawElements(gl.TRIANGLES,count,type,0)}
   else if(tiles){
    let start=0,length=0
    for(const tile of tiles){
     if(tileInView(tile,planes)){if(!length)start=tile.start;length+=tile.count}
     else if(length){gl.drawArrays(gl.TRIANGLES,start,length);length=0}
    }
    if(length)gl.drawArrays(gl.TRIANGLES,start,length)
   }else gl.drawArrays(gl.TRIANGLES,0,count)
  }
  if(softenLeaves)gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
  estate.draw(state,camera,vp,planes,wstate)
  gl.useProgram(program);gl.bindVertexArray(null);gl.activeTexture(gl.TEXTURE6)
  gl.bindBuffer(gl.ARRAY_BUFFER,bind);attributes()
  const opaqueCount=actors.length/10-actors.traceCount
  gl.drawArrays(gl.TRIANGLES,0,opaqueCount)
  if(showPlayer && hero){
   if(state.rival){
    if(!rivals.draw(state,camera,vp)){delete canvas.dataset.actor;delete canvas.dataset.equipment;delete canvas.dataset.kit}
   }else hero.draw(state,camera,vp)
   gl.useProgram(program);gl.bindVertexArray(null);gl.activeTexture(gl.TEXTURE6)
   gl.disable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.depthMask(true)
   gl.disable(gl.BLEND)
  }
  if(actors.traceCount){
   gl.bindBuffer(gl.ARRAY_BUFFER,bind);attributes()
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)
   gl.drawArrays(gl.TRIANGLES,opaqueCount,actors.traceCount)
   gl.depthMask(true);gl.disable(gl.BLEND)
  }
  if(useLens)teeLens.present(program)
 }
 render.ready=Promise.all([heroReady,estate.ready])
 render.prepareRival=rivals.prepare
 render.resetCamera=()=>{previousCamera=undefined;previousView=undefined;segment=undefined;transition=undefined;lastTime=0}
 return render
}
