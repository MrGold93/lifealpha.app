// Excel export, and the page that imports (import-page.js), which is fetched when it is opened.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const excelFile=async()=>{if(!window.lifeExcel)await loadScript('excel-file.js');return window.lifeExcel;};
async function exportWorkbook(){
  const {write}=await excelFile();
  const five=['Date','Logged hours','Daily rating','Rank','Status'];
  const log=[five.concat(Array.from({length:48},(_,i)=>clock(i)))];
  for(const r of dailyRatings.values()){
    const assignments=[...daySlots(r.day)].map(c=>activities[c.charCodeAt(0)-65]?.code??'');
    log.push([r.day+25569,r.logged/2,r.score===null?null:r.score/100,r.rank??null,r.rank?'Complete':'Partial',...assignments]);
  }
  const catalogue=[['Code','Activity','Category','Screen use','Activity colour','Status','Points per 30 minutes']];
  for(const a of activities.filter(a=>!a.joined).sort((a,b)=>a.code.localeCompare(b.code))){
    catalogue.push([a.code,a.name,a.group.name,a.screen.key==='unknown'?'':a.screen.name,a.color,a.deleted?'Deleted':'Active',a.points]);
  }
  return write(log,catalogue);
}
$('exportExcel').addEventListener('click',async()=>{
  const status=$('exportStatus');
  try{
    const url=URL.createObjectURL(await exportWorkbook()),link=element('a');
    link.href=url;link.download='LifeAlpha '+iso(localToday())+'.xlsx';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    status.textContent='Excel export is ready.';
  }catch{
    status.textContent='The Excel export could not be created. Try again.';
  }
});
let importLoading=null;
function openConnections(){
  importLoading??=loadScript('import-page.js').then(()=>window.importPage({excelFile,clock,daySlots,activities,$,element,iso,parse,minEntryDay,maxEntryDay,cleanFocusValue,validCatalogueCode,screens,validActivity,countedSlots,dataset,focusBase,focusEdits,importedExcelWeights,originalRatingPoints,ratingText,fmt,decimal,focusNumber,excelWeightNames,percentShare,dayMS,additions,savedSlots,persistLedger,rebuildCatalogue,rebuildLedger,updateDateControls,renderEntry,render,integers,
    get complete(){return complete;},
    get entryDay(){return entryDay;},
    get focusFormDay(){return focusFormDay;},set focusFormDay(value){focusFormDay=value;}})).catch(()=>{importLoading=null;$('connectionPreview').textContent='Imports need a connection. Open this page again when you are online.';});
}
})
