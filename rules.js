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
  // name, target, description, value of one day, period (true: total per week, 'average': mean of a full week,
  // 'run': the value is how many days in a row it has been so, 'once': the same, but a run earns the badge only once)
  // Before this half hour of the day a start counts as early. 09:00, unless someone's working day begins at another time.
  let early = 18
  const setEarly = slot => { early = Number.isInteger(slot) && slot >= 2 && slot <= 46 ? slot : 18 }
  function badgeRules() {
    return [
      ...[['Bronze',100],['Silver',365],['Gold',1000],['Diamond',2000],['Legacy',3650]].map(([name, n]) => [name, n, 'complete logs', () => true]),
      ['Early advantage', 30, `days starting productive work before ${String(early >> 1).padStart(2, '0')}:${early % 2 ? '30' : '00'}`, r => r.firstSlot >= 0 && r.firstSlot < early],
      ['Deep focus', 2, 'hours on average for the longest daily focus block (7 complete days)', r => r.longest / 60, 'average'],
      ['Active lifestyle', 3, 'days with 30+ minutes of sport', r => r.sport >= .5, true],
      ['Family time', 14, 'hours with family', r => r.family, true],
      ['Recovery', 365, 'days that reach your own sleep goal', (r, focus, own) => r.sleep >= own.sleepGoal],
      ['Bookworm', 100, 'hours of reading', r => r.reading],
      ['Lifelong learner', 7, 'hours of learning', r => r.learning, true],
      ['Creator', 5, 'hours of Creation', r => r.workCreation - r.work, true],
      ['Productive week', 25, 'hours of productive activity', r => r.productive, true],
      ['Reading habit', 2, 'hours of reading', r => r.reading, true],
      ['Balanced day', 10, 'days with 3+ productive hours, 7+ hours of sleep and 2+ family hours', r => r.productive >= 3 && r.sleep >= 7 && r.family >= 2],
      ['Discipline', 7, 'fully logged days with M.R., Focus and N.R. recorded', (r, focus) => disciplineDone(focus, r.day)],
      ['Rested focus', 3, 'days with 7+ hours of sleep and a 90-minute focus block', r => r.sleep >= 7 && r.longest >= 90, true],
      ['Learn and create', 2, 'days with 30+ minutes of learning and 1+ hour of creation', r => r.learning >= .5 && r.workCreation - r.work >= 1, true],
      ['Work first', 4, 'days with work before gaming or work without gaming', r => r.firstWork >= 0 && (r.firstGaming < 0 || r.firstWork < r.firstGaming), true],
      ['Rested week', 7, 'nights that reach your own sleep goal', (r, focus, own) => r.sleep >= own.sleepGoal, true],
      ['Getting better', 4, 'weeks rated higher than your four weeks before', (r, focus, own) => own.better.has(r.day)],
      ['Habit broken', 3, 'weeks with a quarter less screens and gaming than your eight weeks before', (r, focus, own) => own.lessScreen.has(r.day)],
      ['Finisher', 5, 'things finished on My list', (r, focus, own) => own.finished.get(r.day)],
      ['What mattered', 5, 'days with everything that mattered done', (r, focus, own) => own.allDone(r.day), true],
      ['Steady bedtime', 7, 'nights in a row, asleep within the same hour', (r, focus, own) => own.steady.get(r.day), 'run'],
      ['Comeback', 7, 'fully logged days in a row after a break of 3 days or more', (r, focus, own) => own.comeback.get(r.day), 'once'],
      ['Experimenter', 3, 'experiments seen through to the end', (r, focus, own) => own.experiments.get(r.day)]
    ]
  }
  const defaults = {
    xp: thresholds, days: thresholds.map(() => 0), badges: badgeRules().map(rule => rule[1]),
    overall: [60, 75],   // the overall rating at which the daily rating in the character card turns silver and gold; bronze below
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
    // Creator counted hours of Work until there were 27 badges. A requirement saved for that says nothing about Creation.
    if (Array.isArray(rules.badges) && rules.badges.length < 27) rules.badges = rules.badges.map((value, i) => i === 12 ? defaults.badges[12] : value)
    // The lists of challenges and badges have changed over time: keep the saved values for those that remain.
    for (const key of ['hours', 'frequency', 'badges']) if (Array.isArray(rules[key])) rules[key] = defaults[key].map((value, i) => rules[key][i] ?? value)
    return validRules(rules) ? Object.fromEntries(Object.keys(defaults).map(key => [key, rules[key]])) : defaults
  }
  return { challenges, defaults, badgeRules, setEarly, nightDone, disciplineDone, validRules, readRules }
})()
// The setup new accounts start with: the look and the settings of the admin's own account, never what was logged.
window.startingSetup = (() => {
  const kept = ['groupColours', 'groupNames', 'extraCategories', 'additions', 'edits', 'moves', 'deleted', 'goals']
  const keptProgress = ['rules', 'enabled', 'streaks', 'streakOrder', 'star']   // not the character, the rank or the days checked in
  const pick = (from, keys) => Object.fromEntries(keys.filter(key => from?.[key] !== undefined).map(key => [key, from[key]]))
  const valid = setup => setup?.format === 'lifealpha-setup' && Array.isArray(setup.layout?.sections) && !!setup.state && typeof setup.state === 'object'
  const from = (state, layout) => ({
    format: 'lifealpha-setup', layout: pick(layout, ['theme', 'density', 'locked', 'sections']),
    state: { ...pick(state, kept), progress: pick(state?.progress, keptProgress) }
  })
  // Gives an account this setup. Logged days point to activities by their place in the list, so an account's own activities stay in front.
  function apply(state, setup, now = Date.now()) {
    const own = Array.isArray(state.additions) ? state.additions : [], codes = new Set(own.map(a => a?.code)), next = setup.state
    const count = list => Array.isArray(list) ? list.length : 0
    return {
      state: {
        ...state, ...pick(next, kept), progress: { ...state.progress, ...pick(next.progress, keptProgress) },
        additions: [...own, ...(Array.isArray(next.additions) ? next.additions : []).filter(a => !codes.has(a?.code))],
        extraCategories: count(next.extraCategories) >= count(state.extraCategories) ? next.extraCategories ?? [] : state.extraCategories,
        savedAt: now
      },
      layout: { ...setup.layout, savedAt: now }
    }
  }
  // What every new account starts with, until an admin saves another setup in Admin: [section, width, hidden].
  const section = ([id, width = 'full', show = true]) => ({ id, show, width })
  const usual = {
    format: 'lifealpha-setup',
    layout: {
      theme: 'dark', density: 'comfortable', locked: true,
      sections: [['profile'], ['level'], ['goalBalance', 'centered'], ['weekReview'], ['dailyRatingsCard', 'half'], ['disciplineCard', 'half'], ['ratingTrendCard', 'half'], ['weekdayRatings', 'half'],
        ['streaks'], ['challenges', 'half', false], ['ratings', 'centered'], ['focus', 'centered'], ['insights'], ['resources'], ['goals'], ['entry'], ['catalogue'], ['connections']].map(section)
    },
    state: {
      groupColours: { productive: '#00d624', leisure: '#eeff00', other: '#e69100', 'category-5': '#ff0000' },
      groupNames: { productive: 'Productive Work', leisure: 'Productive Leisure' }, extraCategories: ['Unproductive Leisure'],
      moves: { '2.04': '5.02', '2.05': '5.01', '4.02': '1.08', '4.04': '1.07' }
    }
  }
  return { valid, from, apply, usual }
})()
