"""Inspect the runtime and authored GLBs, validate their skin and write their build inventory."""
import hashlib
import json
from pathlib import Path
import numpy as np
from geometry import read_glb,array

ROOT=Path(__file__).resolve().parents[1]

def check(path):
    g,b=read_glb(path)
    nn=[];ww=[];bounds=[];tri=0
    skin=g['skins'][0]
    palette=skin['joints']
    support=np.zeros(len(palette),dtype=int)
    original=[x['name'] for x in json.loads((ROOT.parent/'boofio/skeleton.json').read_text())['joints']]
    assert [g['nodes'][node]['name'] for node in palette[:len(original)]]==original
    helpers=palette[len(original):]
    for m in g['meshes']:
        for p in m['primitives']:
            a=p['attributes'];pos=array(g,b,a['POSITION']);normal=array(g,b,a['NORMAL'])
            assert np.isfinite(pos).all() and np.isfinite(normal).all()
            idx=array(g,b,p['indices']).reshape(-1)
            assert idx.size%3==0 and idx.max()<len(pos)
            tri+=idx.size//3
            if 'WEIGHTS_0' in a:
                weights=array(g,b,a['WEIGHTS_0'])
                joints=array(g,b,a['JOINTS_0'])
                ww.append(abs(weights.sum(axis=1)-1).max())
                np.add.at(support,joints[weights>.001],1)
                assert joints.max()<len(g['skins'][0]['joints'])
                bounds.append([pos.min(axis=0),pos.max(axis=0)])
            # Coincident point-tips at the ends of fine decorative strokes can have null normals.
            lengths=np.linalg.norm(normal,axis=1)
            nn.append(abs(lengths[lengths>.01]-1).max())
    assert max(ww)<1e-5 and max(nn)<1e-4
    assert helpers and all(g['nodes'][i].get('extras',{}).get('boofioDetail') for i in helpers)
    assert np.all(support[len(original):]>0),'Every appended joint must deform visible vertices'
    assert len(set(g['nodes'][node]['name'] for node in palette))==len(palette)
    for clip in g.get('animations',[]):
        targets={channel['target']['node'] for channel in clip['channels']}
        assert set(helpers)<=targets,clip['name']
    return g,dict(file=path.name,bytes=path.stat().st_size,sha256=hashlib.sha256(path.read_bytes()).hexdigest(),skinJoints=len(palette),originalGolfJoints=len(original),weightedDetailJoints=len(helpers),materials=len(g['materials']),embeddedImages=len(g['images']),trianglesIncludingProps=tri,maximumNormalLengthError=float(max(nn)),maximumWeightSumError=float(max(ww)),bindBoundsM=[np.min(np.array(bounds)[:,0],axis=0).tolist(),np.max(np.array(bounds)[:,1],axis=0).tolist()],clips=[{'name':clip['name'],'channels':len(clip['channels'])} for clip in g.get('animations',[])])
if __name__=='__main__':
    rig,rt=check(ROOT/'Boofie_Estate_Golfer.glb')
    _,portable=check(ROOT/'export/Boofie_Estate_Golfer.glb')
    assert [x['name'] for x in portable['clips']]==['Idle','Swing_driver','Swing_iron','Swing_wedge','Swing_putter','Result_birdie','Result_par','Result_bogey']
    out=dict(runtime=rt,standalone=portable,materialRoles={m['name']:m['extras']['wardrobeRole'] for m in rig['materials']})
    (ROOT/'asset-check.json').write_text(json.dumps(out,indent=2)+'\n')
    print(json.dumps([rt,portable]))
