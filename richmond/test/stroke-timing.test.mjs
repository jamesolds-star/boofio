import test from 'node:test'
import assert from 'node:assert/strict'
import {chargeSeconds,lockHoldSeconds,shapingSeconds,strikeDelay,shapeSegment,flightBands,shiftRisk,headingShift} from '../src/stroke-timing.mjs'

test('a 92% driver reproduces the measured power, lock, sweep and impact intervals',()=>{
 const fps=60,p=.92
 assert.equal(Math.round(chargeSeconds*p*fps),84)
 assert.equal(Math.round(lockHoldSeconds*fps),30)
 assert.equal(Math.round(shapingSeconds(p)*fps),83)
 assert.equal(Math.round(strikeDelay*fps),15)
})
test('a partial gauge cannot add a phantom shape segment; the chosen curve spans the flight',()=>{
 assert.equal(shapeSegment(.99,.27),0)
 assert.deepEqual(flightBands([-.4,0,0],.27),[-.4,-.4,-.4])
 assert.deepEqual(flightBands([-1,1,0],.53),[-1,0,1])
 assert.equal(shapeSegment(1,1),2)
})
test('individual shot shift respects the visible band and is disabled on a putt',()=>{
 const tee=shiftRisk('Driver','Tee'), bunker=shiftRisk('Driver','Bunker')
 assert.ok(tee>bunker)
 assert.equal(headingShift(tee,tee,.97),0)
 assert.ok(headingShift(.99,bunker,1)>headingShift(.99,tee,1))
 assert.equal(headingShift(1,shiftRisk('Putter','Green'),1),0)
})
