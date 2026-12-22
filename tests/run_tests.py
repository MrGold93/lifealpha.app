"""Time Ledger end-to-end tests.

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
    start = 20000
    slots, days = {}, []
    for d in range(start, start + SAMPLE_DAYS):
        s = "".join(rnd.choice(letters) for _ in range(48))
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

async def new_page(browser, errors):
    ctx = await browser.new_context(viewport={"width": 1300, "height": 860}, accept_downloads=True)
    await ctx.add_init_script(f"window.__TEST_ADMIN__={json.dumps(ADMIN)};" + FAKE)
    await ctx.route(BASE + "**", serve)
    page = await ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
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
    for view in ["breakdown", "insights", "ratings", "focus", "progress", "goals", "entry", "profile"]:
        await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(500)
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"phone: {view} fits the screen", wide <= 1, f"{wide}px too wide")
    overlap = await p.evaluate("""(()=>{const r=[...document.querySelectorAll('#layoutNav a')].map(a=>a.getBoundingClientRect());return r.some((a,i)=>i&&a.left<r[i-1].right-1&&Math.abs(a.top-r[i-1].top)<5)})()""")
    check("phone: menu tabs do not overlap", not overlap)
    check("no page errors (plain import)", not errors, "; ".join(errors))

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
    check("no page errors (catalogue/layout)", not errors, "; ".join(errors))

async def test_progress(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "progress@example.com")
    async def tab(name): await p.click(f"#progressTabs [data-tab={name}]"); await p.wait_for_timeout(200)
    async def go(view): await p.evaluate(f"location.hash='#{view}'"); await p.wait_for_timeout(400)
    await go("progress")
    check("progress: new account starts at level 1", "Level 1" in await p.inner_text("#pgProfile") and "0 of 100 XP" in await p.inner_text("#pgCheckin"))
    for name in ["achievements", "year", "overview"]: await tab(name)
    check("progress: requirements are hidden from users", not await p.is_visible("#progressTabs [data-tab=requirements]"))
    await go("profile"); await p.set_input_files("#importFile", str(TMP / "sample.html")); await p.click("#importSubmit"); await p.wait_for_timeout(4000)

    await go("progress"); await p.click("#progressLatest"); await p.wait_for_timeout(200)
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

    # Goals are one list: a goal added on the Goals page is what Progress measures.
    await go("goals"); await p.click("#addGoal"); await p.select_option("#goalType", "activity"); await p.select_option("#goalActivity", "1.05")
    await p.fill("#goalMinutes", "45"); await p.click("#goalForm [type=submit]")
    await p.uncheck("#challenge3"); await p.fill("#challengeHours0", "3.5"); await p.click("#challengeForm [type=submit]")
    check("goals: weekly challenges save", "saved" in await p.inner_text("#challengeStatus"))
    await go("progress"); await p.click("#progressLatest"); await p.wait_for_timeout(200)
    radar, week = await p.inner_text("#pgRadar"), await p.inner_text("#pgWeek")
    check("progress: uses the goals from the Goals page", "Reading" in radar and "Goal 45 min" in radar, radar[:200])
    check("progress: uses the weekly challenges from the Goals page", "3.5 h per day" in week and "Sport" not in week, week)
    await p.select_option("#pgUniform", "2")
    await tab("achievements")
    check("progress: lists earned and open badges", await p.is_visible("#pgEarned article") and await p.is_visible("#pgRemaining article"))
    await tab("year")
    check("progress: year in review adds up to 100%", "100%" in await p.inner_text("#pgYear tfoot") and await p.is_visible("#pgRecords"))
    await p.wait_for_timeout(3500)
    await p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('time-ledger-')).forEach(k=>localStorage.removeItem(k))")
    await p.reload(); await p.wait_for_timeout(2000); await p.click("#progressLatest"); await p.wait_for_timeout(200)
    check("progress: choices come back from the account", await p.evaluate("document.getElementById('pgUniform').value") == "2" and "3.5 h per day" in await p.inner_text("#pgWeek") and f"{total + 10:,} XP" in await p.inner_text("#pgProfile"))

    # Completing a day shows one message, with the XP in it.
    await go("entry"); await p.click("#entryToday")
    await p.focus(".slot[data-slot='0']"); await p.keyboard.down("Shift")
    for _ in range(47): await p.keyboard.press("ArrowRight")
    await p.keyboard.up("Shift"); await p.keyboard.press("Enter"); await p.wait_for_timeout(200)
    await p.click("#activityOptions button >> nth=0"); await p.wait_for_timeout(400)
    check("progress: completing a day shows its XP", await p.is_visible("#loggingReward") and await p.inner_text("#loggingRewardXp") == "+70 XP")
    await p.click("#loggingReward a[href='#progress']"); await p.wait_for_timeout(400)
    check("progress: the message leads to Progress", await p.is_visible("#pgCheckin") and not await p.is_visible("#loggingReward") and "70 of 100 XP" in await p.inner_text("#pgCheckin"))
    await p.set_viewport_size({"width": 390, "height": 844})
    for name in ["overview", "achievements", "year"]:
        await tab(name)
        wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"phone: progress {name} fits the screen", wide <= 1, f"{wide}px too wide")
    await p.set_viewport_size({"width": 1300, "height": 860})

    await p.evaluate("window.ledgerCloud.logout()"); await p.wait_for_timeout(1200)
    await p.evaluate(f"window.__fakeGoogleEmail={json.dumps(ADMIN)}"); await p.click("#googleBtn"); await p.wait_for_timeout(2500)
    await go("progress"); await tab("requirements")
    await p.fill("#pg-xp-1", "0"); await p.evaluate("document.getElementById('pgRequirements').requestSubmit()")
    check("progress: level steps must increase", "Increase XP" in await p.inner_text("#pgFeedback"))
    await p.fill("#pg-xp-1", "400"); await p.evaluate("document.getElementById('pgRequirements').requestSubmit()"); await tab("overview")
    check("progress: admin can change the requirements", "400 XP" in await p.inner_text("#pgProfile"))
    check("no page errors (progress)", not errors, "; ".join(errors))

async def test_comments(browser):
    errors = []; p = await new_page(browser, errors)
    await sign_up(p, "comments@example.com"); await p.wait_for_timeout(500)
    async def comment(selector, text):
        await p.click("#commentBar button >> nth=0"); await p.click(selector); await p.wait_for_timeout(200)
        title = await p.inner_text("#commentDialog h2"); await p.fill("#commentDialog textarea", text); await p.click("#commentDialog [type=submit]"); await p.wait_for_timeout(300)
        return title
    await p.evaluate("location.hash='#progress'"); await p.wait_for_timeout(400)
    title = await comment("#pgCalendar h2", "Make the <b>calendar</b> bigger")
    check("comments: a click names the page and section", title == "Progress · Overview · Consistency", title)
    await p.evaluate("location.hash='#entry'"); await p.wait_for_timeout(400)
    await comment(".slot >> nth=3", "Bigger slots")
    check("comments: picking does not use the page", not await p.is_visible("#activityDialog"))
    await p.wait_for_timeout(900)
    check("comments: only this page's pin shows", await p.locator("#commentPins button").count() == 1)
    await p.reload(); await p.wait_for_timeout(2500)
    check("comments: come back from the account", await p.inner_text("#commentBar button >> nth=1") == "2")
    await p.click("#commentBar button >> nth=1")
    check("comments: text is shown as written", "Make the <b>calendar</b> bigger" in await p.inner_text("#commentPanel"))
    await p.click(".comment-item:has-text('calendar') >> text=Show"); await p.wait_for_timeout(1200)
    check("comments: Show opens the section", p.url.endswith("#progress") and await p.locator("#commentPins button").count() == 1)
    await p.click(".comment-item:has-text('Bigger slots') >> text=Delete"); await p.wait_for_timeout(300)
    check("comments: delete removes it", await p.inner_text("#commentBar button >> nth=1") == "1")
    await p.evaluate("window.ledgerCloud.queue(()=>JSON.stringify({savedAt:Date.now(),slots:{}}))"); await p.wait_for_timeout(3200)
    await p.set_viewport_size({"width": 390, "height": 844}); await p.reload(); await p.wait_for_timeout(2500)
    check("comments: saving the ledger keeps them", await p.inner_text("#commentBar button >> nth=1") == "1")
    wide = await p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("phone: comments fit the screen", wide <= 1, f"{wide}px too wide")
    check("no page errors (comments)", not errors, "; ".join(errors))

async def test_comments_stay_off_live(browser):
    live = "https://lifealpha.app/"; loaded = []
    ctx = await browser.new_context(); await ctx.add_init_script(f"window.__TEST_ADMIN__={json.dumps(ADMIN)};" + FAKE)
    async def local(route):
        path = route.request.url.split(live, 1)[1].split("?")[0].split("#")[0] or "index.html"; loaded.append(path); f = ROOT / path
        await route.fulfill(status=200 if f.is_file() else 404, body=f.read_bytes() if f.is_file() else b"", content_type=mimetypes.guess_type(str(f))[0] or "text/plain")
    await ctx.route(live + "**", local)   # every request is answered from this folder; the real site is not contacted
    p = await ctx.new_page(); await p.goto(live); await p.wait_for_timeout(400)
    await p.click("#tabSignup"); await p.fill("#emailInput", "live@example.com"); await p.fill("#passwordInput", "pass-12345678"); await p.click("#submitBtn"); await p.wait_for_timeout(3000)
    check("live site never loads comments", "app.html" in loaded and "staging-comments.js" not in loaded and await p.locator("#commentBar").count() == 0, str(loaded))

async def main():
    sample_files()
    async with async_playwright() as pw:
        kwargs = {"args": ["--no-sandbox"]}
        if os.environ.get("CHROME_PATH"): kwargs["executable_path"] = os.environ["CHROME_PATH"]
        browser = await pw.chromium.launch(**kwargs)
        for test in (test_accounts, test_import_plain, test_catalogue_and_layout, test_progress, test_comments, test_comments_stay_off_live):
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
