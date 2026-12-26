"""Films the short tour on the home page from the demo, in every language. Run it again when these pages change:

    python3 -m http.server 8125 &
    python3 scripts/home_video.py http://127.0.0.1:8125/ [language ...]

Needs ffmpeg. Every frame is set up and photographed on its own, so a slow computer makes the same film.
"""
import asyncio, os, pathlib, subprocess, sys, tempfile
from playwright.async_api import async_playwright

OUT = pathlib.Path(__file__).resolve().parent.parent / 'pictures'
FPS, WIDTH, HEIGHT = 15, 1120, 700
WORDS = {
    'en': ('Log your day in half hours', 'See how you did', 'Learn what helps the next day', 'Keep your life in balance'),
    'sl': ('Zabeleži dan po pol ure', 'Poglej, kako ti gre', 'Spoznaj, kaj pomaga naslednjemu dnevu', 'Ohrani življenje v ravnovesju'),
    'de': ('Trag deinen Tag in halben Stunden ein', 'Sieh, wie es lief', 'Lerne, was dem nächsten Tag hilft', 'Halte dein Leben im Gleichgewicht'),
    'es': ('Registra tu día en medias horas', 'Mira cómo te ha ido', 'Aprende qué ayuda al día siguiente', 'Mantén tu vida en equilibrio'),
    'fr': ('Note ta journée par demi-heures', 'Vois comment ça s’est passé', 'Apprends ce qui aide le lendemain', 'Garde ta vie en équilibre'),
}
STYLE = '''#demoBar,.sidebar,#ledgerChat,.ledger-chat,[class*=staging],[class*=phone-nav],#helpAsk,.quote-banner,.insight-quote{display:none!important}.layout{display:block!important}
html{scroll-behavior:auto!important}*{caret-color:transparent!important}
#filmWords{position:fixed;z-index:2147483647;left:50%;bottom:30px;transform:translateX(-50%);padding:13px 26px;border-radius:40px;background:#ffdc91;color:#20261f;font:600 23px "Segoe UI",system-ui,sans-serif;white-space:nowrap;box-shadow:0 8px 30px #0008}
#filmHand{position:fixed;z-index:2147483647;width:30px;height:30px;margin:-15px;border-radius:50%;background:#ffdc91b0;border:2px solid #fff;box-shadow:0 2px 10px #0008;pointer-events:none}'''
ease = lambda t: t * t * (3 - 2 * t)

async def film(browser, base, language, folder):
    context = await browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, reduced_motion='reduce', locale='en-GB' if language == 'en' else language)
    await context.add_init_script(f"localStorage.setItem('lifealpha-language', '{language}')")
    page = await context.new_page(); frames = 0
    await page.goto(base + 'app.html?demo'); await page.wait_for_selector('#demoBar:not([hidden])', state='attached'); await page.wait_for_timeout(2500)
    await page.add_style_tag(content=STYLE)
    await page.evaluate("""() => { document.querySelectorAll('dialog[open]').forEach(d => d.close());
      for (const node of document.body.children) if (node.textContent.startsWith('STAGING')) node.remove()
      for (const id of ['filmWords', 'filmHand']) document.body.append(Object.assign(document.createElement('div'), { id, translate: false })) }""")
    hand = [WIDTH * .7, HEIGHT * .8]

    async def shoot(count=1):
        nonlocal frames
        picture = await page.screenshot(type='jpeg', quality=92)
        for _ in range(count): (folder / f'{frames:04}.jpg').write_bytes(picture); frames += 1
    async def show(where, words, card, top=70):
        await page.evaluate("where => location.hash = where", where); await page.wait_for_timeout(900)
        await page.evaluate("""([words, card, top]) => { document.getElementById('filmWords').textContent = words; document.getElementById('filmHand').hidden = true
          scrollTo(0, document.querySelector(card).getBoundingClientRect().top + scrollY - top) }""", [words, card, top]); await page.wait_for_timeout(500)
    async def move(x, y, seconds):
        start = list(hand)
        for i in range(1, round(seconds * FPS) + 1):
            t = ease(i / round(seconds * FPS)); hand[:] = [start[0] + (x - start[0]) * t, start[1] + (y - start[1]) * t]
            await page.mouse.move(*hand)
            await page.evaluate("([x, y]) => { const hand = document.getElementById('filmHand'); hand.hidden = false; hand.style.left = x + 'px'; hand.style.top = y + 'px' }", hand); await shoot()
    async def glide(by, seconds):
        start = await page.evaluate('scrollY')
        for i in range(1, round(seconds * FPS) + 1): await page.evaluate("y => scrollTo(0, y)", start + by * ease(i / round(seconds * FPS))); await shoot()
    middle = lambda box: (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)

    words = WORDS[language]
    # 1: drag over free times of today and choose an activity
    await show('entry', words[0], '#entryTitle')
    await page.evaluate("""() => { const free = [...document.querySelectorAll('#entrySlots .slot')].slice(36, 40); free.forEach((slot, i) => slot.dataset.film = i) }""")
    await shoot(FPS // 2)
    first, last = [middle(await page.locator(f'[data-film="{i}"]').bounding_box()) for i in (0, 3)]
    await move(*first, .8); await page.mouse.down(); await move(*last, .8); await page.mouse.up(); await page.wait_for_timeout(300); await shoot(FPS // 2)
    choice = page.locator('.picker-option').nth(3)
    if await choice.is_visible(): await move(*middle(await choice.bounding_box()), .8); await page.mouse.click(*hand); await page.wait_for_timeout(500)
    await page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())"); await shoot(FPS)
    # 2 to 4
    await show('breakdown', words[1], '#level', 40); await shoot(FPS * 2); await glide(620, 1.4); await shoot(FPS)
    await show('insights', words[2], '#dayBefore', 60); await shoot(FPS * 3); await glide(260, 1); await shoot(FPS)
    await show('breakdown', words[3], '#goalBalance', 60); await shoot(FPS * 3)
    await context.close(); return frames

async def main(base, languages):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=['--no-sandbox'], **({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
        async def one(language):
            with tempfile.TemporaryDirectory() as folder:
                frames = await film(browser, base, language, pathlib.Path(folder)); name = str(OUT / f'tour-{language}')
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', f'{folder}/%04d.jpg', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', name + '.mp4'], check=True)
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', '9', '-i', name + '.mp4', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', name + '.webp'], check=True)
                print(language, frames / FPS, 's')
        await asyncio.gather(*map(one, languages)); await browser.close()

asyncio.run(main(sys.argv[1], sys.argv[2:] or list(WORDS)))
