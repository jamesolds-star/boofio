"""Verify real Web Audio decoding, loop joins, scene changes and Ash ducking in Chromium."""
import argparse
import functools
import hashlib
import io
import json
import math
import struct
import threading
import wave
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
HTML=b'''<button id="gesture">Begin</button><button id="voice">Hear Ash</button><button id="stop">Interrupt Ash</button>
<button aria-pressed="true" id="sound">Sound</button><dialog id="pause-layer"></dialog><div hidden id="bud-club"></div><div hidden id="round-result"></div>
<div id="rival-replay-overlay" hidden></div><span id="rival-replay-club">Driver</span><span id="lie">TEE</span>
<script type="module">
import '/estate/music/install.mjs'
import {createAshVoice} from '/richmond/src/ash/voice.mjs'
import {TRACKS} from '/estate/music/score.mjs'
const q=id=>document.getElementById(id)
const voice=createAshVoice({recordings:{'TEE-002':'assets/ash/fixture.wav'},bindSettings:false})
voice.setMode('recorded')
window.lane=[];document.addEventListener('ppg:ash-voice',e=>lane.push(e.detail.audible))
q('voice').onclick=()=>{window.finished=null;voice.play({id:'TEE-002',text:'Fixture.'}).then(v=>window.finished=v)}
q('stop').onclick=()=>voice.stop()
window.route=name=>{
 q('rival-replay-overlay').hidden=true;q('round-result').hidden=true;q('pause-layer').removeAttribute('open')
 if(name==='menu')q('pause-layer').setAttribute('open','')
 else if(name==='replay'){q('rival-replay-club').textContent='Putter';q('rival-replay-overlay').hidden=false}
 else q('lie').textContent=name==='green'?'GREEN':'FAIRWAY'
}
window.inspectLoops=async()=>{
 const ans={}
 for(const [name,track] of Object.entries(TRACKS)){
   const sr=32000,n=Math.floor(sr*.52),ctx=new OfflineAudioContext(2,n,sr)
   const src=ctx.createBufferSource(),bytes=await(await fetch('/estate/music/'+track.file)).arrayBuffer()
   src.buffer=await ctx.decodeAudioData(bytes)
   const end=Math.min(src.buffer.duration,track.seconds),offset=end-.25
   src.loop=true;src.loopEnd=end;src.connect(ctx.destination);src.start(0,offset)
   const data=(await ctx.startRendering()).getChannelData(0),edge=Math.round(.25*sr)
   const rms=(a,b)=>Math.sqrt(data.slice(a,b).reduce((t,x)=>t+x*x,0)/(b-a))
   const peakSlope=Math.max(...data.slice(edge-256,edge+256).map((v,i,a)=>i?Math.abs(v-a[i-1]):0))
   ans[name]={decodedSeconds:src.buffer.duration,loopEnd:end,joinDelta:Math.abs(data[edge]-data[edge-1]),
     localMaxStep:peakSlope,beforeRms:rms(edge-960,edge),afterRms:rms(edge,edge+960)}
 }
 return ans
}
window.ready=true
</script>'''
METER="""(() => {
  const Engine=window.AudioContext;window.contexts=[];
  window.AudioContext=class extends Engine{
    constructor(opts){super(opts);this.music=opts?.sampleRate===32000;if(this.music)window.contexts.push(this);this.taps=[];this.sources=[]}
    createGain(){
      const g=super.createGain();if(!this.music)return g;const tap=this.createAnalyser();tap.fftSize=1024;g.connect(tap);this.taps.push(tap);return g;
    }
    createBufferSource(){const s=super.createBufferSource();if(this.music)this.sources.push(s);return s}
  };
  window.readLevel=()=>{
    const ctx=contexts[0];if(!ctx||ctx.taps.length<3)return {rms:0};
    const meters=ctx.taps.slice(0,3).map(t=>{const a=new Float32Array(t.fftSize);t.getFloatTimeDomainData(a);return Math.sqrt(a.reduce((sum,v)=>sum+v*v,0)/a.length)});
    return {rms:meters[2],ratio:meters[0]?meters[1]/meters[0]:0,ctx:ctx.state,
      trackEnd:ctx.sources.at(-1)?.loopEnd??0,bed:meters[0]};
  };
})();"""


def wav():
    buff=io.BytesIO()
    with wave.open(buff,'wb') as w:
        w.setparams((1,2,22050,0,'NONE',''))
        w.writeframes(b''.join(struct.pack('<h',round(2300*math.sin(2*math.pi*303*i/22050))) for i in range(44100)))
    return buff.getvalue()



def check_standalone(browser,path):
    sha=hashlib.sha256(path.read_bytes()).hexdigest()
    page=browser.new_page(viewport={'width':780,'height':490},device_scale_factor=.55)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    # A local file and its blobs remain available, with every external network request blocked.
    page.route('https://**/*',lambda route:route.abort())
    page.route('http://**/*',lambda route:route.abort())
    # Keep the software 3D renderer light while sampling actual wall-clock Web Audio.
    # The public game inputs, score mix, PCM timers and media elements run normally.
    page.add_init_script(METER+"\nwindow.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),100);window.cancelAnimationFrame=clearTimeout;")
    page.goto(path.resolve().as_uri())
    page.wait_for_function("document.getElementById('course')?.dataset.actor && !document.getElementById('swing').disabled",timeout=60000)
    page.keyboard.press('Shift')
    page.wait_for_function('Math.abs(readLevel().trackEnd-88)<.01 && readLevel().rms>.0005')
    tee=page.evaluate('readLevel()')
    page.keyboard.press('Escape')
    page.wait_for_function("document.getElementById('pause-layer').open && Math.abs(readLevel().trackEnd-60)<.01")
    page.click('#open-bud-club')
    page.wait_for_function("!document.getElementById('bud-club').hidden")
    clubhouse=page.evaluate('readLevel()')
    page.locator('#bud-club [data-key=tab-bag]').wait_for()
    page.click('#bud-club [data-key=back]');page.wait_for_function("document.getElementById('bud-club').hidden")
    page.click('details:has(>#ash-voice-status) > summary')
    page.click('#estate-music-credits>summary')
    links=page.locator('#estate-music-credits a').evaluate_all('els=>els.map(e=>e.href)')
    assert len(links)==6 and 'https://creativecommons.org/licenses/by/4.0/' in links,links
    page.locator('#estate-music-volume').focus();page.keyboard.press('Home')
    page.wait_for_function("document.getElementById('estate-music-volume').value==='0' && readLevel().rms<.00001")
    page.keyboard.press('End');page.wait_for_function("document.getElementById('estate-music-volume').value==='100' && readLevel().rms>.0003")
    page.click('#sound');page.wait_for_function("document.getElementById('sound').getAttribute('aria-pressed')==='false' && readLevel().rms<.00001")
    page.click('#sound');page.wait_for_function("document.getElementById('sound').getAttribute('aria-pressed')==='true' && readLevel().rms>.0003")
    page.click('#resume')
    page.wait_for_function("!document.getElementById('pause-layer').open && Math.abs(readLevel().trackEnd-88)<.01 && readLevel().rms>.0003")
    resumed=page.evaluate('readLevel()');page.close();assert not errors,errors
    assert hashlib.sha256(path.read_bytes()).hexdigest()==sha,'Standalone was replaced during playback verification'
    return {'file':path.name,'sha256':sha,'tee':tee,'clubhouse':clubhouse,
      'resumed':resumed,'settingsVolumeAndMasterMuteVerified':True,'creditLinks':links,
      'externalHttpRequestsBlocked':True,'renderFrameCapForAudioCheck':10,'pageErrors':errors}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium')
    parser.add_argument('--standalone',type=Path,help='Also exercise the full packaged local HTML, offline')
    parser.add_argument('--output',type=Path,default=ROOT/'evidence/estate-music-browser.json')
    args=parser.parse_args()
    fixture=wav()
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self,*args):pass
        def do_GET(self):
            if self.path not in ['/proof','/richmond/assets/ash/fixture.wav']:return super().do_GET()
            data,kind=(HTML,'text/html') if self.path=='/proof' else (fixture,'audio/wav')
            self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(data)))
            self.end_headers();self.wfile.write(data)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            flags=['--no-sandbox','--no-zygote','--disable-dev-shm-usage','--autoplay-policy=user-gesture-required',
                   '--enable-unsafe-swiftshader','--use-angle=swiftshader']
            b=pw.chromium.launch(executable_path=args.chromium,args=flags)
            page=b.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.add_init_script(METER)
            page.goto(f'http://127.0.0.1:{server.server_port}/proof')
            page.wait_for_function('window.ready')
            assert page.evaluate('contexts.length==0')
            page.click('#gesture')
            page.wait_for_function('readLevel().rms>.001')
            def read():return page.evaluate('readLevel()')
            measurements={'fairway':read()}
            assert abs(measurements['fairway']['trackEnd']-88)<.005
            page.evaluate("route('menu')");page.wait_for_function('Math.abs(readLevel().trackEnd-60)<.01')
            page.wait_for_timeout(1200);measurements['menu']=read()
            page.click('#voice');page.wait_for_function('lane[0]===true && readLevel().ratio<.28')
            measurements['whileVoicePlays']=read()
            page.wait_for_function('window.finished===true && readLevel().ratio>.96')
            measurements['afterNaturalEnd']=read()
            page.click('#voice');page.wait_for_function('lane.length===3 && readLevel().ratio<.28')
            page.click('#stop');page.wait_for_function('window.finished===false && readLevel().ratio>.96')
            measurements['afterAbortedVoice']=read()
            page.evaluate("route('green')");page.wait_for_function('Math.abs(readLevel().trackEnd-44.1199)<.005')
            page.wait_for_timeout(1200);measurements['green']=read()
            page.evaluate("route('replay')");page.wait_for_timeout(300);measurements['replay']=read()
            page.evaluate("document.getElementById('sound').setAttribute('aria-pressed','false')")
            page.wait_for_function('readLevel().rms<.00001');measurements['muted']=read()
            page.evaluate("document.getElementById('sound').setAttribute('aria-pressed','true')")
            page.wait_for_function('readLevel().rms>.0003');measurements['unmuted']=read()
            loops=page.evaluate('inspectLoops()')
            for name,data in loops.items():
                assert data['beforeRms']>.0008 and data['afterRms']>.0008,(name,data)
                assert data['joinDelta']<.08 and data['joinDelta']<=data['localMaxStep']+.001,(name,data)
            assert page.evaluate('lane')==[True,False,True,False]
            assert not errors,errors
            proof={'browser':b.version,'method':'Decoded all three shipped MP3s in real browser audio contexts and rendered each across its wrap in OfflineAudioContext. Analyser taps compared the course bed before and after voice gain. A two-second local WAV fixture drove the actual HTMLMediaElement Ash adapter. The fixture is not distributed with the game.','measurements':measurements,'loops':loops,'pageErrors':errors}
            page.close()
            if args.standalone:
                # Release the offline PCM render contexts before loading the full 3D course.
                b.close();b=pw.chromium.launch(executable_path=args.chromium,args=flags)
                proof['standalone']=check_standalone(b,args.standalone)
            args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(proof,indent=2)+'\n')
            print(json.dumps(proof,indent=2));b.close()
    finally:server.shutdown()


if __name__=='__main__':
    main()
