import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bounds, card, elevation, frame, geometry, height, inside, normal, pin, tee, toBritishGrid, zone} from './prince7.mjs'
import {data} from './prince7-data.mjs'

const fixture = name => JSON.parse(readFileSync(new URL(name, import.meta.url),'utf8'))
const provenance = fixture('provenance.json')
const geojson = fixture('prince7-osm.geojson')
const near = (actual, expected, tolerance) => assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} is outside ${expected} ± ${tolerance}`)

test('the three scorecard entries retain their own yardage, par and stroke index', () => {
  assert.equal(card.hole,7)
  for (const [name,yards,par,strokeIndex] of [['white',430,4,1],['yellow',409,4,1],['red',403,5,7]]) {
    assert.deepEqual(card[name],{yards,par,strokeIndex})
    assert.deepEqual(card[name],provenance.cards[name])
  }
})
test('WGS84 route and mapped pin use the same tee-centred metric frame', () => {
  const route=geojson.features.find(f => f.properties.kind==='hole')
  assert.deepEqual(route.properties.node_refs,[7417674219,7417674220,7417674221])
  assert.equal(route.properties.tags.ref,'7')
  assert.equal(provenance.pin_node_tags.golf,'pin')
  assert.deepEqual(route.geometry.coordinates[0],frame.teeWGS84)
  assert.deepEqual(route.geometry.coordinates.at(-1),frame.pinWGS84)
  const [east,north]=toBritishGrid(pin.x,pin.z)
  near(east,521610.20727,.001);near(north,173829.29911,.001)
  near(Math.hypot(...frame.right),1,1e-12);near(Math.hypot(...frame.forward),1,1e-12)
  near(frame.right[0]*frame.forward[0]+frame.right[1]*frame.forward[1],0,1e-12)
  const routeLocal=geometry.find(f=>f.kind==='hole').local_m
  near(routeLocal.slice(1).reduce((sum,[x,z],i)=>sum+Math.hypot(x-routeLocal[i][0],z-routeLocal[i][1]),0),frame.routeLength,.0002)
  near(frame.length,391.2671,.001);near(frame.routeLength,392.1673,.001)
})
test('the actual three tees, fairway, green and two bunker rings are complete and distinct', () => {
  const rings=geometry.filter(f=>f.kind!=='hole')
  assert.deepEqual(rings.map(f=>f.osm_way),[793278529,793278530,793278531,793278532,793278533,793278534,793278535])
  const label={tee:'Tee',fairway:'Fairway',green:'Green',bunker:'Bunker'}
  for (const {local_m:ring,kind,osm_way:id} of rings) {
    const source=geojson.features.find(f=>f.properties.osm_way===id)
    assert.equal(source.geometry.type,'Polygon');assert.deepEqual(ring[0],ring.at(-1))
    assert.equal(ring.length,source.geometry.coordinates[0].length)
    assert.ok(ring.every(([x,z])=>inside(x,z)))
    const mean=ring.slice(0,-1).reduce(([sx,sz],[x,z])=>[sx+x/(ring.length-1),sz+z/(ring.length-1)],[0,0])
    assert.equal(zone(...mean),label[kind])
  }
  assert.equal(zone(tee.x,tee.z),'Tee');assert.equal(zone(pin.x,pin.z),'Green')
  assert.equal(zone(-60,12),'Rough')
})
test('packed native cells match the verified DTM crop with full halo coverage', () => {
  const pixels=Buffer.from(data.elevation.cmBase64,'base64')
  const native=provenance.native_window
  assert.equal(native.columns,420);assert.equal(native.rows,401)
  assert.equal(native.valid_cells,168420);assert.equal(native.missing_cells,0)
  assert.equal(pixels.length,2*native.valid_cells)
  assert.equal(createHash('sha256').update(pixels).digest('hex'),provenance.reconstruction.sha256_uncompressed_int16_le)
  assert.equal(provenance.reconstruction.corridor_test_points,10395)
  assert.ok(provenance.reconstruction.max_abs_difference_m<=.0051)
})
test('altitude and slope at original floating-point source locations include corners, tee, pin and bunkers', () => {
  const {samples}=fixture('source-checks.json')
  assert.equal(samples.length,23)
  assert.equal(height(0,0),0)
  for (const s of samples) {
    near(elevation(s.x,s.z),s.metresODN,.0051)
    const n=normal(s.x,s.z)
    near(Math.hypot(...n),1,1e-12)
    assert.ok(n[1]>0)
    assert.ok(Math.hypot(...n.map((v,i)=>v-s.normal[i]))<.016)
  }
  near(height(pin.x,pin.z),-6.5428,.011)
})
test('unknown elevation outside the surveyed corridor is distinguishable from a real zero height', () => {
  for (const p of [[bounds.minX-1,0],[bounds.maxX+1,0],[0,bounds.minZ-1],[0,bounds.maxZ+1],[NaN,10],[4,Infinity]]) {
    assert.equal(inside(...p),false)
    for(const fn of [height,elevation,normal,zone])assert.equal(fn(...p),null)
  }
})
