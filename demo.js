// The demo: the real app with a made-up person's log, opened with /demo. No account, no server, and nothing is kept.
const DAYS = 300
// Letters of the default activities, in the order app.html lists them.
const [MINDSET, LEARNING, WORK, SPORT, READING, CREATION, FAMILY, LOVE, , GAMING, SCREEN, SOCIAL, MUSIC, SLEEP, MEALS, ERRANDS, DRIVING, PREPARATION] = 'ABCDEFGHIJKLMNOPQR'
const user = { uid: 'demo', email: 'Demo', name: 'Demo', photo: '', provider: 'None, this is the demo', verified: false, created: '' }

// The same numbers on every visit, so that the demo always tells the same story.
function numbers(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

// One day of 48 half hours. `form` runs from 0 to 1: over the months this person sleeps more and spends less time on screens.
function makeDay(random, weekend, form) {
  const slots = [], add = (letter, count) => { for (let i = 0; i < count; i++) slots.push(letter) }
  const chance = share => random() < share, between = (low, high) => low + Math.floor(random() * (high - low + 1))
  const late = chance(.5 - .35 * form)   // a late evening costs sleep and the next morning
  add(SLEEP, between(13, 14) + (weekend ? 1 : 0) + (form > .5 ? 1 : 0) - (late ? 2 : 0))
  add(PREPARATION, 1)
  if (chance(.25 + .4 * form)) add(MINDSET, 1)
  add(MEALS, 1)
  if (weekend) {
    add(ERRANDS, between(1, 3)); add(FAMILY, between(3, 6)); add(MEALS, 2)
    if (chance(.6)) add(SPORT, between(2, 4))   // a walk or a hike
    if (chance(.4)) add(CREATION, between(2, 4))
    add(FAMILY, between(1, 3))
  } else {
    add(DRIVING, 1); add(WORK, between(6, 8)); add(MEALS, 1); add(WORK, between(5, 7)); add(DRIVING, 1)
    if (chance(.3 + .3 * form)) add(CREATION, 2)
  }
  if (chance(.3 + .35 * form)) add(SPORT, between(2, 3))
  add(MEALS, 1)
  if (chance(.7)) add(FAMILY, between(2, 4))
  if (chance(.3 + .3 * form)) add(LEARNING, between(1, 3))
  if (chance(.15)) add(SOCIAL, between(2, 4))
  if (chance(.15)) add(MUSIC, 1)
  if (chance(.3)) add(LOVE, 1)
  const reading = chance(.35 + .45 * form) ? between(1, 2) : 0, asleep = late ? 0 : between(1, 3), free = 48 - slots.length - reading - asleep
  if (free > 0) {
    const gaming = chance(.5 - .3 * form) ? Math.min(free, between(2, 4)) : 0
    add(GAMING, gaming); add(SCREEN, free - gaming)
  }
  add(READING, reading); add(SLEEP, asleep)
  return slots.slice(0, 48).join('')
}

// The saved state of the example account, up to `now`. Today is logged until the last half hour, so there is something to try.
export function exampleState(now = new Date()) {
  const random = numbers(18), slots = {}, focusEdits = {}
  const today = Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000)
  for (let i = 0; i <= DAYS; i++) {
    const day = today - DAYS + i, form = i / DAYS, weekend = [0, 6].includes(new Date(day * 86400000).getUTCDay())
    slots[day] = makeDay(random, weekend, form)
    const points = () => Math.round((45 + 40 * form + 30 * (random() - .5)) / 5) * 5
    // A day carries on into the next: sport gives a fresher one with more learning, gaming a slower morning.
    // Strong enough, with the numbers chosen above, to stand out on every day of the week the demo is opened.
    const before = slots[day - 1] ?? '', fresh = before.includes(SPORT)
    if (fresh) slots[day] = slots[day].replace(SCREEN.repeat(3), LEARNING.repeat(3))
    focusEdits[day] = [Math.max(0, points() + (fresh ? 10 : 0) - (before.includes(GAMING) ? 15 : 0)), null, points()]
  }
  const passed = now.getHours() * 2 + Math.floor(now.getMinutes() / 30)
  slots[today] = slots[today].slice(0, passed) + '-'.repeat(48 - passed)
  // Two routines. What was ticked yesterday and today is where those points come from.
  const routines = { morning: [['m1', 'Up at the same time', 25], ['m2', 'A glass of water', 5], ['m3', 'Meditation', 20], ['m4', 'No phone before breakfast', 25]], night: [['n1', 'No screens after 22:00', 30], ['n2', 'Plan tomorrow', 15], ['n3', 'Read in bed', 20]] }
  for (const kind in routines) routines[kind] = routines[kind].map(([id, name, points]) => ({ id, name, points }))
  const routineDone = { [today - 1]: { m1: true, m3: true, m4: true, n1: true, n3: true }, [today]: { m1: true, m2: true, m3: true } }
  focusEdits[today - 1] = [70, null, 50]
  focusEdits[today] = [50, null, null]
  if (!passed) delete slots[today]
  // One finished experiment and one that is running.
  const experiments = [{ id: 'a', name: 'No screens after 22:00', start: today - 70, days: 28, measure: 'screens' }, { id: 'b', name: 'Sport in the morning', start: today - 9, days: 14, measure: 'productive' }]
  // Energy follows the sleep of the night before.
  // How much got done: best on days of a middle length.
  const results = {}
  for (let back = 60; back > 0; back--) { const hours = [...slots[today - back] ?? ''].filter(slot => slot === WORK).length / 2; results[today - back] = Math.max(0, Math.min(4, Math.round(3.3 - Math.abs(hours - 6) * .35 + (random() - .5) * 1.8))) }
  const energy = {}
  for (let back = 200; back >= 0; back--) {
    const night = [...slots[today - back] ?? ''].filter(slot => slot === SLEEP).length / 2, level = n => Math.max(1, Math.min(5, Math.round(n)))
    energy[today - back] = [level(3.5 + (night - 7.5) * .9 + ((slots[today - back - 1] ?? '').includes(SPORT) ? .7 : -.4) + (random() - .5) * 1.6), back ? level(2.9 + (random() - .5) * 2.4) : null]
  }
  // A week of holidays, and a few other days off.
  const dayTypes = Object.fromEntries([...Array.from({ length: 7 }, (_, i) => [today - 100 + i, 'holiday']), ...[45, 73, 24].map(back => [today - back, 'rest']), ...[131, 132, 133].map(back => [today - back, 'travel'])])
  // The week that the review shows had two choices, and the week before it one.
  const weekday = (new Date(today * 86400000).getUTCDay() + 6) % 7, shown = today - weekday - (weekday === 6 ? 0 : 7)
  const reviews = { ['w' + (shown - 7)]: { focus: 'reading', focus2: 'family', rest: 2 }, ['w' + (shown - 14)]: { focus: 'sleep', rest: 2 } }
  // Two results that are counted: pages for reading, a little faster lately, and modules for learning.
  const log = (letter, each, seed) => Object.fromEntries(Array.from({ length: 120 }, (_, i) => today - 120 + i).flatMap(day => { const hours = [...slots[day] ?? ''].filter(slot => slot === letter).length / 2; return hours ? [['e' + seed + day, { day, amount: Math.max(1, Math.round(hours * each(day))) }]] : [] }))
  const outcomes = { opages: { name: 'Pages', activity: '1.05', log: log(READING, day => (day > today - 30 ? 31 : 26) + 6 * random(), 'p') }, omodules: { name: 'Modules', activity: '1.02', log: log(LEARNING, () => .6 + .8 * random(), 'm') } }
  return JSON.stringify({ outcomes, reviews, dayTypes, slots, focusEdits, experiments, results, energy, routines, routineDone, progress: { muteCheckin: true, star: { workWeek: 40, challengeWeeks: [50, 56, 16, 7, 5, 5], disciplinePoints: 220 } }, savedAt: Date.now() })
}

export function demoBackend() {
  // An earlier visit leaves nothing behind.
  for (const key of ['time-ledger-state-v2:demo', 'time-ledger-layout-v1:demo']) try { localStorage.removeItem(key) } catch { /* storage is off */ }
  const nothing = async () => {}
  return {
    configured: true, demo: true,
    currentUser: async () => user, onUser: () => () => {}, signOut: nothing,
    loadLedger: async () => null, saveLedger: nothing, saveProfile: nothing,
    loadRankCurve: async () => null, loadSetup: async () => null, listUsers: async () => []
  }
}
