import { powerIcon } from './icons.js';
import { elementInfo } from '../powers/elements.js';
import { powerNode } from '../skilltree/core.js';
import { keyName } from '../input/keybinds.js';

// ---------------------------------------------------------------------------
// Inventário de poderes (tecla I): escolhe o que fica em cada tecla da barra (src/powers/loadout.js).
//   arrastar uma evolução até a tecla · ou clicar nela e apertar o número (ou clicar na tecla)
//   arrastar de uma tecla para outra = troca · arrastar para fora ou ✕ = tira da barra
// Só entram poderes já liberados; as evoluções que faltam aparecem com cadeado e o que pedem.
//   const ui = createPowerBag({ powers, loadout, keybinds, canOpen })     ui.open   ui.update()
// ---------------------------------------------------------------------------
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const num = (v, d = 0) => (+v || 0).toFixed(d).replace('.', ',');

export function createPowerBag({ powers, loadout, keybinds, canOpen = () => true }) {
  const css = document.createElement('style');
  css.textContent = `
    #pwbag { position: fixed; inset: 0; z-index: 30; display: none; place-items: center; background: rgba(6,8,12,.62); font-family: 'Segoe UI', system-ui, sans-serif; color: #ece6d8; user-select: none; -webkit-user-select: none; }
    #pwbag.on { display: grid; }
    #pwbag .box { width: min(860px, 96vw); max-height: 94vh; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; padding: 16px 18px; border-radius: 6px;
      background: linear-gradient(170deg, rgba(27,30,38,.98), rgba(13,15,20,.98)); border: 1px solid rgba(217,180,92,.5); box-shadow: 0 18px 60px rgba(0,0,0,.6); }
    #pwbag .hd { display: flex; align-items: center; gap: 10px; }
    #pwbag h2 { margin: 0; flex: 1; font: 700 20px Georgia, serif; color: #f3dca0; }
    #pwbag button { font: 600 12.5px 'Segoe UI', system-ui, sans-serif; color: #ece6d8; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.14); border-radius: 4px; padding: 7px 12px; cursor: pointer; }
    #pwbag button:hover { background: rgba(255,255,255,.13); }
    #pwbag button:focus-visible, #pwbag [tabindex]:focus-visible { outline: 2px solid #f3dca0; outline-offset: 2px; }
    #pwbag .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
    #pwbag .tabs button.on { background: rgba(217,180,92,.2); border-color: rgba(217,180,92,.75); color: #ffe9b4; }
    #pwbag .bar { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; padding: 14px 10px 10px; background: rgba(0,0,0,.28); border: 1px solid rgba(255,255,255,.07); border-radius: 5px; }
    #pwbag .sl { width: 84px; text-align: center; cursor: grab; touch-action: none; }
    #pwbag .sl .sq { position: relative; width: 66px; height: 66px; margin: 0 auto 5px; border-radius: 4px; border: 1px solid rgba(214,220,232,.42); background: #0d0f14; display: grid; place-items: center; overflow: visible; }
    #pwbag .sl.empty { cursor: default; } #pwbag .sl.empty .sq { border-style: dashed; background: rgba(13,15,20,.5); }
    #pwbag .sl .n { position: absolute; left: 5px; top: 2px; font-weight: 700; font-size: 13px; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
    #pwbag .sl .rm { position: absolute; right: -8px; top: -8px; width: 22px; height: 22px; padding: 0; border-radius: 50%; font-size: 11px; line-height: 1; background: #2a2025; border-color: rgba(255,150,130,.5); display: none; }
    #pwbag .sl:hover .rm, #pwbag .sl:focus-within .rm, body.touch #pwbag .sl:not(.empty) .rm { display: block; }
    #pwbag .sl .nm { font-size: 11.5px; line-height: 1.2; min-height: 28px; }
    #pwbag .aiming .sl .sq { border-color: #f3dca0; }
    #pwbag .sl.over .sq { border-color: #fff; box-shadow: 0 0 0 3px rgba(243,220,160,.6); }
    #pwbag .pic { width: 100%; height: 100%; display: block; border-radius: 3px; } #pwbag .emo { font-size: 30px; }
    #pwbag .ev { position: absolute; right: 4px; bottom: 2px; font: 700 11px Georgia, serif; color: #ffe9b4; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
    #pwbag .list { flex: 1; min-height: 120px; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(255px, 1fr)); gap: 10px; align-content: start; padding-right: 4px; }
    #pwbag .fam { border: 1px solid rgba(255,255,255,.09); border-radius: 5px; padding: 10px; background: rgba(255,255,255,.03); }
    #pwbag .fam .ft { font: 700 13px 'Segoe UI', system-ui, sans-serif; margin-bottom: 8px; color: #f3dca0; }
    #pwbag .row { display: flex; gap: 10px; }
    #pwbag .pw { position: relative; width: 56px; height: 56px; border-radius: 4px; border: 1px solid rgba(214,220,232,.35); background: #0d0f14; display: grid; place-items: center; cursor: grab; touch-action: none; }
    #pwbag .pw:hover { border-color: #fff; }
    #pwbag .pw.sel { border-color: #ffe9b4; box-shadow: 0 0 0 2px rgba(243,220,160,.7); }
    #pwbag .pw.lock { cursor: default; } #pwbag .pw.lock .pic, #pwbag .pw.lock .emo { filter: grayscale(1) brightness(.4); }
    #pwbag .pw .lk { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; font-weight: 700; font-size: 10.5px; line-height: 1.1; color: #d8cdb4; text-shadow: 0 1px 3px #000; }
    #pwbag .pw .at { position: absolute; left: 4px; top: 1px; font-weight: 700; font-size: 12px; color: #9fe39a; text-shadow: 0 0 4px #000, 0 1px 2px #000; }
    #pwbag .info { min-height: 66px; padding: 10px 12px; border-radius: 5px; background: rgba(0,0,0,.28); font-size: 13px; line-height: 1.45; display: flex; gap: 12px; align-items: center; }
    #pwbag .info > div { flex: 1; } #pwbag .info b { color: #f3dca0; font-size: 14.5px; } #pwbag .info .st { color: #b9c4d6; }
    #pwghost { position: fixed; z-index: 60; width: 60px; height: 60px; margin: -30px 0 0 -30px; pointer-events: none; border-radius: 4px; border: 1px solid #ffe9b4; background: #0d0f14; box-shadow: 0 8px 24px rgba(0,0,0,.6); display: grid; place-items: center; }
    #pwghost .pic { width: 100%; height: 100%; } #pwghost .emo { font-size: 30px; }
    @media (max-height: 520px), (max-width: 620px) { #pwbag .box { padding: 10px; gap: 8px; } #pwbag .bar { gap: 5px; padding: 10px 4px 4px; } #pwbag .sl { width: 60px; } #pwbag .sl .sq { width: 50px; height: 50px; }
      #pwbag .sl .nm { font-size: 10px; min-height: 0; max-height: 24px; overflow: hidden; } #pwbag .info { min-height: 0; padding: 7px 9px; font-size: 12px; } #pwbag h2 { font-size: 16px; } }
  `;
  document.head.appendChild(css);
  const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  const scr = el('div'); scr.id = 'pwbag';
  const box = el('div', 'box'), hd = el('div', 'hd'), title = el('h2', '', 'Inventário de poderes');
  const back = el('button', '', 'Restaurar padrão'), x = el('button', '', 'Fechar');
  const tabs = el('div', 'tabs'), bar = el('div', 'bar'), list = el('div', 'list'), info = el('div', 'info');
  hd.append(title, back, x); box.append(hd, bar, tabs, list, info); scr.append(box); document.body.append(scr);
  x.onclick = () => toggle(false);
  back.onclick = () => { loadout.reset(E()); sel = null; draw(); };
  scr.addEventListener('pointerdown', (e) => { if (e.target === scr) toggle(false); });

  let open = false, tab = null, sel = null, lastKey = ''; // sel: { v: o que vai para a tecla, p: poder }
  const E = () => powers.settings.element; // a barra é a do elemento ativo
  const touch = () => document.body.classList.contains('touch');
  const lv = (p) => (p.tier ? ROMAN[p.tier] : '');

  function toggle(on = !open) {
    if (on && !open && !canOpen()) return;
    open = !!on; scr.classList.toggle('on', open); sel = null; endDrag();
    if (open) { tab = E(); document.exitPointerLock?.(); x.textContent = `Fechar (${keyName(keybinds.keysOf('ui.bagPowers')[0])})`; draw(); }
  }
  keybinds.define('ui.bagPowers', { keys: ['KeyI'], label: 'Inventário de poderes (escolher a barra)', group: 'Interface' });
  keybinds.on('ui.bagPowers', (e) => { if (!e?.repeat) toggle(); });
  addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code === 'Escape') { toggle(false); return; }
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m && sel) put(+m[1]);
  });

  function put(n) { if (sel && loadout.place(E(), n, sel.v)) { sel = null; draw(); } }

  // ---------- arrastar (mouse e toque) ----------
  let drag = null; // { v, p, from, x, y, ghost }
  function endDrag() { drag?.ghost?.remove(); drag = null; for (const s of bar.children) s.classList.remove('over'); }
  const slotAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#pwbag .sl');
  function grab(node, make) {
    node.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button')) return; e.preventDefault(); node.focus?.(); drag = { ...make(), x: e.clientX, y: e.clientY, ghost: null }; });
  }
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.ghost) {
      if (!drag.p || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.ghost = el('div'); drag.ghost.id = 'pwghost'; drag.ghost.innerHTML = powerIcon(drag.p.icon, drag.p.element); document.body.append(drag.ghost);
    }
    drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
    const s = slotAt(e); for (const c of bar.children) c.classList.toggle('over', c === s);
  });
  addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag, s = d.ghost && slotAt(e); endDrag();
    if (d.ghost) { // soltou em cima de uma tecla
      const n = s ? +s.dataset.n : 0;
      if (n) { if (d.from) loadout.swap(E(), d.from, n); else loadout.place(E(), n, d.v); } else if (d.from) loadout.clear(E(), d.from);
      sel = null;
    } else if (d.from) { if (sel) { put(d.from); return; } if (d.p) sel = { v: d.p.id, p: d.p, look: true }; }
    else sel = sel?.v === d.v ? null : { v: d.v, p: d.p };
    draw();
  });
  addEventListener('pointercancel', endDrag);
  addEventListener('blur', endDrag);

  // ---------- desenho ----------
  function drawBar() {
    bar.innerHTML = ''; bar.classList.toggle('aiming', !!sel);
    for (let n = 1, c = loadout.count(E()); n <= c; n++) {
      const p = loadout.get(E(), n), s = el('div', 'sl' + (p ? '' : ' empty')), sq = el('div', 'sq');
      s.dataset.n = n; s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-label', `Tecla ${n}: ${p?.name || 'vazia'}`);
      if (p) sq.innerHTML = powerIcon(p.icon, p.element);
      sq.append(el('span', 'n', String(n)));
      if (p && lv(p)) sq.append(el('span', 'ev', lv(p)));
      if (p) { const r = el('button', 'rm', '✕'); r.title = 'Tirar da barra'; r.setAttribute('aria-label', `Tirar ${p.name} da barra`); r.onclick = () => { loadout.clear(E(), n); draw(); }; sq.append(r); }
      s.append(sq, el('div', 'nm', p?.name || 'Vazia'));
      grab(s, () => ({ from: n, p }));
      s.onkeydown = (e) => { if (e.code === 'Enter' && sel) put(n); };
      bar.append(s);
    }
  }
  function drawTabs() {
    const els = loadout.elements(); tabs.innerHTML = ''; tabs.style.display = els.length > 1 ? '' : 'none';
    if (!els.includes(tab)) tab = els[0] || E();
    if (els.length > 1) for (const id of els) { const i = elementInfo(id), b = el('button', id === tab ? 'on' : '', `${i.icon} ${i.name}`); b.onclick = () => { tab = id; draw(); }; tabs.append(b); }
  }
  function drawList() {
    const at = list.scrollTop, { open: fams, locked } = loadout.families(tab); list.innerHTML = '';
    if (!fams.length) list.append(el('div', '', 'Nenhum poder liberado ainda. Aprenda na árvore de habilidades (K).'));
    for (const f of fams) {
      const c = el('div', 'fam'), row = el('div', 'row'); c.append(el('div', 'ft', f.tiers[0].name), row);
      for (const p of f.tiers) {
        const ok = loadout.usable(p), b = el('div', 'pw' + (ok ? '' : ' lock') + (sel?.v === p.id ? ' sel' : '')); b.innerHTML = powerIcon(p.icon, p.element);
        if (lv(p)) b.append(el('span', 'ev', lv(p)));
        const n = ok && loadout.slotOf(p); if (n) b.append(el('span', 'at', String(n)));
        b.setAttribute('aria-label', p.name); b.dataset.id = p.id;
        if (ok) { b.tabIndex = 0; b.setAttribute('role', 'button'); grab(b, () => ({ v: p.id, p })); b.onkeydown = (e) => { if (e.code === 'Enter') { sel = { v: p.id, p }; draw(); } }; }
        else b.append(el('span', 'lk', powers.ctx.world.lockLabel?.(p) || '🔒'));
        b.onpointerenter = () => { if (!drag && !sel) drawInfo(p); };
        row.append(b);
      }
      list.append(c);
    }
    if (locked) list.append(el('div', 'fam', `Mais ${locked} ${locked > 1 ? 'técnicas para aprender' : 'técnica para aprender'} na árvore de habilidades (K).`));
    list.scrollTop = at;
  }
  function drawInfo(p = sel?.p) {
    info.innerHTML = '';
    const d = el('div');
    if (!p) { d.textContent = touch() ? 'Arraste um poder até uma tecla. Ou toque nele e depois na tecla.' : 'Arraste um poder até uma tecla. Ou clique nele e aperte o número da tecla.'; info.append(d); return; }
    const s = p.settings, dmg = +s.power || 0, ok = loadout.usable(p), desc = powerNode(p)?.desc;
    d.append(el('b', '', p.name + (lv(p) ? `  ·  Evolução ${lv(p)}` : '')));
    if (desc) d.append(el('div', '', desc));
    d.append(el('div', 'st', [`Essência ${num(s.cost)}`, s.upkeep > 0 ? `${num(s.upkeep)} por segundo segurando` : '', `Recarga ${num(s.cooldown, 1)} s`, dmg ? `Dano ${num(dmg)}` : ''].filter(Boolean).join('  ·  ')));
    if (sel?.p === p && !sel.look) d.append(el('div', '', touch() ? 'Toque na tecla em que ele vai ficar.' : 'Escolha a tecla: aperte o número ou clique nela.'));
    info.append(d);
    // técnica com evoluções: a tecla pode ficar sempre com a mais forte
    const n = loadout.slotOf(p);
    if (ok && p.family && n) {
      const auto = loadout.isAuto(E(), n), b = el('button', '', auto ? 'Fixar nesta evolução' : 'Sempre a mais forte');
      b.title = auto ? 'A tecla continua com esta evolução mesmo quando você aprender a próxima' : 'A tecla troca sozinha quando você aprender a próxima evolução';
      b.onclick = () => { loadout.place(E(), n, auto ? p.id : '*' + p.family); const now = loadout.get(E(), n); sel = now ? { v: now.id, p: now, look: true } : null; draw(); };
      info.append(b);
    }
  }
  const stateKey = () => E() + powers.list.reduce((s, p) => s + (p.hidden ? '' : loadout.usable(p) ? '1' : '0'), '');
  function draw() { lastKey = stateKey(); drawBar(); drawTabs(); drawList(); drawInfo(); }

  let t = 0;
  return {
    get open() { return open; }, toggle,
    // aprendeu algo, trocou de elemento ou o editor mudou os poderes com a tela aberta
    update(dt = 0.016) { if (open && !canOpen()) toggle(false); if (!open || drag || (t += dt) < 0.4) return; t = 0; if (stateKey() !== lastKey) { sel = null; draw(); } },
  };
}
