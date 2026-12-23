// Progress on the Dashboard: levels, daily check-in, consistency, weekly review, achievements and year in review.
// Everything is calculated from the ledger that app.html already holds. The few things a person
// chooses here (weekly challenges, uniform, checked goals, requirements) are saved in their account.
//
// usage: const progress = window.createProgress(ledger, saved, save)
//   ledger  live view of the time log, supplied by app.html
//   saved   the `progress` object from the account's saved state, or undefined
//   save    called after a setting changes
window.createProgress = function (ledger, saved, save) {
'use strict'
const el = id => document.getElementById(id)
const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })
const escapeText = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const mean = (rows, key) => rows.length ? rows.reduce((sum, row) => sum + row[key], 0) / rows.length : null
const bar = ratio => '<div class="pg-bar"><i style="width:' + Math.max(0, Math.min(100, ratio * 100)) + '%"></i></div>'
const stat = (label, value) => `<div><strong>${value}</strong><small>${label}</small></div>`
const FULL_DAY = 48

// ---------- settings ----------
const thresholds = [0,500,1500,3000,6000,10000,18000,30000,50000,75000,100000,150000,200000,250000,300000,350000,400000,450000,500000,550000]
const challenges = [
  ['Productivity','productive',2,5],['Sleep','sleep',7,5],['Family','family',2,5],
  ['Sport','sport',.5,3],['Reading','reading',.5,4],['Learning','learning',.5,4]
]
const uniforms = [
  ['Ocean flight','#286b8b','#e6b959','#183849'],
  ['Alpine rescue','#e57442','#f5eee2','#433d49'],
  ['Forest','#53735d','#cdd899','#213b39'],
  ['Desert','#ba9769','#f4ddb6','#614b35'],
  ['Navy','#213a5a','#dfbf78','#0c1a31'],
  ['Winter','#e5ebee','#9abcc9','#415468']
]
const defaults = {
  xp: thresholds, days: thresholds.map(() => 0), badges: badgeRules().map(rule => rule[1]),
  hours: challenges.map(c => c[2]), frequency: challenges.map(c => c[3])
}
function validRules(candidate) {
  return Object.keys(defaults).every(key => Array.isArray(candidate?.[key]) && candidate[key].length === defaults[key].length &&
    candidate[key].every((v, i, a) => {
      if (!Number.isFinite(v)) return false
      if (key === 'hours') return v > 0 && v <= 24 && Number.isInteger(2 * v)
      if (!Number.isSafeInteger(v) || v > 10000000) return false
      if (key === 'frequency') return v >= 1 && v <= 7
      if (key === 'badges') return v >= 1
      return i === 0 ? v === 0 : key === 'xp' ? v > a[i - 1] : v >= a[i - 1]
    }))
}
const savedRules = { ...defaults, ...saved?.rules }
// The list of challenges has changed over time: keep the saved values for those that remain.
for (const key of ['hours', 'frequency']) if (Array.isArray(savedRules[key])) savedRules[key] = defaults[key].map((value, i) => savedRules[key][i] ?? value)
const settings = {
  rules: validRules(savedRules) ? Object.fromEntries(Object.keys(defaults).map(key => [key, savedRules[key]])) : defaults,
  enabled: challenges.map((_, i) => saved?.enabled?.[i] !== false),
  uniform: uniforms[saved?.uniform] ? saved.uniform : 0,
  checked: Array.isArray(saved?.checked) ? saved.checked.filter(Number.isInteger) : []
}
const active = i => settings.enabled[i]
// Weekly targets of the star graph's points: hours for Work / Creation and the challenges, days for the time log.
// Discipline has points instead: the average of a day (J.R. + Focus + N.R.) that counts as 100%.
// null: seven times the hours per day of the weekly challenge.
const starDays = days => Number.isInteger(days) && days >= 1 && days <= 7
const starHours = hours => hours > 0 && hours <= 168 && Number.isInteger(2 * hours)
settings.star = {
  workWeek: starHours(saved?.star?.workWeek) ? saved.star.workWeek : null,
  challengeWeeks: challenges.map((_, i) => starHours(saved?.star?.challengeWeeks?.[i]) ? saved.star.challengeWeeks[i] : null),
  disciplinePoints: saved?.star?.disciplinePoints >= 1 && saved.star.disciplinePoints <= 1000 ? Math.round(saved.star.disciplinePoints) : 200,
  timeLog: starDays(saved?.star?.timeLog) ? saved.star.timeLog : 7
}
const workWeek = () => settings.star.workWeek ?? 7 * settings.rules.hours[0]
const challengeWeek = i => settings.star.challengeWeeks[i] ?? 7 * settings.rules.hours[i]
const starPoints = points => Number.isInteger(points) && points >= 1 && points <= 1000
const goalDays = { daily: 7, weekdays: 5, weekends: 2 }
const checked = day => settings.checked.includes(day)

// ---------- history and XP ----------
let rows = [], selected = ledger.today(), today = selected, limit = selected, reviewYear = null, tab = 'overview', arrived = false
function refresh() {
  const wasToday = selected === today
  rows = ledger.days.map(day => {
    const hours = {}
    for (const slot of ledger.daySlots(day)) {
      const id = ledger.activities[slot.charCodeAt(0) - 65]?.id
      hours[id] = (hours[id] || 0) + .5
    }
    const h = id => hours[id] || 0
    return { ...ledger.behaviourDay(day), rating: ledger.dailyRatings.get(day).score, work: h('1.03'), workCreation: h('1.03') + h('1.06'),
      family: h('2.01'), learning: h('1.02'), sport: h('1.04'), reading: h('1.05') }
  })
  today = ledger.today()
  if (wasToday) selected = today
  limit = Math.max(ledger.last, today)
  selected = Math.min(limit, Math.max(Math.min(ledger.first, today), selected))
}
const disciplineDone = (focus, day) => focus.get(day)?.values.every(v => v !== null) === true
const discipline = day => disciplineDone(ledger.focus(), day)
// J.R., Fokus and N.R. points of a day, 1 XP each. A negative day never takes XP away.
const disciplinePoints = (focus, day) => Math.max(0, Math.round(focus.get(day)?.total ?? 0))
const logged = day => ledger.dailyRatings.get(day)?.logged || 0
const bonus = day => logged(day) === FULL_DAY ? 20 + (checked(day) ? 10 : 0) : 0
function experience(history, end) {
  const focus = ledger.focus()
  const recorded = [...focus.keys()].filter(day => day <= end)
  const disciplineDays = recorded.filter(day => disciplineDone(focus, day)).length
  const points = recorded.reduce((sum, day) => sum + disciplinePoints(focus, day), 0)
  const reviews = history.reduce((sum, row) => sum + bonus(row.day), 0)
  return { disciplineDays, points, reviews, total: history.length * 50 + disciplineDays * 20 + points + reviews }
}
function levelFor(xp, count) {
  const { xp: steps, days } = settings.rules
  const last = steps.length - 1, stride = steps[last] - steps[last - 1]
  let index = steps.findLastIndex((t, i) => xp >= t && count >= days[i])
  if (index === last) index += Math.floor((xp - steps[last]) / stride)
  const base = steps[index] ?? steps[last] + (index - last) * stride
  const next = steps[index + 1] ?? base + stride
  return { level: index + 1, base, next, xpLeft: Math.max(0, next - xp), daysLeft: Math.max(0, (days[index + 1] || 0) - count) }
}
function levelCard(xp, count, end) {
  const { level, base, next, xpLeft, daysLeft } = levelFor(xp, count)
  return `<section class="pg-hero" id="pgProfile"><div class="pg-art"></div>
  <div class="pg-hero-text"><span class="pg-tag">${number(count)} days logged · Through ${ledger.fmt(end)}</span>
  <h2>Level ${level}</h2><div class="pg-row"><b>${number(xp)} XP</b><small>${number(next)} XP</small></div>
  ${bar((xp - base) / (next - base))}
  <p>${number(xpLeft)} XP${daysLeft ? ' and ' + daysLeft + ' days' : ''} to Level ${level + 1} · <button type="button" class="pg-link" data-act="xp">How XP works</button></p>
  <div class="pg-actions"><select id="pgUniform" aria-label="Uniform">${uniforms.map(([name], i) => `<option value="${i}" ${settings.uniform === i ? 'selected' : ''}>${name}</option>`).join('')}</select>
  <small>Click to salute · Drag to turn</small></div></div>
  <canvas width="720" height="580" role="button" tabindex="0" id="pgExplorer" aria-label="Salute. Drag to turn the explorer."></canvas></section>`
}

// ---------- the explorer ----------
let yaw=-.16
// Shared depth buffer for smooth intersections between the face, clothing and limbs.
let portrait
function portraitRenderer(){
  const surface=document.createElement?.('canvas')
  const gl=surface?.getContext('webgl',{antialias:true,alpha:true})
  if(!gl)return null
  const program=gl.createProgram()
  function shader(type,src){
    const sh=gl.createShader(type)
    gl.shaderSource(sh,src)
    gl.compileShader(sh)
    gl.attachShader(program,sh)
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec3 p;
    uniform vec3 center,radii;
    uniform float angle,shape,turn;
    varying mediump vec3 normal;
    mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
    void main(){
      vec3 v=sign(p)*pow(abs(p),vec3(shape))*radii;
      vec3 n=sign(p)*pow(abs(p),vec3(2.0-shape))/radii;
      v.xy=rot(angle)*v.xy;
      n.xy=rot(angle)*n.xy;
      v+=center;
      v.xz=rot(-turn)*v.xz;
      n.xz=rot(-turn)*n.xz;
      normal=normalize(n);
      float w=1.0-v.z/900.0;
      gl_Position=vec4(2.25*v.x/360.0,(22.0*w-2.25*v.y)/290.0,-v.z/400.0,w);
    }`)
  shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    uniform vec3 tint;
    varying mediump vec3 normal;
    void main(){
      vec3 n=normalize(normal);
      vec3 light=normalize(vec3(-0.45,-0.65,0.8));
      float diffuse=max(0.0,dot(n,light)*0.68+0.32);
      float shine=pow(max(0.0,dot(n,normalize(light+vec3(0,0,1)))),28.0);
      float edge=pow(1.0-clamp(n.z,0.0,1.0),3.0);
      gl_FragColor=vec4(tint*(0.51+0.55*diffuse)+0.085*shine+vec3(0.11,0.19,0.2)*edge,1);
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  const verts=[],indices=[]
  for(let j=0;j<=48;j++){
    const lat=(j/48-.5)*Math.PI
    for(let i=0;i<=80;i++){
      const a=i*Math.PI/40,k=verts.length/3
      verts.push(Math.cos(lat)*Math.sin(a),Math.sin(lat),Math.cos(lat)*Math.cos(a))
      if(i&&j)indices.push(k-82,k-81,k,k,k-1,k-82)
    }
  }
  for(const [type,values] of [[gl.ARRAY_BUFFER,new Float32Array(verts)],[gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices)]]){
    gl.bindBuffer(type,gl.createBuffer())
    gl.bufferData(type,values,gl.STATIC_DRAW)
  }
  const pos=gl.getAttribLocation(program,'p')
  gl.enableVertexAttribArray(pos)
  gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0)
  const u={}
  for(const key of ['turn','center','radii','tint','angle','shape'])u[key]=gl.getUniformLocation(program,key)
  return {surface,begin(w,h,turn){
    if(gl.isContextLost())return false
    if(surface.width!==w){surface.width=w;surface.height=h}
    gl.viewport(0,0,w,h)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(u.turn,turn)
    return true
  },solid(x,y,z,rx,ry,rz,rgb,angle,power){
    gl.uniform3f(u.center,x,y,z)
    gl.uniform3f(u.radii,rx,ry,rz)
    gl.uniform3f(u.tint,...rgb.map(v=>v/255))
    gl.uniform1f(u.angle,angle)
    gl.uniform1f(u.shape,power)
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0)
  }}
}
function mountExplorer(pins,arriving){
  const canvas=el('pgExplorer')
  const ctx=canvas.getContext('2d')
  canvas.title=pins.map(pin=>pin.name+(pin.tier?" · "+pin.tier:"")).join(", ")
  let animation
  // Project a lit mesh of elliptical cross sections. Each limb has its own local axis.
  function draw(pose){
    // Match the canvas to the pixels it covers on this screen.
    const scale=Math.min(4,Math.max(1,(canvas.clientHeight||290)/580*(window.devicePixelRatio||1)*1.5))
    if(canvas.width!==Math.round(720*scale)){
      canvas.width=Math.round(720*scale)
      canvas.height=Math.round(580*scale)
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    const [name,suit,trim,dark]=uniforms[settings.uniform]
    if(portrait===undefined)portrait=portraitRenderer()
    const smooth=portrait?.begin(canvas.width,canvas.height,yaw)
    const faces=[]
    const cos=Math.cos(yaw),sin=Math.sin(yaw)
    function project(x,y,z){
      const depth=z*cos-x*sin
      const scale=2.25*900/(900-depth)
      return [360+scale*(x*cos+z*sin),268+scale*y,depth]
    }
    function solid(x,y,z,rx,ry,rz,color,rotation=0,power=1){
      const c=Math.cos(rotation),s=Math.sin(rotation)
      const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
      if(smooth)return portrait.solid(x,y,z,rx,ry,rz,rgb,rotation,power)
      // Share a smooth light field across the projected surface to avoid faceted shading.
      const [cx,cy]=project(x,y,z)
      const width=2.3*Math.hypot(rx*cos,rz*sin),height=2.3*ry
      const radius=Math.max(width,height)
      const fill=ctx.createRadialGradient(cx-width*.36,cy-height*.52,0,cx,cy,radius*1.08)
      for(const [offset,mul,add] of [[0,1.06,14],[.52,1,0],[.9,.76,0],[1,.59,0]]){
        fill.addColorStop(offset,'rgb('+rgb.map(k=>Math.round(k*mul+add)).join(',')+')')
      }
      const signed=v=>Math.sign(v)*Math.pow(Math.abs(v),power)
      let previous
      const rings=rx>=40?24:12
      const segments=rx>=40?48:24
      for(let j=0;j<=rings;j++){
        const latitude=(j/rings-.5)*Math.PI
        const ring=[]
        for(let i=0;i<=segments;i++){
          const a=i*2*Math.PI/segments
          const u=rx*signed(Math.cos(latitude)*Math.sin(a)),v=ry*signed(Math.sin(latitude))
          const w=rz*signed(Math.cos(latitude)*Math.cos(a))
          ring.push(project(x+u*c-v*s,y+u*s+v*c,z+w))
          if(!previous||!i)continue
          const points=[previous[i-1],previous[i],ring[i],ring[i-1]]
          const [p,q,r,t]=points
          if((q[0]-t[0])*(r[1]-p[1])<=(q[1]-t[1])*(r[0]-p[0]))continue
          faces.push({points,fill,depth:(p[2]+q[2]+r[2]+t[2])/4})
        }
        previous=ring
      }
    }
    function limb(x,y,a,b,z,r,color){
      solid((x+a)/2,(y+b)/2,z,r,Math.hypot(a-x,b-y)/2+r*.45,r,color,Math.atan2(x-a,b-y),.72)
    }
    solid(0,84,0,62,69,32,suit,0,.62)
    solid(0,85,32,3,60,2,dark)
    const skin='#e3a276',hair='#382620'
    solid(0,18,0,33,12,30,dark)
    for(const side of [-1,1]){
      solid(side*16,29,25,15,7,6,trim,-side*.5,.65)
      solid(side*27,86,31,20,13,2,suit,0,.32)
      solid(side*27,78,33,20,4,1.5,dark,0,.38)
      solid(side*27,79,35,1.7,1.7,1,'#e1c592')
    }
    solid(0,6,0,19,23,18,'#b87555')
    const head=-44+pose*4
    solid(0,head,0,43,51,39,skin,0,.92)
    solid(0,head-31,-4,45,26,40,hair)
    solid(-12,head-39,14,34,17,30,'#49302a',-.21)
    solid(-17,head-31,28,26,10,14,'#55372d',-.35)
    solid(27,head-32,21,17,12,16,hair,.56)
    for(const side of [-1,1]){
      solid(42*side,head+3,0,6,11,7,skin)
      solid(43*side,head+4,5,3,6,3,'#b87555')
      solid(39*side,head-17,4,5,15,12,hair)
      solid(side*16,head-11,37,9,2,2,hair,side*.1)
      solid(side*16,head-1,36,7.6,5.3,4,'#fff6df')
      solid(side*15,head-1,39,4.4,5,2.4,'#285355')
      solid(side*15,head-1,41,2.9,3.8,1.7,'#162226')
      solid(side*15-1,head-3,43,1.3,1.3,1,'#ffffff')
      solid(side*15,head-6,38,7.2,.9,1,hair,side*.05)
      solid(side*6,head+20,37,6,1.3,2,'#803e32',-side*.32)
    }
    solid(0,head+7,39,4.6,6,5,'#d58b62')
    solid(0,head+21,37,5,1.5,2,'#873f35')
    for(const side of [-1,1]){
      solid(60*side,46,0,23,23,26,suit)
      solid(59*side,33,7,21,7,20,trim,side*.26)
      const lift=side===-1?pose:0
      const shoulder=.3+1.79*lift
      const x=side*(62+61*Math.sin(shoulder)),y=48+61*Math.cos(shoulder)
      limb(62*side,48,x,y,0,18,suit)
      solid(x,y,5,18,18,20,dark)
      const bend=2.57*lift
      const depth=21+38*Math.sin(Math.PI*lift)
      const wristX=x-side*65*Math.sin(bend)*lift,wristY=y+65*Math.cos(bend)
      limb(x,y,wristX,wristY,depth,15,suit)
      solid(wristX,wristY,depth+5,14,10,14,trim,lift*.65)
      limb(wristX,wristY,wristX+30*Math.sin(2.16*lift),wristY+30*Math.cos(2.16*lift),depth+10,9,dark)
    }
    ctx.clearRect(0,0,720,580)
    if(smooth)ctx.drawImage(portrait.surface,0,0,720,580)
    ctx.lineWidth=1.1
    for(const {points,fill} of faces.sort((a,b)=>a.depth-b.depth)){
      ctx.beginPath()
      for(const [x,y] of points)ctx.lineTo(x,y)
      ctx.closePath()
      ctx.fillStyle=ctx.strokeStyle=fill
      ctx.fill()
      ctx.stroke()
    }
    ctx.save()
    // Each chest panel holds up to nine of the same symbols used in Achievements.
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.font='23px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'
    const split=pins.length<=6?pins.length:Math.ceil(pins.length/2)
    for(const [side,group] of [[1,pins.slice(0,split)],[-1,pins.slice(split)]]){
      const rows=Math.ceil(group.length/3)
      group.forEach((pin,i)=>{
        const row=Math.floor(i/3),count=Math.min(3,group.length-row*3)
        const x=side*28+(i%3-(count-1)/2)*15
        const y=rows===3?50+row*15:rows===2?54+row*15:62
        const [px,py]=project(x,y,34-Math.pow(x/43,3)*Math.sign(x)*4)
        ctx.save()
        ctx.translate(px,py)
        ctx.scale(Math.max(.45,cos-side*.2*sin),1)
        ctx.beginPath()
        ctx.arc(0,0,15.8,0,2*Math.PI)
        ctx.fillStyle='#10231f'
        ctx.fill()
        ctx.lineWidth=1.8
        ctx.strokeStyle='#ffdc91'
        ctx.stroke()
        ctx.fillStyle='#fff'
        ctx.fillText(pin.icon,0,1)
        ctx.restore()
      })
    }
    ctx.restore()
  }
  function salute(){
    cancelAnimationFrame(animation)
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){draw(1);setTimeout(()=>draw(0),1000);return}
    const start=performance.now()
    function frame(time){
      if(!canvas.isConnected)return
      const t=Math.max(0,(time-start)/1550)
      draw(Math.sin(Math.min(1,t*3,Math.max(0,1-t)*3)*Math.PI/2))
      if(t<1)animation=requestAnimationFrame(frame)
    }
    animation=requestAnimationFrame(frame)
  }
  let origin
  canvas.onpointerdown=e=>{origin=e.clientX;canvas.setPointerCapture(e.pointerId)}
  canvas.onclick=e=>{if(!e.detail||Math.abs(e.clientX-origin)<5)salute()}
  canvas.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();salute()}}
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return
    yaw=Math.min(.85,Math.max(-.85,yaw+e.movementX*.01))
    draw(0)
  }
  el('pgUniform').onchange=e=>{
    settings.uniform=Number(e.target.value)
    save()
    draw(0)
  }
  draw(0)
  if(arriving&&!matchMedia('(prefers-reduced-motion: reduce)').matches)salute()
}

// ---------- overview ----------
function daily(row) {
  const count = logged(selected), done = discipline(selected), points = disciplinePoints(ledger.focus(), selected), goalsDone = checked(selected)
  const score = (row ? 50 : 0) + (done ? 20 : 0) + bonus(selected)
  const item = (name, detail, value, complete, action = '') => `<div class="pg-task"><span>${complete ? '✓ ' : ''}${name}<small>${detail}</small></span>${action}<b class="${complete ? 'pg-good' : ''}">${complete ? '+' : ''}${value} XP</b></div>`
  const act = (name, label, enabled = true) => `<button type="button" class="btn" data-act="${name}" ${enabled ? '' : 'disabled'}>${label}</button>`
  return `<section class="card" id="pgCheckin"><div class="pg-row"><div><h2>Daily check-in</h2><p>${ledger.fmt(selected)} · ${score} of 100 XP earned${points ? ' · +' + points + ' discipline XP' : ''}</p></div>
  <div class="pg-ring" style="--progress:${score}%"><strong>${score}%</strong></div></div>
  ${item('Time log', count + ' / 48 half-hour slots', 50, !!row, act('entry', row ? 'Open' : 'Log time'))}
  ${item('Discipline', (ledger.focus().get(selected)?.values.filter(v => v !== null).length || 0) + ' / 3 values recorded' + (points ? ' · ' + points + ' points = +' + points + ' XP' : ''), 20, done, act('entry', done ? 'Open' : 'Enter'))}
  ${item('Daily review', 'Added when the day is fully logged', 20, !!row, act('review', 'View', !!row))}
  ${item('Check goals', 'Compare the day with your goals', 10, !!row && goalsDone, act('goals', goalsDone ? 'View' : 'Check', !!row))}
  ${row ? '' : '<p>Log all 48 slots of this day to unlock the review.</p>'}</section>`
}
function calendar(history) {
  const end = selected + 6 - (ledger.date(selected).getUTCDay() + 6) % 7
  const streak = ledger.loggingStreaks(history.map(r => r.day), selected)
  const count = history.filter(r => r.day > selected - 30).length
  const month = day => ledger.date(day).getUTCMonth()
  const days = Array.from({ length: 35 }, (_, i) => end - 34 + i)
  const cells = days.map((day, i) => {
    const slots = logged(day), label = ledger.fmt(day) + ' · ' + slots + '/48', n = ledger.date(day).getUTCDate()
    return `<button type="button" data-date="${day}" title="${label}" aria-label="${label}" class="${month(day) % 2 === 0 ? 'adjacent' : ''} ${slots === FULL_DAY ? 'full' : slots ? 'partial' : ''} ${day === selected ? 'picked' : ''}" ${day < ledger.first || day > limit ? 'disabled' : ''}>${n === 1 || i === 0 ? ledger.fmt(day).split(' ').slice(0, 2).join(' ') : n}</button>`
  })
  const names = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  return `<section class="card" id="pgCalendar"><div class="heading"><h2>Consistency</h2><p>Last 30 days</p></div>
  <div class="pg-stats">${stat('Days logged', count + '/30')}${stat('Day streak', number(streak.current))}${stat('Best streak', number(streak.longest))}</div>
  <div class="pg-calendar">${'Mon Tue Wed Thu Fri Sat Sun'.split(' ').map(d => '<small>' + d + '</small>').join('')}${cells.join('')}</div>
  <p class="pg-key">${[...new Set(days.map(month))].map(m => `<span class="${m % 2 ? '' : 'adjacent'}">Complete · ${names[m]}</span>`).join('')}<span class="partial">Partial</span></p></section>`
}
function weekCard(week) {
  return `<section class="card" id="pgWeek"><div class="heading"><div><h2>Weekly challenges</h2><p>${week.length} complete logs · ${bounds(selected, 1).map(ledger.fmt).join(' – ')}</p></div><a class="btn" href="#goals">${settings.enabled.some(Boolean) ? 'Edit' : 'Choose challenges'}</a></div>
  ${challenges.map(([name, key], i) => {
    if (!active(i)) return ''
    const hours = settings.rules.hours[i], target = settings.rules.frequency[i]
    const count = week.filter(r => r[key] >= hours).length
    return `<div class="pg-row"><b>${name}</b><small>${hours < 1 ? hours * 60 + ' min' : hours + ' h'} per day</small><b class="${count >= target ? 'pg-good' : 'pg-gold'}">${count >= target ? '✓ ' : ''}${count} ${count === 1 ? 'day' : 'days'} · Goal ${target}</b></div>${bar(count / target)}`
  }).join('')}</section>`
}
function slotCodes() {
  const sleep = new Set(), codes = new Map()
  ledger.activities.forEach((a, i) => {
    const slot = String.fromCharCode(i + 65)
    codes.set(a.id, slot)
    if (a.group.key === 'sleep') sleep.add(slot)
  })
  return { sleep, codes }
}
const goalName = goal => goal.type === 'wake' ? 'Wake up' : ledger.activities.find(a => a.id === goal.activityId)?.name || 'Unavailable activity'
function goalMetrics() {
  const { sleep, codes } = slotCodes(), focus = ledger.focus()
  const dates = Array.from({ length: 30 }, (_, i) => selected - 29 + i).filter(day => day >= ledger.first)
  // The average day times the days per week, against the target for a week. All in minutes.
  function amount(name, average, week, days, count, maximum = false) {
    const duration = m => m >= 60 ? number(m / 60) + ' h' : number(m) + ' min', actual = average * days
    const ratio = maximum ? (actual <= week ? 1 : week / actual) : actual / week
    const detail = (count ? 'Avg ' + duration(actual) + ' a week · ' : '') + (maximum ? 'Limit ' : 'Goal ') + duration(week) + ' a week'
    return [name, count ? Math.min(1, ratio) : 0, count ? 1 : 0, detail]
  }
  const axes = ledger.goals.map(goal => {
    const scheduled = dates.filter(day => ledger.goalApplies(goal, day))
    const results = scheduled.map(day => ledger.goalOutcome(goal, day, sleep, codes.get(goal.activityId))).filter(r => r.actual !== null)
    if (goal.type !== 'wake') return amount(goalName(goal), mean(results, 'actual'), goal.target * goalDays[goal.schedule], goalDays[goal.schedule], results.length, goal.direction === 'max')
    const actual = results.length ? ledger.goalClock(Math.round(mean(results, 'actual'))) : '—'
    return ['Wake up', results.filter(r => r.status === 'Met').length, results.length, 'By ' + ledger.goalClock(goal.target) + ' · Avg ' + actual + ' · ' + goal.schedule + ' (' + scheduled.length + ' due)']
  })
  const measured = rows.filter(r => r.day >= dates[0] && r.day <= selected)
  if (!axes.length) challenges.forEach(([name, key], i) => {
    if (active(i)) axes.push(amount(name, mean(measured, key) * 60, challengeWeek(i) * 60, 7, measured.length))
  })
  axes.unshift(amount('Work / Creation', mean(measured, 'workCreation') * 60, workWeek() * 60, 7, measured.length))
  const daysMet = (name, met, perWeek, what) => {
    const count = dates.filter(met).length, due = dates.length * perWeek / 7
    return [name, Math.min(count, due), due, `${what} on ${count} of ${dates.length} days · Goal ${perWeek} ${perWeek === 1 ? 'day' : 'days'} a week`]
  }
  // Every day with discipline values counts, a day with a negative total as 0. A day with nothing entered yet does not.
  const entered = day => focus.has(day) && (logged(day) > 0 || focus.get(day).values.some((value, i) => i !== 1 && value !== null))
  const pointsGoal = settings.star.disciplinePoints, points = mean(dates.filter(entered).map(day => ({ sum: Math.max(0, focus.get(day).total) })), 'sum')
  axes.push(['Discipline', Math.min(points ?? 0, pointsGoal), points === null ? 0 : pointsGoal, (points === null ? '' : 'Avg ' + number(points) + ' points a day · ') + 'Goal ' + pointsGoal + ' points a day'], daysMet('Time log', day => logged(day) === FULL_DAY, settings.star.timeLog, 'All 48 slots'))
  return axes
}
// The average daily rating of the days in the graph, shown like the overall score on a player card.
function overallScore() {
  const span = n => rows.filter(r => r.day > selected - n && r.day <= selected)
  const month = span(30), score = mean(month, 'rating'), whole = value => value === null ? '—' : Math.round(value)
  const tier = score === null ? '' : score >= 75 ? 'gold' : score >= 60 ? 'silver' : 'bronze'
  return `<div class="pg-overall ${tier}" id="pgOverall" title="Bronze below 60, silver from 60, gold from 75">
  <div class="pg-ovr"><strong>${whole(score)}</strong><small>Overall</small></div>
  <div><b>Daily rating</b><small>${month.length ? '30-day average · ' + month.length + ' complete' : 'No complete days in the last 30'}</small>
  <div class="pg-ovr-stats">${stat('This day', whole(mean(span(1), 'rating')))}${stat('7 days', whole(mean(span(7), 'rating')))}${stat('Best day', whole(month.length ? Math.max(...month.map(r => r.rating)) : null))}</div></div></div>`
}
function goalRadar() {
  const axes = goalMetrics()
  const point = (i, r) => [210 + Math.sin(i * 2 * Math.PI / axes.length) * r, 175 - Math.cos(i * 2 * Math.PI / axes.length) * r]
  const polygon = r => axes.map((_, i) => point(i, r).join(',')).join(' ')
  const scores = axes.map(([, n, t]) => t ? n / t : 0)
  const tip = i => axes[i][0] + ' · ' + (axes[i][2] ? Math.round(scores[i] * 100) + '% · ' : 'No data · ') + axes[i][3]   // shown when pointing at the graph
  return `<section class="card" id="pgRadar"><div class="heading"><div><h2>Goal balance</h2><p>Last 30 days · ${ledger.goals.length ? 'Your goals' : 'Your weekly challenges, until you add goals'}</p></div><a class="btn" href="#goals">Edit goals</a></div>
  <div class="pg-radar"><svg viewBox="0 0 420 350" role="img" aria-label="Progress toward each goal: ${escapeText(axes.map((_, i) => tip(i)).join('; '))}">
  ${[30, 60, 90, 120].map(r => `<polygon points="${polygon(r)}" class="pg-web"/>`).join('')}
  ${axes.map(([name], i) => {
    const [x, y] = point(i, 146)
    return `<polyline points="210,175 ${point(i, 120)}" class="pg-web"/><text x="${x}" y="${y + 4}" text-anchor="middle">${escapeText(name.length > 16 ? name.slice(0, 14) + '…' : name)}<title>${escapeText(tip(i))}</title></text>`
  }).join('')}
  <polygon points="${scores.map((s, i) => point(i, s * 120).join(',')).join(' ')}" class="pg-shape"/>
  ${scores.map((s, i) => { const [x, y] = point(i, s * 120); return `<circle cx="${x}" cy="${y}" r="4"><title>${escapeText(tip(i))}</title></circle>` }).join('')}</svg>
  ${overallScore()}</div></section>`
}
function recap(history) {
  const period = history.filter(r => r.day > selected - 7)
  const previous = history.filter(r => r.day > selected - 14 && r.day <= selected - 7)
  if (!period.length) return '<section class="card" id="pgRecap"><h2>Your last seven days</h2><p>No complete logs in this period.</p></section>'
  const best = period.reduce((a, b) => a.rating > b.rating ? a : b)
  const productive = mean(period, 'productive'), delta = productive - mean(previous, 'productive')
  const high = Math.max(1, ...period.map(r => r.productive))
  const chart = Array.from({ length: 7 }, (_, i) => {
    const day = selected - 6 + i, row = period.find(r => r.day === day)
    return `<div><small>${row ? row.productive : '–'}</small><i style="height:${row ? row.productive / high * 72 : 0}px"></i><small>${ledger.date(day).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</small></div>`
  }).join('')
  return `<section class="card" id="pgRecap"><div class="heading"><h2>Your last seven days</h2><p>${period.length} complete days through ${ledger.fmt(selected)}</p></div>
  <div class="pg-stats">${stat('Productive hours / day', number(productive) + ' h')}${stat('Total productive hours', number(productive * period.length) + ' h')}</div>
  <div class="pg-columns">${chart}</div>
  ${previous.length ? '<p class="pg-gold">' + (delta > 0 ? '+' : '') + number(delta) + ' productive hours/day vs. the seven days before</p>' : ''}
  <div class="pg-stats">${stat('Avg. rating', number(mean(period, 'rating')) + '%')}${stat('Sleep / day', number(mean(period, 'sleep')) + ' h')}${stat('Family / day', number(mean(period, 'family')) + ' h')}</div>
  <p class="pg-good">Highest rating · ${number(best.rating)}% on ${ledger.fmt(best.day)}</p></section>`
}
function weeklyReport(history) {
  const sunday = bounds(selected, 1)[1]
  const closed = selected === sunday && history.at(-1)?.day === sunday ? sunday : sunday - 7
  const last = history.findLast(r => r.day <= closed)
  const end = last ? bounds(last.day, 1)[1] : closed
  const week = history.filter(r => r.day > end - 7 && r.day <= end)
  const dates = ledger.fmt(end - 6) + ' – ' + ledger.fmt(end)
  if (!week.length) return '<section class="card" id="pgWeekly"><h2>Week-over-week progress</h2><p>' + dates + ' · No complete days. Choose an earlier review date.</p></section>'
  const byDay = new Map(history.map(r => [r.day, r]))
  const pairs = week.filter(r => byDay.has(r.day - 7)), previous = pairs.map(r => byDay.get(r.day - 7))
  const diff = key => mean(pairs, key) - mean(previous, key)
  const signed = n => (n > 0 ? '+' : '') + number(n)
  const top = week.reduce((a, b) => a.productive >= b.productive ? a : b)
  function metric(name, key, unit = ' h') {
    const prior = mean(previous, key), delta = diff(key)
    const relative = prior > 0 && key !== 'rating' ? ' (' + signed(100 * delta / prior) + '%)' : ''
    return `<tr><th scope="row">${name}</th><td>${pairs.length ? number(prior) + unit : '—'}</td>
      <td><b>${number(mean(pairs.length ? pairs : week, key)) + unit}</b></td><td class="${!pairs.length || !delta ? '' : delta > 0 ? 'pg-good' : 'pg-gold'}">${pairs.length ? key === 'rating' ? signed(delta) + ' pp' : signed(delta) + unit + relative : '—'}</td></tr>`
  }
  const totals = challenges.flatMap(([name, key], i) => {
    if (!active(i)) return []
    const hours = settings.rules.hours[i], target = settings.rules.frequency[i], hits = week.filter(r => r[key] >= hours).length
    return [{ name, key, hits, target, hours, gap: target - hits }]
  })
  const wins = totals.filter(t => t.gap <= 0)
  const miss = totals.filter(t => t.gap > 7 - week.length).sort((a, b) => a.gap - b.gap)[0]
  let action = 'Keep the most productive part of your week free for focused work.'
  if (miss) {
    const near = week.filter(r => r[miss.key] < miss.hours).sort((a, b) => b[miss.key] - a[miss.key])[0]
    const suggestion = { productive: 'Schedule a focus block before optional screen time.', family: 'Reserve uninterrupted family time.', sleep: 'Protect your bedtime by ending work earlier.', learning: 'Schedule a learning session.', reading: 'Set aside a reading block.', sport: 'Plan a session around recovery.' }
    action = miss.name + ' reached ' + miss.hits + ' of ' + miss.target + ' target days. On ' + ledger.fmt(near.day) + ' you were ' + number((miss.hours - near[miss.key]) * 60) + ' min short. ' + suggestion[miss.key]
  } else if (week.length < 7) action = 'Complete the ' + (7 - week.length) + ' missing daily logs to assess all targets.'
  let change = 'No common weekdays to compare.'
  if (pairs.length) change = [['Work / Creation', diff('workCreation')], ['Other productive activities', diff('productive') - diff('workCreation')]]
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([label, amount]) => label + ' ' + signed(amount) + ' h/day').join(' · ') + '.'
  return `<section class="card" id="pgWeekly"><div class="heading"><div><h2>Week-over-week progress</h2>
  <p>${dates} · ${week.length} of 7 days complete · ${pairs.length ? 'Compares ' + pairs.length + ' matching weekdays with the week ending ' + ledger.fmt(end - 7) + '.' : 'No matching days the week before. Showing this week alone.'}</p></div><a class="btn" href="#insights">Open Insights</a></div>
  <div class="table-scroll"><table class="pg-table"><thead><tr><th>Daily average</th><th>Prior week</th><th>Current week</th><th>Change</th></tr></thead>
  <tbody>${metric('Productivity', 'productive')}${metric('Work / Creation', 'workCreation')}${metric('Daily rating', 'rating', '%')}${metric('Sleep', 'sleep')}${metric('Family', 'family')}${metric('Learning', 'learning')}${metric('Sport', 'sport')}${metric('Reading', 'reading')}</tbody></table></div>
  <div class="pg-finding" id="pgFinding"><h3>Where productive time changed</h3><p>${change}</p><p>Best day · ${ledger.fmt(top.day)} · ${top.productive} productive hours, including ${top.workCreation} h of work and creation.</p></div>
  <h3>Next week</h3><p class="pg-good">${action}</p>
  <p>${wins.length ? 'Targets met · ' + wins.map(t => t.name).join(', ') : totals.length ? 'Targets met · 0' : 'Choose weekly challenges in Goals.'} · Next review ${ledger.fmt(closed + 7)}</p></section>`
}

// ---------- achievements ----------
const periods = ['Day','Week','Month','Quarter','Half-year','Year']
function bounds(day, index) {
  const d = ledger.date(day)
  if (index < 2) {
    const first = index ? day - (d.getUTCDay() + 6) % 7 : day
    return [first, first + (index ? 6 : 0)]
  }
  const span = [1, 3, 6, 12][index - 2], month = Math.floor(d.getUTCMonth() / span) * span
  const start = m => Date.UTC(d.getUTCFullYear(), m, 1) / 86400000
  return [start(month), start(month + span) - 1]
}
// The longest calendar period filled without a gap: a full week, month, quarter and so on.
function inputTrack(history, end, since = -Infinity) {
  const days = history.map(r => r.day)
  const track = { name: 'Daily inputs', icon: '📅', days, streak: ledger.loggingStreaks(days, end), level: 0 }
  for (let i = periods.length - 1; i >= 0; i--) {
    let earned = 0, last, run = 0, previous
    for (const day of days) {
      run = previous === day - 1 ? run + 1 : 1
      previous = day
      if (day < since) continue
      const [a, b] = bounds(day, i)
      if (day === b && run >= b - a + 1) { earned++; last = day }
    }
    if (earned) return { ...track, tier: periods[i], level: earned, last }
  }
  return track
}
function milestones(track) {
  return `<section class="card" id="pgInputs"><div class="heading"><h2>Daily inputs</h2>
  <p>Streak ${track.streak.current} · Best ${number(track.streak.longest)}${track.level ? ' · ' + track.icon + ' ' + track.tier + ' × ' + number(track.level) : ''}</p></div>
  <div class="pg-periods">${periods.map((name, i) => {
    const [a, b] = bounds(selected, i), n = track.days.filter(day => day >= a && day <= selected).length, target = b - a + 1
    return `<div title="${ledger.fmt(a)} – ${ledger.fmt(b)} · All 48 slots per day"><div class="pg-row"><b>${name}</b><small>${n}/${target}${n === target ? ' ✓' : ''}</small></div>${bar(n / target)}</div>`
  }).join('')}</div></section>`
}
// name, target, description, value of one day, weekly (true: total per week, 'average': mean of a full week)
function badgeRules() {
  return [
    ...[['Bronze',100],['Silver',365],['Gold',1000],['Diamond',2000],['Legacy',3650]].map(([name, n]) => [name, n, 'complete logs', () => true]),
    ['Early advantage', 30, 'days starting productive work before 09:00', r => r.firstSlot >= 0 && r.firstSlot < 18],
    ['Deep focus', 2, 'hours on average for the longest daily focus block (7 complete days)', r => r.longest / 60, 'average'],
    ['Active lifestyle', 3, 'days with 30+ minutes of sport', r => r.sport >= .5, true],
    ['Family time', 14, 'hours with family', r => r.family, true],
    ['Recovery', 365, 'days with 7+ sleep hours', r => r.sleep >= 7],
    ['Bookworm', 100, 'hours of reading', r => r.reading],
    ['Lifelong learner', 7, 'hours of learning', r => r.learning, true],
    ['Creator', 40, 'hours of Work', r => r.work, true],
    ['Productive week', 25, 'hours of productive activity', r => r.productive, true],
    ['Reading habit', 2, 'hours of reading', r => r.reading, true],
    ['Balanced day', 10, 'days with 3+ productive hours, 7+ hours of sleep and 2+ family hours', r => r.productive >= 3 && r.sleep >= 7 && r.family >= 2],
    ['Discipline', 7, 'fully logged days with J.R., Fokus and N.R. recorded', (r, focus) => disciplineDone(focus, r.day)],
    ['Rested focus', 3, 'days with 7+ hours of sleep and a 90-minute focus block', r => r.sleep >= 7 && r.longest >= 90, true],
    ['Learn and create', 2, 'days with 30+ minutes of learning and 1+ hour of creation', r => r.learning >= .5 && r.workCreation - r.work >= 1, true],
    ['Work first', 4, 'days with work before gaming or work without gaming', r => r.firstWork >= 0 && (r.firstGaming < 0 || r.firstWork < r.firstGaming), true]
  ]
}
const badgeIcons = ['🥉','🥈','🥇','💎','🏆','🌅','🎯','🏃','👪','🌙','📖','🎓','🛠️','🚀','📚','⚖️','🛡️','🌤️','💡','🧭']
function badgeStats(history, end, since = -Infinity) {
  const focus = ledger.focus()
  return badgeRules().map(([name, , description, value, weekly = false], i) => {
    const target = settings.rules.badges[i]
    let total = 0, last, level = 0, weekStart, days = 0
    for (const row of history) {
      if (weekly) {
        const start = bounds(row.day, 1)[0]
        if (start !== weekStart) { total = 0; days = 0; weekStart = start }
      }
      const prior = total
      days++
      total += Number(value(row, focus) || 0)
      const crossed = weekly === 'average' ? Number(days === 7 && total >= 7 * target) : weekly ? Number(prior < target && total >= target) : Math.floor(total / target) - Math.floor(prior / target)
      if (crossed && row.day >= since) { level += crossed; last = row.day }
    }
    if (weekly && weekStart !== bounds(end, 1)[0]) { total = 0; days = 0 }
    if (weekly === 'average' && days) total /= days
    return { name, description, target, total, last, level, weekly, days, icon: badgeIcons[i] }
  })
}
function awards(badges) {
  const group = (title, id, list) => `<section class="card" id="${id}"><h2>${title} · ${list.length}</h2><div class="pg-tiles">${list.map(({ name, description, target, total, last, level, icon, weekly, days }) => {
    const hours = description.startsWith('hours'), unit = hours ? ' h' : ' days'
    const status = weekly === 'average' && days < 7 ? days + '/7 days logged' : total >= target ? 'Achieved' : number(target - total) + (target - total === 1 ? unit.replace('days', 'day') : unit) + ' left'
    const progress = weekly ? Math.min(total, target) : total % target
    return `<article><div class="pg-row"><div class="pg-medal ${level ? 'earned' : ''}">${icon}</div><b class="${level ? 'pg-good' : ''}">${level ? '✓ Level ' + number(level) : 'In progress'}</b></div>
    <h3>${name}</h3><p>${weekly ? 'Weekly target · ' : 'Every '}${number(target)} ${description}</p>
    ${level ? '<p>' + number(level) + ' earned · Latest ' + ledger.fmt(last) + '</p>' : ''}
    ${bar(progress / target)}<small>${weekly ? 'This week · ' + (weekly === 'average' && !days ? '—' : number(total) + unit + (weekly === 'average' ? ' avg' : '')) + ' · ' + status : 'Level ' + (level + 1) + ' · ' + number(progress) + ' of ' + number(target) + (hours ? ' hours' : ' days')}</small></article>`
  }).join('')}</div></section>`
  return group('Earned', 'pgEarned', badges.filter(b => b.level)) + group('In progress', 'pgRemaining', badges.filter(b => !b.level))
}

// ---------- year in review ----------
function annualReport(year, earned) {
  const period = rows.filter(r => year === 'all' || ledger.date(r.day).getUTCFullYear() === year)
  if (!period.length) return '<section class="card"><h2>Year in review</h2><p>No complete days yet. Your review appears after your first fully logged day.</p></section>'
  const times = ledger.activities.map(a => ({ name: a.name, hours: 0, screen: a.screen.key === 'on' }))
  for (const row of period) for (const slot of ledger.daySlots(row.day)) times[slot.charCodeAt(0) - 65].hours += .5
  times.sort((a, b) => b.hours - a.hours)
  const total = period.length * 24, screen = times.filter(a => a.screen).reduce((sum, a) => sum + a.hours, 0)
  const best = period.reduce((a, b) => a.rating > b.rating ? a : b), productive = mean(period, 'productive')
  return `<section class="card" id="pgYear"><div class="heading"><h2>${year === 'all' ? 'All history' : year + ' in review'}</h2><p>${period.length} complete days · ${ledger.fmt(period[0].day)} – ${ledger.fmt(period.at(-1).day)}</p></div>
  <div class="pg-summary"><article><h3>Daily averages</h3><div class="pg-stats">
  ${stat('Productive', number(productive) + ' h')}${stat('Rating', number(mean(period, 'rating')) + '%')}${stat('Sleep', number(mean(period, 'sleep')) + ' h')}${stat('Family', number(mean(period, 'family')) + ' h')}</div></article>
  <article><h3>Period totals</h3><div class="pg-stats">${stat('Productive', number(productive * period.length) + ' h')}${stat('Gaming', number(mean(period, 'gaming') * period.length) + ' h')}${stat('Screen on', number(screen) + ' h')}</div></article></div>
  <p>Screen on includes all activities marked Screen on (${number(screen / total * 100)}% of logged time). Highest rating: ${number(best.rating)}% on ${ledger.fmt(best.day)}.</p>
  <div class="table-scroll"><table class="pg-table"><thead><tr><th>Activity</th><th>Hours</th><th>Share</th></tr></thead><tbody>
  ${times.filter(a => a.hours > 0).map(a => `<tr><th scope="row">${escapeText(a.name)}${bar(a.hours / total)}</th><td>${number(a.hours)}</td><td>${number(a.hours / total * 100)}%</td></tr>`).join('')}
  </tbody><tfoot><tr><th>Total</th><td>${number(total)}</td><td>100%</td></tr></tfoot></table></div></section>${records(period, earned)}`
}
function records(period, earned) {
  const fields = [['Productive hours','productive',' h'],['Day rating','rating','%'],['Focus block','longest',' min'],['Work / Creation','workCreation',' h'],['Learning','learning',' h']]
  return `<section class="card" id="pgRecords"><h2>Personal records</h2><p>Best results in this period. A new record beats every earlier complete day.</p>
  <div class="pg-tiles">${fields.filter(([, key]) => period.some(r => r[key] > 0)).map(([name, key, unit]) => {
    const best = period.reduce((a, b) => a[key] >= b[key] ? a : b)
    const record = !rows.some(r => r.day < best.day && r[key] >= best[key])
    return `<article class="pg-stats">${stat(name, number(best[key]) + unit)}<p>${ledger.fmt(best.day)} · <b class="pg-good">${record ? 'New record' : 'Period best'}</b></p></article>`
  }).join('')}</div></section>
  <section class="card"><h2>Badges earned · ${earned.length}</h2><p>Awards count in the period when you reached the requirement.</p>
  <div class="pg-tiles">${earned.map(b => `<article><b class="pg-good">${b.icon} &nbsp;${b.name}${b.tier ? ' · ' + b.tier : ''}</b><p>× ${number(b.level)} · Latest ${ledger.fmt(b.last)}</p></article>`).join('')}</div></section>`
}

// ---------- requirements (admin accounts) ----------
const guide = [
  ['Immediate gratification','Complete 48 slots for the celebration and daily summary.','overview','pgCheckin'],
  ['Visible progress','See the XP you have earned and the gap to your next level.','overview','pgProfile'],
  ['Achievement','Check the date and count for each award you earned.','achievements','pgEarned'],
  ['Consistency','Follow the day, week, month, quarter, half-year and year of daily inputs.','achievements','pgInputs'],
  ['Competence','Compare personal records with earlier days.','year','pgRecords'],
  ['Curiosity','Explore a finding calculated from your own activity history.','overview','pgFinding'],
  ['Anticipation','Check the latest weekly comparison and the next review date.','overview','pgWeekly'],
  ['Collection','Find the badges still in reach and see what each takes.','achievements','pgRemaining'],
  ['Identity','Choose a uniform and see your medals on the chest.','overview','pgProfile'],
  ['Autonomy','Choose weekly challenges and set qualifying days.','goals','challengeForm'],
  ['Recognition','See a specific accomplishment from the last recorded week.','overview','pgWeekly'],
  ['Meaning','Choose the daily goals that matter to you and track progress.','goals','goalResults']
]
function requirements(values = settings.rules) {
  const field = (key, i, label, min, max = 10000000) => `<label>${label} <input required type="number" id="pg-${key}-${i}" value="${values[key][i]}" min="${min}" max="${max}" step="1" ${!i && key !== 'badges' ? 'readonly' : ''}></label>`
  return `<form id="pgRequirements" class="stack"><div class="pg-grid"><section class="card"><h2>Level requirements</h2><p>Both minimums apply. Set days to zero for XP alone. After the last level, the final XP interval repeats.</p>
  ${thresholds.map((_, i) => `<div class="pg-row"><b>Level ${i + 1}</b><div class="pg-actions">${field('xp', i, 'XP', 0)}${field('days', i, 'Days', 0)}</div></div>`).join('')}</section>
  <section class="card"><h2>Badge requirements</h2><p>Calendar awards always require full calendar periods.</p>
  ${badgeRules().map(([name, , description, , weekly], i) => { const hours = description.startsWith('hours'); return `<div class="pg-row"><div><b>${name}</b><small>${weekly ? 'Per week · ' : ''}${description}</small></div>${field('badges', i, hours ? 'Hours' : 'Days', 1, weekly ? (hours ? (weekly === 'average' ? 24 : 168) : 7) : undefined)}</div>` }).join('')}</section></div>
  <section class="card pg-savebar"><button class="btn primary" type="submit">Save requirements</button><button type="button" class="btn" data-act="defaults">Load defaults</button><span id="pgFeedback" role="status">Applies to your own account.</span></section></form>
  <details class="card"><summary>12 reasons to return</summary><div class="pg-tiles">${guide.map(([name, detail], i) => `<button type="button" class="btn pg-guide" data-jump="${i}"><strong>${name}</strong><small>${detail}</small></button>`).join('')}</div></details>`
}
function saveRequirements(event) {
  event.preventDefault()
  const candidate = { ...settings.rules }
  for (const key of ['xp', 'days', 'badges']) candidate[key] = defaults[key].map((_, i) => el('pg-' + key + '-' + i).valueAsNumber)
  if (!validRules(candidate)) { el('pgFeedback').textContent = 'Increase XP with every level and keep minimum days equal or increasing.'; return }
  settings.rules = candidate
  save()
  el('pgFeedback').textContent = 'Saved · Progress recalculated'
}

// ---------- dialogs ----------
function show(title, body) {
  el('progressMessage').innerHTML = '<h2>' + title + '</h2>' + body
  if (!el('progressDialog').open) el('progressDialog').showModal()
}
function showReview(row) {
  show('Daily review', `<p>${ledger.fmt(row.day)}</p><div class="pg-stats">${stat('Rating', number(row.rating) + '%')}${stat('Productive', row.productive + ' h')}${stat('Sleep', row.sleep + ' h')}${stat('Family', row.family + ' h')}</div>
  <p>Work / Creation · ${row.workCreation} h<br>Learning · ${row.learning} h<br>Longest productive block · ${row.longest} min</p>`)
}
function showGoals(row) {
  const { sleep, codes } = slotCodes()
  const due = ledger.goals.filter(goal => ledger.goalApplies(goal, row.day)).map(goal => {
    const result = ledger.goalOutcome(goal, row.day, sleep, codes.get(goal.activityId))
    const time = n => goal.type === 'wake' ? ledger.goalClock(n) : n + ' min'
    return '<p>' + escapeText(goalName(goal)) + ' · ' + (goal.type === 'wake' ? 'by ' : goal.direction === 'min' ? 'at least ' : 'at most ') + time(goal.target) + ' · ' + (result.actual === null ? '' : time(result.actual) + ' · ') + '<b>' + result.status + '</b></p>'
  }).join('')
  const fallback = '<p>Daily targets from your weekly challenges</p>' + challenges.map(([name, key], i) => active(i) ? '<p>' + name + ' · ' + row[key] + ' h of ' + settings.rules.hours[i] + ' h</p>' : '').join('')
  let earned = ''
  if (!checked(row.day)) {
    settings.checked = [...settings.checked, row.day].sort((a, b) => a - b)
    save()
    render()
    earned = '<p class="pg-gold"><b>+10 XP</b></p>'
  }
  show('Goals', '<p>' + ledger.fmt(row.day) + '</p>' + (due || (ledger.goals.length ? '<p>No goals apply to this day.</p>' : fallback)) + earned)
}
function showExperience(end) {
  const history = rows.filter(r => r.day <= end), xp = experience(history, end)
  show('Experience points', `<p>Through ${ledger.fmt(end)}</p><p>${number(history.length)} complete logs × 50 XP<br>${number(xp.disciplineDays)} complete discipline entries × 20 XP<br>Discipline points (J.R. + Fokus + N.R.) · ${number(xp.points)} XP<br>Daily reviews and goal checks · ${number(xp.reviews)} XP</p>
  <p>Logging all 48 slots also earns the 20 XP daily review. Checking goals earns 10 XP once per complete day. Each discipline point is 1 XP, on top of the 100 XP a day can earn. Ratings, challenges and badges do not change XP. Selecting a past date shows your level at that point.</p>`)
}

// ---------- page ----------
// The overview fills sections of the Dashboard (data-part), so they can be moved, resized and hidden
// like the rest of it. The other tabs take the place of those sections.
const page = el('dashboardView'), root = el('progressContent')
let shownEnd = selected
function render() {
  const year = tab === 'year'
  root.replaceChildren()
  for (const part of page.querySelectorAll('[data-part]')) part.replaceChildren()   // only one copy of each id
  el('dashboardSections').hidden = tab !== 'overview'
  root.hidden = tab === 'overview'
  el('layoutLock').hidden = tab !== 'overview'
  for (const button of document.querySelectorAll('#progressTabs button')) button.setAttribute('aria-pressed', String(button.dataset.tab === tab))
  el('progressDates').hidden = year || tab === 'requirements'
  el('progressYears').hidden = !year || !rows.length
  el('progressDay').min = ledger.iso(Math.min(ledger.first, today))
  el('progressDay').max = ledger.iso(limit)
  el('progressDay').value = ledger.iso(selected)
  el('progressBack').disabled = selected <= ledger.first
  el('progressNext').disabled = selected >= limit
  if (tab === 'requirements') {
    root.innerHTML = requirements()
    el('pgRequirements').onsubmit = saveRequirements
    return
  }
  if (year) {
    const years = [...new Set(rows.map(r => ledger.date(r.day).getUTCFullYear()))].reverse()
    if (reviewYear !== 'all' && !years.includes(reviewYear)) reviewYear = years[0] ?? 'all'
    el('progressYears').innerHTML = [...years, 'all'].map(y => `<option value="${y}" ${reviewYear === y ? 'selected' : ''}>${y === 'all' ? 'All history' : y}</option>`).join('')
  }
  const oneYear = year && reviewYear !== 'all'
  const since = oneYear ? Date.UTC(reviewYear, 0, 1) / 86400000 : -Infinity
  const end = year ? Math.min(ledger.latest, oneYear ? Date.UTC(reviewYear, 11, 31) / 86400000 : ledger.latest) : selected
  const history = rows.filter(r => r.day <= end), row = history.find(r => r.day === selected)
  const track = inputTrack(history, end, since), badges = badgeStats(history, end, since)
  // The first five badges are tiers of one award: show the highest earned and the next one.
  const tiers = badges.slice(0, 5), highest = tiers.findLast(b => b.level), next = tiers.find(b => !b.level)
  const pins = [highest, ...badges.slice(5), track].filter(b => b?.level)
  shownEnd = end
  const level = levelCard(experience(history, end).total, history.length, end)
  if (tab === 'overview') {
    const parts = { level, checkin: daily(row), consistency: calendar(history), goalBalance: goalRadar(),
      challenges: weekCard(history.filter(r => r.day >= bounds(selected, 1)[0])), sevenDays: recap(history), weekReview: weeklyReport(history) }
    for (const [name, html] of Object.entries(parts)) page.querySelector(`[data-part=${name}]`).innerHTML = html
  } else root.innerHTML = level + (year ? annualReport(reviewYear, pins) : milestones(track) + awards(badges.filter((b, i) => i >= 5 || b === next || b === highest)))
  mountExplorer(pins, !arrived)
  arrived = true
}
function pick(day) { selected = day; render() }
page.addEventListener('click', event => {
  const target = event.target.closest('[data-act],[data-date],[data-jump]')
  if (!target) return
  const { act, date, jump } = target.dataset
  if (date !== undefined) { pick(Number(date)); page.querySelector('.picked')?.focus({ preventScroll: true }); return }
  if (jump !== undefined) {
    const [, , page, id] = guide[Number(jump)]
    if (page === 'goals') location.hash = '#goals'
    else { tab = page; if (id === 'pgCheckin') selected = Math.min(limit, ledger.latest); render() }
    setTimeout(() => {
      const node = el(id)
      node?.scrollIntoView({ block: 'center' })
      node?.classList.add('pg-spotlight')
      setTimeout(() => node?.classList.remove('pg-spotlight'), 2500)
    }, 60)
    return
  }
  const row = rows.find(r => r.day === selected)
  if (act === 'entry') ledger.openDay(selected)
  if (act === 'review' && row) showReview(row)
  if (act === 'goals' && row) showGoals(row)
  if (act === 'xp') showExperience(shownEnd)
  if (act === 'defaults') { root.innerHTML = requirements(defaults); el('pgRequirements').onsubmit = saveRequirements }
})
el('progressTabs').addEventListener('click', event => {
  if (!event.target.dataset.tab) return
  tab = event.target.dataset.tab
  render()
})
el('progressYears').addEventListener('change', event => { reviewYear = event.target.value === 'all' ? 'all' : Number(event.target.value); render() })
el('progressDay').addEventListener('change', event => {
  const value = ledger.parse(event.target.value)
  pick(value >= ledger.first && value <= limit ? value : selected)
})
el('progressBack').addEventListener('click', () => pick(selected - 1))
el('progressNext').addEventListener('click', () => pick(selected + 1))
el('progressToday').addEventListener('click', () => pick(today))
el('progressLatest').addEventListener('click', () => pick(ledger.latest))
el('closeProgressDialog').addEventListener('click', () => el('progressDialog').close())
el('progressTabs').querySelector('[data-tab=requirements]').hidden = !ledger.isAdmin

// ---------- every point of the star graph, edited on the Goals page ----------
const goalWeek = goal => Math.round(goal.target * goalDays[goal.schedule] / 6) / 10   // hours, to one decimal
function renderStarGoals() {
  const field = (id, name, value, unit, max, step, min = step) => `<label><input type="number" required id="${id}" aria-label="${escapeText(name)}, ${unit}" min="${min}" max="${max}" step="${step}" value="${value}"> ${unit}</label>`
  const row = (name, about, control) => `<div class="pg-row"><div><b>${escapeText(name)}</b><small>${escapeText(about)}</small></div><div class="pg-actions">${control}</div></div>`
  const own = ledger.goals.map((goal, i) => {
    const name = goalName(goal), days = goalDays[goal.schedule], edit = `<button class="btn" type="button" data-goal="${i}" aria-label="Edit ${escapeText(name)}">Edit</button>`
    if (goal.type === 'wake') return row(name, 'By ' + ledger.goalClock(goal.target) + ' on ' + days + ' days a week', edit)
    return row(name, (goal.direction === 'min' ? 'At least' : 'At most') + ', over ' + days + ' days a week', edit + field('starGoal' + i, name, goalWeek(goal), 'hours / week', 24 * days, .1, goal.direction === 'min' ? .1 : 0))
  })
  const weekly = ledger.goals.length ? [] : challenges.map(([name], i) => active(i) ? row(name, 'Total time in a week', field('starChallenge' + i, name, challengeWeek(i), 'hours / week', 168, .5)) : '')
  el('starRows').innerHTML = [
    row('Work / Creation', 'Work and Creation together', field('starWork', 'Work / Creation', workWeek(), 'hours / week', 168, .5)), ...own, ...weekly,
    row('Discipline', 'J.R. + Focus + N.R., the average of a day', field('starDiscipline', 'Discipline', settings.star.disciplinePoints, 'points / day', 1000, 1)),
    row('Time log', 'Days with all 48 slots filled', field('starTimeLog', 'Time log', settings.star.timeLog, 'days / week', 7, 1))
  ].join('')
  el('starStatus').textContent = ''
}
el('starForm').addEventListener('submit', event => {
  event.preventDefault()
  // An untouched target keeps following its weekly challenge.
  const hours = (id, current, shown) => { const value = el(id)?.valueAsNumber; return value === undefined || value === shown ? current : value }
  const { star } = settings
  const next = {
    workWeek: hours('starWork', star.workWeek, workWeek()),
    challengeWeeks: star.challengeWeeks.map((week, i) => hours('starChallenge' + i, week, challengeWeek(i))),
    disciplinePoints: el('starDiscipline').valueAsNumber, timeLog: el('starTimeLog').valueAsNumber
  }
  if (![next.workWeek, ...next.challengeWeeks].every(week => week === null || starHours(week)) || !starPoints(next.disciplinePoints) || !starDays(next.timeLog)) { el('starStatus').textContent = 'Use half-hour steps, whole points and 1 to 7 days.'; return }
  settings.star = next
  // A goal of the person's own is stored per day, in whole minutes.
  ledger.goals.forEach((goal, i) => {
    const week = el('starGoal' + i)?.valueAsNumber
    if (week !== undefined && week !== goalWeek(goal)) goal.target = Math.max(goal.direction === 'min' ? 1 : 0, Math.round(week * 60 / goalDays[goal.schedule]))
  })
  save()
  ledger.renderGoals()
  el('starStatus').textContent = 'Saved. The star graph uses these targets.'
})

// ---------- weekly challenges, edited on the Goals page ----------
function renderChallenges() {
  el('challengeRows').innerHTML = challenges.map(([name], i) => `<div class="pg-row"><label class="weekday-option"><input id="challenge${i}" type="checkbox" ${active(i) ? 'checked' : ''}> <b>${name}</b></label>
  <div class="pg-actions"><label>Hours / day <input type="number" required id="challengeHours${i}" min=".5" max="24" step=".5" value="${settings.rules.hours[i]}"></label>
  <label>Days / week <input type="number" required id="challengeDays${i}" min="1" max="7" value="${settings.rules.frequency[i]}"></label></div></div>`).join('')
  el('challengeStatus').textContent = ''
}
el('challengeForm').addEventListener('submit', event => {
  event.preventDefault()
  const candidate = { ...settings.rules, hours: challenges.map((_, i) => el('challengeHours' + i).valueAsNumber), frequency: challenges.map((_, i) => el('challengeDays' + i).valueAsNumber) }
  if (!validRules(candidate)) { el('challengeStatus').textContent = 'Use half-hour steps and 1 to 7 days.'; return }
  settings.rules = candidate
  settings.enabled = challenges.map((_, i) => el('challenge' + i).checked)
  save()
  renderStarGoals()
  el('challengeStatus').textContent = 'Weekly challenges saved.'
})

return {
  settings,
  renderChallenges,
  renderStarGoals,
  open(section) { if (section) tab = 'overview'; refresh(); render() },
  // One day's result, for the "day fully logged" message. Progress then opens on that day.
  day(day) {
    refresh()
    selected = day
    tab = 'overview'
    const row = rows.find(r => r.day === day), history = rows.filter(r => r.day <= limit)
    const level = levelFor(experience(history, limit).total, history.length)
    return { ...row, xp: 50 + bonus(day) + (discipline(day) ? 20 : 0) + disciplinePoints(ledger.focus(), day), level: level.level, xpLeft: level.xpLeft, daysLeft: level.daysLeft }
  }
}
}
