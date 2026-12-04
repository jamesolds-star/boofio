"""Serve the playtest to this computer only. Python 3, standard library."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import threading
import webbrowser

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8798, help='0 chooses a free port')
    parser.add_argument('--no-open', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    class Handler(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                          '.mjs':'text/javascript','.glb':'model/gltf-binary'}
        def log_message(self, fmt, *params):
            if len(params)>1 and str(params[1]).startswith(('4','5')):
                super().log_message(fmt,*params)
    with ThreadingHTTPServer(('127.0.0.1',args.port),partial(Handler,directory=str(root))) as server:
        url=f'http://127.0.0.1:{server.server_port}/richmond/'
        print('Putt Putt Give opens at '+url+'\nPress Control-C here to stop.',flush=True)
        if not args.no_open:
            threading.Timer(.25,webbrowser.open,args=(url,)).start()
        try:server.serve_forever()
        except KeyboardInterrupt:pass
if __name__=='__main__':main()
