// The Goals page.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
function validGoal(goal){
  if(!goal||!['daily','weekdays','weekends'].includes(goal.schedule)||!Number.isInteger(goal.target))return false;
  if(goal.type==='wake')return goal.target>=0&&goal.target<1440;
  return goal.type==='activity'&&typeof goal.activityId==='string'&&['min','max'].includes(goal.direction)&&
    goal.target>=(goal.direction==='min'?1:0)&&goal.target<=1440;
}
function goalClock(minutes){
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}
let editingGoal=null;
// Goals to start with, one tap each. A second tap takes one back; a goal of one's own for the same thing opens instead.
const readyGoals=[['Focused work','90 min on weekdays',{type:'activity',schedule:'weekdays',activityId:'1.03',direction:'min',target:90}],
  ['Learning','30 min a day',{type:'activity',schedule:'daily',activityId:'1.02',direction:'min',target:30}],
  ['Family','60 min a day',{type:'activity',schedule:'daily',activityId:'2.01',direction:'min',target:60}],
  ['Recovery','7.5 h of sleep a day',{type:'activity',schedule:'daily',activityId:'3.01',direction:'min',target:450}],
  ['Movement','30 min a day',{type:'activity',schedule:'daily',activityId:'1.04',direction:'min',target:30}],
  ['Reading','30 min a day',{type:'activity',schedule:'daily',activityId:'1.05',direction:'min',target:30}],
  ['Fewer screens','at most 2 h a day',{type:'activity',schedule:'daily',activityId:'2.05',direction:'max',target:120}],
  ['Regular mornings','up by 07:00 on weekdays',{type:'wake',schedule:'weekdays',target:420}]];
function renderReadyGoals(){
  const box=$('readyGoals');box.hidden=editingGoal!==null;
  box.replaceChildren(...readyGoals.filter(([,,goal])=>goal.type==='wake'||activities.some(a=>a.id===goal.activityId&&!a.deleted)).map(([name,detail,goal])=>{
    const at=goals.findIndex(g=>g.type===goal.type&&g.activityId===goal.activityId&&g.direction===goal.direction),same=at>=0&&goals[at].target===goal.target&&goals[at].schedule===goal.schedule;
    const choice=button('','ready-goal',()=>{
      if(at>=0&&!same){openGoalForm(at);return;}
      if(same)goals.splice(at,1);else goals.push({...goal});
      $('goalStatus').textContent=persistLedger()?(same?'Goal removed.':'Goal saved.'):'Goal saved for this session. Browser storage is unavailable.';
      renderGoals();renderReadyGoals();
      [...box.children].find(other=>other.dataset.name===name)?.focus();
    });
    choice.dataset.name=name;choice.setAttribute('aria-pressed',String(at>=0));
    choice.append(element('b',name),element('small',at>=0&&!same?'You have your own':detail));return choice;
  }));
}
const goalSchedules={daily:'Every day',weekdays:'Weekdays',weekends:'Weekends'};
function goalApplies(goal,day){return calculate.goalApplies(goal,day);}
function goalOutcome(goal,day,sleepSlots,activitySlot){return calculate.goalOutcome(goal,daySlots(day-1),daySlots(day),sleepSlots,activitySlot);}
function updateGoalFields(){
  const wake=$('goalType').value==='wake';
  $('goalTimeField').hidden=!wake;$('goalTime').required=wake;
  for(const id of ['goalActivity','goalDirection','goalMinutes'])$(id+'Field').hidden=wake;
  $('goalActivity').required=!wake;$('goalMinutes').required=!wake;
  $('goalMinutes').min=$('goalDirection').value==='min'?'1':'0';
}
// `draft` fills in a new goal, for example what came out of an experiment.
function openGoalForm(index=null,draft=null){
  editingGoal=index;
  const goal=goals[index]??draft;
  $('goalFormTitle').textContent=goals[index]?'Edit goal':'Add goal';
  $('goalType').value=goal?.type??'wake';
  $('goalSchedule').value=goal?.schedule??'daily';
  $('goalTime').value=goal?.type==='wake'?goalClock(goal.target):'';
  $('goalMinutes').value=goal?.type==='activity'?goal.target:'';
  $('goalDirection').value=goal?.direction??'min';
  const available=activities.filter(activity=>!activity.deleted||activity.id===goal?.activityId);
  $('goalActivity').replaceChildren(option('','Choose an activity'),...available.map(activity=>option(activity.id,activity.name)));
  $('goalActivity').value=goal?.activityId??'';
  updateGoalFields();renderReadyGoals();
  $('goalForm').hidden=false;
  showAddress(true);
  $('goalType').focus();if(draft)$('goalForm').scrollIntoView({block:'center',behavior:'instant'});
}
// What the address says about the goal that is open. Its name stays out of it.
const goalKey=goal=>(goal.type==='wake'?'wake':goal.activityId+'-'+goal.direction)+'-'+goal.schedule;
function closeGoalForm(){
  editingGoal=null;
  $('goalForm').hidden=true;
  showAddress(true);
  $('addGoal').focus();
}
// The goals of a week, against each past week from Monday to Sunday: one bar per week, and how many reached the goal.
// Days that are not full are left out, so a week counts from four full days and stands for seven.
function goalWeeks(end,scope){
  const monday=end-(date(end).getUTCDay()+6)%7,rows=lifeFacts.rows(end),oldest=rows[0]?.day??end;
  const count=Math.min(52,Math.max(1,scope==='all'?Math.ceil((monday-oldest)/7):Math.floor(Number(scope)/7)));
  const weeks=Array.from({length:count},(_,i)=>monday-7*(count-i)).filter(start=>start+6>=oldest).map(start=>({start,days:rows.filter(row=>row.day>=start&&row.day<start+7)}));
  return progress.inGoalOrder([['workCreation','Work / Creation',row=>row.work],['productive','Productivity',row=>row.productive],['sleep','Sleep',row=>row.sleep],['family','Family',row=>row.family],
    ['sport','Sport',row=>row.sport],['reading','Reading',row=>row.reading],['learning','Learning',row=>row.learning],['screen','Screens + gaming',row=>row.screens]],([key])=>progress.goalRow(key))
    .map(([key,name,value])=>({name,limit:key==='screen',goal:progress.goalFor(key),weeks:weeks.map(({start,days})=>({start,hours:days.length<4?null:7*days.reduce((sum,row)=>sum+value(row),0)/days.length}))}))
    .filter(row=>row.goal>0&&row.weeks.some(week=>week.hours!==null));
}
function renderGoalWeeks(end,scope){
  const rows=goalWeeks(end,scope),root=$('goalWeeks');
  root.replaceChildren(...rows.map(({name,limit,goal,weeks})=>{
    const line=element('div',undefined,'goal-weeks'),known=weeks.filter(week=>week.hours!==null),good=week=>limit?week.hours<=goal:week.hours>=goal-.01;
    const one=n=>n.toLocaleString('en-GB',{maximumFractionDigits:1}),met=known.filter(good).length,most=Math.max(goal,...known.map(week=>week.hours))*1.05,bars=element('div',undefined,'goal-week-bars'),label=element('div');
    label.append(element('b',name),element('small',(limit?'Limit ':'Goal ')+one(goal)+' h a week'));
    bars.style.setProperty('--goal',100*goal/most+'%');bars.setAttribute('role','img');bars.setAttribute('aria-label',met+' of '+known.length+' weeks');
    for(const week of weeks){
      const bar=element('i');bar.style.height=week.hours===null?'0':Math.max(3,100*week.hours/most)+'%';
      if(week.hours!==null){bar.dataset.met=good(week);bar.title=fmt(week.start)+' – '+fmt(week.start+6)+': '+one(week.hours)+' h';}
      bars.append(bar);
    }
    line.append(label,bars,element('span',met+' of '+known.length+' weeks'));
    return line;
  }));
  return rows.length;
}
// keep: numbers that were typed and not saved yet stay in their fields.
function renderGoals(keep=false){progress.renderStarGoals(keep);progress.renderPlan();progress.renderStreaks();progress.renderReward();}
function removeGoal(index){
  if(!window.confirm('Remove this goal?'))return;
  if(!$('goalForm').hidden)closeGoalForm();
  goals.splice(index,1);
  $('goalStatus').textContent=persistLedger()?'Goal removed.':'Goal removed for this session. Browser storage is unavailable.';
  renderGoals(true);$('addGoal').focus();
}
// Goal against actual, in Insights: the weeks first, then every goal of one's own, day by day.
let goalProgressEnd=last;
function renderGoalProgress(until=goalProgressEnd){
  goalProgressEnd=until;
  const root=$('goalResults');
  root.replaceChildren();
  const end=until,scope=$('goalPeriod').value,start=scope==='all'?first:Math.max(first,end-Number(scope)+1);
  const weekly=renderGoalWeeks(end,scope);
  $('goalProgressDates').textContent=goals.length||weekly?dateRange(start,end):'';
  if(!goals.length){if(!weekly)root.append(element('p','Four full days in a week, and you see how close it came to your goals.','small'));return;}
  const sleepSlots=new Set(activities.flatMap((activity,i)=>activity.group.key==='sleep'?[String.fromCharCode(65+i)]:[]));
  for(const goal of progress.ownGoals()){
    const wake=goal.type==='wake',activityIndex=activities.findIndex(activity=>activity.id===goal.activityId);
    const activity=activities[activityIndex], activitySlot=activity?String.fromCharCode(65+activityIndex):null;
    const target=wake?'By '+goalClock(goal.target):(goal.direction==='min'?'At least ':'At most ')+goal.target+' min a day';
    const display=actual=>actual===null?'—':wake?goalClock(actual):actual+' min';
    const days=[];
    for(let day=end;day>=start;day--)if(goalApplies(goal,day))days.push({day,...goalOutcome(goal,day,sleepSlots,activitySlot)});
    const assessed=days.filter(row=>row.actual!==null),met=assessed.filter(row=>row.status==='Met').length;
    const card=element('article',undefined,'goal-result'),heading=element('div',undefined,'heading');
    const title=element('div');
    title.append(element('h3',wake?'Wake up':activity?.name??'Activity unavailable'),
      element('p',target+' · '+goalSchedules[goal.schedule]));
    heading.append(title);
    card.append(heading);
    const recent=assessed[0];
    card.append(element('p',recent?met+' of '+assessed.length+' measured days met · Latest measured '+fmt(recent.day)+' · '+display(recent.actual)+' · '+recent.status:'No measured days in this period.','goal-measured-summary'));
    if(wake)card.append(element('p','Wake-up is estimated from the end of the longest sleep block overlapping midnight to noon.','small'));
    const details=element('details'),wrap=element('div',undefined,'table-scroll'),table=element('table');
    details.append(element('summary','Daily comparison'));
    table.setAttribute('aria-label',(wake?'Wake-up':activity?.name??'Activity')+' goal versus actual');
    const head=table.createTHead().insertRow();
    for(const text of ['Date','Goal','Actual','Result']){const th=element('th',text);th.scope='col';head.append(th);}
    const body=table.createTBody();
    for(const row of days){
      const tr=body.insertRow();
      for(const value of [fmt(row.day),target,display(row.actual),row.status])tr.insertCell().textContent=value;
    }
    wrap.append(table);details.append(wrap);card.append(details);root.append(card);
  }
}
function renderRole(){
  $('roleField').replaceChildren(option('','Match from the role'),...window.lifeAlphaResources.fields.map(field=>option(field.key,field.name)));
  $('roleTitle').value=roleGoal?.title??'';$('roleField').value=roleGoal?.field??'';
  $('roleStatus').textContent='';
}
$('roleForm').addEventListener('submit',event=>{
  event.preventDefault();
  const title=$('roleTitle').value.trim(),field=$('roleField').value;
  roleGoal=title?{title,field}:null;
  persistLedger();
  const key=window.lifeAlphaResources.fieldFor(roleGoal);
  $('roleStatus').textContent=!key?'Role removed.':key==='general'&&!field?'Saved. There is no list for this role yet: choose the closest field to get better matches.':
    'Saved. Resources shows: '+window.lifeAlphaResources.fields.find(f=>f.key===key).name+'.';
});
$('addGoal').addEventListener('click',()=>openGoalForm());
$('starRows').addEventListener('click',event=>{const edit=event.target.closest('[data-goal]'),drop=event.target.closest('[data-goal-drop]');if(edit)openGoalForm(Number(edit.dataset.goal));if(drop)removeGoal(Number(drop.dataset.goalDrop));});
$('goalInsights').addEventListener('click',()=>openPart('insights','goalProgress'));
$('cancelGoal').addEventListener('click',closeGoalForm);
$('goalType').addEventListener('change',updateGoalFields);
$('goalDirection').addEventListener('change',updateGoalFields);
$('goalForm').addEventListener('submit',event=>{
  event.preventDefault();
  const type=$('goalType').value,schedule=$('goalSchedule').value;
  const [hours,minutes]=$('goalTime').value.split(':').map(Number);
  const goal=type==='wake'?{type,schedule,target:hours*60+minutes}:
    {type,schedule,target:$('goalMinutes').valueAsNumber,activityId:$('goalActivity').value,direction:$('goalDirection').value};
  if(!validGoal(goal))return;
  if(editingGoal===null)goals.push(goal);else goals[editingGoal]=goal;
  $('goalStatus').textContent=persistLedger()?'Goal saved.':'Goal saved for this session. Browser storage is unavailable.';
  closeGoalForm();renderGoals(true);
});
})
