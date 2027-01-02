// The page of the Resources tab: my list, and what is recommended. Fetched when that tab opens for the first time.
// It uses the lists and helpers of resources.js, which is always there before it.
(() => {
'use strict'
// Titles, and what a person wrote, are the same in every language.
const original = node => { node.translate = false; return node }
const el = (tag, text, className) => { const n = document.createElement(tag); if (text) n.textContent = text; if (className) n.className = className; return n }
// Shows and changes the list. `library` is { items, share }: share is null until the person has chosen.
function myList(library, fieldName, save, today) {
  const find = item => library.items.find(other => itemKey(other) === itemKey(item))
  const updates = new Set(), box = el('section', '', 'card my-list'), rows = el('div', '', 'my-list-rows'), count = el('p')
  const changed = () => { save(); for (const update of updates) update() }
  // The same item can be on the page twice, in the list and among the recommendations: both follow every change.
  function controls(item) {
    const { states } = kinds[item.kind], root = el('div', '', 'item-controls'), status = el('select'), stars = el('div', '', 'item-stars'), review = el('details'), summary = el('summary'), text = el('textarea'), done = el('button', 'Save review', 'btn')
    status.setAttribute('aria-label', 'Status of ' + item.name)
    status.append(new Option('Add to my list', ''), ...Object.entries(states).map(([value, name]) => new Option(name, value)))
    status.onchange = () => {
      const saved = find(item)
      if (!status.value) library.items.splice(library.items.indexOf(saved), 1)
      else if (saved) saved.status = status.value
      else if (library.items.length < maxItems) library.items.push({ kind: item.kind, name: item.name, by: item.by ?? '', status: status.value, rating: 0, review: '' })
      const chosen = find(item)
      if (chosen?.status === 'done') chosen.day ??= today   // the first time counts, also after a change of mind
      changed()
      if (status.value && library.share === null) askToShare()
    }
    stars.setAttribute('role', 'group'); stars.setAttribute('aria-label', 'Rating of ' + item.name)
    const buttons = [1, 2, 3, 4, 5].map(n => {
      const star = el('button', '★'); star.type = 'button'; star.setAttribute('aria-label', n + (n === 1 ? ' star' : ' stars'))
      star.onclick = () => { const saved = find(item); saved.rating = saved.rating === n ? 0 : n; changed() }
      return star
    })
    stars.append(...buttons)
    text.maxLength = maxReview; text.rows = 3; text.setAttribute('aria-label', 'Review of ' + item.name); text.placeholder = 'What did you take from it? Who would it help?'
    const keep = () => { const saved = find(item); if (saved && saved.review !== text.value.trim()) { saved.review = text.value.trim(); changed() } }
    text.onchange = keep
    done.type = 'button'; done.onclick = () => { keep(); review.open = false }
    review.append(summary, text, done)
    const update = () => {
      const saved = find(item), tried = !!saved && saved.status !== 'want'
      status.value = saved?.status ?? ''
      root.classList.toggle('saved', !!saved)
      stars.hidden = review.hidden = !tried
      buttons.forEach((star, i) => { star.classList.toggle('on', i < (saved?.rating ?? 0)); star.setAttribute('aria-pressed', String(i + 1 === saved?.rating)) })
      summary.textContent = saved?.review ? 'My review' : 'Write a review'
      if (document.activeElement !== text) text.value = saved?.review ?? ''
    }
    updates.add(update); update()
    root.append(status, stars, review)
    return { root, update }
  }
  // ---- the list itself ----
  const shown = new Map()
  function updateRows() {
    for (const [key, { row, update, showXp }] of shown) if (!library.items.some(item => itemKey(item) === key)) { row.remove(); updates.delete(update); updates.delete(showXp); shown.delete(key) }
    for (const item of library.items) if (!shown.has(itemKey(item))) {
      const row = el('div', '', 'my-list-row'), words = el('div'), { root, update } = controls(item)
      const name = el('b', item.name)
      if (item.kind !== 'product' || !recommended.has(itemKey(item))) original(name)
      const earned = el('small', '', 'item-xp'), showXp = () => { const xp = find(item)?.status === 'done' && finishXp[item.kind]; earned.textContent = xp ? `+${xp} XP` : '' }
      updates.add(showXp); showXp()
      words.append(name, el('small', [kinds[item.kind].name, item.by].filter(Boolean).join(' · ')), earned)
      row.append(words, root); rows.append(row); shown.set(itemKey(item), { row, update, showXp })
    }
    const n = status => library.items.filter(item => item.status === status).length
    count.textContent = library.items.length ? `${n('now')} in progress · ${n('done')} finished or owned · ${n('want')} wanted` : 'Choose a status on anything below, or add your own.'
    share.checked = library.share === true
  }
  const add = el('form', '', 'my-list-add'), kind = el('select'), name = el('input'), by = el('input'), addButton = el('button', 'Add', 'btn'), note = el('span', '', 'small')
  kind.setAttribute('aria-label', 'Type'); kind.append(...Object.entries(kinds).map(([value, k]) => new Option(k.name, value)))
  name.required = true; name.maxLength = by.maxLength = 120; name.placeholder = 'Something that isn’t listed'; name.setAttribute('aria-label', 'Title or name')
  by.placeholder = 'Author or provider'; by.setAttribute('aria-label', 'Author or provider'); note.setAttribute('role', 'status')
  add.append(kind, name, by, addButton, note)
  add.onsubmit = event => {
    event.preventDefault()
    const item = { kind: kind.value, name: name.value.trim(), by: by.value.trim(), status: 'want', rating: 0, review: '' }
    note.textContent = !item.name ? 'Enter a title or name.' : find(item) ? 'It is already in your list.' : library.items.length >= maxItems ? 'The list is full.' : ''
    if (note.textContent) return
    library.items.push(Object.assign(item, recommended.get(itemKey(item)))); name.value = by.value = ''; changed()
    note.textContent = 'Added. Choose its status in the list.'
    if (library.share === null) askToShare()
  }
  const sharing = el('label', '', 'my-list-share'), share = el('input'), words = el('span')
  share.type = 'checkbox'; share.onchange = () => { library.share = share.checked; changed() }
  words.append(el('b', 'Share my list with LifeAlpha'), el('small', `Your list, ratings and reviews, and your career field (${fieldName}). The overview shows no names. Turn it off and your shared list is removed.`))
  sharing.append(share, words)
  function askToShare() {
    const dialog = el('dialog'), inner = el('div', '', 'dialog-inner'), foot = el('div', '', 'dialog-footer'), yes = el('button', 'Share', 'btn primary'), no = el('button', 'Keep private', 'btn'), title = el('h2', 'Share your list?')
    dialog.id = 'shareList'; title.id = 'shareListTitle'; dialog.setAttribute('aria-labelledby', title.id); yes.type = no.type = 'button'
    inner.append(title, el('p', `It helps LifeAlpha see what people with your career goal read and look for, so the recommendations get better.`),
      el('p', `Shared: your list, ratings and reviews, and your career field (${fieldName}). The overview shows no names. Your time log is not shared. You can change this in My list.`), foot)
    foot.append(no, yes); dialog.append(inner); document.body.append(dialog)
    const answer = value => { library.share = value; changed(); dialog.close() }
    yes.onclick = () => answer(true); no.onclick = () => answer(false)
    dialog.onclose = () => dialog.remove()   // closed without an answer: nothing is shared, and the question comes again
    dialog.showModal()
  }
  box.append(el('h2', 'My list'), count, rows, add, sharing)
  updates.add(updateRows); updateRows()
  return { box, controls: item => controls(item).root }
}

window.lifeAlphaResources.render = function (root, { role, goals, weak = null, names, library = this.readLibrary(), save = () => {}, today = 0 }) {
  const key = this.fieldFor(role), mine = myList(library, key ? resourceFields[key].name : 'not set yet', save, today)
  const shop = query => {
    const url = new URL('/s', affiliate.amazonStore)
    url.searchParams.set('k', query)
    if (affiliate.amazonTag) url.searchParams.set('tag', affiliate.amazonTag)
    return url.href
  }
  let paidLinks = 0
  const card = (kind, title, by, why, href, action) => {
    const box = el('article', '', 'resource-item'), link = el('a', action, 'btn')
    const target = outgoing(href)
    if (target.paid) paidLinks++
    link.href = target.href; link.target = '_blank'; link.rel = 'noopener' + (target.paid ? ' sponsored' : '')
    link.setAttribute('aria-label', action + ': ' + title)
    // "Every year" and the like say when, not who: then the title is the name on the picture.
    if (kind !== 'book') { box.classList.add('pictured'); box.append(original(window.resourcePicture({ kind, title, name: /^every |, every |^conferences /i.test(by) ? title : by || title, address: href }))) }
    box.append(kind === 'product' ? el('h3', title) : original(el('h3', title)))
    // A provider that is written on the picture is not repeated below it.
    if (by) box.append(el('p', by, box.querySelector('.item-picture b')?.textContent === by ? 'sr' : 'small'))
    box.append(el('p', why), mine.controls({ kind, name: title, by }), link)
    return box
  }
  const cover = (title, author) => {
    const frame = el('div', '', 'book-cover'), plain = el('div', '', 'book-plain')
    original(plain).setAttribute('aria-hidden', 'true'); plain.append(el('b', title), el('span', author)); frame.append(plain)
    if (covers[title]) {
      const picture = el('img')
      picture.alt = 'Front cover of ' + title; picture.loading = 'lazy'; picture.referrerPolicy = 'no-referrer'
      picture.addEventListener('load', () => plain.remove()); picture.addEventListener('error', () => picture.remove())
      picture.src = 'https://covers.openlibrary.org/b/id/' + covers[title] + '-M.jpg'
      frame.append(picture)
    }
    return frame
  }
  // A click on a book shows it larger, with the people who recommend it.
  const openBook = ([title, author, why], link) => {
    const dialog = el('dialog'), inner = el('div', '', 'dialog-inner book-details'), foot = el('div', '', 'dialog-footer'), close = el('button', 'Close', 'btn'), head = original(el('h2', title)), by = recommendedBy(title), shopLink = link.cloneNode(true)
    dialog.id = 'bookDetails'; head.id = 'bookDetailsTitle'; dialog.setAttribute('aria-labelledby', head.id)
    inner.append(cover(title, author), head, el('p', author, 'small'), el('p', why))
    if (by.length) {
      const list = el('ul')
      for (const { who, source } of by) { const row = el('li'), a = el('a', who); a.href = source; a.target = '_blank'; a.rel = 'noopener'; row.append(a); list.append(row) }
      inner.append(el('h3', 'Recommended by'), list)
    }
    shopLink.classList.add('primary'); close.type = 'button'; close.onclick = () => dialog.close(); dialog.onclose = () => dialog.remove()
    foot.append(close, shopLink); inner.append(foot); dialog.append(inner); document.body.append(dialog); dialog.showModal()
  }
  const book = pick => {
    const [title, author, why] = pick, item = card('book', title, author, why, shop(title + ' ' + author), 'Find on Amazon')
    const open = el('button', '', 'book-open')
    open.type = 'button'; open.setAttribute('aria-label', 'About ' + title); open.append(cover(title, author))
    open.onclick = () => openBook(pick, item.querySelector('a.btn')); item.prepend(open)
    return item
  }
  const section = (title, note, items) => {
    const box = el('section', '', 'card'), grid = el('div', '', 'resource-grid'), head = el('div', '', 'heading'), words = el('div')
    words.append(el('h2', title)); if (note) words.append(el('p', note))
    head.append(words); grid.append(...items); box.append(head, grid)
    // On a phone every type shows its first few. The rest comes with a tap, or with the type chosen above.
    if (items.length > 4) { const all = el('button', `Show all ${items.length}`, 'btn resource-all'); all.type = 'button'; all.setAttribute('aria-label', `${title}: show all ${items.length}`); all.onclick = () => { const next = items.find(item => !item.offsetHeight); box.classList.remove('few'); next?.querySelector('button, select, a').focus({ preventScroll: true }) }; box.append(all) }
    return box
  }
  const linked = (kind, action) => ([name, by, why, href]) => card(kind, name, by, why, href, action)
  const listen = ([name, by, why]) => card('podcast', name, by, why, podcast(name), 'Find the podcast')
  const watch = ([name, by, why]) => card('film', name, by, why, film(name), 'Find the film')
  const product = ([name, why]) => card('product', name, '', why, shop(name), 'Find on Amazon')
  root.replaceChildren()
  const intro = el('section', '', 'card resource-role'), words = el('div'), change = el('a', key ? 'Change goal' : 'Set my goal', key ? 'btn' : 'btn primary')
  change.href = '#goals'; change.dataset.spot = 'roleForm'
  words.append(el('p', key ? 'My goal' : 'No goal set yet', 'small'), key ? original(el('h2', role.title)) : el('h2', 'What do I want to be or do?'),
    el('p', !key ? 'Set a profession or role in Goals, and this page will match it. Until then, these fit any profession.'
      : key === 'general' && !role.field ? 'There is no list for this role yet, so these fit any profession. You can choose the closest field in Goals.'
        : 'Matched to: ' + resourceFields[key].name))
  intro.append(words, change); root.append(intro, mine.box)
  // The area that is furthest from its goal, with how far it is: something to read, hear, watch and take for it.
  if (weak && goalBooks[weak.id]) {
    const box = el('section', '', 'card weak-area'), side = el('div'), bar = el('div', '', 'weak-bar'), fill = el('i'), mark = el('u'), most = Math.max(weak.now, weak.goal) * 1.04, hours = n => (Math.round(2 * n) / 2).toLocaleString('en-GB', { minimumFractionDigits: 1 })
    box.id = 'weakArea'; bar.dataset.limit = !!weak.limit; fill.style.width = 100 * weak.now / most + '%'; mark.style.left = 100 * weak.goal / most + '%'; bar.append(fill, mark)
    bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${hours(weak.now)} h a week, ${weak.limit ? 'limit' : 'goal'} ${hours(weak.goal)} h`)
    side.append(el('p', weak.limit ? 'Furthest over your limit' : 'Furthest from your goal', 'small'), el('h2', weak.name), bar, el('p', `${hours(weak.now)} h a week · ${weak.limit ? 'limit' : 'goal'} ${hours(weak.goal)} h`, 'small'))
    const more = el('div', '', 'resource-grid'), add = (picks, make, kind) => {
      if (!picks[weak.id]) return
      const item = make(picks[weak.id]); item.querySelector('h3').before(el('span', kinds[kind].name, 'small')); more.append(item)
    }
    add(goalBooks, book, 'book'); add(goalPodcasts, listen, 'podcast'); add(goalFilms, watch, 'film'); add(goalCourses, linked('course', 'Open page'), 'course')
    box.append(side, more); mine.box.before(box)
  }
  const field = resourceFields[key ?? 'general']
  // Books for the person's time goals: one that is on the list already only gets the goal's name.
  const books = field.books.map(pick => ({ pick, goal: '' }))
  for (const goal of goals) {
    const pick = goalBooks[goal.type === 'wake' ? 'wake' : goal.activityId], label = goal.type === 'wake' ? 'Wake-up goal' : names.get(goal.activityId) + ' goal'
    if (!pick) continue
    const listed = books.find(b => b.pick[0] === pick[0])
    if (!listed) books.push({ pick, goal: label })
    else if (!listed.goal) listed.goal = label
  }
  const sections = [
    ['Books', section('Books', 'Click a book to see who recommends it.', books.map(({ pick, goal }) => {
      const item = book(pick)
      if (goal) item.querySelector('h3').before(el('span', goal, 'small'))
      return item
    }))],
    ['Podcasts', section('Podcasts', '', Object.values(goalPodcasts).map(listen))],
    ['Films', section('Films', '', Object.values(goalFilms).map(watch))],
    ['Certifications', section('Certifications', 'Requirements and prices are on the provider’s page.', field.certs.map(linked('cert', 'Open page')))],
    ['Courses', section('Courses and seminars', 'Dates and prices are on the provider’s page.', field.courses.map(linked('course', 'Open page')))],
    ['Apps', section('Apps and tools', '', field.tools.map(linked('tool', 'Open page')))],
    ['Products', section('Products', '', field.products.map(product))],
    ['News', section('Magazines and news', '', field.news.map(linked('news', 'Open page')))]
  ].filter(([, box]) => box.querySelector('.resource-item'))
  // One type at a time, or all types below each other.
  const tabs = el('div', '', 'seg resource-tabs')
  tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Type')
  const show = chosen => {
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.type === chosen))
    for (const [name, box] of sections) { box.hidden = chosen !== 'All' && name !== chosen; box.classList.toggle('few', chosen === 'All' && !!box.querySelector('.resource-all')) }
  }
  for (const name of ['All', ...sections.map(([name]) => name)]) { const button = el('button', name); button.type = 'button'; button.dataset.type = name; button.onclick = () => show(name); tabs.append(button) }
  show('All'); root.append(tabs, ...sections.map(([, box]) => box))
  const credit = el('p', 'Book covers: ', 'small'), source = el('a', 'Open Library')
  source.href = 'https://openlibrary.org'; source.target = '_blank'; source.rel = 'noopener'
  credit.append(source); root.append(credit)
  if (paidLinks)
    root.append(el('p', (affiliate.amazonTag ? 'As an Amazon Associate I earn from qualifying purchases. ' : '') + 'Some links on this page are affiliate links: LifeAlpha may earn a commission, at no extra cost to you.', 'small'))
}
})()
