// What a person thought a week of theirs looks like, against the last seven days they logged in full.
// The guess comes from the 168-hour calculator (tools.js), which leaves it in this browser until the app opens.
window.lifeGuess = (() => {
'use strict'
const KEY = 'lifealpha-guess', NEEDED = 7, FRESH = 30 * 864e5
// field of the calculator -> name, its activities, and how many of it make a week
const parts = {
  sleep: ['Sleep', ['3.01'], 7, 14], work: ['Work', ['1.03', '1.06'], 1, 120], commute: ['Commute', ['4.03'], 1, 60], home: ['Errands', ['4.02'], 1, 100],
  people: ['Family + friends', ['2.01', '2.02', '2.06'], 1, 100], screens: ['Screens + gaming', ['2.04', '2.05'], 7, 18], sport: ['Sport', ['1.04'], 1, 60]
}
function read(saved) {
  if (!saved || typeof saved !== 'object' || !Number.isFinite(saved.at)) return null
  const guess = { at: saved.at }
  for (const [key, [, , , most]] of Object.entries(parts)) { if (!Number.isFinite(saved[key]) || saved[key] < 0 || saved[key] > most) return null; guess[key] = saved[key] }
  return guess
}
// The guess waiting in this browser, once.
function take(now = Date.now()) {
  try {
    const waiting = localStorage.getItem(KEY); if (!waiting) return null
    localStorage.removeItem(KEY)
    const guess = read(JSON.parse(waiting)); return guess && Math.abs(now - guess.at) < FRESH ? guess : null
  } catch { return null }
}
function compare(facts, guess) {
  const rows = facts.rows().slice(-NEEDED)
  if (rows.length < NEEDED) return { days: rows.length, list: [] }
  const list = Object.entries(parts).map(([key, [name, codes, times]]) => ({ name, guessed: guess[key] * times, logged: rows.reduce((sum, row) => sum + codes.reduce((n, code) => n + (row.h[code] ?? 0), 0), 0) }))
  return { days: NEEDED, from: rows[0].day, to: rows.at(-1).day, list: list.sort((a, b) => Math.abs(b.logged - b.guessed) - Math.abs(a.logged - a.guessed)) }
}
function render(facts, guess, forget) {
  const el = id => document.getElementById(id), one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
  el('guessBlock').hidden = !guess; if (!guess) return
  const { days, from, to, list } = compare(facts, guess), far = list[0], most = Math.max(1, ...list.flatMap(item => [item.guessed, item.logged]))
  el('guessDates').textContent = days < NEEDED ? '' : `${facts.fmt(from)} – ${facts.fmt(to)}`
  const wait = `<div class="guess-wait"><i style="width:${100 * days / NEEDED}%"></i></div><p class="small">${days} of ${NEEDED} full days. After that you see how close your guess was.</p>`
  const off = far && Math.abs(far.logged - far.guessed)
  el('guessBody').innerHTML = days < NEEDED ? wait : `<p class="guess-far">${off < 1 ? 'You know your week: nothing is an hour off.' : `<span>${far.name}</span> <b>${far.logged > far.guessed ? '+' : '−'}${one(off)} h</b> <small>${far.logged > far.guessed ? 'more than you thought' : 'less than you thought'}</small>`}</p>
    <div class="guess-rows">${list.map(({ name, guessed, logged }) => `<div><b>${name}</b><div><span><i class="guessed" style="width:${100 * guessed / most}%"></i></span><small>${one(guessed)} h</small><span><i style="width:${100 * logged / most}%"></i></span><small>${one(logged)} h</small></div></div>`).join('')}</div>
    <p class="guess-key"><span><i class="guessed"></i>Your guess for a week</span><span><i></i>Your last 7 full days</span></p>`
  el('guessForget').onclick = forget
}
return { KEY, read, take, compare, render }
})()
