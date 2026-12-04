import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {courseWind, getCourseWeather, previewWeather, weatherRequestURL} from '../src/weather.mjs'

const course = {latitude: 51.4504147, longitude: -.2523249, northBearingDeg: 140.422273136895, timeZone: 'Europe/London'}
const payloadFixture = JSON.parse(await readFile(new URL('./fixtures/princes-08-weather.json', import.meta.url), 'utf8'))
const clock = Date.parse(payloadFixture.capturedAtUtc)
const response = payload => async () => ({ok: true, status: 200, json: async () => structuredClone(payload)})
const offline = async () => {throw new Error('offline')}
function memory(){
 const entries = new Map()
 return {getItem:key=>entries.get(key), setItem:(key,value)=>entries.set(key,value)}
}
function near(a,b){assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b)}

test('true-north FROM bearings become downwind course-axis velocities', () => {
 let [x,z]=courseWind(5,0,0);near(x,0);near(z,-5)
 ;[x,z]=courseWind(5,270,0);near(x,5);near(z,0)
 ;[x,z]=courseWind(5,270,90);near(x,0);near(z,5)
 ;[x,z]=courseWind(5,0,90);near(x,5);near(z,0)
})
test('course coordinates, rain interval, cloud, model timestamp and measured wind survive decoding', async () => {
 const url=new URL(weatherRequestURL(course))
 assert.equal(url.searchParams.get('latitude'),'51.45041')
 assert.equal(url.searchParams.get('longitude'),'-0.25232')
 assert.equal(url.searchParams.get('timezone'),'Europe/London')
 const p=payloadFixture.response, c=p.current
 const w=await getCourseWeather(course,{now:clock, storage:null, fetchFn:response(p)})
 assert.equal(w.source,'live');assert.equal(w.modelTime,c.time*1000)
 near(w.rainMmH,(c.rain+c.showers)*3600/c.interval)
 near(Math.hypot(...w.wind),c.wind_speed_10m)
 assert.equal(w.windFromDeg,c.wind_direction_10m%360)
 assert.equal(w.cloud,c.cloud_cover/100);assert.equal(w.isDay,Boolean(c.is_day))
 assert.ok(Object.isFrozen(w)&&Object.isFrozen(w.wind))
})
test('recent-rain estimate includes completed hourly totals and ignores a future deluge', async () => {
 const p=structuredClone(payloadFixture.response), start=Math.floor(p.current.time/3600)*3600
 p.hourly={time:Array.from({length:7},(_,i)=>start+(i-5)*3600),rain:[1,1,1,1,1,1,99],showers:[0,0,0,0,0,0,99]}
 const w=await getCourseWeather(course,{now:clock,storage:null,fetchFn:response(p)})
 assert.equal(w.recentRainMm,6);assert.ok(w.wetness>.70)
})
test('quick reuse, network outage and expiry have distinct sources', async () => {
 const storage=memory()
 const w=await getCourseWeather(course,{now:clock,storage,fetchFn:response(payloadFixture.response)})
 assert.equal(w.source,'live')
 let calls=0;const failing=async()=>{calls++;return offline()}
 let retry=await getCourseWeather(course,{now:clock+60000,storage,fetchFn:failing})
 assert.equal(calls,0);assert.equal(retry.source,'cache');assert.equal(retry.modelTime,w.modelTime)
 retry=await getCourseWeather(course,{now:clock+80*60000,storage,fetchFn:failing})
 assert.equal(calls,1);assert.equal(retry.source,'cache')
 retry=await getCourseWeather(course,{now:clock+4*3600000,storage,fetchFn:failing})
 assert.equal(retry.source,'fallback');assert.equal(retry.modelTime,null)
})
test('timeouts, stale model times and invalid measured units cannot be marked live', async () => {
 const pending=await getCourseWeather(course,{now:clock,storage:null,timeoutMs:5,fetchFn:()=>new Promise(()=>{})})
 assert.equal(pending.source,'fallback')
 const p=structuredClone(payloadFixture.response)
 p.current.time-=2*3600
 assert.equal((await getCourseWeather(course,{now:clock,storage:null,fetchFn:response(p)})).source,'fallback')
 p.current.time+=2*3600;p.current_units.wind_speed_10m='km/h'
 assert.equal((await getCourseWeather(course,{now:clock,storage:null,fetchFn:response(p)})).source,'fallback')
})
test('practice toggle is daylight, weather-labelled and never requests the network', async () => {
 let calls=0
 const w=await getCourseWeather(course,{mode:'rain',fetchFn:async()=>{calls++;throw new Error('Unexpected request')}})
 assert.equal(calls,0);assert.equal(w.source,'preset');assert.equal(w.isDay,true)
 assert.equal(w.kind,'rain');assert.ok(w.rain>.35 && w.wetness>.5)
 assert.equal(previewWeather(course,'dry').rain,0)
})


test('crosswind practice uses the same downwind vector, gust and bearing for all local consumers',async()=>{
 const w=await getCourseWeather(course,{mode:'breeze',now:clock,fetchFn:()=>{throw Error('unneeded fetch')}})
 assert.equal(w.source,'preset')
 assert.equal(w.windFromCompass,'ENE')
 assert.equal(w.windGust,8.4)
 near(w.windSpeed,Math.hypot(...w.wind))
 assert.ok(w.wind[0]>6 && w.wind[1]<0 && w.wind[1]>-1)
 assert.equal(w.wetness,0)
})
