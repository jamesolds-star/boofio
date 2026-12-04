"""Merge the fitted wardrobe with Boofio into one skinned glTF. Python 3 standard library."""
import argparse
import array
import copy
import json
import math
import struct
import sys
from pathlib import Path

def read(path):
    raw=Path(path).read_bytes()
    if raw[:4]!=b'glTF':raise ValueError(f'Unsupported file {path}')
    size=struct.unpack_from('<I',raw,12)[0]
    return json.loads(raw[20:20+size]),raw[28+size:]

def save(path,g,b):
    g['buffers']=[{'byteLength':len(b)}]
    j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4);b+=b'\0'*(-len(b)%4)
    Path(path).write_bytes(struct.pack('<4sII',b'glTF',2,28+len(j)+len(b))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(b),b'BIN\0')+b)

def values(g,b,idx,k,fmt):
    a=g['accessors'][idx];v=g['bufferViews'][a['bufferView']];stride=v.get('byteStride',struct.calcsize('<'+fmt)*k);start=v.get('byteOffset',0)+a.get('byteOffset',0)
    return [struct.unpack_from('<'+fmt*k,b,start+i*stride) for i in range(a['count'])]

def trim_surface(g,b,name,keep):
    # Keep the trouser triangles below/through the jacket hem. The covered bib and buttons can then never poke through the jacket at the chest.
    mesh_idx=next(n['mesh'] for n in g['nodes'] if n.get('name')==name)
    p=g['meshes'][mesh_idx]['primitives'][0];a=g['accessors'][p['indices']];kind={5123:'H',5125:'I'}[a['componentType']]
    indices=[v[0] for v in values(g,b,p['indices'],1,kind)]
    positions=values(g,b,p['attributes']['POSITION'],3,'f');new=array.array(kind)
    for i in range(0,len(indices),3):
        tri=indices[i:i+3]
        if any(keep(*positions[x]) for x in tri):new.extend(tri)
    if sys.byteorder!='little':new.byteswap()
    b+=b'\0'*(-len(b)%4);offset=len(b);raw=new.tobytes();b+=raw
    g['bufferViews'].append({'buffer':0,'byteOffset':offset,'byteLength':len(raw),'target':34963})
    replacement={'componentType':a['componentType'],'count':len(new),'type':'SCALAR','bufferView':len(g['bufferViews'])-1}
    g['accessors'].append(replacement);p['indices']=len(g['accessors'])-1

def wear(g,buf,overlay):
    o,ob=read(overlay);source_skin=g['skins'][0];overlay_skin=o['skins'][0]
    names=lambda gl,sk:[gl['nodes'][j]['name'] for j in sk['joints']]
    if names(g,source_skin)!=names(o,overlay_skin):raise ValueError('Joint names/order do not match the fitted Boofio rig')
    # Bind matrices certify neutral positions independently of animation or node indices.
    inv=lambda gl,bb,sk:values(gl,bb,sk['inverseBindMatrices'],16,'f')
    if inv(g,buf,source_skin)!=inv(o,ob,overlay_skin):raise ValueError('Garment and base bind matrices differ')
    key=o['asset']['extras']['garment'];conceal='Boofio_Cap' if key=='founding-buds' else 'Boofio_Shirt'
    if conceal=='Boofio_Shirt':trim_surface(g,buf,'Boofio_Overalls',lambda x,y,z:y<.477)
    if conceal=='Boofio_Cap':
        def below_crown(x,y,z):
            angle=math.atan2(x,z+.012)
            return y<1.162+.080*math.cos(angle)+.012
        for name in ('Boofio_Head','Boofio_Shoes_and_hair','Boofio_Face_detail'):
            trim_surface(g,buf,name,below_crown)
    for node in g['nodes']:
        if node.get('name')==conceal:node.pop('mesh',None);node.pop('skin',None)
    # Copy only the equipment's renderable material and mesh references into the actor's skin.
    buf+=b'\0'*(-len(buf)%4);offset=len(buf);view=len(g['bufferViews']);acc=len(g['accessors']);images=len(g['images']);textures=len(g['textures']);samplers=len(g['samplers']);mats=len(g['materials'])
    buf+=ob[:o['buffers'][0]['byteLength']]
    for v in o['bufferViews']:g['bufferViews'].append({**v,'byteOffset':offset+v.get('byteOffset',0)})
    for a in o['accessors']:g['accessors'].append({**a,'bufferView':view+a['bufferView']})
    g['samplers']+=o['samplers']
    for im in o['images']:g['images'].append({**im,'bufferView':im['bufferView']+view})
    for tx in o['textures']:g['textures'].append({**tx,'source':tx['source']+images,'sampler':tx['sampler']+samplers})
    for m in o['materials']:
        mat=copy.deepcopy(m);tex=mat['pbrMetallicRoughness'].get('baseColorTexture')
        if tex:tex['index']+=textures
        g['materials'].append(mat)
    for node in o['nodes']:
        if 'mesh' not in node:continue
        source=o['meshes'][node['mesh']];primitives=[]
        for p in source['primitives']:
            primitives.append({'attributes':{k:v+acc for k,v in p['attributes'].items()},'indices':p['indices']+acc,'material':mats+p['material']})
        g['nodes'].append({'name':'Boofio_Wear_'+key,'mesh':len(g['meshes']),'skin':0});g['scenes'][g.get('scene',0)]['nodes'].append(len(g['nodes'])-1)
        g['meshes'].append({'name':source['name'],'primitives':primitives})
    return key

def make(base,items,out):
    g,bb=read(base);b=bytearray(bb[:g['buffers'][0]['byteLength']]);used=[]
    for item in items:
        key=wear(g,b,item)
        if key in used or (key!='founding-buds' and any(i!='founding-buds' for i in used)):raise ValueError('Only one item can occupy each wardrobe slot')
        used.append(key)
    ids=sorted({n['mesh'] for n in g['nodes'] if 'mesh' in n});remap={old:i for i,old in enumerate(ids)};g['meshes']=[g['meshes'][j] for j in ids]
    for n in g['nodes']:
        if 'mesh' in n:n['mesh']=remap[n['mesh']]
    g['asset'].setdefault('extras',{})['wardrobe']=used
    save(out,g,b)
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('base',type=Path);ap.add_argument('output',type=Path);ap.add_argument('items',nargs='+',type=Path);args=ap.parse_args();make(args.base,args.items,args.output)
