// LifeAlpha is never shown inside another site's page, where someone could be tricked into clicking. GitHub Pages can't send the header for this.
if (window.top !== window.self && /(^|\.)lifealpha\.app$/.test(location.hostname)) {
  let own = false
  try { own = window.top.location.hostname === location.hostname } catch { /* another site */ }
  if (!own) {
    document.documentElement.style.display = 'none'
    try { window.top.location = location.href } catch { /* stays hidden */ }
  }
}
