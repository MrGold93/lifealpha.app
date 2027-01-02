// The first section of the Dashboard: six figures of the last 7 days against the 7 days before, and the one step for today.
window.lifeToday = (() => {
'use strict'
const NEEDED = 3   // days with a value, on each side
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const one = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const whole = n => String(Math.round(n))
// `plan`: from plan.js, or null. `steps`: what to do, by topic. `own`: the text the person wrote for this week, if any.
function html(facts, date, { weights, plan, steps, own }) {
  const rows = facts.rows(date), end = rows.at(-1)?.day
  if (end === undefined) return ''
  const days = last => Array.from({ length: 7 }, (_, i) => last - i)
  const average = value => last => { const list = days(last).map(value).filter(Number.isFinite); return list.length >= NEEDED ? mean(list) : null }
  const byDay = new Map(rows.map(row => [row.day, row])), ofRow = value => average(day => byDay.has(day) ? value(byDay.get(day)) : null)
  const balance = last => window.lifeBalance.total(window.lifeBalance.week(facts, rows, last), weights), family = facts.goal('family')
  // name, value of the 7 days up to a day, text, unit of the change, goal, where it leads, what to enter when it is empty
  const tiles = [
    ['Balance score', balance, whole, ' of 100', null, '#insights'],
    ['What got done', average(day => { const n = facts.result(day); return n === null ? null : 25 * n }), whole, '%', null, '#insights'],
    ['Sleep', ofRow(row => row.sleep), one, ' h', facts.sleepGoal(), '#insights'],
    ['Discipline', ofRow(row => row.discipline), whole, '', facts.disciplineGoal(), '#focus'],
    ['Family time', ofRow(row => row.family), one, ' h', family > 0 ? family / 7 : null, '#insights'],
    ['Morning energy', average(day => facts.energy(day)), one, ' of 5', null, '#insights']
  ].map(([name, value, text, unit, goal, link]) => {
    const now = value(end), before = value(end - 7), change = now === null || before === null ? null : Number(text(now)) - Number(text(before))
    const state = now === null || goal === null ? '' : Number(text(now)) >= Number(text(goal)) ? 'met' : 'open'
    const moved = change === null ? '' : `<b data-way="${Math.abs(change) < .05 ? 'same' : change > 0 ? 'up' : 'down'}">${Math.abs(change) < .05 ? '=' : (change > 0 ? '▲ ' : '▼ ') + text(Math.abs(change))}</b>`
    return `<a class="figure ${state}" href="${link}"><span>${name}</span><strong>${now === null ? '–' : `${text(now)}<small>${unit}</small>`}</strong><em>${now === null ? 'Enter it in Daily input' : moved}${goal === null || now === null ? '' : `<span>Goal ${text(goal)}</span>`}</em></a>`
  }).join('')
  const step = plan?.steps[0], figure = n => one(n) + ' h'
  // Where the time for the step comes from, so that it never lands on top of a full week.
  const time = !step || step.less ? '' : plan.full ? 'Your 168 hours are full. Do it in place of something else, not on top.' : step.more > 0 ? `${figure(step.more)} more a week fits. ${plan.screens >= step.more ? 'The time can come from screens.' : 'You have open time for it.'}` : ''
  const focus = !plan ? '' : `<div class="today-step"><div><h3>Today’s focus</h3>${step ? `<strong>${step.name}</strong><p>${steps[step.topic]}</p>${time ? `<p class="today-time">${time}</p>` : ''}` : '<strong>All goals reached</strong><p>Keep the week as it is.</p>'}${own ? `<p class="today-own" translate="no"></p>` : ''}</div>
    ${step ? `<div class="today-way"><small>${step.less ? 'Limit' : 'Goal'} ${figure(step.goal)} a week</small><i aria-hidden="true"><u style="width:${Math.min(100, 100 * (step.less ? step.goal / step.now : step.now / step.goal))}%"></u></i><small>Now ${figure(step.now)}</small></div>` : ''}<a class="btn" href="#insights">See why</a></div>`
  return `<section class="card" id="pgToday" aria-labelledby="todayTitle"><div class="heading"><h2 id="todayTitle">Last 7 days <span class="small">${facts.fmt(end - 6).replace(/ \d{4}$/, '')} – ${facts.fmt(end)} · against the 7 days before</span></h2></div>
  <div class="figures">${tiles}</div>${focus}</section>`
}
return { html }
})()
