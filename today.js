// Key figures of the Dashboard: the balance score and eight averages of the last 7 days, each with its days, its goal and the
// 7 days before, and the one step for today.
window.lifeToday = (() => {
'use strict'
const NEEDED = 3   // days with a value, on each side
const mean = list => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : null
const one = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const whole = n => String(Math.round(n))
// `giveWay`: the activities that the person lets give way, by their codes. `plan`: from plan.js, or null. `own`: the text the person wrote for this week, if any.
function html(facts, date, { weights, plan, own, giveWay = null, escapeText = String }) {
  const rows = facts.rows(date), end = rows.at(-1)?.day
  if (end === undefined) return ''
  const days = last => Array.from({ length: 7 }, (_, i) => last - i)
  const average = value => last => { const list = days(last).map(value).filter(Number.isFinite); return list.length >= NEEDED ? mean(list) : null }
  const byDay = new Map(rows.map(row => [row.day, row]))
  const balance = last => window.lifeBalance.total(window.lifeBalance.week(facts, rows, last), weights)
  const weekday = day => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][facts.date(day).getUTCDay()]
  // name, value of one day, text, unit, goal a day, the page and the part of it where it leads, an empty one opens Daily input; `less`: the goal is a limit, `daily`: the goal is meant for every day
  const of = value => day => byDay.has(day) ? value(byDay.get(day)) : null, aDay = key => facts.goal(key) > 0 ? facts.goal(key) / 7 : null
  let goals = 0, reached = 0
  const moved = (text, now, before, less) => {
    if (now === null || before === null) return ''
    const change = Number(text(now)) - Number(text(before)), same = Math.abs(change) < .05
    return `<b data-way="${same ? 'same' : change > 0 === !less ? 'up' : 'down'}">${same ? '=' : change > 0 ? '▲' : '▼'} <span>was ${text(before)}</span></b>`
  }
  const tiles = [
    ['Daily rating', of(row => row.rating), whole, '%', null, '#ratings', 'dailyRatingsChart'],
    ['What got done', day => { const n = facts.result(day); return n === null ? null : 25 * n }, whole, '%', null, '#insights', 'resultsDetail'],
    ['Work / Creation', of(row => row.work), one, ' h', aDay('workCreation'), '#insights', 'execKpiTitle'],
    ['Sleep', of(row => row.sleep), one, ' h', facts.sleepGoal(), '#insights', 'execKpiTitle', { daily: true }],
    ['Discipline', of(row => row.discipline), whole, '', facts.disciplineGoal(), '#focus', 'disciplineTrend', { daily: true }],
    ['Family time', of(row => row.family), one, ' h', aDay('family'), '#insights', 'execKpiTitle'],
    ['Screens + gaming', of(row => row.screens), one, ' h', aDay('screen'), '#insights', 'execKriTitle', { less: true }],
    ['Morning energy', day => facts.energy(day), one, ' of 5', null, '#insights', 'energyDetail', { top: 5 }]
  ].map(([name, value, text, unit, goal, link, spot, { less, daily, top } = {}]) => {
    const now = average(value)(end), before = average(value)(end - 7), week = days(end).reverse(), list = week.map(value)
    const good = n => less ? Number(text(n)) <= Number(text(goal)) : Number(text(n)) >= Number(text(goal))
    const known = list.filter(Number.isFinite), most = top ?? (Math.max(goal ?? 0, ...known) || 1), met = goal !== null && now !== null && good(now)
    if (goal !== null && now !== null) { goals++; reached += met }
    const bars = list.map((n, i) => `<u title="${weekday(week[i])} ${facts.fmt(week[i])}: ${Number.isFinite(n) ? text(n) + unit : '–'}" style="height:${Number.isFinite(n) ? Math.max(0, 100 * n / most) : 0}%"></u>`).join('')
    return `<a class="figure ${now === null || goal === null ? '' : met ? 'met' : 'open'}" ${now === null ? 'href="#entry" data-act="checkin"' : `href="${link}" data-spot="${spot}"`}><span>${name}</span><strong>${now === null ? '–' : `${text(now)}<small>${unit}</small>`}</strong>
      <em>${now === null ? 'Enter it in Daily input' : moved(text, now, before, less)}${goal === null || now === null ? '' : `<span>${met ? '✓ ' : ''}<span>${less ? 'Limit' : 'Goal'} ${text(goal)}</span></span>`}</em>
      ${known.length ? `<div class="figure-days"><i aria-hidden="true">${goal === null ? '' : `<s style="bottom:${100 * goal / most}%"></s>`}${bars}</i><small><span>${weekday(week[0])}</span>${daily && goal !== null && now !== null ? `<span>${known.filter(good).length} of ${known.length} days</span>` : ''}<span>${weekday(end)}</span></small></div>` : ''}</a>`
  }).join('')
  const score = balance(end), cover = window.lifeBalance.coverage(window.lifeBalance.week(facts, rows, end), weights)   // a score from a few areas says so
  const summary = score === null ? '' : `<a class="today-score" href="#insights" data-spot="balanceBlock"><span>Balance score</span><strong>${whole(score)}<small>${cover.known === cover.of ? ' of 100' : ` of 100 · ${cover.known} of ${cover.of} areas`}</small></strong>${moved(whole, score, balance(end - 7))}</a>`
  const step = plan?.steps[0], figure = n => one(n) + ' h'
  // A full week as a picture: every activity that could make room, with the part that would go. The choice is the person's; the words are in Insights.
  const give = plan?.give, chosen = give?.options.find(option => option.key === giveWay), widest = Math.max(1, ...(give?.options ?? []).flatMap(option => option.parts.map(part => part.now)))
  const bar = part => `<span class="room-row"><span>${escapeText(part.name)}</span><span>${figure(part.now)} → ${figure(part.after)}</span><i aria-hidden="true" style="width:${100 * part.now / widest}%"><u style="width:${100 * part.after / part.now}%"></u></i></span>`
  const room = !give?.need ? '' : `<div class="today-room" id="todayRoom"><div class="room-head"><h3>${give.stuck ? 'Week is full' : 'What may give way?'}</h3><span>${chosen ? '✓ 168 h' : `168 h + ${figure(give.more)}`}</span></div>${give.stuck ? '<a class="btn" href="#goals">Open Goals</a>'
    : `<div class="room-options">${give.options.map(option => `<button type="button" data-act="give" data-key="${option.key}" aria-pressed="${option === chosen}">${option.parts.map(bar).join('')}</button>`).join('')}</div>`}</div>`
  const more = step && !step.less && give ? give.more : 0
  const focus = !plan ? '' : `<div class="today-step"><div><h3>Today’s focus</h3><strong>${step ? step.name : 'All goals reached'}</strong>${own ? `<p class="today-own" translate="no"></p>` : ''}</div>
    ${step ? `<div class="today-way"><small>${step.less ? 'Limit' : 'Goal'} ${figure(step.goal)} a week</small><i aria-hidden="true"><u style="width:${Math.min(100, 100 * (step.less ? step.goal / step.now : step.now / step.goal))}%"></u>${more ? `<s style="width:${100 * more / step.goal}%"></s>` : ''}</i><small><span>Now ${figure(step.now)}</span>${more ? `<b>+${figure(more)}</b>` : ''}</small></div>` : ''}<a class="btn" href="#insights" data-spot="${step ? 'stepDetail' : 'execKpiTitle'}">See why</a>${room}</div>`
  return `<section class="card" id="pgToday" aria-labelledby="todayTitle"><div class="heading"><div><h2 id="todayTitle">Last 7 days</h2><p class="small"><span>${facts.fmt(end - 6).replace(/ \d{4}$/, '')} – ${facts.fmt(end)}</span> · <span>Average a day, against the 7 days before</span>${goals ? ` · <span>${reached} of ${goals} goals reached</span>` : ''}</p></div>${summary}</div>
  <div class="figures">${tiles}</div>${focus}</section>`
}
return { html }
})()
