"""May this commit go live, and is it what went live?

    python scripts/release_check.py 498ef49         before the merge: tested, complete, and nothing new on main
    python scripts/release_check.py 498ef49 --live  after it: main holds exactly the tested files
    python scripts/release_check.py 498ef49 --staging   also: which files differ from staging

Needs git and the GitHub command line tool (gh).
"""
import json, subprocess, sys

REPO, NEEDED = "MrGold93/lifealpha.app", "End-to-end tests"
run = lambda *command: subprocess.run(command, capture_output=True, text=True)
def git(*args):
    done = run("git", *args)
    if done.returncode: sys.exit(done.stderr.strip())
    return done.stdout.strip()

def problems(checks):
    """Why the checks of a commit don't allow a release. Only the newest run of each job counts."""
    newest = {}
    for check in sorted(checks, key=lambda c: c["started_at"] or ""): newest[check["name"]] = check["conclusion"] or "still running"
    if NEEDED not in newest: return [f"'{NEEDED}' did not run for this commit"]
    return [f"{name}: {result}" for name, result in newest.items() if result != "success"]

def main(commit, *options):
    git("fetch", "-q", "origin", "main", "staging"); commit = git("rev-parse", commit + "^{commit}")
    answer = run("gh", "api", f"repos/{REPO}/commits/{commit}/check-runs?per_page=100")
    if answer.returncode: sys.exit(answer.stderr.strip())
    wrong = problems([c for c in json.loads(answer.stdout)["check_runs"] if c["app"]["slug"] == "github-actions"])
    if "--live" in options:
        if git("rev-parse", "origin/main^{tree}") != git("rev-parse", commit + "^{tree}"): wrong.append("main holds other files than the tested ones")
    elif run("git", "merge-base", "--is-ancestor", "origin/main", commit).returncode:
        wrong.append("main has commits that this release was not tested with: merge main into it")
    if "--staging" in options: print("Different from staging: " + (", ".join(git("diff", "--name-only", commit, "origin/staging").split()) or "nothing"))
    print(f"{commit[:7]}: " + ("; ".join(wrong) if wrong else "live as tested" if "--live" in options else "ready"))
    return 1 if wrong else 0

if __name__ == "__main__": sys.exit(main(*sys.argv[1:]))
