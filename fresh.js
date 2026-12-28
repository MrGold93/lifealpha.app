// Browsers keep the files of this site for ten minutes (GitHub Pages sets that), and a tab or the app on a home screen can stay open for days.
// So LifeAlpha asks the site at every start, and every time someone comes back to it, whether there is a new version, and fetches its files.
window.freshVersion = (() => {
const key = 'lifealpha-files', page = location.origin + location.pathname
// These are fetched when a page first needs them, so a page that just started does not know them yet.
const later = ['calendar-file.js', 'demo.js', 'drivers.js', 'excel-file.js', 'first-week.js', 'outlook.js', 'quotes.js', 'resource-library.js', 'resource-page.js', 'resource-pictures.js', 'share.js', 'share-fonts.js']
let started = null, touched = false, asked = 0
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => { touched = true }, { capture: true, once: true })

// The site gives all files the time of their release.
const released = async () => (await fetch(page, { method: 'HEAD', cache: 'no-store' })).headers.get('last-modified')
const text = async (url, cache) => { const answer = await fetch(url, { cache }); if (!answer.ok) throw new Error(url); return answer.text() }
// Replaces what the browser keeps. True if a file that this page runs on was an older one.
async function replaceFiles() {
  const running = [...new Set([page, ...performance.getEntriesByType('resource').map(entry => entry.name)])].filter(url => url === page || (url.startsWith(location.origin) && /\.(js|css)$/.test(url)))
  const older = await Promise.all(running.map(async url => { const kept = await text(url, 'force-cache'); return kept !== await text(url, 'no-cache') }))
  // The others only if the browser keeps them.
  await Promise.all(later.map(name => fetch(name, { cache: 'only-if-cached', mode: 'same-origin' }).then(kept => kept.ok && text(name, 'no-cache')).catch(() => {})))
  return older.includes(true)
}
const offer = () => { document.getElementById('versionBar').hidden = false }

async function check() {
  asked = Date.now()
  const now = await released()
  if (!now) return
  const first = started === null, isNew = !first && now !== started
  if (localStorage.getItem(key) !== now) {
    const older = await replaceFiles()
    localStorage.setItem(key, now)   // before loading again, so that it happens once for each version
    if (first && older) { if (touched) offer(); else return location.reload() }
  }
  if (first) started = now
  else if (isNew) offer()
}
const quietly = () => check().catch(() => { /* offline: asked again next time */ })
addEventListener('load', quietly)
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - asked > 60000) quietly() })
document.getElementById('loadVersion').addEventListener('click', () => location.reload())
return { check, later }
})()
