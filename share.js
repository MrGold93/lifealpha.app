// A picture of one's profile to share: the character, the rank, level and XP, and the 90-day score.
// It is drawn on the device and sent nowhere. The person sees it first, and shares or saves it.
window.lifeShare = (() => {
'use strict'
document.currentScript.insertAdjacentHTML('beforebegin', `<dialog id="shareDialog" aria-labelledby="shareTitle"><div class="dialog-inner">
  <h2 id="shareTitle">Share your profile</h2>
  <div class="share-stage"><img id="sharePicture" alt="Your profile picture to share"></div>
  <div id="shareTrial" translate="no" hidden><b>Which look is best?</b><div id="shareLooks"><button type="button" data-look="metal"><canvas></canvas>1 · Metal</button><button type="button" data-look="black"><canvas></canvas>2 · Black</button></div></div>
  <div class="share-shapes" id="shareShapes" role="group" aria-label="Shape"><button type="button" class="btn" data-shape="post" aria-pressed="true">Post</button><button type="button" class="btn" data-shape="story" aria-pressed="false">Story</button><button type="button" class="btn" data-shape="wide" aria-pressed="false">Wide</button></div>
  <label class="share-name">Name on the picture <input id="shareName" type="text" maxlength="30" autocomplete="off" placeholder="Optional"></label>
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

// Fine grain, the same in every picture. long: stretched into the lines of brushed metal.
function grain(ctx, x, y, w, h, strength, long = false) {
  const tile = document.createElement('canvas'), t = tile.getContext('2d'), size = 256
  tile.width = long ? 4 : size; tile.height = size
  const data = t.createImageData(tile.width, size)
  let seed = 7
  for (let i = 0; i < data.data.length; i += 4) { seed = seed * 16807 % 2147483647; const v = seed % 256; data.data[i] = data.data[i + 1] = data.data[i + 2] = v < 128 ? 0 : 255; data.data[i + 3] = Math.abs(v - 128) * strength }
  t.putImageData(data, 0, 0)
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y)
  if (long) { ctx.scale(w / 4, 1); for (let row = 0; row < h; row += size) ctx.drawImage(tile, 0, row) }
  else for (let row = 0; row < h; row += size) for (let col = 0; col < w; col += size) ctx.drawImage(tile, col, row)
  ctx.restore()
}

// data: { character: { look, pins } or null, score, tier, silver and gold (the scores that earn them), days, streak, rank, provisional, level, xp, xpLeft, progress }. In plain mode only score, days and streak.
// The score alone decides the metal.
async function draw(shape, data, name, look = 'metal') {
  await loadFonts()
  const [W, H] = shapes[shape], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), wide = shape === 'wide', plain = !data.character
  canvas.width = W; canvas.height = H
  canvas.translate = false   // the texts are translated here, so that they can be set in capitals. A name stays as it is typed.
  const [shadow, middle, light, shine] = metals[data.tier || 'none'], ivory = '#f3efe6', quiet = '#9c9a93', ink = '#17130c'
  const say = words => window.lifeLanguage.translate(words), capitals = words => say(words).toLocaleUpperCase(window.lifeLanguage.code)
  // Text in the largest size up to `size` that fits. gap: the space between letters, in parts of the size. Returns its width.
  const text = (words, x, y, size, max, { colour = ivory, font = sans, align = 'center', gap = 0, cut = false } = {}) => {
    const set = s => { ctx.font = `600 ${s}px ${font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = gap * s + 'px'; return ctx.measureText(words).width }
    let long = set(size)
    if (long > max) { size *= max / long; long = set(size) }
    ctx.textAlign = align
    const at = align === 'center' ? x + gap * size / 2 : x
    if (cut) { ctx.fillStyle = shine + 'b0'; ctx.fillText(words, at, y + Math.max(1.5, size * .018)) }   // light on the lower edge: engraved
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
  const upright = (x, y, h, colour = light) => { ctx.fillStyle = across(0, y, 0, y + h, [[0, colour + '00'], [.5, colour], [1, colour + '00']]); ctx.fillRect(x, y, 2, h) }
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
  const xp = plain ? '' : `${number(data.xp)} XP`, days = `${number(data.days)} days logged`, run = `${number(data.streak)} days in a row at best`
  await (look === 'metal' ? metalCard : blackCard)()
  return canvas

  // ---------- black: a studio portrait inside the bezel of a watch, which fills up on the way to the next level ----------
  async function blackCard() {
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
    if (!plain) { const size = { post: 1.5, story: 1.74, wide: 1.06 }[shape]; ctx.save(); if (wide) { ctx.beginPath(); ctx.rect(0, 0, W, H - 24); ctx.clip() } person(x, y - 268 * size + 24, size, wide ? 0 : name ? 490 : 505); ctx.restore() }
    grain(ctx, 0, 0, W, H, .09)
    // A hairline frame.
    const m = wide ? 24 : 34; ctx.lineWidth = 2; ctx.strokeStyle = sheen(m, m, W - 2 * m, H - 2 * m); ctx.strokeRect(m, m, W - 2 * m, H - 2 * m)
    if (wide) {
      const left = 640, w = 490, c = left + w / 2
      text(name || 'LifeAlpha', c, 122, 52, w, { font: serif })
      if (score) { text(score, c, 312, 200, w, { font: serif, colour: foil }); label('90-day score', c, 356, 19, w, light) }
      line(left, 392, w)
      if (plain) { text(say(days), c, 450, 30, w); text(say(run), c, 494, 22, w, { colour: quiet }) } else await results(left, 418, w, .72)
      label('lifealpha.app', c, 580, 14, w)
      return
    }
    const s = shape === 'story' ? 1.12 : 1, top = shape === 'story' ? 1150 : 838, pad = 84, w = W - 2 * pad
    label('LifeAlpha', W / 2, shape === 'story' ? 236 : 92, 24, w, light, { gap: .42 })
    if (plain) { if (score) { text(score, x, y + r * .26, r * .95, r * 1.5, { font: serif, colour: foil }); label('90-day score', x, y + r * .46, 24, r * 1.4, light) } }
    if (name) { text(name, W / 2, top + 62 * s, 66 * s, w, { font: serif }); line(W / 2 - 160, top + 92 * s, 320) }
    if (plain) { text(say(days), W / 2, top + 210 * s, 48 * s, w); text(say(run), W / 2, top + 274 * s, 32 * s, w, { colour: quiet }) } else {
      const mid = 330 * s, side = (w - mid) / 2, foot = top + 316 * s
      if (score) { text(score, W / 2, foot, (name ? 236 : 280) * s, mid, { font: serif, colour: foil }); label('90-day score', W / 2, foot + 50 * s, 22 * s, mid, light) }
      if (data.rank) { await badge(pad + side / 2, foot - 128 * s, 168 * s); label(rankName, pad + side / 2, foot + 14 * s, 21 * s, side - 8, ivory, { gap: .12 }); if (data.provisional) label('Provisional', pad + side / 2, foot + 50 * s, 16 * s, side - 8, quiet, { gap: .12 }) }
      const c = score ? W - pad - side / 2 : W / 2   // alone, it stands in the middle
      label('Level', c, foot - 108 * s, 21 * s, side - 8, light); text(String(data.level), c, foot - 24 * s, 84 * s, side, { font: serif }); text(xp, c, foot + 14 * s, 25 * s, side - 8, { gap: .04 })
    }
    label(plain ? 'lifealpha.app' : days, plain ? W / 2 : pad, shape === 'story' ? 1640 : 1276, 18, w * .56, quiet, { align: plain ? 'center' : 'left', gap: .14 }); if (!plain) label('lifealpha.app', W - pad, shape === 'story' ? 1640 : 1276, 18, w * .4, light, { align: 'right', gap: .14 })
  }
  // Rank, level and XP beside each other, for the wide picture.
  async function results(x, y, w, s, dark = false) {
    const part = w / 3, main = dark ? ink : ivory, faint = dark ? ink : light, more = dark ? { cut: true } : {}
    if (data.rank) { await badge(x + part / 2, y, 130 * s); label(rankName, x + part / 2, y + 104 * s, 21 * s, part - 14, main, { gap: .1, ...more }); if (data.provisional) label('Provisional', x + part / 2, y + 130 * s, 16 * s, part - 14, dark ? ink : quiet, { gap: .1, ...more }) }
    text(String(data.level), x + part * 1.5, y + 66 * s, 78 * s, part, { font: serif, colour: main, ...more }); label('Level', x + part * 1.5, y + 104 * s, 21 * s, part - 14, faint, more)
    text(number(data.xp), x + part * 2.5, y + 62 * s, 46 * s, part - 14, { font: serif, colour: main, ...more }); label('XP', x + part * 2.5, y + 104 * s, 21 * s, part - 14, faint, more)
  }

  // ---------- metal: a solid card of the metal that was earned, engraved ----------
  async function metalCard() {
    ctx.fillStyle = around(W / 2, H * .45, Math.max(W, H) * .75, [[0, '#23211e'], [1, '#050505']]); ctx.fillRect(0, 0, W, H)
    const card = { post: [60, 60, 960, 1230], story: [70, 270, 940, 1380], wide: [36, 36, 1128, 558] }[shape], [cx, cy, cw, ch] = card, round = wide ? 34 : 46
    const path = (x, y, w, h, radius) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, radius) }
    ctx.save(); ctx.shadowColor = '#000'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; path(cx, cy, cw, ch, round); ctx.fillStyle = middle; ctx.fill(); ctx.restore()
    ctx.save(); path(cx, cy, cw, ch, round); ctx.clip()
    ctx.fillStyle = across(cx, cy, cx + cw, cy + ch, [[0, middle], [.16, light], [.3, shine], [.44, light], [.62, middle], [.8, light], [.92, shine], [1, light]]); ctx.fillRect(cx, cy, cw, ch)
    grain(ctx, cx, cy, cw, ch, .3, true)
    // Fine engraved waves, as on a banknote.
    ctx.strokeStyle = shadow; ctx.lineWidth = 1; ctx.globalAlpha = .16
    for (let i = 0; i < 46; i++) { ctx.beginPath(); for (let x = 0; x <= cw; x += 8) ctx.lineTo(cx + x, cy + ch * .62 + i * 14 * (ch / 1230) + Math.sin(x / 70 + i * .22) * 24 * Math.cos(x / 260 + i * .05)); ctx.stroke() }
    ctx.globalAlpha = 1; ctx.restore()
    // The edge: light above, shade below, and a thin engraved line.
    path(cx + 1.5, cy + 1.5, cw - 3, ch - 3, round); ctx.lineWidth = 3; ctx.strokeStyle = across(0, cy, 0, cy + ch, [[0, shine], [.5, light], [1, shadow]]); ctx.stroke()
    path(cx + 20, cy + 20, cw - 40, ch - 40, round - 16); ctx.lineWidth = 1.5; ctx.strokeStyle = shadow + '99'; ctx.stroke()
    // A window with an arched top, sunk into the metal.
    const v = wide ? { x: cx + 48, y: cy + 48, w: 430, h: ch - 96 } : { x: cx + cw / 2 - 330, y: cy + 118, w: 660, h: { post: 640, story: 760 }[shape] + (name ? 0 : 60) }
    const arch = grow => { const { x, y, w, h } = { x: v.x - grow, y: v.y - grow, w: v.w + 2 * grow, h: v.h + 2 * grow }, r = w / 2; ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.closePath() }
    arch(12); ctx.fillStyle = across(0, v.y, 0, v.y + v.h, [[0, shadow], [.5, middle], [1, shine]]); ctx.fill()
    arch(5); ctx.fillStyle = across(0, v.y, 0, v.y + v.h, [[0, '#120e08'], [1, shadow]]); ctx.fill()
    ctx.save(); arch(0); ctx.clip()
    ctx.fillStyle = around(v.x + v.w / 2, v.y + v.h * .42, v.h * .75, [[0, middle], [.45, shadow], [1, '#0a0806']]); ctx.fillRect(v.x, v.y, v.w, v.h)
    ctx.strokeStyle = shine; ctx.globalAlpha = .07; ctx.lineWidth = 2
    for (let i = 0; i < 72; i++) { const a = i * Math.PI / 36; ctx.beginPath(); ctx.moveTo(v.x + v.w / 2, v.y + v.h * .42); ctx.lineTo(v.x + v.w / 2 + Math.cos(a) * 900, v.y + v.h * .42 + Math.sin(a) * 900); ctx.stroke() }
    ctx.globalAlpha = 1
    if (!plain) { const size = (v.h - (wide ? 20 : 46)) / 480; person(v.x + v.w / 2, v.y + v.h - 480 * size, size, 0) }
    ctx.shadowColor = '#000'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12; ctx.lineWidth = 16; ctx.strokeStyle = '#000'; arch(10); ctx.stroke()   // the shade of the edge
    ctx.restore()
    if (plain && score) { text(score, v.x + v.w / 2, v.y + v.h * .62, v.w * .55, v.w * .8, { font: serif, colour: foil }); label('90-day score', v.x + v.w / 2, v.y + v.h * .74, wide ? 18 : 26, v.w * .8, light) }
    const cut = { colour: ink, cut: true }
    if (wide) {
      const x = v.x + v.w + 50, w = cx + cw - 56 - x, c = x + w / 2
      text(name || 'LifeAlpha', c, cy + 104, 52, w, { font: serif, ...cut })
      if (plain) { text(say(days), c, cy + 270, 34, w, cut); text(say(run), c, cy + 320, 24, w, cut) } else {
        if (score) { text(score, c, cy + 296, 204, w, { font: serif, ...cut }); label('90-day score', c, cy + 340, 20, w, ink, { cut: true }) }
        upright(x + w / 3, cy + 384, 90, shadow); upright(x + w * 2 / 3, cy + 384, 90, shadow); await results(x, cy + 386, w, .8, true)
      }
      label('lifealpha.app', c, cy + ch - 34, 14, w, ink, { cut: true })
      return
    }
    const s = shape === 'story' ? 1.12 : 1, x = cx + 62, w = cw - 124, c = W / 2, top = v.y + v.h
    label('LifeAlpha', c, cy + 80, 24, w, ink, { gap: .42, cut: true })
    if (name) text(name, c, top + 86 * s, 62 * s, w, { font: serif, ...cut })
    if (plain) { text(say(days), c, top + 200 * s, 46 * s, w, cut); text(say(run), c, top + 262 * s, 32 * s, w, cut) } else {
      const mid = 320 * s, side = (w - mid) / 2, foot = v.y + { post: 640, story: 760 }[shape] + 304 * s, r = score ? x + w - side / 2 : c   // alone, the level stands in the middle
      if (score) { text(score, c, foot, 230 * s, mid, { font: serif, ...cut }); label('90-day score', c, foot + 48 * s, 22 * s, mid, ink, { cut: true }) }
      if (data.rank) { await badge(x + side / 2, foot - 128 * s, 164 * s); label(rankName, x + side / 2, foot + 14 * s, 21 * s, side - 8, ink, { gap: .12, cut: true }); if (data.provisional) label('Provisional', x + side / 2, foot + 48 * s, 16 * s, side - 8, ink, { gap: .12, cut: true }) }
      label('Level', r, foot - 108 * s, 21 * s, side - 8, ink, { cut: true }); text(String(data.level), r, foot - 24 * s, 84 * s, side, { font: serif, ...cut }); text(xp, r, foot + 14 * s, 25 * s, side - 8, { gap: .04, ...cut })
      if (score) { upright(x + side, foot - 130 * s, 170 * s, shadow); upright(x + w - side, foot - 130 * s, 170 * s, shadow) }
    }
    if (!plain) { label(days, x, cy + ch - 46, 17, w * .56, ink, { align: 'left', gap: .14, cut: true }); label('lifealpha.app', x + w, cy + ch - 46, 17, w * .4, ink, { align: 'right', gap: .14, cut: true }) } else label('lifealpha.app', c, cy + ch - 46, 17, w, ink, { cut: true })
  }
}

// ---------- the dialog ----------
let shown = null, shape = 'post', picture = null, turn = 0, look = 'metal'

// TRIAL, on staging and in the preview only: two looks to choose from. Once one is chosen, this block, #shareTrial, its styles
// and the other look in draw() go. The colour is no choice: it comes from the score.
const trial = !['lifealpha.app', 'www.lifealpha.app'].includes(location.hostname)
let trialTurn = 0
async function showTrial() {
  const mine = ++trialTurn
  for (const button of el('shareLooks').children) {
    const drawn = await draw(shape, shown, el('shareName').value.trim(), button.dataset.look), small = button.firstChild
    if (mine !== trialTurn) return
    button.setAttribute('aria-pressed', String(button.dataset.look === look))
    small.width = 400; small.height = Math.round(400 * drawn.height / drawn.width)
    const ctx = small.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(drawn, 0, 0, small.width, small.height)
  }
}
el('shareLooks').addEventListener('click', event => {
  const button = event.target.closest('button')
  if (!button) return
  look = button.dataset.look
  update()
})
async function show() {
  const mine = ++turn, blob = await new Promise(async (resolve, reject) => { try { (await draw(shape, shown, el('shareName').value.trim(), look)).toBlob(resolve, 'image/png') } catch (error) { reject(error) } })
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
  show().catch(() => { el('shareNote').textContent = 'The picture could not be made. Try again.' }).then(() => trial && showTrial())
}
function open(data) {
  shown = data
  el('shareNote').textContent = data.score === null ? 'Log one full day to get your 90-day score.' : data.character ? 'Shows your character with its medals, rank, level, XP and 90-day score. Never what you did.' : 'Shows your 90-day score, full days and longest streak. Never what you did.'
  el('shareColour').textContent = `The colour is earned with the 90-day score: bronze below ${data.silver}, silver from ${data.silver}, gold from ${data.gold}.`
  el('shareTrial').hidden = !trial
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
