// The weekly and monthly review in Insights: the figures of the period against the one before, and a few taps on what they cannot show.
// It adds to review.js, which reads the answers. Fetched with Insights.
Object.assign(window.lifeReview, (() => {
'use strict'
const { read, barriers, focuses, levels, monday } = window.lifeReview
const el = id => document.getElementById(id)
const one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const MILESTONES = [7, 30, 90, 180, 365, 730, 1095, 1825, 3650]
const BEHIND = 4   // reviews without a barrier, after it was named three times
function period(facts, kind, back) {
  if (kind === 'week') { const from = monday(facts, facts.today()) - 7 * back; return { key: 'w' + from, from, to: from + 6, before: [from - 7, from - 1], name: `${facts.fmt(from)} – ${facts.fmt(from + 6)}` } }
  const now = facts.date(facts.today()), start = n => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back + n, 1) / 864e5, from = start(0)
  return { key: 'm' + facts.iso(from).slice(0, 7), from, to: start(1) - 1, before: [start(-1), from - 1], name: facts.date(from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
}
const measures = [
  ['What mattered got done', (row, facts) => facts.result(row.day) === null ? NaN : 25 * facts.result(row.day), '%'], ['Daily rating', row => row.rating, '%'], ['Productive', row => row.productive, ' h'], ['Sleep', row => row.sleep, ' h'], ['Family', row => row.family, ' h'],
  ['Learning and reading', row => row.learning + row.reading, ' h'], ['Discipline', row => row.discipline, '']
]
function figures(rows, span, facts = { result: () => null }) {
  const within = (from, to) => rows.filter(row => row.day >= from && row.day <= to), now = within(span.from, span.to), before = within(...span.before)
  const list = measures.map(([name, value, unit]) => { const at = days => mean(days.map(row => value(row, facts)).filter(Number.isFinite)); return { name, unit, now: at(now), before: at(before) } })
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
function milestone(days) { const reached = MILESTONES.filter(n => n <= days).at(-1) ?? 0, next = MILESTONES.find(n => n > days); return { days, reached, next, share: next ? (days - reached) / (next - reached) : 1 } }

let kind = 'week', back = null
// `weekly`: what weekly-review.js needs for the answers of a week.
function render(facts, reviews, change, weekly) {
  const rows = facts.rows(); el('reviewBlock').hidden = !rows.length; if (!rows.length) return
  // On Sunday the week is up for review, before that the last full one is.
  const usual = kind === 'week' ? (facts.date(facts.today()).getUTCDay() === 0 ? 0 : 1) : 1
  const at = back ?? usual, span = period(facts, kind, at), answer = reviews[span.key] ?? {}, { days, list } = figures(rows, span, facts)
  const again = (nextKind, nextBack) => { kind = nextKind; back = nextBack; render(facts, reviews, change, weekly) }
  for (const [id, name] of [['reviewWeek', 'week'], ['reviewMonth', 'month']]) { el(id).setAttribute('aria-pressed', kind === name); el(id).onclick = () => again(name, null) }
  el('reviewPeriod').textContent = span.name
  el('reviewEarlier').disabled = span.before[1] < rows[0].day; el('reviewEarlier').onclick = () => again(kind, at + 1)
  el('reviewLater').disabled = at === 0; el('reviewLater').onclick = () => again(kind, at - 1)
  // This period above the one before, on one scale.
  const bars = ({ now, before }) => {
    const rows = before === null ? [['Now', now]] : [['Now', now], ['Before', before]], most = Math.max(...rows.map(([, value]) => value), 0) || 1
    return `<div class="goal-bar" aria-hidden="true">${rows.map(([name]) => `<span class="goal-name">${name}</span>`).join('')}<div class="goal-plot">${rows.map(([, value]) => `<span class="goal-track"><span style="width:${100 * Math.max(0, value) / most}%"></span></span>`).join('')}</div></div>`
  }
  // The goals that this week reached, next to the week before.
  const goalTile = () => {
    const now = kind === 'week' && window.lifeWeekly.goalsReached(facts, rows, span.from), before = now && window.lifeWeekly.goalsReached(facts, rows, span.from - 7), moved = before ? now.met - before.met : null
    return now ? `<div><span>Goals reached</span><b>${now.met} of ${now.of}</b>${bars({ now: now.met, before: before?.met ?? null })}<small>${moved === null ? 'nothing to compare yet' : moved ? `${moved > 0 ? '▲ +' : '▼ −'}${Math.abs(moved)}` : 'as before'}</small></div>` : ''
  }
  el('reviewFigures').innerHTML = days ? list.filter(item => item.now !== null).map(item => {
    const step = item.before === null ? null : Math.round(10 * item.now) / 10 - Math.round(10 * item.before) / 10
    return `<div><span>${item.name}</span><b>${one(item.now)}${item.unit}</b>${bars(item)}<small>${step === null ? 'nothing to compare yet' : Math.abs(step) < .05 ? 'as before' : `${step > 0 ? '▲ +' : '▼ −'}${one(Math.abs(step))}${item.unit}${item.unit !== '%' && item.before > 0 && Math.round(100 * step / item.before) ? ` · ${step > 0 ? '+' : '−'}${Math.round(Math.abs(100 * step / item.before))}%` : ''}`}</small></div>` }).join('') + goalTile() : '<p class="small">No fully logged day in this time.</p>'
  el('reviewDays').textContent = `Averages per day from ${days} fully logged ${days === 1 ? 'day' : 'days'}, against the ${kind} before.`
  const { reviewed, often, behind } = patterns(reviews)
  el('reviewPatterns').innerHTML = [
    ...often.slice(0, 2).map(([name, n, weeks]) => `<li><i class="review-dots" aria-hidden="true">${weeks.map(hit => `<u${hit ? ' class="hit"' : ''}></u>`).join('')}</i><span><b>${barriers[name]}</b> got in the way in ${n} of the last ${reviewed} weeks reviewed.</span></li>`),
    ...behind.map(name => `<li class="behind"><span><b>${barriers[name]}</b> is behind you: not once in the last ${BEHIND} weeks reviewed.</span></li>`)].join('')
  const mark = milestone(rows.length)
  el('milestoneText').textContent = mark.next ? `${mark.days} days logged · ${mark.next - mark.days} to the ${mark.next}-day milestone` : `${mark.days} days logged · every milestone reached`
  el('milestoneBar').style.width = 100 * mark.share + '%'
  el('reviewStatus').textContent = ''
  const form = el('reviewForm'); form.reset()
  for (const name of ['proud', 'change', 'learned', 'plan', 'focus', 'focus2']) form.elements[name].value = answer[name] ?? ''
  for (const name of ['family', 'rest']) form.elements[name].value = answer[name] ?? ''
  for (const box of form.querySelectorAll('[name=barrier]')) box.checked = !!answer.barriers?.[box.value]
  // The plan of the review before, to look back at. It is the person's own text, so it is never translated.
  const planned = reviews[period(facts, kind, at + 1).key]?.plan
  el('reviewPlanned').hidden = !planned; el('reviewPlannedText').textContent = planned ?? ''
  el('reviewDone').textContent = reviews[span.key] ? 'Reviewed' : ''
  // The answers from the log. A choice here is saved with everything that is filled in below.
  el('weekAnswers').hidden = kind !== 'week'
  if (kind === 'week') window.lifeWeekly.render(el('weekAnswers'), facts, reviews, span.from, { ...weekly, running: span.to >= facts.today(), chosen: [answer.focus, answer.focus2], choose: key => {
    const taken = [form.elements.focus.value, form.elements.focus2.value].filter(Boolean), next = taken.includes(key) ? taken.filter(name => name !== key) : [...taken, key].slice(0, 2)
    form.elements.focus.value = next[0] ?? ''; form.elements.focus2.value = next[1] ?? ''
    form.requestSubmit(); el('weekAnswers').querySelector(`[data-choose="${key}"]`)?.focus({ preventScroll: true })
  } })
  form.onsubmit = event => {
    event.preventDefault()
    const level = name => form.elements[name].value === '' ? null : Number(form.elements[name].value)
    const next = { proud: form.elements.proud.value, change: form.elements.change.value, learned: form.elements.learned.value, plan: form.elements.plan.value, focus: form.elements.focus.value || form.elements.focus2.value, focus2: form.elements.focus.value ? form.elements.focus2.value : '', family: level('family'), rest: level('rest'), barriers: Object.fromEntries([...form.querySelectorAll('[name=barrier]:checked')].map(box => [box.value, true])) }
    const all = { ...reviews }; delete all[span.key]; Object.assign(all, read({ [span.key]: next }))
    change(all); render(facts, all, change, weekly); el('reviewStatus').textContent = 'Saved.'
  }
}
function fillForm() {
  const taps = (name, label) => `<fieldset><legend>${label}</legend>${levels.map((level, i) => `<label class="review-tap"><input type="radio" name="${name}" value="${i}"><span>${level}</span></label>`).join('')}</fieldset>`
  el('reviewTaps').innerHTML = taps('family', 'Family time, apart from the hours') + taps('rest', 'Did free time leave you rested?') +
    `<fieldset><legend>What got in the way?</legend>${Object.entries(barriers).map(([key, name]) => `<label class="review-tap"><input type="checkbox" name="barrier" value="${key}"><span>${name}</span></label>`).join('')}</fieldset>`
  for (const id of ['reviewFocus', 'reviewFocus2']) el(id).insertAdjacentHTML('beforeend', Object.entries(focuses).map(([key, name]) => `<option value="${key}">${name}</option>`).join(''))
}
fillForm()
return { period, figures, patterns, milestone, render }
})())
