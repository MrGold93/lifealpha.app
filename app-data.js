// The data of the account: activities, days and settings, how they are read and saved, and small helpers.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const $=id=>document.getElementById(id);
const dataset=JSON.parse($('ledgerData').textContent);
const portableLedger=JSON.parse($('portableLedger').textContent);


const dailyQuotes=[["Let all your things have their places; let each part of your business have its time.", "Benjamin Franklin", "https://www.gutenberg.org/files/20203/20203-h/20203-h.htm"], ["You do not rise to the level of your goals. You fall to the level of your systems.", "James Clear", "https://jamesclear.com/quotes/from-atomic-habits-2"], ["The greatest results in life are usually attained by simple means, and the exercise of ordinary qualities.", "Samuel Smiles", "https://www.gutenberg.org/cache/epub/935/pg935-images.html"], ["There is surely nothing quite so useless as doing with great efficiency what should not be done at all.", "Peter Drucker", "https://quoteinvestigator.com/2017/02/09/efficient/"], ["I arise to the proper business of man", "Marcus Aurelius", "https://www.gutenberg.org/files/55317/old/55317-h/55317-h.htm"], ["Good is the enemy of great.", "Jim Collins", "https://jimcollins.com/media_topics/GoodIsTheEnemyOfGreat.html"], ["The life of toil and effort, of labor and strife", "Theodore Roosevelt", "https://www.gutenberg.org/files/58821/58821-h/58821-h.htm"], ["When you can measure what you are speaking about, and express it in numbers, you know something about it.", "Lord Kelvin", "https://todayinsci.com/K/Kelvin_Lord/KelvinLord-MeasureQuote500px.htm"], ["Postponement is the greatest waste of life", "Seneca", "https://www.whatwouldstoicsdo.com/passage/on-the-shortness-of-life/9.1"], ["Habits are the compound interest of self-improvement.", "James Clear", "https://jamesclear.com/atomic-habits-quotes"], ["We\u2019ve done the work to get to this point.", "Kobe Bryant", "https://www.nba.com/lakers/news/150929_kobemediaday"], ["The key is not to prioritize what\u2019s on your schedule, but to schedule your priorities.", "Stephen R. Covey", "https://www.goodreads.com/quotes/1009820-the-key-is-not-to-prioritize-what-s-on-your-schedule"], ["The boy who lets obstacles overcome him will not succeed.", "Booker T. Washington", "https://www.gutenberg.org/files/72500/72500-h/72500-h.htm"], ["Work expands so as to fill the time available for its completion.", "C. Northcote Parkinson", "https://www.weforum.org/stories/2015/11/this-is-why-work-will-always-fill-up-your-time/"], ["I resolved to let no obstacle prevent me from putting forth the highest effort", "Booker T. Washington", "https://www.gutenberg.org/files/2376/2376-h/2376-h.htm"], ["The life that finds its highest satisfaction in doing well some work that is well worth doing.", "Theodore Roosevelt", "https://www.gutenberg.org/cache/epub/68119/pg68119-images.html"], ["Occasionally successful investing requires inactivity.", "Warren Buffett", "https://www.berkshirehathaway.com/letters/2002pdf.pdf#page=15"], ["Contrive day\u2019s business, and take the resolution of the day", "Benjamin Franklin", "https://www.gutenberg.org/files/148/148-h/148-h.htm#:~:text=Contrive%20day"]];
const quoteCalendar=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Ljubljana',year:'numeric',month:'numeric',day:'numeric'});
function quoteIndex(now){
  const calendar=Object.fromEntries(quoteCalendar.formatToParts(now).map(({type,value})=>[type,Number(value)]));
  const day=Math.floor(Date.UTC(calendar.year,calendar.month-1,calendar.day)/86400000);
  return ((day%dailyQuotes.length)+dailyQuotes.length)%dailyQuotes.length;
}
function renderDailyQuote(now=new Date()){
  const [quote,author,source]=dailyQuotes[quoteIndex(now)];
  const article=author==='Seneca'?'Seneca_the_Younger':author.replaceAll(' ','_');
  $('dailyQuote').textContent=quote;
  $('quoteAuthor').textContent='— '+author;
  $('quoteAuthor').href=source||'https://en.wikipedia.org/wiki/'+encodeURIComponent(article);
  $('quoteAuthor').title=source?'Read the source for this quote':'Read about '+author+' on Wikipedia';
}
renderDailyQuote();
window.setInterval(renderDailyQuote,30000);
window.addEventListener('focus',()=>renderDailyQuote());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderDailyQuote();});

const dayMS=86400000;
const dateFmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const shortFmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const monthFmt=new Intl.DateTimeFormat('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'});
const decimal=new Intl.NumberFormat('en-GB',{maximumFractionDigits:2,minimumFractionDigits:1});
const integers=new Intl.NumberFormat('en-GB');
const date=d=>new Date(d*dayMS);
const iso=d=>date(d).toISOString().slice(0,10);
const parse=s=>Date.parse(s+'T00:00:00Z')/dayMS;
const fmt=d=>dateFmt.format(date(d));
const dateRange=(a,b)=>a===b?fmt(a):shortFmt.format(date(a))+(date(a).getUTCFullYear()===date(b).getUTCFullYear()?'':' '+date(a).getUTCFullYear())+' – '+fmt(b);
const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
const groups=[
  {key:'productive',name:'Productive',color:'#317a54',pale:'#e2f0e6'},
  {key:'leisure',name:'Leisure',color:'#187d83',pale:'#e0f1f0'},
  {key:'sleep',name:'Sleep',color:'#3979cc',pale:'#e1edfa'},
  {key:'other',name:'Other',color:'#606e74',pale:'#e8edee'}
];
const screens=[
  {key:'on',name:'Screen on',color:'#b73e3a'},
  {key:'off',name:'Screen off',color:'#31845e'},
  {key:'mixed',name:'Mixed',color:'#94632e'},
  {key:'unknown',name:'Unknown',color:'#737b85'}
];
const highlighted=[
  {key:'learning',name:'Learning',color:'#a86413',codes:['1.02']},
  {key:'family',name:'Family',color:'#ab4267',codes:['2.01']}
];
const colors=['#167452','#a55423','#6251a6','#1c6489','#a1366f','#846011'];

const legacyLedgerKey='time-ledger-slot-overrides-v1:'+window.ledgerCloud.uid;
const ledgerKey='time-ledger-state-v2:'+window.ledgerCloud.uid;
const minEntryDay=Date.UTC(1900,0,1)/dayMS;
const maxEntryDay=Date.UTC(9998,11,31)/dayMS;
const savedSlots=Object.create(null);
const focusBase=JSON.parse($('focusWorkbookData').textContent);
const focusEdits=Object.create(null);
const importedExcelWeights=Object.create(null);
const excelWeightNames=['Productivity','Entertainment','Sleep'];
const goals=[];
let roleGoal=null;   // the profession or role to work towards: {title, field}
let savedProgress;
let library=window.lifeAlphaResources.readLibrary();   // books, courses and products of the person's own list
const timedFocus=Object.create(null);
let balanceWeights=null;   // how much each part of the balance score counts, or null for the usual shares
let experiments=[];   // what a person tries out for a while, see experiments.js
let dayTemplates=[];   // named days to fill in again: {name, codes}
let reviews={};   // the weekly and monthly review: period -> answers
let helping=null;   // what this account shares to improve LifeAlpha
let firstWeekDone=false;   // the first steps are closed for good
const results={};   // day -> 0 to 4: how much got done of what mattered that day
// Results a person counts next to an activity: id -> { name, activity, log: entry -> { day, amount } }, see outcomes.js.
// Every entry has a name of its own, so that what two devices add stays apart.
let outcomes={};
function readOutcomes(saved){
  const result={};
  for(const [id,value] of Object.entries(saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{}).slice(0,30)){
    if(!/^o[a-z0-9]{1,20}$/.test(id)||typeof value?.name!=='string'||!value.name.trim()||typeof value.activity!=='string')continue;
    const log=Object.entries(value.log&&typeof value.log==='object'?value.log:{}).filter(([key,entry])=>/^e[a-z0-9]{1,20}$/.test(key)&&Number.isInteger(entry?.day)&&entry.day>=minEntryDay&&entry.day<=maxEntryDay&&Number.isFinite(entry.amount)&&entry.amount>0&&entry.amount<=1e5);
    result[id]={name:value.name.trim().slice(0,40),activity:value.activity,log:Object.fromEntries(log.map(([key,{day,amount}])=>[key,{day,amount}]))};
  }
  return result;
}
const outcomeKey=letter=>letter+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const logOutcome=(id,day,amount)=>{if(outcomes[id]&&Number.isInteger(day)&&day<=localToday()&&amount>0){outcomes[id].log[outcomeKey('e')]={day,amount:Math.min(1e5,amount)};persistLedger();}};
let conflicts=[];   // what two devices changed at the same time, with both answers, see merge.js
const eventKinds={};   // fingerprint of the title of a calendar event -> activity, '' to leave it out
const dayTypeNames={rest:'Rest day',holiday:'Holiday',travel:'Travel',sick:'Sick'},dayTypes={};   // day -> type. On these days a streak waits. An ordinary day has none.
let routines=window.lifeRoutines.read();   // what belongs to the morning and the night routine, with points
let routineDone={};   // day -> what was ticked
const energy={};   // day -> [morning, evening], each 1 to 5 or null
const baseActivityCodes=new Set(dataset.activities.map(a=>a.code));
const additions=[];
const catalogueEdits=Object.create(null);
const catalogueMoves=Object.create(null);
const deletedActivities=new Set();
const groupColours=Object.create(null);
const groupNames=Object.create(null);
const originalGroupColours=new Map(groups.map(g=>[g.key,g.color]));
const activities=[];
const metricIndices=new Map();
function groupForCode(code){return groups[Number(code.split('.')[0])-1];}
function validCatalogueCode(code){return typeof code==='string'&&/^[1-9]\d*\.(?!00)\d{2}$/.test(code)&&Boolean(groupForCode(code));}
function appendCategory(name){
  const key='category-'+(groups.length+1),color=colors[(groups.length-4)%colors.length];
  groups.push({key,name,color,pale:tint(color)});
  originalGroupColours.set(key,color);
  return key;
}
function tint(hex,amount=.83){
  return '#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*(1-amount)+255*amount).toString(16).padStart(2,'0')).join('');
}
function defaultColour(code){
  const group=groupForCode(code);
  return tint(group.color,((Number(code.split('.')[1])-1)%7)*.085);
}
function validPoints(value){return typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1&&Math.abs(value*100-Math.round(value*100))<1e-8;}
function validActivity(value){
  return value&&typeof value.name==='string'&&Boolean(value.name.trim())&&value.name.length<=60&&(value.points===undefined||validPoints(value.points))&&screens.some(s=>s.name===value.screen);
}
// How the numbers are calculated is in calculations.js.
const calculate=window.lifeCalculations,{pointWeights,excelWeight,loggingStreaks,editDistance,focusRolling,cleanFocusValue}=calculate;
// Activities that are part of another one: what is logged as the first counts as the second, on past days too. Saved days
// stay as they were. It ends for someone who gave the first a name of their own, or who deleted the second.
const partOf={'2.03':['Nature','1.04']};
const joinedSlots=new Map();   // letter -> the letter it counts as
const countedId=id=>activities.some(a=>a.id===id&&a.joined)?partOf[id][1]:id;
// Every calculation reads the days through this, so a day that was read before comes from memory. Days with the same text count the same.
const countedDays=new Map();
const behaviours=new Map();   // the same for what behaviourDay finds
function countedSlots(slots){
  if(!joinedSlots.size)return slots;
  let counted=countedDays.get(slots);
  if(counted===undefined)countedDays.set(slots,counted=[...slots].map(slot=>joinedSlots.get(slot)??slot).join(''));
  return counted;
}
function rebuildCatalogue(){
  for(const group of groups)group.color=(group.key==='sleep'?null:groupColours[group.key])??originalGroupColours.get(group.key);
  activities.length=0;joinedSlots.clear();countedDays.clear();behaviours.clear();
  for(const original of [...dataset.activities,...additions]){
    const id=original.code,code=catalogueMoves[id]??id;
    const details=catalogueEdits[id]??original;
    const group=groupForCode(code),color=defaultColour(code);
    const points=originalRatingPoints({id});
    activities.push({id,code,name:details.name,points,group,color,pale:tint(color),deleted:deletedActivities.has(id),screen:screens.find(s=>s.name===details.screen)??screens[3]});
  }
  for(const [i,a] of activities.entries()){
    const [name,whole]=partOf[a.id]??[],into=activities.findIndex(b=>b.id===whole&&!b.deleted);
    if(into<0||a.name!==name)continue;
    a.joined=a.deleted=true;joinedSlots.set(String.fromCharCode(65+i),String.fromCharCode(65+into));
  }
  for(const m of [...groups,...highlighted,...screens])metricIndices.set(m.key,activities.flatMap((a,i)=>a.group===m||a.screen===m||m.codes?.includes(a.id)?[i]:[]));
}
// The shape of the saved state. A change that older data does not fit gets the next number and a step that brings it along.
const stateVersion=1,stateSteps=[state=>state];   // 0 to 1: the first numbered shape, nothing to change
function upgradeState(state){
  if(!state||typeof state!=='object')return state;
  for(let from=Number.isInteger(state.version)?state.version:0;from<stateVersion;from++)state={...stateSteps[from](state),version:from+1};
  return state;
}
function readLedgerStorage(){
  try{
    const raw=localStorage.getItem(ledgerKey);
    const local=raw?JSON.parse(raw):{slots:JSON.parse(localStorage.getItem(legacyLedgerKey)||'{}')};
    return portableLedger&&portableLedger.savedAt>(local?.savedAt??0)?portableLedger:local;
  }catch{return portableLedger;}
}
try{
  const stored=upgradeState(readLedgerStorage());
  savedProgress=stored?.progress;
  library=window.lifeAlphaResources.readLibrary(stored?.library);
  if(typeof stored?.role?.title==='string'&&stored.role.title.trim())roleGoal={title:stored.role.title.trim().slice(0,60),field:typeof stored.role.field==='string'?stored.role.field:''};
  if(Array.isArray(stored?.goals))goals.push(...stored.goals.filter(validGoal));
  for(const name of Array.isArray(stored?.extraCategories)?stored.extraCategories:[]){
    if(typeof name==='string'&&name.trim()&&name.length<=40)appendCategory(name);
  }
  for(const group of groups){
    const name=stored?.groupNames?.[group.key];
    if(typeof name==='string'&&name.trim()&&name.length<=40){group.name=name;groupNames[group.key]=name;}
  }
  balanceWeights=window.lifeBalance.readWeights(stored?.balanceWeights);
  experiments=window.lifeExperiments.read(stored?.experiments);
  dayTemplates=window.lifeQuickLog.read(stored?.dayTemplates);
  reviews=window.lifeReview.read(stored?.reviews);
  outcomes=readOutcomes(stored?.outcomes);
  helping=stored?.helping??null;
  conflicts=(Array.isArray(stored?.conflicts)?stored.conflicts:[]).filter(c=>c&&typeof c==='object'&&['slots','focusEdits','energy','results','reviews','dayTypes'].includes(c.field)&&['string','number'].includes(typeof c.key));
  for(const [key,type] of Object.entries(stored?.dayTypes??{})){
    const day=Number(key);
    if(Number.isInteger(day)&&String(day)===key&&day>=minEntryDay&&day<=maxEntryDay&&Object.hasOwn(dayTypeNames,type))dayTypes[key]=type;
  }
  for(const [key,values] of Object.entries(stored?.energy??{})){
    const day=Number(key);
    if(Number.isInteger(day)&&String(day)===key&&day>=minEntryDay&&day<=maxEntryDay&&Array.isArray(values)&&values.length===2&&
      values.every(value=>value===null||(Number.isInteger(value)&&value>=1&&value<=5)))energy[key]=values;
  }
  routines=window.lifeRoutines.read(stored?.routines);
  routineDone=window.lifeRoutines.readDone(stored?.routineDone,minEntryDay,maxEntryDay);
  for(const [key,id] of Object.entries(stored?.eventKinds??{}))if(/^[a-z0-9]{2,16}$/.test(key)&&typeof id==='string'&&/^[\d.]{0,8}$/.test(id))eventKinds[key]=id;
  firstWeekDone=stored?.firstWeekDone===true;
  for(const [key,value] of Object.entries(stored?.results??{})){
    const day=Number(key);
    if(Number.isInteger(day)&&String(day)===key&&day>=minEntryDay&&day<=maxEntryDay&&Number.isInteger(value)&&value>=0&&value<=4)results[key]=value;
  }
  for(const [key,values] of Object.entries(stored?.timedFocus??{})){
    const day=Number(key);
    if(Number.isInteger(day)&&String(day)===key&&day>=minEntryDay&&day<=maxEntryDay&&Array.isArray(values)&&values.length===3&&
      values.every(value=>value===null||(Number.isFinite(value)&&value>=0&&value<=10)))timedFocus[key]=values;
  }
  for(const [key,values] of Object.entries(stored?.focusEdits??{})){
    const day=Number(key);
    if(Number.isInteger(day)&&String(day)===key&&day>=minEntryDay&&day<=maxEntryDay&&Array.isArray(values)&&values.length===3&&
      values.every(value=>value===null||Number.isFinite(value)))focusEdits[key]=values;
  }
  for(const [key,values] of Object.entries(stored?.importedExcelWeights??{})){
    const day=Number(key);
    if(Number.isInteger(day)&&String(day)===key&&day>=minEntryDay&&day<=maxEntryDay&&Array.isArray(values)&&values.length===3&&
      values.every(value=>value===null||Number.isFinite(value)))importedExcelWeights[day]=values;
  }
  const known=new Set(baseActivityCodes);
  if(Array.isArray(stored?.additions)){
    for(const a of stored.additions){
      if(!validActivity(a)||!validCatalogueCode(a.code)||known.has(a.code))continue;
      additions.push({code:a.code,name:a.name,screen:a.screen,points:a.points});known.add(a.code);
    }
  }
  for(const [code,details] of Object.entries(stored?.edits??{}))if(known.has(code)&&validActivity(details))catalogueEdits[code]=details;
  if(Array.isArray(stored?.deleted))for(const id of stored.deleted)if(known.has(id))deletedActivities.add(id);
  const movedCodes=new Set();
  for(const [id,code] of Object.entries(stored?.moves??{})){
    if(known.has(id)&&validCatalogueCode(code)&&!known.has(code)&&!movedCodes.has(code)){
      catalogueMoves[id]=code;movedCodes.add(code);
    }
  }
  for(const group of groups){
    const color=stored?.groupColours?.[group.key];
    if(typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color))groupColours[group.key]=color;
  }
  const count=dataset.activities.length+additions.length;
  for(const [day,slots] of Object.entries(stored?.slots??{})){
    const d=Number(day);
    if(Number.isInteger(d)&&String(d)===day&&d>=minEntryDay&&d<=maxEntryDay&&typeof slots==='string'&&slots.length===48&&
      [...slots].every(c=>c==='-'||(c.charCodeAt(0)>=65&&c.charCodeAt(0)<65+count)))savedSlots[day]=slots;
  }
}catch{/* Local storage may be unavailable for a file opened in a restricted browser. */}
function ledgerSnapshot(){
  return {version:stateVersion,slots:savedSlots,...(conflicts.length?{conflicts}:{}),balanceWeights,experiments,dayTemplates,reviews,outcomes,helping:window.lifeHelp.state,firstWeekDone,results,dayTypes,eventKinds,energy,routines,routineDone,focusEdits,timedFocus,importedExcelWeights,goals,role:roleGoal,library,progress:progress.settings,additions,edits:catalogueEdits,moves:catalogueMoves,groupColours,groupNames,extraCategories:groups.slice(4).map(group=>group.name),deleted:[...deletedActivities],savedAt:Date.now()};
}
let rankTimer=null;
function persistLedger(){
  clearTimeout(rankTimer);rankTimer=setTimeout(()=>progress.changed(),300);   // after the ratings are recalculated
  const text=JSON.stringify(ledgerSnapshot());
  try{localStorage.setItem(ledgerKey,text);}catch{}
  window.ledgerCloud.queue(()=>JSON.stringify(ledgerSnapshot()),text);
  return true;
}
rebuildCatalogue();
for(const goal of goals)if(goal.type==='activity')goal.activityId=countedId(goal.activityId);

let dailyRatings,performanceSpan=null;
let currentDays,first,last,complete,latest,completeDates,datedRecords,prefix;
function rebuildLedger(){
  const joined=[...joinedSlots].map(pair=>pair.map(slot=>slot.charCodeAt(0)-63));   // places in a row, which starts with the day and whether it is complete
  const records=new Map(dataset.days.map(row=>{
    if(joined.some(([from])=>row[from])){row=[...row];for(const [from,to] of joined){row[to]=(row[to]??0)+(row[from]??0);row[from]=0;}}
    return [row[0],row];
  }));
  for(const [key,slots] of Object.entries(savedSlots)){
    const day=Number(key);
    const counts=Array(activities.length).fill(0);
    for(const slot of countedSlots(slots))if(slot!=='-')counts[slot.charCodeAt(0)-65]++;
    const used=counts.reduce((sum,n)=>sum+n,0);
    if(used)records.set(day,[day,Number(used===48),...counts]);
    else records.delete(day);
  }
  currentDays=[...records.values()].sort((a,b)=>a[0]-b[0]);
  first=currentDays[0]?.[0]??dataset.days[0][0];
  last=currentDays.at(-1)?.[0]??dataset.days.at(-1)[0];
  complete=currentDays.filter(d=>d[1]);
  latest=complete.at(-1)?.[0]??last;
  completeDates=complete.map(d=>d[0]);
  datedRecords=new Map(currentDays.map(d=>[d[0],d[1]]));
  prefix=[Array(activities.length).fill(0)];
  for(const day of complete)prefix.push(prefix.at(-1).map((v,i)=>v+(day[i+2]??0)));
  buildRatings();
}
rebuildLedger();

function indexAt(d){
  let lo=0,hi=completeDates.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(completeDates[mid]<d)lo=mid+1;
    else hi=mid;
  }
  return lo;
}
function aggregate(start,end){
  const lo=indexAt(start),hi=indexAt(end+1);
  const hours=prefix[hi].map((sum,i)=>(sum-prefix[lo][i])/2);
  return {days:hi-lo,hours,value:key=>metricIndices.get(key).reduce((sum,i)=>sum+hours[i],0)};
}
function element(tag,text,classes){
  const e=document.createElement(tag);
  if(text!==undefined)e.textContent=text;
  if(classes)e.className=classes;
  return e;
}
function button(text,classes,handler){
  const b=element('button',text,classes);
  b.type='button';b.addEventListener('click',handler);return b;
}
function dot(color){
  const e=element('span',undefined,'dot');
  e.style.setProperty('--pc',color);e.setAttribute('aria-hidden','true');return e;
}
let chartState=null;
const enabled=new Set(groups.map(g=>g.key));
let expandedTrendGroup=null;
function headingRow(table,columns){
  const head=table.createTHead(),tr=head.insertRow();
  for(const [i,title] of columns.entries()){
    const th=element('th',title,i?'num':'');
    th.scope='col';tr.append(th);
  }
  return tr;
}
})
