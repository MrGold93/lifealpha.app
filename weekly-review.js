// The answers of the weekly review, worked out from the log: what improved, what got worse, what seems to have contributed, and
// what to change next week. The person chooses one or two of them, and the review of the week after shows what became of it.
// review.js keeps the choices, as `focus` and `focus2` of the week. Fetched with Insights.
window.lifeWeekly = (() => {
'use strict'
const NEEDED = 4, MOST = 3         // full days a week needs to be compared, and lines in one answer
const CHANGE = .05, GOAL = .01     // a smaller change than 5% is no change, and this close to a goal counts as there
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 }), step = n => Math.round(10 * n) / 10
// key of the choice -> name, unit, value of a day, goal a day (null: none); `less`: a limit
const areas = {
  workCreation: ['Work & creation', ' h', row => row.work], sleep: ['Sleep', ' h', row => row.sleep], family: ['Family', ' h', row => row.family], sport: ['Sport', ' h', row => row.sport],
  reading: ['Reading', ' h', row => row.reading], learning: ['Learning', ' h', row => row.learning], discipline: ['Discipline', '', row => row.discipline], screens: ['Screens + gaming', ' h', row => row.screens, true]
}
const others = { rating: ['Daily rating', '%', row => row.rating], productive: ['Productive time', ' h', row => row.productive] }
const goalOf = (facts, key) => key === 'discipline' ? facts.disciplineGoal() || null : facts.goal(key === 'screens' ? 'screen' : key) > 0 ? facts.goal(key === 'screens' ? 'screen' : key) / 7 : null
const within = (rows, from, to) => rows.filter(row => row.day >= from && row.day <= to)
const reaches = (value, goal, less) => less ? value <= goal * (1 + GOAL) : value >= goal * (1 - GOAL)

// One measure in a week and in the week before. way: 1 better, -1 worse, 0 about the same, null: nothing to compare.
function compare(facts, key, rows, from) {
  const [name, unit, value, less = false] = { ...areas, ...others }[key], at = start => { const list = within(rows, start, start + 6).map(value).filter(Number.isFinite); return list.length >= NEEDED ? mean(list) : null }
  const now = at(from), before = at(from - 7), goal = Object.hasOwn(areas, key) ? goalOf(facts, key) : null
  const moved = now === null || before === null ? null : step(now) - step(before), share = moved === null ? null : Math.abs(moved) / Math.max(Math.abs(before), .5)
  return { key, name, unit, less, now, before, goal, moved, share, way: moved === null ? null : Math.abs(moved) < .05 || share < CHANGE ? 0 : (moved > 0) !== less ? 1 : -1, met: goal === null || now === null ? null : reaches(now, goal, less) }
}
// How many of the weekly goals were reached in the week that begins on `from`.
function goalsReached(facts, rows, from) {
  const list = Object.keys(areas).map(key => compare(facts, key, rows, from)).filter(item => item.met !== null)
  return list.length ? { met: list.filter(item => item.met).length, of: list.length } : null
}
// Habits that were there on two days more or fewer than the week before, and point the same way as their result did.
function contributed(measures, links, days, from) {
  const result = { rating: 'rating', productive: 'productive', next: 'productive', discipline: 'discipline' }
  return links.flatMap(link => {
    const count = start => days.filter(d => d.day >= start && d.day < start + 7 && link.factor.value(d) >= link.side.high).length, now = count(from), before = count(from - 7)
    const way = measures.find(item => item.key === result[link.key])?.way
    return Math.abs(now - before) >= 2 && way && Math.sign(now - before) * Math.sign(link.change) === way ? [{ link, now, before, way, size: Math.abs(now - before) * link.t }] : []
  }).sort((a, b) => b.size - a.size).slice(0, MOST)
}
// What is short of its goal: first what slipped, then the largest gap. Work is only ever suggested upwards.
function suggested(measures) {
  return measures.filter(item => item.met === false).map(item => ({ ...item, gap: Math.abs(item.goal - item.now) / item.goal })).sort((a, b) => (b.way === -1) - (a.way === -1) || b.gap - a.gap).slice(0, MOST)
}
// What was chosen in the review of the week before, and how this week went.
function followed(facts, rows, reviews, from) {
  const answer = reviews['w' + (from - 7)] ?? {}
  return [answer.focus, answer.focus2].filter(key => Object.hasOwn(areas, key ?? '')).map(key => compare(facts, key, rows, from))
}
// Over all weeks: how many choices were followed by a better week, or a goal that was reached.
function record(facts, rows, reviews, until) {
  const all = Object.keys(reviews).filter(key => key[0] === 'w' && Number(key.slice(1)) + 7 <= until).flatMap(key => followed(facts, rows, reviews, Number(key.slice(1)) + 7)).filter(item => item.way !== null)
  return { of: all.length, good: all.filter(item => item.way === 1 || item.met).length }
}

// box: where the answers go · links, days: of the performance drivers · gap(now, goal, less): a text · choose(key): takes or drops a choice
function render(box, facts, reviews, from, { links, days, gap, habitName, chosen, choose, running }) {
  const rows = facts.rows(), measures = [...Object.keys(others), ...Object.keys(areas)].map(key => compare(facts, key, rows, from)), known = measures.some(item => item.way !== null)
  const line = (item, text, tone) => `<li data-tone="${tone}"><b>${item.name}</b><span>${text}</span></li>`
  const change = item => `${one(step(item.before))} → ${one(step(item.now))}${item.unit}`
  const sorted = way => measures.filter(item => item.way === way).sort((a, b) => b.share - a.share).slice(0, MOST).map(item => line(item, change(item), way === 1 ? 'good' : 'bad'))
  const list = (title, lines, none) => `<section><h3>${title}</h3><ul>${lines.join('') || `<li class="small">${none}</li>`}</ul></section>`
  const past = followed(facts, rows, reviews, from), { of, good } = record(facts, rows, reviews, from)
  const verdict = item => item.way === null ? 'Too few full days to tell.' : item.met ? 'Goal reached.' : item.way === 1 ? 'Better than the week before.' : item.way === 0 ? running ? 'No change so far.' : 'No change.' : 'Further away than the week before.'
  const before = past.length ? `<section class="week-followed"><h3>What you chose for this week</h3><ul>${past.map(item => line(item, item.way === null ? verdict(item) : `<span>${change(item)}</span> · <span>${verdict(item)}</span>`, item.way === null || item.way === 0 && !item.met ? 'open' : item.way === 1 || item.met ? 'good' : 'bad')).join('')}</ul>${of > past.length ? `<p class="small">${good} of ${of} choices so far were followed by a better week or a goal reached.</p>` : ''}</section>` : ''
  const off = start => Array.from({ length: 7 }, (_, i) => start + i).filter(facts.dayOff).length, [offNow, offBefore] = [off(from), off(from - 7)]
  const causes = contributed(measures, links, days, from).map(({ link, now, before, way }) => line({ name: habitName(link) }, `${now} days, ${before} the week before`, way === 1 ? 'good' : 'bad'))
  if (known && offNow !== offBefore) causes.push(line({ name: 'Days off' }, `${offNow} days, ${offBefore} the week before`, 'open'))
  const steps = suggested(measures), taken = chosen.filter(Boolean)
  const choices = steps.map(item => `<li data-tone="open"><b>${item.name}</b><span>${item.key === 'discipline' ? `Goal ${one(item.goal)} a day, now ${one(step(item.now))}` : gap(item.now, item.goal, item.less)}</span>
    <button type="button" class="btn week-choice" data-choose="${item.key}" aria-pressed="${taken.includes(item.key)}"${taken.length > 1 && !taken.includes(item.key) ? ' disabled' : ''} aria-label="Choose: ${item.name}">${taken.includes(item.key) ? '✓ Chosen' : 'Choose'}</button></li>`)
  const few = `Two weeks with at least ${NEEDED} full days each are needed.`
  box.innerHTML = before + `<div class="week-answers">${list('What improved?', sorted(1), known ? 'Nothing clear this week.' : few)}${list('What got worse?', sorted(-1), known ? 'Nothing. Well done.' : few)}
    ${list('What seems to have contributed?', causes, known ? 'None of your known habits changed enough to explain it.' : few)}${list('What do I change next week?', choices, measures.some(item => item.met !== null) ? 'All goals reached. Keep the week as it is.' : few)}</div>
    <p class="small">${causes.length ? 'What contributed comes from your performance drivers, and is no proof of a cause. ' : ''}${choices.length ? 'Choose one or two. The next review shows what became of them.' : ''}</p>`
  box.onclick = event => { const key = event.target.closest?.('[data-choose]')?.dataset.choose; if (key) choose(key) }
}
return { compare, goalsReached, contributed, suggested, followed, record, render }
})()
