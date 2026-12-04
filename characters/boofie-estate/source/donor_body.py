"""Tailor visible surfaces of Mario OBJ to Boofio's golf wardrobe.

Cut rings from the supplied T-pose, retain their triangle connectivity, and
register each ring to the established golf silhouette. The target cage
supplies the outfit UVs and joint weights. Seams are split for texture only.
"""
from pathlib import Path
from hashlib import sha256

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from geometry import read_glb, array

# primitive, axis, lower/upper cut on its axis, number of midpoint subdivisions
PATTERNS = {
    'Breathing knit polo body': (5, 1, 3.055, 3.435, 3),
    'Set-in short sleeve with underarm folds': (5, 0, 1.06, 1.55, 2),
    'Peach forearm, bent elbow': (5, 0, 1.48, 2.12, 2),
    'Breeches seat': (4, 1, 2.56, 3.18, 1),
    'Gathered plus fours': (4, 1, .92, 1.70, 2),
    'Rounded calfskin brogue': (6, 1, .103, .69, 2),
}

def weld(triangles):
    p, idx=np.unique(np.round(np.asarray(triangles).reshape(-1,3), 7),axis=0,return_inverse=True)
    f=idx.reshape(-1,3)
    keep=(f[:,0]!=f[:,1]) & (f[:,1]!=f[:,2]) & (f[:,0]!=f[:,2])
    return p,f[keep]

def islands(p,f):
    edges=f[:,[0,1,1,2,2,0]].reshape(-1,2)
    graph=coo_matrix((np.ones(len(edges)),edges.T),shape=(len(p),len(p)))
    _,labels=connected_components(graph,directed=False)
    tag=labels[f[:,0]]
    return [f[tag==k] for k in np.unique(tag)]

def clipped(v,f,axis,lo,hi):
    vax=v[:,axis]
    hits=f[(vax[f].max(1)>lo) & (vax[f].min(1)<hi)]
    faces=[]
    for triangle in v[hits]:
        poly=list(triangle)
        for cut,sgn in ((lo,1),(hi,-1)):
            result=[]
            for a,b in zip(poly,poly[1:]+poly[:1]):
                inside=(a[axis]-cut)*sgn>=0
                if inside: result.append(a)
                if inside != ((b[axis]-cut)*sgn>=0):
                    result.append(a+(b-a)*((cut-a[axis])/(b[axis]-a[axis])))
            poly=result
        for i in range(1,len(poly)-1):faces.append((poly[0],poly[i],poly[i+1]))
    return weld(faces)

def subdivide(p,f,levels):
    for _ in range(levels):
        e,back=np.unique(np.sort(f[:,[0,1,1,2,2,0]].reshape(-1,2),axis=1),axis=0,return_inverse=True)
        ab,bc,ca=(back.reshape(-1,3)+len(p)).T
        a,b,c=f.T
        f=np.concatenate([np.stack(t,axis=1) for t in [(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)]])
        p=np.vstack([p,(p[e[:,0]]+p[e[:,1]])*.5])
    return p,f

def outline(p,f,axis,lo,hi):
    edges=np.unique(np.sort(f[:,[0,1,1,2,2,0]].reshape(-1,2),axis=1),axis=0)
    pts=p[edges]
    heights=np.linspace(lo+.000001,hi-.000001,49)
    centers=[];widths=[]
    for h in heights:
        e=pts[(pts[:,0,axis]<h)!=(pts[:,1,axis]<h)]
        frac=(h-e[:,0,axis])/(e[:,1,axis]-e[:,0,axis])
        section=e[:,0]+frac[:,None]*(e[:,1]-e[:,0])
        low,high=section.min(0),section.max(0)
        centers.append((low+high)*.5)
        widths.append(np.maximum(.0001,(high-low)*.5))
    return heights,np.array(centers),np.array(widths)

def fit(g,b,chunk,spec):
    target,normal,uv,joints,weights,oldfaces,name=chunk
    primitive,axis,lo,hi,levels=spec
    src=g['meshes'][primitive]['primitives'][0]
    xyz=array(g,b,src['attributes']['POSITION']).astype(float)[:,[0,2,1]]
    xyz[:,2]*=-1
    indices=array(g,b,src['indices']).astype(int).reshape(-1,3)
    p,f=weld(xyz[indices])
    side=1 if target[:,0].mean()>0 else -1
    if primitive==6:
        shoes=[t for t in islands(p,f) if p[t,1].max()<1]
        f=next(t for t in shoes if np.sign(p[t,0].mean())==side)
    if axis==0: p[:,0]*=side
    p,f=clipped(p,f,axis,lo,hi)
    if name=='Gathered plus fours':
        legs=[t for t in islands(p,f) if np.sign(p[t,0].mean())==side]
        f=max(legs,key=len)
    else:
        f=max(islands(p,f),key=len)
    p,f=weld(p[f])
    original=len(f)
    heights,center,width=outline(p,f,axis,lo,hi)
    p,f=subdivide(p,f,levels)
    t=p[:,axis]
    dims=(2,1) if axis==0 else (0,2)
    coords=[(p[:,i]-np.interp(t,heights,center[:,i]))/np.interp(t,heights,width[:,i]) for i in dims]
    if name=='Gathered plus fours':coords[0]*=side
    u=np.mod(np.arctan2(*coords)/(2*np.pi),1)
    v=np.clip((t-lo)/(hi-lo),0,1)
    fullness=np.clip(np.hypot(*coords)-1,-.28,.28)*np.sin(np.pi*v)**2
    # Duplicate just the chart seam, so stripe/checker interpolation stays short.
    faceu=u[f];wrap=(np.ptp(faceu,axis=1)>.5)[:,None] & (faceu<.5)
    pair,inv=np.unique(np.stack((f,wrap),axis=2).reshape(-1,2),axis=0,return_inverse=True)
    f=inv.reshape(-1,3); idx,wrap=pair.T
    u=u[idx];v=v[idx];fullness=fullness[idx]
    stride=int(oldfaces[:2].max())-1
    assert len(target)%stride==0 and stride>3,(name,stride)
    nv=len(target)//stride-1; nu=stride-1
    s=u*nu; r=v*nv
    col=np.minimum(nu-1,s.astype(int));row=np.minimum(nv-1,r.astype(int))
    ds=s-col;dr=r-row;ii=row*stride+col
    corners=np.stack((ii,ii+1,ii+stride,ii+stride+1),axis=1)
    blend=np.stack(((1-ds)*(1-dr),ds*(1-dr),(1-ds)*dr,ds*dr),axis=1)
    def sample(data): return np.einsum('ij,ijk->ik',blend,data[corners])
    n=sample(normal);n/=np.maximum(1e-10,np.linalg.norm(n,axis=1,keepdims=True))
    newp=sample(target)+n*(fullness*.014)[:,None]
    newuv=sample(uv)+wrap[:,None]*(uv[stride-1]-uv[0])
    # Combine bilinear skin weights even across a joint boundary.
    allj=joints[corners]; allw=weights[corners]*blend[:,:,None]
    dense=np.zeros((len(corners),int(joints.max())+1))
    np.add.at(dense,(np.broadcast_to(np.arange(len(corners))[:,None,None],allj.shape),allj),allw)
    if dense.shape[1]<4:dense=np.pad(dense,((0,0),(0,4-dense.shape[1])))
    j=np.argsort(-dense,axis=1,kind='stable')[:,:4]
    w=np.take_along_axis(dense,j,axis=1);w/=np.maximum(w.sum(1,keepdims=True),1e-10)
    facet=np.cross(newp[f[:,1]]-newp[f[:,0]],newp[f[:,2]]-newp[f[:,0]])
    keep=np.linalg.norm(facet,axis=1)>1e-13
    winding=(facet*n[f].mean(1)).sum(1)<0
    f[winding]=f[winding,::-1]
    out=(newp,n,newuv,j.astype('uint8'),w,f[keep],name)
    return out,{'component':name,'side':('L' if side>0 else 'R') if axis==0 or name in ('Gathered plus fours','Rounded calfskin brogue') else 'centre','sourceMesh':primitive,'sourceName':g['meshes'][primitive]['name'],'cutTriangles':original,'triangles':int(keep.sum()),'axisBand':[lo,hi]}

def tailor_mario_body(store,path):
    g,b=read_glb(path)
    log=[]
    for material,chunks in store.groups.items():
        for i,chunk in enumerate(chunks):
            if chunk[-1] in PATTERNS:
                chunks[i],record=fit(g,b,chunk,PATTERNS[chunk[-1]])
                log.append(record)
    assert len(log)==10,[r['component'] for r in log]
    store.g['asset']['extras']['donorBody']={'sha256':sha256(Path(path).read_bytes()).hexdigest(),'attribution':g['asset'].get('extras',{}),'sourceFile':Path(path).name,'surfaces':log}
    print('Visible tailored original shells:', ', '.join(r['component']+' '+r['side']+' '+str(r['triangles']) for r in log))
