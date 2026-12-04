from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
import argparse, threading, json, statistics
root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description='Compare WebGL upload sizes with an archived, standalone Richmond game.')
parser.add_argument('baseline', type=Path, help='Path to the earlier self-contained HTML file')
parser.add_argument('--chromium', help='Use an installed Chromium executable')
parser.add_argument('--output', type=Path, required=True, help='Save the measured comparison JSON here')
args = parser.parse_args()
base = args.baseline.resolve()
if not base.is_file():
 parser.error('The baseline HTML file could not be found.')
class H(SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path!='/baseline.html':return super().do_GET()
  b=base.read_bytes();self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b)
 def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory=str(root)));threading.Thread(target=srv.serve_forever,daemon=True).start()
js="""(()=>{
let clock=10000,pending=[],batch;performance.now=()=>clock;window.requestAnimationFrame=f=>{pending.push(f);return pending.length};
const proto=WebGL2RenderingContext.prototype;
for(const name of ['bufferData','bufferSubData','texSubImage2D']){
 const fn=proto[name];proto[name]=function(...a){if(batch){
 if(name==='bufferData' && [this.DYNAMIC_DRAW,this.STREAM_DRAW].includes(a[2]))batch.buffer.push(a[1]?.byteLength??a[1]??0);
 if(name==='bufferSubData')batch.buffer.push(a[2]?.byteLength||0);
 if(name==='texSubImage2D' && a.length>=9 && ArrayBuffer.isView(a[8]))batch.texture.push(a[8].byteLength)
 }return fn.apply(this,a)}
}
window.tick=(ms)=>{clock=ms;batch={buffer:[],texture:[]};const callbacks=pending;pending=[];for(const f of callbacks)f(clock);const r=batch;batch=null;return r};
})()"""
def stats(arr):
 def m(key):return round(statistics.median(sum(a[key]) for a in arr))
 return {'samples':len(arr),'median_dynamic_geometry_bytes_per_frame':m('buffer'),'maximum_single_dynamic_geometry_upload_bytes':max((max(a['buffer'],default=0) for a in arr),default=0),'median_typed_texture_update_bytes_per_frame':m('texture'),'frames_with_palette_updates':sum(bool(a['texture']) for a in arr),'samples_detail':arr}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'],headless=True)
 res={}
 for label,url in [('archived_Richmond_HUD','baseline.html'),('Boofio_playtest','richmond/')]:
  page=b.new_page(viewport={'width':960,'height':540});page.add_init_script(js)
  page.route('**/api.open-meteo.com/**',lambda r:r.abort());page.goto(f'http://127.0.0.1:{srv.server_port}/'+url,wait_until='load',timeout=90000)
  page.evaluate("()=>{const el=document.querySelector('#conditions');el.value='dry';el.dispatchEvent(new Event('change'));}")
  for k in range(300):
   page.evaluate('tick(10000)');page.wait_for_timeout(50)
   if page.locator('#swing').is_enabled():break
  assert page.locator('#swing').is_enabled(),label
  if label.startswith('Boofio'):assert page.locator('#course').get_attribute('data-actor')=='Boofio'
  def samples(start,n):return [page.evaluate('t=>tick(t)',start+i*1000/60) for i in range(n)]
  def tap():page.keyboard.press('Space')
  samples(10000,3);tap(); charging=samples(10060,25)
  page.evaluate('tick(11220)');tap();shaping=samples(12220,25)
  swing=samples(12960,24);flight=samples(15620,25)
  res[label]={k:stats(v) for k,v in [('charging',charging),('late_shaping',shaping),('swing_and_followthrough',swing),('flight_after_takeover',flight)]};page.close()
 version=b.version
 b.close()
result={'method':f'Chromium {version}, 960×540, software GPU, WebGL2 API instrumentation. Same dry Richmond tee and button sequence, manually stepped 60 Hz game clock. Bytes count dynamic vertex/index updates and typed texture sub-image calls. These are transfer sizes, not hardware frame-rate measurements. Baseline is the HTML file supplied by the caller.', 'builds':res}
args.output.write_text(json.dumps(result,indent=2)+'\n')
for k,v in res.items():print(k,{phase:(row['median_dynamic_geometry_bytes_per_frame'],row['maximum_single_dynamic_geometry_upload_bytes'],row['median_typed_texture_update_bytes_per_frame']) for phase,row in v.items()})
