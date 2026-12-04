"""Build the runtime body. Then run bake.mjs to add fitted clubs and all character clips."""
import argparse,copy,json,sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation
from geometry import Store,read_glb,array,smooth,calc_normals
from body import make_body
HERE=Path(__file__).resolve().parent
GAME=HERE.parents[2]
parser=argparse.ArgumentParser()
parser.add_argument('--components',type=Path,default=HERE/'components')
parser.add_argument('--output',type=Path,default=HERE.parent/'Boofie_Estate_Golfer.glb')
args=parser.parse_args()

def head_role(name):
    n=name.lower()
    if 'hat pin' in n:return 'cap_hardware'
    if 'balmoral' in n:return 'cap' if 'herringbone' in n else 'cap_trim'
    if 'eyes |' in n:return 'eyes'
    if any(k in n for k in ['hair','moustache','brows']):return 'hair'
    return 'skin'

def transform(n):
    if 'matrix' in n:return np.array(n['matrix']).reshape(4,4).T
    t=np.eye(4);t[:3,:3]=Rotation.from_quat(n.get('rotation',[0,0,0,1])).as_matrix()*n.get('scale',[1,1,1]);t[:3,3]=n.get('translation',[0,0,0])
    return t

def merge(s,path,head):
    g,b=read_glb(path);matmap=[];tm=[]
    for t in g.get('textures',[]):
        im=g['images'][t['source']];v=g['bufferViews'][im['bufferView']]
        i=v.get('byteOffset',0);tm.append(s.image(path.stem+'/'+im.get('name',str(t['source'])),b[i:i+v['byteLength']],im['mimeType']))
    for m in g['materials']:
        mat=copy.deepcopy(m);mat['extras']={'wardrobeRole':head_role(mat['name']) if head else 'glove'}
        p=mat.get('pbrMetallicRoughness',{})
        for src in [p.get('baseColorTexture'),p.get('metallicRoughnessTexture'),mat.get('normalTexture'),mat.get('emissiveTexture'),mat.get('occlusionTexture')]:
            if src is not None:src['index']=tm[src['index']]
        matmap.append(len(s.g['materials']));s.g['materials'].append(mat)
    local=[transform(n) for n in g['nodes']];world=[None]*len(local)
    def visit(i,par):
        world[i]=par@local[i]
        for c in g['nodes'][i].get('children',[]):visit(c,world[i])
    for i in g['scenes'][g.get('scene',0)]['nodes']:visit(i,np.eye(4))
    for i,n in enumerate(g['nodes']):
        if 'mesh' not in n or world[i] is None:continue
        m=g['meshes'][n['mesh']];matrix=world[i];normMatrix=np.linalg.inv(matrix[:3,:3]).T
        jname=n.get('extras',{}).get('joint',m.get('extras',{}).get('joint','head_aimcont_06'))
        if head and n['name'].startswith(('Cap •','Cap badge •')):jname='cap_07'
        for p in m['primitives']:
            a=p['attributes'];pos=array(g,b,a['POSITION']);pos=pos@matrix[:3,:3].T+matrix[:3,3]
            if head:pos+=np.array([0,-.012,.056]) # The jaw nestles into the turned-up collar at address.
            norms=array(g,b,a['NORMAL'])@normMatrix.T;norms/=np.maximum(np.linalg.norm(norms,axis=1)[:,None],1e-12)
            uv=array(g,b,a['TEXCOORD_0']) if 'TEXCOORD_0' in a else None
            tri=array(g,b,p['indices']).reshape(-1,3) if 'indices' in p else np.arange(len(pos)).reshape(-1,3)
            if np.linalg.det(matrix[:3,:3])<0:tri=tri[:,::-1]
            if 'JOINTS_0' in a:
                js=[s.bones[g['nodes'][index]['name']] for index in g['skins'][n['skin']]['joints']]
                joints=np.asarray(js)[array(g,b,a['JOINTS_0'])];ws=array(g,b,a['WEIGHTS_0'])
                if g['accessors'][a['WEIGHTS_0']].get('normalized'):ws=ws/np.iinfo(ws.dtype).max
                weights=[{int(k):float(v) for k,v in zip(j,w) if v>0} for j,w in zip(joints,ws)]
            else:weights=s.bones[jname]
            s.mesh(n['name'],matmap[p['material']],pos,tri,uv,weights,norms)
            origin=n.get('extras',{})
            if head and 'donor_primitive' in origin:
                s.g['asset'].setdefault('extras',{}).setdefault('donorHead',[]).append({
                    'component':n['name'],'sourceFile':origin['donor'],
                    'sourceMesh':int(origin['donor_primitive']),'originalTriangles':int(origin['donor_base_triangles']),
                    'triangles':int(len(tri))})
rig=json.loads((GAME/'characters/boofio/skeleton.json').read_text())['joints']
s=Store(rig);make_body(s)
# The relaxed address silhouette is broader through the shoulder and leans forward from the waist.
# Cloth moves with the arm caps, tapering to the original fit before either hand reaches the club.
for mat,chunks in s.groups.items():
    for i,(pos,norm,uv,j,w,faces,name) in enumerate(chunks):
        if s.g['materials'][mat]['extras']['wardrobeRole'] in ('trousers','waistband'):
            # Shape the seat behind the belt while the knee and shoe stay on their fitted points.
            x,y,z=pos.T
            fullness=smooth(.37,.525,y)*(1-smooth(.555,.625,y))
            p=pos.copy();p[:,2]-=.014*fullness*(.35+.65*smooth(.012,.12,-z))
            chunks[i]=(p,calc_normals(p,faces),uv,j,w,faces,name)
            continue
        if pos[:,1].min()<.58 or pos[:,1].max()<.68:continue
        x,y,z=pos.T
        chest=smooth(.62,.835,y)*(1-smooth(.13,.31,abs(x)))
        p=pos.copy()
        p[:,0]+=x*.12*chest
        p[:,1]+=.060*chest
        p[:,2]+=(.056+z*.14)*chest
        chunks[i]=(p,calc_normals(p,faces),uv,j,w,faces,name)
for name in ['head','hands']:merge(s,args.components/(name+'.glb'),name=='head')
s.g['asset']['extras']={**s.g['asset'].get('extras',{}),'name':'Boofio | Glasshouse Estate','version':'3.0','units':'metres',
 'coordinateSystem':'+Y up, +Z front, +X golfer left / shot direction',
 'design':'Golf adaptation of Mario OBJ by MatiasH290, with fitted estate wardrobe, facial sculpt, and golf rig.',
 'gameFit':'boofio-right-handed-v1','materialRoles':'wardrobeRole on every material'}
from donor_body import tailor_mario_body
tailor_mario_body(s, HERE/'donor/mario_obj.glb')
from detail_rig import apply_detail_rig
apply_detail_rig(s)
s.save(args.output)
print(args.output,'material groups',len(s.g['meshes']),'triangles',sum(s.g['accessors'][p['indices']]['count']//3 for m in s.g['meshes'] for p in m['primitives']))
