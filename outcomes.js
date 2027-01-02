// What your hours bring: results the person counts themselves, such as interviews or pages, next to the hours of an activity.
// Results per hour tell more time apart from better use of it. Nothing here touches the daily rating. Fetched with Insights.
window.lifeOutcomes = (() => {
'use strict'
const FEW = 5, CHANGE = .05   // with fewer results one more changes a lot, and less than 5% is no change
const escape = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const amount = n => n.toLocaleString('en-GB', { maximumFractionDigits: n >= 100 ? 0 : n >= 10 ? 1 : 2 })

// Hours, results and results per hour from one day to another. Hours from before the first entry are left out: nobody counted then.
function span(outcome, hoursOf, from, to) {
  let hours = 0, total = 0, entries = 0
  const began = Math.min(...Object.values(outcome.log).map(entry => entry.day))
  for (let day = Math.max(from, began); day <= to; day++) hours += hoursOf(day, outcome.activity)
  for (const entry of Object.values(outcome.log)) if (entry.day >= from && entry.day <= to) { total += entry.amount; entries++ }
  return { hours, total, entries, rate: hours > 0 ? total / hours : null }
}
const change = (now, before) => before > 0 ? (now - before) / before : null
function compare(outcome, hoursOf, [a, end, priorA, priorEnd]) {
  const now = span(outcome, hoursOf, a, end), before = span(outcome, hoursOf, priorA, priorEnd), both = now.entries > 0 && before.entries > 0
  return { now, before, time: change(now.hours, before.hours), rate: both && now.rate !== null && before.rate !== null ? change(now.rate, before.rate) : null, few: both && Math.min(now.total, before.total) < FEW }
}

// periods: [start, end, start before, end before] · names: what they are called · store: { add, log, drop, remove }
function render(box, outcomes, { periods, names, hoursOf, first, today, iso, fmt, activities, store }) {
  const nameOf = new Map(activities.map(a => [a.id, a.name])), list = Object.entries(outcomes), percent = n => `${n < 0 ? '−' : '+'}${Math.round(Math.abs(100 * n))}%`
  const cards = list.map(([id, outcome]) => {
    const { now, before, time, rate, few } = compare(outcome, hoursOf, periods), all = span(outcome, hoursOf, first, today), name = `<span translate="no">${escape(outcome.name)}</span>`
    const most = Math.max(now.rate ?? 0, before.entries ? before.rate ?? 0 : 0) || 1, way = rate === null || Math.abs(rate) < CHANGE ? 0 : Math.sign(rate)
    const row = (label, part) => `<tr><th scope="row">${label}</th><td>${amount(part.hours)} h</td><td>${amount(part.total)}</td><td><b>${part.rate === null || !part.entries ? '–' : amount(part.rate)}</b><i aria-hidden="true"><u style="width:${part.entries ? 100 * (part.rate ?? 0) / most : 0}%"></u></i></td></tr>`
    const said = rate === null ? now.entries ? 'The period before has no results or hours yet.' : 'No results entered in this period.' : few ? 'Few results so far, so one more changes a lot.' : !way ? 'Each hour brings about as much as before.' : way > 0 ? 'Each hour brings more than before.' : 'Each hour brings less than before.'
    const recent = Object.entries(outcome.log).sort(([, x], [, y]) => y.day - x.day).slice(0, 6)
    return `<li data-way="${way}"><div class="heading"><div><h3>${name}</h3><small>${escape(nameOf.get(outcome.activity) ?? 'Removed activity')}</small></div><p class="outcome-rate"><strong>${now.rate === null || !now.entries ? '–' : amount(now.rate)}</strong> <span>per hour</span></p></div>
      <table><thead><tr><td></td><th scope="col">Time</th><th scope="col">Results</th><th scope="col">Per hour</th></tr></thead><tbody>${row(names[0], now)}${row(names[1], before)}${row('Since the first entry', all)}</tbody></table>
      <p class="outcome-change">${time === null || rate === null ? '' : `<span>Time ${percent(time)}</span> <b>Per hour ${percent(rate)}</b>`} <span>${said}</span></p>
      <form data-log="${id}"><label>How many<input name="amount" type="number" min="0.01" max="100000" step="any" inputmode="decimal" required></label><label>On<input name="day" type="date" value="${iso(today)}" max="${iso(today)}" required></label><button class="btn primary">Add</button></form>
      <details><summary>Entries</summary><ul>${recent.map(([key, entry]) => `<li><span>${fmt(entry.day)}</span><b>${amount(entry.amount)}</b><button type="button" class="btn quiet" data-drop="${id},${key}" aria-label="Remove the entry of ${fmt(entry.day)}">×</button></li>`).join('') || '<li class="small">Nothing entered yet.</li>'}</ul><button type="button" class="btn quiet" data-remove-outcome="${id}">Stop counting this</button></details></li>`
  }).join('')
  box.innerHTML = `${list.length ? `<ul class="outcomes">${cards}</ul>` : '<p>Hours say how long, results say what came of it. Count something you can name, such as interviews for job applications or pages for reading.</p>'}
    <details id="outcomeNew"><summary>Count a result</summary><form id="outcomeForm" class="goal-fields"><label>What I count<input name="name" maxlength="40" required autocomplete="off" placeholder="For example, interviews"></label>
      <label>It comes from<select name="activity">${activities.filter(a => !a.deleted).map(a => `<option value="${a.id}">${escape(a.name)}</option>`).join('')}</select></label><div class="buttons"><button class="btn primary">Start counting</button></div></form></details>
    <p class="small">${list.length ? 'Results per hour never change your daily rating. Daily input asks for them too.' : ''}</p>`
  box.onsubmit = event => {
    event.preventDefault()
    const form = event.target, id = form.dataset.log
    if (id) store.log(id, form.elements.day.value, Number(form.elements.amount.value))
    else if (form.elements.name.value.trim()) { box.querySelector('#outcomeNew').open = false; store.add(form.elements.name.value.trim(), form.elements.activity.value) }
  }
  box.onclick = event => {
    const { drop, removeOutcome } = event.target.dataset ?? {}
    if (drop) store.drop(...drop.split(','))
    else if (removeOutcome && window.confirm('Stop counting this? Its entries are removed.')) store.remove(removeOutcome)
  }
}
return { span, compare, render }
})()
