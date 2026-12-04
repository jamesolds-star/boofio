import test from 'node:test'
import assert from 'node:assert/strict'
import P from './powerwave.js'
import {createControllerBridge,standardSnapshot} from '../richmond/src/controller-bridge.mjs'

const makePad=(mapping,index)=>({id:'Pad '+index,mapping,index,connected:true,buttons:Array(16).fill(0),axes:[0,0,0,0]})
function calibrated(pad){
 const copy=P.standard({...pad,mapping:'standard'})
 return {...copy,layout:'calibrated',device:P.signature(pad),bindings:{...copy.bindings,A:{kind:'button',index:3},X:{kind:'button',index:1},LX:{kind:'stick',index:0,rest:.04,end:-1}}}
}

test('custom Powerwave gets priority at boot and reaches the ordinary course and career UI',()=>{
 const stock=makePad('standard',0),custom=makePad('',1)
 const profile=calibrated(custom)
 const bridge=createControllerBridge({getPads:()=>[stock,custom],read:key=>key.endsWith(profile.device)?JSON.stringify(profile):null,active:()=>true})
 bridge.poll('play')
 custom.buttons[3]=1;custom.axes[0]=-.8
 const frame=bridge.poll('play')
 assert(frame.pressed.has('A'));assert(!frame.held.has('X'));assert(frame.axes.LX>.7)
 const pad=standardSnapshot(frame)
 assert(pad.buttons[1].pressed);assert(!pad.buttons[3].pressed);assert.equal(pad.axes[0],frame.axes.LX)
})

test('held controls are quarantined across pause, career and gameplay contexts',()=>{
 const p=makePad('standard',0)
 const bridge=createControllerBridge({getPads:()=>[p],read:()=>null,active:()=>true})
 bridge.poll('play');p.buttons[9]=1;assert(bridge.poll('play').pressed.has('Plus'))
 assert.equal(bridge.poll('pause').held.size,0);p.buttons[9]=0;bridge.poll('pause')
 p.buttons[1]=1;assert(bridge.poll('pause').pressed.has('A'))
 assert.deepEqual([...bridge.poll('career').held],[]);p.buttons[1]=0;bridge.poll('career')
 p.buttons[0]=1;assert(standardSnapshot(bridge.poll('career')).buttons[0].pressed)
 assert.equal(bridge.poll('pause').pressed.size,0);assert.equal(bridge.poll('play').held.size,0)
 p.buttons[0]=0;bridge.poll('play');p.buttons[0]=1;assert(bridge.poll('play').pressed.has('B'))
})

test('corrupt stored profile preserves native standard fallback, undefined layouts require mapping',()=>{
 const std=makePad('standard',0),custom=makePad('',1)
 let pads=[std],focused=true
 const bridge=createControllerBridge({getPads:()=>pads,read:()=>'{',active:()=>focused})
 assert(bridge.poll('play').ready);std.buttons[1]=1;assert(bridge.poll('play').pressed.has('A'))
 focused=false;assert(!bridge.poll('play').ready);focused=true;assert(!bridge.poll('play').held.has('A'))
 pads=[custom];assert(!bridge.poll('play').ready);assert.equal(standardSnapshot(bridge.poll('play')),null)
})
