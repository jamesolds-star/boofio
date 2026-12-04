"""Check exported meshes, four-influence skinning and actual equipment fit. Usage: python verify_rivals.py [rival-dir] [iron_seed.glb]"""
from pathlib import Path
import json,struct,sys,hashlib
import numpy as np
from scipy.spatial.transform import Rotation
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
clubfile=Path(sys.argv[2]) if len(sys.argv)>2 else root.parent/'equipment/iron_seed.glb'
class GLB:
 def __init__(self,p):
  b=p.read_bytes();magic,version,length,jlen,jtype=struct.unpack_from('<4sIIII',b)
  assert magic==b'glTF' and version==2 and len(b)==length and jtype==0x4e4f534a
  self.g=json.loads(b[20:20+jlen]);size,bt=struct.unpack_from('<II',b,20+jlen);assert bt==0x004e4942 and size==len(b)-28-jlen;self.b=b[28+jlen:]
 def read(self,idx):
  a=self.g['accessors'][idx];v=self.g['bufferViews'][a['bufferView']];dt=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]);n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
  return np.ndarray((a['count'],n),dtype=dt,buffer=self.b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',n*dt.itemsize),dt.itemsize)).copy()
def pose(glb,rot):
 g=glb.g;world={}
 def go(i,parent):
  n=g['nodes'][i];m=np.eye(4);m[:3,3]=n.get('translation',[0,0,0]);m[:3,:3]=Rotation.from_quat(rot.get(i,n.get('rotation',[0,0,0,1]))).as_matrix()
  world[i]=parent@m
  for ch in n.get('children',[]):go(ch,world[i])
 for i in g['scenes'][0]['nodes']:go(i,np.eye(4))
 return world
kit=GLB(clubfile);gear={n['name']:np.array(n['translation']) for n in kit.g['nodes'] if 'translation' in n}
cat=json.loads((root/'catalogue.json').read_text())['models'];out=[]
for info in cat:
 p=root/info['file'];g=GLB(p);js=g.g;nodes=js['nodes'];names={n['name']:i for i,n in enumerate(nodes)};sk=js['skins'][0];joint=sk['joints'];ib=g.read(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
 tr=0;wt_err=0;nm_err=0;bind_error=0;max_vdelta=0
 rest=pose(g,{});actual=[]
 for im in js['images']:
  v=js['bufferViews'][im['bufferView']];o=v['byteOffset'];assert im['mimeType']=='image/png' and bytes(g.b[o:o+8])==bytes.fromhex('89504e470d0a1a0a')
 clip=next(a for a in js['animations'] if a['name']=='Five iron address')
 r={c['target']['node']:g.read(clip['samplers'][c['sampler']]['output'])[0] for c in clip['channels']}
 rig=pose(g,r);new_m=np.array([rig[j] for j in joint])@ib;rest_m=np.array([rest[j] for j in joint])@ib
 for pp in js['meshes'][0]['primitives']:
  ix=g.read(pp['indices']);attr=pp['attributes'];pos=g.read(attr['POSITION']);w=g.read(attr['WEIGHTS_0']);bi=g.read(attr['JOINTS_0']);nm=g.read(attr['NORMAL']);n_uv=g.read(attr['TEXCOORD_0'])
  assert ix.max()<len(pos) and bi.max()<len(joint) and w.min()>=0 and np.isfinite(pos).all() and np.isfinite(nm).all() and np.isfinite(n_uv).all()
  wt_err=max(wt_err,float(abs(w.sum(1)-1).max()));nm_err=max(nm_err,float(abs(np.linalg.norm(nm,axis=1)-1).max()));tr+=ix.size//3
  pp=np.column_stack((pos,np.ones(len(pos))));wr=np.einsum('ij,ijnm,im->in',w,rest_m[bi],pp);wa=np.einsum('ij,ijnm,im->in',w,new_m[bi],pp)
  bind_error=max(bind_error,np.linalg.norm(wr[:,:3]-pos,axis=1).max());max_vdelta=max(max_vdelta,np.linalg.norm(wa[:,:3]-pos,axis=1).max());actual.append(wa[:,:3])
 fit=info['five_iron_address'];Q=Rotation.from_quat(fit['quaternion_xyzw']);P=fit['translation_m'];scale=fit['scale']
 errors={k:np.linalg.norm(rig[names[id]][:3,3]-(P+scale*Q.apply(gear[k]))) for id,k in [('L_palm_socket','Grip_Lead'),('R_palm_socket','Grip_Trail')]}
 face_delta=np.linalg.norm(fit['ball_center_m']-(P+scale*Q.apply(gear['Impact_Face'])))
 assert len(joint)==34 and tr==info['triangles'] and len(js['animations'])==3 and wt_err<1e-6 and nm_err<1e-5 and bind_error<2e-6 and max_vdelta>.25
 assert max(errors.values())<1e-6 and face_delta<1e-6 and abs(fit['ball_center_m'][1]-.021335)<1e-6
 out.append(dict(name=info['name'],sha256=hashlib.sha256(p.read_bytes()).hexdigest(),triangles=tr,joints=len(joint),images=len(js['images']),clips=[a['name'] for a in js['animations']],maximum_weight_sum_error=wt_err,maximum_normal_length_error=nm_err,maximum_bind_pose_error_m=float(bind_error),maximum_address_vertex_travel_m=float(max_vdelta),palms_to_exported_club_sockets_error_m=errors,clubface_to_ball_center_error_m=float(face_delta),lowest_address_vertex_m=float(np.concatenate(actual)[:,1].min())))
print(json.dumps(out,indent=2));(root/'validation.json').write_text(json.dumps(out,indent=2)+'\n')
