import assert from 'node:assert/strict'
import test from 'node:test'
import {estateShadowPlants,keepEstateTree} from '../../estate/estate-world.mjs'
import {bakePlantShadows,plantShadowBounds,plantShadowHeight,plantShadowWidth} from '../src/shadow.mjs'
import {planting} from '../src/vegetation.mjs'
import {tee,height,zone} from '../src/course.mjs'
import {foregroundBlades} from '../src/estate-turf.mjs'

test('the estate tee, both feet and the ball sit in the sun opening, with tree shade beyond the tee',()=>{
 const mask=bakePlantShadows([...planting().filter(keepEstateTree),...estateShadowPlants()])
 const rect=plantShadowBounds
 const occlusion=(x,z)=>{
  const i=Math.floor((x-rect.x)*plantShadowWidth/rect.width)
  const j=Math.floor((z-rect.z)*plantShadowHeight/rect.depth)
  return mask[j*plantShadowWidth+i]/255
 }
 for(const [x,z] of [[0,0],[-.5,0],[-1,0],[-.5,-.4],[.3,.4],[.5,-.5]]){
  assert.ok(occlusion(tee.x+x,tee.z+z)<.28)
 }
 const downrange=[4,5,6,7,8,9,10].map(z=>occlusion(tee.x,tee.z+z))
 assert.ok(Math.max(...downrange)>.55)
})

test('close-cut tee blades leave space for the ball and are anchored at their surveyed lie',()=>{
 const blades=foregroundBlades(tee,height,zone)
 assert.ok(blades.length>0 && blades.length%30===0)
 for(let i=0;i<blades.length;i+=30){
  const x=(blades[i]+blades[i+10])/2, z=(blades[i+2]+blades[i+12])/2
  assert.ok(Math.hypot(x-tee.x,z-tee.z)>.13)
  assert.ok(Math.abs(blades[i+1]-height(x,z))<.02)
  assert.ok(blades[i+21]>blades[i+1])
 }
})
