"""LifeAlpha end-to-end tests.

Runs the real pages (index.html, app.html, admin.html) in Chromium against an
in-browser stand-in for Firebase (tests/fake_backend.js) that enforces the same
access rules as firestore.rules. All data is generated sample data.

Run:  python tests/run_tests.py          (exit code 0 = all passed)
      python tests/run_tests.py progress  (only the tests whose name contains a word)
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

results = []
def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail and not ok else ""))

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
async def serve(route):
    path = route.request.url.split(BASE, 1)[1].split("?")[0].split("#")[0] or "index.html"
    f = ROOT / path
    if not f.is_file():
        return await route.fulfill(status=404, body="not found")
    await route.fulfill(status=200, body=f.read_bytes(), content_type=mimetypes.guess_type(str(f))[0] or "text/plain")

async def new_page(browser, errors, rank_popup=False):
    ctx = await browser.new_context(viewport={"width": 1300, "height": 860}, accept_downloads=True)
    await ctx.add_init_script(f"window.__TEST_ADMIN__={json.dumps(ADMIN)};" + FAKE)
    await ctx.route(BASE + "**", serve)
    page = await ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    if not rank_popup:   # imported samples come with a first rank: close its message wherever it is in the way
        await page.add_locator_handler(page.locator("#rankChange[open]"), lambda: page.click("#rankChange button"))
    return page

async def sign_up(p, email, password="pass-12345678", name="Test User"):
    await p.goto(BASE); await p.wait_for_timeout(400)
    await p.click("#tabSignup"); await p.fill("#nameInput", name); await p.fill("#emailInput", email)
    await p.fill("#passwordInput", password); await p.click("#submitBtn"); await p.wait_for_timeout(2500)

async def profile_days(p):
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(400)
    return await p.inner_text("#profileDays")

# ---------- tests ----------
async def test_accounts(browser):
    errors = []; p = await new_page(browser, errors)
    await p.goto(BASE); await p.wait_for_timeout(500)
    check("homepage shows sign-in for visitors", await p.is_visible("#navOut"))
    check("creator line links to akorsic.com on the homepage", await p.evaluate("!!document.querySelector('footer a[href=\"https://akorsic.com\"]')"))
    check("homepage slot grid has 7 rows x 48 slots", await p.evaluate("document.querySelectorAll('#demoDays svg').length===7 && [...document.querySelectorAll('#demoDays svg')].every(s=>s.querySelectorAll('rect').length===48)"))
    await p.goto(BASE + "app.html"); await p.wait_for_timeout(800)
    check("dashboard redirects visitors to the homepage", not p.url.endswith("app.html"), p.url)

    await p.goto(BASE); await p.click("#tabSignup"); await p.fill("#emailInput", "alice@example.com")
    await p.fill("#passwordInput", "short"); await p.click("#submitBtn"); await p.wait_for_timeout(200)
    check("sign-up rejects short passwords", "8 characters" in await p.inner_text("#authMsg"))
    await sign_up(p, "alice@example.com", "alice-pass-123", "Alice Example")
    check("sign-up opens the dashboard", p.url.endswith("app.html") and await p.is_visible(".layout"), p.url)
    check("new account starts empty", (await profile_days(p)) == "0")
    check("creator line on the dashboard", await p.evaluate("!!document.querySelector('.app-credit a[href=\"https://akorsic.com\"]')"))
    check("new user is not admin", await p.inner_text("#profileRole") == "User" and not await p.is_visible("#adminLink"))
    alice = await p.evaluate("window.ledgerCloud.uid")
    await p.evaluate("window.ledgerCloud.queue(()=>JSON.stringify({savedAt:Date.now(),slots:{},note:'alice-edit'}))"); await p.wait_for_timeout(3500)
    check("changes save to the account", (await p.inner_text("#sidebarSync")).startswith("Saved"))
    await p.goto(BASE + "admin.html"); await p.wait_for_timeout(800)
    check("non-admin cannot use the admin page", "only for admins" in await p.inner_text("#state"))
    check("non-admin cannot see the requirements", not await p.is_visible("#requirementsForm") and not await p.is_visible("#tabs"))
    check("creator line on the admin page", await p.evaluate("!!document.querySelector('.credit a[href=\"https://akorsic.com\"]')"))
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
    await p.goto(BASE + "admin.html"); await p.wait_for_timeout(1200)
    check("admin page lists both accounts", await p.inner_text("#tUsers") == "2")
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
    check("report shows 3 OKRs and a 4-part matrix", await p.evaluate("document.querySelectorAll('#execOkrs .exec-okr').length===3&&document.querySelectorAll('#execMatrix .exec-cell').length===4"))
    check("report has a headline and actions", len(await p.inner_text("#execHeadline")) > 20 and await p.evaluate("document.querySelectorAll('#execRecs li').length>=1"))
    await p.click("#reportDetail summary"); await p.wait_for_timeout(800)
    check("detailed analysis opens", await p.evaluate("document.getElementById('reportDetail').open"))
    # stays signed in: the homepage sends a signed-in visitor straight to the ledger
    await p.goto(BASE); await p.wait_for_timeout(1500)
    check("signed-in visitor goes straight to the ledger", p.url.endswith("app.html"), p.url)
    await p.goto(BASE + "?home"); await p.wait_for_timeout(800)
    check("?home still shows the homepage when signed in", await p.is_visible("#navIn"))
    # phone layout
    await p.set_viewport_size({"width": 390, "height": 844}); await p.goto(BASE + "app.html"); await p.wait_for_timeout(1500)
    for view in ["breakdown", "insights", "ratings", "focus", "goals", "entry", "profile"]:
        await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(500)
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"phone: {view} fits the screen", wide <= 1, f"{wide}px too wide")
    overlap = await p.evaluate("""(()=>{const r=[...document.querySelectorAll('#layoutNav a')].map(a=>a.getBoundingClientRect());return r.some((a,i)=>i&&a.left<r[i-1].right-1&&Math.abs(a.top-r[i-1].top)<5)})()""")
    check("phone: menu tabs do not overlap", not overlap)
    check("no page errors (plain import)", not errors, "; ".join(errors))

DASHBOARD = "[...document.querySelectorAll('#dashboardSections>*')].filter(n=>n.offsetParent).map(n=>n.id)"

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
    # Year in review: the average of the year's last quarter, or of an earlier one when that has too few days.
    yearly = """([year,months])=>{const m=new Map();for(const [month,days,score] of months)for(let d=0;d<days;d++)m.set(Date.UTC(year,month,1)/864e5+d,{logged:48,score});const r=lifeRanks.measureYear(m,Date.UTC(year,11,31)/864e5,lifeRanks.defaults);return [r.quarter,r.rank,r.average===null?null:Math.round(r.average)]}"""
    years = [await p.evaluate(yearly, [2025, m]) for m in ([[0, 31, 160], [8, 30, 160], [9, 31, 80], [11, 31, 100]], [[6, 20, 160], [9, 13, 20]], [[3, 13, 100]])]
    check("ranks: a year has the rank of its last quarter", years == [["Q4 2025", 14, 90], ["Q3 2025", 24, 160], [None, 0, None]], str(years))
    check("ranks: equal steps of a bell curve", await p.evaluate("(s=>{const w=s.slice(2).map((v,i)=>v-s[i+1]);return s[0]===0&&Math.max(...w)-Math.min(...w)<1e-9&&Math.abs((s[1]+s[23])/2-80)<1e-9})(lifeRanks.starts(lifeRanks.defaults))"))
    try:
        await p.evaluate("window.__ledgerFakeBackend.saveRankCurve({middle:50,spread:10})"); check("ranks: users cannot change the curve", False)
    except Exception as e:
        check("ranks: users cannot change the curve", "permission-denied" in str(e))
    await p.evaluate("window.ledgerCloud.logout()"); await p.wait_for_timeout(1200)
    await p.goto(BASE); await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await p.wait_for_timeout(2500)
    await p.evaluate("location.hash='#profile'"); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300); await p.click("#progressLatest"); await p.wait_for_timeout(300)
    rank = await p.get_attribute("#pgProfile .pg-rank", "title")
    names = await p.evaluate("lifeRanks.ranks.map(r=>r.name)")
    check("ranks: the badge is next to the character", rank in names and await p.is_visible("#pgProfile .pg-rank svg"), str(rank))
    await p.click("#pgProfile .pg-rank")
    check("ranks: a click shows all badges and marks the current one", await p.locator(".pg-ranks svg").count() == 24 and await p.get_attribute(".pg-ranks .current", "title") == rank)
    await p.click("#closeProgressDialog"); await p.click("#progressTabs [data-tab=year]"); await p.wait_for_timeout(200); await p.click("#pgProfile .pg-rank")
    status = await p.inner_text("#progressMessage p")
    check("ranks: Year in review names the quarter", re.match(r"Average rating of Q[1-4] 20\d\d", status) is not None, status)
    await p.click("#closeProgressDialog"); await p.reload(); await p.wait_for_timeout(2500)   # opening the app reports the rank
    await p.goto(BASE + "admin.html#ranks"); await p.wait_for_timeout(1000)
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
    await p.goto(BASE + "app.html#breakdown"); await p.wait_for_timeout(2500); await p.click("#progressLatest"); await p.wait_for_timeout(300)
    check("ranks: the app uses the saved curve", await p.get_attribute("#pgProfile .pg-rank", "title") == "Global")
    free = await p.evaluate("""(()=>{const box=n=>{const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect()},a=document.querySelector('#pgProfile .pg-rank').getBoundingClientRect();
      return [...document.querySelectorAll('#pgProfile :is(.pg-tag,h2,.pg-row b,.pg-row small)')].every(n=>{const b=box(n);return b.left>=a.right||b.right<=a.left||b.top>=a.bottom||b.bottom<=a.top})})()""")
    check("phone: the badge covers no text", free)
    check("no page errors (ranks)", not errors, "; ".join(errors))

async def test_popup_for_rank(browser):
    errors = []; p = await new_page(browser, errors, rank_popup=True)
    await sign_up(p, "popup@example.com"); await p.wait_for_timeout(600)
    today = await p.evaluate("(()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5})()")
    letters = [a["code"] for a in json.loads(re.search(r"const DEFAULT_ACTIVITIES = (\[.*?\]);", (ROOT / "app.html").read_text(encoding="utf-8")).group(1))]
    of = lambda code: chr(65 + letters.index(code))
    popup = lambda: p.is_visible("#rankChange")
    async def load(slots):
        """Replaces the time log, as another device would, and opens the app again."""
        await p.evaluate("""slots=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid;window.ledgerCloud.queue(()=>JSON.stringify({...JSON.parse(localStorage.getItem(k)),slots,savedAt:Date.now()+1000}));return window.ledgerCloud.flush().then(()=>localStorage.removeItem(k))}""", slots)
        await p.reload(); await p.wait_for_timeout(2000)
    async def close(): await p.click("#rankChange button"); await p.wait_for_timeout(200)
    neutral = of("4.01") * 48; half = of("1.03") * 24 + of("4.01") * 24   # ratings of 100% and 150%
    days = lambda n, slots, end=1: {str(today - end - i): slots for i in range(n)}
    check("rank pop-up: none without a rank", not await popup())
    check("rank pop-up: opening the app without a rank saves nothing", await p.evaluate("localStorage.getItem('time-ledger-state-v2:'+window.ledgerCloud.uid)") is None)
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    await p.select_option("#pgUniform", "1"); await p.wait_for_timeout(600)   # any change of the person's own
    await load(days(14, neutral))
    check("rank pop-up: the first rank", await popup() and "Your first rank" in await p.inner_text("#rankChangeDetails") and await p.inner_text("#rankChangeName") == "Gold 4")
    await close(); await p.reload(); await p.wait_for_timeout(2000)
    check("rank pop-up: comes once", not await popup())
    await load(days(14, half))
    check("rank pop-up: rank up, with both badges", await popup() and await p.inner_text("#rankChangeTitle") == "Congratulations!" and await p.inner_text("#rankChangeName") == "Global" and await p.locator("#rankChangeBadges svg").count() == 2)
    check("rank pop-up: the top rank has no next one", "highest rank" in await p.inner_text("#rankChangeDetails"), await p.inner_text("#rankChangeDetails"))
    await close(); await load(days(14, neutral))
    check("rank pop-up: rank down, with the way back", await popup() and await p.inner_text("#rankChangeTitle") == "Rank down" and "50 percentage points to get back to Global" in await p.inner_text("#rankChangeDetails"), await p.inner_text("#rankChangeDetails"))
    check("rank pop-up: three things to work on", await p.locator("#rankAdvice li").count() == 3)
    await p.set_viewport_size({"width": 390, "height": 844})
    check("phone: the rank pop-up fits", await p.evaluate("(()=>{const d=document.getElementById('rankChange'),r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1})()"))
    await p.set_viewport_size({"width": 1300, "height": 860}); await close()
    # Two good weeks, then two with less work, more gaming, more reading and nine hours of sleep.
    good = of("3.01") * 16 + of("1.03") * 16 + of("4.01") * 16; bad = of("3.01") * 18 + of("1.03") * 4 + of("1.05") * 2 + of("2.04") * 8 + of("4.01") * 16
    await load({**days(14, good, 15), **days(14, bad)})
    advice = await p.locator("#rankAdvice li").all_inner_texts()
    check("rank pop-up: names what got worse, the most costly first", [a.split("\n")[0] for a in advice] == ["Work", "Gaming", "Sleep above 8 hours"] and "2 h a day, 6 h less" in advice[0] and "4 h more" in advice[1] and "1 h more" in advice[2], str(advice))
    await close(); await load(days(14, neutral))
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
    check("no page errors (rank pop-up)", not errors, "; ".join(errors))

async def test_versions(browser):
    errors = []; p = await new_page(browser, errors)
    lines = [l.split(" | ") for l in (ROOT / "versions.txt").read_text(encoding="utf-8").splitlines() if l]
    numbers = [int(l[0]) for l in lines]
    check("versions: every update has one number, date, name and description", all(len(l) == 4 for l in lines) and len(set(numbers)) == len(numbers), str(numbers))
    needs = [(l[0], int(n)) for l in lines for n in re.findall(r"Needs version (\d+)", l[3])]
    check("versions: nothing is included without the version it needs", all(n in numbers for _, n in needs), str(needs))
    await sign_up(p, "versions@example.com")
    live = "\n".join(" | ".join(l) for l in lines if int(l[0]) != max(numbers))
    await p.route("https://lifealpha.app/versions.txt", lambda r: r.fulfill(body=live, headers={"access-control-allow-origin": "*"}))
    check("versions: the menu shows the newest number", await p.inner_text("#openVersions") == f"Version {max(numbers)}")
    await p.click("#openVersions"); await p.wait_for_timeout(500)
    rows = await p.evaluate("[...document.querySelectorAll('#versionList li')].map(n=>[Number(n.querySelector('b').textContent),n.querySelector('.version-state')?.textContent])")
    check("versions: the list says what is live and what waits", rows == [[n, "Waiting" if n == max(numbers) else "Live"] for n in sorted(numbers, reverse=True)], str(rows))
    await p.click("#closeVersions")
    await p.set_viewport_size({"width": 390, "height": 844}); await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.click("#profileVersion button"); await p.wait_for_timeout(300)
    check("versions: the list also opens from Profile on a phone", await p.is_visible("#versionList li"))
    await p.click("#closeVersions")
    check("no page errors (versions)", not errors, "; ".join(errors))

async def test_insight_colours(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "colours@example.com")
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300)
    await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    await p.evaluate("location.hash='#insights'"); await p.wait_for_timeout(1200)
    tiles = await p.evaluate("""[...document.querySelectorAll('.exec-tile')].map(n=>({status:n.classList[1],badge:n.querySelector('.exec-badge').textContent,
      gain:n.querySelector('.exec-delta').classList.contains('up'),flat:n.querySelector('.exec-delta').textContent.startsWith('flat'),
      met:n.querySelector('.exec-target').textContent.includes('✓'),colour:getComputedStyle(n).borderLeftColor}))""")
    wrong = [t for t in tiles if t["status"] != ("up" if t["gain"] and not t["flat"] else "met" if t["met"] else "short")]
    check("insights: improved, on target and short are told apart", len(tiles) == 8 and not wrong, str(wrong or tiles))
    colours = {"up": "rgb(160, 43, 212)", "met": "rgb(31, 154, 85)", "short": "rgb(217, 43, 43)"}
    check("insights: purple, green and red", all(t["colour"] == colours[t["status"]] for t in tiles) and len({t["status"] for t in tiles}) > 1, str(tiles))
    rest = await p.evaluate("""[...document.querySelectorAll('.exec-bar span,.exec-cell,.insight-signal')].map(n=>{const s=getComputedStyle(n);return s.backgroundColor+s.borderLeftColor}).join()""")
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
    nav = await p.evaluate("[...document.querySelectorAll('#layoutNav a')].map(a=>a.hash.slice(1))")
    check("menu follows the saved order", nav[:3] == ["catalogue", "insights", "breakdown"], str(nav))
    check("saved theme is applied", await p.evaluate("document.body.dataset.theme") == "dark")
    await p.evaluate("""(()=>{const i=document.querySelector('#catalogueView input[type=color]');i.value='#123456';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));})()""")
    await p.wait_for_timeout(3500)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(2000); await p.evaluate("location.hash='#catalogue'"); await p.wait_for_timeout(500)
    check("colour change comes back from the account", await p.evaluate("document.querySelector('#catalogueView input[type=color]').value") == "#123456")
    nav = await p.evaluate("[...document.querySelectorAll('#layoutNav a')].map(a=>a.hash.slice(1))")
    check("layout comes back from the account", nav[:3] == ["catalogue", "insights", "breakdown"], str(nav))
    await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(300)
    order = await p.evaluate(DASHBOARD)
    check("older layout: grouped cards keep their place as separate sections", order[7:] == ["overview", "periodSummary", "dailyRatingsCard", "disciplineCard", "ratingTrendCard", "weekdayRatings"], str(order))
    check("no page errors (catalogue/layout)", not errors, "; ".join(errors))

async def test_progress(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "progress@example.com")
    async def tab(name): await p.click(f"#progressTabs [data-tab={name}]"); await p.wait_for_timeout(200)
    async def go(view): await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(400)
    await go("breakdown")
    check("progress: new account starts at level 1", "Level 1" in await p.inner_text("#pgProfile") and "0 of 100 XP" in await p.inner_text("#pgCheckin"))
    for name in ["achievements", "year", "overview"]: await tab(name)
    check("progress: requirements are not on the Dashboard", not await p.locator("[data-tab=requirements]").count())
    await go("profile"); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)

    await go("breakdown"); await p.click("#progressLatest"); await p.wait_for_timeout(200)
    total = SAMPLE_DAYS * 70
    check("progress: XP is 50 per full log plus 20 per review", f"{total:,} XP" in await p.inner_text("#pgProfile"), await p.inner_text("#pgProfile"))
    check("progress: streak covers the sample", str(SAMPLE_DAYS) in await p.inner_text("#pgCalendar .pg-stats"))
    await p.click("#pgCheckin [data-act=goals]"); await p.click("#closeProgressDialog")
    check("progress: checking goals adds 10 XP", f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))
    await p.click("#pgCheckin [data-act=goals]"); await p.click("#closeProgressDialog")
    check("progress: goals count once per day", f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))
    await p.click("#progressBack"); await p.wait_for_timeout(200)
    check("progress: an earlier date shows the level at that point", f"{total - 70:,} XP" in await p.inner_text("#pgProfile"))
    await p.click("#pgCheckin [data-act=entry] >> nth=0"); await p.wait_for_timeout(400)
    day = await p.evaluate("document.getElementById('entryDate').value")
    check("progress: check-in opens that day in Data", p.url.endswith("#entry") and day == (datetime.date(1970,1,1)+datetime.timedelta(days=20000+SAMPLE_DAYS-2)).isoformat(), day)

    # The sections sit on the Dashboard in this order, above the earlier ones.
    await go("breakdown")
    order = await p.evaluate("[...document.querySelectorAll('#dashboardSections>*')].filter(n=>n.offsetParent).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top||a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(n=>n.id)")
    check("dashboard: level, check-in, consistency, goal balance come first", order[:4] == ["level", "checkin", "consistency", "goalBalance"] and "overview" in order[7:], str(order))
    check("dashboard: opens at the top", await p.evaluate("scrollY") == 0)
    check("dashboard: Progress is no longer a separate page", await p.evaluate("![...document.querySelectorAll('#layoutNav a')].some(a=>a.textContent.trim()==='Progress')"))

    # Goals are one list: a goal added on the Goals page is what Progress measures.
    await go("goals"); await p.click("#addGoal"); await p.select_option("#goalType", "activity"); await p.select_option("#goalActivity", "1.05")
    await p.fill("#goalMinutes", "45"); await p.click("#goalForm [type=submit]")
    await p.uncheck("#challenge3"); await p.fill("#challengeHours0", "3.5"); await p.click("#challengeForm [type=submit]")
    check("goals: weekly challenges save", "saved" in await p.inner_text("#challengeStatus"))
    await go("breakdown"); await p.click("#progressLatest"); await p.wait_for_timeout(200)
    radar, week = await p.text_content("#pgRadar"), await p.inner_text("#pgWeek")
    check("progress: uses the goals from the Goals page", "Reading" in radar and "Goal 45 min" in radar, radar[:200])
    check("goal balance: only the graph and the score", await p.evaluate("[...document.querySelector('#pgRadar .pg-radar').children].map(n=>n.id||n.tagName).join()") == "svg,pgOverall")
    check("progress: uses the weekly challenges from the Goals page", "3.5 h per day" in week and "Sport" not in week, week)
    check("overall: daily rating is no challenge and no part of the graph", "Daily rating" not in week and "Daily rating" not in await p.text_content("#pgRadar svg"), week)
    # The overall score uses the same ratings as the seven-day card.
    score = await p.evaluate("Number(document.querySelector('#pgOverall .pg-ovr strong').textContent)")
    stats = await p.evaluate("[...document.querySelectorAll('.pg-ovr-stats strong')].map(n=>Number(n.textContent))")
    recap = await p.evaluate("Number(document.querySelector('#pgRecap').textContent.match(/([\\d.]+)%Avg/)[1])")
    check("overall: score sits below the graph", await p.evaluate("document.querySelector('#pgOverall').getBoundingClientRect().top>=document.querySelector('#pgRadar svg').getBoundingClientRect().bottom"))
    check("overall: agrees with the seven-day average", stats[1] == round(recap) and 0 < score < 100 and stats[2] >= score, f"{score} {stats} {recap}")
    # Choices saved while the rating was a seventh challenge keep their values.
    await p.evaluate("(()=>{const k='time-ledger-state-v2:'+window.ledgerCloud.uid,s=JSON.parse(localStorage.getItem(k)),r=s.progress.rules;r.hours.push(70);r.frequency.push(5);s.progress.enabled.push(true);s.savedAt=Date.now()+5000;window.ledgerCloud.queue(()=>JSON.stringify(s));return window.ledgerCloud.flush().then(()=>localStorage.removeItem(k))})()")
    await p.reload(); await p.wait_for_timeout(1800); await go("goals")
    check("challenge: older saved choices are kept", await p.input_value("#challengeHours0") == "3.5" and not await p.is_checked("#challenge3") and await p.locator("#challenge6").count() == 0)
    await go("breakdown"); await p.click("#progressLatest"); await p.wait_for_timeout(200)
    await p.select_option("#pgUniform", "2")
    await tab("achievements")
    check("progress: lists earned and open badges", await p.is_visible("#pgEarned article") and await p.is_visible("#pgRemaining article"))
    await tab("year")
    check("progress: year in review adds up to 100%", "100%" in await p.inner_text("#pgYear tfoot") and await p.is_visible("#pgRecords"))
    await p.wait_for_timeout(3500)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(2000); await p.click("#progressLatest"); await p.wait_for_timeout(200)
    check("progress: choices come back from the account", await p.evaluate("document.getElementById('pgUniform').value") == "2" and "3.5 h per day" in await p.inner_text("#pgWeek") and f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))

    # Discipline points count as XP, next to the 20 XP for recording all three values.
    async def discipline(*values):
        await go("entry")
        for field, value in zip(["#focusJR", "#focusScore", "#focusNR"], values): await p.fill(field, value)
        await p.click("#focusForm [type=submit]"); await go("breakdown")
        return await p.inner_text("#pgProfile")
    await p.click("#progressLatest"); await p.click("#pgCheckin [data-act=entry] >> nth=0"); await p.wait_for_timeout(300)
    text = await discipline("40", "25.4", "10")
    check("discipline: points add to the overall XP", f"{total + 10 + 20 + 75:,} XP" in text, text)
    check("discipline: the check-in shows the points", "75 points" in await p.inner_text("#pgCheckin"), await p.inner_text("#pgCheckin"))
    text = await discipline("40", "", "")
    check("discipline: points count before all three are recorded", f"{total + 10 + 40:,} XP" in text, text)
    text = await discipline("-30", "0", "0")
    check("discipline: a negative day takes no XP away", f"{total + 10 + 20:,} XP" in text, text)

    # Completing a day shows one message, with the XP in it.
    await go("entry"); await p.click("#entryToday")
    await p.focus(".slot[data-slot='0']"); await p.keyboard.down("Shift")
    for _ in range(47): await p.keyboard.press("ArrowRight")
    await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(200)
    await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(400)
    check("progress: completing a day shows its XP", await p.is_visible("#loggingReward") and await p.inner_text("#loggingRewardXp") == "+70 XP")
    await p.click("#loggingReward a[href='#level']"); await p.wait_for_timeout(400)
    check("progress: the message leads to Progress", await p.is_visible("#pgCheckin") and not await p.is_visible("#loggingReward") and "70 of 100 XP" in await p.inner_text("#pgCheckin"))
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
    await p.focus(row + ".layout-grip"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("ArrowUp")
    await p.select_option(row + "select", "half"); await p.uncheck("#layoutItems [data-layout-id=sevenDays] input[type=checkbox]"); await p.click("#layoutDone")
    await p.wait_for_timeout(500); await forget_browser(); await reload(); await p.evaluate("location.hash='#breakdown'"); await p.wait_for_timeout(400)
    ids = await p.evaluate("[...document.querySelectorAll('#dashboardSections>*')].map(n=>n.id).slice(0,3)")
    check("choices: section order comes back", ids == ["level", "goalBalance", "checkin"], str(ids))
    check("choices: section width and visibility come back", await p.evaluate("document.getElementById('goalBalance').dataset.width") == "half" and not await p.is_visible("#sevenDays"))

    # Importing older time data keeps the colours and layout; a backup carries them.
    await p.evaluate("location.hash='#profile'"); await p.wait_for_timeout(300); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)
    check("choices: importing time data keeps them", await seen() == ["#445566", "dark"] and await profile_days(p) == str(SAMPLE_DAYS), str(await seen()))
    backup = json.loads(await p.evaluate("window.ledgerCloud.backup('{}')"))
    check("choices: a backup includes the layout", json.loads(backup["layout"])["theme"] == "dark")
    check("no page errors (saved choices)", not errors, "; ".join(errors))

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
    check("lock: 13 sections, no handles while locked", len(start) == 13 and await p.locator(".dashboard-grip:visible").count() == 0, str(start))
    await drag("#checkin", "#consistency", "right")
    check("lock: a locked card stays in place", await order() == start)
    await p.click("#layoutLock")
    check("unlocked: every section has a handle", await p.locator(".dashboard-grip:visible").count() == 13)
    await drag("#checkin", "#consistency", "right"); now = await order()
    check("unlocked: a card drags past its neighbour", now[1:3] == ["consistency", "checkin"], str(now))
    await drag("#checkin", "#consistency", "left")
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
    await p.evaluate("document.querySelector('#checkin').scrollIntoView({block:'center',behavior:'instant'})")
    top = await p.evaluate("scrollY"); box = await p.locator("#checkin").bounding_box()
    await p.mouse.move(box["x"] + 8, box["y"] + 60); await p.mouse.down(); await p.mouse.move(box["x"] + 60, 880, steps=6); await p.wait_for_timeout(700)
    check("unlocked: the page scrolls while dragging", await p.evaluate("scrollY") > top + 200); await p.mouse.up(); await p.wait_for_timeout(200)
    # Letting go in the gap between two sections uses the marked place.
    await p.evaluate("document.querySelector('#goalBalance').scrollIntoView({block:'start',behavior:'instant'});scrollBy({top:-600,behavior:'instant'})")
    g = await p.locator("#goalBalance").bounding_box()
    a = await p.locator("#consistency>.dashboard-grip").bounding_box()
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
    check("menu: Dashboard leaves when all its sections are hidden", await p.locator("#layoutNav a[href='#breakdown']").count() == 0)
    await p.check("#layoutItems [data-layout-id=weekdayRatings] input[type=checkbox]"); await p.click("#layoutDone")
    await p.click("#layoutNav a[href='#breakdown']"); check("menu: Dashboard opens with any section left", await order() == ["weekdayRatings"])
    check("no page errors (lock)", not errors, "; ".join(errors))

async def main():
    sample_files()
    async with async_playwright() as pw:
        kwargs = {"args": ["--no-sandbox"]}
        if os.environ.get("CHROME_PATH"): kwargs["executable_path"] = os.environ["CHROME_PATH"]
        browser = await pw.chromium.launch(**kwargs)
        for test in (test_accounts, test_import_plain, test_catalogue_and_layout, test_progress, test_saved_choices, test_dashboard_lock, test_insight_colours, test_versions, test_ranks, test_popup_for_rank):
            if len(sys.argv) > 1 and sys.argv[1] not in test.__name__: continue
            try:
                await test(browser)
            except Exception as e:
                check(test.__name__ + " ran to the end", False, repr(e)[:300])
        await browser.close()
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    asyncio.run(main())
