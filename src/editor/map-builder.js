import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { el, num, check, select, text, color, button, isolateKeys } from './form.js';
import { terrainHeight } from '../terrain.js';
import { MAP_TYPES, MAP_LOOKS, newMapObject, normalizeMapObject, cleanFolder } from '../map/defaults.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { SUPPORTED } from '../models.js';
import { isGlass, glassFaces, GLASS_THIN } from '../look/facade-grid.js';
import { LIFTS, lifts, LIFT_MAX } from '../world/lifts.js';
import { terrainData } from '../world/terrain-edits.js';
import { createHistory } from './history.js';
import { createTerrainTool } from './terrain-tool.js';

// ---------------------------------------------------------------------------
// Construtor do mapa (editor → Mapa → "Editar no mundo"): monta o cenário dentro do próprio jogo.
//   • paleta: caixa, cilindro, esfera, rampa, chão/plataforma (greybox) ou modelo importado;
//     escolha e clique no chão (ou em cima de outro objeto) para colocar;
//   • clique num objeto para selecionar; setas na tela movem / giram / mudam o tamanho;
//   • ferramenta de face: clique numa face da forma e puxe a seta (a face oposta fica parada);
//   • painel com as propriedades (posição, giro, tamanho, cor, colisão...);
//   • Shift/Ctrl + clique: seleciona vários (as setas mexem todos juntos; Ctrl+D duplica todos no mesmo lugar);
//   • pastas (lista "Pastas e objetos"): organizam os objetos; clique numa pasta seleciona tudo dela
//     e os novos objetos vão para ela; arraste objetos para uma pasta; o olho esconde só no editor;
//   • vidro azul espelhado: parede fina tem lado de fora (espelho) e de dentro (transparente); a seta azul mostra o de fora;
//   • elevador: andares (altura, nome) e onde o jogador sai em cada um, clicando no mundo (src/world/lifts.js);
//   • ⛰ Terreno: elevar, abaixar, planificar, suavizar, pôr e tirar grama (terrain-tool.js);
//   • Shift segurado: move, gira e muda o tamanho sem a grade (vale também no meio do arrasto);
//   • Ctrl+Z desfaz · Ctrl+Shift+Z ou Ctrl+Y refaz (history.js);
//   • atalhos: V mover · S tamanho · R girar · C face · F focar · Del apaga · Ctrl+D duplica · Esc sai;
//   • câmera livre: botão direito segurado olha em volta e WASD/Q/E voa (Shift rápido) ·
//     botão do meio arrasta · rodinha anda para frente/trás. O jogador fica parado.
// Salva sozinho (assets/map/map.json no servidor) e vale para todos na hora.
// ---------------------------------------------------------------------------
const R2D = THREE.MathUtils.radToDeg, D2R = THREE.MathUtils.degToRad;
const ext = (n) => String(n).split('.').pop().toLowerCase();
const safeFile = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);

export function createMapBuilder(E) {
  const { api, say, camera, scene, tpc, player } = E;
  const map = E.mapObjects;
  const st = { on: false, sel: null, multi: new Set(), placing: null, mode: 'translate', snap: true, files: [], model: '',
    folder: '', open: new Set(), hiddenF: new Set(), adding: false, renaming: null, free: false, terra: false, marking: null };
  let saveTimer = 0, drag0 = null;

  // ---------- salvar ----------
  async function saveNow() {
    clearTimeout(saveTimer); saveTimer = 0; commit();
    try {
      const send = { version: 1, folders: map.data.folders, objects: map.data.objects, terrain: terrainData() };
      map.markSaved(send); // o servidor devolve isto para todos: aqui já está assim
      const saved = await api.saveMap(send);
      map.markSaved(saved);
      say(`Mapa salvo ✓ (${saved.objects.length} objeto${saved.objects.length === 1 ? '' : 's'})`, 'ok');
      setStatus('salvo ✓');
    } catch (e) { say('Erro ao salvar o mapa: ' + e.message, 'err'); setStatus('erro ao salvar: ' + e.message); }
  }
  function queueSave() { clearTimeout(saveTimer); setStatus('alterado...'); saveTimer = setTimeout(() => { if (terra.painting || gizmo.dragging) queueSave(); else saveNow(); }, 700); }
  // toda edição passa por aqui: salva daqui a pouco e vira um passo do desfazer
  let stepTimer = 0;
  function saveSoon() { queueSave(); clearTimeout(stepTimer); stepTimer = setTimeout(commit, 350); }
  function commit() { clearTimeout(stepTimer); if (!st.on || gizmo.dragging) return; history.commit(); showSteps(); }
  const history = createHistory({ map, terrain: (s, k) => terra.apply(s, k) });
  function step(back) {
    if (gizmo.dragging || terra.painting) return;
    clearTimeout(stepTimer);
    const r = back ? history.undo() : history.redo(); showSteps();
    if (!r) { setStatus(back ? 'nada para desfazer' : 'nada para refazer'); return; }
    const keep = selectedIds(), ids = r.ids.length && r.ids.length <= 400 ? r.ids : keep; // mostra o que mudou
    st.multi = new Set(ids); st.sel = ids.includes(st.sel) ? st.sel : ids[ids.length - 1] || null; st.face = null;
    if (st.folder && !folders().includes(st.folder)) st.folder = '';
    applyHidden(); attach(); if (!st.terra) renderProps(); queueSave();
    setStatus(back ? 'desfeito' : 'refeito');
  }
  let undoBtn = null, redoBtn = null;
  function showSteps() { if (undoBtn) { undoBtn.style.opacity = history.canUndo ? 1 : 0.4; redoBtn.style.opacity = history.canRedo ? 1 : 0.4; } }

  // ---------- tela do modo mundo ----------
  const layer = el('div', { style: 'position:fixed;inset:0;z-index:65;display:none' });
  const panel = el('div', { style: 'position:fixed;top:10px;right:10px;bottom:10px;width:310px;z-index:66;display:none;flex-direction:column;background:rgba(12,18,26,.94);border:1px solid rgba(106,168,255,.35);border-radius:10px;font:13px system-ui,sans-serif;color:#e6ebf2;overflow:hidden' });
  panel.id = 'mapbuilder';
  // o painel usa o mesmo estilo dos campos do editor
  const style = document.createElement('style');
  style.textContent = `#mapbuilder .ed-row{display:flex;align-items:center;gap:6px;padding:2px 0}#mapbuilder .ed-lbl{width:92px;flex-shrink:0;color:#b9c6d6;font-size:12px}
    #mapbuilder .ed-ctl{flex:1;display:flex;align-items:center;gap:5px;min-width:0}#mapbuilder input[type=number]{width:62px}
    #mapbuilder input[type=number],#mapbuilder input[type=text],#mapbuilder select{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.13);border-radius:6px;color:#fff;padding:3px 5px;font:12px system-ui,sans-serif;min-width:0}
    #mapbuilder input[type=text],#mapbuilder select{flex:1}#mapbuilder select option{background:#1a2029}#mapbuilder input[type=range]{flex:1;min-width:40px;accent-color:#6aa8ff}
    #mapbuilder .ed-btn{cursor:pointer;border:0;border-radius:7px;padding:5px 9px;font:600 12px system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.09)}
    #mapbuilder .ed-btn:hover{filter:brightness(1.25)}#mapbuilder .ed-btn.on,#mapbuilder .ed-btn.pri{background:#2f6fd6}#mapbuilder .ed-btn.go{background:#3c8d4a}#mapbuilder .ed-btn.bad{background:#8a3030}
    #mapbuilder .ed-hint{display:inline-block;margin-left:4px;width:13px;height:13px;line-height:13px;text-align:center;border-radius:50%;background:rgba(255,255,255,.12);font-size:9px;cursor:help}
    #mapbuilder .ed-sub{font-size:11px;opacity:.6}#mapbuilder h4{margin:8px 0 4px;font-size:11px;color:#8fc3ff;text-transform:uppercase;letter-spacing:.7px}
    #mapbuilder .ol-row{display:flex;align-items:center;gap:4px;padding:2px 4px;border-radius:5px;cursor:pointer;white-space:nowrap;font-size:12px}
    #mapbuilder .ol-row:hover{background:rgba(255,255,255,.06)}#mapbuilder .ol-row.cur{background:rgba(64,160,255,.18)}#mapbuilder .ol-row.sel{background:rgba(64,160,255,.3)}
    #mapbuilder .ol-row.drop{outline:1px dashed #8fc3ff}#mapbuilder .ol-name{flex:1;overflow:hidden;text-overflow:ellipsis}
    #mapbuilder .ol-i{border:0;background:none;color:#cfd8e3;cursor:pointer;padding:0 3px;font-size:12px;opacity:.65}#mapbuilder .ol-i:hover{opacity:1}
    #mapbuilder .ed-mini{cursor:pointer;border:0;border-radius:5px;padding:2px 6px;font-size:11px;color:#fff;background:rgba(255,255,255,.1)}`;
  document.head.append(style);
  const statusEl = el('div', { class: 'ed-sub', style: 'padding:6px 10px;border-top:1px solid rgba(255,255,255,.08)' });
  const setStatus = (t) => { statusEl.textContent = t; };
  const tools = el('div', { style: 'padding:10px;border-bottom:1px solid rgba(255,255,255,.08)' });
  const props = el('div', { style: 'flex:1;overflow:auto;padding:6px 10px' });
  const outline = el('div', { style: 'max-height:26vh;min-height:90px;overflow:auto;padding:6px 10px;border-bottom:1px solid rgba(255,255,255,.08)' });
  panel.append(tools, outline, props, statusEl);
  document.body.append(layer, panel);
  isolateKeys(panel);
  for (const t of ['pointerdown', 'mousedown', 'click', 'wheel']) panel.addEventListener(t, (e) => e.stopPropagation());

  const modeBtns = {};
  function renderTools() {
    tools.innerHTML = '';
    const pal = el('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' });
    for (const [type, T] of Object.entries(MAP_TYPES)) {
      if (type === 'model') continue;
      pal.append(button(`${T.icon} ${T.name}`, () => startPlacing(type)));
    }
    const fileSel = el('select', {}, el('option', { value: '' }, '— modelo do servidor —'), st.files.map((f) => el('option', { value: f }, f)));
    fileSel.value = st.model;
    fileSel.addEventListener('change', () => { st.model = fileSel.value; if (st.model) startPlacing('model'); });
    const imp = button('Importar...', () => importModel());
    const modes = el('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-top:8px' });
    for (const [m, label] of [['translate', '✥ Mover (V)'], ['scale', '⤢ Tamanho (S)'], ['rotate', '⟳ Girar (R)'], ['face', '▣ Face (C)']]) {
      modeBtns[m] = button(label, () => setGizmoMode(m), st.mode === m ? 'on' : '');
      modes.append(modeBtns[m]);
    }
    const snapIn = el('input', { type: 'checkbox' });
    snapIn.checked = st.snap;
    snapIn.addEventListener('change', () => { st.snap = snapIn.checked; applySnap(); });
    undoBtn = button('↶', () => step(true)); undoBtn.title = 'Desfazer (Ctrl+Z)'; redoBtn = button('↷', () => step(false)); redoBtn.title = 'Refazer (Ctrl+Shift+Z)';
    tools.append(
      el('div', { style: 'display:flex;align-items:center;gap:5px;margin-bottom:6px' }, el('b', {}, '🧱 Mapa'), el('span', { style: 'flex:1' }),
        undoBtn, redoBtn, button('Sair (Esc)', () => stop(true), 'go')),
      el('div', { style: 'display:flex;gap:4px;margin-bottom:4px' }, button('▦ Objetos', () => setTerra(false), st.terra ? '' : 'on'), button('⛰ Terreno', () => setTerra(true), st.terra ? 'on' : '')));
    showSteps();
    if (st.terra) return;
    tools.append(
      el('h4', {}, 'Greybox (clique e coloque)'), pal,
      el('h4', {}, 'Modelo importado'), el('div', { style: 'display:flex;gap:4px' }, fileSel, imp),
      modes,
      el('label', { class: 'ed-sub', style: 'display:flex;gap:5px;align-items:center;margin-top:6px' }, snapIn, 'Encaixar na grade (0,5 m · 15°) · Shift: livre'),
      el('details', { class: 'ed-sub', style: 'margin-top:6px;line-height:1.45' }, el('summary', { style: 'cursor:pointer' }, 'Atalhos e câmera'), 'Clique: selecionar · Shift/Ctrl+clique: vários (Face: clique na face) · F: focar · Del: apagar · Ctrl+D: duplicar · Ctrl+Z / Ctrl+Shift+Z: desfazer / refazer', el('br'),
        'Câmera livre: segure o botão direito + WASD (Q/E desce/sobe, Shift rápido) · meio: arrastar · rodinha: frente/trás'));
  }

  // ---------- pastas ----------
  // ⛰ Terreno: o painel troca pelo pincel e os objetos ficam travados
  function setTerra(on) {
    if (st.terra === on) return;
    if (st.placing) stopPlacing(); st.marking = null;
    st.terra = on; if (on) { st.multi = new Set(); st.sel = null; } terra.set(on);
    layer.style.cursor = on ? 'crosshair' : ''; outline.style.display = on ? 'none' : '';
    attach(); renderTools(); renderProps(); setStatus(on ? 'terreno: segure o botão esquerdo e passe no chão' : '');
  }

  const folders = () => map.data.folders || (map.data.folders = []);
  const parentOf = (p) => p.split('/').slice(0, -1).join('/');
  const baseName = (p) => p.split('/').pop();
  const inFolder = (o, p, deep = true) => o.folder === p || (deep && p && o.folder.startsWith(p + '/'));
  const subOf = (p) => folders().filter((f) => parentOf(f) === p);
  function ensureFolder(p) {
    const parts = cleanFolder(p).split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) { const f = parts.slice(0, i).join('/'); if (!folders().includes(f)) folders().push(f); }
    folders().sort((a, b) => a.localeCompare(b));
  }
  function addFolder(name) {
    const nm = cleanFolder(name).replace(/\//g, '-');
    if (!nm) return;
    const p = st.folder ? st.folder + '/' + nm : nm;
    if (folders().includes(p)) { say('Já existe uma pasta com esse nome aqui.', 'err'); return; }
    ensureFolder(p);
    if (st.folder) st.open.add(st.folder);
    st.folder = p;
    saveSoon(); renderOutline();
  }
  // troca o prefixo old → nw em pastas, objetos e estado da lista
  function repath(old, nw) {
    const fix = (f) => (f === old ? nw : f.startsWith(old + '/') ? nw + f.slice(old.length) : f);
    map.data.folders = [...new Set(folders().map(fix))].sort((a, b) => a.localeCompare(b));
    for (const o of map.data.objects) o.folder = fix(o.folder);
    st.open = new Set([...st.open].map(fix)); st.hiddenF = new Set([...st.hiddenF].map(fix));
    st.folder = fix(st.folder);
  }
  function renameFolder(p, name) {
    const nm = cleanFolder(name).replace(/\//g, '-');
    if (!nm || nm === baseName(p)) return;
    const nw = (parentOf(p) ? parentOf(p) + '/' : '') + nm;
    if (folders().includes(nw)) { say('Já existe uma pasta com esse nome aqui.', 'err'); return; }
    repath(p, nw);
    saveSoon(); renderProps();
  }
  // apaga só a pasta: o que estava dentro (objetos e subpastas) sobe um nível
  function deleteFolder(p) {
    const up = parentOf(p);
    for (const o of map.data.objects) if (o.folder === p) o.folder = up;
    for (const f of subOf(p)) repath(f, (up ? up + '/' : '') + baseName(f));
    map.data.folders = folders().filter((f) => f !== p);
    st.open.delete(p); st.hiddenF.delete(p);
    if (st.folder === p) st.folder = up;
    applyHidden(); saveSoon(); renderProps();
  }
  function moveTo(ids, p) {
    if (!ids.length) return;
    if (p) ensureFolder(p);
    for (const id of ids) { const o = map.byId(id); if (o) o.folder = p; }
    if (p) { let q = p; while (q) { st.open.add(q); q = parentOf(q); } }
    say(`${ids.length} objeto(s) movido(s) para ${p ? '“' + p.replace(/\//g, ' › ') + '”' : 'fora das pastas'}`, 'ok');
    applyHidden(); saveSoon(); renderProps();
  }
  // olho fechado: esconde (só no editor) tudo da pasta e das subpastas
  function applyHidden() {
    const hid = [...st.hiddenF];
    map.setHidden?.(map.data.objects.filter((o) => hid.some((p) => inFolder(o, p))).map((o) => o.id));
  }
  function selectFolder(p) {
    st.folder = p;
    const ids = map.data.objects.filter((o) => inFolder(o, p, !!p)).map((o) => o.id);
    if (!p || !ids.length) { select_(null); return; }
    st.multi = new Set(ids); st.sel = ids[ids.length - 1];
    attach(); renderProps();
    setStatus(`${ids.length} objeto(s) na pasta selecionados`);
  }
  let dragIds = null;
  function dropTarget(row, p) {
    row.addEventListener('dragover', (e) => { if (dragIds) { e.preventDefault(); row.classList.add('drop'); } });
    row.addEventListener('dragleave', () => row.classList.remove('drop'));
    row.addEventListener('drop', (e) => { e.preventDefault(); row.classList.remove('drop'); if (dragIds) moveTo(dragIds, p); dragIds = null; });
  }
  function renderOutline() {
    const scroll = outline.scrollTop;
    let focusMe = null; // campo de nome: recebe o foco assim que entra na tela
    outline.innerHTML = '';
    const objs = map.data.objects, sel = new Set(selectedIds());
    const count = (p) => objs.reduce((n, o) => n + (inFolder(o, p) ? 1 : 0), 0);
    const icon = (t, title, fn) => el('button', { class: 'ol-i', title, onclick: (e) => { e.stopPropagation(); fn(e); } }, t);
    const nameInput = (val, ok) => {
      const inp = el('input', { type: 'text', value: val, maxlength: 40, style: 'flex:1', placeholder: 'nome da pasta' });
      let fired = false; // Enter e depois blur (a lista se redesenha): só vale uma vez
      const done = (go) => { if (fired) return; fired = true; if (go && inp.value.trim()) ok(inp.value); else { st.adding = false; st.renaming = null; renderOutline(); } };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); else if (e.key === 'Escape') { e.stopPropagation(); done(false); } });
      inp.addEventListener('blur', () => done(true));
      focusMe = inp;
      return inp;
    };
    const objRow = (o, depth) => {
      const T = MAP_TYPES[o.type];
      const row = el('div', { class: 'ol-row' + (sel.has(o.id) ? ' sel' : ''), draggable: 'true', style: `padding-left:${8 + depth * 14}px`, title: 'Clique: selecionar · Shift/Ctrl: vários · arraste para uma pasta' },
        el('span', { class: 'ol-name' }, `${T.icon} ${o.name || T.name}`));
      row.addEventListener('click', (e) => { select_(o.id, e.shiftKey || e.ctrlKey || e.metaKey); });
      row.addEventListener('dblclick', () => { select_(o.id); focusSel(); });
      row.addEventListener('dragstart', (e) => { dragIds = sel.has(o.id) ? [...sel] : [o.id]; e.dataTransfer.setData('text/plain', o.id); e.dataTransfer.effectAllowed = 'move'; });
      return row;
    };
    const folderRow = (p, depth) => {
      const open = st.open.has(p), hid = st.hiddenF.has(p);
      const row = el('div', { class: 'ol-row' + (st.folder === p ? ' cur' : ''), style: `padding-left:${depth * 14}px${hid ? ';opacity:.5' : ''}`, title: 'Clique: selecionar tudo da pasta (e novos objetos vão para ela)' },
        icon(open ? '▾' : '▸', open ? 'Fechar' : 'Abrir', () => { open ? st.open.delete(p) : st.open.add(p); renderOutline(); }),
        st.renaming === p ? nameInput(baseName(p), (v) => { st.renaming = null; renameFolder(p, v); })
          : el('span', { class: 'ol-name' }, `📁 ${baseName(p)} `, el('span', { class: 'ed-sub' }, `(${count(p)})`)),
        sel.size ? icon('⇲', 'Mover os selecionados para esta pasta', () => moveTo([...sel], p)) : null,
        icon(hid ? '◌' : '👁', hid ? 'Mostrar (está escondida no editor)' : 'Esconder no editor (no jogo continua aparecendo)', () => { hid ? st.hiddenF.delete(p) : st.hiddenF.add(p); applyHidden(); renderOutline(); }),
        icon('✎', 'Renomear', () => { st.renaming = p; renderOutline(); }),
        icon('✕', 'Apagar a pasta (os objetos ficam, sobem um nível)', () => deleteFolder(p)));
      row.addEventListener('click', () => { if (st.renaming !== p) selectFolder(p); });
      dropTarget(row, p);
      outline.append(row);
      if (!open) return;
      for (const f of subOf(p)) folderRow(f, depth + 1);
      for (const o of objs) if (o.folder === p) outline.append(objRow(o, depth + 1));
    };
    outline.append(el('div', { style: 'display:flex;align-items:center;gap:6px;margin-bottom:4px' },
      el('b', { style: 'font-size:12px' }, '📁 Pastas e objetos'), el('span', { style: 'flex:1' }),
      button('+ Pasta', () => { st.adding = true; renderOutline(); })));
    if (st.adding) {
      outline.append(el('div', { class: 'ol-row' }, el('span', { class: 'ed-sub' }, st.folder ? `em ${baseName(st.folder)}:` : 'nova:'),
        nameInput('', (v) => { st.adding = false; addFolder(v); })));
    }
    const rootRow = el('div', { class: 'ol-row' + (st.folder === '' ? ' cur' : ''), title: 'Novos objetos ficam fora das pastas · solte aqui para tirar da pasta' },
      el('span', { class: 'ol-name' }, '🗺 Mapa (raiz) ', el('span', { class: 'ed-sub' }, `(${objs.length})`)));
    rootRow.addEventListener('click', () => { st.folder = ''; renderOutline(); });
    dropTarget(rootRow, '');
    outline.append(rootRow);
    for (const f of subOf('')) folderRow(f, 1);
    const loose = objs.filter((o) => !o.folder);
    if (loose.length) {
      const open = st.open.has('\u0000');
      const row = el('div', { class: 'ol-row', style: 'padding-left:14px' },
        el('span', { class: 'ol-name ed-sub' }, `${open ? '▾' : '▸'} sem pasta (${loose.length})`));
      row.addEventListener('click', () => { open ? st.open.delete('\u0000') : st.open.add('\u0000'); renderOutline(); });
      outline.append(row);
      if (open) for (const o of loose) outline.append(objRow(o, 2));
    }
    outline.append(el('div', { class: 'ed-sub', style: 'margin-top:4px' }, 'Novos objetos vão para: ', el('b', {}, st.folder ? st.folder.replace(/\//g, ' › ') : 'raiz')));
    outline.scrollTop = scroll;
    if (focusMe) { focusMe.focus(); focusMe.select(); }
  }

  // ---------- propriedades do selecionado ----------
  function renderProps() {
    if (st.terra) { props.replaceChildren(...terra.panel()); return; }
    renderOutline();
    props.innerHTML = '';
    const o = st.sel ? map.byId(st.sel) : null;
    if (!o) {
      props.append(el('div', { class: 'ed-sub', style: 'padding:10px 0' }, st.placing ? 'Clique no chão (ou em cima de um objeto) para colocar. Esc cancela.' : 'Nenhum objeto selecionado.'),
        el('div', { class: 'ed-sub' }, `${map.data.objects.length} objeto(s) no mapa.`));
      return;
    }
    const T = MAP_TYPES[o.type];
    if (st.multi.size > 1) {
      props.append(el('div', { style: 'margin:4px 0 8px;padding:6px 8px;border-radius:7px;background:rgba(64,160,255,.12)' },
        el('b', {}, `${st.multi.size} objetos selecionados`), el('br'),
        el('span', { class: 'ed-sub' }, 'As setas mexem todos juntos. Abaixo: o último clicado.'),
        el('div', { class: 'ed-row', style: 'margin-top:5px' }, button('Duplicar todos', () => duplicate()), button('Apagar todos', () => removeSel(), 'bad'), button('Limpar', () => select_(null)))));
    }
    const ch = () => { map.refresh(o); attach(); saveSoon(); };
    const N = (k, l, opt) => num(o, k, l, { ...opt, onChange: ch });
    props.append(
      el('div', { style: 'display:flex;gap:6px;align-items:center;margin:4px 0 6px' }, el('b', {}, `${T.icon} ${T.name}`), el('span', { class: 'ed-sub' }, o.id)),
      text(o, 'name', 'Nome', { onChange: () => saveSoon() }),
      el('h4', {}, 'Posição'),
      N('x', 'X (m)', { step: 0.1 }), N('z', 'Z (m)', { step: 0.1 }),
      N('y', 'Altura da base', { min: -10, max: 60, step: 0.05, hint: 'Acima do chão (m). Acima de 0,3 dá para passar por baixo (ponte, plataforma).' }),
      N('ry', 'Giro (°)', { min: -180, max: 180, step: 1 }),
      el('div', { class: 'ed-row' }, button('Assentar no chão', () => { o.y = 0; ch(); renderProps(); }), button('Ir até ele', () => goTo(o))),
      select({ v: o.folder }, 'v', 'Pasta', [['', '— sem pasta —'], ...map.data.folders.map((f) => [f, f.replace(/\//g, ' › ')])],
        { hint: 'Vale para todos os selecionados.', onChange: (v) => moveTo(selectedIds(), v) }),
      el('h4', {}, o.type === 'model' ? 'Modelo' : o.type === 'lift' ? 'Elevador' : 'Tamanho'));
    if (o.type === 'model') {
      props.append(
        el('div', { class: 'ed-row' }, el('label', { class: 'ed-lbl' }, 'Arquivo'), el('span', { class: 'ed-sub', style: 'flex:1;overflow:hidden;text-overflow:ellipsis' }, o.model || '—')),
        num(o, 'size', 'Altura (m)', { min: 0.1, max: 80, step: 0.05, onChange: (v) => { fitModel(o, false); ch(); } }),
        color(o, 'color', 'Cor por cima', { onChange: ch }),
        el('h4', {}, 'Colisão'),
        el('div', { class: 'ed-row' }, button('Ajustar ao modelo', () => fitModel(o, true))),
        N('w', 'Largura (m)', { min: 0.05, max: 100, step: 0.05 }), N('d', 'Profundidade (m)', { min: 0.05, max: 100, step: 0.05 }), N('h', 'Altura (m)', { min: 0.05, max: 100, step: 0.05 }));
    } else if (o.type === 'lift') {
      liftProps(o, ch);
    } else {
      props.append(
        N('w', 'Largura (m)', { min: 0.05, max: 100, step: 0.05 }), N('h', 'Altura (m)', { min: 0.02, max: 60, step: 0.05 }), N('d', 'Profundidade (m)', { min: 0.05, max: 100, step: 0.05 }),
        color(o, 'color', 'Cor', { onChange: ch }),
        select(o, 'look', 'Acabamento', Object.entries(MAP_LOOKS), { hint: 'Desenho na superfície (sem textura): janelas de prédio, asfalto, lajotas...', onChange: (v) => { if (isGlass(v)) blueGlass(o); if (v === 'vidro-azul') pickOutside(o); ch(); renderProps(); } }),
        ...glassTools(o, ch),
        check(o, 'grid', 'Quadriculado', { hint: 'Linhas a cada 1 m (e 5 m), para medir o espaço.', onChange: ch }));
    }
    props.append(
      ...(o.type === 'lift' ? [] : [check(o, 'solid', 'Sólido', { hint: 'Bloqueia a passagem e dá para subir em cima.', onChange: ch }),
        select(o, 'shape', 'Forma da colisão', [['auto', 'Automática'], ['box', 'Caixa'], ['circle', 'Círculo'], ['none', 'Nenhuma']], { onChange: ch })]),
      el('div', { class: 'ed-row', style: 'margin-top:8px' }, button('Duplicar (Ctrl+D)', () => duplicate()), button('Apagar (Del)', () => removeSel(), 'bad')));
  }

  // ---------- elevador: andares e saída de cada um ----------
  const liftBase = (o) => terrainHeight(o.x, o.z) + o.y;
  function liftProps(o, ch) {
    const redo = () => { ch(); renderProps(); };
    props.append(
      check(o, 'cabin', 'Com cabine', { hint: 'Ligado: o elevador já vem com paredes, piso e teto em cada andar. Desligado: só as portas, para usar dentro de uma cabine que você construiu.', onChange: redo }),
      color(o, 'color', 'Cor da cabine', { onChange: ch }),
      el('div', { class: 'ed-sub', style: 'margin:4px 0;line-height:1.45' }, 'A porta fica na frente do elevador (gire para virar). As setas verdes mostram onde o jogador sai. Alturas contadas da base do elevador.'),
      el('h4', {}, `Andares (${o.stops.length})`));
    o.stops.forEach((f, i) => {
      const box = el('div', { style: 'border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:5px 7px;margin-bottom:6px' });
      const mark = (kind, label) => button(label, () => { st.marking = { id: o.id, i, kind }; layer.style.cursor = 'crosshair'; setStatus(kind === 'y' ? `clique no piso do andar ${f.n}` : `clique onde o jogador sai no andar ${f.n} · Esc cancela`); }, st.marking?.id === o.id && st.marking.i === i && st.marking.kind === kind ? 'on' : '');
      box.append(
        el('div', { class: 'ed-row' }, el('b', { style: 'flex:1' }, `${f.n} · ${f.name}`),
          o.stops.length > 1 ? el('button', { class: 'ed-mini', title: 'Tirar este andar', onclick: () => { o.stops.splice(i, 1); st.marking = null; redo(); } }, '✕') : null),
        text(f, 'n', 'Botão', { maxlength: 4, hint: 'Letra ou número que aparece no painel: T, 1, 15, S...', onChange: ch }),
        text(f, 'name', 'Nome', { maxlength: 40, onChange: ch }), text(f, 'sub', 'Descrição', { maxlength: 60, onChange: ch }),
        num(f, 'y', 'Altura (m)', { step: 0.1, hint: 'Altura do piso deste andar, a partir da base do elevador.', onChange: ch }),
        el('div', { class: 'ed-row' }, mark('y', 'Pegar altura no mundo')),
        check(f, 'door', 'Tem porta', { hint: 'Desligado: não há cabine neste andar. O jogador sai no ponto escolhido e chama o elevador dali.', onChange: (v) => { if (!v && !f.ex) f.ex = { x: 0, z: 2.25, y: f.y, ry: 0 }; redo(); } }),
        select({ v: f.ex ? 'p' : 'd' }, 'v', 'Jogador sai', f.door ? [['d', 'Na porta deste andar'], ['p', 'Num ponto escolhido']] : [['p', 'Num ponto escolhido']], { onChange: (v) => { f.ex = v === 'p' ? { x: 0, z: 2.25, y: f.y, ry: 0 } : null; redo(); } }));
      if (f.ex) box.append(
        el('div', { class: 'ed-row' }, mark('ex', '📍 Marcar clicando no mundo')),
        num(f.ex, 'x', 'Para o lado', { step: 0.1, onChange: ch }), num(f.ex, 'z', 'Para a frente', { step: 0.1, onChange: ch }), num(f.ex, 'y', 'Altura', { step: 0.1, onChange: ch }),
        num(f.ex, 'ry', 'Olha para (°)', { min: -180, max: 180, step: 5, hint: '0 = de costas para o elevador.', onChange: ch }));
      props.append(box);
    });
    if (o.stops.length < LIFT_MAX) props.append(button('+ Andar', () => {
      const top = o.stops.reduce((a, b) => (b.y > a.y ? b : a)), nums = o.stops.map((f) => parseInt(f.n, 10)).filter(Number.isFinite), n = String(nums.length ? Math.max(...nums) + 1 : 1);
      o.stops.push({ n, name: n + 'º andar', sub: '', y: +(top.y + 3.4).toFixed(2), door: true, ex: null }); redo();
    }, 'go'));
  }
  function markAt(e) {
    const { id, i, kind } = st.marking, o = map.byId(id), f = o?.stops?.[i], s = f && spotAt(e); if (!f) { st.marking = null; return; } if (!s) return;
    const y = +(terrainHeight(s.x, s.z) + s.y - liftBase(o)).toFixed(2);
    if (kind === 'y') f.y = y;
    else {
      const a = D2R(o.ry), dx = s.x - o.x, dz = s.z - o.z;
      f.ex = { x: +(dx * Math.cos(a) - dz * Math.sin(a)).toFixed(2), z: +(dx * Math.sin(a) + dz * Math.cos(a)).toFixed(2), y, ry: Math.round(((R2D(fc.yaw) + 180 - o.ry + 900) % 360) - 180) };
    }
    st.marking = null; layer.style.cursor = ''; map.refresh(o); attach(); renderProps(); saveSoon(); setStatus(kind === 'y' ? 'altura marcada' : 'saída marcada');
  }
  // setas verdes: onde o jogador sai em cada andar do elevador selecionado
  const exits = []; let exitKey = '';
  function updateExits() {
    const key = st.on && st.sel && map.byId(st.sel)?.type === 'lift' ? st.sel + ':' + lifts.version : ''; if (key === exitKey) return; exitKey = key;
    for (const a of exits.splice(0)) { scene.remove(a); a.dispose(); }
    for (const f of (key && LIFTS.find((l) => l.id === st.sel)?.floors) || []) {
      const a = new THREE.ArrowHelper(new THREE.Vector3(Math.sin(f.exit.face), 0, Math.cos(f.exit.face)), new THREE.Vector3(f.exit.x, f.exit.y + 0.15, f.exit.z), 1.3, 0x5dff8a, 0.45, 0.32);
      for (const m of [a.line, a.cone]) { m.material.depthTest = false; m.renderOrder = 51; } scene.add(a); exits.push(a);
    }
  }

  // ---------- vidro azul: qual é o lado de fora ----------
  // direção (mundo) do lado de fora de uma parede fina; null = bloco grosso (todos os lados são de fora)
  function outsideOf(o) {
    const f = isGlass(o.look) ? glassFaces(o).out : null; if (!f) return null;
    return new THREE.Vector3(f.axis === 'x' ? f.s : 0, f.axis === 'y' ? f.s : 0, f.axis === 'z' ? f.s : 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), D2R(o.ry));
  }
  // ao aplicar o acabamento: um lado com piso de interior é o de dentro; sem isso, o lado de fora é o que você está vendo
  function pickOutside(o) {
    const n = outsideOf(o); if (!n) return;
    const c = new THREE.Vector3(o.x, o.y + o.h / 2, o.z), ref = Math.min(o.w, o.h, o.d) / 2 + 1;
    const piso = (s) => map.data.objects.some((q) => q.name.startsWith('Piso') && q.look.startsWith('int-') && Math.abs(q.x - c.x - n.x * s * ref) < q.w / 2 && Math.abs(q.z - c.z - n.z * s * ref) < q.d / 2 && o.y + o.h > q.y && o.y < q.y + 6);
    const a = piso(1), b = piso(-1), vendo = camera.position.clone().sub(c).dot(n) > 0;
    if (a !== b ? a : !vendo) o.look = 'vidro-azul-v';
  }
  // bloco cinza ou branco (cor de fábrica): o vidro já começa azul; cor escolhida pela pessoa fica
  function blueGlass(o) { const c = new THREE.Color(o.color).getHSL({}, THREE.SRGBColorSpace); if (c.s < 0.15) o.color = '#3f86c2'; }
  function glassTools(o, ch) {
    if (!isGlass(o.look)) return [];
    const fino = !!outsideOf(o);
    return [
      el('div', { class: 'ed-note', style: 'margin:4px 0 6px' }, fino ? 'Parede de vidro: o lado da seta azul é o de FORA (espelhado); do outro lado dá para ver através. A cor do bloco pinta o vidro.'
        : `Bloco grosso: espelhado por fora em todos os lados. Para uma parede com lado de dentro, deixe a largura ou a profundidade com até ${String(GLASS_THIN).replace('.', ',')} m.`),
      ...(fino ? [el('div', { class: 'ed-row' }, button('Virar o lado de fora', () => { for (const q of [o, ...others()]) if (outsideOf(q)) { q.look = q.look === 'vidro-azul' ? 'vidro-azul-v' : 'vidro-azul'; if (q !== o) map.refresh(q); } ch(); renderProps(); }))] : []),
    ];
  }
  const outArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1.6, 0x4fc3ff, 0.5, 0.3);
  outArrow.visible = false; for (const m of [outArrow.line, outArrow.cone]) { m.material.depthTest = false; m.renderOrder = 51; }
  scene.add(outArrow);
  function updateArrow() {
    const o = st.on && st.sel ? map.byId(st.sel) : null, g = o && map.groupOf(o.id), n = o && outsideOf(o);
    outArrow.visible = !!(g && n); if (!outArrow.visible) return;
    outArrow.position.copy(g.position); outArrow.position.y += o.h / 2; outArrow.position.addScaledVector(n.set(...(({ axis, s }) => [axis === 'x' ? s : 0, axis === 'y' ? s : 0, axis === 'z' ? s : 0])(glassFaces(o).out)).applyQuaternion(g.quaternion), Math.min(o.w, o.h, o.d) / 2 + 0.05);
    outArrow.setDirection(n);
  }

  // ---------- gizmo (setas na tela) ----------
  const gizmo = new TransformControls(camera, layer);
  gizmo.setSize(0.9);
  const helper = gizmo.getHelper();
  helper.visible = false;
  scene.add(helper);
  function applySnap() {
    const on = st.snap && !st.free; // Shift segurado: livre
    gizmo.setTranslationSnap(on ? 0.5 : null);
    gizmo.setRotationSnap(on ? D2R(15) : null);
    gizmo.setScaleSnap(on ? 0.05 : null);
  }
  applySnap();
  function setFree(v) { if (st.free === v) return; st.free = v; applySnap(); terra.shift(v); if (st.on && gizmo.dragging) setStatus(v ? 'livre (sem grade)' : 'na grade'); }
  for (const t of ['keydown', 'keyup', 'pointermove', 'pointerdown']) addEventListener(t, (e) => { if (st.on) setFree(!!e.shiftKey); }, true);
  addEventListener('blur', () => setFree(false));
  function setGizmoMode(m) {
    st.mode = m;
    if (m !== 'face') st.face = null;
    for (const [k, b] of Object.entries(modeBtns)) b.classList.toggle('on', k === m);
    attach();
    setStatus(m === 'face' ? 'Face: clique numa face de uma forma e puxe a seta' : '');
  }
  function attach() {
    updateMarks();
    const g = st.sel && st.on ? map.groupOf(st.sel) : null;
    faceMark.visible = false;
    if (st.mode === 'face') {
      // face: as setas ficam num ponto no meio da face, só no eixo dela (o gizmo nunca tem modo 'face')
      if (!g || !st.face || st.face.id !== st.sel) { gizmo.detach(); helper.visible = false; return; }
      placeFaceHandle();
      gizmo.setMode('translate'); gizmo.setSpace('local');
      const ax = st.face.axis;
      gizmo.showX = ax === 'x'; gizmo.showY = ax === 'y'; gizmo.showZ = ax === 'z';
      gizmo.attach(faceHandle); helper.visible = true;
      return;
    }
    gizmo.setMode(st.mode);
    gizmo.showX = gizmo.showZ = st.mode !== 'rotate'; // giro só em volta do eixo vertical (a colisão é assim)
    gizmo.showY = true;
    gizmo.setSpace(st.mode === 'translate' ? 'world' : 'local');
    if (g) { gizmo.attach(g); helper.visible = true; } else { gizmo.detach(); helper.visible = false; }
  }

  // ---------- ferramenta de face ----------
  // face = { id, axis: 'x' | 'y' | 'z', s: +1 | -1 } no espaço do objeto (x = largura, y = altura, z = profundidade)
  const faceHandle = new THREE.Object3D();
  scene.add(faceHandle);
  const faceMark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x40a0ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
  faceMark.renderOrder = 50; faceMark.visible = false;
  scene.add(faceMark);
  const SIZE = { x: 'w', y: 'h', z: 'd' };
  // centro da face (local, base do objeto em y = 0)
  function faceLocal(o, f) {
    const v = new THREE.Vector3(0, o.h / 2, 0);
    if (f.axis === 'x') v.x = f.s * o.w / 2; else if (f.axis === 'z') v.z = f.s * o.d / 2; else v.y = f.s > 0 ? o.h : 0;
    return v;
  }
  function placeFaceHandle() {
    const o = map.byId(st.face.id), g = map.groupOf(st.face.id);
    if (!o || !g) return;
    g.updateWorldMatrix(true, false);
    faceHandle.position.copy(g.localToWorld(faceLocal(o, st.face)));
    faceHandle.quaternion.copy(g.quaternion);
    // marca azul em cima da face
    const f = st.face, lift = 0.01;
    faceMark.quaternion.copy(g.quaternion);
    const q = new THREE.Quaternion();
    if (f.axis === 'x') { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); faceMark.scale.set(o.d, o.h, 1); }
    else if (f.axis === 'y') { q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); faceMark.scale.set(o.w, o.d, 1); }
    else faceMark.scale.set(o.w, o.h, 1);
    faceMark.quaternion.multiply(q);
    const n = new THREE.Vector3(f.axis === 'x' ? f.s : 0, f.axis === 'y' ? f.s : 0, f.axis === 'z' ? f.s : 0).applyQuaternion(g.quaternion);
    faceMark.position.copy(faceHandle.position).addScaledVector(n, lift);
    faceMark.visible = true;
  }
  // qual face foi clicada (pela normal do triângulo, no espaço do objeto)
  function faceFromHit(hit) {
    const n = hit.face?.normal;
    if (!n) return null;
    const a = Math.abs(n.x), b = Math.abs(n.y), c = Math.abs(n.z);
    const axis = a >= b && a >= c ? 'x' : b >= c ? 'y' : 'z';
    return { axis, s: Math.sign(n[axis]) || 1 };
  }
  gizmo.addEventListener('dragging-changed', (e) => {
    const o = st.sel ? map.byId(st.sel) : null;
    if (!o) return;
    if (e.value) {
      drag0 = { ...o, hp: faceHandle.position.clone(), others: others().map((x) => ({ ...x })) };
      return;
    }
    if (st.mode === 'face') {
      Object.assign(o, normalizeMapObject(o));
      map.refresh(o); attach(); renderProps(); saveSoon();
      return;
    }
    // fim do arrasto: tamanho vira medida (escala volta a 1), redesenha e salva
    const g = map.groupOf(o.id);
    if (g && st.mode === 'scale') {
      const s = g.scale;
      if (o.type === 'model') {
        const k = Math.abs(s.y - 1) > 1e-4 ? s.y : Math.abs(s.x - 1) > 1e-4 ? s.x : s.z;
        o.size = +(drag0.size * k).toFixed(3); o.w = +(drag0.w * k).toFixed(3); o.h = +(drag0.h * k).toFixed(3); o.d = +(drag0.d * k).toFixed(3);
      } else {
        o.w = +Math.max(0.05, drag0.w * s.x).toFixed(3); o.h = +Math.max(0.02, drag0.h * s.y).toFixed(3); o.d = +Math.max(0.05, drag0.d * s.z).toFixed(3);
      }
      g.scale.set(1, 1, 1);
    }
    Object.assign(o, normalizeMapObject(o));
    map.refresh(o);
    if (st.mode === 'scale' && drag0.others?.length) {
      // os outros mudam de tamanho na mesma proporção do principal
      const kx = o.w / drag0.w, ky = o.h / drag0.h, kz = o.d / drag0.d;
      for (const s0 of drag0.others) {
        const x = map.byId(s0.id);
        if (!x) continue;
        if (x.type === 'model') { const k = ky; x.size = +(s0.size * k).toFixed(3); x.w = +(s0.w * k).toFixed(3); x.h = +(s0.h * k).toFixed(3); x.d = +(s0.d * k).toFixed(3); }
        else { x.w = +(s0.w * kx).toFixed(3); x.h = +(s0.h * ky).toFixed(3); x.d = +(s0.d * kz).toFixed(3); }
      }
    }
    for (const x of others()) { Object.assign(x, normalizeMapObject(x)); map.refresh(x); }
    attach();
    renderProps();
    saveSoon();
  });
  gizmo.addEventListener('objectChange', () => {
    const o = st.sel ? map.byId(st.sel) : null, g = o && map.groupOf(o.id);
    if (!g) return;
    if (st.mode === 'face' && st.face && drag0) {
      // quanto a face andou no eixo dela; a face oposta fica parada (o centro anda metade)
      const f = st.face, k = SIZE[f.axis];
      const dW = faceHandle.position.clone().sub(drag0.hp);
      const inv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -D2R(drag0.ry));
      const dl = dW.applyQuaternion(inv)[f.axis];
      const min = f.axis === 'y' ? 0.02 : 0.05;
      const size = Math.max(min, drag0[k] + f.s * dl);
      const real = (size - drag0[k]) * f.s; // deslocamento que valeu (respeitando o mínimo)
      o[k] = +size.toFixed(3);
      if (f.axis === 'y') { if (f.s < 0) o.y = +(drag0.y + real).toFixed(3); }
      else {
        const off = new THREE.Vector3(f.axis === 'x' ? real / 2 : 0, 0, f.axis === 'z' ? real / 2 : 0)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), D2R(drag0.ry));
        o.x = +(drag0.x + off.x).toFixed(3); o.z = +(drag0.z + off.z).toFixed(3);
      }
      map.refresh(o, { colliders: false }); // colisão só no fim (mais leve)
      placeFaceHandle();
      return;
    }
    if (st.mode === 'translate') {
      o.x = +g.position.x.toFixed(3); o.z = +g.position.z.toFixed(3);
      const gy = terrainHeight(o.x, o.z);
      if (gizmo.axis && gizmo.axis.includes('Y')) o.y = +(g.position.y - gy).toFixed(3);
      else g.position.y = gy + o.y; // anda acompanhando o chão
      moveOthers((s0) => ({ x: s0.x + o.x - drag0.x, z: s0.z + o.z - drag0.z, y: s0.y + o.y - drag0.y }));
    } else if (st.mode === 'rotate') {
      o.ry = +R2D(g.rotation.y).toFixed(1);
      g.rotation.set(0, g.rotation.y, 0);
      // os outros giram em volta do principal
      const a = D2R(o.ry - drag0.ry), Y = new THREE.Vector3(0, 1, 0);
      moveOthers((s0) => {
        const v = new THREE.Vector3(s0.x - drag0.x, 0, s0.z - drag0.z).applyAxisAngle(Y, a);
        return { x: drag0.x + v.x, z: drag0.z + v.z, ry: ((s0.ry + R2D(a) + 540) % 360) - 180 };
      });
    } else if (o.type === 'model') {
      // modelo: tamanho igual nos três eixos
      const k = [g.scale.x, g.scale.y, g.scale.z].find((v) => Math.abs(v - 1) > 1e-4) || 1;
      g.scale.setScalar(k);
    }
  });

  function moveOthers(fn) {
    if (!drag0?.others) return;
    for (const s0 of drag0.others) {
      const x = map.byId(s0.id);
      if (!x) continue;
      for (const [k, v] of Object.entries(fn(s0))) x[k] = +v.toFixed(k === 'ry' ? 1 : 3);
      map.refresh(x, { colliders: false });
    }
    updateMarks();
  }

  // ---------- chão / objetos embaixo do mouse ----------
  const ray = new THREE.Raycaster();
  const ndc = (e) => new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  function groundAt(e) {
    ray.setFromCamera(ndc(e), camera);
    const o = ray.ray.origin, d = ray.ray.direction, p = new THREE.Vector3();
    let prevT = 0;
    for (let t = 0.5; t < 1200; t += t < 60 ? 0.5 : 2) {
      p.copy(o).addScaledVector(d, t);
      if (p.y <= terrainHeight(p.x, p.z)) {
        let a = prevT, b = t;
        for (let i = 0; i < 20; i++) { const m = (a + b) / 2; p.copy(o).addScaledVector(d, m); if (p.y <= terrainHeight(p.x, p.z)) b = m; else a = m; }
        return p.copy(o).addScaledVector(d, b);
      }
      prevT = t;
    }
    return null;
  }
  function objectAt(e) {
    ray.setFromCamera(ndc(e), camera);
    const owned = (x) => { while (x && !x.userData.mapId) x = x.parent; return x; };
    const hit = ray.intersectObject(map.root, true).find((h) => h.object.visible && owned(h.object)); // (portas de elevador não são objetos)
    if (!hit) return null;
    const x = owned(hit.object);
    return x ? { id: x.userData.mapId, point: hit.point, hit } : null;
  }
  // onde colocar: em cima de um objeto (se clicou nele) ou no chão
  function spotAt(e) {
    const a = objectAt(e), g = groundAt(e);
    if (a && (!g || a.point.distanceTo(camera.position) < g.distanceTo(camera.position) + 0.01)) return { x: a.point.x, z: a.point.z, y: Math.max(0, a.point.y - terrainHeight(a.point.x, a.point.z)) };
    return g ? { x: g.x, z: g.z, y: 0 } : null;
  }

  // ---------- colocar ----------
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.35, depthWrite: false });
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), ghostMat);
  ghost.visible = false;
  scene.add(ghost);
  function startPlacing(type) {
    if (type === 'model' && !st.model) { say('Escolha um modelo do servidor ou importe um.', 'err'); return; }
    st.placing = { type, model: type === 'model' ? st.model : '' };
    const T = MAP_TYPES[type];
    ghost.scale.set(T.w, T.h, T.d);
    layer.style.cursor = 'crosshair';
    select_(null);
    setStatus(`colocando: ${T.name} — clique no chão`);
  }
  function stopPlacing() { st.placing = null; ghost.visible = false; layer.style.cursor = ''; renderProps(); }
  function placeAt(spot) {
    const ids = new Set(map.data.objects.map((o) => o.id));
    const o = newMapObject(st.placing.type, spot.x, spot.z, ids);
    o.y = +spot.y.toFixed(3);
    o.folder = st.folder;
    o.ry = Math.round(R2D(fc.yaw) / 15) * 15; // de frente para a câmera
    o.ry = ((o.ry + 540) % 360) - 180;
    if (st.placing.type === 'model') { o.model = st.placing.model; o.name = o.model.replace(/\.[^.]+$/, ''); }
    map.add(o);
    if (o.type === 'model') fitModel(o, true);
    stopPlacing();
    select_(o.id);
    saveSoon();
  }
  // colisão (e altura inicial) a partir da caixa do modelo
  async function fitModel(o, collision) {
    try {
      const A = await loadCreatureAssets({ model: o.model, animFiles: [], inPlace: true, base: E.assetBase });
      const b = new THREE.Box3().setFromObject(A.template, true), s = b.getSize(new THREE.Vector3());
      const k = o.size / Math.max(1e-3, s.y);
      if (collision) { o.w = +(s.x * k).toFixed(2); o.d = +(s.z * k).toFixed(2); o.h = +(s.y * k).toFixed(2); }
      else { o.h = +o.size.toFixed(2); }
      map.refresh(o); attach(); if (st.sel === o.id) renderProps(); saveSoon();
    } catch (e) { say('Não consegui abrir o modelo: ' + e.message, 'err'); }
  }
  function importModel() {
    const input = el('input', { type: 'file', multiple: true, accept: SUPPORTED.map((x) => '.' + x).join(',') + ',.bin,image/*' });
    input.onchange = async () => {
      const files = [...input.files];
      const main = files.find((f) => SUPPORTED.includes(ext(f.name)));
      if (!main) { say('Escolha um arquivo de modelo (' + SUPPORTED.join(', ') + ')', 'err'); return; }
      try {
        for (const f of files) { setStatus('enviando ' + f.name + '...'); await api.upload(f, safeFile(f.name)); }
        st.files = await api.files();
        st.model = safeFile(main.name);
        renderTools();
        startPlacing('model');
      } catch (e) { say('Erro ao enviar: ' + e.message, 'err'); setStatus('erro ao enviar'); }
    };
    input.click();
  }

  // ---------- seleção ----------
  // st.sel = principal (último clicado, é nele que ficam as setas); st.multi = todos os selecionados
  function select_(id, add = false) {
    if (add && id) {
      if (st.multi.has(id)) { st.multi.delete(id); if (st.sel === id) st.sel = [...st.multi].pop() || null; }
      else { if (st.sel) st.multi.add(st.sel); st.multi.add(id); st.sel = id; }
    } else if (!add) {
      st.multi = new Set(id ? [id] : []);
      st.sel = id;
    }
    attach();
    renderProps();
  }
  const selectedIds = () => [...new Set([...st.multi, ...(st.sel ? [st.sel] : [])])].filter((id) => map.byId(id));
  const others = () => selectedIds().filter((id) => id !== st.sel).map((id) => map.byId(id));
  // caixas de contorno nos outros selecionados
  const marks = new Map();
  function updateMarks() {
    const want = new Set(st.on ? others().map((o) => o.id) : []);
    for (const [id, m] of marks) if (!want.has(id) || m.target !== map.groupOf(id)) { scene.remove(m.box); m.box.dispose?.(); marks.delete(id); }
    for (const id of want) {
      const g = map.groupOf(id);
      if (!g) continue;
      let m = marks.get(id);
      if (!m) { m = { target: g, box: new THREE.BoxHelper(g, 0x40a0ff) }; m.box.material.depthTest = false; m.box.renderOrder = 49; scene.add(m.box); marks.set(id, m); }
      m.box.setFromObject(g);
    }
  }
  // duplica tudo que está selecionado no MESMO lugar (a cópia fica selecionada, pronta para arrastar)
  function duplicate() {
    const sel = selectedIds();
    if (!sel.length) return;
    const ids = new Set(map.data.objects.map((x) => x.id));
    const copies = [];
    let primary = null;
    for (const id of sel) {
      const o = map.byId(id);
      const nid = newMapObject(o.type, 0, 0, ids).id;
      ids.add(nid);
      const c = normalizeMapObject({ ...o, id: nid });
      map.add(c);
      copies.push(nid);
      if (id === st.sel) primary = nid;
    }
    st.multi = new Set(copies);
    st.sel = primary || copies[copies.length - 1];
    attach(); renderProps();
    say(`${copies.length} objeto(s) duplicado(s) no mesmo lugar`, 'ok');
    saveSoon();
  }
  function removeSel() {
    const sel = selectedIds();
    if (!sel.length) return;
    for (const id of sel) map.remove(id);
    select_(null);
    saveSoon();
  }
  function goTo(o) {
    if (st.on) { select_(o.id); focusSel(); return; }
    if (E.MP) { say('No multiplayer o servidor manda na posição: vá andando (ou voando com F).', 'err'); return; }
    player.position.set(o.x - 4, terrainHeight(o.x - 4, o.z - 4) + o.y + o.h + 1, o.z - 4);
    player.velocity?.set(0, 0, 0);
  }

  // ---------- terreno ----------
  const terra = createTerrainTool({ scene, groundAt, say, onStroke: (terr) => { history.push({ terr }); showSteps(); queueSave(); } });

  // ---------- mouse ----------
  let camDrag = null;
  layer.addEventListener('pointermove', (e) => {
    if (camDrag) {
      const dx = e.clientX - camDrag.x, dy = e.clientY - camDrag.y;
      if (camDrag.look) { fc.yaw -= dx * 0.004; fc.pitch = THREE.MathUtils.clamp(fc.pitch - dy * 0.004, -1.55, 1.55); }
      else { // arrastar (botão do meio): anda no plano da tela
        const k = 0.0015 * Math.max(5, fc.pos.distanceTo(fc.focus()));
        fc.move(-dx * k, dy * k, 0);
      }
      camDrag.x = e.clientX; camDrag.y = e.clientY;
      return;
    }
    if (st.terra) { terra.move(e); return; }
    if (st.placing) {
      const s = spotAt(e);
      ghost.visible = !!s;
      if (s) ghost.position.set(s.x, terrainHeight(s.x, s.z) + s.y, s.z);
    }
  });
  layer.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (e.button === 2) { camDrag = { x: e.clientX, y: e.clientY, look: true }; fc.rmb = true; layer.setPointerCapture?.(e.pointerId); return; }
    if (e.button === 1) { e.preventDefault(); camDrag = { x: e.clientX, y: e.clientY, pan: true }; return; }
    if (e.button !== 0) return;
    if (stepTimer) commit(); // o que estava pendente vira um passo antes da próxima ação
    if (st.terra) { layer.setPointerCapture?.(e.pointerId); terra.down(e); return; }
    if (st.marking) { markAt(e); return; }
    if (gizmo.dragging || gizmo.axis) return; // mexendo nas setas
    if (st.placing) { const s = spotAt(e); if (s) placeAt(s); return; }
    const a = objectAt(e);
    if (st.mode === 'face') {
      const o = a && map.byId(a.id);
      if (o && (o.type === 'model' || o.type === 'lift')) { say('Face: só nas formas (greybox).', 'err'); setStatus('face: só nas formas greybox'); }
      st.face = o && o.type !== 'model' && o.type !== 'lift' ? { id: o.id, ...faceFromHit(a.hit) } : null;
    }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (add && st.mode === 'face') st.face = null;
    if (add && !a) return; // Shift/Ctrl no vazio: mantém a seleção
    select_(a ? a.id : null, add);
  });
  layer.addEventListener('mousedown', (e) => e.stopPropagation()); // não vira soco
  addEventListener('pointerup', (e) => { camDrag = null; fc.rmb = false; if (e.button === 0) terra.up(); });
  addEventListener('pointercancel', () => terra.up());
  layer.addEventListener('contextmenu', (e) => e.preventDefault());
  layer.addEventListener('wheel', (e) => {
    // segurando o botão direito: muda a velocidade; sem: anda para frente/trás
    if (fc.rmb) { fc.speed = THREE.MathUtils.clamp(fc.speed * (e.deltaY > 0 ? 1 / 1.2 : 1.2), 1, 300); setStatus(`velocidade da câmera: ${fc.speed.toFixed(0)} m/s`); }
    else fc.move(0, 0, (e.deltaY > 0 ? -1 : 1) * Math.max(1.5, fc.speed * 0.25));
  }, { passive: true });
  layer.addEventListener('auxclick', (e) => e.preventDefault());

  // ---------- teclado: no modo mundo NADA vai para o jogo (o jogador fica parado) ----------
  const TOOLS = { KeyV: 'translate', KeyS: 'scale', KeyR: 'rotate', KeyC: 'face' };
  function onKey(e, down) {
    if (!st.on || e.code === 'F4' || e.target.closest?.('input,select,textarea')) return;
    e.stopPropagation();
    if (!down) { fc.keys.delete(e.code); return; }
    fc.keys.add(e.code);
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); step(e.code === 'KeyZ' && !e.shiftKey); return; }
    if (st.terra && (e.key === '[' || e.key === ']')) { terra.S.size = THREE.MathUtils.clamp(terra.S.size + (e.key === ']' ? 1 : -1), 3, 60); renderProps(); return; }
    if (e.code === 'KeyD' && ctrl) { e.preventDefault(); duplicate(); return; }
    if (fc.rmb || e.repeat) return; // voando com a câmera: as letras andam
    if (e.code === 'Escape') { if (st.placing) stopPlacing(); else if (st.marking) { st.marking = null; layer.style.cursor = ''; renderProps(); setStatus(''); } else if (st.terra) setTerra(false); else stop(true); }
    else if (st.terra) { /* pincel do terreno: os atalhos de objeto não valem */ }
    else if (e.code === 'Delete') removeSel();
    else if (e.code === 'KeyF') focusSel();
    else if (TOOLS[e.code] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setGizmoMode(TOOLS[e.code]); }
  }
  addEventListener('keydown', (e) => onKey(e, true), true);
  addEventListener('keyup', (e) => onKey(e, false), true);

  // ---------- câmera livre ----------
  const fc = {
    pos: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 14, keys: new Set(), rmb: false,
    dir() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); },
    focus() { const g = st.sel && map.groupOf(st.sel); return g ? g.position : this.pos.clone().addScaledVector(this.dir(), 10); },
    // x = direita, y = cima (da tela), z = frente
    move(x, y, z) {
      const f = this.dir(), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const u = new THREE.Vector3().crossVectors(r, f).normalize();
      this.pos.addScaledVector(r, x).addScaledVector(u, y).addScaledVector(f, z);
    },
    update(dt) {
      const K = this.keys, fly = this.rmb;
      const k = (c) => (K.has(c) ? 1 : 0);
      const fwd = (fly ? k('KeyW') - k('KeyS') : 0) + k('ArrowUp') - k('ArrowDown');
      const side = (fly ? k('KeyD') - k('KeyA') : 0) + k('ArrowRight') - k('ArrowLeft');
      const up = fly ? k('KeyE') + k('Space') - k('KeyQ') : 0;
      const sp = this.speed * (K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1) * dt;
      if (fwd || side) this.move(side * sp, 0, fwd * sp);
      if (up) this.pos.y += up * sp;
      const gy = terrainHeight(this.pos.x, this.pos.z) + 0.3;
      if (this.pos.y < gy) this.pos.y = gy;
      camera.position.copy(this.pos);
      camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      updateArrow(); updateExits(); terra.update(dt);
    },
  };
  function focusSel() {
    const o = st.sel && map.byId(st.sel), g = o && map.groupOf(o.id);
    if (!g) return;
    const r = Math.max(o.w, o.h, o.d, 2);
    const c = g.position.clone().add(new THREE.Vector3(0, o.h / 2, 0));
    fc.pos.copy(c).addScaledVector(fc.dir(), -r * 2.2);
    const d = c.clone().sub(fc.pos);
    fc.yaw = Math.atan2(-d.x, -d.z);
    fc.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  }

  // ---------- entrar / sair ----------
  async function start() {
    if (!map) { say('O jogo não passou os objetos do mapa para o editor.', 'err'); return; }
    st.on = true;
    map.setEditing?.(true); history.rebase();
    applyHidden();
    E.hide();
    document.exitPointerLock?.();
    layer.style.display = 'block';
    panel.style.display = 'flex';
    dispatchEvent(new Event('blur')); // solta as teclas do jogo (o jogador para)
    // câmera livre começa onde a do jogo estava
    fc.pos.copy(camera.position);
    const eu = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    fc.yaw = eu.y; fc.pitch = eu.x; fc.keys.clear(); fc.rmb = false;
    tpc.freeCam = fc;
    renderTools(); setGizmoMode(st.mode); renderProps(); attach();
    setStatus(`${map.data.objects.length} objeto(s) no mapa`);
    try { st.files = await api.files(); renderTools(); } catch { /* sem lista */ }
  }
  function stop(back = true) {
    if (!st.on) return;
    if (st.terra) setTerra(false);
    if (saveTimer) saveNow();
    st.marking = null; st.on = false; updateExits();
    map.setEditing?.(false);
    stopPlacing();
    gizmo.detach(); helper.visible = false;
    layer.style.display = 'none';
    panel.style.display = 'none';
    tpc.freeCam = null; fc.keys.clear();
    faceMark.visible = false; outArrow.visible = false;
    updateMarks();
    if (back) { E.open(); E.select('map'); }
  }

  // ---------- lista na aba Mapa ----------
  function renderInto(page) {
    const objs = map?.data.objects || [];
    const box = el('div', { style: 'border:1px solid rgba(255,255,255,.08);border-radius:9px;padding:10px 12px;margin-bottom:14px;background:rgba(255,255,255,.02)' },
      el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' },
        el('b', { style: 'font-size:14px' }, '🧱 Objetos do mapa'), el('span', { class: 'ed-sub' }, `${objs.length} objeto(s)`),
        el('span', { style: 'flex:1' }),
        button('✏️ Editar no mundo', () => start(), 'go')),
      el('div', { class: 'ed-note' }, 'Monte o cenário dentro do jogo: greybox (caixas, rampas, plataformas...) para testar o espaço, ou modelos importados. Tudo tem colisão e dá para subir em cima. Salva sozinho e vale para todos.'));
    if (objs.length) {
      // agrupado por pasta (cada pasta abre/fecha)
      const wrap = el('div', { style: 'max-height:260px;overflow:auto' });
      const groupsBy = new Map();
      for (const o of objs) { const k = o.folder || ''; if (!groupsBy.has(k)) groupsBy.set(k, []); groupsBy.get(k).push(o); }
      const keys = [...new Set([...(map.data.folders || []), ...groupsBy.keys()])].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
      for (const k of keys) {
        const list = groupsBy.get(k) || [];
        const det = el('details', { style: 'margin:2px 0' }, el('summary', { style: 'cursor:pointer' }, `${k ? '📁 ' + k.replace(/\//g, ' › ') : '🗺 sem pasta'} `, el('span', { class: 'ed-sub' }, `(${list.length})`)));
        det.addEventListener('toggle', () => {
          if (!det.open || det.dataset.done) return;
          det.dataset.done = '1';
          const grid = el('div', { style: 'display:grid;grid-template-columns:1fr auto auto auto;gap:3px 10px;align-items:center;padding:3px 0 6px 18px' });
          for (const o of list) {
            const T = MAP_TYPES[o.type];
            grid.append(el('span', {}, `${T.icon} ${o.name || T.name}`), el('span', { class: 'ed-sub' }, `${o.x.toFixed(1)}, ${o.z.toFixed(1)}`),
              el('button', { class: 'ed-mini', onclick: () => { start(); select_(o.id); } }, 'editar'),
              el('button', { class: 'ed-mini', onclick: () => { map.remove(o.id); saveNow(); E.tabs.map?.onShow?.(); } }, '✕'));
          }
          det.append(grid);
        });
        wrap.append(det);
      }
      box.append(wrap);
    }
    page.append(box);
  }

  return { start, stop, renderInto, get state() { return st; }, select: select_, startPlacing, placeAt, gizmo, terra, setTerra, step, history, commit };
}
