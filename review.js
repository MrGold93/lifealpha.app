// The answers of the weekly and monthly review, and the goal and the plan they give the next week. review-page.js shows the review itself.
// Good family time, real rest and what got in the way are kept apart from the hours, and never change a rating.
window.lifeReview = (() => {
'use strict'
const barriers = { tired: 'Too little sleep', work: 'Too much work', phone: 'Phone and screens', plan: 'No clear plan', others: 'Other people’s requests', health: 'Not feeling well', travel: 'Travel', motivation: 'No motivation' }
const focuses = { workCreation: 'Work & creation', sleep: 'Sleep', family: 'Family', sport: 'Sport', reading: 'Reading', learning: 'Learning', discipline: 'Discipline', screens: 'Screens + gaming' }
const levels = ['Poor', 'Fair', 'Good', 'Great']

// period key ('w' and the Monday, 'm' and the month) -> what was answered
function read(saved) {
  const result = {}
  for (const [key, value] of Object.entries(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {})) {
    if (!/^(w\d{1,6}|m\d{4}-\d\d)$/.test(key) || !value || typeof value !== 'object') continue
    const answer = {}
    for (const text of ['proud', 'change', 'learned', 'plan']) if (typeof value[text] === 'string' && value[text].trim()) answer[text] = value[text].trim().slice(0, 300)
    for (const level of ['family', 'rest']) if (Number.isInteger(value[level]) && value[level] >= 0 && value[level] < levels.length) answer[level] = value[level]
    for (const [i, name] of ['focus', 'focus2'].entries()) if (Object.hasOwn(focuses, value[name]) && !(i && answer.focus === value[name])) answer[name] = value[name]   // one or two things for the next week
    const named = Object.keys(barriers).filter(name => value.barriers?.[name] === true)
    if (named.length) answer.barriers = Object.fromEntries(named.map(name => [name, true]))
    if (Object.keys(answer).length) result[key] = answer
  }
  return result
}
const monday = (facts, day) => day - (facts.date(day).getUTCDay() + 6) % 7
// The goal chosen in the last review, shown where the day is planned.
function focusLine(facts, reviews) {
  const last = Object.keys(reviews).filter(key => key[0] === 'w' && Number(key.slice(1)) >= monday(facts, facts.today()) - 7).sort((a, b) => b.slice(1) - a.slice(1)).map(key => reviews[key]).find(answer => answer.focus)
  return last ? { key: last.focus, name: focuses[last.focus], also: focuses[last.focus2] ?? '', change: last.change ?? '' } : null
}
// What was planned with the family in the last weekly review.
const familyPlan = (facts, reviews) => Object.keys(reviews).filter(key => key[0] === 'w' && Number(key.slice(1)) >= monday(facts, facts.today()) - 7).sort((a, b) => b.slice(1) - a.slice(1)).map(key => reviews[key].plan).find(Boolean) ?? ''
return { read, focusLine, familyPlan, barriers, focuses, levels, monday }
})()
