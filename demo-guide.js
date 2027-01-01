// The guide of the demo: five short steps, each done in the app itself. A step ends when the visitor does it, or with Next.
// app.html loads it only when it opens. It keeps nothing, except in this tab that it was closed.
// Its look: a small card, and a ring around what the step is about.
const look = document.createElement('style')
look.textContent = `.demo-guide{position:fixed;z-index:25;left:234px;bottom:20px;box-sizing:border-box;width:330px;padding:14px 16px;border:2px solid #e0b43c;border-radius:16px;background:var(--card);color:var(--ink);box-shadow:0 14px 40px #0007}body:has(#envBanner) .demo-guide{bottom:56px}
.demo-guide b{display:block;margin:6px 0 2px;font-size:17px}.demo-guide p{font-size:14px}.demo-guide .buttons{margin-top:12px}.guide-top{display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-weight:600}.guide-top span{display:flex;gap:5px}.guide-top i{width:18px;height:5px;border-radius:5px;background:var(--line)}.guide-top .on{background:#e0b43c}
.guide-here{outline:3px solid #e0b43c!important;outline-offset:3px;border-radius:12px;animation:guide-here 1.4s ease-in-out infinite;scroll-margin-top:64px}@keyframes guide-here{50%{outline-color:#e0b43c55;outline-offset:6px}}.phone-bar .guide-here,#layoutNav .guide-here{outline-offset:-3px}.phone-bar .guide-here,#layoutNav .guide-here{animation-name:guide-near}@keyframes guide-near{50%{outline-color:#e0b43c55}}
@media(max-width:740px){.demo-guide{left:12px;right:12px;width:auto;bottom:calc(70px + env(safe-area-inset-bottom))}body:has(#envBanner) .demo-guide{bottom:120px}.demo-guide.up{bottom:auto!important;top:12px}.demo-guide .btn{min-height:40px}body.guided .ledger-chat{display:none}}
@media print{.demo-guide{display:none}}`
document.head.append(look)
const LOG = '#phoneBar .phone-log, .side-log', INSIGHTS = '#phoneBar a[data-page=insights], #layoutNav a[data-page=insights]', DASHBOARD = '#phoneBar a[data-page=breakdown], #layoutNav a[data-page=breakdown]'
const shown = selector => [...document.querySelectorAll(selector)].find(node => node.getClientRects().length)
const at = page => (window.lifeRoutes.page() || 'breakdown') === page
// A phone picks a time with a tap and then asks for the activity with a button.
const picked = () => shown('#chooseActivity')
const openTime = () => shown('.slot.next-open[data-filled=false]') ?? shown('.slot[data-filled=false]')

// title, text and target (what to press or look at) can depend on what is on the screen. page: where the target is; elsewhere the link to it is marked.
const steps = [
  { page: 'breakdown', link: DASHBOARD, title: 'Say hello', text: 'This character grows with every day you log. Press it and it salutes.', target: () => shown('#pgProfile .trading-card') },
  { title: 'Log some time', text: 'Press Log time. It opens today where the log ends.', target: () => shown(LOG) },
  { page: 'entry', link: LOG, title: 'What did you do?', text: () => picked() ? 'Now press Choose activity.' : 'Choose an open half hour, then an activity.', target: () => picked() ?? openTime() },
  { title: () => logged ? 'Logged!' : 'See what it says', text: 'A full day gets a rating. Now open Insights and see what 300 days say.', target: () => shown(INSIGHTS) },
  { page: 'insights', link: INSIGHTS, title: 'This is what you get', text: 'The best step for today, worked out from the log.', target: () => shown('#dayBefore, #drivers') }
]
const value = part => typeof part === 'function' ? part() : part
let step = 0, logged = false, box = null, timer = 0, marked = null, before = null, waiting = 0, settled = 0

function mark(node) {
  const moved = node && node !== marked
  if (node !== marked) marked?.classList.remove('guide-here')
  marked = node ?? null
  marked?.classList.add('guide-here')
  if (!node || node.closest('.phone-bar, .sidebar, .entry-picked')) return
  // A page that just opened still grows and goes to its top: for two seconds the part is brought back into view.
  if (moved) settled = Date.now() + 2000
  const { top } = node.getBoundingClientRect(), tall = node.offsetHeight > innerHeight / 2
  // A tall part starts near the top, so that its beginning is in view above the guide.
  if (moved || Date.now() < settled && (top < 0 || top > innerHeight * .6)) node.scrollIntoView({ block: tall ? 'start' : 'center', behavior: 'instant' })
}
const write = (node, text) => { if (node.dataset.text !== text) { node.dataset.text = text; node.textContent = text } }
function draw() {
  const now = steps[step], last = !now
  box.classList.toggle('up', !!picked())   // the button at the bottom of a phone stays free
  write(box.querySelector('small'), last ? 'Done' : `Step ${step + 1} of ${steps.length}`)
  write(box.querySelector('b'), last ? 'Your turn' : value(now.title))
  write(box.querySelector('p'), last ? 'Now do the same with your own days.' : value(now.text))
  box.querySelectorAll('i').forEach((dot, i) => dot.classList.toggle('on', i < step || i === step))
  box.querySelector('.guide-next').hidden = box.querySelector('.guide-skip').hidden = last
  box.querySelector('.guide-own').hidden = box.querySelector('.guide-stay').hidden = !last
  mark(last ? null : now.page && !at(now.page) ? shown(now.link) : now.target())
}
function go(next) {
  clearTimeout(waiting); waiting = 0
  step = next; before = null
  document.getElementById('guideHint')?.remove()
  if (step === 2) document.getElementById('activityRange').insertAdjacentHTML('afterend', '<p id="guideHint" class="small">Choose what you did, for example Sport.</p>')
  draw()
}
// The day on the page, to notice when something was logged in it.
const day = () => ({ date: document.getElementById('entryDate').value, slots: [...document.querySelectorAll('.slot')].map(slot => slot.title).join() })
function watch() {
  if (step === 1 && at('entry')) go(2)
  else if (step === 3 && at('insights')) go(4)
  else if (step === 2 && at('entry')) {
    const now = day()
    if (before?.date === now.date && before.slots !== now.slots) { logged = true; go(3) } else before = now
  }
  draw()
}
function pressed(event) {
  // Someone quick logs before the first look at the day: the press itself comes before the change.
  if (step === 2 && !before && at('entry')) before = day()
  // The salute is worth seeing before the next step moves the page.
  if (step === 0 && !waiting && event.target.closest?.('#pgExplorer')) waiting = setTimeout(() => go(1), 1500)
}
function next() {
  const to = step + 1   // opening a page can already move the guide on
  if (step === 1) shown(LOG)?.click()
  if (step === 3) window.lifeRoutes.go('insights')
  go(to)
}
function stop() {
  clearInterval(timer); clearTimeout(waiting); waiting = 0
  removeEventListener('routechange', watch); document.removeEventListener('click', pressed, true)
  mark(null); document.getElementById('guideHint')?.remove(); box?.remove(); box = null
  document.body.classList.remove('guided'); document.getElementById('demoGuide').hidden = false
  try { sessionStorage.setItem('lifealpha-demo-guide', 'closed') } catch { /* storage is off */ }
}
export function start() {
  if (box) return
  box = document.createElement('section')
  box.className = 'demo-guide'; box.id = 'demoGuideBox'; box.setAttribute('aria-label', 'Guide to the demo')
  box.innerHTML = `<div class="guide-top"><small></small><span aria-hidden="true">${steps.map(() => '<i></i>').join('')}</span></div>
    <div role="status"><b></b><p></p></div>
    <div class="buttons"><button type="button" class="btn primary guide-next">Next</button><button type="button" class="btn quiet guide-skip">Skip the guide</button><a class="btn primary entry-link guide-own" href="/signup">Create your free account</a><button type="button" class="btn guide-stay">Keep looking around</button></div>`
  box.querySelector('.guide-next').onclick = next
  box.querySelector('.guide-skip').onclick = box.querySelector('.guide-stay').onclick = stop
  document.body.append(box); document.body.classList.add('guided'); document.getElementById('demoGuide').hidden = true
  addEventListener('routechange', watch); document.addEventListener('click', pressed, true)
  logged = false; go(0)
  timer = setInterval(watch, 250)   // the pages are drawn anew after every change
}
