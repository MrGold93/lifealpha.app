// Average ratings by weekday, and the Activities page.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const weekdayNames=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
let weekdayScope=null,weekdayChosen=false;
function weekdayAverages(records){
  const buckets=weekdayNames.map(name=>({name,sum:0,count:0}));
  for(const r of records){
    const b=buckets[(date(r.day).getUTCDay()+6)%7];
    b.sum+=r.score;b.count++;
  }
  return buckets.map(b=>({...b,average:b.count?b.sum/b.count:null}));
}
function renderWeekdayRatings(){
  const scope=$('weekdayScope');
  const years=[...new Set(currentDays.map(day=>date(day[0]).getUTCFullYear()))].sort((a,b)=>b-a);
  const options=[...years.map(year=>[String(year),String(year)]),['all','All history']];
  // In the first weeks of a year its few days say little, so the graph starts with the year before. An own choice stays.
  const full=[...dailyRatings.values()].filter(r=>r.rank).map(r=>r.day),usual=window.lifeCalculations.usualYear(full);
  if(!weekdayChosen||!options.some(([value])=>value===weekdayScope))weekdayScope=options.some(([value])=>value===String(usual))?String(usual):options[0][0];
  if(scope.options.length!==options.length||options.some(([value,label],i)=>scope.options[i].value!==value||window.lifeLanguage.source(scope.options[i])!==label)){
    scope.replaceChildren(...options.map(([value,label])=>{
      const item=element('option',label);item.value=value;return item;
    }));
  }
  if(scope.value!==weekdayScope)scope.value=weekdayScope;
  const provisional=$('weekdayProvisional').checked;
  const eligible=[...dailyRatings.values()].filter(r=>r.rank||provisional);
  const byYear=new Map(years.map(y=>[y,[]]));
  for(const record of eligible)byYear.get(date(record.day).getUTCFullYear())?.push(record);
  const records=weekdayScope==='all'?eligible:byYear.get(Number(weekdayScope))??[];
  const rows=weekdayAverages(records),graph=$('weekdayBars');
  const scopes=[eligible,...byYear.values()];
  const peak=Math.max(0,...scopes.flatMap(records=>weekdayAverages(records).map(row=>row.average??0)));
  const scaleMax=Math.max(10,Math.ceil(peak/10)*10);
  $('weekdayAxisMid').textContent=ratingText(scaleMax/2);
  $('weekdayAxisMax').textContent=ratingText(scaleMax);
  graph.replaceChildren();
  for(const [i,row] of rows.entries()){
    const line=element('div',undefined,'weekday-bar-row');
    const label=element('span',row.name,'weekday-name');
    const track=element('div',undefined,'weekday-track');
    track.setAttribute('aria-hidden','true');
    const bar=element('span');
    bar.style.width=(row.average===null?0:100*row.average/scaleMax)+'%';
    bar.style.setProperty('--weekday-color',i<5?'#267652':'#4763a0');
    track.append(bar);
    const score=element('strong',row.average===null?'—':ratingText(row.average));
    const count=element('span',row.count+' '+(row.count===1?'day':'days'),'weekday-count');
    line.append(label,track,score,count);graph.append(line);
  }
  const summaries=$('weekdaySummary');
  summaries.replaceChildren();
  for(const [label,subset] of [['Weekdays',rows.slice(0,5)],['Weekend',rows.slice(5)]]){
    const means=subset.flatMap(row=>row.average===null?[]:[row.average]);
    const avg=means.length?means.reduce((a,b)=>a+b,0)/means.length:null;
    const item=element('div',undefined,'weekday-highlight');
    item.append(element('strong',avg===null?'—':ratingText(avg)),element('span',label));
    summaries.append(item);
  }
  const newest=years[0],few=full.filter(day=>date(day).getUTCFullYear()===newest).length;
  $('weekdayNote').textContent=(provisional?'Includes provisional ratings for partial days. ':'Only fully logged days are included. ')+'Weekday and weekend summaries give each day of the week equal weight.'+(!weekdayChosen&&usual!==null&&usual<newest?' '+newest+' has '+few+' full '+(few===1?'day':'days')+' so far, so '+usual+' is shown.':'');
}
$('weekdayScope').addEventListener('change',()=>{
  weekdayScope=$('weekdayScope').value;weekdayChosen=true;renderWeekdayRatings();
});
$('weekdayProvisional').addEventListener('change',renderWeekdayRatings);

render();
const observer=new ResizeObserver(()=>{drawChart();drawRatingTrend();drawDisciplineCorrelation();drawDisciplineTrend();drawDailyRatingsChart();drawDisciplineTrend('Breakdown');drawDailyRatingsChart('Breakdown');});
observer.observe($('trend'));observer.observe($('ratingDailyTrend'));
observer.observe($('disciplineCorrelation'));observer.observe($('disciplineTrend'));
observer.observe($('dailyRatingsChart'));
observer.observe($('dailyRatingsChartBreakdown'));observer.observe($('disciplineTrendBreakdown'));


let catalogueTarget=null,draggedActivity=null;
const colorStatus=$('catalogueStatus');
function nextCode(group,activity){
  const prefix=String(groups.indexOf(group)+1);
  if(activity?.id.split('.')[0]===prefix)return activity.id;
  const used=new Set(activities.flatMap(a=>[a.id,a.code]));
  for(let i=1;i<=99;i++){
    const code=prefix+'.'+String(i).padStart(2,'0');
    if(!used.has(code))return code;
  }
  return null;
}
function hasNameConflict(group,name,id){
  return activities.some(a=>a.group===group&&a.id!==id&&a.name.toLowerCase()===name.toLowerCase());
}
function setCatalogueStatus(message,saved=true){
  colorStatus.textContent=message+(saved?'':' Browser storage is unavailable. The change will be lost when this page closes.');
  colorStatus.classList.toggle('entry-storage-error',!saved);
}
function commitCatalogue(message,id){
  const saved=persistLedger();
  rebuildCatalogue();rebuildLedger();renderCatalogue();renderEntry();render();
  if(id)$('catalogueTables').querySelector('[data-edit-id="'+id+'"]')?.focus();
  setCatalogueStatus(message,saved);
}
function assignGroup(activity,code){
  if(code===activity.id)delete catalogueMoves[activity.id];
  else catalogueMoves[activity.id]=code;
}
function moveActivity(id,group){
  const activity=activities.find(a=>a.id===id);
  if(!activity||activity.group===group)return;
  const code=nextCode(group,activity);
  if(!code){setCatalogueStatus(group.name+' has no available activity codes.');return;}
  if(hasNameConflict(group,activity.name,id)){
    setCatalogueStatus(group.name+' already has an activity named '+activity.name+'. Rename one before moving.');return;
  }
  assignGroup(activity,code);
  commitCatalogue('Moved '+activity.name+' to '+group.name+' ('+code+'). Its logged hours now count toward '+group.name+'.',id);
}
function renderCatalogue(){
  const root=$('catalogueTables');
  root.replaceChildren();
  renderDeletedActivities();
  for(const group of groups){
    const items=activities.filter(a=>!a.deleted&&a.group===group).sort((a,b)=>a.code.localeCompare(b.code));
    const card=element('section',undefined,'card catalogue-card');
    card.dataset.category=group.key;
    card.setAttribute('aria-label',group.name+' activities');
    card.style.setProperty('--group',group.color);
    card.style.setProperty('--group-tint',tint(group.color,.93));
    card.addEventListener('dragover',e=>{
      if(!draggedActivity||draggedActivity.group===group)return;
      e.preventDefault();
      e.dataTransfer.dropEffect='move';
      card.classList.add('drop-ready');
    });
    card.addEventListener('dragleave',e=>{
      if(!e.relatedTarget||!card.contains(e.relatedTarget))card.classList.remove('drop-ready');
    });
    card.addEventListener('drop',e=>{
      if(!draggedActivity)return;
      e.preventDefault();
      card.classList.remove('drop-ready');
      const {id}=draggedActivity;draggedActivity=null;
      moveActivity(id,group);
    });
    const title=element('div');
    title.append(element('h2',(groups.indexOf(group)+1)+' '+group.name),element('p',items.length+(items.length===1?' subcategory':' subcategories'),'catalogue-count'));
    const controls=element('div',undefined,'buttons');
    const pickerLabel=element('label','Group colour','group-colour');
    const picker=element('input');
    picker.type='color';picker.value=group.color;
    picker.disabled=group.key==='sleep';
    if(picker.disabled)pickerLabel.textContent='Fixed blue';
    picker.setAttribute('aria-label',group.name+' group colour');
    picker.addEventListener('input',()=>card.style.setProperty('--group',picker.value));
    picker.addEventListener('change',()=>{
      groupColours[group.key]=picker.value;
      commitCatalogue('Updated the '+group.name+' colour.');
      $('catalogueTables').querySelector('[data-category="'+group.key+'"] input[type=color]')?.focus();
    });
    pickerLabel.append(picker);
    const add=button('+ Add activity','btn',()=>openCatalogue(group));
    add.setAttribute('aria-label','Add '+group.name.toLowerCase()+' activity');
    add.disabled=nextCode(group)===null;
    const categoryActions=element('div',undefined,'buttons category-actions');
    categoryActions.append(button('Rename','btn',()=>openCategoryDialog(group)),add);
    controls.append(pickerLabel,categoryActions);
    const table=element('table',undefined,'catalogue-table');
    const hdr=headingRow(table,['Code','Activity','Screen use','Points','']);
    for(const th of hdr.cells)th.classList.remove('num');
    hdr.cells[4].append(element('span','Actions','sr'));
    const body=table.createTBody();
    if(!items.length){
      const cell=body.insertRow().insertCell();
      cell.colSpan=5;cell.textContent='Drop an activity here or add a new one.';
    }
    for(const activity of items){
      const row=body.insertRow();
      row.className='catalogue-drag-row';row.draggable=true;
      row.style.setProperty('--row-tint',activity.pale);
      row.addEventListener('dragstart',e=>{
        draggedActivity=activity;
        e.dataTransfer.setData('text/plain',activity.id);
        e.dataTransfer.effectAllowed='move';
        row.classList.add('drag-source');
      });
      row.addEventListener('dragend',()=>{
        draggedActivity=null;
        row.classList.remove('drag-source');
        for(const target of root.querySelectorAll('.drop-ready'))target.classList.remove('drop-ready');
      });
      const code=element('span',activity.code,'activity-code');
      code.style.setProperty('--shade',activity.pale);
      const codeCell=element('td');
      const grip=element('span','⠿','drag-grip');grip.setAttribute('aria-hidden','true');
      codeCell.append(grip,code);
      const name=element('th',activity.name);name.scope='row';
      const edit=button('Edit','btn catalogue-edit',()=>openCatalogue(group,activity));
      edit.dataset.editId=activity.id;
      edit.setAttribute('aria-label','Edit or move '+activity.name);
      const actions=element('td');actions.append(edit);
      const pointsCell=element('td',(activity.points>0?'+':'')+String(activity.points).replace('-','−'),'catalogue-points');
      pointsCell.append(element('small',excelWeight(activity)?.name??'Neutral'));
      row.append(codeCell,name,element('td',activity.screen.name),pointsCell,actions);
    }
    const scroll=element('div',undefined,'table-scroll');scroll.append(table);
    card.append(title,controls,scroll);root.append(card);
  }
}
let editedCategory=null;
function openCategoryDialog(group=null){
  editedCategory=group;
  $('categoryDialogTitle').textContent=group?'Rename category':'Add category';
  $('categoryName').value=group?.name??'';
  $('categoryError').textContent='';
  $('categoryDialog').showModal();
  $('categoryName').focus();
}
$('addCategory').addEventListener('click',()=>openCategoryDialog());
$('cancelCategory').addEventListener('click',()=>$('categoryDialog').close());
$('categoryForm').addEventListener('submit',event=>{
  event.preventDefault();
  const name=$('categoryName').value.trim();
  if(!name||groups.some(group=>group!==editedCategory&&group.name.toLowerCase()===name.toLowerCase())){
    $('categoryError').textContent='Enter a unique category name.';
    return;
  }
  if(editedCategory){
    editedCategory.name=name;
    groupNames[editedCategory.key]=name;
  }else enabled.add(appendCategory(name));
  $('categoryDialog').close();
  commitCatalogue((editedCategory?'Renamed category to ':'Added category ')+name+'.');
});
function updateCatalogueContext(){
  const group=groups.find(g=>g.key===$('catalogueGroup').value);
  const activity=activities.find(a=>a.id===catalogueTarget);
  const code=activity?.group===group?activity.code:nextCode(group,activity);
  $('catalogueContext').textContent=code?group.name+' · '+code:group.name+' has no available activity codes.';
}
function openCatalogue(group,activity){
  if(!activity&&!nextCode(group))return;
  catalogueTarget=activity?.id??null;
  $('deleteActivity').hidden=!activity;
  $('catalogueDialogTitle').textContent=activity?'Edit activity':'Add activity';
  $('catalogueMessage').textContent='';
  $('catalogueName').value=activity?.name??'';
  $('catalogueScreen').value=activity?.screen.name??'Unknown';
  $('cataloguePoints').value=String(activity?.points??0);
  $('catalogueGroup').replaceChildren(...groups.map(item=>{
    const option=element('option',item.name);option.value=item.key;return option;
  }));
  $('catalogueGroup').value=group.key;
  updateCatalogueContext();
  $('catalogueDialog').showModal();
  $('catalogueName').focus();
}
$('catalogueGroup').addEventListener('change',updateCatalogueContext);
$('catalogueCancel').addEventListener('click',()=>$('catalogueDialog').close());
$('catalogueForm').addEventListener('submit',e=>{
  e.preventDefault();
  const group=groups.find(g=>g.key===$('catalogueGroup').value);
  const activity=activities.find(a=>a.id===catalogueTarget);
  const code=activity?.group===group?activity.code:nextCode(group,activity);
  const points=activity?.points??0;
  const details={name:$('catalogueName').value.trim(),screen:$('catalogueScreen').value,points};
  if(!code){$('catalogueMessage').textContent='Choose a category with an available activity code.';return;}
  if(!validActivity(details)){$('catalogueMessage').textContent='Enter an activity name and choose a screen status.';return;}
  if(hasNameConflict(group,details.name,catalogueTarget)){
    $('catalogueMessage').textContent='An activity with that name already exists in this category.';return;
  }
  if(activity){
    catalogueEdits[activity.id]=details;
    if(activity.group!==group)assignGroup(activity,code);
  }else additions.push({code,...details});
  $('catalogueDialog').close();
  const message=activity?(activity.group===group?'Updated ':'Moved '):'Added ';
  commitCatalogue(message+details.name+' · '+group.name+' ('+code+').',activity?.id??code);
});


function renderDeletedActivities(){
  const deleted=activities.filter(a=>a.deleted&&!a.joined);
  const section=$('deletedActivities');
  section.hidden=!deleted.length;
  const root=$('deletedList');
  root.replaceChildren();
  for(const activity of deleted){
    const row=element('div',undefined,'deleted-row');
    const key=element('span',activity.code,'activity-code');
    key.style.setProperty('--shade',activity.pale);
    const restore=button('Restore','btn',()=>{
      deletedActivities.delete(activity.id);
      commitCatalogue('Restored '+activity.name+'.',activity.id);
    });
    restore.setAttribute('aria-label','Restore '+activity.name);
    const label=element('span');label.append(key,activity.name+' · '+activity.group.name);
    row.append(label,restore);root.append(row);
  }
}
$('deleteActivity').addEventListener('click',()=>{
  const activity=activities.find(a=>a.id===catalogueTarget&&!a.deleted);
  if(!activity)return;
  deletedActivities.add(activity.id);
  $('catalogueDialog').close();
  commitCatalogue('Deleted '+activity.name+' from the picker. Its logged time is still included in reports.');
  $('deletedActivities').open=true;
  $('deletedList').querySelector('button')?.focus();
});
})
