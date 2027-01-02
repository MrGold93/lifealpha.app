"""LifeAlpha end-to-end tests.

Runs the real pages (index.html, app.html, admin.html) in Chromium against an
in-browser stand-in for Firebase (tests/fake_backend.js) that enforces the same
access rules as firestore.rules. All data is generated sample data.

Run:  python tests/run_tests.py --changed     while working: what the change touches, and the essentials
      python tests/run_tests.py goals review  only the groups whose name contains one of the words
      python tests/run_tests.py               all of them: once for a release, GitHub does it
      Only failures are printed. More choices: tests/runner.py
Env:  CHROME_PATH=/path/to/chrome         (optional; defaults to Playwright's Chromium)
"""
import asyncio, base64, gzip, hashlib, json, mimetypes, os, random, re, sys, tempfile
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix="ledger-tests-"))
ADMIN = re.search(r"ADMIN_EMAILS = \['([^']+)'\]", (ROOT / "firebase-config.js").read_text()).group(1)
FAKE = (ROOT / "tests" / "fake_backend.js").read_text()
BASE = "https://ledger.test/"
SAMPLE_DAYS = 60
EXPECTED = {}
import datetime
LAST_DAY = (datetime.date(1970,1,1)+datetime.timedelta(days=20000+SAMPLE_DAYS-1)).strftime("%-d %b %Y")
TEST_PASSWORD = "sample-pass-123"   # password of the generated locked sample file

TOOL_PAGES = ("productivity-assessment", "168-hour-week-calculator", "screen-time-calculator", "learning-hours-calculator", "productivity-calculator", "work-life-balance-calculator", "time-audit", "time-tracker")

# The address of a public page: the calculators stand below Free tools.
where = lambda name: name if name in ("", "productivity-assessment") or name not in TOOL_PAGES else "tools/" + name

results = []
def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))

# ---------- sample data ----------
def sample_files():
    app = (ROOT / "app.html").read_text(encoding="utf-8")
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", app).group(1))
    rnd = random.Random(42)
    letters = [chr(65 + i) for i in range(len(activities))]
    weak = letters[next(i for i, a in enumerate(activities) if a["code"] == "2.05")]
    start = 20000
    slots, days = {}, []
    for d in range(start, start + SAMPLE_DAYS):
        s = "".join(rnd.choice(letters) for _ in range(48))
        if d % 3 == 0: s = weak * 40 + s[40:]   # every third day is mostly screen activity, for a low rating
        slots[str(d)] = s
        days.append([d, 1] + [s.count(c) for c in letters])   # day, fully logged, slots per activity
    work = [chr(65 + i) for i, a in enumerate(activities) if a["code"] in ("1.03", "1.06")]
    EXPECTED["focus"] = [5 * sum(slots[str(d)].count(c) for c in work) for d in range(start, start + SAMPLE_DAYS)]   # 5 points a slot
    ledger = json.dumps({"activities": activities, "days": days, "slots": slots})
    plain = (f'<!doctype html><html><body><script type="application/json" id="portableLedger">{{"savedAt":0}}</script>'
             f'<script type="application/json" id="focusWorkbookData">{{}}</script>'
             f'<script type="application/json" id="ledgerData">{ledger}</script></body></html>')
    (TMP / "sample.html").write_text(plain)
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    data = {"portableLedger": '{"savedAt":0}', "focusWorkbookData": "{}", "ledgerData": ledger}
    salt, iv, it = os.urandom(16), os.urandom(12), 1000
    key = hashlib.pbkdf2_hmac("sha256", TEST_PASSWORD.encode(), salt, it, 32)
    ct = AESGCM(key).encrypt(iv, gzip.compress(json.dumps(data).encode()), None)
    b = lambda x: base64.b64encode(x).decode()
    vault = {"sealed": True, "v": 1, "kdf": "PBKDF2-SHA256", "iter": it, "zip": "gzip", "salt": b(salt), "iv": b(iv), "ct": b(ct)}
    (TMP / "sample-locked.html").write_text(f'<!doctype html><html><body><script type="application/json" id="vault">{json.dumps(vault)}</script></body></html>')

# ---------- browser helpers ----------
def file_at(path):
    """The file GitHub Pages sends for an address: the file itself, or the page of that name. Anything else gets 404.html."""
    path = path.split("?")[0].split("#")[0]
    for name in (path or "index.html", path + ".html", path + "index.html" if path.endswith("/") else ""):
        if name and (ROOT / name).is_file(): return 200, ROOT / name
    return 404, ROOT / "404.html"

async def serve(route):
    status, f = file_at(route.request.url.split(BASE, 1)[1])
    await route.fulfill(status=status, body=f.read_bytes(), content_type=mimetypes.guess_type(str(f))[0] or "text/plain")

async def until(p, expression, seconds=30):
    """Waits until the expression is true. The page's own polling needs eval, which the security policy of the site refuses."""
    for _ in range(seconds * 20):
        try:
            if await p.evaluate(f"!!({expression})"): return
        except Exception as e:   # asked while the page moved on to another address
            if "context was destroyed" not in str(e): raise
        await p.wait_for_timeout(50)
    raise TimeoutError(f"never true: {expression}")

async def new_page(browser, errors, rank_popup=False, checkin_popup=False, statistics_asked=True, demo_guide=False, insight_parts=False, **device):
    ctx = await browser.new_context(**{"viewport": {"width": 1300, "height": 860}, "accept_downloads": True, **device})
    await ctx.add_init_script(f"window.__TEST_ADMIN__={json.dumps(ADMIN)};" + FAKE)
    if statistics_asked:   # the bar about visitor statistics is answered
        await ctx.add_init_script("try{localStorage.getItem('lifealpha-analytics')??localStorage.setItem('lifealpha-analytics','no')}catch{}")
    if not demo_guide:   # the guide of the demo was closed
        await ctx.add_init_script("try{sessionStorage.setItem('lifealpha-demo-guide','closed')}catch{}")
    if not insight_parts:   # Insights shows the whole report, not one part at a time
        await ctx.add_init_script("try{if(/^\\/app/.test(location.pathname))localStorage.setItem('life-alpha-insights','all')}catch{}")
    await ctx.route(BASE + "**", serve)
    page = await ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    if not rank_popup:   # imported samples come with a first rank: close its message wherever it is in the way
        await page.add_locator_handler(page.locator("#rankChange[open]"), lambda: page.click("#rankChange button"))
        await page.add_locator_handler(page.locator("#metalChange[open]"), lambda: page.click("#metalChange button"))
    if not checkin_popup:   # the check-in opens on every visit: close it the same way
        await page.add_locator_handler(page.locator("#checkinDialog.visit[open]"), lambda: page.click("#closeCheckin"))
    return page

async def sign_up(p, email, password="pass-12345678", name="Test User"):
    await p.goto(BASE); await p.wait_for_timeout(400)
    await p.click("#tabSignup"); await p.fill("#nameInput", name); await p.fill("#emailInput", email)
    await p.fill("#passwordInput", password); await p.click("#submitBtn"); await p.wait_for_timeout(2500)

async def open_dates(p):
    """The day controls of the Dashboard are behind the calendar button."""
    if not await p.is_visible("#progressDates"): await p.click("#openDates")

async def pick_day(p, button):
    await open_dates(p); await p.click(button)

async def check_in(p):
    """The daily check-in, opened with its button on the Dashboard."""
    if not await p.evaluate("(d=>{d.classList.remove('visit');return d.open})(document.getElementById('checkinDialog'))"): await p.click("#openCheckin")
    return await p.inner_text("#pgCheckin")

async def profile_days(p):
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(400)
    return await p.inner_text("#profileDays")

async def fill_days(p, js, wait=1500):
    """Fills the account with days: js is a function that gets how many days ago and returns the 48 letters, or more of the state to save."""
    await p.evaluate("""([body])=>{const make=eval('('+body+')'),k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}'),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;
      s.slots={};for(let i=500;i>=0;i--){const day=make(i,t-i);if(typeof day==='string')s.slots[t-i]=day;}Object.assign(s,make.state?.(t)??{});s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", [js])
    await p.reload(); await p.wait_for_timeout(wait); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")

async def go_to(p, page):
    await p.evaluate("h=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash=h}", page); await p.wait_for_timeout(500)

async def goal_progress(p):
    """Goal against actual stands in Insights, one button away from Goals."""
    await go_to(p, "#goals"); await p.click("#goalInsights"); await until(p, "document.querySelector('#goalProgress').offsetHeight>0"); await p.wait_for_timeout(300)
    return await p.inner_text("#goalResults")

# ---------- tests ----------
async def test_accounts(browser):
    errors = []; p = await new_page(browser, errors)
    await p.goto(BASE); await p.wait_for_timeout(500)
    check("homepage shows sign-in for visitors", await p.is_visible("#navOut"))
    check("creator line links to akorsic.com on the homepage", await p.evaluate("document.querySelector('footer a[href=\"https://akorsic.com\"]')?.textContent==='akorsic'"))
    check("homepage shows pictures of the app in the chosen language", await p.evaluate("(async()=>{const all=[...document.querySelectorAll('.shot img')];all.forEach(i=>i.loading='eager');await Promise.all(all.map(i=>i.decode()));return all.length===3&&all.every(i=>i.naturalWidth>600&&i.naturalWidth*i.height-i.naturalHeight*i.width<i.naturalWidth*2&&i.src.endsWith('-en.webp'))})()"))
    check("homepage shows the star graph", await p.evaluate("document.querySelectorAll('#homeStar circle').length") == 8)
    check("homepage shows a rank badge", await p.locator("#homeRank svg").count() == 1 and await p.get_attribute("#homeRank", "title") in await p.evaluate("lifeRanks.ranks.map(r=>r.name)"))
    score = await p.evaluate("[document.querySelector('#homeOverall .card-score strong').textContent,String(Math.round([...document.querySelectorAll('#homeRatings rect')].reduce((a,r)=>a+Number(r.getAttribute('height')),0)/90))]")
    check("homepage score is the average of the 90 ratings shown", score[0] == score[1], str(score))
    check("homepage shows 90 daily ratings", await p.evaluate("document.querySelectorAll('#homeRatings rect').length") == 90)
    await p.locator("#homeCharacter").scroll_into_view_if_needed(); await p.wait_for_timeout(2500)   # the salute on arrival ends
    drawn = "(()=>{const c=document.getElementById('homeCharacter');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.reduce((h,v)=>(h*31+v)|0,7)+(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]?':drawn':':empty')})()"
    still = await p.evaluate(drawn)
    check("homepage shows the character", still.endswith(":drawn"), still)
    await p.focus("#homeCharacter"); await p.keyboard.press("Enter"); await p.wait_for_timeout(700)
    check("homepage character salutes", await p.evaluate(drawn) != still)
    await p.set_viewport_size({"width": 390, "height": 844})
    wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("phone: homepage fits the screen", wide <= 1, f"{wide}px too wide")
    await p.set_viewport_size({"width": 1300, "height": 860})
    await p.goto(BASE + "app.html"); await p.wait_for_timeout(800)
    check("dashboard redirects visitors to the homepage", not "/app/dashboard" in p.url, p.url)

    await p.goto(BASE); await p.click("#tabSignup"); await p.fill("#emailInput", "alice@example.com")
    await p.fill("#passwordInput", "short"); await p.click("#submitBtn"); await p.wait_for_timeout(200)
    check("sign-up rejects short passwords", "10 characters" in await p.inner_text("#authMsg"))
    await sign_up(p, "alice@example.com", "alice-pass-123", "Alice Example")
    check("sign-up opens the dashboard", "/app/dashboard" in p.url and await p.is_visible(".layout"), p.url)
    check("new account starts empty", (await profile_days(p)) == "0")
    check("creator line on the dashboard", await p.evaluate("document.querySelector('.app-credit a[href=\"https://akorsic.com\"]')?.textContent==='akorsic'"))
    check("new user is not admin", await p.inner_text("#profileRole") == "User" and not await p.is_visible("#adminLink"))
    alice = await p.evaluate("window.ledgerCloud.uid")
    await p.evaluate("window.ledgerCloud.queue(()=>JSON.stringify({savedAt:Date.now(),slots:{},note:'alice-edit'}))"); await p.wait_for_timeout(3500)
    check("changes save to the account", (await p.inner_text("#sidebarSync")).startswith("Saved"))
    await p.goto(BASE + "admin"); await p.wait_for_timeout(800)
    check("non-admin cannot use the admin page", "only for admins" in await p.inner_text("#state"))
    check("non-admin cannot see the requirements", not await p.is_visible("#requirementsForm") and not await p.is_visible("#tabs"))
    check("creator line on the admin page", await p.evaluate("document.querySelector('.credit a[href=\"https://akorsic.com\"]')?.textContent==='akorsic'"))
    await p.goto(BASE + "app.html#profile"); await p.wait_for_timeout(1500)
    await p.click("#profileLogout"); await p.wait_for_timeout(1200)
    check("log out returns to the homepage", p.url.rstrip("/") + "/" == BASE and await p.is_visible("#navOut"), p.url)
    await p.fill("#emailInput", "alice@example.com"); await p.fill("#passwordInput", "wrong-pass-1"); await p.click("#submitBtn"); await p.wait_for_timeout(300)
    check("wrong password is refused", "Wrong email or password" in await p.inner_text("#authMsg"))

    # Admin via Google, imports a locked file and a plain file
    await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await p.wait_for_timeout(2500)
    check("admin signs in with Google and sees the admin link", await p.is_visible("#adminLink"))
    try:
        await p.evaluate(f"window.__ledgerFakeBackend.peek({json.dumps(alice)})"); check("admin cannot read another user's data", False)
    except Exception as e:
        check("admin cannot read another user's data", "permission-denied" in str(e))
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "sample-locked.html")); await p.wait_for_timeout(300)
    check("locked file asks for its password", await p.is_visible("#importPassword"))
    await p.fill("#importPassword", "not-the-password"); await p.click("#importSubmit"); await p.wait_for_timeout(1500)
    check("wrong file password is refused", "Wrong password" in await p.inner_text("#importStatus"))
    await p.fill("#importPassword", TEST_PASSWORD); await p.click("#importSubmit"); await p.wait_for_timeout(5000)
    imported = await profile_days(p)
    through = await p.inner_text("#profileThrough")
    check("locked file imports the sample data", imported.isdigit() and int(imported) > 0 and through == LAST_DAY, f"{imported} days, through {through}")
    EXPECTED["days"] = imported
    await p.evaluate("window.showSaveFilePicker=undefined")
    async with p.expect_download() as d: await p.click("#profileBackup")
    backup = TMP / "backup.json"; await (await d.value).save_as(backup)
    check("backup downloads", json.loads(backup.read_text()).get("format") == "time-ledger-backup")
    await p.goto(BASE + "admin"); await p.wait_for_timeout(1200)
    check("admin page lists both accounts", await p.inner_text("#tUsers") == "2")
    table = await p.inner_text("#content")
    check("admin page covers the addresses, and shows no date of entries", "alice@example.com" not in table and "a•••@example.com" in table and "Data through" not in table, table[:300])
    await p.locator("#rows .mail", has_text="a•••@example").click()
    check("a click shows one address", "alice@example.com" in await p.inner_text("#rows"))
    kept = await p.evaluate("Object.entries(JSON.parse(localStorage.getItem('fake:db'))).filter(([k])=>k.startsWith('user/')).map(([,u])=>[u.photo,u.stats?.through??''])")
    check("no photo and no date of the latest entry are stored for the admin", all(x == ["", ""] for x in kept), str(kept))
    await p.click("#logout"); await p.wait_for_timeout(800)
    await p.fill("#emailInput", "alice@example.com"); await p.fill("#passwordInput", "alice-pass-123"); await p.click("#submitBtn"); await p.wait_for_timeout(2500)
    check("users only see their own data", (await profile_days(p)) == "0")
    check("a user's own changes are kept", "alice-edit" in await p.evaluate("document.getElementById('portableLedger').textContent"))
    check("no page errors (accounts)", not errors, "; ".join(errors))

async def test_import_plain(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "plain@example.com")
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.wait_for_timeout(300)
    check("plain file needs no password", not await p.is_visible("#importPassword"))
    await p.click("#importSubmit"); await p.wait_for_timeout(5000)
    imported = await profile_days(p)
    check("plain file imports the same data as the locked one", imported == EXPECTED.get("days", str(SAMPLE_DAYS)) and await p.inner_text("#profileThrough") == LAST_DAY, f"{imported} vs {EXPECTED.get('days')}")
    # Insights report with sample data
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(1200)
    check("report shows 4 KPIs and 4 KRIs", await p.evaluate("document.querySelectorAll('#execKpis .exec-tile').length===4&&document.querySelectorAll('#execKris .exec-tile').length===4"))
    check("report shows a 4-part matrix, and no OKRs that repeat the tiles", await p.evaluate("!/OKR/.test(document.getElementById('insightsView').textContent)&&document.querySelectorAll('#execMatrix .exec-cell').length===4"))
    check("report has a headline, the character, level and rank", len(await p.inner_text("#execHeadline")) > 20 and await p.evaluate("document.querySelector('#summaryCharacter canvas').offsetHeight>50&&!!document.querySelector('#summaryCharacter .rank-badge')"))
    card = "q=>{const c=document.querySelector(q).cloneNode(true);c.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));c.querySelector('.pg-rank').remove();c.querySelectorAll('canvas').forEach(n=>{n.removeAttribute('width');n.removeAttribute('height');n.removeAttribute('style')});return c.innerHTML.replace(/url\\(#[^)]*\\)/g,'')}"
    in_report = await p.evaluate(card, "#summaryCharacter .pg-hero")
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400); await p.evaluate("document.getElementById('progressLatest').click()"); await p.wait_for_timeout(300)
    same = [await p.evaluate(card, "#pgProfile"), in_report]
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(800)
    check("report shows the same character card as the Dashboard", same[0] == same[1], str(next(((x[i-60:i+80], y[i-60:i+80]) for x, y in [same] for i in range(60, len(x)) if x[i] != y[i:i+1]), '')))
    heads = [await p.inner_text(i) for i in ("#execKpiTitle", "#execKriTitle")]
    check("report spells out KPI and KRI", all(a in b for a, b in zip(("Key performance indicators (KPIs)", "Key risk indicators (KRIs)"), heads)), str(heads))
    matrix = await p.inner_text("#execMatrix")
    check("matrix covers the 6 areas with a goal, and a next step", await p.locator("#execMatrix .exec-cell-top").count() == 6 and "NaN" not in matrix and "undefined" not in matrix, matrix[:300])
    titles = await p.locator("#insightsView h2").all_inner_texts()
    check("report says everything once", len(titles) == len(set(titles)) >= 9 and not await p.locator("#insightsView details[open]").count(), str(titles))
    # Export PDF: light colours, a file name with the date, no controls, and everything as before afterwards
    look = "()=>[document.body.dataset.theme,document.title]"; before = await p.evaluate(look)
    await p.emulate_media(media="print"); await p.evaluate("dispatchEvent(new Event('beforeprint'))"); during = await p.evaluate(look)
    hidden = await p.evaluate("['.sidebar','.summary-tools'].every(q=>!document.querySelector(q).offsetHeight)&&document.querySelector('#execKpis').offsetHeight>0")
    await p.evaluate("dispatchEvent(new Event('afterprint'))"); await p.emulate_media(media="screen")
    check("report exports as a PDF", hidden and during[0] == "original" and during[1].startswith("LifeAlpha executive summary 20") and await p.evaluate(look) == before, str((before, during, hidden)))
    # stays signed in: the homepage sends a signed-in visitor straight to the ledger
    await p.goto(BASE); await p.wait_for_timeout(1500)
    check("signed-in visitor goes straight to the ledger", "/app/dashboard" in p.url, p.url)
    await p.goto(BASE + "?home"); await p.wait_for_timeout(800)
    check("?home still shows the homepage when signed in", await p.is_visible("#navIn"))
    # phone layout
    await p.set_viewport_size({"width": 390, "height": 844}); await p.goto(BASE + "app.html"); await p.wait_for_timeout(1500)
    for view in ["breakdown", "insights", "ratings", "focus", "goals", "resources", "entry", "profile"]:
        await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(500)
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"phone: {view} fits the screen", wide <= 1, f"{wide}px too wide")
    overlap = await p.evaluate("""(()=>{const r=[...document.querySelectorAll('#layoutNav a')].map(a=>a.getBoundingClientRect());return r.some((a,i)=>i&&a.left<r[i-1].right-1&&Math.abs(a.top-r[i-1].top)<5)})()""")
    check("phone: menu tabs do not overlap", not overlap)
    check("no page errors (plain import)", not errors, "; ".join(errors))

DASHBOARD = "[...document.querySelectorAll('#dashboardSections>*')].filter(n=>n.offsetParent).map(n=>n.id)"

async def test_daily_shares(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "shares@example.com")
    # Percentages imported while the day was still half empty: the ones of the finished day replace them.
    today = await p.evaluate("(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5})()")
    await p.evaluate("""day=>{localStorage.setItem('time-ledger-state-v2:'+window.ledgerCloud.uid,JSON.stringify({savedAt:Date.now()+1000,importedExcelWeights:{[day]:[.5,-.5,0]}}))}""", today)
    await p.reload(); await p.wait_for_timeout(1500)
    async def enter(first, last, activity):
        await p.focus(f".slot[data-slot='{first}']"); await p.keyboard.down("Shift")
        for _ in range(last - first): await p.keyboard.press("ArrowDown")
        await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(150)
        await p.fill("#activitySearch", activity); await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(250)
    async def row():
        await p.evaluate("location.hash='#ratings'"); await p.wait_for_timeout(300)
        if await p.is_checked("#ratingWeeks"): await p.uncheck("#ratingWeeks")
        cells = await p.locator("#ratingTable tbody tr >> nth=0").locator("td").all_inner_texts()
        await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300)
        return [c.replace("\u2212", "-") for c in cells[-3:]], cells[-4]
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300); await p.click("#entryToday")
    await enter(0, 15, "Sleep"); await enter(16, 19, "Work")
    values, _ = await row()
    check("shares: a day entered on the website has all three, out of its logged slots", [v.split("%")[0] for v in values] == ["20.0", "0.0", "-80.0"], str(values))
    await enter(20, 33, "Work"); await enter(34, 39, "Gaming"); await enter(40, 47, "Meals")
    values, rating = await row()
    check("shares: the finished day is right and replaces old imported values", [v.split("%")[0] for v in values] == ["37.5", "-12.5", "-33.3"], str(values))
    # A day in progress next to a finished one: the same coloured badges in every column.
    await p.evaluate("""day=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k));s.slots[day-1]=s.slots[day].slice(0,20)+'-'.repeat(28);s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", today)
    await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("location.hash='#ratings'"); await p.wait_for_timeout(300)
    if await p.is_checked("#ratingWeeks"): await p.uncheck("#ratingWeeks")
    badges = await p.evaluate("[...document.querySelectorAll('#ratingTable tbody tr')].map(r=>[...r.cells].slice(-4).map(c=>!!c.querySelector('.rolling-band')?.style.backgroundColor))")
    check("shares: days in progress are coloured like finished days", badges == [[True] * 4] * 2, str(badges))
    check("shares: together they give the daily rating", rating.startswith("91.7"), rating)
    # The points in the catalogue are the ones the ratings use, also after an activity is moved.
    weights = {"+1": ["Productivity", {"1.01", "1.02", "1.03", "1.04", "1.05", "1.06", "2.01", "2.07", "4.02", "4.04"}], "0": ["Neutral", {"2.02", "4.01", "4.03"}]}
    async def catalogue():
        await p.evaluate("location.hash='#catalogue'"); await p.wait_for_timeout(300)
        return await p.evaluate("Object.fromEntries([...document.querySelectorAll('.catalogue-drag-row')].map(r=>[r.querySelector('[data-edit-id]').dataset.editId,[r.querySelector('.catalogue-points').firstChild.textContent,r.querySelector('.catalogue-points small').textContent,r.querySelector('.activity-code').textContent]]))")
    await p.evaluate("document.getElementById('loggingReward').close()")
    shown = await catalogue()
    expected = {i: [n, name] for n, (name, ids) in weights.items() for i in ids} | {i: ["\u22121", "Entertainment"] for i in ("2.04", "2.05", "2.06")} | {"3.01": ["\u22121", "Sleep"]}
    check("points: the catalogue shows the Excel weight of all 17 activities", {i: v[:2] for i, v in shown.items()} == expected, str(shown))
    await p.click("[data-edit-id='2.04']"); await p.select_option("#catalogueGroup", index=0); await p.click("#catalogueForm [type=submit]"); await p.wait_for_timeout(300)
    moved = (await catalogue())["2.04"]
    check("points: a moved activity keeps its weight", moved[:2] == ["\u22121", "Entertainment"] and moved[2] != "2.04", str(moved))
    again, rating = await row()
    check("points: the ratings stay the same after the move", again == values and rating.startswith("91.7"), str(again))
    check("no page errors (daily shares)", not errors, "; ".join(errors))

async def test_focus_points(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "focus@example.com")
    today = await p.evaluate("(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5})()")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    of = lambda code: chr(65 + letters.index(code))
    async def load(slots, edits):
        await p.evaluate("""([slots,focusEdits])=>localStorage.setItem('time-ledger-state-v2:'+window.ledgerCloud.uid,JSON.stringify({savedAt:Date.now()+1000,slots,focusEdits}))""", [slots, edits])
        await p.evaluate("location.hash='#entry'"); await p.reload(); await p.wait_for_timeout(1500); await p.click("#entryToday"); await p.wait_for_timeout(200)
    async def history():
        await p.evaluate("location.hash='#focus'"); await p.wait_for_timeout(300)
        if await p.is_checked("#focusWeeks"): await p.uncheck("#focusWeeks")
        return await p.evaluate("[...document.querySelectorAll('#focusHistory tbody tr')].map(r=>[...r.cells].slice(3).map(c=>c.textContent))")
    # 2 blocks of Work and 2 blocks of Creation are 20 points.
    await load({str(today): of("1.03") * 2 + of("1.06") * 2 + of("2.04") * 6 + "-" * 38, str(today - 1): of("2.04") * 48}, {})
    check("focus: 2 blocks of Work and 2 of Creation are 20 points", await p.inner_text("#focusScore") == "20")
    check("focus: it is called Focus and cannot be typed in", "Focus" in await p.inner_text("#focusForm") and "Fokus" not in await p.content() and await p.locator("input#focusScore").count() == 0)
    await p.focus(".slot[data-slot='10']"); await p.keyboard.press("Enter"); await p.wait_for_timeout(150)
    await p.fill("#activitySearch", "Work"); await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(250)
    check("focus: follows the time log at once", await p.inner_text("#focusScore") == "25")
    rows = await history()
    check("focus: every logged day has it, 0 without Work or Creation", [r[1] for r in rows] == ["25", "0"], str(rows))
    # Values typed in before Focus was calculated: the time log decides, from the first recorded day on.
    day = {str(today - n): of("1.03") * (n + 1) + of("2.04") * (47 - n) for n in range(4)}
    await load(day, {str(today - 2): [1, 99, 2], str(today): [None, 7, None]})
    await p.fill("#focusMR", "3"); await p.click("#focusForm [type=submit]"); await p.wait_for_timeout(200)
    rows = await history()
    check("focus: calculated from the first recorded day, and M.R. and N.R. stay", len(rows) == 3 and [r[1] for r in rows] == ["5", "10", "15"] and rows[0][0] == "3" and [rows[2][0], rows[2][2]] == ["1", "2"], str(rows))
    stored = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)).focusEdits")
    check("focus: earlier typed values stay stored", stored[str(today)] == [3, 7, None] and stored[str(today - 2)] == [1, 99, 2], str(stored))
    # N.R. is finished just before bed: the pop-up asks for yesterday's, while Data has the values of the day itself.
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); await p.click("#openCheckin")
    label = await p.inner_text("#checkinDiscipline"); was = await p.input_value("#checkinMR")
    await p.fill("#checkinMR", "4"); await p.fill("#checkinNR", "8"); await p.click("#checkinDiscipline button"); await p.wait_for_timeout(200)
    stored = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)).focusEdits")
    check("N.R.: the pop-up saves it to yesterday, and M.R. to today", "N.R. yesterday" in label and was == "3" and stored[str(today - 1)] == [None, None, 8] and stored[str(today)] == [4, 7, None], label + str(stored))
    check("N.R.: the pop-up counts it for today", "3 of 3 values" in await p.inner_text("#checkinDiscipline"), await p.inner_text("#checkinDiscipline"))
    await p.click("#closeCheckin"); await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300); await p.click("#entryToday")
    here = [await p.input_value("#focusMR"), await p.input_value("#focusNR")]; await p.click("#entryPrev"); await p.wait_for_timeout(200)
    check("N.R.: Data shows it on its own day", here == ["4", ""] and await p.input_value("#focusNR") == "8", str(here))
    check("no page errors (focus)", not errors, "; ".join(errors))

async def test_ranks(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "ranks@example.com"); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400)
    check("ranks: 24 of them, Bronze, Silver and Gold 1-6 and 6 top ranks", await p.evaluate("(n=>n.length===24&&new Set(n).size===24&&['Bronze','Silver','Gold'].every((m,i)=>[1,2,3,4,5,6].every(k=>n[i*6+k-1]===m+' '+k)))(lifeRanks.ranks.map(r=>r.name))"))
    check("ranks: every badge is a different picture", await p.evaluate("new Set(lifeRanks.ranks.map((r,i)=>lifeRanks.badge(i+1).replace(/rank\\d+/g,''))).size") == 24)
    check("ranks: a new account has none", await p.get_attribute("#pgProfile .pg-rank", "title") == "No rank yet")
    # Ratings on a flat history with a chosen last two weeks: their average decides the rank.
    measure = """([days,last])=>{const m=new Map();for(let d=1;d<=days;d++)m.set(d,{logged:48,score:d>days-14?last:100});m.set(days+1,{logged:20,score:500});const r=lifeRanks.measure(m,days+1,lifeRanks.defaults);return [r.rank,Math.round(r.best)]}"""
    results = [(await p.evaluate(measure, [60, share]))[0] for share in (0, 9.9, 10, 80, 149.9, 150, 200)]
    check("ranks: follow the 14-day average, up to 200%", results == [1, 2, 2, 13, 23, 24, 24], str(results))
    # 80% is where rank 13 starts, and a step is 6.4 points: the buffer is the 3.2 points below it, only on the way down.
    # 60% is just below the start of rank 10 (60.9%), so that rank is kept.
    walk = "steps=>{const m=new Map();let d=0;return steps.map(score=>{for(let i=0;i<14;i++)m.set(++d,{logged:48,score});return lifeRanks.measure(m,d,lifeRanks.defaults).rank})}"
    held = await p.evaluate(walk, [80, 77, 76.5, 77, 80, 60])
    check("ranks: the buffer keeps a rank on the way down only", held == [13, 13, 12, 12, 13, 10], str(held))
    check("ranks: need 14 fully logged days", [(await p.evaluate(measure, [n, 160]))[0] for n in (13, 14)] == [0, 24])
    check("ranks: equal steps of a bell curve", await p.evaluate("(s=>{const w=s.slice(2).map((v,i)=>v-s[i+1]);return s[0]===0&&Math.max(...w)-Math.min(...w)<1e-9&&Math.abs((s[1]+s[23])/2-80)<1e-9})(lifeRanks.starts(lifeRanks.defaults))"))
    try:
        await p.evaluate("window.__ledgerFakeBackend.saveRankCurve({middle:50,spread:10})"); check("ranks: users cannot change the curve", False)
    except Exception as e:
        check("ranks: users cannot change the curve", "permission-denied" in str(e))
    await p.evaluate("window.ledgerCloud.logout()"); await p.wait_for_timeout(1200)
    await p.goto(BASE); await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await p.wait_for_timeout(2500)
    await p.evaluate("location.hash='#profile'"); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(300)
    rank = await p.get_attribute("#pgProfile .pg-rank", "title")
    names = await p.evaluate("lifeRanks.ranks.map(r=>r.name)")
    check("ranks: the badge is next to the character", rank in names and await p.is_visible("#pgProfile .pg-rank svg"), str(rank))
    await p.click("#pgProfile .pg-rank")
    check("ranks: a click shows all badges and marks the current one", await p.locator(".pg-ranks svg").count() == 24 and await p.get_attribute(".pg-ranks .current", "title") == rank)
    status = await p.inner_text("#progressMessage")
    check("ranks: the user is not told about the buffer", "14-day average" in status and "keep" not in status and "buffer" not in status, status)
    await p.click("#closeProgressDialog"); await p.click("#progressTabs [data-tab=year]"); await p.wait_for_timeout(200); await p.click("#pgProfile .pg-rank")
    status = await p.inner_text("#progressMessage p")
    check("ranks: Year in review uses the 14 days up to the end of the year", re.match(r"14-day average|Log all 48 slots", status) is not None and "Q" not in status, status)
    await p.click("#closeProgressDialog"); await p.reload(); await p.wait_for_timeout(2500)   # opening the app reports the rank
    await p.goto(BASE + "admin#ranks"); await p.wait_for_timeout(1000)
    ladder = await p.locator("#ladder>div").all_inner_texts()
    check("admin ranks: counts the users of each rank", len(ladder) == 24 and [t.split("\n")[0] for t in ladder if "1 user" in t and "11 user" not in t] == [rank], str(ladder[:3]))
    check("admin ranks: shows the curve", await p.locator("#curve path").count() == 24)
    await p.fill("#curveMiddle", "140"); await p.evaluate("document.getElementById('ranksForm').requestSubmit()"); await p.wait_for_timeout(200)
    check("admin ranks: refuses a curve that no one can top", "below 200%" in await p.inner_text("#curveFeedback"))
    await p.fill("#curveMiddle", "20"); await p.fill("#curveSpread", "5"); await p.evaluate("document.getElementById('ranksForm').requestSubmit()"); await p.wait_for_timeout(300)
    check("admin ranks: saved", "Saved for everyone" in await p.inner_text("#curveFeedback"))
    await p.set_viewport_size({"width": 390, "height": 844})
    wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("phone: admin ranks fit the screen", wide <= 1, f"{wide}px too wide")
    await p.goto(BASE + "app.html#breakdown"); await p.wait_for_timeout(2500); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(300)
    check("ranks: the app uses the saved curve", await p.get_attribute("#pgProfile .pg-rank", "title") == "Global")
    free = await p.evaluate("""(()=>{const box=n=>{const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect()},a=document.querySelector('#pgProfile .pg-rank').getBoundingClientRect();
      return [...document.querySelectorAll('#pgProfile :is(.pg-tag,h2,.pg-row b,.pg-row small)')].every(n=>{const b=box(n);return b.left>=a.right||b.right<=a.left||b.top>=a.bottom||b.bottom<=a.top})})()""")
    check("phone: the badge covers no text", free)
    # The colour of the overall rating follows the limits from Admin while the Dashboard stays open.
    admin = await p.context.new_page(); await admin.goto(BASE + "admin#requirements"); await admin.wait_for_timeout(1500)
    card = "[document.querySelector('#pgOverall .card-score strong').textContent,document.querySelector('#pgOverall').classList[1]]"
    score = int((await p.evaluate(card))[0]); colours = []
    async def limits(silver, gold):
        await admin.fill("#overall-0", str(silver)); await admin.fill("#overall-1", str(gold)); await admin.click("#requirementsForm [type=submit]"); await admin.wait_for_timeout(500)
    for silver, gold in ((score - 1, score), (score, score + 1), (score + 1, score + 2)):
        await limits(silver, gold); colours.append((await p.evaluate(card))[1])
    check("rating colours: gold, silver and bronze follow the limits from Admin", colours == ["gold", "silver", "bronze"], str((score, colours)))
    await limits(score + 1, score)
    check("rating colours: gold must start above silver", "above silver" in await admin.inner_text("#feedback"), await admin.inner_text("#feedback"))
    await admin.reload(); await admin.wait_for_timeout(1200)
    check("rating colours: come back after a reload", await admin.input_value("#overall-0") == str(score + 1)); await admin.close()
    check("no page errors (ranks)", not errors, "; ".join(errors))

async def test_checkin_popup(browser):
    """The daily check-in opens on a visit while more than 4 half hours are unassigned, and can be muted."""
    errors = []; p = await new_page(browser, errors, checkin_popup=True); await p.clock.install(time=datetime.datetime(2026, 12, 28, 12, 50))
    shown = lambda: p.evaluate("document.getElementById('checkinDialog').open")
    await sign_up(p, "visit@example.com")
    check("check-in: not on top of the first steps", not await shown()); await p.click("#firstWeekDone"); await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(2500)
    check("check-in: opens on a visit", await shown() and "0 of 100 XP" in await p.inner_text("#pgCheckin"))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(150)
    check("phone: the check-in fits", await p.evaluate("(()=>{const d=document.getElementById('checkinDialog');return d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth})()"))
    await p.click("#closeCheckin"); check("check-in: closes", not await shown())
    await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(200); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(200)
    check("check-in: opens once per visit", not await shown())
    check("check-in: the button next to the dates shows the score", await p.inner_text("#openCheckin") == "Daily input · 0%" and await p.locator(".pg-controls #openCheckin").count() == 1)
    await p.click("#openCheckin"); await p.wait_for_timeout(1100)
    check("check-in: the ring has its colours", "rgba(0, 0, 0, 0)" not in await p.evaluate("getComputedStyle(document.querySelector('#pgCheckin .pg-ring')).backgroundImage"))
    await p.click("#muteCheckin"); check("check-in: the button says that it is muted", await p.inner_text("#muteCheckin") == "Unmute" and "Muted" in await p.inner_text("#muteNote"))
    await p.mouse.click(5, 5); await p.wait_for_timeout(500); check("check-in: a click beside it closes it", not await p.is_visible("#checkinDialog")); await p.wait_for_timeout(1500)
    await p.goto(BASE + "app.html"); await p.wait_for_timeout(2500)
    check("check-in: muted, it stays closed", not await shown())
    await p.click("#openCheckin"); check("check-in: the button still opens it", await shown() and await p.get_attribute("#muteCheckin", "aria-pressed") == "true")
    await p.click("#muteCheckin"); await p.wait_for_timeout(1500)
    await p.goto(BASE + "app.html#entry"); await p.reload(); await p.wait_for_timeout(2500)
    check("check-in: not in the way on Data", not await shown())
    await p.goto(BASE + "app.html#breakdown"); await p.reload(); await p.wait_for_timeout(2500)
    check("check-in: opens again when it is no longer muted", await shown())
    await p.goto(BASE + "app.html#goals"); await p.reload(); await p.wait_for_timeout(2500)
    check("check-in: has its content on any page", await shown() and "of 100 XP" in await p.inner_text("#checkinBody"), await p.inner_text("#checkinDialog"))
    # Fill today, record discipline and check the goals: 100%.
    check("check-in: the big button leads to the first open step", await p.inner_text(".checkin-next") == "Log time")
    await p.click("#pgCheckin .checkin-step[data-act=entry]"); await p.wait_for_timeout(300)
    check("check-in: Log time leads to Data", "/app/entry" in p.url and not await shown())
    await p.focus(".slot[data-slot='0']"); await p.keyboard.down("Shift")
    for _ in range(47): await p.keyboard.press("ArrowRight")
    await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(200)
    await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(500)
    await p.keyboard.press("Escape"); await p.wait_for_timeout(300)
    if await p.is_visible("#rankChange"): await p.click("#rankChange button")
    for field, value in zip(["#focusMR", "#focusNR"], ["40", "10"]): await p.fill(field, value)
    await p.fill("#focusNR", ""); await p.click("#focusForm [type=submit]"); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    await p.click("#openCheckin"); await p.click("#pgCheckin .checkin-next")
    check("check-in: the button leads to the empty field", await p.evaluate("document.activeElement.id") == "checkinNR"); await p.fill("#checkinNR", "10")
    await p.click("#pgCheckin [data-act=goals]"); await p.click("#closeProgressDialog"); await p.click("#closeCheckin")   # typed values are kept without Save
    await p.click("#openCheckin"); await p.click("#pgCheckin [data-act=goals]"); await p.click("#closeProgressDialog")
    check("check-in: reaches 100%", "100 of 100 XP" in await p.inner_text("#pgCheckin"), await p.inner_text("#pgCheckin")); await p.click("#closeCheckin"); await p.wait_for_timeout(1500)
    await p.reload(); await p.wait_for_timeout(2500)
    check("check-in: stays closed at 100%", not await shown() and "100%" in await p.inner_text("#openCheckin"))
    check("no page errors (check-in)", not errors, str(errors)); await p.close()

async def test_checkin_blocks(browser):
    """It opens by itself only when more than 4 half hours of today have passed and are unassigned. Time logged ahead counts as logged."""
    errors = []; p = await new_page(browser, errors, checkin_popup=True); await p.clock.install(time=datetime.datetime(2026, 12, 28, 12, 50))   # 25 half hours have passed
    await sign_up(p, "blocks@example.com")
    async def opens(day, page="app.html"):
        await fill_days(p, "i=>i?i<9?'N'.repeat(16)+'C'.repeat(32):null:'%s'" % day)
        await p.goto(BASE + page); await p.reload(); await p.wait_for_timeout(2500)
        shown = await p.evaluate("document.getElementById('checkinDialog').open"); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); return shown
    check("check-in: closed when sport is logged ahead to 13:00", not await opens("N" * 16 + "C" * 8 + "K" * 2 + "-" * 22))
    check("check-in: closed with exactly 4 open blocks", not await opens("N" * 16 + "C" * 5 + "-" * 27))
    check("check-in: opens with 5 open blocks", await opens("N" * 16 + "C" * 4 + "-" * 28))
    check("check-in: open blocks between logged ones count too", await opens("N" * 14 + "-" * 5 + "C" * 7 + "-" * 22))
    check("check-in: blocks later today do not count", not await opens("N" * 16 + "C" * 9 + "-" * 23))
    check("check-in: closed, the button still opens it", await p.is_visible("#openCheckin")); await p.click("#openCheckin")
    check("check-in: it says when it opens", await p.is_visible("#checkinDialog") and "more than 4 blocks are unassigned" in await p.inner_text("#muteNote"), await p.inner_text("#muteNote"))
    # Everything the pop-up asks for can be entered in Data too, for the day that is open there.
    await p.keyboard.press("Escape"); await go_to(p, "#entry")
    kept = lambda: p.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;return [s.results?.[t],s.energy?.[t],s.results?.[t-1],s.energy?.[t-1],s.progress.checked?.includes(t-1)]})()")
    asked = "(box=>[...new Set([...document.querySelectorAll(box+' [data-result],'+box+' [data-energy]')].map(b=>Object.keys(b.dataset)[0]))].join())"
    await p.click("#answersBody [data-result] >> nth=3"); await p.click("#answersBody [data-energy] >> nth=3"); await p.click("#answersBody [data-energy] >> nth=6"); now = await kept()
    check("data: what got done and both energy answers are kept with today", now[:4] == [3, [4, 2], None, None], str(now))
    check("data: the goals of an open day cannot be checked yet", await p.is_disabled("#answersBody [data-goals]"))
    await p.click("#entryPrev"); await p.wait_for_timeout(200)
    check("data: the day before starts empty", not await p.locator("#answersBody [aria-pressed=true]").count())
    await p.click("#answersBody [data-result] >> nth=4"); await p.click("#answersBody [data-energy] >> nth=0"); await p.click("#answersBody [data-goals]"); await p.wait_for_timeout(300)
    check("data: checking the goals gives its 10 XP", "+10 XP" in await p.inner_text("#progressDialog")); await p.click("#closeProgressDialog"); now = await kept()
    check("data: another day keeps its own answers", now == [3, [4, 2], 4, [1, None], True] and "✓" in await p.inner_text("#answersBody [data-goals]"), str(now))
    await go_to(p, "#breakdown"); await p.click("#openCheckin")
    same = await p.evaluate("[...document.querySelectorAll('#checkinDialog [aria-pressed=true][data-result],#checkinDialog [aria-pressed=true][data-energy]')].map(b=>b.textContent).join()")
    check("data: the pop-up shows the same answers", same == "Most,All,4,2", same)
    check("data: asks for all the pop-up asks for", await p.evaluate(asked + "('#checkinDialog')") == await p.evaluate(asked + "('#answersBody')") and await p.locator("#dayType, #focusMR, #focusNR, #morningItems, #nightItems").count() == 5)
    check("no page errors (check-in blocks)", not errors, str(errors)); await p.close()

async def test_popup_for_rank(browser):
    errors = []; p = await new_page(browser, errors, rank_popup=True)
    await sign_up(p, "popup@example.com"); await p.wait_for_timeout(600)
    today = await p.evaluate("(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5})()")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    of = lambda code: chr(65 + letters.index(code))
    popup = lambda: p.is_visible("#rankChange")
    async def load(slots, seen=None):
        """Replaces the time log, as another device would, and opens the app again."""
        await p.evaluate("""([slots,seen])=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid;window.ledgerCloud.queue(()=>{const s=JSON.parse(localStorage.getItem(k));if(seen)s.progress.seenRank=seen;return JSON.stringify({...s,slots,savedAt:Date.now()+1000})});return window.ledgerCloud.flush().then(()=>localStorage.removeItem(k))}""", [slots, seen])
        await p.reload(); await p.wait_for_timeout(2000)
    async def close(): await p.click("#rankChange button"); await p.wait_for_timeout(200)
    neutral = of("4.01") * 48; half = of("1.03") * 24 + of("4.01") * 24   # ratings of 100% and 150%
    days = lambda n, slots, end=1: {str(today - end - i): slots for i in range(n)}
    check("rank pop-up: none without a rank", not await popup())
    check("rank pop-up: opening the app without a rank saves nothing", await p.evaluate("localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)") is None)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(500); await p.click("#characterUniform button >> nth=1"); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(600)   # any change of the person's own
    await load(days(14, neutral))
    check("rank pop-up: the first rank", await popup() and "Your first rank" in await p.inner_text("#rankChangeDetails") and await p.inner_text("#rankChangeName") == "Gold 4")
    await close(); await p.reload(); await p.wait_for_timeout(2000)
    check("rank pop-up: comes once", not await popup())
    await load(days(14, half))
    check("rank pop-up: rank up, with both badges", await popup() and await p.inner_text("#rankChangeTitle") == "Congratulations!" and await p.inner_text("#rankChangeName") == "Global" and await p.locator("#rankChangeBadges svg").count() == 2)
    check("rank pop-up: the top rank has no next one", "highest rank" in await p.inner_text("#rankChangeDetails"), await p.inner_text("#rankChangeDetails"))
    await close(); await load(days(14, neutral))
    check("rank pop-up: rank down, with the way back", await popup() and await p.inner_text("#rankChangeTitle") == "Rank down" and "50.0 percentage points to get back to Global" in await p.inner_text("#rankChangeDetails"), await p.inner_text("#rankChangeDetails"))
    check("rank pop-up: three things to work on", await p.locator("#rankAdvice li").count() == 3)
    await p.set_viewport_size({"width": 390, "height": 844})
    check("phone: the rank pop-up fits", await p.evaluate("(()=>{const d=document.getElementById('rankChange'),r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1})()"))
    await p.set_viewport_size({"width": 1300, "height": 860}); await close()
    # Two good weeks, then two with less work, more gaming, more reading and nine hours of sleep.
    good = of("3.01") * 16 + of("1.03") * 16 + of("4.01") * 16; bad = of("3.01") * 18 + of("1.03") * 4 + of("1.05") * 2 + of("2.04") * 8 + of("4.01") * 16
    await load({**days(14, good, 15), **days(14, bad)})
    advice = await p.locator("#rankAdvice li").all_inner_texts()
    check("rank pop-up: names what got worse, the most costly first", [a.split("\n")[0] for a in advice] == ["Work", "Gaming", "Sleep above 8 hours"] and "2.0 h a day, 6.0 h less" in advice[0] and "4.0 h more" in advice[1] and "1.0 h more" in advice[2], str(advice))
    await close(); await load(days(14, neutral))
    if await popup(): await close()
    # The badge can change without a new entry, when an old day leaves the 14 days. The pop-up follows the badge.
    await load({**days(13, half), str(today - 14): neutral})
    if await popup(): await close()
    before = await p.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid));return s.progress.seenRank.rank})()")
    check("rank pop-up: remembers the rank the Dashboard shows today", before == await p.evaluate("window.currentRank()") == 24, str(before))
    await load({**days(6, half), **days(8, neutral, 7)})   # today's window has 13 of these days, the latest complete day had all 14
    if await popup(): await close()
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    badge = await p.get_attribute("#pgProfile .pg-rank", "title"); rank = await p.evaluate("[window.lifeRanks.ranks[window.currentRank()-1].name,window.lifeRanks.ranks[JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)).progress.seenRank.rank-1].name]")
    check("rank pop-up: the badge, the account and the pop-up agree", rank == [badge, badge], f"{badge} {rank}")
    await load(days(14, neutral))
    if await popup(): await close()
    # Completing a day on the website: the day's own message comes first, then the rank.
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300); await p.click("#entryToday")
    await p.focus(".slot[data-slot='0']"); await p.keyboard.down("Shift")
    for _ in range(47): await p.keyboard.press("ArrowDown")
    await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(150)
    await p.fill("#activitySearch", "Work"); await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(700)
    check("rank pop-up: waits for the message of the day", await p.is_visible("#loggingReward") and not await popup())
    await p.click("#closeLoggingReward"); await p.wait_for_timeout(400)
    check("rank pop-up: then tells the new rank", await popup() and await p.inner_text("#rankChangeName") == "Gold 5", await p.inner_text("#rankChangeName"))
    await close()
    # A new curve is no achievement or failure of the person.
    await p.evaluate("(()=>{const d=JSON.parse(localStorage.getItem('fake:db'));d['settings/ranks']={middle:65,spread:27.5};localStorage.setItem('fake:db',JSON.stringify(d))})()")
    await p.reload(); await p.wait_for_timeout(2000)
    check("rank pop-up: none when only the curve changed", not await popup())
    # But a rank that changed between yesterday and today is news on a new curve too.
    await p.evaluate("(()=>{const d=JSON.parse(localStorage.getItem('fake:db'));d['settings/ranks']={middle:100,spread:25};localStorage.setItem('fake:db',JSON.stringify(d))})()")
    await load({**days(14, neutral), str(today): of("1.03") * 48}, {"rank": 10, "middle": 80, "spread": 35})
    check("rank pop-up: a rank up on the day of a new curve plays", await popup() and await p.inner_text("#rankChangeTitle") == "Congratulations!" and await p.locator("#rankChangeBadges svg").count() == 2)
    check("rank pop-up: the old badge turns into the new one", await p.evaluate("getComputedStyle(document.querySelector('#rankChangeBadges .old')).animationName") == "rank-charge")
    await close(); await p.reload(); await p.wait_for_timeout(2000); check("rank pop-up: plays once on the new curve", not await popup())
    # A page that stays open: the rank is checked again when the person comes back to it.
    await p.evaluate("(()=>{Object.defineProperty(document,'hidden',{value:false,configurable:true})})()")
    await p.clock.set_fixed_time(datetime.datetime.now() + datetime.timedelta(days=9)); await p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await p.wait_for_timeout(300)
    check("rank pop-up: a new day is noticed on an open page", await popup(), await p.evaluate("window.currentRank()"))
    check("no page errors (rank pop-up)", not errors, "; ".join(errors))

async def test_popup_for_metal(browser):
    """The overall rating changes between bronze, silver and gold: a pop-up on the way up and on the way down."""
    errors = []; p = await new_page(browser, errors, rank_popup=True)
    await sign_up(p, "metal@example.com"); await p.wait_for_timeout(600)
    today = await p.evaluate("(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5})()")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    of = lambda code: chr(65 + letters.index(code))
    popup = lambda: p.is_visible("#metalChange")
    async def load(slots, limits=None):
        """Replaces the time log, as another device would, and opens the app again. A message about the rank comes first."""
        await p.evaluate("""([slots,limits])=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid;window.ledgerCloud.queue(()=>{const s=JSON.parse(localStorage.getItem(k)||'{}');if(limits)s.progress.rules={...s.progress.rules,overall:limits};return JSON.stringify({...s,slots,savedAt:Date.now()+1000})});return window.ledgerCloud.flush().then(()=>localStorage.removeItem(k))}""", [slots, limits])
        await p.reload(); await p.wait_for_timeout(2000)
        ranked = await p.is_visible("#rankChange"); together = ranked and await popup()
        if ranked: await p.click("#rankChange button"); await p.wait_for_timeout(300)
        return ranked and not together
    async def close(): await p.click("#metalChange button"); await p.wait_for_timeout(200)
    seen = lambda: p.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)||'{}');return s.progress?.seenMetal?.tier??null})()")
    # A neutral day is 100%, a day of gaming far below.
    neutral = of("4.01") * 48; low = of("2.04") * 48
    days = lambda n, slots, end=1: {str(today - end - i): slots for i in range(n)}
    score = lambda: p.evaluate("Number(document.querySelector('#pgOverallScore strong').textContent)")
    check("metal pop-up: none without a score", not await popup() and await seen() is None)
    await load(days(14, low))
    check("metal pop-up: the first colour is only remembered", not await popup() and await seen() == "bronze", str(await seen()))
    after_rank = await load(days(14, neutral)); text = await p.inner_text("#metalChange") if await popup() else ""
    check("metal pop-up: comes after the message about the rank", after_rank and bool(text), text)
    check("metal pop-up: up to gold", "You reached Gold!" in text and "90-day score 100" in text and "highest colour" in text and "3 things" not in text, text)
    check("metal pop-up: the same colour as the character card", await p.evaluate("(()=>{const c=q=>getComputedStyle(document.querySelector(q)).getPropertyValue('--metal').trim();return c('#metalCards .new')===c('#pgProfile .trading-card')&&c('#metalCards .new')})()") == "#a87a22")
    parts = "q=>[...document.querySelectorAll(q+' .pg-rank small,'+q+' .card-score strong,'+q+' .card-level b')].map(n=>n.textContent)"
    cards = [await p.evaluate(parts, q) for q in ("#metalCards .new", "#pgProfile .trading-card")]
    check("metal pop-up: the same rank, score and level as on the Dashboard", cards[0] == cards[1] and len(cards[0]) == 3, str(cards))
    drawn = await p.evaluate("[...document.querySelectorAll('#metalCards canvas')].map(c=>[...c.getContext('2d').getImageData(0,0,c.width,c.height).data].some(Boolean))")
    check("metal pop-up: the character is on both cards", drawn == [True, True], str(drawn))
    check("metal pop-up: the old card is bronze, without the score of now", await p.evaluate("(()=>{const o=document.querySelector('#metalCards .old');return o.classList.contains('bronze')&&o.querySelector('.card-score strong').textContent!=='100'})()"))
    check("metal pop-up: the old card turns into the new one", await p.evaluate("[...document.querySelectorAll('#metalCards .old, #metalCards .new')].map(n=>getComputedStyle(n).animationName).join()") == "card-charge,card-land")
    await close(); await p.reload(); await p.wait_for_timeout(2000)
    check("metal pop-up: comes once", not await popup() and await seen() == "gold")
    # A mix that lands on silver: some low days among the neutral ones.
    mixed = None
    for n in range(1, 14):
        await load({**days(14 - n, neutral, 1 + n), **days(n, low)})
        if await popup():
            mixed = n; break
    text = await p.inner_text("#metalChange") if mixed else ""
    check("metal pop-up: down, with the way back", bool(mixed) and "Down to " in text and "to get back to Gold" in text, text)
    check("metal pop-up: the number is the one on the card", bool(mixed) and f"90-day score {int(await score())}" in text, text)
    for size in ((390, 844), (320, 568)):
        await p.set_viewport_size({"width": size[0], "height": size[1]}); await p.wait_for_timeout(100)
        check(f"phone: the metal pop-up fits {size[0]}", await p.evaluate("(()=>{const d=document.getElementById('metalChange'),r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&d.scrollTop===0&&d.scrollWidth<=d.clientWidth+1})()"))
    await p.set_viewport_size({"width": 1300, "height": 860}); await close()
    # Other limits, set in Admin, are no achievement or failure of the person.
    tier = await seen(); await load({**days(14 - mixed, neutral, 1 + mixed), **days(mixed, low)}, [1, 2])
    check("metal pop-up: none when only the limits changed", not await popup() and tier != "gold" and await seen() == "gold", f"{tier} {await seen()}")
    check("no page errors (metal pop-up)", not errors, "; ".join(errors)); await p.close()

async def test_samples(browser):
    """Admin, Celebrations: a sample of every pop-up, which saves nothing."""
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "samples@example.com"); await p.wait_for_timeout(500)
    await p.evaluate("window.__ledgerFakeBackend.signOut()"); await p.wait_for_timeout(300)
    await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.evaluate("window.__ledgerFakeBackend.signInGoogle()")
    await p.goto(BASE + "admin#celebrations"); await p.wait_for_timeout(1200)
    before = await p.evaluate("JSON.stringify(localStorage)"); found = {}
    check("samples: one tab at a time", await p.is_visible("#celebrationsTab") and not await p.is_visible("#ranksTab"))
    for button in await p.locator(".sample button").all():
        name = (await button.get_attribute("aria-label")).removeprefix("Show sample: "); await button.click(); await p.wait_for_timeout(60)
        box = None
        for selector in ("#loggingReward", "#rankChange", "#metalChange", "#celebration"):
            if await p.is_visible(selector): box = selector
        found[name] = await p.inner_text(box) if box else ""
        if box == "#celebration": await p.click("#closeCelebration")
        elif box: await p.keyboard.press("Escape")
    check("samples: every button shows its pop-up, in full", len(found) == 24 and all(len(t) > 40 and "undefined" not in t and "NaN" not in t for t in found.values()), str(found))
    day, week = found["Day fully logged"], found["Day fully logged, 7 days in a row"]
    check("samples: a full day, and a full week in a row", all(t in day for t in ("Day complete!", "12 days in a row", "+95 XP", "▲ 12 on your last 7 days", "7,760 XP to Level 12")) and "7 days in a row!" in week, day + week)
    check("samples: ranks up, down, first and highest", "Congratulations" in found["Rank up"] and "3 things to work on" in found["Rank down"] and "Your first rank" in found["First rank"] and "highest rank" in found["Highest rank"], str(found))
    check("samples: the overall rating goes up and down", "You reached Silver!" in found["Overall rating goes up"] and "highest colour" in found["Overall rating reaches gold"] and "Down to Bronze" in found["Overall rating goes down"] and "3 things to work on" in found["Overall rating goes down"], str(found))
    check("samples: several at once are summed up", "And 2 more" in found["Several at once"], found["Several at once"])
    check("samples: nothing is saved", await p.evaluate("JSON.stringify(localStorage)") == before)
    await p.select_option("#sampleTheme", "dark"); await p.click("[aria-label='Show sample: Rank down']")
    check("samples: dark theme", await p.evaluate("getComputedStyle(document.getElementById('rankChange')).backgroundColor") == "rgb(37, 51, 43)")
    await p.keyboard.press("Escape"); await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(200)
    check("phone: samples fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (samples)", not errors, str(errors)); await p.close()

async def test_celebrations(browser):
    errors = []; p = await new_page(browser, errors, rank_popup=True)
    await sign_up(p, "celebrate@example.com"); await p.wait_for_timeout(600)
    today = await p.evaluate("(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5})()")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    of = lambda code: chr(65 + letters.index(code))
    shown = lambda: p.is_visible("#celebration")
    async def fill(day, activity):
        """Fills all 48 slots of a day on the website and closes the messages that come first."""
        await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300)
        await p.fill("#entryDate", str(datetime.date(1970, 1, 1) + datetime.timedelta(days=day))); await p.dispatch_event("#entryDate", "change"); await p.wait_for_timeout(200)
        await p.focus(".slot[data-slot='0']"); await p.keyboard.down("Shift")
        for _ in range(47): await p.keyboard.press("ArrowDown")
        await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(150)
        await p.fill("#activitySearch", activity); await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(700)
        waited = await p.is_visible("#loggingReward") and not await shown()
        for _ in range(3):
            for button in ("#closeLoggingReward", "#rankChange button", "#metalChange button"):
                if await p.is_visible(button): await p.click(button); await p.wait_for_timeout(400)
        return waited
    # Two weeks, the second one better, without its Sunday.
    sunday = today - (today + 3) % 7 - 1
    neutral = of("4.01") * 48; half = of("1.03") * 24 + of("4.01") * 24
    slots = {str(sunday - i): half if i < 7 else neutral for i in range(1, 14)}
    await p.evaluate("""slots=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid;localStorage.setItem(k,JSON.stringify({slots,savedAt:Date.now()+1000}))}""", slots)
    await p.reload(); await p.wait_for_timeout(2500)
    if await p.is_visible("#rankChange"): await p.click("#rankChange button"); await p.wait_for_timeout(400)
    check("celebrations: none for what was there before", await profile_days(p) == "13" and not await shown())
    waited = await fill(sunday, "Work")
    text = await p.inner_text("#celebration") if await shown() else ""
    check("celebrations: come after the message of the day", waited and bool(text), text)
    check("celebrations: a record names the improvement", "New record · Productive hours" in text and "24.0 h on" in text and "12.0 h more than your best so far" in text, text)
    check("celebrations: at most three in full, the rest in one line", await p.locator("#celebrationList li").count() == 4 and "more" in text, text)
    check("celebrations: record streak, full week and better week", all(t in text for t in ("Record streak · Logging", "Full week logged", "Better than last week")), text)
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(500)
    check("phone: the celebration fits", await p.evaluate("(()=>{const d=document.getElementById('celebration'),r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&d.scrollWidth<=d.clientWidth+1})()"))
    await p.set_viewport_size({"width": 1300, "height": 860})
    await p.click("#closeCelebration"); check("celebrations: can be closed", not await shown())
    await fill(sunday, "Gaming")
    check("celebrations: a lower result gets no message", not await shown())
    await fill(sunday, "Work")
    check("celebrations: the same result is celebrated once", not await shown())
    await p.wait_for_timeout(3500); await p.reload(); await p.wait_for_timeout(2500)
    check("celebrations: not repeated after a reload", not await shown())
    check("no page errors (celebrations)", not errors, "; ".join(errors))

async def test_star_goals(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "star@example.com"); await p.wait_for_timeout(600)
    async def go(view): await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(400)
    names = lambda: p.evaluate("[...document.querySelectorAll('#starRows b')].map(n=>n.textContent)")
    async def points():
        """The points of the graph on the Dashboard: name, then target."""
        await go("breakdown"); await pick_day(p, "#progressToday")
        return await p.evaluate("[...document.querySelectorAll('#pgRadar text title')].map(n=>n.textContent)")
    same = lambda graph, rows: [t.split(" · ")[0] for t in graph] == rows
    await go("goals"); rows = await names(); graph = await points()
    check("star goals: Goals lists every point of the graph, and the limits", len(rows) == 13 and same(graph, rows[:8]) and rows[8] == "Data quality", f"{rows} {graph}")
    await go("goals"); await p.fill("#starWork", "20.5"); await p.fill("#starDiscipline", "120"); await p.fill("#starTimeLog", "6"); await p.fill("#starChallenge1", "56")
    await p.click("#starForm [type=submit]"); await p.wait_for_timeout(300)
    check("star goals: targets save", "Saved" in await p.inner_text("#starStatus") and "Goal 56.0 h a week" in await p.inner_text("#challengeRows"))
    await p.wait_for_timeout(3500); await p.reload(); await p.wait_for_timeout(1800)
    graph = await points(); text = "|".join(graph)
    check("star goals: the graph uses them, also after a reload", all(t in text for t in ("Work / Creation · No data · Goal 20.5 h a week", "Discipline · No data · Goal 120 points a day", "Goal 56.0 h a week", "Family · No data · Goal 14.0 h a week")), text)
    await go("goals"); await p.click("#addGoal"); await p.select_option("#goalType", "activity"); await p.select_option("#goalActivity", "1.05"); await p.fill("#goalMinutes", "45"); await p.click("#goalForm [type=submit]")
    rows = await names(); graph = await points()
    check("star goals: a personal goal replaces only its matching weekly target", rows.count("Reading") == 1 and "Sleep" in rows and same(graph, rows[:rows.index("Data quality")]), f"{rows} {graph}")
    check("star goals: personal reading retains the other enabled goals", same(graph, ["Work / Creation", "Reading", "Productivity", "Sleep", "Family", "Sport", "Learning", "Discipline"]), str(graph))
    await go("goals"); await p.click("#starRows [data-goal='0']")
    check("star goals: Edit opens that goal", await p.is_visible("#goalForm") and await p.input_value("#goalMinutes") == "45")
    await p.fill("#starGoal0", "7"); await p.click("#starForm [type=submit]"); await p.wait_for_timeout(200)
    check("star goals: an own goal can be set per week", await p.input_value("#starGoal0") == "7" and "At least 60 min" in await goal_progress(p) and "Goal 7.0 h a week" in "|".join(await points()))
    await go("goals"); await p.fill("#starTimeLog", "9"); await p.click("#starForm [type=submit]")
    check("star goals: more than 7 days is refused", "Saved" not in await p.inner_text("#starStatus"))
    codes = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    # 180 and 20 points on two days are 100 on average: half of 200.
    await p.evaluate("""meals=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)),d=new Date(),day=Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5;
      s.slots={[day-1]:meals.repeat(48)};s.focusEdits={[day]:[100,null,80],[day-1]:[20,null,0]};s.progress.star.disciplinePoints=200;s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", chr(65 + codes.index("4.01")))
    await p.reload(); await p.wait_for_timeout(1800); graph = await points()
    check("star goals: discipline is the average day against 200 points", "Discipline · 50% · Avg 100 points a day · Goal 200 points a day" in graph, str(graph))
    await go("goals")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(200)
    check("phone: the star goals fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#starRows input,#starRows button')].every(n=>n.getBoundingClientRect().right<=innerWidth)"))
    check("no page errors (star goals)", not errors, "; ".join(errors))

async def test_double_click(browser):
    """A double click on a card opens the page with its data; the cards have no button for that."""
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "double@example.com")
    pages = {"streaks": "goals", "goalBalance": "goals", "challenges": "goals", "weekReview": "insights", "dailyRatingsCard": "ratings", "disciplineCard": "focus", "ratingTrendCard": "ratings", "weekdayRatings": "ratings"}
    parts = {"streaks": "streakSettingsTitle", "goalBalance": "starTitle", "challenges": "challengeTitle", "weekReview": "weekDetailTitle", "dailyRatingsCard": "dailyRatingsChartTitle", "disciplineCard": "disciplineTrendTitle", "ratingTrendCard": "dailyRatingsChartTitle", "weekdayRatings": "ratingTitle"}
    seen = "id=>{const n=document.getElementById(id),r=n.getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight&&!!n.closest('.card-found')}"
    opened, missed = {}, []
    for card in pages:
        await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
        await p.locator(f"#{card} h2").first.dblclick(); await p.wait_for_timeout(200)
        opened[card] = await p.evaluate("lifeRoutes.page()")
        await p.wait_for_timeout(300)
        if not await p.evaluate(seen, parts[card]): missed.append((card, await p.evaluate("id=>{const n=document.getElementById(id),r=n.getBoundingClientRect(),c=n.closest('.card');return [r.top,r.bottom,innerHeight,c.offsetHeight,c.className,scrollY]}", parts[card])))
    check("double click: every card opens its data", opened == pages, str(opened))
    check("double click: the right part of the page is in view", not missed, str(missed))
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    check("double click: no extra buttons", not await p.locator("#dashboardSections a.btn").count())
    await p.click("#pgProfile .pg-size"); await p.locator("#pgProfile .pg-link").first.dblclick(); await p.wait_for_timeout(200)
    check("double click: a button keeps its own click", "/app/dashboard" in p.url); await p.click("#closeProgressDialog")
    check("no page errors (double click)", not errors, str(errors)); await p.close()

async def test_right_places(browser):
    """Links and double clicks lead to the part they are about, and a tab always opens at the top."""
    errors = []
    async def places(preview):
        kind = "preview" if preview else "site"
        p = await new_page(browser, errors, insight_parts=True)
        if preview: await p.add_init_script("window.previewBuild=true")
        await sign_up(p, f"places{preview}@example.com")
        await fill_days(p, "Object.assign(i=>i>0&&i<60?'N'.repeat(16)+'C'.repeat(12)+'K'.repeat(20):null,{state:t=>({results:Object.fromEntries([1,2,3,4].map(n=>[t-n,3])),energy:Object.fromEntries([...Array(12).keys()].map(n=>[t-n-1,[4,3]]))})})")
        close = lambda: p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        page, top = (lambda: p.evaluate("lifeRoutes.page()||'breakdown'")), (lambda: p.evaluate("scrollY"))
        seen = lambda id: p.evaluate("id=>{const n=document.getElementById(id),r=n.getBoundingClientRect();return r.height>0&&r.top>=-1&&r.top<innerHeight&&!!n.closest('.card-found')}", id)
        async def home():
            await close(); await p.evaluate("lifeRoutes.go('goals')"); await p.wait_for_timeout(150); await p.evaluate("lifeRoutes.go('breakdown')"); await p.wait_for_timeout(300)
        wrong = []
        for name, wanted, part in (("Morning energy", "insights", "energyDetail"), ("Balance score", "insights", "balanceBlock"), ("What got done", "insights", "resultsDetail"), ("Sleep", "insights", "execKpiTitle"), ("Family time", "insights", "execKpiTitle"), ("Discipline", "focus", "disciplineTrend"), ("Daily rating", "ratings", "dailyRatingsChart"), ("Work / Creation", "insights", "execKpiTitle"), ("Screens + gaming", "insights", "execKriTitle")):
            await home(); tile = p.locator(".figure,.today-score", has_text=name)
            if await tile.get_attribute("data-act"): wrong.append((name, "empty")); continue
            await tile.click(); await p.wait_for_timeout(700)
            if await page() != wanted or not await seen(part): wrong.append((name, await page(), part, await top()))
        check(f"places: each key figure opens its own part ({kind})", not wrong, str(wrong))
        if not preview:
            await p.go_back(); await p.wait_for_timeout(400); check("places: Back returns to the Dashboard in one step", await page() == "breakdown", p.url)
        await home(); await p.locator("#weekReview h2").first.dblclick(); await p.wait_for_timeout(700)
        check(f"places: a double click opens the part inside Insights ({kind})", await page() == "insights" and await seen("weekDetail"))
        # the second click of a double click must not press something on the page that opens
        await home(); wrong = []
        for name in ("Sleep", "Morning energy", "Discipline"):
            await home(); await p.locator(".figure", has_text=name).dblclick(); await p.wait_for_timeout(700)
            if await page() != ("focus" if name == "Discipline" else "insights") or await p.locator("dialog[open]").count(): wrong.append((name, await page()))
        await home(); await p.locator(".side-log").dblclick(); await p.wait_for_timeout(500)
        if await page() != "entry" or await p.is_visible("#entryPicked") or await p.locator("dialog[open]").count(): wrong.append(("Log time", await page()))
        check(f"places: a double click on a link only opens that link ({kind})", not wrong, str(wrong))
        # a double click on the rating where its page is already open leaves nothing behind for the next page
        await p.evaluate("lifeRoutes.go('ratings')"); await p.wait_for_timeout(300); await p.evaluate("(()=>{const n=document.createElement('div');n.className='card-ratings';document.getElementById('ratingsView').append(n);n.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));n.remove()})()"); await p.wait_for_timeout(400)
        await p.click("#layoutNav a[data-page=goals]"); await p.wait_for_timeout(500)
        check(f"places: nothing is left for the next page ({kind})", await page() == "goals" and await top() == 0 and not await p.locator("#goalsView .card-found").count())
        await p.evaluate("lifeRoutes.go('ratings')"); await p.wait_for_timeout(300); await p.locator("#ratingsView .rated-date").first.click(); await p.wait_for_timeout(500)
        check(f"places: a date in Daily ratings opens the time log of that day ({kind})", await page() == "entry" and await seen("entryTitle"))
        await home(); await p.locator("#level .card-art").first.dblclick(); await p.wait_for_timeout(700)
        check(f"places: a double click on the character opens its XP ({kind})", await page() == "insights" and await seen("xpDetail"))
        # tabs: pages in the menu, the page that is open, the tabs of the Dashboard and the parts of Insights
        down = lambda: p.evaluate("(()=>{scrollTo({top:500,behavior:'instant'});return scrollY})()"); wrong = []
        for id in ("goals", "insights", "resources", "entry", "profile", "breakdown", "breakdown"):
            await down(); await p.click(f"#layoutNav a[data-page={id}]"); await p.wait_for_timeout(400)
            if await top() or await page() != id: wrong.append((id, await page(), await top()))
        for tab in ("achievements", "year", "overview"):
            await down(); await p.evaluate("t=>document.querySelector(`#progressTabs [data-tab=${t}]`).click()", tab); await p.wait_for_timeout(200)
            if await top(): wrong.append((tab, await top()))
        await p.click("#layoutNav a[data-page=insights]"); await p.wait_for_timeout(500)
        for part in ("patterns", "goals", "all", "summary"):
            await down(); await p.evaluate("t=>document.querySelector(`#insightParts [data-part=${t}]`).click()", part); await p.wait_for_timeout(300)
            if await top() or await p.get_attribute("#insightParts [aria-current]", "data-part") != part: wrong.append((part, await top()))
        check(f"places: every tab opens at the top ({kind})", not wrong, str(wrong))
        await p.context.close()
    await asyncio.gather(places(False), places(True))   # the preview has no addresses of its own, only the #
    p = await new_page(browser, errors); await sign_up(p, "empty@example.com")
    await fill_days(p, "i=>i>0&&i<10?'N'.repeat(16)+'C'.repeat(32):null"); await p.locator(".figure", has_text="Morning energy").click(); await p.wait_for_timeout(300)
    check("places: an empty figure opens Daily input", await p.evaluate("document.getElementById('checkinDialog').open") and "/app/dashboard" in p.url)
    check("no page errors (places)", not errors, "; ".join(errors)); await p.context.close()

async def test_rating_averages(browser):
    """The rating of the character opens Daily ratings, whose averages are the rank and the 90-day score of the card."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "averages@example.com")
    # Today is still open and one day has a gap. The days of 14 and 90 days ago stand out, so the averages depend on where they start.
    day = "'N'.repeat(16)+'C'.repeat(%s)+'O'.repeat(32-(%s))"
    work = "[13,14,89,90].includes(i)?30:8+i%7"
    await fill_days(p, f"i=>i>0&&i<200&&i!==5?{day % (work, work)}:null"); await go_to(p, "#breakdown")
    card = await p.evaluate("[document.querySelector('#pgOverall .card-score strong').textContent,document.querySelector('#pgProfile .pg-rank').title]")
    await p.click("#pgProfile .pg-rank"); average = float(re.search(r"14-day average ([\d.]+)%", await p.inner_text("#progressMessage")).group(1)); await p.click("#closeProgressDialog")
    await p.dblclick("#pgOverallScore strong"); await p.wait_for_timeout(600)
    check("averages: a double click on the character rating opens Daily ratings", "/app/insights/ratings" in p.url and await p.evaluate("(()=>{const r=document.getElementById('dailyRatingsChart').getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight})()"))
    tile = lambda n: p.inner_text(f"#dailyRatingsAverages [data-days='{n}']")
    pressed = lambda: p.evaluate("[...document.querySelectorAll('#dailyRatingsAverages button')].map(b=>b.getAttribute('aria-pressed')).join()")
    legend = await p.inner_text("#dailyRatingsChartLegend"); check("averages: at first only the 7 days are on the graph", await pressed() == "true,false,false" and "7-day average" in legend and "14-day" not in legend and "90-day" not in legend, legend)
    check("averages: the others are only a name until they are chosen", (await tile(14)).strip() == "14-day average" and (await tile(90)).strip() == "90-day average" and "%" in await tile(7))
    await p.click("#dailyRatingsAverages [data-days='14']"); await p.focus("#dailyRatingsAverages [data-days='90']"); await p.keyboard.press("Enter")
    check("averages: the chosen button keeps the focus", await p.evaluate("document.activeElement.dataset.days") == "90")
    check("averages: the choice is part of the account", await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).progress.averages.join()") == "7,14,90")
    await p.reload(); await p.wait_for_timeout(1500); check("averages: the choice is kept", await pressed() == "true,true,true", await pressed())
    check("averages: the 14 days are those of the rank", card[1] in await tile(14) and abs(float(re.search(r"([\d.]+)%", await tile(14)).group(1)) - average) < .11, f"{card} {average} {await tile(14)}")
    check("averages: the 90 days are the 90-day score", f"90-day score · {card[0]}" in await tile(90), f"{card} {await tile(90)}")
    legend = await p.inner_text("#dailyRatingsChartLegend"); check("averages: all three are lines of the graph", all(f"{n}-day average" in legend for n in (7, 14, 90)), legend)
    colours = "(()=>{const c=document.getElementById('dailyRatingsChart'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n={};for(let i=0;i<d.length;i+=4){const k=[d[i],d[i+1],d[i+2]].join();n[k]=(n[k]||0)+1}return [...document.querySelectorAll('#dailyRatingsAverages .dot')].map(x=>n[getComputedStyle(x).backgroundColor.match(/\\d+/g).slice(0,3).join()]||0)})()"
    drawn = await p.evaluate(colours); check("averages: and each is drawn", len(drawn) == 3 and min(drawn) > 100, str(drawn))
    for n in (7, 14, 90): await p.click(f"#dailyRatingsAverages [data-days='{n}']")
    check("averages: all can be hidden", (await p.inner_text("#dailyRatingsChartLegend")).strip() == "Daily rating" and "%" not in await p.inner_text("#dailyRatingsAverages"))
    await p.click("#dailyRatingsAverages [data-days='7']"); await p.click("#dailyRatingsAverages [data-days='14']")
    await go_to(p, "#breakdown"); check("averages: the Dashboard keeps its 7 days", "14-day" not in await p.inner_text("#dailyRatingsChartLegendBreakdown"))
    await p.focus("#pgOverall"); await p.keyboard.press("Enter"); await p.wait_for_timeout(400); check("averages: Enter opens it too", "/app/insights/ratings" in p.url)
    await go_to(p, "#breakdown"); await p.click("#pgProfile .pg-rank"); check("averages: the rank keeps its own click", "/app/dashboard" in p.url and await p.is_visible("#progressDialog"))
    await p.set_viewport_size({"width": 360, "height": 740}); await go_to(p, "#ratings"); check("averages: they fit on a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await p.evaluate("lifeLanguage.missing.clear();lifeLanguage.choose('sl')"); await p.wait_for_timeout(500); await go_to(p, "#breakdown"); await go_to(p, "#ratings"); left = await p.evaluate("[...lifeLanguage.missing]")
    check("averages: in Slovenian too", "Tvoj rang" in await tile(14) and not [x for x in left if "average" in x or "ouble" in x or "rank" in x], str(left))
    await p.evaluate("lifeLanguage.choose('en')"); await p.wait_for_timeout(300); await fill_days(p, "i=>null"); await go_to(p, "#ratings"); check("averages: an empty account has none", not await p.is_visible("#dailyRatingsAverages"))
    check("no page errors (averages)", not errors, "; ".join(errors)); await p.close()

async def test_versions(browser):
    errors = []; p = await new_page(browser, errors)
    lines = [l.split(" | ") for l in (ROOT / "versions.txt").read_text(encoding="utf-8").splitlines() if l]
    numbers = [int(l[0]) for l in lines]
    check("versions: every update has one number, date, name and description", all(len(l) == 4 for l in lines) and len(set(numbers)) == len(numbers), str(numbers))
    needs = [(l[0], int(n)) for l in lines for n in re.findall(r"Needs version (\d+)", l[3])]
    check("versions: nothing is included without the version it needs", all(n in numbers for _, n in needs), str(needs))
    # main version . year . month . day since the first version . number of that day
    days = {int(l[0]): datetime.date.fromisoformat(l[1]) for l in lines}; first = days[min(numbers)]
    assert (max(days.values()) - first).days < 28   # after that, this simple rule needs months
    def code(n):
        d = days[n]; months = (d.year - first.year) * 12 + d.month - first.month - (d.day < first.day)
        y, m = divmod(first.year * 12 + first.month - 1 + months, 12); since = (d - datetime.date(y, m + 1, first.day)).days + 1
        return f"1.{months // 12 + 1:02}.{months % 12 + 1:02}.{since:02}.{n - max([k for k in numbers if days[k] < d], default=0):02}"
    codes = {n: code(n) for n in numbers}
    await sign_up(p, "versions@example.com")
    live = "\n".join(" | ".join(l) for l in lines if int(l[0]) != max(numbers))
    await p.route("https://lifealpha.app/versions.txt", lambda r: r.fulfill(body=live, headers={"access-control-allow-origin": "*"}))
    await p.evaluate("document.querySelector('#openVersions').closest('footer').scrollIntoView()"); await p.wait_for_selector("#openVersions:not([hidden])")
    check("versions: the footer shows the newest number", await p.inner_text("footer #openVersions") == f"Version {codes[max(numbers)]}")
    await p.click("#openVersions"); await p.wait_for_timeout(500)
    rows = await p.evaluate("[...document.querySelectorAll('#versionList li')].map(n=>[n.querySelector('b').textContent,n.querySelector('.version-state')?.textContent])")
    check("versions: the list says what is live and what waits", rows == [[codes[n], "Waiting" if n == max(numbers) else "Live"] for n in sorted(numbers, reverse=True)], str(rows))
    check("versions: a needed version has the new number too", f"Needs version {codes[22]}" in await p.inner_text("#versionList"))
    await p.click("#closeVersions")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.click("#profileVersion button"); await p.wait_for_timeout(300)
    check("versions: the list also opens from Profile on a phone", await p.is_visible("#versionList li") and await p.evaluate("document.querySelector('#versionList').scrollWidth<=document.querySelector('#versionList').clientWidth"))
    # Later months and years, with a first version on the 21st.
    later = await p.evaluate("()=>{const {codes}=window.lifeVersions;return [...codes([[9,'2028-02-20'],[8,'2027-12-21'],[7,'2027-12-20'],[6,'2027-02-20'],[5,'2027-01-21'],[4,'2027-01-20'],[3,'2027-01-12'],[2,'2027-01-12'],[1,'2026-12-21']].map(([number,day])=>({number,day}))).values()]}")
    check("versions: months and years count from the first version", later == ["1.02.02.31.01", "1.02.01.01.01", "1.01.12.30.01", "1.01.02.31.01", "1.01.02.01.01", "1.01.01.31.01", "1.01.01.23.02", "1.01.01.23.01", "1.01.01.01.01"], str(later))
    await p.click("#closeVersions")
    for name in ("?home", "admin.html"):
        await p.goto(BASE + name); await p.wait_for_timeout(700)
        check(f"versions: also in the footer of {name}", f"Version {codes[max(numbers)]}" in await p.inner_text("footer"), await p.inner_text("footer"))
    check("no page errors (versions)", not errors, "; ".join(errors))

async def test_resources(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "resources@example.com")
    go = lambda v: p.evaluate(f"location.hash='#{v}'")
    nav = await p.evaluate("[...document.querySelectorAll('#layoutNav a')].map(a=>a.dataset.page)")
    check("resources: tab sits next to Goals", nav.index("resources") == nav.index("goals") + 1, str(nav))
    await go("resources"); await p.wait_for_timeout(300)
    fields = await p.evaluate("window.lifeAlphaResources.fields.map(f=>f.key)")
    plain = await p.evaluate("""async keys=>{const bad=[],root=document.createElement('div');
      for(const field of keys){window.lifeAlphaResources.render(root,{role:{title:'x',field},goals:['1.01','1.02','1.03','1.04','1.05','1.06','2.02','2.03','2.04','3.01'].map(activityId=>({activityId})).concat({type:'wake'}),names:new Map()});
        for(const n of root.querySelectorAll('.resource-item'))if(n.querySelector('a').textContent==='Find on Amazon'&&n.querySelector('.small')&&!/^https:\\/\\/covers\\.openlibrary\\.org\\/b\\/id\\/\\d+-M\\.jpg$/.test(n.querySelector('.book-cover img')?.src??''))bad.push(n.querySelector('h3').textContent)}
      return bad}""", fields)
    check("resources: every book has a front cover", len(fields) == 13 and not plain, str(plain))
    await p.evaluate("""keys=>{window.__titles=keys.flatMap(field=>{const root=document.createElement('div');window.lifeAlphaResources.render(root,{role:{title:'x',field},goals:['3.01'].map(activityId=>({activityId})),names:new Map()});return [...root.querySelectorAll('.book-open')].map(n=>n.parentNode.querySelector('h3').textContent)})}""", fields)
    gaps = await p.evaluate("""keys=>{const L=window.resourceLibrary,bad=[],all=[...Object.entries(L.fields),['time',{...L.time,certs:[],courses:[],news:[]}]];
      for(const [key,f] of all){if(key!=='time'&&(!keys.includes(key)||f.news.length<4||f.tools.length<2))bad.push(key);
        if(key==='time')for(const [id,source,titles] of L.recommendations)for(const t of titles)if(!source.startsWith('https://')||L.recommendedBy(t).some(x=>!x.who)||!all.some(([,f])=>f.books.some(b=>b[0]===t))&&!window.__titles.includes(t))bad.push(id+': '+t);
        for(const i of [...f.certs,...f.courses,...f.tools,...f.news])if(i.length!==4||!i[2]||!i[3].startsWith('https://'))bad.push(i[0]);
        for(const i of f.books)if(i.length!==3)bad.push(i[0]);for(const i of f.products)if(i.length!==2)bad.push(i[0])}
      return bad.concat(keys.filter(k=>!L.fields[k]))}""", fields)
    check("resources: every field has tools and news, and every recommendation a source and a listed book", not gaps, str(gaps))
    # Tabs show one type; "All" shows every type in full.
    visible = lambda: p.evaluate("[...document.querySelectorAll('.resource-grid')].filter(n=>n.offsetParent).map(n=>[...n.children].filter(c=>c.offsetParent).length)")
    counts = await visible()
    check("resources: all types show everything", counts == await p.evaluate("[...document.querySelectorAll(\'.resource-grid\')].map(n=>n.children.length)") and max(counts) >= 10, str(counts))
    await p.click(".resource-tabs >> text=Books"); counts = await visible()
    check("resources: one tab shows everything of its type", len(counts) == 1 and counts[0] >= 10, str(counts))
    bare = await p.evaluate("""keys=>{const bad=[],root=document.createElement('div');for(const field of keys){window.lifeAlphaResources.render(root,{role:{title:'x',field},goals:[],names:new Map()});
      for(const n of root.querySelectorAll('.pictured')){const b=n.querySelector('.item-picture');if(!b||!(b.querySelector('svg')||b.textContent.trim())||b.textContent==='🛍️')bad.push(n.querySelector('h3').textContent)}}return bad}""", fields)
    check("resources: every card has a picture", not bare, str(bare))
    check("resources: no button for more", not await p.locator(".resource-more").count())
    await p.click(".book-open[aria-label='About Mindset']"); text = await p.inner_text("#bookDetails")
    check("resources: a click on a book names who recommends it", "Recommended by" in text and "Bill Gates" in text and "Satya Nadella" in text and await p.locator("#bookDetails li a[href^='https://']").count() == 2, text)
    await p.click("#bookDetails >> text=Close"); await p.wait_for_timeout(300)
    check("resources: the book closes again", not await p.locator("#bookDetails").count())
    tabs = await p.locator(".resource-tabs button").all_inner_texts()
    check("resources: time books are under Books", tabs == ["All", "Books", "Podcasts", "Films", "Certifications", "Courses", "Apps", "Products", "News"] and await p.locator(".book-open[aria-label='About Getting Things Done']").count() == 1, str(tabs))
    paid = await p.evaluate("""()=>{const L=window.resourceLibrary,p=L.programmes.find(p=>p.name==='Coursera'),root=document.createElement('div');p.link='https://imp.example.net/c/1/2/3?u={encoded}';
      window.lifeAlphaResources.render(root,{role:{title:'x',field:'data'},goals:[],names:new Map()});p.link='';
      const links=[...root.querySelectorAll('.resource-item a')];return {paid:links.filter(a=>a.rel.includes('sponsored')).map(a=>a.href),plain:links.filter(a=>/coursera/.test(a.href)&&!a.rel.includes('sponsored')).length,told:root.textContent.includes('may earn a commission')}}""")
    check("resources: a joined programme gets its links and the notice", len(paid["paid"]) == 3 and all(h.startswith("https://imp.example.net/c/1/2/3?u=https%3A%2F%2Fwww.coursera.org") for h in paid["paid"]) and not paid["plain"] and paid["told"], str(paid))
    # the test browser cannot reach the cover server, so the plain cover has to take over
    await p.wait_for_timeout(600)
    check("resources: a missing picture falls back to a plain cover", await p.evaluate("[...document.querySelectorAll('#resourcesContent .book-cover')].every(n=>n.querySelector('.book-plain')||n.querySelector('img')?.naturalWidth>20)"))
    check("resources: useful before a goal is set", "No goal set yet" in await p.inner_text("#resourcesContent") and await p.locator(".resource-item").count() >= 6)
    async def save(title, field=""):
        await go("goals"); await p.wait_for_timeout(200)
        await p.fill("#roleTitle", title); await p.select_option("#roleField", field); await p.click("#roleForm [type=submit]")
        await go("resources"); await p.wait_for_timeout(200)
        return await p.inner_text("#resourcesContent")
    for title, field in [("Data scientist", "Data and AI"), ("Marketing manager", "Marketing and sales"), ("Yoga teacher", "Sport and fitness"), ("Nurse", "Healthcare"), ("Project manager", "Leadership")]:
        text = await save(title)
        check(f"resources: {title} gets {field}", title in text and "Matched to: " + field in text, text[:120])
    check("resources: an unknown role says so", "no list for this role yet" in await save("Beekeeper"))
    check("resources: the field can be chosen", "Matched to: Founder" in await save("Beekeeper", "founder"))
    links = await p.evaluate("[...document.querySelectorAll('.resource-item a')].map(a=>a.href+' '+a.target+' '+a.rel)")
    check("resources: links open the shop or the provider in a new tab", all(l.startswith("https://") and "_blank noopener" in l for l in links), str(links))
    check("resources: links never carry the role", not any("eekeeper" in l for l in links))
    check("resources: no affiliate claim without an affiliate account", ("affiliate" in await p.inner_text("#resourcesContent")) == any("sponsored" in l for l in links))
    await p.wait_for_timeout(3500); await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(1800)
    check("resources: the role is saved to the account", "Beekeeper" in await p.inner_text("#resourcesContent"))
    check("no page errors (resources)", not errors, "; ".join(errors))

async def test_my_list(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "reader@example.com"); await p.wait_for_timeout(500)
    go = lambda v: p.evaluate(f"location.hash='#{v}'")
    shared = lambda: p.evaluate("Object.entries(JSON.parse(localStorage.getItem('fake:db'))).find(([k])=>k==='user/'+window.ledgerCloud.uid)[1].stats.library")
    card = lambda title: p.locator(".resource-item", has=p.locator(f"h3:text-is('{title}')"))
    await go("goals"); await p.wait_for_timeout(200); await p.fill("#roleTitle", "Secret Nurse Plan"); await p.click("#roleForm [type=submit]")
    await go("resources"); await p.wait_for_timeout(300)
    book = card("Being Mortal")
    check("my list: no rating before a book is started", not await book.locator(".item-stars").is_visible())
    await book.locator("select").select_option("done")
    check("my list: asks once before anything is shared", await p.is_visible("#shareList") and "Healthcare" in await p.inner_text("#shareList"))
    await p.wait_for_timeout(3500)
    check("my list: nothing is shared without an answer", await shared() == {"field": "", "items": []}, str(await shared()))
    await p.click("#shareList >> text=Keep private"); await book.locator(".item-stars button").nth(3).click()
    await book.locator("summary").click(); await book.locator("textarea").fill("Changed how I talk to <b>patients</b>."); await book.locator("text=Save review").click()
    check("my list: the list follows the card", "1 finished or owned" in await p.inner_text(".my-list") and await p.locator(".my-list-row .item-stars .on").count() == 4 and await p.locator(".my-list-row summary").inner_text() == "My review")
    await card("Compression socks").locator("select").select_option("want")
    check("my list: the question does not come again", not await p.locator("#shareList").count())
    await p.select_option(".my-list-add select", "course"); await p.fill(".my-list-add [aria-label='Title or name']", "Wound care"); await p.fill(".my-list-add [aria-label='Author or provider']", "City college"); await p.click(".my-list-add button")
    await p.locator(".my-list-row", has_text="Wound care").locator("select").select_option("now")
    await p.wait_for_timeout(3500)
    check("my list: a private list is not shared", (await shared())["items"] == [])
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))"); await p.reload(); await p.wait_for_timeout(1800)
    text = await p.inner_text(".my-list")
    check("my list: saved to the account", all(t in text for t in ("Being Mortal", "Compression socks", "Wound care", "1 in progress · 1 finished or owned · 1 wanted")) and await p.locator(".my-list-row .item-stars .on").count() == 4, text)
    await p.check(".my-list-share input"); await p.wait_for_timeout(3500); data = await shared()
    check("my list: shares the field and the list, not the goal's own words", data["field"] == "health" and len(data["items"]) == 3 and "Secret" not in json.dumps(data), str(data))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: my list fits", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await p.set_viewport_size({"width": 1300, "height": 860})
    # A second reader, whose account also holds something that does not belong there.
    await p.evaluate("""()=>{const d=JSON.parse(localStorage.getItem('fake:db'));d['user/other']={email:'other@example.com',name:'Olga Other',stats:{library:{field:'design',items:[{kind:'book',name:'being mortal',status:'want',rating:0,review:''},{kind:'book',name:'<img src=x onerror=alert(1)>',status:'done',rating:99,review:''},{kind:'other',name:'x',status:'done'}]}}};localStorage.setItem('fake:db',JSON.stringify(d))}""")
    await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.evaluate("window.__ledgerFakeBackend.signInGoogle()")
    await p.goto(BASE + "admin#resources"); await p.wait_for_timeout(1200)
    rows = [r.split("\t") for r in await p.locator("#libraryRows tr").all_inner_texts()]
    check("admin resources: counts people per title", rows[0][0].startswith("Being Mortal") and rows[0][2:] == ["1", "0", "1", "4.0 ★ (1)"] and len(rows) == 4, str(rows))
    tab = await p.inner_text("#resourcesTab")
    check("admin resources: reviews without names", "Changed how I talk to <b>patients</b>." in tab and "Healthcare" in tab and "Olga" not in tab and "Test User" not in tab and "example.com" not in tab, tab)
    check("admin resources: another account's text stays text", not await p.locator("#resourcesTab img").count())
    programmes = await p.locator("#programmeRows tr").all_inner_texts()
    check("admin resources: lists the affiliate programmes", len(programmes) == 11 and all("Not joined yet" in t for t in programmes) and "0 of 11" in await p.inner_text("#programmeNote"), str(programmes))
    await p.select_option("#libraryField", "design"); check("admin resources: filter by career field", await p.locator("#libraryRows tr").count() == 2)
    await p.select_option("#libraryField", "health"); await p.select_option("#libraryKind", "course"); check("admin resources: filter by type", "Wound care" in await p.inner_text("#libraryRows") and await p.locator("#libraryRows tr").count() == 1)
    # Sharing can be stopped, which removes what was shared.
    await p.evaluate("window.__ledgerFakeBackend.signOut()"); await p.evaluate("window.__ledgerFakeBackend.signIn('reader@example.com','pass-12345678')")
    await p.goto(BASE + "app.html#resources"); await p.wait_for_timeout(1800); await p.uncheck(".my-list-share input"); await p.wait_for_timeout(3500)
    check("my list: turning sharing off removes the shared list", await shared() == {"field": "", "items": []})
    await p.locator(".my-list-row", has_text="Compression socks").locator("select").select_option("")
    check("my list: an item can be removed", await p.locator(".my-list-row").count() == 2 and await card("Compression socks").locator("select").input_value() == "")
    check("no page errors (my list)", not errors, "; ".join(errors))

async def test_years_by_activity(browser):
    """Year in review, All history: every activity has one bar per calendar year, the newest year first."""
    errors = []; p = await new_page(browser, errors)
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))
    letter = {a["code"]: chr(65 + i) for i, a in enumerate(activities)}; name = {a["code"]: a["name"] for a in activities}
    day = lambda *d: (datetime.date(*d) - datetime.date(1970, 1, 1)).days
    # Work 10 h and gaming 14 h a day for 4 days of 2022, work 20 h and gaming 4 h for 2 days of 2023, and only gaming on 1 day of 2024.
    slots = {**{str(day(2022, 12, d)): letter["1.03"] * 20 + letter["2.04"] * 28 for d in range(28, 32)}, **{str(day(2023, 1, d)): letter["1.03"] * 40 + letter["2.04"] * 8 for d in (1, 2)}, str(day(2024, 1, 1)): letter["2.04"] * 48}
    codes = [chr(65 + i) for i in range(len(activities))]
    ledger = json.dumps({"activities": activities, "days": [[int(d), 1] + [s.count(c) for c in codes] for d, s in slots.items()], "slots": slots})
    (TMP / "years.html").write_text(f'<!doctype html><script type="application/json" id="portableLedger">{{"savedAt":0}}</script><script type="application/json" id="focusWorkbookData">{{}}</script><script type="application/json" id="ledgerData">{ledger}</script>')
    await sign_up(p, "years@example.com"); await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "years.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400); await p.click("#progressTabs [data-tab=year]"); await p.wait_for_timeout(200)
    check("years: one year has one bar per activity", not await p.locator(".pg-by-year").count() and await p.locator("#pgYear tbody tr:visible").count() == 1)
    await p.click("#pgYear [data-act=quarters]"); quarter = await p.evaluate("[...document.querySelectorAll('#pgYear .pg-quarter')].filter(r=>r.offsetParent).map(r=>[...r.cells].map(c=>c.innerText.trim()))")
    starts = await p.evaluate("[...document.querySelectorAll('#pgYear .pg-bar')].filter(b=>b.offsetParent).map(b=>{const r=b.getBoundingClientRect();return Math.round(r.left)+'/'+Math.round(r.width)})")
    check("quarters: their bars start and end where the bar of the year does", len(starts) == 2 and len(set(starts)) == 1, str(starts))
    check("quarters: a click on an activity opens them for one year", quarter == [["Q1", "24.0", "24.0", "100.0%"]], str(quarter))
    await p.select_option("#progressYears", "all"); await p.wait_for_timeout(200)
    groups = await p.evaluate("[...document.querySelectorAll('.pg-by-year')].map(g=>[...g.rows].filter(r=>!r.hidden).map(r=>[...r.cells].map(c=>c.innerText.trim())))")
    check("years: the highest total first, and the newest year first", groups == [
        [[name["2.04"], "12.6", "88.0", "52.4%"], ["2024", "24.0", "24.0", "100.0%"], ["2023", "4.0", "8.0", "16.7%"], ["2022", "14.0", "56.0", "58.3%"]],
        [[name["1.03"], "11.4", "80.0", "47.6%"], ["2024", "0.0", "0.0", "0.0%"], ["2023", "20.0", "40.0", "83.3%"], ["2022", "10.0", "40.0", "41.7%"]]], str(groups))
    widths = await p.evaluate("[...document.querySelectorAll('.pg-by-year tr:not([hidden]) .pg-bar i')].map(i=>Math.round(i.getBoundingClientRect().width/i.parentNode.getBoundingClientRect().width*100))")
    check("years: every bar is the average of a day, on one scale", widths == [100, 17, 58, 0, 83, 42], str(widths))
    ratio = await p.evaluate("[...document.querySelectorAll('.pg-by-year tr')].filter(r=>r.querySelector('.pg-bar')).map(r=>parseFloat(r.querySelector('.pg-bar i').style.width)/Number(r.cells[1].innerText||r.cells[1].textContent)).filter(Number.isFinite)")
    check("quarters: their bars are averages of a day too, on the same scale", len(ratio) == 10 and max(ratio) - min(ratio) < .01, str(ratio))
    await p.locator(".pg-by-year").nth(1).locator("[data-act=quarters]").nth(1).click()
    quarter = await p.evaluate("[...document.querySelectorAll('#pgYear .pg-quarter')].filter(r=>r.offsetParent).map(r=>[...r.cells].map(c=>c.innerText.trim()))")
    check("quarters: a year in All history opens on its own", quarter == [["Q1", "20.0", "40.0", "83.3%"]], str(quarter))
    await p.locator(".pg-by-year").nth(1).locator("[data-act=quarters]").nth(1).click()
    check("quarters: another click closes them", not await p.locator("#pgYear .pg-quarter:visible").count())
    await p.locator(".pg-by-year").nth(0).locator("[data-act=quarters]").nth(0).click()
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(200)
    check("phone: years fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (years)", not errors, str(errors)); await p.close()
async def test_drivers(browser):
    """Insights: all data, and what goes with better and worse days."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "drivers@example.com"); await p.wait_for_timeout(500)
    await p.add_script_tag(url=BASE + "drivers.js")   # fetched only where it is needed
    # A habit that helps, one that is only common in the better year, and pure chance.
    found = await p.evaluate("""()=>{let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647
      const days=Array.from({length:800},(_,i)=>({day:i,period:String(Math.floor(i/90)),helps:rnd()<.5?1:0,era:rnd()<(i>=360?.8:.2)?1:0,chance:rnd()<.5?1:0,noise:rnd()}))
      for(const d of days)d.out=(d.day>=360?20:0)+4*d.helps+5*d.noise
      return window.lifeDrivers.find(days,['helps','era','chance'].map(k=>({name:k,value:d=>d[k]})),d=>d.out).map(l=>[l.factor.name,l.difference])}""")
    check("drivers: finds the habit that helps, not a better year or chance", [f[0] for f in found] == ["helps"] and 3.2 < found[0][1] < 4.8, str(found))
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))
    letter = {a["code"]: chr(65 + i) for i, a in enumerate(activities)}; codes = [chr(65 + i) for i in range(len(activities))]
    rnd = random.Random(3); slots = {}
    for d in range(19000, 19200):
        game, love = rnd.random() < .5, rnd.random() < .5   # both take time from work, but only gaming may be suggested to cut
        work = 20 - 10 * game - 8 * love + rnd.randint(0, 2)
        slots[str(d)] = (letter["3.01"] * 16 + letter["1.03"] * work + letter["2.04"] * 8 * game + letter["2.02"] * 6 * love).ljust(48, letter["2.05"])
    ledger = json.dumps({"activities": activities, "days": [[int(d), 1] + [s.count(c) for c in codes] for d, s in slots.items()], "slots": slots})
    (TMP / "drivers.html").write_text(f'<!doctype html><script type="application/json" id="portableLedger">{{"savedAt":0}}</script><script type="application/json" id="focusWorkbookData">{{}}</script><script type="application/json" id="ledgerData">{ledger}</script>')
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "drivers.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(1000)
    more, less, note = [await p.inner_text(x) for x in ("#driversMore", "#driversLess")] + [await p.text_content("#driverNote")]
    check("drivers: suggests less gaming, with the last 30 days, and not work, which only counts itself here", "Work" not in more and re.search(r"^Gaming( before noon)?$", less, re.M) and "Work" not in less and "−" in less and "−" not in more and "of your last 30 days. Try" in await p.get_attribute("#driversLess li", "title") and "\ntry " in less and "200 full days" in note, more + " / " + less)
    # Each driver says what it goes with, how sure that is, on how many days it rests, and can be tested.
    first = p.locator("#driversLess li").first; text = await first.inner_text()
    check("drivers: result, confidence, days, period, strength and possible gain", all(re.search(x, text) for x in (r"Productive time", r"Confidence: High", r"\d+ days with, \d+ without", r"8 Jan – 26 Jul 2022", r"(Moderate|Strong) · r −0\.\d\d", r"about \+[\d.]+ (points a day|h a week)")), text)
    check("drivers: what cannot be told yet says so", await p.evaluate("""()=>{const day=(i,x)=>({day:i,mr:null,nr:null,focus:null,byNine:null,readFirst:null,firstWork:-1,x}),f={name:'rare',value:d=>d.x};
      return lifePerformance.waiting(Array.from({length:60},(_,i)=>day(i,i<12?1:0)),[f]).map(w=>[w.factor.name,w.have,w.needed,w.way])}""") == [["rare", 12, 30, "with"]])
    await first.locator(".driver-try .btn").click(); await until(p, "document.querySelector('#experimentList li')"); tried = await p.inner_text("#experimentList")
    check("drivers: one tap starts an experiment of 14 days", re.search(r"(Leave out: |: under )", tried) and "Day 1 of 14" in tried, tried)
    await p.evaluate("location.hash='#insights'"); await until(p, "document.querySelector('#driversLess .driver-try')"); text = await first.inner_text()
    check("drivers: the driver then leads to its experiment", "You are testing this now" in text and "See your experiment" in text and await p.locator(".driver-try .btn", has_text="Try it").count() == 0, text)
    check("drivers: never suggests to cut love or sleep, and stays short", "Love" not in less and "Sleep" not in more + less and await p.locator("#driversMore li").count() <= 4 and await p.locator("#driversLess li").count() <= 4, less)
    check("insights: correlations use all days", (await p.inner_text("#ratingScatterScope")).startswith("200 days"), await p.inner_text("#ratingScatterScope"))
    await p.click("#insightPeriods button >> nth=1"); await p.wait_for_timeout(200)
    check("insights: another period changes the summary", "Week over week" in (await p.inner_text("#insightReportDate")) and await p.get_attribute("#insightPeriods button >> nth=1", "aria-pressed") == "true")
    focus = await p.inner_text("#execFocus")
    check("insights: one KPI to focus on, with its worth in rating points", "Your one focus" in focus and re.search(r"[\d.]+ (h|days)/wk\s+→\s+[\d.]+", focus) and re.search(r"about \+[1-9]\d* rating points", focus) and await p.locator("#execFocus strong").count() == 1, focus)
    best = await p.inner_text("#topRatedYears"); note = await p.inner_text("#bestPeriod")
    check("insights: best days by year, and the best 30 days", best.startswith("2022") and "of 200" in best and "Best 30 days" in await p.inner_text("#bestBars") and "best" in note, best + note)
    ranges = await p.locator("#insightRange option").all_inner_texts()
    check("insights: every month, quarter and year with data can be chosen", ranges == ["Month, quarter or year", "2022", "Q3 2022", "Q2 2022", "Q1 2022", "Jul 2022", "Jun 2022", "May 2022", "Apr 2022", "Mar 2022", "Feb 2022", "Jan 2022"], str(ranges))
    await p.select_option("#insightRange", "2022-Q2"); await p.wait_for_timeout(400)
    table = await p.inner_text("#rangeCompare"); heads = await p.locator("#rangeCompare .range-tile:first-child .range-columns small").all_inner_texts()
    check("insights: a quarter is side by side with the one before", heads == ["Q1 2022", "Q2 2022"] and await p.locator(".range-tile").count() == 10 and "NaN" not in table and not await p.is_visible("#weekDetail") and "Q2 2022" in await p.inner_text("#insightReportDate") and "30 Jun 2022" in await p.text_content("#summaryCharacter"), str(heads) + table)
    title = await p.evaluate("dispatchEvent(new Event('beforeprint')),document.title"); await p.evaluate("dispatchEvent(new Event('afterprint'))")
    check("insights: the PDF is named after the quarter", title == "LifeAlpha executive summary Q2 2022", title)
    await p.click("#insightLatest"); await p.wait_for_timeout(300)
    check("insights: Latest leads back to now", await p.is_visible("#weekDetail") and not await p.is_visible("#rangeCompare") and await p.input_value("#insightRange") == "")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: insights fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (drivers)", not errors, str(errors)); await p.close()

async def test_streaks(browser):
    errors = []; p = await new_page(browser, errors)
    app = (ROOT / "app.html").read_text(encoding="utf-8")
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", app).group(1))
    letter = {a["code"]: chr(65 + i) for i, a in enumerate(activities)}
    # 40 days ending on a Friday. Work: every day but one. Reading: the first 10 days. Sport: Mondays.
    # Creation: only the last day, which is not fully logged. Learning: never. Gaming fills the rest.
    start, count = 20000, 40
    while (start + count - 1 + 3) % 7 != 4: start += 1
    end, slots, rows = start + count - 1, {}, []
    for d in range(start, end + 1):
        used = [letter["1.03"]] * (d != end - 5) + [letter["1.05"]] * (d < start + 10) + [letter["1.04"]] * ((d + 3) % 7 == 0) + [letter["1.06"]] * (d == end)
        s = "".join(used).ljust(48, letter["2.04"])
        if d == end: s = s[:40] + "-" * 8
        slots[str(d)] = s
        rows.append([d, int("-" not in s)] + [s.count(chr(65 + i)) for i in range(len(activities))])
    ledger = json.dumps({"activities": activities, "days": rows, "slots": slots})
    # Discipline: work gives 5 Focus points a day. M.R. cancels them out on one day and outweighs them on another.
    # N.R. earns points on the day without work.
    focus = json.dumps({str(end - 5): [0, None, 10], str(end - 2): [-5, None, 0], str(end - 9): [-30, None, 0]})
    (TMP / "streaks.html").write_text('<!doctype html><script type="application/json" id="portableLedger">{"savedAt":0}</script>'
        f'<script type="application/json" id="focusWorkbookData">{focus}</script>'
        f'<script type="application/json" id="ledgerData">{ledger}</script>')
    await sign_up(p, "streaks@example.com")
    check("streaks: a new account starts at zero", (await p.inner_text("#pgStreaks")).count("Not logged yet") == 8)
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "streaks.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    iso = lambda d: (datetime.date(1970,1,1) + datetime.timedelta(days=d)).isoformat()
    same = []
    async def on(day):
        await p.evaluate("d=>{const n=document.getElementById('progressDay');n.value=d;n.dispatchEvent(new Event('change',{bubbles:true}))}", iso(day)); await p.wait_for_timeout(150)
        data = await p.evaluate("""[...document.querySelectorAll('#pgStreaks .pg-streak')].map(n=>[n.querySelector('b').textContent.replace(/^\\S+ /,''),
          [n.querySelector('strong').textContent,n.querySelector('.pg-streak-count small').textContent.replace('Best ','')].map(t=>parseInt(t)).concat(n.querySelectorAll('.on').length),n.querySelector('.sr').textContent])""")
        # Goals has the same numbers, and the weeks in a row
        await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(300)
        table = await p.evaluate("[...document.querySelectorAll('.streak-choice tbody tr')].map(n=>[...n.querySelectorAll('td')].slice(0,2).map(c=>parseInt(c.textContent)))")
        # Insights adds the weeks in a row, for the day it is about
        await p.evaluate("location.hash='#insights'"); await until(p, "document.querySelector('#insightDate').value"); await p.evaluate("d=>{const n=document.getElementById('insightDate');n.value=d;n.dispatchEvent(new Event('change',{bubbles:true}))}", iso(day)); await p.wait_for_timeout(200)
        more = await p.evaluate("[...document.querySelectorAll('#streakLines .pg-streak-more')].map(n=>[...n.children].slice(0,2).map(c=>parseInt(c.textContent.replace(/^\\D+/,''))))")
        await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
        same.append([row + [days] for row, (days, _) in zip(table, more)] == [values for _, values, _ in data] and [values[:2] for _, values, _ in data] == sorted(values[:2] for _, values, _ in data))
        return {name: values[:2] + [weeks, values[2]] for (name, values, _), (_, weeks) in zip(data, more)}, {name: status for name, _, status in data}
    # current days, best days, weeks in a row, days in the last 30
    values, status = await on(end)
    expected = {"Logging": [39, 39, 6, 29], "Any productive activity": [39, 39, 6, 29], "Working": [39, 39, 6, 29], "Creating": [1, 1, 1, 1],
                "Reading": [0, 10, 0, 0], "Learning": [0, 0, 0, 0], "Sport": [0, 1, 6, 4], "Discipline": [2, 36, 6, 28]}
    weeks = lambda days: {(d + 3) // 7 for d in days}
    mondays = [d for d in range(start, end + 1) if (d + 3) % 7 == 0]
    expected["Sport"] = [0, 1, len(mondays), sum(d > end - 30 for d in mondays)]
    for name in ("Logging", "Any productive activity", "Working", "Discipline"): expected[name][2] = len(weeks(range(start, end + 1)))
    check("streaks: days, best, weeks and last 30 days are right", values == expected, f"{values} vs {expected}")
    check("streaks: an unfinished day keeps the logging streak open", status["Logging"].startswith("Not on"), str(status))
    check("streaks: a partly logged day counts for an activity", status["Creating"].startswith("✓ Done"), str(status))
    values, status = await on(end - 2)
    check("streaks: a day without discipline points does not count", status["Discipline"].startswith("Not on") and status["Working"].startswith("✓ Done"), str(status))
    values, status = await on(end - 5)
    check("streaks: discipline counts on a day without work", status["Discipline"].startswith("✓ Done"), str(status))
    check("streaks: a missed day keeps the streak until the day is over", values["Working"][:2] == [34, 34] and status["Working"].startswith("Not on"), str(values))
    values, _ = await on(end - 4)
    check("streaks: an earlier date shows the streak at that point", values["Working"][:2] == [35, 35] and values["Creating"][:2] == [0, 0], str(values))
    # a Dashboard arranged before streaks existed keeps its order
    await p.evaluate("""(()=>{const k='time-ledger-layout-v1:'+window.ledgerCloud.uid,s=[...document.querySelectorAll('#dashboardSections>*')].map(n=>({id:n.id,show:true,width:n.dataset.width})).filter(r=>r.id!=='streaks'&&r.id!=='today');
      s.push(s.shift());const layout=JSON.stringify({theme:'original',density:'comfortable',savedAt:Date.now()+9000,sections:s});localStorage.setItem(k,layout);window.ledgerCloud.saveLayout(layout)})()""")
    await p.wait_for_timeout(3500); await p.reload(); await p.wait_for_timeout(1800)
    order = await p.evaluate(DASHBOARD)
    check("streaks: an arranged Dashboard keeps its order, with the key figures above it", order[:2] == ["today", "goalBalance"] and order[-2:] == ["level", "streaks"], str(order))
    # Goals: choose which activities and goals have a streak. Saved to the account, and nothing of the history is lost.
    names = lambda: p.evaluate("[...document.querySelectorAll('#pgStreaks .pg-streak b')].map(n=>n.textContent.replace(/^\\S+ /,''))")
    async def choice(page):
        await p.evaluate("h=>{location.hash=h}", page); await p.wait_for_timeout(400)
    before, _ = await on(end); check("streaks: Goals, Insights and the Dashboard have the same numbers, the weakest on top", all(same), str(same))
    check("streaks: the Dashboard has one short line each", not await p.locator("#pgStreaks :is(p,a)").count() and await p.evaluate("[...document.querySelectorAll('#pgStreaks .pg-streak')].every(n=>n.offsetHeight<50)"))
    await p.dblclick("#pgStreaks h2"); await p.wait_for_timeout(600)
    check("streaks: a double click opens the choice in Goals", await p.evaluate("(()=>{const r=document.getElementById('goalStreaks').getBoundingClientRect();return lifeRoutes.page()==='goals'&&r.top>=0&&r.bottom<=innerHeight})()"))
    await p.click("[data-streak-remove='1.06']"); await p.click("[data-streak-remove=log]"); await p.select_option("#addStreak", "2.04")
    options = await p.locator("#addStreak option").all_inner_texts()
    check("streaks: a chosen one is not offered again", any("Logging" in o for o in options) and not any("Gaming" in o for o in options), str(options))
    # goals: work on weekdays, met on all of them, and no reading, met since the tenth day
    for activity, direction, minutes, schedule in (("1.03", "min", "30", "weekdays"), ("1.05", "max", "0", "daily")):
        await p.click("#addGoal"); await p.select_option("#goalType", "activity"); await p.select_option("#goalActivity", activity); await p.select_option("#goalDirection", direction)
        await p.fill("#goalMinutes", minutes); await p.select_option("#goalSchedule", schedule); await p.click("#goalForm [type=submit]"); await p.wait_for_timeout(200)
    await p.select_option("#addStreak", "goal:1.03:min:weekdays"); await p.select_option("#addStreak", "goal:1.05:max:daily")
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1800); await choice("breakdown")
    shown = ["Any productive activity", "Working", "Reading", "Learning", "Sport", "Discipline", "Gaming", "Work, at least 30 min", "Reading, at most 0 min"]
    check("streaks: the Dashboard shows the choice, also after a reload", sorted(await names()) == sorted(shown), str(await names()))
    values, _ = await on(end); due = [d for d in range(start, end) if (d + 3) % 7 < 5]   # the missed day is a Sunday
    check("streaks: a weekday goal is not broken by a weekend", values["Work, at least 30 min"][:2] == [len(due), len(due)], f"{values} {len(due)}")
    check("streaks: a goal counts the days it was met", values["Reading, at most 0 min"][:2] == [29, 29], str(values))
    await choice("goals"); await p.select_option("#addStreak", "log"); values, _ = await on(end)
    check("streaks: added back, its history is complete", values["Logging"] == before["Logging"], str(values))
    await choice("goals")
    for _ in range(10): await p.click("[data-streak-remove] >> nth=0")
    check("streaks: all can be removed", "No streaks chosen" in await p.inner_text("#goalStreaks")); await choice("breakdown")
    check("streaks: the card then says so", "No streaks chosen" in await p.inner_text("#pgStreaks"))
    await choice("goals"); await p.select_option("#addStreak", "log"); await p.select_option("#addStreak", "goal:1.03:min:weekdays")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the choice of streaks fits", await p.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth")); await choice("breakdown")
    wide = await p.evaluate("Math.max(document.documentElement.scrollWidth-document.documentElement.clientWidth,...[...document.querySelectorAll('#pgStreaks .pg-streak *')].map(n=>n.getBoundingClientRect().right-document.querySelector('#pgStreaks').getBoundingClientRect().right))")
    check("phone: streaks fit the screen", wide <= 1, f"{wide}px too wide")
    check("no page errors (streaks)", not errors, "; ".join(errors))

async def test_time_streaks(browser):
    """Streaks the time log proves: awake by a time, asleep by a time, an activity before, after, at least and at most."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "early@example.com"); await go_to(p, "#goals")
    # A = Mindset, B = Learning, D = Sport, J = Gaming, N = Sleep. i days ago, for 20 days: up at 06:00, but at 07:00 nine days ago.
    # Sport from 06:00 to 07:00, asleep from 22:30, gaming from 20:00 to 21:00 and four days ago until 22:30.
    # Today is logged until 10:00 only.
    await fill_days(p, """(i,day)=>{if(i>20)return null;const late=i===9,day0=(late?'N'.repeat(14):'N'.repeat(12)+'DD')+'B'.repeat(26)+(i===4?'JJJJJ':'JJBBB')+'NNN';
      return i?day0:day0.slice(0,20)+'-'.repeat(28)}""")
    await go_to(p, "#goals")
    rows = lambda: p.evaluate("Object.fromEntries([...document.querySelectorAll('.streak-choice tbody tr')].map(r=>[r.querySelector('th').textContent.replace(/^\\S+ /,''),[...r.querySelectorAll('td')].slice(0,2).map(c=>parseInt(c.textContent))]))")
    ready = await p.locator("#addStreak optgroup >> nth=0").locator("option").all_inner_texts()
    check("time streaks: an early riser is one tap away", "Early riser, up by 06:00" in ready[0] and "Set your own" in ready[-1], str(ready))
    await p.select_option("#addStreak", "time:wake:daily:360"); found = await rows()
    check("time streaks: today counts as soon as the log shows it, and one late morning does not end the streak", found["Early riser, up by 06:00"] == [20, 20], str(found))
    async def own(kind, minutes, activity=None, schedule="daily"):
        await p.select_option("#addStreak", "own"); await p.select_option("[data-rule=kind]", kind)
        if activity: await p.select_option("[data-rule=activity]", activity)
        await p.select_option("[data-rule=minutes]", str(minutes)); await p.select_option("[data-rule=schedule]", schedule)
        proof = await p.inner_text("#streakProof"); await p.click("#streakRule [type=submit]"); await p.wait_for_timeout(150); return proof
    proof = await own("wake", 420); found = await rows()
    check("time streaks: the form says what the log proves before it is added", "on 21 of the last 30 days. Best streak: 21." in proof and found["Early riser, up by 07:00"] == [21, 21], proof + str(found))
    await own("bed", 1350); await own("bed", 1320); await own("before", 420, "1.04"); await own("after", 1320, "2.04"); await own("min", 60, "1.04"); await own("max", 60, "2.04"); found = await rows()
    check("time streaks: asleep by a time is read from the night", found["Asleep by 22:30"][1] in (20, 21) and found["Asleep by 22:00"][1] == 0, str(found))
    check("time streaks: an activity before a time", found["Sport before 07:00"] == [20, 20], str(found))
    check("time streaks: none after a time waits for the whole evening", found["Gaming, none after 22:00"] == [19, 19], str(found))
    check("time streaks: at least and at most", found["Sport, at least 60 min"] == [20, 20] and found["Gaming, at most 60 min"] == [19, 19], str(found))
    await own("wake", 360, schedule="weekdays"); found = await rows()
    # Only weekdays count, so a late morning on a weekend does not end this streak.
    today = datetime.date.today(); workdays = lambda a, b: sum((today - datetime.timedelta(days=i)).weekday() < 5 for i in range(a, b + 1))
    weekdays = [workdays(0, 20) - workdays(9, 9)] * 2   # seven workdays before the late one, so that it is saved
    check("time streaks: weekdays only", found["Early riser, up by 06:00 · Weekdays"] == weekdays, str(found))
    await p.select_option("#addStreak", "own"); check("time streaks: the same one is not added twice", "already" in await p.inner_text("#streakProof") and await p.locator("#streakRule [type=submit]").is_disabled())
    await p.click("[data-rule-cancel]"); check("time streaks: Cancel closes the form", not await p.locator("#streakRule").count())
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1800); await go_to(p, "#breakdown")
    shown = await p.inner_text("#pgStreaks"); check("time streaks: the Dashboard shows them, also after a reload", "Early riser, up by 06:00" in shown and "Gaming, none after 22:00" in shown, shown)
    await go_to(p, "#goals"); await p.set_viewport_size({"width": 390, "height": 844}); await p.select_option("#addStreak", "own"); await p.select_option("[data-rule=kind]", "after")
    check("phone: a streak of one's own fits", await p.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth"))
    check("no page errors (time streaks)", not errors, "; ".join(errors))

async def test_when_then(browser):
    """A plan tied to a moment of the day, and the question whether it happened."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "plan@example.com")
    await fill_days(p, "i=>i&&i<20?'N'.repeat(16)+'C'.repeat(12)+'J'.repeat(20):null")
    await go_to(p, "#breakdown"); check("plan: nothing is asked without a plan", not await p.locator(".plan-row").count())
    await go_to(p, "#goals"); await p.fill("#planWhen", "<b>coffee</b> is ready"); await p.fill("#planAct", "Read"); await p.click("#planForm [type=submit]")
    check("plan: is saved", "Saved" in await p.inner_text("#planStatus"))
    await go_to(p, "#breakdown"); row = p.locator("#pgToday .plan-row"); text = await row.inner_text()
    check("plan: the Dashboard shows it as it was written", "<b>coffee</b> is ready → Read" in text and "Kept" not in text, text)
    await row.locator("button >> nth=0").click(); text = await row.inner_text()
    check("plan: one tap answers", "Kept on 1 of 1 days" in text and await row.locator("button >> nth=0").get_attribute("aria-pressed") == "true", text)
    await check_in(p); box = p.locator("#checkinDialog .plan-row")
    check("plan: Daily input has the same answer", await box.locator("button >> nth=0").get_attribute("aria-pressed") == "true")
    await box.locator("button >> nth=0").click(); check("plan: the same tap takes it back", "Kept" not in await box.inner_text()); await p.click("#closeCheckin")
    # Three days without it: another moment is suggested. Days before the plan are not asked about.
    await p.wait_for_timeout(900)
    await fill_days(p, """(()=>{const f=i=>i&&i<20?'N'.repeat(16)+'C'.repeat(12)+'J'.repeat(20):null;f.state=t=>({progress:{planned:{when:'I am home',act:'Run',since:t-4},plannedDays:{[t-1]:0,[t-2]:0,[t-3]:0,[t-4]:1,[t-5]:1,x:1}}});return f})()""")
    text = await row.inner_text(); check("plan: after three days without it, another moment is suggested", "Kept on 1 of 4 days" in text and "Try another moment" in text, text)
    await pick_day(p, "#progressBack"); await p.evaluate("d=>{const n=document.getElementById('progressDay');n.value=d;n.dispatchEvent(new Event('change',{bubbles:true}))}", (datetime.date.today() - datetime.timedelta(days=6)).isoformat())
    check("plan: no question about the days before it", not await row.count())
    await p.set_viewport_size({"width": 390, "height": 844}); await go_to(p, "#goals")
    check("phone: the plan fits", await p.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth"))
    await p.click("#dropPlan"); await go_to(p, "#breakdown"); await p.click("#progressToday") if await p.is_visible("#progressToday") else None
    check("plan: can be removed", not await p.locator(".plan-row").count())
    check("no page errors (plan)", not errors, "; ".join(errors)); await p.close()
async def test_closest_medal(browser):
    """The Dashboard names the medal that is nearly earned."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "medal@example.com")
    await go_to(p, "#breakdown"); check("closest medal: none in a new account", not await p.locator(".closest-medal").count())
    await fill_days(p, "i=>i&&i<30?'N'.repeat(16)+'C'.repeat(12)+'D'+'J'.repeat(19):null"); await go_to(p, "#breakdown")
    text = await p.inner_text(".closest-medal"); check("closest medal: its name, what it is for and what is left", "Closest medal:" in text and re.search(r"\d (h|days?|weeks?|nights?) left", text), text)
    name = (await p.locator(".closest-medal b span").all_inner_texts())[-1]
    await p.click("#progressTabs [data-tab=achievements]"); await p.wait_for_timeout(300)
    parts = await p.evaluate("[...document.querySelectorAll('#progressContent .pg-tiles article')].map(n=>[n.querySelector('h3').textContent,parseFloat(n.querySelector('.pg-bar i').style.width),n.textContent])")
    mine = next(part for n, part, _ in parts if n == name); rest = max([part for n, part, words in parts if part < 100 and "avg" not in words and "This week" not in words] or [0])
    check("closest medal: Achievements has none of all time that is closer", mine >= rest - .01 and 50 <= mine < 100, f"{name} {mine} {rest}")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.click("#progressTabs [data-tab=overview]")
    check("phone: the closest medal fits", await p.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth"))
    await go_to(p, "#profile"); await p.evaluate("document.getElementById('showGame').click()"); await go_to(p, "#breakdown")
    check("closest medal: none without the game", not await p.locator(".closest-medal").count())
    check("no page errors (closest medal)", not errors, "; ".join(errors)); await p.close()
async def test_own_reward(browser):
    """A reward the person promises themselves for a streak."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "reward@example.com")
    days = "i=>i===0?'N'.repeat(14)+'BB'+'-'.repeat(32):i<9?'N'.repeat(16)+'BB'+'J'.repeat(30):null"
    await fill_days(p, days); await go_to(p, "#goals"); await p.fill("#rewardText", "<i>Dinner</i>"); await p.select_option("#rewardStreak", "1.02")
    lengths = await p.locator("#rewardDays option").all_inner_texts(); check("reward: only a length that is still ahead", lengths[0] == "14 days", str(lengths))
    await p.click("#rewardForm [type=submit]"); await go_to(p, "#breakdown"); text = await p.inner_text(".my-reward")
    check("reward: the Dashboard counts down to it", all(t in text for t in ("<i>Dinner</i>", "Learning", "9 of 14 days", "5 days left")), text)
    await p.wait_for_timeout(900)
    state = lambda got, run: "(()=>{const f=i=>i===0?'N'.repeat(14)+'BB'+'-'.repeat(32):i<%d?'N'.repeat(16)+'BB'+'J'.repeat(30):null;f.state=t=>({progress:{reward:{text:'Dinner',streak:'1.02',days:14,got:%s}}});return f})()" % (run, got)
    await fill_days(p, state("null", 14)); await go_to(p, "#breakdown"); text = await p.inner_text(".my-reward")
    check("reward: earned at the full number of days", "You earned it" in text and "Next reward" in text, text)
    await fill_days(p, state("t-3", 1)); await go_to(p, "#breakdown"); check("reward: stays earned when the streak ends", "You earned it" in await p.inner_text(".my-reward"))
    await p.set_viewport_size({"width": 390, "height": 844}); await go_to(p, "#goals")
    check("reward: an earned one makes room for the next", await p.input_value("#rewardText") == "")
    check("phone: the reward fits", await p.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth"))
    await p.click("#dropReward"); await go_to(p, "#breakdown"); check("reward: can be removed", not await p.locator(".my-reward").count())
    check("no page errors (reward)", not errors, "; ".join(errors)); await p.close()
async def test_saved_streak(browser):
    """A missed day after a long streak: today decides, the Dashboard says so, and doing it is celebrated."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "saved@example.com")
    # B = Learning. Ten days of it until the day before yesterday, and yesterday without.
    await fill_days(p, "i=>i===0?'N'.repeat(14)+'-'.repeat(34):i===1?'N'.repeat(16)+'J'.repeat(32):i<12?'N'.repeat(16)+'BB'+'J'.repeat(30):null")
    await go_to(p, "#breakdown"); text = await p.inner_text(".streak-rescue")
    check("saved streak: the Dashboard names the streak that today can save", "Learning" in text and "(10 days)" in text and "Logging" not in text, text)
    await go_to(p, "#entry"); today = (datetime.date.today() - datetime.date(1970, 1, 1)).days
    await p.evaluate("""t=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k));s.slots[t]='N'.repeat(14)+'BB'+'-'.repeat(32);s.savedAt=Date.now()+9000;localStorage.setItem(k,JSON.stringify(s))}""", today)
    await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#breakdown")
    line = await p.evaluate("[...document.querySelectorAll('#pgStreaks .pg-streak')].find(n=>/Learning/.test(n.textContent)).querySelector('strong').textContent")
    check("saved streak: done today, it goes on", line.startswith("11 ") and not await p.locator(".streak-rescue").count(), line)
    check("saved streak: Goals says the rule", "survives one missed day" in await p.evaluate("(location.hash='#goals',new Promise(r=>setTimeout(()=>r(document.getElementById('goalStreaks').textContent),500)))"))
    check("no page errors (saved streak)", not errors, "; ".join(errors)); await p.close()

async def test_week_columns(browser):
    """Dashboard: week over week as clustered columns, one column per week."""
    errors = []; p = await new_page(browser, errors)
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))
    letter = {a["code"]: chr(65 + i) for i, a in enumerate(activities)}; codes = [chr(65 + i) for i in range(len(activities))]
    monday = (datetime.date(2024, 1, 1) - datetime.date(1970, 1, 1)).days
    # Work of 2, 4, 6 and 8 h a day in four weeks. The third week misses its Sunday, on which the fourth has no work.
    slots = {}
    for week in range(4):
        for d in range(7):
            if (week, d) != (2, 6): slots[str(monday + 7 * week + d)] = (letter["1.03"] * (0 if (week, d) == (3, 6) else 4 * (week + 1))).ljust(48, letter["3.01"])
    ledger = json.dumps({"activities": activities, "days": [[int(d), 1] + [s.count(c) for c in codes] for d, s in slots.items()], "slots": slots})
    (TMP / "weeks.html").write_text(f'<!doctype html><script type="application/json" id="portableLedger">{{"savedAt":0}}</script><script type="application/json" id="focusWorkbookData">{{}}</script><script type="application/json" id="ledgerData">{ledger}</script>')
    await sign_up(p, "weeks@example.com"); await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "weeks.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(300)
    work = p.locator(".pg-cluster").filter(has_text="Work / Creation"); text = await work.inner_text()
    check("weeks: every week has its column, on the same weekdays", (await work.locator(".pg-week-columns span").all_inner_texts()) == ["2.0", "4.0", "6.0", "8.0"] and "+33.3%" in text, text)
    names = await p.locator(".pg-cluster b").all_inner_texts(); tops = await p.locator(".pg-cluster").evaluate_all("ns=>new Set(ns.map(n=>Math.round(n.getBoundingClientRect().top))).size")
    check("weeks: one row, the most time first, with gaming and screen time", tops == 1 and names[0] == "Sleep" and {"Gaming", "Screen time"} < set(names) and names[-1] == "Daily rating %" and len(names) == 10, str(names))
    heights = await work.evaluate("n=>[...n.querySelectorAll('i')].map(i=>i.getBoundingClientRect().height)")
    check("weeks: the columns are in proportion", all(abs(h / heights[0] - i - 1) < .03 for i, h in enumerate(heights)), str(heights))
    check("weeks: the legend names the weeks", (await p.locator(".pg-week-key span").all_inner_texts())[-1].startswith("22") and await p.locator(".pg-week-key span").count() == 4)
    check("weeks: the Dashboard has only the graph", not await p.locator("#pgWeekly :is(p,table,details,h3,a)").count())
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(400)
    check("weeks: Insights shows the graph first, and the rest is closed", await p.locator("#weekDetail .pg-week-columns").count() == 10 and await p.is_visible("#weekDetail .pg-clusters") and not await p.is_visible("#weekDetail table") and not await p.is_visible("#weekDetail .week-pictures"))
    colours = await p.evaluate("[...document.querySelectorAll('#weekDetail .pg-week-columns i')].map(n=>getComputedStyle(n).backgroundColor)")
    check("weeks: the columns in Insights have their colours", "rgba(0, 0, 0, 0)" not in colours and len(set(colours)) == 4, str(set(colours)))
    await p.click("#weekDetail summary"); detail = await p.inner_text("#weekDetail")
    check("weeks: Insights has the same numbers and the words", "6.0 h\t8.0 h\t+2.0 h (+33.3%)" in detail and "Best day" in detail and "Next 7 days" in detail, detail)
    # The periods end on the latest complete day, also in the middle of a week: Thursday 25 January is added here.
    slots[str(monday + 24)] = slots.pop(str(monday + 27)); [slots.pop(str(monday + d)) for d in (25, 26)]
    ledger = json.dumps({"activities": activities, "days": [[int(d), 1] + [s.count(c) for c in codes] for d, s in slots.items()], "slots": slots})
    (TMP / "weeks.html").write_text(f'<!doctype html><script type="application/json" id="portableLedger">{{"savedAt":0}}</script><script type="application/json" id="focusWorkbookData">{{}}</script><script type="application/json" id="ledgerData">{ledger}</script>')
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300); await p.set_input_files("#importFile", str(TMP / "weeks.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400); await p.evaluate("document.getElementById('progressLatest').click()"); await p.wait_for_timeout(300)
    keys = [t.replace("\u2009", "").replace(" ", "") for t in await p.locator(".pg-week-key span").all_inner_texts()]
    check("weeks: the last seven days end on the latest complete day", keys == ["29Dec2023–4Jan2024", "5–11Jan", "12–18Jan", "19–25Jan"], str(keys))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(200)
    check("phone: week columns fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.pg-week-columns')].every(n=>n.scrollWidth<=n.clientWidth)"))
    check("no page errors (weeks)", not errors, str(errors)); await p.close()

async def test_insight_colours(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "colours@example.com")
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(1200)
    tiles = await p.evaluate("""[...document.querySelectorAll('.exec-tile')].map(n=>{const box=q=>n.querySelector(q).getBoundingClientRect(),track=box('.goal-track'),mark=box('.goal-plot>i'),small=box('.goal-bar small'),rows=[...n.querySelectorAll('.goal-track>span')].map(x=>x.getBoundingClientRect().width);
      return {status:n.classList[1],words:n.title,text:n.innerText,rows,names:[...n.querySelectorAll('.goal-name')].map(x=>x.textContent).join(),past:box('.goal-track>span').right-(mark.left+mark.right)/2,
        inside:mark.right<=track.right&&small.left>=track.left-1&&small.right<=track.right+1,colour:getComputedStyle(n).borderLeftColor}})""")
    def agrees(t):
        now, target, before = [float(x) for x in re.findall(r"(?:: |at most |at least )([\d.,]+)", t["words"])][:3]
        lower = "at most" in t["words"]; met = t["past"] <= .5 if lower else t["past"] >= -.5
        longer = t["rows"][0] - t["rows"][1]
        # "Improved" must be visible: another number than before, and a longer bar, or a shorter one where less is better
        if t["status"] == "up": return (now < before and longer < 0) if lower else (now > before and longer > 0)
        return (met or now == target) == (t["status"] == "met")
    wrong = [t for t in tiles if not agrees(t)]
    check("insights: improved, on target and short are told apart, and the bars agree", len(tiles) == 8 and not wrong, str(wrong or tiles))
    check("insights: a KPI shows now, before and the target", all(t["inside"] and t["names"] == "Now,Before" and ("Limit " if "at most" in t["words"] else "Goal ") in t["text"] and "All data" not in t["text"] for t in tiles), str(tiles))
    # One goal everywhere: change them in Goals, and every page shows those numbers.
    await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(400)
    for field, value in {"#starWork": "33", "#starChallenge0": "41", "#starChallenge1": "57.5", "#starChallenge3": "6.5", "#starLimit-screen": "12.5", "#starLimit-gaming": "4.5", "#starLimit-late": "3", "#starLimit-short": "2"}.items(): await p.fill(field, value)
    await p.click("#starForm [type=submit]"); await p.wait_for_timeout(300)
    check("goals: goals and limits save", "Saved" in await p.inner_text("#starStatus"), await p.inner_text("#starStatus"))
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(900)
    marks = await p.evaluate("[...document.querySelectorAll('.exec-tile')].map(n=>n.querySelector('.exec-tile-label').textContent+' '+n.querySelector('.goal-plot small').textContent)")
    check("one goal: Insights shows the goals from Goals", marks == ["Productivity Goal 41.0 h/wk", "Work / Creation Goal 33.0 h/wk", "Sleep Goal 57.5 h/wk", "Sport Goal 6.5 h/wk", "Screens + gaming Limit 12.5 h/wk", "Gaming Limit 4.5 h/wk", "Screens after 23:00 Limit 3.0 days/wk", "Nights under 8.2 h Limit 2.0 days/wk"], str(marks))
    matrix = await p.inner_text("#execMatrix")
    check("one goal: the matrix has the same ones", all(t in matrix for t in ("goal 33.0 h/wk", "goal 57.5 h/wk", "goal 6.5 h/wk", "limit 12.5 h/wk")), matrix)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(500); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(200)
    star, week = await p.text_content("#pgRadar"), await p.inner_text("#pgWeek")
    check("one goal: the star graph and the challenges have the same ones", all(f"Goal {n} h a week" in star and (n == "33.0" or f"of {n} h" in week) for n in ("33.0", "41.0", "57.5", "6.5")), star + week)
    await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(300); await p.uncheck("#challenge3"); await p.click("#challengeForm [type=submit]")
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(900)
    check("one goal: without a goal, Insights invents none", await p.evaluate("[...document.querySelectorAll('.exec-tile')].filter(n=>/^Sport/.test(n.innerText)).every(n=>!/Goal \\d/.test(n.innerText))") and "Sport" not in await p.inner_text("#execMatrix"))
    colours = {"up": "rgb(160, 43, 212)", "met": "rgb(31, 154, 85)", "short": "rgb(217, 43, 43)"}
    check("insights: purple, green and red", all(t["colour"] == colours[t["status"]] for t in tiles) and len({t["status"] for t in tiles}) > 1, str(tiles))
    rest = await p.evaluate("""[...document.querySelectorAll('.exec-bar span,.exec-cell')].map(n=>{const s=getComputedStyle(n);return s.backgroundColor+s.borderLeftColor}).join()""")
    check("insights: only KPI and KRI tiles use those colours", not any(c in rest for c in colours.values()), rest[:300])
    check("no page errors (insights)", not errors, "; ".join(errors))

async def test_catalogue_and_layout(browser):
    errors = []; p = await new_page(browser, errors)
    await p.goto(BASE)
    legacy_state = {"savedAt": 1, "groupColours": {"productive": "#00d624"}, "groupNames": {"productive": "Productive Work"}, "extraCategories": ["Unproductive Leisure"], "slots": {}}
    ids = ["catalogue", "insights", "overview", "breakdown", "weekdayRatings", "ratings", "connections", "focus", "goals", "entry", "profile"]
    legacy_layout = {"theme": "dark", "density": "comfortable", "sections": [{"id": i, "label": "", "show": True, "width": "full"} for i in ids]}
    await p.evaluate(f"localStorage.setItem('time-ledger-state-v2',{json.dumps(json.dumps(legacy_state))});localStorage.setItem('time-ledger-layout-v1',{json.dumps(json.dumps(legacy_layout))})")
    await p.click("#tabSignup"); await p.fill("#emailInput", "bob@example.com"); await p.fill("#passwordInput", "bob-pass-1234"); await p.click("#submitBtn"); await p.wait_for_timeout(2500)
    await p.evaluate("location.hash='#catalogue'"); await p.wait_for_timeout(500)
    text = await p.inner_text("#catalogueView")
    check("old category names and categories carry over", "Productive Work" in text and "Unproductive Leisure" in text)
    nav = await p.evaluate("[...document.querySelectorAll('#layoutNav a')].map(a=>a.dataset.page)")
    check("menu follows the saved order", nav[:4] == ["insights", "ratings", "focus", "breakdown"] and nav[-3:] == ["profile", "catalogue", "connections"], str(nav))
    check("saved theme is applied", await p.evaluate("document.body.dataset.theme") == "dark")
    await p.evaluate("""(()=>{const i=document.querySelector('#catalogueView input[type=color]');i.value='#123456';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));})()""")
    await p.wait_for_timeout(3500)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(2000); await p.evaluate("location.hash='#catalogue'"); await p.wait_for_timeout(500)
    check("colour change comes back from the account", await p.evaluate("document.querySelector('#catalogueView input[type=color]').value") == "#123456")
    nav = await p.evaluate("[...document.querySelectorAll('#layoutNav a')].map(a=>a.dataset.page)")
    check("layout comes back from the account", nav[:4] == ["insights", "ratings", "focus", "breakdown"] and nav[-3:] == ["profile", "catalogue", "connections"], str(nav))
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    order = await p.evaluate(DASHBOARD)
    check("older layout: grouped cards keep their place as separate sections", order[6:] == ["dailyRatingsCard", "disciplineCard", "ratingTrendCard", "weekdayRatings"], str(order))
    check("no page errors (catalogue/layout)", not errors, "; ".join(errors))

async def test_progress(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "progress@example.com")
    async def tab(name): await p.click(f"#progressTabs [data-tab={name}]"); await p.wait_for_timeout(200)
    async def go(view): await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(400)
    await go("breakdown")
    check("dates: only the calendar button shows at first", await p.is_visible("#openDates") and not await p.is_visible("#progressDates") and await p.inner_text("#shownDay") == "")
    await p.click("#openDates"); check("dates: a click opens the controls", await p.is_visible("#progressBack") and await p.is_visible("#progressDay") and await p.is_visible("#progressToday") and await p.is_visible("#progressLatest"))
    await p.click("#openDates"); check("dates: another click closes them", not await p.is_visible("#progressDates"))
    check("progress: new account starts at level 1", "Level 1" in await p.inner_text("#pgProfile") and "0 of 100 XP" in await check_in(p)); await p.click("#closeCheckin")
    for name in ["achievements", "year", "overview"]: await tab(name)
    check("progress: requirements are not on the Dashboard", not await p.locator("[data-tab=requirements]").count())
    await go("profile"); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)

    await go("breakdown"); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(200)
    focus = EXPECTED["focus"]
    total = SAMPLE_DAYS * 70 + sum(focus)
    check("progress: XP is 50 per full log plus 20 per review plus Focus", f"{total:,} XP" in await p.inner_text("#pgProfile"), await p.inner_text("#pgProfile"))
    await tab("achievements")
    check("progress: streak covers the sample", f"Best {SAMPLE_DAYS}" in await p.inner_text("#pgInputs"))
    await tab("overview")
    await check_in(p); await p.click("#pgCheckin [data-act=goals]"); await p.click("#closeProgressDialog"); await p.click("#closeCheckin")
    check("progress: checking goals adds 10 XP", f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))
    await check_in(p); await p.click("#pgCheckin [data-act=goals]"); await p.click("#closeProgressDialog"); await p.click("#closeCheckin")
    check("progress: goals count once per day", f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))
    gains = [int(re.sub(r"\D", "", g)) for g in await p.locator("#pgProfile .pg-xp-key b").all_inner_texts()][:0:-1]
    names = [n.split(" +")[0] for n in await p.locator("#pgProfile .pg-xp-key>span").all_inner_texts()]
    check("recent XP: the labels follow the bar, oldest first", names[:4] == ["Earlier", "2024", "Last 30 days", "Last 7 days"] and len(names) == 5, str(names))
    check("recent XP: day, 7 days, 30 days and the year add up", gains == [80 + focus[-1], 7 * 70 + 10 + sum(focus[-7:]), min(SAMPLE_DAYS, 30) * 70 + 10 + sum(focus[-30:]), total + 10], str(gains))
    bar = await p.evaluate("""(()=>{const b=document.querySelector('.pg-xp').getBoundingClientRect(),parts=[...document.querySelectorAll('.pg-xp i')].map(i=>[i.className,i.getBoundingClientRect(),getComputedStyle(i).backgroundColor]);
      return {names:parts.map(x=>x[0]),widths:parts.map(x=>x[1].width),shades:new Set(parts.map(x=>x[2])).size,inside:parts.at(-1)[1].right<=b.right+1}})()""")
    check("recent XP: every label with XP has its part on the bar", len(bar["names"]) >= 4 and await p.locator("#pgProfile .pg-xp-key .pg-xp-earlier b").count() == 1, str(bar))
    own = [a - b for a, b in zip(gains, [0] + gains)][::-1]   # each period without the shorter ones in it
    check("recent XP: every part has its own shade", bar["names"][-1] == "pg-xp-day" and bar["shades"] == len(bar["names"]) and bar["inside"], str(bar))
    check("recent XP: the parts are as wide as their XP", all(abs(w / sum(bar["widths"]) - xp / (total + 10)) < .002 for w, xp in zip(bar["widths"][-4:], own)), f"{bar} {own}")
    await p.click("#pgProfile .pg-size"); await p.click("#pgProfile [data-act=xp]")
    check("recent XP: listed under How XP works", f"Last 7 days · +{gains[1]:,} XP" in await p.inner_text("#progressMessage"), await p.inner_text("#progressMessage"))
    await p.click("#closeProgressDialog")
    # Every calendar period that is filled from its first to its last day counts once.
    def completed(end):
        days = [datetime.date(1970, 1, 1) + datetime.timedelta(days=20000 + n) for n in range(end)]
        logged, total = set(days), [len(days), 0, 0, 0, 0, 0]
        for d in days:
            after = d + datetime.timedelta(days=1)
            starts = [d - datetime.timedelta(days=6) if d.weekday() == 6 else None]
            for span in (1, 3, 6, 12):
                starts.append(datetime.date(d.year, d.month - span + 1, 1) if after.day == 1 and d.month % span == 0 else None)
            for i, start in enumerate(starts, 1):
                total[i] += start is not None and start in logged
        return total
    await tab("achievements")
    totals = [int(x.replace(",", "")) for x in await p.locator("#pgInputs .pg-total b").all_inner_texts()]
    check("daily inputs: shows how many of each period are completed", totals == completed(SAMPLE_DAYS) and totals[1] > 1, str(totals))
    await tab("overview")
    await pick_day(p, "#progressBack"); await p.wait_for_timeout(200)
    check("progress: an earlier date shows the level at that point", f"{total - 70 - focus[-1]:,} XP" in await p.inner_text("#pgProfile"))
    await tab("achievements")
    check("daily inputs: an earlier date shows the totals at that point", int((await p.inner_text("#pgInputs .pg-total b >> nth=0")).replace(",", "")) == SAMPLE_DAYS - 1)
    await tab("overview")
    await check_in(p); await p.click("#pgCheckin [data-act=entry] >> nth=0"); await p.wait_for_timeout(400)
    day = await p.evaluate("document.getElementById('entryDate').value")
    check("progress: check-in opens that day in Data", "/app/entry" in p.url and day == (datetime.date(1970,1,1)+datetime.timedelta(days=20000+SAMPLE_DAYS-2)).isoformat(), day)

    # The sections sit on the Dashboard in this order, above the earlier ones.
    await go("breakdown")
    order = await p.evaluate("[...document.querySelectorAll('#dashboardSections>*')].filter(n=>n.offsetParent).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top||a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(n=>n.id)")
    check("dashboard: the character, key figures, streaks and goal balance come first", order[:4] == ["level", "today", "streaks", "goalBalance"] and "dailyRatingsCard" in order[5:], str(order))
    check("dashboard: opens at the top", await p.evaluate("scrollY") == 0)
    check("dashboard: Progress is no longer a separate page", await p.evaluate("![...document.querySelectorAll('#layoutNav a')].some(a=>a.textContent.trim()==='Progress')"))

    # Goals are one list: a goal added on the Goals page is what Progress measures.
    await go("goals"); await p.click("#addGoal"); await p.select_option("#goalType", "activity"); await p.select_option("#goalActivity", "1.05")
    await p.fill("#goalMinutes", "45"); await p.click("#goalForm [type=submit]")
    await p.uncheck("#challenge3"); await p.click("#challengeForm [type=submit]"); await p.fill("#starChallenge0", "24.5"); await p.click("#starForm [type=submit]")
    check("goals: weekly challenges save", "Saved" in await p.inner_text("#starStatus") and await p.locator("#starChallenge3").count() == 0)
    await go("breakdown"); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(200)
    radar, week = await p.text_content("#pgRadar"), await p.inner_text("#pgWeek")
    check("progress: uses the goals from the Goals page", "Reading" in radar and "Goal 5.3 h a week" in radar, radar[:200])
    check("goal balance: only the graph", await p.evaluate("[...document.querySelector('#pgRadar .pg-radar').children].map(n=>n.id||n.tagName).join()") == "svg")
    check("progress: uses the weekly challenges from the Goals page", "of 24.5 h" in week and "of 5.3 h" in week and "Sport" not in week, week)
    check("overall: daily rating is no challenge and no part of the graph", "Daily rating" not in week and "Daily rating" not in await p.text_content("#pgRadar svg"), week)
    score = await p.evaluate("Number(document.querySelector('#pgOverall .card-score strong').textContent)")
    recap = float(re.search(r"7-day average ([\d.]+)%", await p.inner_text("#dailyRatingsChartNoteBreakdown")).group(1))
    check("overall: the daily rating is in the character card, once", await p.evaluate("document.querySelectorAll('#dashboardView :is(.card-ratings,.pg-overall)').length===1&&!!document.querySelector('#pgProfile #pgOverall')"))
    # Without the character the plate also has the last day, 7 days and the best day.
    await go("profile"); await p.click("#showGame"); await go("breakdown"); stats = await p.evaluate("[...document.querySelectorAll('.pg-ovr-stats strong')].map(n=>Number(n.textContent))")
    check("overall: agrees with the seven-day average", stats[1] == round(recap) and 0 < score < 100 and stats[2] >= score, f"{score} {stats} {recap}")
    # The day after the sample is not logged, so the card falls back to the last rated day and names it.
    first = "document.querySelector('.pg-ovr-stats>*').textContent"
    check("dates: another day than today is named on the button", bool(await p.inner_text("#shownDay")))
    rated = await p.evaluate(first); await pick_day(p, "#progressNext"); await pick_day(p, "#progressNext"); await p.wait_for_timeout(200)
    fallback = await p.evaluate(first); last = datetime.date(1970, 1, 1) + datetime.timedelta(days=20000 + SAMPLE_DAYS - 1)
    check("overall: an incomplete day shows the rating of the last complete day", "This day" in rated and fallback == rated.replace("This day", f"{last.day} {last:%b}"), f"{rated} {fallback}")
    await go("profile"); await p.click("#showGame"); await go("breakdown")
    # The graph covers 14 days and the overall score 90, both ending on the shown day.
    last = datetime.date(1970, 1, 1) + datetime.timedelta(days=20000 + SAMPLE_DAYS - 1)
    async def after(days):
        await open_dates(p); await p.fill("#progressDay", (last + datetime.timedelta(days=days)).isoformat()); await p.dispatch_event("#progressDay", "change"); await p.wait_for_timeout(150)
        return (await p.inner_text("#pgQuality")).split(" days")[0], await p.get_attribute("#pgOverallScore", "title")
    check("goal balance: the graph covers 14 days", (await p.inner_text("#pgRadar")).split() == ["Goals"] + (await p.inner_text("#pgQuality")).split() + (await p.inner_text("#pgRadar .pg-radar")).split() and [(await after(n))[0] for n in (0, 13, 14)] == ["14 of 14", "1 of 14", "0 of 14"], str([await after(n) for n in (0, 13, 14)]))
    check("overall: covers 90 days", [(await after(n))[1] for n in (0, 89, 90)] == [f"90-day average · {min(SAMPLE_DAYS, 90)} complete", "90-day average · 1 complete", "No complete days in the last 90"], str([await after(n) for n in (0, 89, 90)]))
    await pick_day(p, "#progressLatest"); await p.wait_for_timeout(200)
    # Choices saved while the rating was a seventh challenge keep their values.
    await p.evaluate("(()=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)),r=s.progress.rules;r.hours.push(70);r.frequency.push(5);s.progress.enabled.push(true);s.savedAt=Date.now()+5000;window.ledgerCloud.queue(()=>JSON.stringify(s));return window.ledgerCloud.flush().then(()=>localStorage.removeItem(k))})()")
    await p.reload(); await p.wait_for_timeout(1800); await go("goals")
    check("challenge: older saved choices are kept", await p.input_value("#starChallenge0") == "24.5" and not await p.is_checked("#challenge3") and await p.locator("#challenge6").count() == 0)
    await go("breakdown"); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(200)
    check("character: the uniform is not chosen on the Dashboard", await p.locator("#pgProfile select").count() == 0)
    await go("profile"); await p.click("#characterUniform button >> nth=2"); await go("breakdown")
    await tab("achievements")
    check("progress: lists earned and open badges", await p.is_visible("#pgEarned article") and await p.is_visible("#pgRemaining article"))
    await tab("year")
    check("progress: year in review adds up to 100%", "100.0%" in await p.inner_text("#pgYear tfoot") and await p.is_visible("#pgRecords"))
    await p.wait_for_timeout(3500)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(2000); check("progress: reloading stays in the year in review", await p.is_visible("#pgYear")); await p.click("#progressTabs [data-tab=overview]"); await pick_day(p, "#progressLatest"); await p.wait_for_timeout(200)
    await go("profile"); uniform = await p.evaluate("[...document.querySelectorAll('#characterUniform button')].findIndex(b=>b.ariaPressed==='true')"); await go("breakdown")
    check("progress: choices come back from the account", uniform == 2 and "of 24.5 h" in await p.inner_text("#pgWeek") and f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))

    # Discipline points count as XP, next to the 20 XP for recording all three values.
    async def discipline(*values):
        await go("entry")
        for field, value in zip(["#focusMR", "#focusNR"], values): await p.fill(field, value)
        await p.click("#focusForm [type=submit]"); await go("breakdown")
        return await p.inner_text("#pgProfile")
    await pick_day(p, "#progressLatest"); await check_in(p); await p.click("#pgCheckin [data-act=entry] >> nth=0"); await p.wait_for_timeout(300)
    text = await discipline("40", "10.4")
    check("discipline: points add to the overall XP", f"{total + 10 + 20 + 50:,} XP" in text, text)
    text = await check_in(p); await p.click("#closeCheckin")
    check("discipline: the check-in shows the points", f"{50 + focus[-1]} points" in text, text)
    text = await discipline("40", "")
    check("discipline: points count before all three are recorded", f"{total + 10 + 40:,} XP" in text, text)
    text = await discipline("-300", "0")
    check("discipline: a negative day takes no XP away", f"{total + 10 + 20 - focus[-1]:,} XP" in text, text)

    # Completing a day shows one message, with the XP in it.
    await go("entry"); await p.click("#entryToday")
    await p.focus(".slot[data-slot='0']"); await p.keyboard.down("Shift")
    for _ in range(47): await p.keyboard.press("ArrowRight")
    await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(200)
    await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(400)
    check("progress: completing a day shows its XP", await p.is_visible("#loggingReward") and await p.inner_text("#loggingRewardXp") == "+70 XP" and await p.locator("#dayStage circle").count() == 48 and "undefined" not in await p.inner_html("#loggingReward") and "NaN" not in await p.inner_html("#loggingReward"), await p.inner_text("#loggingReward"))
    await p.click("#loggingReward a[data-page='level']"); await p.wait_for_timeout(400)
    check("progress: the message leads to Progress", await p.is_visible("#pgProfile") and not await p.is_visible("#loggingReward") and "70 of 100 XP" in await check_in(p)); await p.click("#closeCheckin")
    await p.set_viewport_size({"width": 390, "height": 844})
    for name in ["overview", "achievements", "year"]:
        await tab(name)
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"phone: progress {name} fits the screen", wide <= 1, f"{wide}px too wide")
    await p.set_viewport_size({"width": 1300, "height": 860})

    await p.evaluate("window.ledgerCloud.logout()"); await p.wait_for_timeout(1200)
    await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await p.wait_for_timeout(2500)
    await go("breakdown")
    check("requirements are not on the Dashboard, for the admin either", not await p.locator("[data-tab=requirements]").count())
    # A second dashboard stays open while the requirements change, then saves its own state.
    other = await p.context.new_page(); await other.goto(BASE + "app.html#breakdown"); await other.wait_for_timeout(2000)
    async def account():
        state = json.loads(await p.evaluate("JSON.parse(localStorage.getItem('fake:db'))['ledger/'+localStorage.getItem('fake:session')].state"))
        rules = state.pop("progress")["rules"]; state.pop("savedAt"); return rules, state
    async def save_challenges():
        await other.evaluate("location.hash='#goals'"); await other.wait_for_timeout(400)
        await other.evaluate("document.getElementById('challengeForm').requestSubmit()"); await other.wait_for_timeout(3200)
        await other.evaluate("location.hash='#breakdown'"); await other.wait_for_timeout(400)
    await save_challenges(); _, before = await account()
    await p.click("#adminLink"); await p.wait_for_timeout(1200)
    check("admin page opens on the accounts", await p.is_visible("#rows") and not await p.is_visible("#requirementsForm"))
    await p.click("#tabs [data-tab=requirements]"); await p.wait_for_timeout(300)
    check("admin page has the requirements", await p.is_visible("#requirementsForm") and not await p.is_visible("#rows"))
    send = "document.getElementById('requirementsForm').requestSubmit()"
    await p.fill("#xp-1", "0"); await p.evaluate(send); await p.wait_for_timeout(200)
    check("requirements: level steps must increase", "Increase XP" in await p.inner_text("#feedback"))
    await p.fill("#xp-1", "400"); await p.evaluate(send); await p.wait_for_timeout(500)
    check("requirements: saved", "Saved" in await p.inner_text("#feedback"))
    check("requirements: an open dashboard follows", "400 XP" in await other.inner_text("#pgProfile"))
    await save_challenges(); await other.close()
    await p.set_viewport_size({"width": 390, "height": 844})
    wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("phone: requirements fit the screen", wide <= 1, f"{wide}px too wide")
    await p.set_viewport_size({"width": 1300, "height": 860})
    await p.reload(); await p.wait_for_timeout(1200)
    check("requirements: come back after a reload", await p.input_value("#xp-1") == "400")
    await p.goto(BASE + "app.html#breakdown"); await p.wait_for_timeout(2000)
    check("requirements: the Dashboard uses them", "400 XP" in await p.inner_text("#pgProfile"))
    rules, after = await account()
    check("requirements: nothing else in the account changes", rules["xp"][1] == 400 and after == before)
    check("no page errors (progress)", not errors, "; ".join(errors))

async def test_saved_choices(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "choices@example.com")
    uid = await p.evaluate("window.ledgerCloud.uid")
    async def reload(): await p.reload(); await p.wait_for_timeout(1800)
    async def account(): return await p.evaluate(f"JSON.parse(localStorage.getItem('fake:db'))['ledger/{uid}']")
    async def forget_browser(): await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    async def colour(value):
        await p.evaluate("location.hash='#catalogue'"); await p.wait_for_timeout(300)
        await p.evaluate("v=>{const i=document.querySelector('#catalogueView input[type=color]');i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))}", value)
    async def seen():
        await p.evaluate("location.hash='#catalogue'"); await p.wait_for_timeout(300)
        value = await p.evaluate("[document.querySelector('#catalogueView input[type=color]').value,document.body.dataset.theme]")
        return value
    async def theme(value):
        await p.click("#openLayout"); await p.select_option("#layoutTheme", value); await p.click("#layoutDone")

    # Reload right after the change, before the delayed save has run.
    await theme("warm"); await colour("#112233"); await reload()
    check("choices: survive an immediate reload", await seen() == ["#112233", "warm"], str(await seen()))
    await p.wait_for_timeout(3000); await forget_browser(); await reload()
    check("choices: reach the account after an immediate reload", await seen() == ["#112233", "warm"], str(await seen()))

    # Saving fails (offline), the page is closed, and it opens again online.
    await p.evaluate("void (window.__ledgerFakeBackend.saveLedger=async()=>{throw Object.assign(new Error('offline'),{code:'unavailable'})})")
    await theme("slate"); await colour("#445566"); await p.wait_for_timeout(3000)
    check("choices: a failed save is shown", (await p.inner_text("#sidebarSync")).startswith("Not saved"))
    await reload()
    check("choices: survive a failed save", await seen() == ["#445566", "slate"], str(await seen()))
    await p.wait_for_timeout(3000); saved = await account()
    check("choices: a failed save is sent on the next visit", "#445566" in saved["state"] and json.loads(saved["layout"])["theme"] == "slate")

    # A change made on another device is newer than this browser's copy.
    await p.evaluate(f"(()=>{{const d=JSON.parse(localStorage.getItem('fake:db')),r=d['ledger/{uid}'],l=JSON.parse(r.layout);l.theme='dark';l.savedAt=Date.now()+1000;r.layout=JSON.stringify(l);localStorage.setItem('fake:db',JSON.stringify(d))}})()")
    await reload()
    check("choices: a newer change from another device wins", (await seen())[1] == "dark")

    # Order, width and visibility of dashboard sections.
    await p.click("#openLayout"); await p.uncheck("#layoutLocked")
    row = "#layoutItems [data-layout-id=goalBalance] "
    await p.focus(row + ".layout-grip"); await p.keyboard.press("ArrowUp")
    await p.select_option(row + "select", "half"); await p.uncheck("#layoutItems [data-layout-id=challenges] input[type=checkbox]"); await p.click("#layoutDone")
    await p.wait_for_timeout(500); await forget_browser(); await reload(); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400)
    ids = await p.evaluate("[...document.querySelectorAll('#dashboardSections>*')].map(n=>n.id).slice(1,4)")
    check("choices: section order comes back", ids == ["today", "goalBalance", "streaks"], str(ids))
    check("choices: section width and visibility come back", await p.evaluate("document.getElementById('goalBalance').dataset.width") == "half" and not await p.is_visible("#challenges"))

    # Importing older time data keeps the colours and layout; a backup carries them.
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    check("choices: importing time data keeps them", await seen() == ["#445566", "dark"] and await profile_days(p) == str(SAMPLE_DAYS), str(await seen()))
    backup = json.loads(await p.evaluate("window.ledgerCloud.backup('{}')"))
    check("choices: a backup includes the layout", json.loads(backup["layout"])["theme"] == "dark")
    check("no page errors (saved choices)", not errors, "; ".join(errors))

async def test_country_patch(browser):
    """The character wears the flag of a country on the arm: first that of the time zone, then the one chosen in Profile."""
    errors = []; p = await new_page(browser, errors, timezone_id="Europe/Ljubljana", locale="en-US"); asked = []; p.on("request", lambda r: asked.append(r.url.split("/")[-1]))
    await sign_up(p, "patch@example.com"); picture = lambda id: p.evaluate("id=>document.getElementById(id).toDataURL()", id)
    async def go(view): await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(1900)
    # How many pixels of the sleeve have about this colour.
    count = lambda rgb: p.evaluate("""([r,g,b])=>{const c=document.getElementById('profileCharacter'),k=c.width/720,d=c.getContext('2d').getImageData(520*k,330*k,130*k,130*k).data;let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-r)+Math.abs(d[i+1]-g)+Math.abs(d[i+2]-b)<110)n++;return n}""", rgb)
    await go("profile"); check("patch: starts with the country of the time zone", await p.input_value("#characterCountry") == "SI" and await count([225, 28, 36]) > 40, await p.input_value("#characterCountry"))
    names = await p.locator("#characterCountry option").all_inner_texts(); check("patch: every country has a name, in order", len(names) == 244 and names[0] == "No patch" and "Slovenia" in names and not any(re.fullmatch("[A-Z]{2}", n) for n in names), str(names[:4]))
    slovenia = await picture("profileCharacter"); await p.select_option("#characterCountry", "UA"); await p.wait_for_timeout(300)
    check("patch: another country shows at once", await count([225, 28, 36]) == 0 and await picture("profileCharacter") != slovenia)
    ukraine = await picture("profileCharacter"); await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1800); await go("profile")
    check("patch: the choice comes back from the account", await p.input_value("#characterCountry") == "UA" and await picture("profileCharacter") == ukraine)
    await p.select_option("#characterCountry", ""); await p.wait_for_timeout(300); bare = await picture("profileCharacter"); check("patch: can be taken off", bare != ukraine)
    await p.wait_for_timeout(3000); asked.clear(); await p.reload(); await p.wait_for_timeout(1800); await go("profile")
    check("patch: stays off, and then the flags are not loaded", await p.input_value("#characterCountry") == "" and await picture("profileCharacter") == bare and "flags.webp" not in asked, str(asked[-5:]))
    sizes = await p.evaluate("['SI','GB','US','DE','FR','BE','CH','NP','QA'].map(code=>{const [w,h]=figures.flagSize(code);return w/h})")
    check("patch: flags keep their real proportions", all(abs(a / b - 1) < .02 for a, b in zip(sizes, (2, 2, 1.9, 5 / 3, 1.5, 15 / 13, 1, .82, 28 / 11))) and await p.evaluate("figures.countries.every(code=>{const [w,h]=figures.flagSize(code);return w<=96&&h<=72&&(w===96||h===72)})"), str(sizes))
    check("patch: all flags fit in one small file", (ROOT / "pictures/flags.webp").stat().st_size < 120_000)
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300); check("phone: the choice of country fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (patch)", not errors, "; ".join(errors))

async def test_character(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "character@example.com")
    pressed = lambda: p.evaluate("[...document.querySelectorAll('#characterSex [aria-pressed=true]')].map(n=>n.textContent).join()")
    async def go(view): await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(2200)
    picture = lambda id: p.evaluate("id=>document.getElementById(id).toDataURL()", id)
    await go("breakdown"); dashboard = await picture("pgExplorer")
    await go("profile"); male = await picture("profileCharacter")
    check("character: starts with the look everyone had before", await pressed() == "Male")
    await p.click("#characterSex button:text-is('Female')"); await p.wait_for_timeout(200)
    check("character: the picture in Profile changes at once", await pressed() == "Female" and await picture("profileCharacter") != male)
    await go("breakdown")
    check("character: the Dashboard shows the same choice", await picture("pgExplorer") != dashboard)
    await p.wait_for_timeout(3000)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(1800); await go("profile")
    check("character: the choice comes back from the account", await pressed() == "Female")
    await p.click("#characterSex button:text-is('Male')"); await p.wait_for_timeout(200)
    check("character: switching back restores the first look", await picture("profileCharacter") == male)
    pictures = {}
    for tone in await p.locator("#characterTone button").all():
        await tone.click(); await p.wait_for_timeout(150); pictures[await tone.get_attribute("aria-label")] = await picture("profileCharacter")
    check("character: six skin tones, each with its own picture", list(pictures) == ["Light", "Medium", "Light, black hair", "Tan", "Brown", "Deep"] and len(set(pictures.values())) == 6 and pictures["Medium"] == male, str(list(pictures)))
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1800); await go("profile")
    check("character: the skin tone comes back", await p.get_attribute("#characterTone [aria-pressed=true]", "aria-label") == "Deep" and await picture("profileCharacter") == pictures["Deep"])
    # Hair: follows the sex and the skin tone until one is chosen, then stays.
    hair = lambda: p.evaluate("[...document.querySelectorAll('#characterHair [aria-pressed=true]')].map(n=>n.textContent).join()")
    before = await hair(); await p.click("#characterTone button >> nth=1"); usual = await hair(); await p.click("#characterSex button:text-is('Female')")
    check("hair: without a choice it follows sex and skin tone", [before, usual, await hair()] == ["Curls", "Short", "Shoulder length"], f"{before} {usual} {await hair()}")
    pictures = {}
    for style in await p.locator("#characterHair button").all():
        await style.click(); await p.wait_for_timeout(150); pictures[await style.inner_text()] = await picture("profileCharacter")
    check("hair: every style has its own picture", len(pictures) == 12 and len(set(pictures.values())) == 12, str(list(pictures)))
    await p.click("#characterHair button:text-is('Ponytail')"); await p.click("#characterSex button:text-is('Male')")
    check("hair: a chosen style stays with another sex", await hair() == "Ponytail")
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1800); await go("profile")
    check("hair: the choice comes back from the account", await hair() == "Ponytail")
    before = await picture("profileCharacter"); await p.click("#characterUniform button:text-is('Forest')"); await p.wait_for_timeout(200)
    check("uniform: chosen from a list in Profile", await p.locator("#characterUniform button").count() == 6 and await picture("profileCharacter") != before)
    small = await p.evaluate("[...document.querySelectorAll('.character-list canvas')].map(c=>c.toDataURL())")
    check("lists: every hairstyle and uniform has its own small picture", len(small) == 18 and len(set(small)) == 18)
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the character card fits the screen", await p.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    check("no page errors (character)", not errors, "; ".join(errors))

async def test_dashboard_lock(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "lock@example.com"); await p.set_viewport_size({"width": 1400, "height": 900})
    order = lambda: p.evaluate(DASHBOARD)
    async def drag(source, target, side=None, steps=8):
        """Drags a card by its empty left edge onto the start or end of another card."""
        await p.evaluate("s=>document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'})", source)
        a = await p.locator(source).bounding_box(); await p.mouse.move(a["x"] + 8, a["y"] + a["height"] / 2); await p.mouse.down()
        b = await p.locator(target).bounding_box()
        x, y = (b["x"] + 12, b["y"] + b["height"] / 2) if side == "left" else (b["x"] + b["width"] - 12, b["y"] + b["height"] / 2) if side == "right" else (b["x"] + 60, b["y"] + 12)
        await p.mouse.move(x, y, steps=steps); await p.mouse.up(); await p.wait_for_timeout(200)
    start = await order()
    check("lock: stands next to the data date, closed", await p.evaluate("document.getElementById('layoutLock').previousElementSibling.id") == "sourceChip" and await p.get_attribute("#layoutLock", "aria-pressed") == "true")
    check("lock: 10 sections, no handles while locked", len(start) == 10 and await p.locator(".dashboard-grip:visible").count() == 0, str(start))
    await drag("#ratingTrendCard", "#weekdayRatings", "right")
    check("lock: a locked card stays in place", await order() == start)
    await p.click("#layoutLock")
    check("unlocked: every section has a handle", await p.locator(".dashboard-grip:visible").count() == 10)
    await drag("#ratingTrendCard", "#weekdayRatings", "right"); now = await order()
    check("unlocked: a card drags past its neighbour", now.index("ratingTrendCard") == now.index("weekdayRatings") + 1, str(now))
    await drag("#ratingTrendCard", "#weekdayRatings", "left")
    check("unlocked: and back again", await order() == start, str(await order()))
    stuck = []
    for i, name in enumerate(start):
        key = "ArrowUp" if i else "ArrowDown"
        before = await order(); await p.focus(f"#{name}>.dashboard-grip"); await p.keyboard.press(key)
        moved = await order(); await p.keyboard.press("ArrowDown" if i else "ArrowUp")
        if moved == before or await order() != before: stuck.append(name)
    check("unlocked: every section moves", not stuck, str(stuck))

    # Holding a card at the bottom edge scrolls to sections further down.
    await p.evaluate("scrollTo({top:0,behavior:'instant'})"); box = await p.locator("#level").bounding_box()
    await p.evaluate("document.querySelector('#goalBalance').scrollIntoView({block:'center',behavior:'instant'})")
    top = await p.evaluate("scrollY"); box = await p.locator("#goalBalance").bounding_box()
    await p.mouse.move(box["x"] + 8, box["y"] + 60); await p.mouse.down(); await p.mouse.move(box["x"] + 60, 880, steps=6)
    for _ in range(20):   # scrolling runs per frame, so a busy machine needs longer
        await p.wait_for_timeout(200)
        if await p.evaluate("scrollY") > top + 200: break
    check("unlocked: the page scrolls while dragging", await p.evaluate("scrollY") > top + 200); await p.mouse.up(); await p.wait_for_timeout(200)
    # Letting go in the gap between two sections uses the marked place.
    now = await order(); below = "#" + [n for n in now if n != "today"][[n for n in now if n != "today"].index("level") + 1]   # without a full day the key figures are empty
    await p.evaluate("s=>{document.querySelector(s).scrollIntoView({block:'start',behavior:'instant'});scrollBy({top:-600,behavior:'instant'})}", below)
    g = await p.locator(below).bounding_box()
    a = await p.locator("#level>.dashboard-grip").bounding_box()
    await p.mouse.move(a["x"] + 8, a["y"] + 8); await p.mouse.down(); await p.mouse.move(g["x"] + 60, g["y"] + 12, steps=6); await p.mouse.move(g["x"] + 60, g["y"] - 14)
    hit = await p.evaluate("([x,y])=>document.elementFromPoint(x,y).closest('[data-dashboard-item]')?.id||'gap'", [g["x"] + 60, g["y"] - 14])
    marked = await p.locator(".layout-drop-before,.layout-drop-after").count(); await p.mouse.up(); await p.wait_for_timeout(200)
    check("unlocked: a gap keeps the marked place", hit == "gap" and marked == 1, f"{hit} {marked}")
    await p.focus("#level>.dashboard-grip"); await p.keyboard.press("ArrowDown")

    # The new order and the closed lock come back from the account.
    await p.click("#layoutLock"); saved = await order(); await p.wait_for_timeout(300)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(1800)
    check("lock: order and lock are saved", saved != start and await order() == saved and await p.get_attribute("#layoutLock", "aria-pressed") == "true", str(saved))
    await p.click("#layoutLock"); await p.reload(); await p.wait_for_timeout(1800)
    check("lock: stays open until it is closed", await p.get_attribute("#layoutLock", "aria-pressed") == "false")
    await p.click("#openLayout"); await p.check("#layoutLocked")
    check("lock: also holds in Customize layout", await p.is_disabled("#layoutItems [data-layout-id=level] .layout-grip") and await p.is_enabled("#layoutItems [data-layout-id=goals] .layout-grip"))
    for name in start: await p.uncheck(f"#layoutItems [data-layout-id={name}] input[type=checkbox]")
    check("menu: Dashboard leaves when all its sections are hidden", await p.locator("#layoutNav a[data-page='breakdown']").count() == 0)
    await p.check("#layoutItems [data-layout-id=weekdayRatings] input[type=checkbox]"); await p.click("#layoutDone")
    await p.click("#layoutNav a[data-page='breakdown']"); check("menu: Dashboard opens with any section left", await order() == ["weekdayRatings"])
    # A layout from before the Consistency card was removed: both cards of that row are gone now.
    await p.evaluate("""(()=>{const k='time-ledger-layout-v1:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k));s.savedAt=Date.now()+5000;for(const r of s.sections)r.show=true;
      s.sections=[{id:'checkin',show:true,width:'half'},{id:'consistency',show:true,width:'half'},...s.sections.filter(r=>r.id!=='checkin')];localStorage.setItem(k,JSON.stringify(s))})()""")
    await p.reload(); await p.wait_for_timeout(1800)
    check("old layout: Consistency and the check-in are gone", not {"checkin", "consistency"} & set(await order()) and await p.locator("#checkin,#consistency,#pgCalendar").count() == 0)
    # The same for the sections that are gone since: the card that stood next to one takes the whole row.
    await p.evaluate("""(()=>{const k='time-ledger-layout-v1:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k));s.savedAt=Date.now()+9000;const c=s.sections.find(r=>r.id==='challenges');c.width='half';
      s.sections.splice(s.sections.indexOf(c)+1,0,{id:'sevenDays',show:true,width:'half'},{id:'overview',show:true,width:'full'},{id:'periodSummary',show:true,width:'full'});localStorage.setItem(k,JSON.stringify(s))})()""")
    await p.reload(); await p.wait_for_timeout(1800); now = await order()
    check("old layout: removed sections are gone and their neighbour fills the row", len(now) == 10 and await p.locator("#sevenDays,#overview,#periodSummary,#timeline").count() == 0 and await p.evaluate("['challenges','ratingTrendCard','weekdayRatings'].map(i=>document.getElementById(i).dataset.width).join()") == "full,half,half", str(now))
    check("no page errors (lock)", not errors, "; ".join(errors))

async def test_touch_input(browser):
    errors = []; p = await new_page(browser, errors, checkin_popup=True, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    await sign_up(p, "touch@example.com")
    await p.tap("#openCheckin"); await p.wait_for_timeout(400); await p.tap("#closeCheckin"); await p.wait_for_timeout(500); check("touch: the check-in closes with a tap", not await p.is_visible("#checkinDialog"))
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300)
    await until(p, "document.querySelector('.slot[data-slot=\"47\"]')?.title && document.querySelector('.slot[data-slot=\"47\"]').offsetWidth && document.fonts.status === 'loaded'")
    touch = await p.context.new_cdp_session(p)
    send = lambda kind, *points: touch.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y} for x, y in points]})
    middle = lambda i: p.evaluate("i=>{const r=document.querySelector(`.slot[data-slot='${i}']`).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}", i)
    picked = lambda: p.evaluate("[...document.querySelectorAll('.slot.selected')].map(n=>+n.dataset.slot)")
    logged = lambda: p.evaluate("[...document.querySelectorAll('.slot[data-filled=true]')].map(n=>+n.dataset.slot)")
    show = lambda i: p.evaluate("i=>document.querySelector(`.slot[data-slot='${i}']`).scrollIntoView({block:'center',behavior:'instant'})", i)
    async def tap(i):
        at = await middle(i); await send("touchStart", at); await send("touchEnd"); await p.wait_for_timeout(120)
    is_open = lambda: p.evaluate("document.getElementById('activityDialog').open")
    await show(4); await p.wait_for_timeout(1000)
    for i in (2, 3, 7): await tap(i)
    check("touch: taps select several times and open nothing", await picked() == [2, 3, 7] and not await is_open() and await logged() == [], f"{await picked()} {await logged()}")
    check("touch: the bar shows how long is selected", await p.inner_text("#entryPickedText") == "1 h 30 min selected")
    await tap(3); check("touch: a second tap takes a time out", await picked() == [2, 7]); await tap(3)
    await p.tap("#chooseActivity"); await p.wait_for_timeout(500)
    check("touch: the list waits for a choice", await is_open() and await logged() == [] and "01:00–02:00, 03:30–04:00 · 1 h 30 min" in await p.inner_text("#activityRange"), await p.inner_text("#activityRange"))
    writing = "document.activeElement.id==='activitySearch'"
    check("touch: the search is ready for typing at once", await p.evaluate(writing))
    check("touch: the search does not make an iPhone zoom in", await p.evaluate("parseFloat(getComputedStyle(document.getElementById('activitySearch')).fontSize)>=16"))
    # A keyboard leaves about 400 px of the page visible.
    await p.evaluate("Object.defineProperty(visualViewport,'height',{value:400,configurable:true});visualViewport.dispatchEvent(new Event('resize'))"); await p.wait_for_timeout(100)
    fits = await p.evaluate("(()=>{const d=document.getElementById('activityDialog').getBoundingClientRect(),c=document.getElementById('cancelActivity').getBoundingClientRect(),l=document.getElementById('activityOptions');return [d.top>=0&&d.bottom<=400,c.bottom<=d.bottom,l.clientHeight>120&&l.scrollHeight>l.clientHeight]})()")
    check("touch: the list and its buttons fit above the keyboard", all(fits), str(fits))
    await p.evaluate("delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))")
    await p.keyboard.type("sleep"); check("touch: typing filters the list", await p.locator("#activityOptions button").count() == 1, str(await p.locator("#activityOptions button").count()))
    await p.tap("#cancelActivity"); await p.wait_for_timeout(100)
    covered = await p.evaluate("""(()=>{const n=document.getElementById('chooseActivity'),r=n.getBoundingClientRect(),by=new Set;for(let x=r.left+4;x<r.right-3;x+=4)for(let y=r.top+4;y<r.bottom-3;y+=4){const e=document.elementFromPoint(x,y);if(!n.contains(e))by.add(e.className||e.id)}return [...by].join()})()""")
    check("touch: nothing covers Choose activity, and it is big enough", covered == "" and (await p.locator("#chooseActivity").bounding_box())["height"] >= 44, covered)
    box = await p.locator("#chooseActivity").bounding_box(); x, y = box["x"] + box["width"] - 30, box["y"] + 12
    await send("touchStart", (x, y)); await send("touchMove", (x - 22, y + 18)); await send("touchEnd"); await p.wait_for_timeout(150)
    check("touch: a finger that slides on the button still opens the list", await is_open()); await p.evaluate("document.getElementById('activityDialog').close()")
    await send("touchStart", (x, y)); await send("touchMove", (x, y - 200)); await send("touchEnd"); await p.wait_for_timeout(150)
    await send("touchStart", (x, box["y"] + box["height"] - 4)); await send("touchMove", (x, box["y"] + box["height"] + 6)); await send("touchEnd"); await p.wait_for_timeout(150)
    check("touch: lifting the finger just beside the button counts", await is_open()); await p.evaluate("document.getElementById('activityDialog').close()")
    check("touch: Choose activity is as wide as the bar", box["width"] > 290 and box["height"] >= 54, str(box))
    check("touch: sliding off the button opens nothing", not await is_open())
    check("touch: Cancel keeps the selection", await picked() == [2, 3, 7])
    await p.tap("#chooseActivity"); await p.tap("#activityOptions button >> nth=0"); await p.wait_for_timeout(300)
    check("touch: one activity goes to all selected times", await logged() == [2, 3, 7] and await picked() == [] and await p.is_hidden("#entryPicked"), str(await logged()))
    await p.tap("#entryUndo"); await p.wait_for_timeout(200); check("touch: Undo takes all of them back", await logged() == [])

    # Hold, then drag: everything in between. A swipe scrolls and selects nothing.
    await show(4); await p.wait_for_timeout(400); a, b = await middle(1), await middle(6)
    await send("touchStart", a); await p.wait_for_timeout(450)
    for n in range(1, 7): await send("touchMove", (a[0], a[1] + (b[1] - a[1]) * n / 6))
    await send("touchEnd"); await p.wait_for_timeout(150)
    check("touch: hold and drag selects a longer time", await picked() == [1, 2, 3, 4, 5, 6], str(await picked()))
    await p.tap("#clearPicked"); check("touch: Deselect empties the selection", await picked() == [])
    await show(6); await p.wait_for_timeout(200)
    a, top = await middle(6), await p.evaluate("scrollY")
    await send("touchStart", a)
    for n in range(1, 9): await send("touchMove", (a[0], a[1] - 25 * n)); await p.wait_for_timeout(16)
    await send("touchEnd"); await p.wait_for_timeout(500)
    check("touch: a swipe scrolls the page and selects nothing", await p.evaluate("scrollY") > top + 50 and await picked() == [], f"{top} {await p.evaluate('scrollY')} {await picked()}")
    check("touch: the page is not wider than the phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (touch)", not errors, "; ".join(errors))

    # With a mouse, dragging opens the list at once, as before.
    p = await new_page(browser, errors); await sign_up(p, "mouse@example.com")
    await p.evaluate("location.hash='#entry'"); await p.wait_for_selector(".slot[data-slot='4']")
    # With a wide font the slots start below the screen. The page scrolls to its own section when it opens, later on a slow machine,
    # so the slot is brought to the middle until it stays there: a drag that starts while the page moves would miss it.
    still, last = 0, None
    for _ in range(100):
        top = await p.evaluate("(()=>{const n=document.querySelector(`.slot[data-slot='4']`),top=n.getBoundingClientRect().top;n.scrollIntoView({block:'center'});return top})()")
        still, last = still + 1 if top == last else 0, top
        if still == 5: break
        await p.wait_for_timeout(100)
    check("mouse: the times stand still in the middle of the screen", still == 5, str(top))
    a, b = await p.locator(".slot[data-slot='2']").bounding_box(), await p.locator(".slot[data-slot='5']").bounding_box()
    await p.mouse.move(a["x"] + 20, a["y"] + 9); await p.mouse.down(); await p.mouse.move(b["x"] + 20, b["y"] + 9, steps=5); await p.mouse.up(); await p.wait_for_timeout(200)
    check("mouse: a drag selects a range and opens the list", await p.is_visible("#activityDialog") and "01:00–03:00 · 2 h" in await p.inner_text("#activityRange"), await p.inner_text("#activityRange"))
    await p.keyboard.type("sleep"); check("mouse: typing right after the drag filters the list", await p.input_value("#activitySearch") == "sleep" and await p.locator("#activityOptions button").count() == 1)
    await p.keyboard.press("Enter"); await p.wait_for_timeout(200)
    check("mouse: the range gets the activity", await p.locator(".slot[data-filled=true]").count() == 4)
    await p.click(".slot[data-slot='20']"); await p.wait_for_timeout(200); await p.keyboard.type("w")
    check("mouse: typing works right after a click on one time too", await p.input_value("#activitySearch") == "w")
    check("no page errors (mouse)", not errors, "; ".join(errors))

async def test_time_budget(browser):
    """The goals of a week with their time budget: hours spent, hours left, and the rating such a week gives."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "budget@example.com")
    line = lambda id: p.evaluate("id=>{const n=document.querySelector(`[data-line='${id}']`);return n.innerText.trim()+' '+n.dataset.state}", id)
    rates = lambda: p.evaluate("[...document.querySelectorAll('.goal-rates b')].map(n=>n.textContent)")
    parts = lambda: p.evaluate("[...document.querySelectorAll('.goal-week div')].reduce((all,n)=>all+parseFloat(n.style.flexGrow),0)")
    await go_to(p, "#goals")
    check("time budget: the parts make a whole week, also without data", abs(await parts() - 168) < .1 and await rates() == [], [await parts(), await rates()])
    await fill_days(p, "i=>i&&i<40?'N'.repeat(16)+'C'.repeat(16)+'K'.repeat(6)+'O'.repeat(10):null"); await go_to(p, "#entry"); await go_to(p, "#goals")
    check("time budget: compares the goals with the last four weeks", (await rates())[1:] == ["88%"] and abs(await parts() - 168) < .1, [await rates(), await parts()])
    before = int((await rates())[0][:-1]); await p.fill("#starChallenge0", "49"); after = int((await rates())[0][:-1])
    check("time budget: the rating follows the goals while typing", after > before, [before, after])
    await p.click("[data-week='-1']")
    check("time budget: last week shows what was spent", await line("starChallenge1") == "56.0 h met" and await line("starLimit-screen") == "21.0 h over" and await line("starTimeLog") == "7 d met" and await p.get_attribute("[data-week='-1']", "aria-pressed") == "true", [await line("starChallenge1"), await line("starLimit-screen"), await line("starTimeLog")])
    await p.fill("#starChallenge1", "168")
    check("time budget: warns when the goals need more than a week", "more than the 168 h" in await p.inner_text("#goalBudget") and await rates() == [])
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the time budget fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (time budget)", not errors, "; ".join(errors))
async def test_public_pages(browser):
    """The free tools work out what they should, send nothing, and every public page is linked and fits a phone."""
    errors, sent = [], []; p = await new_page(browser, errors); p.on("request", lambda r: sent.append(r.method + " " + r.url))
    await p.goto(BASE + "tools"); text = lambda name: p.inner_text(f"#{name}Result")
    async def fill(tool, **values):
        for name, value in values.items(): await p.fill(f"#{tool}Form [name={name}]", str(value))
        return await text(tool)
    r = await fill("week", sleep=8, work=40, commute=5, home=10, people=14, screens=3, sport=2); check("tools: 168 hours", "20 hours left" in r, r)
    r = await fill("week", work=90); check("tools: more than a week has", "30 hours too many" in r, r)
    r = await fill("screens", hours=4, less=60, book=5); check("tools: screen time", "61 full days a year" in r and await p.locator(".year .on").count() + await p.locator(".year .won").count() == 61 and "365 hours back" in r and "73 books" in r, r)
    r = await fill("learning", minutes=30, days=5, goal=130); check("tools: learning", "130 hours a year" in r and "12 months" in r, r)
    r = await fill("focus", hours=8, meetings=2, breaks=12, back=10); check("tools: focus", "4 hours of focus" in r and "1 h a day, or 5 h a week" in r, r)
    r = await fill("balance", sleep=8, work=55, commute=5, duties=12); check("tools: balance", "40 hours for yourself" in r and "55 hours or more" in r, r)
    r = await fill("assessment", sleep=7, sport=150, work=40, people=10, learning=3, screens=5); check("tools: the assessment names one start", "88 of 100" in r and "Start here: Screens" in r, r)
    # Known answers at the edges: a week has 168 hours, a day 24, and nobody saves more than they use.
    r = await fill("assessment", sleep=14, work=120, screens=2); check("tools: 218 hours of sleep and work get no score", "of 100" not in r and "220.5 of 168 hours" in r, r)
    r = await fill("assessment", sleep=14, work=10, screens=12); check("tools: 26 hours a day get no score", "of 100" not in r and "24 hours a day" in r, r)
    r = await fill("assessment", sleep=7, work=116.5, screens=0); check("tools: a week that is exactly full gets one", "of 100" in r, r)
    r = await fill("screens", hours=1, less=120); check("tools: no more hours back than there are", "365 hours a year" in r and "365 hours back" in r and "60 minutes less" in r and "You can’t save more" in r, r)
    r = await fill("screens", hours=1, less=60); check("tools: all of it can be saved", "365 hours back" in r and "You can’t save more" not in r, r)
    r = await fill("focus", hours=4, meetings=6); check("tools: meetings longer than the day give no answer", "hours of focus" not in r and "Check these two" in r, r)
    r = await fill("assessment", screens=99); check("tools: an impossible number gives no answer", "Fill in every field" in r, r)
    check("tools: nothing that is typed is sent", not [s for s in sent if not s.startswith("GET " + BASE)] and not await p.evaluate("Object.keys(localStorage).filter(k=>k!=='lifealpha-analytics').length"), str(sent))
    for name in ("tools", "guides", "features", "pricing", "professionals", "entrepreneurs", "templates", *TOOL_PAGES):
        await p.set_viewport_size({"width": 390, "height": 844}); await p.goto(BASE + where(name))
        links = await p.evaluate("[...document.querySelectorAll('a')].map(a=>a.href).filter(h=>h.startsWith(location.origin))"); broken = []
        for link in sorted(set(links)):
            if not await p.evaluate("u=>fetch(u).then(r=>r.ok)", link): broken.append(link)
        anchors = await p.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].filter(a=>!document.querySelector(a.hash)).length")
        check(f"public pages: {name} fits a phone and has no broken link", not broken and not anchors and await p.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1 and await p.locator("h1").count() == 1, str(broken))
    await p.goto(BASE + "guides"); told = await p.locator(".journey").all_inner_texts(); check("guide: three examples from a number to a change, marked as made up", len(told) == 3 and all("The one change" in t and "Two weeks later" in t for t in told) and "Made-up people and numbers" in await p.inner_text("main") and "No clear difference" in told[2], str(told))
    await p.goto(BASE + ""); check("home: pictures of the real app, and the way to the tools", await p.locator("#features .shot img").count() == 3 and await p.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1 and await p.locator("a[href='/tools']").count() >= 1)
    check("no page errors (public pages)", not errors, "; ".join(errors))


def language_files():
    """Every language file is complete in itself: each part of a text is used, and each choice of words has all its forms."""
    source = (ROOT / "languages.js").read_text(encoding="utf-8")
    listed = dict(re.findall(r"^  (\w\w): \{ name: '[^']+', plurals: \[(.*?)\], flag: '<", source, re.M))
    check("every language has a file", {f.stem[-2:] for f in ROOT.glob("language-*.js")} == set(listed) and listed, str(listed))
    texts = {}
    for code, plurals in listed.items():
        forms, wrong, seen = plurals.count(",") + 1, [], set()
        for line in (ROOT / f"language-{code}.js").read_text(encoding="utf-8").splitlines():
            if line.startswith("//") or not line.strip() or " => " not in line: continue
            english, translation = line.split(" => ", 1)
            parts = len(re.findall(r"#|\{\}|(?<!@)@(?!@)", english.split(" @@ ")[0]))
            used = re.findall(r"\{(\d*)=?((?:\|[^|}]*)*)\}", translation)
            named = {int(i) for i, _ in used if i}
            if (named != set(range(1, parts + 1)) if named else len(used) != parts) or any(f and f.count("|") != forms for _, f in used) or english in seen or not translation.strip():
                wrong.append(english[:60])
            seen.add(english)
        check(f"language file {code} has no broken lines", not wrong, " / ".join(wrong[:8]))
        texts[code] = seen
    for code, seen in texts.items():
        check(f"language file {code} has the same texts as the others", seen == texts["sl"], " / ".join(sorted(seen ^ texts["sl"])[:8]))
async def test_early_warnings(browser):
    """Warnings follow the person's own past, show how often they were right, and stay silent on ordinary days."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "warnings@example.com")
    day = "const day=(sleep,work,sport)=>'N'.repeat(2*sleep)+'C'.repeat(2*work)+'D'.repeat(2*sport)+'O'.repeat(48-2*(sleep+work+sport));"
    warned = lambda: p.evaluate("[...document.querySelectorAll('#warnings .warns')].map(n=>n.dataset.sign)")
    await fill_days(p, "i=>{%sreturn i&&i<200?day(8,7,1):null}" % day); await go_to(p, "#insights")
    check("warnings: ordinary days bring none", await warned() == [] and await p.inner_text("#outlookState") == "✓", await p.inner_text("#outlook"))
    tile = await p.inner_text("[data-sign=sleep]"); check("warnings: a tile shows now and usual, with a graph", re.search(r"Sleep\s+8.0 h[\s\S]+Usual 8.0 h", tile) and await p.locator("[data-sign=sleep] polyline").count() == 1, tile)
    # Every 40 days: three short nights, and then a week with little work. The next one has just begun.
    await fill_days(p, "i=>{%sconst k=i%%40;return i&&i<480?(k>=1&&k<=3?day(6,7,1):k>=33?day(8,2,1):day(8,7,1)):null}" % day); await go_to(p, "#insights")
    text = await p.inner_text("[data-sign=sleep]"); found = re.search(r"(\d+) / (\d+)", text)
    check("warnings: short nights are noticed, with their record", "sleep" in await warned() and "Three short nights" in text and found and int(found[1]) == int(found[2]) >= 8 and await p.locator("[data-sign=sleep] .hit").count() == 10, text)
    check("warnings: shows how long a dip lasts", re.search(r"\d+ days?\s+So long until your rating is back to usual", await p.inner_text("[data-sign=back]")), await p.inner_text("#warnings"))
    check("phone: the warnings fit", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (warnings)", not errors, "; ".join(errors))


async def test_starting_setup(browser):
    """New accounts start with the look and settings of the admin, and a copied setup works on another site."""
    errors = []; p = await new_page(browser, errors)
    async def admin():
        await p.goto(BASE); await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await p.wait_for_timeout(2500)
    async def log_out():
        await p.goto(BASE + "app.html#profile"); await p.wait_for_timeout(1500); await p.click("#profileLogout"); await p.wait_for_timeout(1200)
    look = "JSON.stringify([document.body.dataset.theme,[...document.querySelectorAll('#dashboardSections>*')].filter(n=>!n.hidden).map(n=>n.id+n.dataset.width)])"
    ledger = "JSON.parse(localStorage.getItem('fake:db'))['ledger/'+window.ledgerCloud.uid]"
    await admin()
    # The admin's own look, settings and one logged day.
    await p.evaluate("""(async()=>{const be=window.__ledgerFakeBackend,uid=window.ledgerCloud.uid,r=await be.loadLedger(uid),l=JSON.parse(localStorage.getItem('time-ledger-layout-v1:'+uid)||'null');
      const sections=[{id:'goalBalance',show:true,width:'full'},{id:'level',show:true,width:'full'},{id:'streaks',show:false,width:'full'},{id:'goals',label:'My aims',show:true,width:'full'}],now=Date.now()+5000;
      await be.saveLedger(uid,{layout:JSON.stringify({theme:'warm',density:'compact',locked:true,sections,savedAt:now}),state:JSON.stringify({slots:{20000:'A'.repeat(48)},focusEdits:{20000:[1,2,3]},role:{title:'Secret plan',field:''},
        groupColours:{productive:'#123456'},extraCategories:['Garden'],additions:[{code:'5.01',name:'Roses',screen:'Screen off',points:1}],
        progress:{sex:'female',seenRank:{rank:9},checked:[20000],streaks:['reading'],star:{workWeek:30}},savedAt:now})});localStorage.removeItem('time-ledger-state-v2:'+uid)})()""")
    await p.goto(BASE + "app.html"); await p.wait_for_timeout(2500); mine = await p.evaluate(look)
    await p.goto(BASE + "admin#setup"); await p.wait_for_timeout(1000)
    check("setup: the built-in setup is used before the tap", "built-in setup" in await p.inner_text("#setupNow"))
    await p.click("#setupSave"); await p.wait_for_timeout(300)
    listed = await p.locator("#setupSections li").all_inner_texts()
    check("setup: saved, and shows the sections in order", "Saved" in await p.inner_text("#setupFeedback") and listed[:2] == ["Goals", "Level"] and "Streaks" not in listed and "Warm" in await p.inner_text("#setupNow"), str(listed))
    saved = await p.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('fake:db'))['settings/setup'])")
    check("setup: holds no logged days, character, rank or plans", not re.search("slots|focusEdits|AAAA|Secret|sex|seenRank|checked|role", saved), saved[:300])
    await p.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}}})"); await p.click("#setupCopy"); await p.wait_for_timeout(100)
    copied = await p.evaluate("window.copied"); check("setup: copies the same setup", json.loads(copied) == json.loads(saved))
    await p.set_viewport_size({"width": 390, "height": 844})
    check("phone: starting setup fits the screen", await p.evaluate("document.documentElement.scrollWidth<=innerWidth")); await p.set_viewport_size({"width": 1300, "height": 860})
    await log_out(); await sign_up(p, "newcomer@example.com"); state = json.loads(await p.evaluate(ledger + ".state"))
    check("setup: a new account gets the same look", await p.evaluate(look) == mine, await p.evaluate(look) + mine)
    check("setup: and the same settings", state["groupColours"] == {"productive": "#123456"} and state["extraCategories"] == ["Garden"] and state["progress"]["star"]["workWeek"] == 30 and "sex" not in state["progress"], str(state)[:300])
    check("setup: and starts empty", await profile_days(p) == "0" and not state.get("slots"))
    # Own changes stay, and Restore defaults leads back to the starting setup.
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); await p.click("#openLayout"); await p.uncheck("#layoutItems [data-layout-id=level] input[type=checkbox]"); await p.click("#layoutDone")
    await p.reload(); await p.wait_for_timeout(2500); check("setup: own changes stay", "levelfull" not in await p.evaluate(look))
    await p.click("#openLayout"); await p.click("#layoutReset"); await p.click("#layoutDone"); check("setup: Restore defaults gives the starting setup", await p.evaluate(look) == mine)
    check("no page errors (starting setup)", not errors, "; ".join(errors))

    # Another site, where the admin has logged days and an own activity.
    p = await new_page(browser, errors); await admin()
    await p.evaluate("""(async()=>{const be=window.__ledgerFakeBackend,uid=window.ledgerCloud.uid;await be.saveLedger(uid,{state:JSON.stringify({slots:{20000:'B'.repeat(48)},additions:[{code:'4.90',name:'Chess',screen:'Screen off',points:2}],
      progress:{sex:'female'},savedAt:Date.now()+5000})});localStorage.removeItem('time-ledger-state-v2:'+uid)})()""")
    await p.goto(BASE + "admin#setup"); await p.wait_for_timeout(1000)
    await p.fill("#setupText", '{"a":1}'); await p.click("#setupPaste button"); check("paste: other text is refused", "not a LifeAlpha setup" in await p.inner_text("#setupFeedback"))
    await p.fill("#setupText", copied); await p.click("#setupPaste button"); await p.wait_for_timeout(400); check("paste: saved", "Saved" in await p.inner_text("#setupFeedback"))
    await p.goto(BASE + "app.html"); await p.wait_for_timeout(2500); state = json.loads(await p.evaluate(ledger + ".state"))
    check("paste: this site looks the same", await p.evaluate(look) == mine)
    check("paste: logged days, own activities and the character stay", state["slots"] == {"20000": "B" * 48} and [a["name"] for a in state["additions"]] == ["Chess", "Roses"] and state["progress"]["sex"] == "female", str(state)[:300])
    check("no page errors (pasted setup)", not errors, "; ".join(errors))

async def test_built_in_setup(browser):
    """Without a setup saved in Admin, a new account starts with the built-in one, and Restore defaults leads back to it."""
    errors = []; p = await new_page(browser, errors); await p.add_init_script("window.__builtInSetup=true"); await sign_up(p, "first@example.com")
    look = lambda: p.evaluate("[document.body.dataset.theme,...[...document.querySelectorAll('#dashboardSections>*')].filter(n=>!n.hidden).map(n=>n.id+' '+n.dataset.width)]")
    usual = ["dark", "level full", "today full", "goalBalance centered", "weekReview full", "dailyRatingsCard half", "disciplineCard half", "ratingTrendCard half", "weekdayRatings half", "streaks full"]
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); check("built-in setup: theme, order and widths", await look() == usual, await look())
    categories = await p.evaluate("(location.hash='#catalogue',new Promise(r=>setTimeout(()=>r(document.querySelector('#catalogueView').innerText),500)))")
    check("built-in setup: the categories", all(name in categories for name in ("Productive Work", "Productive Leisure", "Unproductive Leisure")), categories[:300])
    check("built-in setup: every activity stays", await p.evaluate("Object.keys(window.startingSetup.usual.state.moves).length") == 4 and await p.locator(".activity-code").count() >= 15, await p.locator(".activity-code").count())
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); await p.click("#openLayout"); await p.uncheck("#layoutItems [data-layout-id=level] input[type=checkbox]"); await p.click("#layoutReset"); await p.click("#layoutDone")
    check("built-in setup: Restore defaults leads back to it", await look() == usual, await look())
    for width in (390, 768, 1200):
        await p.set_viewport_size({"width": width, "height": 844}); await p.wait_for_timeout(200)
        check(f"built-in setup: fits {width} px", await p.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1)
    check("no page errors (built-in setup)", not errors, "; ".join(errors))

async def test_quotes(browser):
    """A quote stands under a finding only when the days show that finding, and never twice."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "quotes@example.com")
    await p.add_script_tag(url=BASE + "quotes.js")   # fetched only where it is needed
    async def log(linked):
        # Late nights (sleep from 02:00 instead of 22:00) come before a day with less work, or before any day.
        await p.evaluate("""linked=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}'),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;let x=11;const r=()=>(x=x*16807%2147483647)/2147483647;s.slots={};let late=false;
          for(let i=400;i>=1;i--){const work=Math.round(12+r()*4-(linked&&late?5:0)),start=late?'O'.repeat(4)+'N'.repeat(12):'N'.repeat(16);late=r()<.5;const end=late?'':'N'.repeat(4);s.slots[t-i]=start+'C'.repeat(work)+'O'.repeat(48-start.length-work-end.length)+end}s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", linked)
        await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash='#insights'"); await p.wait_for_timeout(900)
        return await p.evaluate("[...document.querySelectorAll('.insight-quote')].map(q=>[q.querySelector('blockquote').textContent,q.closest('[data-finding]').dataset.finding,q.closest('article')?.querySelector('h3').textContent??''])")
    found = await log(True)
    check("quotes: early to bed stands below the bedtime graph", ["In bed before midnight +", "Bedtime and next-day productivity"] in [q[1:] for q in found if q[0].startswith("Early to bed")], str(found))
    cards = await p.evaluate("(()=>{const all=[...document.querySelectorAll('article,section')];return [...document.querySelectorAll('.insight-quote')].map(q=>all.indexOf(q.closest('article,section')))})()")
    check("quotes: one at most in each card", len(set(cards)) == len(cards), str(cards))
    check("quotes: none stands there twice", len({q[0] for q in found}) == len(found), str(found))
    await p.evaluate("window.dispatchEvent(new Event('beforeprint'));window.dispatchEvent(new Event('afterprint'))")
    check("quotes: drawing the graphs again adds none", await p.locator(".insight-quote").count() == len(found))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the quotes fit", await p.evaluate("[...document.querySelectorAll('.insight-quote')].every(q=>q.scrollWidth<=q.clientWidth+1&&q.getBoundingClientRect().right<=innerWidth)"))
    found = await log(False)
    check("quotes: nothing about bedtime under its graph when the days do not show it", not any(q[0].startswith("Early to bed") and q[2].startswith("Bedtime") for q in found), str(found))
    app = "".join((ROOT / name).read_text(encoding="utf-8") for name in ("app-insights.js", "app.html"))
    names = {"Discipline", "Today", *re.findall(r"\{name:'([^']+)',(?:\w+:'\w+',)*value:d=>", app), *re.findall(r'"name": "([^"]+)"', app[app.index("const DEFAULT_ACTIVITIES"):].split("\n")[0])}
    keys = await p.evaluate("Object.entries(lifeQuotes.quotes).map(([key,[text,author,source]])=>[key.slice(0,-2),key.slice(-2),text&&author&&source.startsWith('https://')])")
    check("quotes: every one belongs to a finding that exists, with author and source", keys and all(name in names and sign in (" +", " -") and ok for name, sign, ok in keys), str([k for k in keys if k[0] not in names]))
    check("no page errors (quotes)", not errors, "; ".join(errors))


async def test_closest_activity(browser):
    """The search for an activity suggests the closest one when nothing matches."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "closest@example.com")
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300); await p.click(".slot[data-slot='4']"); await p.wait_for_timeout(200)
    async def shown(text):
        await p.fill("#activitySearch", text)
        return [await p.locator("#activityOptions h3").all_inner_texts(), [t.split("\n")[-1][4:] if "\n" not in t else t.split("\n")[-1] for t in await p.locator("#activityOptions button").all_inner_texts()]]
    wanted = {"slep": "Sleep", "wrok": "Work", "Gamming": "Gaming", "lerning": "Learning / research", "socializing": "Socialising", "familly": "Family", "drivng": "Driving", "screan": "Screen activity", "reserch": "Learning / research",
        "gym": "Sport", "lunch": "Meals", "yutube": "Screen activity", "Shoping": "Errands", "creatoin": "Creation", "m\u00fasik": "Music",
        "teaching": "Learning / research", "teachng": "Learning / research", "teach": "Learning / research", "teaching kids": "Learning / research", "breathing": "Mindset", "coding": "Creation", "netflix": "Screen activity", "groceries": "Errands", "doctor": "Errands",
        "walk the dog": "Sport", "instagram": "Screen activity", "coffee with friends": "Socialising", "train": "Driving", "football": "Sport", "dinner": "Meals", "wife": "Love", "shower": "Preparation"}
    wrong = {text: got for text, name in wanted.items() if (got := await shown(text)) != [["Did you mean"], [name]]}
    check("closest: a typo or another word suggests one activity", not wrong, str(wrong))
    exact = await shown("read"); check("closest: a match is shown as before", "Did you mean" not in exact[0] and "Reading" in exact[1], str(exact))
    check("closest: nothing near, no suggestion", (await shown("qqxzzv"))[1] == [] and await p.is_visible(".picker-empty"))
    await p.fill("#activitySearch", "slep"); await p.click("#activityOptions button"); await p.wait_for_timeout(300)
    check("closest: the suggestion can be chosen", "Sleep" in await p.get_attribute(".slot[data-slot='4']", "title"))
    check("no page errors (closest)", not errors, "; ".join(errors))

async def test_nature_is_sport(browser):
    """Time in nature counts as sport, on past days too, and what was saved stays as it was."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "nature@example.com")
    # 8 h of sleep, 2 h in nature, 1 h of sport and 13 h of meals; every other day with sport in its place
    goal = "Object.assign(i=>i&&i<40?'N'.repeat(16)+(i%2?'I':'D').repeat(4)+'DD'+'O'.repeat(26):null,{state:()=>({goals:[{type:'activity',activityId:'2.03',direction:'min',schedule:'daily',target:90}],dayTemplates:[{name:'Walk',codes:Array(48).fill('2.03')}]})})"
    await fill_days(p, goal)
    await go_to(p, "#ratings"); rated = re.findall(r"\t([\d.]+%)\t12.5%\t0.0%\t", await p.inner_text("#ratingTable")); check("nature: days with a walk are rated like days with sport", len(rated) >= 6 and set(rated) == {"79.2%"}, str(rated))
    saved = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots"); check("nature: the saved days are untouched", sum("I" in day for day in saved.values()) == 20, str(len(saved)))
    text = await goal_progress(p); check("nature: a goal for nature is a goal for sport, and a walk meets it", "Sport" in text and "Nature" not in text and "180 min" in text and "Met" in text, text[:300])
    await go_to(p, "#catalogue"); check("nature: gone from the list, also from the deleted ones", "Nature" not in await p.inner_text("#catalogueView") and await p.is_hidden("#deletedActivities"))
    await go_to(p, "#entry"); await p.click(".slot[data-slot='4']"); await p.wait_for_timeout(300)
    for word in ("nature", "walk", "hiking"):
        await p.fill("#activitySearch", word); check(f"nature: typing {word} finds sport", (await p.inner_text("#activityOptions")).strip().endswith("Sport"), await p.inner_text("#activityOptions"))
    await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await p.click("#entryPrev"); await p.wait_for_timeout(300)
    check("nature: a past walk shows as sport", "Sport" in await p.get_attribute(".slot[data-slot='17']", "title"), await p.get_attribute(".slot[data-slot='17']", "title"))
    # Someone who gave Nature a name of their own keeps it.
    await fill_days(p, "Object.assign(i=>i&&i<5?'N'.repeat(16)+'I'.repeat(32):null,{state:()=>({goals:[],edits:{'2.03':{name:'Garden shop',screen:'Screen off',points:0}}})})")
    await go_to(p, "#catalogue"); check("nature: an activity with a name of its own stays apart", "Garden shop" in await p.inner_text("#catalogueView"))
    check("no page errors (nature)", not errors, "; ".join(errors))

async def test_copy_day(browser):
    """Open times can be filled from the day before or the same weekday, and logged times never change."""
    errors = []; p = await new_page(browser, errors); await p.clock.install(time=datetime.datetime(2026, 12, 18, 14, 40)); await sign_up(p, "copy@example.com"); await p.clock.run_for(3000)   # a Friday
    today = (datetime.date(2026, 12, 18) - datetime.date(1970, 1, 1)).days
    async def begin(slots):
        await p.evaluate("""slots=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}');s.slots=slots;s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", slots)
        await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300)
    day = lambda n: p.evaluate("d=>JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)).slots[d]", str(n))
    yesterday, week_ago = "N" * 16 + "C" * 20 + "K" * 12, "N" * 14 + "F" * 34
    await begin({str(today - 1): yesterday, str(today - 7): week_ago, str(today): "D" * 4 + "-" * 44})
    copies = p.locator(".entry-copy [data-back]")
    check("copy: offers the day before and the same weekday", await copies.all_inner_texts() == ["Yesterday", "Last Friday"], str(await copies.all_inner_texts()))
    await copies.nth(0).click(); await p.wait_for_timeout(200); got = await day(today)
    check("copy: fills only open times, and today only until now", got == "D" * 4 + "N" * 12 + "C" * 13 + "-" * 19, got)
    check("copy: says how much was filled", "Filled 12 h 30 min from 17 Dec 2026" in await p.inner_text("#entryStatus"), await p.inner_text("#entryStatus"))
    check("copy: with nothing left to fill the buttons rest", await copies.nth(0).is_disabled() and await copies.nth(1).is_disabled())
    await p.click("#entryUndo"); await p.wait_for_timeout(200)
    check("copy: can be undone", await day(today) == "D" * 4 + "-" * 44 and await copies.nth(1).is_enabled())
    await begin({str(today - 8): week_ago, str(today - 1): "C" * 47 + "-"}); await p.click("#entryPrev")
    await copies.nth(1).click(); await p.wait_for_timeout(500)
    check("copy: a day that is now complete is celebrated", await day(today - 1) == "C" * 47 + "F" and await p.locator("dialog[open]").count() == 1)
    check("no page errors (copy)", not errors, "; ".join(errors))

async def test_demo_every_weekday(browser):
    """The example log tells its story on whichever day of the week the demo is opened."""
    errors = []; without = []
    for days in range(7):
        p = await new_page(browser, errors, viewport={"width": 1280, "height": 800}); await p.clock.set_fixed_time(datetime.datetime(2026, 12, 28, 11, 20) + datetime.timedelta(days=days))
        await p.goto(BASE + "app.html?demo#insights"); await until(p, "document.querySelector('#dayBeforeNote')?.textContent")
        if not await p.is_visible("#dayBeforeBest"): without.append(days)
        await until(p, "document.querySelector('#drivers h3, #drivers li')")
        if not await p.locator("#drivers li strong").count(): without.append(f"drivers {days}")
        await p.context.close()
    check("demo: Insights has a best step for today and advice on every weekday", not without, str(without))
    check("no page errors (demo on every weekday)", not errors, "; ".join(errors))

async def test_guide_in_demo(browser):
    """The demo shows a visitor around: each step marks what to press and moves on when it is done."""
    errors = []; box, here = "#demoGuideBox", ".guide-here"
    for touch in (False, True):
        kind = "phone" if touch else "computer"
        p = await new_page(browser, errors, demo_guide=True, **({"viewport": {"width": 390, "height": 844}, "has_touch": True, "is_mobile": True} if touch else {"viewport": {"width": 1280, "height": 800}}))
        press = p.tap if touch else p.click
        async def step(n): await until(p, f"document.querySelector('{box} small')?.textContent==='Step {n} of 5'")
        # Nothing may lie over the middle of what the step marks, and it has to be on the screen.
        free = "(()=>{const n=document.querySelector('.guide-here'),b=n.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+Math.min(b.height,240)/2);return n.contains(hit)})()"
        await p.goto(BASE + "app.html?demo"); await step(1); await until(p, free)
        check(f"guide, {kind}: opens by itself and fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1 and not await p.is_visible("#demoGuide"))
        await press("#pgExplorer"); await step(2); await until(p, free)
        await press(here); await step(3); await until(p, free)
        check(f"guide, {kind}: marks an open half hour of today", await p.get_attribute(here, "data-filled") == "false")
        await press(here)
        if touch: await until(p, "document.querySelector('#chooseActivity.guide-here')"); await p.tap("#chooseActivity")
        check(f"guide, {kind}: says what to do in the list of activities", "for example Sport" in await p.inner_text("#activityDialog"))
        await press("#activityOptions button >> nth=3"); await step(4)
        check(f"guide, {kind}: notices that something was logged", await p.inner_text(box + " b") == "Logged!" and await p.locator("#guideHint").count() == 0); await until(p, free)
        await press(here); await step(5); await until(p, "document.querySelector('#dayBefore.guide-here')"); await until(p, free)
        check(f"guide, {kind}: ends in Insights at the best step for today", "Best step for today" in await p.inner_text(here))
        await press(box + " .guide-next")
        check(f"guide, {kind}: then offers an account", await p.is_visible(box + " .guide-own") and await p.locator(here).count() == 0)
        await press(box + " .guide-stay"); await p.reload(); await p.wait_for_timeout(1500)
        check(f"guide, {kind}: stays closed after that", await p.locator(box).count() == 0 and await p.is_visible("#demoGuide"))
        await press("#demoGuide"); await step(1)
        check(f"guide, {kind}: can be opened again", await p.is_visible(box))
        for n in range(2, 6): await press(box + " .guide-next"); await step(n)
        check(f"guide, {kind}: Next alone leads through it too", "/app/insights" in p.url)
        await press(box + " .guide-skip"); check(f"guide, {kind}: can be skipped", await p.locator(box).count() == 0 and await p.locator(here).count() == 0)
    # Logging before the guide has had its first look at the day counts too. The slow clock makes that moment long enough to test.
    p = await new_page(browser, errors, demo_guide=True); await p.add_init_script("const every=setInterval;window.setInterval=(f,ms,...rest)=>every(f,ms===250?3000:ms,...rest)")
    await p.goto(BASE + "app.html?demo"); await p.click(box + " .guide-next"); await p.click(here); await until(p, f"document.querySelector('{box} small').textContent==='Step 3 of 5'")
    await p.click(".slot.next-open"); await p.click("#activityOptions button >> nth=3"); await until(p, f"document.querySelector('{box} small').textContent==='Step 4 of 5'")
    check("guide: notices someone who logs at once", await p.inner_text(box + " b") == "Logged!")
    p = await new_page(browser, errors, demo_guide=True); await p.goto(BASE + "app.html?demo#goals"); await p.wait_for_timeout(1500)
    check("guide: does not get in the way on another page", await p.locator(box).count() == 0 and await p.is_visible("#demoGuide"))
    await p.click("#demoGuide"); await until(p, f"document.querySelector('{box}')"); await p.evaluate("location.hash='#goals'"); await until(p, "document.querySelector('.sidebar a[data-page=breakdown].guide-here')")
    check("guide: shows the way back from another page", True)
    for language in ("sl", "de", "es", "fr"):
        words = (ROOT / f"language-{language}.js").read_text(encoding="utf-8"); source = (ROOT / "demo-guide.js").read_text(encoding="utf-8")
        texts = [t for t in re.findall(r"(?:title: |text: |\? |: |>)'?([A-Z][^'<>`]{3,}[a-z.?!])['<]", source)] + ["Show me around", "Guide to the demo"]
        left = [t for t in texts if f"\n{t} => " not in words]; check(f"guide: every text is there in {language}", len(texts) >= 17 and not left, " / ".join(left) + f" ({len(texts)} texts)")
    p = await new_page(browser, errors, demo_guide=True); await sign_up(p, "own@example.com"); check("guide: only in the demo", await p.locator(box).count() == 0 and not await p.is_visible("#demoGuide"))
    check("no page errors (guide)", not errors, "; ".join(errors))

async def test_demo(browser):
    """The demo opens without an account, shows every part of the app, and leaves nothing behind."""
    errors = []; p = await new_page(browser, errors)
    await p.goto(BASE); await p.wait_for_timeout(500)
    await p.evaluate("localStorage.setItem('time-ledger-state-v2',JSON.stringify({role:{title:'Old copy',field:''}}))")
    before = await p.evaluate("JSON.stringify(localStorage)")
    await p.click("#tryDemo"); await p.wait_for_timeout(2500)
    check("demo: opens from the homepage without an account", "/app/dashboard?demo" in p.url and await p.is_visible("#demoBar") and await p.is_visible("#pgProfile"), p.url)
    check("demo: is full of example data", int((await profile_days(p)).replace(",", "")) >= 300 and not await p.is_visible("#importCard") and not await p.is_visible("#logoutSide"))
    order = await p.evaluate("[...document.querySelectorAll('#dashboardSections > *')].filter(n => !n.hidden).map(n => n.id)")
    check("demo: has the look of a new account", await p.evaluate("document.body.dataset.theme === window.startingLayout.theme") and [i for i in await p.evaluate("window.startingLayout.sections.filter(s => s.show).map(s => s.id)") if i in order] == [i for i in order if i != "today"] and order[:2] == ["level", "today"], str(order))
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(900)
    check("demo: Insights has its KPIs and advice", await p.locator("#execKpis .exec-tile").count() == 4 and await p.locator("#driversMore li").count() > 0 and await p.locator("#driversLess li").count() > 0)
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300); await p.click("#entryPrev")
    await p.click(".slot[data-slot='20']"); await p.fill("#activitySearch", "Music"); await p.click("#activityOptions button"); await p.wait_for_timeout(300)
    check("demo: time can be logged", "Music" in await p.get_attribute(".slot[data-slot='20']", "title"))
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(2000)
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300); await p.click("#entryPrev")
    check("demo: a new visit starts fresh", "Music" not in await p.get_attribute(".slot[data-slot='20']", "title"))
    check("demo: accounts and older copies in this browser stay as they were", {k: v for k, v in json.loads(await p.evaluate("JSON.stringify(localStorage)")).items() if not k.endswith(":demo") and k != "life-alpha-insights"} == json.loads(before))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(500)
    wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("phone: the demo fits the screen", wide <= 1, f"{wide}px too wide")
    # The home page loads anew here, which takes longer on a busy machine.
    await p.click("#demoBar a")
    try: await p.wait_for_selector("#nameRow", state="visible", timeout=10000)
    except Exception: pass
    check("demo: leads to creating an account", await p.is_visible("#nameRow"))
    check("no page errors (demo)", not errors, "; ".join(errors))

async def test_home_message(browser):
    """The home page says what LifeAlpha answers, and links to a privacy page that matches the access rules."""
    errors = []; p = await new_page(browser, errors)
    await p.goto(BASE); await p.wait_for_timeout(500)
    check("home: three steps", await p.locator(".steps .feature h3").all_inner_texts() == ["1. Track", "2. Understand", "3. Improve"])
    order = await p.evaluate("[...document.querySelectorAll('main>section')].map(s=>s.id).filter(id=>id!=='quotes')")
    check("home: value first, then the app, its benefits, the character, free tools, privacy and the account", order == ["assessment", "features", "benefits", "showcase", "tools", "privacy", "account"], str(order))
    for width in (320, 390, 700, 768, 1300):
        await p.set_viewport_size({"width": width, "height": 860})
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"home: fits a screen of {width}", wide <= 1, f"{wide}px too wide")
    await p.click("footer a[href='/privacy']"); await p.wait_for_timeout(500)
    text = await p.inner_text("main")
    check("privacy: says what is stored, who sees it and what the limits are", all(word in text for word in ("Your time log", "The Admin page", "Google Firebase", "not end-to-end encrypted", "Open Library")), text[:200])
    # What the page promises about the time log is what the access rules say.
    rules = (ROOT / "firestore.rules").read_text()
    check("privacy: only the owner reads the time log", re.search(r"match /private/\{docId\} \{\s*allow read, delete: if isOwner\(uid\);\s*allow create, update: if isOwner\(uid\) && docId in \[[^\]]*\];\s*\}", rules))
    await p.set_viewport_size({"width": 390, "height": 860})
    check("phone: the privacy page fits", await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 1)
    await p.click("header a"); await p.wait_for_timeout(500)
    check("privacy: leads back to the home page", await p.is_visible(".steps"))
    check("no page errors (home message)", not errors, "; ".join(errors))

async def test_data_quality(browser):
    """How complete the log is stands beside the star graph, not in it."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "quality@example.com")
    async def fill(back):
        """Fully log the days that lie this many days back."""
        await p.evaluate("""back=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}'),now=new Date(),t=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/864e5;
          s.slots=Object.fromEntries(back.map(n=>[t-n,'N'.repeat(16)+'C'.repeat(32)]));s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", back)
        await p.reload(); await p.wait_for_timeout(1800); await pick_day(p, "#progressToday")
        return await p.inner_text("#pgQuality"), "low" in await p.get_attribute("#pgQuality", "class")
    got = await fill(list(range(1, 21)))
    check("quality: today does not count against the log while it is open", got == ("13 of 13 days logged", False), str(got))
    got = await fill([1, 2, 5, 20])
    check("quality: missing days are named", got == ("3 of 13 days logged", True), str(got))
    names = [t.split(" · ")[0] for t in await p.evaluate("[...document.querySelectorAll('#pgRadar text title')].map(n=>n.textContent)")]
    check("quality: the graph only has life areas", "Time log" not in names and "Sleep" in names and len(names) == 8, str(names))
    await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(300); await p.fill("#starTimeLog", "1"); await p.click("#starForm [type=submit]")
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    check("quality: the goal for it decides the colour", "low" not in await p.get_attribute("#pgQuality", "class"))
    check("no page errors (quality)", not errors, "; ".join(errors))

async def test_how_calculated(browser):
    """The explanation of the numbers agrees with how the app calculates them."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "how@example.com")
    await p.evaluate("""()=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}');s.slots={20000:'N'.repeat(16)+'C'.repeat(18)+'K'.repeat(4)+'O'.repeat(10)};s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""")
    await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("location.hash='#ratings'"); await p.wait_for_timeout(400)
    shown = await p.inner_text("#ratingTable tbody"); await p.click("#ratingsView .how-open")
    text = await p.inner_text("#howDialog"); example = re.search(r"= ([\d.]+%)\.", text).group(1)
    check("how: the example has the rating the app gives that day", example in shown, f"{example} {shown}")
    check("how: opens at the top", await p.evaluate("document.querySelector('#howDialog').scrollTop") == 0)
    points = await p.locator("#howPoints dd").all_inner_texts()
    check("how: lists every activity by what it adds", "Work" in points[0] and "Gaming" in points[1] and "Sleep" in points[1] and "Meals" in points[2] and sum(len(x.split(", ")) for x in points) == 17, str(points))
    ranks, drivers = (ROOT / "ranks.js").read_text(), (ROOT / "drivers.js").read_text()
    check("how: the numbers of days are the ones in the code", "const placement = 14 " in ranks and "14 full days" in text and "const GROUP = 30 " in drivers and "At least 30 days" in text and "1 fully logged day" in text)
    check("how: says that a link is no cause", "not what causes what" in text)
    await p.set_viewport_size({"width": 390, "height": 844})
    check("phone: the explanation fits", await p.evaluate("document.querySelector('#howDialog').scrollWidth<=document.querySelector('#howDialog').clientWidth+1"))
    await p.click("#closeHow"); await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(300); await p.click("#insightsView .how-open")
    check("how: opens from Insights too", await p.is_visible("#howTitle"))
    check("no page errors (how)", not errors, "; ".join(errors))

async def test_two_devices(browser):
    """Two open copies of one account keep each other's changes, also when one of them was closed or offline."""
    errors = []; p = await by_year(browser, errors); await sign_up(p, "two@example.com")
    # The second device: the same account and the same server, but its own browser storage for everything the app itself keeps.
    q = await p.context.new_page(); q.on("pageerror", lambda e: errors.append(str(e)[:200])); q.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await q.add_init_script("""(()=>{const own={},L=Storage.prototype,[get,set,del]=[L.getItem,L.setItem,L.removeItem],mine=k=>k.startsWith('time-ledger')&&'device2:'+k;
      L.getItem=function(k){return get.call(this,mine(k)||k)};L.setItem=function(k,v){return set.call(this,mine(k)||k,v)};L.removeItem=function(k){return del.call(this,mine(k)||k)}})()""")
    async def ready(page):
        await page.wait_for_timeout(1500); await page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash='#entry'"); await page.wait_for_timeout(300)
    await q.goto(BASE + "app.html"); await ready(q); await ready(p)
    async def log(page, slot, name):
        await page.bring_to_front(); await page.click(f".slot[data-slot='{slot}']"); await page.fill("#activitySearch", name); await page.click("#activityOptions button"); await page.wait_for_timeout(200)
    async def account():
        return await p.evaluate(HELD)
    async def slots():
        return next(iter((await account())["slots"].values()), "")
    await log(p, 4, "Work"); await p.wait_for_timeout(3000); await log(q, 8, "Sport"); await q.wait_for_timeout(3000)
    check("two devices: both entries of one day are kept", [(await slots())[i] for i in (4, 8)] == ["C", "D"], await slots())
    check("two devices: says that there is something new", await q.is_visible("#otherDevice"))
    await log(q, 9, "Sport"); await q.wait_for_timeout(3000); await log(p, 5, "Work"); await p.wait_for_timeout(3000)
    check("two devices: later entries keep them too", (await slots())[4:10] == "CC--DD", await slots())
    await q.bring_to_front(); await q.click("#showOther"); await ready(q)
    check("two devices: one tap shows them", "Work" in await q.get_attribute(".slot[data-slot='4']", "title") and not await q.is_visible("#otherDevice"))
    # Clearing on one device is a change as well, and the other device must not bring the time back.
    await log(q, 8, "Family"); await q.click(".slot[data-slot='9']"); await q.click("#clearSlots"); await q.wait_for_timeout(3000)
    await log(p, 20, "Music"); await p.wait_for_timeout(3000)
    check("two devices: changed and cleared times stay so", (await slots())[4:10] == "CC--G-" and (await slots())[20] == "M", await slots())
    # Offline: q cannot reach the account, is closed, and opens again after p saved something else.
    await q.evaluate("window.__ledgerFakeBackend.loadLedger=window.__ledgerFakeBackend.saveLedger=async()=>{throw Object.assign(new Error('unavailable'),{code:'unavailable'})};0")
    await log(q, 30, "Reading"); await q.wait_for_timeout(3000)
    check("two devices: offline says that it is not saved", "Not saved" in await q.inner_text("#sidebarSync"), await q.inner_text("#sidebarSync"))
    await log(p, 31, "Work"); await p.wait_for_timeout(3000)
    await q.goto(BASE + "app.html"); await ready(q); await q.wait_for_timeout(3000)
    check("two devices: what was entered offline is merged on the next visit", [(await slots())[i] for i in (4, 30, 31)] == ["C", "E", "C"], await slots())
    # The rules of the merge itself.
    merged = await p.evaluate("""()=>{const o={activities:[{code:'1.01'},{code:'2.01'}],slots:{5:'A'.repeat(48)}},day=(c,i)=>'-'.repeat(i)+c+'-'.repeat(47-i),m=(b,x,y)=>mergeLedgers.merge(b,x,y,o);
      const base={slots:{},focusEdits:{7:[1,null,null]},goals:[{a:1},{a:2}],progress:{checked:[1,2],rules:{xp:[0,5]}},groupNames:{}};
      const mine={...base,additions:[{code:'1.02',name:'Chess'}],slots:{9:day('C',1),5:'B'+'A'.repeat(47)},focusEdits:{7:[1,null,8]},goals:[{a:1},{a:2},{a:3}],progress:{checked:[1,2,3],rules:{xp:[0,5]}},groupNames:{x:'X'}};
      const theirs={...base,additions:[{code:'1.02',name:'Roses'}],slots:{9:day('C',2),5:'A'.repeat(47)+'B'},focusEdits:{7:[4,null,null]},goals:[{a:2}],progress:{checked:[1,2,4],rules:{xp:[0,9]}},groupNames:{y:'Y'}};
      const r=m(base,mine,theirs);return {add:r.additions.map(a=>a.code+a.name),nine:r.slots[9].slice(0,4),five:r.slots[5][0]+r.slots[5][47]+r.slots[5][20],focus:r.focusEdits[7],goals:r.goals.map(g=>g.a),checked:r.progress.checked,xp:r.progress.rules.xp,names:r.groupNames}}""")
    check("two devices: new activities of both get their own place", merged["add"] == ["1.02Chess", "1.03Roses"] and merged["nine"] == "-CD-", str(merged))
    check("two devices: imported days, discipline, goals and settings merge", merged["five"] == "BBA" and merged["focus"] == [4, None, 8] and merged["goals"] == [2, 3] and merged["checked"] == [1, 2, 3, 4] and merged["xp"] == [0, 9] and merged["names"] == {"x": "X", "y": "Y"}, str(merged))
    check("no page errors (two devices)", not errors, "; ".join(errors))

async def test_balance(browser):
    """The balance score rewards reached goals only: sleeping less or working more never raises it, and the daily rating stays."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "balance@example.com")
    async def score(sleep, work):
        await fill_days(p, "i=>i&&i<30?'N'.repeat(%d)+'C'.repeat(%d)+'DBEGG'+'K'.repeat(6)+'O'.repeat(%d):null" % (2 * sleep, 2 * work, 48 - 2 * sleep - 2 * work - 11))
        await go_to(p, "#insights"); return int(await p.inner_text("#balanceScore .balance-number strong")), await p.inner_text("#balanceScore")
    normal, short, none = await score(8, 8), await score(6, 10), await score(4, 12)
    areas = [n.strip() for n in await p.locator("#balanceScore .balance-areas>div>span").all_inner_texts()]; check("balance: the score is back with its six areas and twelve weeks", areas == ["Execution", "Discipline", "Recovery", "Development", "Family", "Physical"] and await p.is_visible("#balanceScore .balance-ring") and await p.locator("#balanceWeeks>div").count() == 12, str(areas))
    check("balance: it is the only score of its kind in Insights", await p.locator(".balance-ring").count() == 1 and "Balance score" in await p.inner_text("#insightJump") and "Goal score" not in await p.inner_text("#insights, #insightsView, main"))
    check("balance: less sleep and more work lower it", normal[0] > short[0] > none[0], str((normal, short, none)))
    await go_to(p, "#ratings"); check("balance: the daily rating keeps its formula", "131.3%" in await p.inner_text("#ratingTable tbody"), (await p.inner_text("#ratingTable tbody"))[:200])
    # The numbers by hand: sleep 4 of 8 h, or as the goal says.
    sums = await p.evaluate("""()=>{const row=day=>({day,work:4,sleep:6,learning:.5,reading:.5,family:1,sport:1,discipline:100}),facts={goal:k=>({workCreation:56,learning:7,reading:7,family:14,sport:7}[k]),sleepGoal:()=>8,disciplineGoal:()=>200,energy:()=>null,result:()=>null,dayOff:()=>false};
      const rows=[1,2,3,4,5,6,7].map(row),w=lifeBalance.week(facts,rows,7);return [w,lifeBalance.total(w,null),lifeBalance.total(w,{execution:0,discipline:0,recovery:1,development:0,family:0,physical:0}),lifeBalance.week(facts,rows.slice(0,3),7)]}""")
    check("balance: equals the sum by hand", sums[0] == {"execution": .5, "discipline": .5, "recovery": .75, "development": .5, "family": .5, "physical": 1} and abs(sums[1] - 60) < 1e-9 and abs(sums[2] - 75) < 1e-9 and sums[3] is None, str(sums))
    cover = await p.evaluate("""()=>{const few={execution:null,discipline:null,recovery:1,development:null,family:null,physical:null},only={execution:0,discipline:0,recovery:1,development:0,family:0,physical:0},c=(s,w)=>lifeBalance.coverage(s,w);return [lifeBalance.total(few,null),c(few,null),c({...few,execution:1},only),c(null,null).known]}""")
    check("balance: 100 from one area says that five are missing", cover[0] == 100 and cover[1]["known"] == 1 and cover[1]["of"] == 6 and cover[1]["missing"][0] == "Execution" and cover[2] == {"of": 1, "known": 1, "missing": []} and cover[3] == 0, str(cover))
    await go_to(p, "#insights"); note = await p.evaluate("[document.getElementById('balanceCover').hidden,document.getElementById('balanceCover').innerText]")
    shown = await p.locator("#balanceScore .balance-areas b").all_inner_texts(); check("balance: provisional exactly while an area has no data", note[0] == ("–" not in shown) and (note[0] or "Provisional" in note[1]), f"{note} {shown}")
    felt = await p.evaluate("""()=>{const facts={goal:()=>14,sleepGoal:()=>8,disciplineGoal:()=>200,energy:()=>5,result:()=>4,dayOff:()=>false};
      const w=lifeBalance.week(facts,[1,2,3,4,5,6,7].map(day=>({day,work:1,sleep:4,learning:0,reading:0,family:0,sport:0,discipline:null})),7);return [w.execution,w.recovery]}""")
    check("balance: what got done and the morning energy count too", felt == [.75, .75], str(felt))
    await go_to(p, "#insights"); await p.click(".balance-more summary")
    for key in ("execution", "discipline", "development", "family", "physical"): await p.fill(f"[data-weight={key}]", "0")
    await p.click("#balanceForm [type=submit]"); await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#insights")
    check("balance: own weights are kept", int(await p.inner_text("#balanceScore .balance-number strong")) < 70 and await p.input_value("[data-weight=execution]") == "0", await p.inner_text("#balanceScore"))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the balance score fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (balance)", not errors, "; ".join(errors))



async def test_experiments(browser):
    """An experiment compares its days with as many before, and only calls a clear difference a success."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "try@example.com")
    run = lambda i, name, measure: "{id:'%s',name:'%s',start:t-28,days:28,measure:'%s'}" % (i, name, measure)
    body = "(i=>{const f=i=>i&&i<=56?'N'.repeat(i%%2?15:16)+'C'.repeat(i<=28?20:12)+'K'.repeat(i<=28?6:2)+'O'.repeat(i%%2?1:0)+'O'.repeat(i<=28?6:18):null;f.state=t=>({experiments:[%s,{id:'x',name:'Bad',start:'y'}]});return f})()" % ",".join([run('a', 'Work first', 'productive'), run('b', 'More screens', 'screens'), run('c', 'Same nights', 'sleep')])
    await fill_days(p, body); await go_to(p, "#goals")
    text = {name: await p.locator("#experimentList li", has_text=name).inner_text() for name in ("Work first", "More screens", "Same nights")}
    check("experiments: a clear gain worked, with the days behind it", "Better during" in text["Work first"] and "6.0 h before, 10.0 h during (+4.0 h), from 28 and 28 full days" in text["Work first"], str(text))
    check("experiments: more screen time is no success, and equal nights are no difference", "Worse during" in text["More screens"] and "No clear difference" in text["Same nights"], str(text))
    check("experiments: broken entries are left out", await p.locator("#experimentList li").count() == 3)
    await p.click("#experimentForm [type=submit]"); check("experiments: asks what to try", "Write down" in await p.inner_text("#experimentNote"))
    await p.fill("#experimentName", "Read <b>before</b> sleep"); await p.click("#experimentForm [type=submit]")
    first = p.locator("#experimentList li").first
    check("experiments: a new one starts today and waits", "Read <b>before</b> sleep" in await first.inner_text() and "Day 1 of 7" in await first.inner_text(), await first.inner_text())
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#goals"); await p.locator("#experimentList [data-remove=c]").click()
    check("experiments: are kept, and can be removed", await p.locator("#experimentList li").count() == 3 and "Day 1 of 7" in await p.inner_text("#experimentList"))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the experiments fit", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (experiments)", not errors, "; ".join(errors))



async def test_faster_logging(browser):
    """The usual weekday, templates and blocks fill open times only, and can be undone."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "fast@example.com")
    usual = "N" * 16 + "C" * 16 + "O" * 16
    slots = lambda back: p.evaluate("n=>{const s=JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots,d=new Date();return s[Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5-n]??''}", back)
    await fill_days(p, "i=>i>1&&i<60?'N'.repeat(16)+'C'.repeat(16)+(i%14<7?'O':'K').repeat(4)+'O'.repeat(12):null"); await go_to(p, "#entry"); await p.click("#entryPrev")
    await p.click(".slot[data-slot='20']"); await p.fill("#activitySearch", "Sport"); await p.click("#activityOptions button"); await p.wait_for_timeout(200)
    await p.click("#fillUsual"); await p.wait_for_timeout(300); got = await slots(1); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    check("fast: the usual weekday fills what is open", got[:16] == "N" * 16 and got[20] == "D" and got[16:20] == "CCCC" and got[36:] == "O" * 12, got)
    await p.click("#entryUndo"); check("fast: can be undone", (await slots(1)).count("-") == 47, await slots(1))
    # A template of the day before, used on this one.
    await p.click("#entryPrev"); await p.select_option("#dayTemplate", "save"); await p.fill("#templateName", "Office <day>"); await p.click("#templateForm [type=submit]"); await p.click("#entryNext")
    await p.select_option("#dayTemplate", label="Office <day>"); await p.wait_for_timeout(300); got = await slots(1); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    check("fast: a template fills the day", "-" not in got and got[20] == "D" and got[:16] == "N" * 16, got)
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#entry")
    check("fast: templates are kept", "Office <day>" in await p.inner_text("#dayTemplate"))
    await p.select_option("#dayTemplate", label="Remove Office <day>"); check("fast: templates can be removed", "Office" not in await p.inner_text("#dayTemplate"))
    # Blocks, also over midnight, on a day long ago.
    await p.evaluate("(()=>{const d=document.querySelector('#entryDate');d.value='2020-05-05';d.dispatchEvent(new Event('change',{bubbles:true}))})()")
    await p.click("#quickLog summary"); await p.click("#quickFill"); await p.wait_for_timeout(300)
    got = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots['18387']")
    check("fast: blocks fill a day, sleep on both ends", got == "N" * 14 + "----" + "C" * 6 + "--" + "C" * 8 + "--" + "GGGG" + "------" + "NN", got)
    # Back after five days.
    await fill_days(p, "i=>i>5&&i<60?'%s':null" % usual); await go_to(p, "#breakdown")
    check("fast: welcomes back without blame", await p.is_visible("#welcomeBack") and "Good to see you again" in await p.inner_text("#welcomeBack"))
    await p.click("#backFill"); await p.wait_for_timeout(500)
    check("fast: fills the open days", [await slots(n) for n in (1, 5)] == [usual, usual] and await slots(0) == "" and "Filled 5 days" in await p.inner_text("#welcomeBack"), await p.inner_text("#welcomeBack"))
    await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await p.click("#backUndo"); check("fast: and takes that back", await slots(1) == "")
    await p.set_viewport_size({"width": 390, "height": 844}); await go_to(p, "#entry"); await p.click("#quickLog summary")
    check("phone: quick entry fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (fast)", not errors, "; ".join(errors))



async def test_entry_shortcuts(browser):
    """One-tap activities, usual blocks that wait for a yes, any recent day, and undo and redo in several steps."""
    errors = []; p = await new_page(browser, errors); await p.clock.set_fixed_time(datetime.datetime(2026, 12, 18, 14, 40)); await sign_up(p, "shortcuts@example.com")   # a Friday
    base = (datetime.date(2026, 12, 18) - datetime.date(1970, 1, 1)).days
    day = lambda back: p.evaluate("d=>JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots?.[d]??'-'.repeat(48)", str(base - back))
    chip = lambda name: p.locator("#oftenUsed .btn", has_text=name); status = lambda: p.inner_text("#entryStatus")
    async def close(): await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    async def drag(a, b):
        await p.evaluate("document.querySelector('#entrySlots').scrollIntoView({block:'center',behavior:'instant'})"); boxes = [await p.locator(f".slot[data-slot='{i}']").bounding_box() for i in (a, b)]; (x, y), (u, v) = [(k["x"] + k["width"] / 2, k["y"] + k["height"] / 2) for k in boxes]
        await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(u, v, steps=3); await p.mouse.up()
    await go_to(p, "#entry"); check("shortcuts: a new account has eight usual activities and no guesses", await p.locator("#oftenUsed .btn").count() == 8 and not await p.is_visible("#usualBlocks"))
    await p.click("#entryPrev"); await chip("Work").click(); await drag(18, 21)
    check("shortcuts: a pressed activity fills what is dragged, without the list", await day(1) == "-" * 18 + "CCCC" + "-" * 26 and not await p.locator("dialog[open]").count(), await day(1))
    await p.click(".slot[data-slot='30']"); await chip("Sleep").click(); await drag(0, 11); await chip("Sleep").click(); await p.click(".slot[data-slot='40']")
    check("shortcuts: pressed again, the list opens as before, with the usual ones first", await p.evaluate("document.querySelector('#activityDialog').open&&document.querySelector('#activityOptions h3').textContent==='Often used'") and (await day(1)).count("N") == 12, await day(1)); await p.click("#cancelActivity")
    full = await day(1)
    for _ in range(3): await p.click("#entryUndo")
    check("shortcuts: three changes can be undone", await day(1) == "-" * 48 and await p.is_disabled("#entryUndo")); await p.click("#entryRedo"); check("shortcuts: and done again", (await day(1)).count("C") == 4 and "Redid" in await status(), await status())
    await p.keyboard.press("Control+Shift+z"); await p.keyboard.press("Control+y"); check("shortcuts: with the keyboard too", await day(1) == full and await p.is_disabled("#entryRedo"), await day(1)); await p.keyboard.press("Control+z"); check("shortcuts: Ctrl+Z takes one back", (await day(1)).count("N") == 0)
    await chip("Meals").click(); await p.click(".slot[data-slot='24']"); check("shortcuts: a new change ends what could be redone", await p.is_disabled("#entryRedo")); await p.keyboard.press("Escape"); check("shortcuts: Escape puts the activity down", await p.locator("#oftenUsed [aria-pressed=true]").count() == 0)
    await until(p, "document.querySelector('#entrySync').dataset.state==='saved'")
    # Five office days: what they share is offered, and only what is pressed is filled in.
    await fill_days(p, "i=>i>1&&i<8?'N'.repeat(14)+'O'.repeat(2)+'C'.repeat(i%2?16:20)+'K'.repeat(i%2?16:12):null"); await go_to(p, "#entry"); await p.click("#entryToday"); await p.click("#entryPrev")
    offered = await p.locator("#usualList .btn").all_inner_texts(); check("shortcuts: usual blocks are offered one by one", [" ".join(x.split()) for x in offered] == ["Sleep 00:00–07:00", "Meals 07:00–08:00", "Work 08:00–16:00", "Screen activity 18:00–24:00"], str(offered))
    check("shortcuts: nothing is filled in by itself", await day(1) == "-" * 48); await p.locator("#usualList .btn", has_text="Work").click()
    check("shortcuts: one press fills one block", await day(1) == "-" * 16 + "C" * 16 + "-" * 16 and await p.locator("#usualList .btn").count() == 3, await day(1))
    days = await p.locator("#copyDay option").all_inner_texts(); check("shortcuts: any recent day can be copied", len(days) == 6 and days[1].startswith("Tuesday · 15 Dec 2026"), str(days))
    await p.select_option("#copyDay", index=1); check("shortcuts: into the open times only", "-" not in await day(1) and (await day(1))[16:32] == "C" * 16 and "15 Dec 2026" in await status(), await day(1)); await close()
    await p.click("#entryUndo"); check("shortcuts: undo takes the copy back and keeps the block", await day(1) == "-" * 16 + "C" * 16 + "-" * 16, await day(1)); await p.click("#entryToday"); check("shortcuts: today is offered only what has passed", all(t.split("–")[-1].strip() <= "14:30" for t in await p.locator("#usualList .btn").all_inner_texts()))
    check("no page errors (shortcuts)", not errors, "; ".join(errors)); await p.context.close()
    # A phone, a day from nothing: one tap for the activity, one hold and drag for its times.
    p = await new_page(browser, errors, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True); await p.clock.set_fixed_time(datetime.datetime(2026, 12, 18, 14, 40)); await sign_up(p, "thumb@example.com"); await go_to(p, "#entry"); await p.tap("#entryPrev")
    await chip("Sleep").tap(); await p.tap(".slot[data-slot='2']"); await p.tap(".slot[data-slot='3']"); check("phone: with an activity pressed every tap fills", (await day(1))[:5] == "--NN-" and not await p.is_visible("#entryPicked"), await day(1))
    await chip("Sleep").tap(); await p.tap(".slot[data-slot='5']"); await p.tap(".slot[data-slot='6']"); await chip("Work").tap(); check("phone: selected times take one tap", (await day(1))[:8] == "--NN-CC-" and await p.locator("#oftenUsed [aria-pressed=true]").count() == 0, await day(1))
    await p.evaluate("document.querySelector('.slot[data-slot=\"11\"]').scrollIntoView({block:'center',behavior:'instant'})"); top = await p.evaluate("document.querySelector('.often-used').getBoundingClientRect().top"); check("phone: the activities stay in reach while scrolling, and the page fits", 0 <= top < 400 and await p.evaluate("document.documentElement.scrollWidth<=innerWidth"), str(top))
    check("no page errors (shortcuts on a phone)", not errors, "; ".join(errors))


async def test_easier(browser):
    """The phone menu, the three views, and cards and graphs without a mouse."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(2500)
    async def go(page): await p.evaluate("h=>location.hash=h", page); await p.wait_for_timeout(400)
    bar = "a=>document.querySelector('#phoneBar [aria-current]')?.textContent.trim()"
    check("phone: the menu is at the bottom", await p.is_visible("#phoneBar") and await p.evaluate(bar) == "Dashboard" and await p.evaluate("innerHeight-document.querySelector('#phoneBar').getBoundingClientRect().bottom") < 60)
    await p.click("#phoneBar .phone-log"); await p.wait_for_timeout(300); check("phone: one tap opens the log", await p.is_visible("#entrySlots") and await p.evaluate(bar) == "Log time")
    await go("#insights"); await p.wait_for_timeout(900); await p.evaluate("scrollTo(0,document.body.scrollHeight)"); await p.wait_for_timeout(200)
    check("phone: the menu covers no content", await p.evaluate("(()=>{const m=document.querySelector('#insightsView').getBoundingClientRect(),b=document.querySelector('#phoneBar').getBoundingClientRect();return m.bottom<=b.top+1&&document.documentElement.scrollWidth<=innerWidth+1})()"))
    await p.set_viewport_size({"width": 1300, "height": 860}); await p.wait_for_timeout(200)
    check("easier: no phone menu on a computer, but Log time on every page", not await p.is_visible("#phoneBar") and await p.is_visible(".side-log"))
    count = lambda: p.evaluate("[...document.querySelectorAll('#execReport>section')].filter(s=>s.offsetHeight).length"); full = await count(); await p.click("#openLayout"); seen = []
    for view in ("standard", "essentials", "everything"): await p.select_option("#layoutView", view); await p.wait_for_timeout(200); seen.append(await count())
    check("easier: three views show more or less", full == seen[2] > seen[0] > seen[1] >= 3, str((full, seen)))
    await p.click("#layoutDone")
    await p.focus("#trend"); await p.keyboard.press("ArrowLeft"); one = await p.inner_text("#chartTip")
    for _ in range(6): await p.keyboard.press("ArrowLeft")
    two = await p.inner_text("#chartTip"); check("keyboard: arrow keys read the graph", one and two and one != two, one + " / " + two)
    await p.keyboard.press("Escape"); check("keyboard: Escape closes the values", not await p.is_visible("#chartTip"))
    await go("#breakdown"); await p.focus("#streaks"); await p.keyboard.press("Enter"); await p.wait_for_timeout(500)
    check("keyboard: Enter opens the page of a card", await p.is_visible("#goalsView"))
    # An account keeps its view.
    q = await new_page(browser, errors); await sign_up(q, "view@example.com"); await q.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await q.click("#openLayout"); await q.select_option("#layoutView", "essentials"); await q.click("#layoutDone"); await q.wait_for_timeout(500); await q.reload(); await q.wait_for_timeout(1500)
    check("easier: the view is kept", await q.evaluate("document.body.dataset.view") == "essentials" and not await q.is_visible("#layoutNav a[data-page='ratings']"))
    check("no page errors (easier)", not errors, "; ".join(errors))



async def test_review(browser):
    """The weekly and monthly review: figures against the period before, answers that stay, patterns and milestones.
    On a Sunday the week that ends today is reviewed, on other days the one before."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "review@example.com"); await go_to(p, "#insights")
    check("review: hidden without a logged day", not await p.is_visible("#reviewBlock"))
    await fill_days(p, """(()=>{const f=(i,t)=>{const d=f.sunday?i+1:i;if(!d||d>84)return null;const m=t-(new Date(t*864e5).getUTCDay()+6)%7;return m>=f.now-7?'N'.repeat(16)+'C'.repeat(20)+'H'.repeat(12):'N'.repeat(16)+'C'.repeat(16)+'H'.repeat(16)};
      const n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;f.sunday=!new Date(t*864e5).getUTCDay();f.now=t-(new Date(t*864e5).getUTCDay()+6)%7+(f.sunday?7:0);
      f.state=()=>({reviews:Object.fromEntries([9,8,7,6,5,4,3,2].map(w=>['w'+(f.now-7*w),{barriers:w>5?{phone:true}:w<4?{tired:true}:{plan:w===4},rest:2}]))});return f})()""")
    await go_to(p, "#insights")
    figures = await p.inner_text("#reviewFigures")
    check("review: the week against the week before", "10 h" in figures and "+2 h" in figures.replace("\u202f", " ") and "7 fully logged days" in await p.inner_text("#reviewDays"), figures)
    text = await p.inner_text("#reviewPatterns"); check("review: names what comes back, and what is behind you", "Too little sleep got in the way in 2 of the last 8" in text and "Phone and screens is behind you" in text, text)
    check("review: the next milestone", "84 days logged · 6 to the 90-day" in await p.inner_text("#milestoneText"), await p.inner_text("#milestoneText"))
    rating = await p.evaluate("document.querySelector('#reviewFigures b').textContent")
    await p.fill("[name=proud]", "Finished <b>the</b> plan"); await p.fill("[name=change]", "Phone away <i>at nine</i>"); await p.check("[name=family][value='3']", force=True); await p.check("[value=work][name=barrier]", force=True); await p.select_option("#reviewFocus", "sleep"); await p.click("#reviewForm .primary")
    check("review: saved, and the rating is the same", "Saved" in await p.inner_text("#reviewStatus") and await p.evaluate("document.querySelector('#reviewFigures b').textContent") == rating)
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#insights")
    check("review: is kept", await p.input_value("[name=proud]") == "Finished <b>the</b> plan" and await p.is_checked("[name=family][value='3']") and await p.is_checked("[value=work][name=barrier]"))
    await p.click("#reviewEarlier"); check("review: earlier weeks have their own answers", await p.input_value("[name=proud]") == "" and not await p.is_checked("[value=work][name=barrier]") and await p.is_checked("[value=tired][name=barrier]"))
    await p.click("#reviewMonth"); check("review: a month as well", "month before" in await p.inner_text("#reviewDays") or "No fully logged" in await p.inner_text("#reviewFigures"))
    await go_to(p, "#breakdown"); text = await check_in(p); check("review: the goal put first stands in the daily input", "First this week: Sleep · Phone away <i>at nine</i>" in text, text[:200]); await p.click("#closeCheckin")
    await p.set_viewport_size({"width": 390, "height": 844}); await go_to(p, "#insights"); await p.wait_for_timeout(300)
    check("phone: the review fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (review)", not errors, "; ".join(errors))



async def test_weekly_answers(browser):
    """The weekly review says what changed and why, one or two choices are kept, and the week after shows what became of them."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "answers@example.com")
    # Seven weeks: sleep was chosen for the last one and rose, reading was chosen and stayed away, sport had reached its goal before and slipped.
    await fill_days(p, """(()=>{const n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5,wd=(new Date(t*864e5).getUTCDay()+6)%7,m=t-wd-(wd===6?0:7);
      const f=i=>{const d=t-i;if(!i&&wd!==6||d<m-42||d>m+6)return null;const last=d>=m;return 'N'.repeat(last?16:13)+'C'.repeat(16)+'D'.repeat(last?0:2)+'K'.repeat(4)+'O'.repeat(last?12:13)};
      f.state=()=>({reviews:{['w'+(m-7)]:{focus:'sleep',focus2:'reading'},['w'+(m-14)]:{focus:'sport',focus2:'sport'}}});return f})()"""); await go_to(p, "#insights")
    part = lambda title: p.locator("#weekAnswers section", has=p.locator("h3", has_text=title)).inner_text()
    past = await part("What you chose"); check("weekly: the choices of the week before, with what became of them", re.search(r"Sleep\s+6\.5 → 8 h · (Goal reached|Better than)", past) and re.search(r"Reading\s+0 → 0 h · No change", past) and "2 of 3 choices" in past, past)
    up, down, why = await part("improved"), await part("got worse"), await part("contributed")
    check("weekly: what improved and what got worse", "Sleep" in up and "Sport" in down and "Sport" not in up, up + down); check("weekly: no reason is made up", "None of your known habits" in why, why)
    check("weekly: goals reached and percent", re.search(r"Goals reached\s+\d of \d", await p.inner_text("#reviewFigures")) and "+1.5 h · +23%" in await p.inner_text("#reviewFigures"), await p.inner_text("#reviewFigures"))
    offer = p.locator("[data-choose]"); check("weekly: up to three things to change", 2 <= await offer.count() <= 3 and "more a day" in await part("change next week"), await part("change next week"))
    await p.fill("[name=proud]", "Kept"); keys = [await offer.nth(i).get_attribute("data-choose") for i in (0, 1)]
    for key in keys: await p.click(f"[data-choose={key}]")
    check("weekly: two choices at most, and the words stay", await p.locator("[data-choose][aria-pressed=true]").count() == 2 and await p.locator("[data-choose][aria-pressed=false]:not(:disabled)").count() == 0 and await p.input_value("[name=proud]") == "Kept" and [await p.input_value("#reviewFocus"), await p.input_value("#reviewFocus2")] == keys)
    await p.wait_for_timeout(2900); await p.reload(); await until(p, "document.querySelectorAll('[data-choose][aria-pressed=true]').length===2")
    await p.click(f"[data-choose={keys[0]}]"); check("weekly: a choice can be taken back", [await p.input_value("#reviewFocus"), await p.input_value("#reviewFocus2")] == [keys[1], ""])
    # A reason has to be a known habit that changed on two days or more, in the direction of the result.
    found = await p.evaluate("""()=>{const day=(d,x)=>({day:d,x}),days=[...Array(14)].map((_,i)=>day(i,i>=9?1:0)),f={name:'early',value:d=>d.x},link=change=>({factor:f,side:{high:1,low:0},key:'productive',change,t:5});
      const run=(change,way)=>lifeWeekly.contributed([{key:'productive',way}],[link(change)],days,7).map(c=>[c.now,c.before,c.way]);return [run(9,1),run(9,-1),run(-9,-1),run(9,0)]}""")
    check("weekly: what contributed points the same way", found == [[[5, 0, 1]], [], [[5, 0, -1]], []], str(found))
    await p.click("#reviewMonth"); check("weekly: a month has no weekly answers", not await p.is_visible("#weekAnswers")); await p.click("#reviewWeek")
    for code in ("sl", "de", "es", "fr"):
        await p.evaluate("c=>{lifeLanguage.missing.clear();lifeLanguage.choose(c)}", code); await p.wait_for_timeout(400); left = await p.evaluate("[...lifeLanguage.missing]")
        check(f"weekly: everything is translated ({code})", not [t for t in left if t not in ("Test User", "LifeAlpha", "akorsic", "Excel", "JSON API") and not t.startswith("— ")], str(left[:6]))
    await p.set_viewport_size({"width": 390, "height": 844}); check("weekly: fits a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (weekly)", not errors, "; ".join(errors)); await p.close()

async def test_outcomes(browser):
    """Results counted next to an activity: per hour, against the period before, never part of the rating, and nothing is lost between devices."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "outcomes@example.com")
    await fill_days(p, "i=>i>0&&i<=70?'N'.repeat(16)+'C'.repeat(20)+'E'.repeat(2)+'O'.repeat(10):null"); await go_to(p, "#insights"); rating = await p.inner_text("#dayBefore") + await p.evaluate("document.querySelector('#reviewFigures').textContent")
    box = p.locator("#outcomesBody"); check("outcomes: says what it is for", "Hours say how long" in await box.inner_text())
    await p.click("#outcomeNew summary"); await p.fill("#outcomeForm [name=name]", "Pages <b>"); await p.select_option("#outcomeForm [name=activity]", "1.05"); await p.click("#outcomeForm .btn"); card = p.locator(".outcomes>li")
    check("outcomes: a new one waits for its first number", "Pages <b>" in await card.inner_text() and "No results entered" in await card.inner_text())
    day = lambda back: p.evaluate("b=>new Date(Date.UTC(new Date().getFullYear(),new Date().getMonth(),new Date().getDate())-b*864e5).toISOString().slice(0,10)", back)
    for back, n in ((50, 300), (10, 450)):
        await card.locator("[name=amount]").fill(str(n)); await card.locator("[name=day]").fill(await day(back)); await card.locator("form .btn").click()
    text = await card.inner_text()   # an hour of reading a day: 30 days now, and the days from the first entry on before
    now, before = [float(x) for x in re.findall(r"(?:This period|Before)\s+[\d.]+ h\s+\d+\s+([\d.]+)", text)]
    hours = [float(x) for x in re.findall(r"(?:This period|Before)\s+([\d.]+) h", text)]
    check("outcomes: results per hour, now and before", abs(now - 450 / hours[0]) < .06 and abs(before - 300 / hours[1]) < .06 and hours[0] == 30 and 18 <= hours[1] <= 21, text)
    check("outcomes: time and results per hour stand apart", re.search(r"Time \+\d+%\s+Per hour [+−]?\d+%", text), text)
    check("outcomes: the rating stays", rating == await p.inner_text("#dayBefore") + await p.evaluate("document.querySelector('#reviewFigures').textContent"))
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#breakdown"); await check_in(p)
    await p.fill(".outcome-row input", "20"); await p.click(".outcome-row .btn"); check("outcomes: Daily input adds to the day", "So far this day: 20" in await p.inner_text(".outcome-row")); await p.fill(".outcome-row input", "5"); await p.keyboard.press("Enter")
    check("outcomes: a second number is added to it", "So far this day: 25" in await p.inner_text(".outcome-row")); await p.click("#closeCheckin"); await go_to(p, "#insights")
    await card.locator("summary").click(); check("outcomes: every entry can be taken out", await card.locator("[data-drop]").count() == 4); await card.locator("[data-drop]").first.click(); check("outcomes: and is gone", await card.locator("[data-drop]").count() == 3)
    both = await p.evaluate("""()=>{const o={activities:[{code:'1.01'}],slots:{}},s=log=>({slots:{},outcomes:{o1:{name:'a',activity:'1.05',log}}}),e=amount=>({day:5,amount});
      return Object.keys(mergeLedgers.merge(s({e0:e(1)}),s({e0:e(1),e1:e(2)}),s({e0:e(1),e2:e(3)}),o).outcomes.o1.log).sort().join()}""")
    check("outcomes: what two devices add on the same day is all kept", both == "e0,e1,e2", both)
    for code in ("sl", "de", "es", "fr"):
        await p.evaluate("c=>{lifeLanguage.missing.clear();lifeLanguage.choose(c)}", code); await p.wait_for_timeout(400); left = await p.evaluate("[...lifeLanguage.missing]")
        check(f"outcomes: everything is translated ({code})", not [t for t in left if t not in ("Test User", "LifeAlpha", "akorsic", "Excel", "JSON API") and not t.startswith("— ")], str(left[:6]))
    await p.set_viewport_size({"width": 390, "height": 844}); check("outcomes: fit a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (outcomes)", not errors, "; ".join(errors)); await p.close()

async def test_help_improve(browser):
    """Sharing is off until switched on, holds no entries, and can be taken back. The Admin page adds it up."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "helper@example.com")
    profile = lambda: p.evaluate("(d=>d['user/'+ledgerCloud.uid])(JSON.parse(localStorage.getItem('fake:db')))")
    check("help: no question before the first week", not await p.is_visible("#helpAsk"))
    await fill_days(p, "i=>i>0&&i<9?'N'.repeat(16)+'C'.repeat(32):i===0?'-'+'C'.repeat(47):null")
    check("help: asked after the first week", await p.is_visible("#helpAsk")); await go_to(p, "#profile")
    check("help: off by default, nothing shared", not await p.is_checked("#helpShare") and not (await profile()).get("usage"))
    log = "()=>{for(const [t,s] of [[0,'-'.repeat(9)+'C'.repeat(39)],[40,'-'+'C'.repeat(47)],[65,'C'.repeat(48)]]){Date.now=()=>1.9e12+t*1000;lifeHelp.logging(7,s)}}"
    real = await p.evaluate("(()=>{window.realNow=Date.now})()"); await p.evaluate(log); await p.evaluate("Date.now=window.realNow")
    check("help: the time is kept here while sharing is off", (await p.evaluate("lifeHelp.state.times"))[-1] == 65 and not (await profile()).get("usage"))
    await p.check("#helpShare"); await p.wait_for_timeout(300); d = await profile()
    check("help: shares the seconds after switching it on", d["usage"]["logSeconds"] == 65 and d["errors"] == [], str(d.get("usage")))
    await p.evaluate("dispatchEvent(new ErrorEvent('error',{message:'secret text',filename:'https://x.test/progress.js?a=secret',lineno:12,error:Object.assign(new TypeError('secret text'),{stack:'TypeError: secret text\\n    at f (https://x.test/progress.js?a=secret:12:3)'})}))"); await p.wait_for_timeout(300)
    d = await profile(); check("help: an error is only its place", d["errors"] == ["TypeError in progress.js:12"] and "secret" not in str(d), str(d["errors"]))
    await p.click("#helpForm .primary"); check("help: empty feedback is not sent", "first" in await p.inner_text("#helpStatus") and not (await profile()).get("feedback"))
    await p.check("[name=ease][value=easy]", force=True); await p.check("[name=parts][value=none]", force=True); await p.check("[name=parts][value=log]", force=True); await p.check("[name=parts][value=insights]", force=True)
    check("help: a part of the site takes back None of them", not await p.is_checked("[name=parts][value=none]") and await p.is_checked("[name=parts][value=log]"))
    await p.fill("#helpForm [name=text]", "Shorter pages"); await p.fill("#helpForm [name=like]", "<img src=x onerror=boom()> fine"); await p.check("#helpForm [name=quote]"); await p.click("#helpForm .primary"); await p.wait_for_timeout(300)
    check("quotes: permission is sent with the words, and asked again next time", (await profile())["feedback"]["quote"] is True and not await p.is_checked("#helpForm [name=quote]"))
    check("help: feedback is sent once", "Thank you" in await p.inner_text("#helpStatus") and (await profile())["feedback"]["parts"] == ["log", "insights"] and not await p.is_visible("#helpAsk"))
    await p.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('fake:db')),day=n=>new Date(Date.now()-n*864e5).toISOString();
      s['user/a']={createdAt:day(40),lastActive:day(2),stats:{fullDays:20}};s['user/b']={createdAt:day(40),lastActive:day(39),stats:{fullDays:0}};s['user/c']={createdAt:day(10),lastActive:day(9),stats:{fullDays:1}};localStorage.setItem('fake:db',JSON.stringify(s))}""")
    await p.uncheck("#helpShare"); await p.wait_for_timeout(300); d = await profile(); check("help: switching off deletes what was shared", d["usage"] is None and d["errors"] == [])
    await p.check("#helpShare"); await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); check("help: the choice is kept", await p.is_checked("#helpShare") and not await p.is_visible("#helpAsk"))
    await p.evaluate("()=>{const a=JSON.parse(localStorage.getItem('fake:accounts'));a[window.__TEST_ADMIN__]={uid:'boss',email:window.__TEST_ADMIN__,name:'Boss',verified:true,created:new Date().toISOString(),pw:'x',provider:'Google'};localStorage.setItem('fake:accounts',JSON.stringify(a));localStorage.setItem('fake:session','boss')}")
    await p.goto(BASE + "admin#use"); await p.wait_for_timeout(700); text = await p.inner_text("#useTab")
    check("admin: feedback as plain text, without a name", "<img src=x" in text and "may be quoted" in text and "helper@" not in text and "65 s" in text and await p.locator("#useTab img").count() == 0, text[-500:])
    check("admin: how easy, what is hard, what to change and what they like", "Easy\n1" in text and "Logging the day\n1" in text and "Insights\n1" in text and "Goals\n0" in text and "Shorter pages" in await p.inner_text("#useChange") and "fine" in await p.inner_text("#useLike"), await p.inner_text("#useParts"))
    await p.goto(BASE + "privacy"); check("privacy: says what sharing covers", "Only if you switch it on" in await p.inner_text("table"))
    await p.goto(BASE + "?home"); await p.wait_for_timeout(400); check("quotes: no place for them without quotes", not await p.is_visible("#quotes"))
    await p.evaluate("showHomeQuotes([{text:'one'},{text:'two'}])"); two = await p.is_visible("#quotes")
    await p.evaluate("showHomeQuotes([{text:'<b>one</b>'},{text:'two'},{text:'three'}])"); check("quotes: shown from three on, as plain text", not two and "“<b>one</b>”" in await p.inner_text("#quotes"))
    check("no page errors (help)", not errors, "; ".join(errors))


def language_files():
    """Every language file is complete in itself: each part of a text is used, and each choice of words has all its forms."""
    source = (ROOT / "languages.js").read_text(encoding="utf-8")
    listed = dict(re.findall(r"^  (\w\w): \{ name: '[^']+', plurals: \[(.*?)\], flag: '<", source, re.M))
    check("every language has a file", {f.stem[-2:] for f in ROOT.glob("language-*.js")} == set(listed) and listed, str(listed))
    texts = {}
    for code, plurals in listed.items():
        forms, wrong, seen = plurals.count(",") + 1, [], set()
        for line in (ROOT / f"language-{code}.js").read_text(encoding="utf-8").splitlines():
            if line.startswith("//") or not line.strip() or " => " not in line: continue
            english, translation = line.split(" => ", 1)
            parts = len(re.findall(r"#|\{\}|(?<!@)@(?!@)", english.split(" @@ ")[0]))
            used = re.findall(r"\{(\d*)=?((?:\|[^|}]*)*)\}", translation)
            named = {int(i) for i, _ in used if i}
            if (named != set(range(1, parts + 1)) if named else len(used) != parts) or any(f and f.count("|") != forms for _, f in used) or english in seen or not translation.strip():
                wrong.append(english[:60])
            seen.add(english)
        check(f"language file {code} has no broken lines", not wrong, " / ".join(wrong[:8]))
        texts[code] = seen
    for code, seen in texts.items():
        check(f"language file {code} has the same texts as the others", seen == texts["sl"], " / ".join(sorted(seen ^ texts["sl"])[:8]))

async def pick_language(p, picker, code):
    await p.click(picker); await p.click(f".language-menu [value={code}]")

async def test_languages(browser):
    language_files()
    errors = []; p = await new_page(browser, errors)
    await p.goto(BASE); await p.wait_for_timeout(500)
    english = await p.inner_text("main")
    check("home page is in English for an English browser", await p.evaluate("document.documentElement.lang") == "en" and "Understand your time." in english.replace("\n", " "))
    await pick_language(p, ".language", "sl"); await p.wait_for_timeout(500)
    check("home page changes to Slovenian", "Razumi svoj čas." in await p.inner_text("main") and await p.evaluate("document.documentElement.lang") == "sl")
    await p.fill("#emailInput", "nobody"); await p.fill("#passwordInput", "x"); await p.click("#submitBtn"); await p.wait_for_timeout(200)
    check("messages are in Slovenian too", await p.inner_text("#authMsg") == "Vnesi veljaven e-poštni naslov.", await p.inner_text("#authMsg"))
    await p.set_viewport_size({"width": 390, "height": 844})
    for name in ("", "privacy", "terms"):
        await p.goto(BASE + name); await p.wait_for_timeout(500)
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"phone: {name or 'home page'} in Slovenian fits the screen", wide <= 1, f"{wide}px too wide")
    await p.set_viewport_size({"width": 1300, "height": 860})
    await p.goto(BASE); await p.wait_for_timeout(500)
    check("the language stays after a reload", "Razumi svoj čas." in await p.inner_text("main"))
    await pick_language(p, ".language", "en"); await p.wait_for_timeout(300)
    check("English comes back exactly as it was", await p.inner_text("main") == english)
    await pick_language(p, ".language", "sl")

    # The account: what was chosen on the home page is saved in it, and another device follows.
    await sign_up(p, "maja@example.com", name="Reading Work")
    uid = await p.evaluate("ledgerCloud.uid")
    saved = "(async()=>(await __ledgerFakeBackend.loadLedger(ledgerCloud.uid)).language)()"
    check("the language is saved in the account", await p.evaluate(saved) == "sl", str(await p.evaluate(saved)))
    await profile_days(p); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(2500)
    check("an import keeps the language", await p.evaluate(saved) == "sl" and await p.evaluate("lifeLanguage.code") == "sl")
    await p.evaluate("localStorage.removeItem('lifealpha-language')"); await p.reload(); await p.wait_for_timeout(1500)
    check("another device opens in the language of the account", await p.inner_text('#layoutNav a[data-page=goals]') == "Cilji")
    check("days are counted the same in Slovenian", await profile_days(p) == str(SAMPLE_DAYS), await profile_days(p))
    check("a person's own name is not translated", await p.inner_text("#profileName") == "Reading Work")
    stats = await p.evaluate(f"JSON.parse(localStorage.getItem('fake:db'))['user/{uid}'].stats")
    check("the account summary holds counts and no dates", stats["through"] == "" and stats["fullDays"] == SAMPLE_DAYS, str(stats)[:120])

    # Every page: nothing stays in English, except names.
    names = {"LifeAlpha", "akorsic", "Excel", "JSON API", "Open Library", "Coursera", "Udemy", "edX", "Harvard University"}
    for tab in ("breakdown", "catalogue", "insights", "ratings", "connections", "focus", "goals", "entry", "profile"):
        await p.evaluate(f"location.hash='#{tab}'"); await p.wait_for_timeout(500)
    for tab in ("achievements", "year", "overview"):
        await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(200); await p.click(f'#progressTabs [data-tab="{tab}"]'); await p.wait_for_timeout(300)
    left = [t for t in await p.evaluate("[...lifeLanguage.missing]") if t not in names and not t.startswith("— ") and "@" not in t and "Reading Work" not in t and not re.fullmatch(r"\d+\. \w+\.?", t)]
    check("no text of the app is left in English", not left, " / ".join(left[:12]))
    check("dates are written the Slovenian way", re.search(r"\d{1,2}\. \w+\. \d{4}", await p.inner_text("#sourceChip")), await p.inner_text("#sourceChip"))
    check("activity codes keep their point", await p.evaluate("location.hash='#catalogue',new Promise(r=>setTimeout(()=>r(document.querySelector('.activity-code').textContent),400))") == "1.01")

    # Finding an activity by its Slovenian name, by a related Slovenian word, and still in English.
    async def search(word):
        await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(300)
        return await p.evaluate("""word=>{const s=document.getElementById('activitySearch');s.value=word;s.dispatchEvent(new Event('input',{bubbles:true}));
            return new Promise(r=>setTimeout(()=>r([...document.querySelectorAll('.picker-option')].map(o=>o.textContent).join()),50))}""", word)
    found = [await search(word) for word in ("Spanje", "zobozdravnik", "sleep")]
    check("activities are found in both languages", "Spanje" in found[0] and "Opravki" in found[1] and "Spanje" in found[2], str(found))
    await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(300)
    await p.fill("#roleTitle", "Medicinska sestra"); await p.click('#roleForm [type="submit"]'); await p.wait_for_timeout(200)
    check("a Slovenian profession finds its field", "Zdravstvo" in await p.inner_text("#roleStatus"), await p.inner_text("#roleStatus"))

    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(400)
    await pick_language(p, "#profileLanguage", "en"); await p.wait_for_timeout(400)
    check("Profile changes the language back", await p.inner_text("#profileView h1") == "Profile" and await p.evaluate(saved) == "en")
    menu = await p.evaluate("[...document.querySelectorAll('#layoutNav .nav-label')].map(n=>n.textContent).join()")
    check("the menu is in English again", menu == "Dashboard,Insights,Daily ratings,Discipline,Goals,Resources,Data,Profile,Activities,Connections", menu)
    check("no script errors with languages", not errors, "; ".join(errors))
    await p.context.close()

    # The list of languages: a flag for each, the arrow keys, and Escape.
    ctx = await browser.new_context(viewport={"width": 390, "height": 844}); await ctx.add_init_script(f"window.__TEST_ADMIN__={json.dumps(ADMIN)};" + FAKE); await ctx.route(BASE + "**", serve)
    q = await ctx.new_page(); await q.goto(BASE); await q.wait_for_timeout(500)
    await q.click(".language")
    drawn = await q.evaluate("Promise.all([...document.querySelectorAll('.language-menu img')].map(i=>i.decode().then(()=>i.naturalWidth>0,()=>false)))")
    check("every language has a flag", len(drawn) == 5 and all(drawn), str(drawn))
    box = await q.evaluate("(()=>{const b=document.querySelector('.language-menu').getBoundingClientRect();return [b.left>=0,b.right<=innerWidth,b.bottom<=innerHeight]})()")
    check("phone: the list of languages fits the screen", all(box), str(box))
    await q.keyboard.press("ArrowUp")
    check("the arrow keys go through the languages", await q.evaluate("document.activeElement.value") == "fr")
    await q.keyboard.press("Escape")
    check("Escape closes the list", await q.locator(".language-menu").count() == 0 and await q.evaluate("document.activeElement.matches('.language')"))
    for code, words, date in (("de", "Versteh deine Zeit", "24. Dez. 2026"), ("es", "Entiende tu tiempo", "24 dic 2026"), ("fr", "Comprends ton temps", "24 déc. 2026")):
        await q.goto(BASE); await q.wait_for_timeout(300)
        await pick_language(q, ".language", code); await q.wait_for_timeout(400)
        check(f"home page changes to {code}", words in await q.inner_text("h1"), await q.inner_text("h1"))
        check(f"dates in {code}", await q.evaluate("lifeLanguage.translate('24 Dec 2026')") == date, await q.evaluate("lifeLanguage.translate('24 Dec 2026')"))
        for name in ("", "privacy", "terms"):
            await q.goto(BASE + name); await q.wait_for_timeout(400)
            wide = await q.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(f"phone: {name or 'home page'} in {code} fits the screen", wide <= 1, f"{wide}px too wide")
    await ctx.close()

    ctx = await browser.new_context(locale="sl-SI"); await ctx.add_init_script(f"window.__TEST_ADMIN__={json.dumps(ADMIN)};" + FAKE); await ctx.route(BASE + "**", serve)
    q = await ctx.new_page(); await q.goto(BASE); await q.wait_for_timeout(600)
    check("a Slovenian browser starts in Slovenian", "Razumi svoj čas" in await q.inner_text("h1"))
    await ctx.close()


async def test_delete_account(browser):
    """A person can delete the account with everything in it, and nothing brings the data back."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "leaving@example.com")
    uid = await p.evaluate("ledgerCloud.uid"); left = lambda: p.evaluate("u=>Object.keys(localStorage).filter(k=>k.includes(u)).concat(Object.keys(JSON.parse(localStorage.getItem('fake:db'))).filter(k=>k.includes(u)))", uid)
    other = await p.context.new_page(); await other.goto(BASE + "app.html"); await other.wait_for_timeout(1500)
    await p.bring_to_front(); await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300); await p.click("#openDelete")
    await p.fill("#deletePassword", "wrong-pass"); await p.click("#confirmDelete"); await p.wait_for_timeout(300)
    check("delete: a wrong password deletes nothing", "Wrong" in await p.inner_text("#deleteStatus") and len(await left()) >= 2)
    await p.evaluate("ledgerCloud.queue(()=>JSON.stringify({savedAt:Date.now(),slots:{}}))")   # a change that waits to be saved
    await p.fill("#deletePassword", "pass-12345678"); await p.click("#confirmDelete"); await p.wait_for_url(lambda url: "/app" not in url); await p.locator("#navOut").wait_for(); await p.wait_for_timeout(500)
    check("delete: leads to the home page, and nothing is left", "/app" not in p.url and await p.is_visible("#navOut") and await left() == [], f"{p.url} {await left()}")
    await other.evaluate("window.ledgerCloud.queue(()=>JSON.stringify({savedAt:Date.now(),slots:{}}))"); await other.wait_for_timeout(3200)
    check("delete: another open window does not bring the data back", not [k for k in await left() if "/" in k], str(await left()))
    await p.click("#navOut [data-tab=signin]"); await p.fill("#emailInput", "leaving@example.com"); await p.fill("#passwordInput", "pass-12345678"); await p.click("#submitBtn"); await p.wait_for_timeout(300)
    check("delete: the sign-in is gone too", "Wrong email" in await p.inner_text("#authMsg"))
    check("no page errors (delete)", not errors, "; ".join(errors))


async def open_inside(page):
    """Lets a test read values inside the app, which keeps them to itself: inside(code)."""
    async def app(route):
        text = (ROOT / "app-data.js").read_text(encoding="utf-8"); assert text.count("\nrebuildLedger();\n") == 1
        await route.fulfill(status=200, content_type="text/javascript", body=text.replace("\nrebuildLedger();\n", "\nwindow.inside=code=>eval(code);\nrebuildLedger();\n"))
    await page.context.route(re.compile(re.escape(BASE) + r"app-data\.js"), app)
    return lambda code: page.evaluate("code=>window.inside(code)", code)

async def test_reliability(browser):
    """Ten years of days: the formula is recalculated here, a backup brings back every total, and nothing gets slow or full."""
    errors = []; p = await new_page(browser, errors); inside = await open_inside(p); await sign_up(p, "decade@example.com")
    app = (ROOT / "app.html").read_text(encoding="utf-8")
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", app).group(1))
    # The rule of the original spreadsheet, written down here on its own. Everything else is worth 0. Nature counts as Sport.
    plus, minus = ("Mindset", "Learning / research", "Work", "Sport", "Nature", "Reading", "Creation", "Family", "Music", "Errands", "Preparation"), ("Gaming", "Screen activity", "Socialising", "Sleep")
    points = [(a["name"] in plus) - (a["name"] in minus) for a in activities]
    rnd, today = random.Random(7), (datetime.date.today() - datetime.date(1970, 1, 1)).days
    days = {str(today - n): "".join(rnd.choice("ABCDEFGHIJKLMNOPQR") for _ in range(48)) for n in range(1, 3651)}
    focus = {d: [rnd.randrange(150), None, rnd.randrange(150)] for d in days}
    expected = {d: round(100 + 100 * sum(points[ord(c) - 65] for c in s) / 48, 6) for d, s in days.items()}
    await p.evaluate("""([slots,focusEdits])=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}');Object.assign(s,{slots,focusEdits,savedAt:Date.now()+5000});localStorage.setItem(k,JSON.stringify(s))}""", [days, focus])
    began = asyncio.get_event_loop().time(); await p.reload(); await p.wait_for_selector("#pgProfile", timeout=30000); took = asyncio.get_event_loop().time() - began
    check("ten years: opens within 8 seconds", took < 8, f"{took:.1f} s")
    totals = """({ratings:Object.fromEntries([...dailyRatings.values()].filter(r=>r.logged).map(r=>[r.day,+r.score.toFixed(6)])),ranks:[...dailyRatings.values()].map(r=>r.rank).join(),hours:aggregate(0,99999).hours,focus:JSON.stringify([...focusRows()]),complete:complete.length})"""
    first = await inside(totals)
    wrong = [(d, first["ratings"].get(d), v) for d, v in expected.items() if first["ratings"].get(d) != v]
    check("formula: all 3,650 ratings equal the ones calculated here", first["complete"] == 3650 and not wrong, str(wrong[:3]))
    count = [sum(s.count(chr(65 + i)) for s in days.values()) / 2 for i in range(len(activities))]
    nature, sport = ([a["name"] for a in activities].index(n) for n in ("Nature", "Sport")); count[sport] += count[nature]; count[nature] = 0
    check("ten years: the hours of every activity add up", first["hours"] == count)
    # Fixed days with a fixed result: a later change of the formula cannot go unnoticed.
    fixed = await inside("['C'.repeat(48),'N'.repeat(48),'K'.repeat(48),'O'.repeat(48),'N'.repeat(16)+'C'.repeat(16)+'K'.repeat(6)+'O'.repeat(10)].map(s=>rateDay([1,1,...activities.map((_,i)=>[...s].filter(c=>c.charCodeAt(0)-65===i).length)]).score)")
    check("formula: known days keep their known rating", fixed == [200, 0, 0, 100, 87.5], str(fixed))
    await p.wait_for_timeout(4000); await profile_days(p); share = await p.inner_text("#profileStorage")
    await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.showSaveFilePicker=undefined")
    check("ten years: use less than half of the storage", int(share.split("%")[0]) < 50, share)
    async with p.expect_download() as d: await p.click("#profileBackup")
    file = TMP / "decade.json"; await (await d.value).save_as(str(file))
    q = await new_page(browser, errors); inside = await open_inside(q); await sign_up(q, "restored@example.com"); await q.evaluate("location.hash='#profile'"); await q.wait_for_timeout(300)
    await q.set_input_files("#importFile", str(file)); await q.click("#importSubmit"); await q.wait_for_timeout(7000)
    check("backup: every rating, rank, hour and discipline value is the same after restoring", await inside(totals) == first)
    # A nearly full account is told early, and a full one is not saved half.
    await inside("(()=>{const text='x'.repeat(620000);ledgerCloud.queue(()=>JSON.stringify({...ledgerSnapshot(),filler:text}));return ledgerCloud.flush()})()"); await q.wait_for_timeout(500)
    check("storage: warns from 80%", re.search(r"Account (8|9)\d% full", await q.inner_text("#sidebarSync")), await q.inner_text("#sidebarSync"))
    await inside("(()=>{const text='x'.repeat(990000);ledgerCloud.queue(()=>JSON.stringify({...ledgerSnapshot(),filler:text}));return ledgerCloud.flush()})()"); await q.wait_for_timeout(300)
    check("storage: a full account says so", "Your account is full" in await q.inner_text("#sidebarSync"), await q.inner_text("#sidebarSync"))
    check("no page errors (reliability)", not errors, "; ".join(errors))

async def test_clock_changes(browser):
    """The days the clocks change, and a journey across time zones, keep every date in its place."""
    errors = []
    for zone, at, want in (("Europe/Ljubljana", "2026-03-29T00:30:00Z", "2026-03-29"), ("Europe/Ljubljana", "2026-10-24T22:30:00Z", "2026-10-25"), ("Pacific/Auckland", "2026-04-04T13:30:00Z", "2026-04-05"), ("America/Los_Angeles", "2026-11-01T09:30:00Z", "2026-11-01")):
        ctx_page = await new_page(browser, errors, timezone_id=zone); inside = await open_inside(ctx_page); await ctx_page.clock.set_fixed_time(at)
        await ctx_page.goto(BASE + "app.html?demo"); await ctx_page.wait_for_timeout(2500)
        got = await inside("(()=>{const t=localToday(),d=[...Array(400)].map((_,i)=>iso(t-i));return [iso(t),new Set(d).size,d.every(x=>iso(parse(x))===x)]})()")
        check(f"clock change: {zone} on {want}", got == [want, 400, True], str(got))
        await ctx_page.context.close()
    check("no page errors (clocks)", not errors, "; ".join(errors))


async def test_days_off(browser):
    """A rest, travel or sick day does not break a streak, and changes no rating."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "rest@example.com")
    await p.evaluate("""()=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}'),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;
      s.slots=Object.fromEntries([1,2,5,6,7].map(i=>[t-i,'N'.repeat(16)+'C'.repeat(32)]));s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""")
    await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    streak = lambda: p.locator("#pgStreaks .pg-streak", has_text="Logging").inner_text()
    async def show(page): await p.evaluate("h=>location.hash=h", page); await p.wait_for_timeout(400)
    await show("#breakdown"); before = await streak(); ratings = await p.inner_text("#ratingTable")
    check("days off: two missing days break the streak", re.search(r"2\s*days", before) and "Best 3" in before, before)
    await show("#entry")
    for _ in range(3): await p.click("#entryPrev")
    await p.select_option("#dayType", "travel"); await p.click("#entryPrev"); await p.select_option("#dayType", "sick")
    check("days off: the log says that streaks wait", await p.is_visible("#dayTypeNote") and "Logging streak: 5 days" in await p.inner_text("#loggingStreak"), await p.inner_text("#loggingStreak"))
    await show("#breakdown"); after = await streak()
    check("days off: marked days keep the streak, and add nothing", re.search(r"5\s*days", after) and "Best 5" in after, after)
    check("days off: ratings stay the same", await p.inner_text("#ratingTable") == ratings)
    await p.wait_for_timeout(2800); await p.reload(); await p.wait_for_timeout(1500)
    check("days off: Daily input opens on an ordinary day", await p.is_visible("#checkinKind"))
    await p.select_option("#checkinKind", "rest"); await p.wait_for_timeout(200)
    check("days off: Daily input shows a rest day", "Your streaks wait" in await p.inner_text("#checkinBody"))
    await p.wait_for_timeout(2800); await p.reload(); await p.wait_for_timeout(1500)
    check("days off: no reminder on a rest day, and the choices are kept", not await p.is_visible("#checkinDialog") and re.search(r"5\s*days", await streak()))
    await show("#entry"); await p.select_option("#dayType", ""); await p.wait_for_timeout(200)
    check("days off: can be taken back", not await p.is_visible("#dayTypeNote"))
    check("no page errors (days off)", not errors, "; ".join(errors))



async def test_energy(browser):
    """Morning and evening energy: two taps, kept, and shown in Insights with the sleep behind it."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "energy@example.com")
    pressed = lambda: p.evaluate("[...document.querySelectorAll('#checkinDialog [data-energy][aria-pressed=true]')].map(b=>b.textContent).join()")
    saved = lambda: p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).energy")
    await check_in(p); rows = p.locator("#checkinDialog .energy-row:not(.result-row)")
    await rows.nth(0).locator("button").nth(3).click(); await rows.nth(1).locator("button").nth(1).click()
    check("energy: two taps enter both", await pressed() == "4,2")
    await p.wait_for_timeout(2800); await p.reload(); await p.wait_for_timeout(1500); await check_in(p)
    days = await saved(); check("energy: is kept, morning and evening with the same day", await pressed() == "4,2" and list(days.values()) == [[4, 2]], str(days))
    names = await rows.locator("legend").all_inner_texts(); check("energy: both questions are about today", [n.lower() for n in names] == ["this morning", "this evening"], str(names))
    await rows.nth(1).locator("button").nth(1).click(); check("energy: a second tap takes it back", await pressed() == "4" and len(await saved()) == 1)
    await p.keyboard.press("Escape")
    # An evening that was answered the day after, as the pop-up asked before version 175, stays on its own day.
    await p.evaluate("""()=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)),t=Object.keys(s.energy)[0];s.energy={[t-1]:[null,5]};s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""")
    await p.reload(); await p.wait_for_timeout(1500); await check_in(p); before = await saved(); empty = await pressed()
    await rows.nth(1).locator("button").nth(2).click(); await p.wait_for_timeout(2800); after = await saved()
    check("energy: an earlier evening stays on its day", empty == "" and len(after) == 2 and all(after[d] == v for d, v in before.items()) and [None, 3] in after.values(), f"{before} {after}")
    await p.keyboard.press("Escape")
    await p.evaluate("""()=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;s.slots={};s.energy={};
      for(let i=1;i<=24;i++){const long=i%2;s.slots[t-i]='N'.repeat(long?16:12)+'C'.repeat(long?32:36);s.energy[t-i]=[long?4:2,3]}s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""")
    await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash='#insights'"); await p.wait_for_timeout(700)
    text = await p.inner_text("#energyDetail")
    check("energy: Insights shows the averages and the days", "Morning 3.0" in text and "Evening 3.0" in text and await p.locator("#energyGraph circle").count() == 48, text)
    check("energy: compares mornings after enough and little sleep", re.search(r"or more\s+4\.0\s+12 days\s+Less than [\d.]+ h of sleep\s+2\.0\s+12 days\s+Morning energy is 2\.0 higher with enough sleep", text), text)
    await p.evaluate("location.hash='#breakdown'"); await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300); await p.click("#openCheckin")
    check("phone: the energy rows fit", await p.evaluate("document.querySelector('#checkinDialog').scrollWidth<=document.querySelector('#checkinDialog').clientWidth+1"))
    check("no page errors (energy)", not errors, "; ".join(errors))


async def test_day_before(browser):
    """What a day does to the next one is found when it is there, and nothing is claimed when it is not."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "before@example.com")
    async def log(linked):
        await p.evaluate("""linked=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}'),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;let x=11;const r=()=>(x=x*16807%2147483647)/2147483647;s.slots={};let sport=false;
          for(let i=400;i>=1;i--){const work=Math.round(12+r()*4+(linked&&sport?5:0));sport=r()<.5;s.slots[t-i]='N'.repeat(16)+'C'.repeat(work)+(sport?'DD':'OO')+'O'.repeat(30-work)}s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""", linked)
        await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash='#insights'"); await p.wait_for_timeout(900)
        return await p.inner_text("#dayBefore")
    text = await log(True); best = p.locator("#dayBeforeBest"); gain = re.search(r"Sport.*?\+([\d.]+) points", await best.inner_text(), re.S)
    check("day before: finds that sport comes before a better day", gain and float(gain.group(1)) > 3, text)
    check("day before: says how many days it rests on", re.search(r"\d+ days with, \d+ without", await best.get_attribute("title")) and "399 pairs" in text, text)
    said = [float(n) for n in re.search(r"with it\s+([\d.]+)%\s+After a day without it\s+([\d.]+)%", await best.inner_text()).groups()]
    check("day before: the two averages differ by exactly the change shown", gain and abs(said[0] - said[1] - float(gain.group(1))) < .01, str(said))
    check("day before: the best step for today stands on top", re.search(r"Best step for today\s+Sport.*Average daily rating tomorrow", await best.inner_text(), re.S), text)
    check("day before: the best step is not repeated below", "Sport" not in await p.inner_text("#dayBeforeLinks"))
    text = await log(False)
    check("day before: claims nothing without a link", "Nothing in your 399 pairs" in text, text)
    check("no page errors (day before)", not errors, "; ".join(errors))


async def test_menu_groups(browser):
    """The menu has six main pages. The pages that belong to one of them show when it is open."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "menu@example.com"); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    seen = lambda: p.evaluate("[...document.querySelectorAll('#layoutNav a')].filter(a=>a.offsetHeight).map(a=>a.textContent.trim())")
    main = ["Dashboard", "Insights", "Goals", "Resources", "Data", "Profile"]
    check("menu: six main pages", await seen() == main, str(await seen()))
    await p.click("#layoutNav a[data-page='insights']"); await p.wait_for_timeout(300)
    check("menu: Insights opens its pages below it", await seen() == main[:2] + ["Daily ratings", "Discipline"] + main[2:], str(await seen()))
    await p.click("#layoutNav a[data-page='focus']"); await p.wait_for_timeout(300)
    check("menu: they stay while one of them is open", "Daily ratings" in await seen() and await p.get_attribute("#layoutNav a[data-page='focus']", "aria-current") == "page" and await p.is_visible("#focusView"))
    await p.click("#layoutNav a[data-page='profile']"); await p.wait_for_timeout(300); await p.click("#layoutNav a[data-page='catalogue']"); await p.wait_for_timeout(300)
    check("menu: Activities and Connections are below Profile", await seen() == main + ["Activities", "Connections"] and await p.is_visible("#catalogueView"), str(await seen()))
    # A hidden parent does not take its pages along, and an own name stays.
    await p.evaluate("""()=>{const k='time-ledger-layout-v1:'+ledgerCloud.uid,ids=['breakdown','catalogue','insights','ratings','connections','focus','goals','resources','entry','profile'];
      localStorage.setItem(k,JSON.stringify({savedAt:Date.now()+5000,sections:[{id:'streaks',show:true},...ids.slice(1).map(id=>({id,show:id!=='insights',label:{catalogue:'Catalogue',focus:'My discipline'}[id]}))]}))}""")
    await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash='#profile'"); await p.wait_for_timeout(300)
    got = await seen()
    check("menu: pages of a hidden parent stand on their own, with their own names", "Insights" not in got and {"Daily ratings", "My discipline", "Activities"} <= set(got), str(got))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("phone: the menu fits", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (menu)", not errors, "; ".join(errors))


async def test_plain_mode(browser):
    """One switch hides everything that belongs to the game, and brings it back."""
    errors = []; p = await new_page(browser, errors, rank_popup=True); await sign_up(p, "plain-mode@example.com")
    await p.evaluate("""()=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}'),n=new Date(),t=Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5;
      s.slots=Object.fromEntries([...Array(40)].map((_,i)=>[t-i-1,'N'.repeat(16)+'C'.repeat(i?16:15)+'K'.repeat(16)+(i?'':'-')]));s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}""")
    async def go(page): await p.evaluate("h=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash=h}", page); await p.wait_for_timeout(500)
    await p.reload(); await p.wait_for_timeout(1500); await go("#breakdown")
    check("plain: the level is there at first", await p.is_visible("#pgProfile"))
    await go("#profile"); await p.click("#showGame"); await go("#breakdown")
    game = "#pgProfile, #progressTabs [data-tab=achievements], .pg-rank, #characterHair"
    count = lambda: p.evaluate("q=>[...document.querySelectorAll(q)].filter(n=>n.offsetHeight).length", game)
    check("plain: the Dashboard starts with the numbers", await count() == 0 and await p.is_visible("#pgStreaks"))
    check("plain: the daily rating is below the graph instead", await p.is_visible("#pgRadar .pg-overall") and await p.locator(".pg-overall:visible").count() == 1)
    await p.click("#openCheckin"); check("plain: Daily input without XP", "XP" not in await p.inner_text("#checkinDialog"), await p.inner_text("#checkinDialog"))
    await go("#insights"); check("plain: Insights without the character", await count() == 0 and await p.is_visible("#execKpis"))
    # Completing a day would bring a message, and perhaps a rank. Now it stays quiet.
    await go("#entry"); await p.click("#entryPrev"); await p.click(".slot[data-slot='47']"); await p.fill("#activitySearch", "Work"); await p.click("#activityOptions button"); await p.wait_for_timeout(900)
    check("plain: a completed day brings no message", "Complete" in await p.inner_text("#entryProgressLabel") and await p.locator("dialog[open]").count() == 0)
    await p.wait_for_timeout(2500); await p.reload(); await p.wait_for_timeout(1500); await go("#breakdown")
    check("plain: is kept in the account", await count() == 0)
    await go("#profile"); await p.click("#showGame"); await p.wait_for_timeout(300)
    drawn = await p.evaluate("(c=>c.offsetHeight>100&&[...c.getContext('2d').getImageData(0,0,c.width,c.height).data].some(Boolean))(document.querySelector('#profileCharacter'))")
    await go("#breakdown"); check("plain: everything comes back", drawn and await p.is_visible("#pgProfile") and await p.is_visible(".pg-rank"))
    check("no page errors (plain)", not errors, "; ".join(errors))


async def test_search(browser):
    """Search engines and shared links get the public pages, and only those."""
    head = lambda name: (ROOT / name).read_text(encoding="utf-8").split("<style>")[0]
    listed = re.findall(r"<loc>https://lifealpha\.app/([^<]*)</loc>", (ROOT / "sitemap.xml").read_text())
    check("search: the list names the public pages, and robots.txt names the list", listed == ["", "features", "pricing", "privacy", "terms", "tools", "guides", "professionals", "entrepreneurs", *map(where, TOOL_PAGES), "templates"] and "https://lifealpha.app/sitemap.xml" in (ROOT / "robots.txt").read_text())
    for name in listed:
        text = head((name or "index") + ".html")
        check(f"search: {name or 'index.html'} has its address, a description and a preview", f'rel="canonical" href="https://lifealpha.app/{name}"' in text and 'property="og:image"' in text and "noindex" not in text)
    check("search: the app and the Admin page stay out", all('name="robots" content="noindex"' in head(name) for name in ("app.html", "admin.html")))
    data = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', head("index.html"), re.S).group(1))
    image = (ROOT / "social.png").read_bytes()
    check("search: the data is readable and the picture has the size it names", data["name"] == "LifeAlpha" and [int.from_bytes(image[i:i + 4], "big") for i in (16, 20)] == [1200, 630] and len(image) < 300000)

async def test_useful_advice(browser):
    """Advice in Insights is there to get more done: it never says to work less, and says everything once."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "advice@example.com")
    # Long days of work end on screens and are followed by weaker days, and so is gaming in the morning. The last two weeks are heavy.
    await fill_days(p, """(()=>{let x=11;const r=()=>(x=x*16807%2147483647)/2147483647;let long=false,played=false
      return i=>{if(!i||i>400)return null;const tired=long,slow=played;long=i<16||r()<.5;played=r()<.5
        const work=long?20:8,game=played?3:0,rest=32-work-game,screens=Math.min(rest,Math.round(rest*(long||played?.9:.2))+(tired?5:0)+(slow?6:0))
        return 'N'.repeat(16)+'J'.repeat(game)+'C'.repeat(work)+'O'.repeat(rest-screens)+'K'.repeat(screens)}})()"""); await go_to(p, "#insights"); await p.wait_for_timeout(600)
    names = await p.locator("#driversLess li .timing-label span, #dayBeforeLinks [data-sign=less] .before-row span").all_inner_texts()
    check("advice: gaming or screens are still named", any("aming" in n or "creen" in n for n in names), str(names))
    check("advice: work and productive time are never something to do less", not any("Work" in n or "roductive" in n or "Creation" in n for n in names), str(names))
    report = await p.inner_text("#execReport")
    check("advice: two heavy weeks bring no advice to stop working", "Two heavy weeks" in report and "without work" not in report and "Protect your sleep" in report, await p.inner_text("#outlook"))
    every = [re.sub(r" · .*", "", n) for n in await p.locator("#dayBefore .before-row span, #drivers .timing-label span").all_inner_texts()]
    topics = ["gaming" if n.startswith("Gaming") else "screens" if n.startswith("Screen") else n for n in every]
    check("advice: every habit is named once", len(topics) == len(set(topics)) > 0, str(every))
    more = await p.inner_text("#driversMore"); check("advice: gaming, screens and meals are never something to do more", not re.search(r"^(Gaming|Screen|Meals)", more, re.M), more)
    steps = await p.evaluate("[document.querySelector('#execFocus>.small')?.textContent.replace(/ The points.*/,'')??'',...[...document.querySelectorAll('.exec-cell-next')].map(n=>n.textContent),...[...document.querySelectorAll('#warnings p')].map(n=>n.textContent)].flatMap(t=>t.split(/(?<=\\.) /)).filter(t=>t&&!/^(\\d+ min|Start with)/.test(t))")
    check("advice: every step is given once", len(steps) == len(set(steps)) >= 4, str(steps))
    gaps = await p.locator("#execMatrix .exec-cell-next").all_inner_texts()
    check("advice: an area short of its goal says how much a day is missing", gaps and all(re.match(r"(\d+ min (more|less) a day (reaches|keeps)|Start with 30 min (more|less) a day)", g) for g in gaps), str(gaps))
    for code in ("sl", "de", "es", "fr"):
        await p.evaluate("c=>{lifeLanguage.missing.clear();lifeLanguage.choose(c)}", code); await p.wait_for_timeout(500); left = await p.evaluate("[...lifeLanguage.missing]")
        check(f"advice: everything is translated ({code})", not [t for t in left if t not in ("Test User", "LifeAlpha", "akorsic", "Excel", "JSON API") and not t.startswith("— ")], str(left[:6]))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(300)
    check("advice: fits a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (advice)", not errors, "; ".join(errors))


async def test_steps_first(browser):
    """Insights starts with what to do, and one tap turns the best step into an experiment of seven days."""
    errors = []; p = await new_page(browser, errors); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(2500); await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(900)
    order = await p.evaluate("[...document.querySelectorAll('#execReport>section')].filter(s=>s.offsetHeight).map(s=>s.id||s.getAttribute('aria-labelledby'))")
    check("steps: what to do stands above the figures", order[:3] == ["dayBefore", "drivers", "execKpiTitle"], str(order))
    check("steps: a running experiment is shown instead of a second one", await p.inner_text("#dayBeforeBest .btn") == "See your experiment")
    await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(400); await p.click("[data-remove=b]"); await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(900)
    step = await p.inner_text("#dayBeforeBest .before-row span"); await p.click("#dayBeforeBest .btn"); await p.wait_for_timeout(600); text = await p.inner_text("#experimentList")
    check("steps: one tap starts seven days", step in text and "Day 1 of 7" in text and await p.is_visible("#experimentCard"), step + " / " + text)
    check("no page errors (steps)", not errors, "; ".join(errors))


async def test_every_screen(browser):
    """Every page on four screen sizes: nothing runs out of the screen, every control has a name, and the first visit stays small."""
    errors, loaded = [], {}; p = await new_page(browser, errors)
    async def note(response):
        if response.url.startswith(BASE):
            try: loaded[response.url.split("/")[-1].split("?")[0]] = len(await response.body())
            except Exception: pass
    p.on("response", note); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(2500)
    code = sum(size for name, size in loaded.items() if not name.startswith("language-"))
    check("speed: the list of versions waits until its number is in view", "versions.txt" not in loaded)
    check("speed: the app opens with less than 840 KB of code", 100_000 < code < 840_000, f"{code} {sorted(loaded.items(), key=lambda x: -x[1])[:5]}")
    check("speed: the lists and pictures of Resources wait until they are needed", not {"resource-pictures.js", "resource-library.js", "resource-page.js"} & set(loaded))
    check("speed: the picture to share waits too", "share.js" not in loaded and "share-fonts.js" not in loaded)
    wide, nameless = [], []
    for width in (360, 768, 1024, 1440):
        await p.set_viewport_size({"width": width, "height": 900})
        for page in ("breakdown", "insights", "ratings", "focus", "goals", "resources", "entry", "profile", "catalogue", "connections"):
            await p.evaluate("h=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash=h}", page); await p.wait_for_timeout(350)
            if await p.evaluate("document.documentElement.scrollWidth>innerWidth+1"): wide.append(f"{page} at {width}")
            if width == 1440: nameless += [page + ": " + x for x in await p.evaluate("""()=>[...document.querySelectorAll('button,a[href],input,select,textarea,[role=button]')].filter(e=>e.offsetWidth&&e.type!=='hidden'&&
              !(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.title||e.labels?.length||e.textContent.trim()||e.placeholder)).map(e=>e.outerHTML.slice(0,90))""")]
    check("screens: nothing runs out of the screen", not wide, str(wide)); check("screens: every control has a name for screen readers", not nameless, str(nameless[:5]))
    check("speed: Resources has its pictures", "resource-pictures.js" in loaded)
    q = await new_page(browser, errors); await sign_up(q, "version@example.com"); await q.evaluate("(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.querySelector('#muteCheckin').click()})()"); await q.wait_for_timeout(500)
    saved = await q.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)||'{}').version") == 1
    check("data: the saved state carries its version", saved)
    check("no page errors (every screen)", not errors, "; ".join(errors))


async def test_fair(browser):
    """An activity that only raises the rating by being in it is no advice. One that makes the rest of the day better is."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "fair@example.com"); await p.wait_for_timeout(500)
    activities = json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))
    letter = {a["code"]: chr(65 + i) for i, a in enumerate(activities)}; rnd, today, slots, focus = random.Random(5), (datetime.date.today() - datetime.date(1970, 1, 1)).days, {}, {}
    for n in range(1, 301):
        # Work comes and goes by chance and changes nothing else. After sport, half of the screen time becomes meals.
        work, sport = rnd.choice([2, 8]), rnd.random() < .5; rest = 32 - work - 2 * sport; screens = round(rest * (.25 if sport else .5))
        slots[str(today - n)] = letter["3.01"] * 16 + letter["1.04"] * 2 * sport + letter["1.03"] * work + letter["2.05"] * screens + letter["4.01"] * (rest - screens); focus[str(today - n)] = [10, None, 10]
    assert all(len(s) == 48 for s in slots.values())
    await p.evaluate("([slots,focusEdits])=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}');Object.assign(s,{slots,focusEdits,savedAt:Date.now()+5000});localStorage.setItem(k,JSON.stringify(s))}", [slots, focus])
    await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(900)
    more, less = await p.inner_text("#driversMore"), await p.inner_text("#driversLess")
    check("fair: sport, which makes the rest of the day better, is advice", "Sport" in more, more)
    check("fair: work, which only counts itself, is not", "Work" not in more and "Productive work" not in more, more)
    check("fair: the page says what is compared", "without the hours of the activity itself" in await p.text_content("#driverNote") and "without its sleep" in await p.text_content("#ratingScatterCharts"))
    note = await p.text_content("#disciplineCorrelationNote"); r = re.search(r"r = (-?[\d.]+)", note); check("fair: discipline has no built-in link with the rating", "Work and Creation" in note and r and abs(float(r.group(1))) < .25, note)
    check("no page errors (fair)", not errors, "; ".join(errors))


async def test_same_rank(browser):
    """Insights shows the rank of the Dashboard: while today is still open, and whatever tab is open there."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "rank@example.com")
    # The day 14 days ago was far better or worse than the rest, so the rank depends on whether it is still in the average.
    day = "i=>i>0&&i<120?(i===14?'N'.repeat(16)+'%s'.repeat(32):i>14?'N'.repeat(12)+'C'.repeat(6)+'O'.repeat(30):'N'.repeat(16)+'C'.repeat(%d)+'O'.repeat(%d)):null"
    title = lambda q: p.get_attribute(q + " .pg-rank", "title"); seen = []
    for letter, work in (("O", 13), ("O", 14), ("O", 15), ("O", 16), ("O", 17), ("C", 12)):
        await fill_days(p, day % (letter, work, 32 - work), 900); await go_to(p, "#breakdown"); dashboard = await title("#pgProfile")
        await go_to(p, "#insights"); seen.append((dashboard, await title("#summaryCharacter")))
        await p.click("#summaryCharacter .pg-rank"); seen.append((dashboard, await p.get_attribute("#progressDialog .current", "title"))); await p.click("#closeProgressDialog")
    check("rank: Insights shows the one of the Dashboard", all(a == b for a, b in seen), str(seen))
    await go_to(p, "#breakdown"); await p.click('#progressTabs [data-tab="year"]'); await p.select_option("#progressYears", "all"); year = await title("#pgProfile"); await go_to(p, "#insights"); now = await title("#summaryCharacter")
    check("rank: All history in Year in review has the rank of today", year == dashboard and now == dashboard, f"{year} {dashboard} {now}")
    earlier = await p.evaluate("(d=>{d.value=new Date(new Date(d.max)-30*864e5).toISOString().slice(0,10);d.dispatchEvent(new Event('change'));return document.querySelector('#summaryCharacter .pg-rank').title})(document.getElementById('insightDate'))")
    check("rank: an earlier day keeps the rank it had then", earlier != dashboard, f"{earlier} {dashboard}")
    check("no page errors (rank)", not errors, "; ".join(errors)); await p.close()


async def test_new_year(browser):
    """In January the views of a year start with the year before, until the new one has 28 full days."""
    errors = []; p = await new_page(browser, errors); await p.clock.set_fixed_time(datetime.datetime(2027, 1, 3, 12, 0)); await sign_up(p, "new-year@example.com")
    years = await p.evaluate("""()=>{const day=(y,n)=>Date.UTC(y,0,1)/864e5+n,list=(y,n)=>Array.from({length:n},(_,i)=>day(y,i)),f=lifeCalculations.usualYear;return [f([...list(2026,300),...list(2027,2)]),f([...list(2026,300),...list(2027,28)]),f(list(2027,2)),f([...list(2026,5),...list(2027,2)]),f([])]}""")
    check("new year: the newest year with 28 full days, or the newest", years == [2026, 2027, 2027, 2027, None], str(years))
    await fill_days(p, "i=>i&&i<200?'N'.repeat(16)+'C'.repeat(16)+'K'.repeat(16):null"); await go_to(p, "#ratings")
    check("new year: average by weekday starts with 2026 and says why", await p.input_value("#weekdayScope") == "2026" and "2027 has 2 full days so far, so 2026 is shown." in await p.text_content("#weekdayNote"), await p.text_content("#weekdayNote"))
    await p.evaluate("()=>{const s=document.getElementById('weekdayScope');s.value='2027';s.dispatchEvent(new Event('change'))}"); check("new year: the own choice stays", await p.input_value("#weekdayScope") == "2027" and "so far" not in await p.text_content("#weekdayNote"))
    await go_to(p, "#breakdown"); await p.click("[data-tab=year]"); check("new year: Year in review starts with 2026", await p.input_value("#progressYears") == "2026" and "2026 in review" in await p.inner_text("#pgYear") and "year=" not in p.url, p.url)
    await p.select_option("#progressYears", "2027"); await p.wait_for_timeout(300); check("new year: 2027 can be chosen and is in the address", "2 complete days" in await p.inner_text("#pgYear") and "year=2027" in p.url, p.url)
    check("no page errors (new year)", not errors, "; ".join(errors))


async def test_year_end_card(browser):
    """Year in review shows the character card as the Dashboard shows it for the last day of that year."""
    errors = []; p = await new_page(browser, errors); await p.clock.set_fixed_time(datetime.datetime(2026, 12, 28, 12, 0)); await sign_up(p, "year-end@example.com")   # on 1 January the last day of last year is also the newest one
    # The last 14 days of last year are far better than the rest of its last 90 days, and this year is worse again.
    await fill_days(p, """(i,day)=>{const end=Date.UTC(new Date().getFullYear()-1,11,31)/864e5,work=day>end?4:day>end-14?26:day>end-90?14:8;return i>0?'N'.repeat(16)+'C'.repeat(work)+'O'.repeat(32-work):null}""", 2500)
    last = 2025
    card = "(q=>({text:q('.pg-hero-text').innerText.replace(/\\s*Show small$/,''),rank:q('.pg-rank').title,score:q('.card-score').innerText,note:q('.card-score').title,level:q('.card-level').innerText,colour:q('.trading-card').className,medals:q('canvas').title}))(x=>document.querySelector('#pgProfile '+x))"
    choose = "([id,value])=>{const n=document.getElementById(id);n.value=value;n.dispatchEvent(new Event('change',{bubbles:true}))}"
    await go_to(p, "#breakdown"); await p.click("#pgProfile .pg-size"); now = await p.evaluate(card)   # the full card, as in Year in review
    await open_dates(p); await p.evaluate(choose, ["progressDay", f"{last}-12-31"]); await p.wait_for_timeout(300); day = await p.evaluate(card)
    await p.click("[data-tab=year]"); await p.select_option("#progressYears", str(last)); await p.wait_for_timeout(300); year = await p.evaluate(card)
    check("year end: the card is the one of 31 December", year == day and f"31 Dec {last}" in year["text"], f"{year} {day}")
    check("year end: not the one of today", year["rank"] != now["rank"] and year["score"] != now["score"] and year["level"] != now["level"], f"{year} {now}")
    await p.click("#pgProfile .pg-rank"); status = await p.inner_text("#progressMessage p"); await p.click("#closeProgressDialog")
    check("year end: the rank is the average of its last 14 days", status.startswith("14-day average") and "90 complete" in year["note"], f"{status} {year['note']}")
    await p.select_option("#progressYears", "all"); await p.wait_for_timeout(300); check("year end: All history has the card of today", await p.evaluate(card) == now, str(now))
    # Without a full day in its last 14 or 90 days, the card says so, as on the Dashboard.
    await fill_days(p, """(i,day)=>{const d=new Date(day*864e5),y=new Date().getFullYear();return i>0&&(d.getUTCFullYear()===y||d.getUTCMonth()<9)?'N'.repeat(16)+'C'.repeat(14)+'O'.repeat(18):null}""", 2500)
    await go_to(p, "#breakdown"); await p.click("[data-tab=year]"); await p.select_option("#progressYears", str(last)); await p.wait_for_timeout(300); empty = await p.evaluate(card)
    check("year end: a year without days at its end has no rank and no score", empty["rank"] == "No rank yet" and empty["score"].startswith("—"), str(empty))
    check("no page errors (year end)", not errors, "; ".join(errors))


async def test_provisional_rank(browser):
    # A rank from too few recent days says so, and a new account sees where its rank would start.
    errors = []; p = await new_page(browser, errors); await sign_up(p, "provisional@example.com"); badge = lambda: p.get_attribute("#pgProfile .pg-rank", "title")
    day = "'N'.repeat(16)+'C'.repeat(24)+'H'.repeat(8)"
    await fill_days(p, f"i=>i>0&&i<4?{day}:null"); await go_to(p, "#breakdown"); early = await badge()
    check("provisional: after three days the badge shows where the rank would start", early.startswith("Provisional · ") and "No rank" not in early and await p.locator(".pg-rank-note").count(), early)
    check("provisional: it is not a rank yet", await p.evaluate("window.currentRank()") == 0 and not await p.evaluate("document.querySelector('#rankChange').open"))
    await p.click(".pg-rank"); check("provisional: the list says how many days are missing", "3 of 14 fully logged days until your first rank" in await p.inner_text("#progressMessage") and "provisional" in await p.inner_text("#progressMessage"))
    await fill_days(p, f"i=>i>0&&i<40?{day}:null"); await go_to(p, "#breakdown"); check("provisional: a rank from full weeks is certain", "Provisional" not in await badge() and await badge() == early.replace("Provisional · ", ""), await badge())
    await fill_days(p, f"i=>i>9&&i<40?{day}:null"); await go_to(p, "#breakdown"); await p.click(".pg-rank"); text = await p.inner_text("#progressMessage")
    check("provisional: too few recent days", "Provisional" in await badge() and "only 4 of the last 14 days are fully logged" in text, text[:300])
    check("no page errors (provisional)", not errors, "; ".join(errors))


async def test_first_week(browser):
    """A new account is led from a goal to a first full day, and that day already says something."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "first@example.com")
    check("first week: the Dashboard starts with four steps, not with a pop-up", await p.locator("#firstSteps>li").count() == 4 and await p.is_visible("#firstWeek") and not await p.evaluate("document.querySelector('#checkinDialog').open"))
    await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await p.click("[data-wish='0']"); await p.click("[data-wish='5']"); await p.click("[data-wish='2']"); await p.click("[data-wish='2']")
    check("first week: a wish becomes a goal, and a second tap takes it back", await p.locator("[data-wish][aria-pressed=true]").count() == 2 and await p.locator("#firstSteps .done").count() == 1)
    await p.click("#firstWeek [data-log]"); await p.wait_for_timeout(400); yesterday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
    check("first week: leads to yesterday", await p.input_value("#entryDate") == yesterday and await p.is_visible("#entrySlots"), await p.input_value("#entryDate"))
    await go_to(p, "#goals"); check("first week: the goals are in Goals", "450" in await p.inner_text("#goalsView") or "7.5" in await p.inner_text("#goalsView") or "7 h 30" in await p.inner_text("#goalsView"), (await p.inner_text("#goalsView"))[:400])
    say = await p.evaluate("lifeFirstWeek.insight({sleep:6,longest:120,longestEnd:22,productive:5,screens:3,rating:80},{rating:90},7.5)")
    check("first week: what a day says", say["lines"] == ["You slept 6 h, 1.5 h less than your goal of 7.5 h.", "Your longest productive stretch was 2 h, from 09:00 to 11:00.", "Screens and gaming took 3 h, against 5 h of productive time.", "Your daily rating is 10 points lower than the full day before."] and "half an hour earlier" in say["next"], str(say))
    await fill_days(p, "i=>i===1?'N'.repeat(13)+'C'.repeat(9)+'K'.repeat(6)+'H'.repeat(20):null"); await go_to(p, "#breakdown"); text = await p.inner_text("#firstWeek")
    check("first week: the first full day brings a result and a next step", "You slept 6.5 h" in text and "4.5 h, from 06:30 to 11:00" in text and "Next:" in text and "1 of 7 full days" in text and "NaN" not in text, text)
    await fill_days(p, "i=>i>0&&i<8?'N'.repeat(16)+'C'.repeat(32):null"); check("first week: leaves after seven full days", not await p.is_visible("#firstWeek"))
    q = await new_page(browser, errors); await sign_up(q, "closed@example.com"); await q.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await q.click("#firstWeekDone"); await q.wait_for_timeout(2900); await q.reload(); await q.wait_for_timeout(1500)
    check("first week: closed for good", not await q.is_visible("#firstWeek"))
    await p.set_viewport_size({"width": 390, "height": 844}); await fill_days(p, "i=>i===1?'N'.repeat(16)+'C'.repeat(32):null"); await p.wait_for_timeout(300)
    check("phone: the first week fits", await p.is_visible("#firstWeek") and await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (first week)", not errors, "; ".join(errors))


async def test_first_two_minutes(browser):
    """Yesterday as an example day with its hours changed: a breakdown, a rating and a goal with a number, and nothing said about guessed times."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await p.clock.set_fixed_time(datetime.datetime(2026, 12, 18, 14, 40)); await sign_up(p, "minutes@example.com")
    stored = lambda: p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots?.['20804']??''"); text = lambda: p.inner_text("#firstWeek"); taps = 0
    async def tap(selector, times=1):
        nonlocal taps
        for _ in range(times): await p.click("#firstWeek " + selector); taps += 1
    sound = await p.evaluate("""()=>lifeFirstWeek.examples.map(([name,blocks])=>{const all=blocks.reduce((n,b)=>n+b[1],0),as=blocks.flatMap(([id,n])=>Array(n).fill(id)),counts={};for(const id of as)counts[id]=(counts[id]??0)+1
      const same=lifeFirstWeek.arrange(blocks,counts).join()===as.join(),more={...counts,'3.01':counts['3.01']-3,'2.04':3},got=lifeFirstWeek.arrange(blocks,more);return all===48&&same&&got.length===48&&Object.entries(more).every(([id,n])=>got.filter(x=>x===id).length===n)})""")
    check("two minutes: every example is a whole day, and changed hours stay exact", sound == [True] * 6, str(sound))
    check("two minutes: an example can be chosen before a goal", await p.is_visible("[data-example='0']"))
    await tap("[data-wish='3']"); await tap("[data-example='0']"); check("two minutes: the example fits on a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await tap("[data-more='1.03']", 2); check("two minutes: more than 24 hours can't be saved", await p.is_disabled("[data-fill]") and "1 h too much" in await text())
    await tap("[data-less='3.01']", 4); check("two minutes: says what is still open", "1 h still open" in await text()); await tap("[data-more='1.05']", 2)
    check("two minutes: nothing is saved before it is asked for", await stored() == ""); await tap("[data-fill]"); day = await stored()
    check("two minutes: yesterday has the hours that were entered", len(day) == 48 and [day.count(c) for c in "CNE-"] == [17, 12, 3, 0], day)
    said = await text(); check("two minutes: where the day went, a rating and a next step", "You slept 6 h" in said and re.search(r"Daily rating\s+\d+%", said) and re.search(r"Productive\s+10 h", said) and "Next:" in said and "NaN" not in said, said)
    check("two minutes: nothing about times that are only a guess", "productive stretch was" not in said and "clock times are a guess" in said, said)
    check("two minutes: the goal stands beside yesterday", "Yesterday: 1.5 h" in said and "At least 0.5 h" in said, said); await tap("[data-higher='1.05']", 3)
    goal = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).goals"); check("two minutes: its number is saved", len(goal) == 1 and goal[0]["target"] == 120 and "At least 2 h" in await text(), str(goal)); check("two minutes: about twenty taps are enough", taps <= 20, str(taps))
    check("two minutes: the result fits on a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await tap("[data-again]"); check("two minutes: it can be entered again", await stored() == "" and await p.is_visible("[data-example='0']"))
    await p.click("#firstWeek [data-log]"); await p.wait_for_timeout(300); await p.click(".slot[data-slot='20']"); await p.fill("#activitySearch", "Work"); await p.click("#activityOptions button"); await go_to(p, "#breakdown")
    check("two minutes: logged times are never replaced by an example", not await p.is_visible("[data-example='0']") and "1 of 48" in await text(), await text()); check("no page errors (two minutes)", not errors, "; ".join(errors))


async def test_restore(browser):
    """A weekly copy is made by itself, brings everything back, can be undone, and goes when the account goes."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "restore@example.com")
    stored = lambda: p.evaluate("Object.keys(JSON.parse(localStorage.getItem('fake:db'))).filter(k=>k.startsWith('restore/'))"); full = lambda: p.inner_text("#profileDays")
    check("restore: nothing is copied without a full day", await stored() == [])
    await fill_days(p, "i=>i>0&&i<21?'N'.repeat(16)+'C'.repeat(32):null"); await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(2000)
    check("restore: one copy a week", len(await stored()) == 1, str(await stored())); await p.reload(); await p.wait_for_timeout(1500); check("restore: not one for every visit", len(await stored()) == 1)
    await fill_days(p, "i=>i===1?'N'.repeat(16)+'C'.repeat(32):null"); await p.wait_for_timeout(3000); await go_to(p, "#profile"); check("restore: the days are gone", await full() == "1", await full())
    await p.click("#missingHelp summary"); check("restore: three steps for missing entries", await p.locator("#missingHelp li").count() == 3 and await p.is_visible("#missingTell"))
    await p.click("#missingTell"); check("restore: the last one leads to the field for it", await p.evaluate("document.activeElement.name") == "text")
    await p.click("#showRestore"); await p.wait_for_timeout(400); check("restore: Profile lists the copy", "20 full days" in await p.inner_text("#restoreList"), await p.inner_text("#restoreList"))
    await p.click("#restoreList .btn"); check("restore: asks once more first", await full() == "1" and "Replace" in await p.inner_text("#restoreList .btn"))
    await p.click("#restoreList .btn"); await p.wait_for_timeout(3000); await go_to(p, "#profile"); check("restore: everything is back", await full() == "20", await full())
    await p.click("#showRestore"); await p.wait_for_timeout(400); row = p.locator("#restoreList li", has_text="before the last"); check("restore: what was there before is kept too", "1 full day" in await row.inner_text())
    await row.locator(".btn").click(); await row.locator(".btn").click(); await p.wait_for_timeout(3000); await go_to(p, "#profile"); check("restore: so going back can be undone", await full() == "1", await full())
    await p.evaluate("(async()=>{await window.__ledgerFakeBackend.deleteAccount('pass-12345678')})()"); check("restore: no copy is left after the account is deleted", await stored() == [])
    check("no page errors (restore)", not errors, "; ".join(errors))


async def test_results(browser):
    """What got done is one tap, stands next to the hours, and leaves the daily rating alone."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "results@example.com")
    await fill_days(p, """(()=>{const f=i=>i>0&&i<31?'N'.repeat(16)+'C'.repeat(i%3?14:22)+'O'.repeat(i%3?18:10):null;f.state=t=>({results:Object.fromEntries(Array.from({length:29},(_,k)=>[t-k-2,(k+2)%3?3:1]))});return f})()""")
    await go_to(p, "#insights"); rating = await p.evaluate("document.querySelector('#rangeCompare,#execHeadline').textContent"); bars = await p.inner_text("#resultsBars")
    check("results: by the length of the day", re.search(r"6 to 8 h\s+75%\s+\d+ days", bars) and re.search(r"10 h or more\s+25%", bars), bars)
    check("results: longer days did not get more done", "longer days don’t get more of what matters done. Begin with what matters most" in await p.inner_text("#resultsNote"), await p.inner_text("#resultsNote"))
    await go_to(p, "#breakdown"); await check_in(p); score = await p.evaluate("document.querySelector('#dailyRatingsCard').textContent")
    rows = p.locator("#checkinDialog .result-row"); await rows.nth(1).locator("button", has_text="All").click(); await rows.nth(0).locator("button", has_text="Half").click()
    pressed = lambda: p.evaluate("[...document.querySelectorAll('#checkinDialog [data-result][aria-pressed=true]')].map(b=>b.textContent).join()"); check("results: one tap each", await pressed() == "Half,All", await pressed())
    await rows.nth(0).locator("button", has_text="Half").click(); check("results: a second tap takes it back", await pressed() == "All")
    check("results: the rating stays the same", await p.evaluate("document.querySelector('#dailyRatingsCard').textContent") == score)
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await check_in(p); check("results: are kept", await pressed() == "All")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(200)
    check("phone: the answers fit", await p.evaluate("(d=>d.scrollWidth<=d.clientWidth+1)(document.querySelector('#checkinDialog'))")); await go_to(p, "#insights"); check("phone: the bars fit", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (results)", not errors, "; ".join(errors))


async def test_insight_graphics(browser):
    """Insights shows every finding as a graphic first and then says it in one line, and the two agree.
    The sample days depend on the weekday, so the date is fixed to one where the lengths of day clearly differ."""
    errors = []; p = await new_page(browser, errors); await p.clock.set_fixed_time("2026-12-27T12:00:00+01:00"); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(2500); await go_to(p, "#insights"); await p.wait_for_timeout(700)
    week = await p.evaluate("[...document.querySelectorAll('#execWeek .week-bar')].map(b=>[...b.children].map(s=>[parseFloat(s.title.split(': ')[1]),s.getBoundingClientRect().width]))")
    check("graphics: the week adds up to 168 hours, now and before", len(week) == 2 and all(abs(sum(h for h, _ in bar) - 168) < .3 for bar in week), str(week))
    check("graphics: the parts of the week are in proportion", all(abs(w / h - week[0][0][1] / week[0][0][0]) < .1 for h, w in week[0]), str(week[0]))
    said = re.search(r"Productive time is (up|down) ([\d.]+) h a week|as before", await p.inner_text("#execHeadline")); change = round(week[0][0][0] - week[1][0][0], 1)
    check("graphics: the headline says what the bars show", said and (abs(change) < .05 if not said.group(1) else abs(change - float(said.group(2)) * (1 if said.group(1) == "up" else -1)) < .11), f"{change} {said}")
    order = await p.evaluate("""[['#execWeek','#execHeadline'],['.step-rows','.focus-line'],['#energySleep','#energyFinding'],['#resultsBars','#resultsNote'],['#bestBars','#bestPeriod'],['#disciplineCorrelation','#disciplineFinding'],
      ...[...document.querySelectorAll('#ratingScatterCharts .card')].map(c=>[c.querySelector('svg'),c.querySelector('.finding')])].map(pair=>pair.map(x=>typeof x==='string'?document.querySelector(x):x)).map(([a,b])=>a.offsetParent===null&&!(a instanceof SVGElement)?'hidden':b.textContent&&a.getBoundingClientRect().bottom<=b.getBoundingClientRect().top+1?'':a.id||a.className)""")
    check("graphics: first the graphic, then the words", len(order) == 12 and not any(order), str(order))
    energy = [float(x) for x in await p.locator("#energySleep b").all_inner_texts()]; lift = float(re.search(r"[\d.]+", await p.inner_text("#energyFinding")).group())
    check("graphics: energy with and without enough sleep", len(energy) == 2 and abs(energy[0] - energy[1] - lift) < .01, f"{energy} {lift}")
    check("graphics: the length of day that gets the most done stands out", await p.locator("#resultsBars [data-best]").count() == 1 and ((await p.inner_text("#resultsBars [data-best] span")).lower() in (note := await p.inner_text("#resultsNote")) or "longest days also" in note), await p.inner_text("#resultsBlock, #resultsDetail"))
    rings = await p.evaluate("[...document.querySelectorAll('#execMatrix .ring')].map(r=>[r.textContent,r.querySelector('circle+circle').getAttribute('stroke-dasharray')])")
    check("graphics: every life area has its ring", len(rings) == 6 and all(abs(int(a[:-1]) - int(b.split()[0])) <= 1 for a, b in rings), str(rings))
    check("graphics: a goal that is not reached is not shown as 100%", not await p.evaluate("[...document.querySelectorAll('.exec-cell:is(.act,.building) .ring b')].some(b=>b.textContent==='100%')"))
    await p.click("#weekDetail summary"); columns = await p.locator(".day-columns b").all_inner_texts()
    check("graphics: the best day of the week is marked", len(columns) == 7 and float(await p.inner_text(".day-columns .best b")) == max(float(c) for c in columns if c != "–"), str(columns))
    await p.click("#ratingScatterCharts .graph-note summary"); check("graphics: how a graph is made is one click away", "Each dot is one fully logged day" in await p.inner_text("#ratingScatterCharts .graph-note"))
    await p.select_option("#insightRange", index=1); await p.wait_for_timeout(400)
    check("graphics: a whole year has a small graph for each measure", await p.locator(".range-tile").count() == 10 and "NaN" not in await p.inner_text("#rangeCompare"))
    await p.set_viewport_size({"width": 360, "height": 800}); await p.wait_for_timeout(300); check("phone: the graphics fit", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (graphics)", not errors, "; ".join(errors)); await p.close()


async def test_reminder(browser):
    """A reminder for the calendar, and an early start for other working hours."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "reminder@example.com")
    await fill_days(p, "i=>i>0&&i<41?'N'.repeat(20)+'K'.repeat(6)+'C'.repeat(16)+'H'.repeat(6):null"); await go_to(p, "#profile"); await p.evaluate("navigator.canShare=undefined")
    await p.fill("#remindAt", "20:30")
    async with p.expect_download() as d: await p.click("#remindSave")
    text = Path(await (await d.value).path()).read_text(encoding="utf-8")
    check("reminder: a calendar entry for every day", all(part in text for part in ("RRULE:FREQ=DAILY", "T203000", "T204000", "BEGIN:VALARM", "END:VCALENDAR")), text)
    late = await p.evaluate("lifeReminder.calendar('23:55','x')"); check("reminder: late in the evening it ends the same day", "T235500" in late and "T235900" in late, late)
    await p.select_option("#reviewDay", label="Friday"); await p.fill("#reviewAt", "17:15")
    async with p.expect_download() as d: await p.click("#reviewRemind")
    week = Path(await (await d.value).path()).read_text(encoding="utf-8"); start = datetime.datetime.strptime(re.search(r"DTSTART:(\d{8})T171500", week)[1], "%Y%m%d").date()
    check("reminder: the weekly review on the next chosen day", "RRULE:FREQ=WEEKLY;BYDAY=FR" in week and start.weekday() == 4 and "SUMMARY:Review your week" in week and "/app/insights/weekly-review" in week and "weekly-review@" in week, week)
    same = await p.evaluate("lifeReminder.calendar('18:00','x',new Date(2026,11,27,12),0)"); check("reminder: today when it is that day", "DTSTART:20261227T180000" in same, same)
    later = await p.evaluate("lifeReminder.calendar('18:00','x',new Date(2026,11,28,12),0)"); check("reminder: into the next year", "DTSTART:20270103T180000" in later, later)
    medal = lambda: p.evaluate("(()=>{const r=progressRules.badgeRules().find(r=>r[0]==='Early advantage');return [r[2],r[3]({firstSlot:26})]})()")
    check("early: before 09:00 at first", await medal() == ["days starting productive work before 09:00", False], str(await medal()))
    await p.select_option("#earlyStart", label="14:00"); await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500)
    check("early: follows other working hours, and is kept", await medal() == ["days starting productive work before 14:00", True] and await p.input_value("#earlyStart") == "28", str(await medal()))
    check("no page errors (reminder)", not errors, "; ".join(errors))

async def test_share_profile(browser):
    """A picture with the character, rank, level, XP and 90-day score, in three shapes, with the username on top unless it is hidden."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "share@example.com", name="Private Person")
    # Every text drawn on a canvas is noted, with the picture it is on.
    await p.context.add_init_script("window.drawn=[];{const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...r){if([1080,1200].includes(this.canvas.width))drawn.push(t.toUpperCase());return f.call(this,t,...r)}}")
    await fill_days(p, "i=>i>0&&i<121?'N'.repeat(16)+'C'.repeat(i<60?14:6)+'K'.repeat(4)+'H'.repeat(i<60?14:22):null"); await p.evaluate("navigator.canShare=undefined")
    size = lambda: p.evaluate("(async()=>{const i=document.getElementById('sharePicture');await i.decode();return [i.naturalWidth,i.naturalHeight]})()")
    ready = lambda: p.wait_for_selector("#shareSave:enabled")
    await go_to(p, "#breakdown"); dashboard = await p.evaluate("[document.querySelector('.card-score strong').textContent,document.querySelector('#pgProfile h2').textContent,document.querySelector('#pgProfile .pg-row b').textContent,document.querySelector('.pg-rank').title.replace('Provisional · ','')]")
    await p.route("**/share.js", lambda route: route.abort()); await p.click("#pgProfile [data-act=share]"); await p.wait_for_selector("#progressDialog[open]")
    check("share: without a connection it says so, and works once there is one", "No connection" in await p.inner_text("#progressMessage")); await p.click("#closeProgressDialog"); await p.unroute("**/share.js")
    await p.click("#pgProfile [data-act=share]"); await ready(); drawn = await p.evaluate("drawn")
    check("share: score, level and rank are those of the Dashboard", all(text in drawn for text in (dashboard[0], dashboard[1].split()[-1], "LEVEL", dashboard[3].upper())) and "90-DAY SCORE" in drawn, f"{dashboard} {drawn}")
    check("share: no XP on it", not any("XP" in text or text == dashboard[2].split()[0] for text in drawn), str(drawn))
    check("share: the days too", "120 DAYS LOGGED" in drawn, str(drawn))
    check("share: no name unless one is typed", not any("PRIVATE" in text for text in drawn), str(drawn))
    sizes = [await size()]
    for shape in ("story", "wide"): await p.click(f"[data-shape={shape}]"); await ready(); sizes.append(await size())
    check("share: a post, a story and a wide picture", sizes == [[1080, 1350], [1080, 1920], [1200, 630]], str(sizes))
    await p.evaluate("drawn.length=0"); await p.fill("#shareName", "Ana"); await ready(); check("share: with the name typed", "ANA" in await p.evaluate("drawn"), str(await p.evaluate("drawn")))
    await p.click("[data-shape=post]"); await ready(); check("share: the username takes the top of the picture", "ANA" in (drawn := await p.evaluate("drawn"))[-12:] and "LIFEALPHA" not in drawn[drawn.index("ANA"):], str(drawn))
    await p.evaluate("drawn.length=0"); await p.click("#shareShowName"); await ready(); check("share: one switch hides the username", "ANA" not in await p.evaluate("drawn") and "LIFEALPHA" in await p.evaluate("drawn"))
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1800); await p.evaluate("navigator.canShare=undefined"); await go_to(p, "#profile")
    check("share: Profile has the username and the choice, also after a reload", await p.input_value("#username") == "Ana" and not await p.is_checked("#showUsername"))
    await p.fill("#username", "  Ana   K "); await p.click("#showUsername"); await p.evaluate("drawn.length=0"); await p.click("#shareCard"); await ready()
    check("share: a change in Profile is on the picture", "ANA K" in await p.evaluate("drawn") and await p.input_value("#shareName") == "Ana K", str(await p.evaluate("drawn"))); await p.click("[data-shape=wide]"); await ready()
    async with p.expect_download() as d: await p.click("#shareSave")
    data = Path(await (await d.value).path()).read_bytes(); check("share: is saved as a picture", data[:4] == b"\x89PNG" and len(data) > 50000, str(len(data)))
    await p.evaluate("()=>{navigator.canShare=()=>true;navigator.share=async d=>{window.sent=d.files[0].name}}"); await p.click("[data-shape=post]"); await ready(); await p.click("#shareSend")
    check("share: goes to the phone's own share menu", await p.evaluate("sent") == "lifealpha-post.png")
    # The score alone decides the colour, and nothing in the window changes it.
    tiers = await p.evaluate("""(async()=>{const r=progressRules.readRules().overall,open=lifeShare.open,seen=[];let s;lifeShare.open=d=>{s=d};document.querySelector('#shareCard').click();await new Promise(r=>setTimeout(r));lifeShare.open=open;return [s.score,s.tier,s.silver,s.gold,r]})()""")
    check("share: the colour follows the score", tiers[1] == ("gold" if tiers[0] >= tiers[3] else "silver" if tiers[0] >= tiers[2] else "bronze") and tiers[2:4] == tiers[4] and f"silver from {tiers[2]}, gold from {tiers[3]}" in await p.inner_text("#shareColour"), str(tiers))
    check("share: the colour cannot be chosen", await p.evaluate("[...document.querySelectorAll('#shareDialog button,#shareDialog input,#shareDialog select')].map(b=>b.id||b.dataset.shape).join()") == "post,story,wide,shareName,shareShowName,closeShare,shareSave,shareSend")
    check("share: in the typefaces of the picture", await p.evaluate("[...document.fonts].filter(f=>f.family.includes('LifeAlpha')&&!f.family.includes('Digits')&&f.status==='loaded').length") == 4)
    await p.set_viewport_size({"width": 390, "height": 740}); await p.wait_for_timeout(200)
    check("phone: the picture and its buttons fit", await p.evaluate("(d=>{const b=d.getBoundingClientRect(),s=document.querySelector('#shareSend').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1&&s.bottom<=innerHeight})(document.querySelector('#shareDialog'))"))
    await p.evaluate("lifeLanguage.choose('sl')"); await p.wait_for_timeout(500); await p.evaluate("drawn.length=0;lifeLanguage.missing.clear()"); await p.fill("#shareName", "Reading"); await ready()
    left = await p.evaluate("[...lifeLanguage.missing].filter(t=>!['LifeAlpha','lifealpha.app'].includes(t))"); check("share: the picture is translated, the name is not", not left and "Reading" not in left, str(left))
    await p.evaluate("lifeLanguage.choose('en')"); await p.click("#closeShare")
    await go_to(p, "#profile"); await p.click("#showGame"); await p.evaluate("drawn.length=0"); await p.click("#shareCard"); await ready(); drawn = " ".join(await p.evaluate("drawn"))
    check("share: without the game, only the score and the days", "90-DAY SCORE" in drawn and "120 DAYS LOGGED" in drawn and "120 DAYS IN A ROW AT BEST" in drawn and not re.search("LEVEL|XP|RANK", drawn), drawn)
    await fill_days(p, "i=>null"); await go_to(p, "#profile"); await p.click("#shareCard"); await ready(); check("share: says what is missing at the start", "Log one full day" in await p.inner_text("#shareNote"))
    check("no page errors (share)", not errors, "; ".join(errors))


async def test_rating_in_card(browser):
    """The character, its rank, 90-day score and level are one card."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "rating-card@example.com")
    await fill_days(p, "i=>i>0&&i<121?'N'.repeat(16)+'C'.repeat(i%7+6)+'K'.repeat(4)+'H'.repeat(22-i%7):null"); await go_to(p, "#breakdown")
    plate = lambda where: p.evaluate("q=>[...document.querySelectorAll(q+' .card-ratings strong')].map(n=>n.textContent)", where)
    shown = await plate("#pgProfile"); check("rating card: only the 90-day score, on the Dashboard once", len(shown) == 1 and all(n.isdigit() for n in shown) and await p.locator("#dashboardView :is(.card-ratings,.pg-overall)").count() == 1, str(shown))
    check("rating card: the rank and the level of the page are on it", await p.evaluate("(q=>q('.card-level b').textContent===q('h2').textContent.match(/\\d+/)[0]&&q('.pg-rank').title.endsWith(q('.pg-rank small').textContent))(x=>document.querySelector('#pgProfile '+x))"))
    metal = "q=>{const r=document.querySelector(q+' .card-ratings'),f=document.querySelector(q+' .trading-card');return ['gold','silver','bronze'].filter(m=>f.classList.contains(m)&&r.classList.contains(m)).length===1&&!!f.querySelector('.dial')&&!!f.querySelector('canvas')}"
    check("portrait: the character's frame has the metal of the rating", await p.evaluate(metal, "#pgProfile"))
    await go_to(p, "#insights"); check("portrait: the same frame in Insights", await p.evaluate(metal, "#summaryCharacter")); check("rating card: the same in Insights", len(await plate("#summaryCharacter")) == 1 and await p.locator("#summaryCharacter [id^=pg]").count() == 0)
    await go_to(p, "#breakdown"); await p.click("[data-tab=year]"); check("rating card: also in Year in review", len(await plate("#pgProfile")) == 1); await p.click("[data-tab=overview]"); await p.click("#pgProfile .pg-size")
    fits = "(()=>{const o=document.querySelector('#pgProfile .card-ratings'),box=n=>n.getBoundingClientRect(),r=box(o),c=box(document.querySelector('#pgExplorer')),t=box(document.querySelector('#pgProfile .pg-hero-text')),h=box(document.querySelector('#pgProfile')),k=box(document.querySelector('#pgProfile .pg-rank')),d=box(document.querySelector('#pgProfile .trading-card')),l=box(document.querySelector('#pgProfile .card-level')),m=box(document.querySelector('#pgProfile .card-score strong'));return o.scrollWidth<=o.clientWidth+1&&[...o.querySelectorAll('strong,small,b')].every(n=>{const t=document.createRange();t.selectNodeContents(n);return box(t).right<=r.right})&&r.top>=c.bottom-1&&r.bottom<=h.bottom&&r.right<=h.right&&(t.right<=d.left||t.bottom<=d.top)&&[c,r,k,l].every(b=>b.left>=d.left-1&&b.right<=d.right+1&&b.top>=d.top&&b.bottom<=d.bottom)&&k.top>=c.bottom-1&&k.right<=m.left&&m.right<=l.left&&document.documentElement.scrollWidth<=innerWidth+1})()"
    bad = []
    for language in ("en", "sl", "de", "es", "fr"):
        await p.evaluate("l=>lifeLanguage.choose(l)", language); await p.wait_for_timeout(300)
        for width in (320, 390, 700, 820, 1024, 1300):
            await p.set_viewport_size({"width": width, "height": 860}); await p.wait_for_timeout(80)
            if not await p.evaluate(fits): bad.append(f"{language} {width}")
    check("rating card: one card with the character, rank, score and level, clear of the text, on every screen in every language", not bad, str(bad))
    check("no page errors (rating card)", not errors, "; ".join(errors))

async def test_routines(browser):
    """What is ticked in a routine adds up to its points, in Data and in Daily input, and typed points still work."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "routine@example.com")
    state = lambda: p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid))")
    today = await p.evaluate("(()=>{const d=new Date();return Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5)})()")
    await go_to(p, "#entry"); await p.click("#entryToday"); text = await p.inner_text("#focusForm")
    check("routines: both are named in full, and J.R. is gone", "M.R. · Morning routine" in text and "N.R. · Night routine" in text and "J.R." not in await p.content(), text)
    async def fill(kind, *items):
        await p.click(f"#{kind}Edit summary")
        for i, (name, points) in enumerate(items):
            if i: await p.click(f"#{kind}Edit >> text=+ Item")
            row = p.locator(f"#{kind}Edit .routine-row").nth(i)
            await row.locator("[type=text]").fill(name); await row.locator("[type=number]").fill(points); await row.locator("[type=number]").press("Tab")
    await fill("morning", ("Water", "10"), ("<b>Walk</b>", "20.5"), ("Snooze", "-5")); await fill("night", ("Plan tomorrow", "15"))
    await p.click("#morningItems button >> nth=0"); await p.click("#morningItems button >> nth=1"); await p.click("#morningItems button >> nth=2")
    s = await state()
    check("routines: what is ticked adds up, also below zero", await p.input_value("#focusMR") == "25.5" and s["focusEdits"][str(today)] == [25.5, None, None], str(s["focusEdits"]))
    check("routines: a name is plain text", "<b>Walk</b>" in await p.inner_text("#morningItems"))
    await p.click("#morningItems button >> nth=1"); check("routines: ticked again takes it back", await p.input_value("#focusMR") == "5")
    await p.fill("#focusMR", "40"); await p.click("#focusForm [type=submit]"); check("routines: typed points still work", (await state())["focusEdits"][str(today)][0] == 40)
    await go_to(p, "#breakdown"); await p.click("#openCheckin"); await p.wait_for_timeout(200)
    await p.fill("#checkinMR", "33"); await p.click("#checkinDiscipline [data-routine^=night]"); await p.wait_for_timeout(200); s = await state()
    check("routines: Daily input ticks last night and keeps what was typed", s["focusEdits"][str(today - 1)][2] == 15 and s["focusEdits"][str(today)][0] == 33 and await p.input_value("#checkinNR") == "15", str(s["focusEdits"]))
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(100)
    check("routines: Daily input fits a phone", await p.evaluate("(d=>d.scrollWidth<=d.clientWidth)(document.getElementById('checkinDialog'))"))
    await p.click("#closeCheckin"); await go_to(p, "#entry"); check("routines: Data fits a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await p.wait_for_timeout(2500); await p.reload(); await p.wait_for_timeout(1500); s = await state()
    check("routines: kept after a reload", [i["name"] for i in s["routines"]["morning"]] == ["Water", "<b>Walk</b>", "Snooze"] and s["routineDone"][str(today - 1)] == {s["routines"]["night"][0]["id"]: True}, str(s.get("routines")))
    # Two devices: each ticked something else on the same day, and one of them added an item.
    both = await p.evaluate("""()=>{const base={routines:{morning:[{id:'a',name:'A',points:1}],night:[]},routineDone:{5:{a:true}}},copy=()=>structuredClone(base),mine=copy(),theirs=copy();
      mine.routineDone[5].b=true;theirs.routineDone[5].c=true;delete theirs.routineDone[5].a;theirs.routines.morning.push({id:'c',name:'C',points:2});
      const r=mergeLedgers.merge(base,mine,theirs,{activities:[],slots:{}});return [Object.keys(r.routineDone[5]).sort().join(),r.routines.morning.length]}""")
    check("routines: two devices keep what each of them ticked", both == ["b,c", 2], str(both))
    check("routines: damaged data is left out", await p.evaluate("(()=>{const r=lifeRoutines.read({morning:[{id:'a',name:' ',points:1},{id:'a b',name:'x',points:1},{id:'b',name:'x',points:'1'},{id:'c',name:'ok',points:1},{id:'c',name:'twice',points:1}]});return r.morning.length===1&&r.night.length===0&&Object.keys(lifeRoutines.readDone({5:{a:1},6:{a:true},x:{a:true}},0,10)).join()==='6'})()"))
    check("no page errors (routines)", not errors, "; ".join(errors))

async def test_better_medals(browser):
    """Medals for a person's own sleep goal, for weeks better than before, and for less screen time."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "better@example.com")
    # 70 days with 4 hours of screens, then 21 days with 2 hours and more work, all with 8 hours of sleep. L: screens, C: work, N: sleep, H: family.
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    n, w, s, h = (chr(65 + letters.index(code)) for code in ("3.01", "1.03", "2.05", "2.01"))
    await fill_days(p, "(i,day)=>{const sun=(day+4)%7;if(i<1||i>120)return null;return i<=28?'" + n * 16 + w * 20 + s * 4 + h * 8 + "':'" + n * 16 + w * 16 + s * 8 + h * 8 + "'}")
    await go_to(p, "#breakdown"); await p.click('#progressTabs [data-tab="achievements"]'); await p.wait_for_timeout(500)
    tile = lambda name: p.locator("#progressView article, .pg-tiles article").filter(has=p.locator(f"h3:text-is('{name}')")).first.inner_text()
    rested, better, broken = await tile("Rested week"), await tile("Getting better"), await tile("Habit broken")
    check("medals: a week of enough sleep is earned", "Level" in rested and "in a week" in rested, rested)
    check("medals: better weeks are counted in weeks", "weeks" in better, better)
    check("medals: less screen time than before counts", "weeks" in broken and ("earned" in broken or "0 of 3" not in broken), broken)
    await p.evaluate("(()=>{const k='time-ledger-state-v2:'+ledgerCloud.uid;const s=JSON.parse(localStorage.getItem(k));s.progress={...s.progress,rules:{badges:Array(20).fill(5)}};s.savedAt=Date.now()+9000;localStorage.setItem(k,JSON.stringify(s))})()")
    saved = await p.evaluate("progressRules.readRules({rules:{badges:Array(20).fill(5)}}).badges")
    check("medals: requirements saved before keep their values", saved[:12] == [5] * 12 and saved[12] == 5 and saved[20:] == [7, 4, 3, 5, 5, 7, 7, 3], str(saved))
    check("no page errors (better medals)", not errors, "; ".join(errors))

async def test_more_medals(browser):
    """Finisher, What mattered, Steady bedtime and Comeback: each earned by the real thing, and not by half of it."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "more@example.com")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    n, w, c, h = (chr(65 + letters.index(code)) for code in ("3.01", "1.03", "1.06", "2.01"))
    # 28 full days up to yesterday, but none 15 to 18 days ago. Asleep at 23:00 until then, afterwards at 22:00 or 24:00 in turn.
    day = lambda late: n * 14 + w * 18 + c * 4 + h * 8 + (h * 4 if late == 2 else h * 2 + n * 2 if late == 1 else n * 4)
    await fill_days(p, "i=>i<1||i>28||(i>=15&&i<=18)?null:i>18?'" + day(1) + "':i%2?'" + day(0) + "':'" + day(2) + "'")
    await p.evaluate("""(()=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)),d=new Date(),today=Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5);
      s.results={};for(let i=1;i<=28;i++)s.results[today-i]=i<=14?4:3;
      s.library={...s.library,items:['a','b','c','d','e','f'].map((name,i)=>({kind:'book',name,by:'',status:'done',day:today-(i<5?20:17)}))};s.savedAt=Date.now()+9000;localStorage.setItem(k,JSON.stringify(s))})()""")
    await p.reload(); await p.wait_for_timeout(1500)
    await go_to(p, "#breakdown"); await p.click('#progressTabs [data-tab="achievements"]'); await p.wait_for_timeout(500)
    tile = lambda name: p.locator(".pg-tiles article").filter(has=p.locator(f"h3:text-is('{name}')")).first.inner_text()
    done, mattered, steady, back, creator = [await tile(name) for name in ("Finisher", "What mattered", "Steady bedtime", "Comeback", "Creator")]
    check("medals: five finished things earn one, the sixth starts the next", "1 earned" in done and "1 of 5 things" in done, done)
    check("medals: only days with everything done count", "earned" in mattered and "1 earned" in mattered or "2 earned" in mattered, mattered)
    check("medals: a week of the same bedtime is earned once, and an uneven one ends it", "1 earned" in steady and "nights in a row" in steady, steady)
    check("medals: seven days after a break are earned once per return", "1 earned" in back and "14 days in a row" in back, back)
    check("medals: Creator counts hours of Creation", "hours of Creation" in creator and "earned" in creator, creator)
    check("no page errors (more medals)", not errors, "; ".join(errors))

async def test_weak_area(browser):
    """Resources starts with the area furthest from its goal, and leaves it out when there is none or too few days."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "weak@example.com")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    of = lambda code: chr(65 + letters.index(code))
    await go_to(p, "#resources"); await p.wait_for_timeout(700)
    check("weak area: nothing is shown without days", not await p.locator("#weakArea").count())
    day = of("3.01") * 16 + of("1.03") * 16 + of("2.01") * 6 + of("1.05") * 3 + of("1.02") * 3 + of("2.05") * 4
    await fill_days(p, "i=>i>0&&i<40?'" + day + "':null"); await go_to(p, "#resources"); await p.wait_for_timeout(700)
    words = await p.inner_text("#weakArea")
    check("weak area: no sport at all comes first, with its book", "Sport" in words and "0.0 h a week" in words and all(t in words for t in ("Spark", "Strength Running", "Free Solo", "Science of Exercise")), words)
    # Finishing something adds XP once, whatever is chosen afterwards.
    total = lambda: p.evaluate("(()=>{const d=JSON.parse(JSON.stringify(window.lifeAlphaResources.finished(window.lifeAlphaResources.readLibrary(JSON.parse(localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)).library).items)));return [d.count,d.xp]})()")
    status = lambda title, value: p.locator("#weakArea .resource-item", has=p.locator(f"h3:text-is('{title}')")).locator("select").select_option(value)
    await status("Spark", "done"); await p.wait_for_timeout(200); await p.click("#shareList >> text=Keep private")
    check("weak area: a finished book is 100 XP", await total() == [1, 100] and "+100 XP" in await p.inner_text(".my-list"), str(await total()))
    await status("Spark", "now"); check("weak area: not finished after all, no XP", await total() == [0, 0])
    await status("Spark", "done"); await status("Free Solo", "done"); check("weak area: a film is 20 XP, and the book counts once", await total() == [2, 120], str(await total()))
    await status("Science of Exercise", "done"); check("weak area: at most 200 XP a day", await total() == [3, 200], str(await total()))
    older = await p.evaluate("window.lifeAlphaResources.finished([{kind:'book',status:'done',day:10},{kind:'product',status:'done',day:10},{kind:'film',status:'done',day:12}],11)")
    check("weak area: XP counts from its day, and buying earns none", older == {"count": 1, "xp": 100}, str(older))
    await go_to(p, "#breakdown"); await p.click("#pgProfile .pg-size"); await p.click("[data-act=xp]"); text = await p.inner_text("dialog[open]")
    check("weak area: How XP works names it", "Finished in My list: 3 · 200 XP" in text and "20 XP for a podcast or film" in text, text)
    await p.keyboard.press("Escape"); await go_to(p, "#resources"); await p.wait_for_timeout(500)
    await p.set_viewport_size({"width": 390, "height": 844}); await p.wait_for_timeout(200)
    check("weak area: fits a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (weak area)", not errors, "; ".join(errors))


async def test_lucky_links(browser):
    """Habits that have nothing to do with the result are not recommended, however many are compared; a real one is found."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "luck@example.com")
    await p.add_script_tag(url=BASE + "drivers.js")   # fetched only where it is needed
    run = """()=>{let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,wave=(n,keep)=>{let v=0;return Array.from({length:n},()=>v=keep*v+rnd()-.5)};
      let lucky=0,real=0;const rounds=60;
      for(let k=0;k<rounds;k++){const habits=Array.from({length:30},()=>wave(300,.8)),result=wave(300,.8),good=wave(300,.3);
        const days=result.map((y,i)=>({day:i,period:String(Math.floor(i/90)),y:y+1.2*good[i]})),factors=habits.map((h,j)=>({name:'h'+j,value:d=>h[d.day]}));
        const found=lifeDrivers.find(days,[...factors,{name:'good',value:d=>good[d.day]}],d=>d.y);
        lucky+=found.some(l=>l.factor.name!=='good');real+=found.some(l=>l.factor.name==='good'&&l.difference>0);}
      return [lucky/rounds,real/rounds,lifeDrivers.clearFor(1),lifeDrivers.clearFor(30)]}"""
    lucky, real, one, thirty = await p.evaluate(run)
    check("luck: 30 habits without a link are rarely recommended (it was almost always, before)", lucky <= .2, str(lucky))
    check("luck: a habit that really helps is found", real >= .95, str(real))
    check("luck: more habits need a clearer link", abs(one - 1.96) < .01 and 3.1 < thirty < 3.2, f"{one} {thirty}")
    check("no page errors (luck)", not errors, "; ".join(errors))


async def test_screen_reader(browser):
    """What a screen reader gets: names for everything that can be used, one order of headings, the page that opened, and readable contrast."""
    errors = []; p = await new_page(browser, errors); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(1800)
    await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    nameless = """()=>[...document.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=img],canvas[role]')].filter(n=>n.offsetParent&&!n.closest('[aria-hidden=true]')&&n.type!=='hidden').filter(n=>{
      const text=(n.getAttribute('aria-label')||n.title||(n.getAttribute('aria-labelledby')||'').split(' ').map(i=>document.getElementById(i)?.textContent).join('')||[...(n.labels??[])].map(l=>l.textContent).join('')||n.textContent||[...n.querySelectorAll('img')].map(i=>i.alt).join('')||n.placeholder||'').trim();return !text}).map(n=>n.outerHTML.slice(0,120))"""
    missing = []; titles = {}
    for page in ("breakdown", "insights", "ratings", "goals", "entry", "profile", "resources", "focus", "catalogue"):
        await go_to(p, "#" + page); await p.wait_for_timeout(250)
        missing += [page + ": " + x for x in await p.evaluate(nameless)]; titles[page] = await p.title()
    check("screen reader: every button, field and picture has a name", not missing, "; ".join(missing[:4]))
    check("screen reader: the tab names the page", len(set(titles.values())) == len(titles) and titles["goals"] == "Goals · LifeAlpha", str(titles))
    await go_to(p, "#insights")
    check("screen reader: the page that opened is read out", await p.inner_text("#pageName") == "Insights", await p.inner_text("#pageName"))
    lists = await p.evaluate("[...document.querySelectorAll('[role=list]')].every(l=>[...l.children].every(c=>c.getAttribute('role')==='listitem'))&&!document.querySelector('[role=cell]')")
    check("screen reader: lists hold list items only", lists)
    pale = await p.evaluate("""()=>{const lum=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
      const back=n=>{for(;n;n=n.parentElement){const b=getComputedStyle(n).backgroundColor;if(!/, 0\\)$|transparent/.test(b))return b}return 'rgb(255,255,255)'};
      return [...document.querySelectorAll('.focus-line b,.results-bars [data-few=true] :is(b,small)')].filter(n=>n.offsetParent).map(n=>{const a=lum(getComputedStyle(n).color),b=lum(back(n));return [(Math.max(a,b)+.05)/(Math.min(a,b)+.05),n.textContent]}).filter(([r])=>r<4.5)}""")
    check("screen reader: pale words can be read", not pale, str(pale))
    check("no page errors (screen reader)", not errors, "; ".join(errors))


async def test_terms(browser):
    """The terms of use open from the home page and from creating an account, in the chosen language."""
    errors = []; p = await new_page(browser, errors); await p.goto(BASE); await p.wait_for_timeout(400)
    check("terms: signing in does not ask for them", not await p.is_visible("#acceptTerms"))
    await p.click("#tabSignup"); check("terms: creating an account names them", await p.is_visible("#acceptTerms a[href='/terms']"))
    await p.click("footer a[href='/terms']"); await p.wait_for_timeout(400)
    words = await p.inner_text("main")
    check("terms: say whose the data is and how to leave", "What you log is yours" in words and "at least 30 days before" in words and await p.locator("main h2").count() == 8, words[:200])
    await p.evaluate("lifeLanguage.choose('sl')"); await p.wait_for_timeout(500)
    left = [t for t in await p.evaluate("[...lifeLanguage.missing]") if t not in ("LifeAlpha", "akorsic")]
    check("terms: every sentence is translated", "Kar vneseš, je tvoje" in await p.inner_text("main") and not left, str(left))
    check("no page errors (terms)", not errors, "; ".join(errors))


async def test_second_step(browser):
    """The second step at sign-in: hidden until the project has it, set up in Profile, asked for at the next sign-in, and switched off again."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "step@example.com", "step-pass-123")
    await go_to(p, "#profile"); check("second step: off, and out of reach while the project does not have it", await p.is_visible("#stepSwitch") and await p.is_disabled("#stepSwitch") and not await p.is_checked("#stepSwitch") and "Not available yet" in await p.inner_text("#stepCard"))
    await p.evaluate("localStorage.setItem('fake:secondStep','1')"); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#profile")
    check("second step: off by default", not await p.is_checked("#stepSwitch"))
    await p.click("#stepSwitch"); await p.wait_for_timeout(200); await p.click("#stepSwitch"); await p.wait_for_timeout(200)
    check("second step: can be left before the first code", not await p.is_checked("#stepSwitch") and not await p.is_visible("#stepForm"))
    await p.click("#stepSwitch"); await p.wait_for_timeout(200)
    check("second step: shows a key to copy", await p.inner_text("#stepKey") == "ABCD EFGH 2345 6789", await p.inner_text("#stepKey"))
    await p.fill("#stepCode", "000000"); await p.click("#stepForm button"); await p.wait_for_timeout(200)
    check("second step: a wrong code does not switch it on", "not right" in await p.inner_text("#stepStatus") and await p.is_visible("#stepForm"))
    await p.fill("#stepCode", "123456"); await p.click("#stepForm button"); await p.wait_for_timeout(200)
    check("second step: on", await p.is_checked("#stepSwitch") and not await p.is_visible("#stepForm"), await p.inner_text("#stepStatus"))
    await p.click("#profileLogout"); await p.wait_for_timeout(1000)
    async def sign_in():
        await p.fill("#emailInput", "step@example.com"); await p.fill("#passwordInput", "step-pass-123"); await p.click("#submitBtn"); await p.wait_for_selector("#codeInput", timeout=5000)
    await sign_in(); await p.click("#codeDialog button[type=button]"); await p.wait_for_timeout(200)
    check("second step: the password alone does not sign in", "/app" not in p.url and await p.is_enabled("#submitBtn"))
    await sign_in(); await p.fill("#codeInput", "999999"); await p.keyboard.press("Enter"); await p.wait_for_timeout(200)
    check("second step: a wrong code can be corrected", "not right" in await p.inner_text("#codeDialog"))
    await p.fill("#codeInput", "123456"); await p.keyboard.press("Enter"); await p.wait_for_timeout(1800)
    check("second step: the right code signs in", "/app/" in p.url, p.url)
    await go_to(p, "#profile"); await p.click("#stepSwitch"); await p.wait_for_timeout(200)
    check("second step: off again", not await p.is_checked("#stepSwitch") and "Off." in await p.inner_text("#stepStatus"))
    # The real backend, with small stand-ins for Google's files: the code goes to the right place.
    sdk = {"app": "export const initializeApp=()=>({})", "firestore": "export const getFirestore=()=>({})", "auth": """
      const user={uid:'x',email:'x@example.com',providerData:[],metadata:{}};export const indexedDBLocalPersistence=0,browserLocalPersistence=0,browserPopupRedirectResolver=0;
      export const initializeAuth=()=>({}),onAuthStateChanged=(a,f)=>{setTimeout(()=>f(null));return ()=>{}};
      export const signInWithEmailAndPassword=async()=>{throw Object.assign(new Error('x'),{code:'auth/multi-factor-auth-required'})};
      export const TotpMultiFactorGenerator={FACTOR_ID:'totp',assertionForSignIn:(uid,code)=>uid+':'+code};
      export const getMultiFactorResolver=()=>({hints:[{factorId:'phone',uid:'p'},{factorId:'totp',uid:'t'}],resolveSignIn:async a=>{window.__assertion=a;return {user}}});"""}
    async def serve(route): await route.fulfill(status=200, content_type="text/javascript", headers={"Access-Control-Allow-Origin": "*"}, body=sdk[re.search(r"firebase-(\w+)\.js", route.request.url).group(1)])
    await p.route("https://www.gstatic.com/**", serve)
    asked = p.evaluate("(async()=>{const fake=window.__ledgerFakeBackend;window.__ledgerFakeBackend=undefined;try{const be=await (await import('/backend.js?real')).backend();return (await be.signIn('a','b')).uid+' '+window.__assertion}finally{window.__ledgerFakeBackend=fake}})()")
    asked = asyncio.ensure_future(asked); await p.wait_for_selector("#codeInput"); await p.fill("#codeInput", "654321"); await p.keyboard.press("Enter")
    check("second step: Firebase gets the code for the authenticator app", await asked == "x t:654321")
    check("no page errors (second step)", not errors, "; ".join(errors))


async def test_headers(browser):
    """The pages work with the security headers of firebase.json, and nothing of theirs is blocked."""
    hosting = json.loads((ROOT / "firebase.json").read_text())["hosting"]
    sent = {h["key"]: h["value"] for h in hosting["headers"][0]["headers"]}
    check("headers: the ones that matter are there", {"Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options"} <= set(sent) and "frame-ancestors 'none'" in sent["Content-Security-Policy"])
    check("headers: tests and documents stay out of the site", {"tests/**", "docs/**"} <= set(hosting["ignore"]))
    errors = []; p = await new_page(browser, errors); blocked = []
    async def with_headers(route):
        path = file_at(route.request.url[len(BASE):])[1]
        if not path.is_file(): return await route.fulfill(status=404, body="")
        await route.fulfill(status=200, body=path.read_bytes(), headers={**sent, "Content-Type": mimetypes.guess_type(str(path))[0] or "text/plain"})
    await p.context.route(BASE + "**", with_headers)
    p.on("console", lambda m: blocked.append(m.text[:160]) if "Content Security Policy" in m.text else None)
    for name in ("", "tools", "privacy", "admin"): await p.goto(BASE + name); await p.wait_for_timeout(300)
    await sign_up(p, "headers@example.com"); check("headers: signing up works", "/app/" in p.url, p.url)
    for page in ("breakdown", "insights", "goals", "entry", "resources", "profile"): await go_to(p, "#" + page)
    await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(1500); await go_to(p, "#insights")
    # Without the headers of a server, the pages themselves carry the same policy. The app and Admin leave out Google Analytics.
    own = {str(x.relative_to(ROOT)): re.search(r'Content-Security-Policy" content="([^"]*)"', x.read_text(encoding="utf-8")).group(1) + "; frame-ancestors 'none'" for x in [*ROOT.glob("*.html"), *ROOT.glob("tools/*.html"), *ROOT.glob("app/**/*.html")]}
    policy = sent["Content-Security-Policy"]; closed = policy.replace(" https://www.googletagmanager.com", "").replace(" https://*.google-analytics.com", "")
    leads = "default-src 'none'; script-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"   # the small files that only lead to a page
    sys.path.insert(0, str(ROOT / "scripts")); import addresses
    wrong = [n for n, o in own.items() if o != (leads if n in addresses.FILES else closed if n in ("app.html", "admin.html") else policy)]
    check("headers: every page carries the policy of the server", closed != policy and not wrong, str(wrong))
    ran = await p.evaluate("""()=>new Promise(done=>{const s=document.createElement('script');s.src='https://evil.example/x.js';s.onload=()=>done('ran');s.onerror=()=>done('blocked');document.addEventListener('securitypolicyviolation',e=>done('policy '+e.effectiveDirective),{once:true});document.head.append(s)})""")
    check("headers: code from another address is refused", ran.startswith("policy script-src"), ran); blocked[:] = [b for b in blocked if "evil.example" not in b]
    # Logging out leaves nothing of the time log behind in this browser.
    await p.goto(BASE); await p.evaluate("window.__ledgerFakeBackend.signOut()"); await sign_up(p, "leaves@example.com")
    kept = "Object.keys(localStorage).filter(k=>/^time-ledger-(state|common|layout)/.test(k)&&k.endsWith(':'+localStorage.__uid)).length"
    await p.evaluate("localStorage.__uid=window.ledgerCloud.uid"); await fill_days(p, "i=>i===1?'A'.repeat(48):null"); before = await p.evaluate(kept)
    await go_to(p, "#profile"); await p.click("#profileLogout"); await p.wait_for_timeout(1200)
    check("headers: logging out removes the copy in this browser", before > 0 and not await p.evaluate(kept), str(before))
    check("headers: nothing is blocked", not blocked, "; ".join(blocked[:3]))
    names = ("index.html", "app.html", "admin.html", "privacy.html", "tools.html")
    check("headers: the pages refuse plug-ins on any host", all("object-src 'none'" in (ROOT / n).read_text(encoding="utf-8")[:1400] for n in names))
    check("no page errors (headers)", not errors, "; ".join(errors))


async def test_one_period(browser):
    """The period chosen on one page holds on the others, and at the next visit."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "period@example.com"); await fill_days(p, "i=>'C'.repeat(20)+'P'.repeat(28)")
    periods = lambda: p.evaluate("[...document.querySelectorAll('[data-period]')].map(s=>s.value)")
    check("period: 90 days everywhere at first", await periods() == ["90"] * 5, str(await periods()))
    await go_to(p, "#ratings"); await p.select_option("#dailyRatingsChartPeriod", "365"); await p.wait_for_timeout(300)
    year = await p.inner_text("#dailyRatingsChartNote"); await go_to(p, "#focus")
    check("period: chosen in Daily ratings, it holds in Discipline", await periods() == ["365"] * 5)
    await goal_progress(p); check("period: and for the goals in Insights", await p.input_value("#goalPeriod") == "365")
    await p.select_option("#goalPeriod", "all"); await go_to(p, "#ratings"); everything = await p.inner_text("#dailyRatingsChartNote")
    check("period: the graph follows a choice made there", everything != year and "·" in everything, everything)
    await p.reload(); await p.wait_for_timeout(1500); check("period: kept at the next visit", await periods() == ["all"] * 5)
    check("no page errors (period)", not errors, "; ".join(errors))
async def test_remembered_days(browser):
    """What LifeAlpha remembers about a day follows every change, and years of days open quickly."""
    errors = []; p = await new_page(browser, errors); inside = await open_inside(p); await sign_up(p, "memory@example.com")
    rnd, today = random.Random(3), (datetime.date.today() - datetime.date(1970, 1, 1)).days
    days = {str(today - n): "".join(rnd.choice("ABCDEFGHIJKLMNOPQR") for _ in range(48)) for n in range(1, 3651)}
    await p.evaluate("""slots=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)||'{}');Object.assign(s,{slots,savedAt:Date.now()+5000});localStorage.setItem(k,JSON.stringify(s))}""", days)
    await p.reload(); await p.wait_for_selector("#pgProfile", timeout=30000); await go_to(p, "#insights")
    fresh = """(()=>{const now=JSON.stringify(driverDays(last).slice(-50)),day=JSON.stringify([...Array(50)].map((_,i)=>behaviourDay(last-i)));countedDays.clear();behaviours.clear();driverMemory=null;
      return now===JSON.stringify(driverDays(last).slice(-50))&&day===JSON.stringify([...Array(50)].map((_,i)=>behaviourDay(last-i)));})()"""
    check("memory: the same as worked out again", await inside(fresh))
    before = await inside("behaviourDay(last).sleep"); await inside("saveDay(last,activities.findIndex(a=>a.id==='3.01')<0?'':String.fromCharCode(65+activities.findIndex(a=>a.id==='3.01')).repeat(48))"); await inside("rebuildLedger()")
    check("memory: a changed day is worked out again", await inside("behaviourDay(last).sleep") == 24 and before != 24 and await inside(fresh), str(before))
    await inside("renderInsights()"); again = await inside("(()=>{const t=performance.now();renderInsights();return performance.now()-t;})()")
    check("memory: ten years of Insights are drawn again within two seconds", again < 2000, f"{again:.0f} ms")
    check("no page errors (memory)", not errors, "; ".join(errors))
async def test_calendar_file(browser):
    """Events of a calendar file fill open times: repeats, exceptions, time zones and lines that are folded."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "calendar@example.com")
    check("calendar: its code waits until a file is chosen", await p.evaluate("typeof lifeCalendar") == "undefined"); await p.set_input_files("#calendarFile", {"name": "none.ics", "mimeType": "text/calendar", "buffer": b"x"}); await until(p, "window.lifeCalendar")
    read = lambda ics, a, b: p.evaluate("([ics,a,b])=>lifeCalendar.between(lifeCalendar.read(ics),Date.parse(a),Date.parse(b)).map(e=>e.title+' '+new Date(e.from).toISOString().slice(5,16)+' '+(e.to-e.from)/6e4)", [ics, a, b])
    cal = lambda *events: "BEGIN:VCALENDAR\r\n" + "".join("BEGIN:VEVENT\r\n" + e.replace("|", "\r\n") + "\r\nEND:VEVENT\r\n" for e in events) + "END:VCALENDAR\r\n"
    got = await read(cal("UID:1|SUMMARY:Stand-\r\n up\\, short|DTSTART;TZID=America/New_York:20260302T090000|DTEND;TZID=America/New_York:20260302T093000|BEGIN:VALARM|DESCRIPTION:x|END:VALARM|RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4|EXDATE;TZID=America/New_York:20260304T090000"), "2026-03-01T00:00Z", "2026-04-01T00:00Z")
    check("calendar: repeats, a left out day and summer time in another zone", got == ["Stand-up, short 03-02T14:00 30", "Stand-up, short 03-09T13:00 30", "Stand-up, short 03-11T13:00 30"], str(got))
    got = await read(cal("UID:2|SUMMARY:Run|DTSTART:20260301T060000Z|DURATION:PT1H|RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20260305T235959Z", "UID:2|SUMMARY:Run later|RECURRENCE-ID:20260303T060000Z|DTSTART:20260303T080000Z|DURATION:PT1H", "UID:3|SUMMARY:Holiday|DTSTART;VALUE=DATE:20260302|DTEND;VALUE=DATE:20260303", "UID:4|SUMMARY:Off|STATUS:CANCELLED|DTSTART:20260302T060000Z|DURATION:PT1H"), "2026-03-01T00:00Z", "2026-04-01T00:00Z")
    check("calendar: every second day, one moved, no whole days or cancelled events", got == ["Run 03-01T06:00 60", "Run later 03-03T08:00 60", "Run 03-05T06:00 60"], str(got))
    today = await p.evaluate("(()=>{const n=new Date();return Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5})()")
    stamp = lambda back, time: (datetime.date(1970, 1, 1) + datetime.timedelta(days=today - back)).strftime("%Y%m%d") + "T" + time
    files = cal(f"UID:5|SUMMARY:Team meeting|DTSTART:{stamp(2, '090000')}|DTEND:{stamp(2, '103000')}", f"UID:6|SUMMARY:Xqzwv|DTSTART:{stamp(3, '120000')}|DTEND:{stamp(3, '130000')}")
    await go_to(p, "#entry"); await p.click("#calendarLog summary")
    await p.set_input_files("#calendarFile", {"name": "bad.ics", "mimeType": "text/calendar", "buffer": b"hello"}); await p.wait_for_timeout(200)
    check("calendar: another file is refused", "not a calendar file" in await p.inner_text("#calendarStatus"))
    await p.set_input_files("#calendarFile", {"name": "mine.ics", "mimeType": "text/calendar", "buffer": files.encode()}); await p.wait_for_timeout(300)
    chosen = await p.evaluate("Object.fromEntries([...document.querySelectorAll('#calendarEvents select')].map(s=>[s.dataset.title,s.value]))")
    check("calendar: a meeting is work, an unknown title is left out", chosen == {"Team meeting": "1.03", "Xqzwv": ""}, str(chosen))
    await p.click("#calendarFill"); await p.wait_for_timeout(300); saved = "JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots"
    slots = await p.evaluate(saved); day = slots.get(str(today - 2), "")
    check("calendar: fills 09:00 to 10:30 and nothing else", day == "-" * 18 + "CCC" + "-" * 27 and str(today - 3) not in slots, day)
    check("calendar: the titles are not kept", "Team meeting" not in await p.evaluate("JSON.stringify(localStorage)"))
    await p.click("#calendarUndo"); await p.wait_for_timeout(300)
    check("calendar: can be taken back", "C" not in (await p.evaluate(saved)).get(str(today - 2), ""))
    # Chosen by hand once, and known the next time, also after a reload and written a little differently.
    await p.select_option("#calendarEvents select[data-title=Xqzwv]", "1.04"); await p.select_option("#calendarEvents select[data-title='Team meeting']", ""); await p.click("#calendarFill"); await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#entry"); await p.click("#calendarLog summary")
    await p.set_input_files("#calendarFile", {"name": "mine.ics", "mimeType": "text/calendar", "buffer": files.replace("Xqzwv", "xqzwv ").encode()}); await p.wait_for_selector("#calendarEvents select")
    chosen = await p.evaluate("Object.fromEntries([...document.querySelectorAll('#calendarEvents select')].map(s=>[s.dataset.title,s.value]))")
    check("calendar: chosen as last time, also what is left out", chosen == {"Team meeting": "", "xqzwv": "1.04"} and (await p.inner_text("#calendarEvents")).count("as last time") == 2, str(chosen))
    check("calendar: still no title is kept", not re.search("team meeting|xqzwv", await p.evaluate("JSON.stringify(localStorage)"), re.I))
    check("no page errors (calendar)", not errors, "; ".join(errors))
async def test_user_questions(browser):
    """Why someone was away and the time to the first full day. Nothing is sent without a tap or the switch."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "asked@example.com")
    profile = lambda: p.evaluate("(d=>d['user/'+ledgerCloud.uid])(JSON.parse(localStorage.getItem('fake:db')))")
    await p.evaluate("()=>{lifeHelp.logging(9,'-'+'C'.repeat(47));lifeHelp.logging(9,'C'.repeat(48))}")
    first = await p.evaluate("lifeHelp.state.first"); check("questions: minutes to the first full day, kept here", first in (0, 1) and not (await profile()).get("usage"), str(first))
    await p.evaluate("()=>{lifeHelp.state.first=95}"); await go_to(p, "#profile"); await p.check("#helpShare"); await p.wait_for_timeout(300)
    check("questions: shared after switching it on", (await profile())["usage"]["firstDay"] == 95)
    await p.check("[name=ease][value=veryHard]", force=True); await p.click("#helpForm .primary"); await p.wait_for_timeout(300)
    check("questions: one answer is enough, and nothing may be quoted without a yes", (await profile())["feedback"]["ease"] == "veryHard" and (await profile())["feedback"]["quote"] is False)
    await p.wait_for_timeout(2700); await fill_days(p, "i=>i>5&&i<20?'C'.repeat(48):null"); await go_to(p, "#breakdown")
    check("questions: asked after a break, nothing sent yet", await p.is_visible("#awayAsk") and not (await profile()).get("away"))
    await p.click("#awayReasons button:nth-child(2)"); await p.wait_for_timeout(300)
    check("questions: one tap answers it", (await profile())["away"]["reason"] == "forgot" and not await p.is_visible("#awayReasons"))
    await p.add_script_tag(url=BASE + "help-admin.js")   # fetched only where it is needed
    text = await p.evaluate("""()=>{const s=lifeHelp.summary(Object.entries(JSON.parse(localStorage.getItem('fake:db'))).filter(([k])=>k.startsWith('user/')).map(([,u])=>u));return JSON.stringify([s.ease.find(w=>w.n)?.name,s.away.find(w=>w.n)?.name,s.firstDay])}""")
    check("questions: added up for the Admin page", text == '["Very hard","I forgot",95]', text)
    check("no page errors (questions)", not errors, "; ".join(errors))
async def test_growth(browser):
    """Admin, Growth: made-up journeys are counted again here, from the first visit to the last, and every figure has to agree."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); DAY = 864e5
    await sign_up(p, "growth@example.com"); await p.goto(BASE + "admin#growth"); await until(p, "document.querySelector('#state').textContent.includes('only for admins')")
    check("growth: closed to everyone else", not await p.is_visible("#growthTab"))
    await p.evaluate("""()=>{const a=JSON.parse(localStorage.getItem('fake:accounts'));a[window.__TEST_ADMIN__]={uid:'boss',email:window.__TEST_ADMIN__,name:'Boss',verified:true,created:new Date().toISOString(),pw:'x',provider:'Google'};localStorage.setItem('fake:accounts',JSON.stringify(a));localStorage.setItem('fake:session','boss');
      const day=n=>new Date(Date.now()-n*864e5).toISOString(),s={'user/a':{createdAt:day(40),lastActive:day(2),stats:{fullDays:20}},'user/b':{createdAt:day(40),lastActive:day(39.5),stats:{fullDays:0}},'user/c':{createdAt:day(10),lastActive:day(8.5),stats:{fullDays:1}},'user/d':{createdAt:day(7.5),lastActive:day(7.4)},'user/e':{lastActive:day(1.5)},'user/boss':{email:window.__TEST_ADMIN__,createdAt:day(300),lastActive:day(0),stats:{fullDays:900}}};localStorage.setItem('fake:db',JSON.stringify(s))}""")
    await p.reload(); await until(p, "document.querySelector('#growthActive').textContent==='4'"); await p.select_option("#growthPeriod", "0"); text = await p.inner_text("#growthTab")
    check("growth: accounts counted by hand, without the admin", all(line in text for line in ("Created an account\n4", "first full day\n2 of 4 (50%)", "7 full days\n1 of 4 (25%)", "day 1 or later\n2 of 4 (50%)", "day 7 or later\n1 of 3 (33%)", "day 30 or later\n1 of 2 (50%)", "first day\n2 (50%)", "1 account has no day of joining")), text)
    await p.fill("#growthSpent", "30"); await p.press("#growthSpent", "Tab"); check("growth: cost per activated user", await p.inner_text("#growthCost") == "15.00 €", await p.inner_text("#growthCost"))

    made = await p.evaluate("(()=>{const now=Date.now(),e=lifeGrowth.example(now);return {journeys:e.journeys,seen:[7,28,90].map(days=>[days,lifeGrowth.visits(e.google(days)),lifeGrowth.accounts(e.users,{days,now})])}})()")
    for days, v, a in made["seen"]:
        mine = [j for j in made["journeys"] if j["age"] <= days]; seen = [j for j in mine if j["accepted"]]; joined = [j for j in mine if j["account"]]
        check(f"growth: every step before an account agrees over {days} days", v["visitors"] == len(seen) and v["returning"] == sum(j["returning"] for j in seen) and all(n == sum(e in j["events"] for j in seen) for e, n in v["events"].items()) and sum(s["n"] for s in v["sources"]) == len(seen) and sum(s["joined"] for s in v["sources"]) == v["events"]["sign_up"] > 0, str(v))
        back = {str(d): {"of": sum(j["age"] >= d + 1 for j in joined), "n": sum(j["age"] >= d + 1 and j["stayed"] >= d for j in joined)} for d in (1, 7, 30)}
        check(f"growth: every step after it agrees over {days} days", a["joined"] == len(joined) and a["firstDay"]["n"] == sum(j["full"] >= 1 for j in joined) and a["firstWeek"]["n"] == sum(j["full"] >= 7 for j in joined) and a["back"] == back, str(a))
    check("growth: the months add up to all accounts", sum(m["joined"] for m in made["seen"][2][2]["months"]) == sum(j["account"] for j in made["journeys"]))

    asked = []
    async def google(route):
        asked.append((route.request.url, route.request.headers.get("authorization"), route.request.post_data_json)); days = route.request.post_data_json["requests"][0]["dateRanges"][0]["startDate"]
        if days == "6daysAgo": return await route.fulfill(status=403, json={"error": {"message": "The API is switched off."}})
        await route.fulfill(json={"reports": await p.evaluate("lifeGrowth.example().google(90)")})
    await p.context.route("https://analyticsdata.googleapis.com/**", google)
    await p.select_option("#growthPeriod", "90"); await p.fill("#growthProperty", "123456789"); await p.click("#growthConnect button"); await until(p, "document.querySelector('#growthStatus').textContent.startsWith('Connected')")
    url, key, body = asked[0]; check("growth: asks Google once, for five totals", len(asked) == 1 and url.endswith("/properties/123456789:batchRunReports") and key == "Bearer fake-pass" and len(body["requests"]) == 5 and body["requests"][0]["dateRanges"] == [{"startDate": "89daysAgo", "endDate": "today"}], str(asked))
    check("growth: the answer is shown", await p.inner_text("#growthVisitors") == str(made["seen"][2][1]["visitors"]) and "google / organic" in await p.inner_text("#growthSources"))
    check("growth: the pass is not kept", "fake-pass" not in await p.evaluate("JSON.stringify({...localStorage,...sessionStorage})"))
    await p.select_option("#growthPeriod", "7"); await until(p, "document.querySelector('#growthStatus').textContent.includes('switched off')"); check("growth: a refusal leaves no old figures", await p.inner_text("#growthVisitors") == "–")
    await p.click("#growthExample"); check("growth: made-up figures say so", await p.is_visible("#growthMade") and await p.inner_text("#growthVisitors") == str(made["seen"][0][1]["visitors"]))
    check("phone: growth fits", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await p.select_option("#growthPeriod", "90"); await p.screenshot(path=str(TMP / "growth-phone.png"), full_page=True); await p.set_viewport_size({"width": 1300, "height": 860}); await p.screenshot(path=str(TMP / "growth.png"), full_page=True)
    await p.click("#growthExample"); check("growth: and give way to the real ones", not await p.is_visible("#growthMade") and await p.inner_text("#growthJoined") == "4")
    check("no page errors (growth)", not errors, "; ".join(errors))
async def test_home_film(browser):
    """The short film on the home page is there in every language and loads only when it is played."""
    errors = []; p = await new_page(browser, errors); asked = []; p.on("request", lambda r: asked.append(r.url)); await p.goto(BASE); await p.wait_for_timeout(500)
    check("film: not loaded before it is played", not [u for u in asked if u.endswith(".mp4")])
    top = await p.locator("#tour").bounding_box(); check("film: next to the headline, on the first screen", await p.locator(".hero #tour").count() == 1 and top["y"] + top["height"] < 860 and await p.locator(".hero img").count() == 0 and await p.locator("#features img").count() == 3, str(top))
    for code in ("en", "sl", "de", "es", "fr"):
        await p.evaluate("c=>{localStorage.setItem('lifealpha-language',c)}", code); await p.reload(); await p.wait_for_timeout(300)
        source, poster = await p.get_attribute("#tour", "src"), await p.get_attribute("#tour", "poster")
        check(f"film: {code} has its own film and picture", source == f"pictures/play-{code}.mp4" and 50_000 < (ROOT / source).stat().st_size < 1_500_000 and (ROOT / poster).is_file(), source)
    check("no page errors (film)", not errors, "; ".join(errors))

async def test_calculations(browser):
    """The formulas on their own, without the app: each against an example worked out by hand."""
    context = await browser.new_context(); p = await context.new_page(); await p.goto("about:blank"); await p.evaluate((ROOT / "calculations.js").read_text(encoding="utf-8"))
    run = lambda code: p.evaluate("()=>{const c=window.lifeCalculations,a=[['1.03',1],['3.01',-1],['2.05',-1],['4.01',0]].map(([id,points])=>({id,points}));return " + code + "}")
    # 16 slots of work, 16 of sleep, 6 of screens and 10 of meals: 100 + 100 x (16 - 16 - 6) / 48
    check("formulas: the daily rating", await run("c.rateDay([9,1,16,16,6,10],a).score") == 87.5)
    check("formulas: its three shares", await run("c.rateDay([9,1,24,12,12,0],a).shares") == [.5, -.25, -.25])
    check("formulas: an empty day has no rating", await run("c.rateDay([9,0,0,0,0,0],a).score") is None)
    check("formulas: equal days share a place", await run("[...c.rateDays([[1,1,24,24,0,0],[2,1,30,18,0,0],[3,1,24,24,0,0],[4,1,0,48,0,0],[5,0,3,0,0,0]],a).values()].map(r=>r.rank??0)") == [2, 1, 2, 4, 0])
    check("formulas: an average leaves out days that are not full", await run("c.rolling(c.rateDays([[1,1,24,24,0,0],[2,0,9,0,0,0],[3,1,30,18,0,0]],a),3)") == {"value": 112.5, "count": 2})
    check("formulas: 5 points of Focus for each half hour of work", await run("[...c.focusPoints({},[[7,1,6,0,0,0]],a)]") == [[7, 30]])
    check("formulas: discipline adds up M.R., Focus and N.R.", await run("c.focusRows({7:[10,null,-4]},new Map([[7,30]])).get(7).total") == 36)
    check("formulas: a day off does not end a streak", await run("[c.loggingStreaks([1,2,3,5],6).current,c.loggingStreaks([1,2,3,5],6,d=>d===4).current,c.loggingStreaks([1,2,3,5],7).current]") == [1, 4, 0])
    check("formulas: a week in a row survives one missed day, and then needs another week", await run("[[1,2,3,4,5,6,7,9],[1,2,3,4,5,6,8],[1,2,3,4,5,6,7,10],[1,2,3,4,5,6,7,9,11],[1,2,3,4,5,6,7,9,10,11,12,13,14,15,17]].map(d=>c.loggingStreaks(d,d.at(-1),undefined,7).current)") == [8, 1, 1, 1, 15])
    check("formulas: the day after a missed one decides", await run("[8,9,10].map(t=>{const s=c.loggingStreaks([1,2,3,4,5,6,7],t,undefined,7);return [s.current,s.waiting]})") == [[7, False], [7, True], [0, False]])
    check("formulas: in bed at 23:00, five hours after 18:00", await run("c.bedtime('-'.repeat(46)+'S'.repeat(16)+'-'.repeat(34),s=>s==='S')") == 5)
    check("formulas: a goal is met, missed or unknown", await run("[['C'.repeat(4)+'O'.repeat(44),'max'],['C'.repeat(4)+'O'.repeat(44),'min'],['-'.repeat(48),'min']].map(([s,direction])=>c.goalOutcome({type:'activity',direction,target:150},'',s,new Set(),'C').status)") == ["Met", "Missed", "No log"])
    check("formulas: weekend goals apply on weekends", await run("[2,3].map(day=>c.goalApplies({schedule:'weekends'},day))") == [True, True])   # 3 and 4 January 1970
    size = (ROOT / "app.html").stat().st_size; check("files: app.html holds the page, not the program", size < 120_000 and "function render" not in (ROOT / "app.html").read_text(encoding="utf-8"), str(size))
    await context.close()

async def test_experimenter(browser):
    """Three experiments seen through earn the medal, whatever came out. Running ones and those without enough days don't."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "tries@example.com")
    state = "(()=>{const f=i=>i>0&&i<=70?'N'.repeat(16)+'C'.repeat(32):null;f.state=t=>({experiments:%s.map(([start,days],k)=>({id:'e'+k,name:'Try '+k,start:t-start,days,measure:'sleep'}))});return f})()"
    async def medal():
        await go_to(p, "#breakdown"); await p.click('#progressTabs [data-tab="achievements"]'); await p.wait_for_timeout(400)
        return await p.locator(".pg-tiles article").filter(has=p.locator("h3:text-is('Experimenter')")).first.inner_text()
    await fill_days(p, state % "[[50,7],[40,14],[3,7],[69,28]]"); text = await medal()
    check("experimenter: a running one, and one without days before it, do not count", "2 of 3 experiments" in text and "earned" not in text, text)
    await fill_days(p, state % "[[50,7],[40,14],[20,7]]"); text = await medal(); check("experimenter: the third one earns it", "1 earned" in text, text)
    check("no page errors (experimenter)", not errors, "; ".join(errors))


async def by_year(browser, errors, **device):
    """A page whose stand-in keeps the days by year, as the real accounts do. The others keep one piece, which is easier to read in a test."""
    p = await new_page(browser, errors, **device); await p.context.add_init_script("window.__byYear=true"); return p

# What the account holds, joined from its years.
HELD = "(async()=>{const {joined}=await import('/by-year.js');return JSON.parse(joined(JSON.parse(localStorage.getItem('fake:db'))['ledger/'+ledgerCloud.uid]).state)})()"

async def test_smaller_saves(browser):
    """Nothing is sent when nothing changed, a change sends its own year only, and whatever an earlier version saved stays complete."""
    errors = []; p = await by_year(browser, errors); await sign_up(p, "saves@example.com")
    await fill_days(p, "i=>i>0?'N'.repeat(16)+'C'.repeat(i%9+1)+'H'.repeat(31-i%9):null"); await p.wait_for_timeout(3200)
    await p.evaluate("(()=>{const b=__ledgerFakeBackend,save=b.saveLedger;window.sent=[];b.saveLedger=function(u,d){if('state' in d)sent.push(d);return save.call(this,u,d)}})()")
    async def pick(name): await p.click(".slot[data-slot='4']"); await p.fill("#activitySearch", name); await p.click("#activityOptions button"); await p.wait_for_timeout(150)
    count = lambda: p.evaluate("sent.length"); raw = "JSON.parse(localStorage.getItem('fake:db'))['ledger/'+ledgerCloud.uid]"
    await go_to(p, "#entry"); await pick("Work"); await p.click(".slot[data-slot='4']"); await p.click("#clearSlots"); await p.wait_for_timeout(3000)
    check("saves: changed and changed back sends nothing", await count() == 0 and "Not saved" not in await p.inner_text("#sidebarSync") and "Unsaved" not in await p.inner_text("#sidebarSync"), await p.inner_text("#sidebarSync"))
    await pick("Work"); await p.wait_for_timeout(3000); last = await p.evaluate("sent.at(-1)"); kept = await p.evaluate(raw)
    check("saves: a change is sent once, with its own year only", await count() == 1 and len(last["years"]) == 1 and json.loads(last["state"])["slots"] is None, str(list(last.get("years", {}))))
    check("saves: the account keeps every year", len(kept["years"]) >= 2 and '"slots":null' in kept["state"], str(list(kept["years"])))
    before = (await p.evaluate(HELD))["slots"]
    async def reopen(): await p.evaluate("localStorage.removeItem('time-ledger-state-v2:'+ledgerCloud.uid)"); await p.reload(); await p.wait_for_timeout(2000); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    full = lambda days: str(sum(1 for s in days.values() if "-" not in s))
    await reopen(); check("saves: a browser without a copy opens every day", await profile_days(p) == full(before) and len(before) > 400, await profile_days(p))
    # A colour, a goal or another setting has no days at all, and must not touch the years.
    await p.evaluate("(()=>{const b=__ledgerFakeBackend,save=b.saveLedger;window.sent=[];b.saveLedger=function(u,d){if('state' in d)sent.push(d);return save.call(this,u,d)}})()")
    await go_to(p, "#goals"); await p.fill("#starRows input >> nth=0", "33"); await p.click("#starForm [type=submit]"); await p.wait_for_timeout(3200)
    check("saves: a setting sends no days", await count() == 1 and "years" not in await p.evaluate("sent[0]") and (await p.evaluate(HELD))["slots"] == before, str(await count()))
    # A page of an earlier version that is still open saves one piece with every day, or only with the days it knew.
    old = "(keep=>{const db=JSON.parse(localStorage.getItem('fake:db')),r=db['ledger/'+ledgerCloud.uid],s=JSON.parse(r.state),days=%s;s.slots=Object.fromEntries(Object.entries(days).slice(-keep));r.state=JSON.stringify(s);localStorage.setItem('fake:db',JSON.stringify(db))})" % json.dumps(before)
    for name, keep in (("every day", 9999), ("a few days", 3), ("no days", 0)):
        await p.evaluate(old + f"({keep or -1})" if keep else old.replace("slice(-keep)", "slice(0,0)") + "(0)"); await reopen()
        check(f"saves: complete after an earlier version saved {name}", await profile_days(p) == full(before), await profile_days(p))
    # The last day of a year is cleared: it stays cleared.
    gone = await p.evaluate("""async()=>{const {savedByYear,joined,split}=await import('/by-year.js');let r={state:'{"a":1,"slots":{"10":"x","20000":"y"},"b":2}'};const calls=[];
      const be=savedByYear({loadLedger:async()=>r,saveLedger:async(u,d)=>{calls.push(d);r={...r,...d,years:d.years?{...r.years,...d.years}:r.years}}});
      const first=(await be.loadLedger('u')).state;await be.saveLedger('u',{state:first});const same=(await be.loadLedger('u')).state===first;
      await be.saveLedger('u',{state:'{"a":1,"slots":{"20000":"y"},"b":2}'});return {same,left:JSON.parse((await be.loadLedger('u')).state).slots,sent:Object.keys(calls[1].years)}}""")
    check("saves: joined again it is the same text, and a cleared year stays empty", gone == {"same": True, "left": {"20000": "y"}, "sent": ["1970"]}, str(gone))
    copy = await p.evaluate("Object.entries(JSON.parse(localStorage.getItem('fake:db'))).filter(([k])=>k.startsWith('restore/')).map(([,v])=>Object.keys(JSON.parse(v.state).slots).length)")
    check("saves: the weekly copy has every day", bool(copy) and copy[0] >= int(full(before)), str(copy))
    check("no page errors (saves)", not errors, "; ".join(errors))


async def test_business_quotes(browser):
    """A business quote stands where the page does what it says: one in each place, with its author and a source."""
    errors = []; p = await new_page(browser, errors)
    seen = "[...document.querySelectorAll('.saying')].filter(q=>q.offsetHeight).map(q=>[q.querySelector('blockquote').textContent,q.querySelector('a').textContent,q.querySelector('a').href,q.scrollWidth<=q.clientWidth+1&&q.getBoundingClientRect().right<=innerWidth])"
    good = lambda found: all(text and author.startswith("— ") and source.startswith("https://") and fits for text, author, source, fits in found)
    for width in (1300, 390):
        await p.set_viewport_size({"width": width, "height": 860})
        for name, count in (("?home", 2), ("entrepreneurs", 1), ("professionals", 1), ("guides", 1), ("tools", 1)):
            await p.goto(BASE + name); await p.wait_for_timeout(300); found = await p.evaluate(seen)
            check(f"business quotes: {name} at {width} px", len(found) == count and good(found), str(found))
    await p.set_viewport_size({"width": 1300, "height": 860}); await sign_up(p, "sayings@example.com"); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(1200); await p.click("#insightParts [data-part=goals]") if await p.is_visible("#insightParts [data-part=goals]") else None; await p.wait_for_timeout(300); found = await p.evaluate(seen)
    check("business quotes: measuring at the goals", [q[0] for q in found] == ["What gets measured gets done."] and good(found), str(found))
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); check("business quotes: the Dashboard has only the quote of the day", await p.evaluate(seen) == [])
    await p.click('#progressTabs [data-tab="achievements"]'); await p.wait_for_timeout(300); found = await p.evaluate(seen)
    check("business quotes: rewards at the achievements", [q[0] for q in found] == ["What is rewarded gets repeated."] and good(found), str(found))
    quotes = json.loads(re.search(r"const dailyQuotes=(.*?);\n", (ROOT / "app-data.js").read_text(encoding="utf-8")).group(1))
    check("quote of the day: each one once, with author and source", len({q[0] for q in quotes}) == len(quotes) == 18 and all(q[1] and q[2].startswith("https://") for q in quotes))
    check("no page errors (business quotes)", not errors, "; ".join(errors))


async def test_public_languages(browser):
    """Every public page is complete in every language, also the results of the calculators, and fits a phone."""
    errors = []; keep = {"LifeAlpha", "CDC", "WHO", "akorsic", "WHO and ILO, 2021"}
    for code in ("sl", "de", "es", "fr"):
        p = await new_page(browser, errors, locale=code, viewport={"width": 390, "height": 844}); missing, wide = set(), []
        for name in ("tools", "guides", "features", "pricing", "professionals", "entrepreneurs", "templates", *TOOL_PAGES):
            await p.goto(BASE + where(name)); await until(p, "document.documentElement.lang==='%s'" % code); await p.wait_for_timeout(200)
            if name == "tools":
                for form, values in (("week", {"work": 100}), ("assessment", {"sleep": 99}), ("assessment", {"sleep": 7, "sport": 150, "work": 40, "people": 10, "learning": 3, "screens": 2}), ("assessment", {"sleep": 4}), ("assessment", {"sleep": 7, "sport": 0}), ("assessment", {"sport": 150, "work": 70}),
                                     ("assessment", {"work": 40, "people": 0}), ("assessment", {"people": 10, "learning": 0}), ("assessment", {"learning": 3, "screens": 9}), ("learning", {"minutes": 5, "goal": 2000}), ("learning", {"minutes": 60, "goal": 100}), ("balance", {"work": 60}), ("balance", {"work": 120, "duties": 60})):
                    for field, value in values.items(): await p.fill(f"#{form}Form [name={field}]", str(value))
                    await p.wait_for_timeout(50)
            if name == "time-audit":
                for values in ({"screensReal": 60}, {"screensReal": 5, "screensGuess": 30}, {k + w: 9 for k in ("sleep", "work", "people", "learning", "screens") for w in ("Guess", "Real")}, {"sleepReal": 99, "workReal": 99}):
                    for field, value in values.items(): await p.fill(f"#auditForm [name={field}]", str(value))
                    await p.wait_for_timeout(50)
            if name == "time-tracker": await p.evaluate("document.querySelectorAll('#daySlots button').forEach((b,i)=>i>13&&b.click())"); await p.wait_for_timeout(50)
            missing |= set(await p.evaluate("[...lifeLanguage.missing,...lifeLanguage.partly]")) - keep
            if await p.evaluate("document.documentElement.scrollWidth-innerWidth") > 1: wide.append(name)
        check(f"public pages: complete in {code}", not missing, str(sorted(missing))[:900]); check(f"public pages: fit a phone in {code}", not wide, str(wide)); await p.context.close()
    p = await new_page(browser, errors); await p.goto(BASE + "guides"); await pick_language(p, "[data-language]", "sl"); await until(p, "localStorage.getItem('lifealpha-language')==='sl'"); await p.goto(BASE + "tools"); await until(p, "document.documentElement.lang==='sl'")
    check("public pages: the chosen language stays on the next page", await p.evaluate("document.documentElement.lang") == "sl" and "Kam gre tvoj čas?" in await p.inner_text("h1"))
    check("no page errors (public languages)", not errors, "; ".join(errors))




async def test_energy_before(browser):
    """What a day is followed by the next morning: shown from 60 mornings on, and only when it is clear."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "mornings@example.com")
    # Sport on every third day, and a morning after it that is two steps better.
    days = "(()=>{const f=i=>i>0&&i<=%d?'N'.repeat(16)+(i%%3?'C'.repeat(4):'D'.repeat(4))+'C'.repeat(14)+'H'.repeat(14):null;f.state=t=>({energy:Object.fromEntries(Array.from({length:%d},(_,k)=>[t-k-1,[(k+2)%%3?2+k%%2:4+k%%2,null]]))});return f})()"
    await fill_days(p, days % (40, 39)); await go_to(p, "#insights")
    text = await p.inner_text("#energyBefore"); check("mornings: says how many are still missing", "39 of 60 mornings" in text and await p.is_visible("#energyBeforeBar") and not await p.locator("#energyBeforeList li").count(), text)
    await fill_days(p, days % (180, 179)); await go_to(p, "#insights")
    text = await p.inner_text("#energyBeforeList li:first-child"); values = [float(v) for v in re.findall(r"\d\.\d", text)]
    check("mornings: sport is followed by more energy", text.startswith("Sport") and values[-2] > values[-1] + 1.5 and abs(values[-2] - values[-1] - float(re.search(r"\+([\d.]+)", text)[1])) < .05, text)
    check("mornings: names the number of mornings, and no cause", "179 mornings" in await p.inner_text("#energyBeforeNote") and "not proof" in await p.inner_text("#energyBeforeNote"), await p.inner_text("#energyBeforeNote"))
    await fill_days(p, (days % (180, 179)).replace("(k+2)%3?2+k%2:4+k%2", "1+(k*7+3)%5")); await go_to(p, "#insights")
    check("mornings: chance is not shown as a link", await p.locator("#energyBeforeList li").count() == 0 and "stands out" in await p.inner_text("#energyBeforeNote"), await p.inner_text("#energyBefore"))
    check("no page errors (mornings)", not errors, "; ".join(errors))


async def test_warning_trial(browser):
    """One tap turns the advice of a warning into an experiment with the measure that fits, in the person's language."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "trial@example.com")
    days = "i=>{const day=(s,w,d)=>'N'.repeat(2*s)+'C'.repeat(2*w)+'D'.repeat(2*d)+'O'.repeat(48-2*(s+w+d));return i&&i<200?(i<4?day(6,8,1):day(8,7,1)):null}"
    await fill_days(p, days); await go_to(p, "#insights"); saved = lambda: p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).experiments??[]")
    check("trial: only a warning has the button", await p.evaluate("[...document.querySelectorAll('#warnings [data-trial]')].map(b=>b.dataset.trial+' '+b.textContent).join()") == "sleep Try it for 7 days", await p.inner_text("#warnings"))
    await p.click("[data-trial=sleep]"); await p.wait_for_timeout(500); made = await saved()
    check("trial: starts for 7 days, and shows it", len(made) == 1 and [made[0][k] for k in ("name", "days", "measure")] == ["Go to bed an hour earlier", 7, "sleep"] and "/app/experiments" in p.url and "Go to bed an hour earlier" in await p.inner_text("#experimentList"), str(made))
    await go_to(p, "#insights"); check("trial: one at a time", await p.inner_text("[data-trial=sleep]") == "See your experiment")
    await p.click("[data-trial=sleep]"); await p.wait_for_timeout(300); check("trial: a second tap starts nothing", len(await saved()) == 1)
    await p.wait_for_timeout(2800); await p.evaluate("lifeLanguage.choose('sl')"); await p.wait_for_timeout(1500); await go_to(p, "#goals")
    await p.focus("#experimentName"); ideas = await p.evaluate("[...document.querySelectorAll('#experimentIdeas option')].map(o=>o.value)"); check("trial: the ideas are in the chosen language", "V postelji pred polnočjo" in ideas and "Sport in the morning" not in ideas, str(ideas))
    check("no page errors (trial)", not errors, "; ".join(errors))


async def test_day_kinds(browser):
    """Weekdays, weekends and marked days are compared, each day counts once, and a holiday lets streaks wait."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "kinds@example.com")
    await fill_days(p, """(()=>{const f=(i,d)=>{if(!i||i>70)return null;const w=[0,6].includes(new Date(d*864e5).getUTCDay());return i<=14&&i>9?'N'.repeat(20)+'H'.repeat(28):w?'N'.repeat(18)+'C'.repeat(4)+'H'.repeat(26):'N'.repeat(14)+'C'.repeat(18)+'H'.repeat(16)};
      f.state=t=>({dayTypes:Object.fromEntries([10,11,12,13,14].map(i=>[t-i,'holiday']))});return f})()"""); await go_to(p, "#insights")
    parts = await p.evaluate("Object.fromEntries([...document.querySelectorAll('#kindsGraphs>div')].map(n=>[n.querySelector('h3').textContent,[...n.querySelectorAll('.results-bars>div')].map(r=>[r.children[0].textContent,r.children[2].textContent,parseInt(r.children[3].textContent)])]))")
    check("kinds: sleep on weekdays, weekends and holidays", [r[:2] for r in parts["Sleep"]] == [["Weekdays", "7.0 h"], ["Weekends", "9.0 h"], ["Holiday", "10.0 h"]], str(parts))
    check("kinds: every day counts once", sum(r[2] for r in parts["Sleep"]) == 70 and parts["Sleep"][2][2] == 5, str(parts["Sleep"]))
    shown = lambda: p.evaluate("[...document.querySelectorAll('#kindsGraphs>div')].filter(n=>n.offsetHeight).map(n=>n.dataset.measure)")
    first = await shown(); await p.click("#kindsPick [data-measure=Sleep]"); check("kinds: one graph at a time, and the choice changes it", first == ["Daily rating"] and await shown() == ["Sleep"] and await p.get_attribute("#kindsPick [data-measure=Sleep]", "aria-pressed") == "true", str(first))
    await p.emulate_media(media="print"); check("kinds: printed, all of them", len(await shown()) == 5, str(await shown())); await p.emulate_media(media="screen")
    check("kinds: no energy, no energy graph", "Morning energy" not in parts and not await p.is_visible("#kindsNote"))
    await go_to(p, "#entry"); await p.select_option("#dayType", "holiday"); check("kinds: streaks wait on a holiday", await p.is_visible("#dayTypeNote"))
    await p.wait_for_timeout(2800); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#entry"); check("kinds: the choice is kept", await p.input_value("#dayType") == "holiday")
    await p.set_viewport_size({"width": 390, "height": 844}); await go_to(p, "#insights"); check("phone: the kinds of day fit", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    check("no page errors (kinds)", not errors, "; ".join(errors))




async def test_print_review(browser):
    """The review alone, on one page, with what was filled in and nothing that was left open."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "print@example.com")
    await fill_days(p, "i=>i>0&&i<40?'N'.repeat(16)+'C'.repeat(24)+'G'.repeat(8):null"); await go_to(p, "#insights")
    await p.fill("[name=proud]", "The plan is done. " * 14); await p.check("[value=plan][name=barrier]", force=True); await p.click("#reviewForm .primary"); await p.wait_for_timeout(200)
    await p.evaluate("window.print=()=>{window.printed=document.body.className;dispatchEvent(new Event('beforeprint'))}"); await p.click("#reviewPrint"); await p.emulate_media(media="print")
    shown = await p.evaluate("[...document.querySelectorAll('#execReport>*')].filter(n=>n.getClientRects().length).map(n=>n.id)")
    check("print: only the review", shown == ["reviewBlock"] and not await p.is_visible("#execHeadline") and "LifeAlpha" in await p.title(), str(shown))
    taps = await p.evaluate("[...document.querySelectorAll('#reviewTaps span')].filter(n=>n.getClientRects().length).map(n=>n.textContent)")
    check("print: what was chosen, and no open question", taps == ["No clear plan"] and not await p.is_visible("[name=change]") and not await p.is_visible("#reviewForm .primary"), str(taps))
    check("print: all of the words", await p.evaluate("(a=>a.scrollHeight<=a.clientHeight+4)(document.querySelector('[name=proud]'))"))
    pdf = await p.pdf(format="A4", prefer_css_page_size=True); check("print: one page", len(re.findall(rb"/Type\s*/Page\b", pdf)) == 1, str(len(re.findall(rb"/Type\s*/Page\b", pdf))))
    await p.evaluate("dispatchEvent(new Event('afterprint'))"); await p.emulate_media(media="screen")
    check("print: the page is as before", await p.is_visible("#execHeadline") and await p.is_visible("[name=change]") and await p.locator("#reviewTaps label:visible").count() == 16)
    check("no page errors (print)", not errors, "; ".join(errors))

async def test_zoomed_graphs(browser):
    """The dots of every correlation graph are inside it and use most of its space."""
    errors = []; p = await new_page(browser, errors); await p.goto(BASE + "app.html?demo#insights"); await p.wait_for_timeout(2500)
    graphs = await p.evaluate("""()=>[...document.querySelectorAll('#ratingScatterCharts svg')].map(s=>{const lines=[...s.querySelectorAll('line.guide')],num=(l,a)=>+l.getAttribute(a),dots=[...s.querySelectorAll('circle:not(.sleep-band-average)')],
      left=num(lines[0],'x1'),right=num(lines[0],'x2'),ys=lines.map(l=>num(l,'y1')),top=Math.min(...ys),bottom=Math.max(...ys),cx=dots.map(d=>num(d,'cx')),cy=dots.map(d=>num(d,'cy'));
      return {name:s.closest('.card').querySelector('h3').textContent,inside:cx.every(v=>v>=left&&v<=right)&&cy.every(v=>v>=top-.01&&v<=bottom+.01),wide:(Math.max(...cx)-Math.min(...cx))/(right-left),high:(Math.max(...cy)-Math.min(...cy))/(bottom-top),ticks:lines.length}})""")
    check("zoom: six graphs with every dot inside", len(graphs) == 6 and all(g["inside"] and 2 <= g["ticks"] <= 7 for g in graphs), str(graphs))
    check("zoom: the dots fill the graphs", all(g["high"] > .55 for g in graphs) and all(g["wide"] > .5 for g in graphs[1:]), str(graphs))
    # The three about how a day goes: the numbers of one dot each, from the time log itself.
    three = await p.evaluate("""()=>[...document.querySelectorAll('#ratingScatterCharts .card')].slice(3).map(c=>[c.querySelector('h3').textContent,c.querySelector('.finding').textContent,c.querySelectorAll('circle').length])""")
    check("zoom: when the day starts, how the morning goes, and screens the day before", [g[0] for g in three] == ["Start of the day and productive hours", "Productive morning and the rest of the day", "Screens and the next day"] and all(g[1] and g[2] > 200 for g in three), str(three))
    check("no page errors (zoom)", not errors, "; ".join(errors))

async def test_insight_parts(browser):
    """Insights opens with its summary; each block belongs to one part, and Everything shows them all."""
    errors = []
    for width in (1300, 390):
        p = await new_page(browser, errors, insight_parts=True, viewport={"width": width, "height": 844}); await p.goto(BASE + "app.html?demo#insights"); await p.wait_for_timeout(2500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        shown = "[...document.querySelectorAll('#insightsView [data-in]')].filter(n=>n.offsetHeight).map(n=>n.dataset.in)"
        names = await p.locator("#insightParts button").all_inner_texts()
        check(f"insight parts: five parts and everything at {width}", names == ["Summary", "Performance & goals", "Energy & wellbeing", "Patterns", "Review", "Everything"], str(names))
        check(f"insight parts: opens with the summary at {width}", set(await p.evaluate(shown)) == {"summary"} and await p.is_visible("#execHeadline") and not await p.is_visible("#insightJump"))
        counts = {}; wide = []
        for name, part in zip(names[:5], ("summary", "goals", "energy", "patterns", "review")):
            await p.click(f"#insightParts button[data-part={part}]"); await p.wait_for_timeout(250)
            now = await p.evaluate(shown); counts[part] = len(now)
            if set(now) != {part} or await p.inner_text("#insightParts [aria-current]") != name or await p.evaluate("document.documentElement.scrollWidth>innerWidth"): wide.append((part, now))
        check(f"insight parts: a part shows its own blocks only at {width}", not wide and all(counts.values()), str(wide))
        await p.click("#insightParts button[data-part=patterns]"); await p.wait_for_timeout(300)
        check(f"insight parts: a graph of a hidden part is drawn when it opens at {width}", await p.evaluate("[...document.querySelectorAll('#insightsView canvas')].filter(c=>c.offsetHeight).every(c=>c.width>200)"))
        await p.click("#insightParts button[data-part=all]"); await p.wait_for_timeout(300)
        check(f"insight parts: everything has all of them at {width}", len(await p.evaluate(shown)) == sum(counts.values()) and await p.is_visible("#insightJump"), str(counts))
        loose = await p.evaluate("[...document.querySelectorAll('#insightsView>*')].filter(n=>n.offsetHeight&&!n.dataset.in&&!n.querySelector('[data-in]')).map(n=>n.className||n.id)")
        check(f"insight parts: nothing else changes with the parts at {width}", len(loose) <= 6, str(loose))
        await p.reload(); await p.wait_for_timeout(2000); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        check(f"insight parts: everything holds at the next visit at {width}", await p.inner_text("#insightParts [aria-current]") == "Everything"); await p.context.close()
    p = await new_page(browser, errors, insight_parts=True); await p.goto(BASE + "app.html?demo#insights"); await p.wait_for_timeout(2500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    chips = dict(await p.evaluate("[...document.querySelectorAll('#insightsView .period')].map(n=>[n.parentElement.id,n.textContent])"))
    check("insight parts: each graph names its days", len(chips) >= 10 and chips.get("energyTitle") == "Always the last 30 days" and "2026" in chips.get("execKpiTitle", ""), str(chips))
    await p.emulate_media(media="print"); await p.evaluate("dispatchEvent(new Event('beforeprint'))")
    printed = await p.evaluate("new Set([...document.querySelectorAll('#insightsView [data-in]')].filter(n=>n.offsetHeight).map(n=>n.dataset.in)).size")
    await p.evaluate("dispatchEvent(new Event('afterprint'))"); await p.emulate_media(media="screen")
    check("insight parts: on paper all parts are there, after it the chosen one", printed >= 4 and set(await p.evaluate(shown)) == {"summary"}, str(printed))
    p = await new_page(browser, errors, insight_parts=True); await sign_up(p, "parts@example.com"); await go_to(p, "#insights")
    check("insight parts: a new account has no empty part", await p.evaluate("[...document.querySelectorAll('#insightParts button')].every(b=>{b.click();return [...document.querySelectorAll('#insightsView [data-in]')].some(n=>n.offsetHeight)})") )
    check("no page errors (insight parts)", not errors, "; ".join(errors))

async def test_insight_jump(browser):
    """The bar names the parts that are there, brings each one up, and marks where the page is."""
    errors = []
    for width in (1200, 390):
        p = await new_page(browser, errors, viewport={"width": width, "height": 844}, reduced_motion="reduce"); await p.goto(BASE + "app.html?demo#insights"); await p.wait_for_timeout(2500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        names = await p.locator("#insightJump button").all_inner_texts(); bad = []
        for i, name in enumerate(names[:-1]):
            await p.locator("#insightJump button").nth(i).click(); await p.wait_for_timeout(120)
            top = await p.evaluate("i=>insightJump.children[i].section.getBoundingClientRect().top", i); now = await p.inner_text("#insightJump [aria-current]")
            if not 40 <= top <= 110 or now != name: bad.append((name, top, now))
        check(f"insight jump: each part comes up below the bar at {width}", len(names) >= 10 and not [b for b in bad if b[0] not in names[-3:]], str(bad))
        await p.evaluate("scrollTo(0,1e6)"); await p.wait_for_timeout(200); check(f"insight jump: the end marks the last part at {width}", await p.inner_text("#insightJump [aria-current]") == names[-1]); await p.context.close()
    p = await new_page(browser, errors); await sign_up(p, "jump@example.com"); await go_to(p, "#insights")
    check("insight jump: names nothing that is not there", await p.evaluate("[...insightJump.children].every(b=>b.section.offsetHeight>0)"))
    check("no page errors (insight jump)", not errors, "; ".join(errors))


async def test_short_resources(browser):
    """On a phone every type shows its first few, the rest with one tap or with the type chosen."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await p.goto(BASE + "app.html?demo#resources"); await p.wait_for_timeout(2500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    height = await p.evaluate("document.body.scrollHeight"); counts = "[...document.querySelectorAll('#resourcesContent section.few')].map(s=>[...s.querySelectorAll('.resource-item')].filter(i=>i.offsetHeight).length)"
    shown = await p.evaluate(counts); check("resources: three of each type on a phone", len(shown) >= 5 and set(shown) == {3}, str(shown)); check("resources: the page is short", height < 9500, str(height))
    button = p.locator(".few .resource-all").first; total = int(re.search(r"\d+", await button.inner_text())[0]); await button.click()
    check("resources: one tap shows the rest", await p.evaluate("[...document.querySelectorAll('#resourcesContent section:has(.resource-all)')][0].querySelectorAll('.resource-item').length") == total and await p.evaluate("[...[...document.querySelectorAll('#resourcesContent section:has(.resource-all)')][0].querySelectorAll('.resource-item')].every(i=>i.offsetHeight)"))
    await p.click(".resource-tabs [data-type=Films]"); check("resources: a chosen type is complete", await p.evaluate("(()=>{const s=[...document.querySelectorAll('#resourcesContent section')].find(s=>s.offsetHeight&&s.querySelector('h2').textContent==='Films');return [...s.querySelectorAll('.resource-item')].every(i=>i.offsetHeight)&&!s.querySelector('.resource-all').offsetHeight})()"))
    await p.click(".resource-tabs [data-type=All]"); await p.set_viewport_size({"width": 1200, "height": 900}); check("resources: a computer shows everything", await p.evaluate("[...document.querySelectorAll('.resource-grid')].every(g=>[...g.children].every(i=>i.offsetHeight))") and not await p.locator(".resource-all:visible").count())
    check("no page errors (short resources)", not errors, "; ".join(errors))


async def test_phone_menu(browser):
    """On a phone every page is in one of the two menus, none in both, and the one at the bottom marks the page or its parent."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await sign_up(p, "phonemenu@example.com"); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    seen = lambda box: p.evaluate("b=>[...document.querySelectorAll(b+' a')].filter(a=>a.offsetHeight).map(a=>'#'+a.dataset.page)", box)
    top, bottom = await seen("#layoutNav"), await seen("#phoneBar")
    check("phone menu: every page once", not set(top) & set(bottom) and set(top + bottom) == {"#" + n for n in ("breakdown", "insights", "ratings", "focus", "goals", "resources", "entry", "profile", "catalogue", "connections")}, str((top, bottom)))
    for page, parent in (("#focus", "Insights"), ("#ratings", "Insights"), ("#catalogue", "Profile")):
        await p.click(f"#layoutNav a[data-page='{page[1:]}']"); await p.wait_for_timeout(300)
        check(f"phone menu: {page} belongs to {parent}", await p.inner_text("#phoneBar [aria-current]") == parent and await seen("#layoutNav") == top and await p.get_attribute(f"#layoutNav a[data-page='{page[1:]}']", "aria-current") == "page")
    await p.click("#layoutNav a[data-page='resources']"); await p.wait_for_timeout(300); check("phone menu: Resources belongs to none", not await p.locator("#phoneBar [aria-current]").count())
    check("no page errors (phone menu)", not errors, "; ".join(errors))


async def test_values_on_phones(browser):
    """On a phone the values of a day are in view without scrolling to the side; a computer keeps the order of the columns."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await p.goto(BASE + "app.html?demo#ratings"); await p.wait_for_timeout(2500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    inside = "([t,n])=>{const box=document.querySelector(t).closest('.table-scroll').getBoundingClientRect();return [...document.querySelectorAll(t+' tr')].every(r=>[...r.cells].slice(0,n).every(c=>c.getBoundingClientRect().right<=box.right+1))}"
    heads = lambda: p.evaluate("[...document.querySelectorAll('#ratingTable thead th')].map(c=>c.textContent).slice(0,4)")
    check("phone values: the daily rating follows the date", (await heads())[:2] == ["Date", "Daily rating"] and await p.evaluate(inside, ["#ratingTable", 4]), str(await heads()))
    row = await p.locator("#ratingTable tbody tr").nth(1).locator("td").all_inner_texts(); check("phone values: every value is below its name", row[0].strip().endswith("%"), str(row))
    await go_to(p, "#focus"); check("phone values: the points of a day are in view", await p.evaluate(inside, ["#focusHistory", 6]))
    await p.set_viewport_size({"width": 1200, "height": 900}); await go_to(p, "#ratings"); check("phone values: a computer keeps its order", await heads() == ["Date", "WoW change", "7-day average", "Daily rating"], str(await heads()))
    check("no page errors (phone values)", not errors, "; ".join(errors))


async def test_home_screen(browser):
    """The manifest and its icons are right, every page names them, and Profile shows how to add LifeAlpha."""
    manifest = json.loads((ROOT / "manifest.json").read_text())
    def size(path): data = (ROOT / path.lstrip("/")).read_bytes(); return f"{int.from_bytes(data[16:20], 'big')}x{int.from_bytes(data[20:24], 'big')}"
    check("home screen: the icons have the size they claim", all(size(i["src"]) == i["sizes"] for i in manifest["icons"]) and size("icons/apple-touch-icon.png") == "180x180" and file_at(manifest["start_url"].lstrip("/"))[1].name == "app.html" and manifest["id"] == "/app.html")
    check("home screen: every page has the icon and the manifest", all('rel="manifest"' in f.read_text() and 'rel="apple-touch-icon"' in f.read_text() for f in ROOT.glob("*.html")))
    tab = [re.findall(r'<link rel="icon" href="([^"]+)"', f.read_text()) for f in ROOT.glob("*.html")]
    check("tab icon: every page has the dark one, and the file is there", all([x.lstrip("/") for x in t] == ["icons/tab-32.png"] for t in tab) and size("icons/tab-32.png") == "32x32", str(tab))
    errors = []; p = await new_page(browser, errors); await p.goto(BASE + "app.html?demo#profile"); await p.wait_for_timeout(500)
    corner = await p.evaluate("async()=>{const i=new Image();i.src='icons/tab-32.png';await i.decode();const c=document.createElement('canvas').getContext('2d');c.drawImage(i,0,0);return [[4,16],[14,21]].map(([x,y])=>[...c.getImageData(x,y,1,1).data].slice(0,3))}")
    check("tab icon: light lines on dark green", max(corner[0]) < 80 and min(corner[1]) > 150, str(corner)); await p.wait_for_timeout(2000)
    check("home screen: without an offer, the way in the menu", await p.is_visible("#homeScreenHow") and not await p.is_visible("#homeScreenAdd"))
    await p.evaluate("()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.asked=1};e.userChoice=Promise.resolve({outcome:'accepted'});dispatchEvent(e)}")
    check("home screen: with an offer, a button", await p.is_visible("#homeScreenAdd") and not await p.is_visible("#homeScreenHow"))
    await p.click("#homeScreenAdd"); await p.wait_for_timeout(100)
    check("home screen: the button asks the browser, and the card goes", await p.evaluate("window.asked") == 1 and not await p.is_visible("#homeScreenCard"))
    check("no page errors (home screen)", not errors, "; ".join(errors))


async def test_log_open_slot(browser):
    """Log time goes to the first open half hour of today, on a phone and on a computer."""
    errors = []
    for width, button in ((390, "#phoneBar .phone-log"), (1200, ".side-log")):
        p = await new_page(browser, errors, viewport={"width": width, "height": 844}); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(2000)
        await p.evaluate("()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        await p.click(button); await p.wait_for_timeout(500)
        got = await p.evaluate("""()=>{const all=[...document.querySelectorAll('#entrySlots .slot')],at=all.findIndex(s=>s.classList.contains('next-open')),now=new Date(),passed=now.getHours()*2+Math.floor(now.getMinutes()/30),
          open=all.slice(0,passed).findIndex(s=>s.dataset.filled==='false'),r=all[at]?.getBoundingClientRect();
          return {at,want:open<0?Math.min(passed,47):open,seen:!!r&&r.top>=0&&r.bottom<=innerHeight-60,focus:document.activeElement===all[at],marks:all.filter(s=>s.classList.contains('next-open')).length}}""")
        check(f"log: opens at the next open half hour ({width})", got["at"] == got["want"] and got["seen"] and got["focus"] and got["marks"] == 1, str(got))
        await p.evaluate("()=>scrollTo(0,0)"); await p.click(button); await p.wait_for_timeout(300)
        check(f"log: works again on the page itself ({width})", await p.evaluate("()=>{const r=document.querySelector('.next-open').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}"))
        await p.click("#entryPrev"); check(f"log: another day has no mark ({width})", await p.locator(".next-open").count() == 0)
        await p.context.close()
    check("no page errors (log)", not errors, "; ".join(errors))


async def test_goal_weeks(browser):
    """Goal vs. actual uses the goals of a week: one bar per past week, reached or not, and no bar without four full days."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "weeks@example.com"); await go_to(p, "#goals")
    text = await p.text_content("#goalResults"); await go_to(p, "#insights"); await p.wait_for_timeout(600); text = await p.text_content("#goalResults"); check("goal weeks: a new account hears what is needed", "Four full days" in text and not await p.locator("#goalWeeks .goal-weeks").count(), text)
    # Every other week, counted from Monday, has one hour more of sport a day.
    await fill_days(p, "(i,day)=>{if(i<1||i>70)return null;if(Math.floor((day+i+3)/7)-Math.floor((day+3)/7)===6)return null;const even=Math.floor((day+3)/7)%2;return 'N'.repeat(16)+(even?'D'.repeat(4):'')+'C'.repeat(even?14:18)+'H'.repeat(14)}"); await goal_progress(p)
    async def sport(): return await p.evaluate("(()=>{const r=[...document.querySelectorAll('.goal-weeks')].find(r=>r.querySelector('b').textContent==='Sport');return {text:r.lastChild.textContent,goal:r.querySelector('small').textContent,bars:[...r.querySelectorAll('i')].map(i=>i.dataset.met)}})()")
    await p.select_option("#goalPeriod", "30"); row = await sport()
    check("goal weeks: every other week reached the goal", row["text"] == "2 of 4 weeks" and row["bars"] in (["true", "false"] * 2, ["false", "true"] * 2), str(row))
    await p.select_option("#goalPeriod", "7"); check("goal weeks: a week shows the last whole one", len((await sport())["bars"]) == 1)
    await p.select_option("#goalPeriod", "90"); await go_to(p, "#goals"); await p.fill("#starRows input[aria-label='Sport']" if await p.locator("#starRows input[aria-label='Sport']").count() else "#starChallenge3", "1"); await p.click("#starForm [type=submit]"); await p.wait_for_timeout(300); await goal_progress(p)
    row = await sport(); check("goal weeks: a new goal counts at once, and a week without full days has no bar", row["goal"] == "Goal 1 h a week" and row["bars"].count(None) >= 1, str(row))
    check("no page errors (goal weeks)", not errors, "; ".join(errors))


async def test_excel_file(browser):
    """The Excel file is written and read by a part that comes only when it is needed, and what is exported can be read back."""
    import zipfile, io
    errors, asked = [], []; p = await new_page(browser, errors); p.on("request", lambda r: asked.append(r.url)); await p.goto(BASE + "app.html?demo#entry"); await p.wait_for_timeout(2500)
    check("excel: its code does not come with the first visit", not any("excel-file" in url for url in asked))
    async with p.expect_download() as got: await p.click("#exportExcel")
    path = await (await got.value).path(); book = zipfile.ZipFile(io.BytesIO(open(path, "rb").read()))
    sheet = book.read("xl/worksheets/sheet1.xml").decode()
    check("excel: a valid file with the days and the activities", book.testzip() is None and sheet.count("<row ") > 250 and "Sleep" in book.read("xl/worksheets/sheet2.xml").decode(), str(sheet.count("<row ")))
    check("excel: the page says so", await p.inner_text("#exportStatus") == "Excel export is ready.")
    data = list(open(path, "rb").read())
    back = await p.evaluate("async data=>{const b=await window.lifeExcel.read(new Uint8Array(data).buffer);return [b.dailyLog.length,b.dailyLog[0][0],b.activityCatalogue.length>10,b.dailyLog.at(-1).length]}", data)
    check("excel: the same days are read back", back[0] == sheet.count("<row ") and back[1] == "Date" and back[2], str(back))
    wrong = await p.evaluate("()=>window.lifeExcel.read(new ArrayBuffer(40)).then(()=>'',e=>e.message)"); check("excel: another file is refused in words", wrong == "Choose a valid .xlsx workbook.", wrong)
    await p.evaluate("location.hash='#connections'"); await p.wait_for_timeout(400); await p.set_input_files("#excelImport", {"name": "back.xlsx", "mimeType": "application/octet-stream", "buffer": open(path, "rb").read()}); await p.wait_for_timeout(1500)
    review = await p.inner_text("#connectionsView"); check("excel: choosing the file shows what is in it before anything is saved", await p.is_visible("#applyConnectionImport") or "already" in review or "No changes" in review, review[-500:])
    check("no page errors (excel)", not errors, "; ".join(errors))

async def test_both_answers(browser):
    """Two devices that change the same thing: no answer is lost, and the person chooses."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "both@example.com"); await fill_days(p, "i=>i===1?'N'.repeat(48):null"); await go_to(p, "#entry")
    # 200 pairs of random changes: whatever one side entered is in the result or in the list of conflicts.
    lost = await p.evaluate("""()=>{const o={activities:[...'ABCDEFGH'].map((c,i)=>({code:'1.0'+(i+1)})),slots:{}};let seed=7;const rnd=n=>(seed=(seed*1103515245+12345)%2147483648)%n,L='-ABCDEFGH';let lost=0,seen=0;
      for(let k=0;k<200;k++){const text=()=>[...Array(48)].map(()=>L[rnd(9)]).join(''),edit=s=>[...s].map(c=>rnd(4)?c:L[rnd(9)]).join(''),b=text(),m=edit(b),t=edit(b),e=()=>[rnd(5)+1,rnd(5)+1],be=e(),me=e(),te=e();
        const r=mergeLedgers.merge({slots:{9:b},energy:{9:be}},{slots:{9:m},energy:{9:me}},{slots:{9:t},energy:{9:te}},o),s=r.slots[9]??'-'.repeat(48),c=r.conflicts??[];
        for(let i=0;i<48;i++){const at=c.find(x=>x.field==='slots'&&i>=x.from&&i<x.to);if(at)seen++;
          if(m[i]!==b[i]&&s[i]!==m[i])lost++;if(t[i]!==b[i]&&s[i]!==t[i]&&at?.other!==t[i])lost++;if(at&&(at.kept!==m[i]||m[i]===t[i]))lost++}
        for(const i of [0,1])if(te[i]!==be[i]&&r.energy[9][i]!==te[i]&&!c.some(x=>x.field==='energy'&&x.i===i&&x.other===te[i]))lost++}
      return {lost,seen}}""")
    check("both answers: nothing is lost in 200 pairs of changes", lost["lost"] == 0 and lost["seen"] > 200, str(lost))
    later = await p.evaluate("""()=>{const o={activities:[{code:'1.01'}],slots:{}},c={field:'results',key:'5',kept:1,other:3},s=x=>({slots:{},...x}),m=(b,x,y)=>mergeLedgers.merge(s(b),s(x),s(y),o).conflicts?.length??0;
      return [m({},{},{conflicts:[c]}),m({conflicts:[c]},{},{conflicts:[c]}),m({conflicts:[c]},{conflicts:[c]},{conflicts:[c]})]}""")
    # What one device clears while the other changes it is a question too, and no question is thrown away.
    cleared = await p.evaluate("""()=>{const o={activities:[...'AB'].map((c,i)=>({code:'1.0'+(i+1)})),slots:{}},e='-'.repeat(48),s=x=>({slots:{},...x}),run=(b,m,t)=>mergeLedgers.merge(s(b),s(m),s(t),o),pair=r=>(r.conflicts??[]).map(c=>[c.kept,c.other]);
      const at=(letter,rest='A')=>({slots:{9:letter.repeat(2)+rest.repeat(46)}}),many=Array.from({length:450},(_,i)=>({field:'results',key:String(i),kept:1,other:2}));
      return {slot:pair(run(at('A'),at('B'),at('-'))),mine:pair(run(at('A'),at('-'),at('B'))),both:pair(run(at('A'),at('-'),at('-'))),result:pair(run({results:{5:1}},{results:{5:3}},{results:{}})),energy:pair(run({energy:{5:[1,null]}},{energy:{5:[2,null]}},{energy:{}})),gone:run({energy:{5:[1,null]}},{energy:{5:[1,null]}},{energy:{}}).energy??{},
        review:pair(run({reviews:{w5:{proud:'a'}}},{reviews:{w5:{proud:'b'}}},{reviews:{w5:{}}})),many:run({},{conflicts:many.slice(0,300)},{conflicts:many.slice(300)}).conflicts.length}}""")
    check("both answers: a cleared answer is one of the two", cleared["slot"] == [["B", "-"]] and cleared["mine"] == [["-", "B"]] and cleared["both"] == [] and cleared["result"] == [[3, None]] and cleared["energy"] == [[2, None]] and cleared["review"] == [["b", None]], str(cleared))
    check("both answers: what only one device cleared stays cleared", "5" not in cleared["gone"], str(cleared["gone"]))
    check("both answers: all 450 questions wait", cleared["many"] == 450, str(cleared["many"]))
    check("both answers: a question reaches the other device, and stays answered once it is", later == [1, 0, 1], str(later))
    day = await p.evaluate("Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5)-1")
    await p.evaluate("""day=>{const key='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(key));s.conflicts=[{field:'slots',key:String(day),from:20,to:22,kept:'N',other:'C'},{field:'energy',key:String(day),i:0,kept:2,other:4}];s.savedAt=Date.now()+1e6;localStorage.setItem(key,JSON.stringify(s))}""", day)
    await p.reload(); await p.wait_for_timeout(2000); check("both answers: a bar says so", await p.is_visible("#conflictBar"))
    await p.click("#conflictOpen"); text = await p.inner_text("#conflictList"); check("both answers: the time and both activities", "10:00–11:00" in text and "Sleep" in text and "Work" in text and "Morning energy" in text, text)
    await p.click("#conflictList li:first-child .btn:not(.primary)"); await p.wait_for_timeout(200)
    await p.click("#conflictAll"); await p.wait_for_timeout(3000); state = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid))")
    check("both answers: one tap takes the other one, and the question is gone", state["slots"][str(day)][19:23] == "NCCN" and "conflicts" not in state and not await p.is_visible("#conflictBar"), str(state["slots"]))
    # A cleared half hour and a cleared answer can be taken, also after a reload, and more than fifty come in two rounds.
    await p.evaluate("""day=>{const key='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(key));s.results={[day]:3};s.conflicts=[{field:'slots',key:String(day),from:0,to:2,kept:'N',other:'-'},{field:'results',key:String(day),kept:3,other:null},...Array.from({length:60},(_,i)=>({field:'energy',key:String(day-i),i:0,kept:2,other:4}))];s.savedAt=Date.now()+2e6;localStorage.setItem(key,JSON.stringify(s))}""", day)
    await p.reload(); await until(p, "!document.querySelector('#conflictBar').hidden"); await p.click("#conflictOpen"); rows = p.locator("#conflictList li"); text = await rows.nth(0).inner_text() + await rows.nth(1).inner_text()
    check("both answers: what was cleared says so", "Unassigned" in text and "Empty" in text and await rows.count() == 50 and "50 of 62" in await p.inner_text("#conflictMore"), text)
    for _ in range(2): await p.click("#conflictList li:first-child .btn:not(.primary)"); await p.wait_for_timeout(200)
    await p.click("#conflictAll"); await until(p, "document.querySelectorAll('#conflictList li').length===10"); await p.click("#conflictAll"); await until(p, "document.querySelector('#conflictBar').hidden")
    state = await p.evaluate("JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid))"); check("both answers: taking a cleared one clears it", state["slots"][str(day)].startswith("--N") and str(day) not in state.get("results", {}), str(state["slots"]) + str(state.get("results")))
    check("no page errors (both answers)", not errors, "; ".join(errors))


async def test_start_speed(browser):
    """The demo is usable quickly on a slow phone, shows that it is loading until then, and reports no errors."""
    times, errors, logged = [], [], []
    for _ in range(3):
        p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); p.on("console", lambda m: m.type == "error" and "fonts" not in m.text and logged.append(m.text[:160]))
        slow = await p.context.new_cdp_session(p); await slow.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        await p.goto(BASE + "app.html?demo", wait_until="commit"); await p.wait_for_selector("#pgProfile", state="visible", timeout=20000)
        times.append(await p.evaluate("performance.now()")); await p.context.close()
    check("start: the dashboard is there within 6 seconds with a quarter of the computing power", sorted(times)[1] < 6000, str([round(t) for t in times]))
    p = await new_page(browser, errors); await p.goto(BASE + "app.html?demo", wait_until="commit"); await p.wait_for_selector("#loadText", state="visible", timeout=5000); check("start: a text says that it is loading", bool(await p.inner_text("#loadText"))); await p.context.close()
    check("start: nothing is reported in the console", not logged, " / ".join(logged)); check("no page errors (start)", not errors, "; ".join(errors))


async def test_every_year(browser):
    """Every year with days can be chosen, however many there are, and a new year hides none of them."""
    errors = []; p = await new_page(browser, errors); await p.clock.set_fixed_time(datetime.datetime(2027, 1, 2, 12, 0)); await sign_up(p, "every-year@example.com")
    await fill_days(p, "i=>null"); fill = """first=>{const k='time-ledger-state-v2:'+ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k));s.slots={};for(let d=Date.UTC(first,2,1)/864e5;d<Date.UTC(2027,0,2)/864e5;d++)s.slots[d]='N'.repeat(16)+'C'.repeat(8+d%9)+'O'.repeat(24-d%9);s.savedAt=Date.now()+5000;localStorage.setItem(k,JSON.stringify(s))}"""
    button_years = "[...document.querySelectorAll('#ratingTrendLegend button')].map(b=>+b.textContent.slice(0,4))"
    kept = "(()=>{const n={};for(const d of Object.keys(JSON.parse(localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)).slots)){const y=new Date(d*864e5).getUTCFullYear();n[y]=(n[y]||0)+1}return n})()"
    for first in (2022, 2014):
        await p.evaluate(fill, first); await p.goto(BASE + "app/dashboard"); await until(p, "document.querySelectorAll('#ratingTrendLegend button').length")
        expected = list(range(2027, first - 1, -1)); years = await p.evaluate(button_years); check(f"every year: the graph has a button for each year since {first}", years == expected, str(years))
        check(f"every year: 2022 keeps all its days ({first})", (await p.evaluate(kept)).get("2022") == (306 if first == 2022 else 365))
        for menu, page in (("#weekdayScope", "/app/dashboard"), ("#progressYears", "/app/progress/year-in-review"), ("#insightRange", "/app/insights")):
            await p.goto(BASE + page[1:]); await until(p, f"document.querySelectorAll('{menu} option').length>1", 5); text = await p.evaluate("s=>[...document.querySelectorAll(s+' option')].map(o=>o.value)", menu); check(f"every year: {menu} has them all too ({first})", all(str(y) in text for y in expected), str(text)[:200])
    await p.goto(BASE + "app/dashboard"); await until(p, "document.querySelectorAll('#ratingTrendLegend button').length>10")
    for i in range(2, len(expected)): await p.click(f"#ratingTrendLegend button >> nth={i}", timeout=4000)
    check("every year: all of them can be shown together", await p.evaluate("[...document.querySelectorAll('#ratingTrendLegend button')].every(b=>b.getAttribute('aria-pressed')==='true')") and not await p.is_visible("#ratingTrendEmpty"))
    await p.set_viewport_size({"width": 360, "height": 740}); await p.wait_for_timeout(300); check("every year: they fit on a phone", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (every year)", not errors, "; ".join(errors)); await p.close()

async def test_rating_scale(browser):
    """The scale of the rating has its real ends, the own average is on it, and missing days are named."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "scale@example.com")
    # The best and the worst day there can be, with the usual points.
    ends = await p.evaluate("(()=>{const c=window.lifeCalculations,a=[{id:'1.03',points:1},{id:'3.01',points:-1}];return [c.rateDay([1,1,48,0],a).score,c.rateDay([1,1,0,48],a).score]})()"); check("scale: 0% to 200%", ends == [200, 0], str(ends))
    await fill_days(p, "i=>i>0&&i<21&&i%2?'N'.repeat(16)+'C'.repeat(32):null"); await go_to(p, "#insights")
    scope = await p.inner_text("#execScope"); check("scale: Insights says how much of the period is there", "10 of 30 days fully logged" in scope, scope)
    await p.click("#insightsView .how-open"); text = await p.inner_text("#howScaleText") + await p.inner_text("#howScaleOwn"); at = await p.evaluate("document.getElementById('howScale').style.getPropertyValue('--own')")
    check("scale: the own average stands where it belongs", "133.3%" in text and "index" in text and at.startswith("66.6"), text + at)
    check("no page errors (scale)", not errors, "; ".join(errors))


async def test_saving_visible(browser):
    """Every way in which saving can fail is seen on a phone, keeps the entry, and ends with it in the account."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await sign_up(p, "saving@example.com"); await go_to(p, "#entry")
    stored = lambda: p.evaluate("Object.values(JSON.parse(JSON.parse(localStorage.getItem('fake:db'))['ledger/'+ledgerCloud.uid].state||'{}').slots||{}).join('')"); state = lambda: p.get_attribute("#entrySync", "data-state")
    async def log(slot): await p.click(f".slot[data-slot='{slot}']"); await p.fill("#activitySearch", "Work"); await p.click("#activityOptions button"); await p.wait_for_timeout(200)
    await log(2); check("saving: a change waits before it says saved", await state() == "waits", await state()); await p.wait_for_timeout(3000)
    check("saving: the time log says saved", await state() == "saved" and (await p.inner_text("#entrySync")).startswith("Saved") and "C" in await stored() and not await p.is_visible("#saveBar"))
    await p.evaluate("()=>{const b=window.__ledgerFakeBackend;window.good={load:b.loadLedger,save:b.saveLedger,profile:b.saveProfile}}")
    broken = "()=>{throw Object.assign(new Error('x'),{code:'unavailable'})}"
    for i, (name, part) in enumerate((("reading", "loadLedger"), ("writing", "saveLedger"), ("the summary", "saveProfile"))):
        await p.evaluate(f"()=>{{window.__ledgerFakeBackend.{part}=async{broken}}}"); await log(4 + i); await p.wait_for_timeout(3000)
        check(f"saving: a failure at {name} is seen and the entry is kept", await p.is_visible("#saveBar") and await state() == "failed" and "Not saved" in await p.inner_text("#entrySync") and (await p.evaluate("localStorage.getItem('time-ledger-state-v2:'+ledgerCloud.uid)")).count("C") > 0, await p.inner_text("#saveBar"))
        await p.evaluate("()=>{const b=window.__ledgerFakeBackend;b.loadLedger=good.load;b.saveLedger=good.save;b.saveProfile=good.profile}"); await p.click("#saveAgain"); await p.wait_for_timeout(600)
        check(f"saving: after {name} one tap sends it", await state() == "saved" and not await p.is_visible("#saveBar") and (await stored()).count("C") == 2 + i, await stored())
    await p.context.set_offline(True); await log(9); await p.wait_for_timeout(300)
    check("saving: without a connection it says that entries are kept here", "kept on this device" in await p.inner_text("#saveBar"), await p.inner_text("#saveBar"))
    await p.context.set_offline(False); await p.wait_for_timeout(1000); check("saving: they are sent when it is back", await state() == "saved" and (await stored()).count("C") == 5, await stored())
    check("no page errors (saving)", not errors, "; ".join(errors))



async def test_done_first(browser):
    """What got done stands beside the key numbers, takes one tap, starts the review, and longer hours don't beat better results."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "done@example.com")
    day = "'N'.repeat(16)+'C'.repeat(i%2?14:22)+'H'.repeat(i%2?18:10)"; await fill_days(p, f"i=>i>0&&i<40?{day}:null"); await go_to(p, "#insights")
    check("done: a new account is asked with one tap", await p.is_visible("#resultsAsk") and not await p.is_visible("#resultsBars") and "0 of 3 days" in await p.inner_text("#resultsAskNote"))
    before = await p.inner_text("#ratingTable") if await p.locator("#ratingTable").count() else ""
    await p.click("#resultsAsk .btn:nth-child(4)"); check("done: the answer is kept", await p.get_attribute("#resultsAsk .btn:nth-child(4)", "aria-pressed") == "true" and "1 of 3 days" in await p.inner_text("#resultsAskNote"))
    order = await p.evaluate("[...document.querySelectorAll('#execReport>section')].filter(s=>s.offsetHeight).map(s=>s.id||s.getAttribute('aria-labelledby'))"); check("done: right after the key numbers", order.index("resultsDetail") == order.index("execKriTitle") + 1, str(order))
    # Five kinds of pairs: the longer day got less done. The shorter one must come out best every time.
    for i, (short, long) in enumerate(((3, 1), (4, 2), (4, 0), (2, 1), (3, 2))):
        await fill_days(p, f"(()=>{{const f=i=>i>0&&i<40?{day}:null;f.state=t=>({{results:Object.fromEntries(Array.from({{length:38}},(_,k)=>[t-k-1,(k+1)%2?{short}:{long}]))}});return f}})()"); await go_to(p, "#insights")
        best = await p.evaluate("document.querySelector('#resultsBars [data-best=true]')?.textContent??''"); check(f"done: the shorter day with better results wins ({i + 1})", "6 to 8 h" in best, best)
    # Results that differ by one point, by chance, or on too few days: no conclusion, and never a word about working less.
    for name, value, count in (("one point apart", "k%2?2:(k%20?2:3)", 38), ("mixed results", "[0,4,1,3,4,0,2][k%7]", 38), ("few days", "(k+1)%2?4:0", 9)):
        await fill_days(p, f"(()=>{{const f=i=>i>0&&i<40?{day}:null;f.state=t=>({{results:Object.fromEntries(Array.from({{length:{count}}},(_,k)=>[t-k-1,{value}]))}});return f}})()"); await go_to(p, "#insights"); note = await p.inner_text("#resultsNote")
        check(f"done: no conclusion from {name}", await p.locator("#resultsBars [data-best]").count() == 0 and ("No clear difference" in note or "After 7 days" in note), note)
    first = await p.inner_text("#reviewFigures>div:first-child"); check("done: the review starts with it", "What mattered got done" in first and "%" in first, first)
    check("no page errors (done)", not errors, "; ".join(errors))


async def test_first_answers(browser):
    """A few blocks bring a first answer and a next step, but no rating and nothing about what is missing."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "answers@example.com"); await go_to(p, "#breakdown")
    check("answers: says when the first one comes", "after 4 hours" in await p.inner_text("#firstWeek") or await p.locator("#firstSteps>li").count() == 4)
    await p.click("[data-wish='0']"); await p.click("#firstWeek [data-quick]"); await p.wait_for_timeout(500)
    check("answers: the short way opens the quick entry for yesterday", await p.is_visible("#quickFill") and await p.input_value("#entryDate") == (datetime.date.today() - datetime.timedelta(days=1)).isoformat())
    await p.click("#quickFill"); await p.wait_for_timeout(300); await go_to(p, "#breakdown"); text = await p.inner_text("#firstWeek")
    check("answers: a few blocks say something and name a next step", "of 48 half hours. A rating comes with a full day" in text and "longest productive stretch" in text and "Next:" in text and "less than your goal" not in text and "daily rating is" not in text, text)
    await fill_days(p, "i=>i===1?'N'.repeat(3)+'-'.repeat(45):null"); await go_to(p, "#breakdown"); check("answers: too little says nothing yet", "Next:" not in await p.inner_text("#firstWeek"))
    short = await p.evaluate("lifeFirstWeek.firstAnswer({sleep:5,longest:30,longestEnd:20,top:'Meals',topHours:2},8)"); check("answers: unfinished sleep is not judged", short["lines"][0] == "Sleep logged so far: 5 h." and "90 minutes" in short["next"], str(short))
    check("no page errors (answers)", not errors, "; ".join(errors))


async def test_checked_twice(browser):
    """A link is looked for again in two separate stretches; one that turned around is no advice."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "twice@example.com")
    await p.add_script_tag(url=BASE + "drivers.js")   # Insights fetches it when it opens
    held, turned, few = await p.evaluate("""()=>{let seed=11;const rnd=()=>(seed=seed*16807%2147483647)/2147483647
      const days=Array.from({length:600},(_,i)=>({day:i,period:String(Math.floor(i/90)),steady:rnd()<.5?1:0,old:rnd()<.5?1:0,rare:i<40?i%2:NaN,noise:rnd()}))
      for(const d of days)d.out=6*d.steady+(d.day<420?8:-6)*d.old+5*d.noise
      const factors=['steady','old','rare'].map(k=>({name:k,value:d=>d[k]})),out=d=>d.out,links=lifeDrivers.find(days,factors,out),of=name=>links.find(l=>l.factor.name===name)
      return [lifeDrivers.holds(days,of('steady'),out),lifeDrivers.holds(days,of('old'),out),lifeDrivers.holds(days,{factor:factors[2],side:{high:1,low:0},difference:5},out)]}""")
    check("twice: a steady link holds, one that turned around does not, too few days can't tell", held is True and turned is False and few is None, f"{held} {turned} {few}")
    await p.goto(BASE + "app.html?demo#insights"); await until(p, "document.querySelector('#drivers li strong')"); marks = await p.locator("#drivers .driver-checked").all_inner_texts()
    check("twice: each piece of advice says whether it was checked", len(marks) == await p.locator("#drivers li strong").count() and "\u2713 Checked twice" in marks, str(marks))
    check("twice: what that means is explained", "separately" in await p.text_content("#driverChecked"))
    check("no page errors (twice)", not errors, "; ".join(errors))



async def test_assessment_goal(browser):
    """The free assessment leads to an account whose first goal is the area to start with. Older accounts stay as they are."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await p.goto(BASE + "tools#assessment")
    await p.fill("#assessmentForm [name=sleep]", "8"); await p.fill("#assessmentForm [name=sport]", "0"); link = p.locator("#assessmentResult .start-goal")
    check("assessment: names the goal", (await link.inner_text()).endswith("Move every day"), await link.inner_text())
    check("phone: the button fits", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await link.click(); await until(p, "document.querySelector('#startNote')?.offsetHeight"); note = await p.inner_text("#startNote")
    check("assessment: the sign-up form is open and says the goal waits", "Move every day" in note and await p.is_visible("#nameInput"), note)
    await p.fill("#nameInput", "Start"); await p.fill("#emailInput", "start@example.com"); await p.fill("#passwordInput", "pass-12345678"); await p.click("#submitBtn"); await until(p, "document.querySelector('#firstSteps li')"); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    check("assessment: the goal is set in the new account", await p.locator("[data-wish][aria-pressed=true]").all_inner_texts() == ["Move every day"] and "From your assessment" in await p.inner_text("#firstWeek"), await p.inner_text("#firstWeek"))
    await p.wait_for_timeout(2900); await p.reload(); await until(p, "document.querySelector('#firstSteps li')")
    check("assessment: and stays there, once", await p.locator("[data-wish][aria-pressed=true]").count() == 1 and await p.evaluate("sessionStorage.getItem('lifealpha-first-goal')") is None)
    await p.evaluate("sessionStorage.setItem('lifealpha-first-goal','Fewer screens')"); await p.reload(); await until(p, "document.querySelector('#firstSteps li')")
    check("assessment: an account with goals is left alone", await p.locator("[data-wish][aria-pressed=true]").count() == 1)
    await p.goto(BASE + "tools")
    for area, values in {"Work": ("8", "150", "90", "10", "3", "2"), "Screens": ("8", "150", "40", "10", "3", "9")}.items():
        for name, value in zip(("sleep", "sport", "work", "people", "learning", "screens"), values): await p.fill(f"#assessmentForm [name={name}]", value)
        goal = await p.get_attribute("#assessmentResult .start-goal", "data-goal"); check(f"assessment: {area} leads to a goal the app knows", goal == {"Work": "Time with family", "Screens": "Fewer screens"}[area], str(goal))
    check("no page errors (assessment)", not errors, "; ".join(errors))


async def test_costs(browser):
    """The Admin page estimates the running costs with the numbers of the handbook."""
    errors = []; context = await browser.new_context(); p = await context.new_page(); await p.goto("about:blank"); await p.evaluate((ROOT / "costs.js").read_text(encoding="utf-8")); book = (ROOT / "docs/handbook.md").read_text(encoding="utf-8")
    for people in (100, 1000, 10000):
        parts = {x["key"]: x["use"] for x in (await p.evaluate(f"lifeCosts.estimate({people},{people})"))["parts"]}
        check(f"costs: the same as in the handbook for {people} people", f"| {people:,} | {parts['reads']:,} | {parts['writes']:,} |" in book, str(parts))
    # 10,000 people: 200,000 reads and 200,000 writes a day above the free limits, for 30 days; 6,000 - 1,024 MB of storage
    big = (await p.evaluate("lifeCosts.estimate(10000,10000)"))["cost"]; check("costs: worked out by hand", abs(big - (200000 * 30 * .03 / 1e5 + 200000 * 30 * .09 / 1e5 + 4976 * .15 / 1024)) < 1e-6, str(big))
    check("costs: free up to 909 people a day", await p.evaluate("[lifeCosts.freeUpTo,lifeCosts.estimate(909,909).cost,lifeCosts.estimate(910,910).cost>0]") == [909, 0, True]); await context.close()
    p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await sign_up(p, "costs@example.com")
    await p.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('fake:db')??'{}'),day=n=>new Date(Date.now()-n*864e5).toISOString();s['user/a']={createdAt:day(40),lastActive:day(3)};s['user/b']={createdAt:day(40),lastActive:day(39)};s['user/c']={createdAt:day(40)};localStorage.setItem('fake:db',JSON.stringify(s))
      const a=JSON.parse(localStorage.getItem('fake:accounts'));a[window.__TEST_ADMIN__]={uid:'boss',email:window.__TEST_ADMIN__,name:'Boss',verified:true,created:new Date().toISOString(),pw:'x',provider:'Google'};localStorage.setItem('fake:accounts',JSON.stringify(a));localStorage.setItem('fake:session','boss')}""")
    await p.goto(BASE + "admin#use"); await until(p, "document.querySelector('#useCosts .use-row')"); text = await p.inner_text("#useCosts"); await p.locator("#useCosts").screenshot(path=str(TMP / "costs.png"))
    week = int(re.search(r"last 7 days\n(\d+)", text)[1]); day = int(re.search(r"24 hours\n(\d+)", text)[1])
    check("costs: the page counts who is active, and copes with an unknown date", week == day + 1 and "0 USD" in text and f"{25 * week} · under 1%" in text and "909 active people" in text and "NaN" not in text, text)
    check("phone: the costs fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    page = (ROOT / "admin.html").read_text(encoding="utf-8"); check("costs: on the Admin page", "costs.js" in page and 'id="useCosts"' in page and "lifeCosts.show(users)" in page)
    check("no page errors (costs)", not errors, "; ".join(errors))


async def test_experiment_next(browser):
    """A finished experiment is worded with care, names days off, and offers the next step."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "after@example.com")
    body = "(i=>{const f=i=>i&&i<=21?'N'.repeat(i%2?15:16)+'C'.repeat(i<=7?20:12)+'K'.repeat(2)+'O'.repeat(i%2?1:0)+'O'.repeat(i<=7?10:18):null;f.state=t=>({dayTypes:{[t-9]:'sick',[t-10]:'sick'},experiments:[{id:'old',name:'Older',start:t-14,days:7,measure:'sleep'},{id:'a',name:'Work first',start:t-7,days:7,measure:'productive'}]});return f})()"
    await fill_days(p, body); await go_to(p, "#goals"); item = p.locator("#experimentList li", has_text="Work first"); text = await item.inner_text()
    check("next: better, but not proof", "Better during these days" in text and "One comparison is not proof" in text and "worked" not in text, text)
    check("next: names what else was different", "Days off: 2 before, 0 during" in text, text)
    check("next: only the latest one offers steps", await p.locator(".experiment-next").count() == 1 and await item.locator("button:not([data-remove])").all_inner_texts() == ["Make it a goal", "Go on: 2 weeks in all", "Try something else"], text)
    await item.locator("[data-goal]").click(); check("next: a goal is filled in, and waits for Save", await p.input_value("#goalMinutes") == "600" and await p.input_value("#goalDirection") == "min" and await p.input_value("#goalActivity") != "" and await p.inner_text("#goalFormTitle") == "Add goal")
    await p.click("#cancelGoal"); await item.locator("[data-longer]").click(); first = await p.locator("#experimentList li").first.inner_text()
    check("next: going on counts the days so far, and the result stays", "Day 8 of 14" in first and await p.locator("#experimentList li").count() == 3 and "Better during" in await p.inner_text("#experimentList"), first)
    check("next: nothing else starts meanwhile", await p.locator("[data-longer],[data-again],[data-other]").count() == 0)
    late = await p.evaluate("lifeExperiments.result({today:()=>100,rows:()=>[]},{start:80,days:7,measure:'sleep'})"); check("next: nothing to say without days", late["done"] and not late["enough"])
    await p.set_viewport_size({"width": 390, "height": 844}); check("phone: the next steps fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    check("no page errors (experiment next)", not errors, "; ".join(errors))


async def test_review_plan(browser):
    """The review keeps what was learned and one plan with others; the plan comes back in the daily input and in the next review."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await sign_up(p, "plan@example.com")
    await fill_days(p, "i=>i>0&&i<30?'N'.repeat(16)+'C'.repeat(32):null"); await go_to(p, "#insights"); check("plan: nothing planned before", not await p.is_visible("#reviewPlanned"))
    await p.fill("[name=learned]", "Say <b>no</b> earlier"); await p.fill("[name=plan]", "Hike <i>on Sunday</i>"); await p.click("#reviewForm [type=submit]")
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#insights")
    check("plan: both are kept", await p.input_value("[name=learned]") == "Say <b>no</b> earlier" and await p.input_value("[name=plan]") == "Hike <i>on Sunday</i>")
    if await p.is_enabled("#reviewLater"):
        await p.click("#reviewLater"); check("plan: the next review looks back at it", "Hike <i>on Sunday</i>" in await p.inner_text("#reviewPlanned") and await p.input_value("[name=plan]") == "")
    check("phone: the review fits", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await go_to(p, "#breakdown"); text = await check_in(p); check("plan: stands in the daily input", "With your people this week: Hike <i>on Sunday</i>" in text, text[:300])
    broken = await p.evaluate("lifeReview.read({w20000:{plan:5,learned:'  '},w20007:{plan:'x'.repeat(900)}})"); check("plan: broken answers are left out", list(broken) == ["w20007"] and len(broken["w20007"]["plan"]) == 300)
    check("no page errors (plan)", not errors, "; ".join(errors))


async def test_goal_order(browser):
    """Goals holds settings only. Goals and streaks can be added, removed and moved; the weakest streak is on top until one is moved."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "order@example.com")
    # 30 days: sleep and meals every day, work in the last 3 days, learning in the last 9
    state = "state:()=>({goals:[{type:'activity',activityId:'2.01',direction:'min',schedule:'daily',target:60}]})"
    await fill_days(p, "Object.assign(i=>i<31?('N'.repeat(16)+(i<4?'C'.repeat(4):'')+(i<10?'B'.repeat(4):'')).padEnd(48,'O'):null,{" + state + "})"); await go_to(p, "#goals")
    check("goal order: no comparison is left in Goals, and the week keeps its graph", await p.evaluate("!goalsView.querySelector('#goalWeeks,#goalResults,.pg-streak-days')&&!!goalsView.querySelector('.goal-week')&&goalsView.querySelectorAll('.goal-line').length>8"))
    rows = lambda: p.evaluate("[...document.querySelectorAll('#starRows [data-move] b')].map(n=>n.textContent)")
    streaks = lambda: p.evaluate("[...document.querySelectorAll('#goalStreaks tr[data-move]')].map(r=>[r.dataset.move,parseInt(r.children[1].textContent)])")
    numbers = [n for _, n in await streaks()]; check("streak order: the weakest is on top, the strongest at the bottom", numbers == sorted(numbers) and numbers[0] == 0 and numbers[-1] >= 30, str(numbers))
    first = await rows(); await p.fill("#starDiscipline", "150")
    async def drag(key, to):
        """Pulls a row by its handle onto another one."""
        for _ in range(2): await p.locator(f"[data-move='{key}'] .layout-grip").scroll_into_view_if_needed()
        a, b = [await p.locator(f"[data-move='{k}'] .layout-grip").bounding_box() for k in (key, to)]
        await p.mouse.move(a["x"] + 9, a["y"] + 9); await p.mouse.down(); await p.mouse.move(a["x"] + 9, (a["y"] + b["y"]) / 2, steps=5); await p.mouse.move(a["x"] + 9, b["y"] + (-8 if b["y"] < a["y"] else b["height"] + 8), steps=5); await p.mouse.up(); await p.wait_for_timeout(150)
    await p.evaluate("document.querySelector('#starRows').scrollIntoView()"); await drag("sleep", "work"); moved = await rows()
    check("goal order: a goal can be dragged to the top", moved[0] == "Sleep" and sorted(moved) == sorted(first) and await p.input_value("#starDiscipline") == "150", str(moved))
    await p.focus("[data-move=work] .layout-grip"); await p.keyboard.press("ArrowDown"); moved = await rows()
    check("goal order: and moved with the arrow keys", moved[:3] == ["Sleep", "Family", "Work / Creation"] and await p.evaluate("document.activeElement.closest('[data-move]')?.dataset.move") == "work", str(moved))
    for key in ("work", "reading", "quality", "limit:screen"): await p.click(f"[data-goal-off='{key}']")
    left = await rows(); check("goal order: goals can be removed, and what was typed stays", not {"Work / Creation", "Reading", "Data quality", "Screens + gaming"} & set(left) and len(left) == len(first) - 4 and await p.input_value("#starDiscipline") == "150", str(left))
    await p.select_option("#bringGoal", "reading"); check("goal order: and brought back", "Reading" in await rows() and await p.locator("#bringGoal option").count() == 4)
    await p.click("#starForm [type=submit]"); await p.click("#goalStreaks [data-streak-remove='1.06']"); keys = [k for k, _ in await streaks()]
    await p.evaluate("document.querySelector('#goalStreaks').scrollIntoView()"); await drag(keys[-1], keys[0]); own = [k for k, _ in await streaks()]
    check("streak order: moving one makes the order your own", own == [keys[-1], *keys[:-1]] and await p.get_attribute("[data-streak-order=own]", "aria-pressed") == "true", f"{keys} {own}")
    await p.wait_for_timeout(3000); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#breakdown")
    graph = await p.evaluate("[...document.querySelectorAll('#pgRadar text title')].map(n=>n.textContent.split(' · ')[0])")
    check("goal order: the graph on the Dashboard follows, also after a reload", graph[:2] == ["Sleep", "Family"] and "Work / Creation" not in graph and not await p.locator("#pgQuality").count(), str(graph))
    shown = await p.evaluate("[...document.querySelectorAll('#pgStreaks strong')].map(n=>parseInt(n.textContent))"); check("streak order: so do the streaks", shown[0] == max(shown) > 0, str(shown))
    text = await goal_progress(p); weeks = await p.evaluate("[...document.querySelectorAll('#goalWeeks b')].map(n=>n.textContent)")
    check("goal order: Insights shows goals and streaks, in the same order", "60 min" in text and weeks[0] == "Sleep" and "Work / Creation" not in weeks and "Screens + gaming" not in weeks and await p.locator("#streakLines .pg-streak").count() == len(shown), f"{weeks} {text[:200]}")
    await go_to(p, "#goals"); await p.click("[data-streak-order=weakest]"); numbers = [n for _, n in await streaks()]; check("streak order: one press puts the weakest on top again", numbers == sorted(numbers), str(numbers))
    await p.click("[data-goal-drop='0']"); check("goal order: a goal of your own can be removed", not await p.locator("[data-goal-drop]").count() and (await rows()).count("Family") == 1)
    # Without any goal, every page still works.
    while await p.locator("[data-goal-off]").count(): await p.locator("[data-goal-off] >> nth=0").click()
    for page in ("#breakdown", "#insights", "#goals"): await go_to(p, page)
    check("goal order: all can be removed", "No goals chosen" in await p.inner_text("#starRows") and "NaN" not in await p.text_content("#main"))
    while await p.locator("#bringGoal option").count() > 1: await p.select_option("#bringGoal", index=1)
    check("goal order: and all can be brought back", sorted(await rows()) == sorted(first), str(await rows()))
    for width in (320, 390):
        await p.set_viewport_size({"width": width, "height": 844}); await p.wait_for_timeout(200)
        wide = await p.evaluate("[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('#starRows button,#starRows input,#goalStreaks button')].map(n=>n.getBoundingClientRect().right-innerWidth)]"); check(f"phone: Goals fits at {width}", max(wide) <= 0, str(max(wide)))
    check("no page errors (goal order)", not errors, "; ".join(errors))

async def test_ready_goals(browser):
    """Ready-made goals are set and taken back with one tap, and never replace a goal of one's own."""
    errors = []; p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await sign_up(p, "ready@example.com"); await fill_days(p, "i=>i>0&&i<9?'N'.repeat(16)+'C'.repeat(32):null"); await go_to(p, "#goals")
    await p.click("#addGoal"); tap = lambda name: p.click(f"#readyGoals [data-name='{name}']")
    check("ready: eight goals to start with", await p.locator("#readyGoals button").count() == 8 and await p.locator("#readyGoals [aria-pressed=true]").count() == 0)
    await tap("Recovery"); await tap("Family"); await tap("Regular mornings"); count = await p.locator("#readyGoals [aria-pressed=true]").count(); text = await goal_progress(p); await go_to(p, "#goals")
    check("ready: one tap sets a goal, measured at once", "At least 450 min a day" in text and "By 07:00" in text and "8 of 8 measured days met" in text and count == 3, text[:500])
    await tap("Family"); check("ready: a second tap takes it back", await p.locator("[data-goal-drop]").count() == 2)
    await p.select_option("#goalType", "activity"); await p.select_option("#goalActivity", "1.02"); await p.fill("#goalMinutes", "45"); await p.click("#goalForm [type=submit]")
    await p.click("#addGoal"); check("ready: a goal of your own is respected", "You have your own" in await p.inner_text("#readyGoals [data-name=Learning]"))
    await tap("Learning"); check("ready: and opens to be changed", await p.input_value("#goalMinutes") == "45" and await p.inner_text("#goalFormTitle") == "Edit goal" and not await p.is_visible("#readyGoals") and await p.locator("[data-goal-drop]").count() == 3)
    check("phone: the ready-made goals fit", await p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await go_to(p, "#goals"); check("ready: they are kept", await p.locator("[data-goal-drop]").count() == 3)
    check("no page errors (ready goals)", not errors, "; ".join(errors))

async def test_statistics(browser):
    """Google Analytics: only after Accept, only on lifealpha.app, only on the public pages, and without anything private."""
    public = ("", "tools", "guides", "features", "pricing", "professionals", "entrepreneurs", "privacy", "terms", "templates", *map(where, TOOL_PAGES))
    errors = []; p = await new_page(browser, errors, statistics_asked=False, viewport={"width": 390, "height": 844}); asked = []
    LIVE = "https://lifealpha.app/"
    async def live(route):
        status, path = file_at(route.request.url[len(LIVE):])
        await route.fulfill(status=status, body=path.read_bytes(), content_type=mimetypes.guess_type(str(path))[0] or "text/plain")
    async def google(route):
        asked.append(route.request.url); await route.fulfill(status=200, content_type="text/javascript", body="document.cookie='_ga=GA1.1.1; path=/';document.cookie='_ga_M3ES4DDP9Z=GS1; path=/'")
    await p.context.route(LIVE + "**", live); await p.context.route(re.compile(r"https://[^/]*(googletagmanager|google-analytics)\.com/"), google)
    for name in public:
        await p.goto(LIVE + name); await p.wait_for_timeout(200); check(f"statistics: {name or 'home page'} asks, and loads nothing before", await p.is_visible("#analyticsBar") and not asked)
    same = """(()=>{const b=[...document.querySelectorAll('#analyticsBar button')].map(x=>x.getBoundingClientRect());
        return document.documentElement.scrollWidth<=innerWidth&&b.length===2&&Math.abs(b[0].width-b[1].width)<1&&b[0].top===b[1].top&&b[1].right<=innerWidth})()"""
    check("phone: the bar fits, with two buttons of the same size", await p.evaluate(same))
    await p.click("#analyticsBar [data-analytics=no]"); await p.goto(LIVE + "guides"); await p.wait_for_timeout(200)
    check("statistics: after Decline nothing loads and nothing asks again", not asked and not await p.locator("#analyticsBar").count() and not await p.evaluate("'dataLayer' in window"))
    await p.goto(LIVE + "privacy"); await p.wait_for_timeout(200)
    check("statistics: Privacy shows the choice", await p.get_attribute("#analyticsChoice [data-analytics=no]", "aria-pressed") == "true" and "Google Analytics counts visits" in await p.inner_text("main"))
    await p.click("#analyticsChoice [data-analytics=yes]"); await p.wait_for_timeout(300)
    check("statistics: accepting there loads the tag once", len(asked) == 1 and asked[0].endswith("id=G-M3ES4DDP9Z"), str(asked))
    await p.goto(LIVE + "?home&utm_source=letter&email=maja@example.com#secret"); await p.wait_for_timeout(300); layer = await p.evaluate("JSON.stringify([...dataLayer].map(a=>[...a]))")
    check("statistics: only the plain address goes out", '"https://lifealpha.app/?utm_source=letter"' in layer and "maja" not in layer and "secret" not in layer and '"allow_google_signals":false' in layer and '"ad_storage":"denied"' in layer, layer)
    check("statistics: no form gives the whole address away", await p.evaluate("document.forms.length>0&&[...document.forms].every(f=>f.action==='https://lifealpha.app/')"))
    await p.goto(LIVE + "privacy"); await p.wait_for_timeout(300); had = await p.evaluate("document.cookie"); await p.click("#analyticsChoice [data-analytics=no]")
    check("statistics: taking it back removes the cookies and stops", "_ga" in had and "_ga" not in await p.evaluate("document.cookie") and await p.evaluate("window['ga-disable-G-M3ES4DDP9Z']"), had)
    asked.clear(); await p.evaluate("localStorage.setItem('lifealpha-analytics','yes')")
    await p.goto(LIVE + "app.html?demo"); await p.wait_for_timeout(1500); check("statistics: never in the app, even after Accept", not asked and not await p.evaluate("'lifeAnalytics' in window"))
    inside = [(ROOT / n).read_text(encoding="utf-8") for n in ("app.html", "admin.html")]; check("statistics: the app and Admin do not name it", not any("analytics.js" in t or "googletagmanager" in t for t in inside))
    await p.goto(BASE + "guides"); await p.click("#analyticsBar [data-analytics=yes]"); await p.wait_for_timeout(300)
    check("statistics: other addresses, such as staging, never count", not asked and not await p.evaluate("'dataLayer' in window"))
    check("no page errors (statistics)", not errors, "; ".join(errors)); await p.context.close()


async def test_calculator_pages(browser):
    """Every calculator has a page of its own that works, says what the result means, and leads to an account and to the other tools."""
    import subprocess
    same = subprocess.run([sys.executable, str(ROOT / "scripts" / "tool_pages.py"), "--check"], capture_output=True, text=True)
    check("calculator pages: the pages are what scripts/tool_pages.py writes", same.returncode == 0, same.stdout)
    errors = []; p = await new_page(browser, errors); titles, leads, texts = set(), set(), set()
    tool_of = dict(zip(TOOL_PAGES, ("assessment", "week", "screens", "learning", "focus", "balance", "audit", "day")))
    for name, tool in tool_of.items():
        await p.goto(BASE + where(name))
        titles.add(await p.title()); leads.add(await p.get_attribute("meta[name=description]", "content")); texts.add(await p.inner_text(".explain"))
        data = json.loads(await p.evaluate("document.querySelector('script[type*=ld]').textContent"))
        others = await p.evaluate("[...document.querySelectorAll('main .toc a')].map(a=>a.getAttribute('href').split('/').pop())")
        check(f"calculator pages: {name} gives a result at once and leads on", await p.locator(f"#{tool}Result strong").count() == 1 and await p.locator("main .explain li").count() == 3 and data["url"] == f"https://lifealpha.app/{where(name)}" == await p.get_attribute("link[rel=canonical]", "href") and await p.locator("main .btn.primary[href='/signup']").count() >= 1 and set(others) == set(TOOL_PAGES) - {name} | {"templates"}, str(others))
    check("calculator pages: each has its own title, description and text", len(titles) == len(leads) == len(texts) == len(TOOL_PAGES))
    await p.goto(BASE + "tools"); linked = await p.evaluate("[...document.querySelectorAll('main a')].map(a=>a.getAttribute('href').split('/').pop())")
    check("calculator pages: Free tools links to all of them", set(TOOL_PAGES) <= set(linked), str(linked))
    await p.goto(BASE + "tools/time-audit"); r = await p.inner_text("#auditResult")
    check("time audit: the biggest gap comes first", r.startswith("Screens: 9 hours more than you thought") and "44 hours of the week are not in this list" in r, r)
    for area in ("sleep", "work", "people", "learning", "screens"):
        for column in ("Guess", "Real"): await p.fill(f"[name={area}{column}]", "10")
    check("time audit: a right guess is said", "Your guess was right" in await p.inner_text("#auditResult"))
    await p.fill("[name=sleepReal]", "150"); check("time audit: more than a week has", "more than 168" in await p.inner_text("#auditResult"))
    for width in (1300, 390):
        await p.set_viewport_size({"width": width, "height": 860}); await p.goto(BASE + "tools/time-tracker"); slots = p.locator("#daySlots button"); result = lambda: p.inner_text("#dayResult strong")
        await p.click("#dayPaints button:nth-child(2)"); await slots.nth(24).scroll_into_view_if_needed(); a, b = await slots.nth(24).bounding_box(), await slots.nth(27).bounding_box()
        await p.mouse.move(a["x"] + 5, a["y"] + 9); await p.mouse.down(); await p.mouse.move(b["x"] + 5, b["y"] + 9, steps=12); await p.mouse.up()
        check(f"time tracker: dragging paints two hours at {width} px", await result() == "9 of 24 hours logged" and await slots.nth(25).get_attribute("aria-label") == "12:30 · Work", await result())
        await slots.nth(25).click(); check(f"time tracker: one more tap empties it at {width} px", await result() == "8.5 of 24 hours logged", await result())
        await slots.nth(25).focus(); await p.keyboard.press("Enter"); check(f"time tracker: the keyboard paints too at {width} px", await result() == "9 of 24 hours logged", await result())
    await p.evaluate("document.querySelectorAll('#daySlots button').forEach((b,i)=>{if(b.getAttribute('aria-label').endsWith('Empty'))b.click()})")
    check("time tracker: a full day", "A full day" in await p.inner_text("#dayResult") and await result() == "24 of 24 hours logged", await result())
    check("no page errors (calculator pages)", not errors, "; ".join(errors))


async def test_templates(browser):
    """Every template downloads without an account, in the chosen language, and is a working file."""
    import zipfile
    errors = []; kinds = {}
    for code in ("en", "sl", "de", "es", "fr"):
        p = await new_page(browser, errors, locale=code, viewport={"width": 390, "height": 844}); await p.goto(BASE + "templates"); await until(p, "document.documentElement.lang==='%s'" % code); await p.wait_for_timeout(200)
        links = await p.evaluate("[...document.querySelectorAll('.template a')].map(a=>a.getAttribute('href'))"); wrong = []
        for link in links:
            file = ROOT / link
            if f"-{code}." not in link or not file.is_file(): wrong.append(link); continue
            if link.endswith(".pdf"): good = file.read_bytes().startswith(b"%PDF")
            else:
                with zipfile.ZipFile(file) as z: sheet, words = z.read("xl/worksheets/sheet1.xml").decode(), z.read("xl/sharedStrings.xml").decode(); good = "<f>" in sheet and "lifealpha.app" in words
            if not good: wrong.append(link)
            kinds.setdefault(link.rsplit("-", 1)[0], set()).add(code)
        check(f"templates: seven working files in {code}", len(links) == 7 and not wrong, str(wrong))
        async with p.expect_download() as waiting: await p.click("#time-audit a")
        check(f"templates: one press downloads it in {code}", (await waiting.value).suggested_filename == f"time-audit-{code}.xlsx"); await p.context.close()
    check("templates: no file without a link", len(kinds) == 7 and len(list((ROOT / "templates").iterdir())) == 35)
    p = await new_page(browser, errors); await p.goto(BASE + "tools/time-audit"); await p.click("a[href='/templates#time-audit']"); await until(p, "document.querySelector('.template:target')")
    check("templates: a calculator leads to its template", await p.evaluate("document.querySelector('.template:target').id") == "time-audit")
    check("no page errors (templates)", not errors, "; ".join(errors))
async def test_share_and_count(browser):
    """A calculator is shared by its address alone. After consent, and only then, the public pages count what is used, without what was typed."""
    errors = []; LIVE = "https://lifealpha.app/"
    async def visit(answer):
        p = await new_page(browser, errors, viewport={"width": 390, "height": 844}); await p.context.add_init_script(f"localStorage.setItem('lifealpha-analytics','{answer}');Object.defineProperty(navigator,'share',{{value:async d=>{{window.shared=d}}}})")
        async def live(route):
            path = file_at(route.request.url[len(LIVE):])[1]
            await route.fulfill(status=200 if path.is_file() else 404, body=path.read_bytes() if path.is_file() else b"", content_type=mimetypes.guess_type(str(path))[0] or "text/plain")
        await p.context.route(LIVE + "**", live); await p.context.route(re.compile(r"https://[^/]*(googletagmanager|google-analytics)\.com/"), lambda r: r.fulfill(status=200, content_type="text/javascript", body="")); return p
    counted = "JSON.stringify([...(window.dataLayer??[])].map(a=>[...a]).filter(a=>a[0]==='event').map(a=>a.slice(1)))"
    p = await visit("yes"); await p.goto(LIVE + "tools/168-hour-week-calculator"); await p.fill("#weekForm [name=work]", "61.5"); await p.fill("#weekForm [name=sleep]", "6.5"); await p.click("#shareTool"); await p.wait_for_timeout(100)
    shared = await p.evaluate("window.shared"); check("share: the address of the calculator, and no number from it", shared["url"] == LIVE + "tools/168-hour-week-calculator?utm_source=share&utm_medium=calculator" and "61.5" not in json.dumps(shared) and "168" in shared["text"], str(shared))
    layer = json.loads(await p.evaluate(counted)); check("count: a calculator once, and the share, without the numbers", layer == [["use_calculator", {"calculator": "week"}], ["share", {"calculator": "168-hour-week-calculator"}]], str(layer))
    await p.goto(LIVE + "tools/time-tracker"); await p.click("#daySlots button:nth-of-type(30)"); await p.evaluate("document.addEventListener('click',e=>e.preventDefault())"); await p.click("a[href='/signup']"); await p.click("a[href='/demo']")
    layer = [e[0] for e in json.loads(await p.evaluate(counted))]; check("count: the painted day, the way to an account and the demo", layer == ["use_calculator", "start_signup", "open_demo"], str(layer))
    await p.goto(LIVE + "?home"); await until(p, "!document.body.classList.contains('checking')"); await p.evaluate("(g=>{window.gtag=(...a)=>{g(...a);if(a[0]==='event')localStorage.counted=(localStorage.counted??'')+JSON.stringify(a)}})(window.gtag)")
    await p.click("#tabSignup"); await p.fill("#nameInput", "Maja Test"); await p.fill("#emailInput", "maja@example.com"); await p.fill("#passwordInput", "pass-12345678"); await p.click("#submitBtn"); await p.wait_for_url("**/app/dashboard*")
    sent = await p.evaluate("localStorage.counted"); check("count: a new account, without the name or the email", "sign_up" in sent and "maja" not in sent.lower(), sent); await p.context.close()
    p = await visit("yes"); await p.clock.install(); await p.goto(LIVE + "productivity-assessment"); await p.fill("#assessmentForm [name=work]", "47"); early = await p.evaluate(counted); await p.clock.run_for(5100); await p.fill("#assessmentForm [name=work]", "48"); await p.clock.run_for(5100)
    check("count: the assessment once, after the result was read", "complete_assessment" not in early and (await p.evaluate(counted)).count("complete_assessment") == 1 and "47" not in await p.evaluate(counted), await p.evaluate(counted)); await p.context.close()
    p = await visit("no"); await p.goto(LIVE + "tools/168-hour-week-calculator"); await p.fill("#weekForm [name=work]", "50"); await p.click("#shareTool")
    check("count: nothing after Decline, and sharing still works", await p.evaluate("!('dataLayer' in window)&&!!window.shared")); await p.context.close()
    p = await new_page(browser, errors); await p.context.grant_permissions(["clipboard-read", "clipboard-write"]); await p.goto(BASE + "tools/time-audit"); await p.evaluate("Object.defineProperty(navigator,'share',{value:undefined})"); await p.click("#shareTool"); await until(p, "document.querySelector('#shareSaid').textContent")
    check("share: on a computer the link is copied", await p.inner_text("#shareSaid") == "Link copied" and "/tools/time-audit?" in await p.evaluate("navigator.clipboard.readText()"))
    check("no page errors (share and count)", not errors, "; ".join(errors))
async def test_home_assessment(browser):
    """The home page offers the assessment first. Its goal, and every link to an account, lead straight to the sign-up form."""
    errors = []; seen = "(()=>{const b=document.querySelector('#nameInput').getBoundingClientRect();return b.height>0&&b.top>=0&&b.bottom<=innerHeight})()"
    for width in (1300, 390):
        p = await new_page(browser, errors, viewport={"width": width, "height": 860}); await p.goto(BASE); await until(p, "!document.body.classList.contains('checking')")
        check(f"home assessment: the first offer at {width} px", await p.get_attribute("#ctaOut .btn.primary", "href") == "#assessment" and await p.locator("#ctaOut .btn").all_inner_texts() == ["Get your free productivity assessment", "Explore the live demo"])
        await p.click("#ctaOut .btn.primary"); await p.fill("#assessmentForm [name=sleep]", "8"); await p.fill("#assessmentForm [name=sport]", "0"); r = await p.inner_text("#assessmentResult")
        check(f"home assessment: gives a score and one first step at {width} px", "of 100" in r and "Start here: Movement" in r and await p.evaluate("document.documentElement.scrollWidth<=innerWidth"), r)
        await p.click("#assessmentResult .start-goal"); await until(p, seen, 5); check(f"home assessment: its goal waits at the form at {width} px", "Move every day" in await p.inner_text("#startNote"))
        await p.goto(BASE + "guides"); await p.click("a[href='/signup']"); await until(p, "document.querySelector('#nameInput')&&!document.body.classList.contains('checking')"); await p.wait_for_timeout(600)
        check(f"home: a link to an account on another page opens the form at {width} px", await p.evaluate(seen), str(await p.evaluate("scrollY"))); await p.context.close()
    p = await new_page(browser, errors); await sign_up(p, "rated@example.com"); await p.goto(BASE + "?home"); await until(p, "!document.body.classList.contains('checking')")
    check("home assessment: not for someone who is signed in", not await p.is_visible("#assessment"))
    check("no page errors (home assessment)", not errors, "; ".join(errors))


# address => what has to be in view there
ADDRESSES = {
    "dashboard": "#pgOverall", "progress/achievements": "#progressContent", "progress/year-in-review": "#progressYears",
    "entry": "#entrySlots", "routines": "#focusForm", "goals": "#goalsView", "experiments": "#experimentCard",
    "insights": "#insightsView", "insights/performance": "#insightsView", "insights/energy": "#insightsView", "insights/patterns": "#insightsView", "insights/weekly-review": "#insightsView", "insights/everything": "#insightsView",
    "insights/recommendations": "#dayBefore", "insights/xp": "#xpDetail", "insights/correlations": "#insightRatingDetail", "insights/trends": "#insightTrend", "insights/ratings": "#ratingsView",
    "discipline": "#focusView", "activities": "#catalogueView", "resources": "#resourcesView",
    "settings": "#profileView", "settings/account": "#accountCard", "settings/data": "#dataCard", "settings/connections": "#connectionsView"}

async def test_xp_progress(browser):
    """Insights shows the XP over time, by week and by source. They add up to the XP of the character, and a double click on it opens them."""
    errors = []; p = await new_page(browser, errors, insight_parts=True); await p.goto(BASE + "app.html?demo"); await p.wait_for_timeout(2500)
    close = lambda: p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    seen = "(r=>r.height>0&&r.top>=0&&r.top<innerHeight)(document.querySelector('#xpTitle').getBoundingClientRect())"
    await close(); await p.dblclick("#pgExplorer"); await until(p, "document.querySelector('#xpDetail').classList.contains('card-found')"); await p.wait_for_timeout(300)
    check("xp: a double click on the character opens the graphs", "/app/insights/xp" in p.url and await p.evaluate(seen), p.url)
    digits = lambda text: int(re.sub(r"\D", "", text))
    said = await p.locator(".xp-said").all_inner_texts(); card = await p.inner_text("#summaryCharacter .pg-row b"); level = await p.text_content("#summaryCharacter h2")
    parts = [digits(t) for t in await p.locator(".xp-sources b").all_inner_texts()]
    check("xp: the graph ends at the XP and level of the character", digits(said[0].split(" · ")[1]) == digits(card) and said[0].endswith(level), f"{said} {card} {level}")
    check("xp: the sources add up to all XP", len(parts) >= 2 and sum(parts) == digits(card), f"{parts} {card}")
    week = await p.evaluate("[...document.querySelectorAll('#summaryCharacter .pg-xp-week')].find(n=>n.tagName==='SPAN').textContent")
    check("xp: the last week is the one on the card", digits(week.split("+")[1]) == digits(said[1].split("+")[1]) and await p.locator(".xp-week").count() == 12, f"{week} {said[1]}")
    await p.focus("#xpCards svg"); await p.keyboard.press("ArrowLeft"); check("xp: the arrow keys show earlier days", (await p.locator(".xp-said").first.inner_text()) != said[0])
    sizes = await p.evaluate("""()=>{const day=i=>20000+i,f={days:new Map([...Array(40).keys()].map(i=>[day(i),[50,0,20,0]])),logs:[...Array(40).keys()].map(day),end:day(39),levelFor:(xp,n)=>({level:1+Math.floor(xp/1000),xpLeft:1000-xp%1000,daysLeft:0})};
      const l=lifeXp.timeline(f),w=lifeXp.weeksOf(l);return [l.at(-1).xp,l.at(-1).level,w.length,w.at(-1).xp,lifeXp.forecast(l,f.levelFor)]}""")
    check("xp: worked out by hand", sizes == [2800, 3, 6, 490, {"level": 4, "days": 3}], str(sizes))
    await p.evaluate("scrollTo(0,0)"); await p.dblclick("#summaryCharacter .card-art canvas"); await p.wait_for_timeout(600); check("xp: the character in Insights opens them too", await p.evaluate(seen))
    await p.evaluate("lifeRoutes.go('breakdown')"); await p.wait_for_timeout(400); await p.dblclick("#pgProfile .card-ratings"); await p.wait_for_timeout(400); check("xp: its rating still opens Daily ratings", "/app/insights/ratings" in p.url, p.url)
    await p.evaluate("lifeRoutes.go('/insights/xp')"); await p.set_viewport_size({"width": 360, "height": 800}); await p.wait_for_timeout(400)
    check("phone: the xp graphs fit", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1)
    await p.evaluate("document.body.classList.add('plain')"); check("xp: hidden with the levels", not await p.is_visible("#xpDetail"))
    await p.context.close(); p = await new_page(browser, errors, insight_parts=True); await sign_up(p, "xp@example.com"); await p.evaluate("lifeRoutes.go('/insights/xp')"); await p.wait_for_timeout(1200)
    check("xp: a new account reads how to begin", "first full day" in await p.inner_text("#xpCards"))
    check("no page errors (xp)", not errors, "; ".join(errors)); await p.context.close()

async def test_addresses(browser):
    """Every page, part and period has an address of its own: it can be reloaded, kept, left and found again. Old addresses still work."""
    import subprocess
    written = subprocess.run([sys.executable, str(ROOT / "scripts" / "addresses.py"), "--check"], capture_output=True, text=True)
    check("addresses: the small files that lead to them are up to date", written.returncode == 0, written.stdout[-300:])
    errors = []; p = await new_page(browser, errors, insight_parts=True)
    at = lambda: p.url[len(BASE) - 1:]
    async def is_at(name, wanted):
        for _ in range(60):
            if at() == wanted: break
            await p.wait_for_timeout(50)
        check("addresses: " + name, at() == wanted, f"{at()} instead of {wanted}")
    close = lambda: p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    async def visit(path):
        await p.goto(BASE + path); await p.wait_for_load_state("load"); await until(p, "window.lifeRoutes&&document.title.endsWith('LifeAlpha')&&document.querySelector('#layoutNav [aria-current]')"); await close()

    # a visitor is asked to sign in, and comes back to what was asked for
    await p.goto(BASE + "app/insights/patterns?period=1y"); await p.wait_for_url("**/login?next=*"); await p.wait_for_timeout(500)
    check("addresses: without a sign-in the app stays closed", await p.is_visible("#navOut") and at() == "/login?next=%2Fapp%2Finsights%2Fpatterns%3Fperiod%3D1y", at())
    await p.click("#tabSignup"); await p.fill("#nameInput", "Test User"); await p.fill("#emailInput", "addresses@example.com"); await p.fill("#passwordInput", "pass-12345678"); await p.click("#submitBtn"); await p.wait_for_timeout(3000)
    check("addresses: after signing in the page that was asked for opens", at().startswith("/app/insights/patterns"), at())
    await fill_days(p, "Object.assign(()=>null,{state:t=>({slots:Object.fromEntries([...Array(1100).keys()].map(i=>[t-i,'N'.repeat(16)+'A'.repeat(4)+'C'.repeat(12)+String.fromCharCode(65+i%8).repeat(16)])),goals:[{type:'activity',activityId:'1.04',target:30,direction:'min',schedule:'daily'}]})})")

    titles, wrong = {}, []
    for path, part in ADDRESSES.items():
        await visit("app/" + path)
        try: await until(p, f"document.querySelector('{part}')?.offsetHeight", 8)
        except TimeoutError: wrong.append((path, part))
        if at() != "/app/" + path: wrong.append((path, at()))
        titles[path] = await p.title()
    check("addresses: each one opens its page, also directly", not wrong, str(wrong))
    check("addresses: each one has a title of its own", len(set(titles.values())) == len(titles) and all(t.endswith(" · LifeAlpha") for t in titles.values()), str(titles))

    moved = {"app": "dashboard", "app/": "dashboard", "app.html": "dashboard", "app/progress": "progress/achievements", "app/energy": "insights/energy", "app/profile": "settings", "app/Goals/": "goals", "app/insights/nothing": "insights", "app/nothing": "dashboard",
             "app.html#insights": "insights", "app.html#focus": "discipline", "app.html#profile": "settings", "app.html#ratings": "insights/ratings", "app.html#goalBalance": "dashboard#goalBalance", "app.html?to=//evil.example/x": "dashboard", "app.html?to=https://evil.example/x": "dashboard"}
    wrong = []
    for old, new in moved.items():
        await p.goto(BASE + "privacy"); await visit(old)
        if at() != "/app/" + new: wrong.append((old, at()))
    check("addresses: old and mistyped ones find their page", not wrong, str(wrong))

    # periods, parts, Back and Forward
    await p.goto(BASE + "privacy"); await visit("app/insights"); await until(p, "document.querySelector('#insightPeriods button')")
    await p.get_by_role("button", name="30 days", exact=True).first.click(); await is_at("a period is in the address", "/app/insights?period=30d")
    await p.get_by_role("button", name="QoQ", exact=True).first.click(); await is_at("so is the next one", "/app/insights?period=quarter")
    await p.evaluate("lifeRoutes.go('/insights/patterns')"); await p.wait_for_timeout(200)
    await is_at("a part keeps the period", "/app/insights/patterns?period=quarter")
    await p.reload(); await p.wait_for_timeout(1500); await is_at("reloading stays there", "/app/insights/patterns?period=quarter")
    pressed = "document.querySelector('#insightPeriods [aria-pressed=true]')?.textContent.trim()"
    for step, wanted, button in (("go_back", "/app/insights?period=quarter", "QoQ"), ("go_back", "/app/insights?period=30d", "30 days"), ("go_forward", "/app/insights?period=quarter", "QoQ")):
        await getattr(p, step)(); await p.wait_for_timeout(300); await is_at(f"{step} leads to {wanted}", wanted); check(f"addresses: {step} shows {button}", await p.evaluate(pressed) == button, str(await p.evaluate(pressed)))
    month = (datetime.date.today().replace(day=1) - datetime.timedelta(days=1)).strftime("%Y-%m")
    await visit("app/insights?month=" + month); await until(p, f"document.querySelector('#insightRange').value==='{month}'"); await is_at("a whole month", "/app/insights?month=" + month)
    await visit("app/insights/correlations?period=1y"); await p.wait_for_timeout(800); await is_at("a year of correlations", "/app/insights/correlations?period=1y"); check("addresses: a year of correlations is a year", await p.evaluate(pressed) == "YoY", str(await p.evaluate(pressed)))
    day = (datetime.date.today() - datetime.timedelta(days=3)).isoformat()
    await visit("app/entry?date=" + day); await is_at("one day", "/app/entry?date=" + day); check("addresses: that day is open", await p.input_value("#entryDate") == day)
    await visit("app/progress/year-in-review?year=all"); check("addresses: all years", at() == "/app/progress/year-in-review?year=all" and await p.input_value("#progressYears") == "all", at())
    await visit("app/goals?goal=1.04-min-daily"); await is_at("one goal", "/app/goals?goal=1.04-min-daily"); check("addresses: that goal is open", await p.is_visible("#goalForm"))
    await p.click("#cancelGoal"); await is_at("closing the goal", "/app/goals")

    # links
    await visit("app/dashboard"); await p.evaluate("location.hash='#goals'"); await p.wait_for_timeout(300); check("addresses: an old # typed by hand works", at().startswith("/app/goals"), at())
    link = p.locator("#layoutNav a[data-page='insights']"); check("addresses: a link shows where it leads", await link.get_attribute("href") == "/app/insights")
    await link.click(); await p.wait_for_timeout(300); before = await p.evaluate("history.length"); await link.click(); await p.wait_for_timeout(300); check("addresses: the page that is open adds nothing to Back", await p.evaluate("history.length") == before)
    to = await p.get_attribute("#layoutNav a[data-page='resources']", "href"); await p.locator("#layoutNav a[data-page='resources']").click(modifiers=["Control"]); await p.wait_for_timeout(500)
    other = await p.context.new_page(); await other.goto(BASE + to.lstrip("/")); await other.wait_for_timeout(1500)
    check("addresses: a page opens in a second window, and this one stays", len(p.context.pages) == 3 and other.url == BASE + "app/resources" and await other.is_visible("#resourcesView") and at().startswith("/app/insights"), f"{len(p.context.pages)} {other.url} {at()}")
    for page in p.context.pages[1:]: await page.close()
    await p.goto(BASE + "app.html?demo#goals"); await p.wait_for_timeout(1000); check("addresses: the demo has them too", at() == "/app/goals?demo", at())
    await p.goto(BASE + "demo"); await p.wait_for_url("**/app/dashboard?demo"); await p.reload(); await p.wait_for_timeout(1000); check("addresses: /demo opens the demo, also after reloading", at() == "/app/dashboard?demo" and await p.is_visible("#demoBar"), at())
    check("no page errors (addresses)", not errors, "; ".join(errors)); await p.context.close()

    # the public pages
    errors = []; p = await new_page(browser, errors); wrong = []
    for old, new in {"guide": "guides", "guide.html": "guides", "tools.html": "tools", "Tools/": "tools", "pricing/": "pricing", "signup": "signup", "login": "login", **{n + end: where(n) + end.replace(".html", "") for n in TOOL_PAGES[1:] for end in (".html", "?utm_source=x")}}.items():
        await p.goto(BASE + old); await p.wait_for_timeout(400)
        # the ending .html goes only on the site itself, so here it may stay
        if at().replace(".html", "") != "/" + new: wrong.append((old, at()))
    check("addresses: old public addresses reach the new pages", not wrong, str(wrong))
    await p.goto(BASE + "signup"); await p.wait_for_timeout(500); check("addresses: /signup opens the form", await p.is_visible("#nameInput") and await p.title() == "Create account · LifeAlpha", await p.title())
    await p.goto(BASE + "login?next=https://evil.example/"); await p.wait_for_timeout(300); await p.click("#tabSignup"); await p.fill("#nameInput", "Test User"); await p.fill("#emailInput", "next@example.com"); await p.fill("#passwordInput", "pass-12345678"); await p.click("#submitBtn"); await p.wait_for_url("**/app/dashboard*")
    check("addresses: signing in never leads to another site", p.url.startswith(BASE), p.url)
    gone = await p.goto(BASE + "no-such-page"); check("addresses: an unknown one says so", gone.status == 404 and "not here" in await p.inner_text("main"))
    pages = ["", "features", "pricing", "tools", "templates", "guides", "professionals", "entrepreneurs", "privacy", "terms", "productivity-assessment"] + [where(n) for n in TOOL_PAGES[1:]]; names, wrong = [], []
    for name in pages:
        await p.goto(BASE + name + ("?home" if not name else "")); names.append(await p.title())
        for to in await p.evaluate("[...document.querySelectorAll('a[href],link[rel=canonical]')].map(a=>a.href)"):
            inside = to.split(BASE, 1)[-1] if to.startswith(BASE) else to.split("https://lifealpha.app/", 1)[-1] if to.startswith("https://lifealpha.app/") else None
            if inside is not None and (".html" in inside or file_at(inside)[0] == 404): wrong.append((name, to))
    check("addresses: no link on the public pages is broken or ends in .html", not wrong, str(wrong[:8]))
    check("addresses: every public page has its own title", len(set(names)) == len(names), str(names))
    check("no page errors (public addresses)", not errors, "; ".join(errors)); await p.context.close()


async def test_key_figures(browser):
    """The Dashboard opens with the balance score and eight averages of the last 7 days and one step, and the step fits into the week."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "figures@example.com")
    check("figures: nothing to show without a full day", not (await p.inner_text("[data-part=today]")).strip())
    # Last week 9 h of sleep and 5 h of work a day, this week 8 h and 6 h. What got done and the energy are entered for this week only.
    await fill_days(p, "(i=>{const f=i=>i&&i<40?(i<=7?'N'.repeat(16)+'C'.repeat(12)+'K'.repeat(20):'N'.repeat(18)+'C'.repeat(10)+'K'.repeat(20)):null;f.state=t=>({results:Object.fromEntries([1,2,3,4].map(n=>[t-n,3])),energy:Object.fromEntries([1,2,3].map(n=>[t-n,[4,null]]))});return f})()")
    tile = lambda name: p.locator(".figure", has_text=name).inner_text()
    names = await p.locator(".figure>span").all_inner_texts(); check("figures: eight of them, right below the character", names == ["Daily rating", "What got done", "Work / Creation", "Sleep", "Discipline", "Family time", "Screens + gaming", "Morning energy"] and (await p.evaluate(DASHBOARD))[:2] == ["level", "today"], str(names))
    sleep, done, felt = [" ".join((await tile(n)).split()) for n in ("Sleep", "What got done", "Morning energy")]
    check("figures: sleep of this week, against the week before", "8.0 h" in sleep and "▼ was 9.0" in sleep and "✓ Goal 7.0" in sleep and "7 of 7 days" in sleep and await p.locator(".figure", has_text="Sleep").locator("u").count() == 7, sleep)
    check("figures: what is entered counts, without a week to compare with", "75%" in done and "4.0 of 5" in felt and "was" not in done + felt, f"{done} | {felt}")
    check("figures: discipline that nobody entered says where to", "Daily input" in await tile("Discipline") or "0" in await tile("Discipline"), await tile("Discipline"))
    await go_to(p, "#insights"); score = await p.inner_text("#balanceScore .balance-number strong"); await go_to(p, "#breakdown")
    check("figures: the balance score is the one of Insights", score in await p.inner_text(".today-score"), score)
    check("figures: one step for today", await p.locator(".today-step strong").count() == 1 and await p.locator(".today-step p").count() == 0)
    # The plan by hand.
    plans = await p.evaluate("""()=>{const goals={sleep:56,workCreation:40,learning:7,reading:3.5,sport:7,family:14,screen:21},facts=(own,goal=goals)=>({goal:k=>goal[k]??null,date:d=>new Date(d*864e5),rows:()=>Array.from({length:30},(_,i)=>({day:20000+i,rating:100,sleep:8,work:6,learning:1,reading:.5,sport:1,family:2,screens:2.5,productive:8.5,...own}))});
      const m=(own,first,goal)=>lifePlan.make(facts(own,goal),20029,first),short=p=>[p.steps.map(s=>s.topic),p.more,p.screens,p.other];
      return {all:short(m({})),sleep:short(m({sleep:6,work:4,sport:0})),chosen:m({sleep:6,sport:0},'sport').steps[0].topic,over:short(m({screens:6})),small:short(m({work:5.65})),none:short(m({sleep:6,work:3,sport:0,family:0,screens:0,productive:20})),few:lifePlan.make({...facts({}),rows:()=>[]},20029)}}""")
    check("plan: nothing to do when every goal is reached", plans["all"] == [[], 0, 0, 0], str(plans["all"]))
    check("plan: sleep comes first, and the time comes from screens", plans["sleep"][0][0] == "sleep" and len(plans["sleep"][0]) == 3 and plans["sleep"][1:] == [10.5, 7, 3.5], str(plans["sleep"]))
    check("plan: the goal of the weekly review leads", plans["chosen"] == "sport", str(plans["chosen"]))
    check("plan: screens over their limit are a step, a few minutes are none", plans["over"][0] == ["screens"] and plans["small"][0] == [], str(plans))
    check("plan: only what fits into the week, and never without days", len(plans["none"][0]) == 1 and plans["few"] is None, str(plans["none"]))
    # A full week: the step names what has to give way, and every choice adds up to 168 hours.
    weeks = await p.evaluate("""()=>{const A=[['1.03','Work',1],['1.06','Creation',1],['3.01','Sleep',-1],['2.01','Family',1],['2.04','Gaming',-1],['2.05','Screen activity',-1],['2.06','Socialising',-1],['4.01','Meals',0],['4.02','Errands',0]].map(([id,name,p])=>({id,name,p}));
      const make=(h,goal={workCreation:56})=>{const sum=Object.values(h).reduce((a,b)=>a+b,0);if(Math.abs(sum-24)>1e-9)throw new Error('a day of '+sum);const plan=lifePlan.make({activities:A,points:a=>a.p,goal:k=>goal[k]??null,date:d=>new Date(d*864e5),rows:()=>Array.from({length:30},(_,i)=>({day:20000+i,rating:100,h,sleep:h['3.01'],work:h['1.03'],learning:0,reading:0,sport:0,family:h['2.01'],screens:(h['2.04']??0)+(h['2.05']??0),productive:h['1.03']+h['2.01']}))},20029),g=plan.give;
        return {more:g?.more,need:g?.need,stuck:g?.stuck,names:g?.options.map(o=>o.parts.map(p=>p.name).join('+')),sums:g?.options.map(o=>+(g.used+g.more-o.parts.reduce((s,p)=>s+p.now-p.after,0)).toFixed(6)),low:g?.options.flatMap(o=>o.parts.map(p=>p.after))}};
      return {usual:make({'1.03':6,'3.01':8,'2.01':2,'2.05':2,'2.04':1,'2.06':3,'4.01':2}),split:make({'1.03':7.4,'3.01':9,'2.01':3,'2.05':.3,'2.04':.3,'4.01':4}),less:make({'1.03':6.8,'3.01':9,'2.01':4,'2.04':.2,'4.01':4}),stuck:make({'1.03':7,'3.01':9,'2.01':4,'4.01':4}),reached:make({'1.03':8,'3.01':8,'2.01':4,'4.01':4}).more??null}}""")
    check("full week: names what could give way, screens and the largest first, and the week stays at 168 h", weeks["usual"]["names"] == ["Socialising", "Screen activity", "Gaming"] and weeks["usual"]["sums"] == [168] * 3 and weeks["usual"]["more"] == 3.5, str(weeks["usual"]))
    check("full week: several small ones together, or a smaller step", weeks["split"]["names"] == ["Gaming+Screen activity"] and weeks["split"]["sums"] == [168] and weeks["less"]["more"] == 1 and weeks["less"]["sums"] == [168] and min(weeks["split"]["low"] + weeks["less"]["low"]) >= 0, str(weeks))
    check("full week: never productive time, sleep, family or meals", weeks["stuck"]["stuck"] and weeks["stuck"]["names"] == [] and weeks["reached"] is None and not {n for w in ("usual", "split", "less") for o in weeks[w]["names"] for n in o.split("+")} & {"Work", "Sleep", "Family", "Meals"}, str(weeks))
    await fill_days(p, "i=>i&&i<40?'N'.repeat(16)+'C'.repeat(6)+'K'.repeat(20)+'J'.repeat(6):null"); room = await p.inner_text("#todayRoom")
    check("full week: the Dashboard shows it as a picture with few words, and nothing is chosen for the person", "What may give way?" in room and "168 h +" in room and len(room.split()) < 50 and await p.locator("#todayRoom p").count() == 0 and await p.locator("#todayRoom [aria-pressed=true]").count() == 0, room)
    bars = await p.evaluate("[...document.querySelectorAll('.room-row')].map(r=>{const [now,after]=r.children[1].textContent.match(/[\\d.]+/g).map(Number),i=r.querySelector('i'),u=r.querySelector('u');return Math.abs(u.getBoundingClientRect().width/i.getBoundingClientRect().width-after/now)})")
    check("full week: each bar shows what stays and what goes", len(bars) > 0 and max(bars) < .03, str(bars))
    await p.click(".today-step>.btn"); await until(p, "document.querySelector('#stepDetail')?.offsetHeight", 8); words = await p.inner_text("#stepDetail")
    check("full week: Insights explains it", "Your 168 hours are full" in words and "rating points" in words and "never offered" in words, words)
    await p.click("#stepDetail .btn"); await until(p, "document.querySelector('#todayRoom')?.offsetHeight", 8)
    await p.click("#todayRoom button >> nth=0"); room = await p.inner_text("#todayRoom"); check("full week: the choice shows what it becomes", "✓ 168 h" in room and "→" in room and await p.locator("#todayRoom [aria-pressed=true]").count() == 1, room)
    await until(p, "ledgerCloud.status().startsWith('Saved')", 8); await p.reload(); await until(p, "document.querySelector('#todayRoom')"); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); check("full week: the choice is kept, and can be taken back", await p.locator("#todayRoom [aria-pressed=true]").count() == 1)
    await go_to(p, "#insights"); words = await p.evaluate("document.querySelector('#stepDetail').textContent"); check("full week: Insights knows the choice", "stays at 168 h" in words and "Change the choice" in words, words); await go_to(p, "#breakdown")
    await p.click("#todayRoom [aria-pressed=true]"); check("full week: taken back", await p.locator("#todayRoom [aria-pressed=true]").count() == 0)
    for width in (390, 1300):
        await p.set_viewport_size({"width": width, "height": 844}); await p.wait_for_timeout(200)
        check(f"figures: fit at {width} px", await p.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1 and await p.evaluate("[...document.querySelectorAll('.figure')].every(n=>n.scrollWidth<=n.clientWidth+1)"))
    check("no page errors (figures)", not errors, "; ".join(errors))
async def test_small_card(browser):
    """The character card is small on the Dashboard and in Insights, full in Achievements and Year in review, and the choice is kept."""
    errors = []; p = await new_page(browser, errors); await sign_up(p, "card@example.com"); await fill_days(p, "i=>i&&i<30?'N'.repeat(16)+'C'.repeat(16)+'K'.repeat(16):null")
    tall = lambda where: p.evaluate("s=>document.querySelector(s).offsetHeight", where)
    small = await tall("#pgProfile"); numbers = await p.inner_text("#pgOverall")
    check("small card: the character, rank, score and level in one row", small < 190 and await tall("#pgExplorer") > 70 and all(t in numbers.upper() for t in ("90-DAY SCORE", "LEVEL")), f"{small} {numbers}")
    await go_to(p, "#insights"); check("small card: the same in Insights", await tall("#summaryCharacter .pg-hero") < 190)
    above = "(()=>{const c=document.querySelector('#summaryCharacter').getBoundingClientRect(),n=document.querySelector('#insightParts').getBoundingClientRect();return c.height>50&&c.bottom<=n.top+1})()"; parts = []
    for part in await p.locator("#insightParts button").evaluate_all("l=>l.map(b=>b.dataset.part)"): await p.click(f"#insightParts [data-part={part}]"); parts.append(await p.evaluate(above))
    check("character: on top in every part of Insights", parts and all(parts), str(parts))
    await go_to(p, "#breakdown"); await p.click("#progressTabs [data-tab=achievements]"); check("small card: Achievements has the full one", await tall("#pgProfile") > 300 and await p.locator("#dashboardView .pg-size").count() == 0)
    await p.click("#progressTabs [data-tab=year]"); check("small card: Year in review too", await tall("#pgProfile") > 300); await p.click("#progressTabs [data-tab=overview]")
    await p.click(".pg-size"); large = await tall("#pgProfile"); await p.wait_for_timeout(2900); await p.reload(); await p.wait_for_timeout(1500); await p.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    check("small card: large again with one press, also on the next visit", large > 300 and await tall("#pgProfile") > 300 and "Show small" in await p.inner_text(".pg-size"))
    await go_to(p, "#insights"); await p.click("#summaryCharacter .pg-size"); await go_to(p, "#breakdown"); check("small card: one choice for both pages", await tall("#pgProfile") < 190)
    bad = []
    for language in ("en", "sl", "de", "es", "fr"):
        await p.evaluate("l=>lifeLanguage.choose(l)", language); await p.wait_for_timeout(300)
        for width in (320, 390, 700, 820, 1300):
            await p.set_viewport_size({"width": width, "height": 860}); await p.wait_for_timeout(80)
            if not await p.evaluate("""(()=>{const all=s=>[...document.querySelectorAll('#pgProfile '+s)],text=n=>{const t=document.createRange();t.selectNodeContents(n);return t.getBoundingClientRect()},c=all('.trading-card')[0].getBoundingClientRect(),parts=all('.card-main>*').map(n=>[...n.querySelectorAll('small:not(.pg-rank-note),strong,b,svg')].map(text));
              return document.documentElement.scrollWidth<=innerWidth&&parts.flat().every(b=>b.left>=c.left+8&&b.right<=c.right-8&&b.bottom<=c.bottom-8)&&parts.slice(1).every((p,i)=>Math.min(...p.map(b=>b.left))>=Math.max(...parts[i].map(b=>b.right))-1)})()"""): bad.append(f"{language} {width}")
    check("small card: every word has its place on every screen in every language", not bad, str(bad))
    check("no page errors (small card)", not errors, "; ".join(errors))

async def test_release_report(browser):
    """A release counts as tested only when every group ran once, checked something and passed, and no job was skipped."""
    sys.path[:0] = [str(ROOT / "tests"), str(ROOT / "scripts")]; import release_report, release_check
    groups = list(all_groups()); good = lambda: [{n: {"checks": 2, "failed": False, "repeated": False} for n in groups[i::4]} for i in range(4)]; jobs = ["success"] * 4
    check("release: complete and passed is ready", release_report.judge(groups, good(), jobs) == [], str(release_report.judge(groups, good(), jobs)))
    first = groups[0]; missing, twice, empty, failed = good(), good(), good(), good()
    del missing[0][first]; twice[1][first] = twice[0][first]; empty[0][first]["checks"] = 0; failed[0][first]["failed"] = True
    for name, parts, results in (("a group that did not run", missing, jobs), ("a group that ran twice", twice, jobs), ("a group without checks", empty, jobs), ("a failed group", failed, jobs), ("a part without an answer", good()[1:], jobs), ("a skipped job", good(), ["success", "success", "success", "skipped"]), ("a missing job", good(), ["success"])):
        check(f"release: {name} stops it", release_report.judge(groups, parts, results))
    check("release: a critical group that was removed stops it", release_report.judge([n for n in groups if n != "restore"], good(), jobs))
    run = lambda name, end, at: {"name": name, "conclusion": end, "started_at": at}
    check("release: only the newest answer of a job counts, and it has to be there", release_check.problems([run("End-to-end tests", "failure", "1"), run("End-to-end tests", "success", "2")]) == [] and release_check.problems([]) and release_check.problems([run("End-to-end tests", "success", "1"), run("Access rules", "skipped", "1")]))
async def test_access_check(browser):
    """Admin asks the database whether it follows the rules, touches nobody's data, and says what to do when they are older."""
    errors = []; p = await new_page(browser, errors, permissions=["clipboard-read", "clipboard-write"]); await p.goto(BASE); await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await until(p, "window.ledgerCloud")
    uid = await p.evaluate("ledgerCloud.uid"); await p.goto(BASE + "admin#access"); await until(p, "document.querySelector('#accessTab').offsetHeight"); await p.click("#accessCheck"); await until(p, "document.querySelectorAll('#accessRows .use-row').length===7")
    check("access: the current rules pass", "All 7" in await p.inner_text("#accessNote") and not await p.is_visible("#accessCopy"), await p.inner_text("#accessTab"))
    tried = await p.evaluate("__accessTried"); check("access: only the own account and one that does not exist are tried", all(t.split(" ")[1].split("/")[0] in (uid, "access-check-nobody") for t in tried), str(tried))
    await p.evaluate("localStorage.setItem('fake:oldRules','1')"); await p.click("#accessCheck"); await p.wait_for_selector("#accessCopy", state="visible"); tried = await p.evaluate("__accessTried")
    check("access: older rules are noticed, and what they let through is removed", "2 of 7" in await p.inner_text("#accessNote") and f"delete {uid}/private/access-check" in tried and f"update {uid}" in tried, await p.inner_text("#accessNote") + str(tried))
    await p.click("#accessCopy"); await until(p, "document.querySelector('#accessFeedback').textContent"); check("access: the rules are copied", await p.evaluate("navigator.clipboard.readText()") == (ROOT / "firestore.rules").read_text(encoding="utf-8"), await p.inner_text("#accessFeedback"))
    await p.set_viewport_size({"width": 360, "height": 740}); check("phone: the access check fits", await p.evaluate("document.documentElement.scrollWidth<=innerWidth")); check("no page errors (access)", not errors, "; ".join(errors))
async def test_nothing_lost(browser):
    """Every way in which saving can be interrupted, with two devices and two windows: no entry disappears without a question."""
    errors = []; p = await by_year(browser, errors); await sign_up(p, "lost@example.com")
    p.context.set_default_timeout(8000); uid = await p.evaluate("ledgerCloud.uid"); day = await p.evaluate("Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5)-1")
    # Another window of the same browser, or with its own storage for the app: another device.
    async def window(device=False):
        q = await p.context.new_page(); q.on("pageerror", lambda e: errors.append(str(e)[:200])); q.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        if device: await q.add_init_script("""(()=>{const L=Storage.prototype,[get,set,del]=[L.getItem,L.setItem,L.removeItem],mine=k=>k.startsWith('time-ledger')?'device2:'+k:k;
          L.getItem=function(k){return get.call(this,mine(k))};L.setItem=function(k,v){return set.call(this,mine(k),v)};L.removeItem=function(k){return del.call(this,mine(k))}})()""")
        await open_app(q); return q
    async def open_app(q):
        await q.goto(BASE + "app/entry"); await until(q, "window.renderAnswers&&document.querySelector('.slot[data-slot=\"4\"]')", 8); await q.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); await q.click("#entryPrev")
    async def log(q, slot, name):
        await q.bring_to_front(); await q.click(f".slot[data-slot='{slot}']"); await q.fill("#activitySearch", name); await q.click("#activityOptions button")
    # The stand-in keeps the account in localStorage, which reaches the other windows a moment later (Firestore answers all with the same state). So wait until they see it.
    async def sent(page):
        await page.evaluate("ledgerCloud.flush()"); db = await page.evaluate("localStorage.getItem('fake:db')")
        for other in p.context.pages:
            for _ in range(100):
                if await other.evaluate("localStorage.getItem('fake:db')") == db: break
                await other.wait_for_timeout(20)
    async def held(): return (await p.evaluate(HELD))
    async def at(*slots): text = (await held())["slots"].get(str(day), "-" * 48); return "".join(text[i] for i in slots)
    OFF = "['loadLedger','saveLedger'].forEach(k=>{const b=window.__ledgerFakeBackend;b['good_'+k]??=b[k];b[k]=async()=>{throw Object.assign(new Error('x'),{code:'unavailable'})}})"
    ON = "['loadLedger','saveLedger'].forEach(k=>{const b=window.__ledgerFakeBackend;b[k]=b['good_'+k]})"
    await open_app(p); q = await window(device=True)
    # Two devices save at the same moment.
    for page, slow in ((p, 300), (q, 700)): await page.evaluate("n=>{window.__slowSave=n}", slow)
    await log(p, 4, "Work"); await log(q, 8, "Sport"); await asyncio.gather(p.evaluate("ledgerCloud.flush()"), q.evaluate("ledgerCloud.flush()")); await sent(q)
    check("nothing lost: two devices save at the same moment", await at(4, 8) == "CD", await at(4, 8))
    for page in (p, q): await page.evaluate("window.__slowSave=0")
    await log(p, 5, "Work"); await sent(p); check("nothing lost: the next save takes nothing away", await at(4, 5, 8) == "CCD", await at(4, 5, 8))
    # The save arrives, its answer does not. Then the same half hour changes again: no question about one's own entry.
    await p.evaluate("(()=>{const b=window.__ledgerFakeBackend;b.good=b.saveLedger;b.saveLedger=async function(...a){await b.good.apply(b,a);throw Object.assign(new Error('x'),{code:'unavailable'})}})()")
    await log(p, 10, "Work"); await sent(p); check("nothing lost: an answer that is missing counts as not saved", await p.is_visible("#saveBar") and await at(10) == "C", await at(10))
    await p.evaluate("window.__ledgerFakeBackend.saveLedger=window.__ledgerFakeBackend.good;0"); await log(p, 10, "Family"); await sent(p)
    check("nothing lost: changed again after it, without a question", await at(10) == "G" and "conflicts" not in await held() and not await p.is_visible("#conflictBar"), await at(10))
    # Two windows of one browser without a connection, both closed. What each had is back, and it says so.
    w = await window()
    for page in (p, w): await page.evaluate(OFF)
    await log(p, 20, "Work"); await log(w, 21, "Sport"); await log(p, 22, "Reading"); check("nothing lost: offline, the account has nothing yet", await at(20, 21, 22) == "---", await at(20, 21, 22))
    await p.evaluate("for(const k of Object.keys(localStorage))if(k.startsWith('time-ledger-unsent')&&k.endsWith(':state')){const s=JSON.parse(localStorage[k]);s.savedAt-=60000;localStorage[k]=JSON.stringify(s)}")
    await log(q, 23, "Music"); await sent(q); await w.close(); await open_app(p)
    check("nothing lost: an earlier visit that was not sent is named", await p.is_visible("#recoveredBar")); await sent(p)
    check("nothing lost: both windows and the other device are in the account", await at(20, 21, 22, 23) == "CDEM", await at(20, 21, 22, 23))
    check("nothing lost: nothing waits any more", await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-unsent')).length") == 0)
    # A clock that is an hour slow does not make the own entry older than the account.
    await p.evaluate(OFF); await log(p, 30, "Work"); await p.evaluate("for(const k of Object.keys(localStorage))if(/^time-ledger-(unsent|state)/.test(k)&&localStorage[k][0]==='{'){const s=JSON.parse(localStorage[k]);if(s.savedAt){s.savedAt-=3.6e6;localStorage[k]=JSON.stringify(s)}}")
    await open_app(p); await sent(p); check("nothing lost: a clock that is slow", await at(30) == "C", await at(30))
    # A browser that cannot keep anything says so at once.
    await p.evaluate(OFF + ";window.goodSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith('time-ledger'))throw new Error('full');return goodSet.call(this,k,v)};0"); await log(p, 31, "Work"); await sent(p)
    check("nothing lost: says when this browser cannot keep it", "Leave this page open" in await p.inner_text("#saveText"), await p.inner_text("#saveText"))
    await p.evaluate("Storage.prototype.setItem=goodSet;" + ON); await p.click("#saveAgain"); await until(p, "document.querySelector('#saveBar').hidden"); check("nothing lost: and sends it when it can", await at(31) == "C", await at(31))
    # The same half hour and the same kind of day on both: compare, take, undo, and take all others.
    await q.evaluate("location.reload()"); await q.wait_for_timeout(300); await open_app(q)
    for page, name, kind in ((p, "Work", "sick"), (q, "Sport", "travel")):
        await log(page, 40, name); await page.select_option("#dayType", kind); await sent(page)
    await q.click("#showOther"); await until(q, "window.ledgerCloud&&!document.querySelector('#conflictBar').hidden"); await q.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    now = lambda: q.evaluate("([d,k])=>{const s=JSON.parse(localStorage.getItem(k));return [s.slots[d][40],s.dayTypes[d],s.conflicts?.length??0]}", [str(day), "time-ledger-state-v2:" + uid])
    await q.click("#conflictOpen"); text = await q.inner_text("#conflictList"); check("nothing lost: both answers are there to compare", all(t in text for t in ("Work", "Sport", "Sick", "Travel", "Kind of day")), text)
    await q.click("#conflictOthers"); check("nothing lost: all others are taken", await now() == ["C", "sick", 0] and "All answered" in await q.inner_text("#conflictLead"), str(await now()))
    await q.click("#conflictUndo"); check("nothing lost: undo brings the answers and the questions back", await now() == ["D", "travel", 2] and await q.locator("#conflictList li").count() == 2, str(await now()))
    await q.locator("#conflictList li", has_text="Sport").locator(".btn:not(.primary)").click(); check("nothing lost: one answer at a time", await now() == ["C", "travel", 1], str(await now())); await q.click("#conflictAll"); await q.click("#conflictLater")
    await sent(q); state = await held(); check("nothing lost: the choice is in the account", state["slots"][str(day)][40] == "C" and state["dayTypes"] == {str(day): "travel"} and "conflicts" not in state, str(state.get("dayTypes")))
    # Two that wait for the same running save: both return only when the newest change is in the account, or a reload could come too early.
    waited = await p.evaluate("""async()=>{const key='time-ledger-state-v2:'+ledgerCloud.uid,put=n=>{const s=JSON.parse(localStorage.getItem(key));s.results={5:n};s.savedAt=Date.now();return ()=>JSON.stringify(s)};window.__slowSave=200;
      ledgerCloud.queue(put(1));ledgerCloud.flush();ledgerCloud.queue(put(2));ledgerCloud.flush();await ledgerCloud.flush();window.__slowSave=0;return ledgerCloud.status()}""")
    check("nothing lost: everyone who waits for a save waits for the newest one", waited.startswith("Saved"), waited)
    # 120 made-up stories: two devices log, save, lose the connection or the answer, close and come back. Each entry has its own half hour.
    lost = await p.evaluate("""async()=>{const {savedByYear}=await import('/by-year.js');let seed=11;const rnd=n=>(seed=(seed*1103515245+12345)%2147483648)%n,o={activities:[...'ABCDEFGH'].map((c,i)=>({code:'1.0'+(i+1)})),slots:{}};let lost=0,entries=0;
      for(let story=0;story<120;story++){let raw=null;const server=savedByYear({loadLedger:async()=>structuredClone(raw),saveLedger:async(_,d)=>{raw={...raw,...structuredClone(d),years:{...raw?.years,...d.years}}},
          async changeLedger(_,f){for(;;){const seen=JSON.stringify(raw),d=f(structuredClone(raw));await null;if(rnd(3)===0)await null;if(JSON.stringify(raw)!==seen)continue;if(d)await this.saveLedger(0,d);return}}});
        const blank=JSON.stringify({slots:{},savedAt:1});await server.saveLedger('u',{state:blank});const want={},free=Array.from({length:48},(_,i)=>i).sort(()=>rnd(3)-1);
        const device=()=>({common:blank,mine:blank,sent:null}),all=[device(),device()],text=s=>JSON.stringify(s);
        const save=async(d,answer)=>{let state,sending=d.mine;await server.changeLedger('u',r=>{const theirs=r.state;if(d.sent?.state===theirs)d.common=d.sent.mine;if(theirs===d.common&&mergeLedgers.sameContent(sending,d.common)){state=null;return null}
            state=theirs===d.common?sending:text({...mergeLedgers.merge(JSON.parse(d.common),JSON.parse(sending),JSON.parse(theirs),o),savedAt:rnd(1e9)});d.sent={state,mine:sending};return {state}});if(answer){d.sent=null;if(state!==null)d.common=sending}};
        for(let step=0;step<14;step++){const d=all[rnd(2)],what=rnd(5);
          if(what<3&&free.length){const slot=free.pop(),s=JSON.parse(d.mine),letter='BCDEFGH'[rnd(7)],row=[...(s.slots[9]??'-'.repeat(48))];row[slot]=letter;s.slots[9]=row.join('');s.savedAt=rnd(1e9);d.mine=text(s);want[slot]=letter;entries++}
          else if(what===3)await save(d,rnd(2));else await Promise.all(all.map(x=>save(x,true)))}
        await save(all[0],true);await save(all[1],true);const end=JSON.parse((await server.loadLedger('u')).state).slots[9]??'';for(const [slot,letter] of Object.entries(want))if(end[slot]!==letter)lost++}
      return {lost,entries}}""")
    check("nothing lost: 120 stories of two devices lose no entry", lost["lost"] == 0 and lost["entries"] > 500, str(lost))
    check("no page errors (nothing lost)", not errors, "; ".join(errors))

def all_groups():
    """Every group that is written, by name without test_. A new one runs by itself: there is no list to keep."""
    return {name[5:]: test for name, test in globals().items() if name.startswith("test_")}

async def one_group(browser, name):
    """Runs one group and returns its checks. A group that hangs stops after eight minutes."""
    results.clear()
    try:
        await asyncio.wait_for(all_groups()[name](browser), 480)
    except Exception as e:
        check(name + " ran to the end", False, repr(e)[:300])
    for context in browser.contexts:
        try: await context.close()
        except Exception: pass
    return [list(r) for r in results]

async def worker():
    """One browser of the run: reads the name of a group, runs it, answers with one line."""
    sample_files(); loop = asyncio.get_running_loop()
    async with async_playwright() as pw:
        kwargs = {"args": ["--no-sandbox"]}
        if os.environ.get("CHROME_PATH"): kwargs["executable_path"] = os.environ["CHROME_PATH"]
        browser = await pw.chromium.launch(**kwargs)
        while name := (await loop.run_in_executor(None, sys.stdin.readline)).strip():
            if not browser.is_connected(): browser = await pw.chromium.launch(**kwargs)
            answer = await one_group(browser, name)
            sys.__stdout__.write(json.dumps(answer) + "\n"); sys.__stdout__.flush()
        await browser.close()

if __name__ == "__main__":
    if sys.argv[1:] == ["--worker"]:
        sys.stdout = sys.stderr   # the answers have the output for themselves
        asyncio.run(worker())
    else:
        import runner
        sys.exit(runner.main(all_groups()))
