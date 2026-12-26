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
function openGoalForm(index=null){
  editingGoal=index;
  const goal=goals[index];
  $('goalFormTitle').textContent=goal?'Edit goal':'Add goal';
  $('goalType').value=goal?.type??'wake';
  $('goalSchedule').value=goal?.schedule??'daily';
  $('goalTime').value=goal?.type==='wake'?goalClock(goal.target):'';
  $('goalMinutes').value=goal?.type==='activity'?goal.target:'';
  $('goalDirection').value=goal?.direction??'min';
  const available=activities.filter(activity=>!activity.deleted||activity.id===goal?.activityId);
  $('goalActivity').replaceChildren(option('','Choose an activity'),...available.map(activity=>option(activity.id,activity.name)));
  $('goalActivity').value=goal?.activityId??'';
  updateGoalFields();
  $('goalForm').hidden=false;
  $('goalType').focus();
}
function closeGoalForm(){
  editingGoal=null;
  $('goalForm').hidden=true;
  $('addGoal').focus();
}
function renderGoals(){
  progress.renderStarGoals();progress.renderStreaks();
  const root=$('goalResults');
  root.replaceChildren();
  const end=last,scope=$('goalPeriod').value,start=scope==='all'?first:Math.max(first,end-Number(scope)+1);
  $('goalProgressDates').textContent=goals.length?dateRange(start,end):'';
  if(!goals.length){root.append(element('p','Add a goal to see how your actual time compares.','small'));return;}
  const sleepSlots=new Set(activities.flatMap((activity,i)=>activity.group.key==='sleep'?[String.fromCharCode(65+i)]:[]));
  for(const [index,goal] of goals.entries()){
    const wake=goal.type==='wake',activityIndex=activities.findIndex(activity=>activity.id===goal.activityId);
    const activity=activities[activityIndex], activitySlot=activity?String.fromCharCode(65+activityIndex):null;
    const target=wake?'By '+goalClock(goal.target):(goal.direction==='min'?'At least ':'At most ')+goal.target+' min a day';
    const display=actual=>actual===null?'—':wake?goalClock(actual):actual+' min';
    const days=[];
    for(let day=end;day>=start;day--)if(goalApplies(goal,day))days.push({day,...goalOutcome(goal,day,sleepSlots,activitySlot)});
    const assessed=days.filter(row=>row.actual!==null),met=assessed.filter(row=>row.status==='Met').length;
    const card=element('article',undefined,'goal-result'),heading=element('div',undefined,'heading');
    const title=element('div'),actions=element('div',undefined,'buttons');
    title.append(element('h3',wake?'Wake up':activity?.name??'Activity unavailable'),
      element('p',target+' · '+goalSchedules[goal.schedule]));
    actions.append(button('Edit','btn',()=>openGoalForm(index)),button('Remove','btn quiet',()=>{
      if(!window.confirm('Remove this goal?'))return;
      if(!$('goalForm').hidden)closeGoalForm();
      goals.splice(index,1);
      $('goalStatus').textContent=persistLedger()?'Goal removed.':'Goal removed for this session. Browser storage is unavailable.';
      renderGoals();
    }));
    heading.append(title,actions);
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
$('starRows').addEventListener('click',event=>{const edit=event.target.closest('[data-goal]');if(edit)openGoalForm(Number(edit.dataset.goal));});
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
  closeGoalForm();renderGoals();
});
})
