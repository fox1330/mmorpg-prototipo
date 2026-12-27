// ---------------------------------------------------------------------------
// Tela da loja de roupas e do guarda-roupa: a lista de um lado, o personagem de verdade do outro (a câmera e o corpo
// quem mexe é ./index.js). Clicar numa roupa já veste para ver como fica; só fica no corpo depois de comprar.
//   const ui = createWardrobeUI({ getState, thumbs, on: { pick(id), act(id), close(), spin(dx) } })
//   ui.open('loja' | 'armario', quem)  ui.close()  ui.isOpen  ui.sel  ui.refresh()  ui.say(texto, ok)  ui.area()
// ---------------------------------------------------------------------------
import { CLOTHES, RARITY, WARDROBE, clothesPrice, ownsClothes, ownedWear, canWearCape } from './items.js';
import { formatMoney, canAfford } from '../economy/index.js';

const CSS = `
  #fit { position: fixed; inset: 0; z-index: 30; display: none; font-family: 'Segoe UI', system-ui, sans-serif; color: #ece6d8; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
  #fit.on { display: block; } #fit.drag { cursor: grabbing; }
  #fit .pn { position: absolute; right: 22px; top: 22px; bottom: 22px; width: min(430px, 44vw); display: flex; flex-direction: column; box-sizing: border-box; background: rgba(17,20,26,.94); border: 1px solid #d9b45c; border-radius: 4px; cursor: default; touch-action: auto; box-shadow: 0 14px 50px rgba(0,0,0,.45); }
  #fit .hd { display: flex; align-items: center; gap: 12px; padding: 14px 8px 10px 18px; }
  #fit h2 { margin: 0; flex: 1; font: 700 22px Georgia, serif; color: #f3dc9a; min-width: 0; }
  #fit .bal { font-weight: 700; font-size: 15px; color: #ffe08a; white-space: nowrap; }
  #fit button { font: 600 14px 'Segoe UI', system-ui, sans-serif; color: #ece6d8; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); border-radius: 3px; cursor: pointer; }
  #fit button:hover { background: rgba(255,255,255,.13); } #fit button:focus-visible { outline: 2px solid #f3dca0; outline-offset: 2px; }
  #fit .x { width: 44px; height: 44px; border: 0; background: none; font-size: 18px; }
  #fit .tabs { display: flex; gap: 6px; padding: 0 18px 10px; } #fit .tabs button { flex: 1; min-height: 38px; } #fit .tabs button.on { background: rgba(217,180,92,.2); border-color: rgba(217,180,92,.75); color: #ffe9b4; }
  #fit .ls { flex: 1; overflow: auto; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: max-content; gap: 9px; align-content: start; padding: 2px 18px 12px; overscroll-behavior: contain; scrollbar-color: rgba(217,180,92,.6) transparent; }
  #fit .cd { position: relative; display: flex; flex-direction: column; padding: 0 0 8px; text-align: left; overflow: hidden; } #fit .cd > * { flex: none; }
  #fit .cd canvas, #fit .cd .no { width: 100%; height: auto; aspect-ratio: 3 / 4; display: block; background: radial-gradient(120% 90% at 50% 30%, #454d5c, #1b1f28); }
  #fit .cd .no { display: grid; place-items: center; font-size: 13px; opacity: .8; }
  #fit .cd .nm { font-size: 12.5px; line-height: 1.22; padding: 7px 8px 3px; min-height: 31px; } #fit .cd .pr { font-size: 12.5px; padding: 0 8px; color: #ffe08a; } #fit .cd .pr.own { color: #a9c7a1; } #fit .cd .pr.poor { color: #e39a8a; }
  #fit .cd.on { border-color: #f3dca0; box-shadow: 0 0 0 2px rgba(243,220,160,.45); }
  #fit .in { border-top: 1px solid rgba(217,180,92,.4); padding: 13px 18px 16px; }
  #fit .in .t { display: flex; align-items: baseline; gap: 10px; } #fit .in b { font: 700 18px Georgia, serif; flex: 1; } #fit .in .ra { font-size: 12.5px; font-weight: 600; }
  #fit .in p { margin: 5px 0 11px; font-size: 13.5px; line-height: 1.42; color: #cfc8b8; min-height: 38px; }
  #fit .go { width: 100%; min-height: 46px; font-size: 15.5px; } #fit .go.pri { background: #d9b45c; border-color: #f3dc9a; color: #1c160a; } #fit .go.pri:hover { background: #e6c472; } #fit .go:disabled { opacity: .5; cursor: default; }
  #fit .ms { min-height: 18px; margin-top: 8px; font-size: 13px; text-align: center; } #fit .ms.ok { color: #b5e6a8; } #fit .ms.no { color: #f0a795; }
  #fit .tip { position: absolute; left: 0; bottom: 26px; text-align: center; font-size: 13.5px; text-shadow: 0 1px 4px #000; pointer-events: none; opacity: .9; }
  body.fitting :is(#vitals, #minimap, #qtrack, #powerbar, #powerel, #keyhint, #bagbar, #bossbar, #crosshair, #touchui, .npc-prompt) { visibility: hidden !important; }
  @media (max-height: 560px) and (orientation: landscape) {
    #fit .pn { right: 8px; top: 8px; bottom: 8px; width: 52vw; } #fit .hd { padding: 4px 4px 2px 12px; } #fit h2 { font-size: 17px; } #fit .tabs { padding: 0 12px 6px; }
    #fit .ls { display: flex; overflow-x: auto; overflow-y: hidden; padding: 2px 12px 8px; } #fit .cd { flex: 0 0 auto; height: 100%; box-sizing: border-box; aspect-ratio: 3 / 5.3; } #fit .cd canvas, #fit .cd .no { flex: 1 1 0; min-height: 0; aspect-ratio: auto; object-fit: contain; } #fit .cd .nm { min-height: 0; padding-top: 4px; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #fit .in { padding: 7px 12px 8px; } #fit .in p { display: none; } #fit .go { min-height: 42px; margin-top: 6px; } #fit .ms { margin-top: 3px; min-height: 16px; font-size: 12.5px; } #fit .in b { font-size: 15.5px; }
  }
  @media (orientation: portrait) and (max-width: 700px) {
    #fit .pn { left: 0; right: 0; top: auto; bottom: 0; width: auto; height: 50vh; height: 50dvh; border-width: 1px 0 0; border-radius: 0; padding-bottom: env(safe-area-inset-bottom); } #fit .hd { padding: 4px 4px 2px 14px; } #fit h2 { font-size: 18px; } #fit .tabs { padding: 0 14px 7px; }
    #fit .ls { display: flex; overflow-x: auto; overflow-y: hidden; padding: 2px 14px 8px; } #fit .cd { flex: 0 0 auto; height: 100%; box-sizing: border-box; aspect-ratio: 3 / 5.2; } #fit .cd canvas, #fit .cd .no { flex: 1 1 0; min-height: 0; aspect-ratio: auto; object-fit: contain; } #fit .cd .nm { min-height: 0; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #fit .in { padding: 8px 14px 10px; } #fit .in p { min-height: 0; margin: 3px 0 7px; font-size: 12.5px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } #fit .ms { margin-top: 4px; min-height: 16px; font-size: 12.5px; } #fit .in b { font-size: 16px; } #fit .tip { top: 12px; bottom: auto; }
  }`;
const h = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function createWardrobeUI({ getState, thumbs, on }) {
  const st = h('style'); st.textContent = CSS; document.head.append(st);
  const root = h('div'); root.id = 'fit'; document.body.append(root);
  let mode = null, tab = 'r', sel = '', who = '', sure = '', msg = ['', true], last = '', ls = null, inf = null, bal = null, pn = null;

  const listOf = () => Object.keys(CLOTHES).filter((id) => CLOTHES[id].slot === tab && (mode === 'loja' ? !CLOTHES[id].onlyWith || ownsClothes(getState(), id) : ownsClothes(getState(), id)));
  function build() {
    root.replaceChildren(); pn = h('div', 'pn'); pn.setAttribute('role', 'dialog'); pn.setAttribute('aria-label', mode === 'loja' ? 'Loja de roupas' : 'Guarda-roupa');
    const hd = h('div', 'hd'), x = h('button', 'x', '✕'); bal = h('span', 'bal'); x.title = 'Fechar (Esc)'; x.setAttribute('aria-label', 'Fechar'); x.onclick = () => on.close(); hd.append(h('h2', '', mode === 'loja' ? 'Ateliê Noar' : 'Guarda-roupa'), bal, x);
    const tabs = h('div', 'tabs'); for (const [k, n] of [['r', 'Roupas'], ['c', 'Capas']]) { const b = h('button', k === tab ? 'on' : '', n); b.onclick = () => { tab = k; msg = ['', true]; sure = ''; sel = ownedWear(getState())[k]; on.pick(sel, tab); build(); }; tabs.append(b); }
    ls = h('div', 'ls'); inf = h('div', 'in'); pn.append(hd, tabs, ls, inf); const tip = h('div', 'tip', document.body.classList.contains('touch') ? 'Arraste para girar' : 'Arraste para girar · Esc fecha'); root.append(tip, pn);
    const ids = listOf(); if (tab === 'c') ids.unshift('');
    for (const id of ids) {
      const c = CLOTHES[id], b = h('button', 'cd'); b.dataset.id = id; b.append(id ? h('canvas') : h('span', 'no', 'Sem capa'), h('span', 'nm', c?.name || 'Sem capa'), h('span', 'pr'));
      if (id) { const cv = b.firstChild, t = thumbs.get(id); cv.width = t.width; cv.height = t.height; cv.getContext('2d').drawImage(t, 0, 0); b.style.borderBottom = `2px solid ${RARITY[c.rarity].color}`; }
      b.onclick = () => { sel = id; sure = ''; msg = ['', true]; on.pick(id, tab); refresh(true); };
      ls.append(b);
    }
    refresh(true); const cur = ls.querySelector('.on'); cur?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const a = area(); tip.style.width = `${a.w * 100}%`;
  }
  function refresh(force = false) {
    if (!mode) return;
    const s = getState(), w = ownedWear(s), key = `${s.money}|${s.clothes}|${w.r}|${w.c}|${WARDROBE.priceMul}|${sel}|${sure}`; if (!force && key === last) return; last = key;
    bal.textContent = formatMoney(s.money);
    for (const b of ls.children) {
      const id = b.dataset.id, p = b.querySelector('.pr'), own = !id || ownsClothes(s, id), use = tab === 'r' ? w.r === id : w.c === id;
      b.classList.toggle('on', id === sel); p.className = 'pr' + (own ? ' own' : canAfford(s, clothesPrice(id)) ? '' : ' poor'); p.textContent = use ? 'Vestindo' : own ? (id ? 'Sua' : 'Tirar') : formatMoney(clothesPrice(id));
    }
    const c = CLOTHES[sel], own = !sel || ownsClothes(s, sel), use = tab === 'r' ? w.r === sel : w.c === sel, price = c ? clothesPrice(sel) : 0, clash = tab === 'c' && sel && !canWearCape(w.r);
    inf.replaceChildren(); const t = h('div', 't'), go = h('button', 'go'), m = h('div', 'ms ' + (msg[1] ? 'ok' : 'no'), msg[0]); m.setAttribute('role', 'status');
    t.append(h('b', '', c?.name || 'Sem capa')); if (c) { const r = h('span', 'ra', RARITY[c.rarity].name); r.style.color = RARITY[c.rarity].color; t.append(r); }
    inf.append(t, h('p', '', clash ? `${CLOTHES[w.r].name} não combina com capa. Troque de roupa para usar esta.` : c?.desc || 'Só a roupa, sem nada nas costas.'), go, m);
    if (use) { go.textContent = 'Vestindo'; go.disabled = true; } else if (own) { go.textContent = 'Vestir'; if (!sel) go.textContent = 'Tirar a capa'; go.classList.add('pri'); go.disabled = clash; }
    else if (!canAfford(s, price)) { go.textContent = `Faltam ${formatMoney(price - (s.money | 0))}`; go.disabled = true; } else { go.textContent = sure === sel ? `Confirmar: gastar ${formatMoney(price)}` : `Comprar por ${formatMoney(price)}`; go.classList.add('pri'); }
    go.onclick = () => { if (!own && price >= 1000 && sure !== sel) { sure = sel; refresh(true); inf.querySelector('.go').focus(); return; } sure = ''; on.act(sel, tab); }; // caro: pede para confirmar
  }
  // parte livre da tela (fração da largura e da altura) onde o personagem aparece
  function area() { if (!mode) return { w: 1, h: 1 }; const r = pn.getBoundingClientRect(); return r.width > innerWidth * 0.9 ? { w: 1, h: Math.max(0.2, r.top / innerHeight) } : { w: Math.max(0.2, r.left / innerWidth), h: 1 }; }
  let px = null;
  root.addEventListener('pointerdown', (e) => { if (pn.contains(e.target)) return; px = e.clientX; root.classList.add('drag'); root.setPointerCapture(e.pointerId); });
  root.addEventListener('pointermove', (e) => { if (px === null) return; on.spin(e.clientX - px); px = e.clientX; });
  for (const k of ['pointerup', 'pointercancel']) root.addEventListener(k, () => { px = null; root.classList.remove('drag'); });
  // nada daqui chega no jogo (golpe, trava do mouse, zoom)
  for (const k of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend']) root.addEventListener(k, (e) => { if (mode) { e.stopPropagation(); if (k === 'contextmenu') e.preventDefault(); } });
  root.addEventListener('wheel', (e) => { e.stopPropagation(); if (ls && ls.scrollWidth > ls.clientWidth + 4 && pn.contains(e.target)) ls.scrollLeft += e.deltaY; }, { passive: true });
  addEventListener('keydown', (e) => { if (!mode) return; if (e.code === 'Escape') { e.preventDefault(); on.close(); } e.stopPropagation(); }, true);
  addEventListener('resize', () => { if (mode) { const t = root.querySelector('.tip'); if (t) t.style.width = `${area().w * 100}%`; } });
  return {
    get isOpen() { return !!mode; }, get mode() { return mode; }, get sel() { return sel; }, get tab() { return tab; }, area, refresh,
    open(m, w = '') { mode = m; who = w; tab = 'r'; sel = ownedWear(getState()).r; sure = ''; msg = ['', true]; last = ''; root.classList.add('on'); document.body.classList.add('fitting'); build(); root.querySelector('.x').focus({ preventScroll: true }); },
    close() { mode = null; root.classList.remove('on'); root.replaceChildren(); document.body.classList.remove('fitting'); },
    say(text, ok) { msg = [text || '', ok]; refresh(true); }, rebuild() { if (mode) build(); },
  };
}
