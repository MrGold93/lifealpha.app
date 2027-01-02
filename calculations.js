// The numbers of LifeAlpha: ratings, averages, discipline, streaks and goals. Everything comes in as arguments and goes out
// as a result. Nothing here reads the page, the account or the clock, so every formula can be tested on its own.
window.lifeCalculations = (() => {
'use strict'
const SLOTS = 48, EMPTY = '-', FULL_DAY = 864e5

// ---------- the daily rating ----------
// The one point system: the weights of the original spreadsheet, per half-hour slot. The catalogue shows them, and
// daily ratings, Productivity, Entertainment, Sleep and import reviews are calculated from them.
// Activities keep their weight when they are renamed or moved. All others, new ones included, are neutral.
const pointWeights = [
  { name: 'Productivity', points: 1, ids: new Set(['1.01', '1.02', '1.03', '1.04', '1.05', '1.06', '2.01', '2.07', '4.02', '4.04']) },
  { name: 'Entertainment', points: -1, ids: new Set(['2.04', '2.05', '2.06']) },
  { name: 'Sleep', points: -1, ids: new Set(['3.01']) }
]
const excelWeight = ({ id }) => pointWeights.find(weight => weight.ids.has(id))
// row: the day, whether it is complete, and then the slots of every activity
function rateDay(row, activities) {
  let balance = 0, logged = 0
  // Productivity, Entertainment and Sleep as in the original spreadsheet (columns BK, BL and BM of its Data tab):
  // the share of the logged slots that add points, that take points away, and that are sleep. The last two count as negative.
  const sums = [0, 0, 0]
  for (const [i, activity] of activities.entries()) {
    const slots = row[i + 2] ?? 0
    logged += slots
    balance += activity.points * 100 * slots
    if (activity.points) sums[pointWeights.indexOf(excelWeight(activity))] += activity.points * slots
  }
  return { day: row[0], logged, balance, score: logged ? 100 + balance / logged : null, shares: logged ? sums.map(sum => sum / logged) : [null, null, null] }
}
// Every day with its rating. Full days also get their place among all full days; equal days share it.
function rateDays(rows, activities) {
  const ratings = new Map(rows.map(row => [row[0], rateDay(row, activities)]))
  const ranked = [...ratings.values()].filter(rating => rating.logged === SLOTS).sort((a, b) => b.balance - a.balance || b.day - a.day)
  for (const [i, rating] of ranked.entries()) rating.rank = i && rating.balance === ranked[i - 1].balance ? ranked[i - 1].rank : i + 1
  return ratings
}
// The average of the full days among the last `days` days up to `day`
function rolling(ratings, day, days = 7, select = rating => rating.score) {
  let sum = 0, count = 0
  for (let d = day - days + 1; d <= day; d++) {
    const rating = ratings.get(d)
    if (rating?.logged !== SLOTS) continue
    const value = select(rating)
    if (Number.isFinite(value)) { sum += value; count++ }
  }
  return { value: count ? sum / count : null, count }
}

// ---------- discipline ----------
// Focus: 5 points for every half-hour slot of Work or Creation. It is calculated from the time log, never typed in.
// Focus values recorded before it was calculated stay stored. The first of them marks the day the calculation starts,
// so a long history from before that does not fill up with Focus. Without such values it covers every logged day.
const FOCUS_POINTS = 5, focusActivities = new Set(['1.03', '1.06'])
const cleanFocusValue = value => value === null ? null : !Number.isFinite(value) || Math.abs(value) <= .001 ? 0 : value
function focusPoints(recorded, rows, activities) {
  const start = Math.min(...Object.entries(recorded).flatMap(([key, raw]) => cleanFocusValue(raw[1]) === null ? [] : [Number(key)]))
  const columns = activities.flatMap((activity, i) => focusActivities.has(activity.id) ? [i + 2] : [])
  return new Map(rows.filter(row => start === Infinity || row[0] >= start).map(row => [row[0], FOCUS_POINTS * columns.reduce((sum, i) => sum + (row[i] ?? 0), 0)]))
}
// day -> M.R., Focus and N.R., and their total. Days without any of them are left out.
function focusRows(recorded, points) {
  const rows = new Map()
  for (const day of [...new Set([...Object.keys(recorded).map(Number), ...points.keys()])].sort((a, b) => a - b)) {
    const [jr, , nr] = (recorded[day] ?? [null, null, null]).map(cleanFocusValue), values = [jr, points.get(day) ?? null, nr]
    if (values.every(value => value === null)) continue
    rows.set(day, { values, total: values.reduce((sum, value) => sum + (value ?? 0), 0) })
  }
  return rows
}
function focusRolling(rows, day) {
  let total = 0, count = 0
  for (let d = day - 6; d <= day; d++) { const record = rows.get(d); if (record) { total += record.total; count++ } }
  return count ? total / count : null
}

// ---------- streaks ----------
// `off` says which days a streak may skip. They do not end it, and count only when the thing was done anyway.
// `rescue`: a run of at least this many days survives one missed day when the day after it is done. The next one is saved after as
// many days again. `saved` is the missed day in the current run, and `waiting` says that today decides whether it goes on.
function loggingStreaks(days, today, off = () => false, rescue = Infinity) {
  const gap = (from, to) => { const missed = []; while (++from < to && missed.length < 2) if (!off(from)) missed.push(from); return missed }
  const joined = missed => !missed.length || missed.length === 1 && since >= rescue
  let longest = 0, longestEnd = null, longestStart = null, run = 0, start = null, since = 0, saved = null, previous = null
  for (const day of days) {
    if (day > today) break
    const missed = previous === null ? [] : gap(previous, day)
    if (previous === null || !joined(missed)) { run = 1; since = 1; start = day; saved = null }
    else { run++; if (missed.length) { since = 1; [saved] = missed } else since++ }
    if (run > longest) { longest = run; longestEnd = day; longestStart = start }
    previous = day
  }
  const missed = previous === null ? [] : gap(previous, today), current = previous !== null && joined(missed) ? run : 0
  return { current, longest, longestEnd, longestStart, last: previous, saved: current ? saved : null, waiting: current > 0 && missed.length === 1 }
}

// ---------- sleep and goals ----------
// Bedtime in hours after 18:00, from the slots of two days in a row: the start of the longest sleep of at least three hours
// that begins between 18:00 and 06:00 and reaches into the second day.
function bedtime(slots, asleep) {
  let start = -1, longest = 0, found = null
  for (let i = 0; i <= slots.length; i++) {
    if (i < slots.length && asleep(slots[i])) { if (start < 0) start = i; continue }
    const length = i - start
    if (start >= 36 && start < 60 && i > SLOTS && length >= 6 && length > longest) { longest = length; found = (start - 36) / 2 }
    start = -1
  }
  return found
}
// When someone woke up, in minutes after midnight: the end of the longest sleep that began between 18:00 and noon
function wakeMinutes(previous, today, sleepSlots) {
  const slots = previous.slice(-12) + today
  let start = -1, longest = 0, wake = null
  for (let i = 0; i <= slots.length; i++) {
    if (sleepSlots.has(slots[i])) { if (start < 0) start = i; continue }
    if (start >= 0 && start < 36 && i > 12 && i - start > longest) { longest = i - start; wake = i < slots.length && slots[i] !== EMPTY ? (i - 12) * 30 : null }
    start = -1
  }
  return wake
}
function goalApplies(goal, day) {
  const weekend = [0, 6].includes(new Date(day * FULL_DAY).getUTCDay())
  return goal.schedule === 'daily' || (goal.schedule === 'weekends' ? weekend : !weekend)
}
// before, slots: the 48 slots of the day before and of the day itself
function goalOutcome(goal, before, slots, sleepSlots, activitySlot) {
  if (slots.includes(EMPTY)) return { actual: null, status: slots === EMPTY.repeat(SLOTS) ? 'No log' : 'Partial log' }
  if (goal.type === 'activity' && !activitySlot) return { actual: null, status: 'Activity unavailable' }
  const actual = goal.type === 'wake' ? wakeMinutes(before, slots, sleepSlots) : [...slots].filter(slot => slot === activitySlot).length * 30
  if (actual === null) return { actual, status: 'Wake-up unavailable' }
  const met = goal.type === 'wake' || goal.direction === 'max' ? actual <= goal.target : actual >= goal.target
  return { actual, status: met ? 'Met' : 'Missed' }
}

// ---------- years ----------
// The year that a view starts with: the newest one, but in its first weeks the year before, as long as that has more to say.
const YEAR_DAYS = 28   // full days
function usualYear(days) {
  const counts = new Map()
  for (const day of days) { const year = new Date(day * FULL_DAY).getUTCFullYear(); counts.set(year, (counts.get(year) ?? 0) + 1) }
  const years = [...counts.keys()].sort((a, b) => b - a)
  return years.find(year => counts.get(year) >= YEAR_DAYS) ?? years[0] ?? null
}

// ---------- words ----------
// How many letters to add, drop, change or swap to get from one text to the other
function editDistance(a, b) {
  let older = [], previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1)
    }
    older = previous; previous = row
  }
  return previous[b.length]
}
return { pointWeights, excelWeight, rateDay, rateDays, rolling, cleanFocusValue, focusPoints, focusRows, focusRolling, loggingStreaks, bedtime, wakeMinutes, goalApplies, goalOutcome, usualYear, editDistance }
})()
