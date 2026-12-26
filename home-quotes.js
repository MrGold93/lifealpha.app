// What people wrote about LifeAlpha, for the home page (index.html). Only words that someone sent from Profile with
// "may be quoted" on: the Admin page marks them. Copied as they were written, without a name. The part of the page
// appears from three on, because one or two say little.
window.homeQuotes = [
  // { text: 'The words, exactly as they were sent', at: '2027-01-31' }
]
window.showHomeQuotes = (quotes = window.homeQuotes) => {
  const section = document.getElementById('quotes'), shown = quotes.slice(-6)
  section.hidden = quotes.length < 3
  if (section.hidden) return
  section.querySelector('.features').replaceChildren(...shown.map(({ text }) => {
    const figure = Object.assign(document.createElement('blockquote'), { className: 'feature' })
    figure.append(Object.assign(document.createElement('p'), { textContent: `“${text}”` }))
    return figure
  }))
}
window.showHomeQuotes()
