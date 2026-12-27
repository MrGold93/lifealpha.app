// The first week: what to do next, one step at a time, and what the very first logged days already say.
// It leaves by itself after seven fully logged days.
window.lifeFirstWeek = (() => {
'use strict'
const WEEK = 7
// name, activity, at least or at most, minutes a day
const wishes = [['Sleep enough', '3.01', 'min', 450], ['Time with family', '2.01', 'min', 60], ['Move every day', '1.04', 'min', 30], ['Read more', '1.05', 'min', 30], ['Learn something', '1.02', 'min', 30], ['Fewer screens', '2.05', 'max', 120], ['Less gaming', '2.04', 'max', 60]]
const hours = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' h'
const clock = slot => String(Math.floor(slot / 2)).padStart(2, '0') + (slot % 2 ? ':30' : ':00')

// What one full day says, compared with goals and not with other days: there are none yet.
// row: { sleep, longest (minutes), longestEnd (slot), productive, screens, rating } · before: the full day before it, if any
function insight(row, before, sleepGoal) {
  const lines = [], short = sleepGoal - row.sleep
  lines.push(short > .25 ? `You slept ${hours(row.sleep)}, ${hours(short)} less than your goal of ${hours(sleepGoal)}.` : `You slept ${hours(row.sleep)}. That reaches your goal of ${hours(sleepGoal)}.`)
  if (row.longest) lines.push(`Your longest productive stretch was ${hours(row.longest / 60)}, from ${clock(row.longestEnd - row.longest / 30)} to ${clock(row.longestEnd)}.`)
  if (row.screens) lines.push(`Screens and gaming took ${hours(row.screens)}, ${row.productive ? `against ${hours(row.productive)} of productive time` : 'and nothing productive was logged'}.`)
  if (before) { const change = Math.round(row.rating) - Math.round(before.rating); lines.push(change ? `Your daily rating is ${Math.abs(change)} points ${change > 0 ? 'higher' : 'lower'} than the full day before.` : 'Your daily rating is the same as on the full day before.') }
  const next = short > .25 ? 'Go to bed half an hour earlier tonight.' : row.longest < 90 ? 'Plan one block of 90 minutes tomorrow with nothing in between.' :
    row.screens > 2 ? 'Try half an hour less screen time tomorrow.' : `Keep ${clock(row.longestEnd - row.longest / 30)} free tomorrow as well.`
  return { lines, next }
}
// A few blocks already say something. Nothing is said about what is missing, and there is no rating.
// row: as above, and logged (half hours), top (the activity with the most time besides sleep) and topHours
const ENOUGH = 8
function firstAnswer(row, sleepGoal) {
  const lines = []
  if (row.sleep) lines.push(row.sleep >= sleepGoal - .25 ? `You slept ${hours(row.sleep)}. That reaches your goal of ${hours(sleepGoal)}.` : `Sleep logged so far: ${hours(row.sleep)}.`)
  if (row.longest) lines.push(`Your longest productive stretch was ${hours(row.longest / 60)}, from ${clock(row.longestEnd - row.longest / 30)} to ${clock(row.longestEnd)}.`)
  if (row.topHours) lines.push(`Most of the time went into ${row.top}: ${hours(row.topHours)}.`)
  const next = row.longest >= 90 ? `Keep ${clock(row.longestEnd - row.longest / 30)} free tomorrow as well.` : 'Plan one block of 90 minutes tomorrow with nothing in between.'
  return { lines, next }
}
// facts: { days (full days), logged (slots of yesterday), rows, goals, sleepGoal, ... }
function render(facts) {
  const box = document.getElementById('firstWeek'), done = Math.min(WEEK, facts.days)
  box.hidden = facts.done || facts.days >= WEEK
  if (box.hidden) return
  const wanted = wishes.filter(([, id, direction]) => facts.goals.some(goal => goal.type === 'activity' && goal.activityId === id && goal.direction === direction)), [row, before] = [facts.rows.at(-1), facts.rows.at(-2)]
  const found = row && insight(row, before, facts.sleepGoal)
  const partial = !found && facts.partial?.logged >= ENOUGH ? firstAnswer(facts.partial, facts.sleepGoal) : null, shown = found ?? partial
  const steps = [
    [facts.goals.length > 0, 'Choose what you want to improve', `<div class="first-wishes">${wishes.map(([name, id, direction], i) => `<button type="button" class="btn" data-wish="${i}" aria-pressed="${wanted.some(w => w[1] === id && w[2] === direction)}">${name}</button>`).join('')}</div><small>${facts.chosen ? 'From your assessment. ' : ''}Each one becomes a goal. You can change the numbers in Goals.</small>`],
    [facts.days > 0, 'Log yesterday', `<small>${facts.logged ? `${facts.logged} of 48 half hours so far.` : 'Half hours from memory are good enough. Start with sleep, then work, then the rest.'}</small> <button type="button" class="btn primary" data-log>Log yesterday</button> <button type="button" class="btn" data-quick>Only a few blocks</button>`],
    [facts.days > 0, 'See what your first day says', shown ? `${partial ? `<small>From ${facts.partial.logged} of 48 half hours. A rating comes with a full day.</small>` : ''}<ul>${shown.lines.map(line => `<li>${line}</li>`).join('')}</ul><p><b>Next:</b> ${shown.next}</p>` : '<small>A first answer appears after 4 hours, the full one when a day is full.</small>'],
    [false, 'Log your first week', `<div class="first-bar"><i style="width:${100 * done / WEEK}%"></i></div><small>${done} of ${WEEK} full days. Patterns become clear from about 30 days.</small>`]
  ]
  const now = steps.findIndex(([ready]) => !ready)
  document.getElementById('firstSteps').innerHTML = steps.map(([ready, title, body], i) => `<li class="${ready ? 'done' : i === now ? 'now' : ''}"><b><span aria-hidden="true">${ready ? '✓' : i + 1}</span>${title}${ready ? '<span class="sr">, done</span>' : ''}</b>${i === now || i === 0 && facts.days === 0 || i === 2 && shown ? `<div>${body}</div>` : ''}</li>`).join('')
  box.onclick = event => {
    const target = event.target.closest('button'); if (!target) return
    if (target.dataset.wish) { const [, activityId, direction, minutes] = wishes[target.dataset.wish]; facts.toggleGoal({ type: 'activity', schedule: 'daily', activityId, direction, target: minutes }); box.querySelector(`[data-wish="${target.dataset.wish}"]`)?.focus() }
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
return { insight, firstAnswer, render, goalFor, WEEK }
})()
