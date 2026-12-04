import { rankMatch } from '../../rivals/match.mjs'

const portraits = {
  clementine: new URL('../../rivals/portraits/clementine.webp', import.meta.url),
  kush: new URL('../../rivals/portraits/kush.webp', import.meta.url),
  haze: new URL('../../rivals/portraits/haze.webp', import.meta.url),
  player: new URL('../assets/boofio-portrait.png', import.meta.url),
}

// Rivals play the locked course weather off the main rendering thread.
export function cupCard(status, board, onMatch = () => {}) {
  let worker = null
  let match = null
  let player = null
  let active = false
  let announced = false

  function show() {
    if (!active || !match || !player) return
    const heading = document.createElement('strong')
    heading.textContent = 'Sativa Cup'
    board.replaceChildren(heading)
    const standings = rankMatch(match, player)
    for (const entry of standings) {
      const row = document.createElement('div')
      if (entry.id === 'player') row.className = 'your-place'
      const label = document.createElement('span')
      label.className = 'cup-rank'
      const rank = document.createElement('span')
      rank.className = 'cup-place'
      rank.textContent = entry.place ?? '–'
      const portrait = document.createElement('img')
      portrait.src = portraits[entry.id]
      portrait.alt = ''
      portrait.width = 28
      portrait.height = 28
      label.append(rank, portrait, document.createTextNode(entry.name))
      const count = document.createElement('b')
      count.textContent = entry.holed ? String(entry.strokes) : 'DNF'
      row.append(label, count)
      board.append(row)
    }
    board.hidden = false
    status.textContent = 'Results are on your scorecard.'
    if (!announced) {
      announced = true
      if (!document.hidden && !board.closest('[hidden]')) {
        board.dispatchEvent(new CustomEvent('ppg:ash-career',{bubbles:true,detail:{kind:'cup.result',standings}}))
      }
    }
  }

  function clearWorker() {
    const previous = worker
    worker = null
    previous?.terminate()
  }

  return {
    reset(enabled) {
      active = enabled
      announced = false
      clearWorker()
      match = null
      onMatch(null)
      player = null
      board.hidden = true
      board.replaceChildren()
      status.textContent = active
        ? 'Clementine, Kush and Haze will play this weather snapshot.'
        : 'One hole against Clementine, Kush and Haze.'
    },
    start(weather, seed, putting) {
      if (!active) return
      clearWorker()
      match = null
      try {
        const current = new Worker(new URL('../../rivals/match-worker.mjs', import.meta.url), {type: 'module'})
        worker = current
        current.onmessage = ({data}) => {
          if (worker !== current || data.id !== seed) return
          clearWorker()
          if (data.error) {
            status.textContent = 'Rival scorecards could not load.'
            return
          }
          match = data.match
          onMatch(match)
          status.textContent = 'Three rival scorecards are ready. Hole out to see the standings.'
          show()
        }
        current.onerror = () => {
          if (worker !== current) return
          clearWorker()
          status.textContent = 'Rival scorecards could not load.'
        }
        current.postMessage({id: seed, seed, weather, putting})
      } catch {
        clearWorker()
        status.textContent = 'Rival scorecards unavailable on this browser.'
      }
    },
    finish(strokes) {
      player = {name: 'Boofio', strokes, holed: true}
      show()
    },
  }
}
