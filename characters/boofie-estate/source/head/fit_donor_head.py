"""Fit the supplied face and hair shells in their authoring frame.

The two shells keep the OBJ triangle layout, including the eye sockets,
nose, ear cartilage, chin, hairline and sideburns. The same deformation
field drives the scalp and skin so they meet along their original seam.
"""
from pathlib import Path
import sys

import bpy
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from geometry import read_glb,array

def largest_shell(doc,buf,number):
    prim=doc['meshes'][number]['primitives'][0]
    pos=array(doc,buf,prim['attributes']['POSITION']).astype(float)
    pts,merge=np.unique(pos.round(5),axis=0,return_inverse=True)
    tris=merge[array(doc,buf,prim['indices']).astype(int).reshape(-1,3)]
    edges=tris[:,[0,1,1,2,2,0]].reshape(-1,2)
    graph=coo_matrix((np.ones(len(edges)),edges.T),shape=(len(pts),len(pts)))
    _,labels=connected_components(graph,directed=False)
    ids=labels[tris[:,0]]
    shell=tris[ids==np.argmax(np.bincount(ids))]
    present,remap=np.unique(shell,return_inverse=True)
    return pts[present],remap.reshape(-1,3)

def sigmoid(lo,hi,v):
    t=np.clip((v-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)

def sculpt(points):
    x,y,z=points.T
    ax=np.abs(x)
    # The golfer's chin and face sit lower in his cap than in the source pose.
    h=(z-4.04)*.367+.027
    nose=sigmoid(1.28,1.65,-y)
    ear=sigmoid(.92,1.20,ax)*sigmoid(-.44,.08,y)
    xx=x*(.348+.015*np.exp(-((z-4.52)/.48)**2)*(1-ear))
    # Pull the ears forward from underneath the flat cap, preserving their bowl.
    yy=y*.305+.035-.134*ear
    h+=.028*ear+.018*nose-.021*nose*(z-4.95)
    # Raise the outer ends of the source smile and give one corner a restrained lift.
    mouth=np.exp(-((z-4.50)/.27)**2)*sigmoid(.70,1.01,-y)*(1-nose)
    h+=(.072*ax*ax-.014*x)*mouth
    # A slightly wider lower face, softly convex under the cheekbones.
    a=np.exp(-((ax-.62)/.35)**2-((z-4.80)/.43)**2)*sigmoid(.61,1.05,-y)
    yy-=.018*a
    return np.stack((xx,yy,h),axis=1)

def attach(mesh,facepaint,hair,front):
    doc,buf=read_glb(HERE.parent/'donor/mario_obj.glb')
    for idx,name,material in [(7,'01 • Sculpted Mario donor cheek ear nose and chin',facepaint),
                              (1,'02 • Mario donor hair, nape and sideburns',hair)]:
        pts,faces=largest_shell(doc,buf,idx)
        xyz=sculpt(pts)
        if idx==7:
            x,y,z=xyz.T
            oldx,oldy,oldz=pts.T
            # Seat the sculpted mouth and heavy brows into the underlying donor
            # instead of putting two sets of lips and cheeks on top of each other.
            mask=sigmoid(.57,1.00,-oldy)*(1-sigmoid(1.26,1.39,-oldy))
            a=np.abs(x)
            lower=sigmoid(.036,.104,z)*(1-sigmoid(.28,.38,z))*(1-sigmoid(.24,.31,a))
            brow=sigmoid(.49,.56,z)*(1-sigmoid(.635,.69,z))*(1-sigmoid(.243,.29,a))
            lips=(1-sigmoid(.16,.220,a))*(1-sigmoid(.19,.26,z))
            mask*=np.maximum(lower,brow)
            target=np.array([front(float(xx),float(zz)) for xx,zz in zip(x,z)])
            y+=(target-y)*mask*(.86+.14*lips)
            # Keep the larger cartilage folds and tip native. Shape a softer
            # transition from the lower socket to the brow plane.
            cheek=np.exp(-((a-.207)/.084)**2-((z-.355)/.060)**2)
            y-=.012*cheek*sigmoid(.73,.98,-oldy)

        theta=np.arctan2(xyz[:,0],-xyz[:,1])
        uv=np.stack(((theta/np.pi+1)*.5,np.clip(xyz[:,2]/.86,0,1)),axis=1)
        obj=mesh(name,xyz.tolist(),faces.tolist(),material,uv.tolist())
        obj['donor']='mario_obj.glb'
        obj['donor_primitive']=idx
        obj['donor_base_triangles']=len(faces)
        # Smooth the base once for an uninterrupted cheek and round nose.
        mod=obj.modifiers.new('One level of limit-surface refinement','SUBSURF')
        mod.levels=1
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
