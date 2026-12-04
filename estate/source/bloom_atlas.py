"""Paint a folded cannabis leaflet and a seven-leaf fan for the estate's cutout materials."""
import io
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SIZE = 512


def blade(x, y, length=1.0, broad=.14):
    """Art-directed serrations, midrib and fine secondary veins in leaflet coordinates."""
    t = y / length
    tc = np.clip(t, 0., 1.)
    # The tips point back toward the crown; a sawtooth here yields directional teeth.
    width = length * broad * np.maximum(0., np.sin(np.pi * tc ** .79)) ** .95
    tooth = (tc * 15. + .18 * np.sin(11. * tc)) % 1.
    edge = width * (.82 + .18 * tooth) + .0018 * length * (1. - tc)
    inward = edge - np.abs(x)
    a = np.clip(inward * SIZE * 1.6 + .5, 0., 1.) * ((t >= 0.) & (t <= 1.))
    cross = np.abs(x) / (width + .0001)
    midrib = np.exp(-(x / (.0037 * length + (1.-tc)*.003*length)) ** 2)
    veinwave = 2 * np.pi * (tc*13.5 - .40*cross - .22*cross*cross)
    veins = np.exp(-((1. - np.cos(veinwave)) / .12) ** 2) * np.clip(1.1 - cross,0,1) * .86
    fine = .012*np.sin(142.*tc+12.*cross)*np.sin(32.*cross+8.*tc)
    # RGB carries material-scale shading. Hue is supplied by the glTF material.
    side = np.tanh(x/(length*.012))
    shade = (.823 + .049*side + .026*np.sin(tc*5.) - .052*cross +
             .14*midrib + .07*veins + .050*tc + fine)
    return a, shade


def bract_tile():
    """Embedded pigment, veins and gland heads for the calyx macro material."""
    size = 256
    rng = np.random.default_rng(4781)
    yy, xx = np.mgrid[0:size,0:size] / (size-1)
    fine = rng.normal(0, 2.4, (size, size))
    noise = Image.fromarray(rng.integers(0, 255, (32,32), dtype=np.uint8))
    mottling = np.asarray(noise.resize((size,size), Image.Resampling.BICUBIC)).astype(float)
    ridges = (xx-.5)*8 + .73*np.sin(yy*3.8) + 1.15*(1-yy)*(xx-.5)
    highlights = np.exp(-((ridges-np.rint(ridges))/.09)**2)
    pigment = 222 + (mottling-127)*.095 + fine + 10*highlights
    tile = Image.fromarray(np.uint8(np.clip(np.stack((pigment*.985,pigment,pigment*.955),-1),0,255)))
    draw = ImageDraw.Draw(tile)
    for _ in range(740):
        x,y=rng.integers(1,size-3,2)
        if rng.random() < y/size*.35:continue
        if rng.random() < .55:
            draw.line((x-1,y+2,x,y), fill=(175,178,158))
        bright=int(rng.integers(225,254))
        draw.ellipse((x,y,x+1+(rng.random()<.24),y+2),fill=(bright,bright,min(255,bright+1)))
        draw.point((x,y),fill=(252,250,241))
    return np.asarray(tile.resize((SIZE,SIZE),Image.Resampling.BICUBIC).convert('RGBA'))


def paint_atlas():
    size = SIZE
    u, v = np.meshgrid((np.arange(size)+.5)/size, (np.arange(size)+.5)/size)
    # Top of the image is the tip in glTF's UV convention.
    leaf_a, leaf_g = blade((u-.5)*.35, (.98-v)/.96, broad=.167)
    leaf_a *= ((v>.02) & (v<.995))
    # A second painted sprite preserves the whole distinctive silhouette at distance.
    x = (u-.5)*1.96
    y = (.945-v)*1.16
    fan_a=np.zeros(u.shape); fan_g=np.zeros(u.shape)
    for i in [3,-3,2,-2,1,-1,0]:
        tilt=i*.351
        xx=x*np.cos(tilt)-y*np.sin(tilt)
        yy=x*np.sin(tilt)+y*np.cos(tilt)
        a,g=blade(xx,yy,1.0-.135*abs(i),.094)
        fan_g=np.where(a>.04,g*(.96+.015*(i+3)),fan_g)
        fan_a=np.maximum(fan_a,a)
    # Dilate luminance into empty texels so trilinear mipmaps retain leaf colour.
    def tile(alpha,grey):
        grey=np.where(alpha>.08,grey,.80)
        rgb=np.stack([grey*.986,grey,np.minimum(1.,grey*1.015),alpha],axis=-1)
        return np.rint(np.clip(rgb,0,1)*255).astype('uint8')
    pixels=np.concatenate([tile(leaf_a,leaf_g),tile(fan_a,fan_g),bract_tile()],axis=1)
    out=io.BytesIO()
    Image.fromarray(pixels).save(out,format='PNG',optimize=True)
    return out.getvalue()
