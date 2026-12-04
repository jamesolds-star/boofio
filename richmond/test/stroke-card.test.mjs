import test from 'node:test'
import assert from 'node:assert/strict'
import {strokeCardEntry} from '../src/stroke-card.mjs'

test('scorecard uses the ground distance between lies and identifies a penalty on its original stroke',()=>{
 const shot={from:{x:0,z:0},end:{x:3,z:4},travel:8,club:'7 Iron',status:'Penalty',penaltyReason:'Water',spin:'backspin'}
 const entry=strokeCardEntry(2,shot)
 assert.deepEqual(entry,{number:2,club:'7 Iron',detail:'Backspin · Water · +1 penalty stroke',metres:5,penalty:true})
 const putt=strokeCardEntry(4,{...shot,club:'Putter',spin:'standard',status:'Holed'})
 assert.equal(putt.detail,'In the cup')
 assert.equal(putt.penalty,false)
})
