"""Takes the pictures of the app on the home page from the demo, in every language. Run it again when these cards change:

    python3 -m http.server 8125 &
    python3 scripts/home_pictures.py http://127.0.0.1:8125/
"""
import asyncio, base64, os, pathlib, sys
from playwright.async_api import async_playwright

OUT = pathlib.Path(__file__).resolve().parent.parent / 'pictures'
# name, page, card, width of the window
PICTURES = [('do-more', 'insights', '#drivers', 640), ('today', 'insights', '#execFocus', 640), ('week', 'breakdown', '#weekReview', 1200), ('week-phone', 'breakdown', '#weekReview', 390)]
HIDDEN = '#demoBar,#ledgerChat,.ledger-chat,[class*=staging],[class*=phone-nav]{display:none!important}.insight-quote{display:none!important}'
AS_WEBP = """async png => { const picture = new Image(); picture.src = 'data:image/png;base64,' + png; await picture.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height }); canvas.getContext('2d').drawImage(picture, 0, 0);
  return canvas.toDataURL('image/webp', .86).split(',')[1] }"""

async def main(base):
    OUT.mkdir(exist_ok=True)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=['--no-sandbox'], **({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
        for language in ('en', 'sl', 'de', 'es', 'fr'):
            context = await browser.new_context(device_scale_factor=2, viewport={'width': 1200, 'height': 2200})
            await context.add_init_script(f"localStorage.setItem('lifealpha-language', '{language}'); sessionStorage.setItem('lifealpha-demo-guide', 'closed'); localStorage.setItem('life-alpha-insights', 'all')")
            page = await context.new_page()
            await page.goto(base + 'app.html?demo'); await page.wait_for_selector('#demoBar:not([hidden])', state='attached'); await page.wait_for_timeout(2500)
            await page.add_style_tag(content=HIDDEN)
            for name, where, card, width in PICTURES:
                await page.set_viewport_size({'width': width, 'height': 2200}); await page.evaluate("where => location.hash = where", where); await page.wait_for_timeout(1200)
                png = await page.locator(card).screenshot(animations='disabled')
                webp = await page.evaluate(AS_WEBP, base64.b64encode(png).decode())
                (OUT / f'{name}-{language}.webp').write_bytes(base64.b64decode(webp))
            await context.close()
        await browser.close()

asyncio.run(main(sys.argv[1]))
