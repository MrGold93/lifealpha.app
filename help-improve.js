// Help improve LifeAlpha: how long logging takes and where the app fails, only for people who switch it on, and an
// answer or two that people send themselves. Never a time entry, an activity, a rating or anything that was typed.
// Used by app.html (window.lifeHelp) and by admin.html, which shows the totals.
window.lifeHelp = (() => {
'use strict'
const el = id => document.getElementById(id)
const KEEP = 14, PAUSE = 300, ERRORS = 5   // days of logging time, seconds that count as a break, errors kept
const ease = { veryEasy: 'Very easy', easy: 'Easy', hard: 'Hard', veryHard: 'Very hard' }
// The parts of the whole site that someone can call hard or confusing.
const parts = { start: 'Home page and sign-up', dashboard: 'Dashboard', log: 'Logging the day', insights: 'Insights', goals: 'Goals', resources: 'Resources', profile: 'Profile and settings' }
const away = { busy: 'I was busy', forgot: 'I forgot', long: 'It takes too long', use: 'I didn’t see the use', off: 'I needed a break' }
const median = list => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null }

function read(saved) {
  const times = Array.isArray(saved?.times) ? saved.times.filter(n => Number.isInteger(n) && n >= 0 && n <= 7200).slice(-KEEP) : []
  return { share: saved?.share === true, answered: saved?.answered === true, times, first: Number.isFinite(saved?.first) && saved.first >= 0 ? Math.round(saved.first) : null }
}
// Where an error happened, without its message, because a message can repeat what someone typed.
function place(event) {
  const error = event.reason ?? event.error, line = String(error?.stack ?? '').split('\n').map(text => text.match(/([\w-]+\.(?:js|html))[^:\s]*:(\d+):\d+/)).find(Boolean)
  const file = line?.[1] ?? String(event.filename ?? '').split(/[?#]/)[0].split('/').pop()
  return `${/^\w{1,40}$/.test(error?.name ?? '') ? error.name : 'Error'} in ${/^[\w.-]{1,40}$/.test(file) ? file : 'the app'}:${Number(line?.[2] ?? event.lineno) || 0}`
}

let created = 0, days = null, state = read(), save = () => {}, send = async () => {}, last = 0, spent = 0, before = new Map()
const errors = []
const push = () => { if (state.share) send({ usage: { logSeconds: median(state.times), logged: state.times.length, firstDay: state.first }, errors: [...errors] }).catch(() => {}) }
// Called when a day is saved. The time runs between two changes; a break of five minutes does not count.
function logging(day, slots) {
  const now = Date.now() / 1000, full = !slots.includes('-')
  spent = now - last < PAUSE ? spent + now - last : 0; last = now
  if (full && before.get(day) !== true && before.has(day)) { state.times = [...state.times, Math.round(spent)].slice(-KEEP); spent = 0; push() }
  // From the new account to the first full day, which is when LifeAlpha has something to say. In minutes.
  if (full && days === 0 && state.first === null && created > 0) { days = 1; state.first = Math.round((Date.now() - created) / 6e4); push() }
  before.set(day, full)
}
function start(options) {
  ({ save, send } = options); state = read(options.saved); created = Date.parse(options.created); days = options.fullDays
  const failed = event => { const where = place(event); if (!errors.includes(where) && errors.length < ERRORS) { errors.push(where); push() } }
  addEventListener('error', failed); addEventListener('unhandledrejection', failed)
  const taps = (name, list, type = 'radio') => Object.entries(list).map(([key, text]) => `<label class="help-tap"><input type="${type}" name="${name}" value="${key}"><span>${text}</span></label>`).join('')
  el('helpEase').insertAdjacentHTML('beforeend', taps('ease', ease)); el('helpParts').insertAdjacentHTML('beforeend', taps('parts', { ...parts, none: 'None of them' }, 'checkbox'))
  // "None of them" and a part of the site rule each other out.
  el('helpParts').onchange = ({ target }) => { for (const box of el('helpParts').querySelectorAll('input')) if (box !== target && target.checked && (box.value === 'none' || target.value === 'none')) box.checked = false }
  el('helpShare').checked = state.share
  el('helpShare').onchange = () => {
    state.share = el('helpShare').checked; save()
    if (state.share) push(); else send({ usage: null, errors: [] }).catch(() => {})
    el('helpShareNote').textContent = state.share ? 'Thank you. You can switch it off at any time.' : 'Off. What was shared is deleted.'
  }
  el('helpForm').onsubmit = async event => {
    event.preventDefault()
    const form = new FormData(el('helpForm')), words = name => form.get(name).trim().slice(0, 500), feedback = { ease: form.get('ease') ?? '', parts: form.getAll('parts'), text: words('text'), like: words('like'), at: new Date().toISOString().slice(0, 10) }
    feedback.quote = !!feedback.like && form.has('quote')
    if (!feedback.ease && !feedback.parts.length && !feedback.text && !feedback.like) { el('helpStatus').textContent = 'Choose or write something first.'; return }
    el('helpStatus').textContent = 'Sending…'
    try { await send({ feedback }); state.answered = true; save(); event.target.reset(); el('helpStatus').textContent = 'Sent. Thank you!'; el('helpAsk').hidden = true }
    catch { el('helpStatus').textContent = 'Not sent. Try again.' }
  }
  // After a break: one tap, or none. The answer is sent only when it is tapped.
  el('awayReasons').replaceChildren(...Object.entries(away).map(([key, text]) => {
    const tap = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: text })
    tap.onclick = async () => {
      el('awayStatus').textContent = 'Sending…'
      try { await send({ away: { reason: key, at: new Date().toISOString().slice(0, 10) } }); el('awayReasons').hidden = true; el('awayStatus').textContent = 'Thank you.' }
      catch { el('awayStatus').textContent = 'Not sent. Try again.' }
    }
    return tap
  }))
  el('awayAsk').hidden = options.demo === true
  // Asked once, after the first week.
  el('helpAsk').hidden = state.answered || options.fullDays < 7 || options.demo
  el('helpLater').onclick = () => { state.answered = true; save(); el('helpAsk').hidden = true }
  if (state.share) push()
}

// ---------- the Admin page ----------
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
return { read, place, logging, start, funnel, summary, showAdmin, get state() { return state }, know: (day, full) => before.set(day, full) }
})()
