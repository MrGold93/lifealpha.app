// Everything around the pages: Ask AI, first steps, the menu, the layout, Profile, and which page shows.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const chatOrigin='http://127.0.0.1:8787';
const chatOnLocalServer=location.origin===chatOrigin;
const chatParams=new URLSearchParams(location.search);
const chatNotice=chatParams.get('chat');
const chatWindow=chatOnLocalServer&&chatParams.get('chatWindow')==='1';
const chatSummaryKey='time-ledger-popup-summary';
let sharedChatSummary='';
$('ledgerChatOffline').hidden=chatOnLocalServer;
if(chatWindow){
  document.body.classList.add('chat-window');
  document.title='Ask LifeAlpha';
  try{sharedChatSummary=sessionStorage.getItem(chatSummaryKey)??'';}catch{}
}
const progress=window.createProgress({load:address=>loadScript(address),
  get days(){return completeDates;},get startedDays(){return currentDays.map(d=>d[0]);},get first(){return first;},get last(){return last;},get latest(){return latest;},get dailyRatings(){return dailyRatings;},
  facts:()=>lifeFacts,balanceWeights:()=>balanceWeights,plan:end=>window.lifePlan.make(lifeFacts,end,window.lifeReview.focusLine(lifeFacts,reviews)?.key),renderStep:()=>renderStepDetail(),goals,renderGoals,reviewFocus:()=>window.lifeReview.focusLine(lifeFacts,reviews),familyPlan:()=>window.lifeReview.familyPlan(lifeFacts,reviews),guided:()=>!complete.length&&!firstWeekDone,unassigned:day=>[...daySlots(day).slice(0,passedSlots(day))].filter(slot=>slot==='-').length,usualLimits,activities,isDeleted:id=>activities.some(a=>a.id===id&&a.deleted),daySlots,behaviourDay,focus:focusRows,goalOutcome,goalApplies,goalClock,loggingStreaks,dayOff,setDayType,dayTypeOptions,fmt,iso,date,parse,
  today:localToday,finished:end=>window.lifeAlphaResources.finished(library.items,end),
  // An experiment counts when its time is over and enough days before and during it are fully logged, whatever came out.
  experimentDays:()=>experiments.filter(e=>{const r=window.lifeExperiments.result(lifeFacts,e);return r.done&&r.enough;}).map(e=>e.start+e.days-1).sort((a,b)=>a-b),
  finishedDays:()=>window.lifeAlphaResources.finishedDays(library.items),bedtime:day=>overnightBedtime(day-1,day),wakeTime:day=>calculate.wakeMinutes(daySlots(day-1),daySlots(day),new Set(activities.flatMap((a,i)=>a.group.key==='sleep'?[String.fromCharCode(65+i)]:[]))),
  // One value of one day: 0 is M.R., 2 is N.R. The other values of that day stay.
  setDiscipline(day,i,value){
    const values=(focusEdits[day]??focusBase[day]??[null,null,null]).map(cleanFocusValue);
    if(values[i]===cleanFocusValue(value))return;
    values[i]=cleanFocusValue(value);focusEdits[day]=values;focusFormDay=null;persistLedger();
  },
  routineButtons,toggleRoutine,
  outcomes:()=>outcomes,logOutcome,
  energy:day=>energy[day]??[null,null],
  setEnergy(day,i,value){
    const values=[...(energy[day]??[null,null])];values[i]=value;
    if(values.some(v=>v!==null))energy[day]=values;else delete energy[day];
    persistLedger();
  },
  result:day=>results[day]??null,
  setResult(day,value){if(value===null)delete results[day];else results[day]=value;persistLedger();},
  openDay(day){setEntryDay(day);openPart('entry','entryTitle');},
  moved:push=>showAddress(push)
},savedProgress,persistLedger);
window.renderAnswers=()=>progress.renderAnswers(entryDay);window.renderAnswers();
window.currentRank=()=>progress.rank();
// What the parts of Insights and Goals in their own files (balance.js and so on) may read of the ledger.
let factRows=null,factSource=null;
const lifeFacts={
  // One row for every fully logged day up to `end`, with hours per activity code in `h`.
  rows(end=Infinity){
    if(factSource!==currentDays){
      const discipline=focusRows();factSource=currentDays;
      factRows=complete.map(row=>{
        const day=row[0],h={};
        activities.forEach((a,i)=>{h[a.id]=(row[i+2]??0)/2;});
        return {...behaviourDay(day),h,work:h['1.03']+h['1.06'],family:h['2.01'],sport:h['1.04'],reading:h['1.05'],learning:h['1.02'],screens:h['2.04']+h['2.05'],
          rating:dailyRatings.get(day).score,discipline:discipline.get(day)?.total??null};
      });
    }
    return factRows.filter(row=>row.day<=end);
  },
  activities,daySlots,fmt,iso,date,parse,today:localToday,points:a=>excelWeight(a)?.points??0,
  goal:key=>progress.goalFor(key),sleepGoal:()=>progress.sleepGoal(),disciplineGoal:()=>progress.disciplineGoal(),
  // These belong to updates of their own, so they can be missing.
  energy:day=>typeof energy==='undefined'?null:energy[day]?.[0]??null,
  result:day=>typeof results==='undefined'?null:results[day]??null,
  dayOff:day=>typeof dayTypes!=='undefined'&&Object.hasOwn(dayTypes,day)
};
window.startHelp=options=>window.lifeHelp.start({...options,saved:helping,save:persistLedger,fullDays:complete.length});
function firstRows(){
  return complete.slice(-2).map(([day])=>{
    const row=behaviourDay(day),slots=daySlots(day),screens=reportLetters(['2.04','2.05']);
    let run=0,longestEnd=0;
    for(let i=0;i<48&&row.longest;i++){run=activities[slots.charCodeAt(i)-65]?.group===groups[0]?run+1:0;if(run*30===row.longest&&!longestEnd)longestEnd=i+1;}
    return {...row,...dayParts(day),longestEnd,screens:[...slots].filter(slot=>screens.has(slot)).length/2,rating:dailyRatings.get(day).score};
  });
}
const loggedSlots=day=>[...daySlots(day)].filter(slot=>slot!=='-').length;
// What the first answer shows of a day: its activities in order, and the hours of each group.
function dayParts(day){
  const list=[...daySlots(day)].map(slot=>activities[slot.charCodeAt(0)-65]);
  return {ids:list.map(a=>a?.id??''),hoursOf:id=>list.filter(a=>a?.id===countedId(id)).length/2,
    areas:groups.map(group=>({name:group.name,colour:group.color,hours:list.filter(a=>a?.group===group).length/2})).filter(area=>area.hours)};
}
function partialRow(day){
  const slots=daySlots(day),counts=new Map();
  for(const slot of slots){const activity=activities[slot.charCodeAt(0)-65];if(activity&&activity.id!=='3.01')counts.set(activity.name,(counts.get(activity.name)??0)+.5);}
  const [top,topHours]=[...counts].sort((a,b)=>b[1]-a[1])[0]??['',0];
  return {day,...behaviourOf(slots),...dayParts(day),logged:loggedSlots(day),top,topHours};
}
// Someone who came from the free assessment starts with the goal chosen there. An account with goals or days is left alone.
let startedWith=false,startChecked=false;
function startFromAssessment(){
  try{
    const goal=window.lifeFirstWeek.goalFor(sessionStorage.getItem('lifealpha-first-goal'));
    if(new URLSearchParams(location.search).has('demo'))return;
    sessionStorage.removeItem('lifealpha-first-goal');
    if(!goal||goals.length||complete.length||firstWeekDone)return;
    goals.push(goal);startedWith=true;persistLedger();renderGoals();
  }catch{/* Without storage the first week asks. */}
}
let firstWeekLoading=null;
// Only the first week of an account needs this part, so every other account opens without it.
function renderFirstWeek(){
  if(firstWeekDone||complete.length>=7){$('firstWeek').hidden=true;return;}
  if(!window.lifeFirstWeek){
    firstWeekLoading??=Promise.all([loadScript('first-week.js'),loadLook('first-week.css')]);
    firstWeekLoading.then(renderFirstWeek,()=>{firstWeekLoading=null;});return;
  }
  const yesterday=localToday()-1;
  if(!startChecked){startChecked=true;startFromAssessment();}
  window.lifeFirstWeek.render({done:firstWeekDone,days:complete.length,logged:[...daySlots(yesterday)].filter(slot=>slot!=='-').length,rows:firstRows(),partial:partialRow([yesterday,localToday()].reduce((a,b)=>loggedSlots(b)>loggedSlots(a)?b:a)),goals,sleepGoal:progress.sleepGoal(),chosen:startedWith,
    toggleGoal(goal){
      const at=goals.findIndex(g=>g.type==='activity'&&g.activityId===goal.activityId&&g.direction===goal.direction);
      if(at>=0)goals.splice(at,1);else goals.push(goal);
      persistLedger();renderGoals();renderFirstWeek();
    },
    yesterday,nameOf:id=>activities.find(a=>a.id===id&&!a.deleted)?.name.replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';'),
    setTarget(goal,minutes){goal.target=clamp(minutes,30,1410);persistLedger();renderGoals();renderFirstWeek();},
    // Only for a yesterday without any entry, so nothing that was logged is lost. Taking it back leaves it empty again.
    fillDay(ids){
      if(loggedSlots(yesterday))return renderFirstWeek();
      saveDay(yesterday,templateSlots(ids));changedDay();
    },
    clearDay(){saveDay(yesterday,'-'.repeat(48));changedDay();},
    logYesterday(){setEntryDay(yesterday);openPart('entry','entryTitle');},
    quick(){setEntryDay(yesterday);window.addEventListener('routechange',()=>requestAnimationFrame(()=>{$('quickLog').open=true;$('quickLog').scrollIntoView({block:'center',behavior:'instant'});$('quickLog').querySelector('summary').focus({preventScroll:true});}),{once:true});lifeRoutes.go('entry');},
    finish(){firstWeekDone=true;persistLedger();renderFirstWeek();}});
}
function changedDay(){rebuildLedger();updateDateControls();renderEntry();render();renderFirstWeek();}
renderFirstWeek();
window.sharedLibrary=()=>window.lifeAlphaResources.shared(library,roleGoal);
window.watchRank=()=>progress.watchRank();
window.welcome=()=>progress.welcome();
// A double click on a card opens the page with the data behind it.
// The last value is the part of that page with the card's own data.
const cardPages={streaks:['goals','Goals','goalStreaks'],
  goalBalance:['goals','Goals','starForm'],
  challenges:['goals','Goals','challengeForm'],
  weekReview:['insights','Insights','weekDetail'],
  dailyRatingsCard:['ratings','Daily ratings','dailyRatingsChart'],
  ratingTrendCard:['ratings','Daily ratings','dailyRatingsChart'],
  weekdayRatings:['ratings','Daily ratings','ratingTitle'],
  disciplineCard:['focus','Discipline','disciplineTrend']};

// The part of the next page that a link or a double click is about. Every new press forgets the one before, so that it never shows up on a page opened later.
let wantedPart=null,partShown=0;
document.addEventListener('click',event=>{wantedPart=event.target.closest('a[data-spot]')?.dataset.spot??null;},true);
function openPart(page,id){wantedPart=id;lifeRoutes.go(page);}
// Insights loads the first time it opens, so its parts can take a moment to be there.
function showPart(id,turn=++partShown,tries=50){
  if(turn!==partShown)return;
  if(layoutDestination()!=='insights'||insightsReady)requestAnimationFrame(()=>showCardData(id));
  else if(tries)setTimeout(()=>showPart(id,turn,tries-1),100);
}
// The second click of a double click on something that opens another page would press whatever stands there on the new page.
// What stays where it is, such as the menu, can be pressed again at once.
let press=null,pageMoved=0,lateClick=false;
for(const kind of ['pointerdown','mousedown','click','dblclick'])addEventListener(kind,event=>{
  if(kind==='pointerdown'){
    const now=performance.now(),on=event.target.closest?.('a,button,input,select,label,summary')??event.target;
    lateClick=!!press&&press.on!==on&&pageMoved>press.at&&now-press.at<500&&Math.hypot(event.clientX-press.x,event.clientY-press.y)<8;
    if(!lateClick)press={on,at:now,x:event.clientX,y:event.clientY};
  }else if(!event.detail)return;   // a key, not a pointer
  if(lateClick){event.preventDefault();event.stopImmediatePropagation();}
},true);
function showCardData(id){
  const part=$(id).closest('[data-in]');
  if(part&&!part.hidden&&insightPart!=='all'&&insightPart!==part.dataset.in)showInsightPart(part.dataset.in,false,false);
  const target=$(id).closest('.card,.exec-block')??$(id),details=target.closest('details');
  if(details)details.open=true;
  if(!target.offsetHeight)return;   // nothing to show there yet: the page stays at its top
  const bring=()=>target.scrollIntoView({block:target.offsetHeight>innerHeight*.8?'start':'center',behavior:'instant'});
  bring();setTimeout(bring,150);   // again after the page's own scroll to its top
  target.classList.remove('card-found');
  void target.offsetWidth;   // starts the highlight again on a second visit
  target.classList.add('card-found');
}
function openCardData(event,page,target){
  if(event.target.closest('a,button,input,select,label,summary,[role=button]'))return;
  getSelection().removeAllRanges();   // a double click also selects a word
  openPart(page,target);
}
// The ratings of the character are drawn again with every change, so the page listens for them.
const characterRatings=event=>event.target.closest?.('.card-ratings,.pg-overall');
document.addEventListener('dblclick',event=>{if(characterRatings(event))openCardData(event,'ratings','dailyRatingsChart');});
document.addEventListener('keydown',event=>{if(event.key==='Enter'&&characterRatings(event)===event.target){event.preventDefault();openCardData(event,'ratings','dailyRatingsChart');}});
// The character itself opens the graphs of its XP. A single click still salutes.
document.addEventListener('dblclick',event=>{if(event.target.closest?.('.card-art,#profileCharacter')&&!event.target.closest('dialog'))lifeRoutes.go('/insights/xp');});
for(const [id,[page,name,target]] of Object.entries(cardPages)){
  const card=$(id);
  card.classList.add('opens-page');card.title='Double-click to open '+name;
  // With the keyboard: Tab to the card, then Enter.
  card.tabIndex=0;card.setAttribute('aria-description','Press Enter to open '+name);
  card.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target===card){event.preventDefault();card.dispatchEvent(new MouseEvent('dblclick'));}});
  card.addEventListener('dblclick',event=>openCardData(event,page,target));
}
// The graphs that show values under the pointer do so with a tap and with the arrow keys as well.
for(const id of ['trend','ratingDailyTrend']){
  const canvas=$(id);let at=null;
  const show=x=>{const box=canvas.getBoundingClientRect();canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:box.left+x*box.width,clientY:box.top+20}));};
  canvas.tabIndex=0;canvas.setAttribute('aria-description','Left and right arrow keys show the values');
  canvas.addEventListener('pointerdown',event=>{const box=canvas.getBoundingClientRect();at=(event.clientX-box.left)/box.width;show(at);});
  canvas.addEventListener('keydown',event=>{
    if(event.key==='Escape'){canvas.dispatchEvent(new PointerEvent('pointerleave'));return;}
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();at=clamp((at??1)+(event.key==='ArrowRight'?.02:-.02),0,1);show(at);
  });
  canvas.addEventListener('blur',()=>canvas.dispatchEvent(new PointerEvent('pointerleave')));
}
$('chartTip').setAttribute('role','status');$('ratingTrendHint').setAttribute('role','status');
window.useRankCurve=curve=>progress.useRankCurve(curve);
window.useSavedRules=text=>{try{progress.useRules(JSON.parse(text).progress);}catch{}};
function showSharedChatSummary(){
  if(!sharedChatSummary)return;
  $('ledgerChatContext').checked=true;
  $('ledgerChatPeriod').hidden=true;
  $('ledgerChatPeriod').disabled=true;
  const scope=$('ledgerChatSharedScope');
  scope.textContent='From your original dashboard · '+sharedChatSummary.split('\n')[0];
  scope.hidden=false;
}
showSharedChatSummary();
const bridge=chatParams.get('bridge');
if(chatWindow&&window.opener&&/^[\w-]{36}$/.test(bridge??'')){
  const parentWindow=window.opener;
  const receive=event=>{
    if(event.source!==parentWindow||event.origin!=='null'||event.data?.type!=='time-ledger-chat-summary'||
       event.data.bridge!==bridge||typeof event.data.summary!=='string'||event.data.summary.length>8000)return;
    window.removeEventListener('message',receive);
    sharedChatSummary=event.data.summary;
    try{sessionStorage.setItem(chatSummaryKey,sharedChatSummary);}catch{}
    showSharedChatSummary();
    parentWindow.postMessage({type:'time-ledger-chat-ready',bridge},'*');
    window.opener=null;
  };
  window.addEventListener('message',receive);
  parentWindow.postMessage({type:'time-ledger-chat-request',bridge},'*');
}
$('ledgerChatFileContext').addEventListener('change',()=>{$('ledgerChatFilePeriod').disabled=!$('ledgerChatFileContext').checked;});
$('ledgerChatOpen').addEventListener('click',()=>{
  const status=$('ledgerChatFileStatus'),scope=$('ledgerChatFilePeriod').value;
  const include=$('ledgerChatFileContext').checked;
  const nonce=crypto.randomUUID(),url=chatOrigin+'/?chat=open&chatWindow=1';
  const child=window.open(url+(include?'&bridge='+nonce:''),'_blank',
    'popup,width=470,height=710'+(include?'':',noopener'));
  if(!include){
    status.textContent='If chat does not open, allow pop-ups and check that the local chat server is running.';
    return;
  }
  if(!child){status.textContent='Allow pop-ups to open chat with your data.';return;}
  status.textContent='Opening chat with your selected summary…';
  const summary=ledgerChatSummary(scope);
  const receive=event=>{
    if(event.origin!==chatOrigin||event.source!==child||event.data?.bridge!==nonce)return;
    if(event.data.type==='time-ledger-chat-request')child.postMessage({type:'time-ledger-chat-summary',bridge:nonce,summary},chatOrigin);
    if(event.data.type==='time-ledger-chat-ready'){
      window.removeEventListener('message',receive);
      clearTimeout(timer);
      status.textContent='Chat opened with your selected summary.';
    }
  };
  const timer=setTimeout(()=>{
    window.removeEventListener('message',receive);
    status.textContent='Chat did not receive the summary. Check that the local server is running and try again.';
  },12000);
  window.addEventListener('message',receive);
});
const ledgerChatMessages=[];
function showLedgerChat(open){
  $('ledgerChatPanel').hidden=!open;
  $('ledgerChatToggle').setAttribute('aria-expanded',String(open));
  $(open?($('ledgerChatOnline').hidden?'ledgerChatClose':'ledgerChatPrompt'):'ledgerChatToggle').focus();
  if(open&&chatOnLocalServer)refreshLedgerChatSession();
}
$('ledgerChatToggle').addEventListener('click',()=>showLedgerChat($('ledgerChatPanel').hidden));
$('ledgerChatClose').addEventListener('click',()=>showLedgerChat(false));
$('ledgerChatPanel').addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();showLedgerChat(false);}});
$('ledgerChatContext').addEventListener('change',()=>{$('ledgerChatPeriod').disabled=Boolean(sharedChatSummary)||!$('ledgerChatContext').checked;});
async function refreshLedgerChatSession(){
  const status=$('ledgerChatAuthStatus');
  try{
    const response=await fetch('/api/chat/session',{cache:'no-store'});
    if(!response.ok)throw Error();
    const {connected}=await response.json();
    $('ledgerChatConnect').hidden=connected;
    $('ledgerChatOnline').hidden=!connected;
    if(!connected)status.textContent=({permission:'ChatGPT plan usage was not granted. Reconnect and allow it to use in-app chat.',
      cancelled:'Sign-in was cancelled.',failed:'ChatGPT sign-in could not be completed. Try again.'})[chatNotice]??
      'Approve access in ChatGPT once. LifeAlpha will remember this browser.';
  }catch{
    $('ledgerChatConnect').hidden=false;
    $('ledgerChatOnline').hidden=true;
    status.textContent='The chat service is unavailable. Restart the local server and reload.';
  }
}
$('ledgerChatSignIn').addEventListener('click',async()=>{
  const button=$('ledgerChatSignIn'),status=$('ledgerChatAuthStatus');
  button.disabled=true;
  try{
    const response=await fetch('/api/chat/sign-in?tab='+encodeURIComponent(lifeRoutes.page())+(chatWindow?'&chatWindow=1':''),{method:'POST'});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Could not start ChatGPT sign-in.');
    location.assign(result.url);
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
});
$('ledgerChatSignOut').addEventListener('click',async()=>{
  try{
    await fetch('/api/chat/sign-out',{method:'POST'});
    $('ledgerChatClear').click();
    await refreshLedgerChatSession();
  }catch{$('ledgerChatStatus').textContent='Could not disconnect. Try again.';}
});
if(chatOnLocalServer&&(chatNotice||chatWindow)){
  history.replaceState(null,'',location.pathname+(chatWindow?'?chatWindow=1':'')+location.hash);
  showLedgerChat(true);
}
function appendGoalMessage(role,content){
  const message=element('div',undefined,'goal-chat-message '+role);
  message.append(element('strong',role==='user'?'You':'Assistant'),element('p',content));
  const log=$('ledgerChatLog');
  log.append(message);
  log.scrollTop=log.scrollHeight;
}
function ledgerChatSummary(scope){
  const end=last,start=scope==='all'?first:Math.max(first,end-(Number(scope)||30)+1);
  const summary=aggregate(start,end),discipline=focusRows();
  const completeInRange=completeDates.filter(day=>day>=start&&day<=end);
  const scoreRows=completeInRange.map(day=>dailyRatings.get(day)?.score).filter(Number.isFinite);
  const disciplineRows=[...discipline].filter(([day])=>day>=start&&day<=end);
  const mean=values=>values.length?decimal.format(values.reduce((sum,value)=>sum+value,0)/values.length):'unavailable';
  const lines=[
    'Period: '+iso(start)+' through '+iso(end)+' inclusive. '+summary.days+' fully logged days out of '+(end-start+1)+' calendar days.',
    'Activity averages use fully logged days. Daily rating: '+mean(scoreRows)+'% across '+scoreRows.length+' days (original Excel weights).',
    'Discipline average: '+mean(disciplineRows.map(([,row])=>row.total))+' points across '+disciplineRows.length+' recorded days.'
  ];
  if(summary.days){
    lines.push('Category averages (h per complete day): '+groups.map(group=>group.name+' '+decimal.format(summary.value(group.key)/summary.days)).join('; ').slice(0,1200));
    lines.push('Top activities by time (h per complete day): '+activities.map((activity,i)=>[activity.name,summary.hours[i]])
      .filter(([,hours])=>hours>0).sort((a,b)=>b[1]-a[1]).slice(0,12)
      .map(([name,hours])=>name+' '+decimal.format(hours/summary.days)).join('; '));
  }
  const priorEnd=start-1,priorStart=Math.max(first,start-(end-start+1));
  if(priorStart<=priorEnd){
    const prior=aggregate(priorStart,priorEnd);
    if(prior.days){
      lines.push('Preceding period: '+iso(priorStart)+' to '+iso(priorEnd)+' ('+prior.days+' fully logged days). Category averages (h/day): '+
        groups.map(group=>group.name+' '+decimal.format(prior.value(group.key)/prior.days)).join('; ').slice(0,1200));
    }
  }
  if(scope==='all'){
    lines.push('Productive work (h per complete day) by calendar year: '+Array.from({length:date(end).getUTCFullYear()-date(start).getUTCFullYear()+1},(_,i)=>{
      const year=date(start).getUTCFullYear()+i;
      const a=Math.max(start,Date.UTC(year,0,1)/dayMS),b=Math.min(end,Date.UTC(year,11,31)/dayMS);
      const row=aggregate(a,b);
      return row.days?year+' '+decimal.format(row.value(groups[0].key)/row.days)+' ('+row.days+' days)':null;
    }).filter(Boolean).join('; '));
  }
  const sleepSlots=new Set(activities.flatMap((activity,i)=>activity.group.key==='sleep'?[String.fromCharCode(65+i)]:[]));
  for(const goal of goals.slice(0,12)){
    const index=activities.findIndex(activity=>activity.id===goal.activityId),wake=goal.type==='wake';
    const slot=index>=0?String.fromCharCode(65+index):null;
    const measured=completeInRange.filter(day=>goalApplies(goal,day)).map(day=>goalOutcome(goal,day,sleepSlots,slot)).filter(row=>row.actual!==null);
    const label=wake?'Wake by '+goalClock(goal.target):(activities[index]?.name??'Unknown activity')+' '+(goal.direction==='min'?'at least ':'at most ')+goal.target+' min';
    lines.push('Goal: '+label+' ('+goalSchedules[goal.schedule]+'). Met '+measured.filter(row=>row.status==='Met').length+' of '+measured.length+' measured days.');
  }
  lines.push('Latest fully logged days in this period (productive hours, sleep hours, gaming hours, rating, discipline where available):');
  for(const day of completeInRange.slice(-14)){
    const row=behaviourDay(day),rating=dailyRatings.get(day)?.score,points=discipline.get(day)?.total;
    lines.push(iso(day)+': '+[row.productive,row.sleep,row.gaming,Number.isFinite(rating)?decimal.format(rating)+'%':'unavailable',points??'unavailable'].join(', '));
  }
  return lines.join('\n').slice(0,8000);
}
$('ledgerChatClear').addEventListener('click',()=>{
  ledgerChatMessages.length=0;
  $('ledgerChatLog').replaceChildren();
  $('ledgerChatStatus').textContent='Chat cleared.';
});
$('ledgerChatForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const prompt=$('ledgerChatPrompt'),send=$('ledgerChatSend'),clear=$('ledgerChatClear'),status=$('ledgerChatStatus');
  const content=prompt.value.trim();
  if(!chatOnLocalServer||!content||send.disabled)return;
  const message={role:'user',content};
  const scope=$('ledgerChatPeriod').value;
  const context=$('ledgerChatContext').checked?(sharedChatSummary||ledgerChatSummary(scope)):'';
  const messages=[...ledgerChatMessages.slice(-10),message];
  send.disabled=clear.disabled=$('ledgerChatSignOut').disabled=true;
  status.textContent='Waiting for a reply…';
  try{
    const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({messages,context}),signal:AbortSignal.timeout(60000)});
    const result=await response.json();
    if(!response.ok||typeof result.reply!=='string')throw new Error(result.error||'The chat server returned an unreadable reply.');
    ledgerChatMessages.push(message,{role:'assistant',content:result.reply.slice(0,4000)});
    appendGoalMessage('user',content);
    appendGoalMessage('assistant',result.reply);
    if(prompt.value.trim()===content)prompt.value='';
    status.textContent='';
  }catch(error){status.textContent=error instanceof TypeError?'The local chat server is unavailable. Restart it and retry.':error.message;}
  finally{send.disabled=clear.disabled=$('ledgerChatSignOut').disabled=false;}
});

const progressSections=['level','today','streaks','goalBalance','challenges','weekReview'];
const halfWidth=new Set(['ratingTrendCard','weekdayRatings']);
const dashboardLabels={level:'Level',today:'Key figures and today’s focus',streaks:'Streaks',goalBalance:'Goals',challenges:'Weekly challenges',weekReview:'Week over week',
  dailyRatingsCard:'Daily ratings chart',disciplineCard:'Daily discipline chart',ratingTrendCard:'Daily ratings trend',weekdayRatings:'Average rating by weekday'};
const sectionOrder=[...Object.keys(dashboardLabels),'catalogue','insights','ratings','connections','focus','goals','resources','entry','profile'];
const viewPages={resources:'resourcesView',profile:'profileView',goals:'goalsView',connections:'connectionsView',focus:'focusView',entry:'entry',catalogue:'catalogueView',insights:'insightsView',ratings:'ratingsView'};
const layoutNav=$('layoutNav');
for(const link of document.querySelectorAll('a[href^="#"]'))lifeRoutes.prepare(link);   // their real addresses, and data-page with the name
const layoutLinks=new Map([...layoutNav.querySelectorAll('a')].map(a=>[a.dataset.page,a]));
const originalLabels=new Map([...[...layoutLinks].map(([id,link])=>[id,window.lifeLanguage.source(link).trim()]),...Object.entries(dashboardLabels)]);
const layoutKey='time-ledger-layout-v1:'+window.ledgerCloud.uid;
const isDashboard=id=>Object.hasOwn(dashboardLabels,id);   // the menu link #breakdown opens the Dashboard itself
const supportedWidths=['full','centered','half'];
const views=['essentials','standard','everything'];
const themes=['original','slate','warm','dark'],densities=['comfortable','compact'];
function defaultLayout(){
  return {view:'everything',theme:chatOnLocalServer?'dark':'original',density:'comfortable',locked:true,sections:sectionOrder.map(id=>({id,label:originalLabels.get(id),show:true,width:halfWidth.has(id)?'half':'full'}))};
}
// Older layouts moved the four charts together. Each is its own section now.
function splitSections(rows){
  const charts=rows.find(row=>row?.id==='breakdown'),grouped=charts&&charts.show!==false;
  const weekday=rows.find(row=>row?.id==='weekdayRatings');
  return rows.flatMap(row=>{
    if(row===weekday&&grouped)return [];
    if(row!==charts||!charts)return [row];
    const card=(id,width)=>({id,show:row.show,width});
    return [card('dailyRatingsCard',row.width),card('disciplineCard',row.width),card('ratingTrendCard','half'),...(grouped&&weekday?[{...weekday,width:'half'}]:[])];
  });
}
// Sections that are gone. One that shared its row with a gone section takes the whole row.
const goneSections=['consistency','checkin','sevenDays','overview','periodSummary'];
function fillRows(rows){
  let run=[];
  const close=()=>{
    const left=run.filter(row=>!goneSections.includes(row.id));
    if(left.length<run.length&&left.length%2)left.at(-1).width='full';
    run=[];
  };
  for(const row of rows){
    if(!row||row.show===false||!(isDashboard(row.id)||goneSections.includes(row.id)))continue;
    if(row.width==='half')run.push(row);else close();
  }
  close();
  return rows;
}
function readLayout(from){
  const defaults=defaultLayout();
  try{
    const saved=from??JSON.parse(localStorage.getItem(layoutKey)||'null');
    if(!saved)return defaults;
    const pending=new Map(defaults.sections.map(row=>[row.id,row])),sections=[];
    const legacyAnalysisVisible=Array.isArray(saved.sections)&&saved.sections.some(row=>row?.id==='behaviour'&&row.show!==false);
    if(Array.isArray(saved.sections))for(const row of fillRows(splitSections(saved.sections))){
      const base=pending.get(row?.id);
      if(!base)continue;
      pending.delete(row.id);
      const label=typeof row.label==='string'?row.label.trim().slice(0,42):'';
      const width=supportedWidths.includes(row.width)&&!(viewPages[row.id]&&row.width==='half')?row.width:base.width;
      const oldLabel={entry:'Data entry',focus:'Focus log',behaviour:'Behaviour analysis',catalogue:'Catalogue'}[row.id];
      sections.push({...base,label:isDashboard(row.id)||label===oldLabel?base.label:label||base.label,show:row.show!==false||(row.id==='insights'&&legacyAnalysisVisible),width});
    }
    // A layout saved before these sections existed gets them at the top of its dashboard.
    // A single new section goes below the one it follows by default.
    const top=sections.findIndex(row=>isDashboard(row.id));
    if(top>=0)for(const [i,id] of progressSections.entries()){
      if(!pending.has(id))continue;
      let before=sections.findIndex(row=>row.id===progressSections[i-1]);
      // The key figures follow the character only when it leads. Below another section they would be easy to miss, so then they go on top.
      if(id==='today'&&before!==top)before=-1;
      else if(progressSections[i-1]==='today'&&sections[before-1]?.id!=='level')before=sections.findIndex(row=>row.id==='level');
      sections.splice(before<0?top:before+1,0,pending.get(id));
      pending.delete(id);
    }
    // The same for the Resources page: it goes next to Goals.
    const goalsAt=sections.findIndex(row=>row.id==='goals');
    if(goalsAt>=0&&pending.has('resources')){sections.splice(goalsAt+1,0,pending.get('resources'));pending.delete('resources');}
    return {
      view:views.includes(saved.view)?saved.view:defaults.view,
      theme:themes.includes(saved.theme)?saved.theme:defaults.theme,
      density:densities.includes(saved.density)?saved.density:defaults.density,
      locked:saved.locked!==false,
      sections:[...sections,...pending.values()]
    };
  }catch{return defaults;}
}
let dashboardLayout=readLayout();
function layoutDestination(){
  const rawHash=lifeRoutes.page();
  const hash=rawHash==='trends'||rawHash==='behaviour'?'insights':rawHash==='progress'?'level':rawHash;
  if(dashboardLayout.sections.some(s=>s.id===hash&&s.show))return hash;
  if(dashboardLayout.sections.some(s=>isDashboard(s.id)&&s.show))return 'breakdown';
  return dashboardLayout.sections.find(s=>s.show)?.id??null;
}
// Pages that belong to another one. Their links stand below it in the menu, and show once that part is open.
const menuParents={ratings:'insights',focus:'insights',catalogue:'profile',connections:'profile'};
function groupMenu(menu){
  const link=id=>layoutLinks.get(id),inside=id=>menu.includes(link(menuParents[id]));   // without its parent a page stands on its own
  for(const id of Object.keys(menuParents))link(id).classList.toggle('nav-sub',inside(id));
  const subs=parent=>menu.filter(a=>Object.keys(menuParents).some(id=>menuParents[id]===parent&&link(id)===a&&inside(id)));
  return menu.filter(a=>!a.classList.contains('nav-sub')).flatMap(a=>[a,...subs(a.dataset.page)]);
}
function applyLayout(){
  document.body.dataset.theme=dashboardLayout.theme;
  document.body.dataset.density=dashboardLayout.density;
  document.body.dataset.view=dashboardLayout.view;
  const grid=$('dashboardSections');
  grid.classList.toggle('unlocked',!dashboardLayout.locked);
  const lock=$('layoutLock');
  lock.setAttribute('aria-pressed',dashboardLayout.locked);
  lock.setAttribute('aria-label','Lock Dashboard sections');
  lock.title=dashboardLayout.locked?'Locked. Click to unlock and move sections.':'Unlocked. Drag sections to move them, then click to lock.';
  for(const [i,s] of dashboardLayout.sections.filter(s=>isDashboard(s.id)).entries()){
    const node=$(s.id);
    node.hidden=!s.show;node.dataset.width=s.width;
    if(grid.children[i]!==node)grid.insertBefore(node,grid.children[i]??null);
  }
  const menu=[];
  for(const s of dashboardLayout.sections){
    if(isDashboard(s.id)){
      // The Dashboard link stands where its first visible section is.
      if(s.show&&!menu.includes(layoutLinks.get('breakdown')))menu.push(layoutLinks.get('breakdown'));
      continue;
    }
    $(viewPages[s.id]).dataset.width=s.width;
    const link=layoutLinks.get(s.id);
    link.querySelector('.nav-label').textContent=s.label;
    if(s.show)menu.push(link);
  }
  layoutNav.replaceChildren(...groupMenu(menu));
  $('emptyLayout').hidden=dashboardLayout.sections.some(s=>s.show);
}
function saveLayout(){
  dashboardLayout.savedAt=Date.now();
  applyLayout();routeView(false);
  try{
    localStorage.setItem(layoutKey,JSON.stringify(dashboardLayout));
    window.ledgerCloud.saveLayout(JSON.stringify(dashboardLayout));
    $('layoutStatus').textContent='Layout saved to your account.';
  }catch{
    $('layoutStatus').textContent='Layout updated for this session. Browser storage is unavailable.';
  }
}
function option(value,label){
  const node=element('option',label);node.value=value;return node;
}

function reorderLayout(id,target,after){
  const list=dashboardLayout.sections,from=list.findIndex(s=>s.id===id);
  if(from<0||id===target||!list.some(s=>s.id===target))return;
  const [item]=list.splice(from,1);
  const to=list.findIndex(s=>s.id===target)+(after?1:0);
  list.splice(to,0,item);
  saveLayout();
  if($('layoutDialog').open){
    renderLayoutForm();
    $('layoutItems').querySelector('[data-layout-id="'+id+'"] .layout-grip')?.focus();
  }
}
function setLocked(locked){
  dashboardLayout.locked=locked;saveLayout();
  if($('layoutDialog').open)renderLayoutForm();
}
function layoutGrip(id,scope){
  const grip=button('⠿','layout-grip',()=>{});
  const label=originalLabels.get(id);
  grip.setAttribute('aria-label','Drag to move '+label+'. Use the up or down arrow key to move it with the keyboard.');
  grip.title='Drag to move '+label;
  grip.addEventListener('keydown',e=>{
    if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
    e.preventDefault();
    const options=scope==='settings'?dashboardLayout.sections:dashboardLayout.sections.filter(s=>s.show&&isDashboard(s.id));
    const after=e.key==='ArrowDown';
    const sibling=options[options.findIndex(s=>s.id===id)+(after?1:-1)];
    if(!sibling)return;
    reorderLayout(id,sibling.id,after);
    if(scope==='dashboard')grip.focus();
  });
  dragToMove(grip,id,scope);
  return grip;
}
// Dragging the handle moves its section. On the Dashboard, a mouse can also drag the card itself.
function dragToMove(handle,id,scope,allowed=()=>true){
  const marks=['layout-drop-before','layout-drop-after','layout-drop-side'];
  let drag=null;
  const targetAt=(x,y)=>{
    const selector=scope==='settings'?'[data-layout-id]':'[data-dashboard-item]';
    const node=document.elementFromPoint(x,y)?.closest(selector);
    const target=node?.getAttribute(selector.slice(1,-1));
    if(!target)return undefined;   // between sections
    if(target===id)return null;
    const box=node.getBoundingClientRect();
    // Sections that sit side by side are ordered left to right.
    const side=scope==='dashboard'&&node.dataset.width==='half'&&box.width<node.parentElement.clientWidth*.75;
    return {node,target,side,after:side?x>=box.left+box.width/2:y>=box.top+box.height/2};
  };
  const mark=()=>{
    const hit=targetAt(drag.toX,drag.toY);
    if(hit===undefined&&drag.hit)return;   // a gap keeps the place that is already marked
    drag.hit?.node.classList.remove(...marks);
    drag.hit=hit;
    drag.hit?.node.classList.add(drag.hit.after?marks[1]:marks[0]);
    if(drag.hit?.side)drag.hit.node.classList.add(marks[2]);
  };
  const clear=()=>{
    if(!drag)return;
    clearInterval(drag.scroll);
    drag.hit?.node.classList.remove(...marks);
    drag=null;
    handle.classList.remove('dragging');
    if(scope==='dashboard')$(id).classList.remove('layout-moving');
  };
  handle.addEventListener('pointerdown',event=>{
    if(event.button!==0||!allowed(event))return;
    drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,hit:null,moving:false};
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove',event=>{
    if(!drag||drag.pointer!==event.pointerId)return;
    if(!drag.moving&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;
    drag.toX=event.clientX;drag.toY=event.clientY;
    if(!drag.moving){
      drag.moving=true;
      handle.classList.add('dragging');
      if(scope==='dashboard'){
        $(id).classList.add('layout-moving');
        // Holding a section near the top or bottom edge scrolls the page.
        drag.scroll=setInterval(()=>{
          const step=drag.toY<70?-14:drag.toY>innerHeight-70?14:0;
          if(step){window.scrollBy({top:step,behavior:'instant'});mark();}
        },16);
      }
    }
    mark();
  });
  handle.addEventListener('pointerup',event=>{
    if(!drag||drag.pointer!==event.pointerId)return;
    const hit=drag.hit;
    clear();
    if(hit)reorderLayout(id,hit.target,hit.after);
  });
  handle.addEventListener('pointercancel',clear);
  handle.addEventListener('lostpointercapture',clear);
}
function mountDashboardGrips(){
  for(const id of Object.keys(dashboardLabels)){
    const node=$(id);
    node.dataset.dashboardItem=id;
    const grip=layoutGrip(id,'dashboard');
    grip.classList.add('dashboard-grip');
    node.prepend(grip);
    dragToMove(node,id,'dashboard',event=>!dashboardLayout.locked&&event.pointerType==='mouse'&&
      !event.target.closest('button,a,input,select,textarea,label,summary,canvas,[tabindex]:not(.opens-page,#main),[role=button]'));
  }
}

function renderLayoutForm(){
  $('layoutLocked').checked=dashboardLayout.locked;
  $('layoutTheme').value=dashboardLayout.theme;$('layoutDensity').value=dashboardLayout.density;$('layoutView').value=dashboardLayout.view;
  const root=$('layoutItems');root.replaceChildren();
  for(const s of dashboardLayout.sections){
    const row=element('div',undefined,'layout-row');
    row.dataset.layoutId=s.id;
    let label=element('span',s.label);   // Dashboard sections have no menu item to rename
    if(!isDashboard(s.id)){
      label=element('input');label.type='text';label.maxLength=42;label.value=s.label;label.required=true;
      label.setAttribute('aria-label','Sidebar label for '+originalLabels.get(s.id));
      label.addEventListener('change',()=>{
        s.label=label.value.trim()||originalLabels.get(s.id);label.value=s.label;saveLayout();
      });
    }
    const checkbox=element('input');checkbox.type='checkbox';checkbox.checked=s.show;
    checkbox.setAttribute('aria-label','Show '+originalLabels.get(s.id));
    checkbox.addEventListener('change',()=>{s.show=checkbox.checked;saveLayout();});
    const visibility=element('label',undefined,'layout-visible');visibility.append(checkbox,'Show');
    const width=element('select');width.setAttribute('aria-label','Width for '+originalLabels.get(s.id));
    width.append(option('full','Full width'),option('centered','Centered'));
    if(!viewPages[s.id])width.append(option('half','Half width'));
    width.value=s.width;
    width.addEventListener('change',()=>{s.width=width.value;saveLayout();});
    const grip=layoutGrip(s.id,'settings');
    if(isDashboard(s.id)&&dashboardLayout.locked){grip.disabled=true;grip.title='Unlock the Dashboard order to move this section';}
    row.append(grip,label,visibility,width);root.append(row);
  }
}
function openLayout(){
  renderLayoutForm();$('layoutDialog').showModal();
}
$('openLayout').addEventListener('click',openLayout);
$('layoutLock').addEventListener('click',()=>setLocked(!dashboardLayout.locked));
$('layoutLocked').addEventListener('change',()=>setLocked($('layoutLocked').checked));
$('emptyCustomize').addEventListener('click',openLayout);
$('layoutTheme').addEventListener('change',()=>{dashboardLayout.theme=$('layoutTheme').value;saveLayout();});
$('layoutView').addEventListener('change',()=>{dashboardLayout.view=$('layoutView').value;saveLayout();});
$('layoutDensity').addEventListener('change',()=>{dashboardLayout.density=$('layoutDensity').value;saveLayout();});
$('layoutReset').addEventListener('click',()=>{dashboardLayout=window.startingLayout?readLayout(window.startingLayout):defaultLayout();saveLayout();renderLayoutForm();});
$('layoutDone').addEventListener('click',()=>$('layoutDialog').close());
function renderProfile(){
  const cloud=window.ledgerCloud,u=cloud.user;
  const name=u.name||u.email.split('@')[0];
  $('profileAvatar').textContent=u.photo?'':name[0].toUpperCase();
  $('profileAvatar').style.backgroundImage=u.photo?'url("'+u.photo+'")':'';
  $('profileName').textContent=name;$('profileEmail').textContent=u.email;
  $('profileProvider').textContent=u.provider;
  $('profileSince').textContent=u.created?new Date(u.created).toLocaleDateString(window.lifeLanguage.locale, {day:'numeric',month:'short',year:'numeric'}):'—';
  $('profileRole').textContent=cloud.isAdmin?'Admin':'User';
  $('profileAdmin').hidden=!cloud.isAdmin;
  $('profileThrough').textContent=window.lifeLanguage.source($('sourceChip')).replace(/^Data through /,'');
  $('profileDays').textContent=window.lifeLanguage.source($('sidebarCoverage')).replace(/ fully logged days$/,'');
  $('profileActivities').textContent=integers.format(activities.length);
  $('profileSaved').textContent=cloud.status();
  const full=cloud.used();$('profileStorage').textContent=Math.max(1,Math.round(full*100))+'%'+(full>=.8?'. Download a backup soon.':'');
}
$('profileLogout').addEventListener('click',()=>window.ledgerCloud.logout());
// Copies that LifeAlpha keeps by itself. Going back takes two taps, and first keeps a copy of how things are now.
// From the steps for missing entries to the field where they can be reported.
$('missingTell').addEventListener('click',event=>{event.preventDefault();const field=$('helpForm').elements.text;field.scrollIntoView({block:'center'});field.focus({preventScroll:true});});
$('showRestore').addEventListener('click',async()=>{
  const open=$('restoreBox').hidden;
  $('restoreBox').hidden=!open;$('showRestore').setAttribute('aria-expanded',String(open));
  if(!open)return;
  $('restoreList').replaceChildren();$('restoreNote').textContent='Loading…';
  try{
    const points=(await window.ledgerCloud.restorePoints()).sort((a,b)=>b.at-a.at);
    $('restoreNote').textContent=points.length?'LifeAlpha keeps one copy a week, for four weeks, and one from before an import.':'The first copy is made one week after your first full day.';
    $('restoreList').replaceChildren(...points.map(point=>{
      const item=element('li'),go=button('Go back','btn',async()=>{
        if(go.dataset.sure!=='yes'){go.dataset.sure='yes';go.textContent='Replace what is here now?';return;}
        go.disabled=true;$('restoreNote').textContent='Going back…';
        try{await window.ledgerCloud.restore(point);$('restoreNote').textContent='Done. Reloading…';setTimeout(()=>location.reload(),600);}
        catch(error){$('restoreNote').textContent='Nothing was changed. '+(error.message||'Try again.');go.disabled=false;}
      });
      item.append(element('span',new Date(point.at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})+(point.name==='restore-before'?' · before the last import or restore':'')),element('small',integers.format(point.days)+' full '+(point.days===1?'day':'days')),go);
      return item;
    }));
  }catch(error){$('restoreNote').textContent=error.message||'Could not load the copies.';}
});
$('remindSave').addEventListener('click',()=>{
  if(!$('remindAt').reportValidity())return;
  window.lifeReminder.save(new Blob([window.lifeReminder.calendar($('remindAt').value,lifeRoutes.link('entry'))],{type:'text/calendar'}),'lifealpha-reminder.ics');
});
$('reviewDay').append(...['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map((name,i)=>{const option=element('option',name);option.value=(i+1)%7;return option;}));
$('reviewDay').value=0;
$('reviewRemind').addEventListener('click',()=>{
  if(!$('reviewAt').reportValidity())return;
  window.lifeReminder.save(new Blob([window.lifeReminder.calendar($('reviewAt').value,lifeRoutes.link('insights')+'/weekly-review',new Date(),Number($('reviewDay').value))],{type:'text/calendar'}),'lifealpha-weekly-review.ics');
});
$('earlyStart').append(...Array.from({length:45},(_,i)=>{const option=element('option',goalClock((i+2)*30));option.value=i+2;return option;}));
$('earlyStart').value=progress.early();
$('earlyStart').addEventListener('change',()=>progress.setEarly(Number($('earlyStart').value)));
$('shareCard').addEventListener('click',()=>progress.share());
// LifeAlpha as an app. Some browsers offer to add it with a button, in the others it is in their menu. Hidden once it runs as an app.
function renderHomeScreen(){
  const ready=Boolean(window.installPrompt),apple=/iPhone|iPad/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  $('homeScreenCard').hidden=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  $('homeScreenAdd').hidden=!ready;$('homeScreenHow').hidden=ready;
  $('homeScreenHow').textContent=apple?'Tap the share button of your browser, then Add to Home Screen.':'Open the menu of your browser, then choose Install or Add to home screen.';
}
$('homeScreenAdd').addEventListener('click',async()=>{
  const offer=window.installPrompt;if(!offer)return;
  await offer.prompt();const {outcome}=await offer.userChoice;
  window.installPrompt=null;renderHomeScreen();   // a browser lets each offer be used once
  if(outcome==='accepted')$('homeScreenCard').hidden=true;
});
window.addEventListener('installready',renderHomeScreen);
window.addEventListener('appinstalled',()=>{$('homeScreenCard').hidden=true;});
renderHomeScreen();
$('profileBackup').addEventListener('click',()=>$('saveLedgerHtml').click());
// Two-factor sign-in: off until someone switches it on. Where the project does not offer it yet, the switch can't be used.
{
  const step=window.ledgerCloud.secondStep,say=text=>{$('stepStatus').textContent=text;};let setup=null;
  const show=()=>{$('stepSwitch').checked=step.on()||!!setup;$('stepForm').hidden=!setup;};
  const run=async work=>{say('');try{await work();}catch(error){say(window.ledgerCloud.errorText(error)||'Nothing was changed.');}show();};
  $('stepSwitch').disabled=!step;
  if(!step)say('Not available yet.');
  else{
    show();
    $('stepSwitch').onchange=()=>run(async()=>{
      if(!$('stepSwitch').checked){
        const on=step.on();setup=null;
        if(on){await step.stop();say('Off. Your password alone is enough again.');}
        return;
      }
      setup=await step.start();$('stepKey').textContent=setup.key.replace(/(.{4})(?=.)/g,'$1 ');$('stepLink').href=setup.link;$('stepCode').value='';
    });
    $('stepForm').onsubmit=event=>{event.preventDefault();run(async()=>{await setup.finish($('stepCode').value);setup=null;say('On. From now on, signing in also asks for a code.');});};
  }
}
$('deleteCard').hidden=!window.ledgerCloud.deleteAccount;
$('openDelete').addEventListener('click',()=>{
  const google=window.ledgerCloud.user.provider==='Google';
  $('deletePasswordRow').hidden=google;$('deleteGoogle').hidden=!google;$('deletePassword').value='';$('deleteStatus').textContent='';
  $('deleteDialog').showModal();$('cancelDelete').focus();
});
$('cancelDelete').addEventListener('click',()=>$('deleteDialog').close());
$('deleteForm').addEventListener('submit',async event=>{
  event.preventDefault();
  if(!$('deletePasswordRow').hidden&&!$('deletePassword').value){$('deleteStatus').textContent='Enter your password.';return;}
  $('confirmDelete').disabled=true;$('deleteStatus').textContent='Deleting…';
  try{await window.ledgerCloud.deleteAccount($('deletePassword').value);}
  catch(error){$('deleteStatus').textContent=error.message;$('confirmDelete').disabled=false;}
});
$('importFile').addEventListener('change',async ()=>{
  const file=$('importFile').files[0];
  $('importPasswordRow').hidden=!(file&&/\.html?$/i.test(file.name)&&/"sealed"\s*:\s*true/.test(await file.text()));
});
$('importForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const file=$('importFile').files[0],status=$('importStatus');
  if(!file)return;
  if(!confirm('Replace the data in your account with this file?'))return;
  $('importSubmit').disabled=true;status.textContent='Importing…';
  try{await window.ledgerCloud.importFile(file,$('importPassword').value);status.textContent='Imported. Reloading…';setTimeout(()=>location.reload(),600);}
  catch(error){status.textContent=error.message||'Could not import this file.';$('importSubmit').disabled=false;}
});
// The lists and pictures in Resources are large files, so they are fetched the first time that page opens.
let resourcesLoading=null,resourcesReady=false;
function loadScript(address){
  return new Promise((done,failed)=>{
    const code=element('script');code.src=address;code.onload=done;
    code.onerror=()=>{code.remove();failed(new Error('No connection'));};
    document.head.append(code);
  });
}
function loadResources(){
  return resourcesLoading??=Promise.all([window.resourceLibrary||loadScript('resource-library.js'),window.resourcePicture||loadScript('resource-pictures.js'),window.lifeAlphaResources.render||loadScript('resource-page.js')]).then(()=>{
    window.lifeAlphaResources.addLibrary(window.resourceLibrary);
    resourcesReady=true;
    // Items typed in before get the spelling of the lists.
    library=window.lifeAlphaResources.readLibrary(library);
  }).catch(error=>{resourcesLoading=null;throw error;});
}
// The area of the last 30 full days that is furthest from its goal, with the activity that has a book in Resources. null when all is close to its goal.
function weakestArea(){
  const rows=lifeFacts.rows(localToday()).slice(-30);
  if(rows.length<10)return null;
  const week=value=>7*rows.reduce((sum,row)=>sum+value(row),0)/rows.length;
  const reach=[['3.01','Sleep','sleep',row=>row.sleep],['1.04','Sport','sport',row=>row.sport],['1.02','Learning','learning',row=>row.learning],['1.05','Reading','reading',row=>row.reading],['1.03','Work / Creation','workCreation',row=>row.work]]
    .map(([id,name,key,value])=>({id,name,now:week(value),goal:progress.goalFor(key)})).filter(a=>a.goal>0).map(a=>({...a,share:a.now/a.goal}));
  const limit=progress.goalFor('screen'),screens=week(row=>row.screens);
  if(limit>0)reach.push({id:'2.05',name:'Screens + gaming',now:screens,goal:limit,limit:true,share:limit/Math.max(screens,.1)});
  const lowest=reach.sort((a,b)=>a.share-b.share)[0];
  return lowest&&lowest.share<.9?lowest:null;
}
// The calculations that only Insights needs are fetched the first time it opens.
let insightsLoading=null,insightsReady=false;
function loadLook(address){
  return new Promise((done,failed)=>{
    const look=element('link');look.rel='stylesheet';look.href=address;look.onload=done;
    look.onerror=()=>{look.remove();failed(new Error('No connection'));};
    document.head.append(look);
  });
}
function openInsights(){
  if(insightsReady)return renderInsights();
  insightsLoading??=Promise.all([document.querySelector('link[href="insights.css"]')||loadLook('insights.css'),window.lifeDrivers||loadScript('drivers.js'),window.lifePerformance||loadScript('performance.js'),window.lifeWeekly||loadScript('weekly-review.js'),window.lifeOutcomes||loadScript('outcomes.js'),window.lifeReview.render||loadScript('review-page.js'),window.lifeOutlook||loadScript('outlook.js'),window.lifeQuotes||loadScript('quotes.js'),window.lifeXp||loadScript('xp-progress.js')]);
  insightsLoading.then(()=>{insightsReady=true;if(layoutDestination()==='insights'){renderInsights();showAddress();}},()=>{insightsLoading=null;$('insightReportDate').textContent='Insights needs a connection the first time. Open this page again when you are online.';});
}
function renderResources(){
  if(resourcesReady)return window.lifeAlphaResources.render($('resourcesContent'),{role:roleGoal,goals,weak:weakestArea(),names:new Map(activities.map(a=>[a.id,a.name])),library,save:persistLedger,today:localToday()});
  $('resourcesContent').textContent='Loading…';
  loadResources().then(renderResources,()=>{$('resourcesContent').textContent='Resources need a connection. Open this page again when you are online.';});
}
function routeView(scroll=true){
  const current=layoutDestination(),page=viewPages[current];
  for(const id of Object.values(viewPages))$(id).hidden=id!==page;
  $('dashboardView').hidden=Boolean(page);
  if(!page)renderFirstWeek();
  for(const [id,link] of layoutLinks){
    const activeLink=id===current||(id==='breakdown'&&isDashboard(current));
    link.classList.toggle('current',activeLink);
    if(activeLink)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
    if(link.classList.contains('nav-sub'))link.hidden=menuParents[id]!==(menuParents[current]??current);else link.hidden=false;
  }
  for(const link of $('phoneBar').children){
    const page=isDashboard(current)?'breakdown':current,id=link.dataset.page;
    if(id===page)link.setAttribute('aria-current','page');
    else if(id===menuParents[page])link.setAttribute('aria-current','true');   // the page is one of those that belong to it
    else link.removeAttribute('aria-current');
  }
  // The name of the page: in the tab of the browser, and read out by a screen reader when the page changes.
  const hereLink=layoutLinks.get(isDashboard(current)?'breakdown':current),here=hereLink&&window.lifeLanguage.source(hereLink).trim();
  if(here){if(window.lifeAlphaPage!==undefined&&window.lifeAlphaPage!==here)$('pageName').textContent=here;window.lifeAlphaPage=here;}
  if(current==='resources')renderResources();
  else if(current==='goals'){renderRole();renderGoals();progress.renderChallenges();renderExperiments();}
  else if(current==='entry')renderEntry();
  else if(current==='focus')renderFocusHistory();
  else if(current==='catalogue')renderCatalogue();
  else if(current==='insights')openInsights();
  else if(current==='connections')openConnections();
  else if(current==='ratings')renderRatings();
  else if(current==='profile'){renderProfile();progress.renderCharacter();}
  else if(!page){
    progress.open(current&&current!=='breakdown');   // a link to one section shows the overview
    renderWelcomeBack();
    drawChart();drawRatingTrend();drawDisciplineCorrelation();drawDisciplineTrend('Breakdown');drawDailyRatingsChart('Breakdown');
  }
  if(current==='entry'&&openLog)showNextOpen();
  else if(scroll)scrollToPlace();
  showAddress();
}
// A page opens at its top, and a section of the Dashboard where it stands.
function scrollToPlace(){
  const current=layoutDestination();
  if(viewPages[current]||!current||current==='breakdown')window.scrollTo({top:0,behavior:'instant'});
  else $(current)?.scrollIntoView({behavior:'instant'});
}
// ---------- the address ----------
// routes.js knows the addresses. Here they become what is on the page, and back.
const dayInAddress=text=>/^\d{4}-\d\d-\d\d$/.test(text??'')&&Number.isFinite(parse(text))?parse(text):null;
const periodNames={7:'7d',30:'30d',90:'90d',365:'1y',all:'all'};
const spotNames={'/insights/recommendations':'What to do','/insights/xp':'XP progress','/insights/correlations':'Correlations','/insights/trends':'Activity trends','/experiments':'Experiments','/routines':'Routines','/settings/account':'Your account','/settings/data':'Your data'};
let spot=null,addressPage=null;   // spot: the address that led to one part of a page, until something else is opened
// how: start = the page was loaded, back = Back or Forward, link = a link in the app, same = a link to the page that is open. A link leaves the filters as they were.
function followAddress(how){
  const at=lifeRoutes.now(),wanted=wantedPart;
  wantedPart=null;partShown++;pageMoved=performance.now();
  if(how==='same'&&lifeRoutes.clean)scrollToPlace();   // nothing is drawn again, so what was typed stays
  else if(!at){
    spot=null;
    // Without addresses of their own, the tab of the Dashboard and the part of Insights go back to the first one here.
    if(how==='same'){if(isDashboard(layoutDestination()))progress.open(true);else if(layoutDestination()==='insights')insightPart=firstInsightPart();}
    routeView();
  }else openAddress(at,how);
  if(wanted&&!spot)showPart(wanted);
}
function openAddress(at,how){
  const get=name=>at.params.get(name),fresh=how!=='link',same=addressPage===at.page;
  spot=at.spot?at.path:null;
  if(at.page==='breakdown'){
    const year=get('year'),day=dayInAddress(get('date'));
    progress.place(at.tab??'overview',day??(fresh?localToday():null),year==='all'?year:/^\d{4}$/.test(year??'')?Number(year):fresh?null:undefined);
  }else if(at.page==='insights'){
    insightPart=at.part??(how==='back'?'summary':firstInsightPart());readInsightAddress(get,fresh);
  }else if(at.page==='entry'){
    const day=dayInAddress(get('date'))??(fresh?localToday():entryDay);
    if(day!==entryDay)setEntryDay(day);
  }else if(at.page==='ratings'||at.page==='focus'){
    const period=Object.keys(periodNames).find(key=>periodNames[key]===get('period'))??(how==='back'?'90':null);
    if(period)usePeriod(period);
    if(at.page==='ratings'&&(fresh||get('sort')))$('ratingSort').value=get('sort')==='highest'?'score':'date';
  }
  const goal=at.page==='goals'&&get('goal')?goals.findIndex(g=>goalKey(g)===get('goal')):-1;
  if(goal<0&&fresh&&editingGoal!==null){editingGoal=null;$('goalForm').hidden=true;}
  routeView(how!=='back'||!same);
  if(goal>=0)openGoalForm(goal);
  if(spot)showSpot(at.spot,spot);
}
// Insights loads the first time it opens, so the part can take a moment to be there.
function showSpot(id,address,tries=50){
  if(spot!==address||!tries)return;
  if($(id).offsetHeight&&(layoutDestination()!=='insights'||insightsReady))requestAnimationFrame(()=>showCardData(id));
  else setTimeout(()=>showSpot(id,address,tries-1),100);
}
// Writes what is on the page into the address. push: Back returns to what was there before.
function showAddress(push=false){
  if(push)pageMoved=performance.now();
  const open=layoutDestination(),page=!open||isDashboard(open)?'breakdown':open,seen=page==='breakdown'?progress.view():null;
  const tab=seen&&seen.tab!=='overview'?seen.tab:undefined,part=page==='insights'&&insightPart!=='summary'?insightPart:undefined,filters={};
  if(seen){if(tab==='year')filters.year=seen.year;else filters.date=seen.day===null?'':iso(seen.day);}
  else if(page==='insights')Object.assign(filters,insightAddress());
  else if(page==='entry')filters.date=entryDay===localToday()?'':iso(entryDay);
  else if(page==='goals'){if(goals[editingGoal])filters.goal=goalKey(goals[editingGoal]);}
  else if(page==='ratings'||page==='focus'){
    const period=$('disciplineTrendPeriod').value;
    filters.period=period==='90'?'':periodNames[period];
    if(page==='ratings'&&$('ratingSort').value==='score')filters.sort='highest';
  }
  addressPage=page;
  lifeRoutes.show(spot??lifeRoutes.path(page,tab,part),filters,push);
  // Every address has a name of its own in the tab of the browser.
  const link=layoutLinks.get(page),names=[spot?spotNames[spot]:tab?{achievements:'Achievements',year:'Year in review'}[tab]:part&&insightParts[part][0],link&&window.lifeLanguage.source(link).trim()];
  document.title=[...names.filter(Boolean).map(name=>window.lifeLanguage.translate(name)),'LifeAlpha'].join(' · ');
}
window.addEventListener('routechange',event=>followAddress(event.detail));
mountDashboardGrips();
applyLayout();
followAddress('start');
renderConflicts();
})
