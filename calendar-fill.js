// Fill in from my calendar, in Data: what each event of the chosen file is, and the open times it fills. calendar-file.js reads the file.
// app-entry.js gives it what it needs of the time log, and calls what it returns for every chosen file.
window.lifeCalendarFill=function(app){
'use strict';
const {$,element,activities,eventKinds,closestActivity,averageFormat,slotLength,localToday,iso,daySlots,saveDay,persistLedger,passedSlots,usableSlot,fill,forgetSteps,changed}=app;
// Events of a calendar file. Each title gets one activity, and only open times of the last 30 days are filled.
let calendarEvents=[],calendarBefore=null;
const calendarDays=30,calendarTitles=20,calendarKept=300;
// What an event was the last time. Only a fingerprint of its title is kept, so the title itself stays on this device.
function titleKey(title){
  let a=0x811c9dc5,b=0x1b873593;
  for(const c of title.trim().toLowerCase().replace(/\s+/g,' ')){const n=c.codePointAt(0);a=Math.imul(a^n,0x01000193);b=Math.imul(b^n,0x5bd1e995)^b>>>15;}
  return (a>>>0).toString(36)+(b>>>0).toString(36);
}
async function choose(){
  const file=$('calendarFile').files[0],now=new Date();
  $('calendarEvents').replaceChildren();$('calendarActions').hidden=true;calendarEvents=[];calendarBefore=null;
  if(!file){$('calendarStatus').textContent='';return;}
  try{
    calendarEvents=window.lifeCalendar.between(window.lifeCalendar.read(await file.text()),new Date(now.getFullYear(),now.getMonth(),now.getDate()-calendarDays+1).getTime(),now.getTime());
  }catch(error){$('calendarStatus').textContent=error.message;return;}
  const hours=new Map();
  for(const event of calendarEvents)hours.set(event.title,(hours.get(event.title)??0)+(event.to-event.from)/36e5);
  const titles=[...hours].sort((a,b)=>b[1]-a[1]).slice(0,calendarTitles);
  $('calendarStatus').textContent=titles.length?'Check what each event is. Nothing is saved yet.':'No events with a time in the last '+calendarDays+' days.';
  $('calendarEvents').append(...titles.map(([title,sum])=>{
    const row=element('label',undefined,'quick-row calendar-row'),what=element('select'),name=element('span',title),known=eventKinds[titleKey(title)],before=known===''||activities.some(a=>a.id===known&&!a.deleted),guess=before?known:closestActivity(title)?.id;name.translate=false;
    const choice=(value,text)=>{const node=element('option',text);node.value=value;return node;};
    what.append(choice('','Leave out'),...activities.filter(a=>!a.deleted).map(a=>choice(a.id,a.name)));what.value=guess??'';what.dataset.title=title;
    row.append(what,name,element('small',averageFormat.format(sum)+' h'+(before?' · as last time':'')));return row;
  }));
  $('calendarActions').hidden=!titles.length;$('calendarFill').hidden=false;$('calendarUndo').hidden=true;
}
$('calendarFill').addEventListener('click',()=>{
  const chosen=new Map([...$('calendarEvents').querySelectorAll('select')].filter(what=>what.value).map(what=>[what.dataset.title,String.fromCharCode(65+activities.findIndex(a=>a.id===what.value))]));
  for(const what of $('calendarEvents').querySelectorAll('select')){const key=titleKey(what.dataset.title);delete eventKinds[key];eventKinds[key]=what.value;}   // the newest last
  for(const key of Object.keys(eventKinds).slice(0,-calendarKept))delete eventKinds[key];
  persistLedger();
  const today=localToday();let filled=0;
  calendarBefore=[];
  for(let day=today-calendarDays+1;day<=today;day++){
    const [y,m,d]=iso(day).split('-').map(Number),before=daySlots(day);
    const after=fill(before,window.lifeCalendar.slots(calendarEvents,i=>new Date(y,m-1,d,0,30*i).getTime(),title=>chosen.get(title)),passedSlots(day),usableSlot);
    if(after===before)continue;
    filled+=[...after].filter((c,i)=>c!==before[i]).length;calendarBefore.push([day,before,after]);
  }
  if(!calendarBefore.length){$('calendarStatus').textContent='Nothing to fill in: no open time matches.';return;}
  for(const [day,,after] of calendarBefore)saveDay(day,after);
  forgetSteps();changed();
  $('calendarStatus').textContent='Filled '+slotLength(filled)+' on '+calendarBefore.length+(calendarBefore.length===1?' day.':' days.');
  $('calendarFill').hidden=true;$('calendarUndo').hidden=false;
});
$('calendarUndo').addEventListener('click',()=>{
  // Only what the calendar filled in is taken back. A time changed since then stays.
  for(const [day,before,after] of calendarBefore)saveDay(day,[...daySlots(day)].map((c,i)=>before[i]!==after[i]&&c===after[i]?before[i]:c).join(''));
  calendarBefore=null;changed();
  $('calendarStatus').textContent='Taken back.';$('calendarFill').hidden=false;$('calendarUndo').hidden=true;
});
return choose;
};
