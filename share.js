// A picture of one's profile to share: the character, the rank, the level and the 90-day score.
// It is drawn on the device and sent nowhere. The person sees it first, and shares or saves it.
window.lifeShare = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="shareDialog" aria-labelledby="shareTitle"><div class="dialog-inner">
  <h2 id="shareTitle">Share your profile</h2>
  <div class="share-stage"><img id="sharePicture" alt="Your profile picture to share"></div>
  <div class="share-shapes" id="shareShapes" role="group" aria-label="Shape"><button type="button" class="btn" data-shape="post" aria-pressed="true">Post</button><button type="button" class="btn" data-shape="story" aria-pressed="false">Story</button><button type="button" class="btn" data-shape="wide" aria-pressed="false">Wide</button></div>
  <label class="share-name">Username <input id="shareName" type="text" maxlength="20" autocomplete="off" spellcheck="false" placeholder="Choose a name"></label>
  <label class="game-switch"><input type="checkbox" id="shareShowName"> Show my username</label>
  <p class="small" id="shareColour"></p>
  <p class="small" id="shareNote" role="status"></p>
  <div class="dialog-footer"><button class="btn" type="button" id="closeShare">Close</button><button class="btn" type="button" id="shareSave">Save picture</button><button class="btn primary" type="button" id="shareSend">Share</button></div></div></dialog>`)
const el = id => document.getElementById(id)
const shapes = { post: [1080, 1350], story: [1080, 1920], wide: [1200, 630] }
const serif = '"LifeAlpha Display", "Bodoni MT", Didot, Georgia, serif', sans = '"LifeAlpha Text", "Segoe UI", system-ui, sans-serif'
// Each metal from its shadow to its highlight. The last one is for someone who has no score yet.
const metals = { gold: ['#4a3209', '#a87a22', '#e3bd5b', '#fff2c2'], silver: ['#3b4249', '#8b96a0', '#cdd5da', '#ffffff'], bronze: ['#42210f', '#9a5a34', '#d99a6c', '#ffe2ca'], none: ['#27302c', '#5f6f67', '#a3b3ab', '#e4ece8'] }
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })

// The typefaces come with the first picture. Without them the device's own are used.
let fonts = null
const loadFonts = () => fonts ??= new Promise((resolve, reject) => {
  const script = document.createElement('script')
  script.src = 'share-fonts.js'; script.onload = resolve; script.onerror = reject
  document.head.append(script)
}).then(() => Promise.all(window.lifeShareFonts.map(async ([family, unicodeRange, data]) => {
  document.fonts.add(await new FontFace(family, Uint8Array.from(atob(data), c => c.charCodeAt(0)), { unicodeRange, weight: '600' }).load())
}))).catch(() => { fonts = null })

// Fine grain, the same in every picture.
function grain(ctx, x, y, w, h, strength) {
  const tile = document.createElement('canvas'), t = tile.getContext('2d'), size = 256
  tile.width = tile.height = size
  const data = t.createImageData(tile.width, size)
  let seed = 7
  for (let i = 0; i < data.data.length; i += 4) { seed = seed * 16807 % 2147483647; const v = seed % 256; data.data[i] = data.data[i + 1] = data.data[i + 2] = v < 128 ? 0 : 255; data.data[i + 3] = Math.abs(v - 128) * strength }
  t.putImageData(data, 0, 0)
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y)
  for (let row = 0; row < h; row += size) for (let col = 0; col < w; col += size) ctx.drawImage(tile, col, row)
  ctx.restore()
}

// data: { character: { look, pins } or null, score, tier, silver and gold (the scores that earn them), days, streak, rank, provisional, level, progress }. In plain mode only score, days and streak.
// The score alone decides the metal.
async function draw(shape, data, name) {
  await loadFonts()
  if (data.character) await window.figures.patchReady(data.character.look)
  const [W, H] = shapes[shape], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), wide = shape === 'wide', plain = !data.character
  canvas.width = W; canvas.height = H
  canvas.translate = false   // the texts are translated here, so that they can be set in capitals. A name stays as it is typed.
  const [shadow, middle, light, shine] = metals[data.tier || 'none'], ivory = '#f3efe6', quiet = '#9c9a93'
  const say = words => window.lifeLanguage.translate(words), capitals = words => say(words).toLocaleUpperCase(window.lifeLanguage.code)
  // Text in the largest size up to `size` that fits. gap: the space between letters, in parts of the size. Returns its width.
  const text = (words, x, y, size, max, { colour = ivory, font = sans, align = 'center', gap = 0 } = {}) => {
    const set = s => { ctx.font = `600 ${s}px ${font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = gap * s + 'px'; return ctx.measureText(words).width }
    let long = set(size)
    if (long > max) { size *= max / long; long = set(size) }
    ctx.textAlign = align
    const at = align === 'center' ? x + gap * size / 2 : x
    ctx.fillStyle = typeof colour === 'function' ? colour(y - size * .74, y) : colour; ctx.fillText(words, at, y)
    ctx.letterSpacing = '0px'
    return long
  }
  const label = (words, x, y, size, max, colour = quiet, more = {}) => text(capitals(words), x, y, size, max, { colour, gap: .2, ...more })
  const across = (x1, y1, x2, y2, stops) => { const g = ctx.createLinearGradient(x1, y1, x2, y2); for (const [at, colour] of stops) g.addColorStop(at, colour); return g }
  const around = (x, y, r, stops) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); for (const [at, colour] of stops) g.addColorStop(at, colour); return g }
  const foil = (top, foot) => across(0, top, 0, foot, [[0, light], [.42, shine], [.54, middle], [1, light]])
  const sheen = (x, y, w, h) => across(x, y, x + w, y + h, [[0, shine], [.2, middle], [.42, light], [.55, shine], [.75, middle], [1, light]])
  const line = (x, y, w) => { ctx.fillStyle = across(x, 0, x + w, 0, [[0, middle + '00'], [.5, light], [1, middle + '00']]); ctx.fillRect(x, y, w, 2) }
  const badge = async (x, y, w) => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(window.lifeRanks.badge(data.rank).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${w * 1.1}" `))
    await image.decode(); ctx.drawImage(image, x - w / 2, y, w, w * .55)
  }
  // The character in the light of a studio: a rim of metal light around it, and shade from the right and from below.
  // fade: from this height on (of 580) it melts into the dark.
  const person = (x, top, size, fade) => {
    const figure = document.createElement('canvas'), halo = document.createElement('canvas'), w = 720 * size, h = 580 * size
    window.figures.mountCharacter(figure, { ...data.character.look, scale: size }, data.character.pins)
    const f = figure.getContext('2d'), a = halo.getContext('2d'), at = x - w / 2
    const shape = document.createElement('canvas'), c = shape.getContext('2d')
    shape.width = figure.width; shape.height = figure.height
    c.drawImage(figure, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = light; c.fillRect(0, 0, shape.width, shape.height)
    // The light stands only outside of the figure.
    halo.width = W; halo.height = H
    a.save(); a.shadowColor = middle; a.shadowBlur = 70; a.globalAlpha = .8; a.drawImage(shape, at, top, w, h); a.restore()
    a.drawImage(shape, at - 2.5, top - 2.5, w, h); a.drawImage(shape, at + 2, top - 2, w, h)
    a.globalCompositeOperation = 'destination-out'; a.drawImage(shape, at, top, w, h)
    f.save(); f.globalCompositeOperation = 'source-atop'
    f.fillStyle = across(150, 0, 570, 0, [[0, '#00000000'], [.55, '#00000000'], [1, '#0000008c']]); f.fillRect(0, 0, 720, 580)
    f.fillStyle = across(0, 330, 0, 580, [[0, '#00000000'], [1, '#000000b0']]); f.fillRect(0, 0, 720, 580)
    f.restore()
    if (fade) {
      f.save(); f.globalCompositeOperation = 'destination-out'; f.fillStyle = across(0, fade - 40, 0, fade + 60, [[0, '#00000000'], [1, '#000000']]); f.fillRect(0, fade - 40, 720, 580); f.restore()
      a.fillStyle = across(0, top + (fade - 60) * size, 0, top + (fade + 30) * size, [[0, '#00000000'], [1, '#000000']]); a.fillRect(0, top + (fade - 60) * size, W, H)
    }
    ctx.drawImage(halo, 0, 0); ctx.drawImage(figure, at, top, w, h)
  }
  const score = data.score === null ? '' : String(data.score), rankName = window.lifeRanks.ranks[data.rank - 1]?.name
  const days = `${number(data.days)} days logged`, run = `${number(data.streak)} days in a row at best`
  await portrait()
  return canvas

  // A studio portrait inside the bezel of a watch, which fills up on the way to the next level.
  async function portrait() {
    ctx.fillStyle = '#070809'; ctx.fillRect(0, 0, W, H)
    const x = wide ? 330 : W / 2, y = { post: 470, story: 700, wide: 318 }[shape], r = { post: 352, story: 410, wide: 236 }[shape]
    ctx.fillStyle = around(x, y - r * .1, r * 2.1, [[0, middle + '70'], [.35, shadow + '80'], [.75, shadow + '20'], [1, shadow + '00']]); ctx.fillRect(0, 0, W, H)
    // Engine-turned rings, as on the dial of a watch. Behind the body the dial ends, because the body melts into the dark there.
    ctx.save(); if (!plain && !wide) { ctx.beginPath(); ctx.rect(0, 0, W, y + r * .62); ctx.clip() }
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 26, 0, 7); ctx.clip(); ctx.strokeStyle = light; ctx.lineWidth = 1; ctx.globalAlpha = .13
    for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * .5, y + Math.sin(a) * r * .5, r * .5, 0, 7); ctx.stroke() }
    ctx.restore()
    ctx.lineWidth = 2; ctx.strokeStyle = sheen(x - r, y - r, 2 * r, 2 * r); ctx.beginPath(); ctx.arc(x, y, r - 26, 0, 7); ctx.stroke()
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI / 60 - Math.PI / 2, on = plain || i / 120 <= data.progress, long = i % 10 === 0
      ctx.strokeStyle = on ? shine : middle + '66'; ctx.lineWidth = long ? 4 : 2
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * (r - (long ? 16 : 9)), y + Math.sin(a) * (r - (long ? 16 : 9))); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.stroke()
    }
    ctx.restore()
    if (!plain) { const size = { post: 1.5, story: 1.74, wide: 1.06 }[shape]; ctx.save(); if (wide) { ctx.beginPath(); ctx.rect(0, 0, W, H - 24); ctx.clip() } person(x, y - 268 * size + 24, size, wide ? 0 : 505); ctx.restore() }
    grain(ctx, 0, 0, W, H, .09)
    // A hairline frame.
    const m = wide ? 24 : 34; ctx.lineWidth = 2; ctx.strokeStyle = sheen(m, m, W - 2 * m, H - 2 * m); ctx.strokeRect(m, m, W - 2 * m, H - 2 * m)
    if (wide) {
      const left = 640, w = 490, c = left + w / 2
      text(name || 'LifeAlpha', c, 140, 52, w, { font: serif })
      if (score) { text(score, c, 286, 124, w, { font: serif, colour: foil }); label('90-day score', c, 328, 18, w, light) }
      line(left, 374, w)
      if (plain) { text(say(days), c, 450, 30, w); text(say(run), c, 494, 22, w, { colour: quiet }) } else await results(left, 408, w, .8)
      label('lifealpha.app', c, 580, 14, w)
      return
    }
    const s = shape === 'story' ? 1.12 : 1, top = shape === 'story' ? 1150 : 838, pad = 84, w = W - 2 * pad
    // The username stands on top. Without one, the name of the app does.
    if (name) text(name, W / 2, shape === 'story' ? 232 : 102, shape === 'story' ? 84 : 58, w, { font: serif })
    else label('LifeAlpha', W / 2, shape === 'story' ? 236 : 92, 24, w, light, { gap: .42 })
    if (plain) { if (score) { text(score, x, y + r * .16, r * .62, r * 1.5, { font: serif, colour: foil }); label('90-day score', x, y + r * .36, 24, r * 1.4, light) } }
    if (plain) { text(say(days), W / 2, top + 210 * s, 48 * s, w); text(say(run), W / 2, top + 274 * s, 32 * s, w, { colour: quiet }) } else {
      const mid = 330 * s, side = (w - mid) / 2, foot = top + 286 * s
      if (score) { text(score, W / 2, foot - 36 * s, 140 * s, mid, { font: serif, colour: foil }); label('90-day score', W / 2, foot + 14 * s, 21 * s, mid, light) }
      if (data.rank) { await badge(pad + side / 2, foot - 128 * s, 168 * s); label(rankName, pad + side / 2, foot + 14 * s, 21 * s, side - 8, ivory, { gap: .12 }); if (data.provisional) label('Provisional', pad + side / 2, foot + 50 * s, 16 * s, side - 8, quiet, { gap: .12 }) }
      const c = score ? W - pad - side / 2 : W / 2   // alone, it stands in the middle
      text(String(data.level), c, foot - 36 * s, 112 * s, side, { font: serif }); label('Level', c, foot + 14 * s, 21 * s, side - 8, light)
    }
    label(plain ? 'lifealpha.app' : days, plain ? W / 2 : pad, shape === 'story' ? 1640 : 1276, 18, w * .56, quiet, { align: plain ? 'center' : 'left', gap: .14 }); if (!plain) label('lifealpha.app', W - pad, shape === 'story' ? 1640 : 1276, 18, w * .4, light, { align: 'right', gap: .14 })
  }
  // Rank and level beside each other, for the wide picture.
  async function results(x, y, w, s) {
    const part = w / 2
    if (data.rank) { await badge(x + part / 2, y, 130 * s); label(rankName, x + part / 2, y + 104 * s, 21 * s, part - 14, ivory, { gap: .1 }); if (data.provisional) label('Provisional', x + part / 2, y + 130 * s, 16 * s, part - 14, quiet, { gap: .1 }) }
    text(String(data.level), x + part * 1.5, y + 66 * s, 78 * s, part, { font: serif }); label('Level', x + part * 1.5, y + 104 * s, 21 * s, part - 14, light)
  }

}

// ---------- the dialog ----------
let shown = null, keepName = () => {}, shape = 'post', picture = null, turn = 0

async function show() {
  const mine = ++turn, blob = await new Promise(async (resolve, reject) => { try { (await draw(shape, shown, el('shareShowName').checked ? el('shareName').value.trim() : '')).toBlob(resolve, 'image/png') } catch (error) { reject(error) } })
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
// keep(name, shown) saves the username and the choice to show it.
function open(data, keep) {
  shown = data
  keepName = keep
  el('shareName').value = data.username
  el('shareShowName').checked = data.showUsername
  el('shareNote').textContent = data.score === null ? 'Log one full day to get your 90-day score.' : data.character ? 'Shows your character with its medals, rank, level and 90-day score. Never what you did.' : 'Shows your 90-day score, full days and longest streak. Never what you did.'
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
for (const id of ['shareName', 'shareShowName']) el(id).addEventListener('change', () => keepName(el('shareName').value, el('shareShowName').checked))
el('shareShowName').addEventListener('change', update)
el('shareSave').addEventListener('click', () => { window.lifeReminder.save(picture, picture.name); el('shareNote').textContent = 'Saved as a picture.' })
el('shareSend').addEventListener('click', async () => {
  try { await navigator.share({ files: [picture] }) } catch (error) { if (error.name !== 'AbortError') el('shareNote').textContent = 'Sharing did not work here. Save the picture instead.' }
})
el('closeShare').addEventListener('click', () => el('shareDialog').close())
el('shareDialog').addEventListener('click', event => { if (event.target === el('shareDialog')) el('shareDialog').close() })
return { draw, open }
})()
