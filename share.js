// A picture of one's profile to share: the character, the rank, level and XP, and the 90-day score.
// It is drawn on the device and sent nowhere. The person sees it first, and shares or saves it.
window.lifeShare = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="shareDialog" aria-labelledby="shareTitle"><div class="dialog-inner">
  <h2 id="shareTitle">Share your profile</h2>
  <div class="share-stage"><img id="sharePicture" alt="Your profile picture to share"></div>
  <div id="shareTrial" translate="no" hidden><b>Which setup is best?</b><span class="small">Tap one to see it large. The score keeps your number, only the colour is an example.</span><div id="shareTrialGrid"></div></div>
  <div class="share-shapes" id="shareShapes" role="group" aria-label="Shape"><button type="button" class="btn" data-shape="post" aria-pressed="true">Post</button><button type="button" class="btn" data-shape="story" aria-pressed="false">Story</button><button type="button" class="btn" data-shape="wide" aria-pressed="false">Wide</button></div>
  <label class="share-name">Name on the picture <input id="shareName" type="text" maxlength="30" autocomplete="off" placeholder="Optional"></label>
  <p class="small" id="shareNote" role="status"></p>
  <div class="dialog-footer"><button class="btn" type="button" id="closeShare">Close</button><button class="btn" type="button" id="shareSave">Save picture</button><button class="btn primary" type="button" id="shareSend">Share</button></div></div></dialog>`)
const el = id => document.getElementById(id)
const shapes = { post: [1080, 1350], story: [1080, 1920], wide: [1200, 630] }
const serif = 'Georgia, serif', sans = '"Segoe UI", system-ui, sans-serif'
// Light, middle and bright metal, and the ink on it.
const tiers = { gold: ['#fdf0b5', '#d9ab38', '#ffe9a0', '#33270a'], silver: ['#ffffff', '#a9b8c3', '#eef3f6', '#20262b'], bronze: ['#ffdcb8', '#c98652', '#f6cfa8', '#321c0c'], none: ['#a9c9bb', '#5f8a7b', '#a9c9bb', '#0c211c'] }
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })

// The picture is a player card: a metal frame in the colour of the score, the character, and the 90-day score, rank, level and XP
// in one of three setups, each part in a place of its own, so that nothing lies over anything else.
// data: { character: { look, pins } or null, score, tier, days, streak, rank, provisional, level, xp, xpLeft, progress }. In plain mode only score, days and streak.
async function draw(shape, data, name, setup = 1) {
  const [W, H] = shapes[shape], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), wide = shape === 'wide'
  canvas.width = W; canvas.height = H
  const [light, middle, bright, ink] = tiers[data.tier || 'none'], pale = '#c9ddd2', gold = '#ffdc91', deep = '#0c211c'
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
  const beside = wide && (plain || setup !== 2)   // the panel stands beside the character, and otherwise below
  const tall = plain ? 276 : wide ? 230 : [276, 392, scored ? 340 : 176][setup - 1]
  const height = tall + (name && !wide ? 110 : 0), panel = beside ? { x: right - 420, y: card.y, w: 420, h: card.h } : { x: card.x, y: bottom - height, w: card.w, h: height }
  const scene = beside ? { w: card.w - panel.w, h: card.h } : { w: card.w, h: card.h - panel.h }, floor = card.y + scene.h
  const column = { x: card.x + 60 * k, w: 250 * k }, centre = card.x + scene.w * (plain || setup === 2 ? .5 : .635)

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
  if (plain || setup !== 2) { ctx.fillStyle = slope(card.x, 0, scene.w * .5, 0, ['#0c211ccc', '#0c211c00']); ctx.fillRect(card.x, card.y, scene.w * .5, scene.h) }   // behind the column

  // ---------- the character, down to the medals ----------
  if (!plain) {
    const person = document.createElement('canvas'), visible = beside ? 490 : 478, size = Math.min(1.78, (scene.h - 24) / visible)
    window.figures.mountCharacter(person, { ...data.character.look, scale: size }, data.character.pins)
    ctx.save(); ctx.shadowColor = '#0007'; ctx.shadowBlur = 40
    ctx.drawImage(person, centre - 360 * size, floor - visible * size, 720 * size, 580 * size); ctx.restore()
  }

  // ---------- the panel ----------
  const metal = (x, y, w, h) => slope(x, y, w, h, [light, middle, bright])
  ctx.fillStyle = deep; ctx.fillRect(panel.x, panel.y, panel.w, panel.h)
  if (beside) box(panel.x, panel.y, 4, panel.h, 0, metal(0, panel.y, 0, panel.h)); else box(panel.x, panel.y, panel.w, 5, 0, metal(panel.x, 0, panel.w, 0))

  // ---------- the parts, each where the setup wants it ----------
  // A person's own name stays as it is typed, in every language.
  const title = (x, y, size, max, align) => { canvas.translate = !name; text(name || 'LifeAlpha', x, y, size, max, { font: serif, align, colour: name ? '#fff' : '#cce7b3' }); canvas.translate = true }
  const days = `${number(data.days)} days logged`, run = `${number(data.streak)} days in a row at best`, next = plain ? '' : `${number(data.xpLeft)} XP to Level ${data.level + 1}`
  const level = `Level ${data.level}`, xp = plain ? '' : `${number(data.xp)} XP`
  const bar = (x, y, w, h) => { box(x, y, w, h, h, '#2b4a41'); box(x, y, Math.max(h, w * data.progress), h, h, slope(x, 0, w, 0, ['#d9a43c', gold])) }
  const score = (x, y, size, max) => {   // y: the foot of the number
    text(String(data.score), x, y, size, max, { colour: metal(0, y - size * .72, 0, size * .72), weight: 800, align: 'center' })
    text('90-day score', x, y + size * .27, size * .17, max, { weight: 600, align: 'center' })
  }
  const badge = async (x, y, w) => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.lifeRanks.badge(data.rank).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${w * 1.1}" `))
    await image.decode(); ctx.drawImage(image, x, y, w, w * .55)
  }
  const rankName = window.lifeRanks.ranks[data.rank - 1]?.name, rankNote = data.provisional ? 'Provisional rank' : 'Rank'
  const rank = async (x, y, w, max) => {   // the badge above its name, around x
    if (!data.rank) return
    await badge(x - w / 2, y, w); text(rankName, x, y + w * .78, w * .2, max, { font: serif, align: 'center' })
    if (data.provisional) text(rankNote, x, y + w * .95, w * .125, max, { colour: gold, align: 'center' })
  }
  const band = (x, y, w, h, pad) => {   // the score on a strip of its own metal
    box(x, y, w, h, 0, slope(x, y, w, h, [light, middle, bright]))
    text('90-day score', x + pad, y + h * .6, h * .28, (w - 2 * pad) * .54, { colour: ink, weight: 700 })
    text(String(data.score), x + w - pad, y + h * .8, h * .84, (w - 2 * pad) * .38, { colour: ink, weight: 800, align: 'right' })
  }

  if (plain) {
    const x = card.x + scene.w / 2
    if (scored) score(x, card.y + scene.h * .62, scene.h * (wide ? .5 : .44), scene.w * .7)
    if (wide) { const left = panel.x + 44, w = panel.w - 88 - edge; title(left, panel.y + 104, 58, w, 'left'); text(days, left, panel.y + 230, 36, w, { weight: 700 }); text(run, left, panel.y + 290, 28, w, { colour: pale }) } else {
      if (name) title(W / 2, panel.y + 98, 76, panel.w - 120, 'center')
      text(days, W / 2, bottom - 160, 54, panel.w - 120, { weight: 700, align: 'center' }); text(run, W / 2, bottom - 90, 38, panel.w - 120, { colour: pale, align: 'center' })
    }
  } else {
    // Beside the character: the rank (setup 1) or level and XP (setup 3).
    const side = column.x + column.w / 2, top = card.y + 84 * k
    if (setup === 1) await rank(side, top, 250 * k, column.w)
    if (setup === 3) {
      text(level, column.x, top + 60 * k, 66 * k, column.w, { weight: 700 }); text(xp, column.x, top + 122 * k, 46 * k, column.w, { weight: 700, colour: gold })
      bar(column.x, top + 152 * k, column.w, 18 * k); text(next, column.x, top + 214 * k, 30 * k, column.w, { colour: pale }); text(days, column.x, top + 256 * k, 30 * k, column.w, { colour: pale })
    }
    if (beside) {
      const x = panel.x + 44, w = panel.w - 88 - edge
      title(x, panel.y + 96, 54, w, 'left')
      if (setup === 1) {
        text(level, x, panel.y + 172, 42, w * .46, { weight: 700 }); text(xp, x + w, panel.y + 172, 34, w * .5, { weight: 700, colour: gold, align: 'right' })
        bar(x, panel.y + 194, w, 14); text(next, x, panel.y + 240, 25, w, { colour: pale }); text(days, x, panel.y + 276, 25, w, { colour: pale })
        if (scored) { box(x, panel.y + 304, w, 2, 1, middle); score(x + w / 2, panel.y + 460, 180, w) }
      } else {
        if (data.rank) { await badge(x, panel.y + 146, 190); text(rankNote, x, panel.y + 300, 25, w, { colour: gold }); text(rankName, x, panel.y + 350, 46, w, { font: serif }) }
        if (scored) band(panel.x + 4, bottom - 170, panel.w - 4, 170, 40)
      }
    } else {
      const pad = wide ? 50 : 60, x = panel.x + pad, w = panel.w - 2 * pad, end = x + w, y = bottom - tall
      if (name && !wide) title(W / 2, panel.y + 98, 76, w, 'center')
      if (setup === 1) {
        const left = scored ? 330 : 0
        if (scored) { score(x + 130, y + 172, 190, 260); box(x + left - 34, y + 48, 2, 180, 1, middle) }
        text(level, x + left, y + 92, 56, (w - left) * .46, { weight: 700 }); text(xp, end, y + 92, 48, (w - left) * .5, { weight: 700, colour: gold, align: 'right' })
        bar(x + left, y + 120, w - left, 22); text(next, x + left, y + 188, 32, w - left, { colour: pale }); text(days, x + left, y + 232, 32, w - left, { colour: pale })
      }
      if (setup === 2) {
        const part = w / 3, high = wide ? .84 : 1
        await rank(x + part / 2, y + 44 * high, 220 * high, part - 30)
        if (scored) score(x + w / 2, y + 180 * high, 200 * high, part - 56)
        for (const i of [1, 2]) box(x + i * part, y + 50 * high, 2, 170 * high, 1, middle)
        const last = x + 2.5 * part
        text(level, last, y + 112 * high, 58 * high, part - 56, { weight: 700, align: 'center' }); text(xp, last, y + 178 * high, 46 * high, part - 56, { weight: 700, colour: gold, align: 'center' })
        if (wide) bar(x + 2 * part + 40, y + 172, part - 80, 12)
        else { bar(x, y + 274, w, 22); text(next, x, y + 342, 32, w * .52, { colour: pale }); text(days, end, y + 342, 32, w * .44, { colour: pale, align: 'right' }) }
      }
      if (setup === 3) {
        if (data.rank) { await badge(x, y + 36, 200); text(rankNote, x + 236, y + 76, 32, w - 236, { colour: gold }); text(rankName, x + 236, y + 134, 60, w - 236, { font: serif }) }
        if (scored) band(panel.x, bottom - 164, panel.w, 164, pad)
      }
    }
  }
  // With the panel below, the wide picture has its name and address in the landscape.
  if (wide && !beside) { title(card.x + 50, card.y + 92, 54, 330, 'left'); text('lifealpha.app', right - 50, card.y + scene.h - 28, 26, 300, { colour: '#cce7b3', weight: 600, align: 'right' }) }
  else if (wide && (setup !== 3 || plain || !scored)) text('lifealpha.app', plain ? panel.x + 44 : right - 44 - edge, bottom - (plain ? 46 : 28), plain ? 28 : 22, 300, { colour: '#cce7b3', weight: 600, align: plain ? 'left' : 'right' })
  else if (wide) text('lifealpha.app', column.x, bottom - 40, 24, 300, { colour: '#cce7b3', weight: 600 })
  ctx.restore()

  // ---------- around the card ----------
  if (shape === 'story') { text('LifeAlpha', W / 2, 238, 66, 900, { font: serif, colour: '#cce7b3', align: 'center' }); text('lifealpha.app', W / 2, bottom + 82, 38, 900, { colour: '#cce7b3', weight: 600, align: 'center' }) }
  if (shape === 'post') { text('LifeAlpha', card.x + 20, 1312, 42, 460, { font: serif, colour: '#cce7b3' }); text('lifealpha.app', right - 20, 1310, 34, 460, { colour: '#cce7b3', weight: 600, align: 'right' }) }
  return canvas
}

// ---------- the dialog ----------
let shown = null, shape = 'post', picture = null, turn = 0, setup = 1

// TRIAL, on staging and in the preview only: three setups in three colours to choose from. Once one is chosen, this block,
// #shareTrial, its styles and the other setups in draw() go.
const setups = ['Score and XP below, rank above', 'All three in a row', 'Score on its own strip, XP above'], colours = ['gold', 'silver', 'bronze']
const trial = !['lifealpha.app', 'www.lifealpha.app'].includes(location.hostname)
let trialTurn = 0
async function showTrial() {
  const mine = ++trialTurn, name = el('shareName').value.trim()
  for (const button of el('shareTrialGrid').querySelectorAll('button')) {
    const [number, tier] = button.dataset.trial.split(','), drawn = await draw(shape, { ...shown, tier }, name, Number(number)), small = button.firstChild
    if (mine !== trialTurn) return
    small.width = 300; small.height = Math.round(300 * drawn.height / drawn.width)
    const ctx = small.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(drawn, 0, 0, small.width, small.height)
    await new Promise(resolve => setTimeout(resolve))   // the page stays quick
  }
}
function markTrial() { for (const button of el('shareTrialGrid').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.trial === `${setup},${shown.tier}`)) }
if (trial) {
  el('shareTrialGrid').innerHTML = setups.map((text, i) => `<p><b>Setup ${i + 1}</b> ${text}</p>` + colours.map(tier => `<button type="button" data-trial="${i + 1},${tier}" aria-label="Setup ${i + 1}, ${tier}"><canvas></canvas></button>`).join('')).join('')
  el('shareTrialGrid').addEventListener('click', event => {
    const button = event.target.closest('button')
    if (!button) return
    const [number, tier] = button.dataset.trial.split(',')
    setup = Number(number); shown = { ...shown, tier }; markTrial(); update(false)
    document.querySelector('.share-stage').scrollIntoView({ block: 'nearest' })
  })
}
async function show() {
  const mine = ++turn, blob = await new Promise(async (resolve, reject) => { try { (await draw(shape, shown, el('shareName').value.trim(), setup)).toBlob(resolve, 'image/png') } catch (error) { reject(error) } })
  if (mine !== turn) return   // changed again in the meantime
  picture = new File([blob], `lifealpha-${shape}.png`, { type: 'image/png' })
  URL.revokeObjectURL(el('sharePicture').src)
  el('sharePicture').src = URL.createObjectURL(blob)
  el('shareSave').disabled = el('shareSend').disabled = false
  el('shareSend').hidden = !navigator.canShare?.({ files: [picture] })
  el('shareSave').classList.toggle('primary', el('shareSend').hidden)
}
function update(all = true) {
  el('shareSave').disabled = el('shareSend').disabled = true   // never the picture from before the change
  show().catch(() => { el('shareNote').textContent = 'The picture could not be made. Try again.' }).then(() => { if (all && !el('shareTrial').hidden) return showTrial() })
}
function open(data) {
  shown = data
  el('shareNote').textContent = data.score === null ? 'Log one full day to get your 90-day score.' : data.character ? 'Shows your character with its medals, rank, level, XP and 90-day score. Never what you did.' : 'Shows your 90-day score, full days and longest streak. Never what you did.'
  el('shareTrial').hidden = !trial || !data.character
  el('shareDialog').classList.toggle('trial', !el('shareTrial').hidden)
  if (trial) markTrial()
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
el('shareName').addEventListener('input', () => { el('shareSave').disabled = el('shareSend').disabled = true; clearTimeout(typing); typing = setTimeout(() => update(), 250) })
el('shareSave').addEventListener('click', () => { window.lifeReminder.save(picture, picture.name); el('shareNote').textContent = 'Saved as a picture.' })
el('shareSend').addEventListener('click', async () => {
  try { await navigator.share({ files: [picture] }) } catch (error) { if (error.name !== 'AbortError') el('shareNote').textContent = 'Sharing did not work here. Save the picture instead.' }
})
el('closeShare').addEventListener('click', () => el('shareDialog').close())
el('shareDialog').addEventListener('click', event => { if (event.target === el('shareDialog')) el('shareDialog').close() })
return { draw, open }
})()
