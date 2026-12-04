"""Play the established birdie route and audit Ash against the visible HUD and earned receipt."""
import argparse
import functools
import hashlib
import json
import runpy
import subprocess
import threading
import time
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
BASE = runpy.run_path(str(HERE / 'verify-replay-isolation.py'))
ROOT = HERE.parent
# The Cup random seed is the UTC course day. Keep both solver fixtures repeatable.
BOARDS = {
    'classic': ['1 Boofio 3', '1 Haze 3', '3 Clementine 4', '3 Kush 4'],
    'arcade': ['1 Boofio 3', '1 Clementine 3', '1 Haze 3', '4 Kush 4'],
}
FROZEN_COURSE_DAY = """(() => {
  const RealDate=Date, fixed=RealDate.UTC(2026,11,3,12);
  window.Date=class extends RealDate {
    constructor(...args){if(args.length)super(...args);else super(fixed);}
    static now(){return fixed;}
  };
})();"""

HUD_PROBE = r"""
(() => {
  const get=id=>document.getElementById(id);
  const text=id=>get(id)?.textContent??'';
  const rows=()=>[...document.querySelectorAll('#cup-board>div')].map(el=>el.innerText.replace(/\s+/g,' ').trim());
  window.observedHud=()=>({
    stroke:text('hud-stroke'), lie:text('lie'), distance:text('distance'),
    phase:get('swing')?.dataset.label, club:get('club')?.selectedOptions[0]?.textContent??'',
    shown:!!get('round-result')&&!get('round-result').hidden, score:text('score-name'),
    payout:text('round-payout'), standings:rows()
  });
})();
"""

SPEECH = r"""
(() => {
  window.voiceLog=[];
  const log=(event,u)=>voiceLog.push({event,atMs:Math.round(clock.now()),text:u.text,hud:observedHud()});
  let current=null,deadline=0;
  Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(text){this.text=text}}});
  const device=new EventTarget();
  Object.assign(device,{
    speaking:false,pending:false,
    getVoices:()=>[{name:'Regression transport',lang:'en-AU',default:true,localService:true}],
    speak(u){
      if(!navigator.userActivation.hasBeenActive){u.onerror?.({error:'not-allowed'});return}
      if(current)throw Error('Overlapping voice transports');
      current=u;deadline=clock.now()+740;this.speaking=true;log('start',u);u.onstart?.();
    },
    cancel(){
      if(!current)return;
      const u=current;current=null;this.speaking=false;log('cancel',u);u.onend?.();
    }
  });
  Object.defineProperty(window,'speechSynthesis',{value:device});
  window.speechFrame=()=>{
    if(current&&clock.now()>=deadline){
      const u=current;current=null;device.speaking=false;log('end',u);u.onend?.();
    }
  };
})();
"""
MEDIA = r"""
(() => {
  const NativeAudio=window.Audio,sha=new Map(),players=new Map(),tokens=new Map();
  let latestStart=0,serial=0;
  window.voiceLog=[];window.mixLog=[];window.mediaFaults=[];
  const log=(event,id,a)=>voiceLog.push({event,transport:id,atMs:Math.round(clock.now()),
    wallMs:Math.round(ashWallNow()),mediaTime:a.currentTime,duration:a.duration,volume:a.volume,hud:observedHud()});
  window.Audio=new Proxy(NativeAudio,{construct(Target,args){
    const a=Reflect.construct(Target,args);let live=null;
    a.addEventListener('playing',()=>{
      const src=a.currentSrc||a.src;
      if(live&&!live.closed&&live.src===src)return;
      if([...players.values()].some(p=>!p.closed&&p.a!==a&&!p.a.paused&&!p.a.ended))mediaFaults.push('Two commentary players overlapped');
      const entry={transport:++serial,cueId:null,fingerprint:null,src,a,closed:false};
      live=entry;latestStart=entry.transport;players.set(latestStart,entry);log('start',latestStart,a);
      if(!sha.has(src))sha.set(src,fetch(src).then(r=>r.arrayBuffer()).then(b=>crypto.subtle.digest('SHA-256',b)).then(bytes=>[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('')));
      entry.fingerprint=sha.get(src);
    });
    function close(event){if(live&&!live.closed){log(event,live.transport,a);live.closed=true}}
    a.addEventListener('ended',()=>{if(a.ended)close('end')});
    a.addEventListener('pause',()=>{if(a.paused&&!a.ended)close('cancel')});
    a.addEventListener('error',()=>mediaFaults.push(a.error?.message||'Native audio error'));
    return a;
  }});
  document.addEventListener('ppg:ash-voice',e=>{
    const {audible,id,token}=e.detail,uid=audible?latestStart:tokens.get(token);
    if(audible){tokens.set(token,uid);if(players.has(uid))players.get(uid).cueId=id}
    else tokens.delete(token);
    mixLog.push({id,transport:uid,audible,atMs:Math.round(clock.now())});
  });
  window.criticalMeterFrames=0;window.criticalOverlaps=[];
  window.speechFrame=()=>{
    // A deliberate Settings audition can overlay a paused charge. Only a live meter is critical.
    if(document.getElementById('pause-layer')?.open||document.hidden)return;
    const label=document.getElementById('swing')?.dataset.label;
    if(!['Set power','Shape flight','Tap for topspin'].includes(label))return;
    window.criticalMeterFrames++;
    for(const p of players.values())if(!p.closed&&p.cueId&&!p.a.paused&&!p.a.ended)
      criticalOverlaps.push({id:p.cueId,label,atMs:Math.round(clock.now())});
  };
  window.physicalEvents=async()=>Promise.all(voiceLog.map(async e=>{
    const p=players.get(e.transport);return {...e,id:p.cueId,sha256:await p.fingerprint};
  }));
  window.endedCue=id=>voiceLog.some(e=>e.event==='end'&&players.get(e.transport)?.cueId===id);
  window.endedAt=distance=>voiceLog.some(end=>end.event==='end'&&voiceLog.some(start=>
    start.transport===end.transport&&start.event==='start'&&start.hud.distance===distance&&start.hud.phase==='Start swing'));
  window.activeCourseCue=()=>[...players.values()].some(p=>!p.closed&&p.cueId&&!p.a.paused&&!p.a.ended&&p.a.currentTime>.12);
})();
"""

ADVANCE = """async ([ms,paceMedia])=>{
  const wallStart=ashWallNow(),gameStart=clock.now();
  const end=clock.now()+ms,canvas=document.getElementById('course');
  const gl=canvas.dataset.actor ? canvas.getContext('webgl2') : null;
  let frames=0;
  while(clock.now()<end){
    clock.step(Math.min(100,end-clock.now()));
    speechFrame();
    await Promise.resolve();
    if(++frames%8===0){gl?.finish();await new Promise(resolve=>setTimeout(resolve,0));}
    if(paceMedia){
      const left=wallStart+clock.now()-gameStart-ashWallNow();
      if(left>0)await new Promise(resolve=>setTimeout(resolve,left));
    }
  }
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--use-shared-memory', action='store_true', help='Use /dev/shm when it has more space than the temporary directory')
    parser.add_argument('--putting', choices=['arcade','classic'], default='arcade', help='Round putting rule to verify')
    parser.add_argument('--render',choices=['full','sampled'],help='Sample the 3D canvas at tee and each stroke outcome for an audio-focused route; the HUD, solver and media run on every simulation step')
    parser.add_argument('--voice',choices=['auto','recorded','preview'],default='auto',help='Recorded exercises the actual installed MP3s; preview preserves the deterministic browser-speech fixture')
    parser.add_argument('--chromium', help='Path to an existing Playwright-compatible Chromium')
    parser.add_argument('--standalone', type=Path, help='Open the packaged Quickplay HTML as a local file')
    parser.add_argument('--output', type=Path, default=ROOT/'evidence'/'ash-hole.json')
    args = parser.parse_args()
    bank = (ROOT/'richmond/src/ash/bank.mjs').read_text().split('export const CUES = ',1)[1]
    ids = {cue['text']:cue['id'] for cue in json.loads(bank)}
    recordings,durations=json.loads(subprocess.check_output([
        'node','--input-type=module','-e',"import {RECORDINGS,CLIP_MS} from './richmond/src/ash/recordings.mjs';console.log(JSON.stringify([RECORDINGS,CLIP_MS]))"],cwd=ROOT))
    recorded=args.voice=='recorded' or (args.voice=='auto' and bool(recordings))
    sample_art=args.render=='sampled' or (args.render is None and recorded)
    fingerprints={}
    if recorded:
        assert recordings and set(recordings)<=set(ids.values()),'Recorded mode requires approved installed cues'
        assert all(durations.get(cue,0)>0 for cue in recordings),'Missing measured clip duration'
        fingerprints={cue:hashlib.sha256((ROOT/'richmond'/path).read_bytes()).hexdigest() for cue,path in recordings.items()}
    server = None
    if args.standalone:
        url = args.standalone.resolve().as_uri()
    else:
        server = ThreadingHTTPServer(('127.0.0.1',0),functools.partial(BASE['Quiet'],directory=str(ROOT)))
        server.daemon_threads=True
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/richmond/'
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.chromium,ignore_default_args=['--disable-dev-shm-usage'] if args.use_shared_memory else [],args=[
                '--no-sandbox','--no-zygote','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
            page=browser.new_page(viewport={'width':800,'height':480},device_scale_factor=.55)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            if args.standalone and recorded:
                page.route('http://**/*',lambda r:r.abort());page.route('https://**/*',lambda r:r.abort())
            prefix='window.ashWallNow=performance.now.bind(performance);'
            if sample_art:
                prefix+="document.addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='#course{max-width:250px!important;max-height:160px!important}html[data-ash-sample=hold] #course{max-height:0!important}';document.head.append(st)});"
            def sample_frame():
                if sample_art:
                    page.evaluate("() => {delete document.documentElement.dataset.ashSample;clock.step(0);document.getElementById('course').getContext('webgl2')?.finish();document.documentElement.dataset.ashSample='hold'}")
            page.add_init_script(prefix+FROZEN_COURSE_DAY+'\n'+BASE['CLOCK']+'\n'+HUD_PROBE+(MEDIA if recorded else SPEECH))
            def advance(ms):
                page.evaluate(ADVANCE,[ms,recorded])
            def wait(expr):
                until=time.monotonic()+45
                while time.monotonic()<until:
                    if page.evaluate(expr):return
                    advance(100 if recorded else 20)
                    page.wait_for_timeout(35)
                raise AssertionError(f'{expr} | {errors} | '+page.locator('#fallback').text_content())
            def click(selector):
                el=page.locator(selector)
                xy=el.evaluate("""el=>{el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();
                  const x=r.x+r.width/2,y=r.y+r.height/2;
                  if(!el.contains(document.elementFromPoint(x,y)))throw Error('Obstructed '+el.id);return [x,y]}""")
                page.mouse.click(*xy)
            build_hash=hashlib.sha256(args.standalone.read_bytes()).hexdigest() if args.standalone else None
            page.goto(url,wait_until='load')
            wait("document.querySelector('#course').dataset.actor==='Boofio' && !document.querySelector('#swing').disabled")
            sample_frame();print('Boofio ready',flush=True)
            page.keyboard.press('Escape')
            click('details:has(#ash-voice-mode)>summary')
            assert page.locator('#putting-style').input_value()=='arcade'
            page.locator('#putting-style').select_option(args.putting)
            mode=page.locator('#ash-voice-mode')
            if recorded:
                assert mode.input_value()=='recorded','A fresh player should hear the recordings by default'
                slider=page.locator('#ash-voice-volume')
                music=page.locator('#estate-music-volume').input_value()
                sound=page.locator('#sound').get_attribute('aria-pressed')
                slider.focus();page.keyboard.press('Home')
                assert slider.input_value()=='0' and page.locator('#ash-voice-preview').is_disabled()
                click('#resume');page.locator('#course').focus()
                advance(1500);page.keyboard.press('Space');advance(300)
                assert page.locator('#swing').get_attribute('data-label')=='Set power'
                assert page.evaluate('voiceLog.length===0 && mixLog.length===0')
                page.keyboard.press('Escape')
                if not slider.is_visible():click('details:has(#ash-voice-mode)>summary')
                slider.focus()
                for _ in range(11):page.keyboard.press('ArrowRight')
                assert slider.input_value()=='55' and page.locator('#estate-music-volume').input_value()==music
                assert page.locator('#sound').get_attribute('aria-pressed')==sound
                assert page.evaluate("Number(localStorage.getItem('puttputtgive.ash.voice-volume.v1'))")==.55
                click('#ash-voice-preview');wait("activeCourseCue()")
                click('#ash-voice-preview');wait("voiceLog.some(e=>e.event==='cancel')")
                audition=page.evaluate('physicalEvents()')
                assert [e['event'] for e in audition]==['start','cancel'],audition
                assert all(e['id']=='TEE-002' and e['sha256']==fingerprints['TEE-002'] for e in audition),audition
                assert audition[-1]['mediaTime']>0 and audition[-1]['mediaTime']<audition[-1]['duration'],audition
                assert all(e['volume']==.55 for e in audition),audition
                slider.focus();page.keyboard.press('End')
                page.evaluate('voiceLog.length=0;mixLog.length=0;criticalOverlaps.length=0;criticalMeterFrames=0')
            else:
                if mode.input_value()!='preview':mode.select_option('preview')
                click('#ash-voice-preview');advance(950)
                audition=page.evaluate('voiceLog.splice(0)')
                assert [(e['event'],ids[e['text']]) for e in audition]==[('start','TEE-002'),('end','TEE-002')],audition
            click('#play-cup')
            wait("!document.querySelector('#pause-replay-picker').hidden && !document.querySelector('#swing').disabled")
            print('Cup ready; '+('recorded' if recorded else 'preview')+' audition verified',flush=True)
            advance(2600)
            route=[]
            for i,(club,aim,power,elapsed) in enumerate(BASE['ROUTE']):
                page.evaluate("""([club,aim])=>{const c=document.querySelector('#club'),a=document.querySelector('#aim');
                  c.value=club;c.dispatchEvent(new Event('change',{bubbles:true}));
                  a.value=aim;a.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#course').focus()}""",[club,aim])
                advance(400)
                if recorded and i==0:
                    wait('activeCourseCue()')
                address=page.evaluate('observedHud()')
                page.keyboard.press('Space')
                advance(1520*power)
                page.keyboard.press('Space')
                advance(950 if i==2 else 500+1500*power+250)
                advance(elapsed*1000+2100)
                sample_frame()
                route.append({'address':address,'after':page.evaluate('observedHud()')})
                print('Stroke',i+1,route[-1]['after']['distance'],flush=True)
                page.wait_for_timeout(70)
                if recorded and i<2:
                    wait("endedAt("+json.dumps(['143 m','3.8 m'][i])+")")
            wait("document.querySelector('#score-name').textContent==='Birdie' && document.querySelector('#round-payout').textContent.includes('47 Seed Money') && !document.querySelector('#cup-board').hidden")
            if recorded:wait("endedCue('CLB-022')")
            else:advance(6500)
            scoreboard=page.evaluate(BASE['RESULT'])
            db=page.evaluate(BASE['CAREER'])
            profile=BASE['readout'](db)
            receipt=next(r['receipt'] for r in db['rounds'] if r['receipt'])
            if recorded:
                events=page.evaluate('physicalEvents()')
                mix=page.evaluate('mixLog');assert not page.evaluate('mediaFaults')
                checked_frames=page.evaluate('criticalMeterFrames');assert checked_frames>=15
                assert page.evaluate('criticalOverlaps.length===0'),page.evaluate('criticalOverlaps')
                for e in events:
                    if not e['id']:
                        # The OS may report a stale native start just as the director cancels it.
                        assert e['event']!='end' and e['mediaTime']<.16,e
                        continue
                    assert e['sha256']==fingerprints[e['id']],e
                    assert abs(e['duration']-durations[e['id']]/1000)<.25,e
                    if e['event']=='end':assert abs(e['mediaTime']-e['duration'])<.12,e
                assert any(e['event']=='cancel' and e['hud']['stroke']=='Stroke 1' and e['mediaTime']>.08 for e in events),events
                balance=set()
                for e in mix:
                    if e['audible']:
                        assert not balance,e
                        assert any(x['transport']==e['transport'] and x['event']=='start' for x in events),e
                        balance.add(e['transport'])
                    else:
                        assert e['transport'] in balance,e
                        balance.remove(e['transport'])
                assert not balance,mix
                method='Native HTMLAudioElement MP3 playing, ended and pause events. Each audible cue is matched by SHA-256 to the installed recording and checked against the visible HUD and native media duration. The real course runs between physical keyboard inputs using a wall-paced controllable game clock.'
                settings={'mode':'Recorded Ash clips','installed':len(recordings),'unrecordedScriptLines':len(ids)-len(recordings),'zeroVolumePracticeSwing':True,'independentNativeVolume':.55,'audition':'Trusted Test voice followed by a deliberate stop during physical playback.','auditionEvents':audition,'musicDucks':mix,'silentCriticalMeterFrames':checked_frames}
            else:
                events=page.evaluate('voiceLog')
                for e in events:e['id']=ids[e.pop('text')]
                method='Actual course controls and score with a deterministic silent browser-speech test transport.'
                settings={'mode':'Browser voice preview','audition':'Trusted Test voice reached its transport end.','auditionCue':'TEE-002'}
            if args.standalone:assert hashlib.sha256(args.standalone.read_bytes()).hexdigest()==build_hash,'Standalone changed during the route'
            results={
                'build':args.standalone.name if args.standalone else 'source HTTP', 'putting':args.putting, 'courseDay':'2026-12-03',
                'standaloneSha256':build_hash,
                'browser':browser.version,'renderer':'Tee and stroke outcomes sampled; live HUD throughout' if sample_art else 'Full course frames','method':method,
                'voiceSettings':settings,
                'shots':route,'scoreboard':scoreboard,'receipt':receipt,'career':profile,'voice':events,'pageErrors':errors}
            args.output.parent.mkdir(parents=True,exist_ok=True)
            args.output.write_text(json.dumps(results,indent=2,ensure_ascii=False)+'\n')
            for result,expected in zip(route,[('FAIRWAY','143 m'),('GREEN','3.8 m'),('GREEN','0.0 m')]):
                assert (result['after']['lie'],result['after']['distance'])==expected,result
            assert '7 Iron' in route[1]['address']['club'],route[1]
            assert scoreboard['standings']==BOARDS[args.putting] and scoreboard['score']=='Birdie' and '3 strokes' in scoreboard['card'],scoreboard
            assert scoreboard['payout']=='+85 BP  ·  +47 Seed Money',scoreboard
            assert (profile['bp'],profile['seedMoney'],profile['holes'],profile['receipts'],profile['recordedStrokes'])==(85,47,1,1,3),profile
            assert [receipt[k] for k in ['baseBP','baseSeed','bonusBP','bonusSeed']]==[85,47,0,0],receipt
            starts=[e for e in events if e['event']=='start' and e['id']]
            ends={e['id'] for e in events if e['event']=='end'}
            assert len(starts)>=3 and any(e['hud']['stroke']=='Stroke 2' for e in starts),starts
            assert not any(e['id']=='CLB-021' for e in starts),starts
            for e in starts:
                if e['id'].startswith('CRD-') or e['id'] in {'CLB-022','CLB-025','GRN-013','GRN-014','GRN-018'}:
                    assert e['hud']['shown'] and e['hud']['score']=='Birdie',e
                if e['id']=='CLB-022':assert e['hud']['standings']==BOARDS[args.putting],e
                if e['id']=='CLB-025':assert e['hud']['payout']==scoreboard['payout'],e
                assert e['hud']['phase'] not in ('Set power','Shape flight','Tap for topspin'),e
            assert ends & {'CRD-004','CRD-005','CRD-006','CRD-013','GRN-013','GRN-014','GRN-018'},ends
            assert 'CLB-022' in ends,ends
            assert not errors,errors
            print('Verified',results['build'],scoreboard,'completed',sorted(ends),'->',args.output)
            browser.close()
    finally:
        if server:server.shutdown()


if __name__=='__main__':
    main()
