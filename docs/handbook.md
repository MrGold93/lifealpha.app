# LifeAlpha handbook

How LifeAlpha is run: releases, incidents, data, costs, features and looks. How branches and versions work is in [WORKFLOW.md](../WORKFLOW.md).

## What LifeAlpha is for

A person understands where their time goes and improves the week they live, without paying for it with sleep, health or the people who matter to them.

**For** everyone who wants to improve their time, not one profession.

| | What is measured | Where it is seen |
|---|---|---|
| Outcome 1 | Share of the own weekly goals that were reached | Insights, How close you came to your goals |
| Outcome 2 | What got done of what mattered that day | Insights, What got done |
| Outcome 3 | People who come back after 7 and 30 days | Admin page, Growth |
| Guardrail 1 | Nights that reach the own sleep goal do not go down | Insights, Sleep |
| Guardrail 2 | Good family time and rest in the weekly review do not go down | Insights, Review |

Not wanted, even if it brings more use: advice to sleep less, streaks that punish a day off, pressure to share, and numbers about a person that they did not ask for.

The daily rating stays as the owner defined it: sleep takes points, as in the first spreadsheet. The goals above are what protects sleep.

## Before every release

1. Every version in the release was approved on its own, at the commit that is released.
2. The tests passed on GitHub: end-to-end, and the access rules.
3. The daily rating of old days is the same as before. `test_reliability` calculates ten years on its own and compares.
4. A new thing the Admin page can see is in the table in `privacy.html`.
5. New texts are translated, or knowingly left in English.
6. The release was opened on a phone and a computer on staging.
7. The job "Pictures" on GitHub was opened: every page that looks different was meant to change.
8. After the release: open lifealpha.app, sign in, and check that the footer shows the new version and "Saved".

## When something goes wrong

| What happens | First step | Then |
|---|---|---|
| The live site does not open or shows an error | Revert the release commit on `main`. The site is back within minutes. | Repeat the mistake as a test, fix it on a version branch, release again. |
| Someone's days are gone or wrong | Ask them not to log anything. Profile, **Go back to an earlier copy**. | Weekly copies reach four weeks back. A downloaded backup or an older copy of the page can be imported too. |
| Saving fails for everyone | Check the [Firebase status](https://status.firebase.google.com) and the daily quota in the Firebase console. | Entries wait in each browser and are sent later. Nobody has to type again. |
| Data was readable by the wrong person | Publish rules that close everything: `allow read, write: if false;` | Find out who was affected and since when. The EU's data protection law can require a report to the authority within 72 hours. |
| An account of an administrator is taken over | Remove the address from `firestore.rules` and `firebase-config.js`, and change the password. | Check the common settings (ranks, starting setup). |

Write down each incident: when, what people noticed, the cause, and the test that now catches it.

## Making two-factor sign-in available

Everyone has the switch in Profile, and it is off by default. It can't be used until the Firebase project offers codes from an authenticator app and `SECOND_STEP` in `firebase-config.js` is `true`. First for staging (`time-ledger-staging`), then for the live project:

1. [Firebase console](https://console.firebase.google.com), Authentication, Settings: upgrade to Identity Platform. On the free plan it then allows 3,000 active people a day; on the paid plan 50,000 a month are free ([Google's limits](https://firebase.google.com/docs/auth)).
2. Open [Cloud Shell](https://shell.cloud.google.com), with the owner's Google account, and paste this with the project's ID in the first line:

   ```
   P=time-ledger-staging
   curl -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/$P/config?updateMask=mfa" \
     -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "Content-Type: application/json" -H "X-Goog-User-Project: $P" \
     -d '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":5}}]}}'
   ```

   The answer shows `"state": "ENABLED"`. This is the way [Google describes](https://firebase.google.com/docs/auth/web/totp-mfa).
3. Set `SECOND_STEP` for that project to `true`, sign in with a test account, switch it on, sign out and in again, and switch it off.

It works only for confirmed email addresses. When someone loses their phone and their key, an administrator removes the second factor in the Firebase console, after making sure who is asking.

## From visitor to returning user

The Admin page, Growth (`growth.js`), shows the way from a first visit to a habit. Only the administrator can open it, and it holds totals only.

| Figure | Counted as | From |
|---|---|---|
| Visitors, sources, assessment, demo, sign-up | People who did it at least once in the period | Google Analytics, only who accepted it |
| New accounts, first full day, 7 full days | Accounts that joined in the period, and their full days until today. Imported days count too. | List of accounts |
| Day 1, 7 and 30 | A visit on that day after joining **or later**, among accounts for which that day is over | Day of joining and last visit |
| Active | Last visit within 24 hours, 7 days or 30 days | Last visit |
| Cost per activated user | The amount typed in, divided by new accounts with a first full day | Kept in that browser |

Visitors and accounts are never divided by each other, because Google does not see people who decline. The list of accounts keeps only the last visit, so it can't say who was active in an earlier month or on exactly day 7.

To see visitors there, once for the live project:

1. Switch on the [Google Analytics Data API](https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com?project=time-ledger-aa538). It [costs nothing](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas), within its daily limits.
2. Copy the property ID from Google Analytics, Admin, Property details: a number, not the ID that starts with G-.
3. Open Admin, Growth, type it in and press Connect. Google can warn that it has not checked the app, because it asks to read Analytics. It is your own app.

## How long data is kept

| Data | Kept |
|---|---|
| Time log, goals, settings | Until the person deletes the account |
| Weekly copies | Four weeks, plus one from before the last import |
| Account and summary counts | Until the person deletes the account |
| Feedback, logging time, errors | Until the account is deleted. The last two go as soon as sharing is switched off. |

## What it costs

LifeAlpha runs on the free plans of GitHub Pages and Firebase. Firestore gives [50,000 reads and 20,000 writes a day and 1 GiB of storage for free](https://firebase.google.com/docs/firestore/pricing), and then costs [0.03 USD per 100,000 reads and 0.09 USD per 100,000 writes](https://cloud.google.com/firestore/pricing) (looked up in December 2026).

The Admin page, Use, shows this estimate for the people who are active now (`costs.js`).

An estimate, assuming that an active person opens the app three times a day, saves ten times (one read and two writes each) and needs 0.6 MB with copies:

| Active people a day | Reads a day | Writes a day | Database a month |
|---|---|---|---|
| 100 | 2,500 | 2,200 | free |
| 1,000 | 25,000 | 22,000 | under 1 USD |
| 10,000 | 250,000 | 220,000 | about 7 USD, and about 1 USD for 6 GB of storage |

Not included: data transfer above 10 GiB a month, a domain, email, and anything for support or marketing. Measure the real numbers in the Firebase console before relying on this table.

**Alerts to set in the Google Cloud console:** a budget of 5 USD a month with mails at 50%, 90% and 100%, and an alert when daily writes pass 15,000.

**Before charging money:** GitHub Pages is [not meant for commercial online services, nor for sending passwords](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), and has a soft limit of 100 GB of traffic a month. Firebase Hosting is a natural next home, and it can also send security headers, which GitHub Pages cannot.

## Moving to Firebase Hosting

`firebase.json` is ready. It leaves out tests and documents, and sends headers that GitHub Pages cannot: the site can't be shown inside another page, the browser loads code only from LifeAlpha and Google, and connections are always encrypted. The tests open the app with these headers.

1. `npm install -g firebase-tools`, `firebase login`, then `firebase deploy --only hosting --project time-ledger-staging`. Sign in there with Google and with a password, and look at the browser console: nothing may be blocked.
2. Do the same for the live project, on its `web.app` address first.
3. Firebase console, Hosting: add `lifealpha.app` and `www.lifealpha.app`, and put the records it shows into the domain's DNS. The old address works until they arrive.
4. Authentication, Settings, Authorised domains: check that `lifealpha.app` is still there.
5. Way back: put the old DNS records back. Nothing on GitHub Pages is removed.

## Security that needs the owner

The code is ready for all of these. Each works for staging and for the live project on its own, so try staging first.

1. **Publish the stricter database rules.** Admin, Access says whether this is done, for the site it is opened on. Firebase console, Firestore, Rules: paste `firestore.rules` and publish. An account can then write only the fields the site uses, and only its own email address. Way back: the console keeps the earlier rules.
2. **Allow the site's key only on the site.** [Google Cloud console](https://console.cloud.google.com/apis/credentials), Credentials, the browser key: under website restrictions, add `lifealpha.app/*`, `www.lifealpha.app/*` and the project's `firebaseapp.com/*`. For staging, use the staging address.
3. **Longer passwords.** Firebase console, Authentication, Settings, Password policy: at least 10 characters. The site asks for 10 already; this makes Firebase refuse shorter ones too.
4. **App Check**, so that Firebase answers only this site. In the Google Cloud console, create a reCAPTCHA Enterprise key of the type Web, without a checkbox, for the site's address. In the Firebase console, App Check, register the web app with it, and put the key in `APP_CHECK_KEY` in `firebase-config.js`. Watch the requests in the console for a week. Only then enforce it for Firestore and Authentication: until everyone has the new version, enforcing would lock people out. Add reCAPTCHA to the privacy page first. [Google's guide](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
5. **The accounts behind the site.** Two-factor sign-in for the Google and GitHub accounts that can change LifeAlpha, and for the domain.

## Which features stay

Every feature answers at least one question: How am I doing? Why? What should I change? Is it working?

- **New:** write down the question it answers and how to see that it is used. Without both, it waits.
- **Kept:** used by at least one in ten active people in a month, or needed for data, privacy or accessibility.
- **Simplified or removed:** under that for two months in a row. First hide it behind Customize layout, then remove it one release later. Logged data is never removed with a feature.

A wish goes into the register with its question, the number of people who asked, and the effort. The highest number of people per day of work goes first.

## Looks

| Colour | Used for |
|---|---|
| Green `#24664e`, `#2f7d59` | Main actions, productive time, better |
| Mint `#cce7b3` | Highlights on dark green |
| Orange `#c96f3b` | Do less |
| Red `#d92b2b` | Only: over a limit, short of a goal, deleting |
| Purple `#a02bd4` | Improved against the period before |
| Amber `#c9962d` | XP, medals, milestones |

- Activities take the colour of their category, and it is the same in every graph.
- Georgia for page titles and big numbers in words, the system font for everything else.
- Cards have 16 px corners, 18 px between them, and one title that says what the card answers.
- Empty state: one sentence that says what is missing and how many days it takes.
- Every graph has a text for screen readers, and never says something by colour alone.
