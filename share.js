// A picture of one's profile to share: the character, the rank, level and XP, and the 90-day score.
// It is drawn on the device and sent nowhere. The person sees it first, and shares or saves it.
window.lifeShare = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="shareDialog" aria-labelledby="shareTitle"><div class="dialog-inner">
  <h2 id="shareTitle">Share your profile</h2>
  <div class="share-stage"><img id="sharePicture" alt="Your profile picture to share"></div>
  <div class="share-shapes" id="shareShapes" role="group" aria-label="Shape"><button type="button" class="btn" data-shape="post" aria-pressed="true">Post</button><button type="button" class="btn" data-shape="story" aria-pressed="false">Story</button><button type="button" class="btn" data-shape="wide" aria-pressed="false">Wide</button></div>
  <label class="share-name">Name on the picture <input id="shareName" type="text" maxlength="30" autocomplete="off" placeholder="Optional"></label>
  <p class="small" id="shareColour"></p>
  <p class="small" id="shareNote" role="status"></p>
  <div class="dialog-footer"><button class="btn" type="button" id="closeShare">Close</button><button class="btn" type="button" id="shareSave">Save picture</button><button class="btn primary" type="button" id="shareSend">Share</button></div></div></dialog>`)
const el = id => document.getElementById(id)
const shapes = { post: [1080, 1350], story: [1080, 1920], wide: [1200, 630] }
const serif = 'Georgia, serif', sans = '"Segoe UI", system-ui, sans-serif'
// Light, middle and bright metal.
const tiers = { gold: ['#fdf0b5', '#d9ab38', '#ffe9a0'], silver: ['#ffffff', '#a9b8c3', '#eef3f6'], bronze: ['#ffdcb8', '#c98652', '#f6cfa8'], none: ['#a9c9bb', '#5f8a7b', '#a9c9bb'] }
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })

// The picture is a player card: a metal frame in the colour of the score, the character, and the rank beside it, and the
// 90-day score with level and XP on a panel of their own, so that nothing lies over anything else. The score alone decides the colour.
// data: { character: { look, pins } or null, score, tier, silver and gold (the scores that earn them), days, streak, rank, provisional, level, xp, xpLeft, progress }. In plain mode only score, days and streak.
async function draw(shape, data, name) {
  const [W, H] = shapes[shape], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), wide = shape === 'wide'
  canvas.width = W; canvas.height = H
  const [light, middle, bright] = tiers[data.tier || 'none'], pale = '#c9ddd2', gold = '#ffdc91', deep = '#0c211c'
  // Text in the largest size up to `size` that fits. Canvas texts are translated by languages.js.
  const text = (words, x, y, size, max, { colour = '#fff', font = sans, weight = 400, align = 'left' } = {}) => {
    ctx.font = `${weight} ${size}px ${font}`
    const long = ctx.measureText(words).width
    if (long > max) ctx.font = `${weight} ${size * max / long}px ${font}`
    ctx.fillStyle = colour; ctx.textAlign = align; ctx.fillText(words, x, y)
  }
  const box = (x, y, w, h, r, fill) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill() }
  const slope = (x, y, w, h, colours) => { const g = ctx.createLinearGradient(x, y, x + w, y + h); colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c)); return g }
  const glow = (x, y, r, colour) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, colour + '66'); g.addColorStop(1, colour + '00'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r) }

  // ---------- where everything goes ----------
  const card = { post: { x: 40, y: 40, w: 1000, h: 1206 }, story: { x: 50, y: 290, w: 980, h: 1330 }, wide: { x: 24, y: 24, w: 1152, h: 582 } }[shape]
  const right = card.x + card.w, bottom = card.y + card.h, edge = wide ? 7 : 10, k = wide ? .74 : 1, plain = !data.character, scored = data.score !== null
  const height = name ? 386 : 276, panel = wide ? { x: right - 420, y: card.y, w: 420, h: card.h } : { x: card.x, y: bottom - height, w: card.w, h: height }
  const scene = wide ? { w: card.w - panel.w, h: card.h } : { w: card.w, h: card.h - panel.h }, floor = card.y + scene.h
  const column = { x: card.x + 60 * k, w: 250 * k }, centre = card.x + scene.w * (plain ? .5 : .635)

  // ---------- the frame ----------
  ctx.fillStyle = slope(0, 0, W, H, ['#0a1b17', '#17362e', '#0a1b17']); ctx.fillRect(0, 0, W, H)
  if (!wide) glow(W / 2, card.y + card.h * .4, W * .8, middle)
  ctx.save(); ctx.shadowColor = '#000a'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 10
  box(card.x, card.y, card.w, card.h, 52 * k, slope(card.x, card.y, card.w, card.h, [light, middle, bright, middle, light])); ctx.restore()
  ctx.save(); ctx.beginPath(); ctx.roundRect(card.x + edge, card.y + edge, card.w - 2 * edge, card.h - 2 * edge, 52 * k - edge); ctx.clip()

  // ---------- the landscape of the level card ----------
  ctx.fillStyle = slope(card.x, card.y, scene.w, scene.h, ['#173c34', '#225b55', '#58877d']); ctx.fillRect(card.x, card.y, scene.w, scene.h)
  const sunX = card.x + scene.w * .9, sunY = card.y + scene.h * .19
  glow(sunX, sunY, scene.h * .5, '#ffe0a3'); ctx.beginPath(); ctx.arc(sunX, sunY, 74 * k, 0, 7); ctx.fillStyle = '#ffdf9e'; ctx.fill()
  const hills = (fill, points) => { ctx.beginPath(); ctx.moveTo(card.x, floor); for (const [x, y] of points) ctx.lineTo(card.x + x * scene.w, floor - y * scene.h); ctx.lineTo(card.x + scene.w, floor); ctx.fillStyle = fill; ctx.fill() }
  hills('#327165', [[0, .2], [.2, .42], [.3, .34], [.42, .56], [.55, .4], [.78, .58], [.86, .5], [1, .68]])
  hills(slope(0, floor - scene.h * .4, scene.w, scene.h * .4, ['#2b7667', '#0e302b']), [[0, .06], [.15, .27], [.28, .13], [.45, .32], [.62, .12], [.84, .36], [1, .22]])
  ctx.fillStyle = slope(card.x, 0, scene.w * .5, 0, ['#0c211ccc', '#0c211c00']); ctx.fillRect(card.x, card.y, scene.w * .5, scene.h)   // behind the rank

  // ---------- the character, down to the medals ----------
  if (!plain) {
    const person = document.createElement('canvas'), visible = wide ? 490 : 478, size = Math.min(1.78, (scene.h - 24) / visible)
    window.figures.mountCharacter(person, { ...data.character.look, scale: size }, data.character.pins)
    ctx.save(); ctx.shadowColor = '#0007'; ctx.shadowBlur = 40
    ctx.drawImage(person, centre - 360 * size, floor - visible * size, 720 * size, 580 * size); ctx.restore()
  }

  // ---------- the panel ----------
  const metal = (x, y, w, h) => slope(x, y, w, h, [light, middle, bright])
  ctx.fillStyle = deep; ctx.fillRect(panel.x, panel.y, panel.w, panel.h)
  if (wide) box(panel.x, panel.y, 4, panel.h, 0, metal(0, panel.y, 0, panel.h)); else box(panel.x, panel.y, panel.w, 5, 0, metal(panel.x, 0, panel.w, 0))

  // ---------- the parts ----------
  // A person's own name stays as it is typed, in every language.
  const title = (x, y, size, max, align) => { canvas.translate = !name; text(name || 'LifeAlpha', x, y, size, max, { font: serif, align, colour: name ? '#fff' : '#cce7b3' }); canvas.translate = true }
  const days = `${number(data.days)} days logged`, run = `${number(data.streak)} days in a row at best`, next = plain ? '' : `${number(data.xpLeft)} XP to Level ${data.level + 1}`
  const level = `Level ${data.level}`, xp = plain ? '' : `${number(data.xp)} XP`
  const bar = (x, y, w, h) => { box(x, y, w, h, h, '#2b4a41'); box(x, y, Math.max(h, w * data.progress), h, h, slope(x, 0, w, 0, ['#d9a43c', gold])) }
  const score = (x, y, size, max) => {   // y: the foot of the number
    text(String(data.score), x, y, size, max, { colour: metal(0, y - size * .72, 0, size * .72), weight: 800, align: 'center' })
    text('90-day score', x, y + size * .27, size * .17, max, { weight: 600, align: 'center' })
  }
  if (data.rank) {
    const w = column.w, x = column.x, y = card.y + 84 * k, middleOf = x + w / 2, image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.lifeRanks.badge(data.rank).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${w * 1.1}" `))
    await image.decode(); ctx.drawImage(image, x, y, w, w * .55)
    text(window.lifeRanks.ranks[data.rank - 1].name, middleOf, y + w * .78, w * .2, w, { font: serif, align: 'center' })
    if (data.provisional) text('Provisional rank', middleOf, y + w * .95, w * .125, w, { colour: gold, align: 'center' })
  }

  if (plain) {
    const x = card.x + scene.w / 2
    if (scored) score(x, card.y + scene.h * .62, scene.h * (wide ? .5 : .44), scene.w * .7)
    if (wide) { const left = panel.x + 44, w = panel.w - 88 - edge; title(left, panel.y + 104, 58, w, 'left'); text(days, left, panel.y + 230, 36, w, { weight: 700 }); text(run, left, panel.y + 290, 28, w, { colour: pale }) } else {
      if (name) title(W / 2, panel.y + 98, 76, panel.w - 120, 'center')
      text(days, W / 2, bottom - 160, 54, panel.w - 120, { weight: 700, align: 'center' }); text(run, W / 2, bottom - 90, 38, panel.w - 120, { colour: pale, align: 'center' })
    }
  } else if (wide) {
    const x = panel.x + 44, w = panel.w - 88 - edge
    title(x, panel.y + 96, 54, w, 'left')
    text(level, x, panel.y + 172, 42, w * .46, { weight: 700 }); text(xp, x + w, panel.y + 172, 34, w * .5, { weight: 700, colour: gold, align: 'right' })
    bar(x, panel.y + 194, w, 14); text(next, x, panel.y + 240, 25, w, { colour: pale }); text(days, x, panel.y + 276, 25, w, { colour: pale })
    if (scored) { box(x, panel.y + 304, w, 2, 1, middle); score(x + w / 2, panel.y + 460, 180, w) }
  } else {
    const w = panel.w - 120, end = panel.x + 60 + w, y = bottom - 276, x = panel.x + (scored ? 390 : 60), long = end - x
    if (name) title(W / 2, panel.y + 98, 76, w, 'center')
    if (scored) { score(panel.x + 190, y + 172, 190, 260); box(x - 34, y + 48, 2, 180, 1, middle) }
    text(level, x, y + 92, 56, long * .46, { weight: 700 }); text(xp, end, y + 92, 48, long * .5, { weight: 700, colour: gold, align: 'right' })
    bar(x, y + 120, long, 22); text(next, x, y + 188, 32, long, { colour: pale }); text(days, x, y + 232, 32, long, { colour: pale })
  }
  if (wide) text('lifealpha.app', plain ? panel.x + 44 : right - 44 - edge, bottom - (plain ? 46 : 28), plain ? 28 : 22, 300, { colour: '#cce7b3', weight: 600, align: plain ? 'left' : 'right' })
  ctx.restore()

  // ---------- around the card ----------
  if (shape === 'story') { text('LifeAlpha', W / 2, 238, 66, 900, { font: serif, colour: '#cce7b3', align: 'center' }); text('lifealpha.app', W / 2, bottom + 82, 38, 900, { colour: '#cce7b3', weight: 600, align: 'center' }) }
  if (shape === 'post') { text('LifeAlpha', card.x + 20, 1312, 42, 460, { font: serif, colour: '#cce7b3' }); text('lifealpha.app', right - 20, 1310, 34, 460, { colour: '#cce7b3', weight: 600, align: 'right' }) }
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
  el('shareColour').textContent = `The colour is earned with the 90-day score: bronze below ${data.silver}, silver from ${data.silver}, gold from ${data.gold}.`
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
