// A reward the person promises themselves for a streak. Goals has the form, the Dashboard counts down to it.
// progress.js fetches this file and keeps the reward in settings.reward.
window.ownReward = function (progress) {
'use strict'
const { settings, save, escapeText, number, bar, refresh, today, shown, streakKey, runOf, rowOf, celebrate } = progress
const el = id => document.getElementById(id)
el('ownReward').innerHTML = `<form class="card" id="rewardForm" aria-labelledby="rewardTitle">
    <h2 id="rewardTitle">My reward</h2><p>Promise yourself something for a streak. The Dashboard counts down to it.</p>
    <div class="goal-fields"><label>I treat myself to<input id="rewardText" required maxlength="80" autocomplete="off" placeholder="For example, dinner at my favourite place"></label>
      <label>For this streak<select id="rewardStreak" required></select></label><label>Days in a row<select id="rewardDays" required></select></label></div>
    <div class="buttons"><button class="btn primary" type="submit">Save reward</button><button class="btn" type="button" id="dropReward">Remove</button><span class="small" id="rewardStatus" role="status"></span></div>
  </form>`
// The reward of one's own. Its streak can be any that exists, also one that is not shown any more.
const runOfKey = key => { const row = rowOf(key); return row ? runOf(row) : 0 }
function line() {
  const { reward } = settings, row = reward && rowOf(reward.streak)
  if (!reward || !row && reward.got === null) return ''
  const run = reward.got === null ? Math.min(reward.days, runOfKey(reward.streak)) : reward.days, left = reward.days - run
  return `<div class="my-reward${left ? '' : ' earned'}"><span aria-hidden="true">🎁</span><div><b translate="no">${escapeText(reward.text)}</b><small>${left ? `<span>${row[1]} <span>${escapeText(row[0])}</span></span> · <span>${number(run)} of ${number(reward.days)} days</span>` : 'You earned it. Enjoy it!'}</small>${bar(run / reward.days)}</div>${left ? `<span class="left">${number(left)} ${left === 1 ? 'day' : 'days'} left</span>` : '<a class="btn" href="#goals" data-spot="rewardForm">Next reward</a>'}</div>`
}
// Once it is reached it stays earned, also when the streak ends later.
function check() {
  const { reward } = settings
  if (!reward || reward.got !== null || runOfKey(reward.streak) < reward.days) return
  reward.got = today()
  save()
  celebrate({ icon: '🎁', title: 'Reward earned', text: `${number(reward.days)} days in a row. Now take what you promised yourself.` })
}
const rewardLengths = [7, 14, 21, 30, 60, 90, 180, 365]
function rewardDays(chosen) {
  const run = runOfKey(el('rewardStreak').value), days = rewardLengths.filter(n => n > run || n === chosen)
  if (!days.length) days.push((Math.floor(run / 365) + 1) * 365)
  el('rewardDays').innerHTML = days.map(n => `<option value="${n}"${n === chosen ? ' selected' : ''}>${n} days</option>`).join('')
}
function form() {
  if (el('rewardForm').contains(document.activeElement)) return
  refresh()
  const reward = settings.reward?.got === null ? settings.reward : null, rows = shown(), old = reward && rowOf(reward.streak)   // an earned one makes room for the next
  const choices = old && !rows.some(row => streakKey(row) === reward.streak) ? [...rows, old] : rows
  el('rewardText').value = reward?.text ?? ''
  el('rewardStreak').innerHTML = choices.map(row => `<option value="${escapeText(streakKey(row))}"${streakKey(row) === reward?.streak ? ' selected' : ''}>${row[1]} ${escapeText(row[0])}</option>`).join('')
  rewardDays(reward?.days)
  el('dropReward').hidden = !settings.reward
}
el('rewardStreak').addEventListener('change', () => rewardDays(Number(el('rewardDays').value)))
el('rewardForm').addEventListener('submit', event => {
  event.preventDefault()
  const text = el('rewardText').value.trim(), streak = el('rewardStreak').value, days = Number(el('rewardDays').value)
  if (!text || !streak || !days) { el('rewardStatus').textContent = 'Write down the reward and choose a streak.'; return }
  settings.reward = { text, streak, days, got: null }
  save()
  el('dropReward').hidden = false
  el('rewardStatus').textContent = 'Saved. The Dashboard counts down to it.'
})
el('dropReward').addEventListener('click', () => {
  settings.reward = null; save()
  el('rewardText').value = ''; el('dropReward').hidden = true; el('rewardStatus').textContent = ''; el('rewardText').focus()
})
return { line, check, form }
}
