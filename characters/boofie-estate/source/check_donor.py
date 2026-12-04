"""Locate the supplied body's tailored geometry in the batched and skinned golfer."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import numpy as np
from geometry import array, read_glb

def check(path, source):
    gltf, data = read_glb(path)
    donor=gltf['asset']['extras']['donorBody']
    assert donor['sha256']==sha256(source.read_bytes()).hexdigest()
    # The fitter emits records in the same per-material and component order
    # as Store.flush. Retain this order for matching the paired trouser legs.
    by_name=defaultdict(list)
    for record in donor['surfaces']:
        by_name[record['component']].append(record)
    rows=[]
    face_source={r['component']:r for r in gltf['asset']['extras'].get('donorHead',[])}
    face_rows=[]
    for mesh in gltf['meshes']:
        ranges=mesh.get('extras',{}).get('componentRanges',[])
        if not ranges:continue
        p=mesh['primitives'][0]
        tri=array(gltf,data,p['indices']).reshape(-1,3)
        weights=array(gltf,data,p['attributes']['WEIGHTS_0'])
        joints=array(gltf,data,p['attributes']['JOINTS_0'])
        for r in ranges:
            is_head=r['component'] in face_source
            if not is_head and not by_name[r['component']]:continue
            record=face_source.pop(r['component']) if is_head else by_name[r['component']].pop(0)
            f=tri[r['firstTriangle']:r['firstTriangle']+r['triangleCount']]
            assert len(f)==record['triangles'] and len(f)>0
            assert f.min()>=r['firstVertex'] and f.max()<r['firstVertex']+r['vertexCount']
            v=np.unique(f)
            weighted=np.unique(joints[v][weights[v]>.0001])
            names=[gltf['nodes'][gltf['skins'][0]['joints'][j]]['name'] for j in weighted]
            (face_rows if is_head else rows).append(dict(component=record['component'],side=record.get('side','centre'),sourceMesh=record['sourceMesh'],
                             material=gltf['materials'][p['material']]['name'],triangles=len(f),
                             vertexCount=len(v),weightedJoints=names))
    assert len(rows)==len(donor['surfaces']) and not any(by_name.values())
    assert len(face_rows)==2 and not face_source,'Missing fitted donor head and hair'
    return {'headSurfaces':face_rows,'sourceSHA256':donor['sha256'],'sourceCredit':donor['attribution'],'bodySurfaces':rows,
            'bodyTriangles':sum(row['triangles'] for row in rows)}
