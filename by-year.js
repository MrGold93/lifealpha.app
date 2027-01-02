// How an account keeps its logged days: one text per year beside the rest of the state, so that a change today does not send ten years again.
// The pages know nothing of it. They load and save one state with every day in it, and this file splits and joins it.
const yearOf = day => new Date(day * 86400000).getUTCFullYear();

// What the account holds, as one state. A state with days of its own was written by a page of an earlier version.
// Those days count, and the years fill in what that page may not have known.
export function joined(record) {
  if (!record?.years) return record;
  const { years, ...rest } = record, state = JSON.parse(record.state || '{}');
  state.slots = Object.assign({}, ...Object.values(years).map(text => JSON.parse(text)), state.slots);
  return { ...rest, state: JSON.stringify(state) };
}

// One state as the account keeps it: { state without days, years: { 2026: text } }.
export function split(text) {
  const state = JSON.parse(text), years = {};
  for (const [day, slots] of Object.entries(state.slots ?? {})) (years[yearOf(day)] ??= {})[day] = slots;
  state.slots = null;   // keeps its place, so that joining gives the same text again
  return { state: JSON.stringify(state), years: Object.fromEntries(Object.entries(years).map(([year, days]) => [year, JSON.stringify(days)])) };
}

export function savedByYear(backend) {
  const known = {};   // the years as the account holds them
  // What to send: the state, and only the years that changed.
  const changes = (data, before) => {
    const { state, years } = split(data.state);
    for (const year of Object.keys(before)) years[year] ??= '{}';   // its last day was cleared
    const changed = Object.fromEntries(Object.entries(years).filter(([year, text]) => text !== before[year]));
    // Without a changed year the field is left out: an empty one would remove every year from the account.
    return { years, data: { ...data, state, ...(Object.keys(changed).length ? { years: changed } : {}) } };
  };
  return Object.assign(Object.create(backend), {
    async loadLedger(uid) {
      const record = await backend.loadLedger(uid);
      known[uid] = record?.years ?? {};
      return joined(record);
    },
    async saveLedger(uid, data) {
      if (data.state === undefined) return backend.saveLedger(uid, data);
      const sent = changes(data, known[uid] ?? (await backend.loadLedger(uid))?.years ?? {});
      await backend.saveLedger(uid, sent.data);
      known[uid] = sent.years;
    },
    async changeLedger(uid, change) {
      let years;
      await backend.changeLedger(uid, record => {
        const data = change(joined(record)); years = record?.years ?? {};
        if (data?.state === undefined) return data;
        const sent = changes(data, years); years = sent.years; return sent.data;
      });
      known[uid] = years;
    }
  });
}
