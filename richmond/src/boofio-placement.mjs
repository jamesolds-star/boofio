// The historical course uses a camera with +X to screen-right when looking down +Z.
// The fitted actor uses +X down the target line, +Z from the shoes toward the ball.
export function clubType(name) {
  if (name === 'Driver') return 'driver'
  if (name === 'Wedge') return 'wedge'
  if (name === 'Putter') return 'putter'
  return 'iron'
}

export function rigPhase(strokeProgress, impact) {
  const p = Math.max(0, Math.min(1, strokeProgress))
  return p <= .59 ? p * impact / .59 : impact + (1 - impact) * (p - .59) / .41
}

const normalize = v => {
  const len = Math.hypot(...v)
  return v.map(n => n / len)
}
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

export function golferWorld(localBall, worldBall, aim, surfaceNormal) {
  const up = normalize(surfaceNormal)
  const horizontal = [Math.sin(aim), 0, Math.cos(aim)]
  const side = normalize(cross(up, horizontal))
  const target = normalize(cross(side, up))
  const origin = worldBall.map((v,k) => v - localBall[0]*target[k] - localBall[1]*up[k] - localBall[2]*side[k])
  return new Float32Array([...target,0,...up,0,...side,0,...origin,1])
}
