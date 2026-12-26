// The morning and the night routine: what belongs to each, with points, and what was done on a day. What is ticked adds up
// to the M.R. and N.R. points of that day (app-discipline.js). Points can still be typed in, so a day needs no items.
window.lifeRoutines = (() => {
'use strict'
const MAX = 15, LIMIT = 1000
const kinds = { morning: { short: 'M.R.', name: 'Morning routine', at: 0 }, night: { short: 'N.R.', name: 'Night routine', at: 2 } }   // at: the place in a day's discipline values
const validPoints = points => typeof points === 'number' && Number.isFinite(points) && Math.abs(points) <= LIMIT
function read(saved) {
  const seen = new Set()
  return Object.fromEntries(Object.keys(kinds).map(kind => [kind, (Array.isArray(saved?.[kind]) ? saved[kind] : []).filter(item => {
    const good = typeof item?.id === 'string' && /^\w{1,20}$/.test(item.id) && !seen.has(item.id) && typeof item.name === 'string' && item.name.trim() && validPoints(item.points)
    if (good) seen.add(item.id)
    return good
  }).slice(0, MAX).map(({ id, name, points }) => ({ id, name: name.trim().slice(0, 60), points }))]))
}
// day -> { id of an item: true }
function readDone(saved, first, last) {
  const done = {}
  for (const [key, ticked] of Object.entries(saved ?? {})) {
    const day = Number(key), ids = Object.keys(ticked ?? {}).filter(id => /^\w{1,20}$/.test(id) && ticked[id] === true)
    if (Number.isInteger(day) && String(day) === key && day >= first && day <= last && ids.length) done[key] = Object.fromEntries(ids.map(id => [id, true]))
  }
  return done
}
// The points of what was done, or null when nothing is ticked.
function sum(items, ticked = {}) {
  const done = items.filter(item => ticked[item.id])
  return done.length ? Math.round(1000 * done.reduce((total, item) => total + item.points, 0)) / 1000 : null
}
const add = (parent, tag, properties) => { const node = Object.assign(document.createElement(tag), properties); parent.append(node); return node }
const signed = points => (points > 0 ? '+' : points < 0 ? '−' : '') + Math.abs(points)
// One button per item. data-routine says which: kind, day, item.
function buttons(kind, day, items, ticked = {}) {
  const box = document.createElement('div')
  box.className = 'routine-items'
  for (const item of items) {
    const button = add(box, 'button', { type: 'button', className: 'routine-item' })
    button.dataset.routine = [kind, day, item.id].join(',')
    button.setAttribute('aria-pressed', ticked[item.id] === true)
    add(button, 'span', { textContent: item.name, translate: false }); add(button, 'small', { textContent: signed(item.points) })
  }
  return box
}
// The list of a routine, to change it. change(items) is called with the new list; a half-filled row is left alone.
function editor(box, items, change) {
  const list = document.createElement('div'), row = (item = {}) => {
    const line = add(list, 'div', { className: 'routine-row' })
    line.dataset.id = item.id ?? 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    const name = add(line, 'input', { type: 'text', maxLength: 60, value: item.name ?? '', ariaLabel: 'What belongs to it' })
    add(line, 'input', { type: 'number', step: 'any', min: -LIMIT, max: LIMIT, value: item.points ?? '', ariaLabel: 'Points' })
    add(line, 'button', { type: 'button', className: 'btn', textContent: '×', ariaLabel: 'Remove', onclick: () => { line.remove(); save() } })
    return name
  }
  const save = () => change(read({ morning: [...list.children].map(line => ({ id: line.dataset.id, name: line.children[0].value, points: line.children[1].valueAsNumber })) }).morning)
  list.onchange = save
  list.onkeydown = event => { if (event.key === 'Enter' && event.target.matches('input')) { event.preventDefault(); save(); if (event.target.type === 'number' && list.children.length < MAX) row().focus() } }
  items.forEach(row)
  if (!items.length) row()
  box.replaceChildren(list)
  add(box, 'button', { type: 'button', className: 'btn', textContent: '+ Item', onclick: () => { if (list.children.length < MAX) row().focus() } })
}
return { kinds, read, readDone, sum, buttons, editor }
})()
