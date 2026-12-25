// Level and badge requirements, the colours of the overall rating and weekly challenges: the defaults, and the check for a person's own values.
// Used by progress.js (the Dashboard) and admin.html (where an admin edits the requirements).
window.progressRules = (() => {
  'use strict'
  const thresholds = [0,500,1500,3000,6000,10000,18000,30000,50000,75000,100000,150000,200000,250000,300000,350000,400000,450000,500000,550000]
  const challenges = [
    ['Productivity','productive',2,5],['Sleep','sleep',7,5],['Family','family',2,5],
    ['Sport','sport',.5,3],['Reading','reading',.5,4],['Learning','learning',.5,4]
  ]
  // N.R. is finished just before bed, so a day asks for the one of the day before. N.R. of the day itself counts as well.
  const nightDone = (focus, day) => [day - 1, day].some(d => (focus.get(d)?.values[2] ?? null) !== null)
  const disciplineDone = (focus, day) => focus.get(day)?.values.slice(0, 2).every(v => v !== null) === true && nightDone(focus, day)
  // name, target, description, value of one day, weekly (true: total per week, 'average': mean of a full week)
  function badgeRules() {
    return [
      ...[['Bronze',100],['Silver',365],['Gold',1000],['Diamond',2000],['Legacy',3650]].map(([name, n]) => [name, n, 'complete logs', () => true]),
      ['Early advantage', 30, 'days starting productive work before 09:00', r => r.firstSlot >= 0 && r.firstSlot < 18],
      ['Deep focus', 2, 'hours on average for the longest daily focus block (7 complete days)', r => r.longest / 60, 'average'],
      ['Active lifestyle', 3, 'days with 30+ minutes of sport', r => r.sport >= .5, true],
      ['Family time', 14, 'hours with family', r => r.family, true],
      ['Recovery', 365, 'days with 7+ sleep hours', r => r.sleep >= 7],
      ['Bookworm', 100, 'hours of reading', r => r.reading],
      ['Lifelong learner', 7, 'hours of learning', r => r.learning, true],
      ['Creator', 40, 'hours of Work', r => r.work, true],
      ['Productive week', 25, 'hours of productive activity', r => r.productive, true],
      ['Reading habit', 2, 'hours of reading', r => r.reading, true],
      ['Balanced day', 10, 'days with 3+ productive hours, 7+ hours of sleep and 2+ family hours', r => r.productive >= 3 && r.sleep >= 7 && r.family >= 2],
      ['Discipline', 7, 'fully logged days with J.R., Focus and N.R. recorded', (r, focus) => disciplineDone(focus, r.day)],
      ['Rested focus', 3, 'days with 7+ hours of sleep and a 90-minute focus block', r => r.sleep >= 7 && r.longest >= 90, true],
      ['Learn and create', 2, 'days with 30+ minutes of learning and 1+ hour of creation', r => r.learning >= .5 && r.workCreation - r.work >= 1, true],
      ['Work first', 4, 'days with work before gaming or work without gaming', r => r.firstWork >= 0 && (r.firstGaming < 0 || r.firstWork < r.firstGaming), true]
    ]
  }
  const defaults = {
    xp: thresholds, days: thresholds.map(() => 0), badges: badgeRules().map(rule => rule[1]),
    overall: [60, 75],   // the overall rating at which the card in Goals on the Dashboard turns silver and gold; bronze below
    hours: challenges.map(c => c[2]), frequency: challenges.map(c => c[3])
  }
  function validRules(candidate) {
    return Object.keys(defaults).every(key => Array.isArray(candidate?.[key]) && candidate[key].length === defaults[key].length &&
      candidate[key].every((v, i, a) => {
        if (!Number.isFinite(v)) return false
        if (key === 'hours') return v > 0 && v <= 24 && Number.isInteger(2 * v)
        if (!Number.isSafeInteger(v) || v > 10000000) return false
        if (key === 'frequency') return v >= 1 && v <= 7
        if (key === 'badges') return v >= 1
        if (key === 'overall') return v >= 1 && v <= 200 && (i === 0 || v > a[i - 1])
        return i === 0 ? v === 0 : key === 'xp' ? v > a[i - 1] : v >= a[i - 1]
      }))
  }
  // The rules from the account's saved `progress` object, or the defaults.
  function readRules(saved) {
    const rules = { ...defaults, ...saved?.rules }
    // The list of challenges has changed over time: keep the saved values for those that remain.
    for (const key of ['hours', 'frequency']) if (Array.isArray(rules[key])) rules[key] = defaults[key].map((value, i) => rules[key][i] ?? value)
    return validRules(rules) ? Object.fromEntries(Object.keys(defaults).map(key => [key, rules[key]])) : defaults
  }
  return { challenges, defaults, badgeRules, nightDone, disciplineDone, validRules, readRules }
})()
