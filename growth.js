// From visitor to returning user, for admin.html only (the tab Growth).
// Visitors come from Google Analytics, read with the admin's own Google sign-in, and only count people who accepted it.
// Accounts come from what the list of accounts already holds: the day of joining, the last visit and the number of full days.
// Nothing here reads anyone's time log, and no figure leaves this page.
window.lifeGrowth = (() => {
'use strict'
const DAY = 864e5, AFTER = [1, 7, 30], KEY = 'lifealpha-growth'
const EVENTS = { complete_assessment: 'Finished the assessment', open_demo: 'Opened the demo', start_signup: 'Went to sign up', sign_up: 'Created an account' }
const el = id => document.getElementById(id)

// ---- Accounts ----
// Of the accounts that could have got there: "day 7" counts once day 7 after joining is over, and means a visit on day 7 or later.
function measure(people) {
  const step = (of, done) => ({ of: of.length, n: of.filter(done).length })
  return { joined: people.length, firstDay: step(people, p => p.full >= 1), firstWeek: step(people, p => p.full >= 7),
    back: Object.fromEntries(AFTER.map(day => [day, step(people.filter(p => p.age >= day + 1), p => p.stayed >= day)])) }
}
function accounts(users, { days = Infinity, now = Date.now() } = {}) {
  const all = users.map(u => ({ joined: Date.parse(u.createdAt), last: Date.parse(u.lastActive), full: u.stats?.fullDays || 0 }))
  const known = all.filter(p => p.joined <= now).map(p => ({ ...p, age: (now - p.joined) / DAY, stayed: (p.last - p.joined) / DAY, month: new Date(p.joined).toISOString().slice(0, 7) }))
  const active = all.filter(p => now - p.last < 30 * DAY)
  const months = [...new Set(known.map(p => p.month))].sort().reverse().slice(0, 12)
  return { ...measure(known.filter(p => p.age <= days)), undated: all.length - known.length,
    active: { day: active.filter(p => now - p.last < DAY).length, week: active.filter(p => now - p.last < 7 * DAY).length, month: active.length, returning: active.filter(p => p.last - p.joined >= DAY).length },
    months: months.map(month => ({ month, ...measure(known.filter(p => p.month === month)) })) }
}
const perActivated = (spent, activated) => activated && Number.isFinite(spent) ? spent / activated : null

// ---- Visitors ----
function questions(days) {
  const dateRanges = [{ startDate: Number.isFinite(days) ? `${days - 1}daysAgo` : '2026-12-01', endDate: 'today' }], people = [{ name: 'totalUsers' }], named = values => ({ filter: { fieldName: 'eventName', inListFilter: { values } } })
  const sources = { dateRanges, metrics: people, dimensions: [{ name: 'sessionSourceMedium' }], orderBys: [{ metric: { metricName: 'totalUsers' }, desc: true }], limit: 50 }
  return [{ dateRanges, metrics: people }, { dateRanges, metrics: people, dimensions: [{ name: 'newVsReturning' }] },
    { dateRanges, metrics: people, dimensions: [{ name: 'eventName' }], dimensionFilter: named(Object.keys(EVENTS)) }, sources, { ...sources, dimensionFilter: named(['sign_up']) }]
}
function visits(reports) {
  const [total, kinds, events, sources, joined] = reports.map(report => Object.fromEntries((report.rows ?? []).map(row => [row.dimensionValues?.[0]?.value ?? 'all', Number(row.metricValues[0].value)])))
  return { visitors: total.all ?? 0, returning: kinds.returning ?? 0, events: Object.fromEntries(Object.keys(EVENTS).map(name => [name, events[name] ?? 0])),
    sources: Object.entries(sources).map(([name, n]) => ({ name, n, joined: joined[name] ?? 0 })).sort((a, b) => b.n - a.n).slice(0, 10) }
}
async function ask(token, property, days) {
  const answer = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:batchRunReports`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ requests: questions(days) }) })
  const data = await answer.json().catch(() => ({}))
  if (!answer.ok) throw Object.assign(new Error(data.error?.message || 'Google did not answer. Try again.'), { status: answer.status })
  return visits(data.reports ?? [])
}

// ---- Made-up journeys: every one is known from the first visit to the last, so each figure can be counted by hand ----
function example(now = Date.now()) {
  const sources = ['google / organic', '(direct) / (none)', 'linkedin.com / referral', 'share / calculator']
  const journeys = Array.from({ length: 120 }, (_, i) => {
    const signup = i % 4 === 0, account = i % 6 === 0 || i % 20 === 4, age = 1.5 + i * .7
    return { source: sources[i % 7 % 4], accepted: i % 5 !== 1, returning: i % 3 === 0, age, events: [i % 2 === 0 && 'complete_assessment', i % 3 === 0 && 'open_demo', (signup || account) && 'start_signup', account && 'sign_up'].filter(Boolean),
      account, full: account ? [0, 1, 9, 24][i / 2 % 4] : 0, stayed: account ? Math.min(age - .2, [.1, 2, 8, 45][i / 2 % 4]) : 0 }
  })
  const users = journeys.filter(j => j.account).map(j => ({ createdAt: new Date(now - j.age * DAY).toISOString(), lastActive: new Date(now - (j.age - j.stayed) * DAY).toISOString(), stats: { fullDays: j.full } }))
  // The same shape as Google's answer.
  const report = (list, names) => { const counts = {}; for (const j of list) for (const name of names(j)) counts[name] = (counts[name] ?? 0) + 1; return { rows: Object.entries(counts).map(([value, n]) => ({ dimensionValues: [{ value }], metricValues: [{ value: String(n) }] })) } }
  const google = days => {
    const seen = journeys.filter(j => j.accepted && j.age <= days)
    return [{ rows: [{ metricValues: [{ value: String(seen.length) }] }] }, report(seen, j => [j.returning ? 'returning' : 'new']), report(seen, j => j.events), report(seen, j => [j.source]), report(seen.filter(j => j.account), j => [j.source])]
  }
  return { journeys, users, google }
}

// ---- The page ----
const share = (n, of) => of ? Math.round(100 * n / of) + '%' : '–'
function row(name, value, part) {
  const line = document.createElement('div'), label = document.createElement('span'), number = document.createElement('b')
  line.className = 'use-row'; label.textContent = name; number.textContent = value; line.append(label, number)
  if (part !== undefined) { const track = document.createElement('u'), bar = document.createElement('i'); bar.style.width = 100 * Math.min(1, part || 0) + '%'; track.append(bar); line.append(track) }
  return line
}
const cells = (id, rows) => el(id).replaceChildren(...rows.map(values => { const line = document.createElement('tr'); line.append(...values.map((value, i) => { const cell = document.createElement('td'); cell.textContent = value; if (i) cell.className = 'num'; return cell })); return line }))
const reached = ({ n, of }) => of ? `${n} of ${of} (${share(n, of)})` : 'too early to say'

function start({ token }) {
  let users = [], days = 28, made = null, pass = null, seen = null, turn = 0, kept = {}
  try { kept = JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { /* nothing kept yet */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)) } catch { /* holds for this page */ } }
  const say = text => { el('growthStatus').textContent = text }

  function draw() {
    const a = accounts(made ? made.users : users, { days }), v = seen, spent = made ? 120 : kept.spent?.[days], cost = perActivated(spent, a.firstDay.n)
    el('growthMade').hidden = !made; el('growthExample').textContent = made ? 'Back to the real figures' : 'Show made-up figures'
    el('growthVisitors').textContent = v ? v.visitors.toLocaleString('en-GB') : '–'; el('growthJoined').textContent = a.joined; el('growthActive').textContent = a.active.month; el('growthCost').textContent = cost === null ? '–' : cost.toFixed(2) + ' €'
    el('growthVisits').replaceChildren(...v ? [row('Visitors', v.visitors, 1), ...Object.entries(EVENTS).map(([key, name]) => row(name, `${v.events[key]} (${share(v.events[key], v.visitors)})`, v.events[key] / v.visitors)), row('Came back to the public pages', `${v.returning} (${share(v.returning, v.visitors)})`, v.returning / v.visitors)] : [row('Not connected yet', '')])
    el('growthSteps').replaceChildren(row('Created an account', a.joined, a.joined ? 1 : 0), row('Logged a first full day', reached(a.firstDay), a.firstDay.n / a.firstDay.of), row('Logged 7 full days', reached(a.firstWeek), a.firstWeek.n / a.firstWeek.of),
      ...AFTER.map(day => row(`Came back on day ${day} or later`, reached(a.back[day]), a.back[day].n / a.back[day].of)))
    el('growthSeen').textContent = v ? `Google saw ${v.events.sign_up} of the ${a.joined} new accounts. The others declined the statistics or use a blocker, so the two lists are never divided by each other.` : ''
    cells('growthSources', v?.sources.length ? v.sources.map(s => [s.name, s.n, s.joined, share(s.joined, s.n)]) : [[v ? 'No visits in this period' : 'Not connected yet', '', '', '']])
    el('growthNow').replaceChildren(row('In the last 24 hours', a.active.day), row('In the last 7 days', a.active.week), row('In the last 30 days', a.active.month), row('Of these, back after their first day', `${a.active.returning} (${share(a.active.returning, a.active.month)})`, a.active.returning / a.active.month))
    cells('growthMonths', a.months.length ? a.months.map(m => [new Date(m.month + '-15').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), m.joined, share(m.firstDay.n, m.firstDay.of), share(m.firstWeek.n, m.firstWeek.of), ...AFTER.map(day => share(m.back[day].n, m.back[day].of))]) : [['No accounts yet', '', '', '', '', '', '']])
    el('growthUndated').textContent = a.undated ? `${a.undated} ${a.undated === 1 ? 'account has' : 'accounts have'} no day of joining and ${a.undated === 1 ? 'is' : 'are'} only in "Active accounts".` : ''
    el('growthSpent').value = spent ?? ''; el('growthSpent').disabled = !!made
  }
  async function load() {
    const mine = ++turn
    if (made) { seen = visits(made.google(days)); return draw() }
    seen = null; draw()
    if (!pass) return
    say('Loading…')
    try { const found = await ask(pass, kept.property, days); if (mine !== turn) return; seen = found; say('Connected until you leave this page.') }
    catch (error) {
      if (mine !== turn) return
      if (error.status === 401) pass = null
      say(error.status === 401 ? 'The connection has ended. Connect again.' : 'Google says: ' + error.message)
    }
    draw()
  }
  el('growthProperty').value = kept.property ?? ''
  el('growthConnect').onsubmit = async event => {
    event.preventDefault(); kept.property = el('growthProperty').value.trim(); keep()
    if (!token) return say('Google Analytics can only be connected on the site itself.')
    say('Choose your Google account in the window that opened.')
    try { pass = await token(); made = null; await load() } catch (error) { say(error.message || 'Not connected. Try again.') }
  }
  el('growthPeriod').onchange = () => { days = Number(el('growthPeriod').value) || Infinity; load() }
  el('growthSpent').onchange = () => { const value = el('growthSpent').valueAsNumber; kept.spent = { ...kept.spent, [days]: Number.isFinite(value) && value >= 0 ? value : undefined }; keep(); draw() }
  el('growthExample').onclick = () => { made = made ? null : example(); load() }
  draw()
  return { show(list) { users = list; draw() } }
}
return { accounts, perActivated, questions, visits, example, start }
})()
