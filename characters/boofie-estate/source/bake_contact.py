"""Bake local inter-surface occlusion on Boofio. Run with Blender in background.
blender -b -P bake_contact.py -- runtime-in.glb runtime-out.glb --report contact.json
"""
import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
from mathutils.bvhtree import BVHTree

# All distances in metres. The slightly wider face radius reaches under the
# cap and nose. Tiny folded details and dark trims need much less correction.
ROLE = {
    'skin': (.047, .48), 'shirt': (.034, .43), 'shirt_trim': (.021, .27),
    'socks': (.023, .36), 'trousers': (.033, .44), 'shoes': (.025, .38),
    'shoe_sole': (.018, .25), 'waistband': (.020, .34), 'thread': (.017, .21),
    'hardware': (.017, .20), 'cap_hardware': (.016, .20), 'hair': (.032, .26),
    'cap': (.030, .39), 'cap_trim': (.019, .31), 'glove': (.019, .30),
}
N_RAYS = 28
DIMS = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}
TYPES = {5121: np.dtype('u1'), 5123: np.dtype('<u2'), 5125: np.dtype('<u4'), 5126: np.dtype('<f4')}

def read_glb(path):
    raw=path.read_bytes()
    if raw[:4]!=b'glTF' or struct.unpack_from('<I',raw,4)[0]!=2:
        raise ValueError('Expected a binary glTF 2.0')
    jlen=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+jlen])
    start=28+jlen
    if len(doc['buffers'])!=1 or doc['buffers'][0].get('uri'):
        raise ValueError('Expected a single embedded geometry buffer')
    binary=raw[start:start+doc['buffers'][0]['byteLength']]
    return doc,binary

def attribute(doc,raw,index):
    acc=doc['accessors'][index]
    view=doc['bufferViews'][acc['bufferView']]
    dtype=TYPES[acc['componentType']]
    width=DIMS[acc['type']]
    return np.ndarray((acc['count'],width),dtype=dtype,buffer=raw,
                      offset=view.get('byteOffset',0)+acc.get('byteOffset',0),
                      strides=(view.get('byteStride',width*dtype.itemsize),dtype.itemsize))

def write_glb(path,doc,buffer):
    doc['buffers'][0]['byteLength']=len(buffer)
    body=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
    body+=b' '*(-len(body)%4)
    buffer+=b'\x00'*(-len(buffer)%4)
    out=struct.pack('<4sII',b'glTF',2,28+len(body)+len(buffer))
    out+=struct.pack('<I4s',len(body),b'JSON')+body+struct.pack('<I4s',len(buffer),b'BIN\x00')+buffer
    path.write_bytes(out)

def fields(doc,binary):
    all_pos=[]
    all_tri=[]
    prims=[]
    offset=0
    for node in doc['nodes']:
        if 'mesh' not in node:
            continue
        # Character assembler stores all mesh positions in a shared metre-scale bind space.
        if any(k in node for k in ('matrix','rotation','translation','scale')) or node.get('skin')!=0:
            raise ValueError('Bake the assembled, skinned runtime before adding the club props or animation')
        for p in doc['meshes'][node['mesh']]['primitives']:
            if 'COLOR_0' in p['attributes']:
                raise ValueError('Regenerate the untinted runtime before rebaking contact')
            pos=attribute(doc,binary,p['attributes']['POSITION'])
            normal=attribute(doc,binary,p['attributes']['NORMAL'])
            faces=attribute(doc,binary,p['indices']).reshape(-1,3).astype('i4')
            all_pos.append(pos)
            all_tri.append(faces+offset);offset+=len(pos)
            material=doc['materials'][p['material']]
            prims.append((p,material,pos,normal,faces))
    return np.concatenate(all_pos),np.concatenate(all_tri),prims

def hemisphere():
    # Uniform projected disk -> cosine-weighted solid angle. Rotate about each
    # local tangent; all vertices share a smooth low-discrepancy ray frame.
    angle=math.pi*(3-math.sqrt(5))
    for i in range(N_RAYS):
        r=math.sqrt((i+.5)/N_RAYS)
        yield r*math.cos(i*angle),r*math.sin(i*angle),math.sqrt(1-r*r)

def falloff(dist,radius):
    u=min(dist/radius,1.)
    return 1.-u*u*(3.-2.*u)

def contact_field(tree,pos,normal,radius):
    # Coincident seams use the same solve when their unit normals agree.
    both,inv=np.unique(np.round(np.c_[pos,normal],5),axis=0,return_inverse=True)
    xp=both[:,:3];n=both[:,3:]
    n/=np.maximum(1e-12,np.linalg.norm(n,axis=1,keepdims=True))
    tangent=np.cross(n,np.where(abs(n[:,0:1])<.82,[[1.,0.,0.]],[[0.,0.,1.]]))
    tangent/=np.maximum(1e-12,np.linalg.norm(tangent,axis=1,keepdims=True))
    bitangent=np.cross(n,tangent)
    origins=(xp+n*.0007).tolist()
    occlusion=np.zeros(len(xp),dtype=float)
    for x,y,z in hemisphere():
        rays=(x*tangent+y*bitangent+z*n).tolist()
        for i,(origin,ray) in enumerate(zip(origins,rays)):
            hit,hn,_,d=tree.ray_cast(origin,ray,radius)
            if hit is not None:
                # Ignore coincident shells facing the same way: a seam or thread
                # located on the surface should not create a black overlap.
                if d<.00065 and np.dot(hn,n[i])>.65:
                    continue
                occlusion[i]+=falloff(d,radius)
    return (occlusion/N_RAYS)[inv]

def smooth_on_mesh(values,faces):
    # Light face-neighbour relaxation reduces sampling quantisation without
    # bleeding from the cheek across an eyelid or between distinct materials.
    dest,src=faces[:,[0,1,1,2,2,0]].ravel(),faces[:,[1,0,2,1,0,2]].ravel()
    total=np.bincount(dest,weights=values[src],minlength=len(values))
    degree=np.bincount(dest,minlength=len(values))
    mean=np.divide(total,degree,out=values.copy(),where=degree>0)
    return .70*values+.30*mean

def main():
    a=argparse.ArgumentParser(__doc__)
    a.add_argument('input',type=Path);a.add_argument('output',type=Path)
    a.add_argument('--report',type=Path)
    args=a.parse_args(sys.argv[sys.argv.index('--')+1:])
    if args.input.resolve()==args.output.resolve():
        raise ValueError('Choose a separate output file so the untinted source can be checked')
    doc,raw=read_glb(args.input);data=bytearray(raw)
    vertices,faces,prims=fields(doc,raw)
    bvh=BVHTree.FromPolygons(vertices.tolist(),faces.tolist(),all_triangles=True)
    results=[]
    for p,mat,pos,norm,tri in prims:
        name=mat['name'];role=mat.get('extras',{}).get('wardrobeRole')
        # The limit on painted lip/waterline detail and the bright eye surfaces
        # retains the expression and avoids applying a second painted lash shadow.
        if role not in ROLE or role=='eyes' or any(term in name.lower() for term in ('waterline','lash margin','smile |','skin | warm crease')):
            continue
        radius,strength=ROLE[role]
        if any(term in name.lower() for term in ('glove','horn','moustache','brows')):
            strength*=.86
        occ=smooth_on_mesh(contact_field(bvh,pos,norm,radius),tri)
        # Three channels encode a very mild warm falloff in neutral local occlusion.
        # VEC4 u8 keeps each vertex aligned; alpha is always fully opaque.
        channel_weight=np.array([.91,.98,1.])*strength
        rgb=np.clip(1.-occ[:,None]*channel_weight,.57,1.)
        rgba=np.c_[np.rint(rgb*255).astype(np.uint8),np.full(len(rgb),255,np.uint8)]
        pad=(-len(data))%4;data+=b'\0'*pad
        off=len(data);payload=rgba.tobytes();data.extend(payload)
        view=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(payload),'target':34962})
        key=len(doc['accessors']);doc['accessors'].append({'bufferView':view,'byteOffset':0,'componentType':5121,
                'normalized':True,'count':len(rgba),'type':'VEC4'})
        p['attributes']['COLOR_0']=key
        results.append({'material':name,'role':role,'vertices':len(pos),'radius_mm':round(radius*1000),
                        'linear_visibility_percentiles':np.round(np.percentile(rgb.mean(1),[0,10,50,90,100]),4).tolist()})
    doc['asset'].setdefault('extras',{})['localOcclusion']={
        'bake':'Cosine-weighted, smooth short-range inter-surface occlusion',
        'rays':N_RAYS,'range_mm':[16,47],'space':'bind mesh; moves with skinned surfaces','storage':'linear COLOR_0'}
    write_glb(args.output,doc,data)
    if args.report:
        args.report.write_text(json.dumps({'raysPerUniqueSample':N_RAYS,'percentageColumns':[0,10,50,90,100],
             'sourceTriangles':len(faces),'coloredGroups':len(results),'coloredVertices':sum(e['vertices'] for e in results),
             'sourceSHA256':hashlib.sha256(args.input.read_bytes()).hexdigest(),
             'outputSHA256':hashlib.sha256(args.output.read_bytes()).hexdigest(),'materials':results},indent=2)+'\n')
    print(f'Baked stable crevice tones for {len(results)} material groups',flush=True)

if __name__=='__main__':
    main()
