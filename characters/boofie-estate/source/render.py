"""Blender reproducibility: render the actual shipped skinned and posed golfer."""
import bpy, math, sys, os
from pathlib import Path
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
model,out=args[:2]
pose=args[2] if len(args)>2 else 'Idle'
frame=int(args[3]) if len(args)>3 else 0
view=args[4] if len(args)>4 else 'front'
size=int(args[5]) if len(args)>5 else 750
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=model)
sc=bpy.context.scene
print('actions',[a.name for a in bpy.data.actions])
for ob in sc.objects:
    anim=ob.animation_data
    if not anim:continue
    # Each imported glTF animation is represented by matching NLA tracks per affected object.
    wanted=None
    for tr in anim.nla_tracks:
        if tr.name==pose and tr.strips:wanted=tr.strips[0].action
        tr.mute=True
    if wanted is not None:anim.action=wanted
    elif ob.type=='ARMATURE':
        anim.action=bpy.data.actions.get(pose)
sc.frame_set(frame)
sc.render.engine='CYCLES';sc.cycles.samples=48 if size<850 else 80
import _cycles
sc.cycles.use_denoising=bool(getattr(_cycles,'with_openimagedenoise',False))
sc.world=bpy.data.worlds.new('Overcast estate skylight');sc.world.use_nodes=True
sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.40,.465,.51,1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value=.56
def light(name,loc,power,size,color,target=(0,0,.78)):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color
    o=bpy.data.objects.new(name,d);sc.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
light('Amber left window',(-2.5,-3.1,4.3),280,2.8,(1,.82,.63))
light('Blue sky fill',(2.5,-1.7,2.2),115,3,(.72,.84,1))
light('Sun through canopy',(1,1.6,3),260,1.6,(1,.80,.52))
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.006));floor=bpy.context.object
mat=bpy.data.materials.new('Studio floor');mat.diffuse_color=(.046,.069,.052,1);floor.data.materials.append(mat)
camera=bpy.data.cameras.new('Camera');ob=bpy.data.objects.new('Camera',camera);sc.collection.objects.link(ob);sc.camera=ob
viewpoints={'front':(-2.0,-3.85,1.6),'swingstudy':(-.78,-3.95,1.12),'left':(-3.45,-1.25,1.25),'hero':(-3.08,-2.22,1.32),'back':(-2.85,2.5,1.45),'face':(-1.4,-3.0,1.5),'truefront':(0,-4.0,1.45),'portrait':(-2.85,-2.07,1.34),'grip':(-1.46,-2.28,1.07)}
ob.location=viewpoints[view]
focus=(0,-.10,.68) if view not in ('face','portrait') else (0,-.12,1.12)
if view=='left':focus=(0,-.13,.66)
if view=='grip':
    grip_arm=next(o for o in sc.objects if o.type=='ARMATURE')
    grip_bones=[p for p in grip_arm.pose.bones if p.name in {'L_hand_023','R_hand_040'}]
    if len(grip_bones)!=2:raise ValueError('Both fitted wrists are needed for the grip view.')
    focus=sum((grip_arm.matrix_world@p.head for p in grip_bones),Vector((0,0,0)))*.5
    focus.z-=.033
ob.rotation_euler=(Vector(focus)-ob.location).to_track_quat('-Z','Y').to_euler()
camera.type='ORTHO';camera.ortho_scale=1.87 if view not in ('face','portrait') else .77
if view=='grip':camera.ortho_scale=.35
sc.render.resolution_x=size;sc.render.resolution_y=int(size*.98);sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG';sc.render.filepath=out;sc.render.film_transparent=False
sc.view_settings.view_transform='AgX'
if len(args)>6:
    # The photograph, native authoring file and exported rig coordinates share
    # this exact imported armature, pose, scene and camera.
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import native_master
    native_master.export(sc,model,args[6],args[7] if len(args)>7 else None)
    sc.render.filepath=out
if view=='swingstudy':
    import json,struct,numpy as np
    raw=Path(model).read_bytes()
    g=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
    contact=next(a['extras'] for a in g['animations'] if a['name']==pose)
    centre=contact['ball_center_m']
    duration=contact['time_seconds']/.68
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36,ring_count=18,radius=.021335,
        location=(centre[0],-centre[2],centre[1]))
    ball=bpy.context.object;ball.name='Golf ball • animation contact marker'
    for face in ball.data.polygons:face.use_smooth=True
    ballmat=bpy.data.materials.new('Ivory golf ball');ballmat.diffuse_color=(.94,.92,.86,1)
    ball.data.materials.append(ballmat)
    phases=[('address',0),('backswing',.45),('contact',.68),('finish',.96)]
    def set_phase(phase):
        frame=duration*sc.render.fps*phase
        sc.frame_set(math.floor(frame),subframe=frame%1)
    # Look along one fixed direction throughout, fitting the bounds of the actual
    # golfer and active club at all four phases. All panels share a common scale.
    spans=[]
    basis=ob.rotation_euler.to_matrix()
    for label,phase in phases:
        set_phase(phase)
        graph=bpy.context.evaluated_depsgraph_get()
        for meshobj in sc.objects:
            if meshobj.type!='MESH' or meshobj==floor:continue
            evalobj=meshobj.evaluated_get(graph)
            if min(abs(scale) for scale in evalobj.scale)<.001:continue
            points=np.zeros(len(evalobj.data.vertices)*3,dtype='f')
            evalobj.data.vertices.foreach_get('co',points); points=points.reshape(-1,3)
            tr=np.asarray(evalobj.matrix_world)
            cam_coords=(points@tr[:3,:3].T+tr[:3,3]) @ np.asarray(basis)
            spans.append(np.vstack((cam_coords.min(axis=0),cam_coords.max(axis=0))))
    low=np.vstack(spans).min(axis=0);high=np.vstack(spans).max(axis=0)
    target=basis@Vector((low+high)*.5)
    ob.location=target+basis@Vector((0,0,4.4))
    camera.ortho_scale=float(max((high-low)[0],(high-low)[1]/.98)*1.055)
    outdir=Path(out);outdir.mkdir(exist_ok=True,parents=True)
    for label,phase in phases:
        set_phase(phase);ball.hide_render=phase>.68
        sc.render.filepath=str(outdir/(label+'.png'));bpy.ops.render.render(write_still=True)
else:
    bpy.ops.render.render(write_still=True)
