// An old address with .html shows as the clean one, before anything is counted. The app puts its own address in place (routes.js).
if (/(^|\.)lifealpha\.app$/.test(location.hostname) && /\.html$/.test(location.pathname) && location.pathname !== '/app.html') {
  history.replaceState(null, '', location.pathname.replace(/(index)?\.html$/, '') + location.search + location.hash)
}
// LifeAlpha is never shown inside another site's page, where someone could be tricked into clicking. GitHub Pages can't send the header for this.
if (window.top !== window.self && /(^|\.)lifealpha\.app$/.test(location.hostname)) {
  let own = false
  try { own = window.top.location.hostname === location.hostname } catch { /* another site */ }
  if (!own) {
    document.documentElement.style.display = 'none'
    try { window.top.location = location.href } catch { /* stays hidden */ }
  }
}
if (location.hostname === 'staging.lifealpha.app' && window.self === window.top) {
  document.addEventListener('DOMContentLoaded', () => {
    const script = document.createElement('script')
    script.src = '/staging-review.js'
    document.head.append(script)
  })
}
