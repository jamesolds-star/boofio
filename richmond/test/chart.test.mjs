import test from 'node:test'
import assert from 'node:assert/strict'
import {chartMeasure,downhillAt,trueNorthOnChart} from '../src/chart.mjs'
import {bounds,greenBounds,bunkers,tee,pin,zone,height} from '../src/real-course.mjs'

test('map clicks recover tee, pin, bunkers and green positions at both canvas sizes',()=>{
 for(const [width,height] of [[124,152],[340,398],[516,505]]){
  for(const mode of ['hole','green']){
   const projection=chartMeasure(width,height,mode)
   const features=mode==='hole'?[tee,pin,...bunkers]:[pin,{x:greenBounds.minX,z:greenBounds.minZ},{x:greenBounds.maxX,z:greenBounds.maxZ}]
   for(const feature of features){
    const position=projection.at(feature.x,feature.z)
    assert.ok(position[0]>0&&position[0]<width&&position[1]>0&&position[1]<height)
    const world=projection.world(...position)
    assert.ok(Math.abs(world.x-feature.x)<1e-10&&Math.abs(world.z-feature.z)<1e-10)
   }
   if(mode==='hole')assert.deepEqual(projection.ext,bounds)
   else{
    assert.ok(projection.ext.minX<greenBounds.minX&&projection.ext.maxX>greenBounds.maxX)
    assert.ok(projection.ext.minZ<greenBounds.minZ&&projection.ext.maxZ>greenBounds.maxZ)
   }
  }
 }
})
test('geographic north points down-left on this south-east-facing page',()=>{
 const [dx,dy]=trueNorthOnChart()
 assert.ok(dx<-.6&&dx>-.7&&dy>.7&&dy<.8)
 assert.ok(Math.abs(Math.hypot(dx,dy)-1)<1e-10)
})
test('green arrowheads point to lower terrain in chart screen space',()=>{
 let tested=0,downhill=0
 for(let x=-8;x<=12;x+=2)for(let z=356;z<=375;z+=2){
  if(zone(x,z)!=='Green')continue
  const arrow=downhillAt(x,z)
  if(!arrow)continue
  const {dx,dy}=arrow
  const end=height(x+.5*dx,z-.5*dy),start=height(x-.5*dx,z+.5*dy)
  if(end<start)downhill++
  tested++
 }
 assert.ok(tested>55)
 assert.ok(downhill/tested>.95)
})
