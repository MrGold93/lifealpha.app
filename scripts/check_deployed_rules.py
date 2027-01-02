"""Does the staging database follow the reviewed rules? Two made-up accounts try everything on each other.

    python scripts/check_deployed_rules.py

It signs up two accounts on the staging project, tries to read, write, delete and list with each of them and without an account,
and deletes both again. It only ever touches these two accounts, and never the live project: there, the Admin page has its own check.
"""
import json, re, secrets, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
config = re.search(r"const STAGING = \{(.*?)\};", (ROOT / "firebase-config.js").read_text(encoding="utf-8"), re.S)[1]
KEY, PROJECT = (re.search(rf'{name}: "([^"]+)"', config)[1] for name in ("apiKey", "projectId"))
assert PROJECT == "time-ledger-staging", "only the staging project is for made-up accounts"
ACCOUNTS = "https://identitytoolkit.googleapis.com/v1/accounts:"
DATA = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/"
COPIES = ("ledger", "restore-0", "restore-1", "restore-2", "restore-3", "restore-before")

def call(method, url, body=None, token=None):
    """(status, answer)"""
    request = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + token} if token else {})})
    try:
        with urllib.request.urlopen(request, timeout=30) as answer: return answer.status, json.loads(answer.read() or "{}")
    except urllib.error.HTTPError as error: return error.code, json.loads(error.read() or "{}")

def main():
    people, wrong, asked, pool = [], [], [], ThreadPoolExecutor(6)
    def expect(*question): asked.append(pool.submit(answer_to, *question))
    def finish(): [a.result() for a in asked]   # before something that depends on what was asked until now
    def answer_to(name, allowed, method, path, body=None, token=None):
        status, _ = call(method, DATA + path, body, token)
        # 404: allowed, and nothing there. 403: refused. Anything else is no answer.
        if (status in (200, 404)) != allowed or status not in (200, 403, 404): wrong.append(f"{name}: {'allowed' if allowed else 'refused'} expected, got {status}")
    text = {"fields": {"state": {"stringValue": "made up"}}}
    try:
        for _ in range(2):
            email = f"rules-check-{secrets.token_hex(6)}@example.com"
            status, answer = call("POST", ACCOUNTS + "signUp?key=" + KEY, {"email": email, "password": secrets.token_urlsafe(18), "returnSecureToken": True})
            if status != 200: sys.exit(f"Could not sign up a made-up account: {answer.get('error', {}).get('message', status)}")
            people.append((answer["localId"], answer["idToken"], email))
        for (uid, token, email), (_, stranger, _) in (people, people[::-1]):
            profile = {"fields": {"email": {"stringValue": email}, "name": {"stringValue": "Made up"}}}
            expect("owner writes the profile", True, "PATCH", f"users/{uid}", profile, token)
            for name in COPIES: expect(f"owner writes {name}", True, "PATCH", f"users/{uid}/private/{name}", text, token)
            finish()
            for who, other in (("another account", stranger), ("a visitor", None)):
                for name in COPIES:
                    for method, act, body in (("GET", "reads", None), ("PATCH", "writes", text), ("DELETE", "deletes", None)): expect(f"{who} {act} {name}", False, method, f"users/{uid}/private/{name}", body, other)
                for method, act, body in (("GET", "reads", None), ("PATCH", "writes", profile), ("DELETE", "deletes", None)): expect(f"{who} {act} the profile", False, method, f"users/{uid}", body, other)
                expect(f"{who} lists the time log and copies", False, "GET", f"users/{uid}/private?pageSize=1", None, other)
                expect(f"{who} lists the accounts", False, "GET", "users?pageSize=1&mask.fieldPaths=none", None, other)
                expect(f"{who} changes the common settings", False, "PATCH", "settings/rules-check", text, other)
            expect("owner adds another document", False, "PATCH", f"users/{uid}/private/other", text, token)
            expect("owner makes itself an admin", False, "PATCH", f"users/{uid}?updateMask.fieldPaths=admin", {"fields": {"admin": {"booleanValue": True}}}, token)
            expect("owner shows another email address", False, "PATCH", f"users/{uid}?updateMask.fieldPaths=email", {"fields": {"email": {"stringValue": "someone@example.com"}}}, token)
            finish()
            for name in COPIES: expect(f"owner reads {name}", True, "GET", f"users/{uid}/private/{name}", None, token)
        finish()
    finally:
        pool.shutdown(); left = []
        for uid, token, email in people:
            done = [call("DELETE", DATA + f"users/{uid}/private/{name}", token=token)[0] for name in (*COPIES, "other")] + [call("DELETE", DATA + f"users/{uid}", token=token)[0], call("POST", ACCOUNTS + "delete?key=" + KEY, {"idToken": token})[0]]
            if set(done) != {200}: left.append(email)
        print("The made-up accounts are deleted." if not left else "Still there, delete them in the Firebase console: " + ", ".join(left))
    for line in wrong: print("FAIL " + line)
    print(f"{len(asked) - len(wrong)} of {len(asked)} tries on {PROJECT} answered as the reviewed rules say")
    return 1 if wrong or left else 0

if __name__ == "__main__": sys.exit(main())
