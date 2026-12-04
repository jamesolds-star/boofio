from playwright.sync_api import sync_playwright
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
parser=argparse.ArgumentParser(description='Optional browser checks with synthetic snapshots')
parser.add_argument('--chromium',help='Installed Chromium executable path. Omit to use the browser already installed for Playwright.')
args=parser.parse_args()
import json
app=Path(__file__).resolve().parent;evidence=[]
with sync_playwright() as pw,TemporaryDirectory() as tmp:
 b=pw.chromium.launch(executable_path=args.chromium,args=['--no-sandbox'])
 print('Chromium',b.version)
 ctx=b.new_context(accept_downloads=True,viewport={'width':1100,'height':850})
 errors=[];page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto((app/'index.html').as_uri());page.wait_for_timeout(90)
 assert page.locator('#calibrate').is_disabled()
 assert page.title()=='Controller check · Putt Putt Give'
 assert len(page.locator('.key').all())==12
 evidence.append('No-device page opened from file:// and showed the pairing prompt')
 page.add_init_script("""window.fixture={id:'Synthetic Switch layout for browser QA',mapping:'standard',index:0,connected:true,buttons:Array.from({length:17},()=>({value:0,pressed:false})),axes:[0,0,0,0]}; Object.defineProperty(navigator,'getGamepads',{value:()=>window.fixture.connected?[window.fixture]:[]});""")
 page.clock.install();page.reload();page.bring_to_front();page.clock.run_for(150);assert page.locator('#calibrate').is_enabled(),page.locator('body').inner_text()
 page.locator('#calibrate').click();page.clock.run_for(550)
 Q=page.locator('#instruction');assert 'hold A' in Q.inner_text(),Q.inner_text()
 def press(i,v):page.evaluate('([i,v])=>{fixture.buttons[i]={pressed:v,value:v?1:0}}',[i,v])
 for i in [1,0,3,2,5,6,7,9,12,13,14,15]:
  press(i,True);page.clock.run_for(165);press(i,False);page.clock.run_for(175)
 for i in [0,1,2,3]:
  page.evaluate('(i)=>fixture.axes[i]=1',i);page.clock.run_for(165);page.evaluate('(i)=>fixture.axes[i]=0',i);page.clock.run_for(175)
 assert 'Calibration saved' in page.locator('#status').inner_text(),page.locator('body').inner_text()
 assert 'Custom button mapping' in page.locator('#layout').inner_text()
 evidence.append('Calibrated all 12 buttons and four stick directions through the browser wizard')
 with page.expect_download() as d:page.locator('#profile').click()
 profile=json.loads(Path(d.value.path()).read_text());assert profile['bindings']['A']['index']==1
 page.locator('#practice').click();page.clock.run_for(50)
 def tap(i,wait=40):
  press(i,True);page.clock.run_for(wait);press(i,False);page.clock.run_for(40)
 tap(1);tap(1);tap(1)
 assert 'Shape the shot' in Q.inner_text(),Q.inner_text()
 page.evaluate('fixture.axes[2]=.9');page.clock.run_for(40);page.evaluate('fixture.axes[2]=0');page.clock.run_for(40)
 tap(0,410);tap(1);tap(0);tap(0);tap(3);tap(5);tap(2);tap(1);tap(1);tap(9)
 assert 'All 12' in page.locator('#status').inner_text(),page.locator('body').inner_text()
 with page.expect_download() as d:page.locator('#report').click()
 report=json.loads(Path(d.value.path()).read_text());assert len(report['rehearsals'][0]['steps'])==12 and report['calibrationCompletedHere']
 evidence.append('Completed all 12 rehearsal steps from synthetic browser inputs and downloaded a JSON report')
 page.reload();page.clock.run_for(65);assert 'Custom' in page.locator('#layout').inner_text()
 evidence.append('Confirmed local calibration reuse on reload')
 page.locator('#importFile').set_input_files({'name':'profile.json','mimeType':'application/json','buffer':json.dumps(profile).encode()})
 page.clock.run_for(65);assert 'Profile loaded' in page.locator('#status').inner_text()
 bad={**profile,'device':'unrelated'}
 page.locator('#importFile').set_input_files({'name':'invalid.json','mimeType':'application/json','buffer':json.dumps(bad).encode()})
 page.clock.run_for(65);assert 'different device' in page.locator('#status').inner_text()
 evidence.append('Round-tripped the exported profile and rejected a mismatched device profile')
 page.evaluate('fixture.connected=false');page.clock.run_for(120);assert page.locator('#practice').is_disabled()
 page.evaluate('fixture.connected=true;fixture.buttons[1]={value:1,pressed:true}');page.clock.run_for(120)
 assert page.locator('.key.down').count()==0
 press(1,False);page.clock.run_for(80);press(1,True);page.clock.run_for(80)
 assert page.locator('.key.down').inner_text()=='A'
 evidence.append('Pre-held A suppressed on reconnect, then accepted after release and repress')
 assert not errors,errors
 print(json.dumps(evidence,indent=2))
 (app/'verification.json').write_text(json.dumps({'browser':'Chromium '+b.version+' on Linux','input_source':'Scripted Gamepad snapshots injected by a browser test','automated_node_tests':11,'browser_checks':evidence,'javascript_page_errors':errors,'physical_powerwave_tested':False,'mac_bluetooth_tested':False},indent=2)+'\n')
 b.close()
