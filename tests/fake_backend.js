// In-browser stand-in for Firebase used by the automated tests.
// It enforces the same access rules as firestore.rules: users read and write only their own ledger,
// and only the admin may list accounts.
(() => {
  const L = localStorage, get = (k, d) => JSON.parse(L.getItem(k) || JSON.stringify(d)), put = (k, v) => L.setItem(k, JSON.stringify(v));
  const ADMIN = window.__TEST_ADMIN__;
  const err = code => Object.assign(new Error(code), { code });
  // Tests start with a plain setup, so that they don't depend on the look new accounts get. window.__builtInSetup asks for the real one.
  const plainSetup = { format: 'lifealpha-setup', layout: { theme: 'original', density: 'comfortable', locked: true, sections: [] }, state: {} };
  const me = () => { const uid = L.getItem('fake:session'); return uid ? Object.values(get('fake:accounts', {})).find(a => a.uid === uid) : null; };
  const shape = a => a && { uid: a.uid, email: a.email, name: a.name, photo: '', provider: a.provider, verified: a.verified, created: a.created };
  const listeners = [];
  const login = a => { L.setItem('fake:session', a.uid); listeners.forEach(f => f(shape(a))); return shape(a); };
  const db = () => get('fake:db', {}), save = d => put('fake:db', d);
  window.__ledgerFakeBackend = {
    configured: true,
    async currentUser() { return shape(me()); },
    onUser(cb) { listeners.push(cb); return () => {}; },
    async signUp(name, email, pw) {
      const accounts = get('fake:accounts', {});
      if (accounts[email]) throw err('auth/email-already-in-use');
      if (pw.length < 6) throw err('auth/weak-password');
      const a = { uid: 'u' + Math.random().toString(36).slice(2, 9), email, pw, name, provider: 'Email and password', verified: false, created: new Date().toISOString() };
      accounts[email] = a; put('fake:accounts', accounts); return login(a);
    },
    async signIn(email, pw) { const a = get('fake:accounts', {})[email]; if (!a || a.pw !== pw) throw err('auth/invalid-credential');
      if (a.step) await (await import(new URL('/second-step.js', location))).askCode(async code => { if (code !== '123456') throw err('auth/invalid-verification-code'); });
      return login(a); },
    async signInGoogle() {
      const email = window.__fakeGoogleEmail; const accounts = get('fake:accounts', {});
      const a = accounts[email] || { uid: 'g' + Math.random().toString(36).slice(2, 9), email, name: 'Google User', provider: 'Google', verified: true, created: new Date().toISOString() };
      accounts[email] = a; put('fake:accounts', accounts); return login(a);
    },
    async resetPassword() {},
    // The second step, when a test asks for it. The right code is always 123456.
    get secondStep() {
      const change = on => { const u = me(), accounts = get('fake:accounts', {}); accounts[u.email].step = on; put('fake:accounts', accounts); };
      return L.getItem('fake:secondStep') ? { on: () => !!me()?.step, start: async () => ({ key: 'ABCDEFGH23456789', link: 'otpauth://totp/LifeAlpha', finish: async code => { if (code !== '123456') throw err('auth/invalid-verification-code'); change(true); } }), stop: async () => change(false) } : null;
    },
    async signOut() { L.removeItem('fake:session'); listeners.forEach(f => f(null)); },
    async deleteAccount(password) {
      const u = me(), accounts = get('fake:accounts', {}), d = db();
      if (u.pw && u.pw !== password) throw err('auth/invalid-credential');
      delete d['ledger/' + u.uid]; for (const k of Object.keys(d)) if (k.startsWith('restore/' + u.uid)) delete d[k]; delete d['user/' + u.uid]; delete accounts[u.email];
      save(d); put('fake:accounts', accounts); L.removeItem('fake:session');
    },
    async loadLedger(uid) { const u = me(); if (!u || u.uid !== uid) throw err('permission-denied'); return db()['ledger/' + uid] || null; },
    async saveLedger(uid, data) { const u = me(); if (!u || u.uid !== uid) throw err('permission-denied'); const d = db(); const had = d['ledger/' + uid] || {}; d['ledger/' + uid] = { ...had, ...data, ...(data.years && Object.keys(data.years).length ? { years: { ...had.years, ...data.years } } : {}) }; save(d); },   // like Firestore: a map is merged, an empty one replaces
    // Like a transaction of Firestore: when somebody saved in between, it starts again. window.__slowSave: how long reading and saving are apart.
    async changeLedger(uid, change) {
      for (;;) {
        const record = await this.loadLedger(uid), seen = JSON.stringify(record), data = change(record);
        if (window.__slowSave) await new Promise(done => setTimeout(done, window.__slowSave));
        if (JSON.stringify(db()['ledger/' + uid] || null) !== seen) continue;
        if (data) await this.saveLedger(uid, data);
        return;
      }
    },
    async loadRestorePoints(uid) { const u = me(); if (!u || u.uid !== uid) throw err('permission-denied'); return Object.entries(db()).filter(([k]) => k.startsWith('restore/' + uid + '/')).map(([k, v]) => ({ ...v, name: k.split('/')[2] })); },
    async saveRestorePoint(uid, name, data) { const u = me(); if (!u || u.uid !== uid) throw err('permission-denied'); const d = db(); d['restore/' + uid + '/' + name] = data; save(d); },
    async saveProfile(uid, data) { const u = me(); if (!u || u.uid !== uid) throw err('permission-denied'); const d = db(); d['user/' + uid] = { ...(d['user/' + uid] || {}), ...data, lastActive: new Date().toISOString() }; save(d); },
    async analyticsToken() { const u = me(); if (!u || u.email !== ADMIN || !u.verified) throw err('permission-denied'); return 'fake-pass'; },
    async loadRankCurve() { if (!me()) throw err('permission-denied'); return db()['settings/ranks'] || null; },
    async saveRankCurve(curve) { const u = me(); if (!u || u.email !== ADMIN || !u.verified) throw err('permission-denied'); const d = db(); d['settings/ranks'] = curve; save(d); },
    async loadSetup() { if (!me()) throw err('permission-denied'); return db()['settings/setup'] || (/^\/app/.test(location.pathname) && !window.__builtInSetup ? plainSetup : null); },
    async saveSetup(setup) { const u = me(); if (!u || u.email !== ADMIN || !u.verified) throw err('permission-denied'); const d = db(); d['settings/setup'] = setup; save(d); },
    // The real check against a stand-in for Firestore with the rules that are published: the current ones, or those from before 26 December 2026 (fake:oldRules).
    async checkAccess(uid) {
      const { checkAccess } = await import(new URL('/access-check.js', location)), old = L.getItem('fake:oldRules'), log = window.__accessTried = [];
      const go = (what, allowed) => async at => { log.push(what + ' ' + at); if (!allowed(at)) throw err('permission-denied'); };
      const own = at => at.startsWith(uid), known = at => own(at) && !at.includes('access-check');
      const F = { doc: (_, __, ...path) => path.join('/'), getDoc: go('read', own), deleteDoc: go('delete', own), updateDoc: go('update', own), deleteField: () => null,
        setDoc: (at, data) => go('write', old ? own : at => known(at) && !('accessCheck' in data))(at) };
      return checkAccess(F, null, uid); },
    async listUsers() { const u = me(); if (!u || u.email !== ADMIN || !u.verified) throw err('permission-denied');
      return Object.entries(db()).filter(([k]) => k.startsWith('user/')).map(([k, v]) => ({ uid: k.slice(5), ...v })); },
    // test-only: try reading someone else's ledger
    async peek(uid) { return this.loadLedger(uid); }
  };
})();
