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
// From the advice straight to a goal: the wish of the first week that fits an area. It is kept in this browser tab only.
// Too much work has no goal of its own: the way out is time with others.
const goals = { Sleep: 'Sleep enough', Movement: 'Move every day', Work: 'Time with family', People: 'Time with family', Learning: 'Learn something', Screens: 'Fewer screens' }
const startButton = area => `<a class="btn primary start-goal" href="/signup" data-goal="${goals[area]}">Make it my first goal: ${goals[area]}</a>`
document.addEventListener('click', event => {
  const goal = event.target.closest?.('[data-goal]')?.dataset.goal
  if (goal) try { sessionStorage.setItem('lifealpha-first-goal', goal) } catch { /* without storage the first week asks */ }
})
const tools = {
  // 1. The time assessment: how close a usual week is to six plain marks, and the one to start with.
  assessment(v) {
    // Time with others or on a screen can happen during something else. Sleep, work and sport can't.
    const needed = 7 * v.sleep + v.work + v.sport / 60
    if (needed > 168) return `<strong>More than a week has</strong><p>Sleep, work and sport alone take ${one(needed)} of 168 hours. Check these three numbers.</p>`
    if (v.screens + v.sleep > 24) return '<strong>More than a day has</strong><p>Sleep and screens add up to more than 24 hours a day.</p>'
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
      (lowest.score === 100 ? '<p>All six areas are where they should be. Keep the week as it is.</p>' : `<p><b>Start here: ${lowest.name}.</b> ${lowest.tip}</p>${startButton(lowest.name)}`)
  },
  // 2. The 168 hours of a week.
  week(v) {
    const parts = [['Sleep', 7 * v.sleep], ['Work', v.work], ['Way to work', v.commute], ['Household and errands', v.home], ['Family and friends', v.people], ['Screens', 7 * v.screens], ['Sport', v.sport]], used = parts.reduce((sum, [, h]) => sum + h, 0), left = 168 - used
    if (left < 0) return `<strong>${one(-left)} hours too many</strong><p>A week has 168 hours. Something in this list takes less time than it feels, or happens at the same time as something else.</p>`
    return `<strong>${one(left)} hours left</strong>${split([...parts, ['Left', left]], 168)}<p>That is ${one(left / 7)} hours a day. Your screens take ${one(7 * v.screens)} hours a week.</p>`
  },
  // 3. What screen time costs: every square is one day of the year.
  screens(v) {
    // Nobody can win back more than they use.
    const cut = Math.min(v.less, 60 * v.hours), year = v.hours * 365, less = cut / 60 * 365, days = Math.round(year / 24), won = Math.min(days, Math.round(less / 24))
    return `<strong>${whole(days)} full days a year</strong><div class="year" role="img" aria-label="${whole(days)} of 365 days">${Array.from({ length: 365 }, (_, i) => `<i${i < won ? ' class="won"' : i < days ? ' class="on"' : ''}></i>`).join('')}</div>
      <div class="facts"><div><b>${whole(year)} hours a year</b><span>on screens</span></div><div class="won"><b>${whole(less)} hours back</b><span>with ${whole(cut)} minutes less a day</span></div><div class="won"><b>${whole(less / v.book)} books</b><span>in that time</span></div></div>${cut < v.less ? '<p>You can’t save more time than you spend on screens, so this counts all of it.</p>' : ''}`
  },
  // 4. Learning hours: twelve months that grow towards the goal.
  learning(v) {
    const year = v.minutes / 60 * v.days * 52, most = Math.max(year, v.goal, 1), months = v.goal / year * 12
    return `<strong>${whole(year)} hours a year</strong><div class="months" aria-hidden="true"><u style="bottom:${100 * v.goal / most}%"></u>${Array.from({ length: 12 }, (_, i) => `<i${year * (i + 1) / 12 >= v.goal ? ' class="won"' : ''} style="height:${100 * year * (i + 1) / 12 / most}%"></i>`).join('')}</div>
      <div class="facts"><div class="won"><b>${year ? months < 24 ? one(months) + ' months' : one(v.goal / year) + ' years' : '–'}</b><span>to ${whole(v.goal)} hours</span></div><div><b>+${whole(10 / 60 * v.days * 52)} hours a year</b><span>with 10 more minutes a day</span></div></div>`
  },
  // 5. Focused time in a working day.
  focus(v) {
    if (v.meetings > v.hours) return '<strong>More than a working day has</strong><p>Meetings and messages take longer than the working day. Check these two numbers.</p>'
    const lost = v.breaks * v.back / 60, left = Math.max(0, v.hours - v.meetings - lost)
    return `<strong>${one(left)} hours of focus a day</strong>${split([['Focus', left], ['Meetings and messages', v.meetings], ['Finding your way back', Math.min(lost, Math.max(0, v.hours - v.meetings))]], Math.max(v.hours, v.meetings))}<p>Half as many interruptions would give you ${one(Math.max(0, v.hours - v.meetings - lost / 2) - left)} h a day, or ${one(5 * (Math.max(0, v.hours - v.meetings - lost / 2) - left))} h a week.</p>`
  },
  // 6. Work and life.
  balance(v) {
    const own = 168 - 7 * v.sleep - v.work - v.commute - v.duties, share = v.work + v.commute + v.duties
    if (own < 0) return '<strong>More than a week has</strong><p>These numbers add up to more than 168 hours.</p>'
    return `<strong>${one(own)} hours for yourself</strong>${split([['Work and the way there', v.work + v.commute], ['Duties at home', v.duties], ['For yourself and others', own]], share + own)}<p>For every hour of work and duties you have ${one(own / (share || 1))} hours of your own.${v.work >= 55 ? ' Weeks of 55 hours or more are linked with more strokes and heart disease.' : ''}</p>`
  },
  // 7. The time audit: what was guessed against what was counted, the biggest difference first.
  audit(v) {
    const gaps = [['Sleep', 'sleep'], ['Work', 'work'], ['Family and friends', 'people'], ['Learning', 'learning'], ['Screens', 'screens']].map(([name, key]) => ({ name, guess: v[key + 'Guess'], real: v[key + 'Real'], gap: v[key + 'Real'] - v[key + 'Guess'] })).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    const top = gaps[0], total = key => gaps.reduce((sum, g) => sum + g[key], 0), most = Math.max(...gaps.map(g => Math.max(g.guess, g.real)), 1)
    if (Math.max(total('guess'), total('real')) > 168) return '<strong>More than a week has</strong><p>These numbers add up to more than 168 hours.</p>'
    return `<strong>${top.gap ? `${top.name}: ${one(Math.abs(top.gap))} hours ${top.gap > 0 ? 'more' : 'less'} than you thought` : 'Your guess was right'}</strong><div class="gaps">${gaps.map(g => `<div><span>${g.name}</span><u><i style="width:${100 * g.guess / most}%"></i><i class="real" style="width:${100 * g.real / most}%"></i></u><b>${g.gap > 0 ? '+' : g.gap < 0 ? '−' : ''}${one(Math.abs(g.gap))} h</b></div>`).join('')}</div>
      <div class="keys"><span style="--c:#9fb0a6">Your guess</span><span style="--c:#7fd3a0">Counted</span></div><p>${one(168 - total('real'))} hours of the week are not in this list.</p>`
  }
}
const split = (parts, total) => `<div class="split" aria-hidden="true">${parts.map(([, h], i) => `<i style="width:${100 * h / (total || 1)}%;background:${colours[i]}"></i>`).join('')}</div><div class="keys">${parts.map(([name, h], i) => `<span style="--c:${colours[i]}">${name} <b>${one(h)} h</b></span>`).join('')}</div>`
for (const [name, work] of Object.entries(tools)) {
  const form = el(name + 'Form'); if (!form) continue
  const show = () => { const v = numbers(form); el(name + 'Result').innerHTML = v ? work(v) : '<p>Fill in every field with a possible number.</p>' }
  form.addEventListener('input', show); form.addEventListener('submit', event => event.preventDefault()); show()
}
// 8. One day in half hours, painted like in the app. It stays on this page.
if (el('daySlots')) {
  const kinds = ['Sleep', 'Work', 'Household', 'Family and friends', 'Learning', 'Sport', 'Screens'], day = Array.from({ length: 48 }, (_, i) => i < 14 ? 0 : null)
  let paint = 1, wipe = false
  const time = i => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`
  el('dayPaints').innerHTML = kinds.map((name, k) => `<button type="button" value="${k}" style="--c:${colours[k]}">${name}</button>`).join('')
  el('daySlots').innerHTML = [0, 12, 24, 36].map(from => `<span aria-hidden="true">${time(from)}</span>${day.slice(from, from + 12).map((_, i) => `<button type="button" value="${from + i}"></button>`).join('')}`).join('')
  const slots = [...el('daySlots').querySelectorAll('button')]
  const show = () => {
    for (const b of el('dayPaints').children) b.setAttribute('aria-pressed', Number(b.value) === paint)
    slots.forEach((b, i) => { b.style.background = day[i] === null ? '' : colours[day[i]]; b.setAttribute('aria-label', `${time(i)} · ${day[i] === null ? 'Empty' : kinds[day[i]]}`) })
    const parts = kinds.map((name, k) => [name, day.filter(d => d === k).length / 2]), full = parts.reduce((sum, [, h]) => sum + h, 0)
    el('dayResult').innerHTML = `<strong>${one(full)} of 24 hours logged</strong><div class="split" aria-hidden="true">${parts.map(([, h], k) => `<i style="width:${100 * h / 24}%;background:${colours[k]}"></i>`).join('')}</div><div class="keys">${parts.map(([name, h], k) => h ? `<span style="--c:${colours[k]}">${name} <b>${one(h)} h</b></span>` : '').join('')}</div><p>${full === 24 ? 'A full day. In LifeAlpha it would get its rating now.' : 'Tap or drag over the half hours. Tap again to empty one.'}</p>`
  }
  const put = i => { day[i] = wipe ? null : paint; show() }
  el('dayPaints').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { paint = Number(b.value); show() } })
  let dragging = false
  el('daySlots').addEventListener('pointerdown', event => { const b = event.target.closest('button'); if (!b) return; b.releasePointerCapture?.(event.pointerId); dragging = true; wipe = day[b.value] === paint; put(Number(b.value)) })
  el('daySlots').addEventListener('pointermove', event => { if (!dragging) return; const b = document.elementFromPoint(event.clientX, event.clientY)?.closest('#daySlots button'); if (b) put(Number(b.value)) })
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => { dragging = false })
  // With the keyboard there is no pointer: detail is 0.
  el('daySlots').addEventListener('click', event => { const b = event.target.closest('button'); if (b && !event.detail) { wipe = day[b.value] === paint; put(Number(b.value)) } })
  show()
}
// Sharing sends the address of the calculator, never the numbers in it.
el('shareTool')?.addEventListener('click', async () => {
  const url = document.querySelector('link[rel=canonical]').href + '?utm_source=share&utm_medium=calculator', said = text => { el('shareSaid').textContent = text }
  try {
    if (navigator.share) await navigator.share({ title: document.title, text: document.querySelector('.lead').textContent, url })
    else { await navigator.clipboard.writeText(url); said('Link copied') }
    window.lifeAnalytics?.count('share', { calculator: location.pathname.split('/').pop().replace('.html', '') })
  } catch (error) { if (error.name !== 'AbortError') said(url) }   // closing the share window is no mistake
})
})()
