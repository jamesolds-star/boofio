"""Lay out photographs and projected joints from the native studio camera."""
from collections import Counter
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageEnhance

GREEN=(18,32,27)
LINE=(73,93,80)
PAPER=(245,238,217)
GOLD=(223,194,124)
MUTED=(180,190,170)
PALETTE={'Expression':(132,236,184),'Grip':(243,171,113),'Arms':(111,210,221),
         'Legs':(145,185,236),'Core':(235,216,158)}


def font(size,bold=False,title=False):
    names = ['Georgia','DejaVuSerif'] if title else (['Arial Bold','DejaVuSans-Bold'] if bold else ['Arial','DejaVuSans'])
    for name in names:
        try:return ImageFont.truetype(name+'.ttf',size)
        except OSError:continue
    return ImageFont.load_default(size=size)


def overlay(image, points):
    # Draw in the same pixel system as the reference render. No manually
    # positioned bones or inferred landmarks are used.
    im=ImageEnhance.Brightness(image.convert('RGB')).enhance(.50)
    d=ImageDraw.Draw(im)
    w,h=im.size
    xy=lambda q:(round(q[0]*w),round(q[1]*h))
    for record in points.values():
        parent=points.get(record['parent'])
        if not parent:continue
        a,b=xy(parent['xy']),xy(record['xy'])
        if record['family']=='Expression' and not parent['detail']:continue
        d.line((a,b),fill=PALETTE[record['family']],width=2 if record['detail'] else 3)
    for record in points.values():
        x,y=xy(record['xy']);r=3 if record['detail'] else 2
        d.ellipse((x-r,y-r,x+r,y+r),fill=PALETTE[record['family']],outline=None)
    return im


def make_sheet(work, target):
    work=Path(work)
    hero=Image.open(work/'hero.png').convert('RGB')
    face=Image.open(work/'portrait.png').convert('RGB')
    grip=Image.open(work/'grip.png').convert('RGB')
    data=json.loads((work/'studio-joints.json').read_text())
    actor=json.loads((work/'asset-check.json').read_text())['runtime']
    rig=overlay(hero,data['points'])
    counts=Counter(p['family'] for p in data['points'].values())
    w,h=2080,1256
    board=Image.new('RGB',(w,h),GREEN);d=ImageDraw.Draw(board)
    def text(at,word,size,color=PAPER,**kw):d.text(at,word,font=font(size,**kw),fill=color)
    def crop(im,box):
        iw,ih=im.size
        return im.crop(tuple(v*(iw if i%2==0 else ih) for i,v in enumerate(box)))
    def place(im,frame):
        x,y,dx,dy=frame
        board.paste(ImageOps.fit(im,(dx,dy),method=Image.Resampling.LANCZOS),(x,y))
    text((48,18),'Boofio',69,title=True)
    d.text((2032,51),'Putt Putt Give   /   Glasshouse Estate',anchor='ra',font=font(28),fill=GOLD)
    d.line((48,114,2032,114),fill=LINE,width=2)
    left,mid,right=48,713,1338
    text((left,140),'At address',30,bold=True)
    text((mid,140),'Face sculpt',30,bold=True)
    text((right,140),'Deformation skeleton',30,bold=True)
    place(crop(hero,(.09,.04,.88,.96)),(left,195,637,862))
    place(crop(face,(0.,0.,1.,.90)),(mid,195,597,521))
    text((mid,752),'Gloves and grip',29,bold=True)
    place(crop(grip,(0.,.15,1.,.85)),(mid,805,597,252))
    place(crop(rig,(.09,.04,.88,.96)),(right,195,694,862))
    d.line((48,1095,2032,1095),fill=LINE,width=2)
    text((48,1123),f'{actor["trianglesIncludingProps"]:,} body triangles',25,GOLD)
    text((48,1165),f'{data["joints"]} joints    /    8 actions',25)
    text((713,1123),'Evaluated at driver address',24,MUTED)
    text((713,1165),'Geometry and joint locations come from the shipped golfer.',19,MUTED)
    x=right
    for i,key in enumerate(['Expression','Grip','Arms','Legs','Core']):
        if i==3:x=right
        y=1139 if i<3 else 1180
        d.ellipse((x,y-6,x+12,y+6),fill=PALETTE[key])
        text((x+22,y-15),f'{key} {counts[key]}',21)
        x += (168 if key!='Expression' else 215)
    board.save(target,format='JPEG',quality=94,subsampling=0,optimize=True)
