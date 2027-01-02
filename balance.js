// The balance score: how close the last 7 days came to a person's own goals in six areas, from 0 to 100. It stands beside the
// daily rating and never changes it. Every area stops at 100% of its goal, so sleeping less or working more than planned cannot raise it.
window.lifeBalance = (() => {
'use strict'
// key, name, usual weight
const parts = [
  ['execution', 'Execution', 25], ['discipline', 'Discipline', 20], ['recovery', 'Recovery', 20],
  ['development', 'Development', 15], ['family', 'Family', 10], ['physical', 'Physical', 10]
]
const NEEDED = 4   // full days in a week before it gets a score
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const both = (...shares) => mean(shares.filter(share => share !== null))
const readWeights = saved => parts.every(([key]) => Number.isInteger(saved?.[key]) && saved[key] >= 0 && saved[key] <= 100) && parts.some(([key]) => saved[key] > 0)
  ? Object.fromEntries(parts.map(([key]) => [key, saved[key]])) : null

// The shares from the time log and the discipline values, for the week that ends on `end`: 0 to 1 for each goal, null without a goal or without data.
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
// Execution is also what got done, and recovery also the energy in the morning.
function week(facts, rows, end) {
  const shares = reached(facts, rows, end)
  if (!shares) return null
  const days = rows.filter(row => row.day > end - 7 && row.day <= end)
  const done = days.filter(row => !facts.dayOff(row.day)).map(row => facts.result(row.day)).filter(n => n !== null), energy = days.map(row => facts.energy(row.day)).filter(Number.isFinite)
  return { ...shares, execution: both(shares.execution, done.length >= 3 ? mean(done) / 4 : null), recovery: both(shares.recovery, energy.length >= 3 ? mean(energy) / 5 : null) }
}
// An area without data does not count, and the others share its weight.
function total(shares, weights) {
  let sum = 0, all = 0
  for (const [key, , usual] of parts) if (shares?.[key] != null) { const weight = weights?.[key] ?? usual; sum += weight * shares[key]; all += weight }
  return all ? 100 * sum / all : null
}
// The areas that count for this person, and those of them without data: a score from one area says less than one from six.
function coverage(shares, weights) {
  const counted = parts.filter(([key, , usual]) => (weights?.[key] ?? usual) > 0), empty = counted.filter(([key]) => shares?.[key] == null)
  return { of: counted.length, known: counted.length - empty.length, missing: empty.map(([, name]) => name) }
}

const el = id => document.getElementById(id)
// The ring has the change since the week before.
function ring(score, before) {
  const moved = before === null ? '' : Math.round(score) - Math.round(before)
  return `<div class="balance-number"><span class="balance-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16"/><circle cx="18" cy="18" r="16" pathLength="100" stroke-dasharray="${Math.round(score)} 100"/></svg><span><strong>${Math.round(score)}</strong><small>of 100</small></span></span>${moved === '' ? '' : `<b data-up="${moved >= 0}">${moved > 0 ? '+' : moved < 0 ? '−' : ''}${Math.abs(moved)}</b>`}</div>`
}
// One row for each area: its name, a bar and the percentage. 100% is only what was fully reached.
const bars = shares => `<div class="balance-areas">${parts.map(([key, name]) => { const share = shares[key], percent = share === null ? '–' : Math.min(share >= .995 ? 100 : 99, Math.round(100 * share)) + '%'; return `<div><span>${name}</span><i role="img" aria-label="${name}: ${share === null ? 'no data' : percent}"><u style="width:${100 * (share ?? 0)}%"></u></i><b>${percent}</b></div>` }).join('')}</div>`
const weeksOf = (end, value) => Array.from({ length: 12 }, (_, i) => { const day = end - 7 * (11 - i); return { day, value: value(day) } })
function showWeeks(facts, box, history, label) {
  box.innerHTML = history.map(({ day, value }) => `<div title="7 days to ${facts.fmt(day)}: ${value === null ? 'too few full days' : Math.round(value)}"><b>${value === null ? '–' : Math.round(value)}</b><span><i style="height:${value ?? 0}%"></i></span><small>${facts.fmt(day).replace(/ \d{4}$/, '')}</small></div>`).join('')
  box.setAttribute('aria-label', label + history.map(({ value }) => value === null ? 'none' : Math.round(value)).join(', '))
}
function render(facts, end, weights, change) {
  const rows = facts.rows(end), shares = week(facts, rows, end), score = total(shares, weights)
  el('balanceBlock').hidden = score === null
  if (score === null) return
  const history = weeksOf(end, day => total(week(facts, rows, day), weights))
  el('balanceScore').innerHTML = `${ring(score, history[10].value)}
  ${bars(shares)}`
  const { of, known, missing } = coverage(shares, weights)
  el('balanceCover').hidden = known === of
  el('balanceCover').innerHTML = known === of ? '' : `<b>Provisional</b> <span>${known} of ${of} areas have data.</span> <span>Still without data:</span> ${missing.map(name => `<span>${name}</span>`).join(', ')}`
  showWeeks(facts, el('balanceWeeks'), history, 'Balance score of the last 12 weeks: ')
  el('balanceWeights').innerHTML = parts.map(([key, name, usual]) => `<label>${name}<input type="number" min="0" max="100" step="1" required data-weight="${key}" value="${weights?.[key] ?? usual}"></label>`).join('')
  el('balanceForm').onsubmit = event => {
    event.preventDefault()
    const next = readWeights(Object.fromEntries([...el('balanceWeights').querySelectorAll('input')].map(input => [input.dataset.weight, input.valueAsNumber])))
    if (next) change(next); else el('balanceStatus').textContent = 'At least one part must count.'
  }
  el('balanceUsual').onclick = () => change(null)
}
return { parts, readWeights, week, total, coverage, render }
})()
