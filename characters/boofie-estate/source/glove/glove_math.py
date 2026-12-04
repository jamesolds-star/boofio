import json,os,subprocess,tempfile
from glove_paths import game_root
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation

HERE=Path(__file__).resolve().parent
GAME=game_root(HERE)
rig=json.loads((GAME/'characters/boofio/skeleton.json').read_text())['joints']
rest=np.array([j['rest_world_m'] for j in rig])
index={j['name']:i for i,j in enumerate(rig)}
parents=[index.get(j['parent'],-1) for j in rig]
with tempfile.TemporaryDirectory(prefix='boofie-hand-poses-') as td:
    path=Path(td)/'sample.json'
    subprocess.run(['node',str(GAME/'animation/check-swing.mjs')],check=True,
                   env={**os.environ,'PPG_POSES':str(path)},stdout=subprocess.DEVNULL)
    poses=json.loads(path.read_text())
clubs=json.loads((GAME/'animation/clubs/catalogue.json').read_text())['variants']
def norm(v):
    return v/(np.linalg.norm(v)+1e-12)
def fk(joints):
    out=np.tile(np.eye(4),(len(rig),1,1))
    for i,j in enumerate(joints):
        out[i,:3,3]=j['translation']
        out[i,:3,:3]=Rotation.from_quat(j['rotation']).as_matrix()
        if parents[i]>=0: out[i]=out[parents[i]]@out[i]
    return out
def palette(joints):
    m=fk(joints)
    m[:,:3,3]-=np.einsum('nij,nj->ni',m[:,:3,:3],rest)
    return m
def grip(pose,club):
    c=pose['club']; p=np.array(c['translation']); q=Rotation.from_quat(c['rotation'])
    a=next(a for a in clubs if a['type']==club)
    return p,p+q.apply(a['trail_anchor_m'])
