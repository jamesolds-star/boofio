/**
 * Round-start weather model for a course location. Each snapshot is immutable, so
 * its wind and ground response can be used for the full flight of a shot.
 * Open-Meteo data, CC BY 4.0. Render/ground wetness values are game adaptations.
 */
const endpoint = 'https://api.open-meteo.com/v1/forecast'
const sourceName = 'Open-Meteo'
const minute = 60_000
const hour = 60 * minute
const reuseFor = 10 * minute
const currentLimit = 75 * minute
const cacheLimit = 3 * hour
const cacheVersion = 'caddie-weather-v2'
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value))

const codeDetails = new Map([
  [0, ['Clear', 'clear']], [1, ['Mostly clear', 'clear']], [2, ['Partly cloudy', 'cloud']],
  [3, ['Overcast', 'cloud']], [45, ['Fog', 'fog']], [48, ['Depositing rime fog', 'fog']],
  [51, ['Light drizzle', 'rain']], [53, ['Drizzle', 'rain']], [55, ['Dense drizzle', 'rain']],
  [56, ['Light freezing drizzle', 'rain']], [57, ['Freezing drizzle', 'rain']],
  [61, ['Light rain', 'rain']], [63, ['Rain', 'rain']], [65, ['Heavy rain', 'rain']],
  [66, ['Light freezing rain', 'rain']], [67, ['Freezing rain', 'rain']],
  [71, ['Light snow', 'snow']], [73, ['Snow', 'snow']], [75, ['Heavy snow', 'snow']],
  [77, ['Snow grains', 'snow']], [80, ['Light showers', 'rain']],
  [81, ['Showers', 'rain']], [82, ['Heavy showers', 'rain']],
  [85, ['Light snow showers', 'snow']], [86, ['Heavy snow showers', 'snow']],
  [95, ['Thunderstorm', 'storm']], [96, ['Thunderstorm with hail', 'storm']],
  [99, ['Thunderstorm with heavy hail', 'storm']],
])

export const weatherAttribution = Object.freeze({
  name: sourceName,
  url: 'https://open-meteo.com/',
  licence: 'https://creativecommons.org/licenses/by/4.0/',
  note: 'Weather data by Open-Meteo, adapted for game wind, visuals and ground response.',
})

function validLocation(location){
  if (!location || !Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90 ||
      !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180 ||
      !Number.isFinite(location.northBearingDeg)) {
    throw new Error('Course weather requires latitude, longitude and the true bearing of local +Z.')
  }
}

function storageForBrowser(){
  try { return globalThis.localStorage } catch { return undefined }
}

function readCache(storage, key){
  try { return JSON.parse(storage?.getItem(key) ?? 'null') } catch { return null }
}

function writeCache(storage, key, entry){
  try { storage?.setItem(key, JSON.stringify(entry)) } catch {}
}

function localClock(time, location, date = false){
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: location.timeZone || 'Europe/London', hour: '2-digit', minute: '2-digit',
    timeZoneName: 'short', ...(date ? {day: 'numeric', month: 'short'} : {}),
  }).format(time)
}

function compass(bearing){
  return ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(bearing / 22.5) % 16]
}

// Meteorological wind is FROM true bearing θ. The game's +Z bearing is β and
// +X points to its right, so the downwind unit vector has bearing θ + 180 - β.
export function courseWind(speed, fromDeg, northBearingDeg){
  const toCourseRadians = (fromDeg + 180 - northBearingDeg) * Math.PI / 180
  return Object.freeze([speed * Math.sin(toCourseRadians), speed * Math.cos(toCourseRadians)])
}

function validTimestamp(time, now, maximumAge){
  return Number.isFinite(time) && time > 0 && time <= now + 5 * minute && now - time <= maximumAge
}

export function weatherRequestURL(location){
  validLocation(location)
  const url = new URL(endpoint)
  const params = {
    latitude: location.latitude.toFixed(5), longitude: location.longitude.toFixed(5),
    timezone: location.timeZone || 'Europe/London',
    current: 'temperature_2m,weather_code,precipitation,rain,showers,cloud_cover,wind_speed_10m,wind_direction_10m,is_day,wind_gusts_10m',
    hourly: 'rain,showers', past_hours: '7', forecast_hours: '1',
    wind_speed_unit: 'ms', timeformat: 'unixtime',
  }
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.toString()
}

function recentLiquid(hours, modelTime){
  if (!hours || !Array.isArray(hours.time)) return null
  let total = 0
  let count = 0
  for (let i = 0; i < hours.time.length; i++){
    // Each hourly value is the total for the hour ENDING at its time. Ignore
    // future hours and only include the six most recent complete intervals.
    const age = modelTime - hours.time[i] * 1000
    if (age < 0 || age >= 6 * hour || !Number.isFinite(hours.rain?.[i]) ||
        !Number.isFinite(hours.showers?.[i])) continue
    total += Math.max(0, hours.rain[i]) + Math.max(0, hours.showers[i])
    count++
  }
  return count === 6 ? total : null
}

function snapshot(data, location, source, now){
  const {modelTime, weatherCode, windSpeed, windGust, windFromDeg, temperatureC,
    isDay, cloud, rainMmH, snowfallEquivalent, recentRainMm} = data
  const [label, reportedKind] = codeDetails.get(weatherCode) || ['Weather unavailable', 'cloud']
  const raining = rainMmH > 0.025
  const snowing = reportedKind === 'snow'
  const kind = raining && ['clear', 'cloud'].includes(reportedKind) ? 'rain' : reportedKind
  const condition = kind === 'rain' && kind !== reportedKind ? 'Rain' : label
  // Display drizzle even when the model's accumulated precipitation rounds to
  // zero. Keep the reported rate separate from visual intensity.
  const rain = clamp(Math.max(kind === 'rain' ? 0.11 : 0, 1 - Math.exp(-rainMmH / 2.6)))
  const snow = snowing ? clamp(0.19 + 0.68 * (1 - Math.exp(-snowfallEquivalent / 1.8))) : 0
  const wetness = clamp(1 - Math.exp(-Math.max(0, recentRainMm ?? 0) / 4.0 - rainMmH / 2.4))
  const sourceLabel = {live: 'Current model', cache: 'Cached model', preset: 'Practice weather', fallback: 'Offline practice'}[source]
  const modelLabel = modelTime ? localClock(modelTime, location, true) : null
  const stampLabel = modelLabel ? sourceLabel + ' · ' + modelLabel : sourceLabel
  return Object.freeze({
    kind, condition, weatherCode, source, sourceLabel, stampLabel, modelTime, modelLabel,
    checkedAt: now, localTime: localClock(now, location), timeZone: location.timeZone || 'Europe/London',
    wind: courseWind(windSpeed, windFromDeg, location.northBearingDeg),
    windSpeed, windGust, windFromDeg, windFromCompass: compass(windFromDeg),
    rainMmH, recentRainMm, temperatureC, isDay, cloud, rain, wetness, snow,
    fog: kind === 'fog' ? 0.84 : 0, thunder: kind === 'storm',
  })
}

function decode(payload){
  const c = payload?.current
  const u = payload?.current_units
  if (!c || u?.time !== 'unixtime' || u.wind_speed_10m !== 'm/s' ||
      u.rain !== 'mm' || u.showers !== 'mm' || u.precipitation !== 'mm') {
    throw new Error('Incomplete weather values or units')
  }
  const required = ['time', 'interval', 'temperature_2m', 'weather_code', 'cloud_cover', 'precipitation',
    'wind_speed_10m', 'wind_direction_10m', 'is_day']
  if (required.some(key => !Number.isFinite(c[key])) || c.interval <= 0 ||
      c.wind_speed_10m < 0 || c.wind_direction_10m < 0 || c.wind_direction_10m > 360 ||
      ![0, 1].includes(c.is_day)) throw new Error('Invalid current weather')
  const modelTime = c.time * 1000
  const snowing = codeDetails.get(c.weather_code)?.[1] === 'snow'
  const knownLiquid = Number.isFinite(c.rain) && Number.isFinite(c.showers)
  const intervalMm = knownLiquid ? Math.max(0, c.rain) + Math.max(0, c.showers) : (snowing ? 0 : c.precipitation)
  return {
    modelTime,
    weatherCode: c.weather_code, temperatureC: c.temperature_2m, isDay: Boolean(c.is_day),
    cloud: clamp(c.cloud_cover / 100),
    rainMmH: Math.max(0, intervalMm) * 3600 / c.interval,
    snowfallEquivalent: Math.max(0, c.precipitation - intervalMm) * 3600 / c.interval,
    windSpeed: c.wind_speed_10m, windGust: Number.isFinite(c.wind_gusts_10m) ? Math.max(c.wind_speed_10m, c.wind_gusts_10m) : c.wind_speed_10m,
    windFromDeg: c.wind_direction_10m % 360, recentRainMm: recentLiquid(payload.hourly, modelTime),
  }
}

export function previewWeather(location, mode='dry', now=Date.now()){
  validLocation(location)
  const wet = mode === 'rain', breezy = mode === 'breeze'
  return snapshot({
    modelTime: null, weatherCode: wet ? 63 : 1, temperatureC: wet ? 11 : 17,
    isDay: true, cloud: wet ? 0.96 : 0.21, rainMmH: wet ? 2.6 : 0,
    recentRainMm: wet ? 3.4 : 0, snowfallEquivalent: 0,
    windSpeed: breezy ? 6.2 : wet ? 4.8 : 2.5, windGust: breezy ? 8.4 : wet ? 7.1 : 3.5, windFromDeg: breezy ? 58 : 245,
  }, location, mode === 'fallback' ? 'fallback' : 'preset', now)
}

async function fetchCurrent(location, opts){
  const now = opts.now ?? Date.now()
  const mode = opts.mode ?? 'live'
  if (mode !== 'live') return previewWeather(location, mode, now)
  const key = [cacheVersion, location.latitude.toFixed(4), location.longitude.toFixed(4)].join(':')
  const storage = opts.storage === undefined ? storageForBrowser() : opts.storage
  const cached = readCache(storage, key)
  let prior = null
  if (cached) {
    try { prior = decode(cached.payload) } catch {}
  }
  if (!opts.force && validTimestamp(prior?.modelTime, now, currentLimit) &&
      validTimestamp(cached?.fetchedAt, now, reuseFor)) return snapshot(prior, location, 'cache', now)

  const controller = new AbortController()
  let timer
  try {
    const request = async () => {
      const response = await (opts.fetchFn ?? globalThis.fetch)(weatherRequestURL(location), {
        signal: controller.signal, credentials: 'omit', cache: 'no-store',
      })
      if (!response.ok) throw new Error('Weather service returned '+response.status)
      const payload = await response.json()
      const observation = decode(payload)
      if (!validTimestamp(observation.modelTime, now, currentLimit)) throw new Error('Weather model time is outside the current window')
      return {observation, payload}
    }
    // A hung JSON body counts towards the same deadline as the HTTP request.
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error('Weather lookup timed out'))
      }, opts.timeoutMs ?? 6000)
    })
    const {observation, payload} = await Promise.race([request(), deadline])
    writeCache(storage, key, {fetchedAt: now, payload})
    return snapshot(observation, location, 'live', now)
  } catch {
    if (validTimestamp(prior?.modelTime, now, cacheLimit)) return snapshot(prior, location, 'cache', now)
    return previewWeather(location, 'fallback', now)
  } finally {
    clearTimeout(timer)
  }
}

export function getCourseWeather(location, options={}){
  validLocation(location)
  return fetchCurrent(location, options)
}
