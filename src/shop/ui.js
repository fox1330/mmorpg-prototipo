// ---------------------------------------------------------------------------
// Tela da loja e da bolsa (só navegador).
//
//   const shopUI = createShopUI({ getState, actions: { buy(shopId, itemId, qty), use(itemId) }, keybinds, canAct })
//   shopUI.open(shopId, vendedor)   abre a loja (o NPC vendedor chama ao escolher "Ver mercadorias")
//   shopUI.result({ ok, msg })      mostra a resposta da compra/uso (multiplayer: vem do servidor)
//   shopUI.update()                 a cada quadro: atualiza saldo e quantidades
//   shopUI.isOpen
// Teclas: B abre/fecha a bolsa · U usa o item de cura mais barato que tiver · Esc fecha.
// ---------------------------------------------------------------------------
import { ITEMS, SHOPS, SHOP_SETTINGS, priceOf, countOf } from './items.js';
import { formatMoney, canAfford } from '../economy/index.js';

const CSS = `
  .shopw { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 30; width: min(520px, 92vw); max-height: 80vh; overflow: auto;
    background: rgba(24, 20, 16, .94); border: 1px solid rgba(255, 220, 160, .35); border-radius: 12px; padding: 14px 16px; color: #f3ead8;
    font: 14px system-ui, sans-serif; box-shadow: 0 10px 40px rgba(0,0,0,.5); display: none; }
  .shopw h3 { margin: 0 0 2px; font-size: 18px; color: #ffd98a; }
  .shopw .greet { opacity: .8; font-style: italic; margin-bottom: 10px; }
  .shopw .bal { position: absolute; right: 62px; top: 18px; font-weight: 700; color: #ffe08a; }
  .shopw .x { position: absolute; right: 10px; top: 9px; width: 40px; height: 40px; padding: 0; font-size: 18px; line-height: 1; border-radius: 9px; background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.25); }
  .shopw h3 { padding-right: 130px; }
  .shopw .closebig { display: none; width: 100%; margin-top: 10px; padding: 11px; font-size: 15px; }
  body.touch .shopw .closebig { display: block; }
  body.touch .shopw .foot { display: none; }
  #bagbar .bagbtn { font-size: 19px; }
  .shopw .row { display: grid; grid-template-columns: 34px 1fr auto auto; gap: 10px; align-items: center; padding: 7px 4px; border-top: 1px solid rgba(255,255,255,.08); }
  .shopw .ic { font-size: 24px; text-align: center; }
  .shopw .nm { font-weight: 600; }
  .shopw .ds { font-size: 12px; opacity: .7; }
  .shopw .pr { font-weight: 700; color: #ffe08a; white-space: nowrap; }
  .shopw .own { font-size: 11px; opacity: .65; }
  .shopw button { font: 600 13px system-ui, sans-serif; padding: 6px 12px; border-radius: 7px; border: 1px solid rgba(255,220,160,.5);
    background: #6b4a22; color: #fff; cursor: pointer; }
  .shopw button:disabled { opacity: .4; cursor: default; }
  .shopw .msg { min-height: 18px; margin-top: 8px; font-size: 13px; }
  .shopw .msg.bad { color: #ff9a8a; } .shopw .msg.good { color: #a8f0a0; }
  .shopw .foot { margin-top: 6px; font-size: 12px; opacity: .6; }
  #bagbar { position: fixed; left: 12px; bottom: 74px; z-index: 6; display: flex; gap: 5px; pointer-events: auto; }
  #bagbar .it { position: relative; width: 38px; height: 38px; border-radius: 8px; background: rgba(20,22,30,.62); border: 1px solid rgba(255,255,255,.22);
    display: flex; align-items: center; justify-content: center; font-size: 21px; cursor: pointer; user-select: none; }
  #bagbar .it:hover { border-color: #ffd98a; }
  #bagbar .it b { position: absolute; right: 2px; bottom: 0; font: 700 11px system-ui, sans-serif; color: #fff; text-shadow: 0 1px 2px #000; }
  #bagbar .hint { align-self: center; font: 600 11px system-ui, sans-serif; color: #fff; opacity: .55; text-shadow: 0 1px 2px #000; margin-left: 3px; }
`;

export function createShopUI({ getState, actions, keybinds = null, canAct = () => true }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const win = document.createElement('div'); win.className = 'shopw'; document.body.appendChild(win);
  const bar = document.createElement('div'); bar.id = 'bagbar'; document.body.appendChild(bar);
  let shopId = null, mode = null, lastKey = '', msgEl = null;
  const settings = { showBar: true };

  function rowFor(id, buying) {
    const it = ITEMS[id], st = getState(), have = countOf(st, id), price = priceOf(id);
    const r = document.createElement('div'); r.className = 'row';
    r.innerHTML = `<div class="ic">${it.icon}</div><div><div class="nm"></div><div class="ds"></div><div class="own"></div></div>`;
    r.querySelector('.nm').textContent = it.name;
    r.querySelector('.ds').textContent = it.desc;
    r.querySelector('.own').textContent = `Na bolsa: ${have}`;
    const pr = document.createElement('div'); pr.className = 'pr'; pr.textContent = buying ? formatMoney(price) : '';
    const bt = document.createElement('button');
    if (buying) {
      bt.textContent = 'Comprar';
      bt.disabled = !canAfford(st, price) || have >= SHOP_SETTINGS.maxStack;
      bt.onclick = () => actions.buy(shopId, id, 1);
    } else {
      bt.textContent = 'Usar';
      bt.onclick = () => actions.use(id);
    }
    r.append(pr, bt);
    return r;
  }
  function render() {
    const st = getState();
    win.innerHTML = '';
    const bal = document.createElement('div'); bal.className = 'bal'; bal.textContent = formatMoney(st?.money);
    const h = document.createElement('h3');
    const g = document.createElement('div'); g.className = 'greet';
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.title = 'Fechar (Esc)'; x.onclick = () => close();
    win.append(bal, x, h, g);
    if (mode === 'shop') {
      const shop = SHOPS[shopId];
      h.textContent = shop.name + (vendor ? ` — ${vendor}` : '');
      g.textContent = shop.greet;
      for (const id of shop.items) if (ITEMS[id]) win.append(rowFor(id, true));
    } else {
      h.textContent = '🎒 Bolsa';
      const ids = Object.keys(st?.items || {}).filter((id) => ITEMS[id] && countOf(st, id) > 0);
      g.textContent = ids.length ? 'Clique para usar.' : 'Vazia. Compre comida e poções nas lojas do Largo do Comércio, na cidade.';
      for (const id of ids) win.append(rowFor(id, false));
    }
    msgEl = document.createElement('div'); msgEl.className = 'msg'; msgEl.textContent = lastMsg.text; if (lastMsg.cls) msgEl.classList.add(lastMsg.cls);
    const f = document.createElement('div'); f.className = 'foot'; f.textContent = 'Esc fecha · B bolsa · U usa o item de cura mais barato';
    const cb = document.createElement('button'); cb.className = 'closebig'; cb.textContent = 'Fechar'; cb.onclick = () => close();
    win.append(msgEl, f, cb);
  }
  let vendor = '', lastMsg = { text: '', cls: '' };
  function open(id, who = '') {
    if (!SHOPS[id]) return;
    shopId = id; vendor = who; mode = 'shop'; lastMsg = { text: '', cls: '' };
    render(); win.style.display = 'block'; lastKey = '';
  }
  function openBag() { mode = 'bag'; lastMsg = { text: '', cls: '' }; render(); win.style.display = 'block'; lastKey = ''; }
  function close() { mode = null; win.style.display = 'none'; }
  function result(r) {
    if (!r) return;
    lastMsg = { text: r.msg || '', cls: r.ok ? 'good' : 'bad' };
    if (mode) render();
    else if (r.msg) toast(r.msg, r.ok);
  }
  // aviso rápido quando a janela está fechada (usar item com U)
  const tEl = document.createElement('div');
  tEl.style.cssText = 'position:fixed;left:12px;bottom:118px;z-index:6;font:600 13px system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000;transition:opacity .4s;opacity:0;pointer-events:none';
  document.body.appendChild(tEl);
  let tT = 0;
  function toast(text, ok) { tEl.textContent = text; tEl.style.color = ok ? '#c8ffc0' : '#ffb0a0'; tEl.style.opacity = '1'; clearTimeout(tT); tT = setTimeout(() => { tEl.style.opacity = '0'; }, 1800); }

  // item de cura mais barato que tiver (tecla U)
  function quickHeal() {
    const st = getState();
    const ids = Object.keys(ITEMS).filter((id) => countOf(st, id) > 0 && ITEMS[id].effect !== 'recharge').sort((a, b) => ITEMS[a].price - ITEMS[b].price);
    if (!ids.length) { toast('Nenhum item de cura na bolsa (B).', false); return; }
    actions.use(ids[0]);
  }

  if (keybinds) {
    keybinds.define('ui.bag', { keys: ['KeyB'], label: 'Bolsa (itens comprados)', group: 'Interface' });
    keybinds.define('items.quick', { keys: ['KeyU'], label: 'Usar item de cura', group: 'Interface', hint: 'o mais barato que tiver na bolsa' });
    keybinds.on('ui.bag', () => { if (mode === 'bag') close(); else if (canAct()) openBag(); });
    keybinds.on('items.quick', () => { if (canAct()) quickHeal(); });
  }
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && mode) { close(); e.stopPropagation(); } }, true);

  // barra pequena com os itens (clique usa)
  function updateBar() {
    const st = getState();
    const ids = settings.showBar && SHOP_SETTINGS.enabled ? Object.keys(st?.items || {}).filter((id) => ITEMS[id] && countOf(st, id) > 0) : [];
    const key = ids.map((id) => id + countOf(st, id)).join('|');
    if (key === lastBar) return;
    lastBar = key;
    bar.innerHTML = '';
    for (const id of ids) {
      const d = document.createElement('div'); d.className = 'it'; d.title = `${ITEMS[id].name} — clique para usar`;
      d.textContent = ITEMS[id].icon;
      const b = document.createElement('b'); b.textContent = countOf(st, id); d.append(b);
      d.onclick = () => actions.use(id);
      bar.append(d);
    }
    if (ids.length) {
      const bg = document.createElement('div'); bg.className = 'it bagbtn'; bg.title = 'Bolsa (B)'; bg.textContent = '🎒';
      bg.onclick = () => { if (mode === 'bag') close(); else if (canAct()) openBag(); };
      bar.prepend(bg);
    }
    if (ids.length && !document.body.classList.contains('touch')) { const h = document.createElement('span'); h.className = 'hint'; h.textContent = 'B bolsa · U cura'; bar.append(h); }
  }
  let lastBar = null;

  return {
    settings, open, openBag, close, result, toast,
    get isOpen() { return !!mode; },
    update() {
      updateBar();
      if (!mode) return;
      const st = getState();
      const key = `${st?.money}|${JSON.stringify(st?.items || {})}|${SHOP_SETTINGS.priceMul}`;
      if (key !== lastKey) { lastKey = key; render(); }
    },
  };
}
