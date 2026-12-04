"""Independent post-export contact evaluation with the serialized GLB and baked motion."""
import argparse,json,struct
from pathlib import Path
from glove_paths import game_root
import numpy as np
from scipy.spatial.transform import Rotation
from scipy.spatial import cKDTree
from PIL import Image,ImageDraw
HERE=Path(__file__).resolve().parent
GAME=game_root(HERE)
class GLB:
 def __init__(self,file):
  self.path=Path(file);b=self.path.read_bytes(); ln=struct.unpack_from('<I',b,12)[0]
  self.g=g=json.loads(b[20:20+ln]); self.buf=memoryview(b[28+ln:]);self.nodes=g['nodes']
  self.bones={n['name']:i for i,n in enumerate(self.nodes) if 'name'in n}
  self.parents={ch:i for i,n in enumerate(self.nodes) for ch in n.get('children',[])}
  self.cache={}
 def acc(self,i):
  if i in self.cache:return self.cache[i]
  a=self.g['accessors'][i];v=self.g['bufferViews'][a['bufferView']]
  dt=np.dtype({5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1',5120:'i1',5122:'<i2'}[a['componentType']])
  n={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']]
  arr=np.ndarray((a['count'],n),dt,self.buf,offset=v.get('byteOffset',0)+a.get('byteOffset',0),
                 strides=(v.get('byteStride',dt.itemsize*n),dt.itemsize))
  self.cache[i]=arr;return arr
 def frame(self,clip,phase):
  anim=next(a for a in self.g['animations'] if a['name']==clip)
  value=[dict(n) for n in self.nodes]
  duration=max(self.acc(s['input'])[-1,0] for s in anim['samplers'])
  t=duration*phase
  for c in anim['channels']:
   s=anim['samplers'][c['sampler']]; ts=self.acc(s['input'])[:,0];vals=self.acc(s['output'])
   left=max(0,min(len(ts)-1,int(np.searchsorted(ts,t,side='right')-1)));right=min(len(ts)-1,left+1)
   w=np.clip((t-ts[left])/(ts[right]-ts[left]),0,1) if ts[right]>ts[left] else 0
   prop=c['target']['path'];aa=vals[left];bb=vals[right]
   if prop=='rotation' and np.dot(aa,bb)<0:bb=-bb
   value[c['target']['node']][prop]=aa*(1-w)+bb*w
  world={}
  def node(i):
   if i not in world:
    n=value[i]
    if 'matrix' in n:tr=np.asarray(n['matrix']).reshape(4,4).T
    else:
     tr=np.eye(4);tr[:3,3]=n.get('translation',[0]*3)
     tr[:3,:3]=Rotation.from_quat(n.get('rotation',[0,0,0,1])).as_matrix()@np.diag(n.get('scale',[1]*3))
    world[i]=node(self.parents[i])@tr if i in self.parents else tr
   return world[i]
  for i in range(len(value)):node(i)
  return world

def unit(x):return x/np.maximum(1e-12,np.linalg.norm(x,axis=-1,keepdims=True))
def hist_skin(src,motion,clip,phase):
 world=motion.frame(clip,phase); arr=[]
 for n in src.nodes:
  if 'mesh' not in n or 'skin' not in n:continue
  skin=src.g['skins'][n['skin']]
  names=[src.nodes[b]['name'] for b in skin['joints']]
  ibms=src.acc(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
  for p in src.g['meshes'][n['mesh']]['primitives']:
   mat=src.g['materials'][p.get('material',0)]
   if not any(key in str(mat.get('name','')).lower() for key in ['cabretta','ivory welt','inset seam','silk lockstitch']):continue
   palette=np.asarray([world[motion.bones[name]] for name in names])@ibms
   a=p['attributes'];pos=src.acc(a['POSITION']);bi=src.acc(a['JOINTS_0']);bw=src.acc(a['WEIGHTS_0'])
   if bw.dtype!=np.float32:bw=bw.astype(float)/np.iinfo(bw.dtype).max
   mix=sum(palette[bi[:,k]]*bw[:,k,None,None] for k in range(4))
   pts=np.einsum('nij,nj->ni',mix[:,:3,:3],pos)+mix[:,:3,3]
   faces=src.acc(p['indices']).ravel().reshape(-1,3)
   arr.append((pts,np.asarray(mat['pbrMetallicRoughness']['baseColorFactor'][:3]),faces,bi,bw,names,p.get('extras',{})))
 return arr,world

def render(arr,grip,view,path):
 eye=unit(np.array(view,dtype=float));right=unit(np.cross([0,1,0],eye));up=unit(np.cross(eye,right))
 triangles=[];cols=[]
 for points,col,idx,*_ in arr:
  tri=points[idx];tri=tri[np.einsum('ij,j->i',np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),eye)>0]
  N=unit(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))
  shade=.53+.44*np.clip(N@unit(np.array([-.2,.9,.8])),0,1)+.08*np.clip(-N@eye,0,1)
  cols.extend(np.uint8(255*np.clip(col[None,:]**.45*shade[:,None],0,1)));triangles.extend(tri)
 tri=np.asarray(triangles);cols=np.asarray(cols)
 x=tri@right;y=tri@up;z=tri@eye
 mid=((x.min()+x.max())*.5,(y.min()+y.max())*.5)
 wid=max(np.ptp(x),np.ptp(y))*1.22;res=790
 project=lambda xx,yy:np.stack(((xx-mid[0])/wid*res+res/2,res/2-(yy-mid[1])/wid*res),-1)
 xy=np.array(project(x,y),dtype=int)
 img=Image.new('RGB',(res,res),(41,59,46));d=ImageDraw.Draw(img)
 for k in np.argsort(z.mean(1)):
  d.polygon(list(map(tuple,xy[k])),tuple(cols[k]))
 img.thumbnail((550,550))
 img.save(path)

def main():
 ap=argparse.ArgumentParser()
 ap.add_argument('--source',type=Path,default=HERE/'hands.glb')
 ap.add_argument('--motion',type=Path,default=GAME/'animation/Boofio_Golf_Motion.glb')
 ap.add_argument('--out',type=Path,default=HERE/'hand-contact.json')
 ap.add_argument('--proof-dir',type=Path,default=HERE,help='Directory for the two evaluated grip views.')
 args=ap.parse_args()
 args.proof_dir.mkdir(parents=True,exist_ok=True)
 src=GLB(args.source);motion=GLB(args.motion)
 report={'mesh':args.source.name,'motion':args.motion.name,'clips':{},'sampleMetric':'Minimum glove vertex distance to a sampled triangle of the actual club grip, in mm. Finger range is a secondary geometric sanity check.'}
 for club in ['driver','iron','wedge','putter']:
  clip='Swing_'+club
  clubMesh=motion
  node=next(n for n in clubMesh.nodes if n.get('name','').startswith(club+'_') and 'mesh' in n)
  prim=next(p for p in clubMesh.g['meshes'][node['mesh']]['primitives'] if clubMesh.g['materials'][p['material']]['name'].startswith('Grip / rubber'))
  pts=clubMesh.acc(prim['attributes']['POSITION']);idx=clubMesh.acc(prim['indices']).ravel().reshape(-1,3)
  axis=unit(np.array(next(n['translation'] for n in clubMesh.nodes if n.get('name')==club+'_Grip_Trail')))
  # Thin handle and ferrule can share one material with the rubber. Only the
  # physical hand-grip portion from 60 mm behind lead to 65 mm past trail counts.
  ti=pts[idx]; ti=ti[((ti.mean(1)@axis)>-.065)&((ti.mean(1)@axis)<.165)]
  # Uniform 2 mm or better sample on the actual surface, independently of mesh tessellation.
  cloud=[]
  for tri in ti:
   a,b,c=tri
   steps=max(1,int(np.ceil(max(np.linalg.norm(a-b),np.linalg.norm(a-c),np.linalg.norm(b-c))/.002)))
   ii,jj=np.triu_indices(steps+1); points=a+(ii[:,None]/steps)*(b-a)+((jj-ii)[:,None]/steps)*(c-a)
   cloud.extend(points)
  ct=cKDTree(np.asarray(cloud));rows=[]
  for phase in [0,.12,.28,.40,.52,.60,.63,.68,.73,.8,.9,.95,1]:
   arr,world=hist_skin(src,motion,clip,phase)
   if not arr:raise ValueError('No Boofie glove material found')
   clubN=next(i for i,n in enumerate(motion.nodes) if (n.get('name','').lower().startswith(club+'_')) and 'mesh' in n)
   cm=world[clubN]
   inverse=np.linalg.inv(cm);minima={'L':float('inf'),'R':float('inf')};fingerCounts={'L':0,'R':0};fingerGaps={}
   for wp,mat,idx,bj,bw,names,extras in arr:
    local=wp@inverse[:3,:3].T+inverse[:3,3];d,_=ct.query(local,distance_upper_bound=.015)
    dominant=bj[np.arange(len(bj)),bw.argmax(1)]
    for side in ['L','R']:
     flags=np.array([names[k].startswith(side+'_') for k in dominant])
     if np.any(flags):minima[side]=min(minima[side],float(d[flags].min())*1000)
     for digit in ['finger1','finger2','finger3','finger4','thumb']:
      specific=np.array([names[k].startswith(side+'_'+digit) for k in dominant])
      if specific.any():
       key=side+'_'+digit;fingerGaps[key]=min(fingerGaps.get(key,np.inf),float(d[specific].min())*1000)
   for side in ('L','R'):
    fingerCounts[side]=sum(v<=6 for k,v in fingerGaps.items() if k.startswith(side+'_'))
   rows.append({'phase':phase,'nearestGripSurface_mm':{k:round(v,3) for k,v in minima.items()},'digitsWithin6mm':fingerCounts})
   if club=='driver' and phase==0:
    arrr=arr+[(pts@cm[:3,:3].T+cm[:3,3],np.array([.10,.085,.06]),clubMesh.acc(prim['indices']).ravel().reshape(-1,3))]
    for orient,label in [([.4,.2,.8],'front'),([-1,.25,.4],'rear')]:
      render(arrr,None,orient,args.proof_dir/f'glove-proof-{label}.jpg')
  report['clips'][club]=rows
 peak=max(max(r['nearestGripSurface_mm'].values()) for rows in report['clips'].values() for r in rows)
 if not np.isfinite(peak) or peak>4:
  raise AssertionError(f'Glove contact exceeded 4 mm: {peak}')
 args.out.write_text(json.dumps(report,indent=2))
 print({club:{s:max(r['nearestGripSurface_mm'][s] for r in ss) for s in ['L','R']} for club,ss in report['clips'].items()})
if __name__=='__main__':main()
