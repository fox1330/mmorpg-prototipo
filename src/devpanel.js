import { POWER_LABELS as LABELS, EXPLOSION_LABELS as EX } from './powers/labels.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { KH_PATTERNS } from './bosses/kh/brain.js';
import { ECONOMY } from './economy/index.js';
import { PRESETS } from './graphics.js';
import { ELEMENTS, elementInfo } from './powers/elements.js';
import { CLOUD_MODES } from './clouds.js';
import { buildCombatPanel } from './combat/panel.js';
import { buildCameraPanel } from './camera-panel.js';
import { GAIT } from './anim/gait.js';
import { FLIGHT } from './anim/flight.js';
import { WEREWOLF_ENABLED } from './werewolf-switch.js';

// ---------------------------------------------------------------------------
// Painel dev: abas no topo, busca, visual escuro e compacto.
// Cada aba é um lil-gui próprio; a busca filtra os controles de todas as abas.
// Tecla ' (ao lado do 1) mostra/esconde. Aba e pastas abertas ficam salvas.
// ---------------------------------------------------------------------------
const style = document.createElement('style');
style.textContent = `
  #dev { position: fixed; top: 10px; right: 10px; width: 312px; max-height: calc(100vh - 20px); z-index: 20; display: flex; flex-direction: column;
    background: rgba(16,18,22,.86); backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.08); border-radius: 12px;
    box-shadow: 0 10px 30px rgba(0,0,0,.45); font-family: system-ui, sans-serif; color: #dfe3ea; overflow: hidden; }
  #dev .dev-body { flex: 1 1 auto; min-height: 0; }
  #dev .rz { position: absolute; z-index: 3; touch-action: none; }
  #dev .rz.l { left: 0; top: 14px; bottom: 14px; width: 7px; cursor: ew-resize; }
  #dev .rz.r { right: 0; top: 14px; bottom: 14px; width: 7px; cursor: ew-resize; }
  #dev .rz.b { left: 14px; right: 14px; bottom: 0; height: 7px; cursor: ns-resize; }
  #dev .rz.bl { left: 0; bottom: 0; width: 16px; height: 16px; cursor: nesw-resize; }
  #dev .rz.br { right: 0; bottom: 0; width: 16px; height: 16px; cursor: nwse-resize; }
  #dev .rz.br::after { content: ''; position: absolute; right: 3px; bottom: 3px; width: 8px; height: 8px; border-right: 2px solid rgba(255,255,255,.35); border-bottom: 2px solid rgba(255,255,255,.35); }
  /* confirmação (resetar sem querer) */
  .dev-ask { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; background: rgba(0,0,0,.45); font-family: system-ui, sans-serif; }
  .dev-ask .box { width: min(380px, 88vw); background: #161c26; color: #e6ebf2; border: 1px solid rgba(255,255,255,.14); border-radius: 12px; padding: 18px 18px 14px; box-shadow: 0 12px 40px rgba(0,0,0,.5); }
  .dev-ask h3 { margin: 0 0 8px; font-size: 16px; }
  .dev-ask p { margin: 0 0 16px; font-size: 13px; line-height: 1.45; opacity: .85; }
  .dev-ask .row { display: flex; gap: 8px; justify-content: flex-end; }
  .dev-ask button { border: 0; border-radius: 8px; padding: 9px 14px; font: 600 13px system-ui, sans-serif; cursor: pointer; background: rgba(255,255,255,.1); color: #fff; }
  .dev-ask button.danger { background: #c0392b; }
  #dev .rz:hover { background: rgba(106,168,255,.25); }
  #dev.min .rz.b, #dev.min .rz.bl, #dev.min .rz.br { display: none; }
  #dev.min.sized { height: auto !important; }
  #dev.min .dev-body, #dev.min .dev-tabs, #dev.min .dev-search { display: none; }
  #dev .dev-head { display: flex; align-items: center; gap: 8px; padding: 9px 10px 7px 14px; cursor: move; user-select: none; }
  #dev .dev-head b { font: 700 12px system-ui, sans-serif; letter-spacing: .6px; text-transform: uppercase; opacity: .8; flex: 1; }
  #dev .dev-head button { background: none; border: 0; color: #aab2c0; font-size: 15px; cursor: pointer; padding: 2px 6px; border-radius: 6px; }
  #dev .dev-head button:hover { background: rgba(255,255,255,.08); color: #fff; }
  #dev .dev-search { margin: 0 10px 8px; }
  #dev .dev-search input { width: 100%; box-sizing: border-box; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.08); border-radius: 8px;
    color: #eef; padding: 6px 10px; font: 13px system-ui, sans-serif; outline: none; }
  #dev .dev-search input:focus { border-color: #6aa8ff; background: rgba(255,255,255,.09); }
  #dev .dev-tabs { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; padding: 0 8px 8px; }
  #dev .dev-tabs button { background: transparent; border: 0; border-radius: 8px; color: #9aa3b2; cursor: pointer; padding: 5px 0 4px; font: 600 10px system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; gap: 1px; }
  #dev .dev-tabs button span { font-size: 16px; line-height: 18px; filter: grayscale(.6); }
  #dev .dev-tabs button:hover { background: rgba(255,255,255,.06); color: #dde; }
  #dev .dev-tabs button.on { background: rgba(106,168,255,.16); color: #fff; }
  #dev .dev-tabs button.on span { filter: none; }
  #dev .dev-body { overflow-y: auto; border-top: 1px solid rgba(255,255,255,.07); scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.2) transparent; }
  #dev .dev-empty { padding: 18px; text-align: center; opacity: .55; font-size: 12px; display: none; }
  #dev .lil-gui { --background-color: transparent; --text-color: #d6dbe4; --title-background-color: transparent; --title-text-color: #eef1f6;
    --widget-color: rgba(255,255,255,.07); --hover-color: rgba(255,255,255,.12); --focus-color: rgba(255,255,255,.16); --number-color: #8fc3ff; --string-color: #b6e3a0;
    --font-size: 12px; --input-font-size: 12px; --padding: 5px; --spacing: 5px; --widget-height: 22px; --name-width: 46%; --widget-border-radius: 5px; --folder-indent: 8px;
    --scrollbar-width: 6px; width: auto !important; }
  #dev .lil-gui.root > .title { display: none; }
  #dev .lil-gui.root > .children { padding: 2px 0 8px; }
  #dev .lil-gui .lil-gui > .title { font-weight: 600; border-radius: 6px; margin: 2px 6px 0; padding-left: 8px; }
  #dev .lil-gui .lil-gui > .title:hover { background: rgba(255,255,255,.05); }
  #dev .lil-gui.root > .children > .lil-gui > .title { font-size: 12.5px; color: #fff; }
  #dev .lil-gui .lil-gui .lil-gui > .title { opacity: .85; }
  #dev .lil-gui .controller { padding: 0 10px 0 14px; min-height: 26px; }
  #dev .lil-gui .controller.function button { background: rgba(106,168,255,.12); }
  #dev .lil-gui .controller.function button:hover { background: rgba(106,168,255,.25); }
  #dev .lil-gui .controller .name { color: #b9c1ce; }
  #dev .lil-gui .slider { border-radius: 5px; }
  #dev .lil-gui .slider .fill { border-right-color: #6aa8ff; background: rgba(106,168,255,.35); }
  #dev .lil-gui .controller.disabled { opacity: .6; }
  #dev .dev-hit .name { color: #fff !important; }
  #dev .dev-toast { font: 600 11.5px system-ui, sans-serif; padding: 0 12px; max-height: 0; overflow: hidden; transition: max-height .2s, padding .2s; color: #bfe6b0; }
  #dev .dev-toast.on { max-height: 40px; padding: 7px 12px; border-top: 1px solid rgba(255,255,255,.07); }
  #dev .dev-toast.err { color: #ff9a8a; }
  #dev .dev-toast.dirty { color: #ffd88a; }
`;
document.head.appendChild(style);

const TABS = [
  ['visual', '🎨', 'Visual'], ['world', '🌍', 'Mundo'], ['beings', '👥', 'Seres'],
  ['life', '❤️', 'Vida'], ['combat', '⚔️', 'Combate'], ['camera', '📷', 'Câmera'], ['powers', '✨', 'Poderes'], ['tools', '🛠', 'Extras'],
];
const SAVE = 'devpanel.v2';
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } })();
const persist = () => { try { localStorage.setItem(SAVE, JSON.stringify(saved)); } catch { /* sem storage */ } };

// janela de confirmação do painel: resolve true (confirmou) ou false. Enter confirma, Esc cancela
export function askConfirm(title, text, okLabel = 'Confirmar') {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'dev-ask';
    d.innerHTML = '<div class="box"><h3></h3><p></p><div class="row"><button data-k="no">Cancelar</button><button data-k="ok" class="danger"></button></div></div>';
    d.querySelector('h3').textContent = title;
    d.querySelector('p').textContent = text;
    d.querySelector('[data-k=ok]').textContent = okLabel;
    const done = (v) => { removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    const key = (e) => { if (e.code === 'Escape') { e.stopPropagation(); e.preventDefault(); done(false); } else if (e.code === 'Enter') { e.stopPropagation(); e.preventDefault(); done(true); } else e.stopPropagation(); };
    d.addEventListener('pointerdown', (e) => { if (e.target === d) done(false); });
    d.querySelector('[data-k=no]').onclick = () => done(false);
    d.querySelector('[data-k=ok]').onclick = () => done(true);
    addEventListener('keydown', key, true);
    document.body.appendChild(d);
    d.querySelector('[data-k=no]').focus();
  });
}

function createShell() {
  const root = document.createElement('div');
  root.id = 'dev';
  root.innerHTML = `<div class="dev-head"><b>Painel Dev</b><button data-a="save" title="Salvar configurações no código (src/config.json)">💾</button><button data-a="reset" title="Voltar para as configurações salvas">↺</button><button data-a="min" title="Minimizar">–</button><button data-a="hide" title="Esconder (tecla ')">×</button></div>
    <div class="dev-search"><input placeholder="Buscar ajuste…  (ex.: vento, vida, bloom)"></div><div class="dev-tabs"></div><div class="dev-body"><div class="dev-empty">Nada encontrado</div></div><div class="dev-toast"></div>`;
  document.body.appendChild(root);
  const tabsEl = root.querySelector('.dev-tabs'), body = root.querySelector('.dev-body'), search = root.querySelector('input');
  const empty = root.querySelector('.dev-empty');
  // painel fechado: os números "ao vivo" não precisam ser relidos 60 vezes por segundo
  let seenAt = -1e9, seen = false; const shown = () => { const n = performance.now(); if (n - seenAt > 300) { seenAt = n; seen = root.offsetWidth > 0; } return seen; };
  { const probe = new GUI({ autoPlace: false }), P = Object.getPrototypeOf(probe.add({ a: 0 }, 'a').constructor.prototype), f = P._listenCallback; probe.destroy();
    if (f && !P._slow) { P._slow = true; P._listenCallback = function () { if (shown()) f.call(this); else { cancelAnimationFrame(this._listenCallbackID); setTimeout(() => { if (this._listening) this._listenCallback(); }, 500); } }; } }
  const tabs = {};
  for (const [id, icon, label] of TABS) {
    const btn = document.createElement('button');
    btn.innerHTML = `<span>${icon}</span>${label}`;
    tabsEl.appendChild(btn);
    const gui = new GUI({ container: body, title: label });
    tabs[id] = { btn, gui };
    btn.onclick = () => { search.value = ''; select(id); };
  }
  let current = null;
  function select(id) {
    current = tabs[id] ? id : TABS[0][0];
    saved.tab = current; persist();
    filter('');
  }
  // busca: mostra só os controles cujo nome bate, em todas as abas, com as pastas abertas
  function filter(q) {
    q = q.trim().toLowerCase();
    let any = false;
    for (const [id, t] of Object.entries(tabs)) {
      t.btn.classList.toggle('on', !q && id === current);
      if (!q) {
        t.gui.domElement.style.display = id === current ? '' : 'none';
        for (const c of t.gui.controllersRecursive()) { c.domElement.style.display = ''; c.domElement.classList.remove('dev-hit'); }
        for (const f of t.gui.foldersRecursive()) { f.domElement.style.display = ''; if (f._searchOpened) { f.close(); f._searchOpened = false; } }
        continue;
      }
      let tabHit = false;
      const folderHit = new Set();
      for (const f of t.gui.foldersRecursive()) if (f._title.toLowerCase().includes(q)) folderHit.add(f);
      const under = (c) => { for (let p = c.parent; p; p = p.parent) if (folderHit.has(p)) return true; return false; };
      for (const c of t.gui.controllersRecursive()) {
        const hit = c._name.toLowerCase().includes(q) || under(c);
        c.domElement.style.display = hit ? '' : 'none';
        c.domElement.classList.toggle('dev-hit', c._name.toLowerCase().includes(q));
        if (hit) { tabHit = true; for (let p = c.parent; p && p !== t.gui; p = p.parent) if (p._closed) { p.open(); p._searchOpened = true; } }
      }
      for (const f of t.gui.foldersRecursive()) {
        const vis = f.controllersRecursive().some((c) => c.domElement.style.display !== 'none');
        f.domElement.style.display = vis ? '' : 'none';
      }
      t.gui.domElement.style.display = tabHit ? '' : 'none';
      any ||= tabHit;
    }
    empty.style.display = q && !any ? 'block' : 'none';
  }
  search.addEventListener('input', () => filter(search.value));
  search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { search.value = ''; filter(''); search.blur(); } });
  search.addEventListener('keyup', (e) => e.stopPropagation());
  // minimizar / esconder / arrastar
  const setMin = (v) => { root.classList.toggle('min', v); saved.min = v; persist(); };
  // permissão (multiplayer: só host/admin usam o painel)
  let allowed = true;
  let extraHeaders = () => ({});
  let saveBase = ''; // multiplayer: endereço do servidor do jogo (a página pode estar em outro site, ex.: GitHub)
  const setHidden = (v) => { if (!allowed) { root.style.display = 'none'; return; } root.style.display = v ? 'none' : 'flex'; saved.hidden = v; persist(); };
  root.querySelector('[data-a=min]').onclick = () => setMin(!root.classList.contains('min'));
  root.querySelector('[data-a=hide]').onclick = () => setHidden(true);
  const head = root.querySelector('.dev-head');
  head.addEventListener('dblclick', () => setMin(!root.classList.contains('min')));
  head.addEventListener('pointerdown', (e) => {
    if (e.target.tagName === 'BUTTON') return;
    const r = root.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const move = (ev) => {
      const x = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)), y = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy));
      root.style.left = x + 'px'; root.style.top = y + 'px'; root.style.right = 'auto';
      saved.pos = [x, y];
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); persist(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  // ---------- salvar / resetar configurações ----------
  // Cada ajuste tem uma chave "aba/pasta/subpasta/propriedade". O arquivo src/config.json guarda só o que
  // difere do padrão do código; ao abrir o jogo ele é aplicado por cima. Resetar = padrão do código + arquivo.
  const toast = root.querySelector('.dev-toast');
  let toastT = 0;
  function say(msg, cls = '', ms = 2600) {
    toast.textContent = msg; toast.className = 'dev-toast on ' + cls;
    clearTimeout(toastT);
    if (ms) toastT = setTimeout(() => { toast.className = 'dev-toast'; }, ms);
  }
  const SKIP = new Set(['flying']);
  // gráficos e grama dependem do computador (presets / F3): não vão para o arquivo de todos
  const PER_PC = ['visual/Gráficos/', 'visual/Grama/'];
  let entries = null; // [{ key, c, def }]
  function collect() {
    entries = [];
    const seen = new Set();
    for (const [id, t] of Object.entries(tabs)) {
      for (const c of t.gui.controllersRecursive()) {
        if (c._disabled || SKIP.has(c.property)) continue;
        const v = c.getValue();
        if (!['number', 'boolean', 'string'].includes(typeof v)) continue;
        const path = []; for (let g = c.parent; g && g.parent; g = g.parent) path.unshift(g._title);
        let key = [id, ...path, c.property].join('/');
        if (seen.has(key) || PER_PC.some((p) => key.startsWith(p))) continue;
        seen.add(key);
        entries.push({ key, c, def: v });
      }
    }
  }
  const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
  function apply(cfg, onlyFile = false) {
    let n = 0;
    for (const e of entries) {
      if (onlyFile && !(e.key in cfg)) continue;
      const want = e.key in cfg ? cfg[e.key] : e.def;
      if (typeof want !== typeof e.def) continue;
      if (!same(e.c.getValue(), want)) { e.c.setValue(want); n++; }
      e.c.updateDisplay();
    }
    return n;
  }
  async function load() {
    try {
      const r = await fetch('./src/config.json?' + Date.now(), { cache: 'no-store' });
      return r.ok ? await r.json() : {};
    } catch { return {}; }
  }
  async function save() {
    const out = {};
    // lobisomem desligado: os ajustes salvos dele (sem controle no painel) continuam no arquivo
    if (!WEREWOLF_ENABLED) for (const [k, v] of Object.entries(await load())) if (/Lobisomem|werewolf|\/Aldeões\/flee/.test(k)) out[k] = v;
    for (const e of entries) { const v = e.c.getValue(); if (!same(v, e.def)) out[e.key] = v; }
    try {
      const r = await fetch(saveBase + '/__config', { method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders() }, body: JSON.stringify(out) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'reinicie o servidor (node server.js) para ativar o salvar');
      say(`💾 Salvo em src/config.json · ${Object.keys(out).length} ajustes diferentes do padrão`);
    } catch (e) { say('Não salvou: ' + e.message, 'err', 6000); }
  }
  async function reset() {
    if (!(await askConfirm('Voltar ao que está salvo?', 'Todas as mudanças que você fez no painel e ainda não salvou (💾) vão ser desfeitas.', 'Desfazer mudanças'))) return;
    const n = apply(await load());
    say(n ? `↺ ${n} ajustes voltaram ao que estava salvo` : '↺ Já está igual ao salvo');
  }
  async function factory() {
    if (!(await askConfirm('Apagar tudo que está salvo?', 'Todas as configurações salvas são apagadas e o jogo volta ao padrão original do código. Não dá para desfazer.', 'Apagar e voltar ao padrão'))) return;
    apply({});
    try {
      const r = await fetch(saveBase + '/__config', { method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders() }, body: '{}' });
      if (!r.ok) throw new Error('reinicie o servidor (node server.js)');
      say('Configurações salvas apagadas: tudo no padrão original');
    } catch (e) { say('Não apagou: ' + e.message, 'err', 6000); }
  }
  async function setupConfig() {
    collect();
    const n = apply(await load(), true);
    if (n) say(`Configurações salvas aplicadas (${n})`, '', 2000);
  }
  root.querySelector('[data-a=save]').onclick = save;
  root.querySelector('[data-a=reset]').onclick = reset;

  // esticar o painel: bordas esquerda/direita (largura), de baixo (altura) e os cantos
  const MINW = 260, MINH = 160;
  const applySize = (w, h) => {
    if (w) root.style.width = Math.max(MINW, Math.min(innerWidth - 10, w)) + 'px';
    if (h) { root.style.height = Math.max(MINH, Math.min(innerHeight - 10, h)) + 'px'; root.style.maxHeight = 'none'; root.classList.add('sized'); }
  };
  for (const side of ['l', 'r', 'b', 'bl', 'br']) {
    const h = document.createElement('div'); h.className = 'rz ' + side; root.appendChild(h);
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const r = root.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
      root.style.left = r.left + 'px'; root.style.top = r.top + 'px'; root.style.right = 'auto';
      const move = (ev) => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (side.includes('l')) { const w = Math.max(MINW, Math.min(r.right, r.width - dx)); root.style.left = (r.right - w) + 'px'; applySize(w, 0); }
        if (side.includes('r')) applySize(r.width + dx, 0);
        if (side.includes('b')) applySize(0, r.height + dy);
        const b = root.getBoundingClientRect(); saved.pos = [b.left, b.top]; saved.size = [b.width, root.classList.contains('sized') ? b.height : 0];
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); persist(); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  }
  if (saved.size) applySize(saved.size[0], saved.size[1]);

  if (saved.pos) { root.style.left = saved.pos[0] + 'px'; root.style.top = saved.pos[1] + 'px'; root.style.right = 'auto'; }
  if (saved.min) root.classList.add('min');
  if (saved.hidden === undefined) saved.hidden = true; // começa escondido: a tecla ' (à esquerda do 1) abre
  if (saved.hidden) root.style.display = 'none';
  return {
    root, tabs, select, filter,
    finish() {
      // lembra quais pastas estavam abertas
      const keyOf = (f) => { const p = []; for (let g = f; g && g.parent; g = g.parent) p.unshift(g._title); return p.join("/"); };
      // primeira vez: só a primeira pasta de cada aba começa aberta
      const open = new Set(saved.open || Object.entries(tabs).map(([id, t]) => t.gui.folders[0] && id + "/" + keyOf(t.gui.folders[0])).filter(Boolean));
      for (const [id, t] of Object.entries(tabs)) {
        for (const f of t.gui.foldersRecursive()) {
          const key = id + '/' + keyOf(f);
          if (open.has(key)) f.open(); else f.close();
          f.$title.addEventListener("click", () => setTimeout(() => {
            if (f._searchOpened) return;
            if (f._closed) open.delete(key); else open.add(key);
            saved.open = [...open]; persist();
          }));
        }
      }
      select(saved.tab || TABS[0][0]);
      this.ready = setupConfig(); // termina quando o config.json salvo foi aplicado
    },
    toggle() { if (allowed) setHidden(root.style.display !== 'none'); },
    get allowed() { return allowed; },
    // multiplayer: libera ou bloqueia o painel (quem não é host/admin não vê)
    setAllowed(v) { allowed = v; root.style.display = v && !saved.hidden ? 'flex' : 'none'; },
    setSaveHeaders(fn) { extraHeaders = fn; },
    setSaveBase(url) { saveBase = url || ''; },
    // grava um arquivo no servidor do jogo (ex.: /__quests), com a mesma permissão do Salvar
    async post(path, data) {
      try {
        const r = await fetch(saveBase + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders() }, body: JSON.stringify(data) });
        const j = await r.json().catch(() => ({}));
        return r.ok ? { ok: true, ...j } : { ok: false, error: j.error || 'reinicie o servidor (node server.js) para ativar o salvar' };
      } catch (e) { return { ok: false, error: 'sem servidor: ' + e.message }; }
    },
    // atualiza os valores mostrados (mudanças vindas da rede)
    refresh() { for (const t of Object.values(tabs)) for (const c of t.gui.controllersRecursive()) c.updateDisplay(); },
    save, reset, factory,
  };
}

// Slider cujo máximo cresce: ao digitar no campo um valor acima do máximo,
// o limite do slider passa a ser esse valor (em vez de o lil-gui travar no máximo antigo).
function expandable(ctrl) {
  const grow = () => {
    const v = parseFloat(ctrl.$input.value);
    if (Number.isFinite(v) && v > ctrl._max) ctrl.max(v);
  };
  // fase de captura: roda antes do lil-gui ler e limitar o valor
  ctrl.domElement.addEventListener('input', grow, true);
  ctrl.domElement.addEventListener('change', grow, true);
  ctrl.domElement.addEventListener('keydown', (e) => { if (e.key === 'Enter') grow(); }, true);
  ctrl.domElement.addEventListener('blur', grow, true);
  return ctrl;
}

// SEM LIMITE MÁXIMO em nenhum parâmetro: todo controle numérico do painel (de qualquer aba, pasta ou
// painel de outros módulos) passa por aqui. O máximo do slider é só a escala visual: digitar um valor maior
// aumenta o slider, e soltar o slider no fim da barra estica a escala (dobra) para dar mais espaço.
const _add = GUI.prototype.add;
GUI.prototype.add = function (...a) {
  const c = _add.apply(this, a);
  if (c && c.$input && typeof c.max === 'function' && c._hasSlider && !c._unlimited) {
    c._unlimited = true;
    expandable(c);
    c.domElement.addEventListener('pointerup', () => { if (c.getValue() >= c._max && c._max > 0) c.max(c._max * 2); }, true);
  }
  return c;
};

// Painel de desenvolvimento. Tecla ' (aspas, ao lado do 1) mostra/esconde.
export function createDevPanel({ wet, cityLife = null, character = null, unlocks = null, loadout = null, worldEvents = null, training, cutscenes, wind, shake, leaves, grass, werewolf, player, destruction, mapCarve = null, dayNight, clouds, gfx, mountains, npcs, lakes, animals, dust, powers, powerUp, forms, progress, bosses, quests, touch, health, hud, windstorm, importer, combatCtx, extras = [] }) {
  const shell = createShell();
  const T = (id) => shell.tabs[id].gui;
  const visual = T('visual'), world = T('world'), beings = T('beings'), life = T('life'), pw = T('powers'), tools = T('tools');

  // ----- Gráficos -----
  const gs = gfx.settings;
  const custom = () => { gs.preset = 'Personalizado'; gfx.apply(); };
  const fgx = visual.addFolder('Gráficos');
  fgx.add(gs, 'preset', PRESETS).name('Preset').listen().onChange((v) => { if (v !== 'Personalizado') gfx.applyPreset(v); });
  fgx.add(gs, 'pixelRatio', 0.5, 2, 0.05).name('Resolução (pixel ratio)').listen().onChange(custom);
  fgx.add(gs, 'exposure', 0.2, 2, 0.01).name('Exposição').listen().onChange(custom);
  fgx.add(gs, 'shadows').name('Sombras').listen().onChange(custom);
  fgx.add(gs, 'shadowRes', [512, 1024, 2048, 4096, 8192]).name('Qualidade da sombra').listen().onChange(custom);
  fgx.add(gs, 'softShadows').name('Sombras suaves').listen().onChange(custom);
  expandable(fgx.add(gs, 'shadowDistance', 5, 120, 1).name('Área da sombra (m)').listen().onChange(custom));
  fgx.add(gs, 'shadowEvery', 1, 6, 1).name('Sombra: refaz a cada N quadros').listen().onChange(custom);
  fgx.add(gs, 'msaa', [0, 2, 4]).name('Antisserrilhado (0 = desligado)').listen().onChange(custom);
  expandable(fgx.add(gs, 'drawDistance', 40, 2000, 10).name('Distância de desenho dos objetos (m)').listen().onChange(custom));
  fgx.add(gs, 'terrainDetail', [120, 160, 240, 480]).name('Detalhe do terreno').listen().onChange(custom);
  // luzes e partículas (o que mais pesa em PC fraco depois da resolução e das sombras)
  fgx.add(gs, 'fxLights', 0, 4, 1).name('Luzes dos poderes (0–4)').listen().onChange(custom);
  fgx.add(gs, 'lampLights').name('Luz dos lampiões à noite').listen().onChange(custom);
  expandable(fgx.add(gs, 'particles', 0.05, 2, 0.05).name('Partículas: quantidade (x)').listen().onChange(custom));
  fgx.add(gs, 'maxParticles', 0.05, 1, 0.05).name('Partículas: limite (fração)').listen().onChange(custom);
  fgx.add(gs, 'bloom').name('Bloom (brilho)').listen().onChange(custom);
  fgx.add(gs, 'bloomStrength', 0, 2, 0.01).name('Força do bloom').listen().onChange(custom);
  fgx.add(gs, 'bloomThreshold', 0, 2, 0.01).name('Limiar do bloom').listen().onChange(custom);
  fgx.add(gs, 'godRays').name('Raios de sol').listen().onChange(custom);
  fgx.add(gs, 'lens').name('Distorção (poderes)').listen().onChange(custom);
  expandable(fgx.add(gs, 'godRayIntensity', 0, 3, 0.01).name('Intensidade dos raios').listen().onChange(custom));
  fgx.add(gs, 'grading').name('Color grading').listen().onChange(custom);
  fgx.add(gs, 'saturation', 0, 2, 0.01).name('Saturação').listen().onChange(custom);
  fgx.add(gs, 'contrast', 0.5, 1.5, 0.01).name('Contraste').listen().onChange(custom);
  fgx.add(gs, 'warmth', -1, 1, 0.01).name('Temperatura').listen().onChange(custom);
  fgx.add(gs, 'vignette', 0, 1, 0.01).name('Vinheta').listen().onChange(custom);

  // ----- Céu e tempo -----
  const dn = dayNight.settings;
  const fsky = visual.addFolder('Céu e tempo');
  fsky.add(dn, 'time', 0, 24, 0.01).name('Hora do dia').listen();
  expandable(fsky.add(dn, 'dayMinutes', 0.5, 60, 0.5).name('Duração do dia (min)'));
  fsky.add(dn, 'paused').name('Pausar tempo');
  fsky.add(dn, 'sunHeight', 5, 90, 1).name('Altura máx. do sol (°)');
  fsky.add(dn, 'direction', -180, 180, 1).name('Direção do nascente (°)');
  expandable(fsky.add(dn, 'sunIntensity', 0, 6, 0.05).name('Intensidade do sol'));
  expandable(fsky.add(dn, 'moonIntensity', 0, 2, 0.01).name('Intensidade da lua'));
  fsky.add(dn, 'stars', 0, 2, 0.01).name('Estrelas');
  fsky.add(dn, 'nightLight', 0, 2, 0.01).name('Claridade da noite');
  const jump = (h) => () => { dn.time = h; };
  fsky.add({ f: jump(6) }, 'f').name('Ir para amanhecer (6h)');
  fsky.add({ f: jump(12) }, 'f').name('Ir para meio-dia (12h)');
  fsky.add({ f: jump(18) }, 'f').name('Ir para pôr do sol (18h)');
  fsky.add({ f: jump(0) }, 'f').name('Ir para meia-noite (0h)');

  // ----- Montanhas -----
  const ms = mountains.settings;
  const fmt = visual.addFolder('Montanhas');
  fmt.add(ms, 'visible').name('Visíveis');
  expandable(fmt.add(ms, 'height', 0.1, 3, 0.05).name('Altura (x)'));
  expandable(fmt.add(ms, 'distance', 0.5, 3, 0.05).name('Distância (x)'));
  fmt.add(ms, 'haze', 0, 1, 0.01).name('Névoa');
  expandable(fmt.add(ms, 'sink', 0, 200, 1).name('Afundar base (m)'));
  fmt.add(ms, 'mist', 0, 1, 0.01).name('Neblina na base');
  expandable(fmt.add(ms, 'mistHeight', 5, 300, 1).name('Altura da neblina (m)'));
  fmt.add(ms, 'snow', 0, 1.1, 0.01).name('Linha da neve');

  // ----- Nuvens -----
  const cs = clouds.settings;
  const fcl = visual.addFolder('Nuvens');
  fcl.add(cs, 'mode', CLOUD_MODES).name('Modo').listen().onChange(() => { gs.preset = 'Personalizado'; });
  fcl.add(cs, 'coverage', 0, 1, 0.01).name('Cobertura');
  expandable(fcl.add(cs, 'density', 0, 3, 0.01).name('Densidade'));
  expandable(fcl.add(cs, 'speed', 0, 5, 0.05).name('Velocidade (x vento)'));
  const fvol = fcl.addFolder('Volumétrica');
  expandable(fvol.add(cs, 'bottom', 20, 2000, 5).name('Altura da base (m)'));
  expandable(fvol.add(cs, 'thickness', 30, 2000, 5).name('Espessura (m)'));
  expandable(fvol.add(cs, 'maxDistance', 1000, 20000, 100).name('Distância máxima (m)'));
  fvol.add(cs, 'shadows').name('Sombra no chão');
  fvol.add(cs, 'shadowStrength', 0, 1, 0.01).name('Força da sombra');
  fvol.add(cs, 'behindMountains').name('Montanhas atrás das nuvens');
  expandable(fvol.add(cs, 'backdrop', 200, 5000, 10).name('Fundo a partir de (m)'));
  expandable(fvol.add(cs, 'scale', 0.2, 4, 0.05).name('Tamanho das formações'));
  fvol.add(cs, 'steps', 8, 128, 1).name('Qualidade (passos)').listen().onChange(() => { gs.preset = 'Personalizado'; });
  fvol.add(cs, 'lightSteps', 0, 6, 1).name('Passos de luz').listen();
  fvol.add(cs, 'resolution', { 'Inteira': 1, 'Metade': 0.5, 'Um terço': 0.34, 'Um quarto': 0.25 }).name('Resolução').listen();
  const fsim = fcl.addFolder('Simples');
  fsim.add(cs, 'simpleCount', 0, 400, 1).name('Quantidade').listen();
  expandable(fsim.add(cs, 'simpleHeight', 100, 1500, 10).name('Altura (m)'));
  expandable(fsim.add(cs, 'simpleSize', 0.2, 4, 0.05).name('Tamanho'));

  const fg = visual.addFolder('Grama');
  const gcustom = () => { gs.preset = 'Personalizado'; };
  fg.add(grass.settings, 'enabled').name('Mostrar grama').listen().onChange(gcustom);
  fg.add(grass.settings, 'quality', ['Alta', 'Leve']).name('Qualidade').listen().onChange(gcustom);
  fg.add(grass.settings, 'segments', 1, 6, 1).name('Gomos por lâmina (1 = leve)').listen().onChange(gcustom);
  fg.add(grass.settings, 'width', 0.3, 4, 0.05).name('Largura das lâminas (x)').listen().onChange(gcustom);
  fg.add(grass.settings, 'height', 0.2, 3, 0.05).name('Altura das lâminas (x)').listen().onChange(gcustom);
  expandable(fg.add(grass.settings, 'distance', 5, 120, 1).name('Distância (m)').listen().onChange(gcustom));
  expandable(fg.add(grass.settings, 'density', 1, 40, 1).name('Densidade (/m²)').listen().onChange(gcustom));
  fg.add(grass.settings, 'blades').name('Lâminas desenhadas').listen().disable();
  fg.add(grass.settings, 'capacity').name('Lâminas alocadas').listen().disable();
  fg.add(grass.settings, 'castShadows').name('Projetar sombras').listen();
  expandable(fg.add(grass.settings, 'castDistance', 5, 60, 1).name('Distância da sombra (m)').listen());
  fg.add(grass.settings, 'shadows').name('Receber sombras');
  fg.add(grass.settings, 'shadowStrength', 0, 1, 0.01).name('Força da sombra');
  expandable(fg.add(grass.settings, 'sss', 0, 3, 0.01).name('Subsurface (SSS)'));
  fg.add(grass.settings, 'sssPower', 1, 16, 0.1).name('Foco do SSS');

  const frain = visual.addFolder('Asfalto molhado');
  frain.add(wet.settings, 'rain').name('Reflexo de chuva no asfalto').listen();
  frain.add(wet.settings, 'wetness', 0.1, 1.2, 0.01).name('Quantidade de água').listen();
  frain.add(gs, 'wetReflections').name('Poças espelham a cidade (pesa)').listen().onChange(custom);
  frain.add(gs, 'wetResolution', 0.15, 1, 0.05).name('Resolução do espelho').listen().onChange(custom);

  if (cityLife) {
    const fcl = world.addFolder('Cidade viva'), cls = cityLife.settings;
    fcl.add(cls, 'enabled').name('Trânsito e pedestres').listen();
    fcl.add(cls, 'cars', 0, 40, 1).name('Carros andando').listen();
    fcl.add(cls, 'people', 0, 80, 1).name('Pedestres').listen();
    fcl.add(cls, 'birds', 0, 48, 1).name('Pombos').listen();
    fcl.add(cls, 'steam').name('Vapor dos bueiros').listen();
  }

  const flk = visual.addFolder('Lagos');
  const lks = lakes.settings;
  flk.add(lks, 'reflections').name('Reflexo real').listen();
  flk.add(lks, 'resolution', 0.15, 1, 0.05).name('Resolução do reflexo').listen();
  expandable(flk.add(lks, 'reflectDistance', 5, 300, 5).name('Reflete a partir de (m da beira)'));
  flk.add(lks, 'reflectGrass').name('Grama no reflexo');
  flk.add(lks, 'reflectivity', 0, 1.5, 0.01).name('Refletividade');
  flk.add(lks, 'distortion', 0, 0.15, 0.001).name('Distorção das ondas');
  expandable(flk.add(lks, 'waveScale', 0.2, 4, 0.05).name('Tamanho das ondas'));
  expandable(flk.add(lks, 'specular', 0, 4, 0.05).name('Brilho especular'));
  expandable(flk.add(lks, 'shininess', 10, 1500, 5).name('Foco do brilho'));

  const fdu = world.addFolder('Poeira');
  const dss = dust.settings;
  fdu.add(dss, 'enabled').name('Ativa');
  expandable(fdu.add(dss, 'burst', 0, 3, 0.05).name('Poeira ao desabar (x)'));
  expandable(fdu.add(dss, 'burstSize', 0.2, 3, 0.05).name('Tamanho da poeira (x)'));
  expandable(fdu.add(dss, 'burstLife', 1, 20, 0.5).name('Duração da poeira (s)'));
  expandable(fdu.add(dss, 'landing', 0, 4, 0.05).name('Poeira de pedaço batendo no chão (x)'));
  expandable(fdu.add(dss, 'follow', 0, 2, 0.05).name('Poeira segue a velocidade do poder (x)'));
  expandable(fdu.add(dss, 'followMax', 0, 150, 1).name('Velocidade máxima herdada (m/s)'));
  expandable(fdu.add(dss, 'burstBudget', 100, 4000, 50).name('Poeira nova por quadro (desempenho)'));
  fdu.add(dss, 'dirt').name('Terra com vento forte');
  fdu.add(dss, 'dirtThreshold', 0.3, 3, 0.05).name('Vento que levanta terra');
  expandable(fdu.add(dss, 'dirtRate', 0, 4, 0.05).name('Quantidade de terra (x)'));
  expandable(fdu.add(dss, 'dirtRadius', 10, 100, 1).name('Raio da terra (m)'));
  fdu.add(dss, 'gustDirt').name('Terra no redemoinho');
  fdu.add(dss, 'opacity', 0, 2, 0.05).name('Opacidade');
  fdu.add(dss, 'alive').name('Partículas vivas').listen().disable();

  const fan = beings.addFolder('Animais');
  fan.add(animals.settings, 'visible').name('Visíveis');
  fan.add(animals.settings, 'speed', 0.2, 3, 0.05).name('Velocidade (x)');
  fan.add(animals.settings, 'panic').name('Se assustam');
  expandable(fan.add(animals.settings, 'panicDistance', 5, 80, 1).name('Distância do susto (m)'));
  fan.add(animals.settings, 'windPanic', 0.5, 3, 0.05).name('Vento que assusta');

  const ffly = life.addFolder('Voo (tecla F)');
  ffly.add(player, 'flying').name('Voando').listen();
  expandable(ffly.add(player.fly, 'speed', 2, 60, 0.5).name('Velocidade'));
  expandable(ffly.add(player.fly, 'fastSpeed', 5, 120, 1).name('Velocidade (Shift)'));
  expandable(ffly.add(player.fly, 'vertical', 1, 40, 0.5).name('Subir/descer'));
  expandable(ffly.add(player.fly, 'maxHeight', 10, 600, 5).name('Altura máxima (m)'));
  const fpose = ffly.addFolder('Pose do voo'); // anim/flight.js
  for (const [k, n] of [['arms', 'Braços abertos parado (x)'], ['knee', 'Joelho levantado parado (x)'], ['palms', 'Palmas para cima parado'], ['chest', 'Peito estufado parado (x)'], ['chin', 'Cabeça para baixo parado (x)'], ['float', 'Flutuação parado (x)'], ['lean', 'Deitar o corpo ao voar (x)'], ['roll', 'Rolar nas curvas (x)'], ['brake', 'Peito para cima ao frear (x)'], ['flutter', 'Tremor das pernas (x)'], ['smooth', 'Rapidez das mudanças (x)']]) fpose.add(FLIGHT, k, k === 'smooth' ? 0.2 : 0, 2, 0.05).name(n);
  fpose.close();
  // queda rápida (src/moves/dive.js): player.dive são as configurações
  const fdive = player.dive ? life.addFolder('Queda rápida (no ar, segurar Ctrl)') : null;
  if (fdive) {
    const dv = player.dive;
    fdive.add(dv, 'enabled').name('Ativa');
    expandable(fdive.add(dv, 'accel', 10, 300, 1).name('Puxão para baixo (m/s²)'));
    expandable(fdive.add(dv, 'maxSpeed', 10, 150, 1).name('Velocidade máx. (m/s)'));
    expandable(fdive.add(dv, 'minImpact', 0, 60, 0.5).name('Velocidade p/ impacto (m/s)'));
    expandable(fdive.add(dv, 'radius', 0.5, 30, 0.5).name('Raio mín. (m)'));
    expandable(fdive.add(dv, 'radiusMax', 0.5, 40, 0.5).name('Raio máx. (m)'));
    expandable(fdive.add(dv, 'damage', 0, 300, 1).name('Dano mín.'));
    expandable(fdive.add(dv, 'damageMax', 0, 500, 1).name('Dano máx.'));
    expandable(fdive.add(dv, 'force', 0, 80, 0.5).name('Empurrão'));
    expandable(fdive.add(dv, 'houseDamage', 0, 5, 0.05).name('Dano nas casas'));
    expandable(fdive.add(dv, 'wind', 0, 30, 0.5).name('Onda de vento'));
    expandable(fdive.add(dv, 'shake', 0, 4, 0.05).name('Tremor da tela (x)'));
    expandable(fdive.add(dv, 'effects', 0, 3, 0.05).name('Poeira (x)'));
  }
  // voo e queda rápida vão para o fim da aba (Jogador primeiro)
  const moveToEnd = () => {
    for (const f of [ffly, fdive]) {
      if (!f) continue;
      life.$children.appendChild(f.domElement);
      for (const arr of [life.folders, life.children]) arr.push(arr.splice(arr.indexOf(f), 1)[0]);
    }
  };

  const fn = beings.addFolder('Aldeões');
  // (quais NPCs existem e onde ficam: Editor F4 → aba NPCs)
  fn.add(npcs.settings, 'speed', 0.2, 3, 0.05).name('Velocidade (x)');
  fn.add(npcs.settings, 'talkDistance', 1, 6, 0.1).name('Distância p/ falar (m)');
  if (WEREWOLF_ENABLED) {
    fn.add(npcs.settings, 'flee').name('Fogem do lobisomem');
    expandable(fn.add(npcs.settings, 'fleeDistance', 5, 60, 1).name('Distância da fuga (m)'));
  }
  fn.add(npcs.settings, 'sleepAtNight').name('Dormem à noite');
  fn.add(npcs.settings, 'showNames').name('Mostrar nomes');
  fn.add(npcs.settings, 'windReact', 0.3, 3, 0.05).name('Vento: se proteger');
  fn.add(npcs.settings, 'windFly').name('Vento arrasta aldeões');
  fn.add(npcs.settings, 'windLift', 0.5, 4, 0.05).name('Vento: tira do chão');
  expandable(fn.add(npcs.settings, 'windForce', 0.1, 4, 0.05).name('Força do arrasto'));
  fn.add({ go: () => npcs.respawn() }, 'go').name('Reposicionar aldeões');

  // eventos do mundo (src/events/): chuva de estrelas, baú, fenda, colosso. Desligados por padrão; só no jogo solo
  if (worldEvents) {
    const fe = world.addFolder('Eventos do mundo'), es = worldEvents.settings;
    fe.add(es, 'enabled').name('Ativo');
    fe.add(es, 'firstDelay', 0, 600, 5).name('1º evento depois de (s)');
    fe.add(es, 'minGap', 10, 1200, 5).name('Intervalo mínimo (s)');
    fe.add(es, 'maxGap', 10, 1800, 5).name('Intervalo máximo (s)');
    fe.add(es, 'rewardMul', 0, 5, 0.1).name('Recompensa (x)');
    fe.close();
  }
  const fw = world.addFolder('Vento');
  expandable(fw.add(wind, 'strength', 0, 3, 0.01).name('Intensidade').listen());
  fw.add(wind, 'direction', 0, 360, 1).name('Direção base (°)');
  fw.add(wind, 'wander').name('Muda de direção sozinho');
  expandable(fw.add(wind, 'wanderAngle', 0, 180, 1).name('Desvio máximo (°)'));
  expandable(fw.add(wind, 'wanderTime', 2, 60, 0.5).name('Tempo entre mudanças (s)'));
  fw.add(wind, 'gustiness', 0, 1, 0.01).name('Oscilação da força');
  expandable(fw.add(wind, 'eventGain', 0, 1, 0.01).name('Poderes somam ao vento geral (0 = não)'));
  expandable(fw.add(wind, 'eventMax', 0, 6, 0.05).name('Máx. somado pelas explosões'));
  expandable(fw.add(wind, 'eventDecay', 0.5, 30, 0.5).name('Tempo p/ acalmar (s)'));
  expandable(fw.add(wind, 'linger', 0.2, 10, 0.1).name('Assentar da sucção (s)'));
  expandable(fw.add(wind, 'waveRecover', 0.1, 3, 0.05).name('Onda: tempo p/ grama voltar (s)'));
  fw.add(wind, 'waveBounce', 0, 1, 0.01).name('Onda: rebote ao voltar');
  expandable(fw.add(wind, 'waveDrag', 0.05, 5, 0.01).name('Onda: arrasto do ar (alcance ≈ vel./arrasto)'));
  fw.add(wind, 'waveSpread', 0, 1.5, 0.01).name('Onda: perda ao se espalhar');
  fw.add(wind, 'reachByStrength').name('Onda: alcance pela força');
  expandable(fw.add(wind, 'energyLoss', 0.01, 2, 0.01).name('Onda: força perdida por metro'));
  fw.add(wind, 'current').name('Força atual').listen().disable();
  fw.add(wind, 'currentDir').name('Direção atual (°)').listen().disable();

  if (windstorm) {
    const fst = world.addFolder('Ventania (módulo)');
    const ss = windstorm.settings;
    fst.add(ss, 'target', ['nenhum', 'jogador', ...(WEREWOLF_ENABLED ? ['lobisomem'] : [])]).name('Em volta de');
    expandable(fst.add(ss, 'radius', 1, 40, 0.5).name('Raio (m)'));
    expandable(fst.add(ss, 'strength', 0, 4, 0.05).name('Força'));
    fst.add(ss, 'fade', 0.05, 6, 0.05).name('Ligar/desligar suave (s)');
    fst.add(ss, 'vortex').name('Redemoinho de folhas');
    fst.add(windstorm.vortex.settings, 'count', 0, windstorm.vortex.max, 10).name('Folhas no redemoinho');
  }

  const fs = world.addFolder('Tremor de tela');
  fs.add(shake, 'enabled').name('Ativo');
  fs.add(shake, 'amplitude', 0, 1.5, 0.01).name('Amplitude (°)');
  fs.add(shake, 'hzPerWind', 0, 10, 0.1).name('Hz por vento');
  fs.add(shake, 'frequency').name('Frequência atual (Hz)').listen().disable();

  const fl = world.addFolder('Folhas ao vento');
  const ls = leaves.settings;
  fl.add(ls, 'enabled').name('Ativo');
  fl.add(ls, 'minWind', 0, 3, 0.05).name('Vento mínimo');
  fl.add(ls, 'fullWind', 0, 3, 0.05).name('Vento p/ máximo');
  fl.add(ls, 'count', 0, leaves.maxParticles, 100).name('Quantidade').listen();
  fl.add(ls, 'size', 0.05, 0.8, 0.01).name('Tamanho (m)');
  fl.add(ls, 'speed', 0, 3, 0.05).name('Velocidade');
  fl.add(ls, 'turbulence', 0, 3, 0.05).name('Turbulência');
  fl.add(ls, 'height', 2, 40, 1).name('Altura máx (m)');
  fl.add(ls, 'area', 30, 250, 5).name('Área (m)');
  fl.add(ls, 'autumn', 0, 1, 0.01).name('% folhas secas');
  fl.add(ls, 'active').name('No ar agora').listen().disable();

  const fd = world.addFolder('Destruição');
  const ds = destruction.settings;
  fd.add(ds, 'enabled').name('Ativa');
  expandable(fd.add(ds, 'threshold', 0, 4, 0.05).name('Vento p/ destruir'));
  expandable(fd.add(ds, 'rate', 0, 1, 0.01).name('Velocidade'));
  expandable(fd.add(ds, 'lift', 0, 3, 0.05).name('Força de levantar'));
  expandable(fd.add(ds, 'windPush', 0, 3, 0.05).name('Arrasto do vento'));
  expandable(fd.add(ds, 'life', 2, 120, 1).name('Vida dos destroços (s)'));
  fd.add(ds, 'destroyed').name('Casas destruídas').listen().disable();
  fd.add(ds, 'debris').name('Destroços ativos').listen().disable();
  fd.add(destruction, 'rebuild').name('Reconstruir vilarejo');
  fd.add(destruction, 'clearDebris').name('Limpar destroços');

  // ----- Destruição dos objetos do mapa (cidade etc.; src/map/carve.js) -----
  if (mapCarve) {
    const fm = world.addFolder('Destruição do mapa');
    const cs = mapCarve.carver.settings;
    fm.add(cs, 'enabled').name('Ativa');
    expandable(fm.add(cs, 'radiusMul', 0.1, 4, 0.05).name('Tamanho das crateras'));
    expandable(fm.add(cs, 'maxRadius', 0.5, 15, 0.1).name('Cratera máxima (m)'));
    expandable(fm.add(cs, 'minRadius', 0.1, 5, 0.05).name('Golpe mínimo (m)'));
    fm.add(cs, 'cell', 0.5, 3, 0.25).name('Tamanho do cubinho (m)');
    fm.add(cs, 'minHeight', 0, 3, 0.05).name('Altura mín. p/ quebrar');
    expandable(fm.add(cs, 'looseMax', 0, 2000, 10).name('Pedaços soltos caem até (cubos)'));
    expandable(fm.add(cs, 'regen', 0, 1800, 10).name('Reconstrói após (s, 0 = nunca)'));
    fm.add(cs, 'debris').name('Pedaços voando');
    expandable(fm.add(cs, 'debrisMax', 0, 120, 1).name('Pedaços por golpe'));
    expandable(fm.add(cs, 'debrisLife', 1, 30, 0.5).name('Vida dos pedaços (s)'));
    expandable(fm.add(cs, 'blastDebris', 0, 4, 0.05).name('Explosões: pedaços (x)'));
    expandable(fm.add(cs, 'blastSpeed', 0.2, 4, 0.05).name('Explosões: força do lançamento (x)'));
    expandable(fm.add(cs, 'blastDepth', 0, 2, 0.05).name('Explosões: destrói por dentro (x raio; 0 = só fachada)'));
    expandable(fm.add(cs, 'blastMaxRadius', 2, 80, 1).name('Explosões: maior esfera destruída (m)'));
    expandable(fm.add(cs, 'blastLoose', 0, 10000, 50).name('Explosões: desaba o que ficou solto até (cubos)'));
    expandable(fm.add(cs, 'blastFollow', 0, 2, 0.05).name('Pedaços seguem a velocidade do poder (x)'));
    expandable(fm.add(cs, 'chunkMax', 1, 14, 0.5).name('Tornado/buraco negro: maior pedaço (m)'));
    expandable(fm.add(cs, 'wholeMaxSide', 0, 40, 0.5).name('Tornado/buraco negro: sai inteiro até (maior lado, m)'));
    fm.add(cs, 'interior').name('Prédios ocos (interior)');
    fm.add(cs, 'floorH', 2.2, 6, 0.1).name('Altura do andar (m)');
    expandable(fm.add(cs, 'breakSpeed', 12, 200, 1).name('Arremesso atravessa a partir de (m/s)'));
    fm.add(cs, 'plowRadius', 0.6, 3, 0.05).name('Largura do buraco do arremesso (m)');
    expandable(fm.add(cs, 'plowLoss', 0, 60, 0.5).name('Freio por metro de parede (m/s)'));
    expandable(fm.add(cs, 'plowStop', 2, 100, 1).name('Para de atravessar abaixo de (m/s)'));
    fm.add(cs, 'damaged').name('Objetos danificados').listen().disable();
    fm.add(cs, 'colliders').name('Colisores dos danificados').listen().disable();
    fm.add(mapCarve, 'rebuild').name('Reconstruir mapa');
    fm.add(mapCarve, 'clearDebris').name('Limpar pedaços');
  }

  // ----- Cutscenes (src/cutscene/; para criar e editar: F4 → Cutscenes) -----
  if (cutscenes) {
    const fc = tools.addFolder('Cutscenes');
    const pick = { cena: '', tocar: () => { if (pick.cena) cutscenes.play(pick.cena); }, parar: () => cutscenes.stop(), zerar: () => cutscenes.resetSeen() };
    let sel = fc.add(pick, 'cena', { '(nenhuma)': '' }).name('Cena');
    // a lista acompanha o que foi criado no editor
    fc.domElement.addEventListener('pointerenter', () => {
      const opts = Object.fromEntries([['(nenhuma)', ''], ...cutscenes.data.scenes.map((s) => [s.name, s.id])]);
      if (JSON.stringify(opts) !== JSON.stringify(sel._cutOpts)) { sel = sel.options(opts); sel._cutOpts = opts; }
    });
    fc.add(pick, 'tocar').name('▶ Tocar');
    fc.add(pick, 'parar').name('⏹ Parar');
    fc.add(cutscenes.settings, 'enabled').name('Tocam sozinhas (gatilhos)');
    fc.add(cutscenes.settings, 'volume', 0, 1, 0.01).name('Volume dos sons').onChange((v) => cutscenes.audio.setVolume(v));
    fc.add(pick, 'zerar').name('Esquecer as já vistas');
  }

  const fm = tools.addFolder('Modelos 3D');
  fm.add(importer, 'pick').name('Importar (FBX/GLB/GLTF/OBJ)...');
  expandable(fm.add(importer.settings, 'height', 0.2, 10, 0.1).name('Altura ao importar (m)'));
  fm.add(importer.settings, 'lastStatus').name('Status').listen().disable();

  if (WEREWOLF_ENABLED) {
  const fwolf = beings.addFolder('Lobisomem');
  const ws = werewolf.settings;
  fwolf.add(ws, 'follow').name('Seguir jogador');
  expandable(fwolf.add(ws, 'speed', 0, 12, 0.1).name('Velocidade (m/s)'));
  expandable(fwolf.add(ws, 'stopDistance', 1, 20, 0.1).name('Distância de parada'));
  expandable(fwolf.add(ws, 'height', 0.5, 8, 0.1).name('Altura (m)'));
  fwolf.add(ws, 'modelYaw', -180, 180, 1).name('Rotação do modelo (°)');
  fwolf.add({ near: () => werewolf.bringNear(player.position, player.facing) }, 'near').name('Trazer para perto');
  }

  // ----- Bosses (src/bosses/): cada tipo ganha sua pasta, com uma subpasta por ataque -----
  if (bosses) {
    const fb = beings.addFolder('Bosses');
    const act = new Proxy({}, { get: (_, k) => (...a) => bosses.actions[k](...a) }); // multiplayer troca as ações
    fb.add(bosses.settings, 'enabled').name('Barra de vida / câmera');
    fb.add(bosses.settings, 'cameraPull', 0, 20, 0.5).name('Câmera se afasta (m)');
    fb.add(bosses.settings, 'hudRange', 20, 300, 5).name('Barra aparece até (m)');
    fb.add({ c: () => act.clear() }, 'c').name('Remover todos os bosses');
    const COMMON = {
      hp: ['Vida', 100, 100000, 100], scale: ['Tamanho (x)', 0.3, 3, 0.05], damage: ['Dano (x)', 0, 5, 0.05],
      speed: ['Velocidade (m/s)', 0, 15, 0.1], turnRate: ['Giro (rad/s)', 0.2, 6, 0.05], attackSpeed: ['Velocidade dos ataques (x)', 0.3, 3, 0.05],
      restTime: ['Pausa entre ataques (s)', 0, 5, 0.05], chain: ['Chance de emendar ataques sem pausa', 0, 1, 0.05], variety: ['Repetir ataque recente: peso (0 = nunca repete)', 0, 1, 0.05],
      runMul: ['Correndo: velocidade (x)', 1, 5, 0.05], minRest: ['Respiro mínimo entre ataques (s)', 0, 3, 0.05], punish: ['Preso no chão após golpe gigante (x)', 0, 3, 0.05], march: ['Caminhada a cada (ataques; 0 = nunca)', 0, 12, 0.5], marchTime: ['Duração da caminhada (s)', 0.5, 6, 0.1], runAt: ['Corre se o alvo está além de (m)', 5, 80, 1], strafe: ['Anda em volta do alvo entre os ataques (x)', 0, 2, 0.05], aggroRange: ['Vê jogadores até (m)', 10, 300, 1], stopDistance: ['Para a (m) do alvo', 1, 30, 0.5],
      enrageAt: ['Fúria com (fração da vida)', 0, 1, 0.01], enrageSpeed: ['Fúria: velocidade (x)', 1, 3, 0.05], enrageDamage: ['Fúria: dano (x)', 1, 3, 0.05],
      corpseTime: ['Corpo fica (s)', 1, 120, 1], knockResist: ['Resiste a empurrão', 0, 1, 0.01],
      str: ['Atributo Força (quebra a barra de resistência)', 0, 200, 1], res: ['Atributo Resistência (barra maior)', 0, 200, 1], tech: ['Atributo Técnica', 0, 200, 1], breakRest: ['Barra quebrada: fica parado (s)', 0, 10, 0.1],
      xp: ['Recompensa (XP)', 0, 1000000, 100], xpRange: ['Ganha XP quem está até (m)', 10, 1000, 5],
    };
    const ATT = {
      enabled: ['Ativo'], damage: ['Dano', 0, 500, 1], range: ['Alcance (m)', 1, 40, 0.5], arc: ['Abertura (graus)', 10, 360, 5],
      radius: ['Raio (m)', 1, 40, 0.5], reach: ['Distância / alcance da mão (m)', 1, 20, 0.25], speed: ['Velocidade do disparo (m/s)', 5, 150, 1],
      last: ['Dano do último golpe', 0, 500, 1], height: ['Altura (m): pule por cima / altura do salto', 0.5, 40, 0.1], waves: ['Ondas no chão', 0, 5, 1], maxRadius: ['Onda: até onde vai (m)', 5, 80, 1], wave: ['Onda ao cair: até (m, 0 = sem)', 0, 80, 1],
      steer: ['Quanto faz curva (rad/s)', 0, 4, 0.05], extra: ['Na fúria: disparos a mais (até 2)', 0, 2, 1], width: ['Largura (m)', 0.5, 12, 0.1], tick: ['Dano a cada (s)', 0.05, 2, 0.05], delay: ['Aviso antes de explodir (s)', 0.2, 4, 0.05], count: ['Pontos por vez', 1, 9, 1],
      hits: ['Máximo de acertos por pessoa', 1, 20, 1], after: ['Depois de quanto tempo nos pés (s)', 0.5, 15, 0.1],
      splash: ['Dano em volta', 0, 300, 1], missDamage: ['Dano se errar', 0, 300, 1], push: ['Empurrão', 0, 60, 1], charge: ['(reservado)', 0, 3, 0.1],
      cooldown: ['Recarga (s)', 0, 60, 0.1], minRange: ['Usa a partir de (m)', 0, 100, 0.5], maxRange: ['Usa até (m)', 0, 150, 0.5], weight: ['Chance (peso)', 0, 10, 0.1],
    };
    for (const [id, T] of Object.entries(bosses.types)) {
      const ft = fb.addFolder(T.def.name);
      ft.add({ s: () => act.spawn(id) }, 's').name('Invocar na frente');
      ft.add({ h: () => act.hurt(0.25) }, 'h').name('Tirar 25% da vida (teste)');
      ft.add({ h: () => act.hurt(1) }, 'h').name('Matar (teste)');
      const pk = { id: T.def.attacks[0].id }, fz = ft.addFolder('Testar um ataque');
      fz.add(pk, 'id', Object.fromEntries(T.def.attacks.map((a) => [a.name, a.id]))).name('Ataque'); fz.add({ p: () => act.play(pk.id) }, 'p').name('▶ Fazer agora'); fz.close?.();
      for (const [k, v] of Object.entries(COMMON)) if (k in T.settings) expandable(ft.add(T.settings, k, v[1], v[2], v[3]).name(v[0]));
      for (const a of T.def.attacks) {
        const fa = ft.addFolder('Ataque: ' + a.name);
        fa.close?.();
        for (const k of Object.keys(T.attacks[a.id])) {
          const v = ATT[k] || [k, 0, 100, 0.1];
          if (typeof T.attacks[a.id][k] === 'boolean') fa.add(T.attacks[a.id], k).name(v[0]);
          else expandable(fa.add(T.attacks[a.id], k, v[1], v[2], v[3]).name(v[0]));
        }
      }
    }
    // Kheigar (src/bosses/kheigar.js): lutador tigre de fogo
    if (bosses.kheigar) {
      const K = bosses.kheigar.settings;
      const ka = new Proxy({}, { get: (_, k) => (...a) => bosses.kheigar.actions[k](...a) }); // multiplayer troca as ações
      const fk = fb.addFolder('Kheigar (tigre de fogo)');
      fk.add({ s: () => ka.spawn() }, 's').name('Invocar na frente');
      fk.add({ h: () => ka.hurt(0.2) }, 'h').name('Tirar 20% da vida (teste)');
      fk.add({ h: () => ka.hurt(1) }, 'h').name('Matar (teste)');
      fk.add({ c: () => ka.clear() }, 'c').name('Remover');
      const KS = {
        hp: ['Vida', 100, 100000, 100], damage: ['Dano dos golpes (x)', 0, 6, 0.05], size: ['Tamanho (x)', 0.5, 3, 0.05], reach: ['Alcance dos golpes (x)', 0.5, 3, 0.05],
        speed: ['Velocidade (x)', 0.3, 3, 0.05], knockResist: ['Resiste a empurrão', 0, 1, 0.01], powerResist: ['Poderes: resiste ainda mais a ser empurrado', 0, 1, 0.01], knockMax: ['Poderes: empurram ele até (m/s)', 0, 60, 0.5], liftMax: ['Poderes: levantam ele até (m/s)', 0, 30, 0.5], poise: ['Barra de resistência (dano que aguenta sem ser interrompido)', 0, 500, 5],
        str: ['Atributo Força (quebra a barra dos outros)', 0, 200, 1], res: ['Atributo Resistência (aumenta a barra)', 0, 200, 1], tech: ['Atributo Técnica', 0, 200, 1],
        poiseRegen: ['Postura volta em (s)', 0.5, 20, 0.5], fireResist: ['Resistência a fogo', 0, 0.95, 0.01], pressure: ['Agressividade (ataques emendados sem respirar)', 0, 1, 0.01], opening: ['Brecha depois de golpe pesado (s)', 0, 4, 0.05], palmWindup: ['Palma de Fogo: preparação (s)', 0.36, 2, 0.02], rageTempo: ['Fúria: duração dos golpes leves (x)', 0.5, 1.5, 0.01], pace: ['Pausas entre os ataques (x): menor = mais frenético', 0.2, 3, 0.05], gallopSpeed: ['Galope: velocidade (x a corrida)', 1, 3, 0.05],
        glow: ['Brilho do fogo dele (x)', 0.2, 3, 0.05],
        fissureDamage: ['Rasga o chão: dano', 0, 300, 1], breathDamage: ['Sopro de fogo: dano por toque', 0, 100, 1], breathRange: ['Sopro de fogo: alcance (m)', 3, 40, 0.5],
        eruptionDamage: ['Erupções: dano', 0, 300, 1], eruptionDelay: ['Erupções: aviso antes (s)', 0.3, 3, 0.05],
        novaDamage: ['Sol Negro: dano', 0, 1000, 5], novaRadius: ['Sol Negro: raio (m)', 4, 60, 1], novaBreak: ['Sol Negro: quebra tirando (fração da vida)', 0.005, 0.5, 0.005],
        dodge: ['Chance de esquivar', 0, 1, 0.01], parry: ['Chance de aparar', 0, 1, 0.01], grab: ['Chance de agarrar', 0, 1, 0.01], burn: ['Golpes queimam por (s)', 0, 10, 0.1],
        poiseRate: ['Postura que volta por segundo', 1, 200, 1], grabRest: ['Depois de agarrar: só agarra de novo após (s)', 0, 30, 0.5], grabBreath: ['Pausa depois de agarrar ou de um combo longo (s)', 0, 5, 0.1], pinMax: ['Combo longo: alvo preso por (s, 0 = sem limite)', 0, 10, 0.1],
        escape: ['Chance de escapar quando atordoado', 0, 1, 0.01], dodgeLen: ['Distância da esquiva (x da sua)', 0.2, 2, 0.05], diveSpeed: ['Golpe caindo do alto: velocidade (m/s)', 10, 120, 1],
        powerCd: ['Recarga dos poderes (s)', 0.5, 30, 0.5], leapCd: ['Recarga do Salto Meteoro (s)', 1, 60, 0.5], jumpMin: ['Salto até o alvo: a partir de (m)', 6, 100, 1], jumpCd: ['Salto até o alvo: recarga (s)', 0, 60, 0.5], jumpOften: ['Alvo longe: chance de saltar em vez de correr', 0, 1, 0.05], jumpRest: ['Salto até o alvo: agachado ao cair (s)', 0.2, 3, 0.05], climbCd: ['Salto até prédios: recarga (s)', 0, 20, 0.1],
        throwOften: ['Agarrou: chance de arremessar', 0, 1, 0.05], throwForce: ['Arremesso: força (m/s)', 10, 150, 1], throwUp: ['Arremesso: para cima (m/s)', 0, 40, 0.5], throwDamage: ['Arremesso: dano', 0, 300, 1], throwCrash: ['Arremesso: dano ao bater (x)', 0, 4, 0.05], throwChase: ['Depois do arremesso: chance de saltar atrás', 0, 1, 0.05], dashGrabCd: ['Recarga do dash que agarra (s)', 1, 60, 0.5], dashGrabMin: ['Dash que agarra: a partir de (m)', 2, 30, 0.5], dashGrabMax: ['Dash que agarra: até (m)', 5, 40, 0.5], upperCd: ['Recarga do soco ascendente (s)', 1, 60, 0.5], upperPower: ['Soco ascendente: força p/ cima (m/s)', 8, 60, 1],
        upperChase: ['Após o soco ascendente: chance de saltar atrás', 0, 1, 0.05], airCd: ['Recarga do salto até o alvo no ar (s)', 0.5, 60, 0.5], airMin: ['Alvo no ar: altura mínima (m)', 0.5, 10, 0.1], airMax: ['Alvo no ar: altura máxima (m)', 5, 200, 1], airRange: ['Alvo no ar: distância máxima (m)', 5, 80, 1], airSpeed: ['Salto até o alvo no ar: velocidade (m/s)', 10, 90, 1],
        powerUpAt: ['Desperta (Power Up) com (fração da vida)', 0, 1, 0.01],
        enrageAt: ['Fúria com (fração da vida)', 0, 1, 0.01], enrageSpeed: ['Fúria: velocidade (x)', 1, 3, 0.05], enrageDamage: ['Fúria: dano (x)', 1, 3, 0.05],
        aggroRange: ['Vê jogadores até (m)', 10, 300, 1], xp: ['Recompensa (XP)', 0, 1000000, 100], xpRange: ['Ganha XP quem está até (m)', 10, 1000, 5],
        corpseTime: ['Corpo fica (s)', 1, 120, 1], cameraPull: ['Câmera se afasta (m)', 0, 20, 0.5],
      };
      for (const [k, v] of Object.entries(KS)) if (k in K) expandable(fk.add(K, k, v[1], v[2], v[3]).name(v[0]));
      const fu = fk.addFolder('Ataques que usa');
      for (const [k, n] of [['fireball', 'Bola de Fogo'], ['firepalm', 'Palma de Fogo'], ['fireaura', 'Aura de Fogo'], ['leap', 'Salto Meteoro'], ['jump', 'Salto até o alvo'], ['climb', 'Salta até prédios'], ['dashGrab', 'Dash que agarra'], ['upper', 'Soco ascendente'], ['airGrab', 'Agarrão no ar'], ['airKick', 'Chute voador'], ['powerUp', 'Power Up'], ['sword', 'Espada na fúria'], ['fissure', 'Rasga o chão'], ['breath', 'Sopro de fogo'], ['eruptions', 'Erupções'], ['nova', 'Sol Negro'], ['intro', 'Entra rugindo']]) fu.add(K, k).name(n);
      const fw = fk.addFolder('Quanto usa cada ataque (0 = nunca)'), ft = fk.addFolder('Testar um ataque'), pick = { id: 'fury' };
      for (const [id, n] of Object.entries(KH_PATTERNS)) fw.add(K.moves, id, 0, 5, 0.1).name(n);
      ft.add(pick, 'id', Object.fromEntries(Object.entries(KH_PATTERNS).map(([id, n]) => [n, id]))).name('Ataque');
      ft.add({ p: () => ka.play(pick.id) }, 'p').name('▶ Fazer agora');
      if (K.rig) {
        const fr = fk.addFolder('Animação do corpo'), R = K.rig;
        fr.add(R, 'enabled').name('Animação nova ligada');
        fr.add(R, 'gallop').name('Corre nas quatro patas');
        fr.add(R, 'gallopAt', 2, 12, 0.1).name('Quatro patas a partir de (velocidade)');
        fr.add(R, 'weight', 0, 2, 0.05).name('Peso do corpo (balanço, inércia)');
        fr.add(R, 'look', 0, 1.5, 0.05).name('Segue você com o olhar');
        fr.add(R, 'flinch', 0, 3, 0.05).name('Tranco ao levar golpe');
        fr.add(R, 'sash', 0, 2, 0.05).name('Balanço da faixa');
        fw.close(); ft.close(); fr.close();
      }
    }
  }

  // ----- Controles de toque (celular; no computador abra com ?touch=1 no endereço) -----
  if (touch) {
    const ft = tools.addFolder('Controles de toque (celular)');
    ft.add(touch, 'enabled').name('Ativo');
    ft.add(touch, 'size', 0.6, 1.8, 0.05).name('Tamanho dos botões');
    ft.add(touch, 'opacity', 0.15, 1, 0.01).name('Opacidade');
    ft.add(touch, 'camSpeed', 0.2, 3, 0.05).name('Giro da câmera');
    ft.add(touch, 'invertY').name('Inverter vertical');
    ft.add(touch, 'runAt', 0.3, 1, 0.01).name('Joystick: correr a partir de');
    ft.add(touch, 'deadzone', 0, 0.5, 0.01).name('Joystick: zona morta');
    ft.add(touch, 'joyRadius', 30, 120, 1).name('Joystick: raio (px)');
  }

  // ----- Equipamentos de treino (src/training/): sacos de pancada e bonecos que atacam -----
  if (training) {
    const s = training.settings, f = world.addFolder('Treino (sacos e bonecos)');
    f.add(s, 'attack').name('Bonecos atacam');
    f.add(s, 'strikeDamage', 0, 100, 1).name('Dano do golpe');
    f.add(s, 'strikeRange', 1, 8, 0.1).name('Alcance (m)');
    f.add(s, 'windup', 0.2, 3, 0.05).name('Aviso antes do golpe (s)');
    f.add(s, 'pause', 0, 6, 0.1).name('Pausa entre golpes (s)');
    f.add(s, 'stun', 0, 6, 0.1).name('Tonto ao ser aparado (s)');
    f.add(s, 'swing', 0, 4, 0.05).name('Balanço (x)');
    f.add(s, 'stiffness', 5, 200, 1).name('Força da mola');
    f.add(s, 'damping', 0.2, 15, 0.1).name('Freio do balanço');
    f.add(s, 'maxTilt', 5, 80, 1).name('Inclinação máxima (°)');
    f.add(s, 'hp', 10, 5000, 10).name('Vida (só a barra)');
    f.add(s, 'rivalHp', 50, 5000, 10).name('Adversário: vida');
    f.add(s, 'rivalDamage', 0, 5, 0.05).name('Adversário: dano (x)');
    f.add(s, 'rivalStr', 0, 200, 1).name('Adversário: Força');
    f.add(s, 'rivalRes', 0, 200, 1).name('Adversário: Resistência');
    f.add(s, 'rivalTech', 0, 200, 1).name('Adversário: Técnica');
    f.add(s, 'rivalAggression', 0, 1, 0.05).name('Adversário: agressividade');
    f.add(s, 'rivalCombo', 1, 8, 1).name('Adversário: golpes seguidos');
    f.add(s, 'rivalRespawn', 1, 60, 1).name('Adversário: volta depois de (s)');
    f.add(s, 'rivalDodge', 0, 1, 0.05).name('Adversário: esquiva');
    f.add(s, 'rivalParry', 0, 1, 0.05).name('Adversário: contra-ataque');
    f.add(s, 'rivalEscape', 0, 1, 0.05).name('Adversário: escapar');
    f.add(s, 'rivalGrab', 0, 1, 0.05).name('Adversário: agarrar');
    f.add(s, 'regenDelay', 0, 20, 0.5).name('Enche a vida depois de (s)');
    f.close();
  }

  // ----- Quests (src/quests/): definições em assets/quests/quests.json -----
  if (quests) {
    const fq = world.addFolder('Quests'), qs = quests.settings;
    const act = quests.actions;
    fq.add(qs, 'enabled').name('Ativo');
    fq.add({ e: () => act.edit() }, 'e').name('📝 Editar quests (JSON)');
    fq.add(qs, 'tracker').name('Lista na tela');
    fq.add(qs, 'guide').name('Cartão de lição (tutorial)');
    fq.add(qs, 'markers').name('Sinais ! ? e marcadores');
    expandable(fq.add(qs, 'killRange', 5, 200, 1).name('Morte conta até (m)'));
    fq.add(qs, 'giveRange', 2, 20, 0.5).name('Aceitar/entregar até (m)');
    fq.add(qs, 'xpMul', 0, 10, 0.1).name('XP das recompensas (×)');
    const ft = fq.addFolder('Teste');
    ft.add({ r: () => act.reload() }, 'r').name('Recarregar do arquivo');
    ft.add({ c: () => act.complete() }, 'c').name('Completar objetivos ativos');
    ft.add({ r: async () => { if (await askConfirm('Zerar suas quests?', 'Apaga todas as suas quests, ativas e concluídas.', 'Zerar quests')) act.reset(); } }, 'r').name('Zerar minhas quests');
  }

  // ----- Economia (src/economy): dinheiro; por enquanto vem de quests (rewards.money) -----
  if (progress) {
    const fe = life.addFolder('Economia'), es = ECONOMY;
    const act = new Proxy({}, { get: (_, k) => (...a) => progress.actions[k](...a) });
    const m = { amount: 100 };
    fe.add(es, 'enabled').name('Ativa');
    fe.add(es, 'name').name('Nome da moeda');
    fe.add(es, 'symbol').name('Símbolo / ícone');
    fe.add(es, 'rewardMul', 0, 20, 0.1).name('Dinheiro ganho (×)');
    fe.add(es, 'showHud').name('Saldo na tela');
    fe.add(m, 'amount', 1, 1000000, 1).name('Valor para dar');
    fe.add({ g: () => act.money(m.amount) }, 'g').name('Ganhar dinheiro (teste)');
  }

  // ----- Personagem (src/character/) e desbloqueio de poderes (src/unlocks.js) -----
  if (character) {
    const fc = life.addFolder('Personagem'), cs = character.settings, save = () => character.saveSettings();
    const c = character.char;
    fc.add({ i: c ? `${c.name} · ${elementInfo(c.element)?.name || c.element}` : '(sem personagem)' }, 'i').name('Atual').disable();
    fc.add(cs, 'enabled').name('Criação ao entrar').onChange(save);
    const pool = {};
    for (const id of Object.keys(ELEMENTS)) {
      pool[id] = cs.pool.includes(id);
      fc.add(pool, id).name('Roleta: ' + ELEMENTS[id].icon + ' ' + ELEMENTS[id].name).onChange(() => {
        cs.pool = Object.keys(ELEMENTS).filter((k) => pool[k]);
        if (!cs.pool.length) cs.pool = ['fire'];
        save();
      });
    }
    fc.add(cs, 'spinTime', 1, 10, 0.1).name('Roleta gira (s)').onChange(save);
    fc.addColor(cs, 'shirt').name('Camisa (todos)').onChange(save);
    fc.addColor(cs, 'pants').name('Calça (todos)').onChange(save);
    fc.add({ r: async () => { if (await askConfirm('Criar um personagem novo?', 'O level, as quests e as cenas vistas deste navegador começam do zero.', 'Criar de novo')) character.reset(); } }, 'r').name('🔄 Criar personagem de novo');
  }
  if (unlocks) {
    const fu = pw.addFolder('Desbloqueio de poderes'), us = unlocks;
    fu.add(us, 'enabled').name('Ativo (desligado: tudo liberado)');
    fu.add(us, 'oneElement').name('Só o elemento do personagem');
    fu.add(us, 'popups').name('Avisos de desbloqueio (popup)');
    fu.add(us, 'slot1Quest').name('Tecla 1: quest');
    fu.add(us, 'slot1Step', 0, 10, 1).name('Tecla 1: a partir do objetivo');
    fu.add(us, 'slot2Level', 1, 100, 1).name('Tecla 2: level');
    fu.add(us, 'slot2Quest').name('Tecla 2: quest (vazio = nenhuma)');
    fu.add(us, 'slot3Level', 1, 100, 1).name('Tecla 3: level');
    fu.add(us, 'slot3Quest').name('Tecla 3: quest (vazio = nenhuma)');
  }
  if (loadout) {
    const fl = pw.addFolder('Inventário de poderes (I)');
    fl.add(loadout, 'enabled').name('Ativo (desligado: barra padrão)');
    fl.add(loadout, 'slots', 1, 9, 1).name('Teclas na barra (mínimo)');
  }

  // ----- Level e atributos (src/progress.js). Por enquanto xp só por aqui -----
  if (progress) {
    const fl = life.addFolder('Level e atributos'), ps = progress.settings;
    const act = new Proxy({}, { get: (_, k) => (...a) => progress.actions[k](...a) }); // multiplayer troca as ações depois
    const xp = { amount: 500 };
    fl.add(xp, 'amount', 1, 100000, 1).name('XP para dar');
    fl.add({ give: () => act.xp(xp.amount) }, 'give').name('Ganhar XP');
    fl.add({ up: () => act.levels(1) }, 'up').name('+1 level');
    fl.add({ up: () => act.levels(10) }, 'up').name('+10 levels');
    fl.add({ r: () => act.refund() }, 'r').name('Devolver pontos (redistribuir)');
    fl.add({ r: async () => { if (await askConfirm('Voltar ao level 1?', 'O level, o XP e os pontos gastos voltam ao começo (o dinheiro e o elemento ficam).', 'Voltar ao level 1')) act.reset(); } }, 'r').name('Voltar ao level 1');
    fl.add(ps, 'enabled').name('Ativo');
    expandable(fl.add(ps, 'maxLevel', 1, 1000, 1).name('Level máximo'));
    expandable(fl.add(ps, 'xpBase', 1, 10000, 1).name('XP do level 1'));
    fl.add(ps, 'xpCurve', 0, 4, 0.05).name('Curva de XP (nv^x)');
    expandable(fl.add(ps, 'pointsPerLevel', 0, 10, 1).name('Pontos por level'));
    const fe = fl.addFolder('Efeito de cada ponto');
    expandable(fe.add(ps, 'strPunch', 0, 0.5, 0.005).name('Força: socos (+x)'));
    expandable(fe.add(ps, 'essPerPoint', 0, 50, 0.5).name('Essência: máxima (+)'));
    expandable(fe.add(ps, 'resPerPoint', 0, 0.05, 0.0005).name('Resistência: dano (-x)'));
    fe.add(ps, 'resMax', 0, 0.95, 0.01).name('Resistência: limite');
    expandable(fe.add(ps, 'techPower', 0, 0.2, 0.001).name('Técnica: força dos poderes'));
    expandable(fe.add(ps, 'techSize', 0, 0.2, 0.001).name('Técnica: tamanho dos poderes'));
    expandable(fe.add(ps, 'spdRun', 0, 0.2, 0.001).name('Velocidade: corrida (+x)'));
    expandable(fe.add(ps, 'agiJump', 0, 0.2, 0.001).name('Agilidade: super pulo (+x)'));
    fe.add(ps, 'agiJumpMax', 1, 5, 0.05).name('Agilidade: super pulo máx. (x)');
    expandable(fe.add(ps, 'agiDash', 0, 0.2, 0.001).name('Agilidade: dash no ar (+x)'));
    fe.add(ps, 'agiDashMax', 1, 6, 0.05).name('Agilidade: dash no ar máx. (x)');
  }

  // ----- Poderes (cada poder registrado ganha sua pasta automaticamente) -----
  if (powers) {
    const fp = pw.addFolder('Geral  ·  1 2 3 usa, Q troca');
    const ps = powers.settings, pfx = powers.fx.settings;
    const fpe = pw.addFolder('Efeitos');
    if (powerUp) {
      const fu = pw.addFolder('Power Up  ·  segurar Z'), us = powerUp.settings;
      fu.add(us, 'enabled').name('Ativo');
      expandable(fu.add(us, 'maxHold', 2, 30, 0.5).name('Tempo máximo (s)'));
      expandable(fu.add(us, 'minHold', 0, 3, 0.05).name('Tempo mínimo (s)'));
      fu.add(us, 'beamAt', 0, 1, 0.05).name('Feixe começa em (fração)');
      expandable(fu.add(us, 'maxDamage', 1, 5, 0.05).name('Dano no máximo (x)'));
      expandable(fu.add(us, 'maxSize', 1, 4, 0.05).name('Tamanho no máximo (x)'));
      expandable(fu.add(us, 'buffMin', 1, 60, 0.5).name('Buff mínimo (s)'));
      expandable(fu.add(us, 'buffMax', 1, 120, 0.5).name('Buff máximo (s)'));
      expandable(fu.add(us, 'cooldown', 0, 30, 0.5).name('Recarga (s)'));
      expandable(fu.add(us, 'shake', 0, 3, 0.05).name('Tremor da tela (x)'));
      expandable(fu.add(us, 'wind', 0, 30, 0.5).name('Força do vento'));
      expandable(fu.add(us, 'windRange', 5, 150, 1).name('Alcance do vento (m)'));
      expandable(fu.add(us, 'beamHeight', 10, 300, 1).name('Altura do feixe (m)'));
      expandable(fu.add(us, 'beamWidth', 0.3, 8, 0.05).name('Raio do feixe (m)'));
      expandable(fu.add(us, 'flare', 0, 4, 0.05).name('Tamanho do clarão (x)'));
      expandable(fu.add(us, 'particles', 0, 3, 0.05).name('Partículas (x)'));
    }
    // ----- Transformações (src/forms/): cada forma ganha sua pasta -----
    if (forms) {
      const ff = pw.addFolder('Transformações  ·  Power Up no máximo');
      const fs = forms.settings;
      ff.add(fs, 'enabled').name('Ativas');
      expandable(ff.add(fs, 'doubleTap', 0.15, 1, 0.05).name('Voltar: 2 toques em até (s)'));
      expandable(ff.add(fs, 'effects', 0, 3, 0.05).name('Efeitos (x)'));
      const act = new Proxy({}, { get: (_, k) => (...a) => forms.actions[k](...a) }); // multiplayer troca as ações
      ff.add({ r: () => act.revert() }, 'r').name('Voltar ao normal');
      const LBL = {
        minLevel: ['Level mínimo', 1, 100, 1], minTech: ['Técnica mínima (pontos)', 0, 300, 1], scale: ['Tamanho do corpo (x)', 0.5, 3, 0.01],
        punch: ['Dano dos golpes (x)', 0.1, 5, 0.05], power: ['Dano dos poderes (x)', 0.1, 5, 0.05], size: ['Tamanho dos poderes (x)', 0.1, 4, 0.05],
        resist: ['Menos dano sofrido (0–0,9)', 0, 0.9, 0.01], run: ['Velocidade de corrida (x)', 0.3, 3, 0.05],
      };
      for (const [id, def] of Object.entries(forms.types || {})) {
        const fo = ff.addFolder(`${def.icon} ${def.name}`);
        fo.add({ t: () => act.test(id) }, 't').name('Transformar agora (teste, sem requisitos)');
        for (const [k, v] of Object.entries(fs[id])) {
          const l = LBL[k];
          if (l) expandable(fo.add(fs[id], k, l[1], l[2], l[3]).name(l[0]));
          else fo.add(fs[id], k).name(k);
        }
        fo.close();
      }
      ff.close();
    }
    fp.add(ps, 'enabled').name('Ativos');
    fp.add(ps, 'freeCast').name('Sem gastar essência');
    fp.add(ps, 'bloodCast').name('Sem essência, gasta vida');
    expandable(fp.add(ps, 'bloodRate', 0, 5, 0.05).name('Vida por essência'));
    expandable(fp.add(ps, 'bloodMax', 0.05, 0.95, 0.05).name('Desgaste máx. (vida cheia)'));
    expandable(fp.add(ps, 'lifeDamage', 0, 5, 0.05).name('Dano na vida (x)'));
    fp.add(ps, 'element', Object.fromEntries(powers.elements.map((id) => [`${ELEMENTS[id]?.icon || ''} ${ELEMENTS[id]?.name || id}`, id]))).name('Elemento ativo').listen();
    fp.add(ps, 'noCooldown').name('Sem recarga');
    fp.add(ps, 'hud').name('Mostrar barra');
    fp.add(ps, 'showLocked').name('Barra: mostrar bloqueados (cadeado)');
    fp.add(ps, 'crosshair').name('Mostrar mira');
    fp.add(ps, 'followFocus').name('Poderes vão no alvo travado');
    expandable(fp.add(ps, 'damage', 0, 4, 0.05).name('Dano nas casas (x)'));
    expandable(fp.add(ps, 'force', 0, 4, 0.05).name('Empurrão (x)'));
    // quantidade e limite de partículas: aba Visual → Gráficos
    fpe.add(pfx, 'lights').name('Luzes do fogo');
    fpe.add(pfx, 'scorch').name('Marcas de queimado');
    expandable(fpe.add(pfx, 'scorchDark', 0, 1, 0.05).name('Marca: escuro')); expandable(fpe.add(pfx, 'scorchSize', 1, 30, 0.5).name('Marca: tamanho máximo (m)'));
    expandable(fpe.add(pfx, 'scorchLife', 1, 120, 1).name('Marca: duração (s)')); expandable(fpe.add(pfx, 'scorchMax', 1, 10, 1).name('Marca: quantas se somam'));
    fpe.add(pfx, 'screenFlash').name('Clarão dos relâmpagos');
    expandable(fpe.add(pfx, 'electric', 0, 4, 0.05).name('Intensidade elétrica (x)'));
    expandable(fpe.add(pfx, 'burnTime', 0, 4, 0.05).name('Tempo queimando (x)'));
    fpe.add(pfx, 'alive').name('Partículas vivas').listen().disable();
    if (powers.explosions) {
      const ex = powers.explosions.settings;
      const fex = pw.addFolder('Explosões (padrão / teste)');
      fex.add(ex, 'enabled').name('Ativas');
      const f1 = fex.addFolder('1 · Clarão');
      expandable(f1.add(ex, 'flash', 0, 3, 0.05).name('Intensidade (x)'));
      f1.add(ex, 'flashTime', 0.02, 1, 0.01).name('Duração (s)');
      f1.add(ex, 'screenFlash', 0, 2, 0.05).name('Clarão na tela (x)');
      const fl = fex.addFolder('Luz projetada');
      expandable(fl.add(ex, 'light', 0, 50, 0.05).name('Intensidade da luz (0 = sem)'));
      expandable(fl.add(ex, 'lightRange', 1, 30, 0.1).name('Alcance (x raio)'));
      expandable(fl.add(ex, 'lightTime', 0.05, 5, 0.05).name('Duração (s)'));
      expandable(fl.add(ex, 'lightFade', 0.3, 6, 0.05).name('Curva (pico → brilho)'));
      fl.add(ex, 'lightAttack', 0, 0.5, 0.005).name('Tempo até o pico (s)');
      fl.add(ex, 'lightFlicker', 0, 1, 0.01).name('Tremulação');
      fl.add(ex, 'lightLift', 0, 2, 0.05).name('Altura (x raio)');
      expandable(fl.add(ex, 'lightForce', 0, 2, 0.05).name('Cresce com a força da explosão'));
      fl.add(ex, 'lightCustom').name('Cor própria (senão: do elemento)');
      fl.addColor(ex, 'lightColor').name('Cor da luz');
      const f2 = fex.addFolder('2 · Onda de choque');
      f2.add(ex, 'shockwave').name('Ativa');
      expandable(f2.add(ex, 'shockSpeed', 5, 400, 1).name('Velocidade (m/s)'));
      expandable(f2.add(ex, 'force', 0.1, 40, 0.05).name('Força da explosão (tamanho/alcance)'));
      expandable(f2.add(ex, 'shockReach', 0.5, 6, 0.05).name('Tamanho base (x raio)'));
      expandable(f2.add(ex, 'groundDust', 0, 4, 0.05).name('Poeira no chão (x)'));
      expandable(f2.add(ex, 'chunks', 0, 4, 0.05).name('Pedaços de chão lançados (x)'));
      expandable(f2.add(ex, 'wind', 0, 30, 0.1).name('Vento na grama (força)'));
      expandable(f2.add(ex, 'windReach', 0.5, 4, 0.05).name('Vento além da esfera (x)'));
      expandable(f2.add(ex, 'windLinger', 0, 4, 0.05).name('Mais força = mais tempo no vento'));
      const fld = f2.addFolder('Poeira levantada pela onda');
      expandable(fld.add(ex, 'liftDust', 0, 4, 0.05).name('Quantidade (x, 0 = sem)'));
      expandable(fld.add(ex, 'liftDustHeight', 0, 4, 0.05).name('Altura (x)'));
      expandable(fld.add(ex, 'liftDustTime', 0.3, 8, 0.1).name('Tempo no ar (s)'));
      expandable(fld.add(ex, 'liftDustSize', 0.2, 4, 0.05).name('Tamanho (x)'));
      expandable(fld.add(ex, 'liftDustMin', 0, 10, 0.1).name('Vento mínimo p/ levantar'));
      expandable(fld.add(ex, 'liftDustMax', 50, 2000, 10).name('Limite de partículas'));
      f2.add(ex, 'condensation').name('Nuvem de condensação');
      const f3 = fex.addFolder('3 · Fogo e fumaça');
      expandable(f3.add(ex, 'fireball', 0, 4, 0.05).name('Bola de fogo (x)'));
      expandable(f3.add(ex, 'debris', 0, 4, 0.05).name('Fagulhas (x)'));
      expandable(f3.add(ex, 'follow', 0, 2, 0.05).name('Segue a velocidade do poder (x)'));
      expandable(f3.add(ex, 'followMax', 0, 150, 1).name('Velocidade máxima herdada (m/s)'));
      expandable(f3.add(ex, 'smoke', 0, 4, 0.05).name('Fumaça (x)'));
      expandable(f3.add(ex, 'smokeTime', 0.5, 30, 0.5).name('Duração da fumaça (s)'));
      expandable(f3.add(ex, 'smokeRise', 0, 4, 0.05).name('Fumaça sobe (x)'));
      expandable(f3.add(ex, 'smokeDrag', 0, 8, 0.05).name('Arrasto da fumaça'));
      const f4 = fex.addFolder('4 · Flare (visto de longe)');
      expandable(f4.add(ex, 'flare', 0, 4, 0.05).name('Intensidade (x, 0 = sem)'));
      f4.add(ex, 'flareDelay', 0, 2, 0.01).name('Atraso (s)');
      expandable(f4.add(ex, 'flareTime', 0.05, 4, 0.01).name('Duração (s)'));
      expandable(f4.add(ex, 'flareSize', 0.01, 0.6, 0.005).name('Tamanho na tela'));
      expandable(f4.add(ex, 'flareStreak', 0, 4, 0.05).name('Risco horizontal (x)'));
      expandable(f4.add(ex, 'flareStreakLen', 1, 12, 0.1).name('Comprimento do risco'));
      f4.add(ex, 'flareRays', 0, 16, 1).name('Raios da estrela');
      f4.add(ex, 'flareRayLen', 0.1, 3, 0.05).name('Comprimento dos raios');
      f4.add(ex, 'flareHalo', 0, 3, 0.05).name('Anel');
      expandable(f4.add(ex, 'flareNear', 0, 300, 1).name('Some mais perto que (m)'));
      expandable(f4.add(ex, 'flareFar', 1, 1000, 1).name('Inteiro a partir de (m)'));
      const test = { element: 'fire', radius: 8, go() {
        const at = powers.ctx.aim();
        at.y += test.radius * 0.3;
        powers.explosions.explode(at, { radius: test.radius, element: test.element });
        powers.ctx.shake(0.8 * test.radius / 6, at);
        powers.ctx.blast({ x: at.x, z: at.z, radius: test.radius * 2, strength: 2 * test.radius / 6, speed: 60, duration: 0.8, width: 5 });
      } };
      const ft = fex.addFolder('Testar na mira');
      ft.add(test, 'element', { Fogo: 'fire', 'Relâmpago': 'lightning', Vento: 'wind', Neutro: 'neutral' }).name('Elemento');
      expandable(ft.add(test, 'radius', 1, 60, 0.5).name('Raio (m)'));
      ft.add(test, 'go').name('💥 Explodir na mira');
    }
    // uma pasta por elemento que já tem poderes (elementos sem poderes ainda ficam de fora)
    const byEl = Object.fromEntries(Object.entries(ELEMENTS).filter(([id]) => powers.list.some((p) => p.element === id))
      .map(([id, e]) => [id, pw.addFolder(`${e.icon} ${e.name}`)]));
    for (const p of powers.list) {
      const f = (byEl[p.element] || pw).addFolder(`${p.name}  [${p.slot}]`);
      f.add({ use: () => powers.use(p) }, 'use').name('Usar agora');
      // tempos da conjuração (rótulos com ⏱) ficam numa subpasta própria
      const keys = Object.keys(p.settings);
      const isTime = (k) => (LABELS[k]?.[0] || '').startsWith('⏱');
      const ft = keys.some(isTime) ? f.addFolder('⏱ Tempos (preparação)') : null;
      const isEx = (k) => k.startsWith('ex') && k in EX;
      const fx2 = keys.some(isEx) ? f.addFolder('💥 Explosão') : null;
      for (const k of keys) {
        const L = EX[k] || LABELS[k] || [k, 0, 10, 0.01];
        const v = p.settings[k];
        const dst = isEx(k) ? fx2 : isTime(k) ? ft : f;
        const name = isTime(k) ? L[0].replace('⏱ ', '') : L[0];
        if (typeof v === 'boolean') dst.add(p.settings, k).name(name);
        else expandable(dst.add(p.settings, k, L[1], Math.max(L[2], v), L[3]).name(name));
      }
      f.close();
    }
  }

  // ----- Vida e combate -----
  if (health) {
    const hs = health.settings;
    const me = health.entities.find((e) => e.kind === 'player');
    // animação do corpo (anim/gait.js): vale para jogador, NPCs e bonecos
    const fan = life.addFolder('Animação do corpo');
    for (const [k, n] of [['cadence', 'Passos por segundo (x)'], ['stride', 'Tamanho do passo (x)'], ['armSwing', 'Balanço dos braços (x)'], ['bounce', 'Sobe e desce do corpo (x)'],
      ['lean', 'Inclinação (correr, curva) (x)'], ['twist', 'Giro dos ombros (x)'], ['knees', 'Dobra dos joelhos (x)'], ['landing', 'Agachada ao aterrissar (x)'], ['idle', 'Respiração parado (x)']]) fan.add(GAIT, k, 0, 2, 0.05).name(n);
    const fme = life.addFolder('Jogador');
    fme.add(hs, 'godMode').name('Invencível');
    expandable(fme.add(hs, 'playerHp', 1, 1000, 1).name('Vida máxima'));
    expandable(fme.add(hs, 'playerEssence', 1, 1000, 1).name('Essência máxima'));
    expandable(fme.add(hs, 'essenceRegenPct', 0, 100, 0.5).name('Regenera essência (% por segundo)'));
    expandable(fme.add(hs, 'healthRegenPct', 0, 100, 0.5).name('Regenera vida (% por segundo)'));
    expandable(fme.add(hs, 'regenDelay', 0, 30, 0.5).name('Vida começa a voltar após (s) sem dano'));
    expandable(fme.add(hs, 'playerRespawn', 0.5, 30, 0.5).name('Renascer em (s)'));
    if (me) {
      fme.add({ f: () => { me.hp = me.maxHp; me.essence = me.maxEssence; } }, 'f').name('Encher vida e essência');
      fme.add({ f: () => health.damage(me, 20) }, 'f').name('Levar 20 de dano (teste)');
    }
    moveToEnd();
    const fhp = life.addFolder('Vida dos seres');
    expandable(fhp.add(hs, 'npcHp', 1, 2000, 1).name('Aldeões'));
    expandable(fhp.add(hs, 'animalHp', 1, 2000, 1).name('Animais (x tipo)'));
    if (WEREWOLF_ENABLED) expandable(fhp.add(hs, 'werewolfHp', 1, 5000, 1).name('Lobisomem'));
    if (WEREWOLF_ENABLED) { expandable(fhp.add(hs, 'werewolfStr', 0, 200, 1).name('Lobisomem: Força')); expandable(fhp.add(hs, 'werewolfRes', 0, 200, 1).name('Lobisomem: Resistência')); expandable(fhp.add(hs, 'werewolfTech', 0, 200, 1).name('Lobisomem: Técnica')); }
    expandable(fhp.add(hs, 'fireDps', 0, 100, 0.5).name('Fogo: dano/s'));
    expandable(fhp.add(hs, 'shockDps', 0, 100, 0.5).name('Choque: dano/s'));
    fhp.add(hs, 'alive').name('Vivos').listen().disable();
    fhp.add(hs, 'dead').name('Mortos').listen().disable();
    const fdie = life.addFolder('Morte');
    fdie.add(hs, 'dustNear', 0, 1, 0.01).name('Vira poeira até (% alcance)');
    fdie.add(hs, 'burnNear', 0, 1, 0.01).name('Carboniza até (% alcance)');
    expandable(fdie.add(hs, 'overkill', 0, 5, 0.05).name('Excesso p/ evaporar (vidas)'));
    fdie.add(hs, 'respawn').name('Renascem');
    expandable(fdie.add(hs, 'respawnTime', 1, 300, 1).name('Renascem em (s)'));
    expandable(fdie.add(hs, 'corpseTime', 1, 120, 1).name('Corpo no chão (s)'));
    const dfx = health.deathfx?.settings;
    if (dfx) {
      expandable(fdie.add(dfx, 'particles', 0, 4, 0.05).name('Poeira (x)'));
      expandable(fdie.add(dfx, 'dustLife', 0.3, 10, 0.1).name('Duração da poeira (s)'));
      fdie.add(dfx, 'spread', 0, 4, 0.05).name('Espalhar poeira (x)');
      expandable(fdie.add(dfx, 'charTime', 0.1, 10, 0.1).name('Tempo carbonizado (s)'));
    }
    fdie.add({ f: () => { for (const e of health.entities) if (!e.alive && e.kind !== 'player') health.revive(e); } }, 'f').name('Reviver todos agora');
    if (hud) {
      const fui = life.addFolder('Interface');
      fui.add(hud.settings, 'visible').name('Mostrar vida/essência');
      fui.add(hud.settings, 'showValues').name('Números nas barras');
      fui.add(hud.settings, 'enemyBars').name('Barras sobre os seres');
      expandable(fui.add(hud.settings, 'barTime', 0.5, 30, 0.5).name('Barra visível por (s)'));
      expandable(fui.add(hud.settings, 'barDistance', 5, 300, 1).name('Distância das barras (m)'));
      fui.add(hud.settings, 'damageNumbers').name('Números de dano');
      fui.add(hud.settings, 'hurtFlash').name('Tela vermelha ao apanhar');
      moveToEnd();
    }
    const wa = beings.folders.find((f) => f._title === 'Lobisomem');
    if (wa) {
      const fat = wa.addFolder('Ataque');
      fat.add(werewolf.settings, 'attack').name('Ataca o jogador');
      expandable(fat.add(werewolf.settings, 'attackDamage', 0, 200, 1).name('Dano por golpe'));
      fat.add(werewolf.settings, 'attackRate', 0.2, 5, 0.05).name('Intervalo (s)');
      fat.add(werewolf.settings, 'attackRange', 1, 8, 0.1).name('Alcance (m)');
      fat.add(werewolf.settings, 'attackHeight', 0.5, 10, 0.1).name('Alcance para cima (m)');
    }
  }

  const fcfg = tools.addFolder('Configurações');
  fcfg.add({ f: () => shell.save() }, 'f').name('💾 Salvar no código (config.json)');
  fcfg.add({ f: () => shell.reset() }, 'f').name('↺ Voltar ao que está salvo');
  fcfg.add({ f: () => shell.factory() }, 'f').name('Apagar salvos (padrão original)');

  // ================= COMBATE =================
  if (combatCtx) buildCombatPanel(T('combat'), combatCtx, expandable);
  if (combatCtx) buildCameraPanel(T('camera'), combatCtx, expandable);

  // pastas de outros módulos (bandidos, comércio...): fn({ T, expandable })
  for (const fn of extras) fn({ T, expandable });

  shell.finish();
  addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') shell.toggle();
  });
  // Celular: botão no topo da tela para abrir/fechar o painel (não há tecla ` no toque)
  if (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) {
    const b = document.createElement('button');
    b.textContent = '🛠 Dev';
    b.style.cssText = 'position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:21;padding:5px 12px;font:600 12px system-ui,sans-serif;'
      + 'color:#fff;background:rgba(20,22,30,.72);border:1px solid rgba(255,255,255,.3);border-radius:14px;touch-action:manipulation;';
    b.addEventListener('click', () => shell.toggle());
    document.body.appendChild(b);
    // só aparece para quem pode usar o painel (multiplayer: host/admin)
    const upd = () => { b.style.display = shell.allowed ? '' : 'none'; };
    upd(); setInterval(upd, 1000);
  }
  return shell;
}
