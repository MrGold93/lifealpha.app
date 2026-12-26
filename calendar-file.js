// Reads a calendar file (.ics), as Google, Apple and Outlook calendars export it, and says which half hours its events cover.
// The file is read in the browser and is not sent or kept.
window.lifeCalendar = (() => {
'use strict'
const HALF = 30 * 6e4, WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], MANY = 4000   // MANY: repeats looked at per event
const clocks = new Map()   // time zone -> a clock that shows its local time

// The moment a clock in `zone` shows this local time. A zone the browser does not know counts as the one of this device.
function instant([y, m, d, h, min, s], zone) {
  const here = () => new Date(y, m, d, h, min, s).getTime()
  if (!zone) return here()
  if (!clocks.has(zone)) {
    let clock = null
    try { clock = new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }) } catch { /* An own name, such as those of Outlook. */ }
    clocks.set(zone, clock)
  }
  const clock = clocks.get(zone)
  if (!clock) return here()
  const wanted = Date.UTC(y, m, d, h, min, s), shown = time => { const p = Object.fromEntries(clock.formatToParts(time).map(({ type, value }) => [type, Number(value)])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) }
  let time = wanted
  for (let i = 0; i < 2; i++) time += wanted - shown(time)
  return time
}
// 20261224T090000Z or 20261224: the parts of the local time, its zone, and whether it is a whole day
function moment(value, zone) {
  const [, y, m, d, h, min, s, utc] = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/) ?? []
  return y ? { parts: [y, m - 1, d, h ?? 0, min ?? 0, s ?? 0].map(Number), zone: utc ? 'UTC' : zone, whole: h === undefined } : null
}
const at = ({ parts, zone }) => instant(parts, zone)
const later = ({ parts, ...rest }, days) => { const [y, m, d, ...time] = parts, day = new Date(Date.UTC(y, m, d + days)); return { ...rest, parts: [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), ...time] } }
function length(text) {
  const [, w, d, h, m, s] = text.match(/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) ?? []
  return ((((Number(w ?? 0) * 7 + Number(d ?? 0)) * 24 + Number(h ?? 0)) * 60 + Number(m ?? 0)) * 60 + Number(s ?? 0)) * 1000
}

// Every event of the file with a start and an end. Whole days, cancelled events and those shown as free are left out.
function read(text) {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('This is not a calendar file.')
  const events = []
  let event = null, inside = 0
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const [, name, options, value] = line.match(/^([\w-]+)((?:;[^:";]+=(?:"[^"]*"|[^:;"]*))*):(.*)$/) ?? []
    if (!name) continue
    const key = name.toUpperCase(), zone = options.match(/;TZID="?([^";:]+)"?/i)?.[1]
    if (key === 'BEGIN' && value === 'VEVENT') { event = { skip: [] }; inside = 0; continue }
    if (!event) continue
    if (key === 'BEGIN') inside++; else if (key === 'END' && value !== 'VEVENT') inside--
    else if (key === 'END') { events.push(event); event = null }
    else if (inside) continue   // an alarm of the event
    else if (key === 'SUMMARY') event.title = value.replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1').trim()
    else if (key === 'UID') event.uid = value
    else if (key === 'DTSTART') event.start = moment(value, zone)
    else if (key === 'DTEND') event.end = moment(value, zone)
    else if (key === 'DURATION') event.duration = length(value)
    else if (key === 'RECURRENCE-ID') event.instead = moment(value, zone)
    else if (key === 'EXDATE') event.skip.push(...value.split(',').map(v => moment(v, zone)).filter(Boolean).map(at))
    else if (key === 'RRULE') event.rule = Object.fromEntries(value.split(';').map(part => part.split('=')))
    else if (key === 'STATUS') event.cancelled = value === 'CANCELLED'
    else if (key === 'TRANSP') event.free = value === 'TRANSPARENT'
  }
  return events.filter(e => e.start && !e.start.whole)
}
// The starts of an event before `until`: once, daily or weekly. Of rarer repeats only the first one counts.
function starts(event, until) {
  const rule = event.rule, first = at(event.start)
  if (!rule || !['DAILY', 'WEEKLY'].includes(rule.FREQ)) return [first]
  const list = [], step = Math.max(1, Number(rule.INTERVAL) || 1), weekly = rule.FREQ === 'WEEKLY', [y, m, d] = event.start.parts, weekday = new Date(Date.UTC(y, m, d)).getUTCDay()
  const days = rule.BYDAY?.split(',').map(day => WEEKDAYS.indexOf(day.slice(-2))) ?? (weekly ? [weekday] : null), monday = (weekday + 6) % 7
  const limit = rule.UNTIL ? moment(rule.UNTIL, event.start.zone) : null, last = limit ? at(limit.whole ? later(limit, 1) : limit) : Infinity
  for (let i = 0; i < MANY && list.length < (Number(rule.COUNT) || Infinity); i++) {
    if (weekly ? Math.floor((i + monday) / 7) % step : i % step) continue
    if (days && !days.includes((weekday + i) % 7)) continue
    const start = at(later(event.start, i))
    if (start > last || start >= until) break
    list.push(start)
  }
  return list
}
// The events between two moments: [{ title, from, to }], the time in milliseconds
function between(events, from, to) {
  const moved = new Set(events.filter(e => e.instead).map(e => e.uid + ' ' + at(e.instead)))
  return events.flatMap(event => {
    if (event.cancelled || event.free) return []
    const lasts = event.end ? at(event.end) - at(event.start) : event.duration ?? 0
    return starts(event, to).filter(start => start + lasts > from && !event.skip.includes(start) && (event.instead || !moved.has(event.uid + ' ' + start)))
      .map(start => ({ title: event.title || 'Without a title', from: start, to: start + lasts }))
  }).filter(e => e.to > e.from).sort((a, b) => a.from - b.from)
}
// The half hours of one day, midnight at `begins`, that events cover by at least half. letterOf(title) says what an event is.
function slots(list, begins, letterOf) {
  return Array.from({ length: 48 }, (_, i) => {
    const from = begins(i), to = from + HALF
    let best = '-', most = HALF / 2 - 1
    for (const event of list) { const share = Math.min(to, event.to) - Math.max(from, event.from), letter = share > most ? letterOf(event.title) : null; if (letter) { best = letter; most = share } }
    return best
  }).join('')
}
return { read, between, slots }
})()
