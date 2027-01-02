// XP progress in Insights: how the XP and the level grew, what each week brought, and where it came from.
// Loaded with Insights, see openInsights in app-pages.js. The XP itself is worked out in progress.js.
window.lifeXp = (() => {
'use strict'
const sources = ['Full days logged', 'Discipline', 'Daily reviews and goal checks', 'Finished in My list']
const WEEKS = 12, W = 360, H = 210, LEFT = 60, RIGHT = 350, TOP = 24, BOTTOM = 180
const number = n => Math.round(n).toLocaleString('en-GB')
const node = (tag, text, look) => { const made = document.createElement(tag); if (text !== undefined) made.textContent = text; if (look) made.className = look; return made }
const sum = list => list.reduce((all, n) => all + n, 0)

// The state at the end of every day from the first XP on. days: day => XP by source, logs: the fully logged days.
function timeline({ days, logs, end, levelFor }) {
  const first = Math.min(...days.keys()), full = new Set(logs), all = []
  let xp = 0, count = 0
  for (let day = first; day <= end; day++) {
    const gain = sum(days.get(day) ?? [])
    xp += gain; if (full.has(day)) count++
    all.push({ day, gain, xp, count, level: levelFor(xp, count).level })
  }
  return all
}
// The last weeks, each of 7 days and ending on the chosen day, so that none of them is only half over.
function weeksOf(line) {
  const weeks = []
  for (let to = line.length; to > 0 && weeks.length < WEEKS; to -= 7) { const part = line.slice(Math.max(0, to - 7), to); weeks.unshift({ from: part.at(-1).day - 6, to: part.at(-1).day, xp: sum(part.map(d => d.gain)) }) }
  return weeks
}
// Days until the next level at the pace of the last 30 days. null: no XP in that time.
function forecast(line, levelFor) {
  const now = line.at(-1), before = line.at(-31) ?? { xp: 0, count: 0 }, span = Math.min(30, line.length)
  const { level, xpLeft, daysLeft } = levelFor(now.xp, now.count), pace = (now.xp - before.xp) / span, logs = (now.count - before.count) / span
  if (!pace || daysLeft && !logs) return null
  return { level: level + 1, days: Math.max(1, Math.ceil(Math.max(xpLeft / pace, daysLeft ? daysLeft / logs : 0))) }
}

// ---------- drawing ----------
function canvas(title, top) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const add = (tag, look, text) => { const mark = document.createElementNS(svg.namespaceURI, tag); for (const [key, value] of Object.entries(look)) mark.setAttribute(key, value); if (text !== undefined) mark.textContent = text; svg.append(mark); return mark }
  for (const [key, value] of Object.entries({ viewBox: `0 0 ${W} ${H}`, class: 'report-trend', role: 'img', tabindex: 0, 'aria-label': title, 'aria-description': 'Left and right arrow keys show the values' })) svg.setAttribute(key, value)
  const rough = Math.max(top, 1) / 4, power = 10 ** Math.floor(Math.log10(rough)), step = Math.max(1, [1, 2, 2.5, 5, 10].find(n => n * power >= rough) * power)
  const most = Math.ceil(Math.max(top, 1) / step) * step, y = value => BOTTOM - value / most * (BOTTOM - TOP)
  for (let value = 0; value <= most; value += step) { add('line', { x1: LEFT, x2: RIGHT, y1: y(value), y2: y(value), class: 'guide' }); add('text', { x: LEFT - 6, y: y(value) + 4, 'text-anchor': 'end' }, number(value)) }
  return { svg, add, y }
}
function card(title, span, ...parts) {
  const box = node('article', undefined, 'card'), head = node('h3', title)
  head.append(' ', node('small', span)); box.append(head, ...parts); return box
}
// The values of one place on a graph, in the line above it: under the pointer, after a tap, and with the arrow keys.
function readable(svg, count, placeOf, show) {
  let at = count - 1
  const go = i => { at = Math.max(0, Math.min(count - 1, i)); show(at) }
  const point = event => { const box = svg.getBoundingClientRect(), scale = Math.min(box.width / W, box.height / H); go(placeOf((event.clientX - box.left - (box.width - W * scale) / 2) / scale)) }
  svg.addEventListener('pointermove', point); svg.addEventListener('pointerdown', point)
  for (const name of ['pointerleave', 'blur']) svg.addEventListener(name, () => go(count - 1))
  svg.addEventListener('keydown', event => { const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]; if (by) { event.preventDefault(); go(at + by * Math.max(1, Math.round(count / 60))) } })
  go(at)
}
function growthCard(line, levelFor, fmt) {
  const last = line.at(-1), { svg, add, y } = canvas('XP and levels', last.xp), said = node('p', '', 'xp-said')
  const x = i => line.length < 2 ? RIGHT : LEFT + i / (line.length - 1) * (RIGHT - LEFT)
  const every = Math.max(1, Math.floor(line.length / 240)), places = line.map((_, i) => i).filter(i => i % every === 0 || i === line.length - 1)
  const path = places.map((i, n) => (n ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(line[i].xp).toFixed(1)).join('')
  add('path', { d: `${path}L${x(line.length - 1)} ${BOTTOM}L${x(0)} ${BOTTOM}Z`, class: 'xp-area' }); add('path', { d: path, class: 'xp-line' })
  // A dot where each level was reached. Names only where they have room, the newest first.
  const ups = line.flatMap((day, i) => i && day.level > line[i - 1].level ? [i] : [])
  let free = Infinity
  for (const i of ups.reverse()) {
    add('circle', { cx: x(i), cy: y(line[i].xp), r: 4, class: 'xp-level' })
    if (x(i) < free && x(i) > LEFT + 60) { add('text', { x: x(i) - 7, y: y(line[i].xp) - 7, 'text-anchor': 'end' }, 'Level ' + line[i].level); free = x(i) - 72 }
  }
  add('text', { x: LEFT, y: 200 }, fmt(line[0].day)); if (line.length > 1) add('text', { x: RIGHT, y: 200, 'text-anchor': 'end' }, fmt(last.day))
  const here = add('line', { y1: TOP, y2: BOTTOM, class: 'xp-here' })
  readable(svg, line.length, at => Math.round((at - LEFT) / (RIGHT - LEFT) * (line.length - 1)), i => {
    here.setAttribute('x1', x(i)); here.setAttribute('x2', x(i))
    said.textContent = `${fmt(line[i].day)} · ${number(line[i].xp)} XP · Level ${line[i].level}`
  })
  const next = forecast(line, levelFor)
  return card('XP and levels', 'all your days', said, svg, node('p', next ? `Level ${next.level} in about ${number(next.days)} ${next.days === 1 ? 'day' : 'days'}, at the pace of your last 30 days.` : 'No new XP in the last 30 days.', 'finding'))
}
function weekCard(line, fmt) {
  const weeks = weeksOf(line), { svg, add, y } = canvas('XP per week', Math.max(...weeks.map(w => w.xp))), said = node('p', '', 'xp-said')
  const wide = (RIGHT - LEFT) / WEEKS, left = i => RIGHT - (weeks.length - i) * wide
  const bars = weeks.map((week, i) => {
    const high = BOTTOM - y(week.xp), round = Math.min(4, high), from = left(i) + 2, to = left(i) + wide - 2
    return add('path', { d: `M${from} ${BOTTOM}v${round - high}q0 ${-round} ${round} ${-round}H${to - round}q${round} 0 ${round} ${round}V${BOTTOM}Z`, class: 'xp-week' })
  })
  add('text', { x: left(0), y: 200 }, fmt(weeks[0].from)); if (weeks.length > 6) add('text', { x: RIGHT, y: 200, 'text-anchor': 'end' }, fmt(weeks.at(-1).to))
  readable(svg, weeks.length, at => Math.floor((at - left(0)) / wide), i => {
    bars.forEach((bar, n) => bar.classList.toggle('now', n === i))
    said.textContent = `${fmt(weeks[i].from)} – ${fmt(weeks[i].to)} · +${number(weeks[i].xp)} XP`
  })
  const now = weeks.at(-1).xp, change = now - (weeks.at(-2)?.xp ?? now)
  return card('XP per week', 'last 12 weeks', said, svg, node('p', !change ? `${number(now)} XP in the last 7 days.` : `${number(now)} XP in the last 7 days, ${number(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than in the 7 days before.`, 'finding'))
}
function sourceCard(days) {
  const totals = sources.map((name, i) => ({ name, xp: sum([...days.values()].map(parts => parts[i])) })).filter(({ xp }) => xp).sort((a, b) => b.xp - a.xp)
  const all = sum(totals.map(({ xp }) => xp)), bars = node('div', undefined, 'results-bars xp-sources')
  for (const { name, xp } of totals) {
    const row = node('div'), track = node('span'), fill = node('i')
    fill.style.width = 100 * xp / totals[0].xp + '%'; track.append(fill)
    row.append(node('span', name), track, node('b', number(xp) + ' XP'), node('small', Math.round(100 * xp / all) + '%')); bars.append(row)
  }
  return card('Where your XP comes from', 'all your days', bars, node('p', `${totals[0].name}: ${Math.round(100 * totals[0].xp / all)}% of your XP.`, 'finding'))
}
function render(box, facts, fmt) {
  if (!sum([...facts.days.values()].flat())) return box.replaceChildren(node('p', 'Log your first full day to earn XP. Your progress then shows here.'))
  const line = timeline(facts)
  box.replaceChildren(growthCard(line, facts.levelFor, fmt), weekCard(line, fmt), sourceCard(facts.days))
}
return { render, timeline, weeksOf, forecast }
})()
