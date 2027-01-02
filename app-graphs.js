// The Dashboard graph of ratings over the years, and the graph of hours per category.
// One of the parts that app.html joins into one program, in the order of its script tags. They share their names.
(window.appParts ??= []).push(function () {
const percentageFormatter=new Intl.NumberFormat('en-GB',{style:'percent',minimumFractionDigits:1,maximumFractionDigits:1});
const percentShare=value=>percentageFormatter.format(value);
// Every year with days has its line, counted back from the newest. After the tenth the colours start again, with other dashes.
const ratingTrendColors=['#1b654d','#aa5727','#6858a4','#28658e','#9c4774','#7a6a12','#b03a3a','#4b7f1f','#1f7f86','#6b5648'];
const ratingTrendDashes=[[5,3],[2,3],[7,3],[2,4],[9,3,2,3],[4,4],[1,3]];
const ratingYearsShown=new Set([0,1]);   // the others wait on their buttons
let ratingAxisMin=0,ratingAxisMax=120;
function setRatingScale(min,max){
  ratingAxisMin=min;ratingAxisMax=max;
  $('ratingTrendHint').hidden=true;drawRatingTrend();
}
function fitRatingScale(){
  const values=ratingTrendSeries.filter(series=>ratingYearsShown.has(series.offset)).flatMap(series=>series.values.filter(Number.isFinite));
  if(!values.length){setRatingScale(0,120);return;}
  const min=Math.max(0,Math.floor(Math.min(...values)/5)*5-5);
  const max=Math.min(200,Math.ceil(Math.max(...values)/5)*5+5);
  setRatingScale(min,max);
}
let ratingTrendState=null,ratingTrendSeries=[],ratingTrendDays=[];
function rollingRating(day,window=7,select){return calculate.rolling(dailyRatings,day,window,select);}
function ratingWindow(end){
  const year=date(end).getUTCFullYear();
  const start=Date.UTC(year,0,1)/dayMS,stop=Date.UTC(year+1,0,1)/dayMS;
  const days=Array.from({length:stop-start},(_,i)=>start+i);
  const firstYear=date(first).getUTCFullYear();
  const lines=[];
  for(let offset=0;offset<=year-firstYear+1;offset++){
    const averages=days.map(day=>{
      const d=date(day),month=d.getUTCMonth(),number=d.getUTCDate();
      const shifted=date(Date.UTC(d.getUTCFullYear()-offset,month,number)/dayMS);
      if(shifted.getUTCMonth()!==month||(!offset&&day>end))return {value:null,count:0,smooth:null};
      const target=shifted.getTime()/dayMS;
      const long=rollingRating(target,49);
      return {...rollingRating(target),smooth:long.count>=7?long.value:null};
    });
    const values=averages.map(a=>a.value);
    if(offset&&values.every(v=>v===null))continue;
    lines.push({year:year-offset,offset,values,counts:averages.map(a=>a.count),smooth:averages.map(a=>a.smooth),color:ratingTrendColors[offset%ratingTrendColors.length]});
  }
  return {days,lines};
}
function renderRatingTrend(){
  const end=latest;
  const {days,lines}=ratingWindow(end);
  ratingTrendSeries=lines;ratingTrendDays=days;
  const legend=$('ratingTrendLegend');
  legend.replaceChildren();
  $('ratingTrendDates').textContent=dateRange(days[0],days.at(-1))+' · 7-day averages · '+'Original Excel weights';
  for(const series of lines){
    const recorded=series.values.filter(v=>v!==null);
    const avg=recorded.length?recorded.reduce((a,b)=>a+b,0)/recorded.length:null;
    const chip=button(undefined,'metric',()=>{
      if(ratingYearsShown.has(series.offset))ratingYearsShown.delete(series.offset);
      else ratingYearsShown.add(series.offset);
      chip.setAttribute('aria-pressed',String(ratingYearsShown.has(series.offset)));
      fitRatingScale();
    });
    chip.setAttribute('aria-pressed',String(ratingYearsShown.has(series.offset)));
    chip.append(dot(series.color),String(series.year)+(avg===null?'':' · '+ratingText(avg)));
    chip.title='Mean of '+recorded.length+' daily rolling averages';
    legend.append(chip);
  }
  const previous=lines.find(s=>s.offset===1);
  const changes=previous?lines[0].values.flatMap((value,i)=>value!==null&&previous.values[i]!==null?[value-previous.values[i]]:[]):[];
  $('ratingTrendNote').textContent=changes.length?
    'Versus '+previous.year+': '+signedHours(changes.reduce((a,b)=>a+b,0)/changes.length,1)+' pp across '+changes.length+' matched rolling averages. Only fully logged days count.':
    'Each point averages the fully logged days in the trailing seven calendar days. Gaps indicate no available ratings.';
  fitRatingScale();
}
function drawRatingTrend(){
  const {ctx,width,height}=canvasFrame($('ratingDailyTrend'));
  ratingTrendState=null;
  if(width<50||height<30)return;
  const lines=ratingTrendSeries.filter(s=>ratingYearsShown.has(s.offset));
  const hasData=lines.some(s=>s.values.some(v=>v!==null));
  $('ratingTrendEmpty').hidden=hasData;
  $('ratingSmoothNote').hidden=!hasData||lines.length>2;
  const clipped=lines.some(s=>s.values.some(v=>v!==null&&(v<ratingAxisMin||v>ratingAxisMax)));
  $('ratingScaleNote').hidden=!clipped;
  $('ratingScaleNote').textContent=clipped?'Edge markers show values outside this scale. Hover for exact ratings.':'';
  if(!hasData)return;
  const left=50,right=width-10,top=13,bottom=height-28;
  const lastIndex=ratingTrendDays.length-1;
  const x=i=>left+(right-left)*i/lastIndex;
  const y=score=>bottom-(bottom-top)*(score-ratingAxisMin)/(ratingAxisMax-ratingAxisMin);
  ctx.font='11px Segoe UI, sans-serif';
  const step=Math.max(5,Math.round((ratingAxisMax-ratingAxisMin)/20)*5);
  const ticks=[ratingAxisMin];
  for(let n=Math.ceil((ratingAxisMin+step*.5)/step)*step;n<ratingAxisMax-step*.5;n+=step)ticks.push(n);
  ticks.push(ratingAxisMax);
  for(const level of ticks){
    ctx.fillStyle=chartTone('#e1e8df','#3c5044');ctx.fillRect(left,y(level),right-left,1);
    ctx.fillStyle=chartTone('#526256','#c3d3c7');ctx.textAlign='right';ctx.fillText(wholeRating(level),left-5,y(level)+4);
  }
  const monthStep=width>=500?1:width>=340?2:3;
  const monthLabel=new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:'UTC'});
  for(const [index,day] of ratingTrendDays.entries()){
    const d=date(day);
    if(d.getUTCDate()!==1||d.getUTCMonth()%monthStep)continue;
    ctx.fillStyle=chartTone('#526256','#c3d3c7');ctx.textAlign=index===0?'left':'center';
    ctx.fillText(monthLabel.format(d),x(index),height-8);
  }
  ctx.save();ctx.beginPath();ctx.rect(left-2,top-1,right-left+4,bottom-top+3);ctx.clip();
  for(const s of [...lines].reverse()){
    ctx.strokeStyle=chartSeriesColor(s.color);ctx.fillStyle=chartSeriesColor(s.color);ctx.lineWidth=lines.length<=2?1:s.offset?1.5:2.5;
    ctx.setLineDash(s.offset?ratingTrendDashes[(s.offset-1)%ratingTrendDashes.length]:[]);
    ctx.beginPath();
    s.values.forEach((value,i)=>{
      if(value===null)return;
      if(i===0||s.values[i-1]===null)ctx.moveTo(x(i),y(value));else ctx.lineTo(x(i),y(value));
    });
    ctx.stroke();
    ctx.setLineDash([]);
    s.values.forEach((value,i)=>{
      if(value!==null&&s.values[i-1]==null&&s.values[i+1]==null){
        ctx.beginPath();ctx.arc(x(i),y(value),2,0,Math.PI*2);ctx.fill();
      }
    });
  }
  if(lines.length<=2){
    for(const series of lines){
      ctx.beginPath();ctx.setLineDash([]);ctx.strokeStyle=chartSeriesColor(series.color);ctx.lineWidth=3.5;
      let connected=false;
      for(const [i,value] of series.smooth.entries()){
        if(value===null){connected=false;continue;}
        if(connected)ctx.lineTo(x(i),y(value));else ctx.moveTo(x(i),y(value));
        connected=true;
      }
      ctx.stroke();
    }
  }
  ctx.restore();
  $('ratingSmoothNote').hidden=lines.length===0||lines.length>2;
  for(const series of lines){
    ctx.fillStyle=series.color;
    for(const [i,value] of series.values.entries())if(value!==null&&(value<ratingAxisMin||value>ratingAxisMax)){
      ctx.beginPath();ctx.arc(x(i),value>ratingAxisMax?top+2:bottom-2,2,0,Math.PI*2);ctx.fill();
    }
  }
  ratingTrendState={lines,left,right};
}
$('ratingDailyTrend').addEventListener('pointermove',event=>{
  if(!ratingTrendState)return;
  const {lines,left,right}=ratingTrendState,rect=$('ratingDailyTrend').getBoundingClientRect();
  const x=event.clientX-rect.left;
  const lastIndex=ratingTrendDays.length-1;
  const i=clamp(Math.round((x-left)/(right-left)*lastIndex),0,lastIndex);
  const tip=$('ratingTrendHint');
  tooltip(tip,shortFmt.format(date(ratingTrendDays[i])),x,rect.width);
  for(const s of lines)tip.append(element('div',s.year+' · '+(s.values[i]===null?'No ratings in the last 7 days':ratingText(s.values[i])+' · '+s.counts[i]+'/7 days')));
  tip.style.left=clamp(x+10,5,Math.max(5,rect.width-tip.offsetWidth-6))+'px';
});
$('ratingDailyTrend').addEventListener('pointerleave',()=>$('ratingTrendHint').hidden=true);


function darkTheme(){return document.body?.dataset.theme==='dark';}
function chartTone(light,dark){return darkTheme()?dark:light;}
function chartSeriesColor(color){return darkTheme()?tint(color,.26):color;}
function canvasFrame(canvas){
  const rect=canvas.getBoundingClientRect();
  const ratio=Math.min(window.devicePixelRatio||1,3);
  const width=Math.round(rect.width),height=Math.round(rect.height);
  if(canvas.width!==Math.round(width*ratio))canvas.width=Math.round(width*ratio);
  if(canvas.height!==Math.round(height*ratio))canvas.height=Math.round(height*ratio);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
  return {ctx,width,height};
}
function pointFor(d,a,b,x,w){return x+w*(d-a)/(b-a+1);}
const shortChartDate=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
function ticks(ctx,a,b,left,plotWidth,y,formatter=monthFmt){
  const count=Math.max(2,Math.floor(plotWidth/112));
  ctx.fillStyle=chartTone('#536459','#c3d3c7');ctx.font='11px Segoe UI, sans-serif';
  for(let i=0;i<=count;i++){
    const d=Math.round(a+(b-a)*i/count);
    ctx.textAlign=i===0?'left':i===count?'right':'center';
    ctx.fillText(formatter.format(date(d)),left+plotWidth*i/count,y);
  }
}
function binEnd(start,unit){
  if(unit==='day')return start;
  if(unit==='week')return start+(7-((date(start).getUTCDay()+6)%7))-1;
  const d=date(start),month=d.getUTCMonth();
  const next=unit==='quarter'?3*(Math.floor(month/3)+1):month+1;
  return Date.UTC(d.getUTCFullYear(),next,1)/dayMS-1;
}
function drawChart(){
  const {ctx,width,height}=canvasFrame($('trend'));
  const {a,b}=analysisRange();
  const chosen=$('granularity').value;
  const unit=chosen==='auto'?(b-a<=380?'week':'month'):chosen;
  const series=trendSeries().filter(m=>enabled.has(m.key));
  const top=12,bottom=height-28,left=37,w=width-left-12;
  $('chartEmpty').hidden=series.length!==0;
  if(w<20||!series.length){chartState=null;return;}
  const bins=[];
  for(let start=a;start<=b;){
    const end=Math.min(b,binEnd(start,unit)),s=aggregate(start,end);
    bins.push({start,end,values:series.map(m=>s.days?(m.index===undefined?s.value(m.key):s.hours[m.index])/s.days:null)});
    start=end+1;
  }
  const observed=bins.reduce((max,bin)=>Math.max(max,...bin.values.map(v=>v??0)),0);
  const step=observed<=4?1:observed<=12?3:6;
  const maxY=Math.max(step*4,Math.ceil(observed/step)*step);
  const h=bottom-top;
  ctx.font='11px Segoe UI, sans-serif';
  for(let value=0;value<=maxY;value+=step){
    const y=bottom-value/maxY*h;
    ctx.fillStyle=chartTone('#e1e8df','#3c5044');ctx.fillRect(left,y,w,1);
    ctx.textAlign='right';ctx.fillStyle=chartTone('#526256','#c3d3c7');ctx.fillText(String(value),left-7,y+4);
  }
  const center=bin=>pointFor((bin.start+bin.end+1)/2,a,b,left,w);
  series.forEach((item,i)=>{
    const dash=item.index===undefined?[]:[[4,3],[7,3],[2,3]][item.index%3];
    ctx.setLineDash(dash);ctx.beginPath();ctx.strokeStyle=chartSeriesColor(item.color);ctx.lineWidth=2.15;ctx.lineJoin='round';ctx.lineCap='round';
    let connected=false;
    for(const b of bins){
      const v=b.values[i];if(v===null){connected=false;continue;}
      const x=center(b),y=bottom-v/maxY*h;
      if(connected)ctx.lineTo(x,y);else{ctx.moveTo(x,y);ctx.lineTo(x+.1,y);connected=true;}
    }
    ctx.stroke();
  });
  ctx.setLineDash([]);
  ticks(ctx,a,b,left,w,height-7,b-a<=180?shortChartDate:monthFmt);
  chartState={bins,series,center,width};
}
function render(){
  renderTrendControls();renderRatingTrend();renderWeekdayRatings();drawChart();
}
function tooltip(el,body,left,maxWidth){
  el.textContent=body;el.hidden=false;
  el.style.left=clamp(left+10,5,Math.max(5,maxWidth-el.offsetWidth-6))+'px';
}
$('trend').addEventListener('pointermove',e=>{
  if(!chartState)return;
  const {bins,series,center,width}=chartState;
  const x=e.clientX-$('trend').getBoundingClientRect().left;
  const b=bins.reduce((best,next)=>Math.abs(center(next)-x)<Math.abs(center(best)-x)?next:best,bins[0]);
  const parts=series.map((m,i)=>m.name+' '+(b.values[i]===null?'—':focusAverageFormat.format(b.values[i])+' h/day'));
  const tip=$('chartTip');
  tooltip(tip,'',x,width);
  tip.append(element('strong',dateRange(b.start,b.end)));
  for(const part of parts)tip.append(element('div',part));
  tip.style.left=clamp(x+10,5,Math.max(5,width-tip.offsetWidth-6))+'px';
});
$('trend').addEventListener('pointerleave',()=>{$('chartTip').hidden=true;});

function trendSeries(){
  return [...groups,...activities.map((a,i)=>({key:'activity:'+a.id,name:a.name+(a.deleted?' (deleted)':''),color:a.color,group:a.group,index:i})).filter(line=>!activities[line.index].joined)];
}
function trendToggle(metric,label=metric.name){
  const b=button(undefined,'metric',()=>{
    if(enabled.has(metric.key))enabled.delete(metric.key);else enabled.add(metric.key);
    b.setAttribute('aria-pressed',String(enabled.has(metric.key)));
    $('chartTip').hidden=true;
    updateTrendReset();drawChart();
  });
  b.dataset.trendKey=metric.key;
  b.append(dot(metric.color),label);
  b.setAttribute('aria-pressed',String(enabled.has(metric.key)));
  return b;
}
function updateTrendReset(){
  $('resetTrend').disabled=enabled.size===4&&groups.every(g=>enabled.has(g.key));
}
function renderTrendControls(){
  const root=$('metricButtons'), details=$('trendActivities');
  root.replaceChildren();
  for(const group of groups){
    const selected=expandedTrendGroup===group.key;
    const pair=element('div',undefined,'trend-controls-pair');
    const expand=button('Activities '+(selected?'▴':'▾'),'metric trend-expand',()=>{
      expandedTrendGroup=selected?null:group.key;
      renderTrendControls();
      root.querySelector('[data-trend-group="'+group.key+'"]')?.focus();
    });
    expand.dataset.trendGroup=group.key;
    expand.setAttribute('aria-expanded',String(selected));
    expand.setAttribute('aria-controls','trendActivities');
    expand.setAttribute('aria-label','Show '+group.name.toLowerCase()+' activities');
    pair.append(trendToggle(group),expand);root.append(pair);
  }
  details.replaceChildren();
  details.hidden=!expandedTrendGroup;
  if(expandedTrendGroup){
    const group=groups.find(g=>g.key===expandedTrendGroup);
    const metrics=trendSeries().filter(m=>m.group===group);
    const row=element('div',undefined,'metric-buttons');
    for(const metric of metrics)row.append(trendToggle(metric));
    details.append(element('h3',group.name+' activities'));
    if(metrics.length)details.append(row);
    else details.append(element('p','No activities in this category.','small'));
  }
  updateTrendReset();
}
$('resetTrend').addEventListener('click',()=>{
  enabled.clear();
  for(const group of groups)enabled.add(group.key);
  expandedTrendGroup=null;
  renderTrendControls();$('metricButtons').querySelector('button')?.focus();
  $('chartTip').hidden=true;drawChart();
});

$('granularity').addEventListener('change',drawChart);
})
