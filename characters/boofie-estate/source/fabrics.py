"""Tactile, tiling cloth and calfskin artwork for the Glasshouse golfer."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

TAU = 2 * np.pi

def stripe(t, centre, halfwidth):
    offset = np.abs((t-centre+.5) % 1 - .5)
    return np.exp(-0.5 * (offset/halfwidth)**2)

def terrain_noise(rng, shape, size):
    noise = gaussian_filter(rng.normal(size=shape), size, mode='wrap')
    return noise / max(1e-6, noise.std())

def pal(color):
    return np.asarray(color, dtype='float32')

class Cloth:
    def __init__(self, size=1024, seed=1986):
        self.rng = np.random.default_rng(seed)
        step = (np.arange(size, dtype=np.float32) + .5) / size
        self.x,self.y=np.meshgrid(step,step)
        shape = self.x.shape
        self.thread = terrain_noise(self.rng, shape, .55)
        self.dye = terrain_noise(self.rng, shape, 3.5)
        self.wash = terrain_noise(self.rng, shape, 21)

    def knit(self, wale_count=14, rows=20):
        # Rounded, counter-twisted cable pair with single ladder ribs in the valleys.
        # Three dyed yarn tones keep the repeating stitches readable through mipmaps.
        x,y=self.x,self.y
        phase=x*wale_count
        course=y*rows
        bend=np.sin(TAU*course/4)
        yarn_a=stripe(phase,.38+.135*bend,.049)
        yarn_b=stripe(phase,.38-.135*bend,.049)
        dominant=(1+np.cos(TAU*course/4))*.5
        cable=yarn_a*(.47+.53*dominant)+yarn_b*(1-.46*dominant)
        ladder=stripe(phase,.76,.055)
        seam=stripe(phase,.58,.045)+stripe(phase,.93,.045)
        loops=np.cos(TAU*(course+(.18*np.cos(TAU*phase))))
        stitchgrain=np.cos(TAU*(phase*3+course))*np.cos(TAU*(course*1.5-phase*2))
        height=.62*cable + .29*ladder - .31*seam + .06*loops + .045*stitchgrain
        cream=np.ones((*x.shape,3))*pal((231,217,190))
        variation=height*21 + self.thread*2.0+self.dye*1.8+self.wash*1.8
        cream+=variation[...,None]*pal((.95,1.0,1.05))
        cream += ((cable-ladder)*2)[...,None]*pal((.75,.2,-.7))
        return cream, height

    def rib(self, wales=32, rows=27, color=(220,203,167)):
        x,y=self.x,self.y
        col=x*wales
        # Each knit column has two soft V-shaped loops and a deeper shadow at the join.
        loop=.65*np.cos(TAU*(col+.05*np.sin(TAU*y*rows)))+ .34*np.cos(TAU*(y*rows+.23*np.cos(TAU*col)))
        notch=stripe(col,.50,.12)
        height=.42*loop-.3*notch
        return pal(color)+((12*height+1.9*self.thread+1.7*self.dye+self.wash)[...,None]), height

    def check(self, checks_x=8, checks_y=8):
        # Two independently dyed basket-woven yarns. Squares stay broad and flat,
        # with hue flecks at thread scale rather than an extra overcheck grid.
        x,y=self.x,self.y
        edgewarp=.012*np.sin(TAU*y*2)+.006*np.sin(TAU*y*8)
        edgewarp_y=.01*np.sin(TAU*x*3)
        a=np.tanh(12*np.sin(np.pi*(x*checks_x+edgewarp)))
        b=np.tanh(12*np.sin(np.pi*(y*checks_y+edgewarp_y)))
        cream=(1+a*b)/2
        col=pal((50,70,55))*(1-cream[...,None])+pal((183,163,130))*cream[...,None]
        tow=x*96; pick=y*96
        twill=.5*np.cos(TAU*(tow+pick/3))+.28*np.cos(TAU*(pick-tow/3))+.22*np.sin(TAU*pick)
        var=4*twill+self.thread*2.8+self.dye*3.5+self.wash*2.1
        col += var[...,None]*pal((1.04,1,.91))
        col+=((self.dye-self.thread)*.8)[...,None]*pal((1.,.0,-.6))
        return col, .24*twill+.09*self.thread

    def tweed(self):
        x,y=self.x,self.y
        # Angled herringbone weft, sparse golden and dark-fibre slubs.
        pockets=np.where(np.cos(TAU*x*8)>0,1,-1)
        herring=.62*np.cos(TAU*(x*68 + pockets*y*45))+.38*np.cos(TAU*(x*57-pockets*y*44))
        slubs=np.clip(self.dye-.8,0,2)
        col=pal((47,65,46))+(herring*2.3+self.thread*3+self.wash*2)[...,None]*pal((1,1,.84))
        col+=slubs[...,None]*pal((4.2,3.0,1.8))
        return col, .24*herring+.10*self.thread

    def leather(self):
        x,y=self.x,self.y
        # Irregular grain islands in oiled brown leather; thresholded pores catch soft highlights.
        grain=.78*self.dye+.22*self.thread
        furrow=np.exp(-.5*((grain-.36)/.14)**2)
        pores=np.clip(self.thread-1.15,0,1.8)
        h=.12*grain-.23*furrow-.11*pores
        col=pal((84,54,41))+(h*13+self.wash*2.7+self.dye*1.9)[...,None]*pal((1,.82,.66))
        return col,h

def encode(color):
    return Image.fromarray(np.clip(color,0,255).astype('uint8'),'RGB')

def normals(height,strength=3.3):
    dx=(np.roll(height,-1,1)-np.roll(height,1,1))*.5
    dy=(np.roll(height,-1,0)-np.roll(height,1,0))*.5
    n=np.stack((-dx*strength,dy*strength,np.ones_like(height)),axis=-1)
    n/=np.linalg.norm(n,axis=-1,keepdims=True)
    return Image.fromarray(np.round((.5+.5*n)*255).astype('uint8'),'RGB')

def woven_shading(color,height):
    # Direction-independent crevice shading from yarn intersections. The smooth
    # light response remains the renderer's job; these tones survive mipmaps.
    enclosed=np.maximum(0., gaussian_filter(height,2.2,mode='wrap')-height)
    return color*(1.-np.minimum(.045,enclosed*.10))[...,None]


def write_cap(output):
    fabric=Cloth(512,4419)
    color,height=fabric.tweed()
    encode(woven_shading(color,height)).save(output/'cap-wool.jpg',quality=94,subsampling=0)
    normals(height,2.25).save(output/'cap-weave-normal.png',compress_level=5)
