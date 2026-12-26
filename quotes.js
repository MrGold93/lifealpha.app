// Well-known quotes for the findings in Insights. A quote stands under a finding only when the person's own days show it,
// so the key is the finding and its direction: '+' goes with better days, '-' with worse ones.
// A page marks an element with data-finding="<key>". The names are those of drivers.js and of the default activities;
// an activity with another name gets no quote. Each quote was checked at the source it links to.
window.lifeQuotes = (() => {
'use strict'
const WAY_TO_WEALTH = 'https://founders.archives.gov/documents/Franklin/01-07-02-0146'
const quotes = {
  'In bed before midnight +': ['Early to bed, and early to rise, makes a man healthy, wealthy and wise.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Screens after 23:00 -': ['There is a time for many words and there is a time for sleep.', 'Homer', 'https://www.ellopos.net/elpenor/greek-texts/ancient-greece/homer/odyssey-11.asp?pg=12'],
  'Productive work before noon +': ['The early bird catches the worm.', 'English proverb', 'https://quoteinvestigator.com/2017/07/14/early-bird/'],
  'Productive work before gaming +': ['Business before pleasure.', 'English proverb', 'https://phrases.org.uk/meanings/business-before-pleasure'],
  'A productive block of 90 min +': ['There is time enough for everything, in the course of the day, if you do but one thing at once.', 'Lord Chesterfield', 'https://www.gutenberg.org/cache/epub/3351/pg3351-images.html'],
  'Today +': ['One today is worth two tomorrows.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Sleep +': ['Sleep that knits up the ravell’d sleave of care.', 'William Shakespeare', 'https://www.folger.edu/explore/shakespeares-works/macbeth/read/2/2/'],
  'Sleep -': ['The sleeping fox catches no poultry.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Gaming before noon -': ['Lost time is never found again.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Gaming -': ['Lost time is never found again.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Screen activity -': ['Dost thou love life, then do not squander time, for that’s the stuff life is made of.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Work +': ['Diligence is the mother of good luck.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Creation +': ['Little strokes fell great oaks.', 'Benjamin Franklin', WAY_TO_WEALTH],
  'Preparation +': ['Plans are worthless, but planning is everything.', 'Dwight D. Eisenhower', 'https://quoteinvestigator.com/2017/11/18/planning/'],
  'Learning / research +': ['Knowledge itself is power.', 'Francis Bacon', 'https://en.wikipedia.org/wiki/Scientia_potentia_est'],
  'Reading +': ['Reading is to the mind, what exercise is to the body.', 'The Tatler, 1710', 'https://metaphors.lib.virginia.edu/metaphors/23424'],
  'Mindset +': ['Such as are thy habitual thoughts, such also will be the character of thy mind.', 'Marcus Aurelius', 'https://lexundria.com/m_aur_med/5.16/lg'],
  'Sport +': ['A sound mind in a sound body.', 'Juvenal', 'https://en.wikipedia.org/wiki/Mens_sana_in_corpore_sano'],
  'Nature +': ['In every walk with Nature one receives far more than he seeks.', 'John Muir', 'https://home.nps.gov/jomu/learn/historyculture/john-muir-quotes.htm'],
  'Socialising +': ['It redoubleth joys, and cutteth griefs in halves.', 'Francis Bacon, on friendship', 'https://literaturepage.com/read/francis-bacon-essays-57.html'],
  'Music +': ['Without music life would be a mistake.', 'Friedrich Nietzsche', 'https://gutenberg.org/cache/epub/52263/pg52263-images.html'],
  'Meals +': ['One cannot think well, love well, sleep well, if one has not dined well.', 'Virginia Woolf', 'https://www.goodreads.com/work/quotes/1315615'],
  'Discipline +': ['We are what we repeatedly do. Excellence, then, is not an act but a habit.', 'Will Durant', 'https://wist.info/aristotle/1334']
}
const CLEAR = 3, GROUP = 30   // as in drivers.js: how far a link must stand out from chance, and the days it needs
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length

// '+' or '-' when the points [x, y] rise or fall together clearly enough, otherwise null.
function trend(pairs) {
  if (pairs.length < 2 * GROUP) return null
  const mx = mean(pairs.map(p => p[0])), my = mean(pairs.map(p => p[1]))
  let xy = 0, xx = 0, yy = 0
  for (const [x, y] of pairs) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2 }
  if (!xx || !yy) return null
  const r = xy / Math.sqrt(xx * yy), t = Math.abs(r) * Math.sqrt((pairs.length - 2) / Math.max(1e-9, 1 - r * r))
  return t < CLEAR ? null : r > 0 ? '+' : '-'
}
// The same for two groups of results: '+' when the first is clearly higher.
function compare(first, second) {
  return Math.min(first.length, second.length) < GROUP ? null : trend([...first.map(y => [1, y]), ...second.map(y => [0, y])])
}

// Writes the quotes under the marked findings. `lists` are selectors, the most important first:
// each element they find gets one quote at most, and no quote stands on the page twice.
function place(root, lists) {
  root.querySelectorAll('.insight-quote').forEach(node => node.remove())
  const used = new Set()
  for (const list of lists.flatMap(selector => [...root.querySelectorAll(selector)])) {
    const marked = list.matches('[data-finding]') ? [list] : [...list.querySelectorAll('[data-finding]')]
    const spot = marked.find(node => Object.hasOwn(quotes, node.dataset.finding) && !used.has(quotes[node.dataset.finding][0]))
    if (!spot) continue
    const [text, author, source] = quotes[spot.dataset.finding]
    const box = document.createElement('div'), quote = document.createElement('blockquote'), cite = document.createElement('cite'), link = document.createElement('a')
    used.add(text)
    box.className = 'insight-quote'; quote.textContent = text
    link.textContent = '— ' + author; link.href = source; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.title = 'Read the source for this quote'
    cite.append(link); box.append(quote, cite); spot.append(box)
  }
}
return { quotes, trend, compare, place }
})()
