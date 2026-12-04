// Spectator rounds have their own clock and audio. The player's stroke and career
// controllers are never called by this module.
import {buildRivalReplay, sampleRivalReplay} from '../../rivals/replay.mjs'

export function createCupPlayback({canvas, controls, getRenderer, freezePlayer, audio, isMuted, showTrail}) {
  let match = null
  let session = null
  let selection = 0
  const witnessedStrokes = new Set()
  const now = () => performance.now() / 1000

  function setMatch(newMatch) {
    if (session) exit()
    match = newMatch
    witnessedStrokes.clear()
    controls.setMatch(match)
  }

  function present(phase, detail) {
    if (!session || (session.phase === phase && session.detail === detail)) return
    session.phase = phase
    session.detail = detail
    canvas.dataset.replayPhase = phase
    controls.show({rivalId:session.rivalId, shotIndex:session.shotIndex, phase, detail})
  }

  async function watch(rivalId, shotIndex, source, playThrough = false) {
    if (!match) return
    const card = match.competitors.find(player => player.id === rivalId)
    if (!card?.shots[shotIndex]) return
    let replay
    try {
      replay = buildRivalReplay(match, rivalId, shotIndex)
    } catch (error) {
      // Keep an explanatory status and an exit even for an incompatible older scorecard.
      prepare(rivalId, shotIndex, source, playThrough)
      present('error', error.message)
      return
    }
    prepare(rivalId, shotIndex, source, playThrough)
    const token = selection
    const renderer = getRenderer()
    try {
      if (!renderer?.prepareRival || !(await renderer.prepareRival(rivalId, replay.clubName))) {
        if (token === selection) present('error','The golfer could not be loaded.')
        return
      }
      if (token !== selection) return
      renderer.resetCamera?.()
      session.replay = replay
      session.lastTime = now()
      audio.setWeather(replay.weather)
      audio.setHeading(replay.aim)
      audio.setPaused(document.hidden)
      present('address')
    } catch (error) {
      if (token === selection) present('error', error.message)
    }
  }

  function prepare(rivalId, shotIndex, source, playThrough) {
    const restore = session ? session.restore : freezePlayer(source)
    selection++
    session = {restore, rivalId, shotIndex, playThrough, elapsed:0, lastTime:now(), phase:null, detail:null, replay:null, shownClock:null, sawStrike:false, sawLanding:false}
    canvas.dataset.replayRival = rivalId
    canvas.dataset.replayStroke = String(shotIndex + 1)
    document.body.classList.add('is-rival-replay')
    audio.reset()
    audio.setMuted(isMuted())
    if (!isMuted()) audio.unlock()
    audio.setPaused(true)
    present('loading')
  }

  function exit() {
    if (!session) return
    const restore = session.restore
    session = null
    selection++
    audio.reset()
    audio.setPaused(true)
    const renderer = getRenderer()
    renderer?.prepareRival?.(null)
    renderer?.resetCamera?.()
    delete canvas.dataset.replayRival
    delete canvas.dataset.replayStroke
    delete canvas.dataset.replayPhase
    document.body.classList.remove('is-rival-replay')
    restore()
    controls.hide()
  }

  function step(delta) {
    if (!session || !Number.isInteger(delta)) return
    const index = session.shotIndex + delta
    const card = match?.competitors.find(c => c.id === session.rivalId)
    if (card?.shots[index]) void watch(session.rivalId, index, null, session.playThrough)
  }

  function draw(time) {
    if (!session?.replay || document.hidden) return
    const replay = session.replay
    session.elapsed = Math.min(replay.duration, session.elapsed + Math.max(0, time - session.lastTime))
    session.lastTime = time
    const sample = sampleRivalReplay(replay, session.elapsed)
    const state = {
      ...sample, view:'3d', rival:{id:replay.playerId}, shot:replay.shot,
      time:time, aim:replay.aim, aimPoint:replay.record.target, address:replay.address,
      club:replay.clubName, range:replay.club.range, stroke:replay.strokeNumber,
      weather:replay.weather, showTrail:showTrail(), showAim:false, hideGolfer:false,
      inMotion:sample.clock>=0, celebrate:null, power:replay.record.power
    }
    const renderer = getRenderer()
    renderer?.(state)
    // Accept contact only across adjacent displayed frames. Jumping straight to the
    // endpoint or loading another card cannot make a "witnessed" spectator reaction.
    const before = session.shownClock
    session.shownClock = sample.clock
    if (renderer && before !== null && sample.clock-before <= .25) {
      if (before<0 && sample.clock>=0) session.sawStrike=true
      const landing = replay.shot.firstLanding?.time
      if (session.sawStrike && before<landing && landing<=sample.clock) session.sawLanding=true
    }
    if (sample.phase !== 'done') audio.update(replay.shot, sample.clock, 1)
    present(sample.phase)
    if (renderer && session.sawLanding && (sample.phase==='settle' || sample.done)) {
      const key = replay.playerId+':'+replay.strokeIndex
      if (!witnessedStrokes.has(key)) {
        witnessedStrokes.add(key)
        if (typeof canvas.dispatchEvent==='function') {
          canvas.dispatchEvent(new CustomEvent('ppg:ash-career',{bubbles:true,detail:{
            kind:'career.rivalRest',rivalId:replay.playerId,rivalStroke:replay.strokeNumber,
            startLie:replay.record.startLie,club:replay.clubName,shot:replay.shot,witnessed:true,replay:true
          }}))
        }
      }
    }
    if (sample.done && session.playThrough && replay.strokeIndex + 1 < replay.strokeCount) step(1)
  }

  function visibility() {
    if (!session) return
    session.lastTime = now()
    audio.setPaused(document.hidden || !session.replay)
  }
  return {get active(){return !!session}, watch, step, exit, setMatch, draw, visibility}
}
