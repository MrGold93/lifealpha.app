// Every pop-up that celebrates something, or tells about a changed rank or a new colour of the overall rating. The app shows them, and Admin shows their samples,
// so a change here reaches both. The styles are in celebrations.css, and the ranks in ranks.js.
window.lifeCelebrations = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="loggingReward" class="logging-reward" aria-labelledby="loggingRewardTitle" aria-describedby="loggingRewardDetails">
  <div class="day-stage" id="dayStage" aria-hidden="true"></div>
  <div class="dialog-inner"><p class="day-date" id="loggingRewardDetails"></p><h2 id="loggingRewardTitle"></h2><p id="loggingRewardFirst" hidden></p>
  <p class="day-streak"><span aria-hidden="true">🔥</span> <b id="loggingRewardRun"></b></p>
  <div class="day-stats" id="loggingRewardStats"></div>
  <div class="day-level"><div><b>Level <span id="loggingRewardLevel"></span></b><strong class="reward-xp" id="loggingRewardXp"></strong></div><div class="day-bar"><i></i></div><small id="loggingRewardLeft"></small></div>
  <button class="btn primary" type="button" id="closeLoggingReward">Continue</button><a class="btn entry-link" href="#level">See progress</a></div>
</dialog>
<dialog id="rankChange" aria-labelledby="rankChangeTitle" aria-describedby="rankChangeDetails"><div class="dialog-inner"><h2 id="rankChangeTitle"></h2><div id="rankChangeBadges"></div><div class="rank-text"><p><b id="rankChangeName"></b></p><p id="rankChangeDetails"></p><div class="advice" id="rankAdvice" hidden><h3>3 things to work on</h3><ul></ul></div></div><button class="btn primary" type="button">Continue</button></div></dialog>
<dialog id="metalChange" aria-labelledby="metalChangeTitle" aria-describedby="metalChangeDetails"><div class="metal-stage" id="metalStage" aria-hidden="true"></div><div class="dialog-inner"><p class="metal-kind">Overall rating</p><h2 id="metalChangeTitle"></h2><p id="metalChangeDetails"></p><div class="metal-scale" id="metalScale"></div><div class="advice" id="metalAdvice" hidden><h3>3 things to work on</h3><ul></ul></div><button class="btn primary" type="button">Continue</button></div></dialog>
<div id="celebration" role="status" hidden><ul id="celebrationList"></ul><button type="button" id="closeCelebration" aria-label="Close">×</button></div>`)
const el = id => document.getElementById(id)
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const oneDecimal = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const escapeText = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const badgeIcons = ['🥉','🥈','🥇','💎','🏆','🌅','🎯','🏃','👪','🌙','📖','🎓','🛠️','🚀','📚','⚖️','🛡️','🌤️','💡','🧭','🛌','📈','⛓️','🏁','✅','🛏️','🔁','🧪']

// ---------- a fully logged day ----------
// The day itself is the picture: its 48 half hours, each in the colour of its activity, fill a ring that then bursts.
// colours: one per half hour, from midnight · run: days in a row · usual: the average rating of the seven days before, or null
// from, to: how full the bar to the next level was before and is now, 0 to 1
function showDay({ date, colours, run, past, xp, rating, usual, productive, sleep, level, from, to, xpLeft, daysLeft }) {
  const better = usual === null ? 0 : Math.round(rating) - Math.round(usual), special = run >= 7 && (run % 7 === 0 || run % 50 === 0 || run === 30 || run === 365)
  const stat = (value, name, note = '') => `<div><strong>${value}</strong><small>${name}</small>${note && `<em>${note}</em>`}</div>`
  el('dayStage').innerHTML = `<svg viewBox="0 0 200 200">${colours.map((colour, i) => `<circle cx="100" cy="100" r="80" pathLength="48" stroke="${escapeText(colour)}" stroke-dashoffset="${-i}" style="--i:${i}"/>`).join('')}</svg>
    <span class="day-count"></span><span class="day-check"><svg viewBox="0 0 40 40"><path d="M9 21l8 8 15-17" pathLength="1"/></svg></span>` +
    Array.from({ length: 28 }, (_, i) => `<i style="--turn:${i * 360 / 28}deg;--far:${[118, 165, 140, 190][i % 4]}px;--spin:${i % 2 ? 300 : -240}deg;background:${escapeText(colours[i * 12 % 48])}"></i>`).join('')
  el('loggingRewardTitle').textContent = special ? `${run} days in a row!` : 'Day complete!'
  el('loggingRewardDetails').textContent = `${date} · all 48 half hours logged`
  el('loggingRewardRun').textContent = special ? (run % 7 ? 'Not one day missed' : run === 7 ? 'A full week without a gap' : `${run / 7} full weeks without a gap`) : run === 1 ? 'Day 1 of a new streak' : `${run} days in a row${past ? ' through this date' : ''}`
  el('loggingRewardStats').innerHTML = stat(Math.round(rating) + '%', 'Rating', better > 0 ? `▲ ${better} on your last 7 days` : '') + stat(productive.toFixed(1) + ' h', 'Productive') + stat(sleep.toFixed(1) + ' h', 'Sleep')
  el('loggingRewardXp').textContent = `+${xp} XP`
  el('loggingRewardLevel').textContent = level
  el('loggingRewardLeft').textContent = `${number(xpLeft)} XP${daysLeft ? ` and ${daysLeft} days` : ''} to Level ${level + 1}`
  el('loggingReward').style.setProperty('--from', 100 * from + '%')
  el('loggingReward').style.setProperty('--to', 100 * to + '%')
  el('loggingReward').classList.toggle('special', special)
  el('loggingReward').showModal()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => { if (el('loggingReward').open) navigator.vibrate?.([35, 50, 90]) }, 1450)   // a phone feels the burst
}
el('loggingReward').addEventListener('click', event => { if (event.target === el('loggingReward') || event.target.closest('button,a')) el('loggingReward').close() })

const fillAdvice = (id, advice) => {
  el(id).hidden = !advice.length
  el(id).querySelector('ul').innerHTML = advice.map(([name, text, points]) => `<li><span><b>${escapeText(name)}</b><small>${escapeText(text)}</small></span><strong>${points}<small>rating</small></strong></li>`).join('')
}

// ---------- a changed rank ----------
// from: 0 for the first rank · missing: percentage points to the next rank, or back to the old one; null at the top
// advice: [name, text, points], shown on the way down
function showRank({ from, to, average, missing, advice = [] }) {
  const { ranks, badge } = window.lifeRanks, up = to > from
  const points = missing === null ? '' : oneDecimal(Math.max(.1, Math.ceil(missing * 10 - 1e-6) / 10)) + ' percentage points'
  const next = !up ? `${points} to get back to ${ranks[from - 1].name}` : points ? `${points} to ${ranks[to].name}` : 'This is the highest rank.'
  el('rankChange').className = up ? 'up' : 'down'
  el('rankChangeTitle').textContent = up ? 'Congratulations!' : 'Rank down'
  el('rankChangeBadges').innerHTML = (from ? `<div class="old">${badge(from)}</div>` : '') + `<div class="new">${badge(to)}</div>` +
    (up ? Array.from({ length: 14 }, (_, i) => `<i style="--turn:${i * 360 / 14}deg;--far:${i % 2 ? 118 : 150}px"></i>`).join('') : '')
  el('rankChangeName').textContent = ranks[to - 1].name
  el('rankChangeDetails').textContent = `${from ? '' : 'Your first rank · '}14-day average ${oneDecimal(average)}% · ${next}`
  fillAdvice('rankAdvice', advice)
  el('rankChange').showModal()
}
el('rankChange').addEventListener('click', event => { if (event.target === el('rankChange') || event.target.closest('button')) el('rankChange').close() })

// ---------- a new colour of the overall rating ----------
// The medal has the metal of the character card: bronze, silver or gold. from, to: the metals before and now
// score: the 90-day score as shown · silver, gold: the scores where they start · advice: as for the rank, on the way down
const metals = ['bronze', 'silver', 'gold'], metalNames = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' }
function showMetal({ from, to, score, silver, gold, advice = [] }) {
  const up = metals.indexOf(to) > metals.indexOf(from), starts = { bronze: 0, silver, gold }
  const target = up ? metals[metals.indexOf(to) + 1] : from, missing = target && starts[target] - score, points = missing === 1 ? 'point' : 'points'
  const next = !target ? 'This is the highest colour.' : `${missing} ${points} to ${up ? '' : 'get back to '}${metalNames[target]}`
  el('metalChange').className = `metal ${to} ${up ? 'up' : 'down'}`
  el('metalChangeTitle').textContent = up ? `You reached ${metalNames[to]}!` : `Down to ${metalNames[to]}`
  el('metalChangeDetails').textContent = `90-day score ${score} · ${next}`
  el('metalStage').innerHTML = `<div class="coin metal old ${from}"><svg viewBox="0 0 40 40"><path d="M20 5l4.6 9.6 10.4 1.4-7.6 7.3 1.9 10.5-9.3-5.1-9.3 5.1 1.9-10.5L5 16l10.4-1.4z"/></svg></div><div class="coin new"><b>${score}</b></div>` +
    (up ? Array.from({ length: 18 }, (_, i) => `<i style="--turn:${i * 20}deg;--far:${[120, 165, 142][i % 3]}px"></i>`).join('') : '')
  // Each metal has a third of the scale, and the mark stands as far into its third as the score is into that metal.
  const third = metals.indexOf(to), start = starts[to], end = [silver, gold, gold + (gold - silver)][third]
  el('metalScale').style.setProperty('--at', (third + Math.min(.94, Math.max(.06, (score - start) / (end - start)))) / 3 * 100 + '%')
  el('metalScale').innerHTML = metals.map(metal => `<span class="metal ${metal}"${metal === to ? ' aria-current="true"' : ''}><b>${metalNames[metal]}</b><small>${metal === 'bronze' ? `below ${silver}` : `from ${starts[metal]}`}</small></span>`).join('')
  fillAdvice('metalAdvice', advice)
  el('metalChange').showModal()
}
el('metalChange').addEventListener('click', event => { if (event.target === el('metalChange') || event.target.closest('button')) el('metalChange').close() })

// ---------- the small message ----------
// People are compared only with their own past, and the text names what they did.
const messages = {
  level: (level, days, xpLeft) => ({ icon: '⭐', title: 'Level ' + level, text: `${number(days)} complete days brought you here. ${number(xpLeft)} XP to the next level.` }),
  record: (name, value, more, unit, date) => ({ icon: '🏅', title: 'New record · ' + name, text: `${(unit === ' min' ? number : oneDecimal)(value)}${unit} on ${date}, ${(unit === ' min' ? number : oneDecimal)(more)}${unit === '%' ? ' percentage points' : unit} more than your best so far.` }),
  // before: the best streak until now, or 0 when this one is the same streak that keeps growing
  streak: (name, icon, days, before) => ({ icon, title: 'Record streak · ' + name, text: `${number(days)} days in a row. ` + (before ? `Your best before was ${number(before)}. You came back and went further.` : 'Showing up every day is what built it.') }),
  period: (one, many, count) => ({ icon: '📅', title: `Full ${one} logged`, text: `${number(count)} ${count === 1 ? one : many} completed, one day at a time.` }),
  badge: ({ name, icon, level, target, description, weekly }) => ({ icon, title: `${name} · Level ${number(level)}`, text: `You reached ${weekly === 'run' || weekly === 'once' ? '' : weekly ? 'the weekly target of ' : 'another '}${number(target)} ${description}.` }),
  week: (before, now) => ({ icon: '📈', title: 'Better than last week', text: `Your average rating went from ${oneDecimal(before)}% to ${oneDecimal(now)}%. What helped? Keep that for next week.` })
}
let timer = null
function showItems(items) {
  const shown = items.slice(0, 3), rest = items.slice(3)
  if (rest.length) shown.push({ icon: '✨', title: `And ${rest.length} more`, text: rest.map(item => item.title).join(', ') })
  el('celebrationList').innerHTML = shown.map(({ icon, title, text }) => `<li><span aria-hidden="true">${icon}</span><div><b>${escapeText(title)}</b><small>${escapeText(text)}</small></div></li>`).join('')
  el('celebration').hidden = false
  hideLater()
}
function hideLater() {
  clearTimeout(timer)
  timer = setTimeout(() => { el('celebration').hidden = true }, 6000 + 3000 * el('celebrationList').children.length)
}
el('closeCelebration').addEventListener('click', () => { clearTimeout(timer); el('celebration').hidden = true })
// It stays for as long as someone points at it or has the focus in it.
for (const type of ['pointerenter', 'focusin']) el('celebration').addEventListener(type, () => clearTimeout(timer))
for (const type of ['pointerleave', 'focusout']) el('celebration').addEventListener(type, hideLater)

return { messages, badgeIcons, showDay, showRank, showMetal, showItems }
})()
