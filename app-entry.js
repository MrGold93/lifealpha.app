// Entering time: copies, templates, the calendar file, the slots and the choice of an activity.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
// Most days look like another one. This fills the times that are still open with those of an earlier day, and never changes a time
// that is logged. Today is only filled up to now, because the rest has not happened yet.
// Every change of the log can be taken back and done again, one after the other. Only the times of that change go back, so what came from somewhere else stays.
let undoSteps=[],redoSteps=[];
function remember(before,after){undoSteps=[...undoSteps,{day:entryDay,before,after}].slice(-50);redoSteps=[];}
function stepBack(redo){
  const step=(redo?redoSteps:undoSteps).pop();
  if(!step)return;
  (redo?undoSteps:redoSteps).push(step);
  const [now,then]=redo?[step.before,step.after]:[step.after,step.before];
  const saved=saveDay(step.day,[...daySlots(step.day)].map((c,i)=>now[i]!==then[i]&&c===now[i]?then[i]:c).join(''));
  setEntryDay(step.day);
  refreshEntryChange(saved,(redo?'Redid the change on ':'Undid the last change on ')+fmt(step.day)+'.');
}
function copiedDay(back){
  const now=new Date(),today=localToday(),source=daySlots(entryDay-back);
  const until=entryDay<today?48:entryDay>today?0:now.getHours()*2+Math.floor(now.getMinutes()/30);
  const usable=c=>c!=='-'&&activities[c.charCodeAt(0)-65]?.deleted===false;
  return [...daySlots(entryDay)].map((c,i)=>c==='-'&&i<until&&usable(source[i])?source[i]:c).join('');
}
const copyButtons=[...document.querySelectorAll('.entry-copy [data-back]')];
function renderCopies(){
  for(const copy of copyButtons){
    const back=Number(copy.dataset.back),name=fmt(entryDay-back);
    const weekday=new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'}).format(date(entryDay-back));
    copy.textContent=back===1?(entryDay===localToday()?'Yesterday':'The day before'):entryDay===localToday()?'Last '+weekday:weekday+' before';
    copy.disabled=copiedDay(back)===daySlots(entryDay);
    copy.title=copy.disabled?'Nothing to fill in from '+name:'Fill the open times with those of '+name;
  }
  const other=Array.from({length:14},(_,i)=>i+1).filter(back=>back!==1&&back!==7&&copiedDay(back)!==daySlots(entryDay)),first=element('option','Another day');first.value='';
  $('copyDay').replaceChildren(first,...other.map(back=>{const node=element('option',new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'}).format(date(entryDay-back))+' · '+fmt(entryDay-back));node.value=back;return node;}));
  $('copyDay').disabled=!other.length;
}
for(const copy of copyButtons)copy.addEventListener('click',()=>copyFrom(Number(copy.dataset.back)));
$('copyDay').addEventListener('change',()=>{if($('copyDay').value)copyFrom(Number($('copyDay').value));});
function copyFrom(back){
  const before=daySlots(entryDay),after=copiedDay(back);
  if(after===before)return;   // time has passed since the button was drawn
  const filled=[...after].filter((c,i)=>c!==before[i]).length;
  clearSelection();
  remember(before,after);
  refreshEntryChange(saveDay(entryDay,after),'Filled '+slotLength(filled)+' from '+fmt(entryDay-back)+'. Change what was different.');
  if(before.includes('-')&&!after.includes('-'))showLoggingReward(entryDay);
}
// ---------- faster logging ----------
const quickLog=window.lifeQuickLog,usableSlot=c=>c!=='-'&&activities[c.charCodeAt(0)-65]?.deleted===false;
const passedSlots=day=>{const now=new Date(),today=localToday();return day<today?48:day>today?0:now.getHours()*2+Math.floor(now.getMinutes()/30);};
const templateSlots=codes=>codes.map(code=>{const i=activities.findIndex(a=>a.id===countedId(code));return i<0?'-':String.fromCharCode(65+i);}).join('');
function fillFrom(source,name){
  const before=daySlots(entryDay),after=quickLog.fill(before,source,passedSlots(entryDay),usableSlot);
  if(after===before){$('entryStatus').textContent='Nothing to fill in: no open time matches.';return false;}
  const filled=[...after].filter((c,i)=>c!==before[i]).length;
  clearSelection();remember(before,after);
  refreshEntryChange(saveDay(entryDay,after),'Filled '+slotLength(filled)+' from '+name+'. Change what was different.');
  if(before.includes('-')&&!after.includes('-'))showLoggingReward(entryDay);
  return true;
}
function renderQuickLog(){
  const usual=quickLog.usual(entryDay,daySlots),weekday=new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'}).format(date(entryDay));
  $('fillUsual').textContent='Usual '+weekday;
  $('fillUsual').disabled=!usual||quickLog.fill(daySlots(entryDay),usual,passedSlots(entryDay),usableSlot)===daySlots(entryDay);
  $('fillUsual').title=usual?'What you do at each time on most '+weekday+'s':'After three fully logged '+weekday+'s';
  const choice=(value,text)=>{const node=element('option',text);node.value=value;return node;},named=element('optgroup'),change=element('optgroup');
  named.label='Fill with';named.append(...dayTemplates.map((t,i)=>choice('use'+i,t.name)));
  change.label='Change';change.append(choice('save','Save this day as a template…'),...dayTemplates.map((t,i)=>choice('drop'+i,'Remove '+t.name)));
  $('dayTemplate').replaceChildren(choice('','Templates'),...(dayTemplates.length?[named]:[]),change);
}
$('fillUsual').addEventListener('click',()=>{const usual=quickLog.usual(entryDay,daySlots);if(usual)fillFrom(usual,'your usual day');});
$('dayTemplate').addEventListener('change',()=>{
  const [,act,i]=$('dayTemplate').value.match(/^(use|save|drop)(\d*)$/)??[];
  if(act==='use')fillFrom(templateSlots(dayTemplates[i].codes),dayTemplates[i].name);
  if(act==='drop'){dayTemplates=dayTemplates.filter((_,n)=>n!==Number(i));persistLedger();}
  if(act==='save'){$('templateForm').hidden=false;$('templateName').value='';$('templateName').focus();}
  renderQuickLog();
});
$('templateForm').addEventListener('submit',event=>{
  event.preventDefault();
  const name=$('templateName').value.trim(),slots=daySlots(entryDay);
  if(!name||!/[^-]/.test(slots)){$('entryStatus').textContent=name?'Log some time first, then save the day as a template.':'Give the template a name.';return;}
  dayTemplates=[...dayTemplates.filter(t=>t.name!==name),{name,codes:[...slots].map(c=>activities[c.charCodeAt(0)-65]?.id??'')}].slice(-20);
  persistLedger();$('templateForm').hidden=true;renderQuickLog();$('entryStatus').textContent='Saved '+name+' as a template.';
});
$('cancelTemplate').addEventListener('click',()=>{$('templateForm').hidden=true;});
function addQuickRow(code='',from=-1,to=-1){
  const row=element('div',undefined,'quick-row'),what=element('select'),times=[['From',from],['To',to]].map(([name,at])=>{
    const select=element('select');select.setAttribute('aria-label',name);
    select.append(...Array.from({length:48},(_,i)=>{const node=element('option',clock(i));node.value=i;node.selected=i===at;return node;}));return select;
  });
  what.setAttribute('aria-label','Activity');
  what.append(...activities.filter(a=>!a.deleted).map(a=>{const node=element('option',a.name);node.value=a.id;node.selected=a.id===code;return node;}));
  row.append(what,times[0],element('span','to'),times[1]);$('quickRows').append(row);
}
$('quickLog').addEventListener('toggle',()=>{
  if($('quickLog').open&&!$('quickRows').children.length)for(const row of [['3.01',46,14],['1.03',18,24],['1.03',26,34],['2.01',36,40]])addQuickRow(...row);
});
$('quickAdd').addEventListener('click',()=>addQuickRow('',40,42));
$('quickFill').addEventListener('click',()=>{
  const list=[...$('quickRows').children].map(row=>{const [what,from,to]=row.querySelectorAll('select');return {letter:String.fromCharCode(65+activities.findIndex(a=>a.id===what.value)),from:Number(from.value),to:Number(to.value)};});
  if(fillFrom(quickLog.blocks(list),'your blocks'))$('quickLog').open=false;
});
// Events of a calendar file fill open times. What does that is fetched the first time a file is chosen.
$('calendarFile').addEventListener('change',async()=>{
  try{
    await (calendarCode??=Promise.all([loadScript('calendar-file.js'),loadScript('calendar-fill.js')]));
  }catch(error){calendarCode=null;$('calendarStatus').textContent=error.message;return;}
  calendarFill??=window.lifeCalendarFill({$,element,activities,eventKinds,closestActivity,averageFormat:focusAverageFormat,slotLength,localToday,iso,daySlots,saveDay,persistLedger,passedSlots,usableSlot,fill:quickLog.fill,
    forgetSteps(){clearSelection();undoSteps=[];redoSteps=[];},
    changed(){rebuildLedger();updateDateControls();renderEntry();render();}});
  await calendarFill();
});
let calendarFill=null,calendarCode=null;
// After three days or more away. It names no missed days as a failure, and offers the two quickest ways on.
let backBefore=null;
function renderWelcomeBack(){
  const today=localToday(),started=currentDays.map(row=>row[0]).filter(day=>day<=today&&dailyRatings.get(day)?.logged),latestDay=started.at(-1),away=latestDay===undefined?0:today-latestDay;
  if(backBefore)return;
  $('welcomeBack').hidden=started.length<3||away<3;
  $('welcomeBackText').textContent='Good to see you again. Start with today, the days between can stay open.';
  $('backFill').hidden=!openDays().length;
}
function openDays(){
  const today=localToday(),days=[];
  for(let day=today-1;day>today-15;day--)if(daySlots(day)==='-'.repeat(48)){const usual=quickLog.usual(day,daySlots);if(usual&&!usual.includes('-'))days.push([day,usual]);}
  return days;
}
$('backFill').addEventListener('click',()=>{
  const days=openDays();backBefore=days.map(([day])=>day);
  for(const [day,usual] of days)saveDay(day,usual);
  rebuildLedger();updateDateControls();render();routeView(false);
  $('welcomeBackText').textContent='Filled '+days.length+(days.length===1?' day':' days')+' with your usual week. Correct what was different in Data.';
  $('backFill').hidden=true;$('backUndo').hidden=false;
});
$('backUndo').addEventListener('click',()=>{
  for(const day of backBefore)saveDay(day,'-'.repeat(48));
  backBefore=null;$('backUndo').hidden=true;rebuildLedger();updateDateControls();render();routeView(false);
});
// One tap for what is used most. With times selected it fills them. Without, it stays in the hand: every time that is dragged over or tapped gets it.
const slotRoot=$('entrySlots');
let brush=null;
const firstActivities=['3.01','1.03','4.01','2.01','1.04','2.05','4.02','1.02'],letterOf=id=>String.fromCharCode(65+activities.findIndex(a=>a.id===countedId(id)));
const oftenUsed=()=>quickLog.often(entryDay,daySlots,usableSlot,firstActivities.map(letterOf));
function renderOften(){
  if(brush&&!usableSlot(brush))brush=null;
  const list=oftenUsed();
  if(brush&&!list.includes(brush))list.push(brush);
  $('oftenUsed').replaceChildren(...list.map(letter=>{
    const activity=activities[letter.charCodeAt(0)-65],chip=button(activity.name,'btn often',()=>{
      if(selectedSlots().length){brush=null;applySelection(letter);}
      else brush=brush===letter?null:letter;
      renderOften();[...$('oftenUsed').children].find(other=>other.dataset.letter===letter)?.focus({preventScroll:true});
    });
    chip.dataset.letter=letter;chip.style.setProperty('--accent',activity.color);chip.setAttribute('aria-pressed',String(brush===letter));return chip;
  }));
  $('oftenNote').textContent=brush?'Now drag or tap its times. Press it again to stop.':'Press one, then drag or tap its times.';
  slotRoot.classList.toggle('painting',!!brush);
}
// The selected times get the activity in the hand, or the list opens.
function fillSelected(){if(brush)applySelection(brush);else openActivityPicker();}
// What is usual at the times that are still open. Nothing is filled in before it is pressed.
function renderSuggestions(){
  const list=quickLog.suggest(entryDay,daySlots,passedSlots(entryDay),usableSlot);
  $('usualBlocks').hidden=!list.length;
  $('usualList').replaceChildren(...list.map(({letter,from,to},at)=>{
    const activity=activities[letter.charCodeAt(0)-65],chip=button(undefined,'btn often',()=>{
      fillFrom(quickLog.blocks([{letter,from,to:to%48}]),'your usual day');
      ($('usualList').children[at]??$('usualList').lastElementChild??$('entryUndo')).focus({preventScroll:true});
    });
    chip.append(element('span',activity.name),element('small',clock(from)+'–'+clock(to)));chip.style.setProperty('--accent',activity.color);return chip;
  }));
}
function renderEntry(){
  renderQuickLog();
  const values=daySlots(entryDay);
  const filled=48-[...values].filter(c=>c==='-').length;
  $('entryDate').value=iso(entryDay);
  renderFocusEntry();
  $('entryProgress').value=filled;
  $('entryProgressLabel').textContent=filled+' of 48 time slots logged'+(filled===48?' · Complete':'');
  $('entryUndo').disabled=!undoSteps.length;$('entryRedo').disabled=!redoSteps.length;
  renderOften();renderSuggestions();
  renderCopies();
  renderEntryRating();
  window.renderAnswers?.();
  $('dayType').replaceChildren(...dayTypeOptions(entryDay));$('dayTypeNote').hidden=!dayOff(entryDay);
  const streak=loggingStreaks(completeDates,localToday(),dayOff,7);
  $('loggingStreak').textContent='Logging streak: '+streak.current+' '+(streak.current===1?'day':'days')+' · Best: '+streak.longest;
  for(const [i,slot] of slotButtons.entries()){
    const activity=activities[values.charCodeAt(i)-65];
    const name=activity?.name??'Unassigned';
    slot.dataset.filled=String(Boolean(activity));
    slot.style.setProperty('--fill',activity?.pale??'#fff');
    slot.style.setProperty('--accent',activity?.color??'transparent');
    slot.lastElementChild.textContent=name;
    slot.setAttribute('aria-label',clock(i)+' to '+clock(i+1)+', '+name);
    slot.title=clock(i)+' – '+clock(i+1)+' · '+name;
  }
  renderEntrySelection();
}
// "Log time" opens today at the first half hour that has passed and is still open, or at this half hour when none is.
let openLog=false;
function nextOpenSlot(){
  const passed=passedSlots(entryDay),open=daySlots(entryDay).slice(0,passed).indexOf('-');
  return open<0?Math.min(passed,47):open;
}
function showNextOpen(){
  openLog=false;entryCursor=nextOpenSlot();renderEntrySelection();
  const slot=slotButtons[entryCursor];
  slot.scrollIntoView({block:'center',behavior:'instant'});slot.focus({preventScroll:true});
  for(const other of slotButtons)other.classList.toggle('next-open',other===slot);
}
for(const link of document.querySelectorAll('.side-log,.phone-log,#backToday'))link.addEventListener('click',event=>{
  event.preventDefault();setEntryDay(localToday());openLog=true;
  if(lifeRoutes.page()==='entry')showNextOpen();else lifeRoutes.go('entry');
});
function setEntryDay(day){
  if(!Number.isInteger(day)||day<minEntryDay||day>maxEntryDay)return;
  entryDay=day;clearSelection();entryCursor=0;
  for(const slot of slotButtons)slot.classList.remove('next-open');
  renderEntry();showAddress();
}
// Two devices changed the same thing: both answers side by side, and one tap takes the other one.
const conflictDays={focusEdits:['M.R.','Focus','N.R.'],energy:['Morning energy','Evening energy']},reviewParts={proud:'What are you proud of?',change:'What will you do differently?',focus:'Goal to put first next',focus2:'And one more',family:'Family time, apart from the hours',rest:'Did free time leave you rested?',learned:'What did you learn, and where did you use it?',plan:'One plan with your family or friends'};
function conflictText(c){
  const activity=letter=>letter==='-'?'Unassigned':activities[letter.charCodeAt(0)-65]?.name??'Unassigned',shown=value=>value===null||value===undefined||value===''?'Empty':String(value);
  if(c.field==='slots')return {when:fmt(Number(c.key))+' · '+clock(c.from)+'–'+clock(c.to),what:'',kept:activity(c.kept),other:activity(c.other)};
  if(c.field==='dayTypes'){const [kept,other]=[c.kept,c.other].map(type=>dayTypeNames[type]??'Ordinary day');return {when:fmt(Number(c.key)),what:'Kind of day',kept,other};}
  const [kept,other]=[c.kept,c.other].map(value=>c.field==='results'&&value!==null?25*value+'%':shown(value));
  return {when:c.field==='reviews'?'Review':fmt(Number(c.key)),what:c.field==='results'?'What got done':c.field==='reviews'?reviewParts[c.i]??'':conflictDays[c.field][c.i]??'',kept,other};
}
function takeOther(c){
  const day=Number(c.key);
  // A half hour changed again since then keeps its newest answer.
  if(c.field==='slots')saveDay(day,[...daySlots(day)].map((letter,i)=>i>=c.from&&i<c.to&&letter===c.kept?c.other:letter).join(''));
  else if(c.field==='dayTypes'){if(Object.hasOwn(dayTypeNames,c.other))dayTypes[day]=c.other;else delete dayTypes[day];}
  else if(c.field==='results'){if(c.other===null)delete results[day];else results[day]=c.other;}
  else if(c.field==='reviews'){const {[c.i]:_,...rest}=reviews[c.key]??{};reviews={...reviews,[c.key]:c.other===null?rest:{...rest,[c.i]:c.other}};}
  else{const store=c.field==='energy'?energy:focusEdits,values=[...(store[day]??Array(conflictDays[c.field].length).fill(null))];values[c.i]=c.other;store[day]=values;}
}
// Fifty at a time, so that the window stays quick. The next ones follow when these are answered.
const shownConflicts=()=>conflicts.slice(0,50);
// What the answers can change, from before each of them. Nothing else can change while the window is open, so Undo brings all of it back.
let conflictUndo=[];
const conflictStores=[savedSlots,results,energy,focusEdits,dayTypes];
function settleConflicts(answered,take){
  conflictUndo.push({conflicts,reviews,stores:conflictStores.map(store=>({...store}))});
  if(take)for(const c of answered)takeOther(c);
  conflicts=conflicts.filter(c=>!answered.includes(c));conflictsChanged();
}
function conflictsChanged(){persistLedger();rebuildLedger();updateDateControls();render();renderEntry();renderConflicts();}
function renderConflicts(){
  const none=!conflicts.length;
  $('conflictBar').hidden=none;
  $('conflictLead').textContent=none?'All answered.':'Both answers were kept. The marked one counts now.';
  $('conflictAll').hidden=$('conflictOthers').hidden=none;$('conflictUndo').hidden=!conflictUndo.length;$('conflictLater').textContent=none?'Close':'Later';
  $('conflictMore').textContent=conflicts.length>50?'50 of '+conflicts.length+' are shown. The next ones follow.':'';
  $('conflictList').replaceChildren(...shownConflicts().map(c=>{
    const {when,what,kept,other}=conflictText(c),row=element('li'),head=element('b',when),choices=element('div',undefined,'buttons');
    const keep=button(kept,'btn primary',()=>settleConflicts([c],false)),take=button(other,'btn',()=>settleConflicts([c],true));
    keep.setAttribute('aria-pressed','true');take.setAttribute('aria-pressed','false');
    choices.append(keep,take);row.append(head);if(what)row.append(element('span',what,'small'));row.append(choices);return row;
  }));
}
$('conflictOpen').addEventListener('click',()=>{conflictUndo=[];renderConflicts();$('conflictDialog').showModal();});
$('conflictLater').addEventListener('click',()=>$('conflictDialog').close());
$('conflictAll').addEventListener('click',()=>settleConflicts(shownConflicts(),false));
$('conflictOthers').addEventListener('click',()=>settleConflicts(shownConflicts(),true));
$('conflictUndo').addEventListener('click',()=>{
  const before=conflictUndo.pop();conflicts=before.conflicts;reviews=before.reviews;
  conflictStores.forEach((store,i)=>{for(const key of Object.keys(store))delete store[key];Object.assign(store,before.stores[i]);});
  conflictsChanged();
});
function saveDay(day,value){
  const base=dataset.slots[day]??'-'.repeat(48),was=daySlots(day);
  window.lifeHelp.know(day,!was.includes('-'));window.lifeHelp.logging(day,value);
  if(value===countedSlots(base))delete savedSlots[day];else savedSlots[day]=value;
  return persistLedger();
}
function updateDateControls(){
  $('sourceChip').textContent='Data through '+fmt(last);
  $('sidebarCoverage').textContent=integers.format(complete.length)+' fully logged days';
  $('sidebarLatest').textContent=complete.length?'Latest complete day '+fmt(latest):'';
  $('coverage').replaceChildren(element('strong','Coverage  '),
    dateRange(first,last)+' · '+integers.format(complete.length)+' full days · '+(currentDays.length-complete.length)+' partial or invalid days excluded.');
}
function refreshEntryChange(saved,message){
  rebuildLedger();
  updateDateControls();
  renderEntry();
  render();
  const status=$('entryStatus');
  status.classList.toggle('entry-storage-error',!saved);
  status.textContent=saved?message:message+' Browser storage is unavailable. This edit will be lost when the page closes.';
}
// Other words people look for, per activity.
const otherWords={
  Mindset:'meditation meditate journal journaling diary gratitude breathing breathwork prayer praying affirmations visualisation reflection therapy mindfulness goals stretching yoga',
  "Learning / research":'study studying teaching teacher tutoring tutor course school class lecture lesson university college exam homework education training workshop seminar webinar language duolingo science podcast practice',
  Work:'job office meeting meetings email emails client customer business shift call calls project admin career interview report invoice',
  Sport:'gym workout exercise running run jogging fitness football soccer basketball tennis padel volleyball swimming swim cycling bike biking climbing skiing boxing weights lifting pilates cardio crossfit nature walk walking hiking hike park garden gardening forest beach outdoors outside mountain dog fishing camping',
  Reading:'book books novel article magazine newspaper kindle audiobook',
  Creation:'writing write blog design designing building coding programming drawing painting art craft crafts photography video editing content woodworking knitting diy side',
  Family:'kids kid children child baby parents mum mom dad mother father brother sister grandma grandpa son daughter relatives home',
  Love:'partner date dating wife husband girlfriend boyfriend romance romantic intimacy relationship sex',
  Nature:'walk walking hiking hike park garden gardening forest beach outdoors outside mountain dog fishing camping',
  Gaming:'console playstation xbox nintendo steam game games csgo chess',
  'Screen activity':'tv television youtube netflix movie movies film series show phone scrolling internet instagram tiktok facebook reddit twitter social news browsing computer',
  Socialising:'friends friend party visit visiting pub bar club drinks coffee chatting talking hangout wedding birthday event',
  Music:'guitar piano drums violin singing sing concert band spotify listening instrument',
  Sleep:'nap napping bed rest resting asleep insomnia',
  Meals:'food eating eat breakfast lunch dinner supper brunch cooking cook baking snack restaurant drinking tea',
  Errands:'shopping shop groceries grocery cleaning clean chores housework laundry washing dishes tidying ironing bank post repair doctor dentist hospital appointment haircut paperwork bills',
  Driving:'car commute commuting travel travelling traveling bus train tram plane flight airport taxi trip journey transport',
  Preparation:'shower showering bath dressing dressed packing planning plan makeup shaving hygiene toilet brushing morning routine ready getting'
};
// The one activity whose name is closest to what was typed, or none when nothing comes near.
function closestActivity(term){
  const words=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
  // 0: the same, 1: nothing in common. A word that is still being typed is compared with the start of the name.
  const apart=(typed,name)=>Math.min(...[name.length,typed.length,typed.length+1].map(length=>{
    const part=name.slice(0,length);return editDistance(typed,part)/Math.max(typed.length,part.length)+(part===name?0:.01);
  }));
  const typed=words(term);
  if(typed.join('').length<2)return null;
  let best=null,least=.5;
  for(const a of activities){
    if(a.deleted)continue;
    const translated=window.lifeLanguage.translate(a.name),name=words(a.name),shown=translated===a.name?[]:words(translated);
    if(!name.length)continue;
    const each=typed.map(word=>Math.min(...[...name,...shown].map(part=>apart(word,part))));
    // Another word counts when any typed word is that word, its beginning, or it with one small slip. The name itself comes first.
    const others=words((otherWords[a.name]??'')+' '+window.lifeLanguage.translate(otherWords[a.name]??'')).map(word=>Math.min(...typed.map(part=>part.length<3?1:apart(part,word)))).map(value=>value>.26?1:value+.02);
    const score=Math.min(apart(typed.join(''),name.join('')),shown.length?apart(typed.join(''),shown.join('')):1,each.reduce((sum,value)=>sum+value,0)/each.length,...others);
    if(score<least){best=a;least=score;}
  }
  return best;
}
function renderActivityOptions(){
  const term=$('activitySearch').value.trim().toLowerCase();
  const root=$('activityOptions');root.replaceChildren();
  const add=(title,list)=>{
    root.append(element('h3',title,'picker-group'));
    for(const a of list){
      const pick=button(undefined,'picker-option',()=>applySelection(String.fromCharCode(65+activities.indexOf(a))));
      const code=element('span',a.code,'activity-code');
      code.style.setProperty('--shade',a.pale);
      pick.append(code,a.name);root.append(pick);
    }
  };
  if(!term)add('Often used',oftenUsed().map(letter=>activities[letter.charCodeAt(0)-65]));
  for(const group of groups){
    const matches=activities.filter(a=>!a.deleted&&a.group===group&&(a.code+' '+a.name+' '+window.lifeLanguage.translate(a.name)).toLowerCase().includes(term));
    if(matches.length)add(group.name,matches);
  }
  if(root.children.length)return;
  const closest=closestActivity(term);
  if(closest)add('Did you mean',[closest]);
  else root.append(element('p','No matching activities.','small picker-empty'));
}
function openActivityPicker(){
  const slots=selectedSlots(),day=daySlots(entryDay);
  $('activityRange').textContent=fmt(entryDay)+' · '+slotTimes(slots)+' · '+slotLength(slots.length);
  $('activitySearch').value='';
  $('clearSlots').disabled=!slots.some(i=>day[i]!=='-');
  renderActivityOptions();
  fitActivityPicker();
  $('activityDialog').showModal();
  $('activitySearch').focus();
}
// The keyboard of a phone covers the lower part of the page. The list gets the part that is still visible.
function fitActivityPicker(){
  const seen=window.visualViewport;
  if(!seen)return;
  $('activityDialog').style.setProperty('--seen',seen.height+'px');
  $('activityDialog').style.setProperty('--seen-top',seen.offsetTop+'px');
}
for(const change of ['resize','scroll'])window.visualViewport?.addEventListener(change,fitActivityPicker);
function applySelection(code){
  const slots=selectedSlots();
  if(!slots.length)return;
  const before=daySlots(entryDay),values=[...before];
  for(const i of slots)values[i]=code;
  const after=values.join('');
  clearSelection();
  $('activityDialog').close();
  if(before===after)return;
  remember(before,after);
  const saved=saveDay(entryDay,after);
  const name=code==='-'?'Cleared':activities[code.charCodeAt(0)-65].name+' saved for';
  refreshEntryChange(saved,name+' '+slotTimes(slots)+' on '+fmt(entryDay)+'.');
  if(before.includes('-')&&!after.includes('-'))showLoggingReward(entryDay);
}
let entryTouch=false;
for(let block=0;block<4;block++){
  const start=block*12;
  const column=element('div',undefined,'entry-block');
  column.append(element('h3',clock(start)+'–'+clock(start+12)));
  for(let i=start;i<start+12;i++){
    const slot=button(undefined,'slot',()=>{
      if(entryTouch){
        if(brush)entryPicked.clear();
        if(!entryPicked.delete(i))entryPicked.add(i);
        entrySelection=null;entryCursor=i;renderEntrySelection();
        if(brush)fillSelected();
      }else if(!entrySelection){entryCursor=i;entrySelection={start:i,end:i};renderEntrySelection();fillSelected();}
    });
    slot.dataset.slot=String(i);
    slot.append(element('time',clock(i)),element('span'));
    column.append(slot);slotButtons.push(slot);
  }
  slotRoot.append(column);
}
const slotIndex=node=>{
  const slot=node?.closest('.slot');
  return slot?Number(slot.dataset.slot):null;
};
slotRoot.addEventListener('pointerdown',e=>{
  const i=slotIndex(e.target);
  entryTouch=e.pointerType!=='mouse';
  if(i===null||e.button!==0||entryTouch)return;
  entryPicked.clear();entryCursor=i;
  entrySelection={start:i,end:i};entryDrag=e.pointerId;
  slotRoot.setPointerCapture(e.pointerId);
  renderEntrySelection();
});
slotRoot.addEventListener('pointermove',e=>{
  if(entryDrag!==e.pointerId)return;
  const i=slotIndex(document.elementFromPoint(e.clientX,e.clientY));
  if(i!==null){entrySelection.end=i;renderEntrySelection();}
});
slotRoot.addEventListener('pointerup',e=>{
  if(entryDrag!==e.pointerId)return;
  const i=slotIndex(document.elementFromPoint(e.clientX,e.clientY));
  if(i!==null)entrySelection.end=i;
  entryDrag=null;
  renderEntrySelection();fillSelected();
});
function cancelEntryDrag(){
  if(entryDrag===null)return;
  entryDrag=null;entrySelection=null;renderEntrySelection();
}
slotRoot.addEventListener('pointercancel',cancelEntryDrag);
slotRoot.addEventListener('lostpointercapture',cancelEntryDrag);
// Touch: a tap adds or removes one time, a swipe scrolls, and holding a time and then dragging selects all times in between.
let entryHold=null;
function endHold(){
  if(entryHold)clearTimeout(entryHold.timer);
  entryHold=null;
}
slotRoot.addEventListener('touchstart',e=>{
  endHold();
  const start=slotIndex(e.target),touch=e.touches[0];
  if(start===null||e.touches.length>1)return;
  const hold=entryHold={start,x:touch.clientX,y:touch.clientY,before:new Set(entryPicked),active:false};
  hold.timer=setTimeout(()=>{hold.active=true;entrySelection=null;entryCursor=start;entryPicked.add(start);renderEntrySelection();navigator.vibrate?.(15);},350);
},{passive:true});
slotRoot.addEventListener('touchmove',e=>{
  if(!entryHold)return;
  const touch=e.touches[0];
  if(!entryHold.active){
    if(Math.hypot(touch.clientX-entryHold.x,touch.clientY-entryHold.y)>8)endHold();
    return;
  }
  e.preventDefault();
  const i=slotIndex(document.elementFromPoint(touch.clientX,touch.clientY));
  if(i===null)return;
  entryPicked.clear();
  for(const slot of entryHold.before)entryPicked.add(slot);
  for(let slot=Math.min(entryHold.start,i);slot<=Math.max(entryHold.start,i);slot++)entryPicked.add(slot);
  renderEntrySelection();
},{passive:false});
slotRoot.addEventListener('touchend',e=>{
  const held=entryHold?.active;
  if(held)e.preventDefault(); // no tap after a drag
  endHold();
  if(held&&brush)fillSelected();
});
slotRoot.addEventListener('touchcancel',endHold);
slotRoot.addEventListener('contextmenu',e=>{if(entryTouch)e.preventDefault();});
// A finger that moves a little, or that lands while the page still scrolls, gives no click. Lifting it from the button counts too.
function onPress(node,act){
  const near=touch=>{   // a thumb often ends just beside the button it pressed
    const box=node.getBoundingClientRect(),other=document.elementFromPoint(touch.clientX,touch.clientY)?.closest('button');
    return (!other||other===node)&&touch.clientX>box.left-24&&touch.clientX<box.right+24&&touch.clientY>box.top-24&&touch.clientY<box.bottom+24;
  };
  node.addEventListener('click',act);
  // Acts at once: an iPhone opens the keyboard only while the touch itself is handled. No click follows.
  node.addEventListener('touchend',e=>{
    if(e.touches.length||!near(e.changedTouches[0]))return;
    if(e.cancelable)e.preventDefault();
    act();
  },{passive:false});
}
onPress($('chooseActivity'),openActivityPicker);
onPress($('clearPicked'),()=>{clearSelection();renderEntrySelection();});
slotRoot.addEventListener('keydown',e=>{
  const i=slotIndex(e.target);
  if(i===null)return;
  const movement={ArrowDown:1,ArrowUp:-1,ArrowLeft:-12,ArrowRight:12}[e.key];
  if(movement){
    e.preventDefault();entryPicked.clear();
    const next=clamp(i+movement,0,47);
    if(e.shiftKey)entrySelection={start:entrySelection?.start??i,end:next};
    else entrySelection=null;
    entryCursor=next;renderEntrySelection();slotButtons[next].focus();
  }else if(e.key==='Enter'||e.key===' '){
    e.preventDefault();
    if(!entrySelection&&!entryPicked.size)entrySelection={start:i,end:i};
    renderEntrySelection();fillSelected();if(brush)slotButtons[i].focus({preventScroll:true});
  }else if(e.key==='Escape'){
    if(brush){brush=null;renderOften();}
    clearSelection();renderEntrySelection();
  }
});
$('activitySearch').addEventListener('input',renderActivityOptions);
$('activitySearch').addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'){
    e.preventDefault();$('activityOptions').querySelector('button')?.focus();
  }else if(e.key==='Enter'&&$('activityOptions').querySelectorAll('button').length===1){
    e.preventDefault();$('activityOptions').querySelector('button').click();
  }
});
$('activityDialog').addEventListener('close',()=>{
  entrySelection=null;renderEntrySelection();slotButtons[entryCursor].focus({preventScroll:true});
});
$('cancelActivity').addEventListener('click',()=>$('activityDialog').close());
$('clearSlots').addEventListener('click',()=>applySelection('-'));
$('entryDate').min=iso(minEntryDay);
$('entryDate').max=iso(maxEntryDay);
$('entryDate').addEventListener('change',()=>{
  const entered=parse($('entryDate').value);
  if(Number.isInteger(entered)&&entered>=minEntryDay&&entered<=maxEntryDay)setEntryDay(entered);
  else renderEntry();
});
$('entryPrev').addEventListener('click',()=>setEntryDay(entryDay-1));
$('entryNext').addEventListener('click',()=>setEntryDay(entryDay+1));
$('entryToday').addEventListener('click',()=>setEntryDay(localToday()));
function portableHtml(){
  return window.ledgerCloud.backup(JSON.stringify(ledgerSnapshot()));
}
$('saveLedgerHtml').addEventListener('click',async ()=>{
  const status=$('entryStatus');
  try{
    const blob=new Blob([portableHtml()],{type:'application/json'});
    if(typeof window.showSaveFilePicker==='function'){
      try{
        const file=await window.showSaveFilePicker({suggestedName:'LifeAlpha backup.json',types:[{description:'LifeAlpha backup',accept:{'application/json':['.json']}}]});
        const writer=await file.createWritable();
        await writer.write(blob);await writer.close();
        status.textContent='Saved a backup of your ledger.';
        return;
      }catch(error){if(error.name==='AbortError')return;}
    }
    const url=URL.createObjectURL(blob),link=element('a');
    link.href=url;link.download='LifeAlpha backup.json';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    status.textContent='Downloaded a backup of your ledger.';
  }catch{
    status.textContent='Could not save a backup.';
  }
});
$('entryUndo').addEventListener('click',()=>stepBack(false));
$('entryRedo').addEventListener('click',()=>stepBack(true));
document.addEventListener('keydown',e=>{
  const key=e.key.toLowerCase();
  if(!(e.ctrlKey||e.metaKey)||e.altKey||key!=='z'&&key!=='y'||lifeRoutes.page()!=='entry'||e.target.closest?.('input,textarea,[contenteditable]')||document.querySelector('dialog[open]'))return;
  e.preventDefault();stepBack(key==='y'||e.shiftKey);
});
window.addEventListener('routechange',()=>{if(brush&&lifeRoutes.page()!=='entry'){brush=null;renderOften();}});
updateDateControls();
renderEntry();
})
