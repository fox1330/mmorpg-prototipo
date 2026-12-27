// Aviso no alto da tela (problema com o aparelho): showNotice('texto', { button, act, stay })
let el = null, timer = 0;
export function showNotice(text, { button = '', act = null, stay = false, time = 9000 } = {}) {
  if (!el) {
    el = document.createElement('div'); el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);z-index:9999;max-width:min(520px,86vw);display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:6px;background:rgba(13,15,20,.94);border:1px solid #c9a24a;color:#f1ece0;font:600 14px/1.4 system-ui,sans-serif';
    document.body.appendChild(el);
  }
  clearTimeout(timer); el.textContent = ''; el.style.display = 'flex'; el.append(Object.assign(document.createElement('span'), { textContent: text }));
  if (button) { const b = Object.assign(document.createElement('button'), { textContent: button, onclick: () => { el.style.display = 'none'; act?.(); } }); b.style.cssText = 'min-height:40px;padding:0 16px;border:0;border-radius:4px;background:#c9a24a;color:#14161b;font:700 14px system-ui,sans-serif;cursor:pointer'; el.append(b); }
  if (!stay) timer = setTimeout(() => { el.style.display = 'none'; }, time);
}
