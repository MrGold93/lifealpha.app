// Every pop-up that celebrates something, or tells about a changed rank. The app shows them, and Admin shows their samples,
// so a change here reaches both. The styles are in celebrations.css, and the ranks in ranks.js.
window.lifeCelebrations = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="loggingReward" class="logging-reward" aria-labelledby="loggingRewardTitle" aria-describedby="loggingRewardDetails">
  <div class="dialog-inner"><div class="reward-mark" aria-hidden="true">✓</div><h2 id="loggingRewardTitle">Day fully logged</h2><p id="loggingRewardDetails"></p><p><span class="reward-xp" id="loggingRewardXp"></span></p><p id="loggingRewardSummary"></p><button class="btn primary" type="button" id="closeLoggingReward">Continue</button> <a class="btn entry-link" href="#level">See progress</a><p class="small">Click anywhere or press Esc to dismiss.</p></div>
</dialog>
<dialog id="rankChange" aria-labelledby="rankChangeTitle" aria-describedby="rankChangeDetails"><div class="dialog-inner"><h2 id="rankChangeTitle"></h2><div id="rankChangeBadges"></div><div class="rank-text"><p><b id="rankChangeName"></b></p><p id="rankChangeDetails"></p><div id="rankAdvice" hidden><h3>3 things to work on</h3><ul></ul></div></div><button class="btn primary" type="button">Continue</button></div></dialog>
<div id="celebration" role="status" hidden><ul id="celebrationList"></ul><button type="button" id="closeCelebration" aria-label="Close">×</button></div>`)
const el = id => document.getElementById(id)
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const oneDecimal = n => n.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const escapeText = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const badgeIcons = ['🥉','🥈','🥇','💎','🏆','🌅','🎯','🏃','👪','🌙','📖','🎓','🛠️','🚀','📚','⚖️','🛡️','🌤️','💡','🧭']

// ---------- a fully logged day ----------
function showDay({ date, run, xp, rating, productive, sleep, level, xpLeft, daysLeft }) {
  el('loggingRewardDetails').textContent = `${date} · 48/48 slots. ${run}.`
  el('loggingRewardXp').textContent = `+${xp} XP`
  el('loggingRewardSummary').textContent = `Rating ${rating} · ${productive} h productive · ${sleep} h sleep. Level ${level}, ${xpLeft.toLocaleString('en-GB')} XP${daysLeft ? ` and ${daysLeft} days` : ''} to the next.`
  el('loggingReward').showModal()
}
el('loggingReward').addEventListener('click', () => el('loggingReward').close())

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
  el('rankAdvice').hidden = !advice.length
  el('rankAdvice').querySelector('ul').innerHTML = advice.map(([name, text, points]) => `<li><span><b>${escapeText(name)}</b><small>${escapeText(text)}</small></span><strong>${points}<small>rating</small></strong></li>`).join('')
  el('rankChange').showModal()
}
el('rankChange').addEventListener('click', event => { if (event.target === el('rankChange') || event.target.closest('button')) el('rankChange').close() })

// ---------- the small message ----------
// People are compared only with their own past, and the text names what they did.
const messages = {
  level: (level, days, xpLeft) => ({ icon: '⭐', title: 'Level ' + level, text: `${number(days)} complete days brought you here. ${number(xpLeft)} XP to the next level.` }),
  record: (name, value, more, unit, date) => ({ icon: '🏅', title: 'New record · ' + name, text: `${(unit === ' min' ? number : oneDecimal)(value)}${unit} on ${date}, ${(unit === ' min' ? number : oneDecimal)(more)}${unit === '%' ? ' percentage points' : unit} more than your best so far.` }),
  // before: the best streak until now, or 0 when this one is the same streak that keeps growing
  streak: (name, icon, days, before) => ({ icon, title: 'Record streak · ' + name, text: `${number(days)} days in a row. ` + (before ? `Your best before was ${number(before)}. You came back and went further.` : 'Showing up every day is what built it.') }),
  period: (one, many, count) => ({ icon: '📅', title: `Full ${one} logged`, text: `${number(count)} ${count === 1 ? one : many} completed, one day at a time.` }),
  badge: ({ name, icon, level, target, description, weekly }) => ({ icon, title: `${name} · Level ${number(level)}`, text: `You reached ${weekly ? 'the weekly target of ' : 'another '}${number(target)} ${description}.` }),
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

return { messages, badgeIcons, showDay, showRank, showItems }
})()
