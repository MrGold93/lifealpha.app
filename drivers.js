// What goes with better and worse days, from the whole time log. Insights shows it as "do more" and "do less".
// Every factor (hours of an activity, or a habit) is compared with a result it is not part of itself.
window.lifeDrivers = (() => {
'use strict'
const GROUP = 30        // a comparison needs this many days on both sides
const CLEAR = 3         // how far a link must stand out from chance (t value); with many factors, 2 would let some slip through
// The more habits are compared, the more of them look helpful by luck alone. With `count` questions at once, a link has to be
// so clear that all of them together show a lucky one in 1 of 20 cases (Bonferroni): about 3.0 for 20 habits, 3.3 for 50.
function clearFor(count) {
  const tail = .025 / Math.max(1, count), w = Math.sqrt(-2 * Math.log(tail))
  return w - (2.515517 + .802853 * w + .010328 * w * w) / (1 + 1.432788 * w + .189269 * w * w + .001308 * w ** 3)
}
// Days that follow each other are alike, so a hundred days in a row say less than a hundred separate ones.
// The likeness of neighbouring days, in the habit and in the result, tells how many separate days they are worth.
function separateDays(pairs, mx, my, xx, yy) {
  let x = 0, y = 0, n = 0
  for (let i = 1; i < pairs.length; i++) {
    if (pairs[i][2] !== pairs[i - 1][2] + 1) continue
    x += (pairs[i][0] - mx) * (pairs[i - 1][0] - mx); y += (pairs[i][1] - my) * (pairs[i - 1][1] - my); n++
  }
  if (!n) return pairs.length
  const alike = Math.max(0, x / n / (xx / pairs.length)) * Math.max(0, y / n / (yy / pairs.length))
  return pairs.length * (1 - Math.min(.95, alike)) / (1 + Math.min(.95, alike))
}
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length

// Days are only compared within the same quarter of the year and the same part of the week. Otherwise a good year,
// or weekends, would make everything that happened in them look helpful.
function centred(days, value) {
  const groups = new Map()
  for (const day of days) {
    const v = value(day)
    if (!Number.isFinite(v)) continue
    if (!groups.has(day.period)) groups.set(day.period, [])
    groups.get(day.period).push([day.day, v])
  }
  const result = new Map()
  for (const list of groups.values()) {
    if (list.length < 4) continue
    const average = mean(list.map(([, v]) => v))
    for (const [day, v] of list) result.set(day, v - average)
  }
  return result
}

// Where "a lot" and "a little" begin: any against none for something rare, otherwise the top against the bottom third.
function sides(values) {
  const sorted = [...values].sort((a, b) => a - b), at = share => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]
  if (sorted.filter(v => v === 0).length >= sorted.length / 3) return { high: sorted.find(v => v > 0) ?? Infinity, low: 0 }
  const low = at(1 / 3), high = at(2 / 3)
  return high > low ? { high, low } : { high: sorted.find(v => v > low) ?? Infinity, low }
}

function link(days, factor, outcome, side, clear) {
  const used = days.filter(day => Number.isFinite(factor.value(day)) && outcome.has(day.day))
  const x = centred(used, factor.value), pairs = [], high = [], low = []
  for (const day of used) {
    if (!x.has(day.day)) continue
    const value = factor.value(day), y = outcome.get(day.day)
    pairs.push([x.get(day.day), y, day.day])
    if (value >= side.high) high.push(y); else if (value <= side.low) low.push(y)
  }
  if (Math.min(high.length, low.length) < GROUP) return null
  const mx = mean(pairs.map(p => p[0])), my = mean(pairs.map(p => p[1]))
  let xy = 0, xx = 0, yy = 0
  for (const [a, b] of pairs) { xy += (a - mx) * (b - my); xx += (a - mx) ** 2; yy += (b - my) ** 2 }
  if (!xx || !yy) return null
  const r = xy / Math.sqrt(xx * yy), difference = mean(high) - mean(low)
  const t = Math.abs(r) * Math.sqrt(Math.max(0, separateDays(pairs, mx, my, xx, yy) - 2) / Math.max(1e-9, 1 - r * r))
  return t >= clear && Math.sign(r) === Math.sign(difference) ? { difference, highMean: mean(high), lowMean: mean(low), much: high.length, little: low.length, r, t } : null
}

// The same link looked for once more in two separate stretches: the latest days, at most 180, and all days before them.
// true: it points the same way in both. false: in one of them it doesn't. null: too few days on one side to tell.
const STRETCH = 180, FEW = 10
function holds(days, { factor, side, difference }, outcome) {
  const same = outcome.length < 2 ? outcome : day => outcome(day, factor), ordered = [...days].sort((a, b) => a.day - b.day)
  const latest = Math.min(STRETCH, Math.floor(ordered.length / 2)), parts = [ordered.slice(0, -latest), ordered.slice(-latest)]
  const found = parts.map(part => {
    const results = centred(part, same), high = [], low = []
    for (const day of part) {
      const value = factor.value(day)
      if (!Number.isFinite(value) || !results.has(day.day)) continue
      if (value >= side.high) high.push(results.get(day.day)); else if (value <= side.low) low.push(results.get(day.day))
    }
    return Math.min(high.length, low.length) < FEW ? null : Math.sign(mean(high) - mean(low)) === Math.sign(difference)
  })
  return found.includes(null) ? null : found.every(Boolean)
}

// days: [{ day, period, ... }] · factors: [{ name, value(day) }] · outcome(day, factor): a number
// Returns the clear links, the most helpful first: the factor, where "a lot" begins, the difference in the outcome,
// the average results of both sides (against the usual), and the number of days with much and with little of it.
// `clear` is the least a link must stand out; with many factors it rises by itself.
function find(days, factors, outcome, clear = CLEAR) {
  const asked = factors.filter(factor => new Set(days.map(factor.value).filter(Number.isFinite)).size > 1).length, limit = Math.max(clear, clearFor(asked))
  const same = outcome.length < 2 ? centred(days, outcome) : null   // one result for all factors, or one for each
  return factors.flatMap(factor => {
    const values = days.map(factor.value).filter(Number.isFinite)
    if (!values.length) return []
    const side = sides(values), found = link(days, factor, same ?? centred(days, day => outcome(day, factor)), side, limit)
    return found ? [{ factor, side, ...found }] : []
  }).sort((a, b) => b.difference - a.difference)
}
// How many days there are with much and with little of it, and how many a comparison needs on each side.
function counts(days, factor) {
  const values = days.map(factor.value).filter(Number.isFinite)
  if (!values.length) return { much: 0, little: 0, needed: GROUP }
  const side = sides(values)
  return { much: values.filter(v => v >= side.high).length, little: values.filter(v => v <= side.low).length, needed: GROUP }
}
return { find, holds, clearFor, counts }
})()
