"""The last step of a release check on GitHub: did every test run and pass, and for which commit?

usage: COMMIT=sha RESULTS="success success success success" python tests/release_report.py folder

The folder holds part-*.json of run_tests.py --report, and pictures.txt of compare_pictures.py. A group that is in no part, ran
twice or checked nothing fails the release like a failed test does, so nothing can be skipped without being seen.
"""
import ast, json, os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# What a release must never be without, and the groups that check it. A group that is renamed or removed has to be replaced here.
CRITICAL = {
    "Calculations": ("calculations", "reliability", "rating_scale", "balance"),
    "Data is kept": ("restore", "two_devices", "both_answers", "saving_visible", "smaller_saves", "every_year"),
    "Navigation on phones and computers": ("phone_menu", "every_screen", "addresses", "touch_input"),
    "Import and export": ("import_plain", "excel_file", "calendar_file"),
    "Sign-in and sync": ("accounts", "second_step", "delete_account", "two_devices"),
}
JOBS = ("Access rules", "End-to-end parts", "The tests notice mistakes", "Pictures of every page")

def judge(groups, parts, results):
    """What is wrong, as a list of sentences. Empty: the release may go out."""
    wrong = [f"{job}: {result}" for job, result in zip(JOBS, results) if result != "success"]
    if len(results) != len(JOBS): wrong.append(f"{len(results)} of {len(JOBS)} jobs answered")
    ran = [name for part in parts for name in part]
    done = {name: group for part in parts for name, group in part.items()}
    wrong += [f"{name}: did not run" for name in groups if name not in done]
    wrong += [f"{name}: ran in two parts" for name in sorted(set(ran)) if ran.count(name) > 1]
    wrong += [f"{name}: checked nothing" for name, group in done.items() if not group["checks"]]
    wrong += [f"{name}: failed" for name, group in done.items() if group["failed"]]
    wrong += [f"{area}: the group {name} no longer exists" for area, names in CRITICAL.items() for name in names if name not in groups]
    return wrong

def main(folder):
    source = (ROOT / "tests" / "run_tests.py").read_text(encoding="utf-8")
    groups = [n.name[5:] for n in ast.parse(source).body if isinstance(n, ast.AsyncFunctionDef) and n.name.startswith("test_")]
    parts = [json.loads(f.read_text()) for f in sorted(folder.glob("part-*.json"))]
    wrong = judge(groups, parts, os.environ.get("RESULTS", "").split())
    done = {name: group for part in parts for name, group in part.items()}
    checks = lambda names: sum(done.get(n, {"checks": 0})["checks"] for n in names)
    pictures = folder / "pictures.txt"
    lines = [f"## {'Not ready' if wrong else 'Ready for release'}: {os.environ.get('COMMIT', '')}", "",
             f"{len(done)} of {len(groups)} groups ran, {checks(done)} checks.", "", "| Critical | Groups | Checks |", "|---|---|---|",
             *(f"| {area} | {', '.join(names)} | {checks(names)} |" for area, names in CRITICAL.items()), ""]
    lines += ["### What is wrong", *(f"- {w}" for w in wrong), ""] if wrong else []
    again = [n for n, group in done.items() if group["repeated"]]
    if again: lines += ["Passed only on repeat: " + ", ".join(again), ""]
    if pictures.exists(): lines += ["### Pictures: someone has to look at these", "```", pictures.read_text().strip(), "```"]
    text = "\n".join(lines); print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary: summary.write(text + "\n")
    return 1 if wrong else 0

if __name__ == "__main__": sys.exit(main(Path(sys.argv[1])))
