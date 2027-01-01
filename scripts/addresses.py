"""Write the small files that give every page its address, also after a reload and from a bookmark.

usage: python scripts/addresses.py          writes them
       python scripts/addresses.py --check  only says which differ from what this file would write

GitHub Pages serves /tools from tools.html and /app/insights from app/insights.html, but it can't be told to answer other addresses.
- app/...: every address of the app (routes.js). Each hands its address to app.html, which puts it back.
- login, signup, demo: the form of the home page, and the app with example data.
- an address that has moved: sends people and search engines on to the new one.
"""
import re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent

routes = (ROOT / "routes.js").read_text(encoding="utf-8")
block = lambda name: re.search(rf"const {name} = {{(.*?)\n?}}\n", routes, re.S)[1]
APP = ["", *re.findall(r": '(/[\w/-]+)'", block("PAGES")), *re.findall(r"^  '(/[\w/-]+)'", block("PARTS"), re.M), *re.findall(r"'(/[\w/-]+)':", block("OTHER"))]
MOVED = {"guide": "/guides", **{name: "/tools/" + name for name in ("168-hour-week-calculator", "screen-time-calculator", "learning-hours-calculator", "productivity-calculator", "work-life-balance-calculator", "time-audit", "time-tracker")}}
# file => title, the address that opens instead, and whether what follows the address (? and #) goes along
START = {"login": ("Sign in", "/?open=login"), "signup": ("Create your free account", "/?open=signup"), "demo": ("Demo", "/app.html?demo")}

# These files only lead on: nothing but their own line may run.
POLICY = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'">"""
def app(path):
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">{POLICY}<meta name="robots" content="noindex"><title>LifeAlpha</title><link rel="icon" href="/icons/tab-32.png" type="image/png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.json">
<script>location.replace('/app.html?to=' + encodeURIComponent((location.pathname.replace(/^\\/app/, '') || '/') + location.search) + location.hash)</script></head><body><noscript>LifeAlpha needs JavaScript.</noscript></body></html>
"""
def start(name, title, to):
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">{POLICY}<title>{title} · LifeAlpha</title><link rel="icon" href="/icons/tab-32.png" type="image/png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.json">
<script>location.replace('{to}' + location.search.replace('?', '&') + location.hash)</script></head><body><noscript>LifeAlpha needs JavaScript.</noscript></body></html>
"""
def moved(to):
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">{POLICY}<title>LifeAlpha</title><link rel="canonical" href="https://lifealpha.app{to}"><link rel="icon" href="/icons/tab-32.png" type="image/png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.json">
<script>location.replace('{to}' + location.search + location.hash)</script><meta http-equiv="refresh" content="0; url={to}"></head><body><a href="{to}">lifealpha.app{to}</a></body></html>
"""
FILES = {**{f"app{path or '/index'}.html": app(path) for path in APP}, **{f"{name}.html": start(name, *rest) for name, rest in START.items()}, **{f"{name}.html": moved(to) for name, to in MOVED.items()}}

if __name__ == "__main__":
    check, different = "--check" in sys.argv, []
    for name, text in FILES.items():
        file = ROOT / name
        if not file.exists() or file.read_text(encoding="utf-8") != text: different.append(name)
        if not check: file.parent.mkdir(parents=True, exist_ok=True); file.write_text(text, encoding="utf-8")
    different += [str(file.relative_to(ROOT)) for file in (ROOT / "app").rglob("*.html") if str(file.relative_to(ROOT)) not in FILES]   # an address that is gone
    print("differs:" if check else "written:", ", ".join(different) or "nothing")
    sys.exit(1 if different and check else 0)
