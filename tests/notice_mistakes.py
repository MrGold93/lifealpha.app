"""Puts one mistake at a time into a copy of the site, and checks that the tests notice it.

usage: python tests/notice_mistakes.py
"""
import shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# what goes wrong, the file, the right text, the wrong text, the test that must notice it
MISTAKES = [
    ("the daily rating counts wrongly", "calculations.js", "points * 100 * slots", "points * 90 * slots", "calculations"),
    ("one device overwrites the other", "app.html", "theirs === common ? mine : merged(common, mine, theirs)", "mine", "two_devices"),
    ("a deleted account keeps its data", "tests/fake_backend.js", "async deleteAccount(", "async deleteAccount(){}, async formerDelete(", "delete_account"),
    ("an earlier copy does not come back", "app.html", "state: dated(state), ...(layout", "state: '{}', ...(layout", "restore"),
]

def main():
    failed = 0
    for name, file, right, wrong, test in MISTAKES:
        with tempfile.TemporaryDirectory() as folder:
            copy = Path(folder) / "site"
            shutil.copytree(ROOT, copy, ignore=shutil.ignore_patterns(".git", "node_modules", "__pycache__"))
            text = (copy / file).read_text(encoding="utf-8")
            if text.count(right) != 1:
                print(f"FAIL {name}: the line to change is not in {file}"); failed += 1; continue
            (copy / file).write_text(text.replace(right, wrong), encoding="utf-8")
            run = subprocess.run([sys.executable, "tests/run_tests.py", test], cwd=copy, capture_output=True, text=True, timeout=600)
            noticed = run.returncode != 0 and "FAIL" in run.stdout
            print(("ok   " if noticed else "FAIL ") + name + (" is noticed" if noticed else " is not noticed"))
            failed += not noticed
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
