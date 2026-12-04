"""Reopen a Blender master and verify its editable armature and coordinated clips.

blender -b model.blend --python-exit-code 1 -P check_native_master.py -- model.glb report.json
"""
import bpy
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

model, path = map(Path,sys.argv[sys.argv.index('--')+1:])
raw=model.read_bytes()
g=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
names=[g['nodes'][i]['name'] for i in g['skins'][0]['joints']]
scene=bpy.context.scene
arm=next(o for o in scene.objects if o.type=='ARMATURE')
assert set(names)==set(arm.data.bones.keys())
collections={c.name:len(c.bones) for c in arm.data.collections}
assert sum(collections.values())==len(names)
images=[im for im in bpy.data.images if im.source=='FILE']
assert all(im.packed_file for im in images), [(im.name,im.filepath) for im in images if not im.packed_file]
tracks={o.name:next((t for t in o.animation_data.nla_tracks if t.name=='Boofio · all eight motions'),None)
        for o in scene.objects if o.animation_data}
clips=[a['name'] for a in g['animations']]
arm_track=tracks[arm.name]
assert [s.name for s in arm_track.strips]==clips
assert all(not s.mute for s in arm_track.strips)
roots=[]
for club in ('driver','iron','wedge','putter'):
    roots.append(next(o for o in scene.objects if o.type=='MESH' and o.name.startswith(club+'_')))
def point(p):return tuple(round(float(v),6) for v in p)
def pose():
    arm_evaluated=arm.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return {p.name:point(arm_evaluated.matrix_world@p.head) for p in arm_evaluated.pose.bones}
report={}
for strip in arm_track.strips:
    name=strip.name
    start=scene.timeline_markers[name].frame
    assert abs(start-strip.frame_start)<1.e-3
    sample=[]
    for phase in (0,.18,.39,.68,.89):
        frame=start+(strip.frame_end-strip.frame_start)*phase
        scene.frame_set(math.floor(frame),subframe=frame%1)
        sample.append(pose())
        active=[o.name.split('_')[0] for o in roots if min(abs(v) for v in o.scale)>.01]
        expected='driver' if name=='Idle' else (name.split('_')[1] if name.startswith('Swing') else 'putter')
        assert active==[expected], (name,phase,expected,active)
    max_delta=max(math.dist(s1[j],s2[j]) for j in names for s1,s2 in zip(sample,sample[1:]))
    assert max_delta>.003, f'Static native animation: {name}'
    report[name]={'startFrame':start,'endFrame':round(float(strip.frame_end),3),
                  'maximumObservedJointDisplacementM':round(max_delta,6),'visibleClub':expected}
all_materials={slot.material.name for o in scene.objects if o.type=='MESH' for slot in o.material_slots if slot.material}
result={'modelSHA256':hashlib.sha256(raw).hexdigest(),'blender':bpy.app.version_string,'joints':len(names),
        'boneCollections':collections,'packedImages':len(images),'materialsInScene':len(all_materials),
        'framesPerSecond':scene.render.fps,'shotsAndFittedProps':report}
path.write_text(json.dumps(result,indent=2)+'\n')
print('Verified native authoring master',result['joints'],'joints,',len(report),'coordinated actions.')
