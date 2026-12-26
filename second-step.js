// The second step at sign-in: a code of six digits from an authenticator app.
// askCode shows the field for it and gives the code to `check`, which throws when it is wrong. Closing it stops the sign-in quietly.
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), text ? { textContent: text } : {}, props);
export function askCode(check) {
  return new Promise((resolve, reject) => {
    const dialog = el('dialog', '', { id: 'codeDialog' }), form = el('form', '', { className: 'dialog-inner' }), label = el('label', 'Code from your authenticator app'), note = el('p', '', { className: 'small' }), foot = el('div', '', { className: 'dialog-footer' });
    const input = el('input', '', { id: 'codeInput', inputMode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6}', maxLength: 6, required: true }), stop = el('button', 'Cancel', { type: 'button', className: 'btn' }), go = el('button', 'Continue', { className: 'btn primary' });
    const head = el('h2', 'Second step', { id: 'codeTitle' });
    dialog.setAttribute('aria-labelledby', 'codeTitle'); note.setAttribute('role', 'status'); label.style.cssText = 'display:grid;gap:6px'; input.style.cssText = 'font:600 24px/1.4 ui-monospace,monospace;letter-spacing:.3em;padding:8px 12px;width:100%;box-sizing:border-box';
    label.append(input); foot.append(stop, go); form.append(head, label, note, foot); dialog.append(form); document.body.append(dialog);
    let answer = null;
    stop.onclick = () => dialog.close();
    dialog.onclose = () => { dialog.remove(); if (answer) resolve(answer.value); else reject(Object.assign(new Error('stopped'), { code: 'auth/popup-closed-by-user' })); };
    form.onsubmit = async event => {
      event.preventDefault(); go.disabled = true; note.textContent = 'Checking…';
      try { answer = { value: await check(input.value) }; dialog.close(); }
      catch (error) {
        if (error.code !== 'auth/invalid-verification-code') { dialog.onclose = () => dialog.remove(); dialog.close(); return reject(error); }
        note.textContent = 'That code is not right. Wait for the next one and try again.'; input.select(); go.disabled = false;
      }
    };
    dialog.showModal(); input.focus();
  });
}
