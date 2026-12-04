"""Prepare the imported animated golfer as a self-contained Blender authoring file."""
import json
import math
import struct
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view


def family(name):
    word=name.lower()
    if any(x in word for x in ('eye','lid','brow','mouth','smile','jaw','cheek','lip','nose','moustache','mandible','malar')):
        return 'Expression'
    if any(x in word for x in ('thumb','finger','hand','palm','knuckle')):
        return 'Grip'
    if any(x in word for x in ('arm','elbow','wrist','shoulder','clav','sleeve','deltoid','upper_contour','fore_contour')):
        return 'Arms'
    if any(x in word for x in ('leg','knee','thigh','toe','foot','calf','shin','ankle','heel')):
        return 'Legs'
    return 'Core'


def animation_reel(scene, arm, gltf):
    # glTF imports the pose and each club as different object actions. Scheduling
    # them at the same start frames makes the native timeline directly playable.
    schedules=[]
    cursor=0
    for clip in gltf['animations']:
        action=next(track.strips[0].action for track in arm.animation_data.nla_tracks
                    if track.name==clip['name'] and track.strips)
        start,end=action.frame_range
        duration=float(end-start)
        scene.timeline_markers.new(clip['name'],frame=cursor)
        if clip.get('extras',{}).get('event')=='club_contact':
            hit=cursor+int(round(clip['extras']['time_seconds']*scene.render.fps/scene.render.fps_base))
            scene.timeline_markers.new(clip['name'].removeprefix('Swing_')+' · contact',frame=hit)
        schedules.append((clip['name'],cursor,duration))
        cursor+=math.ceil(duration)+1
    for obj in scene.objects:
        animation=obj.animation_data
        if not animation or not animation.nla_tracks:continue
        actions={track.name:track.strips[0].action for track in animation.nla_tracks if track.strips}
        animation.action=None
        for track in animation.nla_tracks:track.mute=True
        sequence=animation.nla_tracks.new()
        sequence.name='Boofio · all eight motions'
        for clip,start,duration in schedules:
            if clip not in actions:continue
            strip=sequence.strips.new(clip,start,actions[clip])
            strip.name=clip
            strip.blend_type='REPLACE'
            strip.extrapolation='HOLD_FORWARD'
            strip.blend_in=0.0
            strip.blend_out=0.0
    scene.frame_start=0
    scene.frame_end=cursor-1
    scene.frame_set(0)
    return {name:start for name,start,duration in schedules}


def export(scene, model, path, landmarks):
    raw=Path(model).read_bytes()
    gltf=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
    names=[gltf['nodes'][n]['name'] for n in gltf['skins'][0]['joints']]
    arm=next(o for o in scene.objects if o.type=='ARMATURE')
    game=Path(__file__).resolve().parents[3]
    base_path=game/'characters/boofio/skeleton.json'
    base_names={j['name'] for j in json.loads(base_path.read_text())['joints']}
    if set(arm.data.bones.keys())!=set(names):
        raise ValueError('The native master lost a joint during import.')
    colors={'Core':'THEME04','Expression':'THEME03','Arms':'THEME02','Grip':'THEME09','Legs':'THEME06'}
    buckets={key:arm.data.collections.new(key) for key in colors}
    for bone in arm.data.bones:
        key=family(bone.name)
        original=list(bone.collections)
        buckets[key].assign(bone)
        for collection in original:collection.unassign(bone)
        bone.color.palette=colors[key]
        bone['role']='detailed deformation' if bone.name not in base_names else 'base motion'
    for collection in list(arm.data.collections):
        if not collection.bones:arm.data.collections.remove(collection)
    arm.data.display_type='STICK'
    arm.show_in_front=True
    # Keep the mesh unobstructed until the artist enters pose mode.
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(False)
    bpy.context.view_layer.objects.active=None
    bpy.context.view_layer.update()
    camera=scene.camera
    focus=(0,-.10,.68)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            space=area.spaces.active
            space.region_3d.view_distance=2.13
            space.region_3d.view_location=focus
            space.region_3d.view_rotation=camera.rotation_euler.to_quaternion()
            space.region_3d.view_perspective='ORTHO'
            space.overlay.show_extras=False
            space.overlay.show_relationship_lines=False
            space.overlay.show_overlays=False
            space.shading.type='MATERIAL'
    for ob in scene.objects:
        if ob.type=='LIGHT' or ob.type=='CAMERA':ob.hide_select=True
    scene.render.fps=24
    schedule=animation_reel(scene,arm,gltf)
    scene.render.filepath='//Boofio_studio.png'
    origin=gltf['asset'].get('extras',{}).get('donorBody',{})
    if origin:
        attribution=origin['attribution']
        scene['source_model']=origin['sourceFile']
        scene['source_sha256']=origin['sha256']
        for key in ('author','license','source'):
            if key in attribution:scene['source_'+key]=str(attribution[key])
    scene['character']='Boofio'
    scene['rig_joints']=len(names)
    scene['motion_clips']=', '.join(a['name'] for a in gltf['animations'])
    scene['pose_note']='Scrub the labelled timeline to inspect the eight coordinated golfer and club actions. Turn on Viewport Overlays and select the armature in the Outliner to pose it. Toggle the Expression, Core, Arms, Grip and Legs bone collections individually.'
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    if not landmarks:return
    projected={}
    for bone in arm.pose.bones:
        world=arm.matrix_world@bone.head
        p=world_to_camera_view(scene,camera,world)
        projected[bone.name]={'xy':[float(p.x),1.-float(p.y)],
            'parent':bone.parent.name if bone.parent else None,
            'family':family(bone.name),'detail':bone.name not in base_names}
    Path(landmarks).write_text(json.dumps({'joints':len(names),'baseJoints':len(base_names),
        'view':camera.name,'pose':'Idle','timelineStarts':schedule,'points':projected},indent=2)+'\n')
