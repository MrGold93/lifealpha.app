// Comments on the staging site: point at a section, write what should change.
// app.html loads this file on staging only. Comments are saved with the account's own ledger record
// (field `comments`), so only the person who wrote them can read them.
const PART = '.card,.exec-block,.exec-tile,.pg-hero,.hero,.report-heading,.quote-banner,.stat,.sidebar,main article';
const OWN = '#commentBar,#commentPanel,#commentDialog,#commentPins';
const STYLE = `
#commentBar{position:fixed;right:112px;bottom:38px;z-index:60;display:flex;border-radius:999px;box-shadow:0 6px 20px #0004}
#commentBar button{min-height:38px;padding:8px 15px;border:0;background:#b4462a;color:#fff;font-size:12px;font-weight:650}
#commentBar button:first-child{border-radius:999px 0 0 999px}#commentBar button:last-child{border-radius:0 999px 999px 0;border-left:1px solid #ffffff55}
#commentBar button:hover{background:#963820}
#commentPanel{position:fixed;right:16px;bottom:88px;z-index:60;width:min(380px,calc(100vw - 32px));max-height:min(560px,calc(100dvh - 130px));overflow:auto;box-shadow:0 12px 36px #0005}
.comment-item{padding:11px 0;border-top:1px solid var(--line)}.comment-item p{margin:4px 0 7px;white-space:pre-wrap;overflow-wrap:anywhere}
.comment-item.fixed>p:not(.comment-reply){opacity:.65}.comment-item .btn{min-height:28px;padding:3px 8px}
.comment-reply{padding-left:9px;border-left:3px solid #2f7d59;font-size:12px}
#commentPins{position:absolute;left:0;top:0;z-index:15}
#commentPins button{position:absolute;display:grid;place-items:center;width:26px;height:26px;padding:0;border:2px solid #fff;border-radius:50% 50% 50% 4px;background:#b4462a;color:#fff;font-size:11px;font-weight:700;box-shadow:0 2px 6px #0005}
#commentPins button.fixed{background:#2f7d59}
body.commenting :is(${PART}){cursor:crosshair}body.commenting .comment-target{outline:3px solid #d9683f!important;outline-offset:3px}
#commentDialog textarea{display:block;width:100%;margin-top:12px;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink);font:inherit;resize:vertical}
@media(max-width:740px){#commentBar{right:auto;left:16px;bottom:56px}#commentPanel{bottom:106px}}
@media print{#commentBar,#commentPanel,#commentPins{display:none!important}}`;

const visible = node => node.getClientRects().length > 0;
const make = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const action = (textContent, onclick, className = 'btn') => make('button', { type: 'button', textContent, onclick, className });

// Where the person is: the page name, and the tab within Progress.
function currentPage() {
  const name = document.querySelector('#layoutNav a.current .nav-label')?.textContent.trim() || 'Dashboard';
  const tab = document.getElementById('progressView').hidden ? null : document.querySelector('#progressTabs [aria-pressed=true]');
  return { hash: location.hash || '#breakdown', tab: tab?.dataset.tab || '', page: tab ? name + ' · ' + tab.textContent : name };
}
function describe(node) {
  if (!node) return { id: '', section: 'Whole page' };
  if (node.matches('.sidebar')) return { id: '', section: 'Menu' };
  const heading = node.querySelector('h1,h2,h3,.label,.exec-tile-label,.quote-label');
  return { id: node.id, section: (heading?.textContent || node.id || 'Section').trim().replace(/\s+/g, ' ').slice(0, 80) };
}
function locate(comment) {
  const here = currentPage();
  if (comment.section !== 'Menu' && (comment.hash !== here.hash || comment.tab !== here.tab)) return null;
  if (comment.id) { const node = document.getElementById(comment.id); return node && visible(node) ? node : null; }
  return [...document.querySelectorAll(PART)].find(node => visible(node) && !node.closest(OWN) && !node.id && describe(node).section === comment.section)
    || (comment.section === 'Menu' ? document.querySelector('.sidebar') : null);
}

export async function mountComments(be, uid) {
  const read = record => { try { const list = JSON.parse(record?.comments || '[]'); return Array.isArray(list) ? list : []; } catch { return []; } };
  let comments = read(await be.loadLedger(uid)), picking = false, target = null, draft = null;

  document.head.append(make('style', { textContent: STYLE }));
  const start = action('Comment', () => setPicking(!picking), ''), count = action('', () => { panel.hidden = !panel.hidden; renderPanel(); }, '');
  const bar = make('div', { id: 'commentBar' }, start, count);
  const panel = make('section', { id: 'commentPanel', className: 'card', hidden: true });
  const pins = make('div', { id: 'commentPins' });
  const title = make('h2'), text = make('textarea', { rows: 5, maxLength: 2000, required: true, placeholder: 'What should change here?' });
  text.setAttribute('aria-label', 'Comment');
  const error = make('p', { className: 'message' }); error.setAttribute('role', 'status');
  const form = make('form', { className: 'dialog-inner' }, title, text, error,
    make('div', { className: 'dialog-footer' }, action('Cancel', () => dialog.close()), make('button', { type: 'submit', className: 'btn primary', textContent: 'Save comment' })));
  const dialog = make('dialog', { id: 'commentDialog' }, form);
  document.body.append(pins, panel, bar, dialog);

  // Read the saved list again before each change, so a second tab or a reply is not overwritten.
  async function change(edit) {
    const next = edit(read(await be.loadLedger(uid)));
    await be.saveLedger(uid, { comments: JSON.stringify(next) });
    comments = next;
    render();
  }
  function setPicking(on) {
    picking = on;
    document.body.classList.toggle('commenting', on);
    start.textContent = on ? 'Click a section · Cancel' : 'Comment';
    target?.classList.remove('comment-target'); target = null;
    if (on) panel.hidden = true;
  }
  function write(comment) {
    draft = comment;
    title.textContent = comment.page + ' · ' + comment.section;
    text.value = comment.text || ''; error.textContent = '';
    dialog.showModal(); text.focus();
  }
  function openComment(comment) {
    if (comment.section !== 'Menu') location.hash = comment.hash;
    setTimeout(() => {
      if (comment.tab) document.querySelector(`#progressTabs [data-tab="${CSS.escape(comment.tab)}"]`)?.click();
      const node = locate(comment);
      node?.scrollIntoView({ block: 'center' });
      node?.classList.add('comment-target'); document.body.classList.add('commenting');
      setTimeout(() => { node?.classList.remove('comment-target'); if (!picking) document.body.classList.remove('commenting'); }, 1800);
    }, 120);
  }
  function renderPanel() {
    const list = [...comments].sort((a, b) => Boolean(a.fixed) - Boolean(b.fixed) || b.at - a.at);
    panel.replaceChildren(
      make('div', { className: 'heading' }, make('h2', { textContent: 'Comments' }), action('Close', () => { panel.hidden = true; }, 'btn quiet')),
      make('p', { className: 'small', textContent: 'When you are ready, write “fix my comments” in the project thread.' }),
      make('div', { className: 'buttons', style: 'margin:10px 0' }, action('Comment on this whole page', () => write({ ...currentPage(), ...describe(null) })),
        action('Copy all', async event => {
          const lines = comments.filter(c => !c.fixed).map((c, i) => `${i + 1}. ${c.page} · ${c.section}: ${c.text}`).join('\n');
          try { await navigator.clipboard.writeText(lines); event.target.textContent = 'Copied'; } catch { event.target.textContent = 'Copying is blocked'; }
        })),
      ...list.map(comment => make('div', { className: 'comment-item' + (comment.fixed ? ' fixed' : '') },
        make('strong', { textContent: (comment.fixed ? '✓ Fixed · ' : '') + comment.page + ' · ' + comment.section }),
        make('p', { textContent: comment.text }),
        ...(comment.reply ? [make('p', { className: 'comment-reply', textContent: comment.reply })] : []),
        make('div', { className: 'buttons' }, action('Show', () => openComment(comment)), action('Edit', () => write(comment)),
          comment.fixed ? action('Reopen', () => change(all => all.map(c => c.key === comment.key ? { ...c, fixed: false } : c)).catch(report)) : '',
          action('Delete', () => { if (confirm('Delete this comment?')) change(all => all.filter(c => c.key !== comment.key)).catch(report); }, 'btn quiet')))),
      ...(list.length ? [] : [make('p', { className: 'small', textContent: 'No comments yet. Press Comment, then click the section you mean.' })]));
  }
  const report = () => { panel.prepend(make('p', { className: 'message', textContent: 'Not saved. Check your connection and try again.' })); };
  // Pins sit above the page instead of inside it, because sections are redrawn often.
  let drawn = '';
  function placePins() {
    const spots = new Map();
    for (const comment of comments) {
      const node = locate(comment);
      if (node) spots.set(node, [...(spots.get(node) || []), comment]);
    }
    const places = [...spots].map(([node, list]) => { const box = node.getBoundingClientRect(); return { list, x: Math.round(box.left + scrollX + box.width - 34), y: Math.round(box.top + scrollY - 10) }; });
    const key = JSON.stringify(places);
    if (key === drawn) return;
    drawn = key;
    pins.replaceChildren(...places.map(({ list, x, y }) => {
      const open = list.filter(c => !c.fixed).length, pin = action(open ? String(open) : '✓', () => { panel.hidden = false; renderPanel(); }, open ? '' : 'fixed');
      pin.style.left = x + 'px'; pin.style.top = Math.max(0, y) + 'px';
      pin.title = list.map(c => c.text).join('\n'); pin.setAttribute('aria-label', list.length + ' comments on ' + list[0].section);
      return pin;
    }));
  }
  function render() {
    const open = comments.filter(c => !c.fixed).length;
    count.textContent = String(open); count.setAttribute('aria-label', open + ' open comments. Show the list.');
    if (!panel.hidden) renderPanel();
    placePins();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const save = form.querySelector('[type=submit]'), value = text.value.trim();
    if (!value) return;
    save.disabled = true;
    try {
      await change(all => draft.key ? all.map(c => c.key === draft.key ? { ...c, text: value } : c) : [...all, { ...draft, text: value, key: crypto.randomUUID(), at: Date.now() }]);
      dialog.close();
    } catch { error.textContent = 'Not saved. Check your connection and try again.'; }
    save.disabled = false;
  });
  const partAt = event => event.target.closest?.(OWN) ? null : event.target.closest?.(PART);
  document.addEventListener('pointerover', event => {
    if (!picking) return;
    target?.classList.remove('comment-target');
    target = partAt(event);
    target?.classList.add('comment-target');
  });
  // While picking, a click chooses a section instead of using the page.
  for (const type of ['pointerdown', 'mousedown', 'click']) addEventListener(type, event => {
    if (!picking || event.target.closest?.('#commentBar,#commentPanel')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const node = partAt(event);
    if (type === 'click' && node) { setPicking(false); write({ ...currentPage(), ...describe(node) }); }
  }, true);
  addEventListener('keydown', event => { if (picking && event.key === 'Escape') setPicking(false); });
  setInterval(placePins, 700);
  render();
}
