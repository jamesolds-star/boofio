"""Run inside Blender to verify the imported, evaluated hands against the actual grip mesh."""
import bpy,sys,json,struct
from pathlib import Path
from mathutils.bvhtree import BVHTree

source,output = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path(source).resolve()))
scene=bpy.context.scene
arm=next(o for o in scene.objects if o.type=='ARMATURE')
glove=next(o for o in scene.objects if o.type=='MESH' and 'pearl cabretta' in o.name.lower())
# Blender import must retain the complete glTF skin, including the original
# game skeleton in its established order and any weighted expressive joints.
raw=Path(source).read_bytes()
json_length=struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:20+json_length])
skin_names=[doc['nodes'][i]['name'] for i in doc['skins'][0]['joints']]
game=Path(__file__).resolve().parents[4]
expected=[j['name'] for j in json.loads((game/'characters/boofio/skeleton.json').read_text())['joints']]
assert skin_names[:len(expected)]==expected, 'Golf skeleton prefix changed'
assert set(skin_names)==set(arm.data.bones.keys()), 'Blender armature is missing glTF skin joints'
assert any(m.type=='ARMATURE' and m.object==arm for m in glove.modifiers)
sides=[]
for v in glove.data.vertices:
    g=max(v.groups,key=lambda item:item.weight).group
    sides.append(glove.vertex_groups[g].name[0])
if set(sides)!={'L','R'}:raise ValueError('Unidentified glove vertex group')
report={'nativeImport':bpy.app.version_string,'master':Path(source).name,'bones':len(arm.data.bones),
    'metric':'Nearest evaluated glove vertex to an actual rendered rubber-grip triangle, in millimetres. The rubber material outside the hand-grip area is excluded.','clips':{}}
for club in ['driver','iron','wedge','putter']:
    clip='Swing_'+club
    stick=next(o for o in scene.objects if o.type=='MESH' and o.name.startswith(club+'_'))
    for o in scene.objects:
        data=o.animation_data
        if not data:continue
        tracks=[track for track in data.nla_tracks if track.name==clip and track.strips]
        for track in data.nla_tracks:track.mute=True
        if tracks:data.action=tracks[0].strips[0].action
        elif o==arm:raise ValueError('Missing imported action '+clip)

    start,end=arm.animation_data.action.frame_range
    gripMat=next(i for i,slot in enumerate(stick.material_slots) if slot.material and slot.material.name.startswith('Grip / rubber'))
    lead=bpy.data.objects[club+'_Grip_Lead'].location;trail=bpy.data.objects[club+'_Grip_Trail'].location
    axis=(trail-lead).normalized()
    polys=[p.vertices[:] for p in stick.data.polygons if p.material_index==gripMat and -.065<(p.center-lead).dot(axis)<.165]
    if not polys:raise ValueError('No butt/grip geometry')
    tree=BVHTree.FromPolygons([v.co.copy() for v in stick.data.vertices],polys,all_triangles=False)
    rows=[]
    for phase in [0,.28,.52,.63,.68,.76,.95,1]:
        frame=start+(end-start)*phase;scene.frame_set(int(frame),subframe=frame%1)
        graph=bpy.context.evaluated_depsgraph_get()
        hand=glove.evaluated_get(graph);stickEval=stick.evaluated_get(graph)
        toClub=stickEval.matrix_world.inverted()@hand.matrix_world
        mins={'L':float('inf'),'R':float('inf')}
        for side,v in zip(sides,hand.data.vertices):
            hit=tree.find_nearest(toClub@v.co,.014)
            if hit[0] is not None:mins[side]=min(mins[side],hit[3]*1000)
        if max(mins.values())>4:raise AssertionError((clip,phase,mins))
        rows.append({'phase':phase,'nearestGripSurface_mm':{k:round(v,3) for k,v in mins.items()}})
    report['clips'][club]=rows
Path(output).write_text(json.dumps(report,indent=2))
print('NATIVE_HAND_CONTACT',json.dumps({k:{side:max(r['nearestGripSurface_mm'][side] for r in rows) for side in ['L','R']} for k,rows in report['clips'].items()}))
