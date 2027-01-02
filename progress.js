// Progress on the Dashboard: levels, daily check-in, weekly review, achievements and year in review.
// Everything is calculated from the ledger that app.html already holds. The few things a person
// chooses here (weekly challenges, character, uniform, checked goals) are saved in their account.
// The level and badge requirements live in rules.js. An admin edits them on admin.html.
//
// usage: const progress = window.createProgress(ledger, saved, save)
//   ledger  live view of the time log, supplied by app.html
//   saved   the `progress` object from the account's saved state, or undefined
//   save    called after a setting changes
window.createProgress = function (ledger, saved, save) {
'use strict'
const el = id => document.getElementById(id)
// Counts are whole numbers. Hours, percentages and averages always have one decimal, also when it is 0, so that they line up.
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const oneDecimal = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const escapeText = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const mean = (rows, key) => rows.length ? rows.reduce((sum, row) => sum + row[key], 0) / rows.length : null
const bar = ratio => '<div class="pg-bar"><i style="width:' + Math.max(0, Math.min(100, ratio * 100)) + '%"></i></div>'
const stat = (label, value) => `<div><strong>${value}</strong><small>${label}</small></div>`
const FULL_DAY = 48

// ---------- settings ----------
const { messages, badgeIcons, showRank, showMetal, showItems } = window.lifeCelebrations
const { challenges, badgeRules, nightDone, disciplineDone, readRules } = window.progressRules
const { uniforms, characters, tones, hairstyles, hairOf, starGraph } = window.figures
const cleanName = name => typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 20) : ''
const settings = {
  rules: readRules(saved),
  enabled: challenges.map((_, i) => saved?.enabled?.[i] !== false),
  uniform: uniforms[saved?.uniform] ? saved.uniform : 0,
  sex: Object.hasOwn(characters, saved?.sex) ? saved.sex : 'male',
  plain: saved?.plain === true,               // no levels, XP, medals, ranks and character
  early: Number.isInteger(saved?.early) && saved.early >= 2 && saved.early <= 46 ? saved.early : 18,   // a start before this half hour counts as early
  username: cleanName(saved?.username),       // stands on the picture of the profile card, unless showUsername is off
  showUsername: saved?.showUsername !== false,
  largeCard: saved?.largeCard === true,       // the character card on the Dashboard and in Insights in its full size
  muteCheckin: saved?.muteCheckin === true,   // the daily check-in doesn't open by itself
  tone: Object.hasOwn(tones, saved?.tone) ? saved.tone : 'medium',
  hair: Object.hasOwn(hairstyles, saved?.hair) ? saved.hair : null,   // null: follows the sex and the skin tone
  // The flag on the arm: a country, or null for no patch. Until something is saved, the country of the time zone.
  country: figures.countries.includes(saved?.country) || saved?.country === null ? saved.country : figures.guessCountry(),
  seenRank: Number.isInteger(saved?.seenRank?.rank) ? saved.seenRank : null,   // the last rank this person was told about, and its curve
  seenMetal: ['bronze', 'silver', 'gold'].includes(saved?.seenMetal?.tier) ? saved.seenMetal : null,   // the same for the colour of the overall rating, and where silver and gold started
  averages: Array.isArray(saved?.averages) ? [7, 14, 90].filter(days => saved.averages.includes(days)) : [7],   // shown in Daily ratings
  checked: Array.isArray(saved?.checked) ? saved.checked.filter(Number.isInteger) : []
}
window.progressRules.setEarly(settings.early)
// A plan of the form "when this happens, I do that": { when, act, since }, and for each day whether it happened, 1 or 0.
const planText = text => typeof text === 'string' ? text.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
settings.planned = planText(saved?.planned?.when) && planText(saved.planned.act) && Number.isInteger(saved.planned.since) ? { when: planText(saved.planned.when), act: planText(saved.planned.act), since: saved.planned.since } : null
settings.plannedDays = Object.fromEntries(Object.entries(saved?.plannedDays ?? {}).filter(([day, done]) => /^\d+$/.test(day) && (done === 0 || done === 1)))
// Which streaks are shown. null: the usual ones.
settings.streaks = Array.isArray(saved?.streaks) ? [...new Set(saved.streaks.filter(key => typeof key === 'string'))] : null
// weakest: the shortest streak on top, so that the one that needs attention is seen first. own: the order of settings.streaks.
settings.streakOrder = saved?.streakOrder === 'own' ? 'own' : 'weakest'
// What the person promised themselves: { text, streak, days, got }. The streak has to reach `days`; got: the day it did, or null.
const { reward: promised } = saved ?? {}
settings.reward = typeof promised?.text === 'string' && promised.text.trim() && typeof promised.streak === 'string' && Number.isInteger(promised.days) && promised.days > 0
  ? { text: promised.text.trim().slice(0, 80), streak: promised.streak, days: promised.days, got: Number.isInteger(promised.got) ? promised.got : null } : null
const active = i => settings.enabled[i]
// The goals of a week, set on the Goals page and used everywhere: the star graph, the weekly challenges, Daily input and Insights.
// Hours for Work / Creation and the challenges, days for the time log.
// Discipline has points instead: the average of a day (M.R. + Focus + N.R.) that counts as 100%.
// null: seven times the hours per day of the weekly challenge.
const starDays = days => Number.isInteger(days) && days >= 1 && days <= 7
const starHours = hours => hours > 0 && hours <= 168 && Number.isInteger(2 * hours)
// What to stay below in a week: key, name, explanation, unit. null: follows the person's own last quarter.
const limits = [['screen', 'Screens + gaming', 'Total time in a week', 'hours'], ['gaming', 'Gaming', 'Total time in a week', 'hours'],
  ['late', 'Screens after 23:00', 'Days with a screen after 23:00', 'days'], ['short', 'Short nights', 'Nights with less sleep than your goal', 'days']]
const validLimit = (unit, n) => typeof n === 'number' && n >= 0 && (unit === 'days' ? n <= 7 && Number.isInteger(n) : n <= 168 && Number.isInteger(2 * n))
const texts = list => Array.isArray(list) ? [...new Set(list.filter(key => typeof key === 'string'))] : []
settings.star = {
  workWeek: starHours(saved?.star?.workWeek) ? saved.star.workWeek : null,
  challengeWeeks: challenges.map((_, i) => starHours(saved?.star?.challengeWeeks?.[i]) ? saved.star.challengeWeeks[i] : null),
  disciplinePoints: saved?.star?.disciplinePoints >= 1 && saved.star.disciplinePoints <= 1000 ? Math.round(saved.star.disciplinePoints) : 200,
  timeLog: starDays(saved?.star?.timeLog) ? saved.star.timeLog : 7,
  limits: Object.fromEntries(limits.map(([key, , , unit]) => [key, validLimit(unit, saved?.star?.limits?.[key]) ? saved.star.limits[key] : null])),
  goalOrder: texts(saved?.star?.goalOrder),   // the rows of Goals in the person's own order, by their key
  goalsOff: texts(saved?.star?.goalsOff)      // rows that were removed. A weekly challenge has `enabled` for that
}
const goalOff = key => settings.star.goalsOff.includes(key)
// Puts a list in the person's order. What has no place in it yet stays behind its usual neighbour.
function inGoalOrder(items, keyOf) {
  const { goalOrder } = settings.star, place = item => goalOrder.indexOf(keyOf(item))
  const sorted = items.filter(item => place(item) >= 0).sort((a, b) => place(a) - place(b))
  items.forEach((item, i) => { if (place(item) < 0) sorted.splice(i ? sorted.indexOf(items[i - 1]) + 1 : 0, 0, item) })
  return sorted
}
// The key of every goal of one's own. Two goals for the same thing are told apart by a number.
const ownGoalKeys = () => { const keys = ledger.goals.map(goalStreakKey); return keys.map((key, i) => { const n = keys.slice(0, i).filter(k => k === key).length; return n ? key + ':' + n : key }) }
const ownGoals = () => { const keys = ownGoalKeys(); return inGoalOrder(keys.map((key, i) => [key, ledger.goals[i]]), ([key]) => key).map(([, goal]) => goal) }
// The row of Goals that sets the goal of an area, such as sleep.
function goalRow(key) {
  if (key === 'workCreation') return 'work'
  if (limits.some(([name]) => name === key)) return 'limit:' + key
  const own = ledger.goals.findIndex(g => g.type === 'activity' && g.activityId === areaIds[key] && g.direction === 'min')
  return own < 0 ? key : ownGoalKeys()[own]
}
const workWeek = () => settings.star.workWeek ?? 7 * settings.rules.hours[0]
const challengeWeek = i => settings.star.challengeWeeks[i] ?? 7 * settings.rules.hours[i]
const starPoints = points => Number.isInteger(points) && points >= 1 && points <= 1000
const goalDays = { daily: 7, weekdays: 5, weekends: 2 }
const checked = day => settings.checked.includes(day)
const areaIds = { sleep: '3.01', family: '2.01', sport: '1.04', reading: '1.05', learning: '1.02', gaming: '2.04' }
const goalWeek = goal => Math.round(goal.target * goalDays[goal.schedule] / 6) / 10   // hours, to one decimal
// The hours per week of a person's own goal for this activity, or null.
function ownWeek(key, direction) {
  const own = ledger.goals.filter(g => g.type === 'activity' && g.activityId === areaIds[key] && g.direction === direction)
  const parts = own.some(g => g.schedule === 'daily') ? own.filter(g => g.schedule === 'daily').slice(0, 1) : own.filter((g, i) => own.findIndex(o => o.schedule === g.schedule) === i)
  return parts.length ? parts.reduce((sum, g) => sum + goalWeek(g), 0) : null
}
// The Goals editor and dashboard must show the same enabled weekly targets.
const showWeeklyGoal = (key, i) => active(i) && ownWeek(key, 'min') === null
const areaWeek = i => ownWeek(challenges[i][1], 'min') ?? challengeWeek(i)
const limitWeek = key => (key === 'gaming' ? ownWeek(key, 'max') : null) ?? settings.star.limits[key] ?? ledger.usualLimits()[key]
// The one place that answers "what is the goal?": per week, or null when there is none.
function goalFor(key) {
  if (key === 'workCreation') return goalOff('work') ? null : workWeek()
  if (limits.some(([name]) => name === key)) return goalOff('limit:' + key) && !(key === 'gaming' && ownWeek(key, 'max') !== null) ? null : limitWeek(key)
  const i = challenges.findIndex(([, name]) => name === key)
  return i >= 0 && (active(i) || ownWeek(key, 'min') !== null) ? areaWeek(i) : null
}

// ---------- history and XP ----------
const usualYear = () => window.lifeCalculations.usualYear(rows.map(r => r.day))   // in January that is still the year before
let rows = [], activityDays = new Map(), selected = ledger.today(), today = selected, limit = selected, reviewYear = null, tab = 'overview', arrived = false
function refresh() {
  const wasToday = selected === today
  rows = ledger.days.map(day => {
    const hours = {}
    for (const slot of ledger.daySlots(day)) {
      const id = ledger.activities[slot.charCodeAt(0) - 65]?.id
      hours[id] = (hours[id] || 0) + .5
    }
    const h = id => hours[id] || 0
    return { ...ledger.behaviourDay(day), rating: ledger.dailyRatings.get(day).score, screenTime: h('2.05'), work: h('1.03'), workCreation: h('1.03') + h('1.06'),
      family: h('2.01'), learning: h('1.02'), sport: h('1.04'), reading: h('1.05') }
  })
  // Days with at least one half-hour slot of an activity. Partly logged days count here.
  activityDays = new Map([['productive', []], ...ledger.activities.map(a => [a.id, []])])
  for (const day of ledger.startedDays) {
    const used = new Set(ledger.daySlots(day))
    const found = ledger.activities.filter((_, i) => used.has(String.fromCharCode(i + 65)))
    for (const activity of found) activityDays.get(activity.id).push(day)
    if (found.some(a => a.group.key === 'productive')) activityDays.get('productive').push(day)
  }
  const focus = ledger.focus()
  activityDays.set('discipline', [...focus.keys()].filter(day => disciplinePoints(focus, day) > 0))
  today = ledger.today()
  if (wasToday) selected = today
  limit = Math.max(ledger.last, today)
  selected = Math.min(limit, Math.max(Math.min(ledger.first, today), selected))
}
const discipline = day => disciplineDone(ledger.focus(), day)
// M.R., Focus and N.R. points of a day, 1 XP each. A negative day never takes XP away.
const disciplinePoints = (focus, day) => Math.max(0, Math.round(focus.get(day)?.total ?? 0))
const logged = day => ledger.dailyRatings.get(day)?.logged || 0
const bonus = day => logged(day) === FULL_DAY ? 20 + (checked(day) ? 10 : 0) : 0
function experience(history, end) {
  const focus = ledger.focus()
  const recorded = [...focus.keys()].filter(day => day <= end)
  const disciplineDays = recorded.filter(day => disciplineDone(focus, day)).length
  const points = recorded.reduce((sum, day) => sum + disciplinePoints(focus, day), 0)
  const reviews = history.reduce((sum, row) => sum + bonus(row.day), 0)
  const done = ledger.finished(end)   // books, courses, podcasts and so on from My list
  return { disciplineDays, points, reviews, done, total: history.length * 50 + disciplineDays * 20 + points + reviews + done.xp }
}
function levelFor(xp, count) {
  const { xp: steps, days } = settings.rules
  const last = steps.length - 1, stride = steps[last] - steps[last - 1]
  let index = steps.findLastIndex((t, i) => xp >= t && count >= days[i])
  if (index === last) index += Math.floor((xp - steps[last]) / stride)
  const base = steps[index] ?? steps[last] + (index - last) * stride
  const next = steps[index + 1] ?? base + stride
  return { level: index + 1, base, next, xpLeft: Math.max(0, next - xp), daysLeft: Math.max(0, (days[index + 1] || 0) - count) }
}
// XP added in the shown day's calendar year, in the 30 and 7 days up to it and on the day itself.
// The longest period comes first, which in January is not the year. Each period includes the shorter ones.
function recentXp(xp, end) {
  const yearOf = day => ledger.date(day).getUTCFullYear(), year = yearOf(end), yearDays = end - Date.UTC(year, 0, 1) / 86400000 + 1
  return [['year', year === yearOf(today) ? 'This year' : String(year), yearDays], ['month', 'Last 30 days', 30], ['week', 'Last 7 days', 7], ['day', end === today ? 'Today' : ledger.fmt(end), 1]]
    .sort((a, b) => b[2] - a[2]).map(([key, label, days]) => {
    const before = experience(rows.filter(r => r.day <= end - days), end - days).total
    return { key, label, before, gain: xp - before }
  })
}
// The level bar: the newer the XP, the lighter its shade.
function xpBar(recent, xp, next) {
  // All XP from zero to the next level, each part as wide as its share of it.
  const edges = [0, ...recent.map(r => r.before), xp].map(value => Math.min(100, value / next * 100))
  const periods = [{ key: 'earlier', label: 'Earlier', gain: recent[0].before }, ...recent]
  const parts = periods.map(({ key, label, gain }, i) => {
    const width = edges[i + 1] - edges[i]
    return width > 0 ? `<i class="pg-xp-${key}" style="width:${width}%" title="${label} · +${number(gain)} XP"></i>` : ''
  })
  return `<div class="pg-bar pg-xp">${parts.join('')}</div>
  <div class="pg-xp-key">${periods.map(({ key, label, gain }) => `<span class="pg-xp-${key}">${label} <b>+${number(gain)}</b></span>`).join('')}</div>`
}
// The rank as a picture next to the character: of the 14-day average up to a day.
// ranks.js has the ranks and the curve.
const rankAt = end => window.lifeRanks.measure(ledger.dailyRatings, end, window.lifeRanks.curve)
function rankBadge(end) {
  const { rank: own, shown: rank = own, provisional, recent } = rankAt(end), name = (provisional ? 'Provisional · ' : '') + (window.lifeRanks.ranks[rank - 1]?.name ?? 'No rank yet')
  return `<button type="button" class="pg-rank${provisional ? ' provisional' : ''}" data-act="rank" title="${name}" aria-label="${name}. See all ranks">${window.lifeRanks.badge(rank)}<small>${window.lifeRanks.ranks[rank - 1]?.name ?? 'No rank yet'}</small>${provisional ? '<span class="pg-rank-note">Provisional</span>' : ''}</button>`
}
// Tells the person when their rank has changed since the last time. A new curve from the admin changes ranks
// without anyone's doing, so then the new rank is compared with yesterday's on the same curve.
let watchingRank = false
const halfHours = 48, sleepNeeded = 16, impactOf = (a, slots) => a.points * slots / halfHours * 100   // in points of the daily rating
// Three things for someone whose rank went down: first what cost the most points compared with the 14 days before,
// then what would add the most. Sleep only counts above 8 hours, so nobody is told to sleep less than that.
function rankAdvice(end) {
  const average = (from, to) => {
    const days = []
    for (let day = from; day <= to; day++) if (ledger.dailyRatings.get(day)?.logged === halfHours) days.push(ledger.daySlots(day))
    return days.length < 7 ? null : ledger.activities.map((a, i) => {
      const letter = String.fromCharCode(65 + i), slots = days.reduce((sum, day) => sum + day.split(letter).length - 1, 0) / days.length
      return a.id === '3.01' ? Math.max(0, slots - sleepNeeded) : slots
    })
  }
  const now = average(end - 13, end), before = average(end - 27, end - 14)
  if (!now) return []
  const all = ledger.activities.map((a, i) => ({ a, now: now[i], change: before ? impactOf(a, now[i] - before[i]) : 0, moved: before ? Math.abs(now[i] - before[i]) / 2 : 0 })).filter(({ a }) => a.points)
  const label = a => a.id === '3.01' ? 'Sleep above 8 hours' : a.name, hours = h => oneDecimal(h) + ' h'
  const worse = all.filter(x => x.change <= -.5).sort((x, y) => x.change - y.change).slice(0, 3)
  const rest = all.filter(x => !worse.includes(x))
  const less = rest.filter(x => x.a.points < 0 && x.now >= 1).sort((x, y) => impactOf(x.a, x.now) - impactOf(y.a, y.now))
  const more = rest.filter(x => x.a.points > 0).sort((x, y) => y.now - x.now)
  return [
    ...worse.map(x => [label(x.a), `${hours(x.now / 2)} a day, ${hours(x.moved)} ${x.a.points > 0 ? 'less' : 'more'} than in the 14 days before`, `−${oneDecimal(-x.change)}`]),
    ...[...less, ...more].map(x => [label(x.a), `${hours(x.now / 2)} a day. Try half an hour ${x.a.points > 0 ? 'more' : 'less'}`, `+${oneDecimal(Math.abs(impactOf(x.a, 1)))}`])
  ].slice(0, 3)
}
// The rank of today, the same as the badge on the Dashboard. After a long break there is none: the one of the latest complete day stays.
function rankNow() {
  const { measure, curve } = window.lifeRanks, now = ledger.today(), current = measure(ledger.dailyRatings, now, curve)
  return current.rank ? current : measure(ledger.dailyRatings, ledger.latest, curve)
}
function checkRank() {
  if (!watchingRank || settings.plain) return
  const { starts, ranks, curve } = window.lifeRanks, { middle, spread } = curve
  const { rank, average } = rankNow(), last = settings.seenRank, day = ledger.today()
  const sameCurve = last?.middle === middle && last?.spread === spread
  if (sameCurve && last.rank === rank) return
  const seen = !last || sameCurve ? last : { rank: last.day !== day && window.lifeRanks.measure(ledger.dailyRatings, day - 1, curve).rank || rank }
  // One message at a time: wait until an open one, such as "Day fully logged", is closed.
  const open = document.querySelector('dialog[open]')
  if (open) { open.addEventListener('close', () => setTimeout(checkRank), { once: true }); return }
  settings.seenRank = { rank, middle, spread, day }
  if (!rank && !seen) return   // nothing to remember yet: only opening the app must not rewrite the account's data
  save()
  if (!seen || !rank || seen.rank === rank) return
  const up = rank > seen.rank, from = starts(curve), target = up ? rank + 1 : seen.rank
  const advice = up ? [] : rankAdvice(ledger.latest)
  if (advice.length) advised = day
  showRank({ from: seen.rank, to: rank, average, missing: ranks[target - 1] ? from[target - 1] - average : null, advice })
}
// The colour of the overall rating, after the rank. The first one is only remembered, and so are new limits set in Admin.
let advised = null   // the day on which the rank already named 3 things to work on
function checkMetal() {
  if (!watchingRank || settings.plain) return
  const day = ledger.today(), { score, tier, silver, gold } = overall(day), last = settings.seenMetal
  const sameLimits = last?.silver === silver && last?.gold === gold
  if (!tier || sameLimits && last.tier === tier) return   // no complete day in 90 days: the last colour stays
  const open = document.querySelector('dialog[open]')
  if (open) { open.addEventListener('close', () => setTimeout(checkMetal), { once: true }); return }
  settings.seenMetal = { tier, silver, gold }
  save()
  if (!sameLimits) return
  const order = ['bronze', 'silver', 'gold'], up = order.indexOf(tier) > order.indexOf(last.tier)
  // The old card has the score of yesterday, if that was still its colour.
  const old = overall(day - 1), history = rows.filter(r => r.day <= day), { total } = experience(history, day), { level, base, next } = levelFor(total, history.length)
  const { rank: own, shown: rank = own, provisional = false } = rankAt(day), card = { look: settings, pins: medals(history, day).pins, rank, provisional, level, progress: Math.max(0, Math.min(1, (total - base) / (next - base))) }
  showMetal({ from: last.tier, to: tier, score: Math.round(score), before: old.tier === last.tier ? Math.round(old.score) : null, silver, gold, card, advice: up || advised === day ? [] : rankAdvice(ledger.latest) })
}
function showRanks(end) {
  const { ranks, badge } = window.lifeRanks, { rank, days, placement, average, best, provisional, recent } = rankAt(end), few = `<br>Provisional: only ${recent} of the last 14 days ${recent === 1 ? 'is' : 'are'} fully logged. It becomes certain again from 7.`
  const status = rank ? `14-day average ${oneDecimal(average)}%${best === null ? '' : ` · Your highest ${oneDecimal(best)}%`}${provisional ? few : ''}` :
    days < placement ? `${days} of ${placement} fully logged days until your first rank.${days ? ' Until then the badge is provisional: it shows where your days so far would lead.' : ''}` : 'Log all 48 slots of a day to get your rank back.'
  show('Ranks', `<p>${status}</p><div class="pg-ranks">${ranks.map((item, i) => `<div title="${item.name}"${i + 1 === rank ? ' class="current" aria-current="true"' : ''}>${badge(i + 1)}</div>`).join('')}</div>`)
}
// The level and its XP, and the trading card of the character. `small`: in one row, for pages that are about something else.
function levelCard(xp, count, end, small = null) {
  const { level, base, next, xpLeft, daysLeft } = levelFor(xp, count)
  return `<section class="pg-hero${small ? ' small-card' : ''}" id="pgProfile"><div class="pg-art"></div>
  <div class="pg-hero-text"><span class="pg-tag">${number(count)} days logged · Through ${ledger.fmt(end)}</span>
  <h2>Level ${level}</h2><div class="pg-row"><b>${number(xp)} XP</b><small>${number(next)} XP</small></div>
  ${xpBar(recentXp(xp, end), xp, next)}
  <p>${number(xpLeft)} XP${daysLeft ? ' and ' + daysLeft + ' days' : ''} to Level ${level + 1} · <button type="button" class="pg-link" data-act="xp">How XP works</button></p>
  <div class="pg-actions"><button type="button" class="pg-share" data-act="share">Share</button><small>Click to salute · Drag to turn · Double-click for your XP</small>${small === null ? '' : `<button type="button" class="pg-share pg-size" data-act="size">${small ? 'Show large' : 'Show small'}</button>`}</div></div>
  <div class="trading-card ${overall(end).tier}"><div class="card-art">${figures.dial((xp - base) / (next - base))}<canvas width="720" height="580" role="button" tabindex="0" id="pgExplorer" aria-label="Salute. Drag to turn the explorer."></canvas></div>
  ${cardRatings(end, level)}</div></section>`
}

// ---------- the explorer ----------
// ---------- overview ----------
const checkinScore = row => (row ? 50 : 0) + (discipline(selected) ? 20 : 0) + bonus(selected)
const shortDay = day => ledger.fmt(day).replace(/ \d{4}$/, '')
// The Daily input pop-up: every step is one button, except that discipline is typed in here. N.R. is finished just before bed,
// so it is the one of the day before. The Data page has the values of each day.  and the big button leads to the first open one.
let shownScore = 0
// One tap each. Both are about the day of the pop-up or the one open in Data, and each is saved with that day.
function energyForm(about = selected) {
  const days = [[about, 0, about === today ? 'This morning' : 'Morning'], [about, 1, about === today ? 'This evening' : 'Evening']]
  return `<div class="energy-form"><h3>Energy</h3>${days.map(([day, i, name]) => `<fieldset class="energy-row"><legend>${name}</legend><span>${[1, 2, 3, 4, 5].map(value => `<button type="button" data-energy="${day},${i},${value}" aria-label="${value} of 5" aria-pressed="${ledger.energy(day)[i] === value}">${value}</button>`).join('')}</span></fieldset>`).join('')}</div>`
}
// How much of what mattered got done, whatever the hours were.
const resultNames = ['Nothing', 'A little', 'Half', 'Most', 'All']
function resultForm(days = [[selected, selected === today ? 'Today' : 'This day'], [selected - 1, selected === today ? 'Yesterday' : 'Day before']]) {
  return `<div class="energy-form"><h3>How much of what mattered got done?</h3>${days.map(([day, name]) => `<fieldset class="energy-row result-row"><legend>${name}</legend><span>${resultNames.map((label, value) => `<button type="button" data-result="${day},${value}" aria-pressed="${ledger.result(day) === value}">${label}</button>`).join('')}</span></fieldset>`).join('')}</div>`
}
// Data has the same answers for the day that is open there, and the check of its goals.
function renderAnswers(day) {
  const full = logged(day) === halfHours, done = full && checked(day)
  const html = resultForm([[day, day === today ? 'Today' : 'This day']]) + energyForm(day) +
    `<div class="energy-form answer-goals"><button type="button" class="btn" data-goals="${day}"${full ? '' : ' disabled'}>${done ? '✓ ' : ''}<span>Check goals</span></button><small>${full ? 'Compare the day with your goals' : 'After the day is fully logged'}</small></div>`
  el('answersDate').textContent = ledger.fmt(day)
  const box = el('answersBody'), used = [...box.querySelectorAll('button')].indexOf(document.activeElement)
  box.innerHTML = html
  if (used >= 0) box.querySelectorAll('button')[used].focus({ preventScroll: true })
}
// The plan with its question for one day, on the Dashboard and in Daily input. Nobody is asked about the days before it was made.
function planRow(day) {
  const plan = settings.planned
  if (!plan || day < plan.since || day > today) return ''
  const week = Array.from({ length: 7 }, (_, i) => settings.plannedDays[day - i]).filter((done, i) => day - i >= plan.since && done !== undefined), kept = week.filter(Boolean).length
  const button = (value, text) => `<button type="button" data-planned="${day},${value}" aria-pressed="${settings.plannedDays[day] === value}">${text}</button>`
  return `<fieldset class="energy-row result-row plan-row"><legend>My plan</legend><p><span>When</span> <b translate="no">${escapeText(plan.when)}</b> → <b translate="no">${escapeText(plan.act)}</b></p>
    <span>${button(1, 'Did it')}${button(0, 'Not this day')}</span>${week.length ? `<small>Kept on ${kept} of ${week.length} days</small>` : ''}${week.length - kept >= 3 ? '<a href="#goals" data-spot="planForm">Try another moment for it</a>' : ''}</fieldset>`
}
for (const area of [el('checkinDialog'), el('dashboardView')]) area.addEventListener('click', event => {
  const answer = event.target.dataset.planned
  if (!answer) return
  const [day, value] = answer.split(',').map(Number)
  if (settings.plannedDays[day] === value) delete settings.plannedDays[day]   // the same answer again takes it back
  else settings.plannedDays[day] = value
  save()
  if (area === el('checkinDialog')) saveDiscipline()   // what was typed stays
  refresh(); render()
  area.querySelector(`[data-planned="${answer}"]`)?.focus({ preventScroll: true })
})
function renderPlan() {
  if (el('planForm').contains(document.activeElement)) return
  el('planWhen').value = settings.planned?.when ?? ''; el('planAct').value = settings.planned?.act ?? ''
  el('dropPlan').hidden = !settings.planned
}
el('planForm').addEventListener('submit', event => {
  event.preventDefault()
  const when = planText(el('planWhen').value), act = planText(el('planAct').value), old = settings.planned
  if (!when || !act) { el('planStatus').textContent = 'Fill in both.'; return }
  // Another plan starts with its own count.
  if (when !== old?.when || act !== old?.act) { settings.planned = { when, act, since: ledger.today() }; delete settings.plannedDays[ledger.today()]; save() }
  el('dropPlan').hidden = false
  el('planStatus').textContent = 'Saved. The Dashboard asks about it every day.'
})
el('dropPlan').addEventListener('click', () => {
  settings.planned = null; save()
  el('planWhen').value = el('planAct').value = ''; el('dropPlan').hidden = true; el('planStatus').textContent = ''; el('planWhen').focus()
})
const routine = (kind, day) => ledger.routineButtons(kind, day).outerHTML
function daily(row) {
  const count = logged(selected), focus = ledger.focus(), [morning, focused] = focus.get(selected)?.values ?? [null, null], night = focus.get(selected - 1)?.values[2] ?? null
  const values = [morning !== null, focused !== null, nightDone(focus, selected)].filter(Boolean).length
  const points = disciplinePoints(ledger.focus(), selected), score = checkinScore(row), after = 'After the day is fully logged'
  const steps = [
    ['entry', 'Log time', 'Time log', `${count} of 48 half hours`, 50, !!row, true, count / 48],
    ['discipline', 'Enter discipline', 'Discipline', `${values} of 3 values` + (points ? ` · ${points} points` + (settings.plain ? '' : ` = +${points} XP`) : ''), 20, discipline(selected), true, values / 3],
    ['review', '', 'Daily review', row ? 'See how the day went' : after, 20, !!row, !!row],
    ['goals', 'Check goals', 'Check goals', row ? 'Compare the day with your goals' : after, 10, !!row && checked(selected), !!row]
  ]
  const next = steps.find(([, label, , , , done, enabled]) => label && enabled && !done)
  const left = steps.filter(([, , , , , done]) => !done).length
  const from = shownScore, first = ledger.reviewFocus(), plan = ledger.familyPlan()   // the goal put first in the weekly review, and the plan with others
  shownScore = score
  return `<section id="pgCheckin"><div class="checkin-head"><div class="pg-ring" style="--from:${from}%;--progress:${score}%"><strong>${score}%</strong></div>
  <div><h2>Daily input</h2><p>${selected === today ? 'Today' : ledger.fmt(selected)}${settings.plain ? '' : ` · ${score} of 100 XP`}</p><p>${ledger.dayOff(selected) ? 'Your streaks wait for you' : left ? left === 1 ? '1 step left' : left + ' steps left' : 'All done'}</p></div></div>
  ${first ? `<p class="review-focus">First this week: <b>${first.name}</b>${first.change ? ' · ' + escapeText(first.change) : ''}</p>` : ''}${plan ? `<p class="review-focus"><span>With your people this week:</span> <b translate="no">${escapeText(plan)}</b></p>` : ''}<label class="checkin-kind">Kind of day <select id="checkinKind">${ledger.dayTypeOptions(selected).map(option => option.outerHTML).join('')}</select></label>
  <div class="checkin-steps">${steps.map(([act, , name, detail, xp, done, enabled, share]) => act === 'discipline' ? `<form class="checkin-step${done ? ' done' : ''}" id="checkinDiscipline" data-act="none">
    <i aria-hidden="true">${done ? '✓' : ''}</i><span><b>${name}${done ? '<span class="sr">, done</span>' : ''}</b><small>${detail}</small>
    <span class="checkin-values"><span class="checkin-routine"><label>M.R. ${selected === today ? 'today' : shortDay(selected)}<input id="checkinMR" type="number" step="any" inputmode="decimal" value="${morning ?? ''}"></label>${routine('morning', selected)}</span>
    <span class="checkin-routine"><label>N.R. ${selected === today ? 'yesterday' : shortDay(selected - 1)}<input id="checkinNR" type="number" step="any" inputmode="decimal" value="${night ?? ''}"></label>${routine('night', selected - 1)}</span><button class="btn">Save</button></span></span><em>${done ? '+' : ''}${xp} XP</em></form>` : `<button type="button" class="checkin-step${done ? ' done' : ''}" data-act="${act}"${enabled ? '' : ' disabled'}>
    <i aria-hidden="true">${done ? '✓' : ''}</i><span><b>${name}${done ? '<span class="sr">, done</span>' : ''}</b><small>${detail}</small>${share > 0 && !done ? bar(share) : ''}</span><em>${done ? '+' : ''}${xp} XP</em></button>`).join('')}</div>
  ${planRow(selected)}${resultForm()}${energyForm()}
  ${next ? `<button type="button" class="btn primary checkin-next" data-act="${next[0]}">${next[1]}</button>` : ''}</section>`
}
// name, icon, activity or 'discipline' (undefined: the time log itself)
const streakRows = [
  ['Logging','📅'],['Any productive activity','🚀','productive'],['Working','🛠️','1.03'],['Creating','💡','1.06'],
  ['Reading','📖','1.05'],['Learning','🎓','1.02'],['Sport','🏃','1.04'],['Discipline','🛡️','discipline']
]
// Every habit that can have a streak: the ones above and all other activities.
const activityStreaks = () => [...streakRows, ...ledger.activities.filter(a => !ledger.isDeleted(a.id) && !streakRows.some(([, , key]) => key === a.id)).map(a => [a.name, '🔥', a.id])]
// Every goal of the person can have one too. The key has no target in it, so a goal keeps its streak when the target changes.
const goalStreakKey = goal => ['goal', goal.type === 'wake' ? 'wake' : goal.activityId + ':' + goal.direction, goal.schedule].join(':')
const goalStreaks = () => ledger.goals.filter((goal, i) => ledger.goals.findIndex(g => goalStreakKey(g) === goalStreakKey(goal)) === i)
  .map(goal => [goalName(goal) + (goal.type === 'wake' ? ' by ' + ledger.goalClock(goal.target) : `, ${goal.direction === 'min' ? 'at least' : 'at most'} ${goal.target} min`), '🎯', goalStreakKey(goal)])
// A streak with a rule that the time log can prove, such as awake by 06:00. The rule is its key: time:kind:schedule:minutes:activity.
const timeRules = {
  wake: { label: 'I am up by', name: (time) => (time <= '07:00' ? 'Early riser, up by ' : 'Up by ') + time, icon: '🌅', start: 360 },
  bed: { label: 'I am asleep by', name: time => 'Asleep by ' + time, icon: '🌙', start: 1380 },
  before: { label: 'I do it before', name: (time, activity) => `${activity} before ${time}`, icon: '⏰', start: 480, activity: true },
  after: { label: 'I stop it by', name: (time, activity) => `${activity}, none after ${time}`, icon: '⛔', start: 1320, activity: true },
  min: { label: 'I do at least', name: (time, activity, minutes) => `${activity}, at least ${minutes} min`, icon: '📈', start: 60, activity: true, amount: true },
  max: { label: 'I do at most', name: (time, activity, minutes) => `${activity}, at most ${minutes} min`, icon: '📉', start: 60, activity: true, amount: true }
}
// The choices of one kind, in minutes. Bedtimes run from the evening to the early morning, because that is how a night is found.
const ruleChoices = kind => timeRules[kind].amount ? Array.from({ length: 25 }, (_, i) => i * 30).filter(n => n || kind === 'max')
  : Array.from({ length: 47 }, (_, i) => (i + 1) * 30).filter(n => kind === 'wake' ? n <= 720 : kind === 'bed' ? n >= 1110 || n < 360 : true)
const scheduleNames = { daily: 'Every day', weekdays: 'Weekdays', weekends: 'Weekends' }
const ruleActivities = () => [['productive', 'Any productive activity'], ...ledger.activities.filter(a => !ledger.isDeleted(a.id)).map(a => [a.id, a.name])]
const ruleKey = rule => ['time', rule.kind, rule.schedule, rule.minutes, ...(timeRules[rule.kind].activity ? [rule.activity] : [])].join(':')
// null: no such rule, or its activity is gone
function readRule(key) {
  const [type, kind, schedule, minutes, ...activity] = String(key).split(':'), rule = { kind, schedule, minutes: Number(minutes), activity: activity.join(':') }
  return type === 'time' && Object.hasOwn(timeRules, kind) && Object.hasOwn(scheduleNames, schedule) && ruleChoices(kind).includes(rule.minutes)
    && (!timeRules[kind].activity || ruleActivities().some(([id]) => id === rule.activity)) ? rule : null
}
function ruleRow(key) {
  const rule = readRule(key)
  if (!rule) return null
  const { name, icon } = timeRules[rule.kind], activity = ruleActivities().find(([id]) => id === rule.activity)?.[1]
  return [name(ledger.goalClock(rule.minutes), activity, rule.minutes) + (rule.schedule === 'daily' ? '' : ' · ' + scheduleNames[rule.schedule]), icon, key]
}
// Whether the log of a day proves the rule. A day that is not over can already prove an early start. "At most" and "none after" need every slot they are about.
function ruleMet({ kind, minutes, activity }, day) {
  if (kind === 'wake') { const time = ledger.wakeTime(day); return time !== null && time <= minutes }
  if (kind === 'bed') { const hours = ledger.bedtime(day); return hours !== null && hours * 60 <= (minutes + 360) % 1440 }   // both counted from 18:00
  const slots = [...ledger.daySlots(day)], at = minutes / 30
  const counts = slot => { const a = ledger.activities[slot.charCodeAt(0) - 65]; return !!a && (activity === 'productive' ? a.group.key === 'productive' : a.id === activity) }
  if (kind === 'before') return slots.slice(0, at).some(counts)
  if (kind === 'after') return !slots.slice(at).some(slot => slot === '-' || counts(slot))
  const time = slots.filter(counts).length * 30
  return kind === 'min' ? time >= minutes : !slots.includes('-') && time <= minutes
}
// Rules to start with, one tap each
const readyRules = () => ['time:wake:daily:360', 'time:bed:daily:1380', 'time:before:daily:480:1.04', 'time:after:daily:1320:2.05'].map(ruleRow).filter(Boolean)
// A streak of this many days survives one missed day, when the next day is done.
const RESCUE = 7
const streakOptions = () => [...activityStreaks(), ...goalStreaks()]
const streakKey = ([, , key]) => key ?? 'log'
// The streaks a person chose in Goals, in the order they were added. Nothing chosen yet: the usual ones.
const shownStreaks = () => settings.streaks
  ? settings.streaks.flatMap(key => key.startsWith('time:') ? [ruleRow(key)].filter(Boolean) : streakOptions().filter(row => streakKey(row) === key))
  : streakRows
// The days that count for a streak, and the streaks they make up to the day `end`.
// A goal for weekdays or weekends skips the other days, so they do not break its streak.
function streakOf(key, end) {
  const goal = key?.startsWith('goal:') && ledger.goals.find(g => goalStreakKey(g) === key)
  const rule = key?.startsWith('time:') && readRule(key)
  if (rule) return dueStreak(rule, new Set(ledger.startedDays.filter(day => day <= end && ledger.goalApplies(rule, day) && ruleMet(rule, day))), end)
  if (!goal) {
    const days = (key ? activityDays.get(key) || [] : rows.map(r => r.day)).filter(day => day <= end)
    let result = ledger.loggingStreaks(days, end, ledger.dayOff, RESCUE)
    // Yesterday's N.R. is entered today. Until then a day that has no points yet does not break the discipline streak.
    if (key === 'discipline' && end === today && (!result.current || result.waiting) && (ledger.focus().get(end - 1)?.values[2] ?? null) === null) { const { current, waiting } = ledger.loggingStreaks(days, end - 1, ledger.dayOff, RESCUE); result = { ...result, current, waiting } }
    return { ...result, days, start: result.longestStart }
  }
  const { sleep, codes } = slotCodes()
  return dueStreak(goal, new Set(rows.filter(r => r.day <= end && ledger.goalApplies(goal, r.day) && ledger.goalOutcome(goal, r.day, sleep, codes.get(goal.activityId)).status === 'Met').map(r => r.day)), end)
}
// The streak of something that is due on some days of the week only: the days in between do not break it.
function dueStreak(goal, met, end) {
  const due = []
  for (let day = ledger.first; day <= end; day++) if (ledger.goalApplies(goal, day) && (met.has(day) || !ledger.dayOff(day))) due.push(day)
  const { current, longest, longestEnd, longestStart, last, waiting } = ledger.loggingStreaks(due.flatMap((day, i) => met.has(day) ? [i] : []), due.length - 1, undefined, RESCUE)
  return { current, longest, longestEnd: due[longestEnd] ?? null, last: due[last] ?? null, start: due[longestStart], waiting, days: [...met] }
}
const weekIndex = day => Math.floor((day + 3) / 7)   // weeks start on Monday
function streakDetail([name, icon, key], on = selected) {
  const { current, longest, longestEnd, last, days } = streakOf(key, on)
  const when = on === today ? 'today' : 'on ' + ledger.fmt(on), done = last === on
  return { name: icon + ' ' + escapeText(name), current, longest, longestEnd, tone: done ? 'pg-good' : current ? 'pg-gold' : '',
    weeks: ledger.loggingStreaks([...new Set(days.map(weekIndex))], weekIndex(on)).current,
    recent: new Set(days.filter(day => day > on - 30)),
    status: done ? '✓ Done ' + when : current && ledger.dayOff(on) ? 'A day off. The streak waits.' : current ? (on === today ? 'Not yet today. Log it to keep the streak.' : 'Not ' + when) : last === null ? 'Not logged yet' : 'Last on ' + ledger.fmt(last) }
}
// The chosen streaks with their numbers, in the chosen order.
function streakList(on = selected) {
  const list = shownStreaks().map(row => ({ row, ...streakDetail(row, on) }))
  return settings.streakOrder === 'own' ? list : list.sort((a, b) => a.current - b.current || a.longest - b.longest)
}
// One line per streak: the last 30 days, the current streak and the best one. Insights also has the weeks in a row.
function streakLines(on = selected, full = false) {
  return streakList(on).map(({ name, current, longest, longestEnd, tone, recent, status, weeks }) => {
    const cells = Array.from({ length: 30 }, (_, i) => `<i class="${recent.has(on - 29 + i) ? 'on' : ''}"></i>`).join('')
    return `<div class="pg-streak" title="${status}"><b>${name}</b><div class="pg-streak-days" role="img" aria-label="${recent.size} of the last 30 days">${cells}</div>
    <div class="pg-streak-count"><strong class="${tone}">${number(current)} <span>${current === 1 ? 'day' : 'days'}</span></strong><small>Best ${number(longest)}</small><span class="sr">${status}</span></div>${full ? `<div class="pg-streak-more"><span>${recent.size} of 30 days</span><span>Weeks in a row: ${number(weeks)}</span>${longest ? `<span>Best until ${ledger.fmt(longestEnd)}</span>` : ''}</div>` : ''}</div>`
  }).join('')
}
function streaks() {
  return `<section class="card" id="pgStreaks"><h2>Streaks</h2>${streakLines() || '<p>No streaks chosen.</p>'}</section>`
}
// A streak of one's own: what, when and on which days. It says how often the log proves it already, before it is added.
let newRule = null
function ruleForm() {
  if (!newRule) return ''
  const kind = timeRules[newRule.kind], key = ruleKey(newRule), added = shownStreaks().some(row => streakKey(row) === key)
  const { recent, longest } = streakDetail(ruleRow(key))
  const select = (name, label, options, value) => `<label>${label}<select data-rule="${name}">${options.map(([id, text]) => `<option value="${escapeText(String(id))}"${id === value ? ' selected' : ''}>${escapeText(text)}</option>`).join('')}</select></label>`
  return `<form id="streakRule" class="goal-fields" aria-label="Your own streak">
    ${select('kind', 'What', Object.entries(timeRules).map(([id, { label }]) => [id, label]), newRule.kind)}
    ${kind.activity ? select('activity', 'Activity', ruleActivities(), newRule.activity) : ''}
    ${select('minutes', kind.amount ? 'Minutes a day' : 'Time', ruleChoices(newRule.kind).map(n => [n, kind.amount ? n + ' min' : ledger.goalClock(n)]), newRule.minutes)}
    ${select('schedule', 'Days', Object.entries(scheduleNames), newRule.schedule)}
    <p id="streakProof" role="status">${added ? 'You have this streak already.' : `Your time log shows it on ${recent.size} of the last 30 days. Best streak: ${number(longest)}.`}</p>
    <div class="buttons"><button class="btn primary" type="submit"${added ? ' disabled' : ''}>Add streak</button><button class="btn" type="button" data-rule-cancel>Cancel</button></div></form>`
}
// Insights: how every streak is going, on the day that Insights is about.
function renderStreakLines(date) {
  refresh()
  const lines = streakLines(date, true)
  el('streakLines').innerHTML = lines ? `${lines}<details class="graph-note"><summary>About this graph</summary><p class="small">An activity counts from 30 minutes a day, a goal when it is met, logging when all 48 slots are filled, and discipline when M.R., Focus and N.R. add up to more than zero. A week counts with at least one such day.</p></details>` : '<p>No streaks chosen.</p>'
}
// The handle that moves a row: with the pointer, or with the arrow keys.
const grip = name => `<button type="button" class="layout-grip" title="${escapeText('Drag to move ' + name)}" aria-label="${escapeText('Drag to move ' + name + '. Use the up or down arrow key to move it with the keyboard.')}">⠿</button>`
// Rows with data-move can be moved among their neighbours in the same box. The neighbours step aside, so the row that is held
// stays in the page and keeps the pointer. moved() is called once, when the row is let go.
function movable(root, moved) {
  let drag = null
  const swap = row => {
    const middle = node => { const box = node.getBoundingClientRect(); return box.top + box.height / 2 }
    for (let next; (next = row.nextElementSibling) && drag.y > middle(next); ) { row.before(next); drag.changed = true }
    for (let prev; (prev = row.previousElementSibling) && drag.y < middle(prev); ) { row.after(prev); drag.changed = true }
  }
  root.addEventListener('pointerdown', event => {
    const handle = event.target.closest('.layout-grip')
    if (!handle || event.button) return
    event.preventDefault(); handle.focus({ preventScroll: true }); handle.setPointerCapture(event.pointerId)
    const row = handle.closest('[data-move]')
    row.classList.add('row-moving')
    drag = { row, pointer: event.pointerId, y: event.clientY, changed: false, scroll: setInterval(() => {
      const step = drag.y < 70 ? -12 : drag.y > innerHeight - 70 ? 12 : 0
      if (step && drag.started) { scrollBy({ top: step, behavior: 'instant' }); swap(row) }
    }, 16) }
  })
  root.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return
    if (Math.abs(event.clientY - drag.y) > 3) drag.started = true
    if (drag.started) { drag.y = event.clientY; swap(drag.row) }
  })
  const drop = event => {
    if (drag?.pointer !== event.pointerId) return
    const { row, changed, scroll } = drag
    clearInterval(scroll); row.classList.remove('row-moving'); drag = null
    if (changed) moved(row.dataset.move)
  }
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(end, drop)
  root.addEventListener('keydown', event => {
    const down = event.key === 'ArrowDown', handle = event.target.closest('.layout-grip')
    if (!handle || !down && event.key !== 'ArrowUp') return
    event.preventDefault()
    const row = handle.closest('[data-move]'), other = down ? row.nextElementSibling : row.previousElementSibling
    if (!other) return
    if (down) row.before(other); else row.after(other)
    moved(row.dataset.move)
  })
}
const movedKeys = root => [...root.querySelectorAll('[data-move]')].map(row => row.dataset.move)
const focusGrip = (root, key) => root.querySelector(`[data-move="${CSS.escape(key)}"] .layout-grip`)?.focus()
// The choice of streaks and their order, in Goals.
function renderStreaks() {
  refresh()
  const shown = shownStreaks(), option = row => `<option value="${escapeText(streakKey(row))}">${row[1]} ${escapeText(row[0])}</option>`
  const free = rows => rows.filter(row => !shown.some(other => streakKey(other) === streakKey(row))).map(option).join('')
  const activities = free(activityStreaks()), goals = free(goalStreaks()), timed = free(readyRules())
  const lines = streakList().map(({ row, name, current, longest, tone }) => {
    return `<tr data-move="${escapeText(streakKey(row))}"><th scope="row"><div class="move-name">${grip(row[0])}<span>${name}</span></div></th><td class="${tone}">${number(current)}</td><td>${number(longest)}</td>
    <td><button type="button" data-streak-remove="${escapeText(streakKey(row))}" aria-label="Remove the ${escapeText(row[0])} streak">×</button></td></tr>`
  }).join('')
  el('goalStreaks').innerHTML = `<section class="card" aria-labelledby="streakSettingsTitle"><div class="heading"><div><h2 id="streakSettingsTitle">Streaks</h2><p>Choose the activities and goals whose streaks the Dashboard shows.</p><p>A streak of 7 days or more survives one missed day, if you do it the day after. It works again after 7 more days.</p></div><div class="buttons">
    ${shown.length > 1 ? `<div class="seg" role="group" aria-label="Order of the streaks">${[['weakest', 'Weakest first'], ['own', 'My order']].map(([key, text]) => `<button type="button" data-streak-order="${key}" aria-pressed="${settings.streakOrder === key}">${text}</button>`).join('')}</div>` : ''}
    <select id="addStreak" aria-label="Add a streak"><option value="">+ Add a streak</option><optgroup label="From your time log">${timed}<option value="own">✏️ Set your own</option></optgroup>${activities && `<optgroup label="Activities">${activities}</optgroup>`}${goals && `<optgroup label="Your goals">${goals}</optgroup>`}</select></div></div>
    ${ruleForm()}
    ${lines ? `<div class="table-scroll"><table class="pg-table streak-choice"><thead><tr><th>Streak</th><th>Days now</th><th>Best</th><th><span class="sr">Remove</span></th></tr></thead><tbody>${lines}</tbody></table></div>` : '<p>No streaks chosen</p>'}</section>`
}
// The reward of one's own. Its streak can be any that exists, also one that is not shown any more.
const rewardRow = key => key.startsWith('time:') ? ruleRow(key) : streakOptions().find(row => streakKey(row) === key)
const rewardRun = key => { const row = rewardRow(key); return row ? streakOf(row[2], today).current : 0 }
function rewardLine() {
  const { reward } = settings, row = reward && rewardRow(reward.streak)
  if (!reward || !row && reward.got === null) return ''
  const run = reward.got === null ? Math.min(reward.days, rewardRun(reward.streak)) : reward.days, left = reward.days - run
  return `<div class="my-reward${left ? '' : ' earned'}"><span aria-hidden="true">🎁</span><div><b translate="no">${escapeText(reward.text)}</b><small>${left ? `<span>${row[1]} <span>${escapeText(row[0])}</span></span> · <span>${number(run)} of ${number(reward.days)} days</span>` : 'You earned it. Enjoy it!'}</small>${bar(run / reward.days)}</div>${left ? `<strong>${number(left)} ${left === 1 ? 'day' : 'days'} left</strong>` : '<a class="btn" href="#goals" data-spot="rewardForm">Next reward</a>'}</div>`
}
// Once it is reached it stays earned, also when the streak ends later.
function checkReward() {
  const { reward } = settings
  if (!reward || reward.got !== null || rewardRun(reward.streak) < reward.days) return
  reward.got = today
  save()
  waiting.push({ icon: '🎁', title: 'Reward earned', text: `${number(reward.days)} days in a row. Now take what you promised yourself.` })
  showCelebration()
}
const rewardLengths = [7, 14, 21, 30, 60, 90, 180, 365]
function rewardDays(chosen) {
  const run = rewardRun(el('rewardStreak').value), days = rewardLengths.filter(n => n > run || n === chosen)
  if (!days.length) days.push((Math.floor(run / 365) + 1) * 365)
  el('rewardDays').innerHTML = days.map(n => `<option value="${n}"${n === chosen ? ' selected' : ''}>${n} days</option>`).join('')
}
function renderReward() {
  if (el('rewardForm').contains(document.activeElement)) return
  refresh()
  const reward = settings.reward?.got === null ? settings.reward : null, rows = shownStreaks(), old = reward && rewardRow(reward.streak)   // an earned one makes room for the next
  const choices = old && !rows.some(row => streakKey(row) === reward.streak) ? [...rows, old] : rows
  el('rewardText').value = reward?.text ?? ''
  el('rewardStreak').innerHTML = choices.map(row => `<option value="${escapeText(streakKey(row))}"${streakKey(row) === reward?.streak ? ' selected' : ''}>${row[1]} ${escapeText(row[0])}</option>`).join('')
  rewardDays(reward?.days)
  el('dropReward').hidden = !settings.reward
}
el('rewardStreak').addEventListener('change', () => rewardDays(Number(el('rewardDays').value)))
el('rewardForm').addEventListener('submit', event => {
  event.preventDefault()
  const text = el('rewardText').value.trim(), streak = el('rewardStreak').value, days = Number(el('rewardDays').value)
  if (!text || !streak || !days) { el('rewardStatus').textContent = 'Write down the reward and choose a streak.'; return }
  settings.reward = { text, streak, days, got: null }
  save()
  el('dropReward').hidden = false
  el('rewardStatus').textContent = 'Saved. The Dashboard counts down to it.'
})
el('dropReward').addEventListener('click', () => {
  settings.reward = null; save()
  el('rewardText').value = ''; el('dropReward').hidden = true; el('rewardStatus').textContent = ''; el('rewardText').focus()
})
// Removing a streak only hides it. Its days stay in the time log, so it is complete again when it is added back.
function changeStreaks(change) {
  settings.streaks = change(shownStreaks().map(streakKey))
  save()
  renderStreaks()
  before = achievements()
  el('addStreak').focus()
}
el('goalStreaks').addEventListener('click', event => {
  const key = event.target.closest('[data-streak-remove]')?.dataset.streakRemove
  if (key) changeStreaks(keys => keys.filter(k => k !== key))
  const order = event.target.closest('[data-streak-order]')?.dataset.streakOrder
  if (order) { settings.streakOrder = order; save(); renderStreaks(); el('goalStreaks').querySelector(`[data-streak-order=${order}]`).focus() }
  if (event.target.closest('[data-rule-cancel]')) { newRule = null; renderStreaks(); el('addStreak').focus() }
})
// A streak that is moved by hand makes the order one's own.
movable(el('goalStreaks'), key => {
  settings.streaks = movedKeys(el('goalStreaks')); settings.streakOrder = 'own'
  save(); renderStreaks(); focusGrip(el('goalStreaks'), key)
})
el('goalStreaks').addEventListener('change', event => {
  const { id, value, dataset: { rule } } = event.target
  if (id === 'addStreak' && value === 'own') newRule = { kind: 'wake', schedule: 'daily', minutes: timeRules.wake.start, activity: '1.04' }
  else if (id === 'addStreak' && value) return changeStreaks(keys => [...keys, value])
  else if (rule) {
    newRule[rule] = rule === 'minutes' ? Number(value) : value
    if (rule === 'kind') newRule.minutes = timeRules[value].start
    if (!ruleActivities().some(([key]) => key === newRule.activity)) newRule.activity = 'productive'
  } else return
  renderStreaks()
  el('goalStreaks').querySelector(`[data-rule=${rule ?? 'kind'}]`).focus()
})
el('goalStreaks').addEventListener('submit', event => {
  event.preventDefault()
  const key = ruleKey(newRule)
  newRule = null
  changeStreaks(keys => [...new Set([...keys, key])])
})
function weekCard(week) {
  return `<section class="card" id="pgWeek"><div class="heading"><div><h2>Weekly challenges</h2><p>${week.length} complete logs · ${bounds(selected, 1).map(ledger.fmt).join(' – ')}</p></div>${settings.enabled.some(Boolean) ? '' : '<a class="btn" href="#goals" data-spot="challengeForm">Choose challenges</a>'}</div>
  ${challenges.map(([name, key], i) => {
    if (!active(i)) return ''
    const goal = areaWeek(i), hours = week.reduce((sum, r) => sum + r[key], 0)
    return `<div class="pg-row"><b>${name}</b><small></small><b class="${hours >= goal ? 'pg-good' : 'pg-gold'}">${hours >= goal ? '✓ ' : ''}${oneDecimal(hours)} of ${oneDecimal(goal)} h</b></div>${bar(hours / goal)}`
  }).join('')}</section>`
}
function slotCodes() {
  const sleep = new Set(), codes = new Map()
  ledger.activities.forEach((a, i) => {
    const slot = String.fromCharCode(i + 65)
    codes.set(a.id, slot)
    if (a.group.key === 'sleep') sleep.add(slot)
  })
  return { sleep, codes }
}
const goalName = goal => goal.type === 'wake' ? 'Wake up' : ledger.activities.find(a => a.id === goal.activityId)?.name || 'Unavailable activity'
function goalMetrics() {
  const { sleep, codes } = slotCodes(), focus = ledger.focus()
  const dates = Array.from({ length: 14 }, (_, i) => selected - 13 + i).filter(day => day >= ledger.first)
  // The average day times the days per week, against the target for a week. All in minutes.
  function amount(name, average, week, days, count, maximum = false) {
    const duration = m => m >= 60 ? oneDecimal(m / 60) + ' h' : number(Math.round(m)) + ' min', actual = average * days
    const ratio = maximum ? (actual <= week ? 1 : week / actual) : actual / week
    const detail = (count ? 'Avg ' + duration(actual) + ' a week · ' : '') + (maximum ? 'Limit ' : 'Goal ') + duration(week) + ' a week'
    return [name, count ? Math.min(1, ratio) : 0, count ? 1 : 0, detail]
  }
  const own = ownGoalKeys(), axes = ledger.goals.map((goal, i) => [own[i], (() => {
    const scheduled = dates.filter(day => ledger.goalApplies(goal, day))
    const results = scheduled.map(day => ledger.goalOutcome(goal, day, sleep, codes.get(goal.activityId))).filter(r => r.actual !== null)
    if (goal.type !== 'wake') return amount(goalName(goal), mean(results, 'actual'), goal.target * goalDays[goal.schedule], goalDays[goal.schedule], results.length, goal.direction === 'max')
    const actual = results.length ? ledger.goalClock(Math.round(mean(results, 'actual'))) : '—'
    return ['Wake up', results.filter(r => r.status === 'Met').length, results.length, 'By ' + ledger.goalClock(goal.target) + ' · Avg ' + actual + ' · ' + goal.schedule + ' (' + scheduled.length + ' due)']
  })()])
  const measured = rows.filter(r => r.day >= dates[0] && r.day <= selected)
  challenges.forEach(([name, key], i) => {
    if (showWeeklyGoal(key, i)) axes.push([key, amount(name, mean(measured, key) * 60, areaWeek(i) * 60, 7, measured.length)])
  })
  if (!goalOff('work')) axes.unshift(['work', amount('Work / Creation', mean(measured, 'workCreation') * 60, workWeek() * 60, 7, measured.length)])
  // Every day with discipline values counts, a day with a negative total as 0. A day with nothing entered yet does not.
  const entered = day => focus.has(day) && (logged(day) > 0 || focus.get(day).values.some((value, i) => i !== 1 && value !== null))
  const pointsGoal = settings.star.disciplinePoints, points = mean(dates.filter(entered).map(day => ({ sum: Math.max(0, focus.get(day).total) })), 'sum')
  if (!goalOff('discipline')) axes.push(['discipline', ['Discipline', Math.min(points ?? 0, pointsGoal), points === null ? 0 : pointsGoal, (points === null ? '' : 'Avg ' + number(Math.round(points)) + ' points a day · ') + 'Goal ' + pointsGoal + ' points a day']])
  return inGoalOrder(axes, ([key]) => key).map(([, axis]) => axis)
}
// The average daily rating of the last 90 days and its metal. The metal follows the rating as shown, so 60 has the metal of 60.
function overall(end) {
  const quarter = rows.filter(r => r.day > end - 90 && r.day <= end), score = mean(quarter, 'rating'), [silver, gold] = settings.rules.overall
  return { quarter, score, silver, gold, tier: score === null ? '' : Math.round(score) >= gold ? 'gold' : Math.round(score) >= silver ? 'silver' : 'bronze' }
}
// The ratings up to a day: its overall rating, and the daily rating of the last rated day, of 7 days and of the best day.
function ratings(end) {
  const { quarter, score, silver, gold, tier } = overall(end), whole = value => value === null ? '—' : Math.round(value)
  // A day has a rating once all 48 slots are logged. Until then the last rated day is shown, under its own date.
  const rated = rows.findLast(r => r.day <= end), day = !rated || rated.day === end ? 'This day' : ledger.fmt(rated.day).replace(/ \d{4}$/, '')
  return { tier, score: whole(score), title: `Colour of the overall rating: bronze below ${silver}, silver from ${silver}, gold from ${gold} · Double-click to open Daily ratings`,
    note: quarter.length ? '90-day average · ' + quarter.length + ' complete' : 'No complete days in the last 90',
    stats: stat(day, whole(rated?.rating ?? null)) + stat('7 days', whole(mean(rows.filter(r => r.day > end - 7 && r.day <= end), 'rating'))) + stat('Best day', whole(quarter.length ? Math.max(...quarter.map(r => r.rating)) : null)) }
}
// The lower half of the trading card.
function cardRatings(end, level) {
  const rank = rankBadge(end), levels = `<div class="card-level"><b>${level}</b><small>Level</small></div>`
  const { tier, score, title, note } = ratings(end)
  return `<div class="card-ratings ${tier} opens-page" id="pgOverall" tabindex="0" aria-description="Press Enter to open Daily ratings" title="${title}"><div class="card-main">${rank}<div class="card-score" id="pgOverallScore" title="${note}"><strong>${score}</strong><small>90-day score</small></div>${levels}</div></div>`
}
// Without the character, in plain mode, the ratings have a plate of their own.
function ratingPlate(end = selected) {
  const { tier, score, title, note, stats } = ratings(end)
  return `<div class="pg-overall ${tier} opens-page" id="pgOverall" tabindex="0" aria-description="Press Enter to open Daily ratings" title="${title}"><div class="pg-ovr"><strong>${score}</strong><small>Overall</small></div>
  <div><b>Daily rating</b><small>${note}</small><div class="pg-ovr-stats">${stats}</div></div></div>`
}
// The picture and its window are fetched the first time someone shares.
let sharing = null
const loadShare = () => sharing ??= new Promise((done, failed) => {
  const code = document.createElement('script')
  code.src = 'share.js'; code.onload = done
  code.onerror = () => { sharing = null; code.remove(); failed(new Error('No connection')) }
  document.body.append(code)
})
// The name and whether it is shown can be changed in Profile and in the window for sharing.
function setUsername(name, shown) {
  settings.username = cleanName(name)
  settings.showUsername = shown
  save()
  renderUsername()
}
function renderUsername() {
  el('username').value = settings.username
  el('showUsername').checked = settings.showUsername
}
for (const id of ['username', 'showUsername']) el(id).addEventListener('change', () => setUsername(el('username').value, el('showUsername').checked))
function share() {
  refresh()
  const full = rows.filter(r => r.day <= today), quarterTo = end => full.filter(r => r.day > end - 90 && r.day <= end)
  const quarter = quarterTo(today).length ? quarterTo(today) : quarterTo(ledger.latest)   // after a long break, the last 90 days that were logged
  const score = quarter.length ? Math.round(mean(quarter, 'rating')) : null, [silver, gold] = settings.rules.overall
  const data = { score, silver, gold, tier: score === null ? '' : score >= gold ? 'gold' : score >= silver ? 'silver' : 'bronze', days: full.length, streak: streakOf(undefined, today).longest, character: null, rank: 0, level: null, username: settings.username, showUsername: settings.showUsername }
  if (!settings.plain) {
    const { total } = experience(full, today), { level, base, next } = levelFor(total, full.length), { rank, shown = rank, provisional = false } = rankNow()
    Object.assign(data, { character: { look: settings, pins: medals(full, today).pins }, rank: shown, provisional, level, progress: Math.max(0, Math.min(1, (total - base) / (next - base))) })
  }
  loadShare().then(() => window.lifeShare.open(data, setUsername), () => show('No connection', '<p>No connection. Check your internet and try again.</p>'))
}
// How far the graph can be trusted: a day that is not fully logged is missing from it. This says something about the data, not about the person,
// so it stands beside the graph and not in it. The goal for it is on the Goals page.
function dataQuality() {
  if (goalOff('quality')) return ''
  const days = Math.min(14, Math.max(1, selected - ledger.first + 1)), open = selected === today && logged(today) < FULL_DAY ? 1 : 0   // today is not over yet
  const due = Math.max(1, days - open), count = rows.filter(r => r.day > selected - days && r.day <= selected).length
  const enough = count / due >= settings.star.timeLog / 7
  return `<span class="pg-quality${enough ? '' : ' low'}" id="pgQuality" title="Data quality: ${count} of ${due} days have all 48 slots filled. ${enough ? 'The graph shows nearly the whole picture.' : 'The missing days are not in the graph.'}">${count} of ${due} days logged</span>`
}
// The daily rating is in the card with the character. Without the game there is no such card, so then it is below the graph.
function goalRadar() {
  const axes = goalMetrics()
  return `<section class="card" id="pgRadar"><div class="heading"><h2 title="Last 14 days">Goals</h2>${dataQuality()}</div>
  <div class="pg-radar">${axes.length ? starGraph(axes) : '<p>No goals chosen.</p>'}
  ${settings.plain ? ratingPlate() : ''}</div></section>`
}
const weekRange = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const weekMetrics = [['Productivity', 'productive'], ['Work / Creation', 'workCreation'], ['Sleep', 'sleep'], ['Family', 'family'], ['Learning', 'learning'], ['Sport', 'sport'], ['Reading', 'reading'], ['Gaming', 'gaming'], ['Screen time', 'screenTime']]
const lessIsBetter = new Set(['gaming', 'screenTime'])
// Clustered columns: for every activity one column per seven days, the newest last and in the strongest shade.
// All weeks use the same weekdays, those that the table compares, so a missing day does not tilt the picture.
// All activities stand in one row, the one with the most time first, and the daily rating at the end on its own scale.
function weekColumns(history, end, weekdays, change) {
  const weeks = [3, 2, 1, 0].map(ago => {
    const last = end - 7 * ago, days = history.filter(r => r.day > last - 7 && r.day <= last && weekdays.has((end - r.day) % 7))
    return { label: weekRange.formatRange(ledger.date(last - 6), ledger.date(last)), days, shade: [30, 48, 70, 100][3 - ago] }
  })
  const cluster = (name, key, unit, max) => `<div class="pg-cluster"><div class="pg-week-columns">${weeks.map(({ label, days, shade }) => {
    const value = mean(days, key), text = value === null ? '–' : oneDecimal(value)
    return `<div title="${name} · ${label} · ${value === null ? 'no complete days' : oneDecimal(value) + unit + ' a day on average, ' + days.length + (days.length === 1 ? ' day' : ' days')}"><span>${text}</span><i style="--share:${value > 0 ? value / max : 0};--shade:${shade}%"></i></div>`
  }).join('')}</div><b>${name}</b><small>${change(key, unit, true)}</small></div>`
  const highest = keys => Math.max(...keys.flatMap(key => weeks.map(w => mean(w.days, key) ?? 0)), .5)
  const hours = highest(weekMetrics.map(([, key]) => key)), all = weeks.flatMap(w => w.days)
  const sorted = [...weekMetrics].sort((a, b) => mean(all, b[1]) - mean(all, a[1]))
  return `<div class="pg-week-key">${weeks.map(w => `<span><i style="--shade:${w.shade}%"></i>${w.label}</span>`).join('')}</div>
  <div class="pg-clusters" tabindex="0" role="group" aria-label="Hours a day in the last four periods of seven days">${sorted.map(([name, key]) => cluster(name, key, ' h', hours)).join('')}${cluster('Daily rating %', 'rating', '%', highest(['rating']))}</div>`
}
// Four periods of seven days, counted back from the latest complete day, so the newest data is always in.
function weekComparison(history, date) {
  const end = history.findLast(r => r.day <= date)?.day ?? date
  const week = history.filter(r => r.day > end - 7 && r.day <= end)
  const byDay = new Map(history.map(r => [r.day, r]))
  const pairs = week.filter(r => byDay.has(r.day - 7)), previous = pairs.map(r => byDay.get(r.day - 7))
  const diff = key => mean(pairs, key) - mean(previous, key)
  const signed = n => (n > 0 ? '+' : '') + oneDecimal(n)
  function change(key, unit, short) {
    if (!pairs.length) return '—'
    const prior = mean(previous, key), delta = diff(key), tone = !delta ? '' : delta > 0 !== lessIsBetter.has(key) ? 'pg-good' : 'pg-gold'
    const percent = prior > 0 ? signed(100 * delta / prior) + '%' : ''
    const text = key === 'rating' ? signed(delta) + ' pp' : short && percent ? percent : signed(delta) + unit + (percent && ' (' + percent + ')')
    return `<span class="${tone}">${text}</span>`
  }
  return { end, week, pairs, previous, change }
}
// The Dashboard shows only the graph. The words about it are in Insights, where a double click leads.
const weekGraph = (history, { end, week, pairs, change }) => weekColumns(history, end, new Set((pairs.length ? pairs : week).map(r => (end - r.day) % 7)), change)
function weeklyReport(history) {
  const comparison = weekComparison(history, selected)
  return `<section class="card" id="pgWeekly"><h2>Week-over-week progress</h2>${comparison.week.length ? weekGraph(history, comparison) : '<p>No complete days yet.</p>'}</section>`
}
// Insights shows the same graph as the Dashboard first. The words and the numbers open with a click.
function weekDetail(history, date) {
  const comparison = weekComparison(history, date), { end, week, pairs, previous, change } = comparison
  const heading = '<h2 id="weekDetailTitle">Week-over-week progress <span class="small">hours a day · the change is against the 7 days before</span></h2>', dates = ledger.fmt(end - 6) + ' – ' + ledger.fmt(end)
  if (!week.length) return heading + '<p>' + dates + ' · No complete days. Choose an earlier date.</p>'
  const top = week.reduce((a, b) => a.productive >= b.productive ? a : b)
  function metric(name, key, unit = ' h') {
    const prior = mean(previous, key)
    return `<tr><th scope="row">${name}</th><td>${pairs.length ? oneDecimal(prior) + unit : '—'}</td>
      <td><b>${oneDecimal(mean(pairs.length ? pairs : week, key)) + unit}</b></td><td>${change(key, unit)}</td></tr>`
  }
  const totals = challenges.flatMap(([name, key], i) => {
    if (!active(i)) return []
    const goal = areaWeek(i), hours = week.reduce((sum, r) => sum + r[key], 0)
    return [{ name, key, hours, goal, share: hours / goal }]
  })
  const miss = week.length === 7 && totals.filter(t => t.share < 1).sort((a, b) => b.share - a.share)[0]   // the nearest one
  let action = 'Keep the most productive part of your week free for focused work.'
  if (miss) {
    const suggestion = { productive: 'Schedule a focus block before optional screen time.', family: 'Reserve uninterrupted family time.', sleep: 'Protect your bedtime by ending work earlier.', learning: 'Schedule a learning session.', reading: 'Set aside a reading block.', sport: 'Plan a session around recovery.' }
    action = suggestion[miss.key]
  } else if (week.length < 7) action = 'Complete the ' + (7 - week.length) + ' missing daily logs to assess all goals.'
  // The seven days as columns with the best one marked, and the goals of the week as bars.
  const days = Array.from({ length: 7 }, (_, i) => week.find(r => r.day === end - 6 + i) ?? { day: end - 6 + i }), weekday = day => ledger.date(day).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })
  const columns = days.map(r => `<div${r === top ? ' class="best"' : ''}><b>${r.productive === undefined ? '–' : oneDecimal(r.productive)}</b><span><i style="height:${100 * (r.productive ?? 0) / (top.productive || 1)}%"></i></span><small>${weekday(r.day)}</small></div>`).join('')
  const goals = totals.map(t => `<div${t.share >= 1 ? ' class="met"' : ''}><span>${t.name}</span><span><i style="width:${100 * Math.min(1, t.share)}%"></i></span><b>${oneDecimal(t.hours)}</b><small>${t.share >= 1 ? '✓' : ''} of ${oneDecimal(t.goal)} h</small></div>`).join('')
  const pictures = `<div class="week-pictures"><div><h3>Productive hours</h3><div class="day-columns">${columns}</div><p class="finding">Best day: ${ledger.fmt(top.day)}</p></div>
    <div><h3>Goals of the week</h3>${goals ? `<div class="results-bars">${goals}</div>` : '<p>Choose weekly challenges in Goals.</p>'}<p class="finding">Next 7 days: ${action}</p></div></div>`
  return `${heading}${week.length < 7 ? `<p>${week.length} of 7 days complete</p>` : ''}${weekGraph(history, comparison)}
  <details class="week-numbers"><summary>More stats and insights</summary>${pictures}
  <div class="table-scroll"><table class="pg-table"><thead><tr><th>Daily average</th><th>7 days before</th><th>Last 7 days</th><th>Change</th></tr></thead>
  <tbody>${weekMetrics.map(([name, key]) => metric(name, key)).join('')}${metric('Daily rating', 'rating', '%')}</tbody></table></div></details>`
}

// ---------- achievements ----------
const rewardQuote = `<figure class="saying"><blockquote>What is rewarded gets repeated.</blockquote><figcaption><a href="https://jamesclear.com/?p=40565" target="_blank" rel="noopener noreferrer" title="Read the source for this quote"><span translate="no">— James Clear</span></a></figcaption></figure>`
const periods = ['Day','Week','Month','Quarter','Half-year','Year']
const periodNames = [['day','days'],['week','weeks'],['month','months'],['quarter','quarters'],['half-year','half-years'],['year','years']]
function bounds(day, index) {
  const d = ledger.date(day)
  if (index < 2) {
    const first = index ? day - (d.getUTCDay() + 6) % 7 : day
    return [first, first + (index ? 6 : 0)]
  }
  const span = [1, 3, 6, 12][index - 2], month = Math.floor(d.getUTCMonth() / span) * span
  const start = m => Date.UTC(d.getUTCFullYear(), m, 1) / 86400000
  return [start(month), start(month + span) - 1]
}
// The longest calendar period filled without a gap: a full week, month, quarter and so on.
function inputTrack(history, end, since = -Infinity) {
  const days = history.map(r => r.day)
  const track = { name: 'Daily inputs', icon: '📅', days, streak: ledger.loggingStreaks(days, end, ledger.dayOff, RESCUE), level: 0 }
  // How many of each calendar period have been filled completely.
  track.totals = periods.map(() => 0)
  for (let i = 0; i < periods.length; i++) {
    let earned = 0, last, run = 0, previous
    for (const day of days) {
      run = previous === day - 1 ? run + 1 : 1
      previous = day
      if (day < since) continue
      const [a, b] = bounds(day, i)
      if (day === b && run >= b - a + 1) { earned++; last = day }
    }
    track.totals[i] = earned
    if (earned) Object.assign(track, { tier: periods[i], level: earned, last })
  }
  return track
}
function milestones(track) {
  return `<section class="card" id="pgInputs"><div class="heading"><h2>Daily inputs</h2>
  <p>Streak ${track.streak.current} · Best ${number(track.streak.longest)}${track.level ? ' · ' + track.icon + ' ' + track.tier + ' × ' + number(track.level) : ''}</p></div>
  <div class="pg-periods">${periods.map((name, i) => {
    const [a, b] = bounds(selected, i), n = track.days.filter(day => day >= a && day <= selected).length, target = b - a + 1
    return `<div title="${ledger.fmt(a)} – ${ledger.fmt(b)} · All 48 slots per day"><div class="pg-row"><b>${name}</b><small>${n}/${target}${n === target ? ' ✓' : ''}</small></div>${bar(n / target)}<p class="pg-total"><b>${number(track.totals[i])}</b> ${periodNames[i][track.totals[i] === 1 ? 0 : 1]} completed</p></div>`
  }).join('')}</div></section>`
}
// What a person is measured against for the badges about getting better: only their own goal and their own earlier weeks.
// A week counts on its Sunday, when all its days are logged, against at least 14 logged days before it.
function ownProgress(history) {
  const byDay = new Map(history.map(row => [row.day, row])), better = new Set(), lessScreen = new Set()
  const before = (sunday, weeks) => Array.from({ length: 7 * weeks }, (_, i) => byDay.get(sunday - 7 - i)).filter(Boolean)
  const average = (list, value) => list.reduce((sum, row) => sum + value(row), 0) / list.length
  const rating = row => row.rating, screens = row => row.screenTime + row.gaming
  for (const { day } of history) {
    if (ledger.date(day).getUTCDay() !== 0) continue
    const week = Array.from({ length: 7 }, (_, i) => byDay.get(day - i)).filter(Boolean), month = before(day, 4), two = before(day, 8)
    if (week.length < 7) continue
    if (month.length >= 14 && average(week, rating) > average(month, rating)) better.add(day)
    // Less than an hour a day is no habit to break.
    if (two.length >= 28 && average(two, screens) >= 1 && average(week, screens) <= .75 * average(two, screens)) lessScreen.add(day)
  }
  // Something finished on My list, or an experiment, counts on the first full log from that day on.
  function onFullLogs(days) {
    const counts = new Map(); let next = 0
    for (const day of days) {
      while (next < history.length && history[next].day < day) next++
      if (next < history.length) counts.set(history[next].day, (counts.get(history[next].day) ?? 0) + 1)
    }
    return counts
  }
  const finished = onFullLogs(ledger.finishedDays()), experiments = onFullLogs(ledger.experimentDays())
  // How many nights in a row, up to this one, began within the same hour. And how many full days in a row since a break.
  const steady = new Map(), comeback = new Map(); let nights = [], run = 0, returned = false
  history.forEach(({ day }, i) => {
    const gap = i ? day - history[i - 1].day - 1 : 0, bedtime = byDay.has(day - 1) ? ledger.bedtime(day) : null
    nights = bedtime === null ? [] : [...nights, bedtime]
    while (nights.length && Math.max(...nights) - Math.min(...nights) > 1) nights.shift()
    steady.set(day, nights.length)
    if (gap) { run = 0; returned = gap >= 3 }
    comeback.set(day, returned ? ++run : 0)
  })
  return { sleepGoal: sleepGoal(), better, lessScreen, finished, experiments, steady, comeback, allDone: day => ledger.result(day) === resultNames.length - 1 }
}
function badgeStats(history, end, since = -Infinity) {
  const focus = ledger.focus(), own = ownProgress(history)
  return badgeRules().map(([name, , description, value, weekly = false], i) => {
    const target = settings.rules.badges[i]
    const inARow = weekly === 'run' || weekly === 'once'
    let total = 0, last, level = 0, weekStart, days = 0, earned = -Infinity
    for (const row of history) {
      if (inARow) {
        // A long run earns the badge again after as many new days.
        const run = value(row, focus, own) || 0
        total = weekly === 'run' ? Math.min(run, row.day - earned) : run
        if (total === target) { earned = row.day; if (row.day >= since) { level++; last = row.day } }
        continue
      }
      if (weekly) {
        const start = bounds(row.day, 1)[0]
        if (start !== weekStart) { total = 0; days = 0; weekStart = start }
      }
      const prior = total
      days++
      total += Number(value(row, focus, own) || 0)
      const crossed = weekly === 'average' ? Number(days === 7 && total >= 7 * target) : weekly ? Number(prior < target && total >= target) : Math.floor(total / target) - Math.floor(prior / target)
      if (crossed && row.day >= since) { level += crossed; last = row.day }
    }
    if (inARow) { if (!history.length || history.at(-1).day < end - 1) total = 0 }
    else if (weekly && weekStart !== bounds(end, 1)[0]) { total = 0; days = 0 }
    if (weekly === 'average' && days) total /= days
    return { name, description, target, total, last, level, weekly, days, icon: badgeIcons[i] }
  })
}
// What is left to a medal, in words: "2 days left".
function medalLeft({ description, target, total, weekly }) {
  const hours = description.startsWith('hours'), unit = hours ? ' h' : ' ' + (description.match(/^(weeks|things|nights|experiments)/)?.[0] ?? 'days')
  const left = target - (weekly ? total : total % target)
  return (hours ? oneDecimal : number)(left) + (left === 1 ? unit.replace(/s$/, '') : unit) + ' left'
}
// The medal that is nearly earned, because the last steps to something are the easiest to take. A medal of this week only
// counts while enough days are left for it, and an average has nothing to count down.
function closestMedal(badges, next, end) {
  const daysLeft = bounds(end, 1)[1] - end + 1
  const open = badges.filter((badge, i) => (i >= 5 || badge === next) && badge.weekly !== 'average').map(badge => {
    const part = badge.weekly ? badge.total / badge.target : badge.total % badge.target / badge.target
    return { ...badge, part, possible: badge.weekly !== true || badge.description.startsWith('hours') || badge.target - badge.total <= daysLeft }
  }).filter(({ part, possible }) => possible && part >= .5 && part < 1)
  return open.sort((a, b) => b.part - a.part)[0]
}
function awards(badges) {
  const group = (title, id, list) => `<section class="card" id="${id}"><h2>${title} · ${list.length}</h2><div class="pg-tiles">${list.map(({ name, description, target, total, last, level, icon, weekly, days }) => {
    const hours = description.startsWith('hours'), inARow = weekly === 'run' || weekly === 'once'
    const unit = hours ? ' h' : ' ' + (description.match(/^(weeks|things|nights|experiments)/)?.[0] ?? 'days'), amount = hours ? oneDecimal : number
    const status = weekly === 'average' && days < 7 ? days + '/7 days logged' : total >= target ? 'Achieved' : amount(target - total) + (target - total === 1 ? unit.replace(/s$/, '') : unit) + ' left'
    const progress = weekly ? Math.min(total, target) : total % target
    return `<article><div class="pg-row"><div class="pg-medal ${level ? 'earned' : ''}">${icon}</div><b class="${level ? 'pg-good' : ''}">${level ? '✓ Level ' + number(level) : 'In progress'}</b></div>
    <h3>${name}</h3><p>${weekly ? 'Badge for ' : 'Every '}${number(target)} ${description}${weekly === true ? ' in a week' : ''}</p>
    ${level ? '<p>' + number(level) + ' earned · Latest ' + ledger.fmt(last) + '</p>' : ''}
    ${bar(progress / target)}<small>${inARow ? amount(total) + unit + ' in a row · ' + status : weekly ? 'This week · ' + (weekly === 'average' && !days ? '—' : amount(total) + unit + (weekly === 'average' ? ' avg' : '')) + ' · ' + status : 'Level ' + (level + 1) + ' · ' + amount(progress) + ' of ' + amount(target) + (hours ? ' hours' : unit)}</small></article>`
  }).join('')}</div></section>`
  return group('Earned', 'pgEarned', badges.filter(b => b.level)) + group('In progress', 'pgRemaining', badges.filter(b => !b.level))
}

// The first five badges are tiers of one award: show the highest earned and the next one.
function medals(history, end, since) {
  const track = inputTrack(history, end, since), badges = badgeStats(history, end, since)
  const tiers = badges.slice(0, 5), highest = tiers.findLast(b => b.level), next = tiers.find(b => !b.level)
  return { track, badges, highest, next, pins: [highest, ...badges.slice(5), track].filter(b => b?.level) }
}

// ---------- year in review ----------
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

// ---------- celebrations ----------
// A small message when an entry brings a badge, a level, a personal record, a record streak or a better week.
// People are compared only with their own past, and the text names what they did. A lower result never gets a message.
let before = null
const celebrated = new Set(), waiting = []
const recordFields = [['Productive hours','productive',' h'],['Daily rating','rating','%'],['Focus block','longest',' min'],['Work / Creation','workCreation',' h'],['Learning','learning',' h']]
function achievements() {
  const history = rows.filter(r => r.day <= today), xp = experience(history, today)
  const week = history.length ? bounds(history.at(-1).day, 1)[0] : 0
  const average = start => { const days = history.filter(r => r.day >= start && r.day < start + 7); return days.length === 7 ? mean(days, 'rating') : null }
  return {
    rules: JSON.stringify(settings.rules), count: history.length, days: new Map(history.map(r => [r.day, r])),
    level: levelFor(xp.total, history.length), badges: badgeStats(history, today), inputs: inputTrack(history, today).totals,
    records: recordFields.map(([, key]) => history.reduce((best, r) => r[key] > (best?.[key] ?? 0) ? r : best, null)),
    streaks: new Map(shownStreaks().map(row => [streakKey(row), streakOf(row[2], today)])),
    week, average: average(week), lastAverage: average(week - 7)
  }
}
function improvements(old, now) {
  const found = [], add = (key, message) => { if (!celebrated.has(key)) { celebrated.add(key); found.push(message) } }
  if (now.level.level > old.level.level) add('level' + now.level.level, messages.level(now.level.level, now.count, now.level.xpLeft))
  now.records.forEach((row, i) => {
    const [name, key, unit] = recordFields[i], best = old.records[i]
    // The first week only sets the starting point.
    if (old.count < 7 || !row || !best || row[key] <= best[key]) return
    add('record' + key + row[key], messages.record(name, row[key], row[key] - best[key], unit, ledger.fmt(row.day)))
  })
  shownStreaks().forEach(row => {
    const [name, icon] = row, key = streakKey(row), { longest, start, current, waiting } = now.streaks.get(key), last = old.streaks.get(key)
    if (last?.waiting && !waiting && current > last.current) return add('saved' + key + ':' + current, messages.saved(name, icon, current))
    if (!last || longest <= last.longest || longest < 3) return
    // A record that keeps growing is news once a week, not every day.
    const same = start === last.start
    if (same && Math.floor(longest / 7) === Math.floor(last.longest / 7)) return
    add('streak' + key + ':' + longest, messages.streak(name, icon, longest, same ? 0 : last.longest))
  })
  const period = now.inputs.findLastIndex((n, i) => i && n > old.inputs[i])
  if (period > 0) add('inputs' + period + ':' + now.inputs[period], messages.period(...periodNames[period], now.inputs[period]))
  now.badges.forEach((badge, i) => {
    if (badge.level > old.badges[i].level) add('badge' + i + ':' + badge.level, messages.badge(badge))
  })
  // The week that was just completed, against the one before it.
  if (now.average !== null && now.lastAverage !== null && now.average - now.lastAverage >= 1 && (old.week !== now.week || old.average === null))
    add('week' + now.week, messages.week(now.lastAverage, now.average))
  return found
}
function celebrate() {
  const old = before, now = before = achievements()
  // Changed requirements and a whole imported history are no achievement of the moment: only remember them.
  if (!old || old.rules !== now.rules || [...now.days.keys()].filter(day => !old.days.has(day)).length > 7) return
  if (settings.plain) return
  waiting.push(...improvements(old, now))
  showCelebration()
}
function showCelebration() {
  if (!waiting.length) return
  // After "Day fully logged", the rank and the overall rating, never on top of them.
  const open = document.querySelector('dialog[open]')
  if (open) { open.addEventListener('close', () => setTimeout(showCelebration, 50), { once: true }); return }
  showItems(waiting.splice(0))
}

// ---------- dialogs ----------
function show(title, body) {
  el('progressMessage').innerHTML = '<h2>' + title + '</h2>' + body
  if (!el('progressDialog').open) el('progressDialog').showModal()
}
function showReview(row) {
  show('Daily review', `<p>${ledger.fmt(row.day)}</p><div class="pg-stats">${stat('Rating', oneDecimal(row.rating) + '%')}${stat('Productive', oneDecimal(row.productive) + ' h')}${stat('Sleep', oneDecimal(row.sleep) + ' h')}${stat('Family', oneDecimal(row.family) + ' h')}</div>
  <p>Work / Creation · ${row.workCreation} h<br>Learning · ${row.learning} h<br>Longest productive block · ${row.longest} min</p>`)
}
function showGoals(row) {
  const { sleep, codes } = slotCodes()
  const due = ledger.goals.filter(goal => ledger.goalApplies(goal, row.day)).map(goal => {
    const result = ledger.goalOutcome(goal, row.day, sleep, codes.get(goal.activityId))
    const time = n => goal.type === 'wake' ? ledger.goalClock(n) : n + ' min'
    return '<p>' + escapeText(goalName(goal)) + ' · ' + (goal.type === 'wake' ? 'by ' : goal.direction === 'min' ? 'at least ' : 'at most ') + time(goal.target) + ' · ' + (result.actual === null ? '' : time(result.actual) + ' · ') + '<b>' + result.status + '</b></p>'
  }).join('')
  const fallback = challenges.map(([name, key], i) => active(i) ? '<p>' + name + ' · ' + oneDecimal(row[key]) + ' h this day · Goal ' + oneDecimal(areaWeek(i)) + ' h a week</p>' : '').join('')
  let earned = ''
  if (!checked(row.day)) {
    settings.checked = [...settings.checked, row.day].sort((a, b) => a - b)
    save()
    render()
    earned = '<p class="pg-gold"><b>+10 XP</b></p>'
  }
  show('Goals', '<p>' + ledger.fmt(row.day) + '</p>' + (due || (ledger.goals.length ? '<p>No goals apply to this day.</p>' : fallback)) + earned)
}
function showExperience(end) {
  const history = rows.filter(r => r.day <= end), xp = experience(history, end)
  const recent = recentXp(xp.total, end).map(r => r.label + ' · +' + number(r.gain) + ' XP').join('<br>')
  show('Experience points', `<p>Through ${ledger.fmt(end)}</p><p>${recent}</p><p>${number(history.length)} complete logs × 50 XP<br>${number(xp.disciplineDays)} complete discipline entries × 20 XP<br>Discipline points (M.R. + Focus + N.R.) · ${number(xp.points)} XP<br>Daily reviews and goal checks · ${number(xp.reviews)} XP<br>Finished in My list: ${number(xp.done.count)} · ${number(xp.done.xp)} XP</p>
  <p>Logging all 48 slots also earns the 20 XP daily review. Checking goals earns 10 XP once per complete day. Each discipline point is 1 XP, on top of the 100 XP a day can earn. Ratings, challenges and badges do not change XP. Selecting a past date shows your level at that point.</p>
  <p>Finishing something in Resources, My list: 100 XP for a book, course or certification and 20 XP for a podcast or film. Each counts once, and at most 200 XP a day.</p>`)
}

// ---------- page ----------
// The overview fills sections of the Dashboard (data-part), so they can be moved, resized and hidden
// like the rest of it. The other tabs take the place of those sections.
const page = el('dashboardView'), root = el('progressContent')
let shownEnd = selected, datesOpen = false
function render() {
  const year = tab === 'year'
  root.replaceChildren()
  for (const part of page.querySelectorAll('[data-part]')) part.replaceChildren()   // only one copy of each id
  el('dashboardSections').hidden = tab !== 'overview'
  root.hidden = tab === 'overview'
  el('layoutLock').hidden = tab !== 'overview'
  for (const button of document.querySelectorAll('#progressTabs button')) button.setAttribute('aria-pressed', String(button.dataset.tab === tab))
  el('openDates').hidden = year
  el('openDates').setAttribute('aria-expanded', String(datesOpen))
  el('shownDay').textContent = selected === today ? '' : ledger.fmt(selected)   // another day than today is always named
  el('progressDates').hidden = year || !datesOpen
  el('progressYears').hidden = !year || !rows.length
  el('progressDay').min = ledger.iso(Math.min(ledger.first, today))
  el('progressDay').max = ledger.iso(limit)
  el('progressDay').value = ledger.iso(selected)
  el('progressBack').disabled = selected <= ledger.first
  el('progressNext').disabled = selected >= limit
  if (year) {
    const years = [...new Set(rows.map(r => ledger.date(r.day).getUTCFullYear()))].reverse()
    if (reviewYear !== 'all' && !years.includes(reviewYear)) reviewYear = usualYear() ?? 'all'
    el('progressYears').innerHTML = [...years, 'all'].map(y => `<option value="${y}" ${reviewYear === y ? 'selected' : ''}>${y === 'all' ? 'All history' : y}</option>`).join('')
  }
  const oneYear = year && reviewYear !== 'all'
  const since = oneYear ? Date.UTC(reviewYear, 0, 1) / 86400000 : -Infinity
  // Year in review shows the card as it was on the last day of the year. A year that isn't over yet, and All history, show the one of today.
  const end = year ? Math.min(today, oneYear ? Date.UTC(reviewYear, 11, 31) / 86400000 : today) : selected
  const history = rows.filter(r => r.day <= end), row = history.find(r => r.day === selected)
  const { track, badges, highest, next, pins } = medals(history, end, since)
  shownEnd = end
  // Achievements and Year in review are about the character, so there it always has its full size.
  const level = levelCard(experience(history, end).total, history.length, end, tab === 'overview' ? !settings.largeCard : null)
  if (tab === 'overview') {
    const own = ledger.reviewFocus()?.change ?? ''
    const parts = { today: window.lifeToday.html(ledger.facts(), selected, { weights: ledger.balanceWeights(), plan: ledger.plan(selected), steps: ledger.steps, own }), level, streaks: streaks(), goalBalance: goalRadar(),
      challenges: weekCard(history.filter(r => r.day >= bounds(selected, 1)[0])), weekReview: weeklyReport(history) }
    for (const [name, html] of Object.entries(parts)) page.querySelector(`[data-part=${name}]`).innerHTML = html
    // The streaks that go on if the day that is shown is done. A past day can no longer change.
    const rescue = selected === today ? shownStreaks().map(([name, icon, key]) => ({ name: icon + ' ' + name, ...streakOf(key, today) })).filter(streak => streak.waiting) : []
    if (rescue.length) el('pgStreaks')?.insertAdjacentHTML('beforeend', `<div class="streak-rescue"><b>One day was missed. Do it today and the streak goes on:</b> ${rescue.map(({ name, current }) => `<span>${escapeText(name)}</span> <span>(${number(current)} ${current === 1 ? 'day' : 'days'})</span>`).join(', ')}</div>`)
    el('pgToday')?.insertAdjacentHTML('beforeend', planRow(selected))
    const medal = settings.plain ? null : closestMedal(badges, next, selected)
    if (medal) el('pgStreaks')?.insertAdjacentHTML('beforeend', `<div class="closest-medal"><span aria-hidden="true">${medal.icon}</span><div><b><span>Closest medal:</span> <span>${medal.name}</span></b><small>${medal.weekly ? 'Badge for ' : 'Every '}${number(medal.target)} ${medal.description}${medal.weekly === true ? ' in a week' : ''}</small>${bar(medal.part)}</div><strong>${medalLeft(medal)}</strong></div>`)
    el('pgStreaks')?.insertAdjacentHTML('beforeend', rewardLine())
    const words = page.querySelector('.today-own')
    if (words) words.textContent = own   // the person's own text
  } else root.innerHTML = level + (year ? annualReport(reviewYear, pins) : rewardQuote + milestones(track) + awards(badges.filter((b, i) => i >= 5 || b === next || b === highest)))
  // The report lists the badges of its year. The character wears all medals it had by then, as on the Dashboard.
  figures.mountCharacter(el('pgExplorer'), settings, oneYear ? medals(history, end).pins : pins, !arrived)
  renderCheckin()
  arrived = true
}
// The check-in is about the chosen day, which is today when the app opens.
function renderCheckin() {
  const row = rows.find(r => r.day === selected)
  el('checkinBody').innerHTML = daily(row)
  el('openCheckin').textContent = `Daily input · ${checkinScore(row)}%`
  renderMute()
}
// On a visit it opens by itself when more than 4 half hours of today have passed and are unassigned, unless this is muted or the
// person came to log time. Time logged ahead counts as logged.
function welcome() {
  if (ledger.guided() || settings.muteCheckin || window.lifeRoutes.page() === 'entry' || ledger.dayOff(today)) return   // nobody is reminded on a day off
  // One message at a time: a new rank comes first.
  const open = document.querySelector('dialog[open]')
  if (open) { open.addEventListener('close', () => setTimeout(welcome), { once: true }); return }
  refresh()
  if (ledger.unassigned(today) <= 4) return
  openCheckin(true)
}
// The ring fills from zero each time the pop-up opens.
function openCheckin(visit) {
  shownScore = 0
  renderCheckin()
  el('checkinDialog').classList.toggle('visit', visit)
  el('checkinDialog').showModal()
  el('checkinDialog').focus()   // not on the ×, which would light up
}
const bell = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20a2 2 0 0 0 4 0"/><path class="slash" d="M4 4l16 16"/></svg>'
function renderMute() {
  const muted = settings.muteCheckin
  el('muteCheckin').setAttribute('aria-pressed', muted)
  el('muteCheckin').innerHTML = bell + (muted ? 'Unmute' : 'Mute')
  el('muteNote').textContent = muted ? 'Muted. It opens only from the button on the Dashboard.' : 'Opens when you visit, if more than 4 blocks are unassigned.'
}
el('openCheckin').addEventListener('click', () => openCheckin(false))
el('closeCheckin').addEventListener('click', () => el('checkinDialog').close())
el('checkinDialog').addEventListener('click', event => { if (event.target === el('checkinDialog')) el('checkinDialog').close() })   // beside the pop-up
el('muteCheckin').addEventListener('click', () => { settings.muteCheckin = !settings.muteCheckin; save(); renderMute() })
function saveDiscipline() {
  for (const [id, day, i] of [['checkinMR', selected, 0], ['checkinNR', selected - 1, 2]]) {
    const input = el(id)
    if (input && !input.validity.badInput) ledger.setDiscipline(day, i, input.value === '' ? null : input.valueAsNumber)
  }
}
el('checkinDialog').addEventListener('submit', event => {
  if (event.target.id !== 'checkinDiscipline') return
  event.preventDefault()
  saveDiscipline()
  refresh()
  render()
  el('checkinDialog').focus()
})
el('checkinDialog').addEventListener('click', event => {
  const key = event.target.closest('[data-routine]')?.dataset.routine
  if (!key) return
  const [kind, day, id] = key.split(',')
  saveDiscipline()   // what was typed for the other routine stays
  ledger.toggleRoutine(kind, Number(day), id)
  refresh()
  render()
  el('checkinDialog').querySelector(`[data-routine="${key}"]`)?.focus()
})
el('checkinDialog').addEventListener('change', event => {
  if (event.target.id !== 'checkinKind') return
  saveDiscipline()
  ledger.setDayType(selected, event.target.value)
  refresh()
  render()
  el('checkinKind').focus()
})
for (const area of [el('checkinDialog'), el('answersBody')]) area.addEventListener('click', event => {
  if (!event.target.dataset.result) return
  const [day, value] = event.target.dataset.result.split(',').map(Number), same = ledger.result(day) === value
  ledger.setResult(day, same ? null : value)   // the same answer again takes it back
  for (const button of event.target.parentElement.children) button.setAttribute('aria-pressed', button === event.target && !same)
})
for (const area of [el('checkinDialog'), el('answersBody')]) area.addEventListener('click', event => {
  if (!event.target.dataset.energy) return
  const [day, i, value] = event.target.dataset.energy.split(',').map(Number), same = ledger.energy(day)[i] === value
  ledger.setEnergy(day, i, same ? null : value)   // the same number again takes it back
  for (const button of event.target.parentElement.children) button.setAttribute('aria-pressed', button === event.target && !same)
})
el('answersBody').addEventListener('click', event => {
  const day = Number(event.target.closest('[data-goals]')?.dataset.goals)
  if (!day) return
  refresh()
  const row = rows.find(r => r.day === day)
  if (row) { showGoals(row); renderAnswers(day) }
})
function changeSize() { settings.largeCard = !settings.largeCard; save() }
function pick(day) { selected = day; render(); ledger.moved() }
for (const area of [page, el('checkinDialog')]) area.addEventListener('click', event => {
  const target = event.target.closest('[data-act]')
  if (!target) return
  const { act } = target.dataset
  if (act === 'none') return
  if (el('checkinDialog').contains(target)) {
    if (act === 'discipline') { [el('checkinMR'), el('checkinNR')].find(input => input.value === '')?.focus(); return }
    saveDiscipline()   // what was typed stays when another step is opened
  }
  const row = rows.find(r => r.day === selected)
  if (act === 'quarters') {
    const open = target.getAttribute('aria-expanded') !== 'true'
    target.setAttribute('aria-expanded', String(open))
    for (let line = target.closest('tr').nextElementSibling; line?.classList.contains('pg-quarter'); line = line.nextElementSibling) line.hidden = !open
  }
  if (act === 'entry') {
    el('checkinDialog').close()
    ledger.openDay(selected)
  }
  if (act === 'review' && row) showReview(row)
  if (act === 'goals' && row) showGoals(row)
  if (act === 'checkin') { event.preventDefault(); openCheckin(false) }
  if (act === 'xp') showExperience(shownEnd)
  if (act === 'rank') showRanks(shownEnd)
  if (act === 'share') share()
  if (act === 'size') { changeSize(); render(); page.querySelector('[data-act=size]').focus() }
})
el('progressTabs').addEventListener('click', event => {
  if (!event.target.dataset.tab) return
  tab = event.target.dataset.tab
  render(); ledger.moved(true); scrollTo({ top: 0, behavior: 'instant' })
})
el('progressYears').addEventListener('change', event => { reviewYear = event.target.value === 'all' ? 'all' : Number(event.target.value); render(); ledger.moved(true) })
el('progressDay').addEventListener('change', event => {
  const value = ledger.parse(event.target.value)
  pick(value >= ledger.first && value <= limit ? value : selected)
})
el('openDates').addEventListener('click', () => { datesOpen = !datesOpen; render() })
el('progressBack').addEventListener('click', () => pick(selected - 1))
el('progressNext').addEventListener('click', () => pick(selected + 1))
el('progressToday').addEventListener('click', () => pick(today))
el('progressLatest').addEventListener('click', () => pick(ledger.latest))
el('closeProgressDialog').addEventListener('click', () => el('progressDialog').close())

// ---------- all goals, edited on the Goals page ----------
// keep: numbers that were typed and not saved yet stay in their fields.
function renderStarGoals(keep = false) {
  const typed = keep ? [...el('starRows').querySelectorAll('[data-move] input')].filter(input => input.value !== input.defaultValue).map(input => [input.closest('[data-move]').dataset.move, input.value]) : []
  const field = (id, name, value, unit, max, step, min = step) => `<label><input type="number" required id="${id}" aria-label="${escapeText(name)}, ${unit}" min="${min}" max="${max}" step="${step}" value="${value}"> ${unit}</label>`
  const row = (key, name, about, control, line = '', drop = `data-goal-off="${key}"`) => [key, `<div class="pg-row" data-move="${escapeText(key)}"><div class="move-name">${grip(name)}<span><b>${escapeText(name)}</b><small>${escapeText(about)}</small></span></div>${line && `<div class="goal-line" data-line="${line}"><span role="img"><i></i><u></u></span><em></em></div>`}<div class="pg-actions">${control}<button type="button" class="row-remove" ${drop} aria-label="${escapeText('Remove ' + name)}">×</button></div></div>`]
  const perDay = week => oneDecimal(week / 7) + ' h a day on average'
  const keys = ownGoalKeys(), own = ledger.goals.map((goal, i) => {
    const drop = `data-goal-drop="${i}"`, name = goalName(goal), days = goalDays[goal.schedule], edit = `<button class="btn" type="button" data-goal="${i}" aria-label="Edit ${escapeText(name)}">Edit</button>`
    if (goal.type === 'wake') return row(keys[i], name, 'By ' + ledger.goalClock(goal.target) + ' on ' + days + ' days a week', edit, '', drop)
    return row(keys[i], name, (goal.direction === 'min' ? 'At least' : 'At most') + ', over ' + days + ' days a week', edit + field('starGoal' + i, name, goalWeek(goal), 'hours / week', 24 * days, .1, goal.direction === 'min' ? .1 : 0), 'starGoal' + i, drop)
  })
  // A goal of the person's own takes the place of the challenge for the same activity.
  const weekly = challenges.map(([name, key], i) => showWeeklyGoal(key, i) ? row(key, name, perDay(challengeWeek(i)), field('starChallenge' + i, name, challengeWeek(i), 'hours / week', 168, .5), 'starChallenge' + i) : null)
  const below = limits.map(([key, name, about, unit]) => key === 'gaming' && ownWeek(key, 'max') !== null ? null : row('limit:' + key, name, about + (settings.star.limits[key] === null ? ' · Automatic, from your last quarter' : ''),
    field('starLimit-' + key, name, limitWeek(key), unit + ' / week', unit === 'days' ? 7 : 168, unit === 'days' ? 1 : .5, 0), 'starLimit-' + key))
  const all = [
    row('work', 'Work / Creation', perDay(workWeek()), field('starWork', 'Work / Creation', workWeek(), 'hours / week', 168, .5), 'starWork'), ...own, ...weekly,
    row('discipline', 'Discipline', 'M.R. + Focus + N.R., the average of a day', field('starDiscipline', 'Discipline', settings.star.disciplinePoints, 'points / day', 1000, 1), 'starDiscipline'),
    row('quality', 'Data quality', 'Days with all 48 slots filled. Not in the graph, shown beside it', field('starTimeLog', 'Data quality', settings.star.timeLog, 'days / week', 7, 1), 'starTimeLog'),
  ]
  const shown = list => inGoalOrder(list.filter(item => item && !goalOff(item[0])), ([key]) => key).map(([, html]) => html).join('')
  const reach = shown(all), stay = shown(below)
  el('starRows').innerHTML = (reach ? `<div>${reach}</div>` : '') + (stay ? `<h3>Stay below</h3><div>${stay}</div>` : '') || '<p>No goals chosen.</p>'
  for (const [key, value] of typed) { const input = el('starRows').querySelector(`[data-move="${CSS.escape(key)}"] input`); if (input) input.value = value }
  // What was removed can be brought back, with the number it had.
  const off = [['work', 'Work / Creation'], ...challenges.filter(([, key], i) => !active(i) && ownWeek(key, 'min') === null).map(([name, key]) => [key, name]), ['discipline', 'Discipline'], ['quality', 'Data quality'],
    ...limits.filter(([key]) => key !== 'gaming' || ownWeek(key, 'max') === null).map(([key, name]) => ['limit:' + key, name])].filter(([key]) => goalOff(key) || challenges.some(([, name]) => name === key))
  el('bringGoal').hidden = !off.length
  el('bringGoal').innerHTML = '<option value="">+ Bring back a goal</option>' + off.map(([key, name]) => `<option value="${key}">${escapeText(name)}</option>`).join('')
  el('starStatus').textContent = ''
  drawGoalWeek()
}
// Hours of sleep a night.
function sleepGoal() { const own = ledger.goals.find(g => g.activityId === areaIds.sleep && g.direction === 'min'); return own ? own.target / 60 : areaWeek(1) / 7 }
const weekColours = ['#2f9a62', '#4f7fd1', '#d99a36', '#1d9aa3', '#9b72cf', '#e07a5f', '#8a9a2f', '#c25b92']
let goalWeekBack = 0   // 0: this week, -1: the one before
// The bars of the goals: what was spent in that week, against the numbers in the fields, also while typing.
function drawGoalWeek() {
  const now = ledger.today(), start = now - (ledger.date(now).getUTCDay() + 6) % 7 + 7 * goalWeekBack, end = Math.min(start + 6, now)
  const days = Array.from({ length: end - start + 1 }, (_, i) => start + i), focus = ledger.focus(), spent = {}
  for (const day of days) for (const slot of ledger.daySlots(day)) { const a = ledger.activities[slot.charCodeAt(0) - 65]; if (a) spent[a.id] = (spent[a.id] ?? 0) + .5 }
  const idOf = slot => ledger.activities[slot.charCodeAt(0) - 65]?.id, inGroup = ledger.activities.filter(a => a.group.key === 'productive').map(a => a.id)
  const value = id => el(id)?.valueAsNumber || 0, sum = codes => codes.reduce((all, code) => all + (spent[code] ?? 0), 0)
  // What each field is about: activities, or a number of its own.
  const parts = [{ id: 'starWork', name: 'Work / Creation', codes: ['1.03', '1.06'] },
    ...ledger.goals.map((goal, i) => goal.type === 'activity' && { id: 'starGoal' + i, name: goalName(goal), codes: [goal.activityId], limit: goal.direction === 'max' }),
    ...challenges.map(([name, key], i) => ({ id: 'starChallenge' + i, name, codes: areaIds[key] ? [areaIds[key]] : inGroup, wide: !areaIds[key] })),
    { id: 'starLimit-screen', codes: ['2.04', '2.05'], limit: true }, { id: 'starLimit-gaming', codes: ['2.04'], limit: true }].filter(part => part && el(part.id))
  const points = days.filter(day => focus.has(day)).map(day => disciplinePoints(focus, day)), full = days.filter(day => logged(day) === FULL_DAY)
  const done = { ...Object.fromEntries(parts.map(part => [part.id, [sum(part.codes), ' h', part.limit]])),
    starDiscipline: [points.length ? Math.round(points.reduce((a, b) => a + b, 0) / points.length) : 0, ''], starTimeLog: [full.length, ' d'],
    'starLimit-late': [days.filter(day => [46, 47].some(i => ['2.04', '2.05'].includes(idOf(ledger.daySlots(day)[i])))).length, ' d', true],
    'starLimit-short': [full.filter(day => ledger.behaviourDay(day).sleep < sleepGoal()).length, ' d', true] }
  for (const line of el('starRows').querySelectorAll('.goal-line')) {
    const [got, unit, limit] = done[line.dataset.line], goal = value(line.dataset.line), most = Math.max(got, goal, 1) * 1.04, text = (unit === ' h' ? oneDecimal(got) : number(got)) + unit
    line.dataset.state = limit ? got > goal ? 'over' : 'ok' : got >= goal ? 'met' : 'open'
    line.querySelector('i').style.width = 100 * got / most + '%'; line.querySelector('u').style.left = 100 * goal / most + '%'
    line.lastChild.textContent = text; line.firstChild.setAttribute('aria-label', text)
  }
  el('goalWeekDates').textContent = ledger.fmt(start) + ' – ' + ledger.fmt(start + 6)
  for (const button of el('starForm').querySelectorAll('[data-week]')) button.setAttribute('aria-pressed', String(Number(button.dataset.week) === goalWeekBack))
  // The week of 168 hours: every goal as a part of it, and what is left.
  const { WEEK, week, usualWeek, rating } = window.lifeBudget, facts = ledger.facts(), usual = usualWeek(facts)
  const goals = parts.filter(part => !part.limit).sort((a, b) => !!a.wide - !!b.wide), of = list => list.map(part => ({ codes: part.codes, hours: value(part.id) }))
  const { planned, plan } = week(of(goals), of(parts.filter(part => part.limit)), usual ?? {}), left = WEEK - planned, pieces = []
  let before = 0
  for (const part of goals) { const hours = part.wide ? planned - before : value(part.id); if (part.wide ? hours > 0 : hours) pieces.push([part.wide ? 'Other productive time' : part.name, hours, weekColours[pieces.length % weekColours.length]]); if (!part.wide) before += hours }
  if (left > 0) pieces.push(['Everything else', left, ''])
  const rates = usual && plan ? [['With these goals', rating(facts, plan)], ['Your last four weeks', rating(facts, usual)]] : [], top = Math.max(1, ...rates.map(([, rate]) => rate))
  el('goalBudget').innerHTML = `<div class="goal-week">${pieces.map(([name, hours, color]) => `<div style="flex:${hours} 1 0;--part:${color || 'transparent'}"${color ? '' : ' class="rest"'} title="${escapeText(name)}: ${oneDecimal(hours)} h"></div>`).join('')}</div>
    <div class="goal-parts">${pieces.map(([name, hours, color]) => `<span style="--part:${color || 'var(--line)'}">${escapeText(name)} <b>${oneDecimal(hours)} h</b></span>`).join('')}</div>
    ${left < 0 ? `<p class="goal-over" role="alert">${oneDecimal(-left)} h more than the 168 h of a week</p>` : rates.length ? `<div class="goal-rates"><strong>Daily rating</strong>${rates.map(([name, rate]) => `<span>${name}</span><i><u style="width:${100 * Math.max(0, rate) / top}%"></u></i><b>${number(Math.round(rate))}%</b>`).join('')}</div>` : ''}`
}
// Removes a row of the week, or brings it back. Weekly challenges have their own switch, which is the same one as below.
function switchGoal(key, on) {
  const i = challenges.findIndex(([, name]) => name === key), { star } = settings
  if (i >= 0) settings.enabled[i] = on
  else star.goalsOff = on ? star.goalsOff.filter(other => other !== key) : [...new Set([...star.goalsOff, key])]
  save(); renderStarGoals(true); renderChallenges()
}
movable(el('starRows'), key => { settings.star.goalOrder = movedKeys(el('starRows')); save(); focusGrip(el('starRows'), key) })
el('starRows').addEventListener('click', event => {
  const key = event.target.closest('[data-goal-off]')?.dataset.goalOff
  if (key) { switchGoal(key, false); el('bringGoal').focus() }
})
el('bringGoal').addEventListener('change', event => { const key = event.target.value; if (key) { switchGoal(key, true); focusGrip(el('starRows'), key) } })
el('starForm').addEventListener('input', drawGoalWeek)
el('starForm').addEventListener('click', event => { const { week } = event.target.dataset; if (week !== undefined) { goalWeekBack = Number(week); drawGoalWeek() } })
el('starForm').addEventListener('submit', event => {
  event.preventDefault()
  // An untouched target keeps following its weekly challenge.
  const hours = (id, current, shown) => { const value = el(id)?.valueAsNumber; return value === undefined || value === shown ? current : value }
  const { star } = settings
  const next = {
    ...star, workWeek: hours('starWork', star.workWeek, workWeek()),
    challengeWeeks: star.challengeWeeks.map((week, i) => hours('starChallenge' + i, week, challengeWeek(i))),
    disciplinePoints: el('starDiscipline')?.valueAsNumber ?? star.disciplinePoints, timeLog: el('starTimeLog')?.valueAsNumber ?? star.timeLog,
    limits: Object.fromEntries(limits.map(([key]) => [key, hours('starLimit-' + key, star.limits[key], limitWeek(key))]))
  }
  if (![next.workWeek, ...next.challengeWeeks].every(week => week === null || starHours(week)) || !starPoints(next.disciplinePoints) || !starDays(next.timeLog) ||
    !limits.every(([key, , , unit]) => next.limits[key] === null || validLimit(unit, next.limits[key]))) { el('starStatus').textContent = 'Use half-hour steps, whole points and 1 to 7 days.'; return }
  settings.star = next
  // A goal of the person's own is stored per day, in whole minutes.
  ledger.goals.forEach((goal, i) => {
    const week = el('starGoal' + i)?.valueAsNumber
    if (week !== undefined && week !== goalWeek(goal)) goal.target = Math.max(goal.direction === 'min' ? 1 : 0, Math.round(week * 60 / goalDays[goal.schedule]))
  })
  save()
  ledger.renderGoals()
  renderChallenges()
  el('starStatus').textContent = 'Saved. Every page uses these goals.'
})

// ---------- weekly challenges, edited on the Goals page ----------
function renderChallenges() {
  el('challengeRows').innerHTML = challenges.map(([name], i) => `<div class="pg-row"><label class="weekday-option"><input id="challenge${i}" type="checkbox" ${active(i) ? 'checked' : ''}> <b>${name}</b></label><small>Goal ${oneDecimal(areaWeek(i))} h a week</small></div>`).join('')
  el('challengeStatus').textContent = ''
}
el('challengeForm').addEventListener('submit', event => {
  event.preventDefault()
  settings.enabled = challenges.map((_, i) => el('challenge' + i).checked)
  save()
  renderStarGoals()
  el('challengeStatus').textContent = 'Weekly challenges saved.'
})

// ---------- the character, chosen on the Profile page ----------
function applyPlain() {
  document.body.classList.toggle('plain', settings.plain)
  el('showGame').checked = !settings.plain
  renderUsername()
  if (settings.plain && tab === 'achievements') tab = 'overview'
}
el('showGame').addEventListener('change', () => {
  settings.plain = !el('showGame').checked
  applyPlain()
  save()
  if (!settings.plain) renderCharacter()   // drawn again, now that it has a size
})
applyPlain()
function renderCharacter() {
  refresh()
  const redraw = figures.mountCharacter(el('profileCharacter'), settings, medals(rows.filter(r => r.day <= limit), limit).pins)
  // The small pictures in the lists of hair and uniforms: the character with that option, cut out of the full picture.
  const big = document.createElement('canvas')
  const thumbnails = () => {
    for (const [setting, id, x, y, size] of [['hair', 'characterHair', 215, 0, 290], ['uniform', 'characterUniform', 170, 215, 380]]) {
      for (const button of el(id).children) {
        figures.mountCharacter(big, { ...settings, country: null, [setting]: button.value }, [], false)
        const scale = big.width / 720, small = button.firstChild
        small.getContext('2d').clearRect(0, 0, small.width, small.height)
        small.getContext('2d').drawImage(big, x * scale, y * scale, size * scale, Math.min(size, 580 - y) * scale, 0, 0, small.width, small.height * Math.min(1, (580 - y) / size))
      }
    }
  }
  const withPicture = (button, name, value) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 112
    button.value = value
    button.append(canvas, name)
  }
  // One button for each option of a setting. A choice shows at once and is saved.
  const showHair = () => { for (const [i, key] of Object.keys(hairstyles).entries()) el('characterHair').children[i]?.setAttribute('aria-pressed', key === hairOf(settings)) }
  const choose = (setting, options, dress) => {
    const buttons = Object.entries(options).map(([key, option]) => {
      const button = document.createElement('button')
      button.type = 'button'
      dress(button, option, key)
      button.setAttribute('aria-pressed', String(settings[setting]) === key)
      button.onclick = () => {
        settings[setting] = setting === 'uniform' ? Number(key) : key
        for (const other of buttons) other.setAttribute('aria-pressed', other === button)
        showHair()
        save()
        redraw()
        thumbnails()
      }
      return button
    })
    return buttons
  }
  el('characterSex').replaceChildren(...choose('sex', characters, (button, { name }) => { button.textContent = name }))
  el('characterHair').replaceChildren(...choose('hair', hairstyles, (button, { name }, key) => withPicture(button, name, key)))
  el('characterUniform').replaceChildren(...choose('uniform', uniforms, (button, [name], key) => withPicture(button, name, key)))
  showHair()
  el('characterTone').replaceChildren(...choose('tone', tones, (button, { name, skin, hair }) => {
    button.style.setProperty('--tone', skin)
    button.style.setProperty('--hair', hair[1])
    button.title = name
    button.setAttribute('aria-label', name)
  }))
  // The country of the patch on the arm, named in the language of the page.
  const names = new Intl.DisplayNames([window.lifeLanguage.code], { type: 'region' }), order = new Intl.Collator(window.lifeLanguage.code)
  const nations = figures.countries.map(code => new Option(names.of(code), code)).sort((a, b) => order.compare(a.text, b.text))
  for (const option of nations) option.translate = false
  el('characterCountry').replaceChildren(new Option('No patch', ''), ...nations)
  el('characterCountry').value = settings.country ?? ''
  el('characterCountry').onchange = event => { settings.country = event.target.value || null; save(); redraw() }
  thumbnails()
  // The chosen one is in view, without moving the page.
  for (const id of ['characterHair', 'characterUniform']) {
    const chosen = el(id).querySelector('[aria-pressed=true]')
    el(id).scrollTop = chosen ? chosen.offsetTop - el(id).offsetTop - 60 : 0
  }
}

return {
  settings,
  renderChallenges,
  renderCharacter,
  // Requirements saved on the Admin page while this page is open.
  useRules(saved) { settings.rules = readRules(saved); if (page.offsetParent) { refresh(); render() } },
  // The rank through the latest complete day, for the Admin page's overview.
  rank: () => rankNow().rank,
  plain: () => settings.plain,
  early: () => settings.early,
  setEarly(slot) { settings.early = slot; window.progressRules.setEarly(slot); before = null; save(); refresh(); before = achievements(); if (page.offsetParent) render() },
  // The picture to share: always how things are now.
  share,
  // After every change: first the rank, then the colour of the overall rating, then the smaller celebrations.
  changed() { if (!watchingRank) return; checkRank(); refresh(); checkMetal(); celebrate(); checkReward() },
  // From now on, a changed rank is announced. Called once the curve is known.
  welcome,
  // A page that stays open notices a new day when the person comes back to it.
  watchRank() {
    watchingRank = true; checkRank(); refresh(); checkMetal(); before = achievements()
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkRank(); checkMetal() } })
  },
  // The admin's curve has arrived from the server.
  useRankCurve(curve) { window.lifeRanks.curve = curve; if (page.offsetParent) { refresh(); render() } },
  goalFor,
  disciplineGoal: () => settings.star.disciplinePoints,
  sleepGoal,
  renderStarGoals,
  renderStreaks,
  renderStreakLines,
  ownGoals,
  inGoalOrder,
  goalRow,
  renderPlan,
  renderReward,
  renderAnswers,
  // The head of Insights: the same card as on the Dashboard, for that day. At its newest day the rank is the one of today, as on
  // the Dashboard, whatever tab is open there. An earlier day keeps the rank it had then.
  renderSummary(date) {
    refresh()
    const box = el('summaryCharacter'), history = rows.filter(r => r.day <= date), { total } = experience(history, date)
    box.innerHTML = levelCard(total, history.length, date, !settings.largeCard).replace(/ id="pg\w+"/g, '')   // the Dashboard has the ids
    const rankDay = date >= ledger.latest ? today : date
    box.querySelector('.pg-rank').outerHTML = rankBadge(rankDay)
    figures.mountCharacter(box.querySelector('canvas'), settings, medals(history, date).pins)
    box.querySelector('[data-act=rank]').onclick = () => showRanks(rankDay)
    box.querySelector('[data-act=share]').onclick = share
    box.querySelector('[data-act=size]').onclick = () => { changeSize(); this.renderSummary(date); box.querySelector('[data-act=size]').focus() }
    box.querySelector('[data-act=xp]').onclick = () => showExperience(date)
  },
  // For the graphs in Insights: the XP of each day by where it came from, in the order of xp-progress.js.
  xpFacts(end) {
    refresh()
    const days = new Map(), focus = ledger.focus(), logs = rows.filter(r => r.day <= end).map(r => r.day)
    const add = (day, source, xp) => { if (!days.has(day)) days.set(day, [0, 0, 0, 0]); days.get(day)[source] += xp }
    for (const day of logs) { add(day, 0, 50); add(day, 2, bonus(day)) }
    for (const day of focus.keys()) if (day <= end) add(day, 1, (disciplineDone(focus, day) ? 20 : 0) + disciplinePoints(focus, day))
    // Something without a day of its own counts from the first day on.
    const first = Math.min(end, ...days.keys())
    for (const day of new Set(ledger.finishedDays())) if (day <= end) add(Math.max(first, day), 3, ledger.finished(day).xp - ledger.finished(day - 1).xp)
    return { days, logs, end, levelFor }
  },
  renderWeek(date) {
    refresh()
    const open = !!el('weekDetail').querySelector('details')?.open
    el('weekDetail').innerHTML = weekDetail(rows, date)
    if (open) el('weekDetail').querySelector('details')?.setAttribute('open', '')
  },
  open(section) { if (section) tab = 'overview'; refresh(); render() },
  // What the address asks for. Without a day or a year (null or undefined) the one that was chosen stays.
  place(name, day, year) {
    refresh()
    tab = name === 'achievements' && settings.plain ? 'overview' : name
    if (day !== null) selected = Math.max(Math.min(day, limit), ledger.first)
    if (year !== undefined) reviewYear = year
  },
  // And what the address should say. null or nothing: as usual.
  view() {
    const usual = usualYear()
    return { tab, day: selected === today ? null : selected, year: reviewYear === usual ? null : reviewYear }
  },
  // One day's result, for the "day fully logged" message. Progress then opens on that day.
  day(day) {
    refresh()
    selected = day
    tab = 'overview'
    const row = rows.find(r => r.day === day), history = rows.filter(r => r.day <= limit)
    const { total } = experience(history, limit), { level, base, next, xpLeft, daysLeft } = levelFor(total, history.length)
    const xp = 50 + bonus(day) + (discipline(day) ? 20 : 0) + disciplinePoints(ledger.focus(), day), full = xp => Math.max(0, Math.min(1, (xp - base) / (next - base)))
    return { ...row, xp, usual: mean(rows.filter(r => r.day >= day - 7 && r.day < day), 'rating'), level, from: full(total - xp), to: full(total), xpLeft, daysLeft }
  }
}
}
