// The chosen day, kinds of day and streaks, and everything about discipline and its graphs.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
function localToday(){
  const now=new Date();
  return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/dayMS;
}
let entryDay=localToday(),entryCursor=0,entrySelection=null,entryDrag=null,entryUndo=null;
// The times tapped on a touch screen. They need not be next to each other, unlike a range in entrySelection.
const entryPicked=new Set();
const slotButtons=[];
function daySlots(day){return countedSlots(savedSlots[day]??dataset.slots[day]??'-'.repeat(48));}
function clock(index){
  return String(Math.floor(index/2)).padStart(2,'0')+':'+(index%2?'30':'00');
}
function selectedSlots(){
  if(entryPicked.size)return [...entryPicked].sort((a,b)=>a-b);
  if(!entrySelection)return [];
  const start=Math.min(entrySelection.start,entrySelection.end),end=Math.max(entrySelection.start,entrySelection.end);
  return Array.from({length:end-start+1},(_,i)=>start+i);
}
function clearSelection(){entrySelection=null;entryPicked.clear();}
// "06:00–07:30, 09:00–09:30"
function slotTimes(slots){
  return slots.filter((slot,i)=>slots[i-1]!==slot-1).map(start=>{
    let end=start;
    while(slots.includes(end+1))end++;
    return clock(start)+'–'+clock(end+1);
  }).join(', ');
}
function slotLength(count){
  return [count>1?Math.floor(count/2)+' h':'',count%2?'30 min':''].filter(Boolean).join(' ');
}
function renderEntrySelection(){
  const chosen=new Set(selectedSlots());
  for(const [i,slot] of slotButtons.entries()){
    const selected=chosen.has(i);
    slot.classList.toggle('selected',selected);
    slot.setAttribute('aria-pressed',String(selected));
    slot.tabIndex=i===entryCursor?0:-1;
  }
  $('entryPicked').hidden=!entryPicked.size;
  $('entryPickedText').textContent=entryPicked.size?slotLength(entryPicked.size)+' selected':'';
}
const dayOff=day=>Object.hasOwn(dayTypes,day);
function setDayType(day,type){
  if(Object.hasOwn(dayTypeNames,type))dayTypes[day]=type;else delete dayTypes[day];
  persistLedger();
}
const dayTypeOptions=day=>[['','Ordinary day'],...Object.entries(dayTypeNames)].map(([type,name])=>{
  const option=element('option',name);option.value=type;option.selected=(dayTypes[day]??'')===type;return option;
});
function showLoggingReward(day){
  if(progress.plain())return;
  const today=localToday();
  const throughDay=new Set(completeDates.filter(d=>d<=day));
  let run=0;
  for(let d=day;throughDay.has(d)||dayOff(d);d--)run+=Number(throughDay.has(d));
  const colours=[...daySlots(day)].map(slot=>activities[slot.charCodeAt(0)-65]?.color??'#8aa396');
  // In the first week the message also says what the day shows, before there are enough days for Insights.
  const early=window.lifeFirstWeek&&complete.length<=window.lifeFirstWeek.WEEK&&completeDates.at(-1)===day?window.lifeFirstWeek.insight(firstRows().at(-1),null,progress.sleepGoal()):null;
  $('loggingRewardFirst').hidden=!early;
  if(early)$('loggingRewardFirst').textContent=early.lines.slice(0,2).join(' ')+' '+early.next;
  window.lifeCelebrations.showDay({...progress.day(day),date:fmt(day),colours,run,past:day<today-1});
}
$('dayType').addEventListener('change',()=>{setDayType(entryDay,$('dayType').value);renderEntry();});
const focusInputs=['focusMR','focusNR'].map($);
let focusFormDay=null;
// One item of a routine on or off. What is ticked decides the points of that day, also over points typed in before.
function toggleRoutine(kind,day,id){
  const ticked={...routineDone[day]};
  if(ticked[id])delete ticked[id];else ticked[id]=true;
  if(Object.keys(ticked).length)routineDone[day]=ticked;else delete routineDone[day];
  const values=(focusEdits[day]??focusBase[day]??[null,null,null]).map(cleanFocusValue);
  values[window.lifeRoutines.kinds[kind].at]=window.lifeRoutines.sum(routines[kind],ticked);
  focusEdits[day]=values;focusFormDay=null;
  return persistLedger();
}
function routineButtons(kind,day){return window.lifeRoutines.buttons(kind,day,routines[kind],routineDone[day]);}
function renderRoutines(){
  for(const kind of Object.keys(window.lifeRoutines.kinds))$(kind+'Items').replaceChildren(routineButtons(kind,entryDay));
}
for(const kind of Object.keys(window.lifeRoutines.kinds)){
  const box=$(kind+'Edit').querySelector('div');
  $(kind+'Edit').addEventListener('toggle',()=>{
    if($(kind+'Edit').open)window.lifeRoutines.editor(box,routines[kind],items=>{routines={...routines,[kind]:items};persistLedger();renderRoutines();});
  });
}
$('focusForm').addEventListener('click',event=>{
  const button=event.target.closest('[data-routine]');
  if(!button)return;
  const [kind,day,id]=button.dataset.routine.split(','),saved=toggleRoutine(kind,Number(day),id);
  renderFocusEntry();
  $('focusForm').querySelector(`[data-routine="${button.dataset.routine}"]`)?.focus();
  $('focusStatus').textContent=saved?'Discipline values saved.':'Could not save this change.';
});
const focusNumber=new Intl.NumberFormat('en-GB',{maximumFractionDigits:3});
function focusPoints(){return calculate.focusPoints({...focusBase,...focusEdits},currentDays,activities);}
function focusRows(){return calculate.focusRows({...focusBase,...focusEdits},focusPoints());}
const focusAverageFormat=new Intl.NumberFormat('en-GB',{minimumFractionDigits:1,maximumFractionDigits:1});
const focusWeekdayFormat=new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'});
function focusHeat(value,min,max){
  const position=max===min?.5:(value-min)/(max-min);
  return 'hsl('+Math.round(125*position)+' 62% '+(position<.5?75:78)+'%)';
}
function heatBadge(label,value,scale){
  const badge=element('span',label,'rolling-band');
  badge.style.backgroundColor=focusHeat(clamp(value,...scale),...scale);
  badge.style.color='#142117';
  return badge;
}
function renderFocusEntry(){
  const points=focusPoints().get(entryDay);
  $('focusScore').textContent=points===undefined?'—':focusNumber.format(points);
  if(focusFormDay===entryDay)return;
  focusFormDay=entryDay;
  renderRoutines();
  const values=focusEdits[entryDay]??focusBase[entryDay]??[null,null,null];
  focusInputs.forEach((input,i)=>{input.value=cleanFocusValue(values[i*2])??'';});
  $('focusEntryDate').textContent=fmt(entryDay)+' · Focus is calculated from your time log: 5 points for every half-hour block of Work or Creation. Leave M.R. or N.R. blank to clear it.';
  $('focusStatus').textContent='';
}
$('focusForm').addEventListener('submit',event=>{
  event.preventDefault();
  const values=focusInputs.map(input=>input.value===''?null:input.valueAsNumber);
  if(values.some(value=>value!==null&&!Number.isFinite(value)))return;
  const stored=(focusEdits[entryDay]??focusBase[entryDay])?.[1]??null;
  focusEdits[entryDay]=[values[0],stored,values[1]].map(cleanFocusValue);
  focusFormDay=null;
  renderFocusEntry();
  $('focusStatus').textContent=persistLedger()?'Discipline values saved.':'Could not save this change.';
});
const openFocusWeeks=new Set(),openRatingWeeks=new Set();
function recordWeek(day){return day-(date(day).getUTCDay()+6)%7;}
function recordWeekRows(days,collapse,openWeeks){
  if(!collapse)return days.map(day=>({day}));
  const weeks=new Map();
  for(const day of days){
    const week=recordWeek(day);
    if(!weeks.has(week))weeks.set(week,[]);
    weeks.get(week).push(day);
  }
  const latestWeek=weeks.keys().next().value;
  return [...weeks].flatMap(([week,dates])=>{
    const expandable=week!==latestWeek&&dates.length>1;
    const expanded=openWeeks.has(week);
    return (expandable&&!expanded?dates.slice(0,1):dates).map((day,index)=>({
      day,week,expanded,toggle:expandable&&index===0
    }));
  });
}
function decorateRecordDate(row,heading,record,openWeeks,rerender){
  const {day,week,expanded,toggle}=record;
  const weekday=date(day).getUTCDay();
  if(weekday===0||weekday===6)row.classList.add('record-weekend');
  const layout=element('span',undefined,'record-date-layout');
  const slot=element('span');
  layout.append(slot,heading.firstElementChild,element('span',focusWeekdayFormat.format(date(day)),'record-weekday'));
  heading.append(layout);
  if(!toggle)return;
  const table=heading.closest('table');
  const control=button(expanded?'−':'+','btn record-week-toggle',()=>{
    if(expanded)openWeeks.delete(week);else openWeeks.add(week);
    rerender();
    table?.querySelector('[data-record-week="'+week+'"]')?.focus();
  });
  control.dataset.recordWeek=String(week);
  control.setAttribute('aria-expanded',String(expanded));
  control.setAttribute('aria-label',(expanded?'Collapse':'Expand')+' week ending '+fmt(week+6));
  slot.append(control);
}
function renderFocusHistory(){
  const rows=focusRows();
  const days=[...rows.keys()].sort((a,b)=>b-a);
  const averages=new Map(days.map(day=>[day,focusRolling(rows,day)]));
  const totals=days.map(day=>rows.get(day).total);
  const scales=[[...averages.values()],totals].map(series=>[Math.min(...series),Math.max(...series)]);
  $('focusHistoryCount').textContent=rows.size+' '+(rows.size===1?'day':'days')+' with recorded values';
  const body=$('focusHistory').tBodies[0];
  body.replaceChildren();
  const fractions=days.some(day=>rows.get(day).values.some(value=>value%1));   // one entry with a decimal gives all of them one
  for(const record of recordWeekRows(days,$('focusWeeks').checked,openFocusWeeks)){
    const {day}=record;
    const {values,total}=rows.get(day),row=body.insertRow(),heading=element('th');
    heading.scope='row';
    const link=element('a',fmt(day));
    link.href='#entry';
    link.addEventListener('click',()=>setEntryDay(day));
    heading.append(link);
    row.append(heading);
    decorateRecordDate(row,heading,record,openFocusWeeks,renderFocusHistory);
    for(const [column,value] of [averages.get(day),total,...values].entries()){
      const label=(column===0||fractions?focusAverageFormat:focusNumber).format(value??0);
      const cell=element('td',undefined,'num');
      if(column<2)cell.append(heatBadge(label,value,scales[column]));
      else cell.textContent=label;
      row.append(cell);
    }
  }
  drawDisciplineTrend();
}
$('focusWeeks').addEventListener('change',renderFocusHistory);
function disciplineAxis(min,max){
  const rawStep=(max-min)/5;
  const unit=Math.max(10,10**Math.floor(Math.log10(Math.max(1,rawStep))));
  const step=Math.max(unit,Math.ceil(rawStep/unit)*unit);
  const lower=Math.floor(min/step)*step,upper=Math.max(lower+step,Math.ceil(max/step)*step);
  const ticks=Array.from({length:Math.round((upper-lower)/step)+1},(_,i)=>lower+i*step);
  return {lower,upper,ticks};
}
function disciplinePlot(canvas,axis,yLabel,xLabel,formatY){
  if(!canvas.clientWidth)return null;
  const {ctx,width,height}=canvasFrame(canvas);
  const left=64,right=width-24,top=16,bottom=height-50;
  const style=getComputedStyle(canvas);
  const ink=style.getPropertyValue('--ink').trim();
  const y=value=>bottom-(value-axis.lower)/(axis.upper-axis.lower)*(bottom-top);
  ctx.font='11px system-ui';ctx.fillStyle=ink;ctx.strokeStyle=style.getPropertyValue('--line').trim()||'#9aa99e';
  ctx.textAlign='right';ctx.textBaseline='middle';
  for(const value of axis.ticks){
    const pos=y(value);
    ctx.beginPath();ctx.moveTo(left,pos);ctx.lineTo(right,pos);ctx.stroke();
    ctx.fillText(formatY(value),left-7,pos);
  }
  ctx.textAlign='center';
  ctx.fillText(xLabel,(left+right)/2,height-10);
  ctx.save();ctx.translate(10,(top+bottom)/2);ctx.rotate(-Math.PI/2);ctx.fillText(yLabel,0,0);ctx.restore();
  const tick=(label,x)=>{ctx.fillStyle=ink;ctx.fillText(label,x,bottom+15);};
  return {ctx,left,right,top,bottom,y,tick};
}
const disciplineSeries=[
  ['M.R.','#087f79','#22b8aa'],
  ['Focus','#2e60b4','#6495ef'],
  ['N.R.','#4c937d','#a6e5ca']
];
function disciplineLineColor(){return chartTone('#7042a2','#f9e3a8');}
function drawDisciplineTrend(suffix=''){
  const canvas=$('disciplineTrend'+suffix);
  if(!canvas.clientWidth)return;
  const rows=focusRows(),days=[...rows.keys()].sort((a,b)=>a-b);
  const end=days.at(-1),scope=$('disciplineTrendPeriod'+suffix).value;
  const start=scope==='all'?days[0]:Math.max(days[0],end-Number(scope)+1);
  const visible=days.filter(day=>day>=start);
  $('disciplineTrendNote'+suffix).textContent=visible.length?dateRange(start,end)+' · Latest 7-day average '+focusAverageFormat.format(focusRolling(rows,end))+' points':'No discipline values recorded.';
  const series=disciplineSeries.map(([name,light,dark])=>[name,chartTone(light,dark)]);
  const averageColor=chartTone('#293342','#f1f5f9');
  $('disciplineTrendLegend'+suffix).replaceChildren(...[...series,['7-day avg',averageColor]].map(([name,color])=>{
    const item=element('span');
    item.append(dot(color),' '+name);
    return item;
  }));
  const averages=visible.map(day=>focusRolling(rows,day));
  const stacks=visible.map(day=>{
    let positive=0,negative=0;
    return rows.get(day).values.map(value=>{
      const amount=value??0;
      const from=amount<0?negative:positive;
      const to=from+amount;
      if(amount<0)negative=to;
      else positive=to;
      return {from,to};
    });
  });
  const values=stacks.flatMap(stack=>stack.map(({to})=>to)).concat(averages);
  const axis=disciplineAxis(Math.min(0,...values),Math.max(1,...values));
  const plot=disciplinePlot(canvas,axis,'Points','Date',focusNumber.format);
  if(!plot||!visible.length)return;
  const {ctx,left,right,y,tick}=plot,step=(right-left)/(end-start+1);
  const x=day=>left+(day-start+.5)*step,barWidth=Math.min(24,step*.76);
  for(const [index,day] of visible.entries()){
    stacks[index].forEach(({from,to},i)=>{
      if(from===to)return;
      ctx.fillStyle=series[i][1];
      ctx.fillRect(x(day)-barWidth/2,Math.min(y(from),y(to)),barWidth,Math.abs(y(to)-y(from)));
    });
  }
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
  visible.forEach((day,i)=>{
    if(i===0||day!==visible[i-1]+1)ctx.moveTo(x(day),y(averages[i]));
    else ctx.lineTo(x(day),y(averages[i]));
  });
  ctx.strokeStyle=chartTone('#ffffff','#101b16');ctx.lineWidth=6;ctx.stroke();
  ctx.strokeStyle=averageColor;ctx.lineWidth=3;ctx.stroke();
  ctx.restore();
  disciplineDateTicks(start,end,left,right,x,tick);
}
function disciplineDateTicks(start,end,left,right,x,tick){
  const dayLabel=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
  const ticks=Math.min(end-start+1,Math.max(1,Math.floor((right-left)/66)));
  for(let i=0;i<ticks;i++){
    const day=start+Math.round((end-start)*i/Math.max(1,ticks-1));
    tick(dayLabel.format(date(day)),clamp(x(day),left+14,right-14));
  }
}
function drawRatingHistoryQuarterTicks(start,end,plot,x){
  const {ctx,left,right,top,bottom}=plot;
  const firstYear=date(start).getUTCFullYear(),lastYear=date(end).getUTCFullYear();
  const quarterWidth=(right-left)*90/(end-start+1);
  ctx.save();
  ctx.fillStyle=chartTone('#526256','#c3d3c7');
  ctx.strokeStyle=chartTone('#9aa99e','#889d90');
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(let year=firstYear;year<=lastYear;year++){
    const yearStart=Date.UTC(year,0,1)/dayMS,yearEnd=Date.UTC(year+1,0,1)/dayMS;
    if(yearStart>start){
      const boundary=x(yearStart);
      ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(boundary,top);ctx.lineTo(boundary,bottom);ctx.stroke();ctx.setLineDash([]);
    }
    ctx.font='600 11px system-ui';
    const mid=(x(Math.max(start,yearStart))+x(Math.min(end+1,yearEnd)))/2;
    ctx.fillText(String(year),clamp(mid,left+14,right-14),bottom+30);
    ctx.font=quarterWidth<22?'9px system-ui':'11px system-ui';
    for(let quarter=0;quarter<4;quarter++){
      const from=Math.max(start,Date.UTC(year,quarter*3,1)/dayMS);
      const to=Math.min(end+1,Date.UTC(year,(quarter+1)*3,1)/dayMS);
      if(from>=to)continue;
      const tickX=x(from);
      ctx.beginPath();ctx.moveTo(tickX,bottom);ctx.lineTo(tickX,bottom+4);ctx.stroke();
      const label='Q'+(quarter+1);
      if(x(to)-tickX>=ctx.measureText(label).width+2)ctx.fillText(label,(tickX+x(to))/2,bottom+14);
    }
  }
  ctx.restore();
}
// Shows or hides an average in the Daily ratings tab: its value and its line on the graph. The choice belongs to the account.
function toggleAverage(span){
  const {settings}=progress;
  settings.averages=settings.averages.includes(span)?settings.averages.filter(other=>other!==span):[...settings.averages,span];
  persistLedger();
  drawDailyRatingsChart();
  $('dailyRatingsAverages').querySelector('[data-days="'+span+'"]').focus();   // the buttons are new
}
// The latest value of each average, with what it decides: the 14 days the rank, the 90 days the score on the character card.
function renderRatingAverages(lines,asOf){
  $('dailyRatingsAverages').hidden=$('dailyRatingsAveragesHint').hidden=asOf===undefined;
  if(asOf===undefined)return;
  const {measure,ranks,badge,curve}=window.lifeRanks,{shown,provisional}=measure(dailyRatings,asOf,curve);
  $('dailyRatingsAverages').replaceChildren(...lines.map(({span,color,label})=>{
    const {value}=rollingRating(asOf,span),item=button(undefined,'rating-average',()=>toggleAverage(span)),name=element('span');
    item.dataset.days=span;item.setAttribute('aria-pressed',String(progress.settings.averages.includes(span)));
    name.append(dot(color),' '+label);
    item.append(name);
    if(!progress.settings.averages.includes(span))return item;
    item.append(element('strong',value===null?'—':ratingText(value)));
    if(span===14){
      const rank=element('small','Your rank · '+(provisional?'Provisional · ':'')+(ranks[shown-1]?.name??'No rank yet'));
      if(shown){rank.insertAdjacentHTML('afterbegin',badge(shown));rank.firstChild.setAttribute('aria-hidden','true');}
      item.append(rank);
    }
    if(span===90&&value!==null)item.append(element('small','90-day score · '+Math.round(value)));
    return item;
  }));
}
// The graph of daily ratings has one bar for each day, or for the average of a week, a month, a year or a weekday. Both pages show the same, also at the next visit.
const ratingViews={day:['Day',0],week:['Week',90],month:['Month',365],year:['Year',Infinity],weekday:['Weekday',0]};   // name, and the fewest days worth a look
const ratingViewKey='life-alpha-rating-view';
let ratingView='day';
try{const kept=localStorage.getItem(ratingViewKey);if(Object.hasOwn(ratingViews,kept))ratingView=kept;}catch{/* It starts with the days. */}
for(const box of document.querySelectorAll('.rating-view')){
  box.append(...Object.entries(ratingViews).map(([key,[name]])=>{const choice=button(name,'',()=>{
    ratingView=key;try{localStorage.setItem(ratingViewKey,key);}catch{/* It holds until the page is closed. */}
    drawDailyRatingsChart();drawDailyRatingsChart('Breakdown');
  });choice.dataset.view=key;return choice;}));
}
function ratingGroups(days,view){
  const groups=new Map();
  if(view==='weekday')for(let i=0;i<7;i++)groups.set(i,{label:focusWeekdayFormat.format(date(4+i)),scores:[]});   // day 4 was a Monday
  for(const {day,score} of days){
    const d=date(day),monday=recordWeek(day),key=view==='weekday'?(d.getUTCDay()+6)%7:view==='week'?monday:view==='year'?d.getUTCFullYear():Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)/dayMS;
    if(!groups.has(key))groups.set(key,{label:view==='year'?String(key):view==='week'?shortChartDate.format(date(monday)):monthFmt.format(date(day)),scores:[]});
    groups.get(key).scores.push(score);
  }
  return [...groups.values()].map(({label,scores})=>({label,count:scores.length,value:scores.length?scores.reduce((sum,v)=>sum+v,0)/scores.length:null}));
}
function drawRatingGroups(canvas,days,barColor){
  const groups=ratingGroups(days,ratingView),values=groups.map(g=>g.value).filter(v=>v!==null);
  const plot=disciplinePlot(canvas,disciplineAxis(Math.min(0,...values),Math.max(10,...values)),'Rating','',ratingText);
  if(!values.length)return;
  const {ctx,left,right,y,tick}=plot,step=(right-left)/groups.length,barWidth=Math.min(64,step*.72),labels=Math.max(1,Math.ceil(62/step)),best=Math.max(...values);
  groups.forEach(({label,count,value},i)=>{
    const x=left+(i+.5)*step;
    if((groups.length-1-i)%labels===0)tick(label,clamp(x,left+16,right-16));
    if(value===null)return;
    ctx.globalAlpha=value===best||groups.length>12?1:.72;ctx.fillStyle=barColor;
    ctx.fillRect(x-barWidth/2,Math.min(y(value),y(0)),barWidth,Math.abs(y(value)-y(0)));ctx.globalAlpha=1;
    if(step>=34){ctx.fillStyle=chartTone('#ffffff','#101b16');ctx.font='600 11px system-ui';ctx.fillText(Math.round(value)+'%',x,y(value)+(value<0?-11:11));ctx.font='11px system-ui';}
  });
  canvas.setAttribute('aria-label',['Average of the fully logged days in each bar',...groups.filter(g=>g.value!==null).map(g=>g.label+': '+ratingText(g.value)+' ('+g.count+')')].join(' · '));
}
function drawDailyRatingsChart(suffix=''){
  const canvas=$('dailyRatingsChart'+suffix);
  if(!canvas.clientWidth||!dailyRatings)return;
  const records=[...dailyRatings.values()].filter(r=>r.logged===48).sort((a,b)=>a.day-b.day);
  const last=records.at(-1)?.day,scope=$('dailyRatingsChartPeriod'+suffix).value;
  // The Daily ratings tab has three averages, and a line for each chosen one. They run up to today, as the rank and the 90-day score do.
  // After a break of two weeks they stop at the last full day.
  const full=!suffix,today=localToday(),asOf=full&&rollingRating(today,14).count?today:last,end=full?Math.max(last,asOf):last;
  const grouped=ratingView!=='day',reach=scope==='all'?Infinity:Math.max(Number(scope),ratingViews[ratingView][1]);
  const start=Math.max(records[0]?.day,end-reach+1);
  const days=records.filter(r=>r.day>=start);
  const barColor=chartSeriesColor('#438c71');
  for(const choice of canvas.closest('.card').querySelectorAll('.rating-view button'))choice.setAttribute('aria-pressed',String(choice.dataset.view===ratingView));
  const averages=[[7,disciplineLineColor(),full?2:3],...(full?[[14,chartTone('#c8590a','#e0669b'),2.5],[90,chartTone('#1590c8','#4a8fe0'),3]]:[])]
    .map(([span,color,width])=>({span,color,width,label:span+'-day average'}));
  const lines=full?averages.filter(({span})=>progress.settings.averages.includes(span)):averages;
  $('dailyRatingsChartNote'+suffix).textContent=records.length?dateRange(start,end)+(full?'':' · Latest 7-day average '+ratingText(rollingRating(end).value))+' · Fully logged days':'No complete daily ratings.';
  $('dailyRatingsChartLegend'+suffix).replaceChildren(...[{label:'Daily rating',color:barColor},...lines].map(({label,color})=>{
    const key=element('span');key.append(dot(color),' '+label);return key;
  }));
  if(full)renderRatingAverages(averages,asOf);
  if(grouped){
    // A line of averages has no place over bars that are averages themselves.
    $('dailyRatingsChartLegend'+suffix).replaceChildren(element('span','Average of the fully logged days in each bar'));
    if(full)$('dailyRatingsAverages').hidden=$('dailyRatingsAveragesHint').hidden=true;
    drawRatingGroups(canvas,days,barColor);return;
  }
  canvas.setAttribute('aria-label',full?'Daily rating columns with a line for each chosen average':'Daily rating columns and 7-day average line');
  // In the tab a line goes on over a day that is not fully logged, as long as its days before have ratings.
  const dates=full?Array.from({length:records.length?end-start+1:0},(_,i)=>start+i):days.map(r=>r.day);
  for(const line of lines)line.points=dates.map(day=>[day,rollingRating(day,line.span).value]).filter(([,value])=>value!==null);
  const values=days.map(r=>r.score).concat(lines.flatMap(line=>line.points.map(([,value])=>value)));
  const axis=disciplineAxis(Math.min(0,...values),Math.max(10,...values));
  const plot=disciplinePlot(canvas,axis,'Rating',scope==='all'?'':'Date',ratingText);
  const {ctx,left,right,y,tick}=plot;
  if(!records.length)return;
  const step=(right-left)/(end-start+1),barWidth=Math.min(24,step*.76);
  const x=day=>left+(day-start+.5)*step;
  ctx.fillStyle=barColor;
  for(const {day,score} of days)ctx.fillRect(x(day)-barWidth/2,Math.min(y(score),y(0)),barWidth,Math.abs(y(score)-y(0)));
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const {points,color,width} of lines){
    ctx.beginPath();
    points.forEach(([day,value],i)=>{
      if(i===0||day!==points[i-1][0]+1)ctx.moveTo(x(day),y(value));
      else ctx.lineTo(x(day),y(value));
    });
    ctx.strokeStyle=chartTone('#ffffff','#101b16');ctx.lineWidth=width+3;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  ctx.restore();
  if(scope==='all')drawRatingHistoryQuarterTicks(start,end,plot,day=>x(day)-step/2);
  else disciplineDateTicks(start,end,left,right,x,tick);
}
function disciplineFit(pairs){
  if(pairs.length<2)return null;
  const meanX=pairs.reduce((sum,[x])=>sum+x,0)/pairs.length;
  const meanY=pairs.reduce((sum,[,y])=>sum+y,0)/pairs.length;
  let xx=0,yy=0,xy=0;
  for(const [x,y] of pairs){xx+=(x-meanX)**2;yy+=(y-meanY)**2;xy+=(x-meanX)*(y-meanY);}
  return xx&&yy?{r:clamp(xy/Math.sqrt(xx*yy),-1,1),predict:x=>meanY+(x-meanX)*xy/xx}:null;
}
function drawDisciplineCorrelation(){
  const canvas=$('disciplineCorrelation');
  if(!canvas.clientWidth||!dailyRatings)return;
  // Work and Creation earn discipline points and rating points at once, so they are left out of the rating here.
  ratingPoints=activities.map(a=>excelWeight(a)?.points??0);
  const focused=withoutActivities('1.03','1.06');
  const matched=[...focusRows()].flatMap(([day,{total}])=>{
    const score=dailyRatings.get(day)?.logged===48?ratingWithout(day,focused):null;
    return score===null?[]:[{day,total,score}];
  });
  const pairs=matched.map(({total,score})=>[total,score]);
  const dates=matched.map(({day})=>day);
  const card=canvas.closest('.card');
  const link=window.lifeQuotes?.trend(pairs);
  $('disciplineFinding').textContent=findingOf(link,'More discipline points, better days.','More discipline points, lower ratings.');
  if(link==='+')card.dataset.finding='Discipline +';else delete card.dataset.finding;
  placeQuotes();
  const scope=dates.length?'All history · '+dateRange(Math.min(...dates),Math.max(...dates)):'All history';
  const fit=disciplineFit(pairs);
  const direction=fit?(Math.abs(fit.r)<.1?'little linear association':(Math.abs(fit.r)<.4?'weak ':Math.abs(fit.r)<.7?'moderate ':'strong ')+(fit.r>0?'positive':'negative')+' association'):'';
  $('disciplineCorrelationNote').textContent=scope+' · '+integers.format(pairs.length)+' days with both a Discipline entry and a complete daily rating. Rated without Work and Creation, which earn points on both sides'+(fit?' · '+direction+' (Pearson r = '+fit.r.toFixed(2)+')':'')+'. Each dot is one day.';
  const yMin=pairs.length?Math.min(...pairs.map(([,y])=>y))-3:0;
  const yMax=pairs.length?Math.max(...pairs.map(([,y])=>y))+3:100;
  const xAxis=pairs.length?disciplineAxis(Math.min(...pairs.map(([x])=>x)),Math.max(...pairs.map(([x])=>x))):disciplineAxis(0,200);
  const yAxis=disciplineAxis(yMin,yMax);
  const plot=disciplinePlot(canvas,yAxis,'Daily rating','Discipline points',wholeRating);
  if(!plot)return;
  const {ctx,left,right,y,tick}=plot;
  const x=value=>left+6+(right-left-12)*(value-xAxis.lower)/(xAxis.upper-xAxis.lower);
  for(const value of xAxis.ticks){
    tick(focusNumber.format(value),x(value));
  }
  ctx.fillStyle=chartSeriesColor('#438c71');ctx.globalAlpha=.55;
  for(const [points,rating] of pairs){ctx.beginPath();ctx.arc(x(points),y(rating),3,0,Math.PI*2);ctx.fill();}
  ctx.globalAlpha=1;
  if(fit){
    const scores=pairs.map(([points])=>points),a=Math.min(...scores),b=Math.max(...scores);
    ctx.strokeStyle=disciplineLineColor();ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(x(a),y(fit.predict(a)));ctx.lineTo(x(b),y(fit.predict(b)));ctx.stroke();
  }
}
})
