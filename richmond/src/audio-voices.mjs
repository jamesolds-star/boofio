// Original field and foley synthesis. All amplitudes are linear and all times are seconds.
// The same PCM generators run in Web Audio and in the offline replay encoder.
const tau=2*Math.PI, clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
export const voiceRate=32000
export const fieldRate=16000
export function stereoGain(pan=0){
 const angle=(clamp(pan,-1,1)+1)*Math.PI/4
 return [Math.cos(angle),Math.sin(angle)]
}
function randomStream(seed){
 let state=(seed|0)||1
 return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2147483648-1}
}
function sampleBuffer(seconds,rate){return new Float32Array(Math.max(1,Math.round(seconds*rate)))}
function modal(buf,rate,start,pitch,decay,volume,attack=.0008,bend=0){
 const begin=Math.max(0,Math.round(start*rate)),end=Math.min(buf.length,begin+Math.ceil((9.5/decay)*rate))
 let phase=0, env=volume
 const damp=Math.exp(-decay/rate),angle=tau*pitch/rate, onset=1/(attack*rate),pi2=2*Math.PI
 for(let i=begin;i<end;i++){
  const age=i-begin
  phase+=angle*(1+bend*Math.exp(-age/(rate*.013)))
  if(phase>pi2)phase-=pi2
  buf[i]+=env*Math.min(age*onset,1)*Math.sin(phase);env*=damp
 }
}
function noiseFilter(rate,lo,hi){
 const upper=1-Math.exp(-tau*hi/rate),lower=1-Math.exp(-tau*lo/rate)
 let top=0,bottom=0
 return sample=>{
  top+=upper*(sample-top);bottom+=lower*(top-bottom)
  return top-bottom
 }
}
function grain(buf,rate,start,seconds,lo,hi,gain,rng,attack=.001){
 const begin=Math.round(start*rate),end=Math.min(buf.length,begin+Math.round(seconds*rate))
 const decay=Math.exp(-5.5/(seconds*rate)),onset=1/(attack*rate)
 const bp=noiseFilter(rate,lo,hi);let env=gain
 for(let i=begin;i<end;i++){
  buf[i]+=bp(rng())*env*Math.min(1,(i-begin)*onset);env*=decay
 }
}
function feltHit(buf,rate,at,base,amplitude,rng){
 modal(buf,rate,at,base,47,amplitude,.0009,.29)
 modal(buf,rate,at,base*1.79,88,.26*amplitude,.0009,.16)
 grain(buf,rate,at,.030,780,6200,.99*amplitude,rng)
}
function whoosh(e,rate,rng){
 const buf=sampleBuffer(e.length,rate),putt=e.club==='Putter',p=e.power
 let low=0,high=0,prev=0
 for(let i=0;i<buf.length;i++){
  const x=i/buf.length
  const center=putt?520+1050*x:490+4000*x*x
  const k=1-Math.exp(-tau*center/rate),env=Math.pow(x,2.3)*Math.sin(Math.PI*x)**.55
  low+=k*(rng()-low);high+=k*.24*(low-high)
  const v=low-high,whip=.83*v+.3*(v-prev);prev=v
  buf[i]=whip*env*(putt?.087:.53)*(.36+.64*p)
 }
 return buf
}
function ballAir(e,rate,rng){
 const buf=sampleBuffer(e.length,rate),broad=noiseFilter(rate,390,2450),hiss=noiseFilter(rate,1600,6400)
 for(let i=0;i<buf.length;i++){
  const t=i/rate,x=t/e.length
  const fade=clamp(t/.29)*clamp((e.length-t)/.48)
  const s=t/(e.step??.25),k=Math.floor(s),speeds=e.velocities
  const v=speeds?.length?(speeds[Math.min(k,speeds.length-1)]*(1-(s-k))+speeds[Math.min(k+1,speeds.length-1)]*(s-k)):37
  const speed=.19+.82*clamp(v/65),cross=clamp(Math.abs(e.cross??0)/11)
  const turn=.82+.18*Math.sin(Math.PI*x+e.shape*.6)**2
  buf[i]=(broad(rng())+(.18+.16*cross)*hiss(rng()))*.105*(.30+.70*e.power)*speed*fade*turn
 }
 return buf
}
function strike(e,rate,rng){
 const driver=e.club==='Driver',putt=e.club==='Putter',wedge=e.club==='Wedge'
 const buf=sampleBuffer(putt?.27:driver?.52:.37,rate),p=clamp(e.power)
 const force=(putt?.27:.48)+(putt?.48:.52)*Math.sqrt(p), detune=1+.026*rng()
 if(putt){
  feltHit(buf,rate,0,710*detune,.21*force,rng)
  modal(buf,rate,0,2610*detune,73,.083*force)
  modal(buf,rate,.001,1542*detune,86,.11*force)
  grain(buf,rate,.001,.019,2500,9200,.12*force,rng)
 }else{
  // Two timescales: ball compression at impact and the vibrating club shell.
  feltHit(buf,rate,0,driver?261:390,(driver?.42:.32)*force,rng)
  // A compact bright face click leads the lower shell modes, as in the measured
  // 2K23 tee/approach pair. Their actual frequencies and envelopes are authored here.
  grain(buf,rate,0,driver?.015:.012,driver?2420:1680,13200,1.12*force,rng,.00028)
  grain(buf,rate,.0007,.006,4200,13800,(driver?.64:.41)*force,rng,.00023)
  modal(buf,rate,.001,driver?174:222,112,.20*force,.0012,.19)
  grain(buf,rate,.003,driver?.049:.032,1400,7300,(driver?.42:.26)*force,rng)
  const modes=driver?[[1970,37,.28],[2913,33,.19],[3740,49,.098],[1301,56,.16],[4808,76,.08]]:
   [[1130,84,.18],[2680,80,.16],[4160,108,.12],[1810,105,.15]]
  for(const [hz,damp,vol] of modes)modal(buf,rate,0,hz*detune,damp,vol*force,.00065,.014)
  if(driver){
   // A softly decaying titanium-shell resonance fills the gap between the face crack and the ball chase.
   modal(buf,rate,.004,3380*detune,25,.098*force,.002,.004)
   modal(buf,rate,.006,2261*detune,25,.076*force,.002)
  }
  if(!driver||e.surface==='Bunker'){
   const sand=e.surface==='Bunker', rough=e.surface==='Rough'||e.surface==='Deep rough'
   const amount=(sand?.46:rough?.26:wedge?.24:.18)*force
   grain(buf,rate,.013,sand?.23:.11,310,sand?9800:3750,amount,rng,.004)
   for(let n=0;n<(sand?14:6);n++){
    const at=.022+n*(sand?.008:.013)+Math.abs(rng())*.005
    grain(buf,rate,at,.018,630,5400,amount*(1-n/(sand?17:9))*.36,rng)
   }
  }
 }
 return buf
}
// Centre frequency of the ground knock, equivalent damping, outer-fibre noise, rolling texture.
const contactMaterials={
 Green:[214,43,.15,1490,.043],Fringe:[190,52,.22,1930,.052],
 Fairway:[168,59,.32,2360,.065],Tee:[175,55,.24,2040,.059],
 Rough:[124,73,.54,3190,.09],'Deep rough':[98,87,.69,3520,.103],
 Bunker:[132,79,.90,5860,.118],Path:[625,39,.19,4740,.11],'Cliff edge':[370,45,.47,3560,.09]
}
function materialFor(surface){return contactMaterials[surface]??contactMaterials.Fairway}
function landing(e,rate,rng){
 const [hz,damp,fibre,top]=materialFor(e.surface),wet=clamp(e.wet??0)
 const amplitude=clamp(.055+.49*(1-Math.exp(-e.speed*.12)),.035,.56),detune=1+.045*rng()
 const buf=sampleBuffer(e.surface==='Bunker'?.39:.31,rate)
 modal(buf,rate,0,hz*detune,damp*(1+.28*wet),amplitude*(1-.30*fibre),.0016,.42)
 modal(buf,rate,.001,hz*2.28*detune,damp*1.7,amplitude*(.37-.1*wet),.001)
 grain(buf,rate,.001,.043,550,top*1.5,amplitude*(.51+fibre)*(1-.32*wet),rng)
 grain(buf,rate,.005,e.surface==='Bunker'?.21:.088,170,top,amplitude*(.23+.7*fibre),rng,.002)
 if(e.surface==='Bunker'||e.surface.includes('rough')||e.surface==='Rough'){
  for(let j=0;j<9;j++)grain(buf,rate,.014+j*.011+.008*Math.abs(rng()),.029,1040,top,amplitude*fibre*.28*(1-j/10),rng)
 }
 const skid=clamp((e.skid??0)/18),check=e.check??0
 if(skid>.02&&['Green','Fairway','Fringe','Tee'].includes(e.surface)){
  // The first tread of turf is a horizontal brush. A checked approach grabs again just after it.
  grain(buf,rate,.007,.036+.048*skid,440,2300*(1-.23*wet),amplitude*skid*.38,rng,.005)
  if(check>.08)grain(buf,rate,.038,.070,700,3650*(1-.26*wet),amplitude*check*(.43-.11*wet),rng,.003)
 }
 if(wet>.18)grain(buf,rate,.009,.056,120,520,amplitude*wet*.34,rng)
 return buf
}
function roll(e,rate,rng){
 const buf=sampleBuffer(e.length,rate),[,,fibre,top,roughness]=materialFor(e.surface)
 const wet=clamp(e.wet??0),bp=noiseFilter(rate,170,top*(1-.32*wet)),lf=noiseFilter(rate,55,520)
 let phase=0,residue=0,grit=0,randomGap=1,step=0,amp=0
 const stepFrames=Math.max(1,Math.round(rate*e.step)),onset=1/(.009*rate),release=1/(.026*rate)
 for(let i=0;i<buf.length;i++){
  const j=Math.min(e.speeds.length-1,Math.floor(i/stepFrames)),a=e.speeds[j],b=e.speeds[Math.min(j+1,e.speeds.length-1)]
  const v=a+(b-a)*(i%stepFrames)/stepFrames
  const speed=1-Math.exp(-v*.41),env=Math.min(1,i*onset,(buf.length-1-i)*release)
  phase+=(8+v*18)/(rate*randomGap)
  if(phase>=1){phase-=1;randomGap=.81+.44*Math.abs(rng());amp=.48+.52*Math.abs(rng());step=1}
  step*=.984;grit=(.978*grit+.022*rng());residue=.974*residue+.026*Math.abs(grit)
  // A subdued scuff through turf, with random ball/fibre contacts proportional to linear speed.
  const floor=(.54+.98*residue)*lf(rng()),hair=bp(rng())*(.50+amp*step*(.82+.4*fibre))
  buf[i]=(floor+hair)*roughness*(.21+2.45*speed)*env*(1-.24*wet)
 }
 return buf
}
function cup(e,rate,rng){
 const buf=sampleBuffer(.85,rate),velocity=clamp((e.speed??1)/2)
 // Soft graze over the lip; the shot model first touches the liner floor 280 ms later.
 grain(buf,rate,0,.034,1180,3400,.076+.038*velocity,rng)
 const hits=[[.279,1],[.379,.55],[.457,.34],[.522,.21],[.583,.12]]
 for(const [at,g] of hits){
  const detune=1+.045*rng()
  modal(buf,rate,at,419*detune,45,.38*g,.0014,.10)
  modal(buf,rate,at,796*detune,54,.28*g,.0008)
  modal(buf,rate,at,1427*detune,67,.19*g,.0008)
  modal(buf,rate,at,165*detune,66,.135*g,.0018,.23)
  grain(buf,rate,at,.026,880,6800,.58*g,rng)
 }
 // A light flagstick touch lives above the hollow liner.
 modal(buf,rate,.346,2350,35,.077,.0013)
 modal(buf,rate,.346,1375,48,.052,.0013)
 return buf
}
function interfaceSound(e,rate,rng){
 const result=e.kind==='result',penalty=e.kind==='penalty'
 const buf=sampleBuffer(result?1.72:penalty?.45:.19,rate)
 if(result){
  const delta=Number.isFinite(e.scoreDelta)?e.scoreDelta:-1
  const notes=delta<0?[[0,392],[.112,494],[.235,587.33],[.405,783.99]]:delta===0?[[0,392],[.16,493.88],[.36,659.25]]:[[0,392],[.22,440]]
  for(const [start,f] of notes){
   const final=start===notes.at(-1)[0],g=final?.14:.11
   modal(buf,rate,start,f,final?4.2:7.2,g,.006)
   modal(buf,rate,start,f*2.004,12,g*.35,.003)
   modal(buf,rate,start,f*3.99,26,g*.12,.003)
   grain(buf,rate,start,.014,640,2900,.037,rng,.002)
  }
  if(delta<0){
   // An appreciative gallery, low and a little behind the player.
   for(const off of [.51,.59,.73,.79,.88,.96,1.09,1.17,1.32]){
    const g=.08+.055*Math.abs(rng())
    grain(buf,rate,off,.055,750,4700,g,rng,.0014);grain(buf,rate,off+.021,.035,570,2500,g*.40,rng)
   }
  }
 }else{
  const tones={charge:[480],lock:[760,1150],shape:[852],topspin:[880,1320],backspin:[620,465],'super-backspin':[672,503,378],penalty:[310,222],scan:[740,990]}
  const pitches=tones[e.kind]??tones.lock
  for(const [i,hz] of pitches.entries()){
   const at=i*(penalty?.09:.031),g=penalty?.095:e.kind==='charge'?.054:.072
   modal(buf,rate,at,hz,penalty?15:42,g,.0015)
   modal(buf,rate,at,hz*2.03,60,g*.28,.0013)
   grain(buf,rate,at,.016,1250,4710,g*.63,rng)
  }
 }
 return buf
}
function birds(e,rate,rng){
 const buf=sampleBuffer(1.1,rate),variant=(e.variant??0)%3
 const motifs=[[[0,.12,2140,620],[.165,.096,2690,-280],[.294,.19,2420,-590]],
  [[0,.13,1980,540],[.21,.13,2210,430],[.39,.185,2690,-660]],
  [[0,.17,2450,-430],[.23,.093,2330,280],[.38,.12,2070,460]]]
 for(const [at,len,hz,bend] of motifs[variant]){
  let ph=0;const start=Math.round(at*rate),n=Math.round(len*rate)
  for(let i=0;i<n;i++){
   const u=i/n,vibrato=28*Math.sin(tau*37*i/rate),f=hz+bend*(u+.24*Math.sin(tau*u))+vibrato
   ph+=tau*f/rate
   const env=Math.sin(Math.PI*u)**1.45
   buf[start+i]+=.035*(.92*Math.sin(ph)+.10*Math.sin(2*ph)+.02*rng())*env
  }
 }
 return buf
}
function rawVoice(event,rate){
 const rng=randomStream(event.seed??3079)
 switch(event.kind){
  case 'swing':return whoosh(event,rate,rng)
  case 'flight':return ballAir(event,rate,rng)
  case 'strike':return strike(event,rate,rng)
  case 'landing':return landing(event,rate,rng)
  case 'roll':return roll(event,rate,rng)
  case 'cup':return cup(event,rate,rng)
  case 'bird':return birds(event,rate,rng)
  default:return interfaceSound(event,rate,rng)
 }
}
// Bring low-energy details forward on phone/laptop speakers. A smooth knee catches the
// rare coincident overtones in the driver shell before pan and environmental mixing.
export function renderVoice(event,rate=voiceRate){
 const samples=rawVoice(event,rate)
 for(let i=0;i<samples.length;i++){
  const x=1.56*samples[i],magnitude=Math.abs(x)
  samples[i]=magnitude<=.58?x:Math.sign(x)*(.58+.33*(1-Math.exp(-((magnitude-.58)/.33))))
 }
 return samples
}
export function renderPark(weather){
 const n=fieldRate*7,overlap=Math.round(.24*fieldRate),channels=[]
 for(let channel=0;channel<2;channel++){
  const raw=new Float32Array(n+overlap),rng=randomStream(31903+channel*1142)
  const broad=noiseFilter(fieldRate,130,1270),leaves=noiseFilter(fieldRate,670,3600),rain=noiseFilter(fieldRate,1800,6750)
  const grass=noiseFilter(fieldRate,870,4250)
  let air=0,drop=0,texture=0,stalk=0,gap=0
  for(let i=0;i<raw.length;i++){
   const u=i/n,gustStrength=weather.gust??0
   const gust=.54+.205*Math.cos(tau*u*2+.42*channel)+.21*Math.sin(tau*u+.28*channel)
   const gustPeak=clamp((gust-.43)*1.85)
   if(--gap<=0){
    gap=Math.round(fieldRate*(.050+.31*(.5+.5*rng()))/(.35+1.75*weather.wind+.77*gustPeak))
    stalk=.35+.65*Math.abs(rng())
   }
   stalk*=.9982
   const pressure=rng();air=.97*air+.03*pressure
   const airflow=broad(pressure)*(.12+.16*weather.wind)*gust+leaves(rng())*(.035+.075*weather.wind)*(gust+.26)
   if(weather.rain>.01){
    if(rng()>1-.007*weather.rain){drop=.12+.5*Math.abs(rng());texture=1}
    texture*=.970;drop*=.994
   }
   const blades=grass(rng())*(.013+.125*weather.wind+.085*gustStrength)*stalk*gustPeak
   const water=rain(rng())*(.09+.44*drop*texture)*weather.rain
   raw[i]=.59*(airflow*(.88+.40*gustStrength*gustPeak)+blades+water+.023*air)
  }
  // Crossfade consecutive filtered noise, giving the audio buffer a click-free loop boundary.
  for(let i=0;i<overlap;i++){
   const k=i/overlap
   raw[i]=raw[n+i]*(1-k)+raw[i]*k
  }
  channels.push(raw.slice(0,n))
 }
 return channels
}
