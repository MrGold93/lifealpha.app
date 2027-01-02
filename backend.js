// LifeAlpha sign-in and storage, on Firebase Authentication + Cloud Firestore.
// Each user's time data lives at users/{uid}/private/ledger and only that user can read it.
// users/{uid} holds account details and summary counts, readable by the user and admins.
import { firebaseConfig, ADMIN_EMAILS, environment, SECOND_STEP, APP_CHECK_KEY } from './firebase-config.js';
import { askCode } from './second-step.js';
import { savedByYear } from './by-year.js';
export { environment };

// Staging shows a fixed banner so it is never mistaken for the live site.
if (environment === 'staging' && typeof document !== 'undefined') {
  const addBanner = () => {
    if (document.getElementById('envBanner')) return;
    const bar = document.createElement('div');
    bar.id = 'envBanner';
    bar.textContent = 'STAGING · test version with test data · the live site is lifealpha.app';
    bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:6px 12px;background:#b4462a;color:#fff;font:600 12px/1.4 system-ui,sans-serif;text-align:center;letter-spacing:.02em;pointer-events:none';
    document.body.append(bar);
    const title = window.lifeLanguage?.source(document.querySelector('title')) ?? document.title;
    if (!title.startsWith('[Staging]')) document.title = '[Staging] ' + title;
  };
  if (document.body) addBanner(); else document.addEventListener('DOMContentLoaded', addBanner);
}

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
export const isAdminEmail = email => ADMIN_EMAILS.includes(String(email || '').toLowerCase());

const ERRORS = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'No account uses this email. Create one instead.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Use at least 10 characters for your password.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/account-exists-with-different-credential': 'This email already signs in another way. Try the other sign-in option.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/requires-recent-login': 'Sign out and in again first, to be sure it is you.',
  'auth/unverified-email': 'Confirm your email address first, with the link we sent you.',
  'auth/invalid-verification-code': 'That code is not right. Wait for the next one and try again.',
  'auth/user-mismatch': 'That is another Google account. Choose the one you use for LifeAlpha.',
  'auth/operation-not-allowed': 'This sign-in option isn\u2019t switched on yet.',
  'permission-denied': 'You don\u2019t have access to this.',
  'unavailable': 'No connection. Check your internet and try again.'
};
export function errorText(error) {
  if (!error) return '';
  if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return '';
  return ERRORS[error.code] || error.message || 'Something went wrong. Try again.';
}

export const RESTORE = ['restore-0', 'restore-1', 'restore-2', 'restore-3', 'restore-before'];
let cached = null;
export async function backend() {
  if (cached) return cached;
  if (new URLSearchParams(location.search).has('demo')) return (cached = (await import('./demo.js')).demoBackend());   // /demo: example data only
  if (window.__ledgerFakeBackend) return window.__byYear ? (cached = savedByYear(window.__ledgerFakeBackend)) : window.__ledgerFakeBackend;   // used only by automated tests
  if (!firebaseConfig) return (cached = { configured: false });

  const [{ initializeApp }, A, F] = await Promise.all([
    import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')
  ]);
  const app = initializeApp(firebaseConfig);
  // App Check: Firebase then answers only this site. It has to start before sign-in and storage.
  if (APP_CHECK_KEY) try {
    const C = await import(SDK + 'firebase-app-check.js');
    C.initializeAppCheck(app, { provider: new C.ReCaptchaEnterpriseProvider(APP_CHECK_KEY), isTokenAutoRefreshEnabled: true });
  } catch (error) { console.warn('App Check did not start', error); }
  // Stay signed in on this device until the user logs out (survives closing the browser).
  let auth;
  try {
    auth = A.initializeAuth(app, {
      persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence],
      popupRedirectResolver: A.browserPopupRedirectResolver
    });
  } catch { auth = A.getAuth(app); }
  const db = F.getFirestore(app);
  const ready = new Promise(resolve => { const off = A.onAuthStateChanged(auth, user => { off(); resolve(user); }); });
  const shape = u => u && {
    uid: u.uid, email: u.email || '', name: u.displayName || '', photo: u.photoURL || '',
    provider: u.providerData[0]?.providerId === 'google.com' ? 'Google' : 'Email and password',
    verified: u.emailVerified, created: u.metadata.creationTime ? new Date(u.metadata.creationTime).toISOString() : ''
  };
  // Any sign-in of an account with a second step stops with an error that knows how to go on: ask for the code, then finish.
  const signingIn = async work => {
    try { return await work(); }
    catch (error) {
      if (error.code !== 'auth/multi-factor-auth-required') throw error;
      const resolver = A.getMultiFactorResolver(auth, error), app = resolver.hints.find(hint => hint.factorId === A.TotpMultiFactorGenerator.FACTOR_ID);
      if (!app) throw error;
      return askCode(code => resolver.resolveSignIn(A.TotpMultiFactorGenerator.assertionForSignIn(app.uid, code)));
    }
  };
  // Copies of the ledger to go back to: one a week, the last four, and one from before an import or a restore.
  const restoreRef = (uid, name) => F.doc(db, 'users', uid, 'private', name);
  const ledgerRef = uid => F.doc(db, 'users', uid, 'private', 'ledger');

  cached = savedByYear({
    configured: true,
    async currentUser() { await ready; return shape(auth.currentUser); },
    onUser(callback) { return A.onAuthStateChanged(auth, u => callback(shape(u))); },
    async signInGoogle() {
      const provider = new A.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      return shape((await signingIn(() => A.signInWithPopup(auth, provider))).user);
    },
    async signUp(name, email, password) {
      const cred = await A.createUserWithEmailAndPassword(auth, email, password);
      if (name) await A.updateProfile(cred.user, { displayName: name });
      try { await A.sendEmailVerification(cred.user); } catch { /* optional */ }
      return shape(auth.currentUser);
    },
    async signIn(email, password) { return shape((await signingIn(() => A.signInWithEmailAndPassword(auth, email, password))).user); },
    resetPassword: email => A.sendPasswordResetEmail(auth, email),
    signOut: () => A.signOut(auth),
    // The second step: on or off, a new key for an authenticator app, and the first code from it. null when the project does not have it.
    secondStep: SECOND_STEP ? {
      on: () => A.multiFactor(auth.currentUser).enrolledFactors.length > 0,
      async start() {
        const secret = await A.TotpMultiFactorGenerator.generateSecret(await A.multiFactor(auth.currentUser).getSession());
        return { key: secret.secretKey, link: secret.generateQrCodeUrl(auth.currentUser.email, 'LifeAlpha'),
          finish: code => A.multiFactor(auth.currentUser).enroll(A.TotpMultiFactorGenerator.assertionForEnrollment(secret, code), 'Authenticator app') };
      },
      async stop() { const user = A.multiFactor(auth.currentUser); for (const factor of [...user.enrolledFactors]) await user.unenroll(factor); }
    } : null,
    // Deletes everything of this person. Firebase only allows it right after a sign-in, so that comes first: when it fails, nothing is gone.
    async deleteAccount(password) {
      const user = auth.currentUser;
      if (user.providerData[0]?.providerId === 'google.com') await signingIn(() => A.reauthenticateWithPopup(user, new A.GoogleAuthProvider()));
      else await signingIn(() => A.reauthenticateWithCredential(user, A.EmailAuthProvider.credential(user.email, password)));
      await F.deleteDoc(ledgerRef(user.uid));
      for (const name of RESTORE) await F.deleteDoc(restoreRef(user.uid, name));
      await F.deleteDoc(F.doc(db, 'users', user.uid));
      await A.deleteUser(user);
    },
    async loadLedger(uid) { const snap = await F.getDoc(ledgerRef(uid)); return snap.exists() ? snap.data() : null; },
    saveLedger: (uid, data) => F.setDoc(ledgerRef(uid), { ...data, updatedAt: F.serverTimestamp() }, { merge: true }),
    // Reads and saves in one step: when somebody else saves in between, Firestore starts again with what is there now.
    changeLedger: (uid, change) => F.runTransaction(db, async step => {
      const snap = await step.get(ledgerRef(uid)), data = change(snap.exists() ? snap.data() : null);
      if (data) step.set(ledgerRef(uid), { ...data, updatedAt: F.serverTimestamp() }, { merge: true });
    }),
    async loadRestorePoints(uid) {
      const found = await Promise.all(RESTORE.map(async name => { const snap = await F.getDoc(restoreRef(uid, name)); return snap.exists() ? { ...snap.data(), name } : null; }));
      return found.filter(Boolean);
    },
    saveRestorePoint: (uid, name, data) => F.setDoc(restoreRef(uid, name), data),
    saveProfile: (uid, data) => F.setDoc(F.doc(db, 'users', uid), { ...data, lastActive: F.serverTimestamp() }, { merge: true }),
    // Lets the admin read Google Analytics on the Admin page. Asks for the Google account again, only reads, and the pass ends after an hour.
    async analyticsToken() {
      if (!isAdminEmail(auth.currentUser?.email)) throw { code: 'permission-denied' };
      if (!auth.currentUser.providerData.some(p => p.providerId === 'google.com')) throw new Error('Sign in to LifeAlpha with Google first, then connect.');
      const provider = new A.GoogleAuthProvider(); provider.addScope('https://www.googleapis.com/auth/analytics.readonly');
      return A.GoogleAuthProvider.credentialFromResult(await signingIn(() => A.reauthenticateWithPopup(auth.currentUser, provider))).accessToken;
    },
    // The bell curve of the ranks: one for everyone, set on the Admin page.
    async loadRankCurve() { const snap = await F.getDoc(F.doc(db, 'settings', 'ranks')); return snap.exists() ? snap.data() : null; },
    saveRankCurve: curve => F.setDoc(F.doc(db, 'settings', 'ranks'), curve),
    // The setup new accounts start with: one for everyone, set on the Admin page.
    async loadSetup() { const snap = await F.getDoc(F.doc(db, 'settings', 'setup')); return snap.exists() ? JSON.parse(snap.data().setup) : null; },
    saveSetup: setup => F.setDoc(F.doc(db, 'settings', 'setup'), { setup: JSON.stringify(setup), savedAt: F.serverTimestamp() }),
    checkAccess: async uid => (await import('./access-check.js')).checkAccess(F, db, uid),
    rulesPage: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`,
    async listUsers() {
      const result = await F.getDocs(F.collection(db, 'users'));
      return result.docs.map(d => { const v = d.data(); return { uid: d.id, ...v, lastActive: v.lastActive?.toDate?.().toISOString() || '' }; });
    }
  });
  return cached;
}
