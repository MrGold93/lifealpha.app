# How updates reach lifealpha.app

Every change goes through staging first. Nothing is edited directly on `main`.

| Step | Where | What happens |
|---|---|---|
| 1. Change | `staging` branch in this repository | All edits are committed here. |
| 2. Automatic tests | GitHub Actions ("Tests") | Run on every push: sign-up, sign-in, log out, privacy between users, admin page, imports, backup, categories, layout and progress. |
| 3. Preview | **https://staging.lifealpha.app** (repository `lifealpha-staging`) | `scripts/publish-staging.sh` publishes the staging branch there for a hands-on check. |
| 4. Release | Pull request `staging` → `main` | Can only be merged when the tests pass. Merging publishes to **https://lifealpha.app**. |

## Two separate environments

| | Live | Staging |
|---|---|---|
| Address | lifealpha.app | staging.lifealpha.app |
| Code | `main` branch | `staging` branch |
| Accounts and data | Firebase project `time-ledger-aa538` | Firebase project `time-ledger-staging` |

The site picks its Firebase project from the address it is opened at (see `firebase-config.js`), so testing on staging can never touch real accounts or data. Staging shows a red **STAGING** bar at the bottom of every page.

Staging also has a **Comment** button (`staging-comments.js`): click a section and write what should change. The live site never loads it.

## What lives where

- **GitHub:** all code, every update and its full history, the tests, and both websites.
- **Firebase:** only sign-in and each user's private data. Access rules are in `firestore.rules`.

## Running the tests yourself

```
pip install playwright cryptography
python -m playwright install chromium
python tests/run_tests.py
```

The tests use generated sample data only. They never use real accounts.
