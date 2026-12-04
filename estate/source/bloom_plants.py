"""Build the Glasshouse Estate's original metre-scale, skinned-by-wind botanical props.

Run: python3 estate/source/bloom_plants.py
For a separate export and a geometry manifest: --out PATH --manifest PATH
"""
import argparse
from collections import defaultdict
from dataclasses import dataclass
import hashlib
import json
import math
from pathlib import Path
import random
import struct

import numpy as np
from bloom_atlas import paint_atlas

PI, TAU = math.pi, math.tau
UP = np.array([0.,1.,0.])


def unit(x):
    return x / max(np.linalg.norm(x),1.e-10)


def radial(a):
    return np.array([math.cos(a),0.,math.sin(a)])


def basis(d):
    x=unit(np.cross(d, UP if abs(d[1])<.92 else radial(0)))
    return x,unit(np.cross(d,x))


def linear(hex_rgb):
    colour=np.array([int(hex_rgb[i:i+2],16)/255. for i in (0,2,4)])
    return np.where(colour < .04045,colour/12.92,((colour+.055)/1.055)**2.4).tolist()


@dataclass(frozen=True)
class Cultivar:
    name: str
    height: float
    spread: float
    branches: int
    crown_levels: int
    vertical: float
    flower_length: float
    flower_width: float
    blade_width: float
    tones: tuple
    seed: int


# Herbarium palettes: shaded fan, sunlit fan, new sugar leaf, cool stem,
# shaded flower, bract middle, rim/frost, stigmas, dry stigmas.
CULTIVARS = [
    Cultivar('copper',1.80,.53,6,4,.21,.31,.078,.092,
             ('3A5835','718C43','A5AE59','797047','546735','86934E','C8B674','D68E4F','A96A41'),156),
    Cultivar('violet',1.32,.53,7,3,.13,.255,.089,.129,
             ('3B584C','617963','8C9378','816272','59455D','96748F','CAB9BA','CB9879','B9695D'),356),
    Cultivar('frost',1.55,.49,5,4,.27,.34,.083,.113,
             ('365C51','658C7D','9CBBA0','6E8373','496B59','8CA78A','CED6BD','D2B993','9B735E'),856),
    Cultivar('honey',2.12,.48,6,5,.16,.36,.064,.075,
             ('455B37','7D943F','B6C268','797E4E','626F33','9CA354','CFC67A','C8944D','997044'),556),
]
LEVELS={'hero':'','mid':'-mid','far':'-far'}


class Mesh:
    """Append indexed primitives. Each material becomes one editable surface."""
    def __init__(self):
        self.data = defaultdict(lambda: [[],[],[],[],[]])
        self.materials = {}
        self.flower_count = self.fan_count = 0

    def register(self, label, colour, kind, textured=False):
        self.materials[label]=(colour,kind,textured)

    def add(self, label, pos, normals, faces, tints=None, uv=None):
        p,n,c,t,idx=self.data[label]
        start=len(p)
        p.extend(pos);n.extend(normals)
        c.extend(tints if tints is not None else [(1,1,1)]*len(pos))
        t.extend(uv if uv is not None else [(0,0)]*len(pos))
        idx.extend(start+v for face in faces for v in face)

    def export(self, path, image, cultivar, lod):
        data=bytearray(); views=[]; access=[]; prim=[]; mats=[]
        def pack(buf,target=None):
            data.extend(bytes(-len(data)%4))
            d={'buffer':0,'byteOffset':len(data),'byteLength':len(buf)}
            if target:d['target']=target
            views.append(d);data.extend(buf);return len(views)-1
        def acc(vals,storage,etype,typename,target=None,norm=False):
            arr=np.asarray(vals,dtype=storage)
            a={'bufferView':pack(arr.tobytes(),target),'componentType':etype,'count':len(vals),'type':typename}
            if norm:a['normalized']=True
            if typename=='VEC3' and not norm:
                a['min']=arr.min(axis=0).tolist();a['max']=arr.max(axis=0).tolist()
            access.append(a);return len(access)-1
        bounds=[]; triangles=0
        for name,(pos,norms,tints,uv,ids) in self.data.items():
            colour,kind,textured=self.materials[name]; matid=len(mats)
            pbr={'baseColorFactor':[*linear(colour),1], 'roughnessFactor':.78 if kind!='bloomFlower' else .65,'metallicFactor':0}
            m={'name':name,'pbrMetallicRoughness':pbr,'doubleSided':True,'extras':{'estateSurface':kind}}
            bract_skin=kind=='bloomFlower' and name!='Bud, inflorescence'
            if textured:
                m.update(alphaMode='MASK',alphaCutoff=.36)
            if textured or bract_skin:
                pbr['baseColorTexture']={'index':0,'texCoord':0}
            attrs={'POSITION':acc(pos,'<f4',5126,'VEC3',34962),'NORMAL':acc(norms,'<f4',5126,'VEC3',34962)}
            shade=np.clip(np.column_stack([tints,np.ones(len(tints))]),0,1)
            attrs['COLOR_0']=acc(np.rint(shade*255),'u1',5121,'VEC4',34962,True)
            if textured or bract_skin:
                mapped=np.array(uv,dtype=float)
                mapped[:,0]=(2+mapped[:,0])/3 if bract_skin else mapped[:,0]*2/3
                attrs['TEXCOORD_0']=acc(mapped,'<f4',5126,'VEC2',34962)
            index=acc(ids,'<u4' if len(pos)>65535 else '<u2',5125 if len(pos)>65535 else 5123,'SCALAR',34963)
            prim.append({'material':matid,'attributes':attrs,'indices':index})
            mats.append(m);bounds.append(np.array(pos));triangles+=len(ids)//3
        pixels=pack(image); data.extend(bytes(-len(data)%4));name=path.stem
        total=np.concatenate(bounds)
        metrics={'triangles':triangles,'vertices':len(total),'flowerHeads':self.flower_count,'leafFans':self.fan_count,
                 'min':total.min(0).round(4).tolist(),'max':total.max(0).round(4).tolist()}
        doc={'asset':{'version':'2.0','generator':'Putt Putt Give / Estate botanical workshop'},
             'scene':0,'scenes':[{'nodes':[0]}], 'nodes':[{'name':name,'mesh':0}],
             'meshes':[{'name':name,'primitives':prim,'extras':{'cultivar':cultivar,'detail':lod,**metrics}}],
             'materials':mats,'accessors':access,'bufferViews':views,'buffers':[{'byteLength':len(data)}],
             'images':[{'bufferView':pixels,'mimeType':'image/png','name':'Folded leaf, seven leaflet fan and resin stipple'}],
             'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
             'textures':[{'source':0,'sampler':0}]}
        header=json.dumps(doc,separators=(',',':')).encode();header+=b' '*(-len(header)%4)
        path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(data))+struct.pack('<I4s',len(header),b'JSON')+
                         header+struct.pack('<I4s',len(data),b'BIN\0')+data)
        return {**metrics,'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}


def strip_tube(g, mat, points, radii, sides=5):
    base=unit(points[-1]-points[0]); a,b=basis(base)
    p=[];n=[];col=[];faces=[]
    for j,(center,r) in enumerate(zip(points,radii)):
        for i in range(sides):
            u=TAU*i/sides
            norm=unit(math.cos(u)*a+math.sin(u)*b)
            p.append(center+norm*r);n.append(norm)
            f=.76+.22*(.3+.7*j/(len(points)-1));col.append((f,f,f))
        if j:
            for i in range(sides):
                k=(j-1)*sides+i;l=(j-1)*sides+(i+1)%sides
                faces.extend(((k,l,l+sides),(k,l+sides,k+sides)))
    g.add(mat,p,n,faces,col)


def folded_leaf(g, mat, origin, forward, cross, length, half_width, hang, whole=False, fine=True):
    """The rib folds the true surface; the atlas resolves the directional teeth between vertices."""
    if whole:
        rows=(0.,.50,1.)
    elif fine:
        rows=(0.,.27,.60,.84,1.)
    else:
        rows=(0.,.50,1.)
    # Sprite blade envelope is curved; bounding cross sections are deliberately full
    # width, as the fine serrated alpha mask owns the visible outer boundary.
    p=[];n=[];tint=[];uv=[];faces=[]
    for j,t in enumerate(rows):
        tangent=unit(forward+UP*(.16*math.pi*math.cos(PI*t)-2.0*hang*t))
        flat=unit(np.cross(cross,tangent))
        if flat[1]<0:flat=-flat
        center=origin+forward*(length*t)+UP*(length*(.16*math.sin(PI*t)-hang*t*t))
        for cell,x in enumerate((-1,0,1)):
            lift=half_width*.23*math.sin(PI*t)*(1-abs(x))
            pos=center+cross*(half_width*x)+flat*lift
            normal=unit(flat+cross*(x*.20)-tangent*(.07*math.cos(PI*t)))
            p.append(pos);n.append(normal);f=.78+.20*t-.035*abs(x);tint.append((f,min(1.,f+.02),f*.98))
            ux=(.5025+.494*(cell/2)) if whole else (.003+.494*(cell/2))
            uv.append((ux,.997-.994*t))
        if j:
            for cell in (0,1):
                a=(j-1)*3+cell;b=a+1
                if np.cross(p[b]-p[a],p[b+3]-p[a])@flat>0:faces.extend(((a,b,b+3),(a,b+3,a+3)))
                else:faces.extend(((a,b+3,b),(a,a+3,b+3)))
    g.add(mat,p,n,faces,tint,uv)


def fan(g, mat, base, angle, span, width, leaflets, tier, lift, roll, lod):
    out=radial(angle); across=radial(angle+PI/2)
    forward=unit(out+UP*lift); up=unit(np.cross(across,forward))
    if up[1]<0:up=-up
    across=unit(across*math.cos(roll)+up*math.sin(roll))
    g.fan_count+=1
    if lod=='far':
        # The full-fan painting gives a four-triangle, folded silhouette for distant drifts.
        tip=base+forward*span-UP*span*(.34-.14*tier)
        half=across*span*(.82 if leaflets>=7 else .69)
        mid=unit(np.cross(across,tip-base))
        if mid[1]<0:mid=-mid
        p=[base-half,base+mid*.018,base+half,tip-half,tip+mid*.013,tip+half]
        normals=[unit(mid+across*s) for s in (-.17,0,.17,-.17,0,.17)]
        uv=[(u,v) for v in (.997,.003) for u in (.5025,.7495,.9965)]
        g.add(mat,p,normals,[(0,1,4),(0,4,3),(1,2,5),(1,5,4)],uv=uv)
        return
    if lod=='mid':
        folded_leaf(g,mat,base,forward,across,span,span*(.82 if leaflets>=7 else .69),.37-.16*tier,True)
        return
    for k in range(-(leaflets//2),leaflets//2+1):
        ang=k*(.32 if leaflets>=7 else .38)
        direction=unit(forward*math.cos(ang)+across*math.sin(ang))
        cross=unit(across*math.cos(ang)-forward*math.sin(ang))
        length=span*(1-.133*abs(k))
        # Source leaflet has a transparent outer edge and its maximum width on the midrib.
        folded_leaf(g,mat,base,direction,cross,length,length*width*1.09,.35-.19*tier+.025*abs(k))


def tuft(g, mat, base, direction, side, h, w):
    """A rounded floral bract with a curled, rising apex and smooth outward normals."""
    # A closed, swollen pear starts recessed in the flower. Build its actual
    # surface normals in the same outward frame as the surrounding flower.
    outward=unit(np.cross(direction,side))
    side=unit(np.cross(outward,direction))
    positions=[base];normals=[-direction];tints=[(.66,.70,.64)];faces=[];uv=[(.5,.985)]
    sides=5
    rings=((.30,.83),(.58,1.0),(.82,.57))
    for j,(t,diam) in enumerate(rings):
        for k in range(sides):
            th=k*TAU/sides
            r=side*math.cos(th)+outward*.68*math.sin(th)
            centre=base+direction*(h*t)+outward*w*(.25*math.sin(PI*t))
            positions.append(centre+r*w*diam)
            uv.append((.5+.47*diam*math.cos(th),.98-.96*t))
            normal=unit(side*math.cos(th)+outward*math.sin(th)*1.34+direction*(-.52 if j==0 else .08 if j==1 else .68))
            normals.append(normal)
            sat=.76+.18*t+.04*math.sin(th)
            tints.append((sat,min(1.,sat*1.02),sat*.97))
            a=1+j*sides+k;b=1+j*sides+(k+1)%sides
            if j:faces.extend(((a-sides,b-sides,b),(a-sides,b,a)))
            else:faces.append((0,b,a))
    end=len(positions);positions.append(base+direction*h+outward*w*.17)
    normals.append(unit(direction+outward*.2));tints.append((1,1,.98));uv.append((.5,.015))
    for k in range(sides):faces.append((end,1+2*sides+k,1+2*sides+(k+1)%sides))
    # Match the supplied vertex normals with actual triangle winding.
    checked=[]
    for i,j,k in faces:
        normal=np.cross(positions[j]-positions[i],positions[k]-positions[i])
        checked.append((i,k,j) if normal@(normals[i]+normals[j]+normals[k])<0 else (i,j,k))
    g.add(mat,positions,normals,checked,tints,uv)


def flower(g, origin, direction, height, radius, azimuth, lod, randomizer):
    """Five-sided cones remain dimensional at distance; the close surface is overlapping bracts."""
    g.flower_count+=1
    a,b=basis(direction)
    # Nested clusters swell near the lower middle and taper to a slender top.
    profile=((0,.23),(.17,.80),(.38,1.0),(.65,.77),(.86,.48),(1.,.085))
    if lod=='far':
        a0,b0=basis(direction)
        # Slightly fuller silhouette than a single cone: a green lower half and
        # a lighter tip, both fully solid, with a polygon outline from any azimuth.
        sides=6
        p=[origin,origin+direction*height]
        n=[-direction,direction];tints=[(.71,.75,.70),(1.,1.,.96)];faces=[]
        for i in range(sides):
            theta=i*TAU/sides+azimuth
            radial_dir=a0*math.cos(theta)+b0*math.sin(theta)
            p.append(origin+direction*(height*.39)+radial_dir*radius)
            n.append(unit(radial_dir+direction*.21));tints.append((.91,.94,.90))
            faces.extend([(0,2+(i+1)%sides,2+i),(1,2+i,2+(i+1)%sides)])
        g.add('Bud, inflorescence',p,n,faces,tints)
        return
    if lod=='mid':profile=((0,.28),(.24,.91),(.54,.96),(.78,.63),(1.,.07))
    sides=8 if lod=='hero' else 5
    surface=lambda theta:math.cos(theta)*a+math.sin(theta)*b
    pp=[];nn=[];faces=[];tints=[]
    for j,(t,w) in enumerate(profile):
        for i in range(sides):
            spin=TAU*i/sides+azimuth+.095*j
            r=surface(spin);bulge=1+.15*math.sin(i*4.87+j*1.35)+.05*math.cos(j*4.+azimuth)
            pp.append(origin+direction*height*t+r*(w*radius*bulge))
            nn.append(unit(r+direction*(.38 if t>.62 else -.18)))
            f=.72+.20*t+.08*math.sin(i*5.11+.3*j);tints.append((f,f*.98,f*.97))
            if j:
                k=(j-1)*sides+i;l=(j-1)*sides+(i+1)%sides
                faces.extend(((k,l,l+sides),(k,l+sides,k+sides)))
    g.add('Bud, inflorescence',pp,nn,faces,tints)
    count=52 if lod=='hero' else 4
    for i in range(count):
        t=.035+.82*(i+.5)/count
        angle=i*2.39996323+azimuth+.08*math.sin(i*1.8)
        outward=surface(angle);side=surface(angle-PI/2)
        env=np.interp(t,[v[0] for v in profile],[v[1] for v in profile])
        s=origin+direction*(height*t)+outward*(radius*env*.82)
        dd=unit(direction*.93+outward*.46)
        # A calyx matures from a dim plum/green base to a paler resin-covered tip.
        mat='Bud, resin tip' if (i%5==2 or t>.82) else ('Bud, calyx' if i%4!=0 else 'Bud, lower calyx')
        bh=radius*(.77+.18*math.sin(i*4.3));bw=radius*(.355+.072*math.cos(i*2.1))
        tuft(g,mat,s,dd,side,bh,bw)
        if lod=='hero' and i%3!=1:
            for sign in ((-1,1) if i%5==0 else (1,)):
                start=s+dd*(bh*.66)+outward*(bw*.58)+side*bw*.14*sign
                sway=side*sign
                points=[]
                for t2 in (0,.2,.4,.6,.8,1.):
                    points.append(start+direction*radius*(.47*t2+.085*math.sin(PI*t2))+
                                  outward*radius*(.39*math.sin(t2*PI*.77))+
                                  sway*radius*(.19*t2-.15*math.sin(PI*t2)))
                strip_tube(g,'Flower, copper thread' if i%3 else 'Flower, ripened thread',
                           points,[.021*radius,.022*radius,.018*radius,.013*radius,.008*radius,.002*radius],3)
        if lod=='hero' and i%4==0:
            out=unit(outward*.89+direction*.53)
            folded_leaf(g,'Leaf, sugar',s,out,side,radius*(1.26+.63*(1-t)),radius*.20,.22,False,False)

def make_plant(cv,lod):
    g=Mesh();rng=random.Random(cv.seed)
    for i,(name,kind) in enumerate([
            ('Leaf, mature fan','bloomLeaf'),('Leaf, upper fan','bloomLeaf'),('Leaf, sugar','bloomLeaf'),
            ('Leaf, stem','bloomStem'),('Bud, lower calyx','bloomFlower'),('Bud, calyx','bloomFlower'),
            ('Bud, resin tip','bloomFlower'),('Flower, copper thread','bloomPistil'),('Flower, ripened thread','bloomPistil')]):
        g.register(name,cv.tones[i],kind,kind=='bloomLeaf')
    g.register('Bud, inflorescence',cv.tones[5],'bloomFlower')
    h=cv.height;r=cv.spread
    origin=np.array([0.,-.018,0.])
    lean=radial(rng.uniform(0,TAU))*.060
    main_top=h-cv.flower_length
    def stalk(t):return origin+UP*main_top*t+lean*t*t
    stem=[stalk(i/4) for i in range(5)] if lod!='far' else [stalk(0),stalk(1)]
    strip_tube(g,'Leaf, stem',stem,
              [.026,.021,.016,.013,.009] if lod!='far' else [.024,.010],6 if lod=='hero' else 3)
    branches=[]
    for j in range(cv.branches):
        q=j/(cv.branches-1); ang=.75+cv.seed*.004+j*2.39996323+rng.uniform(-.14,.14)
        reach=r*(.95-.38*q)*rng.uniform(.88,1.09)
        if cv.name=='violet':reach*=1.17
        t=(.16+.50*q if cv.name=='violet' else .22+.51*q)
        y_end=h*(.47+.29*q+cv.vertical*.31)+h*rng.uniform(-.042,.04)
        if cv.name=='violet':y_end=h*(.57+.19*q)+h*rng.uniform(-.03,.03)
        if cv.name=='frost':y_end+=h*.05
        bh=cv.flower_length*(.60+.22*q)*rng.uniform(.88,1.08)
        w=cv.flower_width*(.83+.04*q)*rng.uniform(.88,1.11)
        d=radial(ang)
        root=stalk(t)
        target=origin+UP*(y_end-.09*bh)+d*reach+lean*q*.55
        knee=root+(target-root)*.57+d*reach*.12-UP*(.035*h)
        branches.append((j,ang,d,root,knee,target,bh,w,q))
    for j,ang,out,root,knee,target,bh,w,q in branches:
        fork=[root,knee,target] if lod!='far' else [root,target]
        rad=[.015,.011,.006] if lod!='far' else [.012,.007]
        strip_tube(g,'Leaf, stem',fork,rad,5 if lod=='hero' else 3)
        d=unit(UP+out*(.16+.26*(1.-q)) + radial(ang+PI/2)*math.sin(j)*.075)
        flower(g,target,d,bh,w,ang,lod,rng)
        # Young axillary flowers and an opposing pair of leaves sit below each tip.
        if (lod=='hero' and j%2==0) or (lod=='mid' and j%4==0):
            side=radial(ang-.8)
            base=knee+(target-knee)*.34
            top=base+side*(.14*r)+UP*(.12*bh)
            strip_tube(g,'Leaf, stem',[base,top],[.006,.003],4)
            flower(g,top,unit(UP*.85+side*.43),bh*.55,w*.71,ang+2.,lod,rng)
        tiers=(-.48,.04,.53,.83) if lod=='hero' else ((-.25,.26,.75) if lod=='mid' else (.20,))
        for ti,t in enumerate(tiers):
            for sign in (-1,1):
                seat=knee+(target-knee)*t if t>=0 else knee+(knee-root)*t
                a=ang+sign*(1.00+.18*math.cos(j*.93+t*5.))
                dirh=radial(a)
                y= q*.56+t*.38
                reach=.055+.035*(1-q)
                petiole=seat+dirh*reach+UP*reach*.22
                if lod!='far':strip_tube(g,'Leaf, stem',[seat,petiole],[.0047,.0027],4 if lod=='hero' else 3)
                span=(.255+.080*(1-q)+.045*(1-t))*(1.05 if cv.name=='violet' else 1)
                if cv.name=='honey':span*=1.13
                leaflets=7 if t<.7 else 5
                fan(g,'Leaf, mature fan' if t<.5 and q<.68 else 'Leaf, upper fan',petiole,a,span,cv.blade_width,
                    leaflets,y,.37+.74*t+.20*math.sin(j*1.71+sign),(.30+.32*t)*math.sin(j*2.1+sign*1.7+t),lod)
    # Central stem: several opposed pairs graduate toward the flowers; no leaf umbrellas at sand height.
    for j in range(cv.crown_levels):
        t=.18+j/(cv.crown_levels-1)*.67
        if lod=='far' and j not in (0,cv.crown_levels-1):continue
        for sign in (0,1):
            a=2.55+j*1.70+sign*PI
            seat=stalk(t);out=radial(a);reach=.10-.04*t
            petiole=seat+out*reach+UP*reach*.32
            if lod!='far':strip_tube(g,'Leaf, stem',[seat,petiole],[.006,.003],4)
            fan(g,'Leaf, mature fan' if t<.53 else 'Leaf, upper fan',petiole,a,.414*(1.-.34*t)*h**.18,
                cv.blade_width,9 if t<.5 and cv.name!='frost' else 7,t,.27+.95*t,.51*math.sin(j*1.4+sign),lod)
    d=unit(UP+lean*.72)
    flower(g,stalk(1),d,cv.flower_length,cv.flower_width*1.18,1.4,lod,rng)
    return g


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=Path(__file__).resolve().parents[1]/'assets')
    parser.add_argument('--manifest',type=Path)
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    image=paint_atlas();manifest={'units':'metres','axis':'Y-up; base at soil','models':{}}
    for cultivar in CULTIVARS:
        for lod,suffix in LEVELS.items():
            g=make_plant(cultivar,lod)
            name='bloom-'+cultivar.name+suffix
            stats=g.export(args.out/(name+'.glb'),image,cultivar.name,lod)
            manifest['models'][name]=stats
            print(name,stats['triangles'],'triangles;',stats['flowerHeads'],'flower heads;',stats['min'],stats['max'],flush=True)
    if args.manifest:
        args.manifest.parent.mkdir(parents=True,exist_ok=True)
        args.manifest.write_text(json.dumps(manifest,indent=2)+'\n')


if __name__=='__main__':main()
