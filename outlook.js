// Early warnings, a person's own usual, and how long a weak spell takes to pass. Everything is measured against
// that person's earlier days, and each warning says how often it was right before.
window.lifeOutlook = (() => {
'use strict'
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const one = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const median = list => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null }
const HEAVY = 50 // hours of work a week, from which it can count as heavy at all
const PAST = 5   // a warning reports its record once it has come up this often

// Averages over a stretch of days, with running sums so that ten years stay quick.
function averages(rows, value) {
  const sums = [0], counts = [0], first = rows[0]?.day ?? 0, last = rows.at(-1)?.day ?? -1, byDay = new Map(rows.map(row => [row.day, value(row)]))
  for (let day = first; day <= last; day++) { const v = byDay.get(day); sums.push(sums.at(-1) + (Number.isFinite(v) ? v : 0)); counts.push(counts.at(-1) + (Number.isFinite(v) ? 1 : 0)) }
  const at = day => Math.max(0, Math.min(sums.length - 1, day - first + 1))
  // Both days included. null when less than `share` of the days are known.
  return (from, to, share = .5) => { const n = counts[at(to)] - counts[at(from - 1)]; return n && n >= (to - from + 1) * share ? (sums[at(to)] - sums[at(from - 1)]) / n : null }
}

// key, name, does it hold on this day, what to do
function signs(facts, read) {
  const sleep = facts.sleepGoal(), work = facts.goal('workCreation')
  return [
    ['sleep', 'Three short nights in a row', day => [0, 1, 2].every(i => { const h = read.sleep(day - i, day - i, 1); return h !== null && h < sleep - .5 }), 'Go to bed an hour earlier tonight.'],
    ['load', 'Two heavy weeks of work', day => [0, 7].every(i => (read.work(day - i - 6, day - i) ?? 0) * 7 > Math.max(HEAVY, (work ?? 0) * 1.2)), 'Plan one evening or one day without work this week.'],
    ['rating', 'Your rating is falling', day => { const now = read.rating(day - 6, day), before = read.rating(day - 34, day - 7); return now !== null && before !== null && before - now >= 10 }, 'Look at Do less, and leave out the first thing on it for a week.'],
    ['sport', 'Ten days without sport', day => read.sport(day - 9, day, .7) === 0, 'A walk of 30 minutes today is enough to start again.'],
    ['screens', 'Much more screen time than usual', day => { const now = read.screens(day - 6, day), usual = read.screens(day - 96, day - 7); return now !== null && usual !== null && now >= usual + 1 && now >= usual * 1.4 }, 'Choose one evening without screens.']
  ]
}
// How often the seven days after a sign were weaker than usual, against how often that happens anyway.
// A sign that stays for days counts once, on its first day.
function record(rows, read, holds, end) {
  let hits = 0, cases = 0, weak = 0, all = 0, was = false
  for (let day = rows[0].day + 96; day <= end - 7; day++) {
    const usual = read.rating(day - 89, day), after = read.rating(day + 1, day + 7), now = holds(day)
    if (usual !== null && after !== null) {
      const worse = after < usual - 3
      all++; if (worse) weak++
      if (now && !was) { cases++; if (worse) hits++ }
    }
    was = now
  }
  return { hits, cases, base: all ? weak / all : 0 }
}
// Weak spells: the 7-day average falls 8 points below the usual of 90 days. They end when it is back at the usual.
function spells(rows, read, end) {
  const found = []; let since = null
  for (let day = rows[0].day + 90; day <= end; day++) {
    const now = read.rating(day - 6, day), usual = read.rating(day - 89, day)
    if (now === null || usual === null) continue
    if (since === null && now < usual - 8) since = day
    else if (since !== null && now >= usual) { found.push(day - since); since = null }
  }
  return { found, since }
}
// The four weeks before a lasting rise (28 days, at least 8 points better than the 28 before) against all days.
function beforeRises(rows, read, end, habits) {
  const starts = []
  for (let day = rows[0].day + 84; day <= end - 27; day++) {
    const now = read.rating(day, day + 27, .7), before = read.rating(day - 28, day - 1, .7)
    if (now !== null && before !== null && now - before >= 8) { starts.push(day); day += 55 }   // the next one is another rise
  }
  if (starts.length < 3) return { count: starts.length, habits: [] }
  return { count: starts.length, habits: habits.map(([name, key]) => {
    const differences = starts.map(day => { const near = read[key](day - 14, day - 1), usual = read[key](day - 84, day - 15); return near === null || usual === null ? null : near - usual }).filter(Number.isFinite)
    return { name, value: mean(differences) ?? 0, same: Math.max(differences.filter(d => d > 0).length, differences.filter(d => d < 0).length), of: differences.length }
  }).filter(h => Math.abs(h.value) >= .2 && h.of >= 3 && h.same / h.of >= .7).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 3) }
}
// Does one hour more over 1, 3 or 7 days go with more work the day after? Shown only when the link is clear.
function leads(rows, read, habits) {
  const span = [1, 3, 7], days = rows.map(row => { const d = new Date(row.day * 864e5); return { day: row.day, row, period: d.getUTCFullYear() + '-' + Math.floor(d.getUTCMonth() / 3) + ([0, 6].includes(d.getUTCDay()) ? 'w' : '') } })
  return habits.map(([name, key]) => ({ name, cells: span.map(n => {
    const [found] = window.lifeDrivers.find(days, [{ name, value: d => read[key](d.day - n, d.day - 1, .7) ?? NaN }], d => d.row.productive)
    return found?.difference ?? found ?? null
  }) })).filter(row => row.cells.some(value => value !== null))
}

function render(facts, end) {
  const el = id => document.getElementById(id), rows = facts.rows(end)
  el('outlook').hidden = rows.length < 28
  if (rows.length < 28) return
  const read = Object.fromEntries(['rating', 'sleep', 'work', 'sport', 'screens', 'family', 'learning', 'reading'].map(key => [key, averages(rows, row => row[key])]))
  const last = rows.at(-1).day
  const now = signs(facts, read).filter(([, , holds]) => holds(last)).map(([key, name, holds, step]) => ({ key, name, step, ...record(rows, read, holds, last) }))
  el('warnings').innerHTML = now.length ? now.map(w => `<li><b>${w.name}</b><span>${w.step}</span><small>${w.cases >= PAST ? `Before, a weaker week followed ${w.hits} of ${w.cases} times. Without a sign it is ${Math.round(100 * w.base)}% of weeks.` : 'Too new to say how often it is right.'}</small></li>`).join('') : '<li class="calm"><b>No warning now</b><span>Sleep, work, sport, screens and rating are as usual for you.</span></li>'
  const spans = [7, 30, 90, 365], measures = [['Daily rating', 'rating', '%'], ['Sleep', 'sleep', ' h'], ['Work / Creation', 'work', ' h'], ['Sport', 'sport', ' h'], ['Screens + gaming', 'screens', ' h']]
  el('benchmarks').innerHTML = `<thead><tr><th>A day, on average</th>${spans.map(n => `<th>${n} days</th>`).join('')}</tr></thead><tbody>${measures.map(([name, key, unit]) => `<tr><th scope="row">${name}</th>${spans.map((n, i) => { const value = read[key](last - n + 1, last); return `<td>${value === null || n > last - rows[0].day + 7 ? '–' : i ? one(value) + unit : `<b>${one(value) + unit}</b>`}</td>` }).join('')}</tr>`).join('')}</tbody>`
  const { found, since } = spells(rows, read, last), usual = median(found)
  const habits = [['Sleep', 'sleep'], ['Sport', 'sport'], ['Reading', 'reading'], ['Learning', 'learning'], ['Family', 'family'], ['Screens + gaming', 'screens']], rises = beforeRises(rows, read, last, habits)
  const facts2 = []
  if (found.length >= 2) facts2.push(['Getting back', `After a weak spell you were back at your usual level in ${usual} days (middle of ${found.length} spells).${since === null ? '' : ` The current one began ${last - since} days ago.`}`])
  if (rises.habits.length) facts2.push(['Before lasting rises', `${rises.habits.map(h => `${h.name} ${h.value > 0 ? '+' : '−'}${one(Math.abs(h.value))} h a day`).join(', ')} in the two weeks before (${rises.count} rises).`])
  el('outlookFacts').innerHTML = facts2.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join('')
  const table = leads(rows, read, habits)
  el('leads').hidden = !table.length
  if (table.length) el('leads').innerHTML = `<thead><tr><th>More of this before</th>${[1, 3, 7].map(n => `<th>${n === 1 ? 'the day before' : n + ' days before'}</th>`).join('')}</tr></thead><tbody>${table.map(({ name, cells }) => `<tr><th scope="row">${name}</th>${cells.map(value => `<td>${value === null ? '–' : (value > 0 ? '+' : '−') + one(Math.abs(value)) + ' h'}</td>`).join('')}</tr>`).join('')}</tbody><caption>Productive hours the next day, on days with much against little of it. A line means no clear link.</caption>`
}
return { averages, signs, record, spells, beforeRises, render }
})()
