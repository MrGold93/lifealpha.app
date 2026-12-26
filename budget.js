// The time budget: a plan for the 168 hours of a week, next to what really happened. It also says which daily
// rating the plan would give, so a different week can be tried out before living it.
window.lifeBudget = (() => {
'use strict'
const WEEK = 168
const one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const read = saved => Object.fromEntries(Object.entries(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}).filter(([code, hours]) => /^\d+\.\d\d$/.test(code) && Number.isFinite(hours) && hours > 0 && hours <= WEEK && Number.isInteger(2 * hours)))
const monday = (facts, day) => day - (facts.date(day).getUTCDay() + 6) % 7
// Hours per activity between two days, also on days that are only partly logged.
function actual(facts, from, to) {
  const hours = {}
  for (let day = from; day <= to; day++) for (const slot of facts.daySlots(day)) { const a = facts.activities[slot.charCodeAt(0) - 65]; if (a) hours[a.id] = (hours[a.id] ?? 0) + .5 }
  return hours
}
// The rating formula itself, for a week that is spent as planned. Null until all 168 hours are planned.
function rating(facts, plan) {
  const all = Object.values(plan).reduce((sum, n) => sum + n, 0)
  return all === WEEK ? 100 + 100 * facts.activities.reduce((sum, a) => sum + facts.points(a) * (plan[a.id] ?? 0), 0) / WEEK : null
}
// The average week of the last four, rounded to half hours that add up to 168.
function usualWeek(facts) {
  const rows = facts.rows().filter(row => row.day > facts.today() - 29)
  if (rows.length < 7) return null
  const plan = facts.activities.map(a => [a.id, Math.round(2 * 7 * rows.reduce((sum, row) => sum + (row.h[a.id] ?? 0), 0) / rows.length) / 2]).filter(([, hours]) => hours > 0).sort((a, b) => b[1] - a[1])
  plan[0][1] += WEEK - plan.reduce((sum, [, hours]) => sum + hours, 0)
  return Object.fromEntries(plan)
}
let week = 0   // 0: this week, -1: the one before
function render(facts, plan, change) {
  const el = id => document.getElementById(id), today = facts.today(), start = monday(facts, today) + 7 * week, end = Math.min(start + 6, today)
  const done = actual(facts, start, end), passed = end - start + 1, usual = usualWeek(facts)
  const shown = facts.activities.filter(a => !a.deleted || plan[a.id]), most = Math.max(1, ...shown.map(a => Math.max(plan[a.id] ?? 0, done[a.id] ?? 0)))
  el('budgetWeek').textContent = `${facts.fmt(start)} – ${facts.fmt(start + 6)}${week ? '' : ` · ${passed} of 7 days so far`}`
  el('budgetNow').setAttribute('aria-pressed', week === 0); el('budgetLast').setAttribute('aria-pressed', week === -1)
  el('budgetNow').onclick = () => { week = 0; render(facts, plan, change) }; el('budgetLast').onclick = () => { week = -1; render(facts, plan, change) }
  el('budgetRows').innerHTML = shown.map(a => { const want = plan[a.id] ?? 0, got = done[a.id] ?? 0
    return `<div class="budget-row"><label for="budget-${a.id}">${a.name.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}</label><input id="budget-${a.id}" data-code="${a.id}" type="number" min="0" max="${WEEK}" step="0.5" value="${want || ''}" placeholder="0">
    <div class="budget-bar" role="img" aria-label="Planned ${one(want)} h, spent ${one(got)} h"><i style="width:${100 * got / most}%;background:${a.color}"></i>${want ? `<u style="left:${100 * want / most}%"></u>` : ''}</div><b>${one(got)} h</b></div>` }).join('')
  const current = () => read(Object.fromEntries([...el('budgetRows').querySelectorAll('input')].map(input => [input.dataset.code, input.valueAsNumber])))
  const sum = () => {
    const draft = current(), left = WEEK - Object.values(draft).reduce((a, b) => a + b, 0), value = rating(facts, draft), now = usual && rating(facts, usual)
    el('budgetSum').textContent = left > 0 ? `${one(left)} of 168 h not planned yet.` : left < 0 ? `${one(-left)} h more than a week has.` : `A week like this gives a daily rating of ${Math.round(value)}% on average.` + (now === null || now === undefined ? '' : ` Your last four weeks: ${Math.round(now)}%.`)
    el('budgetSum').dataset.over = left < 0; el('budgetSave').disabled = left < 0
  }
  sum(); el('budgetRows').oninput = sum
  el('budgetUsual').disabled = !usual; el('budgetUsual').title = usual ? '' : 'After 7 fully logged days'
  el('budgetUsual').onclick = () => { render(facts, usual, change); el('budgetStatus').textContent = 'Not saved yet.' }
  el('budgetForm').onsubmit = event => { event.preventDefault(); const next = current(); change(next); render(facts, next, change); el('budgetStatus').textContent = 'Saved.' }
}
return { read, actual, rating, usualWeek, render }
})()
