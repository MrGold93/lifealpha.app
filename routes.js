// The addresses of the app. Every page and every part of one has an address of its own, such as /app/insights/patterns?period=1y,
// so that it can be reloaded, bookmarked, opened in a second window, and left and found again with Back and Forward.
// GitHub Pages only serves files: the small files in app/ (written by scripts/addresses.py) hand their address to app.html, and it is put back here.
// An address names a page and its filters. It never holds a name, a goal's wording or anything that was logged.
window.lifeRoutes = (() => {
'use strict'
// page of the app => address. The names on the left are those of the sections in app.html, and of the old addresses such as app.html#focus.
const PAGES = {
  breakdown: '/dashboard', entry: '/entry', insights: '/insights', ratings: '/insights/ratings', focus: '/discipline', goals: '/goals',
  catalogue: '/activities', resources: '/resources', profile: '/settings', connections: '/settings/connections'
}
// A part of a page. tab: of the Dashboard, part: of Insights, spot: what to bring into view
const PARTS = {
  '/progress/achievements': { page: 'breakdown', tab: 'achievements' },
  '/progress/year-in-review': { page: 'breakdown', tab: 'year' },
  '/insights/performance': { page: 'insights', part: 'goals' },
  '/insights/energy': { page: 'insights', part: 'energy' },
  '/insights/patterns': { page: 'insights', part: 'patterns' },
  '/insights/weekly-review': { page: 'insights', part: 'review' },
  '/insights/everything': { page: 'insights', part: 'all' },
  '/insights/recommendations': { page: 'insights', part: 'summary', spot: 'dayBefore' },
  '/insights/xp': { page: 'insights', part: 'goals', spot: 'xpDetail' },
  '/insights/correlations': { page: 'insights', part: 'patterns', spot: 'insightRatingDetail' },
  '/insights/trends': { page: 'insights', part: 'patterns', spot: 'insightTrend' },
  '/experiments': { page: 'goals', spot: 'experimentCard' },
  '/routines': { page: 'entry', spot: 'focusForm' },
  '/settings/account': { page: 'profile', spot: 'accountCard' },
  '/settings/data': { page: 'profile', spot: 'dataCard' }
}
const OTHER = { '/progress': '/progress/achievements', '/energy': '/insights/energy', '/profile': '/settings' }
// Sections of the Dashboard: a place on the page, so they stay behind the #.
const SECTIONS = ['level', 'today', 'streaks', 'goalBalance', 'challenges', 'weekReview', 'dailyRatingsCard', 'disciplineCard', 'ratingTrendCard', 'weekdayRatings']
const OLD = { trends: 'insights', behaviour: 'insights', progress: 'level' }
const KEPT = ['demo', 'chatWindow']   // these belong to the visit, not to the page
const views = new Map([...Object.entries(PAGES).map(([page, path]) => [path, { page }]), ...Object.entries(PARTS)])
// Elsewhere, such as in the preview, there are no such addresses: the app then uses the # alone.
const clean = !window.previewBuild && /^\/app(\.html|\/.*)?$/.test(location.pathname)

const write = params => [...params].map(([name, value]) => encodeURIComponent(name) + (value ? '=' + encodeURIComponent(value) : '')).join('&')
function address(path, params = new URLSearchParams(), hash = '') {
  const all = new URLSearchParams(), here = new URLSearchParams(location.search)
  for (const name of KEPT) if (here.has(name)) all.set(name, here.get(name))
  for (const [name, value] of params) all.set(name, value)
  return '/app' + path + (all.size ? '?' + write(all) : '') + hash
}
const named = hash => { const name = hash.replace(/^#/, ''); return OLD[name] ?? name }
// The address of a name as the app uses it: a page, or a section of the Dashboard.
const of = name => PAGES[name] ? [PAGES[name], ''] : SECTIONS.includes(name) ? [PAGES.breakdown, '#' + name] : null
// What an address means: an old one, one with a capital letter or with too much behind it still finds its page.
function known(path) {
  let at = '/' + path.toLowerCase().replace(/\.html$/, '').split('/').filter(Boolean).join('/')
  for (;;) {
    at = OTHER[at] ?? at
    if (views.has(at)) return at
    at = at.slice(0, at.lastIndexOf('/'))
    if (!at) return PAGES.breakdown
  }
}
const tell = how => dispatchEvent(new CustomEvent('routechange', { detail: how }))
const MINE = { life: true }   // marks the entries of the history that were written here
// Puts the clean address in place of whatever the browser shows.
function settle(path, params, hash) {
  const old = of(named(hash))
  if (old) { [path, hash] = old; params = new URLSearchParams([...params].filter(([name]) => KEPT.includes(name))) }
  else if (hash) hash = ''
  history.replaceState(MINE, '', address(known(path), params, hash))
}
const path = () => known(location.pathname.replace(/^\/app(\.html)?/, ''))

if (clean) {
  const to = new URLSearchParams(location.search).get('to')
  const first = new URL(/^\/(\w|\?|$)/.test(to ?? '') ? to : location.pathname.replace(/^\/app(\.html)?/, '/') + location.search, location.origin)
  const params = first.searchParams
  if (new URLSearchParams(location.search).has('demo')) params.set('demo', '')
  history.replaceState(null, '', location.pathname + (params.has('demo') ? '?demo' : '') + location.hash)
  settle(first.pathname, params, location.hash)
  // Every file of the app is at the root, whatever address shows.
  const base = document.createElement('base'); base.href = '/'; document.head.append(base)
  addEventListener('popstate', event => {
    if (event.state?.life) return tell('back')
    settle(path(), new URLSearchParams(location.search), location.hash)   // an old #address, typed or from a bookmark
    tell('link')
  })
  // Links in the app are written as #insights. Before one is used it gets its real address, so that it also works in a new window.
  for (const kind of ['pointerover', 'pointerdown', 'focusin', 'contextmenu']) addEventListener(kind, event => { const link = event.target.closest?.('a[href^="#"]'); if (link) prepare(link) }, true)
  addEventListener('click', event => {
    const link = event.target.closest?.('a[href]')
    if (!link || event.defaultPrevented) return
    prepare(link)
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank') return
    const place = link.getAttribute('href')
    if (link.dataset.page) { event.preventDefault(); go(link.dataset.page) }
    else if (/^#./.test(place)) {   // a place on this page, such as "Skip to dashboard"
      event.preventDefault()
      const node = document.getElementById(place.slice(1)); node?.scrollIntoView(); node?.focus({ preventScroll: true })
    }
  })
} else {
  addEventListener('hashchange', () => tell('link'))
  addEventListener('click', event => {   // the browser says nothing about a link to the page that is open
    const link = event.target.closest?.('a[href^="#"]')
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.getAttribute('href') !== location.hash) return
    event.preventDefault(); tell('same')
  })
}

function prepare(link) {
  const name = named(link.getAttribute('href')?.startsWith('#') ? link.getAttribute('href') : '')
  if (!of(name)) return
  link.dataset.page = name
  if (clean) link.setAttribute('href', address(of(name)[0], undefined, of(name)[1]))
}
function takeAsked() { const part = asked; asked = null; return part }
// Opens a page or a section of the Dashboard by its name, or a part of a page by its address, such as '/experiments'.
function go(name) {
  const part = PARTS[name]
  if (!clean) {
    asked = part ? { ...part, path: name, params: new URLSearchParams() } : null
    const next = '#' + (part?.page ?? name)
    if (location.hash === next) tell(part ? 'link' : 'same'); else location.hash = next
    return
  }
  const [to, hash] = part ? [name, ''] : of(name)
  if (to === path() && hash === location.hash && !part) return tell('same')
  history.pushState(MINE, '', address(to, undefined, hash))
  tell('link')
}
let shown = '', asked = null   // asked: the part of a page that was opened where there are no addresses
return {
  clean, go, prepare,
  // The address of a page with one of its tabs or parts open.
  path: (page, tab, part) => [...views].find(([, view]) => view.page === page && view.tab === tab && view.part === part && !view.spot)?.[0] ?? PAGES[page],
  // The name of the page that is open, or of the section of the Dashboard.
  page: () => !clean ? location.hash.slice(1) : path() === PAGES.breakdown && location.hash ? location.hash.slice(1) : views.get(path()).page,
  // The page, the part and the filters of the address. Without addresses of their own there is only the page, or once the part that was asked for.
  now: () => clean ? { ...views.get(path()), path: path(), params: new URLSearchParams(location.search) } : takeAsked(),
  // What the person looks at now, as an address. push: Back returns to what was there before.
  show(to, filters, push = false) {
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
    const next = address(to, params, clean && to === path() ? location.hash : '')
    if (next !== shown) { shown = next; dispatchEvent(new CustomEvent('addresschange', { detail: next })) }
    if (clean && next !== location.pathname + location.search + location.hash) history[push ? 'pushState' : 'replaceState'](MINE, '', next)
  },
  link: name => location.origin + '/app' + of(name)[0],
  // Where someone without a sign-in goes, and comes back from.
  signIn() { const here = address(path(), new URLSearchParams(location.search), location.hash); return '/login' + (clean && here !== '/app/dashboard' ? '?next=' + encodeURIComponent(here) : '') }
}
})()
