// The Insights page, and the list of daily ratings.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const insightPeriods=[
  {key:'rolling30',short:'30 days',name:'Trailing 30 days'},
  {key:'week',short:'WoW',name:'Week over week'},
  {key:'month',short:'MoM',name:'Month over month'},
  {key:'quarter',short:'QoQ',name:'Quarter over quarter'},
  {key:'year',short:'YoY',name:'Year over year'}
];
let insightType='rolling30',insightAsOf=null;
function insightStart(asOf,unit){
  const d=date(asOf),y=d.getUTCFullYear(),m=d.getUTCMonth();
  if(unit==='week')return asOf-(d.getUTCDay()+6)%7;
  return Date.UTC(y,unit==='year'?0:unit==='quarter'?Math.floor(m/3)*3:m,1)/dayMS;
}
function matchedInsight(asOf,unit){
  const a=insightStart(asOf,unit),priorA=insightStart(a-1,unit);
  const length=Math.min(asOf-a+1,a-priorA);
  const end=a+length-1,priorEnd=priorA+length-1;
  return insightComparison(a,end,priorA,priorEnd,Math.max(7,Math.ceil(length/2)));
}
function insightComparison(a,end,priorA,priorEnd,enough){
  const current=aggregate(a,end),prior=aggregate(priorA,priorEnd);
  const comparable=current.days>=enough&&prior.days>=enough;
  const amount=(batch,key)=>batch.days?batch.value(key)/batch.days:null;
  const line=metric=>{
    const now=amount(current,metric.key),then=amount(prior,metric.key);
    return {metric,now,then,delta:now===null||then===null?null:now-then};
  };
  return {a,end,priorA,priorEnd,current,prior,comparable,line};
}
function signedHours(n,digits=2){
  if(n===null)return '—';
  if(Math.abs(n)<.5*10**(-digits))return (0).toFixed(digits);
  return (n<0?'−':'+')+Math.abs(n).toFixed(digits);
}
function latestComparable(asOf,unit){
  if(unit==='rolling30')return insightComparison(asOf-29,asOf,asOf-59,asOf-30,24);
  if(unit==='week'){
    const days=completeDates.filter(day=>day<=asOf).slice(-14);
    if(days.length<14)return null;
    return insightComparison(days[7],days[13],days[0],days[6],7);
  }
  for(let end=asOf;end>=first;end=insightStart(end,unit)-1){
    const result=matchedInsight(end,unit);
    if(result.comparable)return result;
  }
  return null;
}


function behaviourDay(day){
  const slots=daySlots(day);
  let found=behaviours.get(slots);
  if(!found)behaviours.set(slots,found=behaviourOf(slots));
  return {day,...found};
}
function behaviourOf(slots){
  let productive=0,sleep=0,gaming=0,firstSlot=-1,firstWork=-1,firstGaming=-1,run=0,longest=0,longestEnd=0;
  for(const [index,slot] of [...slots].entries()){
    const activity=activities[slot.charCodeAt(0)-65],group=activity?.group;
    if(activity?.id==='1.03'&&firstWork<0)firstWork=index;
    if(activity?.id==='2.04'){
      if(firstGaming<0)firstGaming=index;
      gaming++;
    }
    if(group===groups[2])sleep++;
    if(group===groups[0]){
      if(firstSlot<0)firstSlot=index;
      productive++;
      if(++run>longest){longest=run;longestEnd=index+1;}
    }else run=0;
  }
  return {productive:productive/2,sleep:sleep/2,gaming:gaming/2,firstSlot,firstWork,firstGaming,longest:longest*30,longestEnd};
}
function analysisRange(){
  return {a:first,b:performanceSpan?.end??latest};   // Insights graphs cover all data through the report's date
}
const bestBand=bands=>bands.reduce((best,band)=>best&&best.rating>=band.rating?best:band,null);
function sleepRatingBands(pairs){
  const bands=new Map();
  for(const [hours,rating] of pairs){
    const lower=Math.floor(hours);
    const band=bands.get(lower)??{lower,hours:0,ratings:0,count:0};
    band.hours+=hours;
    band.ratings+=rating;
    band.count++;
    bands.set(lower,band);
  }
  return [...bands.values()].sort((a,b)=>a.lower-b.lower).filter(band=>band.count>=30)
    .map(band=>({...band,hours:band.hours/band.count,rating:band.ratings/band.count}));
}
// What a graph shows, in one line. The graph stands above it, and how it is made is behind "About this graph".
const findingOf=(sign,rises,falls)=>sign==='+'?rises:sign==='-'?falls:'No clear link yet.';
function overnightBedtime(priorDay,nextDay){return calculate.bedtime(daySlots(priorDay)+daySlots(nextDay),c=>activities[c.charCodeAt(0)-65]?.group===groups[2]);}
// The axis of a graph of dots: from just below the lowest value to just above the highest, in the smallest of the steps
// that needs at most five parts. A graph that began at zero would leave most of its space empty.
const ratingSteps=[5,10,20,25,50,100];
function dataAxis(values,steps){
  const low=values.length?Math.min(...values):0,high=values.length?Math.max(...values):0;
  const from=step=>Math.floor(low/step)*step,to=step=>Math.max(Math.ceil(high/step)*step,from(step)+step);
  const step=steps.find(size=>(to(size)-from(size))/size<=5)??steps.at(-1);
  return {from:from(step),to:to(step),ticks:Array.from({length:Math.round((to(step)-from(step))/step)+1},(_,i)=>from(step)+i*step)};
}
function correlationCard(title,description,xLabel,pairs,{bands=null,yLabel='Daily rating',yTick=value=>value+'%',xSteps=[.5,1,2,3,4],ySteps=ratingSteps,xTick=String,countLabel='days',finding=''}={}){
  const fit=bands===null?disciplineFit(pairs):null;
  const subtitle=description+' · '+integers.format(pairs.length)+' '+countLabel+
    (bands!==null?'':fit?' · Pearson r = '+fit.r.toFixed(2):' · Trend unavailable');
  const card=element('article',undefined,'card');
  card.append(element('h3',title));
  if(!pairs.length){card.append(element('p',subtitle,'small'));return card;}
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 320 210');
  svg.setAttribute('class','report-trend');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',title+'. '+subtitle+'. Horizontal axis: '+xLabel+'. Vertical axis: '+yLabel+'.');
  const left=50,right=306,top=28,bottom=167;
  const xAxis=dataAxis(pairs.map(([value])=>value),xSteps),yAxis=dataAxis(pairs.map(([,value])=>value),ySteps);
  const x=value=>left+8+(value-xAxis.from)/(xAxis.to-xAxis.from)*(right-left-16);
  const y=value=>bottom-(value-yAxis.from)/(yAxis.to-yAxis.from)*(bottom-top);
  const add=(tag,attrs,text)=>{
    const mark=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs))mark.setAttribute(key,value);
    if(text!==undefined)mark.textContent=text;
    svg.append(mark);
    return mark;
  };
  add('text',{x:left,y:16},yLabel);
  for(const value of yAxis.ticks){
    add('line',{x1:left,x2:right,y1:y(value),y2:y(value),class:'guide'});
    add('text',{x:left-6,y:y(value)+4,'text-anchor':'end'},yTick(value));
  }
  for(const value of xAxis.ticks){
    add('text',{x:x(value),y:184,'text-anchor':'middle'},xTick(value));
  }
  add('text',{x:(left+right)/2,y:203,'text-anchor':'middle'},xLabel);
  const radius=pairs.length>=300?1.8:2.5;
  const opacity=Math.max(.12,Math.min(.4,4/Math.sqrt(pairs.length)));
  for(const [value,rating] of pairs)add('circle',{cx:x(value),cy:y(rating),r:radius,opacity});
  if(bands!==null){
    for(const [index,band] of bands.entries()){
      const previous=bands[index-1];
      if(previous?.lower===band.lower-1)
        add('line',{x1:x(previous.hours),x2:x(band.hours),y1:y(previous.rating),y2:y(band.rating),class:'series'});
      add('circle',{cx:x(band.hours),cy:y(band.rating),r:bands.length>1&&band===bestBand(bands)?6.5:3.6,class:'sleep-band-average'});
      const tip=document.createElementNS(svg.namespaceURI,'title');
      tip.textContent=band.lower+' to under '+(band.lower+1)+' h: '+ratingText(band.rating)+' average ('+integers.format(band.count)+' days)';
      svg.lastElementChild.append(tip);
    }
  }else if(fit){
    const min=Math.min(...pairs.map(([value])=>value)),max=Math.max(...pairs.map(([value])=>value));
    const from=fit.predict(min),to=fit.predict(max);
    const firstRating=clamp(from,yAxis.from,yAxis.to),lastRating=clamp(to,yAxis.from,yAxis.to);
    const at=value=>min+(max-min)*(value-from)/(to-from);
    if(Math.max(from,to)>=yAxis.from&&Math.min(from,to)<=yAxis.to)
      add('line',{x1:x(from===firstRating?min:at(firstRating)),x2:x(to===lastRating?max:at(lastRating)),
        y1:y(firstRating),y2:y(lastRating),class:'series'});
  }
  const about=element('details',undefined,'graph-note');
  about.append(element('summary','About this graph'),element('p',subtitle,'small'));
  if(bands!==null)about.append(element('p',bands.length?'Highlighted points show average ratings for one-hour sleep ranges with 30 or more days.':'A sleep range needs 30 days to display an average.','small'));
  card.append(svg,element('p',finding,'finding'),about);
  return card;
}
function consecutiveBehaviourDays(rows){
  const byDay=new Map(rows.map(row=>[row.day,row]));
  return rows.flatMap(row=>byDay.has(row.day+1)?[[row,byDay.get(row.day+1)]]:[]);
}
function ratingOrderCard(workFirst,gamingFirst){
  const card=element('article',undefined,'card rating-order-card');
  card.append(element('h3','Daily rating by activity order'));
  const cohorts=[
    {name:'Work before gaming',rows:workFirst,x:138},
    {name:'Gaming before work',rows:gamingFirst,x:302}
  ];
  for(const cohort of cohorts){
    cohort.mean=cohort.rows.length?cohort.rows.reduce((sum,row)=>sum+row.rating,0)/cohort.rows.length:null;
  }
  const both=cohorts.every(group=>group.mean!==null);
  const difference=both?cohorts[0].mean-cohorts[1].mean:null;
  const roundedGap=Math.round(Math.abs(difference)*10)/10;
  const finding=!both?'A comparison needs at least one fully logged day in each order.':
    roundedGap===0?'Both activity orders had the same average rating to one decimal place.':
    cohorts[difference>0?0:1].name+' averaged '+focusAverageFormat.format(roundedGap)+' percentage points higher.';
  const summary=cohorts.map(({name,rows,mean})=>name+' · '+integers.format(rows.length)+' '+(rows.length===1?'day':'days')+
    (mean===null?'':' · '+ratingText(mean)+' average'));
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 400 225');
  svg.setAttribute('class','report-trend');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Daily rating by activity order. '+summary.join('. ')+'. '+finding);
  const top=30,bottom=167,left=45,right=395;
  const axis=dataAxis([...workFirst,...gamingFirst].map(row=>row.rating),ratingSteps),y=rating=>bottom-(rating-axis.from)/(axis.to-axis.from)*(bottom-top);
  const add=(parent,tag,attrs,text)=>{
    const node=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    if(text!==undefined)node.textContent=text;
    parent.append(node);
    return node;
  };
  add(svg,'text',{x:left,y:17},'Daily rating');
  for(const rating of axis.ticks){
    add(svg,'line',{x1:left,x2:right,y1:y(rating),y2:y(rating),class:'guide'});
    add(svg,'text',{x:left-6,y:y(rating)+4,'text-anchor':'end'},wholeRating(rating));
  }
  for(const {name,rows,x} of cohorts){
    const dots=add(svg,'g',{'data-order':name});
    rows.forEach(({day,rating},i)=>{
      // Spread overlapping points inside their own category without a quantitative x-axis.
      const offset=(((i*0.61803398875)%1)-.5)*104;
      const point=add(dots,'circle',{cx:x+offset,cy:y(rating),r:2,opacity:.32});
      add(point,'title',{},fmt(day)+' · '+ratingText(rating));
    });
    add(svg,'text',{x,y:190,'text-anchor':'middle'},name);
  }
  if(both){
    const [a,b]=cohorts;
    add(svg,'line',{x1:a.x,x2:b.x,y1:y(a.mean),y2:y(b.mean),class:'series'});
  }
  for(const {rows,mean,x} of cohorts){
    if(mean!==null)add(svg,'circle',{cx:x,cy:y(mean),r:4.5,class:'sleep-band-average'});
    add(svg,'text',{x,y:210,'text-anchor':'middle'},mean===null?'0 days':ratingText(mean)+' avg · '+integers.format(rows.length)+' '+(rows.length===1?'day':'days'));
  }
  const about=element('details',undefined,'graph-note');
  about.append(element('summary','About this graph'),element('p','Each dot is one fully logged day with both Work and Gaming.'+(both?' The line connects the two group averages.':''),'small'));
  card.append(svg,element('p',finding,'finding'),about);
  return card;
}
function renderRatingScatters(){
  const rows=complete.map(([day])=>behaviourDay(day));
  const rated=rows.map(row=>({...row,rating:dailyRatings.get(row.day)?.score}))
    .filter(row=>Number.isFinite(row.rating));
  const span=rated.length?' · '+dateRange(rated[0].day,rated.at(-1).day):'';
  $('ratingScatterScope').textContent=integers.format(rated.length)+' days'+span;
  const ordered=rated.filter(row=>row.firstWork>=0&&row.firstGaming>=0);
  const workFirst=ordered.filter(row=>row.firstWork<row.firstGaming);
  const gamingFirst=ordered.filter(row=>row.firstGaming<row.firstWork);
  // Sleep is part of the daily rating, so it is compared with the rating of the hours awake.
  ratingPoints=activities.map(a=>excelWeight(a)?.points??0);
  const asleep=withoutActivities('3.01'),sleepPairs=rated.map(row=>[row.sleep,ratingWithout(row.day,asleep)]).filter(([,rating])=>rating!==null);
  const bedtimePairs=consecutiveBehaviourDays(rows).flatMap(([prior,next])=>{
    const bedtime=overnightBedtime(prior.day,next.day);
    return bedtime===null?[]:[[bedtime,next.productive]];
  });
  // Three about how a day goes. None of them compares hours with themselves: noon divides the day, and screens count on the day before.
  const isProductive=slot=>activities[slot.charCodeAt(0)-65]?.group===groups[0],hoursOf=(slots,test)=>[...slots].filter(test).length/2;
  const isScreen=slot=>['2.04','2.05'].includes(activities[slot.charCodeAt(0)-65]?.id);
  const startPairs=rows.flatMap(row=>{
    const start=[...daySlots(row.day)].findIndex((slot,index)=>index>=8&&isProductive(slot));   // from 04:00: work after midnight ends a day
    return start<0?[]:[[start/2,row.productive]];
  });
  const morningPairs=rows.map(row=>{const slots=daySlots(row.day);return [hoursOf(slots.slice(0,24),isProductive),hoursOf(slots.slice(24),isProductive)];});
  const screenPairs=consecutiveBehaviourDays(rows).map(([prior,next])=>[hoursOf(daySlots(prior.day),isScreen),next.productive]);
  const [started,morning,screened]=[startPairs,morningPairs,screenPairs].map(window.lifeQuotes.trend),hourAxes={yTick:String,xSteps:[1,2,3,4,6],ySteps:[1,2,3,4,6]};
  const slept=window.lifeQuotes.trend(sleepPairs),bedtime=window.lifeQuotes.trend(bedtimePairs),bands=sleepRatingBands(sleepPairs),best=bestBand(bands);
  const cards=[
    ratingOrderCard(workFirst,gamingFirst),
    correlationCard('Sleep and the hours awake','Sleep logged on the same day, and the rating of the day without its sleep','Sleep (h)',sleepPairs,{bands,finding:bands.length<2?'No clear link yet.':'Your best hours awake come with '+best.lower+' to '+(best.lower+1)+' h of sleep.'}),
    correlationCard('Bedtime and next-day productivity','Bedtime estimated from the longest logged overnight sleep block of at least 3 hours','Bedtime',bedtimePairs,{
      yLabel:'Next-day productive hours',yTick:String,xSteps:[1,2,3,6],ySteps:[1,2,3,4,6],
      xTick:hours=>goalClock(((18+hours)%24)*60),countLabel:'consecutive-day pairs',
      finding:findingOf(bedtime,'Later to bed, more productive the next day.','Earlier to bed, more productive the next day.')
    }),
    correlationCard('Start of the day and productive hours','The first productive half hour after 04:00, and all productive hours of that day','First productive half hour',startPairs,{...hourAxes,
      yLabel:'Productive hours',xTick:hours=>goalClock(hours*60),
      finding:findingOf(started,'Later start, more productive hours.','Earlier start, more productive hours.')
    }),
    correlationCard('Productive morning and the rest of the day','Productive hours before noon, and productive hours from noon on','Productive hours before noon',morningPairs,{...hourAxes,
      yLabel:'Productive hours from noon on',
      finding:findingOf(morning,'After a productive morning, the rest of the day is more productive too.','After a productive morning, the rest of the day is less productive.')
    }),
    correlationCard('Screens and the next day','Hours of screens and gaming, and the productive hours of the day after','Screens + gaming (h)',screenPairs,{...hourAxes,
      yLabel:'Next-day productive hours',countLabel:'consecutive-day pairs',
      finding:findingOf(screened,'More screens, more productive the next day.','Fewer screens, more productive the next day.')
    })
  ];
  // The quotes below a graph: only when its link is clear, see quotes.js.
  if(window.lifeQuotes.compare(workFirst.map(row=>row.rating),gamingFirst.map(row=>row.rating))==='+')cards[0].dataset.finding='Productive work before gaming +';
  if(slept)cards[1].dataset.finding='Sleep '+slept;
  if(bedtime==='-')cards[2].dataset.finding='In bed before midnight +';
  $('ratingScatterCharts').replaceChildren(...cards);
}
function placeQuotes(){
  window.lifeQuotes?.place($('insightsView'),['#ratingScatterCharts [data-finding]','#insightRatingDetail .card[data-finding]','#drivers','#dayBefore']);
}


function topRatedYears(ratings,end){
  const complete=[...ratings.values()].filter(entry=>entry.logged===48&&entry.day<=end);
  const threshold=complete.map(entry=>entry.score).sort((a,b)=>b-a)[Math.ceil(complete.length/10)-1];
  const byYear=new Map();
  let selected=0;
  for(const entry of complete){
    const year=date(entry.day).getUTCFullYear();
    const row=byYear.get(year)??{year,total:0,top:0};
    row.total++;
    if(entry.score>=threshold){row.top++;selected++;}
    byYear.set(year,row);
  }
  return {years:[...byYear.values()].sort((a,b)=>a.year-b.year),fullyLogged:complete.length,selected,threshold};
}
function renderTopRatedYears(end){
  const root=$('topRatedYears'),note=$('bestPeriod');
  root.replaceChildren();
  const {years,fullyLogged,selected,threshold}=topRatedYears(dailyRatings,end);
  if(!fullyLogged){note.textContent=$('bestNote').textContent='';$('bestBars').replaceChildren();return;}
  const max=Math.max(1,...years.map(row=>row.top));
  for(const {year,total,top} of years){
    const row=element('li'),track=element('div',undefined,'timing-track'),bar=element('span',undefined,'timing-fill');
    track.setAttribute('aria-hidden','true');
    bar.style.width=100*top/max+'%';track.append(bar);
    const count=element('div',undefined,'top-rated-year-count');
    count.append(element('strong',integers.format(top)),element('small',' of '+integers.format(total)+' · '+percentShare(top/total)));
    row.append(element('strong',String(year)),track,count);root.append(row);
  }
  // The best earlier stretch of 30 days in a row, all of them logged.
  const productive=activities.flatMap((a,i)=>a.group===groups[0]?[i+2]:[]);
  const hours=complete.filter(([day])=>day<=end).map(row=>[row[0],productive.reduce((sum,i)=>sum+(row[i]??0)/2,0)]);
  const mean=part=>part.reduce((sum,[,h])=>sum+h,0)/part.length;
  let best=null;
  for(let i=0;i+30<=hours.length;i++){
    if(hours[i+29][0]-hours[i][0]!==29)continue;
    const value=mean(hours.slice(i,i+30));
    if(!best||value>best.value)best={a:hours[i][0],value};
  }
  $('bestNote').textContent='These days scored '+ratingText(threshold)+' or higher.';
  const now=mean(hours.slice(-30)),top=best&&Math.max(best.value,now),days=best&&hours.slice(-30),gap=best?Math.round(10*best.value)/10-Math.round(10*now)/10:0;
  $('bestBars').replaceChildren(...(best?[reportRow('Best 30 days',best.value/top,reportFmtH(best.value),dateRange(best.a,best.a+29)),reportRow('Last 30 full days',now/top,reportFmtH(now),dateRange(days[0][0],days.at(-1)[0]))]:[]));
  note.textContent=!best?'':gap<.05?'You are at your best level of productive time.':'You are '+focusAverageFormat.format(gap)+' h of productive time a day below your best 30 days.';
}
// ---------- Executive report ----------
// What to do, by topic. Every step stands in one place on the page: where the focus on top has it, the matrix leaves it out.
const reportSteps={
  work:'Put your most important task into the first 90 minutes of the day, before messages and meetings.',
  learning:'Read or study at a fixed time every day, such as the half hour after lunch.',
  sport:'Put your workouts for the week in your calendar on Sunday.',
  family:'Plan one meal or call a day without phones.',
  sleep:'Set an alarm for going to bed, not only for getting up.',
  screens:'Choose one evening block without screens.',
  gaming:'Play only after your most important task is done.',
  late:'Put all screens away at 23:00.'
};
const reportAreas=[
  {name:'Work / Creation',goals:['workCreation'],codes:['1.03','1.06'],topic:'work'},
  {name:'Learning & reading',goals:['learning','reading'],codes:['1.02','1.05'],topic:'learning'},
  {name:'Sport',goals:['sport'],codes:['1.04'],topic:'sport'},
  {name:'Family',goals:['family'],codes:['2.01'],topic:'family'},
  {name:'Sleep',goals:['sleep'],codes:['3.01'],topic:'sleep'},
  {name:'Screens + gaming',goals:['screen'],codes:['2.04','2.05'],lower:true,topic:'screens'}
];
function reportDays(a,end){return complete.filter(row=>row[0]>=a&&row[0]<=end);}
function reportHours(rows,codes){
  if(!rows.length)return null;
  const idx=new Map(activities.map((x,i)=>[x.id,i]));
  return rows.reduce((sum,row)=>sum+codes.reduce((s,c)=>s+(row[(idx.get(c)??-100)+2]??0)/2,0),0)/rows.length;
}
function reportLetters(codes){
  const idx=new Map(activities.map((x,i)=>[x.id,i]));
  return new Set(codes.map(c=>idx.has(c)?String.fromCharCode(65+idx.get(c)):null).filter(Boolean));
}
function reportLateShare(rows){
  if(!rows.length)return null;
  const screen=reportLetters(['2.04','2.05']);
  const late=rows.filter(row=>{const s=daySlots(row[0]);return [46,47].some(i=>screen.has(s[i]))||[0,1,2,3].some(i=>screen.has(daySlots(row[0]+1)[i]));});
  return late.length/rows.length;
}
// A short night has less sleep than the goal.
function reportShortSleep(rows){const goal=progress.sleepGoal();return rows.length?rows.filter(row=>reportHours([row],['3.01'])<goal).length/rows.length:null;}
function reportFmtH(v,unit='day'){if(v===null||!Number.isFinite(v))return '—';const n=unit==='week'?v*7:v;return (Math.round(n*10)/10).toFixed(1)+' h'+(unit==='week'?'/wk':'/day');}
// Goals are for a week, so everything next to a goal is shown per week: the average day times seven.
const reportWeek=unit=>v=>v===null||!Number.isFinite(v)?'—':focusAverageFormat.format(v*7)+unit;
const reportWeekH=reportWeek(' h/wk'),reportWeekDays=reportWeek(' days/wk');
const productiveCodes=()=>activities.filter(a=>a.group===groups[0]).map(a=>a.id);
// Limits nobody has set follow the 90 days before this quarter, so they stay the same for the whole quarter.
function usualLimits(){
  const now=date(last),start=Date.UTC(now.getUTCFullYear(),Math.floor(now.getUTCMonth()/3)*3,1)/86400000;
  let rows=reportDays(start-90,start-1);
  if(rows.length<14)rows=reportDays(first,last);
  if(!rows.length)return {screen:21,gaming:7,late:3,short:1};
  const half=n=>Math.round(2*n)/2,hours=codes=>7*reportHours(rows,codes);
  return {screen:half(Math.max(14,hours(['2.04','2.05'])*.75)),gaming:half(Math.max(3.5,hours(['2.04'])*.6)),
    late:Math.round(Math.max(1,7*reportLateShare(rows)-2)),short:Math.round(Math.max(1,7*reportShortSleep(rows)-1))};
}
// Like F1 timing: better than the period before is purple. Otherwise on target is green, and short of it red.
// The numbers are compared as they are shown, so the label never says more than the tile.
function reportStatus(now,prior,target,lower,fmt){
  if(now===null||!Number.isFinite(now))return 'none';
  const gain=prior===null||!Number.isFinite(prior)?0:lower?prior-now:now-prior;
  if(gain>=.05&&fmt(now)!==fmt(prior))return 'up';
  if(target===null)return 'open';
  return fmt(now)===fmt(target)||(lower?now<=target:now>=target)?'met':'short';
}
// Bars on one scale, one for each [name, value], with a mark at the target across all of them.
function reportBar(values,target,scale,caption){
  const box=element('div',undefined,'goal-bar'),plot=element('div',undefined,'goal-plot'),mark=element('i'),at=100*(target??0)/scale;
  for(const [name,value] of values){
    const track=element('span',undefined,'goal-track'),fill=element('span');
    fill.style.width=100*Math.min(1,value/scale)+'%';track.append(fill);plot.append(track);
    if(name)box.append(element('span',name,'goal-name'));
  }
  mark.style.left=at+'%';if(target!==null)plot.append(mark);box.append(plot);
  if(caption){
    const label=element('small',caption);
    label.style.left=at+'%';label.style.transform='translateX(-'+at+'%)';   // stays inside the tile at both ends
    plot.append(label);
  }
  return box;
}
// This period above the one before, without a target.
const reportPair=(now,before)=>reportBar([['Now',now],...(before===null?[]:[['Before',before]])],null,1.1*Math.max(now,before??0)||1);
// The part of the way that is done, as a ring.
function reportRing(share,text=''){
  const box=element('span',undefined,'ring');box.setAttribute('aria-hidden','true');
  box.innerHTML='<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="'+Math.round(100*share)+' 100"'+(share>=.005?'':' hidden')+'/></svg>';
  if(text)box.append(element('b',text));return box;
}
// One row of a bar graph: name, bar, value and a remark.
function reportRow(name,share,value,remark){
  const row=element('div'),track=element('span'),fill=element('i');
  fill.style.width=100*Math.max(0,Math.min(1,share))+'%';track.append(fill);
  row.append(element('span',name),track,element('b',value),element('small',remark));return row;
}
// The step from now to a goal: what is there already is full, and what changes is striped.
function reportStep(name,now,goal,scale,from,to){
  const row=element('div',undefined,'step-row'),track=element('span',undefined,'step-track'),low=Math.min(now,goal),fill=element('i'),gap=element('u');
  track.setAttribute('aria-hidden','true');
  fill.style.width=100*low/scale+'%';gap.style.left=fill.style.width;gap.style.width=100*Math.abs(goal-now)/scale+'%';
  track.append(fill,gap);const ends=element('span',undefined,'step-ends');ends.append(element('span',from),element('span','→'),element('b',to));
  row.append(element('span',name),track,ends);return row;
}
// The 168 hours of an average week, now and before, in four parts.
const weekParts=[['Productive','productive',()=>productiveCodes()],['Sleep','sleep',()=>['3.01']],['Screens + gaming','screens',()=>['2.04','2.05']]];
function renderWeekSplit(cur,prev){
  const box=$('execWeek'),rows=[['Now',cur],['Before',prev]].filter(([,days])=>days.length).map(([name,days])=>{
    const hours=weekParts.map(([,,codes])=>7*reportHours(days,codes()));
    return {name,hours:[...hours,Math.max(0,168-hours.reduce((sum,h)=>sum+h,0))]};
  });
  const names=[...weekParts.map(([name,key])=>[name,key]),['Rest of the week','rest']],key=element('p',undefined,'week-key');
  key.append(...names.map(([name,part])=>{const item=element('span',name);item.dataset.part=part;return item;}),element('small','hours a week'));
  box.replaceChildren(key,...rows.flatMap(({name,hours})=>{
    const bar=element('div',undefined,'week-bar');
    bar.append(...hours.map((h,i)=>{const part=element('span',h>=6?focusAverageFormat.format(h):'');part.dataset.part=names[i][1];if(h<12)part.dataset.small='';part.style.flexGrow=h;part.title=names[i][0]+': '+focusAverageFormat.format(h)+' h';return part;}));
    return [element('small',name),bar];
  }));
  box.setAttribute('aria-label',rows.map(({name,hours})=>name+': '+hours.map((h,i)=>names[i][0]+': '+focusAverageFormat.format(h)+' h').join(' · ')).join(' · '));
}
function reportTile(root,{label,now,prior,all,target,lower,fmt,hint}){
  const status=reportStatus(now,prior,target,lower,fmt),known=prior!==null&&Number.isFinite(prior);
  const tile=element('div',undefined,'exec-tile '+status),top=element('div',undefined,'exec-tile-top'),value=element('div',undefined,'exec-now');
  const bar=reportBar(known?[['Now',now??0],['Before',prior]]:[['Now',now??0]],target,1.15*Math.max(now??0,known?prior:0,target??0)||1,target===null?'':(lower?'Limit ':'Goal ')+fmt(target));
  top.append(element('span',label,'exec-tile-label'),element('span',{up:'Improved',met:lower?'Within limit':'Goal reached',short:lower?'Over limit':'Short',none:'No data',open:'No goal'}[status],'exec-badge'));
  value.append(element('strong',fmt(now),'exec-value'));
  if(known)value.append(element('span','before '+fmt(prior).replace(/ h\/.*/,''),'small'));
  const words=label+(hint?' ('+hint+')':'')+': '+fmt(now)+(target===null?'':'. Goal: '+(lower?'at most ':'at least ')+fmt(target))+'. Period before: '+fmt(prior)+'. All data: '+fmt(all)+'.';
  bar.setAttribute('role','img');bar.setAttribute('aria-label',words);tile.title=words;
  tile.append(top,value,bar);
  root.append(tile);
}
// The step of the Dashboard in words: what to do, and in a full week what could make room for it, and why.
function renderStepDetail(){
  const box=$('stepDetail'),{plan,giveWay}=progress.step(),step=plan?.steps[0];
  box.hidden=!step;box.replaceChildren();if(!step)return;
  const hours=n=>n.toLocaleString('en-GB',{minimumFractionDigits:1,maximumFractionDigits:1})+' h',link=(text,href,spot)=>{const a=element('a',text,'btn');a.href=href;if(spot)a.dataset.spot=spot;return a;};
  const head=element('h2','Today’s focus ');head.id='stepTitle';head.append(element('span','the step on your Dashboard','small'));
  const line=element('p',undefined,'focus-line');line.append(element('strong',step.name),element('span','Now '+hours(step.now)),element('span',(step.less?'Limit ':'Goal ')+hours(step.goal)+' a week'));
  box.append(head,line,element('p',reportSteps[step.topic]));
  const give=plan.give;if(!give?.need)return;
  if(give.stuck){box.append(element('p','Your 168 hours are full, and nothing in them is free to give way. If this goal matters most, change another one in Goals.'),link('Open Goals','#goals'));return;}
  const chosen=give.options.find(option=>option.key===giveWay),list=element('ul',undefined,'step-room');
  box.append(element('p',chosen?hours(give.more)+' more for this, and the week stays at 168 h. This gives way:':'Your 168 hours are full. '+hours(give.more)+' more for this is '+hours(give.need)+' less for something else. What may give way?'));
  for(const part of (chosen?[chosen]:give.options).flatMap(option=>option.parts)){
    const row=element('li');row.append(element('b',part.name),element('span',hours(part.now)+' → '+hours(part.after)),element('span',part.points<0?'Costs rating points':'Gives no rating points','small'));list.append(row);}
  box.append(list,element('p','Try it for a week. You can change the choice or take it back at any time. Productive time, sleep, family, love and meals are never offered.','small'),link(chosen?'Change the choice':'Choose what may give way','#breakdown','todayRoom'));
}
function renderExecutiveReport(span){
  renderStepDetail();
  if(!$('execReport'))return;
  const cur=reportDays(span.a,span.end),prev=reportDays(span.priorA,span.priorEnd);
  const H=(rows,codes)=>reportHours(rows,codes),history=reportDays(first,span.end);
  const FOCUS=productiveCodes(),DEEP=['1.03','1.06'],ACTIVE=['1.04'],SCREEN=['2.04','2.05'];
  const m={
    focus:[H(cur,FOCUS),H(prev,FOCUS)],
    deep:[H(cur,DEEP),H(prev,DEEP)],
    sleep:[H(cur,['3.01']),H(prev,['3.01'])],
    active:[H(cur,ACTIVE),H(prev,ACTIVE)],
    screen:[H(cur,SCREEN),H(prev,SCREEN)],
    gaming:[H(cur,['2.04']),H(prev,['2.04'])],
    late:[reportLateShare(cur),reportLateShare(prev)],
    short:[reportShortSleep(cur),reportShortSleep(prev)]
  };
  const all={focus:H(history,FOCUS),deep:H(history,DEEP),sleep:H(history,['3.01']),active:H(history,ACTIVE),screen:H(history,SCREEN),gaming:H(history,['2.04']),late:reportLateShare(history),short:reportShortSleep(history)};
  // Every goal comes from the Goals page. Here it is an average day, like the numbers it is compared with.
  const T=Object.fromEntries(Object.entries({focus:'productive',deep:'workCreation',sleep:'sleep',active:'sport',screen:'screen',gaming:'gaming',late:'late',short:'short'})
    .map(([key,name])=>{const goal=progress.goalFor(name);return [key,goal===null?null:goal/7];}));
  if(!cur.length){
    $('execHeadline').textContent='Log a few complete days to see your report.';
    for(const id of ['execKpis','execKris','execMatrix'])$(id).replaceChildren();
    $('execFocus').hidden=true;$('execWeek').replaceChildren();$('execWeek').removeAttribute('aria-label');
    $('execScope').textContent='';return;
  }
  const hFmt=reportWeekH;
  // headline
  renderWeekSplit(cur,prev);
  const tenth=v=>Math.round(70*v)/10,change=m.focus[1]===null?null:tenth(m.focus[0])-tenth(m.focus[1]),over=T.screen===null?null:tenth(m.screen[0])-tenth(T.screen);
  const hours=v=>focusAverageFormat.format(Math.abs(v))+' h';
  $('execHeadline').textContent=(change===null?hours(tenth(m.focus[0]))+' of productive time a week.':Math.abs(change)<.05?'Productive time is as before.':'Productive time is '+(change>0?'up ':'down ')+hours(change)+' a week.')+
    (over===null?'':over<.05?' Screens are within your limit.':' Screens are '+hours(over)+' over your limit.');
  $('execScope').textContent=dateRange(span.a,span.end)+' · '+cur.length+' of '+(span.end-span.a+1)+' days fully logged'+(prev.length?' · compared with '+dateRange(span.priorA,span.priorEnd):'');
  // KPIs and KRIs
  const kpis=$('execKpis'),kris=$('execKris');kpis.replaceChildren();kris.replaceChildren();
  const t=(root,label,k,fmt,lower,hint)=>reportTile(root,{label,now:m[k][0],prior:m[k][1],all:all[k],target:T[k],lower,fmt,hint});
  t(kpis,'Productivity','focus',hFmt,false,'all productive activities');
  t(kpis,'Work / Creation','deep',hFmt,false);
  t(kpis,'Sleep','sleep',hFmt,false);
  t(kpis,'Sport','active',hFmt,false);
  t(kris,'Screens + gaming','screen',hFmt,true);
  t(kris,'Gaming','gaming',hFmt,true);
  t(kris,'Screens after 23:00','late',reportWeekDays,true);
  t(kris,'Nights under '+progress.sleepGoal().toLocaleString('en-GB',{maximumFractionDigits:1})+' h','short',reportWeekDays,true);
  const focusTopic=renderFocus(m,T,span);
  // development matrix
  const cells={keep:[],watch:[],building:[],act:[]};
  for(const area of reportAreas){
    const now=H(cur,area.codes),prior=H(prev,area.codes);
    if(now===null)continue;
    const goals=area.goals.map(key=>progress.goalFor(key));
    if(goals.includes(null))continue;   // no goal, so nothing to be on or below
    const target=goals.reduce((sum,goal)=>sum+goal,0)/7;
    const onTarget=area.lower?now<=target:now>=target;
    const rising=prior===null?true:area.lower?now<=prior:now>=prior;
    const key=onTarget?(rising?'keep':'watch'):(rising?'building':'act');
    cells[key].push({name:area.name,change:prior===null?null:Math.round(70*now)/10-Math.round(70*prior)/10,lower:area.lower,value:hFmt(now)+(area.lower?' · limit ':' · goal ')+hFmt(target),
      share:now===0?(area.lower?1:0):Math.min(1,area.lower?target/now:now/target),
      next:onTarget?'':reportGap(now,target,area.lower)+(area.topic===focusTopic?'':' '+reportSteps[area.topic])});
  }
  const matrix=$('execMatrix');matrix.replaceChildren();
  const labels={keep:['Keep','goal reached, improving'],watch:['Watch','goal reached, slipping'],building:['Building','goal not reached, improving'],act:['Act now','goal not reached, slipping']};
  for(const key of ['building','keep','act','watch']){
    const cell=element('div',undefined,'exec-cell '+key);cell.setAttribute('role','listitem');
    cell.append(element('strong',labels[key][0]),element('span',labels[key][1],'small'));
    const list=element('ul');
    for(const a of cells[key]){const li=element('li');
      const top=element('div',undefined,'exec-cell-top'),words=element('div'),same=a.change===null||Math.abs(a.change)<.05;
      top.append(element('b',a.name));
      if(!same){const moved=element('span',(a.change>0?'▲ ':'▼ ')+focusAverageFormat.format(Math.abs(a.change))+' h','exec-cell-change');moved.dataset.good=(a.change>0)!==!!a.lower;top.append(moved);}
      words.append(top,element('span',a.value,'exec-cell-value'));
      li.append(reportRing(a.share,Math.floor(a.share*100+1e-9)+'%'),words);if(a.next)li.append(element('span',a.next,'exec-cell-next'));list.append(li);}
    if(!cells[key].length)list.append(element('li','Nothing here right now.','small'));
    cell.append(list);matrix.append(cell);
  }
}
const reportMetrics=[
  {key:'focus',name:'Productivity',get codes(){return productiveCodes();},topic:'work'},
  {key:'deep',name:'Work / Creation',codes:['1.03','1.06'],topic:'work'},
  {key:'sleep',name:'Sleep',codes:['3.01'],topic:'sleep'},
  {key:'active',name:'Sport',codes:['1.04'],topic:'sport'},
  {key:'screen',name:'Screens + gaming',codes:['2.04','2.05'],lower:true,topic:'screens'},
  {key:'gaming',name:'Gaming',codes:['2.04'],lower:true,topic:'gaming'},
  {key:'late',name:'Screens after 23:00',share:reportLateShare,lower:true,topic:'late'},
  {key:'short',name:'Short nights',share:reportShortSleep,lower:true,topic:'sleep'}
];
const metricValue=(metric,rows)=>metric.share?metric.share(rows):reportHours(rows,metric.codes);
const metricText=(metric,value)=>metric.share?reportWeekDays(value):reportWeekH(value);
// How much a day is missing, in steps of 5 minutes. A large gap starts with half an hour.
function reportGap(now,target,lower){
  const minutes=Math.max(5,5*Math.ceil(12*Math.abs(target-now)-1e-9)),way=lower?'less':'more';
  return minutes>60?'Start with 30 min '+way+' a day.':minutes+' min '+way+' a day '+(lower?'keeps you within your limit.':'reaches your goal.');
}
// The one KPI that is worth the most rating points: how the rating moves with it, times the way to its target.
// Days are compared only with days of the same quarter, and weekends with weekends. Returns the topic of its step, or null.
function renderFocus(m,T,span){
  const box=$('execFocus'),days=complete.filter(row=>row[0]<=span.end&&dailyRatings.get(row[0])?.score!=null);
  box.hidden=true;
  if(days.length<60||span.end<last-30)return null;
  const group=day=>{const d=date(day);return d.getUTCFullYear()+'-'+Math.floor(d.getUTCMonth()/3)+([0,6].includes(d.getUTCDay())?'w':'');};
  const keys=days.map(row=>group(row[0])),scores=days.map(row=>dailyRatings.get(row[0]).score);
  const centred=values=>{
    const sums=new Map();
    values.forEach((v,i)=>{const s=sums.get(keys[i])??[0,0];s[0]+=v;s[1]++;sums.set(keys[i],s);});
    return values.map((v,i)=>v-sums.get(keys[i])[0]/sums.get(keys[i])[1]);
  };
  const y=centred(scores);
  const gains=reportMetrics.map(metric=>{
    const now=m[metric.key][0],target=T[metric.key];
    if(now===null||target===null||(metric.lower?now<=target:now>=target))return {metric,gain:0};
    const x=centred(days.map(row=>metricValue(metric,[row]))),spread=x.reduce((sum,v)=>sum+v*v,0);
    return {metric,now,target,gain:spread?x.reduce((sum,v,i)=>sum+v*y[i],0)/spread*(target-now):0};
  }).sort((a,b)=>b.gain-a.gain);
  const {metric,now,target,gain}=gains[0];
  if(!(gain>=.5))return null;
  const head=element('h2','Your one focus ');head.id='execFocusTitle';head.append(element('span','next 30 days','small'));
  const cur=days.filter(row=>row[0]>=span.a).map(row=>dailyRatings.get(row[0]).score),rating=(cur.length?cur:scores).reduce((sum,v)=>sum+v,0)/(cur.length||scores.length);
  const steps=element('div',undefined,'step-rows');steps.classList.toggle('lower',!!metric.lower);
  steps.append(reportStep(metric.name,now,target,1.15*Math.max(now,target),metricText(metric,now),metricText(metric,target)),
    reportStep('Daily rating',rating,rating+gain,Math.max(120,1.05*(rating+gain)),Math.round(rating)+'%',Math.round(rating+gain)+'%'));
  steps.lastElementChild.classList.add('gain');
  const line=element('p',undefined,'focus-line');
  line.append(element('strong',metric.name),element('b','about +'+Math.round(gain)+' rating points a day'));
  box.replaceChildren(head,steps,line,element('p',reportSteps[metric.topic]+' The points are an estimate from your '+integers.format(days.length)+' rated days.','small'));
  box.hidden=false;
  return metric.topic;
}
// A whole month (2026-12), quarter (2026-Q4) or year (2026), compared with the one before.
let insightRange=null;
const wholeMonth=new Intl.DateTimeFormat('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});
function wholeRange(key){
  const year=Number(key.slice(0,4)),quarter=key[5]==='Q'?Number(key.slice(6)):0,month=quarter?0:Number(key.slice(5));
  const start=back=>(month?Date.UTC(year,month-1-back,1):quarter?Date.UTC(year,(quarter-1-back)*3,1):Date.UTC(year-back,0,1))/86400000;
  const name=back=>{const d=date(start(back));return month?wholeMonth.format(d):(quarter?'Q'+(d.getUTCMonth()/3+1)+' ':'')+d.getUTCFullYear();};
  const part=back=>({name:name(back),a:start(back),end:Math.min(last,start(back-1)-1)});
  return {...part(0),priorA:start(1),priorEnd:start(0)-1,running:start(-1)-1>last,parts:[3,2,1,0].map(part).filter(p=>reportDays(p.a,p.end).length)};
}
function fillRanges(){
  const years=[],quarters=[],months=[];
  for(let year=date(last).getUTCFullYear();year>=date(first).getUTCFullYear();year--){
    years.push([String(year),String(year)]);
    for(let q=4;q;q--)quarters.push([year+'-Q'+q,'Q'+q+' '+year]);
    for(let m=12;m;m--){const key=year+'-'+String(m).padStart(2,'0');months.push([key,wholeRange(key).name]);}
  }
  const group=(label,items)=>{
    const box=element('optgroup');box.label=label;
    for(const [key,name] of items){const {a,end}=wholeRange(key);if(a<=end&&reportDays(a,end).length)box.append(new Option(name,key));}
    return box;
  };
  $('insightRange').replaceChildren(new Option('Month, quarter or year',''),group('Years',years),group('Quarters',quarters),group('Months',months));
  $('insightRange').value=insightRange??'';
}
function renderRangeCompare(range){
  const box=$('rangeCompare');box.hidden=!range;$('weekDetail').hidden=!!range;
  if(!range)return;
  const title=element('h2','Side by side');title.id='rangeCompareTitle';
  title.append(element('span',range.parts.map(p=>p.name).join(' · '),'small'));
  const grid=element('div',undefined,'range-tiles'),rows=range.parts.map(p=>reportDays(p.a,p.end));
  // One small graph for each measure: a column for every period, the chosen one last and in full colour.
  const tile=(name,unit,values,text,lower)=>{
    const known=values.filter(Number.isFinite),most=Math.max(...known,0)||1,box=element('div',undefined,'range-tile'),head=element('div',undefined,'range-head'),plot=element('div',undefined,'range-columns');
    const now=values.at(-1),before=values.at(-2),round=v=>Number(text(v).replaceAll(',','')),step=Number.isFinite(now)&&Number.isFinite(before)?round(now)-round(before):0;
    head.append(element('b',name),element('small',unit));
    if(Math.abs(step)>=.05&&lower!==undefined){const moved=element('span',(step>0?'▲ ':'▼ ')+text(Math.abs(step)),'exec-cell-change');moved.dataset.good=(step>0)!==lower;head.append(moved);}
    plot.append(...values.map((v,i)=>{const column=element('div'),track=element('span'),fill=element('i');fill.style.height=Number.isFinite(v)?100*Math.max(0,v)/most+'%':0;track.append(fill);column.append(element('strong',Number.isFinite(v)?text(v):'—'),track,element('small',range.parts[i].name));return column;}));
    box.append(head,plot);grid.append(box);
  };
  tile('Daily rating','%',rows.map(days=>{const s=days.map(row=>dailyRatings.get(row[0])?.score).filter(Number.isFinite);return s.length?s.reduce((a,b)=>a+b,0)/s.length:null;}),v=>String(Math.round(v)),false);
  for(const metric of reportMetrics)tile(metric.name,metric.share?'days/wk':'h/wk',rows.map(days=>{const v=metricValue(metric,days);return v===null?null:7*v;}),v=>focusAverageFormat.format(v),!!metric.lower);
  tile('Full days','',rows.map(days=>days.length),v=>integers.format(v));
  box.replaceChildren(title,grid);
}
// ---------- what to do more and less ----------
// Time that is never suggested to cut, whatever the numbers say.
const protectedTime=new Set(['1.04','2.01','2.02','2.03','2.06']);
const spareTime=new Set(['2.04','2.05','4.02','4.03']);   // gaming, screens, errands and driving: never suggested to do more
// Which way advice about an activity may go. Productive time only goes up, because LifeAlpha is there to get more done:
// a link with worse days then is no reason to work less. Meals are no advice at all, and an activity a person added can go both ways.
const adviceFor=a=>a.id==='4.01'?'none':spareTime.has(a.id)?'less':a.group===groups[0]||excelWeight(a)?.points>0||protectedTime.has(a.id)?'more':'both';
const mayAdvise=(link,way)=>link.factor.way==='both'||link.factor.way===way;
// The strongest link of every topic that is not on the page yet: gaming and gaming before noon are one piece of advice.
let advised=new Set();
function newAdvice(links,most){
  const chosen=[];
  for(const link of links){
    const topic=link.factor.topic??link.factor.name;
    if(chosen.length===most||advised.has(topic))continue;
    advised.add(topic);chosen.push(link);
  }
  return chosen;
}
// The rating of a day without some of its half hours, by the same points. An activity is part of the rating, so comparing
// it with the whole rating would partly compare it with itself. null when less than 4 hours are left.
function ratingWithout(day,leaveOut){
  let sum=0,n=0;
  const slots=daySlots(day);
  for(let i=0;i<48;i++){
    const activity=slots.charCodeAt(i)-65;
    if(activity<0||leaveOut(i,activity))continue;
    sum+=ratingPoints[activity];n++;
  }
  return n<8?null:100+100*sum/n;
}
let ratingPoints=[];
const withoutActivities=(...ids)=>{const out=new Set(ids.map(id=>activities.findIndex(a=>a.id===id)));return (i,activity)=>out.has(activity);};
// What the comparisons need of every full day. Kept until an entry, an activity or the date changes.
let driverMemory=null;
function driverDays(end){
  if(driverMemory?.source!==currentDays||driverMemory.end!==end)driverMemory={source:currentDays,end,days:readDriverDays(end)};
  return driverMemory.days;
}
function readDriverDays(end){
  ratingPoints=activities.map(a=>excelWeight(a)?.points??0);
  const letters=new Map(activities.map((a,i)=>[a.id,String.fromCharCode(65+i)]));
  const onScreen=reportLetters(['2.04','2.05']),game=letters.get('2.04');
  return complete.filter(([day])=>day<=end).map(row=>{
    const day=row[0],d=date(day),slots=daySlots(day),{firstSlot,firstGaming,longest,longestEnd}=behaviourDay(day);
    const bed=completeDates[indexAt(day-1)]===day-1?overnightBedtime(day-1,day):null;
    return {
      day,period:d.getUTCFullYear()+'-'+Math.floor(d.getUTCMonth()/3)+([0,6].includes(d.getUTCDay())?'w':''),row,
      begun:Math.max(firstSlot,firstGaming),blockEnd:longestEnd,blockStart:longestEnd-longest/30,
      early:firstSlot<0?null:Number(firstSlot<24),order:firstSlot<0||firstGaming<0?null:Number(firstSlot<firstGaming),
      block:Number(longest>=90),late:Number([46,47].some(i=>onScreen.has(slots[i]))),morningGame:Number([...slots.slice(12,24)].includes(game)),
      bed:bed===null?null:Number(bed<6)
    };
  });
}
// Sleep is left out: advice to sleep less would not be healthy.
function driverFactors(){
  const asleep=withoutActivities('3.01');
  // `own` says which half hours of a day the factor itself takes up.
  return [
    ...activities.flatMap((a,i)=>a.deleted||a.group===groups[2]?[]:[{name:a.name,hours:true,value:d=>(d.row[i+2]??0)/2,way:adviceFor(a),topic:{'2.04':'gaming','2.05':'screens'}[a.id],own:()=>(slot,activity)=>activity===i}]),
    {name:'Productive work before noon',way:'more',value:d=>d.early,own:()=>slot=>slot<24},
    {name:'Productive work before gaming',way:'more',value:d=>d.order,own:d=>slot=>slot<=d.begun},
    {name:'A productive block of 90 min',way:'more',value:d=>d.block,own:d=>slot=>slot>=d.blockStart&&slot<d.blockEnd},
    {name:'Screens after 23:00',way:'less',topic:'screens',value:d=>d.late,own:()=>slot=>slot>=46},
    {name:'Gaming before noon',way:'less',topic:'gaming',value:d=>d.morningGame,own:()=>slot=>slot<24},
    {name:'In bed before midnight',way:'more',value:d=>d.bed,own:()=>asleep}
  ];
}
let driverLinks=null;   // found again only after a change
function renderDrivers(end){
  const days=driverDays(end),recent=days.slice(-30);
  // Only a difference of at least one rating point becomes advice.
  if(driverLinks?.days!==days){
    const outcome=(d,factor)=>ratingWithout(d.day,factor.own(d));
    driverLinks={days,links:window.lifeDrivers.find(days,driverFactors(),outcome).filter(l=>Math.abs(l.difference)>=1).map(l=>({...l,held:window.lifeDrivers.holds(days,l,outcome)}))};
  }
  // A link that points the other way in one of two separate stretches of time is no advice.
  const links=driverLinks.links.filter(l=>l.held!==false),dropped=driverLinks.links.length-links.length;
  const up=links.filter(l=>l.difference>0&&mayAdvise(l,'more')),down=links.filter(l=>l.difference<0&&mayAdvise(l,'less')).reverse();
  const more=newAdvice(up,4),less=newAdvice(down,4);
  const card=({factor,side,difference,held},up)=>{
    const item=element('li'),head=element('div',undefined,'timing-label');
    item.dataset.finding=factor.name+(up?' +':' -');
    head.append(element('span',factor.name+(factor.hours&&side.low>0?' · '+focusAverageFormat.format(side.high)+' h or more':'')),element('strong',signedHours(difference,0)+' points'));
    item.append(head);
    const known=recent.filter(d=>Number.isFinite(factor.value(d))),count=known.filter(d=>factor.value(d)>=side.high).length;
    if(!known.length)return item;
    const step=Math.max(2,Math.round(known.length/8)),aim=up?Math.min(known.length,count+step):Math.max(0,count-step);
    const bar=reportBar([[null,count]],aim,known.length),words=count+' of your last '+known.length+' days. '+(aim===count?'Keep it that way.':'Try '+aim+'.');
    bar.dataset.sign=up?'more':'less';bar.setAttribute('role','img');bar.setAttribute('aria-label',words);item.title=words;
    const ends=element('span',undefined,'exec-kr-detail');ends.append(element('span',count+' of '+known.length+' days'),element('span',aim===count?'keep it':'try '+aim));
    item.append(bar,ends);
    const checked=element('small',held?'✓ Checked twice':'Not checked twice yet','driver-checked');
    checked.dataset.held=String(held);checked.title=held?'It points the same way in your latest days and in the days before them.':'Too few days with and without it to look at two separate stretches of time.';
    item.append(checked);return item;
  };
  const none=found=>[element('li',found.length?'Nothing beyond the steps above.':'No clear link yet.','small')];
  $('driversMore').replaceChildren(...(more.length?more.map(l=>card(l,true)):none(up)));
  $('driversLess').replaceChildren(...(less.length?less.map(l=>card(l,false)):none(down)));
  $('driverNote').textContent='The mark is the number of days to try next. Points: how much higher or lower the rest of these days was rated, without the hours of the activity itself, in all '+integers.format(days.length)+' full days. Productive time is never listed under Do less. A link is not proof of a cause.';
  $('driverChecked').textContent='Checked twice: the link points the same way in your latest days and, separately, in all days before them.'+(dropped?' Left out because it did not: '+dropped+'.':'');
}
const energyNeeded=60;   // mornings with a day before them, 30 for each side of a comparison
function tryForWeek(name,measure){experiments=[...experiments,window.lifeExperiments.begin(window.lifeLanguage.translate(name),localToday(),7,measure)];persistLedger();}
const kindDays=3;   // a kind of day is shown from this many full days on
function showExperiments(){openPart('/experiments','experimentCard');}
function renderExperiments(){window.lifeExperiments.render(lifeFacts,experiments,next=>{experiments=next;persistLedger();renderExperiments();},draft=>openGoalForm(null,draft));}
// Morning and evening energy of the 30 days up to `end`, and what a night of enough sleep goes with.
function renderEnergy(end){
  const start=end-29,known=Object.entries(energy).map(([day,values])=>[Number(day),...values]).filter(([day])=>day<=end),shown=known.filter(([day])=>day>=start);
  $('energyDetail').hidden=!shown.length;
  if(!shown.length)return;
  const average=(rows,i)=>{const list=rows.map(row=>row[i]).filter(Number.isFinite);return list.length?list.reduce((a,b)=>a+b)/list.length:null;};
  const text=value=>value===null?'–':focusAverageFormat.format(value);
  const morning=average(shown,1),evening=average(shown,2);
  $('energyScope').textContent='1 is empty, 5 is full';
  const x=day=>30+(day-start)/29*660,y=value=>130-(value-1)*28;
  const line=(i,name)=>{
    let path='',previous=null;
    for(const row of shown.filter(row=>row[i]!==null).sort((a,b)=>a[0]-b[0])){path+=(previous!==null&&row[0]-previous<=3?'L':'M')+x(row[0]).toFixed(1)+' '+y(row[i]);previous=row[0];}
    return `<path class="energy-${name}" d="${path}"/>`+shown.filter(row=>row[i]!==null).map(row=>`<circle class="energy-${name}" cx="${x(row[0]).toFixed(1)}" cy="${y(row[i])}" r="3.5"><title>${fmt(row[0])}, ${name}: ${row[i]} of 5</title></circle>`).join('');
  };
  $('energyGraph').innerHTML=`<p class="energy-key"><span class="energy-morning">Morning <b>${text(morning)}</b></span><span class="energy-evening">Evening <b>${text(evening)}</b></span></p>
  <svg viewBox="0 0 700 160" role="img" aria-label="Energy in the last 30 days. Morning ${text(morning)} of 5, evening ${text(evening)} of 5 on average.">${[1,2,3,4,5].map(v=>`<line x1="30" x2="690" y1="${y(v)}" y2="${y(v)}"/><text x="14" y="${y(v)+4}">${v}</text>`).join('')}
  ${[start,start+15,end].map((day,i)=>`<text x="${x(day)}" y="154" text-anchor="${['start','middle','end'][i]}">${fmt(day).replace(/ \d{4}$/,'')}</text>`).join('')}${line(1,'morning')}${line(2,'evening')}</svg>`;
  // The sleep of the logged day itself, against the energy of that morning.
  const goal=progress.sleepGoal(),nights=known.filter(([day,value])=>value!==null&&datedRecords.get(day)).map(([day,value])=>[[...daySlots(day)].filter(slot=>activities[slot.charCodeAt(0)-65]?.id==='3.01').length/2>=goal,value]);
  const mean=list=>list.reduce((sum,[,value])=>sum+value,0)/list.length,enough=nights.filter(([ok])=>ok),short=nights.filter(([ok])=>!ok);
  const compare=Math.min(enough.length,short.length)>=10,hoursOf=focusAverageFormat.format(goal);
  $('energySleep').replaceChildren(...(compare?[['Sleep of '+hoursOf+' h or more',enough],['Less than '+hoursOf+' h of sleep',short]].map(([name,list])=>reportRow(name,mean(list)/5,text(mean(list)),integers.format(list.length)+' days')):[]));
  const lift=compare?Math.round(10*mean(enough))/10-Math.round(10*mean(short))/10:0;
  $('energyFinding').textContent=!compare?'':Math.abs(lift)<.05?'Morning energy is the same after enough and after too little sleep.':'Morning energy is '+text(Math.abs(lift))+(lift>0?' higher':' lower')+' with enough sleep.';
}
// The daily rating is made of the same hours as the factors above. Here every factor is of one day and the result of the next,
// so that nothing is compared with itself.
// Hours say how long, this says how much came of it: the share of what mattered that got done, by the length of the productive day.
// It is entered by hand, so it does not follow from the hours the way the daily rating does.
function renderEnergyBefore(end){
  // The morning against the day before it. The night in between has its own picture above.
  const days=new Map(driverDays(end).map(d=>[d.day,d])),pairs=[...days.values()].flatMap(next=>{
    const before=days.get(next.day-1),value=energy[next.day]?.[0];
    return before&&Number.isInteger(value)?[{...next,before,energy:value}]:[];
  });
  $('energyBefore').hidden=!pairs.length;
  if(!pairs.length)return;
  const usual=pairs.reduce((sum,d)=>sum+d.energy,0)/pairs.length,round=v=>Math.round(10*Math.max(1,Math.min(5,usual+v)))/10,text=value=>focusAverageFormat.format(value);
  const factors=driverFactors().filter(f=>f.name!=='In bed before midnight').map(f=>({...f,value:d=>f.value(d.before)}));
  const found=pairs.length<energyNeeded?[]:window.lifeDrivers.find(pairs,factors,d=>d.energy).map(l=>({...l,with:round(l.highMean),without:round(l.lowMean)})).filter(l=>Math.abs(l.with-l.without)>=.15&&mayAdvise(l,l.with>l.without?'more':'less'));
  const row=l=>{
    const item=element('li'),head=element('div',undefined,'before-row'),bars=element('div',undefined,'before-bars');
    item.dataset.sign=l.with>l.without?'more':'less';
    head.append(element('span',l.factor.name+(l.factor.hours?' · '+focusAverageFormat.format(l.side.high)+' h or more':'')),element('strong',(l.with>l.without?'+':'−')+text(Math.abs(l.with-l.without))));
    for(const [label,value] of [['After a day with it',l.with],['After a day without it',l.without]]){
      const track=element('span'),fill=element('i');fill.style.width=20*value+'%';track.append(fill);bars.append(element('small',label),track,element('b',text(value)));
    }
    item.title=integers.format(l.much)+' days with, '+integers.format(l.little)+' without';
    item.append(head,bars);return item;
  };
  $('energyBeforeList').replaceChildren(...found.filter(l=>l.with>l.without).slice(0,3).map(row),...found.filter(l=>l.with<l.without).reverse().slice(0,2).map(row));
  $('energyBeforeBar').hidden=pairs.length>=energyNeeded;$('energyBeforeBar').firstElementChild.style.width=100*Math.min(1,pairs.length/energyNeeded)+'%';
  $('energyBeforeNote').textContent=pairs.length<energyNeeded?integers.format(pairs.length)+' of '+energyNeeded+' mornings. After that you see which days are followed by a good morning.':
    found.length?'Morning energy from 1 to 5, from '+integers.format(pairs.length)+' mornings. A link is not proof of a cause.':'Nothing in your '+integers.format(pairs.length)+' mornings stands out clearly yet.';
}
let kindsMeasure='Daily rating';   // the one graph that is shown; printed, all of them are
// Weekdays and weekends without a mark, and every kind of day off, side by side over the last year.
function renderDayKinds(end){
  const rows=lifeFacts.rows(end).filter(row=>row.day>end-365),kindOf=row=>dayTypes[row.day]??([0,6].includes(date(row.day).getUTCDay())?'weekend':'weekday');
  const kinds=[['weekday','Weekdays'],['weekend','Weekends'],...Object.entries(dayTypeNames)].map(([key,name])=>({key,name,rows:rows.filter(row=>kindOf(row)===key)})).filter(kind=>kind.rows.length>=kindDays);
  $('kindsDetail').hidden=kinds.length<2;
  if(kinds.length<2)return;
  const measures=[['Daily rating',row=>row.rating,v=>Math.round(v)+'%'],['Productive',row=>row.productive],['Sleep',row=>row.sleep],['Family',row=>row.family],['Screens + gaming',row=>row.screens],['Morning energy',row=>energy[row.day]?.[0],v=>focusAverageFormat.format(v)+' of 5']];
  $('kindsGraphs').replaceChildren(...measures.flatMap(([name,value,text=v=>focusAverageFormat.format(v)+' h'])=>{
    const found=kinds.map(kind=>{const list=kind.rows.map(value).filter(Number.isFinite);return {...kind,count:list.length,mean:list.reduce((a,b)=>a+b,0)/list.length};}).filter(kind=>kind.count>=kindDays);
    if(found.length<2)return [];
    const most=Math.max(...found.map(kind=>kind.mean))||1,part=element('div'),bars=element('div',undefined,'results-bars');
    bars.append(...found.map(kind=>{const row=reportRow(kind.name,kind.mean/most,text(kind.mean),integers.format(kind.count)+' days');row.dataset.kind=kind.key;return row;}));
    part.dataset.measure=name;part.append(element('h3',name),bars);return [part];
  }));
  const parts=[...$('kindsGraphs').children],show=name=>{
    kindsMeasure=name;
    for(const part of parts)part.classList.toggle('shown',part.dataset.measure===name);
    for(const button of $('kindsPick').children)button.setAttribute('aria-pressed',String(button.dataset.measure===name));
  };
  $('kindsPick').replaceChildren(...parts.map(({dataset:{measure}})=>{const choice=element('button',measure);choice.type='button';choice.dataset.measure=measure;choice.addEventListener('click',()=>show(measure));return choice;}));
  show(parts.some(part=>part.dataset.measure===kindsMeasure)?kindsMeasure:parts[0]?.dataset.measure);
  $('kindsNote').textContent=kinds.some(kind=>Object.hasOwn(dayTypeNames,kind.key))?'':'Mark holidays, rest, travel and sick days in the time log, and they get their own bars after '+kindDays+' days.';
}
function renderResults(end){
  const days=driverDays(end).filter(d=>d.day>end-90&&results[d.day]!==undefined).map(d=>({...d,done:25*results[d.day],hours:behaviourDay(d.day).productive}));
  // Yesterday is asked for here too, with one tap. An answer never changes the rating.
  const yesterday=localToday()-1,few=days.length<3;
  $('resultsDetail').hidden=few&&!complete.length;
  $('resultsAsk').hidden=results[yesterday]!==undefined&&!few||dayOff(yesterday);
  $('resultsAsk').querySelector('.buttons').replaceChildren(...['Nothing','A little','Half','Most','All'].map((name,i)=>{
    const tap=button(name,'btn',()=>{if(results[yesterday]===i)delete results[yesterday];else results[yesterday]=i;persistLedger();renderInsights();$('resultsAsk').querySelectorAll('button')[i]?.focus();});
    tap.setAttribute('aria-pressed',String(results[yesterday]===i));return tap;
  }));
  $('resultsAskNote').textContent=few?integers.format(days.length)+' of 3 days until this compares hours with results':'';
  for(const id of ['resultsScope','resultsLine','resultsBars','resultsNote'])$(id).hidden=few;
  if(few)return;
  const mean=list=>list.reduce((a,b)=>a+b,0)/list.length,recent=days.filter(d=>d.day>end-7),before=days.filter(d=>d.day>end-14&&d.day<=end-7);
  $('resultsScope').textContent=integers.format(days.length)+' days entered';
  const line=[['Done of what mattered',days=>mean(days.map(d=>d.done)),v=>Math.round(v)+'%'],['Productive time',days=>mean(days.map(d=>d.hours)),v=>focusAverageFormat.format(v)+' h a day']];
  $('resultsLine').replaceChildren(...line.map(([name,value,text])=>{
    const box=element('span'),now=recent.length?value(recent):null,prior=before.length?value(before):null;
    box.append(element('small',name+' · last 7 days'),element('b',now===null?'–':text(now)));if(now!==null)box.append(reportPair(now,prior));
    box.append(element('small',prior===null?'nothing to compare yet':text(prior)+' the week before'));return box;
  }));
  const bands=[[0,4,'Under 4 h'],[4,6,'4 to 6 h'],[6,8,'6 to 8 h'],[8,10,'8 to 10 h'],[10,25,'10 h or more']].map(([from,to,name])=>({from,name,days:days.filter(d=>d.hours>=from&&d.hours<to)})).filter(b=>b.days.length).map(b=>({...b,done:mean(b.days.map(d=>d.done))}));
  // Something is concluded only from groups of at least a week, when 10 points or more lie between them and chance rarely
  // makes such a gap. It is never advice to work less, only to begin with what matters.
  const sure=bands.filter(b=>b.days.length>=7),noise=b=>b.days.reduce((sum,d)=>sum+(d.done-b.done)**2,0)/(b.days.length-1)/b.days.length;
  const clear=(a,b)=>a.done-b.done>=10&&a.done-b.done>2.2*Math.sqrt(noise(a)+noise(b));
  const longest=sure.at(-1),ranked=[...sure].sort((a,b)=>b.done-a.done),best=sure.length>1&&clear(ranked[0],ranked[0]===longest?ranked[1]:longest)?ranked[0]:null;
  $('resultsBars').replaceChildren(...bands.map(b=>{
    const row=reportRow(b.name,b.done/100,Math.round(b.done)+'%',integers.format(b.days.length)+(b.days.length===1?' day':' days'));
    row.dataset.few=b.days.length<3;if(b===best)row.dataset.best=true;return row;
  }));
  $('resultsNote').textContent=sure.length<2?'After 7 days in two of these groups, this compares them.':
    !best?'No clear difference between shorter and longer days so far.':best===longest?'So far your longest days also get the most done.':'So far, longer days don’t get more of what matters done. Begin with what matters most.';
}
function renderDayBefore(end){
  const all=driverDays(end),byDay=new Map(all.map(d=>[d.day,d]));
  // The night belongs to the next day's record: its bedtime is that of the evening before.
  const pairs=all.flatMap(next=>{const before=byDay.get(next.day-1);return before?[{...next,before}]:[];});
  const factors=[...driverFactors().filter(f=>f.name!=='In bed before midnight').map(f=>({...f,value:d=>f.value(d.before)})),{name:'In bed before midnight',way:'more',value:d=>d.bed}];
  // What comes out the next day is less direct, so a link must stand out more than usual (t 3.5) to be shown.
  const rating=d=>dailyRatings.get(d.day)?.score??NaN,known=pairs.map(rating).filter(Number.isFinite),usual=known.reduce((sum,v)=>sum+v,0)/known.length,round=v=>Number(Math.max(0,v).toFixed(1));
  // The two averages are cleared of season and weekend, and set on the usual level again, so they read as real ratings.
  const found=window.lifeDrivers.find(pairs,factors,rating,3.5).map(l=>({...l,with:round(usual+l.highMean),without:round(usual+l.lowMean)})).filter(l=>Math.abs(l.with-l.without)>=1);
  const factorName=({factor,side})=>factor.name+(factor.hours?' · '+focusAverageFormat.format(side.high)+' h or more':'');
  $('dayBefore').hidden=pairs.length<60;
  // One habit: its name, how much the rating of the next day changes, and that rating after it and without it as two bars.
  const show=(tag,l)=>{
    const item=element(tag),head=element('div',undefined,'before-row'),bars=element('div',undefined,'before-bars'),most=Math.max(l.with,l.without);
    item.dataset.sign=l.with>l.without?'more':'less';
    head.append(element('span',factorName(l)),element('strong',signedHours(l.with-l.without,1)+' points'));
    for(const [label,value] of [['After a day with it',l.with],['After a day without it',l.without]]){
      const track=element('span'),fill=element('i');fill.style.width=100*value/most+'%';track.append(fill);
      bars.append(element('small',label),track,element('b',value.toFixed(1)+'%'));
    }
    item.title=integers.format(l.much)+' days with, '+integers.format(l.little)+' without';
    item.append(head,bars);return item;
  };
  const up=newAdvice(found.filter(l=>l.with>l.without&&mayAdvise(l,'more')),4),down=newAdvice(found.filter(l=>l.with<l.without&&mayAdvise(l,'less')).reverse(),3),shown=up.length+down.length,best=up.shift();
  $('dayBeforeBest').hidden=!best;
  delete $('dayBeforeBest').dataset.finding;
  if(best){
    const box=show('div',best);
    box.querySelector('strong').after(element('em','Average daily rating tomorrow'));
    $('dayBeforeBest').replaceChildren(element('small','Best step for today'),...box.childNodes);
    // From advice to a test of one's own.
    const active=window.lifeExperiments.running(experiments,localToday()),name=factorName(best);
    $('dayBeforeBest').append(active?button('See your experiment','btn',()=>showExperiments()):button('Try it for 7 days','btn primary',()=>{
      tryForWeek(name,'rating');showExperiments();
    }));
    $('dayBeforeBest').title=box.title;$('dayBeforeBest').dataset.sign='more';$('dayBeforeBest').dataset.finding='Today +';
  }
  $('dayBeforeLinks').replaceChildren(...[['Also raises tomorrow’s rating',up],['Lowers tomorrow’s rating',down]].filter(([,links])=>links.length).map(([title,links])=>{
    const column=element('div'),list=element('ul');
    list.append(...links.map(l=>show('li',l)));
    column.append(element('h3',title),list);return column;
  }));
  $('dayBeforeNote').textContent=shown?'Averages of the next day, from '+integers.format(pairs.length)+' pairs of days. A link is not proof of a cause, so try one for two weeks.':
    'Nothing in your '+integers.format(pairs.length)+' pairs of days stands out clearly yet.';
}
// ---------- how it is calculated ----------
// The lists of activities come from the catalogue, and the example is rated by the same function as every day.
function showCalculation(){
  const named=points=>activities.filter(a=>!a.deleted&&Math.sign(originalRatingPoints(a))===points).map(a=>a.name).join(', ')||'None';
  $('howPoints').replaceChildren(...[['+2.1 each',named(1)],['−2.1 each',named(-1)],['No change',named(0)]].map(([label,names])=>{
    const row=element('div');row.append(element('dt',label),element('dd',names));return row;
  }));
  const day={'3.01':16,'1.03':18,'2.05':4,'4.01':10},rated=rateDay([0,1,...activities.map(a=>day[a.id]??0)]);
  $('howExample').textContent='Example: 9 h of work, 8 h of sleep, 2 h of screens and 5 h of meals. 100 + (18 − 16 − 4) × 2.1 = '+ratingText(rated.score)+'.';
  // The whole scale of the rating, with the average of the last 90 days on it.
  const recent=[...dailyRatings.values()].filter(r=>r.logged===48&&r.day>latest-90).map(r=>r.score),own=recent.length?recent.reduce((sum,n)=>sum+n,0)/recent.length:null;
  $('howScale').lastElementChild.hidden=own===null;$('howScale').style.setProperty('--own',(own===null?50:clamp(own/2,0,100))+'%');
  $('howScale').setAttribute('aria-label','Scale of the daily rating from 0% to 200%, starting at 100%');
  $('howScaleOwn').textContent=own===null?'':'Your average of 90 days: '+ratingText(own);
  $('howDays').textContent=integers.format(complete.length)+' fully logged '+(complete.length===1?'day':'days');
  $('howDialog').showModal();
}
for(const opener of document.querySelectorAll('.how-open'))opener.addEventListener('click',showCalculation);
$('closeHow').addEventListener('click',()=>$('howDialog').close());
// A bar that stays in view and brings each part of this long page up. It names only the parts that are there.
const insightSections=[['.summary-head','Summary'],['#dayBefore','What to do'],['[aria-labelledby=execKpiTitle]','KPIs and KRIs'],['#resultsDetail','Results'],['#goalProgress','Goal vs. actual'],['#streakProgress','Streaks'],['#balanceBlock','Balance score'],['#outlook','Early warnings'],['#reviewBlock','Review'],
  ['#energyDetail','Energy'],['#kindsDetail','Kinds of day'],['#weekDetail','Week over week'],['#xpDetail','XP progress'],['[aria-labelledby=execMatrixTitle]','Development'],['#insightRatingDetail','Correlations'],['#insightTrend','Activity trends']];
// Insights has five parts, each for one question. One is shown at a time, or all of them below each other, which is kept on this device.
const insightParts={
  summary:['Summary','What changed, what matters and what needs attention?'],
  goals:['Performance & goals','Am I reaching what matters?'],
  energy:['Energy & wellbeing','Can I keep this up?'],
  patterns:['Patterns','What goes with my better and worse days?'],
  review:['Review','What do I change, and is it working?'],
  all:['Everything','The whole report on one page']
};
const insightPartKey='life-alpha-insights';
const firstInsightPart=()=>{try{if(localStorage.getItem(insightPartKey)==='all')return 'all';}catch{/* Without storage it starts with the summary. */}return 'summary';};
let insightPart=firstInsightPart();
const inInsights=selector=>[...$('insightsView').querySelectorAll(selector)];
// push: Back returns to the part that was open before.
function showInsightPart(part,focus=false,push=true){
  insightPart=part;spot=null;
  try{if(part==='all')localStorage.setItem(insightPartKey,'all');else localStorage.removeItem(insightPartKey);}catch{/* It holds until the page is closed. */}
  renderInsightParts();showAddress(push);
  drawDisciplineCorrelation();drawChart();   // a canvas has no size while its part is hidden
  window.scrollTo({top:0,behavior:'instant'});
  if(focus)$('insightParts').querySelector('[aria-current]').focus({preventScroll:true});
}
// A part that has nothing to show yet has no button.
function renderInsightParts(){
  const view=$('insightsView');delete view.dataset.part;
  const there=Object.keys(insightParts).filter(part=>part==='all'||inInsights('[data-in='+part+']').some(node=>node.offsetHeight));
  if(!there.includes(insightPart))insightPart='summary';
  $('insightParts').replaceChildren(...there.map(part=>{
    const link=button(insightParts[part][0],'',()=>showInsightPart(part,true));link.dataset.part=part;
    if(part===insightPart)link.setAttribute('aria-current','true');return link;
  }));
  $('insightQuestion').textContent=insightParts[insightPart][1];
  view.dataset.part=insightPart;
  renderInsightJump();
}
// Which days a part of the page is about. Those that do not follow the period chosen on top say so.
const fixedPeriods={balanceTitle:'Always the last 7 days',weekDetailTitle:'Always the last 7 days',resultsTitle:'Always the last 90 days',outlookTitle:'Always the last 90 days',energyTitle:'Always the last 30 days',kindsTitle:'Always the last 365 days',ratingScatterTitle:'Always all your days',bestTitle:'Always all your days',dayBeforeTitle:'Always all your days'};
function renderPeriods(){
  for(const old of inInsights('.period'))old.remove();
  const chosen=dateRange(performanceSpan.a,performanceSpan.end),put=(id,text,title)=>{const chip=element('span',text,'period');chip.title=title;$(id)?.append(chip);};
  for(const id of ['execKpiTitle','execKriTitle','execMatrixTitle'])put(id,chosen,'The period chosen at the top');
  for(const [id,text] of Object.entries(fixedPeriods))put(id,text,'Does not follow the period chosen at the top');
}
function renderInsightJump(){
  const bar=$('insightJump'),parts=insightSections.map(([selector,name])=>({name,part:$('insightsView').querySelector(selector)})).filter(({part})=>part?.offsetHeight);
  bar.replaceChildren(...parts.map(({name,part})=>{
    const link=button(name,'',()=>{part.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});part.tabIndex=-1;part.focus({preventScroll:true});});
    link.section=part;return link;
  }));
  bar.hidden=insightPart!=='all'||parts.length<3;markInsightJump();
}
function markInsightJump(){
  const bar=$('insightJump');
  if(bar.hidden||!bar.offsetHeight||!bar.children.length)return;
  const line=bar.getBoundingClientRect().bottom+60,links=[...bar.children],atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-4;
  const now=atEnd?links.at(-1):links.findLast(link=>link.section.getBoundingClientRect().top<=line)??links[0];
  if(now.getAttribute('aria-current'))return;
  for(const link of links)link===now?link.setAttribute('aria-current','true'):link.removeAttribute('aria-current');
  bar.scrollTo({left:now.offsetLeft-bar.offsetLeft-(bar.clientWidth-now.offsetWidth)/2});
}
addEventListener('scroll',()=>requestAnimationFrame(markInsightJump),{passive:true});
// The period in the address: ?period=30d, week, month, quarter or 1y up to now or ?through= a day, or one whole ?month=2026-12, ?quarter=2026-q4 or ?year=2026.
const insightPeriodNames={'30d':'rolling30',week:'week',month:'month',quarter:'quarter','1y':'year'};
let insightChosen=false;
function readInsightAddress(get,fresh){
  const given=get('period'),type=insightPeriodNames[{'7d':'week','90d':'quarter','365d':'1y',year:'1y'}[given]??given];
  const range=[get('month'),get('quarter')?.toUpperCase(),get('year')].find(key=>{
    if(!/^\d{4}(-(Q[1-4]|0[1-9]|1[0-2]))?$/.test(key??''))return false;
    const {a,end}=wholeRange(key);return a<=end&&reportDays(a,end).length>0;
  })??null;
  const through=dayInAddress(get('through'));
  if(!fresh&&!type&&!range&&through===null)return;   // a link to Insights keeps the period chosen before
  insightType=type??'rolling30';insightChosen=!!type;insightRange=range;insightAsOf=through===null?null:clamp(through,first,last);
}
function insightAddress(){
  if(insightRange)return {[insightRange[5]==='Q'?'quarter':insightRange.length>4?'month':'year']:insightRange.toLowerCase()};
  const name=Object.keys(insightPeriodNames).find(key=>insightPeriodNames[key]===insightType);
  return {period:insightChosen||insightType!=='rolling30'?name:'',through:insightAsOf!==null&&insightAsOf!==latest?iso(insightAsOf):''};
}
function renderInsights(){
  const earliest=completeDates[Math.min(13,completeDates.length-1)]??first,range=insightRange?wholeRange(insightRange):null,asOf=clamp(range?.end??insightAsOf??latest,earliest,last);
  const dateBox=$('insightDate');
  dateBox.min=iso(earliest);dateBox.max=iso(last);dateBox.value=iso(asOf);
  const views=insightPeriods.map(spec=>({spec,result:latestComparable(asOf,spec.key)})).filter(view=>view.result);
  if(views.length&&!views.some(v=>v.spec.key===insightType))insightType=views[0].spec.key;
  const selected=views.find(view=>view.spec.key===insightType);
  performanceSpan=range??selected?.result??{a:Math.max(first,asOf-29),end:asOf,priorA:asOf-59,priorEnd:asOf-30};
  $('insightReportDate').textContent='Executive summary · '+(range?range.name+(range.running?' so far':''):selected?.spec.name??'Available history');
  $('insightPeriods').replaceChildren(...views.map(({spec})=>{
    const choice=button(spec.short,'btn',()=>{
      insightType=spec.key;insightRange=null;insightChosen=true;renderInsights();showAddress(true);
      $('insightPeriods').querySelector('[aria-pressed=true]')?.focus();
    });
    choice.title=spec.name;choice.setAttribute('aria-pressed',String(!range&&insightType===spec.key));
    return choice;
  }));
  fillRanges();
  progress.renderSummary(asOf);
  renderExecutiveReport(performanceSpan);
  // The steps for today stand first, so they choose first, and the lists below only add to them.
  advised=new Set();
  renderDayBefore(asOf);
  renderDrivers(performanceSpan.end);
  window.lifeBalance.render(lifeFacts,asOf,balanceWeights,next=>{balanceWeights=next;persistLedger();renderInsights();});
  window.lifeOutlook.render(lifeFacts,asOf,{running:window.lifeExperiments.running(experiments,localToday()),start:tryForWeek,show:showExperiments});
  window.lifeReview.render(lifeFacts,reviews,next=>{reviews=next;persistLedger();});
  renderEnergy(asOf);
  renderEnergyBefore(asOf);
  renderDayKinds(asOf);
  renderGoalProgress(range?asOf:insightAsOf===null?last:asOf);
  progress.renderStreakLines(range||insightAsOf!==null?asOf:localToday());
  renderResults(asOf);
  $('xpThrough').textContent='Through '+fmt(asOf);window.lifeXp.render($('xpCards'),progress.xpFacts(asOf),fmt);
  progress.renderWeek(asOf);
  renderRangeCompare(range);
  renderTopRatedYears(asOf);
  renderRatingScatters();
  placeQuotes();
  renderPeriods();
  renderInsightParts();
  drawDisciplineCorrelation();
  drawChart();
}
// One period for the graphs of ratings and discipline and for the goals: chosen on one page, it holds on the others, also at the next visit.
const periodSelects=[...document.querySelectorAll('[data-period]')],periodKey='life-alpha-period:'+window.ledgerCloud.uid;
function usePeriod(value){for(const select of periodSelects)if([...select.options].some(option=>option.value===value))select.value=value;}
try{usePeriod(localStorage.getItem(periodKey)??'90');}catch{/* Without storage the usual 90 days apply. */}
for(const select of periodSelects)select.addEventListener('change',()=>{
  usePeriod(select.value);
  try{localStorage.setItem(periodKey,select.value);}catch{/* It then holds until the page closes. */}
  for(const suffix of ['','Breakdown']){drawDisciplineTrend(suffix);drawDailyRatingsChart(suffix);}
  if(insightsReady)renderGoalProgress();
  showAddress(true);
});
$('insightDate').addEventListener('change',()=>{
  const value=parse($('insightDate').value);
  if(Number.isFinite(value))insightAsOf=clamp(value,first,last);
  insightRange=null;renderInsights();showAddress();
});
$('insightRange').addEventListener('change',()=>{insightRange=$('insightRange').value||null;renderInsights();showAddress(true);});
$('insightLatest').addEventListener('click',()=>{insightAsOf=null;insightRange=null;renderInsights();showAddress(true);});
$('exportInsightsPdf').addEventListener('click',()=>window.print());
// Only the review, on one page: what is filled in, without the choices that were not made. The words get the height they need.
$('reviewPrint').addEventListener('click',()=>{
  document.body.classList.add('print-review');
  for(const area of $('reviewForm').querySelectorAll('textarea')){area.classList.toggle('empty',!area.value.trim());area.style.height='auto';area.style.height=area.scrollHeight+4+'px';}
  for(const group of $('reviewForm').querySelectorAll('fieldset'))group.classList.toggle('empty',!group.querySelector(':checked'));
  window.print();
});
window.addEventListener('afterprint',()=>{
  document.body.classList.remove('print-review');
  for(const node of $('reviewForm').querySelectorAll('textarea,fieldset')){node.classList.remove('empty');node.style.height='';}
});
let beforePrint=null;
// Both printed graphs are canvases, so they are drawn again in the light colours and at the width of the paper.
window.addEventListener('beforeprint',()=>{
  if($('insightsView').hidden)return;
  beforePrint={theme:document.body.dataset.theme,title:document.title};
  document.body.dataset.theme='original';
  delete $('insightsView').dataset.part;   // on paper all parts are there
  document.title=document.body.classList.contains('print-review')?'LifeAlpha '+$('reviewPeriod').textContent:'LifeAlpha executive summary '+(performanceSpan.name??iso(performanceSpan.end));   // the name of the PDF
  drawDisciplineCorrelation();drawChart();
});
window.addEventListener('afterprint',()=>{
  if(!beforePrint)return;
  document.body.dataset.theme=beforePrint.theme;document.title=beforePrint.title;beforePrint=null;$('insightsView').dataset.part=insightPart;
  drawDisciplineCorrelation();drawChart();
});


function originalRatingPoints(activity){return excelWeight(activity)?.points??0;}
function rateDay(row){return calculate.rateDay(row,activities);}
function buildRatings(){dailyRatings=calculate.rateDays(currentDays,activities);}
function wholeRating(score){return Math.round(score)+'%';}
function ratingText(score){
  return percentShare(score/100);
}
function renderEntryRating(){
  const r=dailyRatings.get(entryDay);
  $('entryRating').textContent=!r||r.score===null?'Daily rating pending':r.rank?
    'Daily rating '+ratingText(r.score)+' · Rank '+integers.format(r.rank)+' of '+integers.format(complete.length):
    'Daily rating '+ratingText(r.score)+' · Provisional';
}
let ratingPage=0;
// A phone has room for four columns, so there the daily rating comes first and the change last.
const ratingsOnPhone=matchMedia('(max-width:740px)');
function ratingColumns(row){if(ratingsOnPhone.matches)row.cells[0].after(row.cells[3],row.cells[2]);}
ratingsOnPhone.addEventListener('change',()=>{if(!$('ratingsView').hidden)renderRatings();});
const ratingsPerPage=25;
function excelWeightColorValue(name,value){
  return name==='Sleep'?-Math.abs(value-(-1/3)):value;
}
function renderRatings(){
  const all=[...dailyRatings.values()];
  const averages=new Map(all.map(r=>[r.day,rollingRating(r.day).value]));
  const rollingValues=[...averages.values()].filter(Number.isFinite);
  const completeValues=all.filter(r=>r.logged===48).map(r=>r.score);
  const rollingScale=[Math.min(...rollingValues),Math.max(...rollingValues)];
  const dailyScale=[Math.min(...completeValues),Math.max(...completeValues)];
  const weightScales=excelWeightNames.map((name,i)=>{
    const values=all.filter(r=>r.logged===48).map(r=>r.shares[i]);
    const scores=values.map(value=>excelWeightColorValue(name,value));
    if(name==='Sleep')return [Math.min(0,...scores)||-1,0];
    return scores.length?[Math.min(...scores),Math.max(...scores)]:[0,1];
  });
  // The scales come from the fully logged days. Days in progress are coloured on them too.
  const heat=(label,value,scale)=>completeValues.length?heatBadge(label,value,scale):label;
  drawDailyRatingsChart();
  const byScore=$('ratingSort').value==='score';
  if(byScore)all.sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity)||b.day-a.day);
  else all.reverse();
  $('ratingWeeks').disabled=byScore;
  const visible=recordWeekRows(all.map(r=>r.day),!byScore&&$('ratingWeeks').checked,openRatingWeeks);
  const pages=Math.max(1,Math.ceil(visible.length/ratingsPerPage));
  ratingPage=clamp(ratingPage,0,pages-1);
  const table=$('ratingTable');
  table.replaceChildren();
  const head=headingRow(table,['Date','WoW change','7-day average','Daily rating',...excelWeightNames]);
  head.cells[1].title='Relative change from the previous Sunday’s 7-day average.';
  head.cells[0].setAttribute('aria-sort',byScore?'none':'descending');
  head.cells[3].setAttribute('aria-sort',byScore?'descending':'none');
  ratingColumns(head);
  const body=table.createTBody();
  const index=ratingPage*ratingsPerPage;
  for(const record of visible.slice(index,index+ratingsPerPage)){
    const r=dailyRatings.get(record.day);
    const tr=body.insertRow(),th=element('th');th.scope='row';
    const link=element('a',fmt(r.day),'rated-date');
    link.href='#entry';link.dataset.spot='entryTitle';
    link.addEventListener('click',()=>setEntryDay(r.day));
    th.append(link);
    const score=element('td',undefined,'num');
    score.append(r.score===null?'—':heat(ratingText(r.score),r.score,dailyScale));
    if(r.logged!==48)score.append(element('span','Provisional'));
    const trend=averages.get(r.day),average=element('td',undefined,'num');
    average.append(trend===null?'—':heatBadge(ratingText(trend),trend,rollingScale));
    const change=element('td',undefined,'num');
    if(date(r.day).getUTCDay()===0){
      const previous=rollingRating(r.day-7).value;
      if(trend!==null&&previous>0){
        const delta=(trend-previous)/previous*100;
        const rounded=Math.round(Math.abs(delta)*10)/10;
        change.textContent=(rounded?signedHours(delta,1):'0.0')+'%';
        if(rounded)change.classList.add(delta>0?'trend-positive':'trend-negative');
      }else change.textContent='—';
    }
    const collapsed=record.toggle&&!record.expanded;
    const weights=excelWeightNames.map((name,i)=>{
      const value=collapsed?rollingRating(r.day,7,rating=>rating.shares[i]).value:r.shares[i];
      const cell=element('td',undefined,'num');
      if(value===null)cell.append('—');
      else cell.append(heat(percentShare(value).replace('-','−'),excelWeightColorValue(name,value),weightScales[i]));
      const source=collapsed?'7-day average of fully logged days':'Share of the '+r.logged+' logged slots';
      cell.title=source+(name==='Sleep'?' · Closest to −33.33% is greener.':' · Higher is greener.');
      return cell;
    });
    tr.append(th,change,average,score,...weights);
    ratingColumns(tr);
    decorateRecordDate(tr,th,record,openRatingWeeks,renderRatings);
  }
  $('ratingPager').textContent=visible.length?(index+1)+'–'+Math.min(index+ratingsPerPage,visible.length)+' of '+integers.format(visible.length)+' displayed days':'No logged days';
  $('ratingPrev').disabled=ratingPage===0;
  $('ratingNext').disabled=ratingPage+1>=pages;
}
$('ratingSort').addEventListener('change',()=>{ratingPage=0;renderRatings();showAddress(true);});
$('ratingWeeks').addEventListener('change',()=>{ratingPage=0;renderRatings();});
$('ratingPrev').addEventListener('click',()=>{ratingPage--;renderRatings();});
$('ratingNext').addEventListener('click',()=>{ratingPage++;renderRatings();});
})
