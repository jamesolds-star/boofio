from playwright.sync_api import sync_playwright
import json
from pathlib import Path
import argparse
parser=argparse.ArgumentParser(description='Optional live Richmond course input test')
parser.add_argument('--chromium',help='Installed Chromium executable path')
args=parser.parse_args()
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
base=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(base)))
Thread(target=server.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{server.server_port}/richmond/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':640,'height':432},device_scale_factor=1)
 errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)))
 page.add_init_script("""const pad={id:'Synthetic Powerwave live integration test',mapping:'',index:0,connected:true,buttons:Array.from({length:16},()=>({value:0,pressed:false})),axes:[0,0,0,0]};
 window.testPad=pad;Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
 const device=JSON.stringify([pad.id,'',16,4]), bindings={};
 for(const [key,index] of Object.entries({A:3,B:0,X:1,Y:2,R:5,ZL:6,ZR:7,Plus:9,Up:12,Down:13,Left:14,Right:15}))bindings[key]={kind:'button',index};
 ['LX','LY','RX','RY'].forEach((key,index)=>bindings[key]={kind:'stick',index,rest:0,end:1});
 localStorage.setItem('ppg.powerwave.profile.v1/'+device,JSON.stringify({version:1,device,layout:'calibrated',deadzone:.16,bindings}));
 """)
 page.goto(URL,timeout=60000);page.bring_to_front();page.wait_for_function("!document.getElementById('open-bud-club').disabled",timeout=45000)
 def wait(n=3):page.evaluate('n=>new Promise(resolve=>{const tick=()=>--n<=0?resolve():requestAnimationFrame(tick);requestAnimationFrame(tick)})',n)
 def edge(i,on):page.evaluate('([i,v])=>{testPad.buttons[i]={pressed:v,value:v?1:0}}',[i,on]);wait()
 def tap(i):edge(i,True);edge(i,False)
 def ok(expr):page.wait_for_function(expr,timeout=10000)
 wait()
 tap(9);ok("document.querySelector('#pause-layer').open && document.activeElement.id==='resume'")
 tap(13);ok("document.activeElement.id==='open-bud-club'")
 tap(3);ok("!document.querySelector('#bud-club').hidden && document.activeElement.dataset.key?.startsWith('tab-')")
 first=page.evaluate("document.activeElement.dataset.key")
 tap(13);assert page.evaluate("document.activeElement.dataset.key")!=first
 edge(0,True)
 ok("document.querySelector('#bud-club').hidden && document.querySelector('#pause-layer').open")
 wait(5);assert page.evaluate("document.querySelector('#pause-layer').open")
 edge(0,False);tap(0);ok("!document.querySelector('#pause-layer').open")
 # A on raw index 3 now enters normal play, never overhead.
 page.wait_for_function("!document.querySelector('#swing').disabled",timeout=50000)
 edge(3,True);ok("document.querySelector('#swing').dataset.label==='Set power'")
 edge(3,False)
 ok("parseFloat(document.querySelector('#meter-number').textContent)>=26")
 tap(0)
 ok("document.querySelector('#spin').value==='backspin'")
 ok("!document.querySelector('#shot-distance').hidden && parseFloat(document.querySelector('#shot-distance').textContent)>0")
 distance=page.locator('#shot-distance').inner_text()
 page.keyboard.press('p');ok("document.querySelector('#pause-layer').open && document.activeElement.id==='resume'")
 page.keyboard.press('ArrowDown');ok("document.activeElement.id==='open-bud-club'")
 page.keyboard.press('Enter');ok("!document.querySelector('#bud-club').hidden && document.activeElement.dataset.key?.startsWith('tab-')")
 page.keyboard.press('Escape');ok("document.querySelector('#bud-club').hidden && document.querySelector('#pause-layer').open")
 page.keyboard.press('Escape');ok("!document.querySelector('#pause-layer').open")
 assert not errs,errs
 result={'browser':b.version,'viewport':[640,432],'source':'non-standard synthetic Gamepad, A bound to raw index 3 on real Richmond course','checks':['Plus opens pause','D-pad Down selects Bud Club','remapped A opens Bud Club','D-pad navigates the actual clubhouse','held B closes career once and leaves pause open','release then B resumes game','remapped A starts the actual shot meter','B locks backspin and launches a shot with a positive flight distance','Keyboard P, Down, Enter and Escape navigate the real pause and clubhouse, then resume the round'],'sampledFlightHUD':distance,'pageErrors':errs}
 print(json.dumps(result,indent=2))
 (base/'controller/richmond-controller-verification.json').write_text(json.dumps(result,indent=2)+'\n')
 b.close()
