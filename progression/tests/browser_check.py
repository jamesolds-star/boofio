"""Optional automation runner. Requires Python Playwright and a local Chromium."""
import argparse, asyncio, functools, json, threading, uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

class SilentHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

async def main():
    opts=argparse.ArgumentParser()
    opts.add_argument('--chromium')
    opts.add_argument('--output')
    args=opts.parse_args()
    root=Path(__file__).resolve().parents[1]
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SilentHandler,directory=root))
    server.daemon_threads=True
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/tests/browser.html'
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        try:
            ctx=await browser.new_context(viewport={'width':900,'height':670})
            page=await ctx.new_page();await page.goto(url);await page.wait_for_function('window.qaResult !== undefined')
            result=await page.evaluate('qaResult')
            assert result['passed'],result
            if args.output:
                out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
                await page.screenshot(path=out/'clubhouse-browser.png')
            await page.evaluate('cleanupTest()')
            name='ppg-multitab-'+str(uuid.uuid4())
            pages=[await ctx.new_page(),await ctx.new_page()]
            await asyncio.gather(*(p.goto(url+'?client') for p in pages))
            await asyncio.gather(*(p.wait_for_function("typeof window.qa?.openCareer==='function'") for p in pages))
            await asyncio.gather(*(p.evaluate("async name=>{window.db=await qa.openCareer({name});await db.start({id:'shared'});}",name) for p in pages))
            paid=await asyncio.gather(*(p.evaluate("async()=>Boolean((await db.shot('shared',1,{status:'Holed',lie:'Green',club:'Putter'})).credited)") for p in pages))
            assert sum(paid)==1,paid
            result['checks'].append('Separate same-origin Chromium tabs race on one real IndexedDB receipt; exactly one payment commits.')
            await asyncio.gather(*(p.evaluate('db.close()') for p in pages))
            narrow=await ctx.new_page();await narrow.set_viewport_size({'width':390,'height':650})
            await narrow.goto(url);await narrow.wait_for_function('window.qaResult !== undefined')
            nr=await narrow.evaluate('qaResult');assert nr['passed'],nr
            await narrow.evaluate('cleanupTest()')
            result['viewports']=['900 × 670','390 × 650'];result['browser']=browser.version
            if args.output:(out/'browser-checks.json').write_text(json.dumps(result,indent=2)+'\n')
            print(json.dumps(result,indent=2))
        finally:
            await browser.close()
            server.shutdown()

asyncio.run(main())
