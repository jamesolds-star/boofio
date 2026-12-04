"""Exercise the production WebGL skin renderer with the old and fitted golfer."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import argparse,base64,hashlib,json,threading
from playwright.sync_api import sync_playwright
import numpy as np
from PIL import Image
from io import BytesIO

ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--chromium',required=True)
p.add_argument('--actor',type=Path,default=ROOT/'characters/boofie-estate/Boofie_Estate_Golfer.glb')
p.add_argument('--out',type=Path,required=True)
args=p.parse_args()
class Serve(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=ROOT,**kw)
    def log_message(self,*_):pass
    def translate_path(self,path):
        if path=='/test-actor.glb':return str(args.actor.resolve())
        return super().translate_path(path)
server=ThreadingHTTPServer(('127.0.0.1',0),Serve)
threading.Thread(target=server.serve_forever,daemon=True).start()
args.out.mkdir(parents=True,exist_ok=True)
try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=str(Path(args.chromium).resolve()),args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=b.new_page()
    page.goto(f'http://127.0.0.1:{server.server_port}/animation/skeleton.json')
    result=page.evaluate("""async ()=>{
      const [{loadGolfActor},{cameraMatrix},{createSwingSampler}]=await Promise.all([
        import('/viewer/skinned-glb.mjs'),import('/viewer/practice-ground.mjs'),import('/animation/boofio-swing.mjs')])
      const [skeleton,catalogue]=await Promise.all(['/animation/skeleton.json','/animation/clubs/catalogue.json'].map(url=>fetch(url).then(r=>r.json())))
      const pose=createSwingSampler(skeleton,catalogue)('driver',0)
      const cv=document.createElement('canvas')
      cv.width=512;cv.height=512
      const gl=cv.getContext('webgl2',{preserveDrawingBuffer:true,antialias:true})
      gl.enable(gl.DEPTH_TEST)
      const actor=await loadGolfActor(gl,'/test-actor.glb','/animation/clubs/driver_seed.glb')
      const eye=[-.76,1.42,2.04],{vp}=cameraMatrix(eye,[-.035,1.125,.245],1,23)
      const draws=[]
      function draw(time,wardrobe){
        gl.viewport(0,0,512,512);gl.clearColor(.14,.19,.18,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
        actor.draw({vp,eye,joints:pose.joints,club:pose.club,wardrobe,detailState:{clip:'Idle',time}})
        gl.finish()
        const code=gl.getError()
        if(code!==gl.NO_ERROR)throw Error('WebGL '+code)
        draws.push({...actor.diagnostics})
        return cv.toDataURL('image/png').split(',')[1]
      }
      const open=draw(0),closed=draw(2.70)
      draw(2.70)
      await actor.setPlayer('/characters/boofio/Boofio_Skinned.glb')
      draw(0)
      await actor.setPlayer('/test-actor.glb')
      const restored=draw(0)
      // A diagnostic swatch exposes leaked eyeball pixels independent of their
      // original painted colour or the colour of the fitted facial skin.
      const swatch={eyes:[.005,1,.005,1]}
      const visibleOpen=draw(0,swatch),visibleClosed=draw(2.70,swatch)
      actor.dispose()
      return {draws,open,closed,restored,visibleOpen,visibleClosed}
    }""")
    b.close()
finally:server.shutdown()
draws=result['draws']
assert [d['joints'] for d in draws[:5]]==[115,115,115,66,115],draws
assert [d['poseUploads'] for d in draws[:5]]==[1,2,2,3,4],draws
def pixels(label):
    data=base64.b64decode(result[label]);im=Image.open(BytesIO(data)).convert('RGB')
    if label in ('open','closed'):im.save(args.out/(label+'.png'))
    return np.array(im).astype(np.int16)
opened=pixels('open');closed=pixels('closed');restored=pixels('restored')
assert np.array_equal(opened,restored),'Rerender after switching back must match'
diff=np.abs(closed-opened).max(2)
changed=int((diff>15).sum())
assert changed>240,f'Blink affected only {changed} pixels in the portrait'
open_area=int((np.abs(opened-pixels('visibleOpen')).max(2)>24).sum())
closed_area=int((np.abs(closed-pixels('visibleClosed')).max(2)>24).sum())
assert open_area>100 and closed_area/open_area<.09,('Visible globe at peak closure',open_area,closed_area)
report={'exposedGlobePixelsOpen':open_area,'exposedGlobePixelsClosed':closed_area,'inputSHA256':hashlib.sha256(args.actor.read_bytes()).hexdigest(),'draws':draws,'changedPortraitPixelsAtBlink':changed,'size':[512,512],'identicalAfterWardrobeSwap':True,'webglErrors':0}
(args.out/'gpu-check.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
