from PIL import Image,ImageDraw,ImageFilter
import numpy as np, math, random, os
from pathlib import Path
out=Path(os.environ.get('BOOFIE_HEAD_WORK',Path(__file__).parent))
out.mkdir(parents=True,exist_ok=True)
rng=np.random.default_rng(4419)
sz=512
y,x=np.mgrid[0:sz,0:sz]
# Herringbone wool, discontinuous dye lengths, softly overlapping warp & weft.
chev=np.where((x//28)%2,1,-1)
warp=np.cos((y+chev*x)*math.pi/3.3)
weft=np.cos((y-chev*x)*math.pi/3.55)
slub=np.asarray(Image.fromarray((rng.random((40,40))*255).astype('uint8')).resize((sz,sz),Image.Resampling.BICUBIC))/255-.5
variation=warp*1.9+weft*.95+np.where((x//28)%2,1.2,-1.2)+rng.normal(0,2.3,(sz,sz))+slub*8
rgb=np.array([39,54,38])+variation[...,None]*np.array([1,.97,.82])
Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(out/'cap-wool.jpg',quality=93)
d=np.gradient(variation)
norm=np.stack([-d[1]*.063,d[0]*.063,np.ones_like(variation)],axis=-1); norm/=np.linalg.norm(norm,axis=-1,keepdims=True)
Image.fromarray(np.uint8((norm+1)*127.5)).save(out/'cap-weave-normal.png')
# Hero eye paints. Narrow broken, nonuniform radial fibres & blood vessels stay under the lid.
for side in [-1,1]:
 u=(x+.5)/sz*2-1; v=1-(y+.5)/sz*2
 cx=.240-side*.022; cz=-.125-side*.012
 ux=(u-cx)/.409;vz=(v-cz)/.339
 r=np.sqrt(ux**2+vz**2); a=np.arctan2(vz,ux)
 red=np.clip((np.abs(u)*.75+np.maximum(0,-v)*.42+.23),0,1)[...,None]
 base=np.array([251,210,199])*(1-red)+np.array([228,119,138])*red
 im=Image.fromarray(np.uint8(base)); draw=ImageDraw.Draw(im,'RGBA');random.seed(221+side)
 for polarity in [-1,1]:
  for k in range(31):
   start=(polarity*random.uniform(.79,1.08),random.uniform(-.94,.84))
   stx,sty=start; path=[]
   for i in range(5):
    path.append(((stx+1)*256,(1-sty)*256))
    stx-=polarity*random.uniform(.035,.082);sty+=random.uniform(-.09,.09)
   draw.line(path,fill=(159,73,80,random.randint(45,104)),width=2)
 base=np.asarray(im).astype(float).copy()
 fibres=(np.sin(a*81+np.sin(r*5+a*12)*1.5)*.5+.5)*6+(np.sin(a*137+.7*np.sin(r*12))*3)
 band=np.clip(1-np.abs(r-.71)*3,0,1)
 iris=np.array([42.,116.,125.])+band[...,None]*np.array([34,64,52])+fibres[...,None]*np.array([.7,1,.8])
 lim=np.clip((r-.82)/.16,0,1)[...,None]
 iris=iris*(1-lim)+np.array([24,48,50])*lim
 pupil=np.clip((.54-r)/.035,0,1)[...,None]; iris=iris*(1-pupil)+pupil*np.array([14,25,28])
 m=np.clip((1-r)/.023,0,1)[...,None]; base=base*(1-m)+iris*m
 # Reflected sky key and a subordinate warm pin light.
 for hx,hz,rad,col in [(cx-.17,cz-.00,.085,[253,245,223]),(cx-.20,cz+.015,.039,[255,255,249]),(cx+.17,cz-.09,.041,[163,215,215])]:
  dist=np.sqrt(((u-hx)*1.0)**2+((v-hz)*1.27)**2)
  m=np.clip(1-dist/rad,0,1)**.42; base=base*(1-m[...,None])+m[...,None]*np.array(col)
 Image.fromarray(np.uint8(base)).save(out/('eye-left.png' if side==1 else 'eye-right.png'))
# Integrated helix-pinna gradient in the cartilage mesh's radial UV coordinates.
n=256; yy,xx=np.mgrid[:n,:n];xx=(xx+.5)/128-1;yy=1-(yy+.5)/128;r=np.hypot(xx,yy)
c=np.exp(-((xx+.18)/.43)**2-((yy+.02)/.57)**2)
m=np.clip(c*.88+.12*np.exp(-((r-.47)/.17)**2),0,.95)[...,None]
t=np.array([238,153,128])*(1-m)+np.array([171,88,76])*m
Image.fromarray(np.uint8(t)).save(out/'ear-concha.png')

from portrait_paint import paint
paint(out)

import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fabrics import write_cap
write_cap(out)
