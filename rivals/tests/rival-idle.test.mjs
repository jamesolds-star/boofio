import test from 'node:test'
import assert from 'node:assert/strict'
import {createRivalSampler,rivalAddressIdle} from '../rival-poses.mjs'
import {RIGS} from '../rival-pose-data.mjs'

const turnDegrees=(a,b)=>2*Math.acos(Math.min(1,Math.abs(a.reduce((sum,n,i)=>sum+n*b[i],0))))*180/Math.PI
for (const id of Object.keys(RIGS)) {
  test(id+' reads the target at address and settles without moving the club, hands or feet',()=>{
    const sample=createRivalSampler(id)
    for (const type of ['driver','putter']) {
      const base=sample(type,0),stored=structuredClone(base)
      const mid=rivalAddressIdle(base,id,.3),again=rivalAddressIdle(base,id,.3)
      assert.deepEqual(mid,again)
      assert.equal(mid.club,base.club);assert.equal(mid.ball,base.ball)
      const moved=[]
      for (let i=0;i<base.joints.length;i++) {
        const j=mid.joints[i]
        if (j===base.joints[i]) continue
        moved.push(j.name)
        assert.equal(j.translation,base.joints[i].translation)
        assert.ok(Math.abs(Math.hypot(...j.rotation)-1)<1e-8)
        assert.ok(turnDegrees(j.rotation,base.joints[i].rotation)>7)
      }
      assert.deepEqual(moved,['neck','head'])
      assert.deepEqual(base,stored)
      for(const secs of [NaN,Infinity,.7,.6,.035,0,-.2])
        assert.equal(rivalAddressIdle(base,id,secs),base)
      assert.equal(rivalAddressIdle(base,id,.3,true),base)
      for(const secs of [.599,.036]) {
        const p=rivalAddressIdle(base,id,secs)
        for(const j of ['head','neck']) {
          const k=RIGS[id].names.indexOf(j)
          assert.ok(turnDegrees(p.joints[k].rotation,base.joints[k].rotation)<.002)
        }
      }
    }
  })
}
test('each cub has its own attitude at the middle of the read',()=>{
  // Use the same neutral orientation so the comparison measures the attitude alone.
  const base=createRivalSampler('clementine')('driver',0)
  const k=RIGS.clementine.names.indexOf('neck')
  const poses=Object.keys(RIGS).map(id=>rivalAddressIdle(base,id,.3).joints[k].rotation)
  for(let i=0;i<poses.length;i++) for(let j=0;j<i;j++) assert.ok(turnDegrees(poses[i],poses[j])>12)
})
