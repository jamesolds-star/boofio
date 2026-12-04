"""Generate the Estate's repeating close-cut turf texture.

Red stores the blade/albedo relief, green/blue the two signed height derivatives.
The same metre-scale tile uses trilinear mip filtering for tee, approach and green.
"""
from pathlib import Path
import argparse
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

SIZE = 512
MARGIN = 38
rng = np.random.default_rng(417320)

def tile_noise(sigma):
    plane = gaussian_filter(rng.normal(size=(SIZE, SIZE)), sigma=sigma, mode='wrap')
    return (plane - plane.mean()) / max(0.01, plane.std())

def blades():
    boards = [Image.new('L', (SIZE + MARGIN * 2, SIZE + MARGIN * 2), 0) for _ in range(2)]
    relief, shade = map(ImageDraw.Draw, boards)
    lay = tile_noise(29)
    for _ in range(21300):
        x, z = rng.integers(0, SIZE, 2)
        theta = rng.normal(-0.72 + 0.21 * lay[z, x], 0.61)
        length = rng.uniform(3.4, 12.8)
        tangent = np.array([np.cos(theta), np.sin(theta)])
        normal = np.array([-tangent[1], tangent[0]])
        width = rng.uniform(0.65, 1.65)
        bend = normal * rng.uniform(-1.15, 1.15)
        mid = tangent * length * 0.46 + bend
        end = tangent * length + bend * 2.1
        tip = min(245, int(rng.normal(159, 24)))
        value = int(rng.uniform(48, 188))
        for dx in ([-SIZE, 0] if x > SIZE - MARGIN else [0, SIZE] if x < MARGIN else [0]):
            for dz in ([-SIZE, 0] if z > SIZE - MARGIN else [0, SIZE] if z < MARGIN else [0]):
                p = np.array([x + MARGIN + dx, z + MARGIN + dz])
                line = [tuple(p), tuple(p + mid), tuple(p + end)]
                shade.line(line, fill=value, width=round(width + 1.1))
                relief.line(line, fill=tip, width=round(width + .6))
                relief.line([tuple(p + mid), tuple(p + end)], fill=min(255,tip + 13), width=1)
    cut = (MARGIN, MARGIN, MARGIN + SIZE, MARGIN + SIZE)
    h, shade = (np.asarray(b.crop(cut), dtype=np.float32)/255 for b in boards)
    h = gaussian_filter(h, .58, mode='wrap')
    sx = (np.roll(h, -1, axis=1)-np.roll(h, 1, axis=1))
    sz = (np.roll(h, -1, axis=0)-np.roll(h, 1, axis=0))
    value = np.clip(.38 + .30*shade + .08*tile_noise(5.2) + .035*tile_noise(28),0,1)
    rgb = np.stack([value, .5 - 1.05*sx, .5 - 1.05*sz], axis=2)
    return Image.fromarray((255*np.clip(rgb,0,1)).astype(np.uint8),'RGB')
if __name__ == '__main__':
    cmd=argparse.ArgumentParser(description=__doc__)
    cmd.add_argument('output', type=Path)
    output=cmd.parse_args().output
    output.parent.mkdir(parents=True, exist_ok=True)
    blades().save(output, optimize=True)
