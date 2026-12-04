// Sparse, short, bent blades break the contour of the foreground tee. The turf
// normal map supplies the continuous carpet between these small accent tufts.
export function foregroundBlades(tee, height, surfaceAt) {
  let seed = 18977431;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const vertices = [];
  const emit = (x, y, z, nx, nz, c) => vertices.push(x,y,z,nx,.89,nz,c[0],c[1],c[2],2.035);
  for (let tuft = 0; tuft < 2800; tuft++) {
    const x = tee.x + (random() - .5) * 13, z = tee.z + (random() - .46) * 12;
    const range = Math.hypot(x-tee.x,z-tee.z);
    if (range < .15 || range > 7.4) continue;
    const surface = surfaceAt(x,z);
    if (!['Tee','Fairway','First cut','Rough','Deep rough'].includes(surface)) continue;
    const y = height(x,z);
    const rough = surface === 'Rough' || surface === 'Deep rough';
    const h = (rough ? .038 : .015) * (.56 + .78 * random());
    const tone = .86 + .23 * random();
    const base = [tone*.34,tone*.38,tone*.12], tip = [tone*.50,tone*.50,tone*.19];
    const blades = rough ? 4 : 3;
    for (let i=0;i<blades;i++) {
      const yaw = random() * 6.2831853;
      const vx = Math.cos(yaw), vz = Math.sin(yaw);
      const w = (rough ? .0025 : .00235) * (.75+.65*random());
      const s = h * (.65 + .60 * random());
      const rootX = x+vx*.011*random(), rootZ=z+vz*.011*random();
      const nx = -vz*.40, nz=vx*.40;
      emit(rootX-vx*w,y-.0008,rootZ-vz*w,nx,nz,base);
      emit(rootX+vx*w,y-.0008,rootZ+vz*w,nx,nz,base);
      emit(rootX-vz*s*.45,y+s,rootZ+vx*s*.45,nx,nz,tip);
    }
  }
  return new Float32Array(vertices);
}
