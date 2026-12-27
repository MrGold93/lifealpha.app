// What LifeAlpha costs to run, estimated from the number of active people. Used by admin.html only.
// The assumptions and prices are those of docs/handbook.md, "What it costs". The real numbers are in the Firebase console.
window.lifeCosts = (() => {
'use strict'
const DAY = 864e5
const PERSON = { reads: 25, writes: 22, megabytes: .6 }                    // an active person on one day, and one account
const FREE = { reads: 50000, writes: 20000, megabytes: 1024 }              // a day, a day, in all
const PRICE = { reads: .03 / 1e5, writes: .09 / 1e5, megabytes: .15 / 1024 }   // USD for one read, one write, one megabyte a month

// people: active on the same day · accounts: all. Returns the use, the share of the free limit and the cost of a month in USD.
function estimate(people, accounts) {
  const use = { reads: people * PERSON.reads, writes: people * PERSON.writes, megabytes: accounts * PERSON.megabytes }
  const parts = Object.keys(use).map(key => ({ key, use: use[key], share: use[key] / FREE[key], cost: Math.max(0, use[key] - FREE[key]) * PRICE[key] * (key === 'megabytes' ? 1 : 30) }))
  return { parts, cost: parts.reduce((sum, part) => sum + part.cost, 0) }
}
// The number of people a day from which the first free limit is passed.
const freeUpTo = Math.floor(Math.min(FREE.reads / PERSON.reads, FREE.writes / PERSON.writes))

function show(users, now = Date.now()) {
  const active = days => users.filter(user => now - Date.parse(user.lastActive) < days * DAY).length
  const week = active(7), { parts, cost } = estimate(week, users.length), whole = n => Math.round(n).toLocaleString('en-GB'), usd = n => n ? n.toFixed(n < .1 ? 3 : 2) + ' USD' : '0 USD'
  const names = { reads: ['Reads a day', n => whole(n)], writes: ['Writes a day', n => whole(n)], megabytes: ['Storage', n => whole(n) + ' MB'] }
  const row = (name, value, share) => {
    const line = document.createElement('div'), label = document.createElement('span'), number = document.createElement('b')
    line.className = 'use-row'; label.textContent = name; number.textContent = value; line.append(label, number)
    if (share !== undefined) { const track = document.createElement('u'), bar = document.createElement('i'); bar.style.width = 100 * Math.min(1, share) + '%'; track.append(bar); line.append(track) }
    return line
  }
  document.getElementById('useCosts').replaceChildren(row('Active in the last 24 hours', active(1)), row('Active in the last 7 days', week),
    row('Cost of a month', usd(cost)), row('Cost of a month per active person', week ? usd(cost / week) : '–'),
    ...parts.map(({ key, use, share }) => row(names[key][0], `${names[key][1](use)} · ${share < .01 && share ? 'under 1' : Math.round(100 * share)}% of the free limit`, share)),
    row('Free up to', `${whole(freeUpTo)} active people a day`))
}
return { estimate, freeUpTo, show }
})()
