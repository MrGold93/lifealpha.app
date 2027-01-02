// The first week: what to do next, one step at a time, and what the very first logged days already say.
// Yesterday can be entered as an example day with its hours changed, so the first answer takes a minute or two.
// It leaves by itself after seven fully logged days.
window.lifeFirstWeek = (() => {
'use strict'
const WEEK = 7
// name, activity, at least or at most, minutes a day
const wishes = [['Sleep enough', '3.01', 'min', 450], ['Time with family', '2.01', 'min', 60], ['Move every day', '1.04', 'min', 30], ['Read more', '1.05', 'min', 30], ['Learn something', '1.02', 'min', 30], ['Fewer screens', '2.05', 'max', 120], ['Less gaming', '2.04', 'max', 60]]
const hours = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' h'
const clock = slot => String(Math.floor(slot / 2)).padStart(2, '0') + (slot % 2 ? ':30' : ':00')

// Example days: activity and half hours, from midnight to midnight.
const examples = [
  ['Office day', [['3.01', 14], ['4.04', 1], ['4.01', 1], ['4.03', 1], ['1.03', 7], ['4.01', 2], ['1.03', 8], ['4.03', 1], ['4.02', 2], ['4.01', 2], ['2.01', 2], ['2.05', 4], ['1.05', 1], ['3.01', 2]]],
  ['Study day', [['3.01', 15], ['4.04', 1], ['4.01', 1], ['1.02', 7], ['4.01', 2], ['1.02', 6], ['1.04', 2], ['4.02', 1], ['4.01', 2], ['2.06', 3], ['2.05', 5], ['3.01', 3]]],
  ['My own business', [['3.01', 14], ['4.04', 1], ['4.01', 1], ['1.03', 8], ['4.01', 2], ['1.03', 8], ['1.04', 2], ['4.01', 2], ['2.01', 3], ['1.03', 2], ['2.05', 3], ['3.01', 2]]],
  ['At home with family', [['3.01', 14], ['4.04', 2], ['4.01', 1], ['4.02', 4], ['2.01', 6], ['4.01', 2], ['2.01', 4], ['4.02', 3], ['1.04', 2], ['4.01', 2], ['2.01', 2], ['2.05', 4], ['3.01', 2]]],
  ['Night shift', [['1.03', 12], ['4.03', 1], ['3.01', 15], ['4.04', 1], ['4.01', 2], ['4.02', 3], ['2.01', 4], ['4.01', 2], ['2.05', 4], ['4.03', 1], ['1.03', 3]]],
  ['Day off', [['3.01', 17], ['4.01', 2], ['4.02', 3], ['1.04', 2], ['4.01', 2], ['2.01', 7], ['2.06', 4], ['4.01', 2], ['2.05', 7], ['3.01', 2]]]
]
// Always offered, also when the example has none of it. The others are there when the example or a goal has them.
const asked = ['3.01', '1.03', '1.02', '1.04', '2.01', '2.05', '2.04']
const LIVE = 'Log today as it happens. With real times you also see your longest productive stretch.'
const SLOTS = 48, sum = counts => Object.values(counts).reduce((a, b) => a + b, 0)
function countsOf(ids) { const counts = {}; for (const id of ids) if (id) counts[id] = (counts[id] ?? 0) + 1; return counts }
const totals = blocks => countsOf(blocks.flatMap(([id, n]) => Array(n).fill(id)))
// The half hours of each activity in the order of the example day. What the example has more than once is split in the same proportion,
// what it has not comes before its last block, and so does time that is still open ('').
function arrange(blocks, counts) {
  const usual = totals(blocks), used = {}, before = {}, parts = blocks.map(([id, n]) => {
    before[id] = (before[id] ?? 0) + n
    const until = Math.round((counts[id] ?? 0) * before[id] / usual[id]), size = until - (used[id] ?? 0)
    used[id] = until
    return Array(size).fill(id)
  })
  const extra = Object.keys(counts).filter(id => !usual[id]).flatMap(id => Array(counts[id]).fill(id))
  parts.splice(-1, 0, extra, Array(Math.max(0, SLOTS - sum(counts))).fill(''))
  return parts.flat()
}
// Was this day entered as hours? Then its clock times are a guess, and nothing is said about them.
const estimated = ids => examples.some(([, blocks]) => arrange(blocks, countsOf(ids)).join() === ids.join())

// What one full day says, compared with goals and not with other days: there are none yet.
// row: { sleep, longest (minutes), longestEnd (slot), productive, screens, rating } · before: the full day before it, if any
function insight(row, before, sleepGoal) {
  const lines = [], short = sleepGoal - row.sleep
  lines.push(short > .25 ? `You slept ${hours(row.sleep)}, ${hours(short)} less than your goal of ${hours(sleepGoal)}.` : `You slept ${hours(row.sleep)}. That reaches your goal of ${hours(sleepGoal)}.`)
  if (row.longest && !row.estimated) lines.push(`Your longest productive stretch was ${hours(row.longest / 60)}, from ${clock(row.longestEnd - row.longest / 30)} to ${clock(row.longestEnd)}.`)
  if (row.screens) lines.push(`Screens and gaming took ${hours(row.screens)}, ${row.productive ? `against ${hours(row.productive)} of productive time` : 'and nothing productive was logged'}.`)
  if (before) { const change = Math.round(row.rating) - Math.round(before.rating); lines.push(change ? `Your daily rating is ${Math.abs(change)} points ${change > 0 ? 'higher' : 'lower'} than the full day before.` : 'Your daily rating is the same as on the full day before.') }
  const next = short > .25 ? 'Go to bed half an hour earlier tonight.' : row.estimated ? row.screens > 2 ? 'Try half an hour less screen time tomorrow.' : LIVE : row.longest < 90 ? 'Plan one block of 90 minutes tomorrow with nothing in between.' :
    row.screens > 2 ? 'Try half an hour less screen time tomorrow.' : `Keep ${clock(row.longestEnd - row.longest / 30)} free tomorrow as well.`
  return { lines, next }
}
// A few blocks already say something. Nothing is said about what is missing, and there is no rating.
// row: as above, and logged (half hours), top (the activity with the most time besides sleep) and topHours
const ENOUGH = 8
function firstAnswer(row, sleepGoal) {
  const lines = []
  if (row.sleep) lines.push(row.sleep >= sleepGoal - .25 ? `You slept ${hours(row.sleep)}. That reaches your goal of ${hours(sleepGoal)}.` : `Sleep logged so far: ${hours(row.sleep)}.`)
  if (row.longest && !row.estimated) lines.push(`Your longest productive stretch was ${hours(row.longest / 60)}, from ${clock(row.longestEnd - row.longest / 30)} to ${clock(row.longestEnd)}.`)
  if (row.topHours) lines.push(`Most of the time went into ${row.top}: ${hours(row.topHours)}.`)
  const next = row.estimated ? LIVE : row.longest >= 90 ? `Keep ${clock(row.longestEnd - row.longest / 30)} free tomorrow as well.` : 'Plan one block of 90 minutes tomorrow with nothing in between.'
  return { lines, next }
}
let draft = null   // the example day that is open: { at, counts }
function exampleForm(facts) {
  const over = sum(draft.counts) - SLOTS, left = -over
  const shown = [...new Set([...asked, ...examples[draft.at][1].map(([id]) => id), ...facts.goals.map(goal => goal.activityId).filter(Boolean)])].filter(id => facts.nameOf(id))
  return `<p class="first-hint">Change what was different yesterday. Roughly is good enough.</p><div class="first-hours">${shown.map(id => `<div><span>${facts.nameOf(id)}</span><button type="button" class="btn" data-less="${id}" aria-label="Half an hour less: ${facts.nameOf(id)}"${draft.counts[id] ? '' : ' disabled'}>−</button><output>${hours((draft.counts[id] ?? 0) / 2)}</output><button type="button" class="btn" data-more="${id}" aria-label="Half an hour more: ${facts.nameOf(id)}">+</button></div>`).join('')}</div>
    <div class="buttons"><button type="button" class="btn primary" data-fill${over > 0 || left === SLOTS ? ' disabled' : ''}>Show what my day says</button><small role="status">${over > 0 ? `${hours(over / 2)} too much for one day.` : left ? `${hours(left / 2)} still open. A full day gets a rating.` : 'All 24 hours are there.'}</small></div>`
}
// The hours of each group as one bar, and the activities with the most time.
const breakdown = row => `<div class="first-split" role="img" aria-label="${row.areas.map(a => `${a.name} ${hours(a.hours)}`).join(', ')}">${row.areas.map(a => `<i style="flex:${a.hours};background:${a.colour}"></i>`).join('')}</div>
  <div class="first-key">${row.areas.map(a => `<span><i style="background:${a.colour}"></i><span>${a.name}</span> <b>${hours(a.hours)}</b></span>`).join('')}${Number.isFinite(row.rating) ? `<span class="first-rating"><span>Daily rating</span> <b>${Math.round(row.rating)}%</b></span>` : ''}</div>`
// The goals chosen in step 1, next to what the day had, with their number to change.
const goalRows = (row, chosen, facts) => chosen.length ? `<div class="first-goals"><b>Your first ${chosen.length === 1 ? 'goal' : 'goals'}</b>${chosen.map(([name, goal]) => `<div><span>${name}</span><small>${row.day === facts.yesterday ? 'Yesterday' : 'That day'}: ${hours(row.hoursOf(goal.activityId))}</small><button type="button" class="btn" data-lower="${goal.activityId}" aria-label="Lower the goal: ${name}"${goal.target <= 30 ? ' disabled' : ''}>−</button><output>${goal.direction === 'min' ? 'At least' : 'At most'} ${hours(goal.target / 60)}</output><button type="button" class="btn" data-higher="${goal.activityId}" aria-label="Raise the goal: ${name}"${goal.target >= 1410 ? ' disabled' : ''}>+</button></div>`).join('')}</div>` : ''
// facts: { days (full days), logged (slots of yesterday), rows, goals, sleepGoal, ... }
function render(facts) {
  const box = document.getElementById('firstWeek'), done = Math.min(WEEK, facts.days)
  box.hidden = facts.done || facts.days >= WEEK
  if (box.hidden) return
  const wanted = wishes.filter(([, id, direction]) => facts.goals.some(goal => goal.type === 'activity' && goal.activityId === id && goal.direction === direction)), [row, before] = [facts.rows.at(-1), facts.rows.at(-2)]
  for (const one of [row, facts.partial]) if (one) one.estimated = estimated(one.ids)
  const found = row && insight(row, before, facts.sleepGoal)
  const partial = !found && facts.partial?.logged >= ENOUGH ? firstAnswer(facts.partial, facts.sleepGoal) : null, shown = found ?? partial, day = found ? row : facts.partial
  const chosen = wanted.map(([name, id, direction]) => [name, facts.goals.find(goal => goal.type === 'activity' && goal.activityId === id && goal.direction === direction)])
  if (facts.logged) draft = null   // logged times are never replaced
  const log = facts.logged ? `<small>${facts.logged} of 48 half hours so far.</small> <button type="button" class="btn primary" data-log>Log yesterday</button> <button type="button" class="btn" data-quick>Only a few blocks</button>` :
    `<small>Which one is closest to your yesterday?</small><div class="first-wishes">${examples.map(([name], i) => `<button type="button" class="btn" data-example="${i}" aria-pressed="${draft?.at === i}">${name}</button>`).join('')}</div>${draft ? exampleForm(facts) : ''}<small>Or enter it half hour by half hour:</small><div class="buttons"><button type="button" class="btn" data-log>Log yesterday</button><button type="button" class="btn" data-quick>Only a few blocks</button></div>`
  const steps = [
    [facts.goals.length > 0, 'Choose what you want to improve', `<div class="first-wishes">${wishes.map(([name, id, direction], i) => `<button type="button" class="btn" data-wish="${i}" aria-pressed="${wanted.some(w => w[1] === id && w[2] === direction)}">${name}</button>`).join('')}</div><small>${facts.chosen ? 'From your assessment. ' : ''}Each one becomes a goal. You can change the numbers in Goals.</small>`],
    [facts.days > 0, 'Log yesterday', log],
    [facts.days > 0, 'See what your first day says', shown ? `${breakdown(day)}${partial ? `<small>From ${facts.partial.logged} of 48 half hours. A rating comes with a full day.</small>` : ''}<ul>${shown.lines.map(line => `<li>${line}</li>`).join('')}</ul><p><b>Next:</b> ${shown.next}</p>${day.estimated ? `<small>The hours are yours, the clock times are a guess. You can correct them in Data.</small>` : ''}${goalRows(day, chosen, facts)}${day.estimated && day.day === facts.yesterday && facts.days < 2 ? '<button type="button" class="btn quiet" data-again>Enter yesterday again</button>' : ''}` : '<small>A first answer appears after 4 hours, the full one when a day is full.</small>'],
    [false, 'Log your first week', `<div class="first-bar"><i style="width:${100 * done / WEEK}%"></i></div><small>${done} of ${WEEK} full days. Patterns become clear from about 30 days.</small>`]
  ]
  const now = steps.findIndex(([ready]) => !ready)
  document.getElementById('firstSteps').innerHTML = steps.map(([ready, title, body], i) => `<li class="${ready ? 'done' : i === now ? 'now' : ''}"><b><span aria-hidden="true">${ready ? '✓' : i + 1}</span>${title}${ready ? '<span class="sr">, done</span>' : ''}</b>${i === now || i < 2 && facts.days === 0 || i === 2 && shown ? `<div>${body}</div>` : ''}</li>`).join('')
  const redraw = selector => { render(facts); const next = box.querySelector(selector); (next?.disabled ? next.parentElement.querySelector('button:not(:disabled)') : next)?.focus() }
  box.onclick = event => {
    const target = event.target.closest('button'); if (!target) return
    if (target.dataset.wish) { const [, activityId, direction, minutes] = wishes[target.dataset.wish]; facts.toggleGoal({ type: 'activity', schedule: 'daily', activityId, direction, target: minutes }); box.querySelector(`[data-wish="${target.dataset.wish}"]`)?.focus() }
    else if (target.dataset.example) { const at = Number(target.dataset.example); draft = { at, counts: totals(examples[at][1]) }; redraw(`[data-example="${at}"]`) }
    else if (target.dataset.more) { const id = target.dataset.more; draft.counts[id] = (draft.counts[id] ?? 0) + 1; redraw(`[data-more="${id}"]`) }
    else if (target.dataset.less) { const id = target.dataset.less; draft.counts[id]--; redraw(`[data-less="${id}"]`) }
    else if ('fill' in target.dataset) { const ids = arrange(examples[draft.at][1], draft.counts); draft = null; facts.fillDay(ids); const step = box.querySelectorAll('#firstSteps>li')[2]; step.tabIndex = -1; step.focus({ preventScroll: true }); step.scrollIntoView({ block: 'nearest' }) }
    else if ('again' in target.dataset) { facts.clearDay(); box.querySelector('[data-example]')?.focus() }
    else if (target.dataset.lower ?? target.dataset.higher) { const up = 'higher' in target.dataset, id = target.dataset.higher ?? target.dataset.lower, goal = chosen.find(([, one]) => one.activityId === id)[1]; facts.setTarget(goal, goal.target + (up ? 30 : -30)); const again = box.querySelector(`[data-${up ? 'higher' : 'lower'}="${id}"]`); (again?.disabled ? again.parentElement.querySelector('button:not(:disabled)') : again)?.focus() }
    else if ('log' in target.dataset) facts.logYesterday()
    else if ('quick' in target.dataset) facts.quick()
    else if (target.id === 'firstWeekDone') facts.finish()
  }
}
// The goal that belongs to a wish by its name.
function goalFor(name) {
  const wish = wishes.find(([known]) => known === name)
  return wish ? { type: 'activity', schedule: 'daily', activityId: wish[1], direction: wish[2], target: wish[3] } : null
}
return { insight, firstAnswer, render, goalFor, arrange, examples, estimated, WEEK }
})()
