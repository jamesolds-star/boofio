"""Register the original garment paintings, relief maps and runtime wardrobe materials."""
import io
from fabrics import Cloth, encode, normals, woven_shading


def swatches(store):
    fabric = Cloth(512)

    def pair(name, swatch, normal_scale, yarn_depth):
        color, height = swatch
        # Use near-lossless chroma so the edges of the two dyed trouser yarns
        # stay aligned at a distance; keep a linear PNG for the tangent normals.
        dye, relief = io.BytesIO(), io.BytesIO()
        encode(woven_shading(color, height)).save(dye, format='JPEG', quality=94, subsampling=0)
        normals(height, yarn_depth).save(relief, format='PNG', compress_level=6)
        return (store.image(name+' | dyed yarn', dye.getvalue(), 'image/jpeg'),
                (store.image(name+' | surface', relief.getvalue()), normal_scale))

    return (
        pair('Ivory guernsey cable', fabric.knit(wale_count=5, rows=18), .68, 4.0),
        pair('Loden and oatmeal basket check', fabric.check(checks_x=2, checks_y=2), .24, 1.7),
        pair('Oat worsted knit', fabric.rib(wales=21, rows=26), .48, 2.7),
        pair('Burnished chestnut calfskin', fabric.leather(), .31, 2.4),
        pair('Fine folded cuff rib', fabric.rib(wales=23,rows=14,color=(230,218,193)), .35, 2.2),
    )
