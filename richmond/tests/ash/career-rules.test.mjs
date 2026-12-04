import test from 'node:test'
import assert from 'node:assert/strict'
import {careerCandidates as find, createAwardTracker, reservedCareer} from '../../src/ash/career-rules.mjs'
import {cupCard} from '../../src/cup.mjs'

const score = (strokes, extra={}) => find({kind:'score',par:4,strokes,...extra})
const reward = extra => find({kind:'payout',receipt:{roundId:'actual',baseBP:85,bonusBP:0,baseSeed:47,bonusSeed:0,strokes:3,par:4,...extra}})
const shop = details => find({kind:'career.shop',committed:true,...details})
const field = ranks => ['player','haze','kush','clementine'].map((id,i) => ({id,place:ranks[i],holed:true}))

test('true card scores include actual putts and holes played from sand; a par on any other hole is never a par four',()=>{
  assert.deepEqual(score(1),['CRD-010'])
  assert.deepEqual(score(2),['CRD-009'])
  assert.deepEqual(score(3),['CRD-005','CRD-006','CRD-013'])
  assert.deepEqual(score(4,{history:[{startLie:'Bunker'}]}),['CRD-003','CRD-001','CRD-002'])
  assert.deepEqual(score(3,{par:3}),['CRD-002'])
  assert.deepEqual(score(5,{putts:3}),['CRD-011','CRD-007'])
  assert.deepEqual(score(6),['CRD-008'])
  assert.deepEqual(score(7),['CRD-014'])
  assert.deepEqual(score(8),[])
  assert.deepEqual(score(undefined),[])
  assert.deepEqual(score(3,{replay:true}),[])
  assert.equal(score(4,{history:[{lie:'Bunker',startLie:'Tee'}]}).includes('CRD-003'),false)
})

test('birdie callbacks require a known preceding score or an actual breaking trajectory before cup entry',()=>{
  assert.equal(score(3,{previousScoreDelta:1})[0],'CRD-012')
  assert.equal(score(3,{previousScoreDelta:-1})[0],'CRD-015')
  const shot = {club:'Putter',from:{x:0,z:0},cupEntry:{x:0,z:3,time:1.5},samples:[{t:1,x:.12,z:2}]}
  assert.equal(score(3,{shot})[0],'CRD-004')
  assert.equal(score(3,{shot:{...shot,samples:[{t:1.6,x:.12,z:2}]}}).includes('CRD-004'),false)
  assert.equal(score(3,{shot:{...shot,club:'Wedge'}}).includes('CRD-004'),false)
})

test('a credited first 85, actual daily bonus, and level boundary each require distinct evidence',()=>{
  assert.deepEqual(reward({totalBPAfter:85,totalHolesAfter:1}),['CLB-025','CLB-002','CLB-001'])
  assert.deepEqual(reward({totalBPAfter:120,totalHolesAfter:2}),['CLB-003','CLB-001'])
  assert.deepEqual(reward({totalBPAfter:115,totalHolesAfter:1,bonusBP:30,bonusSeed:20,dailyObjectiveMet:true}),['CLB-016','CLB-003','CLB-001'])
  assert.deepEqual(reward({}),['CLB-001'])
  assert.deepEqual(reward({baseBP:85,bonusBP:0,bonusSeed:0,dailyObjectiveMet:true,totalBPAfter:600}),['CLB-003','CLB-001'])
  assert.deepEqual(reward({roundId:null}),[])
  assert.deepEqual(find({kind:'payout',receipt:null}),[])
})

test('first 85 is also eligible after other rewards in an observed new career, never twice or across a missing transaction',()=>{
  const track=createAwardTracker({bp:0,holes:0})
  const bogey={baseBP:45,bonusBP:0,strokes:5,par:4}
  const birdie={baseBP:85,bonusBP:0,strokes:3,par:4}
  assert.equal(track({bp:45,holes:1},bogey),false)
  assert.equal(track({bp:130,holes:2},birdie),true)
  assert.equal(track({bp:215,holes:3},birdie),false)
  assert.equal(reward({totalBPAfter:130,totalHolesAfter:2,first85:true})[0],'CLB-025')
  const unknown=createAwardTracker({bp:0,holes:0})
  assert.equal(unknown({bp:170,holes:2},birdie),false)
  const migrated=createAwardTracker({bp:600,holes:8})
  assert.equal(migrated({bp:685,holes:9},birdie),false)
})

test('the shop distinguishes an owned equip, first purchase, family switch and one specific driver upgrade',()=>{
  assert.deepEqual(shop({action:'buy',item:'founding-buds',firstCap:true}),['CLB-023'])
  assert.deepEqual(shop({action:'buy',item:'purple-haze'}),[])
  for(const [item,id] of [['founding-buds','CLB-004'],['purple-haze','CLB-005'],['acapulco-gold','CLB-006']]) {
    assert.deepEqual(shop({action:'wear',item}),[id])
  }
  assert.deepEqual(shop({action:'wear',item:null}),[])
  for(const [family,id] of [['sativa-flight','CLB-012'],['indica-touch','CLB-013']]) assert.deepEqual(shop({action:'family',family}),[id])
  assert.deepEqual(shop({committed:false,action:'upgrade',clubId:'driver',finish:'diamond-dust'}),[])
  const tiers = [['sprout',['CLB-007']],['flower',['CLB-008']],['acapulco-gold',['CLB-009']],['diamond-dust',['CLB-010','CLB-024','SNP-008']]]
  for (const [finish,ids] of tiers) assert.deepEqual(shop({action:'upgrade',clubId:'driver',finish}),ids)
  assert.deepEqual(shop({action:'upgrade',clubId:'putter',finish:'diamond-dust'}),['SNP-008'])
  assert.deepEqual(find({kind:'career.finishPreview',finish:'diamond-dust'}),[])
  assert.deepEqual(find({kind:'career.finishPreview',finish:'diamond-dust',preview:true}),['CLB-011'])
  assert.deepEqual(find({kind:'career.dailyVisit',firstVisit:true}),['CLB-014'])
  assert.deepEqual(find({kind:'career.dailyRetry',priorAttempts:2}),['CLB-015'])
  assert.deepEqual(find({kind:'career.dailyRetry',priorAttempts:0}),[])
})

test('a full displayed Cup field distinguishes an outright winner, joint first, and second',()=>{
  assert.deepEqual(find({kind:'career.cupIntro'}),['CLB-017'])
  assert.deepEqual(find({kind:'cup.result',standings:field([1,2,3,4])}),['CLB-021'])
  assert.deepEqual(find({kind:'cup.result',standings:field([1,1,3,4])}),['CLB-022'])
  assert.deepEqual(find({kind:'cup.result',standings:field([2,1,3,4])}),[])
  assert.deepEqual(find({kind:'cup.result',standings:field([1,2,3,4]).slice(0,3)}),[])
  assert.deepEqual(find({kind:'cup.result',standings:field([1,2,3,4]),replay:true}),[])
})

test('CPU drives and visual checks require the witnessed named replay, appropriate surfaces and measured speed loss',()=>{
  const drive={kind:'career.rivalRest',rivalId:'clementine',witnessed:true,replay:true,startLie:'Tee',club:'Driver',shot:{status:'Stopped',lie:'Fairway',carry:215}}
  assert.deepEqual(find(drive),['CLB-018'])
  assert.deepEqual(find({...drive,witnessed:false}),[])
  assert.deepEqual(find({...drive,shot:{...drive.shot,lie:'Rough'}}),[])
  const wedge={kind:'career.rivalRest',rivalId:'haze',witnessed:true,startLie:'Fairway',club:'Wedge',
    shot:{status:'Stopped',lie:'Green',roll:1.6,impactEvents:[{surface:'Green',time:2,x:0,z:0}],
      samples:[{t:1.8,x:0,z:-2},{t:2.15,x:0,z:.55},{t:2.45,x:0,z:.84}]}}
  assert.deepEqual(find(wedge),['CLB-020'])
  assert.deepEqual(find({...wedge,shot:{...wedge.shot,roll:7}}),[])
  assert.deepEqual(find({...wedge,rivalId:'kush'}),[])
  assert.ok(reservedCareer['CLB-019'])
})

test('ranking and player may arrive in either order; no repeated standings or old worker can narrate',t=>{
  const workers=[],events=[]
  class Worker {
    constructor(){workers.push(this)}
    postMessage() {}
    terminate() {}
  }
  function element() {
    return {append(){},replaceChildren(){},closest(){return null},dispatchEvent(e){events.push(e.detail)}}
  }
  const doc={hidden:false,createElement:element,createTextNode:()=>({})}
  const originals=[globalThis.document,globalThis.Worker]
  globalThis.document=doc
  globalThis.Worker=Worker
  t.after(()=>{for(const [i,key] of ['document','Worker'].entries())if(originals[i])globalThis[key]=originals[i];else delete globalThis[key]})
  const card=cupCard(element(),element())
  const match={par:4,competitors:[{id:'haze',name:'Haze',strokes:4,holed:true},{id:'kush',name:'Kush',strokes:5,holed:true},{id:'clementine',name:'Clementine',strokes:6,holed:true}]}
  card.reset(true); card.start({},'old'); card.reset(true); card.start({},'first'); card.finish(4)
  workers[0].onmessage({data:{id:'old',match}})
  assert.equal(events.length,0)
  workers[1].onmessage({data:{id:'first',match}})
  card.finish(4)
  assert.deepEqual(events.map(find),[['CLB-022']])
  card.reset(true);card.start({},'second')
  workers[2].onmessage({data:{id:'second',match}})
  assert.equal(events.length,1)
  card.finish(3)
  assert.deepEqual(events.map(find),[['CLB-022'],['CLB-021']])
})

test('real spectator shots produce one matching line only after rendered strike and landing, never on a skipped replay',async t=>{
  const {createCupPlayback}=await import('../../src/cup-playback.mjs')
  const {playRivalMatch}=await import('../../../rivals/match.mjs')
  const oldDocument=globalThis.document
  const nope=()=>{}
  globalThis.document={hidden:false,body:{classList:{add:nope,remove:nope}}}
  t.after(()=>{if(oldDocument)globalThis.document=oldDocument;else delete globalThis.document})
  const events=[]
  const canvas={dataset:{},dispatchEvent:e=>events.push(e.detail)}
  const renderer=Object.assign(()=>{}, {prepareRival:async()=>true})
  const playback=createCupPlayback({canvas,getRenderer:()=>renderer,freezePlayer:()=>nope,
    controls:{setMatch:nope,show:nope,hide:nope},audio:{reset:nope,setMuted:nope,unlock:nope,setPaused:nope,
      setWeather:nope,setHeading:nope,update:nope},isMuted:()=>false,showTrail:()=>false})
  const m=playRivalMatch({seed:'b',weather:{wind:[0,0],wetness:.1}})
  playback.setMatch(m)
  async function watch(id,index,skip=false) {
    await playback.watch(id,index,'result')
    const start=performance.now()/1000
    if(skip)playback.draw(start+100)
    else for(let tick=0;tick<1200 && canvas.dataset.replayPhase!=='done';tick++) playback.draw(start+tick/30)
    playback.exit()
  }
  await watch('clementine',0,true)
  assert.equal(events.length,0)
  await watch('clementine',0)
  await watch('clementine',0)
  await watch('haze',1)
  assert.deepEqual(events.map(find),[['CLB-018'],['CLB-020']])
})
