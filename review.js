// The weekly and monthly review: the figures of the period against the one before, and a few taps on what they cannot show.
// Good family time, real rest and what got in the way are kept apart from the hours, and never change a rating.
window.lifeReview = (() => {
'use strict'
const el = id => document.getElementById(id)
const one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const barriers = { tired: 'Too little sleep', work: 'Too much work', phone: 'Phone and screens', plan: 'No clear plan', others: 'Other people’s requests', health: 'Not feeling well', travel: 'Travel', motivation: 'No motivation' }
const focuses = { workCreation: 'Work & creation', sleep: 'Sleep', family: 'Family', sport: 'Sport', reading: 'Reading', learning: 'Learning', discipline: 'Discipline' }
const levels = ['Poor', 'Fair', 'Good', 'Great']
const MILESTONES = [7, 30, 90, 180, 365, 730, 1095, 1825, 3650]
const BEHIND = 4   // reviews without a barrier, after it was named three times

// period key ('w' and the Monday, 'm' and the month) -> what was answered
function read(saved) {
  const result = {}
  for (const [key, value] of Object.entries(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {})) {
    if (!/^(w\d{1,6}|m\d{4}-\d\d)$/.test(key) || !value || typeof value !== 'object') continue
    const answer = {}
    for (const text of ['proud', 'change']) if (typeof value[text] === 'string' && value[text].trim()) answer[text] = value[text].trim().slice(0, 300)
    for (const level of ['family', 'rest']) if (Number.isInteger(value[level]) && value[level] >= 0 && value[level] < levels.length) answer[level] = value[level]
    if (Object.hasOwn(focuses, value.focus)) answer.focus = value.focus
    const named = Object.keys(barriers).filter(name => value.barriers?.[name] === true)
    if (named.length) answer.barriers = Object.fromEntries(named.map(name => [name, true]))
    if (Object.keys(answer).length) result[key] = answer
  }
  return result
}
const monday = (facts, day) => day - (facts.date(day).getUTCDay() + 6) % 7
function period(facts, kind, back) {
  if (kind === 'week') { const from = monday(facts, facts.today()) - 7 * back; return { key: 'w' + from, from, to: from + 6, before: [from - 7, from - 1], name: `${facts.fmt(from)} – ${facts.fmt(from + 6)}` } }
  const now = facts.date(facts.today()), start = n => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back + n, 1) / 864e5, from = start(0)
  return { key: 'm' + facts.iso(from).slice(0, 7), from, to: start(1) - 1, before: [start(-1), from - 1], name: facts.date(from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
}
const measures = [
  ['Daily rating', row => row.rating, '%'], ['Productive', row => row.productive, ' h'], ['Sleep', row => row.sleep, ' h'], ['Family', row => row.family, ' h'],
  ['Learning and reading', row => row.learning + row.reading, ' h'], ['Discipline', row => row.discipline, '']
]
function figures(rows, span) {
  const within = (from, to) => rows.filter(row => row.day >= from && row.day <= to), now = within(span.from, span.to), before = within(...span.before)
  const list = measures.map(([name, value, unit]) => { const at = days => mean(days.map(value).filter(Number.isFinite)); return { name, unit, now: at(now), before: at(before) } })
  return { days: now.length, list }
}
// A barrier that came up in three reviews or more, and in none of the last four weeks reviewed since, is behind you.
function patterns(reviews) {
  const weeks = Object.keys(reviews).filter(key => key[0] === 'w').sort((a, b) => a.slice(1) - b.slice(1)).map(key => reviews[key])
  const recent = weeks.slice(-12), count = (list, name) => list.filter(week => week.barriers?.[name]).length
  const often = Object.keys(barriers).map(name => [name, count(recent, name), recent.map(week => !!week.barriers?.[name])]).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])
  const behind = Object.keys(barriers).filter(name => count(weeks, name) >= 3 && weeks.length > BEHIND && !count(weeks.slice(-BEHIND), name))
  return { reviewed: recent.length, often: often.filter(([name]) => !behind.includes(name)), behind }
}
// Good family time and rest over the last twelve weeks: the height of a bar is the hours, its colour how it felt.
function weeks(facts, reviews) {
  const rows = facts.rows(), now = monday(facts, facts.today())
  return Array.from({ length: 12 }, (_, i) => {
    const from = now - 7 * (11 - i), hours = rows.filter(row => row.day >= from && row.day < from + 7).map(row => row.family), answer = reviews['w' + from] ?? {}
    return { from, hours: mean(hours), family: answer.family ?? null, rest: answer.rest ?? null }
  })
}
function felt(facts, reviews) {
  const list = weeks(facts, reviews), known = list.filter(week => week.family !== null || week.rest !== null)
  if (known.length < 3) return ''
  const most = Math.max(...list.map(week => week.hours ?? 0), .5), say = level => level === null ? 'not answered' : levels[level]
  const cell = (week, level, height, words) => `<span title="${facts.fmt(week.from)}: ${words}"><i data-level="${level ?? ''}" style="height:${height}%"></i></span>`
  const row = (name, cells) => `<div class="felt-row"><b>${name}</b><div role="img" aria-label="${name}, the last twelve weeks">${cells}</div></div>`
  const answered = list.filter(week => week.family !== null && week.hours !== null), good = answered.filter(week => week.family >= 2), poor = answered.filter(week => week.family < 2)
  // Do good weeks have more hours? Only said with three weeks of each.
  const [a, b] = [good, poor].map(part => mean(part.map(week => week.hours))), more = Math.min(good.length, poor.length) >= 3 ? `Family time was good in weeks of ${one(a)} h a day, and less good in weeks of ${one(b)} h.` : ''
  return `<h3>How it felt</h3>${row('Family', list.map(week => cell(week, week.family, week.hours === null ? 0 : Math.max(6, 100 * week.hours / most), week.hours === null ? 'no full day' : `${one(week.hours)} h a day · ${say(week.family)}`)).join(''))}${row('Rest', list.map(week => cell(week, week.rest, week.rest === null ? 0 : 100 * (week.rest + 1) / levels.length, say(week.rest))).join(''))}
    <p class="felt-key">${levels.map((level, i) => `<span><i data-level="${i}"></i>${level}</span>`).join('')}<span><i data-level=""></i>Not answered</span></p>${more ? `<p class="small">${more}</p>` : ''}`
}
function milestone(days) { const reached = MILESTONES.filter(n => n <= days).at(-1) ?? 0, next = MILESTONES.find(n => n > days); return { days, reached, next, share: next ? (days - reached) / (next - reached) : 1 } }

let kind = 'week', back = null
function render(facts, reviews, change) {
  const rows = facts.rows(); el('reviewBlock').hidden = !rows.length; if (!rows.length) return
  // On Sunday the week is up for review, before that the last full one is.
  const usual = kind === 'week' ? (facts.date(facts.today()).getUTCDay() === 0 ? 0 : 1) : 1
  const at = back ?? usual, span = period(facts, kind, at), answer = reviews[span.key] ?? {}, { days, list } = figures(rows, span)
  const again = (nextKind, nextBack) => { kind = nextKind; back = nextBack; render(facts, reviews, change) }
  for (const [id, name] of [['reviewWeek', 'week'], ['reviewMonth', 'month']]) { el(id).setAttribute('aria-pressed', kind === name); el(id).onclick = () => again(name, null) }
  el('reviewPeriod').textContent = span.name
  el('reviewEarlier').disabled = span.before[1] < rows[0].day; el('reviewEarlier').onclick = () => again(kind, at + 1)
  el('reviewLater').disabled = at === 0; el('reviewLater').onclick = () => again(kind, at - 1)
  // This period above the one before, on one scale.
  const bars = ({ now, before }) => {
    const rows = before === null ? [['Now', now]] : [['Now', now], ['Before', before]], most = Math.max(...rows.map(([, value]) => value), 0) || 1
    return `<div class="goal-bar" aria-hidden="true">${rows.map(([name]) => `<span class="goal-name">${name}</span>`).join('')}<div class="goal-plot">${rows.map(([, value]) => `<span class="goal-track"><span style="width:${100 * Math.max(0, value) / most}%"></span></span>`).join('')}</div></div>`
  }
  el('reviewFigures').innerHTML = days ? list.filter(item => item.now !== null).map(item => {
    const step = item.before === null ? null : Math.round(10 * item.now) / 10 - Math.round(10 * item.before) / 10
    return `<div><span>${item.name}</span><b>${one(item.now)}${item.unit}</b>${bars(item)}<small>${step === null ? 'nothing to compare yet' : Math.abs(step) < .05 ? 'as before' : `${step > 0 ? '▲ +' : '▼ −'}${one(Math.abs(step))}${item.unit}`}</small></div>` }).join('') : '<p class="small">No fully logged day in this time.</p>'
  el('reviewDays').textContent = `Averages per day from ${days} fully logged ${days === 1 ? 'day' : 'days'}, against the ${kind} before.`
  const { reviewed, often, behind } = patterns(reviews)
  el('reviewPatterns').innerHTML = [
    ...often.slice(0, 2).map(([name, n, weeks]) => `<li><i class="review-dots" aria-hidden="true">${weeks.map(hit => `<u${hit ? ' class="hit"' : ''}></u>`).join('')}</i><span><b>${barriers[name]}</b> got in the way in ${n} of the last ${reviewed} weeks reviewed.</span></li>`),
    ...behind.map(name => `<li class="behind"><span><b>${barriers[name]}</b> is behind you: not once in the last ${BEHIND} weeks reviewed.</span></li>`)].join('')
  el('reviewFelt').innerHTML = felt(facts, reviews)
  const mark = milestone(rows.length)
  el('milestoneText').textContent = mark.next ? `${mark.days} days logged · ${mark.next - mark.days} to the ${mark.next}-day milestone` : `${mark.days} days logged · every milestone reached`
  el('milestoneBar').style.width = 100 * mark.share + '%'
  el('reviewStatus').textContent = ''
  const form = el('reviewForm'); form.reset()
  for (const name of ['proud', 'change', 'focus']) form.elements[name].value = answer[name] ?? ''
  for (const name of ['family', 'rest']) form.elements[name].value = answer[name] ?? ''
  for (const box of form.querySelectorAll('[name=barrier]')) box.checked = !!answer.barriers?.[box.value]
  el('reviewDone').textContent = reviews[span.key] ? 'Reviewed' : ''
  form.onsubmit = event => {
    event.preventDefault()
    const level = name => form.elements[name].value === '' ? null : Number(form.elements[name].value)
    const next = { proud: form.elements.proud.value, change: form.elements.change.value, focus: form.elements.focus.value, family: level('family'), rest: level('rest'), barriers: Object.fromEntries([...form.querySelectorAll('[name=barrier]:checked')].map(box => [box.value, true])) }
    const all = { ...reviews }; delete all[span.key]; Object.assign(all, read({ [span.key]: next }))
    change(all); render(facts, all, change); el('reviewStatus').textContent = 'Saved.'
  }
}
// The goal chosen in the last review, shown where the day is planned.
function focusLine(facts, reviews) {
  const last = Object.keys(reviews).filter(key => key[0] === 'w' && Number(key.slice(1)) >= monday(facts, facts.today()) - 7).sort((a, b) => b.slice(1) - a.slice(1)).map(key => reviews[key]).find(answer => answer.focus)
  return last ? { key: last.focus, name: focuses[last.focus], change: last.change ?? '' } : null
}
function fillForm() {
  const taps = (name, label) => `<fieldset><legend>${label}</legend>${levels.map((level, i) => `<label class="review-tap"><input type="radio" name="${name}" value="${i}"><span>${level}</span></label>`).join('')}</fieldset>`
  el('reviewTaps').innerHTML = taps('family', 'Family time, apart from the hours') + taps('rest', 'Did free time leave you rested?') +
    `<fieldset><legend>What got in the way?</legend>${Object.entries(barriers).map(([key, name]) => `<label class="review-tap"><input type="checkbox" name="barrier" value="${key}"><span>${name}</span></label>`).join('')}</fieldset>`
  el('reviewFocus').insertAdjacentHTML('beforeend', Object.entries(focuses).map(([key, name]) => `<option value="${key}">${name}</option>`).join(''))
}
fillForm()
return { read, period, figures, patterns, weeks, milestone, render, focusLine }
})()
