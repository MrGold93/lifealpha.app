// Reading and writing Excel files. app-import.js fetches this file the first time one is exported or imported.
window.lifeExcel=(()=>{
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
function write(log,catalogue){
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
async function read(buffer){
  const entry=excelEntries(buffer);
  const parse=markup=>{
    const doc=new DOMParser().parseFromString(markup,'application/xml');
    if(doc.getElementsByTagNameNS('*','parsererror').length)throw new Error('A workbook sheet has invalid Excel data.');
    return doc;
  };
  const nodes=(root,name)=>[...root.getElementsByTagNameNS('*',name)];
  const workbook=parse(await entry('xl/workbook.xml')),rels=parse(await entry('xl/_rels/workbook.xml.rels'));
  const links=nodes(rels,'Relationship');
  const target=rel=>new URL(rel.getAttribute('Target'),'https://workbook.invalid/xl/workbook.xml').pathname.slice(1);
  const sharedLink=links.find(r=>r.getAttribute('Type')?.endsWith('/sharedStrings'));
  const readText=cell=>nodes(cell,'t').map(t=>t.textContent).join('');
  const shared=sharedLink?nodes(parse(await entry(target(sharedLink))),'si').map(readText):[];
  async function sheet(name,optional=false){
    const definition=nodes(workbook,'sheet').find(n=>n.getAttribute('name')?.toLowerCase()===name.toLowerCase());
    if(!definition&&optional)return [];
    const rel=links.find(n=>n.getAttribute('Id')===definition?.getAttributeNS(officeRel,'id'));
    if(!rel)throw new Error('The workbook needs a '+name+' sheet.');
    const doc=parse(await entry(target(rel)));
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
  if(original.length)return {original,dateOffset};
  return {dailyLog:await sheet('Daily log'),activityCatalogue:await sheet('Activity catalogue',true),dateOffset};
}
return {write,read};
})();
