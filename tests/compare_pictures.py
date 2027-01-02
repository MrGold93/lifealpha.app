"""Compares pictures of every page with those of another version, so that a change nobody meant to make is seen.

    python tests/compare_pictures.py origin/main        the version to compare with
    python tests/compare_pictures.py origin/main out    where to put the pictures (default: pictures-compared)

Both versions are drawn by the same browser, with the same fonts, the demo data and the same moment on the clock, so only
the code can make a difference. Open index.html in that folder: before, after, and the changed places in red.
A difference is not a failure. Someone has to look at it.
Env:  CHROME_PATH=/path/to/chrome     (optional; defaults to Playwright's Chromium)
"""
import asyncio, html, mimetypes, os, pathlib, subprocess, sys
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
WIDTHS, NOW, BASE = (390, 768, 1440), '2026-03-18T10:15:00Z', 'https://pictures.test/'
PAGES = [('home', 'index.html')] + [(name, name + '.html') for name in ('tools', 'guide', 'privacy')] + [(name, 'app.html?demo#' + name) for name in ('breakdown', 'insights', 'ratings', 'focus', 'goals', 'resources', 'entry', 'profile', 'catalogue')]
STILL = '*,::before,::after{animation:none!important;transition:none!important;caret-color:transparent!important}#envBanner,#dailyQuote,#quoteAuthor,canvas[id*=haracter],.pg-character,.version-button,[data-version],video{visibility:hidden!important}'
# How many pixels differ clearly, and a picture that shows where
COMPARE = """async ([a, b]) => {
  const open = async data => { const picture = new Image(); picture.src = 'data:image/png;base64,' + data; await picture.decode(); return picture }
  const [before, after] = [await open(a), await open(b)], width = Math.max(before.width, after.width), height = Math.max(before.height, after.height)
  const pixels = picture => { const canvas = new OffscreenCanvas(width, height), pen = canvas.getContext('2d'); pen.drawImage(picture, 0, 0); return pen.getImageData(0, 0, width, height) }
  const one = pixels(before), two = pixels(after), canvas = Object.assign(document.createElement('canvas'), { width, height }); let changed = 0
  for (let i = 0; i < one.data.length; i += 4) {
    const differs = Math.abs(one.data[i] - two.data[i]) + Math.abs(one.data[i + 1] - two.data[i + 1]) + Math.abs(one.data[i + 2] - two.data[i + 2]) > 60
    if (differs) { changed++; two.data.set([230, 30, 50, 255], i) } else for (let k = 0; k < 3; k++) two.data[i + k] = 200 + two.data[i + k] / 5
  }
  canvas.getContext('2d').putImageData(two, 0, 0); return [changed / (width * height), canvas.toDataURL('image/png').split(',')[1]] }"""

def reader(version):
    """The files of a version: of a commit, or None for those in this folder."""
    def read(name):
        if version is None: path = ROOT / name; return path.read_bytes() if path.is_file() else None
        found = subprocess.run(['git', 'show', f'{version}:{name}'], cwd=ROOT, capture_output=True); return found.stdout if found.returncode == 0 else None
    return read

async def photograph(browser, read, width, address):
    context = await browser.new_context(viewport={'width': width, 'height': 900}, timezone_id='Europe/Ljubljana', locale='en-GB', reduced_motion='reduce')
    async def serve(route):
        name = route.request.url.removeprefix(BASE).split('?')[0].split('#')[0] or 'index.html'; name += '' if '.' in name.split('/')[-1] else '.html'   # as GitHub Pages does
        body = read(name) if route.request.url.startswith(BASE) else None
        await (route.fulfill(status=200, body=body, content_type=mimetypes.guess_type(name)[0] or 'text/plain') if body is not None else route.abort())
    await context.route('**/*', serve); await context.add_init_script((ROOT / 'tests' / 'fake_backend.js').read_text(encoding='utf-8') + "\n;try{sessionStorage.setItem('lifealpha-demo-guide','closed')}catch{}")
    page = await context.new_page(); await page.clock.install(time=NOW); await page.goto(BASE + address)
    if '#' in address: await page.wait_for_selector('#demoBar:not([hidden])', state='attached')
    await page.clock.run_for(3000)
    await page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())"); await page.add_style_tag(content=STILL); await page.clock.run_for(500)
    picture = await page.screenshot(full_page=True); await context.close(); return picture

async def main(version, out):
    import base64
    out.mkdir(parents=True, exist_ok=True); before, after, found = reader(version), reader(None), []
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=['--no-sandbox'], **({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
        judge, few, new = await browser.new_page(), asyncio.Semaphore(4), set()
        async def compare(name, address, width):
            async with few:
                if before(address.split('?')[0].split('#')[0]) is None: new.add(name); return
                one = await photograph(browser, before, width, address); two = await photograph(browser, after, width, address)
            share, marked = (0, None) if one == two else await judge.evaluate(COMPARE, [base64.b64encode(one).decode(), base64.b64encode(two).decode()])
            if share < .00002: return
            for kind, data in (('before', one), ('after', two), ('changed', base64.b64decode(marked))): (out / f'{name}-{width}-{kind}.png').write_bytes(data)
            found.append((share, name, width))
        await asyncio.gather(*[compare(name, address, width) for name, address in PAGES for width in WIDTHS]); await browser.close()
    found.sort(reverse=True)
    rows = ''.join(f'<h2>{name}, {width} wide: {share:.2%} changed</h2><div>' + ''.join(f'<figure><figcaption>{kind}</figcaption><a href="{name}-{width}-{kind}.png"><img src="{name}-{width}-{kind}.png" loading="lazy"></a></figure>' for kind in ('before', 'after', 'changed')) + '</div>' for share, name, width in found)
    (out / 'index.html').write_text(f'<!doctype html><meta charset="utf-8"><title>Pictures compared</title><style>body{{font:15px system-ui;margin:24px}}div{{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}}figure{{margin:0}}img{{width:100%;border:1px solid #ccc}}</style><h1>Compared with {html.escape(version)}</h1>{rows or "<p>Every page looks the same.</p>"}', encoding='utf-8')
    total = (len(PAGES) - len(new)) * len(WIDTHS)
    if not total: sys.exit('No page was compared.')
    print(f'{len(found)} of {total} pictures differ from {version}.' + (f' Without a picture before: {", ".join(sorted(new))}.' if new else '') + ''.join(f'\n  {name} at {width}: {share:.2%}' for share, name, width in found))

if __name__ == '__main__': asyncio.run(main(sys.argv[1], pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'pictures-compared')))
