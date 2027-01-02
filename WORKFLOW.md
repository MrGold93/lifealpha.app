# How updates reach lifealpha.app

Every change goes through staging first. Nothing is edited directly on `main`.

| Step | Where | What happens |
|---|---|---|
| 1. Change | `staging` branch in this repository | All edits are committed here. |
| 2. Automatic tests | While working: `python tests/run_tests.py --changed`. For a release: GitHub Actions ("Tests") | The first runs the tests that the change touches and the essentials: sign-in, saved data and sync, access, the app opening, the rating. GitHub runs all of them once, on the pull request into `main`. |
| 3. Preview | **https://staging.lifealpha.app** (repository `lifealpha-staging`) | `scripts/publish-staging.sh` publishes the staging branch there for a hands-on check. |
| 4. Release | Pull request from the chosen version branch → `main` | Can only be merged when the tests pass. Merging publishes to **https://lifealpha.app**. |

## Version numbers

Every update has its own number and its own branch, `version/<number>-<name>`, started from `main`. It adds one line to `versions.txt`: number, date, name, description. The app shows the newest version in the footer, and a list when you click it. On staging the list also says which versions are live and which wait.

People see the number as `1.01.01.23.15`: main version, year, month and day since the first version (2026-12-21 is `1.01.01.01`), and the number of the update on that day. The footer of every page shows it. `versions.js` works it out from the running number and the date in `versions.txt`, so branches and `versions.txt` keep the running number. The main version is `mainVersion` in `versions.js`.

- **Staging** contains all versions: each version branch is merged into `staging`.
- **Release one version:** merge `main` into its branch, then open a pull request from that branch to `main`. The other versions stay on staging.
- **After a release:** merge `main` into `staging`.
- **A version that needs another one** is started from that version's branch and says "Needs version <number>" in its description. Release both, or the earlier one first.

## Two separate environments

| | Live | Staging |
|---|---|---|
| Address | lifealpha.app | staging.lifealpha.app |
| Code | `main` branch | `staging` branch |
| Accounts and data | Firebase project `time-ledger-aa538` | Firebase project `time-ledger-staging` |

The site picks its Firebase project from the address it is opened at (see `firebase-config.js`), so testing on staging can never touch real accounts or data. Staging shows a red **STAGING** bar at the bottom of every page.

## What lives where

- **GitHub:** all code, every update and its full history, the tests, and both websites.
- **Firebase:** only sign-in and each user's private data. Access rules are in `firestore.rules`.

## Is a release ready?

GitHub runs everything once, on the pull request into `main`. The last job, "End-to-end tests", passes only when every group ran, checked something and passed, when the access rules, the planted mistakes and the pictures of every page ran too, and when no critical area lost its tests. Its summary names the commit and what was checked.

```
python scripts/release_check.py <commit> --staging   # before the merge: tested, nothing new on main, and what differs from staging
python scripts/release_check.py <commit> --live      # after it: main holds exactly the tested files
```

Staging itself is not tested in full on every push. The release is, and `--staging` shows that it holds the same files.

## Running the tests yourself

```
pip install playwright cryptography
python -m playwright install chromium
python tests/run_tests.py --changed       # what the change touches, and the essentials
python tests/run_tests.py goals review    # only the groups whose name has one of these words
python tests/run_tests.py                 # all of them: GitHub does this for a release
```

Only failures are printed. A new group only has to be called `test_...`; it runs by itself. More choices are at the top of `tests/runner.py`.

The tests use generated sample data only. They never use real accounts.
