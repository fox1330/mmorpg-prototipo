// ---------------------------------------------------------------------------
// Caixa de conversa (só navegador): nome e papel do NPC, texto que aparece aos poucos e as opções do jogador.
// Só desenha e avisa; quem decide o que é dito é o motor (engine.js). Todo texto entra por textContent.
//   const box = createTalkBox({ onPick(i), onAdvance(), onClose() })
//   box.show({ name, role, text, title, sub, options })   box.hide()
//   box.setOptions(options)   troca só as opções (o texto fica)
//   box.key(code) → true se a tecla era da conversa
// Teclas: 1–6 (ou o teclado numérico) escolhem · setas + Enter/E · E ou clique completa o texto e segue · Esc sai
// A caixa é criada na primeira conversa: o servidor usa npcs.js com um documento de mentira e nunca chega aqui.
// ---------------------------------------------------------------------------
const CSS = `
  .talkbox { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 9; width: min(700px, 94vw); box-sizing: border-box; display: none;
    padding: 20px 22px 12px; color: #f1ece0; font: 16px/1.5 'Segoe UI', system-ui, sans-serif; text-align: left; cursor: default;
    background: linear-gradient(180deg, rgba(20,22,29,.94), rgba(11,12,16,.96)); border: 1px solid var(--gold, #d9b45c); border-radius: 6px;
    box-shadow: 0 0 0 3px rgba(10,12,16,.7), 0 14px 40px rgba(0,0,0,.55); touch-action: pan-y; }
  .talkbox.on { display: block; animation: talkin .16s ease-out; }
  @keyframes talkin { from { opacity: 0; transform: translate(-50%, 8px); } }
  .talkbox .who { position: absolute; left: 18px; top: -15px; max-width: calc(100% - 80px); display: flex; align-items: baseline; gap: 9px; padding: 3px 15px 4px; white-space: nowrap; overflow: hidden;
    background: linear-gradient(180deg, #2a2d36, #15171d); border: 1px solid var(--gold, #d9b45c); border-radius: 3px; }
  .talkbox .who b { font: 700 14.5px 'Segoe UI', system-ui, sans-serif; color: var(--gold2, #f3dc9a); }
  .talkbox .who span { font: 500 12px 'Segoe UI', system-ui, sans-serif; color: #cfc8b6; overflow: hidden; text-overflow: ellipsis; }
  .talkbox .x { position: absolute; right: 6px; top: 5px; width: 30px; height: 30px; padding: 0; border: 0; background: none; color: #cfc8b6; font: 600 15px system-ui; cursor: pointer; opacity: .6; }
  .talkbox .x:hover { opacity: 1; }
  .talkbox .ttl { margin: 0 26px 3px 0; color: #ffd76a; font: 700 13px 'Segoe UI', system-ui, sans-serif; letter-spacing: .3px; }
  .talkbox .tx { margin-right: 20px; white-space: pre-line; overflow-wrap: anywhere; }
  .talkbox .tx i { font-style: normal; visibility: hidden; }
  .talkbox .sub { margin-top: 7px; padding-top: 7px; border-top: 1px solid rgba(217,180,92,.25); font-size: 13px; line-height: 1.5; opacity: .92; white-space: pre-line; }
  .talkbox .ops { margin-top: 11px; display: grid; gap: 4px; }
  .talkbox .ops.wait { visibility: hidden; }
  .talkbox .op { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 32px; box-sizing: border-box; padding: 4px 10px 4px 6px; text-align: left; cursor: pointer;
    color: #efe9da; background: rgba(255,255,255,.045); border: 1px solid transparent; border-radius: 4px; font: 500 14.5px/1.35 'Segoe UI', system-ui, sans-serif; }
  .talkbox .op kbd { flex: none; min-width: 21px; box-sizing: border-box; padding: 3px 5px; text-align: center; border-radius: 3px; background: rgba(13,15,20,.82); border: 1px solid rgba(232,226,210,.4); color: #efe9da; font: 700 11px/1 'Segoe UI', system-ui, sans-serif; }
  .talkbox .op span { flex: 1; }
  .talkbox .op em { flex: none; max-width: 46%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 11.5px 'Segoe UI', system-ui, sans-serif; color: #ffd76a; }
  .talkbox .op.sel { background: rgba(217,180,92,.2); border-color: rgba(217,180,92,.75); }
  .talkbox .op.hot { background: rgba(217,180,92,.13); border-color: rgba(217,180,92,.45); color: #ffeec4; }
  .talkbox .op.hot.sel { background: rgba(217,180,92,.3); border-color: var(--gold2, #f3dc9a); }
  .talkbox .op.seen span { opacity: .62; }
  .talkbox .op.soft { color: #c9c3b3; }
  .talkbox .foot { margin-top: 8px; text-align: right; font-size: 12px; opacity: .62; }
  .talkbye { position: fixed; left: 50%; bottom: 136px; transform: translateX(-50%); z-index: 6; max-width: 86vw; padding: 6px 16px; pointer-events: none; opacity: 0; transition: opacity .3s;
    background: rgba(13,15,20,.82); border: 1px solid rgba(217,180,92,.45); border-radius: 4px; color: #f1ece0; font: 14px 'Segoe UI', system-ui, sans-serif; }
  .talkbye.on { opacity: 1; } .talkbye b { color: var(--gold2, #f3dc9a); margin-right: 7px; }
  /* a conversa usa o lugar da barra de poderes: as teclas 1 a 6 são das opções enquanto ela está aberta */
  body.talking #powerbar, body.talking #powerel, body.talking #combo { visibility: hidden; }
  @media (max-width: 960px) { body.talking #keyhint, body.talking #bagbar { visibility: hidden; } }
  body.touch .talkbox { bottom: 10px; z-index: 12; max-height: calc(100% - 40px); overflow-y: auto; overflow-x: hidden; }
  body.touch .talkbox .who { position: static; max-width: none; margin: -8px 34px 8px -10px; display: inline-flex; }
  body.touch .talkbox .op { min-height: 42px; } body.touch .talkbox .op kbd { display: none; } body.touch .talkbox .op { padding-left: 12px; }
  body.touch .talkbox .x { width: 42px; height: 42px; font-size: 19px; right: 2px; top: 2px; }
  @media (max-height: 640px) { .talkbox { bottom: 16px; font-size: 14.5px; line-height: 1.42; padding: 16px 18px 9px; } .talkbox .op { min-height: 28px; font-size: 13.5px; } .talkbox .ops { margin-top: 8px; gap: 3px; } }
  @media (max-width: 560px) { .talkbox { font-size: 15px; padding: 18px 14px 10px; } .talkbox .op em { display: none; } }
  /* deitado: opções em duas colunas para caber */
  @media (max-height: 460px) and (min-width: 600px) { body.touch .talkbox .ops { grid-template-columns: 1fr 1fr; } body.touch .talkbox .op { min-height: 38px; } }
`;

const SPEED = 70; // letras por segundo

export function createTalkBox({ onPick, onAdvance, onClose, touch = () => document.body.classList.contains('touch') }) {
  let el = null, E = {}, timer = 0, full = '', shown = 0, sel = 0, opts = [], on = false, byeEl = null, byeT = 0;

  const mk = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.append(e); return e; };
  function make() {
    const css = document.createElement('style'); css.textContent = CSS; document.head.append(css);
    el = mk('div', 'talkbox'); el.setAttribute('role', 'dialog');
    const who = mk('div', 'who', el);
    E = { name: mk('b', '', who), role: mk('span', '', who), x: mk('button', 'x', el), ttl: mk('div', 'ttl', el), tx: mk('div', 'tx', el), sub: mk('div', 'sub', el), ops: mk('div', 'ops', el), foot: mk('div', 'foot', el) };
    E.seen = document.createTextNode(''); E.rest = document.createElement('i'); E.tx.append(E.seen, E.rest);
    E.tx.setAttribute('aria-live', 'polite');
    E.x.textContent = '✕'; E.x.title = 'Encerrar (Esc)';
    // o clique é da conversa: não gira a câmera nem vira golpe
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    E.x.onclick = (e) => { e.stopPropagation(); onClose(); };
    el.onclick = () => { if (typing()) finish(); else if (!opts.length) onAdvance(); };
    document.body.append(el);
    byeEl = mk('div', 'talkbye', document.body);
  }

  // ---------- texto aos poucos ----------
  const typing = () => shown < full.length;
  function paint() { E.seen.data = full.slice(0, shown); E.rest.textContent = full.slice(shown); }
  function finish() { clearInterval(timer); shown = full.length; paint(); ready(); }
  function ready() { E.ops.classList.remove('wait'); foot(); }
  function type(text) {
    clearInterval(timer);
    full = text; shown = 0; paint();
    E.ops.classList.add('wait');
    let last = performance.now();
    timer = setInterval(() => {
      const now = performance.now(); // pelo relógio: aba lenta não deixa o texto arrastado
      shown = Math.min(full.length, shown + Math.max(1, Math.round((now - last) / 1000 * SPEED))); last = now;
      if (typing()) paint(); else finish();
    }, 24);
  }
  function foot() {
    E.foot.textContent = touch() ? (opts.length ? '' : 'Toque para continuar') : opts.length ? `1–${opts.length} escolhe  ·  E confirma  ·  Esc encerra` : 'E ou clique para continuar  ·  Esc encerra';
    E.foot.style.display = E.foot.textContent ? '' : 'none';
  }

  // ---------- opções ----------
  function select(i) { sel = i; [...E.ops.children].forEach((b, k) => b.classList.toggle('sel', k === i)); }
  function setOptions(list) {
    const same = list.length === opts.length && list.every((o, i) => o.label === opts[i].label && o.kind === opts[i].kind);
    opts = list;
    if (same && E.ops.children.length === list.length) return;
    E.ops.replaceChildren();
    list.forEach((o, i) => {
      const hot = o.kind === 'quest' || o.kind === 'shop';
      const b = mk('button', 'op' + (hot ? ' hot' : '') + (o.seen ? ' seen' : '') + (o.kind === 'bye' || o.kind === 'back' || o.kind === 'more' ? ' soft' : ''), E.ops);
      b.type = 'button'; b.tabIndex = -1;
      mk('kbd', '', b).textContent = i + 1;
      mk('span', '', b).textContent = o.label;
      if (o.tag) mk('em', '', b).textContent = o.tag;
      b.onmouseenter = () => select(i);
      b.onclick = (e) => { e.stopPropagation(); if (typing()) finish(); else onPick(i); };
    });
    select(0);
  }

  return {
    get open() { return on; },
    get typing() { return typing(); },
    get element() { return el; },
    show({ name, role = '', text = '', title = '', sub = '', options = [] }) {
      if (!el) make();
      E.name.textContent = name; E.role.textContent = role; E.role.style.display = role ? '' : 'none';
      E.ttl.textContent = title; E.ttl.style.display = title ? '' : 'none';
      E.sub.textContent = sub; E.sub.style.display = sub ? '' : 'none';
      opts = []; E.ops.replaceChildren(); setOptions(options);
      if (!on) { on = true; el.classList.add('on'); document.body.classList.add('talking'); byeEl.classList.remove('on'); }
      el.scrollTop = 0;
      type(text); foot();
    },
    setOptions(list) { if (on) { setOptions(list); if (!typing()) foot(); } },
    hide() {
      if (!on) return;
      on = false; clearInterval(timer); full = ''; shown = 0;
      el.classList.remove('on'); document.body.classList.remove('talking');
    },
    // despedida curta, sem segurar o jogador
    bye(name, text) {
      if (!byeEl || !text) return;
      byeEl.replaceChildren(); mk('b', '', byeEl).textContent = name; byeEl.append(text);
      byeEl.classList.add('on'); clearTimeout(byeT);
      byeT = setTimeout(() => byeEl.classList.remove('on'), 2600);
    },
    key(code, repeat = false) {
      if (!on) return false;
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(code), n = opts.length;
      if (code === 'Escape') { if (!repeat) onClose(); return true; }
      if (m) { if (!repeat) { if (typing()) finish(); else if (+m[1] <= n) onPick(+m[1] - 1); } return true; }
      if (code === 'ArrowDown' || code === 'ArrowUp') { if (n) select((sel + (code === 'ArrowDown' ? 1 : n - 1)) % n); return true; }
      if (code === 'KeyE' || code === 'Enter' || code === 'NumpadEnter') {
        if (repeat) return true;
        if (typing()) finish(); else if (n) onPick(Math.min(sel, n - 1)); else onAdvance();
        return true;
      }
      return false;
    },
  };
}
