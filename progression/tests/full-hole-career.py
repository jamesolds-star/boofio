"""Play the normal Richmond controls, purchase the first wearable and verify the actual reload."""
import argparse, base64, functools, json, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

class Silent(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

INIT="""(()=>{
 const callbacks=[], native=requestAnimationFrame.bind(window);
 let clock=10000;
 performance.now=()=>clock;
 window.requestAnimationFrame=fn=>{callbacks.push(fn);return callbacks.length;};
 window.qaClock={now:()=>clock,tick(next){clock=next;const batch=callbacks.splice(0);for(const fn of batch)fn(next);},native};
})();"""
ROUTE=[(0,.4,.86355,11.37),(2,2,.91767,9.69),(4,-29.5,.51788,2.546)]

def main():
    opts=argparse.ArgumentParser();opts.add_argument('--chromium');opts.add_argument('--html',type=Path,help='Exercise the standalone local HTML, including the Cup worker and its portraits');opts.add_argument('--output',type=Path,required=True);args=opts.parse_args()
    root=Path(__file__).resolve().parents[2];server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=root))
    server.daemon_threads=True;threading.Thread(target=server.serve_forever,daemon=True).start()
    url=args.html.resolve().as_uri() if args.html else f'http://127.0.0.1:{server.server_port}/richmond/';args.output.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=['--no-sandbox','--no-zygote','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox'])
        ctx=browser.new_context(viewport={'width':960,'height':560})
        page=ctx.new_page();page.add_init_script(INIT)
        errs=[]
        page.on('pageerror',lambda e:errs.append(str(e)))
        page.on('console',lambda msg:print('error',msg.text[:250],flush=True) if msg.type=='error' else None)
        page.on('response',lambda res: print('http',res.status,res.url,flush=True) if res.status>=400 else None)
        session=ctx.new_cdp_session(page)
        def pic(name):
            data=session.send('Page.captureScreenshot',{'format':'jpeg','quality':93,'fromSurface':True,'captureBeyondViewport':False})
            (args.output/(name+'.jpg')).write_bytes(base64.b64decode(data['data']))
        def check(js,sec=25):
            deadline=time.monotonic()+sec
            while time.monotonic()<deadline:
                if page.evaluate(js):return
                page.evaluate("qaClock.tick(qaClock.now()+16)");page.wait_for_timeout(45)
            raise AssertionError('Failed '+js+' -- '+str(page.locator('#fallback').text_content())+' -- '+str(errs))
        def click(sel):
            rect=page.locator(sel).evaluate("""el=>{el.scrollIntoView({block:'nearest'});const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
                const top=document.elementFromPoint(x,y);if(!top||!el.contains(top)) throw Error('Obstructed '+el.id+' by '+top?.outerHTML?.slice(0,140));return [x,y];}""")
            page.mouse.click(*rect)
        def wallet():
            if args.html:
                return page.evaluate("""()=>new Promise((res,rej)=>{
                  const opening=indexedDB.open('putt-putt-give-career',1);
                  opening.onerror=()=>rej(opening.error);
                  opening.onsuccess=()=>{const db=opening.result, tx=db.transaction('profiles','readonly');
                    const req=tx.objectStore('profiles').get('boofio');
                    req.onsuccess=()=>res(req.result??{seedMoney:0});req.onerror=()=>rej(req.error);tx.oncomplete=()=>db.close();};
                })""")
            return page.evaluate("""async()=>{const mod=await import('../progression/storage.mjs'),db=await mod.openCareer();try{return await db.profile();}finally{db.close()}}""")
        def advance(ms):
            page.evaluate("""delta=>{const q=qaClock,end=q.now()+delta;while(q.now()+125<end)q.tick(q.now()+125);q.tick(end);}""",ms)
        def key():
            page.keyboard.press('Space')
        def hud():
            return page.evaluate("""()=>{const text=id=>document.getElementById(id).textContent;
                return {actor:course.dataset.actor,kit:course.dataset.kit,club:course.dataset.equipment,stroke:text('hud-stroke'),lie:text('lie'),notification:text('notification')};}""")
        try:
            page.goto(url,wait_until='load',timeout=60000);check("document.querySelector('#course').dataset.actor==='Boofio'",60)
            check("document.querySelector('#swing').disabled===false")
            if args.html:
                page.keyboard.press('Escape');click('#play-cup')
                check("document.querySelector('#cup-status').textContent.includes('scorecards are ready')",60)
                check("document.querySelector('#swing').disabled===false")
            assert wallet()['seedMoney']==0
            events=[hud()];print('start',events,flush=True);advance(420)
            for i,(club,angle,power,elapsed) in enumerate(ROUTE):
                page.evaluate("""([club,angle])=>{const c=document.querySelector('#club'),a=document.querySelector('#aim');c.value=club;c.dispatchEvent(new Event('change',{bubbles:true}));a.value=angle;a.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#course').focus();}""",[club,angle])
                advance(400);key();advance(1520*power);key()
                advance(950 if i==2 else 500+1500*power+250)
                advance(elapsed*1000+2000)
                events.append(hud());print('stroke',i+1,events[-1],flush=True)
            check("document.querySelector('#score-name').textContent==='Birdie'")
            check("document.querySelector('#round-payout').textContent.includes('47 Seed Money')")
            payout=page.locator('#round-payout').text_content();card=page.locator('#score-line').text_content()
            afterRound=wallet();assert afterRound['holes']==1 and afterRound['bp']==85 and afterRound['seedMoney']==47
            field=[]
            if args.html:
                check("document.querySelectorAll('#cup-board img').length===4 && [...document.querySelectorAll('#cup-board img')].every(img=>img.complete && img.naturalWidth>0)")
                field=page.locator('#cup-board > div').all_inner_texts()
            pic('career-earned-birdie')
            click('#score-clubhouse');check("!document.querySelector('#bud-club').hidden && !!document.querySelector('[data-key=tab-wardrobe]')")
            click('[data-key=tab-wardrobe]');click('[data-key=item-founding-buds]')
            check("document.querySelector('[data-key=item-founding-buds]').textContent==='Equip'")
            click('[data-key=item-founding-buds]')
            check("document.querySelector('[data-key=item-founding-buds]').textContent==='Remove'")
            purchased=wallet();assert purchased['seedMoney']==17 and purchased['worn']['hat']=='founding-buds'
            pic('career-purchased-cap')
            click('[data-key=back]');check("document.querySelector('#bud-club').hidden")
            click('#resume');check("document.querySelector('#pause-layer').hidden");click('#score-replay')
            check("document.querySelector('#course').dataset.kit==='founding_buds.glb'",50)
            check("document.querySelector('#course').dataset.equipment==='driver_seed'")
            tee=hud();assert tee['stroke']=='Stroke 1';pic('career-equipped-next-tee')
            page.reload(wait_until='load');check("document.querySelector('#course').dataset.kit==='founding_buds.glb'",60)
            persist=wallet();assert persist==purchased and hud()['actor']=='Boofio'
            assert not errs,errs
            result={'browser':browser.version,'viewport':'960×560','input':'Actual Space keypresses, DOM club/aim change events, pointer clicks. Only rAF timing was controlled. Fresh browser profile, no state seeded.','route':events,'card':card,'payout':payout,'earned':{'bp':afterRound['bp'],'seedMoney':afterRound['seedMoney']},'purchased':{'bp':purchased['bp'],'seedMoney':purchased['seedMoney'],'item':purchased['worn']['hat']},'followingTee':tee,'afterReload':{'kit':hud()['kit'],'bp':persist['bp'],'seedMoney':persist['seedMoney'],'holes':persist['holes']},'pageErrors':errs}
            if args.html:
                result['method']='Downloaded Quickplay opened via file URL, with all four Cup portraits verified'
                result['field']=field
            (args.output/'full-hole-career.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n');print(json.dumps(result,indent=2),flush=True)
        except Exception:
            pic('career-loop-failure');print('failure HUD',hud(),'BALANCE',wallet(),flush=True);raise
        finally:browser.close();server.shutdown()
if __name__=='__main__':main()
