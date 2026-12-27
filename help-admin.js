// The totals of what people share, for admin.html only. It adds to window.lifeHelp from help-improve.js.
(() => {
'use strict'
const el = id => document.getElementById(id), { median, ease, parts, away } = window.lifeHelp
const DAY = 864e5
// Of the accounts old enough to say so: how many got that far.
function funnel(users, now = Date.now()) {
  const joined = users.map(u => ({ days: u.stats?.fullDays || 0, age: (now - Date.parse(u.createdAt)) / DAY, stayed: (Date.parse(u.lastActive) - Date.parse(u.createdAt)) / DAY }))
  const step = (name, list, done) => ({ name, of: list.length, n: list.filter(done).length })
  const old = age => joined.filter(u => u.age >= age)
  return [step('Created an account', joined, () => true), step('Logged a full day', joined, u => u.days >= 1), step('Logged 7 full days', old(7), u => u.days >= 7),
    step('Came back after 7 days or later', old(7), u => u.stayed >= 7), step('Came back after 30 days or later', old(30), u => u.stayed >= 30)]
}
function summary(users) {
  const count = (list, key) => Object.entries(list).map(([value, name]) => ({ name, n: users.filter(u => u.feedback?.[key] === value).length }))
  const places = new Map()
  for (const u of users) for (const where of Array.isArray(u.errors) ? u.errors : []) if (typeof where === 'string') places.set(where.slice(0, 100), (places.get(where.slice(0, 100)) ?? 0) + 1)
  const firsts = users.map(u => u.usage?.firstDay).filter(n => Number.isFinite(n)), times = users.map(u => u.usage?.logSeconds).filter(n => Number.isFinite(n))
  const words = key => users.filter(u => typeof u.feedback?.[key] === 'string' && u.feedback[key]).map(u => ({ text: u.feedback[key].slice(0, 500), quote: key === 'like' && u.feedback.quote === true, at: String(u.feedback.at ?? '').slice(0, 10) }))
  const hard = Object.entries({ ...parts, none: 'None of them' }).map(([key, name]) => ({ name, n: users.filter(u => Array.isArray(u.feedback?.parts) && u.feedback.parts.includes(key)).length }))
  return { ease: count(ease, 'ease'), hard, change: words('text'), like: words('like'), away: Object.entries(away).map(([key, name]) => ({ name, n: users.filter(u => u.away?.reason === key).length })), firstDay: median(firsts), firsts: firsts.length,
    errors: [...places].sort((a, b) => b[1] - a[1]).slice(0, 20), seconds: median(times), sharing: times.length }
}
function showAdmin(users) {
  const s = summary(users), rows = (id, list) => el(id).replaceChildren(...list.map(([name, value, share]) => {
    const row = document.createElement('div'), label = document.createElement('span'), number = document.createElement('b'), bar = document.createElement('i')
    row.className = 'use-row'; label.textContent = name; number.textContent = value; bar.style.width = 100 * (share ?? 0) + '%'; row.append(label, number); if (share !== undefined) { const track = document.createElement('u'); track.append(bar); row.append(track) }
    return row }))
  rows('useFunnel', funnel(users).map(({ name, n, of }) => [name, of ? `${n} of ${of} (${Math.round(100 * n / of)}%)` : 'no account is old enough yet', of ? n / of : 0]))
  rows('useTime', [['Median time to log a day', s.seconds === null ? 'no data yet' : s.seconds < 90 ? s.seconds + ' s' : Math.round(s.seconds / 60) + ' min'], ['Median time from a new account to the first full day', s.firstDay === null ? 'no data yet' : s.firstDay < 120 ? s.firstDay + ' min' : s.firstDay < 2880 ? Math.round(s.firstDay / 60) + ' h' : Math.round(s.firstDay / 1440) + ' days'], ['Accounts that share this', `${s.sharing} of ${users.length}`]])
  rows('useEase', s.ease.map(item => [item.name, item.n])); rows('useParts', s.hard.map(item => [item.name, item.n])); rows('useAway', s.away.map(item => [item.name, item.n]))
  rows('useErrors', s.errors.length ? s.errors.map(([where, n]) => [where, `${n} ${n === 1 ? 'account' : 'accounts'}`]) : [['Nothing reported', '']])
  const texts = list => list.length ? list.map(item => [item.text, item.quote ? item.at + ' · may be quoted' : item.at]) : [['Nothing sent yet', '']]
  rows('useChange', texts(s.change)); rows('useLike', texts(s.like))
}
Object.assign(window.lifeHelp, { funnel, summary, showAdmin })
})()
