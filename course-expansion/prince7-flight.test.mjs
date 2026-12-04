import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {tee,pin,zone,height,inside,bounds,normal} from './prince7.mjs'
import {solveFlight} from '../richmond/src/ball-flight.mjs'
import {clubs} from '../richmond/src/course.mjs'
import {playPrince7,positionOnFlight} from './prince7-flight.mjs'
import {dry,routes,runRoute,fixtureReport} from './prince7-routes.mjs'

for(const route of routes){
  test(route.id+' has contiguous surveyed lies, physical contact and cup capture',()=>{
    const shots=runRoute(route)
    const expected=route.start===tee?['Tee','Fairway','Green']:['Bunker','Green']
    let from=route.start
    shots.forEach((s,i)=>{
      assert.equal(s.from.x,from.x);assert.equal(s.from.z,from.z)
      assert.equal(zone(s.from.x,s.from.z),expected[i])
      assert.equal(s.penaltyReason,null)
      assert.ok(s.samples.length>2)
      assert.ok(s.samples.every(p=>inside(p.x,p.z)&&Number.isFinite(p.y)))
      assert.deepEqual(positionOnFlight(s,s.elapsed),s.end)
      const middle=positionOnFlight(s,s.elapsed*.47)
      assert.ok(inside(middle.x,middle.z)&&Number.isFinite(middle.y))
      if(s.club!=='Putter'){
        assert.equal(s.status,'Stopped')
        assert.ok(s.firstLanding.time>0&&s.impactEvents.length>0)
        assert.equal(s.impactEvents[0].surface,expected[i+1])
        assert.equal(s.lie,expected[i+1])
      }else{
        assert.equal(s.status,'Holed');assert.equal(s.lie,'Green')
        assert.ok(s.cupEntry.time>0&&s.cupEntry.time<s.elapsed)
        assert.ok(Math.abs(Math.hypot(s.cupEntry.x-pin.x,s.cupEntry.z-pin.z)-.054)<1e-6)
        assert.ok(s.cupEntry.speed/s.cupEntry.pace>0&&s.cupEntry.speed/s.cupEntry.pace<1.75)
        assert.ok(s.end.y<height(pin.x,pin.z)-.085)
      }
      from=s.end
    })
  })
}

test('adapter and the raw shared solver produce identical dry drive samples on mapped terrain',()=>{
  const input=routes[0].strokes[0], adapter=playPrince7(tee,input,dry)
  const direct=solveFlight({pin,bounds,height,normal,zone},tee,clubs[0],input.angle,input.power,{weather:dry})
  assert.deepEqual(adapter.shot,direct)
})

test('shots leaving coverage in flight or rolling return an edge without a golf ruling',()=>{
  for(const [from,input] of [[tee,{club:'Driver',angle:Math.PI/2,power:.95}],
    [{x:61.995,z:80},{club:'Putter',angle:Math.PI/2,power:.7}]]){
    const result=playPrince7(from,input,dry)
    assert.equal(result.kind,'survey-edge');assert.equal(result.edge.x,bounds.maxX)
    assert.ok(inside(result.lastInside.x,result.lastInside.z))
    assert.ok(inside(result.edge.x,result.edge.z))
    assert.equal(inside(result.attempted.x,result.attempted.z),false)
    assert.equal(height(result.attempted.x,result.attempted.z),null)
    assert.ok(!('shot' in result)&&!('penaltyReason' in result))
  }
  assert.equal(playPrince7({x:bounds.maxX+.01,z:80},routes[0].strokes[0],dry).kind,'outside-survey')
})

test('matched dry and wet controls capture meaningful, measured differences',()=>{
  const {shots}=fixtureReport().pairedWeather
  assert.ok(shots[0].carryM[0]-shots[0].carryM[1]>10)
  assert.deepEqual(shots[0].endSurface,['Fairway','Rough'])
  assert.deepEqual(shots[1].endSurface,['Green','Rough'])
  assert.deepEqual(shots[2].status,['Holed','Stopped'])
  assert.ok(shots[2].finishDistanceToPinM[1]>.4)
})

test('frozen numerical report reproduces exactly',()=>{
  const expected=JSON.parse(readFileSync(new URL('./prince7-route-results.json',import.meta.url),'utf8'))
  assert.deepEqual(fixtureReport(),expected)
})
