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
// What most recent days have at each time: at least three in five of the full ones of the last two weeks.
function recent(day, slotsOf) {
  const days = Array.from({ length: 14 }, (_, i) => slotsOf(day - i - 1)).filter(slots => !slots.includes(EMPTY))
  if (days.length < 4) return null
  return Array.from({ length: SLOTS }, (_, i) => [...new Set(days.map(slots => slots[i]))].find(letter => days.filter(slots => slots[i] === letter).length >= .6 * days.length) ?? EMPTY).join('')
}
// Blocks to confirm one by one: what this weekday or most recent days have where the day is still open. The longest ones, in the order of the day.
function suggest(day, slotsOf, until, usable) {
  const source = usual(day, slotsOf) ?? recent(day, slotsOf), slots = slotsOf(day), found = []
  if (!source) return found
  for (let i = 0; i < until; i++) {
    if (slots[i] !== EMPTY || source[i] === EMPTY || !usable(source[i])) continue
    const last = found.at(-1)
    if (last?.to === i && last.letter === source[i]) last.to++; else found.push({ letter: source[i], from: i, to: i + 1 })
  }
  return found.sort((a, b) => b.to - b.from - a.to + a.from).slice(0, 5).sort((a, b) => a.from - b.from)
}
// The activities that were entered most often in the four weeks before this day, counted in blocks and not in hours.
// The day itself does not count, so the order stays the same while it is filled in. `first` comes when there are too few.
function often(day, slotsOf, usable, first, count = 8) {
  const blocks = new Map()
  for (let back = 1; back <= 28; back++) { const slots = slotsOf(day - back); for (let i = 0; i < SLOTS; i++) if (slots[i] !== slots[i - 1] && slots[i] !== EMPTY) blocks.set(slots[i], (blocks.get(slots[i]) ?? 0) + 1) }
  return [...new Set([...[...blocks].sort((a, b) => b[1] - a[1]).map(([letter]) => letter), ...first])].filter(usable).slice(0, count)
}
// Fills the open times of `slots` before the time `until` with what `source` has there. `usable` leaves out deleted activities.
const fill = (slots, source, until, usable) => [...slots].map((c, i) => c === EMPTY && i < until && source[i] !== EMPTY && usable(source[i]) ? source[i] : c).join('')
// Blocks such as Sleep from 23:00 to 07:00. One that ends earlier than it starts covers both ends of the day.
function blocks(list) {
  const day = Array(SLOTS).fill(EMPTY)
  for (const { letter, from, to } of list) for (let i = from; i !== to; i = (i + 1) % SLOTS) if (day[i] === EMPTY) day[i] = letter
  return day.join('')
}
return { read, usual, suggest, often, fill, blocks }
})()
