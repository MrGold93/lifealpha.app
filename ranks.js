// The 24 ranks: Bronze 1-6, Silver 1-6, Gold 1-6 and six top ranks, with their badges.
// A rank compares the latest 7-day average of the daily rating with the person's highest 7-day average so far.
// The steps between ranks are equal parts of a bell curve, so most weeks land in the middle and few at either end.
// Used by progress.js (the badge next to the character) and admin.html (where an admin sets the curve).
window.lifeRanks = (() => {
  'use strict'
  const metals = {
    Bronze: ['#ffd9b0','#c9793b','#74390f','#46291c','#1e110b'],
    Silver: ['#ffffff','#b3bfca','#5c6a77','#36424d','#151b20'],
    Gold: ['#fff6c2','#efb92f','#925f06','#4a380e','#1d1604']
  }
  // name, colours (light, middle, dark, plate top, plate bottom), emblem
  const top = [
    ['Guardian', ['#d8fff0','#45c79a','#12664b','#164a3b','#071d17'], 'shield'],
    ['Champion', ['#dcedff','#4d97ee','#173f86','#183766','#08142a'], 'swords'],
    ['Falcon', ['#f1e2ff','#a56bf0','#4c1f94','#3b2168','#150a2a'], 'wings'],
    ['Crown', ['#ffe3e3','#ef5964','#861722','#591a25','#22080d'], 'crown'],
    ['Diamond', ['#ffffff','#6fe3f5','#14788f','#125266','#051e27'], 'diamond'],
    ['Legend', ['#fffbe0','#ffcf4a','#b3590c','#5b1c78','#1a0730'], 'legend']
  ]
  const ranks = [
    ...Object.keys(metals).flatMap(metal => [1,2,3,4,5,6].map(step => ({ name: metal + ' ' + step, colours: metals[metal], metal, step }))),
    ...top.map(([name, colours, emblem]) => ({ name, colours, emblem }))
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
  const wings = mirrored('<path d="M50 38C38 38 22 32 10 14C24 21 36 22 50 24Z"/><path d="M50 46C40 47 28 43 19 32C30 36 40 36 50 36Z"/><path d="M50 53C43 54 35 52 29 45C36 47 43 46 50 46Z"/>')
  const crown = (y, scale) => `<g transform="translate(60 ${y}) scale(${scale})"><path d="M-22 14L-26 -10L-12 1L0 -16L12 1L26 -10L22 14Z"/><path d="M-22 17H22V22H-22Z"/><circle cx="-26" cy="-13" r="3"/><circle cy="-19" r="3"/><circle cx="26" cy="-13" r="3"/></g>`
  const emblems = {
    shield: () => '<path d="M60 9C67 14 75 16 83 16C83 37 76 50 60 58C44 50 37 37 37 16C45 16 53 14 60 9Z"/>|' + star(60, 33, 14),
    swords: () => mirrored('<path d="M30 9L37 11L74 47L69 52L32 16Z"/><path d="M63 53L75 41L78 44L66 56Z"/><path d="M72 51L75 48L84 56L80 60Z"/>') + '|' + star(60, 14, 8),
    wings: () => wings + '|' + star(60, 33, 17),
    crown: () => laurel + '|' + crown(34, .82),
    diamond: () => laurel + '|<path d="M46 16H74L86 29L60 56L34 29Z"/><path class="cut" d="M34 29H86M46 16L52 29L60 56L68 29L74 16M52 29L60 16L68 29"/>',
    legend: () => Array.from({ length: 16 }, (_, i) => `<path d="M${at(60, 33, 12, i * Math.PI / 8 - .1)}L${at(60, 33, i % 2 ? 26 : 32, i * Math.PI / 8)}L${at(60, 33, 12, i * Math.PI / 8 + .1)}Z"/>`).join('') + wings + '|' + star(60, 34, 17) + crown(10, .36)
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
    const id = 'rank' + ++drawn, [back, front] = item ? emblem(item).split('|') : ['', '<path d="M42 30H78V36H42Z"/>']
    return `<svg class="rank-badge" viewBox="0 0 120 66" role="img" aria-label="${item?.name ?? 'No rank yet'}"><defs>
    <linearGradient id="${id}m" x2="0" y2="1"><stop stop-color="${light}"/><stop offset=".5" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <linearGradient id="${id}p" x2="0" y2="1"><stop stop-color="${high}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs>
    <path d="M10 2H110L118 12V54L110 64H10L2 54V12Z" fill="url(#${id}p)" stroke="url(#${id}m)" stroke-width="3"/>
    <path d="M12 6H108L114 13V28H6V13Z" fill="#fff" opacity=".07"/>
    <g fill="url(#${id}m)" opacity=".72">${back}</g><g fill="url(#${id}m)" stroke="${low}" stroke-width="1.2" stroke-linejoin="round">${front.replace('class="cut"', `fill="none" stroke="${dark}"`)}</g></svg>`
  }

  // ---------- the bell curve ----------
  // Shares of the person's own highest 7-day average, in percent: the middle of the curve and its spread (standard deviation).
  const defaults = { middle: 70, spread: 14 }
  const edge = 2   // the lowest rank ends two spreads below the middle, the highest starts two above
  const validCurve = curve => Number.isFinite(curve?.middle) && Number.isFinite(curve?.spread) && curve.spread >= 1 &&
    curve.middle - edge * curve.spread > 0 && curve.middle + edge * curve.spread <= 100
  // The percentage each rank starts at.
  const starts = ({ middle, spread }) => ranks.map((_, i) => i ? middle + spread * (-edge + (i - 1) * 2 * edge / (ranks.length - 2)) : 0)
  const rankFor = (share, curve) => starts(curve).filter(start => share >= start - 1e-9).length

  const placement = 28   // fully logged days before the first rank, so that a first week is not its own record
  // ratings: day -> { logged, score }. Only fully logged days count, and a record needs seven of them in a row.
  function measure(ratings, end, curve) {
    const score = day => { const r = ratings.get(day); return r?.logged === 48 && Number.isFinite(r.score) ? r.score : null }
    const week = day => Array.from({ length: 7 }, (_, i) => score(day - i)).filter(value => value !== null)
    const mean = values => values.reduce((a, b) => a + b, 0) / values.length
    const days = [...ratings.keys()].filter(day => day <= end && score(day) !== null)
    let best = 0
    for (const day of days) { const values = week(day); if (values.length === 7) best = Math.max(best, mean(values)) }
    const now = week(end), result = { rank: 0, days: days.length, placement, best, average: now.length ? mean(now) : null }
    if (days.length < placement || !best || !now.length) return result
    result.share = Math.min(100, 100 * result.average / best)
    result.rank = rankFor(result.share, curve)
    return result
  }
  return { ranks, badge, defaults, validCurve, starts, placement, measure, curve: defaults }
})()
