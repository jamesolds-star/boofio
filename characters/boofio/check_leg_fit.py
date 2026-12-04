"""Check vertex weights against the topologically separate shoes and trouser cuffs. Python 3."""
import argparse
import json
import struct
from collections import defaultdict
from pathlib import Path

def accessor(model, binary, index, fmt, width):
    access = model['accessors'][index]
    view = model['bufferViews'][access['bufferView']]
    record = struct.Struct('<' + fmt * width)
    start = view.get('byteOffset', 0) + access.get('byteOffset', 0)
    stride = view.get('byteStride', record.size)
    return [record.unpack_from(binary, start + stride * i) for i in range(access['count'])]

def leg_components(vertices, triangles, ceiling):
    # Duplicate UV vertices on one cuff can share an XYZ position. Keep the two cuffs distinct
    # where their silhouettes overlap but the actual triangle surfaces do not join.
    keys = [tuple(round(axis, 6) for axis in point) for point in vertices]
    neighbours = defaultdict(set)
    for triangle in triangles:
        if max(vertices[i][1] for i in triangle) >= ceiling:
            continue
        for i, j in zip(triangle, triangle[1:] + triangle[:1]):
            neighbours[keys[i]].add(keys[j])
            neighbours[keys[j]].add(keys[i])
    remaining = set(neighbours)
    result = []
    while remaining:
        start = remaining.pop()
        stack, group = [start], {start}
        while stack:
            for point in neighbours[stack.pop()]:
                if point in remaining:
                    remaining.remove(point)
                    stack.append(point)
                    group.add(point)
        result.append(group)
    if len(result) != 2:
        raise ValueError(f'Expected separate left and right components below {ceiling} m')
    return keys, result

def check(path):
    raw = Path(path).read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    model = json.loads(raw[20:20+size])
    binary = raw[28+size:]
    output = {}
    for name, limit in [('Boofio_Overalls', .419), ('Boofio_Shoes_and_hair', .300)]:
        node = next(node for node in model['nodes'] if node.get('name') == name)
        prim = model['meshes'][node['mesh']]['primitives'][0]
        att = prim['attributes']
        positions = accessor(model, binary, att['POSITION'], 'f', 3)
        joints = accessor(model, binary, att['JOINTS_0'], 'B', 4)
        weights = accessor(model, binary, att['WEIGHTS_0'], 'f', 4)
        idx = prim['indices']
        fmt = {5123:'H', 5125:'I'}[model['accessors'][idx]['componentType']]
        indices = [x[0] for x in accessor(model, binary, idx, fmt, 1)]
        keys, comps = leg_components(positions, [indices[i:i+3] for i in range(0,len(indices),3)], limit)
        wrong = 0
        for group in comps:
            left = sum(p[0] for p in group) > 0
            opposite = range(60,66) if left else range(54,60)
            for key, bones, values in zip(keys, joints, weights):
                if key in group and any(bone in opposite and w > 1e-7 for bone,w in zip(bones,values)):
                    wrong += 1
        output[name] = wrong
    return output

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', nargs='?', default=Path(__file__).with_name('Boofio_Skinned.glb'))
    result = check(parser.parse_args().model)
    print(json.dumps({'wrong_side_vertices': result}, indent=2))
    raise SystemExit(1 if any(result.values()) else 0)
