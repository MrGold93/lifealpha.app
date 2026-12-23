// The 24 ranks: Bronze 1-6, Silver 1-6, Gold 1-6 and six top ranks, with their badges.
// A rank places the latest 14-day average of the daily rating on a bell curve over the rating's whole scale, 0 to 200%.
// The steps between ranks are equal parts of a bell curve, so most weeks land in the middle and few at either end.
// With a skew, the steps on one side of the middle are longer and on the other side shorter.
// Used by progress.js (the badge next to the character) and admin.html (where an admin sets the curve).
window.lifeRanks = (() => {
  'use strict'
  const metals = {
    Bronze: ['#ffd9b0','#c9793b','#74390f','#46291c','#1e110b'],
    Silver: ['#ffffff','#b3bfca','#5c6a77','#36424d','#151b20'],
    Gold: ['#fff6c2','#efb92f','#925f06','#4a380e','#1d1604']
  }
  // Gold and steel on blue, brighter with every rank. name, colours (light, middle, dark, plate top, plate bottom), emblem
  const gold = ['#fff3b8','#f0b93a','#8d5a08'], steel = ['#ffffff','#b9c8d8','#55677c']
  const top = [
    ['Elite Guardian', [...gold,'#2d4a6b','#0d1826'], 'rifles'],
    ['Distinguished', [...gold,'#2a5182','#0b1a30'], 'marshal'],
    ['Eagle', [...gold,'#275a9c','#0a1c3a'], 'eagle'],
    ['Master Eagle', [...gold,'#2360b4','#091e45'], 'laurelEagle'],
    ['Supreme', [...gold,'#1d66cc','#081f52'], 'supreme'],
    ['Global', [...gold,'#1b74ea','#0a1d5e'], 'globe']
  ]
  const ranks = [
    ...Object.keys(metals).flatMap(metal => [1,2,3,4,5,6].map(step => ({ name: metal + ' ' + step, colours: metals[metal], chart: metals[metal][1], metal, step }))),
    ...top.map(([name, colours, emblem]) => ({ name, colours, emblem, chart: colours[3] }))
  ]

  // ---------- badges ----------
  const at = (cx, cy, r, turn) => (cx + r * Math.sin(turn)).toFixed(1) + ' ' + (cy - r * Math.cos(turn)).toFixed(1)
  const star = (cx, cy, r) => `<path d="M${Array.from({ length: 10 }, (_, i) => at(cx, cy, i % 2 ? r * .42 : r, i * Math.PI / 5)).join('L')}Z"/>`
  const chevron = y => `<path d="M38 ${y + 11}L60 ${y}L82 ${y + 11}V${y + 18}L60 ${y + 7}L38 ${y + 18}Z"/>`
  const mirrored = shape => shape + `<g transform="matrix(-1 0 0 1 120 0)">${shape}</g>`
  const laurel = mirrored(Array.from({ length: 14 }, (_, i) => {
    const turn = Math.PI * (1.12 + (i >> 1) * .105), side = i % 2 ? 1 : -1
    const x = (60 + (38 + 2.6 * side) * Math.sin(turn)).toFixed(1), y = (33 - (23 + 2.6 * side) * Math.cos(turn)).toFixed(1)
    const angle = Math.atan2(23 * Math.sin(turn), 38 * Math.cos(turn)) * 180 / Math.PI - 24 * side
    return `<ellipse cx="${x}" cy="${y}" rx="5" ry="2.1" transform="rotate(${angle.toFixed(0)} ${x} ${y})"/>`
  }).join(''))
  // A rifle that points up to the right, drawn along a horizontal line and then turned.
  const rifle = '<g transform="translate(60 31) rotate(-32)"><path d="M-37 -2L-22 -4H-8L-6 -6H12L14 -4H22V-5.500H36V-2.500H40V-.5H22V1.500H8L6 3H3C4 8 7 12 11 15L6 18C1 14 -2 9 -3 3H-7L-10 12H-15L-13 3H-20L-35 8Z"/><path d="M30 -5V-9H32.500V-5Z"/></g>'
  const feather = (x1, y1, x2, y2, w) => { const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), nx = -dy / l * w, ny = dx / l * w, f = v => v.toFixed(1)
    return `<path d="M${f(x1 - nx)} ${f(y1 - ny)}Q${f(x1 + dx * .7 - nx * 1.3)} ${f(y1 + dy * .7 - ny * 1.3)} ${f(x2)} ${f(y2)}Q${f(x1 + dx * .7 + nx)} ${f(y1 + dy * .7 + ny)} ${f(x1 + nx)} ${f(y1 + ny)}Z"/>` }
  // An eagle with raised wings, seen from the front, its head turned to the side.
  const eagle = mirrored([[13,7],[13,16],[17,24],[22,31],[29,37],[37,42]].map(([x, y], i) => feather(52 - i * .3, 25 + i * 3, x, y, 3.4 - i * .2)).join('') + '<path d="M56 21C46 18 32 14 19 4C24 16 38 27 54 32Z"/>') +
    [-9,-4.5,0,4.5,9].map(x => feather(60 + x * .3, 42, 60 + x, 58 - Math.abs(x) * .3, 2.4)).join('') +
    '<path d="M60 17C68 21 70 32 66 41L60 48L54 41C50 32 52 21 60 17Z"/>'
  const eagleHead = '<path d="M54 24C52 15 55 8 62 8C67 8 70 11 74 15C71 16 69 16 67 16C66 20 67 22 67 25L60 29Z"/>'
  const rays = (cx, cy, count, inner, long, short) => Array.from({ length: count }, (_, i) => `<path d="M${at(cx, cy, inner, (i - .32) * 2 * Math.PI / count)}L${at(cx, cy, i % 2 ? short : long, i * 2 * Math.PI / count)}L${at(cx, cy, inner, (i + .32) * 2 * Math.PI / count)}Z"/>`).join('')
  // back|front|steel parts on top
  const emblems = {
    rifles: () => laurel + '|' + mirrored(rifle) + '|' + star(60, 14, 8),
    marshal: () => laurel + '|' + star(60, 34, 25) + Array.from({ length: 5 }, (_, i) => { const [x, y] = at(60, 34, 25, i * Math.PI * .4).split(' '); return `<circle cx="${x}" cy="${y}" r="3"/>` }).join('') + '<circle cx="60" cy="34" r="11.500"/>|' + star(60, 34.5, 9),
    eagle: () => '|' + eagle + '|' + eagleHead,
    laurelEagle: () => laurel + `|<g transform="translate(13.200 8) scale(.78)">${eagle}</g>|<g transform="translate(13.200 8) scale(.78)">${eagleHead}</g>`,
    supreme: () => laurel + '|' + rays(60, 33, 10, 17, 28, 24) + '<circle cx="60" cy="33" r="15.500"/>|' + star(60, 33.5, 14),
    globe: () => rays(60, 33, 24, 20, 31, 27) + laurel + '|<circle cx="60" cy="33" r="20"/><g class="sea"><circle cx="60" cy="33" r="17"/></g><path class="grid" d="M43 33H77M60 16V50M46 24H74M46 42H74M60 16C48 24 48 42 60 50C72 42 72 24 60 16"/>|' + star(60, 33.5, 14)
  }
  function emblem({ metal, step, emblem }) {
    if (emblem) return emblems[emblem]()
    const count = (step - 1) % 3 + 1, decorated = step > 3
    if (metal === 'Gold') return (decorated ? laurel : '') + '|' + Array.from({ length: count }, (_, i) => star(60 + (i - (count - 1) / 2) * (decorated ? 19 : 25), 33, [18, 13, 11][count - 1] - (decorated && count > 1 ? 1 : 0))).join('')
    const height = 18 + (count - 1) * 11 + (decorated ? 15 : 0), y = 33 - height / 2
    return '|' + (decorated ? star(60, y + 6, 8.5) : '') + Array.from({ length: count }, (_, i) => chevron(y + (decorated ? 15 : 0) + i * 11)).join('')
  }
  let drawn = 0
  // The picture of rank 1-24, or of an empty plate for someone without a rank yet.
  function badge(rank) {
    const item = ranks[rank - 1], [light, middle, dark, high, low] = item?.colours ?? ['#cfd8d3','#7f8d86','#4c5751','#2c3732','#161c19']
    const id = 'rank' + ++drawn, [back, front, above = ''] = item ? emblem(item).split('|') : ['', '<path d="M42 30H78V36H42Z"/>']
    return `<svg class="rank-badge" viewBox="0 0 120 66" role="img" aria-label="${item?.name ?? 'No rank yet'}"><defs>
    <linearGradient id="${id}m" x2="0" y2="1"><stop stop-color="${light}"/><stop offset=".5" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <linearGradient id="${id}p" x2="0" y2="1"><stop stop-color="${high}"/><stop offset="1" stop-color="${low}"/></linearGradient>
    <linearGradient id="${id}s" x2="0" y2="1"><stop stop-color="${steel[0]}"/><stop offset=".5" stop-color="${steel[1]}"/><stop offset="1" stop-color="${steel[2]}"/></linearGradient></defs>
    <path d="M10 2H110L118 12V54L110 64H10L2 54V12Z" fill="url(#${id}p)" stroke="url(#${id}m)" stroke-width="3"/>
    <path d="M12 6H108L114 13V28H6V13Z" fill="#fff" opacity=".07"/>
    <g fill="url(#${id}m)" opacity=".72">${back}</g><g fill="url(#${id}m)" stroke="${low}" stroke-width="1.2" stroke-linejoin="round">${front.replace('class="sea"', `fill="url(#${id}p)"`).replace('class="grid"', `fill="none" stroke="${middle}"`)}</g>
    <g fill="url(#${id}s)" stroke="${low}" stroke-width="1.2" stroke-linejoin="round">${above}</g></svg>`
  }

  // ---------- the bell curve ----------
  // Daily ratings run from 0% (every slot takes a point away) to 200% (every slot adds one, so without any sleep).
  // The middle of the curve (its peak) and its spread (standard deviation), in rating percent.
  // Skew, from -60 to 60, stretches one side by that percentage and shortens the other: above 0 the side with the
  // high ratings gets longer, so the top ranks are harder to reach. Curves saved without a skew have none.
  const highest = 200
  const defaults = { middle: 80, spread: 35, skew: 0 }, mostSkew = 60
  const spreads = ({ spread, skew = 0 }) => [spread * (1 - skew / 100), spread * (1 + skew / 100)]   // below and above the middle
  const edge = 2   // the lowest rank ends two spreads below the middle, the highest starts two above
  const validCurve = curve => Number.isFinite(curve?.middle) && Number.isFinite(curve?.spread) && curve.spread >= 1 &&
    Number.isFinite(curve.skew ?? 0) && Math.abs(curve.skew ?? 0) <= mostSkew &&
    curve.middle - edge * spreads(curve)[0] > 0 && curve.middle + edge * spreads(curve)[1] < highest
  const step = 2 * edge / (ranks.length - 2)   // between two ranks, in spreads
  const ratingAt = (place, curve) => curve.middle + place * spreads(curve)[place < 0 ? 0 : 1]   // `place` in spreads from the middle
  const startOf = i => -edge + (i - 1) * step
  // The rating each rank starts at.
  const starts = curve => ranks.map((_, i) => i ? ratingAt(startOf(i), curve) : 0)
  // How high the curve is at a rating, from 0 to 1.
  const height = (rating, curve) => Math.exp(-(((rating - curve.middle) / spreads(curve)[rating < curve.middle ? 0 : 1]) ** 2) / 2)
  const rankFor = (rating, curve) => starts(curve).filter(start => rating >= start - 1e-9).length

  // On the way down, a rank is kept until the average is half a step below its start, so it does not flicker at the edge.
  // On the way up there is no buffer.
  const buffer = curve => spreads(curve).map(side => side * step / 2)   // in percentage points, below and above the middle
  const keptFrom = (rank, curve) => rank > 1 ? ratingAt(startOf(rank - 1) - step / 2, curve) : 0

  const span = 14        // days in the average
  const placement = 14   // fully logged days before the first rank
  // ratings: day -> { logged, score }. Only fully logged days count, and a record needs 14 of them in a row.
  function measure(ratings, end, curve) {
    const score = day => { const r = ratings.get(day); return r?.logged === 48 && Number.isFinite(r.score) ? r.score : null }
    const latest = day => Array.from({ length: span }, (_, i) => score(day - i)).filter(value => value !== null)
    const mean = values => values.reduce((a, b) => a + b, 0) / values.length
    const complete = [...ratings.keys()].filter(day => day <= end && score(day) !== null)
    // Every day in turn, because the buffer depends on the rank of the day before.
    let best = null, average = null, rank = 0, days = 0
    for (let day = Math.min(...complete); day <= end; day++) {
      const values = latest(day)
      if (score(day) !== null) days++
      average = values.length ? mean(values) : null
      if (values.length === span) best = Math.max(best ?? 0, average)
      if (days < placement || average === null) { rank = 0; continue }
      const reached = rankFor(average, curve)
      if (reached > rank || average < keptFrom(rank, curve) - 1e-9) rank = reached
    }
    return { rank, days, placement, best, average }
  }
  // The rank of a year: the average rating of its last quarter, up to the day `end`.
  // A quarter needs 14 fully logged days. Without them, the quarter before it in the same year counts.
  function measureYear(ratings, end, curve) {
    const date = new Date(end * 86400000), year = date.getUTCFullYear()
    for (let quarter = Math.floor(date.getUTCMonth() / 3); quarter >= 0; quarter--) {
      const [from, next] = [quarter, quarter + 1].map(q => Date.UTC(year, q * 3, 1) / 86400000), scores = []
      for (let day = from; day < next && day <= end; day++) { const r = ratings.get(day); if (r?.logged === 48 && Number.isFinite(r.score)) scores.push(r.score) }
      if (scores.length < placement) continue
      const average = scores.reduce((a, b) => a + b, 0) / scores.length
      return { rank: rankFor(average, curve), average, days: scores.length, quarter: `Q${quarter + 1} ${year}` }
    }
    return { rank: 0, average: null, days: 0, quarter: null }
  }
  return { ranks, badge, defaults, validCurve, mostSkew, starts, height, buffer, placement, highest, measure, measureYear, curve: defaults }
})()
