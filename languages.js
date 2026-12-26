// The language of every page. The pages and scripts are written in English; this file shows them in the chosen language.
//
// Each language has a file language-<code>.js with one text per line: English => translation. English that has no translation
// stays English, so nothing breaks when a text is new. tests/run_tests.py languages lists what is missing.
// In the English text  #  stands for a number,  @  for a date and  {}  for anything else, such as a name or another text.
// In the translation  {1} {2} …  put those parts back, translated too, and  {1|dan|dneva|dnevi|dni}  picks the word that
// goes with part 1. {1=} puts the part back as it is, such as the title of a book. The order of the words is that of `plurals` below.
// "English @@ selector => translation" is for a text that means something else inside that element.
// Texts of the person (names, notes) stay as they are: mark their element with translate="no".
//
// To add a language: add it to `languages` with its flag, and write its file. The pages need no change.
window.lifeLanguage = (() => {
'use strict'
const languages = {
  en: { name: 'English', flag: '<path fill="#012169" d="M0 0h60v40H0z"/><path stroke="#fff" stroke-width="8" d="M0 0l60 40M60 0L0 40"/><path stroke="#c8102e" stroke-width="3.5" d="M0 0l60 40M60 0L0 40"/><path stroke="#fff" stroke-width="13" d="M30 0v40M0 20h60"/><path stroke="#c8102e" stroke-width="8" d="M30 0v40M0 20h60"/>' },
  sl: { name: 'Slovenščina', plurals: ['one', 'two', 'few', 'other'], flag: '<path fill="#fff" d="M0 0h60v40H0z"/><path fill="#005da4" d="M0 13.3h60V40H0z"/><path fill="#ed1c24" d="M0 26.7h60V40H0z"/><path fill="#005da4" stroke="#ed1c24" stroke-width="1.5" d="M10 7h13v10q0 7-6.5 10Q10 24 10 17z"/><path fill="#fff" d="M11.2 19l2.4-3.5 1 1 1.9-3.5 1.9 3.5 1-1 2.4 3.5q-1.3 4-5.3 6-4-2-5.3-6z"/><path fill="#ffdd00" d="M13.6 9h1.5v1.5h-1.5zM17.9 9h1.5v1.5h-1.5zM15.750 11h1.5v1.5h-1.5z"/>' },
  de: { name: 'Deutsch', plurals: ['one', 'other'], flag: '<path d="M0 0h60v13.4H0z"/><path fill="#d00" d="M0 13.3h60v13.4H0z"/><path fill="#ffce00" d="M0 26.7h60V40H0z"/>' },
  es: { name: 'Español', plurals: ['one', 'other'], flag: '<path fill="#aa151b" d="M0 0h60v40H0z"/><path fill="#f1bf00" d="M0 10h60v20H0z"/><path fill="#aa151b" d="M14 15h9v6q0 4-4.5 5-4.5-1-4.5-5z"/><path fill="#aa151b" d="M15 12h7v2h-7zM10.5 14h2v12h-2zM24.5 14h2v12h-2z"/>' },
  fr: { name: 'Français', plurals: ['one', 'other'], flag: '<path fill="#fff" d="M0 0h60v40H0z"/><path fill="#002654" d="M0 0h20v40H0z"/><path fill="#ce1126" d="M40 0h20v40H40z"/>' }
}
const KEY = 'lifealpha-language', NEW = 'lifealpha-language-new'   // NEW: chosen here, and not yet saved in the account
const read = key => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* storage is off */ } }
const known = code => Object.hasOwn(languages, code ?? '')
// Without a choice, the first language of the browser that LifeAlpha has.
const fromBrowser = () => (navigator.languages ?? [navigator.language]).map(tag => String(tag).slice(0, 2).toLowerCase()).find(known) ?? 'en'
let code = known(read(KEY)) ? read(KEY) : fromBrowser()

// ---------- translating one text ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const month = [...LONG_MONTHS, 'Sept', ...MONTHS].join('|')
const words = {}       // language -> { exact, patterns, inside }
const missing = new Set(), partly = new Set()   // for the tests: texts without a translation, and parts of a text without one
let cache = new Map(), rules = null
const PARTS = { '#': '([+−-]?\\d(?:[\\d.,:]*\\d)?)', '@': `(\\d{1,2} (?:${month})(?: \\d{4})?)`, '{}': '(.+?)' }
const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Called by language-<code>.js.
function add(language, text) {
  const exact = new Map(), patterns = [], inside = new Map()
  for (const line of text.split('\n')) {
    const at = line.indexOf(' => ')
    if (at < 0 || line.startsWith('//')) continue
    const [english, selector] = line.slice(0, at).split(' @@ '), translation = line.slice(at + 4)
    if (selector) { inside.set(english, [...inside.get(english) ?? [], { selector, translation }]); continue }
    const parts = english.split(/(#|@|\{\})/)
    if (parts.length === 1) { exact.set(english, translation); continue }
    patterns.push({ translation, literal: parts.filter((_, i) => i % 2 === 0).sort((a, b) => b.length - a.length)[0], size: english.replace(/#|@|\{\}/g, '').length, dotted: english.includes(' · '),
      test: new RegExp('^' + parts.map(part => PARTS[part] ?? escapePattern(part)).join('') + '$', 's') })
  }
  patterns.sort((a, b) => b.size - a.size)   // the most specific one first
  words[language] = { exact, patterns, inside }
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], LONG_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const calendar = (options, date) => new Intl.DateTimeFormat(code, { timeZone: 'UTC', ...options }).format(date)
const inMonth = (month, day = 1, year = 2024) => new Date(Date.UTC(year, month, day))
const monthOf = name => MONTHS.indexOf(name.slice(0, 3))
const dateParts = new RegExp(`\\b(?:(\\d{1,2}) (${month})(?: (\\d{4}))?|(${month})(?: (\\d{4}|\\d{2}))?)(?![\\w])|\\b(${[...LONG_DAYS, ...DAYS].join('|')})\\b|\\d+(?:\\.\\d+){2,}|\\d{1,2}:\\d{2}|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?`, 'g')
function number(text) {
  if (/:|\..*\./.test(text)) return text   // a time or a version
  const decimals = text.split('.')[1]?.length ?? 0
  if (!decimals && !text.includes(',')) return text   // years and codes stay as they are
  return new Intl.NumberFormat(code, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(text.replaceAll(',', '')))
}
// Dates and numbers the way this language writes them. null: the text has other words too.
function figures(text) {
  let rest = text.replace(dateParts, '')
  if (/\p{L}{2}/u.test(rest)) return null
  return text.replace(dateParts, (all, day, name, year, onlyMonth, onlyYear, weekday) => {
    if (weekday) return calendar({ weekday: weekday.length > 3 ? 'long' : 'short' }, inMonth(0, 1 + DAYS.indexOf(weekday.slice(0, 3))))
    if (day) return calendar({ day: 'numeric', month: name.length > 4 ? 'long' : 'short', ...(year ? { year: 'numeric' } : {}) }, inMonth(monthOf(name), Number(day), Number(year ?? 2024)))
    if (onlyMonth) return calendar({ month: onlyMonth.length > 4 ? 'long' : 'short' }, inMonth(monthOf(onlyMonth))) + (onlyYear ? ' ' + onlyYear : '')
    return number(all)
  })
}
function fill(translation, parts) {
  let next = 0
  return translation.replace(/\{(\d*)(=?)((?:\|[^|}]*)*)\}/g, (_, index, same, forms) => {
    const part = parts[index ? index - 1 : next++] ?? ''
    if (same) return part
    if (!forms) return translate(part, true)
    const plain = part.replace(/[^\d.]/g, '').replace(/\.$/, ''), decimals = plain.split('.')[1]?.length ?? 0, options = forms.slice(1).split('|')
    rules ??= {}
    rules[decimals] ??= new Intl.PluralRules(code, { minimumFractionDigits: decimals })
    return options[languages[code].plurals.indexOf(rules[decimals].select(Number(plain)))] ?? options.at(-1)
  })
}
// The translation, or null when there is none.
function find(text) {
  const { exact, patterns } = words[code]
  if (exact.has(text)) return exact.get(text)
  const plain = figures(text)
  if (plain !== null) return plain
  const match = dotted => {
    for (const { test, literal, translation, dotted: hasDot } of patterns) {
      const parts = hasDot === dotted && text.includes(literal) && test.exec(text)
      if (parts) return fill(translation, parts.slice(1))
    }
    return null
  }
  // Several texts in one: each is translated on its own.
  const split = (separator, all) => {
    const parts = text.split(separator)
    if (parts.length < 2) return null
    const found = parts.map(part => find(part.trim()))
    if (all ? found.includes(null) : found.every(part => part === null)) return null
    parts.forEach((part, i) => { if (found[i] === null) missing.add(part.trim()) })
    return found.map((part, i) => part ?? parts[i]).join(typeof separator === 'string' ? separator : ' ')
  }
  // Signs and pictures around the words stay: "+ Add goal", "🚀 Work", "(4 days)".
  const within = pattern => {
    const [, before = '', middle = '', after = ''] = pattern.exec(text) ?? []
    const found = middle && middle !== text ? find(middle) : null
    return found === null ? null : before + found + after
  }
  return within(/^(· )?(.*?)( ·)?$/s) ?? match(true) ?? split(' · ') ?? match(false) ?? split('\n') ?? split('; ') ?? split(/(?<=[.!?]) (?=\p{Lu}|\d)/u) ??
    split(' – ', true) ?? split(', ', true) ?? split(': ', true) ??
    within(/^([^\p{L}\d]+)(.*)()$/su) ?? within(/^()(.*?)([^\p{L}\d]+)$/su)
}
function translate(text, inside = false) {
  if (code === 'en' || !words[code] || typeof text !== 'string') return text
  const key = text.trim().replace(/\s+/g, ' ')
  if (!key || !/[\p{L}\d]/u.test(key)) return text
  if (!cache.has(key)) {
    if (cache.size > 8000) cache.clear()
    const found = find(key)
    if (found === null) (inside ? partly : missing).add(key)
    cache.set(key, found)
  }
  const found = cache.get(key)
  return found === null ? text : text.match(/^\s*/)[0] + found + text.match(/\s*$/)[0]
}

// ---------- translating the page ----------
const ATTRIBUTES = ['title', 'aria-label', 'aria-description', 'placeholder', 'alt', 'label', 'aria-valuetext']
const SKIP = 'script,style,textarea,code,[translate=no],.activity-code'
const shown = new WeakMap(), keep = node => { shown.get(node) ?? shown.set(node, {}); return shown.get(node) }
function showText(node) {
  const saved = shown.get(node)
  if (saved?.text && saved.text.shown === node.data) return
  const english = node.data, special = words[code].inside.get(english.trim())?.find(({ selector }) => node.parentElement?.closest(selector))
  const result = special ? english.replace(english.trim(), () => special.translation) : translate(english)
  if (result === english) { if (saved) saved.text = null; return }
  const option = node.parentElement?.closest('option')
  if (option && !option.hasAttribute('value')) option.setAttribute('value', option.value)   // its text was also its value
  keep(node).text = { english, shown: result }
  node.data = result
}
function showAttribute(element, name) {
  const value = element.getAttribute(name), saved = shown.get(element)
  if (!value || saved?.[name]?.shown === value) return
  const result = translate(value)
  if (result === value) { if (saved) saved[name] = null; return }
  keep(element)[name] = { english: value, shown: result }
  element.setAttribute(name, result)
}
function each(root, onText, onAttribute) {
  if (root.nodeType === 3) { if (root.parentElement && !root.parentElement.closest(SKIP)) onText(root); return }
  if (root.nodeType !== 1 || root.closest(SKIP)) return
  const walker = document.createTreeWalker(root, 5, node => node.nodeType === 1 && node.matches(SKIP) ? 2 : 1)
  for (let node = root; node; node = walker.nextNode()) {
    if (node.nodeType === 3) onText(node)
    else for (const name of ATTRIBUTES) if (node.hasAttribute(name)) onAttribute(node, name)
  }
}
const observer = new MutationObserver(changes => {
  for (const { type, target, addedNodes, attributeName } of changes) {
    if (type === 'childList') { for (const node of addedNodes) if (node.isConnected) each(node, showText, showAttribute) }
    else if (type === 'characterData') each(target, showText, showAttribute)
    else if (!target.closest(SKIP)) showAttribute(target, attributeName)
  }
})
function restore() {
  observer.disconnect()
  each(document.documentElement, node => {
    const saved = shown.get(node)?.text
    if (saved?.shown === node.data) node.data = saved.english
  }, (element, name) => {
    const saved = shown.get(element)?.[name]
    if (saved?.shown === element.getAttribute(name)) element.setAttribute(name, saved.english)
  })
}
// What the page itself wrote into an element, whatever the language. For code that reads a text back.
function source(element) {
  let text = ''
  const walker = document.createTreeWalker(element, 4)
  while (walker.nextNode()) {
    const node = walker.currentNode, saved = shown.get(node)?.text
    text += saved?.shown === node.data ? saved.english : node.data
  }
  return text
}

// Texts drawn in charts (not while their canvas has translate = false, for names), and the browser's own questions.
for (const name of ['fillText', 'strokeText', 'measureText']) {
  const draw = CanvasRenderingContext2D.prototype[name]
  CanvasRenderingContext2D.prototype[name] = function (text, ...rest) { return draw.call(this, this.canvas?.translate === false ? text : translate(text), ...rest) }
}
for (const name of ['confirm', 'alert']) {
  const ask = window[name].bind(window)
  window[name] = text => ask(translate(text))
}

// ---------- choosing ----------
const files = {}
const file = language => files[language] ??= new Promise((resolve, reject) => {
  const script = document.createElement('script')
  script.src = 'language-' + language + '.js'
  script.onload = resolve
  script.onerror = () => { delete files[language]; script.remove(); reject(new Error('No file for ' + language)) }
  document.head.append(script)
})
let turn = 0
async function show(language) {
  const mine = ++turn
  if (language !== 'en') await file(language)
  if (mine !== turn) return
  restore()
  code = language; cache = new Map(); rules = null
  document.documentElement.lang = code
  if (code !== 'en') {
    each(document.documentElement, showText, showAttribute)
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES })
  }
  markPickers()
  dispatchEvent(new Event('resize'))   // charts draw their texts again
}
let saveToAccount = null
async function choose(language) {
  if (!known(language)) return
  try { await show(language) } catch (error) { console.warn('Language not loaded', error); return }
  write(KEY, language); write(NEW, '1')
  await toAccount()
}
async function toAccount() {
  if (!saveToAccount || !read(NEW)) return
  try { await saveToAccount(code); write(NEW, null) } catch (error) { console.warn('Language not saved in the account yet', error) }
}
// The account remembers the language for the other devices. A choice just made in this browser is newer.
async function useAccount(language, save) {
  saveToAccount = save
  if (read(NEW)) return toAccount()
  if (!known(language) || language === code) return
  write(KEY, language)
  try { await show(language) } catch (error) { console.warn('Language not loaded', error) }
}
// Every <button data-language> shows the flag and name of the language, and opens the list of languages.
// The flags are drawn here: Windows shows no flags for the flag emoji.
const STYLE = `
[data-language],.language-menu button{display:inline-flex;align-items:center;gap:8px;font:inherit;font-size:14px;color:inherit;cursor:pointer}
[data-language]{min-height:36px;padding:4px 10px;border:1px solid var(--line,#ccd5cf);border-radius:9px;background:var(--card,#fff)}
[data-language]::after{content:"";width:6px;height:6px;margin:-3px 2px 0;border:solid;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.language-flag{flex:none;width:24px;height:16px;border-radius:3px;box-shadow:0 0 0 1px #0003}
.language-menu{position:fixed;z-index:9999;display:grid;gap:2px;min-width:180px;max-height:calc(100vh - 16px);overflow:auto;box-sizing:border-box;padding:6px;border:1px solid var(--line,#ccd5cf);border-radius:12px;background:var(--card,#fff);color:var(--ink,#17231d);box-shadow:0 12px 32px #0003}
.language-menu button{min-height:42px;padding:6px 10px;border:0;border-radius:8px;background:none;text-align:left}
.language-menu button:hover,.language-menu button:focus-visible{background:color-mix(in srgb,currentColor 9%,transparent)}
.language-menu [aria-checked=true]{font-weight:700}
.language-menu [aria-checked=true]::after{content:"✓";margin-left:auto}
@media(max-width:520px){header [data-language]{padding:4px 7px}header [data-language] .language-name{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}header [data-language]::after{display:none}}`
function flagAndName(value) {
  const flag = new Image(), name = document.createElement('span')
  flag.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40">' + languages[value].flag + '</svg>')
  flag.alt = ''; flag.className = 'language-flag'
  name.textContent = languages[value].name; name.className = 'language-name'; name.lang = value; name.setAttribute('translate', 'no')
  return [flag, name]
}
function markPickers() {
  for (const picker of document.querySelectorAll('[data-language]')) { picker.replaceChildren(...flagAndName(code)); picker.dataset.language = code }
}
let closeMenu = null
function openMenu(picker) {
  const menu = document.createElement('div'), stop = new AbortController(), signal = stop.signal
  menu.className = 'language-menu'; menu.setAttribute('role', 'menu')
  menu.append(...Object.keys(languages).map(value => {
    const item = document.createElement('button')
    item.type = 'button'; item.value = value; item.setAttribute('role', 'menuitemradio'); item.setAttribute('aria-checked', value === code)
    item.append(...flagAndName(value))
    item.addEventListener('click', () => { closeMenu(true); choose(value) })
    return item
  }))
  closeMenu = focus => { closeMenu = null; stop.abort(); menu.remove(); picker.setAttribute('aria-expanded', 'false'); if (focus) picker.focus() }
  document.body.append(menu); picker.setAttribute('aria-expanded', 'true')
  const box = picker.getBoundingClientRect(), below = box.bottom + 6
  menu.style.left = Math.max(8, Math.min(box.left, innerWidth - menu.offsetWidth - 8)) + 'px'
  menu.style.top = Math.max(8, below + menu.offsetHeight > innerHeight - 8 ? box.top - menu.offsetHeight - 6 : below) + 'px'
  menu.querySelector('[aria-checked=true]').focus({ preventScroll: true })
  menu.addEventListener('keydown', event => {
    const items = [...menu.children], at = items.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key]
    if (to !== undefined) { event.preventDefault(); items.at(to % items.length).focus() }
    else if (event.key === 'Escape' || event.key === 'Tab') { event.stopPropagation(); if (event.key === 'Escape') event.preventDefault(); closeMenu(true) }
  })
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target) && !picker.contains(event.target)) closeMenu() }, { signal, capture: true })
  addEventListener('scroll', event => { if (event.target !== menu) closeMenu() }, { signal, capture: true })
  addEventListener('resize', () => closeMenu(), { signal })
}
function pickers() {
  const style = document.createElement('style')
  style.textContent = STYLE
  document.head.prepend(style)
  markPickers()
  for (const picker of document.querySelectorAll('[data-language]')) {
    picker.setAttribute('aria-haspopup', 'menu'); picker.setAttribute('aria-expanded', 'false')
    picker.addEventListener('click', () => { if (closeMenu) closeMenu(true); else openMenu(picker) })
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pickers); else pickers()

if (code !== 'en') {
  // The page stays hidden for the moment it takes to load the language, so that no English flashes by.
  const style = document.createElement('style')
  style.textContent = 'body{visibility:hidden!important}'
  document.head.append(style)
  const reveal = () => style.remove()
  setTimeout(reveal, 3000)
  const wanted = code
  code = 'en'
  show(wanted).catch(error => console.warn('Shown in English', error)).finally(reveal)
}
return { add, choose, useAccount, source, translate, languages, missing, partly, get code() { return code },
  // For dates and times in the style of this person: the chosen language, or with English the browser's own.
  get locale() { return code === 'en' ? [] : code } }
})()
