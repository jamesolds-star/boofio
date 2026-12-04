import bpy, math, mathutils, os, sys
from mathutils import Vector
from math import sin,cos,sqrt,pi,exp,atan2
from pathlib import Path
root=Path(os.environ.get('BOOFIE_HEAD_WORK',Path(__file__).parent))
root.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=.515; ZBASE=.943; FORWARD=.018
def linear(i):
 v=i/255;return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4
def col(h): return tuple(linear(int(h[i:i+2],16)) for i in (0,2,4))+(1,)
def mat(name,colour,rough=.55,metal=0,tex=None,norm=None):
 m=bpy.data.materials.new(name);m.diffuse_color=col(colour);m.use_nodes=True
 b=m.node_tree.nodes.get('Principled BSDF'); b.inputs['Base Color'].default_value=col(colour);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
 if tex:
  t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(str(root/tex),check_existing=True);m.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
 if norm:
  t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(str(root/norm),check_existing=True);t.image.colorspace_settings.name='Non-Color'
  n=m.node_tree.nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.41;m.node_tree.links.new(t.outputs['Color'],n.inputs['Color']);m.node_tree.links.new(n.outputs['Normal'],b.inputs['Normal'])
 return m
skin=mat('Complexion | apricot','eca984',.62);facepaint=mat('Complexion | painted cheek and chin','e8a785',.58,tex='face-complexion.jpg');skinmid=mat('Complexion | warm eyelid','e9aa91',.57,tex='eyelid-satin.jpg');rose=mat('Auburn blush | alar and ear','db9679',.62)
nosemat=mat('Complexion | warm nose','e8a17b',.48,tex='nose-complexion.jpg');lower=mat('Complexion | waterline','c7837b',.62)
inner=mat('Ear concha | painted undertone','d59173',.67,tex='ear-concha.png');crease=mat('Skin | warm crease','af7057',.68)
lip=mat('Lips | terracotta','db977d',.6); mouth=mat('Smile | deep sienna','834831',.67)
hair=mat('Hair | burnished chestnut','573525',.68); hairlow=mat('Hair | cocoa shadow','42291f',.66)
brow=mat('Brows | dark umber','382a20',.56); moust=mat('Moustache | walnut','35251d',.59,tex='moustache-pile.jpg');lash=mat('Skin | warm lash margin','965d52',.52);moushi=mat('Moustache | soft auburn','483122',.60)
wool=mat('Balmoral | loden herringbone','363f28',.88,tex='cap-wool.jpg',norm='cap-weave-normal.png')
band=mat('Balmoral | grosgrain underband','363a28',.84); welt=mat('Balmoral | rolled wool welt','454b33',.86)
thread=mat('Balmoral | saddle stitch','656749',.82); badge=mat('Hat pin | chased antique gold','cfaa55',.35,.56); badgehi=mat('Hat pin | polished rib','edc875',.31,.66)
eyes={s:mat('Eyes | '+('L' if s>0 else 'R')+' teal iris and capillaries','e7d4c7',.32,tex='eye-left.png' if s>0 else 'eye-right.png') for s in [-1,1]}
def assign(o,name,m,joint=None):
 o.name=name;o.data.materials.append(m)
 if joint:o['joint']=joint
 return o
def mesh(name,verts,faces,m,uv=None,joint=None):
 data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);assign(o,name,m,joint)
 if uv:
  l=data.uv_layers.new(name='UVMap')
  for loop in data.loops:l.data[loop.index].uv=uv[loop.vertex_index]
 for f in data.polygons:f.use_smooth=True
 return o
def surf(name,fn,nu,nv,m,uvfn=None,reverse=False,joint=None):
 vs=[]; fs=[]; uv=[]
 for j in range(nv+1):
  v=j/nv
  for i in range(nu+1):
   u=i/nu; vs.append(fn(u,v)); uv.append(uvfn(u,v) if uvfn else (u,v))
 for j in range(nv):
  for i in range(nu):
   a=j*(nu+1)+i;f=(a,a+1,a+nu+2,a+nu+1);fs.append(f[::-1] if reverse else f)
 return mesh(name,vs,fs,m,uv,joint)
def ell(name,loc,scale,m,rot=(0,0,0),joint=None,seg=40,rings=24):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=rings,location=loc);o=assign(bpy.context.object,name,m,joint);o.scale=scale;o.rotation_euler=rot
 for p in o.data.polygons:p.use_smooth=True
 return o
def cat(points,t):
 k=min(len(points)-2,int(t*(len(points)-1))); q=t*(len(points)-1)-k
 a,b,c,d=[Vector(points[max(0,min(len(points)-1,i))]) for i in (k-1,k,k+1,k+2)]
 return .5*((2*b)+(-a+c)*q+(2*a-5*b+4*c-d)*q*q+(-a+3*b-3*c+d)*q*q*q)
def sweep(name,pt,radii,m,depth=1,steps=32,sides=10,joint=None):
 def f(u,v):
  c=cat(pt,u);t=cat(pt,min(1,u+.001))-cat(pt,max(0,u-.001));t.normalize()
  b=Vector((0,-1,0));b=b-t*t.dot(b);b.normalize();n=b.cross(t);n.normalize()
  rad=max(.0002,cat([(r,0) for r in radii],u).x)
  return c+rad*(cos(v*2*pi)*n+sin(v*2*pi)*b*depth)
 return surf(name,f,steps,sides,m,reverse=True,joint=joint)
# The head silhouette changes at the chin, soft malar pads, temples and hairline.
rings=[(-.014,.015,.014,.035),(.017,.144,.125,.092),(.070,.240,.233,.163),(.15,.313,.296,.228),(.225,.354,.334,.273),(.33,.365,.320,.313),(.445,.366,.315,.329),(.54,.366,.301,.33),(.64,.354,.28,.33),(.72,.322,.253,.30),(.79,.25,.21,.24),(.842,.115,.107,.14),(.86,.002,.002,.002)]
# Monotone Hermite interpolation keeps a continuous normal across jaw, cheek and temple.
# Linear ring segments create a horizontal lighting seam on the side of the face.
def profile_slope(i,k):
 if i==0:return (rings[1][k]-rings[0][k])/(rings[1][0]-rings[0][0])
 if i==len(rings)-1:return (rings[-1][k]-rings[-2][k])/(rings[-1][0]-rings[-2][0])
 prev,cur,nxt=rings[i-1:i+2];h0=cur[0]-prev[0];h1=nxt[0]-cur[0]
 a=(cur[k]-prev[k])/h0;b=(nxt[k]-cur[k])/h1
 if a*b<=0:return 0
 w1=2*h1+h0;w2=h1+2*h0
 return (w1+w2)/(w1/a+w2/b)
slopes=[[profile_slope(i,k) for k in (1,2,3)] for i in range(len(rings))]
def dims(z):
 for i in range(len(rings)-1):
  if z<=rings[i+1][0]:
   a,b=rings[i],rings[i+1];h=b[0]-a[0];t=max(0,(z-a[0])/h)
   return [(2*t**3-3*t*t+1)*a[j]+(t**3-2*t*t+t)*h*slopes[i][j-1]+(-2*t**3+3*t*t)*b[j]+(t**3-t*t)*h*slopes[i+1][j-1] for j in (1,2,3)]
 return [.002]*3
def cheek(x,z):
 # Malar fat sits high and to the outside of the nostril. The oblique nasolabial
 # trough separates the rounded cheek from the convex upper lip without a dark outline.
 ax=abs(x); near=1.0 if x<0 else .91
 malar=.074*exp(-((ax-.221)/.115)**2-((z-.342)/.089)**2)
 muzzle=.055*exp(-((ax-.107)/.160)**2-((z-.206)/.102)**2)
 pad=.031*exp(-((ax-.247)/.098)**2-((z-.218)/.115)**2)
 rise=(z-.219)/.105
 smilebed=-.019*exp(-((ax-(.229-.059*rise))/.029)**2-rise**2)
 chin=.019*exp(-(ax/.151)**2-((z-.074)/.064)**2)
 # Socket, lower orbital fat and swept outer canthus are continuous with the skull.
 # The eyelids mount directly into this face surface without an overlapping annular patch.
 under=.072*exp(-((ax-.148)/.105)**2-((z-.368)/.057)**2)
 over=.071*exp(-((ax-.155)/.112)**2-((z-.571)/.068)**2)
 canthus=.046*exp(-((ax-.269)/.055)**2-((z-.464)/.079)**2)
 return malar+near*(muzzle+pad+smilebed)+chin+under+over+canthus
def front(x,z):
 rx,fr,b=dims(z);q=sqrt(max(0,1-(x/rx)**2));return -fr*q-cheek(x,z)*q
def headshape(u,v):
 z=-.014+v*.874; rx,fr,b=dims(z);a=(u*2-1)*pi;q=cos(a);x=rx*sin(a)
 return (x,-(fr if q>=0 else b)*q-cheek(x,z)*max(0,q),z)
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fit_donor_head import attach
attach(mesh,facepaint,hair,front)
for s in [-1,1]:
 zaxis=Vector((0,0,1))
 # Eyes with hand-painted iris, natural orbital tilt and distinct moist lid margins.
 center=Vector((s*.148,-.280,.471)); normal=Vector((s*.31,-.951,0));right=Vector((.951,s*.31,0))
 ex,ey,ez=.127,.076,.128
 def ep(phi,lat,fat=1):
  return center+right*(ex*sin(phi)*cos(lat)*fat)+normal*(ey*cos(phi)*cos(lat)*fat)+zaxis*(ez*sin(lat)*fat)
 def full(u,v):return ep((2*u-1)*pi,(v-.5)*pi)
 def eyeuv(u,v):
  p=(2*u-1)*pi;t=(v-.5)*pi;return (.5+.5*sin(p)*cos(t),.5+.5*sin(t))
 surf('Eye • painted petrol iris '+str(s),full,72,44,eyes[s],eyeuv)
 def edge(p):
  return -.137+.030*cos(p)**2-.180*s*sin(p)+(.028 if s<0 else -.016)
 def ledge(p):return -.746+.57*sin(p)**2-.067*s*sin(p)
 for upper,zmat in [(True,skinmid),(False,skin)]:
  def lidfn(u,v):
   p=(2*u-1)*pi*.58; a=edge(p) if upper else ledge(p)
   t=(a+(pi/2-a)*v) if upper else (-pi/2+(a+pi/2)*v)
   lift=sin(pi*v)**1.3*(.027 if upper else .012)*max(0,cos(p))
   return ep(p,t,1.048)+normal*lift
  surf(('Eye • weighted upper hood ' if upper else 'Eye • lower lid ')+str(s),lidfn,62,21,zmat)
 for up in [False,True]:
  pts=[]
  for j in range(15):
   p=(j/14*2-1)*pi*.52; t=edge(p) if up else ledge(p);pts.append(tuple(ep(p,t,1.062)))
  rr=[(.0024 if up else .0027)*(.1+.9*sin(j*pi/14)**.72) for j in range(15)]
  sweep('Eye • '+('upper lash' if up else 'red waterline')+str(s),pts,rr,lash if up else lower,.65,32)
 pts=[]
 for j in range(8):
  p=(j/7*2-1)*1.23;pts.append(tuple(ep(p,edge(p)+.30,1.061)))
 sweep('Eye • faint lid fold '+str(s),pts,[.0002,.0004,.0008,.0009,.0008,.0004,.0002,.0001],skinmid,.5,25)
 # Heavy brows taper outwards. Their underside is flatter than their soft top.
 browline=[(s*x,front(x,z)-d,z) for x,z,d in [(.043,.617,.034),(.077,.619,.043),
  (.122,.617,.049),(.171,.604,.049),(.219,.587,.039),(.266,.569,.018)]]
 def browshape(u,v):
  pos=cat(browline,u); angle=2*pi*v
  thick=cat([(r,0) for r in [.018,.028,.033,.029,.020,.0015]],u).x
  z=pos.z+thick*sin(angle)*(.85 if sin(angle)>0 else .66)
  return (pos.x,pos.y-thick*.75*cos(angle),z)
 surf('Brow • brushed arch '+str(s),browshape,45,16,brow,reverse=s<0)
# The bridge, fleshy wings and tip share a single rounded topology. The paired
# alar furrows and the faint nostril depressions are shaped in its surface.
# A closed, subtle mouth tucks into a relaxed asymmetrical smile. The lip is
# modelled as a graded patch, with the outer rim buried into the head surface.
def smilez(x):
 t=x/.229
 return .143+.076*abs(t)**2.1-.025*t
def smilefn(u,v):
 x=(u*2-1)*.229;envelope=sin(pi*u)**.77;line=smilez(x)
 z=line+envelope*(-.001+.014*v)
 return (x,front(x,z)-.0036-.0007*sin(pi*v),z)
surf('Smile • crooked ochre recess',smilefn,70,6,mouth)
def lipfn(u,v):
 x=(u*2-1)*.186; e=sin(pi*u)**1.1
 z=smilez(x)-.002-.026*e*v
 return (x,front(x,z)+.0018-.0125*e*sin(pi*v)**1.4,z)
surf('Smile • velvet lower lip',lipfn,65,11,lip,reverse=True)
for s in [-1,1]:
 x=s*.228;z=smilez(x)
 pts=[(x,front(x,z)-.003,z),(s*.238,front(s*.238,z+.009)-.004,z+.010),(s*.242,front(s*.242,z+.020)-.002,z+.020)]
 sweep('Smile • dimple '+str(s),pts,[.001,.0037,.00025],crease,.58,18)
 # Upper and lower outlines give thickness to the moustache's three round
 # scallops and raised outer hook. The rear half is set into the smiling cheek.
 profile=[(-.015,.299,.220,.070),(.021,.303,.210,.102),(.054,.308,.188,.114),
   (.082,.304,.185,.113),(.111,.298,.201,.111),(.136,.293,.187,.108),
   (.155,.294,.191,.105),(.180,.302,.213,.098),(.203,.315,.224,.095),
   (.221,.334,.244,.082),(.236,.353,.271,.070),(.247,.365,.303,.051),
   (.254,.373,.330,.035),(.258,.359,.358,.001)]
 def whisker(u,v):
  x,upper,low,bulge=cat(profile,u);theta=2*pi*v
  centerz=(upper+low)*.5
  z=centerz+.5*(upper-low)*sin(theta)
  mount=front(s*x,z)
  return (s*x,mount+.004-.46*bulge*(1+cos(theta)),z)
 surf('Moustache • sculpted scalloped wing '+str(s),whisker,92,28,moust,reverse=s<0)
# Tailored ivy cap: smooth asymmetric front fall, tapered visor and embroidered seams.
def cap(u,v):
 a=(u*2-1)*pi; ca=cos(a);sa=sin(a);ang=v*pi/2
 # Puff the lower third of the rounded wool crown. The apex rolls slightly
 # toward the rear, and the front panel ends in a soft turn over the bill.
 shape=cos(ang)**.99*(1+.145*sin(pi*v)**1.5);q=sin(ang)
 x=-.049*q+(.483-.009*ca)*shape*sa
 y=.079*q+(-(.532 if ca>=0 else .433)*shape*ca)
 z=.669+.347*q-(.046*ca+.015*sa)*(1-v)**.9-.018*ca*sin(pi*v)
 return Vector((x,y,z))
surf('Cap • tailored ivy crown',cap,96,39,wool,uvfn=lambda u,v:(u*3.0,v*1.8),joint='cap_07')
def underlip(u,v):
 p=cap(u,0);a=(u*2-1)*pi
 inset=Vector((p.x*.90,p.y*.91,p.z+.0005))
 return p.lerp(inset,v)+Vector((0,0,-.010*sin(pi*v)))
surf('Cap • turned cloth at hem',underlip,96,7,wool,lambda u,v:(u*3,.02+v*.12),reverse=True,joint='cap_07')

def hatband(u,v):
 a=(u*2-1)*pi;return Vector((.423*sin(a),-(.48 if cos(a)>0 else .36)*cos(a),.619+.045*v-.011*cos(a)-.008*sin(a)))
surf('Cap • fitted lower band',hatband,68,5,band,joint='cap_07')
def visor(u,v):
 w=u*2-1;c=sqrt(max(.001,1-w*w));x=.422*w;back=-.041-.31*c;front=-.057-.503*c
 return Vector((x,back*(1-v)+front*v,.661-.013*w-.020*w*w-.029*c*v-.009*v*v))
for layer,off,ma in [('felt top',0,wool),('suede underside',-.020,band)]:
 surf('Cap • bill '+layer,lambda u,v:visor(u,v)+Vector((0,0,off)),65,12,ma,lambda u,v:(u*1.3,v*.9),reverse=off<0,joint='cap_07')
def visor_edge(u,v):
 p=visor(u,1);p.z-=v*.020;return p
surf('Cap • bound peak',visor_edge,65,4,welt,joint='cap_07')
for off,ma,r in [(0,welt,.0042),(.034,thread,.0015)]:
 pts=[tuple(visor(i/32,1-off)+Vector((0,0,.0013))) for i in range(33)]
 sweep('Cap • peak edge '+str(off),pts,[r]*33,ma,.8,68,8,'cap_07')
for a in [-2.10,-.92,.94,2.18,pi]:
 pts=[]
 for i in range(20):
  v=.024+i/19*.96;p=cap((a/pi+1)/2,v);p+=Vector((sin(a)*.0018,-cos(a)*.0018,.0015));pts.append(tuple(p))
 sweep('Cap • pressed panel seam '+str(a),pts,[.0011]*len(pts),welt,.72,46,6,'cap_07')
# Raised seven-blade chased metal hat pin. Each leaf is a folded, serrated solid.
def badgepos(x,z,dep=0):
 # The pin is stamped in its own tangent plane on the near front panel.
 # Walking the crown in arc length keeps all seven blades readable at the actual tee angle.
 h=z+.027
 u=.427+(x+.157+.34*h)/2.94
 v=.146+h/.445
 p=cap(u,v)
 tx=cap(u+.0003,v)-cap(u-.0003,v)
 tz=cap(u,v+.0003)-cap(u,v-.0003)
 normal=tx.cross(tz).normalized()
 return p+normal*(.003+dep)
# central rising and graduated outer fans; seven tapered blades, each with cut teeth.
for k,(ang,length,width) in enumerate([(-69,.087,.013),(-42,.114,.016),(-22,.132,.015),(0,.149,.017),(22,.132,.015),(42,.114,.016),(69,.087,.013)]):
 a=ang*pi/180;ux,uz=sin(a),cos(a);px,pz=cos(a),-sin(a)
 # mount slightly off-centre in the frontal crown like a real pinned badge
 ox=-.157;oz=-.027
 def center(t,d=0):return badgepos(ox+ux*length*t,oz+uz*length*t,d)
 vs=[];fs=[]
 for j in range(17):
  t=j/16;w=width*sin(pi*t)**.85*(1 if j%2 else .77)
  for dir in [-1,0,1]:
   x=ox+ux*length*t+dir*px*w;z=oz+uz*length*t+dir*pz*w
   vs.append(badgepos(x,z,.012 if dir==0 else .006))
  if j:
   h=3*j;fs.extend([(h-3,h-2,h+1,h),(h-2,h-1,h+2,h+1)])
 mesh('Cap badge • chased blade '+str(k+1),vs,fs,badge,joint='cap_07')
 pts=[tuple(center(i/6,.0133)) for i in range(6)]
 sweep('Cap badge • midrib '+str(k+1),pts,[.0014]*6,badgehi,.76,12,6,'cap_07')
sweep('Cap badge • fine stem',[tuple(badgepos(-.157,-.052,.011)),tuple(badgepos(-.157,-.029,.015)),tuple(badgepos(-.156,-.007,.013))],[.0032,.0035,.0015],badgehi,.76,12,8,'cap_07')
# Bake positions into glTF metres. Every primitive has identity object transform.
neck_pivot=Vector((0,.015,.045))
portrait_rotation=mathutils.Euler((math.radians(-8),math.radians(1.5),math.radians(-19)),'XYZ').to_matrix()
for o in list(bpy.context.scene.objects):
 if o.type!='MESH':continue
 matx=o.matrix_world.copy()
 # Newly created ellipsoids need the dependency graph to evaluate their scale and rotation.
 bpy.context.view_layer.update();matx=o.matrix_world.copy()
 for v in o.data.vertices:
  p=matx@v.co
  if o.name.startswith('Cap'):p.z+=.064
  # Rotate the entire visible head around its neck insertion without touching the rig or grip.
  # The tee camera sees the far iris past the nose, while his gaze still falls on the ball.
  p=portrait_rotation@(p-neck_pivot)+neck_pivot
  v.co=(p.x*S,p.y*S-FORWARD,ZBASE+p.z*S)
 o.matrix_world=mathutils.Matrix.Identity(4);o.data.update()
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(root/'head.glb'),export_format='GLB',export_extras=True,export_yup=True,export_cameras=False,export_lights=False,export_animations=False,export_apply=False)
# Portrait preview under large softboxes. A real material render is used for visual QA.
if os.environ.get('BOOFIE_SKIP_PORTRAITS')=='1':sys.exit(0)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=int(os.environ.get('BOOFIE_RENDER_SAMPLES','24'));scene.cycles.use_denoising=False
world=bpy.data.worlds.new('Atelier world');scene.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.32,.36,.40,1);world.node_tree.nodes['Background'].inputs[1].default_value=.66
def area(name,loc,energy,size,color):
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=name;o.data.energy=energy;o.data.shape='DISK';o.data.size=size;o.data.color=color;o.rotation_euler=(Vector((0,0,1.2))-o.location).to_track_quat('-Z','Y').to_euler()
area('Large portrait key',(-2.4,-3.0,4.1),240,2.5,(1,.82,.68))
area('Apricot bounce',(2,-2.4,2.6),150,2.2,(.83,.9,1))
area('Sun on cap',(.2,1.8,3),220,1.6,(1,.82,.59))
bpy.ops.object.camera_add();cam=bpy.context.object;scene.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=.78
scene.render.resolution_x=600;scene.render.resolution_y=600;scene.render.resolution_percentage=int(os.environ.get('BOOFIE_RENDER_SCALE','100'))
scene.view_settings.view_transform='AgX'; scene.render.image_settings.file_format='PNG'
for label,pos in [('three',(-1.70,-2.65,1.74)),('front',(0,-3,1.57)),('side',(-2.7,-1.07,1.52))]:
 cam.location=pos;cam.rotation_euler=(Vector((0,-.028,1.22))-cam.location).to_track_quat('-Z','Y').to_euler()
 scene.render.filepath=str(root/('portrait-'+label+'.png'));bpy.ops.render.render(write_still=True)
