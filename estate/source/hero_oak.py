"""Build the mature park oak used at the Glasshouse Estate tee. Coordinates in metres, Y up."""
import io
import json
import math
from pathlib import Path
import random
import struct
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

RNG = random.Random(62017)
TAU = 2 * math.pi

def v(x,y,z):
    return np.array((x,y,z),dtype=float)

def norm(x):
    length = np.linalg.norm(x)
    return x / length if length else np.zeros(3)

def basis(tangent):
    axis = v(0,1,0) if abs(tangent[1])<.86 else v(0,0,1)
    a = norm(np.cross(tangent,axis))
    return a,norm(np.cross(tangent,a))

class Mesh:
    """Indexed triangles with authored vertex colour, tangent-continuous normals and optional UV."""
    def __init__(self):
        self.pos=[];self.normal=[];self.color=[];self.uv=[];self.indices=[]
    def point(self,p,n,c,uv=(0,0)):
        self.pos.append(p)
        self.normal.append(n)
        self.color.append(c)
        self.uv.append(uv)
        return len(self.pos)-1
    def tri(self,a,b,c):
        self.indices.extend((a,b,c))

def spline(samples):
    p=[np.asarray(x,dtype=float) for x in samples]
    def evaluate(t):
        k=min(len(p)-2,int(t)); u=t-k
        a,b,c,d=p[max(0,k-1)],p[k],p[k+1],p[min(len(p)-1,k+2)]
        return .5*((2*b)+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u)
    return evaluate

def bark(mesh,points,rad,sides=12,per_segment=4,seed=0):
    path=spline(points)
    sizes=spline(rad)
    rings=(len(points)-1)*per_segment+1
    previous=None
    rnd=random.Random(930+seed)
    h=np.array([rnd.uniform(0,TAU) for _ in range(6)])
    start=len(mesh.pos)
    for i in range(rings):
        t=i/per_segment
        origin=path(t)
        tangent=norm(path(min(len(points)-1,t+.002))-path(max(0,t-.002)))
        if previous is None:
            side,_=basis(tangent)
        else:
            side=norm(previous-tangent*np.dot(previous,tangent))
        across=norm(np.cross(tangent,side))
        previous=side
        radius=max(.007,sizes(t))
        for j in range(sides+1):
            theta=j*TAU/sides
            d=side*math.cos(theta)+across*math.sin(theta)
            twisting=.21*math.sin(t*.84+h[0])+.08*t
            ribs=(.064*math.cos(5*(theta+twisting)+h[1])+.047*math.sin(8*(theta+twisting*.7)+h[2])+
                  .037*math.cos(3*theta-.6*t+h[3]))
            base_flare=(max(0,1-origin[1]/1.7)*.24*max(0,math.cos(7*theta+h[2])) if seed==0 else 0.)
            radiusj=radius*(1+ribs+base_flare)
            slope=(-.320*math.sin(5*(theta+twisting)+h[1])+.376*math.cos(8*(theta+twisting*.7)+h[2])-.111*math.sin(3*theta-.6*t+h[3]))
            edge=-side*math.sin(theta)+across*math.cos(theta)
            n=norm(d-.56*slope*edge)
            upfacing=max(0.,n[1])
            warm=.52+.25*math.cos(3*(theta+twisting)+h[1])+.12*math.cos(5*theta-t+h[0])
            shade=.72+.27*warm+.15*ribs
            c=np.array((.345,.284,.218))*shade
            c+=np.array((.012,.026,.002))*upfacing
            mesh.point(origin+d*radiusj,n,c,(theta/TAU,(origin[1]+t*.28)))
    for i in range(rings-1):
        for j in range(sides):
            a=start+i*(sides+1)+j;b=a+1
            mesh.tri(a,b,a+sides+1);mesh.tri(b,b+sides+1,a+sides+1)
    center=mesh.point(path(len(points)-1),tangent,(.27,.19,.12))
    for j in range(sides):
        mesh.tri(start+(rings-1)*(sides+1)+j,start+(rings-1)*(sides+1)+j+1,center)

# Trunk, lower trunk folds and long irregular boughs rather than a rotationally repeated skeleton.
SPINE=[(0,-.22,0),(.15,.9,.05),(.49,2.18,.10),(.79,3.53,.24),(1.04,4.65,.04),
       (1.62,5.94,-.24),(2.02,7.23,-.65),(1.98,8.67,-.71),(2.86,10.19,-1.16),(3.11,11.03,-1.3)]
RAD=[1.16,.94,.78,.71,.63,.48,.35,.26,.13,.045]
BRANCHES=[
 ([(-.1,1.63,.12),(-.63,2.69,.34),(-1.38,3.83,.71),(-1.91,5.20,1.16),(-2.48,6.07,1.48),(-3.54,7.06,1.84),(-4.00,8.23,2.12)], [.52,.47,.39,.28,.22,.13,.045]),
 ([(.74,3.55,.03),(1.72,4.04,.14),(2.88,4.61,.33),(4.09,4.84,.61),(5.10,5.49,.87),(6.03,6.34,.84),(7.08,6.69,.63)], [.56,.50,.39,.30,.21,.13,.055]),
 ([(1.07,4.63,.04),(.43,5.59,-.72),(-.29,6.17,-1.75),(-1.06,7.14,-2.55),(-1.70,8.04,-3.38),(-1.72,9.13,-3.85)], [.45,.38,.31,.24,.14,.055]),
 ([(1.54,5.9,-.2),(2.17,6.24,-1.22),(2.93,6.57,-2.16),(4.13,6.85,-2.87),(4.89,7.49,-3.87),(5.72,8.41,-4.22)], [.39,.34,.27,.19,.13,.06]),
 ([(.60,3.40,.21),(.21,4.44,1.13),(-.25,4.99,2.14),(-.62,5.52,3.35),(-1.33,6.74,4.05),(-1.55,7.51,4.72)], [.40,.34,.26,.21,.12,.048]),
 ([(1.87,7.09,-.52),(2.60,7.52,.42),(3.27,8.00,1.55),(3.71,8.80,2.75),(4.41,9.21,3.54)], [.32,.27,.21,.14,.05]),
 ([(1.95,8.45,-.58),(1.26,9.31,-.38),(.33,9.72,.02),(-.46,10.59,.58),(-1.28,11.12,1.09)], [.26,.22,.16,.11,.045]),
 ([(2.80,4.63,.35),(3.87,4.64,1.48),(4.54,4.39,2.69),(5.55,4.05,3.95),(6.68,3.90,4.64),(7.43,4.26,5.06)], [.26,.22,.17,.12,.075,.036]),
 ([(-1.40,3.85,.70),(-2.09,4.13,.30),(-3.03,4.28,-.13),(-3.74,4.05,-.59),(-4.68,4.22,-.89)], [.20,.16,.105,.07,.03]),
]

def detailed_bark(mesh, points, radii, sides, steps, seed, rows):
    start=len(mesh.pos)
    bark(mesh,points,radii,sides,steps,seed)
    count=(len(points)-1)*steps+1
    def surface(t,u):
        x=min(count-1.001,max(0,t*(count-1)))
        y=(u%1)*sides
        i,j=int(x),int(y)
        a=start+i*(sides+1)+j; b=a+1
        f,g=x-i,y-j
        weights=[((1-f)*(1-g),a),((1-f)*g,b),(f*(1-g),a+sides+1),(f*g,b+sides+1)]
        p=sum(k*np.asarray(mesh.pos[idx]) for k,idx in weights)
        n=norm(sum(k*np.asarray(mesh.normal[idx]) for k,idx in weights))
        return p,n
    rnd=random.Random(711+seed)
    for row in range(rows):
        where=(row+.4)/rows
        ns=max(8,int(40*(1-.64*where)))
        for j in range(ns):
            u=(j+.5*(row%2)+rnd.uniform(-.18,.18))/ns
            t=where+rnd.uniform(-.013,.013)
            width=rnd.uniform(.10,.32)/ns
            height=rnd.uniform(.55,.95)/rows
            sweep=rnd.uniform(-.54,.54)/ns
            tint=rnd.uniform(.0,1)
            basecol=np.array((.28+.092*tint,.234+.09*tint,.184+.085*tint))
            rise=rnd.uniform(.011,.032)*(1.0-.65*t)
            verts=[]
            for along,width_factor,offset in [(-.58,0,-.02),(-.30,.79,0),(.06,1,.08),(.34,.65,.10),(.56,0,.05)]:
                middle=u+along*sweep+.20*width*math.sin(along*5+j)
                segment=[]
                for lateral in (-1,0,1):
                    p,n=surface(t+along*height,middle+lateral*width*width_factor)
                    depth=(1-abs(lateral))*rise*width_factor+.001
                    uv=(middle+lateral*width*width_factor, p[1]+(t+along*height)*(len(points)-1)*.28)
                    segment.append(mesh.point(p+n*depth,n,basecol*(1.06 if lateral==-1 else .94 if lateral==1 else 1),uv))
                verts.append(segment)
            for top,bottom in zip(verts,verts[1:]):
                for k in (0,1):
                    mesh.tri(top[k],top[k+1],bottom[k])
                    mesh.tri(top[k+1],bottom[k+1],bottom[k])

def make_roots(mesh):
    for k in range(11):
        a=k*TAU/11+RNG.uniform(-.19,.19)
        radial=v(math.cos(a),0,math.sin(a))
        side=v(-math.sin(a),0,math.cos(a))
        length=RNG.uniform(1.45,2.05)
        twist=RNG.uniform(-.36,.36)
        line=[radial*.39+v(0,.85,0),radial*.77+v(0,.27,0),radial*1.04+side*twist+v(0,-.035,0),
              radial*(length*.82)+side*twist*1.3+v(0,-.24,0),radial*length+side*twist*.35+v(0,-.55,0)]
        bark(mesh,line,[.34,.29,.16,.080,.018],9,3,k+30)

def leaf(mesh,p,direction,width,length,basecol,tilt):
    # A creased lancet, full outline cut in geometry so the engine retains the silhouette.
    axis=norm(direction); flat=norm(np.cross(axis,v(0,1,0)))
    if np.linalg.norm(flat)<.001:flat=v(1,0,0)
    top=norm(np.cross(flat,axis))
    flat=norm(flat*math.cos(tilt)+top*math.sin(tilt))
    top=norm(np.cross(flat,axis))
    if top[1]<0:top=-top
    a=mesh.point(p,top,basecol*.76,(.5,0.))
    b=mesh.point(p+axis*length*.18+flat*width*.50,top,.90*basecol,(0.,.18))
    c=mesh.point(p+axis*length*.18-flat*width*.50,top,.82*basecol,(1.,.18))
    m=mesh.point(p+axis*length*.54+top*width*.13,top,1.03*basecol,(.5,.54))
    l=mesh.point(p+axis*length*.69+flat*width*.54,top*.96+flat*.20,basecol*.95,(0.,.69))
    r=mesh.point(p+axis*length*.69-flat*width*.54,top*.96-flat*.20,basecol*.86,(1.,.69))
    e=mesh.point(p+axis*length-top*width*.2,top,basecol,(.5,1.))
    mesh.tri(a,b,m);mesh.tri(a,m,c);mesh.tri(b,l,m);mesh.tri(c,m,r);mesh.tri(l,e,m);mesh.tri(m,e,r)

def painted_leaf():
    # A single pinnately veined oak leaf with five pairs of rounded lobes.
    # The modelled midrib crease changes its light as the crown moves.
    h,w=256,160
    y,x=np.mgrid[0:h,0:w].astype(float)
    y=(y+.5)/h; x=(x+.5)/w
    side=np.abs(x-.5)*2
    broad=np.maximum(np.sin(np.pi*np.clip((y-.006)/.985,0,1)),0)**.70
    lobes=.73+.26*((np.cos(2*np.pi*(5.0*y+.05)+.60*np.sign(x-.5))*.5+.5)**.66)
    outline=broad*lobes*.97
    alpha=np.clip((outline-side)*75+0.5,0,1)*np.clip(y*150,0,1)
    oblique=np.clip(y-side*.16+side*side*.075,0,1)
    veins=np.exp(-(np.sin(oblique*5.0*np.pi+.14)*14.)**2)*np.clip(side*24,0,1)
    fine=np.exp(-(np.sin((oblique-.015*side)*20*np.pi)*10.)**2)*.18
    center=np.exp(-(side*(31+40*y))**2)
    grain=np.random.default_rng(36).normal(0,.018,(h,w))
    shade=np.clip(.78+.14*(1-side)+.17*center+.11*veins+.055*fine+grain,.5,1.15)
    rgb=shade[:,:,None]*np.array([247.,251.,228.])[None,None,:]
    array=np.dstack((np.clip(rgb,0,255),alpha*255)).astype('uint8')
    out=io.BytesIO();Image.fromarray(array).save(out,format='PNG');return out.getvalue()


def bark_atlas():
    # A tile in bark space, toroidal in both directions. Valleys separate overlapping scales.
    # Alpha carries relief height for the engine, leaving RGB as an independently useful colour map.
    N=512
    gen=np.random.default_rng(88)
    y,x=np.mgrid[0:N,0:N]/N
    def field(freq):
        noise=gen.normal(size=(freq,freq))
        field=map_coordinates(noise,[y*freq,x*freq],order=3,mode='grid-wrap')
        return (field-field.mean())/(field.std()+1e-9)
    large=field(4);med=field(10);mid=field(22);fine=field(62);micro=field(145)
    xx=(x+.029*large+.013*med+.0055*mid+.0020*fine)%1
    yy=(y+.015*med+.004*mid)%1
    # Seed anisotropic flake centres. Query in a stretched copy of texture space
    # so the fractures tend to climb along the trunk rather than tile like pebbles.
    nx,ny=14,6
    seeds=np.array([((i+gen.uniform(.02,.98))/nx,(j+gen.uniform(.02,.98))/ny)
                    for i in range(nx) for j in range(ny)])
    scales=np.array([nx,ny],float)
    ds,ind=cKDTree(seeds*scales,boxsize=scales).query(np.stack((xx,yy),axis=-1)*scales,k=2)
    gap=ds[:,:,1]-ds[:,:,0]
    top=np.clip(gap/.16,0,1)
    lip=np.exp(-((gap-.09)/.059)**2)
    height=.13+.54*top+.155*lip+.05*mid+.048*fine+.039*micro
    strand=(.5+.5*np.sin(TAU*(xx*59+.45*mid+.19*fine)))**5
    height-=.085*strand*top
    stable=gen.uniform(-.06,.07,len(seeds))[ind[:,:,0]]
    value=(.56+.38*top+.15*lip+.06*med+.04*mid+.037*fine+.04*micro+stable-.066*strand)
    lichen=np.clip((large*.65+mid*.32+micro*.14-.91)*1.5,0,.6)*top
    brown=np.array([.92,.84,.76])
    growth=np.array([.75,.82,.64])
    rgb=value[:,:,None]*brown*(1-lichen[:,:,None])+growth*lichen[:,:,None]
    raw=np.dstack((np.clip(rgb,0,1)*255,np.clip(height,0,1)*255)).astype('uint8')
    out=io.BytesIO();Image.fromarray(raw).save(out,format='PNG');return out.getvalue()

def branch_and_crown(boughs,leaves):
    spines=[(SPINE,RAD),*BRANCHES]
    bunches=[]
    for i,(spine,_) in enumerate(spines):
        line=np.array(spine); curve=spline(line)
        # Sprinkle secondary and tertiary forks along the outer length.
        for j in range(5 if i else 7):
            progress=.39+.55*j/(4 if i else 6)+RNG.uniform(-.035,.025)
            t=progress*(len(line)-1)
            a=curve(t)
            adv=norm(curve(min(len(line)-1,t+.2))-curve(t-.2))
            h=norm(v(adv[0]+.05,0,adv[2]+.05))
            shp=v(-h[2],0,h[0])*(-1 if j%2 else 1)
            if i==0 and j<2:shp=-shp
            dist=RNG.uniform(1.6,2.9) * (1.05 if i else 1.18)
            vec=(h*.40+shp*.80+v(0,RNG.uniform(.39,.95),0))*dist
            b=a+vec*.45+shp*RNG.uniform(-.24,.13)
            c=a+vec+v(0,RNG.uniform(-.27,.32),0)
            d=c+h*.59+shp*.25+v(0,.55,0)
            r=RNG.uniform(.07,.14)
            bark(boughs,[a,b,c,d],[r,r*.72,r*.37,.014],8,3,110+10*i+j)
            for k in range(3):
                p=b*(1-k*.32)+c*(k*.32)
                s=(h*RNG.uniform(-.65,.9)+shp*RNG.uniform(.25,.8)+v(0,RNG.uniform(.27,.9),0))
                q=p+s*.49
                end=p+s*RNG.uniform(.85,1.30)
                bark(boughs,[p,q,end],[r*.38,r*.21,.01],6,2,390+10*i+j+k)
                bunches.append((end, RNG.uniform(.78,1.15),h,shp))
            bunches.append((d,1.0,h,shp))
        h=norm(v(line[-1][0]-line[-2][0],0,line[-1][2]-line[-2][2]))
        bunches.append((line[-1],1.23,h,v(-h[2],0,h[0])))
    # Loose overlapping sprays. The canopy has sunlit outer tips, shadowed inner decks and sky windows.
    for idx,(end,size,h,shp) in enumerate(bunches):
        sun=norm(v(.85,.43,.29))
        for spray in range(12):
            angle=TAU*(spray+RNG.uniform(-.42,.42))/12
            reach=RNG.uniform(.31,.99)*size
            dir0=norm(h*(math.cos(angle)) +shp*math.sin(angle)+v(0,RNG.uniform(-.68,.72),0))
            center=end+dir0*reach+v(0,RNG.uniform(-.28,.23),0)
            leaf_angle=angle+RNG.uniform(-.67,.67)
            leafdir=norm(v(math.cos(leaf_angle),RNG.uniform(-.38,.17),math.sin(leaf_angle)))
            wings=v(-leafdir[2],0,leafdir[0])
            for l in range(8):
                along=l/8
                ledge=1 if l%2 else -1
                pos=center+leafdir*(along*.44)-v(0,along*along*.11,0)
                axis0=norm(leafdir*RNG.uniform(.41,.92)+ledge*wings*RNG.uniform(.45,1.05)+v(0,RNG.uniform(-.62,.4),0))
                length=RNG.uniform(.18,.34)*size
                skin=RNG.uniform(.76,1.08)
                upper=np.clip(.35+.36*np.dot(dir0,sun)+.27*(end[1]-7)/5+RNG.uniform(-.16,.16),0,1)
                # Olive and honey-green tips reflect the late sun, inner foliage stays deep green.
                gold=np.clip((upper-.42)/.49,0.,1.)**1.45
                col=(np.array((.17+.26*upper,.27+.21*upper,.095+.08*upper))+
                     np.array((.33,.16,.032))*gold)*skin
                leaf(leaves,pos,axis0,length*.53,length,col,RNG.uniform(-.85,.85))

def export(path,geos):
    data=bytearray()
    doc={'asset':{'version':'2.0','generator':'Putt Putt Give · Glasshouse art pass'},
         'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'Greenkeeper Oak · mature Quercus','mesh':0}],
         'meshes':[{'name':'Greenkeeper Oak','primitives':[]}],
         'materials':[],'bufferViews':[],'accessors':[]}
    def accessor(arr,kind,component,target):
        while len(data)%4:data.append(0)
        index=len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteOffset':len(data),'byteLength':arr.nbytes,'target':target})
        data.extend(arr.tobytes())
        acc={'bufferView':index,'componentType':component,'count':len(arr),'type':kind}
        if kind=='VEC3':
            acc.update(min=arr.min(axis=0).tolist(),max=arr.max(axis=0).tolist())
        elif kind=='SCALAR':
            acc.update(min=[int(arr.min())],max=[int(arr.max())])
        doc['accessors'].append(acc)
        return len(doc['accessors'])-1
    for name,mesh in geos:
        pos=np.asarray(mesh.pos,dtype='<f4')
        normal=np.asarray(mesh.normal,dtype='<f4')
        normal/=np.maximum(1e-8,np.linalg.norm(normal,axis=1))[:,None]
        # Input colours are artist-selected sRGB; glTF vertex colours are linear.
        color=np.clip(np.asarray(mesh.color,dtype='<f4'),0,1)
        color=np.where(color<=.04045,color/12.92,((color+.055)/1.055)**2.4).astype('<f4')
        index=accessor(pos,'VEC3',5126,34962)
        normal_ix=accessor(normal,'VEC3',5126,34962)
        color_storage=np.full((len(color),4),255,dtype='uint8')
        color_storage[:,:3]=np.clip(np.round(color*255),0,255).astype('uint8')
        col_ix=accessor(color_storage,'VEC4',5121,34962)
        doc['accessors'][col_ix]['normalized']=True
        uv_ix=accessor(np.asarray(mesh.uv,dtype='<f4'),'VEC2',5126,34962)
        component=5123 if len(pos)<65536 else 5125
        ix=accessor(np.asarray(mesh.indices,dtype='<u2' if component==5123 else '<u4'),'SCALAR',component,34963)
        is_leaf=name.startswith('Oak leaves')
        mat={'name':name,'doubleSided':True,'extras':{'estateSurface':'heroOakLeaf' if is_leaf else 'heroOakBark'},'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.86 if is_leaf else .98}}
        if not is_leaf:
            mat['pbrMetallicRoughness']['baseColorTexture']={'index':1}
        if is_leaf:
            mat.update(alphaMode='MASK',alphaCutoff=.38)
            mat['pbrMetallicRoughness']['baseColorTexture']={'index':0}
        doc['materials'].append(mat)
        doc['meshes'][0]['primitives'].append({'attributes':{'POSITION':index,'NORMAL':normal_ix,'COLOR_0':col_ix,'TEXCOORD_0':uv_ix},'indices':ix,'material':len(doc['materials'])-1,'mode':4})
    while len(data)%4:data.append(0)
    doc['images']=[];doc['textures']=[];doc['samplers']=[]
    for name,sampler,pixels in [('Lobed oak lamina and veins',33071,painted_leaf()),('Longitudinal plate relief and lichen',10497,bark_atlas())]:
        view=len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteOffset':len(data),'byteLength':len(pixels)})
        data.extend(pixels)
        while len(data)%4:data.append(0)
        slot=len(doc['images'])
        doc['samplers'].append({'magFilter':9729,'minFilter':9987,'wrapS':sampler,'wrapT':sampler})
        doc['textures'].append({'source':slot,'sampler':slot})
        doc['images'].append({'name':name,'mimeType':'image/png','bufferView':view})
    doc['buffers']=[{'byteLength':len(data)}]
    header=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    header+=b' '*(-len(header)%4)
    full=b'glTF'+struct.pack('<II',2,28+len(header)+len(data))+struct.pack('<I4s',len(header),b'JSON')+header+struct.pack('<I4s',len(data),b'BIN\0')+data
    path.write_bytes(full)
    print(f'{path.name}: {len(full):,} bytes; '+', '.join(f'{name} {len(mesh.indices)//3:,} triangles' for name,mesh in geos))

def main(target):
    RNG.seed(62017)
    wood=Mesh(); leaves=Mesh()
    detailed_bark(wood,SPINE,RAD,40,5,0,28)
    for i,(line,radii) in enumerate(BRANCHES):
        detailed_bark(wood,line,radii,22,4,i+1,8 if i<3 else 5)
    make_roots(wood)
    branch_and_crown(wood,leaves)
    export(target,[('Fissured bark and living ridges',wood),('Oak leaves, olive through gold',leaves)])

if __name__=='__main__':
    main(Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'assets'/'keeper-oak.glb')
