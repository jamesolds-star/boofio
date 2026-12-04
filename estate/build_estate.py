"""Rebuild original estate models. Python 3, numpy and Pillow. Units are metres, Y is up."""
import io, json, math, random, struct
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

OUT=Path(__file__).resolve().parent/'assets'
rng=random.Random(1067)
tau=math.tau
cos,sin=math.cos,math.sin
def vec(*p): return np.array(p,dtype=float)
def norm(p):
    l=np.linalg.norm(p)
    return p/l if l>1e-9 else vec(0,1,0)
def linear(hexcol):
    rgb=[int(hexcol[i:i+2],16)/255 for i in (0,2,4)]
    return [(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for c in rgb]

# Each botanical, architectural and textile surface retains its own editable PBR material.
M={}
def mat(name,hexcol,metal=0,rough=.64,alpha=1,kind='ordinary'):
    M[name]=(linear(hexcol),metal,rough,alpha,kind)
for args in [
 ('Limestone, honey face','D2B38D'),('Limestone, shadow course','9C826D'),('Limestone, coping','E6D4AD'),
 ('Sandstone, amber brick','B58C63'),('Copper, heritage green','355047',.62,.34),
 ('Iron, bottle green','263E36',.5,.33),('Brass, worn','C9A45D',.73,.27),('Brass, sunlit edge','F6CE72',.63,.22),
 ('Glass, eau de nil','9BC0AC',.18,.18,.50,'glass'),('Glass, honey','EDC987',.14,.2,.43,'glass'),
 ('Glass, fern','749F93',.18,.22,.50,'glass'),('Interior foliage','305333'),
 ('Parasol, linen','EAD7A8'),('Parasol, stripe','BDA875'),('Trunk, furrow','564637'),
 ('Trunk, ridge','80664A'),('Trunk, lichen','A19566'),('Oak, twigs','584B37'),
 ('Oak, leaves','FFFFFF',0,.75,1,'oak'),('Leaf, underside','77985D'),('Leaf, jasmine','638C48'),
 ('Leaf, veins','9CAF6B'),('Flower, rose','C47EBA'),('Flower, lavender','9185BC'),
 ('Flower, pale','E9C1CF'),('Flower, heart','D69B57'),('Bud, resin','83A15F'),('Bud, pistil','C3845D'),
 ('Tee, enamel','25443B',.34,.35),('Box, clipped leaves','5D7840'),('Terracotta','A67660')]:
    mat(*args)
class Geometry:
    def __init__(self): self.tris=defaultdict(list)
    def tri(self,m,a,b,c,cols=None,norms=None,uv=None):
        a,b,c=map(np.asarray,(a,b,c))
        if norms is None:
            n=norm(np.cross(b-a,c-a));norms=(n,n,n)
        cols=cols or ((1,1,1),)*3;uv=uv or ((0,0),)*3
        self.tris[m].extend((p,n,col,t) for p,n,col,t in zip((a,b,c),norms,cols,uv))
    def quad(self,m,a,b,c,d,cols=None,norms=None,uv=None):
        for i,j,k in ((0,1,2),(0,2,3)):
            def subset(v):return tuple(v[q] for q in (i,j,k)) if v is not None else None
            self.tri(m,(a,b,c,d)[i],(a,b,c,d)[j],(a,b,c,d)[k],subset(cols),subset(norms),subset(uv))
    def box(self,m,x,y,z,w,h,d):
        P=[vec(x+i*w/2,y+j*h,z+k*d/2) for i,j,k in [(-1,0,-1),(1,0,-1),(1,1,-1),(-1,1,-1),(-1,0,1),(1,0,1),(1,1,1),(-1,1,1)]]
        for ids in ((0,3,2,1),(5,6,7,4),(0,4,7,3),(1,2,6,5),(3,7,6,2),(0,1,5,4)):self.quad(m,*[P[i] for i in ids])
    def tube(self,m,a,b,r,s=None,n=7):
        a,b=np.asarray(a),np.asarray(b);s=r if s is None else s
        axis=norm(b-a);side=norm(np.cross(axis,vec(1,0,0) if abs(axis[0])<.75 else vec(0,1,0)));forward=np.cross(side,axis)
        ring=[cos(t*tau/n)*side+sin(t*tau/n)*forward for t in range(n)]
        for i,one in enumerate(ring):
            two=ring[(i+1)%n]
            self.quad(m,a+r*one,b+s*one,b+s*two,a+r*two,norms=(one,one,two,two))
    def sweep(self,m,ps,r,n=7):
        for i in range(1,len(ps)):self.tube(m,ps[i-1],ps[i],r[i-1] if isinstance(r,list) else r,r[i] if isinstance(r,list) else r,n)
    def orb(self,m,at,scale,rings=5,sides=9,tint=None):
        center=np.asarray(at);r=np.asarray(scale)
        def point(j,k):
            p=vec(cos(j)*cos(k),sin(j),cos(j)*sin(k));return center+r*p,norm(p/r)
        for j in range(rings):
            for k in range(sides):
                local=[point(-math.pi/2+alt*math.pi/rings,az*tau/sides) for alt,az in ((j,k),(j+1,k),(j+1,k+1),(j,k+1))]
                pos,nn=zip(*local);self.quad(m,*pos,norms=nn,cols=(tint,)*4 if tint else None)
    def save(self,name,atlas=None):
        binary=bytearray();views=[];acc=[];materials=[];prims=[];images=[]
        def store(data,target=None):
            while len(binary)%4:binary.append(0)
            idx=len(views);v={'buffer':0,'byteOffset':len(binary),'byteLength':len(data)}
            if target:v['target']=target
            binary.extend(data);views.append(v);return idx
        def accessor(array,typ,component,target,normed=False):
            idx=len(acc);v={'bufferView':store(array.tobytes(),target),'componentType':component,'count':len(array),'type':typ}
            if normed:v['normalized']=True
            if typ=='VEC3' and component==5126:v.update(min=[float(i) for i in array.min(axis=0)],max=[float(i) for i in array.max(axis=0)])
            acc.append(v);return idx
        for name_m,rows in self.tris.items():
            rgb,metal,rough,alpha,kind=M[name_m]
            m={'name':name_m,'pbrMetallicRoughness':{'baseColorFactor':[*rgb,alpha],'metallicFactor':metal,'roughnessFactor':rough},
               'doubleSided':True,'extras':{'estateSurface':kind}}
            if kind=='glass':m['alphaMode']='BLEND'
            if kind=='oak':m['alphaMode']='MASK';m['alphaCutoff']=.44;m['pbrMetallicRoughness']['baseColorTexture']={'index':0}
            mi=len(materials);materials.append(m)
            uniq={};ps=[];ns=[];cs=[];ts=[];ii=[]
            for p,n,col,uv in rows:
                k=(*np.round(p,5),*np.round(n,4),*np.round(col,3),*np.round(uv,5))
                index=uniq.get(k)
                if index is None:
                    index=len(ps);uniq[k]=index;ps.append(p);ns.append(n);cs.append(col);ts.append(uv)
                ii.append(index)
            attrs={'POSITION':accessor(np.array(ps,dtype='<f4'),'VEC3',5126,34962),
                   'NORMAL':accessor(np.array(ns,dtype='<f4'),'VEC3',5126,34962)}
            if not np.all(np.asarray(cs)==1):attrs['COLOR_0']=accessor(np.array(np.column_stack((np.clip(cs,0,1),np.ones(len(cs))))*255+.5,dtype='u1'),'VEC4',5121,34962,True)
            if kind=='oak':attrs['TEXCOORD_0']=accessor(np.array(ts,dtype='<f4'),'VEC2',5126,34962)
            large=len(ps)>65535
            prims.append({'attributes':attrs,'material':mi,'indices':accessor(np.array(ii,dtype='<u4' if large else '<u2'),'SCALAR',5125 if large else 5123,34963)})
        doc={'asset':{'version':'2.0','generator':'Caddie Club / Estate Atelier'},'scene':0,'scenes':[{'nodes':[0]}],
             'nodes':[{'mesh':0,'name':name}], 'meshes':[{'name':name,'primitives':prims}], 'materials':materials,'bufferViews':views,'accessors':acc}
        if atlas:
            buf=io.BytesIO();atlas.save(buf,format='PNG',optimize=True);idx=store(buf.getvalue());doc['images']=[{'bufferView':idx,'mimeType':'image/png'}];doc['textures']=[{'source':0}]
        doc['buffers']=[{'byteLength':len(binary)}]
        js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4);binary+=b'\0'*((-len(binary))%4)
        head=struct.pack('<4sII',b'glTF',2,28+len(js)+len(binary))
        (OUT/(name+'.glb')).write_bytes(head+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
        print(name,sum(len(v)//3 for v in self.tris.values()),len(binary),flush=True)

C='Copper, heritage green';D='Iron, bottle green';B='Brass, worn';G='Brass, sunlit edge';S='Limestone, honey face';L='Limestone, coping';T='Limestone, shadow course'
def crest(g,x,y,z,r,material=G):
    # Seven lanceolate leaflets, folded on a bright central rib.
    for i in range(-3,4):
        angle=i*.36;le=r*(1-.11*abs(i));w=le*.125
        axis=vec(sin(angle),cos(angle),0);right=vec(cos(angle),-sin(angle),0)
        base=vec(x,y,z);tip=base+axis*le;mid=base+axis*le*.49;ridge=mid+vec(0,0,-.035*r)
        for sign in [-1,1]:
            edge=mid+right*w*sign;g.tri(material,base,edge,ridge);g.tri(material,ridge,edge,tip)
    g.tube(material,(x,y+.04*r,z),(x-.08*r,y-.18*r,z),.027*r,.02*r,5)

def conservatory():
    g=Geometry()
    def arch(cx,z0,z1,r,eave,bays,segments,main):
        surface=['Glass, eau de nil','Glass, honey','Glass, fern']
        for side in (-1,1):
            x=cx+r*side
            g.box(T,x,0,(z0+z1)/2,.48,1.0,z1-z0)
            g.box(L,x,.91,(z0+z1)/2,.58,.22,z1-z0+.15)
            for k in range(bays):
                a=z0+(z1-z0)*k/bays;b=z0+(z1-z0)*(k+1)/bays
                g.quad(surface[(k+int(side))%3],(x,1,a),(x,eave,a),(x,eave,b),(x,1,b))
                g.tube(C,(x,.97,a),(x,eave+.08,a),.105,n=8)
                g.tube(B,(x,1,(a+b)/2),(x,eave,(a+b)/2),.032,n=5)
                for f in (.25,.75):
                    z=a+(b-a)*f
                    g.tube(C,(x,1.0,z),(x,eave,z),.009,n=4)
            for h in np.arange(1.31,eave-.08,.38):
                g.tube(C,(x,h,z0),(x,h,z1),.008,n=4)
            for h in (1.2,eave*.64,eave-.12):g.tube(C,(x,h,z0),(x,h,z1),.065,n=6)
        rise=r if main else r*.67
        def pt(k,z):return vec(cx+r*cos(k),eave+rise*sin(k),z)
        for k in range(bays):
            a=z0+(z1-z0)*k/bays;b=z0+(z1-z0)*(k+1)/bays
            for j in range(segments):
                u=j*math.pi/segments;v=(j+1)*math.pi/segments
                g.quad('Glass, eau de nil' if j<segments*.66 else 'Glass, fern',pt(u,a),pt(v,a),pt(v,b),pt(u,b))
                g.tube(C,pt(u,a),pt(u,b),.05,n=5)
                if k==0:g.tube(C,pt(u,a),pt(v,a),.14,n=8)
                g.tube(C,pt(u,b),pt(v,b),.10,n=6)
                g.tube(B,pt(u,(a+b)/2),pt(v,(a+b)/2),.027,n=5)
        for zface in (z0,z1):
            # Front fanlights with radial glazing and a secondary concentric iron arch.
            front=zface+(-.03 if zface==z0 else .03)
            for j in range(segments):
                a=j*math.pi/segments;b=(j+1)*math.pi/segments
                center=vec(cx,eave,front)
                g.tri('Glass, eau de nil' if zface==z0 else surface[(j//4)%3],center,pt(a,front),pt(b,front))
                g.tube(C,center,pt(a,front),.057 if main else .047,n=6)
                g.tube(B,center+(pt(a,front)-center)*.74,center+(pt(b,front)-center)*.74,.045,n=5)
            for j in range(-4,4):
                x0=cx+r*j/4;x1=cx+r*(j+1)/4
                g.quad('Glass, honey' if zface==z0 and abs(j)<3 else surface[(j+1)%3],(x0,1,front),(x1,1,front),(x1,eave,front),(x0,eave,front))
                g.tube(C,(x0,.04,front),(x0,eave,front),.09,n=6)
                # Human-scale glazing bars sit proud of the principal iron bays.
                # The whole building has a 4.65x instance scale on the course.
                offset=front+(-.019 if zface==z0 else .019)
                for f in (.25,.50,.75):
                    x=x0+(x1-x0)*f
                    g.tube(C,(x,1.,offset),(x,eave,offset),.009,n=4)
            for h in np.arange(1.31,eave-.08,.38):
                g.tube(C,(cx-r,h,offset),(cx+r,h,offset),.008,n=4)
            g.tube(C,(cx-r,eave,front),(cx+r,eave,front),.13,n=8)
            g.tube(C,(cx-r,eave*.63,front),(cx+r,eave*.63,front),.075,n=6)
            g.box(T,cx,0,zface,2*r,.66,.64)
        # Delicate spines and a pierced crest along the ridge.
        ridge=eave+rise
        g.tube(B,(cx,ridge+.13,z0-.12),(cx,ridge+.13,z1+.13),.11,n=7)
        for i in range(bays*2+1):
            z=z0+(z1-z0)*i/(bays*2)
            h=.49 if i not in (0,bays*2) else 1.05
            g.tube(D,(cx,ridge,z),(cx,ridge+h,z),.11,.023,7)
            if i<bays*2:g.tube(B,(cx,ridge+.30,z),(cx,ridge+.11,z+(z1-z0)/(bays*2)*.5),.03,n=4)
    arch(0,-5.6,8.8,5.25,6.1,7,16,True)
    arch(-10.25,-2.8,7.8,5.12,3.55,5,14,False);arch(10.25,-2.8,7.8,5.12,3.55,5,14,False)
    # Massive portal, recessed pair of bronze and glass doors, carved architrave.
    z=-5.81;rr=1.82;cy=3.15
    for x in (-rr,rr):g.box(S,x,0,z,.43,cy,.52);g.box(L,x-.0,cy-.10,z,.68,.25,.60)
    for k in range(16):
        a=k*math.pi/16;b=(k+1)*math.pi/16
        def ap(r,q):return (r*cos(q),cy+r*sin(q),z-.21)
        g.quad(L,ap(rr+.22,a),ap(rr+.22,b),ap(rr-.13,b),ap(rr-.13,a))
    g.box(C,0,0,z,3.24,3.3,.21)
    for x in (-.77,.77):g.box('Glass, honey',x,.19,z-.145,1.32,2.86,.05);g.tube(B,(x,1.05,z-.2),(x,1.6,z-.2),.044,n=7)
    crest(g,0,6.14,-5.84,2.10)
    for z in (-5.6,1.7,8.8):
        g.tube(D,(0,11.28,z),(0,12.53,z),.12,.07,9)
        g.orb(B,(0,12.2,z),(.19,.21,.19));g.tube(G,(0,12.4,z),(0,12.96,z),.095,.006,7)
    # Crown lantern over the front crossing. Silhouette, layered cornices and
    # openings remain legible from the tee, while the ribs resolve on approach.
    za=-3.7
    def lantern_ring(material,y,r,yy,rr):
        g.tube(material,(0,y,za),(0,yy,za),r,rr,12)
    lantern_ring(C,10.89,1.00,11.46,.92)
    lantern_ring(B,11.46,1.02,11.63,1.12)
    lantern_ring(D,11.63,1.10,11.77,.85)
    mat('Lantern, amber panes','F3C987',.07,.32)
    lantern_ring('Lantern, amber panes',11.76,.77,12.56,.75)
    for j in range(8):
        a=j*tau/8
        g.tube(C,(.79*cos(a),11.73,za+.79*sin(a)),(.77*cos(a),12.62,za+.77*sin(a)),.078,n=6)
    lantern_ring(B,12.55,.85,12.68,1.10)
    for (y,r),(yy,rr) in zip([(12.68,1.11),(12.85,.92),(13.12,.63),(13.42,.37)],[(12.85,.92),(13.12,.63),(13.42,.37),(13.77,.08)]):
        lantern_ring(C,y,r,yy,rr)
        for j in range(8):
            a=j*tau/8
            g.tube(B,(r*cos(a),y,za+r*sin(a)),(rr*cos(a),yy,za+rr*sin(a)),.024,n=5)
    g.orb(B,(0,13.82,za),(.13,.14,.13))
    g.tube(G,(0,13.9,za),(0,14.37,za),.041,.007,6)
    # The narthex has an iron arch with radial glazing and a smaller portal set
    # into the opening. Standing away from the glazed hall gives its entrance depth.
    front=-6.37
    for side in (-1,1):
        x=side*2.02
        g.box(S,x,0,front,.29,.35,.45)
        g.box(C,x,.34,front,.24,3.02,.35)
        g.box(B,x,3.34,front,.39,.15,.49)
        g.tube(D,(x,3.48,front),(x,3.48,z),.15,n=7)
    for j in range(18):
        a=math.pi*j/18;b=math.pi*(j+1)/18
        for r,thick,material in [(2.04,.095,D),(1.92,.047,B),(1.72,.053,C)]:
            g.tube(material,(r*cos(a),3.47+r*sin(a),front),(r*cos(b),3.47+r*sin(b),front),thick,n=7)
        if j%2==0:
            g.tube(C,(1.72*cos(a),3.47+1.72*sin(a),front),(2.04*cos(a),3.47+2.04*sin(a),front),.045,n=6)
    mat('Orangery, sunlit apricot','E4B067')
    mat('Orangery, shaded wood','755438')
    # Opaque inner jambs, warm floor and broken rows of sunlit wall behind the
    # house establish real parallax and a canvas for narrow glazing bars.
    g.box('Orangery, sunlit apricot',0,.10,1.2,28.,.11,10.)
    for j in range(-7,8):
        x=j*2.; hh=4.35 if abs(x)<5 else 2.85
        g.box('Orangery, sunlit apricot' if j%4!=1 else 'Orangery, shaded wood',x,.28,4.8,1.85,hh,.22)
    for side in (-1,1):
        for j in range(8):
            x=side*(4.95+j*1.43)
            g.box(C,x,.88,-2.94,.085,2.35,.11)
            g.box(B,x,3.22,-2.95,.22,.09,.17)
    # Silhouetted citrus/orangery greenery remains visible through the panes.
    for i in range(21):
        x=rng.uniform(-14.7,14.7);z=rng.uniform(-1.9,7.5);h=rng.uniform(1.5,3.3)
        g.box('Terracotta',x,0,z,.52,.65,.52);g.tube('Trunk, ridge',(x,.56,z),(x,h,z),.08,.05)
        g.orb('Interior foliage',(x,h,z),(.66,.75,.65),4,7)
    # Italian cypress on the terrace ends. Five staggered profile rings break
    # into overlapping sprays, so their narrow silhouettes survive the long shot.
    cypress=random.Random(9357)
    mat('Yew, cypress shadow','394B32');mat('Yew, cypress sprays','61763E')
    for x,z,h,rad in [(-18.4,2.4,8.8,.88),(-17.7,6.9,10.2,1.01),(-15.5,7.2,7.6,.68),
                       (-6.4,7.1,9.1,.81),(6.8,7.4,9.7,.76),(15.6,7.5,7.9,.74),
                       (17.4,6.4,10.6,1.0),(18.6,1.1,8.2,.81)]:
        g.tube('Trunk, furrow',(x,0,z),(x,h*.31,z),.13,.083,7)
        tilt=cypress.uniform(-.13,.15)
        turns=[(0.10,.17),(.21,.83),(.42,1.),(.62,.78),(.83,.39),(.985,.018)]
        phases=[cypress.uniform(0,6) for _ in range(4)]
        def profile(t):return float(np.interp(t,[q[0] for q in turns],[q[1] for q in turns]))
        def crownpt(hh,az,r):
            r*=1+.074*sin(az*7+hh*3.+phases[0])+.073*sin(az*3-hh*5.+phases[1])
            return vec(x+hh*tilt+cos(az)*r,hh*h,z+.12*hh+sin(az)*r)
        for level in range(15):
            a=.10+.89*level/15;b=.10+.89*(level+1)/15
            for j in range(14):
                az=j*tau/14;aa=az+tau/14
                pa=crownpt(a,az,rad*profile(a));pb=crownpt(a,aa,rad*profile(a))
                pc=crownpt(b,aa,rad*profile(b));pd=crownpt(b,az,rad*profile(b))
                g.quad('Yew, cypress shadow',pa,pb,pc,pd)
                if level>12 or cypress.random()<.33:continue
                az+=(aa-az)*.40
                outer=crownpt(a+.045,az,rad*profile(a)*1.10)
                tip=crownpt(min(.995,b+.078),az+.045,rad*profile(b)*1.13)
                g.tri('Yew, cypress sprays',pa,outer,tip)
                g.tri('Yew, cypress sprays',outer,pb,tip)
    g.save('glasshouse')

def terrace():
    rng=random.Random(1067)
    g=Geometry()
    g.box(T,0,-4.8,0,39,4.8,20)
    for y,w,d,h,m in [(-2.25,39.7,20.6,.20,L),(-1.95,39.25,20.2,.13,S),(-.44,39.4,20.44,.25,'Sandstone, amber brick'),(-.18,39.65,20.62,.23,L)]:
        g.box(m,0,y,0,w,h,d)
    # The building is deliberately monumental. Keep each visible block in human
    # scale in spite of its 4.65x instance transform (0.19 units is 88 cm).
    faceStone=['Limestone, Cotswold','Limestone, buff field','Limestone, honey dress','Limestone, warm sill']
    for name,colour in zip(faceStone,['BB9A75','BFA180','C3A582','C7AD89']):mat(name,colour,rough=.81)
    for wall in ('front','left','right'):
        lower,upper=(-19.52,19.52) if wall=='front' else (-9.99,9.99)
        for row in range(13):
            y=-2.65+row*.19
            u=lower
            while u<upper-.020:
                width=min(upper-u,rng.uniform(.27,.54))
                if width<.015:break
                gap=.008
                end=u+width-gap
                ytop=y+.184
                protrude=rng.uniform(.003,.011)
                def tile(x,h):
                    if wall=='front': return vec(x,h,-10.025-protrude)
                    return vec((-1 if wall=='left' else 1)*(19.516+protrude),h,x)
                material=rng.choices(faceStone,[6,8,5,2])[0]
                patina=.89+rng.random()*.09
                g.quad(material,tile(u,y),tile(u,ytop),tile(end,ytop),tile(end,y),
                       cols=((patina*.90,patina*.89,patina*.81),(patina,patina,patina*.96),
                             (patina,patina,patina*.96),(patina*.94,patina*.92,patina*.87)))
                u+=width
    # The hall and deck share a monumental scale. Size details that people use
    # in installed metres and transform them into the deck's local coordinates.
    scale=4.65
    deck=.05  # Top of the last limestone coping course.
    foot=-2.39
    steps=64
    landings={16,32,48}
    run=4.68*scale
    tread=(run-1.12*len(landings))/(steps-len(landings))
    z=-14.65
    mat('Limestone, recessed riser','897669',rough=.89)
    mat('Limestone, tread edge','C7B28F',rough=.83)
    mat('Limestone, stair joint','A79073',rough=.91)
    for i in range(1,steps+1):
        depth=(1.12 if i in landings else tread)/scale
        top=foot+(deck-foot)*i/steps
        front=z+depth*.5
        g.box(L,0,foot-.035,front,5.84,top-foot+.035,depth+.0012)
        # The undercut on each step is shaded even when the low sun strikes
        # its tread. Use an actual riser face and a projecting rounded lip.
        face=z-.0014
        low=top-(deck-foot)/steps
        g.quad('Limestone, recessed riser',(-2.919,low,face),(-2.919,top-.005,face),
               (2.919,top-.005,face),(2.919,low,face))
        g.box('Limestone, tread edge',0,top-.007,face+.002,5.84,.007,.013)
        # The joints alternate, as on the adjoining terrace masonry.
        joint_z=(z+depth/2)
        for j in range(-5,6):
            x=j*.54+(.21 if i%2 else 0)
            if abs(x)<2.90:
                g.box('Limestone, stair joint',x,top+.0004,joint_z,.003,.0005,depth-.0005)
        for x in [-3.01,3.01]:
            g.box(S,x,foot-.035,front,.19,top-foot+.135,depth+.0012)
            g.box(L,x,top+.10,front,.22,.025,depth+.0012)
        z+=depth
    def balustrade(ax,az,bx,bz):
        vx,vz=bx-ax,bz-az
        span=math.hypot(vx,vz)*scale
        bays=max(1,round(span/3.45))
        balusters=max(2,round(span/bays/.42))
        n=bays*balusters
        def rail(m,base,height,width):
            if ax==bx:g.box(m,ax,deck+base/scale,(az+bz)/2,width/scale,height/scale,abs(vz))
            else:g.box(m,(ax+bx)/2,deck+base/scale,az,abs(vx),height/scale,width/scale)
        rail(S,0,.15,.31)
        rail(L,.955,.12,.29)
        rail(L,1.065,.075,.34)
        for j in range(n+1):
            t=j/n;x=ax+vx*t;z=az+vz*t
            if j%balusters==0:
                g.box(S,x,deck,z,.37/scale,1.09/scale,.37/scale)
                g.box(L,x,deck+1.09/scale,z,.43/scale,.14/scale,.43/scale)
                g.orb(L,(x,deck+1.265/scale,z),(.062/scale,.074/scale,.062/scale),4,7)
            else:
                profile=[(.14,.14),(.22,.14),(.37,.074),(.56,.125),(.67,.122),(.865,.060),(.925,.101),(.966,.11)]
                for (y,r),(yy,rr) in zip(profile,profile[1:]):
                    g.tube(L,(x,deck+y/scale,z),(x,deck+yy/scale,z),r/scale,rr/scale,6)
    for a,b in [(-19.35,-3.2),(3.2,19.35)]:balustrade(a,-10, b,-10)
    for x in (-19.35,19.35):balustrade(x,-10,x,8)
    from estate_garden import register_garden, terrace_climbers
    register_garden(mat)
    terrace_climbers(g).save('balustrade-terrace')
def parasol():
    g=Geometry();n=12
    g.tube('Trunk, ridge',(0,0,0),(0,2.70,0),.04,.032,9)
    g.tube(D,(0,.01,0),(0,.095,0),.29,.23,12)
    for i in range(n):
        a=tau*i/n;b=tau*(i+1)/n
        def pt(r,h,t):return vec(cos(t)*r,h,sin(t)*r)
        m='Parasol, linen' if i%2 else 'Parasol, stripe'
        g.tri(m,(0,2.78,0),pt(.72,2.68,a),pt(.72,2.68,b))
        g.quad(m,pt(.72,2.68,a),pt(1.48,2.32,a),pt(1.48,2.32,b),pt(.72,2.68,b))
        g.tri(m,pt(1.48,2.32,a),pt(1.37,2.20,(a+b)/2),pt(1.48,2.32,b))
        g.tube(B,(0,2.59,0),pt(1.48,2.32,a),.024,.014,5)
    g.tube(B,(0,2.75,0),(0,2.91,0),.047,.015,7)
    g.tube('Trunk, ridge',(0,.66,0),(0,.72,0),.55,.55,14)
    for a in (0,2.15,4.27):
        x,z=cos(a)*.82,sin(a)*.82
        g.box('Parasol, stripe',x,.39,z,.32,.055,.34)
        for dx in (-.14,.14):
            g.tube(C,(x+dx,.00,z-.11),(x+dx,.4,z+.12),.021,n=5)
            g.tube(C,(x+dx,.00,z+.12),(x+dx,.4,z-.11),.021,n=5)
    g.save('terrace-parasol')

def oak_atlas():
    # Original four transparent oak sprays: branches, lobed individual leaves, visible interstices.
    page=Image.new('RGBA',(768,768));sz=384
    for cell in range(4):
        im=Image.new('RGBA',(sz,sz));dr=ImageDraw.Draw(im);r=random.Random(604+cell*61)
        def leaf(x,y,a,l,w,t):
            ax,ay=cos(a),sin(a);sx,sy=-ay,ax
            outline=[(0,0),(.11,.24),(.17,.16),(.25,.64),(.30,.70),(.34,.33),(.43,.92),(.48,.98),(.53,.48),(.64,1),(.72,.79),(.74,.39),(.83,.66),(.90,.48),(.91,.2),(1,0)]
            A=[(x+ax*u*l+sx*v*w,y+ay*u*l+sy*v*w) for u,v in outline]
            B=[(x+ax*u*l-sx*v*w*.88,y+ay*u*l-sy*v*w*.88) for u,v in outline]
            green=(int(45+91*t),int(68+88*t),int(29+31*t),255)
            dr.polygon(A+B[::-1],fill=green)
            dr.polygon(B+[(x,y)],fill=tuple(max(0,int(c*.82)) for c in green[:3])+(255,))
            if l>16:dr.line((x,y,x+ax*l*.84,y+ay*l*.84),fill=(int(74+68*t),int(92+73*t),int(34+39*t),225),width=1)
        def sprig(x,y,a,l,level):
            ex=x+cos(a)*l;ey=y+sin(a)*l
            dr.line((x,y,ex,ey),fill=(83,76,41,255),width=max(1,level))
            n=6 if level>1 else 5
            for j in range(1,n+1):
                t=(j+r.uniform(-.13,.11))/(n+1);px=x+(ex-x)*t;py=y+(ey-y)*t
                for sign in [-1,1]:
                    d=a+sign*r.uniform(.42,1.13)
                    if level>1:sprig(px,py,d,l*r.uniform(.36,.62)*(1-.20*t),level-1)
                    else:leaf(px,py,d+r.uniform(-.20,.20),r.uniform(14,33),r.uniform(4.6,8.5),r.uniform(.06,1))
            if level==1:leaf(ex,ey,a,r.uniform(18,29),6,r.random())
        sprig(186,357,-1.54,235,3)
        page.alpha_composite(im,((cell%2)*sz,(cell//2)*sz))
    return page

def oak(atlas):
    g=Geometry();r=random.Random(17390)
    def bark(points,radii,detail):
        rings=[];N=16 if detail else 8
        for i,(p,rr) in enumerate(zip(points,radii)):
            p=np.asarray(p);a=norm(np.asarray(points[min(i+1,len(points)-1)])-np.asarray(points[max(0,i-1)]))
            side=norm(np.cross(a,vec(0,0,1) if abs(a[2])<.85 else vec(1,0,0)));up=norm(np.cross(side,a))
            rings.append([p+(side*cos(j*tau/N)+up*sin(j*tau/N))*rr*(1+.098*sin(j*4.6+i*.27)+.06*cos(j*1.73)) for j in range(N)])
        for i in range(len(points)-1):
            for j in range(N):
                m='Trunk, ridge' if j%4==1 else 'Trunk, furrow'
                g.quad(m,rings[i][j],rings[i+1][j],rings[i+1][(j+1)%N],rings[i][(j+1)%N])
                if detail and j%2==0:
                    a,b,c,d=rings[i][j],rings[i+1][j],rings[i+1][(j+1)%N],rings[i][(j+1)%N]
                    g.quad('Trunk, ridge' if j%6 else 'Trunk, lichen',a*.7+d*.3,b*.75+c*.25,b*.71+c*.29,a*.62+d*.38)
    branches=[]
    bark([vec(0,-.07,0),vec(.10,.55,.06),vec(.18,1.6,.18),vec(-.12,2.45,.28),vec(-.35,3.35,.27),vec(-.06,4.24,.38)],[.83,.61,.51,.48,.43,.32],True)
    for j in range(8):
        a=j*tau/8+.16;dx,dz=cos(a),sin(a)
        bark([vec(.08,.58,.10),vec(dx*.56,.25,dz*.56),vec(dx*1.15,.085,dz*1.13),vec(dx*1.75,.012,dz*1.79)],[.26,.22,.14,.028],False)
    def branch(p,d,length,rad,level):
        change=vec(r.uniform(-.23,.23),r.uniform(-.12,.20),r.uniform(-.22,.24))
        dirs=[norm(d+f*change+vec(0,.08*f,0)) for f in (0,.6,1.5)]
        ps=[p]
        for v in dirs:ps.append(ps[-1]+v*length/3)
        bark(ps,[rad,rad*.80,rad*.60,rad*.32],level>=2)
        if level<=0:
            branches.append((ps[2],ps[3],length));return
        for j,t in enumerate((.58,.89,1.)):
            pt=ps[2] if j==0 else ps[-1];direction=dirs[-1]
            ang=math.atan2(direction[2],direction[0])+(-1,1,.12)[j]*r.uniform(.46,1.13)
            rise=r.uniform(.19,.85) if level>1 else r.uniform(.15,1.12)
            v=norm(vec(cos(ang),rise,sin(ang)))
            branch(pt,v,length*r.uniform(.48,.73),rad*(.50 if j<2 else .57),level-1)
    for j in range(7):
        a=j*tau/7+.22
        branch(vec(-.18+(j%2)*.09,2.55+.21*j,.25),norm(vec(cos(a),r.uniform(.41,.97),sin(a))),r.uniform(2.0,3.10),.30 if j%2 else .36,2)
    for j,(begin,end,length) in enumerate(branches):
        for k in range(6):
            ang=r.uniform(0,tau);offset=vec(cos(ang)*r.uniform(.16,1.02),r.uniform(-.20,.66),sin(ang)*r.uniform(.15,1.02))
            c=end+offset;w=r.uniform(.80,1.32);h=r.uniform(.85,1.35)
            edge=vec(cos(ang),r.uniform(-.13,.13),sin(ang))*w
            up=norm(vec(cos(ang+1.57)*r.uniform(.12,.82),r.uniform(.27,1),sin(ang+1.57)*r.uniform(.12,1)))*h
            cell=(j+k)%4;u=(cell%2)/2;v=(cell//2)/2
            t=min(1,.54+.10*(c[1]-5)+r.uniform(-.10,.12));col=(t,t,min(1,t*1.02))
            g.quad('Oak, leaves',c-edge-up,c+edge-up,c+edge+up,c-edge+up,cols=(col,)*4,uv=((u,v+.5),(u+.5,v+.5),(u+.5,v),(u,v)))
    g.save('estate-oak',atlas)

def plants(compact=False):
    from estate_garden import register_garden, fan_plant
    register_garden(mat)
    fan_plant(Geometry(),compact).save('seven-leaf-border-lod' if compact else 'seven-leaf-border')

def flowers(low=False):
    from estate_garden import register_garden, foxgloves
    register_garden(mat)
    foxgloves(Geometry(),low).save('foxglove-bed-lod' if low else 'foxglove-bed')

def marker():
    g=Geometry();R=.165;h=.117
    def outline(size):
        return [(-size,0),(size,0),(size,h)]+[(size*cos(j*math.pi/18),h+size*sin(j*math.pi/18)) for j in range(1,19)]
    cross=outline(R)
    for i,p in enumerate(cross):
        q=cross[(i+1)%len(cross)]
        P=lambda u,z:vec(u[0],u[1]+.019,z)
        g.quad(B,P(p,-.056),P(q,-.056),P(q,.056),P(p,.056))
        g.tri('Tee, enamel',(0,h,-.060),P(q,-.060),P(p,-.060))
        g.tri('Tee, enamel',(0,h,.060),P(p,.060),P(q,.060))
        g.tube(G,P(p,-.062),P(q,-.062),.009,n=6);g.tube(B,P(p,.062),P(q,.062),.008,n=6)
    g.box(B,0,.003,0,.39,.025,.163)
    crest(g,0,.071,-.070,.150)
    g.save('estate-tee-marker')
if __name__=='__main__':
    OUT.mkdir(exist_ok=True)
    conservatory();terrace();parasol();oak(oak_atlas());plants();plants(True);flowers();flowers(True);marker()

def nursery():
    g=Geometry()
    points=[(-.02,.29),(.04,.32),(.10,.33),(.37,.38),(.43,.405),(.485,.405),(.50,.366)]
    for i,((h,r),(k,s)) in enumerate(zip(points,points[1:])):
        g.tube(G if i in (0,4,5) else 'Tee, enamel',(0,h,0),(0,k,0),r,s,24)
    for j in range(24):
        a=j*tau/24
        g.tube(B,(.317*cos(a),.06,.317*sin(a)),(.376*cos(a),.38,.376*sin(a)),.006,.008,5)
    for j in range(24):
        a=j*tau/24;b=(j+1)*tau/24
        g.tri('Trunk, furrow',(0,.465,0),(.366*cos(a),.47,.366*sin(a)),(.366*cos(b),.47,.366*sin(b)))
    crest(g,0,.14,-.376,.155);g.save('nursery-planter')
    for name,size,tiers in [('nursery-seedling',.34,2),('nursery-fan',.85,4)]:
        g=Geometry()
        g.tube('Leaf, jasmine',(0,0,0),(.035,size,0),.020*size,.009*size,7)
        for j in range(tiers):
            for side in [0,1]:
                a=side*math.pi+j*2.4-.32
                h=size*(.28+.52*j/max(1,tiers-1));p=vec(.03*h,h,0);branch=vec(cos(a),.16,sin(a))
                start=p+branch*(size*.24);g.tube('Leaf, jasmine',p,start,.012*size,.006*size,5)
                n=0 if j==0 and tiers==2 else 1 if tiers==2 else 2
                for i in range(-n,n+1):
                    az=a+i*.43;length=(.48-.072*abs(i))*size*(.90 if j==tiers-1 else 1.)
                    axis=vec(cos(az),.22,sin(az));trans=vec(-sin(az),0,cos(az));width=length*(.30 if j==0 and tiers==2 else .125)
                    def leaf(t,k):
                        return start+axis*t*length+vec(0,length*.20*sin(t*math.pi),0)+trans*width*k
                    edge=[(0,0),(.14,.52),(.27,.48),(.32,.86),(.45,.76),(.5,1),(.63,.66),(.71,.66),(.83,.34),(1,0)]
                    for (u,w),(v,vw) in zip(edge,edge[1:]):
                        for sign in [-1,1]:
                            g.quad('Leaf, jasmine' if sign>0 else 'Leaf, underside',leaf(u,w*sign),leaf(v,vw*sign),
                             leaf(v,0)+vec(0,.026*length*sin(math.pi*v),0),leaf(u,0)+vec(0,.026*length*sin(math.pi*u),0))
        g.save(name)
if __name__=='__main__':nursery()
