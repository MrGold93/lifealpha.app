// The free tools. Everything is worked out in the browser: nothing that is typed here is sent or stored.
(() => {
'use strict'
const el = id => document.getElementById(id)
const one = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 }), whole = n => Math.round(n).toLocaleString('en-GB')
const colours = ['#6fa3ea', '#4fc38a', '#3cb8be', '#e2a94c', '#b893e6', '#ef8f7a', '#9fb0a6', '#d7d06b']
// The numbers of a form, or null while one is missing or impossible.
function numbers(form) {
  const values = {}
  for (const input of form.querySelectorAll('input')) { const n = input.valueAsNumber; if (!Number.isFinite(n) || n < Number(input.min) || n > Number(input.max)) return null; values[input.name] = n }
  return values
}
const tools = {
  // 1. The time assessment: how close a usual week is to six plain marks, and the one to start with.
  assessment(v) {
    const marks = [
      ['Sleep', v.sleep / 7, 'Go to bed half an hour earlier for one week.'],
      ['Movement', v.sport / 150, 'Put two walks of 30 minutes in your calendar.'],
      ['Work', v.work <= 45 ? 1 : 1 - (v.work - 45) / 25, 'Choose one evening a week that ends without work.'],
      ['People', v.people / 10, 'Plan one evening with someone you care about.'],
      ['Learning', v.learning / 3, 'Read or learn for 20 minutes before you open your phone.'],
      ['Screens', v.screens <= 2 ? 1 : 1 - (v.screens - 2) / 4, 'Leave the phone in another room for the first hour of the evening.']
    ].map(([name, share, tip]) => ({ name, tip, score: Math.round(100 * Math.max(0, Math.min(1, share))) }))
    const lowest = marks.reduce((a, b) => b.score < a.score ? b : a), total = marks.reduce((sum, m) => sum + m.score, 0) / marks.length
    return `<strong>${whole(total)} of 100</strong><div class="bars">${marks.map(m => `<div${m.score < 60 ? ' class="low"' : ''}><span>${m.name}</span><u><i style="width:${m.score}%"></i></u><b>${m.score}</b></div>`).join('')}</div>` +
      (lowest.score === 100 ? '<p>Every area is where it should be. Keep the week as it is.</p>' : `<p><b>Start with ${lowest.name.toLowerCase()}.</b> ${lowest.tip}</p>`)
  },
  // 2. The 168 hours of a week.
  week(v) {
    const parts = [['Sleep', 7 * v.sleep], ['Work', v.work], ['Way to work', v.commute], ['Household and errands', v.home], ['Family and friends', v.people], ['Screens', 7 * v.screens], ['Sport', v.sport]], used = parts.reduce((sum, [, h]) => sum + h, 0), left = 168 - used
    if (left < 0) return `<strong>${one(-left)} hours too many</strong><p>A week has 168 hours. Something in this list takes less time than it feels, or happens at the same time as something else.</p>`
    return `<strong>${one(left)} hours left</strong>${split([...parts, ['Left', left]], 168)}<p>That is ${one(left / 7)} hours a day. Your screens take ${one(7 * v.screens)} hours a week.</p>`
  },
  // 3. What screen time costs.
  screens(v) {
    const year = v.hours * 365, less = v.less / 60 * 365
    return `<strong>${whole(year / 24)} full days a year</strong><p>That is ${whole(year)} hours, or ${one(year / 16)} days of being awake. In ten years it is ${one(year * 10 / 24 / 365)} years, day and night.</p><p><b>${whole(v.less)} minutes less a day</b> gives you ${whole(less)} hours a year. That is enough for ${whole(less / v.book)} books of ${one(v.book)} hours each.</p>`
  },
  // 4. Learning hours.
  learning(v) {
    const year = v.minutes / 60 * v.days * 52
    return `<strong>${whole(year)} hours a year</strong><p>${year ? `You reach ${whole(v.goal)} hours in ${v.goal / year * 12 < 24 ? one(v.goal / year * 12) + ' months' : one(v.goal / year) + ' years'}.` : 'Every start counts.'} Ten more minutes on the same days would add ${whole(v.days * 52 / 6)} hours a year.</p>`
  },
  // 5. Focused time in a working day.
  focus(v) {
    const lost = v.breaks * v.back / 60, left = Math.max(0, v.hours - v.meetings - lost)
    return `<strong>${one(left)} hours of focus a day</strong>${split([['Focus', left], ['Meetings and messages', v.meetings], ['Finding your way back', Math.min(lost, Math.max(0, v.hours - v.meetings))]], Math.max(v.hours, v.meetings))}<p>Half as many interruptions would give you ${one(Math.max(0, v.hours - v.meetings - lost / 2) - left)} h a day, or ${one(5 * (Math.max(0, v.hours - v.meetings - lost / 2) - left))} h a week.</p>`
  },
  // 6. Work and life.
  balance(v) {
    const own = 168 - 7 * v.sleep - v.work - v.commute - v.duties, share = v.work + v.commute + v.duties
    if (own < 0) return '<strong>More than a week has</strong><p>These numbers add up to more than 168 hours.</p>'
    return `<strong>${one(own)} hours for yourself</strong>${split([['Work and the way there', v.work + v.commute], ['Duties at home', v.duties], ['For yourself and others', own]], share + own)}<p>For every hour of work and duties you have ${one(own / (share || 1))} hours of your own.${v.work >= 55 ? ' Weeks of 55 hours or more are linked with more strokes and heart disease.' : ''}</p>`
  }
}
const split = (parts, total) => `<div class="split" aria-hidden="true">${parts.map(([, h], i) => `<i style="width:${100 * h / (total || 1)}%;background:${colours[i]}"></i>`).join('')}</div><div class="keys">${parts.map(([name, h], i) => `<span style="--c:${colours[i]}">${name} ${one(h)} h</span>`).join('')}</div>`
for (const [name, work] of Object.entries(tools)) {
  const form = el(name + 'Form'); if (!form) continue
  const show = () => { const v = numbers(form); el(name + 'Result').innerHTML = v ? work(v) : '<p>Fill in every field with a possible number.</p>' }
  form.addEventListener('input', show); form.addEventListener('submit', event => event.preventDefault()); show()
}
})()
