// What to do next, as one short list. Every step has to fit into the 168 hours of a week: the time for it comes from screens
// first and then from the rest of the week, never from productive time, sleep, sport or family. The Dashboard shows the first step.
window.lifePlan = (() => {
'use strict'
const WEEK = 168, NEEDED = 7, SPAN = 30   // hours, full days before there is a plan, and how many of them it looks at
const MOST = 3                            // more steps at once compete for the same hours
const HALF_HOUR = 3.5                     // hours a week: half an hour a day, the first step of a large gap
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length
// topic, name, the goals it stands for, hours of a day
const areas = [
  ['sleep', 'Sleep', ['sleep'], row => row.sleep],
  ['work', 'Work / Creation', ['workCreation'], row => row.work],
  ['learning', 'Learning & reading', ['learning', 'reading'], row => row.learning + row.reading],
  ['sport', 'Sport', ['sport'], row => row.sport],
  ['family', 'Family', ['family'], row => row.family]
]
const topicOf = { workCreation: 'work', productive: 'work', learning: 'learning', reading: 'learning', sport: 'sport', family: 'family', sleep: 'sleep' }

// How many rating points a day the way to the goal is worth. Days are compared only with days of the same quarter, and weekends with weekends.
function gain(facts, rows, value, missing) {
  const rated = rows.filter(row => Number.isFinite(row.rating))
  if (rated.length < 60) return null
  const keys = rated.map(row => { const d = facts.date(row.day); return d.getUTCFullYear() + '-' + Math.floor(d.getUTCMonth() / 3) + ([0, 6].includes(d.getUTCDay()) ? 'w' : '') })
  const centred = values => {
    const sums = new Map()
    values.forEach((v, i) => { const s = sums.get(keys[i]) ?? [0, 0]; s[0] += v; s[1]++; sums.set(keys[i], s) })
    return values.map((v, i) => v - sums.get(keys[i])[0] / sums.get(keys[i])[1])
  }
  const x = centred(rated.map(value)), y = centred(rated.map(row => row.rating)), spread = x.reduce((sum, v) => sum + v * v, 0)
  return spread ? x.reduce((sum, v, i) => sum + v * y[i], 0) / spread * missing / 7 : null
}

// `first` is the goal that the person put first in the weekly review.
function make(facts, end, first = null) {
  const rows = facts.rows(end), days = rows.slice(-SPAN)
  if (days.length < NEEDED) return null
  const week = value => 7 * mean(days.map(value)), now = { screens: week(row => row.screens) }
  const reached = [], open = []
  for (const [topic, name, goals, value] of areas) {
    const targets = goals.map(facts.goal).filter(goal => goal > 0)
    if (!targets.length) continue
    const goal = targets.reduce((sum, n) => sum + n, 0), hours = week(value), missing = goal - hours
    // Within 5 minutes a day of the goal counts as there, so that nobody is sent after minutes.
    if (missing < 7 / 12) { reached.push({ topic, name, now: hours, goal }); continue }
    open.push({ topic, name, now: hours, goal, more: Math.min(missing, HALF_HOUR), gain: topic === 'sleep' ? null : gain(facts, rows, value, Math.min(missing, HALF_HOUR)) })
  }
  // The own choice leads, then sleep, because everything else rests on it, then what is worth the most points, then the largest gap.
  const chosen = topicOf[first] ?? null
  const rank = step => step.topic === chosen ? 0 : step.topic === 'sleep' && step.now < .93 * step.goal ? 1 : 2
  open.sort((a, b) => rank(a) - rank(b) || Math.max(0, b.gain ?? 0) - Math.max(0, a.gain ?? 0) || a.now / a.goal - b.now / b.goal)
  // Where the hours come from. Screens stay at half of their limit at least: free time is needed too.
  const limit = facts.goal('screen'), over = limit === null ? 0 : Math.max(0, now.screens - limit), spare = Math.max(0, now.screens - (limit ?? now.screens) / 2)
  const family = week(row => row.family), rest = Math.max(0, WEEK - week(row => row.productive + row.sleep + row.screens) - family)
  const sum = list => list.reduce((all, step) => all + step.more, 0), steps = open.slice(0, MOST)
  while (steps.length > 1 && sum(steps) > spare + rest / 4) steps.pop()   // what does not fit waits until the first steps are done
  // The first step stays, but never asks for hours that the week doesn't have: it gets smaller, and 0 means that the week is full.
  const room = Math.floor(2 * (spare + rest / 4)) / 2
  if (steps.length === 1 && steps[0].more > room) steps[0].more = room
  const half = n => Math.round(2 * n) / 2, more = half(sum(steps)), screens = Math.min(more, half(spare))
  if (steps.length < MOST && over >= 7 / 12) steps.push({ topic: 'screens', name: 'Screens + gaming', now: now.screens, goal: limit, less: true, more: 0, gain: null })
  return { steps, reached, days: days.length, a: days[0].day, end: days.at(-1).day, more, screens, other: more - screens, full: steps.length > 0 && !steps[0].less && steps[0].more === 0, screensNow: now.screens, limit, rest, waiting: open.length - steps.filter(step => !step.less).length, chosen: chosen !== null && steps[0]?.topic === chosen }
}
return { make }
})()
