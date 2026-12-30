// Staging only. Reviews are private drafts. No release permissions or production writes.
(() => {
  if (location.hostname !== 'staging.lifealpha.app' || window.top !== window) return
  const targets = {
    196: ['breakdown', 'Compare your dashboard figures and today’s focus.','#today'],
    197: ['breakdown', 'Switch between the compact and large character.','#level'],
    198: ['insights', 'Try the five tabs and Everything.','#insightParts'],
    202: ['/', 'Review the headline and scroll through the sections.','.hero h1'],
    203: ['insights', 'Switch tabs and check the character stays at the top.','#summaryCharacter'],
    204: ['/', 'Play the film beside the headline.','#tour'],
    205: ['breakdown', 'Add a personal goal in Goals. Check that the other weekly goals still appear on the Dashboard.', '#goalBalance']
  }
  const host = document.createElement('div')
  host.id = 'stagingReviews'
  host.translate = false
  const root = host.attachShadow({mode:'open'})
  root.innerHTML = `<style>
    :host{display:block;height:64px;color-scheme:dark}
    *{box-sizing:border-box}
    dialog,.dock{font:14px/1.5 system-ui,sans-serif;color:#f2faf7;background:#10231f;border:1px solid #416058;box-shadow:0 6px 32px #0005}
    .dock{position:fixed;bottom:calc(8px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:10001;display:flex;align-items:center;gap:12px;padding:5px 6px 5px 15px;border-radius:26px;white-space:nowrap;max-width:96vw}
    strong{color:#ffca91;font-size:11px;letter-spacing:1px}
    button{cursor:pointer;color:inherit;background:#203d36;border:1px solid #406258;border-radius:10px;padding:9px 13px;font:600 13px system-ui}
    button:hover{border-color:#b3f2cc}button:disabled{opacity:.5;cursor:default}
    .primary{background:#b3f2cc;color:#0c251d;border-color:transparent}.dock button{border-radius:24px}
    dialog{margin:auto auto 0;width:min(940px,100%);max-width:100%;padding:0;border-radius:20px 20px 0 0;max-height:80dvh}
    dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#03120f75}
    header,footer,.actions,summary{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    header,footer{padding:14px 20px;background:#162e28}footer{padding-bottom:calc(14px + env(safe-area-inset-bottom))}
    h2{margin:0 auto 0 0;font-size:19px}main{overflow:auto;overscroll-behavior:contain;padding:0 20px}
    details{border-top:1px solid #37534c;padding:12px 0}summary{cursor:pointer;font-weight:650;list-style:none}summary:before{content:'+';color:#b3f2cc}details[open] summary:before{content:'−'}
    span,p,small{color:#b6cdc6}small{font-size:13px;margin-left:auto}p{margin:10px 0}b{color:#b3f2cc}
    textarea{width:100%;padding:10px;font:inherit;color:white;background:#091915;border:1px solid #56746c;border-radius:10px;margin:10px 0}
    footer span{flex:1;font-size:12px;min-width:145px}.cancel{color:#ffbcad}
    @media(max-width:760px){.dock{bottom:calc(73px + env(safe-area-inset-bottom))}main,header,footer{padding-inline:13px}summary small{margin-left:20px}summary b{flex:1}button{padding:8px 10px}:host{height:120px}}
    @media print{.dock,dialog{display:none!important}:host{height:0}}
  </style>
  <div class="dock"><strong>STAGING</strong><button class="primary">Review changes</button></div>
  <dialog aria-label="Review changes"><header><h2>Review changes</h2><button>Back to preview</button></header>
  <main><p id="intro">Checking for updates…</p><div id="list"></div><textarea hidden readonly aria-label="Review to copy"></textarea></main>
  <footer><span role="status">Saved on this browser only. Copy your decisions into our chat to submit them. Nothing goes live here.</span><button class="primary" disabled>Copy decisions</button></footer></dialog>`
  document.body.append(host)
  const style = document.createElement('style')
  style.textContent = '#envBanner{display:none!important}'
  document.head.append(style)
  const $ = sel => root.querySelector(sel)
  const dialog = $('dialog'), dock = $('.dock button'), copy = $('footer button'), status = $('footer span')
  const template = status.textContent
  let selected = '', items = []
  try { selected = sessionStorage.getItem('previewItem') || '' } catch {}
  dock.onclick = () => {
    dialog.showModal()
    const active = $('details[open]')
    if (active) active.scrollIntoView({block:'nearest'})
  }
  $('header button').onclick = () => dialog.close()
  style.textContent += `
    [data-review-target]{outline:3px solid #ffc763!important;outline-offset:3px;box-shadow:0 0 0 7px #173a32aa!important;scroll-margin-block:90px}
  `
  let pending, clearMark
  function jump(selector) {
    clearInterval(pending)
    clearTimeout(clearMark)
    const reset = () => {
      document.querySelector('[data-review-target]')?.removeAttribute('data-review-target')
      dock.textContent = 'Review #' + selected + ' · All edits'
    }
    reset()
    // The demo tour otherwise scrolls back to its own step for two seconds.
    if (new URLSearchParams(location.search).has('demo')) {
      document.querySelector('#demoGuideBox .guide-skip')?.click()
      try {sessionStorage.setItem('lifealpha-demo-guide','closed')} catch {}
    }
    if (!selector) {window.scrollTo(0,0);return}
    let tries = 0, last, stable = 0
    pending = setInterval(() => {
      const el = document.querySelector(selector)
      const rect = el?.getBoundingClientRect()
      const pos = rect && [rect.top,rect.height,rect.width].join(',')
      stable = last === pos ? stable+1 : 0
      last = pos
      if (++tries > 100) {
        clearInterval(pending)
        dock.textContent = 'Section hidden · Review #' + selected
        return
      }
      if (!rect?.height || !rect.width || stable < 2 || el.closest('[hidden]')) return
      clearInterval(pending)
      el.setAttribute('data-review-target','')
      el.scrollIntoView({block:rect.height > innerHeight - 200 ? 'start':'center',behavior:'instant'})
      clearMark = setTimeout(reset,5500)
    },100)
  }
  function visit(item, page, anchor) {
    selected = item.id
    try {sessionStorage.setItem('previewItem',selected)} catch {}
    dialog.close()
    const demo = location.pathname !== '/app.html' || new URLSearchParams(location.search).has('demo')
    const url = page === '/' ? '/' : '/app.html' + (demo?'?demo':'') + '#' + page
    const next = new URL(url,location.href)
    if (next.pathname === location.pathname && next.search === location.search) {
      if (next.hash !== location.hash) location.hash = next.hash
      jump(anchor)
      return
    }
    next.searchParams.set('review',item.id)
    if (anchor === '#challengeForm') next.searchParams.set('part','weekly')
    if (anchor === '#addGoal') next.searchParams.set('part','add')
    location.assign(next.href)
  }
  const route = new URL(location.href)
  const review = route.searchParams.get('review')
  if (Object.hasOwn(targets,review)) {
    selected = review
    const part = route.searchParams.get('part')
    route.searchParams.delete('review')
    route.searchParams.delete('part')
    history.replaceState(history.state,'',route.href.replace('?demo=', '?demo'))
    jump(review==='205' && location.hash==='#goals' ? (part==='add'?'#addGoal':'#challengeForm') : targets[review][2])
  }
  function refresh() {
    copy.disabled = !items.some(i=>i.result)
    $('main>textarea').hidden = true
    for (const i of items) i.label.textContent = i.result?.action || 'Pending'
  }
  function render(item) {
    const [page,hint,anchor] = targets[item.id] || ['breakdown','Inspect the update on staging.']
    const row = document.createElement('details')
    row.name = 'changes'
    row.open = selected === item.id || (!selected && item === items[0])
    row.innerHTML = `<summary><span></span><b></b><small></small></summary><p></p><div class="actions"></div><p></p><textarea hidden maxlength="3000" rows="3" aria-label="Review note"></textarea><div class="actions"></div>`
    row.querySelector('span').textContent = '#' + item.id
    row.querySelector('b').textContent = item.title
    row.querySelector('p').textContent = item.body
    row.querySelectorAll('p')[1].textContent = hint
    item.label = row.querySelector('small')
    const input = row.querySelector('textarea')
    const [links,buttons] = row.querySelectorAll('.actions')
    function add(group,name,fn,cls='') {
      const button = document.createElement('button')
      button.textContent = name
      button.className = cls
      button.onclick = fn
      group.append(button)
    }
    add(links,'View ' + ({breakdown:'Dashboard',insights:'Insights','/':'home page'})[page],()=>visit(item,page,anchor),'primary')
    if (item.id === '205') add(links,'View Goals',()=>visit(item,'goals','#challengeForm'))
    if (item.id === '205') add(links,'View Add goal',()=>visit(item,'goals','#addGoal'))
    function save(action,note='') {
      const value = action ? {action,note} : null
      try {
        if (value) localStorage.setItem(item.key, JSON.stringify(value))
        else localStorage.removeItem(item.key)
      } catch { status.textContent = 'Browser storage unavailable. Decision was not saved.';return }
      item.result = value
      status.textContent = template
      refresh()
      controls()
    }
    function controls(mode) {
      buttons.replaceChildren()
      input.value = item.result?.note || ''
      input.hidden = !mode && !input.value
      input.readOnly = !mode
      if (mode) {
        input.placeholder = mode === 'Request edit' ? 'What should change?' : 'Leave a comment'
        input.focus()
        add(buttons,'Save',()=>{if(input.value.trim()) save(mode,input.value.trim());else input.focus()},'primary')
        add(buttons,'Discard',()=>controls())
        return
      }
      for (const [label,action,cls] of [['Approve','Approved','primary'],['Cancel update','Cancelled','cancel']]) {
        add(buttons,label,()=>{
          if (confirm(label + ' #' + item.id + ' — ' + item.title + '? This replaces your previous decision. Copy decisions to share it.')) save(action,item.result?.note)
        },cls)
      }
      for (const label of ['Request edit','Comment']) add(buttons,label,()=>controls(label))
      if (item.result) add(buttons,'Reset',()=>save(null))
    }
    controls()
    $('#list').append(row)
  }
  copy.onclick = async () => {
    const message = 'LifeAlpha staging review · Only explicitly approved changes may go live. Hold any missing dependencies.\n' +
      items.filter(i=>i.result).map(i=>'#'+i.id+' '+i.title+' — '+i.result.action+(i.result.note?'\nNote: '+i.result.note:'')).join('\n')
    try {await navigator.clipboard.writeText(message);status.textContent = 'Copied. Paste into our chat to submit your decisions.'}
    catch {const field = $('main>textarea');field.hidden=false;field.value=message;field.select();status.textContent='Copy the selected text and paste it into our chat.'}
  }
  async function versions(url) {
    const r = await fetch(url,{cache:'no-store',credentials:'omit'})
    if (!r.ok) throw Error()
    const rows = (await r.text()).split(/\r?\n/).filter(s=>/^\d+ \| /.test(s))
    if (!rows.length) throw Error()
    return rows
  }
  Promise.all([versions('/versions.txt'),versions('https://lifealpha.app/versions.txt')]).then(([preview,live])=>{
    const released = new Set(live.map(line=>line.split(' ')[0]))
    items = preview.reverse().map(line=>{
      const [id,date,title,...rest] = line.split(' | ')
      const key = 'lifealpha.review.v1.'+line
      let result
      try {result=JSON.parse(localStorage.getItem(key))} catch {}
      return {id,title,key,result,body:rest.join(' | ')}
    }).filter(i=>!released.has(i.id))
    if (!items.some(i=>i.id===selected)) selected=''
    dock.textContent = selected ? 'Review #'+selected+' · All edits' : 'Review changes · '+items.length
    $('#intro').textContent = items.length ? 'All pending edits appear together on staging. Open an edit to inspect it. Each decision applies to that edit only.' : 'No pending edits.'
    items.forEach(render)
    refresh()
  }).catch(()=>{$('#intro').textContent='Could not compare staging with the live site. Reload to try again.'})
})()
