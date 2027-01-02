// Your performance drivers, in Insights: which habits go with a better daily rating, more productive time on the same day and on
// the next, and more discipline. drivers.js finds the links. This file chooses the results, compares no habit with itself, and
// puts all links of one habit together. Fetched with Insights.
window.lifePerformance = (() => {
'use strict'
// `measure`: what an experiment about this result looks at. `least`: a smaller difference is no advice, in points or in percent.
const results = {
  rating: { name: 'Daily rating', measure: 'rating', least: 1 },
  productive: { name: 'Productive time', measure: 'productive', least: 3 },
  next: { name: 'Productive time the next day', measure: 'productive', least: 3 },
  discipline: { name: 'Discipline points', measure: 'discipline', least: 3 }
}
const SURE = 60   // days on both sides for a high confidence, twice what a comparison needs
const NIGHT = 'In bed before midnight'
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length

// Habits that only count here, next to those of app-insights.js. `own`: the half hours that a habit takes up itself.
const habits = [
  { name: 'Productive work before 09:00', way: 'more', topic: 'early', value: d => d.byNine, own: () => slot => slot < 18 },
  { name: 'Reading before work', way: 'more', value: d => d.readFirst, own: d => slot => slot <= d.firstWork },
  { name: 'Morning routine', way: 'more', points: true, value: d => d.mr ?? NaN, own: () => () => false }
]

// The productive share of the waking hours that the habit leaves, in percent. Hours are not compared: a day has 24 of them,
// so an hour of anything would seem to cost productive time. NaN when less than 4 hours are left.
function productiveRest(day, leaveOut, { slots, productive, asleep }) {
  let good = 0, n = 0
  const text = slots(day)
  for (let i = 0; i < 48; i++) {
    const activity = text.charCodeAt(i) - 65
    if (activity < 0 || asleep(activity) || leaveOut(i, activity)) continue
    n++; good += productive(activity) ? 1 : 0
  }
  return n < 8 ? { share: NaN, hours: 0 } : { share: 100 * good / n, hours: n / 2 }
}
// Without the points a habit earns itself: hours of work are the Focus points, and the morning routine is M.R.
const disciplineRest = (d, factor) => {
  const [a, b] = factor.points ? [d.focus, d.nr] : [d.mr, d.nr]
  return a === null && b === null ? NaN : (a ?? 0) + (b ?? 0)
}

// days: those of the comparisons, with `hours` of productive time · factors: the habits · ratingRest(day, leaveOut)
// Returns one entry for each habit with a clear link: the result it stands out most in, and the others in `also`.
function find(days, factors, context) {
  const { find: links, holds, clearFor } = window.lifeDrivers, all = [...factors, ...habits], strict = clearFor(4 * all.length)
  const byDay = new Map(days.map(d => [d.day, d])), pairs = days.flatMap(next => byDay.has(next.day - 1) ? [{ ...next, before: byDay.get(next.day - 1) }] : [])
  const before = all.filter(f => f.name !== NIGHT).map(f => ({ ...f, value: d => f.value(d.before) }))
  const sets = {
    rating: [days, all, (d, f) => context.ratingRest(d.day, f.own(d)) ?? NaN],
    productive: [days, all, (d, f) => productiveRest(d.day, f.own(d), context).share, strict],
    next: [pairs, before, d => d.hours, strict],
    discipline: [days, all, disciplineRest, strict]
  }
  const found = new Map(), turned = []
  for (const [key, [list, habitsOf, outcome, clear]] of Object.entries(sets)) {
    for (const link of links(list, habitsOf, outcome, clear)) {
      const known = list.filter(d => Number.isFinite(link.factor.value(d))), level = mean(known.map(d => outcome(d, link.factor)).filter(Number.isFinite)) + link.lowMean
      const change = key === 'rating' ? link.difference : level > 0 ? 100 * link.difference / level : 0
      if (Math.abs(change) < results[key].least) continue
      const held = holds(list, link, outcome)
      if (held === false) { turned.push(link.factor.name); continue }
      // What one more day with it, or one less, is worth in hours or points.
      const high = key === 'productive' ? known.filter(d => link.factor.value(d) >= link.side.high) : [], worth = key === 'productive' ? link.difference / 100 * mean(high.map(d => productiveRest(d.day, link.factor.own(d), context).hours)) : link.difference
      const entry = { ...link, factor: all.find(f => f.name === link.factor.name), key, change, held, worth: Math.abs(worth), a: known[0].day, b: known.at(-1).day, sure: held === true && Math.min(link.much, link.little) >= SURE }
      found.set(link.factor.name, [...found.get(link.factor.name) ?? [], entry])
    }
  }
  const list = [...found.values()].map(entries => { const [first, ...also] = entries.sort((a, b) => b.t - a.t); return { ...first, also } }).sort((a, b) => b.t - a.t)
  // Good for one thing and bad for another is no advice.
  const mixed = list.filter(l => l.also.some(other => Math.sign(other.change) !== Math.sign(l.change)))
  return { links: list.filter(l => !mixed.includes(l)), mixed: mixed.length, turned: new Set(turned.filter(name => !found.has(name))).size }
}
// The habits that lack days for a comparison, those closest to it first.
function waiting(days, factors) {
  return [...factors, ...habits].flatMap(factor => {
    const { much, little, needed } = window.lifeDrivers.counts(days, factor), have = Math.min(much, little)
    return have > 0 && have < needed ? [{ factor, have, needed, way: much < little ? 'with' : 'without' }] : []
  }).sort((a, b) => b.have - a.have)
}
const strength = r => Math.abs(r) < .2 ? 'Weak' : Math.abs(r) < .4 ? 'Moderate' : 'Strong'
// What to try: do it, or leave it out.
const trial = (name, { factor, side, change }, one) => change > 0 ? name : factor.hours && side.low > 0 ? `${factor.name}: under ${one(side.high)} h` : `Leave out: ${factor.name}`
// The two lists of the page. `app`: what app-insights.js lends: its texts, its bars and its rules for advice.
function render($,{days,links,mixed,turned},app){
  const {experiments,habitName,element,button,signedHours,dateRange,reportBar,reportRow,one:focusAverageFormat,whole:integers}=app,recent=days.slice(-30);
  const up=links.filter(l=>l.change>0&&app.up(l)),down=links.filter(l=>l.change<0&&app.down(l));
  const more=app.newAdvice(up,4),less=app.newAdvice(down,4),active=window.lifeExperiments.running(experiments,app.today);
  const changeText=({key,change})=>signedHours(change,0)+(key==='rating'?' points':'%');
  const card=(l,up)=>{
    const {factor,side,held,key,also}=l,item=element('li'),head=element('div',undefined,'timing-label'),name=habitName(l),sure=element('span','Confidence: '+(l.sure?'High':'Medium'),'driver-sure');
    item.dataset.finding=factor.name+(up?' +':' -');sure.dataset.sure=String(l.sure);
    head.append(element('span',name),element('strong',changeText(l)));
    const about=element('p',undefined,'driver-result');
    about.append(element('b',results[key].name),...also.flatMap(other=>[element('span',changeText(other)+' '),element('span',results[other.key].name)]),sure);
    item.append(head,about);
    const known=recent.filter(d=>Number.isFinite(factor.value(d))),count=known.filter(d=>factor.value(d)>=side.high).length;
    const step=Math.max(2,Math.round(known.length/8)),aim=up?Math.min(known.length,count+step):Math.max(0,count-step);
    if(known.length){
      const bar=reportBar([[null,count]],aim,known.length),words=count+' of your last '+known.length+' days. '+(aim===count?'Keep it that way.':'Try '+aim+'.');
      bar.dataset.sign=up?'more':'less';bar.setAttribute('role','img');bar.setAttribute('aria-label',words);item.title=words;
      const ends=element('span',undefined,'exec-kr-detail');ends.append(element('span',count+' of '+known.length+' days'),element('span',aim===count?'keep it':'try '+aim));
      item.append(bar,ends);
    }
    // The gain when the next 30 days reach the mark, in the unit of the result.
    const extra=known.length?l.worth*Math.abs(aim-count)/known.length:0,gain=key==='rating'?extra:7*extra,facts=element('dl',undefined,'driver-facts');
    for(const [label,text] of [['Days compared',integers.format(l.much)+' days with, '+integers.format(l.little)+' without'],['Period',dateRange(l.a,l.b)],['Link',strength(l.r)+' · r '+signedHours(l.r)],
      ['Possible gain',gain<.05?'—':'about +'+focusAverageFormat.format(gain)+(key==='rating'?' points a day':key==='discipline'?' points a week':' h a week')]]){
      const row=element('div');row.append(element('dt',label),element('dd',text));facts.append(row);
    }
    const checked=element('small',held?'✓ Checked twice':'Not checked twice yet','driver-checked');
    checked.dataset.held=String(held);checked.title=held?'It points the same way in your latest days and in the days before them.':'Too few days with and without it to look at two separate stretches of time.';
    item.append(facts,checked);
    // From a pattern to a test of one's own, and what an earlier test said.
    const what=trial(name,l,n=>focusAverageFormat.format(n)),own=window.lifeLanguage.translate(what),tried=experiments.findLast(e=>[what,own].includes(e.name));
    const act=element('div',undefined,'driver-try');
    if(tried){
      const r=window.lifeExperiments.result(app.facts,tried);
      act.append(element('small',!r.done?'You are testing this now.':!r.enough?'Tested, with too few full days to tell.':!r.clear?'Tested: no clear difference.':(r.difference>0)===(tried.measure!=='screens')?'Tested: better during these days.':'Tested: worse during these days.'),button('See your experiment','btn',()=>app.show()));
    }else{const text=element('small');text.append(element('span','Experiment'),' ',element('b',what));act.append(text);}
    if(!active&&!tried)act.append(button('Try it for 14 days','btn',()=>{app.start(what,results[key].measure,14);app.show();}));
    item.append(act);return item;
  };
  const none=found=>[element('li',found.length?'Nothing beyond the steps above.':'No clear link yet.','small')];
  $('driversMore').replaceChildren(...(more.length?more.map(l=>card(l,true)):none(up)));
  $('driversLess').replaceChildren(...(less.length?less.map(l=>card(l,false)):none(down)));
  // What cannot be told yet, and how far it is from a comparison.
  const open=waiting(days,app.factors.filter(f=>f.way!=='none')).slice(0,3);
  $('driverWaiting').hidden=!open.length;
  $('driverWaitingList').replaceChildren(...open.map(({factor,have,needed,way})=>reportRow(factor.name,have/needed,have+' of '+needed,way==='with'?'days with it':'days without it')));
  $('driverBusy').hidden=!active||!(more.length||less.length);
  $('driverNote').textContent='The mark is the number of days to try next, and the possible gain is what reaching it would be worth if the link holds. Points: how much higher or lower the rest of these days was rated, without the hours of the activity itself, in all '+integers.format(days.length)+' full days. Productive time: its share of the other waking hours. Discipline: without the points the habit earns itself. Productive time is never listed under Do less. A link is not proof of a cause.';
  $('driverChecked').textContent='Checked twice: the link points the same way in your latest days and, separately, in all days before them. High confidence: checked twice, with 60 days or more on both sides.'+(turned?' Left out because it did not: '+turned+'.':'')+(mixed?' Left out because it helps one result and harms another: '+mixed+'.':'');
}
return { results, habits, find, waiting, strength, trial, productiveRest, render }
})()
