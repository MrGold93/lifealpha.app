// A picture of one's profile to share: the character, the rank, level and XP, and the 90-day score.
// It is drawn on the device and sent nowhere. The person sees it first, and shares or saves it.
window.lifeShare = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="shareDialog" aria-labelledby="shareTitle"><div class="dialog-inner">
  <h2 id="shareTitle">Share your profile</h2>
  <div class="share-stage"><img id="sharePicture" alt="Your profile picture to share"></div>
  <div class="share-shapes" id="shareShapes" role="group" aria-label="Shape"><button type="button" class="btn" data-shape="post" aria-pressed="true">Post</button><button type="button" class="btn" data-shape="story" aria-pressed="false">Story</button><button type="button" class="btn" data-shape="wide" aria-pressed="false">Wide</button></div>
  <label class="share-name">Name on the picture <input id="shareName" type="text" maxlength="30" autocomplete="off" placeholder="Optional"></label>
  <p class="small" id="shareNote" role="status"></p>
  <div class="dialog-footer"><button class="btn" type="button" id="closeShare">Close</button><button class="btn" type="button" id="shareSave">Save picture</button><button class="btn primary" type="button" id="shareSend">Share</button></div></div></dialog>`)
const el = id => document.getElementById(id)
const shapes = { post: [1080, 1350], story: [1080, 1920], wide: [1200, 630] }
const serif = 'Georgia, serif', sans = '"Segoe UI", system-ui, sans-serif'
const tiers = { gold: ['#f6e3a1', '#d4a93c', '#f9ebb8', '#33270a'], silver: ['#dfe5e9', '#b3bec6', '#e8edf0', '#20262b'], bronze: ['#edc9a8', '#bd8155', '#f2d6bd', '#321c0c'], none: ['#3c5a52', '#2c4740', '#3c5a52', '#e8f2ec'] }
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })

// data: { character: { look, pins } or null, score, tier, days, streak, rank, provisional, level, xp, progress }. In plain mode only score, days and streak.
async function draw(shape, data, name) {
  const [W, H] = shapes[shape], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
  canvas.width = W; canvas.height = H
  // Text in the largest size up to `size` that fits. Canvas texts are translated by languages.js.
  const text = (words, x, y, size, max, { colour = '#fff', font = sans, weight = 400, align = 'left' } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`
    const wide = ctx.measureText(words).width
    if (wide > max) ctx.font = `${weight} ${size * max / wide}px ${font}`
    ctx.fillStyle = colour; ctx.textAlign = align; ctx.fillText(words, x, y)
  }
  // A person's own name stays as it is typed, in every language.
  const title = (x, y, size, max, align) => { canvas.translate = !name; text(name || 'LifeAlpha', x, y, size, max, { font: serif, align, colour: name ? '#fff' : '#cce7b3' }); canvas.translate = true }
  const box = (x, y, w, h, r, fill) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill() }
  const slope = (x, y, w, h, colours) => { const g = ctx.createLinearGradient(x, y, x + w, y + h); colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c)); return g }

  // ---------- the landscape of the level card ----------
  const wide = shape === 'wide', centre = wide ? 850 : W / 2, ground = { post: 1100, story: 1420, wide: H }[shape]
  ctx.fillStyle = slope(0, 0, W * .6, H, ['#183d35', '#225b55', '#58877d']); ctx.fillRect(0, 0, W, H)
  const sunX = centre + (wide ? 175 : 285), sunY = ground - (wide ? 370 : 610), glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, wide ? 230 : 380)
  glow.addColorStop(0, '#ffe0a366'); glow.addColorStop(1, '#ffe0a300'); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H)
  ctx.beginPath(); ctx.arc(sunX, sunY, wide ? 62 : 104, 0, 7); ctx.fillStyle = '#ffdf9e'; ctx.fill()
  const hills = (fill, points) => { const left = wide ? 380 : 0, span = W - left, high = wide ? 420 : 700; ctx.beginPath(); ctx.moveTo(left, H); for (const [x, y] of points) ctx.lineTo(left + x * span, ground - y * high); ctx.lineTo(W, H); ctx.fillStyle = fill; ctx.fill() }
  hills('#327165', [[0, wide ? 0 : .3], [.2, .72], [.28, .55], [.38, .82], [.55, .45], [.78, .7], [.86, .58], [1, .95]])
  hills(slope(0, ground - 500, W, 500, ['#2b7667', '#0e302b']), [[0, wide ? 0 : .12], [.13, .45], [.26, .2], [.42, .5], [.6, .16], [.84, .55], [1, .3]])

  // ---------- the character ----------
  if (data.character) {
    const person = document.createElement('canvas'), size = { post: 1.62, story: 1.75, wide: 1.06 }[shape]
    window.figures.mountCharacter(person, { ...data.character.look, scale: size }, data.character.pins)
    ctx.save(); ctx.shadowColor = '#0006'; ctx.shadowBlur = 40
    ctx.drawImage(person, centre - 360 * size, ground - 580 * size, 720 * size, 580 * size); ctx.restore()
  }

  // ---------- the results ----------
  const plate = (x, y, w, h) => {
    const [a, b, c, ink] = tiers[data.tier || 'none']
    ctx.save(); ctx.shadowColor = '#0007'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8; box(x, y, w, h, 28, slope(x, y, w, h, [a, b, c])); ctx.restore()
    text(data.score === null ? '—' : String(data.score), x + w / 2, y + h * .65, h * .6, w * .86, { colour: ink, weight: 800, align: 'center' })
    text('90-day score', x + w / 2, y + h * .87, h * .125, w * .86, { colour: ink, weight: 700, align: 'center' })
  }
  const badge = async (x, y, w) => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.lifeRanks.badge(data.rank).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${w * 1.1}" `))
    await image.decode(); ctx.drawImage(image, x, y, w, w * .55)
  }
  const pale = '#d6e8df', gold = '#ffdc91'
  // The rank with its badge. Without a rank yet, or in plain mode, the days take its place.
  const standing = async (x, y, w, high) => {
    if (!data.rank) { text(number(data.days), x, y + high * .62, high * .72, w, { font: serif }); text(data.days === 1 ? 'full day logged' : 'full days logged', x, y + high * .95, high * .24, w, { colour: pale }); return }
    const wide = high / .55
    await badge(x, y, wide)
    text(data.provisional ? 'Provisional rank' : 'Rank', x + wide + 24, y + high * .34, high * .22, w - wide - 24, { colour: gold, weight: 600 })
    text(window.lifeRanks.ranks[data.rank - 1].name, x + wide + 24, y + high * .76, high * .4, w - wide - 24, { font: serif })
  }
  const progress = (x, y, w, size) => {
    if (data.level === null) { text(`${number(data.streak)} days in a row at best`, x, y + size, size * .8, w, { colour: pale }); return }
    text(`Level ${data.level}`, x, y + size, size, w * .45, { weight: 700 })
    text(`${number(data.xp)} XP`, x + w, y + size, size, w * .5, { weight: 700, align: 'right', colour: gold })
    box(x, y + size * 1.4, w, size * .42, size, '#0b1c18b3'); box(x, y + size * 1.4, Math.max(size * .42, w * data.progress), size * .42, size, gold)
    if (data.rank) text(`${number(data.days)} days logged`, x, y + size * 2.65, size * .68, w, { colour: pale })
  }
  if (wide) {
    ctx.fillStyle = slope(0, 0, 720, 0, ['#12332cf2', '#12332c00']); ctx.fillRect(0, 0, 720, H)
    title(56, 92, 46, 500, 'left')
    plate(56, 130, 196, 190); await standing(56, 344, 440, 88); progress(56, 450, 440, 30)
    text('lifealpha.app', 56, 594, 24, 440, { colour: '#cce7b3' })
  } else {
    const top = shape === 'story' ? 1240 : 920, x = 56, w = W - 112
    ctx.fillStyle = slope(0, top - 160, 0, 260, ['#0d262000', '#0d2620e6']); ctx.fillRect(0, top - 160, W, 260)
    ctx.fillStyle = '#0d2620e6'; ctx.fillRect(0, top + 100, W, H)
    title(W / 2, shape === 'story' ? 330 : 112, 66, w, 'center')
    plate(x, top, 310, 300); await standing(x + 350, top + 4, w - 350, 128); progress(x + 350, top + 164, w - 350, 44)
    if (name) text('LifeAlpha', x, top + 370, 34, 400, { font: serif, colour: '#cce7b3' })
    text('lifealpha.app', name ? W - x : W / 2, top + 370, 30, 400, { colour: '#cce7b3', align: name ? 'right' : 'center' })
  }
  return canvas
}

// ---------- the dialog ----------
let shown = null, shape = 'post', picture = null, turn = 0
async function show() {
  const mine = ++turn, blob = await new Promise(async (resolve, reject) => { try { (await draw(shape, shown, el('shareName').value.trim())).toBlob(resolve, 'image/png') } catch (error) { reject(error) } })
  if (mine !== turn) return   // changed again in the meantime
  picture = new File([blob], `lifealpha-${shape}.png`, { type: 'image/png' })
  URL.revokeObjectURL(el('sharePicture').src)
  el('sharePicture').src = URL.createObjectURL(blob)
  el('shareSave').disabled = el('shareSend').disabled = false
  el('shareSend').hidden = !navigator.canShare?.({ files: [picture] })
  el('shareSave').classList.toggle('primary', el('shareSend').hidden)
}
function update() {
  el('shareSave').disabled = el('shareSend').disabled = true   // never the picture from before the change
  show().catch(() => { el('shareNote').textContent = 'The picture could not be made. Try again.' })
}
function open(data) {
  shown = data
  el('shareNote').textContent = data.score === null ? 'Log one full day to get your 90-day score.' : data.character ? 'Shows your character with its medals, rank, level, XP and 90-day score. Never what you did.' : 'Shows your 90-day score, full days and longest streak. Never what you did.'
  el('shareDialog').showModal()
  update()
}
el('shareShapes').addEventListener('click', event => {
  const button = event.target.closest('button')
  if (!button) return
  shape = button.dataset.shape
  for (const other of el('shareShapes').children) other.setAttribute('aria-pressed', String(other === button))
  update()
})
let typing = null
el('shareName').addEventListener('input', () => { el('shareSave').disabled = el('shareSend').disabled = true; clearTimeout(typing); typing = setTimeout(update, 250) })
el('shareSave').addEventListener('click', () => { window.lifeReminder.save(picture, picture.name); el('shareNote').textContent = 'Saved as a picture.' })
el('shareSend').addEventListener('click', async () => {
  try { await navigator.share({ files: [picture] }) } catch (error) { if (error.name !== 'AbortError') el('shareNote').textContent = 'Sharing did not work here. Save the picture instead.' }
})
el('closeShare').addEventListener('click', () => el('shareDialog').close())
el('shareDialog').addEventListener('click', event => { if (event.target === el('shareDialog')) el('shareDialog').close() })
return { draw, open }
})()
