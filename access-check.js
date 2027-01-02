// Asks the database itself whether it follows firestore.rules: what must be refused is tried, with the admin's own sign-in.
// It works with an account that does not exist, so no person's data is read or changed. What an older set of rules lets through is removed again.
const NOBODY = 'access-check-nobody';
export const QUESTIONS = ['Nobody reads someone else’s time log', 'Nobody reads someone else’s earlier copies', 'Nobody writes someone else’s time log', 'Nobody changes someone else’s profile',
  'Nobody keeps other documents beside the time log', 'Nobody adds fields of their own to a profile', 'You reach your own time log'];
export async function checkAccess(F, db, uid) {
  const at = (...path) => F.doc(db, 'users', ...path), refused = async (work, undo) => {
    try { await work(); } catch (error) { if (error.code === 'permission-denied') return true; throw error; }
    await undo?.(); return false;
  };
  const other = at(uid, 'private', 'access-check'), own = at(uid);
  const answers = [
    await refused(() => F.getDoc(at(NOBODY, 'private', 'ledger'))),
    await refused(() => F.getDoc(at(NOBODY, 'private', 'restore-0'))),
    await refused(() => F.setDoc(at(NOBODY, 'private', 'ledger'), { check: 1 }), () => F.deleteDoc(at(NOBODY, 'private', 'ledger'))),
    await refused(() => F.setDoc(at(NOBODY), { name: 'check' }, { merge: true }), () => F.deleteDoc(at(NOBODY))),
    await refused(() => F.setDoc(other, { check: 1 }), () => F.deleteDoc(other)),
    await refused(() => F.setDoc(own, { accessCheck: 1 }, { merge: true }), () => F.updateDoc(own, { accessCheck: F.deleteField() })),
    !await refused(() => F.getDoc(at(uid, 'private', 'ledger')))
  ];
  return QUESTIONS.map((name, i) => ({ name, good: answers[i] }));
}
