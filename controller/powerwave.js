/* Putt Putt Give · controller adapter. Loads as a classic script or via CommonJS. */
(function (root) {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = Number.isFinite;
  const controls = {
    A:1, B:0, X:3, Y:2, R:5, ZL:6, ZR:7, Plus:9,
    Up:12, Down:13, Left:14, Right:15
  };
  const axes = ['LX','LY','RX','RY'];
  const optional = new Set(['Left','Right','RX','RY']);
  const steps = [...Object.keys(controls), ...axes];
  const getButton = b => clamp(typeof b === 'number' ? b : Math.max(b?.pressed ? 1 : 0, b?.value || 0), 0, 1);
  function snapshot(pad) {
    return {buttons: Array.from(pad.buttons, getButton), axes:Array.from(pad.axes, x=>finite(x)?x:0)};
  }
  function signature(pad) {
    return JSON.stringify([pad.id, pad.mapping, pad.buttons.length, pad.axes.length]);
  }
  function standard(pad) {
    if (pad.mapping !== 'standard') return null;
    const bindings = {};
    for (const [key,index] of Object.entries(controls)) {
      if (index < pad.buttons.length) bindings[key]={kind:'button',index};
    }
    for (const [index,key] of axes.entries()) {
      if (index < pad.axes.length) bindings[key]={kind:'stick',index,rest:0,end:1};
    }
    return {version:1,device:signature(pad),layout:'standard',deadzone:.16,bindings};
  }
  function duplicate(a,b) {
    if (!a || !b || a.index!==b.index) return false;
    if (a.kind==='button'||b.kind==='button') return a.kind===b.kind;
    if (a.kind==='stick'||b.kind==='stick') return true;
    if (a.kind==='gate' && b.kind==='gate') return Math.abs(a.end-b.end)<.12;
    return Math.sign(a.end-a.rest)===Math.sign(b.end-b.rest);
  }
  function validate(profile,pad) {
    if (!profile || profile.version!==1 || profile.device!==signature(pad)) return 'Profile belongs to a different device or format.';
    if (!['standard','calibrated'].includes(profile.layout) || !finite(profile.deadzone) || profile.deadzone<.05 || profile.deadzone>.45 || !profile.bindings) return 'Invalid profile settings.';
    if (profile.layout==='standard' && pad.mapping!=='standard') return 'This controller needs calibration.';
    const seen=[];
    for (const key of steps) {
      const b=profile.bindings[key];
      if (!b) {
        if (optional.has(key)) continue;
        return 'Missing binding: '+key;
      }
      if (!Number.isInteger(b.index) || b.index<0) return 'Invalid index for '+key;
      if (b.kind==='button') {
        if (axes.includes(key) || b.index>=pad.buttons.length) return 'Invalid button for '+key;
      } else {
        if (!['stick','gate','trigger'].includes(b.kind) || b.index>=pad.axes.length ||
            !finite(b.rest) || !finite(b.end) || Math.abs(b.end-b.rest)<.13 ||
            (b.kind==='stick')!==axes.includes(key)) return 'Invalid axis for '+key;
      }
      if (seen.some(other=>duplicate(b,other))) return 'Duplicate binding for '+key;
      seen.push(b);
    }
    return '';
  }
  function blank() {
    return {connected:false,ready:false,held:new Set(),pressed:new Set(),released:new Set(),
      value:{},axes:{LX:0,LY:0,RX:0,RY:0}};
  }
  function readBinding(raw,b) {
    if (!b) return 0;
    if (b.kind==='button') return raw.buttons[b.index]||0;
    const v=raw.axes[b.index];
    if (!finite(v)) return 0;
    if (b.kind==='gate') return Math.abs(v-b.end)<.105 ? 1:0;
    const d=v-b.rest,positive=b.end>b.rest?1:-1;
    if (b.kind==='trigger') return clamp(d/(b.end-b.rest),0,1);
    const sameSide=d*positive>=0;
    const range=sameSide ? Math.abs(b.end-b.rest) : Math.abs((-positive)-b.rest);
    return clamp(d*positive/Math.max(.1,range),-1,1);
  }
  function radial(x,y,deadzone) {
    const length=Math.hypot(x,y);
    // Preserve the working game's aim gain outside the dead zone; clamp diagonals to the unit circle.
    return length<=deadzone ? [0,0] : [x/Math.max(1,length),y/Math.max(1,length)];
  }
  class Input {
    constructor(){this.reset();}
    reset(){this.device=null;this.previous=new Set();this.blocked=new Set();this.sticksBlocked=[false,false];}
    sample(pad,profile,{active=true}={}) {
      const frame=blank();
      if (!pad || pad.connected===false || !active || !profile || profile.device!==signature(pad)) {
        this.reset();return frame;
      }
      const identity=profile.device+'#'+pad.index;
      const fresh=this.device!==identity || this.profile!==profile;
      if (fresh) {
        this.reset();
        // Cache validation with the profile object. Recreate it after changing any settings.
        if (validate(profile,pad)) return frame;
        this.profile=profile;this.device=identity;
      }
      frame.connected=true;frame.ready=true;
      const raw=snapshot(pad);
      for (const key of Object.keys(controls)) {
        const amount=readBinding(raw,profile.bindings[key]);
        const threshold=this.previous.has(key)||this.blocked.has(key) ? .35:.55;
        const down=amount>=threshold;
        if (fresh && down) this.blocked.add(key);
        if (!down) this.blocked.delete(key);
        frame.value[key]=this.blocked.has(key)?0:amount;
        if (down && !this.blocked.has(key)) frame.held.add(key);
      }
      for (const key of frame.held) if (!this.previous.has(key)) frame.pressed.add(key);
      for (const key of this.previous) if (!frame.held.has(key)) frame.released.add(key);
      for (const i of [0,1]) {
        const a=axes[2*i], b=axes[2*i+1];
        const [x,y]=radial(readBinding(raw,profile.bindings[a]),readBinding(raw,profile.bindings[b]),profile.deadzone);
        if (fresh && (x||y)) this.sticksBlocked[i]=true;
        if (!x && !y) this.sticksBlocked[i]=false;
        if (!this.sticksBlocked[i]) {frame.axes[a]=x;frame.axes[b]=y;}
      }
      this.previous=new Set(frame.held);
      return frame;
    }
  }
  const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
  // Digital d-pads may share a POV hat axis with nearby, discrete values.
  // Capture all axis coordinates at rest, including trigger/hat sentinels.
  class Calibration {
    constructor(pad,deadzone=.16){
      this.device=signature(pad);this.deadzone=deadzone;
      this.bindings={};this.position=0;this.state='neutral';this.message='';
      this.samples=[];this.neutralSince=null;this.candidate=null;
    }
    get key(){return steps[this.position];}
    get done(){return this.state==='done';}
    neutralFor(raw) {
      return raw.buttons.every(b=>b<.28) && raw.axes.every((a,i)=>Math.abs(a-this.rest[i])<.12);
    }
    accept(binding) {
      if (binding) this.bindings[this.key]=binding;
      this.position++;this.candidate=null;this.releaseSince=null;this.message='';
      this.state='release';
    }
    skip(){
      if(this.state!=='capture'||!optional.has(this.key))return false;
      this.accept(null);return true;
    }
    tick(pad,now) {
      if (this.done || signature(pad)!==this.device) return;
      const raw=snapshot(pad);
      if (this.state==='neutral') {
        const span=this.samples.length && raw.axes.some((a,i)=>Math.abs(a-this.samples[0][i])>.07);
        if (span||raw.buttons.some(b=>b>.28)) {this.samples=[];this.neutralSince=null;return;}
        if (this.neutralSince===null)this.neutralSince=now;
        if (this.samples.length<45)this.samples.push(raw.axes);
        if(now-this.neutralSince>=450 && this.samples.length>=5){
          this.rest=raw.axes.map((_,i)=>median(this.samples.map(row=>row[i])));
          this.state='capture';
        }
        return;
      }
      if (this.state==='release'){
        if(!this.neutralFor(raw)){this.releaseSince=null;return;}
        if(this.releaseSince===null)this.releaseSince=now;
        if(now-this.releaseSince>=120)this.state=this.position===steps.length?'done':'capture';
        return;
      }
      const k=this.key;
      let candidate=null;
      const buttons=raw.buttons.map((v,i)=>({v,i})).filter(q=>q.v>.65);
      const diffs=raw.axes.map((v,i)=>({v,i,delta:Math.abs(v-this.rest[i])})).sort((a,b)=>b.delta-a.delta);
      const best=diffs[0], next=diffs[1];
      const axisNeeded=axes.includes(k), hat=['Up','Down','Left','Right'].includes(k);
      if(!axisNeeded&&buttons.length===1) candidate={kind:'button',index:buttons[0].i};
      else if(!buttons.length && best && best.delta>(hat ? .14 : .70) && (!next||next.delta<Math.max(.12,best.delta*.55))){
        const kind=axisNeeded?'stick':hat?'gate':'trigger';
        candidate={kind,index:best.i,rest:this.rest[best.i],end:best.v};
      }
      if (!candidate){this.candidate=null;return;}
      if (Object.values(this.bindings).some(b=>duplicate(b,candidate))){
        this.candidate=null;this.message='That input is already assigned. Release it and use the requested control.';return;
      }
      const prior=this.candidate;
      if (!prior || prior.binding.kind!==candidate.kind || prior.binding.index!==candidate.index ||
          (finite(candidate.end) && Math.abs(prior.binding.end-candidate.end)>.12)) {
        this.candidate={binding:candidate,since:now};this.message='';return;
      }
      if (now-prior.since>=100)this.accept(candidate);
    }
    profile(){
      if(!this.done)return null;
      return {version:1,device:this.device,layout:'calibrated',deadzone:this.deadzone,bindings:{...this.bindings}};
    }
  }
  // One directional move on crossing the threshold. A held direction then repeats at menu speed.
  class MenuNavigator {
    constructor(){this.reset();}
    reset(){this.last=null;this.next=0;}
    tick(frame,now){
      const h=frame.held,a=frame.axes;
      let direction=null;
      for (const key of ['Up','Down','Left','Right']) if(h.has(key)){direction=key;break;}
      if(!direction){
        const horizontal=Math.abs(a.LX)>Math.abs(a.LY);
        const value=horizontal?a.LX:a.LY, target=horizontal?(value>0?'Right':'Left'):(value>0?'Down':'Up');
        if(Math.abs(value)>(this.last===target ? .32 : .62))direction=target;
      }
      if(!direction){this.reset();return null;}
      if(direction!==this.last){this.last=direction;this.next=now+380;return direction;}
      if(now>=this.next){this.next=now+120;return direction;}
      return null;
    }
  }
  const rehearsals=[
    {label:'Start the meter with A',kind:'edge',key:'A'},
    {label:'Lock topspin with a double A',kind:'double',key:'A'},
    {label:'Shape the shot with either stick',kind:'shape'},
    {label:'Hold B to fast-forward, then release',kind:'hold',key:'B'},
    {label:'Start another shot with A',kind:'edge',key:'A'},
    {label:'Lock super backspin with a double B',kind:'double',key:'B'},
    {label:'Open the overhead with X',kind:'edge',key:'X'},
    {label:'Cycle the rangefinder with R',kind:'edge',key:'R'},
    {label:'Change the putt range with Y',kind:'edge',key:'Y'},
    {label:'Start the putt with A',kind:'edge',key:'A'},
    {label:'Set putt distance with A',kind:'edge',key:'A'},
    {label:'Pause with +',kind:'edge',key:'Plus'}
  ];
  class Rehearsal {
    constructor(){this.position=0;this.first=null;this.readyHold=false;this.results=[];}
    get step(){return rehearsals[this.position];}
    resetTransient(){this.first=null;this.readyHold=false;}
    tick(f,now) {
      const s=this.step;
      if(!f.ready){this.resetTransient();return false;}
      if(!s)return false;
      let success=false, detail={};
      if(s.kind==='edge')success=f.pressed.has(s.key);
      if(s.kind==='shape')success=Math.max(Math.hypot(f.axes.LX,f.axes.LY),Math.hypot(f.axes.RX,f.axes.RY))>.6;
      if(s.kind==='double'){
        if([...f.pressed].some(k=>k!==s.key)){this.first=null;return false;}
        if(f.pressed.has(s.key)){
          if(this.first!==null && now-this.first<=245){success=true;detail.intervalMs=Math.round(now-this.first);}
          else this.first=now;
        }
      }
      if(s.kind==='hold'){
        if(f.pressed.has(s.key))this.first=now;
        if(f.held.has(s.key) && this.first!==null && now-this.first>=350)this.readyHold=true;
        if(f.released.has(s.key)){
          success=this.readyHold; if(success)detail.holdMs=Math.round(now-this.first);this.resetTransient();
        }
      }
      if(success){this.results.push({step:s.label,...detail});this.position++;this.resetTransient();}
      return success;
    }
  }
  const api={controls,axes,steps,optional,snapshot,signature,standard,validate,readBinding,Input,Calibration,MenuNavigator,Rehearsal,rehearsals,blank};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PowerwaveInput=api;
})(globalThis);
