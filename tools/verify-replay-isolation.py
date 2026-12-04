"""Drive a real Cup from a held charge through an earned birdie, watching rival strokes twice."""
import argparse
import functools
import json
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# Share the same known three user shots as the game's full-hole career regression.
ROUTE = [(0, .4, .86355, 11.37), (2, 2, .91767, 9.69), (4, -29.5, .51788, 2.546)]
CLOCK = """(() => {
  let time = 10000, callbacks = [];
  performance.now = () => time;
  window.requestAnimationFrame = fn => {callbacks.push(fn);return callbacks.length;};
  window.clock = {
    now: () => time,
    step(ms) {
      time += ms;
      const batch = callbacks; callbacks = [];
      for (const fn of batch) fn(time);
    }
  };
  // Observe the actual 150px mini-hole projection used by the game's radar.
  const arc = CanvasRenderingContext2D.prototype.arc;
  CanvasRenderingContext2D.prototype.arc = function(x,y,r,...rest) {
    if(this.canvas.id === 'mini-hole' && r===3.4)window.ballRadar=[x,y];
    return arc.call(this,x,y,r,...rest);
  };
})();"""
HUD = """() => {
 const el=id=>document.getElementById(id),txt=id=>el(id).textContent;
 return {phase:el('swing').dataset.label,power:txt('meter-number'),
   club:el('club').value,aimDegrees:Number(el('aim').value),stroke:txt('hud-stroke'),
   actor:el('course').dataset.actor,lie:txt('lie'),distance:txt('distance'),
   ballRadarPx:window.ballRadar,card:txt('stroke-list')};
}"""
CAREER = """() => new Promise((resolve,reject) => {
 const open=indexedDB.open('putt-putt-give-career');
 open.onerror=()=>reject(open.error);
 open.onsuccess=()=>{
   const db=open.result,names=[...db.objectStoreNames],tx=db.transaction(names,'readonly');
   const all={};
   for(const name of names){
     const req=tx.objectStore(name).getAll();
     req.onsuccess=()=>{all[name]=req.result;};
   }
   tx.oncomplete=()=>{db.close();resolve(all);};
   tx.onerror=()=>{db.close();reject(tx.error);};
 };
})"""
RESULT = """() => {
 const text=id=>document.getElementById(id).textContent;
 return {card:text('score-line'),score:text('score-name'),payout:text('round-payout'),
   standings:[...document.querySelectorAll('#cup-board>div')].map(e=>e.innerText.replace(/\\s+/g,' ').trim())};
}"""

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *unused):
        pass


def readout(career):
    p = career['profiles'][0]
    return {'bp':p['bp'], 'seedMoney':p['seedMoney'], 'holes':p['holes'],
            'rounds':len(career['rounds']), 'receipts':sum(bool(r['receipt']) for r in career['rounds']),
            'recordedStrokes':sum(len(r['strokes']) for r in career['rounds'])}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium',help='Existing browser executable, or use installed Playwright Chromium')
    parser.add_argument('--autoplay-only',action='store_true',help='Exercise the two final shots of a rival card with Play through hole enabled')
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    if args.output is None:
        args.output=ROOT/'evidence'/('replay-play-through.json' if args.autoplay_only else 'replay-isolation.json')
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
    server.daemon_threads=True
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium,
            args=['--no-sandbox','--no-zygote','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        page=browser.new_page(viewport={'width':800,'height':480})
        errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
        page.add_init_script(CLOCK)
        def step(ms):
            page.evaluate('d=>clock.step(d)',ms)
        def advance(ms):
            page.evaluate("""d=>{const end=clock.now()+d;while(clock.now()+125<end)clock.step(125);clock.step(end-clock.now());}""",ms)
        def check(condition,timeout=60):
            end=time.monotonic()+timeout
            while time.monotonic()<end:
                if page.evaluate(condition):return
                if page.locator('#course').get_attribute('data-replay-phase')=='error':
                    raise AssertionError(page.locator('#rival-replay-phase').inner_text())
                step(16);page.wait_for_timeout(40)
            raise AssertionError('Expected '+condition+' | '+str(errors)+' | '+page.locator('#fallback').text_content())
        def click(selector):
            xy=page.locator(selector).evaluate("""el=>{
              el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();
              const x=r.x+r.width/2,y=r.y+r.height/2;
              if(!el.contains(document.elementFromPoint(x,y)))throw Error('Obstructed '+el.id);
              return [x,y];}""")
            page.mouse.click(*xy)
        def setup(club,aim):
            page.evaluate("""([club,aim])=>{const c=document.querySelector('#club'),a=document.querySelector('#aim');
              c.value=club;c.dispatchEvent(new Event('change',{bubbles:true}));
              a.value=aim;a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('course').focus();}""",[club,aim])
            advance(400)
        def select_replay(source,rival,index,auto=False):
            prefix='#'+source+'-replay-'
            if page.locator(prefix+'picker').get_attribute('open') is None:
                click(prefix+'picker > summary')
            page.locator(prefix+'rival').select_option(rival)
            page.locator(prefix+'stroke').select_option(str(index))
            if page.locator(prefix+'auto').is_checked()!=auto:click(prefix+'auto')
            click(prefix+'watch')
            check("document.getElementById('course').dataset.replayPhase==='address'")
            step(0)
        def watch_to_end(expected_name):
            observed=page.evaluate("""() => {
              const course=document.getElementById('course'),phase=()=>course.dataset.replayPhase;
              const phases=[],actors=[];
              for(let i=0;i<650;i++) {
                clock.step(55);
                if(!phases.includes(phase()))phases.push(phase());
                if(!actors.includes(course.dataset.actor))actors.push(course.dataset.actor);
                if(phase()==='done'||phase()==='error')break;
              }
              return {phases,actors};
            }""")
            assert observed['phases'][-1]=='done' and 'flight' in observed['phases'] and 'settle' in observed['phases'], observed
            assert expected_name.lower() in [str(n).lower() for n in observed['actors']],observed
            return observed
        def exit_replay():
            page.keyboard.press('Escape')
            assert page.locator('#rival-replay-overlay').is_hidden()
        try:
            page.goto(f'http://127.0.0.1:{server.server_port}/richmond/',wait_until='load')
            check("document.querySelector('#course').dataset.actor==='Boofio' && !document.querySelector('#swing').disabled")
            page.keyboard.press('Escape');click('#play-cup')
            check("!document.querySelector('#pause-replay-picker').hidden && !document.querySelector('#swing').disabled")
            if args.autoplay_only:
                page.keyboard.press('Escape');click('#pause-replay-picker > summary')
                page.locator('#pause-replay-rival').select_option('kush')
                count=page.locator('#pause-replay-stroke option').count()
                assert count>=2
                baseline=page.evaluate(CAREER)
                select_replay('pause','kush',count-2,auto=True)
                # The renderer loads the next club asynchronously after the current shot settles.
                first=page.evaluate('''() => {
                  const course=document.getElementById('course'),index=course.dataset.replayStroke;
                  const phases=[],names=[];
                  for(let i=0;i<240;i++){
                    clock.step(175);
                    if(course.dataset.replayStroke!==index)break;
                    if(!phases.includes(course.dataset.replayPhase))phases.push(course.dataset.replayPhase);
                    if(!names.includes(course.dataset.actor))names.push(course.dataset.actor);
                  }
                  return {phases,names,next:Number(course.dataset.replayStroke)};
                }''')
                assert first['next']==count and 'settle' in first['phases'] and 'flight' in first['phases'],first
                check("document.getElementById('course').dataset.replayPhase==='address'");step(0)
                last=watch_to_end('Kush')
                advance(3500)
                assert page.locator('#course').get_attribute('data-replay-phase')=='done'
                assert page.locator('#rival-replay-next').is_disabled()
                exit_replay();assert page.locator('#pause-layer').evaluate('e=>e.open')
                assert page.evaluate(CAREER)==baseline
                assert not errors,errors
                data={'browser':browser.version,'source':'Sativa Cup pause replay picker, actual Play through hole checkbox and Watch button',
                    'golfer':'Kush','recordedShotCount':count,'startedShotNumber':count-1,'first':first,'final':last,
                    'heldAtFinalShot':True,'returnedToPause':True,'entireCareerDatabaseMatched':True,'pageErrors':errors}
                args.output.parent.mkdir(parents=True,exist_ok=True)
                args.output.write_text(json.dumps(data,indent=2)+'\n')
                print(json.dumps(data,indent=2))
                return
            setup(ROUTE[0][0],ROUTE[0][1])
            page.keyboard.press('Space')
            partial_ms=1520*.40;advance(partial_ms)
            before=page.evaluate(HUD)
            assert before['phase']=='Set power' and before['power']=='40%' and len(before['ballRadarPx'])==2,before
            page.keyboard.press('Escape')
            assert page.locator('#pause-layer').evaluate('e=>e.open')
            initial_db=page.evaluate(CAREER)
            assert readout(initial_db)['bp']==0 and readout(initial_db)['recordedStrokes']==0
            select_replay('pause','clementine',0)
            mid=watch_to_end('Clementine')
            exit_replay()
            assert page.locator('#pause-layer').evaluate('e=>e.open')
            assert page.evaluate(HUD)==before
            assert page.evaluate(CAREER)==initial_db
            # Resume without advancing the clock, so a legitimate in-flight meter increment
            # cannot obscure a charge reset.
            click('#resume');step(0)
            resumed=page.evaluate(HUD);assert before==resumed, [before,resumed]
            advance(1520*ROUTE[0][2]-partial_ms)
            page.locator('#course').focus();page.keyboard.press('Space')
            advance(500+1500*ROUTE[0][2]+250);advance(ROUTE[0][3]*1000+2000)
            route=[page.evaluate(HUD)]
            for i,(club,aim,power,elapsed) in enumerate(ROUTE[1:],1):
                setup(club,aim);page.keyboard.press('Space');advance(1520*power);page.keyboard.press('Space')
                advance(950 if i==2 else 500+1500*power+250)
                advance(elapsed*1000+2000);route.append(page.evaluate(HUD))
            check("document.querySelector('#score-name').textContent==='Birdie' && document.querySelector('#round-payout').textContent.includes('47 Seed Money') && !document.querySelector('#cup-board').hidden")
            scored=page.evaluate(RESULT);score_db=page.evaluate(CAREER);score_wallet=readout(score_db)
            assert (score_wallet['bp'],score_wallet['seedMoney'],score_wallet['holes'],score_wallet['receipts'],score_wallet['recordedStrokes'])==(85,47,1,1,3)
            # Select the actual final recorded putt on Haze's card through the result picker.
            click('#result-replay-picker > summary');page.locator('#result-replay-rival').select_option('haze')
            putts=page.locator('#result-replay-stroke option').evaluate_all("opts=>opts.filter(o=>o.textContent.includes('Putter')).map(o=>Number(o.value))")
            assert putts
            select_replay('result','haze',putts[-1])
            post=watch_to_end('Haze')
            click('#rival-replay-exit');step(0)
            assert not page.locator('#round-result').is_hidden()
            assert page.evaluate(RESULT)==scored,'Scoreboard changed'
            assert page.evaluate(CAREER)==score_db,'Career database changed'
            assert page.evaluate(HUD)==route[-1],'Post-hole golfer state changed'
            assert page.evaluate("document.activeElement.id==='result-replay-watch'")
            assert not errors,errors
            receipt={'method':'Fresh browser and actual game controls, controlled animation clock, read-only IndexedDB comparison and ball position observed at the mini-map Canvas drawing call. No game-state snapshots injected.',
                'browser':browser.version,'viewport':[800,480],
                'charging':before,'afterMidShotReplayAndResume':resumed,'midShotReplay':mid,'preHoleCareer':readout(initial_db),
                'playerRoute':[{'stroke':h['stroke'],'lie':h['lie'],'remaining':h['distance']} for h in route],
                'score':scored,'careerAfterRealHole':score_wallet,'postHoleReplay':post,
                'postHoleScoreAndEntireCareerDatabaseMatched':True,'focusReturnedToResultWatch':True,'pageErrors':errors}
            args.output.parent.mkdir(parents=True,exist_ok=True)
            args.output.write_text(json.dumps(receipt,indent=2,ensure_ascii=False)+'\n')
            print(json.dumps(receipt,indent=2,ensure_ascii=False))
        finally:browser.close();server.shutdown()

if __name__=='__main__':main()
