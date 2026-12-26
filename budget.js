// The time budget of the goals: what a week of 168 hours looks like when every goal is reached, and which daily
// rating such a week gives on average. progress.js shows it above the goals on the Goals page.
window.lifeBudget = (() => {
'use strict'
const WEEK = 168
const total = (hours, codes = Object.keys(hours)) => codes.reduce((sum, code) => sum + (hours[code] ?? 0), 0)
// The average week of the last four, in hours per activity. Null with fewer than 7 fully logged days.
function usualWeek(facts) {
  const rows = facts.rows().filter(row => row.day > facts.today() - 29)
  return rows.length < 7 ? null : Object.fromEntries(facts.activities.map(a => [a.id, 7 * rows.reduce((sum, row) => sum + (row.h[a.id] ?? 0), 0) / rows.length]))
}
// Hours for several activities, shared out as in a usual week, or evenly when that says nothing.
function share(hours, codes, usual) {
  const all = total(usual, codes)
  return codes.map(code => [code, hours * (all ? (usual[code] ?? 0) / all : 1 / codes.length)])
}
// goals: [{ codes, hours }], the wider ones last, because hours of an earlier goal count towards a later one.
// limits: [{ codes, hours }]. The rest of the week is spent as usual, without going over a limit.
function week(goals, limits, usual) {
  const plan = {}
  for (const { codes, hours } of goals) for (const [code, more] of share(Math.max(0, hours - total(plan, codes)), codes, usual)) plan[code] = (plan[code] ?? 0) + more
  const planned = total(plan)
  if (planned > WEEK) return { planned, plan: null }
  const open = new Set(Object.keys(usual).filter(code => !(code in plan) && usual[code] > 0))
  for (const { codes, hours } of [...limits].sort((a, b) => a.codes.length - b.codes.length)) {
    // Would the rest of the week go over this limit? Then exactly the limit is spent.
    const free = codes.filter(code => open.has(code)), left = WEEK - total(plan)
    if (free.length && total(plan, codes) + left * total(usual, free) / total(usual, [...open]) > hours)
      for (const [code, value] of share(Math.max(0, hours - total(plan, codes)), free, usual)) { plan[code] = value; open.delete(code) }
  }
  const rest = open.size ? [...open] : Object.keys(plan)
  for (const [code, more] of share(WEEK - total(plan), rest, open.size ? usual : plan)) plan[code] = (plan[code] ?? 0) + more
  return { planned, plan }
}
// The rating formula itself, for a whole week.
const rating = (facts, hours) => 100 + 100 * facts.activities.reduce((sum, a) => sum + facts.points(a) * (hours[a.id] ?? 0), 0) / total(hours)
return { WEEK, usualWeek, week, rating }
})()
