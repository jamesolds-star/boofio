"""Build the Boofio-fit right-handed club collection from the previous asset pack.
Usage: python3 fit_clubs.py PATH/TO/equipment OUTPUT_DIR  (NumPy required)
"""
import json, struct, sys
from pathlib import Path
import numpy as np

def transform(source, destination, desired):
    raw = source.read_bytes()
    meta_length = struct.unpack_from("<I",raw,12)[0]
    asset = json.loads(raw[20:20+meta_length])
    binary = bytearray(raw[28+meta_length:])
    by_name = {n["name"]: n for n in asset["nodes"]}
    down = np.array(by_name["Grip_Trail"]["translation"])
    down /= np.linalg.norm(down)
    face = np.array(by_name["Impact_Face"]["translation"])
    start, end = .175, face@down - .094
    compression = (desired - .094 - start) / (end-start)
    bend = np.eye(3)+(compression-1)*np.outer(down,down)
    def project(points):
        s = points@down
        delta = (compression-1)*np.clip(s-start,0,end-start)
        world = points + delta[:,None]*down
        world[:,0] *= -1
        return world
    def access(index, components):
        a = asset["accessors"][index]
        b = asset["bufferViews"][a["bufferView"]]
        dtype = {5126:"<f4",5123:"<u2",5125:"<u4"}[a["componentType"]]
        k=np.dtype(dtype).itemsize
        return np.ndarray((a["count"],components),dtype=dtype,buffer=binary,offset=b.get("byteOffset",0)+a.get("byteOffset",0),strides=(b.get("byteStride",k*components),k))
    for mesh in asset["meshes"]:
        for prim in mesh["primitives"]:
            pi,ni=prim["attributes"]["POSITION"],prim["attributes"]["NORMAL"]
            pp=access(pi,3);nn=access(ni,3)
            before=pp.astype(float)
            s=before@down
            middle=(s>start)&(s<end)
            nn[middle]=nn[middle]@np.linalg.inv(bend)
            nn[:,0]*=-1
            nn[:]=nn/np.linalg.norm(nn,axis=1)[:,None]
            pp[:]=project(before)
            for i,arr in [(pi,pp),(ni,nn)]:
                asset["accessors"][i].update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
            tris=access(prim["indices"],1).reshape(-1,3)
            tris[:,[1,2]]=tris[:,[2,1]]
    for n in asset["nodes"]:
        if "translation" in n:
            n["translation"]=project(np.array([n["translation"]],float))[0].tolist()
    by_name["Grip_Trail"]["translation"]=project(np.array([.100*down]))[0].tolist()
    asset["asset"]["extras"]={"fit":"Boofio right-handed. Only the free span of shaft is shortened, preserving clubhead, ferrule and grip proportions."}
    data=json.dumps(asset,separators=(",",":")).encode()
    data+=b" "*(-len(data)%4)
    destination.write_bytes(struct.pack("<4sII",b"glTF",2,28+len(data)+len(binary))+struct.pack("<II",len(data),0x4e4f534a)+data+struct.pack("<II",len(binary),0x004e4942)+binary)
    return by_name["Impact_Face"]["translation"],by_name["Grip_Trail"]["translation"]
if __name__=="__main__":
    src,dst=map(Path,sys.argv[1:3]);dst.mkdir(parents=True,exist_ok=True)
    c=json.loads((src/"catalogue.json").read_text())
    for item in c["variants"]:
        desired={"driver":.569,"iron":.547,"wedge":.53,"putter":.535}[item["type"]]
        face,trail=transform(src/item["file"],dst/item["file"],desired)
        item["face_anchor_m"]=face;item["trail_anchor_m"]=trail
        item["source_nominal_length_m"]=item.pop("nominal_length_m")
        item["grip_to_face_m"]=float(np.linalg.norm(face))
    c["fit"]="boofio-right-handed-v1"
    (dst/"catalogue.json").write_text(json.dumps(c,indent=2)+"\n")
