// Two devices can have the same ledger open. When one saves, the other's changes since then must not disappear.
// merge() compares both with the last state they had in common, and keeps what each of them changed.
// When both changed the very same thing, this device wins, and the other answer is kept in `conflicts`, so that the person can choose it.
window.mergeLedgers = (() => {
'use strict'
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const lists = new Set(['experiments', 'dayTemplates', 'checked', 'deleted', 'streaks', 'goalsOff', 'extraCategories', 'goals', 'morning', 'night'])   // each entry stands on its own
const whole = new Set(['reward', 'planned', 'seenRank', 'seenMetal', 'role', 'averages'])                                 // only makes sense in one piece
const values = new Set(['focusEdits', 'timedFocus', 'importedExcelWeights', 'energy'])      // day -> values, such as M.R. and N.R.

let found = []   // the conflicts of the merge that is running
const days = new Set(['focusEdits', 'energy']), answers = new Set(['proud', 'change', 'focus', 'focus2', 'family', 'rest', 'learned', 'plan'])
// An answer that was cleared on the other device is a choice too: null, or '-' in the time log.
const report = conflict => { conflict.kept ??= null; conflict.other ??= null; found.push(conflict) }
const cells = (base, mine, theirs, note) => mine.map((value, i) => {
  const before = base?.[i] ?? null
  if (same(value, before)) return theirs[i]
  if (!same(theirs[i], before) && !same(theirs[i], value)) note?.(i, value, theirs[i])
  return value
})
function mergeList(base = [], mine, theirs) {
  const [b, m, t] = [base, mine, theirs].map(list => new Set(list.map(value => JSON.stringify(value)))), is = (set, value) => set.has(JSON.stringify(value))
  return [...mine.filter(value => is(t, value) || !is(b, value)), ...theirs.filter(value => !is(m, value) && !is(b, value))]
}
function mergeObject(base, mine, theirs, inside) {
  const result = {}
  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const [b, m, t] = [base?.[key], mine[key], theirs[key]]
    let value
    if (same(m, t) || same(t, b)) value = m
    else if (same(m, b)) value = t
    else if (values.has(inside) && Array.isArray(m) && Array.isArray(t)) value = cells(b, m, t, days.has(inside) ? (i, kept, other) => report({ field: inside, key, i, kept, other }) : null)
    // A day whose values were all taken out on one of the devices.
    else if (days.has(inside) && Array.isArray(m ?? t) && (m === undefined || t === undefined)) {
      const none = (m ?? t).map(() => null)
      value = cells(b, m ?? none, t ?? none, (i, kept, other) => report({ field: inside, key, i, kept, other }))
      if (value.every(one => one === null)) value = undefined
    } else if (lists.has(key) && Array.isArray(m) && Array.isArray(t)) value = mergeList(b, m, t)
    else if (key === 'items' && Array.isArray(m) && Array.isArray(t)) {   // My list in Resources, by kind and name
      const byName = list => Object.fromEntries((list ?? []).map(item => [item?.kind + '|' + item?.name, item]))
      value = Object.values(mergeObject(byName(b), byName(m), byName(t)))
    } else if (isObject(m) && isObject(t) && !whole.has(key)) value = mergeObject(b, m, t, key)
    else {
      value = m
      if (inside === 'results') report({ field: inside, key, kept: m ?? null, other: t })
      else if (inside === 'dayTypes') report({ field: inside, key, kept: m ?? null, other: t })
      else if (/^[wm]\d/.test(inside) && answers.has(key)) report({ field: 'reviews', key: inside, i: key, kept: m ?? null, other: t })
    }
    if (value !== undefined) result[key] = value
  }
  return result
}

// Logged days name an activity by its place in the list, so activities that both devices added get places after each other.
// Returns the list and the letters of the other device in it.
function mergeActivities(count, ownCodes, mine, theirs) {
  const list = [...mine], letters = new Map(), taken = new Set([...ownCodes, ...mine.map(a => a.code), ...theirs.map(a => a.code)])
  theirs.forEach((activity, i) => {
    let place = list.findIndex(a => a.code === activity.code && a.name === activity.name)
    // The same code for something else: both are new, so each gets its own.
    if (place < 0) {
      let { code } = activity
      if (list.some(a => a.code === code)) {
        const category = code.split('.')[0]
        for (let n = 1; taken.has(code) && n < 100; n++) code = category + '.' + String(n).padStart(2, '0')
        taken.add(code)
      }
      place = list.push({ ...activity, code }) - 1
    }
    letters.set(String.fromCharCode(65 + count + i), String.fromCharCode(65 + count + place))
  })
  return { list, letters }
}

// base, mine, theirs: saved states. original: the imported data below them, { activities, slots }.
function merge(base, mine, theirs, original) {
  found = []
  const empty = '-'.repeat(48), imported = day => original.slots?.[day] ?? empty
  const { list, letters } = mergeActivities(original.activities.length, original.activities.map(a => a.code), mine.additions ?? [], theirs.additions ?? [])
  const result = mergeObject({ ...base, slots: {} }, { ...mine, slots: {} }, { ...theirs, slots: {} })
  if (list.length) result.additions = list
  result.slots = {}
  for (const day of new Set([...Object.keys(mine.slots ?? {}), ...Object.keys(theirs.slots ?? {}), ...Object.keys(base.slots ?? {})])) {
    const at = state => state.slots?.[day] ?? imported(day), [b, m] = [at(base), at(mine)]
    const t = [...at(theirs)].map(letter => letters.get(letter) ?? letter).join('')
    const slots = [...m].map((letter, i) => letter === b[i] ? t[i] : letter).join('')
    // Neighbouring half hours with the same two answers are one question.
    for (let i = 0, last = null; i < 48; i++) {
      if (m[i] === b[i] || t[i] === b[i] || m[i] === t[i]) { last = null; continue }
      if (last && last.kept === m[i] && last.other === t[i]) last.to = i + 1
      else report(last = { field: 'slots', key: day, from: i, to: i + 1, kept: m[i], other: t[i] })
    }
    if (slots !== imported(day)) result.slots[day] = slots
  }
  const known = (theirs.conflicts ?? []).map(c => c.field === 'slots' ? { ...c, kept: letters.get(c.kept) ?? c.kept, other: letters.get(c.other) ?? c.other } : c)
  // Every question waits until it is answered, however many there are.
  const waiting = [...mergeList(base.conflicts, mine.conflicts ?? [], known), ...found]
  if (waiting.length) result.conflicts = waiting; else delete result.conflicts
  return result
}
// Two saved states that differ only in the moment they were saved.
function sameContent(a, b) {
  if (a === b) return true
  const { savedAt: a1, ...first } = JSON.parse(a || '{}'), { savedAt: b1, ...second } = JSON.parse(b || '{}')
  return same(first, second)
}
return { merge, sameContent }
})()
