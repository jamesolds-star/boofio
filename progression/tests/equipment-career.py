"""Play nine real three-stroke holes through normal inputs, buy four tiers and reload."""
import argparse, base64, functools, importlib.util, json, threading, time
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE=Path(__file__).with_name('full-hole-career.py')
spec=importlib.util.spec_from_file_location('full_hole',BASE);helpers=importlib.util.module_from_spec(spec);spec.loader.exec_module(helpers)

def main():
    cli=argparse.ArgumentParser();cli.add_argument('--chromium');cli.add_argument('--output',type=Path,required=True);args=cli.parse_args()
    root=Path(__file__).resolve().parents[2];args.output.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(helpers.Silent,directory=root))
    server.daemon_threads=True;threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/richmond/'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=['--no-sandbox','--no-zygote','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox'])
        errors=[];p=browser.new_page(viewport={'width':640,'height':420});p.on('pageerror',lambda e:errors.append(str(e)));p.add_init_script(helpers.INIT)
        c=p.context.new_cdp_session(p)
        def click(sel):
            xy=p.locator(sel).evaluate("""el=>{el.scrollIntoView({block:'nearest'});const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;if(!el.contains(document.elementFromPoint(x,y)))throw Error('Obstructed '+el.id);return [x,y];}""")
            p.mouse.click(*xy)
        def wait(js,seconds=45):
            deadline=time.monotonic()+seconds
            while time.monotonic()<deadline:
                if p.evaluate(js):return
                p.evaluate("qaClock.tick(qaClock.now()+16)");p.wait_for_timeout(45)
            raise AssertionError('Timeout '+js+' / '+str(errors))
        def screenshot(file):
            shot=c.send('Page.captureScreenshot',{'format':'jpeg','quality':94,'fromSurface':True,'captureBeyondViewport':False})
            (args.output/file).write_bytes(base64.b64decode(shot['data']))
        def wallet():
            return p.evaluate("""async()=>{const m=await import('../progression/storage.mjs'),db=await m.openCareer();try{return await db.profile()}finally{db.close()}}""")
        def draw(ms):
            p.evaluate("ms=>qaClock.tick(qaClock.now()+ms)",ms)
        def tee():
            wait("course.dataset.actor==='Boofio' && !document.getElementById('swing').disabled")
        tiers={1:('sprout',30),3:('flower',65),5:('acapulco-gold',110),9:('diamond-dust',175)}
        trajectory=[];upgrades=[];costs=0
        try:
            p.goto(url,wait_until='load',timeout=60000);tee();assert wallet()['seedMoney']==0
            for hole in range(1,10):
                for i,(club,angle,power,elapsed) in enumerate(helpers.ROUTE):
                    p.evaluate("""([v,y])=>{const s=document.getElementById('club'),a=document.getElementById('aim');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));a.value=y;a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('course').focus();}""",[club,angle])
                    draw(50);p.keyboard.press('Space');draw(1520*power);p.keyboard.press('Space')
                    draw((950 if i==2 else 500+1500*power+250)+2)
                    draw(elapsed*1000+820);draw(940)
                wait("!document.getElementById('round-result').hidden && document.getElementById('round-payout').textContent.includes('47 Seed Money')",20)
                profile=wallet()
                assert p.locator('#score-name').text_content()=='Birdie'
                assert profile['holes']==hole and profile['bp']==hole*85 and profile['seedMoney']==hole*47-costs
                trajectory.append({'hole':hole,'score':3,'bp':profile['bp'],'walletAfterPayout':profile['seedMoney']})
                print('Holed',trajectory[-1],flush=True)
                if hole in tiers:
                    finish,price=tiers[hole];before=profile['seedMoney']
                    click('#score-clubhouse');wait("!document.getElementById('bud-club').hidden && !!document.querySelector('[data-key=upgrade]:not(:disabled)')")
                    click('[data-key=upgrade]')
                    wait("""document.querySelector('.ppg-career__status').textContent.includes('equipped')""")
                    profile=wallet();costs+=price
                    assert profile['seedMoney']==before-price and profile['bag']['driver']['tier']==len(upgrades)+1
                    click('[data-key=back]');click('#resume')
                click('#score-replay');tee()
                if hole in tiers:
                    wait("course.dataset.equipment==="+json.dumps('driver_'+finish))
                    item={'finish':finish,'cost':price,'hole':hole,'balance':profile['seedMoney'],
                          'runtime':p.evaluate("({club:course.dataset.equipment,actor:course.dataset.actor,selector:document.getElementById('practice-finish').value})")}
                    assert item['runtime']['selector']=='equipped'
                    if hole in [1,9]:
                        p.reload(wait_until='load',timeout=60000);tee();wait("course.dataset.equipment==="+json.dumps('driver_'+finish))
                        assert wallet()==profile;item['reloadVerified']=True
                    if hole==9:
                        p.set_viewport_size({'width':960,'height':560});draw(100);draw(150);screenshot('career-earned-diamond-driver.jpg')
                    upgrades.append(item);print('Purchase',item,flush=True)
            assert not errors,errors
            result={'method':'Fresh Chromium context. Nine complete playable Richmond holes from ordinary keyboard/aim/club controls. Presentation clock sampled at lock, contact, settle and result. No career seeding or direct balance writes. Normal Bud Club purchase buttons and actual in-hand WebGL equipment IDs.','browser':browser.version,'scorecard':trajectory,'purchases':upgrades,'lifetimeBP':profile['bp'],'earnedSeed':9*47,'spentSeed':costs,'finalSeed':profile['seedMoney'],'pageErrors':errors}
            (args.output/'full-hole-equipment.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
        except Exception:
            print('FAIL',p.locator('#notification').text_content(),wallet(),errors,flush=True);screenshot('equipment-qa-failure.jpg');raise
        finally:
            browser.close();server.shutdown()
if __name__=='__main__':main()
