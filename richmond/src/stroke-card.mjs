const shortNames = {topspin:'Topspin', backspin:'Backspin', 'super-backspin':'Super backspin'}

export function strokeCardEntry(number, shot) {
 const penalty = shot.status === 'Penalty'
 const landing = penalty ? (shot.penaltyReason || 'Penalty') + ' · +1 penalty stroke'
  : shot.status === 'Holed' ? 'In the cup' : shot.lie
 const detail = [shortNames[shot.spin], landing].filter(Boolean).join(' · ')
 const distance = Math.hypot(shot.end.x - shot.from.x, shot.end.z - shot.from.z)
 return {number, club:shot.club, detail, metres:distance, penalty}
}

export function renderStrokeEntry(list, emptyMessage, number, shot) {
 const entry = strokeCardEntry(number, shot)
 const row = document.createElement('li'), ordinal = document.createElement('b')
 const name = document.createElement('span'), detail = document.createElement('small')
 const distance = document.createElement('em')
 ordinal.textContent = String(entry.number)
 name.append(entry.club)
 detail.textContent = entry.detail
 name.append(detail)
 distance.textContent = entry.metres.toFixed(entry.metres < 10 ? 1 : 0) + ' m'
 row.append(ordinal, name, distance)
 list.append(row)
 emptyMessage.hidden = true
}
