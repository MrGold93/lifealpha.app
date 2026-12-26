// Resources tab: books, products, courses and seminars that fit the profession or role set in Goals.
//
// Affiliate links: put the Amazon Associates tracking ID in `amazonTag` once the account is approved.
// Every Amazon link then carries it and the page shows the disclosure that Amazon requires.
// Other programmes, such as Coursera's, are in resource-library.js with the rest of the lists.
const affiliate = { amazonStore: 'https://www.amazon.com', amazonTag: '' }
// That file is large, so the app fetches it when the tab opens for the first time; addResourceLibrary then adds its lists.
let programmes = [], recommendedBy = () => []
let covers = {}, goalBooks = {}, goalPodcasts = {}, goalFilms = {}, goalCourses = {}   // from resource-library.js, like the two above
// Where a link goes: its affiliate address once that programme is joined, else the plain one.
function outgoing(address) {
  const host = new URL(address).hostname
  const programme = programmes.find(p => p.link && p.hosts.some(name => host === name || host.endsWith('.' + name)))
  if (programme) return { href: programme.link.replaceAll('{address}', address).replaceAll('{encoded}', encodeURIComponent(address)), paid: true }
  return { href: address, paid: address.startsWith(affiliate.amazonStore) && !!affiliate.amazonTag }
}

// Their books, products and courses come from resource-library.js.
const resourceFields = {
  general: { name: 'Any profession', books: [], products: [], courses: [] },
  software: { name: 'Software and IT', match: /software|developer|programm|coder|coding|web dev|devops|sysadmin|system admin|cyber|security engineer|\bit\b|full.?stack|front.?end|back.?end|game dev/, books: [], products: [], courses: [] },
  data: { name: 'Data and AI', match: /\bdata\b|machine learning|\bai\b|artificial intelligence|statistic|business analyst|\bbi analyst/, books: [], products: [], courses: [] },
  design: { name: 'Design', match: /design|\bux\b|\bui\b|architect|illustrat/, books: [], products: [], courses: [] },
  fitness: { name: 'Sport and fitness', match: /athlete|fitness|personal train|sport|football|basketball|tennis|runner|yoga|swimm|cyclist|strength coach|\bpe teacher/, books: [], products: [], courses: [] },
  health: { name: 'Healthcare', match: /doctor|physician|nurse|surgeon|medic|dentist|pharmac|therapist|psycholog|physio|health|veterinar|paramedic/, books: [], products: [], courses: [] },
  marketing: { name: 'Marketing and sales', match: /marketing|marketer|sales|seller|advertis|brand|copywrit|\bseo\b|social media|public relations|real estate/, books: [], products: [], courses: [] },
  finance: { name: 'Finance and accounting', match: /financ|account|\binvest|banker|banking|trader|auditor|economist|actuar|\btax\b/, books: [], products: [], courses: [] },
  law: { name: 'Law and public service', match: /lawyer|attorney|\blaw\b|legal|judge|politic|diplomat|notary/, books: [], products: [], courses: [] },
  founder: { name: 'Founder and business owner', match: /founder|entrepreneur|start.?up|business owner|own business|company owner|self.?employed|freelanc|\bceo\b/, books: [], products: [], courses: [] },
  teaching: { name: 'Teaching', match: /teacher|teaching|professor|lecturer|tutor|educator|school principal/, books: [], products: [], courses: [] },
  creative: { name: 'Writing and creative work', match: /writer|author|novelist|journalist|poet|artist|music|singer|actor|actress|film|video|youtub|content creator|photograph|podcast|creative|blogger|painter/, books: [], products: [], courses: [] },
  leader: { name: 'Leadership and management', match: /manager|management|leader|director|supervisor|team lead|executive|head of|consultant|\bcoo\b|life coach|business coach/, books: [], products: [], courses: [] }
}
// The first field that matches wins, so "marketing manager" is marketing and "yoga teacher" is fitness.
const matchOrder = ['fitness', 'health', 'data', 'design', 'software', 'marketing', 'finance', 'law', 'founder', 'teaching', 'creative', 'leader']
// Professions in the chosen language: each language lists the beginnings of its words after "role words".
const roleWords = key => { const list = window.lifeLanguage.translate('role words ' + key); return list === 'role words ' + key ? [] : list.split(' ') }

// The same areas in other forms. Podcasts and films open a search for the exact title, so the links keep working.
const podcast = title => 'https://podcasts.apple.com/us/search?term=' + encodeURIComponent(title)
const film = title => 'https://www.imdb.com/find/?q=' + encodeURIComponent(title)

// ---------- my list: status, rating and review ----------
const kinds = {
  book: { name: 'Book', states: { want: 'Want to read', now: 'Reading', done: 'Read' } },
  podcast: { name: 'Podcast', states: { want: 'Want to listen', now: 'Listening', done: 'Finished' } },
  film: { name: 'Film or series', states: { want: 'Want to watch', now: 'Watching', done: 'Watched' } },
  course: { name: 'Course or seminar', states: { want: 'Want to take', now: 'Taking', done: 'Completed' } },
  product: { name: 'Product', states: { want: 'Want it', done: 'Have it' } },
  cert: { name: 'Certification', states: { want: 'Want to earn', now: 'Preparing', done: 'Earned' } },
  tool: { name: 'App or tool', states: { want: 'Want to try', now: 'Using it' } },
  news: { name: 'Magazine or news', states: { want: 'Want to read', now: 'Reading' } }
}
const maxItems = 300, maxReview = 1000
// Finishing something earns XP once, on the day it was marked. A long list of things from the past can't fill a level in one day.
const finishXp = { book: 100, course: 100, cert: 100, podcast: 20, film: 20 }, finishLimit = 200
function finished(items, end = Infinity) {
  const days = new Map(); let count = 0
  for (const { kind, status, day = 0 } of items) if (status === 'done' && finishXp[kind] && day <= end) { count++; days.set(day, (days.get(day) ?? 0) + finishXp[kind]) }
  return { count, xp: [...days].reduce((sum, [, xp]) => sum + Math.min(finishLimit, xp), 0) }
}
const finishedDays = items => items.filter(({ kind, status }) => status === 'done' && finishXp[kind]).map(({ day = 0 }) => day).sort((a, b) => a - b)
const itemKey = ({ kind, name }) => kind + '|' + name.trim().toLowerCase()
// The items recommended on this page. One that a person typed in gets the same spelling.
const recommended = new Map()
function noteRecommended() {
  const items = [...Object.values(resourceFields).flatMap(field => [
    ...Object.entries({ books: 'book', courses: 'course', certs: 'cert', tools: 'tool', news: 'news' }).flatMap(([list, kind]) => (field[list] ?? []).map(([name, by]) => ({ kind, name, by }))),
    ...field.products.map(([name]) => ({ kind: 'product', name, by: '' }))]),
    ...Object.entries({ book: goalBooks, podcast: goalPodcasts, film: goalFilms, course: goalCourses }).flatMap(([kind, picks]) => Object.values(picks).map(([name, by]) => ({ kind, name, by })))]
  for (const item of items) recommended.set(itemKey(item), item)
}
// Adds the larger part of the lists, once.
function addResourceLibrary({ fields, first, time: timeItems, ...library }) {
  ({ programmes, recommendedBy, covers, goalBooks, goalPodcasts, goalFilms, goalCourses } = library)
  for (const [key, more] of Object.entries(fields)) {
    const field = Object.assign(resourceFields[key], { certs: more.certs, tools: more.tools, news: more.news })
    for (const list of ['books', 'products', 'courses']) field[list].push(...first[key][list], ...more[list])
    for (const list of ['books', 'products', 'tools']) field[list] = [...field[list], ...timeItems[list].filter(([name]) => !field[list].some(item => item[0] === name))]
    // Books that someone well known recommends come first.
    field.books.sort((a, b) => !!recommendedBy(b[0]).length - !!recommendedBy(a[0]).length)
  }
  noteRecommended()
}
if (window.resourceLibrary) addResourceLibrary(window.resourceLibrary)
// Items from a saved account or from another person's account: anything unexpected is dropped.
function readItems(saved) {
  const items = new Map()
  for (const item of Array.isArray(saved) ? saved.slice(0, maxItems) : []) {
    if (!Object.hasOwn(kinds, item?.kind) || typeof item.name !== 'string' || !item.name.trim() || !Object.hasOwn(kinds[item.kind].states, item.status)) continue
    const text = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : ''
    const clean = { kind: item.kind, name: text(item.name, 120), by: text(item.by, 120), status: item.status,
      rating: Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5 ? item.rating : 0, review: text(item.review, maxReview),
      ...(Number.isInteger(item.day) && item.day > 0 ? { day: item.day } : {}) }
    items.set(itemKey(clean), Object.assign(clean, recommended.get(itemKey(clean))))
  }
  return [...items.values()]
}
window.lifeAlphaResources = {
  addLibrary: addResourceLibrary,
  kinds, itemKey, readItems, finished, finishedDays,
  // For the Admin page: every programme, how many recommendations it covers, and if its links are set up.
  programmes() {
    const lists = Object.values(resourceFields), addresses = new Set(lists.flatMap(f => ['courses', 'certs', 'tools', 'news'].flatMap(list => f[list].map(item => item[3]))))
    const onAmazon = new Set([...recommended.values()].filter(item => item.kind === 'book' || item.kind === 'product').map(itemKey)).size
    return [{ name: 'Amazon Associates', pays: '4.5% on printed books, 3–4% on most products', network: 'Own programme', join: 'https://affiliate-program.amazon.com/', items: onAmazon, active: !!affiliate.amazonTag },
      ...programmes.map(p => ({ name: p.name, pays: p.pays, network: p.network, join: p.join, active: !!p.link,
        items: [...addresses].filter(a => p.hosts.some(name => new URL(a).hostname === name || new URL(a).hostname.endsWith('.' + name))).length }))]
  },
  readLibrary: saved => ({ items: readItems(saved?.items), share: typeof saved?.share === 'boolean' ? saved.share : null }),
  // What the account's summary holds for the admin: nothing, unless the person shares the list.
  shared(library, role) { return library.share ? { field: this.fieldFor(role) ?? '', items: library.items.map(({ day, ...item }) => item) } : { field: '', items: [] } },
  fields: Object.entries(resourceFields).map(([key, { name }]) => ({ key, name })),
  fieldFor(role) {
    if (!role?.title) return null
    if (Object.hasOwn(resourceFields, role.field)) return role.field
    const title = role.title.toLowerCase()
    return matchOrder.find(key => resourceFields[key].match.test(title)) ?? matchOrder.find(key => roleWords(key).some(word => title.includes(word))) ?? 'general'
  }
  // render() is in resource-page.js, which comes with the lists.
}
