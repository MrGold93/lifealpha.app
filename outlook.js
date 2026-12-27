// Early warnings as pictures: where sleep, work, sport, screens and rating are now against what is usual for that
// person, how often a warning was right before, and how long a weak spell takes to pass.
window.lifeOutlook = (() => {
'use strict'
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const one = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const median = list => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null }
const HEAVY = 50 // hours of work a week, from which it can count as heavy at all
const PAST = 5   // a warning reports its record once it has come up this often

// The advice of each warning as an experiment of 7 days: what to try, and the measure that tells whether it helped.
const trials = { sleep: ['Go to bed an hour earlier', 'sleep'], load: ['Enough sleep every night', 'rating'], rating: ['A 90-minute block of work first thing in the morning', 'rating'], sport: ['A walk of 30 minutes a day', 'sport'], screens: ['A time limit for my apps', 'screens'] }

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
    ['load', 'Two heavy weeks of work', day => [0, 7].every(i => (read.work(day - i - 6, day - i) ?? 0) * 7 > Math.max(HEAVY, (work ?? 0) * 1.2)), 'Protect your sleep this week, so that you can keep this pace.'],
    ['rating', 'Your rating is falling', day => { const now = read.rating(day - 6, day), before = read.rating(day - 34, day - 7); return now !== null && before !== null && before - now >= 10 }, 'Compare this week with the one before in the review below, and change one thing.'],
    ['sport', 'Ten days without sport', day => read.sport(day - 9, day, .7) === 0, 'A walk of 30 minutes today is enough to start again.'],
    ['screens', 'Much more screen time than usual', day => { const now = read.screens(day - 6, day), usual = read.screens(day - 96, day - 7); return now !== null && usual !== null && now >= usual + 1 && now >= usual * 1.4 }, 'Set a time limit for your apps for the rest of the week.']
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
// One measure as a picture: its 7-day average over the last 90 days, the usual level as a band, and today as a dot.
function trend(values, usual, spread) {
  const known = values.filter(v => v !== null), low = Math.min(...known, usual - spread), high = Math.max(...known, usual + spread), y = v => 4 + 52 * (1 - (v - low) / (high - low || 1)), x = i => 3 + 190 * i / (values.length - 1)
  const points = values.map((v, i) => v === null ? '' : x(i).toFixed(1) + ',' + y(v).toFixed(1)).filter(Boolean), [cx, cy] = points.at(-1).split(',')
  return `<svg viewBox="0 0 200 60" aria-hidden="true"><rect x="0" width="200" y="${y(usual + spread).toFixed(1)}" height="${(y(usual - spread) - y(usual + spread)).toFixed(1)}"/><polyline points="${points.join(' ')}"/><circle cx="${cx}" cy="${cy}" r="4"/></svg>`
}
const icons = { rating: 'M4 17l5-6 4 3 7-8', sleep: 'M19 14a8 8 0 0 1-9-9 8 8 0 1 0 9 9z', load: 'M4 8h16v11H4zM9 8V5h6v3', sport: 'M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10', screens: 'M4 5h16v11H4zM9 20h6' }

const days = n => `${n} ${n === 1 ? 'day' : 'days'}`

// `test`: { running, start(name, measure), show }, so that advice can become an experiment with one tap
function render(facts, end, test) {
  const el = id => document.getElementById(id), rows = facts.rows(end)
  el('outlook').hidden = rows.length < 28
  if (rows.length < 28) return
  const read = Object.fromEntries(['rating', 'sleep', 'work', 'sport', 'screens'].map(key => [key, averages(rows, row => row[key])]))
  const last = rows.at(-1).day, all = signs(facts, read)
  const measures = [['rating', 'rating', 'Daily rating', '%', 1], ['sleep', 'sleep', 'Sleep', ' h', 1], ['load', 'work', 'Work / Creation', ' h', 0], ['sport', 'sport', 'Sport', ' h', 1], ['screens', 'screens', 'Screens + gaming', ' h', -1]]
  const tiles = measures.map(([sign, key, name, unit, better]) => {
    const [, warning, holds, step] = all.find(([id]) => id === sign), past = holds(last) && record(rows, read, holds, last)
    // A sign that has come up often, and was followed by a weak week no more than any other day, is no warning.
    const warns = past && !facts.dayOff(facts.today()) && (past.cases < PAST || past.hits / past.cases > past.base)
    const now = read[key](last - 6, last), usual = read[key](last - 89, last, .2), values = Array.from({ length: 90 }, (_, i) => read[key](last - 95 + i, last - 89 + i))
    if (now === null || usual === null) return ''
    const known = values.filter(v => v !== null), spread = Math.max(Math.sqrt(mean(known.map(v => (v - usual) ** 2))), key === 'rating' ? 3 : .2), change = now - usual, show = n => key === 'rating' ? Math.round(n) + unit : one(n) + unit
    const right = Math.round(10 * (past.hits ?? 0) / (past.cases || 1))
    return `<li class="${warns ? 'warns' : 'calm'}" data-sign="${sign}"><div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[sign]}"/></svg><span>${name}</span><strong>${show(now)}</strong></div>${trend(values, usual, spread)}
      <small data-change="${Math.abs(change) <= spread ? 'same' : better * change > 0 ? 'good' : better * change < 0 ? 'bad' : 'same'}"><i>${change > 0 ? '▲' : '▼'} ${show(Math.abs(change))}</i> <span>Usual</span> ${show(usual)}</small>${warns ? `<b>${warning}</b><p>${step}</p>${test ? `<button type="button" class="btn" data-trial="${sign}">${test.running ? 'See your experiment' : 'Try it for 7 days'}</button>` : ''}${past.cases >= PAST ? `<div class="record"><span>Right before</span><i aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<u${i < right ? ' class="hit"' : ''}></u>`).join('')}</i><span>${past.hits} / ${past.cases}</span></div>` : ''}` : ''}</li>`
  })
  const { found, since } = spells(rows, read, last), usual = median(found)
  if (found.length >= 2) {
    // One picture of what "back" means: the rating leaves its usual level, and the bar below shows how long it stays away.
    tiles.push(`<li class="calm" data-sign="back"><div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12a7 7 0 1 1 2 5M5 18v-4h4"/></svg><span>After a drop</span><strong>${days(usual)}</strong></div>
      <svg viewBox="0 0 200 60" aria-hidden="true"><line class="usual" x2="200" y1="14" y2="14"/><path class="drop" d="M48 14C66 14 72 44 94 44S130 14 152 14z"/><polyline points="0,13 14,15 28,12 48,14"/><path class="low" d="M48 14C66 14 72 44 94 44S130 14 152 14"/><polyline points="152,14 168,12 184,15 200,13"/><circle cx="152" cy="14" r="4"/><path class="span" d="M48 53v6M48 56h104M152 53v6"/></svg>
      <small>${since === null ? 'So long until your rating is back to usual.' : `So long until your rating is back to usual. Now: day ${last - since + 1}.`}</small></li>`)
  }
  el('warnings').innerHTML = tiles.join('')
  el('warnings').onclick = event => {
    const trial = trials[event.target.dataset?.trial]
    if (!trial) return
    if (!test.running) test.start(...trial)
    test.show()
  }
  const count = tiles.filter(tile => tile.startsWith('<li class="warns"')).length
  el('outlookState').className = count ? 'warns' : 'calm'; el('outlookState').textContent = count || '✓'
  el('outlookState').setAttribute('aria-label', count ? 'Warnings: ' + count : 'No warning now')
}
return { averages, trials, signs, record, spells, render }
})()
