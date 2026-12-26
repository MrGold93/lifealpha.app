// Excel and Google Sheets: export, import and the review before it.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const xlsxNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRel='http://schemas.openxmlformats.org/package/2006/relationships';
const xmlPrefix='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function excelEscape(value){
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
}
function columnLetter(index){
  let label='';
  for(let n=index+1;n;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label;
  return label;
}
function excelSheet(rows,columns,styles){
  const letters=rows[0].map((_,i)=>columnLetter(i));
  const region='A1:'+letters.at(-1)+rows.length;
  const freeze='<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="B2" sqref="B2"/></sheetView></sheetViews>';
  const cols=columns.map(([min,max,width])=>'<col min="'+min+'" max="'+max+'" width="'+width+'" customWidth="1"/>').join('');
  const sheetRows=rows.map((row,i)=>{
    const r=i+1;
    const cells=row.map((value,j)=>{
      if(value===null||value===undefined||value==='')return '';
      const style=i===0?1:styles[j]??0;
      const open='<c r="'+letters[j]+r+'"'+(style?' s="'+style+'"':'');
      if(typeof value==='number')return open+'><v>'+value+'</v></c>';
      return open+' t="inlineStr"><is><t xml:space="preserve">'+excelEscape(value)+'</t></is></c>';
    }).join('');
    return '<row r="'+r+'">'+cells+'</row>';
  }).join('');
  return '<worksheet xmlns="'+xlsxNS+'"><dimension ref="'+region+'"/>'+freeze+'<cols>'+cols+'</cols><sheetData>'+sheetRows+'</sheetData><autoFilter ref="'+region+'"/></worksheet>';
}
const zipTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n>>>0;
});
function excelZip(files){
  const encoder=new TextEncoder(),local=[],central=[];
  let offset=0,centralLength=0;
  for(const [path,markup] of Object.entries(files)){
    const name=encoder.encode(path),data=encoder.encode(xmlPrefix+markup);
    let sum=0xffffffff;
    for(const b of data)sum=(sum>>>8)^zipTable[(sum^b)&255];
    const crc=(sum^0xffffffff)>>>0;
    const header=new Uint8Array(30),h=new DataView(header.buffer);
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(12,33,true);h.setUint32(14,crc,true);
    h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,name.length,true);
    local.push(header,name,data);
    const entry=new Uint8Array(46),c=new DataView(entry.buffer);
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(14,33,true);
    c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);
    c.setUint16(28,name.length,true);c.setUint32(42,offset,true);
    central.push(entry,name);centralLength+=entry.length+name.length;offset+=header.length+name.length+data.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length/2,true);e.setUint16(10,central.length/2,true);
  e.setUint32(12,centralLength,true);e.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function exportWorkbook(){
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
  const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return excelZip({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+types+'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="'+types+'styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+types+'worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="'+types+'worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+officeRel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="'+xlsxNS+'" xmlns:r="'+officeRel+'"><sheets><sheet name="Daily log" sheetId="1" r:id="rId1"/><sheet name="Activity catalogue" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+officeRel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+officeRel+'/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="'+officeRel+'/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml':'<styleSheet xmlns="'+xlsxNS+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF215C46"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml':excelSheet(log,[[1,1,14],[2,5,14],[6,53,9]],{0:2,2:3}),
    'xl/worksheets/sheet2.xml':excelSheet(catalogue,[[1,1,12],[2,2,33],[3,6,17],[7,7,23]],{})
  });
}
$('exportExcel').addEventListener('click',()=>{
  const status=$('exportStatus');
  try{
    const url=URL.createObjectURL(exportWorkbook()),link=element('a');
    link.href=url;link.download='LifeAlpha '+iso(localToday())+'.xlsx';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    status.textContent='Excel export is ready.';
  }catch{
    status.textContent='The Excel export could not be created. Try again.';
  }
});



function excelEntries(buffer){
  const view=new DataView(buffer);
  const bytes=new Uint8Array(buffer);
  let eocd=bytes.length-22;
  const min=Math.max(0,bytes.length-65557);
  while(eocd>=min&&view.getUint32(eocd,true)!==0x06054b50)eocd--;
  if(eocd<min)throw new Error('Choose a valid .xlsx workbook.');
  const count=view.getUint16(eocd+10,true),entries=new Map(),decode=new TextDecoder();
  let at=view.getUint32(eocd+16,true);
  for(let i=0;i<count;i++){
    if(at+46>eocd||view.getUint32(at,true)!==0x02014b50)throw new Error('The workbook directory could not be read.');
    const length=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true);
    const path=decode.decode(bytes.subarray(at+46,at+46+length));
    entries.set(path,{method:view.getUint16(at+10,true),size:view.getUint32(at+20,true),expanded:view.getUint32(at+24,true),offset:view.getUint32(at+42,true),flags:view.getUint16(at+8,true)});
    at+=46+length+extra+comment;
  }
  return async path=>{
    const item=entries.get(path);
    if(!item||item.flags&1||item.expanded>32*1024*1024||item.offset+30>bytes.length)throw new Error('A required workbook sheet could not be read.');
    if(view.getUint32(item.offset,true)!==0x04034b50)throw new Error('The workbook is damaged.');
    const start=item.offset+30+view.getUint16(item.offset+26,true)+view.getUint16(item.offset+28,true);
    if(start+item.size>bytes.length)throw new Error('The workbook is incomplete.');
    let content=bytes.subarray(start,start+item.size);
    if(item.method===8&&typeof DecompressionStream==='function'){
      const reader=new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let total=0;
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        total+=value.length;
        if(total>item.expanded){await reader.cancel();throw new Error('The workbook contains an invalid compressed sheet.');}
        chunks.push(value);
      }
      content=new Uint8Array(await new Blob(chunks).arrayBuffer());
    }else if(item.method!==0)throw new Error('This browser cannot unpack this workbook.');
    if(content.length!==item.expanded)throw new Error('A workbook sheet is incomplete.');
    return decode.decode(content);
  };
}
async function readImportWorkbook(buffer){
  const read=excelEntries(buffer);
  const parse=markup=>{
    const doc=new DOMParser().parseFromString(markup,'application/xml');
    if(doc.getElementsByTagNameNS('*','parsererror').length)throw new Error('A workbook sheet has invalid Excel data.');
    return doc;
  };
  const nodes=(root,name)=>[...root.getElementsByTagNameNS('*',name)];
  const workbook=parse(await read('xl/workbook.xml')),rels=parse(await read('xl/_rels/workbook.xml.rels'));
  const links=nodes(rels,'Relationship');
  const target=rel=>new URL(rel.getAttribute('Target'),'https://workbook.invalid/xl/workbook.xml').pathname.slice(1);
  const sharedLink=links.find(r=>r.getAttribute('Type')?.endsWith('/sharedStrings'));
  const readText=cell=>nodes(cell,'t').map(t=>t.textContent).join('');
  const shared=sharedLink?nodes(parse(await read(target(sharedLink))),'si').map(readText):[];
  async function sheet(name,optional=false){
    const definition=nodes(workbook,'sheet').find(n=>n.getAttribute('name')?.toLowerCase()===name.toLowerCase());
    if(!definition&&optional)return [];
    const rel=links.find(n=>n.getAttribute('Id')===definition?.getAttributeNS(officeRel,'id'));
    if(!rel)throw new Error('The workbook needs a '+name+' sheet.');
    const doc=parse(await read(target(rel)));
    return nodes(doc,'row').map(row=>{
      const values=[];
      for(const cell of nodes(row,'c')){
        const letters=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
        if(!letters)continue;
        let column=0;
        for(const letter of letters)column=column*26+letter.charCodeAt(0)-64;
        if(column>100)continue;
        const type=cell.getAttribute('t'),value=nodes(cell,'v')[0]?.textContent;
        values[column-1]=type==='inlineStr'?readText(cell):type==='s'?shared[Number(value)]:
          value!==undefined&&(!type||type==='n')?Number(value):value;
      }
      return values;
    });
  }
  const dateOffset=['1','true'].includes(nodes(workbook,'workbookPr')[0]?.getAttribute('date1904'))?1462:0;
  const original=await sheet('Data',true);
  if(original.length)return originalDataImport(original.map(row=>row.slice(1,65)),dateOffset);
  return {dailyLog:await sheet('Daily log'),activityCatalogue:await sheet('Activity catalogue',true),dateOffset};
}
function importDate(value,offset){
  if(typeof value==='number')return Math.floor(value)+offset-25569;
  const v=String(value??'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(v)){
    const d=parse(v);
    if(Number.isFinite(d)&&iso(d)===v)return d;
  }
  return null;
}
function importCode(value){
  return typeof value==='number'&&Number.isFinite(value)?value.toFixed(2):String(value??'').trim();
}
const originalActivityIds=[
  '1.01','2.01','3.01','1.02','4.01','1.03','2.02','1.04','2.03',
  '1.05','2.04','2.05','4.02','1.06','4.03','4.04','2.06','2.07'
];
function importSheetNumber(cell){
  const value=String(cell??'').trim();
  if(!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(value))return null;
  const number=Number(value.replace(',','.'));
  return Number.isFinite(number)?number:null;
}
function importSheetPercentage(cell){
  const text=String(cell??'').trim();
  if(!text.endsWith('%'))return importSheetNumber(cell);
  const value=importSheetNumber(text.slice(0,-1));
  return value===null?null:value/100;
}
function originalDataImport(source,dateOffset=0){
  const header=source.findIndex(row=>/^(datum|date)$/i.test(String(row[0]??'').trim()));
  if(header<0)throw new Error('The Data tab needs a Datum or Date header in column B.');
  const latestRows=new Map(),excelWeights=new Map();
  for(const row of source.slice(header+1)){
    const day=importDate(row[0],dateOffset);
    if(!Number.isInteger(day)||day<minEntryDay||day>maxEntryDay)continue;
    const slots=row.slice(1,49);
    // Column B is index 0, so BD, BE and BF are indices 54–56.
    const discipline=Array.from({length:3},(_,i)=>cleanFocusValue(importSheetNumber(row[54+i])));
    // BK, BL and BM are indices 61–63 within the range beginning at B.
    const weights=Array.from({length:3},(_,i)=>importSheetPercentage(row[61+i]));
    if(weights.some(value=>value!==null)){
      const prior=excelWeights.get(day);
      excelWeights.set(day,weights.map((value,i)=>value??prior?.[i]??null));
    }
    if(slots.some(value=>String(value??'').trim()!=='')||discipline.some(value=>value!==null))
      latestRows.set(day,{slots,discipline});
  }
  const currentCodes=new Map(activities.map(activity=>[activity.id,activity.code]));
  const recent=[...latestRows].sort(([a],[b])=>b-a).slice(0,$('sheetsAllHistory').checked?Infinity:30).reverse();
  const rows=recent.map(([day,{slots}])=>[iso(day),...slots.map(value=>{
    const code=String(value??'').trim();
    if(!code)return '';
    const id=/^\d+(?:\.0+)?$/.test(code)?originalActivityIds[Number(code)]:undefined;
    return currentCodes.get(id)??'unrecognized:'+code;
  })]);
  return {dailyLog:[['Date',...Array.from({length:48},(_,i)=>clock(i))],...rows],discipline:new Map(recent.map(([day,{discipline}])=>[day,discipline])),excelWeights,originalDataDays:rows.length};
}
function planLedgerImport(data,replaceBrowserEntries=false){
  const {dailyLog,activityCatalogue=[],dateOffset=0}=data;
  if(!Array.isArray(dailyLog)||!Array.isArray(dailyLog[0]))throw new Error('The Daily log needs a header row.');
  const headers=dailyLog[0],dateColumn=headers.findIndex(x=>String(x).trim().toLowerCase()==='date');
  const slotColumns=Array.from({length:48},(_,i)=>headers.findIndex(x=>typeof x==='number'?Math.abs(x-i/48)<1e-8:new RegExp('^'+clock(i).replace(/^0(?=\d:)/,'0?')+'(?::00)?$').test(String(x??'').trim())));
  if(dateColumn<0||slotColumns.some(i=>i<0))throw new Error('Use the LifeAlpha export headers: Date and all 48 half-hour columns.');
  const catalog=new Map();
  if(Array.isArray(activityCatalogue)&&Array.isArray(activityCatalogue[0])){
    const h=activityCatalogue[0].map(x=>String(x).toLowerCase());
    const code=h.indexOf('code'),name=h.indexOf('activity'),screen=h.indexOf('screen use'),points=h.indexOf('points per 30 minutes');
    if(code>=0&&name>=0)for(const row of activityCatalogue.slice(1)){
      const key=importCode(row[code]),label=String(row[name]??'').trim();
      if(key&&label)catalog.set(key,{name:label,screen:row[screen],points:row[points]});
    }
  }
  const created=[],available=activities.map((a,i)=>({name:a.name,code:a.code,id:a.id,i}));
  const indexByCode=new Map();
  function findIndex(code){
    if(indexByCode.has(code))return indexByCode.get(code);
    const details=catalog.get(code),name=details?.name.toLowerCase();
    const matches=name?available.filter(a=>a.name.toLowerCase()===name):[];
    let activity=available.find(a=>a.code===code&&(!name||a.name.toLowerCase()===name))??(matches.length===1?matches[0]:null);
    if(!activity&&details&&validCatalogueCode(code)){
      const taken=new Set(available.flatMap(a=>[a.id,a.code]));
      let key=code;
      if(taken.has(key))key=Array.from({length:99},(_,i)=>code.split('.')[0]+'.'+String(i+1).padStart(2,'0')).find(c=>!taken.has(c));
      const entry={code:key,name:details.name,screen:screens.some(s=>s.name===details.screen)?details.screen:'Unknown',points:0};
      if(key&&validActivity(entry)){
        activity={id:key,code:key,name:entry.name,i:available.length};
        available.push(activity);created.push(entry);
      }
    }
    const result=activity?.i??-1;indexByCode.set(code,result);return result;
  }
  const changes=new Map(),used=new Set(),review=new Map();
  let added=0,replaced=0,conflicts=0,unknown=0,invalid=0;
  for(const row of dailyLog.slice(1)){
    if(!Array.isArray(row)||!row.some(value=>value!==null&&value!==undefined&&value!==''))continue;
    const day=importDate(row[dateColumn],dateOffset);
    if(!Number.isInteger(day)||day<minEntryDay||day>maxEntryDay){invalid++;continue;}
    const details=review.get(day)??{before:daySlots(day),slots:new Map()};
    review.set(day,details);
    const current=changes.get(day)??[...details.before];
    let dirty=false;
    for(const [i,column] of slotColumns.entries()){
      const code=importCode(row[column]);
      if(!code)continue;
      const activity=findIndex(code);
      const incoming=details.slots.get(i)??new Map();
      incoming.set(code,activity<0?'Unrecognized':available[activity].name);
      details.slots.set(i,incoming);
      if(activity<0){unknown++;continue;}
      const slot=countedSlots(String.fromCharCode(65+activity));
      if(current[i]===slot)continue;
      if(current[i]==='-')added++;
      else if(replaceBrowserEntries && details.before[i]!== countedSlots(dataset.slots[day]?.[i]??'-') && current[i]===details.before[i])replaced++;
      else{incoming.set(code,available[activity].name+' (conflict)');conflicts++;continue;}
      current[i]=slot;used.add(activity);dirty=true;
    }
    if(dirty)changes.set(day,current);
  }
  const remap=new Map(),newActivities=[];
  for(const [i,a] of created.entries()){
    if(!used.has(activities.length+i))continue;
    remap.set(activities.length+i,activities.length+newActivities.length);
    newActivities.push(a);
  }
  for(const [day,slots] of changes)changes.set(day,slots.map(slot=>{
    const index=slot.charCodeAt(0)-65;
    return remap.has(index)?String.fromCharCode(65+remap.get(index)):slot;
  }).join(''));
  const disciplineChanges=new Map();
  for(const [day,incoming] of data.discipline instanceof Map?data.discipline:[]){
    if(incoming.every(value=>value===null))continue;
    const base=focusBase[day]??[null,null,null];
    const before=(focusEdits[day]??base).map(cleanFocusValue);
    const after=before.map((value,i)=>incoming[i]!==null &&
      (value===null||(replaceBrowserEntries&&value!==cleanFocusValue(base[i])))?incoming[i]:value);
    review.get(day).discipline={before,incoming,after};
    if(after.some((value,i)=>value!==before[i]))disciplineChanges.set(day,after);
  }
  const weightChanges=new Map();
  for(const [day,incoming] of data.excelWeights instanceof Map?data.excelWeights:[]){
    const before=importedExcelWeights[day]??[null,null,null];
    const after=incoming.map((value,i)=>value??before[i]);
    const details=review.get(day);
    if(details)details.excelWeights=after;
    if(after.some((value,i)=>value!==before[i]))weightChanges.set(day,after);
  }
  return {changes,disciplineChanges,weightChanges,newActivities,added,replaced,conflicts,unknown,invalid,review};
}
function importDayRating(slots,catalogue){
  let logged=0,points=0;
  for(const slot of slots){
    if(slot==='-')continue;
    logged++;
    points+=originalRatingPoints(catalogue[slot.charCodeAt(0)-65]);
  }
  return {logged,points,rating:logged?ratingText(100+100*points/logged)+(logged<48?' (provisional)':''):'Pending'};
}
function renderImportDays(plan){
  const root=$('importReviewDays');
  root.replaceChildren();
  const catalogue=[...activities,...plan.newActivities];
  for(const [day,{before,slots,discipline,excelWeights}] of [...plan.review].sort(([a],[b])=>b-a)){
    const after=plan.changes.get(day)??before;
    const additions=[...after].filter((slot,i)=>slot!==before[i]&&before[i]==='-').length;
    const replacements=[...after].filter((slot,i)=>slot!==before[i]&&before[i]!=='-').length;
    const current=importDayRating(after,catalogue);
    const details=element('details',undefined,'import-day');
    const summary=element('summary',fmt(day)+' · '+current.logged+'/48 slots after merge · '+additions+' to add'+(replacements?' · '+replacements+' to replace':''));
    const excelPoints=(current.points>0?'+':'')+decimal.format(current.points);
    summary.append(element('span','Daily rating '+current.rating+' · Excel weight total '+excelPoints+' points','small import-day-info'));
    if(discipline){
      const show=value=>value===null?'blank':focusNumber.format(value);
      // Focus is calculated from the time log, so an imported value is not shown.
      const values=[['J.R.',0],['N.R.',2]].map(([label,i])=>{
        const {before,incoming,after}=discipline;
        const change=before[i]!==after[i]?' ('+show(before[i])+' → '+show(after[i])+')':
          incoming[i]!==null&&incoming[i]!==after[i]?' (kept; source '+show(incoming[i])+')':'';
        return label+(before[i]!==after[i]?change:' '+show(after[i])+change);
      });
      summary.append(element('span','Discipline after merge · '+values.join(' · '),'small import-day-info'));
    }
    if(excelWeights)summary.append(element('span','Imported Excel weights · '+
      excelWeightNames.map((name,i)=>name+' '+(excelWeights[i]===null?'—':percentShare(excelWeights[i]))).join(' · '),'small import-day-info'));
    details.append(summary);
    details.addEventListener('toggle',()=>{
      if(!details.open||details.querySelector('table'))return;
      const wrap=element('div',undefined,'import-slots'),table=element('table'),head=table.createTHead().insertRow();
      table.setAttribute('aria-label','Slot preview for '+fmt(day));
      for(const heading of ['Time','Before merge','From import','After merge','Excel weight','Result']){
        const th=element('th',heading);th.scope='col';head.append(th);
      }
      const body=table.createTBody();
      for(const [i,slot] of [...after].entries()){
        const activity=catalogue[slot.charCodeAt(0)-65],incoming=slots.get(i);
        const proposed=incoming?[...incoming].map(([code,name])=>name+' ['+code.replace(/^unrecognized:/,'')+']').join(', '):'-';
        const existing=catalogue[before[i].charCodeAt(0)-65];
        const result=slot!==before[i]?(existing?'Replace':'Add'):incoming?(activity?'Keep existing':'Skip'):'-';
        const weight=activity?originalRatingPoints(activity):null;
        const row=body.insertRow();
        for(const value of [clock(i),existing?.name??'Empty',proposed,activity?.name??'Empty',weight===null?'-':(weight>0?'+':'')+weight,result])
          row.insertCell().textContent=value;
      }
      wrap.append(table);details.append(wrap);
    });
    root.append(details);
  }
}
let pendingImport=null,pendingImportSource=null,pendingSheetsMerge=false;
function previewImport(data,sheetsMerge){
  pendingImport=planLedgerImport(data,sheetsMerge);pendingImportSource=data;pendingSheetsMerge=sheetsMerge;
  const p=pendingImport;
  $('connectionPreview').textContent=(data.originalDataDays===undefined?'':'Original Data tab · '+data.originalDataDays+' recent days checked. ')+p.added+' empty slots to fill'+(sheetsMerge?' · '+p.replaced+' browser entries to replace':'')+' across '+p.changes.size+' days · '+p.newActivities.length+' new activities · '+p.conflicts+' conflicting slots kept as-is · '+p.unknown+' unrecognized slots skipped · '+p.invalid+' invalid dates skipped.'+(data.discipline?' Discipline updates across '+p.disciplineChanges.size+' days.':'')+(data.excelWeights?' Excel weight updates across '+p.weightChanges.size+' dates.':'');
  renderImportDays(p);
  $('applyConnectionImport').disabled=!(p.changes.size||p.disciplineChanges.size||p.weightChanges.size);
}
async function stageImport(work,sheetsMerge=false){
  $('importMergeRule').textContent=sheetsMerge?'Google Sheets fills empty time slots and discipline fields and replaces conflicting browser entries. Workbook history is kept.':'Only empty time slots and discipline fields are filled.';
  $('connectionPreview').textContent='Reading data…';
  $('importReviewDays').replaceChildren();
  $('applyConnectionImport').disabled=true;pendingImport=null;
  $('excelImport').disabled=true;$('sheetsImport').disabled=true;$('jsonImport').disabled=true;
  try{previewImport(await work(),sheetsMerge);}catch(error){$('connectionPreview').textContent=error.message||'The import could not be read.';}
  finally{$('excelImport').disabled=false;$('sheetsImport').disabled=false;$('jsonImport').disabled=false;}
}
$('excelImport').addEventListener('change',()=>{
  const file=$('excelImport').files[0];
  if(!file)return;
  stageImport(async()=>{
    if(file.size>35*1024*1024)throw new Error('Choose a workbook smaller than 35 MB.');
    return readImportWorkbook(await file.arrayBuffer());
  });
  $('excelImport').value='';
});
function sheetsId(input){
  if(/^[\w-]{15,}$/.test(input))return input;
  const url=new URL(input);
  const match=url.hostname==='docs.google.com'&&url.protocol==='https:'&&url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)(?:\/|$)/);
  if(!match)throw new Error('Enter a Google Sheets link or spreadsheet ID.');
  return match[1];
}
function sharedSheetRows(table){
  const cellValue=cell=>{
    const value=cell?.v;
    if(Array.isArray(value))return ((value[0]??0)*60+(value[1]??0))/1440;
    const date=typeof value==='string'&&value.match(/^Date\((\d+),(\d+),(\d+)(?:,.*)?\)$/);
    if(date)return iso(Date.UTC(Number(date[1]),Number(date[2]),Number(date[3]))/dayMS);
    return value??'';
  };
  const headers=(table.cols??[]).map(column=>{
    const label=(column.label??'').trim();
    const time=label.match(/^(\d{1,2}):(\d{2})(?::00)?\s*(AM|PM)$/i);
    if(!time)return label;
    return String(Number(time[1])%12+(time[3].toUpperCase()==='PM'?12:0)).padStart(2,'0')+':'+time[2];
  });
  return [headers,...(table.rows??[]).map(row=>(row.c??[]).map(cellValue))];
}
let sharedSheetRequest=0;
const sheetsDataRange='B3:BM';
function sharedDataUrl(id){
  const url=new URL('https://docs.google.com/spreadsheets/d/'+encodeURIComponent(id)+'/gviz/tq');
  url.search=new URLSearchParams({sheet:'Data',range:sheetsDataRange,headers:'1',tqx:'out:json'});
  return url;
}
function sharedDataRows(response){
  if(response?.status==='error'||!response?.table){
    if(response?.errors?.some(error=>error.reason==='access_denied'))
      throw new Error('Google Sheets denied access. Set Share to Anyone with the link as Viewer and try again.');
    throw new Error('Google Sheets could not read Data. Check that the tab is named Data and uses the original time-log layout.');
  }
  return sharedSheetRows(response.table);
}
async function readSharedData(id){
  const url=sharedDataUrl(id);
  let payload;
  try{
    const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(8000)});
    if(response.ok){
      const source=await response.text();
      const match=source.match(/^\s*(?:\/\*O_o\*\/\s*)?google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
      if(match)payload=JSON.parse(match[1]);
    }
  }catch{ /* The local file can also use Google's callback transport. */ }
  return payload?sharedDataRows(payload):readSharedDataCallback(url);
}
function readSharedDataCallback(url){
  return new Promise((resolve,reject)=>{
    const handler='timeLedgerSheetResponse'+(++sharedSheetRequest);
    url.searchParams.set('tqx','out:json;responseHandler:'+handler);
    const script=document.createElement('script');
    let timer;
    const finish=(error,rows)=>{
      clearTimeout(timer);
      script.remove();
      delete window[handler];
      if(error)reject(error);else resolve(rows);
    };
    const unavailable=()=>finish(new Error('Could not load Data from Google Sheets. Check the share link and set General access to Anyone with the link as Viewer.'));
    window[handler]=response=>{
      try{finish(null,sharedDataRows(response));}
      catch(error){finish(error);}
    };
    script.src=url.href;
    script.referrerPolicy='no-referrer';
    script.onerror=unavailable;
    timer=setTimeout(unavailable,15000);
    document.head.append(script);
  });
}
$('sheetsImport').addEventListener('click',()=>stageImport(async()=>{
  const link=$('sheetsLink').value.trim(),key=$('sheetsKey').value.trim(),token=$('sheetsToken').value.trim();
  $('sheetsKey').value='';$('sheetsToken').value='';
  let id;
  try{id=sheetsId(link);}catch{throw new Error('Enter a Google Sheets link or spreadsheet ID.');}
  if(!key&&!token)return originalDataImport(await readSharedData(id));
  const readApiSheet=async range=>{
    const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'/values/'+encodeURIComponent(range));
    url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
    url.searchParams.set('dateTimeRenderOption','SERIAL_NUMBER');
    if(key&&!token)url.searchParams.set('key',key);
    let response;
    try{response=await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{},credentials:'omit',redirect:'error'});}
    catch{throw new Error('Could not reach Google Sheets from this browser. Check your connection or import an Excel copy.');}
    if(!response.ok){
      if(response.status===400)return null;
      throw new Error('Google Sheets returned '+response.status+'. Check access and credentials.');
    }
    return (await response.json()).values??[];
  };
  const original=await readApiSheet("'Data'!"+sheetsDataRange);
  if(!original)throw new Error('Google Sheets could not read Data. Check that the tab is named Data and uses the original time-log layout.');
  return originalDataImport(original);
},true));
$('jsonImport').addEventListener('click',()=>stageImport(async()=>{
  let url;
  try{url=new URL($('jsonSource').value.trim());}catch{throw new Error('Enter an HTTPS endpoint URL.');}
  if(url.protocol!=='https:'||url.username||url.password)throw new Error('Use an HTTPS endpoint URL without embedded credentials.');
  let response;
  try{response=await fetch(url,{credentials:'omit',redirect:'error',headers:{Accept:'application/json'}});}
  catch{throw new Error('The endpoint could not be reached. Check the URL and whether it permits browser requests.');}
  if(!response.ok)throw new Error('The endpoint returned '+response.status+'.');
  return response.json();
}));
$('applyConnectionImport').addEventListener('click',()=>{
  if(!pendingImport||!(pendingImport.changes.size||pendingImport.disciplineChanges.size||pendingImport.weightChanges.size))return;
  const p=planLedgerImport(pendingImportSource,pendingSheetsMerge);
  const rowsChanged=[...p.review].some(([day,{before,discipline}])=>{
    const previous=pendingImport.review.get(day);
    return before!==previous?.before||p.changes.get(day)!==pendingImport.changes.get(day)||
      discipline?.before.some((value,i)=>value!==previous?.discipline?.before[i]);
  });
  const weightsChanged=p.weightChanges.size!==pendingImport.weightChanges.size||[...p.weightChanges].some(([day,values])=>
    values.some((value,i)=>value!==pendingImport.weightChanges.get(day)?.[i]));
  if(!(p.changes.size||p.disciplineChanges.size||p.weightChanges.size)||rowsChanged||weightsChanged){
    previewImport(pendingImportSource,pendingSheetsMerge);
    $('connectionPreview').textContent='The time log changed. '+$('connectionPreview').textContent;
    return;
  }
  const completedBefore=complete.length;
  additions.push(...p.newActivities);
  for(const [day,slots] of p.changes)savedSlots[day]=slots;
  for(const [day,values] of p.disciplineChanges)focusEdits[day]=values;
  for(const [day,values] of p.weightChanges)importedExcelWeights[day]=values;
  if(p.disciplineChanges.has(entryDay))focusFormDay=null;
  const saved=persistLedger();
  rebuildCatalogue();rebuildLedger();updateDateControls();renderEntry();render();
  $('connectionPreview').textContent='Filled '+p.added+' slots'+(p.replaced?' and replaced '+p.replaced+' browser entries':'')+' across '+p.changes.size+' days. Fully logged days: '+integers.format(completedBefore)+' to '+integers.format(complete.length)+'.'+(p.disciplineChanges.size?' Updated discipline for '+p.disciplineChanges.size+' days.':'')+(p.weightChanges.size?' Updated Excel weights for '+p.weightChanges.size+' dates.':'')+(saved?'':'');
  pendingImport=null;pendingImportSource=null;$('applyConnectionImport').disabled=true;
  $('importReviewDays').replaceChildren();
});
})
