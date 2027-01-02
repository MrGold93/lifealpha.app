// Year in review: one year, or all history, with its activities, records and badges. progress.js fetches this file when the tab is opened.
window.yearReview = function (progress) {
'use strict'
const { ledger, number, oneDecimal, escapeText, mean, bar, stat } = progress
let rows = []   // the fully logged days
function annualReport(year, earned) {
  const period = rows.filter(r => year === 'all' || ledger.date(r.day).getUTCFullYear() === year)
  if (!period.length) return '<section class="card"><h2>Year in review</h2><p>No complete days yet. Your review appears after your first fully logged day.</p></section>'
  // All history also counts every calendar year on its own.
  const yearOf = row => ledger.date(row.day).getUTCFullYear(), logged = new Map(), quarters = new Map()
  const add = (map, key, hours) => map.set(key, (map.get(key) || 0) + hours)
  const quarterOf = row => { const date = ledger.date(row.day); return date.getUTCFullYear() + ' Q' + (Math.floor(date.getUTCMonth() / 3) + 1) }
  for (const row of period) { add(logged, yearOf(row), 24); add(quarters, quarterOf(row), 24) }
  const years = year === 'all' && logged.size > 1 ? [...logged.keys()].sort((a, b) => b - a) : []
  const times = ledger.activities.map(a => ({ name: a.name, hours: 0, screen: a.screen.key === 'on', years: new Map(), quarters: new Map() }))
  for (const row of period) for (const slot of ledger.daySlots(row.day)) {
    const time = times[slot.charCodeAt(0) - 65]
    time.hours += .5
    if (years.length) add(time.years, yearOf(row), .5)
    add(time.quarters, quarterOf(row), .5)
  }
  times.sort((a, b) => b.hours - a.hours)
  const total = period.length * 24, screen = times.filter(a => a.screen).reduce((sum, a) => sum + a.hours, 0)
  const best = period.reduce((a, b) => a.rating > b.rating ? a : b), productive = mean(period, 'productive')
  // `all` is the time logged in the same period: 24 hours for every complete day.
  const line = (name, hours, all, attributes = '') => `<tr${attributes}><th scope="row">${name}</th><td>${oneDecimal(hours / all * 24)}</td><td>${oneDecimal(hours)}</td><td>${oneDecimal(hours / all * 100)}%</td></tr>`
  // The quarters of a year, the newest first, stay closed until its name is clicked.
  const opener = name => `<button type="button" class="pg-open" data-act="quarters" aria-expanded="false" title="Show the quarters">${name}</button>`
  const byQuarter = (a, year, scale, shade) => [...quarters.keys()].filter(key => key.startsWith(year + ' ')).sort().reverse().map(key => {
    const hours = a.quarters.get(key) || 0
    return line(`<span class="pg-year-bar"${shade}>${key.slice(5)}${bar(hours / quarters.get(key) * 24 / scale)}</span>`, hours, quarters.get(key), ' class="pg-quarter" hidden')
  }).join('')
  // Every bar is the average of a day, on one scale, so that years, quarters and activities can be compared.
  const averages = (hours, days) => [...hours].map(([key, sum]) => sum / days.get(key) * 24)
  const longest = Math.max(...times.flatMap(a => [...averages(a.years, logged), ...averages(a.quarters, quarters)]))
  const byYear = a => years.map((y, i) => {
    const hours = a.years.get(y) || 0
    const shade = ` style="--shade:${100 - 60 * i / (years.length - 1)}%"`
    return line(`<span class="pg-year-bar"${shade}>${opener(y)}${bar(hours / logged.get(y) * 24 / longest)}</span>`, hours, logged.get(y)) + byQuarter(a, y, longest, shade)
  }).join('')
  const activityRows = times.filter(a => a.hours > 0).map(a => years.length
    ? `<tbody class="pg-by-year">${line(escapeText(a.name), a.hours, total)}${byYear(a)}</tbody>`
    : line(opener(escapeText(a.name)) + `<span class="pg-year-bar">Year${bar(a.hours / total)}</span>`, a.hours, total) + byQuarter(a, [...logged.keys()][0], 24, '')).join('')
  return `<section class="card" id="pgYear"><div class="heading"><h2>${year === 'all' ? 'All history' : year + ' in review'}</h2><p>${period.length} complete days · ${ledger.fmt(period[0].day)} – ${ledger.fmt(period.at(-1).day)}</p></div>
  <div class="pg-summary"><article><h3>Daily averages</h3><div class="pg-stats">
  ${stat('Productive', oneDecimal(productive) + ' h')}${stat('Rating', oneDecimal(mean(period, 'rating')) + '%')}${stat('Sleep', oneDecimal(mean(period, 'sleep')) + ' h')}${stat('Family', oneDecimal(mean(period, 'family')) + ' h')}</div></article>
  <article><h3>Period totals</h3><div class="pg-stats">${stat('Productive', oneDecimal(productive * period.length) + ' h')}${stat('Gaming', oneDecimal(mean(period, 'gaming') * period.length) + ' h')}${stat('Screen on', oneDecimal(screen) + ' h')}</div></article></div>
  <p>Screen on includes all activities marked Screen on (${oneDecimal(screen / total * 100)}% of logged time). Highest rating: ${oneDecimal(best.rating)}% on ${ledger.fmt(best.day)}.</p>
  <p class="small">Click ${years.length ? 'a year' : 'an activity'} to see its quarters.</p>
  ${years.length ? '<p class="small">Every bar shows the average hours a day, counting only the logged days.</p>' : ''}
  <div class="table-scroll"><table class="pg-table"><thead><tr><th>Activity</th><th>Hours a day</th><th>Total hours</th><th>Share</th></tr></thead>${years.length ? activityRows : `<tbody>${activityRows}</tbody>`}<tfoot><tr><th>Total</th><td>24.0</td><td>${oneDecimal(total)}</td><td>100.0%</td></tr></tfoot></table></div></section>${records(period, earned)}`
}
function records(period, earned) {
  const fields = [['Productive hours','productive',' h'],['Day rating','rating','%'],['Focus block','longest',' min'],['Work / Creation','workCreation',' h'],['Learning','learning',' h']]
  return `<section class="card" id="pgRecords"><h2>Personal records</h2><p>Best results in this period. A new record beats every earlier complete day.</p>
  <div class="pg-tiles">${fields.filter(([, key]) => period.some(r => r[key] > 0)).map(([name, key, unit]) => {
    const best = period.reduce((a, b) => a[key] >= b[key] ? a : b)
    const record = !rows.some(r => r.day < best.day && r[key] >= best[key])
    return `<article class="pg-stats">${stat(name, (unit === ' min' ? number : oneDecimal)(best[key]) + unit)}<p>${ledger.fmt(best.day)} · <b class="pg-good">${record ? 'New record' : 'Period best'}</b></p></article>`
  }).join('')}</div></section>
  <section class="card"><h2>Badges earned · ${earned.length}</h2><p>Awards count in the period when you reached the requirement.</p>
  <div class="pg-tiles">${earned.map(b => `<article><b class="pg-good">${b.icon} &nbsp;${b.name}${b.tier ? ' · ' + b.tier : ''}</b><p>× ${number(b.level)} · Latest ${ledger.fmt(b.last)}</p></article>`).join('')}</div></section>`
}
return (days, year, earned) => { rows = days; return annualReport(year, earned) }
}
