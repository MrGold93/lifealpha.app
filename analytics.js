// Google Analytics on the public pages: how many people visit, and which of these pages they read.
// Nothing is loaded from Google before the visitor accepts, and only lifealpha.app counts, never staging or a test.
// The app and Admin do not load this file, so that nothing a person logs is ever on a page with Google's script.
window.lifeAnalytics = (() => {
'use strict'
const ID = 'G-M3ES4DDP9Z', KEY = 'lifealpha-analytics'   // the saved answer: yes or no
const counts = ['lifealpha.app', 'www.lifealpha.app'].includes(location.hostname)
let answer = null, loaded = false
try { answer = localStorage.getItem(KEY) } catch { /* storage is off: the question comes again on the next page */ }

// Page addresses go out without what follows them, except where a campaign link came from.
function plain(address) {
  if (!address) return ''
  const url = new URL(address), kept = new URLSearchParams([...url.searchParams].filter(([name]) => name.startsWith('utm_')))
  return url.origin + url.pathname + (kept.size ? '?' + kept : '')
}
function load() {
  window[`ga-disable-${ID}`] = false
  if (loaded || !counts) return
  loaded = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function () { window.dataLayer.push(arguments) }
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
  gtag('set', { page_location: plain(location.href), page_referrer: plain(document.referrer), allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: 'none' })
  gtag('js', new Date())
  // Google notes where a form leads, which without an address of its own is the whole address of the page.
  for (const form of document.forms) if (!form.hasAttribute('action')) form.setAttribute('action', location.pathname)
  const script = document.createElement('script')
  script.async = true; script.src = 'https://www.googletagmanager.com/gtm.js?id=' + ID
  document.head.append(script)
}
function stop() {
  window[`ga-disable-${ID}`] = true
  if (loaded) gtag('consent', 'update', { analytics_storage: 'denied' })
  for (const name of document.cookie.split('; ').map(cookie => cookie.split('=')[0])) {
    if (/^_ga(_|$)/.test(name)) for (const domain of ['', '; domain=lifealpha.app']) document.cookie = `${name}=; max-age=0; path=/${domain}`
  }
}
function choose(next) {
  answer = next
  try { localStorage.setItem(KEY, next) } catch { /* holds for this page */ }
  if (next === 'yes') load(); else stop()
  document.getElementById('analyticsBar')?.remove(); show()
}
// What visitors do with the public pages: only the name of it and which calculator or file, never a number they typed.
function count(name, details = {}) { if (loaded && answer === 'yes') gtag('event', name, details) }
const used = new Set()
function use(calculator) { if (loaded && answer === 'yes' && !used.has(calculator)) { used.add(calculator); count('use_calculator', { calculator }) } }   // once on a page
document.addEventListener('input', event => { const form = event.target.closest?.('form[id$=Form]'); if (form && document.getElementById(form.id.replace(/Form$/, 'Result'))) use(form.id.slice(0, -4)) })
// The assessment is finished when someone put in numbers of their own and stayed with the result for five seconds.
let reading = 0, finished = false
document.addEventListener('input', event => { if (event.target.closest?.('#assessmentForm') && !finished) { clearTimeout(reading); reading = setTimeout(() => { if (loaded && answer === 'yes') { finished = true; count('complete_assessment') } }, 5000) } })
document.addEventListener('click', event => {
  const at = selector => event.target.closest?.(selector), file = at('a[download]')
  if (at('#daySlots button')) use('day')
  if (at('.start-goal')) count('choose_first_goal')
  if (at('a[href$="#signup"],a[href="/signup"],a[data-tab=signup]')) count('start_signup')
  if (at('a[href="/demo"]')) count('open_demo')
  if (file) count('download_template', { template: file.getAttribute('href').split('/').pop() })
})
const buttons = '<button type="button" data-analytics="no">Decline</button><button type="button" data-analytics="yes">Accept</button>'
function show() {
  for (const button of document.querySelectorAll('#analyticsChoice [data-analytics]')) button.setAttribute('aria-pressed', button.dataset.analytics === answer)
}
function ask() {
  const bar = document.createElement('section')
  bar.id = 'analyticsBar'; bar.setAttribute('aria-label', 'Visitor statistics')
  bar.innerHTML = `<p><span>May LifeAlpha count your visit with Google Analytics? It uses cookies. What you log is never included.</span> <a href="/privacy#statistics">More about this</a></p><div>${buttons}</div>`
  document.body.append(bar)
}
const style = document.createElement('style')
style.textContent = `#analyticsBar{position:fixed;z-index:40;left:16px;right:16px;bottom:16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 20px;max-width:760px;margin-inline:auto;padding:14px 18px;border:1px solid #dce4da;border-radius:16px;background:#fff;color:#172820;box-shadow:0 12px 34px #12271f33;font-size:14px;line-height:1.45}
#analyticsBar p{flex:1 1 300px;margin:0}#analyticsBar a{color:#24664e}#analyticsBar div{display:flex;flex:0 1 auto;gap:8px}
[data-analytics]{flex:1;min-width:104px;min-height:42px;padding:8px 18px;border:1px solid #215c46;border-radius:10px;background:#fff;color:#215c46;font:inherit;font-weight:600;cursor:pointer}[data-analytics]:hover{background:#eef5ee}[data-analytics]:focus-visible{outline:3px solid #218d65;outline-offset:2px}
#analyticsChoice{display:flex;gap:8px;max-width:260px}#analyticsChoice [aria-pressed=true]{background:#215c46;color:#fff}
body:has(#analyticsBar){padding-bottom:110px}body:has(#envBanner) #analyticsBar{bottom:56px}
@media(max-width:520px){body:has(#analyticsBar){padding-bottom:180px}#analyticsBar{left:10px;right:10px;bottom:10px;padding:12px 14px}#analyticsBar div{flex:1 1 100%}}`
document.head.append(style)
document.addEventListener('click', event => { const button = event.target.closest('[data-analytics]'); if (button) choose(button.dataset.analytics) })
function start() {
  const place = document.getElementById('analyticsChoice'); if (place) place.innerHTML = buttons
  show()
  if (answer === 'yes') load(); else if (answer !== 'no') ask()
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start()
return { plain, count }
})()
