import test from 'node:test'
import assert from 'node:assert/strict'
import {estateMaterialSurface,estateSurfaces} from './estate-world.mjs'

test('the terrace stays opaque beside glass, two alpha-cut oak materials and ornamental leaves',()=>{
 const codes=Object.values(estateSurfaces)
 assert.equal(new Set(codes).size,codes.length)
 for(const name of ['Limestone, honey face','Sandstone, amber brick']) {
  assert.equal(estateMaterialSurface({name,extras:{estateSurface:'ordinary'}}),estateSurfaces.stone)
 }
 for(const kind of ['glass','oak','heroOakLeaf','heroOakBark']){
  assert.equal(estateMaterialSurface({name:'Leaf, study',extras:{estateSurface:kind}}),estateSurfaces[kind])
 }
 assert.equal(estateMaterialSurface({name:'Yew, fresh tips'}),estateSurfaces.yew)
 assert.equal(estateMaterialSurface({name:'Bud, old mauve'}),estateSurfaces.leaf)
 assert.equal(estateMaterialSurface({name:'Flower, rose dusk'}),estateSurfaces.petal)
 assert.equal(estateMaterialSurface({name:'Brass, aged edge'}),estateSurfaces.ordinary)
})
