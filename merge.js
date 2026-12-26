// Two devices can have the same ledger open. When one saves, the other's changes since then must not disappear.
// merge() compares both with the last state they had in common, and keeps what each of them changed.
// When both changed the very same thing, this device wins.
window.mergeLedgers = (() => {
'use strict'
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const lists = new Set(['experiments', 'dayTemplates', 'checked', 'deleted', 'streaks', 'extraCategories', 'goals', 'morning', 'night'])   // each entry stands on its own
const whole = new Set(['seenRank', 'role', 'weekGuess'])                                        // only makes sense in one piece
const values = new Set(['focusEdits', 'timedFocus', 'importedExcelWeights', 'energy'])      // day -> values, such as M.R. and N.R.

const choose = (base, mine, theirs) => same(mine, base) ? theirs : mine
const cells = (base, mine, theirs) => mine.map((value, i) => choose(base?.[i] ?? null, value, theirs[i]))
function mergeList(base = [], mine, theirs) {
  const has = (list, value) => list.some(other => same(other, value))
  return [...mine.filter(value => has(theirs, value) || !has(base, value)), ...theirs.filter(value => !has(mine, value) && !has(base, value))]
}
function mergeObject(base, mine, theirs, inside) {
  const result = {}
  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const [b, m, t] = [base?.[key], mine[key], theirs[key]]
    let value
    if (same(m, t) || same(t, b)) value = m
    else if (same(m, b)) value = t
    else if (values.has(inside) && Array.isArray(m) && Array.isArray(t)) value = cells(b, m, t)
    else if (lists.has(key) && Array.isArray(m) && Array.isArray(t)) value = mergeList(b, m, t)
    else if (key === 'items' && Array.isArray(m) && Array.isArray(t)) {   // My list in Resources, by kind and name
      const byName = list => Object.fromEntries((list ?? []).map(item => [item?.kind + '|' + item?.name, item]))
      value = Object.values(mergeObject(byName(b), byName(m), byName(t)))
    } else if (isObject(m) && isObject(t) && !whole.has(key)) value = mergeObject(b, m, t, key)
    else value = m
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
  const empty = '-'.repeat(48), imported = day => original.slots?.[day] ?? empty
  const { list, letters } = mergeActivities(original.activities.length, original.activities.map(a => a.code), mine.additions ?? [], theirs.additions ?? [])
  const result = mergeObject({ ...base, slots: {} }, { ...mine, slots: {} }, { ...theirs, slots: {} })
  if (list.length) result.additions = list
  result.slots = {}
  for (const day of new Set([...Object.keys(mine.slots ?? {}), ...Object.keys(theirs.slots ?? {}), ...Object.keys(base.slots ?? {})])) {
    const at = state => state.slots?.[day] ?? imported(day), [b, m] = [at(base), at(mine)]
    const t = [...at(theirs)].map(letter => letters.get(letter) ?? letter).join('')
    const slots = [...m].map((letter, i) => letter === b[i] ? t[i] : letter).join('')
    if (slots !== imported(day)) result.slots[day] = slots
  }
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

// An account can hold its logged days in one piece, inside the state, or in one text per year, so that a change today does not
// rewrite ten years. Both are read here; the app still writes one piece, until every open page can read the other form.
// A state with days of its own is complete and wins: a page of an earlier version wrote it.
window.wholeRecord = record => {
  if (!record?.years) return record
  const { years, ...rest } = record, state = JSON.parse(record.state || '{}')
  if (!state.slots) state.slots = Object.assign({}, ...Object.keys(years).sort().map(year => JSON.parse(years[year])))
  return { ...rest, state: JSON.stringify(state) }
}
