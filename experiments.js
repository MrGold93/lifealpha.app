// Personal experiments: change one thing for one to eight weeks, and compare that time with the same number of
// days before it. This is how a person finds out whether advice worked, instead of only seeing a link.
window.lifeExperiments = (() => {
'use strict'
const measures = {
  rating: ['Daily rating', '%', row => row.rating, 3], productive: ['Productive hours', ' h', row => row.productive, .5], sleep: ['Sleep', ' h', row => row.sleep, .3],
  screens: ['Screens + gaming', ' h', row => row.screens, .3], sport: ['Sport', ' h', row => row.sport, .2], family: ['Family', ' h', row => row.family, .3], discipline: ['Discipline points', '', row => row.discipline, 10]
}
const ideas = ['In bed before midnight', 'Sport in the morning', 'No screens after 22:00', 'Work before gaming', 'A 90-minute block of work first thing in the morning', 'Read before sleep']
const lengths = [7, 14, 28, 56], NEEDED = .6   // the share of days that must be fully logged on both sides
const read = saved => (Array.isArray(saved) ? saved : []).filter(e => e && typeof e.name === 'string' && e.name.trim() && Number.isInteger(e.start) && lengths.includes(e.days) && Object.hasOwn(measures, e.measure) && typeof e.id === 'string').slice(-40).map(({ id, name, start, days, measure }) => ({ id, name: name.trim().slice(0, 80), start, days, measure }))
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length
const spread = list => { const m = mean(list); return list.reduce((sum, n) => sum + (n - m) ** 2, 0) / (list.length - 1) }

// The days of the experiment against as many days before it. `clear` needs a difference that chance rarely makes.
function result(facts, { start, days, measure }) {
  const [, , value, least] = measures[measure], today = facts.today(), end = Math.min(start + days, today) - 1
  const rows = facts.rows(), of = (from, to) => rows.filter(row => row.day >= from && row.day <= to).map(value).filter(Number.isFinite)
  const during = of(start, end), before = of(start - days, start - 1), done = today >= start + days
  if (during.length < 2 || before.length < 2) return { done, enough: false, during: during.length, before: before.length }
  const difference = mean(during) - mean(before), noise = Math.sqrt(spread(during) / during.length + spread(before) / before.length)
  return { done, enough: Math.min(during.length, before.length) >= NEEDED * days, during: during.length, before: before.length, now: mean(during), then: mean(before), difference, clear: Math.abs(difference) >= least && Math.abs(difference) > 2.2 * noise }
}
const escape = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
// What a clear result can become: a goal for the measure it was looked at with, at the level of those days.
const goalOf = { productive: ['1.03', 'min'], sleep: ['3.01', 'min'], screens: ['2.05', 'max'], sport: ['1.04', 'min'], family: ['2.01', 'min'] }
const asGoal = (measure, hours) => goalOf[measure] ? { type: 'activity', schedule: 'daily', activityId: goalOf[measure][0], direction: goalOf[measure][1], target: Math.max(15, 15 * Math.round(hours * 4)) } : null
// The same days and more of them, against as many before the first one. Only right after the end, or there would be a gap.
const longer = ({ start, days }, today) => { const next = lengths[lengths.indexOf(days) + 1]; return next && today - (start + days) <= 3 ? next : null }
function render(facts, list, change, openGoal) {
  const el = id => document.getElementById(id), one = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), today = facts.today()
  // In the language of the moment: what is chosen here becomes the person's own text.
  el('experimentName').onfocus = () => { el('experimentIdeas').innerHTML = ideas.map(idea => `<option value="${escape(window.lifeLanguage.translate(idea))}"></option>`).join('') }
  el('experimentMeasure').innerHTML = Object.entries(measures).map(([key, [name]]) => `<option value="${key}">${name}</option>`).join('')
  const busy = list.some(e => today < e.start + e.days), latest = list.filter(e => today >= e.start + e.days).sort((a, b) => b.start + b.days - a.start - a.days)[0]
  el('experimentList').innerHTML = [...list].reverse().map(e => {
    const [name, unit] = measures[e.measure], r = result(facts, e), lower = e.measure === 'screens', day = Math.min(e.days, Math.max(0, today - e.start))
    const good = r.difference > 0 !== lower, amount = r.difference === undefined ? '' : (r.difference > 0 ? '+' : '−') + one(Math.abs(r.difference)) + unit
    const verdict = !r.done ? `Day ${Math.min(e.days, day + 1)} of ${e.days}. The result comes at the end.` : !r.enough ? `Too few full days to tell: ${r.during} during and ${r.before} before.` :
      !r.clear ? e.days === 7 ? 'No clear difference in one week. Try it for two more, or something else.' : 'No clear difference. You can leave it, or try something else.' : good ? 'Better during these days. See whether it lasts.' : 'Worse during these days. You can leave it out.'
    // Something else that was different in those days, and could be the reason.
    const off = [[e.start, e.start + e.days], [e.start - e.days, e.start]].map(([from, to]) => { let n = 0; for (let d = from; d < to; d++) n += facts.dayOff(d) ? 1 : 0; return n })
    const other = r.done && r.enough && off[0] !== off[1] ? `<small>Days off: ${off[1]} before, ${off[0]} during. That can explain part of it.</small>` : ''
    const more = longer(e, today), step = (what, text, main) => `<button type="button" class="btn${main ? ' primary' : ''}" data-${what}="${e.id}">${text}</button>`
    const next = e !== latest || busy && !(r.enough && r.clear && good) ? '' : `<div class="buttons experiment-next" role="group" aria-label="What next?">${r.enough && r.clear && good ? step('goal', 'Make it a goal', true) : ''}${busy ? '' : more ? step('longer', `Go on: ${more / 7} weeks in all`, !(r.enough && r.clear)) : step('again', 'Try it again', !(r.enough && r.clear))}${busy ? '' : step('other', 'Try something else')}</div>`
    return `<li data-tone="${!r.done || !r.enough || !r.clear ? 'open' : good ? 'good' : 'bad'}"><div class="heading"><div><b translate="no">${escape(e.name)}</b><small>${facts.fmt(e.start)} – ${facts.fmt(e.start + e.days - 1)}</small></div><button type="button" class="btn quiet" data-remove="${e.id}" aria-label="Remove ${escape(e.name)}">×</button></div>
    ${r.done ? '' : `<div class="experiment-bar"><i style="width:${100 * day / e.days}%"></i></div>`}<p>${verdict}</p>${r.done && r.enough ? `<small>${name}: ${one(r.then)}${unit} before, ${one(r.now)}${unit} during (${amount}), from ${r.before} and ${r.during} full days.</small>` : ''}${other}${r.done && r.enough && r.clear ? '<small>One comparison is not proof.</small>' : ''}${next}</li>`
  }).join('') || '<li class="small">Nothing tried yet. Pick one thing from Do more or Do less in Insights and test it.</li>'
  el('experimentList').onclick = event => {
    const { remove, goal, longer: more, again, other } = event.target.dataset ?? {}, of = id => list.find(e => e.id === id), id = Date.now().toString(36)
    if (remove) change(list.filter(e => e.id !== remove))
    else if (goal) openGoal(asGoal(of(goal).measure, result(facts, of(goal)).now))
    else if (more) change([...list, { ...of(more), id, days: longer(of(more), today) }])
    else if (again) change([...list, { ...of(again), id, start: today }])
    else if (other) el('experimentName').focus()
  }
  const running = list.find(e => today < e.start + e.days)
  el('experimentNote').textContent = running ? 'One change at a time: with two at once you cannot tell which one it was.' : ''
  el('experimentForm').onsubmit = event => {
    event.preventDefault()
    const name = el('experimentName').value.trim()
    if (!name) { el('experimentNote').textContent = 'Write down what you want to try.'; el('experimentName').focus(); return }
    el('experimentName').value = ''
    change([...list, { id: Date.now().toString(36), name: name.slice(0, 80), start: today, days: Number(el('experimentDays').value), measure: el('experimentMeasure').value }])
  }
}
// The experiment that is running now, if any, and a new one that starts today.
const running = (list, today) => list.find(e => today >= e.start && today < e.start + e.days) ?? null
const begin = (name, today, days, measure) => ({ id: Date.now().toString(36), name: name.slice(0, 80), start: today, days, measure })
return { read, result, render, running, begin }
})()
