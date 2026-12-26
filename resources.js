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

const coursera = query => 'https://www.coursera.org/courses?query=' + encodeURIComponent(query)
// books: [title, author, why] · products: [name, why] · courses: [name, provider, why, address]
const resourceFields = {
  general: {
    name: 'Any profession',
    books: [['Atomic Habits', 'James Clear', 'Build the small daily habits that carry a long-term goal.'],
      ['Deep Work', 'Cal Newport', 'Protect focused time and get more from it.'],
      ['So Good They Can’t Ignore You', 'Cal Newport', 'Build rare skills first, then use them to shape your career.'],
      ['Range', 'David Epstein', 'See how broad experience helps when the path is not clear yet.']],
    products: [['Undated daily planner', 'Plan tomorrow’s focus block the evening before.'], ['Visual timer', 'Keep focus blocks and breaks to a fixed length.']],
    courses: [['Learning How to Learn', 'Coursera', 'Study methods that work for any subject.', coursera('Learning How to Learn')],
      ['Toastmasters club', 'Toastmasters International', 'Practise speaking and leading in a local group.', 'https://www.toastmasters.org/Find-a-Club/']]
  },
  software: {
    name: 'Software and IT', match: /software|developer|programm|coder|coding|web dev|devops|sysadmin|system admin|cyber|security engineer|\bit\b|full.?stack|front.?end|back.?end|game dev/,
    books: [['The Pragmatic Programmer', 'David Thomas and Andrew Hunt', 'Working habits of strong developers.'],
      ['A Philosophy of Software Design', 'John Ousterhout', 'Keep code simple as it grows.'],
      ['Designing Data-Intensive Applications', 'Martin Kleppmann', 'Understand how large systems store and move data.'],
      ['Refactoring', 'Martin Fowler', 'Improve existing code in small, safe steps.']],
    products: [['Mechanical keyboard', 'More comfortable for long typing sessions.'], ['Adjustable laptop stand', 'Brings the screen to eye level.']],
    courses: [['CS50: Introduction to Computer Science', 'Harvard University', 'A thorough start in programming, with free course material.', 'https://cs50.harvard.edu/x/'],
      ['Software engineering courses', 'Coursera', 'Go deeper in one language or area.', coursera('software engineering')]]
  },
  data: {
    name: 'Data and AI', match: /\bdata\b|machine learning|\bai\b|artificial intelligence|statistic|business analyst|\bbi analyst/,
    books: [['Python for Data Analysis', 'Wes McKinney', 'Clean and analyse data with pandas.'],
      ['Storytelling with Data', 'Cole Nussbaumer Knaflic', 'Make charts that lead to a decision.'],
      ['Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow', 'Aurélien Géron', 'Build working models step by step.'],
      ['Naked Statistics', 'Charles Wheelan', 'Get the ideas behind statistics without heavy maths.']],
    products: [['Second monitor', 'Keep data and code side by side.'], ['Dotted notebook', 'Sketch charts and questions before you build them.']],
    courses: [['Google Data Analytics Certificate', 'Coursera', 'Entry-level path from spreadsheets to SQL.', 'https://www.coursera.org/professional-certificates/google-data-analytics'],
      ['Machine learning courses', 'Coursera', 'Learn the main methods and practise them.', coursera('machine learning')]]
  },
  design: {
    name: 'Design', match: /design|\bux\b|\bui\b|architect|illustrat/,
    books: [['The Design of Everyday Things', 'Don Norman', 'Why some things are easy to use and others are not.'],
      ['Don’t Make Me Think', 'Steve Krug', 'A short guide to clear websites and apps.'],
      ['Universal Principles of Design', 'William Lidwell, Kritina Holden and Jill Butler', 'A reference of proven design ideas.'],
      ['Thinking with Type', 'Ellen Lupton', 'Use typography with confidence.']],
    products: [['Drawing tablet', 'Sketch and edit by hand.'], ['Sketchbook', 'Try ten ideas before you pick one.']],
    courses: [['Google UX Design Certificate', 'Coursera', 'Research, wireframes and a portfolio.', coursera('Google UX Design')],
      ['Graphic design courses', 'Coursera', 'Layout, colour and type fundamentals.', coursera('graphic design')]]
  },
  fitness: {
    name: 'Sport and fitness', match: /athlete|fitness|personal train|sport|football|basketball|tennis|runner|yoga|swimm|cyclist|strength coach|\bpe teacher/,
    books: [['Peak Performance', 'Brad Stulberg and Steve Magness', 'Balance hard work and recovery.'],
      ['Endure', 'Alex Hutchinson', 'What sets the limits of endurance.'],
      ['The Champion’s Mind', 'Jim Afremow', 'Mental training for competition.'],
      ['Science and Practice of Strength Training', 'Vladimir Zatsiorsky and William Kraemer', 'The theory behind strength programmes.']],
    products: [['Resistance bands', 'Train anywhere in 20 minutes.'], ['Foam roller', 'A simple routine for rest days.']],
    courses: [['Sport and exercise science courses', 'Coursera', 'Training, nutrition and injury basics.', coursera('exercise science')],
      ['Coaching courses', 'Coursera', 'Help others improve.', coursera('sports coaching')]]
  },
  health: {
    name: 'Healthcare', match: /doctor|physician|nurse|surgeon|medic|dentist|pharmac|therapist|psycholog|physio|health|veterinar|paramedic/,
    books: [['The Checklist Manifesto', 'Atul Gawande', 'How simple checklists prevent mistakes.'],
      ['How Doctors Think', 'Jerome Groopman', 'Where clinical reasoning goes right and wrong.'],
      ['Being Mortal', 'Atul Gawande', 'What matters to patients near the end of life.'],
      ['When Breath Becomes Air', 'Paul Kalanithi', 'A surgeon’s view from both sides of care.']],
    products: [['Compression socks', 'For long shifts on your feet.'], ['Pocket notebook', 'Capture questions during the day and look them up later.']],
    courses: [['IHI Open School', 'Institute for Healthcare Improvement', 'Online courses in quality and patient safety.', 'https://www.ihi.org/education/ihi-open-school'],
      ['Healthcare courses', 'Coursera', 'Explore a specialty before you commit.', coursera('healthcare')]]
  },
  marketing: {
    name: 'Marketing and sales', match: /marketing|marketer|sales|seller|advertis|brand|copywrit|\bseo\b|social media|public relations|real estate/,
    books: [['Influence', 'Robert Cialdini', 'The psychology of why people say yes.'],
      ['Made to Stick', 'Chip Heath and Dan Heath', 'Make a message people remember.'],
      ['Building a StoryBrand', 'Donald Miller', 'Explain an offer in plain words.'],
      ['SPIN Selling', 'Neil Rackham', 'Ask better questions in larger sales.']],
    products: [['Ring light', 'Clear video for calls and content.'], ['Wireless clip-on microphone', 'Better sound for video and interviews.']],
    courses: [['Google Digital Marketing & E-commerce Certificate', 'Coursera', 'Search, email, stores and measurement.', 'https://www.coursera.org/professional-certificates/digital-marketing-certificate'],
      ['Negotiation courses and seminars', 'Program on Negotiation, Harvard Law School', 'Live training, online and in person.', 'https://www.pon.harvard.edu/category/courses-and-training/courses-and-training/']]
  },
  finance: {
    name: 'Finance and accounting', match: /financ|account|\binvest|banker|banking|trader|auditor|economist|actuar|\btax\b/,
    books: [['The Psychology of Money', 'Morgan Housel', 'How behaviour shapes money decisions.'],
      ['Financial Intelligence', 'Karen Berman and Joe Knight', 'Read the numbers behind a business.'],
      ['The Intelligent Investor', 'Benjamin Graham', 'The classic text on value investing.'],
      ['Investment Banking', 'Joshua Rosenbaum and Joshua Pearl', 'Valuation and deal methods used on the job.']],
    products: [['Financial calculator', 'Used in many finance courses and exams.'], ['Number pad', 'Faster entry in spreadsheets.']],
    courses: [['Financial Markets', 'Yale University on Coursera', 'How markets and institutions work.', coursera('Financial Markets Yale')],
      ['Financial accounting courses', 'Coursera', 'Read and prepare financial statements.', coursera('financial accounting')]]
  },
  law: {
    name: 'Law and public service', match: /lawyer|attorney|\blaw\b|legal|judge|politic|diplomat|notary/,
    books: [['Getting to Yes', 'Roger Fisher, William Ury and Bruce Patton', 'Negotiate on interests instead of positions.'],
      ['Thinking Like a Lawyer', 'Frederick Schauer', 'An introduction to legal reasoning.'],
      ['Legal Writing in Plain English', 'Bryan Garner', 'Write documents people understand.'],
      ['Making Your Case', 'Antonin Scalia and Bryan Garner', 'Build and present an argument.']],
    products: [['Book stand', 'Read heavy texts without holding them.'], ['Page flags and highlighters', 'Mark cases so you find them again.']],
    courses: [['Negotiation courses and seminars', 'Program on Negotiation, Harvard Law School', 'Live training, online and in person.', 'https://www.pon.harvard.edu/category/courses-and-training/courses-and-training/'],
      ['Law courses', 'Coursera', 'Introductions to different areas of law.', coursera('law')]]
  },
  founder: {
    name: 'Founder and business owner', match: /founder|entrepreneur|start.?up|business owner|own business|company owner|self.?employed|freelanc|\bceo\b/,
    books: [['The Mom Test', 'Rob Fitzpatrick', 'Ask customers questions that give honest answers.'],
      ['The Lean Startup', 'Eric Ries', 'Test an idea before you spend a lot on it.'],
      ['Zero to One', 'Peter Thiel with Blake Masters', 'Think about what makes a company different.'],
      ['The Hard Thing About Hard Things', 'Ben Horowitz', 'Decisions when there is no easy answer.']],
    products: [['Whiteboard', 'Keep the one goal of the week in sight.'], ['Index cards', 'Sort customer interviews by theme.']],
    courses: [['Startup School', 'Y Combinator', 'Lessons for people starting a company.', 'https://www.startupschool.org/about'],
      ['Entrepreneurship courses', 'Coursera', 'From idea to first customers.', coursera('entrepreneurship')]]
  },
  teaching: {
    name: 'Teaching', match: /teacher|teaching|professor|lecturer|tutor|educator|school principal/,
    books: [['Why Don’t Students Like School?', 'Daniel Willingham', 'What cognitive science means for a classroom.'],
      ['Make It Stick', 'Peter Brown, Henry Roediger and Mark McDaniel', 'Learning methods that last.'],
      ['Teach Like a Champion', 'Doug Lemov', 'Concrete techniques for the next lesson.'],
      ['The Courage to Teach', 'Parker Palmer', 'Stay connected to why you teach.']],
    products: [['Document camera', 'Show work live while you explain.'], ['Teacher planner', 'Plan lessons and follow-ups in one place.']],
    courses: [['Learning How to Learn', 'Coursera', 'Study methods you can pass on.', coursera('Learning How to Learn')],
      ['Teaching courses', 'Coursera', 'Lesson design and classroom practice.', coursera('teaching')]]
  },
  creative: {
    name: 'Writing and creative work', match: /writer|author|novelist|journalist|poet|artist|music|singer|actor|actress|film|video|youtub|content creator|photograph|podcast|creative|blogger|painter/,
    books: [['The War of Art', 'Steven Pressfield', 'Get past resistance and start.'],
      ['Bird by Bird', 'Anne Lamott', 'Write one small piece at a time.'],
      ['Steal Like an Artist', 'Austin Kleon', 'Find your own style by learning from others.'],
      ['On Writing', 'Stephen King', 'Part memoir, part toolbox for writers.']],
    products: [['USB microphone', 'Record voice, music or a podcast at home.'], ['Pocket notebook', 'Keep every idea.']],
    courses: [['Creative writing courses', 'Coursera', 'Plot, character, setting and style.', coursera('creative writing')],
      ['Photography and video courses', 'Coursera', 'Work with light, sound and editing.', coursera('photography video')]]
  },
  leader: {
    name: 'Leadership and management', match: /manager|management|leader|director|supervisor|team lead|executive|head of|consultant|\bcoo\b|life coach|business coach/,
    books: [['The Making of a Manager', 'Julie Zhuo', 'What to do in your first years as a manager.'],
      ['High Output Management', 'Andrew Grove', 'Get results through a team.'],
      ['Radical Candor', 'Kim Scott', 'Give feedback that is kind and clear.'],
      ['The Five Dysfunctions of a Team', 'Patrick Lencioni', 'Find out why a team is stuck.']],
    products: [['Meeting notebook', 'Keep decisions and next steps from one-to-ones.'], ['Desk whiteboard', 'Show the team’s top three priorities.']],
    courses: [['Google Project Management Certificate', 'Coursera', 'Plan, run and close projects.', coursera('Google Project Management')],
      ['Toastmasters club', 'Toastmasters International', 'Practise speaking and leading in a local group.', 'https://www.toastmasters.org/Find-a-Club/']]
  }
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
function addResourceLibrary({ fields, time: timeItems, ...library }) {
  ({ programmes, recommendedBy, covers, goalBooks, goalPodcasts, goalFilms, goalCourses } = library)
  for (const [key, more] of Object.entries(fields)) {
    const field = Object.assign(resourceFields[key], { certs: more.certs, tools: more.tools, news: more.news })
    field.courses.push(...more.courses)
    field.books.push(...more.books)
    field.products.push(...more.products)
    for (const list of ['books', 'products', 'tools']) field[list] = [...field[list], ...timeItems[list].filter(([name]) => !field[list].some(item => item[0] === name))]
    // Books that someone well known recommends come first.
    field.books.sort((a, b) => !!recommendedBy(b[0]).length - !!recommendedBy(a[0]).length)
  }
  noteRecommended()
}
if (window.resourceLibrary) addResourceLibrary(window.resourceLibrary)
else noteRecommended()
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
