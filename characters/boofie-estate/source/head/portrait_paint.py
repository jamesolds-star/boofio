"""UV paintings for the Estate portrait. Linear lighting and fine roughness are applied by the renderer."""
from pathlib import Path
import numpy as np
from PIL import Image

def smooth(a,b,x):
    f=np.clip((x-a)/(b-a),0,1)
    return f*f*(3-2*f)

def paint(out):
    rng=np.random.default_rng(4315)
    h,w=640,1024
    v,u=np.mgrid[:h,:w].astype(float)
    u=(u+.5)/w
    v=1-(v+.5)/h
    theta=(u*2-1)*np.pi
    z=v*.86
    rx=np.interp(z,[0,.08,.16,.24,.37,.52,.65,.74,.86], [.026,.234,.298,.337,.362,.370,.354,.31,.002])
    x=rx*np.sin(theta)
    forward=np.maximum(0,np.cos(theta))
    def ellipse(x0,z0,sx,sz):
        return np.exp(-((abs(x)-x0)/sx)**2-((z-z0)/sz)**2)*forward**.8
    colore=np.empty((h,w,3));colore[:]=[242,174,135]
    def glaze(rgb, amount):
        nonlocal colore
        a=np.clip(amount,0,1)[...,None]
        colore=colore*(1-a)+np.array(rgb)*a
    # Low-frequency colour follows malar pads, chin, eye socket and temporal plane.
    glaze([218,137,106],(1-forward)**1.65*.5+.13)
    glaze([242,148,121],ellipse(.230,.335,.107,.094)*.56)
    glaze([248,183,140],ellipse(.205,.29,.13,.09)*.34+ellipse(.082,.11,.135,.079)*.41)
    glaze([206,132,114],ellipse(.145,.436,.123,.080)*.39)
    glaze([216,139,91],ellipse(.11,.59,.18,.11)*.31)
    glaze([213,138,104],ellipse(.073,.237,.14,.071)*.50)
    glaze([246,178,135],ellipse(.0,.38,.065,.14)*.21)
    glaze([198,115,79],ellipse(.23,.207,.031,.038)*.32)
    # Gentle golden occlusion where the cap meets the forehead. Keep eyes readable in side light.
    glaze([188,126,90],(.9+.1*forward)*smooth(.56,.71,z)*.36)
    speck=rng.normal(0,.55,(h,w))
    diffuse=colore+speck[...,None]*np.array([1,.71,.52])
    Image.fromarray(np.uint8(np.clip(diffuse,0,255))).save(out/'face-complexion.jpg',quality=94)
    # Latitude wraps the top lid from the moist edge to the crease on each eyelid panel.
    h2,w2=200,400
    ly,lx=np.mgrid[:h2,:w2]; lat=1-(ly+.5)/h2;side2=((lx+.5)/w2-.5)*2
    lid=np.empty((h2,w2,3));lid[:]=[237,170,147]
    def mix(a,b,t):
        return a*(1-t[...,None])+np.asarray(b)*t[...,None]
    lid=mix(lid,[222,143,136],np.exp(-((lat-.14)/.24)**2)*.48)
    lid=mix(lid,[243,178,149],np.exp(-((lat-.51)/.35)**2)*np.exp(-(side2/.69)**2)*.48)
    lid=mix(lid,[215,144,119],smooth(.53,1,lat)*.31)
    lid+=rng.normal(0,.38,(h2,w2,1))
    Image.fromarray(np.uint8(np.clip(lid,0,255))).save(out/'eyelid-satin.jpg',quality=94)
    # Blender UV sphere V increases pole-to-pole. A cooler, softly flushed lower tip
    # keeps the nose distinct from the larger face forms in warm course illumination.
    ny,nx=np.mgrid[:256,:384]; nz=1-(ny+.5)/256
    nose=np.empty((256,384,3));nose[:]=[245,173,137]
    nose=mix(nose,[243,159,133],np.exp(-((nz-.4)/.29)**2)*.70)
    nose=mix(nose,[251,191,153],smooth(.48,1,nz)*.53)
    nose=mix(nose,[225,140,110],(1-smooth(.025,.27,nz))*.47)
    Image.fromarray(np.uint8(nose)).save(out/'nose-complexion.jpg',quality=95)

    # Grain follows the sweep of each moustache wing, with a quiet soft ridge on its lit side.
    hy,hx=np.mgrid[:256,:512]
    u=(hx+.5)/512;v=1-(hy+.5)/256
    wave=np.sin((v+u*.14+.014*np.sin(u*7))*np.pi*2*88)+.50*np.sin((v+u*.11+.012*np.sin(u*8))*np.pi*2*157)
    highlight=np.exp(-((v-.135-.043*np.sin(u*5))/.11)**2)
    shade=wave*1.7+highlight*8+rng.normal(0,.42,(256,512))
    fur=np.array([46,32,26])+shade[...,None]*np.array([1,.80,.61])
    Image.fromarray(np.uint8(np.clip(fur,0,255))).save(out/'moustache-pile.jpg',quality=94)
