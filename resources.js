// Resources tab: books, products, courses and seminars that fit the profession or role set in Goals.
//
// Affiliate links: put the Amazon Associates tracking ID in `amazonTag` once the account is approved.
// Every Amazon link then carries it and the page shows the disclosure that Amazon requires.
// Other programmes, such as Coursera's, are in resource-library.js with the rest of the lists.
const affiliate = { amazonStore: 'https://www.amazon.com', amazonTag: '' }
// That file is large, so the app fetches it when the tab opens for the first time; addResourceLibrary then adds its lists.
let programmes = [], recommendedBy = () => []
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
// Front covers come from Open Library (openlibrary.org/dev/docs/api/covers): book title -> cover number.
// A book without one, or whose picture does not load, shows a plain cover with its title and author.
const covers = {
  'Atomic Habits': 12539702,
  'Deep Work': 7988607,
  'So Good They Can’t Ignore You': 9215292,
  'Range': 10101241,
  'The Pragmatic Programmer': 10143650,
  'A Philosophy of Software Design': 10352230,
  'Designing Data-Intensive Applications': 8434671,
  'Refactoring': 8507565,
  'Python for Data Analysis': 7548132,
  'Storytelling with Data': 7932707,
  'Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow': 9388208,
  'Naked Statistics': 8425495,
  'The Design of Everyday Things': 15385850,
  'Don’t Make Me Think': 10329409,
  'Universal Principles of Design': 868272,
  'Thinking with Type': 812786,
  'Peak Performance': 10405023,
  'Endure': 8814451,
  'The Champion’s Mind': 14370897,
  'Science and Practice of Strength Training': 13174218,
  'The Checklist Manifesto': 8231866,
  'How Doctors Think': 395015,
  'Being Mortal': 8477368,
  'When Breath Becomes Air': 11463139,
  'Influence': 431011,
  'Made to Stick': 7004880,
  'Building a StoryBrand': 8458703,
  'SPIN Selling': 55114,
  'The Psychology of Money': 10389354,
  'Financial Intelligence': 864069,
  'The Intelligent Investor': 36434,
  'Investment Banking': 9233432,
  'Getting to Yes': 96165,
  'Thinking Like a Lawyer': 8481320,
  'Legal Writing in Plain English': 13192604,
  'Making Your Case': 12489943,
  'The Mom Test': 10660557,
  'The Lean Startup': 7104760,
  'Zero to One': 9002334,
  'The Hard Thing About Hard Things': 7279515,
  'Why Don’t Students Like School?': 6431913,
  'Make It Stick': 8188891,
  'Teach Like a Champion': 12414964,
  'The Courage to Teach': 548318,
  'The War of Art': 288439,
  'Bird by Bird': 240973,
  'Steal Like an Artist': 7244512,
  'On Writing': 9255939,
  'The Making of a Manager': 8805106,
  'High Output Management': 11427954,
  'Radical Candor': 8088432,
  'The Five Dysfunctions of a Team': 6872805,
  'The Miracle Morning': 8539416,
  'Meditations': 211529,
  'Spark': 2379210,
  'How to Read a Book': 405381,
  'The Seven Principles for Making Marriage Work': 390037,
  'The Nature Fix': 8826393,
  'Digital Minimalism': 8507540,
  'Why We Sleep': 8814155,
  'Getting Things Done': 109288,
  'Four Thousand Weeks': 11990973,
  'Make Time': 14179816,
  'Indistractable': 9129784,
  'Essentialism': 7285986,
  'Mindset': 746414,
  'The 7 Habits of Highly Effective People': 10079937,
  'Thinking, Fast and Slow': 13290711,
  'Operating Systems: Design and Implementation': 7332789,
  'Code Complete': 461500,
  'The Mythical Man-Month': 6915361,
  'Structure and Interpretation of Computer Programs': 149338,
  'Introduction to Algorithms': 2341462,
  'Site Reliability Engineering': 9196682,
  'Deep Learning': 8086288,
  'An Introduction to Statistical Learning': 12194788,
  'Pattern Recognition and Machine Learning': 9413468,
  'Designing Machine Learning Systems': 13314480,
  'The Worlds I See': 14609022,
  'The Signal and the Noise': 7256893,
  'Make It Bigger': 812717,
  'The Elements of Typographic Style': 678861,
  'Interaction of Color': 13011097,
  'Grid Systems in Graphic Design': 5402100,
  'As Little Design as Possible': 7507399,
  'Sprint': 7431269,
  'Talking to Strangers': 8779682,
  'The Infinite Game': 10189716,
  'Who Moved My Cheese?': 258839,
  'Peak': 10467082,
  'The Sports Gene': 10675291,
  'Starting Strength': 8722490,
  'Notes on Nursing': 2131934,
  'Complications': 6885902,
  'The Emperor of All Maladies': 11320203,
  'This Is Going to Hurt': 9355118,
  'Oxford Handbook of Clinical Medicine': 2333694,
  'The Man Who Mistook His Wife for a Hat': 6986188,
  'Scientific Advertising': 15057974,
  'Ogilvy on Advertising': 254264,
  'Positioning': 55745,
  'Crossing the Chasm': 684159,
  'This Is Marketing': 10846174,
  'Contagious': 9039370,
  'Principles': 8315355,
  'The Lessons of History': 7240225,
  'Security Analysis': 60206,
  'The Essays of Warren Buffett': 6497216,
  'A Random Walk Down Wall Street': 246978,
  'Barbarians at the Gate': 4095854,
  'Just Mercy': 12001726,
  'My Own Words': 13196208,
  'The Rule of Law': 15772397,
  'Never Split the Difference': 8365942,
  'The Elements of Style': 10515358,
  'The Everything Store': 7264584,
  'Sam Walton: Made in America': 371974,
  'The Innovator’s Dilemma': 9274687,
  'Good to Great': 7431270,
  'The Goal': 7262320,
  'Shoe Dog': 13169683,
  'In the Middle': 657850,
  'The One World Schoolhouse': 10239493,
  'How Learning Works': 12860880,
  'Small Teaching': 12416263,
  'The Reading Zone': 279640,
  'Story': 38437,
  'The Creative Act': 13316390,
  'The Artist’s Way': 10840008,
  'The Source of Self-Regard': 8798314,
  'Big Magic': 7434843,
  'Hit Refresh': 10209037,
  'My Life in Full': 11209763,
  'Multipliers': 9265081,
  'The First 90 Days': 863960,
  'Leaders Eat Last': 8246311,
  'Turn the Ship Around!': 8142531
}
// The first field that matches wins, so "marketing manager" is marketing and "yoga teacher" is fitness.
const matchOrder = ['fitness', 'health', 'data', 'design', 'software', 'marketing', 'finance', 'law', 'founder', 'teaching', 'creative', 'leader']
// Professions in the chosen language: each language lists the beginnings of its words after "role words".
const roleWords = key => { const list = window.lifeLanguage.translate('role words ' + key); return list === 'role words ' + key ? [] : list.split(' ') }
const goalBooks = {
  wake: ['The Miracle Morning', 'Hal Elrod', 'Give the early hour a purpose.'],
  '1.01': ['Meditations', 'Marcus Aurelius', 'Short notes on staying calm and fair.'],
  '1.02': ['Make It Stick', 'Peter Brown, Henry Roediger and Mark McDaniel', 'Remember more of what you study.'],
  '1.03': ['Deep Work', 'Cal Newport', 'Get more from the hours you work.'],
  '1.04': ['Spark', 'John Ratey', 'What exercise does for the brain.'],
  '1.05': ['How to Read a Book', 'Mortimer Adler and Charles Van Doren', 'Read with a purpose and keep more of it.'],
  '1.06': ['The War of Art', 'Steven Pressfield', 'Make creating a daily practice.'],
  '2.02': ['The Seven Principles for Making Marriage Work', 'John Gottman and Nan Silver', 'Small habits that keep a couple close.'],
  '2.03': ['The Nature Fix', 'Florence Williams', 'Why time outdoors helps.'],
  '2.04': ['Digital Minimalism', 'Cal Newport', 'Decide which screen time is worth keeping.'],
  '2.05': ['Digital Minimalism', 'Cal Newport', 'Decide which screen time is worth keeping.'],
  '3.01': ['Why We Sleep', 'Matthew Walker', 'What sleep does for body and mind.']
}

// The same areas in other forms. Podcasts and films open a search for the exact title, so the links keep working.
const podcast = title => 'https://podcasts.apple.com/us/search?term=' + encodeURIComponent(title)
const film = title => 'https://www.imdb.com/find/?q=' + encodeURIComponent(title)
const goalPodcasts = {
  '1.03': ['Deep Questions', 'Cal Newport', 'How to do focused work and leave the rest.'],
  '1.02': ['The Learning Scientists Podcast', 'The Learning Scientists', 'Study methods that research supports.'],
  '1.04': ['The Strength Running Podcast', 'Jason Fitzgerald', 'Training that keeps you healthy.'],
  '1.05': ['What Should I Read Next?', 'Anne Bogel', 'Find a book you will want to finish.'],
  '1.06': ['Song Exploder', 'Hrishikesh Hirway', 'Musicians take one of their songs apart.'],
  '2.02': ['Where Should We Begin?', 'Esther Perel', 'Real couples talk with a therapist.'],
  '2.05': ['Your Undivided Attention', 'Center for Humane Technology', 'Why screens hold you, and how to take your time back.'],
  '3.01': ['The Matt Walker Podcast', 'Matthew Walker', 'Short episodes about sleep.']
}
const goalFilms = {
  '1.03': ['Jiro Dreams of Sushi', 'David Gelb', 'A lifetime of getting one craft right.'],
  '1.02': ['Hidden Figures', 'Theodore Melfi', 'What learning opens, against the odds.'],
  '1.04': ['Free Solo', 'Elizabeth Chai Vasarhelyi and Jimmy Chin', 'Years of training for one climb.'],
  '1.05': ['The Booksellers', 'D.W. Young', 'People who live for books.'],
  '1.06': ['Tim’s Vermeer', 'Teller', 'An inventor teaches himself to paint a masterpiece.'],
  '2.03': ['My Octopus Teacher', 'Pippa Ehrlich and James Reed', 'What a year outdoors can change.'],
  '2.05': ['The Social Dilemma', 'Jeff Orlowski', 'How apps are built to keep you looking.'],
  '3.01': ['Sleepless in America', 'John Hoffman', 'What too little sleep does to a country.']
}
const goalCourses = {
  '1.03': ['Work Smarter, Not Harder', 'Coursera', 'Plan, prioritise and protect your time.', coursera('Work Smarter, Not Harder')],
  '1.02': ['Learning How to Learn', 'Coursera', 'Study methods that last.', coursera('Learning How to Learn')],
  '1.04': ['Science of Exercise', 'Coursera', 'What training does in your body.', coursera('Science of Exercise')],
  '1.05': ['Literature courses', 'Coursera', 'Read great books with a guide.', coursera('literature')],
  '2.05': ['The Science of Well-Being', 'Coursera', 'Habits that do more for you than a screen.', coursera('The Science of Well-Being')],
  '3.01': ['Sleep: Neurobiology, Medicine, and Society', 'Coursera', 'How sleep works and why it matters.', coursera('Sleep: Neurobiology, Medicine, and Society')]
}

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
  ({ programmes, recommendedBy } = library)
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
  },
  render(root, { role, goals, weak = null, names, library = this.readLibrary(), save = () => {}, today = 0 }) {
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
      return box
    }
    const linked = (kind, action) => ([name, by, why, href]) => card(kind, name, by, why, href, action)
    const listen = ([name, by, why]) => card('podcast', name, by, why, podcast(name), 'Find the podcast')
    const watch = ([name, by, why]) => card('film', name, by, why, film(name), 'Find the film')
    const product = ([name, why]) => card('product', name, '', why, shop(name), 'Find on Amazon')
    root.replaceChildren()
    const intro = el('section', '', 'card resource-role'), words = el('div'), change = el('a', key ? 'Change goal' : 'Set my goal', key ? 'btn' : 'btn primary')
    change.href = '#goals'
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
      for (const [name, box] of sections) box.hidden = chosen !== 'All' && name !== chosen
    }
    for (const name of ['All', ...sections.map(([name]) => name)]) { const button = el('button', name); button.type = 'button'; button.dataset.type = name; button.onclick = () => show(name); tabs.append(button) }
    show('All'); root.append(tabs, ...sections.map(([, box]) => box))
    const credit = el('p', 'Book covers: ', 'small'), source = el('a', 'Open Library')
    source.href = 'https://openlibrary.org'; source.target = '_blank'; source.rel = 'noopener'
    credit.append(source); root.append(credit)
    if (paidLinks)
      root.append(el('p', (affiliate.amazonTag ? 'As an Amazon Associate I earn from qualifying purchases. ' : '') + 'Some links on this page are affiliate links: LifeAlpha may earn a commission, at no extra cost to you.', 'small'))
  }
}
