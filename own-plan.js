// A plan of the person's own: "when this happens, I do that". Goals has the form, the Dashboard and Daily input ask whether it
// happened. A plan that names its moment is carried out more often than a goal alone: https://kops.uni-konstanz.de/handle/123456789/69905
// progress.js fetches this file and keeps the plan in settings.planned and the answers in settings.plannedDays.
window.ownPlan = function (progress) {
'use strict'
const { settings, save, planText, escapeText, today, changed } = progress
const el = id => document.getElementById(id)
el('ownPlan').innerHTML = `<form class="card" id="planForm" aria-labelledby="planTitle">
    <h2 id="planTitle">My plan</h2><p>Tie one thing you want to do to a moment that comes every day anyway. Daily input and the Dashboard then ask whether it happened.</p>
    <div class="goal-fields"><label>When<input id="planWhen" required maxlength="80" autocomplete="off" placeholder="For example, I have poured my morning coffee"></label>
      <label>I do<input id="planAct" required maxlength="80" autocomplete="off" placeholder="For example, I read 10 pages"></label></div>
    <div class="buttons"><button class="btn primary" type="submit">Save plan</button><button class="btn" type="button" id="dropPlan">Remove</button><span class="small" id="planStatus" role="status"></span></div>
  </form>`
// The plan with its question for one day, on the Dashboard and in Daily input. Nobody is asked about the days before it was made.
function row(day) {
  const plan = settings.planned
  if (!plan || day < plan.since || day > today()) return ''
  const week = Array.from({ length: 7 }, (_, i) => settings.plannedDays[day - i]).filter((done, i) => day - i >= plan.since && done !== undefined), kept = week.filter(Boolean).length
  const button = (value, text) => `<button type="button" data-planned="${day},${value}" aria-pressed="${settings.plannedDays[day] === value}">${text}</button>`
  return `<fieldset class="energy-row result-row plan-row"><legend>My plan</legend><p><span>When</span> <b translate="no">${escapeText(plan.when)}</b> → <b translate="no">${escapeText(plan.act)}</b></p>
    <span>${button(1, 'Did it')}${button(0, 'Not this day')}</span>${week.length ? `<small>Kept on ${kept} of ${week.length} days</small>` : ''}${week.length - kept >= 3 ? '<a href="#goals" data-spot="planForm">Try another moment for it</a>' : ''}</fieldset>`
}
for (const area of [el('checkinDialog'), el('dashboardView')]) area.addEventListener('click', event => {
  const answer = event.target.dataset.planned
  if (!answer) return
  const [day, value] = answer.split(',').map(Number)
  if (settings.plannedDays[day] === value) delete settings.plannedDays[day]   // the same answer again takes it back
  else settings.plannedDays[day] = value
  save()
  changed()
  area.querySelector(`[data-planned="${answer}"]`)?.focus({ preventScroll: true })
})
function form() {
  if (el('planForm').contains(document.activeElement)) return
  el('planWhen').value = settings.planned?.when ?? ''; el('planAct').value = settings.planned?.act ?? ''
  el('dropPlan').hidden = !settings.planned
}
el('planForm').addEventListener('submit', event => {
  event.preventDefault()
  const when = planText(el('planWhen').value), act = planText(el('planAct').value), old = settings.planned
  if (!when || !act) { el('planStatus').textContent = 'Fill in both.'; return }
  // Another plan starts with its own count.
  if (when !== old?.when || act !== old?.act) { settings.planned = { when, act, since: today() }; delete settings.plannedDays[today()]; save() }
  el('dropPlan').hidden = false
  el('planStatus').textContent = 'Saved. The Dashboard asks about it every day.'
})
el('dropPlan').addEventListener('click', () => {
  settings.planned = null; save()
  el('planWhen').value = el('planAct').value = ''; el('dropPlan').hidden = true; el('planStatus').textContent = ''; el('planWhen').focus()
})
return { row, form }
}
