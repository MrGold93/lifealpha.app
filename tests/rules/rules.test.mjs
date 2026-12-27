// Checks firestore.rules in Google's own emulator: who can read and write what. Nothing here reaches a real account.
// cd tests/rules && npm install && cp ../../firestore.rules . && npm test
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'

const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8')
const admin = rules.match(/token\.email in \['([^']+)'/)[1]
const env = await initializeTestEnvironment({ projectId: 'demo-lifealpha', firestore: { rules, host: '127.0.0.1', port: 8181 } })
const as = (uid, email, verified = true) => env.authenticatedContext(uid, { email, email_verified: verified }).firestore()
const ana = as('ana', 'ana@example.com'), ben = as('ben', 'ben@example.com'), boss = as('boss', admin), pretender = as('x', admin, false), nobody = env.unauthenticatedContext().firestore()
const ledger = (db, uid) => doc(db, 'users', uid, 'private', 'ledger'), profile = (db, uid) => doc(db, 'users', uid), setting = db => doc(db, 'settings', 'ranks')

await env.withSecurityRulesDisabled(async context => {
  const db = context.firestore()
  await setDoc(doc(db, 'users', 'ana', 'private', 'restore-1'), { days: 9 }); await setDoc(ledger(db, 'ana'), { state: 'x' }); await setDoc(profile(db, 'ana'), { name: 'Ana' }); await setDoc(setting(db), { middle: 90 })
})
const checks = [
  ['the owner reads the own time log', assertSucceeds, () => getDoc(ledger(ana, 'ana'))],
  ['the owner writes the own time log', assertSucceeds, () => setDoc(ledger(ana, 'ana'), { state: 'y' })],
  ['another account cannot read it', assertFails, () => getDoc(ledger(ben, 'ana'))],
  ['another account cannot write it', assertFails, () => setDoc(ledger(ben, 'ana'), { state: 'z' })],
  ['another account cannot delete it', assertFails, () => deleteDoc(ledger(ben, 'ana'))],
  ['the admin cannot read a time log', assertFails, () => getDoc(ledger(boss, 'ana'))],
  ['the admin cannot write a time log', assertFails, () => setDoc(ledger(boss, 'ana'), { state: 'z' })],
  ['a visitor reads nothing', assertFails, () => getDoc(ledger(nobody, 'ana'))],
  ['the owner reads the own profile', assertSucceeds, () => getDoc(profile(ana, 'ana'))],
  ['the owner writes the own profile', assertSucceeds, () => setDoc(profile(ana, 'ana'), { name: 'Ana', stats: { fullDays: 3 } })],
  ['the owner cannot show another email address', assertFails, () => setDoc(profile(ana, 'ana'), { email: admin }, { merge: true })],
  ['the owner writes what the site writes', assertSucceeds, () => setDoc(profile(ana, 'ana'), { email: 'ana@example.com', name: 'Ana', photo: '', provider: 'Google', createdAt: '', stats: {}, lastActive: 1, usage: null, errors: [], feedback: {}, away: {} }, { merge: true })],
  ['the owner cannot add fields of their own', assertFails, () => setDoc(profile(ana, 'ana'), { admin: true }, { merge: true })],
  ['a new account cannot start with fields of its own', assertFails, () => setDoc(profile(ben, 'ben'), { name: 'Ben', admin: true })],
  ['a new account starts as the site does it', assertSucceeds, () => setDoc(profile(ben, 'ben'), { email: 'ben@example.com', name: 'Ben' }, { merge: true })],
  ['the owner keeps a copy to go back to', assertSucceeds, () => setDoc(doc(ana, 'users', 'ana', 'private', 'restore-2'), { days: 3 })],
  ['the owner reads the own copies', assertSucceeds, () => getDocs(collection(ana, 'users', 'ana', 'private'))],
  ['another account cannot read a copy', assertFails, () => getDoc(doc(ben, 'users', 'ana', 'private', 'restore-1'))],
  ['another account cannot list the time log and copies', assertFails, () => getDocs(collection(ben, 'users', 'ana', 'private'))],
  ['another account cannot delete a copy', assertFails, () => deleteDoc(doc(ben, 'users', 'ana', 'private', 'restore-1'))],
  ['the admin cannot read a copy', assertFails, () => getDoc(doc(boss, 'users', 'ana', 'private', 'restore-1'))],
  ['the admin cannot list the time log and copies', assertFails, () => getDocs(collection(boss, 'users', 'ana', 'private'))],
  ['the admin cannot search the time logs of everyone', assertFails, () => getDocs(collectionGroup(boss, 'private'))],
  ['a visitor lists nothing', assertFails, () => getDocs(collection(nobody, 'users'))],
  ['no other documents beside the time log', assertFails, () => setDoc(doc(ana, 'users', 'ana', 'private', 'anything'), { a: 1 })],
  ['another account cannot read a profile', assertFails, () => getDoc(profile(ben, 'ana'))],
  ['another account cannot write a profile', assertFails, () => setDoc(profile(ben, 'ana'), { name: 'Ben' })],
  ['another account cannot list the accounts', assertFails, () => getDocs(collection(ben, 'users'))],
  ['the admin lists the accounts', assertSucceeds, () => getDocs(collection(boss, 'users'))],
  ['the admin cannot change a profile', assertFails, () => setDoc(profile(boss, 'ana'), { name: 'Boss' })],
  ['the admin address without a confirmed email gets nothing', assertFails, () => getDocs(collection(pretender, 'users'))],
  ['every account reads the common settings', assertSucceeds, () => getDoc(setting(ben))],
  ['a visitor does not', assertFails, () => getDoc(setting(nobody))],
  ['only the admin changes them', assertFails, () => setDoc(setting(ben), { middle: 1 })],
  ['the admin changes them', assertSucceeds, () => setDoc(setting(boss), { middle: 95 })],
  ['anything else is closed', assertFails, () => setDoc(doc(ana, 'other', 'thing'), { a: 1 })],
  ['the owner deletes the own time log', assertSucceeds, () => deleteDoc(ledger(ana, 'ana'))],
  ['the owner deletes the own profile', assertSucceeds, () => deleteDoc(profile(ana, 'ana'))]
]
let failed = 0
for (const [name, expect, act] of checks) try { await expect(act()); console.log('ok   ' + name) } catch (error) { failed++; console.log('FAIL ' + name + ': ' + error.message) }
await env.cleanup()
// The checks must notice a mistake: with rules that let every account in, someone else can read the time log.
const open = rules.replace('allow read, delete: if isOwner(uid);', 'allow read, delete: if signedIn();')
const weak = await initializeTestEnvironment({ projectId: 'demo-lifealpha-open', firestore: { rules: open, host: '127.0.0.1', port: 8181 } })
try {
  if (open === rules) throw new Error('the line to change is not in the rules')
  await assertSucceeds(getDoc(ledger(weak.authenticatedContext('ben', { email: 'ben@example.com' }).firestore(), 'ana')))
  console.log('ok   a mistake in the rules would be noticed')
} catch (error) { failed++; console.log('FAIL a mistake in the rules would be noticed: ' + error.message) }
await weak.cleanup()
console.log(`${checks.length + 1 - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
