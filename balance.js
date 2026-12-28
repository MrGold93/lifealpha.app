// How close the last 7 days came to a person's own goals in six areas: each goal on its own with its numbers, and
// the balance score from 0 to 100, which also counts what got done and the morning energy. It stands beside the daily rating and never changes it. Every area stops at 100% of its goal, so sleeping
// less or working more than planned cannot raise it.
window.lifeBalance = (() => {
'use strict'
// key, name of the goal, usual weight, name of the area in the balance score
const parts = [
  ['execution', 'Work / Creation', 25, 'Execution'], ['discipline', 'Discipline', 20, 'Discipline'], ['recovery', 'Sleep', 20, 'Recovery'],
  ['development', 'Learning & reading', 15, 'Development'], ['family', 'Family', 10, 'Family'], ['physical', 'Sport', 10, 'Physical']
]
const NEEDED = 4   // full days in a week before it gets a score
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const both = (...shares) => mean(shares.filter(share => share !== null))
const readWeights = saved => parts.every(([key]) => Number.isInteger(saved?.[key]) && saved[key] >= 0 && saved[key] <= 100) && parts.some(([key]) => saved[key] > 0)
  ? Object.fromEntries(parts.map(([key]) => [key, saved[key]])) : null

// The shares of the week that ends on `end`: 0 to 1 for each goal, null without a goal or without data.
function reached(facts, rows, end) {
  const days = rows.filter(row => row.day > end - 7 && row.day <= end)
  if (days.length < NEEDED) return null
  const reach = (hours, goal) => goal > 0 ? Math.min(1, mean(days.map(hours)) * 7 / goal) : null
  // On a day off nobody has to work, so those days leave the measure for execution and discipline.
  const working = days.filter(row => !facts.dayOff(row.day)), workGoal = facts.goal('workCreation')
  const points = working.map(row => row.discipline).filter(Number.isFinite)
  const sleep = facts.sleepGoal(), learning = facts.goal('learning'), reading = facts.goal('reading')
  return {
    execution: working.length && workGoal > 0 ? Math.min(1, mean(working.map(row => row.work)) * 7 / workGoal) : null,
    discipline: points.length >= 3 ? Math.max(0, Math.min(1, mean(points) / facts.disciplineGoal())) : null,
    // Each night for itself: one long night does not make up for four short ones.
    recovery: sleep > 0 ? mean(days.map(row => Math.min(1, row.sleep / sleep))) : null,
    development: reach(row => row.learning + row.reading, (learning ?? 0) + (reading ?? 0)),
    family: reach(row => row.family, facts.goal('family')),
    physical: reach(row => row.sport, facts.goal('sport'))
  }
}
// The same for the balance score, where execution is also what got done, and recovery also the energy in the morning.
function week(facts, rows, end) {
  const shares = reached(facts, rows, end)
  if (!shares) return null
  const days = rows.filter(row => row.day > end - 7 && row.day <= end)
  const done = days.filter(row => !facts.dayOff(row.day)).map(row => facts.result(row.day)).filter(n => n !== null), energy = days.map(row => facts.energy(row.day)).filter(Number.isFinite)
  return { ...shares, execution: both(shares.execution, done.length >= 3 ? mean(done) / 4 : null), recovery: both(shares.recovery, energy.length >= 3 ? mean(energy) / 5 : null) }
}
// The numbers behind each share, in the unit of its goal.
function numbers(facts, rows, end) {
  const days = rows.filter(row => row.day > end - 7 && row.day <= end), working = days.filter(row => !facts.dayOff(row.day)), one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
  const hours = (list, value, goal) => list.length && goal > 0 ? `${one(mean(list.map(value)) * 7)} of ${one(goal)} h` : ''
  const points = working.map(row => row.discipline).filter(Number.isFinite), sleep = facts.sleepGoal()
  return {
    execution: hours(working, row => row.work, facts.goal('workCreation')),
    discipline: points.length >= 3 ? `${one(mean(points))} of ${one(facts.disciplineGoal())} points a day` : '',
    recovery: sleep > 0 ? `${one(mean(days.map(row => Math.min(sleep, row.sleep))))} of ${one(sleep)} h a night · ${days.filter(row => row.sleep >= sleep).length} of ${days.length} nights` : '',
    development: hours(days, row => row.learning + row.reading, (facts.goal('learning') ?? 0) + (facts.goal('reading') ?? 0)),
    family: hours(days, row => row.family, facts.goal('family')),
    physical: hours(days, row => row.sport, facts.goal('sport'))
  }
}
// An area without data does not count, and the others share its weight.
function total(shares, weights) {
  let sum = 0, all = 0
  for (const [key, , usual] of parts) if (shares?.[key] != null) { const weight = weights?.[key] ?? usual; sum += weight * shares[key]; all += weight }
  return all ? 100 * sum / all : null
}

const el = id => document.getElementById(id)
// Both scores have the same ring, with the change since the week before, and the same row of twelve weeks.
function ring(score, before) {
  const moved = before === null ? '' : Math.round(score) - Math.round(before)
  return `<div class="balance-number"><span class="balance-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16"/><circle cx="18" cy="18" r="16" pathLength="100" stroke-dasharray="${Math.round(score)} 100"/></svg><span><strong>${Math.round(score)}</strong><small>of 100</small></span></span>${moved === '' ? '' : `<b data-up="${moved >= 0}">${moved > 0 ? '+' : moved < 0 ? '−' : ''}${Math.abs(moved)}</b>`}</div>`
}
const weeksOf = (end, value) => Array.from({ length: 12 }, (_, i) => { const day = end - 7 * (11 - i); return { day, value: value(day) } })
function showWeeks(facts, box, history, label) {
  box.innerHTML = history.map(({ day, value }) => `<div title="7 days to ${facts.fmt(day)}: ${value === null ? 'too few full days' : Math.round(value)}"><b>${value === null ? '–' : Math.round(value)}</b><span><i style="height:${value ?? 0}%"></i></span><small>${facts.fmt(day).replace(/ \d{4}$/, '')}</small></div>`).join('')
  box.setAttribute('aria-label', label + history.map(({ value }) => value === null ? 'none' : Math.round(value)).join(', '))
}
function renderGoals(facts, rows, end, weights) {
  const shares = reached(facts, rows, end), known = parts.filter(([key]) => shares?.[key] != null)
  const score = total(shares, weights)
  el('goalsReached').hidden = score === null
  if (score === null) return
  const history = weeksOf(end, day => total(reached(facts, rows, day), weights))
  const texts = numbers(facts, rows, end), close = known.filter(([key]) => shares[key] >= .995), far = known.reduce((a, b) => shares[b[0]] < shares[a[0]] ? b : a)
  const row = ([key, name]) => {
    const share = shares[key], reached = share !== null && share >= .995, percent = share === null ? '–' : Math.min(reached ? 100 : 99, Math.round(100 * share)) + '%'
    return `<div data-reached="${reached}"><span><span>${name}</span><small>${texts[key].split(' · ').map(text => `<span>${text}</span>`).join('')}</small></span><i role="img" aria-label="${name}: ${share === null ? 'no data' : Math.round(100 * share) + '%'}"><u style="width:${100 * (share ?? 0)}%"></u></i><b>${percent}</b></div>`
  }
  el('goalsList').innerHTML = `${ring(score, history[10].value)}
  <div><div class="balance-areas goal-reach">${parts.map(row).join('')}</div>
  <p class="small goal-sum">${known.length === close.length ? 'You reached all your goals.' : `<span>${close.length} of ${known.length} goals reached.</span> <span>Furthest away: ${far[1]}.</span>`}</p></div>`
  showWeeks(facts, el('goalsWeeks'), history, 'How close you came in the last 12 weeks: ')
}
function render(facts, end, weights, change) {
  const rows = facts.rows(end), shares = week(facts, rows, end), score = total(shares, weights)
  renderGoals(facts, rows, end, weights)
  el('balanceBlock').hidden = score === null
  if (score === null) return
  const history = weeksOf(end, day => total(week(facts, rows, day), weights))
  el('balanceScore').innerHTML = `${ring(score, history[10].value)}
  <div class="balance-areas">${parts.map(([key, , , name]) => { const share = shares[key]; return `<div><span>${name}</span><i role="img" aria-label="${name}: ${share === null ? 'no data' : Math.round(100 * share) + '%'}"><u style="width:${100 * (share ?? 0)}%"></u></i><b>${share === null ? '–' : Math.round(100 * share) + '%'}</b></div>` }).join('')}</div>`
  showWeeks(facts, el('balanceWeeks'), history, 'Balance score of the last 12 weeks: ')
  el('balanceWeights').innerHTML = parts.map(([key, , usual, name]) => `<label>${name}<input type="number" min="0" max="100" step="1" required data-weight="${key}" value="${weights?.[key] ?? usual}"></label>`).join('')
  el('balanceForm').onsubmit = event => {
    event.preventDefault()
    const next = readWeights(Object.fromEntries([...el('balanceWeights').querySelectorAll('input')].map(input => [input.dataset.weight, input.valueAsNumber])))
    if (next) change(next); else el('balanceStatus').textContent = 'At least one part must count.'
  }
  el('balanceUsual').onclick = () => change(null)
}
return { parts, readWeights, week, total, render }
})()
