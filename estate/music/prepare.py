"""Rebuild the three music assets with ffmpeg and NumPy from the credited original downloads."""
import argparse
import io
import subprocess
import zipfile
from pathlib import Path
from urllib.request import urlopen

import numpy as np

DEST = Path(__file__).resolve().parent
SOURCES = {
    'menu': ('https://opengameart.org/sites/default/files/catchyswing.ogg','Catchy Swing','Doge','CC0 1.0',-1),
    'fairway': ('https://opengameart.org/sites/default/files/shop_theme.zip','Buy Something!','Cleyton Kauffman','CC0 1.0',-3.8),
    'green': ('https://incompetech.com/music/royalty-free/mp3-royaltyfree/Sneaky%20Snitch.mp3','Sneaky Snitch','Kevin MacLeod','CC BY 4.0',-1.6),
}
SR = 44100


def prepare(scene, data, title, artist, licence, gain):
    if scene == 'fairway':
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            data = archive.read('shop_theme/Buy Something!.ogg')
    raw = subprocess.run(['ffmpeg','-v','error','-i','pipe:0','-ar',str(SR),'-ac','2',
                          '-f','f32le','pipe:1'],input=data,stdout=subprocess.PIPE,check=True).stdout
    stereo = np.frombuffer(raw,dtype='<f4').reshape(-1,2)
    if scene == 'green':
        # Equivalent phrase boundaries 16 bars apart. Carry the actual ending decay
        # into the head of the next phrase to avoid a discontinuity at the join.
        start, stop = (round(t*SR) for t in (33.12844,77.24834))
        loop = stereo[start:stop].copy()
        n = round(.045*SR)
        a = np.sin(np.linspace(0,np.pi/2,n))[:,None]**2
        loop[:n] = stereo[stop:stop+n]*(1-a)+loop[:n]*a
    else:
        # Both original OGG files have exact whole-bar lengths and an authored loop.
        loop = stereo.copy()
        # Suppress the final sample offset with a 1 ms de-click, retaining the natural attack.
        n = round(.001*SR)
        loop[-n:] += np.linspace(0,1,n)[:,None]*(loop[0]-loop[-1])
    if scene == 'fairway':
        # Open on bar five. The source's first downbeat is an 80 ms syncopated rest.
        # Keeping that rest inside the phrase gives the tee and the wrap an audible pickup.
        loop = np.roll(loop,-8*SR,axis=0)
    loop *= 10**(gain/20)
    out = DEST/(scene+'.mp3')
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','pipe:0',
                    '-c:a','libmp3lame','-b:a','128k','-metadata','title='+title,
                    '-metadata','artist='+artist,'-metadata','copyright='+licence,
                    '-metadata','comment=Game loop edit; see estate/music/CREDITS.md',str(out)],
                   input=loop.astype('<f4').tobytes(),check=True)
    print(scene,len(loop)/SR,out.stat().st_size)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,help='Read or write the original downloads in this directory')
    args=parser.parse_args()
    for scene,(url,title,artist,licence,gain) in SOURCES.items():
        path = args.cache/scene if args.cache else None
        if path and path.exists():
            data = path.read_bytes()
        else:
            with urlopen(url, timeout=60) as response:data=response.read()
            if path:
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_bytes(data)
        prepare(scene,data,title,artist,licence,gain)


if __name__=='__main__':
    main()
