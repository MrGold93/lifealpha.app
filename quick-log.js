// Faster ways to fill a day: the usual weekday, saved templates, and a few blocks from one time to another.
// They only fill open times, never the future, and every fill can be undone.
window.lifeQuickLog = (() => {
'use strict'
const EMPTY = '-', SLOTS = 48
// A template keeps activity codes instead of letters, so it stays right when activities are added on another device.
const read = saved => (Array.isArray(saved) ? saved : []).filter(t => t && typeof t.name === 'string' && t.name.trim() && Array.isArray(t.codes) && t.codes.length === SLOTS && t.codes.every(code => typeof code === 'string' && code.length <= 5)).slice(0, 20).map(t => ({ name: t.name.trim().slice(0, 40), codes: t.codes }))
// What this person usually does at each time on this weekday: at least half of the last eight such days.
function usual(day, slotsOf) {
  const days = []
  for (let back = 7; back <= 112 && days.length < 8; back += 7) { const slots = slotsOf(day - back); if (!slots.includes(EMPTY)) days.push(slots) }
  if (days.length < 3) return null
  return Array.from({ length: SLOTS }, (_, i) => {
    const counts = new Map()
    for (const slots of days) counts.set(slots[i], (counts.get(slots[i]) ?? 0) + 1)
    const [letter, count] = [...counts].sort((a, b) => b[1] - a[1])[0]
    return count * 2 >= days.length ? letter : EMPTY
  }).join('')
}
// Fills the open times of `slots` before the time `until` with what `source` has there. `usable` leaves out deleted activities.
const fill = (slots, source, until, usable) => [...slots].map((c, i) => c === EMPTY && i < until && source[i] !== EMPTY && usable(source[i]) ? source[i] : c).join('')
// Blocks such as Sleep from 23:00 to 07:00. One that ends earlier than it starts covers both ends of the day.
function blocks(list) {
  const day = Array(SLOTS).fill(EMPTY)
  for (const { letter, from, to } of list) for (let i = from; i !== to; i = (i + 1) % SLOTS) if (day[i] === EMPTY) day[i] = letter
  return day.join('')
}
return { read, usual, fill, blocks }
})()
