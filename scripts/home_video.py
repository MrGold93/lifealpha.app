"""Films the short tour on the home page from the demo, in every language. Run it again when these pages or pop-ups change:

    python3 -m http.server 8125 &
    python3 scripts/home_video.py http://127.0.0.1:8125/ [language ...]

Needs ffmpeg. The clock of the page stands still between two frames, so a slow computer makes the same film.
Browsers keep a film they have seen: give a changed one a new NAME, also in index.html and tests/run_tests.py.
"""
import asyncio, datetime, os, pathlib, subprocess, sys, tempfile
from playwright.async_api import async_playwright

OUT = pathlib.Path(__file__).resolve().parent.parent / 'pictures'
NAME, FPS, WIDTH, HEIGHT = 'play', 30, 1120, 700
POSTER = 6.4   # the second of the film that stands there before it is played
# Two lines for each scene: log, the full day, the rank, the new colour of the card, the end.
WORDS = {
    'en': (('Log', 'your day'), ('Full', 'day!'), ('Rank', 'up!'), ('Go for', 'gold!'), ('Your', 'turn!')),
    'sl': (('Zabeleži', 'svoj dan'), ('Popoln', 'dan!'), ('Višji', 'rang!'), ('Gremo', 'po zlato!'), ('Zdaj si ti', 'na vrsti!')),
    'de': (('Trag deinen', 'Tag ein'), ('Tag', 'komplett!'), ('Neuer', 'Rang!'), ('Hol dir', 'Gold!'), ('Jetzt', 'du!')),
    'es': (('Registra', 'tu día'), ('¡Día', 'completo!'), ('¡Subes', 'de rango!'), ('¡A por', 'el oro!'), ('¡Te toca', 'a ti!')),
    'fr': (('Note', 'ta journée'), ('Journée', 'complète !'), ('Rang', 'supérieur !'), ('Vise', 'l’or !'), ('À toi', 'de jouer !')),
}
STYLE = '''#demoBar,.sidebar,#ledgerChat,.ledger-chat,[class*=staging],[class*=phone-nav],#helpAsk,.quote-banner,.insight-quote,#celebration{display:none!important}.layout{display:block!important}
html{scroll-behavior:auto!important;overflow:hidden}*{caret-color:transparent!important}
@property --film-turn{syntax:'<angle>';inherits:false;initial-value:0deg}
#film{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none;overflow:hidden;pointer-events:none;color:#fff}
#filmHand{position:absolute;width:56px;height:56px;margin:-28px;border-radius:50%;background:#ffdc91b0;border:4px solid #fff;box-shadow:0 4px 18px #0009}#filmHand.press{scale:.72;background:#ffdc91}
#filmWords{position:absolute;left:52px;top:50%;translate:0 -50%;font:900 var(--size,124px)/.98 "Inter Display","Inter","Segoe UI",system-ui,sans-serif;letter-spacing:-.03em;white-space:nowrap;text-shadow:0 6px 0 #0004,0 14px 40px #0008}
#filmWords b{display:block;font-weight:900;transform-origin:0 60%;animation:film-pop .42s calc(var(--i)*.13s + var(--wait,0s)) cubic-bezier(.2,.9,.3,1.5) backwards}#filmWords.still b{animation:none}#filmWords b+b{color:#ffd45e}
#filmWords.middle{left:0;right:0;text-align:center}#filmWords.middle b{transform-origin:50% 60%}#filmWords small{display:block;margin-top:26px;font:700 40px/1 "Inter","Segoe UI",system-ui,sans-serif;letter-spacing:0;animation:film-pop .42s .3s cubic-bezier(.2,.9,.3,1.5) backwards}
#filmWipe{position:absolute;inset:0;background:#ffd45e;clip-path:circle(0)}
#film i{position:absolute;left:var(--x);top:var(--y);width:15px;height:25px;border-radius:4px;opacity:0;animation:film-fly 1.6s var(--wait) cubic-bezier(.12,.7,.4,1)}
#film.shade{background:linear-gradient(90deg,#0d231aeb 14%,#0d231a00 56%)}
#film.end{background:repeating-conic-gradient(from var(--film-turn),#ffffff14 0 9deg,#0000 9deg 24deg),radial-gradient(circle,#2f8f63,#0d3a28 72%);animation:film-turn 20s linear infinite}
dialog:is(#loggingReward,#rankChange,#metalChange)::backdrop{background:repeating-conic-gradient(from var(--film-turn) at var(--at,71%) 50%,#ffffff17 0 9deg,#0000 9deg 24deg),radial-gradient(circle at var(--at,71%) 50%,var(--glow),var(--deep) 76%);animation:film-turn 20s linear infinite;backdrop-filter:none;opacity:1}
#loggingReward::backdrop{--glow:#35a874;--deep:#0c3324}#rankChange::backdrop{--glow:#3f86d8;--deep:#0d1f45}#metalChange::backdrop{--at:50%;--glow:#d99a2b;--deep:#4a2503}
#loggingReward,#rankChange{translate:238px 0;box-shadow:0 30px 80px #0009}#loggingReward{scale:1.08;transform-origin:50% 116px}#rankChange{scale:1.34}dialog:has(.picker-option){scale:1.2}#metalChange{scale:1.28;box-shadow:0 30px 80px #0009}
#loggingReward :is(.btn,a.btn),#rankChange .btn,#metalChange .btn{display:none!important}
#loggingReward[open]{animation:day-open .4s cubic-bezier(.2,.9,.3,1.15),film-punch .5s 1.42s ease-out,film-near 1.95s cubic-bezier(.6,0,.2,1)}#rankChange[open]{animation:day-open .4s cubic-bezier(.2,.9,.3,1.15),film-punch .5s 1.45s ease-out}#metalChange[open]{animation:day-open .4s cubic-bezier(.2,.9,.3,1.15),film-punch .5s 1.5s ease-out}
@keyframes film-pop{from{opacity:0;transform:translateY(60px) scale(.5) rotate(-7deg)}}
/* The ring fills the picture first; the rest of the pop-up comes with the burst. */
@keyframes film-near{0%,70%{scale:2.15;translate:238px 205px;animation-timing-function:cubic-bezier(.3,.9,.3,1.1)}}
#filmWords.leave{left:104px;animation:film-leave .25s 1.45s ease-in forwards}@keyframes film-leave{to{opacity:0;transform:translateX(-160px)}}
@keyframes film-turn{to{--film-turn:360deg}}
@keyframes film-punch{25%{transform:scale(1.07) rotate(-1.2deg)}55%{transform:scale(.985) rotate(.5deg)}}
@keyframes film-fly{0%{opacity:1;transform:rotate(var(--turn)) translateY(-60px)}60%{opacity:1}100%{opacity:0;transform:translateY(190px) rotate(var(--turn)) translateY(calc(-1*var(--far))) rotate(var(--spin))}}'''
# Everything the film adds to the page. Only filmNext moves the time of the animations.
SCRIPT = '''() => {
  const film = Object.assign(document.createElement('div'), { id: 'film', popover: 'manual', translate: false })
  film.innerHTML = '<div id="filmConfetti"></div><div id="filmWords"></div><div id="filmHand" hidden></div><div id="filmWipe"></div>'
  document.body.append(film)
  const started = new Map(); let now = 0
  window.filmNext = ms => { now += ms
    for (const animation of document.getAnimations()) { if (!started.has(animation)) { animation.pause(); started.set(animation, now) } animation.currentTime = now - started.get(animation) } }
  // The film stays in front of the pop-ups: whatever opened last is on top.
  window.filmScene = ({ words = [], look = '', size = 124, small = '', wait = 0, confetti = null }) => {
    film.hidePopover(); film.className = look; film.showPopover()
    filmWords.className = look === 'end' ? 'middle' : look; filmWords.style.setProperty('--size', size + 'px'); filmWords.style.setProperty('--wait', wait + 's')
    filmWords.replaceChildren(...words.map((text, i) => { const line = document.createElement('b'); line.textContent = text; line.style.setProperty('--i', i); return line }), ...small ? [Object.assign(document.createElement('small'), { textContent: small })] : [])
    filmWords.classList.add('still')   // measured at full size, before the lines pop in
    const most = look === 'end' ? 1000 : look === 'shade' ? 520 : 440, wide = Math.max(...[...filmWords.querySelectorAll('b')].map(line => { const range = document.createRange(); range.selectNodeContents(line); return range.getBoundingClientRect().width }), 0)
    if (wide > most) filmWords.style.setProperty('--size', Math.floor(size * most / wide) + 'px')
    filmWords.classList.remove('still')
    const colours = ['#ffd45e', '#ff6b6b', '#4fd1ff', '#7be495', '#c79bff', '#fff']
    filmConfetti.innerHTML = confetti ? Array.from({ length: 54 }, (_, i) => `<i style="--x:${confetti.x}px;--y:${confetti.y}px;--wait:${confetti.wait}s;--turn:${i * 360 / 54 + i % 3 * 4}deg;--far:${[330, 520, 430, 610][i % 4]}px;--spin:${i % 2 ? 500 : -420}deg;background:${colours[i % 6]}"></i>`).join('') : ''
  }
}'''
ease = lambda t: t * t * (3 - 2 * t)

async def film(browser, base, language, folder):
    context = await browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, color_scheme='dark', locale='en-GB' if language == 'en' else language, timezone_id='UTC')
    await context.add_init_script(f"localStorage.setItem('lifealpha-language', '{language}')")
    page = await context.new_page(); frames = 0; page.on('pageerror', lambda error: print(language, error))
    # At ten in the evening four half hours of the example day are left, and logging them completes it.
    evening = datetime.datetime(2026, 12, 28, 22, 0, tzinfo=datetime.timezone.utc)
    await page.clock.install(time=evening)
    await page.goto(base + 'app.html?demo#entry'); await page.wait_for_selector('#demoBar:not([hidden])', state='attached'); await page.wait_for_timeout(2500)
    await page.add_style_tag(content=STYLE); await page.evaluate(SCRIPT)
    await page.evaluate("""() => { document.querySelectorAll('dialog[open]').forEach(d => d.close())
      for (const node of document.querySelectorAll('body>*')) if (node.id !== 'film' && getComputedStyle(node).position === 'fixed' || node.textContent.startsWith('STAGING')) node.style.setProperty('display', 'none', 'important') }""")
    await page.clock.pause_at(evening + datetime.timedelta(minutes=1))
    hand, wipe = [WIDTH * .9, HEIGHT * 1.05], 0

    async def shoot(count=1, speed=1):
        nonlocal frames, wipe
        for _ in range(count):
            await page.clock.run_for(round(1000 / FPS * speed)); await page.evaluate('ms => filmNext(ms)', 1000 / FPS * speed)
            if wipe: wipe -= 1; await page.evaluate("r => { filmWipe.style.clipPath = r ? `circle(${r}%)` : 'circle(0)' }", [0, 34, 78][wipe] if wipe < 3 else 100)
            (folder / f'{frames:04}.jpg').write_bytes(await page.screenshot(type='jpeg', quality=92)); frames += 1
    async def cover():
        """A yellow circle grows over the scene; the next one starts below it."""
        nonlocal wipe
        for size in (22, 58, 100):
            await page.evaluate("r => { filmWipe.style.clipPath = `circle(${r}%)` }", size); await shoot()
        wipe = 4
    async def move(x, y, seconds):
        start = list(hand); steps = round(seconds * FPS)
        for i in range(1, steps + 1):
            t = ease(i / steps); hand[:] = [start[0] + (x - start[0]) * t, start[1] + (y - start[1]) * t]
            await page.mouse.move(*hand); await page.evaluate("([x, y]) => { filmHand.hidden = false; filmHand.style.left = x + 'px'; filmHand.style.top = y + 'px' }", hand); await shoot()
    async def press(down):
        await (page.mouse.down() if down else page.mouse.up()); await page.evaluate("down => filmHand.classList.toggle('press', down)", down)
    async def scene(**what):
        await page.evaluate('what => filmScene(what)', what)
    async def middle(node):
        box = await node.bounding_box(); return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2

    log, full, rank, gold, end = WORDS[language]
    # 1: drag over the last free time of the day and choose an activity
    await page.evaluate("""() => { const slots = document.getElementById('entrySlots'), box = slots.getBoundingClientRect(); scrollTo(0, box.top + scrollY - 40)
      Object.assign(slots.style, { transformOrigin: '100% 100%', transform: 'scale(1.35)', filter: 'saturate(1.3) brightness(1.35)' }); [...slots.querySelectorAll('.slot')].slice(44).forEach((slot, i) => slot.dataset.film = i) }""")
    await scene(words=log, look='shade')
    await shoot(8)
    await move(*await middle(page.locator('[data-film="0"]')), .4); await press(True); await move(*await middle(page.locator('[data-film="3"]')), .45); await press(False)
    await scene(look=''); await shoot(6)
    choice = page.locator('.picker-option').nth(4); await move(*await middle(choice), .35); await press(True); await shoot(2); await press(False)
    # 2: that was the last one, so the app celebrates the day by itself
    await page.wait_for_selector('#loggingReward[open]', timeout=5000)
    await page.evaluate("filmHand.hidden = true; filmWipe.style.clipPath = 'circle(100%)'"); wipe = 4
    await scene(words=full, confetti={'x': 798, 'y': 190, 'wait': 1.42}); await shoot(86, 1.2); await cover()
    # 3 and 4: the same pop-ups with example numbers
    await page.evaluate("""() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.querySelectorAll('dialog[open]').forEach(d => d.close())
      lifeCelebrations.showRank({ from: 15, to: 16, average: 112.4, missing: 3.2 }) }""")
    await scene(words=rank, confetti={'x': 798, 'y': 330, 'wait': 1.45}); await shoot(66, 1.15); await cover()
    await page.evaluate("""() => { document.querySelectorAll('dialog[open]').forEach(d => d.close())
      const pins = [['Silver', '🥈'], ['Active lifestyle', '🏃'], ['Bookworm', '📖'], ['Weekend family', '👪']].map(([name, icon]) => ({ name, tier: '', icon }))
      lifeCelebrations.showMetal({ from: 'silver', to: 'gold', score: 75, before: 74, silver: 60, gold: 75, card: { look: { uniform: 0, sex: 'male', tone: 'medium', hair: null, country: null }, pins, rank: 16, provisional: false, level: 10, progress: .84 } }) }""")
    await scene(words=gold, look='leave', confetti={'x': 760, 'y': 350, 'wait': 1.5}); await shoot(78, 1.2); await cover()
    # 5: the end
    await page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
    await scene(words=end, look='end', size=170, small='LifeAlpha.app', confetti={'x': 560, 'y': 340, 'wait': .1}); await shoot(40)
    await context.close(); return frames

async def main(base, languages):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=['--no-sandbox'], **({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
        async def one(language):
            with tempfile.TemporaryDirectory() as folder:
                frames = await film(browser, base, language, pathlib.Path(folder)); name = str(OUT / f'{NAME}-{language}')
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', f'{folder}/%04d.jpg', '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-crf', '32', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', name + '.mp4'], check=True)
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(POSTER), '-i', name + '.mp4', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', name + '.webp'], check=True)
                print(language, round(frames / FPS, 1), 's')
        await asyncio.gather(*map(one, languages)); await browser.close()

asyncio.run(main(sys.argv[1], sys.argv[2:] or list(WORDS)))
