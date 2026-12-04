"""World-space skinned mesh and glTF utilities for the Estate golfer. +Y up, +Z face."""
from collections import defaultdict
import io, json, math, struct
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation

def read_glb(path):
    raw=Path(path).read_bytes()
    n=struct.unpack_from('<I',raw,12)[0]
    g=json.loads(raw[20:20+n])
    return g, raw[28+n:]

def write_glb(path,g,data):
    g['buffers']=[{'byteLength':len(data)}]
    j=json.dumps(g,separators=(',',':')).encode()
    j+=b' '*(-len(j)%4)
    b=bytes(data)+b'\0'*(-len(data)%4)
    Path(path).parent.mkdir(parents=True,exist_ok=True)
    Path(path).write_bytes(struct.pack('<4sII',b'glTF',2,28+len(j)+len(b))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(b),b'BIN\0')+b)

DT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
W={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def array(g,b,index):
    a=g['accessors'][index];v=g['bufferViews'][a['bufferView']]
    dtype=np.dtype(DT[a['componentType']]);width=W[a['type']]
    offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    out=np.ndarray((a['count'],width),dtype,b,offset,(v.get('byteStride',width*dtype.itemsize),dtype.itemsize))
    return out.copy()

def lin(c):
    v=np.asarray(c,dtype='f8')/255
    return np.where(v<.04045,v/12.92,((v+.055)/1.055)**2.4).tolist()

def unit(v):
    v=np.asarray(v,dtype='f8')
    return v/max(1e-10,np.linalg.norm(v))

def lerp(a,b,k):return np.asarray(a)*(1-k)+np.asarray(b)*k

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def blend(i,j,k):return {i:1-float(k),j:float(k)}

def calc_normals(pos,tri):
    p=np.array(pos);f=np.array(tri);n=np.zeros_like(p)
    fn=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]])
    for i in range(3):np.add.at(n,f[:,i],fn)
    # Reconcile split UV seams using coincident positions within a component, not across garments.
    loc, inv=np.unique(np.round(p,7),axis=0,return_inverse=True); merged=np.zeros_like(loc)
    np.add.at(merged,inv,n);n=merged[inv]
    return n/np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-10)

class Store:
    def __init__(self,rig):
        self.rig=rig;self.data=bytearray();self.textures={}
        self.g={'asset':{'version':'2.0','generator':'Boofie Estate Atelier'},'scene':0,
          'scenes':[{'name':'Boofie Estate','nodes':[]}],'nodes':[],'meshes':[],'materials':[],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],
          'textures':[],'images':[],'skins':[],'bufferViews':[],'accessors':[]}
        self.groups=defaultdict(list);self.names={}
        self.bones={v['name']:i for i,v in enumerate(rig)}
        positions=np.array([v['rest_world_m'] for v in rig]);self.bonepos=positions
        for i,bone in enumerate(rig):
            parent=self.bones.get(bone['parent'],-1)
            node={'name':bone['name'],'translation':(positions[i]-(positions[parent] if parent>=0 else 0)).tolist()}
            self.g['nodes'].append(node)
            if parent>=0:self.g['nodes'][parent].setdefault('children',[]).append(i)
        self.g['scenes'][0]['nodes'].append(0)
        inv=np.tile(np.eye(4),(len(rig),1,1));inv[:,:3,3]=-positions
        self.g['skins'].append({'name':'Boofie 66 • contact-fitted','joints':list(range(len(rig))),'skeleton':0,
           'inverseBindMatrices':self.acc(inv.transpose(0,2,1).reshape(-1,16),'MAT4')})
    def view(self,b,target=None):
        self.data.extend(b'\0'*(-len(self.data)%4));index=len(self.g['bufferViews']);offset=len(self.data);self.data.extend(b)
        self.g['bufferViews'].append({'buffer':0,'byteOffset':offset,'byteLength':len(b),**({'target':target} if target else {})})
        return index
    def acc(self,a,typ,code=5126,target=None,minmax=False):
        ar=np.ascontiguousarray(a,dtype=DT[code]).reshape(-1,W[typ])
        v={'bufferView':self.view(ar.tobytes(),target),'componentType':code,'count':len(ar),'type':typ}
        if minmax:v.update(min=ar.min(axis=0).tolist(),max=ar.max(axis=0).tolist())
        ix=len(self.g['accessors']);self.g['accessors'].append(v);return ix
    def image(self,name,b,mime='image/png'):
        if name in self.textures:return self.textures[name]
        i=len(self.g['images']);self.g['images'].append({'name':name,'mimeType':mime,'bufferView':self.view(b)})
        j=len(self.g['textures']);self.g['textures'].append({'name':name,'source':i,'sampler':0});self.textures[name]=j;return j
    def addmat(self,name,role,color=None,rough=.75,metal=0,tex=None,norm=None):
        p={'baseColorFactor':[*lin(color),1] if color else [1,1,1,1],'roughnessFactor':rough,'metallicFactor':metal}
        if tex is not None:p['baseColorTexture']={'index':tex}
        m={'name':'Estate | '+name,'extras':{'wardrobeRole':role},'pbrMetallicRoughness':p}
        if norm is not None:m['normalTexture']={'index':norm[0],'scale':norm[1]}
        self.names[name]=len(self.g['materials']);self.g['materials'].append(m);return self.names[name]
    def mesh(self,name,mat,pos,tri,uv,weights,normals=None):
        p=np.array(pos,dtype='f8');f=np.array(tri,dtype='i4').reshape(-1,3)
        if not len(f):return
        n=calc_normals(p,f) if normals is None else np.asarray(normals)
        if isinstance(weights,int):weights=[{weights:1.}]*len(p)
        ranks=np.zeros((len(p),4),dtype='uint8');masses=np.zeros((len(p),4))
        for i,w in enumerate(weights):
            pairs=sorted(((int(j),val) for j,val in w.items() if val>1e-8),key=lambda item:-item[1])[:4]
            if not pairs:pairs=[(3,1.)]
            total=sum(v for _,v in pairs)
            for q,(j,v) in enumerate(pairs):ranks[i,q]=j;masses[i,q]=v/total
        self.groups[mat].append((p,n,np.asarray(uv) if uv is not None else np.zeros((len(p),2)),ranks,masses,f,name))
    def flush(self):
        for mat,chunks in self.groups.items():
            allattr=[np.concatenate([x[k] for x in chunks]) for k in range(5)]
            tri=[];off=0
            for p,_,_,_,_,f,_ in chunks:tri.append(f+off);off+=len(p)
            fields=dict(zip(('POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0'),
              (self.acc(a,ty,dt,34962,k==0) for k,(a,ty,dt) in enumerate(zip(allattr,('VEC3','VEC3','VEC2','VEC4','VEC4'),(5126,5126,5126,5121,5126))))))
            ix=self.acc(np.concatenate(tri),'SCALAR',5123 if off<65535 else 5125,34963)
            name=self.g['materials'][mat]['name'];mn=len(self.g['meshes']);nd=len(self.g['nodes'])
            # Preserve the component boundaries after material batching. A fitted
            # source surface can be identified in an editor by its vertex and
            # triangle ranges even when it shares a draw call with tailoring.
            ranges=[]
            first_vertex=first_triangle=0
            for pos,_,_,_,_,faces,label in chunks:
                ranges.append({'component':label,'firstVertex':first_vertex,'vertexCount':len(pos),
                               'firstTriangle':first_triangle,'triangleCount':len(faces)})
                first_vertex+=len(pos)
                first_triangle+=len(faces)
            self.g['meshes'].append({'name':name,'primitives':[{'material':mat,'attributes':fields,'indices':ix}],
                'extras':{'components':[r['component'] for r in ranges],'componentRanges':ranges}})
            self.g['nodes'].append({'name':name,'mesh':mn,'skin':0})
            self.g['scenes'][0]['nodes'].append(nd)
        self.groups.clear()
    def save(self,path):
        self.flush();write_glb(path,self.g,self.data)

def grid(store,name,mat,nu,nv,func,mirror=False):
    pos=[];uv=[];weights=[];tri=[]
    for j in range(nv+1):
        for i in range(nu+1):
            p,w,tex=func(i/nu,j/nv);pos.append(p);uv.append(tex);weights.append(w if isinstance(w,dict) else {w:1})
    for j in range(nv):
        for i in range(nu):
            a=j*(nu+1)+i;b=a+1;d=a+nu+1;c=d+1
            tri.extend(((a,c,b),(a,d,c)) if mirror else ((a,b,c),(a,c,d)))
    store.mesh(name,mat,pos,tri,uv,weights)

def rings(store,name,mat,sections,weight,fn=None,nu=68,nv=45,uvscale=(1,1)):
    # Sections are height, x-radius, z-radius, z-centre. Interpolated profiles have continuous tangents.
    from scipy.interpolate import PchipInterpolator
    data=np.array(sections);sample=PchipInterpolator(data[:,0],data[:,1:],axis=0)
    def vertex(u,v):
        a=u*2*math.pi;y=data[0,0]+v*(data[-1,0]-data[0,0]);rx,rz,cz=sample(y)
        p=np.array([rx*math.sin(a),y,cz+rz*math.cos(a)])
        if fn is not None:p=fn(p,a,v)
        return p,weight(p,a,v) if callable(weight) else weight,(u*uvscale[0],-v*uvscale[1])
    grid(store,name,mat,nu,nv,vertex)

def tube(store,name,mat,path,radii,weight,sides=12,uvscale=1):
    path=np.asarray(path);radii=np.broadcast_to(np.array(radii),len(path))
    lengths=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]
    frames=[];v=None
    for i,p in enumerate(path):
        tangent=unit(path[min(i+1,len(path)-1)]-path[max(i-1,0)])
        if v is None:v=np.eye(3)[int(np.argmin(abs(tangent)))]
        v=unit(v-np.dot(v,tangent)*tangent);w=unit(np.cross(tangent,v));frames.append((v,w))
    def vertex(s,t):
        i=round(t*(len(path)-1));v,w=frames[i];a=2*np.pi*s
        p=path[i]+radii[i]*(v*np.cos(a)+w*np.sin(a))
        return p,weight(p) if callable(weight) else weight,(s,lengths[i]*uvscale)
    grid(store,name,mat,sides,len(path)-1,vertex,mirror=False)

def ellipsoid(store,name,mat,center,radii,weight,nu=32,nv=18):
    c=np.asarray(center);r=np.asarray(radii)
    def fn(u,v):
        a=u*math.tau;lat=(v-.5)*math.pi
        p=c+r*np.array([math.cos(lat)*math.sin(a),math.sin(lat),math.cos(lat)*math.cos(a)])
        return p,weight(p) if callable(weight) else weight,(u,1-v)
    grid(store,name,mat,nu,nv,fn)
