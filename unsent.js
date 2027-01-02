// What this window changed and the account does not have yet, kept in the browser until it arrives: also when the page is closed,
// the computer stops or several windows are open. Every window has a place of its own, so that none writes over another.
// An entry is the last state shared with the account (base), the state with the changes, and which save was last on its way.
window.unsentChanges = uid => {
  'use strict'
  const LIST = 'time-ledger-unsent-v1:' + uid, own = Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
  const key = (id, part) => LIST + ':' + id + ':' + part, parts = ['base', 'state', 'sent']
  const ids = () => { try { const list = JSON.parse(localStorage.getItem(LIST) || '[]'); return Array.isArray(list) ? list : [] } catch { return [] } }
  const keep = list => list.length ? localStorage.setItem(LIST, JSON.stringify(list)) : localStorage.removeItem(LIST)
  const drop = gone => { try { for (const id of gone) for (const part of parts) localStorage.removeItem(key(id, part)); keep(ids().filter(id => !gone.includes(id))) } catch { /* storage is off */ } }
  if (!uid) return { note: () => true, sending() {}, done() {}, left: () => [], drop() {}, clear() {} }   // the demo keeps nothing
  return {
    // false when the browser cannot keep it: then only the open page has the changes.
    note(base, state) {
      try {
        if (localStorage.getItem(key(own, 'base')) === null) localStorage.setItem(key(own, 'base'), base)
        localStorage.setItem(key(own, 'state'), state)
        if (!ids().includes(own)) keep([...ids(), own])
        return true
      } catch { return false }
    },
    // A save is on its way and may arrive without an answer. `at` is the moment in it, by which it is recognised.
    sending(at) { try { localStorage.setItem(key(own, 'sent'), String(at)) } catch { /* then the person is asked instead */ } },
    done: () => drop([own]),
    left: () => ids().filter(id => id !== own).map(id => { try { const [base, state, sent] = parts.map(part => localStorage.getItem(key(id, part))); return { id, base, state, sent: Number(sent) || null } } catch { return { id } } }),
    drop: entries => drop(entries.map(entry => entry.id)),
    clear: () => drop(ids())
  }
}
