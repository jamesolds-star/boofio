import test from 'node:test'
import assert from 'node:assert/strict'
import {appendFlightRibbon} from '../src/flight-ribbon.mjs'

test('tracer strip has shared edges, consistent camera-facing width inputs, and a transparent tail',()=>{
 const points=[[0,0,0],[1,.6,1],[2,.8,2]],out=[]
 assert.equal(appendFlightRibbon(out,points,.4),12)
 const vertex=i=>out.slice(i*10,(i+1)*10)
 assert.deepEqual(vertex(0).slice(0,3),points[0]);assert.deepEqual(vertex(11).slice(0,3),points[2])
 assert.equal(vertex(0)[7],0);assert.equal(vertex(11)[7],1)
 assert.deepEqual(vertex(2),vertex(7));assert.deepEqual(vertex(5),vertex(6))
 assert.equal(vertex(6)[8],.4)
 const empty=[];assert.equal(appendFlightRibbon(empty,points,0),0);assert.deepEqual(empty,[])
})
