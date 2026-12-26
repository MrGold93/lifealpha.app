// A daily reminder as a calendar entry, made on the device and sent nowhere.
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
function save(blob, name) { const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10000) }
return { calendar, save }
})()
