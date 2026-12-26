// A daily reminder as a calendar entry, and a picture of one's progress to share. Both are made on the device and sent nowhere.
window.lifeReminder = (() => {
'use strict'
const two = n => String(n).padStart(2, '0')
// A calendar file that repeats every day at that local time, with an alarm. The phone's own quiet hours apply to it.
function calendar(time, address, now = new Date()) {
  const [hour, minute] = time.split(':').map(Number), day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), end = new Date(2000, 0, 1, hour, minute + 10)
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LifeAlpha//Reminder//EN', 'BEGIN:VEVENT', 'UID:daily-log@lifealpha.app', 'DTSTAMP:' + stamp,
    `DTSTART:${day}T${two(hour)}${two(minute)}00`, `DTEND:${end.getHours() * 60 + end.getMinutes() < hour * 60 + minute ? `${day}T235900` : `${day}T${two(end.getHours())}${two(end.getMinutes())}00`}`, 'RRULE:FREQ=DAILY',
    'SUMMARY:Log your day', 'DESCRIPTION:' + address, 'URL:' + address, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Log your day', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
// The picture holds counts only: no activity, no hours, no rating, no name.
function card({ level, days, streak }, texts) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'); canvas.width = 1200; canvas.height = 630
  const back = ctx.createLinearGradient(0, 0, 1200, 630); back.addColorStop(0, '#12271f'); back.addColorStop(1, '#24664e')
  ctx.fillStyle = back; ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = '#cce7b3'; ctx.font = '40px Georgia, serif'; ctx.fillText('LifeAlpha', 80, 110)
  const facts = [[days.toLocaleString('en-GB'), texts.days], [streak.toLocaleString('en-GB'), texts.streak], ...(level ? [[String(level), texts.level]] : [])], width = 1040 / facts.length
  facts.forEach(([number, name], i) => {
    ctx.fillStyle = '#fff'; ctx.font = `${number.length > 4 ? 110 : 150}px Georgia, serif`; ctx.fillText(number, 80 + i * width, 360, width - 30)
    ctx.fillStyle = '#d4e3d8'; ctx.font = '600 32px "Segoe UI", system-ui, sans-serif'; ctx.fillText(name, 80 + i * width, 420, width - 30)
  })
  ctx.fillStyle = '#cce7b3'; ctx.font = '30px "Segoe UI", system-ui, sans-serif'; ctx.fillText('lifealpha.app', 80, 560)
  return canvas
}
function save(blob, name) { const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10000) }
return { calendar, card, save }
})()
