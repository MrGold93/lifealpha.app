"""Which groups of run_tests.py run, and several of them at the same time.

--changed          what the change touches, and the essentials; words add groups to it
--base branch      with --changed: compare with this branch instead of origin/main
--essential        only the essentials
--part 2/4         the second of four parts of about the same length (GitHub runs the parts side by side)
--jobs 4           how many browsers at the same time (three for every two processors when left out)
--list             only say which groups would run, and why
--all-lines        print the checks that passed too
--report file      write what ran, with the number of checks, for tests/release_report.py
--save-times       keep how long each group took in tests/times.json (longest first makes a run shorter)

A group that fails runs once more alone. If it passes then, the run passes and says "PASSED ON REPEAT": the
group depends on timing, so make it wait for what it checks (until) instead of for a number of seconds. An
essential has to pass twice in a row, because a fault in it could cost somebody their data.
"""
import argparse, ast, asyncio, json, os, re, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TIMES = ROOT / "tests" / "times.json"
# What would really hurt: sign-in and who sees what, saved data and sync, the app opening, the rating.
ESSENTIAL = ("accounts", "two_devices", "reliability", "restore", "delete_account", "import_plain", "smaller_saves", "start_speed", "headers", "calculations")
ALONE = ("start_speed",)   # measures time, so nothing else may run beside it
# Files that no group mentions by name.
BY_FILE = {"language": ("languages", "public_languages"), "merge.js": ("two_devices", "both_answers", "nothing_lost"), "unsent.js": ("nothing_lost", "saving_visible", "demo"), "by-year.js": ("smaller_saves", "nothing_lost"), "backend.js": ("accounts", "two_devices", "delete_account", "reliability"),
           "templates/": ("templates",), "pictures/": ("public_pages",), "pages.css": ("public_pages", "calculator_pages"), "app.css": ("every_screen",), "progress.css": ("every_screen",), "insights.css": ("every_screen", "insight_parts")}

def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout

def words_of(line):
    """The names in a line that look like ours: openDates, pg-size. Plain words are in too many places to point at a group."""
    return {w for w in re.findall(r"[A-Za-z_$][\w$-]{4,}", line) if re.search(r"[a-z][A-Z]|[a-z]-[a-z]", w)}

def own_names():
    """Ids, classes and functions that the site itself defines, so not setTimeout or font-size."""
    names = set()
    for f in [*ROOT.glob("*.js"), *ROOT.glob("*.html")]:
        if f.name.startswith(("language-", "share-fonts", "resource-")): continue
        t = f.read_text(encoding="utf-8")
        names |= set(re.findall(r"""(?:\bid=["']?|function\s+|\bconst\s+|\blet\s+|data-)([\w$-]{5,})""", t))
        for classes in re.findall(r"""\bclass=["']([^"'$]+)""", t): names |= set(classes.split())
    return names

def touched(names, base):
    """{group: reason} for the changes since base, also those that are not committed yet."""
    start = git("merge-base", base, "HEAD").strip()
    source = (ROOT / "tests" / "run_tests.py").read_text(encoding="utf-8")
    spans = {n.name[5:]: (n.lineno, n.end_lineno) for n in ast.parse(source).body if isinstance(n, ast.AsyncFunctionDef) and n.name.startswith("test_")}
    lines = source.split("\n"); text = {n: "\n".join(lines[a - 1:b]) for n, (a, b) in spans.items() if n in names}
    vocabulary = {n: words_of(t) for n, t in text.items()}
    files = git("diff", "--name-only", start).split() + git("ls-files", "--others", "--exclude-standard").split()
    found = {}
    for file in files:
        for begin, groups in BY_FILE.items():
            if file.startswith(begin):
                for n in groups: found.setdefault(n, file)
        if file.startswith("tests/"): continue
        stem = Path(file).stem
        by_name = [n for n, t in text.items() if re.search(rf"\b{re.escape(stem)}(\.html|\.js|\.css|\b(?=[\"'#?]))", t)]
        if stem not in ("app", "index") and len(by_name) <= 12:
            for n in by_name: found.setdefault(n, file)
    for line in git("diff", "-U0", start, "--", "tests/run_tests.py").split("\n"):
        if m := re.match(r"@@ -\S+ \+(\d+)(?:,(\d+))?", line):
            a, b = int(m[1]), int(m[1]) + int(m[2] or 1)
            for n, (first, last) in spans.items():
                if n in names and a <= last and b >= first: found.setdefault(n, "the group itself changed")
    code = [f for f in files if f.endswith((".js", ".html", ".css")) and not f.startswith(("tests/", "language-", "share-fonts"))]
    ours = own_names() if code else set()
    for file in code:
        words = set()
        for line in git("diff", "-U0", start, "--", file).split("\n"):
            if re.match(r"[-+](?![-+])|@@", line): words |= words_of(line.split("@@")[-1] if line.startswith("@@") else line[1:])
        pointed = file in found.values()
        for word in words & ours:
            users = [n for n, v in vocabulary.items() if word in v]
            if 1 <= len(users) <= 5:   # a name that many groups use does not point at one of them
                pointed = True
                for n in users: found.setdefault(n, word)
            # dueStreak belongs to the groups called streaks and time_streaks
            parts = {w.lower().rstrip("s") for w in re.findall(r"[A-Z]?[a-z]{4,}", word)}
            named = [n for n in names if parts & {w.rstrip("s") for w in n.split("_")}]
            if 1 <= len(named) <= 5:
                pointed = True
                for n in named: found.setdefault(n, word)
        if not pointed: print(f"Nothing points from {file} to a group. Add a word, for example: --changed insights")
    return found

class Worker:
    async def start(self):
        self.process = await asyncio.create_subprocess_exec(sys.executable, str(ROOT / "tests" / "run_tests.py"), "--worker", stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, limit=2 ** 24)
    async def run(self, name):
        begun = time.time(); self.process.stdin.write((name + "\n").encode()); await self.process.stdin.drain()
        answer = await self.process.stdout.readline()
        if not answer: await self.start(); return [[name + " ran to the end", False, "the browser of the tests stopped"]], time.time() - begun
        return json.loads(answer), time.time() - begun
    async def stop(self):
        self.process.stdin.write(b"\n"); self.process.stdin.close(); await self.process.wait()

async def run(names, jobs, all_lines):
    done, took, waiting = {}, {}, [n for n in names if n not in ALONE]
    async def work():
        w = Worker(); await w.start()
        while waiting:
            name = waiting.pop(0); done[name], took[name] = await w.run(name)
            for check, ok, detail in done[name]:
                if all_lines and ok: print("PASS " + check, flush=True)
                if not ok: print(f"failed once [{name}] {check}  ({detail[:200]})", flush=True)
        await w.stop()
    await asyncio.gather(*(work() for _ in range(min(jobs, len(waiting)))))
    if waiting := [n for n in names if n in ALONE]: await work()
    failed = [n for n in names if not done[n] or not all(ok for _, ok, _ in done[n])]; repeated = []
    again = list(failed)
    if again and len(again) <= max(3, len(names) // 5):   # more than that is no matter of timing
        w = Worker(); await w.start()
        for name in again:
            for _ in range(2 if name in ESSENTIAL else 1):
                done[name], _ = await w.run(name); passed = bool(done[name]) and all(ok for _, ok, _ in done[name])
                if not passed: break
            if passed: failed.remove(name); repeated.append(name)
        await w.stop()
    return done, took, failed, repeated

def main(groups):
    ap = argparse.ArgumentParser(usage="python tests/run_tests.py [words] [choices]", epilog=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("words", nargs="*"); ap.add_argument("--changed", action="store_true"); ap.add_argument("--base", default="origin/main"); ap.add_argument("--part"); ap.add_argument("--report"); ap.add_argument("--jobs", type=int, default=(os.cpu_count() or 2) * 3 // 2)
    for name in ("essential", "list", "all-lines", "save-times"): ap.add_argument("--" + name, action="store_true")
    a = ap.parse_args()
    times = json.loads(TIMES.read_text()) if TIMES.exists() else {}
    if missing := [n for n in ESSENTIAL if n not in groups]: print("FAIL essentials that no longer exist: " + ", ".join(missing)); return 1
    chosen = {n: "has the word" for n in groups if any(w in n for w in a.words)}
    if a.changed:
        for n, why in touched(groups, a.base).items(): chosen.setdefault(n, why)
    if a.changed or a.essential:
        for n in ESSENTIAL: chosen.setdefault(n, "essential")
    if not (a.words or a.changed or a.essential): chosen = dict.fromkeys(groups, "all")
    order = sorted(chosen, key=lambda n: -times.get(n, 60))
    if a.part:
        part, parts = map(int, a.part.split("/")); load = [[0, i, []] for i in range(parts)]
        for n in order: least = min(load); least[0] += times.get(n, 60); least[2].append(n)
        order = load[part - 1][2]
    if not order: print("No test has this name."); return 1
    if a.list:
        for n in order: print(f"{n}  ({chosen[n]})")
        print(f"{len(order)} of {len(groups)} groups, about {sum(times.get(n, 60) for n in order) / 60:.0f} minutes of tests, {a.jobs} at the same time"); return 0
    begun = time.time(); done, took, failed, repeated = asyncio.run(run(order, a.jobs, a.all_lines))
    if a.save_times: TIMES.write_text(json.dumps({n: round(t) for n, t in sorted({**{k: v for k, v in times.items() if k in groups}, **took}.items())}, indent=0) + "\n")
    if a.report: Path(a.report).write_text(json.dumps({n: {"checks": len(done[n]), "failed": n in failed, "repeated": n in repeated} for n in order}))
    for n in failed:
        for check, ok, detail in done[n] or [[n + " checked nothing", False, ""]]:
            if not ok: print(f"FAIL [{n}] {check}" + (f"  ({detail[:1500]})" if detail else ""))
    for n in repeated: print(f"PASSED ON REPEAT [{n}]")
    print(f"{len(order) - len(failed)} of {len(order)} groups passed, {sum(map(len, done.values()))} checks, {(time.time() - begun) / 60:.1f} minutes")
    return 1 if failed else 0
