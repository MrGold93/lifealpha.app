// Checks firestore.rules in Google's own emulator: who can read and write what. Nothing here reaches a real account.
// cd tests/rules && npm install && cp ../../firestore.rules . && npm test
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import * as F from 'firebase/firestore'
import { checkAccess } from '../../access-check.js'
const { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc } = F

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
let failed = 0, passed = 0
const say = (name, good, why = '') => { good ? passed++ : failed++; console.log((good ? 'ok   ' : 'FAIL ') + name + (good ? '' : ': ' + why)) }
for (const [name, expect, act] of checks) try { await expect(act()); say(name, true) } catch (error) { say(name, false, error.message) }
await env.cleanup()

// Everyone against everything of an account: who may do what, written down as a whole, so that no combination is forgotten.
// The ledger document holds the days, goals, imports, reviews and layout, the others are the copies to go back to.
const PRIVATE = ['ledger', 'restore-0', 'restore-1', 'restore-2', 'restore-3', 'restore-before']
const everyone = { owner: ['ana', { email: 'ana@example.com', email_verified: true }], other: ['ben', { email: 'ben@example.com', email_verified: true }],
  unconfirmed: ['cat', { email: 'cat@example.com', email_verified: false }], pretender: ['dan', { email: admin, email_verified: false }], boss: ['boss', { email: admin, email_verified: true }], visitor: null }
const places = { ...Object.fromEntries(PRIVATE.map(name => ['private/' + name, db => doc(db, 'users', 'ana', 'private', name)])), 'private/other': db => doc(db, 'users', 'ana', 'private', 'other'),
  deeper: db => doc(db, 'users', 'ana', 'private', 'ledger', 'more', 'x'), profile: db => doc(db, 'users', 'ana') }
const acts = { read: getDoc, create: at => setDoc(at, { name: 'x' }), change: at => setDoc(at, { name: 'y' }, { merge: true }), delete: deleteDoc }
const may = (who, place, act) => {
  if (place === 'deeper') return false
  if (who === 'owner') return place !== 'private/other' || act === 'read' || act === 'delete'
  return who === 'boss' && place === 'profile' && act === 'read'
}
// Which combinations answer differently than they should, with these rules.
async function differences(text, name, wanted = () => true) {
  const env = await initializeTestEnvironment({ projectId: 'demo-' + name, firestore: { rules: text, host: '127.0.0.1', port: 8181 } }), found = []; let tried = 0
  for (const [who, login] of Object.entries(everyone)) {
    const db = (login ? env.authenticatedContext(...login) : env.unauthenticatedContext()).firestore()
    for (const [place, at] of Object.entries(places)) for (const [act, work] of Object.entries(acts)) {
      if (!wanted(who, place, act)) continue
      await env.withSecurityRulesDisabled(context => act === 'create' ? deleteDoc(at(context.firestore())) : setDoc(at(context.firestore()), { name: 'Ana' }))
      let allowed = true
      try { await work(at(db)) } catch (error) { if (error.code !== 'permission-denied') throw error; allowed = false }
      tried++; if (allowed !== may(who, place, act)) found.push(`${who} ${allowed ? 'can' : 'cannot'} ${act} ${place}`)
    }
  }
  await env.cleanup(); return { tried, found }
}
const all = await differences(rules, 'everyone')
say(`everyone against everything: ${all.tried} combinations`, all.tried === 6 * 9 * 4 && !all.found.length, all.found.join(', '))

// The checks must notice a mistake in any of the lines that protect an account.
const mistakes = [
  ['everyone reads the time logs', 'allow read, delete: if isOwner(uid);', 'allow read, delete: if signedIn();'],
  ['the admin reads the time logs', 'allow read, delete: if isOwner(uid);', 'allow read, delete: if isOwner(uid) || isAdmin();'],
  ['everyone writes time logs', "allow create, update: if isOwner(uid) && docId in", 'allow create, update: if signedIn() && docId in'],
  ['everyone reads profiles', 'allow read: if isOwner(uid) || isAdmin();', 'allow read: if signedIn();'],
  ['everyone changes profiles', 'allow update: if isOwner(uid) &&', 'allow update: if signedIn() &&'],
  ['an unconfirmed address is an admin', 'request.auth.token.email_verified == true', 'true'],
  ['a visitor counts as the owner', 'return signedIn() && request.auth.uid == uid;', 'return true;']
]
for (const [i, [name, right, wrong]] of mistakes.entries()) {
  const changed = rules.replace(right, wrong)
  say('noticed: ' + name, changed !== rules && (await differences(changed, 'mistake-' + i, (who, place) => who !== 'owner' && ['private/ledger', 'profile'].includes(place))).found.length > 0, 'not noticed, or the line to change is not in the rules')
}
// The check in Admin gives the right answers, with these rules and with looser ones, and leaves nothing behind.
for (const [name, text, wanted] of [['these rules', rules, '1111111'], ['looser rules', rules.replace(" && docId in ['ledger', 'restore-0', 'restore-1', 'restore-2', 'restore-3', 'restore-before']", '').replaceAll(/ && request\.resource\.data\.\S*(keys|affectedKeys)\(\)\.hasOnly\(profileFields\(\)\)/g, ''), '1111001']]) {
  const env = await initializeTestEnvironment({ projectId: 'demo-admin-' + wanted, firestore: { rules: text, host: '127.0.0.1', port: 8181 } })
  const db = env.authenticatedContext(...everyone.boss).firestore(); await setDoc(profile(db, 'boss'), { name: 'Boss' })
  const got = (await checkAccess(F, db, 'boss')).map(answer => +answer.good).join('')
  const left = [(await getDocs(collection(db, 'users', 'boss', 'private'))).size, JSON.stringify((await getDoc(profile(db, 'boss'))).data())].join()
  say('the check in Admin is right about ' + name, got === wanted && left === '0,{"name":"Boss"}', got + ' ' + left); await env.cleanup()
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
